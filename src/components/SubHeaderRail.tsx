import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { COMPONENT_DEFS } from '@/registry/componentCatalog';
import { useCircuitStore } from '@/store/circuitStore';
import { PaletteThumb } from './PaletteThumb';

const QUICK_RAIL_IDS = [
  'ground',
  'dc_source',
  'resistor',
  'capacitor',
  'led',
  'pin_in',
  'pin_out',
  'clock',
  'gate_and',
  'gate_or',
  'gate_not',
  'dff',
  'seven_seg'
];

export function SubHeaderRail() {
  const paletteOpen = useCircuitStore((s) => s.paletteOpen);
  const setPaletteOpen = useCircuitStore((s) => s.setPaletteOpen);
  const placingDefId = useCircuitStore((s) => s.placingDefId);
  const startPlacing = useCircuitStore((s) => s.startPlacing);

  const quickDefs = QUICK_RAIL_IDS.map((id) => COMPONENT_DEFS.find((d) => d.id === id)).filter(
    (d): d is NonNullable<typeof d> => Boolean(d)
  );

  return (
    <div className="cf-subbar">
      <button
        type="button"
        className="cf-subbar-toggle"
        aria-expanded={paletteOpen}
        onClick={() => setPaletteOpen(!paletteOpen)}
      >
        {paletteOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <span>Components</span>
      </button>

      <div className="cf-quick-rail" role="toolbar" aria-label="Quick place components">
        {quickDefs.map((def) => (
          <button
            key={def.id}
            type="button"
            className={`cf-rail-chip ${placingDefId === def.id ? 'active' : ''}`}
            title={`Place ${def.name}`}
            onClick={() => startPlacing(placingDefId === def.id ? null : def.id)}
          >
            <PaletteThumb def={def} active={placingDefId === def.id} size={18} />
            <span>{def.shortName}</span>
          </button>
        ))}
      </div>

      {placingDefId && (
        <button
          type="button"
          className="cf-btn cf-btn-ghost"
          title="Cancel placement (Esc)"
          onClick={() => startPlacing(null)}
        >
          <X size={13} />
          <span className="cf-hide-sm">Cancel</span>
        </button>
      )}
    </div>
  );
}
