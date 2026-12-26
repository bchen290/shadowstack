import { describe, expect, it } from 'vitest';
import { opening, placePhoto } from '../src/framed';
import { flatten } from '../src/geometry';
import { cutFiles, guideHtml } from '../src/guide';
import { depth, stepped, STYLES } from '../src/papercut';
import { SHAPES } from '../src/shapes';

const heart = () => stepped({ shape: flatten(SHAPES.heart), sheets: 4, step: 5, palette: 'blossom' }, 'Heart');
describe('a photo behind the opening', () => {
  it('always covers the whole opening, for any photo, zoom and move', () => {
    for (const p of [heart(), ...STYLES.map(s => depth({ style: s.id, sheets: 5, palette: 'ink', seed: 3 }))]) {
      const o = opening(p);
      for (const [w, h] of [[4000, 3000], [3000, 4000], [5000, 900], [800, 800]]) for (const zoom of [0.2, 1, 2.5]) for (const move of [0, 25, -9999]) {
        const b = placePhoto(p, w, h, { zoom, dx: move, dy: -move });
        expect(b.x).toBeLessThan(o.x - 7.9); expect(b.y).toBeLessThan(o.y - 7.9);
        expect(b.x + b.w).toBeGreaterThan(o.x + o.w + 7.9); expect(b.y + b.h).toBeGreaterThan(o.y + o.h + 7.9);
        expect(b.w / b.h).toBeCloseTo(w / h);
      }
    }
  });
  it('is centred until it is moved, and never moves further than it can', () => {
    const p = heart(), o = opening(p), b = placePhoto(p, 4000, 3000, { zoom: 1, dx: 0, dy: 0 });
    expect(b.x + b.w / 2).toBeCloseTo(o.x + o.w / 2);
    expect(placePhoto(p, 1000, 1000, { zoom: 2, dx: 500, dy: 0 }).dx).toBeLessThan(200);
  });
  it('prints only the back sheet and cuts the rest', () => {
    const p = heart(); p.picture = { src: 'data:image/png;base64,AAAA', x: 0, y: 0, w: 201.6, h: 201.6 }; p.layers[0].photo = true;
    expect(cutFiles(p).filter(f => f.print)).toHaveLength(1);
    expect(cutFiles(p).filter(f => !f.print)).toHaveLength(3);
    expect(guideHtml(p)).toContain('color printer');
  });
});
