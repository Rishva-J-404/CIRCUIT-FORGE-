import { useEffect, useRef, useState } from 'react';
import { FolderOpen, Save, Trash2, Upload, X } from 'lucide-react';
import { downloadTextFile } from '@/core/download';
import { useCircuitStore } from '@/store/circuitStore';
import { useEscapeDismiss } from './useModalDismiss';
import {
  exportSchematicPngBlob,
  exportSchematicSvg,
  exportVerilogModule,
  exportVhdlEntity,
  parseCircuitJson,
  serializeCircuitJson
} from '@/storage/exporters';
import {
  deleteWorkspaceCircuit,
  listWorkspaceCircuits,
  loadWorkspaceCircuit,
  SavedCircuitSummary,
  saveWorkspaceCircuit
} from '@/storage/workspaceDb';

export function WorkspaceModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const doc = useCircuitStore((s) => s.doc);
  const loadDocument = useCircuitStore((s) => s.loadDocument);
  const [savedList, setSavedList] = useState<SavedCircuitSummary[]>([]);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [status, setStatus] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  useEscapeDismiss(open, onClose);

  const refresh = async () => {
    const items = await listWorkspaceCircuits();
    setSavedList(items);
  };

  useEffect(() => {
    if (open) void refresh();
  }, [open]);

  if (!open) return null;

  const handleSaveLocal = async () => {
    await saveWorkspaceCircuit(doc);
    await refresh();
    setStatus(`Saved "${doc.name}" to local IndexedDB workspace.`);
  };

  const handleOpenSaved = async (id: string) => {
    const loaded = await loadWorkspaceCircuit(id);
    if (loaded) {
      loadDocument(loaded);
      onClose();
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = parseCircuitJson(txt);
      loadDocument(parsed);
      setStatus(`Loaded "${parsed.name}".`);
      onClose();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to parse JSON');
    }
  };

  const handlePngExport = async () => {
    try {
      const blob = await exportSchematicPngBlob(doc, theme);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${doc.name.replace(/\s+/g, '_')}.${theme}.png`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'PNG export failed');
    }
  };

  return (
    <div
      className="cf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Save & Export"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cf-modal" style={{ maxWidth: 640, width: '92vw' }}>
        <div className="cf-modal-header">
          <span>Workspace & Exports</span>
          <button type="button" className="cf-btn-icon" aria-label="Close workspace modal" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="cf-modal-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" className="cf-btn" style={{ borderColor: '#40EA40', color: '#40EA40' }} onClick={() => void handleSaveLocal()}>
              <Save size={13} /> Save Locally
            </button>
            <button type="button" className="cf-btn" onClick={() => fileRef.current?.click()}>
              <Upload size={13} /> Import JSON
            </button>
            <input ref={fileRef} type="file" accept=".json,.cforge.json" hidden onChange={(e) => void handleImportJson(e)} />
            <button
              type="button"
              className="cf-btn"
              onClick={() => downloadTextFile(`${doc.name.replace(/\s+/g, '_')}.cforge.json`, serializeCircuitJson(doc), 'application/json')}
            >
              Export JSON
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--cf-text-secondary)' }}>Schematic Theme:</span>
            <div className="cf-choice-row">
              {(['dark', 'light'] as const).map((t) => (
                <button key={t} type="button" className={`cf-choice-btn ${theme === t ? 'active' : ''}`} onClick={() => setTheme(t)}>
                  {t === 'dark' ? 'Dark' : 'Light'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="cf-btn"
              onClick={() => downloadTextFile(`${doc.name.replace(/\s+/g, '_')}.${theme}.svg`, exportSchematicSvg(doc, theme), 'image/svg+xml')}
            >
              Export SVG
            </button>
            <button type="button" className="cf-btn" onClick={() => void handlePngExport()}>
              Export PNG
            </button>
            <button
              type="button"
              className="cf-btn"
              onClick={() => downloadTextFile(`${doc.name.replace(/\s+/g, '_')}.v`, exportVerilogModule(doc))}
            >
              Verilog (.v)
            </button>
            <button
              type="button"
              className="cf-btn"
              onClick={() => downloadTextFile(`${doc.name.replace(/\s+/g, '_')}.vhd`, exportVhdlEntity(doc))}
            >
              VHDL (.vhd)
            </button>
          </div>

          {status && <div style={{ fontSize: 11, color: '#40EA40' }}>{status}</div>}

          <div style={{ borderTop: '1px solid var(--cf-border)', paddingTop: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--cf-text-secondary)', marginBottom: 6 }}>
              Saved Browser Workspaces ({savedList.length})
            </div>
            {savedList.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--cf-text-secondary)' }}>
                No circuits saved in IndexedDB yet.
              </div>
            ) : (
              <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {savedList.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 8px',
                      background: '#0E1015',
                      border: '1px solid var(--cf-border)',
                      borderRadius: 5
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{item.name}</div>
                      <div style={{ fontSize: 10, color: 'var(--cf-text-secondary)' }}>
                        {item.componentCount} components · {new Date(item.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="cf-btn" onClick={() => void handleOpenSaved(item.id)}>
                        <FolderOpen size={12} /> Open
                      </button>
                      <button
                        type="button"
                        className="cf-btn-icon"
                        aria-label={`Delete ${item.name}`}
                        onClick={async () => {
                          await deleteWorkspaceCircuit(item.id);
                          await refresh();
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
