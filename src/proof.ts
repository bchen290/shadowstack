import { esc } from './guide';
import { stackSvg } from './exporter';
import { sheet, type Project } from './model';

/** The pages needed to print w × h at full size, each with the part of the design it shows (mm). */
export function proofPages(w: number, h: number, inches: boolean) {
  const [W, H] = inches ? [203.2, 250] : [196, 265], upright = Math.ceil(w / W) * Math.ceil(h / H), turned = Math.ceil(w / H) * Math.ceil(h / W);
  const wide = turned < upright, [pw, ph] = wide ? [H, W] : [W, H], cols = Math.ceil(w / pw), rows = Math.ceil(h / ph), out: { x: number; y: number; w: number; h: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: c * pw, y: r * ph, w: Math.min(pw, w - c * pw), h: Math.min(ph, h - r * ph) });
  return { pages: out, wide, cols, rows };
}
/** The finished front at actual size, to judge on plain paper before cutting any cardstock. */
export function proofHtml(p: Project): string {
  const { w, h } = sheet(p), inches = p.unit === 'in', { pages, wide, cols, rows } = proofPages(w, h, inches), sq = inches ? 25.4 : 20;
  const art = stackSvg(p), body = art.slice(art.indexOf('>') + 1, -'</svg>'.length);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>${esc(p.name)}: actual size</title><style>
@page{size:${inches ? 'letter' : 'A4'} ${wide ? 'landscape' : 'portrait'};margin:6mm}
*{box-sizing:border-box}body{margin:0;font:13px/1.45 system-ui,"Segoe UI",sans-serif;color:#1d2b2a}
.how{padding:16px 20px;background:#e6ebe8;margin-bottom:16px}.how p{margin:4px 0;max-width:70ch}button{font:inherit;padding:8px 18px;border:0;border-radius:7px;background:#1f5c50;color:#fff;font-weight:600;cursor:pointer}
section{break-after:page;break-inside:avoid;margin:0 0 16px}section:last-child{break-after:auto}section>svg{display:block;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.foot{display:flex;gap:4mm;align-items:center;height:8mm;font-size:11px}.foot i{display:block;height:3mm;width:${sq}mm;border:.3mm solid #1d2b2a;border-top:0;flex:none}
@media print{.how{display:none}section{margin:0}}</style>
<div class="how"><h1>${esc(p.name)} at actual size</h1><p>Print this on plain paper before you cut any cardstock. Stand back to where you would normally look at the box: can you read the face, the words and the small shapes?</p><p>Set the scale to <b>100%</b> or “Actual size” in the print window, and turn on background colors if they are missing.${pages.length > 1 ? ` It takes ${pages.length} pages, ${cols} across and ${rows} down. Tape them together edge to edge.` : ''}</p><p><button onclick="print()">Print</button></p></div>
${pages.map((q, i) => `<section><svg width="${q.w}mm" height="${q.h}mm" viewBox="${q.x} ${q.y} ${q.w} ${q.h}">${i ? body.replace(/<defs>.*?<\/defs>/s, '') : body}</svg><div class="foot"><i></i><span>This bracket is exactly ${inches ? '1 in' : '20 mm'} wide.${pages.length > 1 ? ` Page ${i + 1} of ${pages.length}: row ${Math.floor(i / cols) + 1}, column ${(i % cols) + 1}.` : ''}</span></div></section>`).join('')}</html>`;
}
