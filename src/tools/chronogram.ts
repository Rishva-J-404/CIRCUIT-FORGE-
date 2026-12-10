import { CircuitDocument } from '@/core/types';
import { SimFrameSnapshot } from '@/engine/worker/SimEngine';

export interface ChronogramSample {
  tick: number;
  timeSec: number;
  signals: Record<string, { state: '0' | '1' | 'Z' | 'E' | 'BUS'; label: string }>;
}

export interface ChronogramSignalMeta {
  id: string;
  name: string;
  width: number;
}

export function discoverChronogramSignals(doc: CircuitDocument): ChronogramSignalMeta[] {
  const list: ChronogramSignalMeta[] = [];
  for (const c of doc.components) {
    if (
      c.defId === 'clock' ||
      c.defId === 'pin_in' ||
      c.defId === 'pin_out' ||
      c.defId === 'probe' ||
      c.defId === 'dff' ||
      c.defId === 'tff' ||
      c.defId === 'jkff' ||
      c.defId === 'srff' ||
      c.defId === 'register' ||
      c.defId === 'counter'
    ) {
      list.push({
        id: c.id,
        name: c.label.trim() || `${c.defId}_${c.id.slice(-3)}`,
        width: Number(c.params.width ?? 1)
      });
    }
  }
  return list;
}

export function sampleChronogramFrame(
  doc: CircuitDocument,
  frame: SimFrameSnapshot,
  sampleTick: number
): ChronogramSample {
  const signals: ChronogramSample['signals'] = {};
  const displays = frame.digitalDisplays ?? {};

  for (const c of doc.components) {
    const disp = displays[c.id];
    if (c.defId === 'clock') {
      const high = Boolean(disp?.high);
      signals[c.id] = { state: high ? '1' : '0', label: high ? '1' : '0' };
    } else if (c.defId === 'pin_in') {
      const bit = String(disp?.bit ?? String(c.params.value ?? '0'));
      const width = Number(c.params.width ?? 1);
      const st = bit === 'Z' ? 'Z' : width > 1 ? 'BUS' : bit === '1' ? '1' : '0';
      signals[c.id] = { state: st, label: String(disp?.label ?? bit) };
    } else if (c.defId === 'pin_out' || c.defId === 'probe') {
      const bit = String(disp?.bit ?? '0');
      const st = bit === '1' || bit === '0' || bit === 'Z' || bit === 'E' ? bit : 'BUS';
      signals[c.id] = { state: st, label: String(disp?.label ?? bit) };
    } else if (c.defId === 'dff' || c.defId === 'tff' || c.defId === 'jkff' || c.defId === 'srff') {
      const q = String(disp?.q ?? '0');
      signals[c.id] = { state: q === '1' ? '1' : q === 'E' ? 'E' : q === 'Z' ? 'Z' : '0', label: q };
    } else if (c.defId === 'register' || c.defId === 'counter') {
      const val = String(disp?.value ?? '0');
      signals[c.id] = { state: 'BUS', label: val };
    }
  }

  return { tick: sampleTick, timeSec: frame.time, signals };
}

export function exportChronogramWaveDrom(
  signalsMeta: ChronogramSignalMeta[],
  samples: ChronogramSample[]
): string {
  const signalRows = signalsMeta.map((meta) => {
    let wave = '';
    const data: string[] = [];
    let prevTok = '';
    let prevLabel = '';

    for (const smp of samples) {
      const entry = smp.signals[meta.id] ?? { state: 'Z', label: 'Z' };
      let tok = 'x';
      if (meta.width > 1 || entry.state === 'BUS') {
        tok = '=';
        if (tok === prevTok && entry.label === prevLabel) {
          wave += '.';
        } else {
          wave += '=';
          data.push(entry.label);
        }
      } else {
        tok = entry.state === '1' ? '1' : entry.state === '0' ? '0' : entry.state === 'Z' ? 'z' : 'x';
        wave += tok === prevTok ? '.' : tok;
      }
      prevTok = tok;
      prevLabel = entry.label;
    }

    return meta.width > 1 ? { name: meta.name, wave, data } : { name: meta.name, wave };
  });

  return JSON.stringify({ signal: signalRows, config: { skin: 'default' } }, null, 2);
}

export function exportChronogramTsv(
  signalsMeta: ChronogramSignalMeta[],
  samples: ChronogramSample[]
): string {
  const header = ['Tick', 'Time(s)', ...signalsMeta.map((m) => m.name)].join('\t');
  const rows = samples.map((s) =>
    [
      String(s.tick),
      s.timeSec.toFixed(6),
      ...signalsMeta.map((m) => s.signals[m.id]?.label ?? 'Z')
    ].join('\t')
  );
  return [header, ...rows].join('\n');
}
