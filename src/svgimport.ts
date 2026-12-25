import { bounds, clean, flatten, mapPts, union, type Rings } from './geometry';
import { makeItem, sheet, type Item, type Project } from './model';

const SKIP = new Set(['defs', 'clippath', 'mask', 'symbol', 'pattern', 'marker', 'metadata', 'style', 'title', 'desc', 'script', 'foreignobject', 'lineargradient', 'radialgradient', 'filter']);
export interface ImportResult { items: Item[]; warnings: string[] }

function shapePath(e: Element): string {
  const v = (a: string) => parseFloat(e.getAttribute(a) ?? '0') || 0;
  switch (e.tagName.toLowerCase()) {
    case 'path': return e.getAttribute('d') ?? '';
    case 'rect': {
      const x = v('x'), y = v('y'), w = v('width'), h = v('height');
      const rx = Math.min(v('rx') || v('ry'), w / 2), ry = Math.min(v('ry') || v('rx'), h / 2);
      if (!w || !h) return '';
      return rx && ry
        ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
        : `M${x} ${y}h${w}v${h}h${-w}Z`;
    }
    case 'circle': case 'ellipse': {
      const rx = v('r') || v('rx'), ry = v('r') || v('ry'), cx = v('cx'), cy = v('cy');
      return rx && ry ? `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z` : '';
    }
    case 'polygon': case 'polyline': {
      const q = (e.getAttribute('points') ?? '').trim();
      return q ? `M${q}Z` : '';
    }
  }
  return '';
}

/** Styles are resolved inside a sandboxed frame that can neither run scripts nor load anything. */
async function mount(text: string): Promise<{ svg: SVGSVGElement; win: Window; done: () => void }> {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.querySelector('parsererror') || doc.documentElement.tagName.toLowerCase() !== 'svg') throw new Error('This file is not a readable SVG.');
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-same-origin');
  f.style.cssText = 'position:fixed;left:-9999px;width:800px;height:800px;border:0';
  f.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><body></body>`;
  await new Promise<void>(ok => { f.onload = () => ok(); document.body.append(f); });
  for (const e of [...doc.querySelectorAll('*')]) {
    if (/^(script|foreignobject|iframe)$/i.test(e.localName)) { e.remove(); continue; }
    for (const a of [...e.attributes]) if (/^on/i.test(a.name)) e.removeAttribute(a.name);
  }
  // Replace every <use> with a copy of its target, so colors are inherited the way a browser would draw them.
  for (let n = 0; n < 2000; n++) {
    const u = doc.querySelector('use');
    if (!u) break;
    const id = (u.getAttribute('href') ?? u.getAttribute('xlink:href') ?? '').replace(/^#/, ''), target = id ? doc.getElementById(id) : null;
    if (!target || target.contains(u)) { u.remove(); continue; }
    const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
    for (const a of [...u.attributes]) if (!/^(x|y|width|height|href|xlink:href|transform|id|xmlns.*)$/.test(a.name)) g.setAttribute(a.name, a.value);
    g.setAttribute('transform', `${u.getAttribute('transform') ?? ''} translate(${parseFloat(u.getAttribute('x') ?? '0') || 0} ${parseFloat(u.getAttribute('y') ?? '0') || 0})`.trim());
    const copy = target.cloneNode(true) as Element;
    if (copy.localName === 'symbol') g.append(...copy.childNodes); else { copy.removeAttribute('id'); g.append(copy); }
    u.replaceWith(g);
  }
  const svg = f.contentDocument!.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
  f.contentDocument!.body.append(svg);
  return { svg, win: f.contentWindow!, done: () => f.remove() };
}

export async function importSvg(text: string, name: string, p: Project, byColor: boolean): Promise<ImportResult> {
  const { svg, win, done } = await mount(text);
  try {
    const groups = new Map<string, Rings>();
    let strokes = 0, texts = 0, images = 0;
    const vb = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
    const tol = (vb.length === 4 && vb[2] > 0 ? Math.max(vb[2], vb[3]) : 800) / 6000;
    const walk = (e: Element, t: string[], depth: number) => {
      const tag = e.tagName.toLowerCase();
      if (SKIP.has(tag) || depth > 40) return;
      const css = win.getComputedStyle(e);
      if (css.display === 'none') return;
      const own = e.getAttribute('transform'), chain = own ? [...t, own] : t;
      if (tag === 'text') { texts++; return; }
      if (tag === 'image') { images++; return; }
      const d = shapePath(e);
      if (d) {
        if (css.visibility === 'hidden') return;
        if (css.fill === 'none') { if (css.stroke !== 'none') strokes++; return; }
        const r = clean(flatten(d, chain, tol), css.fillRule === 'evenodd' ? 'evenodd' : 'nonzero');
        if (r.length) { const k = byColor ? css.fill : 'all'; groups.set(k, [...(groups.get(k) ?? []), ...r]); }
        return;
      }
      for (const c of e.children) walk(c, chain, depth + 1);
    };
    for (const c of svg.children) walk(c, [], 0);
    const warnings: string[] = [];
    if (strokes) warnings.push(`${strokes} outline-only ${strokes === 1 ? 'line was' : 'lines were'} skipped. Convert strokes to paths first to keep them.`);
    if (texts) warnings.push('Text was skipped. Convert it to paths first to keep it.');
    if (images) warnings.push('Embedded photos were skipped.');
    const all = [...groups.values()].flat();
    if (!all.length) throw new Error(`No filled shapes found in this SVG. ${warnings.join(' ')}`);
    const b = bounds(all), s = sheet(p), k = Math.min((s.w * 0.6) / b.w, (s.h * 0.6) / b.h);
    const ox = s.w / 2 - (b.x + b.w / 2) * k, oy = s.h / 2 - (b.y + b.h / 2) * k;
    const items = [...groups].map(([fill, r], i) => {
      const m = fill.match(/\d+(\.\d+)?/g);
      const hex = byColor && m && m.length >= 3 ? '#' + m.slice(0, 3).map(v => Math.round(+v).toString(16).padStart(2, '0')).join('') : '#ffffff';
      return makeItem(groups.size > 1 ? `${name} ${i + 1}` : name, 'paper', mapPts(union(r), ([x, y]) => [x * k + ox, y * k + oy]), hex);
    });
    return { items, warnings };
  } finally { done(); }
}
