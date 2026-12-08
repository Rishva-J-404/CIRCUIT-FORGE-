import { ComponentDef, ComponentInstance, GRID_SIZE, Point, Rect, WireSegment } from './types';

export function snapToGrid(value: number, gridSize = GRID_SIZE): number {
  return Math.round(value / gridSize) * gridSize;
}

export function snapPoint(p: Point, gridSize = GRID_SIZE): Point {
  return { x: snapToGrid(p.x, gridSize), y: snapToGrid(p.y, gridSize) };
}

export function pointKey(p: Point): string {
  return `${p.x},${p.y}`;
}

export function resolvePins(def: ComponentDef, params: ComponentInstance['params']) {
  return typeof def.pins === 'function' ? def.pins(params) : def.pins;
}

/** Transform a component-local pin coordinate into snapped world coordinates. */
export function localToWorld(
  inst: Pick<ComponentInstance, 'x' | 'y' | 'facing' | 'flipX'>,
  local: Point
): Point {
  const lx = inst.flipX ? -local.x : local.x;
  const ly = local.y;
  let rx = lx;
  let ry = ly;
  switch (inst.facing) {
    case 90:
      rx = -ly;
      ry = lx;
      break;
    case 180:
      rx = -lx;
      ry = -ly;
      break;
    case 270:
      rx = ly;
      ry = -lx;
      break;
    case 0:
    default:
      break;
  }
  return {
    x: snapToGrid(inst.x + rx),
    y: snapToGrid(inst.y + ry)
  };
}

export function getComponentWorldPins(
  inst: ComponentInstance,
  def: ComponentDef
): Array<{ id: string; name: string; x: number; y: number; role: string; bitWidth: number }> {
  const specs = resolvePins(def, inst.params);
  return specs.map((pin) => {
    const world = localToWorld(inst, { x: pin.x, y: pin.y });
    let width = 1;
    if (typeof pin.bitWidth === 'number') {
      width = pin.bitWidth;
    } else if (typeof pin.bitWidth === 'string' && pin.bitWidth.startsWith('param:')) {
      const key = pin.bitWidth.slice(6);
      const val = Number(inst.params[key]);
      if (Number.isFinite(val) && val >= 1) width = Math.min(64, Math.floor(val));
    }
    return { id: pin.id, name: pin.name, x: world.x, y: world.y, role: pin.role, bitWidth: width };
  });
}

export function getComponentWorldBounds(inst: ComponentInstance, def: ComponentDef): Rect {
  const isVertical = inst.facing === 90 || inst.facing === 270;
  const w = isVertical ? def.height : def.width;
  const h = isVertical ? def.width : def.height;
  return { x: inst.x - w / 2, y: inst.y - h / 2, w, h };
}

/** Generate 1 or 2 orthogonal L-routed wire segments connecting p1 -> p2. */
export function routeOrthogonal(
  p1: Point,
  p2: Point,
  preferHorizontal = true,
  idPrefix = 'w'
): WireSegment[] {
  const a = snapPoint(p1);
  const b = snapPoint(p2);
  if (a.x === b.x && a.y === b.y) return [];

  if (a.x === b.x || a.y === b.y) {
    return [{ id: `${idPrefix}_0`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }];
  }

  const corner: Point = preferHorizontal ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
  return [
    { id: `${idPrefix}_0`, x1: a.x, y1: a.y, x2: corner.x, y2: corner.y },
    { id: `${idPrefix}_1`, x1: corner.x, y1: corner.y, x2: b.x, y2: b.y }
  ];
}

function isHorizontal(w: WireSegment): boolean {
  return w.y1 === w.y2 && w.x1 !== w.x2;
}

function isVertical(w: WireSegment): boolean {
  return w.x1 === w.x2 && w.y1 !== w.y2;
}

function canonicalWire(w: WireSegment): WireSegment {
  if (w.y1 === w.y2) {
    return w.x1 <= w.x2 ? w : { ...w, x1: w.x2, y1: w.y2, x2: w.x1, y2: w.y1 };
  }
  return w.y1 <= w.y2 ? w : { ...w, x1: w.x2, y1: w.y2, x2: w.x1, y2: w.y1 };
}

export function pointOnSegment(p: Point, w: WireSegment, tolerance = 0): boolean {
  const minX = Math.min(w.x1, w.x2) - tolerance;
  const maxX = Math.max(w.x1, w.x2) + tolerance;
  const minY = Math.min(w.y1, w.y2) - tolerance;
  const maxY = Math.max(w.y1, w.y2) + tolerance;
  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return false;
  if (w.x1 === w.x2) return Math.abs(p.x - w.x1) <= tolerance;
  if (w.y1 === w.y2) return Math.abs(p.y - w.y1) <= tolerance;
  return false;
}

export function pointStrictlyInsideSegment(p: Point, w: WireSegment): boolean {
  if (w.y1 === w.y2 && p.y === w.y1) {
    const lo = Math.min(w.x1, w.x2);
    const hi = Math.max(w.x1, w.x2);
    return p.x > lo && p.x < hi;
  }
  if (w.x1 === w.x2 && p.x === w.x1) {
    const lo = Math.min(w.y1, w.y2);
    const hi = Math.max(w.y1, w.y2);
    return p.y > lo && p.y < hi;
  }
  return false;
}

