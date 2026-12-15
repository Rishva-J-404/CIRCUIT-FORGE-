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

const SPEED_STEPS = [
  100e-6, 200e-6, 500e-6,
  1e-3, 2e-3, 5e-3,
  10e-3, 20e-3, 50e-3,
  100e-3, 200e-3, 500e-3,
  1
];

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
  const toggleWireProbe = useCircuitStore((s) => s.toggleWireProbe);
  const toggleSimRunning = useCircuitStore((s) => s.toggleSimRunning);
  const rewindSimulation = useCircuitStore((s) => s.rewindSimulation);
  const setSimSpeed = useCircuitStore((s) => s.setSimSpeed);
  const setCamera = useCircuitStore((s) => s.setCamera);
  const resetCamera = useCircuitStore((s) => s.resetCamera);
  const undo = useCircuitStore((s) => s.undo);
  const redo = useCircuitStore((s) => s.redo);

  const singleComp =
    selectedIds.length === 1 ? components.find((c) => c.id === selectedIds[0]) : undefined;
  const singleDef = singleComp ? COMPONENT_DEF_MAP.get(singleComp.defId) : undefined;
  const hasSelection = selectedIds.length > 0 || selectedWires.length > 0;
  const isProbedV =
    singleComp &&
    probes.some((p) => p.targetType === 'component' && p.targetId === singleComp.id && p.kind === 'voltage');
  const isProbedI =
    singleComp &&
    probes.some((p) => p.targetType === 'component' && p.targetId === singleComp.id && p.kind === 'current');
  const singleWireId = selectedWires.length === 1 ? selectedWires[0] : undefined;
  const isWireProbed =
    singleWireId && probes.some((p) => p.targetType === 'node' && p.targetId === singleWireId);

  const stepSpeed = (dir: -1 | 1) => {
    let closest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < SPEED_STEPS.length; i++) {
      const d = Math.abs(Math.log10(SPEED_STEPS[i]) - Math.log10(Math.max(1e-6, simSpeed)));
      if (d < bestDist) {
        bestDist = d;
        closest = i;
      }
    }
    const nextIdx = Math.max(0, Math.min(SPEED_STEPS.length - 1, closest + dir));
    setSimSpeed(SPEED_STEPS[nextIdx]);
  };

  const adjustZoom = (factor: number) => {
    const newZoom = Math.min(4, Math.max(0.25, zoom * factor));
    setCamera({ zoom: newZoom });
  };

  return (
    <footer className="cf-bottombar" role="contentinfo">
      <div className="cf-bottom-group">
        {hasSelection ? (
          <>
            {singleComp && (
              <>
                <button
                  type="button"
                  className={`cf-btn-icon ${isProbedV ? 'active' : ''}`}
                  title="Probe voltage (W)"
                  aria-label="Probe component voltage"
                  onClick={() => toggleProbe(singleComp.id, 'voltage')}
                >
                  <Eye size={16} />
                </button>
                <button
                  type="button"
                  className={`cf-btn-icon ${isProbedI ? 'active' : ''}`}
                  title="Probe current"
                  aria-label="Probe component current"
                  onClick={() => toggleProbe(singleComp.id, 'current')}
                >
                  <span style={{ fontSize: 11, fontWeight: 700, fontFamily: 'var(--cf-font-mono)' }}>I</span>
                </button>
              </>
            )}
            {singleWireId && (
              <button
                type="button"
                className={`cf-btn-icon ${isWireProbed ? 'active' : ''}`}
                title="Probe node voltage"
                aria-label="Probe wire voltage"
                onClick={() => toggleWireProbe(singleWireId)}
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
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            <button
              type="button"
              className="cf-btn-icon cf-hide-xs"
              title="Zoom out (-)"
              aria-label="Zoom out"
              disabled={zoom <= 0.255}
              onClick={() => adjustZoom(1 / 1.2)}
            >
              −
            </button>
            <span className="cf-status-pill" title="Current canvas zoom">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="cf-btn-icon cf-hide-xs"
              title="Zoom in (+)"
              aria-label="Zoom in"
              disabled={zoom >= 3.99}
              onClick={() => adjustZoom(1.2)}
            >
              +
            </button>
          </div>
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
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            className="cf-btn-icon"
            title="Decrease simulation speed"
            aria-label="Slower simulation"
            disabled={simSpeed <= SPEED_STEPS[0] * 1.01}
            onClick={() => stepSpeed(-1)}
          >
            −
          </button>
          <span className="cf-status-pill" title="Simulated time per real second" style={{ minWidth: 68, justifyContent: 'center', gap: 4 }}>
            <Clock size={12} />
            {formatSI(simSpeed, 's/s')}
          </span>
          <button
            type="button"
            className="cf-btn-icon"
            title="Increase simulation speed"
            aria-label="Faster simulation"
            disabled={simSpeed >= SPEED_STEPS[SPEED_STEPS.length - 1] * 0.99}
            onClick={() => stepSpeed(1)}
          >
            +
          </button>
        </div>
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
