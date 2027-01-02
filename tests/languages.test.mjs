// Languages: the registry, the checks before a release and ten languages at once. Everything here uses test fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, cpSync, mkdirSync, symlinkSync, statSync } from 'node:fs';
import { parse } from 'parse5';
import { root, temp, read, write, run, runReal, betaBook } from './helpers.mjs';
import { TEN, locales, build, change, copy, json, save, rmSync, readdirSync, pseudo, addLanguage } from './fixtures.mjs';
import { registry, compile } from '../scripts/languages.mjs';
import { readHtml, readMarkdown, sha256, units, contentHash } from '../scripts/model.mjs';
import { start } from '../scripts/serve.mjs';

const files = (d, p = '') => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`, `${p}${f}/`) : [p + f]));
const attrs = (html, tag, name) => { const o = []; (function w(n) { if (!tag || n.tagName === tag) for (const a of n.attrs || []) if (a.name === name) o.push(a.value); (n.childNodes || []).forEach(w); })(parse(html)); return o; };
const PAGES = ['', 'manifesto', 'agents', 'how-it-was-created', 'participate', 'contributing', 'governance', 'decision-template', 'evolution', 'rights', 'dependencies', 'support'];
const page = (dist, pre, p) => read(`${dist}/${[pre, p, 'index.html'].filter(Boolean).join('/')}`);

// --- The registry
test('the browser scripts get their words at build time, and English scripts hold no trace of it', () => {
  const en = registry().get('en');
  for (const f of ['forms', 'actions', 'home', 'reader']) { const s = compile(read(`${root}/src/${f}.js`), en, f); assert.doesNotMatch(s, /\bt\('|\bown\(\)|\bp\('|text\.js/); new Function(s.replace(/^import .*$/gm, '').replace(/^export /gm, '')); }
  const odd = { t: () => '(optional)', raw: (k) => ({ quote: "It's `so` ${x}\\", one: 'a {n} `b` ${ c }' })[k], path: (x) => x, own: '' };
  assert.equal(new Function(`return ${compile("t('quote')", odd)}`)(), "It's `so` ${x}\\"); assert.equal(new Function('k', `return ${compile("t('one', { n: k + 1 })", odd)}`)(1), 'a 2 `b` ${ c }');
  assert.throws(() => compile("t('one', { x: 1 })", odd, 'src/x.js'), /src\/x\.js: t\('one'\) has no value for \{n\}/);
});

test('the registry refuses wrong tags, double addresses, addresses of pages and circles', () => {
  const base = locales(['ja', 'pt-BR']), lang = (s, t = 'ja') => `${s.dir}/${t}/language.json`;
  const says = (f, why) => { const s = copy(base); f(s); let text = ''; try { registry(s.dir); } catch (e) { text = e.message; } assert.match(text, why); };
  for (const t of ['../x', 'en_US', 'EN', 'pt-br', 'xx yy', 'i', 'toString', '__proto__', '']) says((s) => change(`${s.dir}/registry.json`, (r) => { r.published.push(t); }), /is not a BCP 47 language tag/);
  says((s) => mkdirSync(`${s.dir}/Random Folder`), /locales\/Random Folder: "Random Folder" is not a BCP 47/);
  says((s) => change(`${s.dir}/registry.json`, (r) => { r.published = ['en', 'ja', 'ja']; }), /listed twice/);
  says((s) => change(`${s.dir}/registry.json`, (r) => { r.published = ['en', 'ko']; }), /"ko" is published, but locales\/ko\/ is missing/);
  says((s) => change(`${s.dir}/registry.json`, (r) => { r.published = ['ja']; }), /default language "en" is not published/);
  says((s) => change(lang(s), (l) => { l.tag = 'ko'; }), /the tag is "ko", but the folder is "ja"/);
  says((s) => change(lang(s), (l) => { l.prefix = '/pt-br'; }), /"prefix" is the same as in locales\//);
  says((s) => change(lang(s), (l) => { l.short = 'pt-br'; }), /"short" is the same/);
  for (const p of ['/manifesto', '/assets', '/downloads']) says((s) => change(lang(s), (l) => { l.prefix = p; }), /belongs to a page of the site/);
  for (const p of ['/../x', 'ja', '/a/b', '/JA', '//x', '/ja/']) says((s) => change(lang(s), (l) => { l.prefix = p; }), /address prefix ".*" is not allowed/);
  says((s) => change(lang(s), (l) => { l.prefix = ''; }), /"prefix" is the same/);
  says((s) => change(lang(s), (l) => { l.dir = 'up'; }), /"dir" has to be/);
  says((s) => change(lang(s), (l) => { l.extends = 'ja'; }), /ja → ja extend one another in a circle/);
  says((s) => { addLanguage(s.dir, 'pt'); change(lang(s, 'pt'), (l) => { l.extends = 'pt-BR'; }); change(lang(s, 'pt-BR'), (l) => { l.extends = 'pt'; }); }, /extend one another in a circle/);
  says((s) => change(lang(s), (l) => { l.extends = 'en'; }), /cannot take its texts from "en", which is another language/);
  says((s) => change(lang(s), (l) => { l.dictionary[0] = '../../../etc/passwd'; }), /is not a path inside the project/);
  says((s) => { rmSync(`${s.dir}/ja/book.json`); const outside = `${temp()}/outside.json`; write(outside, '{}'); symlinkSync(outside, `${s.dir}/ja/book.json`); }, /leads outside the project/);
});

test('a missing, empty or unknown text is named by its path, and a value is never filled in twice', () => {
  const base = locales(['ja']), ui = (s) => `${s.dir}/ja/interface.json`;
  const says = (f, why) => { const s = copy(base); f(s); const r = build(s, ['--release', '--local', 'ja']); assert.equal(r.code, 1, String(why)); assert.match(r.text, why); assert.ok(!existsSync(r.out)); };
  says((s) => change(ui(s), (d) => { delete d.home.copy_prompt; }), /locales\/ja: the text "home\.copy_prompt" is missing/);
  says((s) => change(ui(s), (d) => { d.home.copy_prompt = ' '; }), /locales\/ja: the text "home\.copy_prompt" is empty/);
  says((s) => change(ui(s), (d) => { d.reader.options_for = 'x'; }), /"reader\.options_for" has the places \{\}, expected \{id\}/);
  says((s) => change(ui(s), (d) => { d.home.invented = 'x'; }), /"home\.invented" is not known to the site/);
  says((s) => change(ui(s), (d) => { delete d.units.word.other; }), /"units\.word\.other" is missing/);
  says((s) => change(`${s.dir}/ja/messages.json`, (d) => { delete d.actions.copied; }), /"actions\.copied" is missing/);
  says((s) => rmSync(`${s.dir}/ja/prompts.json`), /locales\/ja\/prompts\.json is missing/);
  says((s) => write(ui(s), '{'), /locales\/ja\/interface\.json is not valid JSON/);
  const s = copy(base); change(`${s.dir}/ja/manifesto.json`, (b) => { b.title = 'X {edition} {/rights} {end}'; }); const r = build(s, ['--release', '--local', 'ja']); assert.equal(r.code, 0, r.text); assert.match(page(r.out, 'ja', 'agents'), /X \{edition\} \{\/rights\} \{end\}/);
});

test('a regional language can start from its own base language', () => {
  const s = locales(['pt']); addLanguage(s.dir, 'pt-BR', { more: { extends: 'pt' } }); change(`${s.dir}/pt-BR/interface.json`, () => ({ home: { copy_prompt: 'Região' } }));
  const L = registry(s.dir).get('pt-BR'); assert.equal(L.t('home.copy_prompt'), 'Região'); assert.equal(L.t('home.hint'), registry(s.dir).get('pt').t('home.hint')); assert.deepEqual(registry(s.dir).problems('pt-BR'), []);
});

// --- What a release contains
test('the ordinary build shows published languages only, and a language that is not ready cannot be released', () => {
  const s = locales(['ja']), plain = build(s, ['--release']); assert.equal(plain.code, 0, plain.text);
  for (const f of files(plain.out)) { assert.doesNotMatch(f, /(^|\/)ja(\/|$)|languages\./); if (!/woff2|png$/.test(f)) assert.doesNotMatch(read(`${plain.out}/${f}`).replace(/<link rel="alternate" hreflang="(?:en|x-default)" href="https:\/\/manifesto-human\.ai\/[^"]*">/g, ''), /[ア-ン]|hreflang="ja"|\/ja\b/, f); }
  const before = Object.fromEntries(files(plain.out).map((f) => [f, sha256(readFileSync(`${plain.out}/${f}`))])), same = () => assert.deepEqual(Object.fromEntries(files(plain.out).map((f) => [f, sha256(readFileSync(`${plain.out}/${f}`))])), before);
  const asked = build(s, ['--release', '--languages', 'en,ja'], plain.out); assert.equal(asked.code, 1); same();
  for (const w of [/locales\/ja: the language is for local checks only/, /locales\/ja: the text is not approved/, /locales\/ja: the rights are not confirmed/, /locales\/ja: the release date is missing/]) assert.match(asked.text, w);
  assert.match(build(s, ['--release', '--languages', 'ja'], plain.out).text, /default language "en" cannot be left out/); assert.match(build(s, ['--release', '--languages', 'en,ko'], plain.out).text, /There is no language "ko"/);
  assert.match(runReal('build.mjs', ['--local', 'ja', '--locales', s.dir, '--out', plain.out], { VERCEL: '1' }).text, /never runs on a host/); same();
});

test('each approval is needed, and each belongs to one language, one edition and one content', () => {
  const base = locales(['ja'], { approve: true, publish: true }), rel = (s) => `${s.dir}/ja/release.json`, good = build(base, ['--release']); assert.equal(good.code, 0, good.text);
  const says = (f, why) => { const s = copy(base); f(s); const r = build(s, ['--release'], good.out); assert.equal(r.code, 1, String(why)); assert.match(r.text, why); assert.ok(existsSync(`${good.out}/ja/index.html`)); };
  says((s) => change(rel(s), (r) => { r.text.approved = false; }), /the text is not approved/);
  says((s) => change(s.vercel, (v) => { v.headers = v.headers.filter((h) => h.source !== '/ja/manifesto.md'); }), /vercel\.json gives \/ja\/manifesto\.md no link to the full book/);
  says((s) => change(rel(s), (r) => { r.released_at = null; }), /the release date is missing/);
  says((s) => change(rel(s), (r) => { r.rights.confirmed = false; }), /the rights are not confirmed/);
  says((s) => change(rel(s), (r) => { r.text.sha256 = '0'.repeat(64); }), /approval of the text is for other content/);
  says((s) => change(rel(s), (r) => { r.rights.sha256 = json(`${s.dir}/en/release.json`).text.sha256; }), /rights were confirmed for other content/);
  says((s) => change(rel(s), (r) => { r.questions.sha256 = null; }), /questions and their paragraphs were not checked/);
  says((s) => change(`${s.dir}/ja/language.json`, (l) => { l.signature = 'Other'; }), /signature in the book is not "Other"/);
  says((s) => change(`${s.dir}/ja/manifesto.json`, (b) => { b.chapters[3].blocks[2].inline[0] += 'ア'; }), /approval of the text is for other content/);
  says((s) => change(`${s.dir}/ja/questions.json`, (q) => { q[1].text += 'ア'; }), /questions and their paragraphs were not checked/);
  says((s) => change(`${s.dir}/en/release.json`, (r) => { r.text.sha256 = '0'.repeat(64); }), /The text of edition beta-1\.1 is not the text that was approved \(locales\/en\/release\.json\)/);
  says((s) => rmSync(`${s.dir}/ja/manifesto.json`), /locales\/ja\/manifesto\.json is missing/);
  says((s) => rmSync(`${s.dir}/ja`, { recursive: true }), /is published, but locales\/ja\/ is missing/);
  assert.match(build(base, ['--release', '--languages', 'en'], good.out).text, /published language "ja" cannot be left out/);
});

test('a damaged book, question or file name stops the build with the exact place', () => {
  const base = locales(['ja']), book = (s) => `${s.dir}/ja/manifesto.json`;
  const says = (f, why) => { const s = copy(base); f(s); const r = build(s, ['--release', '--local', 'ja']); assert.equal(r.code, 1, String(why)); assert.match(r.text, why); };
  says((s) => change(book(s), (b) => { b.chapters[0].blocks.splice(4, 1); }), /these addresses of edition beta-1\.1 are missing: p1-5\./);
  says((s) => change(book(s), (b) => { b.chapters[0].blocks[4].id = 'p1-5x'; }), /are missing: p1-5\.[\s\S]*are not in edition beta-1\.1: p1-5x\./);
  says((s) => change(book(s), (b) => { [b.chapters[1], b.chapters[2]] = [b.chapters[2], b.chapters[1]]; }), /paragraphs stand in another order/);
  says((s) => change(book(s), (b) => { b.language = 'ko'; }), /the book is marked as "ko"/);
  says((s) => change(`${s.dir}/ja/questions.json`, (q) => { q.push(q[0]); }), /the questions are "independence,power,judgment,scarcity,third,independence"/);
  says((s) => change(`${s.dir}/ja/questions.json`, (q) => { q.reverse(); }), /in this order/);
  says((s) => change(`${s.dir}/ja/questions.json`, (q) => { q[0].passage_id = 'p1-1'; }), /question "independence" needs its text, and nothing else/);
  says((s) => { const f = `${s.dir}/ja/documents/GOVERNANCE.md`; write(f, read(f).replace(/^## .*$/m, '')); }, /GOVERNANCE\.md: the translation has other headings than the source/);
  says((s) => change(s.vercel, (v) => { v.headers = v.headers.filter((h) => h.source !== '/ja/downloads/manifesto.html'); }), /vercel\.json gives \/ja\/downloads\/manifesto\.html the file name of the address, expected "manifesto-ja\.html"/);
});

// --- Ten at once
const ten = locales(TEN, { approve: true, publish: true });
test('ten languages in one release: addresses, direction, metadata and no words of a neighbour', async () => {
  const r = build(ten, ['--release']); assert.equal(r.code, 0, r.text); const dist = r.out, origin = 'https://manifesto-human.ai', all = ['en', ...TEN], pre = (t) => (t === 'en' ? '' : t.toLowerCase());
  const SCRIPT = { ja: /[\u30a0-\u30ff]/, ar: /[\u0600-\u06ff]/, he: /[\u0590-\u05ff]/, hi: /[\u0900-\u097f]/, el: /[\u0370-\u03ff]/, ko: /[\uac00-\ud7af]/, 'zh-Hant-TW': /[\u4e00-\u9fff]/ };
  const home = (t) => `${origin}${t === 'en' ? '/' : `/${pre(t)}`}`, url = (t, p) => (p ? `${origin}${pre(t) && `/${pre(t)}`}/${p}` : home(t)), ids = attrs(page(dist, '', 'manifesto'), '', 'id').filter((x) => !x.startsWith('ui-'));
  for (const t of all) {
    for (const p of PAGES) {
      const html = page(dist, pre(t), p), at = `${t} /${p}`;
      assert.equal(attrs(html, 'html', 'lang')[0], t, at); assert.equal(attrs(html, 'html', 'dir')[0], ['ar', 'he'].includes(t) ? 'rtl' : 'ltr', at);
      assert.ok(html.includes(`<link rel="canonical" href="${url(t, p)}">`), at);
      const have = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((m) => [m[1], m[2]]); assert.deepEqual(new Map(have), new Map([...all.map((x) => [x, url(x, p)]), ['x-default', url('en', p)]]), at); assert.equal(have.length, 11, at);
      assert.equal(new Set(attrs(html, '', 'id')).size, attrs(html, '', 'id').length, at);
      // The list of languages is the only place where another language speaks. Without it, no other alphabet is left.
      const own = html.replace(/<nav class="langs"[\s\S]*?<\/nav>/g, '').replace(/aria-label="[^"]*"/g, ''); for (const [x, re] of Object.entries(SCRIPT)) if (x !== t) assert.doesNotMatch(own, re, `${at} has words of ${x}`);
      assert.doesNotMatch(html, /undefined|\[object|NaN|\{[a-z_]+\}/, at);
      for (const h of attrs(html.replace(/<nav class="langs"[\s\S]*?<\/nav>/g, '').replace(/<a class="pair"[^>]*>/g, ''), 'a', 'href')) if (h.startsWith('/')) assert.ok(t === 'en' ? !TEN.some((x) => h.startsWith(`/${x.toLowerCase()}/`)) : h === `/${pre(t)}` || h.startsWith(`/${pre(t)}/`) || h.startsWith(`/${pre(t)}#`) || h.startsWith('/licences/') || (p === 'evolution' && /^\/evolution\/[a-z0-9-]+$/.test(h) && existsSync(`${root}/docs/evolution/cases/${h.split('/').at(-1)}.json`) && html.includes(`<a href="${h}" hreflang="en">English</a>`)), `${at} → ${h}`);
    }
    const dir = pre(t) ? `${dist}/${pre(t)}` : dist, web = read(`${dir}/manifesto/index.html`), p = json(`${dir}/project.json`);
    assert.deepEqual(attrs(web, '', 'id').filter((x) => !x.startsWith('ui-')), ids, t); assert.deepEqual(readMarkdown(read(`${dir}/manifesto.md`)), readHtml(web)); assert.deepEqual(readHtml(read(`${dir}/downloads/manifesto.html`)), readHtml(web));
    assert.equal(p.language, t); assert.equal(p.schema_version, 2); assert.equal(p.available_versions.length, 10); assert.equal(p.canonical_url, home(t)); assert.equal(read(`${dir}/manifesto.md`).trimEnd().split('\n').at(-1), p.complete_text.last_line_of_markdown);
    for (const d of p.documents) { const b = readFileSync(dist + d.url.slice(origin.length)); assert.equal(b.length, d.bytes); assert.equal(sha256(b), d.sha256); }
    assert.equal((web.match(/class="pair"/g) || []).length, 9 * 246);
    assert.equal(new Set(attrs(web, '', 'data-gh-question')).size, 1);
  }
  const map = read(`${dist}/sitemap.xml`); const locs = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]), chapters = json(`${root}/manifesto/manifesto.json`).chapters.map((c) => `/manifesto/chapters/${c.id}`);
  const officialCases = readdirSync(`${root}/docs/evolution/cases`).filter(f => f.endsWith('.json')).map(f => `/evolution/${f.slice(0,-5)}`); assert.equal(locs.length, 330 + officialCases.length); assert.doesNotMatch(map, /hreflang|lastmod|404|downloads/); // 12 pages and 21 chapters in each of ten languages, from one generator
  assert.deepEqual(new Set(locs), new Set([...all.flatMap((t) => [...PAGES.map((p) => url(t, p)), ...chapters.map((c) => url(t, c.slice(1)))]), ...officialCases.map(c => origin + c)]));
  for (const t of all) for (const c of chapters) {
    const at = `${pre(t) && `${pre(t)}/`}${c.slice(1)}`, html = read(`${dist}/${at}/index.html`);
    assert.deepEqual([attrs(html, 'html', 'lang')[0], attrs(html, 'html', 'dir')[0]], [t, ['ar', 'he'].includes(t) ? 'rtl' : 'ltr'], at); assert.ok(html.includes(`<link rel="canonical" href="${url(t, c.slice(1))}">`), at);
    assert.deepEqual([...html.matchAll(/hreflang="([^"]+)" href="(https:[^"]+)">/g)].map((x) => `${x[1]} ${x[2]}`).sort(), [...all.map((x) => `${x} ${url(x, c.slice(1))}`), `x-default ${url('en', c.slice(1))}`].sort(), at);
    assert.equal((html.match(/src="\/assets\/languages\.js"/g) || []).length, 1, at); assert.equal((html.match(/_vercel\/insights/g) || []).length, 1, at);
  }
  // One counter on each published page, none on an error page or in a book that is saved to a computer.
  for (const f of files(dist).filter((x) => x.endsWith('.html'))) assert.equal((read(`${dist}/${f}`).match(/_vercel\/insights/g) || []).length, /404\.html$|downloads\/|evolution\/editions\//.test(f) ? 0 : 1, f);
  const s = await start(0, dist, ten.vercel), at = `http://127.0.0.1:${s.address().port}`, get = (x) => fetch(at + x, { redirect: 'manual' });
  try {
    const names = new Set(); for (const t of TEN) { const x = await get(`/${pre(t)}/downloads/manifesto.html`); names.add(x.headers.get('content-disposition')); assert.equal((await get(`/${pre(t)}/manifesto.md`)).headers.get('content-type'), 'text/markdown; charset=utf-8'); const back = await get(`/${pre(t)}/`); assert.equal(back.status, 308); assert.equal(back.headers.get('location'), `/${pre(t)}`); }
    assert.equal(names.size, 9); assert.equal((await get('/xx')).status, 404); const lost = await (await get('/ja/nowhere')).text(); for (const t of TEN) assert.ok(lost.includes(`href="/${pre(t)}" hreflang="${t}"`));
  } finally { s.close(); }
});

