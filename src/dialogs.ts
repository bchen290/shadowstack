import { changesHtml, changesSince } from './changelog';
import { checkLayer } from './checks';
import { limitColors, readArt, TooBusy, type Art } from './exact';
import { esc, stackSvg } from './exporter';
import { cutFiles } from './guide';
import { bounds, flatten, pathData } from './geometry';
import { lightSpace } from './lights';
import { itemRings, makeItem, sheet, type Item, type Kind, type Project } from './model';
import { PALETTES, recolor } from './palettes';
import { opening, placePhoto, withPhoto } from './framed';
import { depth, stepped, STYLES, type Style } from './papercut';
import { SHAPES, SHAPE_NAMES } from './shapes';
import { artToProject, countLoose, orderSwatches, pictureArea, pictureToProject, segment, type Order, type Swatch } from './picture';
import { readSheets, sheetsToProject, unpack } from './layered';
import { readDrawing } from './svgimport';
import { colorAreas, fewerColors, fewerSheets } from './saver';
import { TEMPLATES } from './templates';
import { FONTS, textRings, type TextSpec } from './text';
import { DOWNLOAD, NOTES, VERSION } from './update';

export function modal(html: string): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.innerHTML = html;
  d.setAttribute('aria-label', d.querySelector('h2')?.textContent ?? 'Dialog');
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}
export const get = <T extends HTMLElement = HTMLInputElement>(d: HTMLElement, id: string) => d.querySelector(`#${id}`) as T;

/** The two ways to make a box from a picture, shown at the top of both windows. */
export const modeTabs = (on: 'paper' | 'print') => `<div class="modes"><button data-mode="paper" class="${on === 'paper' ? 'on' : ''}" aria-pressed="${on === 'paper'}"><b>Colored paper</b><span>Cut one sheet per color. Best for simple shapes.</span></button><button data-mode="print" class="${on === 'print' ? 'on' : ''}" aria-pressed="${on === 'print'}"><b>Color printer</b><span>Print the picture on every layer. Best for detailed art and photos.</span></button></div>`;

/** Lists every change between this copy and the latest release. */
export async function whatsNewDialog(latest: string): Promise<void> {
  const d = modal(`<h2>What’s new</h2><p class="note">You have ${VERSION}. The latest version is ${esc(latest)}.</p><div id="changes" role="status">Loading…</div>
    <div class="row end"><button id="no">Close</button><a class="button" href="${DOWNLOAD}">Download ${esc(latest)}</a></div>`);
  get(d, 'no').onclick = () => d.close();
  let html: string;
  try { html = (await changesSince(VERSION, latest)).map(r => `<section><h3>${esc(r.version)}${r.date ? ` <small>${esc(r.date)}</small>` : ''}</h3>${changesHtml(r.body)}</section>`).join(''); }
  catch { html = `<p>The list of changes could not be loaded. <a href="${NOTES}" target="_blank" rel="noopener noreferrer">Read it on GitHub</a>.</p>`; }
  get(d, 'changes').innerHTML = html;
}

