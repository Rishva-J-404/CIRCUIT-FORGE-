import { ComponentInstance } from '@/core/types';
import {
  BIT_E,
  BIT_ONE,
  BIT_Z,
  BIT_ZERO,
  isFullyDefined,
  logicAnd,
  logicNot,
  logicOr,
  logicXor,
  LogicValue
} from '../LogicValue';
import { TTL_CHIP_MAP, TtlChipSpec } from '../ttl/ttlSpecs';
import { EvalContext } from './coreLogic';

const p = (ctx: EvalContext, pin: number): LogicValue => ctx.getPort(`p${pin}`);
const out = (ctx: EvalContext, pin: number, val: LogicValue, delay: number): void =>
  ctx.setPort(`p${pin}`, val, delay);

function invLogic(v: LogicValue): LogicValue {
  if (v === BIT_ONE) return BIT_ZERO;
  if (v === BIT_ZERO) return BIT_ONE;
  return BIT_E;
}

function toBitNum(v: LogicValue): 0 | 1 | -1 {
  if (v === BIT_ONE) return 1;
  if (v === BIT_ZERO) return 0;
  return -1;
}

function readNibble(ctx: EvalContext, pinsLsbToMsb: [number, number, number, number]): number {
  let acc = 0;
  for (let i = 0; i < 4; i++) {
    const b = toBitNum(p(ctx, pinsLsbToMsb[i]));
    if (b < 0) return -1;
    acc |= b << i;
  }
  return acc;
}

function writeNibble(
  ctx: EvalContext,
  pinsLsbToMsb: [number, number, number, number],
  val: number,
  delay: number
): void {
  for (let i = 0; i < 4; i++) {
    out(ctx, pinsLsbToMsb[i], ((val >> i) & 1) !== 0 ? BIT_ONE : BIT_ZERO, delay);
  }
}

function updateEdge(ctx: EvalContext, key: string, clkPin: number, mode: 'rising' | 'falling'): boolean {
  const s = ctx.getState<{ prev: LogicValue }>(`clk_${key}`, () => ({ prev: BIT_Z }));
  const cur = p(ctx, clkPin);
  const fired =
    mode === 'rising' ? s.prev === BIT_ZERO && cur === BIT_ONE : s.prev === BIT_ONE && cur === BIT_ZERO;
  if (cur === BIT_ZERO || cur === BIT_ONE) s.prev = cur;
  return fired;
}

function checkPower(inst: ComponentInstance, spec: TtlChipSpec, ctx: EvalContext): boolean {
  if (!(inst.params.VccGndPorts ?? inst.params.vccGnd)) return true;
  const gnd = p(ctx, spec.gndPin);
  const vcc = p(ctx, spec.vccPin);
  if (gnd === BIT_ZERO && vcc === BIT_ONE) return true;
  for (const op of spec.outputPins) out(ctx, op, BIT_Z, 1);
  for (const io of spec.inoutPins) out(ctx, io, BIT_Z, 1);
  return false;
}

// Shared 7447 active-low 7-segment table (bits: a=0, b=1, c=2, d=3, e=4, f=5, g=6; 1=LED ON)
const SEG7_7447_ACTIVE_HIGH = [
  0x3f, // 0
  0x06, // 1
  0x5b, // 2
  0x4f, // 3
  0x66, // 4
  0x6d, // 5
  0x7c, // 6 (no top bar in TI 7447)
  0x07, // 7
  0x7f, // 8
  0x67, // 9 (no bottom bar in TI 7447)
  0x58, // 10: c+d+e+g tail
  0x4c, // 11
  0x62, // 12
  0x69, // 13
  0x78, // 14
  0x00  // 15: blank
];

function eval7447Decoder(ctx: EvalContext, spec: TtlChipSpec): void {
  const lt = p(ctx, 3);
  const biRbo = p(ctx, 4);
  const rbi = p(ctx, 5);
  const d = readNibble(ctx, [7, 1, 2, 6]); // A=7, B=1, C=2, D=6

  const segPins = [13, 12, 11, 10, 9, 15, 14]; // a,b,c,d,e,f,g -> pins 13,12,11,10,9,15,14
  const writeMask = (mask: number) => {
    for (let i = 0; i < 7; i++) {
      const lit = ((mask >> i) & 1) !== 0;
      out(ctx, segPins[i], lit ? BIT_ZERO : BIT_ONE, spec.delay);
    }
  };

  if (biRbo === BIT_ZERO) {
    writeMask(0x00);
    return;
  }
  if (lt === BIT_ZERO) {
    writeMask(0x7f);
    out(ctx, 4, BIT_Z, spec.delay);
    return;
  }
  if (d < 0) {
    for (const sp of segPins) out(ctx, sp, BIT_Z, spec.delay);
    out(ctx, 4, BIT_Z, spec.delay);
    return;
  }
  if (rbi === BIT_ZERO && d === 0) {
    writeMask(0x00);
    out(ctx, 4, BIT_ZERO, spec.delay);
    return;
  }
  out(ctx, 4, BIT_Z, spec.delay);
  writeMask(SEG7_7447_ACTIVE_HIGH[d]);
}

function evalDisplayDecoder(ctx: EvalContext, inst: ComponentInstance): void {
  const activeLow = inst.params.activeLow !== false;
  const lt = ctx.getPort('lt');
  const bi = ctx.getPort('bi');
  const rbi = ctx.getPort('rbi');
  const a = toBitNum(ctx.getPort('a'));
  const b = toBitNum(ctx.getPort('b'));
  const c = toBitNum(ctx.getPort('c'));
  const d = toBitNum(ctx.getPort('d'));
  const val = a >= 0 && b >= 0 && c >= 0 && d >= 0 ? a | (b << 1) | (c << 2) | (d << 3) : -1;

  let mask = 0;
  let forceZero = false;
  if (bi === BIT_ZERO) {
    mask = 0;
  } else if (lt === BIT_ZERO) {
    mask = 0x7f;
  } else if (val < 0) {
    for (const s of ['qa', 'qb', 'qc', 'qd', 'qe', 'qf', 'qg']) ctx.setPort(s, BIT_Z, 3);
    ctx.setPort('rbo', BIT_Z, 3);
    return;
  } else if (rbi === BIT_ZERO && val === 0) {
    mask = 0;
    forceZero = true;
  } else {
    mask = SEG7_7447_ACTIVE_HIGH[val];
  }

  const names = ['qa', 'qb', 'qc', 'qd', 'qe', 'qf', 'qg'];
  names.forEach((n, i) => {
    const lit = ((mask >> i) & 1) !== 0;
    const bit = activeLow ? (lit ? BIT_ZERO : BIT_ONE) : lit ? BIT_ONE : BIT_ZERO;
    ctx.setPort(n, bit, 3);
  });
  ctx.setPort('rbo', forceZero ? BIT_ZERO : BIT_ONE, 3);
}

