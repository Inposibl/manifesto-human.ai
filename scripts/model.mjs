// Turns the approved HTML into one checked representation. Nothing from the source is executed.
import { parse } from 'parse5';
import { createHash } from 'node:crypto';

export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export class ImportError extends Error {
  constructor(problems) { super(problems.join('\n')); this.problems = problems; }
}

const INLINE = { em: 'em', i: 'em', strong: 'strong', b: 'strong', sup: 'sup', sub: 'sub', code: 'code', cite: 'cite', q: 'q' };
const attr = (n, name) => n.attrs?.find((a) => a.name === name)?.value;
const hasClass = (n, c) => (attr(n, 'class') || '').split(/\s+/).includes(c);
const els = (n) => (n.childNodes || []).filter((c) => c.tagName);
const walk = (n, f) => { f(n); for (const c of n.childNodes || []) walk(c, f); };
export const rawText = (n) => n.nodeName === '#text' ? n.value : (n.childNodes || []).map(rawText).join('');
const snip = (s) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > 60 ? s.slice(0, 57) + '...' : s; };
// Only HTML's own technical whitespace is folded. No-break spaces and punctuation stay.
export const fold = (s) => s.replace(/[ \t\n\r\f]+/g, ' ');

export function parseManuscript(html) {
  const problems = [], warnings = [];
  const doc = parse(html, {
    sourceCodeLocationInfo: true,
    onParseError: (e) => warnings.push(`line ${e.startLine}: HTML parser: ${e.code}`),
  });
  const at = (n) => `line ${n.sourceCodeLocation?.startLine ?? '?'}: <${n.tagName || n.nodeName}>`;
  const bad = (n, msg) => problems.push(`${at(n)} ${msg}`);

  const articles = [], heads = {};
  let body;
  walk(doc, (n) => {
    if (n.tagName === 'article' && attr(n, 'data-manifesto') !== undefined) articles.push(n);
    if (n.tagName === 'meta' && attr(n, 'name')) heads[attr(n, 'name')] = attr(n, 'content');
    if (n.tagName === 'html') heads.lang = attr(n, 'lang');
    if (n.tagName === 'body') body = n;
  });
  if (articles.length !== 1) throw new ImportError([`Expected exactly one <article data-manifesto>, found ${articles.length}. See manifesto/README.md.`]);
  const article = articles[0];
  const contains = (n, x) => n === x || (n.childNodes || []).some((c) => contains(c, x));
  const outside = (n) => {
    for (const c of n.childNodes || []) {
      if (c === article) continue;
      if (contains(c, article)) outside(c);
      else if (c.tagName || rawText(c).trim()) warnings.push(`${at(c)} is outside the manuscript and was not imported: "${snip(rawText(c))}"`);
    }
  };
  outside(body);

  const ids = new Map(), links = [];
  const takeId = (n, label) => {
    const id = attr(n, 'id');
    if (!id) return bad(n, `${label} has no id: "${snip(rawText(n))}"`), null;
    if (!/^[A-Za-z][\w-]*$/.test(id) || id.startsWith('ui-')) bad(n, `id "${id}" is not allowed`);
    if (ids.has(id)) bad(n, `duplicate id "${id}", first used on ${ids.get(id)}`);
    else ids.set(id, at(n));
    return id;
  };
  const attrs = (n, ok = []) => {
    for (const a of n.attrs || []) if (!['class', 'id', ...ok].includes(a.name)) bad(n, `attribute "${a.name}" is not supported`);
  };

  const inline = (n) => {
    const out = [];
    for (const c of n.childNodes || []) {
      if (c.nodeName === '#text') { out.push(fold(c.value)); continue; }
      if (c.nodeName === '#comment') continue;
      if (c.tagName === 'br') { attrs(c); out.push({ t: 'br' }); continue; }
      if (c.tagName === 'a') {
        attrs(c, ['href']);
        const href = attr(c, 'href') || '';
        if (href.startsWith('#')) links.push([c, href.slice(1)]);
        else if (!/^(https:\/\/|mailto:)/.test(href)) bad(c, `link "${href}" must be an internal #id, https or mailto`);
        if (attr(c, 'id')) bad(c, 'id on an inline link is not supported');
        if (hasClass(c, 'noteref')) out.push({ t: 'note', ref: href.slice(1) });
        else out.push({ t: 'a', href, c: inline(c) });
        continue;
      }
      if (INLINE[c.tagName]) {
        attrs(c);
        if (attr(c, 'id')) bad(c, 'id on inline text is not supported');
        out.push({ t: INLINE[c.tagName], c: inline(c) });
        continue;
      }
      bad(c, `unknown element inside text: "${snip(rawText(c))}"`);
    }
    return out;
  };
  const trim = (list) => {
    const l = [...list];
    if (typeof l[0] === 'string') l[0] = l[0].replace(/^ /, '');
    const e = l.length - 1;
    if (typeof l[e] === 'string') l[e] = l[e].replace(/ $/, '');
    return l.filter((x) => x !== '');
  };
  const textBlock = (n, type, label) => {
    attrs(n);
    const only = els(n);
    const src = n.tagName === 'li' && only.length === 1 && only[0].tagName === 'p' && !(n.childNodes.some((c) => c.nodeName === '#text' && c.value.trim())) ? only[0] : n;
    if (src !== n) { attrs(src); if (attr(src, 'id')) bad(src, 'put the id on the <li>, not on its <p>'); }
    const b = { type, id: takeId(n, label), inline: trim(inline(src)) };
    if (!plain(b.inline).trim()) bad(n, `${label} "${b.id}" is empty`);
    return b;
  };
  const noLooseText = (n) => {
    for (const c of n.childNodes || []) if (c.nodeName === '#text' && c.value.trim()) bad(n, `text outside a paragraph: "${snip(c.value)}"`);
  };
  const heading = (n, label) => {
    attrs(n);
    const h = trim(inline(n));
    if (!plain(h).trim()) bad(n, `${label} is empty`);
    return h;
  };
  const list = (n) => {
    attrs(n); noLooseText(n);
    if (!els(n).length) bad(n, 'list is empty');
    return els(n).map((li) => li.tagName === 'li' ? textBlock(li, 'li', 'list item') : (bad(li, 'only <li> is allowed in a list'), null)).filter(Boolean);
  };

  const m = { title: '', subtitle: null, chapters: [], notes: [], signature: [] };
  attrs(article, ['data-manifesto']); noLooseText(article);
  let stage = 0;
  for (const n of els(article)) {
    const order = (s) => { if (s < stage) bad(n, 'is out of order'); stage = s; };
    if (n.tagName === 'h1') { order(0); if (m.title) bad(n, 'second title'); m.title = plain(heading(n, 'title')); }
    else if (n.tagName === 'p' && hasClass(n, 'subtitle')) { order(1); if (m.subtitle) bad(n, 'second subtitle'); m.subtitle = plain(heading(n, 'subtitle')); }
    else if (n.tagName === 'section' && hasClass(n, 'chapter')) {
      order(2); attrs(n); noLooseText(n);
      const ch = { id: takeId(n, 'chapter'), title: null, blocks: [] };
      for (const b of els(n)) {
        if (b.tagName === 'h2') { if (ch.title || ch.blocks.length) bad(b, 'chapter heading must come first and only once'); ch.title = heading(b, 'chapter heading'); }
        else if (b.tagName === 'p') ch.blocks.push(textBlock(b, 'p', 'paragraph'));
        else if (b.tagName === 'h3') ch.blocks.push(textBlock(b, 'h3', 'subheading'));
        else if (b.tagName === 'hr') ch.blocks.push({ type: 'hr' });
        else if (b.tagName === 'ul' || b.tagName === 'ol') ch.blocks.push({ type: b.tagName, items: list(b) });
        else if (b.tagName === 'blockquote') {
          attrs(b); noLooseText(b);
          if (!els(b).length) bad(b, 'quotation is empty');
          ch.blocks.push({ type: 'quote', items: els(b).map((p) => p.tagName === 'p' ? textBlock(p, 'p', 'quoted paragraph') : (bad(p, 'only <p> is allowed in a quotation'), null)).filter(Boolean) });
        } else bad(b, `unknown block: "${snip(rawText(b))}"`);
      }
      if (!ch.title) bad(n, `chapter "${ch.id}" has no <h2>`);
      if (!flat(ch.blocks).some((b) => b.type !== 'h3')) bad(n, `chapter "${ch.id}" is empty`);
      m.chapters.push(ch);
    } else if (n.tagName === 'section' && hasClass(n, 'notes')) {
      order(3); attrs(n); noLooseText(n);
      for (const b of els(n)) {
        if (b.tagName === 'h2') heading(b, 'notes heading');
        else if (b.tagName === 'ol') m.notes.push(...list(b).map((x) => ({ ...x, type: 'note' })));
        else bad(b, 'unknown block in notes');
      }
    } else if (n.tagName === 'footer' && hasClass(n, 'signature')) {
      order(4); attrs(n); noLooseText(n);
      for (const p of els(n)) p.tagName === 'p' ? m.signature.push(textBlock(p, 'p', 'signature line')) : bad(p, 'only <p> is allowed in the signature');
    } else bad(n, `unknown block: "${snip(rawText(n))}"`);
  }
  if (!m.title) problems.push('The manuscript has no <h1> title.');
  if (!m.chapters.length) problems.push('The manuscript has no chapters.');
  const noteIds = new Set(m.notes.map((n) => n.id)), used = new Set();
  for (const [n, id] of links) {
    if (!ids.has(id)) bad(n, `link to missing id "${id}"`);
    if (hasClass(n, 'noteref')) { used.add(id); if (!noteIds.has(id)) bad(n, `note reference "${id}" is not in the notes`); }
  }
  for (const id of noteIds) if (!used.has(id)) warnings.push(`note "${id}" is never referenced`);
  if (problems.length) throw new ImportError(problems);
  return { model: { language: heads.lang || null, sample: heads['manifesto-sample'] === 'true', ...m }, warnings };
}

