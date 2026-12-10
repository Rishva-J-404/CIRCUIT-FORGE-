import { X } from 'lucide-react';
import { useCircuitStore } from '@/store/circuitStore';
import { AnalyzeTool } from './tools/AnalyzeTool';
import { ChronogramTool } from './tools/ChronogramTool';
import { HexEditorTool } from './tools/HexEditorTool';
import { SubcircuitsTool } from './tools/SubcircuitsTool';
import { TestVectorsTool } from './tools/TestVectorsTool';

const TOOL_TITLES = {
  chronogram: 'Chronogram Timing Analyzer',
  analyze: 'Combinational Analysis (Truth Table · K-Map · Build)',
  testVectors: 'Test Vector Runner',
  hexEditor: 'Hex / Memory Editor (v2.0 raw · v3.0 hex)',
  subcircuits: 'Subcircuits & Appearance Editor'
} as const;

export function WorkbenchModal() {
  const modal = useCircuitStore((s) => s.activeWorkbenchModal);
  const setModal = useCircuitStore((s) => s.setWorkbenchModal);

  if (modal === 'none') return null;
  const title = TOOL_TITLES[modal];

  return (
    <div className="cf-modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="cf-modal" style={{ maxWidth: 740, width: '92vw' }}>
        <div className="cf-modal-header">
          <span>{title}</span>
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
          {modal === 'chronogram' && <ChronogramTool />}
          {modal === 'analyze' && <AnalyzeTool />}
          {modal === 'testVectors' && <TestVectorsTool />}
          {modal === 'hexEditor' && <HexEditorTool />}
          {modal === 'subcircuits' && <SubcircuitsTool />}
        </div>
      </div>
    </div>
  );
}