/** Decode through an <img>, where an SVG can neither run scripts nor load other files. */
export async function decode(file: Blob, name: string): Promise<HTMLImageElement> {
  let blob = file;
  if (file.type === 'image/svg+xml' || /\.svg$/i.test(name)) {
    const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml'), svg = doc.documentElement;
    if (svg.localName !== 'svg') throw new Error('This file is not a readable SVG.');
    const vb = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const size = (a: string) => { const v = svg.getAttribute(a) ?? ''; return v.endsWith('%') ? 0 : parseFloat(v) || 0; };
    const w = vb.length === 4 && vb[2] > 0 ? vb[2] : size('width'), h = vb.length === 4 && vb[3] > 0 ? vb[3] : size('height');
    if (w > 0 && h > 0) {
      const k = 1600 / Math.max(w, h);
      if (vb.length !== 4) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('width', String(w * k)); svg.setAttribute('height', String(h * k));
    }
    blob = new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' });
  }
  const url = URL.createObjectURL(blob), img = new Image();
  try { img.src = url; await img.decode(); return img; } catch { throw new Error('This picture could not be opened. Try a PNG, JPG, WebP or SVG.'); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

/** Cut files that already come in sheets: one SVG with groups, several SVGs, or a zip. */
export async function layersDialog(files: File[], frame: Project, use: (p: Project) => void) {
  const svgs = await unpack(files);
  if (!svgs.length) throw new Error('No SVG files found. Choose one layered SVG, several SVGs, or a zip that holds them.');
  if (svgs.length > 30) throw new Error(`That is ${svgs.length} SVG files. Choose only the sheets of one design, 30 at most.`);
  const read = [];
  for (const f of svgs) read.push({ name: f.name, drawing: await readDrawing(f.text).catch(() => { throw new Error(`${f.name} is not a readable SVG.`); }) });
  const { sheets: found, apart } = readSheets(read);
  if (found.length < 2) throw new Error('This file has only one sheet in it. Use “Colored paper” to split a picture into sheets.');
  if (found.length > 30) throw new Error(`This file has ${found.length} separate parts, which is too many for one box. Use “Colored paper” instead.`);
  const lost = [...new Set(read.flatMap(r => r.drawing.why))].filter(w => ['text', 'photos', 'masks', 'patterns', 'nested drawings'].includes(w)), name = (files.length === 1 ? files[0].name : svgs[0].name.replace(/^\d+[-_ .]*/, '')).replace(/\.(svg|zip)$/i, '').slice(0, 60) || 'Layered design';
  let list = found, made: Project | null = null;
  const d = modal(`<h2>Design in layers</h2><div class="split"><div><div id="pv" class="pv"></div><p class="note" id="pn" role="status"></p></div><div>
    <p class="note" style="margin-top:0">Front to back. If the picture looks inside out, reverse the order.</p><ul class="list" id="sw"></ul><div class="row"><button id="rev">Reverse the order</button></div>
    <label style="margin-top:9px"><input type="checkbox" id="mid" ${apart ? 'checked' : ''}> Center the sheets on each other</label><p class="note">${apart ? 'The sheets lie side by side in this file, or each has its own size.' : 'For files where the sheets lie side by side.'}</p>
    <label><input type="checkbox" id="mt" checked> Shape the frame to fit the design</label>
    ${lost.length ? `<p class="note err">Left out: ${lost.join(', ')}. Turn these into paths in the program that made the file to keep them.</p>` : ''}</div></div>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary">Use this design</button></div>`);
  const build = () => {
    made = list.length ? sheetsToProject(frame, list, name, { center: get(d, 'mid').checked, match: get(d, 'mt').checked }) : null;
    get(d, 'pv').innerHTML = made ? stackSvg(made) : '';
    const bad = made ? made.layers.filter(l => checkLayer(made!, l).some(i => i.level === 'error')).length : 0, u = frame.unit === 'in' ? 25.4 : 1;
    get(d, 'pn').textContent = made ? `${made.layers.length} sheets, ${+(made.width / u).toFixed(2)} × ${+(made.height / u).toFixed(2)} ${frame.unit}. ${bad ? `${bad} ${bad === 1 ? 'sheet needs' : 'sheets need'} a fix. The paper check shows what to do.` : 'Every sheet holds together.'}` : 'No sheets left.';
    get(d, 'sw').innerHTML = [...list].reverse().map((s, i) => `<li><input type="color" data-color="${i}" value="${s.color}" aria-label="Color of ${esc(s.name)}"><span class="grow">${esc(s.name)}</span><button data-up="${i}" aria-label="Move ${esc(s.name)} forward" ${i ? '' : 'disabled'}>↑</button><button data-down="${i}" aria-label="Move ${esc(s.name)} back" ${i < list.length - 1 ? '' : 'disabled'}>↓</button><button data-out="${i}" aria-label="Leave out ${esc(s.name)}" ${list.length > 1 ? '' : 'disabled'}>×</button></li>`).join('');
    get<HTMLButtonElement>(d, 'yes').disabled = !made;
  };
  d.addEventListener('change', e => { const c = (e.target as HTMLInputElement).dataset.color; if (c) list = list.map((s, i) => (i === list.length - 1 - +c ? { ...s, color: (e.target as HTMLInputElement).value } : s)); build(); });
  d.addEventListener('click', e => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const at = (v: string) => list.length - 1 - +v, swap = (i: number, j: number) => { list = [...list]; [list[i], list[j]] = [list[j], list[i]]; };
    if (b.id === 'no') { d.close(); return; }
    if (b.id === 'yes') { d.close(); use(made!); return; }
    if (b.id === 'rev') list = [...list].reverse();
    else if (b.dataset.up) swap(at(b.dataset.up), at(b.dataset.up) + 1);
    else if (b.dataset.down) swap(at(b.dataset.down), at(b.dataset.down) - 1);
    else if (b.dataset.out) list = list.filter((_, i) => i !== at(b.dataset.out!));
    else return;
    build();
  });
  build();
}

export async function pictureDialog(file: Blob, name: string, frame: Project, use: (p: Project) => void, other: () => void) {
  const img = await decode(file, name), title = name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60) || 'Picture', flat = /\.svg$/i.test(name) || file.type === 'image/svg+xml';
  const drawing = flat ? await readDrawing(await file.text()).catch(() => null) : null, colors = new Set(drawing?.paints.map(x => x.color)).size;
  const fit = Math.max(2, Math.min(10, Math.floor((frame.depth - lightSpace(frame) + frame.spacer) / (frame.paper + frame.spacer))));
  const d = modal(`<h2>Picture to sheets</h2>${modeTabs('paper')}<div class="split"><div><div class="pair"><figure><div class="pv" id="orig"></div><figcaption>Your picture</figcaption></figure><figure><div id="pv" class="pv"></div><figcaption>In paper</figcaption></figure></div><p class="note" id="pn" role="status"></p></div><div>
    <label class="field">Sheets of paper: <output id="on"></output><input type="range" id="n" min="2" max="10" value="${drawing && !drawing.why.length ? Math.max(2, Math.min(colors + 1, fit, 8)) : Math.min(6, fit)}"></label>
    ${drawing ? `<label><input type="checkbox" id="x" ${drawing.why.length ? 'disabled' : 'checked'}> Keep the exact shapes of the SVG</label><p class="note" id="why">${drawing.why.length ? `Not possible here, because the file has ${drawing.why.join(', ')}. It is redrawn instead.` : `${drawing.flattened ? 'Each gradient became one color, because paper has only one. ' : ''}Untick to smooth the drawing, thicken thin parts and drop small ones.`}</p>` : ''}
    <label class="field" data-redraw>Smallest detail: <output id="oa"></output><input type="range" id="a" min="1" max="100" value="${flat ? 4 : 30}"></label>
    <label class="field" data-redraw>Smoothing: <output id="os"></output><input type="range" id="s" min="0" max="2" step="0.1" value="${flat ? 0.2 : 0.6}"></label>
    <label class="field">Picture size<select id="f"><option value="cover">Fill the frame, cropping the edges</option><option value="contain">Show the whole picture</option></select></label>
    <label class="field">Loose pieces<select id="l"><option value="mix">Bridge short gaps, glue on the rest</option><option value="bridge">Bridge everything</option><option value="glue">Glue everything on</option></select></label>
    <label class="field">Order<select id="o"><option value="auto">Background, then light to dark</option><option value="dark">Dark in front</option><option value="light">Light in front</option><option value="own" disabled>Your own order</option></select></label>
    <p class="note">Front to back. Use the arrows to reorder.</p><ul class="list" id="sw"></ul></div></div>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary">Use this design</button></div>`);
  let seg: { swatches: Swatch[]; make: () => Project } | null = null, art: { key: string; art: Art } | null = null, order: number[] = [], made: Project | null = null, timer = 0, easy = !flat;
  const num = (id: string) => +get(d, id).value, exact = () => !!get(d, 'x')?.checked;
  const loose = () => get<HTMLSelectElement>(d, 'l').value as 'mix' | 'bridge' | 'glue';
  if (flat) get<HTMLSelectElement>(d, 'f').value = 'contain';

  const sample = () => {
    const a = pictureArea(frame), W = a.w >= a.h ? 720 : Math.round((720 * a.w) / a.h), H = Math.round((W * a.h) / a.w);
    const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true })!;
    cv.width = W; cv.height = H;
    const f = get<HTMLSelectElement>(d, 'f').value === 'cover' ? Math.max : Math.min, k = f(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    get(d, 'orig').replaceChildren(cv);
    if (exact()) {
      const key = get(d, 'f').value;
      if (art?.key !== key) art = { key, art: readArt(drawing!, a, key === 'cover') };
      const few = limitColors(art.art, num('n'));
      seg = { swatches: few.swatches, make: () => artToProject(frame, few, order, title, loose()) };
    } else {
      const s = segment({ data: c.getImageData(0, 0, W, H).data, width: W, height: H }, num('n'));
      seg = { swatches: s.swatches, make: () => pictureToProject(frame, s, order, title, { minArea: num('a'), smooth: num('s'), loose: loose() }) };
    }
    if (get<HTMLSelectElement>(d, 'o').value === 'own') get<HTMLSelectElement>(d, 'o').value = 'auto';
    order = orderSwatches(seg.swatches, get<HTMLSelectElement>(d, 'o').value as Order);
  };
  const build = () => {
    const make = seg!.make;
    made = make();
    // Nobody wants to glue a hundred pieces, so simplify a busy picture until someone picks their own detail.
    for (let go = 0; easy && go < 2; go++) {
      const c = countLoose(made), many = c.bridges + c.glue, a = num('a');
      if (many <= 40 || a >= 100) break;
      get(d, 'a').value = String(Math.min(100, Math.round(a * Math.min(3, many / 25)))); get(d, 'oa').textContent = `${num('a')} mm²`;
      made = make();
    }
    get(d, 'pv').innerHTML = stackSvg(made);
    const c = countLoose(made), extra = c.bridges + c.glue, issues = made.layers.flatMap(l => checkLayer(made!, l)).length, n = made.layers.length, plural = (k: number, s: string) => `${k} ${s}${k === 1 ? '' : 's'}`;
    get(d, 'pn').textContent = [`${n} sheets.`, n < num('n') ? 'There are no more distinct colors to split.' : '', exact() && made.layers.some(l => checkLayer(made!, l).some(x => x.type === 'thin')) ? 'Some parts are thin enough to tear. Untick “Keep the exact shapes” to thicken them.' : '', extra ? `${[c.bridges ? plural(c.bridges, 'bridge') : '', c.glue ? `${plural(c.glue, 'piece')} to glue on` : ''].filter(Boolean).join(', ')}.` : 'No loose pieces.', extra > 40 ? 'This picture has more fine detail than flat colored paper can show. With a color printer, choose “Color printer” above. Otherwise try a simpler picture, or use fewer sheets.' : extra > 25 ? 'Raise “Smallest detail” or use fewer sheets for an easier build.' : '', issues ? `The paper check has ${issues} ${issues === 1 ? 'note' : 'notes'}.` : '', n > fit ? `Your frame fits about ${fit} sheets with these spacers.` : ''].filter(Boolean).join(' ');
    get(d, 'sw').innerHTML = [...order].reverse().map((c, i) => `<li><span class="swatch" style="background:${seg!.swatches[c].color}"></span><span class="grow">${i === n - 1 ? 'Background' : `Color ${n - i}`}</span><button data-up="${i}" aria-label="Move forward" ${i ? '' : 'disabled'}>↑</button><button data-down="${i}" aria-label="Move back" ${i < n - 1 ? '' : 'disabled'}>↓</button></li>`).join('');
    get<HTMLButtonElement>(d, 'yes').disabled = false;
  };
  const run = (again: boolean) => {
    get(d, 'on').textContent = String(num('n')); get(d, 'oa').textContent = `${num('a')} mm²`; get(d, 'os').textContent = `${num('s')} mm`;
    d.querySelectorAll<HTMLElement>('[data-redraw]').forEach(x => { x.hidden = exact(); });
    get<HTMLButtonElement>(d, 'yes').disabled = true;
    get(d, 'pn').textContent = 'Working…';
    clearTimeout(timer);
    timer = window.setTimeout(() => { try { if (again || !seg) sample(); build(); } catch (e) {
      if (e instanceof TooBusy && exact()) {
        const x = get(d, 'x'); x.checked = false; x.disabled = true;
        d.querySelector('#why')!.textContent = 'Not possible here, because the file has too many shapes. It is redrawn instead.';
        get(d, 'a').value = '30'; easy = true; run(true); return;
      } get(d, 'pn').textContent = `This picture could not be turned into sheets: ${(e as Error).message}`; } }, 120);
  };
  d.addEventListener('input', e => {
    const id = (e.target as Element).id;
    if (id === 'a') easy = false;
    else if (easy) get(d, 'a').value = '30';
    if (id === 'o') order = orderSwatches(seg!.swatches, get(d, 'o').value as Order);
    run(id === 'n' || id === 'f' || id === 'x');
  });
  d.addEventListener('click', e => {
    const t = (e.target as Element).closest('button');
    if (!t) return;
    const v = t.dataset.up ?? t.dataset.down;
    if (v !== undefined) {
      const i = order.length - 1 - +v, j = t.dataset.up !== undefined ? i + 1 : i - 1;
      [order[i], order[j]] = [order[j], order[i]];
      get<HTMLSelectElement>(d, 'o').value = 'own';
      run(false);
    }
    else if (t.dataset.mode === 'print') { clearTimeout(timer); d.close(); other(); }
    else if (t.id === 'no') d.close();
    else if (t.id === 'yes' && made) { d.close(); use(made); }
  });
  run(true);
}

