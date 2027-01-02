// npm run test:browser, or node tests/browser.mjs [folder for screenshots] for this part alone. It uses test texts. Playwright is not a dependency of this project.
import { createRequire } from 'node:module';
import { mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { root, temp, run, read, write, longText, blankQuestions, blankConfig } from './helpers.mjs';
import { start } from '../scripts/serve.mjs';
import { readQr } from '../scripts/qr.mjs';
const need = createRequire(import.meta.url), { chromium } = need('playwright');
// A second, independent QR reader. Optional and not a dependency: NODE_PATH=folder/node_modules npm run test:browser
let jsQR = null; try { jsQR = need('jsqr'); jsQR = jsQR.default || jsQR; } catch { console.log('note jsqr is not installed: QR codes are read only by scripts/qr.mjs'); }

const shots = process.argv[2]; if (shots) mkdirSync(shots, { recursive: true });
const dir = temp();
run('build.mjs', ['--out', `${dir}/dist`]);
run('import.mjs', [write(`${dir}/big.html`, longText(17, 13)), '--edition', 'long', '--out', `${dir}/big.json`]);
run('build.mjs', ['--manuscript', `${dir}/big.json`, '--out', `${dir}/big`]);
run('import.mjs', [write(`${dir}/big2.html`, longText(17, 13).replace(/<p id="p16-13">.*?<\/p>/, '<p id="p16-14">A replacement for the last paragraph.</p>')), '--edition', 'long-2', '--out', `${dir}/big2.json`]);
run('build.mjs', ['--manuscript', `${dir}/big2.json`, '--out', `${dir}/big2`]);
const gh = 'https://github.com/example-org/example-repo', cfg = blankConfig(), qs = blankQuestions();
cfg.github.objections = `${gh}/discussions/new?category=objections`; Object.assign(qs[1], { passage_id: 'p1-3', verified_for_edition: 'sample-1' });
run('build.mjs', ['--config', write(`${dir}/c.json`, JSON.stringify(cfg)), '--questions', write(`${dir}/q.json`, JSON.stringify(qs)), '--out', `${dir}/part`]);
const bare = write(`${dir}/bare.json`, JSON.stringify({ ...JSON.parse(read(`${root}/vercel.json`)), redirects: [] })); // These builds have an edition of their own and no records, so the reader itself says that the link names another edition.
const s1 = await start(0, `${dir}/dist`), s2 = await start(0, `${dir}/big`, bare);
const s3 = await start(0, `${dir}/big2`, bare), s4 = await start(0, `${dir}/part`), C = `http://127.0.0.1:${s3.address().port}`, P = `http://127.0.0.1:${s4.address().port}`;
const A = `http://127.0.0.1:${s1.address().port}`, B = `http://127.0.0.1:${s2.address().port}`;
const browser = await chromium.launch();
let failed = 0;
const ok = (name, good, extra = '') => { if (!good) failed++; console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${good ? '' : ` ${extra}`}`); };
const open = async (url, o = {}, before) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...o }); await ctx.route(u => !u.href.startsWith("http://127.0.0.1:") && !/^(data|blob|file):/.test(u.href), r => r.abort()); if (before) await before(ctx);
  const page = await ctx.newPage(); page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  page.outside = []; page.on('request', (r) => { if (!/^(data|blob|file):/.test(r.url()) && !r.url().startsWith('http://127.0.0.1')) page.outside.push(r.url()); });
  await page.goto(url); return page;
};
const noScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const top = (p, id) => p.evaluate((i) => document.getElementById(i).getBoundingClientRect().top, id);

// Contrast of every visible text element against its background.
const contrast = (p) => p.evaluate(() => {
  const rgb = (c) => c.match(/[\d.]+/g).map(Number), lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const back = (e) => { for (; e; e = e.parentElement) { const b = rgb(getComputedStyle(e).backgroundColor); if (b.length < 4 || b[3] > 0) return b; } return [255, 255, 255]; };
  const bad = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || !e.checkVisibility({ checkVisibilityCSS: true })) continue;
    const a = lum(rgb(getComputedStyle(e).color)), b = lum(back(e)), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (r < 4.5) bad.push(`${e.tagName}.${e.className} ${r.toFixed(2)}`);
  }
  return bad;
});

for (const width of [360, 390, 768, 1440]) for (const path of ['/', '/manifesto', '/agents', '/participate', '/contributing', '/governance', '/rights', '/support', '/how-it-was-created']) {
  const p = await open(A + path, { viewport: { width, height: width < 700 ? 800 : 900 }, hasTouch: width < 800, isMobile: width < 800, deviceScaleFactor: shots ? 2 : 1 });
  const cut = await p.evaluate(() => [...document.querySelectorAll('h1,h2,h3')].filter((h) => h.checkVisibility() && (h.scrollWidth > h.clientWidth + 1 || h.getBoundingClientRect().right > innerWidth + 1)).map((h) => h.textContent));
  const levels = await p.evaluate(() => [...document.querySelectorAll('h1,h2,h3')].map((h) => +h.tagName[1]));
  const order = levels[0] === 1 && levels.filter((l) => l === 1).length === 1 && levels.every((l, i) => !i || l <= levels[i - 1] + 1);
  ok(`${path} at ${width}px: no sideways scroll, no cut headings, heading order`, (await noScroll(p)) && !cut.length && order, `${cut} ${levels}`);
  const bad = await contrast(p);
  ok(`${path} at ${width}px: contrast AA, no errors, no outside requests`, !bad.length && !p.errors.length && !p.outside.length, [...bad, ...p.errors, ...p.outside].join('; '));
  if (shots && (width === 390 || width === 1440)) {
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${shots}/${path === '/' ? 'home' : path.slice(1)}-${width === 390 ? 'phone' : 'desktop'}.png`, fullPage: ['/rights', '/participate', '/governance', '/how-it-was-created'].includes(path) });
    if (path === '/') await p.screenshot({ path: `${shots}/home-${width === 390 ? 'phone' : 'desktop'}-full.png`, fullPage: true });
  }
  await p.addStyleTag({ content: '' }).catch(() => {});
  await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  ok(`${path} at ${width}px with text at 200%: no sideways scroll`, await noScroll(p), String(await p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => e.tagName + '.' + e.className))));
  await p.context().close();
}

