// Cut files for the spacers that hold the sheets apart.
import { rect, type Rings } from './geometry';
import { machine, sheet, type Project } from './model';

/** How many spacers go under each sheet. Separate pieces don't reach the border, so the next full sheet needs taller ones. */
export const rises = (p: Project) => p.layers.map((l, i) => { let k = 0; if (i && !l.free) { k = 1; while (p.layers[i - k]?.free) k++; } return k; });
export const spacerCount = (p: Project) => rises(p).reduce((a, b) => a + b, 0);

/** Width of a spacer: a little narrower than the border, so it stays hidden. */
export const spacerWidth = (p: Project) => p.border - Math.min(2, p.border * 0.2);
/** Narrower tubes than this are too fiddly to fold. */
export const canFold = (p: Project) => p.border >= 7 && p.spacer >= 2.5;
/** One ring that fits all the way around, to cut from thick card or foam board. */
export function spacerFrame(p: Project): Rings {
  const { w, h } = sheet(p), t = spacerWidth(p);
  return [rect(0, 0, w, h)[0], rect(t, t, w - 2 * t, h - 2 * t)[0].reverse()];
}
const SLIT = 0.2, DASH = 3, GAP = 2.2;
/** A dashed cut along a straight line, to fold on. */
export function dashes(from: number, to: number, y: number): Rings {
  const out: Rings = [];
  for (let u = from; u + DASH <= to; u += DASH + GAP) out.push(rect(u, y - SLIT / 2, DASH, SLIT)[0].reverse());
  return out;
}
const sizes = (p: Project) => { const a = spacerWidth(p), b = Math.max(1, p.spacer - 2 * p.paper), flap = Math.min(a - 1, 7); return { a, b, flap, tall: flap + 2 * b + 2 * a }; };
/** A strip that folds into a hollow bar: a glue flap, then side, top, side, bottom. Dashed cuts mark the folds. */
function strip(p: Project, long: number, y: number): Rings {
  const { a, b, flap, tall } = sizes(p), folds = [flap, flap + b, flap + b + a, flap + 2 * b + a];
  const out: Rings = [[[2, y], [long - 2, y], [long, y + flap], [long, y + tall], [0, y + tall], [0, y + flap]]];
  for (const f of folds) out.push(...dashes(2, long - 1, y + f));
  return out;
}
/** Two strips across the full width and two between them, for every gap, on as few pages as fit the machine. */
export function foldPages(p: Project): { w: number; h: number; rings: Rings; strips: number }[] {
  const { w, h } = sheet(p), { a, tall } = sizes(p), n = 2 * spacerCount(p), all: number[] = [...Array(n).fill(w), ...Array(n).fill(h - 2 * a)];
  const each = Math.max(1, Math.floor((Math.min(machine(p).h, 292) + 3) / (tall + 3))), pages = [];
  for (let i = 0; i < all.length; i += each) {
    const some = all.slice(i, i + each);
    pages.push({ w: Math.max(...some), h: some.length * (tall + 3) - 3, rings: some.flatMap((l, k) => strip(p, l, k * (tall + 3))), strips: some.length });
  }
  return pages;
}
