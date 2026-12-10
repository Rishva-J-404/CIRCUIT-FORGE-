import {
  Activity,
  Binary,
  Box,
  Cable,
  Cpu,
  FilePlus2,
  FlaskConical,
  Hand,
  MousePointer,
  PenTool,
  Save,
  Settings,
  Type
} from 'lucide-react';
import { APP_NAME, EditorToolMode } from '@/core/types';
import { useCircuitStore } from '@/store/circuitStore';

const TOOL_MODES: ReadonlyArray<{ id: EditorToolMode; label: string; icon: typeof PenTool; hint: string }> = [
  { id: 'edit', label: 'Edit', icon: PenTool, hint: 'Select, move & wire terminals (E)' },
  { id: 'poke', label: 'Poke', icon: Hand, hint: 'Interact with pins, switches & memory (P)' },
  { id: 'select', label: 'Select', icon: MousePointer, hint: 'Marquee & move components (V)' },
  { id: 'wire', label: 'Wire', icon: Cable, hint: 'Orthogonal wire router (L)' },
  { id: 'text', label: 'Text', icon: Type, hint: 'Label & text annotations (T)' }
];

export function TopBar() {
  const name = useCircuitStore((s) => s.doc.name);
  const toolMode = useCircuitStore((s) => s.toolMode);
  const setToolMode = useCircuitStore((s) => s.setToolMode);
  const setCircuitName = useCircuitStore((s) => s.setCircuitName);
  const newCircuit = useCircuitStore((s) => s.newCircuit);
  const setSettingsOpen = useCircuitStore((s) => s.setSettingsOpen);
  const setWorkspaceOpen = useCircuitStore((s) => s.setWorkspaceOpen);
  const activeModal = useCircuitStore((s) => s.activeWorkbenchModal);
  const setWorkbenchModal = useCircuitStore((s) => s.setWorkbenchModal);

  return (
    <header className="cf-topbar" role="banner">
      <div className="cf-topbar-group">
        <div className="cf-brand" title={APP_NAME}>
          <span className="cf-brand-dot" aria-hidden="true" />
          <span className="cf-hide-sm">{APP_NAME}</span>
        </div>

        <input
          className="cf-title-input"
          value={name}
          aria-label="Circuit name"
          onChange={(e) => setCircuitName(e.target.value)}
        />

        <nav className="cf-mode-pills" aria-label="Editor tools">
          {TOOL_MODES.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                className={`cf-pill-btn ${toolMode === m.id ? 'active' : ''}`}
                title={m.hint}
                aria-pressed={toolMode === m.id}
                onClick={() => setToolMode(m.id)}
              >
                <Icon size={13} />
                <span className="cf-hide-sm">{m.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="cf-topbar-group">
        <div className="cf-mode-pills cf-hide-sm" aria-label="Logic workbench tools">
          <button
            type="button"
            className={`cf-pill-btn ${activeModal === 'chronogram' ? 'active' : ''}`}
            title="Chronogram Timing Diagram (M5)"
            onClick={() => setWorkbenchModal(activeModal === 'chronogram' ? 'none' : 'chronogram')}
          >
            <Activity size={13} />
            <span>Chronogram</span>
          </button>
          <button
            type="button"
            className={`cf-pill-btn ${activeModal === 'analyze' ? 'active' : ''}`}
            title="Combinational Analysis: Truth Table / K-Map / Builder (M5)"
            onClick={() => setWorkbenchModal(activeModal === 'analyze' ? 'none' : 'analyze')}
          >
            <Binary size={13} />
            <span>Analyze</span>
          </button>
          <button
            type="button"
            className={`cf-pill-btn ${activeModal === 'testVectors' ? 'active' : ''}`}
            title="Test Vector Runner (M5)"
            onClick={() => setWorkbenchModal(activeModal === 'testVectors' ? 'none' : 'testVectors')}
          >
            <FlaskConical size={13} />
            <span>Tests</span>
          </button>
          <button
            type="button"
            className={`cf-pill-btn ${activeModal === 'hexEditor' ? 'active' : ''}`}
            title="Hex Memory Editor (M5)"
            onClick={() => setWorkbenchModal(activeModal === 'hexEditor' ? 'none' : 'hexEditor')}
          >
            <Cpu size={13} />
            <span>Hex</span>
          </button>
          <button
            type="button"
            className={`cf-pill-btn ${activeModal === 'subcircuits' ? 'active' : ''}`}
            title="Subcircuits & Appearance Editor (M5)"
            onClick={() => setWorkbenchModal(activeModal === 'subcircuits' ? 'none' : 'subcircuits')}
          >
            <Box size={13} />
            <span>Subcircuits</span>
          </button>
        </div>

        <button
          type="button"
          className="cf-btn"
          title="Save locally, open workspace, or export JSON/PNG/SVG/HDL"
          onClick={() => setWorkspaceOpen(true)}
        >
          <Save size={14} />
          <span className="cf-hide-sm">Save / Export</span>
        </button>

        <button type="button" className="cf-btn" title="New blank circuit" onClick={newCircuit}>
          <FilePlus2 size={14} />
          <span className="cf-hide-sm">New</span>
        </button>

        <button
          type="button"
          className="cf-btn-icon"
          aria-label="Settings"
          title="Simulation & symbol settings"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={16} />
        </button>
      </div>
    </header>
  );
}
