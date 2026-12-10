/**
 * Logisim-compatible Hex / Memory image parser & serializer supporting:
 *  - v2.0 raw (with run-length k*hex encoding)
 *  - v3.0 hex words plain
 *  - v3.0 hex words addressed
 *  - Compact sparse addr:val notation used internally on CircuitForge RAM/ROM instances
 */

export type HexImageFormat = 'v2.0 raw' | 'v3.0 hex words addressed' | 'v3.0 hex words plain';

export function parseHexImage(text: string, dataWidth: number): Map<number, bigint> {
  const mem = new Map<number, bigint>();
  const mask = dataWidth >= 64 ? 0xffff_ffff_ffff_ffffn : (1n << BigInt(dataWidth)) - 1n;
  const lines = text.split(/\r?\n/);
  let addr = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line || /^v2\.0\s+raw$/i.test(line) || /^v3\.0\s+hex/i.test(line)) {
      continue;
    }

    const colonMatch = line.match(/^([0-9a-f]+)\s*:\s*(.*)$/i);
    let tokens: string[];
    if (colonMatch) {
      addr = parseInt(colonMatch[1], 16);
      tokens = colonMatch[2].trim().split(/\s+/).filter(Boolean);
    } else {
      tokens = line.split(/\s+/).filter(Boolean);
    }

    for (const tok of tokens) {
      const rle = tok.match(/^(\d+)\*([0-9a-f]+)$/i);
      if (rle) {
        const count = Math.min(65536, parseInt(rle[1], 10));
        const val = BigInt('0x' + rle[2]) & mask;
        for (let i = 0; i < count; i++) {
          if (val !== 0n) mem.set(addr, val);
          addr++;
        }
      } else {
        const pair = tok.match(/^([0-9a-f]+):([0-9a-f]+)$/i);
        if (pair) {
          const a = parseInt(pair[1], 16);
          const v = BigInt('0x' + pair[2]) & mask;
          if (v !== 0n) mem.set(a, v);
          addr = a + 1;
        } else if (/^[0-9a-f]+$/i.test(tok)) {
          const v = BigInt('0x' + tok) & mask;
          if (v !== 0n) mem.set(addr, v);
          addr++;
        }
      }
    }
  }
  return mem;
}

export function serializeHexImage(
  mem: ReadonlyMap<number, bigint>,
  dataWidth: number,
  addrWidth: number,
  format: HexImageFormat = 'v3.0 hex words addressed'
): string {
  const hexDigits = Math.max(1, Math.ceil(dataWidth / 4));
  const addrDigits = Math.max(2, Math.ceil(addrWidth / 4));
  const maxEntries = Math.min(1 << addrWidth, 4096);

  // Find highest non-zero address up to cap
  let maxUsed = -1;
  mem.forEach((v, a) => {
    if (v !== 0n && a >= 0 && a < maxEntries && a > maxUsed) maxUsed = a;
  });
  const len = Math.max(16, Math.ceil((maxUsed + 1) / 16) * 16);

  if (format === 'v2.0 raw') {
    const outTokens: string[] = [];
    let i = 0;
    while (i < len) {
      const val = (mem.get(i) ?? 0n).toString(16);
      let run = 1;
      while (i + run < len && ((mem.get(i + run) ?? 0n).toString(16)) === val) run++;
      outTokens.push(run > 3 ? `${run}*${val}` : Array(run).fill(val).join(' '));
      i += run;
    }
    return `v2.0 raw\n${outTokens.join(' ')}\n`;
  }

  if (format === 'v3.0 hex words plain') {
    const lines: string[] = ['v3.0 hex words plain'];
    for (let row = 0; row < len; row += 16) {
      const words: string[] = [];
      for (let c = 0; c < 16 && row + c < maxEntries; c++) {
        words.push((mem.get(row + c) ?? 0n).toString(16).padStart(hexDigits, '0'));
      }
      lines.push(words.join(' '));
    }
    return lines.join('\n') + '\n';
  }

  const lines: string[] = ['v3.0 hex words addressed'];
  for (let row = 0; row < len; row += 16) {
    const aStr = row.toString(16).padStart(addrDigits, '0');
    const words: string[] = [];
    for (let c = 0; c < 16 && row + c < maxEntries; c++) {
      words.push((mem.get(row + c) ?? 0n).toString(16).padStart(hexDigits, '0'));
    }
    lines.push(`${aStr}: ${words.join(' ')}`);
  }
  return lines.join('\n') + '\n';
}

/** Compact sparse representation for storage in component `params.contents`. */
export function serializeCompactMemory(mem: ReadonlyMap<number, bigint>): string {
  const pairs: string[] = [];
  Array.from(mem.entries())
    .sort((a, b) => a[0] - b[0])
    .forEach(([addr, val]) => {
      if (val !== 0n) pairs.push(`${addr.toString(16)}:${val.toString(16).toUpperCase()}`);
    });
  return pairs.join(' ');
}