const flat = (blocks) => blocks.flatMap((b) => b.items || (b.type === 'hr' ? [] : [b]));
// Every citable block, in reading order.
export const units = (m) => [...m.chapters.flatMap((c) => flat(c.blocks)), ...m.notes, ...m.signature];
// Questions after the book are authorial text, but never part of the 245 numbered paragraphs.
export const historyUnits = (m) => [...units(m), ...(m.after?.units || [])];

// Plain text used for counting and for comparing the published versions.
export function plain(list) {
  return list.map((x) => typeof x === 'string' ? x : x.t === 'br' ? ' ' : x.t === 'note' ? `{${x.ref}}` : x.t === 'q' ? `“${plain(x.c)}”` : plain(x.c)).join('');
}
export const same = (s) => fold(s).trim();

// Most scripts put spaces between words. For the others the record of the language says "segments".
const wordsIn = (s, lang) => (lang?.word_count === 'segments' ? [...new Intl.Segmenter(lang.numbers, { granularity: 'word' }).segment(s)].filter((x) => x.isWordLike).length : s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length);
export function stats(m, lang) {
  const all = [m.title, m.subtitle || '', ...(m.parts || []).map((p) => p.title), ...m.chapters.map((c) => plain(c.title)), ...units(m).map((u) => plain(u.inline))];
  return {
    words: wordsIn(all.join(' ').replace(/\{[\w-]+\}/g, ' '), lang),
    paragraphs: m.chapters.flatMap((c) => flat(c.blocks)).filter((u) => u.type !== 'h3').length,
    chapters: m.chapters.length,
    ...(m.parts ? { parts: m.parts.length } : {}),
  };
}

