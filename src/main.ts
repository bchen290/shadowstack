import './style.css';
import { askScene, listModels, parseScene, PRESETS, sceneToProject, systemPrompt, type AiSettings, type Msg } from './ai';
import { checkLayer, checkProject, makeBridges, type Issue } from './checks';
import { depthDialog, exportCheckDialog, exportedDialog, layersDialog, paletteDialog, pictureDialog, saverDialog, startDialog, textDialog, whatsNewDialog } from './dialogs';
import { esc, exportZip, zipName } from './exporter';
import { printFiles } from './print';
import { printDialog } from './printdialog';
import { PRINT_MAX } from './regions';
import { checkSquare, fillOf, guideHtml, pictureDef } from './guide';
import { buildDepth, fitSpacer, isRoute, lightSpace, makePart, PART_KINDS, PARTS, route, SETUPS, wall, type PartKind } from './lights';
import { bounds, pathData, type Rings } from './geometry';
import { align, boxAround, canJoin, copies, join, middle, mirror, spin, spread, within, type Side } from './group';
import { FRAMES, glueRings, isPrinted, itemRings, layerRings, MACHINES, machine, parseProject, resize, sheet, uid, type Item, type Kind, type Project } from './model';
import { Preview } from './preview3d';
import { addShape, glueLoose, textSpot, seenThrough } from './place';
import { proofHtml } from './proof';
import { canFrame } from './frame';
import { canFold } from './spacers';
import { SHAPE_NAMES, SHAPES } from './shapes';
import { savedDesign } from './layered';
import { importSvg } from './svgimport';
import { TEMPLATES } from './templates';
import { check, DOWNLOAD, offer, readState, VERSION, type UpdateState } from './update';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage is full or blocked; Save still works */ } },
};

const firstVisit = !store.get('shadowstack.project');
let project: Project = load();
let layerId = project.layers.at(-1)!.id, itemId: string | null = null;
/** Other shapes selected together with `itemId`, on the same sheet. */
let more: string[] = [], several = false, clipboard: Item[] = [];
const select = (id: string | null, others: string[] = []) => { itemId = id; more = others.filter(x => x !== id); };
let issues: Issue[] = [], undo: string[] = [], redo: string[] = [], solo = false, in3d = false, lightView = false, partId: string | null = null, preview: Preview | null = null;
let ai: AiSettings = { url: 'http://localhost:1234/v1', model: '', key: '', think: false }, models: string[] = [], chat: Msg[] = [], busy: AbortController | null = null;
let aiNote = '', aiError = false, aiPrompt = '';
try { ai = { ...ai, ...JSON.parse(store.get('shadowstack.ai') ?? '{}') }; } catch { /* keep defaults */ }

// Most visitors to the website have no model server, so the AI part starts folded there. The downloaded app shows it.
const hosted = location.protocol === 'https:';
let aiOpen = store.get('shadowstack.aiOpen') ? store.get('shadowstack.aiOpen') === '1' : !!ai.model;

// The website is always current, so only a downloaded copy looks for updates.
const downloaded = location.protocol === 'file:';
let update = readState(store.get('shadowstack.update'));
function setUpdate(s: UpdateState) {
  update = s; store.set('shadowstack.update', JSON.stringify(s));
  const v = downloaded ? offer(s) : '';
  $('update').hidden = !v;
  $('update').innerHTML = v ? `<span><b>Version ${esc(v)} is available.</b> Save your design, then download it and replace this file.</span><a href="${DOWNLOAD}">Download</a><button id="whatsNew">What’s new</button><button id="skipUpdate">Not now</button>` : '';
}
const checkUpdate = async () => { const s = await check(update); setUpdate({ ...s, off: update.off, skip: update.skip }); };

function load(): Project { try { return parseProject(store.get('shadowstack.project')!); } catch { return TEMPLATES[0].make(); } }
const layer = () => project.layers.find(l => l.id === layerId) ?? project.layers.at(-1)!;
const part = () => project.lights?.parts.find(x => x.id === partId);
const chosen = () => layer().items.filter(i => i.id === itemId || more.includes(i.id));
const toggle = (id: string) => { const now = chosen().map(i => i.id); if (now.includes(id)) { const left = now.filter(x => x !== id); select(left.at(-1) ?? null, left); } else select(id, now); };
const item = () => layer().items.find(i => i.id === itemId) ?? null;
let toast = 0;
/** A short message. Problems stay until the next change; the rest fade after a while. */
function say(t: string, o: { undo?: boolean; keep?: boolean } = {}) {
  clearTimeout(toast);
  $('toast').innerHTML = t ? `<span>${esc(t)}</span>${o.undo ? '<button id="undoToast">Undo</button>' : ''}${o.keep ? '<button id="hideToast" aria-label="Dismiss">×</button>' : ''}` : '';
  if (t && !o.keep) toast = window.setTimeout(() => say(''), 8000);
}
const oops = (e: unknown) => say((e as Error).message, { keep: true });
const unit = () => (project.unit === 'in' ? 25.4 : 1);
const show = (mm: number) => +(mm / unit()).toFixed(project.unit === 'in' ? 3 : 1);

function change(f: () => void) {
  const before = JSON.stringify(project);
  say('');
  f();
  if (JSON.stringify(project) !== before) { undo.push(before); if (undo.length > 60) undo.shift(); redo = []; }
  refresh();
}
function restore(from: string[], to: string[]) {
  const s = from.pop();
  if (!s) return;
  say('');
  to.push(JSON.stringify(project));
  project = JSON.parse(s);
  refresh();
}
function replace(p: Project) { view = { k: 1, x: 0, y: 0 }; change(() => { project = p; layerId = p.layers.at(-1)!.id; select(null); }); }

function refresh() {
  if (!project.layers.some(l => l.id === layerId)) layerId = project.layers.at(-1)!.id;
  if (!item()) select(null); else more = more.filter(x => layer().items.some(i => i.id === x));
  issues = [...checkProject(project), ...project.layers.flatMap(l => checkLayer(project, l))];
  store.set('shadowstack.project', JSON.stringify(project));
  ($('name') as HTMLInputElement).value = project.name;
  ($('undo') as HTMLButtonElement).disabled = !undo.length;
  ($('redo') as HTMLButtonElement).disabled = !redo.length;
  keepFocus(() => { renderLeft(); renderRight(); });
  draw();
}
/** The panels are rebuilt after every change, so put the keyboard back where it was. */
function keepFocus(f: () => void) {
  const a = document.activeElement as HTMLElement | null, d = a?.dataset, key = !a || a === document.body ? '' : a.id ? `#${CSS.escape(a.id)}` : d && Object.keys(d).length ? `[data-${Object.keys(d)[0]}="${CSS.escape(Object.values(d)[0]!)}"]` : '';
  f();
  if (key && !document.activeElement?.matches(key)) document.querySelector<HTMLElement>(key)?.focus({ preventScroll: true });
}

/* ---------- panels ---------- */
const mark = (id: string) => { const l = issues.filter(i => i.layer === id); return l.length ? `<span class="dot ${l.some(i => i.level === 'error') ? '' : 'warn'}" role="img" aria-label="${esc(l.map(i => i.text).join('. '))}" title="${esc(l.map(i => i.text).join('. '))}">!</span>` : ''; };

