// npm run build            preview build (sample text until an edition is imported)
// npm run build:release    strict build; stops unless everything needed for release is present
import { readFileSync, writeFileSync, mkdirSync, rmSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { toMarkdown, readMarkdown, readHtml, expected, assertSame, units, sha256, endLine } from './model.mjs';
import * as pages from './pages.mjs';
import { root, option, load, context } from './inputs.mjs';
import { staleDocs, documents } from './docs.mjs';
import { signatureMatches, licencePath } from './rights.mjs';
import { readQr, svgModules } from './qr.mjs';
import { addSearchPages, EN_LABELS, EN_DESCRIPTIONS, CONTENT_ROUTES } from './seo.mjs';

const args = process.argv.slice(2);
// On Vercel anything that is not explicitly a preview has to pass the release checks.
const release = args.includes('--release') || Boolean(process.env.VERCEL && process.env.VERCEL_ENV !== 'preview');
const out = option(args, '--out', `${root}/dist`);
const fail = (list) => { console.error(`Build stopped. The previous build in ${out} was not changed.\n${list.map((x) => `- ${x}`).join('\n')}`); process.exit(1); };
const input = load(args), { cfg, questions, doc, imported, support } = input;
if (!doc) fail(['No imported edition and no sample text were found.']);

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
const signed = signatureMatches(cfg, doc);
if (release) {
  if (!imported) problems.push('No imported English edition (manifesto/manifesto.json).');
  if (doc.sample) problems.push('The text is sample text.');
  if (!doc.approved) problems.push('The edition is not marked as approved (import with --approved).');
  if (!doc.edition || /sample|draft|test|local/i.test(doc.edition)) problems.push('The edition number is missing or temporary.');
  if (!doc.released_at) problems.push('The release date is missing (import with --date).');
  if (doc.language !== 'en') problems.push('The edition is not marked as English.');
  if (!/^https:\/\/[a-z0-9.-]+$/.test(cfg.canonical_origin || '')) problems.push('canonical_origin is missing in site.config.json.');
  for (const k of Object.keys(cfg.github)) if (!cfg.github[k]) problems.push(`github.${k} is missing in site.config.json.`);
  if (!problems.length) for (const f of staleDocs(context(input, true), option(args, '--docs', root))) problems.push(`${f} does not match this edition. Run npm run docs.`);
  if (cfg.rights_confirmed_for_edition !== doc.edition) problems.push(`The rights to edition ${doc.edition} are not confirmed (rights_confirmed_for_edition in site.config.json).`);
  if (!signed) problems.push(`The signature in the edition is not "${cfg.attribution}". Nothing was changed: decide which one is right.`);
  if (!support.owner_confirmed) problems.push('The owner has not confirmed the addresses for support (owner_confirmed in support/support.json).');
  for (const q of questions) {
    if (!q.passage_id || q.verified_for_edition !== doc.edition) problems.push(`Question "${q.id}" has no paragraph checked for edition ${doc.edition}.`);
    if (!q.discussion_url) problems.push(`Question "${q.id}" has no discussion address.`);
  }
}
if (problems.length) fail(problems);

const files = new Map();
const put = (path, data) => files.set(path, Buffer.from(data));
const text = (p) => readFileSync(`${root}/${p}`, 'utf8');
const font = (pkg, f) => readFileSync(`${root}/node_modules/@fontsource-variable/${pkg}/files/${f}`);

const c = context(input, release), { status, url } = c;
c.signed = signed;
if (!doc.sample && !signed) console.warn(`Note: the signature in this edition is not "${cfg.attribution}". A release build will stop.`);
for (const q of questions) if (q.passage_id && !c.passage(q)) console.warn(`Note: question "${q.id}" has a paragraph that was not checked for edition ${doc.edition}. Its link is hidden.`);
try {
  const css = text('src/style.css').replace(/\n\s*/g, '\n');
  const fonts = { 'figtree.woff2': font('figtree', 'figtree-latin-wght-normal.woff2'), 'serif.woff2': font('source-serif-4', 'source-serif-4-latin-wght-normal.woff2'), 'serif-italic.woff2': font('source-serif-4', 'source-serif-4-latin-wght-italic.woff2') };
  for (const [n, b] of Object.entries(fonts)) put(`assets/${n}`, b);
  c.fontLicences = ['figtree', 'source-serif-4'].map((f) => { const t = text(`node_modules/@fontsource-variable/${f}/LICENSE`); put(`assets/OFL-${f}.txt`, t); return t; });
  for (const l of cfg.licences) put(licencePath(l).slice(1), text(l.file));
  for (const [id, svg] of Object.entries(qr)) put(`assets/qr-${id}.svg`, svg);
  put('assets/style.css', css);
  put('assets/social-card.png', readFileSync(`${root}/src/social-card.png`));
  for (const s of ['boot.js', 'field.js', 'forms.js', 'home.js', 'actions.js', 'reader.js']) put(`assets/${s}`, text(`src/${s}`));
  put('assets/field.svg', pages.fieldSvg());
  put('assets/icon.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#05080f" d="M0 0h32v32H0z"/><path stroke="#22e6df" stroke-width="3" d="M8 7v18M14 7v18"/><path stroke="#f3efe6" stroke-width="3" d="M19 10h8M19 16h8M19 22h8"/></svg>\n');

  const want = expected(doc);
  const md = toMarkdown(doc, { edition: doc.edition, released_at: doc.released_at, status: status.toLowerCase(), rights: c.rights.line || c.rights.missing, link: (id) => (release ? url(`/manifesto#${id}`) : null) });
  assertSame('manifesto.md', want, readMarkdown(md));
  put('manifesto.md', md);

  const inlineCss = css.replace(/url\(\/assets\/([\w-]+\.woff2)\)/g, (_, n) => `url(data:font/woff2;base64,${fonts[n].toString('base64')})`);
  const off = pages.offline(c, { css: inlineCss, scripts: [text('src/boot.js'), (text('src/forms.js') + text('src/actions.js')).replace(/^import .*$/gm, '').replace(/^export /gm, ''), text('src/reader.js')] });
  assertSame('downloads/manifesto.html', want, readHtml(off));
  put('downloads/manifesto.html', off);

  const describe = (path, media_type) => { const b = files.get(path); return { url: url('/' + path), media_type, bytes: b.length, sha256: sha256(b), ...c.stats }; };
  c.documents = [describe('manifesto.md', 'text/markdown; charset=utf-8'), describe('downloads/manifesto.html', 'text/html; charset=utf-8')];

  const web = pages.reader(c);
  assertSame('/manifesto', want, readHtml(web));
  put('manifesto/index.html', web);
  put('index.html', pages.home(c));
  put('agents/index.html', pages.agents(c));
  // A document that changes with the edition is rendered from the same source as npm run docs.
  const current = documents(c), source = (f) => current[f] ?? text(f);
  for (const d of pages.DOCUMENTS) put(`${d.path.slice(1)}/index.html`, pages.documentPage(c, d, source(d.file)));
  put('how-it-was-created/index.html', pages.creation(c, text('docs/CREATION.md'), text('CONTRIBUTORS.md')));
  put('participate/index.html', pages.participate(c, source('CONTRIBUTING.md')));
  put('support/index.html', pages.support(c));
  put('404.html', pages.notFound(c));
  put('llms.txt', pages.llms(c));
  put('project.json', JSON.stringify({
    schema_version: 2, status: release ? 'published' : 'preview', project_question: 'Can we help another intelligence surpass us and still have a future of our own?', sample_text: doc.sample, language: doc.language, title: doc.title, edition: doc.edition, released_at: doc.released_at, ...(doc.edition_line ? { edition_line: doc.edition_line, edition_date: doc.edition_date, edition_id_status: c.temporary ? 'temporary' : 'assigned' } : {}),
    canonical_url: release ? cfg.canonical_origin + '/' : null, reading_guide: url('/llms.txt'), web_text: url('/manifesto'), access: release ? 'public' : 'signed-in reviewers only', documents: c.documents,
    complete_text: { chapters: c.outline.chapters.length, body: c.outline.body, notes: c.outline.notes, signature: c.outline.signature, final_id: c.outline.final, last_line_of_markdown: endLine(doc.edition) },
    ...(doc.parts ? { parts: doc.parts.map((p) => ({ id: p.id, label: p.label, title: p.title, url: url(`/manifesto#${p.id}`), chapters: p.chapters })) } : {}),
    chapters: c.outline.chapters.map((h) => ({ id: h.id, ...(h.number ? { number: h.number } : {}), title: h.title, url: url(`/manifesto#${h.id}`), paragraphs: h.count, first_paragraph: h.first, last_paragraph: h.last })),
    questions: questions.map((q) => ({ id: q.id, text: q.text, context: q.context || null, written_by: 'editors', url: url(`/#${q.id}`), passage_url: c.passage(q) ? url(`/manifesto#${c.passage(q)}`) : null, discussion_url: q.discussion_url })),
    repository: cfg.github.repository, discussions: cfg.github.discussions, research_requests: cfg.github.research_requests, rights: c.rights.line, licensing: c.rights.data, participation: url('/participate'), governance: url('/governance'),
  }, null, 2) + '\n');
  // Until the multilingual build is integrated, the only released locale is EN.
  // The same generator accepts the already release-gated registry from that build.
  const locale = !doc.sample && doc.approved && doc.released_at && cfg.canonical_origin ? {
    lang: 'en', hreflang: 'en', prefix: '', nativeName: 'English', dir: 'ltr', published: true,
    doc, labels: EN_LABELS, descriptions: doc.edition === 'beta-1.0' ? EN_DESCRIPTIONS : {}, routes: CONTENT_ROUTES
  } : null;
  addSearchPages({ files, locales: locale ? [locale] : [], origin: cfg.canonical_origin, release, brand: cfg.brand });
} catch (e) { fail([e.message]); }

const tmp = `${out}.next`;
rmSync(tmp, { recursive: true, force: true });
for (const [p, b] of files) { mkdirSync(dirname(`${tmp}/${p}`), { recursive: true }); writeFileSync(`${tmp}/${p}`, b); }
rmSync(out, { recursive: true, force: true });
renameSync(tmp, out);
console.log(`Built ${files.size} files (${status.toLowerCase()}): "${doc.title}", edition ${doc.edition}, ${c.stats.words} words. Web, Markdown and offline text match the source.`);
