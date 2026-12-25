import { strToU8, zipSync } from 'fflate';
import { pathData, type Rings } from './geometry';
import { checkLayer, checkProject } from './checks';
import { glueRings, layerRings, sheet, stackDepth, type Project } from './model';

export const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sheet';
const inch = (mm: number) => +(mm / 25.4).toFixed(4);

/** Real-world size in inches; coordinates in millimetres. One path per sheet, so nothing shifts when it is uploaded. */
export const svgFile = (w: number, h: number, shapes: { rings: Rings; color: string; id: string }[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${inch(w)}in" height="${inch(h)}in" viewBox="0 0 ${+w.toFixed(3)} ${+h.toFixed(3)}">\n` +
  shapes.map(s => `<path id="${esc(s.id)}" fill="${s.color}" fill-rule="evenodd" d="${pathData(s.rings)}"/>`).join('\n') + '\n</svg>\n';

/** The whole stack from the front, as inline SVG. */
export function stackSvg(p: Project): string {
  const { w, h } = sheet(p);
  return `<svg viewBox="-3 -3 ${w + 6} ${h + 7}"><defs><filter id="ss" x="-5%" y="-5%" width="110%" height="112%"><feDropShadow dx="0" dy="1.1" stdDeviation="1.1" flood-opacity=".45"/></filter></defs>${p.layers.map(l => `<g filter="url(#ss)"><path fill="${l.color}" fill-rule="evenodd" d="${pathData(layerRings(p, l))}"/>${l.items.filter(i => i.kind === 'glue').map(i => `<path fill="${i.color}" fill-rule="evenodd" d="${pathData(glueRings(p, i))}"/>`).join('')}</g>`).join('')}</svg>`;
}

export function exportFiles(p: Project): Record<string, string> {
  const { w, h } = sheet(p), out: Record<string, string> = {}, steps: string[] = [];
  const f = (mm: number) => `${(mm / 25.4).toFixed(2)} in (${mm.toFixed(1)} mm)`;
  let under = '';
  p.layers.forEach((l, i) => {
    const no = String(i + 1).padStart(2, '0'), rings = layerRings(p, l), file = `${no}-${slug(l.name)}.svg`;
    out[file] = svgFile(w, h, [{ rings, color: l.color, id: slug(l.name) }]);
    const colors = new Map<string, { rings: Rings; names: string[] }>();
    let glue = '';
    for (const it of l.items) if (it.kind === 'glue') {
      const r = glueRings(p, it);
      if (!r.length) continue;
      const g = colors.get(it.color) ?? { rings: [], names: [] };
      // Pieces of one color can overlap (a pupil on an eye, say), so each stays a separate path.
      g.rings.push(...r); g.names.push(it.name); colors.set(it.color, g);
      glue += `<path fill="${it.color}" fill-rule="evenodd" d="${pathData(r)}"/>`;
    }
    const glueFiles: string[] = [];
    let n = 0;
    for (const [c, g] of colors) {
      const gf = `${no}-glue-on-${++n}-${slug(g.names[0])}.svg`;
      const own = l.items.filter(it => it.kind === 'glue' && it.color === c).map(it => ({ rings: glueRings(p, it), color: c, id: slug(it.name) })).filter(x => x.rings.length);
      out[gf] = svgFile(w, h, own);
      glueFiles.push(`<li><i style="background:${c}"></i>${esc(g.names.join(', '))} <code>${gf}</code></li>`);
    }
    const art = `<g filter="url(#s)"><path fill="${l.color}" fill-rule="evenodd" d="${pathData(rings)}"/>${glue}</g>`;
    steps.push(`<section><svg viewBox="0 0 ${w} ${h}">${under}${art}</svg><div><h2>${i + 1}. ${esc(l.name)}</h2><p><i style="background:${l.color}"></i>${l.color} <code>${file}</code></p>${glueFiles.length ? `<p>Glue on, in this order:</p><ul>${glueFiles.join('')}</ul>` : ''}${i ? `<p>Put ${f(p.spacer)} spacers behind the border before adding it.</p>` : '<p>This sheet goes in first, at the back.</p>'}</div></section>`);
    under += art;
  });
  const problems = [...checkProject(p), ...p.layers.flatMap(l => checkLayer(p, l).map(x => ({ ...x, text: `${l.name}: ${x.text}` })))];
  out['assembly-guide.html'] = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(p.name)}</title><style>body{font:16px/1.5 system-ui,sans-serif;max-width:780px;margin:32px auto;padding:0 16px;color:#222}section{display:flex;gap:24px;margin:24px 0;break-inside:avoid}svg{width:260px;flex:none;background:#eee}h2{margin:0;font-size:19px}i{display:inline-block;width:16px;height:16px;border-radius:4px;border:1px solid #0003;margin-right:8px;vertical-align:-3px}code{font-size:13px;color:#666}ul{padding-left:0;list-style:none}</style><svg width="0" height="0" style="position:absolute"><filter id="s"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-opacity=".4"/></filter></svg><h1>${esc(p.name)}</h1><p>Every sheet is <b>${f(w)} × ${f(h)}</b>. Check this size after uploading each file, before you cut. The finished stack is ${f(stackDepth(p))} deep.</p>${problems.length ? `<p><b>Open warnings when this was exported:</b></p><ul>${problems.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>` : ''}${steps.join('')}</html>`;
  out['project.shadowstack.json'] = JSON.stringify(p);
  return out;
}
export const exportZip = (p: Project) => zipSync(Object.fromEntries(Object.entries(exportFiles(p)).map(([k, v]) => [k, strToU8(v)])));
export const zipName = (p: Project) => `${slug(p.name)}.zip`;
