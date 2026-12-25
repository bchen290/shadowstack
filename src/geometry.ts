import ClipperLib from 'clipper-lib';
import svgpath from 'svgpath';

/** All geometry is in millimetres, y pointing down. */
export type Pt = [number, number];
export type Ring = Pt[];
export type Rings = Ring[];
export interface Piece { outer: Ring; holes: Rings }
export interface Box { x: number; y: number; w: number; h: number }

const S = 1000;
const C: any = ClipperLib;
const to = (r: Rings) => r.map(p => p.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) })));
const from = (p: any[]): Rings => p.map(r => r.map((q: any) => [q.X / S, q.Y / S] as Pt));

function run(op: number, a: Rings, b: Rings, fill: number): Rings {
  if (!a.length) return op === C.ClipType.ctUnion && b.length ? run(op, b, [], fill) : [];
  const c = new C.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(to(a), C.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(to(b), C.PolyType.ptClip, true);
  const out = new C.Paths();
  c.Execute(op, out, fill, C.PolyFillType.pftNonZero);
  return from(out);
}
/** Turn raw path rings into clean, correctly oriented rings. */
export const clean = (r: Rings, rule: 'evenodd' | 'nonzero' = 'nonzero') =>
  run(C.ClipType.ctUnion, r, [], rule === 'evenodd' ? C.PolyFillType.pftEvenOdd : C.PolyFillType.pftNonZero);
export const union = (...r: Rings[]) => clean(r.flat());
export const subtract = (a: Rings, b: Rings) => run(C.ClipType.ctDifference, a, b, C.PolyFillType.pftNonZero);
export const intersect = (a: Rings, b: Rings) => (b.length ? run(C.ClipType.ctIntersection, a, b, C.PolyFillType.pftNonZero) : []);

/** Grow (or shrink, when d is negative) with rounded corners. arc = how far a rounded corner may stray, in mm. */
export function offset(r: Rings, d: number, arc = 0.02): Rings {
  if (!r.length) return [];
  const o = new C.ClipperOffset(2, arc * S);
  o.AddPaths(to(r), C.JoinType.jtRound, C.EndType.etClosedPolygon);
  const out = new C.Paths();
  o.Execute(out, d * S);
  return from(out);
}

/** Separate physical pieces of paper, each with its holes. */
export function pieces(r: Rings): Piece[] {
  if (!r.length) return [];
  const c = new C.Clipper();
  c.StrictlySimple = true;
  c.AddPaths(to(r), C.PolyType.ptSubject, true);
  const tree = new C.PolyTree();
  c.Execute(C.ClipType.ctUnion, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return C.JS.PolyTreeToExPolygons(tree).map((e: any) => ({ outer: from([e.outer])[0], holes: from(e.holes) }));
}

export const ringArea = (r: Ring) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
};
export const pieceArea = (p: Piece) => Math.abs(ringArea(p.outer)) - p.holes.reduce((s, h) => s + Math.abs(ringArea(h)), 0);

export function bounds(r: Rings): Box {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of r) for (const [x, y] of p) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return a === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: a, y: b, w: c - a, h: d - b };
}
export const rect = (x: number, y: number, w: number, h: number): Rings => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
export const mapPts = (r: Rings, f: (p: Pt) => Pt): Rings => r.map(p => p.map(f));

/** Is a point on the paper? Expects clean rings. */
export function inside(r: Rings, x: number, y: number): boolean {
  let c = false;
  for (const p of r) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  }
  return c;
}

