// Working on several shapes at once: one box around them, moved, turned, sized and lined up together.
import { bounds, union, type Box } from './geometry';
import { itemRings, makeItem, uid, type Item } from './model';

const boxOf = (i: Item) => bounds(itemRings(i));
export const boxAround = (items: Item[]): Box => bounds(items.flatMap(itemRings));
export const middle = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Turn and size shapes around a point, starting from how they were (`from`), so a drag does not add up rounding. */
export function spin(items: Item[], from: Item[], c: { x: number; y: number }, deg: number, k = 1) {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a) * k, sin = Math.sin(a) * k;
  items.forEach((i, n) => {
    const o = from[n], x = o.x - c.x, y = o.y - c.y;
    i.x = c.x + x * cos - y * sin; i.y = c.y + x * sin + y * cos;
    i.rot = o.rot + deg; i.sx = o.sx * k; i.sy = o.sy * k;
  });
}
/** Mirror the whole selection left to right. */
export function mirror(items: Item[]) {
  const c = middle(boxAround(items));
  for (const i of items) { i.x = 2 * c.x - i.x; i.sx = -i.sx; i.rot = -i.rot; }
}
export type Side = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export function align(items: Item[], side: Side) {
  const all = boxAround(items);
  for (const i of items) {
    const b = boxOf(i);
    if (side === 'left') i.x += all.x - b.x;
    else if (side === 'right') i.x += all.x + all.w - b.x - b.w;
    else if (side === 'center') i.x += all.x + all.w / 2 - b.x - b.w / 2;
    else if (side === 'top') i.y += all.y - b.y;
    else if (side === 'bottom') i.y += all.y + all.h - b.y - b.h;
    else i.y += all.y + all.h / 2 - b.y - b.h / 2;
  }
}
/** Leave the outer two where they are and make the gaps between all of them equal. */
export function spread(items: Item[], axis: 'x' | 'y') {
  const size = axis === 'x' ? 'w' : 'h', list = items.map(i => ({ i, b: boxOf(i) })).sort((p, q) => p.b[axis] + p.b[size] / 2 - q.b[axis] - q.b[size] / 2);
  if (list.length < 3) return;
  const first = list[0].b, last = list.at(-1)!.b, gap = (last[axis] + last[size] - first[axis] - list.reduce((s, x) => s + x.b[size], 0)) / (list.length - 1);
  let at = first[axis];
  for (const { i, b } of list) { i[axis] += at - b[axis]; at += b[size] + gap; }
}
export const canJoin = (items: Item[]) => items.length > 1 && items.every(i => i.kind === items[0].kind && (i.kind !== 'glue' || i.color === items[0].color));
export const join = (items: Item[]) => makeItem(items[0].name, items[0].kind, union(...items.map(itemRings)), items[0].color);
export const copies = (items: Item[], by = 0): Item[] => items.map(i => ({ ...structuredClone(i), id: uid(), x: i.x + by, y: i.y + by }));
/** Shapes that lie completely inside a dragged box. */
export const within = (items: Item[], a: { x: number; y: number }, b: { x: number; y: number }) => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), X = Math.max(a.x, b.x), Y = Math.max(a.y, b.y);
  return items.filter(i => { const q = boxOf(i); return q.x >= x && q.y >= y && q.x + q.w <= X && q.y + q.h <= Y; });
};
