import { describe, expect, it } from 'vitest';
import { checkLayer } from '../src/checks';
import { bounds, clean, flatten, pieceArea, pieces, rect, subtract, union } from '../src/geometry';
import { blank, layerRings, parseProject } from '../src/model';
import { isSound, orderSwatches, pictureToProject, segment, type PictureOptions, type Raster } from '../src/picture';
import { stencil } from '../src/text';
import { contours, simplify } from '../src/trace';

const area = (r: any) => pieces(r).reduce((s, p) => s + pieceArea(p), 0);
const N = 240;
function draw(f: (x: number, y: number) => number[]): Raster {
  const data = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = f(x, y); data.set([c[0], c[1], c[2], c[3] ?? 255], (y * N + x) * 4); }
  return { data, width: N, height: N };
}
const disc = (x: number, y: number, cx: number, cy: number, r: number) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;
const SKY = [40, 60, 120], SUN = [250, 210, 90], HILL = [20, 70, 50];
const scene = draw((x, y) => (y > 170 ? HILL : disc(x, y, 120, 90, 40) ? SUN : SKY));
const opt: PictureOptions = { minArea: 6, smooth: 0.3, loose: 'bridge' };

describe('tracing', () => {
  it('follows a circle to a fraction of a pixel and keeps holes', () => {
    const f = new Float32Array(100 * 100).map((_, i) => { const d = Math.hypot((i % 100) + 0.5 - 50, Math.floor(i / 100) + 0.5 - 50); return Math.max(0, Math.min(1, 40.5 - d)) - Math.max(0, Math.min(1, 20.5 - d)); });
    const r = clean(contours(f, 100, 100));
    expect(Math.abs(area(r) - Math.PI * (1600 - 400))).toBeLessThan(12);
    expect(pieces(r)[0].holes).toHaveLength(1);
  });
  it('closes shapes at the image edge and handles diagonal pixels', () => {
    expect(area(clean(contours(new Float32Array(9).fill(1), 3, 3)))).toBeGreaterThan(8);
    expect(contours([1, 0, 0, 1], 2, 2)).toHaveLength(2);
  });
  it('simplifies within tolerance', () => { const c = flatten('M-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0Z', [], 0.0001)[0], s = simplify(c, 0.05); expect(s.length).toBeLessThan(c.length / 2); expect(area([s])).toBeGreaterThan(311); });
});

describe('picture to sheets', () => {
  it('finds the flat colors and does not invent more', () => {
    const s = segment(scene, 8);
    expect(s.swatches.map(x => x.color).sort()).toEqual(['#144632', '#283c78', '#fad25a']);
  });
  it('puts the background at the back', () => { const s = segment(scene, 6); expect(s.swatches[orderSwatches(s.swatches, 'auto')[0]].color).toBe('#283c78'); });
  it('treats transparency as white paper', () => { const s = segment(draw((x, y) => (disc(x, y, 120, 120, 60) ? SUN : [0, 0, 0, 0])), 4); expect(s.swatches.map(x => x.color)).toEqual(['#fad25a', '#ffffff']); });
  it('rebuilds the picture when the sheets are stacked', () => {
    const s = segment(scene, 3), p = pictureToProject(blank(), s, orderSwatches(s.swatches, 'auto'), 'x', opt);
    const sheets = p.layers.map(l => layerRings(p, l)), inside = (r: any, x: number, y: number) => area(subtract(rect(x, y, 0.5, 0.5), r)) < 0.01;
    const seen = (x: number, y: number) => p.layers[sheets.findLastIndex(r => inside(r, x, y))].color;
    expect(p.layers).toHaveLength(3);
    expect(seen(100, 78)).toBe('#fad25a'); expect(seen(30, 60)).toBe('#283c78'); expect(seen(100, 170)).toBe('#144632');
  });
  it('ignores the blended pixels around flat shapes', () => {
    const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const s = segment(draw((x, y) => mix(SKY, SUN, Math.max(0, Math.min(1, 60 - Math.hypot(x - 120, y - 120))))), 6);
    expect(s.swatches).toHaveLength(2);
  });
  it.each(['mix', 'glue'] as const)('glues on a shape bigger than the border instead of losing the frame (%s)', loose => {
    const s = segment(draw((x, y) => (disc(x, y, 120, 120, 80) ? SUN : SKY)), 4), p = pictureToProject(blank(), s, orderSwatches(s.swatches, 'auto'), 'x', { ...opt, loose });
    expect(p.layers[0].items.map(i => i.kind)).toEqual(['glue']);
    expect(p.layers.flatMap(l => checkLayer(p, l))).toEqual([]);
  });
  it('does not ask for glue-on pieces that end up hidden', () => {
    const s = segment(draw((x, y) => (disc(x, y, 100, 110, 7) ? [20, 20, 20] : disc(x, y, 110, 120, 40) ? [255, 240, 220] : disc(x, y, 110, 120, 70) ? [215, 120, 60] : SKY)), 6);
    const p = pictureToProject(blank(), s, orderSwatches(s.swatches, 'auto'), 'x', { ...opt, loose: 'glue' });
    expect(p.layers.flatMap(l => l.items).filter(i => i.kind === 'glue')).toHaveLength(3);
    expect(p.layers.flatMap(l => checkLayer(p, l))).toEqual([]);
  });
  it.each(['mix', 'bridge', 'glue'] as const)('leaves nothing loose or fragile on a noisy picture (%s)', loose => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spots = Array.from({ length: 40 }, () => [rnd() * N, rnd() * N, 4 + rnd() * 26, Math.floor(rnd() * 5)]), colors = [SKY, SUN, HILL, [180, 60, 60], [235, 235, 230]];
    const s = segment(draw((x, y) => { const q = spots.findLast(([a, b, r]) => disc(x, y, a, b, r)); return colors[q ? q[3] : 0].map(v => v + Math.floor(rnd() * 12)); }), 5);
    const p = pictureToProject(blank(), s, orderSwatches(s.swatches, 'auto'), 'x', { ...opt, loose });
    expect(p.layers.length).toBe(5);
    expect(isSound(p)).toBe(true);
    expect(p.layers.flatMap(l => checkLayer(p, l)).filter(i => i.level === 'error')).toEqual([]);
    expect(p.layers.some(l => l.items.some(i => i.kind === (loose === 'mix' ? 'glue' : loose)))).toBe(true);
  });
});

describe('text', () => {
  const O = subtract(rect(0, 0, 20, 30), rect(6, 6, 8, 18));
  it('stencil opens every closed-in area', () => {
    const r = stencil(O, 2);
    expect(pieces(r).every(p => !p.holes.length)).toBe(true);
    expect(area(r)).toBeCloseTo(area(O) - 2 * 12);
    expect(area(stencil(rect(0, 0, 5, 5), 2))).toBeCloseTo(25);
  });
  it('keeps text editable in a saved project', () => {
    const p = blank(), text = { value: 'Hi', font: 'Arial', bold: true, stencil: false, size: 20 };
    p.layers = [{ id: 'a', name: 'a', color: '#112233', solid: true, items: [{ id: 'b', name: 'Hi', kind: 'hole', color: '#ffffff', rings: union(O), x: 50, y: 50, sx: 1, sy: 1, rot: 0, text }] }];
    expect(parseProject(JSON.stringify(p)).layers[0].items[0].text).toEqual(text);
    expect(bounds(layerRings(p, p.layers[0])).w).toBeCloseTo(p.width - p.gap);
  });
});