// A book can have parts and numbered chapters. Its numbers and the ids of its paragraphs are separate things.
// The label of a part and its title are joined as the language writes them: ". " in English, an ideographic space (U+3000) in Chinese.
// The language says so in language.json under "import.part_separator"; without it, the English form holds.
export const partSeparator = (lang) => lang?.import?.part_separator ?? '. ';
export const partName = (p, lang) => `${p.label}${partSeparator(lang)}${p.title}`;
export const partStarting = (m, id) => (m.parts || []).find((p) => p.chapters[0] === id);

// Where the text begins and ends, so that a reader can tell whether all of it arrived.
export function outline(m) {
  const body = m.chapters.map((c) => ({ id: c.id, ...(c.label ? { number: c.label.replace(/\.$/, '') } : {}), title: plain(c.title).replace(/\{[\w-]+\}/g, ''), list: flat(c.blocks) }));
  const ends = (l) => (l.length ? { count: l.length, first: l[0].id, last: l.at(-1).id } : null);
  const paras = (l) => ends(l.filter((u) => u.type !== 'h3'));
  return { chapters: body.map(({ list, ...c }) => ({ ...c, ...paras(list) })), body: paras(body.flatMap((c) => c.list)), notes: ends(m.notes), signature: ends(m.signature), final: units(m).at(-1).id };
}
// Said wherever an id is explained. The example is the first chapter whose number and ids differ.
export function numbering(m, lang) {
  const roman = ['', ...'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV XXV XXVI XXVII XXVIII XXIX XXX'.split(' ')];
  for (const c of m.chapters) { const id = flat(c.blocks)[0]?.id, n = /^p(\d+)-/.exec(id)?.[1]; if (c.label && n && roman[n] && `${roman[n]}.` !== c.label) return lang.t('book.numbering', { id, chapter: c.label.replace(/\.$/, '') }); }
  return '';
}
export const endLine = (edition, lang) => lang.t('book.end_line', { edition });
// One fingerprint of everything the author wrote, with its order, ids and emphasis. An approval names it, so new content needs a new check.
export const contentHash = (m) => sha256(JSON.stringify([m.language, m.title, m.subtitle, m.edition_line ?? null, m.parts ?? null, m.chapters, m.notes, m.signature, m.after ?? null]));

