import { inside, rect, subtract, type Pt, type Rings } from './geometry';
import { layerRings, sheet, stackDepth, type Project } from './model';

/**
 * Lights and other parts. They sit in a gap behind the paper (the light space) or outside on the back,
 * so they never collide with the artwork. Sizes are typical ones: every part varies, and people can type their own.
 */
export type Place = 'inside' | 'back';
export type PartKind = 'strip' | 'fairy' | 'puck' | 'tealight' | 'battery' | 'usb' | 'switch' | 'board' | 'magnet' | 'hanger' | 'custom';
export interface Hardware { id: string; kind: PartKind; name: string; x: number; y: number; w: number; h: number; d: number; place: Place; /** Light color. */ color?: string }
export interface Lights {
  parts: Hardware[];
  /** Depth kept free behind the paper. 0 means just enough for the parts. */
  space: number;
  /** A translucent sheet between the lights and the paper. */
  diffuser: boolean;
  /** Where the wire leaves the box. */
  exit: 'none' | 'bottom' | 'top' | 'left' | 'right';
}
interface Spec { name: string; w: number; h: number; d: number; place: Place; light?: boolean; /** Distance between light points. */ pitch?: number; note: string }
export const PARTS: Record<PartKind, Spec> = {
  strip: { name: 'LED strip around the edge', w: 8, h: 0, d: 2, place: 'inside', light: true, pitch: 17, note: 'USB (5 V) strip, 8 mm wide' },
  fairy: { name: 'Fairy lights', w: 0, h: 0, d: 5, place: 'inside', light: true, pitch: 50, note: 'Thin wire lights with a battery box' },
  puck: { name: 'Tap light', w: 76, h: 76, d: 31, place: 'inside', light: true, pitch: 0, note: 'Round battery light. Needs a deep frame.' },
  tealight: { name: 'LED tea light', w: 38, h: 38, d: 48, place: 'inside', light: true, pitch: 0, note: 'LED only, never a real candle' },
  battery: { name: 'Battery box, 3 AA', w: 70, h: 49, d: 21, place: 'back', note: 'With a switch' },
  usb: { name: 'USB cable', w: 16, h: 9, d: 9, place: 'back', note: 'To a USB charger or power bank' },
  switch: { name: 'Switch', w: 19, h: 13, d: 15, place: 'back', note: 'Rocker switch' },
  board: { name: 'Light controller', w: 21, h: 18, d: 6, place: 'inside', note: 'Small ESP32 board for color-changing strips' },
  magnet: { name: 'Magnet', w: 6.4, h: 6.4, d: 1.6, place: 'back', note: 'Holds a removable back' },
  hanger: { name: 'Sawtooth hanger', w: 41, h: 6.4, d: 2, place: 'back', note: 'To hang it on a wall' },
  custom: { name: 'Other part', w: 30, h: 30, d: 10, place: 'inside', note: 'Type its size' },
};
export const PART_KINDS = Object.keys(PARTS) as PartKind[];
/** Strips and fairy lights follow a route instead of being a box. */
export const isRoute = (k: PartKind) => k === 'strip' || k === 'fairy';
export const lightsOf = (p: Project) => p.lights?.parts.filter(h => PARTS[h.kind].light) ?? [];

const AIR = 2; // room so nothing presses on the paper
/** Common foam board, about 3/16 in. */
export const FOAM = 5;
/** Depth taken behind the first sheet, in whole layers of foam board. */
export function lightSpace(p: Project): number {
  if (!p.lights) return 0;
  const inner = p.lights.parts.filter(h => h.place === 'inside');
  // A strip stands on its edge, so its width is what takes up depth.
  return Math.ceil(Math.max(p.lights.space, ...inner.map(h => (h.kind === 'strip' ? h.w : h.d) + AIR)) / FOAM - 0.01) * FOAM;
}
/** With a plain first sheet, that sheet itself is cut from see-through paper. Otherwise the light-spreading sheet is an extra one. */
export const vellumFirst = (p: Project) => !!p.lights?.diffuser && !!p.layers[0]?.solid && !p.layers[0].items.some(i => i.kind !== 'glue');
/** Everything that has to fit in the frame. */
export const buildDepth = (p: Project) => lightSpace(p) + (p.lights?.diffuser && !vellumFirst(p) ? p.paper : 0) + stackDepth(p);

