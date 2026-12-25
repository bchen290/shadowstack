import type { Project } from './model';
import { box, design, kit } from './templates';

/** More ready-made designs, drawn on a 200 x 200 grid. Back to front. */
type Kit = ReturnType<typeof kit>;
const f = (v: number) => +v.toFixed(2);
const circle = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
const stars = ({ shape }: Kit, list: number[][]) => list.map(([x, y, k]) => shape('Star', 'star', x, y, k, k, 'hole'));
/** A straight bar between two points. */
const bar = (x1: number, y1: number, x2: number, y2: number, w: number) => { const l = Math.hypot(x2 - x1, y2 - y1), a = ((y2 - y1) / l) * w / 2, b = ((x2 - x1) / l) * w / 2; return `M${f(x1 + a)} ${f(y1 - b)}L${f(x2 + a)} ${f(y2 - b)}L${f(x2 - a)} ${f(y2 + b)}L${f(x1 - a)} ${f(y1 + b)}Z`; };
/** A firework: separate rays, so the sky sheet stays in one piece. */
const burst = (x: number, y: number, r: number, n = 10) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), i0 = r * 0.38, w = r * 0.1; return `M${f(x + c * i0)} ${f(y + s * i0)}L${f(x + c * r * 0.82 - s * w)} ${f(y + s * r * 0.82 + c * w)}L${f(x + c * r)} ${f(y + s * r)}L${f(x + c * r * 0.82 + s * w)} ${f(y + s * r * 0.82 - c * w)}Z`; }).join('');
const palm = (x: number, y: number, h: number, k: number) => {
  const t = y - h, leaf = (dx: number, dy: number) => { const nx = -dy * 0.2; return `M${f(x - 1.2 * k)} ${f(t)}Q${f(x + dx * 0.5 * k + nx * k)} ${f(t + dy * 0.5 * k - 9 * k)} ${f(x + dx * k)} ${f(t + dy * k)}Q${f(x + dx * 0.45 * k)} ${f(t + dy * 0.45 * k + 3 * k)} ${f(x + 1.2 * k)} ${f(t + 3 * k)}Z`; };
  return [`M${f(x - 2 * k)} ${f(t)}H${f(x + 2 * k)}L${f(x + 3 * k)} ${y}H${f(x - 3 * k)}Z`, circle(x, t, 3.4 * k), ...[[-22, 8], [-17, -5], [22, 8], [17, -5], [-12, 17], [12, 17]].map(([a, b]) => leaf(a, b))];
};
const roofline = (y: number, tops: number[], w = 200 / tops.length) => `M0 200V${y - tops[0]}` + tops.map((t, i) => `V${y - t}H${f((i + 1) * w)}`).join('') + 'V200Z';

export const fairground = (): Project => design('Fairground', k => { const { path, shape, layer } = k;
  const cx = 100, cy = 88, at = (i: number, r: number) => [cx + r * Math.cos((i * Math.PI) / 5), cy + r * Math.sin((i * Math.PI) / 5)];
  const tent = (x: number, w: number, t: number) => `M${x} ${t + 26}L${x + w / 2} ${t}L${x + w} ${t + 26}V178H${x}Z`, stripes = (x: number, w: number, t: number) => [1, 3].map(i => `M${f(x + w / 2)} ${t + 3}L${f(x + (w * i) / 5)} ${t + 26}V166H${f(x + (w * (i + 1)) / 5)}V${t + 26}Z`).join('');
  return [
    layer('Sun', '#ffe39a', [], true),
    layer('Sky', '#ef9058', [shape('Star', 'star', 24, 28, 30, 30, 'hole'), shape('Star', 'star', 160, 34, 15, 15, 'hole'), shape('Star', 'star', 168, 78, 10, 10, 'hole'), shape('Star', 'star', 26, 82, 10, 10, 'hole')], true),
    layer('Ferris wheel', '#2f5f8c', [
      path('Rim', `${circle(cx, cy, 52)}`), path('Rim opening', Array.from({ length: 10 }, (_, i) => { const p = (a: number, r: number) => `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`, a0 = (i * Math.PI) / 5, g = 1.7; return `M${p(a0 + g / 12, 12)}L${p(a0 + g / 46, 46)}A46 46 0 0 1 ${p(a0 + Math.PI / 5 - g / 46, 46)}L${p(a0 + Math.PI / 5 - g / 12, 12)}Z`; }).join(''), 'hole'),
      path('Legs', bar(100, 88, 66, 178, 5) + bar(100, 88, 134, 178, 5)), path('Hub', circle(cx, cy, 9)), path('Ground', 'M0 200V170H200V200Z'),
      ...Array.from({ length: 10 }, (_, i) => { const [x, y] = at(i, 49); return path('Gondola', circle(x, y, 6), 'paper'); }),
      ...Array.from({ length: 10 }, (_, i) => { const [x, y] = at(i, 49); return path('Gondola color', circle(x, y, 5), 'glue', ['#e2483d', '#ffd45c', '#ffffff'][i % 3]); }),
    ]),
    layer('Tents', '#c8402f', [path('Tents', tent(8, 54, 116) + tent(140, 54, 122)), path('Fairground', 'M0 200V166H200V200Z'), path('Stripes', stripes(8, 54, 116) + stripes(140, 54, 122), 'glue', '#fbf0dc')]),
    layer('Fence', '#3a2018', [path('Ground', 'M0 200V174H200V200Z'), path('Posts', [16, 46, 76, 106, 136, 166].map(x => box(x, 152, 7, 26)).join('')), path('Rails', box(0, 157, 200, 4.5))]),
  ]; });

