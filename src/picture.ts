import { isBacked, loosePieces, makeBridges } from './checks';
import { intersect, mapPts, offset, pieceArea, pieces, rect, ringArea, subtract, union, type Rings } from './geometry';
import { itemRings, layerRings, makeItem, sheet, uid, type Layer, type Project } from './model';
import { TooBusy, type Art } from './exact';
import { colorName } from './colors';
import { blur, contours, simplify } from './trace';

export interface Raster { data: ArrayLike<number>; width: number; height: number }
/** One paper color found in a picture. share = part of the picture, edge = part of the outer edge. */
export interface Swatch { color: string; share: number; edge: number; light: number }
export interface Segments { labels: Uint8Array; w: number; h: number; swatches: Swatch[] }
export type Order = 'auto' | 'dark' | 'light';
export interface PictureOptions { minArea: number; smooth: number; loose: 'mix' | 'bridge' | 'glue' }

export type Lab = [number, number, number];
const linear = Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
/** OKLab: distances match how different colors look. */
export function lab(r: number, g: number, b: number): Lab {
  const R = linear[r], G = linear[g], B = linear[b];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const hexLab = (c: string): Lab => lab(parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16));
export const labDist = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** Distance for telling papers apart. Hue counts double, or white and pale pink end up on one sheet. */
export const paperDist = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + 4 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

