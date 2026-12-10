import { CircuitDocument, ComponentDef, ComponentInstance, Point } from '@/core/types';
import { getComponentWorldPins, normalizeWires, pointKey } from '@/core/wireGeometry';

export interface CompiledNetlist {
  numNodes: number; // node 0 is Ground
  pinNodeMap: Map<string, number>; // `${compId}:${pinId}` -> nodeId
  wireNodeMap: Map<string, number>; // wireId -> nodeId
  nodeCoords: Map<number, Point[]>;
  warnings: string[];
  hasExplicitGround: boolean;
}

class UnionFind {
  private parent: number[];
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(x: number): number {
    while (this.parent[x] !== x) {
      this.parent[x] = this.parent[this.parent[x]];
      x = this.parent[x];
    }
    return x;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

/**
 * Compile schematic components + orthogonal wires + tunnels into dense integer node IDs
 * where node 0 is the Ground reference.
 */
export function compileNetlist(
  doc: CircuitDocument,
  defs: ReadonlyMap<string, ComponentDef>
): CompiledNetlist {
  const coordToIndex = new Map<string, number>();
  const indexToCoord: Point[] = [];
  const warnings: string[] = [];

  const getIndex = (p: Point): number => {
    const key = pointKey(p);
    const existing = coordToIndex.get(key);
    if (existing !== undefined) return existing;
    const idx = indexToCoord.length;
    coordToIndex.set(key, idx);
    indexToCoord.push(p);
    return idx;
  };

  for (const w of doc.wires) {
    getIndex({ x: w.x1, y: w.y1 });
    getIndex({ x: w.x2, y: w.y2 });
  }

  const resolvedPins: Array<{ comp: ComponentInstance; def: ComponentDef; pinId: string; x: number; y: number }> = [];
  for (const comp of doc.components) {
    const def = defs.get(comp.defId);
    if (!def) continue;
    for (const pin of getComponentWorldPins(comp, def)) {
      getIndex({ x: pin.x, y: pin.y });
      resolvedPins.push({ comp, def, pinId: pin.id, x: pin.x, y: pin.y });
    }
  }

  const repairedWires = normalizeWires(
    doc.wires,
    resolvedPins.map((rp) => ({ x: rp.x, y: rp.y })),
    (i) => `_nc_${i}`
  );

  for (const w of repairedWires) {
    getIndex({ x: w.x1, y: w.y1 });
    getIndex({ x: w.x2, y: w.y2 });
  }

  const uf = new UnionFind(indexToCoord.length);

  for (const w of repairedWires) {
    uf.union(getIndex({ x: w.x1, y: w.y1 }), getIndex({ x: w.x2, y: w.y2 }));
  }

  // Merge Tunnel labels across matching trimmed names
  const tunnelGroups = new Map<string, number>();
  for (const rp of resolvedPins) {
    if (rp.comp.defId === 'tunnel') {
      const lbl = rp.comp.label.trim();
      if (lbl.length > 0) {
        const idx = getIndex({ x: rp.x, y: rp.y });
        const first = tunnelGroups.get(lbl);
        if (first === undefined) {
          tunnelGroups.set(lbl, idx);
        } else {
          uf.union(first, idx);
        }
      }
    }
  }

  // Determine ground roots
  const groundRoots = new Set<number>();
  for (const rp of resolvedPins) {
    if (rp.comp.defId === 'ground' || rp.comp.defId === 'digital_ground') {
      groundRoots.add(uf.find(getIndex({ x: rp.x, y: rp.y })));
    }
  }

  let hasExplicitGround = groundRoots.size > 0;
  const hasAnalogComp = doc.components.some((c) => {
    const d = defs.get(c.defId);
    return d?.domain === 'analog' || c.defId === 'dc_source' || c.defId === 'current_source';
  });
  if (!hasExplicitGround) {
    const firstNeg = resolvedPins.find(
      (rp) => (rp.comp.defId === 'dc_source' || rp.comp.defId === 'current_source') && rp.pinId === 'neg'
    );
    if (firstNeg) {
      groundRoots.add(uf.find(getIndex({ x: firstNeg.x, y: firstNeg.y })));
      if (hasAnalogComp) warnings.push('No Ground placed — using virtual source reference');
    } else if (indexToCoord.length > 0) {
      groundRoots.add(uf.find(0));
      if (hasAnalogComp) warnings.push('No Ground placed — using virtual node 0');
    }
  }

  const rootToNode = new Map<number, number>();
  let nextNodeId = 1; // 0 reserved for ground
  const getNodeId = (coordIdx: number): number => {
    const root = uf.find(coordIdx);
    if (groundRoots.has(root)) return 0;
    const existing = rootToNode.get(root);
    if (existing !== undefined) return existing;
    const id = nextNodeId++;
    rootToNode.set(root, id);
    return id;
  };

  const pinNodeMap = new Map<string, number>();
  for (const rp of resolvedPins) {
    const nid = getNodeId(getIndex({ x: rp.x, y: rp.y }));
    pinNodeMap.set(`${rp.comp.id}:${rp.pinId}`, nid);
  }

  const wireNodeMap = new Map<string, number>();
  for (const w of doc.wires) {
    wireNodeMap.set(w.id, getNodeId(getIndex({ x: w.x1, y: w.y1 })));
  }

  const nodeCoords = new Map<number, Point[]>();
  for (let i = 0; i < indexToCoord.length; i++) {
    const nid = getNodeId(i);
    const arr = nodeCoords.get(nid) ?? [];
    arr.push(indexToCoord[i]);
    nodeCoords.set(nid, arr);
  }

  return {
    numNodes: nextNodeId,
    pinNodeMap,
    wireNodeMap,
    nodeCoords,
    warnings,
    hasExplicitGround
  };
}