/** Ready-made designs and the other ways to begin. `first` greets someone who has never been here. */
export function startDialog(first: boolean, act: (what: 'picture' | 'printPic' | 'open' | 'blank' | 'depth' | 'framed' | 'layered' | 'ai' | 'design', id: string) => void, ai = false) {
  const d = modal(`<h2>${first ? 'Make a layered paper shadow box' : 'Designs'}</h2>
    <p class="note">${first ? 'Pick a design or bring your own picture. You get a cut file for every sheet, and step-by-step instructions.' : 'Opening one replaces the current design. You can undo that, but save anything you want to keep.'}</p>
    <h3>Start from a picture</h3><div class="ways"><button data-way="picture"><b>My picture in colored paper</b><span>One sheet of cardstock per color. Best for simple shapes.</span></button><button data-way="printPic"><b>My picture, printed in layers</b><span>Needs a color printer. Best for detailed art and photos.</span></button><button data-way="framed"><b>Frame a photo in paper</b><span>Your photo behind a heart or another shaped opening</span></button></div>
    <h3>Build your own</h3><div class="ways"><button data-way="depth"><b>Start with depth</b><span>Openings that step back, ready for your own shapes</span></button><button data-way="blank"><b>Start blank</b><span>Build it from shapes and text</span></button>${ai ? '<button data-way="ai"><b>Describe a scene</b><span>An AI model on your own computer draws it</span></button>' : ''}</div>
    <h3>Open a file</h3><div class="ways"><button data-way="open"><b>Open a saved design</b><span>A .json file you saved earlier</span></button><button data-way="layered"><b>Open layered cut files</b><span>Designs that already come in sheets: SVGs or a zip</span></button></div>
    <h3>Ready to cut</h3>
    <div class="cards">${TEMPLATES.filter(t => t.id !== 'empty').map(t => `<button data-design="${t.id}"><span class="pic"></span><b>${esc(t.name)}</b><span class="count"></span></button>`).join('')}</div>
    <div class="row end"><button id="no">${first ? 'Skip' : 'Close'}</button></div>`);
  d.classList.add('start');
  d.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    d.close();
    if (b.dataset.design) act('design', b.dataset.design);
    else if (b.dataset.way) act(b.dataset.way as 'blank', 'empty');
  });
  // Draw one picture at a time, so the window opens at once.
  const cards = [...d.querySelectorAll<HTMLElement>('[data-design]')];
  const next = () => {
    const c = cards.shift();
    if (!c || !d.isConnected) return;
    const p = TEMPLATES.find(t => t.id === c.dataset.design)!.make();
    c.querySelector('.pic')!.innerHTML = stackSvg(p);
    c.querySelector('.count')!.textContent = `${p.layers.length} sheets`;
    setTimeout(next);
  };
  setTimeout(next);
}

