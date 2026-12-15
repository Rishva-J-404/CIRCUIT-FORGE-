import {
  CircuitDocument,
  ComponentInstance,
  PinSpec,
  Point,
  WireSegment
} from '@/core/types';
import { localToWorld, normalizeWires, pointKey } from '@/core/wireGeometry';
import {
  BIT_E,
  BIT_ONE,
  BIT_Z,
  BIT_ZERO,
  combineValues,
  errorValue,
  formatLogicValue,
  getBit,
  knownValue,
  LogicValue,
  pullEachBitTowards,
  setBit,
  unknownValue,
  VALUE_NIL
} from './LogicValue';
import { evaluateCoreLogicComponent, EvalContext } from './evaluators/coreLogic';
import { evaluateArithmeticComponent } from './evaluators/arithAndFp';
import { evaluateMemoryAndIoComponent } from './evaluators/memoryAndIo';
import { evaluateTtlComponent } from './evaluators/ttl74xx';
import { evaluateBlifComponent } from './evaluators/blif';

export type DigitalPinResolver = (inst: ComponentInstance) => PinSpec[];

export interface SplitterBitSlot {
  splitIndex: number;
  localBit: number;
}

export function getSplitterSpec(params: ComponentInstance['params']): {
  width: number;
  fanout: number;
  splitWidths: number[];
  assignments: SplitterBitSlot[];
} {
  const width = Math.max(1, Math.min(64, Math.floor(Number(params.width ?? params.incoming ?? 4))));
  const fanout = Math.max(1, Math.min(width, Math.floor(Number(params.fanout ?? width))));
  const splitWidths = Array(fanout).fill(0);
  const bitOwners: number[] = [];

  const rawMap = String(params.bitMapping ?? '').trim();
  const parsedMap = rawMap
    ? rawMap.split(/[,\s]+/).map((s) => Math.max(0, Math.min(fanout - 1, Math.floor(Number(s)))))
    : [];

  for (let b = 0; b < width; b++) {
    const owner =
      parsedMap.length === width && Number.isFinite(parsedMap[b])
        ? parsedMap[b]
        : Math.min(fanout - 1, Math.floor((b * fanout) / width));
    bitOwners.push(owner);
  }

  const assignments: SplitterBitSlot[] = [];
  for (let b = 0; b < width; b++) {
    const owner = bitOwners[b];
    const localBit = splitWidths[owner];
    splitWidths[owner]++;
    assignments.push({ splitIndex: owner, localBit });
  }

  return { width, fanout, splitWidths, assignments };
}

interface SimEvent {
  tick: number;
  serial: number;
  compId: string;
  pinId: string;
  val: LogicValue;
}

class EventMinHeap {
  private items: SimEvent[] = [];

  get size(): number {
    return this.items.length;
  }

  clear(): void {
    this.items.length = 0;
  }

  peekTick(): number | undefined {
    return this.items[0]?.tick;
  }

  push(ev: SimEvent): void {
    const arr = this.items;
    arr.push(ev);
    let idx = arr.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      const p = arr[parent];
      if (p.tick < ev.tick || (p.tick === ev.tick && p.serial <= ev.serial)) break;
      arr[idx] = p;
      idx = parent;
    }
    arr[idx] = ev;
  }

  pop(): SimEvent | undefined {
    const arr = this.items;
    if (arr.length === 0) return undefined;
    const top = arr[0];
    const last = arr.pop()!;
    if (arr.length > 0) {
      arr[0] = last;
      let idx = 0;
      const len = arr.length;
      while (true) {
        let best = idx;
        const left = idx * 2 + 1;
        const right = left + 1;
        if (left < len && (arr[left].tick < arr[best].tick || (arr[left].tick === arr[best].tick && arr[left].serial < arr[best].serial))) {
          best = left;
        }
        if (right < len && (arr[right].tick < arr[best].tick || (arr[right].tick === arr[best].tick && arr[right].serial < arr[best].serial))) {
          best = right;
        }
        if (best === idx) break;
        [arr[idx], arr[best]] = [arr[best], arr[idx]];
        idx = best;
      }
    }
    return top;
  }
}