function closest(p: Pt, a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
}
/** Shortest link between two sets of rings. For shapes that do not touch, it always involves a vertex. */
export function nearest(a: Rings, b: Rings): { a: Pt; b: Pt; d: number } {
  let best = { a: [0, 0] as Pt, b: [0, 0] as Pt, d: Infinity };
  // Written without allocations: traced pictures have thousands of points on each side.
  const scan = (src: Rings, target: Rings, swap: boolean) => {
    for (const r of src) for (const p of r) {
      const px = p[0], py = p[1];
      let dd = best.d * best.d, hit: Ring | null = null, at = 0;
      for (const t of target) for (let i = 0, j = t.length - 1; i < t.length; j = i++) {
        const ax = t[j][0], ay = t[j][1], dx = t[i][0] - ax, dy = t[i][1] - ay, l = dx * dx + dy * dy;
        let k = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
        k = k < 0 ? 0 : k > 1 ? 1 : k;
        const ex = ax + k * dx - px, ey = ay + k * dy - py, d = ex * ex + ey * ey;
        if (d < dd) { dd = d; hit = t; at = i; }
      }
      if (hit) { const q = closest(p, hit[(at || hit.length) - 1], hit[at]); best = swap ? { a: q, b: p, d: Math.sqrt(dd) } : { a: p, b: q, d: Math.sqrt(dd) }; }
    }
  };
  scan(a, b, false); scan(b, a, true);
  return best;
}

/** Give lines a width, with the corners and ends an SVG would have. */
export function outline(l: Line[], width: number, join: string, cap: string): Rings {
  const o = new C.ClipperOffset(4, 0.01 * S), j = join === 'round' ? C.JoinType.jtRound : join === 'bevel' ? C.JoinType.jtSquare : C.JoinType.jtMiter;
  const e = cap === 'round' ? C.EndType.etOpenRound : cap === 'square' ? C.EndType.etOpenSquare : C.EndType.etOpenButt;
  for (const x of l) o.AddPaths(to([x.pts]), j, x.closed ? C.EndType.etClosedLine : e);
  const out = new C.Paths();
  o.Execute(out, (width / 2) * S);
  return from(out);
}

/** Flatten an SVG path (any commands) to rings. Transforms are listed outermost first. */
export const flatten = (d: string, transforms: string[] = [], tol = 0.01): Rings => lines(d, tol, transforms).map(l => l.pts).filter(p => p.length > 2);
export interface Line { pts: Ring; closed: boolean }
/** The same, but open lines stay open. */
export function lines(d: string, tol = 0.01, transforms: string[] = []): Line[] {
  let p = svgpath(d);
  if ((p as any).err) throw new Error('This path could not be read.');
  for (const t of [...transforms].reverse()) p = p.transform(t);
  const out: Line[] = [];
  let cur: Ring = [], start: Pt = [0, 0];
  const end = (closed = false) => { if (cur.length > 1) out.push({ pts: cur, closed }); cur = []; };
  p.abs().unarc().unshort().iterate((s: any, _i: number, x: number, y: number) => {
    const c = s[0];
    if (c === 'M') { end(); start = [s[1], s[2]]; cur = [start]; }
    else if (c === 'Z' || c === 'z') { end(true); cur = [start]; }
    else if (c === 'L') cur.push([s[1], s[2]]);
    else if (c === 'H') cur.push([s[1], y]);
    else if (c === 'V') cur.push([x, s[1]]);
    else if (c === 'C' || c === 'Q') {
      const e: Pt = c === 'C' ? [s[5], s[6]] : [s[3], s[4]];
      const c1: Pt = c === 'C' ? [s[1], s[2]] : [x + (2 / 3) * (s[1] - x), y + (2 / 3) * (s[2] - y)];
      const c2: Pt = c === 'C' ? [s[3], s[4]] : [e[0] + (2 / 3) * (s[1] - e[0]), e[1] + (2 / 3) * (s[2] - e[1])];
      const dev = Math.max(Math.hypot(x - 2 * c1[0] + c2[0], y - 2 * c1[1] + c2[1]), Math.hypot(c1[0] - 2 * c2[0] + e[0], c1[1] - 2 * c2[1] + e[1]));
      const n = Math.max(1, Math.min(100, Math.ceil(Math.sqrt((0.75 * dev) / tol))));
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, g = 3 * u * t * t, h = t * t * t;
        cur.push([a * x + b * c1[0] + g * c2[0] + h * e[0], a * y + b * c1[1] + g * c2[1] + h * e[1]]);
      }
    }
  });
  end();
  return out;
}
export const pathData = (r: Rings) => r.map(p => 'M' + p.map(([x, y]) => `${+x.toFixed(3)} ${+y.toFixed(3)}`).join('L') + 'Z').join('');
