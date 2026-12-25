import { describe, expect, it } from 'vitest';
import { checkLayer } from '../src/checks';
import { limitColors, readArt, type Drawing, type Paint } from '../src/exact';
import { bounds, pieceArea, pieces, type Rings } from '../src/geometry';
import { blank, glueRings, layerRings } from '../src/model';
import { artToProject, orderSwatches, pictureArea } from '../src/picture';

const area = (r: Rings) => pieces(r).reduce((s, p) => s + pieceArea(p), 0), box = { x: 0, y: 0, w: 100, h: 100 };
const sq = (x: number, y: number, w: number, h: number, color: string, more: Partial<Paint> = {}): Paint => ({ d: `M${x} ${y}h${w}v${h}h${-w}Z`, chain: [], color, ...more });
const draw = (...paints: Paint[]): Drawing => ({ paints, view: box, why: [] });
const part = (a: ReturnType<typeof readArt>, c: string) => a.parts[a.swatches.findIndex(s => s.color === c)];

describe('exact SVG shapes', () => {
  it('keeps only what is visible, at exact sizes', () => {
    const a = readArt(draw(sq(0, 0, 100, 100, '#112233'), sq(10, 10, 40, 40, '#ff0000'), sq(30, 30, 40, 40, '#00ff00')), box, false);
    expect(area(part(a, '#00ff00'))).toBeCloseTo(1600, 1); expect(area(part(a, '#ff0000'))).toBeCloseTo(1200, 1); expect(area(part(a, '#112233'))).toBeCloseTo(7200, 1);
    expect(a.swatches.find(s => s.color === '#112233')!.edge).toBe(1);
  });
  it('turns clear areas into white paper and crops at the edge of the drawing', () => {
    const a = readArt(draw(sq(-50, 0, 100, 100, '#ff0000')), box, false);
    expect(area(part(a, '#ff0000'))).toBeCloseTo(5000, 1); expect(area(part(a, '#ffffff'))).toBeCloseTo(5000, 1);
  });
  it('gives lines their real width, also when stretched', () => {
    const line = (chain: string[], cap = 'butt'): Paint => ({ d: 'M10 50H90', chain, color: '#000000', line: { width: 4, join: 'miter', cap } });
    expect(area(part(readArt(draw(line([])), box, false), '#000000'))).toBeCloseTo(320, 1);
    expect(area(part(readArt(draw(line([], 'square')), box, false), '#000000'))).toBeCloseTo(336, 1);
    const t = bounds(part(readArt(draw(line(['scale(0.5 2)', 'translate(0 -25)'])), box, false), '#000000'));
    expect([t.x, t.y, t.w, t.h].map(v => +v.toFixed(2))).toEqual([5, 46, 40, 8]);
    const ring: Paint = { ...sq(20, 20, 60, 60, '#000000'), line: { width: 2, join: 'miter', cap: 'butt' } };
    expect(area(part(readArt(draw(ring), box, false), '#000000'))).toBeCloseTo(62 * 62 - 58 * 58, 1);
  });
  it('shows only what lies inside a clip', () => {
    const clip = { d: 'M0 0H50V50H0Z', chain: ['translate(20 20)'] };
    expect(area(part(readArt(draw(sq(0, 0, 100, 100, '#ff0000', { clips: [[clip], [{ d: 'M0 0H40V100H0Z', chain: [] }]] })), box, false), '#ff0000'))).toBeCloseTo(20 * 50, 1);
  });
  it('works for drawings in very small units', () => {
    const a = readArt({ paints: [{ d: 'M0 0H1V1H0Z', chain: [], color: '#112233' }, { d: 'M.2 .2h.123v.123h-.123Z', chain: [], color: '#ff0000' }], view: { x: 0, y: 0, w: 1, h: 1 }, why: [] }, box, false);
    expect(bounds(part(a, '#ff0000')).w).toBeCloseTo(12.3, 2);
  });
  it('joins the colors that look most alike', () => {
    const a = readArt(draw(sq(0, 0, 100, 100, '#112233'), sq(10, 10, 20, 20, '#ff0000'), sq(40, 10, 20, 19, '#f00808'), sq(70, 10, 20, 20, '#00ff00')), box, false);
    const three = limitColors(a, 3); expect(three.swatches.map(s => s.color).sort()).toEqual(['#00ff00', '#112233', '#ff0000'].sort());
    expect(area(part(three, '#ff0000'))).toBeCloseTo(780, 1); expect(limitColors(a, 1).parts).toHaveLength(1);
  });
  it('builds a stack with untouched corners', () => {
    const p = blank(), a = limitColors(readArt(draw(sq(0, 0, 100, 100, '#112233'), sq(0, 60, 100, 40, '#33aa55'), sq(30, 20, 40, 20, '#f6d365')), pictureArea(p), false), 6);
    const made = artToProject(p, a, orderSwatches(a.swatches, 'auto'), 'Art', 'glue'), k = pictureArea(p).w / 100;
    expect(made.layers).toHaveLength(3); expect(made.layers.flatMap(l => checkLayer(made, l))).toEqual([]);
    const glue = made.layers.flatMap(l => l.items).find(i => i.kind === 'glue')!, b = bounds(glueRings(made, glue));
    expect(b.w).toBeCloseTo(40 * k, 1); expect(b.h).toBeCloseTo(20 * k, 1); expect(area(glueRings(made, glue))).toBeCloseTo(800 * k * k, 0);
    expect(layerRings(made, made.layers[0]).flat()).toHaveLength(4);
  });
});
