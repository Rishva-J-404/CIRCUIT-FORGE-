import { ComponentInstance } from '@/core/types';
import { CompiledNetlist } from '@/engine/netlist/compileNetlist';
import { solveLinearSystem } from './linearSolve';
import {
  evalBjtEbersMoll,
  evalDiodeJunction,
  evalMosfetLevel1,
  evaluateSourceWaveform,
  fetlim,
  ledIsatFromNominal,
  pnjlim,
  THERMAL_VOLTAGE
} from './devices';

export interface DacTheveninStamp {
  nodeId: number;
  vth: number;
  rout: number; // Infinity / <=0 treated as open-circuit Gmin
}

export interface AnalogSnapshot {
  time: number;
  dt: number;
  converged: boolean;
  nodeVoltages: Float64Array;
  branchCurrents: Map<string, number>; // signed component scalar magnitude
  pinCurrents: Map<string, number>; // `${compId}:${pinId}` -> current leaving pin INTO wire network (A)
  componentPower: Map<string, number>;
  glowIntensity: Map<string, number>;
}

interface CapState {
  vPrev: number;
  iPrev: number;
}

interface IndState {
  iPrev: number;
  vPrev: number;
}

interface JunctionHistory {
  vd?: number;
  vbe?: number;
  vbc?: number;
  vgs?: number;
  vds?: number;
}

/**
 * Modified Nodal Analysis (MNA) solver supporting linear + nonlinear + reactive analog networks,
 * Newton-Raphson with SPICE step limiting, Backward-Euler / Trapezoidal integration,
 * and LTE adaptive timestepping.
 */
export class AnalogSolver {
  private netlist: CompiledNetlist;
  private components: ComponentInstance[];
  private branchRowMap = new Map<string, number>();
  private matrixSize = 0;

  private aBuf = new Float64Array(0);
  private bBuf = new Float64Array(0);
  private xCur = new Float64Array(0);
  private xPrevIter = new Float64Array(0);
  private xLastAccepted = new Float64Array(0);

  private capStates = new Map<string, CapState>();
  private indStates = new Map<string, IndState>();
  private juncHist = new Map<string, JunctionHistory>();
  private relayStates = new Map<string, boolean>();

  private dacStamps: DacTheveninStamp[] = [];
  private simTime = 0;
  private stepIndex = 0;
  private hasNonlinear = false;
  private hasAnalogElement = false;
  private forceBESteps = 2;
  private iterationLimited = false;

  constructor(netlist: CompiledNetlist, components: ComponentInstance[]) {
    this.netlist = netlist;
    this.components = components;
    this.rebuildTopology();
  }

  public setDacStamps(stamps: DacTheveninStamp[]): void {
    this.dacStamps = stamps;
    this.forceBESteps = Math.max(this.forceBESteps, 1);
  }

  public notifyDiscontinuity(): void {
    this.forceBESteps = Math.max(this.forceBESteps, 2);
  }

  public getStepIndex(): number {
    return this.stepIndex;
  }

  public hasActiveMatrix(): boolean {
    return this.hasAnalogElement && this.matrixSize > 0;
  }

  public getTime(): number {
    return this.simTime;
  }

  public reset(): void {
    this.simTime = 0;
    this.stepIndex = 0;
    this.forceBESteps = 2;
    this.xCur.fill(0);
    this.xPrevIter.fill(0);
    this.xLastAccepted.fill(0);
    this.capStates.clear();
    this.indStates.clear();
    this.juncHist.clear();
    this.relayStates.clear();
  }

  private pinNode(compId: string, pinId: string): number {
    return this.netlist.pinNodeMap.get(`${compId}:${pinId}`) ?? 0;
  }

  private rebuildTopology(): void {
    this.branchRowMap.clear();
    const numVoltageUnknowns = Math.max(0, this.netlist.numNodes - 1);
    let nextRow = numVoltageUnknowns;
    this.hasNonlinear = false;
    this.hasAnalogElement = false;

    for (const c of this.components) {
      switch (c.defId) {
        case 'dc_source':
        case 'inductor':
        case 'opamp':
        case 'transformer':
        case 'vcvs':
          this.branchRowMap.set(c.id, nextRow++);
          this.hasAnalogElement = true;
          break;
        case 'resistor':
        case 'potentiometer':
        case 'capacitor':
        case 'polarized_capacitor':
        case 'current_source':
        case 'switch_spst':
        case 'switch_spdt':
        case 'button_no':
        case 'relay':
        case 'lamp':
        case 'voltmeter':
        case 'amperemeter':
          this.hasAnalogElement = true;
          break;
        default:
          break;
      }
      if (
        c.defId === 'diode' ||
        c.defId === 'zener' ||
        c.defId === 'led' ||
        c.defId === 'npn' ||
        c.defId === 'pnp' ||
        c.defId === 'nmos' ||
        c.defId === 'pmos' ||
        c.defId === 'opamp'
      ) {
        this.hasNonlinear = true;
        this.hasAnalogElement = true;
      }
    }

    this.matrixSize = this.hasAnalogElement ? nextRow : 0;
    this.aBuf = new Float64Array(this.matrixSize * this.matrixSize);
    this.bBuf = new Float64Array(this.matrixSize);
    this.xCur = new Float64Array(this.matrixSize);
    this.xPrevIter = new Float64Array(this.matrixSize);
    this.xLastAccepted = new Float64Array(this.matrixSize);
  }