interface CompiledPin {
  compId: string;
  pinId: string;
  role: PinSpec['role'];
  bitWidth: number;
  pointKey: string;
  geomNetId: number;
  connected: boolean;
}

export interface DigitalWireState {
  width: number;
  state: '0' | '1' | 'Z' | 'E' | 'BUS';
  label: string;
}

export interface DigitalSolverOptions {
  resolvePins: DigitalPinResolver;
  maxIterations?: number;
  evaluateSubcircuit?: (inst: ComponentInstance, ctx: EvalContext) => boolean;
}

const POLYMORPHIC_WIDTH_DEFS = new Set(['pull_resistor', 'probe', 'tunnel', 'noconnect']);

export class DigitalSolver {
  private readonly resolvePins: DigitalPinResolver;
  private readonly maxIterations: number;
  private evaluateSubcircuit?: (inst: ComponentInstance, ctx: EvalContext) => boolean;

  private doc: CircuitDocument | null = null;
  private compMap = new Map<string, ComponentInstance>();
  private digitalComps: ComponentInstance[] = [];
  private normalizedWires: WireSegment[] = [];

  private geomNetWidth = new Map<number, number>();
  private geomWidthMismatch = new Set<number>();
  private geomNetWireIds = new Map<number, string[]>();
  private compiledPins = new Map<string, CompiledPin>(); // compId:pinId -> CompiledPin

  // Thread Union-Find & incidence tables
  private threadOffset = new Map<number, number>(); // geomNetId -> base thread id
  private threadWidth = new Map<number, number>(); // geomNetId -> allocated width
  private threadParent: number[] = [];
  private threadDrivers = new Map<number, Array<{ compId: string; pinId: string; bitIdx: number }>>();
  private threadListeners = new Map<number, Set<string>>();
  private threadPulls = new Map<number, Set<0 | 1>>();
  private threadValues = new Map<number, LogicValue>(); // rootThread -> 1-bit LogicValue

  // Simulation runtime state
  private simTick = 0;
  private nextSerial = 1;
  private halfClockCycle = 0;
  private simTimeSec = 0;
  private oscillationDetected = false;

  private heap = new EventMinHeap();
  private pinOutputs = new Map<string, LogicValue>(); // compId:pinId -> committed output
  private scheduledLast = new Map<string, LogicValue>(); // compId:pinId -> latest scheduled output
  private externalDrivers = new Map<string, LogicValue>(); // for analog->digital bridges
  private compStates = new Map<string, Map<string, unknown>>();
  private displays = new Map<string, Record<string, unknown>>();
  private dirtyComps = new Set<string>();
  private continuousComps: string[] = [];
  private stateVersion = 1;
  private cachedWireStatesVersion = -1;
  private cachedWireStates: Record<string, DigitalWireState> = {};
  private cachedDisplaysVersion = -1;
  private cachedDisplays: Record<string, Record<string, unknown>> = {};
  private cachedPinLogicVersion = -1;
  private cachedPinLogic: Record<string, '0' | '1' | 'Z' | 'E' | 'BUS'> = {};
  private cachedFlowVersion = -1;
  private cachedFlowInject = new Map<string, number>();

  getStateVersion(): number {
    return this.stateVersion;
  }

  constructor(opts: DigitalSolverOptions) {
    this.resolvePins = opts.resolvePins;
    this.maxIterations = opts.maxIterations ?? 1000;
    this.evaluateSubcircuit = opts.evaluateSubcircuit;
  }

  getSimTick(): number {
    return this.simTick;
  }

  getHalfClockCycle(): number {
    return this.halfClockCycle;
  }

  isOscillating(): boolean {
    return this.oscillationDetected;
  }

  setSimTime(sec: number): void {
    this.simTimeSec = sec;
    // Mark continuous-time digital sources dirty (por, ne555, 74123) in O(continuousComps)
    for (const cid of this.continuousComps) {
      this.dirtyComps.add(cid);
    }
  }

  setSubcircuitEvaluator(fn: (inst: ComponentInstance, ctx: EvalContext) => boolean): void {
    this.evaluateSubcircuit = fn;
  }

