import {
  CircuitDocument,
  ComponentInstance,
  LOGIC_FAMILY_PRESETS,
  WireSegment
} from '@/core/types';
import { localToWorld } from '@/core/wireGeometry';
import { resolveInstancePins } from './componentCatalog';

export interface DemoTemplateMeta {
  id: string;
  name: string;
  description: string;
  build: () => CircuitDocument;
}

function pinXY(c: ComponentInstance, pinId: string): { x: number; y: number } {
  const sp = resolveInstancePins(c).find((p) => p.id === pinId);
  if (!sp) throw new Error(`Invalid pinId "${pinId}" on component ${c.defId}`);
  return localToWorld(c, { x: sp.x, y: sp.y });
}

function connectOrth(
  prefix: string,
  c1: ComponentInstance,
  p1: string,
  c2: ComponentInstance,
  p2: string,
  viaX?: number
): WireSegment[] {
  const a = pinXY(c1, p1);
  const b = pinXY(c2, p2);
  if (a.x === b.x && a.y === b.y) return [];
  if (viaX === undefined && (a.x === b.x || a.y === b.y)) {
    return [{ id: `${prefix}_0`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }];
  }
  const midX = viaX ?? Math.round((a.x + b.x) / 20) * 10;
  return [
    { id: `${prefix}_1`, x1: a.x, y1: a.y, x2: midX, y2: a.y },
    { id: `${prefix}_2`, x1: midX, y1: a.y, x2: midX, y2: b.y },
    { id: `${prefix}_3`, x1: midX, y1: b.y, x2: b.x, y2: b.y }
  ];
}

function connectVertStub(
  prefix: string,
  c1: ComponentInstance,
  p1: string,
  c2: ComponentInstance,
  p2: string,
  stubY: number
): WireSegment[] {
  const a = pinXY(c1, p1);
  const b = pinXY(c2, p2);
  const yLane = a.y + stubY;
  return [
    { id: `${prefix}_1`, x1: a.x, y1: a.y, x2: a.x, y2: yLane },
    { id: `${prefix}_2`, x1: a.x, y1: yLane, x2: b.x, y2: yLane },
    { id: `${prefix}_3`, x1: b.x, y1: yLane, x2: b.x, y2: b.y }
  ];
}

