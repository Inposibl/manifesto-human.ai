// npm run build            preview build (sample text until an edition is imported)
// npm run build:release    strict build of the published languages; stops unless everything needed for release is present
// --local ja               adds a language that is not released yet, for a check on this computer only
// --languages en,ja        names the languages of a release. One that is not ready stops the build
import { readFileSync, writeFileSync, mkdirSync, rmSync, renameSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { toMarkdown, readMarkdown, readHtml, expected, assertSame, units, sha256, endLine } from './model.mjs';
import * as pages from './pages.mjs';
import { root, option, where, load, context, missingIds, questionsHash } from './inputs.mjs';
import { compile } from './languages.mjs';
import { staleDocs, shown } from './docs.mjs';
import { licencePath } from './rights.mjs';
import { readQr, svgModules } from './qr.mjs';
import { evolution, indexView, caseView, casePath, archivePath, history, EDITIONS, editionRedirects, redirectsOf } from './evolution.mjs';
import * as records from './evolution-pages.mjs';
import { addSearchPages, canonicalDownloadHeaders, EN_DESCRIPTIONS, CONTENT_ROUTES, localePath, routeFile, isCaseRoute } from './seo.mjs';
import { loadSearchCopy, indexNowFile } from './search-copy.mjs';

const args = process.argv.slice(2);
// On Vercel anything that is not explicitly a preview has to pass the release checks.
const release = args.includes('--release') || Boolean(process.env.VERCEL && process.env.VERCEL_ENV !== 'preview');
const out = option(args, '--out', `${root}/${args.includes('--local') ? 'dist-local' : 'dist'}`);
const fail = (list) => { console.error(`Build stopped. The previous build in ${out} was not changed.\n${list.map((x) => `- ${x}`).join('\n')}`); process.exit(1); };
if (args.includes('--local') && (process.env.VERCEL || where(out) === where(`${root}/dist`))) fail(['--local is for this computer only. It never runs on a host and never writes to dist/, the folder of the release.']);
let input; try { input = await load(args); } catch (e) { fail(e.problems || [e.message]); }
const { cfg, questions, doc, imported, support, reg, books } = input, main = books.get(reg.default);
if (!doc) fail(['No imported edition and no sample text were found.']);

const text = (p) => readFileSync(`${root}/${p}`, 'utf8');
const ids = new Set([...doc.chapters.map((c) => c.id), ...units(doc).map((u) => u.id)]);
const problems = [];
for (const q of questions) if (q.passage_id && !ids.has(q.passage_id)) problems.push(`Question "${q.id}" points to missing paragraph "${q.passage_id}".`);
// A category and one discussion in it have different addresses, and all of them belong to one repository.
const repo = /^https:\/\/github\.com\/[\w-]+\/[\w.-]+(?=$|\/)/, homes = new Set();
const shape = { repository: '', source: '/(tree|blob)/[\\w./-]+', contributors: '/blob/[\\w./-]+/CONTRIBUTORS\\.md', discussions: '/discussions' };
const address = (k, v, rest, what) => { const home = repo.exec(v)?.[0]; if (!home) problems.push(`GitHub address for ${k} is not a https://github.com/ address of a repository.`); else { homes.add(home.toLowerCase()); if (!new RegExp(`^${rest}$`).test(v.slice(home.length))) problems.push(`GitHub address for ${k} is not ${what}.`); } };
for (const [k, v] of Object.entries(cfg.github)) if (v) { const slug = k.replaceAll('_', '-'); address(k, v, shape[k] ?? `/discussions/(new\\?category=|categories/)${slug}`, k in shape ? 'the kind of page it should be' : `the address of the category "${slug}"`); }
for (const q of questions) if (q.discussion_url) address(`question ${q.id}`, q.discussion_url, '/discussions/\\d+', 'one discussion. It has to end in a number');
const after = cfg.after_reading_discussions;
if (after && after.edition === doc.edition) {
  const expectedIds = (doc.after?.units || []).map(u => u.id);
  const links = after.links || {};
  if (!expectedIds.length || Object.keys(links).length !== expectedIds.length || expectedIds.some(id => typeof links[id] !== 'string' || !links[id])) problems.push('Final question discussion links must match exactly the questions of this edition.');
  const addresses = Object.values(links);
  if (new Set(addresses).size !== addresses.length || addresses.some(v => questions.some(q => q.discussion_url === v))) problems.push('Final questions must have separate discussions, distinct from editorial questions.');
  for (const [id, v] of Object.entries(links)) if (typeof v === 'string' && v) address(`final question ${id}`, v, '/discussions/\\d+', 'one discussion. It has to end in a number');
} else if (after && release) problems.push('Final question discussion links were not checked for this edition.');
if (homes.size > 1) problems.push(`The GitHub addresses belong to different repositories: ${[...homes].join(', ')}.`);
const qr = {};
for (const a of support.assets) try {
  qr[a.id] = readFileSync(`${option(args, '--qr', `${root}/support`)}/${a.id}.svg`, 'utf8');
  if (readQr(svgModules(qr[a.id])) !== a.address) problems.push(`The QR code for ${a.asset} does not match its address.`);
} catch (e) { problems.push(`The QR code for ${a.asset} cannot be read: ${e.message}`); }
const { signed } = context(input, reg.default, false);
if (!doc.sample && main.release.text?.edition === doc.edition && main.release.text.sha256 !== main.hash) problems.push(`The text of edition ${doc.edition} is not the text that was approved (locales/${reg.default}/release.json). Changed content needs a new check.`);
// A further language: its book has to belong to the same work, and a release needs its own approvals.
for (const b of books.values()) if (!b.lang.isDefault) {
  const at = `locales/${b.tag}`, say = (x) => problems.push(`${at}: ${x}`), r = b.release, d = b.doc;
  if (d.language !== b.tag) say(`the book is marked as "${d.language}".`);
  if (d.sample) say('the book is sample text.');
  if (r.edition !== d.edition) say(`the release record is for edition ${r.edition}, the book is edition ${d.edition}.`);
  if (r.corresponds_to && r.corresponds_to.edition === doc.edition) {
    const lost = missingIds(doc, d), extra = missingIds(d, doc), order = (m) => units(m).map((u) => u.id).join();
    if (lost.length) say(`these addresses of edition ${doc.edition} are missing: ${lost.join(', ')}.`);
    if (extra.length) say(`these addresses are not in edition ${doc.edition}: ${extra.join(', ')}.`);
    if (!lost.length && !extra.length && order(doc) !== order(d)) say('the paragraphs stand in another order.');
  }
  for (const q of b.questions) if (q.passage_id && !new Set(units(d).map((u) => u.id)).has(q.passage_id)) say(`question "${q.id}" points to missing paragraph "${q.passage_id}".`); // as for the default language: no paragraph claimed is no mistake in a preview
  const rules = JSON.parse(readFileSync(option(args, '--vercel', `${root}/vercel.json`), 'utf8')).headers, file = b.lang.path('/downloads/manifesto.html'), named = rules.findLast((x) => new RegExp(`^${x.source}$`).test(file) && x.headers.some((h) => h.key === 'Content-Disposition'))?.headers.find((h) => h.key === 'Content-Disposition')?.value;
  if (named !== `attachment; filename="${b.lang.downloads.html}"`) say(`vercel.json gives ${file} the file name ${named || 'of the address'}, expected "${b.lang.downloads.html}".`);
  if (r.rehearsal && process.env.VERCEL) say('the approvals are a rehearsal ("rehearsal" in release.json). They are for checks on a computer, and a host refuses them.');
  if (!release || b.local) continue;
  const bound = (x) => x?.edition === d.edition && x?.sha256 === b.hash;
  if (b.lang.availability !== 'approved') say('the language is for local checks only ("availability" in language.json).');
  if (!r.text?.approved) say('the text is not approved (text in release.json).'); else if (!bound(r.text)) say('the approval of the text is for other content. Changed content needs a new check.');
  if (!r.rights?.confirmed) say('the rights are not confirmed (rights in release.json).'); else if (!bound(r.rights)) say('the rights were confirmed for other content.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.released_at || '')) say('the release date is missing (released_at in release.json).');
  if (!d.edition || /sample|draft|test|local/i.test(d.edition)) say('the edition number is missing or temporary.');
  if (!context(input, b.tag, true).signed) say(`the signature in the book is not "${b.lang.signature}".`);
  if (!r.questions?.sha256 || r.questions.edition !== d.edition || r.questions.sha256 !== questionsHash(b.questions, d)) say('the questions and their paragraphs were not checked for this content (questions in release.json).');
}
if (release) {
  if (!imported) problems.push('No imported English edition (manifesto/manifesto.json).');
  if (doc.sample) problems.push('The text is sample text.');
  if (!doc.approved) problems.push('The edition is not marked as approved (import with --approved).');
  if (!doc.edition || /sample|draft|test|local/i.test(doc.edition)) problems.push('The edition number is missing or temporary.');
  if (!doc.released_at) problems.push('The release date is missing (import with --date).');
  if (doc.language !== 'en') problems.push('The edition is not marked as English.');
  if (!/^https:\/\/[a-z0-9.-]+$/.test(cfg.canonical_origin || '')) problems.push('canonical_origin is missing in site.config.json.');
  for (const k of Object.keys(cfg.github)) if (!cfg.github[k]) problems.push(`github.${k} is missing in site.config.json.`);
  if (!problems.length) for (const f of staleDocs(context(input, reg.default, true), option(args, '--docs', root))) problems.push(`${f} does not match this edition. Run npm run docs.`);
  if (cfg.rights_confirmed_for_edition !== doc.edition) problems.push(`The rights to edition ${doc.edition} are not confirmed (rights_confirmed_for_edition in site.config.json).`);
  if (!signed) problems.push(`The signature in the edition is not "${cfg.attribution}". Nothing was changed: decide which one is right.`);
  if (!support.owner_confirmed) problems.push('The owner has not confirmed the addresses for support (owner_confirmed in support/support.json).');
  for (const q of questions) {
    if (!q.passage_id || q.verified_for_edition !== doc.edition) problems.push(`Question "${q.id}" has no paragraph checked for edition ${doc.edition}.`);
    if (!q.discussion_url) problems.push(`Question "${q.id}" has no discussion address.`);
  }
}
// The records about changes. A mistake in one of them stops every build, and training records never get into a release or onto a host.
const evo = input.evolution = evolution(input, release);
problems.push(...evo.problems);
if (evo.training && (release || process.env.VERCEL)) problems.push('docs/evolution/registry.json: fictional: these are training records. They are for this computer only: no release and no host takes them.');
// A training copy is made with a local kit that is not part of the public files. Without the kit nothing here can build one.
const KIT = `${root}/training/outside.mjs`, stubOutside = evo.training && existsSync(KIT) ? (await import(KIT)).stubOutside : null;
if (evo.training && !stubOutside) problems.push('docs/evolution/registry.json: fictional: these are training records, and the training kit is not here. They are never part of the site.');
// Old links with an edition have to go on leading to the words of that edition, so the settings of the host belong to the release.
if (!evo.alone && (release || evo.training)) { const settings = JSON.parse(readFileSync(option(args, '--vercel', `${root}/vercel.json`), 'utf8')); for (const b of books.values()) if (JSON.stringify(redirectsOf(settings, b.lang)) !== JSON.stringify(editionRedirects(b.lang, evo.releases.get(b.tag), b.doc.edition))) problems.push(`vercel.json: redirects: the links to ${b.lang.path('/manifesto')}?edition=… do not fit the recorded editions. Run npm run evolution -- links.`); }
if (problems.length) fail(problems);

const files = new Map();
const put = (path, data) => { if (files.has(path)) throw new Error(`Two parts of the site want the same file: ${path}`); files.set(path, Buffer.from(data)); };
const font = (pkg, f) => readFileSync(`${root}/node_modules/@fontsource-variable/${pkg}/files/${f}`);
if (!doc.sample && !signed) console.warn(`Note: the signature in this edition is not "${cfg.attribution}". A release build will stop.`);

try {
  // --- Shared by all languages
  const css = text('src/style.css').replace(/\n\s*/g, '\n');
  const fonts = { 'figtree.woff2': font('figtree', 'figtree-latin-wght-normal.woff2'), 'serif.woff2': font('source-serif-4', 'source-serif-4-latin-wght-normal.woff2'), 'serif-italic.woff2': font('source-serif-4', 'source-serif-4-latin-wght-italic.woff2') };
  for (const [n, b] of Object.entries(fonts)) put(`assets/${n}`, b);
  const fontLicences = ['figtree', 'source-serif-4'].map((f) => { const t = text(`node_modules/@fontsource-variable/${f}/LICENSE`); put(`assets/OFL-${f}.txt`, t); return t; });
  for (const l of cfg.licences) put(licencePath(l).slice(1), text(l.file));
  for (const [id, svg] of Object.entries(qr)) put(`assets/qr-${id}.svg`, svg);
  put('assets/style.css', css);
  put('assets/evolution.css', text('src/evolution.css').replace(/\n\s*/g, '\n'));
  put('assets/boot.js', text('src/boot.js'));
  if (books.size > 1) put('assets/languages.js', text('src/languages.js'));
  if (books.size > 1 || [...books.values()].some((b) => b.lang.dir === 'rtl')) put('assets/languages.css', text('src/languages.css').replace(/\n\s*/g, '\n'));
  put('assets/field.svg', pages.fieldSvg());
  put('assets/icon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#05080f" d="M0 0h32v32H0z"/><path stroke="#22e6df" stroke-width="3" d="M8 7v18M14 7v18"/><path stroke="#f3efe6" stroke-width="3" d="M19 10h8M19 16h8M19 22h8"/></svg>\n');

  const source = context(input, reg.default, release), original = shown(source), sourceOf = (f) => original[f] ?? source.source(f);
  for (const { tag, lang, at } of books.values()) {
    const c = context(input, tag, release), { status, url, doc, questions } = c, inside = lang.prefix ? `${lang.prefix.slice(1)}/` : '', add = (path, data) => put(inside + path, data);
    c.analytics = release && ![...books.values()].some((b) => b.local); // none in a build for this computer
    for (const q of questions) if (q.passage_id && !c.passage(q)) console.warn(`Note: ${lang.isDefault ? '' : `${tag}, `}question "${q.id}" has a paragraph that was not checked for edition ${doc.edition}. Its link is hidden.`);
    const script = (f) => compile(text(`src/${f}`), lang, `src/${f}`);
    for (const f of ['field.js', 'forms.js', 'home.js', 'actions.js', 'reader.js']) put(`${c.scripts.slice(1)}/${f}`, script(f));
    put(c.card.slice(1).split('?')[0], readFileSync(at(lang.social_card)));

    // The letters that a language adds to the fonts of the site. The family name stays, so the styles are the same for all.
    const faces = lang.fonts.map((f) => ({ ...f, data: f.package ? font(f.package, f.file) : readFileSync(at(f.file)) })), face = (f, src) => `@font-face{font-family:"${f.family}";src:url(${src}) format("woff2");font-weight:${f.weight};${f.style === 'italic' ? 'font-style:italic;' : ''}font-display:swap;unicode-range:${f.range}}`;
    for (const f of faces) put(`assets/${f.as}`, f.data);
    if (faces.length) put(`assets/fonts-${tag}.css`, faces.map((f) => face(f, `/assets/${f.as}`)).join('\n') + '\n');
    c.fontLicences = [...fontLicences, ...[...new Set(lang.fonts.map((f) => f.licence).filter(Boolean))].map((f) => { const t = readFileSync(at(f), 'utf8'); put(`assets/${f.split('/').at(-1)}`, t); return t; })];

    const want = expected(doc, lang);
    const fragments = [];
    const md = toMarkdown(doc, { fragments, lang, edition: doc.edition, released_at: doc.released_at, status: status.toLowerCase(), rights: c.rights.line || c.rights.missing, note: c.training && lang.t('evolution.training'), link: (id) => (c.release ? url(`/manifesto#${id}`) : null) });
    assertSame(`${inside}manifesto.md`, want, readMarkdown(md));
    add('manifesto.md', md);
    add('manifesto.txt', md);
    const readingRoot = 'manifesto/reading/';
    const readingItems = fragments.map((f, i) => {
      const ending = f.id === 'closing' ? endLine(doc.edition, lang) : `END-FRAGMENT ${doc.edition} ${doc.language} ${f.id}`;
      const b = [...f.header, `Fragment ${i + 1}/${fragments.length}: ${f.id}`, ...f.chunks, ...(f.id === 'closing' ? [] : [ending])].join('\n\n') + '\n';
      const parsed = readMarkdown(b), path = `${readingRoot}${f.id}.md`;
      add(path, b);
      const plainPath = `${readingRoot}${f.id}.txt`;
      add(plainPath, b);
      return { id: f.id, position: i + 1, url: url('/' + path), plain_url: url('/' + plainPath), ...(f.id === 'closing' ? {} : { html: url(`/manifesto/chapters/${f.id}`) }), paragraphs: f.paragraphs, units: parsed.map(([id]) => id), bytes: Buffer.byteLength(b), sha256: sha256(Buffer.from(b)), last_line: ending };
    });
    assertSame(`${inside}reading fragments`, want, readingItems.flatMap(f => readMarkdown(files.get(inside + readingRoot + f.id + '.md').toString('utf8'))));
    if (readingItems.reduce((sum, f) => sum + f.paragraphs, 0) !== c.stats.paragraphs) throw new Error(`${inside}reading fragments have the wrong paragraph count`);
    // Plain-text batches keep direct URL count below common retrieval limits.
    const batches = [];
    for (let i = 0; i < readingItems.length; i += 5) {
      const items = readingItems.slice(i, i + 5), batchPath = `${readingRoot}batch-${batches.length + 1}.txt`;
      const b = Buffer.concat(items.map(f => files.get(inside + readingRoot + f.id + '.txt')));
      add(batchPath, b);
      batches.push({ position: batches.length + 1, url: url('/' + batchPath), fragments: items.map(f=>f.id), units: items.flatMap(f=>f.units), bytes: b.length, sha256: sha256(b), last_line: items.at(-1).last_line });
    }
    assertSame(`${inside}reading batches`, want, batches.flatMap(f=>readMarkdown(files.get(inside + readingRoot + 'batch-' + f.position + '.txt').toString('utf8'))));
    const readingIndex = [lang.t('llms.reading_intro', { title: c.name, edition: doc.edition, language: doc.language, chapters: c.stats.chapters, paragraphs: c.stats.paragraphs }), `TXT: ${url('/manifesto.txt')}`, ...batches.map(f=>`Batch ${f.position}: ${f.url} | ${f.fragments.join(', ')}`), ...readingItems.map(f => `${f.position}. ${f.id} | ${f.plain_url}\nMarkdown: ${f.url}\n${f.html ? `HTML: ${f.html}\n` : ''}IDs (${f.units.length}): ${f.units.join(', ')}\nLast line: ${f.last_line}`), lang.t('llms.reading_end', { end: endLine(doc.edition, lang) })].join('\n\n') + '\n';
    add(`${readingRoot}index.txt`, readingIndex);
    c.reading = { index: url('/' + readingRoot + 'index.txt'), plain: url('/manifesto.txt'), fragments: readingItems, batches };

    const inlineCss = css.replace(/url\(\/assets\/([\w-]+\.woff2)\)/g, (_, n) => `url(data:font/woff2;base64,${fonts[n].toString('base64')})`) + (lang.dir === 'rtl' ? text('src/languages.css').replace(/\n\s*/g, '\n') : '') + faces.map((f) => `${face(f, `data:font/woff2;base64,${f.data.toString('base64')}`)}\n`).join('');
    const off = pages.offline(c, { css: inlineCss, scripts: [text('src/boot.js'), (script('forms.js') + script('actions.js')).replace(/^import .*$/gm, '').replace(/^export /gm, ''), script('reader.js')] });
    assertSame(`${inside}downloads/manifesto.html`, want, readHtml(off));
    add('downloads/manifesto.html', off);

    const describe = (path, media_type) => { const b = files.get(inside + path); return { url: url('/' + path), media_type, bytes: b.length, sha256: sha256(b), ...c.stats }; };
    c.documents = [describe('manifesto.md', 'text/markdown; charset=utf-8'), describe('downloads/manifesto.html', 'text/html; charset=utf-8'), describe('manifesto.txt', 'text/plain; charset=utf-8')];

    const web = pages.reader(c);
    assertSame(`${lang.prefix}/manifesto`, want, readHtml(web));
    add('manifesto/index.html', web);
    add('index.html', pages.home(c));
    add('agents/index.html', pages.agents(c));
    // A document that changes with the edition is rendered from the same source as npm run docs.
    const current = shown(c), own = (f) => current[f] ?? c.source(f), ids = (f) => (lang.isDefault ? undefined : sourceOf(f));
    for (const d of pages.DOCUMENTS) add(`${d.path.slice(1)}/index.html`, pages.documentPage(c, d, own(d.file), ids(d.file)));
    add('how-it-was-created/index.html', pages.creation(c, own('docs/CREATION.md'), own('CONTRIBUTORS.md'), { account: ids('docs/CREATION.md'), record: ids('CONTRIBUTORS.md') }));
    add('participate/index.html', pages.participate(c, own('CONTRIBUTING.md')));
    add('support/index.html', pages.support(c));
    if (lang.isDefault) put('404.html', pages.notFound(c));
    // What was questioned, decided and released: a page and a JSON file from one view, and the words of each released edition.
    const view = indexView(c), plainJson = (o) => `${JSON.stringify(o, null, 2)}\n`, overview = records.index(c, view);
    add('evolution/index.html', overview); add('evolution.json', plainJson(view));
    if (overview.includes('/evolution.js"')) put(`${c.scripts.slice(1)}/evolution.js`, script('evolution.js'));
    if (!evo.alone) { add(`${EDITIONS.slice(1)}/index.html`, records.editions(c)); put(`${c.scripts.slice(1)}/editions.js`, script('editions.js').replace('{past}', (evo.releases.get(tag) || []).map((r) => r.edition).filter((e) => e !== doc.edition).join(' '))); }
    for (const { id } of view.cases) { const v = caseView(c, id); add(`${casePath(id).slice(1)}/index.html`, records.casePage(c, v)); add(`${casePath(id).slice(1)}.json`, plainJson(v)); }
    for (const r of evo.releases.get(tag) || []) { const at = archivePath(r.edition).slice(1); add(`${at}/index.html`, records.archive(c, r, r === evo.releases.get(tag).at(-1))); add(`${at}.md`, r.markdownBytes); }
    // Files for agents hold plain spaces in the languages that were added later. The first language keeps its bytes.
    const plainSpaces = (s) => (lang.isDefault ? s : s.replace(/\u00a0/g, ' '));
    add('llms.txt', plainSpaces(pages.llms(c)));
    add('project.json', plainSpaces(JSON.stringify({
      schema_version: 2, status: c.release ? 'published' : 'preview', project_question: lang.t('project_question'), sample_text: doc.sample, language: doc.language, title: doc.title, edition: doc.edition, released_at: doc.released_at, ...(doc.edition_line ? { edition_line: doc.edition_line, edition_date: doc.edition_date, edition_id_status: c.temporary ? 'temporary' : 'assigned' } : {}),
      canonical_url: c.release ? cfg.canonical_origin + (lang.prefix || '/') : null, reading_guide: url('/llms.txt'), web_text: url('/manifesto'), access: lang.t(c.release ? 'metadata.access_public' : 'metadata.access_preview'), documents: c.documents,
      reading_fragments: c.reading,
      complete_text: { chapters: c.outline.chapters.length, body: c.outline.body, notes: c.outline.notes, signature: c.outline.signature, final_id: c.outline.final, last_line_of_markdown: endLine(doc.edition, lang) },
      ...(doc.parts ? { parts: doc.parts.map((p) => ({ id: p.id, label: p.label, title: p.title, url: url(`/manifesto#${p.id}`), chapters: p.chapters })) } : {}),
      chapters: c.outline.chapters.map((h) => ({ id: h.id, ...(h.number ? { number: h.number } : {}), title: h.title, url: url(`/manifesto#${h.id}`), paragraphs: h.count, first_paragraph: h.first, last_paragraph: h.last })),
      questions: questions.map((q) => ({ id: q.id, text: q.text, context: q.context || null, written_by: 'editors', url: url(`/#${q.id}`), passage_url: c.passage(q) ? url(`/manifesto#${c.passage(q)}`) : null, discussion_url: q.discussion_url })),
      repository: cfg.github.repository, discussions: cfg.github.discussions, research_requests: cfg.github.research_requests, rights: c.rights.line, licensing: c.rights.data, participation: url('/participate'), governance: url('/governance'),
      // Added with the records about changes: the page, and the same in JSON with an address for each record.
      evolution: { page: url('/evolution'), json: url('/evolution.json') }, ...(c.training ? { fictional: true } : {}),
      // Added for more than one language. Nothing above changes its meaning.
      ...(lang.isDefault ? {} : { language_name: lang.name, text_direction: lang.dir, status_label: status, corresponds_to: c.record.corresponds_to, version_kind: c.record.kind, content_sha256: books.get(tag).hash }),
      ...(c.published.length > 1 ? { available_versions: c.published.map((l) => ({ language: l.tag, name: l.name, title: l.title, edition: l.edition, released_at: l.released_at, home: c.origin + l.path('/'), web_text: c.origin + l.path('/manifesto'), markdown: c.origin + l.path('/manifesto.md'), metadata: c.origin + l.path('/project.json'), reading_guide: c.origin + l.path('/llms.txt') })) } : {}),
    }, null, 2)) + '\n');
  }
  // One generator writes the chapter pages, the links between languages, the sitemap and robots.txt, once for all languages.
  // A language that is checked locally is passed as local, never as published.
  const search = reg.tags.filter((tag) => books.has(tag)).map((tag) => {
    const lang = reg.get(tag), b = books.get(tag), published = !b.local && reg.published.includes(tag) && Boolean(b.doc.approved && b.doc.released_at) && !b.doc.sample;
    const copy = !input.alone && cfg.search_copy_edition && !b.doc.sample ? loadSearchCopy(option(args, '--locales', root+'/locales'), b.doc, cfg.search_copy_edition) : null;
    return { lang: tag, hreflang: lang.hreflang || tag, prefix: lang.prefix, dir: lang.dir, nativeName: lang.name, published, local: Boolean(b.local || (!release && !published && !b.doc.sample)), doc: b.doc, labels: lang.raw('chapter_page'), notice: evo.training ? lang.t('evolution.training') : b.local ? lang.raw('reader').preview.trim() : '', history: history(context(input, tag, release)),
      searchCopy: copy, descriptions: copy ? Object.fromEntries(Object.entries(copy.chapters).map(([id,x])=>[id,x.description])) : lang.isDefault && b.doc.edition === 'beta-1.0' ? EN_DESCRIPTIONS : undefined, routes: [...CONTENT_ROUTES, ...evo.cases.map((x) => casePath(x.id)).filter(isCaseRoute)].filter((p) => files.has(routeFile(localePath(lang, p)))) };
  });
  const searchRelease = release && !search.some((l) => l.local);
  if (searchRelease) for (const rule of canonicalDownloadHeaders(search, cfg.canonical_origin)) {
    const want = rule.headers[0].value, got = JSON.parse(readFileSync(option(args, '--vercel', `${root}/vercel.json`), 'utf8')).headers.filter((r) => r.source === rule.source).flatMap((r) => r.headers).find((h) => h.key === 'Link')?.value;
    if (got !== want) throw new Error(`vercel.json gives ${rule.source} ${got ? `the link ${got}` : 'no link to the full book'}, expected Link: ${want}`);
  }
  addSearchPages({ files, locales: search, origin: cfg.canonical_origin, release: searchRelease, brand: cfg.brand });
  const indexKey = indexNowFile(cfg.indexnow_public_key, searchRelease && !input.alone);
  if (indexKey) put(indexKey.name,indexKey.body);
  if (evo.training) stubOutside(files, context(input, reg.default, false));
} catch (e) { fail([e.message]); }

const tmp = `${out}.next`;
rmSync(tmp, { recursive: true, force: true });
for (const [p, b] of files) { mkdirSync(dirname(`${tmp}/${p}`), { recursive: true }); writeFileSync(`${tmp}/${p}`, b); }
rmSync(out, { recursive: true, force: true });
renameSync(tmp, out);
for (const b of books.values()) { const c = context(input, b.tag, release); console.log(`${b.lang.isDefault ? `Built ${files.size} files (${c.status.toLowerCase()})` : `With ${b.tag} (${b.local ? 'local check only' : c.release ? 'published' : 'preview'})`}: "${b.doc.title}", edition ${b.doc.edition}, ${c.stats.words} words. Web, Markdown and offline text match the source.`); }