  private nodeV(x: Float64Array, nodeId: number): number {
    if (nodeId <= 0 || nodeId >= this.netlist.numNodes) return 0;
    return x[nodeId - 1];
  }

  private stampConductance(n1: number, n2: number, g: number): void {
    const N = this.matrixSize;
    if (n1 > 0) this.aBuf[(n1 - 1) * N + (n1 - 1)] += g;
    if (n2 > 0) this.aBuf[(n2 - 1) * N + (n2 - 1)] += g;
    if (n1 > 0 && n2 > 0) {
      this.aBuf[(n1 - 1) * N + (n2 - 1)] -= g;
      this.aBuf[(n2 - 1) * N + (n1 - 1)] -= g;
    }
  }

  private stampCurrentLeaving(nPos: number, nNeg: number, current: number): void {
    // Current I leaving nPos into nNeg -> +I on LHS => -I on RHS b
    if (nPos > 0) this.bBuf[nPos - 1] -= current;
    if (nNeg > 0) this.bBuf[nNeg - 1] += current;
  }

  private stampVoltageSource(nPos: number, nNeg: number, row: number, voltage: number): void {
    const N = this.matrixSize;
    if (nPos > 0) {
      this.aBuf[(nPos - 1) * N + row] += 1;
      this.aBuf[row * N + (nPos - 1)] += 1;
    }
    if (nNeg > 0) {
      this.aBuf[(nNeg - 1) * N + row] -= 1;
      this.aBuf[row * N + (nNeg - 1)] -= 1;
    }
    this.bBuf[row] += voltage;
  }

