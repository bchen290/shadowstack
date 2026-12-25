import { hexLab } from './picture';

const HUES: [number, string][] = [[40, 'red'], [68, 'orange'], [112, 'yellow'], [168, 'green'], [210, 'teal'], [285, 'blue'], [325, 'purple'], [360, 'pink']];
/** A plain name for a paper color, such as "dark blue". */
export function colorName(hex: string): string {
  const [L, a, b] = hexLab(hex), c = Math.hypot(a, b), h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (c < 0.025) return L > 0.96 ? 'white' : L > 0.8 ? 'light gray' : L > 0.45 ? 'gray' : L > 0.3 ? 'dark gray' : 'black';
  if (L < 0.24) return 'black';
  if (L > 0.93 && c < 0.06) return h > 50 && h < 125 ? 'cream' : 'off-white';
  const hue = HUES.find(x => h <= x[0])![1];
  if (h > 30 && h < 100 && c < 0.13) { if (L < 0.62) return L < 0.4 ? 'dark brown' : 'brown'; if (L < 0.9 && c < 0.09) return 'tan'; }
  if (hue === 'red' && L > 0.72) return 'pink';
  if (hue === 'red' && L < 0.45) return 'dark red';
  return `${L > 0.78 && hue !== 'yellow' ? 'light ' : L < 0.45 ? 'dark ' : c < 0.06 ? 'grayish ' : ''}${hue}`;
}
/** White or near-black, whichever stands out more. */
export const contrast = (hex: string) => (hexLab(hex)[0] > 0.62 ? '#24303a' : '#ffffff');
