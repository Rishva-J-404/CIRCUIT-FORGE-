import {
  CircuitDocument,
  ComponentDef,
  GRID_SIZE,
  MAJOR_GRID_STEP,
  Point,
  ProbeChannel,
  WireSegment
} from '@/core/types';
import { formatSI } from '@/core/units';
import { SimFrameSnapshot } from '@/engine/worker/SimEngine';
import {
  computeJunctionPoints,
  getComponentWorldBounds,
  getComponentWorldPins,
  routeOrthogonal
} from '@/core/wireGeometry';
import { drawComponentSymbol, getComponentAnnotation } from './symbols';

export interface RenderOverlayState {
  selectedComponentIds: ReadonlySet<string>;
  selectedWireIds: ReadonlySet<string>;
  hoveredPin: Point | null;
  wireStart: Point | null;
  wireCursor: Point | null;
  wirePreferHoriz: boolean;
  placingDef: ComponentDef | null;
  placingPos: Point | null;
  marqueeRect: { x: number; y: number; w: number; h: number } | null;
  draggingProbe?: { probeId: string; cursor: Point } | null;
  iecSymbols: boolean;
  conventionalCurrent: boolean;
  simRunning: boolean;
  simFrame: SimFrameSnapshot | null;
  animPhase: number;
}

function voltageToColor(v: number): string {
  if (v > 0.15) return '#40EA40';
  if (v < -0.15) return '#8080FF';
  return '#595959';
}

interface TopologyRenderCache {
  components: CircuitDocument['components'];
  wires: CircuitDocument['wires'];
  junctions: Point[];
  wireById: Map<string, WireSegment>;
}

let cachedTopology: TopologyRenderCache | null = null;

function getCachedTopology(
  doc: CircuitDocument,
  defs: ReadonlyMap<string, ComponentDef>
): TopologyRenderCache {
  if (
    cachedTopology &&
    cachedTopology.components === doc.components &&
    cachedTopology.wires === doc.wires
  ) {
    return cachedTopology;
  }
  const allPinPoints: Point[] = [];
  for (const c of doc.components) {
    const def = defs.get(c.defId);
    if (!def) continue;
    for (const p of getComponentWorldPins(c, def)) {
      allPinPoints.push({ x: p.x, y: p.y });
    }
  }
  const wireById = new Map<string, WireSegment>();
  for (const w of doc.wires) {
    wireById.set(w.id, w);
  }
  cachedTopology = {
    components: doc.components,
    wires: doc.wires,
    junctions: computeJunctionPoints(doc.wires, allPinPoints),
    wireById
  };
  return cachedTopology;
}

export function screenToWorld(
  sx: number,
  sy: number,
  width: number,
  height: number,
  panX: number,
  panY: number,
  zoom: number
): Point {
  return {
    x: (sx - width / 2) / zoom - panX,
    y: (sy - height / 2) / zoom - panY
  };
}