  private assembleAndSolveIteration(
    t: number,
    dt: number,
    isDC: boolean,
    method: 'BE' | 'TRAP',
    gmin: number
  ): boolean {
    const N = this.matrixSize;
    if (N === 0) return true;
    this.aBuf.fill(0);
    this.bBuf.fill(0);
    this.iterationLimited = false;

    // Gmin stabilization on every non-ground voltage node
    const numVoltNodes = Math.max(0, this.netlist.numNodes - 1);
    for (let i = 0; i < numVoltNodes; i++) {
      this.aBuf[i * N + i] += gmin;
    }

    // Stamp DAC Thevenin sources (mixed-signal bridges)
    for (const dac of this.dacStamps) {
      if (dac.nodeId > 0 && Number.isFinite(dac.rout) && dac.rout > 0) {
        const g = 1 / dac.rout;
        this.stampConductance(dac.nodeId, 0, g);
        this.stampCurrentLeaving(dac.nodeId, 0, -g * dac.vth);
      }
    }

    for (const c of this.components) {
      switch (c.defId) {
        case 'resistor': {
          const a = this.pinNode(c.id, 'a');
          const b = this.pinNode(c.id, 'b');
          const r = Math.max(1e-6, Number(c.params.resistance ?? 220));
          this.stampConductance(a, b, 1 / r);
          break;
        }
        case 'potentiometer': {
          const a = this.pinNode(c.id, 'a');
          const b = this.pinNode(c.id, 'b');
          const w = this.pinNode(c.id, 'w');
          const rTot = Math.max(1e-3, Number(c.params.resistance ?? 10000));
          const frac = Math.min(0.99, Math.max(0.01, Number(c.params.wiper ?? 50) / 100));
          this.stampConductance(a, w, 1 / (rTot * frac));
          this.stampConductance(w, b, 1 / (rTot * (1 - frac)));
          break;
        }
        case 'lamp': {
          const a = this.pinNode(c.id, 'a');
          const b = this.pinNode(c.id, 'b');
          const vNom = Math.max(0.5, Number(c.params.nominalV ?? 5));
          const pNom = Math.max(0.01, Number(c.params.nominalP ?? 1));
          const rLamp = (vNom * vNom) / pNom;
          this.stampConductance(a, b, 1 / rLamp);
          break;
        }
        case 'voltmeter': {
          const a = this.pinNode(c.id, 'pos');
          const b = this.pinNode(c.id, 'neg');
          this.stampConductance(a, b, 1e-9);
          break;
        }
        case 'amperemeter': {
          const a = this.pinNode(c.id, 'a');
          const b = this.pinNode(c.id, 'b');
          this.stampConductance(a, b, 1e3); // 1 mOhm shunt
          break;
        }
        case 'switch_spst':
        case 'button_no': {
          const a = this.pinNode(c.id, 'a');
          const b = this.pinNode(c.id, 'b');
          const closed = Boolean(c.params.closed);
          this.stampConductance(a, b, closed ? 1e3 : 1e-9);
          break;
        }
        case 'switch_spdt': {
          const com = this.pinNode(c.id, 'com');
          const no = this.pinNode(c.id, 'no');
          const nc = this.pinNode(c.id, 'nc');
          const posB = c.params.position === 'b';
          this.stampConductance(com, no, posB ? 1e-9 : 1e3);
          this.stampConductance(com, nc, posB ? 1e3 : 1e-9);
          break;
        }
        case 'relay': {
          const c1 = this.pinNode(c.id, 'c1');
          const c2 = this.pinNode(c.id, 'c2');
          const s1 = this.pinNode(c.id, 's1');
          const s2 = this.pinNode(c.id, 's2');
          const rCoil = Math.max(1, Number(c.params.rcoil ?? 200));
          this.stampConductance(c1, c2, 1 / rCoil);
          const closed = this.relayStates.get(c.id) ?? false;
          this.stampConductance(s1, s2, closed ? 1e3 : 1e-9);
          break;
        }
        case 'dc_source': {
          const pos = this.pinNode(c.id, 'pos');
          const neg = this.pinNode(c.id, 'neg');
          const row = this.branchRowMap.get(c.id)!;
          const v = evaluateSourceWaveform(c.params, t);
          this.stampVoltageSource(pos, neg, row, v);
          break;
        }
        case 'current_source': {
          const pos = this.pinNode(c.id, 'pos');
          const neg = this.pinNode(c.id, 'neg');
          const cur = Number(c.params.current ?? 0.01);
          // Positive current delivered out of pos -> negative leaving pos
          this.stampCurrentLeaving(pos, neg, -cur);
          break;
        }
        case 'capacitor':
        case 'polarized_capacitor': {
          const a = this.pinNode(c.id, 'a');
          const b = this.pinNode(c.id, 'b');
          const cap = Math.max(1e-15, Number(c.params.capacitance ?? 1e-6));
          if (isDC) {
            this.stampConductance(a, b, 1e-12);
          } else {
            const st = this.capStates.get(c.id) ?? { vPrev: 0, iPrev: 0 };
            if (method === 'BE') {
              const gEq = cap / dt;
              const iEq = gEq * st.vPrev;
              this.stampConductance(a, b, gEq);
              this.stampCurrentLeaving(a, b, -iEq);
            } else {
              const gEq = (2 * cap) / dt;
              const iEq = gEq * st.vPrev + st.iPrev;
              this.stampConductance(a, b, gEq);
              this.stampCurrentLeaving(a, b, -iEq);
            }
          }
          break;
        }
        case 'inductor': {
          const a = this.pinNode(c.id, 'a');
          const b = this.pinNode(c.id, 'b');
          const row = this.branchRowMap.get(c.id)!;
          const ind = Math.max(1e-12, Number(c.params.inductance ?? 1e-3));
          this.stampVoltageSource(a, b, row, 0);
          if (isDC) {
            this.aBuf[row * N + row] -= 1e-6;
          } else {
            const st = this.indStates.get(c.id) ?? { iPrev: 0, vPrev: 0 };
            if (method === 'BE') {
              const rEq = ind / dt;
              this.aBuf[row * N + row] -= rEq;
              this.bBuf[row] -= rEq * st.iPrev;
            } else {
              const rEq = (2 * ind) / dt;
              this.aBuf[row * N + row] -= rEq;
              this.bBuf[row] -= rEq * st.iPrev + st.vPrev;
            }
          }
          break;
        }
        case 'transformer': {
          const p1 = this.pinNode(c.id, 'p1');
          const p2 = this.pinNode(c.id, 'p2');
          const s1 = this.pinNode(c.id, 's1');
          const s2 = this.pinNode(c.id, 's2');
          const row = this.branchRowMap.get(c.id)!;
          const n = Math.max(0.01, Number(c.params.ratio ?? 1));
          // Primary draws -n * Is at p1, +n * Is at p2
          if (p1 > 0) this.aBuf[(p1 - 1) * N + row] -= n;
          if (p2 > 0) this.aBuf[(p2 - 1) * N + row] += n;
          // Secondary draws +Is at s1, -Is at s2
          if (s1 > 0) this.aBuf[(s1 - 1) * N + row] += 1;
          if (s2 > 0) this.aBuf[(s2 - 1) * N + row] -= 1;
          // KVL: Vs1 - Vs2 - n*(Vp1 - Vp2) - 1e-4*Is = 0
          if (s1 > 0) this.aBuf[row * N + (s1 - 1)] += 1;
          if (s2 > 0) this.aBuf[row * N + (s2 - 1)] -= 1;
          if (p1 > 0) this.aBuf[row * N + (p1 - 1)] -= n;
          if (p2 > 0) this.aBuf[row * N + (p2 - 1)] += n;
          this.aBuf[row * N + row] -= 1e-4;
          break;
        }
        case 'vcvs': {
          const cp = this.pinNode(c.id, 'cp');
          const cn = this.pinNode(c.id, 'cn');
          const op = this.pinNode(c.id, 'op');
          const on = this.pinNode(c.id, 'on');
          const row = this.branchRowMap.get(c.id)!;
          const gain = Number(c.params.gain ?? 2);
          if (op > 0) {
            this.aBuf[(op - 1) * N + row] += 1;
            this.aBuf[row * N + (op - 1)] += 1;
          }
          if (on > 0) {
            this.aBuf[(on - 1) * N + row] -= 1;
            this.aBuf[row * N + (on - 1)] -= 1;
          }
          if (cp > 0) this.aBuf[row * N + (cp - 1)] -= gain;
          if (cn > 0) this.aBuf[row * N + (cn - 1)] += gain;
          break;
        }
        case 'vccs': {
          const cp = this.pinNode(c.id, 'cp');
          const cn = this.pinNode(c.id, 'cn');
          const op = this.pinNode(c.id, 'op');
          const on = this.pinNode(c.id, 'on');
          const gm = Number(c.params.gm ?? 0.01);
          if (op > 0 && cp > 0) this.aBuf[(op - 1) * N + (cp - 1)] += gm;
          if (op > 0 && cn > 0) this.aBuf[(op - 1) * N + (cn - 1)] -= gm;
          if (on > 0 && cp > 0) this.aBuf[(on - 1) * N + (cp - 1)] -= gm;
          if (on > 0 && cn > 0) this.aBuf[(on - 1) * N + (cn - 1)] += gm;
          break;
        }
        case 'opamp': {
          const inp = this.pinNode(c.id, 'inp');
          const inn = this.pinNode(c.id, 'inn');
          const out = this.pinNode(c.id, 'out');
          const row = this.branchRowMap.get(c.id)!;
          const gain = Math.max(10, Number(c.params.gain ?? 1e5));
          const rail = Math.max(0.5, Number(c.params.rail ?? 15));
          const dv = this.nodeV(this.xPrevIter, inp) - this.nodeV(this.xPrevIter, inn);
          const arg = Math.max(-20, Math.min(20, (gain * dv) / rail));
          const tVal = Math.tanh(arg);
          const fVal = rail * tVal;
          const sech2 = 1 - tVal * tVal;
          const df = Math.max(1e-6, gain * sech2);

          if (out > 0) {
            this.aBuf[(out - 1) * N + row] += 1;
            this.aBuf[row * N + (out - 1)] += 1;
          }
          if (inp > 0) this.aBuf[row * N + (inp - 1)] -= df;
          if (inn > 0) this.aBuf[row * N + (inn - 1)] += df;
          this.bBuf[row] += fVal - df * dv;
          break;
        }
        case 'diode':
        case 'zener':
        case 'led': {
          const a = this.pinNode(c.id, 'a');
          const k = this.pinNode(c.id, 'k');
          const hist = this.juncHist.get(c.id) ?? {};
          let isat = Number(c.params.isat ?? 1e-12);
          let nEmit = 1.0;
          let vz: number | undefined;
          if (c.defId === 'led') {
            const led = ledIsatFromNominal(
              Number(c.params.vf ?? 2),
              Number(c.params.ifNominal ?? 0.02)
            );
            isat = led.isat;
            nEmit = led.nEmit;
          } else if (c.defId === 'zener') {
            vz = Number(c.params.vz ?? 5.1);
          }

          const rawV = this.nodeV(this.xPrevIter, a) - this.nodeV(this.xPrevIter, k);
          const vt = nEmit * THERMAL_VOLTAGE;
          const vCrit = vt * Math.log(vt / (Math.SQRT2 * Math.max(1e-22, isat)));
          const vd = pnjlim(rawV, hist.vd ?? 0, vt, vCrit);
          if (Math.abs(vd - rawV) > 1e-6) this.iterationLimited = true;
          hist.vd = vd;
          this.juncHist.set(c.id, hist);

          const { current, geq } = evalDiodeJunction(vd, isat, nEmit, vz);
          const iEq = current - geq * vd;
          this.stampConductance(a, k, geq);
          this.stampCurrentLeaving(a, k, iEq);
          break;
        }
        case 'npn':
        case 'pnp': {
          const isPnp = c.defId === 'pnp';
          const sgn = isPnp ? -1 : 1;
          const bNode = this.pinNode(c.id, 'b');
          const cNode = this.pinNode(c.id, 'c');
          const eNode = this.pinNode(c.id, 'e');
          const beta = Math.max(5, Number(c.params.beta ?? 100));
          const isat = 1e-14;
          const vCrit = THERMAL_VOLTAGE * Math.log(THERMAL_VOLTAGE / (Math.SQRT2 * isat));
          const hist = this.juncHist.get(c.id) ?? {};

          const rawVbe = sgn * (this.nodeV(this.xPrevIter, bNode) - this.nodeV(this.xPrevIter, eNode));
          const rawVbc = sgn * (this.nodeV(this.xPrevIter, bNode) - this.nodeV(this.xPrevIter, cNode));
          const vbe = pnjlim(rawVbe, hist.vbe ?? 0, THERMAL_VOLTAGE, vCrit);
          const vbc = pnjlim(rawVbc, hist.vbc ?? 0, THERMAL_VOLTAGE, vCrit);
          if (Math.abs(vbe - rawVbe) > 1e-6 || Math.abs(vbc - rawVbc) > 1e-6) {
            this.iterationLimited = true;
          }
          hist.vbe = vbe;
          hist.vbc = vbc;
          this.juncHist.set(c.id, hist);

          const em = evalBjtEbersMoll(vbe, vbc, beta, isat);
          // B->E junction diode + B->C junction diode
          this.stampConductance(bNode, eNode, em.gbe);
          this.stampCurrentLeaving(bNode, eNode, sgn * (em.ibe - em.gbe * vbe));
          this.stampConductance(bNode, cNode, em.gbc);
          this.stampCurrentLeaving(bNode, cNode, sgn * (em.ibc - em.gbc * vbc));
          // Transport current Ice = gmF*vbe - gmR*vbc + iceEq from C to E
          const iceEq = sgn * (em.ice - em.gmF * vbe + em.gmR * vbc);
          if (cNode > 0 && bNode > 0) this.aBuf[(cNode - 1) * N + (bNode - 1)] += em.gmF - em.gmR;
          if (cNode > 0 && eNode > 0) this.aBuf[(cNode - 1) * N + (eNode - 1)] -= em.gmF;
          if (cNode > 0 && cNode > 0) this.aBuf[(cNode - 1) * N + (cNode - 1)] += em.gmR;
          if (eNode > 0 && bNode > 0) this.aBuf[(eNode - 1) * N + (bNode - 1)] -= em.gmF - em.gmR;
          if (eNode > 0 && eNode > 0) this.aBuf[(eNode - 1) * N + (eNode - 1)] += em.gmF;
          if (eNode > 0 && cNode > 0) this.aBuf[(eNode - 1) * N + (cNode - 1)] -= em.gmR;
          this.stampCurrentLeaving(cNode, eNode, iceEq);
          break;
        }
        case 'nmos':
        case 'pmos': {
          const isPmos = c.defId === 'pmos';
          const sgn = isPmos ? -1 : 1;
          const gNode = this.pinNode(c.id, 'g');
          const dNode = this.pinNode(c.id, 'd');
          const sNode = this.pinNode(c.id, 's');
          const vth = Math.abs(Number(c.params.vth ?? 1.5));
          const kp = Math.max(1e-5, Number(c.params.kp ?? 0.05));
          const hist = this.juncHist.get(c.id) ?? {};

          const rawVgs = sgn * (this.nodeV(this.xPrevIter, gNode) - this.nodeV(this.xPrevIter, sNode));
          const rawVds = sgn * (this.nodeV(this.xPrevIter, dNode) - this.nodeV(this.xPrevIter, sNode));
          const vgs = fetlim(rawVgs, hist.vgs ?? 0, vth);
          const vds = rawVds;
          if (Math.abs(vgs - rawVgs) > 1e-6) this.iterationLimited = true;
          hist.vgs = vgs;
          hist.vds = vds;
          this.juncHist.set(c.id, hist);

          const m = evalMosfetLevel1(vgs, vds, vth, kp);
          this.stampConductance(dNode, sNode, m.gds);
          // Transconductance gm*(Vg - Vs) from D to S
          if (dNode > 0 && gNode > 0) this.aBuf[(dNode - 1) * N + (gNode - 1)] += m.gm;
          if (dNode > 0 && sNode > 0) this.aBuf[(dNode - 1) * N + (sNode - 1)] -= m.gm;
          if (sNode > 0 && gNode > 0) this.aBuf[(sNode - 1) * N + (gNode - 1)] -= m.gm;
          if (sNode > 0 && sNode > 0) this.aBuf[(sNode - 1) * N + (sNode - 1)] += m.gm;

          const iEq = sgn * (m.ids - m.gm * vgs - m.gds * vds);
          this.stampCurrentLeaving(dNode, sNode, iEq);
          break;
        }
        default:
          break;
      }
    }

    return solveLinearSystem(N, this.aBuf, this.bBuf, this.xCur);
  }

