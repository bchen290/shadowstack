import { strToU8, zipSync } from 'fflate';
import { pathData, rect, type Rings } from './geometry';
import { checkSquare, cutFiles, esc, fillOf, guideHtml, pictureDef, slug } from './guide';
import { glueRings, layerRings, sheet, uid, type Project } from './model';

export { esc };

const inch = (mm: number) => +(mm / 25.4).toFixed(4);

/** Real-world size in inches; coordinates in millimetres. One path per sheet, so nothing shifts when it is uploaded. */
export const svgFile = (w: number, h: number, shapes: { rings: Rings; color: string; id: string }[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${inch(w)}in" height="${inch(h)}in" viewBox="0 0 ${+w.toFixed(3)} ${+h.toFixed(3)}">\n` +
  shapes.map(s => `<path id="${esc(s.id)}" fill="${s.color}" fill-rule="evenodd" d="${pathData(s.rings)}"/>`).join('\n') + '\n</svg>\n';

/** The whole stack from the front, as inline SVG. */
export function stackSvg(p: Project): string {
  const { w, h } = sheet(p), id = `pic-${uid()}`;
  return `<svg viewBox="-3 -3 ${w + 6} ${h + 7}"><defs><filter id="ss" x="-5%" y="-5%" width="110%" height="112%"><feDropShadow dx="0" dy="1.1" stdDeviation="1.1" flood-opacity=".45"/></filter>${pictureDef(p, id)}</defs>${p.layers.map(l => `<g filter="url(#ss)"><path fill="${fillOf(p, l, id)}" fill-rule="evenodd" d="${pathData(layerRings(p, l))}"/>${l.items.filter(i => i.kind === 'glue').map(i => `<path fill="${i.color}" fill-rule="evenodd" d="${pathData(glueRings(p, i))}"/>`).join('')}</g>`).join('')}</svg>`;
}

export function exportFiles(p: Project): Record<string, string> {
  const out: Record<string, string> = {}, sq = checkSquare(p);
  for (const f of cutFiles(p)) if (!f.print) out[f.file] = svgFile(f.w, f.h, f.shapes.map(s => ({ ...s, color: f.color })));
  out['size-check.svg'] = svgFile(sq, sq, [{ rings: rect(0, 0, sq, sq), color: '#24424f', id: 'size-check' }]);
  out['instructions.html'] = guideHtml(p);
  out['project.shadowstack.json'] = JSON.stringify(p);
  return out;
}
/** prints: picture files for the printed sheets, already compressed. */
export const exportZip = (p: Project, prints: Record<string, Uint8Array> = {}) => zipSync({ ...Object.fromEntries(Object.entries(exportFiles(p)).map(([k, v]) => [k, strToU8(v)])), ...Object.fromEntries(Object.entries(prints).map(([k, v]) => [k, [v, { level: 0 as const }]])) } as Parameters<typeof zipSync>[0]);
export const zipName = (p: Project) => `${slug(p.name)}.zip`;
