import { isBacked, loosePieces } from './checks';
import { contrast } from './colors';
import { inside, intersect, mapPts, offset, pieces, subtract, type Rings } from './geometry';
import { glueRings, itemRings, layerRings, makeItem, sheet, type Item, type Layer, type Project } from './model';
import { placed, SHAPES } from './shapes';

const WIDE = new Set(['hill', 'hills', 'mountain', 'wave', 'grass']), STANDING = new Set(['pine', 'tree', 'house', 'building', 'arch', 'mushroom']);

/** The sheet you would touch at this point, looking from sheet `from` towards the back. */
export function sheetAt(p: Project, from: number, x: number, y: number): number {
  for (let i = from; i >= 0; i--) if (inside(layerRings(p, p.layers[i]), x, y)) return i;
  return -1;
}
/** A color that shows on whatever is at this point of a sheet. */
function visibleOn(p: Project, l: Layer, x: number, y: number): string {
  const top = l.items.filter(i => i.kind === 'glue' && inside(glueRings(p, i), x, y)).at(-1);
  return contrast(top?.color ?? l.color);
}

/**
 * Adds a ready-made shape where it works right away: scenery along the bottom, joined to the border,
 * and everything else glued to the sheet you can see in the middle.
 */
export function addShape(p: Project, layerId: string, name: string): { layer: Layer; item: Item } {
  const { w, h } = sheet(p), at = Math.max(0, p.layers.findIndex(l => l.id === layerId)), s = Math.min(w, h) * 0.3, title = name[0].toUpperCase() + name.slice(1), here = p.layers[at];
  const b = Math.min(p.border, h / 4), put = (x: number, y: number, sw: number, sh: number) => placed(SHAPES[name], x, y, sw, sh);
  let item: Item, layer = here;
  if (!here.solid && WIDE.has(name)) item = makeItem(title, 'paper', put(0, h * 0.62, w, h * 0.38));
  else if (!here.solid && STANDING.has(name)) item = makeItem(title, 'paper', put((w - s) / 2, h - b - s * 1.4 + 1, s, s * 1.4));
  else {
    // Go back until the paper is large enough to hold the whole shape.
    let on = sheetAt(p, at, w / 2, h / 2);
    const shape = put((w - s) / 2, (h - s) / 2, s, s);
    while (on > 0 && !isBacked(shape, layerRings(p, p.layers[on]))) on--;
    if (on >= 0) layer = p.layers[on];
    item = makeItem(title, on >= 0 ? 'glue' : 'paper', put((w - s) / 2, (h - s) / 2, s, s), on >= 0 ? visibleOn(p, layer, w / 2, h / 2) : '#ffffff');
  }
  layer.items.push(item);
  return { layer, item };
}

/** Where new text can be seen: the sheet you would touch in the middle of the frame. */
export function textSpot(p: Project, layerId: string): { layer: Layer; color: string } {
  const { w, h } = sheet(p), at = Math.max(0, p.layers.findIndex(l => l.id === layerId)), on = sheetAt(p, at, w / 2, h / 2), layer = p.layers[on < 0 ? at : on];
  return { layer, color: visibleOn(p, layer, w / 2, h / 2) };
}

/** Moves loose pieces onto the nearest sheet behind with paper there, as glue-ons. Returns how many found a place. */
export function glueLoose(p: Project, l: Layer): number {
  const at = p.layers.indexOf(l);
  let n = 0;
  for (const q of loosePieces(layerRings(p, l)).loose) {
    const r: Rings = [q.outer, ...q.holes];
    let to = at - 1;
    while (to >= 0 && !isBacked(r, layerRings(p, p.layers[to]))) to--;
    if (to < 0) continue;
    const from = l.items.find(i => i.kind === 'paper' && intersect(itemRings(i), r).length);
    const gone = offset([q.outer], 0.05);
    l.items = l.items.flatMap(i => {
      if (i.kind !== 'paper' && i.kind !== 'bridge') return [i];
      const own = itemRings(i);
      if (!intersect(own, gone).length) return [i];
      const left = subtract(own, gone);
      return pieces(left).length ? [{ ...makeItem(i.name, i.kind, left, i.color), id: i.id }] : [];
    });
    p.layers[to].items.push(makeItem(from?.name ?? 'Piece', 'glue', mapPts(r, x => x), l.color));
    n++;
  }
  return n;
}