  private solveNR(t: number, dt: number, isDC: boolean, method: 'BE' | 'TRAP', gmin: number): boolean {
    if (this.matrixSize === 0) return true;
    const maxIters = this.hasNonlinear ? 120 : 1;
    this.xPrevIter.set(this.xLastAccepted);

    for (let iter = 0; iter < maxIters; iter++) {
      const ok = this.assembleAndSolveIteration(t, dt, isDC, method, gmin);
      if (!ok) return false;

      if (!this.hasNonlinear) {
        this.xPrevIter.set(this.xCur);
        return true;
      }

      let maxDiff = 0;
      const numVolt = Math.max(0, this.netlist.numNodes - 1);
      for (let i = 0; i < this.matrixSize; i++) {
        const diff = Math.abs(this.xCur[i] - this.xPrevIter[i]);
        const scale = Math.max(Math.abs(this.xCur[i]), Math.abs(this.xPrevIter[i]));
        const tol = (i < numVolt ? 1e-6 : 1e-9) + 1e-3 * scale;
        if (diff > tol) {
          maxDiff = Math.max(maxDiff, diff / tol);
        }
      }
      this.xPrevIter.set(this.xCur);
      if (iter >= 1 && !this.iterationLimited && maxDiff <= 1) {
        return true;
      }
    }
    return false;
  }

