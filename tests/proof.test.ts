import { describe, expect, it } from 'vitest';
import { checkProject } from '../src/checks';
import { rect } from '../src/geometry';
import { blank, makeItem, uid, type Layer } from '../src/model';
import { seenThrough } from '../src/place';
import { proofHtml, proofPages } from '../src/proof';
import { TEMPLATES } from '../src/templates';

describe('holes', () => {
  const make = (back: string) => {
    const p = blank(), l = (name: string, color: string, solid: boolean): Layer => ({ id: uid(), name, color, solid, items: [] });
    p.layers = [l('Sky', back, true), l('Moon', '#f6d365', false), l('Front', '#24424f', true)];
    p.layers[1].items.push(makeItem('Disc', 'paper', rect(50, 50, 50, 100)));
    p.layers[2].items.push(makeItem('Window', 'hole', rect(50, 50, 100, 100)));
    return p;
  };
  it('lists the papers you see through them', () => {
    const p = make('#8fc7e0'), s = seenThrough(p, p.layers[2], p.layers[2].items[0]);
    expect(s.map(x => x.name).sort()).toEqual(['Moon', 'Sky']); expect(s[0].share).toBeCloseTo(0.5, 2);
    expect(checkProject(p)).toEqual([]);
  });
  it('warns when a hole hardly shows', () => {
    const p = make('#25434f');
    p.layers.splice(1, 1);
    expect(checkProject(p).map(i => i.type)).toEqual(['blend']);
  });
});
describe('actual size', () => {
  it('uses as few pages as it can', () => {
    expect(proofPages(201.6, 201.6, true).pages).toHaveLength(1);
    expect(proofPages(240, 190, true)).toMatchObject({ wide: true, cols: 1, rows: 1 });
    const { pages } = proofPages(303, 303, true);
    expect(pages.reduce((n, q) => n + q.w * q.h, 0)).toBeCloseTo(303 * 303, 3);
  });
  it('prints in real millimetres', () => {
    const p = TEMPLATES[0].make(), html = proofHtml(p);
    expect(html).toContain(`width="${p.width - p.gap}mm"`); expect(html).not.toMatch(/undefined|NaN/);
  });
});
