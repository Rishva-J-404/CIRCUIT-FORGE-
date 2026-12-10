import { ComponentInstance, PinSpec } from '@/core/types';
import {
  BIT_E,
  BIT_ONE,
  BIT_Z,
  BIT_ZERO,
  getBit,
  knownValue,
  LogicValue,
  setBit
} from '../LogicValue';
import { EvalContext } from './coreLogic';

export interface BlifPortGroup {
  name: string;
  width: number;
  signals: string[]; // LSB to MSB signal names in net map
}

interface BlifNamesNode {
  kind: 'names';
  inputs: string[];
  output: string;
  onSet: boolean; // default true if last token of cover row is '1'
  rows: string[]; // cube patterns e.g. '1-0'
}

interface BlifLatchNode {
  kind: 'latch';
  input: string;
  output: string;
  control?: string;
  type: 're' | 'fe' | 'ah' | 'al';
  init: 0 | 1;
}

interface BlifGateNode {
  kind: 'gate';
  primitive: string;
  bindings: Record<string, string>;
}

export interface ParsedBlifModel {
  modelName: string;
  inputs: BlifPortGroup[];
  outputs: BlifPortGroup[];
  nodes: Array<BlifNamesNode | BlifLatchNode | BlifGateNode>;
}

function groupSignals(rawNames: string[]): BlifPortGroup[] {
  const buses = new Map<string, Map<number, string>>();
  const singles: string[] = [];

  for (const sig of rawNames) {
    const m = sig.match(/^(.*)\[(\d+)\]$/);
    if (m) {
      const base = m[1];
      const bit = parseInt(m[2], 10);
      if (!buses.has(base)) buses.set(base, new Map());
      buses.get(base)!.set(bit, sig);
    } else {
      singles.push(sig);
    }
  }

  const groups: BlifPortGroup[] = [];
  for (const base of [...buses.keys()].sort()) {
    const bitMap = buses.get(base)!;
    const maxIdx = Math.max(...bitMap.keys());
    const signals: string[] = [];
    for (let i = 0; i <= maxIdx; i++) {
      signals.push(bitMap.get(i) ?? `${base}[${i}]`);
    }
    groups.push({ name: base, width: signals.length, signals });
  }
  for (const name of [...singles].sort()) {
    groups.push({ name, width: 1, signals: [name] });
  }
  return groups;
}

