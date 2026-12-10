import { ComponentInstance } from '@/core/types';
import {
  BIT_E,
  BIT_ONE,
  BIT_Z,
  BIT_ZERO,
  errorValue,
  formatLogicValue,
  getBit,
  isFullyDefined,
  knownValue,
  logicNot,
  LogicValue,
  unknownValue,
  widthMask
} from '../LogicValue';
import { EvalContext } from './coreLogic';

interface ClockState {
  prevClk: LogicValue;
}

function getWidth(inst: ComponentInstance, key = 'width', fallback = 1): number {
  const n = Number(inst.params[key]);
  return Number.isFinite(n) && n >= 1 ? Math.min(64, Math.floor(n)) : fallback;
}

function parseHexOrDecBigInt(raw: unknown, fallback = 0n): bigint {
  if (typeof raw === 'bigint') return raw;
  if (typeof raw === 'number' && Number.isFinite(raw)) return BigInt(Math.trunc(raw));
  const str = String(raw ?? '').trim();
  if (!str) return fallback;
  try {
    if (/^0x/i.test(str) || /[a-f]/i.test(str)) {
      return BigInt('0x' + str.replace(/^0x/i, ''));
    }
    return BigInt(str);
  } catch {
    return fallback;
  }
}

function isClockTriggered(state: ClockState, curClk: LogicValue, trigger: string): boolean {
  const prev = state.prevClk;
  let fired = false;
  if (trigger === 'high') {
    fired = curClk === BIT_ONE;
  } else if (trigger === 'low') {
    fired = curClk === BIT_ZERO;
  } else if (trigger === 'falling') {
    fired = prev === BIT_ONE && curClk === BIT_ZERO;
  } else {
    fired = prev === BIT_ZERO && curClk === BIT_ONE;
  }
  if (curClk === BIT_ZERO || curClk === BIT_ONE) {
    state.prevClk = curClk;
  }
  return fired;
}

function splitMix64(x: bigint): bigint {
  let z = (x + 0x9e3779b97f4a7c15n) & 0xffff_ffff_ffff_ffffn;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffff_ffff_ffff_ffffn;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffff_ffff_ffff_ffffn;
  return (z ^ (z >> 31n)) & 0xffff_ffff_ffff_ffffn;
}

function rotl64(x: bigint, k: number): bigint {
  return ((x << BigInt(k)) | (x >> BigInt(64 - k))) & 0xffff_ffff_ffff_ffffn;
}

function parseMemoryContents(raw: unknown, mask: bigint): Map<number, bigint> {
  const mem = new Map<number, bigint>();
  if (raw instanceof Map) {
    raw.forEach((v, k) => mem.set(Number(k), BigInt(v) & mask));
    return mem;
  }
  if (Array.isArray(raw)) {
    raw.forEach((entry, idx) => {
      const val = parseHexOrDecBigInt(entry, 0n) & mask;
      if (val !== 0n) mem.set(idx, val);
    });
    return mem;
  }
  const text = String(raw ?? '').trim();
  if (!text) return mem;

  // Support Logisim v2.0 raw / v3.0 hex words and compact addr:val notation
  const lines = text.split(/\r?\n/);
  let addr = 0;
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line || /^v2\.0\s+raw$/i.test(line) || /^v3\.0\s+hex/i.test(line)) continue;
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
        const inlineAddr = tok.match(/^([0-9a-f]+):([0-9a-f]+)$/i);
        if (inlineAddr) {
          const a = parseInt(inlineAddr[1], 16);
          const v = BigInt('0x' + inlineAddr[2]) & mask;
          if (v !== 0n) mem.set(a, v);
          addr = a + 1;
        } else {
          const val = parseHexOrDecBigInt(tok, 0n) & mask;
          if (val !== 0n) mem.set(addr, val);
          addr++;
        }
      }
    }
  }
  return mem;
}

const HEX_SEVEN_SEG = [
  0x3f, // 0
  0x06, // 1
  0x5b, // 2
  0x4f, // 3
  0x66, // 4
  0x6d, // 5
  0x7d, // 6
  0x07, // 7
  0x7f, // 8
  0x6f, // 9
  0x77, // A
  0x7c, // b
  0x39, // C
  0x5e, // d
  0x79, // E
  0x71  // F
];

interface FfState extends ClockState {
  q: LogicValue;
  conflict: boolean;
}

