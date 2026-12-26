// Drives the built single-file app in Chrome. Usage: node tests/browser.mjs <output folder>
// Set AI_URL and AI_MODEL to also design a scene with a real model server (AI_PROMPT is optional).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { unzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import { chromium } from 'playwright-core';

const out = path.resolve(process.argv[2] ?? 'test-output');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
const errors = [];
let latest = 'v0.0.1', asked = 0;
const github = p => p.route('https://api.github.com/**', r => { asked++; return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { tag_name: latest } }); });
await github(page);
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const shot = n => page.screenshot({ path: path.join(out, `${n}.png`) });
const pickDesign = async id => { await page.click('#designs'); await page.click(`[data-design=${id}]`); };
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('shadowstack.project')));
const three = async n => { await page.click('#tab3'); await page.waitForTimeout(600); await shot(n); };
try {
  // The website starts with the AI part folded and remembers when it is opened. The file (below) always shows it.
  const web = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  web.on('pageerror', e => errors.push(e.message));
  await web.route('https://shadowstack.test/**', r => r.fulfill({ contentType: 'text/html', body: fs.readFileSync('dist/index.html') }));
  await github(web); await web.goto('https://shadowstack.test/'); await web.waitForTimeout(300);
  ok(asked === 0, 'website does not look for updates');
  ok(!await web.isVisible('#make') && await web.isVisible('#picture'), 'website hides the AI part at first');
  await web.screenshot({ path: path.join(out, 'web.png') });
  await web.waitForFunction(() => document.querySelectorAll('.cards svg').length === document.querySelectorAll('.cards button').length);
  await web.screenshot({ path: path.join(out, 'start.png') });
  await web.setViewportSize({ width: 390, height: 844 }); await web.screenshot({ path: path.join(out, 'start-phone.png') });
  await web.click('[data-design=fox]'); ok(/fox/i.test(await web.inputValue('#name')) && !await web.locator('dialog').count(), 'a first visit starts with the designs');
  await web.screenshot({ path: path.join(out, 'phone.png'), fullPage: true }); 
  const box = s => web.locator(s).boundingBox(), c0 = await box('#canvas svg');
  ok(!await web.isVisible('#right') && await web.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), 'phone fits the screen without page scrolling');
  await web.screenshot({ path: path.join(out, 'phone-left.png') });
  await web.locator('[data-item]').first().click(); ok(await web.isVisible('#iName') && !await web.isVisible('#left'), 'choosing a shape on a phone opens its settings');
  await web.screenshot({ path: path.join(out, 'phone-right.png') });
  await web.locator('#pT').scrollIntoViewIfNeeded(); ok(JSON.stringify(await box('#canvas svg')) === JSON.stringify(c0), 'the picture stays in view on a phone');
  await web.click('#panes [data-pane=left]'); ok(await web.isVisible('#left'), 'phone tabs switch panels');
  await web.setViewportSize({ width: 844, height: 390 }); await web.screenshot({ path: path.join(out, 'phone-wide.png') });
  await web.setViewportSize({ width: 1440, height: 900 }); ok(await web.isVisible('#left') && await web.isVisible('#right') && !await web.isVisible('#panes'), 'a large screen shows both panels');
  await web.click('#aiBox > summary'); await web.waitForFunction(() => localStorage.getItem('shadowstack.aiOpen') === '1');
  await web.click('[data-layer] >> nth=1');
  ok(await web.isVisible('#make'), 'AI part stays open while editing');
  await web.reload(); ok(!await web.locator('dialog').count(), 'later visits go straight to the saved design');
  ok(await web.isVisible('#make'), 'website remembers that it was opened');
  await web.close();
  latest = 'v99.0.0';
  const old = await browser.newPage({ viewport: { width: 1440, height: 900 } }), file = pathToFileURL(path.resolve('dist/index.html')).href;
  old.on('pageerror', e => errors.push(e.message)); await github(old);
  await old.goto(file); await old.waitForSelector('#update a'); await old.click('dialog #no');
  await old.screenshot({ path: path.join(out, 'update.png') });
  ok(/99\.0\.0/.test(await old.textContent('#update')), 'downloaded app offers a new version');
  const log = '# Changelog\n\n## [99.0.0] - 2030-01-01\n\n### Added\n\n- **Big** thing\n\n' + fs.readFileSync('CHANGELOG.md', 'utf8').split(/^(?=## )/m).slice(1).join('');
  await old.route('https://raw.githubusercontent.com/**', r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'text/plain', body: log }));
  await old.click('#whatsNew'); await old.waitForSelector('#changes section');
  await old.screenshot({ path: path.join(out, 'whatsnew.png') });
  ok(await old.locator('#changes section').count() === 1 && /Big thing/.test(await old.textContent('#changes')), 'what is new lists only newer versions');
  await old.click('dialog #no');
  await old.unroute('https://raw.githubusercontent.com/**'); await old.route('https://raw.githubusercontent.com/**', r => r.abort());
  await old.click('#whatsNew'); await old.waitForSelector('#changes a');
  ok(/could not be loaded/.test(await old.textContent('#changes')), 'missing changelog links to GitHub');
  await old.click('dialog #no'); errors.length = 0;
  await old.reload(); ok(await old.isVisible('#update') && asked === 1, 'update check runs once a day');
  await old.click('#skipUpdate'); await old.reload(); ok(!await old.isVisible('#update'), 'update notice can be dismissed');
  await old.uncheck('#autoUpdate'); await old.evaluate(() => { const s = JSON.parse(localStorage.getItem('shadowstack.update')); localStorage.setItem('shadowstack.update', JSON.stringify({ ...s, at: 0, skip: '' })); });
  await old.reload(); await old.waitForTimeout(300); ok(asked === 1 && !await old.isVisible('#update'), 'update check can be turned off');
  await old.close(); latest = 'v0.0.1';
  await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
  ok(await page.isVisible('#make'), 'downloaded app shows the AI part'); await page.keyboard.press('Escape');
  if (process.env.AI_URL) {
    await page.fill('#aiUrl', process.env.AI_URL);
    await page.click('#connect');
    await page.waitForFunction(() => /Connected/.test(document.querySelector('#aiNote').textContent), null, { timeout: 15000 });
    await page.selectOption('#aiModel', process.env.AI_MODEL);
    await page.fill('#prompt', process.env.AI_PROMPT ?? 'A fox under a big moon in a pine forest');
    await page.click('#make');
    await page.waitForSelector('#stop', { state: 'detached', timeout: 150000 });
    console.log(await page.textContent('#aiNote'));
    const p = await saved();
    console.log(p.name, '|', p.layers.map(l => `${l.name}: ${l.items.map(i => `${i.kind} ${i.name}`).join(', ')}`).join(' | '));
    console.log('issues:', await page.$$eval('.issue', x => x.map(e => e.textContent)));
    fs.writeFileSync(path.join(out, 'ai-project.json'), JSON.stringify(p));
    ok(/^Done/.test(await page.textContent('#aiNote')), 'model designed a scene');
    await shot('ai-edit'); await three('ai-3d');
  } else {
    const page0 = fs.readFileSync('dist/index.html', 'utf8');
    ok(['three', 'fflate', 'svgpath', 'clipper-lib'].every(n => page0.includes(`==========\n\n${n}\n`)), 'license notices ship with the page');
    await shot('edit');
    ok(await page.locator('.issue').count() === 0, 'starter scene has no issues');
    await three('3d'); await page.check('#lit'); await three('3d-lit');
    await page.uncheck('#lit'); await page.fill('#spread', '0.6'); await three('3d-spread');
    await page.click('#tab2');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
    const zip = unzipSync(fs.readFileSync(await dl.path())), names = Object.keys(zip);
    ok(names.length > 10 && names.includes('instructions.html'), `zip has ${names.length} files`);
    ok(await page.isVisible('dialog #open'), 'export explains the next steps'); await page.click('dialog #no');
    fs.writeFileSync(path.join(out, 'guide.html'), zip['instructions.html']);
    ok(strFromU8(zip[names[0]]).includes('width="7.937in"'), 'cut file has its real size');

    const [tab] = await Promise.all([page.waitForEvent('popup'), page.click('#guide')]);
    await tab.waitForSelector('section');
    ok(await tab.locator('section').count() === 7 && await tab.locator('input[type=checkbox]').count() > 20, 'instructions open with a section per sheet');
    await tab.close();
    // Click the cat's face, which is on a sheet behind the current one.
    const cv = await page.locator('#canvas svg').boundingBox(), at = Math.min(cv.width / 209.6, cv.height / 217.6);
    await page.mouse.click(cv.x + cv.width / 2, cv.y + cv.height / 2 + (118 - 96.8) * at);
    ok(/Cat/.test(await page.textContent('#toast')) && await page.inputValue('#iName') === 'White muzzle', 'clicking a shape selects it on any sheet');
    await page.focus('#iName'); await page.keyboard.press('Tab');
    const focus = () => page.evaluate(() => document.activeElement.id);
    await page.focus('#dup'); await page.keyboard.press('Enter'); ok(await focus() === 'dup', 'keyboard focus survives a change');
    await page.keyboard.press('Control+z');
    await page.click('#saver'); await page.waitForSelector('dialog #yes:not([disabled])'); ok(!await page.isChecked('dialog #pack'), 'nothing is simplified unless asked'); await page.check('dialog #pack'); await page.fill('dialog #n', '4'); await page.waitForTimeout(100); await page.waitForSelector('dialog #yes:not([disabled])', { timeout: 15000 });
    await shot('saver'); const note = await page.textContent('dialog #pn'); console.log('    ', note);
    await page.click('dialog #yes');
    ok((await saved()).layers.length === 4 && (await saved()).pack && await page.locator('.issue.error').count() === 0, 'saver makes a sound design with fewer sheets');
    const [tab2] = await Promise.all([page.waitForEvent('popup'), page.click('#guide')]); await tab2.waitForSelector('.maps'); await tab2.setViewportSize({ width: 900, height: 1100 }); await tab2.screenshot({ path: path.join(out, 'guide-packed.png'), fullPage: true }); await tab2.close();
    {
    // Zoom, snapping and centering.
    await pickDesign('fox'); await page.locator('[data-layer]', { hasText: 'Hill' }).first().click(); await page.locator('[data-item]', { hasText: 'Fox' }).first().click();
    {
      const at = async () => { const p = await saved(), i = p.layers.flatMap(l => l.items).find(x => x.name === 'Fox'); return { x: i.x, y: i.y, mid: (p.width - p.gap) / 2 }; }, first = await at();
      const hit = async () => { const b = await page.locator('#canvas .sel').first().boundingBox(); return [b.x + b.width / 2, b.y + b.height * .75]; };
      let [x, y] = await hit(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 60, y - 40, { steps: 4 }); await page.mouse.up(); const moved = await at(); ok(moved.x !== first.x, 'dragging still moves a shape');
      await page.click('#midX'); ok(Math.abs((await at()).x - first.mid) < 0.01, 'a button centers a shape');
      [x, y] = await hit(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 40, y, { steps: 3 }); await page.mouse.move(x + 3, y + 20, { steps: 3 }); ok(await page.locator('.guide').count() > 0, 'a guide shows when a shape lines up'); await shot('snap'); await page.mouse.up(); ok(Math.abs((await at()).x - first.mid) < 0.01, 'a dragged shape snaps to the middle');
      await page.mouse.move(x, y); await page.keyboard.down('Control'); await page.mouse.wheel(0, -400); await page.keyboard.up('Control'); const z = parseInt(await page.textContent('#zoomFit')); ok(z > 200, 'the wheel zooms in'); await shot('zoomed');
      const keep = await at(); [x, y] = await hit(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 50, y + 30, { steps: 3 }); await page.mouse.up(); const near = await at(); ok(Math.hypot(near.x - keep.x, near.y - keep.y) < 25 && (near.x !== keep.x || near.y !== keep.y), 'shapes move by the right amount while zoomed in');
      const vb = () => page.getAttribute('#canvas svg', 'viewBox'), v0 = await vb(); await page.mouse.wheel(0, 120); ok(await vb() !== v0, 'the wheel moves the zoomed view'); await page.click('#zoomFit'); ok(await page.textContent('#zoomFit') === '100%', 'one click shows the whole sheet again');
    }
    // Start with depth, then stand a shape in an opening.
    await page.click('#designs'); await page.click('[data-way=depth]'); await page.selectOption('dialog #style', 'leaves'); await page.click('dialog #again'); await shot('depth'); ok(await page.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollHeight <= d.clientHeight && [...d.querySelectorAll('.split,.field')].every(e => e.scrollWidth <= e.clientWidth + 1); }), 'the depth window fits'); await page.click('dialog #yes');
    { const p = await saved(); ok(p.layers.length === 6 && p.layers.slice(1).every(l => l.items.length === 1) && await page.locator('.issue').count() === 0, 'start with depth builds a sound stack'); await page.locator('[data-layer]').nth(1).click(); await page.click('[data-shape=fox]'); const q = await saved(); ok(q.layers.flatMap(l => l.items).some(i => /fox/i.test(i.name)), 'shapes can be added to it'); }
    // One shape stepped through the sheets, and curved text.
    await page.click('#steps'); ok(await page.inputValue('dialog #style') === '=mine', 'the selected shape can be stepped'); await page.selectOption('dialog #style', '=heart'); ok(await page.isVisible('dialog #st') && !await page.isVisible('dialog #again'), 'steps have their own setting'); await shot('steps'); await page.click('dialog #yes');
    { const p = await saved(); ok(p.layers.length === 6 && p.name === 'Heart steps' && await page.locator('.issue').count() === 0, 'a stepped heart passes the paper check'); }
    await page.click('#text'); await page.fill('dialog #v', 'Forever and always'); { const size = () => page.evaluate(() => { const v = document.querySelector('dialog #pv svg').viewBox.baseVal; return v.height / v.width; }), flat = await size(); await page.locator('dialog #cu').fill('150'); ok(await size() > flat * 2, 'text can be curved'); await shot('curve'); await page.click('dialog #yes'); ok((await saved()).layers.flatMap(l => l.items).some(i => i.text?.curve === 150), 'the curve is saved'); }
    // A photo behind a shaped opening.
    await page.click('#designs'); await page.click('[data-way=framed]'); ok(await page.inputValue('dialog #style') === '=heart', 'framing a photo starts with a heart');
    { const url = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 1200, 0); g.addColorStop(0, '#d33'); g.addColorStop(1, '#33d'); x.fillStyle = g; x.fillRect(0, 0, 1200, 800); return c.toDataURL('image/png'); });
      await page.setInputFiles('dialog #photoFile', { name: 'beach day.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') }); await page.waitForSelector('dialog #zoomBox:not([hidden])');
      const art = () => page.evaluate(() => document.querySelector('dialog #pv image').getAttribute('href')), a = await art(), box = await page.locator('dialog #pv svg').boundingBox();
      await page.locator('dialog #zo').fill('2'); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(100);
      ok(await art() !== a, 'the photo can be moved'); await shot('framed'); await page.click('dialog #yes'); const p = await saved(); ok(p.name === 'beach day' && p.layers[0].photo && p.layers.length === 4 && p.picture.src.length > 1000 && await page.locator('.issue').count() === 0, 'the photo is on the back sheet'); }
    // The things people do most are on the screen without scrolling.
    await pickDesign('fox'); await page.click('#tab2');
    ok(await page.evaluate(() => { for (const p of ['left', 'right']) document.getElementById(p).scrollTop = 0; return ['#text', '[data-shape=pine]', '#palette', '[data-color]', '#saver', '#proof', '#frameSize', '#ownFrame', '#tabL', '#tab3', '#guide', '#export'].every(s => { const r = document.querySelector(s).getBoundingClientRect(); return r.height > 0 && r.bottom <= innerHeight; }); }), 'the main tools are visible without scrolling');
    ok(await page.evaluate(() => [...document.querySelectorAll('.shapes button')].every(b => { const r = b.getBoundingClientRect(), s = b.querySelector('span').getBoundingClientRect(), v = b.querySelector('svg').getBoundingClientRect(); return s.left >= r.left && s.right <= r.right && s.bottom <= r.bottom && v.bottom <= s.top + 0.5 && v.height > 18; })), 'every shape name fits its button');
    await page.locator('[data-color]').first().evaluate(e => { e.value = '#112233'; e.dispatchEvent(new Event('change', { bubbles: true })); }); ok((await saved()).layers.at(-1).color === '#112233', 'a sheet color changes from the list');
    { await page.locator('[data-item]').first().click(); const w = async () => +(await page.inputValue('#iW')), a = await w(); await page.click('#bigger'); const b = await w(); await page.click('#smaller'); ok(b > a * 1.08 && Math.abs(await w() - a) < 0.01, 'a shape gets bigger and smaller with a click'); }
    // Palettes and spacers.
    await pickDesign('fox');
    {
      const was = await saved(), colors = p => JSON.stringify(p.layers.map(l => l.color));
      await page.click('#palette'); await page.waitForFunction(() => document.querySelectorAll('dialog .pic svg').length === 10); await shot('palettes');
      await page.click('[data-palette=forest]'); const now = await saved();
      ok(now.layers[0].color === '#fbf8ec' && now.layers.at(-1).color === '#122b27' && now.layers.length === was.layers.length, 'a palette recolors every sheet');
      await page.keyboard.press('Control+z'); ok(colors(await saved()) === colors(was), 'undo brings the colors back');
      await page.selectOption('#spacers', 'fold');
      const [g] = await Promise.all([page.waitForEvent('popup'), page.click('#guide')]); await g.waitForSelector('section');
      const text = await g.textContent('body'); ok(/Fold the spacers/.test(text) && /folded-spacers-1\.svg/.test(text), 'folded spacers are in the instructions'); await g.close();
    }
    // A folded frame.
    await page.check('#ownFrame'); ok(/^#/.test((await saved()).frame) && await page.locator('#frameColor').count() === 1, 'a folded frame can be chosen'); await three('paper-frame'); await page.click('#tab2');
    { const [g] = await Promise.all([page.waitForEvent('popup'), page.click('#guide')]); await g.waitForSelector('section'); const text = await g.textContent('body'); ok(/Make the frame/.test(text) && /paper-frame\.svg/.test(text) && !/A frame at least/.test(text), 'the folded frame is in the instructions'); await g.close(); }
    // Several shapes at once.
    await page.click('#designs'); await page.click('[data-way=blank]');
    {
      const items = async () => (await saved()).layers.flatMap(l => l.items), n0 = (await items()).length, count = () => page.locator('.list li.on [data-item]').count();
      for (const s of ['star', 'heart', 'circle']) await page.click(`[data-shape=${s}]`);
      ok((await items()).length === n0 + 3, 'three shapes added');
      const cs = await page.locator('#canvas svg').boundingBox(), nudge = async (i, k, times) => { await page.locator('[data-item]').nth(i).click(); await page.locator('#canvas').click({ position: { x: 2, y: 2 }, trial: true }); await page.evaluate(() => document.activeElement.blur()); for (let a = 0; a < times; a++) await page.keyboard.press(`Shift+${k}`); };
      await nudge(0, 'ArrowLeft', 9); await nudge(1, 'ArrowRight', 8); await nudge(2, 'ArrowDown', 7);
      await page.keyboard.press('Control+a'); ok(await count() === n0 + 3 && /shapes selected/.test(await page.textContent('#right h2')), 'Ctrl+A selects everything on the sheet'); await shot('several');
      const a = await items(), box = await page.locator('#canvas .also').first().boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 23, box.y + box.height / 2 + 31, { steps: 4 }); await page.mouse.up();
      const b = await items(), d = b.map((x, i) => [x.x - a[i].x, x.y - a[i].y]); ok(Math.abs(d[0][1]) > 1 && d.every(q => Math.hypot(q[0] - d[0][0], q[1] - d[0][1]) < 1e-6), 'dragging one moves them all together'); ok(await count() === n0 + 3, 'they stay selected');
      await page.keyboard.press('Control+z'); ok(JSON.stringify(await items()) === JSON.stringify(a), 'one undo puts them all back');
      await page.click('[data-align=left]'); const left = (await items()).map(i => i.x - (Math.max(...i.rings.flat().map(q => q[0])) - Math.min(...i.rings.flat().map(q => q[0]))) / 2 * Math.abs(i.sx)); ok(left.every(v => Math.abs(v - left[0]) < 0.01), 'shapes line up on the left'); await page.keyboard.press('Control+z');
      const h = await page.locator('#canvas [data-handle=size]').last().boundingBox(), sx = (await items()).map(i => i.sx); await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down(); await page.mouse.move(h.x - 25, h.y - 25, { steps: 4 }); await page.mouse.up();
      const k = (await items()).map((i, n) => i.sx / sx[n]); ok(k[0] < 0.95 && k.every(v => Math.abs(v - k[0]) < 1e-6), 'the corner resizes them together'); await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); ok((await items()).length === 2 * (n0 + 3) && await count() === n0 + 3, 'copy and paste keeps the copies selected');
      await page.keyboard.press('Delete'); ok((await items()).length === n0 + 3, 'delete removes all selected shapes');
      await page.mouse.click(cs.x + cs.width / 2, cs.y + 3); await page.keyboard.press('Escape'); ok(await count() === 0, 'Escape selects nothing');
      await page.keyboard.down('Shift'); await page.mouse.move(cs.x + 3, cs.y + 3); await page.mouse.down(); await page.mouse.move(cs.x + cs.width - 3, cs.y + cs.height - 3, { steps: 4 }); await page.mouse.up(); await page.keyboard.up('Shift'); ok(await count() === n0 + 3, 'dragging a box selects what is inside');
      await page.locator('[data-item]').first().click({ modifiers: ['Shift'] }); ok(await count() === n0 + 2, 'Shift-click takes one out'); await page.locator('[data-item]').first().click(); ok(await count() === 1, 'a plain click picks one');
      await page.check('#several'); await page.locator('[data-item]').nth(1).click(); ok(await count() === 2, 'Select several works without a keyboard');
      await page.selectOption('#gKind', 'paper'); await page.click('#joinItems'); ok((await items()).length === n0 + 2 && await count() === 1, 'two shapes join into one'); await page.uncheck('#several');
    }
    // Image mode: mark a shape in a picture, print it in layers, then print a ready-made design.
    const pngFile = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#9ecfe8'; x.fillRect(0, 0, 900, 900); x.fillStyle = '#c33d52'; x.beginPath(); x.arc(450, 450, 200, 0, 7); x.fill(); return c.toDataURL().split(',')[1]; })), 'base64');
    const [pf] = await Promise.all([page.waitForEvent('filechooser'), page.click('#printPic')]); await pf.setFiles({ name: 'ball.png', mimeType: 'image/png', buffer: pngFile });
    await page.waitForSelector('#cv'); ok(await page.isDisabled('dialog #yes'), 'image mode waits until something is marked');
    const cb = await page.locator('#cv').boundingBox(), spot = a => [cb.x + cb.width * (0.5 + 0.27 * Math.cos(a)), cb.y + cb.height * (0.5 + 0.27 * Math.sin(a))];
    await page.check('[name=lv][value="2"]'); await page.mouse.move(...spot(0)); await page.mouse.down(); for (let a = 0.4; a < 6.4; a += 0.4) await page.mouse.move(...spot(a)); await page.mouse.up();
    await page.waitForSelector('dialog #yes:not([disabled])'); await shot('print-mark'); await page.click('dialog #yes');
    const printed = await saved(); ok(printed.layers.length === 4 && printed.layers.filter(l => l.photo).length === 3 && await page.locator('.issue.error').count() === 0, 'marked shapes become printed layers');
    await three('3d-print');
    const grab = async () => { const wait = page.waitForEvent('download'); await page.click('#export'); const d = await wait; await page.waitForSelector('dialog'); await page.keyboard.press('Escape'); return unzipSync(new Uint8Array(fs.readFileSync(await d.path()))); };
    let made = await grab(); const names = Object.keys(made), cut = made['03-cut-out-2.png'], dv = new DataView(cut.buffer, cut.byteOffset);
    ok(names.filter(n => /\.png$/.test(n)).length === 3 && names.includes('04-frame.svg'), 'export holds picture files and the frame');
    ok(Math.abs(dv.getUint32(16) / 300 - 3.53) < 0.12, 'printed pieces have their real size');
    await page.click('#tab2'); await pickDesign('fox'); await page.selectOption('#mode', 'print'); await page.click('#fitPrint');
    ok(await page.locator('.issue').count() === 0, 'one click makes printed sheets fit'); made = await grab();
    ok(Object.keys(made).filter(n => /\.png$/.test(n)).length === 5 && !Object.keys(made).some(n => /glue/.test(n)), 'any design can be printed, with nothing to glue on');
    fs.writeFileSync(path.join(out, 'fox-hill.png'), made['04-hill.png']);
    }
    await pickDesign('mountains');
    {
      const [proof] = await Promise.all([page.waitForEvent('popup'), page.click('#proof')]); await proof.waitForLoadState();
      const s = await proof.locator('section svg').first().boundingBox(), p = await saved();
      ok(Math.abs(s.width - (p.width - p.gap) * 96 / 25.4) < 1, 'the test print is at actual size');
      await proof.screenshot({ path: path.join(out, 'proof.png') }); await proof.pdf({ path: path.join(out, 'proof.pdf'), preferCSSPageSize: true }); await proof.close();
    }
    await page.click('#tabL'); await page.click('[data-setup=usb]');
    ok(await page.locator('.issue.error').count() === 1 && await page.isVisible('#makeFit'), 'lights that do not fit are explained'); await shot('lights');
    await page.click('#makeFit'); ok(await page.locator('.issue').count() === 0, 'one click makes the lights fit');
    await page.click('[data-setup=fairy]'); if (await page.isVisible('#makeFit')) await page.click('#makeFit');
    const pb = await page.locator('rect.part').boundingBox(), px0 = (await saved()).lights.parts[1].x;
    await page.mouse.move(pb.x + 20, pb.y + 20); await page.mouse.down(); await page.mouse.move(pb.x + 90, pb.y + 20, { steps: 4 }); await page.mouse.up();
    ok((await saved()).lights.parts[1].x > px0 + 5 && await page.isVisible('#partW'), 'parts can be moved and edited'); await shot('lights-fairy');
    await three('3d-fairy'); await page.fill('#spread', '0.6'); await three('3d-fairy-spread'); await page.fill('#spread', '0');
    await page.click('#tabL'); await page.click('[data-setup=usb]'); if (await page.isVisible('#makeFit')) await page.click('#makeFit'); await three('3d-usb');
    const [tab3] = await Promise.all([page.waitForEvent('popup'), page.click('#guide')]); await tab3.waitForSelector('section'); await tab3.setViewportSize({ width: 900, height: 1100 }); await tab3.screenshot({ path: path.join(out, 'guide-lights.png'), fullPage: true });
    ok(/Stay safe/.test(await tab3.textContent('body')) && /light-frame\.svg/.test(await tab3.textContent('body')), 'instructions cover the lights'); await tab3.close();
    await page.uncheck('#lit'); await page.click('#tab2');
    await page.click('#designs'); await page.click('[data-way=blank]');
    await page.click('[data-shape=star]');
    ok(await page.locator('.issue').count() === 0 && (await saved()).layers[0].items[0].kind === 'glue', 'a new shape works right away');
    await page.click('[data-layer] >> nth=0'); await page.click('[data-shape=circle]'); await page.selectOption('#iKind', 'paper'); await page.selectOption('#iLayer', { label: 'Front' });
    ok(await page.locator('.issue.error').count() === 1, 'floating star is flagged');
    const box = await page.locator('[data-hit]:not([data-sheet])').first().boundingBox();
    const before = (await saved()).layers.at(-1).items[0].x;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 5 }); await page.mouse.up();
    ok((await saved()).layers.at(-1).items[0].x > before + 5, 'dragging moves the shape');
    await shot('flagged');
    await page.click('[data-bridge]');
    ok(await page.locator('.issue').count() === 0, 'bridges fix it');
    await page.keyboard.press('Control+z');
    ok(await page.locator('.issue.error').count() === 1, 'undo works');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="document.title='x'"><style>.a{fill:none;stroke:#000}.b{fill:#ff0000}</style><script>parent.document.title='pwned'</script><defs><path id="k" d="M0 0H20V20H0Z"/></defs><g transform="translate(10 10)"><rect class="b" width="30" height="30" rx="4"/><use href="#k" x="40" fill="#0000ff"/></g><path class="a" d="M0 0L90 90"/></svg>`;
    const load = async () => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#import')]); await fc.setFiles({ name: 'art.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) }); await page.waitForFunction(() => /outline/.test(document.querySelector('#toast').textContent)); };
    await page.check('#byColor');
    const n = (await saved()).layers.length;
    await load();
    const p = await saved();
    ok(p.layers.length === n + 2 && p.layers.some(l => l.color === '#ff0000') && p.layers.some(l => l.color === '#0000ff'), 'import splits colors onto sheets and skips outlines');
    ok(await page.title() === 'Shadowstack', 'scripts inside an SVG do not run');

    await page.fill('#aiUrl', 'http://localhost:9'); await page.click('#connect');
    await page.waitForFunction(() => /Could not reach/.test(document.querySelector('#aiNote').textContent));
    ok(true, 'unreachable model server is explained');
    errors.splice(0, errors.length, ...errors.filter(e => !/ERR_|Failed to load resource/.test(e)));

    const choose = async (button, file) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(button)]); await fc.setFiles(file); };
    const ready = () => page.waitForFunction(() => { const b = document.querySelector('dialog #yes'); return b && !b.disabled; }, null, { timeout: 20000 });
    // Designs that already come in sheets: one SVG with layers, then a zip with the sheets side by side.
    {
      const g = (n, c, d) => `<g id="${n}" fill="${c}"><path d="${d}"/></g>`, svgOf = (w, x) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 140"><g>${x}</g></svg>`;
      const frameOf = b => `M0 0H100V140H0ZM${b} ${b}V${140 - b}H${100 - b}V${b}Z`;
      await choose('#layered', { name: 'my-design.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svgOf(100, g('Moon_sky', '#f4e4a0', 'M0 0H100V140H0Z') + g('Hills', '#4a7a6a', frameOf(9) + 'M5 90Q50 60 95 90V135H5Z') + g('Trees', '#1c2f2a', frameOf(7) + 'M5 120H95V135H5Z'))) });
      await page.waitForSelector('dialog #rev'); await shot('layers');
      const names = () => page.$$eval('dialog #sw li .grow', l => l.map(x => x.textContent));
      ok((await names()).join() === 'Trees,Hills,Moon sky', 'layers of an SVG become sheets with their names'); ok(/Every sheet holds together/.test(await page.textContent('dialog #pn')), 'the layered design holds together');
      await page.click('dialog #rev'); ok((await names())[0] === 'Moon sky', 'the order can be reversed'); await page.click('dialog #rev'); await page.click('dialog #yes');
      const p = await saved(); ok(p.layers.length === 3 && p.layers[0].solid && Math.abs((p.width - p.gap) / (p.height - p.gap) - 100 / 140) < 0.01, 'the frame takes the shape of the design');
      await page.selectOption('#frameSize', { label: '5 × 7 in' }); const q = await saved(); ok(Math.abs(q.width - 127) < 0.01 && Math.abs(q.height - 177.8) < 0.01, 'a frame size from a shop fits in one click');
      await page.click('#turn'); ok((await saved()).width > (await saved()).height, 'the frame can be turned'); for (let i = 0; i < 3; i++) await page.click('#undo');
      const zip = zipSync({ '1.svg': strToU8(svgOf(100, `<path fill="none" stroke="#f00" d="M0 0H100V140H0Z"/>`)), '2.svg': strToU8(svgOf(100, `<path fill="none" stroke="#f00" d="${frameOf(8)}"/>`)) });
      await choose('#layered', { name: 'cuts.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) }); await page.waitForSelector('dialog #rev'); ok((await names()).length === 2, 'a zip of cut lines opens as sheets'); await page.click('dialog #no');
      { const mine = await saved(); await choose('#layered', { name: 'mine.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({ '01-a.svg': strToU8(svgOf(100, '')), 'design.shadowstack.json': strToU8(JSON.stringify({ ...mine, name: 'From my zip' })) })) }); await page.waitForFunction(() => /From my zip/.test(document.querySelector('#toast').textContent)); ok((await saved()).name === 'From my zip', 'an exported zip opens as the full design'); await page.click('#undo'); }
      await choose('#layered', { name: 'one.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svgOf(100, '<path fill="#123456" d="M0 0H9V9Z"/>')) }); await page.waitForFunction(() => /only one sheet/.test(document.querySelector('#toast').textContent)); ok(true, 'a file with one sheet is explained');
    }
    // A flat drawing: face over head over background, with a gradient-free sun. Nothing in it is a full sheet yet.
    const flat = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#2b4a78"/><circle cx="150" cy="50" r="22" fill="#f6d365"/><circle cx="90" cy="120" r="60" fill="#d9793a"/><circle cx="90" cy="130" r="36" fill="#fff1dc"/><circle cx="76" cy="118" r="7" fill="#22201e"/><circle cx="104" cy="118" r="7" fill="#22201e"/></svg>`;
    await choose('#picture', { name: 'flat.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(flat) });
    await ready(); await shot('picture-flat');
    ok(await page.locator('#sw li').count() === 5 && await page.isChecked('#x') && !await page.isVisible('#a'), 'flat SVG gives one sheet per color with its exact shapes');
    await page.uncheck('#x'); await ready();
    ok(await page.isVisible('#a') && await page.locator('#sw li').count() === 5, 'an SVG can also be redrawn'); await page.check('#x'); await ready();
    await page.selectOption('#l', 'glue'); await ready();
    await page.click('#yes');
    const fp = await saved();
    ok(fp.layers.length === 5 && await page.locator('.issue.error').count() === 0, 'flat SVG becomes sound sheets');
    const sun = fp.layers.flatMap(l => l.items).filter(i => i.kind === 'glue').map(i => Math.max(...i.rings.flat().map(q => q[0])) * 2 / (fp.width - fp.gap - 2 * (fp.border - 1.5)) * 200);
    ok(sun.some(v => Math.abs(v - 44) < 0.1), 'shapes keep their exact size');
    await choose('#picture', { name: 'grad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 99 99"><linearGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient><rect width="99" height="99" fill="#fff"/><circle cx="50" cy="50" r="30" fill="url(#g)"/></svg>') });
    await ready(); ok(await page.isChecked('#x') && /one color/.test(await page.textContent('#why')) && await page.locator('#sw li').count() === 2, 'a gradient becomes one paper color'); await page.click('dialog #no');
    await choose('#picture', { name: 'text.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 99 99"><rect width="99" height="99" fill="#fff"/><text x="9" y="60" font-size="40" fill="#234">Hi</text></svg>') });
    await ready(); ok(await page.isDisabled('#x') && /has text/.test(await page.textContent('#why')), 'an SVG with text is redrawn, and says why'); await page.click('dialog #no');
    await choose('#picture', { name: 'many.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#8fc7e0"/>' + Array.from({ length: 2500 }, (_, i) => `<circle cx="${(i * 73.3) % 400}" cy="${(i * 131.7) % 400}" r="${3 + (i % 13)}" fill="${['#24424f', '#d9793a', '#f6d365', '#3f7d58'][i % 4]}"/>`).join('') + '</svg>') });
    const began = Date.now(); await ready(); ok(await page.isDisabled('#x') && Date.now() - began < 15000, `a very busy SVG is redrawn instead of hanging (${Date.now() - began} ms)`); await page.click('dialog #no');
    if (process.env.PHOTO) {
      await choose('#picture', process.env.PHOTO);
      const t = Date.now(); await ready(); console.log('photo took', Date.now() - t, 'ms:', await page.textContent('#pn'));
      await shot('picture-photo'); await page.click('#yes');
      ok(await page.locator('.issue.error').count() === 0, 'photo becomes sound sheets');
      console.log('issues:', await page.$$eval('.issue', x => x.map(e => e.textContent)));
      await three('photo-3d'); await page.click('#tab2');
    }
    await pickDesign('mountains');
    await page.click('[data-layer] >> nth=0'); await page.click('#text');
    await page.fill('#v', 'BOBA 2026'); await page.selectOption('#k', 'glue'); await page.selectOption('#k', 'hole');
    await ready(); await shot('text'); await page.click('#yes');
    const withText = async () => (await saved()).layers.flatMap(l => l.items).find(i => i.text), words = await withText();
    ok(words.text?.value === 'BOBA 2026' && words.kind === 'hole' && words.rings.length >= 8, 'text is added and stays editable');
    await page.click('#editText'); await page.fill('#v', 'OAK'); await ready(); await page.click('#yes');
    ok((await withText()).name === 'OAK', 'text can be changed');
    await page.setViewportSize({ width: 390, height: 800 });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits a phone screen');
    await page.goto(pathToFileURL(path.join(out, 'guide.html')).href); await page.setViewportSize({ width: 900, height: 1100 }); await page.screenshot({ path: path.join(out, 'guide.png'), fullPage: true });
  }
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); }
