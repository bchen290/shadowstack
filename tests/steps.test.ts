import { describe, expect, it } from 'vitest';
import { checkLayer, checkProject } from '../src/checks';
import { bounds, flatten, pieceArea, pieces, rect, type Rings } from '../src/geometry';
import { layerRings, makeItem, parseProject } from '../src/model';
import { stepped } from '../src/papercut';
import { SHAPE_NAMES, SHAPES } from '../src/shapes';
import { bend } from '../src/text';

const issues = (p: ReturnType<typeof stepped>) => [...checkProject(p), ...p.layers.flatMap(l => checkLayer(p, l))].filter(i => i.type !== 'depth').map(i => i.text);
const open = (p: ReturnType<typeof stepped>) => p.layers.slice(1).map(l => pieces(layerRings(p, l)).flatMap(q => q.holes).reduce((s, h) => s + pieceArea({ outer: h, holes: [] }), 0));
describe('one shape through every sheet', () => {
  it('every ready-made shape is ready to cut and grows towards the front', () => {
    for (const s of SHAPE_NAMES) for (const step of [1, 5, 12]) {
      const p = stepped({ shape: flatten(SHAPES[s]), sheets: 6, step, palette: 'dusk' }, s), a = open(p);
      expect(issues(p), `${s}, step ${step}`).toEqual([]);
      expect(a.every((v, i) => !i || v > a[i - 1]), `${s}, step ${step}`).toBe(true);
    }
  });
  it('stays inside the border in tall and small frames, even with a huge step', () => {
    for (const [width, height] of [[127, 178], [102, 102], [279, 203]]) {
      const p = stepped({ shape: flatten(SHAPES.heart), sheets: 8, step: 40, palette: 'ink' }, 'x', { width, height }), h = bounds(pieces(layerRings(p, p.layers[7])).flatMap(q => q.holes));
      expect(issues(p)).toEqual([]);
      expect(Math.min(h.x, h.y)).toBeGreaterThan(p.border);
    }
  });
});
describe('curved text', () => {
  const bar: Rings = rect(-50, -5, 100, 10);
  it('arches up or hangs down, and stays centred', () => {
    const up = bend(bar, 180), down = bend(bar, -180), b = bounds(up), mid = (r: Rings) => { const q = r[0].filter(([x]) => Math.abs(x) < 3); return q.reduce((s, [, y]) => s + y, 0) / q.length; };
    expect(mid(up)).toBeLessThan(0); expect(mid(down)).toBeGreaterThan(0);
    expect(b.x + b.w / 2).toBeCloseTo(0); expect(b.y + b.h / 2).toBeCloseTo(0);
  });
  it('keeps the amount of paper about the same, and straight text exactly the same', () => {
    expect(pieceArea(pieces(bend(bar, 200))[0]) / 1000).toBeCloseTo(1, 1);
    expect(bend(bar, 0)).toBe(bar);
  });
  it('never turns tall text inside out', () => {
    const tall = rect(-20, -30, 40, 60), r = bend(tall, 300);
    expect(pieces(r)).toHaveLength(1); expect(r[0].every(p => p.every(Number.isFinite))).toBe(true);
    expect(pieceArea(pieces(r)[0])).toBeGreaterThan(2000);
  });
  it('is saved with the design', () => {
    const p = stepped({ shape: flatten(SHAPES.heart), sheets: 3, step: 4, palette: 'ink' }, 'x');
    p.layers[2].items.push({ ...makeItem('Name', 'glue', rect(20, 5, 30, 5)), text: { value: 'Name', font: 'Arial', bold: false, stencil: false, size: 10, curve: 150 } });
    expect(parseProject(JSON.stringify(p)).layers[2].items[1].text!.curve).toBe(150);
    p.layers[2].items[1].text!.curve = 900; expect(() => parseProject(JSON.stringify(p))).toThrow('out of range');
  });
});
