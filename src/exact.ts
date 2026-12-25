import { bounds, clean, flatten, inside, intersect, lines, mapPts, outline, pieceArea, pieces, rect, subtract, union, type Box, type Pt, type Rings } from './geometry';
import { hexLab, paperDist, type Swatch } from './picture';

/** One fill or line of a drawing, in drawing order. Transforms are listed outermost first. */
export interface Paint { d: string; chain: string[]; color: string; evenodd?: boolean; line?: { width: number; join: string; cap: string }; /** Only what lies inside all of these shows. */ clips?: Clip[]; /** Which of the drawing's groups it belongs to. */ group?: number }
export type Clip = { d: string; chain: string[]; evenodd?: boolean }[];
export interface Drawing { paints: Paint[]; view: Box | null; /** Names of the outermost groups, when the drawing is made of them. */ groups?: string[]; /** Why the shapes can't be used as they are, in words for people. */ why: string[]; /** Gradients were replaced by one color. */ flattened?: boolean }
/** The part of a drawing you can see in each color. parts[i] belongs to swatches[i]. */
export interface Art { swatches: Swatch[]; parts: Rings[] }

/** Thrown when exact shapes would take too long, so the caller can redraw the picture instead. */
export class TooBusy extends Error { constructor() { super('This drawing has too many shapes.'); } }

/** The shape of one paint in millimetres. place is the transform that puts the drawing on the sheet. */
export function shapeOf(p: Paint, place: string): Rings {
  let r = bare(p, place);
  for (const c of p.clips ?? []) r = intersect(r, union(...c.map(x => bare(x, place))));
  return r;
}
function bare(p: Pick<Paint, 'd' | 'chain' | 'evenodd' | 'line'>, place: string): Rings {
  const chain = [place, ...p.chain];
  if (!p.line) return clean(flatten(p.d, chain, 0.01), p.evenodd ? 'evenodd' : 'nonzero');
  // A line gets its width before the transforms, because they may stretch it.
  const [o, a, b] = flatten('M0 0H1V1Z', chain)[0], e: Pt = [a[0] - o[0], a[1] - o[1]], f: Pt = [b[0] - a[0], b[1] - a[1]];
  const s = Math.max(Math.hypot(...e), Math.hypot(...f));
  if (!s) return [];
  const big = lines(p.d, 0.01 / s).map(l => ({ closed: l.closed, pts: l.pts.map(([x, y]) => [x * s, y * s] as Pt) }));
  return clean(mapPts(outline(big, p.line.width * s, p.line.join, p.line.cap), ([x, y]) => [o[0] + (x * e[0] + y * f[0]) / s, o[1] + (x * e[1] + y * f[1]) / s]), 'nonzero');
}

/** Every color in the drawing, cut down to what you can see. Clear areas become white paper. */
export function readArt(g: Drawing, area: Box, cover: boolean): Art {
  const all = g.view ?? bounds(g.paints.flatMap(p => shapeOf(p, '')));
  const k = (cover ? Math.max : Math.min)(area.w / all.w, area.h / all.h), x = area.x + (area.w - all.w * k) / 2, y = area.y + (area.h - all.h * k) / 2;
  const seen = intersect(rect(area.x, area.y, area.w, area.h), rect(x, y, all.w * k, all.h * k)), place = `matrix(${k} 0 0 ${k} ${x - all.x * k} ${y - all.y * k})`;
  const by = new Map<string, Rings>(), stop = Date.now() + 3000;
  let covered: Rings = [];
  // From front to back, so everything already covered can be left out.
  for (let i = g.paints.length - 1; i >= 0;) {
    if (Date.now() > stop) throw new TooBusy();
    const color = g.paints[i].color, run: Rings = [];
    while (i >= 0 && g.paints[i].color === color) run.push(...shapeOf(g.paints[i--], place));
    const shape = intersect(union(run), seen);
    if (!shape.length) continue;
    const left = covered.length ? subtract(shape, covered) : shape;
    if (left.length) by.set(color, [...(by.get(color) ?? []), ...left]);
    covered = union(covered, shape);
  }
  const area1 = (r: Rings) => pieces(r).reduce((s, q) => s + pieceArea(q), 0), total = area.w * area.h;
  const clear = subtract(rect(area.x, area.y, area.w, area.h), covered);
  if (area1(clear) > total * 0.002) by.set('#ffffff', [...(by.get('#ffffff') ?? []), ...clear]);
  const edge: Pt[] = [];
  for (let i = 0; i < 100; i++) { const t = (i + 0.5) / 100, e = 0.05; edge.push([area.x + t * area.w, area.y + e], [area.x + t * area.w, area.y + area.h - e], [area.x + e, area.y + t * area.h], [area.x + area.w - e, area.y + t * area.h]); }
  const parts: Rings[] = [], swatches: Swatch[] = [];
  for (const [color, r] of by) {
    const u = union(r);
    if (!u.length) continue;
    parts.push(u);
    swatches.push({ color, share: area1(u) / total, light: hexLab(color)[0], edge: edge.filter(([a, b]) => inside(u, a, b)).length / edge.length });
  }
  return { swatches, parts };
}

/** Join the colors that look most alike, small ones first, until there are at most n. */
export function limitColors(a: Art, n: number): Art {
  const s = a.swatches.map((w, i) => ({ ...w, lab: hexLab(w.color), rings: [a.parts[i]] }));
  while (s.length > 1) {
    let bi = 0, bj = 1, low = Infinity, close = Infinity;
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      const d = paperDist(s[i].lab, s[j].lab), v = d * Math.sqrt(Math.min(s[i].share, s[j].share));
      if (d < 0.0004 ? d < close : close === Infinity && v < low) { if (d < 0.0004) close = d; low = v; bi = i; bj = j; }
    }
    if (s.length <= n && close === Infinity) break;
    const [keep, gone] = s[bi].share >= s[bj].share ? [bi, bj] : [bj, bi];
    s[keep].share += s[gone].share; s[keep].edge += s[gone].edge; s[keep].rings.push(...s[gone].rings);
    s.splice(gone, 1);
  }
  return { swatches: s.map(({ color, share, edge, light }) => ({ color, share, edge, light })), parts: s.map(x => (x.rings.length > 1 ? union(...x.rings) : x.rings[0])) };
}
