import { isBacked, loosePieces } from './checks';
import { bounds, intersect, offset, pieces, rect, subtract, union, type Rings } from './geometry';
import { color as validColor, glueRings, layerRings, makeItem, sheet, uid, type Item, type Layer, type Project } from './model';
import { hexLab, labDist, type Lab } from './picture';

/** Which cells of a grid have their centre on the paper. Expects clean rings. */
export function mask(r: Rings, nx: number, ny: number, cell: number, x0 = 0, y0 = 0): Uint8Array {
  const out = new Uint8Array(nx * ny), rows: number[][] = Array.from({ length: ny }, () => []);
  for (const p of r) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, ay] = p[j], [bx, by] = p[i];
    if (ay === by) continue;
    const lo = Math.max(0, Math.ceil((Math.min(ay, by) - y0) / cell - 0.5)), hi = Math.min(ny - 1, Math.ceil((Math.max(ay, by) - y0) / cell - 0.5) - 1);
    for (let y = lo; y <= hi; y++) rows[y].push(ax + ((y0 + (y + 0.5) * cell - ay) * (bx - ax)) / (by - ay));
  }
  rows.forEach((xs, y) => {
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)), b = Math.min(nx, Math.ceil((xs[k + 1] - x0) / cell - 0.5));
      if (b > a) out.fill(1, y * nx + a, y * nx + b);
    }
  });
  return out;
}

/* ---------- fewer sheets ---------- */
interface Flat { m: Uint8Array; lab: Lab }
interface Look { paper: Flat; cut: Uint8Array; glue: Flat[] }
type Way = { kind: 'join'; keep: boolean; front: boolean } | { kind: 'stick' };

/** Paper a sheet would have without its cut-outs. */
const uncut = (p: Project, l: Layer) => layerRings(p, { ...l, items: l.items.filter(i => i.kind !== 'hole') });
const cutouts = (p: Project, l: Layer) => (l.items.some(i => i.kind === 'hole') ? subtract(uncut(p, l), layerRings(p, l)) : []);
/** The part of a sheet that is not just its border, with a little extra to hide under the sheet in front. */
function art(p: Project, r: Rings): Rings {
  const { w, h } = sheet(p), b = p.border / 2;
  return intersect(r, rect(b, b, w - 2 * b, h - 2 * b));
}

function join(p: Project, a: Layer, b: Layer, keep: boolean, front: boolean): Layer {
  const ra = layerRings(p, a), rb = layerRings(p, b), cut = keep ? cutouts(p, b) : [];
  const all = union(cut.length ? subtract(ra, cut) : ra, rb), solid = a.solid || b.solid, name = front ? b.name : a.name, { w, h } = sheet(p);
  // Paper that is now part of this sheet would sit under the glue-ons of the sheet behind, so trim those.
  const under = a.items.filter(i => i.kind === 'glue').flatMap(i => {
    const r = glueRings(p, i), left = intersect(r, rb).length ? subtract(r, rb) : r;
    return left === r ? [i] : pieces(left).length ? [makeItem(i.name, 'glue', left, i.color)] : [];
  });
  const plain = !cutouts(p, a).length && (keep || !cutouts(p, b).length);
  const shape: Item[] = plain ? [...a.items, ...b.items].filter(i => i.kind !== 'glue')
    : solid ? [makeItem('Cut-outs', 'hole', subtract(rect(0, 0, w, h), all))].filter(i => i.rings.length) : [makeItem(name, 'paper', all)];
  return { id: uid(), name, color: front ? b.color : a.color, solid, items: [...shape, ...under, ...b.items.filter(i => i.kind === 'glue')] };
}
/** Turn the front sheet's artwork into a piece glued onto the sheet behind it. */
function stick(p: Project, a: Layer, b: Layer): Layer | null {
  const r = art(p, layerRings(p, b)), paper = layerRings(p, a);
  // Without the border nothing holds separate parts together, so each one needs paper behind it.
  if (!r.length || pieces(r).some(q => !isBacked([q.outer, ...q.holes], paper))) return null;
  return { ...a, id: uid(), items: [...a.items, makeItem(b.name, 'glue', r, b.color), ...b.items.filter(i => i.kind === 'glue')] };
}

const or = (a: Uint8Array, b: Uint8Array) => a.map((v, i) => v | b[i]);
const minus = (a: Uint8Array, b: Uint8Array) => a.map((v, i) => v & ~b[i] & 1);

/**
 * The same scene on fewer sheets. Each step tries every pair of neighbours and takes the change that shows least from the front.
 * Sheets listed in `keep` are never joined with another.
 * Returns one project for every count from the original down to two sheets; smaller counts are missing when nothing sound is left.
 */