function renderLeft() {
  const l = layer(), KIND: Record<Kind, string> = { paper: 'Paper', hole: 'Cut-out', glue: 'Glue-on', bridge: 'Bridge' };
  const describe = `
    <textarea id="prompt" placeholder="A fox under a big moon in a pine forest">${esc(aiPrompt)}</textarea>
    <div class="row" style="margin-top:7px">${busy ? '<button id="stop">Stop</button>' : `<button id="make" class="primary">Design it</button>${chat.length ? '<button id="tweak">Change last design</button>' : ''}`}</div>
    <p class="note ${aiError ? 'err' : ''}" id="aiNote" role="status">${esc(aiNote || (ai.model ? `Uses ${ai.model}.` : 'Uses a model running on your own computer or server.'))}</p>
    <details id="aiSet" ${ai.model ? '' : 'open'}><summary>Model settings</summary>
      <label class="field">Server<select id="aiPreset">${PRESETS.map(([n, u]) => `<option value="${u}" ${u === ai.url ? 'selected' : ''}>${n}</option>`).join('')}<option value="" ${PRESETS.some(q => q[1] === ai.url) ? '' : 'selected'}>Another server</option></select></label>
      <label class="field">Address<input id="aiUrl" value="${esc(ai.url)}" spellcheck="false"></label>
      <label class="field">API key, if it needs one<input id="aiKey" type="password" value="${esc(ai.key)}" autocomplete="off"></label>
      <div class="row" style="margin-top:7px"><button id="connect">Connect</button><select id="aiModel" aria-label="Model">${[...new Set([ai.model, ...models])].filter(Boolean).map(m => `<option ${m === ai.model ? 'selected' : ''}>${esc(m)}</option>`).join('') || '<option value="">No model yet</option>'}</select></div>
      <label><input type="checkbox" id="aiThink" ${ai.think ? 'checked' : ''}> Let the model think first (slower)</label>
      <p class="note">Any OpenAI-compatible server works. The address and key stay in this browser.${hosted ? ' To use a model on another computer, <a href="./index.html" download="shadowstack.html">download this app</a> and open the file.' : ''}</p></details>`;
  const picture = (title: string) => `<section class="p"><h2>${title}</h2><div class="row"><button id="picture">Colored paper</button><button id="printPic">Color printer</button></div><p class="note">Any photo, drawing or SVG. You can also drop or paste one here. Pictures stay on this computer.</p><div class="row"><button id="layered">Open layered cut files</button></div><p class="note">For designs that already come in sheets: one SVG with layers, several SVGs, or a zip.</p></section>`;
  $('left').innerHTML = `
  <section class="p"><h2>Sheets, front to back</h2><ul class="list">${[...project.layers].reverse().map(x => `<li class="${x.id === l.id ? 'on' : ''}"><input type="color" class="swatch" data-color="${x.id}" value="${x.color}" title="Change the paper color" aria-label="Paper color of ${esc(x.name)}"><button data-layer="${x.id}" ${x.id === l.id ? 'aria-current="true"' : ''}>${esc(x.name)}</button>${mark(x.id)}</li>`).join('')}</ul>
    ${project.layers.length > 1 ? '<div class="row"><button id="palette">Recolor the design</button></div>' : ''}
    <div class="row"><button id="addLayer">Add a sheet</button><button id="fwd" title="Move towards the front">Forward</button><button id="back" title="Move towards the back">Back</button><button id="delLayer" ${project.layers.length < 2 ? 'disabled' : ''}>Delete</button></div>
    <div class="row"><input type="color" id="layerColor" value="${l.color}" aria-label="Paper color"><input id="layerName" value="${esc(l.name)}" aria-label="Sheet name" maxlength="60"></div>
    <label><input type="checkbox" id="solid" ${l.solid ? 'checked' : ''}> Full sheet, no opening</label>
    ${project.layers[0] === l ? '' : `<label><input type="checkbox" id="free" ${l.free ? 'checked' : ''}> Separate pieces on foam, no border</label>`}
    ${project.picture ? `<label><input type="checkbox" id="photo" ${l.photo ? 'checked' : ''}> Print my picture on this sheet</label>` : ''}
  </section>
  <section class="p"><h2>Add shapes to “${esc(l.name)}”</h2>
    <div class="row" style="margin-bottom:9px"><button id="text">Add text</button></div>
    <div class="shapes">${SHAPE_NAMES.map(s => `<button data-shape="${s}" title="${s}" aria-label="Add ${s}"><svg viewBox="-2 -2 104 104" preserveAspectRatio="none"><path fill-rule="${s === 'building' ? 'evenodd' : 'nonzero'}" d="${SHAPES[s]}"/></svg><span>${s}</span></button>`).join('')}</div>
    <div class="row" style="margin-top:9px"><button id="import">Import SVG shape</button></div>
    <label><input type="checkbox" id="byColor"> Put each color on its own sheet</label>
  </section>
  <section class="p"><h2>On “${esc(l.name)}”</h2><ul class="list">${[...l.items].reverse().map(i => `<li class="${i.id === itemId || more.includes(i.id) ? 'on' : ''}"><button data-item="${i.id}" aria-pressed="${i.id === itemId || more.includes(i.id)}">${esc(i.name)}</button><span class="note" style="margin:0">${KIND[i.kind]}</span><button class="x" data-del="${i.id}" aria-label="Delete ${esc(i.name)}">×</button></li>`).join('') || '<li class="note">Nothing yet. Add a shape above.</li>'}</ul>
    ${l.items.length > 1 ? `<label><input type="checkbox" id="several" ${several ? 'checked' : ''}> Select several</label>${several ? '<p class="note">Tap shapes to add them, or drag a box around them. With a keyboard you can also hold Shift.</p>' : ''}` : ''}
  </section>
  ${picture('Start over from a picture')}
  ${hosted ? `<section class="p"><details id="aiBox" ${aiOpen ? 'open' : ''}><summary><h2>Design with your own AI model</h2></summary>${describe}</details></section>` : `<section class="p"><h2>Describe a scene to your AI model</h2>${describe}</section>`}`;
}

