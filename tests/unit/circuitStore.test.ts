import { beforeEach, describe, expect, it } from 'vitest';
import { useCircuitStore } from '@/store/circuitStore';

describe('circuitStore M1 actions & undo/redo', () => {
  beforeEach(() => {
    useCircuitStore.setState({ undoStack: [], redoStack: [] });
    useCircuitStore.getState().loadStarterCircuit();
    useCircuitStore.setState({ undoStack: [], redoStack: [] });
  });

  it('places, rotates, flips, updates SI params, and undoes/redoes cleanly', () => {
    const store = useCircuitStore.getState();
    const initialCount = store.doc.components.length;

    const placed = store.placeComponent('gate_and', { x: 103, y: -44 });
    expect(placed).not.toBeNull();
    expect(placed!.x).toBe(100);
    expect(placed!.y).toBe(-40);
    expect(useCircuitStore.getState().doc.components).toHaveLength(initialCount + 1);

    useCircuitStore.getState().rotateSelected(90);
    expect(useCircuitStore.getState().doc.components.find((c) => c.id === placed!.id)?.facing).toBe(90);

    useCircuitStore.getState().flipSelected();
    expect(useCircuitStore.getState().doc.components.find((c) => c.id === placed!.id)?.flipX).toBe(true);

    useCircuitStore.getState().updateComponentParam(placed!.id, 'width', 8);
    expect(useCircuitStore.getState().doc.components.find((c) => c.id === placed!.id)?.params.width).toBe(8);

    useCircuitStore.getState().undo();
    expect(useCircuitStore.getState().doc.components.find((c) => c.id === placed!.id)?.params.width).toBe(1);

    useCircuitStore.getState().redo();
    expect(useCircuitStore.getState().doc.components.find((c) => c.id === placed!.id)?.params.width).toBe(8);
  });

  it('adds orthogonal wires with normalization and supports delete + undo', () => {
    const store = useCircuitStore.getState();
    const startWires = store.doc.wires.length;
    store.addWireRoute({ x: 200, y: 0 }, { x: 260, y: 40 }, true);
    expect(useCircuitStore.getState().doc.wires.length).toBe(startWires + 2);

    const addedWire = useCircuitStore.getState().doc.wires[startWires];
    useCircuitStore.getState().selectOnlyWire(addedWire.id);
    useCircuitStore.getState().deleteSelected();
    expect(useCircuitStore.getState().doc.wires.length).toBe(startWires + 1);

    useCircuitStore.getState().undo();
    expect(useCircuitStore.getState().doc.wires.length).toBe(startWires + 2);
  });
});
