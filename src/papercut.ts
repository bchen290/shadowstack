// Paper-cut scenes: sheets with openings that grow towards the front, so you look in through the layers.
import { bounds, flatten, mapPts, offset, pieceArea, pieces, rect, subtract, union, type Pt, type Ring, type Rings } from './geometry';
import { checkLayer } from './checks';
import { blank, makeItem, sheet, uid, type Item, type Layer, type Project } from './model';
import { along, PALETTES } from './palettes';
import { placed, SHAPES } from './shapes';

export type Style = 'rock' | 'leaves' | 'clouds' | 'arches';
export const STYLES: { id: Style; name: string; piece: string }[] = [
  { id: 'rock', name: 'Rock', piece: 'Rock' }, { id: 'leaves', name: 'Leaves', piece: 'Leaves' }, { id: 'clouds', name: 'Clouds', piece: 'Clouds' }, { id: 'arches', name: 'Arches', piece: 'Arch' },
];
const f = (v: number) => +v.toFixed(2);
const random = (seed: number) => { let s = (Math.abs(Math.round(seed)) * 7919 + 17) % 2147483647 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const turn = (cx: number, cy: number, rx: number, ry: number, a: number): Pt => { const c = Math.cos(a), s = Math.sin(a), k = (Math.abs(c) ** 2.6 + Math.abs(s) ** 2.6) ** (-1 / 2.6); return [cx + rx * k * c, cy + ry * k * s]; };
const disc = (x: number, y: number, r: number): Pt[] => Array.from({ length: 36 }, (_, i) => [x + r * Math.cos((i / 18) * Math.PI), y + r * Math.sin((i / 18) * Math.PI)]);
/** A pointed leaf from its stem at x, y. */
const leaf = (x: number, y: number, a: number, len: number, wide: number): Pt[] => { const c = Math.cos(a), s = Math.sin(a), side = (k: number) => Array.from({ length: 13 }, (_, i): Pt => { const t = i / 12, w = k * wide * Math.sin(Math.PI * t ** 0.8); return [x + c * len * t - s * w, y + s * len * t + c * w]; }); return [...side(1), ...side(-1).reverse().slice(1, -1)]; };

/** Drops points closer than `tol` mm to the line, which no blade can follow, so the app stays quick. */
export function thin(ring: Ring, tol = 0.04): Ring {
  const keep = new Set([0, ring.length - 1]), todo: [number, number][] = [[0, ring.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!, [ax, ay] = ring[a], dx = ring[b][0] - ax, dy = ring[b][1] - ay, len = dx * dx + dy * dy;
    let far = tol, at = 0;
    for (let i = a + 1; i < b; i++) { const [x, y] = ring[i], k = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0, d = Math.hypot(x - ax - k * dx, y - ay - k * dy); if (d > far) { far = d; at = i; } }
    if (at) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return ring.filter((_, i) => keep.has(i));
}
/** The opening of one sheet, in mm. `t` runs from 0 at the back to 1 in front. */
function opening(style: Style, t: number, w: number, h: number, edge: number, rnd: () => number, least = 0.42): Rings {
  const u = Math.min(w, h) / 200, grow = least + (1 - least) * t, most = { x: w / 2 - edge, y: h / 2 - edge }, rx = most.x * grow, ry = most.y * (least + 0.08 + (0.92 - least) * t);
  const cx = w / 2 + (1 - t) * (rnd() - 0.5) * 24 * u, cy = h / 2 + (1 - t) * (rnd() - 0.5) * 16 * u, n = Math.max(24, Math.round((rx + ry) / (4.2 * u)));
  let hole: Rings;
  if (style === 'arches') hole = flatten(`M${cx - rx} ${cy + ry}V${cy - ry + rx * 0.9}Q${cx - rx} ${cy - ry} ${cx} ${cy - ry}Q${cx + rx} ${cy - ry} ${cx + rx} ${cy - ry + rx * 0.9}V${cy + ry}Z`);
  else if (style === 'rock') {
    // Ledges: the edge steps in and out, more sideways than up and down.
    const ring: Pt[] = [];
    for (let i = 0; i < n; i++) { const a = ((i + rnd() * 0.5) / n) * 2 * Math.PI, [x, y] = turn(cx, cy, rx, ry, a), k = 1 - rnd() * 0.17, x1 = cx + (x - cx) * k, y1 = cy + (y - cy) * (1 - rnd() * 0.08); ring.push([x1, y1]); if (i % 2) ring.push([x1 + (rnd() - 0.5) * 7 * u, y1 + 2.4 * u]); }
    hole = [ring];
  } else {
    const all = [Array.from({ length: 90 }, (_, i) => turn(cx, cy, rx, ry, (i / 45) * Math.PI))], over: Rings = [], k = style === 'leaves' ? Math.round(n * 0.95) : Math.round(n * 0.62);
    for (let i = 0; i < k; i++) {
      const a = ((i + rnd() * 0.6) / k) * 2 * Math.PI, [x, y] = turn(cx, cy, rx + 3 * u, ry + 3 * u, a), inward = Math.atan2(cy - y, cx - x);
      over.push(style === 'leaves' ? leaf(x, y, inward + (rnd() - 0.5) * 1.7, (15 + rnd() * 13) * u, (3.4 + rnd() * 1.6) * u) : disc(x, y, (8 + rnd() * 7) * u));
    }
    hole = subtract(union(all), union(...over.map(r => union([r]))));
  }
  // No slivers, and no scraps of paper floating in the opening.
  const s = Math.max(1.1, 0.9 * u), neat = offset(offset(offset(union(hole), -s, 0.08), 2 * s, 0.08), -s, 0.08), best = pieces(neat).sort((a, b) => pieceArea(b) - pieceArea(a))[0];
  return best ? [thin(best.outer)] : [];
}

export interface Depth { style: Style; sheets: number; palette: string; seed: number; darkBack?: boolean; /** Width of the smallest opening, as a share of the largest. */ least?: number }
/** A stack of openings, ready for shapes. Each sheet is ordinary paper, so whatever is added joins it. */
export function depth(o: Depth, size: Partial<Project> = {}): Project {
  const p: Project = { ...blank(), ...size, layers: [] }, { w, h } = sheet(p), stops = PALETTES.find(x => x.id === o.palette)?.stops ?? PALETTES[0].stops, rnd = random(o.seed), style = STYLES.find(s => s.id === o.style)!, n = Math.max(3, Math.min(10, o.sheets));
  const color = (i: number) => along(stops, o.darkBack ? 1 - i / (n - 1) : i / (n - 1));
  p.name = `${style.name} scene`;
  p.layers = Array.from({ length: n }, (_, i): Layer => ({ id: uid(), name: i ? `${style.name} ${i}` : 'Background', color: color(i), solid: !i, items: i ? [makeItem(style.piece, 'paper', subtract(rect(0, 0, w, h), opening(o.style, (i - 1) / Math.max(1, n - 2), w, h, p.border + 2, rnd, o.least)))] : [] }));
  return p;
}

export interface Steps { shape: Rings; sheets: number; step: number; palette: string; darkBack?: boolean }
/** One shape cut through every sheet, a step larger each time, with the largest in front. */
export function stepped(o: Steps, name: string, size: Partial<Project> = {}): Project {
  const p: Project = { ...blank(), ...size, layers: [] }, { w, h } = sheet(p), stops = PALETTES.find(x => x.id === o.palette)?.stops ?? PALETTES[0].stops, n = Math.max(3, Math.min(10, o.sheets)), edge = p.border + 2;
  // Closed-in parts, like the middle of an O, would fall out, so only outlines count.
  const outer = (r: Rings) => union(...pieces(union(r)).map(q => union([q.outer]))), raw = outer(o.shape), b = bounds(raw);
  // Leave at least a third of the room for the smallest opening.
  const room = { x: w - 2 * edge, y: h - 2 * edge }, step = Math.min(o.step, Math.min(room.x, room.y) / 3 / (n - 2)), k = Math.min((room.x - 2 * step * (n - 2)) / b.w, (room.y - 2 * step * (n - 2)) / b.h);
  const small = mapPts(raw, ([x, y]) => [w / 2 + (x - b.x - b.w / 2) * k, h / 2 + (y - b.y - b.h / 2) * k] as Pt), s = p.minWidth * 0.75;
  p.name = name;
  p.layers = Array.from({ length: n }, (_, i): Layer => {
    // Growing and shrinking again closes strips of paper too narrow to cut.
    const hole = i ? outer(offset(offset(small, step * (i - 1) + s, 0.08), -s, 0.08)).map(r => thin(r)) : [];
    return { id: uid(), name: i ? `Step ${i}` : 'Background', color: along(stops, o.darkBack ? 1 - i / (n - 1) : i / (n - 1)), solid: !i, items: i ? [makeItem('Paper', 'paper', subtract(rect(0, 0, w, h), hole))] : [] };
  });
  return p;
}

/* ---------- ready-made scenes, drawn on a 200 x 200 grid ---------- */
const bar = (x1: number, y1: number, x2: number, y2: number, w: number) => { const l = Math.hypot(x2 - x1, y2 - y1), a = ((y2 - y1) / l) * w / 2, b = ((x2 - x1) / l) * w / 2; return `M${f(x1 + a)} ${f(y1 - b)}L${f(x2 + a)} ${f(y2 - b)}L${f(x2 - a)} ${f(y2 + b)}L${f(x1 - a)} ${f(y1 + b)}Z`; };
const ball = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 1 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 1 ${f(-2 * r)} 0Z`;
/** Someone walking, `k` tall as a share of 42 units. `s` = -1 faces left. */
function walker(x: number, y: number, k: number, s = 1, extra: string[] = []): string[] {
  const limb = (a: number, b: number, c: number, d: number, w: number) => bar(x + a * k * s, y + b * k, x + c * k * s, y + d * k, w * k);
  return [ball(x + 0.8 * k * s, y - 38 * k, 5 * k), limb(0.4, -36, 0, -28, 4.4), limb(0, -32, 0, -13, 10.4), limb(-1.8, -16, -6, 0, 5.4), limb(1.8, -16, 5, 0, 5.4), limb(4, -29, 10, -18, 3.8), limb(-4, -29, -8, -18, 3.8), ...extra];
}
function scene(o: Depth, name: string, add: (put: (sheet: number, name: string, parts: string[], kind?: 'paper' | 'hole', keep?: string[]) => void, shape: (sheet: number, s: string, x: number, y: number, w: number, h: number) => void) => void, names: string[], colors: string[] = []): Project {
  const p = depth(o), { w, h } = sheet(p), at = (d: string) => mapPts(flatten(d), ([x, y]) => [(x * w) / 200, (y * h) / 200] as Pt);
  const solid = (parts: string[]) => union(...parts.map(d => union(at(d))));
  // `keep` stays standing inside a hole.
  add((i, n, parts, kind = 'paper', keep = []) => { p.layers[i].items.push(makeItem(n, kind, keep.length ? subtract(solid(parts), solid(keep)) : solid(parts))); }, (i, s, x, y, sw, sh) => { p.layers[i].items.push(makeItem(s[0].toUpperCase() + s.slice(1), 'paper', placed(SHAPES[s], (x * w) / 200, (y * h) / 200, (sw * w) / 200, (sh * h) / 200)) as Item); });
  // Where shapes cross the edge they can leave pinholes too small to cut. Close them.
  for (const l of p.layers) { const tiny = checkLayer(p, l).filter(i => i.type === 'tiny').flatMap(i => i.rings); if (tiny.length) l.items.push(makeItem('Closed pinholes', 'paper', offset(union(...tiny.map(r => union([r]))), 0.3))); }
  p.name = name; names.forEach((n, i) => { p.layers[i].name = n; if (colors[i]) p.layers[i].color = colors[i]; });
  return p;
}
const water = (y: number, d = 3) => `M0 200V${y}Q10 ${y - d} 20 ${y}T40 ${y}T60 ${y}T80 ${y}T100 ${y}T120 ${y}T140 ${y}T160 ${y}T180 ${y}T200 ${y}V200Z`;

/** A fox standing side on, facing left, in a 100 x 100 box. */
const FOX = ['M2 45Q12 40 17 33L18 16L28 28Q34 32 38 40Q52 45 68 43Q76 43 80 49Q92 47 99 60Q104 78 90 92Q92 74 81 68Q79 74 79 80L83 100H76L69 82Q66 73 60 71Q48 74 40 71L38 100H31L30 74Q24 64 23 55Q12 56 2 49Z', 'M25 31L34 17L37 40Z', 'M40 68L49 100H42L34 72Z', 'M58 68L70 72L64 86L62 100H55L57 84Z'];
/** A stone bridge in front of a waterfall, with a hiker looking up. */
export const gorgeHike = () => scene({ style: 'rock', sheets: 6, palette: 'forest', seed: 5, least: 0.62 }, 'Hike through the gorge', (put, shape) => {
  put(1, 'Cliff', ['M0 0H200V200H0Z']);
  // One wide fall that spreads out at the foot, with a few streaks of rock hanging in it.
  put(1, 'Waterfall', ['M84 56Q92 51 100 55T116 55Q117 96 134 156Q100 166 66 156Q83 96 84 56Z'], 'hole', [
    'M90 50H95Q91 70 93 86T86 128Q86 104 89 86T90 50Z', 'M102 50H107Q104 66 107 80T108 112Q102 96 103 80T102 50Z', 'M111 50H118L124 140Q115 112 114 92T111 50Z',
    'M58 168V150Q68 141 77 149Q86 141 95 150Q104 142 112 150Q121 141 129 149Q138 142 144 152V168Z',
  ]);
  put(2, 'Bridge', ['M0 106Q40 101 62 97Q100 88 138 97Q160 101 200 106V160H160Q152 107 100 103Q48 107 40 160H0Z']); put(2, 'Walkers', [...walker(90, 95, 0.72), ...walker(108, 95, 0.8)]);
  put(3, 'Pool', [water(160, 2)]); shape(3, 'pine', 20, 84, 40, 92); shape(3, 'pine', 146, 96, 34, 80);
  put(4, 'Ledge', ['M0 200V162L40 158L84 160L94 166L88 175L98 184V200Z']); put(4, 'Hiker', walker(66, 161, 0.95, 1, [bar(74, 139, 79, 161, 2.6)]));
  put(5, 'Bank', ['M0 200V186Q40 180 84 186T160 184T200 180V200Z']); shape(5, 'grass', 136, 166, 34, 24);
}, ['Water light', 'Waterfall', 'Bridge', 'Pines', 'Hiker', 'Rocks in front'], ['#fbf8ec', '#7ba796', '#4b7a69', '#2f5a4e', '#1e423a', '#122b27']);

/** Looking out of a sea cave at a sailboat in front of the sun. */
export const seaCave = () => scene({ style: 'rock', sheets: 6, palette: 'ocean', seed: 12, least: 0.66 }, 'Sea cave', (put, shape) => {
  const gull = (x: number, y: number, k: number) => `M${x - 9 * k} ${y - 2 * k}Q${x - 4 * k} ${y - 7 * k} ${x} ${y}Q${x + 4 * k} ${y - 7 * k} ${x + 9 * k} ${y - 2 * k}Q${x + 4 * k} ${y - 3 * k} ${x} ${y + 4 * k}Q${x - 4 * k} ${y - 3 * k} ${x - 9 * k} ${y - 2 * k}Z`;
  put(1, 'Sky', ['M0 0H200V200H0Z']); put(1, 'Sun', [ball(116, 82, 30)], 'hole'); put(1, 'Birds', [gull(62, 66, 1), gull(76, 80, 0.75)], 'hole');
  put(2, 'Sea', [water(114, 2.4)]); shape(2, 'boat', 84, 60, 48, 62);
  put(3, 'Waves', [water(136, 4)]);
  put(4, 'Waves', [water(156, 5)]);
  put(5, 'Ledge', ['M0 200V170L34 166L60 168L70 175L66 182L78 200Z', water(188, 3)]); put(5, 'Explorer', walker(46, 170, 1));
}, ['Bright sun', 'Sky', 'Sailboat', 'Waves', 'Waves', 'Cave mouth']);

/** A fox in a clearing, with an owl on a branch above. */
export const intoTheWoods = () => scene({ style: 'leaves', sheets: 6, palette: 'autumn', seed: 4, least: 0.68 }, 'Into the woods', (put, shape) => {
  const trunk = (x: number, w: number, lean = 0) => `M${x} 0H${x + w}L${x + w + lean} 96Q${x + w + lean + 1} 150 ${x + w + lean + 7} 200H${x + lean - 7}Q${x + lean - 1} 150 ${x + lean} 96Z`;
  put(1, 'Sky', ['M0 0H200V200H0Z']); put(1, 'Sun', [ball(100, 88, 38)], 'hole');
  put(2, 'Trees', [trunk(50, 9, 3), trunk(148, 9, -2), 'M0 200V142Q60 132 100 140T200 138V200Z']);
  put(3, 'Trees', [trunk(26, 13, 4), trunk(158, 12, -3), 'M0 200V156Q50 150 110 157T200 152V200Z', bar(176, 72, 116, 80, 5.4), bar(132, 78, 122, 90, 3)]); shape(3, 'owl', 126, 40, 28, 40); put(3, 'Owl eyes', [ball(134.6, 53, 3.6), ball(145.4, 53, 3.6)], 'hole');
  put(4, 'Ground', ['M0 200V174Q60 167 110 173T200 170V200Z']); put(4, 'Fox', FOX.map(d => mapPts(flatten(d), ([x, y]) => [45 + x * 0.92, 90 + y * 0.86] as Pt)).map(q => 'M' + q[0].map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z'));
  put(5, 'Grass', ['M0 200V189Q60 183 120 189T200 187V200Z']); shape(5, 'grass', 26, 166, 34, 27); shape(5, 'mushroom', 140, 160, 28, 32);
}, ['Sunlight', 'Sky', 'Trees', 'Owl', 'Fox', 'Leaves in front']);
