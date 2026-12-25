import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Drawing, Paint } from '../src/exact';
import { bounds } from '../src/geometry';
import { readSheets, sheetsToProject, unpack } from '../src/layered';
import { blank, layerRings } from '../src/model';
import { loosePieces } from '../src/checks';

const ring = (x: number, y: number, s: number, b: number) => `M${x} ${y}h${s}v${s}h${-s}ZM${x + b} ${y + b}v${s - 2 * b}h${s - 2 * b}v${-(s - 2 * b)}Z`;
const square = (x: number, y: number, s: number) => `M${x} ${y}h${s}v${s}h${-s}Z`;
const paint = (d: string, color: string, more: Partial<Paint> = {}): Paint => ({ d, chain: [], color, ...more });
const draw = (paints: Paint[], groups?: string[]): Drawing => ({ paints, why: [], view: { x: 0, y: 0, w: 100, h: 100 }, ...(groups ? { groups } : {}) });

describe('designs in layers', () => {
  it('makes one sheet per group and keeps the border of the design', () => {
    const { sheets, apart } = readSheets([{ name: 'a.svg', drawing: draw([paint(square(0, 0, 100), '#ffeeaa', { group: 0 }), paint(ring(0, 0, 100, 12), '#3355aa', { group: 1 }), paint(ring(0, 0, 100, 6), '#112233', { group: 2 })], ['Back', 'Middle', 'Front']) }]);
    expect(sheets.map(s => s.name)).toEqual(['Back', 'Middle', 'Front']);
    expect(apart).toBe(false);
    const p = sheetsToProject(blank(), sheets, 'Test', { center: false, match: true });
    expect(p.layers[0].solid).toBe(true);
    expect(p.layers.some(l => l.free)).toBe(false);
    // The narrowest border is 6% of the sheet, so the wider opening stays open.
    expect(p.border).toBeLessThanOrEqual(0.06 * (p.width - p.gap) + 0.01);
    expect(p.border).toBeGreaterThan(0.045 * p.width);
    for (const l of p.layers) expect(loosePieces(layerRings(p, l)).loose.length).toBe(0);
  });
  it('puts the fullest sheet at the back, whichever way the file counts', () => {
    const { sheets } = readSheets([{ name: 'a.svg', drawing: draw([paint(ring(0, 0, 100, 6), '#112233', { group: 0 }), paint(square(0, 0, 100), '#ffeeaa', { group: 1 })], ['Front', 'Back']) }]);
    expect(sheets.map(s => s.name)).toEqual(['Back', 'Front']);
  });
  it('is not fooled by small pieces listed before the back sheet', () => {
    const { sheets } = readSheets([{ name: 'a.svg', drawing: draw([paint(square(40, 40, 9), '#ffcc00', { group: 0 }), paint(square(0, 0, 100), '#ffeeaa', { group: 1 }), paint(ring(0, 0, 100, 9), '#3355aa', { group: 2 }), paint(ring(0, 0, 100, 6), '#112233', { group: 3 })], ['Sun', 'Sky', 'Hills', 'Front']) }]);
    expect(sheets.map(s => s.name)).toEqual(['Sun', 'Sky', 'Hills', 'Front']);
  });
  it('stacks sheets that lie side by side', () => {
    const { sheets, apart } = readSheets([{ name: 'a.svg', drawing: { ...draw([paint(square(0, 0, 100), '#ffeeaa', { group: 0 }), paint(ring(120, 0, 100, 8), '#3355aa', { group: 1 })], ['One', 'Two']), view: { x: 0, y: 0, w: 220, h: 100 } } }]);
    expect(apart).toBe(true);
    const p = sheetsToProject(blank(), sheets, 'Test', { center: true, match: true }), a = bounds(layerRings(p, p.layers[0])), b = bounds(layerRings(p, p.layers[1]));
    expect(a.x).toBeCloseTo(b.x, 1); expect(a.w).toBeCloseTo(b.w, 1);
    expect(p.width).toBeCloseTo(p.height, 1);
  });
  it('reads cut lines as the edge of the paper and gives them colors', () => {
    const line = { line: { width: 0.1, join: 'miter', cap: 'butt' } }, file = (d: string) => draw([paint(d, '#000000', line)]);
    const { sheets } = readSheets([{ name: '01-back.svg', drawing: file(square(0, 0, 100)) }, { name: '02-front_trees.svg', drawing: file(square(0, 0, 100) + square(20, 20, 60)) }]);
    expect(sheets.map(s => s.name)).toEqual(['Back', 'Front trees']);
    expect(sheets[0].color).not.toBe(sheets[1].color);
    expect(sheets[1].rings.length).toBe(2);
  });
  it('gives the frame the proportions of the design only when asked', () => {
    const tall = readSheets([{ name: 'a.svg', drawing: draw([paint('M0 0H50V100H0Z', '#ffeeaa', { group: 0 }), paint('M0 0H50V100H0ZM8 8V92H42V8Z', '#3355aa', { group: 1 })], ['A', 'B']) }]).sheets, f = blank();
    const a = sheetsToProject(f, tall, 'T', { center: false, match: true }), b = sheetsToProject(f, tall, 'T', { center: false, match: false });
    expect((a.width - a.gap) / (a.height - a.gap)).toBeCloseTo(0.5, 2);
    expect(b.width).toBe(f.width);
  });
  it('opens a zip in number order and skips what is not a sheet', async () => {
    const z = zipSync({ 'x/10-front.svg': strToU8('<svg/>'), 'x/2-back.svg': strToU8('<svg/>'), 'size-check.svg': strToU8('<svg/>'), '__MACOSX/2-back.svg': strToU8(''), 'read.txt': strToU8('') });
    expect((await unpack([new File([z as BlobPart], 'design.zip')])).map(f => f.name)).toEqual(['2-back.svg', '10-front.svg']);
  });
});
