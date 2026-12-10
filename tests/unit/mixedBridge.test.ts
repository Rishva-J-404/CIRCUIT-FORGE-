import { describe, expect, it } from 'vitest';
import { CircuitDocument, LOGIC_FAMILY_PRESETS } from '@/core/types';
import { COMPONENT_DEF_MAP, resolveInstancePins } from '@/registry/componentCatalog';
import {
  buildDacOpAmpDemo,
  buildNe555LedDemo,
  buildRcSchmittCounterDemo
} from '@/registry/demoCircuits';
import { MixedBridge } from '@/engine/bridge/MixedBridge';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { BIT_ONE, BIT_ZERO } from '@/engine/digital/LogicValue';
import { compileNetlist } from '@/engine/netlist/compileNetlist';
import { SimEngine } from '@/engine/worker/SimEngine';

describe('MixedBridge & Mixed-Signal Co-Simulation', () => {
  it('enforces Schmitt ADC Vil/Vih hysteresis on analog -> digital bridge nodes', () => {
    const doc: CircuitDocument = {
      id: 'hyst-test',
      name: 'Hysteresis Bridge',
      version: 1,
      updatedAt: 0,
      thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] }, // vil=1.5, vih=3.5
      components: [
        { id: 'r1', defId: 'resistor', x: -100, y: 0, facing: 0, flipX: false, label: 'R', params: { resistance: 1000 } },
        { id: 'inv', defId: 'gate_not', x: 0, y: 0, facing: 0, flipX: false, label: '', params: { width: 1 } }
      ],
      wires: [{ id: 'w1', x1: -70, y1: 0, x2: -20, y2: 0 }],
      probes: []
    };

    const netlist = compileNetlist(doc, COMPONENT_DEF_MAP);
    const bridge = new MixedBridge(doc, netlist, COMPONENT_DEF_MAP, resolveInstancePins);
    const dSolver = new DigitalSolver({ resolvePins: resolveInstancePins });
    dSolver.setDocument(doc);
    dSolver.propagate();

    const invInNode = netlist.pinNodeMap.get('inv:in')!;
    const v = new Float64Array(netlist.numNodes);

    // 1. Start at 0 V -> inv.in = 0, inv.out = 1
    v[invInNode] = 0;
    bridge.syncAnalogToDigital(v, dSolver);
    dSolver.propagate();
    expect(dSolver.getPortValue('inv', 'in')).toBe(BIT_ZERO);
    expect(dSolver.getPortValue('inv', 'out')).toBe(BIT_ONE);

    // 2. Climb into hysteresis band (2.8 V < Vih 3.5V) -> still holds BIT_ZERO
    v[invInNode] = 2.8;
    expect(bridge.syncAnalogToDigital(v, dSolver)).toBe(false);
    expect(dSolver.getPortValue('inv', 'in')).toBe(BIT_ZERO);

    // 3. Cross Vih (3.6 V >= 3.5 V) -> flips to BIT_ONE, inv.out = 0
    v[invInNode] = 3.6;
    expect(bridge.syncAnalogToDigital(v, dSolver)).toBe(true);
    dSolver.propagate();
    expect(dSolver.getPortValue('inv', 'in')).toBe(BIT_ONE);
    expect(dSolver.getPortValue('inv', 'out')).toBe(BIT_ZERO);

    // 4. Drop back to 2.0 V (> Vil 1.5 V) -> still holds BIT_ONE
    v[invInNode] = 2.0;
    expect(bridge.syncAnalogToDigital(v, dSolver)).toBe(false);
    expect(dSolver.getPortValue('inv', 'in')).toBe(BIT_ONE);

    // 5. Drop below Vil (1.4 V <= 1.5 V) -> flips back to BIT_ZERO
    v[invInNode] = 1.4;
    expect(bridge.syncAnalogToDigital(v, dSolver)).toBe(true);
    dSolver.propagate();
    expect(dSolver.getPortValue('inv', 'in')).toBe(BIT_ZERO);
  });

  it('simulates RC -> 7414 Schmitt Trigger -> Counter -> 7-Seg Display end-to-end', () => {
    const doc = buildRcSchmittCounterDemo();
    const engine = new SimEngine();
    let snap = engine.setDocument(doc);

    // Run 20 ms of mixed analog-digital co-simulation at 250 Hz square drive -> ~5 full cycles
    for (let i = 0; i < 40; i++) {
      snap = engine.advance(0.0005, 8);
    }

    const cntDisp = snap.digitalDisplays?.['ms_cnt'] as { value?: string } | undefined;
    const segDisp = snap.digitalDisplays?.['ms_seg'] as { mask?: number } | undefined;
    expect(Number.parseInt(cntDisp?.value ?? '0', 16)).toBeGreaterThanOrEqual(2);
    expect(segDisp?.mask).toBeGreaterThan(0);
    expect(snap.scopeTraces.length).toBe(2);
    expect(snap.scopeTraces[0].stats.range).toBeGreaterThan(0.5);
  });

  it('simulates NE555 astable DAC driving analog Resistor + glowing LED & current', () => {
    const doc = buildNe555LedDemo();
    const engine = new SimEngine();
    engine.setDocument(doc);

    let maxGlow = 0;
    let maxWireI = 0;
    for (let i = 0; i < 20; i++) {
      const snap = engine.advance(0.0005, 8);
      maxGlow = Math.max(maxGlow, snap.glowIntensity['led1'] ?? 0);
      for (const cur of Object.values(snap.wireCurrents)) {
        maxWireI = Math.max(maxWireI, Math.abs(cur));
      }
    }

    expect(maxGlow).toBeGreaterThan(0.2);
    expect(maxWireI).toBeGreaterThan(1e-3);
  });

  it('simulates 2-bit weighted DAC driving Op-Amp buffer proportional to digital code', () => {
    const doc = buildDacOpAmpDemo();
    const engine = new SimEngine();

    // Code 11 (MSB=1, LSB=1)
    let snap = engine.setDocument(doc);
    const v11 = snap.scopeTraces[0]?.points[0]?.v ?? 0;

    // Code 01 (MSB=0, LSB=1) -> noticeably lower analog voltage
    doc.components.find((c) => c.id === 'b1')!.params.value = '0';
    snap = engine.setDocument(doc);
    snap = engine.advance(0.001, 4);
    const v01 = snap.scopeTraces[0]?.points.at(-1)?.v ?? 0;

    expect(v11).toBeGreaterThan(2.0);
    expect(v01).toBeGreaterThan(0.4);
    expect(v11).toBeGreaterThan(v01 + 1.0);
  });
});
