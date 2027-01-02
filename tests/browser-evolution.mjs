// node tests/browser-evolution.mjs [folder for screenshots]. The page about changes as it stands, and links that name an edition, in Chromium.
import { root, temp } from './helpers.mjs';
import { json, save, build, locales } from './fixtures.mjs';
import { start } from '../scripts/serve.mjs';
import { editionRedirects } from '../scripts/evolution.mjs';
import { tools, phone, wide, fits, pause, contrast } from './browser-tools.mjs';

const made = build(locales([]), ['--release']); if (made.code) { console.log(made.text); process.exit(1); }
const cases = json(made.out+'/evolution.json').cases.length;
const book = json(`${root}/manifesto/manifesto.json`).edition, settings = json(`${root}/vercel.json`), later = save(`${temp()}/later.json`, { ...settings, redirects: editionRedirects({ path: (p) => p }, [{ edition: book }], 'next-1') }), none = save(`${temp()}/none.json`, { ...settings, redirects: [] });
const servers = await Promise.all([`${root}/vercel.json`, later, none].map((v) => start(0, made.out, v))), [N, L, S] = servers.map((s) => `http://127.0.0.1:${s.address().port}`);
const x = await tools(process.argv[2]), { ok, open, shot } = x, big = (p) => p.evaluate(() => { document.documentElement.style.fontSize = '200%'; }), at = (p) => { const u = new URL(p.url()); return u.pathname + u.hash; };
for (const [n, o] of [['360', phone(360)], ['360 window', { viewport: { width: 360, height: 800 } }], ['390', phone(390)], ['1366', wide]]) {
  const p = await open(`${N}/evolution`, o); ok(`${n}: fits, readable, no errors, no empty controls`, await fits(p) && !(await contrast(p)).length && !p.errors.length && (cases ? await p.locator('.filters select').count() > 0 : !(await p.$('select, [data-group]'))), p.errors.join()); await shot(p, `evolution-empty-${n.replace(' ', '-')}`, { fullPage: true });
  ok(`${n}: the edition and the short answer are on the first screen`, await p.evaluate(() => Math.max(...['.facts', '.lead'].map((s) => document.querySelector(s).getBoundingClientRect().bottom)) < innerHeight));
  for (const q of ['evolution', 'evolution/editions', `evolution/editions/${book}`]) { await p.goto(`${N}/${q}`); await big(p); ok(`${n}: /${q} at 200% without a sideways scroll`, await fits(p)); } await p.context().close();
}
const p = await open(`${N}/manifesto`, wide); await p.click('a[href="/evolution"]'); await p.waitForURL('**/evolution'); await p.goBack(); ok('from the mark of the edition to the page and back', at(p) === '/manifesto'); await p.context().close();
for (const js of [true, false]) {
  const q = await open(`${N}/manifesto?edition=${book}#p3-5`, { ...wide, javaScriptEnabled: js }), n = js ? 'with scripts' : 'no scripts'; ok(`${n}: a link to the current edition opens the reader`, at(q) === '/manifesto#p3-5');
  await q.goto(`${N}/manifesto?edition=beta-1.0#p3-5`); await pause(q); ok(`${n}: the actual first published edition still opens at its own paragraph`, at(q) === '/evolution/editions/beta-1.0#p3-5' && await q.locator('#p3-5').isVisible(), q.url());
  await q.goto(`${L}/manifesto?edition=${book}#p3-5`); await pause(q); ok(`${n}: once the edition is an earlier one, the same link opens its own words at the same paragraph`, at(q) === `/evolution/editions/${book}#p3-5` && await q.locator('#p3-5').isVisible(), q.url());
  await q.goto(`${L}/manifesto#p3-5`); ok(`${n}: a link without an edition stays with the current text`, at(q) === '/manifesto#p3-5'); await q.goto(`${N}/manifesto?edition=no-such#p3-5`); await pause(q); ok(`${n}: an unknown edition is called unknown`, at(q) === '/evolution/editions#p3-5' && /not recorded here/.test(await q.textContent('h1')), q.url()); ok(`${n}: no errors`, !q.errors.length, q.errors.join()); await q.context().close();
}
{ const q = await open(`${S}/manifesto?edition=no-such#p3-5`, wide); await q.waitForURL('**/evolution/editions#p3-5', { timeout: 3000 }).catch(() => {}); ok('a host without these rules: the script says the same', at(q) === '/evolution/editions#p3-5', q.url()); await q.context().close(); }
for (const s of servers) { s.closeAllConnections?.(); s.close(); } await x.end();
