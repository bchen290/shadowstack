import { hasFrame } from './frame';
import { bounds, inside, intersect, nearest, offset, pieceArea, pieces, ringArea, subtract, type Piece, type Pt, type Rings } from './geometry';
import { buildDepth, checkLights, lightSpace } from './lights';
import { hexLab, labDist } from './picture';
import { seenThrough } from './place';
import { fitsPrint, PRINT_MAX } from './regions';
import { glueRings, isPrinted, itemRings, shapeKey, layerRings, fitsMachine, machine, makeItem, sheet, type Item, type Layer, type Project } from './model';

export interface Issue {
  layer?: string; item?: string; level: 'error' | 'warn';
  type: 'loose' | 'unbacked' | 'thin' | 'tiny' | 'depth' | 'mat' | 'empty' | 'light' | 'print' | 'blend';
  text: string; rings: Rings;
}

/** True when a glue-on piece rests mostly on the given paper. */
export function isBacked(glue: Rings, paper: Rings): boolean {
  const b = bounds(glue), n = 13;
  let all = 0, on = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = b.x + ((i + 0.5) / n) * b.w, y = b.y + ((j + 0.5) / n) * b.h;
    if (inside(glue, x, y)) { all++; if (inside(paper, x, y)) on++; }
  }
  if (all) return on >= all * 0.5;
  // Thinner than the sampling grid, so use its outline instead.
  const pts = glue.flat();
  return pts.filter(([x, y]) => inside(paper, x, y)).length >= pts.length * 0.5;
}

/**
 * Parts narrower than w: whatever disappears when the shape is shrunk and grown back.
 * A neck joins the rest in two or more places and matters even when short. A tip joins in one place, so only long ones count.
 */
export function thinParts(r: Rings, w: number): Rings {
  const opened = offset(offset(r, -w / 2), w / 2 + 0.03);
  const found = pieces(subtract(r, opened)).filter(p => pieceArea(p) >= 0.15 * w * w);
  const long = (p: Piece) => pieceArea(p) > 3 * w * w, short = found.filter(p => !long(p));
  // Where the short ones touch the rest, worked out for all of them at once.
  const touch = short.length ? pieces(intersect(offset(short.map(p => p.outer), 0.08), opened)).filter(c => pieceArea(c) > 0.01).map(c => bounds([c.outer])) : [];
  const joins = (p: Piece) => { const b = bounds([p.outer]), e = 0.1; return touch.filter(t => t.x >= b.x - e && t.y >= b.y - e && t.x + t.w <= b.x + b.w + e && t.y + t.h <= b.y + b.h + e).length; };
  return found.filter(p => long(p) || joins(p) > 1).map(p => p.outer);
}
/** The piece the frame holds, which is the one that reaches furthest across the sheet, and every other one. */
export function loosePieces(r: Rings) {
  const span = (p: Piece) => { const b = bounds([p.outer]); return b.w * b.h; };
  const all = pieces(r).map(p => ({ p, s: span(p) })).sort((a, b) => b.s - a.s).map(x => x.p);
  return { main: all[0], loose: all.slice(1) };
}

const cache = new WeakMap<Layer, { key: string; issues: Issue[] }>();
/** Problems on one sheet. Remembered until the sheet changes. */
export function checkLayer(p: Project, l: Layer): Issue[] {
  const key = [l.id, p.minWidth, shapeKey(p, l, true), ...l.items.map(i => i.name)].join('|'), old = cache.get(l);
  if (old?.key === key) return old.issues;
  const issues = findIssues(p, l);
  cache.set(l, { key, issues });
  return issues;
}
function findIssues(p: Project, l: Layer): Issue[] {
  const out: Issue[] = [], r = layerRings(p, l), w = p.minWidth;
  if (!r.length) return [{ layer: l.id, level: 'error', type: 'empty', text: 'Nothing is left of this sheet', rings: [] }];
  const { loose } = loosePieces(r);
  if (loose.length && !l.free) out.push({ layer: l.id, level: 'error', type: 'loose', text: loose.length === 1 ? '1 piece will fall out' : `${loose.length} pieces will fall out`, rings: loose.map(x => x.outer) });
  const thin = thinParts(r, w);
  if (thin.length) out.push({ layer: l.id, level: 'warn', type: 'thin', text: `${thin.length === 1 ? '1 spot is' : `${thin.length} spots are`} thin enough to tear`, rings: thin });
  const tiny = pieces(r).flatMap(x => x.holes).filter(h => Math.abs(ringArea(h)) < w * w);
  if (tiny.length) out.push({ layer: l.id, level: 'warn', type: 'tiny', text: `${tiny.length === 1 ? '1 cut-out is' : `${tiny.length} cut-outs are`} too small to cut cleanly`, rings: tiny });
  const { w: sw, h: sh } = sheet(p), solidPart = l.items.some(i => i.kind === 'hole') ? layerRings(p, { ...l, items: l.items.filter(i => i.kind !== 'hole') }) : [];
  for (const i of l.items) if (i.kind !== 'glue') {
    const b = bounds(itemRings(i));
    if (b.x >= sw || b.y >= sh || b.x + b.w <= 0 || b.y + b.h <= 0) out.push({ layer: l.id, item: i.id, level: 'warn', type: 'empty', text: `“${i.name}” is outside the sheet`, rings: [] });
    else if (i.kind === 'hole' && !intersect(itemRings(i), solidPart).length) out.push({ layer: l.id, item: i.id, level: 'warn', type: 'empty', text: `“${i.name}” cuts nothing, because there is no paper there on this sheet`, rings: itemRings(i) });
  }
  for (const i of l.items) if (i.kind === 'glue') {
    const g = glueRings(p, i), t = thinParts(g, Math.min(w, 1.5));
    if (!g.length) out.push({ layer: l.id, item: i.id, level: 'warn', type: 'empty', text: `“${i.name}” is outside the sheet`, rings: [] });
    if (g.length && !isBacked(g, r)) out.push({ layer: l.id, item: i.id, level: 'error', type: 'unbacked', text: `Glue-on “${i.name}” has no paper behind it on this sheet`, rings: g });
    if (t.length) out.push({ layer: l.id, item: i.id, level: 'warn', type: 'thin', text: `Glue-on “${i.name}” is thin enough to tear`, rings: t });
  }
  return out;
}

