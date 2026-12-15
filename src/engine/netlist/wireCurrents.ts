import { ComponentInstance, Point, WireSegment } from '@/core/types';
import { getComponentWorldPins, pointKey } from '@/core/wireGeometry';
import { solveLinearSystem } from '@/engine/analog/linearSolve';
import { COMPONENT_DEF_MAP } from '@/registry/componentCatalog';

/**
 * Solve KCL current flow along every individual WireSegment from exact pin injections
 * (+ = current entering the wire network from a component pin).
 * Uses O(E) leaf-peeling on tree segments and an exact local Kirchhoff Wire-Conductance Laplacian
 * on any remaining cyclic/parallel-branch clusters (so multi-LED parallel joints always conserve KCL).
 */
export function computeWireSegmentCurrents(
  wires: WireSegment[],
  components: ComponentInstance[],
  pinCurrents: Map<string, number>,
  dacPinCurrents?: Map<string, number>
): Map<string, number> {
  const result = new Map<string, number>();
  if (wires.length === 0) return result;

  // 1. Accumulate net current injected INTO wire network at each grid coordinate
  const coordInject = new Map<string, number>();
  const addInject = (pt: Point, amps: number) => {
    if (Math.abs(amps) < 1e-12) return;
    const k = pointKey(pt);
    coordInject.set(k, (coordInject.get(k) ?? 0) + amps);
  };

  for (const c of components) {
    const def = COMPONENT_DEF_MAP.get(c.defId);
    if (!def) continue;
    const pins = getComponentWorldPins(c, def);
    for (const p of pins) {
      const iAnalog = pinCurrents.get(`${c.id}:${p.id}`);
      if (iAnalog !== undefined) addInject(p, iAnalog);
      if (dacPinCurrents) {
        const iDac = dacPinCurrents.get(`${c.id}:${p.id}`);
        if (iDac !== undefined) addInject(p, iDac);
      }
    }
  }

  // 2. Build adjacency graph over wire segments
  const adj = new Map<string, Array<{ wire: WireSegment; otherKey: string; dir: 1 | -1 }>>();
  for (const w of wires) {
    const k1 = pointKey({ x: w.x1, y: w.y1 });
    const k2 = pointKey({ x: w.x2, y: w.y2 });
    if (k1 === k2) {
      result.set(w.id, 0);
      continue;
    }
    const l1 = adj.get(k1) ?? [];
    l1.push({ wire: w, otherKey: k2, dir: 1 });
    adj.set(k1, l1);

    const l2 = adj.get(k2) ?? [];
    l2.push({ wire: w, otherKey: k1, dir: -1 });
    adj.set(k2, l2);
  }

  // Ground coordinates serve as KCL slack reference for any residual imbalance
  const groundKeys = new Set<string>();
  for (const c of components) {
    if (c.defId === 'ground' || c.defId === 'digital_ground') {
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

  // Peel tree branches cleanly in O(E)
  while (queue.length > 0) {
    const k = queue.shift()!;
    const edges = adj.get(k) ?? [];
    const activeEdge = edges.find((e) => !resolved.has(e.wire.id));
    if (!activeEdge) continue;

    const inj = residual.get(k) ?? 0;
    result.set(activeEdge.wire.id, inj * activeEdge.dir);
    resolved.add(activeEdge.wire.id);
    residual.set(k, 0);

    residual.set(activeEdge.otherKey, (residual.get(activeEdge.otherKey) ?? 0) + inj);
    const nextDeg = (remainingDeg.get(activeEdge.otherKey) ?? 1) - 1;
    remainingDeg.set(activeEdge.otherKey, nextDeg);
    if (nextDeg === 1 && !groundKeys.has(activeEdge.otherKey)) {
      queue.push(activeEdge.otherKey);
    }
  }

  // 3. Solve remaining non-tree clusters (ground trees & parallel LED/joint loops) via Kirchhoff Laplacian L*phi = I
  const remainingWires = wires.filter((w) => !resolved.has(w.id));
  if (remainingWires.length === 0) return result;

  const remAdj = new Map<string, Array<{ wire: WireSegment; otherKey: string }>>();
  for (const w of remainingWires) {
    const k1 = pointKey({ x: w.x1, y: w.y1 });
    const k2 = pointKey({ x: w.x2, y: w.y2 });
    const l1 = remAdj.get(k1) ?? [];
    l1.push({ wire: w, otherKey: k2 });
    remAdj.set(k1, l1);
    const l2 = remAdj.get(k2) ?? [];
    l2.push({ wire: w, otherKey: k1 });
    remAdj.set(k2, l2);
  }

  const visitedVerts = new Set<string>();
  for (const startKey of remAdj.keys()) {
    if (visitedVerts.has(startKey)) continue;
    const clusterVerts: string[] = [];
    const clusterEdges: WireSegment[] = [];
    const seenEdgeIds = new Set<string>();
    const bfs = [startKey];
    visitedVerts.add(startKey);

    while (bfs.length > 0) {
      const u = bfs.shift()!;
      clusterVerts.push(u);
      for (const e of remAdj.get(u) ?? []) {
        if (!seenEdgeIds.has(e.wire.id)) {
          seenEdgeIds.add(e.wire.id);
          clusterEdges.push(e.wire);
        }
        if (!visitedVerts.has(e.otherKey)) {
          visitedVerts.add(e.otherKey);
          bfs.push(e.otherKey);
        }
      }
    }

    if (clusterVerts.length < 2) continue;

    // Pick a Ground vertex as reference potential phi=0 if present, otherwise clusterVerts[0]
    const refKey = clusterVerts.find((v) => groundKeys.has(v)) ?? clusterVerts[0];
    const unknowns = clusterVerts.filter((v) => v !== refKey);
    const idxMap = new Map<string, number>();
    unknowns.forEach((v, idx) => idxMap.set(v, idx));

    const N = unknowns.length;
    if (N === 0) continue;

    const A = new Float64Array(N * N);
    const b = new Float64Array(N);
    const phi = new Float64Array(N);

    for (const v of unknowns) {
      b[idxMap.get(v)!] = residual.get(v) ?? 0;
    }

    for (const w of clusterEdges) {
      const k1 = pointKey({ x: w.x1, y: w.y1 });
      const k2 = pointKey({ x: w.x2, y: w.y2 });
      const i1 = idxMap.get(k1);
      const i2 = idxMap.get(k2);
      if (i1 !== undefined) A[i1 * N + i1] += 1;
      if (i2 !== undefined) A[i2 * N + i2] += 1;
      if (i1 !== undefined && i2 !== undefined) {
        A[i1 * N + i2] -= 1;
        A[i2 * N + i1] -= 1;
      }
    }

    // Solve Laplacian potential differences so every edge flow I = phi(k1) - phi(k2) obeys exact KCL at joints
    if (solveLinearSystem(N, A, b, phi)) {
      const getPhi = (k: string) => {
        const idx = idxMap.get(k);
        return idx === undefined ? 0 : phi[idx];
      };
      for (const w of clusterEdges) {
        const k1 = pointKey({ x: w.x1, y: w.y1 });
        const k2 = pointKey({ x: w.x2, y: w.y2 });
        result.set(w.id, getPhi(k1) - getPhi(k2));
      }
    }
  }

  return result;
}