function evalFlipFlop(inst: ComponentInstance, ctx: EvalContext): boolean {
  const id = inst.defId;
  const trigger = String(inst.params.trigger ?? 'rising');
  const state = ctx.getState<FfState>('ff', () => ({
    prevClk: BIT_Z,
    q: BIT_ZERO,
    conflict: false
  }));

  const clr = ctx.getPort('clr');
  const pre = ctx.getPort('pre');
  const clk = ctx.getPort('clk');

  // Consume clock edge even if async preset/clear active
  const triggered = isClockTriggered(state, clk, trigger);

  if (clr === BIT_ONE) {
    state.q = BIT_ZERO;
    state.conflict = false;
  } else if (pre === BIT_ONE) {
    state.q = BIT_ONE;
    state.conflict = false;
  } else if (triggered) {
    state.conflict = false;
    if (id === 'dff') {
      const d = ctx.getPort('d');
      if (d === BIT_ZERO || d === BIT_ONE) state.q = d;
    } else if (id === 'tff') {
      const t = ctx.getPort('t');
      if (t === BIT_ONE) state.q = state.q === BIT_ONE ? BIT_ZERO : BIT_ONE;
    } else if (id === 'jkff') {
      const j = ctx.getPort('j');
      const k = ctx.getPort('k');
      if ((j === BIT_ZERO || j === BIT_ONE) && (k === BIT_ZERO || k === BIT_ONE)) {
        if (j === BIT_ONE && k === BIT_ZERO) state.q = BIT_ONE;
        else if (j === BIT_ZERO && k === BIT_ONE) state.q = BIT_ZERO;
        else if (j === BIT_ONE && k === BIT_ONE) {
          state.q = state.q === BIT_ONE ? BIT_ZERO : BIT_ONE;
        }
      }
    } else if (id === 'srff') {
      const s = ctx.getPort('s');
      const r = ctx.getPort('r');
      if ((s === BIT_ZERO || s === BIT_ONE) && (r === BIT_ZERO || r === BIT_ONE)) {
        if (s === BIT_ONE && r === BIT_ZERO) state.q = BIT_ONE;
        else if (s === BIT_ZERO && r === BIT_ONE) state.q = BIT_ZERO;
        else if (s === BIT_ONE && r === BIT_ONE) state.conflict = true;
      }
    }
  }

  ctx.setPort('q', state.q, 5);
  ctx.setPort('nq', logicNot(state.q), 5);
  ctx.setDisplay?.({
    kind: 'ff',
    q: formatLogicValue(state.q, '2'),
    conflict: state.conflict
  });
  return true;
}

interface RamPortSpec {
  addrPin: string;
  dinPin: string;
  doutPin: string;
  wePin: string;
  oePin: string;
  clkPin: string;
  prevKey: string;
  latchedKey: string;
}

function evalMemoryPort(
  inst: ComponentInstance,
  ctx: EvalContext,
  mem: Map<number, bigint>,
  spec: RamPortSpec,
  addrWidth: number,
  dataWidth: number,
  lineCount: number,
  asyncRead: boolean,
  trigger: string,
  misalignedErr: boolean
): void {
  const addrVal = ctx.getPort(spec.addrPin);
  const we = ctx.getPort(spec.wePin);
  const oe = ctx.getPort(spec.oePin);
  const clk = ctx.getPort(spec.clkPin);
  const dataMask = widthMask(dataWidth);
  const maxAddr = (1n << BigInt(addrWidth)) - 1n;

  const clkState = ctx.getState<ClockState>(spec.prevKey, () => ({ prevClk: BIT_Z }));
  const syncState = ctx.getState<{ latched: LogicValue }>(spec.latchedKey, () => ({
    latched: knownValue(dataWidth, 0n)
  }));
  const triggered = isClockTriggered(clkState, clk, trigger);

  const addrDefined = isFullyDefined(addrVal);
  const baseAddr = addrDefined ? Number(addrVal.value & maxAddr) : -1;
  const isMisaligned = misalignedErr && addrDefined && lineCount > 1 && baseAddr % lineCount !== 0;

  if (triggered && we !== BIT_ZERO && addrDefined && !isMisaligned) {
    const readBehav = String(inst.params.readbehav ?? 'war');
    if (readBehav === 'raw') {
      const oldWord = mem.get(baseAddr) ?? 0n;
      syncState.latched = knownValue(dataWidth, oldWord);
    }
    for (let i = 0; i < lineCount; i++) {
      const pinName = lineCount === 1 ? spec.dinPin : `${spec.dinPin}${i}`;
      const dIn = ctx.isConnected(pinName)
        ? ctx.getPort(pinName)
        : ctx.getPort(spec.doutPin + (lineCount === 1 ? '' : String(i)));
      if (isFullyDefined(dIn)) {
        const v = dIn.value & dataMask;
        if (v === 0n) mem.delete(baseAddr + i);
        else mem.set(baseAddr + i, v);
      }
    }
    if (readBehav !== 'raw') {
      syncState.latched = knownValue(dataWidth, mem.get(baseAddr) ?? 0n);
    }
  } else if (triggered && we === BIT_ZERO && addrDefined && !isMisaligned) {
    syncState.latched = knownValue(dataWidth, mem.get(baseAddr) ?? 0n);
  }

  for (let i = 0; i < lineCount; i++) {
    const outPin = lineCount === 1 ? spec.doutPin : `${spec.doutPin}${i}`;
    if (oe === BIT_ZERO) {
      ctx.setPort(outPin, unknownValue(dataWidth), 10);
    } else if (addrVal.error !== 0n || isMisaligned) {
      ctx.setPort(outPin, errorValue(dataWidth), 10);
    } else if (!addrDefined) {
      ctx.setPort(outPin, unknownValue(dataWidth), 10);
    } else if (asyncRead) {
      const word = mem.get(baseAddr + i) ?? 0n;
      ctx.setPort(outPin, knownValue(dataWidth, word), 10);
    } else {
      const word = i === 0 ? syncState.latched : knownValue(dataWidth, mem.get(baseAddr + i) ?? 0n);
      ctx.setPort(outPin, word, 10);
    }
  }
}