const fitButton = () => { const s = fitSpacer(project); return `<br><button id="makeFit">${s ? `Use ${show(s)} ${project.unit} spacers` : `Use a frame ${show(Math.ceil(buildDepth(project)))} ${project.unit} deep`}</button>`; };
/** Settings for lights and other parts, shown instead of the usual right side. */
function renderLights() {
  const L = project.lights, u = project.unit, st = u === 'in' ? 0.05 : 1, field = (id: string, label: string, mm: number) => `<label class="field">${label}<input type="number" id="${id}" value="${show(mm)}" step="${st}"></label>`;
  const part = L?.parts.find(x => x.id === partId), used = new Set(L?.parts.map(x => x.kind)), list = issues.filter(i => i.type === 'light' || i.type === 'depth');
  $('right').innerHTML = `
  <section class="p"><h2>${L ? 'Change the setup' : 'Light your box'}</h2>${L ? '' : '<p class="note">Pick one to start. The app makes room behind the paper and adds the parts to your files and instructions.</p>'}
    ${SETUPS.map(s => `<button class="setup" data-setup="${s.id}"><b>${s.name}</b><span>${s.text}</span></button>`).join('')}${L ? '<button id="noLights">Remove lights and parts</button>' : ''}</section>
  ${L ? `<section class="p"><h2>Check</h2>${list.length ? list.map(x => `<div class="issue ${x.level}">${esc(x.text)}${x.type === 'depth' ? fitButton() : ''}</div>`).join('') : '<p class="note">Everything fits.</p>'}
    <p class="note">Lights need ${show(lightSpace(project))} ${u}. In total, ${show(buildDepth(project))} of ${show(project.depth)} ${u}.</p></section>
  <section class="p"><h2>Parts</h2><ul class="list">${L.parts.map(x => `<li class="${x.id === partId ? 'on' : ''}"><button data-part="${x.id}" ${x.id === partId ? 'aria-current="true"' : ''}>${esc(x.name)}</button><span class="note">${x.place === 'back' ? 'outside' : 'inside'}</span><button class="x" data-unpart="${x.id}" aria-label="Remove ${esc(x.name)}">×</button></li>`).join('')}</ul>
    <label class="field">Add a part<select id="addPart"><option value="">Choose…</option>${PART_KINDS.filter(k => !isRoute(k) || !used.has(k)).map(k => `<option value="${k}">${PARTS[k].name}</option>`).join('')}</select></label></section>
  ${part ? `<section class="p"><h2>${esc(part.name)}</h2><p class="note">${PARTS[part.kind].note}.${isRoute(part.kind) ? '' : ' Sizes vary, so measure yours.'}</p>${part.color ? `<label class="field">Light color<input type="color" id="partColor" value="${part.color}"></label>` : ''}
    ${isRoute(part.kind) ? '' : `<div class="row">${field('partW', `Width (${u})`, part.w)}${field('partH', `Height (${u})`, part.h)}${field('partD', `Depth (${u})`, part.d)}</div><div class="row">${field('partX', 'From the left', part.x)}${field('partY', 'From the top', part.y)}</div>
    <label class="field">Where it goes<select id="partPlace"><option value="inside">Inside, behind the paper</option><option value="back" ${part.place === 'back' ? 'selected' : ''}>Outside, on the back</option></select></label>`}</section>` : ''}
  <section class="p"><h2>Box</h2>${field('lightSpace', `Space behind the paper, at least (${u})`, L.space)}
    <label class="field">Wire comes out at the<select id="lightExit">${[['none', 'No wire'], ['bottom', 'Bottom'], ['top', 'Top'], ['left', 'Left, from the front'], ['right', 'Right, from the front']].map(([v, n]) => `<option value="${v}" ${v === L.exit ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label><input type="checkbox" id="diffuser" ${L.diffuser ? 'checked' : ''}> Spread the light with vellum or tracing paper</label>
    <p class="note">Use low-voltage LEDs only, and follow their instructions. The glow in the 3D preview is a rough guide.</p></section>` : ''}`;
}
function drawLights() {
  const { w, h } = sheet(project), L = project.lights, t = wall(project), k = project.layers;
  const line = (r: [number, number][]) => 'M' + r.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L');
  $('canvas').innerHTML = `<svg viewBox="${viewBox()}" aria-label="Lights, seen from the front"><rect width="${w}" height="${h}" fill="#fff"/><g opacity=".22" pointer-events="none">${k.map(l => `<path fill="${l.color}" fill-rule="evenodd" d="${pathData(layerRings(project, l))}"/>`).join('')}</g>
    <rect x="${t}" y="${t}" width="${w - 2 * t}" height="${h - 2 * t}" fill="none" stroke="#5d6b69" stroke-width=".5" stroke-dasharray="3 2" pointer-events="none"/>
    ${(L?.parts ?? []).map(x => isRoute(x.kind) ? `<path class="route" d="${line(route(project, x.kind))}" stroke="${x.id === partId ? '#2f7fd6' : '#8a5a00'}" stroke-width="${x.kind === 'strip' ? 3 : 0.8}"/><path class="route" d="${line(route(project, x.kind))}" stroke="${x.color}" stroke-width="${x.kind === 'strip' ? 2 : 3}" stroke-dasharray="${x.kind === 'strip' ? '' : '.1 12'}" data-part="${x.id}"/>`
      : `<rect class="part ${x.place} ${x.id === partId ? 'on' : ''}" data-part="${x.id}" x="${x.x - x.w / 2}" y="${x.y - x.h / 2}" width="${x.w}" height="${x.h}" rx="${x.kind === 'puck' || x.kind === 'tealight' ? x.w / 2 : 2}"/><text x="${x.x}" y="${x.y}" font-size="5" text-anchor="middle" dominant-baseline="middle" pointer-events="none">${esc(x.name)}</text>`).join('')}</svg>`;
}

/** Which papers show through the selected hole. */
function through(i: Item) {
  const s = seenThrough(project, layer(), i);
  return s.length ? `<p class="note through">You see ${s.slice(0, 4).map(x => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join(' ')} through it.</p>` : project.layers[0] === layer() ? '<p class="note">There is no paper behind it.</p>' : '';
}
const isFrame = (a: number, b: number) => { const near = (x: number, y: number) => Math.abs(project.width - x * 25.4) < 0.3 && Math.abs(project.height - y * 25.4) < 0.3; return near(a, b) || near(b, a); };
const startDepth = (i: Item | null, photo = false) => depthDialog(project, i, p => { replace(p); say('Pick a sheet on the left, then add shapes to it.', { undo: true }); }, photo);
function groupPanel(many: Item[]) {
  const kind = many.every(i => i.kind === many[0].kind) ? many[0].kind : '', b = boxAround(many), tool = (s: Side, label: string) => `<button data-align="${s}">${label}</button>`;
  return `<section class="p"><h2>${many.length} shapes selected</h2>
    <p class="note">${show(b.w)} × ${show(b.h)} ${project.unit} together. Drag one to move them all.</p>
    <label class="field">What they do<select id="gKind">${kind && kind !== 'bridge' ? '' : '<option value="">Different things</option>'}<option value="paper" ${kind === 'paper' ? 'selected' : ''}>Add paper</option><option value="hole" ${kind === 'hole' ? 'selected' : ''}>Cut holes</option><option value="glue" ${kind === 'glue' ? 'selected' : ''}>Separate pieces, glued on</option></select></label>
    <div class="row"><button id="smaller">− Smaller</button><button id="bigger">+ Bigger</button></div><div class="row"><button id="flip">Flip</button><button id="dup">Duplicate</button><button id="delItem">Delete</button></div>
    <h3>Line up</h3><div class="row">${tool('left', 'Left')}${tool('center', 'Center')}${tool('right', 'Right')}</div><div class="row">${tool('top', 'Top')}${tool('middle', 'Middle')}${tool('bottom', 'Bottom')}</div>
    ${many.length > 2 ? '<div class="row"><button data-spread="x">Space evenly across</button><button data-spread="y">Space evenly down</button></div>' : ''}
    <div class="row"><button id="midX">Center across</button><button id="midY">Center down</button></div>
    ${canJoin(many) ? '<div class="row"><button id="joinItems">Join into one shape</button></div>' : ''}
    <label class="field">Move to sheet<select id="gLayer">${project.layers.map(l => `<option value="${l.id}" ${l.id === layerId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label></section>`;
}
let fineOpen = false;
function renderRight() {
  if (lightView) { renderLights(); return; }
  const i = item(), p = project, u = p.unit, st = p.unit === 'in' ? 0.05 : 1;
  const field = (id: string, label: string, mm: number, step = st) => `<label class="field">${label}<input type="number" id="${id}" value="${show(mm)}" step="${step}"></label>`;
  const b = i && bounds(i.rings), many = chosen();
  $('right').innerHTML = `
  ${many.length > 1 ? groupPanel(many) : i && b ? `<section class="p"><h2>Selected shape</h2>
    <div class="row"><input id="iName" value="${esc(i.name)}" aria-label="Shape name" maxlength="60">${i.kind === 'glue' ? `<input type="color" id="iColor" value="${i.color}" aria-label="Glue-on color">` : ''}</div>
    <label class="field">What it does<select id="iKind"><option value="paper">Adds paper</option><option value="hole">Cuts a hole</option><option value="glue">Separate piece, glued on</option>${i.kind === 'bridge' ? '<option value="bridge">Bridge holding a loose piece</option>' : ''}</select></label>${i.kind === 'hole' ? through(i) : ''}
    <div class="row" style="margin-top:7px">${field('iW', `Width (${u})`, b.w * Math.abs(i.sx))}${field('iH', `Height (${u})`, b.h * Math.abs(i.sy))}<label class="field">Turn (°)<input type="number" id="iRot" value="${+i.rot.toFixed(1)}" step="5"></label></div>
    ${i.text ? '<div class="row"><button id="editText">Edit text</button></div>' : ''}<div class="row"><button id="smaller">− Smaller</button><button id="bigger">+ Bigger</button></div><div class="row"><button id="flip">Flip</button><button id="dup">Duplicate</button><button id="delItem">Delete</button></div>${i.kind === 'bridge' ? '' : '<div class="row"><button id="steps">Repeat on every sheet, larger each time</button></div>'}
    <div class="row"><button id="midX">Center across</button><button id="midY">Center down</button></div>
    <label class="field">Move to sheet<select id="iLayer">${p.layers.map(l => `<option value="${l.id}" ${l.id === layerId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label></section>` : ''}
  <section class="p"><h2>Will it hold together?</h2>${issues.length ? issues.map(x => { const l = p.layers.find(q => q.id === x.layer); return `<div class="issue ${x.level}">${l ? `<b>${esc(l.name)}</b>` : ''}${esc(x.text)}${x.type === 'depth' ? fitButton() : ''}${x.type === 'print' ? '<br><button id="fitPrint">Shrink the design to fit</button>' : ''}${l ? `<br><button data-show="${l.id}">Show</button> ${x.type === 'loose' ? `<button data-bridge="${l.id}">Add bridges</button> <button data-glue="${l.id}">Glue to a sheet behind</button>` : ''}` : ''}</div>`; }).join('') : '<p class="good"><b>Yes.</b> No paper will fall out, and nothing is too thin.</p>'}</section>
  <section class="p"><h2>How it is made</h2><label class="field">Files<select id="mode"><option value="cut">${!p.print && p.layers.some(l => isPrinted(p, l)) ? 'Picture printed, the rest cut from paper' : 'Cut from colored paper (SVG)'}</option><option value="print" ${p.print ? 'selected' : ''}>Print in color, then cut (images)</option></select></label>
    <p class="note">${p.print ? 'For white cardstock and a color printer. Glue-on pieces are printed in place.' : p.layers.some(l => isPrinted(p, l)) ? 'Sheets with your picture are printed. The others are cut from colored paper.' : 'No printer needed.'}</p>
    ${p.layers.some(l => isPrinted(p, l)) ? '' : `<div class="row"><button id="saver">Use less cardstock</button></div>
    <label><input type="checkbox" id="pack" ${p.pack ? 'checked' : ''}> Cut small pieces from leftover paper</label>`}
    ${p.layers.length > 1 ? `<label class="field" style="margin-top:7px">Spacers between sheets<select id="spacers"><option value="">Foam tape or foam board strips</option><option value="frame" ${p.spacers === 'frame' ? 'selected' : ''}>Frames from thick card (cut file)</option><option value="fold" ${p.spacers === 'fold' ? 'selected' : ''}>Folded from cardstock (cut files)</option></select></label>${p.spacers === 'fold' ? `<p class="note">${canFold(p) ? 'No foam needed. Strips fold along dashed cuts into hollow bars.' : `Folding needs a border of at least ${show(7)} ${u} and spacers of at least ${show(2.5)} ${u}. Until then the instructions use foam.`}</p>` : ''}` : ''}
    <div class="row" style="margin-top:7px"><button id="proof">Print a test at actual size</button></div><p class="note">See the finished front on plain paper before you cut anything.</p></section>
  <section class="p"><h2>Frame</h2>
    <label class="field">Cutting machine<select id="machine">${MACHINES.map(m => `<option value="${m.id}" ${m === machine(p) ? 'selected' : ''}>${m.name}</option>`).join('')}</select></label>
    <div class="row"><label class="field">Frame size<select id="frameSize"><option value="">Your own size</option>${FRAMES.map(([a, b], n) => `<option value="${n}" ${isFrame(a, b) ? 'selected' : ''}>${a} × ${b} in</option>`).join('')}</select></label>${p.width === p.height ? '' : '<button id="turn" style="align-self:end">Turn it</button>'}</div>
    <div class="row">${field('pW', `Inside width (${u})`, p.width)}${field('pH', `Inside height (${u})`, p.height)}</div>
    <div class="row"><label style="flex:1"><input type="checkbox" id="ownFrame" ${p.frame ? 'checked' : ''}> Make the frame from cardstock too</label>${p.frame ? `<input type="color" id="frameColor" value="${p.frame}" aria-label="Frame color" style="flex:none;width:52px">` : ''}</div>${p.frame ? `<p class="note">${canFrame(p) ? 'Made as deep as the design needs, so the usable depth below doesn’t matter. See it in 3D.' : `A folded frame needs a paper border of at least ${show(6)} ${u}, and sides that fit your machine. Until then the instructions ask for a bought frame.`}</p>` : ''}
    <div class="row">${field('pD', `Usable depth (${u})`, p.depth)}<label class="field">Units<select id="unit"><option value="in">inches</option><option value="mm">millimetres</option></select></label></div>
    <details id="fine" ${fineOpen ? 'open' : ''}><summary>Border, spacers and other measurements</summary>
    <div class="row">${field('pB', `Paper border (${u})`, p.border)}${field('pS', `Spacers (${u})`, p.spacer, p.unit === 'in' ? 0.0625 : 0.5)}</div>
    <div class="row">${field('pG', `Fit gap (${u})`, p.gap, p.unit === 'in' ? 0.01 : 0.5)}${field('pM', `Thinnest part (${u})`, p.minWidth, p.unit === 'in' ? 0.01 : 0.1)}</div>
    <div class="row">${field('pT', `Paper thickness (${u})`, p.paper, p.unit === 'in' ? 0.001 : 0.05)}<span></span></div>
    </details>
    <p class="note">Stack depth: ${show(buildDepth(p))} of ${show(p.depth)} ${u}</p></section>
  <section class="p"><p class="note">Shadowstack ${VERSION}</p>${downloaded ? `<label><input type="checkbox" id="autoUpdate" ${update.off ? '' : 'checked'}> Check GitHub for updates once a day</label><p class="note">Your designs are never sent.</p>` : ''}</section>`;
  ($('unit') as HTMLSelectElement).value = u;
  if (i && many.length < 2) ($('iKind') as HTMLSelectElement).value = i.kind;
}

/* ---------- canvas ---------- */
/** Zoom level, and how far the middle of the view is from the middle of the sheet (mm). */
let view = { k: 1, x: 0, y: 0 }, guides: { x?: number; y?: number } = {};
/** A box being dragged around shapes to select them. */
let box: { a: { x: number; y: number }; b: { x: number; y: number }; had: string[] } | null = null;
function viewBox() {
  const { w, h } = sheet(project), W = w + 8, H = h + 16;
  // Never lose sight of the sheet.
  const mx = (W / 2) * (1 - 1 / view.k), my = (H / 2) * (1 - 1 / view.k);
  view.x = Math.max(-mx, Math.min(mx, view.x)); view.y = Math.max(-my, Math.min(my, view.y));
  $('zoomFit').textContent = `${Math.round(view.k * 100)}%`;
  return `${W / 2 - 4 + view.x - W / 2 / view.k} ${H / 2 - 12 + view.y - H / 2 / view.k} ${W / view.k} ${H / view.k}`;
}
/** Millimetres per screen pixel. */
const pixel = () => { const { w, h } = sheet(project), b = $('canvas'); return Math.max(w / (b.clientWidth || 1), h / (b.clientHeight || 1)) / view.k; };
/** Zoom, keeping the point under the fingers or the mouse in place. */
function zoom(by: number, at?: { clientX: number; clientY: number }) {
  const k = Math.max(1, Math.min(12, view.k * by));
  const a = at && point(at);
  view.k = k; draw();
  if (a) { const b = point(at!); view.x += a.x - b.x; view.y += a.y - b.y; draw(); }
}
/** Pull a dragged shape onto the middle of the sheet or in line with another shape. */
function snapTo(i: Item) {
  const s = sheet(project), near = 7 * pixel(), others = layer().items.filter(x => x !== i && !more.includes(x.id));
  const best = (v: number, to: number[]) => to.reduce<number | undefined>((a, t) => (Math.abs(t - v) < near && (a === undefined || Math.abs(t - v) < Math.abs(a - v)) ? t : a), undefined);
  guides = { x: best(i.x, [s.w / 2, ...others.map(x => x.x)]), y: best(i.y, [s.h / 2, ...others.map(x => x.y)]) };
  if (guides.x !== undefined) i.x = guides.x;
  if (guides.y !== undefined) i.y = guides.y;
}
function draw() {
  if (in3d) {
    preview ??= new Preview($('three'));
    preview.update(project, ($('lit') as HTMLInputElement).checked, +($('spread') as HTMLInputElement).value);
    return;
  }
  if (lightView) { drawLights(); return; }
  const { w, h } = sheet(project), at = project.layers.findIndex(l => l.id === layerId), sel = item(), out: string[] = [];
  const paper = (r: Rings, c: string, extra = '') => `<path fill="${c}" fill-rule="evenodd" d="${pathData(r)}" ${extra}/>`;
  // Shapes on the sheets behind can be clicked too. Large cut-outs are skipped, because you look through them.
  const under: string[] = [], hits = (l: typeof project.layers[0]) => `<path fill="transparent" fill-rule="evenodd" data-sheet="${l.id}" d="${pathData(layerRings(project, l))}"/>` + l.items.filter(x => { const b = bounds(x.rings); return x.kind !== 'hole' || b.w * b.h * Math.abs(x.sx * x.sy) < 0.05 * w * h; }).map(x => `<path class="item" data-hit="${x.id}" data-sheet="${l.id}" fill-rule="evenodd" d="${pathData(itemRings(x))}"/>`).join('');
  const pic = 'canvas-picture';
  project.layers.forEach((l, i) => {
    if (solo && i !== at) return;
    const r = layerRings(project, l);
    if (i > at) { out.push(`<path d="${pathData(r)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".5" pointer-events="none"/>`); return; }
    if (i !== at) under.push(hits(l));
    out.push(`<g filter="url(#sh)" pointer-events="none">${paper(r, fillOf(project, l, pic))}${l.items.filter(x => x.kind === 'glue').map(x => paper(glueRings(project, x), x.color)).join('')}</g>`);
  });
  out.push(...under);
  for (const i of layer().items) out.push(`<path class="item" data-hit="${i.id}" fill-rule="evenodd" d="${pathData(itemRings(i))}"/>`);
  for (const x of issues) if (x.layer === layerId && x.rings.length) out.push(`<path class="flag" stroke-width=".6" d="${pathData(x.rings)}"/>`);
  const many = chosen();
  if (sel && many.length > 1) for (const i of many) { const q = bounds(itemRings(i)); out.push(`<rect class="sel also" x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" stroke-width="${0.45 / view.k}"/>`); }
  if (sel) {
    // Easy to grab at any screen size: about 44 px for fingers and 24 px for a mouse.
    const z = view.k, r = 2.6 / z, up = 8 / z, reach = Math.max(r, (matchMedia('(pointer:coarse)').matches ? 22 : 12) * pixel());
    const all = many.length > 1 ? boxAround(many) : null, b = all ?? bounds(sel.rings), hw = all ? b.w / 2 : (b.w * Math.abs(sel.sx)) / 2, hh = all ? b.h / 2 : (b.h * Math.abs(sel.sy)) / 2, c = all ? middle(all) : sel;
    out.push(`<g transform="translate(${c.x} ${c.y}) rotate(${all ? 0 : sel.rot})"><rect class="sel" x="${-hw}" y="${-hh}" width="${2 * hw}" height="${2 * hh}" stroke-width="${0.7 / z}"/><path class="sel" stroke-width="${0.7 / z}" d="M0 ${-hh}V${-hh - up}"/><circle class="handle r" data-handle="turn" cx="0" cy="${-hh - up}" r="${r}" stroke-width="${0.8 / z}"/><rect class="handle" data-handle="size" x="${hw - r}" y="${hh - r}" width="${2 * r}" height="${2 * r}" stroke-width="${0.8 / z}"/><circle class="reach r" data-handle="turn" cx="0" cy="${-hh - up}" r="${reach}"/><circle class="reach" data-handle="size" cx="${hw}" cy="${hh}" r="${reach}"/></g>`);
  }
  if (box) out.push(`<rect class="sel pick" x="${Math.min(box.a.x, box.b.x)}" y="${Math.min(box.a.y, box.b.y)}" width="${Math.abs(box.a.x - box.b.x)}" height="${Math.abs(box.a.y - box.b.y)}" stroke-width="${1.2 * pixel()}"/>`);
  if (guides.x !== undefined) out.push(`<path class="guide" stroke-width="${1.5 * pixel()}" d="M${guides.x} -12V${h + 4}"/>`);
  if (guides.y !== undefined) out.push(`<path class="guide" stroke-width="${1.5 * pixel()}" d="M-4 ${guides.y}H${w + 4}"/>`);
  $('canvas').innerHTML = `<svg viewBox="${viewBox()}" aria-label="Sheet editor"><defs><filter id="sh" x="-5%" y="-5%" width="110%" height="112%"><feDropShadow dx="0" dy="1.1" stdDeviation="1.1" flood-opacity=".45"/></filter>${pictureDef(project, pic)}</defs><rect x="0" y="0" width="${w}" height="${h}" fill="#c3cbc7"/>${out.join('')}</svg>`;
}

const point = (e: { clientX: number; clientY: number }) => { const s = $('canvas').querySelector('svg')!, q = new DOMPoint(e.clientX, e.clientY).matrixTransform(s.getScreenCTM()!.inverse()); return { x: q.x, y: q.y }; };
let drag: { mode: string; before: string; from: { x: number; y: number }; o: Item; all: Item[]; c: { x: number; y: number }; tap: boolean } | null = null, frame = 0;
let partDrag: { x: number; y: number; ox: number; oy: number; before: string } | null = null;
// Two fingers zoom and move the view. With one, dragging beside a shape moves the view while zoomed in.
const fingers = new Map<number, { clientX: number; clientY: number }>();
let pan: { from: { clientX: number; clientY: number }; x: number; y: number } | null = null, pinch: { d: number; m: { clientX: number; clientY: number } } | null = null;
const two = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, m: { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 } }; };
const startPan = (e: PointerEvent) => { if (view.k > 1) { pan = { from: e, x: view.x, y: view.y }; $('canvas').setPointerCapture(e.pointerId); } };
$('canvas').addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025)), e); }
  else if (view.k > 1) { e.preventDefault(); const p = pixel(); view.x += (e.shiftKey ? e.deltaY : e.deltaX) * p; view.y += (e.shiftKey ? 0 : e.deltaY) * p; draw(); }
}, { passive: false });
$('canvas').addEventListener('pointerdown', e => {
  fingers.set(e.pointerId, e);
  if (fingers.size === 2) {
    // The first finger may have started moving something; put that back.
    if (drag) { project = JSON.parse(drag.before); drag = null; }
    if (partDrag) { project = JSON.parse(partDrag.before); partDrag = null; }
    pan = null; box = null; guides = {}; pinch = two(); refresh(); return;
  }
  if (fingers.size > 2) return;
  if (lightView) {
    partId = (e.target as Element).getAttribute('data-part');
    const x = project.lights?.parts.find(q => q.id === partId), q = point(e);
    if (x && !isRoute(x.kind)) { partDrag = { x: q.x, y: q.y, ox: x.x, oy: x.y, before: JSON.stringify(project) }; $('canvas').setPointerCapture(e.pointerId); } else startPan(e);
    renderRight(); draw();
    return;
  }
  const t = e.target as Element, mode = t.getAttribute('data-handle'), hit = t.getAttribute('data-hit');
  const on = t.getAttribute('data-sheet');
  const add = several || e.shiftKey || e.ctrlKey || e.metaKey;
  if (!mode && add && (on || !hit)) { const q = point(e); box = { a: q, b: q, had: chosen().map(x => x.id) }; $('canvas').setPointerCapture(e.pointerId); return; }
  if (!mode && add && hit) { toggle(hit); renderLeft(); renderRight(); draw(); return; }
  // The first click on another sheet only selects, so nothing moves by accident.
  if (!mode && on) { layerId = on; select(hit); refresh(); say(`Now editing: ${layer().name}`); startPan(e); return; }
  // A press on one of several selected shapes may start a drag of all of them. A plain click then picks just that one.
  const tap = !mode && !!hit && more.length > 0 && chosen().some(x => x.id === hit);
  if (tap) select(hit, chosen().map(x => x.id));
  else if (!mode) { select(hit); renderLeft(); renderRight(); if (hit) pane('right'); }
  if (!mode && !hit && view.k === 1) { const q = point(e); box = { a: q, b: q, had: [] }; $('canvas').setPointerCapture(e.pointerId); }
  const i = item();
  if (i && (mode || hit)) { drag = { mode: mode ?? 'move', before: JSON.stringify(project), from: point(e), o: { ...i }, all: structuredClone(chosen()), c: middle(boxAround(chosen())), tap }; $('canvas').setPointerCapture(e.pointerId); }
  else startPan(e);
  draw();
});
$('canvas').addEventListener('pointermove', e => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e);
  if (pinch) {
    if (fingers.size < 2) return;
    const n = two(), a = point(pinch.m);
    view.k = Math.max(1, Math.min(12, (view.k * n.d) / pinch.d)); draw();
    const b = point(n.m); view.x += a.x - b.x; view.y += a.y - b.y; pinch = n; draw();
    return;
  }
  if (pan) { const p = pixel(); view.x = pan.x - (e.clientX - pan.from.clientX) * p; view.y = pan.y - (e.clientY - pan.from.clientY) * p; cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); return; }
  if (partDrag) {
    const x = project.lights?.parts.find(q => q.id === partId), q = point(e), s = sheet(project);
    if (x) { x.x = Math.max(0, Math.min(s.w, partDrag.ox + q.x - partDrag.x)); x.y = Math.max(0, Math.min(s.h, partDrag.oy + q.y - partDrag.y)); cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); }
    return;
  }
  if (box) { box.b = point(e); cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); return; }
  const i = item();
  if (!drag || !i) return;
  const q = point(e), o = drag.o;
  if (drag.mode === 'move') { const s = sheet(project); i.x = Math.max(0, Math.min(s.w, o.x + q.x - drag.from.x)); i.y = Math.max(0, Math.min(s.h, o.y + q.y - drag.from.y)); if (e.altKey) guides = {}; else snapTo(i); if (Math.hypot(q.x - drag.from.x, q.y - drag.from.y) > 4 * pixel()) drag.tap = false; if (drag.all.length > 1) { const dx = i.x - o.x, dy = i.y - o.y; chosen().forEach((x, n) => { x.x = drag!.all[n].x + dx; x.y = drag!.all[n].y + dy; }); } }
  else if (drag.all.length > 1) {
    const c = drag.c, f = drag.from, a = ((Math.atan2(q.y - c.y, q.x - c.x) - Math.atan2(f.y - c.y, f.x - c.x)) * 180) / Math.PI;
    if (drag.mode === 'turn') spin(chosen(), drag.all, c, e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a));
    else spin(chosen(), drag.all, c, 0, Math.max(0.02, Math.hypot(q.x - c.x, q.y - c.y) / Math.max(0.1, Math.hypot(f.x - c.x, f.y - c.y))));
  }
  else if (drag.mode === 'turn') { const a = (Math.atan2(q.y - o.y, q.x - o.x) * 180) / Math.PI + 90; i.rot = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a); }
  else {
    const k = Math.max(0.02, Math.hypot(q.x - o.x, q.y - o.y) / Math.max(0.1, Math.hypot(drag.from.x - o.x, drag.from.y - o.y)));
    i.sx = o.sx * k; i.sy = o.sy * k;
  }
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => { issues = issues.filter(x => x.layer !== layerId); draw(); });
});
const drop = (e: PointerEvent) => {
  fingers.delete(e.pointerId);
  if (pinch) { if (!fingers.size) pinch = null; return; }
  if (pan) { pan = null; return; }
  guides = {};
  if (partDrag) { const b = partDrag.before; partDrag = null; cancelAnimationFrame(frame); if (JSON.stringify(project) !== b) { undo.push(b); redo = []; } refresh(); return; }
  if (box) {
    const got = within(layer().items, box.a, box.b).map(x => x.id), ids = [...new Set([...box.had, ...got])]; box = null; cancelAnimationFrame(frame);
    if (ids.length) select(ids.at(-1)!, ids);
    refresh(); if (ids.length > 1) say(`${ids.length} shapes selected.`);
    return;
  }
  if (!drag) return;
  cancelAnimationFrame(frame);
  if (drag.tap) { project = JSON.parse(drag.before); select(itemId); }
  const before = drag.before;
  drag = null;
  if (JSON.stringify(project) !== before) { undo.push(before); redo = []; }
  refresh();
};
$('canvas').addEventListener('pointerup', drop);
$('canvas').addEventListener('pointercancel', drop);

