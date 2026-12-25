import { strFromU8, unzipSync } from 'fflate';
import { colorName } from './colors';
import { shapeOf, TooBusy, type Drawing } from './exact';
import { bounds, clean, intersect, mapPts, pieceArea, pieces, rect, subtract, union, type Box, type Rings } from './geometry';
import { makeItem, sheet, uid, type Item, type Layer, type Project } from './model';

/** One sheet of a design that already comes in layers, in the units of its file. */
export interface Flat { name: string; color: string; rings: Rings; /** Smaller shapes in other colors, drawn on top of the sheet. */ extra: { color: string; rings: Rings }[] }
export interface LayerFile { name: string; text: string }
export interface Flats { sheets: Flat[]; /** The sheets are laid out next to each other rather than on top of each other. */ apart: boolean }

const area = (r: Rings) => pieces(r).reduce((s, p) => s + pieceArea(p), 0);
const whole = (s: Flat) => bounds([...s.rings, ...s.extra.flatMap(e => e.rings)]);
const mid = (b: Box) => [b.x + b.w / 2, b.y + b.h / 2];
const shift = (s: Flat, dx: number, dy: number): Flat => { const f = (r: Rings) => mapPts(r, ([x, y]) => [x + dx, y + dy]); return { ...s, rings: f(s.rings), extra: s.extra.map(e => ({ ...e, rings: f(e.rings) })) }; };

/** The design inside a zip that Shadowstack exported, so nothing gets lost by reading its cut files. */
export async function savedDesign(files: File[]): Promise<string | null> {
  for (const f of files) {
    if (!/\.zip$/i.test(f.name)) continue;
    try { const z = Object.values(unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: e => /\.json$/i.test(e.name) && e.originalSize < 6e7 })); if (z.length === 1) return strFromU8(z[0]); } catch { /* unpack explains it */ }
  }
  return null;
}

/** SVG files from a selection of SVG and zip files. */
export async function unpack(files: File[]): Promise<LayerFile[]> {
  const out: LayerFile[] = [];
  for (const f of files) {
    if (/\.svg$/i.test(f.name) || f.type === 'image/svg+xml') { out.push({ name: f.name, text: await f.text() }); continue; }
    if (!/\.zip$/i.test(f.name)) continue;
    let total = 0, z: Record<string, Uint8Array>;
    try { z = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: e => /\.svg$/i.test(e.name) && !/(^|\/)(__MACOSX|\.)/.test(e.name) && (total += e.originalSize) < 6e7 }); } catch { throw new Error(`${f.name} could not be unzipped.`); }
    for (const [name, data] of Object.entries(z)) out.push({ name: name.split('/').pop()!, text: strFromU8(data) });
  }
  // Shadowstack's own exports hold a test card that is not part of the design.
  return out.filter(f => !/^size-check/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Split drawings into sheets: one per file, or one per group (or color) when there is a single file. Back to front. */
export function readSheets(drawings: { name: string; drawing: Drawing }[]): Flats {
  const stop = Date.now() + 6000, sheets: Flat[] = [], many = drawings.length > 1;
  for (const { name, drawing: g } of drawings) {
    const parts = new Map<string, number[]>(), named = !many && (g.groups?.length ?? 0) > 1;
    g.paints.forEach((p, i) => { const k = many ? 'all' : named ? String(p.group) : p.color; parts.set(k, [...(parts.get(k) ?? []), i]); });
    for (const [k, ids] of parts) {
      // Cut files are often only outlines. Those outlines are the edge of the paper.
      const fills = ids.filter(i => !g.paints[i].line), use = fills.length ? fills : ids, by = new Map<string, Rings>();
      for (const i of use) {
        if (Date.now() > stop) throw new TooBusy();
        const p = g.paints[i], r = shapeOf(fills.length ? p : { ...p, line: undefined, evenodd: true }, '');
        by.set(p.color, [...(by.get(p.color) ?? []), ...r]);
      }
      const colors = [...by].map(([color, r]) => ({ color, rings: clean(r, fills.length ? 'nonzero' : 'evenodd') })).filter(c => c.rings.length).sort((a, b) => area(b.rings) - area(a.rings));
      if (!colors.length) continue;
      const v = g.view ?? { x: 0, y: 0 }, label = many ? name.replace(/\.svg$/i, '').replace(/^\d+[-_ .]*/, '').replace(/[-_]+/g, ' ') : named ? g.groups![+k] : '';
      sheets.push(shift({ name: (label || colorName(colors[0].color)).trim().slice(0, 60).replace(/^./, c => c.toUpperCase()), color: colors[0].color, rings: colors[0].rings, extra: colors.slice(1) }, -v.x, -v.y));
    }
  }
  if (sheets.length < 2) return { sheets, apart: false };
  // The back sheet has the most paper. Sellers number their sheets from either side.
  const size = sheets.map(s => area(s.rings)), most = Math.max(...size);
  if (size.findIndex(v => v > most * 0.98) > (sheets.length - 1) / 2) sheets.reverse();
  const box = sheets.map(whole), views = drawings.map(d => d.drawing.view), meet = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  let pairs = 0, off = 0;
  for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) { pairs++; if (meet(box[i], box[j]) < 0.1 * Math.min(box[i].w * box[i].h, box[j].w * box[j].h)) off++; }
  const differ = many && views.some(v => !v || Math.abs(v.w - views[0]!.w) > 0.01 * v.w || Math.abs(v.h - views[0]!.h) > 0.01 * v.h);
  // All black cut lines say nothing about paper, so give each sheet a color of its own.
  if (new Set(sheets.map(s => s.color)).size === 1) sheets.forEach((s, i) => { s.color = shade(i / (sheets.length - 1)); });
  return { sheets, apart: differ || off > pairs / 2 };
}
/** Pale at the back, dark in front. */
const shade = (t: number) => '#' + [[232, 28], [240, 52], [244, 74]].map(([a, b]) => Math.round(a + (b - a) * t).toString(16).padStart(2, '0')).join('');

