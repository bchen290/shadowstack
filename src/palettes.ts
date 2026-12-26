// Recoloring a whole design with papers that belong together.
import { hexLab, paperDist } from './picture';
import type { Project } from './model';

/** Light to dark. Few, related colors make separate shapes read as one picture. */
export const PALETTES: { id: string; name: string; stops: string[] }[] = [
  { id: 'wine', name: 'Wine country', stops: ['#fff6df', '#f9d9a6', '#efb27c', '#b8656a', '#8f4c69', '#66385f', '#472a51', '#271a35'] },
  { id: 'forest', name: 'Deep forest', stops: ['#fbf8ec', '#c9dccd', '#93b5a3', '#5c8a78', '#2f5a4e', '#122b27'] },
  { id: 'ocean', name: 'Ocean', stops: ['#eefaf6', '#a9dfe0', '#5fb7c9', '#2f86ad', '#1f568a', '#122c52'] },
  { id: 'dusk', name: 'Dusk', stops: ['#ffe9c7', '#ffbe98', '#ec8490', '#a85f94', '#5f4a8c', '#2a2a5c'] },
  { id: 'autumn', name: 'Autumn', stops: ['#fff3d6', '#f6c667', '#e2893b', '#b8502c', '#7a3326', '#3a1d1c'] },
  { id: 'winter', name: 'Winter night', stops: ['#ffffff', '#dbe7f2', '#a3bcd8', '#6485b0', '#36527f', '#182747'] },
  { id: 'blossom', name: 'Blossom', stops: ['#fff7f4', '#fbd5d6', '#f0a3b1', '#cf6f8c', '#8d4668', '#46243f'] },
  { id: 'desert', name: 'Desert', stops: ['#fff1dc', '#f3cda0', '#dd9a6c', '#b86a4c', '#7f4638', '#432723'] },
  { id: 'kraft', name: 'Kraft and cream', stops: ['#fffaf0', '#ecdcbf', '#cfb189', '#a5825a', '#6f5339', '#3a2a1e'] },
  { id: 'ink', name: 'Ink', stops: ['#ffffff', '#d9d9d6', '#a6a8a8', '#6d7173', '#3d4144', '#17191b'] },
];
const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
/** The color at t (0 = first, 1 = last) along the stops. */
export function along(stops: string[], t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), a = rgb(stops[i]), b = rgb(stops[i + 1]);
  return '#' + a.map((v, n) => Math.round(v + (b[n] - v) * (x - i)).toString(16).padStart(2, '0')).join('');
}
/** Sheets run from light at the back to dark in front, or the other way. Glue-ons take the closest shade that still shows. */
export function recolor(p: Project, stops: string[], darkBack = false, glue = true): Project {
  const q = structuredClone(p), last = Math.max(1, q.layers.length - 1), shades = Array.from({ length: 13 }, (_, i) => along(stops, i / 12));
  q.layers.forEach((l, i) => {
    l.color = along(stops, darkBack ? 1 - i / last : i / last);
    if (!glue) return;
    const base = hexLab(l.color), shows = shades.filter(c => Math.abs(hexLab(c)[0] - base[0]) > 0.16);
    for (const x of l.items) if (x.kind === 'glue') { const L = hexLab(x.color)[0]; x.color = shows.reduce((a, c) => (Math.abs(hexLab(c)[0] - L) < Math.abs(hexLab(a)[0] - L) ? c : a), shows[0]); }
  });
  return q;
}
/** How many sheets are hard to tell apart from the one behind them. */
export const tooClose = (p: Project) => p.layers.filter((l, i) => i && paperDist(hexLab(l.color), hexLab(p.layers[i - 1].color)) < 0.0016).length;