export function fewerSheets(p: Project, keep: ReadonlySet<string> = new Set()): Map<number, Project> {
  const { w, h } = sheet(p), cell = Math.max(w, h) / 72, nx = Math.ceil(w / cell), ny = Math.ceil(h / cell), size = nx * ny;
  const flat = (r: Rings, c: string): Flat => ({ m: mask(r, nx, ny, cell), lab: hexLab(c) });
  const look = (l: Layer): Look => ({ paper: flat(layerRings(p, l), l.color), cut: mask(cutouts(p, l), nx, ny, cell), glue: l.items.filter(i => i.kind === 'glue').map(i => flat(glueRings(p, i), i.color)) });
  const nothing: Lab = [0, 0, 0];
  const front = (all: Look[]) => {
    const out: Lab[] = new Array(size).fill(nothing);
    for (const l of all) for (const f of [l.paper, ...l.glue]) for (let i = 0; i < size; i++) if (f.m[i]) out[i] = f.lab;
    return out;
  };
  const inner = mask(rect(p.border / 2, p.border / 2, w - p.border, h - p.border), nx, ny, cell);
  const merged = (a: Look, b: Look, way: Way): Look => {
    if (way.kind === 'stick') return { ...a, glue: [...a.glue, { m: b.paper.m.map((v, i) => v & inner[i]), lab: b.paper.lab }, ...b.glue] };
    const back = way.keep ? minus(a.paper.m, b.cut) : a.paper.m;
    return { paper: { m: or(back, b.paper.m), lab: way.front ? b.paper.lab : a.paper.lab }, cut: a.cut, glue: [...a.glue.map(g => ({ ...g, m: minus(g.m, b.paper.m) })), ...b.glue] };
  };
  const out = new Map<number, Project>([[p.layers.length, p]]);
  let layers = p.layers, looks = layers.map(look);
  const goal = front(looks), loose = (l: Layer) => loosePieces(layerRings(p, l)).loose.length;
  while (layers.length > 2) {
    const tries: { at: number; way: Way; cost: number }[] = [];
    for (let i = 1; i < layers.length; i++) {
      if (keep.has(layers[i].id) || keep.has(layers[i - 1].id)) continue;
      const ways: Way[] = [true, false].flatMap(f => [{ kind: 'join' as const, keep: true, front: f }, ...(looks[i].cut.some(Boolean) ? [{ kind: 'join' as const, keep: false, front: f }] : [])]);
      // Only artwork small enough for scraps is worth gluing on; a bigger piece would need its own sheet anyway.
      const b = bounds(art(p, layerRings(p, layers[i])));
      if (!layers[i].solid && b.w * b.h < 0.45 * w * h) ways.push({ kind: 'stick' });
      for (const way of ways) {
        const seen = front([...looks.slice(0, i - 1), merged(looks[i - 1], looks[i], way), ...looks.slice(i + 1)]);
        let d = 0;
        for (let k = 0; k < size; k++) if (seen[k] !== goal[k]) d += 6 * labDist(seen[k], goal[k]); // squared, so losing a bright moon counts more than a faint edge
        // When the picture stays the same, flatten the distance first: depth matters most up front.
        tries.push({ at: i, way, cost: d / size + (0.004 * i) / layers.length + (way.kind === 'stick' ? 0.006 : 0) });
      }
    }
    tries.sort((a, b) => a.cost - b.cost);
    let made: Layer | null = null, at = 0;
    for (const t of tries) {
      const a = layers[t.at - 1], b = layers[t.at];
      const l = t.way.kind === 'stick' ? stick(p, a, b) : join(p, a, b, t.way.keep, t.way.front);
      if (l && loose(l) <= Math.max(loose(a), loose(b))) { made = l; at = t.at; break; }
    }
    if (!made) break;
    layers = [...layers.slice(0, at - 1), made, ...layers.slice(at + 1)];
    looks = [...looks.slice(0, at - 1), look(made), ...looks.slice(at + 1)];
    out.set(layers.length, { ...p, layers });
  }
  return out;
}

/* ---------- fewer colors ---------- */
/** How much of each paper color shows or is needed, largest first. */
export function colorAreas(p: Project): { color: string; area: number }[] {
  const { w, h } = sheet(p), cell = Math.max(w, h) / 72, nx = Math.ceil(w / cell), ny = Math.ceil(h / cell), area = new Map<string, number>();
  const add = (r: Rings, c: string) => area.set(c, (area.get(c) ?? 0) + 1 + mask(r, nx, ny, cell).reduce((s, v) => s + v, 0));
  for (const l of p.layers) { add(layerRings(p, l), l.color); for (const i of l.items) if (i.kind === 'glue') add(glueRings(p, i), i.color); }
  return [...area].map(([color, a]) => ({ color, area: a })).sort((a, b) => b.area - a.area);
}
/** Replace the closest colors with one another until only n are left. Small areas give way to large ones. */
export function fewerColors(p: Project, n: number): Project {
  const left = colorAreas(p).map(c => ({ ...c, lab: hexLab(c.color) })), swap = new Map<string, string>();
  while (left.length > Math.max(2, n)) {
    let best = Infinity, at = [0, 1];
    for (let i = 0; i < left.length; i++) for (let j = i + 1; j < left.length; j++) {
      const d = Math.sqrt(labDist(left[i].lab, left[j].lab)) * (0.3 + Math.sqrt(left[j].area / left[0].area));
      if (d < best) { best = d; at = [i, j]; }
    }
    const [gone] = left.splice(at[1], 1);
    left[at[0]].area += gone.area;
    swap.set(gone.color, left[at[0]].color);
    left.sort((a, b) => b.area - a.area);
  }
  const to = (c: string) => { while (swap.has(c)) c = swap.get(c)!; return validColor(c, c); };
  return swap.size ? { ...p, layers: p.layers.map(l => ({ ...l, color: to(l.color), items: l.items.map(i => (i.kind === 'glue' ? { ...i, color: to(i.color) } : i)) })) } : p;
}

