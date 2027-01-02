// TEST FIXTURES. Made-up languages for checking the build. They are generated into a temporary folder and never published.
// The letters are swapped for letters of another alphabet, so the "translations" mean nothing and cannot be mistaken for real ones.
import { cpSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { root, temp, read, write, runReal } from './helpers.mjs';
import { contentHash } from '../scripts/model.mjs';
import { questionsHash } from '../scripts/inputs.mjs';
import { editionRedirects } from '../scripts/evolution.mjs';

const json = (f) => JSON.parse(read(f)), save = (f, o) => write(f, JSON.stringify(o, null, 1));
const LETTERS = { ja: 'アイウエオカキクケコサシスセソタチツテトナニヌネノハ', ar: 'ابتثجحخدذرزسشصضطظعغفقكلمنه', he: 'אבגדהוזחטיכלמנסעפצקרשתאבגד', 'zh-Hant-TW': '天地玄黃宇宙洪荒日月盈昃辰宿列張寒來暑往秋收冬藏閏餘', hi: 'कखगघङचछजझञटठडढणतथदधनपफबभमय', el: 'αβγδεζηθικλμνξοπρστυφχψωάέ', ko: '가나다라마바사아자차카타파하거너더러머버서어저처커터', ka: 'აბგდევზთიკლმნოპჟრსტუფქღყშჩ' };
// Ten languages with the default one: two from right to left, one without spaces, one with a script, one with a region, one with very long words.
export const TEN = ['ar', 'de', 'el', 'he', 'hi', 'ja', 'ko', 'pt-BR', 'zh-Hant-TW'];
const word = (tag, w) => (LETTERS[tag] ? [...w].map((c) => { const k = c.toLowerCase().charCodeAt(0) - 97; return k >= 0 && k < 26 ? [...LETTERS[tag]][k] : c; }).join('') : tag === 'de' ? w + w.toLowerCase() + w.toLowerCase() : `${w}ão`);
// Places for values, tags, addresses and code stay as they are.
export const pseudo = (tag, s) => s.split(/(<[^>]*>|\{[^}]*\}|&\w+;|https?:\/\/[^\s)]+|`[^`]*`|\]\([^)]*\))/).map((x, i) => (i % 2 ? x : x.replace(/[A-Za-z]+/g, (w) => word(tag, w)).replace(/(?<=[^\s\x00-\x7F]) (?=[^\s\x00-\x7F])/g, tag === 'ja' ? '' : ' '))).join('');
export const deep = (o, f) => (typeof o === 'string' ? f(o) : Array.isArray(o) ? o.map((x) => deep(x, f)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deep(v, f)])) : o);

export function addLanguage(dir, tag, { approve = false, prefix = `/${tag.toLowerCase()}`, more = {} } = {}) {
  const to = `${dir}/${tag}`, say = (s) => pseudo(tag, s), en = json(`${dir}/en/language.json`);
  mkdirSync(`${to}/documents/docs`, { recursive: true });
  const forms = new Intl.PluralRules(tag).resolvedOptions().pluralCategories;
  for (const f of en.dictionary) { const d = deep(json(`${dir}/en/${f}`), say); if (d.units) for (const u of Object.keys(d.units)) d.units[u] = Object.fromEntries(forms.map((k) => [k, d.units[u].other])); delete d.sample; delete d.sample_prompts; if (d.book) delete d.book.sample; if (d.licences) { d.licences.applies = { code: say('code'), text: say('text') }; d.licences.support_files = say('support'); } save(`${to}/${f}`, d); }
  const inline = (l) => l.map((x) => (typeof x === 'string' ? say(x) : x.c ? { ...x, c: inline(x.c) } : x)), block = (b) => ({ ...b, ...(b.inline ? { inline: inline(b.inline) } : {}), ...(b.items ? { items: b.items.map(block) } : {}) });
  const book = json(`${root}/manifesto/manifesto.json`), doc = { ...book, language: tag, released_at: null, approved: false, title: say(book.title), edition_line: say(book.edition_line), parts: book.parts.map((p) => ({ ...p, label: say(p.label), title: say(p.title) })), chapters: book.chapters.map((c) => ({ ...c, title: inline(c.title), blocks: c.blocks.map(block) })), signature: book.signature.map(block), after: { ...book.after, title: say(book.after.title), units: book.after.units.map(block) } };
  save(`${to}/manifesto.json`, doc);
  const shared = json(`${root}/questions/questions.json`), questions = shared.map((q) => ({ id: q.id, text: say(q.text), context: q.context && say(q.context) })); save(`${to}/questions.json`, questions);
  for (const [name, f] of Object.entries(en.documents)) write(`${to}/documents/${name}`, read(`${root}/${f}`).split('\n').map((l) => (l.startsWith('```') || /^\| ---/.test(l) ? l : say(l))).join('\n'));
  cpSync(`${root}/src/social-card.png`, `${to}/social-card.png`);
  const edition = doc.edition, sha256 = contentHash(doc), qs = questionsHash(shared.map((q, i) => ({ ...q, text: questions[i].text, context: questions[i].context || null })), doc);
  save(`${to}/release.json`, { edition, corresponds_to: { language: 'en', edition }, kind: 'TEST FIXTURE', released_at: approve ? '2099-01-02' : null, text: { approved: approve, edition: approve ? edition : null, sha256: approve ? sha256 : null }, rights: { confirmed: approve, edition: approve ? edition : null, sha256: approve ? sha256 : null }, questions: { edition, sha256: qs } });
  save(`${to}/language.json`, { ...en, tag, name: `TEST ${say('name')} ${tag}`, short: tag.toUpperCase(), prefix, dir: ['ar', 'he'].includes(tag) ? 'rtl' : 'ltr', numbers: tag, word_count: ['ja', 'zh-Hant-TW'].includes(tag) ? 'segments' : 'spaces', availability: approve ? 'approved' : 'local', book: 'manifesto.json', questions: 'questions.json', release: 'release.json', social_card: 'social-card.png', documents: Object.fromEntries(Object.keys(en.documents).map((k) => [k, `documents/${k}`])), signature: say(en.signature), downloads: { html: `manifesto-${tag.toLowerCase()}.html`, markdown: `manifesto-${tag.toLowerCase()}.md` }, ...more });
  return to;
}
// A folder with English and the given test languages, and hosting settings with a file name for each download.
export function locales(tags, { approve = false, publish = false } = {}) {
  const dir = `${temp()}/locales`; mkdirSync(dir); cpSync(`${root}/locales/en`, `${dir}/en`, { recursive: true });
  for (const t of tags) addLanguage(dir, t, { approve });
  save(`${dir}/registry.json`, { schema_version: 1, default: 'en', published: ['en', ...(publish ? tags : [])] });
  if (approve && tags.length) { const r = runReal('record.mjs', ['snapshot', tags.join(','), '--locales', dir]); if (r.code) throw new Error(r.text); } // A release keeps its text
  const v = json(`${root}/vercel.json`); v.headers = v.headers.filter((h) => !/^\/[a-z-]+\/(downloads\/|manifesto\.md)/.test(h.source) || h.source.startsWith('/downloads'));
  addHeaders(v, tags); v.redirects = (v.redirects || []).filter((r) => r.source === '/manifesto');
  for (const t of tags) v.redirects.push(...editionRedirects({ path: (p) => `/${t.toLowerCase()}${p}` }, [], json(`${root}/manifesto/manifesto.json`).edition));
  return { dir, vercel: save(`${dir}/../vercel.json`, v) };
}
// The settings of the host for the downloads of these languages.
export function addHeaders(v, tags) {
  for (const t of tags) { const at = `/${t.toLowerCase()}`, Link = { key: 'Link', value: `<https://manifesto-human.ai${at}/manifesto>; rel="canonical"` }; v.headers.push({ source: `${at}/downloads/manifesto.html`, headers: [{ key: 'Content-Disposition', value: `attachment; filename="manifesto-${t.toLowerCase()}.html"` }, Link] }, { source: `${at}/manifesto.md`, headers: [Link] }); }
  return v;
}
// Generated documents of the repository that fit a release with these languages.
export const documentsFor = ({ dir }) => { const to = temp(); runReal('docs.mjs', ['--locales', dir, '--out', to]); return to; };
export const build = (set, args, out = `${temp()}/dist`) => ({ out, ...runReal('build.mjs', ['--locales', set.dir, '--vercel', set.vercel, '--docs', documentsFor(set), ...args, '--out', out]) });
export const change = (file, f) => { const o = json(file); const r = f(o); save(file, r ?? o); };
export const copy = (set) => { const t = temp(); cpSync(`${set.dir}/..`, t, { recursive: true }); return { dir: `${t}/locales`, vercel: `${t}/vercel.json` }; };
export { json, save, rmSync, readdirSync };
