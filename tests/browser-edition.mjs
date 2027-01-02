// The imported edition in Chromium: node tests/browser-edition.mjs [folder for screenshots]
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { root, temp, runReal, write, read, blankConfig } from './helpers.mjs';
import { start } from '../scripts/serve.mjs';
import { units } from '../scripts/model.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const shots = process.argv[2], dir = temp(); if (shots) mkdirSync(shots, { recursive: true });
const m = JSON.parse(read(`${root}/manifesto/manifesto.json`)), qs = JSON.parse(read(`${root}/questions/questions.json`));
const config = write(`${dir}/config.json`, JSON.stringify(blankConfig()));
const unbound = write(`${dir}/unbound.json`, JSON.stringify(qs.map(q => ({...q, verified_for_edition:null, discussion_url:null}))));
const built = runReal('build.mjs', ['--config', config, '--questions', unbound, '--out', `${dir}/dist`]); if (built.code) { console.log(built.text); process.exit(1); }
// The same site as it would be if the proposed paragraphs had been confirmed. Only for this test.
runReal('build.mjs', ['--config', config, '--questions', write(`${dir}/q.json`, JSON.stringify(qs.map((q) => ({ ...q, verified_for_edition: m.edition, discussion_url: null })))), '--out', `${dir}/bound`]);
const s1 = await start(0, `${dir}/dist`), s2 = await start(0, `${dir}/bound`), A = `http://127.0.0.1:${s1.address().port}`, Q = `http://127.0.0.1:${s2.address().port}`;
const browser = await chromium.launch(); let failed = 0;
const ok = (name, good, extra = '') => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${good ? '' : ` ${extra}`}`); };
const open = async (url, o = {}, before) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', deviceScaleFactor: shots ? 2 : 1, ...o }); await ctx.route(u => !u.href.startsWith("http://127.0.0.1:") && !/^(data|blob|file):/.test(u.href), r => r.abort()); if (before) await before(ctx);
  const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (x) => x.type() === 'error' && p.errors.push(x.text()));
  p.on('request', (r) => { if (!/^(data|blob|file):/.test(r.url()) && !r.url().startsWith('http://127.0.0.1')) p.errors.push(`outside: ${r.url()}`); });
  await p.goto(url); return p;
};
const phone = (width, height = 800) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });
const CLIP = { permissions: ['clipboard-read', 'clipboard-write'] }, clip = (p) => p.evaluate(() => navigator.clipboard.readText());
const noScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const top = (p, id) => p.evaluate((i) => document.getElementById(i).getBoundingClientRect().top, id);
const now = async (p) => (await p.textContent('.now')).trim();
const pause = (p, ms = 150) => p.waitForTimeout(ms);
const shot = (p, name, o = {}) => shots && p.evaluate(() => document.fonts.ready).then(() => p.screenshot({ path: `${shots}/${name}.png`, ...o }));
const contrast = (p) => p.evaluate(() => {
  const rgb = (c) => c.match(/[\d.]+/g).map(Number), lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const back = (e) => { for (; e; e = e.parentElement) { const b = rgb(getComputedStyle(e).backgroundColor); if (b.length < 4 || b[3] > 0) return b; } return [255, 255, 255]; };
  return [...document.body.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && e.checkVisibility({ checkVisibilityCSS: true })).map((e) => { const a = lum(rgb(getComputedStyle(e).color)), b = lum(back(e)); return [`${e.tagName}.${e.className}`, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)]; }).filter((x) => x[1] < 4.5).map(String);
});

for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1366, 768], [1920, 958]]) {
  const mobile = width < 800, p = await open(A, { ...(mobile ? phone(width, height) : { viewport: { width, height } }), ...CLIP });
  const low = await p.evaluate(() => Math.max(...[...document.querySelectorAll('.hero .big,.hero .btn,.hint,.hero summary')].map((e) => e.getBoundingClientRect().bottom)));
  ok(`home ${width}×${height}: title, reading, prompt and download are in the first view`, low < height && (await p.textContent('.hero .big')) === m.title && (await p.locator('.hero .btn').count()) === 3, String(low));
  await shot(p, `home-${width}`);
  await p.click('.hero [data-copy-from]'); ok(`home ${width}: one action copies the prompt with the edition and the last line`, (await clip(p)).includes(`End of edition ${m.edition}.`) && !/test prompt|sample/i.test(await clip(p)));
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.hero a[download]')]); ok(`home ${width}: one action downloads the offline book`, readFileSync(await dl.path()).equals(readFileSync(`${dir}/dist/downloads/manifesto.html`)));
  const bad = []; for (const path of ['/', '/manifesto', '/agents']) {
    await p.goto(A + path); if (!(await noScroll(p))) bad.push(`${path} scrolls`);
    const c = await contrast(p); if (c.length) bad.push(path, ...c.slice(0, 3));
    const levels = await p.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4')].map((h) => +h.tagName[1])); if (levels[0] !== 1 || levels.filter((l) => l === 1).length > 1 || levels.some((l, i) => i && l > levels[i - 1] + 1)) bad.push(`${path} headings`);
    if (path !== '/') await shot(p, `${path.slice(1)}-${width}`);
    await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); if (!(await noScroll(p))) bad.push(`${path} scrolls at 200%`); if (path === '/manifesto' && width === 390) await shot(p, 'manifesto-390-text-200');
  }
  ok(`${width}: no sideways scroll, also at 200%, AA contrast, heading order, no errors`, !bad.length && !p.errors.length, [...bad, ...p.errors].join('; '));
  await p.context().close();
}
for (const o of [{ viewport: { width: 1440, height: 900 } }, phone(390, 844)]) { // Addresses, chapters, history
  const w = o.viewport.width, p = await open(`${A}/manifesto`, o), wrong = [];
  ok(`${w}: the first paragraph starts in the first view or just below it`, (await top(p, 'p1-1')) < o.viewport.height * 1.35, String(await top(p, 'p1-1')));
  const ids = ['toc', ...m.parts.map((x) => x.id), ...m.chapters.map((c) => c.id), ...units({ ...m, signature: [] }).map((u) => u.id), 'after-reading', 'after-reading-title', 'need-to-develop', 'limits-of-care'];
  for (const id of ids) { const y = await p.evaluate((i) => new Promise((done) => { location.hash = i; setTimeout(() => done(document.getElementById(i).getBoundingClientRect().top), 12); }), id); if (!(y >= -2 && y < o.viewport.height - 20)) wrong.push(`${id} ${Math.round(y)}`); }
  ok(`${w}: all ${ids.length} addresses of the source lead to their place`, ids.length === 275 && !wrong.length, wrong.slice(0, 8).join());
  await p.goto('about:blank'); await p.goto(`${A}/manifesto#p10-10`); await pause(p);
  ok(`${w}: a deep link opens at its paragraph, and the strip names chapter XI`, (await top(p, 'p10-10')) > 0 && (await top(p, 'p10-10')) < 260 && /^XI\. /.test(await now(p)), `${await top(p, 'p10-10')} ${await now(p)}`);
  await shot(p, `deep-link-p10-10-${w}`);
  await p.click('#ch10 .next a'); await pause(p); const next = await now(p); await p.goBack(); await pause(p);
  ok(`${w}: next chapter and Back`, /^XII\. /.test(next) && (await p.evaluate(() => location.hash)) === '#p10-10' && /^XI\. /.test(await now(p)), `${next} ${await now(p)}`);
  if (w < 800) {
    await p.tap('.toc summary'); await pause(p); ok(`${w}: the contents open from the strip with parts and numbered chapters`, (await p.isVisible('.toc a[href="#part1"]')) && (await p.isVisible('.toc a[href="#ch-utro"]')) && (await p.locator('.toc .parts ol a:not(.chapter-page-link)').count()) === 21); await shot(p, 'contents-390');
    await p.tap('.toc a[href="#ch-utro"]'); await pause(p); ok(`${w}: and lead to the chapter`, /^XX\. /.test(await now(p)) && !(await p.isVisible('.toc a[href="#part1"]')), await now(p));
    const strip = await p.evaluate(() => { const s = document.querySelector('.toc summary'), n = document.querySelector('.now'); return [s.offsetHeight, n.getBoundingClientRect().right <= innerWidth]; }); ok(`${w}: the strip stays one line high`, strip[0] < 70 && strip[1], strip.join());
  }
  await p.goto(`${A}/manifesto#p17-13`); await pause(p); await shot(p, `end-${w}`);
  const end = await p.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect(), q = document.querySelector('#need-to-develop'), last = document.querySelector('#p17-13 [data-unit]'), css = (e) => getComputedStyle(e); return { order: y('#p17-13').bottom <= y('#sig-1').top && y('#sig-1').bottom < y('#after-reading').top && y('#limits-of-care').bottom < y('#ui-end').top, gap: y('#after-reading').top - y('#sig-1').bottom, line: css(document.querySelector('#after-reading')).borderTopWidth, size: css(q).fontSize === css(last).fontSize, controls: document.querySelectorAll('#after-reading button,#after-reading a:not([data-history])').length, history: [...document.querySelectorAll('#after-reading a[data-history]')].map(a => [a.getAttribute('href'), a.getAttribute('aria-label')]) }; });
  ok(`${w}: signature, a pause, a thin line, two questions at text size, only the actual revised question links to history`, end.order && end.gap > 80 && end.line === '1px' && end.size && !end.controls && JSON.stringify(end.history) === JSON.stringify([['/evolution/limits-of-care-question','History of paragraph limits-of-care']]), JSON.stringify(end));
  ok(`${w}: the questions are not announced in the contents or found as paragraphs`, !/after reading/i.test(await p.textContent('.toc')) && !(await p.$('#after-reading [data-para]')));
  await p.evaluate(() => { location.hash = 'after-reading'; }); await pause(p); if (w < 800) ok(`${w}: below the book the strip names no chapter`, (await now(p)) === '', await now(p)); await shot(p, `questions-${w}`);
  ok(`${w}: no errors`, !p.errors.length, p.errors.join()); await p.context().close();
}
{ // Large text, light theme, a saved place, keyboard, draft
  const p = await open(`${A}/manifesto`, { viewport: { width: 1440, height: 900 }, ...CLIP });
  await p.click('[data-set=theme]'); ok('light: AA contrast in the whole book', !(await contrast(p)).length, String(await contrast(p))); await shot(p, 'manifesto-light');
  await p.evaluate(() => { location.hash = 'after-reading'; }); await pause(p); await shot(p, 'questions-light');
  await p.evaluate(() => { location.hash = 'p14-13d'; }); await pause(p); const y = await top(p, 'p14-13d'); const box = await p.locator('[data-set=bigger]').boundingBox(); for (let i = 0; i < 2; i++) await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2); /* a raw click: page.click() scrolls sticky elements by itself */ ok('the largest text keeps the place and fits', Math.abs((await top(p, 'p14-13d')) - y) < 4 && (await noScroll(p)));
  await p.focus('#p14-13d .opt'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await pause(p, 60); ok('keyboard: a paragraph link is copied', (await clip(p)).endsWith(`/manifesto?edition=${m.edition}#p14-13d`), await clip(p));
  await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); const shown = []; for (const k of ['question', 'objection', 'evidence']) { await p.check(`input[value=${k}]`); await p.click('dialog >> text=Copy draft'); const t = await clip(p); shown.push(t.includes(`Edition: ${m.edition}`) && t.includes('Paragraph: p14-13d') && !/https?:\/\/github/.test(t)); } await shot(p, 'draft');
  ok('three drafts carry the edition and the paragraph, and are only copied', shown.every(Boolean) && !(await p.isVisible('dialog >> text=Open GitHub')) && !p.errors.length, shown.join() + p.errors.join()); await p.keyboard.press('Escape');
  await p.fill('#ui-find', 'telescope'); ok('search works in the whole book', (await p.locator('.hits a').count()) >= 2); await p.context().close();
}
{ // Five open questions, if the proposed paragraphs are confirmed
  const p = await open(A); ok('links to passages stay hidden until they are confirmed', !(await p.locator('text=Read the passage').count())); await p.goto(Q);
  const wrong = []; for (const q of qs) { await p.goto(`${Q}/#${q.id}`); await pause(p, 250); await p.click(`#${q.id} >> text=Read the passage`); await p.waitForFunction(id => { const t = document.getElementById(id); if (!t) return false; const y = t.getBoundingClientRect().top; return y >= 0 && y <= 300; }, q.passage_id, { timeout: 2000 }).catch(() => {}); const y = await top(p, q.passage_id); if (!p.url().endsWith(`#${q.passage_id}`) || y < 0 || y > 300) wrong.push(`${q.id} ${p.url()} ${y}`); }
  ok('once confirmed, each of the five questions opens its own paragraph', !wrong.length, wrong.join()); await p.context().close();
}
{ // Without JavaScript
  const p = await open(`${A}/manifesto`, { javaScriptEnabled: false, ...phone(390) });
  ok('no JavaScript: book, contents, signature and questions are there', (await p.isVisible('#p17-13')) && (await p.isVisible('.toc a[href="#ch17"]')) && (await p.isVisible('#sig-1')) && (await p.isVisible('#limits-of-care'))); await p.context().close();
}
{ // Print and the offline file
  copyFileSync(`${dir}/dist/downloads/manifesto.html`, `${dir}/alone.html`);
  const p = await open(`file://${dir}/alone.html`, { offline: true, viewport: { width: 1440, height: 900 } });
  await p.click('.toc a[href="#ch14"]'); await pause(p); ok('offline: contents, fonts and both questions work from disk, without requests', (await top(p, 'ch14')) < 200 && (await p.isVisible('#limits-of-care')) && !p.errors.length, p.errors.join()); await shot(p, 'offline');
  for (const [name, url] of [['site', `${A}/manifesto`], ['offline file', `file://${dir}/alone.html`]]) { const x = await open(url); await x.emulateMedia({ media: 'print' }); ok(`print from the ${name}: signature and questions stay, controls go`, (await x.isVisible('#sig-1')) && (await x.isVisible('#need-to-develop')) && (await x.isVisible('#limits-of-care')) && !(await x.isVisible('.bar')) && !(await x.isVisible('.tocbar')) && !(await x.isVisible('.opt')) && !(await x.isVisible('.next'))); if (shots) await x.pdf({ path: `${shots}/print-${name.split(' ')[0]}.pdf`, format: 'A4' }); await x.context().close(); }
  await p.context().close();
}
await browser.close(); s1.close(); s2.close();
console.log(failed ? `${failed} checks failed` : 'All browser checks for the edition passed'); process.exit(failed ? 1 : 0);
