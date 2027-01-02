// node tests/browser-languages.mjs [folder for screenshots]. Ten test languages in one site: the list, both directions of writing, long words. The texts are fixtures.
import { start } from '../scripts/serve.mjs';
import { TEN, locales, build, json } from './fixtures.mjs';
import { tools, switching, change, PAGES, phone, wide, CLIP, clip, fits, pause, contrast, hash } from './browser-tools.mjs';
const set = locales(TEN, { approve: true, publish: true }), r = build(set, ['--release']); if (r.code) { console.log(r.text); process.exit(1); }
const s = await start(0, r.out, set.vercel), A = `http://127.0.0.1:${s.address().port}`, x = await tools(process.argv[2]), { ok, open, shot } = x, pre = (t) => (t === 'en' ? '' : `/${t.toLowerCase()}`), L = (tag) => ({ tag, prefix: pre(tag) });
await Promise.all([
  switching(x, A, L('en'), L('ar')),
  (async () => { // No page pushes sideways, in any language
    for (const o of [phone(360), wide]) { const p = await open(A, o), bad = []; for (const t of TEN) for (const q of ['', 'manifesto', 'agents', 'support']) { await p.goto(`${A}${pre(t)}/${q}`); if (!(await fits(p))) bad.push(`${t}/${q}`); if (q !== 'manifesto' && t === 'ar') bad.push(...await contrast(p)); } ok(`ten languages at ${o.viewport.width}: no sideways scroll, no errors`, !bad.length && !p.errors.length, [...bad, ...p.errors].join('; ')); await p.goto(`${A}/ar`); await shot(p, `fixture-ar-${o.viewport.width}`); await p.context().close(); }
  })(),
  (async () => { // The list of languages by keyboard
    for (const t of ['en', 'he']) {
      const p = await open(`${A}${pre(t)}/manifesto#p2-1`, { ...wide, ...CLIP }); await pause(p); await p.evaluate(() => document.querySelector('.top a').focus({ preventScroll: true })); for (let i = 0; i < 9 && !(await p.evaluate(() => Boolean(document.activeElement.closest('.langs')))); i++) await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await pause(p); await shot(p, `fixture-list-${t}`);
      const list = await p.evaluate(() => { const b = [...document.querySelectorAll('.langs li')].map((e) => e.getBoundingClientRect()); return { n: b.length, inside: b.every((r) => r.left >= 0 && r.right <= innerWidth) }; }); ok(`${t}: the list has ten languages and stays on the screen`, list.n === 10 && list.inside, JSON.stringify(list));
      await p.keyboard.press('Escape'); ok(`${t}: Escape closes the list and keeps the focus`, await p.evaluate(() => !document.querySelector('.langs details').open && document.activeElement.tagName === 'SUMMARY'));
      await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); const to = await p.evaluate(() => document.activeElement.hreflang); await Promise.all([p.waitForNavigation(), p.keyboard.press('Enter')]); await pause(p);
      ok(`${t}: Tab and Enter open the same paragraph in another language`, to && (await p.getAttribute('html', 'lang')) === to && (await hash(p)) === 'p2-1', `${to} ${p.url()}`);
      await p.click('.langs summary'); await p.mouse.click(300, 700); ok(`${t}: a press elsewhere closes the list`, !(await p.$('.langs details[open]'))); await p.context().close();
    }
  })(),
  (async () => { // Right to left
    const p = await open(`${A}/ar/manifesto`, { ...wide, ...CLIP }), side = (q) => p.evaluate((c) => { const b = document.querySelector(c).getBoundingClientRect(); return b.left + b.width / 2 > innerWidth / 2; }, q);
    ok('Arabic: the page and the logo start at the right', (await p.evaluate(() => getComputedStyle(document.body).direction)) === 'rtl' && await side('.top a')); ok('Arabic: AA contrast in the book', !(await contrast(p)).length);
    await p.focus('#p1-1 .opt'); await p.keyboard.press('Enter'); await p.click('#p1-1 [data-act=link]'); ok('Arabic: the copied address names the language and the edition', (await clip(p)) === `https://manifesto-human.ai/ar/manifesto?edition=${json(set.dir+'/ar/manifesto.json').edition}#p1-1`, await clip(p));
    await p.click('#p1-1 [data-act=draft]'); const box = await p.evaluate(() => { const b = document.querySelector('dialog').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }); ok('Arabic: the form of an answer is on the screen and in its language', box && /[\u0600-\u06ff]/.test(await p.textContent('dialog label'))); await p.context().close();
  })(),
  (async () => { const p = await open(`${A}/`, phone(360)); await p.goto(`${A}/hi`); await p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }); ok('long words at 360 and 200%: no sideways scroll', await fits(p)); await p.context().close(); })(),
]);
s.close(); await x.end();