/* ---------- actions ---------- */
const openGuide = () => openPage(guideHtml(project), 'The instructions are also in the export.');
function openPage(html: string, instead: string) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  if (!window.open(url, '_blank')) say(`Your browser blocked the new tab. ${instead}`, { keep: true });
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function removeItems(ids: string[]) {
  const gone = layer().items.filter(i => ids.includes(i.id));
  if (!gone.length) return;
  change(() => { const l = layer(); l.items = l.items.filter(i => !ids.includes(i.id)); });
  say(gone.length > 1 ? `Deleted ${gone.length} shapes.` : `Deleted ${gone[0].name}.`, { undo: true });
}
const addAll = (items: Item[]) => { layer().items.push(...items); select(items.at(-1)!.id, items.map(i => i.id)); };
function duplicate() { const c = copies(chosen(), 6); if (c.length) change(() => addAll(c)); }
function copy() { clipboard = structuredClone(chosen()); say(clipboard.length > 1 ? `Copied ${clipboard.length} shapes.` : `Copied ${clipboard[0].name}.`); }
/** Pasting on another sheet keeps the place, so things line up. On the same sheet the copy moves a little to show. */
function paste() {
  if (!clipboard.length) return;
  const c = copies(clipboard, layer().items.some(i => clipboard.some(x => x.id === i.id)) ? 6 : 0);
  change(() => addAll(c)); say(`Pasted on “${layer().name}”.`, { undo: true });
}
const shift = (dx: number, dy: number) => { for (const i of chosen()) { i.x += dx; i.y += dy; } };
function moveLayer(d: number) { change(() => { const a = project.layers, i = a.findIndex(l => l.id === layerId), j = i + d; if (j >= 0 && j < a.length) [a[i], a[j]] = [a[j], a[i]]; }); }
function saveBlob(data: BlobPart, name: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function pick(accept: string, done: (f: File, all: File[]) => Promise<void>, multiple = false) {
  const f = $('file') as HTMLInputElement;
  f.accept = accept; f.value = ''; f.multiple = multiple;
  f.onchange = async () => { if (f.files?.[0]) try { await done(f.files[0], [...f.files]); } catch (e) { oops(e); } };
  f.click();
}
async function doImport(f: File, byColor: boolean) {
  const { items, warnings } = await importSvg(await f.text(), f.name.replace(/\.svg$/i, '').slice(0, 50), project, byColor);
  change(() => {
    if (items.length === 1) layer().items.push(items[0]);
    else {
      // Drawing order in the file becomes back to front, on new sheets in front of the current one.
      const at = project.layers.findIndex(l => l.id === layerId) + 1, use = items.slice(0, 10);
      if (items.length > use.length) warnings.push(`Only the first ${use.length} of ${items.length} colors were used.`);
      project.layers.splice(at, 0, ...use.map(i => ({ id: uid(), name: i.name, color: i.color, solid: false, items: [i] })));
      layerId = project.layers[at + use.length - 1].id;
    }
    select(items.length === 1 ? items[0].id : null);
  });
  say(warnings.join(' ') || 'Imported.', { keep: !!warnings.length });
}

const fromLayers = async (all: File[]) => {
  const own = await savedDesign(all);
  if (own) try { const p = parseProject(own); replace(p); say(`Opened ${p.name}.`, { undo: true }); return; } catch { /* some other program's file */ }
  await layersDialog(all, project, p => { replace(p); say('Your design is ready to edit.', { undo: true }); });
};
function fromPicture(f: Blob, name: string, print = false): Promise<void> {
  const use = (p: Project) => { replace(p); say('Your picture is ready to edit.', { undo: true }); }, other = () => void fromPicture(f, name, !print);
  // A new picture replaces the printed one, so start from the frame settings only.
  const { picture: _, print: __, ...frame } = project;
  return (print ? printDialog : pictureDialog)(f, name, frame, use, other).catch(oops);
}
async function dropped(f: File) {
  if (document.querySelector('dialog')) return;
  if (/\.json$/i.test(f.name)) { try { replace(parseProject(await f.text())); say('Opened.', { undo: true }); } catch (e) { oops(e); } }
  else if (f.type.startsWith('image/')) await fromPicture(f, f.name);
  else say('Drop a picture, an SVG or a saved project.');
}
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); const all = [...(e.dataTransfer?.files ?? [])], f = all[0]; if (!f || document.querySelector('dialog')) return; if (/\.zip$/i.test(f.name) || (all.length > 1 && all.every(x => /\.(svg|zip)$/i.test(x.name)))) fromLayers(all).catch(oops); else void dropped(f); });
document.addEventListener('paste', e => { const f = e.clipboardData?.files[0]; if (f) { e.preventDefault(); void dropped(f); } });

