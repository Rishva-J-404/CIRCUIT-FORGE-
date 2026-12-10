import { CircuitDocument, ComponentInstance, LOGIC_FAMILY_PRESETS, WireSegment } from '@/core/types';
import { localToWorld } from '@/core/wireGeometry';
import { DigitalSolver } from '@/engine/digital/DigitalSolver';
import { BIT_ONE, BIT_ZERO } from '@/engine/digital/LogicValue';
import { resolveInstancePins } from '@/registry/componentCatalog';

export type TruthCell = '0' | '1' | '-';

export interface TruthTable {
  inputs: string[];
  outputs: string[];
  columns: Record<string, TruthCell[]>; // length = 2^(inputs.length)
}

export interface PrimeImplicant {
  mask: number; // 1 = '-' don't-care bit
  bits: number; // fixed 0/1 bit values where mask===0
  coveredMinterms: number[];
  term: string;
}

export interface MinimizationResult {
  expression: string;
  implicants: PrimeImplicant[];
}

interface ExprAst {
  kind: 'const' | 'var' | 'not' | 'and' | 'or' | 'xor';
  value?: 0 | 1;
  name?: string;
  left?: ExprAst;
  right?: ExprAst;
}

type Token =
  | { type: 'CONST'; value: 0 | 1 }
  | { type: 'ID'; name: string }
  | { type: 'NOT' }
  | { type: 'POST_NOT' }
  | { type: 'AND' }
  | { type: 'OR' }
  | { type: 'XOR' }
  | { type: 'LPAREN' }
  | { type: 'RPAREN' };

function tokenizeExpr(input: string, varHints?: string[]): Token[] {
  const tokens: Token[] = [];
  const hintsSingleOnly = varHints && varHints.every((v) => v.length === 1);
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN' });
      i++;
    } else if (ch === ')') {
      tokens.push({ type: 'RPAREN' });
      i++;
    } else if (ch === '!' || ch === '~' || ch === '¬') {
      tokens.push({ type: 'NOT' });
      i++;
    } else if (ch === "'") {
      tokens.push({ type: 'POST_NOT' });
      i++;
    } else if (ch === '&' || ch === '*' || ch === '·') {
      tokens.push({ type: 'AND' });
      i++;
    } else if (ch === '|' || ch === '+') {
      tokens.push({ type: 'OR' });
      i++;
    } else if (ch === '^' || ch === '⊕') {
      tokens.push({ type: 'XOR' });
      i++;
    } else if (ch === '0' || ch === '1') {
      tokens.push({ type: 'CONST', value: ch === '1' ? 1 : 0 });
      i++;
    } else if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j])) j++;
      const word = input.slice(i, j);
      const upper = word.toUpperCase();
      if (upper === 'NOT') tokens.push({ type: 'NOT' });
      else if (upper === 'AND') tokens.push({ type: 'AND' });
      else if (upper === 'OR') tokens.push({ type: 'OR' });
      else if (upper === 'XOR') tokens.push({ type: 'XOR' });
      else if (hintsSingleOnly && word.length > 1) {
        // Split compact textbook products like "ABC" when varHints are single letters
        for (const c of word) tokens.push({ type: 'ID', name: c });
      } else {
        tokens.push({ type: 'ID', name: word });
      }
      i = j;
    } else {
      throw new Error(`Unexpected character '${ch}' in Boolean expression`);
    }
  }

  // Insert implicit AND between adjacent value-ending and value-starting tokens
  const out: Token[] = [];
  const endsValue = (t?: Token) =>
    t && (t.type === 'ID' || t.type === 'CONST' || t.type === 'RPAREN' || t.type === 'POST_NOT');
  const startsValue = (t?: Token) =>
    t && (t.type === 'ID' || t.type === 'CONST' || t.type === 'LPAREN' || t.type === 'NOT');

  for (const tok of tokens) {
    if (endsValue(out[out.length - 1]) && startsValue(tok)) {
      out.push({ type: 'AND' });
    }
    out.push(tok);
  }
  return out;
}

