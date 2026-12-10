import { ComponentInstance } from '@/core/types';
import {
  applyOutputMode,
  BIT_E,
  BIT_ONE,
  BIT_Z,
  BIT_ZERO,
  combineValues,
  errorValue,
  extendLogicWidth,
  formatLogicValue,
  getBit,
  isFullyDefined,
  knownValue,
  logicAnd,
  logicNot,
  logicOr,
  logicXor,
  LogicValue,
  makeLogicValue,
  repeatBit,
  setBit,
  unknownValue
} from '../LogicValue';

export interface EvalContext {
  getPort: (pinId: string) => LogicValue;
  isConnected: (pinId: string) => boolean;
  setPort: (pinId: string, val: LogicValue, delay?: number) => void;
  getState: <T>(key: string, init: () => T) => T;
  setDisplay?: (display: Record<string, unknown>) => void;
  halfClockCycle: number;
  simTimeSec: number;
}

function getWidth(inst: ComponentInstance, key = 'width', fallback = 1): number {
  const n = Number(inst.params[key]);
  return Number.isFinite(n) && n >= 1 ? Math.min(64, Math.floor(n)) : fallback;
}

function parseHexBigInt(raw: unknown, width: number): LogicValue {
  const str = String(raw ?? '0').trim().replace(/^0x/i, '');
  try {
    const v = str ? BigInt('0x' + str) : 0n;
    return knownValue(width, v);
  } catch {
    return knownValue(width, 0n);
  }
}

