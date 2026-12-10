import { describe, expect, it } from 'vitest';
import { CircuitDocument, ComponentInstance, LOGIC_FAMILY_PRESETS, SubcircuitDef } from '@/core/types';
import { localToWorld } from '@/core/wireGeometry';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { BIT_ONE, BIT_ZERO } from '@/engine/digital/LogicValue';
import { resolveInstancePins } from '@/registry/componentCatalog';
import {
  analyzeCanvasCircuit,
  buildCircuitFromTruthTable,
  expressionToTruthColumn,
  minimizeQuineMcCluskey,
  parseBooleanExpression,
  TruthTable
} from '@/tools/combAnalysis';
import {
  exportChronogramTsv,
  exportChronogramWaveDrom,
  sampleChronogramFrame
} from '@/tools/chronogram';
import {
  parseHexImage,
  serializeCompactMemory,
  serializeHexImage
} from '@/tools/hexEditor';
import {
  createSubcircuitEvaluator,
  getSubcircuitPins,
  packageComponentsAsSubcircuit
} from '@/tools/subcircuits';
import { runTestVectorTable } from '@/tools/testVectors';
import { SimEngine } from '@/engine/worker/SimEngine';

function makeDoc(components: ComponentInstance[], wires: CircuitDocument['wires'] = [], subcircuits?: SubcircuitDef[]): CircuitDocument {
  return {
    id: 'm5-test',
    name: 'M5 Test',
    version: 1,
    updatedAt: 0,
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components,
    wires,
    probes: [],
    subcircuits
  };
}

describe('Logisim Combinational Analysis (Expr <-> TruthTable <-> QM <-> Circuit)', () => {
  it('parses Boolean expressions and minimizes 3-var SoP & PoS with Quine-McCluskey', () => {
    const col = expressionToTruthColumn('(A & B) + (!A & C) + (A & B & C)', ['A', 'B', 'C']);
    expect(col).toEqual(['0', '1', '0', '1', '0', '0', '1', '1']);

    const sop = minimizeQuineMcCluskey(['A', 'B', 'C'], col, 'sop');
    // Minimal cover of m(1,3,6,7) -> (!A & C) + (A & B)
    expect(sop.implicants.length).toBe(2);
    const reconCol = expressionToTruthColumn(sop.expression, ['A', 'B', 'C']);
    expect(reconCol).toEqual(col);

    // Don't-care minimization: f(0)=1, f(1)=-, f(2)=0, f(3)=0 -> should cover !A regardless of B
    const dcCol = ['1', '-', '0', '0'] as const;
    const minDc = minimizeQuineMcCluskey(['A', 'B'], [...dcCol], 'sop');
    expect(minDc.expression).toBe('!A');

    // Verify implicit multiplication parser
    const imp = parseBooleanExpression("AB + A'C", ['A', 'B', 'C']);
    expect(imp.evalRow({ A: 1, B: 1, C: 0 })).toBe(1);
    expect(imp.evalRow({ A: 0, B: 0, C: 1 })).toBe(1);
    expect(imp.evalRow({ A: 1, B: 0, C: 1 })).toBe(0);
  });

  it('builds a grid-snapped circuit from TruthTable and round-trips via analyzeCanvasCircuit', () => {
    const table: TruthTable = {
      inputs: ['A', 'B'],
      outputs: ['XOR', 'AND'],
      columns: {
        XOR: ['0', '1', '1', '0'],
        AND: ['0', '0', '0', '1']
      }
    };
    const doc = buildCircuitFromTruthTable(table, { name: 'HalfAdderGen' });
    const extracted = analyzeCanvasCircuit(doc);
    expect(extracted.columns['XOR']).toEqual(['0', '1', '1', '0']);
    expect(extracted.columns['AND']).toEqual(['0', '0', '0', '1']);
  });
});

describe('Logisim Hex Editor (v2.0 raw & v3.0 hex)', () => {
  it('round-trips RLE v2.0 raw and v3.0 addressed hex images accurately', () => {
    const rawText = 'v2.0 raw\n10*0 a5 4*ff\n';
    const mem = parseHexImage(rawText, 8);
    expect(mem.get(10)).toBe(0xa5n);
    expect(mem.get(11)).toBe(0xffn);
    expect(mem.get(14)).toBe(0xffn);
    expect(mem.get(15)).toBeUndefined();

    const v3 = serializeHexImage(mem, 8, 8, 'v3.0 hex words addressed');
    expect(v3).toContain('v3.0 hex words addressed');
    expect(v3).toContain('00: 00 00 00 00 00 00 00 00 00 00 a5 ff ff ff ff 00');

    const roundV2 = serializeHexImage(mem, 8, 8, 'v2.0 raw');
    expect(roundV2).toContain('10*0 a5 4*ff');
    expect(serializeCompactMemory(mem)).toBe('a:A5 b:FF c:FF d:FF e:FF');
  });
});

