import { bounds, pathData } from './geometry';
import { cutFiles } from './guide';
import { glueRings, layerRings, sheet, type Picture, type Project } from './model';

const DPI = 300, MAX = 6000;
const table = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
/** Records the print size in a PNG, right after its header. */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  const c = new Uint8Array(21), v = new DataView(c.buffer), ppm = Math.round(dpi / 0.0254);
  v.setUint32(0, 9); c.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); c[16] = 1; v.setUint32(17, crc(c.subarray(4, 17)));
  const out = new Uint8Array(png.length + 21);
  out.set(png.subarray(0, 33)); out.set(c, 33); out.set(png.subarray(33), 54);
  return out;
}
export async function loadPicture(x: Picture): Promise<HTMLImageElement> { const i = new Image(); i.src = x.src; await i.decode(); return i; }

const blankCanvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
/**
 * The picture as printed on sheet i, k pixels per mm. Whatever a raised piece hides is filled in from around it,
 * so its outline doesn't show a second time when you look from the side.
 */
export function sheetArt(p: Project, img: HTMLImageElement, i: number, k: number): HTMLCanvasElement {
  const { w, h } = sheet(p), x = p.picture!, cv = blankCanvas(w * k, h * k), c = cv.getContext('2d')!, next = p.layers[i + 1];
  c.scale(k, k); c.drawImage(img, x.x, x.y, x.w, x.h);
  if (!next?.free || !next.photo) return cv;
  const hidden = new Path2D(pathData(layerRings(p, next)));
  c.globalCompositeOperation = 'destination-out'; c.fill(hidden, 'evenodd'); c.lineWidth = 1.2; c.lineJoin = 'round'; c.stroke(hidden);
  // Shrink until almost nothing is left, then lay every size underneath the sharper one: the colors around the gap spread into it.
  const sizes = [cv];
  while (Math.min(sizes.at(-1)!.width, sizes.at(-1)!.height) > 2) { const a = sizes.at(-1)!, b = blankCanvas(a.width / 2, a.height / 2), q = b.getContext('2d')!; q.imageSmoothingQuality = 'high'; for (let n = 0; n < 3; n++) q.drawImage(a, 0, 0, b.width, b.height); sizes.push(b); }
  const done = blankCanvas(cv.width, cv.height), d = done.getContext('2d')!;
  d.fillStyle = '#fff'; d.fillRect(0, 0, done.width, done.height); d.imageSmoothingQuality = 'high';
  for (const a of sizes.reverse()) d.drawImage(a, 0, 0, done.width, done.height);
  return done;
}

/** One picture file per printed sheet, see-through around the paper so the machine knows where to cut. */
export async function printFiles(p: Project): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {}, img = p.picture && p.layers.some(l => l.photo) ? await loadPicture(p.picture) : null;
  for (const f of cutFiles(p)) {
    if (!f.print) continue;
    const l = p.layers[f.layer!], rings = f.shapes.flatMap(s => s.rings), b = bounds(rings), dpi = Math.min(DPI, (MAX * 25.4) / Math.max(b.w, b.h)), k = dpi / 25.4;
    const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
    cv.width = Math.max(1, Math.round(b.w * k)); cv.height = Math.max(1, Math.round(b.h * k));
    c.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
    c.clip(new Path2D(pathData(rings)), 'evenodd');
    c.fillStyle = l.color; c.fillRect(b.x, b.y, b.w, b.h);
    if (l.photo && img) { const { w, h } = sheet(p); c.drawImage(sheetArt(p, img, f.layer!, k), 0, 0, w, h); }
    for (const i of l.items) if (i.kind === 'glue') { c.fillStyle = i.color; c.fill(new Path2D(pathData(glueRings(p, i))), 'evenodd'); }
    const blob = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/png'));
    if (!blob) throw new Error('This browser could not make the picture files. Try a smaller frame.');
    out[f.file] = withDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
  }
  return out;
}