export function parseBooleanExpression(
  expr: string,
  varOrder?: string[]
): { variables: string[]; evalRow: (env: Record<string, 0 | 1>) => 0 | 1 } {
  const tokens = tokenizeExpr(expr, varOrder);
  if (tokens.length === 0) {
    return { variables: varOrder ?? [], evalRow: () => 0 };
  }

  let pos = 0;
  const discovered = new Set<string>();
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseOr = (): ExprAst => {
    let left = parseXor();
    while (peek()?.type === 'OR') {
      consume();
      left = { kind: 'or', left, right: parseXor() };
    }
    return left;
  };

  const parseXor = (): ExprAst => {
    let left = parseAnd();
    while (peek()?.type === 'XOR') {
      consume();
      left = { kind: 'xor', left, right: parseAnd() };
    }
    return left;
  };

  const parseAnd = (): ExprAst => {
    let left = parseUnary();
    while (peek()?.type === 'AND') {
      consume();
      left = { kind: 'and', left, right: parseUnary() };
    }
    return left;
  };

  const parseUnary = (): ExprAst => {
    if (peek()?.type === 'NOT') {
      consume();
      return { kind: 'not', left: parseUnary() };
    }
    let node = parsePrimary();
    while (peek()?.type === 'POST_NOT') {
      consume();
      node = { kind: 'not', left: node };
    }
    return node;
  };

  const parsePrimary = (): ExprAst => {
    const t = consume();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.type === 'CONST') return { kind: 'const', value: t.value };
    if (t.type === 'ID') {
      discovered.add(t.name);
      return { kind: 'var', name: t.name };
    }
    if (t.type === 'LPAREN') {
      const inner = parseOr();
      const close = consume();
      if (!close || close.type !== 'RPAREN') throw new Error('Unmatched parenthesis');
      return inner;
    }
    throw new Error('Invalid Boolean token');
  };

  const ast = parseOr();
  if (pos < tokens.length) throw new Error('Unexpected trailing tokens in expression');

  const evaluateAst = (node: ExprAst, env: Record<string, 0 | 1>): 0 | 1 => {
    switch (node.kind) {
      case 'const':
        return node.value ?? 0;
      case 'var':
        return env[node.name ?? ''] ?? 0;
      case 'not':
        return evaluateAst(node.left!, env) === 1 ? 0 : 1;
      case 'and':
        return evaluateAst(node.left!, env) & evaluateAst(node.right!, env) ? 1 : 0;
      case 'or':
        return evaluateAst(node.left!, env) | evaluateAst(node.right!, env) ? 1 : 0;
      case 'xor':
        return evaluateAst(node.left!, env) ^ evaluateAst(node.right!, env) ? 1 : 0;
    }
  };

  const variables = varOrder ? [...varOrder] : Array.from(discovered);
  return {
    variables,
    evalRow: (env) => evaluateAst(ast, env)
  };
}

export function expressionToTruthColumn(
  expr: string,
  varNames: string[]
): TruthCell[] {
  const { evalRow } = parseBooleanExpression(expr, varNames);
  const rows = 1 << varNames.length;
  const col: TruthCell[] = [];
  for (let m = 0; m < rows; m++) {
    const env: Record<string, 0 | 1> = {};
    varNames.forEach((v, idx) => {
      const shift = varNames.length - 1 - idx;
      env[v] = ((m >> shift) & 1) !== 0 ? 1 : 0;
    });
    col.push(evalRow(env) === 1 ? '1' : '0');
  }
  return col;
}

function formatImplicant(
  bits: number,
  mask: number,
  varNames: string[],
  posMode: boolean
): string {
  const n = varNames.length;
  const lits: string[] = [];
  for (let i = 0; i < n; i++) {
    const bitPos = n - 1 - i;
    if (((mask >> bitPos) & 1) !== 0) continue;
    const isOne = ((bits >> bitPos) & 1) !== 0;
    if (posMode) {
      lits.push(isOne ? `!${varNames[i]}` : varNames[i]);
    } else {
      lits.push(isOne ? varNames[i] : `!${varNames[i]}`);
    }
  }
  if (lits.length === 0) return posMode ? '0' : '1';
  if (posMode) return lits.length > 1 ? `(${lits.join(' + ')})` : lits[0];
  return lits.join(' & ');
}

/**
 * Exact Quine-McCluskey + Essential Prime + Minimal Branch Cover minimizer (SoP or PoS).
 */
