import { describe, expect, it } from 'vitest';
import { checkLayer, checkProject } from '../src/checks';
import { exportFiles } from '../src/exporter';
import { parseProject } from '../src/model';
import { TEMPLATES } from '../src/templates';

describe('ready-made designs', () => {
  it('have their own names and ids', () => { for (const k of ['id', 'name'] as const) expect(new Set(TEMPLATES.map(t => t[k])).size).toBe(TEMPLATES.length); });
  for (const t of TEMPLATES) it(`${t.name}: ready to cut`, () => {
    const p = t.make();
    expect([...checkProject(p), ...p.layers.flatMap(l => checkLayer(p, l))].map(i => i.text)).toEqual([]);
    expect(parseProject(JSON.stringify(p)).layers).toHaveLength(p.layers.length);
    for (const s of Object.values(exportFiles(p))) expect(String(s)).not.toMatch(/NaN|undefined|Infinity/);
  });
});