async function connect() {
  ai.url = ($('aiUrl') as HTMLInputElement).value; ai.key = ($('aiKey') as HTMLInputElement).value;
  try {
    models = await listModels(ai);
    if (!models.length) throw new Error('The server is reachable but lists no models.');
    if (!models.includes(ai.model)) ai.model = models[0];
    aiNote = `Connected. ${models.length} ${models.length === 1 ? 'model' : 'models'} available.`; aiError = false;
    store.set('shadowstack.ai', JSON.stringify(ai));
  } catch (e) { aiNote = (e as Error).message; aiError = true; }
  renderLeft();
  ($('aiSet') as HTMLDetailsElement).open = true;
}
async function design(tweak: boolean) {
  aiPrompt = ($('prompt') as HTMLTextAreaElement).value.trim();
  if (!aiPrompt) { aiNote = tweak ? 'Say what to change first.' : 'Describe the scene first.'; aiError = true; renderLeft(); return; }
  if (!ai.model) { aiNote = 'Connect to a model server first.'; aiError = true; renderLeft(); return; }
  const fit = Math.max(3, Math.min(7, Math.floor((project.depth - lightSpace(project) + project.spacer) / (project.paper + project.spacer))));
  const history: Msg[] = tweak ? chat : [{ role: 'system', content: systemPrompt(fit) }];
  const messages: Msg[] = [...history, { role: 'user', content: tweak ? `Change the scene: ${aiPrompt}\nReturn the whole scene again.` : aiPrompt }];
  busy = new AbortController(); aiError = false; aiNote = 'Waiting for the model…'; renderLeft();
  const t0 = Date.now();
  let chars = 0;
  const tick = setInterval(() => { aiNote = `${chars ? 'Drawing' : 'Waiting for the model, which may be loading or thinking'}… ${Math.round((Date.now() - t0) / 1000)} s`; $('aiNote').textContent = aiNote; }, 1000);
  try {
    const text = await askScene(ai, messages, n => { chars = n; }, busy.signal);
    const { project: made, skipped, bridges } = sceneToProject(parseScene(text), project);
    // Keep the original request and the newest scene only, so follow-ups stay short.
    chat = [messages[0], messages[1], { role: 'assistant', content: text }];
    aiNote = [`Done in ${Math.round((Date.now() - t0) / 1000)} s.`, bridges ? `Added ${bridges} ${bridges === 1 ? 'bridge' : 'bridges'} to hold loose pieces.` : '', skipped.length ? `Left out pieces that could not work: ${skipped.join(', ')}.` : '', '“Change last design” starts from this version, without your own edits. Undo brings anything back.'].filter(Boolean).join(' ');
    aiPrompt = ''; busy = null;
    replace(made);
  } catch (e) {
    aiError = (e as Error).name !== 'AbortError';
    aiNote = aiError ? (e as Error).message : 'Stopped.';
  } finally { clearInterval(tick); }
  busy = null;
  renderLeft();
}

