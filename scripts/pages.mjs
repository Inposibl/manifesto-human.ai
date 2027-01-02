// The page templates, shared by all languages. The words come from the dictionary of a language, c.lang.
// Page functions take one context object, made in inputs.mjs for one language.
import { esc, plain, endLine, partName, partSeparator, numbering } from './model.mjs';
import { toHtml } from './markdown.mjs';
import { licencePath } from './rights.mjs';
import { history, retired, archivePath } from './evolution.mjs';
import { cells, segment, W, H, DX, DY } from '../src/field.js';

export function fieldSvg() {
  const paths = ['', '', '', ''];
  for (const c of cells(1)) { const [a, b, x, y] = segment(c).map((n) => Math.round(n * 10) / 10); paths[c[3]] += `M${a} ${b}L${x} ${y}`; }
  const colors = ['#1f5560', '#22e6df', '#f3efe6', '#b4b6b0'];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W * DX} ${H * DY}" fill="none" stroke-width="2.1">${paths.map((p, i) => `<path stroke="${colors[i]}" d="${p}"/>`).join('')}</svg>\n`;
}

// One generator for the home page, /agents and FOR_AGENTS.md. Each task has to make sense in a new chat.
const readingBatches = (c) => Array.from({length: Math.ceil((c.doc.chapters.length + 1) / 5)}, (_, i) => c.url(`/manifesto/reading/batch-${i + 1}.txt`)).join('\n');
export function tasks(c) {
  const { doc } = c, { t } = c.lang, at = { title: c.name, edition: doc.edition, end: endLine(doc.edition, c.lang), markdown: c.url('/manifesto.md'), plain: c.url('/manifesto.txt'), batches: readingBatches(c), web: c.url('/manifesto'), index: c.url('/manifesto/reading/index.txt') };
  const source = t(c.release ? 'prompts.source_release' : doc.sample ? 'sample_prompts.source_file' : 'prompts.source_file', at), stop = t(c.release ? 'prompts.stop_release' : 'prompts.stop_file', at), guard = t(doc.sample ? 'sample_prompts.guard' : 'prompts.guard');
  return ['read', 'challenge', 'alternative'].map((id) => ({ id, title: t(`prompts.${id}.title`), why: t(`prompts.${id}.why`), text: `${source}${stop}\n\n${t(`prompts.${id}.text`)}\n\n${guard}` }));
}

// The text a person takes away with a question.
export const questionText = (c, q) => { const { t } = c.lang; return [
  `${q.text}${q.context ? `\n${q.context}` : ''}`,
  [t('question_copy.id', { id: q.id }), ...(c.passage(q) ? [t('question_copy.passage', { passage: c.passage(q), edition: c.doc.edition })] : []),
    c.release ? t('question_copy.link', { url: c.url(`/#${q.id}`) }) : t('question_copy.no_link', { edition: c.doc.edition })].join('\n'),
  t('question_copy.reply'),
].join('\n\n') + '\n'; };
export const blankForm = (c, kind) => c.forms.compose(kind, [[c.lang.t('forms.edition'), c.lang.t('forms.edition_value', { edition: c.doc.edition })]], null, null);
export const extraNote = (c) => { const { t } = c.lang, { ORIGINS } = c.forms, bare = (k) => t(k).replace(` ${t('forms.optional')}`, ''); return t('agents.extra', { origin: bare('forms.origin'), origins: `${ORIGINS.slice(0, -1).join(t('common.list_comma'))}${t('common.list_or')}${ORIGINS.at(-1)}`, emerged: bare('forms.emerged') }); };

export const inlineHtml = (list, c, seen) => list.map((x) => {
  if (typeof x === 'string') return esc(x);
  if (x.t === 'br') return '<br>';
  if (x.t === 'note') {
    const n = c.doc.notes.findIndex((k) => k.id === x.ref) + 1, k = (seen[x.ref] = (seen[x.ref] || 0) + 1);
    return `<sup data-note="${x.ref}"><a href="#${x.ref}" id="ui-ref-${x.ref}-${k}" aria-label="${c.lang.t('reader.note', { n })}">${n}</a></sup>`;
  }
  if (x.t === 'a') return `<a href="${esc(x.href)}"${x.href.startsWith('https:') ? ' rel="noopener"' : ''}>${inlineHtml(x.c, c, seen)}</a>`;
  return `<${x.t}>${inlineHtml(x.c, c, seen)}</${x.t}>`;
}).join('');

// Stands after the end of the text and is marked as interface, so it never counts as the author's words.
const rightsNote = (c, offline) => {
  const { credit: k, text, missing } = c.rights, { t } = c.lang, more = offline ? '' : ` <a href="${c.path('/rights')}">${t('rights.more')}</a>`;
  return `<p class="meta" id="ui-rights" data-ui>${k ? t('rights.line', { title: esc(k.title), signature: esc(k.signature), edition: esc(k.edition), source: esc(k.source), licence: esc(k.licence), link: `<a href="${text.url}" rel="license noopener">${text.url}</a>`, changes: k.changes }) : missing}${more}</p>`;
};
// The offline file carries the fonts, so it carries their licences too.
const fontLicences = (c) => `<details class="tech" id="ui-licences" data-ui><summary>${c.lang.t('reader.font_licences')}</summary><p>${c.lang.t('reader.code_licence', c.rights.code)}</p>${c.fontLicences.map((t) => `<pre>${esc(t)}</pre>`).join('\n')}</details>`;

