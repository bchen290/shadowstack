import { describe, expect, it } from 'vitest';
import { exportFiles } from '../src/exporter';
import { bounds, pieces } from '../src/geometry';
import { cutFiles, guideHtml } from '../src/guide';
import { parseProject, sheet } from '../src/model';
import { along, PALETTES, recolor, tooClose } from '../src/palettes';
import { hexLab } from '../src/picture';
import { canFold, foldPages, spacerCount, spacerFrame, spacerWidth } from '../src/spacers';
import { TEMPLATES } from '../src/templates';

const made = TEMPLATES.map(t => t.make()).filter(p => p.layers.length > 1), all = () => structuredClone(made);
describe('palettes', () => {
  it('runs from the first stop to the last', () => {
    expect(along(['#000000', '#ffffff'], 0)).toBe('#000000');
    expect(along(['#000000', '#ffffff'], 1)).toBe('#ffffff');
    expect(along(['#000000', '#808080', '#ffffff'], 0.5)).toBe('#808080');
  });
  it('gives every design light to dark sheets that can be told apart', () => {
    for (const pal of PALETTES) for (const p of all()) {
      const q = recolor(p, pal.stops), L = q.layers.map(l => hexLab(l.color)[0]);
      expect(L.every((v, i) => !i || v < L[i - 1]), `${pal.name}: ${p.name}`).toBe(true);
      expect(tooClose(q), `${pal.name}: ${p.name}`).toBe(0);
      expect(recolor(p, pal.stops, true).layers.map(l => l.color)).toEqual(q.layers.map(l => l.color).reverse());
    }
  });
  it('keeps glue-ons visible, or leaves them alone, and never touches the original', () => {
    for (const p of all()) {
      const before = JSON.stringify(p), q = recolor(p, PALETTES[0].stops), kept = recolor(p, PALETTES[0].stops, false, false);
      for (const l of q.layers) for (const i of l.items) if (i.kind === 'glue') expect(Math.abs(hexLab(i.color)[0] - hexLab(l.color)[0])).toBeGreaterThan(0.15);
      expect(kept.layers.flatMap(l => l.items.map(i => i.color))).toEqual(p.layers.flatMap(l => l.items.map(i => i.color)));
      expect(JSON.stringify(p)).toBe(before);
    }
  });
});
describe('spacers', () => {
  it('a frame is as large as the sheet and stays behind the border', () => {
    const p = all()[0], { w, h } = sheet(p), f = pieces(spacerFrame(p));
    expect(f).toHaveLength(1);
    expect(f[0].holes).toHaveLength(1);
    expect(bounds([f[0].outer])).toMatchObject({ w, h });
    expect(bounds(f[0].holes).x).toBeCloseTo(spacerWidth(p));
    expect(spacerWidth(p)).toBeLessThan(p.border);
  });
  it('folded strips cover all four sides of every gap and fit the machine', () => {
    for (const p of all()) {
      expect(canFold(p)).toBe(true);
      const pages = foldPages(p);
      expect(pages.reduce((s, q) => s + q.strips, 0)).toBe(4 * spacerCount(p));
      for (const q of pages) { expect(q.h).toBeLessThanOrEqual(292); expect(pieces(q.rings).length).toBe(q.strips); expect(bounds(q.rings).w).toBeCloseTo(q.w); }
    }
  });
  it('the choice is saved, exported and explained', () => {
    const p = all()[0];
    expect(cutFiles(p).some(f => /spacer/.test(f.file))).toBe(false);
    for (const [kind, file] of [['frame', 'spacer-frame.svg'], ['fold', 'folded-spacers-1.svg']] as const) {
      p.spacers = kind;
      const q = parseProject(JSON.stringify(p));
      expect(q.spacers).toBe(kind);
      expect(Object.keys(exportFiles(q))).toContain(file);
      expect(guideHtml(q)).toContain(file);
    }
    expect(guideHtml(p)).not.toContain('Foam tape');
    p.border = 5;
    expect(cutFiles(p).some(f => /spacer/.test(f.file))).toBe(false);
    expect(guideHtml(p)).toContain('Foam tape');
    expect(parseProject(JSON.stringify({ ...p, spacers: 'x' })).spacers).toBeUndefined();
  });
});
