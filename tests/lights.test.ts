import { describe, expect, it } from 'vitest';
import { checkLayer, checkProject } from '../src/checks';
import { exportFiles } from '../src/exporter';
import { bounds, pieces } from '../src/geometry';
import { backPanel, buildDepth, checkLights, fitSpacer, glowMap, glowPoints, lightFrame, lightSpace, makePart, PART_KINDS, route, routeLength, SETUPS, vellumFirst, wall } from '../src/lights';
import { parseProject, resize, sheet, stackDepth } from '../src/model';
import { TEMPLATES } from '../src/templates';

const lit = (id: string, t = 1) => { const p = TEMPLATES[t].make(); p.lights = SETUPS.find(s => s.id === id)!.make(p); return p; };
const said = (p: any) => checkLights(p).map(i => i.text).join();
describe('lights', () => {
  for (const s of SETUPS) it(`${s.name}: ready to use apart from the depth`, () => {
    const p = lit(s.id); expect(checkLights(p)).toEqual([]);
    expect(buildDepth(p)).toBeGreaterThan(stackDepth(p) + 10);
    p.depth = 80; expect(checkProject(p)).toEqual([]);
  });
  it('explains a frame that is too shallow, and finds spacers that fit', () => {
    const p = lit('usb'); expect(checkProject(p)[0].text).toContain('for lights');
    const s = fitSpacer(p); expect(s).toBeGreaterThan(0); p.spacer = s; expect(checkProject(p)).toEqual([]);
    expect(fitSpacer(lit('puck'))).toBe(0);
  });
  it('hides the frame and strip behind the paper border, with a way out for the wire', () => {
    const p = lit('usb'), f = lightFrame(p), { w, h } = sheet(p);
    expect(wall(p) + 2).toBeLessThan(p.border);
    expect(bounds(f)).toMatchObject({ w, h }); expect(pieces(f)).toHaveLength(1); expect(pieces(f)[0].holes).toHaveLength(0);
    p.lights!.exit = 'none'; expect(pieces(lightFrame(p))[0].holes).toHaveLength(1);
    expect(said(p)).toContain('no way out');
  });
  it('finds parts that overlap, stick out, lack power or show', () => {
    const p = lit('fairy'), L = p.lights!;
    L.parts.push(makePart(p, 'switch')); expect(said(p)).toContain('overlap');
    L.parts = [makePart(p, 'puck', 5, 5)]; expect(said(p)).toContain('does not fit');
    L.parts = [makePart(p, 'strip')]; expect(said(p)).toContain('no power');
    const q = TEMPLATES[1].make(); q.layers.splice(0, 2); q.lights = { parts: [makePart(q, 'board', 100, 40)], space: 0, diffuser: false, exit: 'none' };
    expect(said(q)).toContain('can be seen');
  });
  it('spaces the lights evenly and glows more near them', () => {
    const p = lit('usb'), pts = glowPoints(p, p.lights!.parts[0]);
    expect(Math.abs(pts.length - routeLength(route(p, 'strip')) / 17)).toBeLessThan(2);
    const m = glowMap(p, 20, 20), at = (x: number, y: number) => m[(y * 20 + x) * 3];
    expect(at(1, 10)).toBeGreaterThan(at(10, 10)); expect(Math.max(...m)).toBeLessThanOrEqual(1); expect(Math.min(...m)).toBeGreaterThan(0);
  });
  it('uses the plain first sheet to spread the light, or adds one', () => {
    const p = lit('usb'); expect(vellumFirst(p)).toBe(true); expect(Object.keys(exportFiles(p))).not.toContain('light-spreader.svg');
    p.layers.shift(); expect(vellumFirst(p)).toBe(false); expect(Object.keys(exportFiles(p))).toEqual(expect.arrayContaining(['light-spreader.svg', 'light-frame.svg', 'back-panel.svg']));
  });
  it('saves and reads every part, and ignores nonsense', () => {
    const p = lit('usb'); p.lights!.parts = PART_KINDS.map(k => makePart(p, k));
    const q = parseProject(JSON.stringify(p)); expect(q.lights!.parts.map(x => x.kind)).toEqual(PART_KINDS); expect(q.lights!.space).toBe(12);
    expect(parseProject(JSON.stringify({ ...p, lights: 'x' })).lights).toBeUndefined();
    expect(parseProject(JSON.stringify({ ...p, lights: { parts: [null, { kind: 'toString' }, { kind: 'puck', x: 'a', w: 1e9, color: '"><b>' }], space: -5 } })).lights).toMatchObject({ parts: [{ kind: 'puck', x: 0, w: 500, color: '#ffd9a0' }], space: 0, exit: 'none' });
    expect(parseProject(JSON.stringify(TEMPLATES[0].make())).lights).toBeUndefined();
    const y = p.lights!.parts[2].y; resize(p, 254, 254); expect(p.lights!.parts[2].y).toBeGreaterThan(y); expect(p.lights!.parts[2].w).toBe(76);
    expect(pieces(backPanel(p))).toHaveLength(1); expect(checkLayer(p, p.layers[1])).toEqual([]); expect(lightSpace(p)).toBe(50);
  });
});
