import { bounds, intersect, mapPts, offset, pieceArea, pieces, rect, ringArea, type Rings } from './geometry';
import { makeItem, sheet, uid, type Layer, type Picture, type Project } from './model';
import { lab, type Raster } from './picture';
import { blur, contours, simplify } from './trace';

/** Small patches of similar color (SLIC superpixels), so a rough stroke or outline snaps to the edges in the picture. */
export interface Patches { ids: Int32Array; count: number; /** Average color and position of each. */ mid: number[][]; next: Set<number>[]; w: number; h: number }
export function patches(img: Raster, want = 2400): Patches {
  const { width: w, height: h, data } = img, size = w * h, S = Math.max(4, Math.sqrt(size / want)), L = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) L.set(lab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]), i * 3);
  const c: number[][] = [];
  for (let y = S / 2; y < h; y += S) for (let x = S / 2; x < w; x += S) { const i = ((y | 0) * w + (x | 0)) * 3; c.push([L[i], L[i + 1], L[i + 2], x, y]); }
  const ids = new Int32Array(size).fill(-1), far = new Float32Array(size), k = (0.07 / S) ** 2;
  for (let round = 0; round < 7; round++) {
    far.fill(Infinity);
    c.forEach(([l, a, b, cx, cy], n) => {
      for (let y = Math.max(0, (cy - S) | 0); y < Math.min(h, cy + S + 1); y++) for (let x = Math.max(0, (cx - S) | 0); x < Math.min(w, cx + S + 1); x++) {
        const i = y * w + x, d = (L[i * 3] - l) ** 2 + 2 * ((L[i * 3 + 1] - a) ** 2 + (L[i * 3 + 2] - b) ** 2) + k * ((x - cx) ** 2 + (y - cy) ** 2);
        if (d < far[i]) { far[i] = d; ids[i] = n; }
      }
    });
    const sum = c.map(() => [0, 0, 0, 0, 0, 0]);
    for (let i = 0; i < size; i++) { const s = sum[ids[i]]; if (!s) continue; s[0] += L[i * 3]; s[1] += L[i * 3 + 1]; s[2] += L[i * 3 + 2]; s[3] += i % w; s[4] += (i / w) | 0; s[5]++; }
    sum.forEach((s, n) => { if (s[5]) c[n] = s.slice(0, 5).map(v => v / s[5]); });
  }
  for (let i = 0; i < size; i++) if (ids[i] < 0) ids[i] = i ? ids[i - 1] : 0;
  const next = c.map(() => new Set<number>());
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = ids[i]; for (const j of [x < w - 1 ? i + 1 : i, y < h - 1 ? i + w : i]) if (ids[j] !== a) { next[a].add(ids[j]); next[ids[j]].add(a); } }
  return { ids, count: c.length, mid: c, next, w, h };
}

/**
 * Pixels to change when an area is marked: exactly the marked ones, or whole patches that are mostly inside it.
 * With `refine`, patches along the line change sides when their color clearly belongs to the other one, so a loose outline tightens.
 */
