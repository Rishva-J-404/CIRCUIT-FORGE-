import { CircuitDocument, ProbeChannel } from '@/core/types';
import { COMPONENT_DEF_MAP, resolveInstancePins } from '@/registry/componentCatalog';
import { AnalogSnapshot, AnalogSolver } from '@/engine/analog/AnalogSolver';
import { DigitalSolver, DigitalWireState } from '@/engine/digital/DigitalSolver';
import { CompiledNetlist, compileNetlist } from '@/engine/netlist/compileNetlist';
import { computeWireSegmentCurrents } from '@/engine/netlist/wireCurrents';

export interface ScopeStats {
  max: number;
  min: number;
  range: number;
  freq: number;
  rms: number;
}

export interface ScopeTraceData {
  probeId: string;
  label: string;
  color: string;
  kind: 'voltage' | 'current' | 'logic';
  unit: 'V' | 'A' | '';
  points: Array<{ t: number; v: number }>;
  stats: ScopeStats;
}

export interface SimFrameSnapshot {
  time: number;
  converged: boolean;
  warnings: string[];
  nodeVoltages: number[];
  wireNodeMap: Record<string, number>;
  pinNodeMap: Record<string, number>;
  wireCurrents: Record<string, number>;
  branchCurrents: Record<string, number>;
  glowIntensity: Record<string, number>;
  wireLogic?: Record<string, DigitalWireState>;
  digitalDisplays?: Record<string, Record<string, unknown>>;
  digitalOscillating?: boolean;
  digitalTick?: number;
  scopeTraces: ScopeTraceData[];
  scopeWindowSec: number;
}

export class SimEngine {
  private doc: CircuitDocument | null = null;
  private netlist: CompiledNetlist | null = null;
  private analogSolver: AnalogSolver | null = null;
  private lastAnalogSnap: AnalogSnapshot | null = null;
  private digitalSolver = new DigitalSolver({ resolvePins: resolveInstancePins });
  private digitalClockAccumSec = 0;

  private topologySig = '';
  private scopeWindowSec = 0.05; // 50 ms default window
  private history: Array<{ t: number; values: Map<string, number> }> = [];
  private maxHistoryPoints = 900;

  public setScopeWindow(sec: number): void {
    this.scopeWindowSec = Math.min(2, Math.max(1e-4, sec));
  }

  public getScopeWindow(): number {
    return this.scopeWindowSec;
  }

  public setDocument(nextDoc: CircuitDocument): SimFrameSnapshot {
    const nextSig = this.computeTopologySignature(nextDoc);
    this.doc = structuredClone(nextDoc);

    if (nextSig !== this.topologySig || !this.analogSolver || !this.netlist) {
      this.topologySig = nextSig;
      this.netlist = compileNetlist(this.doc, COMPONENT_DEF_MAP);
      this.analogSolver = new AnalogSolver(this.netlist, this.doc.components);
      this.lastAnalogSnap = this.analogSolver.solveDC();
      this.digitalClockAccumSec = 0;
      this.digitalSolver.setDocument(this.doc);
      this.digitalSolver.propagate();
      this.history = [];
      this.recordScopePoint(this.lastAnalogSnap);
    } else {
      // Parameter-only edit: update component objects in place without resetting reactive/sequential state
      const compMap = new Map(this.doc.components.map((c) => [c.id, c]));
      this.netlist = compileNetlist(this.doc, COMPONENT_DEF_MAP);
      const prevTime = this.analogSolver.getTime();
      this.analogSolver = new AnalogSolver(this.netlist, this.doc.components);
      this.analogSolver.notifyDiscontinuity();
      if (prevTime === 0) {
        this.lastAnalogSnap = this.analogSolver.solveDC();
      } else {
        this.lastAnalogSnap = this.analogSolver.stepTransient(1e-7);
      }
      for (const c of this.doc.components) {
        this.digitalSolver.updateComponentParams(c);
      }
      this.digitalSolver.propagate();
      void compMap;
    }

    return this.buildFrame();
  }

  public rewind(): SimFrameSnapshot {
    if (!this.doc) return this.emptyFrame();
    this.netlist = compileNetlist(this.doc, COMPONENT_DEF_MAP);
    this.analogSolver = new AnalogSolver(this.netlist, this.doc.components);
    this.lastAnalogSnap = this.analogSolver.solveDC();
    this.digitalClockAccumSec = 0;
    this.digitalSolver.reset(true);
    this.digitalSolver.propagate();
    this.history = [];
    this.recordScopePoint(this.lastAnalogSnap);
    return this.buildFrame();
  }