// --- Markdown
const mdEsc = (s) => s.replace(/[\\*_`[\]~|]|<(?=[a-zA-Z/!?])|&(?=#?\w+;)/g, '\\$&');
// link(id) gives the web address of a paragraph, or null while there is no public one.
const inlineMd = (list, link) => list.map((x) => {
  if (typeof x === 'string') return mdEsc(x);
  if (x.t === 'br') return '\\\n';
  if (x.t === 'note') return `[^${x.ref}]`;
  if (x.t === 'a' && x.href.startsWith('#')) {
    const id = x.href.slice(1), to = link(id);
    return `${to ? `[${inlineMd(x.c, link)}](${to})` : inlineMd(x.c, link)} (→ ${id})`;
  }
  if (x.t === 'a') return `[${inlineMd(x.c, link)}](${x.href})`;
  if (x.t === 'em' || x.t === 'cite') return `*${inlineMd(x.c, link)}*`;
  if (x.t === 'strong') return `**${inlineMd(x.c, link)}**`;
  if (x.t === 'q') return `“${inlineMd(x.c, link)}”`;
  return `<${x.t}>${inlineMd(x.c, link)}</${x.t}>`;
}).join('');

export function toMarkdown(m, { edition, released_at, status, rights, lang, note, link = () => null, fragments = null }) {
  const { t, count } = lang, o = outline(m), md = (list) => inlineMd(list, link);
  const out = [];
  if (m.sample) out.push(t('book.sample'));
  if (note) out.push(`> **${mdEsc(note)}**`);
  out.push(`# ${mdEsc(m.title)}`);
  if (m.subtitle) out.push(`*${mdEsc(m.subtitle)}*`);
  if (m.edition_line) out.push(mdEsc(m.edition_line));
  out.push(`${t('book.facts', { edition: mdEsc(edition), status })}${released_at ? t('book.facts_released', { date: released_at }) : ''}${t('book.facts_language', { language: m.language })}`);
  if (rights) out.push(t('book.rights', { rights }));
  const fragmentHeader = out.slice();
  out.push(t('book.ids', { notes: o.notes ? t('book.ids_notes', { id: o.notes.first }) : '', first: o.body.first, numbering: numbering(m, lang) }).replaceAll('[^', '\\[^'));
  out.push(t('book.complete', { chapters: count('chapter', m.chapters.length), first: o.body.first, last: o.body.last, notes: o.notes ? t(o.notes.count > 1 ? 'book.complete_notes' : 'book.complete_note', o.notes) : '', signature: o.signature ? t('book.complete_signature', o.signature) : '', end: endLine(edition, lang) }));
  const deep = m.parts ? '#' : '';
  for (const c of m.chapters) {
    const sliceStart = out.length;
    const part = partStarting(m, c.id); if (part) out.push(`## [${part.id}] ${mdEsc(partName(part, lang))}`);
    out.push(`##${deep} [${c.id}] ${c.label ? `${c.label} ` : ''}${md(c.title)}`);
    for (const b of c.blocks) {
      if (b.type === 'hr') out.push('---');
      else if (b.type === 'h3') out.push(`###${deep} [${b.id}] ${md(b.inline)}`);
      else if (b.type === 'quote') out.push(b.items.map((i) => `> [${i.id}] ${md(i.inline).replace(/\n/g, '\n> ')}`).join('\n>\n'));
      else if (b.items) out.push(b.items.map((i, k) => `${b.type === 'ol' ? k + 1 + '.' : '-'} [${i.id}] ${md(i.inline).replace(/\n/g, '\n   ')}`).join('\n'));
      else out.push(`[${b.id}] ${md(b.inline)}`);
    }
    if (fragments) fragments.push({ id: c.id, header: fragmentHeader, paragraphs: flat(c.blocks).filter(u => u.type !== 'h3').length, chunks: out.slice(sliceStart) });
  }
  const closingStart = out.length;
  if (m.notes.length) { out.push(`## ${t('common.notes')}`); for (const n of m.notes) out.push(`[^${n.id}]: ${md(n.inline).replace(/\n/g, '\n    ')}`); }
  if (m.signature.length) { out.push('---'); for (const s of m.signature) out.push(`[${s.id}] ${md(s.inline)}`); }
  // Kept apart from the book: it stands below the signature, under its own rule and heading.
  if (m.after) { out.push('---', `## [${m.after.id}] ${mdEsc(m.after.title)}`); for (const u of m.after.units) out.push(`[${u.id}] ${md(u.inline)}`); }
  out.push('---', endLine(edition, lang));
  if (fragments) fragments.push({ id: 'closing', header: fragmentHeader, paragraphs: 0, chunks: out.slice(closingStart) });
  return out.join('\n\n') + '\n';
}

// Reads the published Markdown back, independently of the model, for the equality check.
export function readMarkdown(text) {
  const found = [];
  const lines = text.split('\n');
  const start = /^(?:> |- |\d+\. |#{2,4} )?(?:\[([A-Za-z][\w-]*)\] |\[\^([\w-]+)\]: )/;
  for (let i = 0; i < lines.length; i++) {
    const hit = start.exec(lines[i]);
    if (!hit) continue;
    let s = lines[i].slice(hit[0].length);
    while (/(^|[^\\])(\\\\)*\\$/.test(s) && i + 1 < lines.length) s += '\n' + lines[++i].replace(/^(> | {3,4})/, '');
    let t = '';
    for (let k = 0; k < s.length; k++) {
      const r = s.slice(k);
      let g;
      if (s[k] === '\\') { k++; t += s[k] === '\n' ? ' ' : s[k]; }
      else if (s[k] === '*') continue;
      else if ((g = /^\[\^([\w-]+)\]/.exec(r))) { t += `{${g[1]}}`; k += g[0].length - 1; }
      else if ((g = /^ \(→ [\w-]+\)/.exec(r))) k += g[0].length - 1;
      else if (s[k] === '[') continue;
      else if ((g = /^\]\([^)]*\)/.exec(r)) || (g = /^<\/?\w+>/.exec(r))) k += g[0].length - 1;
      else t += s[k];
    }
    found.push([hit[1] || hit[2], same(t)]);
  }
  return found;
}

