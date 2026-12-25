import { changesHtml, changesSince } from './changelog';
import { checkLayer } from './checks';
import { esc, stackSvg } from './exporter';
import { bounds, pathData } from './geometry';
import { itemRings, makeItem, sheet, type Item, type Kind, type Project } from './model';
import { countLoose, orderSwatches, pictureArea, pictureToProject, segment, type Order, type Segments } from './picture';
import { FONTS, textRings, type TextSpec } from './text';
import { DOWNLOAD, NOTES, VERSION } from './update';

function modal(html: string): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}
const get = <T extends HTMLElement = HTMLInputElement>(d: HTMLElement, id: string) => d.querySelector(`#${id}`) as T;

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
async function decode(file: Blob, name: string): Promise<HTMLImageElement> {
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

export async function pictureDialog(file: Blob, name: string, frame: Project, use: (p: Project) => void) {
  const img = await decode(file, name), title = name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60) || 'Picture', flat = /\.svg$/i.test(name) || file.type === 'image/svg+xml';
  const fit = Math.max(2, Math.min(10, Math.floor((frame.depth + frame.spacer) / (frame.paper + frame.spacer))));
  const d = modal(`<h2>Picture to sheets</h2><div class="split"><div><div id="pv" class="pv"></div><p class="note" id="pn" role="status"></p></div><div>
    <label class="field">Sheets of paper: <output id="on"></output><input type="range" id="n" min="2" max="10" value="${Math.min(6, fit)}"></label>
    <label class="field">Smallest detail: <output id="oa"></output><input type="range" id="a" min="1" max="100" value="${flat ? 4 : 30}"></label>
    <label class="field">Smoothing: <output id="os"></output><input type="range" id="s" min="0" max="2" step="0.1" value="${flat ? 0.2 : 0.6}"></label>
    <label class="field">Picture size<select id="f"><option value="cover">Fill the frame, cropping the edges</option><option value="contain">Show the whole picture</option></select></label>
    <label class="field">Loose pieces<select id="l"><option value="mix">Bridge short gaps, glue on the rest</option><option value="bridge">Bridge everything</option><option value="glue">Glue everything on</option></select></label>
    <label class="field">Order<select id="o"><option value="auto">Background, then light to dark</option><option value="dark">Dark in front</option><option value="light">Light in front</option><option value="own" disabled>Your own order</option></select></label>
    <p class="note">Front to back. Use the arrows to reorder.</p><ul class="list" id="sw"></ul></div></div>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary">Use this design</button></div>`);
  let seg: Segments | null = null, order: number[] = [], made: Project | null = null, timer = 0;
  const num = (id: string) => +get(d, id).value;
  if (flat) get<HTMLSelectElement>(d, 'f').value = 'contain';

  const sample = () => {
    const a = pictureArea(frame), W = a.w >= a.h ? 720 : Math.round((720 * a.w) / a.h), H = Math.round((W * a.h) / a.w);
    const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true })!;
    cv.width = W; cv.height = H;
    const f = get<HTMLSelectElement>(d, 'f').value === 'cover' ? Math.max : Math.min, k = f(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k;
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    seg = segment({ data: c.getImageData(0, 0, W, H).data, width: W, height: H }, num('n'));
    if (get<HTMLSelectElement>(d, 'o').value === 'own') get<HTMLSelectElement>(d, 'o').value = 'auto';
    order = orderSwatches(seg.swatches, get<HTMLSelectElement>(d, 'o').value as Order);
  };
  const build = () => {
    made = pictureToProject(frame, seg!, order, title, { minArea: num('a'), smooth: num('s'), loose: get<HTMLSelectElement>(d, 'l').value as 'mix' | 'bridge' | 'glue' });
    get(d, 'pv').innerHTML = stackSvg(made);
    const c = countLoose(made), extra = c.bridges + c.glue, issues = made.layers.flatMap(l => checkLayer(made!, l)).length, n = made.layers.length, plural = (k: number, s: string) => `${k} ${s}${k === 1 ? '' : 's'}`;
    get(d, 'pn').textContent = [`${n} sheets.`, n < num('n') ? 'There are no more distinct colors to split.' : '', extra ? `${[c.bridges ? plural(c.bridges, 'bridge') : '', c.glue ? `${plural(c.glue, 'piece')} to glue on` : ''].filter(Boolean).join(', ')}.` : 'No loose pieces.', extra > 25 ? 'Raise “Smallest detail” or use fewer sheets for an easier build.' : '', issues ? `The paper check has ${issues} ${issues === 1 ? 'note' : 'notes'}.` : '', n > fit ? `Your frame fits about ${fit} sheets with these spacers.` : ''].filter(Boolean).join(' ');
    get(d, 'sw').innerHTML = [...order].reverse().map((c, i) => `<li><span class="swatch" style="background:${seg!.swatches[c].color}"></span><span class="grow">${i === n - 1 ? 'Background' : `Color ${n - i}`}</span><button data-up="${i}" aria-label="Move forward" ${i ? '' : 'disabled'}>↑</button><button data-down="${i}" aria-label="Move back" ${i < n - 1 ? '' : 'disabled'}>↓</button></li>`).join('');
    get<HTMLButtonElement>(d, 'yes').disabled = false;
  };
  const run = (again: boolean) => {
    get(d, 'on').textContent = String(num('n')); get(d, 'oa').textContent = `${num('a')} mm²`; get(d, 'os').textContent = `${num('s')} mm`;
    get<HTMLButtonElement>(d, 'yes').disabled = true;
    get(d, 'pn').textContent = 'Working…';
    clearTimeout(timer);
    timer = window.setTimeout(() => { try { if (again || !seg) sample(); build(); } catch (e) { get(d, 'pn').textContent = `This picture could not be turned into sheets: ${(e as Error).message}`; } }, 120);
  };
  d.addEventListener('input', e => {
    const id = (e.target as Element).id;
    if (id === 'o') order = orderSwatches(seg!.swatches, get(d, 'o').value as Order);
    run(id === 'n' || id === 'f');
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
    else if (t.id === 'no') d.close();
    else if (t.id === 'yes' && made) { d.close(); use(made); }
  });
  run(true);
}

