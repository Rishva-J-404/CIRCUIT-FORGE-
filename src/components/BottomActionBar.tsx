import {
  Clock,
  Copy,
  Eye,
  FlipHorizontal2,
  Maximize2,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2
} from 'lucide-react';
import { formatSI } from '@/core/units';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import { useCircuitStore } from '@/store/circuitStore';

const SPEED_STEPS = [0.001, 0.005, 0.02, 0.1, 0.5, 1, 2];

export function BottomActionBar() {
  const selectedIds = useCircuitStore((s) => s.selectedComponentIds);
  const selectedWires = useCircuitStore((s) => s.selectedWireIds);
  const components = useCircuitStore((s) => s.doc.components);
  const probes = useCircuitStore((s) => s.doc.probes);
  const simRunning = useCircuitStore((s) => s.simRunning);
  const simSpeed = useCircuitStore((s) => s.simSpeed);
  const zoom = useCircuitStore((s) => s.camera.zoom);
  const canUndo = useCircuitStore((s) => s.undoStack.length > 0);
  const canRedo = useCircuitStore((s) => s.redoStack.length > 0);

  const rotateSelected = useCircuitStore((s) => s.rotateSelected);
  const flipSelected = useCircuitStore((s) => s.flipSelected);
  const copySelected = useCircuitStore((s) => s.copySelected);
  const deleteSelected = useCircuitStore((s) => s.deleteSelected);
  const toggleProbe = useCircuitStore((s) => s.toggleComponentProbe);
  const toggleSimRunning = useCircuitStore((s) => s.toggleSimRunning);
  const rewindSimulation = useCircuitStore((s) => s.rewindSimulation);
  const setSimSpeed = useCircuitStore((s) => s.setSimSpeed);
  const resetCamera = useCircuitStore((s) => s.resetCamera);
  const undo = useCircuitStore((s) => s.undo);
  const redo = useCircuitStore((s) => s.redo);

  const singleComp =
    selectedIds.length === 1 ? components.find((c) => c.id === selectedIds[0]) : undefined;
  const singleDef = singleComp ? COMPONENT_DEF_MAP.get(singleComp.defId) : undefined;
  const hasSelection = selectedIds.length > 0 || selectedWires.length > 0;
  const isProbed =
    singleComp && probes.some((p) => p.targetType === 'component' && p.targetId === singleComp.id);

  const cycleSpeed = () => {
    const idx = SPEED_STEPS.findIndex((s) => s >= simSpeed - 1e-9);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    setSimSpeed(next);
  };

  return (
    <footer className="cf-bottombar" role="contentinfo">
      <div className="cf-bottom-group">
        {hasSelection ? (
          <>
            {singleComp && (
              <button
                type="button"
                className={`cf-btn-icon ${isProbed ? 'active' : ''}`}
                title="Toggle oscilloscope probe (W)"
                aria-label="Toggle oscilloscope probe"
                onClick={() => toggleProbe(singleComp.id)}
              >
                <Eye size={16} />
              </button>
            )}
            {selectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  className="cf-btn-icon"
                  title="Rotate 90° (R)"
                  aria-label="Rotate component"
                  onClick={() => rotateSelected(90)}
                >
                  <RotateCw size={16} />
                </button>
                {!singleDef?.symmetricFlip && (
                  <button
                    type="button"
                    className="cf-btn-icon"
                    title="Flip horizontal (F)"
                    aria-label="Flip component"
                    onClick={flipSelected}
                  >
                    <FlipHorizontal2 size={16} />
                  </button>
                )}
                <button
                  type="button"
                  className="cf-btn-icon"
                  title="Copy (Ctrl+C)"
                  aria-label="Copy selection"
                  onClick={copySelected}
                >
                  <Copy size={16} />
                </button>
              </>
            )}
            <button
              type="button"
              className="cf-btn-icon"
              title="Delete (Del)"
              aria-label="Delete selection"
              onClick={deleteSelected}
            >
              <Trash2 size={16} />
            </button>
          </>
        ) : (
          <span className="cf-status-pill">Zoom {Math.round(zoom * 100)}%</span>
        )}
      </div>

      <div className="cf-bottom-group">
        <span className="cf-sim-label">Simulation</span>
        <button
          type="button"
          className={`cf-btn-icon ${simRunning ? 'active' : ''}`}
          title={simRunning ? 'Pause simulation (Space)' : 'Run simulation (Space)'}
          aria-label={simRunning ? 'Pause simulation' : 'Run simulation'}
          onClick={toggleSimRunning}
        >
          {simRunning ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button
          type="button"
          className="cf-btn-icon"
          title="Rewind simulation (Esc)"
          aria-label="Rewind simulation"
          onClick={rewindSimulation}
        >
          <RotateCcw size={16} />
        </button>
        <button
          type="button"
          className="cf-btn cf-btn-ghost"
          title="Cycle simulation speed (S)"
          onClick={cycleSpeed}
        >
          <Clock size={14} />
          <span>{formatSI(simSpeed, 's/s')}</span>
        </button>
      </div>

      <div className="cf-bottom-group">
        <button
          type="button"
          className="cf-btn-icon"
          title="Reset zoom & pan"
          aria-label="Reset view"
          onClick={resetCamera}
        >
          <Maximize2 size={15} />
        </button>
        <button
          type="button"
          className="cf-btn-icon"
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          disabled={!canUndo}
          onClick={undo}
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          className="cf-btn-icon"
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          disabled={!canRedo}
          onClick={redo}
        >
          <Redo2 size={16} />
        </button>
      </div>
    </footer>
  );
}
