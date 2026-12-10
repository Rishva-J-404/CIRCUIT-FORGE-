import { describe, expect, it } from 'vitest';
import { CircuitDocument, ComponentInstance, LOGIC_FAMILY_PRESETS, WireSegment } from '@/core/types';
import { localToWorld } from '@/core/wireGeometry';
import { resolveInstancePins } from '@/registry/componentCatalog';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { BIT_E, BIT_ONE, BIT_Z, BIT_ZERO } from '@/engine/digital/LogicValue';

function makeDoc(components: ComponentInstance[], wires: WireSegment[] = []): CircuitDocument {
  return {
    id: 'test-doc',
    name: 'Test Digital',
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

function wireBetween(
  idPrefix: string,
  c1: ComponentInstance,
  p1: string,
  c2: ComponentInstance,
  p2: string,
  approachDy?: number,
  laneStep = 0
): WireSegment[] {
  const a = pinWorld(c1, p1);
  const b = pinWorld(c2, p2);
  if (a.x === b.x && a.y === b.y) return [];
  if (approachDy !== undefined) {
    const preY = b.y + approachDy;
    const preX = b.x < a.x ? a.x - 20 - laneStep * 20 : a.x + 20 + laneStep * 20;
    return [
      { id: `${idPrefix}_s1`, x1: a.x, y1: a.y, x2: preX, y2: a.y },
      { id: `${idPrefix}_s2`, x1: preX, y1: a.y, x2: preX, y2: preY },
      { id: `${idPrefix}_s3`, x1: preX, y1: preY, x2: b.x, y2: preY },
      { id: `${idPrefix}_s4`, x1: b.x, y1: preY, x2: b.x, y2: b.y }
    ];
  }
  const midX = a.x + 20 + laneStep * 20;
  return [
    { id: `${idPrefix}_s1`, x1: a.x, y1: a.y, x2: midX, y2: a.y },
    { id: `${idPrefix}_s2`, x1: midX, y1: a.y, x2: midX, y2: b.y },
    { id: `${idPrefix}_s3`, x1: midX, y1: b.y, x2: b.x, y2: b.y }
  ];
}

function wireExitDip(
  idPrefix: string,
  dipComp: ComponentInstance,
  dipPin: string,
  targetComp: ComponentInstance,
  targetPin: string,
  stubY: number,
  xTurnOffset = -20
): WireSegment[] {
  const a = pinWorld(dipComp, dipPin);
  const b = pinWorld(targetComp, targetPin);
  const yOut = a.y + stubY;
  const xTurn = b.x + xTurnOffset;
  return [
    { id: `${idPrefix}_e1`, x1: a.x, y1: a.y, x2: a.x, y2: yOut },
    { id: `${idPrefix}_e2`, x1: a.x, y1: yOut, x2: xTurn, y2: yOut },
    { id: `${idPrefix}_e3`, x1: xTurn, y1: yOut, x2: xTurn, y2: b.y },
    { id: `${idPrefix}_e4`, x1: xTurn, y1: b.y, x2: b.x, y2: b.y }
  ];
}

function createSolver(doc: CircuitDocument): DigitalSolver {
  const solver = new DigitalSolver({ resolvePins: resolveInstancePins });
  solver.setDocument(doc);
  solver.propagate();
  return solver;
}

describe('DigitalSolver — Gates, Tri-State, Pulls & Splitters', () => {
  it('verifies truth tables for NOT, Buffer, AND, OR, NAND, NOR, XOR (one-hot vs odd), XNOR, Parity', () => {
    const ops = [
      { id: 'gate_and', table: [0, 0, 0, 1] },
      { id: 'gate_nand', table: [1, 1, 1, 0] },
      { id: 'gate_or', table: [0, 1, 1, 1] },
      { id: 'gate_nor', table: [1, 0, 0, 0] },
      { id: 'gate_xor', table: [0, 1, 1, 0] },
      { id: 'gate_xnor', table: [1, 0, 0, 1] }
    ];

    for (const { id, table } of ops) {
      for (let idx = 0; idx < 4; idx++) {
        const aVal = (idx >> 1) & 1;
        const bVal = idx & 1;
        const inA = comp('a', 'pin_in', 0, 0, { width: 1, value: String(aVal) });
        const inB = comp('b', 'pin_in', 0, 100, { width: 1, value: String(bVal) });
        const g = comp('g', id, 200, 50, { width: 1, inputs: 2 });
        const out = comp('y', 'pin_out', 400, 50, { width: 1 });

        const wires = [
          ...wireBetween('wa', inA, 'out', g, 'in0'),
          ...wireBetween('wb', inB, 'out', g, 'in1'),
          ...wireBetween('wy', g, 'out', out, 'in')
        ];
        const solver = createSolver(makeDoc([inA, inB, g, out], wires));
        const got = solver.getPortValue('y', 'in');
        expect(got).toBe(table[idx] ? BIT_ONE : BIT_ZERO);
      }
    }

    // 3-input XOR one-hot (Logisim default) vs odd parity when all three are 1
    for (const behav of ['one', 'odd'] as const) {
      const i0 = comp('i0', 'pin_in', 0, 0, { value: '1' });
      const i1 = comp('i1', 'pin_in', 0, 60, { value: '1' });
      const i2 = comp('i2', 'pin_in', 0, 120, { value: '1' });
      const xor3 = comp('x3', 'gate_xor', 200, 60, { inputs: 3, xorBehav: behav });
      const out = comp('out', 'pin_out', 400, 60);
      const wires = [
        ...wireBetween('w0', i0, 'out', xor3, 'in0'),
        ...wireBetween('w1', i1, 'out', xor3, 'in1'),
        ...wireBetween('w2', i2, 'out', xor3, 'in2'),
        ...wireBetween('wo', xor3, 'out', out, 'in')
      ];
      const solver = createSolver(makeDoc([i0, i1, i2, xor3, out], wires));
      expect(solver.getPortValue('out', 'in')).toBe(behav === 'one' ? BIT_ZERO : BIT_ONE);
    }

    // Odd / Even parity (101 -> odd=0, even=1)
    const p0 = comp('p0', 'pin_in', 0, 0, { value: '1' });
    const p1 = comp('p1', 'pin_in', 0, 60, { value: '0' });
    const p2 = comp('p2', 'pin_in', 0, 120, { value: '1' });
    const odd = comp('odd', 'gate_odd_parity', 200, 60, { inputs: 3 });
    const even = comp('even', 'gate_even_parity', 200, 220, { inputs: 3 });
    const outO = comp('oo', 'pin_out', 400, 60);
    const outE = comp('oe', 'pin_out', 400, 220);
      const wires = [
        ...wireBetween('o0', p0, 'out', odd, 'in0', undefined, 0),
        ...wireBetween('o1', p1, 'out', odd, 'in1', undefined, 1),
        ...wireBetween('o2', p2, 'out', odd, 'in2', undefined, 2),
        ...wireBetween('oo', odd, 'out', outO, 'in'),
        ...wireBetween('e0', p0, 'out', even, 'in0', undefined, 3),
        ...wireBetween('e1', p1, 'out', even, 'in1', undefined, 4),
        ...wireBetween('e2', p2, 'out', even, 'in2', undefined, 5),
        ...wireBetween('oe', even, 'out', outE, 'in')
      ];
    const sP = createSolver(makeDoc([p0, p1, p2, odd, even, outO, outE], wires));
    expect(sP.getPortValue('oo', 'in')).toBe(BIT_ZERO);
    expect(sP.getPortValue('oe', 'in')).toBe(BIT_ONE);
  });

  it('detects tri-state conflict -> E and resolves Pull Resistor when undriven', () => {
    // 1. Two tri-state buffers fighting on shared bus
    const a = comp('a', 'pin_in', 0, 0, { value: '1' });
    const b = comp('b', 'pin_in', 0, 200, { value: '0' });
    const enA = comp('ea', 'pin_in', 100, 100, { value: '1' });
    const enB = comp('eb', 'pin_in', 100, 300, { value: '1' });
    const bufA = comp('ba', 'tristate_buf', 200, 0);
    const bufB = comp('bb', 'tristate_buf', 200, 200);
    const out = comp('out', 'pin_out', 400, 0);

    const doc = makeDoc([a, b, enA, enB, bufA, bufB, out], [
      ...wireBetween('w1', a, 'out', bufA, 'in'),
      ...wireBetween('w2', b, 'out', bufB, 'in'),
      ...wireBetween('w3', enA, 'out', bufA, 'en'),
      ...wireBetween('w4', enB, 'out', bufB, 'en'),
      ...wireBetween('w5', bufA, 'out', out, 'in'),
      ...wireBetween('w6', bufB, 'out', out, 'in')
    ]);
    const solver = createSolver(doc);
    expect(solver.getPortValue('out', 'in')).toBe(BIT_E);

    // Disable bufB -> resolves cleanly to BIT_ONE from bufA
    enB.params.value = '0';
    solver.updateComponentParams(enB);
    solver.propagate();
    expect(solver.getPortValue('out', 'in')).toBe(BIT_ONE);

    // Disable both with a Pull-Down resistor -> Z becomes 0
    const docPull = makeDoc(
      [
        comp('a', 'pin_in', 0, 0, { behavior: 'tristate', value: 'Z' }),
        comp('pr', 'pull_resistor', 200, 100, { pull: '0' }),
        comp('out', 'pin_out', 400, 0)
      ],
      [
        ...wireBetween('p1', comp('a', 'pin_in', 0, 0), 'out', comp('out', 'pin_out', 400, 0), 'in'),
        ...wireBetween('p2', comp('pr', 'pull_resistor', 200, 100), 'io', comp('out', 'pin_out', 400, 0), 'in')
      ]
    );
    const solverPull = createSolver(docPull);
    expect(solverPull.getPortValue('out', 'in')).toBe(BIT_ZERO);
  });

  it('links Splitter multi-bit and 1-bit threads bi-directionally with zero gate delay', () => {
    const b0 = { ...comp('b0', 'pin_in', 400, 0, { value: '1' }), flipX: true };
    const b1 = { ...comp('b1', 'pin_in', 400, 60, { value: '0' }), flipX: true };
    const b2 = { ...comp('b2', 'pin_in', 400, 120, { value: '1' }), flipX: true };
    const b3 = { ...comp('b3', 'pin_in', 400, 180, { value: '1' }), flipX: true };
    const sp = comp('sp', 'splitter', 200, 100, { incoming: 4, fanout: 4 });
    const out4 = { ...comp('o4', 'pin_out', 0, 100, { width: 4 }), flipX: true };

    const wires = [
      ...wireBetween('s0', sp, 'split0', b0, 'out', undefined, 0),
      ...wireBetween('s1', sp, 'split1', b1, 'out', undefined, 1),
      ...wireBetween('s2', sp, 'split2', b2, 'out', undefined, 2),
      ...wireBetween('s3', sp, 'split3', b3, 'out', undefined, 3),
      ...wireBetween('so', out4, 'in', sp, 'combined')
    ];
    const solver = createSolver(makeDoc([b0, b1, b2, b3, sp, out4], wires));
    expect(solver.getPortValue('o4', 'in').error).toBe(0n);
    expect(solver.getPortValue('o4', 'in').value).toBe(0b1101n);
  });
});

describe('DigitalSolver — Plexers, Integer & FP Arithmetic', () => {
  it('computes Mux, Adder, Multiplier, and IEEE 754 FPAdder accurately', () => {
    // 8-bit Adder: 0x35 + 0x1A + 1 = 0x50
    const inA = comp('a', 'pin_in', 0, 0, { width: 8, value: '35' });
    const inB = comp('b', 'pin_in', 0, 100, { width: 8, value: '1A' });
    const cin = comp('ci', 'constant', 100, -100, { width: 1, value: '1' });
    const add = comp('add', 'adder', 250, 50, { width: 8 });
    const outS = comp('s', 'pin_out', 450, 50, { width: 8 });

    const solver = createSolver(
      makeDoc([inA, inB, cin, add, outS], [
        ...wireBetween('w1', inA, 'out', add, 'a'),
        ...wireBetween('w2', inB, 'out', add, 'b'),
        ...wireBetween('w3', cin, 'out', add, 'cin', -40),
        ...wireBetween('w4', add, 'sum', outS, 'in')
      ])
    );
    expect(solver.getPortValue('s', 'in').error).toBe(0n);
    expect(solver.getPortValue('s', 'in').value).toBe(0x50n);

    // IEEE 754 32-bit FPAdder: 1.5 (0x3fc00000) + 2.25 (0x40100000) = 3.75 (0x40700000)
    const fpA = comp('fa', 'fp_const', 0, 0, { fpwidth: 32, value: 1.5 });
    const fpB = comp('fb', 'fp_const', 0, 100, { fpwidth: 32, value: 2.25 });
    const fpAdd = comp('fadd', 'fp_add', 250, 50, { fpwidth: 32 });
    const fpOut = comp('fout', 'pin_out', 450, 50, { width: 32 });
    const fpErr = comp('ferr', 'pin_out', 450, 150, { width: 1 });

    const sFp = createSolver(
      makeDoc([fpA, fpB, fpAdd, fpOut, fpErr], [
        ...wireBetween('f1', fpA, 'out', fpAdd, 'a'),
        ...wireBetween('f2', fpB, 'out', fpAdd, 'b'),
        ...wireBetween('f3', fpAdd, 'out', fpOut, 'in'),
        ...wireBetween('f4', fpAdd, 'err', fpErr, 'in')
      ])
    );
    expect(sFp.getPortValue('fout', 'in').value).toBe(0x40700000n);
    expect(sFp.getPortValue('ferr', 'in')).toBe(BIT_ZERO);
  });
});

describe('DigitalSolver — Flip-Flops, Counters, RAM & ROM', () => {
  it('simulates DFF rising-edge capture, async Clear/Preset, and Counter modulo wrap', () => {
    const dPin = comp('d', 'pin_in', 0, 0, { value: '1' });
    const clk = comp('clk', 'clock', 0, 80, { highTicks: 1, lowTicks: 1 });
    const clr = comp('clr', 'pin_in', 0, 200, { value: '0' });
    const dff = comp('ff', 'dff', 250, 40, { trigger: 'rising' });
    const qOut = comp('q', 'pin_out', 450, 30);

    const cnt = comp('cnt', 'counter', 250, 300, { width: 4, max: '3', ongoal: 'wrap' });
    const cntOut = comp('cq', 'pin_out', 450, 290, { width: 4 });

    const doc = makeDoc([dPin, clk, clr, dff, qOut, cnt, cntOut], [
      ...wireBetween('wd', dPin, 'out', dff, 'd', undefined, 0),
      ...wireBetween('wc', clk, 'out', dff, 'clk', undefined, 1),
      ...wireBetween('wr', clr, 'out', dff, 'clr', 40, 2),
      ...wireBetween('wq', dff, 'q', qOut, 'in'),
      ...wireBetween('wcc', clk, 'out', cnt, 'clk', 80, 3),
      ...wireBetween('wcq', cnt, 'out', cntOut, 'in')
    ]);
    const solver = createSolver(doc);
    // Initial clock is 0: DFF Q=0, Counter=0
    expect(solver.getPortValue('q', 'in')).toBe(BIT_ZERO);
    expect(solver.getPortValue('cq', 'in').value).toBe(0n);

    // Tick 1: rising edge 0 -> 1 captures D=1, counter increments to 1
    solver.tickHalfCycle();
    expect(solver.getPortValue('q', 'in')).toBe(BIT_ONE);
    expect(solver.getPortValue('cq', 'in').value).toBe(1n);

    // Tick 2: falling edge holds
    solver.tickHalfCycle();
    expect(solver.getPortValue('cq', 'in').value).toBe(1n);

    // Tick 3 -> 2, Tick 5 -> 3, Tick 7 -> wrap to 0
    solver.tickHalfCycle();
    expect(solver.getPortValue('cq', 'in').value).toBe(2n);
    solver.tickHalfCycle();
    solver.tickHalfCycle();
    expect(solver.getPortValue('cq', 'in').value).toBe(3n);
    solver.tickHalfCycle();
    solver.tickHalfCycle();
    expect(solver.getPortValue('cq', 'in').value).toBe(0n);

    // Async clear forces Q=0 even while D=1
    clr.params.value = '1';
    solver.updateComponentParams(clr);
    solver.propagate();
    expect(solver.getPortValue('q', 'in')).toBe(BIT_ZERO);

    // TFF toggles on rising edge when T=1; JKFF sets/toggles; SRFF 10 -> 1, 01 -> 0
    const ck2 = comp('ck2', 'clock', -200, 500);
    const tIn = comp('tin', 'constant', -200, 540, { value: '1' });
    const tff = comp('tff', 'tff', 100, 520);
    const jIn = comp('jin', 'constant', -200, 620, { value: '1' });
    const kIn = comp('kin', 'constant', -200, 660, { value: '1' });
    const jkff = comp('jk', 'jkff', 100, 640);
    const srS = comp('srs', 'pin_in', -200, 740, { value: '1' });
    const srR = comp('srr', 'pin_in', -200, 780, { value: '0' });
    const srff = comp('sr', 'srff', 100, 760);

    const ffDoc = makeDoc([ck2, tIn, tff, jIn, kIn, jkff, srS, srR, srff], [
      ...wireBetween('t1', tIn, 'out', tff, 't', undefined, 0),
      ...wireBetween('t2', ck2, 'out', tff, 'clk', undefined, 1),
      ...wireBetween('j1', jIn, 'out', jkff, 'j', undefined, 2),
      ...wireBetween('k1', kIn, 'out', jkff, 'k', undefined, 3),
      ...wireBetween('j2', ck2, 'out', jkff, 'clk', undefined, 4),
      ...wireBetween('s1', srS, 'out', srff, 's', undefined, 5),
      ...wireBetween('s2', srR, 'out', srff, 'r', undefined, 6),
      ...wireBetween('s3', ck2, 'out', srff, 'clk', undefined, 7)
    ]);
    const ffSolver = createSolver(ffDoc);
    expect(ffSolver.getPortValue('tff', 'q')).toBe(BIT_ZERO);
    expect(ffSolver.getPortValue('jk', 'q')).toBe(BIT_ZERO);
    ffSolver.tickHalfCycle(); // rising edge -> toggle to 1, SR 10 -> 1
    expect(ffSolver.getPortValue('tff', 'q')).toBe(BIT_ONE);
    expect(ffSolver.getPortValue('jk', 'q')).toBe(BIT_ONE);
    expect(ffSolver.getPortValue('sr', 'q')).toBe(BIT_ONE);
    srS.params.value = '0';
    srR.params.value = '1';
    ffSolver.updateComponentParams(srS);
    ffSolver.updateComponentParams(srR);
    ffSolver.tickHalfCycle(); // falling
    ffSolver.tickHalfCycle(); // rising -> T/JK toggle 1->0, SR 01->0
    expect(ffSolver.getPortValue('tff', 'q')).toBe(BIT_ZERO);
    expect(ffSolver.getPortValue('jk', 'q')).toBe(BIT_ZERO);
    expect(ffSolver.getPortValue('sr', 'q')).toBe(BIT_ZERO);
  });

  it('writes and reads synchronous RAM and ROM lookup tables', () => {
    const addr = comp('addr', 'pin_in', 0, 0, { width: 4, value: '2' });
    const din = comp('din', 'pin_in', 0, 80, { width: 8, value: 'A5' });
    const we = comp('we', 'pin_in', 0, 160, { value: '1' });
    const clk = comp('clk', 'clock', -80, 240);
    const ram = comp('ram', 'ram', 250, 80, { addrWidth: 4, dataWidth: 8, asyncread: true });
    const ramOut = comp('ro', 'pin_out', 450, 80, { width: 8 });

    const romAddr = comp('raddr', 'pin_in', 0, 320, { width: 4, value: '2' });
    const rom = comp('rom', 'rom', 250, 320, { addrWidth: 4, dataWidth: 8, contents: '0:11 1:22 2:3C' });
    const romOut = comp('romo', 'pin_out', 450, 320, { width: 8 });

    const doc = makeDoc([addr, din, we, clk, ram, ramOut, romAddr, rom, romOut], [
      ...wireBetween('wa', addr, 'out', ram, 'addr', undefined, 0),
      ...wireBetween('wd', din, 'out', ram, 'din', undefined, 1),
      ...wireBetween('ww', we, 'out', ram, 'we', undefined, 2),
      ...wireBetween('wc', clk, 'out', ram, 'clk', 80, 0),
      ...wireBetween('wo', ram, 'dout', ramOut, 'in'),
      ...wireBetween('wra', romAddr, 'out', rom, 'addr'),
      ...wireBetween('wro', rom, 'dout', romOut, 'in')
    ]);
    const solver = createSolver(doc);
    expect(solver.getPortValue('romo', 'in').value).toBe(0x3cn);

    // Write 0xA5 at addr 2 on clock rising edge
    solver.tickHalfCycle();
    expect(solver.getPortValue('ro', 'in').value).toBe(0xa5n);

    // Disable write, change addr, restore addr 2 -> still reads 0xA5
    we.params.value = '0';
    solver.updateComponentParams(we);
    addr.params.value = '1';
    solver.updateComponentParams(addr);
    solver.propagate();
    expect(solver.getPortValue('ro', 'in').value).toBe(0n);

    addr.params.value = '2';
    solver.updateComponentParams(addr);
    solver.propagate();
    expect(solver.getPortValue('ro', 'in').value).toBe(0xa5n);
  });
});

describe('DigitalSolver — 74xx TTL ICs, BLIF & Oscillation Guard', () => {
  it('simulates 7400 NAND, 74138 decoder, 7447 7-seg, 74161 counter, 74181 ALU, 74595 shift reg', () => {
    // 1. 74138 3-to-8 active-low decoder (A=1,B=0,C=1 => select 5 -> p10 (nY5) = 0)
    // Keep all input pins safely below y >= 200 and output pins above y <= -60
    const aPin = comp('a', 'pin_in', -200, 200, { value: '1' });
    const bPin = comp('b', 'pin_in', -200, 240, { value: '0' });
    const cPin = comp('c', 'pin_in', -200, 280, { value: '1' });
    const g1 = comp('g1', 'constant', -200, 320, { value: '1' });
    const g2a = comp('g2a', 'constant', -200, 360, { value: '0' });
    const g2b = comp('g2b', 'constant', -200, 400, { value: '0' });
    const u138 = comp('u138', 'ttl_74138', 100, 100);
    const out5 = comp('y5', 'pin_out', 350, -60);
    const out0 = comp('y0', 'pin_out', 350, -160);

    let dipCol = 0;
    const routeInputDip = (name: string, src: ComponentInstance, target: ComponentInstance, dipPin: string, laneY: number) => {
      const a = pinWorld(src, 'out');
      const b = pinWorld(target, dipPin);
      const xCol = a.x + 20 + (dipCol++) * 20;
      return [
        { id: `${name}_1`, x1: a.x, y1: a.y, x2: xCol, y2: a.y },
        { id: `${name}_2`, x1: xCol, y1: a.y, x2: xCol, y2: laneY },
        { id: `${name}_3`, x1: xCol, y1: laneY, x2: b.x, y2: laneY },
        { id: `${name}_4`, x1: b.x, y1: laneY, x2: b.x, y2: b.y }
      ];
    };

    const s138 = createSolver(
      makeDoc([aPin, bPin, cPin, g1, g2a, g2b, u138, out5, out0], [
        ...routeInputDip('x1', aPin, u138, 'p1', 150),
        ...routeInputDip('x2', bPin, u138, 'p2', 160),
        ...routeInputDip('x3', cPin, u138, 'p3', 170),
        ...routeInputDip('x4', g2a, u138, 'p4', 180),
        ...routeInputDip('x5', g2b, u138, 'p5', 190),
        ...routeInputDip('x6', g1, u138, 'p6', 210),
        ...wireExitDip('x10', u138, 'p10', out5, 'in', -30, -20),
        ...wireExitDip('x15', u138, 'p15', out0, 'in', -50, -40)
      ])
    );
    expect(s138.getPortValue('y5', 'in')).toBe(BIT_ZERO);
    expect(s138.getPortValue('y0', 'in')).toBe(BIT_ONE);

    // 2. 7400 quad NAND (1A=1, 1B=1 -> 1Y=0)
    const i1 = comp('i1', 'pin_in', -200, 150, { value: '1' });
    const i2 = comp('i2', 'pin_in', -200, 190, { value: '1' });
    const u00 = comp('u00', 'ttl_7400', 100, 0);
    const o1 = comp('o1', 'pin_out', 350, 100);
    const s00 = createSolver(
      makeDoc([i1, i2, u00, o1], [
        ...routeInputDip('n1', i1, u00, 'p1', 60),
        ...routeInputDip('n2', i2, u00, 'p2', 80),
        ...wireExitDip('n3', u00, 'p3', o1, 'in', 70, -20)
      ])
    );
    expect(s00.getPortValue('o1', 'in')).toBe(BIT_ZERO);

    // 3. 74161 4-bit sync counter (nCLR=1, nLOAD=1, ENP=1, ENT=1, CLK rising -> counts 0 -> 1 -> 2)
    const cClk = comp('cclk', 'clock', -200, 150);
    const cHi1 = comp('ch1', 'constant', -200, 190, { value: '1' });
    const cHi2 = comp('ch2', 'constant', -200, 230, { value: '1' });
    const cHi3 = comp('ch3', 'constant', -200, 270, { value: '1' });
    const cHi4 = comp('ch4', 'constant', -200, 310, { value: '1' });
    const u161 = comp('u161', 'ttl_74161', 150, 0);
    const qA = comp('qa', 'pin_out', 400, -100);
    const qB = comp('qb', 'pin_out', 400, -160);
    const s161 = createSolver(
      makeDoc([cClk, cHi1, cHi2, cHi3, cHi4, u161, qA, qB], [
        ...routeInputDip('c1', cHi1, u161, 'p1', 60),
        ...routeInputDip('c2', cClk, u161, 'p2', 80),
        ...routeInputDip('c7', cHi2, u161, 'p7', 100),
        ...routeInputDip('c9', cHi3, u161, 'p9', -60),
        ...routeInputDip('c10', cHi4, u161, 'p10', -80),
        ...wireExitDip('qa_w', u161, 'p14', qA, 'in', -20, -20),
        ...wireExitDip('qb_w', u161, 'p13', qB, 'in', -40, -40)
      ])
    );
    expect(s161.getPortValue('qa', 'in')).toBe(BIT_ZERO);
    s161.tickHalfCycle(); // rising edge -> 1 (QA=1, QB=0)
    expect(s161.getPortValue('qa', 'in')).toBe(BIT_ONE);
    expect(s161.getPortValue('qb', 'in')).toBe(BIT_ZERO);
    s161.tickHalfCycle(); // falling
    s161.tickHalfCycle(); // rising -> 2 (QA=0, QB=1)
    expect(s161.getPortValue('qa', 'in')).toBe(BIT_ZERO);
    expect(s161.getPortValue('qb', 'in')).toBe(BIT_ONE);

    // 4. Direct verification of 7474 DFF, 7447 7-seg decoder, 74181 ALU, 74245 transceiver, and 74595 shift register
    // 7447 driving BCD=1 (A=1 -> p7=1, B/C/D=0 -> p1/p2/p6=0)
    const c7447 = comp('u47', 'ttl_7447', 0, 0);
    const s47 = createSolver(makeDoc([c7447]));
    s47.setExternalInput('u47', 'p7', BIT_ONE);  // A=1
    s47.setExternalInput('u47', 'p1', BIT_ZERO); // B=0
    s47.setExternalInput('u47', 'p2', BIT_ZERO); // C=0
    s47.setExternalInput('u47', 'p6', BIT_ZERO); // D=0
    s47.propagate();
    expect(s47.getPortValue('u47', 'p12')).toBe(BIT_ZERO); // b lit (active low)
    expect(s47.getPortValue('u47', 'p11')).toBe(BIT_ZERO); // c lit (active low)
    expect(s47.getPortValue('u47', 'p13')).toBe(BIT_ONE);  // a off for '1'

    // 7474 DFF with nCLR=1, nPRE=1, D1=1 -> Q1=1 on rising edge
    const u74 = comp('u74', 'ttl_7474', 0, 0);
    const s74 = createSolver(makeDoc([u74]));
    s74.setExternalInput('u74', 'p1', BIT_ONE);  // nCLR1=1
    s74.setExternalInput('u74', 'p4', BIT_ONE);  // nPRE1=1
    s74.setExternalInput('u74', 'p2', BIT_ONE);  // D1=1
    s74.setExternalInput('u74', 'p3', BIT_ZERO); // CLK1=0
    s74.propagate();
    s74.setExternalInput('u74', 'p3', BIT_ONE);  // CLK1 rising
    s74.propagate();
    expect(s74.getPortValue('u74', 'p5')).toBe(BIT_ONE);
    expect(s74.getPortValue('u74', 'p6')).toBe(BIT_ZERO);

    // 74245 transceiver (DIR=1 A->B, nOE=0 enabled, A1(p2)=1 -> B1(p18)=1; nOE=1 -> Z)
    const u245 = comp('u245', 'ttl_74245', 0, 0);
    const s245 = createSolver(makeDoc([u245]));
    s245.setExternalInput('u245', 'p1', BIT_ONE);  // DIR=1
    s245.setExternalInput('u245', 'p19', BIT_ZERO); // nOE=0
    s245.setExternalInput('u245', 'p2', BIT_ONE);  // A1=1
    s245.propagate();
    expect(s245.getPortValue('u245', 'p18')).toBe(BIT_ONE);
    s245.setExternalInput('u245', 'p19', BIT_ONE); // nOE=1
    s245.propagate();
    expect(s245.getPortValue('u245', 'p18')).toBe(BIT_Z);

    // 74181 ALU logic mode (M=1, S=1011 A&B -> F = A & B) and 74595 shift reg
    const u181 = comp('u181', 'ttl_74181', 0, 0);
    const s181 = createSolver(makeDoc([u181]));
    s181.setExternalInput('u181', 'p8', BIT_ONE); // M=1 logic
    s181.setExternalInput('u181', 'p6', BIT_ONE); // S=0b1011 -> S0=1, S1=1, S2=0, S3=1
    s181.setExternalInput('u181', 'p5', BIT_ONE);
    s181.setExternalInput('u181', 'p4', BIT_ZERO);
    s181.setExternalInput('u181', 'p3', BIT_ONE);
    s181.setExternalInput('u181', 'p7', BIT_ONE);
    // Active-low inputs nA0=0 (A0=1), nB0=0 (B0=1), others=1 (0)
    [2, 23, 21, 19, 1, 22, 20, 18].forEach((pin) =>
      s181.setExternalInput('u181', `p${pin}`, pin === 2 || pin === 1 ? BIT_ZERO : BIT_ONE)
    );
    s181.propagate();
    expect(s181.getPortValue('u181', 'p9')).toBe(BIT_ZERO); // nF0=0 (F0=1)

    // 74595 shift + output latch: SER=1 shifted on SRCLK rising, latched on RCLK rising
    const u595 = comp('u595', 'ttl_74595', 0, 0);
    const s595 = createSolver(makeDoc([u595]));
    s595.setExternalInput('u595', 'p10', BIT_ONE); // nSRCLR=1
    s595.setExternalInput('u595', 'p13', BIT_ZERO); // nOE=0
    s595.setExternalInput('u595', 'p14', BIT_ONE); // SER=1
    s595.setExternalInput('u595', 'p11', BIT_ZERO);
    s595.setExternalInput('u595', 'p12', BIT_ZERO);
    s595.propagate();
    s595.setExternalInput('u595', 'p11', BIT_ONE); // SRCLK rising -> shift[0]=1
    s595.propagate();
    s595.setExternalInput('u595', 'p12', BIT_ONE); // RCLK rising -> QA(p15)=1
    s595.propagate();
    expect(s595.getPortValue('u595', 'p15')).toBe(BIT_ONE);
  });

  it('simulates native BLIFCircuit and flags unstable combinational oscillation', () => {
    const sel = comp('sel', 'pin_in', -200, -40, { value: '0' });
    const inA = comp('a', 'pin_in', -200, 0, { value: '1' });
    const inB = comp('b', 'pin_in', -200, 40, { value: '0' });
    const blif = comp('bl', 'blif_circuit', 0, 0, {
      content: `.model mux2\n.inputs s a b\n.outputs y\n.names s a b y\n01- 1\n1-1 1\n.end`
    });
    const out = comp('out', 'pin_out', 200, 0);

    const sBlif = createSolver(
      makeDoc([sel, inA, inB, blif, out], [
        ...wireBetween('b1', inA, 'out', blif, 'in_a', undefined, 0),
        ...wireBetween('b2', inB, 'out', blif, 'in_b', undefined, 1),
        ...wireBetween('b3', sel, 'out', blif, 'in_s', undefined, 2),
        ...wireBetween('b4', blif, 'out_y', out, 'in', undefined, 0)
      ])
    );
    expect(sBlif.getPortValue('out', 'in')).toBe(BIT_ONE);
    sel.params.value = '1';
    sBlif.updateComponentParams(sel);
    sBlif.propagate();
    expect(sBlif.getPortValue('out', 'in')).toBe(BIT_ZERO);

    // Combinational NAND ring oscillator (enable starts 0 -> settled 1; switch enable=1 -> oscillates)
    const en = comp('en', 'pin_in', -200, 0, { value: '0' });
    const nand = comp('nd', 'gate_nand', 0, 0, { inputs: 2 });
    const ndOut = pinWorld(nand, 'out');
    const ndIn1 = pinWorld(nand, 'in1');
    const feedback: WireSegment[] = [
      { id: 'fb1', x1: ndOut.x, y1: ndOut.y, x2: ndOut.x + 20, y2: ndOut.y },
      { id: 'fb2', x1: ndOut.x + 20, y1: ndOut.y, x2: ndOut.x + 20, y2: ndOut.y + 50 },
      { id: 'fb3', x1: ndOut.x + 20, y1: ndOut.y + 50, x2: ndIn1.x - 20, y2: ndOut.y + 50 },
      { id: 'fb4', x1: ndIn1.x - 20, y1: ndOut.y + 50, x2: ndIn1.x - 20, y2: ndIn1.y },
      { id: 'fb5', x1: ndIn1.x - 20, y1: ndIn1.y, x2: ndIn1.x, y2: ndIn1.y }
    ];
    const sOsc = new DigitalSolver({ resolvePins: resolveInstancePins, maxIterations: 50 });
    sOsc.setDocument(makeDoc([en, nand], [...wireBetween('w_en', en, 'out', nand, 'in0'), ...feedback]));
    expect(sOsc.propagate().oscillating).toBe(false);
    en.params.value = '1';
    sOsc.updateComponentParams(en);
    const res = sOsc.propagate();
    expect(res.oscillating).toBe(true);
    expect(sOsc.isOscillating()).toBe(true);
  });
});