/** Asks before exporting a design that would fall apart. */
export function exportCheckDialog(problems: string[], canFix: boolean, act: (what: 'fix' | 'show' | 'export') => void) {
  const d = modal(`<h2>Fix this before you cut?</h2><ul>${problems.slice(0, 6).map(x => `<li>${esc(x)}</li>`).join('')}${problems.length > 6 ? `<li>And ${problems.length - 6} more</li>` : ''}</ul>
    <div class="row end"><button id="any">Export anyway</button><button id="show" ${canFix ? '' : 'class="primary"'}>Show me</button>${canFix ? '<button id="fix" class="primary">Fix loose pieces and export</button>' : ''}</div>`);
  d.classList.add('small');
  d.addEventListener('click', e => { const id = (e.target as Element).closest('button')?.id; if (id) { d.close(); act(id === 'any' ? 'export' : id as 'fix' | 'show'); } });
}
export function exportedDialog(file: string, square: string, guide: () => void) {
  const d = modal(`<h2>Your files are downloading</h2><ol><li>Unzip <b>${esc(file)}</b>.</li><li>Upload <b>size-check.svg</b> to your cutting app. It should measure exactly ${square}.</li><li>Cut one sheet and check that nothing tears.</li><li>Open <b>instructions.html</b> for the rest: supplies, every file with its size, and how to put it together.</li></ol>
    <div class="row end"><button id="open">Open the instructions</button><button id="no" class="primary">Done</button></div>`);
  d.classList.add('small');
  d.addEventListener('click', e => { const id = (e.target as Element).closest('button')?.id; if (id === 'open') guide(); if (id) d.close(); });
}

