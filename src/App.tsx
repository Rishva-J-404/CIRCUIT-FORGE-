import { useEffect } from 'react';
import { BottomActionBar } from '@/components/BottomActionBar';
import { CircuitCanvas } from '@/components/CircuitCanvas';
import { ComponentPalette } from '@/components/ComponentPalette';
import { OscilloscopePanel } from '@/components/OscilloscopePanel';
import { SettingsModal } from '@/components/SettingsModal';
import { SubHeaderRail } from '@/components/SubHeaderRail';
import { TopBar } from '@/components/TopBar';
import { WorkbenchModal } from '@/components/WorkbenchModal';
import { WorkspaceModal } from '@/components/WorkspaceModal';
import { loadLastActiveWorkspaceCircuit } from '@/storage/workspaceDb';
import { useCircuitStore } from '@/store/circuitStore';

export function App() {
  const setPaletteOpen = useCircuitStore((s) => s.setPaletteOpen);
  const loadDocument = useCircuitStore((s) => s.loadDocument);
  const workspaceOpen = useCircuitStore((s) => s.workspaceOpen);
  const setWorkspaceOpen = useCircuitStore((s) => s.setWorkspaceOpen);

  // Collapse palette drawer by default on compact mobile viewports (< 900px)
  useEffect(() => {
    if (window.innerWidth <= 900) {
      setPaletteOpen(false);
    }
    void loadLastActiveWorkspaceCircuit().then((saved) => {
      if (saved) {
        loadDocument(saved);
      }
    });
  }, [setPaletteOpen, loadDocument]);

  return (
    <div className="cf-shell">
      <TopBar />
      <SubHeaderRail />
      <main className="cf-workspace">
        <ComponentPalette />
        <div className="cf-editor-area">
          <OscilloscopePanel />
          <CircuitCanvas />
          <BottomActionBar />
        </div>
      </main>
      <SettingsModal />
      <WorkbenchModal />
      <WorkspaceModal open={workspaceOpen} onClose={() => setWorkspaceOpen(false)} />
    </div>
  );
}
