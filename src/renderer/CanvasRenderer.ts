import {
  CircuitDocument,
  ComponentDef,
  GRID_SIZE,
  MAJOR_GRID_STEP,
  Point
} from '@/core/types';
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
  iecSymbols: boolean;
  simRunning: boolean;
  animTimeSec: number;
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

  // 2. Wires
  for (const w of doc.wires) {
    const selected = overlay.selectedWireIds.has(w.id);
    ctx.strokeStyle = selected ? '#FFFF00' : '#595959';
    ctx.lineWidth = selected ? 2.4 : 1.7;
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.stroke();
  }

  // 3. Pin points & T-junction dots
  const allPinPoints: Point[] = [];
  for (const c of doc.components) {
    const def = defs.get(c.defId);
    if (!def) continue;
    for (const p of getComponentWorldPins(c, def)) {
      allPinPoints.push({ x: p.x, y: p.y });
    }
  }
  const junctions = computeJunctionPoints(doc.wires, allPinPoints);
  ctx.fillStyle = '#40EA40';
  for (const j of junctions) {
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
      params: inst.params
    });
    ctx.restore();

    // Terminal dots
    const worldPins = getComponentWorldPins(inst, def);
    for (const pin of worldPins) {
      ctx.fillStyle = selected ? '#FFFF00' : '#8080FF';
      ctx.beginPath();
      ctx.arc(pin.x, pin.y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Component annotation (EveryCircuit style unit/label)
    const note = getComponentAnnotation(inst, def);
    if (note) {
      ctx.fillStyle = selected ? '#FFFF00' : inst.defId === 'ground' ? '#8080FF' : '#9AA1AD';
      ctx.font = '11px Montserrat, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(note, inst.x, b.y - 5);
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

  ctx.restore();
}

function drawDotGrid(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
  zoom: number
): void {
  const step = zoom >= 0.65 ? GRID_SIZE : MAJOR_GRID_STEP;
  const startX = Math.floor(left / step) * step;
  const startY = Math.floor(top / step) * step;

  ctx.fillStyle = '#181A1F';
  for (let x = startX; x <= right; x += step) {
    const isMajorX = x % MAJOR_GRID_STEP === 0;
    for (let y = startY; y <= bottom; y += step) {
      const isMajor = isMajorX && y % MAJOR_GRID_STEP === 0;
      if (isMajor) {
        ctx.fillStyle = '#2A2E37';
        ctx.fillRect(x - 1.2, y - 1.2, 2.4, 2.4);
      } else {
        ctx.fillStyle = '#16181D';
        ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
      }
    }
  }
}
