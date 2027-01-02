// The page about changes as it stands: the recorded edition, the checks of the records and the links to older editions.
// There are no invented records here. Wordings are compared with letters that mean nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync, cpSync } from 'node:fs';
import { parse } from 'parse5';
import { root, temp, read, write, runReal } from './helpers.mjs';
import { json, save, change, locales, build, documentsFor } from './fixtures.mjs';
import { start } from '../scripts/serve.mjs';
import { formProblems, confirmWordings, editionRedirects, firstRevisionApplies } from '../scripts/evolution.mjs';
import { sha256, historyUnits, units } from '../scripts/model.mjs';

const files = (d, p = '') => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`, `${p}${f}/`) : [p + f]));
const words = (html) => { const o = []; (function w(n) { if (['script', 'style'].includes(n.tagName)) return; if (n.nodeName === '#text') o.push(n.value); (n.childNodes || []).forEach(w); })(parse(html)); return o.join(' ').replace(/\s+/g, ' '); };
const tags = (html) => { const o = []; (function w(n) { if (n.attrs) o.push({ tag: n.tagName, ...Object.fromEntries(n.attrs.map((a) => [a.name, a.value])) }); (n.childNodes || []).forEach(w); })(parse(html)); return o; };
const copyOf = () => { const d = `${temp()}/evolution`; cpSync(`${root}/docs/evolution`, d, { recursive: true }); return d; };

test('the project as it is: recorded releases and a page that says what is recorded without dead ends', () => {
  const r = build(locales([]), ['--release']), dist = r.out; assert.equal(r.code, 0, r.text);
  const html = read(`${dist}/evolution/index.html`), v = json(`${dist}/evolution.json`), reg = json(`${root}/docs/evolution/registry.json`), last = reg.releases.at(-1), book = json(`${root}/manifesto/manifesto.json`);
  assert.equal(sha256(readFileSync(`${root}/docs/evolution/snapshots/beta-1.0.md`)), 'c33050258f7a1ca3be8d89942d9c429f773260642b067a0d1c8d4321394d6079'); assert.equal(readFileSync(`${root}/docs/evolution/snapshots/beta-1.0.json`).length, reg.releases[0].book.bytes);
  assert.deepEqual([v.current.edition, v.current.released_at, last.edition, last.date], [book.edition, book.released_at, book.edition, book.released_at]); assert.ok(words(html).includes(v.answer) && words(html).includes(v.completeness));
  for (const w of v.respond) assert.ok(w.url && tags(html).some((x) => x.tag === 'a' && x.href === w.url), w.kind);
  if (!v.cases.length) { assert.doesNotMatch(html, /class="filters"|<select|evolution\.js"|id="(records|dates|paragraphs)"/); for (const p of ['manifesto', 'manifesto/chapters/ch-poka']) assert.ok(!tags(read(`${dist}/${p}/index.html`)).some((x) => x.tag === 'a' && /^History/.test(x['aria-label'] || '')), p); }
  for (const p of ['manifesto', 'participate', 'governance', 'manifesto/chapters/ch-poka', 'rights']) assert.ok(tags(read(`${dist}/${p}/index.html`)).some((x) => x.tag === 'a' && x.href === '/evolution'), p); assert.equal(tags(read(`${dist}/manifesto/index.html`)).filter((x) => x.tag === 'a' && x.href === '/evolution').length, 3);
});

test('a snapshot that was changed, a snapshot that is missing and a text that is not the recorded one stop the build', () => {
  for (const [edit, message] of [
    [(d) => write(`${d}/snapshots/beta-1.0.json`, read(`${d}/snapshots/beta-1.0.json`).replace('"chapters"', '"chapterz"')), /releases\[0\]\.book\.sha256: .*never changes/],
    [(d) => write(`${d}/snapshots/beta-1.0.md`, `${read(`${d}/snapshots/beta-1.0.md`)}\n`), /releases\[0\]\.markdown\.bytes/],
    [(d) => change(`${d}/registry.json`, (r) => { r.releases[0].book.file = 'snapshots/nothing.json'; }), /book\.file: the snapshot snapshots\/nothing\.json is missing/],
    [(d) => change(`${d}/registry.json`, (r) => { r.state = 'x'; }), /registry\.json: state: is not a known field/]]) { const d = copyOf(); edit(d); const r = runReal('record.mjs', ['--evolution', d]); assert.equal(r.code, 1, r.text); assert.match(r.text, message); }
});

test('records marked as invented never get into a build, a release or a host', () => {
  const d = copyOf(); change(`${d}/registry.json`, (r) => { r.fictional = true; }); const out = `${temp()}/dist`;
  for (const [args, env] of [[['--release'], {}], [[], { VERCEL: '1', VERCEL_ENV: 'preview' }]]) { const r = runReal('build.mjs', ['--evolution', d, ...args, '--out', out], env); assert.equal(r.code, 1); assert.match(r.text, /training records/); } assert.ok(!existsSync(out));
});

// before, after, moved, also, wordings → what is wrong. Letters only.
const M = (o) => new Map(Object.entries(o)), check = (before, after, wordings, moved = {}, also = []) => { const r = confirmWordings({ before: M(before), after: M(after), moved: M(moved), also, wordings }); return { wrong: [...r.wrong.values()].flat().join(' '), covered: [...r.covered].sort().join() }; };
const at = (text, words, more) => ({ key: 'w', ids: ['a'], start: [...text].findIndex((_, i) => text.slice(i).startsWith(words)), end: text.indexOf(words) + words.length, ...more });
test('a wording counts as released only if the old text with this wording put in is the new text, word for word', () => {
  const A = 'aa bb cc dd', put = at(A, 'bb', { text: 'xx yy' });
  assert.deepEqual(check({ a: A, z: 'zz' }, { a: 'aa xx yy cc dd', z: 'zz' }, [put]), { wrong: '', covered: 'a' });
  for (const [name, after, also] of [['another wording came out', 'aa xx qq cc dd'], ['another word of the same paragraph changed', 'aa bb cc ee'], ['nothing changed', A], ['a further change that nobody named', 'aa xx yy cc ee'], ['a named further change without the accepted words', 'aa bb cc ee', ['a']]]) assert.match(check({ a: A }, { a: after }, [put], {}, also).wrong, /is not what came out in a/, name);
  for (const after of ['aa xx yy cc ee', 'qq aa xx yy cc dd', 'aa xx yy cc dd qq', 'aa "xx yy" cc dd']) assert.match(check({ a: A }, { a: after }, [put], {}, ['a']).wrong, /also_changed overlaps accepted wording/);
  assert.match(check({ a: A }, { a: 'aa xx yy cc dd' }, [put], {}, ['a']).wrong, /also_changed overlaps accepted wording/);
  assert.equal(check({ a: A, z: 'zz' }, { a: 'aa xx yy cc dd', z: 'ww' }, [put], {}, ['z']).wrong, '');
  assert.match(check({ a: 'aa bb cc' }, { a: 'aa cc yy' }, [at('aa bb cc', 'bb', { remove: true })], {}, ['a']).wrong, /also_changed overlaps accepted wording/); assert.match(check({ a: A }, { a: 'aa bb cc ee' }, [at(A, 'bb', { text: 'bb' })]).wrong, /already in the edition before/);
});
test('split, joined, removed and repeated wordings are compared as a whole', () => {
  const whole = (text, ids = ['a']) => ({ key: 'w', ids, text });
  assert.deepEqual(check({ a: 'aa bb' }, { b: 'aa', c: 'bb xx' }, [whole('aa\n\nbb xx')], { a: ['b', 'c'] }), { wrong: '', covered: 'a,b,c' }); assert.match(check({ a: 'aa bb' }, { b: 'aa', c: 'bb yy' }, [whole('aa\n\nbb xx')], { a: ['b', 'c'] }).wrong, /b, c/);
  for (const id of ['a', 'b', 'c']) assert.match(check({ a: 'aa bb' }, { b: 'aa', c: 'bb xx' }, [whole('aa\n\nbb xx')], { a: ['b', 'c'] }, [id]).wrong, /also_changed overlaps accepted wording/);
  for (const id of ['a', 'b', 'c']) assert.match(check({ a: 'aa', b: 'bb' }, { c: 'xx bb' }, [whole('xx')], { a: ['c'], b: ['c'] }, [id]).wrong, /also_changed overlaps accepted wording/);
  const join = { a: ['c'], b: ['c'] }; assert.equal(check({ a: 'aa', b: 'bb' }, { c: 'aa bb' }, [whole('aa bb', ['a', 'b'])], join).wrong, 'the accepted wording "w" is already in the edition before.'); assert.equal(check({ a: 'aa', b: 'bb' }, { c: 'xx bb' }, [whole('xx')], join).wrong, ''); assert.match(check({ a: 'aa', b: 'bb' }, { c: 'xx' }, [whole('xx')], join).wrong, /Expected: "xx bb"/);
  assert.equal(check({ a: 'aa', b: 'bb' }, { b: 'bb' }, [{ key: 'w', ids: ['a'], remove: true }], { a: [] }).wrong, ''); assert.match(check({ a: 'aa', b: 'bb' }, { a: 'aa', b: 'bb' }, [{ key: 'w', ids: ['a'], remove: true }]).wrong, /is not what came out/); assert.equal(check({ a: 'aa bb cc' }, { a: 'aa cc' }, [at('aa bb cc', 'bb', { remove: true })]).wrong, '');
  const two = (x, y) => [{ key: 'one', ids: ['a'], text: x }, { key: 'two', ids: ['a'], text: y }]; assert.equal(check({ a: 'aa' }, { a: 'xx' }, two('xx', 'xx')).wrong, ''); assert.match(check({ a: 'aa' }, { a: 'xx' }, two('xx', 'yy')).wrong, /Agree on one text/);
  const far = 'aa bb cc dd', both = [{ ...at(far, 'aa', { text: 'xx' }), key: 'one' }, { ...at(far, 'dd', { text: 'yy' }), key: 'two' }]; assert.equal(check({ a: far }, { a: 'xx bb cc yy' }, both).wrong, ''); assert.match(check({ a: far }, { a: 'xx bb cc dd' }, both).wrong, /"two" is not what came out/);
});

test('links with an edition: an earlier one leads to its own words, an unknown one to a page that says so, others stay', async () => {
  const r = build(locales([]), ['--release']); assert.equal(r.code, 0, r.text); const book = json(`${root}/manifesto/manifesto.json`).edition, lang = { path: (p) => p };
  const rules = (current) => save(`${temp()}/vercel.json`, { ...json(`${root}/vercel.json`), redirects: editionRedirects(lang, [{ edition: book }], current) }), to = async (settings, path) => { const s = await start(0, r.out, settings); try { const x = await fetch(`http://127.0.0.1:${s.address().port}${path}`, { redirect: 'manual' }); return [x.status, x.headers.get('location')]; } finally { s.closeAllConnections?.(); s.close(); } };
  const now = `${root}/vercel.json`; assert.deepEqual(await to(now, `/manifesto?edition=${book}`), [200, null]); assert.deepEqual(await to(now, '/manifesto'), [200, null]); assert.deepEqual(await to(now, '/manifesto?edition='), [200, null]); assert.deepEqual(await to(now, '/manifesto?other=1'), [200, null]);
  assert.deepEqual(await to(now, '/manifesto?edition=beta-1.0'), [307, '/evolution/editions/beta-1.0?edition=beta-1.0']);
  for (const odd of ['beta-9.9', 'beta-1x0', 'xbeta-1.0', 'beta-1.0.1']) assert.deepEqual(await to(now, `/manifesto?edition=${odd}`), [307, `/evolution/editions?edition=${odd}`]);
  const next = rules('next-1'); assert.deepEqual(await to(next, `/manifesto?edition=${book}`), [307, `/evolution/editions/${book}?edition=${book}`]); assert.deepEqual(await to(next, '/manifesto?edition=next-1'), [200, null]); assert.deepEqual(await to(next, '/manifesto?edition=beta-1x0'), [307, '/evolution/editions?edition=beta-1x0']);
  // The page for an unknown edition is closed to search engines and is not in the map.
  const html = read(`${r.out}/evolution/editions/index.html`); assert.match(words(html), /not recorded here/); assert.match(html, /name="robots" content="noindex/); assert.doesNotMatch(html, /rel="canonical"|_vercel/); assert.doesNotMatch(read(`${r.out}/sitemap.xml`), /editions/); assert.ok(tags(html).some((x) => x.href === `/evolution/editions/${book}`));
  // A release stops if the settings of the host do not lead the old links to their words.
  const set = locales([]); for (const edit of [(v) => { delete v.redirects; }, (v) => { v.redirects.find(r => r.source === '/manifesto' && r.missing).missing[0].value = '^other$'; }]) { change(set.vercel, edit); const b = runReal('build.mjs', ['--release', '--locales', set.dir, '--vercel', set.vercel, '--docs', documentsFor(set), '--out', `${temp()}/dist`]); assert.equal(b.code, 1); assert.match(b.text, /vercel\.json: redirects: .*npm run evolution -- links/); save(set.vercel, json(`${root}/vercel.json`)); }
});