export function evaluateCoreLogicComponent(inst: ComponentInstance, ctx: EvalContext): boolean {
  const id = inst.defId;
  const w = getWidth(inst);

  switch (id) {
    // ---------------- WIRING ----------------
    case 'pin_in': {
      const behavior = String(inst.params.behavior ?? 'simple');
      const rawVal = String(inst.params.value ?? '0').trim().toUpperCase();
      let drive: LogicValue;
      if (behavior === 'tristate' && (rawVal === 'Z' || rawVal === 'U' || rawVal === '?')) {
        drive = unknownValue(w);
      } else {
        drive = parseHexBigInt(rawVal, w);
      }
      ctx.setPort('out', drive, 1);
      ctx.setDisplay?.({ kind: 'pin', label: formatLogicValue(drive, w > 4 ? '16' : '2'), bit: drive === BIT_ONE ? '1' : drive === BIT_ZERO ? '0' : 'Z', width: w });
      return true;
    }

    case 'pin_out': {
      const v = ctx.getPort('in');
      ctx.setDisplay?.({
        kind: 'pin',
        label: formatLogicValue(v, w > 4 ? '16' : '2'),
        bit: v === BIT_ONE ? '1' : v === BIT_ZERO ? '0' : v === BIT_E ? 'E' : v === BIT_Z ? 'Z' : 'BUS',
        width: w
      });
      return true;
    }

    case 'probe': {
      const v = ctx.getPort('in');
      ctx.setDisplay?.({
        kind: 'probe',
        label: formatLogicValue(v, String(inst.params.radix ?? '16') as '2' | '10' | '10s' | '16'),
        width: v.width
      });
      return true;
    }

    case 'noconnect':
    case 'text_note':
    case 'tunnel':
    case 'splitter':
    case 'pull_resistor':
      return true;

    case 'clock': {
      const hi = Math.max(1, Math.floor(Number(inst.params.highTicks ?? 1)));
      const lo = Math.max(1, Math.floor(Number(inst.params.lowTicks ?? 1)));
      const phase = Math.max(0, Math.floor(Number(inst.params.phaseOffset ?? 0)));
      const cycle = hi + lo;
      const pos = (ctx.halfClockCycle + phase) % cycle;
      const outBit = pos < lo ? BIT_ZERO : BIT_ONE;
      ctx.setPort('out', outBit, 1);
      ctx.setDisplay?.({ kind: 'clock', high: outBit === BIT_ONE });
      return true;
    }

    case 'por': {
      const dur = Math.max(0.1, Number(inst.params.duration ?? 2));
      const trans = String(inst.params.transition ?? 'htol');
      const startHigh = trans === 'htol';
      const done = ctx.simTimeSec >= dur;
      const bit = done ? (startHigh ? BIT_ZERO : BIT_ONE) : startHigh ? BIT_ONE : BIT_ZERO;
      ctx.setPort('out', bit, 1);
      return true;
    }

    case 'constant': {
      ctx.setPort('out', parseHexBigInt(inst.params.value ?? '1', w), 1);
      return true;
    }

    case 'power': {
      ctx.setPort('out', repeatBit(BIT_ONE, w), 1);
      return true;
    }

    case 'digital_ground': {
      ctx.setPort('out', repeatBit(BIT_ZERO, w), 1);
      return true;
    }

    case 'transistor': {
      const isN = inst.params.type === 'n';
      const desired = isN ? BIT_ONE : BIT_ZERO;
      const masked = isN ? BIT_ONE : BIT_ZERO;
      const gate = ctx.getPort('gate');
      const inp = ctx.getPort('src');
      if (!isFullyDefined(gate)) {
        let out = errorValue(w);
        for (let i = 0; i < w; i++) {
          if (getBit(inp, i) === BIT_Z) out = setBit(out, i, BIT_Z);
        }
        ctx.setPort('drain', out, 1);
        return true;
      }
      if (gate !== desired) {
        ctx.setPort('drain', unknownValue(w), 1);
        return true;
      }
      let out = inp;
      for (let i = 0; i < w; i++) {
        if (getBit(inp, i) === masked) out = setBit(out, i, BIT_Z);
      }
      ctx.setPort('drain', out, 1);
      return true;
    }

    case 'transmission_gate': {
      const g0 = ctx.getPort('gp');
      const g1 = ctx.getPort('gn');
      const inp = ctx.getPort('src');
      if (g0 === BIT_ZERO && g1 === BIT_ONE) {
        ctx.setPort('drain', inp, 1);
      } else if (g0 === BIT_ONE && g1 === BIT_ZERO) {
        ctx.setPort('drain', unknownValue(w), 1);
      } else {
        let out = errorValue(w);
        for (let i = 0; i < w; i++) {
          if (getBit(inp, i) === BIT_Z) out = setBit(out, i, BIT_Z);
        }
        ctx.setPort('drain', out, 1);
      }
      return true;
    }

    case 'bit_extender': {
      const win = getWidth(inst, 'inWidth', 8);
      const wout = getWidth(inst, 'outWidth', 16);
      const mode = String(inst.params.extType ?? 'sign') as 'zero' | 'one' | 'sign' | 'bit';
      const inp = ctx.getPort('in');
      const extBit = mode === 'bit' ? ctx.getPort('ext') : undefined;
      ctx.setPort('out', extendLogicWidth(inp.width === 0 ? unknownValue(win) : inp, wout, mode, extBit), 1);
      return true;
    }

    // ---------------- GATES ----------------
    case 'gate_not': {
      const outMode = (inst.params.outMode ?? '01') as '01' | '0Z' | 'Z1';
      if (!ctx.isConnected('in')) {
        ctx.setPort('out', applyOutputMode(errorValue(w), outMode), 1);
        return true;
      }
      ctx.setPort('out', applyOutputMode(logicNot(ctx.getPort('in')), outMode), 1);
      return true;
    }

    case 'gate_buffer': {
      const outMode = (inst.params.outMode ?? '01') as '01' | '0Z' | 'Z1';
      if (!ctx.isConnected('in')) {
        ctx.setPort('out', applyOutputMode(errorValue(w), outMode), 1);
        return true;
      }
      ctx.setPort('out', applyOutputMode(ctx.getPort('in'), outMode), 1);
      return true;
    }

    case 'gate_and':
    case 'gate_nand':
    case 'gate_or':
    case 'gate_nor':
    case 'gate_xor':
    case 'gate_xnor':
    case 'gate_odd_parity':
    case 'gate_even_parity': {
      const n = Math.max(2, Math.min(16, Math.floor(Number(inst.params.inputs ?? 2))));
      const outMode = (inst.params.outMode ?? '01') as '01' | '0Z' | 'Z1';
      const connectedVals: LogicValue[] = [];
      for (let i = 0; i < n; i++) {
        const pid = `in${i}`;
        if (ctx.isConnected(pid)) {
          let v = ctx.getPort(pid);
          if (inst.params[`negate${i}`]) v = logicNot(v);
          connectedVals.push(v);
        }
      }
      if (connectedVals.length === 0) {
        ctx.setPort('out', applyOutputMode(errorValue(w), outMode), 1);
        return true;
      }

      let res: LogicValue;
      if (id === 'gate_and' || id === 'gate_nand') {
        res = connectedVals[0];
        for (let i = 1; i < connectedVals.length; i++) res = logicAnd(res, connectedVals[i]);
        if (id === 'gate_nand') res = logicNot(res);
      } else if (id === 'gate_or' || id === 'gate_nor') {
        res = connectedVals[0];
        for (let i = 1; i < connectedVals.length; i++) res = logicOr(res, connectedVals[i]);
        if (id === 'gate_nor') res = logicNot(res);
      } else if (
        id === 'gate_odd_parity' ||
        id === 'gate_even_parity' ||
        (inst.params.xorBehav ?? inst.params.xorMode) === 'odd'
      ) {
        res = connectedVals[0];
        for (let i = 1; i < connectedVals.length; i++) res = logicXor(res, connectedVals[i]);
        if (id === 'gate_xnor' || id === 'gate_even_parity') res = logicNot(res);
      } else {
        // Logisim default XOR_ONE: 1 iff exactly one connected input bit is 1, and any Z/E -> E
        res = knownValue(w, 0n);
        for (let b = 0; b < w; b++) {
          let ones = 0;
          let hasUndefined = false;
          for (const cv of connectedVals) {
            const bit = getBit(cv, b);
            if (bit === BIT_E || bit === BIT_Z) {
              hasUndefined = true;
              break;
            }
            if (bit === BIT_ONE) ones++;
          }
          if (hasUndefined) {
            res = setBit(res, b, BIT_E);
          } else {
            res = setBit(res, b, ones === 1 ? BIT_ONE : BIT_ZERO);
          }
        }
        if (id === 'gate_xnor') res = logicNot(res);
      }

      ctx.setPort('out', applyOutputMode(res, outMode), 1);
      return true;
    }

    case 'tristate_buf':
    case 'tristate_inv':
    case 'controlled_inverter': {
      const ctrl = ctx.getPort('en');
      const inp = ctx.getPort('in');
      if (ctrl === BIT_ONE) {
        ctx.setPort('out', id === 'tristate_buf' ? inp : logicNot(inp), 1);
      } else if (ctrl === BIT_E) {
        ctx.setPort('out', errorValue(w), 1);
      } else {
        ctx.setPort('out', unknownValue(w), 1);
      }
      return true;
    }

    case 'pla': {
      const wout = getWidth(inst, 'outWidth', 2);
      const inp = ctx.getPort('in');
      const rawTable = String(inst.params.table ?? '').trim();
      if (!rawTable) {
        ctx.setPort('out', knownValue(wout, 0n), 1);
        return true;
      }
      let outVal = 0n;
      const inBits = BigInt(inp.value);
      const inKnown = isFullyDefined(inp);
      for (const line of rawTable.split(/\r?\n/)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 2) continue;
        const [pat, outPat] = parts;
        let matches = true;
        for (let i = 0; i < pat.length; i++) {
          const ch = pat[pat.length - 1 - i].toLowerCase();
          if (ch === 'x' || ch === '-') continue;
          const bit = inKnown ? ((inBits >> BigInt(i)) & 1n) === 1n : true;
          if ((ch === '1') !== bit) {
            matches = false;
            break;
          }
        }
        if (matches) {
          outVal = BigInt('0b' + outPat.replace(/[^01]/g, '0'));
          break;
        }
      }
      ctx.setPort('out', knownValue(wout, outVal), 1);
      return true;
    }

    // ---------------- PLEXERS (delay = 3) ----------------
    case 'mux': {
      const selBits = Math.max(1, Math.min(8, Math.floor(Number(inst.params.selectBits ?? 1))));
      const sel = ctx.getPort('sel');
      const hasEn = Boolean(inst.params.enable);
      const en = hasEn && ctx.isConnected('en') ? ctx.getPort('en') : BIT_ONE;
      const disZ = inst.params.disabled === 'Z';

      if (en === BIT_ZERO) {
        ctx.setPort('out', disZ ? unknownValue(w) : knownValue(w, 0n), 3);
      } else if (en === BIT_E) {
        ctx.setPort('out', errorValue(w), 3);
      } else if (sel.error !== 0n) {
        ctx.setPort('out', errorValue(w), 3);
      } else if (sel.unknown !== 0n) {
        ctx.setPort('out', unknownValue(w), 3);
      } else {
        const idx = Number(sel.value) & ((1 << selBits) - 1);
        ctx.setPort('out', ctx.getPort(`d${idx}`), 3);
      }
      return true;
    }

    case 'demux': {
      const selBits = Math.max(1, Math.min(8, Math.floor(Number(inst.params.selectBits ?? 1))));
      const n = 1 << selBits;
      const sel = ctx.getPort('sel');
      const data = ctx.getPort('in');
      const hasEn = Boolean(inst.params.enable);
      const en = hasEn && ctx.isConnected('en') ? ctx.getPort('en') : BIT_ONE;
      const tri = Boolean(inst.params.tristate);
      const disZ = inst.params.disabled === 'Z';
      const offVal = tri ? unknownValue(w) : knownValue(w, 0n);

      if (en === BIT_ZERO) {
        const v = disZ ? unknownValue(w) : knownValue(w, 0n);
        for (let i = 0; i < n; i++) ctx.setPort(`y${i}`, v, 3);
      } else if (en === BIT_E || sel.error !== 0n) {
        const v = errorValue(w);
        for (let i = 0; i < n; i++) ctx.setPort(`y${i}`, v, 3);
      } else if (sel.unknown !== 0n) {
        const v = unknownValue(w);
        for (let i = 0; i < n; i++) ctx.setPort(`y${i}`, v, 3);
      } else {
        const idx = Number(sel.value) & (n - 1);
        for (let i = 0; i < n; i++) {
          ctx.setPort(`y${i}`, i === idx ? data : offVal, 3);
        }
      }
      return true;
    }

    case 'decoder': {
      const selBits = Math.max(1, Math.min(8, Math.floor(Number(inst.params.selectBits ?? 1))));
      const n = 1 << selBits;
      const sel = ctx.getPort('sel');
      const hasEn = inst.params.enable !== false;
      const en = hasEn && ctx.isConnected('en') ? ctx.getPort('en') : BIT_ONE;
      const tri = Boolean(inst.params.tristate);
      const disZ = inst.params.disabled === 'Z';
      const offBit = tri ? BIT_Z : BIT_ZERO;

      if (en === BIT_ZERO) {
        const v = disZ ? BIT_Z : BIT_ZERO;
        for (let i = 0; i < n; i++) ctx.setPort(`y${i}`, v, 3);
      } else if (en === BIT_E || sel.error !== 0n) {
        for (let i = 0; i < n; i++) ctx.setPort(`y${i}`, BIT_E, 3);
      } else if (sel.unknown !== 0n) {
        for (let i = 0; i < n; i++) ctx.setPort(`y${i}`, BIT_Z, 3);
      } else {
        const idx = Number(sel.value) & (n - 1);
        for (let i = 0; i < n; i++) {
          ctx.setPort(`y${i}`, i === idx ? BIT_ONE : offBit, 3);
        }
      }
      return true;
    }

    case 'priority_encoder': {
      const selBits = Math.max(1, Math.min(8, Math.floor(Number(inst.params.selectBits ?? 3))));
      const n = 1 << selBits;
      const enIn = ctx.isConnected('enIn') ? ctx.getPort('enIn') : BIT_ONE;
      const disZ = inst.params.disabled === 'Z';

      if (enIn === BIT_ZERO) {
        ctx.setPort('out', disZ ? unknownValue(selBits) : knownValue(selBits, 0n), 3);
        ctx.setPort('enOut', BIT_ZERO, 3);
        ctx.setPort('gs', BIT_ZERO, 3);
        return true;
      }

      let winner = -1;
      for (let i = n - 1; i >= 0; i--) {
        if (ctx.getPort(`i${i}`) === BIT_ONE) {
          winner = i;
          break;
        }
      }
      if (winner >= 0) {
        ctx.setPort('out', knownValue(selBits, winner), 3);
        ctx.setPort('enOut', BIT_ZERO, 3);
        ctx.setPort('gs', BIT_ONE, 3);
      } else {
        ctx.setPort('out', unknownValue(selBits), 3);
        ctx.setPort('enOut', BIT_ONE, 3);
        ctx.setPort('gs', BIT_ZERO, 3);
      }
      return true;
    }

    case 'bit_selector': {
      const inWidth = getWidth(inst, 'width', 8);
      const grp = getWidth(inst, 'group', 1);
      const data = ctx.getPort('in');
      const sel = ctx.getPort('sel');
      if (!isFullyDefined(sel)) {
        ctx.setPort('out', unknownValue(grp), 3);
        return true;
      }
      const shift = Number(sel.value) * grp;
      let out = knownValue(grp, 0n);
      for (let i = 0; i < grp; i++) {
        const srcIdx = shift + i;
        out = setBit(out, i, srcIdx < inWidth ? getBit(data, srcIdx) : BIT_ZERO);
      }
      ctx.setPort('out', out, 3);
      return true;
    }

    // ---------------- BFH-PRAKTIKA ----------------
    case 'bin_to_bcd': {
      const binW = getWidth(inst, 'binBits', 9);
      const ports = Math.floor(Math.log10(1 << binW)) + 1;
      const inp = ctx.getPort('in');
      let val = isFullyDefined(inp) ? Number(inp.value) : -1;
      for (let i = ports; i > 0; i--) {
        const pow = Math.pow(10, i - 1);
        const digit = Math.floor(val / pow);
        ctx.setPort(`d${ports - i}`, knownValue(4, digit), 1);
        val -= digit * pow;
      }
      return true;
    }

    case 'bcd_to_7seg': {
      const inp = ctx.getPort('bcd');
      const table = [0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110, 0b1101101, 0b1111101, 0b0000111, 0b1111111, 0b1101111];
      const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
      if (isFullyDefined(inp) && Number(inp.value) <= 9) {
        const mask = table[Number(inp.value)];
        segs.forEach((s, idx) => ctx.setPort(s, ((mask >> idx) & 1) !== 0 ? BIT_ONE : BIT_ZERO, 1));
      } else {
        segs.forEach((s) => ctx.setPort(s, BIT_Z, 1));
      }
      return true;
    }

    default:
      return false;
  }
}

export { combineValues, makeLogicValue };
