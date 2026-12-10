/**
 * Clean-room 4-state multi-bit (0..64 bit) logic value inspired by Logisim-evolution.
 * Each bit i in [0, width) encodes one of:
 *   0 (FALSE):   error=0, unknown=0, value=0
 *   1 (TRUE):    error=0, unknown=0, value=1
 *   Z (UNKNOWN): error=0, unknown=1, value=0
 *   E (ERROR):   error=1, unknown=0, value=0
 */
export interface LogicValue {
  readonly width: number;
  readonly error: bigint;
  readonly unknown: bigint;
  readonly value: bigint;
}

export const BIT_ZERO: LogicValue = Object.freeze({ width: 1, error: 0n, unknown: 0n, value: 0n });
export const BIT_ONE: LogicValue = Object.freeze({ width: 1, error: 0n, unknown: 0n, value: 1n });
export const BIT_Z: LogicValue = Object.freeze({ width: 1, error: 0n, unknown: 1n, value: 0n });
export const BIT_E: LogicValue = Object.freeze({ width: 1, error: 1n, unknown: 0n, value: 0n });
export const VALUE_NIL: LogicValue = Object.freeze({ width: 0, error: 0n, unknown: 0n, value: 0n });

export function widthMask(width: number): bigint {
  if (width <= 0) return 0n;
  if (width >= 64) return 0xffff_ffff_ffff_ffffn;
  return (1n << BigInt(width)) - 1n;
}

/** Construct canonical LogicValue enforcing precedence ERROR > UNKNOWN > KNOWN. */
export function makeLogicValue(
  width: number,
  error: bigint,
  unknown: bigint,
  value: bigint
): LogicValue {
  if (width <= 0) return VALUE_NIL;
  const w = Math.min(64, Math.floor(width));
  const mask = widthMask(w);
  const e = error & mask;
  const u = unknown & mask & ~e;
  const v = value & mask & ~u & ~e;
  if (w === 1) {
    if (e !== 0n) return BIT_E;
    if (u !== 0n) return BIT_Z;
    return v !== 0n ? BIT_ONE : BIT_ZERO;
  }
  return { width: w, error: e, unknown: u, value: v };
}

export function knownValue(width: number, val: bigint | number): LogicValue {
  const b = typeof val === 'bigint' ? val : BigInt(Math.trunc(val));
  return makeLogicValue(width, 0n, 0n, b);
}

export function unknownValue(width: number): LogicValue {
  return makeLogicValue(width, 0n, widthMask(width), 0n);
}

export function errorValue(width: number): LogicValue {
  return makeLogicValue(width, widthMask(width), 0n, 0n);
}

export function repeatBit(bit: LogicValue, width: number): LogicValue {
  if (width <= 0) return VALUE_NIL;
  const mask = widthMask(width);
  if (bit.error !== 0n) return makeLogicValue(width, mask, 0n, 0n);
  if (bit.unknown !== 0n) return makeLogicValue(width, 0n, mask, 0n);
  return bit.value !== 0n
    ? makeLogicValue(width, 0n, 0n, mask)
    : makeLogicValue(width, 0n, 0n, 0n);
}

export function getBit(val: LogicValue, idx: number): LogicValue {
  if (idx < 0 || idx >= val.width) return VALUE_NIL;
  const shift = BigInt(idx);
  if (((val.error >> shift) & 1n) !== 0n) return BIT_E;
  if (((val.unknown >> shift) & 1n) !== 0n) return BIT_Z;
  return ((val.value >> shift) & 1n) !== 0n ? BIT_ONE : BIT_ZERO;
}

export function setBit(val: LogicValue, idx: number, bit: LogicValue): LogicValue {
  if (idx < 0 || idx >= val.width) return val;
  const bMask = 1n << BigInt(idx);
  const inv = ~bMask;
  const e = (val.error & inv) | (bit.error !== 0n ? bMask : 0n);
  const u = (val.unknown & inv) | (bit.unknown !== 0n ? bMask : 0n);
  const v = (val.value & inv) | (bit.value !== 0n ? bMask : 0n);
  return makeLogicValue(val.width, e, u, v);
}

export function isFullyDefined(val: LogicValue): boolean {
  return val.width > 0 && val.error === 0n && val.unknown === 0n;
}

export function isAllUnknown(val: LogicValue): boolean {
  return val.width > 0 && val.error === 0n && val.unknown === widthMask(val.width);
}

export function hasError(val: LogicValue): boolean {
  return val.error !== 0n;
}

export function hasUnknown(val: LogicValue): boolean {
  return val.unknown !== 0n;
}

export function toSignedBigInt(val: LogicValue): bigint {
  if (val.width <= 0) return 0n;
  const signBit = 1n << BigInt(val.width - 1);
  const raw = val.value & widthMask(val.width);
  return (raw & signBit) !== 0n ? raw - (1n << BigInt(val.width)) : raw;
}

/** Combine multiple drivers onto one bus/wire (conflict 0 + 1 -> ERROR; Z yields). */
export function combineValues(a: LogicValue, b: LogicValue): LogicValue {
  if (a.width === 0) return b;
  if (b.width === 0) return a;
  if (a.width !== b.width) {
    return errorValue(Math.max(a.width, b.width));
  }
  const disagree = (a.value ^ b.value) & ~(a.unknown | b.unknown);
  const error = a.error | b.error | disagree;
  const unknown = a.unknown & b.unknown;
  const value = a.value | b.value;
  return makeLogicValue(a.width, error, unknown, value);
}

