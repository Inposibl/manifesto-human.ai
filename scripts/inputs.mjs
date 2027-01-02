// Reads the texts, the questions and the addresses once, for the site and for the documents alike.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { resolve, dirname, basename, join } from 'node:path';
import { parseManuscript, stats, outline, contentHash, units, historyUnits, plain, same, sha256 } from './model.mjs';
import { describeRights, signatureMatches } from './rights.mjs';
import { root, registry, compile, file, checkTag, LanguageError } from './languages.mjs';
import { readStore, retired } from './evolution.mjs';

export { root };
// Where a path really is, through links. On macOS /tmp and /var are links, so a plain comparison of names would let a local build into dist/.
export const where = (p) => { p = resolve(p); const up = []; while (!existsSync(p)) { up.unshift(basename(p)); p = dirname(p); } return join(realpathSync(p), ...up); };
export const option = (args, n, d) => { const i = args.indexOf(n); if (i !== args.lastIndexOf(n)) throw new LanguageError([`${n} is given twice. Name it once.`]); return i < 0 ? d : resolve(args[i + 1]); };
const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const list = (args, n) => { const i = args.indexOf(n); return i < 0 ? null : String(args[i + 1] || '').split(',').map((t) => checkTag(t, n)); };

// The wording of the forms in one language, from the same script that the browser gets.
const formsOf = (lang) => import(`data:text/javascript,${encodeURIComponent(compile(readFileSync(`${root}/src/forms.js`, 'utf8'), lang, 'src/forms.js'))}`);

// A question is checked together with the paragraph it points to, in one language and one edition.
export const questionsHash = (questions, doc) => { const text = new Map(units(doc).map((u) => [u.id, same(plain(u.inline))])); return sha256(JSON.stringify([doc.language, doc.edition, questions.map((q) => [q.id, q.text, q.context || null, q.passage_id, text.get(q.passage_id) ?? null])])); };

export async function load(args) {
  const cfg = json(option(args, '--config', `${root}/site.config.json`));
  const shared = json(option(args, '--questions', `${root}/questions/questions.json`));
  const support = json(option(args, '--support', `${root}/support/support.json`));
  const dir = option(args, '--locales', `${root}/locales`), reg = registry(dir);
  // --sample builds the sample text even when an edition has been imported. The tests use it.
  const alone = args.includes('--sample') || args.includes('--manuscript');
  const local = list(args, '--local') || [], wanted = list(args, '--languages') || (alone ? [reg.default] : reg.published);
  for (const t of [...wanted, ...local]) reg.get(t);
  if (!wanted.includes(reg.default)) throw new LanguageError([`The default language "${reg.default}" cannot be left out.`]);
  for (const t of local) if (wanted.includes(t)) throw new LanguageError([`"${t}" is asked for both as a release and as a local check.`]);
  for (const t of reg.published) if (!alone && !wanted.includes(t)) throw new LanguageError([`The published language "${t}" cannot be left out. Take it out of "published" in locales/registry.json if that is intended.`]);
  const tags = reg.tags.filter((t) => wanted.includes(t) || local.includes(t)), books = new Map();
  for (const tag of tags) {
    const lang = reg.get(tag), base = lang.isDefault ? root : `${dir}/${tag}`, at = (rel) => file(base, rel);
    const bad = reg.problems(tag); if (bad.length) throw new LanguageError(bad);
    const release = json(lang.isDefault ? `${dir}/${tag}/release.json` : at(lang.release));
    let doc, imported;
    if (lang.isDefault) {
      const manuscript = option(args, '--manuscript', at(lang.book)), sample = `${root}/sample/sample.html`;
      imported = !args.includes('--sample') && existsSync(manuscript);
      doc = imported ? json(manuscript) : existsSync(sample) ? { edition: 'sample-1', released_at: null, approved: false, ...parseManuscript(readFileSync(sample, 'utf8')).model } : null;
    } else {
      const book = at(lang.book); imported = existsSync(book);
      if (!imported) throw new LanguageError([`locales/${tag}/${lang.book} is missing. Import the book first.`]);
      // Approval and date are never read from the book of a further language: they stand in its release record.
      doc = { ...json(book), released_at: release.released_at || null, approved: Boolean(release.text?.approved) };
    }
    let questions = shared;
    if (!lang.isDefault) {
      const own = json(at(lang.questions)), ids = own.map((q) => q.id).join(), want = shared.map((q) => q.id).join();
      if (ids !== want) throw new LanguageError([`locales/${tag}/${lang.questions}: the questions are "${ids}", expected "${want}" in this order.`]);
      // The paragraph and the discussion of a question are the same in every language. A translation cannot change them.
      questions = shared.map((q, i) => { const extra = Object.keys(own[i]).filter((k) => !['id', 'text', 'context'].includes(k)); if (extra.length || !own[i].text || Boolean(own[i].context) !== Boolean(q.context)) throw new LanguageError([`locales/${tag}/${lang.questions}: question "${q.id}" needs its text${q.context ? ' and context' : ''}, and nothing else.`]); return { ...q, text: own[i].text, context: own[i].context || null, verified_for_edition: null }; });
      const checked = release.questions?.edition === doc.edition && release.questions?.sha256 === questionsHash(questions, doc);
      if (checked) questions = questions.map((q) => ({ ...q, verified_for_edition: doc.edition }));
    }
    const source = (f) => { const p = lang.documents?.[f]; if (!p && !lang.isDefault) throw new LanguageError([`locales/${tag}/language.json: the document "${f}" is missing.`]); return readFileSync(at(p || f), 'utf8'); };
    // Records about changes stay with the materials of their language, so a language that is not in the build is not even read.
    const evolution = alone ? null : lang.isDefault ? readStore(option(args, '--evolution', `${root}/docs/evolution`), 'docs/evolution') : readStore(`${base}/evolution`, `locales/${tag}/evolution`);
    books.set(tag, { tag, lang, base, at, release, doc, imported, questions, source, evolution, forms: await formsOf(lang), hash: doc && contentHash(doc), local: local.includes(tag) });
  }
  const main = books.get(reg.default);
  return { cfg, support, reg, books, alone, questions: main.questions, doc: main.doc, imported: main.imported, evolution: null };
}
const spaced = (s) => s.replace(/\u00a0/g, ' ');
export const ready = ({ cfg, doc }) => Boolean(doc && !doc.sample && doc.approved && cfg.canonical_origin);

