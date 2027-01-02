// Shared steps of the browser checks for languages. Not a test by itself.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const need = createRequire(import.meta.url), { chromium } = need('playwright');
export let jsQR = null; try { jsQR = need('jsqr'); jsQR = jsQR.default || jsQR; } catch { /* optional */ }
export const PAGES = ['', 'manifesto', 'agents', 'how-it-was-created', 'participate', 'contributing', 'governance', 'decision-template', 'evolution', 'rights', 'dependencies', 'support'];
export const phone = (width, height = 800) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });
export const wide = { viewport: { width: 1366, height: 768 } }, CLIP = { permissions: ['clipboard-read', 'clipboard-write'] };
export async function tools(shots) {
  if (shots) mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch(); let failed = 0, passed = 0;
  const ok = (name, good, extra = '') => { if (good) passed++; else failed++; console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${good ? '' : ` ${extra}`}`); };
  const open = async (url, o = {}) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', deviceScaleFactor: shots ? 2 : 1, ...o }); await ctx.route(u => !u.href.startsWith("http://127.0.0.1:") && !/^(data|blob|file):/.test(u.href), r => r.abort()); const page = await ctx.newPage(); page.errors = [];
    await ctx.route('**/_vercel/insights/script.js', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' })); // exists on the host only
    page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
    page.on('request', (r) => { if (!/^(data|blob|file):/.test(r.url()) && !r.url().startsWith('http://127.0.0.1')) page.errors.push(`request to ${r.url()}`); });
    page.on('response', (r) => { if (r.status() >= 400) page.errors.push(`${r.status()} ${r.url()}`); });
    await page.goto(url); return page;
  };
  const shot = async (p, name, o = {}) => { if (shots) { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: `${shots}/${name}.png`, ...o }); } };
  const end = async () => { await browser.close(); console.log(failed ? `${failed} checks failed, ${passed} passed` : `All ${passed} checks passed`); process.exit(failed ? 1 : 0); };
  return { browser, ok, open, shot, end };
}
export const pause = (p, ms = 120) => p.waitForTimeout(ms);
export const clip = (p) => p.evaluate(() => navigator.clipboard.readText());
// Compared with the width that was asked for: a phone that zooms out to hold a page that is too wide reports a larger window.
export const fits = (p) => p.evaluate((w) => document.documentElement.scrollWidth <= Math.min(innerWidth, w), p.viewportSize().width);
export const hash = async (p) => { for (let i = 0; ; i++) { try { return await p.evaluate(() => decodeURIComponent(location.hash.slice(1))); } catch (e) { if (i > 40) throw e; await p.waitForTimeout(50); } } }; // the page may still be changing
// Where an element stands: its distance from the top and the height of the strip that covers the page.
export const place = (p, id) => p.evaluate((i) => { const e = document.getElementById(i), b = document.querySelector('.chapter-languages') || document.querySelector(matchMedia('(min-width: 1100px)').matches ? '.bar' : '.toc summary'), r = e.getBoundingClientRect(), s = b?.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, cover: s && s.top <= 1 ? s.bottom : 0, height: innerHeight }; }, id);
export const seen = (x) => x.top >= x.cover - 1 && x.top < x.height - 20;
// Waits up to three seconds: a browser under load scrolls to an address later.
export const arrives = async (p, id) => { for (let i = 0; i < 60; i++) { try { if (seen(await place(p, id))) return true; } catch { /* the page is changing */ } await p.waitForTimeout(50); } return false; };
export const contrast = (p) => p.evaluate(() => {
  const rgb = (c) => c.match(/[\d.]+/g).map(Number), lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const back = (e) => { for (; e; e = e.parentElement) { const b = rgb(getComputedStyle(e).backgroundColor); if (b.length < 4 || b[3] > 0) return b; } return [255, 255, 255]; }, bad = [];
  for (const e of document.body.querySelectorAll('*')) { if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || !e.checkVisibility({ checkVisibilityCSS: true })) continue; const a = lum(rgb(getComputedStyle(e).color)), b = lum(back(e)), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (r < 4.5) bad.push(`${e.tagName}.${e.className} ${r.toFixed(2)}`); }
  return bad;
});
const link = (p, tag) => p.locator(`.langs a[hreflang="${tag}"]`);
export const change = async (p, tag) => { if (await p.$('.langs details:not([open])')) { await p.click('.langs summary'); } const at = await link(p, tag).boundingBox(); await Promise.all([p.waitForNavigation(), p.mouse.click(at.x + at.width / 2, at.y + at.height / 2)]); await pause(p); };
// Changing the language in both directions, on the screen of a computer and of a phone.
export async function switching({ ok, open, shot }, base, a, b) {
  for (const [name, o] of [['1366', wide], ['390', phone(390)]]) {
    const url = `${base}${a.prefix}/manifesto`, p = await open(`${url}#p1-1`, o), n = `${a.tag} ↔ ${b.tag}, ${name}`, wrong = []; await pause(p);
    await shot(p, `reader-${name}-1-before-${a.tag}`);
    for (const id of ['p1-1', 'p14-13d', 'p16-6a', 'p17-13', 'sig-1', 'need-to-develop', 'limits-of-care', 'ch-poka', 'ch-gotova', 'ch-sluchaj', 'ch-utro']) {
      await p.goto('about:blank'); await p.goto(`${url}#${id}`); await arrives(p, id);
      for (const to of [b, a]) { // The strip or the header is out of view deep in the book, so the link is followed from where it is.
        const l = link(p, to.tag); if (await l.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }) && !(await p.$('.langs details'))) await change(p, to.tag);
        else await Promise.all([p.waitForNavigation(), l.evaluate((e) => e.click())]);
        const good = await arrives(p, id), at = await place(p, id); if ((await hash(p)) !== id || new URL(p.url()).pathname !== `${to.prefix}/manifesto` || !good) wrong.push(`${to.tag}#${id} ${p.url()} ${JSON.stringify(at)}`);
      }
    }
    ok(`${n}: eleven addresses, there and back, each in view below the strip`, !wrong.length, wrong.slice(0, 3).join());
    // The link says p1-1, but the reader has moved on.
    await p.goto('about:blank'); await p.goto(`${url}#p1-1`); await pause(p); const before = await p.evaluate(() => history.length);
    await p.evaluate(() => { dispatchEvent(new Event('wheel')); scrollTo(0, document.getElementById('p3-5').getBoundingClientRect().top + scrollY - 90); }); await pause(p);
    const from = await p.evaluate(() => [...document.querySelectorAll('[data-para]')].find((x) => x.getBoundingClientRect().bottom > 75)?.id);
    await Promise.all([p.waitForNavigation(), link(p, b.tag).evaluate((e) => e.click())]); await pause(p); const there = await hash(p); await shot(p, `reader-${name}-2-after-${b.tag}`);
    ok(`${n}: after scrolling away from the address, the paragraph in view counts`, there === 'p3-5' && there !== 'p1-1' && (await arrives(p, there)), `${from} → ${there} ${JSON.stringify(await place(p, there))}`);
    await Promise.all([p.waitForNavigation(), link(p, a.tag).evaluate((e) => e.click())]); await pause(p); ok(`${n}: and back in the first language it is the same one`, (await hash(p)) === there && (await arrives(p, there)));
    const grown = (await p.evaluate(() => history.length)) - before; await p.goBack(); await pause(p); await p.goBack(); await pause(p); ok(`${n}: one entry of history for each change, Back leads to the place that was left`, grown === 2 && new URL(p.url()).pathname === `${a.prefix}/manifesto` && (await hash(p)) === there && (await arrives(p, there)), `${grown} ${p.url()}`);
    await p.goForward(); await pause(p); await p.reload(); await pause(p); ok(`${n}: Forward and a reload keep the language and the place`, new URL(p.url()).pathname === `${b.prefix}/manifesto` && (await hash(p)) === there && (await p.getAttribute('html', 'lang')) === b.tag && (await arrives(p, there)));
    await p.goto('about:blank'); await p.goto(url); await p.evaluate(() => scrollTo(0, 0)); /* the browser may bring back the last place */ await pause(p); await change(p, b.tag); ok(`${n}: at the top of the book the link adds no place`, (await hash(p)) === '', p.url());
    ok(`${n}: no errors`, !p.errors.length, p.errors.join('; ')); await p.context().close();
  }
  { // The link of one paragraph, and every page
    const p = await open(`${base}${a.prefix}/manifesto#p14-13d`, { ...wide, javaScriptEnabled: false }); await p.hover('#p14-13d'); ok(`${a.tag} → ${b.tag}, no JavaScript: a paragraph leads to the same one`, await p.isVisible('#p14-13d .pair[hreflang="' + b.tag + '"]')); await p.click(`#p14-13d .pair[hreflang="${b.tag}"]`);
    ok(`${b.tag}, no JavaScript: the book, the contents, the signature and the two questions are there`, (await hash(p).catch(() => new URL(p.url()).hash.slice(1))) === 'p14-13d' && (await p.isVisible('#p17-13')) && (await p.locator('.toc a[href="#ch-utro"]').count()) === 1 && (await p.isVisible('#sig-1')) && (await p.isVisible('#limits-of-care')));
    const wrong = []; for (const x of PAGES) { await p.goto(`${base}${a.prefix}/${x}`); const h = await link(p, b.tag).getAttribute('href'); if (h !== (`${b.prefix}/${x}`.replace(/(.)\/$/, '$1') || '/')) wrong.push(`${x} ${h}`); } ok(`${a.tag} → ${b.tag}: every page leads to its own pair`, !wrong.length, wrong.join());
    await p.goto(`${base}${b.prefix}/agents`); await p.locator('main details summary').first().click(); ok(`${b.tag}, no JavaScript: the text of a prompt opens`, await p.isVisible('#ui-task-read')); await p.context().close();
  }
}
