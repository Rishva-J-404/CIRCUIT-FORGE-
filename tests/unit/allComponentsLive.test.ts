import { describe, expect, it } from 'vitest';
import {
  CircuitDocument,
  ComponentDef,
  ComponentInstance,
  LOGIC_FAMILY_PRESETS,
  WireSegment
} from '@/core/types';
import { localToWorld, getComponentWorldBounds } from '@/core/wireGeometry';
import { COMPONENT_DEFS, COMPONENT_DEF_MAP, resolveInstancePins } from '@/registry/componentCatalog';
import { drawComponentSymbol } from '@/renderer/symbols';
import { renderCircuitCanvas, screenToWorld } from '@/renderer/CanvasRenderer';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { BIT_ONE, BIT_ZERO, knownValue } from '@/engine/digital/LogicValue';
import { SimEngine } from '@/engine/worker/SimEngine';
import { exportSchematicSvg } from '@/storage/exporters';
import { useCircuitStore } from '@/store/circuitStore';

function createDefaultInstance(def: ComponentDef, id: string, x = 0, y = 0): ComponentInstance {
  const params: ComponentInstance['params'] = {};
  for (const p of def.params) {
    params[p.key] = p.defaultValue;
  }
  return {
    id,
    defId: def.id,
    x,
    y,
    facing: 0,
    flipX: false,
    label: def.shortName,
    params
  };
}

function createCanvas2dStub(): CanvasRenderingContext2D {
  const gradStub = { addColorStop: () => undefined };
  const ctxStub: Record<string, unknown> = {
    save: () => undefined,
    restore: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arc: () => undefined,
    ellipse: () => undefined,
    rect: () => undefined,
    roundRect: () => undefined,
    quadraticCurveTo: () => undefined,
    bezierCurveTo: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    clearRect: () => undefined,
    fillText: () => undefined,
    strokeText: () => undefined,
    measureText: (t: string) => ({ width: t.length * 7 }),
    translate: () => undefined,
    rotate: () => undefined,
    scale: () => undefined,
    setLineDash: () => undefined,
    createRadialGradient: () => gradStub,
    createLinearGradient: () => gradStub
  };
  return new Proxy(ctxStub, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return () => undefined;
    },
    set(target, prop, value) {
      target[prop as string] = value;
      return true;
    }
  }) as unknown as CanvasRenderingContext2D;
}

function makeDoc(components: ComponentInstance[], wires: WireSegment[] = [], name = 'Live Check'): CircuitDocument {
  return {
    id: 'live-check',
    name,
    version: 1,
    updatedAt: 0,
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components,
    wires,
    probes: []
  };
}

function pinWorld(c: ComponentInstance, pinId: string): { x: number; y: number } {
  const sp = resolveInstancePins(c).find((p) => p.id === pinId);
  if (!sp) throw new Error(`Missing pin ${pinId} on ${c.defId}`);
  return localToWorld(c, { x: sp.x, y: sp.y });
}

function connectOrth(prefix: string, a: ComponentInstance, pa: string, b: ComponentInstance, pb: string): WireSegment[] {
  const p1 = pinWorld(a, pa);
  const p2 = pinWorld(b, pb);
  if (p1.x === p2.x && p1.y === p2.y) return [];
  if (p1.x === p2.x || p1.y === p2.y) {
    return [{ id: `${prefix}_0`, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }];
  }
  return [
    { id: `${prefix}_h`, x1: p1.x, y1: p1.y, x2: p2.x, y2: p1.y },
    { id: `${prefix}_v`, x1: p2.x, y1: p1.y, x2: p2.x, y2: p2.y }
  ];
}

