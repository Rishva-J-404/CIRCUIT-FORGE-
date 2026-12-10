import { create } from 'zustand';
import { sharedSimClient } from '@/engine/worker/simClient';
import {
  BridgeThresholds,
  CircuitDocument,
  ComponentInstance,
  EditorToolMode,
  Facing,
  LOGIC_FAMILY_PRESETS,
  LogicFamilyId,
  MAX_UNDO_HISTORY,
  ParameterValue,
  Point,
  ProbeChannel,
  SubcircuitDef,
  WireSegment
} from '@/core/types';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import {
  getComponentWorldPins,
  normalizeWires,
  routeOrthogonal,
  snapPoint
} from '@/core/wireGeometry';

let uidCounter = 1;
export function nextId(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

export function createStarterDocument(): CircuitDocument {
  const gnd: ComponentInstance = {
    id: 'cmp_gnd_0',
    defId: 'ground',
    x: 0,
    y: 90,
    facing: 0,
    flipX: false,
    label: '',
    params: {}
  };
  const src: ComponentInstance = {
    id: 'cmp_src_0',
    defId: 'dc_source',
    x: -120,
    y: 0,
    facing: 0,
    flipX: false,
    label: 'V1',
    params: { waveform: 'sine', dc: 5, amplitude: 5, frequency: 100, phase: 0, duty: 50 }
  };
  const res: ComponentInstance = {
    id: 'cmp_res_0',
    defId: 'resistor',
    x: -30,
    y: -50,
    facing: 0,
    flipX: false,
    label: 'R1',
    params: { resistance: 220 }
  };
  const led: ComponentInstance = {
    id: 'cmp_led_0',
    defId: 'led',
    x: 40,
    y: 0,
    facing: 90,
    flipX: false,
    label: 'D1',
    params: { wavelength: 520, vf: 2, ifNominal: 0.02 }
  };

  const components = [gnd, src, res, led];
  const pins = collectAllPinPoints(components);
  const rawWires: WireSegment[] = [
    ...routeOrthogonal({ x: -120, y: -30 }, { x: -60, y: -50 }, false, 'w0'),
    ...routeOrthogonal({ x: 0, y: -50 }, { x: 40, y: -30 }, true, 'w1'),
    ...routeOrthogonal({ x: -120, y: 30 }, { x: 40, y: 30 }, true, 'w2'),
    ...routeOrthogonal({ x: 40, y: 30 }, { x: 0, y: 80 }, false, 'w3')
  ];

  return {
    id: 'doc_starter',
    name: 'Mixed-Signal Workbench',
    version: 1,
    updatedAt: Date.now(),
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components,
    wires: normalizeWires(rawWires, pins, (i) => `w_init_${i}`),
    probes: [
      {
        id: 'prb_v_led',
        targetType: 'component',
        targetId: 'cmp_led_0',
        kind: 'voltage',
        color: '#8080FF',
        label: 'D1 (V)'
      },
      {
        id: 'prb_i_led',
        targetType: 'component',
        targetId: 'cmp_led_0',
        kind: 'current',
        color: '#40EA40',
        label: 'D1 (I)'
      }
    ]
  };
}

export function createEmptyDocument(): CircuitDocument {
  return {
    id: nextId('doc'),
    name: 'Untitled Circuit',
    version: 1,
    updatedAt: Date.now(),
    thresholds: { family: '5V_CMOS', ...LOGIC_FAMILY_PRESETS['5V_CMOS'] },
    components: [
      {
        id: nextId('cmp'),
        defId: 'ground',
        x: 0,
        y: 60,
        facing: 0,
        flipX: false,
        label: '',
        params: {}
      }
    ],
    wires: [],
    probes: []
  };
}

function collectAllPinPoints(components: ComponentInstance[]): Point[] {
  const pts: Point[] = [];
  for (const c of components) {
    const def = COMPONENT_DEF_MAP.get(c.defId);
    if (!def) continue;
    for (const p of getComponentWorldPins(c, def)) {
      pts.push({ x: p.x, y: p.y });
    }
  }
  return pts;
}

const SCOPE_COLORS = ['#8080FF', '#40EA40', '#FFA726', '#EF5350', '#26C6DA', '#AB47BC'];

export interface CameraState {
  panX: number;
  panY: number;
  zoom: number;
}

export interface CircuitStoreState {
  doc: CircuitDocument;
  undoStack: CircuitDocument[];
  redoStack: CircuitDocument[];
  camera: CameraState;
  toolMode: EditorToolMode;
  placingDefId: string | null;
  selectedComponentIds: string[];
  selectedWireIds: string[];
  activeParamKey: string | null;
  wireStart: Point | null;
  wirePreferHoriz: boolean;
  clipboard: ComponentInstance[];

  // UI shell & simulation chrome
  paletteOpen: boolean;
  paletteSearch: string;
  collapsedCategories: Record<string, boolean>;
  settingsOpen: boolean;
  workspaceOpen: boolean;
  activeWorkbenchModal: 'none' | 'chronogram' | 'analyze' | 'testVectors' | 'hexEditor' | 'subcircuits';
  simRunning: boolean;
  simSpeed: number; // 1 = real-time scale, <1 slow motion
  conventionalCurrent: boolean;
  iecSymbols: boolean;

  // Actions
  setToolMode: (mode: EditorToolMode) => void;
  startPlacing: (defId: string | null) => void;
  setPaletteOpen: (open: boolean) => void;
  setPaletteSearch: (q: string) => void;
  toggleCategory: (category: string) => void;
  setSettingsOpen: (open: boolean) => void;
  setWorkspaceOpen: (open: boolean) => void;
  setWorkbenchModal: (modal: CircuitStoreState['activeWorkbenchModal']) => void;
  setCircuitName: (name: string) => void;
  newCircuit: () => void;
  loadStarterCircuit: () => void;
  loadDocument: (doc: CircuitDocument) => void;
  setCustomThresholds: (partial: Partial<Omit<BridgeThresholds, 'family'>>) => void;
  saveSubcircuitDef: (sub: SubcircuitDef) => void;
  removeSubcircuitDef: (id: string) => void;

  // Camera
  setCamera: (partial: Partial<CameraState>) => void;
  zoomAt: (screenX: number, screenY: number, factor: number, viewportWidth: number, viewportHeight: number) => void;
  resetCamera: () => void;

  // Selection & Param Editor
  selectOnlyComponent: (id: string | null) => void;
  toggleSelectComponent: (id: string) => void;
  selectOnlyWire: (id: string | null) => void;
  selectRect: (componentIds: string[], wireIds: string[], additive: boolean) => void;
  clearSelection: () => void;
  setActiveParamKey: (key: string | null) => void;

  // Document mutations (undoable)
  placeComponent: (defId: string, worldPos: Point) => ComponentInstance | null;
  moveSelectedComponents: (dx: number, dy: number, commitUndo?: boolean) => void;
  commitSnapshotForMove: (beforeDoc: CircuitDocument) => void;
  rotateSelected: (deltaDeg?: 90 | -90) => void;
  flipSelected: () => void;
  deleteSelected: () => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  updateComponentParam: (componentId: string, key: string, value: ParameterValue, pushUndo?: boolean) => void;
  updateComponentLabel: (componentId: string, label: string) => void;
  toggleComponentProbe: (componentId: string, kind?: 'voltage' | 'current') => void;
  toggleWireProbe: (wireId: string) => void;
  moveProbeTarget: (
    probeId: string,
    targetType: 'node' | 'component',
    targetId: string,
    label: string
  ) => void;
  removeProbe: (probeId: string) => void;

  // Wiring
  setWireStart: (pt: Point | null) => void;
  setWirePreferHoriz: (prefer: boolean) => void;
  addWireRoute: (from: Point, to: Point, preferHoriz: boolean) => void;

  // Simulation & Settings
  toggleSimRunning: () => void;
  rewindSimulation: () => void;
  stepDigitalClock: () => void;
  setSimSpeed: (speed: number) => void;
  setConventionalCurrent: (v: boolean) => void;
  setIecSymbols: (v: boolean) => void;
  setLogicFamily: (family: LogicFamilyId) => void;
  undo: () => void;
  redo: () => void;
}

function pushUndoDoc(stack: CircuitDocument[], doc: CircuitDocument): CircuitDocument[] {
  const next = [...stack, structuredClone(doc)];
  return next.length > MAX_UNDO_HISTORY ? next.slice(next.length - MAX_UNDO_HISTORY) : next;
}

export const useCircuitStore = create<CircuitStoreState>((set, get) => ({
  doc: createStarterDocument(),
  undoStack: [],
  redoStack: [],
  camera: { panX: 0, panY: 0, zoom: 1.35 },
  toolMode: 'edit',
  placingDefId: null,
  selectedComponentIds: [],
  selectedWireIds: [],
  activeParamKey: null,
  wireStart: null,
  wirePreferHoriz: true,
  clipboard: [],

  paletteOpen: true,
  paletteSearch: '',
  collapsedCategories: {},
  settingsOpen: false,
  workspaceOpen: false,
  activeWorkbenchModal: 'none',
  simRunning: true,
  simSpeed: 0.005, // 5 ms/s default
  conventionalCurrent: true,
  iecSymbols: false,

  setToolMode: (toolMode) => set({ toolMode, placingDefId: null, wireStart: null }),
  startPlacing: (placingDefId) =>
    set({
      placingDefId,
      wireStart: null,
      toolMode: placingDefId ? 'edit' : get().toolMode
    }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setPaletteSearch: (paletteSearch) => set({ paletteSearch }),
  toggleCategory: (category) =>
    set((s) => ({
      collapsedCategories: {
        ...s.collapsedCategories,
        [category]: !s.collapsedCategories[category]
      }
    })),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setWorkspaceOpen: (workspaceOpen) => set({ workspaceOpen }),
  setWorkbenchModal: (activeWorkbenchModal) => set({ activeWorkbenchModal }),

  setCircuitName: (name) =>
    set((s) => ({
      doc: { ...s.doc, name, updatedAt: Date.now() }
    })),

  newCircuit: () =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, s.doc),
      redoStack: [],
      doc: createEmptyDocument(),
      selectedComponentIds: [],
      selectedWireIds: [],
      activeParamKey: null,
      wireStart: null,
      camera: { panX: 0, panY: 0, zoom: 1.35 }
    })),

  loadStarterCircuit: () =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, s.doc),
      redoStack: [],
      doc: createStarterDocument(),
      selectedComponentIds: [],
      selectedWireIds: [],
      activeParamKey: null,
      wireStart: null,
      camera: { panX: 0, panY: 0, zoom: 1.35 }
    })),

  loadDocument: (nextDoc) =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, s.doc),
      redoStack: [],
      doc: structuredClone(nextDoc),
      selectedComponentIds: [],
      selectedWireIds: [],
      activeParamKey: null,
      wireStart: null,
      camera: { panX: 0, panY: 0, zoom: 1.25 }
    })),

  setCustomThresholds: (partial) =>
    set((s) => ({
      doc: {
        ...s.doc,
        thresholds: { ...s.doc.thresholds, family: 'CUSTOM', ...partial },
        updatedAt: Date.now()
      }
    })),

  saveSubcircuitDef: (sub) =>
    set((s) => {
      const existing = s.doc.subcircuits ?? [];
      const nextSubs = existing.some((x) => x.id === sub.id)
        ? existing.map((x) => (x.id === sub.id ? sub : x))
        : [...existing, sub];
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, subcircuits: nextSubs, updatedAt: Date.now() }
      };
    }),

  removeSubcircuitDef: (id) =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, s.doc),
      redoStack: [],
      doc: {
        ...s.doc,
        subcircuits: (s.doc.subcircuits ?? []).filter((x) => x.id !== id),
        updatedAt: Date.now()
      }
    })),

  setCamera: (partial) => set((s) => ({ camera: { ...s.camera, ...partial } })),

  zoomAt: (screenX, screenY, factor, viewportWidth, viewportHeight) =>
    set((s) => {
      const oldZoom = s.camera.zoom;
      const newZoom = Math.min(4, Math.max(0.25, oldZoom * factor));
      if (newZoom === oldZoom) return s;

      const cx = viewportWidth / 2;
      const cy = viewportHeight / 2;
      const worldX = (screenX - cx) / oldZoom - s.camera.panX;
      const worldY = (screenY - cy) / oldZoom - s.camera.panY;

      const panX = (screenX - cx) / newZoom - worldX;
      const panY = (screenY - cy) / newZoom - worldY;
      return { camera: { panX, panY, zoom: newZoom } };
    }),

  resetCamera: () => set({ camera: { panX: 0, panY: 0, zoom: 1.35 } }),

  selectOnlyComponent: (id) =>
    set(() => {
      if (!id) return { selectedComponentIds: [], selectedWireIds: [], activeParamKey: null };
      const inst = get().doc.components.find((c) => c.id === id);
      const def = inst ? COMPONENT_DEF_MAP.get(inst.defId) : undefined;
      const firstParam = def?.params.find(
        (p) => p.kind === 'number' || p.kind === 'wavelength' || p.kind === 'bitwidth'
      );
      return {
        selectedComponentIds: [id],
        selectedWireIds: [],
        activeParamKey: firstParam?.key ?? null
      };
    }),

  toggleSelectComponent: (id) =>
    set((s) => {
      const exists = s.selectedComponentIds.includes(id);
      const next = exists
        ? s.selectedComponentIds.filter((x) => x !== id)
        : [...s.selectedComponentIds, id];
      return { selectedComponentIds: next, activeParamKey: next.length === 1 ? s.activeParamKey : null };
    }),

  selectOnlyWire: (id) =>
    set({
      selectedComponentIds: [],
      selectedWireIds: id ? [id] : [],
      activeParamKey: null
    }),

  selectRect: (componentIds, wireIds, additive) =>
    set((s) => ({
      selectedComponentIds: additive
        ? Array.from(new Set([...s.selectedComponentIds, ...componentIds]))
        : componentIds,
      selectedWireIds: additive ? Array.from(new Set([...s.selectedWireIds, ...wireIds])) : wireIds,
      activeParamKey: null
    })),

  clearSelection: () =>
    set({ selectedComponentIds: [], selectedWireIds: [], activeParamKey: null, wireStart: null }),

  setActiveParamKey: (activeParamKey) => set({ activeParamKey }),

  placeComponent: (defId, worldPos) => {
    const def = COMPONENT_DEF_MAP.get(defId);
    if (!def) return null;

    const snapped = snapPoint(worldPos);
    const defaults: Record<string, ParameterValue> = {};
    for (const p of def.params) defaults[p.key] = p.defaultValue;

    const countOfType = get().doc.components.filter((c) => c.defId === defId).length + 1;
    const inst: ComponentInstance = {
      id: nextId('cmp'),
      defId,
      x: snapped.x,
      y: snapped.y,
      facing: 0,
      flipX: false,
      label: defId === 'ground' ? '' : `${def.shortName}${countOfType}`,
      params: defaults
    };

    const firstNumParam = def.params.find(
      (p) => p.kind === 'number' || p.kind === 'wavelength' || p.kind === 'bitwidth'
    );

    set((s) => {
      const nextComponents = [...s.doc.components, inst];
      const nextWires = normalizeWires(
        s.doc.wires,
        collectAllPinPoints(nextComponents),
        (i) => nextId(`w${i}`)
      );
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, components: nextComponents, wires: nextWires, updatedAt: Date.now() },
        selectedComponentIds: [inst.id],
        selectedWireIds: [],
        activeParamKey: firstNumParam?.key ?? null,
        placingDefId: null
      };
    });

    return inst;
  },

  moveSelectedComponents: (dx, dy, commitUndo = false) =>
    set((s) => {
      if (s.selectedComponentIds.length === 0) return s;
      const selSet = new Set(s.selectedComponentIds);
      const nextComponents = s.doc.components.map((c) =>
        selSet.has(c.id) ? { ...c, x: snapPoint({ x: c.x + dx, y: 0 }).x, y: snapPoint({ x: 0, y: c.y + dy }).y } : c
      );
      const nextWires = normalizeWires(
        s.doc.wires,
        collectAllPinPoints(nextComponents),
        (i) => nextId(`w${i}`)
      );
      return {
        undoStack: commitUndo ? pushUndoDoc(s.undoStack, s.doc) : s.undoStack,
        redoStack: commitUndo ? [] : s.redoStack,
        doc: { ...s.doc, components: nextComponents, wires: nextWires, updatedAt: Date.now() }
      };
    }),

  commitSnapshotForMove: (beforeDoc) =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, beforeDoc),
      redoStack: []
    })),

  rotateSelected: (deltaDeg = 90) =>
    set((s) => {
      if (s.selectedComponentIds.length === 0) return s;
      const selSet = new Set(s.selectedComponentIds);
      const nextComponents = s.doc.components.map((c) => {
        if (!selSet.has(c.id)) return c;
        const nextFacing = (((c.facing + deltaDeg) % 360) + 360) % 360 as Facing;
        return { ...c, facing: nextFacing };
      });
      const nextWires = normalizeWires(
        s.doc.wires,
        collectAllPinPoints(nextComponents),
        (i) => nextId(`w${i}`)
      );
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, components: nextComponents, wires: nextWires, updatedAt: Date.now() }
      };
    }),

  flipSelected: () =>
    set((s) => {
      if (s.selectedComponentIds.length === 0) return s;
      const selSet = new Set(s.selectedComponentIds);
      const nextComponents = s.doc.components.map((c) =>
        selSet.has(c.id) ? { ...c, flipX: !c.flipX } : c
      );
      const nextWires = normalizeWires(
        s.doc.wires,
        collectAllPinPoints(nextComponents),
        (i) => nextId(`w${i}`)
      );
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, components: nextComponents, wires: nextWires, updatedAt: Date.now() }
      };
    }),

  deleteSelected: () =>
    set((s) => {
      if (s.selectedComponentIds.length === 0 && s.selectedWireIds.length === 0) return s;
      const compSet = new Set(s.selectedComponentIds);
      const wireSet = new Set(s.selectedWireIds);
      const nextComponents = s.doc.components.filter((c) => !compSet.has(c.id));
      const remainingWires = s.doc.wires.filter((w) => !wireSet.has(w.id));
      const nextWires = normalizeWires(
        remainingWires,
        collectAllPinPoints(nextComponents),
        (i) => nextId(`w${i}`)
      );
      const nextProbes = s.doc.probes.filter((p) => !compSet.has(p.targetId));
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: {
          ...s.doc,
          components: nextComponents,
          wires: nextWires,
          probes: nextProbes,
          updatedAt: Date.now()
        },
        selectedComponentIds: [],
        selectedWireIds: [],
        activeParamKey: null
      };
    }),

  copySelected: () =>
    set((s) => {
      if (s.selectedComponentIds.length === 0) return s;
      const compSet = new Set(s.selectedComponentIds);
      return {
        clipboard: s.doc.components.filter((c) => compSet.has(c.id)).map((c) => structuredClone(c))
      };
    }),

  pasteClipboard: () =>
    set((s) => {
      if (s.clipboard.length === 0) return s;
      const pasted = s.clipboard.map((c) => ({
        ...structuredClone(c),
        id: nextId('cmp'),
        x: c.x + 20,
        y: c.y + 20
      }));
      const nextComponents = [...s.doc.components, ...pasted];
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, components: nextComponents, updatedAt: Date.now() },
        selectedComponentIds: pasted.map((c) => c.id),
        selectedWireIds: []
      };
    }),

  updateComponentParam: (componentId, key, value, pushUndo = true) =>
    set((s) => {
      const nextComponents = s.doc.components.map((c) =>
        c.id === componentId ? { ...c, params: { ...c.params, [key]: value } } : c
      );
      return {
        undoStack: pushUndo ? pushUndoDoc(s.undoStack, s.doc) : s.undoStack,
        redoStack: pushUndo ? [] : s.redoStack,
        doc: { ...s.doc, components: nextComponents, updatedAt: Date.now() }
      };
    }),

  updateComponentLabel: (componentId, label) =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, s.doc),
      redoStack: [],
      doc: {
        ...s.doc,
        components: s.doc.components.map((c) => (c.id === componentId ? { ...c, label } : c)),
        updatedAt: Date.now()
      }
    })),

  toggleComponentProbe: (componentId, kind = 'voltage') =>
    set((s) => {
      const existing = s.doc.probes.find(
        (p) => p.targetType === 'component' && p.targetId === componentId && p.kind === kind
      );
      const baseLabel =
        s.doc.components.find((c) => c.id === componentId)?.label || componentId;
      const nextProbes: ProbeChannel[] = existing
        ? s.doc.probes.filter((p) => p.id !== existing.id)
        : [
            ...s.doc.probes,
            {
              id: nextId('prb'),
              targetType: 'component',
              targetId: componentId,
              kind,
              color: SCOPE_COLORS[s.doc.probes.length % SCOPE_COLORS.length],
              label: `${baseLabel} (${kind === 'current' ? 'I' : 'V'})`
            }
          ];
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, probes: nextProbes, updatedAt: Date.now() }
      };
    }),

  toggleWireProbe: (wireId) =>
    set((s) => {
      const existing = s.doc.probes.find(
        (p) => p.targetType === 'node' && p.targetId === wireId
      );
      const nextProbes: ProbeChannel[] = existing
        ? s.doc.probes.filter((p) => p.id !== existing.id)
        : [
            ...s.doc.probes,
            {
              id: nextId('prb'),
              targetType: 'node',
              targetId: wireId,
              kind: 'voltage',
              color: SCOPE_COLORS[s.doc.probes.length % SCOPE_COLORS.length],
              label: `Node ${s.doc.probes.length + 1}`
            }
          ];
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, probes: nextProbes, updatedAt: Date.now() }
      };
    }),

  moveProbeTarget: (probeId, targetType, targetId, label) =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, s.doc),
      redoStack: [],
      doc: {
        ...s.doc,
        probes: s.doc.probes.map((p) =>
          p.id === probeId
            ? { ...p, targetType, targetId, kind: targetType === 'node' ? 'voltage' : p.kind, label }
            : p
        ),
        updatedAt: Date.now()
      }
    })),

  removeProbe: (probeId) =>
    set((s) => ({
      undoStack: pushUndoDoc(s.undoStack, s.doc),
      redoStack: [],
      doc: { ...s.doc, probes: s.doc.probes.filter((p) => p.id !== probeId), updatedAt: Date.now() }
    })),

  setWireStart: (wireStart) => set({ wireStart }),
  setWirePreferHoriz: (wirePreferHoriz) => set({ wirePreferHoriz }),

  addWireRoute: (from, to, preferHoriz) =>
    set((s) => {
      const newSegs = routeOrthogonal(from, to, preferHoriz, nextId('w'));
      if (newSegs.length === 0) return { wireStart: null };
      const combined = [...s.doc.wires, ...newSegs];
      const nextWires = normalizeWires(
        combined,
        collectAllPinPoints(s.doc.components),
        (i) => nextId(`w${i}`)
      );
      return {
        undoStack: pushUndoDoc(s.undoStack, s.doc),
        redoStack: [],
        doc: { ...s.doc, wires: nextWires, updatedAt: Date.now() },
        wireStart: null
      };
    }),

  toggleSimRunning: () => set((s) => ({ simRunning: !s.simRunning })),
  rewindSimulation: () => {
    sharedSimClient.rewind();
    set({ simRunning: false });
  },
  stepDigitalClock: () => {
    sharedSimClient.stepClock();
  },
  setSimSpeed: (simSpeed) => set({ simSpeed }),
  setConventionalCurrent: (conventionalCurrent) => set({ conventionalCurrent }),
  setIecSymbols: (iecSymbols) => set({ iecSymbols }),
  setLogicFamily: (family) =>
    set((s) => {
      if (family === 'CUSTOM') {
        return { doc: { ...s.doc, thresholds: { ...s.doc.thresholds, family } } };
      }
      return {
        doc: {
          ...s.doc,
          thresholds: { family, ...LOGIC_FAMILY_PRESETS[family] }
        }
      };
    }),

  undo: () =>
    set((s) => {
      if (s.undoStack.length === 0) return s;
      const previous = s.undoStack[s.undoStack.length - 1];
      return {
        doc: previous,
        undoStack: s.undoStack.slice(0, -1),
        redoStack: [...s.redoStack, structuredClone(s.doc)],
        selectedComponentIds: [],
        selectedWireIds: [],
        activeParamKey: null,
        wireStart: null
      };
    }),

  redo: () =>
    set((s) => {
      if (s.redoStack.length === 0) return s;
      const next = s.redoStack[s.redoStack.length - 1];
      return {
        doc: next,
        undoStack: [...s.undoStack, structuredClone(s.doc)],
        redoStack: s.redoStack.slice(0, -1),
        selectedComponentIds: [],
        selectedWireIds: [],
        activeParamKey: null,
        wireStart: null
      };
    })
}));

// Keep simulation worker synced with document, run state, and speed
let prevSyncDoc: CircuitDocument | null = null;
let prevSyncRun: boolean | null = null;
let prevSyncSpeed: number | null = null;

useCircuitStore.subscribe((state) => {
  if (state.doc !== prevSyncDoc) {
    prevSyncDoc = state.doc;
    sharedSimClient.setDocument(state.doc);
  }
  if (state.simSpeed !== prevSyncSpeed) {
    prevSyncSpeed = state.simSpeed;
    sharedSimClient.setSpeed(state.simSpeed);
  }
  if (state.simRunning !== prevSyncRun) {
    prevSyncRun = state.simRunning;
    sharedSimClient.setRunning(state.simRunning);
  }
});

// Initialize simulation immediately on store load
{
  const s = useCircuitStore.getState();
  prevSyncDoc = s.doc;
  prevSyncRun = s.simRunning;
  prevSyncSpeed = s.simSpeed;
  sharedSimClient.setDocument(s.doc);
  sharedSimClient.setSpeed(s.simSpeed);
  sharedSimClient.setRunning(s.simRunning);
}