const QUAD_STD: Array<[number, number, number]> = [[1, 2, 3], [4, 5, 6], [9, 10, 8], [12, 13, 11]];
const QUAD_7402: Array<[number, number, number]> = [[2, 3, 1], [5, 6, 4], [8, 9, 10], [11, 12, 13]];
const QUAD_74266: Array<[number, number, number]> = [[1, 2, 3], [5, 6, 4], [8, 9, 10], [12, 13, 11]];
const HEX_STD: Array<[number, number]> = [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]];
const TRI3_STD: Array<[number, number, number, number]> = [[1, 2, 13, 12], [3, 4, 5, 6], [9, 10, 11, 8]];
const TRI3_4075: Array<[number, number, number, number]> = [[3, 4, 5, 6], [1, 2, 8, 9], [11, 12, 13, 10]];
const DUAL4_STD: Array<[number, number, number, number, number]> = [[1, 2, 4, 5, 6], [9, 10, 12, 13, 8]];

function reduceGate(vals: LogicValue[], kind: 'and' | 'nand' | 'or' | 'nor' | 'xor' | 'xnor'): LogicValue {
  let acc = vals[0];
  for (let i = 1; i < vals.length; i++) {
    if (kind === 'and' || kind === 'nand') acc = logicAnd(acc, vals[i]);
    else if (kind === 'or' || kind === 'nor') acc = logicOr(acc, vals[i]);
    else acc = logicXor(acc, vals[i]);
  }
  return kind === 'nand' || kind === 'nor' || kind === 'xnor' ? logicNot(acc) : acc;
}

function eval74181Alu(ctx: EvalContext, delay: number): void {
  // Active-LOW operands per Logisim Ttl74181 port naming
  const aRaw = readNibble(ctx, [2, 23, 21, 19]);
  const bRaw = readNibble(ctx, [1, 22, 20, 18]);
  const s = readNibble(ctx, [6, 5, 4, 3]);
  const m = toBitNum(p(ctx, 8));
  const nCi = toBitNum(p(ctx, 7));

  if (aRaw < 0 || bRaw < 0 || s < 0 || m < 0 || nCi < 0) {
    for (const op of [9, 10, 11, 13, 14, 15, 16, 17]) out(ctx, op, BIT_E, delay);
    return;
  }

  // Convert active-low inputs A, B and active-low Cn to positive logic 4-bit integers
  const A = aRaw ^ 0xf;
  const B = bRaw ^ 0xf;
  const ci = nCi === 0 ? 1 : 0;

  // Standard 74181 active-high positive-logic nibble ALU
  let f = 0;
  let co = 0;
  let nG = 1;
  let nP = 1;

  if (m === 1) {
    // Logic mode (no carries)
    const abInv = (~B) & 0xf;
    const logicOps = [
      ~A, ~(A | B), (~A) & B, 0,
      ~(A & B), abInv, A ^ B, A & abInv,
      (~A) | B, ~(A ^ B), B, A & B,
      0xf, A | abInv, A | B, A
    ];
    f = logicOps[s] & 0xf;
    co = 0;
  } else {
    // Arithmetic mode (plus Ci)
    const arithA = [
      A, A | B, A | (~B & 0xf), 0xf,
      A + (A & (~B & 0xf)), (A | B) + (A & (~B & 0xf)), A - B - 1, (A & (~B & 0xf)) - 1,
      A + (A & B), A + B, (A | (~B & 0xf)) + (A & B), (A & B) - 1,
      A + A, (A | B) + A, (A | (~B & 0xf)) + A, A - 1
    ];
    const sum = (arithA[s] + ci) & 0x1f;
    f = sum & 0xf;
    co = (sum >> 4) & 1;
    // Active-low look-ahead P and G flags for standard add cases
    nG = co === 1 ? 0 : 1;
    nP = f === 0xf ? 0 : 1;
  }

  // Output pins (9,10,11,13) are active-low nF0..nF3 matching Logisim's active-low labels
  writeNibble(ctx, [9, 10, 11, 13], f ^ 0xf, delay);
  out(ctx, 14, f === 0xf ? BIT_ONE : BIT_ZERO, delay); // A=B open-collector active high when F=1111 (all active-low outputs 0 -> active-high equal)
  out(ctx, 16, co === 0 ? BIT_ONE : BIT_ZERO, delay); // Cn+4
  out(ctx, 15, nP === 1 ? BIT_ONE : BIT_ZERO, delay);
  out(ctx, 17, nG === 1 ? BIT_ONE : BIT_ZERO, delay);
}

function eval74381Alu(ctx: EvalContext, delay: number): void {
  const A = readNibble(ctx, [3, 1, 19, 17]);
  const B = readNibble(ctx, [4, 2, 18, 16]);
  const s0 = toBitNum(p(ctx, 5));
  const s1 = toBitNum(p(ctx, 6));
  const s2 = toBitNum(p(ctx, 7));
  const ci = toBitNum(p(ctx, 15));
  if (A < 0 || B < 0 || s0 < 0 || s1 < 0 || s2 < 0 || ci < 0) {
    for (const op of [8, 9, 11, 12, 13, 14]) out(ctx, op, BIT_E, delay);
    return;
  }
  const s = s0 | (s1 << 1) | (s2 << 2);
  let f = 0;
  let nG = 1;
  let nP = 1;
  switch (s) {
    case 0: f = 0; break;
    case 1: { const r = B - A - (1 - ci); f = r & 0xf; nG = r >= 0 ? 0 : 1; break; }
    case 2: { const r = A - B - (1 - ci); f = r & 0xf; nG = r >= 0 ? 0 : 1; break; }
    case 3: { const r = A + B + ci; f = r & 0xf; nG = (A & B) ? 0 : 1; nP = ((A | B) === 0xf) ? 0 : 1; break; }
    case 4: f = A ^ B; break;
    case 5: f = A | B; break;
    case 6: f = A & B; break;
    default: f = 0xf; break;
  }
  writeNibble(ctx, [8, 9, 11, 12], f, delay);
  out(ctx, 13, nG ? BIT_ONE : BIT_ZERO, delay);
  out(ctx, 14, nP ? BIT_ONE : BIT_ZERO, delay);
}

