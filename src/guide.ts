import { checkLayer, checkProject } from './checks';
import { colorName } from './colors';
import { bounds, pathData, type Rings } from './geometry';
import { fitsMachine, glueRings, layerRings, sheet, stackDepth, type Item, type Project } from './model';
import { nest } from './saver';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sheet';
export { slug };

/** A numbered glue-on piece, or one part of it, where it sits in a cut file. */
export interface Part { no: number; item: Item; rings: Rings }
export interface CutFile {
  file: string; color: string; w: number; h: number;
  /** Paths to write. One path keeps everything in place when the file is uploaded. */
  shapes: { rings: Rings; id: string }[];
  parts: Part[]; layer: number | null;
}
/** Every glue-on that has something to cut, numbered in the order it is used. */
export function glueNumbers(p: Project): Map<string, number> {
  const no = new Map<string, number>();
  for (const l of p.layers) for (const i of l.items) if (i.kind === 'glue' && glueRings(p, i).length) no.set(i.id, no.size + 1);
  return no;
}
/** The files to cut, shared by the export and the instructions. */
export function cutFiles(p: Project): CutFile[] {
  const { w, h } = sheet(p), no = glueNumbers(p), out: CutFile[] = [], bins = p.pack ? nest(p) : [];
  p.layers.forEach((l, i) => {
    const n = String(i + 1).padStart(2, '0'), parts = bins.filter(b => b.layer === l).flatMap(b => b.parts).map(q => ({ no: no.get(q.item.id)!, item: q.item, rings: q.rings }));
    out.push({ file: `${n}-${slug(l.name)}.svg`, color: l.color, w, h, shapes: [{ rings: [...layerRings(p, l), ...parts.flatMap(q => q.rings)], id: slug(l.name) }], parts, layer: i });
    if (p.pack) return;
    const groups = new Map<string, Item[]>();
    for (const it of l.items) if (no.has(it.id)) groups.set(it.color, [...(groups.get(it.color) ?? []), it]);
    // Pieces of one color can overlap here (a pupil on an eye, say), so each stays a separate path.
    [...groups].forEach(([color, items], k) => out.push({ file: `${n}-glue-on-${k + 1}-${slug(items[0].name)}.svg`, color, w, h, shapes: items.map(it => ({ rings: glueRings(p, it), id: slug(it.name) })), parts: items.map(it => ({ no: no.get(it.id)!, item: it, rings: glueRings(p, it) })), layer: null }));
  });
  bins.filter(b => !b.layer).forEach((b, k) => {
    const all = b.parts.flatMap(q => q.rings), box = bounds(all), move = (r: Rings): Rings => r.map(q => q.map(([x, y]) => [x - box.x, y - box.y] as [number, number]));
    out.push({ file: `small-pieces-${k + 1}.svg`, color: b.color, w: box.w, h: box.h, shapes: [{ rings: move(all), id: `small-pieces-${k + 1}` }], parts: b.parts.map(q => ({ no: no.get(q.item.id)!, item: q.item, rings: move(q.rings) })), layer: null });
  });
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
  for (const l of p.layers) { paper(l.color).names.push(l.name); for (const x of l.items) if (numbers.has(x.id)) paper(x.color).scraps.push(x.name); }
  const unique = (a: string[]) => [...new Set(a)].map(esc).join(', ');
  const supplies = [...papers].map(([c, q]) => tick(`${chip(c)}<b>${q.names.length ? plural(q.names.length, 'sheet') : 'Scraps'}</b> of ${colorName(c)} cardstock <code>${c}</code> for ${unique([...q.names, ...q.scraps])}`));
  const foam = Math.max(0, n - 1) * 2 * (w + h), hasGlue = numbers.size > 0;
  supplies.push(tick(`A frame at least ${f(p.width)} × ${f(p.height)} inside, with ${f(stackDepth(p))} or more of usable depth`));
  if (n > 1) supplies.push(tick(`Foam tape or foam board, ${f(p.spacer)} thick: about ${inches ? `${Math.ceil(foam / 304.8)} ft` : `${(Math.ceil(foam / 100) / 10).toFixed(1)} m`}, cut into strips narrower than the ${f(p.border)} border`));
  supplies.push(tick(`${hasGlue ? 'Craft glue with a fine tip, tweezers and a' : 'A'} cutting mat${fitsMachine(p, w, h) ? '' : ' and a machine that can take sheets this large'}`));

  const sheetFile = p.layers.map((_, i) => files.find(x => x.layer === i)!.file);
  let under = '';
  const steps = p.layers.map((l, i) => {
    const drawn = l.items.filter(x => numbers.has(x.id)), label = numbers;
    const shapes = drawn.map(x => ({ id: x.id, rings: glueRings(p, x), color: x.color }));
    const art = `<g filter="url(#s)"><path fill="${l.color}" fill-rule="evenodd" d="${pathData(layerRings(p, l))}"/>${shapes.map(x => `<path fill="${x.color}" fill-rule="evenodd" d="${pathData(x.rings)}"/>`).join('')}</g>`;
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
    todo.push(tick(`Take the ${chip(l.color)}<b>${esc(l.name)}</b> sheet <code>${sheetFile[i]}</code>.${bridges ? ` Keep its ${plural(bridges, 'thin bridge')}: ${bridges === 1 ? 'it holds a piece' : 'they hold pieces'} in place.` : ''}`));
    for (const x of drawn) todo.push(tick(`Glue on piece ${label.get(x.id)}, ${chip(x.color)}<b>${esc(x.name)}</b>, where the picture shows it.`));
    if (drawn.length) todo.push(tick('Let the glue dry flat.'));
    todo.push(tick(i ? `Turn the sheet over and stick spacers along all four sides of the border. Then line up the corners and press it onto the stack.` : 'Lay it face up. This is the back of the stack.'));
    const picture = (body: string, cap: string) => `<figure><svg viewBox="0 0 ${w} ${h}">${body}</svg><figcaption>${cap}</figcaption></figure>`;
    const html = `<section><h3>${i + 1}. ${esc(l.name)}</h3><div class="row"><div class="pics">${drawn.length ? picture(art + marks, 'Where the pieces go') : ''}${picture(under + art, 'The stack so far')}</div><ul>${todo.join('')}</ul></div></section>`;
    under += art;
    return html;
  });
  const size = (x: CutFile) => { const b = cutSize(x); return inches ? `${(b.w / 25.4).toFixed(2)} × ${(b.h / 25.4).toFixed(2)} in` : `${b.w.toFixed(1)} × ${b.h.toFixed(1)} mm`; };
  const nos = (x: CutFile) => [...new Set(x.parts.map(q => q.no))].sort((a, b) => a - b).join(', ');
  const cutRows = files.map(x => tick(`${chip(x.color)}<code>${x.file}</code> <b>${size(x)}</b>${x.parts.length ? ` with ${nos(x).includes(',') ? 'pieces' : 'piece'} ${nos(x)}` : ''}`)).join('');
  // Pieces fitted into leftover paper are out of place, so show which is which.
  const maps = p.pack ? files.filter(x => x.parts.length).map(x => {
    const k = Math.max(x.w, x.h), r = Math.max(k * 0.028, 2);
    const tags = x.parts.map(q => { const b = bounds(q.rings), cx = b.x + b.w / 2, cy = b.y + b.h / 2; return `<path d="${pathData(q.rings)}" fill="${x.color}" fill-rule="evenodd" stroke="#e0261b" stroke-width="${r / 5}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff" stroke="#e0261b" stroke-width="${r / 6}"/><text x="${cx}" y="${cy + r * 0.4}" font-size="${r * 1.15}" text-anchor="middle" fill="#b0150c">${q.no}</text>`; }).join('');
    return `<figure><svg style="max-width:${Math.max(70, Math.round((230 * x.w) / w))}px" viewBox="${-r} ${-r} ${x.w + 2 * r} ${x.h + 2 * r}"><path fill="${x.color}" fill-rule="evenodd" d="${x.shapes.map(s => pathData(s.rings)).join('')}"/>${tags}</svg><figcaption>${x.file}</figcaption></figure>`;
  }).join('') : '';
  const sq = checkSquare(p);

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.name)}: instructions</title><style>
body{font:16px/1.5 system-ui,"Segoe UI",sans-serif;max-width:860px;margin:32px auto;padding:0 16px;color:#1d2b2a}h1{margin-bottom:4px}h2{margin:36px 0 8px;border-top:1px solid #cfd6d2;padding-top:20px}h3{margin:0 0 8px}
section{margin:24px 0;break-inside:avoid}.row{display:flex;gap:24px;align-items:flex-start}.pics{width:250px;flex:none}figure{margin:0 0 12px}svg{display:block;width:100%;background:#e6ebe8}figcaption{font-size:13px;color:#5d6b69}.hero{width:min(380px,100%)}.maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px}.maps figure{break-inside:avoid}
ul,ol{padding-left:22px}ul{list-style:none;padding:0;margin:0}li{margin:6px 0}label{display:flex;gap:9px;align-items:baseline}i{display:inline-block;width:15px;height:15px;border-radius:4px;border:1px solid #0003;margin-right:6px;vertical-align:-2px}code{font-size:13px;color:#4a5856;overflow-wrap:anywhere}.warn{border-left:4px solid #b3261e;padding:4px 14px;background:#fbeeed}
@media(max-width:640px){.row{flex-direction:column}}@media print{body{margin:0}i,svg{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style>
<svg width="0" height="0" style="position:absolute"><filter id="s"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-opacity=".4"/></filter></svg>
<h1>${esc(p.name)}</h1><p>${plural(n, 'sheet')} of paper, each ${f(w)} × ${f(h)}. The finished stack is ${f(stackDepth(p))} deep.</p><svg class="hero" viewBox="0 0 ${w} ${h}">${under}</svg>
${problems.length ? `<div class="warn"><p><b>Fix these before you cut:</b></p><ul>${problems.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul></div>` : ''}
<h2>What you need</h2><ul>${supplies.join('')}</ul>
<h2>Cut</h2><ol><li><b>Check that your app keeps sizes.</b> Upload <code>size-check.svg</code> and add it to the canvas. It must be exactly ${sq < 30 ? '1 × 1 in' : '50 × 50 mm'}. If it isn’t, every other file will be off by the same amount.</li><li>Cut one sheet first to test your paper and blade.</li><li>Upload a file to your cutting app. In Cricut Design Space, use <b>Upload</b>, then add the image to the canvas.</li><li><b>Check the size.</b> Every numbered sheet must be ${f(w)} × ${f(h)}. The list below shows the size of every file. If one is different, lock the proportions and type the width.</li><li>Choose the setting that matches your cardstock, load the paper in the color shown, and cut.</li><li>Turn the mat over and peel the mat away from the paper, not the paper from the mat. This keeps thin parts flat.</li></ol>
<p>Files to cut:</p><ul>${cutRows}</ul>${maps ? `<h3>Which small piece is which</h3><p>These pieces are cut from leftover paper. Write the number on the back of each one as you peel it off.</p><div class="maps">${maps}</div>` : ''}
<h2>Put it together</h2><p>Work from the back to the front. Stack everything once without glue to check the order.</p>${steps.join('')}
<h2>Finish</h2><ul>${tick('Check that the stack slides into the frame before any glue is fully dry.')}${tick('Clean the inside of the glass, put the stack in face first, and close the back.')}${tick('Lighting it? Leave extra depth behind the first sheet, use battery LEDs that stay cool, and swap that sheet for thin or translucent paper so light gets through.')}</ul></html>`;
}
