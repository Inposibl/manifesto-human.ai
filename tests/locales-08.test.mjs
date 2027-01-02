// №08. The three interfaces es-419, zh-Hans and zh-Hant-TW, and the shared code they needed.
// Everything that imitates a language runs on test fixtures in a temporary folder. The tests about the project itself
// are skipped while its locales/ has not received the three folders, so the same file runs on a clean BASE.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync, cpSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { root, temp, read, write, runReal, betaBook, blankQuestions } from './helpers.mjs';
import { locales, build, documentsFor, change, copy, json, save, rmSync } from './fixtures.mjs';
import { registry, dictionaryProblems } from '../scripts/languages.mjs';
import { adaptBeta } from '../scripts/adapt.mjs';
import { parseManuscript, readMarkdown, readHtml, expected, partName, plain, sha256, stats, contentHash } from '../scripts/model.mjs';
import { toHtml } from '../scripts/markdown.mjs';
import { seoRegistry, canonicalDownloadHeaders } from '../scripts/seo.mjs';
import { partHeading, long } from '../scripts/pages.mjs';
import { start } from '../scripts/serve.mjs';
import { fixture, build as seoBuild } from './seo-fixture.mjs';

const TAGS = ['es-419', 'zh-Hans', 'zh-Hant-TW'], here = TAGS.every((t) => existsSync(`${root}/locales/${t}/manifesto.json`));
const OWN = { 'es-419': ['Español (Latinoamérica)', '/es', 'es', 'spaces'], 'zh-Hans': ['简体中文', '/zh', 'zh-Hans', 'segments'], 'zh-Hant-TW': ['繁體中文（台灣）', '/zh-hant-tw', 'zh-Hant-TW', 'segments'] };
const currentPublished = TAGS.every(t => registry().published.includes(t));
const closedSet = () => {
  const dir=temp(); cpSync(`${root}/locales`,`${dir}/locales`,{recursive:true}); cpSync(`${root}/vercel.json`,`${dir}/vercel.json`);
  const set={dir:`${dir}/locales`,vercel:`${dir}/vercel.json`};
  change(`${set.dir}/registry.json`,r=>{r.published=['en']});
  for(const tag of TAGS){
    change(`${set.dir}/${tag}/language.json`,r=>{r.availability='local'});
    change(`${set.dir}/${tag}/release.json`,r=>{Object.assign(r,{kind:'INTERFACE TEST',released_at:null,text:{approved:false,edition:null,sha256:null},rights:{confirmed:false,edition:null,sha256:null},questions:{edition:null,sha256:null}})});
    rmSync(`${set.dir}/${tag}/evolution`,{recursive:true,force:true});
  }
  return set;
};
const files = (d, p = '') => readdirSync(d).flatMap((f) => (statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`, `${p}${f}/`) : [p + f]));
const prints = (d) => Object.fromEntries(files(d).sort().map((f) => [f, sha256(readFileSync(`${d}/${f}`))]));
const ZH = { contents: '目录', back: '返回目录', part_separator: '　', months: Array.from({ length: 12 }, (_, i) => String(i + 1)), date: '{year}年{month}月{day}日' };
const AFTER = { title: 'Two questions', questions: [{ id: 'q-one', 'zh-Hans': 'Q1?' }, { id: 'q-two', 'zh-Hans': 'Q2?' }] };
// A small book in the layout of the beta edition, written the Chinese way: an ideographic space between the label of a part and its title.
const cjkBook = () => betaBook().replace('lang="en"', 'lang="zh-Hans"').replace('aria-label="Contents"', 'aria-label="目录"').replaceAll('Back to contents', '返回目录')
  .replace('Test edition. 2&nbsp;January&nbsp;2030', '测试版。2030年1月2日')
  .replace('Part One. First half', '第一部　First half').replace('Part Two. Second half', '第二部　Second half')
  .replace('<span>Part One</span> First half', '<span>第一部</span> First half').replace('<span>Part Two</span> Second half', '<span>第二部</span> Second half')
  .replace('<h2 id="after-reading-title">Afterwards</h2><p id="q-one">First question?</p><p id="q-two">Second question?</p>', '<h2 id="after-reading-title">Two questions</h2><p id="q-one">Q1?</p><p id="q-two">Q2?</p>');
// A test folder with English and zh-Hans configured the Chinese way, without a book: the import writes it.
// The fixture's record and questions are made for the whole book; the small book below has its own edition and no paragraphs for questions.
const zhSet = () => { const s = locales(['zh-Hans']); change(`${s.dir}/zh-Hans/language.json`, (l) => { l.import = ZH; l.word_count = 'segments'; }); change(`${s.dir}/zh-Hans/release.json`, (r) => { r.edition = 't-1'; r.corresponds_to = null; }); rmSync(`${s.dir}/zh-Hans/manifesto.json`); return s; };
const importZh = (s, file, after) => runReal('import.mjs', [file, '--locales', s.dir, '--lang', 'zh-Hans', '--edition', 't-1', '--after', after]);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('the contents of a Chinese book join the label of a part and its title with an ideographic space, and every format reads it back the same way', () => {
  const s = zhSet(), dir = temp(), file = write(`${dir}/book.html`, cjkBook()), after = save(`${dir}/after.json`, AFTER);
  const r = importZh(s, file, after); assert.equal(r.code, 0, r.text);
  const m = json(`${s.dir}/zh-Hans/manifesto.json`), L = registry(s.dir).get('zh-Hans');
  assert.deepEqual([m.parts.map((p) => p.label), m.edition_date, m.edition_line], [['第一部', '第二部'], '2030-01-02', '测试版。2030年1月2日']);
  assert.equal(partName(m.parts[0], L), '第一部　First half'); assert.equal(partName(m.parts[0]), '第一部. First half'); // without a language: the English form
  assert.deepEqual(expected(m, L).find(([id]) => id === 'part1'), ['part1', '第一部　First half']);
  assert.equal(partHeading(m.parts[0], L), '<span class="no">第一部</span><span class="sr">　</span>First half');
  assert.equal(partHeading(m.parts[0], registry(s.dir).get('en')), '<span class="no">第一部<span class="sr">.</span></span> First half'); // English keeps its hidden dot
  const blank = write(`${dir}/questions.json`, JSON.stringify(blankQuestions())), b = runReal('build.mjs', ['--locales', s.dir, '--vercel', s.vercel, '--docs', documentsFor(s), '--local', 'zh-Hans', '--questions', blank, '--out', `${dir}/dist`]); assert.equal(b.code, 0, b.text);
  const built = `${dir}/dist`, md = read(`${built}/zh-hans/manifesto.md`), web = read(`${built}/zh-hans/manifesto/index.html`), off = read(`${built}/zh-hans/downloads/manifesto.html`);
  assert.match(md, /^## \[part1\] 第一部　First half$/m); assert.match(md, /^## \[part2\] 第二部　Second half$/m);
  assert.deepEqual(readMarkdown(md), readHtml(web)); assert.deepEqual(readHtml(off), readHtml(web)); assert.deepEqual(readMarkdown(md), expected(m, L));
  assert.match(web, /<h2 data-unit="part1"><span class="no">第一部<\/span><span class="sr">　<\/span>First half<\/h2>/);
  assert.match(read(`${built}/zh-hans/index.html`), /href="\/zh-hans\/manifesto#part1">第一部　First half</); // the contents on the home page say the same
  // One wrong character in the contents stops the import, and the book on disk is not touched.
  const before = prints(`${s.dir}/zh-Hans`);
  for (const [html, why] of [
    [cjkBook().replace('<a href="#part1">第一部　First half</a>', '<a href="#part1">第一部 First half</a>'), /contents call part1 "第一部 First half", the text calls it "第一部　First half"/],
    [cjkBook().replace('<a href="#part2">第二部　Second half</a>', '<a href="#part2">第二部　Second halff</a>'), /contents call part2 "第二部　Second halff", the text calls it "第二部　Second half"/],
    [cjkBook().replace('<span>第二部</span> Second half', '<span>第二部</span> Second halff'), /contents call part2 "第二部　Second half", the text calls it "第二部　Second halff"/],
    [cjkBook().replace('lang="zh-Hans"', 'lang="zh-Hant"'), /Expected <html lang="zh-Hans">, found "zh-Hant"/],
  ]) { const x = importZh(s, write(`${dir}/wrong.html`, html), after); assert.equal(x.code, 1, String(why)); assert.match(x.text, /Import stopped\. Nothing was changed\./); assert.match(x.text, why); assert.deepEqual(prints(`${s.dir}/zh-Hans`), before, String(why)); }
  // Without the setting the English form holds, so the same book is refused exactly as it was before.
  const old = copy(s); change(`${old.dir}/zh-Hans/language.json`, (l) => { delete l.import.part_separator; });
  const x = importZh(old, file, after); assert.equal(x.code, 1); assert.match(x.text, /contents call part1 "第一部　First half", the text calls it "第一部\. First half"/);
});

test('an --after file names each question in the language being imported; nothing is taken from another language', () => {
  const s = zhSet(), dir = temp(), file = write(`${dir}/book.html`, cjkBook()), at = (x) => save(`${dir}/after.json`, x), q = AFTER.questions;
  assert.equal(importZh(s, file, at(AFTER)).code, 0);
  const before = prints(`${s.dir}/zh-Hans`);
  for (const [x, why] of [
    [{ ...AFTER, questions: [q[0], { id: 'q-two' }] }, /Question "q-two" has no text for "zh-Hans"\. Nothing is taken from another language/],
    [{ ...AFTER, questions: [q[0], { id: 'q-two', 'zh-Hant-TW': 'Q2?' }] }, /Question "q-two" has no text for "zh-Hans" \(the file has "zh-Hant-TW" instead\)/],
    [{ ...AFTER, questions: [q[0], { id: 'q-two', en: 'Q2?' }] }, /\(the file has "en" instead\)/],
    [{ ...AFTER, questions: [q[0], { id: 'q-two', 'zh-Hans': 'Q2!' }] }, /The ids, their order or the texts are not the same/],
    [{ ...AFTER, questions: [...q].reverse() }, /The ids, their order or the texts are not the same/],
    [{ ...AFTER, questions: [q[0], q[0]] }, /Every question needs one id, and no id twice/],
    [{ ...AFTER, questions: [{ id: 'q-one', 'zh-Hans': 'Q1?' }, { 'zh-Hans': 'Q2?' }] }, /Every question needs one id, and no id twice/],
    [{ ...AFTER, title: 'Other' }, /The source calls them "Two questions", the file "Other"/],
    [{ title: 'Two questions' }, /The file has no title or no list of questions/],
    [{ ...AFTER, questions: [q[0]] }, /The ids, their order or the texts are not the same/], // a question lost from the file
    [{ ...AFTER, questions: [{ ...q[0], 'zh-Hans': 'Q{edition}?' }, q[1]] }, /The ids, their order or the texts are not the same/],
  ]) { const r = importZh(s, file, at(x)); assert.equal(r.code, 1, String(why)); assert.match(r.text, /The questions after reading differ from the file given with --after\. /); assert.match(r.text, why); assert.deepEqual(prints(`${s.dir}/zh-Hans`), before, String(why)); }
  // A question lost from the source is a difference too.
  const lost = importZh(s, write(`${dir}/lost.html`, cjkBook().replace('<p id="q-two">Q2?</p>', '')), at(AFTER));
  assert.equal(lost.code, 1); assert.match(lost.text, /The ids, their order or the texts are not the same/); assert.deepEqual(prints(`${s.dir}/zh-Hans`), before);
  // English keeps its key "en", and refuses the key of another language as well.
  const e = locales([]), en = write(`${dir}/en.html`, betaBook()), enAfter = (list) => save(`${dir}/en-after.json`, { title: 'Afterwards', questions: list });
  const go = (list) => runReal('import.mjs', [en, '--locales', e.dir, '--edition', 't-1', '--out', `${dir}/en-book.json`, '--after', enAfter(list)]);
  const good = go([{ id: 'q-one', en: 'First question?' }, { id: 'q-two', en: 'Second question?' }]); assert.equal(good.code, 0, good.text);
  assert.deepEqual(json(`${dir}/en-book.json`).after.units.map((u) => plain(u.inline)), ['First question?', 'Second question?']);
  const other = go([{ id: 'q-one', ru: 'First question?' }, { id: 'q-two', en: 'Second question?' }]); assert.equal(other.code, 1); assert.match(other.text, /Question "q-one" has no text for "en" \(the file has "ru" instead\)/);
});

test('the old contract still holds: a list [{id, ru}, …] adds the two questions once to a book that has none, and says so the second time', () => {
  const s = locales(['ru']); change(`${s.dir}/ru/language.json`, (l) => { l.import.after_title = 'Two questions'; }); rmSync(`${s.dir}/ru/manifesto.json`);
  const dir = temp(), bare = write(`${dir}/bare.html`, betaBook().replace('lang="en"', 'lang="ru"').replace(/<aside[\s\S]*?<\/aside>/, '')), aside = write(`${dir}/aside.html`, betaBook().replace('lang="en"', 'lang="ru"'));
  const list = (x) => save(`${dir}/after.json`, x), go = (f, a, set = s) => runReal('import.mjs', [f, '--locales', set.dir, '--lang', 'ru', '--edition', 't-1', '--after', a]);
  const first = go(bare, list([{ id: 'q-one', ru: 'Q1?' }, { id: 'q-two', ru: 'Q2?' }])); assert.equal(first.code, 0, first.text);
  const m = json(`${s.dir}/ru/manifesto.json`); assert.deepEqual([m.language, m.after.title, m.after.units.map((u) => [u.id, plain(u.inline)])], ['ru', 'Two questions', [['q-one', 'Q1?'], ['q-two', 'Q2?']]]);
  const again = go(aside, list([{ id: 'q-one', ru: 'Q1?' }, { id: 'q-two', ru: 'Q2?' }])); assert.equal(again.code, 1); assert.match(again.text, /The source already has questions after reading\. They are not added a second time/);
  const matching = write(dir+'/aside-matching.html', betaBook().replace('lang="en"', 'lang="ru"').replace('>Afterwards</h2>', '>Two questions</h2>'));
  const one = go(matching, list([{id:'q-one',ru:'First question?'},{id:'q-two',ru:'Second question?'}])); assert.equal(one.code,0,one.text);
  assert.deepEqual(json(s.dir+'/ru/manifesto.json').after.units.map(u=>[u.id,plain(u.inline)]), [['q-one','First question?'],['q-two','Second question?']]);
  for (const rejected of [[{id:'q-one',ru:'First question?'},{id:'q-one',ru:'Second question?'}],[{id:'q-one',ru:'First question?'},{id:'q-two',en:'Second question?'}],[{id:'q-two',ru:'Second question?'},{id:'q-one',ru:'First question?'}]]) { const bad = go(matching,list(rejected));assert.equal(bad.code,1,bad.text); }

  const noText = go(bare, list([{ id: 'q-one', ru: 'Q1?' }, { id: 'q-two' }])); assert.equal(noText.code, 1); assert.match(noText.text, /The question after reading "q-two" has no text/);
  const noTitle = copy(s); change(`${noTitle.dir}/ru/language.json`, (l) => { delete l.import.after_title; }); rmSync(`${noTitle.dir}/ru/manifesto.json`);
  const x = go(bare, list([{ id: 'q-one', ru: 'Q1?' }, { id: 'q-two', ru: 'Q2?' }]), noTitle); assert.equal(x.code, 1); assert.match(x.text, /"import.after_title" is missing/);
});

test('a date pattern may name only {day}, {month} and {year}: a typo stops the import instead of losing the date in silence', () => {
  const base = locales(['ja']), at = (s) => `${s.dir}/ja/language.json`;
  const says = (f, why) => { const s = copy(base); f(s); assert.throws(() => registry(s.dir), why); };
  says((s) => change(at(s), (l) => { l.import.date = '{day} de {month} de {Year}'; }), /"import\.date" has to name \{day\}, \{month\} and \{year\} once each/);
  says((s) => change(at(s), (l) => { l.import.date = '{day}/{month}'; }), /"import\.date" has to name/);
  says((s) => change(at(s), (l) => { l.import.date = '{day} de {month} de {year}, {day}'; }), /"import\.date" has to name/);
  says((s) => change(at(s), (l) => { l.import.part_separator = 'x.'; }), /"import\.part_separator" has to be punctuation or a space/);
  says((s) => change(at(s), (l) => { l.import.part_separator = ''; }), /"import\.part_separator" has to be punctuation or a space/);
  says((s) => change(at(s), (l) => { l.import.part_separator = ' 3'; }), /"import\.part_separator" has to be punctuation or a space/);
  const s = copy(base); change(at(s), (l) => { l.import.part_separator = '　'; l.import.date = '{year}年{month}月{day}日'; }); assert.equal(registry(s.dir).get('ja').import.part_separator, '　');
  // The adapter itself, called with words that never went through the registry, refuses as well.
  assert.throws(() => adaptBeta(cjkBook(), { ...ZH, date: '{year}年{month}月{Day}日' }, { strict: true }), /<p> the date pattern of the language names an unknown place \{Day\}/);
  assert.throws(() => adaptBeta(cjkBook(), { ...ZH, date: '{month}月{day}日' }, { strict: true }), /<p> the date pattern of the language has to name \{day\}, \{month\} and \{year\} once each/);
  const a = adaptBeta(cjkBook(), ZH, { strict: true }); assert.equal(a.finish(parseManuscript(a.article).model).edition_date, '2030-01-02');
});

test('Spanish of Latin America has three number forms and the site asks for each; Chinese has one and is never asked for "one"', { skip: !here }, () => {
  const en = json(`${root}/locales/en/interface.json`), without = (tag, form) => { const d = json(`${root}/locales/${tag}/interface.json`); delete d.units.word[form]; return d; };
  assert.match(dictionaryProblems(en, without('es-419', 'many'), 'locales/es-419', ['many', 'one', 'other']).join('\n'), /"units\.word\.many" is missing/);
  assert.match(dictionaryProblems(en, without('zh-Hans', 'other'), 'locales/zh-Hans', ['other']).join('\n'), /"units\.word\.other" is missing/);
  assert.deepEqual(dictionaryProblems(en, json(`${root}/locales/zh-Hans/interface.json`), 'locales/zh-Hans', ['other']), []); // no "one" is asked of Chinese
  const es = registry().get('es-419'), zh = registry().get('zh-Hans'), tw = registry().get('zh-Hant-TW');
  assert.deepEqual([...es.plurals].sort(), ['many', 'one', 'other']); assert.deepEqual(zh.plurals, ['other']); assert.deepEqual(tw.plurals, ['other']);
  for (const [x, form] of [[1, 'one'], [1e6, 'many'], [21, 'other']]) assert.equal(new Intl.PluralRules('es-419').select(x), form);
  assert.equal(es.count('word', 1), '1 palabra'); assert.equal(es.count('word', 21), '21 palabras'); assert.equal(es.count('chapter', 21), '21 capítulos');
  assert.match(es.count('word', 25223), /^25[.,]223 palabras$/); assert.match(es.count('word', 1e6), /^1[.,]000[.,]000 de palabras$/); assert.match(es.count('word', 2e6), /^2[.,]000[.,]000 de palabras$/);
  for (const [L, word] of [[zh, '个词'], [tw, '個詞']]) { assert.equal(L.count('word', 1), '1 ' + word); assert.equal(L.count('chapter', 21), '21 章'); assert.equal(L.count('word', 30361), '30,361 ' + word); }
  assert.equal(zh.count('record', 3), '3 条记录'); assert.equal(tw.count('record', 3), '3 筆紀錄');
});

test('the three locales of this project are complete and keep their technical values', { skip: !here }, () => {
  const reg = registry(), shared = json(`${root}/questions/questions.json`), cfg = json(`${root}/site.config.json`), enBook = json(`${root}/manifesto/manifesto.json`);
  assert.equal(reg.default,'en'); if(currentPublished)assert.deepEqual(new Set(reg.published),new Set(['en','ru',...TAGS])); else assert.ok(TAGS.every(t=>!reg.published.includes(t)));
  const groups = [...cfg.licences, ...cfg.no_licence_yet, ...readdirSync(`${root}/locales`).filter((x) => !x.endsWith('.json')).flatMap((x) => json(`${root}/locales/${x}/language.json`).licences)].map((g) => g.files);
  const ids = (book) => [...book.chapters.flatMap((c) => [c.id, ...c.blocks.flatMap((b) => (b.items ? b.items.map((i) => i.id) : [b.id]))]), ...book.signature.map((u) => u.id)].join();
  for (const tag of TAGS) {
    const L = reg.get(tag), at = `${root}/locales/${tag}`, [name, prefix, hreflang, count] = OWN[tag];
    assert.deepEqual(reg.problems(tag), [], tag);
    assert.deepEqual([L.name, L.prefix, L.hreflang, L.word_count, L.numbers, L.availability, L.dir, L.extends ?? null, L.fonts.length], [name, prefix, hreflang, count, tag, currentPublished?'approved':'local', 'ltr', null, 0], tag);
    assert.ok(/^[a-z0-9-]+\.html$/.test(L.downloads.html) && /^[a-z0-9-]+\.md$/.test(L.downloads.markdown), tag);
    assert.equal(new Set([reg.get('en').short, ...TAGS.map((t) => reg.get(t).short)]).size, 4, 'no two languages share a short name');
    const r = json(`${at}/release.json`);
    if(currentPublished){const book=json(`${at}/manifesto.json`);assert.deepEqual([r.kind,r.released_at,r.text.approved,r.text.edition,r.text.sha256,r.rights.confirmed,r.rights.sha256,r.questions.edition],[ 'translation',enBook.released_at,true,enBook.edition,contentHash(book),true,contentHash(book),enBook.edition],tag);assert.match(r.questions.sha256,/^[a-f0-9]{64}$/);} else assert.deepEqual([r.kind,r.released_at,r.text.approved,r.text.edition,r.text.sha256,r.rights.confirmed,r.rights.sha256,r.questions.edition,r.questions.sha256],['INTERFACE TEST',null,false,null,null,false,null,null,null],tag);
    assert.deepEqual(r.corresponds_to, { language: 'en', edition: enBook.edition }, tag);
    const book = json(`${at}/manifesto.json`);
    assert.deepEqual([book.language, book.approved, book.released_at, book.chapters.length, book.after.units.length, ids(book) === ids(enBook)], [tag, false, null, 21, 2, true], tag);
    // The shape of the test books: four parts, 245 paragraphs of the body (the signature and the two questions are not counted), the date of the original in the head.
    assert.deepEqual([book.parts.length, stats(book, L).paragraphs, book.edition_date, book.signature.length, book.after.units.map((u) => u.id).join()], [4, 245, currentPublished?enBook.edition_date:'2026-12-31', 1, 'need-to-develop,limits-of-care'], tag);
    const q = json(`${at}/questions.json`);
    assert.deepEqual(q.map((x) => x.id), shared.map((x) => x.id), tag); for (const x of q) assert.deepEqual(Object.keys(x).sort(), ['context', 'id', 'text'], `${tag}: a translation carries text only`);
    assert.match(read(`${at}/README.md`), currentPublished?/first public edition/:/INTERFACE TEST/, `${tag}: the folder says what it is`);
    for (const [f, p] of Object.entries(L.documents)) { const tr = read(`${at}/${p}`), en = read(`${root}/${f}`); assert.doesNotThrow(() => toHtml(tr, (u) => u, f, { ids: en }), `${tag} ${f}`); assert.ok(tr.length > 200, `${tag} ${f}`); }
    for (const f of files(at, `locales/${tag}/`)) assert.equal(groups.filter((g) => g.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p))).length, 1, f);
    if(currentPublished){const h=json(`${at}/evolution/registry.json`);assert.deepEqual(h.releases.map(x=>x.edition),[enBook.edition]);} else assert.ok(!existsSync(`${at}/evolution`),`${tag}: no release is recorded for a draft`);
    const png = readFileSync(`${at}/social-card.png`); assert.deepEqual([png.subarray(1, 4).toString(), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', 1200, 630], tag);
  }
});

test('a local build shows the three drafts closed to search engines and leaves the English release untouched', { skip: !here }, () => {
  const set=closedSet(),out = `${temp()}/dist-local`, r = build(set, ['--release','--local',TAGS.join(',')],out); assert.equal(r.code, 0, r.text);
  assert.equal((r.text.match(/\(local check only\)/g) || []).length, 3);
  for (const tag of TAGS) {
    const [name, prefix] = OWN[tag], home = read(`${out}${prefix}/index.html`), p = json(`${out}${prefix}/project.json`);
    assert.match(home, new RegExp(`<html lang="${tag}" dir="ltr"`)); assert.match(home, /name="robots" content="noindex, nofollow"/); assert.doesNotMatch(home, /rel="canonical"|_vercel\/insights|<link rel="alternate" hreflang/);
    assert.ok(home.includes(`aria-current="true" lang="${tag}">${name}`), `${tag} names itself`); for (const other of ['en', ...TAGS].filter((t) => t !== tag)) assert.ok(home.includes(`hreflang="${other}"`), `${tag} names ${other}`);
    assert.deepEqual([p.language, p.status, p.canonical_url, p.version_kind, p.corresponds_to], [tag, 'preview', null, 'INTERFACE TEST', { language: 'en', edition: json(`${root}/manifesto/manifesto.json`).edition }]);
    assert.ok(p.questions.length === 5 && p.questions.every((q) => q.passage_url === null), `${tag}: no paragraph is claimed as checked`);
    const md = read(`${out}${prefix}/manifesto.md`), web = read(`${out}${prefix}/manifesto/index.html`);
    assert.deepEqual(readMarkdown(md), readHtml(web)); assert.deepEqual(readHtml(read(`${out}${prefix}/downloads/manifesto.html`)), readHtml(web));
    assert.equal(md.trimEnd().split('\n').at(-1), p.complete_text.last_line_of_markdown); assert.equal(p.complete_text.chapters, 21);
    assert.equal(files(out).filter((f) => f.startsWith(`${prefix.slice(1)}/manifesto/chapters/`) && f.endsWith('/index.html')).length, 21, tag);
    const evo = json(`${out}${prefix}/evolution.json`); assert.deepEqual([evo.current.state, evo.current.released_at, evo.cases.length, evo.editions.length], ['draft', null, 0, 0], tag);
    for (const f of files(out).filter((x) => x.startsWith(prefix.slice(1) + '/') && x.endsWith('.html') && !x.includes('/downloads/'))) assert.match(read(`${out}/${f}`), /name="robots" content="noindex, nofollow"/, f);
  }
  // English in the same folder follows the usual logic of a local build: closed as a whole, no counter, no map of the site.
  for (const f of files(out).filter((x) => !/^(es|zh|zh-hant-tw)\//.test(x) && x.endsWith('.html') && !x.startsWith('downloads/'))) { const h = read(`${out}/${f}`); assert.match(h, /name="robots" content="noindex, nofollow"/, f); assert.doesNotMatch(h, /rel="canonical"|_vercel\/insights|<link rel="alternate" hreflang/, f); }
  assert.equal(read(`${out}/robots.txt`), 'User-agent: *\nDisallow: /\n'); assert.ok(!existsSync(`${out}/sitemap.xml`));
  const lost = read(`${out}/404.html`); for (const tag of TAGS) assert.ok(lost.includes(`href="${OWN[tag][1]}" hreflang="${tag}"`), `404 offers ${tag}`);
  // The strip of a chapter page names each page by its tag, as the menu of the header does; the search tag es belongs to <link rel=alternate> in a release only (see the search registry test).
  const strip = read(`${out}/manifesto/chapters/ch-poka/index.html`); for (const tag of TAGS) assert.ok(strip.includes(`href="${OWN[tag][1]}/manifesto/chapters/ch-poka" lang="${tag}" hreflang="${tag}"`), `chapter strip names ${tag}`);
  // The strict build holds English only: no page, file, link, word or script of a draft.
  const strict = `${temp()}/dist`, s = build(set,['--release'],strict); assert.equal(s.code, 0, s.text); assert.doesNotMatch(s.text, /local check only/);
  assert.equal(files(strict).filter(f=>f==='manifesto/index.html').length,1);
  for (const f of files(strict)) assert.doesNotMatch(f, /^(es|zh|zh-hant-tw)\//, f);
  for (const f of files(strict).filter((x) => /\.(html|md|txt|json|xml|js|css)$/.test(x))) assert.doesNotMatch(read(`${strict}/${f}`), /\/(es|zh|zh-hant-tw)\/|中文|Español \(Latinoamérica\)|manifesto-(es-419|zh-hans|zh-hant-tw)/, f);
});

test('refusals: a draft cannot be released, published or built on a host, and the previous build stays whole', { skip: !here }, () => {
  const set=closedSet(),dir=set.dir.replace(/\/locales$/,''), args=['--locales',set.dir,'--vercel',set.vercel,'--docs',documentsFor(set)],out=`${dir}/site`;
  const g = runReal('build.mjs', [...args, '--release', '--out', out]); assert.equal(g.code, 0, g.text);
  const before = prints(out), headline = new RegExp(`Build stopped\\. The previous build in ${escape(out)} was not changed\\.`);
  // Every line of the refusal names the language it is about: nothing else in the project is blamed.
  const refuse = (more, env, why, ofLanguages = true) => { const r = runReal('build.mjs', [...args, ...more, '--out', out], env); assert.equal(r.code, 1, r.text); assert.match(r.text, headline); for (const w of why) assert.match(r.text, typeof w === 'string' ? new RegExp(escape(w)) : w); if (ofLanguages) assert.ok(r.text.trim().split('\n').slice(1).every((l) => /^- locales\/(es-419|zh-Hans|zh-Hant-TW)(\/|: )/.test(l)), r.text); assert.deepEqual(prints(out), before); };
  refuse(['--release', '--languages', 'en,es-419'], {}, ['the language is for local checks only', 'the text is not approved (text in release.json)', 'the rights are not confirmed (rights in release.json)', 'the release date is missing (released_at in release.json)', 'the questions and their paragraphs were not checked for this content (questions in release.json)']);
  change(`${dir}/locales/registry.json`, (x) => { x.published.push('zh-Hans'); });
  refuse(['--release'], {}, [/locales\/zh-Hans: the language is for local checks only/, /the text is not approved/]);
  change(`${dir}/locales/registry.json`, (x) => { x.published = ['en']; }); change(`${dir}/locales/zh-Hans/language.json`, (x) => { x.availability = 'approved'; });
  refuse(['--release', '--languages', 'en,zh-Hans'], {}, ['the text is not approved (text in release.json)', 'the rights are not confirmed (rights in release.json)', 'the release date is missing', 'the questions and their paragraphs were not checked']);
  refuse(['--release', '--local', 'zh-Hant-TW'], { VERCEL: '1', VERCEL_ENV: 'preview' }, ['--local is for this computer only. It never runs on a host'], false);
  refuse(['--release', '--local', 'zh-Hant-TW'], { VERCEL: '1' }, ['never runs on a host'], false);
  // The folder of the release is never the target of a local build.
  if (existsSync(`${root}/dist`)) { const d = prints(`${root}/dist`), r = runReal('build.mjs', ['--release', '--local', 'zh-Hant-TW', '--out', `${root}/dist`]); assert.equal(r.code, 1); assert.match(r.text, /never writes to dist\/, the folder of the release/); assert.deepEqual(prints(`${root}/dist`), d); }
});

test('the folder of the release cannot be reached through a link: --local refuses dist/ under another name, on a copy of the project', { skip: !here }, () => {
  const dir = temp(), copy = `${dir}/copy`;
  cpSync(root, copy, { recursive: true, filter: (p) => !/\/(node_modules|dist|dist-local|\.git)(\/|$)/.test(p) });
  symlinkSync(`${root}/node_modules`, `${copy}/node_modules`); symlinkSync(copy, `${dir}/alias`); // on macOS every temporary path holds a link already; elsewhere this one stands for it
  const go = (script, args) => { const r = spawnSync(process.execPath, [`${copy}/scripts/${script}`, ...args], { encoding: 'utf8', env: { ...process.env, VERCEL: '', VERCEL_ENV: '' } }); return { code: r.status, text: r.stdout + r.stderr }; };
  const refused = go('build.mjs', ['--release', '--local', 'zh-Hant-TW', '--out', `${dir}/alias/dist`]);
  assert.equal(refused.code, 1, refused.text); assert.match(refused.text, /never writes to dist\/, the folder of the release/); assert.ok(!existsSync(`${copy}/dist`), 'nothing was written');
  const byName = go('local.mjs', ['--out', `${copy}/dist`]); assert.equal(byName.code, 1, byName.text); assert.match(byName.text, /never writes to dist\//); assert.ok(!existsSync(`${copy}/dist`));
  const fine = go('local.mjs', ['--out', `${dir}/alias/site`]); assert.equal(fine.code, 0, fine.text); assert.ok(existsSync(`${copy}/site/zh-hant-tw/index.html`));
  const release = go('build.mjs', ['--release', '--out', `${dir}/alias/site`]); assert.equal(release.code, 0, release.text); assert.equal(existsSync(`${copy}/site/zh-hant-tw`),currentPublished); // local drafting cannot silently change which editions are published
});

test('the search registry takes the three real tags with their addresses, pairs them with English, and refuses the mistakes', () => {
  const text = 'A distinct test sentence.', set = [['en', 'en', '', 'ltr', 'English'], ...TAGS.map((t) => [t, OWN[t][2], OWN[t][1], 'ltr', OWN[t][0]])].map((x) => fixture([...x, text]));
  assert.deepEqual(seoRegistry(set).map((l) => l.hreflang), ['en', 'es', 'zh-Hans', 'zh-Hant-TW']);
  const rules = canonicalDownloadHeaders(set, 'https://manifesto-human.ai'); assert.equal(rules.length, 8);
  for (const tag of TAGS) for (const f of ['/downloads/manifesto.html', '/manifesto.md']) assert.deepEqual(rules.find((x) => x.source === `${OWN[tag][1]}${f}`)?.headers, [{ key: 'Link', value: `<https://manifesto-human.ai${OWN[tag][1]}/manifesto>; rel="canonical"` }]);
  // A chapter page names its own address in each language and the English one as x-default.
  const { files } = seoBuild(set, true), page = files.get('es/manifesto/chapters/ch-poka/index.html').toString();
  assert.deepEqual([...page.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((x) => `${x[1]} ${x[2]}`).sort(), ['en https://manifesto-human.ai/manifesto/chapters/ch-poka', 'es https://manifesto-human.ai/es/manifesto/chapters/ch-poka', 'x-default https://manifesto-human.ai/manifesto/chapters/ch-poka', 'zh-Hans https://manifesto-human.ai/zh/manifesto/chapters/ch-poka', 'zh-Hant-TW https://manifesto-human.ai/zh-hant-tw/manifesto/chapters/ch-poka'].sort());
  assert.ok(files.has('zh-hant-tw/manifesto/chapters/ch-poka/index.html') && files.has('sitemap.xml'));
  // A release refuses a draft among its languages.
  const drafts = set.map((l, i) => (i ? { ...l, published: false, local: true } : l));
  assert.throws(() => seoBuild(drafts, true), /A release cannot hold a local draft: es-419/);
  // Mistakes: a region of digits as a search tag, a tag or an address used twice, a reserved or malformed address.
  const at = (i, patch) => set.map((l, k) => (k === i ? { ...l, ...patch } : l));
  assert.throws(() => seoRegistry(at(1, { hreflang: 'es-419' })), /Invalid locale\/search tag: es-419/);
  assert.throws(() => seoRegistry(at(3, { hreflang: 'zh-Hans' })), /Duplicate locale, prefix or hreflang/);
  assert.throws(() => seoRegistry(at(1, { lang: 'zh-Hans' })), /Duplicate locale, prefix or hreflang/);
  assert.throws(() => seoRegistry(at(2, { prefix: '/zh-hant-tw' })), /Duplicate locale, prefix or hreflang/);
  assert.throws(() => seoRegistry(at(1, { prefix: '/manifesto' })), /Invalid locale prefix: \/manifesto/);
  assert.throws(() => seoRegistry(at(1, { prefix: '/assets' })), /Invalid locale prefix: \/assets/);
  assert.throws(() => seoRegistry(at(1, { prefix: '/es/' })), /Invalid locale prefix/);
});

test('the future host rules for the three downloads: safe file names and a canonical link to the book of the same language, checked on a temporary configuration', async () => {
  const set = locales(TAGS, { approve: true, publish: true }), v = json(set.vercel), origin = 'https://manifesto-human.ai';
  // The six rules the project keeps for Dot, with the addresses and file names of these three languages, on a copy of the settings.
  for (const tag of TAGS) change(`${set.dir}/${tag}/language.json`, (l) => { l.prefix = OWN[tag][1]; l.hreflang = OWN[tag][2]; }); // as in the real folders: a digits region is no search tag
  v.redirects = v.redirects.map((r) => { const tag = TAGS.find((t) => r.source === `/${t.toLowerCase()}/manifesto`); return tag ? { ...r, source: `${OWN[tag][1]}/manifesto`, destination: `${OWN[tag][1]}/evolution/editions` } : r; });
  v.headers = [...v.headers.filter((h) => !TAGS.some((t) => h.source.startsWith(`/${t.toLowerCase()}/`))), ...TAGS.flatMap((tag) => { const prefix = OWN[tag][1], Link = { key: 'Link', value: `<${origin}${prefix}/manifesto>; rel="canonical"` }; return [{ source: `${prefix}/downloads/manifesto.html`, headers: [{ key: 'Content-Disposition', value: `attachment; filename="manifesto-${tag.toLowerCase()}.html"` }, Link] }, { source: `${prefix}/manifesto.md`, headers: [Link] }]; })];
  save(set.vercel, v);
  const r = build(set, ['--release']); assert.equal(r.code, 0, r.text);
  const server = await start(0, r.out, set.vercel), at = `http://127.0.0.1:${server.address().port}`;
  try {
    const names = new Set();
    for (const tag of TAGS) {
      const prefix = OWN[tag][1], file = `manifesto-${tag.toLowerCase()}.html`; assert.match(file, /^[a-z0-9-]+\.html$/);
      const d = await fetch(`${at}${prefix}/downloads/manifesto.html`); names.add(d.headers.get('content-disposition'));
      assert.equal(d.headers.get('content-disposition'), `attachment; filename="${file}"`); assert.equal(d.headers.get('link'), `<${origin}${prefix}/manifesto>; rel="canonical"`); assert.equal(d.status, 200);
      const m = await fetch(`${at}${prefix}/manifesto.md`); assert.equal(m.headers.get('content-type'), 'text/markdown; charset=utf-8'); assert.equal(m.headers.get('link'), `<${origin}${prefix}/manifesto>; rel="canonical"`);
      const go = await fetch(`${at}${prefix}/manifesto?edition=1.0`, { redirect: 'manual' }); assert.equal(go.status, 307); assert.equal(go.headers.get('location'), `${prefix}/evolution/editions?edition=1.0`); // an unknown edition goes on to the page that says so
      const now = await fetch(`${at}${prefix}/manifesto?edition=${json(`${root}/manifesto/manifesto.json`).edition}`, { redirect: 'manual' }); assert.equal(now.status, 200); // the current edition stays
    }
    assert.equal(names.size, 3);
  } finally { server.close(); }
});

test('the real folder zh-Hant-TW and the synthetic test language of the same name never mix', { skip: !here }, () => {
  const real = `${root}/locales/zh-Hant-TW`, before = prints(real), mine = registry().get('zh-Hant-TW');
  assert.deepEqual([mine.name, mine.prefix, mine.availability], ['繁體中文（台灣）', '/zh-hant-tw', currentPublished?'approved':'local']);
  const set = locales(['zh-Hant-TW']), test = registry(set.dir).get('zh-Hant-TW');
  assert.deepEqual([test.name.startsWith('TEST '), test.prefix, test.availability, test.dir, test.word_count], [true, '/zh-hant-tw', 'local', 'ltr', 'segments']);
  assert.notEqual(test.name, mine.name);
  const r = build(set, ['--release', '--local', 'zh-Hant-TW']); assert.equal(r.code, 0, r.text);
  const home = read(`${r.out}/zh-hant-tw/index.html`); assert.match(home, /TEST /); assert.doesNotMatch(home, /繁體中文（台灣）/);
  assert.deepEqual(prints(real), before);
});

test('styles for Chinese stay in the stylesheet that only a site with several languages loads, and a long title is judged by the writing system', () => {
  assert.doesNotMatch(read(`${root}/src/style.css`), /:lang\(/);
  const css = read(`${root}/src/languages.css`); for (const w of [':lang(zh-Hans)', ':lang(zh-Hant-TW)', ':lang(zh)', 'letter-spacing:0', 'line-break:strict', 'PingFang SC', 'PingFang TC']) assert.ok(css.includes(w), w);
  assert.doesNotMatch(css, /url\(/); // no font file is loaded
  const seg = { word_count: 'segments' }, sp = { word_count: 'spaces' };
  assert.equal(long('一'.repeat(13), seg), ' class="long"'); assert.equal(long('一'.repeat(12), seg), ''); assert.equal(long('a'.repeat(40), sp), ''); assert.equal(long('a'.repeat(41), sp), ' class="long"'); assert.equal(long('a'.repeat(41)), ' class="long"'); assert.equal(long('a'.repeat(40)), '');
});