describe('Logisim Test Vector Runner & Chronogram Export', () => {
  it('executes Test Vector tables against synthesized circuit with pass/fail verification', () => {
    const table: TruthTable = {
      inputs: ['A', 'B'],
      outputs: ['Y'],
      columns: { Y: ['0', '1', '1', '0'] }
    };
    const doc = buildCircuitFromTruthTable(table);

    const passReport = runTestVectorTable(
      doc,
      `# XOR truth vectors\nA B Y\n0 0 0\n0 1 1\n1 0 1\n1 1 0\n`
    );
    expect(passReport.total).toBe(4);
    expect(passReport.passed).toBe(4);
    expect(passReport.failed).toBe(0);

    const failReport = runTestVectorTable(doc, `A B Y\n1 1 1\n`);
    expect(failReport.passed).toBe(0);
    expect(failReport.failed).toBe(1);
    expect(failReport.rows[0].outputs[0].actual).toBe('0');
  });

  it('captures Chronogram frames and exports WaveDrom JSON + TSV', () => {
    const clk: ComponentInstance = { id: 'clk', defId: 'clock', x: 0, y: 0, facing: 0, flipX: false, label: 'CLK', params: {} };
    const cnt: ComponentInstance = { id: 'cnt', defId: 'counter', x: 100, y: 0, facing: 0, flipX: false, label: 'CNT', params: { width: 4 } };
    const doc = makeDoc([clk, cnt]);
    const engine = new SimEngine();
    const s0 = sampleChronogramFrame(doc, engine.setDocument(doc), 0);
    const s1 = sampleChronogramFrame(doc, engine.stepClock(), 1);
    const meta = [
      { id: 'clk', name: 'CLK', width: 1 },
      { id: 'cnt', name: 'CNT', width: 4 }
    ];
    const wd = JSON.parse(exportChronogramWaveDrom(meta, [s0, s1]));
    expect(wd.signal[0].name).toBe('CLK');
    expect(wd.signal[0].wave).toBe('01');
    const tsv = exportChronogramTsv(meta, [s0, s1]);
    expect(tsv).toContain('Tick\tTime(s)\tCLK\tCNT');
  });
});

describe('Logisim Hierarchical Subcircuits', () => {
  it('syncs subcircuit pins automatically and simulates hierarchical nested instances', () => {
    const innerTable: TruthTable = {
      inputs: ['X', 'Y'],
      outputs: ['F'],
      columns: { F: ['0', '0', '0', '1'] } // X & Y
    };
    const inner = buildCircuitFromTruthTable(innerTable, { name: 'MyAnd' });
    const subDef = packageComponentsAsSubcircuit('MyAnd', inner.components, inner.wires);
    const subPins = getSubcircuitPins(subDef);
    expect(subPins.filter((p) => p.role === 'input')).toHaveLength(2);
    expect(subPins.filter((p) => p.role === 'output')).toHaveLength(1);

    const pA: ComponentInstance = { id: 'pa', defId: 'pin_in', x: -200, y: -40, facing: 0, flipX: false, label: 'A', params: { width: 1, value: '1' } };
    const pB: ComponentInstance = { id: 'pb', defId: 'pin_in', x: -200, y: 40, facing: 0, flipX: false, label: 'B', params: { width: 1, value: '0' } };
    const blk: ComponentInstance = {
      id: 'sub1',
      defId: 'subcircuit',
      x: 0,
      y: 0,
      facing: 0,
      flipX: false,
      label: 'U1',
      params: {
        subcircuitId: subDef.id,
        pinsJson: JSON.stringify(subPins),
        appearanceJson: JSON.stringify(subDef.appearance)
      }
    };
    const pQ: ComponentInstance = { id: 'pq', defId: 'pin_out', x: 200, y: 0, facing: 0, flipX: false, label: 'Q', params: { width: 1 } };

    const pt = (c: ComponentInstance, id: string) => {
      const sp = resolveInstancePins(c).find((p) => p.id === id)!;
      return localToWorld(c, { x: sp.x, y: sp.y });
    };
    const in0Pt = pt(blk, subPins[0].id);
    const in1Pt = pt(blk, subPins[1].id);
    const outPt = pt(blk, subPins[2].id);
    const aOut = pt(pA, 'out');
    const bOut = pt(pB, 'out');
    const qIn = pt(pQ, 'in');

    const parentDoc = makeDoc(
      [pA, pB, blk, pQ],
      [
        { id: 'w1', x1: aOut.x, y1: aOut.y, x2: -100, y2: aOut.y },
        { id: 'w2', x1: -100, y1: aOut.y, x2: -100, y2: in0Pt.y },
        { id: 'w3', x1: -100, y1: in0Pt.y, x2: in0Pt.x, y2: in0Pt.y },
        { id: 'w4', x1: bOut.x, y1: bOut.y, x2: -80, y2: bOut.y },
        { id: 'w5', x1: -80, y1: bOut.y, x2: -80, y2: in1Pt.y },
        { id: 'w6', x1: -80, y1: in1Pt.y, x2: in1Pt.x, y2: in1Pt.y },
        { id: 'w7', x1: outPt.x, y1: outPt.y, x2: qIn.x, y2: qIn.y }
      ],
      [subDef]
    );

    const solver = new DigitalSolver({
      resolvePins: resolveInstancePins,
      evaluateSubcircuit: createSubcircuitEvaluator(parentDoc.subcircuits, resolveInstancePins)
    });
    solver.setDocument(parentDoc);
    solver.propagate();
    expect(solver.getPortValue('pq', 'in')).toBe(BIT_ZERO);

    pB.params.value = '1';
    solver.updateComponentParams(pB);
    solver.propagate();
    expect(solver.getPortValue('pq', 'in')).toBe(BIT_ONE);
  });
});