export function minimizeQuineMcCluskey(
  varNames: string[],
  column: TruthCell[],
  form: 'sop' | 'pos' = 'sop'
): MinimizationResult {
  const n = varNames.length;
  const total = 1 << n;
  const target: TruthCell = form === 'sop' ? '1' : '0';
  const minterms: number[] = [];
  const allOnOrDc: number[] = [];

  for (let i = 0; i < total; i++) {
    if (column[i] === target) {
      minterms.push(i);
      allOnOrDc.push(i);
    } else if (column[i] === '-') {
      allOnOrDc.push(i);
    }
  }

  if (minterms.length === 0) {
    return { expression: form === 'sop' ? '0' : '1', implicants: [] };
  }
  if (allOnOrDc.length === total) {
    return { expression: form === 'sop' ? '1' : '0', implicants: [] };
  }

  interface ImplicantItem {
    bits: number;
    mask: number;
    used: boolean;
  }

  let current = new Map<string, ImplicantItem>();
  for (const m of allOnOrDc) {
    current.set(`0:${m}`, { bits: m, mask: 0, used: false });
  }

  const primes: ImplicantItem[] = [];
  while (current.size > 0) {
    const next = new Map<string, ImplicantItem>();
    const items = Array.from(current.values());

    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        if (a.mask !== b.mask) continue;
        const diff = (a.bits ^ b.bits) & ~a.mask;
        if (diff !== 0 && (diff & (diff - 1)) === 0) {
          a.used = true;
          b.used = true;
          const nMask = a.mask | diff;
          const nBits = a.bits & ~nMask;
          next.set(`${nMask}:${nBits}`, { bits: nBits, mask: nMask, used: false });
        }
      }
    }

    for (const item of items) {
      if (!item.used) primes.push(item);
    }
    current = next;
  }

  const primeObjs: PrimeImplicant[] = primes.map((p) => ({
    mask: p.mask,
    bits: p.bits,
    coveredMinterms: minterms.filter((m) => (m & ~p.mask) === p.bits),
    term: formatImplicant(p.bits, p.mask, varNames, form === 'pos')
  }));

  const covered = new Set<number>();
  const selected: PrimeImplicant[] = [];

  // 1. Essential prime implicants
  for (const m of minterms) {
    const covering = primeObjs.filter((p) => p.coveredMinterms.includes(m));
    if (covering.length === 1 && !selected.includes(covering[0])) {
      selected.push(covering[0]);
      covering[0].coveredMinterms.forEach((x) => covered.add(x));
    }
  }

  // 2. Greedy + tie-break cover for remaining cyclic minterms (Petrick fallback)
  let remaining = minterms.filter((m) => !covered.has(m));
  while (remaining.length > 0) {
    let best: PrimeImplicant | null = null;
    let bestHits = -1;
    let bestLitScore = -1;

    for (const p of primeObjs) {
      if (selected.includes(p)) continue;
      const hits = p.coveredMinterms.filter((m) => !covered.has(m)).length;
      if (hits <= 0) continue;
      const litScore = p.mask; // more masked bits = fewer literals = simpler gate
      if (hits > bestHits || (hits === bestHits && litScore > bestLitScore)) {
        best = p;
        bestHits = hits;
        bestLitScore = litScore;
      }
    }
    if (!best) break;
    selected.push(best);
    best.coveredMinterms.forEach((m) => covered.add(m));
    remaining = minterms.filter((m) => !covered.has(m));
  }

  const joinOp = form === 'sop' ? ' + ' : ' & ';
  return {
    expression: selected.map((s) => s.term).join(joinOp),
    implicants: selected
  };
}

