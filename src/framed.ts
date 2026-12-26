// A photo printed on the back sheet, behind the smallest opening.
import { bounds, pieces, type Box } from './geometry';
import { layerRings, sheet, type Project } from './model';

/** Extra photo behind the edges of the opening, so none of the sheet shows when you look in from the side. */
const MARGIN = 8;
export interface Place { zoom: number; dx: number; dy: number }

/** The part of the back sheet you can see: the opening of the sheet in front of it. */
export function opening(p: Project): Box {
  const holes = p.layers[1] ? pieces(layerRings(p, p.layers[1])).flatMap(q => q.holes) : [], { w, h } = sheet(p);
  return holes.length ? bounds(holes) : { x: 0, y: 0, w, h };
}
/** Where a photo of this shape goes, in mm. It always covers the whole opening, however far it is moved. Also returns the move that was possible. */
export function placePhoto(p: Project, iw: number, ih: number, at: Place): Box & { dx: number; dy: number } {
  const o = opening(p), W = o.w + 2 * MARGIN, H = o.h + 2 * MARGIN, k = Math.max(W / iw, H / ih) * Math.max(1, at.zoom), w = iw * k, h = ih * k;
  const spare = { x: (w - W) / 2, y: (h - H) / 2 }, dx = Math.max(-spare.x, Math.min(spare.x, at.dx)), dy = Math.max(-spare.y, Math.min(spare.y, at.dy));
  return { x: o.x + o.w / 2 - w / 2 + dx, y: o.y + o.h / 2 - h / 2 + dy, w, h, dx, dy };
}
/** Puts the photo on the back sheet. `px` is the longest side of the stored picture. */
export function withPhoto(p: Project, img: HTMLImageElement, at: Place, px: number): Project {
  const { w, h } = sheet(p), b = placePhoto(p, img.naturalWidth, img.naturalHeight, at), k = px / Math.max(w, h), cv = document.createElement('canvas'), c = cv.getContext('2d')!;
  cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.imageSmoothingQuality = 'high'; c.drawImage(img, b.x * k, b.y * k, b.w * k, b.h * k);
  return { ...p, picture: { src: cv.toDataURL('image/jpeg', 0.9), x: 0, y: 0, w, h }, layers: p.layers.map((l, i) => (i ? l : { ...l, name: 'Photo', photo: true })) };
}
