import type { Pt, Ring, Rings } from './geometry';

/**
 * Outlines of the area where field > 0.5, with sub-pixel accuracy (marching squares).
 * Pixel (0, 0) is centred on (0.5, 0.5). Everything outside the image counts as empty, so outlines always close.
 */
export function contours(field: ArrayLike<number>, w: number, h: number): Rings {
  const W = w + 2, at = (x: number, y: number) => (x < 1 || y < 1 || x > w || y > h ? 0 : field[(y - 1) * w + x - 1]);
  const next = new Map<number, number>();
  // An edge id is 2 * node for the edge to the right of a node, and 2 * node + 1 for the edge below it.
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    const c = (at(x, y) > 0.5 ? 1 : 0) | (at(x + 1, y) > 0.5 ? 2 : 0) | (at(x + 1, y + 1) > 0.5 ? 4 : 0) | (at(x, y + 1) > 0.5 ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const node = y * W + x, T = 2 * node, L = T + 1, R = 2 * (node + 1) + 1, B = 2 * (node + W);
    switch (c) {
      case 1: next.set(L, T); break; case 2: next.set(T, R); break; case 4: next.set(R, B); break; case 8: next.set(B, L); break;
      case 3: next.set(L, R); break; case 6: next.set(T, B); break; case 12: next.set(R, L); break; case 9: next.set(B, T); break;
      case 7: next.set(L, B); break; case 14: next.set(T, L); break; case 13: next.set(R, T); break; case 11: next.set(B, R); break;
      case 5: next.set(L, T); next.set(R, B); break;
      case 10: next.set(T, R); next.set(B, L); break;
    }
  }
  const point = (e: number): Pt => {
    const node = e >> 1, x = node % W, y = (node / W) | 0, a = at(x, y);
    if (e & 1) { const b = at(x, y + 1); return [x - 0.5, y - 0.5 + (0.5 - a) / (b - a)]; }
    const b = at(x + 1, y);
    return [x - 0.5 + (0.5 - a) / (b - a), y - 0.5];
  };
  const out: Rings = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const ring: Ring = [];
    let e: number | undefined = start;
    while (e !== undefined && next.has(e)) { ring.push(point(e)); const n: number = next.get(e)!; next.delete(e); e = n; }
    if (ring.length > 2) out.push(ring);
  }
  return out;
}

/** Drop points that change a closed outline by less than tol (Douglas-Peucker). */
export function simplify(r: Ring, tol: number): Ring {
  if (r.length < 5) return r;
  let far = 0, best = -1;
  r.forEach(([x, y], i) => { const d = (x - r[0][0]) ** 2 + (y - r[0][1]) ** 2; if (d > best) { best = d; far = i; } });
  const p = [...r, r[0]], keep = new Uint8Array(p.length), todo: [number, number][] = [[0, far], [far, p.length - 1]];
  keep[0] = keep[far] = 1;
  while (todo.length) {
    const [a, b] = todo.pop()!, [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, l = Math.hypot(dx, dy);
    let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) {
      const d = l ? Math.abs((p[i][0] - ax) * dy - (p[i][1] - ay) * dx) / l : Math.hypot(p[i][0] - ax, p[i][1] - ay);
      if (d > md) { md = d; m = i; }
    }
    if (m > 0) { keep[m] = 1; todo.push([a, m], [m, b]); }
  }
  return p.slice(0, -1).filter((_, i) => keep[i]);
}

/** Gaussian blur that treats the edge pixels as continuing outwards. */
export function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma < 0.2) return src;
  const n = Math.ceil(sigma * 3), k = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-((i - n) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b), tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0;
    for (let i = -n; i <= n; i++) v += k[i + n] * src[y * w + Math.max(0, Math.min(w - 1, x + i))];
    tmp[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let i = -n; i <= n; i++) {
    const row = Math.max(0, Math.min(h - 1, y + i)) * w, f = k[i + n];
    for (let x = 0; x < w; x++) out[y * w + x] += f * tmp[row + x];
  }
  return out;
}
