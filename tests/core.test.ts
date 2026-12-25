import { afterEach, describe, expect, it, vi } from 'vitest';
import { askScene, blockedByHttps, listModels, parseScene, sceneToProject } from '../src/ai';
import { changesHtml, changesSince, readChangelog } from '../src/changelog';
import { checkLayer, checkProject, loosePieces, makeBridges, thinParts } from '../src/checks';
import { exportFiles } from '../src/exporter';
import { bounds, clean, flatten, pieceArea, pieces, rect, subtract, union } from '../src/geometry';
import { blank, itemRings, layerRings, makeItem, parseProject, resize, sheet, uid, type Item, type Layer } from '../src/model';
import { placed, SHAPE_NAMES, SHAPES } from '../src/shapes';
import { TEMPLATES } from '../src/templates';
import { check, isNewer, offer, readState, VERSION } from '../src/update';
import changelog from '../CHANGELOG.md?raw';

const area = (r: any) => pieces(r).reduce((s, p) => s + pieceArea(p), 0);
const layer = (items: Item[], solid = false): Layer => ({ id: uid(), name: 'L', color: '#123456', solid, items });

describe('geometry', () => {
  it('flattens curves and arcs accurately', () => expect(area(clean(flatten('M-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0Z')))).toBeCloseTo(Math.PI * 100, 0));
  it('applies nested transforms outermost first', () => expect(bounds(flatten('M0 0H1V1H0Z', ['translate(10 0)', 'scale(2)']))).toEqual({ x: 10, y: 0, w: 2, h: 2 }));
  it('keeps an even-odd hole', () => expect(area(clean(flatten('M0 0H10V10H0ZM2 2H8V8H2Z'), 'evenodd'))).toBeCloseTo(64));
  it('survives a mirrored item', () => { const i = makeItem('a', 'paper', subtract(rect(0, 0, 10, 10), rect(1, 2, 3, 3))); i.sx = -1; expect(area(itemRings(i))).toBeCloseTo(91); });
});

describe('update notice', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const fresh = readState(null), reply = (tag: unknown, ok = true) => { const f = vi.fn(async () => ({ ok, json: async () => ({ tag_name: tag }) })); vi.stubGlobal('fetch', f); return f; };
  it('compares versions as numbers', () => {
    expect(isNewer('0.10.0', '0.9.9')).toBe(true); expect(isNewer('v1.0.0', '0.9.9')).toBe(true);
    for (const v of ['0.9.9', '0.9.8', '', '1.0', '<b>9.9.9</b>']) expect(isNewer(v, '0.9.9')).toBe(false);
  });
  it('asks once a day and offers the new version', async () => {
    const f = reply('v9.0.0'), s = await check(fresh, 1e12);
    expect(offer(s, '0.3.1')).toBe('9.0.0');
    await check(s, 1e12 + 3600_000); expect(f).toHaveBeenCalledTimes(1);
    await check(s, 1e12 + 90_000_000); expect(f).toHaveBeenCalledTimes(2);
  });
  it('stays quiet when off, dismissed, refused or offline', async () => {
    const f = reply('v9.0.0'); await check({ ...fresh, off: true }); expect(f).not.toHaveBeenCalled();
    expect(offer({ ...fresh, latest: '9.0.0', skip: '9.0.0' }, '0.3.1')).toBe('');
    expect(offer({ ...fresh, latest: '9.1.0', skip: '9.0.0' }, '0.3.1')).toBe('9.1.0');
    reply('v9.0.0', false); expect(offer(await check(fresh), '0.3.1')).toBe('');
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); }); expect(offer(await check(fresh), '0.3.1')).toBe('');
  });
  it('has a changelog entry for this version, newest first', () => {
    const list = readChangelog(changelog);
    expect(list[0].version).toBe(VERSION);
    expect(list).toHaveLength(changelog.match(/^## /gm)!.length);
    list.slice(1).forEach((r, i) => expect(isNewer(list[i].version, r.version)).toBe(true));
    for (const r of list) { expect(r.date).toMatch(/^\d{4}-/); expect(changesHtml(r.body)).toContain('<li>'); }
  });
  it('lists every change since the version someone has', async () => {
    const f = vi.fn(async (_: string) => ({ ok: true, text: async () => '# Changelog\n\n## [0.5.0] - 2027-02-01\n\n- c\n\n## [0.4.0] - 2027-01-01\n\n- b\n\n## [0.3.2] - 2026-12-25\n\n- a\n' }));
    vi.stubGlobal('fetch', f);
    expect((await changesSince('0.3.2', '0.5.0')).map(r => [r.version, r.body])).toEqual([['0.5.0', '- c'], ['0.4.0', '- b']]);
    expect(f.mock.calls[0][0]).toContain('/v0.5.0/CHANGELOG.md');
    await expect(changesSince('0.5.0', '0.5.0')).rejects.toThrow();
  });
  it('shows changelog text without running it', () => {
    const h = changesHtml('### Added\n\n- **Bold** and `code` <img src=x onerror=1>\n  on two lines\n- [ok](https://a.b/c) [bad](javascript:alert(1))');
    expect(h).toContain('<h4>Added</h4><ul><li><b>Bold</b> and <code>code</code>');
    expect(h).toContain('<a href="https://a.b/c"'); expect(h).not.toContain('<img'); expect(h).not.toContain('href="javascript');
    expect(h.match(/<li>/g)).toHaveLength(2);
  });
  it('survives damaged saved settings', () => { for (const j of ['x', '1', '{"latest":5,"at":"a"}']) expect(readState(j)).toEqual(fresh); });
});