export function checkProject(p: Project): Issue[] {
  const out: Issue[] = [], d = buildDepth(p), room = lightSpace(p), { w, h } = sheet(p);
  const f = (mm: number) => (p.unit === 'in' ? `${(mm / 25.4).toFixed(2)} in` : `${mm.toFixed(1)} mm`);
  if (d > p.depth && !hasFrame(p)) out.push({ level: 'error', type: 'depth', text: `${room ? `With ${f(room)} for lights, the` : 'The'} stack is ${f(d)} deep but the frame only has ${f(p.depth)}. Use thinner spacers${room ? ', a smaller light' : ''} or fewer sheets.`, rings: [] });
  const m = machine(p);
  if (!fitsMachine(p, w, h)) out.push({ level: 'warn', type: 'mat', text: `The sheets are ${f(w)} × ${f(h)}, but your machine can cut about ${f(m.w)} × ${f(m.h)}. Use a smaller frame or another mat.`, rings: [] });
  p.layers.forEach((l, i) => {
    if (!l.free) return;
    const under = i ? layerRings(p, p.layers[i - 1]) : [], lost = pieces(layerRings(p, l)).filter(x => !isBacked([x.outer, ...x.holes], under)).map(x => x.outer);
    if (lost.length) out.push({ layer: l.id, level: 'error', type: 'unbacked', text: `${lost.length === 1 ? '1 piece has' : `${lost.length} pieces have`} no paper behind to stand on`, rings: lost });
  });
  // A plain rectangle is easy to trim by hand, so only shapes the machine has to cut count.
  const large = p.layers.filter(l => isPrinted(p, l) && !(l.solid && !l.items.some(i => i.kind === 'hole')) && !fitsPrint(layerRings(p, l)));
  if (large.length) out.push({ level: 'warn', type: 'print', text: `${large.length === 1 ? `“${large[0].name}” is` : `${large.length} printed sheets are`} larger than Print Then Cut usually takes on Letter paper (about ${f(PRINT_MAX.w)} × ${f(PRINT_MAX.h)}). Use a smaller frame or larger paper, or cut the outer edges by hand.`, rings: [] });
  // With lights, a hole shows by its glow. On printed sheets the picture does the work.
  if (!p.lights) for (const l of p.layers.slice(1)) if (!isPrinted(p, l)) for (const i of l.items) if (i.kind === 'hole') {
    const s = seenThrough(p, l, i), like = s.filter(x => labDist(hexLab(x.color), hexLab(l.color)) < 0.0016).reduce((n, x) => n + x.share, 0);
    if (like > 0.6) out.push({ layer: l.id, item: i.id, level: 'warn', type: 'blend', text: `“${i.name}” hardly shows, because the paper behind it has almost the same color`, rings: itemRings(i) });
  }
  for (const x of checkLights(p)) out.push({ ...x, type: 'light', rings: [] });
  return out;
}

/** Strips joining each loose piece to the nearest attached paper, except across gaps wider than reach. */
export function makeBridges(p: Project, l: Layer, reach = Infinity): Item[] {
  const width = Math.max(p.minWidth * 1.3, 2), out: Item[] = [];
  const { main, loose } = loosePieces(layerRings(p, l));
  if (!main) return out;
  // Remember the shortest link of every loose piece, and compare it only with paper attached since.
  const wait = loose.map(piece => ({ piece, link: nearest([piece.outer], [main.outer, ...main.holes]) }));
  while (wait.length) {
    let bi = 0;
    for (let i = 1; i < wait.length; i++) if (wait[i].link.d < wait[bi].link.d) bi = i;
    if (wait[bi].link.d > reach) break;
    const [{ piece: done, link: best }] = wait.splice(bi, 1);
    const len = best.d || 1, ux = best.d ? (best.b[0] - best.a[0]) / len : 1, uy = best.d ? (best.b[1] - best.a[1]) / len : 0, e = width;
    const at = (t: number, s: number): Pt => [best.a[0] + ux * t - uy * s, best.a[1] + uy * t + ux * s];
    const item = makeItem('Bridge', 'bridge', [[at(-e, -width / 2), at(best.d + e, -width / 2), at(best.d + e, width / 2), at(-e, width / 2)]]);
    out.push(item);
    const added: Rings = [done.outer, ...done.holes, ...itemRings(item)];
    for (const x of wait) { const n = nearest([x.piece.outer], added); if (n.d < x.link.d) x.link = n; }
  }
  return out;
}