export const meteors = (): Project => design('Meteor shower', k => { const { path, shape, layer } = k;
  const meteor = (x: number, y: number, l: number, w: number) => { const dx = -l * 0.8, dy = l * 0.6; return `M${f(x + dx - w * 0.6)} ${f(y + dy - w * 0.8)}L${x} ${y}L${f(x + dx + w * 0.6)} ${f(y + dy + w * 0.8)}Q${f(x + dx - w)} ${f(y + dy + w)} ${f(x + dx - w * 0.6)} ${f(y + dy - w * 0.8)}Z`; };
  return [
    layer('Starlight', '#fff2c4', [], true),
    layer('Dark sky', '#1c2350', [path('Meteors', meteor(96, 34, 50, 2.4) + meteor(168, 40, 56, 2.6) + meteor(120, 78, 34, 2) + meteor(74, 82, 28, 1.9), 'hole'), ...stars(k, [[28, 32, 7], [66, 30, 6], [100, 58, 6], [146, 30, 6], [172, 76, 7], [28, 78, 6], [140, 100, 6], [94, 104, 6]])], true),
    layer('Horizon', '#3a4a86', [path('Ridge', 'M0 200V134Q50 116 100 126T200 118V200Z')]),
    layer('Forest', '#25485a', [path('Trees', 'M0 200V150H200V200Z'), ...[[2, 104, 28, 62], [26, 116, 24, 50], [48, 122, 22, 44], [130, 120, 22, 46], [150, 110, 26, 56], [172, 98, 30, 68]].map(([x, y, w, h]) => shape('Pine', 'pine', x, y, w, h))]),
    layer('Field', '#0e1626', [path('Field', 'M0 200V172Q60 158 110 164T200 166V200Z'), path('Stargazers', `${circle(86, 137, 6)}${circle(108, 139, 5.6)}M78 168Q78 144 87 142Q95 144 97 168ZM99 168Q100 146 108 144Q117 146 118 168Z`), shape('Grass', 'grass', 20, 156, 28, 16), shape('Grass', 'grass', 150, 154, 30, 16)]),
  ]; });

