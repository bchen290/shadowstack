import { decode, get, modal, modeTabs } from './dialogs';
import { stackSvg } from './exporter';
import { sheet, type Project } from './model';
import { patches, printedProject, snap } from './regions';

const TINT = [[0, 0, 0], [255, 176, 32], [235, 64, 110], [120, 80, 230], [20, 150, 220]];
const css = (n: number) => `rgb(${TINT[n].join()})`;

/** Mark what should stand in front; the picture itself is printed on every sheet. */
export async function printDialog(file: Blob, name: string, frame: Project, use: (p: Project) => void, other: () => void) {
  const img = await decode(file, name), title = name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60) || 'Picture', s = sheet(frame);
  const W = Math.round(s.w >= s.h ? 640 : (640 * s.w) / s.h), H = Math.round((W * s.h) / s.w), over = Math.max(s.w / img.naturalWidth, s.h / img.naturalHeight);
  const pic = { w: img.naturalWidth * over, h: img.naturalHeight * over, x: 0, y: 0 };
  pic.x = (s.w - pic.w) / 2; pic.y = (s.h - pic.h) / 2;
  const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const small = canvas(W, H), sc = small.getContext('2d', { willReadFrequently: true })!, k = W / s.w;
  sc.fillStyle = '#fff'; sc.fillRect(0, 0, W, H); sc.imageSmoothingQuality = 'high'; sc.drawImage(img, pic.x * k, pic.y * k, pic.w * k, pic.h * k);
  // Keep enough of the picture to print well without making the saved project huge.
  const shrink = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight)), big = canvas(Math.round(img.naturalWidth * shrink), Math.round(img.naturalHeight * shrink)), bc = big.getContext('2d')!;
  bc.fillStyle = '#fff'; bc.fillRect(0, 0, big.width, big.height); bc.imageSmoothingQuality = 'high'; bc.drawImage(img, 0, 0, big.width, big.height);
  const picture = { src: big.toDataURL('image/jpeg', 0.88), ...pic }, sharp = Math.round((big.width / pic.w) * 25.4);

  const d = modal(`<h2>Picture to sheets</h2>${modeTabs('print')}
    <div class="split"><div><p class="note"><b>Draw around what should stand in front.</b> The picture is printed on every layer, so it keeps all its detail.</p><div id="paint" style="max-width:calc(64vh * ${(W / H).toFixed(3)} + 36px)"><canvas id="cv" width="${W}" height="${H}"></canvas></div></div><div>
    <h3>How close is it?</h3><div class="levels" role="radiogroup" aria-label="How close">${['Back', 'A little in front', 'In front', 'Closer', 'Closest'].map((t, i) => `<label><input type="radio" name="lv" value="${i}" ${i === 1 ? 'checked' : ''}><i style="background:${i ? css(i) : 'transparent'}"></i>${t}</label>`).join('')}</div>
    <h3>Tool</h3><div class="group" style="margin-bottom:8px"><button data-tool="around" class="on">Draw around</button><button data-tool="brush">Brush</button></div>
    <label class="field" id="sizeWrap" hidden>Brush size<input type="range" id="size" min="3" max="60" value="18"></label>
    <label><input type="checkbox" id="snap" checked> Follow the edges in the picture</label>
    <div class="row" style="margin-top:8px"><button id="back1" disabled>Undo</button><button id="wipe" disabled>Clear</button></div>
    <label><input type="checkbox" id="mat" checked> Add a paper frame in front</label> <input type="color" id="matColor" value="#24424f" aria-label="Frame color">
    <div id="pv" class="pv" style="margin-top:10px"></div><p class="note" id="pn" role="status"></p></div></div>
    <div class="row end"><button id="no">Cancel</button><button id="yes" class="primary" disabled>Use this design</button></div>`);
  d.classList.add('printing');
  const cv = get<HTMLCanvasElement>(d, 'cv'), c = cv.getContext('2d')!, raster = { data: sc.getImageData(0, 0, W, H).data, width: W, height: H };
  let levels: Uint8Array = new Uint8Array(W * H), past: Uint8Array[] = [], parts: ReturnType<typeof patches> | null = null, tool = 'around', stroke: [number, number][] = [], made: Project | null = null, timer = 0;
  const veil = canvas(W, H), vc = veil.getContext('2d')!;
  const tint = () => {
    const px = vc.createImageData(W, H);
    for (let i = 0; i < levels.length; i++) {
      const n = levels[i], line = i % W && i >= W && (levels[i - 1] !== n || levels[i - W] !== n);
      px.data.set(line ? [255, 255, 255, 255] : [...TINT[n], n ? 105 : 45], i * 4);
    }
    vc.putImageData(px, 0, 0);
  };
  const level = () => +(d.querySelector<HTMLInputElement>('[name=lv]:checked')!.value);
  const radius = () => +get(d, 'size').value;
  const trace = (x: CanvasRenderingContext2D) => { x.beginPath(); stroke.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (stroke.length === 1) x.lineTo(stroke[0][0] + 0.1, stroke[0][1]); };
  const show = () => {
    c.drawImage(small, 0, 0); c.drawImage(veil, 0, 0);
    if (!stroke.length) return;
    trace(c); c.lineCap = c.lineJoin = 'round';
    if (tool === 'brush') { c.globalAlpha = 0.55; c.strokeStyle = level() ? css(level()) : '#fff'; c.lineWidth = 2 * radius(); c.stroke(); c.globalAlpha = 1; }
    else { c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = 2; c.strokeStyle = '#1d2b2a'; c.stroke(); }
  };
  const build = () => {
    clearTimeout(timer);
    get<HTMLButtonElement>(d, 'back1').disabled = !past.length;
    const any = levels.some(Boolean);
    get<HTMLButtonElement>(d, 'wipe').disabled = !any; get<HTMLButtonElement>(d, 'yes').disabled = true;
    timer = window.setTimeout(() => {
      made = printedProject(frame, levels, W, H, picture, title, { frame: get(d, 'mat').checked ? get(d, 'matColor').value : null, margin: 0.4 });
      get(d, 'pv').innerHTML = stackSvg(made);
      get<HTMLButtonElement>(d, 'yes').disabled = !any;
      get(d, 'pn').textContent = [any ? `${made.layers.length} layers.` : 'Nothing is marked yet.', sharp < 140 ? `This picture is small for the frame (about ${sharp} dots per inch), so it may print soft.` : ''].filter(Boolean).join(' ');
    }, 60);
  };
  const apply = () => {
    const m = canvas(W, H).getContext('2d')!;
    trace(m); m.lineCap = m.lineJoin = 'round'; m.lineWidth = 2 * radius();
    if (tool === 'brush') m.stroke(); else m.fill();
    stroke = [];
    const a = m.getImageData(0, 0, W, H).data, marked = new Uint8Array(W * H);
    let n = 0;
    for (let i = 0; i < marked.length; i++) if (a[i * 4 + 3] > 127) { marked[i] = 1; n++; }
    if (n > 20) {
      const hit = snap(marked, get(d, 'snap').checked ? (parts ??= patches(raster)) : null, tool === 'around'), to = level();
      past.push(levels); if (past.length > 40) past.shift();
      levels = levels.map((v, i) => (hit[i] ? to : v));
    }
    tint(); show(); build();
  };
  const at = (e: PointerEvent): [number, number] => { const b = cv.getBoundingClientRect(); return [Math.max(0, Math.min(W, ((e.clientX - b.left) / b.width) * W)), Math.max(0, Math.min(H, ((e.clientY - b.top) / b.height) * H))]; };
  // Listen a little beyond the picture, so an outline can start and end right at its edge.
  const pad = get(d, 'paint');
  pad.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); pad.setPointerCapture(e.pointerId); stroke = [at(e)]; show(); });
  pad.addEventListener('pointermove', e => { if (stroke.length) { stroke.push(at(e)); show(); } });
  pad.addEventListener('pointerup', () => { if (stroke.length) apply(); });
  pad.addEventListener('pointercancel', () => { stroke = []; show(); });
  d.addEventListener('change', e => { if (/^mat/.test((e.target as Element).id)) build(); });
  d.addEventListener('click', e => {
    const t = (e.target as Element).closest('button');
    if (!t) return;
    if (t.dataset.tool) { tool = t.dataset.tool; d.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === t)); get(d, 'sizeWrap').hidden = tool !== 'brush'; }
    else if (t.dataset.mode === 'paper') { d.close(); other(); }
    else if (t.id === 'back1') { levels = past.pop()!; tint(); show(); build(); }
    else if (t.id === 'wipe') { past.push(levels); levels = new Uint8Array(W * H); tint(); show(); build(); }
    else if (t.id === 'no') d.close();
    else if (t.id === 'yes' && made) { d.close(); use(made); }
  });
  tint(); show(); build();
}