  private pinKey(compId: string, pinId: string): string {
    return `${compId}:${pinId}`;
  }

  private findThread(x: number): number {
    let root = x;
    while (this.threadParent[root] !== root) root = this.threadParent[root];
    let cur = x;
    while (cur !== root) {
      const next = this.threadParent[cur];
      this.threadParent[cur] = root;
      cur = next;
    }
    return root;
  }

  private unionThreads(a: number, b: number): void {
    const ra = this.findThread(a);
    const rb = this.findThread(b);
    if (ra !== rb) this.threadParent[rb] = ra;
  }

  setDocument(doc: CircuitDocument): void {
    this.doc = doc;
    this.reset(true);
  }

  reset(clearPersistentState = false): void {
    this.simTick = 0;
    this.nextSerial = 1;
    this.halfClockCycle = 0;
    this.simTimeSec = 0;
    this.oscillationDetected = false;
    this.heap.clear();
    this.pinOutputs.clear();
    this.scheduledLast.clear();
    this.externalDrivers.clear();
    this.displays.clear();
    if (clearPersistentState) this.compStates.clear();
    this.dirtyComps.clear();
    this.stateVersion++;
    if (this.doc) {
      this.compileTopology(this.doc);
      for (const c of this.digitalComps) this.dirtyComps.add(c.id);
    }
  }

