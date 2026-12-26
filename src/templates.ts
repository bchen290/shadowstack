import * as D from './designs';
import * as C from './papercut';
import * as S from './scenes';
import { flatten, mapPts } from './geometry';
import { blank, makeItem, sheet, uid, type Item, type Kind, type Layer, type Project } from './model';
import { placed, SHAPES } from './shapes';

/** Templates are drawn on a 200 x 200 grid and scaled to the sheet. */
export function kit(p: Project) {
  const { w, h } = sheet(p), kx = w / 200, ky = h / 200;
  const path = (name: string, d: string, kind: Kind = 'paper', color?: string): Item =>
    makeItem(name, kind, mapPts(flatten(d), ([x, y]) => [x * kx, y * ky]), color);
  const shape = (name: string, s: string, x: number, y: number, sw: number, sh: number, kind: Kind = 'paper', color?: string): Item =>
    makeItem(name, kind, placed(SHAPES[s], x * kx, y * ky, sw * kx, sh * ky), color);
  const layer = (name: string, color: string, items: Item[], solid = false): Layer => ({ id: uid(), name, color, solid, items });
  return { path, shape, layer };
}
export const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;
const grid = (x: number, y: number, cols: number, rows: number, dx: number, dy: number, w = 2.6, h = 3.4) =>
  Array.from({ length: cols * rows }, (_, i) => box(x + (i % cols) * dx, y + Math.floor(i / cols) * dy, w, h)).join('');

export function design(name: string, layers: (k: ReturnType<typeof kit>) => Layer[]): Project {
  const p = blank();
  p.name = name; p.layers = layers(kit(p));
  return p;
}

function office(): Project {
  const p = blank(), { path, shape, layer } = kit(p);
  p.name = 'The cat is in his office';
  p.spacer = 3.2;
  const stars = [[28, 30, 6], [58, 20, 5], [78, 40, 6], [46, 52, 5], [92, 26, 5], [176, 74, 5], [104, 58, 5], [22, 66, 5]];
  p.layers = [
    layer('Glow', '#f8dd96', [], true),
    layer('Night sky', '#1f2b50', [shape('Moon', 'circle', 122, 26, 26, 26, 'hole'), ...stars.map(([x, y, s]) => shape('Star', 'star', x, y, s, s, 'hole'))], true),
    layer('Far skyline', '#586a9c', [path('Buildings', 'M0 200V112H22V98H36V120H48V88H62V108H76V96H92V116H110V92H124V104H138V84H152V110H168V96H182V118H200V200Z')]),
    layer('City', '#2f3c66', [
      path('Tall buildings', 'M0 200V104H14V92H30V118H36V78H40V68H44L50 48L56 68H60V78H64V118H72V126H128V120H134V100H138V84H141V74L144 66H146V58H150V66H152L155 74V84H158V100H162V120H166V62Q176 52 186 62V200Z'),
      path('Right edge', 'M184 112H200V200H184Z'),
      path('Windows', grid(18, 98, 2, 6, 6, 8) + grid(41.5, 82, 3, 8, 7, 8) + grid(170, 68, 2, 10, 8, 8), 'hole'),
      shape('Clock', 'circle', 144.5, 87, 7, 7, 'hole'),
    ]),
    layer('Cat', '#191a20', [
      path('Cat', 'M44 200C42 166 54 146 80 136C68 128 62 114 63 98C63 92 64 86 66 81L63 54L82 68C93 63 107 63 118 68L137 54L134 81C136 86 137 92 137 98C138 114 132 128 120 136C146 146 158 166 156 200Z'),
      path('White bib', 'M80 138Q100 150 120 138L113 166L100 184L87 166Z', 'glue', '#fbf8f1'),
      path('White muzzle', 'M100 90C104 100 106 103 112 104C122 106 124 120 114 125C108 128 103 128 100 125C97 128 92 128 86 125C76 120 78 106 88 104C94 103 96 100 100 90Z', 'glue', '#fbf8f1'),
      path('Eyes', 'M72 92Q81 82 90 92Q81 101 72 92ZM110 92Q119 82 128 92Q119 101 110 92Z', 'glue', '#b9cf5a'),
      path('Pupils', 'M81 87.6C83.4 90 83.4 94 81 96.2C78.6 94 78.6 90 81 87.6ZM119 87.6C121.4 90 121.4 94 119 96.2C116.6 94 116.6 90 119 87.6Z', 'glue', '#191a20'),
      path('Nose', 'M95 106H105L100 112Z', 'glue', '#e59a9a'),
      path('Tie', 'M95 144H105L103 150L108 168L100 177L92 168L97 150Z', 'glue', '#b23a3a'),
    ]),
    layer('Desk', '#8a5633', [
      path('Desk', 'M0 200V158H200V200Z'),
      path('Lamp', 'M20 162V155H44V162ZM29 157V130L47 113L51 117L34 133V157ZM40 122L52 104L68 120L62 125Z'),
      path('Mug', 'M152 161V139H172V142H178Q183 142 183 148Q183 155 176 155H172V161ZM172 145.5V151.5H176Q179 151.5 179 148.5Q179 145.5 176 145.5Z'),
      path('Nameplate', box(76, 168, 48, 18), 'glue', '#e2bd62'),
      path('CEO', 'M94 171.5H83V182.5H94V179.7H86V174.3H94ZM106 171.5H96V182.5H106V179.9H99V178.3H104.5V175.7H99V174.1H106ZM108 171.5H119V182.5H108ZM111 174.3V179.7H116V174.3Z', 'glue', '#3a2417'),
    ]),
    layer('Curtains', '#7b2f3d', [
      path('Left curtain', 'M0 0H48C46 44 40 84 20 112C26 140 28 170 28 200H0Z'),
      path('Right curtain', 'M200 0H152C154 44 160 84 180 112C174 140 172 170 172 200H200Z'),
      path('Valance', 'M0 0H200V20Q183 36 166 20Q149 36 133 20Q116 36 100 20Q84 36 67 20Q51 36 34 20Q17 36 0 20Z'),
    ]),
  ];
  return p;
}