  public stepClock(): SimFrameSnapshot {
    if (!this.doc) return this.emptyFrame();
    this.digitalSolver.tickHalfCycle();
    return this.buildFrame();
  }

  public advance(simDurationSec: number, samplesPerFrame = 8, realDtSec = 0.016): SimFrameSnapshot {
    if (!this.doc || !this.analogSolver || !this.netlist) {
      return this.emptyFrame();
    }

    const total = Math.max(1e-7, simDurationSec);
    const subSlices = Math.max(1, Math.min(24, samplesPerFrame));
    const sliceDt = total / subSlices;

    for (let i = 0; i < subSlices; i++) {
      this.lastAnalogSnap = this.analogSolver.stepAdaptive(sliceDt, sliceDt);
      this.recordScopePoint(this.lastAnalogSnap);
    }

    // Drive digital clocks & time-dependent elements (POR, NE555, 74123)
    if (this.lastAnalogSnap) {
      this.digitalSolver.setSimTime(this.lastAnalogSnap.time);
    }
    const clkComp = this.doc.components.find((c) => c.defId === 'clock');
    if (clkComp) {
      const freq = Math.max(0.1, Math.min(4096, Number(clkComp.params.frequency ?? 2)));
      const halfPeriodRealSec = 0.5 / freq;
      this.digitalClockAccumSec += Math.max(0, Math.min(0.1, realDtSec));
      let guard = 0;
      while (this.digitalClockAccumSec >= halfPeriodRealSec && guard++ < 8) {
        this.digitalClockAccumSec -= halfPeriodRealSec;
        this.digitalSolver.tickHalfCycle();
      }
    }
    this.digitalSolver.propagate();

    return this.buildFrame();
  }

  private computeTopologySignature(doc: CircuitDocument): string {
    const comps = doc.components
      .map((c) => {
        const pinsSig = resolveInstancePins(c).map((p) => `${p.id}:${p.bitWidth ?? 1}`).join(',');
        const structExtra =
          c.defId === 'tunnel'
            ? `|L:${String(c.params.label ?? c.label ?? '')}`
            : c.defId === 'pull_resistor'
              ? `|P:${String(c.params.pull ?? '0')}`
              : c.defId === 'blif_circuit'
                ? `|B:${String(c.params.content ?? '').length}`
                : '';
        return `${c.id}:${c.defId}:${c.x},${c.y}:${c.facing}:${c.flipX}:${pinsSig}${structExtra}`;
      })
      .sort()
      .join('|');
    const wires = doc.wires
      .map((w) => `${w.x1},${w.y1}-${w.x2},${w.y2}`)
      .sort()
      .join('|');
    return `${comps}##${wires}`;
  }

  private sampleProbeValue(probe: ProbeChannel, snap: AnalogSnapshot): number {
    if (!this.netlist || !this.doc) return 0;

    if (probe.targetType === 'node') {
      const nodeId = this.netlist.wireNodeMap.get(probe.targetId);
      if (nodeId !== undefined) return snap.nodeVoltages[nodeId] ?? 0;
      const pinNode = this.netlist.pinNodeMap.get(probe.targetId);
      if (pinNode !== undefined) return snap.nodeVoltages[pinNode] ?? 0;
      return 0;
    }

    // Component probe: current if kind==='current', else primary pin voltage
    if (probe.kind === 'current') {
      return snap.branchCurrents.get(probe.targetId) ?? 0;
    }

    const comp = this.doc.components.find((c) => c.id === probe.targetId);
    const def = comp ? COMPONENT_DEF_MAP.get(comp.defId) : undefined;
    if (!comp || !def) return 0;
    const firstPin = typeof def.pins === 'function' ? def.pins(comp.params)[0] : def.pins[0];
    if (!firstPin) return 0;
    const nodeId = this.netlist.pinNodeMap.get(`${comp.id}:${firstPin.id}`) ?? 0;
    return snap.nodeVoltages[nodeId] ?? 0;
  }