  private compileTopology(doc: CircuitDocument): void {
    this.compMap.clear();
    this.digitalComps = [];
    this.continuousComps = [];
    this.geomNetWidth.clear();
    this.geomWidthMismatch.clear();
    this.geomNetWireIds.clear();
    this.compiledPins.clear();
    this.threadOffset.clear();
    this.threadWidth.clear();
    this.threadParent = [];
    this.threadDrivers.clear();
    this.threadListeners.clear();
    this.threadPulls.clear();
    this.threadValues.clear();

    const pinPoints: Point[] = [];
    const compWorldPins = new Map<string, Array<{ spec: PinSpec; world: Point; width: number }>>();

    for (const inst of doc.components) {
      this.compMap.set(inst.id, inst);
      const specs = this.resolvePins(inst);
      const list: Array<{ spec: PinSpec; world: Point; width: number }> = [];
      let hasDigitalPin = false;
      for (const sp of specs) {
        const w = this.resolvePinBitWidth(inst, sp);
        const pt = localToWorld(inst, { x: sp.x, y: sp.y });
        list.push({ spec: sp, world: pt, width: w });
        if (sp.role !== 'analog') {
          pinPoints.push(pt);
          hasDigitalPin = true;
        }
      }
      if (hasDigitalPin || inst.defId === 'pull_resistor' || inst.defId === 'tunnel' || inst.defId === 'splitter') {
        this.digitalComps.push(inst);
        compWorldPins.set(inst.id, list);
        if (inst.defId === 'por' || inst.defId === 'ne555' || inst.defId === 'ttl_74123' || inst.defId === '74123') {
          this.continuousComps.push(inst.id);
        }
      }
    }

    let nextWireId = 1;
    this.normalizedWires = normalizeWires(doc.wires, pinPoints, () => `__dnw_${nextWireId++}`);

    // Geometric point Union-Find across wires and matching tunnels
    const pointToId = new Map<string, number>();
    const ptParent: number[] = [];
    const ensurePt = (k: string): number => {
      let id = pointToId.get(k);
      if (id === undefined) {
        id = ptParent.length;
        pointToId.set(k, id);
        ptParent.push(id);
      }
      return id;
    };
    const findPt = (x: number): number => {
      let r = x;
      while (ptParent[r] !== r) r = ptParent[r];
      let c = x;
      while (c !== r) {
        const n = ptParent[c];
        ptParent[c] = r;
        c = n;
      }
      return r;
    };
    const unionPt = (a: number, b: number) => {
      const ra = findPt(a);
      const rb = findPt(b);
      if (ra !== rb) ptParent[rb] = ra;
    };

    const incidentPoints = new Set<string>();
    for (const w of this.normalizedWires) {
      const k1 = pointKey({ x: w.x1, y: w.y1 });
      const k2 = pointKey({ x: w.x2, y: w.y2 });
      incidentPoints.add(k1);
      incidentPoints.add(k2);
      unionPt(ensurePt(k1), ensurePt(k2));
    }

    // Group matching tunnels
    const tunnelAnchors = new Map<string, number>();
    for (const inst of this.digitalComps) {
      const pins = compWorldPins.get(inst.id) ?? [];
      for (const p of pins) {
        const k = pointKey(p.world);
        const pid = ensurePt(k);
        if (inst.defId === 'tunnel') {
          const tName = String(inst.params.label ?? inst.label ?? '').trim();
          if (tName) {
            const first = tunnelAnchors.get(tName);
            if (first === undefined) tunnelAnchors.set(tName, pid);
            else unionPt(first, pid);
          }
        }
      }
    }

    // Track pin multiplicity per pointKey to detect abutment connection without wires
    const pinCountAtPoint = new Map<string, number>();
    for (const [, list] of compWorldPins) {
      for (const item of list) {
        const k = pointKey(item.world);
        pinCountAtPoint.set(k, (pinCountAtPoint.get(k) ?? 0) + 1);
      }
    }

    // Register compiled pins and deduce width per geomNetId
    const digitalNets = new Set<number>();
    for (const inst of this.digitalComps) {
      const list = compWorldPins.get(inst.id) ?? [];
      for (const item of list) {
        const pk = pointKey(item.world);
        const netId = findPt(ensurePt(pk));
        digitalNets.add(netId);
        const connected = incidentPoints.has(pk) || (pinCountAtPoint.get(pk) ?? 0) > 1;
        const cp: CompiledPin = {
          compId: inst.id,
          pinId: item.spec.id,
          role: item.spec.role,
          bitWidth: item.width,
          pointKey: pk,
          geomNetId: netId,
          connected
        };
        this.compiledPins.set(this.pinKey(inst.id, item.spec.id), cp);

        if (!POLYMORPHIC_WIDTH_DEFS.has(inst.defId)) {
          const prevW = this.geomNetWidth.get(netId);
          if (prevW === undefined) {
            this.geomNetWidth.set(netId, item.width);
          } else if (prevW !== item.width) {
            this.geomWidthMismatch.add(netId);
            this.geomNetWidth.set(netId, Math.max(prevW, item.width));
          }
        }
      }
    }

    // Map original document wire IDs ONLY on nets attached to at least one digital component
    for (const w of doc.wires) {
      const netId = findPt(ensurePt(pointKey({ x: w.x1, y: w.y1 })));
      if (!digitalNets.has(netId)) continue;
      if (!this.geomNetWireIds.has(netId)) this.geomNetWireIds.set(netId, []);
      this.geomNetWireIds.get(netId)!.push(w.id);
      if (!this.geomNetWidth.has(netId)) this.geomNetWidth.set(netId, 1);
    }

    // Allocate 1-bit thread slots per geomNetId
    for (const [netId, w] of this.geomNetWidth) {
      const allocW = Math.max(1, w);
      this.threadOffset.set(netId, this.threadParent.length);
      this.threadWidth.set(netId, allocW);
      for (let b = 0; b < allocW; b++) {
        this.threadParent.push(this.threadParent.length);
      }
    }

    // Union splitter bit threads across combined & split pins
    for (const inst of this.digitalComps) {
      if (inst.defId !== 'splitter') continue;
      const spec = getSplitterSpec(inst.params);
      const comb =
        this.compiledPins.get(this.pinKey(inst.id, 'combined')) ??
        this.compiledPins.get(this.pinKey(inst.id, 'bus'));
      if (!comb) continue;
      const combBase = this.threadOffset.get(comb.geomNetId);
      const combW = this.threadWidth.get(comb.geomNetId) ?? 0;
      if (combBase === undefined) continue;

      for (let b = 0; b < spec.width && b < combW; b++) {
        const slot = spec.assignments[b];
        const endPin =
          this.compiledPins.get(this.pinKey(inst.id, `split${slot.splitIndex}`)) ??
          this.compiledPins.get(this.pinKey(inst.id, `b${slot.splitIndex}`));
        if (!endPin) continue;
        const endBase = this.threadOffset.get(endPin.geomNetId);
        const endW = this.threadWidth.get(endPin.geomNetId) ?? 0;
        if (endBase !== undefined && slot.localBit < endW) {
          this.unionThreads(combBase + b, endBase + slot.localBit);
        }
      }
    }

    // Register drivers, listeners, and pull resistors onto root threads
    for (const inst of this.digitalComps) {
      const list = compWorldPins.get(inst.id) ?? [];
      for (const item of list) {
        const cp = this.compiledPins.get(this.pinKey(inst.id, item.spec.id));
        if (!cp) continue;
        const base = this.threadOffset.get(cp.geomNetId);
        const netW = this.threadWidth.get(cp.geomNetId) ?? 1;
        if (base === undefined) continue;

        if (inst.defId === 'pull_resistor') {
          const pullBit: 0 | 1 = String(inst.params.pull ?? '0') === '1' ? 1 : 0;
          for (let b = 0; b < netW; b++) {
            const root = this.findThread(base + b);
            if (!this.threadPulls.has(root)) this.threadPulls.set(root, new Set());
            this.threadPulls.get(root)!.add(pullBit);
          }
          continue;
        }

        if (inst.defId === 'splitter' || inst.defId === 'tunnel' || inst.defId === 'noconnect') {
          continue;
        }

        const w = item.width;
        for (let b = 0; b < w && b < netW; b++) {
          const root = this.findThread(base + b);
          if (cp.role === 'output' || cp.role === 'inout') {
            if (!this.threadDrivers.has(root)) this.threadDrivers.set(root, []);
            this.threadDrivers.get(root)!.push({ compId: inst.id, pinId: cp.pinId, bitIdx: b });
          }
          if (cp.role === 'input' || cp.role === 'inout') {
            if (!this.threadListeners.has(root)) this.threadListeners.set(root, new Set());
            this.threadListeners.get(root)!.add(inst.id);
          }
        }
      }
    }

    // Initialize every root thread value
    for (let i = 0; i < this.threadParent.length; i++) {
      const root = this.findThread(i);
      if (!this.threadValues.has(root)) {
        this.recomputeThread(root);
      }
    }
  }