function mountains(): Project {
  const p = blank(), { path, shape, layer } = kit(p);
  p.name = 'Mountain night';
  p.layers = [
    layer('Glow', '#fbe3a4', [], true),
    layer('Sky', '#34507a', [shape('Moon', 'moon', 130, 28, 22, 34, 'hole'), ...[[34, 32], [66, 50], [96, 28], [168, 76], [48, 78]].map(([x, y]) => shape('Star', 'star', x, y, 6, 6, 'hole'))], true),
    layer('Far range', '#6d8fae', [path('Range', 'M0 200V116L34 82L56 108L92 66L124 112L150 88L200 126V200Z')]),
    layer('Near range', '#41637f', [path('Range', 'M0 200V138L26 118L58 146L88 122L126 156L162 124L200 148V200Z')]),
    layer('Forest', '#264a43', [path('Ground', 'M0 200V174Q50 160 100 172T200 168V200Z'), ...[[14, 124, 28, 52], [44, 138, 22, 40], [128, 142, 22, 46], [152, 120, 32, 66]].map(([x, y, w, h]) => shape('Pine', 'pine', x, y, w, h))]),
    layer('Front', '#122c2b', [path('Ground', 'M0 200V186Q60 172 110 186T200 180V200Z'), shape('Tall pine', 'pine', -14, 60, 50, 130), shape('Tall pine', 'pine', 164, 78, 46, 110)]),
  ];
  return p;
}

function empty(): Project {
  const p = blank(), { layer } = kit(p);
  p.layers = [layer('Background', '#f3e3bd', [], true), layer('Back', '#7fa3b5', []), layer('Middle', '#4a7488', []), layer('Front', '#24424f', [])];
  return p;
}
export const TEMPLATES: { id: string; name: string; make: () => Project }[] = [
  { id: 'office', name: 'Tuxedo cat, CEO', make: office },
  { id: 'woods', name: 'Into the woods', make: () => C.intoTheWoods() },
  { id: 'hike', name: 'Hike through the gorge', make: () => C.gorgeHike() },
  { id: 'cave', name: 'Sea cave', make: () => C.seaCave() },
  { id: 'mountains', name: 'Mountain night', make: mountains },
  { id: 'fox', name: 'Fox under the moon', make: () => D.fox() },
  { id: 'whale', name: 'Whale at sunset', make: () => D.whale() },
  { id: 'cabin', name: 'Snowy cabin', make: () => D.cabin() },
  { id: 'owl', name: 'Owl in the woods', make: () => D.owl() },
  { id: 'balloons', name: 'Hot-air balloons', make: () => D.balloons() },
  { id: 'lighthouse', name: 'Lighthouse', make: () => D.lighthouse() },
  { id: 'reef', name: 'Coral reef', make: () => D.reef() },
  { id: 'rocket', name: 'Rocket launch', make: () => D.rocket() },
  { id: 'desert', name: 'Desert sunset', make: () => D.desert() },
  { id: 'bunny', name: 'Bunny meadow', make: () => D.bunny() },
  { id: 'haunted', name: 'Haunted house', make: () => D.haunted() },
  { id: 'fairground', name: 'Fairground', make: () => S.fairground() },
  { id: 'meteors', name: 'Meteor shower', make: () => S.meteors() },
  { id: 'rafting', name: 'River rafting', make: () => S.rafting() },
  { id: 'palms', name: 'Fireworks over the palms', make: () => S.palms() },
  { id: 'empty', name: 'Blank frame', make: empty },
];
