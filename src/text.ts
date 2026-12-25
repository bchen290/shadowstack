import { bounds, clean, mapPts, pieces, rect, subtract, type Rings } from './geometry';
import { contours, simplify } from './trace';

export interface TextSpec { value: string; font: string; bold: boolean; stencil: boolean; /** Font size in millimetres. */ size: number; /** Extra room between letters, in parts of the font size. */ space?: number }
export const FONTS = ['Arial', 'Arial Black', 'Verdana', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Impact', 'Comic Sans MS', 'Courier New', 'Brush Script MT'];

/**
 * A slot is as wide as the bar, or takes the whole opening when only slits would be left beside it.
 * Cut a slot through every closed-in area, so the middle of an O or an A stays attached to the paper around it. */
export function stencil(r: Rings, bar: number): Rings {
  const slots = pieces(r).flatMap(p => {
    const b = bounds([p.outer]);
    return p.holes.flatMap(h => { const q = bounds([h]), w = q.w < bar + 1.2 ? Math.max(bar, q.w + 0.1) : bar; return rect(q.x + q.w / 2 - w / 2, b.y - 1, w, b.h + 2); });
  });
  return slots.length ? subtract(r, clean(slots)) : r;
}

/** Outlines of text in any font installed on this computer, centred on 0, 0. */
export function textRings(t: TextSpec, bar: number): Rings {
  const lines = t.value.split('\n'), cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true })!;
  const font = (px: number) => `${t.bold ? 'bold ' : ''}${px}px "${t.font.replace(/["\\]/g, '')}", sans-serif`;
  // Browsers without letter spacing draw the letters at their usual distance.
  const spread = (px: number) => { if ('letterSpacing' in c) (c as { letterSpacing: string }).letterSpacing = `${(t.space ?? 0) * px}px`; };
  c.font = font(100); spread(100);
  const widest = Math.max(1, ...lines.map(l => c.measureText(l).width)), px = Math.max(20, Math.min(320, (4000 / widest) * 100, 3000 / (lines.length * 1.3)));
  cv.width = Math.ceil((widest * px) / 100 + px); cv.height = Math.ceil(px * (lines.length * 1.2 + 0.8));
  c.font = font(px); spread(px); c.textAlign = 'center'; c.textBaseline = 'middle';
  lines.forEach((l, i) => c.fillText(l, cv.width / 2, px * (1 + i * 1.2)));
  const d = c.getImageData(0, 0, cv.width, cv.height).data, field = new Float32Array(cv.width * cv.height);
  for (let i = 0; i < field.length; i++) field[i] = d[i * 4 + 3] / 255;
  const k = t.size / px, raw = clean(contours(field, cv.width, cv.height).map(r => simplify(r, 0.12)).filter(r => r.length > 2));
  if (!raw.length) return [];
  const b = bounds(raw), r = mapPts(raw, ([x, y]) => [(x - b.x - b.w / 2) * k, (y - b.y - b.h / 2) * k]);
  return t.stencil ? stencil(r, bar) : r;
}
