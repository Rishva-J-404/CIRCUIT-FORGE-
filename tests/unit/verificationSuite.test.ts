import { describe, expect, it } from 'vitest';
import {
  CircuitDocument,
  ComponentInstance,
  LOGIC_FAMILY_PRESETS,
  WireSegment
} from '@/core/types';
import { localToWorld } from '@/core/wireGeometry';
import { resolveInstancePins, COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import { compileNetlist } from '@/engine/netlist/compileNetlist';
import { AnalogSolver } from '@/engine/analog/AnalogSolver';
import { evalDiodeJunction, THERMAL_VOLTAGE } from '@/engine/analog/devices';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { BIT_E, BIT_ONE, BIT_Z, BIT_ZERO, knownValue } from '@/engine/digital/LogicValue';
import { SimEngine } from '@/engine/worker/SimEngine';

function makeDoc(
  components: ComponentInstance[],
  wires: WireSegment[] = [],
  name = 'Verification Circuit'
): CircuitDocument {
  return {
    id: `ver-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    version: 1,
    updatedAt: 0,
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components,
    wires,
    probes: []
  };
}

function comp(
  id: string,
  defId: string,
  x: number,
  y: number,
  params: ComponentInstance['params'] = {},
  label = ''
): ComponentInstance {
  return { id, defId, x, y, facing: 0, flipX: false, label, params };
}

function pinWorld(c: ComponentInstance, pinId: string): { x: number; y: number } {
  const sp = resolveInstancePins(c).find((p) => p.id === pinId);
  if (!sp) throw new Error(`Missing pin ${pinId} on ${c.defId}`);
  return localToWorld(c, { x: sp.x, y: sp.y });
}

function connectDirect(idPrefix: string, aComp: ComponentInstance, aPin: string, bComp: ComponentInstance, bPin: string): WireSegment[] {
  const a = pinWorld(aComp, aPin);
  const b = pinWorld(bComp, bPin);
  if (a.x === b.x && a.y === b.y) return [];
  if (a.x === b.x || a.y === b.y) {
    return [{ id: `${idPrefix}_0`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }];
  }
  return [
    { id: `${idPrefix}_h`, x1: a.x, y1: a.y, x2: b.x, y2: a.y },
    { id: `${idPrefix}_v`, x1: b.x, y1: a.y, x2: b.x, y2: b.y }
  ];
}

/**
 * Connect arbitrary component pins cleanly without planar crossing issues by tying each terminal
 * to a dedicated local Tunnel anchor (matching Logisim schematic Tunnel best practices).
 */
function tieTunnels(
  components: ComponentInstance[],
  netPrefix: string,
  pairs: Array<[ComponentInstance, string, number?]>
): void {
  pairs.forEach(([target, pinId, width = 1], idx) => {
    const wp = pinWorld(target, pinId);
    // Offset tunnel 20px away along negative x? No — place tunnel pin directly on pinWorld by facing 0 (pin at x:+20,y:0 -> origin x-20)
    components.push(
      comp(`${netPrefix}_t${idx}_${Math.random().toString(36).slice(2, 6)}`, 'tunnel', wp.x - 20, wp.y, {
        width,
        label: netPrefix
      }, netPrefix)
    );
  });
}

function runAnalogCircuit(components: ComponentInstance[], wires: WireSegment[]) {
  const doc = makeDoc(components, wires);
  const netlist = compileNetlist(doc, COMPONENT_DEF_MAP);
  const solver = new AnalogSolver(netlist, doc.components);
  return { netlist, solver };
}

function makeDigitalSolver(doc: CircuitDocument): DigitalSolver {
  const solver = new DigitalSolver({ resolvePins: resolveInstancePins });
  solver.setDocument(doc);
  solver.propagate();
  return solver;
}

describe('Phase Verification: Analog Analytic & Nonlinear Curves', () => {
  it('matches analytic RC step response Vc(t) = V0*(1 - exp(-t/RC)) across multiple time constants', () => {
    const V0 = 5;
    const R = 1000;
    const C = 1e-6; // tau = 1 ms
    const tau = R * C;

    const src = comp('v1', 'dc_source', 0, 0, { waveform: 'dc', dc: V0 });
    const gnd = comp('g0', 'ground', 0, 120);
    const res = comp('r1', 'resistor', 200, -30, { resistance: R });
    // Rotate capacitor 90° vertically at x=360, y=0 -> pin a at (360,-30), pin b at (360,30)
    const cap: ComponentInstance = {
      id: 'c1',
      defId: 'capacitor',
      x: 360,
      y: 0,
      facing: 90,
      flipX: false,
      label: '',
      params: { capacitance: C }
    };
    const comps = [src, gnd, res, cap];

    const wires: WireSegment[] = [
      ...connectDirect('w1', src, 'pos', res, 'a'),
      ...connectDirect('w2', res, 'b', cap, 'a'),
      // Route cap:b down to gnd row y=110 safely below src:neg at (0,30)
      { id: 'w3a', x1: 360, y1: 30, x2: 360, y2: 110 },
      { id: 'w3b', x1: 360, y1: 110, x2: 0, y2: 110 },
      { id: 'w4', x1: 0, y1: 30, x2: 0, y2: 110 }
    ];

    const { netlist, solver } = runAnalogCircuit(comps, wires);
    const nCap = netlist.pinNodeMap.get('c1:a')!;
    expect(solver.buildSnapshot(0, true).nodeVoltages[nCap]).toBeCloseTo(0, 3);

    // Integrate in fine substeps up to 0.5*tau, 1*tau, 2*tau, 3*tau and compare against exact analytic exponential
    for (const mult of [0.5, 1.0, 2.0, 3.0]) {
      const targetT = mult * tau;
      const curT = solver.buildSnapshot(0, true).time;
      const dt = (targetT - curT) / 40;
      let snap = solver.buildSnapshot(0, true);
      for (let i = 0; i < 40; i++) {
        snap = solver.stepTransient(dt);
      }
      const simulated = snap.nodeVoltages[nCap];
      const analytic = V0 * (1 - Math.exp(-targetT / tau));
      expect(Math.abs(simulated - analytic)).toBeLessThan(0.03);
    }
  });

  it('matches Shockley diode I-V equation across reverse and forward bias sweep', () => {
    const isat = 1e-12;
    const sweepSupply = [-3.0, 0.0, 0.4, 0.8, 1.5, 3.0, 5.0];

    for (const vSupply of sweepSupply) {
      const src = comp('v1', 'dc_source', 0, 0, { waveform: 'dc', dc: vSupply });
      const res = comp('r1', 'resistor', 160, -30, { resistance: 100 });
      const diode: ComponentInstance = {
        id: 'd1',
        defId: 'diode',
        x: 320,
        y: 0,
        facing: 90,
        flipX: false,
        label: '',
        params: { isat }
      };
      const gnd = comp('g0', 'ground', 0, 120);
      const wires: WireSegment[] = [
        ...connectDirect('w1', src, 'pos', res, 'a'),
        ...connectDirect('w2', res, 'b', diode, 'a'),
        { id: 'w3a', x1: 320, y1: 30, x2: 320, y2: 110 },
        { id: 'w3b', x1: 320, y1: 110, x2: 0, y2: 110 },
        { id: 'w4', x1: 0, y1: 30, x2: 0, y2: 110 }
      ];
      const { netlist, solver } = runAnalogCircuit([src, res, diode, gnd], wires);
      const snap = solver.solveDC();
      expect(snap.converged).toBe(true);
      const vd = snap.nodeVoltages[netlist.pinNodeMap.get('d1:a')!] - snap.nodeVoltages[netlist.pinNodeMap.get('d1:k')!];
      const iSim = snap.branchCurrents.get('d1') ?? 0;
      const iAnalytic = isat * (Math.exp(vd / THERMAL_VOLTAGE) - 1) + vd * 1e-12;
      const modelDirect = evalDiodeJunction(vd, isat, 1.0).current;
      if (vSupply <= 0) {
        expect(Math.abs(iSim)).toBeLessThan(1e-8);
      } else {
        const relErr = Math.abs(iSim - modelDirect) / Math.max(1e-9, Math.abs(modelDirect));
        expect(relErr).toBeLessThan(0.02);
        const shockleyErr = Math.abs(iSim - iAnalytic) / Math.max(1e-9, Math.abs(iAnalytic));
        expect(shockleyErr).toBeLessThan(0.02);
      }
    }
  });
});

describe('Phase Verification: Digital Core (Truth Tables, Flip-Flops, Tri-State)', () => {
  it('verifies complete truth tables for all 10 Logisim combinational gates', () => {
    // 1-input unary gates
    for (const [defId, table] of [
      ['gate_not', [[BIT_ZERO, BIT_ONE], [BIT_ONE, BIT_ZERO]]],
      ['gate_buffer', [[BIT_ZERO, BIT_ZERO], [BIT_ONE, BIT_ONE]]]
    ] as const) {
      const a = comp('a', 'pin_in', 0, 0, { width: 1 });
      const g = comp('g', defId, 160, 0, { width: 1 });
      const y = comp('y', 'pin_out', 320, 0, { width: 1 });
      const wires = [...connectDirect('i', a, 'out', g, 'in'), ...connectDirect('o', g, 'out', y, 'in')];
      const solver = makeDigitalSolver(makeDoc([a, g, y], wires));
      for (const [inV, expV] of table) {
        solver.setExternalInput('a', 'out', inV);
        solver.propagate();
        expect(solver.getPortValue('y', 'in')).toEqual(expV);
      }
      // Floating input: inverter produces Error (E), standard buffer forwards Z
      solver.setExternalInput('a', 'out', BIT_Z);
      solver.propagate();
      expect(solver.getPortValue('y', 'in')).toEqual(defId === 'gate_not' ? BIT_E : BIT_Z);
    }

    // 2-input binary gates
    const pairs: Array<[number, number]> = [[0, 0], [0, 1], [1, 0], [1, 1]];
    const gateSpecs: Array<[string, (a: number, b: number) => number]> = [
      ['gate_and', (a, b) => a & b],
      ['gate_or', (a, b) => a | b],
      ['gate_nand', (a, b) => (a & b) ^ 1],
      ['gate_nor', (a, b) => (a | b) ^ 1],
      ['gate_xor', (a, b) => a ^ b],
      ['gate_xnor', (a, b) => (a ^ b) ^ 1],
      ['gate_odd_parity', (a, b) => a ^ b],
      ['gate_even_parity', (a, b) => (a ^ b) ^ 1]
    ];

    for (const [defId, fn] of gateSpecs) {
      const a = comp('a', 'pin_in', 0, -40, { width: 1 });
      const b = comp('b', 'pin_in', 0, 40, { width: 1 });
      const g = comp('g', defId, 180, 0, { width: 1, inputs: 2 });
      const y = comp('y', 'pin_out', 340, 0, { width: 1 });
      const comps = [a, b, g, y];
      tieTunnels(comps, `g_${defId}_a`, [[a, 'out'], [g, 'in0']]);
      tieTunnels(comps, `g_${defId}_b`, [[b, 'out'], [g, 'in1']]);
      tieTunnels(comps, `g_${defId}_y`, [[g, 'out'], [y, 'in']]);
      const solver = makeDigitalSolver(makeDoc(comps));

      for (const [av, bv] of pairs) {
        solver.setExternalInput('a', 'out', av ? BIT_ONE : BIT_ZERO);
        solver.setExternalInput('b', 'out', bv ? BIT_ONE : BIT_ZERO);
        solver.propagate();
        const expected = fn(av, bv) ? BIT_ONE : BIT_ZERO;
        expect(solver.getPortValue('y', 'in')).toEqual(expected);
      }
    }
  });

  it('verifies D-FF / JK-FF / SR-FF rising-edge timing and async preset/clear', () => {
    const dIn = comp('din', 'pin_in', 0, -60, { width: 1 });
    const clk = comp('clk', 'pin_in', 0, 0, { width: 1 });
    const clr = comp('clr', 'pin_in', 0, 60, { width: 1 });
    const pre = comp('pre', 'pin_in', 0, 120, { width: 1 });
    const dff = comp('ff', 'dff', 220, 0, { trigger: 'rising' });
    const qOut = comp('qout', 'pin_out', 420, 0, { width: 1 });

    const comps = [dIn, clk, clr, pre, dff, qOut];
    tieTunnels(comps, 'ff_d', [[dIn, 'out'], [dff, 'd']]);
    tieTunnels(comps, 'ff_ck', [[clk, 'out'], [dff, 'clk']]);
    tieTunnels(comps, 'ff_clr', [[clr, 'out'], [dff, 'clr']]);
    tieTunnels(comps, 'ff_pre', [[pre, 'out'], [dff, 'pre']]);
    tieTunnels(comps, 'ff_q', [[dff, 'q'], [qOut, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));
    solver.setExternalInput('clr', 'out', BIT_ZERO);
    solver.setExternalInput('pre', 'out', BIT_ZERO);
    solver.setExternalInput('clk', 'out', BIT_ZERO);
    solver.setExternalInput('din', 'out', BIT_ONE);
    solver.propagate();
    expect(solver.getPortValue('qout', 'in')).toEqual(BIT_ZERO); // before rising edge

    solver.setExternalInput('clk', 'out', BIT_ONE); // rising edge captures 1
    solver.propagate();
    expect(solver.getPortValue('qout', 'in')).toEqual(BIT_ONE);

    solver.setExternalInput('din', 'out', BIT_ZERO); // change D while CLK=1 must not change Q
    solver.propagate();
    expect(solver.getPortValue('qout', 'in')).toEqual(BIT_ONE);

    solver.setExternalInput('clk', 'out', BIT_ZERO); // falling edge holds
    solver.propagate();
    expect(solver.getPortValue('qout', 'in')).toEqual(BIT_ONE);

    solver.setExternalInput('clr', 'out', BIT_ONE); // async clear overrides immediately
    solver.propagate();
    expect(solver.getPortValue('qout', 'in')).toEqual(BIT_ZERO);

    solver.setExternalInput('clr', 'out', BIT_ZERO);
    solver.setExternalInput('pre', 'out', BIT_ONE); // async preset
    solver.propagate();
    expect(solver.getPortValue('qout', 'in')).toEqual(BIT_ONE);
  });

  it('resolves shared tri-state bus conflict (0 vs 1 -> E) and Z floating vs active drive', () => {
    const a1 = comp('a1', 'pin_in', 0, -80, { width: 1 });
    const e1 = comp('e1', 'pin_in', 0, -40, { width: 1 });
    const a2 = comp('a2', 'pin_in', 0, 40, { width: 1 });
    const e2 = comp('e2', 'pin_in', 0, 80, { width: 1 });
    const b1 = comp('b1', 'tristate_buf', 160, -60, { width: 1 });
    const b2 = comp('b2', 'tristate_buf', 160, 60, { width: 1 });
    const busOut = comp('bus', 'pin_out', 320, 0, { width: 1 });

    const comps = [a1, e1, a2, e2, b1, b2, busOut];
    tieTunnels(comps, 't_a1', [[a1, 'out'], [b1, 'in']]);
    tieTunnels(comps, 't_e1', [[e1, 'out'], [b1, 'en']]);
    tieTunnels(comps, 't_a2', [[a2, 'out'], [b2, 'in']]);
    tieTunnels(comps, 't_e2', [[e2, 'out'], [b2, 'en']]);
    tieTunnels(comps, 't_bus', [[b1, 'out'], [b2, 'out'], [busOut, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));

    // Both disabled -> floating Z
    solver.setExternalInput('e1', 'out', BIT_ZERO);
    solver.setExternalInput('e2', 'out', BIT_ZERO);
    solver.propagate();
    expect(solver.getPortValue('bus', 'in')).toEqual(BIT_Z);

    // Only driver 1 active (1)
    solver.setExternalInput('a1', 'out', BIT_ONE);
    solver.setExternalInput('e1', 'out', BIT_ONE);
    solver.propagate();
    expect(solver.getPortValue('bus', 'in')).toEqual(BIT_ONE);

    // Driver 2 also enabled with opposite value (0) -> conflict E (X error bit)
    solver.setExternalInput('a2', 'out', BIT_ZERO);
    solver.setExternalInput('e2', 'out', BIT_ONE);
    solver.propagate();
    expect(solver.getPortValue('bus', 'in')).toEqual(BIT_E);

    // Both drive same value (1 and 1) -> resolves cleanly to 1
    solver.setExternalInput('a2', 'out', BIT_ONE);
    solver.propagate();
    expect(solver.getPortValue('bus', 'in')).toEqual(BIT_ONE);
  });
});

describe('Logisim Cross-Check: 10 Reference Circuits', () => {
  it('1. 4-bit Full Adder with carry-in and carry-out overflow', () => {
    const a = comp('a', 'pin_in', 0, -40, { width: 4 });
    const b = comp('b', 'pin_in', 0, 20, { width: 4 });
    const cin = comp('cin', 'pin_in', 0, 80, { width: 1 });
    const add = comp('add', 'adder', 200, 0, { width: 4 });
    const sum = comp('sum', 'pin_out', 380, -20, { width: 4 });
    const cout = comp('cout', 'pin_out', 380, 40, { width: 1 });

    const comps = [a, b, cin, add, sum, cout];
    tieTunnels(comps, 'add_a', [[a, 'out', 4], [add, 'a', 4]], );
    tieTunnels(comps, 'add_b', [[b, 'out', 4], [add, 'b', 4]]);
    tieTunnels(comps, 'add_cin', [[cin, 'out'], [add, 'cin']]);
    tieTunnels(comps, 'add_s', [[add, 'sum', 4], [sum, 'in', 4]]);
    tieTunnels(comps, 'add_co', [[add, 'cout'], [cout, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));
    const cases: Array<[bigint, bigint, number, bigint, number]> = [
      [5n, 3n, 0, 8n, 0],
      [9n, 6n, 1, 0n, 1],
      [15n, 15n, 1, 15n, 1]
    ];
    for (const [av, bv, ci, expS, expCo] of cases) {
      solver.setExternalInput('a', 'out', knownValue(4, av));
      solver.setExternalInput('b', 'out', knownValue(4, bv));
      solver.setExternalInput('cin', 'out', ci ? BIT_ONE : BIT_ZERO);
      solver.propagate();
      expect(solver.getPortValue('sum', 'in').value).toBe(expS);
      expect(solver.getPortValue('cout', 'in')).toEqual(expCo ? BIT_ONE : BIT_ZERO);
    }
  });

  it('2. Mod-10 BCD Decade Counter with wrap & goal carry flag', () => {
    const clk = comp('clk', 'clock', 0, 0);
    const en = comp('en', 'constant', 0, -60, { width: 1, value: '1' });
    const ud = comp('ud', 'constant', 0, 60, { width: 1, value: '1' });
    const cnt = comp('cnt', 'counter', 220, 0, { width: 4, max: '9', ongoal: 'wrap', trigger: 'rising' });
    const q = comp('q', 'pin_out', 400, -20, { width: 4 });
    const ovf = comp('ovf', 'pin_out', 400, 20, { width: 1 });

    const comps = [clk, en, ud, cnt, q, ovf];
    tieTunnels(comps, 'cnt_ck', [[clk, 'out'], [cnt, 'clk']]);
    tieTunnels(comps, 'cnt_en', [[en, 'out'], [cnt, 'en']]);
    tieTunnels(comps, 'cnt_ud', [[ud, 'out'], [cnt, 'ud']]);
    tieTunnels(comps, 'cnt_q', [[cnt, 'out', 4], [q, 'in', 4]]);
    tieTunnels(comps, 'cnt_ov', [[cnt, 'carry'], [ovf, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));
    const seq: number[] = [];
    const carries: number[] = [];
    for (let step = 0; step < 11; step++) {
      solver.tickHalfCycle(); // rising or falling depending on phase
      solver.tickHalfCycle();
      seq.push(Number(solver.getPortValue('q', 'in').value));
      carries.push(solver.getPortValue('ovf', 'in') === BIT_ONE ? 1 : 0);
    }
    expect(seq).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1]);
    expect(carries[8]).toBe(1); // count === 9 -> OVF asserted at max goal
    expect(carries[9]).toBe(0);
  });

  it('3. Cross-coupled NAND SR Latch holding Q=1 / Q=0 across inactive (1,1) inputs', () => {
    const sBar = comp('sb', 'pin_in', 0, -40, { width: 1 });
    const rBar = comp('rb', 'pin_in', 0, 40, { width: 1 });
    const g1 = comp('g1', 'gate_nand', 180, -40, { width: 1, inputs: 2 });
    const g2 = comp('g2', 'gate_nand', 180, 40, { width: 1, inputs: 2 });
    const q = comp('q', 'pin_out', 360, -40, { width: 1 });
    const nq = comp('nq', 'pin_out', 360, 40, { width: 1 });

    const comps = [sBar, rBar, g1, g2, q, nq];
    tieTunnels(comps, 'sr_sb', [[sBar, 'out'], [g1, 'in0']]);
    tieTunnels(comps, 'sr_rb', [[rBar, 'out'], [g2, 'in1']]);
    tieTunnels(comps, 'sr_q', [[g1, 'out'], [g2, 'in0'], [q, 'in']]);
    tieTunnels(comps, 'sr_nq', [[g2, 'out'], [g1, 'in1'], [nq, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));
    // Assert Set (Sbar=0, Rbar=1) -> Q=1, !Q=0
    solver.setExternalInput('sb', 'out', BIT_ZERO);
    solver.setExternalInput('rb', 'out', BIT_ONE);
    solver.propagate();
    expect(solver.getPortValue('q', 'in')).toEqual(BIT_ONE);
    expect(solver.getPortValue('nq', 'in')).toEqual(BIT_ZERO);

    // Return to hold (Sbar=1, Rbar=1) -> retains Q=1
    solver.setExternalInput('sb', 'out', BIT_ONE);
    solver.propagate();
    expect(solver.getPortValue('q', 'in')).toEqual(BIT_ONE);

    // Assert Reset (Sbar=1, Rbar=0) -> Q=0, !Q=1
    solver.setExternalInput('rb', 'out', BIT_ZERO);
    solver.propagate();
    expect(solver.getPortValue('q', 'in')).toEqual(BIT_ZERO);
    expect(solver.getPortValue('nq', 'in')).toEqual(BIT_ONE);
  });

  it('4. TTL 74138 3-to-8 Decoder + 74151 8-to-1 Multiplexer pipeline', () => {
    const dec = comp('u138', 'ttl_74138', 160, 0);
    const mux = comp('u151', 'ttl_74151', 420, 0);
    const sel = comp('sel', 'pin_in', 0, -100, { width: 3 });
    const split = comp('sp', 'splitter', 60, -100, { incoming: 3, fanout: 3 });
    const gnd = comp('g0', 'constant', 0, 80, { width: 1, value: '0' });
    const vdd = comp('v1', 'constant', 0, 120, { width: 1, value: '1' });
    const yOut = comp('y', 'pin_out', 620, -20, { width: 1 });
    const wOut = comp('w', 'pin_out', 620, 20, { width: 1 });

    const comps = [dec, mux, sel, split, gnd, vdd, yOut, wOut];
    tieTunnels(comps, 'p_sel3', [[sel, 'out', 3], [split, 'combined', 3]]);
    tieTunnels(comps, 'p_s0', [[split, 'split0'], [dec, 'p1'], [mux, 'p11']]);
    tieTunnels(comps, 'p_s1', [[split, 'split1'], [dec, 'p2'], [mux, 'p10']]);
    tieTunnels(comps, 'p_s2', [[split, 'split2'], [dec, 'p3'], [mux, 'p9']]);
    tieTunnels(comps, 'p_gnd', [[gnd, 'out'], [dec, 'p4'], [dec, 'p5'], [mux, 'p7']]);
    tieTunnels(comps, 'p_vdd', [[vdd, 'out'], [dec, 'p6']]);
    // Feed active-low 74138 outputs [15,14,13,12,11,10,9,7] into 74151 data inputs [4,3,2,1,15,14,13,12]
    const decOuts = ['p15', 'p14', 'p13', 'p12', 'p11', 'p10', 'p9', 'p7'];
    const muxIns = ['p4', 'p3', 'p2', 'p1', 'p15', 'p14', 'p13', 'p12'];
    for (let i = 0; i < 8; i++) {
      tieTunnels(comps, `p_ch${i}`, [[dec, decOuts[i]], [mux, muxIns[i]]]);
    }
    tieTunnels(comps, 'p_y', [[mux, 'p5'], [yOut, 'in']]);
    tieTunnels(comps, 'p_w', [[mux, 'p6'], [wOut, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));
    for (let addr = 0; addr < 8; addr++) {
      solver.setExternalInput('sel', 'out', knownValue(3, BigInt(addr)));
      solver.propagate();
      // Active-low one-hot from 74138 matches selected channel on 74151 -> Y=0, !W=1
      expect(solver.getPortValue('y', 'in')).toEqual(BIT_ZERO);
      expect(solver.getPortValue('w', 'in')).toEqual(BIT_ONE);
    }
  });

  it('5. 4-bit Magnitude Comparator (GT / EQ / LT)', () => {
    const a = comp('a', 'pin_in', 0, -40, { width: 4 });
    const b = comp('b', 'pin_in', 0, 40, { width: 4 });
    const cmp = comp('cmp', 'comparator', 200, 0, { width: 4, mode: 'unsigned' });
    const gt = comp('gt', 'pin_out', 380, -40, { width: 1 });
    const eq = comp('eq', 'pin_out', 380, 0, { width: 1 });
    const lt = comp('lt', 'pin_out', 380, 40, { width: 1 });

    const comps = [a, b, cmp, gt, eq, lt];
    tieTunnels(comps, 'c_a', [[a, 'out', 4], [cmp, 'a', 4]]);
    tieTunnels(comps, 'c_b', [[b, 'out', 4], [cmp, 'b', 4]]);
    tieTunnels(comps, 'c_gt', [[cmp, 'gt'], [gt, 'in']]);
    tieTunnels(comps, 'c_eq', [[cmp, 'eq'], [eq, 'in']]);
    tieTunnels(comps, 'c_lt', [[cmp, 'lt'], [lt, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));
    for (const [av, bv, eg, ee, el] of [
      [12n, 5n, 1, 0, 0],
      [7n, 7n, 0, 1, 0],
      [2n, 14n, 0, 0, 1]
    ] as const) {
      solver.setExternalInput('a', 'out', knownValue(4, av));
      solver.setExternalInput('b', 'out', knownValue(4, bv));
      solver.propagate();
      expect(solver.getPortValue('gt', 'in')).toEqual(eg ? BIT_ONE : BIT_ZERO);
      expect(solver.getPortValue('eq', 'in')).toEqual(ee ? BIT_ONE : BIT_ZERO);
      expect(solver.getPortValue('lt', 'in')).toEqual(el ? BIT_ONE : BIT_ZERO);
    }
  });

  it('6. TTL 74161 4-bit Counter -> 7447 BCD Decoder -> 7-Segment Display (digits 0..3)', () => {
    const clk = comp('clk', 'clock', 0, 0);
    const vdd = comp('v1', 'constant', 0, 80, { width: 1, value: '1' });
    const cnt = comp('u161', 'ttl_74161', 180, 0);
    const dec = comp('u47', 'ttl_7447', 400, 0);
    const seg = comp('seg', 'seven_seg', 620, 0, { active: false, decimalPoint: false });

    const comps = [clk, vdd, cnt, dec, seg];
    tieTunnels(comps, 'b_ck', [[clk, 'out'], [cnt, 'p2']]);
    // 74161 active run: nClr=1(p1), nLoad=1(p9), ENP=1(p7), ENT=1(p10)
    // 7447 active decode: LT=1(p3), BI/RBO unused/Z or high, RBI=1(p5)
    tieTunnels(comps, 'b_hi', [[vdd, 'out'], [cnt, 'p1'], [cnt, 'p9'], [cnt, 'p7'], [cnt, 'p10'], [dec, 'p3'], [dec, 'p5']]);
    // 74161 Q0..Q3 pins [14,13,12,11] -> 7447 A,B,C,D pins [7,1,2,6]
    tieTunnels(comps, 'b_q0', [[cnt, 'p14'], [dec, 'p7']]);
    tieTunnels(comps, 'b_q1', [[cnt, 'p13'], [dec, 'p1']]);
    tieTunnels(comps, 'b_q2', [[cnt, 'p12'], [dec, 'p2']]);
    tieTunnels(comps, 'b_q3', [[cnt, 'p11'], [dec, 'p6']]);
    // 7447 segments [13,12,11,10,9,15,14] -> seven_seg [a,b,c,d,e,f,g]
    const decSegPins = ['p13', 'p12', 'p11', 'p10', 'p9', 'p15', 'p14'];
    const segInPins = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    for (let i = 0; i < 7; i++) {
      tieTunnels(comps, `b_s${i}`, [[dec, decSegPins[i]], [seg, segInPins[i]]]);
    }

    const solver = makeDigitalSolver(makeDoc(comps));
    // Initially count = 0 -> segments a,b,c,d,e,f active (active=false -> 0 lit): g off (1)
    expect((solver.getDisplayStates()['seg'] as { mask: number }).mask).toBe(0x3f);

    // Step through digits 1, 2, 3
    solver.tickHalfCycle();
    solver.tickHalfCycle();
    expect((solver.getDisplayStates()['seg'] as { mask: number }).mask).toBe(0x06); // digit 1: b,c

    solver.tickHalfCycle();
    solver.tickHalfCycle();
    expect((solver.getDisplayStates()['seg'] as { mask: number }).mask).toBe(0x5b); // digit 2: a,b,d,e,g

    solver.tickHalfCycle();
    solver.tickHalfCycle();
    expect((solver.getDisplayStates()['seg'] as { mask: number }).mask).toBe(0x4f); // digit 3: a,b,c,d,g
  });

  it('7. 8-bit SIPO Shift Register (74164) shifting byte pattern bit-by-bit', () => {
    const sin = comp('sin', 'pin_in', 0, -40, { width: 1 });
    const clk = comp('clk', 'pin_in', 0, 40, { width: 1 });
    const clrBar = comp('clr', 'constant', 0, 100, { width: 1, value: '1' });
    const sr = comp('u164', 'ttl_74164', 200, 0);
    const outPins = [3, 4, 5, 6, 10, 11, 12, 13].map((_pNum, idx) =>
      comp(`q${idx}`, 'pin_out', 400, -140 + idx * 40, { width: 1 })
    );

    const comps: ComponentInstance[] = [sin, clk, clrBar, sr, ...outPins];
    tieTunnels(comps, 'sr_in', [[sin, 'out'], [sr, 'p1'], [sr, 'p2']]);
    tieTunnels(comps, 'sr_ck', [[clk, 'out'], [sr, 'p8']]);
    tieTunnels(comps, 'sr_clr', [[clrBar, 'out'], [sr, 'p9']]);
    [3, 4, 5, 6, 10, 11, 12, 13].forEach((pNum, idx) => {
      tieTunnels(comps, `sr_q${idx}`, [[sr, `p${pNum}`], [outPins[idx], 'in']]);
    });

    const solver = makeDigitalSolver(makeDoc(comps));
    // Shift in bits [1, 0, 1, 1, 0, 0, 1, 0] oldest pushed to Q7
    const bits = [1, 0, 1, 1, 0, 0, 1, 0];
    for (const bit of bits) {
      solver.setExternalInput('sin', 'out', bit ? BIT_ONE : BIT_ZERO);
      solver.setExternalInput('clk', 'out', BIT_ZERO);
      solver.propagate();
      solver.setExternalInput('clk', 'out', BIT_ONE);
      solver.propagate();
    }
    const qObserved = outPins.map((_, idx) => (solver.getPortValue(`q${idx}`, 'in') === BIT_ONE ? 1 : 0));
    expect(qObserved).toEqual([...bits].reverse());
  });

  it('8. TTL 74181 4-bit ALU arithmetic Add and Logic XOR/AND operations', () => {
    const alu = comp('u181', 'ttl_74181', 260, 0);
    const aPin = comp('a', 'pin_in', 0, -100, { width: 4 });
    const bPin = comp('b', 'pin_in', 0, -40, { width: 4 });
    const sPin = comp('s', 'pin_in', 0, 20, { width: 4 });
    const mPin = comp('m', 'pin_in', 0, 80, { width: 1 });
    const nci = comp('ci', 'pin_in', 0, 120, { width: 1 });

    // Splitters to unpack 4-bit inputs (active-low on 74181: pin order [LSB..MSB])
    const spA = comp('spa', 'splitter', 80, -100, { incoming: 4, fanout: 4 });
    const spB = comp('spb', 'splitter', 80, -40, { incoming: 4, fanout: 4 });
    const spS = comp('sps', 'splitter', 80, 20, { incoming: 4, fanout: 4 });
    const fSp = comp('spf', 'splitter', 460, 0, { incoming: 4, fanout: 4 });
    const fOut = comp('fout', 'pin_out', 580, 0, { width: 4 });
    const aeqb = comp('aeqb', 'pin_out', 580, 60, { width: 1 });

    const comps = [alu, aPin, bPin, sPin, mPin, nci, spA, spB, spS, fSp, fOut, aeqb];
    tieTunnels(comps, 'alu_a4', [[aPin, 'out', 4], [spA, 'combined', 4]]);
    tieTunnels(comps, 'alu_b4', [[bPin, 'out', 4], [spB, 'combined', 4]]);
    tieTunnels(comps, 'alu_s4', [[sPin, 'out', 4], [spS, 'combined', 4]]);

    const aAluPins = ['p2', 'p23', 'p21', 'p19'];
    const bAluPins = ['p1', 'p22', 'p20', 'p18'];
    const sAluPins = ['p6', 'p5', 'p4', 'p3'];
    const fAluPins = ['p9', 'p10', 'p11', 'p13'];
    for (let i = 0; i < 4; i++) {
      tieTunnels(comps, `alu_a${i}`, [[spA, `split${i}`], [alu, aAluPins[i]]]);
      tieTunnels(comps, `alu_b${i}`, [[spB, `split${i}`], [alu, bAluPins[i]]]);
      tieTunnels(comps, `alu_s${i}`, [[spS, `split${i}`], [alu, sAluPins[i]]]);
      tieTunnels(comps, `alu_f${i}`, [[alu, fAluPins[i]], [fSp, `split${i}`]]);
    }
    tieTunnels(comps, 'alu_m', [[mPin, 'out'], [alu, 'p8']]);
    tieTunnels(comps, 'alu_ci', [[nci, 'out'], [alu, 'p7']]);
    tieTunnels(comps, 'alu_fout', [[fSp, 'combined', 4], [fOut, 'in', 4]]);
    tieTunnels(comps, 'alu_eq', [[alu, 'p14'], [aeqb, 'in']]);

    const solver = makeDigitalSolver(makeDoc(comps));

    // Active-low inputs/outputs for 74181 per Logisim TTL spec:
    // Addition (M=0, S=9 (A+B), nCi=1 -> carry-in=0): A=3 (~3=12), B=5 (~5=10) => F=8 (~8=7)
    solver.setExternalInput('m', 'out', BIT_ZERO);
    solver.setExternalInput('s', 'out', knownValue(4, 9n));
    solver.setExternalInput('ci', 'out', BIT_ONE); // nCi=1 means active ci=0
    solver.setExternalInput('a', 'out', knownValue(4, 3n ^ 0xfn));
    solver.setExternalInput('b', 'out', knownValue(4, 5n ^ 0xfn));
    solver.propagate();
    expect(Number(solver.getPortValue('fout', 'in').value) ^ 0xf).toBe(8);

    // Logic mode M=1, S=6 (A XOR B): 0b1010 ^ 0b1100 = 0b0110 (6)
    solver.setExternalInput('m', 'out', BIT_ONE);
    solver.setExternalInput('s', 'out', knownValue(4, 6n));
    solver.setExternalInput('a', 'out', knownValue(4, 0b1010n ^ 0xfn));
    solver.setExternalInput('b', 'out', knownValue(4, 0b1100n ^ 0xfn));
    solver.propagate();
    expect(Number(solver.getPortValue('fout', 'in').value) ^ 0xf).toBe(0b0110);
  });

  it('9. Synchronous Write / Asynchronous Read RAM (4x8b)', () => {
    const addr = comp('addr', 'pin_in', 0, -80, { width: 4 });
    const din = comp('din', 'pin_in', 0, -20, { width: 8 });
    const we = comp('we', 'pin_in', 0, 40, { width: 1 });
    const oe = comp('oe', 'constant', 0, 80, { width: 1, value: '1' });
    const clk = comp('clk', 'pin_in', 0, 120, { width: 1 });
    const ram = comp('ram', 'ram', 240, 0, { addrWidth: 4, dataWidth: 8, asyncread: true, trigger: 'rising' });
    const dout = comp('dout', 'pin_out', 460, 0, { width: 8 });

    const comps = [addr, din, we, oe, clk, ram, dout];
    tieTunnels(comps, 'r_a', [[addr, 'out', 4], [ram, 'addr', 4]]);
    tieTunnels(comps, 'r_d', [[din, 'out', 8], [ram, 'din', 8]]);
    tieTunnels(comps, 'r_we', [[we, 'out'], [ram, 'we']]);
    tieTunnels(comps, 'r_oe', [[oe, 'out'], [ram, 'oe']]);
    tieTunnels(comps, 'r_ck', [[clk, 'out'], [ram, 'clk']]);
    tieTunnels(comps, 'r_out', [[ram, 'dout', 8], [dout, 'in', 8]]);

    const solver = makeDigitalSolver(makeDoc(comps));
    // Write 0xA5 at addr 2, 0x3C at addr 5
    const writes: Array<[bigint, bigint]> = [[2n, 0xa5n], [5n, 0x3cn]];
    for (const [a, d] of writes) {
      solver.setExternalInput('we', 'out', BIT_ONE);
      solver.setExternalInput('addr', 'out', knownValue(4, a));
      solver.setExternalInput('din', 'out', knownValue(8, d));
      solver.setExternalInput('clk', 'out', BIT_ZERO);
      solver.propagate();
      solver.setExternalInput('clk', 'out', BIT_ONE);
      solver.propagate();
    }

    // Read back with WE=0
    solver.setExternalInput('we', 'out', BIT_ZERO);
    solver.setExternalInput('addr', 'out', knownValue(4, 2n));
    solver.propagate();
    expect(solver.getPortValue('dout', 'in').value).toBe(0xa5n);

    solver.setExternalInput('addr', 'out', knownValue(4, 5n));
    solver.propagate();
    expect(solver.getPortValue('dout', 'in').value).toBe(0x3cn);
  });

  it('10. 4-bit Programmable Accumulator CPU (PC -> ROM -> Adder -> Register loop)', () => {
    // Program in ROM adds immediate constants [3, 5, 2, 4] each cycle -> ACC trace [0, 3, 8, 10, 14]
    const clk = comp('clk', 'clock', 0, 0);
    const vdd = comp('v1', 'constant', 0, 80, { width: 1, value: '1' });
    const gnd = comp('g0', 'constant', 0, 120, { width: 1, value: '0' });
    const pc = comp('pc', 'counter', 160, 0, { width: 4, max: 'F', ongoal: 'wrap', trigger: 'rising' });
    const rom = comp('rom', 'rom', 340, 0, { addrWidth: 4, dataWidth: 4, contents: '3 5 2 4' });
    const add = comp('add', 'adder', 520, 0, { width: 4 });
    const acc = comp('acc', 'register', 700, 0, { width: 4, trigger: 'rising' });
    const accOut = comp('out', 'pin_out', 860, 0, { width: 4 });

    const comps = [clk, vdd, gnd, pc, rom, add, acc, accOut];
    tieTunnels(comps, 'cpu_ck', [[clk, 'out'], [pc, 'clk'], [acc, 'clk']]);
    tieTunnels(comps, 'cpu_hi', [[vdd, 'out'], [pc, 'en'], [pc, 'ud'], [acc, 'en']]);
    tieTunnels(comps, 'cpu_lo', [[gnd, 'out'], [add, 'cin']]);
    tieTunnels(comps, 'cpu_pc', [[pc, 'out', 4], [rom, 'addr', 4]]);
    tieTunnels(comps, 'cpu_imm', [[rom, 'dout', 4], [add, 'a', 4]]);
    tieTunnels(comps, 'cpu_sum', [[add, 'sum', 4], [acc, 'in', 4]]);
    tieTunnels(comps, 'cpu_acc', [[acc, 'out', 4], [add, 'b', 4], [accOut, 'in', 4]]);

    const solver = makeDigitalSolver(makeDoc(comps));
    const observedAcc = [Number(solver.getPortValue('out', 'in').value)];
    for (let cycle = 0; cycle < 4; cycle++) {
      solver.tickHalfCycle();
      solver.tickHalfCycle();
      observedAcc.push(Number(solver.getPortValue('out', 'in').value));
    }
    expect(observedAcc).toEqual([0, 3, 8, 10, 14]);
  });
});

describe('Performance Benchmark: 500 Components at >= 60fps Frame Budget', () => {
  it('simulates a 500-component circuit inside a 16.6ms per-frame budget via SimEngine', () => {
    const components: ComponentInstance[] = [];
    const wires: WireSegment[] = [];

    const clk = comp('clk0', 'clock', -80, 0, { frequency: 2 });
    components.push(clk);

    // 100 chains x 5 components = 500 digital gates/flip-flops + 1 clock (501 components total)
    for (let chain = 0; chain < 100; chain++) {
      const y = chain * 60;
      const g1 = comp(`g1_${chain}`, 'gate_not', 80, y, { width: 1 });
      const g2 = comp(`g2_${chain}`, 'gate_buffer', 220, y, { width: 1 });
      const ff = comp(`ff_${chain}`, 'tff', 360, y, { trigger: 'rising' });
      const g3 = comp(`g3_${chain}`, 'gate_not', 500, y, { width: 1 });
      const out = comp(`o_${chain}`, 'pin_out', 640, y, { width: 1 });

      components.push(g1, g2, ff, g3, out);
      if (chain === 0) {
        wires.push(...connectDirect(`c0_${chain}`, clk, 'out', g1, 'in'));
      } else {
        // Cascade clock vertically cleanly along x=40 column
        wires.push({ id: `bus_${chain}`, x1: 40, y1: (chain - 1) * 60, x2: 40, y2: y });
        wires.push({ id: `tap_${chain}`, x1: 40, y1: y, x2: pinWorld(g1, 'in').x, y2: y });
      }
      wires.push(
        ...connectDirect(`w1_${chain}`, g1, 'out', g2, 'in'),
        ...connectDirect(`w2_${chain}`, g2, 'out', ff, 'clk'),
        ...connectDirect(`w3_${chain}`, ff, 'q', g3, 'in'),
        ...connectDirect(`w4_${chain}`, g3, 'out', out, 'in')
      );
    }

    expect(components.length).toBe(501);

    const engine = new SimEngine();
    engine.setDocument(makeDoc(components, wires, '500-Component Benchmark'));

    const frames = 30;
    const t0 = performance.now();
    for (let f = 0; f < frames; f++) {
      engine.advance(1 / 60, 4, 1 / 60);
    }
    const elapsedMs = performance.now() - t0;
    const avgFrameMs = elapsedMs / frames;
    // Log exact measured timing and enforce 60fps (< 16.6ms/frame, generous CI margin < 25ms)
    expect(avgFrameMs).toBeLessThan(16.6);
  });
});