// Reads a published HTML page back. Interface elements carry data-ui and are skipped.
export function readHtml(html) {
  const found = [];
  const text = (n) => {
    if (n.nodeName === '#text') return n.value;
    if (attr(n, 'data-ui') !== undefined) return '';
    if (attr(n, 'data-note')) return `{${attr(n, 'data-note')}}`;
    if (n.tagName === 'br') return ' ';
    const inner = (n.childNodes || []).map(text).join('');
    return n.tagName === 'q' ? `“${inner}”` : inner;
  };
  walk(parse(html), (n) => { if (attr(n, 'data-unit')) found.push([attr(n, 'data-unit'), same(text(n))]); });
  return found;
}

export const expected = (m, lang) => [
  ...m.chapters.flatMap((c) => [...[partStarting(m, c.id)].filter(Boolean).map((p) => [p.id, same(partName(p, lang))]), [c.id, same(`${c.label || ''} ${plain(c.title)}`)], ...flat(c.blocks).map((u) => [u.id, same(plain(u.inline))])]),
  ...[...m.notes, ...m.signature].map((u) => [u.id, same(plain(u.inline))]),
  ...(m.after ? [[m.after.id, m.after.title], ...m.after.units.map((u) => [u.id, same(plain(u.inline))])] : []),
];
export function assertSame(name, want, got) {
  for (let i = 0; i < Math.max(want.length, got.length); i++) {
    const [a, b] = [want[i], got[i]];
    if (!a || !b || a[0] !== b[0] || a[1] !== b[1]) throw new Error(`${name} differs from the source at ${a?.[0] ?? b?.[0]}:\n  source: ${a?.[1]}\n  output: ${b?.[1]}`);
  }
}