/** How much of a band of this width along the edge of the sheet is paper, from 0 to 1. */
function banded(r: Rings, w: number, h: number, b: number): number {
  const ring = subtract(rect(0, 0, w, h), rect(b, b, w - 2 * b, h - 2 * b));
  return area(intersect(r, ring)) / area(ring);
}

/** Put the sheets in a frame. With match, the frame takes the proportions of the design. */
export function sheetsToProject(frame: Project, flats: Flat[], name: string, o: { center: boolean; match: boolean }): Project {
  const list = o.center ? flats.map(s => { const [x, y] = mid(whole(s)); return shift(s, -x, -y); }) : flats;
  const all = list.map(whole), x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y)), W = Math.max(...all.map(b => b.x + b.w)) - x, H = Math.max(...all.map(b => b.y + b.h)) - y;
  const p: Project = { ...frame, name, layers: [] };
  delete p.lights; delete p.picture; delete p.print;
  if (o.match) { const long = Math.max(sheet(frame).w, sheet(frame).h), k = long / Math.max(W, H); p.width = Math.max(40, W * k + p.gap); p.height = Math.max(40, H * k + p.gap); }
  const s = sheet(p), k = Math.min(s.w / W, s.h / H), ox = (s.w - W * k) / 2 - x * k, oy = (s.h - H * k) / 2 - y * k;
  const put = (r: Rings): Rings => union(mapPts(r, ([a, b]) => [a * k + ox, b * k + oy]));
  const rings = list.map(l => put(l.rings)), least = 2, holds = rings.map(r => banded(r, s.w, s.h, least) > 0.97);
  // Take over the border the design already has, so its inner edge isn't covered.
  const framed = rings.filter((_, i) => holds[i]);
  if (framed.length) { let b = Math.min(30, s.w / 5, s.h / 5); while (b > least && !framed.every(r => banded(r, s.w, s.h, b) > 0.985)) b -= 0.5; p.border = Math.max(least, b); }
  list.forEach((l, i) => {
    const full = area(rings[i]) > s.w * s.h * 0.995, back = i === 0;
    const items: Item[] = full ? [] : [makeItem('Paper', 'paper', rings[i])];
    for (const e of l.extra) items.push(makeItem(colorName(e.color).replace(/^./, c => c.toUpperCase()), 'glue', put(e.rings), e.color));
    const layer: Layer = { id: uid(), name: l.name, color: l.color, solid: full, items, ...(!holds[i] && !back ? { free: true } : {}) };
    p.layers.push(layer);
  });
  // Pieces without a border need something to stand on.
  if (!holds[0] && !p.layers[0].solid) p.layers.unshift({ id: uid(), name: 'Background', color: '#f4efe4', solid: true, items: [] });
  return p;
}
