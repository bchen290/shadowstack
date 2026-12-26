// A frame folded from cardstock, made to fit the design, so no frame has to be bought.
import type { Rings } from './geometry';
import { buildDepth } from './lights';
import { fitsMachine, type Project } from './model';
import { dashes } from './spacers';

const TAB = 10, BACK = 10, SPACE = 3;
/** Front face: covers most of the paper border. Wall: holds the whole stack, with a little room to spare. */
export const frameSizes = (p: Project) => ({ face: p.border - 1, wall: buildDepth(p) + 1, back: BACK });
const tall = (p: Project) => { const { face, wall, back } = frameSizes(p); return face + wall + back; };
/** Narrow faces are too weak, and each side has to fit the machine in one piece. */
export const canFrame = (p: Project) => p.border >= 6 && Math.min(p.width, p.height) > 2 * (BACK + p.border) && fitsMachine(p, p.width + 2 * TAB, tall(p)) && fitsMachine(p, p.height, tall(p));
/** Whether the design comes with its own paper frame. */
export const hasFrame = (p: Project) => !!p.frame && canFrame(p);

/** One side, from the front face through the wall to the flap at the back. Top and bottom have corner tabs and a square face; the other two have a slanted face that goes over it. */
function side(p: Project, long: number, tabs: boolean, y: number): Rings {
  const { face, wall, back } = frameSizes(p), x = tabs ? TAB : 0, a = y + face, b = a + wall, c = b + back, cut = tabs ? 0 : face, end = x + long;
  const right: [number, number][] = tabs ? [[end + TAB, a + 3], [end + TAB, b - 3]] : [], left = right.map(([u, v]) => [2 * x + long - u, v] as [number, number]).reverse();
  const out: Rings = [[[x + cut, y], [end - cut, y], [end, a], ...right, [end, b], [end - back, c], [x + back, c], [x, b], ...left, [x, a]]];
  out.push(...dashes(x + 1.5, end - 1.5, a), ...dashes(x + 1.5, end - 1.5, b));
  if (tabs) for (const u of [x, end]) out.push(...dashes(a + 2, b - 2, u).map(r => r.map(([s, t]) => [t, s] as [number, number]).reverse()));
  return out;
}
/** Four sides on as few pages as fit the machine. */
export function framePages(p: Project): { w: number; h: number; rings: Rings; sides: number }[] {
  type Side = [number, boolean];
  const t = tall(p), all: Side[] = [[p.width, true], [p.width, true], [p.height, false], [p.height, false]], pages: Side[][] = [];
  const width = (q: Side[]) => Math.max(...q.map(([l, tab]) => l + (tab ? 2 * TAB : 0))), high = (n: number) => n * (t + SPACE) - SPACE;
  for (const s of all) { const last = pages.at(-1); if (last && fitsMachine(p, width([...last, s]), high(last.length + 1))) last.push(s); else pages.push([s]); }
  return pages.map(q => ({ w: width(q), h: high(q.length), rings: q.flatMap(([l, tab], i) => side(p, l, tab, i * (t + SPACE))), sides: q.length }));
}