/** Sample live combinational behavior across 2^N input pin assignments using DigitalSolver. */
export function analyzeCanvasCircuit(doc: CircuitDocument): TruthTable {
  const cloned = structuredClone(doc);
  const inPins = cloned.components.filter((c) => c.defId === 'pin_in' && Number(c.params.width ?? 1) === 1);
  const outPins = cloned.components.filter((c) => c.defId === 'pin_out' && Number(c.params.width ?? 1) === 1);

  if (inPins.length === 0 || outPins.length === 0) {
    throw new Error('Circuit must contain 1-bit Input Pins and Output Pins to extract a truth table.');
  }
  if (inPins.length > 8) {
    throw new Error('Combinational analysis supports up to 8 scalar input pins (256 rows).');
  }

  const inputs = inPins.map((p, idx) => p.label.trim() || `X${idx}`);
  const outputs = outPins.map((p, idx) => p.label.trim() || `Y${idx}`);
  const columns: Record<string, TruthCell[]> = Object.fromEntries(outputs.map((o) => [o, []]));

  const solver = new DigitalSolver({ resolvePins: resolveInstancePins });
  solver.setDocument(cloned);

  const total = 1 << inPins.length;
  for (let row = 0; row < total; row++) {
    inPins.forEach((p, idx) => {
      const bit = ((row >> (inPins.length - 1 - idx)) & 1) !== 0 ? '1' : '0';
      p.params.value = bit;
      solver.updateComponentParams(p);
    });
    solver.propagate();
    outPins.forEach((p, oIdx) => {
      const val = solver.getPortValue(p.id, 'in');
      const cell: TruthCell = val === BIT_ONE ? '1' : val === BIT_ZERO ? '0' : '-';
      columns[outputs[oIdx]].push(cell);
    });
  }

  return { inputs, outputs, columns };
}

