import { useEffect, useState } from 'react';
import { downloadTextFile } from '@/core/download';
import { useCircuitStore } from '@/store/circuitStore';
import {
  parseHexImage,
  serializeCompactMemory,
  serializeHexImage
} from '@/tools/hexEditor';

export function HexEditorTool() {
  const components = useCircuitStore((s) => s.doc.components);
  const selectedIds = useCircuitStore((s) => s.selectedComponentIds);
  const updateParam = useCircuitStore((s) => s.updateComponentParam);

  const memChips = components.filter(
    (c) => c.defId === 'ram' || c.defId === 'dual_ram' || c.defId === 'rom' || c.defId === 'pla'
  );
  const defaultChip = memChips.find((c) => selectedIds.includes(c.id)) ?? memChips[0];
  const [chipId, setChipId] = useState(defaultChip?.id ?? '');
  const chip = memChips.find((c) => c.id === chipId) ?? defaultChip;

  const dataWidth = Math.max(1, Number(chip?.params.dataWidth ?? 8));
  const addrWidth = Math.max(2, Number(chip?.params.addrWidth ?? 8));
  const [mem, setMem] = useState<Map<number, bigint>>(() =>
    parseHexImage(String(chip?.params.contents ?? ''), dataWidth)
  );
  const [rawImport, setRawImport] = useState('');

  useEffect(() => {
    if (chip) {
      setMem(parseHexImage(String(chip.params.contents ?? ''), dataWidth));
    }
  }, [chip?.id, chip?.params.contents, dataWidth]);

  if (!chip) {
    return (
      <div style={{ fontSize: 12, color: 'var(--cf-text-secondary)', padding: 12 }}>
        Place a RAM, Dual RAM, ROM, or PLA component on the canvas to edit its memory contents.
      </div>
    );
  }

  const commitMem = (next: Map<number, bigint>) => {
    setMem(next);
    updateParam(chip.id, 'contents', serializeCompactMemory(next));
  };

  const wordDigits = Math.max(2, Math.ceil(dataWidth / 4));
  const displayRows = 8; // Show 128 addresses cleanly with scroll/edit

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
        <select
          className="cf-param-input"
          style={{ width: 180, textAlign: 'left', padding: '4px 8px' }}
          value={chip.id}
          onChange={(e) => setChipId(e.target.value)}
        >
          {memChips.map((m) => (
            <option key={m.id} value={m.id}>{m.label || m.defId.toUpperCase()} ({m.id.slice(-4)})</option>
          ))}
        </select>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="cf-btn"
            onClick={() => downloadTextFile(`${chip.id}.v2.hex`, serializeHexImage(mem, dataWidth, addrWidth, 'v2.0 raw'))}
          >
            Export v2.0 raw
          </button>
          <button
            type="button"
            className="cf-btn"
            onClick={() => downloadTextFile(`${chip.id}.v3.hex`, serializeHexImage(mem, dataWidth, addrWidth, 'v3.0 hex words addressed'))}
          >
            Export v3.0 hex
          </button>
          <button type="button" className="cf-btn" onClick={() => commitMem(new Map())}>
            Zero All
          </button>
        </div>
      </div>

      <div style={{ maxHeight: 220, overflow: 'auto', border: '1px solid var(--cf-border)', borderRadius: 6, padding: 6, background: '#0B0D11' }}>
        <table className="cf-stats-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>Addr</th>
              {Array.from({ length: 16 }, (_, c) => (
                <th key={c}>{c.toString(16).toUpperCase()}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: displayRows }, (_, row) => {
              const base = row * 16;
              return (
                <tr key={base}>
                  <td style={{ color: '#40EA40' }}>{base.toString(16).padStart(2, '0').toUpperCase()}:</td>
                  {Array.from({ length: 16 }, (_, col) => {
                    const addr = base + col;
                    const hexVal = (mem.get(addr) ?? 0n).toString(16).padStart(wordDigits, '0').toUpperCase();
                    return (
                      <td key={col} style={{ padding: 2 }}>
                        <input
                          type="text"
                          className="cf-param-input"
                          style={{ width: 32, padding: '2px', fontSize: 10 }}
                          aria-label={`Address ${addr.toString(16)}`}
                          defaultValue={hexVal}
                          onBlur={(e) => {
                            try {
                              const parsed = BigInt('0x' + (e.target.value.trim() || '0'));
                              const next = new Map(mem);
                              if (parsed === 0n) next.delete(addr);
                              else next.set(addr, parsed);
                              commitMem(next);
                            } catch {
                              // Keep previous if invalid
                            }
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          className="cf-param-input"
          style={{ flex: 1, textAlign: 'left', padding: '5px 8px' }}
          placeholder="Paste Logisim v2.0 raw / v3.0 hex or 0:A5 1:FF..."
          value={rawImport}
          onChange={(e) => setRawImport(e.target.value)}
        />
        <button
          type="button"
          className="cf-btn"
          onClick={() => {
            if (!rawImport.trim()) return;
            commitMem(parseHexImage(rawImport, dataWidth));
            setRawImport('');
          }}
        >
          Import Text
        </button>
      </div>
    </div>
  );
}
