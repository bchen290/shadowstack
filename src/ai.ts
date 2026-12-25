import { flatten } from './geometry';
import { isBacked, makeBridges } from './checks';
import { color, glueRings, layerRings, makeItem, sheet, uid, type Item, type Kind, type Project } from './model';
import { placed, SHAPE_NAMES, SHAPES } from './shapes';

/** Works with any OpenAI-compatible server: llama.cpp, llama-swap, LM Studio, Ollama, vLLM. */
export interface AiSettings { url: string; model: string; key: string; think: boolean }
/** Default addresses of common local servers. Anything else that speaks the same protocol works too. */
export const PRESETS: [string, string][] = [
  ['LM Studio', 'http://localhost:1234/v1'],
  ['Ollama', 'http://localhost:11434/v1'],
  ['llama.cpp', 'http://localhost:9931/v1'],
  ['llama.cpp, older versions', 'http://localhost:8080/v1'],
  ['vLLM', 'http://localhost:8000/v1'],
];
class ServerError extends Error { constructor(public status: number, message: string) { super(message); } }
export interface Scene {
  title: string;
  layers: { name: string; color: string; full_sheet: boolean; shapes: SceneShape[] }[];
}
export interface SceneShape { name: string; shape: string; kind: string; color: string; x: number; y: number; w: number; h: number; path: string }

const n = { type: 'number' }, s = { type: 'string' }, hex = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
export const SCHEMA = obj({
  title: s,
  layers: {
    type: 'array', minItems: 3, maxItems: 7,
    items: obj({
      name: s, color: hex, full_sheet: { type: 'boolean' },
      shapes: { type: 'array', maxItems: 14, items: obj({ name: s, shape: { type: 'string', enum: [...SHAPE_NAMES, 'custom'] }, kind: { type: 'string', enum: ['paper', 'hole', 'glue'] }, color: hex, x: n, y: n, w: n, h: n, path: s }) },
    }),
  },
});

export const systemPrompt = (maxLayers: number) => `You design layered paper shadow boxes. Each layer is one sheet of colored cardstock, listed from BACK to FRONT. Reply with JSON only.

Canvas: x goes 0 to 200 left to right, y goes 0 to 200 TOP to BOTTOM. x,y is the top-left corner of a shape's box and w,h its size. Use at most ${maxLayers} layers.

Every layer already has a paper border 10 wide on all four sides. The middle is open unless full_sheet is true.
- Layer 1: full_sheet true, a pale warm color, no shapes. It is the glow seen through holes.
- Layer 2: full_sheet true, the sky or wall. Cut the moon, sun or stars out of it with kind "hole".
- Later layers: full_sheet false. Each needs open space so the layers behind stay visible. Nearer layers sit lower and are usually darker.

Kinds: "paper" adds paper to the sheet, "hole" cuts it away, "glue" is a separate small piece of its own color stuck on top. A glue piece must lie completely inside a paper shape on the same layer.

Paper must hold together:
- Every "paper" shape must overlap the border or another paper shape on the same layer that reaches the border. Nothing floats. Put flying or hanging things on a tall neighbor, or cut them out of the sky as holes.
- Ground, hills and water span x 0, w 200, and reach the bottom: y + h = 200.
- Trees, houses and animals sit on ground in the SAME layer and overlap it by at least 4.
- No detail narrower than 3. Holes at least 5 wide.

Shapes: ${SHAPE_NAMES.join(', ')}. "custom" uses "path": one closed SVG path in a 100 x 100 box (M L H V C Q Z, absolute), stretched to w,h. Always prefer a ready-made shape: they look better. Ready-made animals are finished silhouettes, so add no eyes or face to them. Use custom only when nothing fits, and draw a bold, simple outline. For all other shapes, path is "".

Make the main subject large (50 to 100 units), on one of the last three layers and near the middle, with nothing in front of it. Use 4 to 8 colors that go together.`;

const clamp = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo);
export function parseScene(text: string): Scene {
  const body = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const a = body.indexOf('{'), b = body.lastIndexOf('}');
  let j: any;
  try { j = JSON.parse(body.slice(a, b + 1)); } catch { throw new Error('The model did not return a complete scene. Try again, or use a shorter description.'); }
  if (!Array.isArray(j?.layers) || !j.layers.length) throw new Error('The model returned a scene without any sheets. Try again.');
  return { title: String(j.title ?? 'Shadow box').slice(0, 80), layers: j.layers.slice(0, 12) };
}