test('the template for the first record has the form of a case and stays outside the records', () => {
  const t = json(`${root}/docs/evolution/case-template.json`), rule = json(`${root}/docs/evolution/schema.json`).$defs.case; assert.ok(!existsSync(`${root}/docs/evolution/cases/case-template.json`));
  // Every field of the template is known, and it cannot be taken for a record by mistake: the places to fill in are not valid.
  const bad = formProblems(t, rule); assert.ok(bad.length); for (const b of bad) assert.match(b, /expected form|not one of|longer|short/, b);
});

test('the first-revision exception is explicit, limited to beta-1.0 → beta-1.1 EN and does not turn a source into a public discussion', () => {
  assert.ok(firstRevisionApplies('en','en',1,'beta-1.0','beta-1.1'));
  for (const a of [['en','ru',1,'beta-1.0','beta-1.1'], ['en','en',2,'beta-1.1','beta-1.2'], ['en','en',1,'beta-1.0','beta-1.2'], ['en','en',0,'beta-1.0','beta-1.1']]) assert.equal(firstRevisionApplies(...a), false);
  const d = copyOf(), casePath = d + '/cases/test-first-revision.json';
  const c = {
    schema_version: 1, id: 'test-first-revision', kind: 'original', first_revision_exception: true,
    fragments: [{id:'one', language:'en', edition:'beta-1.0', paragraph:'limits-of-care'}],
    proposals: [{id:'wording', fragment:'one', text:'Replace this question only in a test.'}],
    events: [{id:'q',date:'2027-01-02',type:'question'},{id:'d',date:'2027-01-02',type:'decision',proposals:['wording'],decision:{outcome:'accepted',interest:'none_known',stepped_aside:'not_needed',by:'keeper',review:'unavailable'},links:[{role:'source',url:'https://github.com/Inposibl/manifesto-human.ai'}]}],
    text:{title:'A temporary test record',origin:'A test of the disclosed first-revision exception, not a real public discussion.',events:{q:{summary:'Test question.'},d:{summary:'Test decision.',subject:'Test only.',options:['One','Two'],reasons:'Test reason.',objections:'Test objection.',revisit:'Test condition.'}}}
  };
  save(casePath,c); let r=runReal('record.mjs',['--evolution',d]); assert.equal(r.code,0,r.text);
  const normal=structuredClone(c);delete normal.first_revision_exception;save(casePath,normal);r=runReal('record.mjs',['--evolution',d]);assert.equal(r.code,1,r.text);assert.match(r.text,/names the discussion/);
  const pretend=structuredClone(c);pretend.discussion={url:'https://github.com/Inposibl/manifesto-human.ai/discussions/1',state:'open'};save(casePath,pretend);r=runReal('record.mjs',['--evolution',d]);assert.equal(r.code,1);assert.match(r.text,/first_revision_exception/);
  const later=structuredClone(c);later.fragments[0].edition='beta-1.2';save(casePath,later);r=runReal('record.mjs',['--evolution',d]);assert.equal(r.code,1);assert.match(r.text,/first_revision_exception/);
});
test('history includes the two after-reading questions separately without inflating the book count',() => {
  const old=json(root+'/manifesto/manifesto.json'), h=historyUnits(old), u=units(old);
  assert.equal(h.length,u.length+2);
  assert.deepEqual(h.slice(-2).map(x=>x.id),['need-to-develop','limits-of-care']);
  const a = new Map(h.map(x=>[x.id,x.inline.join('')])), b=new Map(a);
  b.set('limits-of-care','A new test question.');
  assert.match(confirmWordings({before:a,after:b,wordings:[{key:'q',ids:['limits-of-care'],text:'Another question.'}]}).wrong.get('q').join(),/is not what came out/);
  assert.equal(confirmWordings({before:a,after:b,wordings:[{key:'q',ids:['limits-of-care'],text:'A new test question.'}]}).wrong.size,0);
});
