import { describe, expect, it } from 'vitest';
import { checkProject } from '../src/checks';
import { exportFiles } from '../src/exporter';
import { canFrame, framePages, frameSizes, hasFrame } from '../src/frame';
import { bounds, pieces } from '../src/geometry';
import { cutFiles, guideHtml } from '../src/guide';
import { buildDepth } from '../src/lights';
import { fitsMachine, FRAMES, parseProject } from '../src/model';
import { TEMPLATES } from '../src/templates';

const fox = () => TEMPLATES.find(t => t.id === 'fox')!.make();
describe('folded frame', () => {
  it('has four sides, each in one piece, that fit the machine in every frame size sold', () => {
    for (const [a, b] of FRAMES) {
      const p = { ...fox(), width: a * 25.4, height: b * 25.4, border: Math.min(10, a * 1.6) };
      if (!canFrame(p)) { expect(Math.max(a, b), `${a}x${b}`).toBeGreaterThan(10); continue; }
      const pages = framePages(p);
      expect(pages.reduce((s, q) => s + q.sides, 0)).toBe(4);
      for (const q of pages) {
        const box = bounds(q.rings);
        expect(pieces(q.rings)).toHaveLength(q.sides);
        expect(fitsMachine(p, q.w, q.h)).toBe(true);
        expect(box.x).toBeCloseTo(0); expect(box.y).toBeCloseTo(0); expect(box.w).toBeCloseTo(q.w); expect(box.h).toBeCloseTo(q.h);
      }
    }
    expect(canFrame({ ...fox(), width: 304.8, height: 304.8, machine: 'cricut24' })).toBe(true);
  });
  it('cuts both ends of every side the same, and opposite sides alike', () => {
    const p = fox(), { face, wall, back } = frameSizes(p), [page] = framePages(p), outlines = pieces(page.rings).map(q => q.outer).sort((u, v) => bounds([u]).y - bounds([v]).y);
    const key = (r: [number, number][], flip = false) => { const b = bounds([r]); return r.map(([x, y]) => [(flip ? b.x + b.w - x : x - b.x).toFixed(1), (y - b.y).toFixed(1)].join()).sort().join(' '); };
    for (const r of outlines) expect(key(r, true)).toBe(key(r));
    expect(key(outlines[0])).toBe(key(outlines[1])); expect(key(outlines[2])).toBe(key(outlines[3]));
    // Tabs on the first two only; slanted fronts on the other two only.
    expect(outlines.map(r => Math.round(bounds([r]).w - p.width))).toEqual([20, 20, 0, 0]);
    expect(outlines.map(r => { const top = r.filter(q => Math.abs(q[1] - bounds([r]).y) < 0.01).map(q => q[0]); return +(p.width - (Math.max(...top) - Math.min(...top))).toFixed(1); })).toEqual([0, 0, 2 * face, 2 * face]);
    for (const r of outlines) expect(bounds([r]).h).toBeCloseTo(face + wall + back);
  });
  it('is deep enough for the stack, and its front covers only the border', () => {
    const p = fox(), s = frameSizes(p);
    expect(s.wall).toBeGreaterThan(buildDepth(p));
    expect(s.face).toBeLessThan(p.border);
  });
  it('is saved, exported and explained, and makes the usable depth irrelevant', () => {
    const p = fox(); p.depth = 5;
    expect(checkProject(p).some(i => i.type === 'depth')).toBe(true);
    p.frame = '#123456';
    const q = parseProject(JSON.stringify(p));
    expect(q.frame).toBe('#123456'); expect(hasFrame(q)).toBe(true);
    expect(checkProject(q).some(i => i.type === 'depth')).toBe(false);
    expect(Object.keys(exportFiles(q))).toContain('paper-frame.svg');
    expect(guideHtml(q)).toContain('Make the frame'); expect(guideHtml(q)).not.toContain('A frame at least');
    q.border = 4;
    expect(cutFiles(q).some(f => /paper-frame/.test(f.file))).toBe(false);
    expect(guideHtml(q)).toContain('A frame at least'); expect(guideHtml(q)).toContain('<h2>Finish</h2>');
  });
});