export function evaluateMemoryAndIoComponent(inst: ComponentInstance, ctx: EvalContext): boolean {
  const id = inst.defId;

  switch (id) {
    // ---------------- MEMORY ----------------
    case 'dff':
    case 'tff':
    case 'jkff':
    case 'srff':
      return evalFlipFlop(inst, ctx);

    case 'register': {
      const w = getWidth(inst, 'width', 8);
      const trigger = String(inst.params.trigger ?? 'rising');
      const state = ctx.getState<ClockState & { val: LogicValue }>('reg', () => ({
        prevClk: BIT_Z,
        val: knownValue(w, 0n)
      }));
      if (state.val.width !== w) state.val = knownValue(w, state.val.value);

      const clr = ctx.getPort('clr');
      const clk = ctx.getPort('clk');
      const en = ctx.getPort('en');
      const triggered = isClockTriggered(state, clk, trigger);

      if (clr === BIT_ONE) {
        state.val = knownValue(w, 0n);
      } else if (triggered && en !== BIT_ZERO) {
        state.val = ctx.getPort('in');
      }

      ctx.setPort('out', state.val, 8);
      ctx.setDisplay?.({
        kind: 'register',
        value: formatLogicValue(state.val, '16'),
        width: w
      });
      return true;
    }

    case 'counter': {
      const w = getWidth(inst, 'width', 8);
      const mask = widthMask(w);
      const maxVal = parseHexOrDecBigInt(inst.params.max ?? inst.params.maxVal, mask) & mask;
      const onGoal = String(inst.params.ongoal ?? 'wrap');
      const trigger = String(inst.params.trigger ?? 'rising');

      const state = ctx.getState<ClockState & { count: bigint; err: boolean }>('cnt', () => ({
        prevClk: BIT_Z,
        count: 0n,
        err: false
      }));

      const clr = ctx.getPort('clr');
      const clk = ctx.getPort('clk');
      const ld = ctx.getPort('ld');
      const en = ctx.getPort('en');
      const ud = ctx.getPort('ud');
      const inp = ctx.getPort('in');
      const triggered = isClockTriggered(state, clk, trigger);

      if (clr === BIT_ONE) {
        state.count = 0n;
        state.err = false;
      } else if (triggered) {
        if (ld === BIT_ONE) {
          if (isFullyDefined(inp)) {
            const clipped = (inp.value & mask) > maxVal ? maxVal : inp.value & mask;
            state.count = clipped;
            state.err = false;
          } else {
            state.err = true;
          }
        } else if (en !== BIT_ZERO && !state.err) {
          const down = ud === BIT_ZERO;
          const atGoal = down ? state.count === 0n : state.count === maxVal;
          if (atGoal) {
            if (onGoal === 'wrap') {
              state.count = down ? maxVal : 0n;
            } else if (onGoal === 'continue') {
              state.count = down ? (state.count - 1n) & mask : (state.count + 1n) & mask;
            } else if (onGoal === 'load') {
              if (isFullyDefined(inp)) state.count = inp.value & maxVal & mask;
              else state.err = true;
            }
          } else {
            state.count = down ? (state.count - 1n) & mask : (state.count + 1n) & mask;
          }
        }
      }

      const outVal = state.err ? errorValue(w) : knownValue(w, state.count & mask);
      const down = ud === BIT_ZERO;
      const goalVal = down ? 0n : maxVal;
      const carry =
        clr === BIT_ONE
          ? BIT_ZERO
          : state.err
            ? BIT_E
            : state.count === goalVal
              ? BIT_ONE
              : BIT_ZERO;

      ctx.setPort('out', outVal, 8);
      ctx.setPort('carry', carry, 8);
      ctx.setDisplay?.({
        kind: 'counter',
        value: formatLogicValue(outVal, '16'),
        carry: carry === BIT_ONE
      });
      return true;
    }

    case 'shift_register': {
      const w = getWidth(inst, 'width', 1);
      const len = Math.max(1, Math.min(64, Math.floor(Number(inst.params.length ?? 8))));
      const parallel = inst.params.parallel !== false;
      const trigger = String(inst.params.trigger ?? 'rising');

      const state = ctx.getState<ClockState & { stages: LogicValue[] }>('sr', () => ({
        prevClk: BIT_Z,
        stages: Array.from({ length: len }, () => knownValue(w, 0n))
      }));
      if (state.stages.length !== len || state.stages[0]?.width !== w) {
        state.stages = Array.from({ length: len }, (_, i) => state.stages[i] ?? knownValue(w, 0n));
      }

      const clr = ctx.getPort('clr');
      const clk = ctx.getPort('clk');
      const sh = ctx.getPort('sh');
      const ld = ctx.getPort('ld');
      const triggered = isClockTriggered(state, clk, trigger);

      if (clr === BIT_ONE) {
        for (let i = 0; i < len; i++) state.stages[i] = knownValue(w, 0n);
      } else if (triggered) {
        if (parallel && ld === BIT_ONE) {
          for (let i = 0; i < len; i++) state.stages[i] = ctx.getPort(`in${i}`);
        } else if (sh !== BIT_ZERO) {
          for (let i = len - 1; i >= 1; i--) state.stages[i] = state.stages[i - 1];
          state.stages[0] = ctx.getPort('in');
        }
      }

      ctx.setPort('out', state.stages[len - 1], 4);
      if (parallel) {
        for (let i = 0; i < len; i++) {
          ctx.setPort(`out${i}`, state.stages[i], 4);
        }
      }
      ctx.setDisplay?.({
        kind: 'shift_register',
        value: state.stages.map((s) => formatLogicValue(s, '16')).join(' ')
      });
      return true;
    }

    case 'random': {
      const w = getWidth(inst, 'width', 8);
      const trigger = String(inst.params.trigger ?? 'rising');
      const seedParam = BigInt(Math.floor(Number(inst.params.seed ?? 0))) & 0xffff_ffff_ffff_ffffn;

      interface RngState extends ClockState {
        s0: bigint;
        s1: bigint;
        s2: bigint;
        s3: bigint;
        out: bigint;
        seedUsed: bigint;
      }

      const initRng = (seed: bigint): Omit<RngState, 'prevClk'> => {
        const eff = seed === 0n ? 0x123456789abcdef0n : seed;
        const s0 = splitMix64(eff);
        const s1 = splitMix64(s0);
        const s2 = splitMix64(s1);
        const s3 = splitMix64(s2);
        return { s0, s1, s2, s3, out: s0 & widthMask(w), seedUsed: seed };
      };

      const state = ctx.getState<RngState>('rng', () => ({
        prevClk: BIT_Z,
        ...initRng(seedParam)
      }));

      const rst = ctx.getPort('rst');
      const clk = ctx.getPort('clk');
      const nxt = ctx.getPort('nxt');
      const triggered = isClockTriggered(state, clk, trigger);

      if (rst === BIT_ONE || state.seedUsed !== seedParam) {
        Object.assign(state, initRng(seedParam));
      } else if (triggered && nxt !== BIT_ZERO) {
        const result = (rotl64((state.s0 + state.s3) & 0xffff_ffff_ffff_ffffn, 23) + state.s0) & 0xffff_ffff_ffff_ffffn;
        const t = (state.s1 << 17n) & 0xffff_ffff_ffff_ffffn;
        state.s2 ^= state.s0;
        state.s3 ^= state.s1;
        state.s1 ^= state.s2;
        state.s0 ^= state.s3;
        state.s2 ^= t;
        state.s3 = rotl64(state.s3, 45);
        state.out = result & widthMask(w);
      }

      const outVal = knownValue(w, state.out);
      ctx.setPort('out', outVal, 4);
      return true;
    }

    case 'ram': {
      const addrWidth = Math.max(2, Math.min(24, Math.floor(Number(inst.params.addrWidth ?? 8))));
      const dataWidth = getWidth(inst, 'dataWidth', 8);
      const mask = widthMask(dataWidth);
      const lineStr = String(inst.params.line ?? 'single');
      const lineCount = lineStr === 'octo' ? 8 : lineStr === 'quad' ? 4 : lineStr === 'double' ? 2 : 1;
      const asyncRead = Boolean(inst.params.asyncread ?? true);
      const trigger = String(inst.params.trigger ?? 'rising');
      const misalignedErr = inst.params.misaligned !== false;

      const mem = ctx.getState<Map<number, bigint>>('ram_mem', () =>
        parseMemoryContents(inst.params.contents, mask)
      );

      if (ctx.getPort('clr') === BIT_ONE) mem.clear();

      evalMemoryPort(
        inst,
        ctx,
        mem,
        {
          addrPin: 'addr',
          dinPin: 'din',
          doutPin: 'dout',
          wePin: 'we',
          oePin: 'oe',
          clkPin: 'clk',
          prevKey: 'ram_clk',
          latchedKey: 'ram_latch'
        },
        addrWidth,
        dataWidth,
        lineCount,
        asyncRead,
        trigger,
        misalignedErr
      );
      return true;
    }

    case 'dual_ram': {
      const addrWidth = Math.max(2, Math.min(24, Math.floor(Number(inst.params.addrWidth ?? 8))));
      const dataWidth = getWidth(inst, 'dataWidth', 8);
      const mask = widthMask(dataWidth);
      const lineStr = String(inst.params.line ?? 'single');
      const lineCount = lineStr === 'octo' ? 8 : lineStr === 'quad' ? 4 : lineStr === 'double' ? 2 : 1;
      const asyncRead = Boolean(inst.params.asyncread ?? true);
      const trigger = String(inst.params.trigger ?? 'rising');
      const misalignedErr = inst.params.misaligned !== false;

      const mem = ctx.getState<Map<number, bigint>>('dram_mem', () =>
        parseMemoryContents(inst.params.contents, mask)
      );
      if (ctx.getPort('clr') === BIT_ONE) mem.clear();

      evalMemoryPort(
        inst,
        ctx,
        mem,
        {
          addrPin: 'addrA',
          dinPin: 'dinA',
          doutPin: 'doutA',
          wePin: 'weA',
          oePin: 'oeA',
          clkPin: 'clkA',
          prevKey: 'dram_clkA',
          latchedKey: 'dram_latchA'
        },
        addrWidth,
        dataWidth,
        lineCount,
        asyncRead,
        trigger,
        misalignedErr
      );
      evalMemoryPort(
        inst,
        ctx,
        mem,
        {
          addrPin: 'addrB',
          dinPin: 'dinB',
          doutPin: 'doutB',
          wePin: 'weB',
          oePin: 'oeB',
          clkPin: 'clkB',
          prevKey: 'dram_clkB',
          latchedKey: 'dram_latchB'
        },
        addrWidth,
        dataWidth,
        lineCount,
        asyncRead,
        trigger,
        misalignedErr
      );
      return true;
    }

    case 'rom': {
      const addrWidth = Math.max(2, Math.min(24, Math.floor(Number(inst.params.addrWidth ?? 8))));
      const dataWidth = getWidth(inst, 'dataWidth', 8);
      const mask = widthMask(dataWidth);
      const lineStr = String(inst.params.line ?? 'single');
      const lineCount = lineStr === 'octo' ? 8 : lineStr === 'quad' ? 4 : lineStr === 'double' ? 2 : 1;
      const misalignedErr = inst.params.misaligned !== false;

      const cache = ctx.getState<{ raw: string; mem: Map<number, bigint> }>('rom', () => ({
        raw: '',
        mem: new Map()
      }));
      const rawStr = typeof inst.params.contents === 'string' ? inst.params.contents : JSON.stringify(inst.params.contents ?? '');
      if (cache.raw !== rawStr) {
        cache.raw = rawStr;
        cache.mem = parseMemoryContents(inst.params.contents, mask);
      }

      const addrVal = ctx.getPort('addr');
      const maxAddr = (1n << BigInt(addrWidth)) - 1n;
      const addrDefined = isFullyDefined(addrVal);
      const baseAddr = addrDefined ? Number(addrVal.value & maxAddr) : -1;
      const isMisaligned = misalignedErr && addrDefined && lineCount > 1 && baseAddr % lineCount !== 0;

      for (let i = 0; i < lineCount; i++) {
        const outPin = lineCount === 1 ? 'dout' : `dout${i}`;
        if (addrVal.error !== 0n || isMisaligned) {
          ctx.setPort(outPin, errorValue(dataWidth), 10);
        } else if (!addrDefined) {
          ctx.setPort(outPin, unknownValue(dataWidth), 10);
        } else {
          ctx.setPort(outPin, knownValue(dataWidth, cache.mem.get(baseAddr + i) ?? 0n), 10);
        }
      }
      return true;
    }

    case 'pla': {
      const inW = Math.max(1, Math.min(16, Math.floor(Number(inst.params.inputs ?? 4))));
      const outW = Math.max(1, Math.min(16, Math.floor(Number(inst.params.outputs ?? 4))));
      const csPol = String(inst.params.select ?? 'high');
      const cs = ctx.getPort('cs');
      const active = ctx.isConnected('cs') ? cs === (csPol === 'low' ? BIT_ZERO : BIT_ONE) : true;

      if (!active) {
        ctx.setPort('out', unknownValue(outW), 10);
        return true;
      }

      const inp = ctx.getPort('in');
      const rawTable = String(inst.params.contents ?? '').trim();
      if (!rawTable) {
        ctx.setPort('out', knownValue(outW, 0n), 10);
        return true;
      }
      // Each row: "<andPattern>:<orPattern>" e.g. "10x1:0110"
      const rows = rawTable.split(/[;\n]+/).map((r) => r.trim()).filter(Boolean);
      let outBits = 0n;
      let errBits = 0n;

      for (const row of rows) {
        const [andPat, orPat] = row.split(':').map((s) => s.trim());
        if (!andPat || !orPat) continue;
        let match: boolean | 'err' = true;
        for (let b = 0; b < inW; b++) {
          const ch = andPat[inW - 1 - b]?.toLowerCase() ?? 'x';
          if (ch === 'x' || ch === '-') continue;
          const bit = getBit(inp, b);
          if (bit === BIT_E || bit === BIT_Z) {
            match = 'err';
            break;
          }
          if ((ch === '1' && bit !== BIT_ONE) || (ch === '0' && bit !== BIT_ZERO)) {
            match = false;
            break;
          }
        }
        if (match === false) continue;
        for (let b = 0; b < outW; b++) {
          const och = orPat[outW - 1 - b];
          if (och === '1') {
            if (match === 'err') errBits |= 1n << BigInt(b);
            else outBits |= 1n << BigInt(b);
          }
        }
      }

      const val =
        errBits !== 0n
          ? { width: outW, error: errBits, unknown: errBits, value: outBits & ~errBits }
          : knownValue(outW, outBits);
      ctx.setPort('out', val, 10);
      return true;
    }

    // ---------------- I/O & EXTRA I/O ----------------
    case 'digital_button': {
      const passive = inst.params.press === 'passive';
      const pressed = Boolean(inst.params.pressed);
      const val = passive ? (pressed ? BIT_ZERO : BIT_ONE) : pressed ? BIT_ONE : BIT_ZERO;
      ctx.setPort('out', val, 1);
      ctx.setDisplay?.({ kind: 'button', pressed });
      return true;
    }

    case 'dip_switch': {
      const num = Math.max(1, Math.min(32, Math.floor(Number(inst.params.number ?? 8))));
      const mask = parseHexOrDecBigInt(inst.params.positions, 0n);
      for (let i = 0; i < num; i++) {
        const on = ((mask >> BigInt(i)) & 1n) !== 0n;
        ctx.setPort(`out${i}`, on ? BIT_ONE : BIT_ZERO, 1);
      }
      ctx.setDisplay?.({ kind: 'dip', number: num, positions: mask.toString() });
      return true;
    }

    case 'digital_switch': {
      const w = getWidth(inst, 'width', 1);
      const closed = Boolean(inst.params.closed);
      const out = closed ? ctx.getPort('in') : unknownValue(w);
      ctx.setPort('out', out, 1);
      ctx.setDisplay?.({ kind: 'switch', closed });
      return true;
    }

    case 'two_way_switch': {
      const w = getWidth(inst, 'width', 1);
      const mode = String(inst.params.mode ?? '1in2out');
      const pos = Number(inst.params.position ?? 0) === 1 ? 1 : 0;
      if (mode === '2in1out') {
        ctx.setPort('out', ctx.getPort(pos === 0 ? 'in0' : 'in1'), 1);
      } else {
        const inp = ctx.getPort('in');
        ctx.setPort('out0', pos === 0 ? inp : unknownValue(w), 1);
        ctx.setPort('out1', pos === 1 ? inp : unknownValue(w), 1);
      }
      ctx.setDisplay?.({ kind: 'two_way', pos });
      return true;
    }

    case 'digital_slider': {
      const w = Math.max(1, Math.min(8, getWidth(inst, 'width', 8)));
      const max = (1 << w) - 1;
      const v = Math.max(0, Math.min(max, Math.floor(Number(inst.params.value ?? 0))));
      ctx.setPort('out', knownValue(w, BigInt(v)), 1);
      ctx.setDisplay?.({ kind: 'slider', value: v, max });
      return true;
    }

    case 'joystick': {
      const bits = Math.max(2, Math.min(5, Math.floor(Number(inst.params.bits ?? 4))));
      const mid = 1 << (bits - 1);
      const x = Math.max(1, Math.min((1 << bits) - 1, Math.floor(Number(inst.params.x ?? mid))));
      const y = Math.max(1, Math.min((1 << bits) - 1, Math.floor(Number(inst.params.y ?? mid))));
      ctx.setPort('x', knownValue(bits, BigInt(x)), 1);
      ctx.setPort('y', knownValue(bits, BigInt(y)), 1);
      ctx.setDisplay?.({ kind: 'joystick', x, y, bits });
      return true;
    }

    case 'keyboard': {
      const buflen = Math.max(1, Math.min(256, Math.floor(Number(inst.params.buflen ?? 32))));
      const trigger = String(inst.params.trigger ?? 'rising');
      const state = ctx.getState<ClockState & { queue: number[]; lastQueued: string }>('kbd', () => ({
        prevClk: BIT_Z,
        queue: [],
        lastQueued: ''
      }));

      const bufferParam = String(inst.params.buffer ?? '');
      if (bufferParam !== state.lastQueued) {
        state.lastQueued = bufferParam;
        if (bufferParam) {
          for (const ch of bufferParam) {
            if (state.queue.length < buflen) state.queue.push(ch.charCodeAt(0) & 0x7f);
          }
        }
      }

      const clr = ctx.getPort('clr');
      const clk = ctx.getPort('clk');
      const re = ctx.getPort('re');
      const triggered = isClockTriggered(state, clk, trigger);

      if (clr === BIT_ONE) {
        state.queue = [];
      } else if (triggered && re !== BIT_ZERO && state.queue.length > 0) {
        state.queue.shift();
      }

      const head = state.queue.length > 0 ? state.queue[0] : 0;
      ctx.setPort('avl', state.queue.length > 0 ? BIT_ONE : BIT_ZERO, 11);
      ctx.setPort('out', knownValue(7, BigInt(head)), 9);
      ctx.setDisplay?.({
        kind: 'keyboard',
        text: state.queue.map((c) => String.fromCharCode(c)).join('')
      });
      return true;
    }

    case 'digital_led': {
      const activeHigh = (inst.params.active ?? inst.params.activeHigh) !== false;
      const inp = ctx.getPort('in');
      const lit = inp === (activeHigh ? BIT_ONE : BIT_ZERO);
      ctx.setDisplay?.({
        kind: 'led',
        lit,
        color: String(inst.params.color ?? '#F04020'),
        offColor: String(inst.params.offcolor ?? '#2A2F3A')
      });
      return true;
    }

    case 'two_pin_led': {
      const a = ctx.getPort('anode');
      const c = ctx.getPort('cathode');
      const bipolar = Boolean(inst.params.bipolar);
      let mode: 'off' | 'forward' | 'reverse' = 'off';
      if (a === BIT_ONE && c === BIT_ZERO) mode = 'forward';
      else if (bipolar && a === BIT_ZERO && c === BIT_ONE) mode = 'reverse';
      ctx.setDisplay?.({ kind: 'two_pin_led', state: mode });
      return true;
    }

    case 'rgb_led': {
      const activeHigh = (inst.params.active ?? inst.params.activeHigh) !== false;
      const onBit = activeHigh ? BIT_ONE : BIT_ZERO;
      const r = ctx.getPort('r') === onBit ? 1 : 0;
      const g = ctx.getPort('g') === onBit ? 1 : 0;
      const b = ctx.getPort('b') === onBit ? 1 : 0;
      ctx.setDisplay?.({ kind: 'rgb_led', r, g, b });
      return true;
    }

    case 'led_bar': {
      const cols = Math.max(1, Math.min(64, Math.floor(Number(inst.params.matrixcols ?? 8))));
      const inputType = String(inst.params.inputtype ?? 'column');
      const cells: Array<0 | 1 | 'E'> = [];
      if (inputType === 'row') {
        const bus = ctx.getPort('in');
        for (let i = 0; i < cols; i++) {
          const bit = getBit(bus, i);
          cells.push(bit === BIT_ONE ? 1 : bit === BIT_E || bit === BIT_Z ? 'E' : 0);
        }
      } else {
        for (let i = 0; i < cols; i++) {
          const bit = ctx.getPort(`in${i}`);
          cells.push(bit === BIT_ONE ? 1 : bit === BIT_E ? 'E' : 0);
        }
      }
      ctx.setDisplay?.({
        kind: 'led_bar',
        cells,
        color: String(inst.params.color ?? '#40EA40')
      });
      return true;
    }

    case 'seven_seg': {
      const activeHigh = (inst.params.active ?? inst.params.activeHigh) !== false;
      const onBit = activeHigh ? BIT_ONE : BIT_ZERO;
      const busMode = inst.params.inputmode === 'bus';
      const hasDp = inst.params.decimalPoint !== false;
      let mask = 0;
      if (busMode) {
        const bus = ctx.getPort('bus');
        for (let i = 0; i < 8; i++) {
          if (i === 7 && !hasDp) continue;
          if (getBit(bus, i) === onBit) mask |= 1 << i;
        }
      } else {
        const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
        for (let i = 0; i < 8; i++) {
          if (i === 7 && !hasDp) continue;
          if (ctx.getPort(names[i]) === onBit) mask |= 1 << i;
        }
      }
      ctx.setDisplay?.({
        kind: 'seven_seg',
        mask,
        color: String(inst.params.color ?? '#F02020')
      });
      return true;
    }

    case 'hex_digit': {
      const hex = ctx.getPort('hex');
      const dp = ctx.getPort('dp');
      const hasDp = inst.params.decimalPoint !== false;
      let mask = isFullyDefined(hex) ? HEX_SEVEN_SEG[Number(hex.value & 0xfn)] : 0;
      if (hasDp && dp === BIT_ONE) mask |= 0x80;
      ctx.setDisplay?.({
        kind: 'hex_digit',
        mask,
        hexChar: isFullyDefined(hex) ? Number(hex.value & 0xfn).toString(16).toUpperCase() : '',
        color: String(inst.params.color ?? '#F02020')
      });
      return true;
    }

    case 'led_matrix': {
      const cols = Math.max(1, Math.min(32, Math.floor(Number(inst.params.matrixcols ?? 5))));
      const rows = Math.max(1, Math.min(32, Math.floor(Number(inst.params.matrixrows ?? 7))));
      const inputType = String(inst.params.inputtype ?? 'column');
      const grid: number[][] = Array.from({ length: rows }, () => Array(cols).fill(0));

      if (inputType === 'column') {
        for (let c = 0; c < cols; c++) {
          const colVal = ctx.getPort(`col${c}`);
          for (let r = 0; r < rows; r++) {
            grid[r][c] = getBit(colVal, r) === BIT_ONE ? 1 : 0;
          }
        }
      } else if (inputType === 'row') {
        for (let r = 0; r < rows; r++) {
          const rowVal = ctx.getPort(`row${r}`);
          for (let c = 0; c < cols; c++) {
            grid[r][c] = getBit(rowVal, c) === BIT_ONE ? 1 : 0;
          }
        }
      } else {
        const rowBus = ctx.getPort('rows');
        const colBus = ctx.getPort('cols');
        for (let r = 0; r < rows; r++) {
          const rOn = getBit(rowBus, r) === BIT_ONE;
          for (let c = 0; c < cols; c++) {
            grid[r][c] = rOn && getBit(colBus, c) === BIT_ONE ? 1 : 0;
          }
        }
      }
      ctx.setDisplay?.({
        kind: 'led_matrix',
        cols,
        rows,
        grid,
        color: String(inst.params.color ?? '#40EA40')
      });
      return true;
    }

    case 'tty': {
      const rows = Math.max(1, Math.min(48, Math.floor(Number(inst.params.rows ?? 8))));
      const cols = Math.max(1, Math.min(120, Math.floor(Number(inst.params.cols ?? 32))));
      const trigger = String(inst.params.trigger ?? 'rising');
      const state = ctx.getState<ClockState & { lines: string[]; curRow: number }>('tty', () => ({
        prevClk: BIT_Z,
        lines: [''],
        curRow: 0
      }));

      const clr = ctx.getPort('clr');
      const clk = ctx.getPort('clk');
      const we = ctx.getPort('we');
      const inp = ctx.getPort('in');
      const triggered = isClockTriggered(state, clk, trigger);

      if (clr === BIT_ONE) {
        state.lines = [''];
        state.curRow = 0;
      } else if (triggered && we !== BIT_ZERO) {
        const ch = isFullyDefined(inp) ? String.fromCharCode(Number(inp.value & 0x7fn)) : '?';
        if (ch === '\f') {
          state.lines = [''];
          state.curRow = 0;
        } else if (ch === '\n' || ch === '\r') {
          state.lines.push('');
          if (state.lines.length > rows) state.lines.shift();
          state.curRow = state.lines.length - 1;
        } else if (ch === '\b') {
          const cur = state.lines[state.curRow] ?? '';
          state.lines[state.curRow] = cur.slice(0, -1);
        } else {
          let cur = state.lines[state.curRow] ?? '';
          if (cur.length >= cols) {
            state.lines.push('');
            if (state.lines.length > rows) state.lines.shift();
            state.curRow = state.lines.length - 1;
            cur = '';
          }
          state.lines[state.curRow] = cur + ch;
        }
      }

      ctx.setDisplay?.({ kind: 'tty', lines: [...state.lines] });
      return true;
    }

    case 'matrix_keypad': {
      const mode = String(inst.params.mode ?? 'raw');
      const pressedKey = String(inst.params.pressedKey ?? '');
      // 4x4 grid mapping "r,c" where r,c in 0..3
      const match = pressedKey.match(/^(\d),(\d)$/);
      const pr = match ? Number(match[1]) : -1;
      const pc = match ? Number(match[2]) : -1;

      for (let c = 0; c < 4; c++) {
        if (mode === 'pmod_kypd') {
          const active = c === pc && pr >= 0 && ctx.getPort(`row${pr}`) === BIT_ZERO;
          ctx.setPort(`col${c}`, active ? BIT_ZERO : BIT_ONE, 1);
        } else {
          const val = c === pc && pr >= 0 ? ctx.getPort(`row${pr}`) : BIT_Z;
          ctx.setPort(`col${c}`, val, 1);
        }
      }
      ctx.setDisplay?.({ kind: 'keypad', pressedKey });
      return true;
    }

    case 'ne555': {
      const mode = String(inst.params.mode ?? 'astable');
      const r1 = Math.max(100, Number(inst.params.r1 ?? 71660));
      const c1 = Math.max(1e-9, Number(inst.params.c1 ?? 10e-6));
      const r2 = 1000;
      const tHigh = Math.LN2 * (r1 + r2) * c1;
      const tLow = Math.LN2 * r2 * c1;
      const period = Math.max(1e-4, tHigh + tLow);

      if (mode === 'astable') {
        const phase = ctx.simTimeSec % period;
        ctx.setPort('out', phase < tHigh ? BIT_ONE : BIT_ZERO, 1);
      } else {
        const mono = ctx.getState<{ until: number; prevTrig: LogicValue }>('ne555', () => ({
          until: -1,
          prevTrig: BIT_ONE
        }));
        const trig = ctx.getPort('trig');
        if (mono.prevTrig === BIT_ONE && trig === BIT_ZERO) {
          mono.until = ctx.simTimeSec + 1.1 * r1 * c1;
        }
        mono.prevTrig = trig;
        ctx.setPort('out', ctx.simTimeSec < mono.until ? BIT_ONE : BIT_ZERO, 1);
      }
      return true;
    }

    case 'buzzer': {
      const freq = ctx.getPort('freq');
      const en = ctx.getPort('enable');
      ctx.setDisplay?.({
        kind: 'buzzer',
        active: en === BIT_ONE,
        freqHz: isFullyDefined(freq) ? Number(freq.value) : 0
      });
      return true;
    }

    case 'digital_scope': {
      const nCh = Math.max(1, Math.min(32, Math.floor(Number(inst.params.inputs ?? 3))));
      const nState = Math.max(4, Math.min(35, Math.floor(Number(inst.params.nState ?? 10))));
      const state = ctx.getState<ClockState & { samples: number[][] }>('dscope', () => ({
        prevClk: BIT_Z,
        samples: []
      }));
      const clr = ctx.getPort('clr');
      const en = ctx.getPort('en');
      const clk = ctx.getPort('clk');
      const triggered = isClockTriggered(state, clk, 'rising');
      if (clr === BIT_ONE) {
        state.samples = [];
      } else if (triggered && en !== BIT_ZERO) {
        const row: number[] = [];
        for (let i = 0; i < nCh; i++) {
          const v = ctx.getPort(`ch${i}`);
          row.push(v === BIT_ONE ? 1 : v === BIT_ZERO ? 0 : -1);
        }
        state.samples.push(row);
        if (state.samples.length > nState) state.samples.shift();
      }
      ctx.setDisplay?.({ kind: 'digital_scope', samples: state.samples });
      return true;
    }

    case 'rgb_video': {
      const state = ctx.getState<ClockState & { pixels: Record<string, string> }>('video', () => ({
        prevClk: BIT_Z,
        pixels: {}
      }));
      const rst = ctx.getPort('rst');
      const clk = ctx.getPort('clk');
      const we = ctx.getPort('we');
      const triggered = isClockTriggered(state, clk, 'rising');
      if (rst === BIT_ONE) {
        state.pixels = {};
      } else if (triggered && we !== BIT_ZERO) {
        const x = ctx.getPort('x');
        const y = ctx.getPort('y');
        const d = ctx.getPort('data');
        if (isFullyDefined(x) && isFullyDefined(y) && isFullyDefined(d)) {
          state.pixels[`${Number(x.value)},${Number(y.value)}`] = d.value.toString(16);
        }
      }
      ctx.setDisplay?.({ kind: 'rgb_video', pixelCount: Object.keys(state.pixels).length });
      return true;
    }

    default:
      return false;
  }
}
