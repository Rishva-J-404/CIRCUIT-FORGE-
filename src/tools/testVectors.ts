import { CircuitDocument } from '@/core/types';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { formatLogicValue, isFullyDefined, knownValue, LogicValue, makeLogicValue } from '@/engine/digital/LogicValue';
import { resolveInstancePins } from '@/registry/componentCatalog';

export interface VectorSignalHeader {
  name: string;
  width: number;
}

export interface VectorCellResult {
  signal: string;
  expected: string;
  actual: string;
  ok: boolean;
}

export interface VectorRowResult {
  lineNumber: number;
  inputs: Record<string, string>;
  outputs: VectorCellResult[];
  passed: boolean;
}

export interface VectorRunReport {
  headers: VectorSignalHeader[];
  rows: VectorRowResult[];
  total: number;
  passed: number;
  failed: number;
}

function parseHeaderToken(tok: string): VectorSignalHeader {
  const m = tok.match(/^([A-Za-z0-9_.\-/]+)\[(\d+)\]$/);
  if (m) return { name: m[1], width: Math.max(1, Math.min(64, parseInt(m[2], 10))) };
  return { name: tok, width: 1 };
}

function parseVectorCell(tok: string, width: number): { kind: 'set'; val: LogicValue } | { kind: 'dc' } | { kind: 'clock' } {
  const trimmed = tok.trim();
  if (trimmed === '<dc>' || /^<dont'?care>$/i.test(trimmed)) {
    return { kind: 'dc' };
  }
  if (/^<c>$/i.test(trimmed) || trimmed.toLowerCase() === 'c') {
    return { kind: 'clock' };
  }
  if (/^<float>$/i.test(trimmed) || /^z+$/i.test(trimmed)) {
    return { kind: 'set', val: makeLogicValue(width, 0n, (1n << BigInt(width)) - 1n, 0n) };
  }
  if (/^e+$/i.test(trimmed)) {
    return { kind: 'set', val: makeLogicValue(width, (1n << BigInt(width)) - 1n, 0n, 0n) };
  }
  if (/^[01xXzZ_-]+$/.test(trimmed) && (trimmed.length === width || trimmed.startsWith('0b'))) {
    const bits = trimmed.replace(/^0b/i, '').replace(/_/g, '');
    let e = 0n;
    let u = 0n;
    let v = 0n;
    for (let i = 0; i < bits.length && i < width; i++) {
      const ch = bits[bits.length - 1 - i].toLowerCase();
      const m = 1n << BigInt(i);
      if (ch === '1') v |= m;
      else if (ch === 'x' || ch === 'e' || ch === '-') e |= m;
      else if (ch === 'z') u |= m;
    }
    return { kind: 'set', val: makeLogicValue(width, e, u, v) };
  }
  if (/^x$/i.test(trimmed)) {
    return { kind: 'dc' };
  }
  const cleanHex = trimmed.replace(/^0x/i, '');
  if (/^[0-9a-f]+$/i.test(cleanHex)) {
    return { kind: 'set', val: knownValue(width, BigInt('0x' + cleanHex)) };
  }
  const dec = Number(trimmed);
  if (Number.isFinite(dec)) {
    return { kind: 'set', val: knownValue(width, BigInt(Math.trunc(dec))) };
  }
  return { kind: 'dc' };
}

function matchLogicWithExpected(actual: LogicValue, expected: LogicValue): boolean {
  return (
    actual.width === expected.width &&
    actual.error === expected.error &&
    actual.unknown === expected.unknown &&
    actual.value === expected.value
  );
}

/** Execute a Logisim-style Test Vector table against a cloned canvas circuit. */
export function runTestVectorTable(doc: CircuitDocument, vectorText: string): VectorRunReport {
  const rawLines = vectorText.split(/\r?\n/);
  const parsedLines: Array<{ lineNum: number; tokens: string[] }> = [];

  rawLines.forEach((raw, idx) => {
    const cleaned = raw.replace(/#.*$/, '').trim();
    if (!cleaned) return;
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (tokens.length > 0) parsedLines.push({ lineNum: idx + 1, tokens });
  });

  if (parsedLines.length < 2) {
    throw new Error('Test vector table needs a signal header line followed by at least one test row.');
  }

  const headers = parsedLines[0].tokens.map(parseHeaderToken);
  const cloned = structuredClone(doc);
  const solver = new DigitalSolver({ resolvePins: resolveInstancePins });
  solver.setDocument(cloned);
  solver.propagate();

  const inByLabel = new Map(
    cloned.components
      .filter((c) => c.defId === 'pin_in' || c.defId === 'clock')
      .map((c) => [c.label.trim() || c.id, c])
  );
  const outByLabel = new Map(
    cloned.components
      .filter((c) => c.defId === 'pin_out')
      .map((c) => [c.label.trim() || c.id, c])
  );

  const rows: VectorRowResult[] = [];
  let passedCount = 0;

  for (let r = 1; r < parsedLines.length; r++) {
    const { lineNum, tokens } = parsedLines[r];
    const rowInputs: Record<string, string> = {};
    const clockToggles: string[] = [];

    // 1. Apply input columns
    headers.forEach((hdr, idx) => {
      const comp = inByLabel.get(hdr.name);
      if (!comp) return;
      const tok = tokens[idx] ?? '0';
      rowInputs[hdr.name] = tok;
      const parsed = parseVectorCell(tok, hdr.width);
      if (parsed.kind === 'clock') {
        clockToggles.push(comp.id);
      } else if (parsed.kind === 'set') {
        if (comp.defId === 'pin_in') {
          comp.params.value = isFullyDefined(parsed.val) ? parsed.val.value.toString(16) : 'Z';
          solver.updateComponentParams(comp);
        }
        solver.setExternalInput(comp.id, 'out', parsed.val);
      }
    });

    if (clockToggles.length > 0) {
      // Simulate clock low -> propagate -> clock high -> propagate
      for (const cid of clockToggles) solver.setExternalInput(cid, 'out', knownValue(1, 0n));
      solver.propagate();
      for (const cid of clockToggles) solver.setExternalInput(cid, 'out', knownValue(1, 1n));
      solver.propagate();
    } else {
      solver.propagate();
    }

    // 2. Compare output columns
    const outCells: VectorCellResult[] = [];
    let rowPass = true;
    headers.forEach((hdr, idx) => {
      const outComp = outByLabel.get(hdr.name);
      if (!outComp) return;
      const expectedTok = tokens[idx] ?? '-';
      const parsed = parseVectorCell(expectedTok, hdr.width);
      const actualVal = solver.getPortValue(outComp.id, 'in');
      const actualStr = formatLogicValue(actualVal, hdr.width > 1 ? '16' : '2');

      if (parsed.kind === 'dc') {
        outCells.push({ signal: hdr.name, expected: expectedTok, actual: actualStr, ok: true });
      } else if (parsed.kind === 'set') {
        const ok = matchLogicWithExpected(actualVal, parsed.val);
        if (!ok) rowPass = false;
        outCells.push({ signal: hdr.name, expected: expectedTok, actual: actualStr, ok });
      }
    });

    if (rowPass) passedCount++;
    rows.push({ lineNumber: lineNum, inputs: rowInputs, outputs: outCells, passed: rowPass });
  }

  return {
    headers,
    rows,
    total: rows.length,
    passed: passedCount,
    failed: rows.length - passedCount
  };
}
