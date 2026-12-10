import {
  BridgeThresholds,
  CircuitDocument,
  ComponentDef,
  ComponentInstance
} from '@/core/types';
import { DacTheveninStamp } from '@/engine/analog/AnalogSolver';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { BIT_ONE, BIT_ZERO, LogicValue } from '@/engine/digital/LogicValue';
import { CompiledNetlist } from '@/engine/netlist/compileNetlist';

export interface BridgeAdcPin {
  nodeId: number;
  compId: string;
  pinId: string;
  vil: number;
  vih: number;
}

export interface BridgeDacNode {
  nodeId: number;
  drivers: Array<{ compId: string; pinId: string }>;
}

const SCHMITT_DEFS = new Set([
  'ttl_7413',
  'ttl_7414',
  'ttl_7418',
  'ttl_7419',
  'ttl_7424',
  'ttl_74132',
  '7413',
  '7414',
  '7418',
  '7419',
  '7424',
  '74132'
]);

/**
 * Coordinates mixed-signal boundaries across all shared analog + digital nodes:
 *  - Analog -> Digital: per-pin Schmitt ADC with configurable (Vil, Vih) hysteresis
 *  - Digital -> Analog: Norton/Thevenin DAC source (Vol / Voh / Rout)
 */
export class MixedBridge {
  private adcPins: BridgeAdcPin[] = [];
  private dacNodes: BridgeDacNode[] = [];
  private adcState = new Map<string, LogicValue>();
  private hasBridgeNodes = false;

  constructor(
    doc: CircuitDocument,
    netlist: CompiledNetlist,
    defs: ReadonlyMap<string, ComponentDef>,
    resolvePins: (inst: ComponentInstance) => ReturnType<typeof Array<any>>
  ) {
    this.rebuild(doc, netlist, defs, resolvePins);
  }

  public isMixedSignal(): boolean {
    return this.hasBridgeNodes;
  }

  public getBridgeStats(): { adcCount: number; dacCount: number } {
    return { adcCount: this.adcPins.length, dacCount: this.dacNodes.length };
  }

  public reset(): void {
    this.adcState.clear();
  }

  public rebuild(
    doc: CircuitDocument,
    netlist: CompiledNetlist,
    defs: ReadonlyMap<string, ComponentDef>,
    resolvePins: (inst: ComponentInstance) => Array<{ id: string; role: string; bitWidth?: number | string }>
  ): void {
    this.adcPins = [];
    this.dacNodes = [];
    this.adcState.clear();

    interface NodeBucket {
      analogPins: number;
      digitalDrivers: Array<{ compId: string; pinId: string }>;
      digitalReceivers: Array<{ compId: string; pinId: string; schmitt: boolean }>;
    }
    const buckets = new Map<number, NodeBucket>();
    const ensure = (nid: number): NodeBucket => {
      let b = buckets.get(nid);
      if (!b) {
        b = { analogPins: 0, digitalDrivers: [], digitalReceivers: [] };
        buckets.set(nid, b);
      }
      return b;
    };

    for (const c of doc.components) {
      const def = defs.get(c.defId);
      if (!def) continue;
      const pins = resolvePins(c);
      const isSchmitt = SCHMITT_DEFS.has(c.defId);

      for (const pin of pins) {
        const nid = netlist.pinNodeMap.get(`${c.id}:${pin.id}`);
        if (nid === undefined) continue;
        const bucket = ensure(nid);

        if (pin.role === 'analog' || def.domain === 'analog') {
          bucket.analogPins++;
        } else {
          // Resolve 1-bit width requirement for analog bridging
          let bw = 1;
          if (typeof pin.bitWidth === 'number') bw = pin.bitWidth;
          else if (typeof pin.bitWidth === 'string' && pin.bitWidth.startsWith('param:')) {
            bw = Number(c.params[pin.bitWidth.slice(6)] ?? 1) || 1;
          }
          if (bw !== 1) continue;

          if (pin.role === 'output' || pin.role === 'inout') {
            bucket.digitalDrivers.push({ compId: c.id, pinId: pin.id });
          }
          if (pin.role === 'input' || pin.role === 'inout') {
            bucket.digitalReceivers.push({ compId: c.id, pinId: pin.id, schmitt: isSchmitt });
          }
        }
      }
    }

    const { vil, vih } = doc.thresholds;
    for (const [nodeId, bucket] of buckets) {
      if (bucket.analogPins === 0) continue;

      if (bucket.digitalDrivers.length > 0 && nodeId > 0) {
        this.dacNodes.push({ nodeId, drivers: bucket.digitalDrivers });
      }
      // Attach ADC on analog-driven nodes (where no non-hiZ digital output dominates)
      if (bucket.digitalReceivers.length > 0 && bucket.digitalDrivers.length === 0) {
        for (const recv of bucket.digitalReceivers) {
          this.adcPins.push({
            nodeId,
            compId: recv.compId,
            pinId: recv.pinId,
            vil: recv.schmitt ? Math.min(vil, 1.4) : vil,
            vih: recv.schmitt ? Math.max(vih, 2.2) : vih
          });
        }
      }
    }

    this.hasBridgeNodes = this.adcPins.length > 0 || this.dacNodes.length > 0;
  }