document.addEventListener('click', e => {
  const t = (e.target as Element).closest('button');
  if (!t || t.closest('dialog')) return;
  const d = t.dataset;
  if (d.setup) { change(() => { project.lights = SETUPS.find(s => s.id === d.setup)!.make(project); }); ($('lit') as HTMLInputElement).checked = true; partId = null; say('Lights added. Open the 3D preview to see them glow.', { undo: true }); }
  else if (d.part) { partId = d.part; refresh(); }
  else if (d.unpart) { change(() => { const L = project.lights!; L.parts = L.parts.filter(x => x.id !== d.unpart); }); say('Part removed.', { undo: true }); }
  else if (d.layer || d.show) { layerId = (d.layer ?? d.show)!; select(null); if (lightView || (d.show && in3d)) tab(false); refresh(); }
  else if (d.pane) pane(d.pane);
  else if (d.item) { if (several || e.shiftKey || e.ctrlKey || e.metaKey) { toggle(d.item); refresh(); } else { select(d.item); refresh(); pane('right'); } }
  else if (d.align) change(() => align(chosen(), d.align as Side));
  else if (d.spread) change(() => spread(chosen(), d.spread as 'x'));
  else if (d.del) removeItems([d.del]);
  else if (d.bridge) change(() => { const l = project.layers.find(x => x.id === d.bridge)!; layerId = l.id; l.items.push(...makeBridges(project, l)); });
  else if (d.glue) { let n = 0; change(() => { const l = project.layers.find(x => x.id === d.glue)!; n = glueLoose(project, l); }); say(n ? `Glued ${n === 1 ? 'it' : `${n} pieces`} to the sheet behind.` : 'There is no paper behind it to glue it to. Add a bridge or move it.', { undo: !!n }); }
  else if (d.shape) { change(() => { const a = addShape(project, layerId, d.shape!); layerId = a.layer.id; select(a.item.id); }); say(item()?.kind === 'glue' ? `Added to “${layer().name}” as a piece to glue on.` : `Added to “${layer().name}”.`); }
  else switch (t.id) {
    case 'undo': restore(undo, redo); break;
    case 'redo': restore(redo, undo); break;
    case 'save': saveBlob(JSON.stringify(project), zipName(project).replace('.zip', '.shadowstack.json'), 'application/json'); break;
    case 'open': pick('.json', async f => { replace(parseProject(await f.text())); say('Opened.', { undo: true }); }); break;
    case 'whatsNew': void whatsNewDialog(update.latest); break;
    case 'skipUpdate': setUpdate({ ...update, skip: update.latest }); break;
    case 'guide': openGuide(); break;
    case 'proof': openPage(proofHtml(project), 'Allow new tabs for this page and try again.'); break;
    case 'export': {
      const bad = issues.filter(i => i.level === 'error'), loose = bad.filter(i => i.type === 'loose');
      const go = async () => { try { saveBlob(exportZip(project, await printFiles(project)) as BlobPart, zipName(project), 'application/zip'); exportedDialog(zipName(project), checkSquare(project) < 30 ? '1 × 1 in' : '50 × 50 mm', openGuide); } catch (e) { oops(e); } };
      if (!bad.length) { go(); break; }
      exportCheckDialog(bad.map(i => { const l = project.layers.find(x => x.id === i.layer); return l ? `${l.name}: ${i.text}` : i.text; }), loose.length === bad.length, what => {
        if (what === 'export') return go();
        if (what === 'show') { const l = bad.find(i => i.layer)?.layer; if (l) layerId = l; tab(false); refresh(); return; }
        change(() => { for (const i of loose) { const l = project.layers.find(x => x.id === i.layer)!; l.items.push(...makeBridges(project, l, Math.min(project.width, project.height) * 0.08)); glueLoose(project, l); l.items.push(...makeBridges(project, l)); } });
        go();
      });
      break;
    }
    case 'fitPrint': change(() => { const s = sheet(project), k = Math.min(1, (PRINT_MAX.w - 1) / Math.min(s.w, s.h), (PRINT_MAX.h - 1) / Math.max(s.w, s.h)); resize(project, s.w * k + project.gap, s.h * k + project.gap); }); break;
    case 'makeFit': change(() => { const s = fitSpacer(project); if (s) project.spacer = s; else project.depth = Math.ceil(buildDepth(project)); }); break;
    case 'noLights': change(() => { delete project.lights; }); say('Lights and parts removed.', { undo: true }); break;
    case 'tab2': tab(false); break;
    case 'tabL': tab(false, true); break;
    case 'tab3': tab(true); break;
    case 'addLayer': change(() => { const at = project.layers.findIndex(l => l.id === layerId) + 1, l = { id: uid(), name: `Sheet ${project.layers.length + 1}`, color: '#7f9c93', solid: false, items: [] }; project.layers.splice(at, 0, l); layerId = l.id; select(null); }); break;
    case 'delLayer': { const n = layer().name; change(() => { project.layers = project.layers.filter(l => l.id !== layerId); }); say(`Deleted the sheet ${n}.`, { undo: true }); break; }
    case 'undoToast': restore(undo, redo); break;
    case 'hideToast': say(''); break;
    case 'fwd': moveLayer(1); break;
    case 'back': moveLayer(-1); break;
    case 'import': { const by = ($('byColor') as HTMLInputElement).checked; pick('.svg', f => doImport(f, by)); break; }
    case 'designs': start(false); break;
    case 'palette': paletteDialog(project, (q, name) => { change(() => { project = q; }); say(`Now in ${name}.`, { undo: true }); }); break;
    case 'saver': saverDialog(project, q => { replace(q); say('Now using less cardstock.', { undo: true }); }); break;
    case 'layered': pick('.svg,.zip', (_, all) => fromLayers(all), true); break;
    case 'turn': change(() => resize(project, project.height, project.width)); break;
    case 'picture': case 'printPic': { const print = t.id === 'printPic'; pick('image/*,.svg', async f => { await fromPicture(f, f.name, print); }); break; }
    case 'text': { const s = textSpot(project, layerId); textDialog(project, null, s.color, i => { change(() => { s.layer.items.push(i); layerId = s.layer.id; select(i.id); }); say(`Added to “${s.layer.name}”.`); }); break; }
    case 'editText': textDialog(project, item(), '#ffffff', i => change(() => { const l = layer(); l.items = l.items.map(x => (x.id === i.id ? i : x)); })); break;
    case 'flip': change(() => { if (more.length) mirror(chosen()); else item()!.sx *= -1; }); break;
    case 'dup': duplicate(); break;
    case 'smaller': case 'bigger': {
      const many = more.length ? chosen() : [item()!], b = boxAround(many), s = sheet(project), k = t.id === 'bigger' ? 1.1 : 1 / 1.1;
      if (Math.max(b.w, b.h) * k < 2 || Math.max(b.w / s.w, b.h / s.h) * k > 3) { say(k > 1 ? 'That is as large as it gets.' : 'That is as small as it gets.'); break; }
      change(() => spin(many, structuredClone(many), middle(b), 0, k)); break;
    }
    case 'steps': startDepth(item()!); break;
    case 'midX': change(() => { if (more.length) shift(sheet(project).w / 2 - middle(boxAround(chosen())).x, 0); else item()!.x = sheet(project).w / 2; }); break;
    case 'midY': change(() => { if (more.length) shift(0, sheet(project).h / 2 - middle(boxAround(chosen())).y); else item()!.y = sheet(project).h / 2; }); break;
    case 'zoomIn': zoom(1.5); break;
    case 'zoomOut': zoom(1 / 1.5); break;
    case 'zoomFit': view = { k: 1, x: 0, y: 0 }; draw(); break;
    case 'delItem': removeItems(chosen().map(i => i.id)); break;
    case 'joinItems': change(() => { const l = layer(), many = chosen(), one = join(many), at = l.items.indexOf(many.at(-1)!); l.items[at] = one; l.items = l.items.filter(i => i === one || !many.includes(i)); select(one.id); }); say('Joined into one shape.', { undo: true }); break;
    case 'connect': void connect(); break;
    case 'make': void design(false); break;
    case 'tweak': void design(true); break;
    case 'stop': busy?.abort(); break;
  }
});
document.addEventListener('change', e => {
  if ((e.target as Element).closest('dialog')) return;
  const t = e.target as HTMLInputElement, i = item(), p = project, mm = +t.value * unit();
  if (t.dataset.color) { change(() => { p.layers.find(l => l.id === t.dataset.color)!.color = t.value; }); return; }
  const num = (lo: number, hi: number, f: (v: number) => void) => { if (Number.isFinite(mm) && mm >= lo && mm <= hi) change(() => f(mm)); else { say(`Use a size from ${show(lo)} to ${show(hi)} ${project.unit}.`, { keep: true }); refresh(); } };
  switch (t.id) {
    case 'name': change(() => { p.name = t.value || 'My shadow box'; }); break;
    case 'several': several = t.checked; if (!several && more.length) select(itemId); refresh(); break;
    case 'gKind': if (t.value) change(() => { for (const x of chosen()) x.kind = t.value as Kind; }); break;
    case 'gLayer': { const many = chosen(), to = p.layers.find(x => x.id === t.value)!; change(() => { const l = layer(); l.items = l.items.filter(x => !many.includes(x)); layerId = to.id; addAll(many); }); break; }
    case 'solo': solo = t.checked; draw(); break;
    case 'lit': draw(); break;
    case 'layerName': change(() => { layer().name = t.value || 'Sheet'; }); break;
    case 'layerColor': change(() => { layer().color = t.value; }); break;
    case 'free': change(() => { if (t.checked) { layer().free = true; layer().solid = false; } else delete layer().free; }); break;
    case 'photo': change(() => { if (t.checked) layer().photo = true; else delete layer().photo; }); break;
    case 'mode': change(() => { if (t.value === 'print') p.print = true; else delete p.print; }); break;
    case 'solid': change(() => { layer().solid = t.checked; if (t.checked) delete layer().free; }); break;
    case 'addPart': if (t.value) { const k = t.value as PartKind; change(() => { const x = makePart(project, k); project.lights!.parts.push(x); partId = x.id; }); } break;
    case 'lightSpace': num(0, 200, v => { project.lights!.space = v; }); break;
    case 'lightExit': change(() => { project.lights!.exit = t.value as 'none'; }); break;
    case 'diffuser': change(() => { project.lights!.diffuser = t.checked; }); break;
    case 'partColor': change(() => { part()!.color = t.value; }); break;
    case 'partW': num(1, 500, v => { part()!.w = v; }); break;
    case 'partH': num(1, 500, v => { part()!.h = v; }); break;
    case 'partD': num(0.5, 200, v => { part()!.d = v; }); break;
    case 'partX': num(0, sheet(p).w, v => { part()!.x = v; }); break;
    case 'partY': num(0, sheet(p).h, v => { part()!.y = v; }); break;
    case 'partPlace': change(() => { part()!.place = t.value as 'inside'; }); break;
    case 'autoUpdate': setUpdate({ ...update, off: !t.checked }); if (t.checked) void checkUpdate(); break;
    case 'aiThink': ai.think = t.checked; store.set('shadowstack.ai', JSON.stringify(ai)); break;
    case 'aiPreset': ($('aiUrl') as HTMLInputElement).value = t.value || 'http://'; $('aiUrl').focus(); break;
    case 'aiModel': ai.model = t.value; store.set('shadowstack.ai', JSON.stringify(ai)); aiNote = ''; break;
    case 'unit': change(() => { p.unit = t.value as 'in' | 'mm'; }); break;
    case 'pW': num(40, 1500, v => resize(p, v, p.height)); break;
    case 'pH': num(40, 1500, v => resize(p, p.width, v)); break;
    case 'pD': num(1, 300, v => { p.depth = v; }); break;
    case 'pB': num(0, 200, v => { p.border = v; }); break;
    case 'pS': num(0, 50, v => { p.spacer = v; }); break;
    case 'pG': num(0, 20, v => { p.gap = v; }); break;
    case 'pT': num(0.05, 5, v => { p.paper = v; }); break;
    case 'frameSize': { const f = FRAMES[+t.value]; if (t.value && f) change(() => { const wide = project.width > project.height; resize(project, f[wide ? 1 : 0] * 25.4, f[wide ? 0 : 1] * 25.4); }); break; }
    case 'machine': change(() => { p.machine = t.value; }); break;
    case 'ownFrame': change(() => { if (t.checked) p.frame = p.layers.at(-1)?.color ?? '#2b211b'; else delete p.frame; }); break;
    case 'frameColor': change(() => { p.frame = t.value; }); break;
    case 'spacers': change(() => { if (t.value) p.spacers = t.value as 'fold'; else delete p.spacers; }); break;
    case 'pack': change(() => { if (t.checked) p.pack = true; else delete p.pack; }); break;
    case 'pM': num(0.2, 20, v => { p.minWidth = v; }); break;
  }
  if (!i) return;
  const b = bounds(i.rings);
  switch (t.id) {
    case 'iName': change(() => { i.name = t.value || 'Shape'; }); break;
    case 'iColor': change(() => { i.color = t.value; }); break;
    case 'iKind': change(() => { i.kind = t.value as Kind; }); break;
    case 'iW': num(0.5, 2000, v => { i.sx = (Math.sign(i.sx) * v) / b.w; }); break;
    case 'iH': num(0.5, 2000, v => { i.sy = (Math.sign(i.sy) * v) / b.h; }); break;
    case 'iRot': change(() => { i.rot = +t.value || 0; }); break;
    case 'iLayer': change(() => { const l = layer(), to = p.layers.find(x => x.id === t.value)!; l.items = l.items.filter(x => x !== i); to.items.push(i); layerId = to.id; }); break;
  }
});
document.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'spread') draw(); if (t.id === 'prompt') aiPrompt = t.value; });
// toggle does not bubble, so listen on the way down.
document.addEventListener('toggle', e => { const t = e.target as HTMLDetailsElement; if (t.id === 'fine') fineOpen = t.open; if (t.id === 'aiBox' && t.open !== aiOpen) { aiOpen = t.open; store.set('shadowstack.aiOpen', aiOpen ? '1' : '0'); } }, true);
document.addEventListener('keydown', e => {
  const t = e.target as Element;
  const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (document.querySelector('dialog') || t.matches('input:not([type=checkbox]):not([type=range]):not([type=color]),textarea') || (!c && t.matches('select,input'))) return;
  if (c && k === 'z') { e.preventDefault(); if (e.shiftKey) restore(redo, undo); else restore(undo, redo); }
  else if (c && k === 'y') { e.preventDefault(); restore(redo, undo); }
  else if (c && !in3d && !lightView && k === 'a') { e.preventDefault(); const ids = layer().items.map(i => i.id); if (ids.length) { select(ids.at(-1)!, ids); refresh(); } }
  else if (c && itemId && (k === 'c' || k === 'x') && !String(getSelection())) { e.preventDefault(); copy(); if (k === 'x') removeItems(chosen().map(i => i.id)); }
  else if (c && k === 'v' && !in3d && !lightView && clipboard.length) { e.preventDefault(); paste(); }
  else if (k === 'escape' && itemId) { select(null); refresh(); }
  else if (c && k === 'd') { e.preventDefault(); duplicate(); }
  else if (!c && !in3d && '+=-0'.includes(k)) { e.preventDefault(); if (k === '0') { view = { k: 1, x: 0, y: 0 }; draw(); } else zoom(k === '-' ? 1 / 1.5 : 1.5); }
  else if (itemId && (k === 'delete' || k === 'backspace')) { e.preventDefault(); removeItems(chosen().map(i => i.id)); }
  else if (itemId && k.startsWith('arrow')) {
    e.preventDefault();
    const s = e.shiftKey ? 5 : 1;
    change(() => shift(k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0));
  }
});
/** On a small screen only one side panel shows below the picture. */
function pane(to: string) {
  document.body.dataset.pane = to;
  document.querySelectorAll<HTMLElement>('[data-pane]').forEach(b => { if (b === document.body) return; b.classList.toggle('on', b.dataset.pane === to); b.ariaSelected = String(b.dataset.pane === to); });
}
function tab(three: boolean, lights = false) {
  if (lights) pane('right');
  const was = lightView;
  in3d = three; lightView = lights;
  $('tab2').ariaSelected = String(!three && !lights); $('tabL').ariaSelected = String(lights); $('tabL').classList.toggle('on', lights); $('tab3').ariaSelected = String(three);
  $('tab2').classList.toggle('on', !three && !lights); $('tab3').classList.toggle('on', three);
  $('canvas').hidden = $('soloWrap').hidden = $('zoom').hidden = three;
  $('three').hidden = $('view3').hidden = !three; if (lights) $('soloWrap').hidden = true;
  if (was !== lights) keepFocus(renderRight);
  try { draw(); } catch { say('The 3D preview needs WebGL, which this browser has turned off.', { keep: true }); }
}
function start(first: boolean) {
  startDialog(first, (what, id) => {
    if (what === 'depth') return startDepth(null);
    if (what === 'framed') return startDepth(null, true);
    if (what === 'ai') { pane('left'); $('prompt').scrollIntoView({ block: 'center' }); return $('prompt').focus(); }
    if (what !== 'blank' && what !== 'design') return $(what).click();
    const m = TEMPLATES.find(t => t.id === id)!;
    replace(m.make()); say(`Opened ${m.name}.`, { undo: true });
  }, downloaded);
}
tab(false); pane('left');
refresh();
if (downloaded) { setUpdate(update); void checkUpdate(); }
if (firstVisit) start(true);
