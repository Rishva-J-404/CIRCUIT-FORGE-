import { ComponentInstance, Point, WireSegment } from '@/core/types';
import { getComponentWorldPins, pointKey } from '@/core/wireGeometry';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';

/**
 * Solve KCL current flow along every individual WireSegment from known component pin currents.
 * Uses leaf-peeling on wire trees (O(E) linear time) with simple loop fallback.
 * Returns signed current (positive = from (x1,y1) toward (x2,y2)) keyed by wire.id.
 */
export function computeWireSegmentCurrents(
  wires: WireSegment[],
  components: ComponentInstance[],
  branchCurrents: Map<string, number>,
  nodeVoltages: Float64Array,
  pinNodeMap: Map<string, number>
): Map<string, number> {
  const result = new Map<string, number>();
  if (wires.length === 0) return result;

  // 1. Accumulate net current injected INTO wire network at each grid coordinate
  const coordInject = new Map<string, number>();
  const addInject = (pt: Point, amps: number) => {
    const k = pointKey(pt);
    coordInject.set(k, (coordInject.get(k) ?? 0) + amps);
  };

  for (const c of components) {
    const def = COMPONENT_DEF_MAP.get(c.defId);
    if (!def) continue;
    const pins = getComponentWorldPins(c, def);
    const cur = branchCurrents.get(c.id) ?? 0;

    if (pins.length === 2) {
      // branchCurrents[c.id] flows from pin[0] -> pin[1] inside component:
      // so pin[0] draws `cur` out of wire (-cur injected into wire), pin[1] injects `+cur` into wire.
      addInject(pins[0], -cur);
      addInject(pins[1], cur);
    } else if (c.defId === 'ground' && pins.length >= 1) {
      // Ground sinks whatever residual current enters it; skip adding fixed injection
    } else if (pins.length === 3 && (c.defId === 'potentiometer' || c.defId === 'switch_spdt')) {
      if (c.defId === 'potentiometer') {
        const va = nodeVoltages[pinNodeMap.get(`${c.id}:a`) ?? 0] ?? 0;
        const vb = nodeVoltages[pinNodeMap.get(`${c.id}:b`) ?? 0] ?? 0;
        const vw = nodeVoltages[pinNodeMap.get(`${c.id}:w`) ?? 0] ?? 0;
        const rTot = Math.max(1e-3, Number(c.params.resistance ?? 10000));
        const frac = Math.min(0.99, Math.max(0.01, Number(c.params.wiper ?? 50) / 100));
        const ia = (va - vw) / (rTot * frac);
        const ib = (vb - vw) / (rTot * (1 - frac));
        addInject(pins[0], -ia);
        addInject(pins[1], -ib);
        addInject(pins[2], ia + ib);
      }
    }
  }

  // 2. Build adjacency graph over wire segments
  const adj = new Map<string, Array<{ wire: WireSegment; otherKey: string; dir: 1 | -1 }>>();
  for (const w of wires) {
    const k1 = pointKey({ x: w.x1, y: w.y1 });
    const k2 = pointKey({ x: w.x2, y: w.y2 });
    const l1 = adj.get(k1) ?? [];
    l1.push({ wire: w, otherKey: k2, dir: 1 });
    adj.set(k1, l1);

    const l2 = adj.get(k2) ?? [];
    l2.push({ wire: w, otherKey: k1, dir: -1 });
    adj.set(k2, l2);
  }

  // Ground coordinates act as slack sinks so tree peeling leaves them for last
  const groundKeys = new Set<string>();
  for (const c of components) {
    if (c.defId === 'ground') {
      const def = COMPONENT_DEF_MAP.get(c.defId);
      if (def) {
        for (const p of getComponentWorldPins(c, def)) {
          groundKeys.add(pointKey(p));
        }
      }
    }
  }

  const remainingDeg = new Map<string, number>();
  for (const [k, edges] of adj) {
    remainingDeg.set(k, edges.length);
  }

  const queue: string[] = [];
  for (const [k, deg] of remainingDeg) {
    if (deg === 1 && !groundKeys.has(k)) {
      queue.push(k);
    }
  }

  const residual = new Map(coordInject);
  const resolved = new Set<string>();

  while (queue.length > 0) {
    const k = queue.shift()!;
    const edges = adj.get(k) ?? [];
    const activeEdge = edges.find((e) => !resolved.has(e.wire.id));
    if (!activeEdge) continue;

    const inj = residual.get(k) ?? 0;
    // Current flowing from k -> otherKey equals inj; convert to canonical x1,y1 -> x2,y2 sign
    result.set(activeEdge.wire.id, inj * activeEdge.dir);
    resolved.add(activeEdge.wire.id);

    residual.set(activeEdge.otherKey, (residual.get(activeEdge.otherKey) ?? 0) + inj);
    const nextDeg = (remainingDeg.get(activeEdge.otherKey) ?? 1) - 1;
    remainingDeg.set(activeEdge.otherKey, nextDeg);
    if (nextDeg === 1 && !groundKeys.has(activeEdge.otherKey)) {
      queue.push(activeEdge.otherKey);
    }
  }

  // Fallback for any non-tree remaining segments (e.g. ground leaves or wire loops)
  for (const w of wires) {
    if (resolved.has(w.id)) continue;
    const k1 = pointKey({ x: w.x1, y: w.y1 });
    const k2 = pointKey({ x: w.x2, y: w.y2 });
    const i1 = residual.get(k1) ?? 0;
    const i2 = residual.get(k2) ?? 0;
    if (groundKeys.has(k2) && !groundKeys.has(k1)) {
      result.set(w.id, i1);
    } else if (groundKeys.has(k1) && !groundKeys.has(k2)) {
      result.set(w.id, -i2);
    } else {
      result.set(w.id, Math.abs(i1) >= Math.abs(i2) ? i1 : -i2);
    }
  }

  return result;
}
