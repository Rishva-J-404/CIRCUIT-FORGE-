import { useEffect, useRef, useState } from 'react';
import { CircuitDocument, Point } from '@/core/types';
import {
  getComponentWorldBounds,
  getComponentWorldPins,
  hitTestComponent,
  hitTestWire,
  snapPoint
} from '@/core/wireGeometry';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';
import { SimFrameSnapshot } from '@/engine/worker/SimEngine';
import { sharedSimClient } from '@/engine/worker/simClient';
import {
  getProbeAnchorWorld,
  renderCircuitCanvas,
  screenToWorld
} from '@/renderer/CanvasRenderer';
import { useCircuitStore } from '@/store/circuitStore';
import { AnalogRotaryDial } from './AnalogRotaryDial';
import { ParameterEditor } from './ParameterEditor';

type DragMode =
  | { kind: 'none' }
  | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
  | { kind: 'move'; startWorld: Point; lastStep: Point; beforeDoc: CircuitDocument }
  | { kind: 'marquee'; startWorld: Point; currentWorld: Point; additive: boolean }
  | { kind: 'probe'; probeId: string; cursor: Point }
  | { kind: 'poke_button'; compId: string };

export function CircuitCanvas() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const doc = useCircuitStore((s) => s.doc);
  const camera = useCircuitStore((s) => s.camera);
  const toolMode = useCircuitStore((s) => s.toolMode);
  const placingDefId = useCircuitStore((s) => s.placingDefId);
  const selectedCompIds = useCircuitStore((s) => s.selectedComponentIds);
  const selectedWireIds = useCircuitStore((s) => s.selectedWireIds);
  const wireStart = useCircuitStore((s) => s.wireStart);
  const wirePreferHoriz = useCircuitStore((s) => s.wirePreferHoriz);
  const iecSymbols = useCircuitStore((s) => s.iecSymbols);
  const conventionalCurrent = useCircuitStore((s) => s.conventionalCurrent);
  const simRunning = useCircuitStore((s) => s.simRunning);

  const [size, setSize] = useState({ width: 800, height: 600 });
  const [hoveredPin, setHoveredPin] = useState<Point | null>(null);
  const [cursorWorld, setCursorWorld] = useState<Point | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [draggingProbe, setDraggingProbe] = useState<{ probeId: string; cursor: Point } | null>(null);
  const simFrameRef = useRef<SimFrameSnapshot | null>(sharedSimClient.getLatestFrame());
  const [renderTick, setRenderTick] = useState(0);
  const animPhaseRef = useRef(0);

  const dragRef = useRef<DragMode>({ kind: 'none' });
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);

  // Track container dimensions cleanly via ResizeObserver
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keyboard shortcuts matching EveryCircuit + Logisim conventions
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const store = useCircuitStore.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        store.copySelected();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        store.pasteClipboard();
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'r':
          e.preventDefault();
          store.rotateSelected(e.shiftKey ? -90 : 90);
          break;
        case 'f':
          e.preventDefault();
          store.flipSelected();
          break;
        case 'w':
          if (store.selectedComponentIds.length === 1) {
            e.preventDefault();
            store.toggleComponentProbe(store.selectedComponentIds[0]);
          }
          break;
        case ' ':
          e.preventDefault();
          store.toggleSimRunning();
          break;
        case 'delete':
        case 'backspace':
          e.preventDefault();
          store.deleteSelected();
          break;
        case 'escape':
          if (store.placingDefId) store.startPlacing(null);
          else if (store.wireStart) store.setWireStart(null);
          else store.clearSelection();
          break;
        case 'e':
          store.setToolMode('edit');
          break;
        case 'p':
          store.setToolMode('poke');
          break;
        case 'v':
          store.setToolMode('select');
          break;
        case 'l':
          store.setToolMode('wire');
          break;
        case '=':
        case '+': {
          e.preventDefault();
          const rect = canvasRef.current?.getBoundingClientRect();
          if (rect) store.zoomAt(rect.width / 2, rect.height / 2, 1.15, rect.width, rect.height);
          break;
        }
        case '-': {
          e.preventDefault();
          const rect = canvasRef.current?.getBoundingClientRect();
          if (rect) store.zoomAt(rect.width / 2, rect.height / 2, 1 / 1.15, rect.width, rect.height);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Native non-passive wheel handler prevents browser tab zoom and smooths trackpad deltas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const deltaScale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 160 : 1;
      const dy = Math.max(-120, Math.min(120, e.deltaY * deltaScale));
      if (dy === 0) return;
      const sensitivity = e.ctrlKey ? 0.004 : 0.0018;
      const factor = Math.exp(-dy * sensitivity);
      useCircuitStore.getState().zoomAt(
        e.clientX - rect.left,
        e.clientY - rect.top,
        factor,
        rect.width,
        rect.height
      );
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  // Subscribe to simulation frames and drive 60fps animation loop when running
  useEffect(() => {
    const unsub = sharedSimClient.subscribe((frame) => {
      simFrameRef.current = frame;
      setRenderTick((t) => (t + 1) & 0xfffffff);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!simRunning) return;
    let rafId = 0;
    let lastTs = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      animPhaseRef.current += dt;
      setRenderTick((t) => (t + 1) & 0xfffffff);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [simRunning]);

  // Draw Canvas2D frame
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    renderCircuitCanvas(
      ctx,
      size.width,
      size.height,
      doc,
      COMPONENT_DEF_MAP,
      camera.panX,
      camera.panY,
      camera.zoom,
      {
        selectedComponentIds: new Set(selectedCompIds),
        selectedWireIds: new Set(selectedWireIds),
        hoveredPin,
        wireStart,
        wireCursor: cursorWorld,
        wirePreferHoriz,
        placingDef: placingDefId ? COMPONENT_DEF_MAP.get(placingDefId) ?? null : null,
        placingPos: cursorWorld,
        marqueeRect,
        draggingProbe,
        iecSymbols,
        conventionalCurrent,
        simRunning,
        simFrame: simFrameRef.current,
        animPhase: animPhaseRef.current
      }
    );
    ctx.restore();
  }, [
    size,
    doc,
    camera,
    selectedCompIds,
    selectedWireIds,
    hoveredPin,
    wireStart,
    cursorWorld,
    wirePreferHoriz,
    placingDefId,
    marqueeRect,
    draggingProbe,
    iecSymbols,
    conventionalCurrent,
    simRunning,
    renderTick
  ]);

  const findNearestSnapPin = (world: Point): Point | null => {
    let best: Point | null = null;
    let bestD2 = 100; // within 10px
    for (const c of doc.components) {
      const def = COMPONENT_DEF_MAP.get(c.defId);
      if (!def) continue;
      for (const pin of getComponentWorldPins(c, def)) {
        const d2 = (pin.x - world.x) ** 2 + (pin.y - world.y) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { x: pin.x, y: pin.y };
        }
      }
    }
    for (const w of doc.wires) {
      for (const end of [
        { x: w.x1, y: w.y1 },
        { x: w.x2, y: w.y2 }
      ]) {
        const d2 = (end.x - world.x) ** 2 + (end.y - world.y) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = end;
        }
      }
    }
    return best;
  };

  const toLocalScreen = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: clientX - (rect?.left ?? 0),
      y: clientY - (rect?.top ?? 0)
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const local = toLocalScreen(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, local);

    // Two-finger touch pinch zoom
    if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      dragRef.current = { kind: 'none' };
      return;
    }

    const store = useCircuitStore.getState();
    const rawWorld = screenToWorld(
      local.x,
      local.y,
      size.width,
      size.height,
      store.camera.panX,
      store.camera.panY,
      store.camera.zoom
    );
    const snapped = snapPoint(rawWorld);

    // Middle mouse or Space/Alt pan
    if (e.button === 1) {
      dragRef.current = {
        kind: 'pan',
        startX: local.x,
        startY: local.y,
        origPanX: store.camera.panX,
        origPanY: store.camera.panY
      };
      return;
    }

    // Active component placement
    if (store.placingDefId) {
      store.placeComponent(store.placingDefId, snapped);
      return;
    }

    const pinHit = findNearestSnapPin(rawWorld);

    // Drag existing probe badge onto another component or wire
    for (let i = 0; i < store.doc.probes.length; i++) {
      const p = store.doc.probes[i];
      const anchor = getProbeAnchorWorld(p.targetType, p.targetId, store.doc, COMPONENT_DEF_MAP);
      if (anchor) {
        const offsetX = p.targetType === 'component' ? i * 6 : 0;
        if (Math.hypot(rawWorld.x - (anchor.x + offsetX), rawWorld.y - anchor.y) <= 8) {
          dragRef.current = { kind: 'probe', probeId: p.id, cursor: rawWorld };
          setDraggingProbe({ probeId: p.id, cursor: rawWorld });
          return;
        }
      }
    }

    // Complete an active wire route
    if (store.wireStart) {
      const target = pinHit ?? snapped;
      store.addWireRoute(store.wireStart, target, store.wirePreferHoriz);
      return;
    }

    // Place Text Label directly on click in Text mode
    if (store.toolMode === 'text') {
      const compHitText = hitTestComponent(rawWorld, store.doc.components, COMPONENT_DEF_MAP);
      if (compHitText) {
        store.selectOnlyComponent(compHitText.id);
      } else {
        const placed = store.placeComponent('text_note', snapped);
        if (placed) store.selectOnlyComponent(placed.id);
      }
      return;
    }

    // Start wiring if in Wire mode OR clicking a terminal pin in Edit mode
    if (store.toolMode === 'wire' || (store.toolMode === 'edit' && pinHit)) {
      store.setWireStart(pinHit ?? snapped);
      return;
    }

    // Check component click
    const compHit = hitTestComponent(rawWorld, store.doc.components, COMPONENT_DEF_MAP);
    if (compHit) {
      if (store.toolMode === 'poke') {
        if (compHit.defId === 'switch_spst' || compHit.defId === 'button_no') {
          store.updateComponentParam(compHit.id, 'closed', !compHit.params.closed);
          return;
        }
        if (compHit.defId === 'switch_spdt') {
          store.updateComponentParam(
            compHit.id,
            'position',
            compHit.params.position === 'b' ? 'a' : 'b'
          );
          return;
        }
        if (compHit.defId === 'pin_in') {
          const w = Math.max(1, Number(compHit.params.width ?? 1));
          const cur = String(compHit.params.value ?? '0').trim().toUpperCase();
          let nextVal = '0';
          if (w === 1) {
            const tri = compHit.params.behavior === 'tristate';
            nextVal = cur === '0' ? '1' : tri && cur === '1' ? 'Z' : '0';
          } else {
            const mod = 1 << Math.min(w, 8);
            const num = parseInt(cur, 16) || 0;
            nextVal = (((e.shiftKey ? num - 1 + mod : num + 1) % mod) & (mod - 1))
              .toString(16)
              .toUpperCase();
          }
          store.updateComponentParam(compHit.id, 'value', nextVal);
          return;
        }
        if (compHit.defId === 'clock') {
          store.stepDigitalClock();
          return;
        }
        if (compHit.defId === 'digital_button') {
          store.updateComponentParam(compHit.id, 'pressed', true, false);
          dragRef.current = { kind: 'poke_button', compId: compHit.id };
          return;
        }
        if (compHit.defId === 'digital_switch') {
          store.updateComponentParam(compHit.id, 'closed', !compHit.params.closed);
          return;
        }
        if (compHit.defId === 'two_way_switch') {
          store.updateComponentParam(compHit.id, 'position', Number(compHit.params.position ?? 0) === 1 ? 0 : 1);
          return;
        }
        if (compHit.defId === 'dip_switch') {
          const n = Math.max(1, Math.min(16, Number(compHit.params.number ?? 8)));
          const bitIdx = Math.max(0, Math.min(n - 1, Math.round((rawWorld.x - compHit.x) / 10 + (n - 1) / 2)));
          let mask = 0n;
          try {
            mask = BigInt('0x' + String(compHit.params.positions ?? '0').replace(/^0x/i, ''));
          } catch {
            mask = 0n;
          }
          store.updateComponentParam(compHit.id, 'positions', (mask ^ (1n << BigInt(bitIdx))).toString(16).toUpperCase());
          return;
        }
        if (compHit.defId === 'digital_slider') {
          const w = Math.max(1, Math.min(8, Number(compHit.params.width ?? 8)));
          const max = (1 << w) - 1;
          const frac = Math.max(0, Math.min(1, (rawWorld.x - compHit.x + 28) / 56));
          store.updateComponentParam(compHit.id, 'value', Math.round(frac * max));
          return;
        }
      }
      if (e.shiftKey) {
        store.toggleSelectComponent(compHit.id);
      } else if (!store.selectedComponentIds.includes(compHit.id)) {
        store.selectOnlyComponent(compHit.id);
      }
      dragRef.current = {
        kind: 'move',
        startWorld: snapped,
        lastStep: snapped,
        beforeDoc: structuredClone(store.doc)
      };
      return;
    }

    // Check wire click
    const wireHit = hitTestWire(rawWorld, store.doc.wires);
    if (wireHit) {
      store.selectOnlyWire(wireHit.id);
      return;
    }

    // Empty background click: Shift or Select mode starts marquee; Edit mode pans
    if (store.toolMode === 'select' || e.shiftKey) {
      dragRef.current = {
        kind: 'marquee',
        startWorld: rawWorld,
        currentWorld: rawWorld,
        additive: e.shiftKey
      };
      return;
    }

    store.clearSelection();
    dragRef.current = {
      kind: 'pan',
      startX: local.x,
      startY: local.y,
      origPanX: store.camera.panX,
      origPanY: store.camera.panY
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const local = toLocalScreen(e.clientX, e.clientY);
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, local);
    }

    const store = useCircuitStore.getState();

    // Pinch zoom
    if (pointersRef.current.size === 2 && pinchDistRef.current !== null) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (dist > 0 && pinchDistRef.current > 0) {
        const rawFactor = dist / pinchDistRef.current;
        const factor = Math.max(0.8, Math.min(1.25, rawFactor));
        pinchDistRef.current = dist;
        const rect = canvasRef.current?.getBoundingClientRect();
        const vw = rect?.width || size.width;
        const vh = rect?.height || size.height;
        store.zoomAt((p1.x + p2.x) / 2, (p1.y + p2.y) / 2, factor, vw, vh);
      }
      return;
    }

    const rawWorld = screenToWorld(
      local.x,
      local.y,
      size.width,
      size.height,
      store.camera.panX,
      store.camera.panY,
      store.camera.zoom
    );
    const snapped = snapPoint(rawWorld);
    setCursorWorld(snapped);

    if (store.wireStart) {
      const dx = Math.abs(snapped.x - store.wireStart.x);
      const dy = Math.abs(snapped.y - store.wireStart.y);
      if (dx > dy + 10) store.setWirePreferHoriz(true);
      else if (dy > dx + 10) store.setWirePreferHoriz(false);
    }

    if (store.toolMode === 'edit' || store.toolMode === 'wire') {
      setHoveredPin(findNearestSnapPin(rawWorld));
    } else if (hoveredPin) {
      setHoveredPin(null);
    }

    const drag = dragRef.current;
    if (drag.kind === 'pan') {
      const dx = (local.x - drag.startX) / store.camera.zoom;
      const dy = (local.y - drag.startY) / store.camera.zoom;
      store.setCamera({ panX: drag.origPanX + dx, panY: drag.origPanY + dy });
    } else if (drag.kind === 'move') {
      const dx = snapped.x - drag.lastStep.x;
      const dy = snapped.y - drag.lastStep.y;
      if (dx !== 0 || dy !== 0) {
        store.moveSelectedComponents(dx, dy, false);
        drag.lastStep = snapped;
      }
    } else if (drag.kind === 'marquee') {
      drag.currentWorld = rawWorld;
      setMarqueeRect({
        x: Math.min(drag.startWorld.x, rawWorld.x),
        y: Math.min(drag.startWorld.y, rawWorld.y),
        w: Math.abs(rawWorld.x - drag.startWorld.x),
        h: Math.abs(rawWorld.y - drag.startWorld.y)
      });
    } else if (drag.kind === 'probe') {
      drag.cursor = rawWorld;
      setDraggingProbe({ probeId: drag.probeId, cursor: rawWorld });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchDistRef.current = null;

    const drag = dragRef.current;
    const store = useCircuitStore.getState();

    if (drag.kind === 'move') {
      if (drag.lastStep.x !== drag.startWorld.x || drag.lastStep.y !== drag.startWorld.y) {
        store.commitSnapshotForMove(drag.beforeDoc);
      }
    } else if (drag.kind === 'marquee' && marqueeRect) {
      const compIds: string[] = [];
      for (const c of store.doc.components) {
        const def = COMPONENT_DEF_MAP.get(c.defId);
        if (!def) continue;
        const b = getComponentWorldBounds(c, def);
        const overlaps =
          b.x <= marqueeRect.x + marqueeRect.w &&
          b.x + b.w >= marqueeRect.x &&
          b.y <= marqueeRect.y + marqueeRect.h &&
          b.y + b.h >= marqueeRect.y;
        if (overlaps) compIds.push(c.id);
      }
      store.selectRect(compIds, [], drag.additive);
      setMarqueeRect(null);
    } else if (drag.kind === 'probe') {
      const compTarget = hitTestComponent(drag.cursor, store.doc.components, COMPONENT_DEF_MAP);
      if (compTarget) {
        const probe = store.doc.probes.find((p) => p.id === drag.probeId);
        const suffix = probe?.kind === 'current' ? 'I' : 'V';
        store.moveProbeTarget(
          drag.probeId,
          'component',
          compTarget.id,
          `${compTarget.label || compTarget.id} (${suffix})`
        );
      } else {
        const wireTarget = hitTestWire(drag.cursor, store.doc.wires);
        if (wireTarget) {
          store.moveProbeTarget(drag.probeId, 'node', wireTarget.id, 'Node V');
        }
      }
      setDraggingProbe(null);
    } else if (drag.kind === 'poke_button') {
      store.updateComponentParam(drag.compId, 'pressed', false, false);
    }
    dragRef.current = { kind: 'none' };
  };

  return (
    <div ref={wrapRef} className="cf-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="cf-canvas"
        aria-label="Circuit schematic canvas"
        style={{ cursor: toolMode === 'poke' ? 'pointer' : toolMode === 'select' ? 'default' : 'crosshair' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      <ParameterEditor />
      <AnalogRotaryDial />
    </div>
  );
}