/** A stack of openings to fill with your own shapes. The frame size of the current design is kept. */
export function depthDialog(p: Project, mine: Item | null, use: (p: Project) => void, forPhoto = false) {
  const { width, height, depth: deep, gap, border, spacer, paper, minWidth, unit, machine, spacers, frame } = p, size = { width, height, depth: deep, gap, border, spacer, paper, minWidth, unit, ...(machine ? { machine } : {}), ...(spacers ? { spacers } : {}), ...(frame ? { frame } : {}) };
  const label = (s: string) => s[0].toUpperCase() + s.slice(1);
  const room = Math.max(3, Math.min(10, Math.floor((deep + spacer) / (paper + spacer)))), d = modal(`<h2>${forPhoto ? 'Frame a photo in paper' : 'Start with depth'}</h2><div class="split"><div><div class="pv" id="pv"></div><p class="note" id="pn" role="status"></p></div><div>
    <div class="row"><button id="addPhoto" ${forPhoto ? 'class="primary"' : ''}>Choose a photo for the back</button><button id="noPhoto" hidden>Remove the photo</button></div><input type="file" id="photoFile" accept="image/*" hidden>
    <label class="field" id="zoomBox" hidden>Photo size<input type="range" id="zo" min="1" max="4" step="0.05" value="1"></label>
    <label class="field">Style<select id="style">${mine ? `<option value="=mine">${esc(mine.name)}, the shape you selected</option>` : ''}<optgroup label="Scenery around the edge">${STYLES.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</optgroup><optgroup label="One shape, larger on every sheet">${SHAPE_NAMES.map(s => `<option value="=${s}">${label(s)}</option>`).join('')}</optgroup></select></label>
    <label class="field" id="stepBox">Step between sheets: <output id="os"></output><input type="range" id="st" min="1" max="12" step="0.5" value="5"></label>
    <label class="field">Sheets: <output id="on"></output><input type="range" id="n" min="3" max="${room}" value="${Math.min(forPhoto ? 4 : 6, room)}"></label>
    <label class="field">Colors<select id="pal">${PALETTES.map(x => `<option value="${x.id}" ${x.id === (forPhoto ? 'blossom' : 'forest') ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>
    <label><input type="checkbox" id="dark"> Darkest at the back</label>
    <div class="row" style="margin-top:10px"><button id="again">Try another one</button></div>
    <p class="note">It replaces the current design. Then pick a sheet and add shapes. Anything that touches the edge of the opening holds itself up.</p></div></div>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary">Use this</button></div>`);
  if (forPhoto) get(d, 'style').value = '=heart';
  let seed = 5, img: HTMLImageElement | null = null, title = '', at = { zoom: 1, dx: 0, dy: 0 };
  const make = (px = 700) => { const q = stack(); return img ? { ...withPhoto(q, img, at, px), name: title || q.name } : q; };
  const stack = () => {
    const style = get(d, 'style').value, palette = get(d, 'pal').value, darkBack = get(d, 'dark').checked, sheets = +get(d, 'n').value;
    if (style[0] !== '=') return scenery();
    const s = style.slice(1), own = s === 'mine' && mine;
    return stepped({ shape: own ? itemRings({ ...own, x: 0, y: 0 }) : flatten(SHAPES[s], [], 0.02), sheets, step: +get(d, 'st').value, palette, darkBack }, own ? own.name : `${label(s)} steps`, size);
  };
  const scenery = () => depth({ style: get(d, 'style').value as Style, sheets: +get(d, 'n').value, palette: get(d, 'pal').value, seed, darkBack: get(d, 'dark').checked }, size);
  const long = (mm: number) => (unit === 'in' ? `${(mm / 25.4).toFixed(1)} in` : `${Math.round(mm)} mm`);
  const show = () => {
    at.zoom = +get(d, 'zo').value; const q = make(), o = opening(q), pv = get(d, 'pv');
    get(d, 'zoomBox').hidden = get(d, 'noPhoto').hidden = !img; get(d, 'addPhoto').textContent = img ? 'Choose another photo' : 'Choose a photo for the back';
    pv.classList.toggle('grab', !!img); pv.tabIndex = img ? 0 : -1;
    get(d, 'pn').textContent = img ? `Drag the photo to move it, or use the arrow keys. It needs a color printer. A photo print from a shop works too, glued to the back sheet: at least ${long(o.w + 16)} × ${long(o.h + 16)}.` : '';
    get(d, 'on').textContent = get(d, 'n').value; pv.innerHTML = stackSvg(q); const one = get(d, 'style').value[0] === '='; get(d, 'stepBox').hidden = !one; get(d, 'again').hidden = one; get(d, 'os').textContent = unit === 'in' ? `${(+get(d, 'st').value / 25.4).toFixed(2)} in` : `${get(d, 'st').value} mm`; };
  const move = (dx: number, dy: number) => { const b = placePhoto(stack(), img!.naturalWidth, img!.naturalHeight, { ...at, dx: at.dx + dx, dy: at.dy + dy }); at = { zoom: at.zoom, dx: b.dx, dy: b.dy }; };
  let from: { x: number; y: number } | null = null, wait = 0;
  const pv = get<HTMLElement>(d, 'pv'), soon = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(show); };
  pv.addEventListener('pointerdown', e => { if (!img) return; from = { x: e.clientX, y: e.clientY }; pv.setPointerCapture(e.pointerId); e.preventDefault(); });
  pv.addEventListener('pointermove', e => {
    const m = pv.querySelector('svg')?.getScreenCTM(); if (!from || !m) return;
    move((e.clientX - from.x) / m.a, (e.clientY - from.y) / m.d); from = { x: e.clientX, y: e.clientY }; soon();
  });
  for (const x of ['pointerup', 'pointercancel']) pv.addEventListener(x, () => { from = null; });
  pv.addEventListener('keydown', e => { const go = ({ ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] } as Record<string, [number, number]>)[e.key]; if (go && img) { e.preventDefault(); move(...go); show(); } });
  get(d, 'photoFile').addEventListener('change', async e => {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    try { img = await decode(f, f.name); title = f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60); at = { zoom: 1, dx: 0, dy: 0 }; get(d, 'zo').value = '1'; show(); } catch (x) { get(d, 'pn').textContent = (x as Error).message; }
  });
  d.addEventListener('input', e => { if ((e.target as HTMLElement).id !== 'photoFile') show(); });
  d.addEventListener('click', e => {
    const id = (e.target as Element).closest('button')?.id;
    if (id === 'again') { seed++; show(); } else if (id === 'addPhoto') get(d, 'photoFile').click(); else if (id === 'noPhoto') { img = null; get(d, 'photoFile').value = ''; show(); }
    else if (id) { d.close(); if (id === 'yes') use(make(2400)); }
  });
  show();
}

