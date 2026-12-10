import { useState } from 'react';
import { AppearanceShape, SubcircuitDef } from '@/core/types';
import { useCircuitStore } from '@/store/circuitStore';
import { getSubcircuitPins, packageComponentsAsSubcircuit } from '@/tools/subcircuits';

export function SubcircuitsTool() {
  const doc = useCircuitStore((s) => s.doc);
  const saveSubcircuitDef = useCircuitStore((s) => s.saveSubcircuitDef);
  const removeSubcircuitDef = useCircuitStore((s) => s.removeSubcircuitDef);
  const placeComponent = useCircuitStore((s) => s.placeComponent);
  const updateParam = useCircuitStore((s) => s.updateComponentParam);
  const setModal = useCircuitStore((s) => s.setWorkbenchModal);

  const [newName, setNewName] = useState('HalfAdder');
  const [editingId, setEditingId] = useState(doc.subcircuits?.[0]?.id ?? '');

  const subcircuits = doc.subcircuits ?? [];
  const editingSub = subcircuits.find((s) => s.id === editingId) ?? subcircuits[0];

  const handlePackageCurrent = () => {
    const cleanName = newName.trim() || 'Module';
    const sub = packageComponentsAsSubcircuit(cleanName, doc.components, doc.wires);
    saveSubcircuitDef(sub);
    setEditingId(sub.id);
  };

  const handlePlaceSubcircuit = (sub: SubcircuitDef) => {
    const placed = placeComponent('subcircuit', { x: 0, y: 0 });
    if (placed) {
      updateParam(placed.id, 'subcircuitId', sub.id);
      updateParam(placed.id, 'pinsJson', JSON.stringify(getSubcircuitPins(sub)));
      updateParam(placed.id, 'appearanceJson', JSON.stringify(sub.appearance));
      setModal('none');
    }
  };

  const updateBoxAppearance = (sub: SubcircuitDef, labelText: string, w: number, h: number) => {
    const hw = Math.max(40, Math.round(w / 10) * 10);
    const hh = Math.max(40, Math.round(h / 10) * 10);
    const nextApp: AppearanceShape[] = [
      { kind: 'rect', x: -hw / 2 + 4, y: -hh / 2 + 4, w: hw - 8, h: hh - 8 },
      { kind: 'text', x: 0, y: 0, text: labelText, size: 11 }
    ];
    saveSubcircuitDef({ ...sub, name: labelText, width: hw, height: hh, appearance: nextApp });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          className="cf-param-input"
          style={{ flex: 1, textAlign: 'left', padding: '5px 8px' }}
          value={newName}
          aria-label="New subcircuit name"
          onChange={(e) => setNewName(e.target.value)}
        />
        <button type="button" className="cf-btn" onClick={handlePackageCurrent}>
          Package Canvas as Subcircuit
        </button>
      </div>

      {subcircuits.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--cf-text-secondary)', padding: 10 }}>
          No subcircuits defined yet. Wire Input/Output Pins on canvas and click &ldquo;Package Canvas as Subcircuit&rdquo; above.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {subcircuits.map((sub) => {
            const pins = getSubcircuitPins(sub);
            return (
              <div
                key={sub.id}
                style={{
                  border: '1px solid var(--cf-border)',
                  borderRadius: 6,
                  padding: 8,
                  background: '#0E1015',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12 }}>{sub.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--cf-text-secondary)' }}>
                    {pins.filter((p) => p.role === 'input').length} inputs · {pins.filter((p) => p.role === 'output').length} outputs
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="cf-btn" onClick={() => setEditingId(sub.id)}>
                    Appearance
                  </button>
                  <button
                    type="button"
                    className="cf-btn"
                    style={{ borderColor: '#40EA40', color: '#40EA40' }}
                    onClick={() => handlePlaceSubcircuit(sub)}
                  >
                    Place Block
                  </button>
                  <button type="button" className="cf-btn" onClick={() => removeSubcircuitDef(sub.id)}>
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editingSub && (
        <div style={{ borderTop: '1px solid var(--cf-border)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 11, color: 'var(--cf-text-secondary)' }}>
            Appearance Editor — {editingSub.name}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 11 }}>
              Box Label{' '}
              <input
                type="text"
                className="cf-param-input"
                style={{ width: 90 }}
                value={editingSub.name}
                onChange={(e) => updateBoxAppearance(editingSub, e.target.value, editingSub.width, editingSub.height)}
              />
            </label>
            <label style={{ fontSize: 11 }}>
              Width{' '}
              <input
                type="number"
                step={20}
                min={40}
                max={200}
                className="cf-param-input"
                style={{ width: 64 }}
                value={editingSub.width}
                onChange={(e) => updateBoxAppearance(editingSub, editingSub.name, Number(e.target.value), editingSub.height)}
              />
            </label>
            <label style={{ fontSize: 11 }}>
              Height{' '}
              <input
                type="number"
                step={20}
                min={40}
                max={200}
                className="cf-param-input"
                style={{ width: 64 }}
                value={editingSub.height}
                onChange={(e) => updateBoxAppearance(editingSub, editingSub.name, editingSub.width, Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