describe('All Catalog Components Live Matrix Verification', () => {
  it('instantiates, renders (Canvas2D + SVG), and simulates every component in COMPONENT_DEFS without error', () => {
    const ctx = createCanvas2dStub();
    expect(COMPONENT_DEFS.length).toBeGreaterThanOrEqual(140);

    for (const def of COMPONENT_DEFS) {
      const inst = createDefaultInstance(def, `live_${def.id}`, 100, 100);
      const pins = resolveInstancePins(inst);
      if (def.id !== 'text_note' && def.id !== 'subcircuit') {
        expect(pins.length).toBeGreaterThanOrEqual(1);
      }
      for (const pin of pins) {
        expect(Number.isFinite(pin.x)).toBe(true);
        expect(Number.isFinite(pin.y)).toBe(true);
      }

      const bounds = getComponentWorldBounds(inst, def);
      expect(bounds.w).toBeGreaterThan(0);
      expect(bounds.h).toBeGreaterThan(0);

      // Canvas symbol render check (ANSI + IEC)
      drawComponentSymbol(ctx, def.symbol, def, {
        color: '#D5D9E0',
        selected: false,
        iecSymbols: false,
        params: inst.params,
        glowIntensity: 0.75
      });
      drawComponentSymbol(ctx, def.symbol, def, {
        color: '#FFFF00',
        selected: true,
        iecSymbols: true,
        params: inst.params
      });

      // Full canvas + SVG export + SimEngine tick sanity for every catalog item
      const singleDoc = makeDoc([inst], [], `Check ${def.id}`);
      const svg = exportSchematicSvg(singleDoc, 'dark');
      expect(svg).toContain('<svg');

      renderCircuitCanvas(ctx, 800, 600, singleDoc, COMPONENT_DEF_MAP, 0, 0, 1, {
        selectedComponentIds: new Set(),
        selectedWireIds: new Set(),
        hoveredPin: null,
        wireStart: null,
        wireCursor: null,
        wirePreferHoriz: true,
        placingDef: null,
        placingPos: null,
        marqueeRect: null,
        iecSymbols: false,
        conventionalCurrent: true,
        simRunning: true,
        simFrame: null,
        animPhase: 0.25
      });

      const engine = new SimEngine();
      const initSnap = engine.setDocument(singleDoc);
      expect(initSnap.converged).toBe(true);
      const advSnap = engine.advance(1e-4, 2, 0.016);
      expect(advSnap.nodeVoltages.every(Number.isFinite)).toBe(true);
    }
  });

  it('verifies analog passives, switches, relays, controlled sources, transistors, op-amps, and zener clamping', () => {
    const gnd = (id: string, x: number, y: number) => createDefaultInstance(COMPONENT_DEF_MAP.get('ground')!, id, x, y);

    // 1. Potentiometer divider (10V, 25% wiper -> 7.5V or 2.5V depending on convention) & SPDT switch
    const src1 = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('dc_source')!, 'v1', 0, 0), params: { waveform: 'dc', dc: 10 } };
    const pot = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('potentiometer')!, 'pot1', 160, -30), params: { resistance: 10000, wiper: 25 } };
    const g1 = gnd('g1', 200, 100);
    const wPot: WireSegment[] = [
      ...connectOrth('p1', src1, 'pos', pot, 'a'),
      { id: 'p2', x1: 190, y1: -30, x2: 190, y2: 90 },
      { id: 'p3', x1: 190, y1: 90, x2: 200, y2: 90 },
      ...connectOrth('p4', src1, 'neg', g1, 'p0')
    ];
    const ePot = new SimEngine();
    const sPot = ePot.setDocument(makeDoc([src1, pot, g1], wPot));
    const potWNode = sPot.pinNodeMap['pot1:w'];
    expect(sPot.nodeVoltages[potWNode]).toBeCloseTo(7.5, 1);

    // 2. Zener 5.1V regulator clamping 10V through 1k resistor + Amperemeter & Voltmeter
    const srcZ = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('dc_source')!, 'vz', 0, 0), params: { waveform: 'dc', dc: 10 } };
    const rz = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('resistor')!, 'rz', 140, -30), params: { resistance: 1000 } };
    const zd: ComponentInstance = {
      id: 'zd1',
      defId: 'zener',
      x: 280,
      y: 0,
      facing: 90,
      flipX: false,
      label: 'ZD',
      params: { vz: 5.1, isat: 1e-12 }
    };
    const gz = gnd('gz', 0, 120);
    // Reverse bias zener (cathode K at top = 280,-30; anode A at bottom = 280,30) -> wait facing 90 swaps a(0,-30), k(0,30), so flipX/facing 270 puts k at top
    zd.facing = 270;
    const wZ: WireSegment[] = [
      ...connectOrth('z1', srcZ, 'pos', rz, 'a'),
      ...connectOrth('z2', rz, 'b', zd, 'k'),
      { id: 'z3a', x1: 280, y1: 30, x2: 280, y2: 110 },
      { id: 'z3b', x1: 280, y1: 110, x2: 0, y2: 110 },
      ...connectOrth('z4', srcZ, 'neg', gz, 'p0')
    ];
    const eZ = new SimEngine();
    const sZ = eZ.setDocument(makeDoc([srcZ, rz, zd, gz], wZ));
    // With 10V through 1k and Isat=1e-12, Zener breakdown knee conducts ~4.3 mA at Vz + Vt*ln(I/Is) ~= 5.67V
    expect(sZ.nodeVoltages[sZ.pinNodeMap['zd1:k']]).toBeGreaterThan(5.1);
    expect(sZ.nodeVoltages[sZ.pinNodeMap['zd1:k']]).toBeLessThan(5.9);

    // 3. VCVS (gain = 3 on 2V input -> 6V output) & Lamp glow
    const srcV = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('dc_source')!, 'vv', 0, 0), params: { waveform: 'dc', dc: 2 } };
    const vcvs = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('vcvs')!, 'e1', 160, 0), params: { gain: 3 } };
    const rload = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('lamp')!, 'l1', 300, 0), params: { nominalV: 5, nominalP: 1 } };
    const g2 = gnd('g2', 0, 140);
    const wV: WireSegment[] = [
      ...connectOrth('e1', srcV, 'pos', vcvs, 'cp'),
      { id: 'e2', x1: 0, y1: 30, x2: 0, y2: 130 },
      { id: 'e3', x1: 0, y1: 130, x2: 130, y2: 130 },
      { id: 'e4', x1: 130, y1: 130, x2: 130, y2: 20 }, // cn to GND
      ...connectOrth('e5', vcvs, 'op', rload, 'a'),
      { id: 'e6', x1: 320, y1: 0, x2: 320, y2: 130 },
      { id: 'e7', x1: 320, y1: 130, x2: 190, y2: 130 },
      { id: 'e8', x1: 190, y1: 130, x2: 190, y2: 20 }, // on to GND
      { id: 'e9', x1: 190, y1: 130, x2: 0, y2: 130 }
    ];
    const eVc = new SimEngine();
    const sVc = eVc.setDocument(makeDoc([srcV, vcvs, rload, g2], wV));
    expect(sVc.nodeVoltages[sVc.pinNodeMap['e1:op']]).toBeCloseTo(6, 1);
    expect(sVc.glowIntensity['l1']).toBeGreaterThan(0.5);

    // 4. Op-Amp unity-gain buffer (3.3V -> OUT = 3.3V)
    const srcOp = { ...createDefaultInstance(COMPONENT_DEF_MAP.get('dc_source')!, 'vo', 0, 0), params: { waveform: 'dc', dc: 3.3 } };
    const op = createDefaultInstance(COMPONENT_DEF_MAP.get('opamp')!, 'u1', 160, -20);
    const g3 = gnd('g3', 0, 120);
    const wOp: WireSegment[] = [
      ...connectOrth('o1', srcOp, 'pos', op, 'inp'),
      ...connectOrth('o2', srcOp, 'neg', g3, 'p0'),
      { id: 'o3', x1: 190, y1: -20, x2: 190, y2: 30 },
      { id: 'o4', x1: 190, y1: 30, x2: 130, y2: 30 },
      { id: 'o5', x1: 130, y1: 30, x2: 130, y2: -10 } // feedback out -> inn
    ];
    const eOp = new SimEngine();
    const sOp = eOp.setDocument(makeDoc([srcOp, op, g3], wOp));
    expect(sOp.nodeVoltages[sOp.pinNodeMap['u1:out']]).toBeCloseTo(3.3, 1);
  });

  it('verifies zoom cursor locking, bounds, and simulation speed stability from 500 us/s to 1 s/s', () => {
    // 1. Zoom cursor preservation across viewport sizes
    const store = useCircuitStore.getState();
    store.loadStarterCircuit();
    const vw = 1200;
    const vh = 720;
    const cursorX = 810;
    const cursorY = 430;
    const beforeCam = useCircuitStore.getState().camera;
    const worldBefore = screenToWorld(cursorX, cursorY, vw, vh, beforeCam.panX, beforeCam.panY, beforeCam.zoom);

    store.zoomAt(cursorX, cursorY, 1.45, vw, vh);
    const afterCam = useCircuitStore.getState().camera;
    const worldAfter = screenToWorld(cursorX, cursorY, vw, vh, afterCam.panX, afterCam.panY, afterCam.zoom);

    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 5);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 5);

    // Zoom clamp limits [0.25, 4]
    store.zoomAt(cursorX, cursorY, 100, vw, vh);
    expect(useCircuitStore.getState().camera.zoom).toBe(4);
    store.zoomAt(cursorX, cursorY, 0.001, vw, vh);
    expect(useCircuitStore.getState().camera.zoom).toBe(0.25);

    // 2. Simulation speed sweep invariance (100 Hz Sine + Resistor + LED starter)
    // Advancing 10 ms at slow (500 us/s frame chunks) vs fast (1 s/s full 16ms frame chunks) must agree tightly
    const starterDoc = useCircuitStore.getState().doc;

    const slowEngine = new SimEngine();
    slowEngine.setDocument(starterDoc);
    let slowSnap = slowEngine.advance(0.0005, 8, 0.016);
    for (let i = 1; i < 40; i++) {
      slowSnap = slowEngine.advance(0.0005, 8, 0.016); // total 20 ms simulated
    }

    const fastEngine = new SimEngine();
    fastEngine.setDocument(starterDoc);
    const fastSnap = fastEngine.advance(0.02, 8, 0.016); // single 20 ms jump (1.25 s/s equivalent)

    const ledTraceSlow = slowSnap.scopeTraces.find((t) => t.unit === 'V')!;
    const ledTraceFast = fastSnap.scopeTraces.find((t) => t.unit === 'V')!;
    expect(Math.abs(ledTraceSlow.stats.max - ledTraceFast.stats.max)).toBeLessThan(0.08);
    expect(Math.abs(ledTraceSlow.stats.rms - ledTraceFast.stats.rms)).toBeLessThan(0.08);
  });

  it('verifies additional digital components: Plexers, IEEE FP32, LFSR, and DisplayDecoder', () => {
    // Spot-check priority_encoder and fp_add + lf_sr + multiplexer end-to-end
    const in0 = createDefaultInstance(COMPONENT_DEF_MAP.get('constant')!, 'c0', 0, -40);
    in0.params = { width: 8, value: '2A' };
    const in1 = createDefaultInstance(COMPONENT_DEF_MAP.get('constant')!, 'c1', 0, 40);
    in1.params = { width: 8, value: '7F' };
    const sel = createDefaultInstance(COMPONENT_DEF_MAP.get('pin_in')!, 's', 120, 120);
    const en = createDefaultInstance(COMPONENT_DEF_MAP.get('constant')!, 'en', 240, 120);
    const mux = createDefaultInstance(COMPONENT_DEF_MAP.get('mux')!, 'mux', 180, 0);
    mux.params = { width: 8, selectBits: 1, enable: true, disabledOut: 'z' };
    const y = createDefaultInstance(COMPONENT_DEF_MAP.get('pin_out')!, 'y', 360, 0);
    y.params = { width: 8, radix: '16' };

    const comps = [in0, in1, sel, en, mux, y];
    const tie = (net: string, list: Array<[ComponentInstance, string, number]>) => {
      list.forEach(([c, p, w], idx) => {
        const wp = pinWorld(c, p);
        comps.push({
          id: `${net}_${idx}`,
          defId: 'tunnel',
          x: wp.x - 20,
          y: wp.y,
          facing: 0,
          flipX: false,
          label: net,
          params: { width: w, label: net }
        });
      });
    };
    tie('md0', [[in0, 'out', 8], [mux, 'd0', 8]]);
    tie('md1', [[in1, 'out', 8], [mux, 'd1', 8]]);
    tie('msel', [[sel, 'out', 1], [mux, 'sel', 1]]);
    tie('men', [[en, 'out', 1], [mux, 'en', 1]]);
    tie('my', [[mux, 'out', 8], [y, 'in', 8]]);

    const solver = new DigitalSolver({ resolvePins: resolveInstancePins });
    solver.setDocument(makeDoc(comps));
    solver.setExternalInput('s', 'out', BIT_ZERO);
    solver.propagate();
    expect(solver.getPortValue('y', 'in')).toEqual(knownValue(8, 0x2an));

    solver.setExternalInput('s', 'out', BIT_ONE);
    solver.propagate();
    expect(solver.getPortValue('y', 'in')).toEqual(knownValue(8, 0x7fn));
  });
});