/** Pick papers that belong together, seen on the design itself. */
export function paletteDialog(p: Project, use: (p: Project, name: string) => void) {
  const hasGlue = p.layers.some(l => l.items.some(i => i.kind === 'glue')), d = modal(`<h2>Recolor the design</h2><p class="note">Colors that belong together make a design look like one picture. Only the paper colors change, not the shapes.</p>
    <div class="row wrap"><label><input type="checkbox" id="dark"> Darkest at the back</label>${hasGlue ? '<label><input type="checkbox" id="glue" checked> Recolor glue-on pieces too</label>' : ''}</div>
    <div class="cards">${PALETTES.map(x => `<button data-palette="${x.id}"><span class="pic"></span><b>${esc(x.name)}</b><span class="stops">${x.stops.map(c => `<i style="background:${c}"></i>`).join('')}</span></button>`).join('')}</div>
    <div class="row end"><button id="no">Cancel</button></div>`);
  d.classList.add('start');
  const make = (id: string) => recolor(p, PALETTES.find(x => x.id === id)!.stops, get(d, 'dark').checked, hasGlue && get(d, 'glue').checked);
  let run = 0;
  // Draw one at a time, and start over when a choice changes.
  const paint = () => {
    const mine = ++run, cards = [...d.querySelectorAll<HTMLElement>('[data-palette]')];
    const next = () => { const c = cards.shift(); if (!c || !d.isConnected || mine !== run) return; c.querySelector('.pic')!.innerHTML = stackSvg(make(c.dataset.palette!)); setTimeout(next); };
    setTimeout(next);
  };
  d.addEventListener('change', paint);
  d.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return; const id = b.dataset.palette, q = id ? make(id) : null; d.close(); if (id && q) use(q, PALETTES.find(x => x.id === id)!.name); });
  paint();
}