  /** Solve DC operating point with optional Gmin stepping fallback. */
  public solveDC(): AnalogSnapshot {
    this.juncHist.clear();
    this.xLastAccepted.fill(0);

    let converged = this.solveNR(0, 1, true, 'BE', 1e-12);
    if (!converged) {
      // Gmin homotopy stepping from 1e-3 down to 1e-12
      const gSteps = [1e-3, 1e-4, 1e-5, 1e-6, 1e-8, 1e-10, 1e-12];
      converged = true;
      for (const g of gSteps) {
        if (this.solveNR(0, 1, true, 'BE', g)) {
          this.xLastAccepted.set(this.xCur);
        } else {
          converged = false;
          break;
        }
      }
    } else {
      this.xLastAccepted.set(this.xCur);
    }

    this.updateComponentStatesAfterStep(0, true, 'BE');
    return this.buildSnapshot(0, converged);
  }

  /** Advance transient simulation by up to targetDt using adaptive BE/Trapezoidal steps. */
  public stepTransient(targetDt: number): AnalogSnapshot {
    const dtClamped = Math.max(1e-10, targetDt);
    let dt = dtClamped;
    const method: 'BE' | 'TRAP' = this.forceBESteps > 0 ? 'BE' : 'TRAP';

    let solved = false;
    for (let attempt = 0; attempt < 6; attempt++) {
      if (this.solveNR(this.simTime + dt, dt, false, method, 1e-12)) {
        solved = true;
        break;
      }
      dt *= 0.25;
    }

    if (solved) {
      this.xLastAccepted.set(this.xCur);
      this.simTime += dt;
      this.stepIndex += 1;
      if (this.forceBESteps > 0) this.forceBESteps -= 1;
      this.updateComponentStatesAfterStep(dt, false, method);
    }

    return this.buildSnapshot(dt, solved);
  }

