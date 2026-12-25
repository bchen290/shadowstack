import { bounds, clean, flatten, mapPts, type Rings } from './geometry';

const poly = (n: number, f: (i: number) => [number, number]) => 'M' + Array.from({ length: n }, (_, i) => f(i).map(v => v.toFixed(2)).join(' ')).join('L') + 'Z';
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** Drawn in roughly a 100 x 100 box, then stretched to the size asked for. */
export const SHAPES: Record<string, string> = {
  rectangle: 'M0 0H100V100H0Z',
  rounded: 'M15 0H85Q100 0 100 15V85Q100 100 85 100H15Q0 100 0 85V15Q0 0 15 0Z',
  circle: dot(50, 50, 50),
  triangle: 'M50 0L100 100H0Z',
  star: poly(10, i => { const r = i % 2 ? 22 : 50, a = (i * Math.PI) / 5; return [50 + r * Math.sin(a), 50 - r * Math.cos(a)]; }),
  moon: 'M60 0A50 50 0 1 0 60 100A62 62 0 0 1 60 0Z',
  heart: 'M50 95C10 62 0 45 0 27C0 8 14 0 27 0C38 0 46 6 50 15C54 6 62 0 73 0C86 0 100 8 100 27C100 45 90 62 50 95Z',
  cloud: 'M20 100C5 100 0 88 0 76C0 62 10 54 21 54C22 26 38 10 54 10C70 10 80 22 83 40C94 41 100 54 100 70C100 88 92 100 80 100Z',
  hill: 'M0 100V60C20 10 42 0 58 14C74 28 84 48 100 40V100Z',
  hills: 'M0 100V45C10 20 22 12 34 30C42 42 50 40 58 22C68 0 80 4 88 22C93 33 96 36 100 34V100Z',
  mountain: 'M0 100L30 38L40 52L62 0L78 34L84 26L100 62V100Z',
  wave: 'M0 100V30C8 8 17 8 25 30C33 52 42 52 50 30C58 8 67 8 75 30C83 52 92 52 100 30V100Z',
  pine: 'M50 0L74 32H64L86 60H72L98 86H58V100H42V86H2L28 60H14L36 32H26Z',
  tree: 'M42 100V68C20 72 2 58 4 38C5 24 16 16 24 16C30 4 42 0 52 0C66 0 74 8 78 18C92 20 100 32 97 46C94 62 78 71 58 68V100Z',
  grass: 'M0 100L4 30L14 70L22 5L32 64L44 20L52 66L62 0L72 62L82 24L90 68L97 34L100 100Z',
  house: 'M0 45L50 0L100 45H90V100H62V66H42V100H10V45Z',
  building: 'M0 0H100V100H0ZM16 12V28H40V12ZM60 12V28H84V12ZM16 40V56H40V40ZM60 40V56H84V40ZM16 68V84H40V68ZM60 68V84H84V68Z',
  arch: 'M0 100V45C0 15 22 0 50 0C78 0 100 15 100 45V100H78V48C78 32 66 22 50 22C34 22 22 32 22 48V100Z',
  bird: 'M0 30C18 8 38 14 50 40C62 14 82 8 100 30C82 26 66 36 50 66C34 36 18 26 0 30Z',
  boat: 'M46 0V58H8C14 84 24 100 34 100H72C86 96 94 78 98 58H54V50H88C84 28 70 10 54 0Z',
  fish: 'M0 50C18 18 48 12 72 40L100 16V84L72 60C48 88 18 82 0 50Z',
  flower: [0, 72, 144, 216, 288].map(a => dot(50 + 28 * Math.sin((a * Math.PI) / 180), 50 - 28 * Math.cos((a * Math.PI) / 180), 21)).join('') + dot(50, 50, 18),
  fox: 'M30 0L42 14H58L70 0L74 26C74 36 66 44 60 48C70 58 74 72 72 84C84 82 88 70 82 56C96 64 102 86 88 96C82 100 76 100 70 100H30C26 82 28 60 40 48C34 44 26 36 26 26Z',
  rabbit: 'M34 40C26 22 24 4 32 1C40 0 44 18 46 32H54C56 18 60 0 68 1C76 4 74 22 66 40C72 48 70 58 64 62C78 72 80 90 74 100H26C20 90 22 72 36 62C30 58 28 48 34 40Z',
  bear: 'M4 52C6 36 18 28 34 30C46 26 58 24 68 26C70 18 76 14 82 18C90 20 94 28 100 36C100 42 94 46 86 46C84 54 82 60 82 66V100H68V74C58 78 46 78 36 74V100H20V72C10 70 3 62 4 52Z',
  owl: 'M20 0C30 8 40 10 50 10C60 10 70 8 80 0C86 14 86 26 84 36C92 60 84 88 62 94V100H38V94C16 88 8 60 16 36C14 26 14 14 20 0Z',
  whale: 'M0 56C4 30 30 20 54 28C70 34 78 44 84 44C86 34 82 24 78 16C86 16 92 20 94 26C96 20 100 14 100 12C104 28 100 44 94 54C88 76 66 88 42 88C18 88 2 76 0 56Z',
  mushroom: 'M0 48C2 18 24 0 50 0C76 0 98 18 100 48C86 56 72 58 64 57C64 72 68 88 74 100H26C32 88 36 72 36 57C28 58 14 56 0 48Z',
  cat: 'M18 100C10 78 16 56 28 46C22 38 20 28 22 18L20 0L34 9C38 7 46 7 50 9L64 0L62 18C64 30 60 40 54 46C68 56 74 72 72 86C82 88 88 82 86 72C84 62 92 58 95 66C100 84 90 99 72 100Z',
};
export const SHAPE_NAMES = Object.keys(SHAPES);

/** Stretch path data so its bounding box fills x, y, w, h. */
export function placed(d: string, x: number, y: number, w: number, h: number): Rings {
  const size = Math.max(w, h, 1);
  const raw = flatten(d, [], 0.01 * (100 / size));
  const r = clean(raw, d === SHAPES.building ? 'evenodd' : 'nonzero'), b = bounds(r);
  if (!b.w || !b.h) throw new Error('That shape is empty.');
  return mapPts(r, ([px, py]) => [x + ((px - b.x) / b.w) * w, y + ((py - b.y) / b.h) * h]);
}