/** The same design with fewer sheets, fewer colors and less waste. */
export function saverDialog(p: Project, use: (p: Project) => void) {
  const colors = colorAreas(p).length, d = modal(`<h2>Use less cardstock</h2><div class="split"><div><div class="pair"><figure><div class="pv" id="was">${stackSvg(p)}</div><figcaption>Now</figcaption></figure><figure><div class="pv" id="pv"></div><figcaption>With these changes</figcaption></figure></div><p class="note" id="pn" role="status"></p></div><div>
    <label class="field">Sheets: <output id="on"></output><input type="range" id="n" min="2" max="${p.layers.length}" value="${p.layers.length}" ${p.layers.length < 3 ? 'disabled' : ''}></label>
    <p class="note">Sheets that look alike are joined. Small artwork becomes a piece to glue on.</p>
    <details><summary>Choose sheets to leave alone</summary><ul class="list" id="keep">${[...p.layers].reverse().map(l => `<li><label><input type="checkbox" data-keep="${l.id}"> <span class="swatch" style="background:${l.color}"></span> ${esc(l.name)}</label></li>`).join('')}</ul></details>
    <label class="field">Paper colors: <output id="oc"></output><input type="range" id="c" min="2" max="${colors}" value="${colors}" ${colors < 3 ? 'disabled' : ''}></label>
    <p class="note">The closest colors are combined, and the larger area keeps its color.</p>
    <label><input type="checkbox" id="pack" ${p.pack ? 'checked' : ''}> Cut small pieces from leftover paper</label>
    <p class="note">Glue-on pieces go into the openings of a sheet in the same color, or share one sheet. The instructions show which piece is which.</p></div></div>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary">Use this version</button></div>`);
  const count = (q: Project) => { const f = cutFiles(q).filter(x => !x.light), full = f.filter(x => x.layer !== null).length; return { full, extra: f.length - full, colors: colorAreas(q).length }; };
  const say = (c: ReturnType<typeof count>) => `${c.full} full ${c.full === 1 ? 'sheet' : 'sheets'}${c.extra ? ` and ${c.extra} smaller ${c.extra === 1 ? 'cut' : 'cuts'}` : ''} in ${c.colors} ${c.colors === 1 ? 'color' : 'colors'}`;
  const before = count(p);
  let made: Project | null = null, steps: Map<number, Project> | null = null;
  const run = () => {
    try {
      steps ??= p.layers.length > 2 ? fewerSheets(p, new Set([...d.querySelectorAll<HTMLInputElement>('[data-keep]:checked')].map(x => x.dataset.keep!))) : new Map([[p.layers.length, p]]);
      const slider = get(d, 'n'), least = Math.min(...steps.keys());
      if (+slider.value < least) slider.value = String(least);
      slider.min = String(least);
      const next = fewerColors(steps.get(+slider.value)!, +get(d, 'c').value);
      made = { ...next };
      if (get(d, 'pack').checked) made.pack = true; else delete made.pack;
      get(d, 'on').textContent = slider.value; get(d, 'oc').textContent = String(colorAreas(made).length);
      get(d, 'pv').innerHTML = stackSvg(made);
      const issues = made.layers.flatMap(l => checkLayer(made!, l)).length;
      get(d, 'pn').textContent = `Now: ${say(before)}. After: ${say(count(made))}.${issues ? ` The paper check has ${issues} ${issues === 1 ? 'note' : 'notes'} on this version.` : ''}`;
      get<HTMLButtonElement>(d, 'yes').disabled = false;
    } catch (e) { get(d, 'pn').textContent = `This design could not be simplified: ${(e as Error).message}`; get<HTMLButtonElement>(d, 'yes').disabled = true; }
  };
  let timer = 0;
  const soon = () => { get<HTMLButtonElement>(d, 'yes').disabled = true; get(d, 'pn').textContent = 'Working…'; clearTimeout(timer); timer = window.setTimeout(run, 60); };
  d.addEventListener('input', e => { if ((e.target as HTMLElement).dataset.keep) { steps = null; get(d, 'n').min = '2'; } soon(); });
  d.addEventListener('click', e => { const id = (e.target as Element).closest('button')?.id; if (id === 'no') d.close(); else if (id === 'yes' && made) { d.close(); use(made); } });
  soon();
}