  /**
   * Advance continuous simulation by `targetAdvance` seconds using LTE-adaptive sub-steps.
   */
  public stepAdaptive(targetAdvance: number, maxStep = targetAdvance): AnalogSnapshot {
    const endTarget = this.simTime + Math.max(1e-12, targetAdvance);
    let dt = Math.min(maxStep, Math.max(1e-9, targetAdvance * 0.25));
    let lastSnap = this.buildSnapshot(0, true);
    let guard = 0;

    while (this.simTime < endTarget - 1e-15 && guard < 256) {
      guard++;
      const remaining = endTarget - this.simTime;
      const stepDt = Math.min(dt, remaining);
      const prevCapV = new Map<string, number>();
      for (const [id, st] of this.capStates) prevCapV.set(id, st.vPrev);

      lastSnap = this.stepTransient(stepDt);
      if (!lastSnap.converged) break;

      // Estimate local curvature across capacitors to adapt next dt
      let maxLteRatio = 0.2;
      for (const [id, st] of this.capStates) {
        const dv = Math.abs(st.vPrev - (prevCapV.get(id) ?? st.vPrev));
        const tol = 0.05 + 0.01 * Math.abs(st.vPrev);
        maxLteRatio = Math.max(maxLteRatio, dv / tol);
      }

      if (maxLteRatio > 1.5) {
        dt = Math.max(1e-9, stepDt * 0.5);
      } else if (maxLteRatio < 0.35) {
        dt = Math.min(maxStep, stepDt * 1.6);
      }
    }

    return lastSnap;
  }

  private updateComponentStatesAfterStep(dt: number, isDC: boolean, method: 'BE' | 'TRAP'): void {
    const x = this.xLastAccepted;
    for (const c of this.components) {
      if (c.defId === 'capacitor' || c.defId === 'polarized_capacitor') {
        const a = this.pinNode(c.id, 'a');
        const b = this.pinNode(c.id, 'b');
        const vNew = this.nodeV(x, a) - this.nodeV(x, b);
        const cap = Math.max(1e-15, Number(c.params.capacitance ?? 1e-6));
        const prev = this.capStates.get(c.id) ?? { vPrev: vNew, iPrev: 0 };
        let iNew = 0;
        if (!isDC && dt > 0) {
          if (method === 'BE') {
            iNew = (cap / dt) * (vNew - prev.vPrev);
          } else {
            iNew = ((2 * cap) / dt) * (vNew - prev.vPrev) - prev.iPrev;
          }
        }
        this.capStates.set(c.id, { vPrev: vNew, iPrev: iNew });
      } else if (c.defId === 'inductor') {
        const a = this.pinNode(c.id, 'a');
        const b = this.pinNode(c.id, 'b');
        const row = this.branchRowMap.get(c.id)!;
        const iNew = x[row] ?? 0;
        const vNew = this.nodeV(x, a) - this.nodeV(x, b);
        this.indStates.set(c.id, { iPrev: iNew, vPrev: vNew });
      } else if (c.defId === 'relay') {
        const c1 = this.pinNode(c.id, 'c1');
        const c2 = this.pinNode(c.id, 'c2');
        const vCoil = Math.abs(this.nodeV(x, c1) - this.nodeV(x, c2));
        const vOn = Number(c.params.von ?? 3);
        this.relayStates.set(c.id, vCoil >= vOn);
      }
    }
  }