  private resolvePinBitWidth(inst: ComponentInstance, sp: PinSpec): number {
    if (typeof sp.bitWidth === 'number') return sp.bitWidth;
    if (typeof sp.bitWidth === 'string' && sp.bitWidth.startsWith('param:')) {
      const k = sp.bitWidth.slice(6);
      const n = Number(inst.params[k]);
      return Number.isFinite(n) && n >= 1 ? Math.min(64, Math.floor(n)) : 1;
    }
    return 1;
  }

  private recomputeThread(root: number): boolean {
    const prev = this.threadValues.get(root) ?? BIT_Z;
    let acc: LogicValue = VALUE_NIL;

    const drivers = this.threadDrivers.get(root);
    if (drivers) {
      for (const drv of drivers) {
        const k = this.pinKey(drv.compId, drv.pinId);
        const val = this.externalDrivers.get(k) ?? this.pinOutputs.get(k);
        if (!val || val.width === 0) continue;
        const bit = getBit(val, drv.bitIdx);
        acc = acc === VALUE_NIL ? bit : combineValues(acc, bit);
      }
    }

    if (acc === VALUE_NIL) acc = BIT_Z;

    const pulls = this.threadPulls.get(root);
    if (acc === BIT_Z && pulls && pulls.size > 0) {
      if (pulls.size === 1) {
        acc = pulls.has(1) ? BIT_ONE : BIT_ZERO;
      } else {
        acc = pullEachBitTowards(BIT_Z, BIT_E);
      }
    }

    this.threadValues.set(root, acc);
    return prev !== acc;
  }