/** Add text, or change an existing text item. */
export function textDialog(p: Project, item: Item | null, color: string, done: (i: Item) => void) {
  const t: TextSpec = item?.text ?? { value: '', font: 'Arial Black', bold: false, stencil: true, size: 24, space: 0.06 }, bar = Math.max(p.minWidth * 1.2, 1.5);
  const d = modal(`<h2>${item ? 'Edit text' : 'Add text'}</h2><div class="pv text" id="pv"></div><p class="note" id="pn" role="status"></p>
    <label class="field">Text<textarea id="v" maxlength="200" placeholder="A name, a date…">${esc(t.value)}</textarea></label>
    <div class="row"><label class="field">Font<input id="font" list="fonts" value="${esc(t.font)}" maxlength="80"><datalist id="fonts">${FONTS.map(f => `<option value="${f}">`).join('')}</datalist></label>
    <label class="field">What it does<select id="k"><option value="glue">Letters to glue on</option><option value="hole">Cuts letters out</option><option value="paper">Adds paper letters</option></select></label></div>
    <label><input type="checkbox" id="b" ${t.bold ? 'checked' : ''}> Bold</label> &nbsp; <label><input type="checkbox" id="st" ${t.stencil ? 'checked' : ''}> Stencil letters, so the middle of an O stays in</label>
    <label class="field" style="margin-top:8px">Space between letters<input type="range" id="sp" min="0" max="0.3" step="0.02" value="${t.space ?? 0}"></label>
    <label class="field">Curve: <output id="oc"></output><input type="range" id="cu" min="-300" max="300" step="10" value="${t.curve ?? 0}"></label>
    <p class="note">You can type the name of any font installed on this computer.</p>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary">${item ? 'Update text' : 'Add text'}</button></div>`);
  get<HTMLSelectElement>(d, 'k').value = item && item.kind !== 'bridge' ? item.kind : 'glue';
  let made: Item | null = null;
  const run = () => {
    const kind = get(d, 'k').value as Kind, value = get<HTMLTextAreaElement>(d, 'v').value.trimEnd();
    const spec: TextSpec = { value, font: get(d, 'font').value.trim() || 'Arial', bold: get(d, 'b').checked, stencil: get(d, 'st').checked, size: t.size, space: +get(d, 'sp').value, ...(+get(d, 'cu').value ? { curve: +get(d, 'cu').value } : {}) }, c = spec.curve ?? 0;
    get(d, 'oc').textContent = c ? `${Math.abs(c)}° ${c > 0 ? 'arched up' : 'hanging down'}` : 'straight';
    const { w, h } = sheet(p);
    let r = value.trim() ? textRings(spec, bar) : [];
    if (r.length && !item) {
      const b = bounds(r), k = Math.min(1, (w * 0.72) / b.w, (h * 0.72) / b.h);
      if (k < 1) { spec.size *= k; r = textRings(spec, bar); }
    }
    made = null;
    if (r.length) {
      made = { ...makeItem(value.trim().split('\n')[0].slice(0, 40), kind, r, item?.color ?? color), text: spec, x: w / 2, y: h / 2 };
      if (item) Object.assign(made, { id: item.id, x: item.x, y: item.y, sx: item.sx, sy: item.sy, rot: item.rot });
      const flat = { ...made, x: 0, y: 0, rot: 0 }, q = itemRings(flat), b = bounds(q);
      get(d, 'pv').innerHTML = `<svg viewBox="${b.x - 3} ${b.y - 3} ${b.w + 6} ${b.h + 6}"><path fill="#24424f" fill-rule="evenodd" d="${pathData(q)}"/></svg>`;
    } else get(d, 'pv').innerHTML = '';
    get(d, 'pn').textContent = !value.trim() ? '' : !made ? 'These characters have nothing to cut.' : kind === 'paper' ? 'Paper letters need to touch other paper. The paper check adds bridges if they don’t.' : '';
    get<HTMLButtonElement>(d, 'yes').disabled = !made;
  };
  d.addEventListener('input', run);
  d.addEventListener('click', e => { const id = (e.target as Element).closest('button')?.id; if (id === 'no') d.close(); else if (id === 'yes' && made) { const m = made; d.close(); done(m); } });
  run();
  get(d, 'v').focus();
}