describe('paper checks', () => {
  const p = blank();
  it('finds and bridges loose pieces, including ones only reachable through each other', () => {
    const l = layer([makeItem('a', 'paper', rect(80, 80, 20, 20)), makeItem('b', 'paper', rect(105, 85, 10, 10))]);
    expect(checkLayer(p, l)[0]).toMatchObject({ type: 'loose', level: 'error' });
    const b = makeBridges(p, l);
    expect(b).toHaveLength(2);
    l.items.push(...b);
    expect(loosePieces(layerRings(p, l)).loose).toHaveLength(0);
    expect(checkLayer(p, l)).toEqual([]);
  });
  it('sees an island inside a hole', () => expect(loosePieces(layerRings(p, layer([makeItem('h', 'hole', subtract(rect(50, 50, 40, 40), rect(60, 60, 10, 10)))], true))).loose).toHaveLength(1));
  it('flags a thin strip but not a square or a wide strip', () => {
    expect(thinParts(union(rect(0, 0, 20, 20), rect(20, 9.5, 20, 1)), 1.6)).toHaveLength(1);
    expect(thinParts(union(rect(0, 0, 20, 20), rect(20, 8, 20, 3)), 1.6)).toHaveLength(0);
  });
  it('flags a short weak neck but not pointed tips', () => {
    expect(thinParts(union(rect(0, 0, 20, 20), rect(20, 9.5, 1.5, 1), rect(21.5, 0, 20, 20)), 1.6)).toHaveLength(1);
    expect(thinParts(clean(flatten('M0 40L6 0L12 40Z')), 1.6)).toHaveLength(0);
  });
  it('flags a glue-on piece with nothing behind it', () => {
    const g = (x: number) => checkLayer(p, layer([makeItem('eye', 'glue', rect(x, 90, 6, 6))])).map(i => i.type);
    expect(g(90)).toEqual(['unbacked']);
    expect(g(2)).toEqual([]);
  });
  it('flags thin paper between two holes', () => expect(checkLayer(p, layer([makeItem('a', 'hole', rect(50, 50, 20, 20)), makeItem('b', 'hole', rect(71, 50, 20, 20))], true)).map(i => i.type)).toEqual(['thin']));
  it('flags a stack that is too deep', () => { const q = TEMPLATES[0].make(); q.depth = 10; expect(checkProject(q)[0].type).toBe('depth'); });
});

describe('shapes and templates', () => {
  it.each(SHAPE_NAMES)('%s is one piece and fills its box', s => {
    const r = placed(SHAPES[s], 10, 20, 60, 50), b = bounds(r);
    expect(pieces(r)).toHaveLength(1);
    expect(b.x).toBeCloseTo(10); expect(b.y).toBeCloseTo(20); expect(b.w).toBeCloseTo(60); expect(b.h).toBeCloseTo(50);
  });
  it.each(TEMPLATES.map(t => [t.name, t] as const))('%s has no problems', (_n, t) => {
    const p = t.make();
    expect([...checkProject(p), ...p.layers.flatMap(l => checkLayer(p, l))].map(i => `${p.layers.find(l => l.id === i.layer)?.name}: ${i.text}`)).toEqual([]);
  });
});

describe('files', () => {
  it('exports every sheet at the real size', () => {
    const p = TEMPLATES[0].make(), f = exportFiles(p), names = Object.keys(f), { w } = sheet(p);
    expect(names.filter(n => /^\d\d-(?!glue)/.test(n))).toHaveLength(p.layers.length);
    for (const n of names.filter(n => /^\d.*\.svg$/.test(n))) expect(f[n]).toContain(`width="${+(w / 25.4).toFixed(4)}in"`);
  });
  it('escapes names', () => { const p = TEMPLATES.at(-1)!.make(); p.name = '<script>x</script>'; expect(exportFiles(p)['instructions.html']).not.toContain('<script>'); });
  it('writes instructions that match the exported files', () => {
    const p = TEMPLATES[0].make(), f = exportFiles(p), g = f['instructions.html'];
    for (const n of Object.keys(f).filter(n => n.endsWith('.svg'))) expect(g).toContain(n);
    for (const l of p.layers) expect(g).toContain(`. ${l.name}</h3>`);
    expect(g.match(/Glue on piece \d+/g)).toHaveLength(p.layers.flatMap(l => l.items).filter(i => i.kind === 'glue').length);
    expect(g).not.toContain('Fix these before you cut');
    p.depth = 10;
    expect(exportFiles(p)['instructions.html']).toContain('Fix these before you cut');
  });
  it('reopens a saved project and rejects bad ones', () => {
    const p = TEMPLATES[0].make(), q = parseProject(JSON.stringify(p));
    expect(area(layerRings(q, q.layers[3]))).toBeCloseTo(area(layerRings(p, p.layers[3])));
    expect(() => parseProject('{"version":1,"layers":[]}')).toThrow();
    expect(parseProject(JSON.stringify({ ...p, layers: [{ name: 'x', color: 'red"><script>', items: [] }] })).layers[0].color).toBe('#ffffff');
  });
  it('resizing keeps every sheet in one piece', () => { const p = TEMPLATES[0].make(); resize(p, 254, 203.2); for (const l of p.layers) expect(loosePieces(layerRings(p, l)).loose).toHaveLength(0); });
});