/** Turn a scene into a project that keeps the current frame settings. Shapes that can't work are skipped and loose paper gets bridges. */
export function sceneToProject(scene: Scene, frame: Project): { project: Project; skipped: string[]; bridges: number } {
  const p: Project = { ...frame, name: scene.title, layers: [] }, { w, h } = sheet(p), kx = w / 200, ky = h / 200, skipped: string[] = [];
  let bridges = 0;
  for (const l of scene.layers) {
    const items: Item[] = [];
    for (const q of Array.isArray(l.shapes) ? l.shapes : []) {
      const name = String(q.name ?? 'Shape').slice(0, 60);
      try {
        const d = q.shape === 'custom' ? String(q.path) : SHAPES[q.shape];
        if (!d || d.length > 20000 || !flatten(d).length) throw new Error('empty');
        const kind: Kind = q.kind === 'hole' || q.kind === 'glue' ? q.kind : 'paper';
        items.push(makeItem(name, kind, placed(d, clamp(q.x, -200, 400) * kx, clamp(q.y, -200, 400) * ky, clamp(q.w, 1, 400) * kx, clamp(q.h, 1, 400) * ky), color(q.color)));
      } catch { skipped.push(name); }
    }
    const layer = { id: uid(), name: String(l.name ?? 'Sheet').slice(0, 60), color: color(l.color, '#8899aa'), solid: !!l.full_sheet, items };
    p.layers.push(layer);
    const extra = makeBridges(p, layer);
    bridges += extra.length;
    layer.items.push(...extra);
    const paper = layerRings(p, layer);
    layer.items = layer.items.filter(i => {
      if (i.kind !== 'glue') return true;
      const g = glueRings(p, i), keep = g.length > 0 && isBacked(g, paper);
      if (!keep) skipped.push(i.name);
      return keep;
    });
  }
  return { project: p, skipped, bridges };
}

const base = (url: string) => {
  const u = url.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(u)) throw new Error('Enter the server address, starting with http:// or https://');
  return /\/v\d+$/.test(u) ? u : `${u}/v1`;
};
/** Browsers keep secure pages from calling plain http servers, except on the same computer. */
export function blockedByHttps(url: string, protocol: string): boolean {
  if (protocol !== 'https:') return false;
  try { const u = new URL(url); return u.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname); } catch { return false; }
}
const headers = (a: AiSettings) => ({ 'Content-Type': 'application/json', ...(a.key ? { Authorization: `Bearer ${a.key}` } : {}) });
async function call(url: string, init: RequestInit) {
  let r: Response;
  try { r = await fetch(url, init); } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    if (blockedByHttps(url, globalThis.location?.protocol ?? '')) throw new Error('Browsers usually block this website from reaching a model on another computer. Use “Download this app” in Model settings and open that file instead.');
    throw new Error('Could not reach the model server. Check the address, and that the server allows requests from web pages (CORS).');
  }
  if (!r.ok) throw new ServerError(r.status, `The model server answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}
export async function listModels(a: AiSettings): Promise<string[]> {
  const j = await (await call(`${base(a.url)}/models`, { headers: headers(a) })).json();
  return (j.data ?? []).map((m: any) => String(m.id));
}

export interface Msg { role: 'system' | 'user' | 'assistant'; content: string }
export async function askScene(a: AiSettings, messages: Msg[], onText: (chars: number) => void, signal: AbortSignal): Promise<string> {
  const send = (extra: object, m = messages) => call(`${base(a.url)}/chat/completions`, {
    method: 'POST', headers: headers(a), signal,
    body: JSON.stringify({ model: a.model, messages: m, stream: true, temperature: 0.7, max_tokens: a.think ? 16000 : 8000, ...extra }),
  });
  const format = { response_format: { type: 'json_schema', json_schema: { name: 'scene', strict: true, schema: SCHEMA } } };
  // Servers differ in what they accept, so step down: thinking switch and schema, schema only, then the schema in words.
  const attempts = [
    ...(a.think ? [] : [() => send({ ...format, chat_template_kwargs: { enable_thinking: false } })]),
    () => send(format),
    () => send({}, messages.map((m, i) => (i ? m : { ...m, content: `${m.content}\n\nYour JSON must match this schema:\n${JSON.stringify(SCHEMA)}` }))),
  ];
  let r!: Response;
  for (const [i, attempt] of attempts.entries()) {
    try { r = await attempt(); break; } catch (e) {
      if (i === attempts.length - 1 || !(e instanceof ServerError) || ![400, 422, 501].includes(e.status)) throw e;
    }
  }
  const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '', text = '', finish = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split('\n');
    buf = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      const j = JSON.parse(line.slice(5));
      if (j.error) throw new Error(`The model server reported: ${String(j.error.message ?? j.error).slice(0, 200)}`);
      text += j.choices?.[0]?.delta?.content ?? '';
      finish = j.choices?.[0]?.finish_reason ?? finish;
    }
    onText(text.length);
  }
  if (finish === 'length') throw new Error('The model ran out of room before finishing the scene. Try a shorter description, turn off “Let the model think first”, or raise the context size on the server.');
  return text;
}