  getPortValue(compId: string, pinId: string): LogicValue {
    const cp = this.compiledPins.get(this.pinKey(compId, pinId));
    if (!cp) return BIT_Z;
    if (this.geomWidthMismatch.has(cp.geomNetId)) {
      return errorValue(cp.bitWidth);
    }
    const base = this.threadOffset.get(cp.geomNetId);
    const netW = this.threadWidth.get(cp.geomNetId) ?? cp.bitWidth;
    if (base === undefined) return unknownValue(cp.bitWidth);

    if (cp.bitWidth === 1) {
      if (netW < 1) return BIT_E;
      return this.threadValues.get(this.findThread(base)) ?? BIT_Z;
    }

    let out = knownValue(cp.bitWidth, 0n);
    for (let b = 0; b < cp.bitWidth; b++) {
      if (b >= netW) {
        out = setBit(out, b, BIT_E);
      } else {
        const root = this.findThread(base + b);
        const bit = this.threadValues.get(root) ?? BIT_Z;
        out = setBit(out, b, bit);
      }
    }
    return out;
  }

  setExternalInput(compId: string, pinId: string, val: LogicValue): void {
    const k = this.pinKey(compId, pinId);
    const prev = this.externalDrivers.get(k);
    if (
      prev &&
      prev.width === val.width &&
      prev.value === val.value &&
      prev.unknown === val.unknown &&
      prev.error === val.error
    ) {
      return;
    }
    this.externalDrivers.set(k, val);
    const cp = this.compiledPins.get(k);
    if (!cp) return;
    const base = this.threadOffset.get(cp.geomNetId);
    if (base === undefined) return;

    // Register external driver onto thread if not yet registered
    const netW = this.threadWidth.get(cp.geomNetId) ?? cp.bitWidth;
    for (let b = 0; b < cp.bitWidth && b < netW; b++) {
      const root = this.findThread(base + b);
      if (!this.threadDrivers.has(root)) this.threadDrivers.set(root, []);
      const list = this.threadDrivers.get(root)!;
      if (!list.some((d) => d.compId === compId && d.pinId === pinId && d.bitIdx === b)) {
        list.push({ compId, pinId, bitIdx: b });
      }
      if (this.recomputeThread(root)) {
        this.stateVersion++;
        const listeners = this.threadListeners.get(root);
        if (listeners) listeners.forEach((cid) => this.dirtyComps.add(cid));
      }
    }
  }

  private evaluateSingleComponent(inst: ComponentInstance): void {
    let compState = this.compStates.get(inst.id);
    if (!compState) {
      compState = new Map();
      this.compStates.set(inst.id, compState);
    }

    const ctx: EvalContext = {
      getPort: (pinId) => this.getPortValue(inst.id, pinId),
      isConnected: (pinId) => this.compiledPins.get(this.pinKey(inst.id, pinId))?.connected ?? false,
      setPort: (pinId, val, delay = 1) => {
        const k = this.pinKey(inst.id, pinId);
        const prev = this.scheduledLast.get(k);
        if (
          prev &&
          prev.width === val.width &&
          prev.value === val.value &&
          prev.unknown === val.unknown &&
          prev.error === val.error
        ) {
          return;
        }
        this.scheduledLast.set(k, val);
        const targetTick = this.simTick + Math.max(1, Math.floor(delay));
        this.heap.push({
          tick: targetTick,
          serial: this.nextSerial++,
          compId: inst.id,
          pinId,
          val
        });
      },
      getState: <T>(key: string, init: () => T): T => {
        if (!compState!.has(key)) compState!.set(key, init());
        return compState!.get(key) as T;
      },
      setDisplay: (data) => {
        this.displays.set(inst.id, data);
        this.stateVersion++;
      },
      halfClockCycle: this.halfClockCycle,
      simTimeSec: this.simTimeSec
    };

    if (inst.defId === 'subcircuit' && this.evaluateSubcircuit) {
      this.evaluateSubcircuit(inst, ctx);
      return;
    }
    if (inst.defId === 'blif_circuit') {
      evaluateBlifComponent(inst, ctx);
      return;
    }
    if (evaluateCoreLogicComponent(inst, ctx)) return;
    if (evaluateArithmeticComponent(inst, ctx)) return;
    if (evaluateMemoryAndIoComponent(inst, ctx)) return;
    evaluateTtlComponent(inst, ctx);
  }

