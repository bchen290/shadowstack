import { describe, expect, it } from 'vitest';
import { checkLayer, checkProject } from '../src/checks';
import { bounds, pieceArea, pieces } from '../src/geometry';
import { layerRings } from '../src/model';
import { depth, STYLES, thin } from '../src/papercut';

const issues = (p: ReturnType<typeof depth>) => [...checkProject(p), ...p.layers.flatMap(l => checkLayer(p, l))].filter(i => i.type !== 'depth').map(i => i.text);
describe('start with depth', () => {
  it('thins points without moving the edge', () => {
    const circle = Array.from({ length: 720 }, (_, i): [number, number] => [50 * Math.cos((i * Math.PI) / 360), 50 * Math.sin((i * Math.PI) / 360)]), t = thin(circle);
    expect(t.length).toBeLessThan(150); expect(Math.abs(pieceArea({ outer: t, holes: [] }) - pieceArea({ outer: circle, holes: [] }))).toBeLessThan(10);
  });
  for (const s of STYLES) it(`${s.name}: every version holds together`, () => {
    for (let seed = 1; seed <= 12; seed++) for (const sheets of [4, 8]) expect(issues(depth({ style: s.id, sheets, palette: 'forest', seed })), `seed ${seed}, ${sheets} sheets`).toEqual([]);
  }, 60_000);
  it('fits tall, wide and small frames', () => {
    for (const s of STYLES) for (const [width, height] of [[127, 178], [279, 203], [102, 102]]) expect(issues(depth({ style: s.id, sheets: 5, palette: 'ink', seed: 3 }, { width, height, border: Math.min(10, width * 0.06) })), `${s.name} ${width}x${height}`).toEqual([]);
  });
  it('openings grow towards the front, and the same number gives the same design', () => {
    for (const s of STYLES) {
      const make = () => depth({ style: s.id, sheets: 6, palette: 'wine', seed: 7 }), p = make(), open = p.layers.slice(1).map(l => pieces(layerRings(p, l)).flatMap(q => q.holes).reduce((m, h) => Math.max(m, pieceArea({ outer: h, holes: [] })), 0));
      expect(open.every((v, i) => v > (open[i - 1] ?? 0)), s.name).toBe(true);
      expect(make().layers.map(l => l.items.map(i => i.rings))).toEqual(p.layers.map(l => l.items.map(i => i.rings)));
      expect(depth({ style: s.id, sheets: 6, palette: 'wine', seed: 8 }).layers[2].items[0].rings).not.toEqual(s.id === 'arches' ? null : p.layers[2].items[0].rings);
      expect(bounds(layerRings(p, p.layers[5])).w).toBeGreaterThan(190);
    }
  });
});