/* ---------- small pieces into leftover paper ---------- */
export interface Part { item: Item; rings: Rings; turned: boolean }
/** Room for pieces: free paper on a cut sheet, or a new sheet when paper is missing. */
export interface Bin { layer: Layer | null; color: string; parts: Part[] }
const CLEAR = 2.5;
const turn = (r: Rings): Rings => r.map(q => q.map(([x, y]) => [-y, x] as [number, number]));
const shift = (r: Rings, dx: number, dy: number): Rings => r.map(q => q.map(([x, y]) => [x + dx, y + dy] as [number, number]));

/** Fit every glue-on piece into the openings of a sheet of the same color, or together on as few extra sheets as possible. */
export function nest(p: Project): Bin[] {
  const { w, h } = sheet(p), cell = Math.max(1, Math.max(w, h) / 240), nx = Math.floor(w / cell), ny = Math.floor(h / cell);
  type Room = Bin & { free: Uint8Array };
  const rooms: Room[] = [], all: { item: Item; color: string; rings: Rings; size: number }[] = [];
  for (const l of p.layers) for (const item of l.items) if (item.kind === 'glue') for (const q of pieces(glueRings(p, item))) {
    const rings = [q.outer, ...q.holes], b = bounds(rings);
    all.push({ item, color: item.color, rings, size: b.w * b.h });
  }
  const colors = new Set(all.map(a => a.color));
  for (const layer of p.layers) if (colors.has(layer.color)) rooms.push({ layer, color: layer.color, parts: [], free: mask(subtract(rect(CLEAR, CLEAR, w - 2 * CLEAR, h - 2 * CLEAR), offset(layerRings(p, layer), CLEAR)), nx, ny, cell) });
  const cells = (r: Rings, grow: number) => {
    const g = offset(r, grow), b = bounds(g), cw = Math.ceil(b.w / cell) + 1, ch = Math.ceil(b.h / cell) + 1, m = mask(g, cw, ch, cell, b.x, b.y), at: number[] = [];
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (m[y * cw + x]) at.push(x, y);
    // Look at the ends first: most places fail there.
    const order: number[] = [];
    for (let i = 0, j = at.length - 2; i <= j; i += 2, j -= 2) { order.push(at[i], at[i + 1]); if (i !== j) order.push(at[j], at[j + 1]); }
    return { b, cw, ch, at: order };
  };
  const place = (room: Room, a: (typeof all)[0]): boolean => {
    for (const turned of [false, true]) {
      const r = turned ? turn(a.rings) : a.rings, c = cells(r, cell * 0.75);
      for (let y = 0; y + c.ch <= ny + 1; y++) next: for (let x = 0; x + c.cw <= nx + 1; x++) {
        for (let k = 0; k < c.at.length; k += 2) { const cx = x + c.at[k], cy = y + c.at[k + 1]; if (cx >= nx || cy >= ny || !room.free[cy * nx + cx]) continue next; }
        const put = shift(r, x * cell - c.b.x, y * cell - c.b.y), used = mask(offset(put, CLEAR), nx, ny, cell);
        for (let k = 0; k < used.length; k++) if (used[k]) room.free[k] = 0;
        room.parts.push({ item: a.item, rings: put, turned });
        return true;
      }
    }
    return false;
  };
  for (const a of all.sort((x, y) => y.size - x.size)) {
    if (rooms.some(r => r.color === a.color && place(r, a))) continue;
    const room: Room = { layer: null, color: a.color, parts: [], free: new Uint8Array(nx * ny).fill(1) };
    rooms.push(room);
    // A piece as large as the sheet has no slack for the grid, so it keeps its own place.
    if (!place(room, a)) { room.parts.push({ item: a.item, rings: a.rings, turned: false }); room.free.fill(0); }
  }
  return rooms.filter(r => r.parts.length).map(({ layer, color, parts }) => ({ layer, color, parts }));
}