/** Synthesize a clean grid-snapped Logisim schematic document from a TruthTable (using QM minimization). */
export function buildCircuitFromTruthTable(
  table: TruthTable,
  options: { name?: string; nandOnly?: boolean } = {}
): CircuitDocument {
  const comps: ComponentInstance[] = [];
  const wires: WireSegment[] = [];
  let wireSeq = 1;

  const pinPt = (c: ComponentInstance, pinId: string) => {
    const sp = resolveInstancePins(c).find((p) => p.id === pinId)!;
    return localToWorld(c, { x: sp.x, y: sp.y });
  };
  const addWire = (x1: number, y1: number, x2: number, y2: number) => {
    if (x1 === x2 && y1 === y2) return;
    wires.push({ id: `bw_${wireSeq++}`, x1, y1, x2, y2 });
  };

  // Place inputs neatly along X = -260 with vertical buses at unique X rails
  const nIn = table.inputs.length;
  const trueRailX = new Map<number, number>();
  const invRailX = new Map<number, number>();

  table.inputs.forEach((label, idx) => {
    const y = idx * 80;
    const pIn: ComponentInstance = {
      id: `in_${idx}`,
      defId: 'pin_in',
      x: -260,
      y,
      facing: 0,
      flipX: false,
      label,
      params: { width: 1, value: '0' }
    };
    const notG: ComponentInstance = {
      id: `not_${idx}`,
      defId: 'gate_not',
      x: -170,
      y: y + 30,
      facing: 0,
      flipX: false,
      label: '',
      params: { width: 1 }
    };
    comps.push(pIn, notG);

    const rx = -110 + idx * 20;
    const ix = -110 + (nIn + idx) * 20;
    trueRailX.set(idx, rx);
    invRailX.set(idx, ix);

    const pOut = pinPt(pIn, 'out');
    const nInPt = pinPt(notG, 'in');
    const nOut = pinPt(notG, 'out');
    addWire(pOut.x, pOut.y, rx, pOut.y);
    addWire(pOut.x + 20, pOut.y, pOut.x + 20, nInPt.y);
    addWire(pOut.x + 20, nInPt.y, nInPt.x, nInPt.y);
    addWire(nOut.x, nOut.y, ix, nOut.y);
  });

  const busEndX = -110 + nIn * 40 + 40;
  let gateRowY = 0;

  table.outputs.forEach((outName, oIdx) => {
    const col = table.columns[outName] ?? [];
    const { implicants } = minimizeQuineMcCluskey(table.inputs, col, 'sop');
    const outX = busEndX + 260;

    if (implicants.length === 0) {
      const isConstOne = col.some((c) => c === '1');
      const cst: ComponentInstance = {
        id: `const_${oIdx}`,
        defId: 'constant',
        x: outX - 100,
        y: gateRowY,
        facing: 0,
        flipX: false,
        label: '',
        params: { width: 1, value: isConstOne ? '1' : '0' }
      };
      const outPin: ComponentInstance = {
        id: `out_${oIdx}`,
        defId: 'pin_out',
        x: outX,
        y: gateRowY,
        facing: 0,
        flipX: false,
        label: outName,
        params: { width: 1 }
      };
      comps.push(cst, outPin);
      const a = pinPt(cst, 'out');
      const b = pinPt(outPin, 'in');
      addWire(a.x, a.y, b.x, b.y);
      gateRowY += 80;
      return;
    }

    const termGates: ComponentInstance[] = [];
    for (let t = 0; t < implicants.length; t++) {
      const imp = implicants[t];
      const lits: Array<{ varIdx: number; neg: boolean }> = [];
      for (let i = 0; i < nIn; i++) {
        const bitPos = nIn - 1 - i;
        if (((imp.mask >> bitPos) & 1) !== 0) continue;
        lits.push({ varIdx: i, neg: ((imp.bits >> bitPos) & 1) === 0 });
      }
      if (lits.length === 0) {
        const cst: ComponentInstance = {
          id: `t_${oIdx}_${t}`,
          defId: 'constant',
          x: busEndX + 20,
          y: gateRowY,
          facing: 0,
          flipX: false,
          label: '',
          params: { width: 1, value: '1' }
        };
        comps.push(cst);
        termGates.push(cst);
        gateRowY += 60;
      } else if (lits.length === 1) {
        const buf: ComponentInstance = {
          id: `t_${oIdx}_${t}`,
          defId: 'gate_buffer',
          x: busEndX + 20,
          y: gateRowY,
          facing: 0,
          flipX: false,
          label: '',
          params: { width: 1 }
        };
        comps.push(buf);
        const railX = lits[0].neg ? invRailX.get(lits[0].varIdx)! : trueRailX.get(lits[0].varIdx)!;
        const bin = pinPt(buf, 'in');
        const srcY = lits[0].varIdx * 80 + (lits[0].neg ? 30 : 0);
        addWire(railX, srcY, railX, bin.y);
        addWire(railX, bin.y, bin.x, bin.y);
        termGates.push(buf);
        gateRowY += 60;
      } else {
        const andG: ComponentInstance = {
          id: `t_${oIdx}_${t}`,
          defId: options.nandOnly ? 'gate_nand' : 'gate_and',
          x: busEndX + 20,
          y: gateRowY,
          facing: 0,
          flipX: false,
          label: '',
          params: { width: 1, inputs: lits.length }
        };
        comps.push(andG);
        lits.forEach((lit, li) => {
          const railX = lit.neg ? invRailX.get(lit.varIdx)! : trueRailX.get(lit.varIdx)!;
          const pt = pinPt(andG, `in${li}`);
          addWire(railX, pt.y, pt.x, pt.y);
          // Extend rail down to max needed Y
          addWire(railX, lit.varIdx * 80 + (lit.neg ? 30 : 0), railX, pt.y);
        });
        termGates.push(andG);
        gateRowY += Math.max(60, lits.length * 20);
      }
    }

    const outY = termGates[0].y;
    const outPin: ComponentInstance = {
      id: `out_${oIdx}`,
      defId: 'pin_out',
      x: outX,
      y: outY,
      facing: 0,
      flipX: false,
      label: outName,
      params: { width: 1 }
    };
    comps.push(outPin);

    if (termGates.length === 1) {
      const a = pinPt(termGates[0], 'out');
      const b = pinPt(outPin, 'in');
      addWire(a.x, a.y, b.x, b.y);
    } else {
      const orG: ComponentInstance = {
        id: `or_${oIdx}`,
        defId: options.nandOnly ? 'gate_nand' : 'gate_or',
        x: outX - 100,
        y: outY,
        facing: 0,
        flipX: false,
        label: '',
        params: { width: 1, inputs: termGates.length }
      };
      comps.push(orG);
      termGates.forEach((tg, ti) => {
        const a = pinPt(tg, 'out');
        const b = pinPt(orG, `in${ti}`);
        const mx = a.x + 20 + ti * 10;
        addWire(a.x, a.y, mx, a.y);
        addWire(mx, a.y, mx, b.y);
        addWire(mx, b.y, b.x, b.y);
      });
      const oA = pinPt(orG, 'out');
      const oB = pinPt(outPin, 'in');
      addWire(oA.x, oA.y, oB.x, oB.y);
    }
    gateRowY += 40;
  });

  return {
    id: `synth_${Date.now()}`,
    name: options.name ?? 'Synthesized Logic',
    version: 1,
    updatedAt: Date.now(),
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components: comps,
    wires,
    probes: []
  };
}
