/** Tells people with a downloaded copy that a newer release exists. A page can't replace its own file, so they still download it. */
declare const __APP_VERSION__: string;
export const VERSION = __APP_VERSION__;
export const DOWNLOAD = 'https://github.com/bchen290/shadowstack/releases/latest/download/shadowstack.html';
export const NOTES = 'https://github.com/bchen290/shadowstack/releases/latest';
const API = 'https://api.github.com/repos/bchen290/shadowstack/releases/latest', DAY = 86_400_000;

export interface UpdateState { off: boolean; at: number; latest: string; skip: string }
export function readState(json: string | null): UpdateState {
  let s: Partial<UpdateState> | null = null;
  try { s = JSON.parse(json ?? 'null'); } catch { /* start fresh */ }
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return { off: s?.off === true, at: typeof s?.at === 'number' ? s.at : 0, latest: text(s?.latest), skip: text(s?.skip) };
}

const parts = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
export function isNewer(a: string, b: string): boolean {
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
/** The version to offer, or nothing. */
export const offer = (s: UpdateState, current = VERSION) => (!s.off && s.latest !== s.skip && isNewer(s.latest, current) ? s.latest : '');

/** Asks GitHub at most once a day. Being offline or refused is not worth a message. */
export async function check(s: UpdateState, now = Date.now()): Promise<UpdateState> {
  if (s.off || (now >= s.at && now - s.at < DAY)) return s;
  const next = { ...s, at: now };
  try {
    const r = await fetch(API, { signal: AbortSignal.timeout(10_000), credentials: 'omit', referrerPolicy: 'no-referrer' });
    const tag = r.ok ? (await r.json())?.tag_name : null;
    if (typeof tag === 'string' && parts(tag)) next.latest = tag.replace(/^v/, '');
  } catch { /* try again tomorrow */ }
  return next;
}