describe('model servers', () => {
  afterEach(() => vi.unstubAllGlobals());
  const ai = { url: 'http://localhost:1/', model: 'm', key: 'k', think: false }, go = () => askScene(ai, [{ role: 'system', content: 'sys' }], () => {}, new AbortController().signal);
  const sse = 'data: {"choices":[{"delta":{"content":"{\\"a\\""}}]}\n\ndata: {"choices":[{"delta":{"content":":1}"}}]}\n\ndata: [DONE]\n\n';
  it('knows when a secure page cannot reach a server', () => {
    expect(blockedByHttps('http://10.0.0.5:8080/v1', 'https:')).toBe(true);
    expect(blockedByHttps('http://localhost:1234/v1', 'https:')).toBe(false);
    expect(blockedByHttps('http://10.0.0.5:8080/v1', 'file:')).toBe(false);
  });
  it('adds /v1 and sends the key', async () => {
    const f = vi.fn(async (_u: string, _i: any) => new Response('{"data":[{"id":"x"}]}')); vi.stubGlobal('fetch', f);
    expect(await listModels(ai)).toEqual(['x']);
    expect(f.mock.calls[0][0]).toBe('http://localhost:1/v1/models');
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer k');
  });
  it('falls back to a written schema when the server rejects structured output', async () => {
    const f = vi.fn(async (_u: string, i: any) => (JSON.parse(i.body).response_format ? new Response('unsupported', { status: 400 }) : new Response(sse))); vi.stubGlobal('fetch', f);
    expect(await go()).toBe('{"a":1}');
    expect(f).toHaveBeenCalledTimes(3);
    expect(JSON.parse(f.mock.calls[2][1].body).messages[0].content).toContain('must match this schema');
  });
  it('keeps the schema when only the thinking switch is rejected', async () => {
    const f = vi.fn(async (_u: string, i: any) => (JSON.parse(i.body).chat_template_kwargs ? new Response('unknown field', { status: 422 }) : new Response(sse))); vi.stubGlobal('fetch', f);
    await go();
    expect(JSON.parse(f.mock.calls[1][1].body).response_format.type).toBe('json_schema');
  });
  it('explains an answer that ran out of room', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n')));
    await expect(go()).rejects.toThrow(/ran out of room/);
  });
  it('does not retry when the key is refused', async () => {
    const f = vi.fn(async () => new Response('no', { status: 401 })); vi.stubGlobal('fetch', f);
    await expect(go()).rejects.toThrow(/401/);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('AI scenes', () => {
  const sh = (o: object) => ({ name: 's', shape: 'circle', kind: 'paper', color: '#ffffff', x: 80, y: 80, w: 30, h: 30, path: '', ...o });
  it('bridges floating shapes and skips unreadable ones', () => {
    const text = 'Sure! ' + JSON.stringify({ title: 'T', layers: [{ name: 'a', color: '#112233', full_sheet: false, shapes: [sh({}), sh({ name: 'bad', shape: 'custom', path: 'M0 0 banana' }), sh({ name: 'nan', shape: 'nope' })] }] });
    const r = sceneToProject(parseScene(text), blank());
    expect(r.skipped).toEqual(['bad', 'nan']);
    expect(r.bridges).toBe(1);
    expect(loosePieces(layerRings(r.project, r.project.layers[0])).loose).toHaveLength(0);
  });
  it('drops glue-on pieces that would float in the opening', () => {
    const r = sceneToProject({ title: 'T', layers: [{ name: 'a', color: '#112233', full_sheet: false, shapes: [sh({ x: 60, y: 100, w: 80, h: 100, shape: 'rectangle' }), sh({ name: 'eye', kind: 'glue', x: 90, y: 120, w: 6, h: 6 }), sh({ name: 'lost', kind: 'glue', x: 90, y: 40, w: 6, h: 6 })] }] }, blank());
    expect(r.skipped).toEqual(['lost']);
    expect(r.project.layers[0].items.map(i => i.name)).toEqual(['s', 'eye']);
  });
  it('explains a cut-off answer', () => expect(() => parseScene('{"title":"x","layers":[{')).toThrow(/complete scene/));
});
