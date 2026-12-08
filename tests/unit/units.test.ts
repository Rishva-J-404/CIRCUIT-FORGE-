import { describe, expect, it } from 'vitest';
import { formatSI, parseSI, stepRotaryValue, wavelengthToHex } from '@/core/units';

describe('SI units and rotary dial math', () => {
  it('parses SI prefixes and unit suffixes cleanly', () => {
    expect(parseSI('1k', 'Ω')).toBe(1000);
    expect(parseSI('220 Ω', 'Ω')).toBe(220);
    expect(parseSI('4.7uF', 'F')).toBeCloseTo(4.7e-6, 12);
    expect(parseSI('100 MHz', 'Hz')).toBe(1e8);
    expect(parseSI('520 nm', 'nm')).toBe(520);
    expect(parseSI('520 nm', 'm')).toBeCloseTo(520e-9, 12);
    expect(parseSI('100', 'Hz')).toBe(100);
    expect(parseSI('bad-value')).toBeNull();
  });

  it('formats SI numbers cleanly with units', () => {
    expect(formatSI(0, 'Ω')).toBe('0 Ω');
    expect(formatSI(220, 'Ω')).toBe('220 Ω');
    expect(formatSI(1000, 'Ω')).toBe('1 kΩ');
    expect(formatSI(4.7e-6, 'F')).toBe('4.7 uF');
    expect(formatSI(2.5e6, 'Hz')).toBe('2.5 MHz');
  });

  it('steps rotary dial mantissa and crosses decades smoothly', () => {
    expect(stepRotaryValue(220, 1)).toBe(230);
    expect(stepRotaryValue(220, -1)).toBe(210);
    expect(stepRotaryValue(990, 1)).toBe(1000);
    expect(stepRotaryValue(100, -1)).toBe(99);
    expect(stepRotaryValue(0, 1, 0, 100)).toBe(1);
  });

  it('maps LED wavelengths to expected spectrum hex colors', () => {
    expect(wavelengthToHex(520)).toBe('#24ff00'); // vivid green
    expect(wavelengthToHex(645)).toBe('#ff0000'); // red
    expect(wavelengthToHex(450)).toBe('#0033ff'); // blue
  });
});