/** Apply PullResistor bit (0, 1, or E) onto any floating (Z) bits. */
export function pullEachBitTowards(val: LogicValue, pullBit: LogicValue): LogicValue {
  if (val.width <= 0 || val.unknown === 0n) return val;
  if (pullBit.unknown !== 0n || pullBit.width === 0) return val;
  if (pullBit.error !== 0n) {
    return makeLogicValue(val.width, val.error | val.unknown, 0n, val.value);
  }
  const value = pullBit.value !== 0n ? val.value | val.unknown : val.value;
  return makeLogicValue(val.width, val.error, 0n, value);
}

/** Logisim-exact 4-state bitwise NOT (Z and E both become E). */
export function logicNot(val: LogicValue): LogicValue {
  if (val.width === 0) return BIT_E;
  return makeLogicValue(val.width, val.error | val.unknown, 0n, ~val.value);
}

/** Logisim-exact 4-state bitwise AND (0 dominates Z/E). */
export function logicAnd(a: LogicValue, b: LogicValue): LogicValue {
  if (a.width !== b.width || a.width === 0) return errorValue(Math.max(1, a.width, b.width));
  const mask = widthMask(a.width);
  const aZero = ~a.value & ~a.error & ~a.unknown & mask;
  const bZero = ~b.value & ~b.error & ~b.unknown & mask;
  const zeros = aZero | bZero;
  const error = (a.error | b.error | a.unknown | b.unknown) & ~zeros;
  return makeLogicValue(a.width, error, 0n, a.value & b.value);
}

/** Logisim-exact 4-state bitwise OR (1 dominates Z/E). */
export function logicOr(a: LogicValue, b: LogicValue): LogicValue {
  if (a.width !== b.width || a.width === 0) return errorValue(Math.max(1, a.width, b.width));
  const aOne = a.value & ~a.error & ~a.unknown;
  const bOne = b.value & ~b.error & ~b.unknown;
  const ones = aOne | bOne;
  const error = (a.error | b.error | a.unknown | b.unknown) & ~ones;
  return makeLogicValue(a.width, error, 0n, a.value | b.value);
}

/** Logisim-exact 4-state bitwise XOR (any Z or E yields E). */
export function logicXor(a: LogicValue, b: LogicValue): LogicValue {
  if (a.width !== b.width || a.width === 0) return errorValue(Math.max(1, a.width, b.width));
  const error = a.error | b.error | a.unknown | b.unknown;
  return makeLogicValue(a.width, error, 0n, a.value ^ b.value);
}

/** Apply GateAttributes.ATTR_OUTPUT ("01" | "0Z" | "Z1"). */
export function applyOutputMode(val: LogicValue, mode: '01' | '0Z' | 'Z1'): LogicValue {
  if (mode === '01' || val.width === 0) return val;
  const mask = widthMask(val.width);
  if (mode === '0Z') {
    const knownOnes = val.value & ~val.error & ~val.unknown;
    return makeLogicValue(val.width, val.error, val.unknown | knownOnes, val.value & ~knownOnes);
  }
  // mode === 'Z1'
  const knownZeros = ~val.value & ~val.error & ~val.unknown & mask;
  return makeLogicValue(val.width, val.error, val.unknown | knownZeros, val.value);
}

export function extendLogicWidth(
  val: LogicValue,
  outWidth: number,
  mode: 'zero' | 'one' | 'sign' | 'bit',
  customBit?: LogicValue
): LogicValue {
  if (outWidth <= 0) return VALUE_NIL;
  if (outWidth <= val.width) {
    return makeLogicValue(outWidth, val.error, val.unknown, val.value);
  }
  let extBit: LogicValue = BIT_ZERO;
  if (mode === 'one') extBit = BIT_ONE;
  else if (mode === 'sign') extBit = val.width > 0 ? getBit(val, val.width - 1) : BIT_E;
  else if (mode === 'bit') extBit = customBit ?? BIT_E;

  const upperMask = widthMask(outWidth) & ~widthMask(val.width);
  let e = val.error;
  let u = val.unknown;
  let v = val.value;
  if (extBit.error !== 0n) e |= upperMask;
  else if (extBit.unknown !== 0n || extBit.width === 0) u |= upperMask;
  else if (extBit.value !== 0n) v |= upperMask;
  return makeLogicValue(outWidth, e, u, v);
}

export function formatLogicValue(val: LogicValue, radix: '2' | '10' | '10s' | '16' = '2'): string {
  if (val.width === 0) return '-';
  if (radix === '2' || val.width === 1) {
    let out = '';
    for (let i = val.width - 1; i >= 0; i--) {
      const b = getBit(val, i);
      out += b === BIT_E ? 'E' : b === BIT_Z ? 'Z' : b === BIT_ONE ? '1' : '0';
    }
    return out;
  }
  if (!isFullyDefined(val)) {
    return val.error !== 0n ? 'ERR' : 'Z';
  }
  if (radix === '16') {
    const hexDigits = Math.ceil(val.width / 4);
    return val.value.toString(16).toUpperCase().padStart(hexDigits, '0');
  }
  if (radix === '10s') {
    return toSignedBigInt(val).toString(10);
  }
  return val.value.toString(10);
}