export function renderCircuitCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  doc: CircuitDocument,
  defs: ReadonlyMap<string, ComponentDef>,
  panX: number,
  panY: number,
  zoom: number,
  overlay: RenderOverlayState
): void {
  // 1. Pure black canvas background (#000000)
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(panX, panY);

  // Compute visible world bounds for viewport culling
  const viewLeft = -width / (2 * zoom) - panX;
  const viewRight = width / (2 * zoom) - panX;
  const viewTop = -height / (2 * zoom) - panY;
  const viewBottom = height / (2 * zoom) - panY;

  drawDotGrid(ctx, viewLeft, viewTop, viewRight, viewBottom, zoom);

  const topo = getCachedTopology(doc, defs);
  const probesByComp = new Map<string, ProbeChannel[]>();
  for (const p of doc.probes) {
    if (p.targetType === 'component') {
      const list = probesByComp.get(p.targetId);
      if (list) list.push(p);
      else probesByComp.set(p.targetId, [p]);
    }
  }

  // 2. Wires with viewport culling, voltage / 4-state digital color-coding and animated current dots
  for (const w of doc.wires) {
    const minX = w.x1 < w.x2 ? w.x1 : w.x2;
    const maxX = w.x1 > w.x2 ? w.x1 : w.x2;
    const minY = w.y1 < w.y2 ? w.y1 : w.y2;
    const maxY = w.y1 > w.y2 ? w.y1 : w.y2;
    if (
      maxX < viewLeft - 24 ||
      minX > viewRight + 24 ||
      maxY < viewTop - 24 ||
      minY > viewBottom + 24
    ) {
      continue;
    }

    const selected = overlay.selectedWireIds.has(w.id);
    const dig = overlay.simFrame?.wireLogic?.[w.id];
    const nodeId = overlay.simFrame?.wireNodeMap[w.id];
    const nodeV = nodeId !== undefined ? overlay.simFrame?.nodeVoltages[nodeId] ?? 0 : 0;

    let wireColor = selected ? '#FFFF00' : '#595959';
    let isBus = false;
    let isHiZ = false;
    if (!selected && overlay.simFrame) {
      if (dig && Math.abs(nodeV) < 1e-6 && Math.abs(overlay.simFrame.wireCurrents[w.id] ?? 0) < 1e-7) {
        isBus = dig.width > 1;
        isHiZ = dig.state === 'Z';
        wireColor =
          dig.state === 'E'
            ? '#FF4D4F'
            : dig.state === '1'
              ? '#40EA40'
              : dig.state === 'Z'
                ? '#4BA3FF'
                : dig.state === 'BUS'
                  ? '#3FD98D'
                  : '#595959';
      } else {
        wireColor = voltageToColor(nodeV);
      }
    }

    ctx.strokeStyle = wireColor;
    ctx.lineWidth = selected ? 2.6 : isBus ? 2.8 : 1.7;
    if (isHiZ) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
    if (isHiZ) ctx.setLineDash([]);

    if (dig && isBus && !selected) {
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      if (len >= 28) {
        const mx = (w.x1 + w.x2) / 2;
        const my = (w.y1 + w.y2) / 2;
        ctx.fillStyle = '#0D1117';
        ctx.fillRect(mx - 12, my - 6, 24, 12);
        ctx.fillStyle = '#9FE8B8';
        ctx.font = '9px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dig.label.slice(0, 4), mx, my);
      }
    }

    // Animated current dots along conducting wires
    const rawI = overlay.simFrame?.wireCurrents[w.id] ?? 0;
    if (Math.abs(rawI) > 1e-6) {
      const signedI = overlay.conventionalCurrent ? rawI : -rawI;
      const dx = w.x2 - w.x1;
      const dy = w.y2 - w.y1;
      const len = Math.hypot(dx, dy);
      if (len >= 6) {
        const ux = dx / len;
        const uy = dy / len;
        const spacing = 16;
        const dir = signedI >= 0 ? 1 : -1;
        // Scale dot phase by log magnitude for crisp readability from uA to A
        const speedMag = Math.min(4.5, 0.35 + Math.log10(1 + Math.abs(signedI) * 5000));
        const shift = (((dir * overlay.animPhase * speedMag * 28) % spacing) + spacing) % spacing;
        ctx.fillStyle = '#40EA40';
        for (let d = shift; d < len; d += spacing) {
          ctx.beginPath();
          ctx.arc(w.x1 + ux * d, w.y1 + uy * d, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // 3. Cached T-junction dots (viewport culled)
  ctx.fillStyle = '#40EA40';
  for (const j of topo.junctions) {
    if (j.x < viewLeft - 10 || j.x > viewRight + 10 || j.y < viewTop - 10 || j.y > viewBottom + 10) {
      continue;
    }
    ctx.beginPath();
    ctx.arc(j.x, j.y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Components (viewport culled)
  for (const inst of doc.components) {
    const def = defs.get(inst.defId);
    if (!def) continue;
    const b = getComponentWorldBounds(inst, def);
    if (
      b.x + b.w < viewLeft - 40 ||
      b.x > viewRight + 40 ||
      b.y + b.h < viewTop - 40 ||
      b.y > viewBottom + 40
    ) {
      continue;
    }

    const selected = overlay.selectedComponentIds.has(inst.id);
    ctx.save();
    ctx.translate(inst.x, inst.y);
    ctx.rotate((inst.facing * Math.PI) / 180);
    if (inst.flipX) ctx.scale(-1, 1);

    drawComponentSymbol(ctx, def.symbol, def, {
      color: '#D5D9E0',
      selected,
      iecSymbols: overlay.iecSymbols,
      params: inst.params,
      glowIntensity: overlay.simFrame?.glowIntensity[inst.id],
      displayState: overlay.simFrame?.digitalDisplays?.[inst.id]
    });
    ctx.restore();

    // Terminal dots colored by live analog voltage OR digital 4-state logic level
    const worldPins = getComponentWorldPins(inst, def);
    for (const pin of worldPins) {
      const key = `${inst.id}:${pin.id}`;
      const pState = overlay.simFrame?.pinLogic?.[key];
      const nId = overlay.simFrame?.pinNodeMap[key];
      const v = nId !== undefined ? overlay.simFrame?.nodeVoltages[nId] ?? 0 : 0;
      let pinColor = '#8080FF';
      if (selected) {
        pinColor = '#FFFF00';
      } else if (overlay.simFrame) {
        if (Math.abs(v) > 0.15) {
          pinColor = voltageToColor(v);
        } else if (pState) {
          pinColor =
            pState === 'E'
              ? '#FF4D4F'
              : pState === '1'
                ? '#40EA40'
                : pState === 'Z'
                  ? '#4BA3FF'
                  : pState === 'BUS'
                    ? '#3FD98D'
                    : '#595959';
        } else {
          pinColor = voltageToColor(v);
        }
      }
      ctx.fillStyle = pinColor;
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Component annotation (EveryCircuit style unit/label)
    let note = getComponentAnnotation(inst, def);
    if (overlay.simFrame) {
      if (inst.defId === 'voltmeter' && worldPins.length >= 2) {
        const np = overlay.simFrame.pinNodeMap[`${inst.id}:${worldPins[0].id}`] ?? 0;
        const nn = overlay.simFrame.pinNodeMap[`${inst.id}:${worldPins[1].id}`] ?? 0;
        const dv = (overlay.simFrame.nodeVoltages[np] ?? 0) - (overlay.simFrame.nodeVoltages[nn] ?? 0);
        note = formatSI(dv, 'V');
      } else if (inst.defId === 'amperemeter') {
        const cur = overlay.simFrame.branchCurrents[inst.id] ?? 0;
        note = formatSI(cur, 'A');
      }
    }
    if (note) {
      ctx.fillStyle = selected ? '#FFFF00' : inst.defId === 'ground' ? '#8080FF' : '#9AA1AD';
      ctx.font = '11px Montserrat, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(note, inst.x, b.y - 5);
    }

    // Floating probe badge indicators above probed components
    const compProbes = probesByComp.get(inst.id);
    if (compProbes) {
      compProbes.forEach((p, idx) => {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(b.x + 6 + idx * 10, b.y - 8, 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    if (selected) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 0, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
      ctx.restore();
    }
  }

  // 5. Logisim-style green 10x10 snap circle on hovered pin / wire endpoint
  if (overlay.hoveredPin) {
    ctx.save();
    ctx.strokeStyle = '#40EA40';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(overlay.hoveredPin.x, overlay.hoveredPin.y, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Orthogonal wire routing preview
  if (overlay.wireStart && overlay.wireCursor) {
    const preview = routeOrthogonal(
      overlay.wireStart,
      overlay.wireCursor,
      overlay.wirePreferHoriz,
      'prev'
    );
    ctx.save();
    ctx.strokeStyle = '#40EA40';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    for (const s of preview) {
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Ghost placement preview
  if (overlay.placingDef && overlay.placingPos) {
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.translate(overlay.placingPos.x, overlay.placingPos.y);
    drawComponentSymbol(ctx, overlay.placingDef.symbol, overlay.placingDef, {
      color: '#FFFF00',
      selected: true,
      iecSymbols: overlay.iecSymbols,
      isPreview: true
    });
    ctx.restore();
  }

  // 8. Marquee selection box
  if (overlay.marqueeRect) {
    const r = overlay.marqueeRect;
    ctx.save();
    ctx.fillStyle = 'rgba(128, 128, 255, 0.14)';
    ctx.strokeStyle = '#8080FF';
    ctx.lineWidth = 1;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  }

  // 9. Wire probe badges + active probe drag tether
  for (const p of doc.probes) {
    if (p.targetType !== 'node') continue;
    const w = topo.wireById.get(p.targetId);
    if (!w) continue;
    const mx = (w.x1 + w.x2) / 2;
    const my = (w.y1 + w.y2) / 2;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(mx, my - 8, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (overlay.draggingProbe) {
    const p = doc.probes.find((pr) => pr.id === overlay.draggingProbe!.probeId);
    ctx.save();
    ctx.strokeStyle = p?.color ?? '#8080FF';
    ctx.fillStyle = p?.color ?? '#8080FF';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    const anchor = getProbeAnchorWorld(p?.targetType, p?.targetId, doc, defs);
    if (anchor) {
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(overlay.draggingProbe.cursor.x, overlay.draggingProbe.cursor.y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(overlay.draggingProbe.cursor.x, overlay.draggingProbe.cursor.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export function getProbeAnchorWorld(
  targetType: 'node' | 'component' | undefined,
  targetId: string | undefined,
  doc: CircuitDocument,
  defs: ReadonlyMap<string, ComponentDef>
): Point | null {
  if (!targetType || !targetId) return null;
  if (targetType === 'component') {
    const inst = doc.components.find((c) => c.id === targetId);
    const def = inst ? defs.get(inst.defId) : undefined;
    if (!inst || !def) return null;
    const b = getComponentWorldBounds(inst, def);
    return { x: b.x + 8, y: b.y - 8 };
  }
  const w = doc.wires.find((wire) => wire.id === targetId);
  if (!w) return null;
  return { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 - 8 };
}

function drawDotGrid(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
  zoom: number
): void {
  if (zoom >= 0.65) {
    const startX = Math.floor(left / GRID_SIZE) * GRID_SIZE;
    const startY = Math.floor(top / GRID_SIZE) * GRID_SIZE;
    ctx.fillStyle = '#16181D';
    for (let x = startX; x <= right; x += GRID_SIZE) {
      for (let y = startY; y <= bottom; y += GRID_SIZE) {
        ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
      }
    }
  }

  const majorStartX = Math.floor(left / MAJOR_GRID_STEP) * MAJOR_GRID_STEP;
  const majorStartY = Math.floor(top / MAJOR_GRID_STEP) * MAJOR_GRID_STEP;
  ctx.fillStyle = '#2A2E37';
  for (let x = majorStartX; x <= right; x += MAJOR_GRID_STEP) {
    for (let y = majorStartY; y <= bottom; y += MAJOR_GRID_STEP) {
      ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
    }
  }
}
