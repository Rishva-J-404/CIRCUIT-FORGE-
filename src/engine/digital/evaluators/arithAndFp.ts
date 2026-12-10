import { ComponentInstance } from '@/core/types';
import {
  BIT_E,
  BIT_ONE,
  BIT_Z,
  BIT_ZERO,
  errorValue,
  getBit,
  isFullyDefined,
  knownValue,
  logicNot,
  LogicValue,
  makeLogicValue,
  setBit,
  toSignedBigInt,
  unknownValue,
  widthMask
} from '../LogicValue';
import { EvalContext } from './coreLogic';

function getWidth(inst: ComponentInstance, key = 'width', fallback = 8): number {
  const n = Number(inst.params[key]);
  return Number.isFinite(n) && n >= 1 ? Math.min(64, Math.floor(n)) : fallback;
}

function addRipple(width: number, a: LogicValue, b: LogicValue, cIn: LogicValue): { sum: LogicValue; cOut: LogicValue } {
  const c0 = cIn === BIT_Z || cIn.width === 0 ? BIT_ZERO : cIn;
  if (isFullyDefined(a) && isFullyDefined(b) && isFullyDefined(c0)) {
    const res = (a.value & widthMask(width)) + (b.value & widthMask(width)) + c0.value;
    const carry = (res >> BigInt(width)) & 1n;
    return {
      sum: knownValue(width, res),
      cOut: carry !== 0n ? BIT_ONE : BIT_ZERO
    };
  }

  let sum = knownValue(width, 0n);
  let carry = c0;
  for (let i = 0; i < width; i++) {
    const ba = getBit(a, i);
    const bb = getBit(b, i);
    if (!isFullyDefined(ba) || !isFullyDefined(bb) || !isFullyDefined(carry)) {
      const fill = ba === BIT_E || bb === BIT_E || carry === BIT_E ? BIT_E : BIT_Z;
      for (let j = i; j < width; j++) sum = setBit(sum, j, fill);
      return { sum, cOut: fill };
    }
    const s = Number(ba.value) + Number(bb.value) + Number(carry.value);
    sum = setBit(sum, i, (s & 1) !== 0 ? BIT_ONE : BIT_ZERO);
    carry = s >= 2 ? BIT_ONE : BIT_ZERO;
  }
  return { sum, cOut: carry };
}

function encodeMiniFloat8(val: number): number {
  if (Number.isNaN(val)) return 0x7f;
  const sign = Object.is(val, -0) || val < 0 ? 0x80 : 0;
  const abs = Math.abs(val);
  if (abs === 0) return sign;
  if (!Number.isFinite(abs) || abs >= 256) return sign | 0x78;
  if (abs <= Math.pow(2, -10)) return sign;
  const exp = Math.floor(Math.log2(abs));
  if (exp < -6) {
    const mant = Math.round(abs / Math.pow(2, -9));
    return sign | Math.min(7, mant);
  }
  const biased = exp + 7;
  const mant = Math.round((abs / Math.pow(2, exp) - 1) * 8);
  if (mant >= 8) return sign | ((biased + 1) << 3);
  return sign | (biased << 3) | mant;
}

function decodeMiniFloat8(bits: number): number {
  const sign = (bits & 0x80) !== 0 ? -1 : 1;
  const exp = (bits >> 3) & 0x0f;
  const frac = bits & 0x07;
  if (exp === 0) return sign * frac * Math.pow(2, -9);
  if (exp === 15) return frac === 0 ? sign * Infinity : NaN;
  return sign * (1 + frac / 8) * Math.pow(2, exp - 7);
}

function decodeFloat16(bits: number): number {
  const s = (bits & 0x8000) !== 0 ? -1 : 1;
  const e = (bits >> 10) & 0x1f;
  const f = bits & 0x03ff;
  if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f === 0 ? s * Infinity : NaN;
  return s * Math.pow(2, e - 15) * (1 + f / 1024);
}