const CLIP = { permissions: ['clipboard-read', 'clipboard-write'] }, clip = (p) => p.evaluate(() => navigator.clipboard.readText());
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const DENY = (c) => c.addInitScript(() => {
  Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } });
});
for (const [width, height] of [[390, 844], [360, 800], [1366, 768], [1920, 958]]) { // First view
  const mobile = width < 700, p = await open(A, { ...CLIP, viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
  const low = await p.evaluate(() => Math.max(...[...document.querySelectorAll('.ask,.hero .btn,.hint,.hero summary')].map((e) => e.getBoundingClientRect().bottom)));
  ok(`home ${width}×${height}: question, both actions, the file and Show prompt are in the first view`, low < height, String(low));
  const h = await p.evaluate(() => document.querySelector('.hero').offsetHeight);
  await p.click('.hero [data-copy-from]'); const t = await clip(p), shown = await p.textContent('#ui-task-read');
  ok(`home ${width}: one action copies the whole first prompt, without scrolling or moving anything`, t === shown.trim() && (await p.textContent('.said')) === 'Copied. Paste it into your AI chat.' && (await p.evaluate(() => scrollY)) === 0 && (await p.evaluate(() => document.querySelector('.hero').offsetHeight)) === h);
  await p.click('.hero .btn'); ok(`home ${width}: one action opens the text`, p.url() === `${A}/manifesto`);
  if (mobile) { await p.goto(A); const y = await p.evaluate(() => document.querySelector('#questions').getBoundingClientRect().top); ok(`home ${width}: open questions are nearer than 3465 px`, y < 2000, String(y)); }
  await p.goto(`${A}/agents`);
  const last = await p.evaluate(() => Math.max(...[...document.querySelectorAll('.tasks .btn')].map((e) => e.getBoundingClientRect().bottom)));
  ok(`agents ${width}×${height}: three prompts are in the first view, above the table`, last < height && (await p.evaluate(() => !document.querySelector('.tech').open)), String(last));
  const ph = await p.evaluate(() => document.querySelector('.tasks').offsetHeight), texts = [];
  for (const id of ['read', 'challenge', 'alternative']) for (let k = 0; k < 2; k++) { await p.click(`#${id} .btn`); texts.push((await clip(p)) === (await p.textContent(`#ui-task-${id}`)).trim()); }
  ok(`agents ${width}: each button copies its own prompt, also twice, without moving the page`, texts.every(Boolean) && (await p.textContent('#alternative .btn')) === 'Copied' && (await p.evaluate(() => document.querySelector('.tasks').offsetHeight)) === ph && (await p.evaluate(() => scrollY)) === 0);
  if (width === 390) {
    ok('agents: buttons have different names', (await p.evaluate(() => new Set([...document.querySelectorAll('.tasks .btn')].map((b) => b.getAttribute('aria-label'))).size)) === 3);
    for (const id of ['challenge', 'respond']) { await p.goto('about:blank'); await p.goto(`${A}/agents#${id}`); await p.waitForTimeout(600); const y = await top(p, id); ok(`agents: #${id} leads to its place`, y >= 0 && y < 844, String(y)); }
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.hint a')]); ok('agents: the sample downloads', dl.suggestedFilename() === 'manifesto-sample.md');
    await p.goto(`${A}/#third`); await p.waitForTimeout(700); ok('a link to a folded question opens it', await p.isVisible('#third h3'));
  }
  await p.context().close();
}
{ // Long text: chapters, links, notes, search, drafts
  const p = await open(`${B}/manifesto`, { viewport: { width: 1440, height: 900 }, ...CLIP });
  await p.click('.toc a[href="#ch9"]'); await p.waitForTimeout(150);
  const barH = await p.evaluate(() => document.querySelector('.bar').offsetHeight), y = await top(p, 'ch9');
  ok('contents lead to the chapter, clear of the header', y >= barH - 1 && y < 200, `${y} ${barH}`);
  ok('the current chapter is marked', (await p.getAttribute('.toc a[href="#ch9"]', 'aria-current')) === 'true' && (await p.locator('.toc [aria-current]').count()) === 1);
  await p.click('#ch9 .next a'); await p.waitForTimeout(150); ok('next chapter is one click away', (await top(p, 'ch10')) < 200 && (await p.getAttribute('.toc a[href="#ch10"]', 'aria-current')) === 'true');
  await p.goBack(); await p.waitForTimeout(150); ok('Back returns to the chapter before', (await p.evaluate(() => location.hash)) === '#ch9');
  await p.click('.toc a[href="#ch1"]'); await p.waitForTimeout(100); await p.click('#p1-2 sup a'); await p.waitForTimeout(100);
  const ny = await p.evaluate(() => document.querySelector('#n1 p').getBoundingClientRect()); await p.click('#n1 [aria-label="Back to the text"]'); await p.waitForTimeout(100);
  ok('a note opens and leads back to its place', ny.top > 0 && ny.bottom < 900 && (await top(p, 'p1-2')) < 250 && (await top(p, 'p1-2')) > -40, `${ny.top} ${await top(p, 'p1-2')}`);
  await p.fill('#ui-find', '17.13 '); await p.click('.hits a'); await p.waitForTimeout(100); ok('search finds the last paragraph', (await p.evaluate(() => location.hash)) === '#p17-13' && (await p.evaluate(() => { const b = document.getElementById('p17-13').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })));
  await p.fill('#ui-find', ''); ok('clearing the search brings the contents back', await p.isVisible('.toc a[href="#ch2"]'));
  await p.evaluate(() => history.replaceState(null, '', '?_secret=1')); await p.click('#p3-2 .opt'); await p.click('#p3-2 [data-act=link]');
  const link = await clip(p); ok('a copied link has the paragraph and edition, and nothing else from the address', link === `${B}/manifesto?edition=long#p3-2`, link);
  const q = await p.context().newPage(); await q.goto(link); await q.waitForTimeout(100);
  const qy = await top(q, 'p3-2'); ok('the link opens at that paragraph in another window', qy >= barH - 1 && qy < 200 && !(await q.$('.say')), String(qy)); await q.close();
  const before = await p.evaluate(() => scrollY);
  await p.click('#p3-2 [data-act=draft]');
  const quote = await p.textContent('dialog blockquote');
  ok('the dialog shows the chosen words and can show all of them', quote.startsWith('3.2 ') && !/Options|p3-2/.test(quote) && (await p.isVisible('text=Show the whole paragraph')));
  await p.click('dialog .copy, dialog >> text=Copy draft'); let t = await clip(p);
  ok('a question can be copied with the quote, and asks for no counterexample', ['Question', 'Edition: long', 'Paragraph: p3-2', `“${quote}”`].every((x) => t.includes(x)) && !/Counter|fails|change/.test(t) && !t.includes('3.3'), t);
  await p.check('input[value=evidence]'); await p.fill('#ui-f-claim', 'Claim words'); await p.fill('#ui-f-help', 'A log'); await p.click('dialog >> text=Copy draft'); t = await clip(p);
  ok('evidence has its two questions', /Which claim needs support\?\nClaim words/.test(t) && /What evidence would help you decide\?\nA log/.test(t) && !/fails/.test(t), t);
  await p.check('input[value=objection]'); await p.fill('#ui-f-why', 'It assumes its own answer'); await p.uncheck('dialog input[type=checkbox]'); await p.click('dialog >> text=Copy draft'); t = await clip(p);
  ok('an objection needs only what is wrong, and leaves out empty lines and the quote', /What is wrong with it\?\nIt assumes its own answer$/.test(t) && !/Quote|fails|Suggested|optional|Who did|emerged/.test(t), t);
  await p.click('.extra summary'); await p.selectOption('#ui-f-origin', 'Human and AI'); await p.click('dialog >> text=Copy draft'); t = await clip(p);
  ok('the two voluntary questions are empty until someone answers them', /Who did the idea or the text come from\?\nHuman and AI$/.test(t) && !/emerged/.test(t), t);
  await p.selectOption('#ui-f-origin', ''); await p.click('dialog >> text=Copy draft'); t = await clip(p); ok('and an answer can be taken back', !/Who did/.test(t), t);
  await p.click('dialog >> text="Close"'); await p.waitForTimeout(50);
  ok('a copied draft closes at once, back to the same place and button', !(await p.$('dialog')) && Math.abs((await p.evaluate(() => scrollY)) - before) < 3 && (await p.evaluate(() => document.activeElement.dataset.act)) === 'draft');
  await p.click('#p3-2 [data-act=draft]'); await p.fill('#ui-f-question', 'PRIVATEWORDS'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  ok('Escape does not lose a draft that was not copied', (await p.isVisible('.ask-close')) && (await p.inputValue('#ui-f-question')) === 'PRIVATEWORDS');
  await p.click('text=Keep writing'); ok('the person can keep writing', (await p.evaluate(() => document.activeElement.id)) === 'ui-f-question');
  await p.click('dialog >> text="Close"'); await p.click('text=Copy and close'); await p.waitForTimeout(50); ok('or copy and close', !(await p.$('dialog')) && (await clip(p)).includes('PRIVATEWORDS'));
  await p.click('#p3-2 [data-act=draft]'); await p.fill('#ui-f-question', 'x'); await p.click('dialog >> text="Close"'); await p.click('text=Discard draft'); await p.waitForTimeout(50); ok('or discard it', !(await p.$('dialog')));
  await p.click('#p3-2 [data-act=draft]'); await p.keyboard.press('Escape'); await p.waitForTimeout(50); ok('an empty draft closes without a question', !(await p.$('dialog')));
  ok('a draft causes no requests and is not stored', !p.outside.length && !(await p.evaluate(() => JSON.stringify(localStorage))).includes('PRIVATEWORDS'));
  await p.mouse.move(600, 500); await p.mouse.wheel(0, 20000); await p.waitForTimeout(600);
  const place = await p.evaluate(() => JSON.parse(localStorage.getItem('mh-place-long')));
  const r = await p.context().newPage(); await r.goto(`${B}/manifesto`); await r.waitForTimeout(150);
  const over = () => r.evaluate((id) => { const a = document.querySelector('.say')?.getBoundingClientRect(), b = document.getElementById(id).getBoundingClientRect(); return !a || a.bottom <= b.top + 1; }, place);
  const ry = await top(r, place); ok(`reading resumes at the saved paragraph (${place}), the message covers nothing`, place !== 'p1-1' && ry > 0 && ry < 400 && (await over()), String(ry));
  await r.click('[data-set=reset]'); ok('Reset view keeps the place', (await r.evaluate(() => localStorage.getItem('mh-place-long'))) !== null);
  await r.goto('about:blank'); await r.goto(`${B}/manifesto#p2-2`); await r.waitForTimeout(150);
  ok('an outside link wins over the saved place', (await top(r, 'p2-2')) < 250 && (await top(r, 'p2-2')) > 0 && !(await r.$('.say')));
  ok('the saved place waits in Contents', (await r.textContent('.place')).includes(place)); await r.click('[data-place=go]'); ok('and is one click away', (await top(r, place)) < 250 && (await top(r, place)) > 0);
  await r.click('[data-place=forget]'); await r.mouse.move(600, 500); await r.mouse.wheel(0, -3000); await r.waitForTimeout(500); ok('Forget my place removes it and keeps it off', (await r.evaluate(() => localStorage.getItem('mh-place-long'))) === null);
  await p.context().close();
}
{ // Another edition, unknown ids
  const old = await open(`${C}/manifesto?edition=long#p3-2`, { viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true }, (c) => c.addInitScript(() => { if (location.protocol === 'http:') localStorage.setItem('mh-place-long', '"p5-5"'); }));
  await old.waitForTimeout(150); ok('a link from another edition says so, and shows the paragraph', (await old.textContent('.say')).includes('made for edition long') && (await top(old, 'p3-2')) < 600 && (await top(old, 'p3-2')) > 0, String(await top(old, 'p3-2')));
  ok('a place saved in another edition is not used', !(await old.isVisible('.place')) && !(await old.textContent('.place')).includes('p5-5'));
  await old.goto('about:blank'); await old.goto(`${C}/manifesto?edition=long#p16-13`); await old.waitForTimeout(150);
  ok('a removed paragraph is not replaced by the start of the text in silence', (await old.textContent('.say')).includes('“p16-13” is not in edition long-2') && (await old.isVisible('.say')));
  await old.click('.say >> text=Search the text'); ok('and search is offered', (await old.evaluate(() => document.activeElement.id)) === 'ui-find');
  await old.goto(`${C}/manifesto`); await old.evaluate(() => { location.hash = '%E0%A4%A'; }); await old.waitForTimeout(100); ok('a malformed fragment is explained too', (await old.isVisible('.say')) && !old.errors.length, old.errors.join());
  await old.context().close();
}
{ // Keyboard
  const p = await open(`${A}/manifesto`, { viewport: { width: 1440, height: 900 } });
  await p.keyboard.press('Tab'); ok('keyboard: skip link comes first and is visible', await p.evaluate(() => document.activeElement.className === 'skip' && document.activeElement.getBoundingClientRect().left >= 0));
  let ring = true, seen = [];
  for (let i = 0; i < 20; i++) { await p.keyboard.press('Tab'); seen.push(await p.evaluate(() => document.activeElement.dataset.act || document.activeElement.className || document.activeElement.tagName)); ring &&= await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle === 'solid'); }
  ok('keyboard: Options are reachable, focus is visible', ring && seen.join().includes('pid,options'), seen.join());
  await p.focus('#p1-3 .opt'); await p.keyboard.press('Enter'); ok('keyboard: Options say that they are open', (await p.getAttribute('#p1-3 .opt', 'aria-expanded')) === 'true');
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); ok('keyboard: draft opens', await p.isVisible('dialog'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(100); ok('keyboard: Escape closes it and returns focus', !(await p.$('dialog')) && (await p.evaluate(() => document.activeElement.dataset.act)) === 'draft');
  await p.context().close();
}
{ // Touch
  const p = await open(`${B}/manifesto`, PHONE);
  await p.evaluate(() => document.getElementById('p5-5').scrollIntoView()); await p.waitForTimeout(150);
  ok('touch: the strip names the chapter', (await p.textContent('.now')) === '5 of 17: Test chapter 5', await p.textContent('.now'));
  const y = await p.evaluate(() => scrollY);
  // A raw tap: page.tap() scrolls sticky elements by itself before it taps.
  const sb = await p.evaluate(() => { const r = document.querySelector('.toc summary').getBoundingClientRect(); return [r.x + 40, r.y + r.height / 2]; });
  await p.touchscreen.tap(...sb); await p.waitForTimeout(100); const y2 = await p.evaluate(() => scrollY); ok('touch: contents open without losing the place', (await p.isVisible('.toc a[href="#ch2"]')) && Math.abs(y2 - y) < 2, `${y} ${y2}`);
  await p.tap('.toc a[href="#ch2"]'); await p.waitForTimeout(150);
  const cy = await top(p, 'ch2'), strip = await p.evaluate(() => document.querySelector('.tocbar').getBoundingClientRect().bottom);
  ok('touch: contents close and the chapter is clear of the strip', !(await p.isVisible('.toc a[href="#ch2"]')) && cy >= strip - 1 && cy < 250, `${cy} ${strip}`);
  const size = await p.evaluate(() => { const r = document.querySelector('#p2-2 .opt').getBoundingClientRect(); return [r.width, r.height]; }); ok('touch: Options are visible and at least 44 px high', size[1] >= 43.5 && size[0] >= 44, String(size));
  await p.tap('#p2-2 .opt'); await p.tap('#p2-2 [data-act=draft]'); ok('touch: the draft shows the quote before the keyboard opens', (await p.isVisible('dialog blockquote')) && (await p.evaluate(() => document.activeElement.id)) === 'ui-dialog-title');
  await p.setViewportSize({ width: 390, height: 430 }); await p.tap('#ui-f-question'); await p.keyboard.type('Why noon?'); // the height that a phone keyboard leaves
  const f = await p.evaluate(() => { const r = document.querySelector('#ui-f-question').getBoundingClientRect(), b = document.querySelector('dialog').getBoundingClientRect(); return r.top >= b.top && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; });
  ok('touch: the field stays in view in the height a keyboard leaves', f); await p.context().close();
}
{ // From an open question to its passage, with one of three addresses set
  const p = await open(P, { ...PHONE, ...CLIP });
  await p.click('.more-qs summary'); await p.click('#power >> text=Read the passage'); await p.waitForTimeout(150);
  ok('an open question leads to its paragraph', p.url().endsWith('/manifesto#p1-3') && (await top(p, 'p1-3')) < 300);
  await p.tap('#p1-3 .opt'); await p.tap('#p1-3 [data-act=draft]');
  const shown = []; for (const k of ['question', 'objection', 'evidence']) { await p.check(`input[value=${k}]`); shown.push(await p.isVisible('dialog >> text=Open GitHub')); }
  ok('only the kind with an address offers GitHub', shown.join() === 'false,true,false', shown.join());
  await p.goto(A); await p.click('#independence [data-copy-from]'); const t = await clip(p);
  ok('a copied question has its ID and version, and no closed address', t.includes('Question ID: independence') && t.includes('sample-1') && !/https?:/.test(t) && /My reply:$/.test(t.trim()), t);
  for (const k of ['question', 'objection', 'evidence']) { await p.click(`[data-draft=${k}]`); const has = await p.isVisible('#ui-f-passage'); await p.click('dialog >> text=Copy draft'); ok(`home: ${k} draft works`, (await clip(p)).includes('Edition: sample-1') && has === (k !== 'question')); await p.click('dialog >> text="Close"'); }
  ok('home: every link and button has a name and a target', await p.evaluate(() => [...document.querySelectorAll('a,button')].every((e) => (e.textContent.trim() || e.ariaLabel) && (e.tagName === 'BUTTON' || e.getAttribute('href')))));
  await p.context().close();
}
{ // Settings, light theme, print
  const p = await open(`${A}/manifesto`, { viewport: { width: 1440, height: 900 } });
  await p.click('[data-set=theme]'); await p.click('[data-set=bigger]'); await p.click('[data-set=bigger]');
  ok('light theme keeps AA contrast, largest text fits', !(await contrast(p)).length && (await noScroll(p)), String(await contrast(p)));
  await p.reload(); ok('theme and size are remembered', await p.evaluate(() => document.documentElement.dataset.theme === 'light' && document.documentElement.dataset.size === 'xl'));
  await p.evaluate(() => { document.documentElement.dataset.size = 'm'; });
  if (shots) await p.screenshot({ path: `${shots}/manifesto-desktop-light.png` });
  await p.emulateMedia({ media: 'print' });
  ok('print: text only', !(await p.isVisible('.bar')) && !(await p.isVisible('.tocbar')) && (await p.isVisible('#sig-1')) && (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(255, 255, 255)');
  if (shots) await p.pdf({ path: `${shots}/manifesto-print.pdf` });
  await p.context().close();
}
{ // No JavaScript
  for (const w of [390, 1440]) {
    const p = await open(`${A}/manifesto`, { javaScriptEnabled: false, viewport: { width: w, height: 900 } });
    ok(`no JavaScript at ${w}px: text, contents and ids work, dead buttons are hidden`, (await p.isVisible('#p2-7')) && (await p.isVisible('.toc a')) && (await p.isVisible('#p1-1 .pid')) && !(await p.isVisible('.opt')) && !(await p.isVisible('.tools')));
    await p.goto(A); ok(`no JavaScript at ${w}px: home has a still picture and the links`, (await p.isVisible('.field img')) && !(await p.isVisible('.motion')) && (await p.isVisible('text=Open sample reader')) && !(await p.isVisible('.hero button.btn')));
    await p.click('.prompt summary'); ok(`no JavaScript at ${w}px: home shows the prompt and the blank forms`, (await p.isVisible('#ui-task-read')) && (await p.isVisible('#challenge pre')));
    await p.goto(`${A}/agents`); for (const id of ['read', 'challenge', 'alternative']) await p.click(`#${id} summary`); ok(`no JavaScript at ${w}px: all three prompts can be selected`, (await p.isVisible('#ui-task-read')) && (await p.isVisible('#ui-task-challenge')) && (await p.isVisible('#ui-task-alternative')));
    await p.context().close();
  }
}
{ // Storage and clipboard refused
  const p = await open(`${A}/manifesto`, { viewport: { width: 1440, height: 900 } }, DENY);
  await p.click('[data-set=theme]'); await p.click('.toc a[href="#ch2"]');
  ok('no storage: text, theme and navigation still work', !p.errors.length && (await p.evaluate(() => document.documentElement.dataset.theme)) === 'light', p.errors.join());
  const picked = () => p.evaluate(() => { const t = document.activeElement; return t.tagName === 'TEXTAREA' && t.selectionEnd - t.selectionStart === t.value.length ? t.value : ''; });
  await p.click('#p2-1 .opt'); await p.click('#p2-1 [data-act=link]'); await p.waitForTimeout(50);
  ok('clipboard refused: the link is selected at once', (await picked()).endsWith('#p2-1') && (await p.textContent('#p2-1 [data-act=link]')) === 'Copy link'); await p.keyboard.press('Escape');
  await p.click('#p2-1 [data-act=draft]'); await p.fill('#ui-f-question', 'Mine'); await p.click('dialog >> text="Close"'); await p.click('text=Copy and close'); await p.waitForTimeout(50);
  ok('clipboard refused: a draft stays open with its text selected', (await picked()).includes('Mine') && (await p.textContent('dialog .status')).includes('blocked'));
  await p.goto(`${A}/agents`); await p.click('#challenge .btn'); await p.waitForTimeout(50);
  ok('clipboard refused: the prompt is selected and nothing says Copied', (await picked()).includes('strongest objection') && !(await p.textContent('#ask')).includes('Copied'));
  await p.context().close();
}
{ // Support: names, keys, copying, and the codes as they are drawn on the page
  const agreed = { btc: ['BTC', 'Bitcoin network', '16Sv4Y3PgpZzSNuEwYxrHcUhfqpZuPjWNJ'], usdt: ['USDT', 'TRON (TRC-20)', 'TFny6yarhKgXQ2cGDXkKpzPfCFCUhB2WhM'], eth: ['ETH', 'Ethereum Mainnet', '0x4898adbcb71bcaa4a3663387564d97a5d6e97d99'] };
  const labCtx = await browser.newContext(); await labCtx.route(u => !u.href.startsWith("http://127.0.0.1:") && !/^(data|blob|file):/.test(u.href), r => r.abort()); const lab = await labCtx.newPage();
  const scan = async (page, id) => {
    const png = (await page.locator(`#${id} .qr`).screenshot()).toString('base64');
    const { w, h, px } = await lab.evaluate(async (b) => { const i = new Image(); i.src = `data:image/png;base64,${b}`; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), g = c.getContext('2d'); g.drawImage(i, 0, 0); return { w: i.width, h: i.height, px: [...g.getImageData(0, 0, i.width, i.height).data] }; }, png);
    const edge = 2, dark = (x, y) => x >= edge && y >= edge && x < w - edge && y < h - edge && px[(y * w + x) * 4] < 128; // a picture can end between two pixels
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (dark(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const m = (x1 - x0 + 1) / 29, grid = Array.from({ length: 29 }, (_, r) => Array.from({ length: 29 }, (_, c) => +dark(Math.floor(x0 + (c + 0.5) * m), Math.floor(y0 + (r + 0.5) * m))));
    const white = Math.min(x0, y0, w - 1 - x1, h - 1 - y1) >= 4 * m - 1;
    return { white, read: [readQr(grid), ...(jsQR ? [jsQR(new Uint8ClampedArray(px), w, h)?.data] : [])] };
  };
  for (const width of [360, 390, 1366]) for (const theme of ['dark', 'light']) {
    const mobile = width < 700, p = await open(`${A}/support`, { ...CLIP, viewport: { width, height: 800 }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 2 }, (c) => c.addInitScript((t) => { try { localStorage.setItem('mh-reader', JSON.stringify({ theme: t })); } catch { /* not a page */ } }, theme));
    const bad = [], names = await p.evaluate(() => [...document.querySelectorAll('.assets summary')].map((e) => e.textContent));
    if (names.join() !== 'BTC · Bitcoin network,USDT · TRON (TRC-20),ETH · Ethereum Mainnet' || (await p.evaluate(() => document.documentElement.dataset.theme || 'dark')) !== theme) bad.push(`${names} ${theme}`);
    for (const id of ['btc', 'usdt', 'eth', 'btc']) {
      const [asset, network, address] = agreed[id];
      await p.click(`#${id} summary`); await p.click(`#${id} button`); await p.waitForTimeout(50);
      const said = await p.textContent(`#${id} button`), r = await scan(p, id), got = [await clip(p), await p.textContent(`#ui-a-${id}`), ...r.read], near = await p.textContent(`#${id} .asset`);
      if (got.some((x) => x !== address) || !r.white || !near.includes(asset) || !near.includes(network) || (await p.locator('.assets details[open]').count()) !== 1 || said !== 'Copied' || !(await noScroll(p))) bad.push(JSON.stringify([id, got, r.white, near]));
      if (shots && id === 'usdt' && width !== 360) await p.screenshot({ path: `${shots}/support-${mobile ? 'phone' : 'desktop'}-${theme}.png`, fullPage: true });
    }
    const c = await contrast(p);
    ok(`support ${width}px, ${theme}: page, clipboard and the drawn code${jsQR ? ', read by two readers,' : ''} give the agreed address, also after switching`, !bad.length && !c.length && !p.errors.length && !p.outside.length, [...bad, ...c, ...p.errors, ...p.outside].join('; '));
    await p.context().close();
  }
  const k = await open(`${A}/support`, { ...CLIP, viewport: { width: 1366, height: 768 } });
  await k.focus('#eth summary'); await k.keyboard.press('Enter'); await k.keyboard.press('Tab'); const name = await k.evaluate(() => document.activeElement.ariaLabel); await k.keyboard.press('Enter'); await k.waitForTimeout(50);
  ok('support: keyboard opens, reaches a button that names asset and network, and copies', name === 'Copy address: ETH, Ethereum Mainnet' && (await clip(k)) === agreed.eth[2], name);
  await k.click('text=How we handle conflicts of interest'); const at = k.url(); await k.goBack(); const back = k.url(); await k.goto(at); await k.click('.around a[href="/support"]');
  ok('support: the rule about conflicts opens, and there is a way back', at.endsWith('/governance#financial-conflicts-of-interest') && back === `${A}/support` && k.url() === back, `${at} ${back}`);
  await k.context().close();
  const n = await open(`${A}/support`, { javaScriptEnabled: false, viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 }), still = [];
  for (const id of ['btc', 'usdt', 'eth']) { await n.click(`#${id} summary`); still.push((await n.isVisible(`#ui-a-${id}`)) && (await scan(n, id)).read.every((x) => x === agreed[id][2]) && !(await n.isVisible(`#${id} button`))); }
  for (const path of ['/rights', '/participate', '/governance']) { await n.goto(A + path); still.push((await n.isVisible('h1')) && (await n.isVisible('.foot a[href="/participate"]'))); }
  ok('support without JavaScript: addresses and codes are there, and so are the rules', still.every(Boolean), still.join()); await n.context().close();
  const x = await open(`${A}/support`, { viewport: { width: 390, height: 800 } }, DENY);
  await x.click('#usdt summary'); await x.click('#usdt button'); await x.waitForTimeout(50);
  ok('support, clipboard refused: the whole address is selected to copy by hand', (await x.evaluate(() => { const t = document.activeElement; return t.tagName === 'TEXTAREA' ? t.value.slice(t.selectionStart, t.selectionEnd) : ''; })) === agreed.usdt[2] && (await x.textContent('#usdt button')) === 'Copy address'); await x.context().close();
  await lab.context().close();
}
{ // Footer, on narrow and wide screens and with the keyboard
  for (const width of [360, 390, 1366]) for (const path of ['/', '/manifesto', '/agents']) {
    const p = await open(A + path, { viewport: { width, height: 800 } }), seen = [];
    for (const [href, h1] of [['/rights', 'Rights'], ['/participate', 'How to participate'], ['/how-it-was-created', 'How this Manifesto was created'], ['/support', 'Support the author']]) { await p.focus(`.foot a[href="${href}"]`); await p.keyboard.press('Enter'); await p.waitForURL(A + href); seen.push((await p.textContent('h1')) === h1); await p.goBack(); seen.push(p.url() === A + path); }
    ok(`footer on ${path} at ${width}px: four pages open from the keyboard, and Back returns`, seen.every(Boolean), seen.join()); await p.context().close();
  }
}
{ // How the text was made: from the home page and the reader, both colours, with and without JavaScript
  for (const javaScriptEnabled of [true, false]) for (const width of [360, 390, 1366]) for (const theme of ['dark', 'light']) {
    if (!javaScriptEnabled && theme === 'light') continue; // the choice of colours needs JavaScript
    const bad = [], p = await open(A, { javaScriptEnabled, viewport: { width, height: 800 }, deviceScaleFactor: shots ? 2 : 1 }, (c) => c.addInitScript((t) => { try { localStorage.setItem('mh-reader', JSON.stringify({ theme: t })); } catch { /* not a page */ } }, theme));
    for (const from of ['/', '/manifesto']) {
      await p.goto(A + from); await p.click('text=Created with nine AI collaborators');
      if (p.url() !== `${A}/how-it-was-created` || (await p.textContent('h1')) !== 'How this Manifesto was created') bad.push(p.url());
      await p.click('text="Contributor record"'); if (!p.url().endsWith('#contributors')) bad.push('no record');
      await p.goBack(); await p.goBack(); if (p.url() !== A + from) bad.push(`back: ${p.url()}`);
    }
    await p.goto(`${A}/how-it-was-created`);
    const rows = p.locator('.record tbody tr'); if ((await rows.count()) !== 9) bad.push('rows');
    for (let i = 0; i < 9; i++) for (const cell of await rows.nth(i).locator('td').all()) { const b = await cell.boundingBox(); if (!b || b.x < 0 || b.x + b.width > width + 1) bad.push(`row ${i} is cut`); }
    if (!(await p.evaluate(() => { const s = document.querySelector('.record .scroll'); return s.scrollWidth <= s.clientWidth + 1; }))) bad.push('the table scrolls');
    if (!(await noScroll(p))) bad.push('the page scrolls');
    if (javaScriptEnabled && ((await contrast(p)).length || (await p.evaluate(() => document.documentElement.dataset.theme)) !== theme)) bad.push('colours');
    if (shots && javaScriptEnabled && width !== 360) await p.screenshot({ path: `${shots}/created-${width}-${theme}.png`, fullPage: true });
    ok(`how it was created at ${width}px, ${theme}${javaScriptEnabled ? '' : ', no JavaScript'}: opens from home and reader, leads back, all nine rows fit`, !bad.length && !p.errors.length && !p.outside.length, [...bad, ...p.errors].join('; '));
    await p.context().close();
  }
}
{ // Motion
  const p = await open(A, { reducedMotion: 'reduce' }); ok('reduced motion: starts still', (await p.textContent('.motion')) === 'Replay motion'); await p.context().close();
  const m = await open(A, { reducedMotion: 'no-preference', viewport: { width: 1440, height: 900 } });
  ok('motion: can be paused', (await m.textContent('.motion')) === 'Pause motion');
  await m.waitForTimeout(6500); await m.click('.motion'); ok('motion: paused', (await m.textContent('.motion')) === 'Resume motion');
  if (shots) await (await m.$('.field')).screenshot({ path: `${shots}/graphic-meeting.png` });
  ok('graphic is hidden from screen readers', (await m.getAttribute('.field', 'aria-hidden')) === 'true'); await m.context().close();
}
{ // Offline file
  copyFileSync(`${dir}/dist/downloads/manifesto.html`, `${dir}/alone.html`);
  const p = await open(`file://${dir}/alone.html`, { offline: true, viewport: { width: 1440, height: 900 }, ...CLIP });
  await p.click('.toc a[href="#ch2"]'); await p.waitForTimeout(100);
  const fonts = await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.status === 'loaded').length; });
  ok('offline file opens from disk with fonts and contents, no requests', (await top(p, 'ch2')) < 200 && fonts >= 2 && !p.errors.length && !p.outside.length, p.errors.join());
  await p.click('#p2-1 .opt'); await p.click('#p2-1 [data-act=draft]'); await p.click('dialog >> text=Copy draft'); const t = await p.evaluate(() => document.querySelector('dialog textarea[readonly]').value || navigator.clipboard.readText());
  ok('offline draft works and does not reveal the folder on disk', !t.includes('file:'), t);
  await p.context().close();
}
await browser.close(); for (const s of [s1, s2, s3, s4]) s.close();
console.log(failed ? `${failed} checks failed` : 'All browser checks passed');
process.exit(failed ? 1 : 0);