export function snap(marked: Uint8Array, p: Patches | null, refine = false): Uint8Array {
  if (!p) return marked;
  const all = new Uint32Array(p.count), on = new Uint32Array(p.count);
  for (let i = 0; i < marked.length; i++) { all[p.ids[i]]++; if (marked[i]) on[p.ids[i]]++; }
  let side = Uint8Array.from(on, (n, k) => (n * 2 > all[k] ? 1 : 0));
  if (refine) {
    const color = (a: number, b: number) => { const A = p.mid[a], B = p.mid[b]; return (A[0] - B[0]) ** 2 + 2 * ((A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2); };
    // Background caught inside a loose outline: walk inwards while the color still matches what lies just outside the line.
    // Never where that color also turns up deep inside, because then the line runs through the subject itself.
    let core = side.slice();
    for (let step = 0; step < 4; step++) core = core.map((v, k) => (v && [...p.next[k]].every(n => core[n]) ? 1 : 0));
    const deep = [...core.keys()].filter(k => core[k]), from: [number, number, number][] = [];
    side.forEach((v, k) => { if (v || !deep.length) return; const near = [...p.next[k]].filter(n => side[n]); if (near.length && !deep.some(c => color(c, k) < 0.003)) for (const n of near) from.push([n, k, 0]); });
    const parts = (a: Uint8Array) => { const seen = new Set<number>(); let n = 0; a.forEach((v, k) => { if (!v || seen.has(k)) return; n++; const todo = [k]; seen.add(k); while (todo.length) for (const q of p.next[todo.pop()!]) if (a[q] && !seen.has(q)) { seen.add(q); todo.push(q); } }); return n; };
    const trim = (depth: number) => {
      const out = side.slice(), queue = from.slice();
      for (let q = 0; q < queue.length; q++) {
        const [k, like, step] = queue[q];
        if (!out[k] || step > depth || color(k, like) > 0.0006) continue;
        out[k] = 0;
        for (const n of p.next[k]) if (out[n]) queue.push([n, like, step + 1]);
      }
      return out;
    };
    const tighten = (side: Uint8Array) => {
      // Patches within two steps of the line are in doubt; the ones just beyond them show what each side looks like.
      const edge = new Set<number>();
      side.forEach((v, k) => { for (const n of p.next[k]) if (side[n] !== v) { edge.add(k); break; } });
      const doubt = new Set(edge);
      for (const k of edge) for (const n of p.next[k]) doubt.add(n);
      const out = side.slice();
      for (const k of doubt) {
        // Look outwards until both sides have a few examples.
        const best = [Infinity, Infinity], got = [0, 0], seen = new Set([k]);
        let ring = [k];
        for (let step = 0; step < 6 && ring.length; step++) {
          const more: number[] = [];
          for (const a of ring) for (const n of p.next[a]) if (!seen.has(n)) { seen.add(n); more.push(n); if (!doubt.has(n)) { best[side[n]] = Math.min(best[side[n]], color(k, n)); got[side[n]]++; } }
          ring = more;
          if (got[0] >= 3 && got[1] >= 3) break;
        }
        const mine = side[k], other = 1 - mine;
        if (got[0] && got[1] && best[other] + 0.0004 < best[mine] * 0.4) out[k] = other;
      }
      return out;
    };
    // Trim less when it would break the shape apart, such as at a thin pale ribbon. When most of it would go,
    // the subject has the color of its background, so trust the outline.
    const sum = (a: Uint8Array) => a.reduce((x, y) => x + y, 0), plain = tighten(side), whole = parts(plain);
    let best = plain;
    for (const depth of [7, 4, 2, 1, 0]) { const a = tighten(trim(depth)); if (parts(a) <= whole && sum(a) > sum(side) * 0.4) { best = a; break; } }
    side = best;
  }
  const out = marked.map((_, i) => side[p.ids[i]]);
  return refine ? dropCrumbs(out, p.w, p.h) : out;
}
/** One outline means one thing, so tiny bits that came loose from it while tightening go back to where they were. */
function dropCrumbs(m: Uint8Array, w: number, h: number): Uint8Array {
  const soft = blur(Float32Array.from(m), w, h, 2), id = new Int32Array(m.length), sizes = [0];
  for (let s = 0; s < m.length; s++) {
    if (id[s] || soft[s] <= 0.5) continue;
    const n = sizes.length, todo = [s]; id[s] = n; sizes.push(0);
    while (todo.length) {
      const i = todo.pop()!, x = i % w; sizes[n]++;
      for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (j >= 0 && j < m.length && !id[j] && soft[j] > 0.5) { id[j] = n; todo.push(j); }
    }
  }
  const big = Math.max(...sizes);
  if (!big) return m;
  const out = m.slice();
  // The rim of a crumb is just outside its softened shape, so clear a little around it, but never the kept parts.
  for (let i = 0; i < m.length; i++) {
    if (!id[i] || sizes[id[i]] >= big * 0.05) continue;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = (i % w) + dx, j = i + dy * w + dx; if (x >= 0 && x < w && j >= 0 && j < m.length && (!id[j] || sizes[id[j]] < big * 0.05)) out[j] = 0; }
  }
  return out;
}

export interface PrintOptions { frame: string | null; margin: number }
/**
 * The picture printed on every sheet. levels says how far forward each pixel is (0 = back).
 * A piece also covers everything in front of it, so whatever comes next has paper to stand on.
 */
export function printedProject(base: Project, levels: Uint8Array, w: number, h: number, picture: Picture, name: string, o: PrintOptions): Project {
  const p: Project = { ...base, name, picture, layers: [] }, s = sheet(p), kx = s.w / w, ky = s.h / h, min = Math.max(2, p.minWidth * 1.04), full = rect(0, 0, s.w, s.h);
  const add = (title: string, l: Partial<Layer>) => p.layers.push({ id: uid(), name: title, color: '#ffffff', solid: false, items: [], ...l });
  add('Background', { solid: true, photo: true });
  const top = levels.reduce((a, b) => Math.max(a, b), 0), trim = (x: Rings) => x.map(q => simplify(q, 0.05)).filter(q => q.length > 2);
  const cut: Rings[] = [];
  for (let n = top; n >= 1; n--) {
    const mask = Float32Array.from(levels, v => (v >= n ? 1 : 0));
    const r = mapPts(contours(blur(mask, w, h, Math.max(1, 1.2 / kx)), w, h).map(q => simplify(q, 0.05 / kx)).filter(q => q.length > 2), ([x, y]) => [x * kx, y * ky]);
    // Smooth, leave a small margin around the shape, and drop what is too thin to cut.
    // A crumb left where a thin neck went stays on the sheet behind, unless something in front stands on it.
    cut[n] = pieces(trim(offset(r, o.margin + min, 0.05))).flatMap(whole => {
      const slim = trim(offset([whole.outer, ...whole.holes], -2 * min, 0.05)), all = pieces(trim(intersect(offset(slim, min, 0.05), full))), big = Math.max(0, ...all.map(pieceArea));
      return all.filter(x => pieceArea(x) >= 25 && (pieceArea(x) >= Math.min(200, big * 0.2) || (cut[n + 1]?.length && intersect([x.outer], cut[n + 1]).length))).flatMap(x => [x.outer, ...x.holes.filter(q => Math.abs(ringArea(q)) >= 60)]);
    });
  }
  for (let n = 1; n <= top; n++) {
    const r = cut[n];
    if (r.length) add(top === 1 ? 'Cut-out' : `Cut-out ${n}`, { photo: true, free: true, items: [makeItem('Shape', 'paper', r)] });
  }
  if (o.frame) add('Frame', { color: o.frame });
  return p;
}

/** Printed pieces larger than this are too big for Print Then Cut on Letter paper (mm). */
export const PRINT_MAX = { w: 188, h: 252 };
export const fitsPrint = (r: Rings) => { const b = bounds(r); return (b.w <= PRINT_MAX.w && b.h <= PRINT_MAX.h) || (b.h <= PRINT_MAX.w && b.w <= PRINT_MAX.h); };
