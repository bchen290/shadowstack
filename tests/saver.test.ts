import { describe, expect, it } from 'vitest';
import { checkLayer, loosePieces } from '../src/checks';
import { bounds, intersect, offset, pieceArea, pieces, rect, subtract } from '../src/geometry';
import { blank, glueRings, layerRings, makeItem, sheet, uid } from '../src/model';
import { colorAreas, fewerColors, fewerSheets, mask, nest } from '../src/saver';
import { TEMPLATES } from '../src/templates';

const area = (r: any) => pieces(r).reduce((s, p) => s + pieceArea(p), 0);

describe('paper saver', () => {
  it('samples shapes with holes', () => {
    const m = mask(subtract(rect(0, 0, 10, 10), rect(3, 3, 4, 4)), 10, 10, 1);
    expect(m.reduce((a, b) => a + b, 0)).toBe(84); expect(m[4 * 10 + 4]).toBe(0); expect(m[0]).toBe(1);
  });
  for (const t of TEMPLATES) it(`${t.name}: fewer sheets stay sound`, () => {
    const p = t.make(), before = JSON.stringify(p), all = fewerSheets(p);
    expect(JSON.stringify(p)).toBe(before);
    expect([...all.keys()]).toEqual(Array.from({ length: all.size }, (_, i) => p.layers.length - i));
    expect(all.has(3)).toBe(true);
    for (const q of all.values()) for (const l of q.layers) {
      expect(loosePieces(layerRings(q, l)).loose).toHaveLength(0);
      expect(checkLayer(q, l).filter(i => i.level === 'error')).toEqual([]);
    }
  });
  it('leaves chosen sheets alone', () => {
    const p = TEMPLATES[0].make(), keep = p.layers.filter(l => ['City', 'Desk'].includes(l.name));
    for (const q of fewerSheets(p, new Set(keep.map(l => l.id))).values()) for (const l of keep) expect(q.layers).toContain(l);
    expect(fewerSheets(p, new Set(p.layers.map(l => l.id))).size).toBe(1);
  });
  it('joins sheets that look the same before anything else', () => {
    const p = blank(), l = (name: string, color: string, y: number, solid = false) => ({ id: uid(), name, color, solid, items: solid ? [] : [makeItem(name, 'paper', rect(0, y, 201.6, 201.6 - y))] });
    p.layers = [l('Sky', '#88bbee', 0, true), l('Hill', '#226633', 90), l('Twin', '#226633', 120), l('Front', '#112211', 160)];
    expect(fewerSheets(p).get(3)!.layers.map(x => x.color)).toEqual(['#88bbee', '#226633', '#112211']);
  });
  it('uses fewer paper colors without inventing any', () => {
    const p = TEMPLATES[0].make(), had = colorAreas(p).map(c => c.color);
    for (const n of [8, 5, 3]) { const c = colorAreas(fewerColors(p, n)).map(x => x.color); expect(c).toHaveLength(n); expect(had).toEqual(expect.arrayContaining(c)); }
  });
  it('fits small pieces into leftover paper without touching anything', () => {
    const p = TEMPLATES[0].make(), bins = nest(p), glue = p.layers.flatMap(l => l.items).filter(i => i.kind === 'glue');
    const cat = p.layers.find(l => l.name === 'Cat')!, pupils = bins.find(b => b.parts.some(q => q.item.name === 'Pupils'))!;
    expect(pupils.layer?.color).toBe(cat.color);
    for (const b of bins) {
      b.parts.forEach((q, i) => {
        expect(q.item.color).toBe(b.color);
        if (b.layer) expect(area(intersect(offset(q.rings, 2), layerRings(p, b.layer)))).toBe(0);
        for (const o of b.parts.slice(i + 1)) expect(area(intersect(offset(q.rings, 2), o.rings))).toBe(0);
        const x = bounds(q.rings), s = sheet(p); expect(x.x >= -0.01 && x.y >= -0.01 && x.x + x.w <= s.w + 0.01 && x.y + x.h <= s.h + 0.01).toBe(true);
      });
    }
    const total = (r: any[]) => r.reduce((s, x) => s + area(x), 0);
    expect(total(bins.flatMap(b => b.parts.map(q => q.rings)))).toBeCloseTo(total(glue.map(i => glueRings(p, i))), 0);
  });
});
