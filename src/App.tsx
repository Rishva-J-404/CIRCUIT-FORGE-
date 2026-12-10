import { useEffect } from 'react';
import { BottomActionBar } from '@/components/BottomActionBar';
import { CircuitCanvas } from '@/components/CircuitCanvas';
import { ComponentPalette } from '@/components/ComponentPalette';
import { OscilloscopePanel } from '@/components/OscilloscopePanel';
import { SettingsModal } from '@/components/SettingsModal';
import { SubHeaderRail } from '@/components/SubHeaderRail';
import { TopBar } from '@/components/TopBar';
import { WorkbenchPlaceholderModal } from '@/components/WorkbenchPlaceholderModal';
import { useCircuitStore } from '@/store/circuitStore';

export function App() {
  const setPaletteOpen = useCircuitStore((s) => s.setPaletteOpen);

  // Collapse palette drawer by default on compact mobile viewports (< 900px)
  useEffect(() => {
    if (window.innerWidth <= 900) {
      setPaletteOpen(false);
    }
  }, [setPaletteOpen]);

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
      <WorkbenchPlaceholderModal />
    </div>
  );
}