test('taking one language back leaves the others byte for byte, apart from the lists of languages', () => {
  const set = locales(['ja', 'ar'], { approve: true, publish: true }), two = build(set, ['--release']), less = copy(set); change(`${less.dir}/registry.json`, (r) => { r.published = ['en', 'ar']; });
  const one = build(less, ['--release']); assert.equal(one.code, 0, one.text); assert.ok(!files(one.out).some((f) => /(^|\/)ja\/|-ja\./.test(f)));
  for (const f of ['manifesto.md', 'downloads/manifesto.html', 'ar/manifesto.md', 'ar/downloads/manifesto.html', 'assets/ar/actions.js']) assert.deepEqual(readFileSync(`${one.out}/${f}`), readFileSync(`${two.out}/${f}`), f);
  assert.doesNotMatch(files(one.out).filter((f) => /\.(html|json|txt|xml|js|css)$/.test(f)).map((f) => read(`${one.out}/${f}`)).join(''), /\/ja\b/);
});

// --- Import in another language
test('the import reads another language by its own words, checks the map and adds the two questions once', () => {
  const s = locales(['ja']), dir = temp(); change(`${s.dir}/ja/language.json`, (l) => { l.import = { contents: '目次', back: '戻る', after_title: '二つの問い', date: '{year}年{month}月{day}日', months: Array.from({ length: 12 }, (_, i) => String(i + 1)) }; }); rmSync(`${s.dir}/ja/manifesto.json`);
  const html = betaBook().replace('lang="en"', 'lang="ja"').replace('aria-label="Contents"', 'aria-label="目次"').replaceAll('Back to contents', '戻る').replace('2&nbsp;January&nbsp;2030', '2030年1月2日').replace(/<aside[\s\S]*?<\/aside>/, ''), file = write(`${dir}/b.html`, html), after = save(`${dir}/after.json`, [{ id: 'q-one', ja: '一？' }, { id: 'q-two', ja: '二？' }]);
  const go = (f = file, ...more) => runReal('import.mjs', [f, '--locales', s.dir, '--lang', 'ja', '--edition', 't-1', '--after', after, ...more]), first = go(); assert.equal(first.code, 0, first.text);
  const m = json(`${s.dir}/ja/manifesto.json`); assert.deepEqual([m.language, m.edition_date, m.approved, m.released_at, m.after.title, m.after.units.map((u) => u.id).join()], ['ja', '2030-01-02', false, null, '二つの問い', 'q-one,q-two']);
  const text = (u) => u.inline.map((x) => (typeof x === 'string' ? x : x.c.join(''))).join('').replace(/\s+/g, ' ').trim(), map = { sha256: sha256(readFileSync(file)), title: m.title, edition: m.edition_line, signature: 'Someone, Nowhere', parts: m.parts.map((p) => ({ id: p.id, title: `${p.label} ${p.title}`, chapters: p.chapters.map((id) => { const c = m.chapters.find((x) => x.id === id); return { id, title: `${c.label} ${c.title.join('')}`, paragraphs: units({ chapters: [c], notes: [], signature: [] }).map((u, i) => ({ id: u.id, position: i + 1, sha256_text: sha256(text(u)) })) }; }) })) };
  const at = (x, n = '') => save(`${dir}/map${n}.json`, x), ok = go(file, '--map', at(map)); assert.equal(ok.code, 0, ok.text);
  const wrong = (f, why, source = html) => { const before = read(`${s.dir}/ja/manifesto.json`), r = go(write(`${dir}/w.html`, f(source)), '--map', at({ ...map, sha256: sha256(f(source)) }, 'w'), '--accept-changes'); assert.equal(r.code, 1, String(why)); assert.match(r.text, why); assert.equal(read(`${s.dir}/ja/manifesto.json`), before); };
  wrong((x) => x.replace('The last paragraph.', 'The last paragraph!'), /p2-1: the text differs from the map/);
  wrong((x) => x.replace('<p id="p1-3">See <a href="#p1-1">the start</a>.</p>', ''), /p1-3/); wrong((x) => x.replaceAll('p1-4', 'p1-5'), /the map says p1-4, the file has p1-5/);
  wrong((x) => x.replace('<blockquote>', '<blockquote><p>'), /./); wrong((x) => x.replace('lang="ja"', 'lang="ko"'), /Expected <html lang="ja">, found "ko"/);
  assert.match(go(file, '--map', at({ ...map, sha256: '0' }, '0')).text, /not the one the map describes/); assert.match(go(file, '--approved').text, /belong to release\.json, not to the import/);
  const twice = write(`${dir}/t.html`, betaBook().replace('lang="en"', 'lang="ja"').replace('aria-label="Contents"', 'aria-label="目次"').replaceAll('Back to contents', '戻る')); assert.match(go(twice).text, /already has questions after reading/);
  assert.match(go(write(`${dir}/broken.html`, html.replace('<p id="p2-1">', '<p id="p2-1" id="x">'))).text, /the HTML is broken: duplicate-attribute/);
});

