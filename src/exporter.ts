import { strToU8, zipSync } from 'fflate';
import { pathData, type Rings } from './geometry';
import { esc, guideHtml, plan, slug } from './guide';
import { glueRings, layerRings, sheet, type Project } from './model';

export { esc };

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
  const { w, h } = sheet(p), out: Record<string, string> = {};
  plan(p).forEach((x, i) => {
    const l = p.layers[i];
    out[x.file] = svgFile(w, h, [{ rings: layerRings(p, l), color: l.color, id: slug(l.name) }]);
    // Pieces of one color can overlap (a pupil on an eye, say), so each stays a separate path.
    for (const g of x.glue) out[g.file] = svgFile(w, h, g.items.map(it => ({ rings: glueRings(p, it), color: g.color, id: slug(it.name) })));
  });
  out['instructions.html'] = guideHtml(p);
  out['project.shadowstack.json'] = JSON.stringify(p);
  return out;
}
export const exportZip = (p: Project) => zipSync(Object.fromEntries(Object.entries(exportFiles(p)).map(([k, v]) => [k, strToU8(v)])));
export const zipName = (p: Project) => `${slug(p.name)}.zip`;
