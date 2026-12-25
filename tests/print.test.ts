import { describe, expect, it } from 'vitest';
import { checkLayer, checkProject } from '../src/checks';
import { exportFiles } from '../src/exporter';
import { bounds, pieces, rect } from '../src/geometry';
import { cutFiles, guideHtml } from '../src/guide';
import { blank, layerRings, makeItem, parseProject, resize, sheet, uid } from '../src/model';
import { withDpi } from '../src/print';
import { patches, printedProject, snap } from '../src/regions';
import { TEMPLATES } from '../src/templates';

const W = 200, H = 200, src = 'data:image/png;base64,iVBORw0KGgo=', pic = { src, x: 0, y: 0, w: 201.6, h: 201.6 };
const disc = (cx: number, cy: number, r: number, to: number, on = new Uint8Array(W * H)) => on.map((v, i) => (((i % W) - cx) ** 2 + (((i / W) | 0) - cy) ** 2 < r * r ? to : v));
const all = (p: any) => [...checkProject(p), ...p.layers.flatMap((l: any) => checkLayer(p, l))];
const make = () => printedProject(blank(), disc(100, 100, 25, 2, disc(100, 100, 50, 1)), W, H, pic, 'Art', { frame: '#24424f', margin: 0.4 });

describe('image mode', () => {
  it('stacks a full picture, raised cut-outs and a frame', () => {
    const p = make();
    expect(p.layers.map(l => l.name)).toEqual(['Background', 'Cut-out', 'Cut-out 2', 'Frame'].map((n, i) => (i === 1 ? 'Cut-out 1' : n)));
    expect(bounds(layerRings(p, p.layers[1])).w).toBeCloseTo(101.5, -1); expect(bounds(layerRings(p, p.layers[2])).w).toBeLessThan(55);
    expect(all(p)).toEqual([]);
  });
  it('prints the sheets with the picture and cuts the frame from paper', () => {
    const p = make();
    expect(cutFiles(p).map(f => f.file)).toEqual(['01-background.png', '02-cut-out-1.png', '03-cut-out-2.png', '04-frame.svg']);
    expect(Object.keys(exportFiles(p))).not.toContain('01-background.png'); expect(Object.keys(exportFiles(p))).toContain('04-frame.svg');
    const g = guideHtml(p);
    expect(g).toContain('Print and cut'); expect(g).toContain('Stick foam squares'); expect(g.match(/goes on the pale area/g)).toHaveLength(2); expect(g).toContain('<b>3 on top of each other</b>'); expect(g).not.toContain('<!--');
  });
  it('can print any design, with its glue-ons in place', () => {
    const p = TEMPLATES[0].make(); p.print = true;
    expect(cutFiles(p).every(f => f.file.endsWith('.png'))).toBe(true); expect(cutFiles(p)).toHaveLength(p.layers.length);
    const g = guideHtml(p); expect(g).not.toMatch(/Glue on piece|Craft glue/); expect(g).not.toContain('01-glow.svg');
    expect(checkProject(p).map(i => i.type)).toEqual(['print']);
    resize(p, 186, 186); expect(checkProject(p).filter(i => i.type === 'print')).toEqual([]);
  });
  it('finds separate pieces with nothing behind them', () => {
    const p = TEMPLATES.at(-1)!.make(); p.layers.push({ id: uid(), name: 'Float', color: '#ffffff', solid: false, free: true, items: [makeItem('Dot', 'paper', rect(90, 90, 20, 20))] });
    expect(checkLayer(p, p.layers.at(-1)!)).toEqual([]); expect(checkProject(p).map(i => i.type)).toContain('unbacked');
    p.layers.at(-2)!.solid = true; expect(checkProject(p)).toEqual([]);
  });
  it('keeps shapes on the picture when the frame changes', () => {
    const p = make(), a = bounds(layerRings(p, p.layers[1])), s = sheet(p); resize(p, 150, 250);
    const b = bounds(layerRings(p, p.layers[1])), t = sheet(p);
    expect(b.x / t.w).toBeCloseTo(a.x / s.w, 3); expect(b.h / t.h).toBeCloseTo(a.h / s.h, 3); expect(p.picture!.w / t.w).toBeCloseTo(pic.w / s.w, 3);
  });
  it('saves and reads the picture, and refuses anything else', () => {
    const p = parseProject(JSON.stringify(make())); expect(p.picture).toEqual(pic); expect(p.layers[1]).toMatchObject({ free: true, photo: true });
    for (const bad of ['https://example.com/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA"><script>', 5]) expect(parseProject(JSON.stringify({ ...make(), picture: { ...pic, src: bad } })).picture).toBeUndefined();
  });
  it('snaps a rough outline to the edges in the picture', () => {
    const data = new Uint8ClampedArray(W * H * 4).fill(255), truth = disc(100, 100, 50, 1);
    truth.forEach((v, i) => { if (v) data.set([40, 60, 120, 255], i * 4); });
    const p = patches({ data, width: W, height: H }, 400), rough = disc(102, 98, 52, 1), diff = (a: Uint8Array) => a.reduce((n, v, i) => n + (v !== truth[i] ? 1 : 0), 0);
    expect(diff(snap(rough, p, true))).toBeLessThan(diff(rough) / 4); expect(snap(rough, null)).toBe(rough);
    const across = disc(100, 112, 56, 1), cut = snap(across, p, true); expect(truth.reduce((n, v, i) => n + (v && across[i] && !cut[i] ? 1 : 0), 0)).toBeLessThan(80);
    const loose = disc(108, 106, 66, 1); expect(diff(snap(loose, p, true))).toBeLessThan(diff(loose) / 10);
  });
  it('drops crumbs left by a thin neck but keeps small marks', () => {
    const count = (l: Uint8Array) => pieces(layerRings(printedProject(blank(), l, W, H, pic, 'Art', { frame: null, margin: 0.4 }), printedProject(blank(), l, W, H, pic, 'Art', { frame: null, margin: 0.4 }).layers[1])).length;
    const two = () => disc(160, 90, 5, 1, disc(90, 90, 40, 1)), neck = two(); for (let x = 125; x < 160; x++) for (const y of [89, 90, 91]) neck[y * W + x] = 1;
    expect(count(two())).toBe(2); expect(count(neck)).toBe(1);
  });
  it('writes the print size into a PNG', () => {
    const b = withDpi(new Uint8Array(40), 300), v = new DataView(b.buffer);
    expect(b).toHaveLength(61); expect(String.fromCharCode(...b.slice(37, 41))).toBe('pHYs'); expect(v.getUint32(41)).toBe(11811);
  });
});