export function buildRcSchmittCounterDemo(): CircuitDocument {
  const vsrc: ComponentInstance = {
    id: 'ms_vsrc',
    defId: 'dc_source',
    x: -240,
    y: 40,
    facing: 0,
    flipX: false,
    label: 'Vin',
    params: { waveform: 'square', amplitude: 2.5, dc: 2.5, frequency: 250, duty: 50 }
  };
  const gnd1: ComponentInstance = {
    id: 'ms_g1',
    defId: 'ground',
    x: -240,
    y: 110,
    facing: 0,
    flipX: false,
    label: '',
    params: {}
  };
  const res: ComponentInstance = {
    id: 'ms_r1',
    defId: 'resistor',
    x: -150,
    y: -20,
    facing: 0,
    flipX: false,
    label: 'R1',
    params: { resistance: 1000 }
  };
  const cap: ComponentInstance = {
    id: 'ms_c1',
    defId: 'capacitor',
    x: -90,
    y: 40,
    facing: 90,
    flipX: false,
    label: 'C1',
    params: { capacitance: 1e-6 }
  };
  const gnd2: ComponentInstance = {
    id: 'ms_g2',
    defId: 'ground',
    x: -90,
    y: 110,
    facing: 0,
    flipX: false,
    label: '',
    params: {}
  };
  const schmitt: ComponentInstance = {
    id: 'ms_7414',
    defId: 'ttl_7414',
    x: 40,
    y: -80,
    facing: 0,
    flipX: false,
    label: '7414',
    params: { VccGndPorts: false }
  };
  const cnt: ComponentInstance = {
    id: 'ms_cnt',
    defId: 'counter',
    x: 200,
    y: -40,
    facing: 0,
    flipX: false,
    label: 'CNT',
    params: { width: 4, max: '9', ongoal: 'wrap', trigger: 'rising' }
  };
  const dec: ComponentInstance = {
    id: 'ms_dec',
    defId: 'bcd_to_7seg',
    x: 330,
    y: -40,
    facing: 0,
    flipX: false,
    label: 'B2S',
    params: {}
  };
  const segPinsY = { x: 430, y: -40 };
  const s7: ComponentInstance = {
    id: 'ms_seg',
    defId: 'seven_seg',
    x: segPinsY.x,
    y: segPinsY.y,
    facing: 0,
    flipX: false,
    label: 'DISP',
    params: { wavelength: 520, active: true, inputmode: 'separate' }
  };

  const wRc = { id: 'w_rc_in', x1: -120, y1: -20, x2: -90, y2: -20 };
  const capTop = pinXY(cap, 'a');
  const wires: WireSegment[] = [
    ...connectOrth('w_vr', vsrc, 'pos', res, 'a', -240),
    ...connectOrth('w_vg', vsrc, 'neg', gnd1, 'p0'),
    wRc,
    { id: 'w_rc_cap', x1: -90, y1: -20, x2: capTop.x, y2: capTop.y },
    ...connectOrth('w_cg', cap, 'b', gnd2, 'p0'),
    ...connectVertStub('w_sch_in', schmitt, 'p1', res, 'b', 40),
    {
      id: 'w_sch_out1',
      x1: pinXY(schmitt, 'p2').x,
      y1: pinXY(schmitt, 'p2').y,
      x2: pinXY(schmitt, 'p2').x,
      y2: -20
    },
    ...connectOrth(
      'w_sch_clk',
      { ...schmitt, x: pinXY(schmitt, 'p2').x, y: -20, facing: 0, flipX: false, params: {} },
      'p2',
      cnt,
      'clk',
      140
    ),
    ...connectOrth('w_cb', cnt, 'out', dec, 'bcd', 260),
    ...(['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const).flatMap((seg, idx) =>
      connectOrth(`w_s_${seg}`, dec, seg, s7, seg, 370 + idx * 10)
    )
  ];

  // Clean manual bridge segment for schmitt p2 (-30,-50) -> (140, 0) -> (cnt.clk = 190, 0)
  const cleanWires: WireSegment[] = [
    ...connectOrth('mv1', vsrc, 'pos', res, 'a', -240),
    ...connectOrth('mv2', vsrc, 'neg', gnd1, 'p0'),
    ...connectOrth('mv3', res, 'b', cap, 'a', -90),
    ...connectOrth('mv4', cap, 'b', gnd2, 'p0'),
    { id: 'mv5', x1: -90, y1: -20, x2: -20, y2: -20 },
    { id: 'mv6', x1: -20, y1: -20, x2: -20, y2: pinXY(schmitt, 'p1').y },
    { id: 'mv7', x1: pinXY(schmitt, 'p2').x, y1: pinXY(schmitt, 'p2').y, x2: pinXY(schmitt, 'p2').x, y2: 0 },
    { id: 'mv8', x1: pinXY(schmitt, 'p2').x, y1: 0, x2: pinXY(cnt, 'clk').x, y2: 0 },
    { id: 'mv9', x1: pinXY(cnt, 'clk').x, y1: 0, x2: pinXY(cnt, 'clk').x, y2: pinXY(cnt, 'clk').y },
    ...connectOrth('mv10', cnt, 'out', dec, 'bcd', 260),
    ...(['a', 'b', 'c', 'd'] as const).flatMap((seg, idx) => [
      { id: `msb1_${seg}`, x1: pinXY(dec, seg).x, y1: pinXY(dec, seg).y, x2: 370 + idx * 10, y2: pinXY(dec, seg).y },
      { id: `msb2_${seg}`, x1: 370 + idx * 10, y1: pinXY(dec, seg).y, x2: 370 + idx * 10, y2: -90 - idx * 10 },
      { id: `msb3_${seg}`, x1: 370 + idx * 10, y1: -90 - idx * 10, x2: pinXY(s7, seg).x, y2: -90 - idx * 10 },
      { id: `msb4_${seg}`, x1: pinXY(s7, seg).x, y1: -90 - idx * 10, x2: pinXY(s7, seg).x, y2: pinXY(s7, seg).y }
    ]),
    ...(['e', 'f', 'g'] as const).flatMap((seg, idx) => [
      { id: `msc1_${seg}`, x1: pinXY(dec, seg).x, y1: pinXY(dec, seg).y, x2: 380 + idx * 10, y2: pinXY(dec, seg).y },
      { id: `msc2_${seg}`, x1: 380 + idx * 10, y1: pinXY(dec, seg).y, x2: 380 + idx * 10, y2: 20 + idx * 10 },
      { id: `msc3_${seg}`, x1: 380 + idx * 10, y1: 20 + idx * 10, x2: pinXY(s7, seg).x, y2: 20 + idx * 10 },
      { id: `msc4_${seg}`, x1: pinXY(s7, seg).x, y1: 20 + idx * 10, x2: pinXY(s7, seg).x, y2: pinXY(s7, seg).y }
    ])
  ];
  void wires;

  return {
    id: 'demo-rc-schmitt-counter',
    name: 'RC → Schmitt → Counter → 7-Seg',
    version: 1,
    updatedAt: Date.now(),
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components: [vsrc, gnd1, res, cap, gnd2, schmitt, cnt, dec, s7],
    wires: cleanWires,
    probes: [
      { id: 'pr_rc', targetType: 'node', targetId: 'mv5', kind: 'voltage', color: '#40EA40', label: 'V_RC (Analog)' },
      { id: 'pr_clk', targetType: 'node', targetId: 'mv8', kind: 'logic', color: '#8080FF', label: 'Schmitt Out' }
    ]
  };
}

export function buildNe555LedDemo(): CircuitDocument {
  const n555: ComponentInstance = {
    id: 'n555',
    defId: 'ne555',
    x: -120,
    y: 0,
    facing: 0,
    flipX: false,
    label: '555',
    params: { mode: 'astable', r1: 1000, c1: 1e-6 }
  };
  const rLim: ComponentInstance = {
    id: 'r_lim',
    defId: 'resistor',
    x: 0,
    y: 0,
    facing: 0,
    flipX: false,
    label: '220 Ω',
    params: { resistance: 220 }
  };
  const led: ComponentInstance = {
    id: 'led1',
    defId: 'led',
    x: 110,
    y: 0,
    facing: 0,
    flipX: false,
    label: 'LED1',
    params: { wavelength: 525, ifNominal: 0.015 }
  };
  const gnd: ComponentInstance = {
    id: 'g1',
    defId: 'ground',
    x: 190,
    y: 40,
    facing: 0,
    flipX: false,
    label: '',
    params: {}
  };

  const w1: WireSegment[] = connectOrth('w_5r', n555, 'out', rLim, 'a');
  const w2: WireSegment[] = connectOrth('w_rl', rLim, 'b', led, 'a');
  const w3: WireSegment[] = connectOrth('w_lg', led, 'k', gnd, 'p0', 190);

  return {
    id: 'demo-555-led',
    name: 'NE555 → Resistor → Analog LED',
    version: 1,
    updatedAt: Date.now(),
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components: [n555, rLim, led, gnd],
    wires: [...w1, ...w2, ...w3],
    probes: [
      { id: 'p555', targetType: 'node', targetId: w1[0].id, kind: 'voltage', color: '#40EA40', label: 'NE555 OUT' },
      { id: 'pled', targetType: 'component', targetId: 'led1', kind: 'current', color: '#FFD166', label: 'I_LED' }
    ]
  };
}

export function buildDacOpAmpDemo(): CircuitDocument {
  // 2-bit weighted resistor DAC (LSB 2k, MSB 1k) -> Op-Amp follower -> 1k load -> GND
  const b0: ComponentInstance = { id: 'b0', defId: 'pin_in', x: -200, y: -40, facing: 0, flipX: false, label: 'LSB', params: { width: 1, value: '1' } };
  const b1: ComponentInstance = { id: 'b1', defId: 'pin_in', x: -200, y: 40, facing: 0, flipX: false, label: 'MSB', params: { width: 1, value: '1' } };
  const r0: ComponentInstance = { id: 'r0', defId: 'resistor', x: -90, y: -40, facing: 0, flipX: false, label: '2k', params: { resistance: 2000 } };
  const r1: ComponentInstance = { id: 'r1', defId: 'resistor', x: -90, y: 40, facing: 0, flipX: false, label: '1k', params: { resistance: 1000 } };
  const rG: ComponentInstance = { id: 'rg', defId: 'resistor', x: -20, y: 80, facing: 90, flipX: false, label: '1k', params: { resistance: 1000 } };
  const g1: ComponentInstance = { id: 'g1', defId: 'ground', x: -20, y: 150, facing: 0, flipX: false, label: '', params: {} };
  const op: ComponentInstance = { id: 'op1', defId: 'opamp', x: 100, y: 20, facing: 0, flipX: false, label: 'BUF', params: { gain: 1e5, rail: 15 } };
  const rLoad: ComponentInstance = { id: 'rl', defId: 'resistor', x: 220, y: 80, facing: 90, flipX: false, label: 'LOAD', params: { resistance: 1000 } };
  const g2: ComponentInstance = { id: 'g2', defId: 'ground', x: 220, y: 150, facing: 0, flipX: false, label: '', params: {} };

  const wires: WireSegment[] = [
    ...connectOrth('d0', b0, 'out', r0, 'a'),
    ...connectOrth('d1', b1, 'out', r1, 'a'),
    ...connectOrth('d2', r0, 'b', rG, 'a', -20),
    ...connectOrth('d3', r1, 'b', rG, 'a', -20),
    ...connectOrth('d4', rG, 'b', g1, 'p0'),
    ...connectOrth('d5', rG, 'a', op, 'inp', 20),
    // Unity feedback op.out -> op.inn + rLoad
    { id: 'dfb1', x1: pinXY(op, 'out').x, y1: pinXY(op, 'out').y, x2: 160, y2: pinXY(op, 'out').y },
    { id: 'dfb2', x1: 160, y1: pinXY(op, 'out').y, x2: 160, y2: -30 },
    { id: 'dfb3', x1: 160, y1: -30, x2: 40, y2: -30 },
    { id: 'dfb4', x1: 40, y1: -30, x2: 40, y2: pinXY(op, 'inn').y },
    { id: 'dfb5', x1: 40, y1: pinXY(op, 'inn').y, x2: pinXY(op, 'inn').x, y2: pinXY(op, 'inn').y },
    ...connectOrth('dload', op, 'out', rLoad, 'a', 220),
    ...connectOrth('dg2', rLoad, 'b', g2, 'p0')
  ];

  return {
    id: 'demo-dac-opamp',
    name: '2-Bit DAC → Op-Amp → Scope',
    version: 1,
    updatedAt: Date.now(),
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components: [b0, b1, r0, r1, rG, g1, op, rLoad, g2],
    wires,
    probes: [
      { id: 'pdac', targetType: 'node', targetId: 'dload_1', kind: 'voltage', color: '#40EA40', label: 'DAC Vout' }
    ]
  };
}

export const DEMO_TEMPLATES: DemoTemplateMeta[] = [
  {
    id: 'rc-schmitt-counter',
    name: 'RC → Schmitt → Counter → 7-Seg',
    description: 'Mixed-signal chain: analog RC oscillator triggers 7414 Schmitt inverter, driving BCD Counter and glowing 7-Segment Display.',
    build: buildRcSchmittCounterDemo
  },
  {
    id: 'ne555-led',
    name: 'NE555 → Resistor → Analog LED',
    description: 'Digital NE555 astable drives an analog 220Ω current-limiting resistor and glowing Shockley LED.',
    build: buildNe555LedDemo
  },
  {
    id: 'dac-opamp',
    name: 'Weighted DAC → Op-Amp → Scope',
    description: 'Binary weighted resistor DAC feeds a unity-gain Op-Amp buffer and load resistor.',
    build: buildDacOpAmpDemo
  }
];