/** Even out shading and brush texture while keeping edges sharp (a bilateral filter in OKLab). */
function calmShading(img: Raster): Raster {
  const { width: w, height: h } = img, R = 3, size = w * h;
  let src = new Float32Array(size * 3);
  for (let i = 0; i < size; i++) src.set(lab(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]), i * 3);
  const near: [number, number, number][] = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= R * R + 1) near.push([x, y, Math.exp(-(x * x + y * y) / 9)]);
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float32Array(size * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, L = src[i], A = src[i + 1], B = src[i + 2];
      let sl = 0, sa = 0, sb = 0, s = 0;
      for (const [dx, dy, g] of near) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = (Y * w + X) * 3, d = ((src[j] - L) ** 2 + 4 * ((src[j + 1] - A) ** 2 + (src[j + 2] - B) ** 2)) / 0.003, k = g / (1 + d * d);
        sl += src[j] * k; sa += src[j + 1] * k; sb += src[j + 2] * k; s += k;
      }
      out[i] = sl / s; out[i + 1] = sa / s; out[i + 2] = sb / s;
    }
    src = out;
  }
  const data = new Uint8ClampedArray(size * 4);
  for (let i = 0; i < size; i++) { const c = rgbOf(src[i * 3], src[i * 3 + 1], src[i * 3 + 2]); data[i * 4] = c[0]; data[i * 4 + 1] = c[1]; data[i * 4 + 2] = c[2]; data[i * 4 + 3] = img.data[i * 4 + 3]; }
  return { data, width: w, height: h };
}
function rgbOf(L: number, a: number, b: number): Lab {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const g = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  return [g(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), g(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), g(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}

/** Sort every pixel into at most n paper colors. Transparent areas count as one white color. */
export function segment(img: Raster, n: number): Segments {
  const { width: w, height: h } = img, size = w * h;
  let data = img.data;
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>(), key = new Int32Array(size);
  let clear = 0;
  // In flat art the pixels between two colors are a blend of both. Leave them out, or they turn up as a color of their own.
  const calm = new Uint8Array(size);
  let calmCount = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4;
    let ok = 1;
    for (const q of [x ? p - 4 : p, x < w - 1 ? p + 4 : p, y ? p - 4 * w : p, y < h - 1 ? p + 4 * w : p]) if (Math.abs(data[p] - data[q]) + Math.abs(data[p + 1] - data[q + 1]) + Math.abs(data[p + 2] - data[q + 2]) + Math.abs(data[p + 3] - data[q + 3]) > 12) { ok = 0; break; }
    calm[y * w + x] = ok; calmCount += ok;
  }
  const flatArt = calmCount > size * 0.8;
  if (!flatArt) data = calmShading(img).data;
  for (let i = 0; i < size; i++) {
    const p = i * 4;
    if (data[p + 3] < 128) { key[i] = -1; clear++; continue; }
    const k = ((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3), q = bins.get(k);
    key[i] = k;
    const weight = flatArt && !calm[i] ? 1e-6 : 1;
    if (q) { q.n += weight; q.r += data[p] * weight; q.g += data[p + 1] * weight; q.b += data[p + 2] * weight; } else bins.set(k, { n: weight, r: data[p] * weight, g: data[p + 1] * weight, b: data[p + 2] * weight });
  }
  const hasClear = clear > size * 0.002, want = Math.max(1, n - (hasClear ? 1 : 0));
  const pts = [...bins].map(([k, q]) => ({ k, n: q.n, r: q.r / q.n, g: q.g / q.n, b: q.b / q.n, lab: lab(Math.round(q.r / q.n), Math.round(q.g / q.n), Math.round(q.b / q.n)), c: 0 }));
  // Start from the most common color, then keep adding whichever common color is worst served. No randomness, so results repeat.
  const centers: Lab[] = [], least = flatArt ? size * 0.0002 : 1;
  if (pts.length) {
    centers.push(pts.reduce((a, b) => (b.n > a.n ? b : a)).lab);
    const d = pts.map(p => paperDist(p.lab, centers[0]));
    while (centers.length < want) {
      let bi = 0;
      for (let i = 1; i < pts.length; i++) if (pts[i].n >= least && Math.sqrt(pts[i].n) * d[i] > Math.sqrt(pts[bi].n) * d[bi]) bi = i;
      if (d[bi] < 0.0004) break; // what is left looks the same
      centers.push(pts[bi].lab);
      pts.forEach((p, i) => { d[i] = Math.min(d[i], paperDist(p.lab, pts[bi].lab)); });
    }
    for (let round = 0; round < 12; round++) {
      const sum = centers.map(() => [0, 0, 0, 0]);
      for (const p of pts) {
        let b = 0;
        for (let c = 1; c < centers.length; c++) if (paperDist(p.lab, centers[c]) < paperDist(p.lab, centers[b])) b = c;
        p.c = b;
        const s = sum[b];
        s[0] += p.lab[0] * p.n; s[1] += p.lab[1] * p.n; s[2] += p.lab[2] * p.n; s[3] += p.n;
      }
      sum.forEach((s, c) => { if (s[3]) centers[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    }
  }
  const of = new Map(pts.map(p => [p.k, p.c])), labels = new Uint8Array(size), total = centers.length + (hasClear ? 1 : 0);
  for (let i = 0; i < size; i++) labels[i] = key[i] < 0 ? (hasClear ? centers.length : 0) : of.get(key[i])!;
  if (!flatArt) settle(labels, data, centers, w, h);
  majority(labels, w, h, total);
  const rgb = centers.map(() => [0, 0, 0, 0]);
  for (const p of pts) { const s = rgb[p.c]; s[0] += p.r * p.n; s[1] += p.g * p.n; s[2] += p.b * p.n; s[3] += p.n; }
  const count = new Float64Array(total), edge = new Float64Array(total);
  for (let i = 0; i < size; i++) {
    const x = i % w, y = (i / w) | 0;
    count[labels[i]]++;
    if (!x || !y || x === w - 1 || y === h - 1) edge[labels[i]]++;
  }
  const hex = (v: number[]) => '#' + v.slice(0, 3).map(c => Math.round(c / v[3]).toString(16).padStart(2, '0')).join('');
  const swatches = Array.from({ length: total }, (_, c): Swatch => {
    const isClear = c === centers.length;
    return { color: isClear ? '#ffffff' : hex(rgb[c]), light: isClear ? 1 : centers[c][0], share: count[c] / size, edge: edge[c] / (2 * (w + h) - 4) };
  });
  return { labels, w, h, swatches };
}

/** Let neighbors agree: a pixel changes sides when its colors are nearly a tie, so shading stops breaking up into blotches. */
function settle(labels: Uint8Array, data: ArrayLike<number>, centers: Lab[], w: number, h: number) {
  const n = centers.length, cost = new Float32Array(w * h * n);
  for (let i = 0; i < w * h; i++) { const q = lab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); for (let c = 0; c < n; c++) cost[i * n + c] = paperDist(q, centers[c]); }
  for (let pass = 0; pass < 6; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, me = labels[i];
    if (me >= n || (labels[i - 1] === me && labels[i + 1] === me && labels[i - w] === me && labels[i + w] === me)) continue;
    let best = me, low = Infinity;
    for (let c = 0; c < n; c++) {
      let v = cost[i * n + c];
      for (const q of [i - 1, i + 1, i - w, i + w]) if (labels[q] !== c) v += 0.0025;
      for (const q of [i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (labels[q] !== c) v += 0.0018;
      if (v < low) { low = v; best = c; }
    }
    labels[i] = best;
  }
}

/** Remove speckle and the blended pixels between two flat colors. */
function majority(labels: Uint8Array, w: number, h: number, n: number) {
  const votes = new Uint8Array(n);
  for (let pass = 0; pass < 3; pass++) {
    const src = labels.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, me = src[i];
      if (src[i - 1] === me && src[i + 1] === me && src[i - w] === me && src[i + w] === me) continue;
      votes.fill(0);
      let best = me;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) votes[src[i + b * w + a]]++;
      for (let c = 0; c < n; c++) if (votes[c] > votes[best]) best = c;
      labels[i] = best;
    }
  }
}

/** How far below the smallest detail a patch with strong contrast may go. Eyes are small, but they are the point of the picture. */
const KEEN = 0.15;
/** Blend patches smaller than min pixels into the neighbor they touch most and look most like. Patches that stand out may be smaller. */
export function mergeSmall(s: Segments, min: number): Segments {
  const { w, h } = s, labels = s.labels.slice(), size = w * h, colors = s.swatches.map(x => hexLab(x.color));
  for (let pass = 0; pass < 4; pass++) {
    const seen = new Uint8Array(size), stack = new Int32Array(size);
    let changed = false;
    for (let i = 0; i < size; i++) {
      if (seen[i]) continue;
      const me = labels[i], votes = new Map<number, number>();
      let top = 0, n = 0;
      stack[top++] = i; seen[i] = 1;
      const patch: number[] = [];
      while (top) {
        const q = stack[--top], x = q % w;
        if (n++ < min) patch.push(q);
        for (const t of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w < size ? q + w : -1]) {
          if (t < 0) continue;
          if (labels[t] === me) { if (!seen[t]) { seen[t] = 1; stack[top++] = t; } }
          else votes.set(labels[t], (votes.get(labels[t]) ?? 0) + 1);
        }
      }
      if (n >= min || !votes.size) continue;
      const fit = ([c, v]: [number, number]) => v / (labDist(colors[c], colors[me]) + 0.004), to = [...votes].reduce((a, b) => (fit(b) > fit(a) ? b : a))[0];
      if (n >= min * Math.max(KEEN, Math.min(1, 0.012 / labDist(colors[to], colors[me])))) continue;
      for (const q of patch) labels[q] = to;
      changed = true;
    }
    if (!changed) break;
  }
  return { ...s, labels };
}

/** Which color goes on which sheet, back to front. */
export function orderSwatches(sw: Swatch[], mode: Order): number[] {
  const ids = sw.map((_, i) => i);
  if (mode === 'dark') return ids.sort((a, b) => sw[b].light - sw[a].light);
  if (mode === 'light') return ids.sort((a, b) => sw[a].light - sw[b].light);
  // The color along most of the outer edge is the background; the rest go from light to dark.
  const back = ids.reduce((a, b) => (sw[b].edge > sw[a].edge ? b : a));
  return [back, ...ids.filter(i => i !== back).sort((a, b) => sw[b].light - sw[a].light)];
}

const OVERLAP = 1.5;
/** The area a picture fills: the opening, plus a little that tucks under the border. */
export function pictureArea(p: Project) {
  const { w, h } = sheet(p), b = Math.max(0, Math.min(p.border, w / 4, h / 4) - OVERLAP);
  return { x: b, y: b, w: w - 2 * b, h: h - 2 * b };
}

/**
 * Every sheet keeps the paper for its own color and all colors in front of it, so the stack seen from the front is the picture
 * and each sheet rests on solid paper. Nearly invisible slivers and gaps are removed along the way.
 */
export function pictureToProject(frame: Project, seg: Segments, order: number[], name: string, o: PictureOptions): Project {
  const a = pictureArea(frame), { w: W, h: H } = sheet(frame), k = a.w / seg.w, b = frame.border;
  const s = mergeSmall(seg, Math.max(1, Math.round(o.minArea / (k * k)))), rank = new Uint8Array(seg.swatches.length);
  order.forEach((c, i) => { rank[c] = i; });
  const full = rect(0, 0, W, H), edge = subtract(full, rect(b, b, W - 2 * b, H - 2 * b)), min = frame.minWidth * 1.04;
  const least = Math.max(min * min, o.minArea * KEEN);
  return stack(frame, seg.swatches, order, name, o.loose, i => {
    const mask = new Float32Array(s.labels.length);
    for (let q = 0; q < mask.length; q++) mask[q] = rank[s.labels[q]] >= i ? 1 : 0;
    const raw = contours(blur(mask, s.w, s.h, Math.max(0.6, o.smooth / k)), s.w, s.h);
    const traced = mapPts(raw.map(r => simplify(r, 0.05 / k)).filter(r => r.length > 2), ([x, y]) => [a.x + x * k, a.y + (y * a.h) / s.h]);
    let r = union(traced, edge);
    // Grow to close gaps too narrow to cut, shrink twice as far to drop paper too narrow to survive, then grow back.
    const trim = (x: Rings) => x.map(q => simplify(q, 0.04)).filter(q => q.length > 2);
    r = trim(offset(r, min / 2, 0.05));
    const solid = trim(offset(offset(r, -min, 0.05), min / 2, 0.05));
    // Long thin parts, such as outlines, are widened until they can be cut instead of being dropped.
    const lines = pieces(subtract(offset(r, -min / 2, 0.05), offset(solid, 0.05, 0.05))).filter(x => pieceArea(x) >= least).flatMap(x => [x.outer, ...x.holes]);
    r = trim(intersect(union(solid, offset(lines, min * 0.4, 0.05)), full));
    r = trim(offset(offset(r, min / 2, 0.05), -min / 2, 0.05));
    r = trim(intersect(offset(offset(r, -min * 0.49, 0.05), min * 0.49, 0.05), full));
    return pieces(r).filter(x => pieceArea(x) >= least).flatMap(x => [x.outer, ...x.holes.filter(q => Math.abs(ringArea(q)) >= least)]);
  });
}

/** The same stack from the shapes of a drawing. Nothing is redrawn; only specks nobody could cut are left out. */
export function artToProject(frame: Project, art: Art, order: number[], name: string, loose: PictureOptions['loose']): Project {
  const { w: W, h: H } = sheet(frame), b = frame.border, full = rect(0, 0, W, H), edge = subtract(full, rect(b, b, W - 2 * b, H - 2 * b));
  let count = 0;
  return stack(frame, art.swatches, order, name, loose, i => {
    // Neighbors share an edge, so close the hairline that rounding may leave between them.
    const r = intersect(offset(offset(union(edge, ...order.slice(i).map(c => art.parts[c])), 0.02, 0.005), -0.02, 0.005).map(q => simplify(q, 0.004)).filter(q => q.length > 2), full);
    const all = pieces(r).filter(x => pieceArea(x) >= 1);
    if ((count += all.length) > 250) throw new TooBusy();
    return all.flatMap(x => [x.outer, ...x.holes.filter(q => Math.abs(ringArea(q)) >= 0.5)]);
  });
}

/** One sheet per color. shape(i) is the paper of sheet i, before its loose pieces are bridged or glued. */
function stack(frame: Project, swatches: Swatch[], order: number[], name: string, loosen: PictureOptions['loose'], shape: (i: number) => Rings): Project {
  const p: Project = { ...frame, name, layers: [] }, glue: { from: number; rings: Rings }[] = [], reach = { mix: 4, bridge: Infinity, glue: -1 }[loosen];
  order.forEach((c, i) => {
    const layer: Layer = { id: uid(), name: i ? colorName(swatches[c].color).replace(/^./, x => x.toUpperCase()) : 'Background', color: swatches[c].color, solid: i === 0, items: [] };
    p.layers.push(layer);
    if (!i) return;
    const r = shape(i);
    const item = makeItem('Picture', 'paper', r);
    layer.items.push(item);
    layer.items.push(...makeBridges(p, layer, reach));
    if (reach === Infinity) return;
    const { loose } = loosePieces(layerRings(p, layer));
    if (!loose.length) return;
    for (const x of loose) glue.push({ from: i, rings: [x.outer, ...x.holes] });
    layer.items[0] = makeItem('Picture', 'paper', subtract(r, offset(loose.map(x => x.outer), 0.05)));
    layer.items = layer.items.filter(x => x.kind !== 'bridge' || !loose.some(q => isBacked(itemRings(x), [q.outer])));
  });
  // A loose piece is glued to the nearest sheet behind it that has paper there. Pieces go on back to front.
  for (const [n, g] of glue.entries()) {
    // Skip a piece that later pieces would hide completely.
    const over = glue.slice(n + 1).filter(x => x.from > g.from).flatMap(x => x.rings);
    if (over.length && pieces(subtract(g.rings, offset(over, 0.3, 0.05))).reduce((s, x) => s + pieceArea(x), 0) < 1) continue;
    let to = g.from - 1;
    while (to > 0 && !isBacked(g.rings, layerRings(p, p.layers[to]))) to--;
    p.layers[to].items.push(makeItem(`${p.layers[g.from].name} piece`, 'glue', g.rings, p.layers[g.from].color));
  }
  return p;
}

export const countLoose = (p: Project) => { const all = p.layers.flatMap(l => l.items); return { bridges: all.filter(i => i.kind === 'bridge').length, glue: all.filter(i => i.kind === 'glue').length }; };
export const isSound = (p: Project) => p.layers.every(l => !loosePieces(layerRings(p, l)).loose.length);