/** Wall of the light frame: hidden by the paper border, with the strip standing on its inner side. */
export const wall = (p: Project) => Math.max(4, p.border - (p.lights?.parts.some(h => h.kind === 'strip') ? PARTS.strip.d + 1 : 0));
const NOTCH = 6;
/** Hollow frame that holds the paper away from the lights, open where the wire leaves. */
export function lightFrame(p: Project): Rings {
  const { w, h } = sheet(p), t = wall(p), ring = subtract(rect(0, 0, w, h), rect(t, t, w - 2 * t, h - 2 * t)), e = p.lights?.exit ?? 'none', n = NOTCH / 2;
  const gap = e === 'bottom' ? rect(w / 2 - n, h - t - 1, NOTCH, t + 2) : e === 'top' ? rect(w / 2 - n, -1, NOTCH, t + 2) : e === 'left' ? rect(-1, h / 2 - n, t + 2, NOTCH) : e === 'right' ? rect(w - t - 1, h / 2 - n, t + 2, NOTCH) : [];
  return gap.length ? subtract(ring, gap) : ring;
}
/** Back panel with holes for the wires of parts outside, seen from the front like every other sheet. */
export function backPanel(p: Project): Rings {
  const { w, h } = sheet(p), outside = p.lights!.parts.filter(x => x.place === 'back' && (x.kind === 'battery' || x.kind === 'usb' || x.kind === 'switch'));
  const holes = outside.flatMap(x => (x.kind === 'battery' ? rect(x.x - 4, x.y - x.h / 2 - 12, 8, 8) : rect(x.x - x.w / 2, x.y - x.h / 2, x.w, x.h)));
  // Openings near the top let warm air out.
  const vents = lightsOf(p).length ? [-2, -1, 0, 1, 2].flatMap(i => rect(w / 2 + i * 14 - 4, p.border + 5, 8, 3)) : [];
  const all = [...holes, ...vents];
  return all.length ? subtract(rect(0, 0, w, h), all) : rect(0, 0, w, h);
}

/** Path of a strip or a string of lights, in sheet coordinates. */
export function route(p: Project, kind: PartKind): Pt[] {
  const { w, h } = sheet(p);
  if (kind === 'strip') { const e = wall(p) + PARTS.strip.d / 2; return [[w / 2, h - e], [e, h - e], [e, e], [w - e, e], [w - e, h - e], [w / 2, h - e]]; }
  const m = p.border + 6, rows = Math.max(2, Math.round((h - 2 * m) / 35)), out: Pt[] = [];
  for (let i = 0; i <= rows; i++) { const y = h - m - (i * (h - 2 * m)) / rows; out.push(...((i % 2 ? [[w - m, y], [m, y]] : [[m, y], [w - m, y]]) as Pt[])); }
  return out;
}
export const routeLength = (r: Pt[]) => r.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - r[i][0], q[1] - r[i][1]), 0);
/** Points where light comes from, evenly spaced along a route. */
export function glowPoints(p: Project, h: Hardware, most = 400): Pt[] {
  if (!isRoute(h.kind)) return [[h.x, h.y]];
  const r = route(p, h.kind), total = routeLength(r), step = Math.max(PARTS[h.kind].pitch!, total / most), out: Pt[] = [];
  let left = step / 2;
  for (let i = 1; i < r.length; i++) {
    const [ax, ay] = r[i - 1], [bx, by] = r[i], len = Math.hypot(bx - ax, by - ay);
    let at = left;
    for (; at < len; at += step) out.push([ax + ((bx - ax) * at) / len, ay + ((by - ay) * at) / len]);
    left = at - len;
  }
  return out;
}

export interface LightIssue { level: 'error' | 'warn'; text: string }
export function checkLights(p: Project): LightIssue[] {
  const L = p.lights;
  if (!L) return [];
  const out: LightIssue[] = [], { w, h } = sheet(p), lit = lightsOf(p), boxes = L.parts.filter(x => !isRoute(x.kind)), t = wall(p);
  const inBox = (x: Hardware) => ({ a: x.x - x.w / 2, b: x.y - x.h / 2, c: x.x + x.w / 2, d: x.y + x.h / 2 });
  for (const x of boxes) {
    const q = inBox(x), m = x.place === 'inside' ? t : 0;
    if (q.a < m - 0.01 || q.b < m - 0.01 || q.c > w - m + 0.01 || q.d > h - m + 0.01) out.push({ level: 'error', text: `“${x.name}” does not fit inside the ${x.place === 'inside' ? 'light frame' : 'back'}` });
  }
  boxes.forEach((x, i) => { const a = inBox(x); for (const y of boxes.slice(i + 1)) { const b = inBox(y); if (x.place === y.place && a.a < b.c && b.a < a.c && a.b < b.d && b.b < a.d) out.push({ level: 'error', text: `“${x.name}” and “${y.name}” overlap` }); } });
  const wired = lit.some(x => isRoute(x.kind)), power = L.parts.some(x => x.kind === 'battery' || x.kind === 'usb');
  if (wired && !power) out.push({ level: 'warn', text: 'The lights have no power yet. Add a battery box or a USB cable.' });
  if (wired && power && L.exit === 'none') out.push({ level: 'error', text: 'The wire has no way out. Choose a side for it.' });
  const first = p.layers[0];
  if (lit.length && first?.solid && !first.items.some(i => i.kind === 'hole') && !L.diffuser) out.push({ level: 'warn', text: `“${first.name}” covers the lights. Turn on the light-spreading sheet, or cut openings in it.` });
  if (!L.diffuser) for (const x of boxes) if (x.place === 'inside' && seen(p, x)) out.push({ level: 'warn', text: `“${x.name}” can be seen through the paper` });
  const near = lightSpace(p);
  for (const x of lit) if (x.kind === 'fairy' && near < 15) { out.push({ level: 'warn', text: 'You may see bright dots. More space behind the paper spreads the light.' }); break; }
  return out;
}
/** Is any of a part visible from straight ahead? */
function seen(p: Project, x: Hardware): boolean {
  const all = p.layers.map(l => layerRings(p, l));
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const a = x.x + ((i + 0.5) / 9 - 0.5) * x.w, b = x.y + ((j + 0.5) / 9 - 0.5) * x.h;
    if (!all.some(r => inside(r, a, b))) return true;
  }
  return false;
}