export function evaluateTtlComponent(inst: ComponentInstance, ctx: EvalContext): boolean {
  if (inst.defId === 'DisplayDecoder') {
    evalDisplayDecoder(ctx, inst);
    return true;
  }

  const chipId = inst.defId.startsWith('ttl_') ? inst.defId.slice(4) : inst.defId;
  const spec = TTL_CHIP_MAP[chipId];
  if (!spec) return false;
  if (!checkPower(inst, spec, ctx)) return true;

  const d = spec.delay;

  switch (chipId) {
    // --- Quad 2-in ---
    case '7400':
    case '7424':
    case '74132':
    case '7408':
    case '7432':
    case '7436':
    case '7486':
    case '747266': {
      const op =
        chipId === '7408'
          ? 'and'
          : chipId === '7432'
            ? 'or'
            : chipId === '7436'
              ? 'nor'
              : chipId === '7486'
                ? 'xor'
                : chipId === '747266'
                  ? 'xnor'
                  : 'nand';
      for (const [a, b, y] of QUAD_STD) out(ctx, y, reduceGate([p(ctx, a), p(ctx, b)], op), d);
      return true;
    }
    case '7438': {
      for (const [a, b, y] of QUAD_STD) {
        const res = reduceGate([p(ctx, a), p(ctx, b)], 'nand');
        out(ctx, y, res === BIT_ZERO ? BIT_ZERO : res === BIT_ONE ? BIT_Z : BIT_E, d);
      }
      return true;
    }
    case '7402': {
      for (const [a, b, y] of QUAD_7402) out(ctx, y, reduceGate([p(ctx, a), p(ctx, b)], 'nor'), d);
      return true;
    }
    case '74266': {
      for (const [a, b, y] of QUAD_74266) {
        const res = reduceGate([p(ctx, a), p(ctx, b)], 'xnor');
        out(ctx, y, res === BIT_ZERO ? BIT_ZERO : res === BIT_ONE ? BIT_Z : BIT_E, d);
      }
      return true;
    }

    // --- Hex 1-in ---
    case '7404':
    case '7414':
    case '7419':
      for (const [a, y] of HEX_STD) out(ctx, y, invLogic(p(ctx, a)), d);
      return true;
    case '7405':
      for (const [a, y] of HEX_STD) {
        const inp = p(ctx, a);
        out(ctx, y, inp === BIT_ONE ? BIT_ZERO : inp === BIT_ZERO ? BIT_Z : BIT_E, d);
      }
      return true;
    case '7434':
      for (const [a, y] of HEX_STD) out(ctx, y, p(ctx, a), d);
      return true;

    // --- Triple 3-in / Dual 4-in / 8-in ---
    case '7410':
    case '7411':
    case '7427': {
      const op = chipId === '7411' ? 'and' : chipId === '7427' ? 'nor' : 'nand';
      for (const [a, b, c, y] of TRI3_STD) out(ctx, y, reduceGate([p(ctx, a), p(ctx, b), p(ctx, c)], op), d);
      return true;
    }
    case '744075':
      for (const [a, b, c, y] of TRI3_4075) out(ctx, y, reduceGate([p(ctx, a), p(ctx, b), p(ctx, c)], 'or'), d);
      return true;
    case '7413':
    case '7418':
    case '7420':
    case '7421': {
      const op = chipId === '7421' ? 'and' : 'nand';
      for (const [a, b, c, g, y] of DUAL4_STD) out(ctx, y, reduceGate([p(ctx, a), p(ctx, b), p(ctx, c), p(ctx, g)], op), d);
      return true;
    }
    case '7430': {
      const vals = [1, 2, 3, 4, 5, 6, 11, 12].map((pn) => p(ctx, pn));
      out(ctx, 8, reduceGate(vals, 'nand'), d);
      return true;
    }

    // --- AOI / AO complex ---
    case '7451':
      out(ctx, 6, logicNot(logicOr(logicAnd(p(ctx, 2), p(ctx, 3)), logicAnd(p(ctx, 4), p(ctx, 5)))), d);
      out(ctx, 8, logicNot(logicOr(logicAnd(p(ctx, 1), p(ctx, 13)), logicAnd(p(ctx, 9), p(ctx, 10)))), d);
      return true;
    case '7454':
      out(
        ctx,
        8,
        logicNot(
          logicOr(
            logicOr(logicAnd(p(ctx, 1), p(ctx, 13)), logicAnd(p(ctx, 2), p(ctx, 3))),
            logicOr(logicAnd(p(ctx, 4), p(ctx, 5)), logicAnd(p(ctx, 9), p(ctx, 10)))
          )
        ),
        d
      );
      return true;
    case '7458':
      out(ctx, 6, logicOr(logicAnd(p(ctx, 2), p(ctx, 3)), logicAnd(p(ctx, 4), p(ctx, 5))), d);
      out(
        ctx,
        8,
        logicOr(
          logicAnd(logicAnd(p(ctx, 1), p(ctx, 13)), p(ctx, 12)),
          logicAnd(logicAnd(p(ctx, 11), p(ctx, 10)), p(ctx, 9))
        ),
        d
      );
      return true;
    case '7464':
      out(
        ctx,
        8,
        logicNot(
          logicOr(
            logicOr(logicAnd(p(ctx, 2), p(ctx, 3)), logicAnd(logicAnd(p(ctx, 4), p(ctx, 5)), p(ctx, 6))),
            logicOr(
              logicAnd(p(ctx, 9), p(ctx, 10)),
              logicAnd(logicAnd(p(ctx, 11), p(ctx, 12)), logicAnd(p(ctx, 13), p(ctx, 1)))
            )
          )
        ),
        d
      );
      return true;

    // --- Buffers & Transceivers ---
    case '74125': {
      const pairs: Array<[number, number, number]> = [[1, 2, 3], [4, 5, 6], [10, 9, 8], [13, 12, 11]];
      for (const [oe, a, y] of pairs) {
        out(ctx, y, p(ctx, oe) === BIT_ZERO ? p(ctx, a) : BIT_Z, d);
      }
      return true;
    }
    case '74240':
    case '74241':
    case '74244': {
      const g1En = p(ctx, 1) === BIT_ZERO;
      const g2En = chipId === '74241' ? p(ctx, 19) === BIT_ONE : p(ctx, 19) === BIT_ZERO;
      const inv = chipId === '74240';
      const b1: Array<[number, number]> = [[2, 18], [4, 16], [6, 14], [8, 12]];
      const b2: Array<[number, number]> = [[11, 9], [13, 7], [15, 5], [17, 3]];
      for (const [a, y] of b1) out(ctx, y, g1En ? (inv ? logicNot(p(ctx, a)) : p(ctx, a)) : BIT_Z, d);
      for (const [a, y] of b2) out(ctx, y, g2En ? (inv ? logicNot(p(ctx, a)) : p(ctx, a)) : BIT_Z, d);
      return true;
    }
    case '74365': {
      const en = p(ctx, 1) === BIT_ZERO && p(ctx, 15) === BIT_ZERO;
      const pairs: Array<[number, number]> = [[2, 3], [4, 5], [6, 7], [10, 9], [12, 11], [14, 13]];
      for (const [a, y] of pairs) out(ctx, y, en ? p(ctx, a) : BIT_Z, d);
      return true;
    }
    case '74541': {
      const en = p(ctx, 1) === BIT_ZERO && p(ctx, 19) === BIT_ZERO;
      for (let i = 0; i < 8; i++) out(ctx, 18 - i, en ? p(ctx, 2 + i) : BIT_Z, d);
      return true;
    }
    case '74245':
    case '74640': {
      const dirAtoB = p(ctx, 1) === BIT_ONE;
      const oe = p(ctx, 19) === BIT_ZERO;
      const inv = chipId === '74640';
      for (let i = 0; i < 8; i++) {
        const aPin = 2 + i;
        const bPin = 18 - i;
        if (!oe) {
          out(ctx, aPin, BIT_Z, d);
          out(ctx, bPin, BIT_Z, d);
        } else if (dirAtoB) {
          out(ctx, aPin, BIT_Z, d);
          out(ctx, bPin, inv ? logicNot(p(ctx, aPin)) : p(ctx, aPin), d);
        } else {
          out(ctx, bPin, BIT_Z, d);
          out(ctx, aPin, inv ? logicNot(p(ctx, bPin)) : p(ctx, bPin), d);
        }
      }
      return true;
    }

    // --- Decoders / Encoders / Muxes ---
    case '7442':
    case '7443':
    case '7444': {
      let val = readNibble(ctx, [15, 14, 13, 12]);
      const outPins = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11];
      if (val < 0) {
        for (const op of outPins) out(ctx, op, BIT_Z, d);
        return true;
      }
      if (chipId === '7443') val -= 3;
      else if (chipId === '7444') {
        const g = val;
        const bin = g ^ (g >> 1) ^ (g >> 2) ^ (g >> 3);
        val = bin - 3;
      }
      for (let i = 0; i < 10; i++) out(ctx, outPins[i], i === val ? BIT_ZERO : BIT_ONE, d);
      return true;
    }
    case '7447':
      eval7447Decoder(ctx, spec);
      return true;
    case '74138': {
      const a = toBitNum(p(ctx, 1));
      const b = toBitNum(p(ctx, 2));
      const c = toBitNum(p(ctx, 3));
      const en = p(ctx, 6) === BIT_ONE && p(ctx, 4) === BIT_ZERO && p(ctx, 5) === BIT_ZERO;
      const outPins = [15, 14, 13, 12, 11, 10, 9, 7];
      const sel = a >= 0 && b >= 0 && c >= 0 ? a | (b << 1) | (c << 2) : -1;
      for (let i = 0; i < 8; i++) {
        out(ctx, outPins[i], en && sel === i ? BIT_ZERO : BIT_ONE, d);
      }
      return true;
    }
    case '74139': {
      const halves: Array<[number, number, number, number[]]> = [
        [1, 2, 3, [4, 5, 6, 7]],
        [15, 14, 13, [12, 11, 10, 9]]
      ];
      for (const [g, a, b, ys] of halves) {
        const en = p(ctx, g) === BIT_ZERO;
        const ab = toBitNum(p(ctx, a));
        const bb = toBitNum(p(ctx, b));
        const sel = ab >= 0 && bb >= 0 ? ab | (bb << 1) : -1;
        for (let i = 0; i < 4; i++) out(ctx, ys[i], en && sel === i ? BIT_ZERO : BIT_ONE, d);
      }
      return true;
    }
    case '74148': {
      const ei = p(ctx, 5) === BIT_ZERO;
      const inPins = [10, 11, 12, 13, 1, 2, 3, 4];
      if (!ei) {
        out(ctx, 6, BIT_ONE, d);
        out(ctx, 7, BIT_ONE, d);
        out(ctx, 9, BIT_ONE, d);
        out(ctx, 14, BIT_ONE, d);
        out(ctx, 15, BIT_ONE, d);
        return true;
      }
      let found = -1;
      for (let i = 7; i >= 0; i--) {
        if (p(ctx, inPins[i]) === BIT_ZERO) {
          found = i;
          break;
        }
      }
      if (found < 0) {
        out(ctx, 6, BIT_ONE, d);
        out(ctx, 7, BIT_ONE, d);
        out(ctx, 9, BIT_ONE, d);
        out(ctx, 14, BIT_ONE, d);
        out(ctx, 15, BIT_ZERO, d);
      } else {
        out(ctx, 9, (found & 1) !== 0 ? BIT_ZERO : BIT_ONE, d);
        out(ctx, 7, (found & 2) !== 0 ? BIT_ZERO : BIT_ONE, d);
        out(ctx, 6, (found & 4) !== 0 ? BIT_ZERO : BIT_ONE, d);
        out(ctx, 14, BIT_ZERO, d);
        out(ctx, 15, BIT_ONE, d);
      }
      return true;
    }
    case '74151': {
      const en = p(ctx, 7) === BIT_ZERO;
      if (!en) {
        out(ctx, 5, BIT_ZERO, d);
        out(ctx, 6, BIT_ONE, d);
        return true;
      }
      const a = toBitNum(p(ctx, 11));
      const b = toBitNum(p(ctx, 10));
      const c = toBitNum(p(ctx, 9));
      const sel = a >= 0 && b >= 0 && c >= 0 ? a | (b << 1) | (c << 2) : -1;
      const dPins = [4, 3, 2, 1, 15, 14, 13, 12];
      const y = sel >= 0 ? p(ctx, dPins[sel]) : BIT_E;
      out(ctx, 5, y, d);
      out(ctx, 6, logicNot(y), d);
      return true;
    }
    case '74153': {
      const s0 = toBitNum(p(ctx, 14));
      const s1 = toBitNum(p(ctx, 2));
      const sel = s0 >= 0 && s1 >= 0 ? s0 | (s1 << 1) : -1;
      const banks: Array<[number, number[], number]> = [
        [1, [6, 5, 4, 3], 7],
        [15, [10, 11, 12, 13], 9]
      ];
      for (const [en, ds, y] of banks) {
        if (p(ctx, en) !== BIT_ZERO) out(ctx, y, BIT_ZERO, d);
        else out(ctx, y, sel >= 0 ? p(ctx, ds[sel]) : BIT_E, d);
      }
      return true;
    }
    case '74157':
    case '74158':
    case '74257': {
      const en = p(ctx, 15) === BIT_ZERO;
      const sel = p(ctx, 1);
      const tri = chipId === '74257';
      const inv = chipId === '74158';
      const chans: Array<[number, number, number]> = [[2, 3, 4], [5, 6, 7], [11, 10, 9], [14, 13, 12]];
      for (const [a, b, y] of chans) {
        if (!en) {
          out(ctx, y, tri ? BIT_Z : inv ? BIT_ONE : BIT_ZERO, d);
        } else {
          const picked = sel === BIT_ONE ? p(ctx, b) : sel === BIT_ZERO ? p(ctx, a) : BIT_E;
          out(ctx, y, inv ? logicNot(picked) : picked, d);
        }
      }
      return true;
    }

    // --- Arithmetic & Comparators ---
    case '7485': {
      const a = readNibble(ctx, [10, 12, 13, 15]);
      const b = readNibble(ctx, [9, 11, 14, 1]);
      if (a < 0 || b < 0) {
        out(ctx, 7, BIT_E, d);
        out(ctx, 6, BIT_E, d);
        out(ctx, 5, BIT_E, d);
        return true;
      }
      let gt = a > b;
      let lt = a < b;
      let eq = false;
      if (a === b) {
        const igt = p(ctx, 4) === BIT_ONE;
        const ieq = p(ctx, 3) === BIT_ONE;
        const ilt = p(ctx, 2) === BIT_ONE;
        if (ieq) eq = true;
        else if (igt && !ilt) gt = true;
        else if (ilt && !igt) lt = true;
      }
      out(ctx, 7, gt ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 6, eq ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 5, lt ? BIT_ONE : BIT_ZERO, d);
      return true;
    }
    case '7487': {
      const B = p(ctx, 8);
      const C = p(ctx, 1);
      const pairs: Array<[number, number]> = [[2, 3], [5, 6], [10, 9], [13, 12]];
      for (const [a, y] of pairs) {
        if (B === BIT_ONE) out(ctx, y, logicNot(C), d);
        else if (B === BIT_ZERO && C === BIT_ONE) out(ctx, y, p(ctx, a), d);
        else if (B === BIT_ZERO && C === BIT_ZERO) out(ctx, y, logicNot(p(ctx, a)), d);
        else out(ctx, y, BIT_E, d);
      }
      return true;
    }
    case '74688': {
      const en = p(ctx, 1) === BIT_ZERO;
      if (!en) {
        out(ctx, 19, BIT_ONE, d);
        return true;
      }
      let eq = true;
      for (let i = 0; i < 4; i++) {
        if (p(ctx, 2 + i * 2) !== p(ctx, 3 + i * 2)) eq = false;
        if (p(ctx, 11 + i * 2) !== p(ctx, 12 + i * 2)) eq = false;
      }
      out(ctx, 19, eq ? BIT_ZERO : BIT_ONE, d);
      return true;
    }
    case '74283': {
      const a = readNibble(ctx, [5, 3, 14, 12]);
      const b = readNibble(ctx, [6, 2, 15, 11]);
      const cin = toBitNum(p(ctx, 7));
      if (a < 0 || b < 0 || cin < 0) {
        for (const op of [1, 4, 9, 10, 13]) out(ctx, op, BIT_E, d);
        return true;
      }
      const sum = a + b + cin;
      writeNibble(ctx, [4, 1, 13, 10], sum & 0xf, d);
      out(ctx, 9, (sum & 0x10) !== 0 ? BIT_ONE : BIT_ZERO, d);
      return true;
    }
    case '74181':
      eval74181Alu(ctx, d);
      return true;
    case '74381':
      eval74381Alu(ctx, d);
      return true;
    case '74182': {
      const ci = p(ctx, 13);
      const gPins = [3, 1, 14, 5]; // active low G0..G3
      const pPins = [4, 2, 15, 6]; // active low P0..P3
      const g = gPins.map((pn) => toBitNum(logicNot(p(ctx, pn))));
      const pp = pPins.map((pn) => toBitNum(logicNot(p(ctx, pn))));
      const c0 = toBitNum(ci);
      if (g.some((x) => x < 0) || pp.some((x) => x < 0) || c0 < 0) {
        for (const op of [7, 9, 10, 11, 12]) out(ctx, op, BIT_E, d);
        return true;
      }
      const c1 = g[0] | (pp[0] & c0);
      const c2 = g[1] | (pp[1] & c1);
      const c3 = g[2] | (pp[2] & c2);
      const nPOut = (pp[0] & pp[1] & pp[2] & pp[3]) ? 0 : 1;
      const gGroup = g[3] | (pp[3] & g[2]) | (pp[3] & pp[2] & g[1]) | (pp[3] & pp[2] & pp[1] & g[0]);
      out(ctx, 12, c1 ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 11, c2 ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 9, c3 ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 7, nPOut ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 10, gGroup ? BIT_ZERO : BIT_ONE, d);
      return true;
    }

    // --- Flip-Flops & Registers ---
    case '7474': {
      const units: Array<[number, number, number, number, number, number, string]> = [
        [1, 4, 3, 2, 5, 6, 'ff1'],
        [13, 10, 11, 12, 9, 8, 'ff2']
      ];
      for (const [nClr, nPre, clk, dp, qPin, nqPin, k] of units) {
        const s = ctx.getState<{ q: LogicValue }>(k, () => ({ q: BIT_ZERO }));
        const trig = updateEdge(ctx, k, clk, 'rising');
        const clr = p(ctx, nClr) === BIT_ZERO;
        const pre = p(ctx, nPre) === BIT_ZERO;
        if (clr && pre) {
          out(ctx, qPin, BIT_Z, d);
          out(ctx, nqPin, BIT_E, d);
          continue;
        }
        if (clr) s.q = BIT_ZERO;
        else if (pre) s.q = BIT_ONE;
        else if (trig && isFullyDefined(p(ctx, dp))) s.q = p(ctx, dp);
        out(ctx, qPin, s.q, d);
        out(ctx, nqPin, logicNot(s.q), d);
      }
      return true;
    }
    case '7476':
    case '74107': {
      const units: Array<[number, number, number, number, number, number, number, string]> =
        chipId === '7476'
          ? [
              [3, 2, 1, 4, 16, 15, 14, 'jk1'],
              [8, 7, 6, 9, 12, 11, 10, 'jk2']
            ]
          : [
              [13, -1, 12, 1, 4, 3, 2, 'jk1'],
              [10, -1, 9, 8, 11, 5, 6, 'jk2']
            ];
      for (const [nClr, nPre, clk, jp, kp, qPin, nqPin, k] of units) {
        const s = ctx.getState<{ q: LogicValue }>(k, () => ({ q: BIT_ZERO }));
        const trig = updateEdge(ctx, k, clk, 'falling');
        const clr = p(ctx, nClr) === BIT_ZERO;
        const pre = nPre > 0 && p(ctx, nPre) === BIT_ZERO;
        if (clr) s.q = BIT_ZERO;
        else if (pre) s.q = BIT_ONE;
        else if (trig) {
          const jv = p(ctx, jp);
          const kv = p(ctx, kp);
          if (jv === BIT_ONE && kv === BIT_ZERO) s.q = BIT_ONE;
          else if (jv === BIT_ZERO && kv === BIT_ONE) s.q = BIT_ZERO;
          else if (jv === BIT_ONE && kv === BIT_ONE) s.q = logicNot(s.q);
        }
        out(ctx, qPin, s.q, d);
        out(ctx, nqPin, logicNot(s.q), d);
      }
      return true;
    }
    case '74123': {
      const rext = Math.max(2000, Number(inst.params['1Rext'] ?? 10) * 1000);
      const cext = Math.max(1e-8, Number(inst.params['1Cext'] ?? 100000) * 1e-12);
      const tWidth = Math.max(0.01, 0.45 * rext * cext);
      const units: Array<[number, number, number, number, number, string]> = [
        [1, 2, 3, 13, 4, 'm1'],
        [9, 10, 11, 5, 12, 'm2']
      ];
      for (const [na, b, nrd, qPin, nqPin, k] of units) {
        const s = ctx.getState<{ until: number; pA: LogicValue; pB: LogicValue }>(k, () => ({
          until: -1,
          pA: BIT_ONE,
          pB: BIT_ZERO
        }));
        const aV = p(ctx, na);
        const bV = p(ctx, b);
        const fallA = s.pA === BIT_ONE && aV === BIT_ZERO && bV === BIT_ONE;
        const riseB = s.pB === BIT_ZERO && bV === BIT_ONE && aV === BIT_ZERO;
        s.pA = aV;
        s.pB = bV;
        if (p(ctx, nrd) === BIT_ZERO) s.until = -1;
        else if (fallA || riseB) s.until = ctx.simTimeSec + tWidth;
        const active = ctx.simTimeSec < s.until;
        out(ctx, qPin, active ? BIT_ONE : BIT_ZERO, d);
        out(ctx, nqPin, active ? BIT_ZERO : BIT_ONE, d);
      }
      return true;
    }
    case '74173': {
      const s = ctx.getState<{ reg: LogicValue[] }>('r173', () => ({ reg: [BIT_ZERO, BIT_ZERO, BIT_ZERO, BIT_ZERO] }));
      const trig = updateEdge(ctx, '173', 7, 'rising');
      if (p(ctx, 15) === BIT_ONE) s.reg = [BIT_ZERO, BIT_ZERO, BIT_ZERO, BIT_ZERO];
      else if (trig && p(ctx, 9) === BIT_ZERO && p(ctx, 10) === BIT_ZERO) {
        s.reg = [14, 13, 12, 11].map((pn) => p(ctx, pn));
      }
      const outEn = p(ctx, 1) === BIT_ZERO && p(ctx, 2) === BIT_ZERO;
      [3, 4, 5, 6].forEach((qp, idx) => out(ctx, qp, outEn ? s.reg[idx] : BIT_Z, d));
      return true;
    }
    case '74175': {
      const s = ctx.getState<{ reg: LogicValue[] }>('r175', () => ({ reg: [BIT_ZERO, BIT_ZERO, BIT_ZERO, BIT_ZERO] }));
      const trig = updateEdge(ctx, '175', 9, 'rising');
      if (p(ctx, 1) === BIT_ZERO) s.reg = [BIT_ZERO, BIT_ZERO, BIT_ZERO, BIT_ZERO];
      else if (trig) s.reg = [4, 5, 12, 13].map((pn) => p(ctx, pn));
      const qPairs: Array<[number, number]> = [[2, 3], [7, 6], [10, 11], [15, 14]];
      qPairs.forEach(([qP, nqP], idx) => {
        out(ctx, qP, s.reg[idx], d);
        out(ctx, nqP, logicNot(s.reg[idx]), d);
      });
      return true;
    }
    case '74259': {
      const s = ctx.getState<{ q: LogicValue[] }>('r259', () => ({ q: Array(8).fill(BIT_ZERO) }));
      const mr = p(ctx, 15) === BIT_ZERO;
      const le = p(ctx, 14) === BIT_ZERO;
      const a0 = toBitNum(p(ctx, 1));
      const a1 = toBitNum(p(ctx, 2));
      const a2 = toBitNum(p(ctx, 3));
      const addr = a0 >= 0 && a1 >= 0 && a2 >= 0 ? a0 | (a1 << 1) | (a2 << 2) : -1;
      if (mr && !le) s.q.fill(BIT_ZERO);
      else if (mr && le && addr >= 0) { s.q.fill(BIT_ZERO); s.q[addr] = p(ctx, 13); }
      else if (!mr && le && addr >= 0) { s.q[addr] = p(ctx, 13); }
      [4, 5, 6, 7, 9, 10, 11, 12].forEach((qp, idx) => out(ctx, qp, s.q[idx], d));
      return true;
    }
    case '74273':
    case '74374':
    case '74377': {
      const s = ctx.getState<{ reg: LogicValue[] }>(`oct_${chipId}`, () => ({ reg: Array(8).fill(BIT_ZERO) }));
      const trig = updateEdge(ctx, chipId, 11, 'rising');
      const dPins = [3, 4, 7, 8, 13, 14, 17, 18];
      const qPins = [2, 5, 6, 9, 12, 15, 16, 19];
      if (chipId === '74273' && p(ctx, 1) === BIT_ZERO) {
        s.reg.fill(BIT_ZERO);
      } else if (trig && (chipId !== '74377' || p(ctx, 1) === BIT_ZERO)) {
        s.reg = dPins.map((pn) => p(ctx, pn));
      }
      const oe = chipId !== '74374' || p(ctx, 1) === BIT_ZERO;
      qPins.forEach((qp, idx) => out(ctx, qp, oe ? s.reg[idx] : BIT_Z, d));
      return true;
    }
    case '74670': {
      const s = ctx.getState<{ mem: number[] }>('rf670', () => ({ mem: [0, 0, 0, 0] }));
      const wa0 = toBitNum(p(ctx, 14));
      const wa1 = toBitNum(p(ctx, 13));
      const ra0 = toBitNum(p(ctx, 5));
      const ra1 = toBitNum(p(ctx, 4));
      if (p(ctx, 12) === BIT_ZERO && wa0 >= 0 && wa1 >= 0) {
        const wData = readNibble(ctx, [15, 1, 2, 3]);
        if (wData >= 0) s.mem[wa0 | (wa1 << 1)] = wData;
      }
      if (p(ctx, 11) !== BIT_ZERO) {
        for (const qp of [10, 9, 7, 6]) out(ctx, qp, BIT_Z, d);
      } else if (ra0 >= 0 && ra1 >= 0) {
        writeNibble(ctx, [10, 9, 7, 6], s.mem[ra0 | (ra1 << 1)], d);
      }
      return true;
    }

    // --- Counters & Shift Registers ---
    case '7493': {
      const s = ctx.getState<{ q: number }>('c93', () => ({ q: 0 }));
      const fA = updateEdge(ctx, '93a', 14, 'falling');
      const fB = updateEdge(ctx, '93b', 1, 'falling');
      if (p(ctx, 2) === BIT_ONE && p(ctx, 3) === BIT_ONE) s.q = 0;
      else {
        if (fA) s.q ^= 1;
        if (fB) s.q = (s.q & 1) | (((((s.q >> 1) + 1) & 7) << 1));
      }
      writeNibble(ctx, [12, 9, 8, 11], s.q, d);
      return true;
    }
    case '74161':
    case '74163': {
      const s = ctx.getState<{ q: number }>(`c_${chipId}`, () => ({ q: 0 }));
      const trig = updateEdge(ctx, chipId, 2, 'rising');
      const nClr = p(ctx, 1) === BIT_ZERO;
      if (chipId === '74161' && nClr) {
        s.q = 0;
      } else if (trig) {
        if (chipId === '74163' && nClr) s.q = 0;
        else if (p(ctx, 9) === BIT_ZERO) {
          const loadV = readNibble(ctx, [3, 4, 5, 6]);
          if (loadV >= 0) s.q = loadV;
        } else if (p(ctx, 7) === BIT_ONE && p(ctx, 10) === BIT_ONE) {
          s.q = (s.q + 1) & 0xf;
        }
      }
      writeNibble(ctx, [14, 13, 12, 11], s.q, d);
      out(ctx, 15, s.q === 15 && p(ctx, 10) === BIT_ONE ? BIT_ONE : BIT_ZERO, d);
      return true;
    }
    case '74190': {
      const s = ctx.getState<{ q: number }>('c190', () => ({ q: 0 }));
      const trig = updateEdge(ctx, '190', 14, 'rising');
      const dn = p(ctx, 5) === BIT_ONE;
      if (p(ctx, 11) === BIT_ZERO) {
        const loadV = readNibble(ctx, [15, 1, 10, 9]);
        if (loadV >= 0) s.q = loadV % 10;
      } else if (trig && p(ctx, 4) === BIT_ZERO) {
        s.q = dn ? (s.q === 0 ? 9 : s.q - 1) : (s.q + 1) % 10;
      }
      writeNibble(ctx, [3, 2, 6, 7], s.q, d);
      const tc = dn ? s.q === 0 : s.q === 9;
      out(ctx, 12, tc ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 13, tc && p(ctx, 4) === BIT_ZERO && p(ctx, 14) === BIT_ZERO ? BIT_ZERO : BIT_ONE, d);
      return true;
    }
    case '74192':
    case '74193': {
      const mod = chipId === '74192' ? 10 : 16;
      const s = ctx.getState<{ q: number }>(`c_${chipId}`, () => ({ q: 0 }));
      const upR = updateEdge(ctx, `${chipId}u`, 5, 'rising');
      const dnR = updateEdge(ctx, `${chipId}d`, 4, 'rising');
      if (p(ctx, 14) === BIT_ONE) s.q = 0;
      else if (p(ctx, 11) === BIT_ZERO) {
        const lv = readNibble(ctx, [15, 1, 10, 9]);
        if (lv >= 0) s.q = lv % mod;
      } else {
        if (upR && p(ctx, 4) === BIT_ONE) s.q = (s.q + 1) % mod;
        else if (dnR && p(ctx, 5) === BIT_ONE) s.q = (s.q + mod - 1) % mod;
      }
      writeNibble(ctx, [3, 2, 6, 7], s.q, d);
      out(ctx, 12, s.q === mod - 1 && p(ctx, 5) === BIT_ZERO ? BIT_ZERO : BIT_ONE, d);
      out(ctx, 13, s.q === 0 && p(ctx, 4) === BIT_ZERO ? BIT_ZERO : BIT_ONE, d);
      return true;
    }
    case '74390':
    case '74393': {
      const units = chipId === '74390' ? [[1, 4, 2, 3, 5, 6, 7, 'a'], [15, 12, 14, 13, 11, 10, 9, 'b']] as const
        : [[1, -1, 2, 3, 4, 5, 6, 'a'], [13, -1, 12, 11, 10, 9, 8, 'b']] as const;
      for (const [cpa, cpb, mr, qa, qb, qc, qd, k] of units) {
        const s = ctx.getState<{ q: number }>(`${chipId}_${k}`, () => ({ q: 0 }));
        const fA = updateEdge(ctx, `${chipId}${k}a`, cpa, 'falling');
        const fB = cpb > 0 ? updateEdge(ctx, `${chipId}${k}b`, cpb, 'falling') : false;
        if (p(ctx, mr) === BIT_ONE) s.q = 0;
        else if (chipId === '74393') {
          if (fA) s.q = (s.q + 1) & 0xf;
        } else {
          if (fA) s.q ^= 1;
          if (fB) {
            const hi = ((s.q >> 1) + 1) % 5;
            s.q = (s.q & 1) | (hi << 1);
          }
        }
        writeNibble(ctx, [qa, qb, qc, qd], s.q, d);
      }
      return true;
    }
    case '744017': {
      const s = ctx.getState<{ c: number }>('c4017', () => ({ c: 0 }));
      const cp0R = updateEdge(ctx, '4017_0', 14, 'rising');
      const cp1F = updateEdge(ctx, '4017_1', 13, 'falling');
      if (p(ctx, 15) === BIT_ONE) s.c = 0;
      else if ((cp0R && p(ctx, 13) === BIT_ZERO) || (cp1F && p(ctx, 14) === BIT_ONE)) {
        s.c = (s.c + 1) % 10;
      }
      const qPins = [3, 2, 4, 7, 10, 1, 5, 6, 9, 11];
      for (let i = 0; i < 10; i++) out(ctx, qPins[i], i === s.c ? BIT_ONE : BIT_ZERO, d);
      out(ctx, 12, s.c < 5 ? BIT_ONE : BIT_ZERO, d);
      return true;
    }
    case '744060': {
      const s = ctx.getState<{ q: number }>('c4060', () => ({ q: 0 }));
      const f = updateEdge(ctx, '4060', 11, 'falling');
      if (p(ctx, 12) === BIT_ONE) s.q = 0;
      else if (f) s.q = (s.q + 1) & 0x3fff;
      const map: Array<[number, number]> = [[7, 3], [5, 4], [4, 5], [6, 6], [14, 7], [13, 8], [15, 9], [1, 11], [2, 12], [3, 13]];
      for (const [qp, bitIdx] of map) out(ctx, qp, ((s.q >> bitIdx) & 1) !== 0 ? BIT_ONE : BIT_ZERO, d);
      return true;
    }
    case '74164': {
      const s = ctx.getState<{ r: LogicValue[] }>('s164', () => ({ r: Array(8).fill(BIT_ZERO) }));
      const trig = updateEdge(ctx, '164', 8, 'rising');
      if (p(ctx, 9) === BIT_ZERO) s.r.fill(BIT_ZERO);
      else if (trig) {
        const bit = logicAnd(p(ctx, 1), p(ctx, 2));
        s.r = [bit, ...s.r.slice(0, 7)];
      }
      [3, 4, 5, 6, 10, 11, 12, 13].forEach((qp, idx) => out(ctx, qp, s.r[idx], d));
      return true;
    }
    case '74165': {
      const s = ctx.getState<{ r: LogicValue[] }>('s165', () => ({ r: Array(8).fill(BIT_ZERO) }));
      const trig = updateEdge(ctx, '165', 2, 'rising');
      if (p(ctx, 1) === BIT_ZERO) {
        s.r = [11, 12, 13, 14, 3, 4, 5, 6].map((pn) => p(ctx, pn));
      } else if (trig && p(ctx, 15) !== BIT_ONE) {
        s.r = [p(ctx, 10), ...s.r.slice(0, 7)];
      }
      out(ctx, 9, s.r[7], d);
      out(ctx, 7, logicNot(s.r[7]), d);
      return true;
    }
    case '74166': {
      const s = ctx.getState<{ r: LogicValue[] }>('s166', () => ({ r: Array(8).fill(BIT_ZERO) }));
      const trig = updateEdge(ctx, '166', 7, 'rising');
      if (p(ctx, 9) === BIT_ZERO) s.r.fill(BIT_ZERO);
      else if (trig && p(ctx, 6) !== BIT_ONE) {
        if (p(ctx, 15) === BIT_ZERO) s.r = [2, 3, 4, 5, 10, 11, 12, 14].map((pn) => p(ctx, pn));
        else s.r = [p(ctx, 1), ...s.r.slice(0, 7)];
      }
      out(ctx, 13, s.r[7], d);
      return true;
    }
    case '74194': {
      const s = ctx.getState<{ r: LogicValue[] }>('s194', () => ({ r: Array(4).fill(BIT_ZERO) }));
      const trig = updateEdge(ctx, '194', 11, 'rising');
      if (p(ctx, 1) === BIT_ZERO) s.r.fill(BIT_ZERO);
      else if (trig) {
        const s0 = p(ctx, 9) === BIT_ONE ? 1 : 0;
        const s1 = p(ctx, 10) === BIT_ONE ? 2 : 0;
        const mode = s0 | s1;
        if (mode === 3) s.r = [3, 4, 5, 6].map((pn) => p(ctx, pn));
        else if (mode === 1) s.r = [p(ctx, 2), s.r[0], s.r[1], s.r[2]];
        else if (mode === 2) s.r = [s.r[1], s.r[2], s.r[3], p(ctx, 7)];
      }
      [15, 14, 13, 12].forEach((qp, idx) => out(ctx, qp, s.r[idx], d));
      return true;
    }
    case '74299': {
      const s = ctx.getState<{ r: LogicValue[] }>('s299', () => ({ r: Array(8).fill(BIT_ZERO) }));
      const trig = updateEdge(ctx, '299', 12, 'rising');
      const s0 = p(ctx, 1) === BIT_ONE ? 1 : 0;
      const s1 = p(ctx, 19) === BIT_ONE ? 2 : 0;
      const mode = s0 | s1;
      const ioPins = [7, 13, 6, 14, 5, 15, 4, 16];
      if (p(ctx, 9) === BIT_ZERO) s.r.fill(BIT_ZERO);
      else if (trig) {
        if (mode === 3) s.r = ioPins.map((pn) => p(ctx, pn));
        else if (mode === 1) s.r = [p(ctx, 11), ...s.r.slice(0, 7)];
        else if (mode === 2) s.r = [...s.r.slice(1), p(ctx, 18)];
      }
      out(ctx, 8, s.r[0], d);
      out(ctx, 17, s.r[7], d);
      const oe = mode !== 3 && p(ctx, 2) === BIT_ZERO && p(ctx, 3) === BIT_ZERO;
      ioPins.forEach((qp, idx) => out(ctx, qp, oe ? s.r[idx] : BIT_Z, d));
      return true;
    }
    case '74594':
    case '74595': {
      const s = ctx.getState<{ shift: LogicValue[]; latch: LogicValue[] }>(`s_${chipId}`, () => ({
        shift: Array(8).fill(BIT_ZERO),
        latch: Array(8).fill(BIT_ZERO)
      }));
      const srTrig = updateEdge(ctx, `${chipId}sr`, 11, 'rising');
      const rTrig = updateEdge(ctx, `${chipId}r`, 12, 'rising');
      if (p(ctx, 10) === BIT_ZERO) s.shift.fill(BIT_ZERO);
      else if (srTrig) s.shift = [p(ctx, 14), ...s.shift.slice(0, 7)];

      if (chipId === '74594' && p(ctx, 13) === BIT_ZERO) s.latch.fill(BIT_ZERO);
      else if (rTrig) s.latch = [...s.shift];

      const oe = chipId === '74594' || p(ctx, 13) === BIT_ZERO;
      out(ctx, 9, s.shift[7], d);
      [15, 1, 2, 3, 4, 5, 6, 7].forEach((qp, idx) => out(ctx, qp, oe ? s.latch[idx] : BIT_Z, d));
      return true;
    }
    case '744094': {
      const s = ctx.getState<{ shift: LogicValue[]; latch: LogicValue[] }>('s4094', () => ({
        shift: Array(8).fill(BIT_ZERO),
        latch: Array(8).fill(BIT_ZERO)
      }));
      const curClk = p(ctx, 3);
      const rising = updateEdge(ctx, '4094r', 3, 'rising');
      const falling = updateEdge(ctx, '4094f', 3, 'falling');
      if (rising) {
        s.shift = [p(ctx, 2), ...s.shift.slice(0, 7)];
        if (p(ctx, 1) === BIT_ONE) s.latch = [...s.shift];
      } else if (p(ctx, 1) === BIT_ONE && curClk === BIT_ONE) {
        s.latch = [...s.shift];
      }
      if (falling) out(ctx, 10, s.shift[7], d);
      out(ctx, 9, s.shift[7], d);
      const oe = p(ctx, 15) === BIT_ONE;
      [4, 5, 6, 7, 14, 13, 12, 11].forEach((qp, idx) => out(ctx, qp, oe ? s.latch[idx] : BIT_Z, d));
      return true;
    }

    default:
      return false;
  }
}