function encodeFloat16(val: number): number {
  const f32 = new Float32Array([val]);
  const u32 = new Uint32Array(f32.buffer)[0];
  const sign = (u32 >>> 16) & 0x8000;
  const exp = ((u32 >>> 23) & 0xff) - 127 + 15;
  const frac = (u32 >>> 13) & 0x03ff;
  if (Number.isNaN(val)) return 0x7e00;
  if (!Number.isFinite(val)) return sign | 0x7c00;
  if (exp <= 0) return sign;
  if (exp >= 31) return sign | 0x7c00;
  return sign | (exp << 10) | frac;
}

function bigIntSqrt(n: bigint): bigint {
  if (n < 0n) return 0n;
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) >> 1n;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1n;
  }
  return x;
}

function ieeeRemainder(x: number, y: number): number {
  if (!Number.isFinite(x) || Number.isNaN(y) || y === 0) return NaN;
  if (!Number.isFinite(y)) return x;
  const q = x / y;
  const n = Math.floor(q);
  const frac = q - n;
  let rounded: number;
  if (frac > 0.5) rounded = n + 1;
  else if (frac < 0.5) rounded = n;
  else rounded = n % 2 === 0 ? n : n + 1;
  return x - rounded * y;
}

function rintTiesToEven(x: number): number {
  if (!Number.isFinite(x) || Number.isNaN(x)) return x;
  const n = Math.floor(x);
  const frac = x - n;
  if (frac > 0.5) return n + 1;
  if (frac < 0.5) return n;
  return n % 2 === 0 ? n : n + 1;
}

function decodeFloat(v: LogicValue): number {
  if (!isFullyDefined(v)) return NaN;
  if (v.width === 8) return decodeMiniFloat8(Number(v.value));
  if (v.width === 16) return decodeFloat16(Number(v.value));
  if (v.width === 32) {
    const buf = new ArrayBuffer(4);
    new DataView(buf).setUint32(0, Number(v.value & 0xffff_ffffn), false);
    return new DataView(buf).getFloat32(0, false);
  }
  if (v.width === 64) {
    const buf = new ArrayBuffer(8);
    new DataView(buf).setBigUint64(0, v.value, false);
    return new DataView(buf).getFloat64(0, false);
  }
  return NaN;
}

function encodeFloat(width: number, num: number): LogicValue {
  if (width === 8) return knownValue(8, encodeMiniFloat8(num));
  if (width === 16) return knownValue(16, encodeFloat16(num));
  if (width === 32) {
    const buf = new ArrayBuffer(4);
    new DataView(buf).setFloat32(0, num, false);
    return knownValue(32, BigInt(new DataView(buf).getUint32(0, false)));
  }
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, num, false);
  return knownValue(64, new DataView(buf).getBigUint64(0, false));
}