  public buildSnapshot(dt: number, converged: boolean): AnalogSnapshot {
    const voltages = new Float64Array(this.netlist.numNodes);
    voltages[0] = 0;
    for (let i = 1; i < this.netlist.numNodes; i++) {
      voltages[i] = this.xLastAccepted[i - 1] ?? 0;
    }

    const branchCurrents = new Map<string, number>();
    const pinCurrents = new Map<string, number>();
    const componentPower = new Map<string, number>();
    const glowIntensity = new Map<string, number>();

    const setTwoPin = (cid: string, pIn: string, pOut: string, curIntoFirstPin: number) => {
      pinCurrents.set(`${cid}:${pIn}`, -curIntoFirstPin);
      pinCurrents.set(`${cid}:${pOut}`, curIntoFirstPin);
    };

    for (const c of this.components) {
      let cur = 0;
      let pwr = 0;

      if (c.defId === 'resistor') {
        const va = voltages[this.pinNode(c.id, 'a')];
        const vb = voltages[this.pinNode(c.id, 'b')];
        const r = Math.max(1e-6, Number(c.params.resistance ?? 220));
        cur = (va - vb) / r;
        pwr = (va - vb) * cur;
        setTwoPin(c.id, 'a', 'b', cur);
      } else if (c.defId === 'potentiometer') {
        const va = voltages[this.pinNode(c.id, 'a')];
        const vb = voltages[this.pinNode(c.id, 'b')];
        const vw = voltages[this.pinNode(c.id, 'w')];
        const rTot = Math.max(1e-3, Number(c.params.resistance ?? 10000));
        const frac = Math.min(0.99, Math.max(0.01, Number(c.params.wiper ?? 50) / 100));
        const ia = (va - vw) / (rTot * frac);
        const ib = (vb - vw) / (rTot * (1 - frac));
        pinCurrents.set(`${c.id}:a`, -ia);
        pinCurrents.set(`${c.id}:b`, -ib);
        pinCurrents.set(`${c.id}:w`, ia + ib);
        cur = ia;
        pwr = (va - vw) * ia + (vb - vw) * ib;
      } else if (c.defId === 'lamp') {
        const va = voltages[this.pinNode(c.id, 'a')];
        const vb = voltages[this.pinNode(c.id, 'b')];
        const vNom = Math.max(0.5, Number(c.params.nominalV ?? 5));
        const pNom = Math.max(0.01, Number(c.params.nominalP ?? 1));
        const r = (vNom * vNom) / pNom;
        cur = (va - vb) / r;
        pwr = (va - vb) * cur;
        glowIntensity.set(c.id, Math.min(1.4, Math.max(0, pwr / pNom)));
        setTwoPin(c.id, 'a', 'b', cur);
      } else if (c.defId === 'capacitor' || c.defId === 'polarized_capacitor') {
        const st = this.capStates.get(c.id);
        cur = st?.iPrev ?? 0;
        setTwoPin(c.id, 'a', 'b', cur);
      } else if (c.defId === 'inductor') {
        const row = this.branchRowMap.get(c.id)!;
        cur = this.xLastAccepted[row] ?? 0;
        setTwoPin(c.id, 'a', 'b', cur);
      } else if (c.defId === 'dc_source') {
        const row = this.branchRowMap.get(c.id)!;
        // Delivered current OUT of + terminal into the external wire network
        cur = -(this.xLastAccepted[row] ?? 0);
        const vp = voltages[this.pinNode(c.id, 'pos')];
        const vn = voltages[this.pinNode(c.id, 'neg')];
        pwr = (vp - vn) * cur;
        pinCurrents.set(`${c.id}:pos`, cur);
        pinCurrents.set(`${c.id}:neg`, -cur);
      } else if (c.defId === 'current_source') {
        cur = Number(c.params.current ?? 0.01);
        const vp = voltages[this.pinNode(c.id, 'pos')];
        const vn = voltages[this.pinNode(c.id, 'neg')];
        pwr = (vp - vn) * cur;
        pinCurrents.set(`${c.id}:pos`, cur);
        pinCurrents.set(`${c.id}:neg`, -cur);
      } else if (c.defId === 'diode' || c.defId === 'zener' || c.defId === 'led') {
        const va = voltages[this.pinNode(c.id, 'a')];
        const vk = voltages[this.pinNode(c.id, 'k')];
        const vd = va - vk;
        if (c.defId === 'led') {
          const led = ledIsatFromNominal(Number(c.params.vf ?? 2), Number(c.params.ifNominal ?? 0.02));
          cur = evalDiodeJunction(vd, led.isat, led.nEmit).current;
          const ifNom = Math.max(1e-4, Number(c.params.ifNominal ?? 0.02));
          glowIntensity.set(c.id, Math.min(1.4, Math.max(0, cur / ifNom)));
        } else {
          cur = evalDiodeJunction(
            vd,
            Number(c.params.isat ?? 1e-12),
            1.0,
            c.defId === 'zener' ? Number(c.params.vz ?? 5.1) : undefined
          ).current;
        }
        pwr = vd * cur;
        setTwoPin(c.id, 'a', 'k', cur);
      } else if (c.defId === 'switch_spst' || c.defId === 'button_no' || c.defId === 'amperemeter') {
        const va = voltages[this.pinNode(c.id, 'a')];
        const vb = voltages[this.pinNode(c.id, 'b')];
        const g = c.defId === 'amperemeter' || Boolean(c.params.closed) ? 1e3 : 1e-9;
        cur = (va - vb) * g;
        setTwoPin(c.id, 'a', 'b', cur);
      } else if (c.defId === 'switch_spdt') {
        const vCom = voltages[this.pinNode(c.id, 'com')];
        const vNo = voltages[this.pinNode(c.id, 'no')];
        const vNc = voltages[this.pinNode(c.id, 'nc')];
        const posB = c.params.position === 'b';
        const iNo = (vCom - vNo) * (posB ? 1e-9 : 1e3);
        const iNc = (vCom - vNc) * (posB ? 1e3 : 1e-9);
        pinCurrents.set(`${c.id}:com`, -(iNo + iNc));
        pinCurrents.set(`${c.id}:no`, iNo);
        pinCurrents.set(`${c.id}:nc`, iNc);
        cur = posB ? iNc : iNo;
      } else if (c.defId === 'relay') {
        const vc1 = voltages[this.pinNode(c.id, 'c1')];
        const vc2 = voltages[this.pinNode(c.id, 'c2')];
        const rCoil = Math.max(1, Number(c.params.rcoil ?? 200));
        const iCoil = (vc1 - vc2) / rCoil;
        const vs1 = voltages[this.pinNode(c.id, 's1')];
        const vs2 = voltages[this.pinNode(c.id, 's2')];
        const closed = this.relayStates.get(c.id) ?? false;
        const iSw = (vs1 - vs2) * (closed ? 1e3 : 1e-9);
        setTwoPin(c.id, 'c1', 'c2', iCoil);
        setTwoPin(c.id, 's1', 's2', iSw);
        cur = iSw;
      } else if (c.defId === 'transformer') {
        const row = this.branchRowMap.get(c.id)!;
        const iSec = this.xLastAccepted[row] ?? 0;
        const n = Math.max(0.01, Number(c.params.ratio ?? 1));
        pinCurrents.set(`${c.id}:p1`, n * iSec);
        pinCurrents.set(`${c.id}:p2`, -n * iSec);
        pinCurrents.set(`${c.id}:s1`, -iSec);
        pinCurrents.set(`${c.id}:s2`, iSec);
        cur = iSec;
      } else if (c.defId === 'vcvs') {
        const row = this.branchRowMap.get(c.id)!;
        const iOut = -(this.xLastAccepted[row] ?? 0);
        pinCurrents.set(`${c.id}:op`, iOut);
        pinCurrents.set(`${c.id}:on`, -iOut);
        cur = iOut;
      } else if (c.defId === 'vccs') {
        const vcp = voltages[this.pinNode(c.id, 'cp')];
        const vcn = voltages[this.pinNode(c.id, 'cn')];
        const gm = Number(c.params.gm ?? 0.01);
        cur = gm * (vcp - vcn);
        setTwoPin(c.id, 'op', 'on', cur);
      } else if (c.defId === 'opamp') {
        const row = this.branchRowMap.get(c.id)!;
        const iOut = -(this.xLastAccepted[row] ?? 0);
        pinCurrents.set(`${c.id}:out`, iOut);
        cur = iOut;
      } else if (c.defId === 'npn' || c.defId === 'pnp') {
        const sgn = c.defId === 'pnp' ? -1 : 1;
        const vb = voltages[this.pinNode(c.id, 'b')];
        const vc = voltages[this.pinNode(c.id, 'c')];
        const ve = voltages[this.pinNode(c.id, 'e')];
        const beta = Math.max(5, Number(c.params.beta ?? 100));
        const em = evalBjtEbersMoll(sgn * (vb - ve), sgn * (vb - vc), beta, 1e-14);
        const ib = sgn * (em.ibe + em.ibc);
        const ic = sgn * (-em.ibc + em.ice);
        const ie = -(ib + ic);
        pinCurrents.set(`${c.id}:b`, -ib);
        pinCurrents.set(`${c.id}:c`, -ic);
        pinCurrents.set(`${c.id}:e`, -ie);
        cur = ic;
      } else if (c.defId === 'nmos' || c.defId === 'pmos') {
        const sgn = c.defId === 'pmos' ? -1 : 1;
        const vg = voltages[this.pinNode(c.id, 'g')];
        const vd = voltages[this.pinNode(c.id, 'd')];
        const vs = voltages[this.pinNode(c.id, 's')];
        const vth = Number(c.params.vth ?? (c.defId === 'pmos' ? -1.5 : 1.5));
        const kp = Math.max(1e-6, Number(c.params.kp ?? 0.05));
        const m = evalMosfetLevel1(sgn * (vg - vs), sgn * (vd - vs), Math.abs(vth), kp);
        cur = sgn * m.ids;
        setTwoPin(c.id, 'd', 's', cur);
      }

      branchCurrents.set(c.id, cur);
      componentPower.set(c.id, pwr);
    }

    return {
      time: this.simTime,
      dt,
      converged,
      nodeVoltages: voltages,
      branchCurrents,
      pinCurrents,
      componentPower,
      glowIntensity
    };
  }
}