export const rafting = (): Project => design('River rafting', k => { const { path, shape, layer } = k; return [
  layer('Sky', '#d6edf3', [shape('Sun', 'circle', 136, 28, 32, 32, 'glue', '#ffd45c'), shape('Cloud', 'cloud', 30, 34, 44, 19, 'glue', '#ffffff')], true),
  layer('Laurel ridges', '#8dbb9a', [path('Ridge', 'M0 200V92Q40 66 86 84T152 80T200 90V200Z')]),
  layer('Forest', '#437a5a', [path('Bank', 'M0 200V110H200V200Z'), ...[[4, 82, 28, 52], [28, 94, 24, 42], [50, 84, 28, 50], [122, 88, 26, 46], [146, 80, 30, 54], [172, 92, 24, 42]].map(([x, y, w, h]) => shape('Pine', 'pine', x, y, w, h))]),
  layer('Raft', '#7fc1d2', [
    path('River', 'M0 200V138Q12 128 26 136T54 134T84 140T118 138T150 134T178 138T200 132V200Z'),
    path('Paddlers paper', 'M62 142L66 118H134L138 142Z' + [74, 91, 108, 125].map(x => circle(x, 112, 7)).join('')),
    path('Paddlers', [74, 91, 108, 125].map(x => `M${x - 7} 142L${x - 6} 121Q${x} 116 ${x + 6} 121L${x + 7} 142Z`).join(''), 'glue', '#f0b63f'), path('Helmets', [74, 91, 108, 125].map(x => circle(x, 112, 6)).join(''), 'glue', '#2d4a78'),
    path('Raft', 'M48 134Q52 128 60 134Q100 146 140 134Q148 128 152 134Q152 156 134 158H66Q48 156 48 134Z', 'glue', '#d9452f'),
  ]),
  layer('Rapids', '#eef8fa', [path('White water', 'M0 200V156Q10 142 22 154Q34 146 44 158Q56 148 70 160Q84 152 96 162Q110 152 124 161Q138 148 150 158Q162 146 174 156Q186 146 200 154V200Z')]),
  layer('Rocks', '#2a3b40', [path('Rocks', 'M0 200V142L14 138L26 150L30 164L50 172L100 174L152 171L166 158L182 146L200 150V200Z')]),
]; });

export const gorge = (): Project => design('Waterfall gorge', k => { const { path, shape, layer } = k; return [
  layer('Sky', '#d5ecec', [], true),
  layer('Forest', '#79ad7c', [path('Trees', 'M0 200V74Q16 58 32 70Q46 52 64 66Q82 50 98 64Q116 48 134 64Q152 52 168 68Q184 58 200 72V200Z')]),
  layer('Falls', '#f3fbfb', [path('Water', 'M84 200V84Q100 78 116 84V200Z'), path('Rock', 'M0 200V96H86V200ZM114 200V96H200V200Z'), path('Rock face', 'M10 96H86V170H10ZM114 96H190V170H114Z', 'glue', '#8a7f76'), path('Streams', `${box(91, 88, 4, 78)}${box(103, 92, 4, 74)}`, 'glue', '#8cc7d6')]),
  layer('Stone bridge', '#a89482', [path('Bridge', 'M0 106H200V176H180Q172 120 100 118Q28 120 20 176H0Z'), path('Rail', 'M0 106Q100 90 200 106V112H0Z'), path('Pool', 'M0 200V172H200V200Z')]),
  layer('Gorge', '#5c5049', [path('Walls', 'M0 200V56L18 60L24 74L20 88L34 96L32 112L46 120L42 138L56 146L54 162L74 172H128L144 164L142 148L158 140L156 122L170 114L168 98L182 90L180 72L200 58V200Z')]),
  layer('Ledge', '#26332c', [path('Ledge', 'M0 200V150L14 154L24 168Q60 176 100 174T178 168L188 152L200 148V200Z'), shape('Fern', 'grass', 12, 144, 26, 26), shape('Fern', 'grass', 160, 146, 26, 24)]),
]; });

export const palms = (): Project => design('Fireworks over the palms', k => { const { path, layer } = k; return [
  layer('Fireworks', '#ffe08a', [], true),
  layer('Sunset sky', '#c9547a', [path('Firework', burst(100, 58, 25, 12), 'hole'), path('Firework', burst(48, 44, 13, 8), 'hole'), path('Firework', burst(154, 40, 14, 8), 'hole')], true),
  layer('Hills', '#8a4a86', [path('Hills', 'M0 200V124Q30 104 62 114T120 102T200 122V200Z'), path('Observatory', `M94 112V94H104V88Q115 72 126 88V94H136V112Z${box(84, 98, 12, 14)}${box(134, 98, 12, 14)}`)]),
  layer('Downtown', '#53386f', [path('Buildings', roofline(158, [8, 14, 10, 24, 38, 30, 50, 42, 34, 22, 12, 16, 10, 8]))]),
  layer('Palms', '#1f1531', [path('Ground', 'M0 200V174Q60 168 120 173T200 170V200Z'), ...palm(34, 178, 90, 1).map(d => path('Palm', d)), ...palm(62, 178, 58, 0.92).map(d => path('Palm', d)), ...palm(168, 178, 82, 1).map(d => path('Palm', d))]),
]; });
