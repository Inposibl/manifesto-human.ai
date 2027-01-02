// What holds for a release with any number of languages. Used for the release as it stands and for rehearsals.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { parse } from 'parse5';
import { root, read } from './helpers.mjs';
import { expected, readHtml, units, plain, same, sha256 } from '../scripts/model.mjs';
import { CONTENT_ROUTES, chapterRoute, routeFile, localePath } from '../scripts/seo.mjs';

const ORIGIN = 'https://manifesto-human.ai', json = (f) => JSON.parse(read(f));
const files = (d, p = '') => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`, `${p}${f}/`) : [p + f]));
const nodes = (html) => { const out = []; (function w(n) { if (n.attrs) out.push({ tag: n.tagName, ...Object.fromEntries(n.attrs.map((a) => [a.name, a.value])) }); (n.childNodes || []).forEach(w); })(parse(html)); return out; };
const counted = (html) => (html.match(/_vercel\/insights/g) || []).length;

export function checkRelease(dist, tags, locales = `${root}/locales`) {
  const book = (t) => json(t === 'en' ? `${root}/manifesto/manifesto.json` : `${locales}/${t}/manifesto.json`), langs = tags.map((t) => { const l = json(`${locales}/${t}/language.json`); return { tag: t, prefix: l.prefix, code: l.hreflang || t, import: l.import, doc: book(t) }; });
  const routes = [...CONTENT_ROUTES, ...langs[0].doc.chapters.map((c) => chapterRoute(c.id))], get = (route) => read(`${dist}/${routeFile(route)}`), pages = langs.flatMap((l) => routes.map((r) => [l, r, localePath(l, r)]));
  // The sitemap lists exactly these pages, once each.
  const map = [...read(`${dist}/sitemap.xml`).matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]); const store = (l) => (l.tag === 'en' ? `${root}/docs/evolution` : `${locales}/${l.tag}/evolution`), cases = langs.flatMap((l) => ['cases', 'told'].flatMap((d) => (existsSync(`${store(l)}/${d}`) ? readdirSync(`${store(l)}/${d}`).filter((f) => f.endsWith('.json')).map((f) => [l, `/evolution/${f.slice(0, -5)}`]) : []))), has = (l, r) => routes.includes(r) || cases.some(([x, y]) => x === l && y === r);
  pages.push(...cases.map(([l, r]) => [l, r, localePath(l, r)])); assert.equal(routes.length, 33); assert.equal(map.length, 33 * tags.length + cases.length);
  assert.deepEqual([...map].sort(), pages.map(([, , p]) => ORIGIN + p).sort()); assert.equal(read(`${dist}/robots.txt`), `User-agent: *\nAllow: /\nSitemap: ${ORIGIN}/sitemap.xml\n`);
  for (const [l, route, path] of pages) {
    const html = get(path), all = nodes(html), links = all.filter((n) => n.tag === 'link');
    assert.equal(all.find((n) => n.tag === 'html').lang, l.tag, path); assert.deepEqual(links.filter((n) => n.rel === 'canonical').map((n) => n.href), [ORIGIN + path], path);
    assert.deepEqual(links.filter((n) => n.hreflang).map((n) => `${n.hreflang} ${n.href}`).sort(), [...langs.filter((x) => has(x, route)).map((x) => `${x.code} ${ORIGIN}${localePath(x, route)}`), ...(has(langs[0], route) ? [`x-default ${ORIGIN}${route}`] : [])].sort(), path);
    assert.equal(counted(html), 1, path); assert.doesNotMatch(html, /name="robots" content="noindex/, path);
    // The list of languages leads to this very page in each other language.
    const there = all.filter((n) => n.tag === 'a' && n.hreflang && n.href.startsWith('/')).map((n) => n.href.split('#')[0]); for (const x of langs) if (x !== l && has(x, route)) assert.ok(there.includes(localePath(x, route)), `${path} → ${x.tag}`); for (const h of there) assert.ok(langs.some((x) => has(x, route) && h === localePath(x, route)), `${path} → ${h}`);
  }
  for (const l of langs) {
    const at = localePath(l, '/manifesto'), reader = new Set(nodes(get(at)).map((n) => n.id)); let n = 0;
    for (const c of l.doc.chapters) { // Each chapter holds its own text, and each paragraph leads back to its place in the book of the same language.
      const path = localePath(l, chapterRoute(c.id)), html = get(path), want = units({ chapters: [c], notes: [], signature: [] }), links = new Set(nodes(html).filter((x) => x.tag === 'a').map((x) => x.href));
      assert.deepEqual(readHtml(html).slice(1), want.map((u) => [u.id, same(plain(u.inline))]), path); for (const id of [c.id, ...want.map((u) => u.id)]) { assert.ok(links.has(`${at}#${id}`) && reader.has(id), `${path} ${id}`); } n += want.length;
    }
    assert.equal(n, 245, l.tag);
    const off = read(`${dist}${localePath(l, '/downloads/manifesto.html')}`); assert.equal(counted(off), 0); assert.doesNotMatch(off, /<(?:script|img|iframe)[^>]+src=|<link[^>]+href="(?!data:)/); assert.deepEqual(readHtml(off), readHtml(get(at)), `${l.tag} offline`);
  }
  const lost = read(`${dist}/404.html`); assert.equal(counted(lost), 0); assert.match(lost, /name="robots" content="noindex, nofollow"/); assert.doesNotMatch(lost, /rel="canonical"|<link[^>]+hreflang/);
  for (const l of langs) if (l.prefix) assert.ok(nodes(lost).some((n) => n.tag === 'a' && n.href === l.prefix), `404 → ${l.tag}`);
  // Each recorded edition keeps its words at its own address: closed to search engines, without a counter, and not in the map.
  const old = langs.flatMap((l) => { const reg = json(`${store(l)}/registry.json`); assert.equal(reg.releases.at(-1).edition, l.doc.edition, l.tag); return reg.releases.map((r) => { const at = localePath(l, `/evolution/editions/${r.edition}`), html = get(at), was = json(`${store(l)}/${r.book.file}`);
    assert.deepEqual(readHtml(html), expected(was, l), at); assert.match(html, /name="robots" content="noindex/, at); assert.equal(counted(html), 0, at); assert.doesNotMatch(html, /rel="canonical"|<link[^>]+hreflang/, at); assert.equal(sha256(readFileSync(`${dist}${at}.md`)), r.markdown.sha256, at); return routeFile(at); }); });
  for (const l of langs) { const at = localePath(l, '/evolution/editions'), html = get(at); assert.match(html, /name="robots" content="noindex/, at); assert.equal(counted(html), 0, at); assert.doesNotMatch(html, /rel="canonical"|<link[^>]+hreflang/, at); old.push(routeFile(at)); }
  // No other page and no other language.
  assert.deepEqual(files(dist).filter((f) => f.endsWith('.html')).sort(), [...pages.map(([, , p]) => routeFile(p)), ...langs.map((l) => localePath(l, '/downloads/manifesto.html').slice(1)), ...old, '404.html'].sort());
}