const idsOf = (doc) => [...(doc.parts || []).map((p) => p.id), ...doc.chapters.map((c) => c.id), ...units(doc).map((u) => u.id), ...(doc.after ? [doc.after.id, doc.after.title_id, ...doc.after.units.map((u) => u.id)] : []), ...(doc.contents_id ? [doc.contents_id] : [])];
export const missingIds = (from, to) => { const have = new Set(idsOf(to)); return idsOf(from).filter((id) => !have.has(id)); };

// Everything the pages need to know about one language. released says whether this build is a release.
export function context(input, tag, released) {
  const { cfg, reg, books, support } = input, { lang, doc, questions, release: record, hash, forms, local, source } = books.get(tag);
  const release = released && !local, home = lang.isDefault, url = (p) => (release ? cfg.canonical_origin : '') + lang.path(p);
  const open = [...books.values()].filter((b) => released && !b.local), licences = cfg.licences.map((l) => ({ ...l, applies_to: lang.t(`licences.applies.${l.scope}`) || l.applies_to, files: [...l.files, ...[...books.values()].filter((b) => b.tag === tag || open.includes(b)).flatMap((b) => b.lang.licences.filter((x) => x.scope === l.scope).flatMap((x) => x.files))] }));
  const attribution = home ? cfg.attribution : lang.signature;
  const confirmed = home ? cfg.rights_confirmed_for_edition === doc.edition : Boolean(record.rights?.confirmed) && record.rights.edition === doc.edition && record.rights.sha256 === hash;
  const after = cfg.after_reading_discussions, agreed = home ? doc.edition : record.corresponds_to?.edition;
  return {
    // The title without the no-break spaces that only matter for setting it: for prompts, metadata and everything that is copied.
    name: spaced(doc.title),
    evolution: input.evolution, training: Boolean(input.evolution?.training), hash,
    // The text in force in a language: its last recorded release, and the book itself as long as there is none.
    currentOf: (t) => input.evolution?.releases.get(t)?.at(-1) ?? { text: new Map(historyUnits(books.get(t).doc).map((u) => [u.id, same(plain(u.inline))])) },
    lang, forms, source, release, local, doc, questions, url, path: lang.path, origin: cfg.canonical_origin, gh: cfg.github, brand: cfg.brand, working: cfg.working_title, record,
    status: lang.t(release ? 'status.published' : 'status.preview'),
    others: [...books.values()].filter((b) => b.tag !== tag).map((b) => ({ ...b.lang, missing: new Set(missingIds(doc, b.doc).filter((id) => !input.evolution || !retired({ evolution: input.evolution, lang: b.lang, doc: b.doc, hash: b.hash }).some((x) => x.id === id))) })), order: reg.tags,
    // Only what is really published is announced: in hreflang, in the sitemap and in the files for agents.
    alternates: open.map((b) => b.lang), published: open.map((b) => ({ tag: b.tag, name: b.lang.name, path: b.lang.path, title: b.doc.title, edition: b.doc.edition, released_at: b.doc.released_at })),
    rights: describeRights({ licences, attribution, confirmed, lang }, doc, { release, url }), attribution, signed: signatureMatches(attribution, doc), licences,
    unlicensed: cfg.no_licence_yet.map((x) => ({ ...x, what: lang.t('licences.support_files') || x.what })),
    assets: support.assets.map((a) => (home ? a : { ...a, network: lang.t(`support.networks.${a.id}`), note: lang.t(`support.notes.${a.id}`) })),
    stats: stats(doc, lang), outline: outline(doc), sampleFile: doc.sample ? 'manifesto-sample.md' : lang.downloads.markdown.replace(/\.md$/, '-beta.md'),
    editionLine: doc.edition_line || lang.t('edition_named', { edition: doc.edition }), temporary: /^local-/.test(doc.edition),
    scripts: home ? '/assets' : `/assets/${tag}`, card: home ? '/assets/social-card.png?v=2' : `/assets/social-card-${tag}.png`,
    fontsCss: lang.fonts.length ? `/assets/fonts-${tag}.css` : null, fontsPreload: lang.fonts.filter((f) => f.preload).map((f) => `/assets/${f.as}`),
    afterDiscussion: (id) => (after && after.edition === agreed ? after.links[id] : null),
    // A paragraph is offered for a question only after someone has checked it in this edition.
    passage: (q) => (q.passage_id && q.verified_for_edition === doc.edition ? q.passage_id : null),
  };
}