export function evaluateArithmeticComponent(inst: ComponentInstance, ctx: EvalContext): boolean {
  const id = inst.defId;
  const w = getWidth(inst);

  switch (id) {
    case 'adder': {
      const res = addRipple(w, ctx.getPort('a'), ctx.getPort('b'), ctx.getPort('cin'));
      ctx.setPort('sum', res.sum, w + 2);
      ctx.setPort('cout', res.cOut, w + 2);
      return true;
    }

    case 'subtractor': {
      const bIn = ctx.getPort('bin');
      const cIn = bIn === BIT_Z || bIn.width === 0 ? BIT_ONE : logicNot(bIn);
      const res = addRipple(w, ctx.getPort('a'), logicNot(ctx.getPort('b')), cIn);
      ctx.setPort('out', res.sum, w + 4);
      ctx.setPort('bout', logicNot(res.cOut), w + 4);
      return true;
    }

    case 'multiplier': {
      const a = ctx.getPort('a');
      const b = ctx.getPort('b');
      const cin = ctx.getPort('cin');
      const mode = String(inst.params.mode ?? 'unsigned');
      const delay = Math.min(200, w * (w + 2));
      const cVal = isFullyDefined(cin) ? cin : knownValue(w, 0n);

      if (isFullyDefined(a) && isFullyDefined(b)) {
        const av = mode === 'unsigned' ? a.value : toSignedBigInt(a);
        const bv = mode === 'twosComplement' ? toSignedBigInt(b) : b.value;
        const cv = mode === 'unsigned' ? cVal.value : toSignedBigInt(cVal);
        const prod = av * bv + cv;
        ctx.setPort('out', knownValue(w, prod), delay);
        ctx.setPort('cout', knownValue(w, prod >> BigInt(w)), delay);
      } else {
        const err = a.error !== 0n || b.error !== 0n || cin.error !== 0n;
        ctx.setPort('out', err ? errorValue(w) : unknownValue(w), delay);
        ctx.setPort('cout', err ? errorValue(w) : unknownValue(w), delay);
      }
      return true;
    }

    case 'divider': {
      const a = ctx.getPort('a');
      const b = ctx.getPort('b');
      const up = ctx.getPort('upper');
      const mode = String(inst.params.mode ?? 'unsigned');
      const delay = Math.min(200, w * (w + 2));
      if (a.error !== 0n || b.error !== 0n || up.error !== 0n) {
        ctx.setPort('out', errorValue(w), delay);
        ctx.setPort('rem', errorValue(w), delay);
        return true;
      }
      if (!isFullyDefined(a) || !isFullyDefined(b)) {
        ctx.setPort('out', unknownValue(w), delay);
        ctx.setPort('rem', unknownValue(w), delay);
        return true;
      }
      const upVal = isFullyDefined(up) ? (mode === 'twosComplement' ? toSignedBigInt(up) : up.value) : 0n;
      const num = (upVal << BigInt(w)) | (a.value & widthMask(w));
      const rawDen = mode === 'twosComplement' ? toSignedBigInt(b) : b.value;
      const den = rawDen === 0n ? 1n : rawDen;
      ctx.setPort('out', knownValue(w, num / den), delay);
      ctx.setPort('rem', knownValue(w, num % den), delay);
      return true;
    }

    case 'negator': {
      const inp = ctx.getPort('in');
      if (isFullyDefined(inp)) {
        ctx.setPort('out', knownValue(w, -inp.value), w + 2);
      } else {
        ctx.setPort('out', inp.error !== 0n ? errorValue(w) : unknownValue(w), w + 2);
      }
      return true;
    }

    case 'exponentiator': {
      const baseV = ctx.getPort('base');
      const expV = ctx.getPort('exp');
      const mode = String(inst.params.mode ?? 'unsigned');
      const delay = w + 2;
      const baseNum = isFullyDefined(baseV)
        ? mode === 'twosComplement'
          ? toSignedBigInt(baseV)
          : baseV.value
        : -1n;
      const expNum = isFullyDefined(expV)
        ? mode === 'twosComplement'
          ? toSignedBigInt(expV)
          : expV.value
        : -1n;
      if (expNum < 0n) {
        ctx.setPort('low', knownValue(w, 0n), delay);
        ctx.setPort('high', knownValue(w, 0n), delay);
        return true;
      }
      const modMask = (1n << BigInt(2 * w)) - 1n;
      let res = 1n;
      let b = baseNum & modMask;
      let e = expNum;
      while (e > 0n) {
        if ((e & 1n) !== 0n) res = (res * b) & modMask;
        b = (b * b) & modMask;
        e >>= 1n;
      }
      ctx.setPort('low', knownValue(w, res), delay);
      ctx.setPort('high', knownValue(w, res >> BigInt(w)), delay);
      return true;
    }

    case 'sqrt': {
      const inp = ctx.getPort('in');
      const up = ctx.getPort('upper');
      const delay = Math.min(200, w * (w + 2));
      if (inp.error !== 0n || up.error !== 0n) {
        ctx.setPort('out', errorValue(w), delay);
        ctx.setPort('rem', errorValue(w), delay);
        return true;
      }
      if (inp.unknown !== 0n || (up.width > 0 && up.unknown !== 0n)) {
        ctx.setPort('out', unknownValue(w), delay);
        ctx.setPort('rem', unknownValue(w), delay);
        return true;
      }
      const upVal = isFullyDefined(up) ? up.value : 0n;
      const num = (upVal << BigInt(w)) | (inp.value & widthMask(w));
      const root = bigIntSqrt(num);
      const rem = num - root * root;
      ctx.setPort('out', knownValue(w, root), delay);
      ctx.setPort('rem', knownValue(w, rem), delay);
      return true;
    }

    case 'abs': {
      const inp = ctx.getPort('in');
      const delay = w + 2;
      if (!isFullyDefined(inp)) {
        const fill = inp.error !== 0n ? errorValue(w) : unknownValue(w);
        ctx.setPort('out', fill, delay);
        ctx.setPort('overflow', BIT_E, delay);
        return true;
      }
      const signedVal = toSignedBigInt(inp);
      const minSigned = -(1n << BigInt(w - 1));
      const overflow = signedVal === minSigned;
      const outVal = signedVal < 0n ? -signedVal : signedVal;
      ctx.setPort('out', knownValue(w, outVal), delay);
      ctx.setPort('overflow', overflow ? BIT_ONE : BIT_ZERO, delay);
      return true;
    }

    case 'comparator': {
      const a = ctx.getPort('a');
      const b = ctx.getPort('b');
      const signed = inst.params.mode !== 'unsigned';
      const delay = w + 2;
      for (let i = w - 1; i >= 0; i--) {
        const ba = getBit(a, i);
        const bb = getBit(b, i);
        if (ba === BIT_E || bb === BIT_E) {
          ctx.setPort('gt', BIT_E, delay);
          ctx.setPort('eq', BIT_E, delay);
          ctx.setPort('lt', BIT_E, delay);
          return true;
        }
        if (ba === BIT_Z || bb === BIT_Z) {
          ctx.setPort('gt', BIT_Z, delay);
          ctx.setPort('eq', BIT_Z, delay);
          ctx.setPort('lt', BIT_Z, delay);
          return true;
        }
        if (ba !== bb) {
          const isSign = signed && i === w - 1;
          const aGt = isSign ? ba === BIT_ZERO : ba === BIT_ONE;
          ctx.setPort('gt', aGt ? BIT_ONE : BIT_ZERO, delay);
          ctx.setPort('eq', BIT_ZERO, delay);
          ctx.setPort('lt', aGt ? BIT_ZERO : BIT_ONE, delay);
          return true;
        }
      }
      ctx.setPort('gt', BIT_ZERO, delay);
      ctx.setPort('eq', BIT_ONE, delay);
      ctx.setPort('lt', BIT_ZERO, delay);
      return true;
    }

    case 'minmax': {
      const a = ctx.getPort('a');
      const b = ctx.getPort('b');
      const signed = inst.params.mode === 'twosComplement';
      if (!isFullyDefined(a) || !isFullyDefined(b)) {
        ctx.setPort('min', errorValue(w), w + 2);
        ctx.setPort('max', errorValue(w), w + 2);
        return true;
      }
      const av = signed ? toSignedBigInt(a) : a.value;
      const bv = signed ? toSignedBigInt(b) : b.value;
      ctx.setPort('min', av <= bv ? a : b, w + 2);
      ctx.setPort('max', av >= bv ? a : b, w + 2);
      return true;
    }

    case 'shifter': {
      const inp = ctx.getPort('in');
      const dist = ctx.getPort('dist');
      const mode = String(inst.params.shift ?? 'll');
      const delay = w * 3;
      if (!isFullyDefined(dist)) {
        ctx.setPort('out', errorValue(w), delay);
        return true;
      }
      const d = Number(dist.value);
      if (d === 0) {
        ctx.setPort('out', inp, delay);
        return true;
      }
      let out = knownValue(w, 0n);
      for (let i = 0; i < w; i++) {
        let bit: LogicValue = BIT_ZERO;
        if (mode === 'll') {
          bit = i >= d ? getBit(inp, i - d) : BIT_ZERO;
        } else if (mode === 'lr') {
          bit = i + d < w ? getBit(inp, i + d) : BIT_ZERO;
        } else if (mode === 'ar') {
          bit = i + d < w ? getBit(inp, i + d) : getBit(inp, w - 1);
        } else if (mode === 'rl') {
          bit = getBit(inp, (((i - d) % w) + w) % w);
        } else {
          bit = getBit(inp, (i + d) % w);
        }
        out = setBit(out, i, bit);
      }
      ctx.setPort('out', out, delay);
      return true;
    }

    case 'bit_adder': {
      const n = Math.max(1, Math.floor(Number(inst.params.inputs ?? 1)));
      let maxBits = w * n;
      let outW = 1;
      while ((1 << outW) <= maxBits) outW++;
      let minOnes = 0;
      let maxNonZero = 0;
      for (let k = 0; k < n; k++) {
        const v = ctx.getPort(`in${k}`);
        for (let b = 0; b < w; b++) {
          const bit = getBit(v, b);
          if (bit === BIT_ONE) minOnes++;
          if (bit !== BIT_ZERO) maxNonZero++;
        }
      }
      let unkMask = 0;
      for (let c = minOnes + 1; c <= maxNonZero; c++) unkMask |= minOnes ^ c;
      let out = knownValue(outW, minOnes);
      for (let i = 0; i < outW; i++) {
        if (((unkMask >> i) & 1) !== 0) out = setBit(out, i, BIT_E);
      }
      ctx.setPort('out', out, outW);
      return true;
    }

    case 'bit_finder': {
      let outW = 1;
      while ((1 << outW) < w) outW++;
      const type = String(inst.params.findType ?? 'low1');
      const inp = ctx.getPort('in');
      const want = type.endsWith('0') ? BIT_ZERO : BIT_ONE;
      const fromHigh = type.startsWith('high');
      const start = fromHigh ? w - 1 : 0;
      const end = fromHigh ? -1 : w;
      const step = fromHigh ? -1 : 1;

      for (let i = start; i !== end; i += step) {
        const b = getBit(inp, i);
        if (b === want) {
          ctx.setPort('present', BIT_ONE, outW);
          ctx.setPort('index', knownValue(outW, i), outW);
          return true;
        }
        if (b !== (want === BIT_ONE ? BIT_ZERO : BIT_ONE)) {
          ctx.setPort('present', BIT_E, outW);
          ctx.setPort('index', errorValue(outW), outW);
          return true;
        }
      }
      ctx.setPort('present', BIT_ZERO, outW);
      ctx.setPort('index', knownValue(outW, 0n), outW);
      return true;
    }

    // ---------------- FLOATING POINT (8/16/32/64 IEEE / MiniFloat) ----------------
    case 'fp_const': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const rawVal = Number(inst.params.value ?? 0);
      ctx.setPort('out', encodeFloat(fpw, rawVal), 1);
      return true;
    }

    case 'fp_add':
    case 'fp_sub':
    case 'fp_mul':
    case 'fp_div': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const a = decodeFloat(ctx.getPort('a'));
      const b = decodeFloat(ctx.getPort('b'));
      if (id === 'fp_div') {
        const quot = a / b;
        const rem = ieeeRemainder(a, b);
        ctx.setPort('out', encodeFloat(fpw, quot), fpw + 2);
        ctx.setPort('rem', encodeFloat(fpw, rem), fpw + 2);
        ctx.setPort('err', Number.isNaN(quot) || Number.isNaN(rem) ? BIT_ONE : BIT_ZERO, fpw + 2);
        return true;
      }
      let out: number;
      if (id === 'fp_add') out = a + b;
      else if (id === 'fp_sub') out = a - b;
      else {
        const fma = inst.params.multiplyMode === 'fusedMultiplyAdd';
        out = fma ? a * b + decodeFloat(ctx.getPort('c')) : a * b;
      }
      ctx.setPort('out', encodeFloat(fpw, out), fpw + 2);
      ctx.setPort('err', Number.isNaN(out) ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_neg':
    case 'fp_sqrt':
    case 'fp_abs': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const a = decodeFloat(ctx.getPort('in'));
      const out = id === 'fp_neg' ? -a : id === 'fp_sqrt' ? Math.sqrt(a) : Math.abs(a);
      ctx.setPort('out', encodeFloat(fpw, out), fpw + 2);
      ctx.setPort('err', Number.isNaN(out) ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_exp': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const mode = String(inst.params.mode ?? 'arb');
      const expo = decodeFloat(ctx.getPort('exp'));
      let out: number;
      if (mode === 'exp') out = Math.exp(expo);
      else if (mode === 'expm1') out = Math.expm1(expo);
      else out = Math.pow(decodeFloat(ctx.getPort('base')), expo);
      ctx.setPort('out', encodeFloat(fpw, out), fpw + 2);
      ctx.setPort('err', Number.isNaN(out) ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_log': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const mode = String(inst.params.mode ?? 'logxy');
      const alog = decodeFloat(ctx.getPort('in'));
      let out: number;
      if (mode === 'log') out = Math.log(alog);
      else if (mode === 'log10') out = Math.log10(alog);
      else if (mode === 'log1p') out = Math.log1p(alog);
      else out = Math.log(alog) / Math.log(decodeFloat(ctx.getPort('base')));
      ctx.setPort('out', encodeFloat(fpw, out), fpw + 2);
      ctx.setPort('err', Number.isNaN(out) ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_minmax': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const a = decodeFloat(ctx.getPort('a'));
      const b = decodeFloat(ctx.getPort('b'));
      const minV = Math.min(a, b);
      const maxV = Math.max(a, b);
      const hasNan = Number.isNaN(minV) || Number.isNaN(maxV);
      ctx.setPort('min', encodeFloat(fpw, minV), fpw + 2);
      ctx.setPort('max', encodeFloat(fpw, maxV), fpw + 2);
      ctx.setPort('err', hasNan ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_round': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const mode = String(inst.params.mode ?? 'round');
      const v = decodeFloat(ctx.getPort('in'));
      let out: number;
      if (mode === 'ceil') out = Math.ceil(v);
      else if (mode === 'floor') out = Math.floor(v);
      else if (mode === 'rint') out = rintTiesToEven(v);
      else if (mode === 'truncate') out = Math.trunc(v);
      else out = Math.round(v);
      ctx.setPort('out', encodeFloat(fpw, out), fpw + 2);
      ctx.setPort('err', Number.isNaN(out) ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_trig': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const type = String(inst.params.type ?? 'trig');
      const v = decodeFloat(ctx.getPort('in'));
      let s: number;
      let t: number;
      let c: number;
      if (type === 'arc') {
        s = Math.asin(v);
        t = Math.atan(v);
        c = Math.acos(v);
      } else if (type === 'hyp') {
        s = Math.sinh(v);
        t = Math.tanh(v);
        c = Math.cosh(v);
      } else {
        s = Math.sin(v);
        t = Math.tan(v);
        c = Math.cos(v);
      }
      ctx.setPort('sin', encodeFloat(fpw, s), fpw + 2);
      ctx.setPort('tan', encodeFloat(fpw, t), fpw + 2);
      ctx.setPort('cos', encodeFloat(fpw, c), fpw + 2);
      const err = Number.isNaN(s) || Number.isNaN(t) || Number.isNaN(c);
      ctx.setPort('err', err ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_class': {
      const fpw = getWidth(inst, 'fpwidth', 32);
      const inp = ctx.getPort('in');
      if (!isFullyDefined(inp)) {
        ctx.setPort('negative', BIT_ONE, fpw + 2);
        ctx.setPort('zero', BIT_ZERO, fpw + 2);
        ctx.setPort('subnormal', BIT_ZERO, fpw + 2);
        ctx.setPort('normal', BIT_ZERO, fpw + 2);
        ctx.setPort('infinite', BIT_ZERO, fpw + 2);
        ctx.setPort('quiet_nan', BIT_ONE, fpw + 2);
        return true;
      }
      const v = decodeFloat(inp);
      const bits = inp.value;
      const signBit = (bits >> BigInt(fpw - 1)) & 1n;
      const isNeg = signBit === 1n;
      const isNan = Number.isNaN(v);
      const isZero = !isNan && v === 0;
      const isInf = !isNan && !Number.isFinite(v);
      let isSubnormal = false;
      if (!isNan && !isZero && !isInf) {
        if (fpw === 8) isSubnormal = ((Number(bits) >> 3) & 0x0f) === 0;
        else if (fpw === 16) isSubnormal = ((Number(bits) >> 10) & 0x1f) === 0;
        else if (fpw === 32) isSubnormal = ((Number(bits) >> 23) & 0xff) === 0;
        else isSubnormal = ((bits >> 52n) & 0x7ffn) === 0n;
      }
      const isNormal = !isNan && !isZero && !isInf && !isSubnormal;
      ctx.setPort('negative', isNeg ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('zero', isZero ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('subnormal', isSubnormal ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('normal', isNormal ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('infinite', isInf ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('quiet_nan', isNan ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    case 'fp_to_fp': {
      const fpwOut = getWidth(inst, 'fpwidthout', 32);
      const v = decodeFloat(ctx.getPort('in'));
      ctx.setPort('out', encodeFloat(fpwOut, v), fpwOut + 2);
      ctx.setPort('err', Number.isNaN(v) ? BIT_ONE : BIT_ZERO, fpwOut + 2);
      return true;
    }

    case 'fp_to_int': {
      const outW = getWidth(inst, 'width', 8);
      const mode = String(inst.params.mode ?? 'round');
      const v = decodeFloat(ctx.getPort('in'));
      if (Number.isNaN(v)) {
        ctx.setPort('out', knownValue(outW, 0n), outW + 2);
        ctx.setPort('err', BIT_ONE, outW + 2);
        return true;
      }
      if (!Number.isFinite(v)) {
        const sat = v > 0 ? (1n << BigInt(outW - 1)) - 1n : -(1n << BigInt(outW - 1));
        ctx.setPort('out', knownValue(outW, sat), outW + 2);
        ctx.setPort('err', BIT_ZERO, outW + 2);
        return true;
      }
      let rounded: number;
      if (mode === 'ceil') rounded = Math.ceil(v);
      else if (mode === 'floor') rounded = Math.floor(v);
      else if (mode === 'rint') rounded = rintTiesToEven(v);
      else if (mode === 'truncate') rounded = Math.trunc(v);
      else rounded = Math.round(v);
      const clamped = Math.max(-9007199254740991, Math.min(9007199254740991, rounded));
      ctx.setPort('out', knownValue(outW, BigInt(Math.trunc(clamped))), outW + 2);
      ctx.setPort('err', BIT_ZERO, outW + 2);
      return true;
    }

    case 'int_to_fp': {
      const inW = getWidth(inst, 'width', 8);
      const fpw = getWidth(inst, 'fpwidth', 32);
      const mode = String(inst.params.mode ?? 'twosComplement');
      const inp = ctx.getPort('in');
      if (!isFullyDefined(inp)) {
        ctx.setPort('out', encodeFloat(fpw, NaN), inW + 2);
        ctx.setPort('err', BIT_ONE, inW + 2);
        return true;
      }
      const bi = mode === 'unsigned' ? inp.value : toSignedBigInt(inp);
      const num = Number(bi);
      ctx.setPort('out', encodeFloat(fpw, num), inW + 2);
      ctx.setPort('err', Number.isNaN(num) ? BIT_ONE : BIT_ZERO, inW + 2);
      return true;
    }

    case 'fp_cmp': {
      const a = decodeFloat(ctx.getPort('a'));
      const b = decodeFloat(ctx.getPort('b'));
      const fpw = getWidth(inst, 'fpwidth', 32);
      const isNaN = Number.isNaN(a) || Number.isNaN(b);
      ctx.setPort('gt', !isNaN && a > b ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('eq', !isNaN && a === b ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('lt', !isNaN && a < b ? BIT_ONE : BIT_ZERO, fpw + 2);
      ctx.setPort('err', isNaN ? BIT_ONE : BIT_ZERO, fpw + 2);
      return true;
    }

    default:
      return false;
  }
}

export { makeLogicValue };