  /** Flush dirty evaluations & process event queue until quiescence or oscillation limit. */
  propagate(maxTickDelta?: number): { iterations: number; oscillating: boolean } {
    this.oscillationDetected = false;
    const stopTick = maxTickDelta !== undefined ? this.simTick + maxTickDelta : Number.POSITIVE_INFINITY;
    let iterations = 0;

    while (iterations < this.maxIterations) {
      if (this.dirtyComps.size > 0) {
        const batch = [...this.dirtyComps];
        this.dirtyComps.clear();
        for (const cid of batch) {
          const inst = this.compMap.get(cid);
          if (inst) this.evaluateSingleComponent(inst);
        }
      }

      const nextTick = this.heap.peekTick();
      if (nextTick === undefined || nextTick > stopTick) break;

      this.simTick = nextTick;
      iterations++;

      const changedThreads = new Set<number>();
      while (this.heap.peekTick() === nextTick) {
        const ev = this.heap.pop()!;
        const k = this.pinKey(ev.compId, ev.pinId);
        this.pinOutputs.set(k, ev.val);

        const cp = this.compiledPins.get(k);
        if (!cp) continue;
        const base = this.threadOffset.get(cp.geomNetId);
        const netW = this.threadWidth.get(cp.geomNetId) ?? cp.bitWidth;
        if (base === undefined) continue;

        for (let b = 0; b < cp.bitWidth && b < netW; b++) {
          const root = this.findThread(base + b);
          if (this.recomputeThread(root)) {
            changedThreads.add(root);
          }
        }
      }

      for (const root of changedThreads) {
        const listeners = this.threadListeners.get(root);
        if (listeners) listeners.forEach((cid) => this.dirtyComps.add(cid));
      }
      if (changedThreads.size > 0) this.stateVersion++;

      // If no listeners but there are displays/outputs (e.g. LED/7seg/pin_out), evaluate listeners once
    }

    if (iterations >= this.maxIterations && (this.dirtyComps.size > 0 || this.heap.size > 0)) {
      this.oscillationDetected = true;
      this.heap.clear();
      this.dirtyComps.clear();
    }

    return { iterations, oscillating: this.oscillationDetected };
  }

  tickHalfCycle(): { iterations: number; oscillating: boolean } {
    this.halfClockCycle++;
    for (const c of this.digitalComps) {
      if (c.defId === 'clock') this.dirtyComps.add(c.id);
    }
    return this.propagate();
  }

  updateComponentParams(inst: ComponentInstance): void {
    const existing = this.compMap.get(inst.id);
    if (existing) {
      existing.params = { ...inst.params };
      existing.label = inst.label;
      this.dirtyComps.add(inst.id);
      this.stateVersion++;
    }
  }

  getWireStates(): Record<string, DigitalWireState> {
    if (this.cachedWireStatesVersion === this.stateVersion) {
      return this.cachedWireStates;
    }
    const result: Record<string, DigitalWireState> = {};
    for (const [netId, wireIds] of this.geomNetWireIds) {
      const w = this.threadWidth.get(netId) ?? 1;
      const base = this.threadOffset.get(netId);
      let state: DigitalWireState['state'] = 'BUS';
      let label: string;

      if (w === 1 && !this.geomWidthMismatch.has(netId)) {
        const bit = base !== undefined ? this.threadValues.get(this.findThread(base)) ?? BIT_Z : BIT_Z;
        if (bit === BIT_ONE) state = '1';
        else if (bit === BIT_ZERO) state = '0';
        else if (bit === BIT_Z) state = 'Z';
        else state = 'E';
        label = state;
      } else {
        let val = unknownValue(w);
        if (this.geomWidthMismatch.has(netId)) {
          val = errorValue(w);
        } else if (base !== undefined) {
          val = knownValue(w, 0n);
          for (let b = 0; b < w; b++) {
            const root = this.findThread(base + b);
            val = setBit(val, b, this.threadValues.get(root) ?? BIT_Z);
          }
        }
        if (val.error !== 0n) state = 'E';
        else if (w === 1) {
          if (val === BIT_ONE) state = '1';
          else if (val === BIT_ZERO) state = '0';
          else if (val === BIT_Z) state = 'Z';
          else state = 'E';
        } else if (val.unknown === (1n << BigInt(w)) - 1n) {
          state = 'Z';
        }
        label = w > 1 ? formatLogicValue(val, '16') : state;
      }

      const entry: DigitalWireState = { width: w, state, label };
      for (const wid of wireIds) result[wid] = entry;
    }
    this.cachedWireStates = result;
    this.cachedWireStatesVersion = this.stateVersion;
    return result;
  }

