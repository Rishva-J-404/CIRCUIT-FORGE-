import { describe, expect, it } from 'vitest';
import {
  applyOutputMode,
  BIT_E,
  BIT_ONE,
  BIT_Z,
  BIT_ZERO,
  combineValues,
  extendLogicWidth,
  formatLogicValue,
  knownValue,
  logicAnd,
  logicNot,
  logicOr,
  logicXor,
  pullEachBitTowards
} from '@/engine/digital/LogicValue';

describe('Logisim 4-state LogicValue algebra', () => {
  it('enforces exact 4-state truth tables for NOT, AND, OR, XOR', () => {
    expect(logicNot(BIT_ZERO)).toBe(BIT_ONE);
    expect(logicNot(BIT_ONE)).toBe(BIT_ZERO);
    expect(logicNot(BIT_Z)).toBe(BIT_E);
    expect(logicNot(BIT_E)).toBe(BIT_E);

    // 0 dominates Z/E in AND
    expect(logicAnd(BIT_ZERO, BIT_Z)).toBe(BIT_ZERO);
    expect(logicAnd(BIT_ZERO, BIT_E)).toBe(BIT_ZERO);
    expect(logicAnd(BIT_ONE, BIT_Z)).toBe(BIT_E);
    expect(logicAnd(BIT_ONE, BIT_ONE)).toBe(BIT_ONE);

    // 1 dominates Z/E in OR
    expect(logicOr(BIT_ONE, BIT_Z)).toBe(BIT_ONE);
    expect(logicOr(BIT_ONE, BIT_E)).toBe(BIT_ONE);
    expect(logicOr(BIT_ZERO, BIT_Z)).toBe(BIT_E);
    expect(logicOr(BIT_ZERO, BIT_ZERO)).toBe(BIT_ZERO);

    // Any Z/E makes XOR -> E
    expect(logicXor(BIT_ONE, BIT_ZERO)).toBe(BIT_ONE);
    expect(logicXor(BIT_ONE, BIT_ONE)).toBe(BIT_ZERO);
    expect(logicXor(BIT_ONE, BIT_Z)).toBe(BIT_E);
  });

  it('resolves bus contention (0 + 1 -> E) and tri-state + pull resistors', () => {
    expect(combineValues(BIT_Z, BIT_ONE)).toBe(BIT_ONE);
    expect(combineValues(BIT_ONE, BIT_ONE)).toBe(BIT_ONE);
    expect(combineValues(BIT_ZERO, BIT_ONE)).toBe(BIT_E);

    const busA = knownValue(8, 0xa5n);
    const busB = knownValue(8, 0xa5n);
    expect(combineValues(busA, busB).value).toBe(0xa5n);
    expect(combineValues(knownValue(4, 0b1010n), knownValue(4, 0b1000n)).error).toBe(0b0010n);

    expect(pullEachBitTowards(BIT_Z, BIT_ONE)).toBe(BIT_ONE);
    expect(pullEachBitTowards(BIT_ZERO, BIT_ONE)).toBe(BIT_ZERO);

    expect(applyOutputMode(BIT_ONE, '0Z')).toBe(BIT_Z);
    expect(applyOutputMode(BIT_ZERO, 'Z1')).toBe(BIT_Z);
  });

  it('supports 64-bit widths, sign extension, and radix formatting', () => {
    const v64 = knownValue(64, 0xffff_ffff_ffff_ffffn);
    expect(formatLogicValue(v64, '16')).toBe('FFFFFFFFFFFFFFFF');
    expect(formatLogicValue(v64, '10s')).toBe('-1');

    const neg4 = knownValue(4, 0b1001n); // -7
    const signExt8 = extendLogicWidth(neg4, 8, 'sign');
    expect(signExt8.value).toBe(0b1111_1001n);
    expect(formatLogicValue(signExt8, '10s')).toBe('-7');
  });
});
