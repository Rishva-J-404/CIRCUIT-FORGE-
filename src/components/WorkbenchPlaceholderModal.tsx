import { X } from 'lucide-react';
import { useCircuitStore } from '@/store/circuitStore';

const TOOL_DESCRIPTIONS = {
  chronogram: {
    title: 'Chronogram Timing Analyzer',
    detail: 'Multi-channel Step / Real-time / Clocked logic timing diagram with cursor scrub and WaveDrom/SVG export (implemented in Milestone M5).'
  },
  analyze: {
    title: 'Combinational Analysis',
    detail: 'Bidirectional Truth Table ↔ Boolean Expression ↔ Quine-McCluskey Minimization ↔ K-Map ↔ Gate Circuit Builder (implemented in Milestone M5).'
  },
  testVectors: {
    title: 'Test Vector Runner',
    detail: 'Batch combinational & sequential circuit verification against Logisim test vector tables (implemented in Milestone M5).'
  },
  hexEditor: {
    title: 'Hex / Memory Editor',
    detail: 'RAM/ROM word editing with Logisim v2.0 raw and v3.0 hex image import/export (implemented in Milestone M5).'
  },
  subcircuits: {
    title: 'Subcircuits & Appearance Editor',
    detail: 'Hierarchical circuit blocks, automatic pin sync, and custom vector appearance editor with live state overlays (implemented in Milestone M5).'
  }
} as const;

export function WorkbenchPlaceholderModal() {
  const modal = useCircuitStore((s) => s.activeWorkbenchModal);
  const setModal = useCircuitStore((s) => s.setWorkbenchModal);

  if (modal === 'none') return null;
  const info = TOOL_DESCRIPTIONS[modal];

  return (
    <div className="cf-modal-backdrop" role="dialog" aria-modal="true" aria-label={info.title}>
      <div className="cf-modal">
        <div className="cf-modal-header">
          <span>{info.title}</span>
          <button
            type="button"
            className="cf-btn-icon"
            aria-label="Close"
            onClick={() => setModal('none')}
          >
            <X size={16} />
          </button>
        </div>
        <div className="cf-modal-body">
          <p style={{ margin: 0, color: 'var(--cf-text-secondary)', lineHeight: 1.5 }}>{info.detail}</p>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="cf-btn" onClick={() => setModal('none')}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
