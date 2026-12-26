import { describe, expect, it } from 'vitest';
import { bounds, rect } from '../src/geometry';
import { align, boxAround, canJoin, copies, join, middle, mirror, spin, spread, within } from '../src/group';
import { itemRings, makeItem } from '../src/model';

const at = (x: number, y: number, w = 10, h = 10, kind: 'paper' | 'glue' = 'paper', color?: string) => makeItem('Box', kind, rect(x, y, w, h), color);
const box = (i: ReturnType<typeof at>) => { const b = bounds(itemRings(i)); return [b.x, b.y, b.w, b.h].map(v => +v.toFixed(3)); };

describe('several shapes at once', () => {
  it('turns and sizes around the shared middle', () => {
    const items = [at(0, 0), at(30, 0)], from = structuredClone(items), c = middle(boxAround(items));
    spin(items, from, c, 90);
    expect(items.map(box)).toEqual([[15, -15, 10, 10], [15, 15, 10, 10]]);
    spin(items, from, c, 0, 2);
    expect(boxAround(items)).toMatchObject({ w: 80, h: 20 });
    expect(middle(boxAround(items)).x).toBeCloseTo(c.x);
  });
  it('mirrors twice back to the start, also when turned', () => {
    const items = [at(0, 0, 20, 5), at(40, 10)]; items[0].rot = 30;
    const before = items.map(box);
    mirror(items); expect(items.map(box)).not.toEqual(before);
    mirror(items); expect(items.map(box)).toEqual(before);
  });
  it('lines up every side', () => {
    const make = () => [at(0, 0), at(30, 20, 20, 30)];
    const run = (s: Parameters<typeof align>[1]) => { const i = make(); align(i, s); return i.map(box); };
    expect(run('left')[1][0]).toBe(0); expect(run('right')[0][0]).toBe(40); expect(run('center')[0][0]).toBe(20);
    expect(run('top')[1][1]).toBe(0); expect(run('bottom')[0][1]).toBe(40); expect(run('middle')[0][1]).toBe(20);
  });
  it('makes equal gaps and keeps the outer two', () => {
    const items = [at(80, 0, 20), at(0, 0), at(12, 0, 30)];
    spread(items, 'x');
    expect(items.map(i => box(i)[0])).toEqual([80, 0, 30]);
  });
  it('joins only shapes that do the same thing', () => {
    expect(canJoin([at(0, 0), at(5, 0, 10, 10, 'glue')])).toBe(false);
    expect(canJoin([at(0, 0, 9, 9, 'glue', '#ff0000'), at(5, 0, 9, 9, 'glue', '#00ff00')])).toBe(false);
    const pair = [at(0, 0), at(5, 0)];
    expect(canJoin(pair)).toBe(true); expect(box(join(pair))).toEqual([0, 0, 15, 10]);
  });
  it('copies get their own ids and leave the originals alone', () => {
    const a = [at(0, 0)], b = copies(a, 6);
    expect(b[0].id).not.toBe(a[0].id); expect(box(b[0])[0]).toBe(6); b[0].rings[0][0][0] = 99; expect(a[0].rings[0][0][0]).not.toBe(99);
  });
  it('picks what lies fully inside a box, dragged from any corner', () => {
    const items = [at(0, 0), at(30, 30)];
    expect(within(items, { x: 15, y: 15 }, { x: -1, y: -1 })).toEqual([items[0]]);
    expect(within(items, { x: 5, y: 5 }, { x: 50, y: 50 })).toEqual([items[1]]);
  });
});