// The heading of a part. The label stands on its own line; what joins it to the title is read but not seen, so that the
// page reads back as the contents do. English keeps its hidden dot; Chinese joins with an ideographic space and no dot.
// Read back, both give exactly partName(p, lang), which is what the equality check with the source compares.
export const partHeading = (p, lang) => {
  const sep = partSeparator(lang);
  return sep === '. ' ? `<span class="no">${esc(p.label)}<span class="sr">.</span></span> ${esc(p.title)}` : `<span class="no">${esc(p.label)}</span><span class="sr">${esc(sep)}</span>${esc(p.title)}`;
};

function book(c, offline) {
  const seen = {}, { doc } = c, { t, count } = c.lang, past = offline ? new Map() : history(c), il = (l) => inlineHtml(l, c, seen);
  // The same paragraph in another language: part of the options of a paragraph, and without JavaScript shown for the paragraph in use.
  const pair = (id) => (offline ? '' : c.others.filter((l) => !l.missing.has(id)).map((l) => `<a class="pair" href="${l.path(`/manifesto#${id}`)}" hreflang="${l.tag}" aria-label="${esc(t('languages.paragraph', { id, name: l.name }))}">${l.short}</a>`).join(''));
  const acts = (id) => `<div class="acts" data-ui><a class="pid" href="#${id}" aria-label="${t('reader.paragraph', { id })}">${id}</a><button type="button" class="link opt" data-js data-act="options" aria-expanded="false" aria-label="${t('reader.options_for', { id })}">${t('reader.options')}</button><span class="more" data-js><button type="button" class="link" data-act="link" aria-label="${t('reader.copy_link_to', { id })}">${t('reader.copy_link')}</button><button type="button" class="link" data-act="draft" aria-label="${t('reader.draft_to', { id })}">${t('reader.draft')}</button></span>${pair(id)}${past.has(id) ? `<a href="${c.path(past.get(id).path)}" data-history aria-label="${esc(past.get(id).label)}">${past.get(id).text}</a>` : ''}</div>`;
  const gone = offline ? [] : retired(c), old = (id) => gone.filter((x) => x.before === id).map((x) => `<p class="meta" id="${x.id}" data-ui data-retired>${t(x.ids.length ? 'evolution.retired_split' : 'evolution.retired_gone', { id: x.id, was: x.was, ids: x.ids.map((i) => `<a href="#${i}">${i}</a>`).join(', ') })} <a href="${c.path(`${archivePath(x.was)}#${x.id}`)}">${t('evolution.retired_old')}</a>${past.has(x.id) ? ` · <a href="${c.path(past.get(x.id).path)}">${t('evolution.history')}</a>` : ''}</p>`).join('');
  const unit = (u, tag = 'div', inner = 'p', extra = '') => `<${tag} class="para${/^h/.test(inner) ? ' head' : ''}" id="${u.id}" data-para="${u.id}">${old(u.id)}<${inner} data-unit="${u.id}">${il(u.inline)}${extra}</${inner}>${acts(u.id)}</${tag}>`;
  const sub = doc.parts ? 'h4' : 'h3', top = doc.parts ? 'h3' : 'h2';
  const block = (b) => b.type === 'hr' ? '<hr>' : b.type === 'quote' ? `<blockquote>${b.items.map((i) => unit(i)).join('\n')}</blockquote>`
    : b.items ? `<${b.type}>${b.items.map((i) => unit(i, 'li')).join('\n')}</${b.type}>` : unit(b, 'div', b.type === 'h3' ? sub : b.type);
  let out = `<h1${long(doc.title, c.lang)}>${esc(doc.title)}</h1>${doc.subtitle ? `<p class="subtitle">${esc(doc.subtitle)}</p>` : ''}
<p class="meta">${esc(c.editionLine)}${doc.released_at ? `, ${doc.released_at}` : ''}. ${count('word', c.stats.words)}.${c.release ? '' : t('reader.preview')}</p>\n${offline ? '' : `<p class="meta" data-ui>${made(c)} · <a href="${c.path('/evolution')}">${t('evolution.nav')}</a></p>\n`}`;
  const after = (k) => { const n = c.outline.chapters[k + 1]; return n ? `\n<p class="next" data-ui><a href="#${n.id}">${t('reader.next', { chapter: `${n.number ? `${n.number}. ` : ''}${esc(n.title)}` })} <span aria-hidden="true">→</span></a></p>` : ''; };
  const chapter = (ch) => `<section id="${ch.id}" data-chapter><${top} class="ch" data-unit="${ch.id}">${ch.label ? `<span class="no">${ch.label}</span> ` : ''}${il(ch.title)}</${top}>\n${ch.blocks.map(block).join('\n')}${after(doc.chapters.indexOf(ch))}</section>`;
  out += doc.parts ? doc.parts.map((p) => `<section class="book-part" id="${p.id}"><h2 data-unit="${p.id}">${partHeading(p, c.lang)}</h2>\n${p.chapters.map((id) => chapter(doc.chapters.find((ch) => ch.id === id))).join('\n')}</section>`).join('\n') : doc.chapters.map(chapter).join('\n');
  if (doc.notes.length) out += `\n<section id="ui-notes"><h2>${t('common.notes')}</h2><ol>${doc.notes.map((n) => unit(n, 'li', 'p', Array.from({ length: seen[n.id] || 0 }, (_, k) => ` <a data-ui href="#ui-ref-${n.id}-${k + 1}" aria-label="${t('reader.back_to_text')}">↩</a>`).join(''))).join('\n')}</ol></section>`;
  if (doc.signature.length) out += `\n<footer id="ui-signature">${doc.signature.map((s) => unit(s)).join('\n')}</footer>`;
  // Final questions remain separate from the book; optional discussion links are interface, not author text.
  if (doc.after) out += `\n<aside id="${doc.after.id}" aria-labelledby="${doc.after.title_id}"><h2 id="${doc.after.title_id}" data-unit="${doc.after.id}">${esc(doc.after.title)}</h2>\n${doc.after.units.map((u) => { const href = c.afterDiscussion(u.id), record = past.get(u.id); return `<p id="${u.id}" data-unit="${u.id}"${href ? ' class="with-discussion"' : ''}>${il(u.inline)}</p>${href ? `\n<div class="question-discussion" data-ui><a href="${esc(href)}" rel="noopener" aria-describedby="${u.id}">${t('reader.discuss')}</a></div>` : ''}` + (record ? `<p class="question-discussion" data-ui><a data-history href="${c.path(record.path)}" aria-label="${esc(record.label)}">${record.text}</a></p>` : ''); }).join('\n')}</aside>`;
  return `${out}\n<p class="meta" id="ui-end" data-ui>${esc(endLine(doc.edition, c.lang))}${offline ? '' : ` <a href="${c.path('/#questions')}">${t('reader.open_questions')}</a> <a href="${c.path('/evolution')}">${t('evolution.nav')}</a>`}</p>
${rightsNote(c, offline)}`;
}

const tocLine = (h, base) => `<li><a href="${base}#${h.id}">${h.label ? `<span class="no">${h.label}</span> ` : ''}<span>${esc(plain(h.title).replace(/\{[\w-]+\}/g, ''))}</span></a></li>`;
const toc = (c, base = '') => `<ol${c.doc.parts ? ' class="parts"' : ''}>${c.doc.parts ? c.doc.parts.map((p) => `<li><a href="${base}#${p.id}">${esc(partName(p, c.lang))}</a><ol>${p.chapters.map((id) => tocLine(c.doc.chapters.find((h) => h.id === id), base)).join('')}</ol></li>`).join('') : c.doc.chapters.map((h) => tocLine(h, base)).join('')}${c.doc.notes.length ? `<li><a href="${base}#ui-notes">${c.lang.t('common.notes')}</a></li>` : ''}</ol>`;
const readName = (c) => c.lang.t(c.doc.sample ? 'sample.read' : 'common.read');
// A long title gets a smaller size, so that the text stays near the top of the page. Forty characters in a language that
// writes spaces; twelve where it does not, because one character there carries what a word does elsewhere.
export const long = (t, lang) => (t.length > (lang?.word_count === 'segments' ? 12 : 40) ? ' class="long"' : '');
export const notice = (c) => (c.release ? '' : `<aside class="state" aria-label="${c.lang.t('status.label')}"><div class="wrap"><p>${c.lang.t(c.training ? 'evolution.training' : c.doc.sample ? 'sample.notice' : 'status.notice')}</p></div></aside>`);
const logo = (c) => `<a class="logo" href="${c.path('/')}">manifesto-human<b>.ai</b></a>`;
const outside = (href, label, quiet = ' quiet') => `<a class="btn${quiet}" href="${esc(href)}" rel="noopener">${label} <span aria-hidden="true">↗</span></a>`;
// Links to the same page in the other languages. Two or three stand side by side, more of them fold into a list of names.
// has(l) says whether that page exists in a language. Where it does not, the name stands there without a link.
export function switcher(c, here, has = () => true) {
  if (!c.others.length) return '';
  const { t } = c.lang, all = [c.lang, ...c.others].sort((a, b) => c.order.indexOf(a.tag) - c.order.indexOf(b.tag)), short = all.length < 4;
  const item = (l) => { const name = short ? `${l.short}<span class="sr"> ${esc(l.name)}</span>` : esc(l.name);
    if (l.tag !== c.lang.tag && !has(l)) return `<span class="lacking" lang="${l.tag}"${l.dir === c.lang.dir ? '' : ` dir="${l.dir}"`}>${name}</span>`;
    return l.tag === c.lang.tag ? `<span aria-current="true" lang="${l.tag}"${l.dir === c.lang.dir ? '' : ` dir="${l.dir}"`}>${name}<span class="sr">, ${t('languages.current')}</span></span>` : `<a href="${l.path(here)}" hreflang="${l.tag}" lang="${l.tag}"${l.dir === c.lang.dir ? '' : ` dir="${l.dir}"`}${here === '/manifesto' && l.missing.size ? ` data-missing="${[...l.missing].join(' ')}" data-note="${esc(t('languages.missing', { id: '{id}', name: l.name }))}" data-nearest="${esc(t('languages.nearest', { name: l.name }))}"` : ''}>${name}</a>`; };
  const label = esc(t('languages.label'));
  return short ? `<nav class="langs" aria-label="${label}">${all.map(item).join('<span aria-hidden="true">/</span>')}</nav>`
    : `<nav class="langs" aria-label="${label}"><details><summary aria-label="${esc(t('languages.choose', { name: c.lang.name }))}">${c.lang.short}</summary><ul>${all.map((l) => `<li>${item(l)}</li>`).join('')}</ul></details></nav>`;
}
const nav = (c, here) => `<nav aria-label="${c.lang.t('nav.label')}">${[['/manifesto', c.lang.t(c.doc.sample ? 'sample.nav' : 'nav.manifesto')], ['/#questions', c.lang.t('nav.questions')], ['/agents', c.lang.t('nav.agents')]].map(([h, t]) => `<a href="${c.path(h)}"${h === here ? ' aria-current="page"' : ''}>${t}</a>`).join('')}${c.gh.repository ? `<a href="${esc(c.gh.repository)}" rel="noopener">GitHub ↗</a>` : ''}</nav>`;
export const header = (c, path, here, has) => `<header class="wrap"><div class="top">${logo(c)}${nav(c, here)}${switcher(c, path, has)}</div></header>`;
const CREATED = '/how-it-was-created';
// Stands next to the facts about an edition. The sample was not written that way, so beside the sample it says whose history this is.
const made = (c) => `${c.doc.sample ? c.lang.t('sample.made') : ''}<a href="${c.path(CREATED)}">${c.lang.t('common.made')}</a>`;
export const foot = (c, showEdition = true) => `<footer class="wrap foot">${c.doc.sample || !c.signed ? '' : `<span>${esc(c.attribution)}</span>`}${showEdition ? `<span>${esc(c.editionLine)}</span>` : ''}${[['/llms.txt', 'guide'], ['/project.json', 'metadata'], ['/rights', 'rights'], ['/participate', 'participate'], [CREATED, 'created'], ['/evolution', 'evolution'], ['/support', 'support']].map(([h, k]) => `<a href="${c.path(h)}">${c.lang.t(`foot.${k}`)}</a>`).join('')}</footer>`;
// Each kind of response has its own address, and works as a draft without one.
const places = (c) => ({ question: c.gh.open_questions, objection: c.gh.objections, evidence: c.gh.research_requests });
const rootData = (c) => ` data-edition="${esc(c.doc.edition)}" data-title="${esc(c.name)}"${c.release ? ` data-canonical="${c.origin}"` : ''}${Object.entries(places(c)).map(([k, v]) => (v ? ` data-gh-${k}="${esc(v)}"` : '')).join('')}`;
// A file gets a name of its own in each language. The address of the file says the same to a browser that follows it directly.
const bookFile = (c) => (c.lang.isDefault ? 'download' : `download="${c.lang.downloads.html}"`);
const download = (c, label) => (c.release ? `<a href="${c.path('/manifesto.md')}" ${c.lang.isDefault ? 'download' : `download="${c.lang.downloads.markdown}"`}>${label}</a>` : `<a href="${c.path('/manifesto.md')}" download="${c.sampleFile}">${label}</a>`);
const fileLink = (c) => download(c, c.lang.t('common.download', { what: c.lang.t(c.doc.sample ? 'sample.word' : 'common.the_text') }));
const htmlTag = (c, more, multi = false) => `<html lang="${c.lang.tag}"${c.lang.isDefault && !multi ? '' : ` dir="${c.lang.dir}"`}${more}${rootData(c)}>`;

export function shell(c, { title, description, path, body, scripts = [], styles = [], reader = false, themed = false, pair = true, indexed = true, markdown = '/manifesto.md' }) {
  const open = c.release && indexed, { t } = c.lang, card = c.url(c.card), several = c.others.length > 0;
  return `<!doctype html>
${htmlTag(c, `${reader ? ' data-reader' : ''}${themed ? ' data-themed' : ''}`, several)}
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${open ? `<link rel="canonical" href="${c.url(path)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(c.brand)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${c.url(path)}">
<meta property="og:image" content="${card}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:type" content="image/png">
<meta property="og:image:alt" content="${esc(t('shell.card_alt'))}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${card}">` : '<meta name="robots" content="noindex, nofollow">'}
<link rel="alternate" type="text/markdown" href="${c.path(markdown)}" title="${esc(t('shell.markdown_title'))}">
<link rel="alternate" type="application/json" href="${c.path('/project.json')}" title="${esc(t('shell.json_title'))}">
<link rel="alternate" type="text/plain" href="${c.path('/llms.txt')}" title="${esc(t('shell.llms_title'))}">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/figtree.woff2" as="font" type="font/woff2" crossorigin>
${c.fontsCss ? `${c.fontsPreload.map((f) => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join('\n')}\n` : ''}<link rel="stylesheet" href="/assets/style.css">
${several || c.lang.dir === 'rtl' ? '<link rel="stylesheet" href="/assets/languages.css">\n' : ''}${c.fontsCss ? `<link rel="stylesheet" href="${c.fontsCss}">\n` : ''}${styles.map((s) => `<link rel="stylesheet" href="/assets/${s}">\n`).join('')}<script src="/assets/boot.js"></script>
${[...scripts.map((s) => `${c.scripts}/${s}`), ...(several ? ['/assets/languages.js'] : [])].map((s) => `<script type="module" src="${s}"></script>`).join('\n')}
${open && c.analytics !== false && path !== '/404' ? '<script defer src="/_vercel/insights/script.js"></script>\n' : ''}</head>
<body>
<a class="skip" href="#ui-main">${t('shell.skip')}</a>
${body}
<p id="ui-status" class="sr" role="status"></p>
</body>
</html>
`;
}

const promptButton = (c, id, label, name = '') => `<button type="button" class="btn${id === 'read' && !name ? '' : ' quiet'}" data-js data-copy-from="ui-task-${id}"${name ? ` aria-label="${label}: ${esc(name)}"` : ''}>${label}</button>`;

export function home(c) {
  const { FORMS } = c.forms, { t, count } = c.lang, { doc, stats } = c, prompt = tasks(c), head = doc.sample ? c.working : doc, gh = places(c), open = Object.values(gh).some(Boolean);
  const question = (q) => `<li id="${q.id}"><h3><a href="#${q.id}">${esc(q.text)}</a></h3>${q.context ? `<p class="note">${esc(q.context)}</p>` : ''}<div class="links">${c.passage(q) ? `<a class="link" href="${c.path(`/manifesto#${c.passage(q)}`)}">${t('home.passage')}</a>` : ''}<button type="button" class="link" data-js data-copy-from="ui-q-${q.id}" aria-label="${t('home.copy_question')}: ${esc(q.text)}">${t('home.copy_question')}</button>${q.discussion_url ? `<a class="link" href="${esc(q.discussion_url)}" rel="noopener">${t('home.discuss')}</a>` : ''}</div><pre id="ui-q-${q.id}" hidden>${esc(questionText(c, q))}</pre></li>`;
  const ways = ['question', 'objection', 'evidence'].map((k) => [k, t(`home.way_${k}`), t(`home.way_${k}_text`), t(`home.way_${k}_button`)]);
  const [first, ...rest] = c.questions;
  const body = `${notice(c)}
${header(c, '/')}
<main id="ui-main" class="wrap">
<section class="hero"><div>
<h1${long(head.title, c.lang)}><span class="big">${esc(head.title)}</span>${head.subtitle ? `<span class="sub">${esc(head.subtitle)}</span>` : ''}</h1>
<p class="ask">${t('project_question')}</p>
<div class="row"><a class="btn" href="${c.path('/manifesto')}">${readName(c)} <span aria-hidden="true">→</span></a>${promptButton(c, 'read', t(doc.sample ? 'sample.copy_prompt' : 'home.copy_prompt'))}<a class="btn quiet" href="${c.path('/downloads/manifesto.html')}" ${bookFile(c)}>${t('home.download_book')}</a></div>
<p class="hint">${c.release ? t('home.hint') : t('home.hint_file', { download: fileLink(c) })}</p>
<p class="said" data-said="ui-task-read"></p>
<details class="prompt"><summary>${t('common.show_prompt')}</summary><pre id="ui-task-read">${esc(prompt[0].text)}</pre></details>
<p class="hint size">${doc.sample ? t('sample.size') : ''}${t('home.size', { words: count('word', stats.words) })}</p>
</div><div class="figure"><div class="field" aria-hidden="true"><img src="/assets/field.svg" alt="" width="800" height="504"></div><button type="button" class="motion" hidden>${t('home.motion')}</button></div></section>

<section class="part" id="question"><h2><span class="num">${t('home.question_num')}</span>${t('home.question_title')}</h2>
<div class="lead"><p>${t('home.question_lead')}</p>
<p>${t('home.question_text')}</p></div></section>

<section class="part" id="questions"><h2><span class="num">${t('home.questions_num')}</span>${t('home.questions_title')}</h2>
<div><ol class="qs">${question(first)}</ol>
<details class="more-qs"><summary>${t('home.questions_more', { n: rest.length })}</summary><ol class="qs">${rest.map(question).join('')}</ol></details>
<p class="note">${t('home.questions_note')}</p></div></section>

<section class="part" id="manifesto"><h2${long(doc.title, c.lang)}><span class="num">${t(doc.sample ? 'sample.manifesto_num' : 'home.manifesto_num')}</span>${esc(doc.title)}</h2>
<div><p>${t(doc.sample ? 'sample.manifesto_text' : 'home.manifesto_text')}</p>
<ul class="facts"><li>${esc(c.editionLine)}</li>${doc.released_at && doc.released_at !== doc.edition_date ? `<li>${t('home.released', { date: esc(doc.released_at) })}</li>` : ''}${stats.parts ? `<li>${count('part', stats.parts)}</li>` : ''}<li>${count('chapter', stats.chapters)}</li><li>${count('word', stats.words)}</li></ul>
<p class="note">${made(c)}</p>
<p class="row"><a class="btn" href="${c.path('/manifesto')}">${t('home.read_online')} <span aria-hidden="true">→</span></a><a class="btn quiet" href="${c.path('/downloads/manifesto.html')}" ${bookFile(c)}>${t('home.download_html')}</a><a class="btn quiet" href="${c.path('/manifesto.md')}" download="${c.release ? c.lang.downloads.markdown : c.sampleFile}">${t('home.download_markdown')}</a>${c.gh.source ? outside(c.gh.source, t('home.source')) : ''}</p>
<details class="toc-home"><summary>${t('common.contents')}</summary>${toc(c, c.path('/manifesto'))}</details>
<p id="ways">${t('home.ways')}</p></div></section>

<section class="part" id="invitation"><h2><span class="num">${t('home.response_num')}</span>${t('home.response_title')}</h2>
<div><p class="lead">${t('home.response_lead')}</p>
<p class="note" id="discussion">${t(open ? 'home.posts_public' : 'home.posts_closed')}</p>
<ol class="ways">${ways.map(([k, title, text, label]) => `<li id="${k === 'objection' ? 'challenge' : `respond-${k}`}"><h3>${title}</h3><p>${text}</p>${k === 'objection' ? `<p>${t('home.way_objection_quote')}</p>` : ''}<div class="row">${gh[k] ? outside(gh[k], label, '') : ''}<button type="button" class="btn quiet" data-js data-draft="${k}">${FORMS[k].title}</button></div><noscript><pre>${esc(blankForm(c, k))}</pre></noscript></li>`).join('')}</ol>
<p class="note">${t('home.participate')}</p></div></section>
</main>
${foot(c, false)}`;
  return shell(c, { title: `${head === doc ? c.name : head.title}${head.subtitle ? `: ${head.subtitle}` : ''} | ${c.brand}`, description: t('project_question'), path: '/', body, scripts: ['home.js', 'actions.js'] });
}

const readerBody = (c, offline) => { const { t } = c.lang; return `<div class="bar"><div class="wrap top">${offline ? '<span class="logo">manifesto-human<b>.ai</b></span>' : logo(c) + nav(c, '/manifesto') + switcher(c, '/manifesto')}
<div class="tools" role="group" aria-label="${t('reader.settings')}" data-js><button type="button" class="link" data-set="smaller" aria-label="${t('reader.smaller')}">A−</button><button type="button" class="link" data-set="bigger" aria-label="${t('reader.larger')}">A+</button><button type="button" class="link" data-set="theme">${t('reader.light')}</button><button type="button" class="link" data-set="reset" aria-label="${t('reader.reset_label')}">${t('reader.reset')}</button></div></div></div>
${notice(c)}
<div class="wrap reading"><div class="tocbar"><details class="toc"${c.doc.contents_id ? ` id="${c.doc.contents_id}"` : ''} open><summary><span>${t('common.contents')}</span> <span class="now"></span></summary><div class="drop">
<p class="place" data-js hidden><span></span> <button type="button" class="link" data-place="go"></button> <button type="button" class="link" data-place="forget">${t('reader.forget')}</button></p>
<div class="find" data-js><label for="ui-find">${t('reader.search')}</label><input id="ui-find" type="search" autocomplete="off"><ol class="hits" hidden></ol></div>
<nav aria-label="${t('common.contents')}">${toc(c)}</nav></div></details></div>
<main id="ui-main" class="book">${book(c, offline)}${offline ? fontLicences(c) : ''}</main></div>`; };

export const reader = (c) => shell(c, { title: `${c.name} | ${c.brand}`, description: c.doc.sample ? c.lang.t('sample.description') : c.lang.t('reader.description', { title: c.name, edition: c.doc.edition }), path: '/manifesto', reader: true, styles: c.evolution.cases.length ? ['evolution.css'] : [], body: readerBody(c) + foot(c), scripts: [...(c.evolution.alone ? [] : ['editions.js']), 'actions.js', 'reader.js'] });

export function offline(c, { css, scripts }) {
  return `<!doctype html>
${htmlTag(c, ' data-reader')}
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.name)}</title>
${c.release ? '' : '<meta name="robots" content="noindex, nofollow">\n'}<style>${css}</style>
<script>${scripts[0]}</script>
</head>
<body>
<a class="skip" href="#ui-main">${c.lang.t('shell.skip')}</a>
${readerBody(c, true)}
<p id="ui-status" class="sr" role="status"></p>
${scripts.slice(1).map((s) => `<script>(() => {\n${s}})();</script>`).join('\n')}
</body>
</html>
`;
}

export function agents(c) {
  const { FORMS } = c.forms, { t, count, n } = c.lang, prompts = tasks(c), { doc, stats, outline: o } = c, [md, html] = c.documents, show = t('common.show_prompt');
  const body = `${notice(c)}
${header(c, '/agents', '/agents')}
<main id="ui-main" class="wrap"><div class="page"><div class="headline"><h1>${t('agents.title')}</h1><p><a href="${c.path('/llms.txt')}">${t('foot.guide')}</a></p></div>
<section id="ask"><h2>${t('agents.ask')}</h2>
<p class="hint">${c.release ? t('agents.hint') : t('agents.hint_file', { download: fileLink(c) })}</p>
<ol class="tasks">${prompts.map((k) => `<li id="${k.id}"><h3>${k.title}</h3>${promptButton(c, k.id, t('agents.copy_prompt'), k.title)}<details class="prompt"><summary aria-label="${show}: ${k.title}">${show}</summary><p class="note">${k.why}</p><pre id="ui-task-${k.id}">${esc(k.text)}</pre></details></li>`).join('')}</ol></section></div>

<section class="part" id="text"><h2>${t('agents.if_agent')}</h2><div>
<p>${t('agents.about', { what: t(doc.sample ? 'sample.about_text' : 'agents.about_text', { title: esc(doc.title) }), words: count('word', stats.words), edition: esc(doc.edition) })}</p>
<ul class="plainlist">${[...t('agents.links'), `<a href="${c.path('/manifesto/reading/index.txt')}">${esc(t('llms.reading_title'))}</a>`, t('evolution.agent_link')].map((x) => `<li>${x}</li>`).join('')}</ul>
<p>${c.release ? '' : t('agents.access_preview')}${t('agents.access', { numbering: numbering(doc, c.lang).trim() })}</p>
<p class="note">${made(c)}</p>
<details class="tech"><summary>${t('agents.technical')}</summary><table>
<tr><th scope="row">${t('agents.edition')}</th><td>${esc(doc.edition)}, ${c.status.toLowerCase()}${doc.edition_line ? `<br>${esc(doc.edition_line)}` : ''}${c.temporary ? `<br>${t('agents.temporary')}` : ''}</td></tr><tr><th scope="row">${t('agents.body')}</th><td>${t('agents.range', { chapters: count('chapter', stats.chapters), paragraphs: count('paragraph', stats.paragraphs), first: o.body.first, last: o.body.last })}</td></tr><tr><th scope="row">${t('agents.last_id')}</th><td>${o.final}</td></tr><tr><th scope="row">${t('agents.last_line')}</th><td>${esc(endLine(doc.edition, c.lang))}</td></tr>
${[['/manifesto.md', md], ['/downloads/manifesto.html', html]].map(([p, f]) => `<tr><th scope="row">${c.path(p)}</th><td>${t('agents.bytes', { n: n(f.bytes) })}<br>${t('agents.sha')} <code>${f.sha256}</code></td></tr>`).join('\n')}</table>
<p class="note">${t('agents.checksum')}</p></details></div></section>

<section class="part" id="respond"><h2>${t('agents.respond')}</h2><div><p>${t('agents.respond_text')}</p>
${Object.keys(FORMS).map((k) => `<details class="prompt form"${k === 'question' ? ' open' : ''}><summary>${FORMS[k].name}</summary><pre id="ui-form-${k}">${esc(blankForm(c, k))}</pre><p class="row"><button type="button" class="btn quiet" data-js data-copy-from="ui-form-${k}" aria-label="${t('agents.copy_form')}: ${FORMS[k].name}">${t('agents.copy_form')}</button>${places(c)[k] ? outside(places(c)[k], t('agents.open_github')) : ''}</p></details>`).join('\n')}
<p class="note">${t(Object.values(places(c)).some(Boolean) ? 'agents.posts_public' : 'agents.posts_closed')}</p>
<p class="note">${extraNote(c)}</p>
<p class="note">${t('agents.rules')}</p></div></section>
</main>
${foot(c)}`;
  return shell(c, { title: `${t('agents.title')} | ${c.brand}`, description: t('agents.description'), path: '/agents', body, scripts: ['actions.js'] });
}

// --- Rules, rights, support and the making of the text
const PAGES = { 'RIGHTS.md': '/rights', 'CONTRIBUTING.md': '/contributing', 'GOVERNANCE.md': '/governance', 'docs/DECISION_TEMPLATE.md': '/decision-template', 'docs/DEPENDENCIES.md': '/dependencies', 'docs/CREATION.md': CREATED, 'CONTRIBUTORS.md': `${CREATED}#contributors` };
const around = (c, here) => `<nav class="around" aria-label="${c.lang.t('around.label')}">${['participate', 'contributing', 'governance', 'evolution', 'rights', 'support'].map((k) => `<a href="${c.path(`/${k}`)}"${`/${k}` === here ? ' aria-current="page"' : ''}>${c.lang.t(`around.${k}`)}</a>`).join('')}</nav>`;
export const quietPage = (c, { path, title, description, body, scripts = [], styles = [], has, indexed = true }) => shell(c, { title: `${title} | ${c.brand}`, description, path, scripts, styles, indexed, themed: true, body: `${notice(c)}
${header(c, path, undefined, has)}
<main id="ui-main" class="wrap"><div class="page doc">${around(c, path)}
${body}</div></main>
${foot(c)}` });
// The same files that stand in the repository, as pages.
export const DOCUMENTS = ['RIGHTS.md', 'CONTRIBUTING.md', 'GOVERNANCE.md', 'docs/DECISION_TEMPLATE.md', 'docs/DEPENDENCIES.md'].map((file) => ({ file, path: PAGES[file] }));
const linkFrom = (c, file) => (u) => {
  if (/^(https:|#)/.test(u)) return u;
  const [name, hash] = u.split('#'), full = new URL(name, `file:///${file}`).pathname.slice(1), l = c.licences.find((x) => x.file === full), to = l ? licencePath(l) : PAGES[full] && c.path(PAGES[full]);
  if (!to) throw new Error(`${file} links to ${u}, which is not on the site.`);
  return to + (hash ? `#${hash}` : '');
};
// A translation keeps the anchors of the original: ids holds the source whose headings give them.
export const documentPage = (c, { file, path }, source, ids) => { const [title, description] = c.lang.t(`pages.${path.slice(1)}`); return quietPage(c, { path, title, description, body: `${toHtml(source, linkFrom(c, file), file, { ids })}${path === '/governance' ? `\n<p class="note" data-ui>${c.lang.t('evolution.governance_link')}</p>` : ''}` }); };

// The account and the record of contributors are two files and one page.
export function creation(c, account, record, ids = {}) {
  const gh = c.gh.contributors, [title, description] = c.lang.t('pages.how-it-was-created');
  return quietPage(c, { path: CREATED, title, description, body: `${toHtml(account, linkFrom(c, 'docs/CREATION.md'), 'docs/CREATION.md', { ids: ids.account })}
<p><a href="#contributors">${c.lang.t('created.record')}</a>${gh ? ` · <a href="${esc(gh)}" rel="noopener"${c.lang.isDefault ? '' : ' hreflang="en"'}>${c.lang.t('created.record_github')}</a>` : ''}</p>
<section class="record">${toHtml(record, linkFrom(c, 'CONTRIBUTORS.md'), 'CONTRIBUTORS.md', { level: 1, prefix: 'record-', ids: ids.record })}</section>` });
}

const RULES = (source) => [...source.matchAll(/^\d+\. \*\*(.+?)\*\*/gm)].map((m) => m[1]);
export function participate(c, contributing) {
  const { gh } = c, { t } = c.lang, issues = gh.repository && `${gh.repository}/issues/new/choose`, pulls = gh.repository && `${gh.repository}/pulls`;
  const ways = [['1-ask-an-open-question', gh.open_questions], ['2-object', gh.objections], ['3-give-a-counterexample', gh.counterexamples], ['4-request-research', gh.research_requests], ['5-propose-another-approach', gh.alternative_approaches], ['6-report-a-mistake', issues], ['7-propose-a-change', pulls]];
  const open = ways.some((w) => w[1]);
  return quietPage(c, { path: '/participate', title: t('participate.title'), description: t('participate.description'), body: `<h1>${t('participate.title')}</h1>
<p class="lead">${t('participate.lead')}</p>
<p>${t(open ? 'participate.public' : 'participate.closed')} ${t('participate.nothing_moves')}</p>
<section id="ways"><h2>${t('participate.ways_title')}</h2><ol>${ways.map(([id, href]) => { const [title, text] = t(`participate.ways.${id}`); return `<li><strong><a href="${c.path(`/contributing#${id}`)}">${title}</a></strong><br>${text}${href ? ` <a href="${esc(href)}" rel="noopener">${t('participate.open_github')}</a>` : ''}</li>`; }).join('')}</ol></section>
<section id="rules"><h2>${t('participate.rules_title')}</h2><p>${t('participate.rules_text')}</p><ol>${RULES(contributing).map((r) => `<li>${esc(r)}</li>`).join('')}</ol></section>
<section id="decisions"><h2>${t('participate.decides_title')}</h2><p>${t('participate.decides_text')}</p></section>
<section id="money"><h2>${t('participate.money_title')}</h2><p>${t('participate.conflict')} ${t('participate.money_more')}</p></section>
<section id="your-rights"><h2>${t('participate.rights_title')}</h2><p>${t('participate.rights_text')}</p></section>` });
}

export function support(c) {
  const { t } = c.lang, [who, mine, conflicts, choose] = t('support.body');
  const one = ({ id, asset, network, note, address }) => `<details name="ui-asset" id="${id}"><summary><strong>${asset}</strong> · ${network}</summary><div class="asset">
<img class="qr" src="/assets/qr-${id}.svg" width="232" height="232" alt="${t('support.qr_alt', { asset, network })}">
<div><p><strong>${asset}</strong> ${t('support.on')} <strong>${network}</strong>${note ? `. ${note}.` : ''}</p><p class="address"><code id="ui-a-${id}">${address}</code></p>
<p><button type="button" class="btn quiet" data-js data-copy-from="ui-a-${id}" aria-label="${t('support.copy_address_label', { asset, network })}">${t('support.copy_address')}</button></p></div></div></details>`;
  return quietPage(c, { path: '/support', title: t('support.title'), description: t('support.description'), scripts: ['actions.js'], body: `<h1>${t('support.title')}</h1>
<p>${who}</p>
<p>${mine}</p>
<p>${conflicts}</p>
<p>${choose}</p>
<div class="assets">${c.assets.map(one).join('\n')}</div>` });
}

// One page for the whole site, so it leads back to every language.
export const notFound = (c) => { const { t } = c.lang; return shell(c, { title: `${t('not_found.title')} | ${c.brand}`, description: t('not_found.description'), path: '/404', pair: false, body: `${notice(c)}<header class="wrap"><div class="top">${logo(c)}${nav(c)}${switcher(c, '/')}</div></header><main id="ui-main" class="wrap page"><h1>${t('not_found.title')}</h1><p class="ask">${t('not_found.text')}</p><p class="row"><a class="btn" href="${c.path('/manifesto')}">${readName(c)}</a><a class="btn quiet" href="${c.path('/llms.txt')}">${t('foot.guide')}</a></p>${c.others.map((l) => `<section class="elsewhere" lang="${l.tag}" dir="${l.dir}"><p class="ask">${l.t('not_found.return')}</p><p class="row"><a class="btn quiet" href="${l.path('/')}" hreflang="${l.tag}">${l.t('not_found.home')}</a></p></section>`).join('')}</main>` }); };

export function llms(c) {
  const { doc, stats, outline: o, documents: [m] } = c, { t, count } = c.lang, end = endLine(doc.edition, c.lang), L = (k, v) => t(`llms.${k}`, v), list = (...x) => x.filter(Boolean).map((l) => `- ${l}`).join('\n');
  const paragraphs = { web: c.url('/manifesto'), markdown: c.url('/manifesto.md'), bytes: m.bytes, json: c.url('/project.json'), agents: c.url('/agents') };
  return `# ${c.brand}
${c.training ? `\n**${t('evolution.training')}**\n` : ''}
> ${L('asks')}

${L('text_now', { what: L(doc.sample ? 'text_sample' : c.release ? 'text' : 'text_unreleased', { title: c.name }) })}
${L('status', { status: c.status.toLowerCase() })}
${L('language', { language: doc.language })}
${doc.edition_line ? `${L('edition_line', { line: doc.edition_line })}\n` : ''}${L('edition', { edition: doc.edition })}${c.temporary ? L('temporary') : ''}
${L('released', { date: doc.released_at || L('not_released') })}
${L('length', { list: [count('word', stats.words), count('paragraph', stats.paragraphs), count('chapter', stats.chapters), ...(stats.parts ? [count('part', stats.parts)] : [])].join(t('common.list_comma')) })}
${L('full_text', { url: paragraphs.markdown })}
${L('access', { access: L(c.release ? 'access_public' : 'access_preview') })}

## ${L('choose_title')}

${list(...L('choose', paragraphs))}

## ${L('check_title')}

${list(L('check_body', { chapters: count('chapter', stats.chapters), first: o.body.first, last: o.body.last }),
    L('check_notes', { notes: o.notes ? L(o.notes.count > 1 ? 'check_notes_many' : 'check_notes_one', o.notes) : L('none') }),
    L('check_signature', { signature: o.signature ? L('check_signature_ends', o.signature) : L('none') }), L('check_last', { end }))}

${L('check_text', { index: c.url('/manifesto/reading/index.txt'), plain: c.url('/manifesto.txt'), batches: readingBatches(c) })}

## ${L('cite_title')}

${L('cite', { edition: doc.edition, first: o.body.first, numbering: numbering(doc, c.lang), url: c.url(`/manifesto#${o.body.first}`) })}

## ${t('evolution.agent_title')}

${t('evolution.agent_text', { json: c.url('/evolution.json'), web: c.url('/evolution') })}

${t('evolution.agent_limits')}

## ${L('limits_title')}

${L('limits')}

## ${L('rights_title')}

${list(L('rights_text', { line: c.rights.confirmed ? c.rights.line : c.rights.missing }), ...c.licences.map((l) => `${l.applies_to}: ${l.spdx}, ${l.url}`), L('rights_details', { url: c.url('/rights') }))}
${c.published.length > 1 ? `\n## ${L('other_title')}\n\n${list(...c.published.filter((l) => l.tag !== c.lang.tag).map((l) => L('other', { title: l.title, url: c.origin + l.path('/llms.txt'), name: l.name, edition: l.edition })))}\n` : ''}
## ${L('after_title')}

${list(L('after_questions', { url: c.url('/#questions'), ids: c.questions.map((q) => q.id).join(', ') }), L('after_forms', { url: c.url('/agents#respond') }), L('after_created', { url: c.url(CREATED) }) + (doc.sample ? L('after_created_sample') : ''),
    L('after_participate', { url: c.url('/participate') }), (c.gh.discussions ? L('after_discussions', { url: c.gh.discussions }) : L('after_discussions_closed')) + L('after_post'), L('after_support', { url: c.url('/support') }))}
`;
}
