import { CircuitDocument, ProbeChannel } from '@/core/types';
import { COMPONENT_DEF_MAP, resolveInstancePins } from '@/registry/componentCatalog';
import { AnalogSnapshot, AnalogSolver } from '@/engine/analog/AnalogSolver';
import { MixedBridge } from '@/engine/bridge/MixedBridge';
import { DigitalSolver, DigitalWireState } from '@/engine/digital/DigitalSolver';
import { isFullyDefined } from '@/engine/digital/LogicValue';
import { createSubcircuitEvaluator } from '@/tools/subcircuits';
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
  pinLogic?: Record<string, string>;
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
  private bridge: MixedBridge | null = null;
  private digitalClockAccumSec = 0;

  private topologySig = '';
  private cachedNetlistPinObj: Record<string, number> = {};
  private cachedNetlistWireObj: Record<string, number> = {};
  private cachedDigitalFlowVersion = -1;
  private cachedDigitalWireCurrents: Record<string, number> = {};
  private scopeWindowSec = 0.05; // 50 ms default window
  private history: Array<{ t: number; values: Map<string, number> }> = [];
  private maxHistoryPoints = 4000;

  public setScopeWindow(sec: number): void {
    this.scopeWindowSec = Math.min(2, Math.max(1e-4, sec));
  }

  public getScopeWindow(): number {
    return this.scopeWindowSec;
  }

  private settleInitialMixed(): void {
    if (!this.doc || !this.analogSolver || !this.netlist || !this.bridge) return;
    for (let pass = 0; pass < 3; pass++) {
      this.digitalSolver.propagate();
      const stamps = this.bridge.buildDacStamps(this.digitalSolver, this.doc.thresholds);
      this.analogSolver.setDacStamps(stamps);
      this.lastAnalogSnap = this.analogSolver.solveDC();
      const changed = this.bridge.syncAnalogToDigital(this.lastAnalogSnap.nodeVoltages, this.digitalSolver);
      if (!changed) break;
    }
    this.digitalSolver.propagate();
  }

  public setDocument(nextDoc: CircuitDocument): SimFrameSnapshot {
    const nextSig = this.computeTopologySignature(nextDoc);
    this.doc = structuredClone(nextDoc);

    if (nextSig !== this.topologySig || !this.analogSolver || !this.netlist) {
      this.topologySig = nextSig;
      this.digitalSolver.setSubcircuitEvaluator(
        createSubcircuitEvaluator(this.doc.subcircuits, resolveInstancePins)
      );
      this.netlist = compileNetlist(this.doc, COMPONENT_DEF_MAP);
      this.refreshCachedNetlistMaps();
      this.analogSolver = new AnalogSolver(this.netlist, this.doc.components);
      this.bridge = new MixedBridge(this.doc, this.netlist, COMPONENT_DEF_MAP, resolveInstancePins);
      this.digitalClockAccumSec = 0;
      this.digitalSolver.setDocument(this.doc);
      this.settleInitialMixed();
      this.history = [];
      this.cachedDigitalFlowVersion = -1;
      if (this.lastAnalogSnap) this.recordScopePoint(this.lastAnalogSnap);
    } else {
      const compMap = new Map(this.doc.components.map((c) => [c.id, c]));
      this.netlist = compileNetlist(this.doc, COMPONENT_DEF_MAP);
      this.refreshCachedNetlistMaps();
      this.analogSolver = new AnalogSolver(this.netlist, this.doc.components);
      this.analogSolver.notifyDiscontinuity();
      this.bridge?.rebuild(this.doc, this.netlist, COMPONENT_DEF_MAP, resolveInstancePins);
      for (const c of this.doc.components) {
        this.digitalSolver.updateComponentParams(c);
      }
      this.digitalSolver.propagate();
      if (this.bridge) {
        this.analogSolver.setDacStamps(this.bridge.buildDacStamps(this.digitalSolver, this.doc.thresholds));
      }
      const prevTime = this.lastAnalogSnap?.time ?? 0;
      if (prevTime === 0) {
        this.lastAnalogSnap = this.analogSolver.solveDC();
      } else {
        this.lastAnalogSnap = this.analogSolver.stepTransient(1e-7);
      }
      if (this.bridge && this.lastAnalogSnap) {
        if (this.bridge.syncAnalogToDigital(this.lastAnalogSnap.nodeVoltages, this.digitalSolver)) {
          this.digitalSolver.propagate();
        }
      }
      void compMap;
    }

    return this.buildFrame();
  }

  public rewind(): SimFrameSnapshot {
    if (!this.doc) return this.emptyFrame();
    this.digitalSolver.setSubcircuitEvaluator(
      createSubcircuitEvaluator(this.doc.subcircuits, resolveInstancePins)
    );
    this.netlist = compileNetlist(this.doc, COMPONENT_DEF_MAP);
    this.refreshCachedNetlistMaps();
    this.analogSolver = new AnalogSolver(this.netlist, this.doc.components);
    this.bridge = new MixedBridge(this.doc, this.netlist, COMPONENT_DEF_MAP, resolveInstancePins);
    this.digitalClockAccumSec = 0;
    this.digitalSolver.reset(true);
    this.settleInitialMixed();
    this.history = [];
    if (this.lastAnalogSnap) this.recordScopePoint(this.lastAnalogSnap);
    return this.buildFrame();
  }

  public stepClock(): SimFrameSnapshot {
    if (!this.doc) return this.emptyFrame();
    this.digitalSolver.tickHalfCycle();
    if (this.bridge && this.analogSolver) {
      this.analogSolver.setDacStamps(this.bridge.buildDacStamps(this.digitalSolver, this.doc.thresholds));
      this.analogSolver.notifyDiscontinuity();
      this.lastAnalogSnap = this.analogSolver.stepTransient(1e-7);
    }
    return this.buildFrame();
  }

  public advance(simDurationSec: number, samplesPerFrame = 8, realDtSec = 0.016): SimFrameSnapshot {
    if (!this.doc || !this.analogSolver || !this.netlist) {
      return this.emptyFrame();
    }

    const hasAnalog = this.analogSolver.hasActiveMatrix();
    const isMixed = this.bridge?.isMixedSignal() ?? false;

    let maxSourceFreq = 0;
    if (hasAnalog) {
      for (const c of this.doc.components) {
        if (c.defId === 'dc_source' && c.params.waveform && c.params.waveform !== 'dc') {
          const f = Number(c.params.frequency ?? 0);
          if (Number.isFinite(f) && f > maxSourceFreq) maxSourceFreq = f;
        }
      }
    }

    const total = Math.max(1e-7, simDurationSec);
    const freqSlices = maxSourceFreq > 0 ? Math.ceil(total * maxSourceFreq * 24) : 1;
    const subSlices = Math.max(1, Math.min(96, Math.max(samplesPerFrame, freqSlices)));
    const sliceDt = total / subSlices;

    const clkComp = this.doc.components.find((c) => c.defId === 'clock');
    const clkRealStep = clkComp ? Math.max(0, Math.min(1.0, realDtSec)) / subSlices : 0;
    const clkHalfPeriod = clkComp
      ? 0.5 / Math.max(0.1, Math.min(4096, Number(clkComp.params.frequency ?? 2)))
      : 0;

    for (let i = 0; i < subSlices; i++) {
      let digitalChanged = false;
      this.digitalSolver.setSimTime((this.lastAnalogSnap?.time ?? 0) + sliceDt);
      if (clkComp) {
        this.digitalClockAccumSec += clkRealStep;
        let guard = 0;
        while (this.digitalClockAccumSec >= clkHalfPeriod && guard++ < 4) {
          this.digitalClockAccumSec -= clkHalfPeriod;
          this.digitalSolver.tickHalfCycle();
          digitalChanged = true;
        }
      }
      if (!digitalChanged) this.digitalSolver.propagate();

      if (isMixed && this.bridge) {
        this.analogSolver.setDacStamps(this.bridge.buildDacStamps(this.digitalSolver, this.doc.thresholds));
        if (digitalChanged) this.analogSolver.notifyDiscontinuity();
      }

      if (hasAnalog || isMixed) {
        this.lastAnalogSnap = this.analogSolver.stepAdaptive(sliceDt, sliceDt);
      } else {
        const curSnap = this.lastAnalogSnap;
        const nextTime = (curSnap?.time ?? 0) + sliceDt;
        if (curSnap) {
          curSnap.time = nextTime;
          curSnap.dt = sliceDt;
        } else {
          this.lastAnalogSnap = this.analogSolver.stepAdaptive(sliceDt, sliceDt);
        }
      }

      // Synchronize analog node thresholds back across ADC bridges immediately at breakpoint
      if (isMixed && this.bridge && this.lastAnalogSnap) {
        if (this.bridge.syncAnalogToDigital(this.lastAnalogSnap.nodeVoltages, this.digitalSolver)) {
          this.digitalSolver.propagate();
          this.analogSolver.setDacStamps(this.bridge.buildDacStamps(this.digitalSolver, this.doc.thresholds));
          this.analogSolver.notifyDiscontinuity();
        }
      }

      if (this.doc.probes.length > 0 && this.lastAnalogSnap) {
        this.recordScopePoint(this.lastAnalogSnap);
      }
    }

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
    const subs = (doc.subcircuits ?? [])
      .map((s) => `${s.id}:${s.components.length}:${s.wires.length}`)
      .join(',');
    return `${comps}##${wires}##${subs}`;
  }

  private sampleProbeValue(probe: ProbeChannel, snap: AnalogSnapshot): number {
    if (!this.netlist || !this.doc) return 0;

    if (probe.targetType === 'node') {
      const nodeId = this.netlist.wireNodeMap.get(probe.targetId);
      const analogV = nodeId !== undefined ? snap.nodeVoltages[nodeId] ?? 0 : 0;
      if (probe.kind !== 'logic' && Math.abs(analogV) > 1e-6) return analogV;
      const dig = this.digitalSolver.getWireStates()[probe.targetId];
      if (dig) {
        if (dig.state === '1') return this.doc.thresholds.voh;
        if (dig.state === '0') return this.doc.thresholds.vol;
        if (dig.state === 'Z') return (this.doc.thresholds.vol + this.doc.thresholds.voh) * 0.5;
        if (dig.state === 'BUS') return parseInt(dig.label, 16) || 0;
        return this.doc.thresholds.voh;
      }
      return analogV;
    }

    if (probe.kind === 'current') {
      return snap.branchCurrents.get(probe.targetId) ?? 0;
    }

    const comp = this.doc.components.find((c) => c.id === probe.targetId);
    const def = comp ? COMPONENT_DEF_MAP.get(comp.defId) : undefined;
    if (!comp || !def) return 0;
    const firstPin = typeof def.pins === 'function' ? def.pins(comp.params)[0] : def.pins[0];
    if (!firstPin) return 0;
    if (def.domain === 'digital' && (probe.kind === 'logic' || this.bridge?.isMixedSignal() !== true)) {
      const lv = this.digitalSolver.getPortValue(comp.id, firstPin.id);
      if (isFullyDefined(lv)) {
        return lv.width === 1 ? (lv.value !== 0n ? this.doc.thresholds.voh : this.doc.thresholds.vol) : Number(lv.value);
      }
    }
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

  private refreshCachedNetlistMaps(): void {
    const wireNodeMap: Record<string, number> = {};
    const pinNodeMap: Record<string, number> = {};
    if (this.netlist) {
      for (const [k, v] of this.netlist.wireNodeMap) wireNodeMap[k] = v;
      for (const [k, v] of this.netlist.pinNodeMap) pinNodeMap[k] = v;
    }
    this.cachedNetlistWireObj = wireNodeMap;
    this.cachedNetlistPinObj = pinNodeMap;
  }

  private buildFrame(): SimFrameSnapshot {
    if (!this.doc || !this.netlist || !this.lastAnalogSnap) {
      return this.emptyFrame();
    }

    const snap = this.lastAnalogSnap;
    const isMixed = this.bridge?.isMixedSignal() ?? false;
    const hasAnalog = this.analogSolver?.hasActiveMatrix() ?? false;
    let wireCurrents: Record<string, number> = {};
    if (hasAnalog || isMixed) {
      const dacCurrents =
        isMixed && this.bridge
          ? this.bridge.getDacPinCurrents(this.digitalSolver, snap.nodeVoltages, this.doc.thresholds)
          : undefined;
      const digFlow = this.digitalSolver.getActiveSignalFlowInjections();
      const mergedPinCurrents = new Map(snap.pinCurrents);
      for (const [k, v] of digFlow) {
        if (!mergedPinCurrents.has(k) && !dacCurrents?.has(k)) {
          mergedPinCurrents.set(k, v);
        }
      }
      const wireCurrentsMap = computeWireSegmentCurrents(
        this.doc.wires,
        this.doc.components,
        mergedPinCurrents,
        dacCurrents
      );
      for (const [k, v] of wireCurrentsMap) wireCurrents[k] = v;
    } else {
      const ver = this.digitalSolver.getStateVersion();
      if (this.cachedDigitalFlowVersion !== ver) {
        const flowMap = computeWireSegmentCurrents(
          this.doc.wires,
          this.doc.components,
          this.digitalSolver.getActiveSignalFlowInjections()
        );
        const obj: Record<string, number> = {};
        for (const [k, v] of flowMap) obj[k] = v;
        this.cachedDigitalWireCurrents = obj;
        this.cachedDigitalFlowVersion = ver;
      }
      wireCurrents = this.cachedDigitalWireCurrents;
    }

    const wireNodeMap = this.cachedNetlistWireObj;
    const pinNodeMap = this.cachedNetlistPinObj;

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
      pinLogic: this.digitalSolver.getPinLogicStates(),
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
