import { readLights, type Lights } from './lights';
import type { TextSpec } from './text';
import { bounds, clean, intersect, mapPts, rect, subtract, union, type Rings } from './geometry';

/** paper adds to the sheet, hole cuts it, glue is a separate piece stuck on top, bridge holds a loose piece. */
export type Kind = 'paper' | 'hole' | 'glue' | 'bridge';
export interface Item { id: string; name: string; kind: Kind; color: string; rings: Rings; x: number; y: number; sx: number; sy: number; rot: number; /** Kept so the words can be changed later. */ text?: TextSpec }
export interface Layer {
  id: string; name: string; color: string; solid: boolean; items: Item[];
  /** Separate pieces on foam squares, without the border that holds other sheets. */
  free?: boolean;
  /** Printed with the project's picture. */
  photo?: boolean;
}
/** A picture and where it lies on the sheets (mm). */
export interface Picture { src: string; x: number; y: number; w: number; h: number }
export interface Project {
  version: 1; name: string; unit: 'in' | 'mm';
  /** Inside size of the frame. */
  width: number; height: number; depth: number;
  /** Total slack so the sheets slide in. */
  gap: number; border: number; spacer: number; paper: number; minWidth: number;
  /** Cutting machine, for the largest sheet it takes. */
  machine?: string;
  /** Cut small glue-on pieces from leftover paper. */
  pack?: boolean;
  /** Spacers with a cut file: rings from thick card, or strips folded from cardstock. Without it, foam tape. */
  spacers?: 'frame' | 'fold';
  /** Color of a frame folded from cardstock. Without it, the design goes in a bought frame. */
  frame?: string;
  lights?: Lights;
  /** Print every sheet in color instead of cutting it from colored paper. */
  print?: boolean;
  picture?: Picture;
  /** Back to front. */
  layers: Layer[];
}
/** Largest cut in millimetres. The first one is the default. */
export const MACHINES: { id: string; name: string; w: number; h: number }[] = [
  { id: 'cricut', name: 'Cricut Explore/Maker, 12×12', w: 292.1, h: 292.1 },
  { id: 'cricut24', name: 'Cricut Explore/Maker, 12×24', w: 292.1, h: 596.9 },
  { id: 'joyxtra', name: 'Cricut Joy Xtra', w: 209.5, h: 298.4 },
  { id: 'joy', name: 'Cricut Joy', w: 101.6, h: 279.4 },
  { id: 'cameo', name: 'Silhouette Cameo, 12×12', w: 304.8, h: 304.8 },
  { id: 'portrait', name: 'Silhouette Portrait', w: 215.9, h: 304.8 },
  { id: 'brother', name: 'Brother ScanNCut, 12×12', w: 297.1, h: 297.1 },
  { id: 'other', name: 'Other, or cut by hand', w: Infinity, h: Infinity },
];
/** Frame sizes shops sell, in inches. */
export const FRAMES: [number, number][] = [[4, 4], [4, 6], [5, 5], [5, 7], [6, 6], [8, 8], [8, 10], [9, 9], [10, 10], [11, 14], [12, 12]];
export const machine = (p: Project) => MACHINES.find(m => m.id === p.machine) ?? MACHINES[0];
export const fitsMachine = (p: Project, w: number, h: number) => { const m = machine(p); return (w <= m.w && h <= m.h) || (h <= m.w && w <= m.h); };
/** Whether a sheet is printed rather than cut from colored paper. */
export const isPrinted = (p: Project, l: Layer) => !!p.print || (!!l.photo && !!p.picture);
export const uid = () => Math.random().toString(36).slice(2, 10);
export const sheet = (p: Project) => ({ w: p.width - p.gap, h: p.height - p.gap });
export const stackDepth = (p: Project) => p.layers.length * p.paper + Math.max(0, p.layers.length - 1) * p.spacer;
export const blank = (): Project => ({
  version: 1, name: 'My shadow box', unit: 'in', width: 203.2, height: 203.2, depth: 25.4, gap: 1.6, border: 10, spacer: 3.2, paper: 0.3, minWidth: 1.6, layers: [],
});

