import { checkLayer, checkProject } from './checks';
import { colorName } from './colors';
import { bounds, pathData, pieces, union, type Rings } from './geometry';
import { backPanel, buildDepth, FOAM, frameCopies, isRoute, lightFrame, lightSpace, lightsOf, PARTS, route, routeLength, vellumFirst } from './lights';
import { fitsMachine, glueRings, isPrinted, layerRings, sheet, type Item, type Layer, type Project } from './model';
import { framePages, frameSizes, hasFrame } from './frame';
import { nest } from './saver';
import { canFold, foldPages, rises, spacerCount, spacerFrame } from './spacers';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sheet';
export { slug };

/** The project's picture as an SVG pattern, and the fill that shows a sheet with or without it. */
export const pictureDef = (p: Project, id: string) => (p.picture && p.layers.some(l => l.photo) ? `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${p.picture.x}" y="${p.picture.y}" width="${p.picture.w}" height="${p.picture.h}"><image href="${p.picture.src}" width="${p.picture.w}" height="${p.picture.h}" preserveAspectRatio="none"/></pattern>` : '');
export const fillOf = (p: Project, l: Layer, id: string) => (l.photo && p.picture ? `url(#${id})` : l.color);

/** A numbered glue-on piece, or one part of it, where it sits in a cut file. */
export interface Part { no: number; item: Item; rings: Rings }
export interface CutFile {
  file: string; color: string; w: number; h: number;
  /** Paths to write. One path keeps everything in place when the file is uploaded. */
  shapes: { rings: Rings; id: string }[];
  parts: Part[]; layer: number | null;
  /** What to cut it from, for sheets that belong to the lights. */
  light?: string;
  /** A picture file to print and cut, instead of an SVG to cut from colored paper. */
  print?: boolean;
}
/** Every glue-on that has something to cut, numbered in the order it is used. */
export function glueNumbers(p: Project): Map<string, number> {
  const no = new Map<string, number>();
  // Glue-ons on a printed sheet are simply printed in place.
  for (const l of p.layers) if (!isPrinted(p, l)) for (const i of l.items) if (i.kind === 'glue' && glueRings(p, i).length) no.set(i.id, no.size + 1);
  return no;
}
const folded = (p: Project) => p.spacers === 'fold' && canFold(p);
/** The files to cut, shared by the export and the instructions. */
export function cutFiles(p: Project): CutFile[] {
  const { w, h } = sheet(p), no = glueNumbers(p), out: CutFile[] = [], bins = p.pack && !p.layers.some(l => isPrinted(p, l)) ? nest(p) : [], pack = bins.length > 0;
  p.layers.forEach((l, i) => {
    if (isPrinted(p, l)) {
      const glued = l.items.filter(x => x.kind === 'glue').flatMap(x => glueRings(p, x));
      out.push({ file: `${String(i + 1).padStart(2, '0')}-${slug(l.name)}.png`, color: l.color, w, h, shapes: [{ rings: glued.length ? union(layerRings(p, l), glued) : layerRings(p, l), id: slug(l.name) }], parts: [], layer: i, print: true });
      return;
    }
    const n = String(i + 1).padStart(2, '0'), parts = bins.filter(b => b.layer === l).flatMap(b => b.parts).map(q => ({ no: no.get(q.item.id)!, item: q.item, rings: q.rings }));
    out.push({ file: `${n}-${slug(l.name)}.svg`, color: l.color, w, h, shapes: [{ rings: [...layerRings(p, l), ...parts.flatMap(q => q.rings)], id: slug(l.name) }], parts, layer: i });
    if (pack) return;
    const groups = new Map<string, Item[]>();
    for (const it of l.items) if (no.has(it.id)) groups.set(it.color, [...(groups.get(it.color) ?? []), it]);
    // Pieces of one color can overlap here (a pupil on an eye, say), so each stays a separate path.
    [...groups].forEach(([color, items], k) => out.push({ file: `${n}-glue-on-${k + 1}-${slug(items[0].name)}.svg`, color, w, h, shapes: items.map(it => ({ rings: glueRings(p, it), id: slug(it.name) })), parts: items.map(it => ({ no: no.get(it.id)!, item: it, rings: glueRings(p, it) })), layer: null }));
  });
  bins.filter(b => !b.layer).forEach((b, k) => {
    const all = b.parts.flatMap(q => q.rings), box = bounds(all), move = (r: Rings): Rings => r.map(q => q.map(([x, y]) => [x - box.x, y - box.y] as [number, number]));
    out.push({ file: `small-pieces-${k + 1}.svg`, color: b.color, w: box.w, h: box.h, shapes: [{ rings: move(all), id: `small-pieces-${k + 1}` }], parts: b.parts.map(q => ({ no: no.get(q.item.id)!, item: q.item, rings: move(q.rings) })), layer: null });
  });
  const gaps = spacerCount(p), size = p.unit === 'in' ? `${(p.spacer / 25.4).toFixed(2)} in` : `${p.spacer.toFixed(1)} mm`;
  if (gaps && p.spacers === 'frame') out.push({ file: 'spacer-frame.svg', color: '#d9d4c8', w, h, shapes: [{ rings: spacerFrame(p), id: 'spacer-frame' }], parts: [], layer: null, light: `${gaps} × thick card or foam board, ${size} thick` });
  if (gaps && folded(p)) foldPages(p).forEach((q, k) => out.push({ file: `folded-spacers-${k + 1}.svg`, color: '#d9d4c8', w: q.w, h: q.h, shapes: [{ rings: q.rings, id: `folded-spacers-${k + 1}` }], parts: [], layer: null, light: `${q.strips} spacers, any cardstock` }));
  if (hasFrame(p)) framePages(p).forEach((q, k, all) => out.push({ file: `paper-frame${all.length > 1 ? `-${k + 1}` : ''}.svg`, color: p.frame!, w: q.w, h: q.h, shapes: [{ rings: q.rings, id: `paper-frame-${k + 1}` }], parts: [], layer: null, light: `${q.sides} sides of the frame, heavy ${colorName(p.frame!)} cardstock` }));
  if (p.lights) {
    const add = (file: string, color: string, rings: Rings, light: string) => out.push({ file, color, w, h, shapes: [{ rings, id: slug(file.replace('.svg', '')) }], parts: [], layer: null, light });
    const n = frameCopies(p), mm = (v: number) => (p.unit === 'in' ? `${(v / 25.4).toFixed(2)} in` : `${v.toFixed(1)} mm`);
    if (lightSpace(p)) add('light-frame.svg', '#d9d4c8', lightFrame(p), `${n} × foam board, ${mm(FOAM)} thick`);
    if (p.lights.diffuser && !vellumFirst(p)) add('light-spreader.svg', '#f4f1ea', [[[0, 0], [w, 0], [w, h], [0, h]]], '1 × vellum or tracing paper');
    add('back-panel.svg', '#cfc8bb', backPanel(p), '1 × thick card');
  }
  return out;
}
/** Size of what is really cut, which is the size a cutting app shows. */
export const cutSize = (f: CutFile) => bounds(f.shapes.flatMap(s => s.rings));
/** A square of known size, to catch a cutting app that changes sizes. */
export const checkSquare = (p: Project) => (p.unit === 'in' ? 25.4 : 50);