  getDisplayStates(): Record<string, Record<string, unknown>> {
    if (this.cachedDisplaysVersion === this.stateVersion) {
      return this.cachedDisplays;
    }
    const out: Record<string, Record<string, unknown>> = {};
    this.displays.forEach((v, k) => {
      out[k] = v;
    });
    this.cachedDisplays = out;
    this.cachedDisplaysVersion = this.stateVersion;
    return out;
  }

  getPinLogicStates(): Record<string, '0' | '1' | 'Z' | 'E' | 'BUS'> {
    if (this.cachedPinLogicVersion === this.stateVersion) {
      return this.cachedPinLogic;
    }
    const out: Record<string, '0' | '1' | 'Z' | 'E' | 'BUS'> = {};
    for (const [key, cp] of this.compiledPins) {
      if (this.geomWidthMismatch.has(cp.geomNetId)) {
        out[key] = 'E';
        continue;
      }
      const base = this.threadOffset.get(cp.geomNetId);
      if (base === undefined) {
        out[key] = 'Z';
        continue;
      }
      if (cp.bitWidth === 1) {
        const bit = this.threadValues.get(this.findThread(base)) ?? BIT_Z;
        out[key] = bit === BIT_ONE ? '1' : bit === BIT_ZERO ? '0' : bit === BIT_Z ? 'Z' : 'E';
      } else {
        const val = this.getPortValue(cp.compId, cp.pinId);
        out[key] = val.error !== 0n ? 'E' : val.unknown !== 0n ? 'Z' : 'BUS';
      }
    }
    this.cachedPinLogic = out;
    this.cachedPinLogicVersion = this.stateVersion;
    return out;
  }

  getActiveSignalFlowInjections(): Map<string, number> {
    if (this.cachedFlowVersion === this.stateVersion) {
      return this.cachedFlowInject;
    }
    const flow = new Map<string, number>();
    const driversByNet = new Map<number, string[]>();
    const sinksByNet = new Map<number, string[]>();

    for (const [key, cp] of this.compiledPins) {
      if (!cp.connected) continue;
      if (cp.role === 'output') {
        const drvVal = this.externalDrivers.get(key) ?? this.pinOutputs.get(key);
        if (drvVal && drvVal.error === 0n && drvVal.unknown === 0n && drvVal.value !== 0n) {
          const list = driversByNet.get(cp.geomNetId) ?? [];
          list.push(key);
          driversByNet.set(cp.geomNetId, list);
        }
      } else if (cp.role === 'input') {
        const base = this.threadOffset.get(cp.geomNetId);
        const bit = base !== undefined ? this.threadValues.get(this.findThread(base)) : undefined;
        if (bit === BIT_ONE || (cp.bitWidth > 1 && base !== undefined)) {
          const list = sinksByNet.get(cp.geomNetId) ?? [];
          list.push(key);
          sinksByNet.set(cp.geomNetId, list);
        }
      }
    }

    for (const [netId, drivers] of driversByNet) {
      const sinks = sinksByNet.get(netId);
      if (!sinks || sinks.length === 0) continue;
      const totalFlow = 0.008;
      const perDriver = totalFlow / drivers.length;
      const perSink = -totalFlow / sinks.length;
      for (const dk of drivers) flow.set(dk, (flow.get(dk) ?? 0) + perDriver);
      for (const sk of sinks) flow.set(sk, (flow.get(sk) ?? 0) + perSink);
    }

    this.cachedFlowInject = flow;
    this.cachedFlowVersion = this.stateVersion;
    return flow;
  }

  getPinSummary(compId: string, pinId: string): LogicValue {
    return this.getPortValue(compId, pinId);
  }
}