/** Build an item from rings in sheet coordinates; stored centred on its own origin. */
export function makeItem(name: string, kind: Kind, rings: Rings, color = '#ffffff'): Item {
  const b = bounds(rings), x = b.x + b.w / 2, y = b.y + b.h / 2;
  return { id: uid(), name, kind, color, rings: mapPts(rings, p => [p[0] - x, p[1] - y]), x, y, sx: 1, sy: 1, rot: 0 };
}
export function itemRings(i: Item): Rings {
  const a = (i.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return clean(mapPts(i.rings, ([px, py]) => { const x = px * i.sx, y = py * i.sy; return [i.x + x * c - y * s, i.y + x * s + y * c]; }));
}
const of = (l: Layer, k: Kind) => l.items.filter(i => i.kind === k).flatMap(itemRings);

const ids = new WeakMap<Rings, number>(), cache = new WeakMap<Layer, { key: string; rings: Rings }>();
let count = 0;
const idOf = (r: Rings) => { let n = ids.get(r); if (!n) ids.set(r, (n = ++count)); return n; };
/** Changes whenever the shape of a sheet does. */
export const shapeKey = (p: Project, l: Layer, glue: boolean) =>
  [p.width, p.height, p.gap, p.border, l.solid, l.free, ...l.items.filter(i => glue || i.kind !== 'glue').map(i => [i.kind, idOf(i.rings), i.x, i.y, i.sx, i.sy, i.rot].join())].join('|');
/** The actual shape of one sheet of paper. Remembered until something that affects it changes. */
export function layerRings(p: Project, l: Layer): Rings {
  const key = shapeKey(p, l, false);
  const old = cache.get(l);
  if (old?.key === key) return old.rings;
  const rings = buildRings(p, l);
  cache.set(l, { key, rings });
  return rings;
}
function buildRings(p: Project, l: Layer): Rings {
  const { w, h } = sheet(p), full = rect(0, 0, w, h), b = p.border;
  const base = l.free ? [] : l.solid || w <= 2 * b || h <= 2 * b ? full : subtract(full, rect(b, b, w - 2 * b, h - 2 * b));
  return intersect(union(subtract(union(base, of(l, 'paper')), of(l, 'hole')), of(l, 'bridge')), full);
}
export const glueRings = (p: Project, i: Item) => { const { w, h } = sheet(p); return intersect(itemRings(i), rect(0, 0, w, h)); };

/** Change the frame size, keeping the composition. Full-width pieces stretch; the rest keep their proportions. */
export function resize(p: Project, width: number, height: number) {
  const a = sheet(p);
  p.width = width; p.height = height;
  const b = sheet(p), rx = b.w / a.w, ry = b.h / a.h, k = Math.min(rx, ry);
  for (const x of p.lights?.parts ?? []) { x.x *= rx; x.y *= ry; }
  // Shapes cut out of a picture have to stay on top of it, so everything stretches together.
  if (p.picture) p.picture = { ...p.picture, x: p.picture.x * rx, y: p.picture.y * ry, w: p.picture.w * rx, h: p.picture.h * ry };
  for (const l of p.layers) for (const i of l.items) {
    const wide = !!l.photo || i.rot === 0 && bounds(i.rings).w * Math.abs(i.sx) > a.w * 0.9;
    i.x *= rx; i.y *= ry; i.sx *= wide ? rx : k; i.sy *= wide ? ry : k;
  }
}

const num = (v: unknown, lo: number, hi: number) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new Error('This project file has a value that is out of range.');
  return v;
};
export const color = (v: unknown, fallback = '#ffffff') => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);

function readPicture(v: any): Picture | undefined {
  if (typeof v?.src !== 'string' || v.src.length > 2e7 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v.src)) return undefined;
  return { src: v.src, x: num(v.x, -5000, 5000), y: num(v.y, -5000, 5000), w: num(v.w, 1, 10000), h: num(v.h, 1, 10000) };
}
/** Rebuild a project from untrusted JSON, keeping only known, valid fields. */
export function parseProject(text: string): Project {
  let j: any = null;
  try { j = JSON.parse(text); } catch { /* reported below */ }
  if (j?.version !== 1 || !Array.isArray(j.layers) || !j.layers.length || j.layers.length > 30) throw new Error('This is not a Shadowstack project file.');
  return {
    version: 1, name: String(j.name ?? 'Shadow box').slice(0, 80), unit: j.unit === 'mm' ? 'mm' : 'in',
    width: num(j.width, 40, 1500), height: num(j.height, 40, 1500), depth: num(j.depth, 1, 300), gap: num(j.gap, 0, 20),
    border: num(j.border, 0, 200), spacer: num(j.spacer, 0, 50), paper: num(j.paper, 0.05, 5), minWidth: num(j.minWidth, 0.2, 20),
    ...(MACHINES.some(m => m.id === j.machine) ? { machine: j.machine } : {}), ...(j.pack === true ? { pack: true } : {}), ...(j.spacers === 'frame' || j.spacers === 'fold' ? { spacers: j.spacers } : {}), ...(j.frame ? { frame: color(j.frame) } : {}), ...(readLights(j.lights) ? { lights: readLights(j.lights) } : {}), ...(j.print === true ? { print: true } : {}), ...(readPicture(j.picture) ? { picture: readPicture(j.picture) } : {}),
    layers: j.layers.map((l: any): Layer => ({
      id: uid(), name: String(l.name ?? 'Sheet').slice(0, 60), color: color(l.color), solid: !!l.solid, ...(l.free === true ? { free: true } : {}), ...(l.photo === true ? { photo: true } : {}),
      items: (l.items ?? []).map((i: any): Item => ({
        id: uid(), name: String(i.name ?? 'Shape').slice(0, 60), kind: ['paper', 'hole', 'glue', 'bridge'].includes(i.kind) ? i.kind : 'paper', color: color(i.color),
        rings: i.rings.map((r: any) => r.map((q: any) => [num(q[0], -1e5, 1e5), num(q[1], -1e5, 1e5)])),
        x: num(i.x, -1e5, 1e5), y: num(i.y, -1e5, 1e5), sx: num(i.sx, -1e4, 1e4), sy: num(i.sy, -1e4, 1e4), rot: num(i.rot, -3600, 3600),
        ...(typeof i.text?.value === 'string' ? { text: { value: i.text.value.slice(0, 200), font: String(i.text.font ?? 'Arial').slice(0, 80), bold: !!i.text.bold, stencil: !!i.text.stencil, size: num(i.text.size, 0.1, 1000), ...(typeof i.text.space === 'number' ? { space: num(i.text.space, 0, 1) } : {}), ...(typeof i.text.curve === 'number' ? { curve: num(i.text.curve, -300, 300) } : {}) } } : {}),
      })),
    })),
  };
}