test('English stays as it was released: the same bytes of the book', () => {
  const m = json(`${root}/manifesto/manifesto.json`), r = json(`${root}/locales/en/release.json`); assert.equal(contentHash(m), r.text.sha256);
  const out = `${temp()}/dist`, b = runReal('build.mjs', ['--release', '--sample', '--out', out]); assert.equal(b.code, 1); // the sample can never be released
  const x = build({ dir: `${root}/locales`, vercel: `${root}/vercel.json` }, ['--release', '--languages', json(`${root}/locales/registry.json`).published.join()]); assert.equal(x.code, 0, x.text);
  // The saved book carries the scripts of the page. Its sum last changed with two notices: what happens to a draft, and a forgotten place.
  assert.equal(sha256(readFileSync(`${root}/docs/evolution/snapshots/beta-1.0.md`)), 'c33050258f7a1ca3be8d89942d9c429f773260642b067a0d1c8d4321394d6079');
  assert.equal(sha256(readFileSync(`${x.out}/manifesto.md`)), 'dd94f9286e0f4bf9b1808b7c7fcc6d4dd645af61cf19379572600a99edbc036d');
  assert.equal(sha256(readFileSync(`${x.out}/downloads/manifesto.html`)), '8615b3b42889c57c9b8470197d1d9c29f1aabe251feb72efc6b21cc9b97dd37c');
});