/** Add text, or change an existing text item. */
export function textDialog(p: Project, item: Item | null, done: (i: Item) => void) {
  const t: TextSpec = item?.text ?? { value: '', font: 'Arial Black', bold: false, stencil: true, size: 24 }, bar = Math.max(p.minWidth * 1.2, 1.5);
  const d = modal(`<h2>${item ? 'Edit text' : 'Add text'}</h2><div class="pv text" id="pv"></div><p class="note" id="pn" role="status"></p>
    <label class="field">Text<textarea id="v" maxlength="200" placeholder="A name, a date…">${esc(t.value)}</textarea></label>
    <div class="row"><label class="field">Font<input id="font" list="fonts" value="${esc(t.font)}" maxlength="80"><datalist id="fonts">${FONTS.map(f => `<option value="${f}">`).join('')}</datalist></label>
    <label class="field">What it does<select id="k"><option value="hole">Cuts letters out</option><option value="glue">Letters to glue on</option><option value="paper">Adds paper letters</option></select></label></div>
    <label><input type="checkbox" id="b" ${t.bold ? 'checked' : ''}> Bold</label> &nbsp; <label><input type="checkbox" id="st" ${t.stencil ? 'checked' : ''}> Stencil letters, so the middle of an O stays in</label>
    <p class="note">You can type the name of any font installed on this computer.</p>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary">${item ? 'Update text' : 'Add text'}</button></div>`);
  get<HTMLSelectElement>(d, 'k').value = item && item.kind !== 'bridge' ? item.kind : 'hole';
  let made: Item | null = null;
  const run = () => {
    const kind = get(d, 'k').value as Kind, value = get<HTMLTextAreaElement>(d, 'v').value.trimEnd();
    const spec: TextSpec = { value, font: get(d, 'font').value.trim() || 'Arial', bold: get(d, 'b').checked, stencil: get(d, 'st').checked, size: t.size };
    const { w, h } = sheet(p);
    let r = value.trim() ? textRings(spec, bar) : [];
    if (r.length && !item) {
      const b = bounds(r), k = Math.min(1, (w * 0.72) / b.w, (h * 0.72) / b.h);
      if (k < 1) { spec.size *= k; r = textRings(spec, bar); }
    }
    made = null;
    if (r.length) {
      made = { ...makeItem(value.trim().split('\n')[0].slice(0, 40), kind, r, item?.color ?? '#ffffff'), text: spec, x: w / 2, y: h / 2 };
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