  /**
   * Sample analog node voltages using Schmitt trigger hysteresis (Vil / Vih)
   * and push updated 1-bit states into DigitalSolver. Returns true if any pin toggled.
   */
  public syncAnalogToDigital(nodeVoltages: Float64Array, digitalSolver: DigitalSolver): boolean {
    let changed = false;
    for (const pin of this.adcPins) {
      const v = nodeVoltages[pin.nodeId] ?? 0;
      const key = `${pin.compId}:${pin.pinId}`;
      const prev = this.adcState.get(key);

      let next: LogicValue;
      if (!prev) {
        next = v >= (pin.vil + pin.vih) * 0.5 ? BIT_ONE : BIT_ZERO;
      } else if (v >= pin.vih) {
        next = BIT_ONE;
      } else if (v <= pin.vil) {
        next = BIT_ZERO;
      } else {
        next = prev;
      }

      if (next !== prev) {
        this.adcState.set(key, next);
        digitalSolver.setExternalInput(pin.compId, pin.pinId, next);
        changed = true;
      }
    }
    return changed;
  }

  /** Build MNA Thevenin source stamps for every digital output pin connected to an analog node. */
  public buildDacStamps(
    digitalSolver: DigitalSolver,
    thresholds: BridgeThresholds
  ): DacTheveninStamp[] {
    const stamps: DacTheveninStamp[] = [];
    const rout = Math.max(0.1, thresholds.rout);

    for (const dac of this.dacNodes) {
      const first = dac.drivers[0];
      if (!first) continue;
      const val = digitalSolver.getPortValue(first.compId, first.pinId);
      if (val === BIT_ONE) {
        stamps.push({ nodeId: dac.nodeId, vth: thresholds.voh, rout });
      } else if (val === BIT_ZERO) {
        stamps.push({ nodeId: dac.nodeId, vth: thresholds.vol, rout });
      }
      // Z or E contributes high-impedance open circuit
    }

    return stamps;
  }

  /** Current injected into wire network at each active DAC driver pin (A = (Vth - Vnode) / Rout). */
  public getDacPinCurrents(
    digitalSolver: DigitalSolver,
    nodeVoltages: Float64Array,
    thresholds: BridgeThresholds
  ): Map<string, number> {
    const out = new Map<string, number>();
    const rout = Math.max(0.1, thresholds.rout);
    for (const dac of this.dacNodes) {
      const vNode = nodeVoltages[dac.nodeId] ?? 0;
      for (const drv of dac.drivers) {
        const val = digitalSolver.getPortValue(drv.compId, drv.pinId);
        if (val === BIT_ONE || val === BIT_ZERO) {
          const vth = val === BIT_ONE ? thresholds.voh : thresholds.vol;
          // Positive = injected out of pin into wire
          out.set(`${drv.compId}:${drv.pinId}`, (vth - vNode) / rout);
        }
      }
    }
    return out;
  }
}
