const SI_PREFIXES: ReadonlyArray<{ factor: number; prefix: string }> = [
  { factor: 1e12, prefix: 'T' },
  { factor: 1e9, prefix: 'G' },
  { factor: 1e6, prefix: 'M' },
  { factor: 1e3, prefix: 'k' },
  { factor: 1, prefix: '' },
  { factor: 1e-3, prefix: 'm' },
  { factor: 1e-6, prefix: 'u' },
  { factor: 1e-9, prefix: 'n' },
  { factor: 1e-12, prefix: 'p' },
  { factor: 1e-15, prefix: 'f' }
];

const PARSE_MULTIPLIERS: Record<string, number> = {
  T: 1e12,
  G: 1e9,
  M: 1e6,
  MEG: 1e6,
  k: 1e3,
  K: 1e3,
  m: 1e-3,
  u: 1e-6,
  µ: 1e-6,
  n: 1e-9,
  p: 1e-12,
  f: 1e-15
};

/** Parse an SI-prefixed numeric string such as "1k", "220 Ω", "4.7uF", or "100 MHz". */
export function parseSI(raw: string, unit = ''): number | null {
  let cleaned = raw.trim();
  if (!cleaned) return null;

  if (unit && cleaned.endsWith(unit)) {
    cleaned = cleaned.slice(0, -unit.length).trim();
  }
  cleaned = cleaned.replace(/[ΩFHVAHzs°]+$/i, '').trim();

  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([a-zA-Zµ]*)$/.exec(cleaned);
  if (!match) return null;

  const base = Number(match[1]);
  if (!Number.isFinite(base)) return null;

  const suffix = match[2];
  if (!suffix) return base;

  const mult = PARSE_MULTIPLIERS[suffix] ?? PARSE_MULTIPLIERS[suffix.toUpperCase()];
  if (mult === undefined) return null;
  return base * mult;
}

/** Format a number using clean engineering SI notation matching EveryCircuit readouts. */
export function formatSI(value: number, unit = '', precision = 3): string {
  if (!Number.isFinite(value)) return `0${unit ? ' ' + unit : ''}`;
  if (value === 0) return `0${unit ? ' ' + unit : ''}`;

  const abs = Math.abs(value);
  for (const { factor, prefix } of SI_PREFIXES) {
    if (abs >= factor * 0.999999 || factor === 1e-15) {
      const scaled = value / factor;
      const rounded = Number(scaled.toPrecision(precision));
      return `${rounded} ${prefix}${unit}`.trim();
    }
  }
  return `${Number(value.toPrecision(precision))}${unit ? ' ' + unit : ''}`;
}

/**
 * Decompose a positive numeric value into EveryCircuit rotary dial (mantissa in [1, 10), decade exponent).
 */
export function decomposeRotary(value: number): { sign: number; mantissa: number; exponent: number } {
  if (value === 0) return { sign: 1, mantissa: 1, exponent: 0 };
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  const exponent = Math.floor(Math.log10(abs));
  const mantissa = abs / Math.pow(10, exponent);
  return { sign, mantissa, exponent };
}

/**
 * Step a numeric parameter across the rotary dial ring [1..9.9] and decades cleanly.
 */
export function stepRotaryValue(
  current: number,
  deltaSteps: number,
  min = -Infinity,
  max = Infinity
): number {
  if (current === 0) {
    const seed = deltaSteps > 0 ? 1 : -1;
    return clamp(seed, min, max);
  }
  const { sign, mantissa, exponent } = decomposeRotary(current);
  // Step by 0.1 on the [1..10) rotary scale, carrying across decades
  const totalTenths = Math.round(mantissa * 10) + deltaSteps * sign;
  let nextExp = exponent;
  let nextTenths = totalTenths;
  while (nextTenths >= 100) {
    nextTenths -= 90;
    nextExp += 1;
  }
  while (nextTenths < 10) {
    nextTenths += 90;
    nextExp -= 1;
  }
  const nextVal = sign * (nextTenths / 10) * Math.pow(10, nextExp);
  const normalized = Number(nextVal.toPrecision(4));
  return clamp(normalized, min, max);
}

/**
 * Convert an optical wavelength (380-750 nm) to a vivid sRGB hex color for LED rendering & dial wheel.
 */
export function wavelengthToHex(nm: number): string {
  const w = clamp(nm, 380, 750);
  let r = 0;
  let g = 0;
  let b = 0;

  if (w < 440) {
    r = -(w - 440) / (440 - 380);
    g = 0;
    b = 1;
  } else if (w < 490) {
    r = 0;
    g = (w - 440) / (490 - 440);
    b = 1;
  } else if (w < 510) {
    r = 0;
    g = 1;
    b = -(w - 510) / (510 - 490);
  } else if (w < 580) {
    r = (w - 510) / (580 - 510);
    g = 1;
    b = 0;
  } else if (w < 645) {
    r = 1;
    g = -(w - 645) / (645 - 580);
    b = 0;
  } else {
    r = 1;
    g = 0;
    b = 0;
  }

  const toHex = (c: number) =>
    Math.round(clamp(c, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