export function parseBlifModel(blifText: string): ParsedBlifModel {
  const logicalLines: string[] = [];
  let buf = '';
  for (const raw of blifText.split(/\r?\n/)) {
    const stripped = raw.replace(/#.*$/, '').trimEnd();
    if (stripped.endsWith('\\')) {
      buf += stripped.slice(0, -1) + ' ';
    } else {
      const full = (buf + stripped).trim();
      buf = '';
      if (full) logicalLines.push(full);
    }
  }
  if (buf.trim()) logicalLines.push(buf.trim());

  let modelName = 'blif_circuit';
  const rawInputs: string[] = [];
  const rawOutputs: string[] = [];
  const nodes: Array<BlifNamesNode | BlifLatchNode | BlifGateNode> = [];

  let i = 0;
  while (i < logicalLines.length) {
    const line = logicalLines[i];
    if (line.startsWith('.model ')) {
      modelName = line.slice(7).trim() || modelName;
    } else if (line.startsWith('.inputs ')) {
      rawInputs.push(...line.slice(8).trim().split(/\s+/).filter(Boolean));
    } else if (line.startsWith('.outputs ')) {
      rawOutputs.push(...line.slice(9).trim().split(/\s+/).filter(Boolean));
    } else if (line.startsWith('.names')) {
      const toks = line.slice(6).trim().split(/\s+/).filter(Boolean);
      const outSig = toks[toks.length - 1] ?? '';
      const inSigs = toks.slice(0, -1);
      const rows: string[] = [];
      let onSet = true;
      i++;
      while (i < logicalLines.length && !logicalLines[i].startsWith('.')) {
        const parts = logicalLines[i].trim().split(/\s+/);
        if (parts.length === 1 && inSigs.length === 0) {
          onSet = parts[0] === '1';
          rows.push('');
        } else if (parts.length >= 2) {
          rows.push(parts[0]);
          onSet = parts[1] === '1';
        }
        i++;
      }
      if (outSig) {
        nodes.push({ kind: 'names', inputs: inSigs, output: outSig, onSet, rows });
      }
      continue;
    } else if (line.startsWith('.latch ')) {
      const toks = line.slice(7).trim().split(/\s+/).filter(Boolean);
      if (toks.length >= 2) {
        const typeTok = (toks[2] ?? 're').toLowerCase();
        const type =
          typeTok === 'fe' || typeTok === 'ah' || typeTok === 'al' ? typeTok : 're';
        const hasCtrl = toks.length >= 4 && !/^[0123]$/.test(toks[3]);
        const control = hasCtrl ? toks[3] : undefined;
        const initRaw = hasCtrl ? toks[4] : toks[3] ?? toks[2];
        const init = initRaw === '1' ? 1 : 0;
        nodes.push({ kind: 'latch', input: toks[0], output: toks[1], control, type, init });
      }
    } else if (line.startsWith('.gate ')) {
      const toks = line.slice(6).trim().split(/\s+/).filter(Boolean);
      const primitive = (toks[0] ?? '').toUpperCase();
      const bindings: Record<string, string> = {};
      for (const kv of toks.slice(1)) {
        const eq = kv.indexOf('=');
        if (eq > 0) bindings[kv.slice(0, eq).toUpperCase()] = kv.slice(eq + 1);
      }
      if (primitive) nodes.push({ kind: 'gate', primitive, bindings });
    } else if (line.startsWith('.end')) {
      break;
    }
    i++;
  }

  return {
    modelName,
    inputs: groupSignals(rawInputs),
    outputs: groupSignals(rawOutputs),
    nodes
  };
}

export function getBlifPins(blifText: string): PinSpec[] {
  const model = parseBlifModel(blifText);
  const pins: PinSpec[] = [];
  const inRows = model.inputs.length;
  const outRows = model.outputs.length;
  const inY0 = -((Math.max(1, inRows) - 1) * 10);
  const outY0 = -((Math.max(1, outRows) - 1) * 10);

  model.inputs.forEach((grp, idx) => {
    pins.push({
      id: `in_${grp.name}`,
      name: grp.name,
      x: -50,
      y: inY0 + idx * 20,
      role: 'input',
      bitWidth: grp.width
    });
  });

  model.outputs.forEach((grp, idx) => {
    pins.push({
      id: `out_${grp.name}`,
      name: grp.name,
      x: 50,
      y: outY0 + idx * 20,
      role: 'output',
      bitWidth: grp.width
    });
  });

  return pins;
}

function bitNumCoerced(v: LogicValue | undefined): 0 | 1 {
  return v === BIT_ONE ? 1 : 0;
}

export function evaluateBlifComponent(inst: ComponentInstance, ctx: EvalContext): boolean {
  const text = String(inst.params.content ?? '');
  const state = ctx.getState<{
    raw: string;
    model: ParsedBlifModel;
    latches: Record<string, LogicValue>;
    prevClks: Record<string, LogicValue>;
  }>('blif', () => ({
    raw: '',
    model: parseBlifModel(text),
    latches: {},
    prevClks: {}
  }));

  if (state.raw !== text) {
    state.raw = text;
    state.model = parseBlifModel(text);
    state.latches = {};
    state.prevClks = {};
  }

  const nets = new Map<string, LogicValue>();

  // Bind inputs
  for (const grp of state.model.inputs) {
    const val = ctx.getPort(`in_${grp.name}`);
    grp.signals.forEach((sig, bitIdx) => {
      const b = getBit(val, bitIdx);
      nets.set(sig, b === BIT_Z || b === BIT_E ? b : b);
    });
  }

  // Initialize latches to stored values
  for (const node of state.model.nodes) {
    if (node.kind === 'latch') {
      if (!(node.output in state.latches)) {
        state.latches[node.output] = node.init === 1 ? BIT_ONE : BIT_ZERO;
      }
      nets.set(node.output, state.latches[node.output]);
    }
  }

  // Combinational relaxation passes (topologically handles out-of-order .names/.gate)
  const maxPass = Math.max(2, state.model.nodes.length + 1);
  for (let pass = 0; pass < maxPass; pass++) {
    let changed = false;
    for (const node of state.model.nodes) {
      if (node.kind === 'names') {
        let matched = false;
        if (node.inputs.length === 0) {
          matched = node.rows.length > 0;
        } else {
          for (const row of node.rows) {
            let rowOk = true;
            for (let k = 0; k < node.inputs.length; k++) {
              const pat = row[k] ?? '-';
              if (pat === '-') continue;
              const bv = bitNumCoerced(nets.get(node.inputs[k]));
              if ((pat === '1' && bv !== 1) || (pat === '0' && bv !== 0)) {
                rowOk = false;
                break;
              }
            }
            if (rowOk) {
              matched = true;
              break;
            }
          }
        }
        const outBit = (matched ? node.onSet : !node.onSet) ? BIT_ONE : BIT_ZERO;
        if (nets.get(node.output) !== outBit) {
          nets.set(node.output, outBit);
          changed = true;
        }
      } else if (node.kind === 'gate') {
        const b = node.bindings;
        const a = bitNumCoerced(nets.get(b.A ?? b.I0 ?? b.IN ?? ''));
        const c = bitNumCoerced(nets.get(b.B ?? b.I1 ?? ''));
        const s = bitNumCoerced(nets.get(b.S ?? b.EN ?? ''));
        const yName = b.Y ?? b.O ?? b.Q ?? b.OUT ?? '';
        if (!yName) continue;
        let outVal: LogicValue = BIT_ZERO;
        switch (node.primitive) {
          case 'BUF': outVal = nets.get(b.A ?? b.I ?? b.IN ?? '') ?? BIT_ZERO; break;
          case 'NOT':
          case 'INV': outVal = a ? BIT_ZERO : BIT_ONE; break;
          case 'AND': outVal = a & c ? BIT_ONE : BIT_ZERO; break;
          case 'OR': outVal = a | c ? BIT_ONE : BIT_ZERO; break;
          case 'XOR': outVal = a ^ c ? BIT_ONE : BIT_ZERO; break;
          case 'NAND': outVal = a & c ? BIT_ZERO : BIT_ONE; break;
          case 'NOR': outVal = a | c ? BIT_ZERO : BIT_ONE; break;
          case 'NXOR':
          case 'XNOR': outVal = a ^ c ? BIT_ZERO : BIT_ONE; break;
          case 'ANDNOT': outVal = a & (c ^ 1) ? BIT_ONE : BIT_ZERO; break;
          case 'ORNOT': outVal = a | (c ^ 1) ? BIT_ONE : BIT_ZERO; break;
          case 'MUX': outVal = (s ? c : a) ? BIT_ONE : BIT_ZERO; break;
          case 'TRIS': outVal = s ? (nets.get(b.A ?? '') ?? BIT_Z) : BIT_Z; break;
          case 'TRISI': outVal = s === 0 ? (nets.get(b.A ?? '') ?? BIT_Z) : BIT_Z; break;
          case 'PULLUP': outVal = BIT_ONE; break;
          case 'PULLDOWN':
          case 'ZERO': outVal = BIT_ZERO; break;
          case 'ONE': outVal = BIT_ONE; break;
          default: outVal = BIT_E; break;
        }
        if (nets.get(yName) !== outVal) {
          nets.set(yName, outVal);
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  // Update latches
  for (const node of state.model.nodes) {
    if (node.kind === 'latch') {
      const clkSig = node.control ?? '__unclocked__';
      const curClk = node.control ? nets.get(clkSig) ?? BIT_Z : BIT_ONE;
      const prevClk = state.prevClks[node.output] ?? BIT_Z;
      let fire = false;
      if (!node.control) fire = true;
      else if (node.type === 're') fire = prevClk === BIT_ZERO && curClk === BIT_ONE;
      else if (node.type === 'fe') fire = prevClk === BIT_ONE && curClk === BIT_ZERO;
      else if (node.type === 'ah') fire = curClk === BIT_ONE;
      else if (node.type === 'al') fire = curClk === BIT_ZERO;
      if (curClk === BIT_ZERO || curClk === BIT_ONE) state.prevClks[node.output] = curClk;

      if (fire) {
        const dVal = bitNumCoerced(nets.get(node.input)) ? BIT_ONE : BIT_ZERO;
        state.latches[node.output] = dVal;
        nets.set(node.output, dVal);
      }
    }
  }

  // Write grouped outputs
  for (const grp of state.model.outputs) {
    let outVal = knownValue(grp.width, 0n);
    grp.signals.forEach((sig, bitIdx) => {
      outVal = setBit(outVal, bitIdx, nets.get(sig) ?? BIT_ZERO);
    });
    ctx.setPort(`out_${grp.name}`, outVal, 1);
  }

  return true;
}