const uid = () => Math.random().toString(36).slice(2, 10);
export function makePart(p: Project, kind: PartKind, x?: number, y?: number): Hardware {
  const s = PARTS[kind], { w, h } = sheet(p);
  return { id: uid(), kind, name: s.name, x: x ?? w / 2, y: y ?? h / 2, w: s.w, h: s.h, d: s.d, place: s.place, ...(s.light ? { color: '#ffd9a0' } : {}) };
}
/** Ready-made setups. Each replaces the lights that are there now. */
export const SETUPS: { id: string; name: string; text: string; make: (p: Project) => Lights }[] = [
  { id: 'usb', name: 'USB glow', text: 'A strip hidden around the edge. Even light, plugs into a USB charger.', make: p => ({ parts: [makePart(p, 'strip'), makePart(p, 'usb', sheet(p).w / 2, sheet(p).h - p.border - 12)], space: 12, diffuser: true, exit: 'bottom' }) },
  { id: 'fairy', name: 'Fairy lights', text: 'The easiest one. A string of tiny lights with batteries on the back.', make: p => ({ parts: [makePart(p, 'fairy'), makePart(p, 'battery')], space: 15, diffuser: true, exit: 'bottom' }) },
  { id: 'puck', name: 'Tap light', text: 'One round battery light in the middle. No wires, but it needs a deep frame.', make: p => ({ parts: [makePart(p, 'puck')], space: 38, diffuser: true, exit: 'none' }) },
];

/** Sheets of foam board needed for the light frame. */
export const frameCopies = (p: Project) => Math.max(1, Math.ceil(lightSpace(p) / FOAM - 0.05));
/** Thickest common foam tape that makes everything fit, or 0 when only a deeper frame helps. */
export const fitSpacer = (p: Project) => [3.2, 3, 2, 1.6, 1].find(s => s < p.spacer && buildDepth({ ...p, spacer: s }) <= p.depth) ?? 0;
/** Rough brightness on the sheet in front of the lights, as red, green and blue from 0 to 1. A guide to where it glows, not a measurement. */
export function glowMap(p: Project, nx: number, ny: number): Float32Array {
  const { w, h } = sheet(p), out = new Float32Array(nx * ny * 3), z = Math.max(4, lightSpace(p)) ** 2;
  for (const part of lightsOf(p)) {
    const c = part.color ?? '#ffd9a0', rgb = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255), pts = glowPoints(p, part, 120);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = ((i + 0.5) / nx) * w, y = ((j + 0.5) / ny) * h;
      let s = 0;
      for (const q of pts) { const r = (x - q[0]) ** 2 + (y - q[1]) ** 2; s += (z / (r + z)) ** 1.2; }
      for (let k = 0; k < 3; k++) out[(j * nx + i) * 3 + k] += s * rgb[k];
    }
  }
  let top = 0, sum = 0;
  for (const v of out) { top = Math.max(top, v); sum += v; }
  // Light bounces around inside the box, which fills the dark parts.
  if (top) for (let i = 0; i < out.length; i++) out[i] = Math.min(1, (0.75 * out[i]) / top + (0.45 * sum) / out.length / top);
  return out;
}

const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : or);
/** Reads lights from an untrusted project file. */
export function readLights(v: any): Lights | undefined {
  if (!v || !Array.isArray(v.parts)) return undefined;
  return {
    parts: v.parts.slice(0, 20).filter((x: any) => x && Object.hasOwn(PARTS, x.kind)).map((x: any): Hardware => {
      const s = PARTS[x.kind as PartKind];
      return {
        id: uid(), kind: x.kind, name: String(x.name ?? s.name).slice(0, 60), x: num(x.x, 0, 1500, 0), y: num(x.y, 0, 1500, 0), w: num(x.w, 0, 500, s.w), h: num(x.h, 0, 500, s.h), d: num(x.d, 0.5, 200, s.d),
        place: x.place === 'back' ? 'back' : 'inside', ...(s.light ? { color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : '#ffd9a0' } : {}),
      };
    }),
    space: num(v.space, 0, 200, 0), diffuser: v.diffuser === true, exit: ['bottom', 'top', 'left', 'right'].includes(v.exit) ? v.exit : 'none',
  };
}