/**
 * Clean-room Logisim WireRepair algorithm:
 * 1. Drop zero-length wires and normalize endpoint orientation.
 * 2. Coalesce overlapping / touching collinear segments.
 * 3. Split wires at every T-junction endpoint and component pin interior point.
 */
export function normalizeWires(
  rawWires: WireSegment[],
  pinPoints: Point[] = [],
  nextId = (idx: number) => `w_${idx}`
): WireSegment[] {
  const horiz = new Map<number, Array<{ lo: number; hi: number; id: string }>>();
  const vert = new Map<number, Array<{ lo: number; hi: number; id: string }>>();

  for (const raw of rawWires) {
    const w = canonicalWire(raw);
    if (w.x1 === w.x2 && w.y1 === w.y2) continue;
    if (isHorizontal(w)) {
      const list = horiz.get(w.y1) ?? [];
      list.push({ lo: w.x1, hi: w.x2, id: w.id });
      horiz.set(w.y1, list);
    } else if (isVertical(w)) {
      const list = vert.get(w.x1) ?? [];
      list.push({ lo: w.y1, hi: w.y2, id: w.id });
      vert.set(w.x1, list);
    }
  }

  const mergeIntervals = (intervals: Array<{ lo: number; hi: number; id: string }>) => {
    if (intervals.length === 0) return [];
    const sorted = [...intervals].sort((a, b) => a.lo - b.lo || a.hi - b.hi);
    const out: Array<{ lo: number; hi: number; id: string }> = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const cur = sorted[i];
      const prev = out[out.length - 1];
      if (cur.lo <= prev.hi) {
        prev.hi = Math.max(prev.hi, cur.hi);
      } else {
        out.push({ ...cur });
      }
    }
    return out;
  };

  const merged: WireSegment[] = [];
  for (const [y, list] of horiz) {
    for (const seg of mergeIntervals(list)) {
      merged.push({ id: seg.id, x1: seg.lo, y1: y, x2: seg.hi, y2: y });
    }
  }
  for (const [x, list] of vert) {
    for (const seg of mergeIntervals(list)) {
      merged.push({ id: seg.id, x1: x, y1: seg.lo, x2: x, y2: seg.hi });
    }
  }

  // Collect all split coordinates (wire endpoints + pin points)
  const splitPoints: Point[] = [...pinPoints];
  for (const w of merged) {
    splitPoints.push({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
  }

  const result: WireSegment[] = [];
  let seq = 1;
  for (const w of merged) {
    if (isHorizontal(w)) {
      const cuts = new Set<number>([w.x1, w.x2]);
      for (const p of splitPoints) {
        if (pointStrictlyInsideSegment(p, w)) cuts.add(p.x);
      }
      const xs = Array.from(cuts).sort((a, b) => a - b);
      for (let i = 0; i < xs.length - 1; i++) {
        result.push({
          id: i === 0 ? w.id : nextId(seq++),
          x1: xs[i],
          y1: w.y1,
          x2: xs[i + 1],
          y2: w.y1
        });
      }
    } else {
      const cuts = new Set<number>([w.y1, w.y2]);
      for (const p of splitPoints) {
        if (pointStrictlyInsideSegment(p, w)) cuts.add(p.y);
      }
      const ys = Array.from(cuts).sort((a, b) => a - b);
      for (let i = 0; i < ys.length - 1; i++) {
        result.push({
          id: i === 0 ? w.id : nextId(seq++),
          x1: w.x1,
          y1: ys[i],
          x2: w.x1,
          y2: ys[i + 1]
        });
      }
    }
  }

  return result;
}

/** Return grid coordinates where 3+ wire endpoints (or wire+pin T-junctions) meet. */
export function computeJunctionPoints(wires: WireSegment[], pinPoints: Point[] = []): Point[] {
  const degree = new Map<string, { point: Point; count: number }>();
  const bump = (p: Point, amount = 1) => {
    const key = pointKey(p);
    const entry = degree.get(key) ?? { point: p, count: 0 };
    entry.count += amount;
    degree.set(key, entry);
  };
  for (const w of wires) {
    bump({ x: w.x1, y: w.y1 }, 1);
    bump({ x: w.x2, y: w.y2 }, 1);
  }
  for (const p of pinPoints) {
    bump(p, 1);
  }
  const junctions: Point[] = [];
  for (const entry of degree.values()) {
    if (entry.count >= 3) junctions.push(entry.point);
  }
  return junctions;
}

export function hitTestComponent(
  worldPos: Point,
  components: ComponentInstance[],
  defs: ReadonlyMap<string, ComponentDef>,
  padding = 6
): ComponentInstance | null {
  for (let i = components.length - 1; i >= 0; i--) {
    const inst = components[i];
    const def = defs.get(inst.defId);
    if (!def) continue;
    const b = getComponentWorldBounds(inst, def);
    if (
      worldPos.x >= b.x - padding &&
      worldPos.x <= b.x + b.w + padding &&
      worldPos.y >= b.y - padding &&
      worldPos.y <= b.y + b.h + padding
    ) {
      return inst;
    }
  }
  return null;
}

export function hitTestWire(
  worldPos: Point,
  wires: WireSegment[],
  tolerance = 6
): WireSegment | null {
  for (let i = wires.length - 1; i >= 0; i--) {
    if (pointOnSegment(worldPos, wires[i], tolerance)) {
      return wires[i];
    }
  }
  return null;
}