/** Printable step-by-step instructions as one self-contained page. */
export function guideHtml(p: Project): string {
  const { w, h } = sheet(p), files = cutFiles(p), numbers = glueNumbers(p), n = p.layers.length, inches = p.unit === 'in';
  const f = (mm: number) => (inches ? `${(mm / 25.4).toFixed(2)} in (${mm.toFixed(1)} mm)` : `${mm.toFixed(1)} mm (${(mm / 25.4).toFixed(2)} in)`);
  const plural = (k: number, s: string) => `${k} ${s}${k === 1 ? '' : 's'}`;
  const chip = (c: string) => `<i style="background:${c}"></i>`;
  const tick = (html: string) => `<li><label><input type="checkbox"> <span>${html}</span></label></li>`;
  const problems = [...checkProject(p), ...p.layers.flatMap(l => checkLayer(p, l).map(x => ({ ...x, text: `${l.name}: ${x.text}` })))];

  const papers = new Map<string, { names: string[]; scraps: string[] }>();
  const paper = (c: string) => { let q = papers.get(c); if (!q) papers.set(c, (q = { names: [], scraps: [] })); return q; };
  const printed = p.layers.filter(l => isPrinted(p, l)), cutToo = printed.length < n;
  for (const l of p.layers) if (!isPrinted(p, l)) { paper(l.color).names.push(l.name); for (const x of l.items) if (numbers.has(x.id)) paper(x.color).scraps.push(x.name); }
  if (p.lights && vellumFirst(p) && !isPrinted(p, p.layers[0])) { const q = paper(p.layers[0].color); q.names.shift(); if (!q.names.length && !q.scraps.length) papers.delete(p.layers[0].color); }
  const unique = (a: string[]) => [...new Set(a)].map(esc).join(', ');
  const supplies = [...papers].map(([c, q]) => tick(`${chip(c)}<b>${q.names.length ? plural(q.names.length, 'sheet') : 'Scraps'}</b> of ${colorName(c)} cardstock <code>${c}</code> for ${unique([...q.names, ...q.scraps])}`));
  if (printed.length) supplies.push(tick(`<b>${plural(printed.length, 'sheet')}</b> of white cardstock that your printer takes, and a color printer`));
  const rise = rises(p);
  const foam = rise.reduce((a, b) => a + b, 0) * 2 * (w + h), L = p.lights, lit = lightsOf(p), strip = L?.parts.find(x => x.kind === 'strip'), fairy = L?.parts.find(x => x.kind === 'fairy'), see = vellumFirst(p), hasGlue = numbers.size > 0;
  if (hasFrame(p)) supplies.push(tick(`<b>${plural(framePages(p).length, 'sheet')}</b> of heavy ${colorName(p.frame!)} cardstock for the frame, 250 to 300 g/m² (90 to 110 lb cover)`), tick(`Optional: clear acetate, ${f(w)} × ${f(h)}, to go in front like glass`));
  else supplies.push(tick(`A frame at least ${f(p.width)} × ${f(p.height)} inside, with ${f(buildDepth(p))} or more of usable depth`));
  if (p.layers.some(l => l.free)) supplies.push(tick(`Foam squares, ${f(p.spacer)} thick, to raise the separate pieces`));
  if (foam && p.spacers === 'frame') supplies.push(tick(`Thick card or foam board for the spacers: <b>${spacerCount(p)}</b> of <code>spacer-frame.svg</code>, each ${f(p.spacer)} thick. With thinner card, cut more and glue them together until they are that thick.`));
  else if (foam && folded(p)) supplies.push(tick(`<b>${plural(foldPages(p).length, 'sheet')}</b> of any cardstock for the folded spacers. Nobody sees them, so leftovers are fine`));
  else if (foam) supplies.push(tick(`Foam tape or foam board, ${f(p.spacer)} thick: about ${inches ? `${Math.ceil(foam / 304.8)} ft` : `${(Math.ceil(foam / 100) / 10).toFixed(1)} m`}, cut into strips narrower than the ${f(p.border)} border`));
  supplies.push(tick(`${hasGlue ? 'Craft glue with a fine tip, tweezers and a' : 'A'} cutting mat${fitsMachine(p, w, h) ? '' : ' and a machine that can take sheets this large'}`));

  const spacerSteps = foam && folded(p) ? `<h2>Fold the spacers</h2><ul>${['Fold each strip along the dashed lines, always the same way, until it closes into a hollow bar.', 'Glue the narrow flap inside the last side, and hold it until it sticks.', `Each gap needs four: two long ones for the top and bottom, and two that fit between them for the sides. You need ${4 * spacerCount(p)} in total.`].map(tick).join('')}</ul>` : '';
  const F = frameSizes(p), frameSteps = `<h2>Make the frame</h2><ul>${[
    `Each side has a front face (${f(F.face)}), a wall (${f(F.wall)}) and a flap for the back. Fold all the dashed lines the same way.`,
    'The two sides with tabs are the top and bottom. Their fronts have square ends, and the fronts of the other two have slanted ends.',
    'Glue the tabs of the top piece inside the walls of the two sides. The slanted fronts go on top of the square ones. Do the same with the bottom piece, and check that the corners are square.',
    'Let it dry lying face down, with something flat inside to hold the shape.',
    'Using acetate? Put it in first. Then put the stack in face first. It should slide in easily and touch the front.',
    `${L ? 'Cut a small notch in the wall where the wire comes out. ' : ''}Fold the four flaps over the back. Use double-sided tape on them if you may want to open it again, or glue if not.`,
  ].map(tick).join('')}`;
  const sheetFile = p.layers.map((_, i) => files.find(x => x.layer === i)!.file);
  const long = (mm: number) => (inches ? `${(mm / 304.8).toFixed(1)} ft` : `${(mm / 1000).toFixed(2)} m`), stripMm = strip ? Math.floor((routeLength(route(p, 'strip')) - 10) / 50) * 50 : 0;
  if (L) {
    for (const x of L.parts) supplies.push(tick(x.kind === 'strip' ? `USB (5 V) LED strip, ${PARTS.strip.w} mm wide: about ${long(stripMm)}, cut at the nearest mark below that` : x.kind === 'fairy' ? `Thin-wire fairy lights: up to ${long(routeLength(route(p, 'fairy')))}` : `${esc(x.name)}: the design allows ${f(x.w)} × ${f(x.h)}, ${f(x.d)} deep. <b>Measure yours first.</b>`));
    supplies.push(tick(`Foam board for the light frame, ${f(FOAM)} thick (${frameCopies(p)} cut the same), and thick card for the back`));
    if (L.diffuser) supplies.push(tick(`<b>1 sheet</b> of vellum or tracing paper to spread the light${see ? `, for ${esc(p.layers[0].name)}` : ''}`));
  }
  let under = '';
  const pic = 'shadowbox-picture';
  const steps = p.layers.map((l, i) => {
    const drawn = l.items.filter(x => numbers.has(x.id)), label = numbers;
    const shapes = drawn.map(x => ({ id: x.id, rings: glueRings(p, x), color: x.color }));
    const art = `<g filter="url(#s)"><path fill="${fillOf(p, l, pic)}" fill-rule="evenodd" d="${pathData(layerRings(p, l))}"/>${(isPrinted(p, l) ? l.items.filter(x => x.kind === 'glue').map(x => ({ color: x.color, rings: glueRings(p, x) })) : shapes).map(x => `<path fill="${x.color}" fill-rule="evenodd" d="${pathData(x.rings)}"/>`).join('')}</g>`;
    const r = Math.max(w, h) * 0.02;
    // Pieces can sit on top of each other, so move a number aside, with a line back to its piece, when its spot is taken.
    const spots: { x: number; y: number }[] = [];
    const drawnMarks = shapes.map(x => {
      const b = bounds(x.rings), cx = b.x + b.w / 2, cy = b.y + b.h / 2, free = (q: { x: number; y: number }) => q.x > r && q.y > r && q.x < w - r && q.y < h - r && spots.every(s => Math.hypot(s.x - q.x, s.y - q.y) > 2.3 * r);
      let at = { x: cx, y: cy };
      for (let k = 0; k < 160 && !free(at); k++) { const d = r * (2.4 + 1.2 * Math.floor(k / 16)), g = (k % 16) * (Math.PI / 8); at = { x: cx + d * Math.cos(g), y: cy + d * Math.sin(g) }; }
      spots.push(at);
      return { line: `<path d="${pathData(x.rings)}" fill="none" stroke="#e0261b" stroke-width="${r / 5}"/><path d="M${cx} ${cy}L${at.x} ${at.y}" stroke="#e0261b" stroke-width="${r / 5}"/>`, badge: `<circle cx="${at.x}" cy="${at.y}" r="${r}" fill="#fff" stroke="#e0261b" stroke-width="${r / 6}"/><text x="${at.x}" y="${at.y + r * 0.4}" font-size="${r * 1.15}" text-anchor="middle" fill="#b0150c">${label.get(x.id)}</text>` };
    });
    const marks = drawnMarks.map(m => m.line).join('') + drawnMarks.map(m => m.badge).join('');
    const bridges = l.items.filter(x => x.kind === 'bridge').length, todo: string[] = [];
    todo.push(tick(`Take the ${isPrinted(p, l) ? 'printed ' : chip(l.color)}<b>${esc(l.name)}</b> ${l.free ? (pieces(layerRings(p, l)).length === 1 ? 'piece' : 'pieces') : 'sheet'} <code>${sheetFile[i]}</code>.${!i && see ? ' <b>Cut this one from vellum or tracing paper</b>, in this color or white, so the light shines through.' : ''}${bridges ? ` Keep its ${plural(bridges, 'thin bridge')}: ${bridges === 1 ? 'it holds a piece' : 'they hold pieces'} in place.` : ''}`));
    for (const x of drawn) todo.push(tick(`Glue on piece ${label.get(x.id)}, ${chip(x.color)}<b>${esc(x.name)}</b>, where the picture shows it.`));
    if (drawn.length) todo.push(tick('Let the glue dry flat.'));
    todo.push(tick(l.free ? `Stick foam squares to the back, close to the edges${i ? '' : ' of each piece'}. ${l.photo ? `The sheet behind is printed blurred where ${pieces(layerRings(p, l)).length === 1 ? 'the piece goes. Press it' : 'the pieces go. Press each one'} down there.` : 'Press each piece down where the picture shows it.'}` : i ? `Turn the sheet over and ${p.spacers === 'frame' ? 'glue a spacer frame' : folded(p) ? 'glue folded spacers' : 'stick spacers'}${rise[i] > 1 ? `, <b>${rise[i]} on top of each other</b>,` : ''} along all four sides of the border. Then line up the corners and press it onto the stack.` : 'Lay it face up. This is the back of the stack.'));
    const picture = (body: string, cap: string) => `<figure><svg viewBox="0 0 ${w} ${h}">${body}</svg><figcaption>${cap}</figcaption></figure>`;
    // The printed sheet is blurred there, so don't show the picture where the next piece will go.
    const ahead = p.layers[i + 1], place = l.photo && ahead?.free && ahead.photo ? `<path fill="#fff" fill-opacity=".82" stroke="#24424f" stroke-width=".6" stroke-dasharray="2 1.5" fill-rule="evenodd" d="${pathData(layerRings(p, ahead))}"/>` : '';
    const html = `<section><h3>${i + 1}. ${esc(l.name)}</h3><div class="row"><div class="pics">${drawn.length ? picture(art + marks, 'Where the pieces go') : ''}${picture(under + art + place, place ? 'The stack so far. The next piece goes on the pale area' : 'The stack so far')}</div><ul>${todo.join('')}</ul></div></section>`;
    under += art;
    return html;
  });
  const size = (x: CutFile) => { const b = cutSize(x); return inches ? `${(b.w / 25.4).toFixed(2)} × ${(b.h / 25.4).toFixed(2)} in` : `${b.w.toFixed(1)} × ${b.h.toFixed(1)} mm`; };
  const nos = (x: CutFile) => [...new Set(x.parts.map(q => q.no))].sort((a, b) => a - b).join(', ');
  const cutRows = files.map(x => tick(`${chip(x.color)}<code>${x.file}</code> <b>${size(x)}</b>${x.print ? ', print' : printed.length && !x.light ? ', cut from colored paper' : ''}${x.light ? `, ${x.light}` : ''}${x.parts.length ? ` with ${nos(x).includes(',') ? 'pieces' : 'piece'} ${nos(x)}` : ''}`)).join('');
  // Pieces fitted into leftover paper are out of place, so show which is which.
  const maps = p.pack ? files.filter(x => x.parts.length).map(x => {
    const k = Math.max(x.w, x.h), r = Math.max(k * 0.028, 2);
    const tags = x.parts.map(q => { const b = bounds(q.rings), cx = b.x + b.w / 2, cy = b.y + b.h / 2; return `<path d="${pathData(q.rings)}" fill="${x.color}" fill-rule="evenodd" stroke="#e0261b" stroke-width="${r / 5}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="#e0261b" stroke-width="${r / 6}"/><text x="${cx}" y="${cy + r * 0.4}" font-size="${r * 1.15}" text-anchor="middle" fill="#b0150c">${q.no}</text>`; }).join('');
    return `<figure><svg style="max-width:${Math.max(70, Math.round((230 * x.w) / w))}px" viewBox="${-r} ${-r} ${x.w + 2 * r} ${x.h + 2 * r}"><path fill="${x.color}" fill-rule="evenodd" d="${x.shapes.map(s => pathData(s.rings)).join('')}"/>${tags}</svg><figcaption>${x.file}</figcaption></figure>`;
  }).join('') : '';
  const sq = checkSquare(p);
  const lightSteps = !L ? '' : `<h2>Add the lights</h2><ul>${[
    lit.length ? 'Switch the lights on before you build anything, to check that they all work.' : '',
    lightSpace(p) ? `Cut ${frameCopies(p)} of <code>light-frame.svg</code> from foam board and glue them into one stack, ${f(lightSpace(p))} tall. Most cutting machines can’t cut foam board, so use the file as a template and cut it by hand.` : '',
    strip ? `Cut the strip at a marked line, to about ${long(stripMm)}. Stick it to the inner wall of the light frame, facing inwards. Bend it gently at the corners instead of folding it.` : '',
    fairy ? 'Tape the fairy lights to the back panel in loose rows. Don’t let the wire cross itself tightly.' : '',
    ...L.parts.filter(x => !isRoute(x.kind)).map(x => `Fix “${esc(x.name)}” ${x.place === 'back' ? 'to the outside of the back panel' : 'to the inside of the back panel'}, ${f(x.x)} from the left and ${f(x.y)} from the top, seen from the front.`),
    L.exit !== 'none' ? `Lead the wire out through the notch at the ${L.exit === 'left' || L.exit === 'right' ? `${L.exit} side, seen from the front` : L.exit} of the light frame.` : '',
    L.diffuser && !see ? 'Glue <code>light-spreader.svg</code>, cut from vellum or tracing paper, to the back of the first sheet.' : '',
    'Glue the light frame behind the paper stack. Look at it in a dark room: if you see bright dots, add another layer of tracing paper.',
    'Leave it on for an hour while you watch it. If anything feels hot, switch it off and don’t use it.',
    'Close the back so you can still open it to change batteries. Keep the slots at the top clear.',
  ].filter(Boolean).map(tick).join('')}</ul><div class="warn"><p><b>Stay safe.</b> Use only low-voltage LEDs (USB or batteries), never mains wiring, ordinary bulbs or real candles. Follow the instructions that came with your lights, especially if they say not to enclose them. Don’t leave them on unattended. Keep button batteries away from children: they are dangerous if swallowed.</p></div>`;

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.name)}: instructions</title><style>
body{font:16px/1.5 system-ui,"Segoe UI",sans-serif;max-width:860px;margin:32px auto;padding:0 16px;color:#1d2b2a}h1{margin-bottom:4px}h2{margin:36px 0 8px;border-top:1px solid #cfd6d2;padding-top:20px}h3{margin:0 0 8px}
section{margin:24px 0;break-inside:avoid}.row{display:flex;gap:24px;align-items:flex-start}.pics{width:250px;flex:none}figure{margin:0 0 12px}svg{display:block;width:100%;background:#e6ebe8}figcaption{font-size:13px;color:#5d6b69}.hero{width:min(380px,100%)}.maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px}.maps figure{break-inside:avoid}
ul,ol{padding-left:22px}ul{list-style:none;padding:0;margin:0}li{margin:6px 0}label{display:flex;gap:9px;align-items:baseline}i{display:inline-block;width:15px;height:15px;border-radius:4px;border:1px solid #0003;margin-right:6px;vertical-align:-2px}code{font-size:13px;color:#4a5856;overflow-wrap:anywhere}.warn{border-left:4px solid #b3261e;padding:4px 14px;background:#fbeeed}
@media(max-width:640px){.row{flex-direction:column}}@media print{body{margin:0}i,svg{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style>
<svg width="0" height="0" style="position:absolute"><filter id="s"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-opacity=".4"/></filter>${pictureDef(p, pic)}</svg>
<h1>${esc(p.name)}</h1><p>${plural(n, 'sheet')} of paper, each ${f(w)} × ${f(h)}. The finished stack is ${f(buildDepth(p))} deep${L ? `, with ${f(lightSpace(p))} of that for lights` : ''}.</p><svg class="hero" viewBox="0 0 ${w} ${h}">${under}</svg>
${problems.length ? `<div class="warn"><p><b>Fix these before you cut:</b></p><ul>${problems.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul></div>` : ''}
<h2>What you need</h2><ul>${supplies.join('')}</ul>
${printed.length ? `<h2>Print and cut</h2><p>For the files that end in <code>.png</code>. The names below are from Cricut Design Space; other apps have a similar feature.</p><ol><li><b>Upload</b> a <code>.png</code> file. Its background is already see-through. Choose the full-color option, <b>Flat Graphic</b> or <b>Print Then Cut</b>, not a single-layer cut image.</li><li><b>Check the size</b> against the list below. If it is different, lock the proportions and type the width.</li><li>Press <b>Make It</b> and send the page to your printer with scaling at <b>100%</b>. “Fit to page” changes the size and spoils the cut.</li><li>Let the ink dry, put the page on the mat, and let the machine read the marks and cut.</li><li>A plain rectangle, such as the background, can be printed and trimmed with a ruler and knife.</li></ol>` : ''}${cutToo ? '' : `<p>Files to print:</p><ul>${cutRows}</ul>`}${cutToo ? '' : '<!--'}<h2>${printed.length ? 'Cut the colored paper' : 'Cut'}</h2><ol><li><b>Check that your app keeps sizes.</b> Upload <code>size-check.svg</code> and add it to the canvas. It must be exactly ${sq < 30 ? '1 × 1 in' : '50 × 50 mm'}. If it isn’t, every other file will be off by the same amount.</li><li>Cut one sheet first to test your paper and blade.</li><li>Upload a file to your cutting app. In Cricut Design Space, use <b>Upload</b>, then add the image to the canvas.</li><li><b>Check the size.</b> ${printed.length || p.layers.some(l => l.free) ? '' : `Every numbered sheet must be ${f(w)} × ${f(h)}. `}The list below shows the size of every file. If one is different, lock the proportions and type the width.</li><li>Choose the setting that matches your cardstock, load the paper in the color shown, and cut.</li><li>Turn the mat over and peel the mat away from the paper, not the paper from the mat. This keeps thin parts flat.</li></ol>
<p>Files:</p><ul>${cutRows}</ul>${cutToo ? '' : '-->'}${maps ? `<h3>Which small piece is which</h3><p>These pieces are cut from leftover paper. Write the number on the back of each one as you peel it off.</p><div class="maps">${maps}</div>` : ''}
${spacerSteps}<h2>Put it together</h2><p>Work from the back to the front. Stack everything once without glue to check the order.</p>${steps.join('')}
${lightSteps}${hasFrame(p) ? frameSteps : `<h2>Finish</h2><ul>${tick('Check that the stack slides into the frame before any glue is fully dry.')}${tick('Clean the inside of the glass, put the stack in face first, and close the back.')}`}${L ? '' : tick('Lighting it? Leave extra depth behind the first sheet, use battery LEDs that stay cool, and swap that sheet for thin or translucent paper so light gets through.')}</ul></html>`;
}
