import { describe, expect, it } from 'vitest';
import { checkLayer, loosePieces } from '../src/checks';
import { colorName, contrast } from '../src/colors';
import { rect } from '../src/geometry';
import { cutFiles, cutSize, glueNumbers } from '../src/guide';
import { fitsMachine, layerRings, makeItem, parseProject } from '../src/model';
import { addShape, glueLoose, sheetAt, textSpot } from '../src/place';
import { SHAPE_NAMES } from '../src/shapes';
import { TEMPLATES } from '../src/templates';

const errors = (p: any) => p.layers.flatMap((l: any) => checkLayer(p, l)).filter((i: any) => i.level === 'error');
describe('adding things', () => {
  for (const t of TEMPLATES) it(`${t.name}: every shape works right away`, () => {
    for (const n of SHAPE_NAMES) { const p = t.make(), l = p.layers.at(-1)!; const a = addShape(p, l.id, n); expect(errors(p), n).toEqual([]); expect(a.layer.items).toContain(a.item); }
  }, 30_000);
  it('puts text on the sheet you see in the middle', () => {
    const p = TEMPLATES[0].make(), s = textSpot(p, p.layers.at(-1)!.id);
    expect(s.layer.name).toBe('Cat'); expect(sheetAt(p, 6, 100, 190)).toBe(5);
  });
  it('says when a cut-out cuts nothing', () => {
    const p = TEMPLATES.at(-1)!.make(), l = p.layers[3]; l.items.push(makeItem('Heart', 'hole', rect(90, 90, 20, 20)));
    expect(checkLayer(p, l).map(i => i.text).join()).toContain('cuts nothing');
  });
  it('glues loose pieces to the sheet behind', () => {
    const p = TEMPLATES.at(-1)!.make(), l = p.layers[3]; l.items.push(makeItem('Dot', 'paper', rect(90, 90, 20, 20)), makeItem('Tab', 'paper', rect(0, 0, 30, 30)));
    expect(loosePieces(layerRings(p, l)).loose).toHaveLength(1);
    expect(glueLoose(p, l)).toBe(1);
    expect(errors(p)).toEqual([]); expect(l.items.map(i => i.name)).toEqual(['Tab']); expect(p.layers[0].items[0]).toMatchObject({ name: 'Dot', kind: 'glue', color: l.color });
  });
});
describe('files and names', () => {
  it('names paper colors plainly', () => {
    const n = { '#ffffff': 'white', '#000000': 'black', '#ff0000': 'red', '#1f2b50': 'dark blue', '#8a5633': 'brown', '#7b2f3d': 'dark red', '#2e7d32': 'green', '#888888': 'gray', '#e59a9a': 'pink' };
    for (const [c, name] of Object.entries(n)) expect(colorName(c), c).toBe(name);
    expect(contrast('#ffffff')).not.toBe('#ffffff'); expect(contrast('#101010')).toBe('#ffffff');
  });
  it('packs small pieces and keeps every number', () => {
    const p = TEMPLATES[0].make(), loose = cutFiles(p); p.pack = true;
    const f = cutFiles(p), nos = new Set(f.flatMap(x => x.parts.map(q => q.no)));
    expect([...nos].sort((a, b) => a - b)).toEqual([...glueNumbers(p).values()]);
    expect(f.length).toBeLessThan(loose.length);
    for (const x of f) { expect(x.shapes).toHaveLength(1); const b = cutSize(x); expect(b.w <= x.w + 0.01 && b.h <= x.h + 0.01).toBe(true); }
  });
  it('knows what each machine can cut, in either direction', () => {
    const p = TEMPLATES[0].make(); expect(fitsMachine(p, 290, 290)).toBe(true); expect(fitsMachine(p, 400, 200)).toBe(false);
    p.machine = 'cricut24'; expect(fitsMachine(p, 400, 200)).toBe(true);
    expect(parseProject(JSON.stringify({ ...p, pack: true }))).toMatchObject({ machine: 'cricut24', pack: true });
    expect(parseProject(JSON.stringify({ ...p, machine: '<b>' })).machine).toBeUndefined();
    expect(() => parseProject('nope')).toThrow('not a Shadowstack');
  });
});
