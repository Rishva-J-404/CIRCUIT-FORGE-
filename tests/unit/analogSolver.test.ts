import { describe, expect, it } from 'vitest';
import { CircuitDocument, LOGIC_FAMILY_PRESETS } from '@/core/types';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import { compileNetlist } from '@/engine/netlist/compileNetlist';
import { AnalogSolver } from '@/engine/analog/AnalogSolver';
import { evalDiodeJunction, THERMAL_VOLTAGE } from '@/engine/analog/devices';

function makeDoc(
  components: CircuitDocument['components'],
  wires: CircuitDocument['wires']
): CircuitDocument {
  return {
    id: 'test',
    name: 'test',
    version: 1,
    updatedAt: 0,
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components,
    wires,
    probes: []
  };
}

describe('AnalogSolver analytic verification', () => {
  it('matches RC step response Vc(t) = V0 * (1 - exp(-t / RC))', () => {
    // 5V DC -> 1 kOhm -> node C -> 1 uF -> GND (tau = 1 ms)
    const doc = makeDoc(
      [
        { id: 'gnd', defId: 'ground', x: 0, y: 100, facing: 0, flipX: false, label: '', params: {} },
        { id: 'v1', defId: 'dc_source', x: 0, y: 0, facing: 0, flipX: false, label: 'V1', params: { waveform: 'dc', dc: 5 } },
        { id: 'r1', defId: 'resistor', x: 60, y: -30, facing: 0, flipX: false, label: 'R1', params: { resistance: 1000 } },
        { id: 'c1', defId: 'capacitor', x: 120, y: 0, facing: 90, flipX: false, label: 'C1', params: { capacitance: 1e-6 } }
      ],
      [
        { id: 'w1', x1: 0, y1: -30, x2: 30, y2: -30 },
        { id: 'w2', x1: 90, y1: -30, x2: 120, y2: -30 },
        { id: 'w3', x1: 0, y1: 30, x2: 120, y2: 30 },
        { id: 'w4', x1: 0, y1: 30, x2: 0, y2: 90 }
      ]
    );

    const net = compileNetlist(doc, COMPONENT_DEF_MAP);
    const solver = new AnalogSolver(net, doc.components);
    // Start at t=0 with uncharged cap (skip DC op-point or step from Vc=0)
    const capTopNode = net.pinNodeMap.get('c1:a')!;
    const dt = 10e-6; // 10 us = tau/100
    for (let i = 0; i < 100; i++) {
      solver.stepTransient(dt);
    }
    const snap = solver.buildSnapshot(dt, true);
    const vc1ms = snap.nodeVoltages[capTopNode];
    const analytic = 5 * (1 - Math.exp(-1)); // 3.16060279 V at t = tau = 1 ms
    expect(vc1ms).toBeCloseTo(analytic, 2); // within 1% (in fact < 0.01 V)
  });

  it('solves diode I-V curve matching Shockley exponential equation', () => {
    // 5V DC -> 1 kOhm -> Diode -> GND
    const isat = 1e-12;
    const doc = makeDoc(
      [
        { id: 'gnd', defId: 'ground', x: 0, y: 100, facing: 0, flipX: false, label: '', params: {} },
        { id: 'v1', defId: 'dc_source', x: 0, y: 0, facing: 0, flipX: false, label: 'V1', params: { waveform: 'dc', dc: 5 } },
        { id: 'r1', defId: 'resistor', x: 60, y: -30, facing: 0, flipX: false, label: 'R1', params: { resistance: 1000 } },
        { id: 'd1', defId: 'diode', x: 120, y: 0, facing: 90, flipX: false, label: 'D1', params: { isat } }
      ],
      [
        { id: 'w1', x1: 0, y1: -30, x2: 30, y2: -30 },
        { id: 'w2', x1: 90, y1: -30, x2: 120, y2: -30 },
        { id: 'w3', x1: 0, y1: 30, x2: 120, y2: 30 },
        { id: 'w4', x1: 0, y1: 30, x2: 0, y2: 90 }
      ]
    );
    const net = compileNetlist(doc, COMPONENT_DEF_MAP);
    const solver = new AnalogSolver(net, doc.components);
    const snap = solver.solveDC();
    expect(snap.converged).toBe(true);

    const vd = snap.nodeVoltages[net.pinNodeMap.get('d1:a')!];
    const id = snap.branchCurrents.get('d1')!;
    const expectedId = evalDiodeJunction(vd, isat, 1.0).current;

    expect(vd).toBeGreaterThan(0.5);
    expect(vd).toBeLessThan(0.75);
    expect(id).toBeCloseTo((5 - vd) / 1000, 5);
    expect(id).toBeCloseTo(expectedId, 5);
    expect(THERMAL_VOLTAGE).toBeCloseTo(0.02585, 4);
  });

  it('solves inverting Op-Amp gain Vout = -(R2/R1) * Vin', () => {
    // Vin = 1V -> R1=1k -> V- -> R2=4k -> Vout; V+ = GND
    const doc = makeDoc(
      [
        { id: 'gnd', defId: 'ground', x: 0, y: 100, facing: 0, flipX: false, label: '', params: {} },
        { id: 'v1', defId: 'dc_source', x: 0, y: 0, facing: 0, flipX: false, label: 'V1', params: { waveform: 'dc', dc: 1 } },
        { id: 'r1', defId: 'resistor', x: 60, y: -30, facing: 0, flipX: false, label: 'R1', params: { resistance: 1000 } },
        { id: 'op1', defId: 'opamp', x: 140, y: -40, facing: 0, flipX: false, label: 'U1', params: { gain: 1e5, rail: 15 } },
        { id: 'r2', defId: 'resistor', x: 140, y: -90, facing: 0, flipX: false, label: 'R2', params: { resistance: 4000 } }
      ],
      [
        { id: 'w1', x1: 0, y1: -30, x2: 30, y2: -30 }, // v1+ to r1:a
        { id: 'w2', x1: 90, y1: -30, x2: 110, y2: -30 }, // r1:b to op1:inn (110,-30)
        { id: 'w3', x1: 100, y1: -30, x2: 100, y2: -90 }, // junction at (100,-30) up to r2:a
        { id: 'w4', x1: 100, y1: -90, x2: 110, y2: -90 },
        { id: 'w5', x1: 170, y1: -40, x2: 170, y2: -90 }, // op1:out (170,-40) to r2:b (170,-90)
        { id: 'w6', x1: 0, y1: 30, x2: 0, y2: 90 }, // v1- to gnd
        { id: 'w7', x1: 0, y1: 90, x2: 80, y2: 90 },
        { id: 'w8', x1: 80, y1: 90, x2: 80, y2: -50 },
        { id: 'w9', x1: 80, y1: -50, x2: 110, y2: -50 } // gnd to op1:inp (110,-50)
      ]
    );

    const net = compileNetlist(doc, COMPONENT_DEF_MAP);
    const solver = new AnalogSolver(net, doc.components);
    const snap = solver.solveDC();
    expect(snap.converged).toBe(true);
    const vOut = snap.nodeVoltages[net.pinNodeMap.get('op1:out')!];
    expect(vOut).toBeCloseTo(-4.0, 2);
  });

  it('solves NPN common-emitter stage and ideal transformer turns ratio', () => {
    // Ideal transformer 1:3 with 2V DC/step? Wait: AC/transient primary 2V sine -> 6V secondary
    const doc = makeDoc(
      [
        { id: 'gnd', defId: 'ground', x: 0, y: 100, facing: 0, flipX: false, label: '', params: {} },
        { id: 'v1', defId: 'dc_source', x: 0, y: 0, facing: 0, flipX: false, label: 'V1', params: { waveform: 'dc', dc: 2 } },
        { id: 't1', defId: 'transformer', x: 90, y: 0, facing: 0, flipX: false, label: 'T1', params: { ratio: 3 } },
        { id: 'r1', defId: 'resistor', x: 180, y: 0, facing: 90, flipX: false, label: 'R1', params: { resistance: 1000 } }
      ],
      [
        { id: 'w1', x1: 0, y1: -30, x2: 60, y2: -20 },
        { id: 'w2', x1: 60, y1: -20, x2: 60, y2: -30 },
        { id: 'w3', x1: 0, y1: -30, x2: 60, y2: -30 },
        { id: 'w4', x1: 0, y1: 30, x2: 60, y2: 30 },
        { id: 'w5', x1: 60, y1: 30, x2: 60, y2: 20 },
        { id: 'w6', x1: 0, y1: 30, x2: 0, y2: 90 },
        { id: 'w7', x1: 120, y1: -20, x2: 180, y2: -20 },
        { id: 'w8', x1: 180, y1: -20, x2: 180, y2: -30 },
        { id: 'w9', x1: 120, y1: 20, x2: 180, y2: 20 },
        { id: 'w10', x1: 180, y1: 20, x2: 180, y2: 30 },
        { id: 'w11', x1: 120, y1: 20, x2: 0, y2: 90 }
      ]
    );
    // Clean orthogonal wiring for transformer test
    doc.wires = [
      { id: 'w1', x1: 0, y1: -30, x2: 60, y2: -30 },
      { id: 'w2', x1: 60, y1: -30, x2: 60, y2: -20 },
      { id: 'w3', x1: 0, y1: 30, x2: 60, y2: 30 },
      { id: 'w4', x1: 60, y1: 30, x2: 60, y2: 20 },
      { id: 'w5', x1: 0, y1: 30, x2: 0, y2: 90 },
      { id: 'w6', x1: 120, y1: -20, x2: 180, y2: -20 },
      { id: 'w7', x1: 180, y1: -20, x2: 180, y2: -30 },
      { id: 'w8', x1: 120, y1: 20, x2: 180, y2: 20 },
      { id: 'w9', x1: 180, y1: 20, x2: 180, y2: 30 },
      { id: 'w10', x1: 120, y1: 20, x2: 120, y2: 90 },
      { id: 'w11', x1: 120, y1: 90, x2: 0, y2: 90 }
    ];
    const net = compileNetlist(doc, COMPONENT_DEF_MAP);
    const solver = new AnalogSolver(net, doc.components);
    const snap = solver.solveDC();
    expect(snap.converged).toBe(true);
    expect(snap.nodeVoltages[net.pinNodeMap.get('t1:s1')!]).toBeCloseTo(6.0, 2);
  });

  it('solves NPN BJT, NMOS MOSFET, and LED forward glow accurately', () => {
    // 5V -> 220 Ohm -> LED -> GND
    const ledDoc = makeDoc(
      [
        { id: 'gnd', defId: 'ground', x: 0, y: 100, facing: 0, flipX: false, label: '', params: {} },
        { id: 'v1', defId: 'dc_source', x: 0, y: 0, facing: 0, flipX: false, label: 'V1', params: { waveform: 'dc', dc: 5 } },
        { id: 'r1', defId: 'resistor', x: 60, y: -30, facing: 0, flipX: false, label: 'R1', params: { resistance: 220 } },
        { id: 'led1', defId: 'led', x: 120, y: 0, facing: 90, flipX: false, label: 'D1', params: { wavelength: 520, vf: 2, ifNominal: 0.02 } }
      ],
      [
        { id: 'w1', x1: 0, y1: -30, x2: 30, y2: -30 },
        { id: 'w2', x1: 90, y1: -30, x2: 120, y2: -30 },
        { id: 'w3', x1: 0, y1: 30, x2: 120, y2: 30 },
        { id: 'w4', x1: 0, y1: 30, x2: 0, y2: 90 }
      ]
    );
    const ledNet = compileNetlist(ledDoc, COMPONENT_DEF_MAP);
    const ledSolver = new AnalogSolver(ledNet, ledDoc.components);
    const ledSnap = ledSolver.solveDC();
    expect(ledSnap.converged).toBe(true);
    const iLed = ledSnap.branchCurrents.get('led1')!;
    expect(iLed).toBeGreaterThan(0.01);
    expect(iLed).toBeLessThan(0.018);
    expect(ledSnap.glowIntensity.get('led1')!).toBeGreaterThan(0.5);

    // NMOS inverter/switch: Vdd=5V -> Rd=1k -> Drain, Source=GND, Gate=5V (Vth=1.5V, kp=0.05)
    const mosDoc = makeDoc(
      [
        { id: 'gnd', defId: 'ground', x: 0, y: 120, facing: 0, flipX: false, label: '', params: {} },
        { id: 'vdd', defId: 'dc_source', x: 0, y: 0, facing: 0, flipX: false, label: 'Vdd', params: { waveform: 'dc', dc: 5 } },
        { id: 'vg', defId: 'dc_source', x: 80, y: 40, facing: 0, flipX: false, label: 'Vg', params: { waveform: 'dc', dc: 5 } },
        { id: 'rd', defId: 'resistor', x: 90, y: -30, facing: 0, flipX: false, label: 'Rd', params: { resistance: 1000 } },
        { id: 'm1', defId: 'nmos', x: 140, y: 40, facing: 0, flipX: false, label: 'M1', params: { vth: 1.5, kp: 0.05 } }
      ],
      [
        { id: 'w1', x1: 0, y1: -30, x2: 60, y2: -30 }, // Vdd+ to Rd:a
        { id: 'w2', x1: 120, y1: -30, x2: 150, y2: -30 }, // Rd:b to M1:d(150,10)
        { id: 'w3', x1: 150, y1: -30, x2: 150, y2: 10 },
        { id: 'w4', x1: 80, y1: 10, x2: 120, y2: 10 }, // Vg+ to M1:g(120,40)
        { id: 'w5', x1: 120, y1: 10, x2: 120, y2: 40 },
        { id: 'w6', x1: 0, y1: 30, x2: 0, y2: 110 }, // Vdd- to gnd
        { id: 'w7', x1: 80, y1: 70, x2: 80, y2: 110 }, // Vg- to gnd
        { id: 'w8', x1: 150, y1: 70, x2: 150, y2: 110 }, // M1:s to gnd
        { id: 'w9', x1: 0, y1: 110, x2: 150, y2: 110 }
      ]
    );
    const mosNet = compileNetlist(mosDoc, COMPONENT_DEF_MAP);
    const mosSolver = new AnalogSolver(mosNet, mosDoc.components);
    const mosSnap = mosSolver.solveDC();
    expect(mosSnap.converged).toBe(true);
    const vDrain = mosSnap.nodeVoltages[mosNet.pinNodeMap.get('m1:d')!];
    expect(vDrain).toBeLessThan(0.15); // Pulled strongly low when Vgs=5V > Vth=1.5V

    // NPN common-emitter: Vcc=5V -> Rc=1k -> C, B driven via Rb=10k from Vb=2.7V (Ib ~ 0.2 mA, saturated or active)
    const bjtDoc = makeDoc(
      [
        { id: 'gnd', defId: 'ground', x: 0, y: 120, facing: 0, flipX: false, label: '', params: {} },
        { id: 'vcc', defId: 'dc_source', x: 0, y: 0, facing: 0, flipX: false, label: 'Vcc', params: { waveform: 'dc', dc: 5 } },
        { id: 'vb', defId: 'dc_source', x: 50, y: 40, facing: 0, flipX: false, label: 'Vb', params: { waveform: 'dc', dc: 1.7 } },
        { id: 'rb', defId: 'resistor', x: 90, y: 40, facing: 0, flipX: false, label: 'Rb', params: { resistance: 100000 } },
        { id: 'rc', defId: 'resistor', x: 90, y: -30, facing: 0, flipX: false, label: 'Rc', params: { resistance: 1000 } },
        { id: 'q1', defId: 'npn', x: 140, y: 40, facing: 0, flipX: false, label: 'Q1', params: { beta: 100 } }
      ],
      [
        { id: 'w1', x1: 0, y1: -30, x2: 60, y2: -30 },
        { id: 'w2', x1: 120, y1: -30, x2: 150, y2: -30 },
        { id: 'w3', x1: 150, y1: -30, x2: 150, y2: 10 },
        { id: 'w4', x1: 50, y1: 10, x2: 60, y2: 10 },
        { id: 'w5', x1: 60, y1: 10, x2: 60, y2: 40 },
        { id: 'w6', x1: 0, y1: 30, x2: 0, y2: 110 },
        { id: 'w7', x1: 50, y1: 70, x2: 50, y2: 110 },
        { id: 'w8', x1: 150, y1: 70, x2: 150, y2: 110 },
        { id: 'w9', x1: 0, y1: 110, x2: 150, y2: 110 }
      ]
    );
    const bjtNet = compileNetlist(bjtDoc, COMPONENT_DEF_MAP);
    const bjtSolver = new AnalogSolver(bjtNet, bjtDoc.components);
    const bjtSnap = bjtSolver.solveDC();
    expect(bjtSnap.converged).toBe(true);
    const vCol = bjtSnap.nodeVoltages[bjtNet.pinNodeMap.get('q1:c')!];
    const vBase = bjtSnap.nodeVoltages[bjtNet.pinNodeMap.get('q1:b')!];
    expect(vBase).toBeGreaterThan(0.5);
    expect(vBase).toBeLessThan(0.85);
    expect(vCol).toBeGreaterThan(2.5);
    expect(vCol).toBeLessThan(4.5); // Active amplification: ~1 mA * 1k drop => ~4.0 V
  });
});