  private recordScopePoint(snap: AnalogSnapshot): void {
    if (!this.doc || this.doc.probes.length === 0) return;
    const values = new Map<string, number>();
    for (const p of this.doc.probes) {
      values.set(p.id, this.sampleProbeValue(p, snap));
    }
    this.history.push({ t: snap.time, values });
    if (this.history.length > this.maxHistoryPoints) {
      this.history.splice(0, this.history.length - this.maxHistoryPoints);
    }
  }

  private buildFrame(): SimFrameSnapshot {
    if (!this.doc || !this.netlist || !this.lastAnalogSnap) {
      return this.emptyFrame();
    }

    const snap = this.lastAnalogSnap;
    const wireCurrentsMap = computeWireSegmentCurrents(
      this.doc.wires,
      this.doc.components,
      snap.branchCurrents,
      snap.nodeVoltages,
      this.netlist.pinNodeMap
    );

    const wireNodeMap: Record<string, number> = {};
    for (const [k, v] of this.netlist.wireNodeMap) wireNodeMap[k] = v;

    const pinNodeMap: Record<string, number> = {};
    for (const [k, v] of this.netlist.pinNodeMap) pinNodeMap[k] = v;

    const wireCurrents: Record<string, number> = {};
    for (const [k, v] of wireCurrentsMap) wireCurrents[k] = v;

    const branchCurrents: Record<string, number> = {};
    for (const [k, v] of snap.branchCurrents) branchCurrents[k] = v;

    const glowIntensity: Record<string, number> = {};
    for (const [k, v] of snap.glowIntensity) glowIntensity[k] = v;

    const minTime = snap.time - this.scopeWindowSec;
    const windowPoints = this.history.filter((pt) => pt.t >= minTime);

    const scopeTraces: ScopeTraceData[] = this.doc.probes.map((probe) => {
      const pts = windowPoints.map((pt) => ({
        t: pt.t,
        v: pt.values.get(probe.id) ?? 0
      }));
      return {
        probeId: probe.id,
        label: probe.label,
        color: probe.color,
        kind: probe.kind,
        unit: probe.kind === 'current' ? 'A' : probe.kind === 'voltage' ? 'V' : '',
        points: pts,
        stats: computeTraceStats(pts)
      };
    });

    return {
      time: snap.time,
      converged: snap.converged,
      warnings: this.netlist.warnings,
      nodeVoltages: Array.from(snap.nodeVoltages),
      wireNodeMap,
      pinNodeMap,
      wireCurrents,
      branchCurrents,
      glowIntensity,
      wireLogic: this.digitalSolver.getWireStates(),
      digitalDisplays: this.digitalSolver.getDisplayStates(),
      digitalOscillating: this.digitalSolver.isOscillating(),
      digitalTick: this.digitalSolver.getSimTick(),
      scopeTraces,
      scopeWindowSec: this.scopeWindowSec
    };
  }

  private emptyFrame(): SimFrameSnapshot {
    return {
      time: 0,
      converged: true,
      warnings: [],
      nodeVoltages: [0],
      wireNodeMap: {},
      pinNodeMap: {},
      wireCurrents: {},
      branchCurrents: {},
      glowIntensity: {},
      scopeTraces: [],
      scopeWindowSec: this.scopeWindowSec
    };
  }
}

export function computeTraceStats(points: Array<{ t: number; v: number }>): ScopeStats {
  if (points.length === 0) {
    return { max: 0, min: 0, range: 0, freq: 0, rms: 0 };
  }
  let max = -Infinity;
  let min = Infinity;
  let sumSq = 0;

  for (const pt of points) {
    if (pt.v > max) max = pt.v;
    if (pt.v < min) min = pt.v;
    sumSq += pt.v * pt.v;
  }
  const range = max - min;
  const rms = Math.sqrt(sumSq / points.length);

  // Estimate dominant frequency from rising midpoint crossings
  let freq = 0;
  if (range > 1e-4 && points.length >= 4) {
    const mid = (max + min) * 0.5;
    const crossings: number[] = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (a.v < mid && b.v >= mid) {
        const frac = (mid - a.v) / Math.max(1e-12, b.v - a.v);
        crossings.push(a.t + frac * (b.t - a.t));
      }
    }
    if (crossings.length >= 2) {
      const totalSpan = crossings[crossings.length - 1] - crossings[0];
      if (totalSpan > 0) {
        freq = (crossings.length - 1) / totalSpan;
      }
    }
  }

  return { max, min, range, freq, rms };
}
