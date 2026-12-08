import { X } from 'lucide-react';
import { LogicFamilyId } from '@/core/types';
import { useCircuitStore } from '@/store/circuitStore';

export function SettingsModal() {
  const open = useCircuitStore((s) => s.settingsOpen);
  const setOpen = useCircuitStore((s) => s.setSettingsOpen);
  const conventionalCurrent = useCircuitStore((s) => s.conventionalCurrent);
  const setConventionalCurrent = useCircuitStore((s) => s.setConventionalCurrent);
  const iecSymbols = useCircuitStore((s) => s.iecSymbols);
  const setIecSymbols = useCircuitStore((s) => s.setIecSymbols);
  const thresholds = useCircuitStore((s) => s.doc.thresholds);
  const setLogicFamily = useCircuitStore((s) => s.setLogicFamily);
  const loadStarterCircuit = useCircuitStore((s) => s.loadStarterCircuit);

  if (!open) return null;

  return (
    <div className="cf-modal-backdrop" role="dialog" aria-modal="true" aria-label="Settings">
      <div className="cf-modal">
        <div className="cf-modal-header">
          <span>Simulator Settings</span>
          <button
            type="button"
            className="cf-btn-icon"
            aria-label="Close settings"
            onClick={() => setOpen(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="cf-modal-body">
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={conventionalCurrent}
              onChange={(e) => setConventionalCurrent(e.target.checked)}
            />
            <span>Conventional current flow (+ to −)</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={iecSymbols}
              onChange={(e) => setIecSymbols(e.target.checked)}
            />
            <span>IEC rectangular schematic symbols</span>
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor="cf-logic-family" style={{ color: 'var(--cf-text-secondary)', fontSize: 12 }}>
              Mixed-signal bridge thresholds
            </label>
            <select
              id="cf-logic-family"
              className="cf-param-input"
              style={{ width: '100%', textAlign: 'left', padding: '6px 8px' }}
              value={thresholds.family}
              onChange={(e) => setLogicFamily(e.target.value as LogicFamilyId)}
            >
              <option value="5V_CMOS">5V CMOS (Vil 1.5 V / Vih 3.5 V / Voh 4.95 V)</option>
              <option value="5V_TTL">5V TTL (Vil 0.8 V / Vih 2.0 V / Voh 3.4 V)</option>
              <option value="3V3_CMOS">3.3V CMOS (Vil 0.99 V / Vih 2.31 V / Voh 3.25 V)</option>
            </select>
            <div style={{ fontSize: 11, color: 'var(--cf-text-secondary)', fontFamily: 'var(--cf-font-mono)' }}>
              Vil={thresholds.vil}V · Vih={thresholds.vih}V · Vol={thresholds.vol}V · Voh={thresholds.voh}V · Rout={thresholds.rout}Ω
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 6 }}>
            <button
              type="button"
              className="cf-btn"
              onClick={() => {
                loadStarterCircuit();
                setOpen(false);
              }}
            >
              Reset Starter Circuit
            </button>
            <button type="button" className="cf-btn" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
