import { describe, expect, it } from 'vitest';
import {
  computeJunctionPoints,
  localToWorld,
  normalizeWires,
  routeOrthogonal,
  snapToGrid
} from '@/core/wireGeometry';

describe('wireGeometry & Logisim WireRepair', () => {
  it('snaps coordinates to 10 px grid', () => {
    expect(snapToGrid(14)).toBe(10);
    expect(snapToGrid(16)).toBe(20);
    expect(snapToGrid(-24)).toBe(-20);
  });

  it('transforms local pin coords under facing and flipX', () => {
    expect(localToWorld({ x: 100, y: 100, facing: 0, flipX: false }, { x: 20, y: 0 })).toEqual({
      x: 120,
      y: 100
    });
    expect(localToWorld({ x: 100, y: 100, facing: 90, flipX: false }, { x: 20, y: 0 })).toEqual({
      x: 100,
      y: 120
    });
    expect(localToWorld({ x: 100, y: 100, facing: 0, flipX: true }, { x: 20, y: 0 })).toEqual({
      x: 80,
      y: 100
    });
  });

  it('routes orthogonal L-segments cleanly', () => {
    expect(routeOrthogonal({ x: 0, y: 0 }, { x: 40, y: 0 })).toHaveLength(1);
    const l = routeOrthogonal({ x: 0, y: 0 }, { x: 40, y: 30 }, true);
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ x1: 0, y1: 0, x2: 40, y2: 0 });
    expect(l[1]).toMatchObject({ x1: 40, y1: 0, x2: 40, y2: 30 });
  });

  it('merges collinear overlaps and splits at T-junctions and pin points', () => {
    const mergedAndSplit = normalizeWires(
      [
        { id: 'a', x1: 0, y1: 0, x2: 40, y2: 0 },
        { id: 'b', x1: 20, y1: 0, x2: 80, y2: 0 },
        { id: 't', x1: 50, y1: 0, x2: 50, y2: 40 }
      ],
      [{ x: 20, y: 0 }]
    );

    // Expect horizontal segments [0..20], [20..50], [50..80] plus vertical [50,0..40]
    expect(mergedAndSplit).toHaveLength(4);
    expect(mergedAndSplit.map((w) => [w.x1, w.y1, w.x2, w.y2])).toEqual([
      [0, 0, 20, 0],
      [20, 0, 50, 0],
      [50, 0, 80, 0],
      [50, 0, 50, 40]
    ]);

    const junctions = computeJunctionPoints(mergedAndSplit);
    expect(junctions).toEqual([{ x: 50, y: 0 }]);
  });
});
