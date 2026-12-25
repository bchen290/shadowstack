import { checkLayer, checkProject } from './checks';
import { bounds, pathData } from './geometry';
import { glueRings, layerRings, MAT, sheet, stackDepth, type Item, type Project } from './model';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sheet';
export { slug };

export interface GlueFile { file: string; color: string; items: Item[] }
/** File names and glue-on groups for every sheet, shared by the export and the instructions. */
export function plan(p: Project): { file: string; glue: GlueFile[] }[] {
  return p.layers.map((l, i) => {
    const no = String(i + 1).padStart(2, '0'), groups = new Map<string, Item[]>();
    for (const it of l.items) if (it.kind === 'glue' && glueRings(p, it).length) groups.set(it.color, [...(groups.get(it.color) ?? []), it]);
    return { file: `${no}-${slug(l.name)}.svg`, glue: [...groups].map(([color, items], n) => ({ file: `${no}-glue-on-${n + 1}-${slug(items[0].name)}.svg`, color, items })) };
  });
}

/** Printable step-by-step instructions as one self-contained page. */
export function guideHtml(p: Project): string {
  const { w, h } = sheet(p), files = plan(p), n = p.layers.length, inches = p.unit === 'in';
  const f = (mm: number) => (inches ? `${(mm / 25.4).toFixed(2)} in (${mm.toFixed(1)} mm)` : `${mm.toFixed(1)} mm (${(mm / 25.4).toFixed(2)} in)`);
  const plural = (k: number, s: string) => `${k} ${s}${k === 1 ? '' : 's'}`;
  const chip = (c: string) => `<i style="background:${c}"></i>`;
  const tick = (html: string) => `<li><label><input type="checkbox"> <span>${html}</span></label></li>`;
  const problems = [...checkProject(p), ...p.layers.flatMap(l => checkLayer(p, l).map(x => ({ ...x, text: `${l.name}: ${x.text}` })))];

  const papers = new Map<string, { names: string[]; scraps: string[] }>();
  const paper = (c: string) => { let q = papers.get(c); if (!q) papers.set(c, (q = { names: [], scraps: [] })); return q; };
  p.layers.forEach((l, i) => { paper(l.color).names.push(l.name); files[i].glue.forEach(g => paper(g.color).scraps.push(...g.items.map(x => x.name))); });
  const unique = (a: string[]) => [...new Set(a)].map(esc).join(', ');
  const supplies = [...papers].map(([c, q]) => tick(`${chip(c)}<b>${q.names.length ? plural(q.names.length, 'sheet') : 'Scraps'}</b> of <code>${c}</code> cardstock for ${unique([...q.names, ...q.scraps])}`));
  const foam = Math.max(0, n - 1) * 2 * (w + h), hasGlue = files.some(x => x.glue.length);
  supplies.push(tick(`A frame at least ${f(p.width)} × ${f(p.height)} inside, with ${f(stackDepth(p))} or more of usable depth`));
  if (n > 1) supplies.push(tick(`Foam tape or foam board, ${f(p.spacer)} thick: about ${inches ? `${Math.ceil(foam / 304.8)} ft` : `${(Math.ceil(foam / 100) / 10).toFixed(1)} m`}, cut into strips narrower than the ${f(p.border)} border`));
  supplies.push(tick(`${hasGlue ? 'Craft glue with a fine tip, tweezers and a' : 'A'} cutting mat${Math.max(w, h) > MAT ? ' and machine that can take sheets this large' : ''}`));

  let under = '', number = 0;
  const steps = p.layers.map((l, i) => {
    const glueItems = files[i].glue.flatMap(g => g.items), drawn = l.items.filter(x => glueItems.includes(x)), label = new Map(drawn.map(x => [x.id, ++number]));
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
    todo.push(tick(`Take the ${chip(l.color)}<b>${esc(l.name)}</b> sheet <code>${files[i].file}</code>.${bridges ? ` Keep its ${plural(bridges, 'thin bridge')}: ${bridges === 1 ? 'it holds a piece' : 'they hold pieces'} in place.` : ''}`));
    for (const x of drawn) todo.push(tick(`Glue on piece ${label.get(x.id)}, ${chip(x.color)}<b>${esc(x.name)}</b>, where the picture shows it.`));
    if (drawn.length) todo.push(tick('Let the glue dry flat.'));
    todo.push(tick(i ? `Turn the sheet over and stick spacers along all four sides of the border. Then line up the corners and press it onto the stack.` : 'Lay it face up. This is the back of the stack.'));
    const picture = (body: string, cap: string) => `<figure><svg viewBox="0 0 ${w} ${h}">${body}</svg><figcaption>${cap}</figcaption></figure>`;
    const html = `<section><h3>${i + 1}. ${esc(l.name)}</h3><div class="row"><div class="pics">${drawn.length ? picture(art + marks, 'Where the pieces go') : ''}${picture(under + art, 'The stack so far')}</div><ul>${todo.join('')}</ul></div></section>`;
    under += art;
    return html;
  });
  const cutRows = files.map((x, i) => tick(`${chip(p.layers[i].color)}<code>${x.file}</code>`) + x.glue.map(g => tick(`${chip(g.color)}<code>${g.file}</code> (${plural(g.items.length, 'glue-on shape')})`)).join('')).join('');

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.name)}: instructions</title><style>
body{font:16px/1.5 system-ui,"Segoe UI",sans-serif;max-width:860px;margin:32px auto;padding:0 16px;color:#1d2b2a}h1{margin-bottom:4px}h2{margin:36px 0 8px;border-top:1px solid #cfd6d2;padding-top:20px}h3{margin:0 0 8px}
section{margin:24px 0;break-inside:avoid}.row{display:flex;gap:24px;align-items:flex-start}.pics{width:250px;flex:none}figure{margin:0 0 12px}svg{display:block;width:100%;background:#e6ebe8}figcaption{font-size:13px;color:#5d6b69}.hero{width:min(380px,100%)}
ul,ol{padding-left:22px}ul{list-style:none;padding:0;margin:0}li{margin:6px 0}label{display:flex;gap:9px;align-items:baseline}i{display:inline-block;width:15px;height:15px;border-radius:4px;border:1px solid #0003;margin-right:6px;vertical-align:-2px}code{font-size:13px;color:#4a5856;overflow-wrap:anywhere}.warn{border-left:4px solid #b3261e;padding:4px 14px;background:#fbeeed}
@media(max-width:640px){.row{flex-direction:column}}@media print{body{margin:0}i,svg{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style>
<svg width="0" height="0" style="position:absolute"><filter id="s"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-opacity=".4"/></filter></svg>
<h1>${esc(p.name)}</h1><p>${plural(n, 'sheet')} of paper, each ${f(w)} × ${f(h)}. The finished stack is ${f(stackDepth(p))} deep.</p><svg class="hero" viewBox="0 0 ${w} ${h}">${under}</svg>
${problems.length ? `<div class="warn"><p><b>Fix these before you cut:</b></p><ul>${problems.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul></div>` : ''}
<h2>What you need</h2><ul>${supplies.join('')}</ul>
<h2>Cut</h2><ol><li>Cut one sheet first to test your paper and blade.</li><li>Upload a file to your cutting app. In Cricut Design Space, use <b>Upload</b>, then add the image to the canvas.</li><li><b>Check the size.</b> Every numbered sheet must be ${f(w)} × ${f(h)}. If it isn’t, lock the proportions and type the width. Glue-on files are smaller: they should keep the size they arrive with, scaled by the same amount as the sheets.</li><li>Choose the setting that matches your cardstock, load the paper in the color shown, and cut.</li><li>Turn the mat over and peel the mat away from the paper, not the paper from the mat. This keeps thin parts flat.</li></ol>
<p>Files to cut:</p><ul>${cutRows}</ul>
<h2>Put it together</h2><p>Work from the back to the front. Stack everything once without glue to check the order.</p>${steps.join('')}
<h2>Finish</h2><ul>${tick('Check that the stack slides into the frame before any glue is fully dry.')}${tick('Clean the inside of the glass, put the stack in face first, and close the back.')}${tick('Lighting it? Leave extra depth behind the first sheet, use battery LEDs that stay cool, and swap that sheet for thin or translucent paper so light gets through.')}</ul></html>`;
}
