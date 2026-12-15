import { X } from 'lucide-react';
import { BridgeThresholds, LogicFamilyId } from '@/core/types';
import { DEMO_TEMPLATES } from '@/registry/demoCircuits';
import { useCircuitStore } from '@/store/circuitStore';
import { useEscapeDismiss } from './useModalDismiss';

export function SettingsModal() {
  const open = useCircuitStore((s) => s.settingsOpen);
  const setOpen = useCircuitStore((s) => s.setSettingsOpen);
  useEscapeDismiss(open, () => setOpen(false));
  const conventionalCurrent = useCircuitStore((s) => s.conventionalCurrent);
  const setConventionalCurrent = useCircuitStore((s) => s.setConventionalCurrent);
  const iecSymbols = useCircuitStore((s) => s.iecSymbols);
  const setIecSymbols = useCircuitStore((s) => s.setIecSymbols);
  const thresholds = useCircuitStore((s) => s.doc.thresholds);
  const setLogicFamily = useCircuitStore((s) => s.setLogicFamily);
  const setCustomThresholds = useCircuitStore((s) => s.setCustomThresholds);
  const loadStarterCircuit = useCircuitStore((s) => s.loadStarterCircuit);
  const loadDocument = useCircuitStore((s) => s.loadDocument);

  if (!open) return null;

  return (
    <div
      className="cf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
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
              <option value="CUSTOM">Custom Thresholds</option>
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
              {(['vil', 'vih', 'vol', 'voh', 'rout'] as const).map((field) => (
                <label key={field} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 10, color: 'var(--cf-text-secondary)' }}>
                  <span>{field.toUpperCase()}</span>
                  <input
                    type="number"
                    step={field === 'rout' ? 5 : 0.05}
                    className="cf-param-input"
                    style={{ width: '100%', padding: '3px 4px', fontSize: 11 }}
                    value={thresholds[field]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setCustomThresholds({ [field]: val } as Partial<Omit<BridgeThresholds, 'family'>>);
                      }
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ color: 'var(--cf-text-secondary)', fontSize: 12 }}>
              Built-in Mixed-Signal Workbench Circuits
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {DEMO_TEMPLATES.map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  className="cf-btn"
                  style={{ justifyContent: 'flex-start', textAlign: 'left' }}
                  title={demo.description}
                  onClick={() => {
                    loadDocument(demo.build());
                    setOpen(false);
                  }}
                >
                  {demo.name}
                </button>
              ))}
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
