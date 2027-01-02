// Turns the layout of the beta edition (parts, chapters, a signature and a block after reading) into the layout
// that the import reads. Every element has to be known: anything else stops the import. Nothing is executed,
// and the styles and the script of the source file are left behind.
import { parse, serializeOuter, serialize } from 'parse5';
import { ImportError, fold, rawText, plain, units } from './model.mjs';

const attr = (n, k) => n.attrs?.find((a) => a.name === k)?.value;
const els = (n) => (n.childNodes || []).filter((c) => c.tagName);
const squeeze = (s) => s.replace(/[ \t\n\r\f]+/g, '');
const words = (n) => fold(rawText(n)).trim();
const SIGN = 'sig-1';

export const isBeta = (html) => /<section\s+class="ch"/.test(html) && !/<article[^>]*\sdata-manifesto/.test(html);

// words: how this language calls the contents and writes a date ("import" in its language.json).
// part_separator: how the contents join the label of a part and its title, ". " in English or an ideographic space in Chinese.
// strict stops at every error of the HTML itself. added: questions after reading that the source file does not have.
export function adaptBeta(html, words_, { strict = false, added = null } = {}) {
  const { contents, back, months: MONTHS, date: pattern, part_separator: SEPARATOR = '. ' } = words_, problems = [], doc = parse(html, { sourceCodeLocationInfo: true, onParseError: (e) => { if (strict) problems.push(`line ${e.startLine}: the HTML is broken: ${e.code}`); } });
  const bad = (n, why) => { problems.push(`line ${n.sourceCodeLocation?.startLine ?? '?'}: <${n.tagName}> ${why}`); };
  const known = (n, tag, want = {}) => {
    if (n.tagName !== tag) return false;
    for (const a of n.attrs) if (!(a.name in want) || (want[a.name] !== null && want[a.name] !== a.value)) bad(n, `has an unexpected attribute ${a.name}="${a.value}"`);
    for (const k of Object.keys(want)) if (attr(n, k) === undefined) bad(n, `has no ${k}`);
    return true;
  };
  // The children of a container have to be elements, in this order. Text between them would be lost.
  const inside = (n) => {
    for (const c of n.childNodes) if (c.nodeName === '#text' && c.value.trim()) bad(n, `has text outside a paragraph: "${c.value.trim().slice(0, 40)}"`);
    return els(n);
  };
  const exactly = (n, tags) => { const list = inside(n), got = list.map((c) => c.tagName).join(' '); if (got !== tags) bad(n, `contains "${got}", expected "${tags}"`); return list; };
  // <h3><span>I.</span> Title</h3>
  const heading = (n) => {
    const [first, ...rest] = n.childNodes;
    if (first?.tagName !== 'span' || first.attrs.length || els(first).length || !rest.length) { bad(n, 'has no number in a <span>'); return { label: '', title: '', plain: words(n) }; }
    const title = rest.map((c) => (c.tagName ? serializeOuter(c) : serialize({ nodeName: '#document-fragment', childNodes: [c] }))).join('').trim();
    return { label: words(first), title, plain: fold(rest.map(rawText).join('')).trim() };
  };
  const give = () => { if (problems.length) throw new ImportError(problems); };

  const page = els(doc.childNodes.find((c) => c.tagName === 'html')), [head, body] = page;
  for (const n of els(head)) if (!['meta', 'title', 'style'].includes(n.tagName)) bad(n, 'is not expected in the head');
  const outer = inside(body); known(body, 'body');
  for (const n of outer.slice(1)) if (n.tagName !== 'script' || attr(n, 'src') !== undefined) bad(n, 'is not expected after the text');
  if (!outer[0] || !known(outer[0], 'div', { class: 'page' })) { bad(body, 'does not start with <div class="page">'); give(); }
  const [header, nav, main] = exactly(outer[0], 'header nav main'); give();
  known(header, 'header'); known(nav, 'nav', { id: 'toc', 'aria-label': contents }); known(main, 'main');
  const [line, h1] = exactly(header, 'p h1'); give();
  known(line, 'p', { class: 'edition' }); known(h1, 'h1');
  const title = els(head).find((n) => n.tagName === 'title');
  // A no-break space in the heading is fine: the title of a page is plain text.
  const loose = (n) => words(n).replace(/\u00a0/g, ' ');
  if (!title || loose(title) !== loose(h1)) bad(h1, 'differs from the <title> of the page');

  const up = (n) => { known(n, 'div', { class: 'up' }); const [a] = els(n); if (words(n) !== back || els(n).length !== 1 || !known(a, 'a', { href: '#toc' })) bad(n, 'is not the usual link back to the contents'); };
  const parts = [], labels = new Map(), chapters = [];
  let sign = null, after = null, left = 0;
  const sections = inside(main);
  for (const [i, n] of sections.entries()) {
    if (attr(n, 'class') === 'up' && i === sections.length - 1) { up(n); left++; continue; }
    if (n.tagName === 'aside') {
      if (after || i < sections.findLastIndex((x) => x.tagName === 'section')) bad(n, 'is out of order');
      known(n, 'aside', { id: 'after-reading', 'aria-labelledby': 'after-reading-title' });
      const [h, ...ps] = inside(n);
      if (!h || !known(h, 'h2', { id: 'after-reading-title' })) { bad(n, 'has no heading'); continue; }
      for (const p of ps) if (!known(p, 'p', { id: null }) || els(p).length) bad(p, 'is not a plain paragraph');
      after = { id: attr(n, 'id'), title_id: attr(h, 'id'), title: words(h), ps }; continue;
    }
    if (after || !known(n, 'section', { class: 'part', id: null })) { bad(n, 'is not a part of the book'); continue; }
    const [h2, ...list] = inside(n);
    if (!h2 || !known(h2, 'h2')) { bad(n, 'has no heading'); continue; }
    const part = { id: attr(n, 'id'), ...heading(h2), chapters: [] }; parts.push(part);
    for (const ch of list) {
      if (!known(ch, 'section', { class: 'ch', id: null })) { bad(ch, 'is not a chapter'); continue; }
      if (sign) bad(ch, 'stands after the signature');
      const [h3, ...blocks] = inside(ch), id = attr(ch, 'id');
      if (!h3 || !known(h3, 'h3')) { bad(ch, 'has no heading'); continue; }
      const h = heading(h3); labels.set(id, h.label); part.chapters.push(id);
      const keep = [];
      for (const b of blocks) {
        if (b.tagName === 'div' && attr(b, 'class') === 'up') { up(b); left++; if (b !== blocks.at(-1)) bad(b, 'is not at the end of the chapter'); }
        else if (b.tagName === 'div' && attr(b, 'class') === 'sign') { known(b, 'div', { class: 'sign' }); if (els(b).length) bad(b, 'is not plain text'); sign = b; }
        else if (sign) bad(b, 'stands after the signature');
        else keep.push(b);
      }
      chapters.push(`<section class="chapter" id="${id}"><h2>${h.title}</h2>${keep.map(serializeOuter).join('\n')}</section>`);
    }
  }
  if (!sign) bad(main, 'has no signature');
  if (!parts.length) bad(main, 'has no parts');

  // The contents have to say the same as the headings, in the same order.
  const [toc] = exactly(nav, 'div'); give(); known(toc, 'div', { class: 'toc' });
  const [, list] = exactly(toc, 'h2 ol'); give(); known(list, 'ol', { class: 'parts' });
  const inToc = [], entry = (li) => { const [a] = els(li); if (a && known(a, 'a', { href: null })) inToc.push([attr(a, 'href').slice(1), words(a)]); else bad(li, 'has no link'); };
  for (const li of inside(list)) { entry(li); const [, ol] = exactly(li, 'a ol'); if (ol && known(ol, 'ol', { class: 'chs' })) for (const x of inside(ol)) { entry(x); exactly(x, 'a'); } }
  const titles = new Map(chapters.map((c, i) => [[...labels.keys()][i], i]));
  const inText = parts.flatMap((p) => [[p.id, `${p.label}${SEPARATOR}${p.plain}`], ...p.chapters.map((id) => [id, null])]);
  if (inToc.map((x) => x[0]).join() !== inText.map((x) => x[0]).join()) bad(nav, 'lists other parts or chapters than the text has');
  give();

  const fields = { day: '(?<day>\\d{1,2})', month: `(?<month>${MONTHS.join('|')})`, year: '(?<year>\\d{4})' };
  // A date pattern names exactly these three places. A typo such as {Year} would otherwise cost the date in silence.
  const named = [...pattern.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  for (const k of named) if (!fields[k]) bad(line, `the date pattern of the language names an unknown place {${k}}`);
  if (named.length !== 3 || new Set(named).size !== 3) bad(line, 'the date pattern of the language has to name {day}, {month} and {year} once each');
  give();
  const when = new RegExp(pattern.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/ /g, '\\s').replace(/\{(\w+)\}/g, (_, k) => fields[k])).exec(words(line))?.groups;
  const article = `<!doctype html><html lang="${attr(doc.childNodes.find((c) => c.tagName === 'html'), 'lang')}"><body><article data-manifesto><h1>${serialize(h1)}</h1>${chapters.join('\n')}<footer class="signature"><p id="${SIGN}">${serialize(sign).trim()}</p>${(after?.ps || []).map(serializeOuter).join('')}</footer></article></body></html>`;

  // finish() takes the imported model and puts back what the plain layout has no place for.
  const finish = (model) => {
    const m = { ...model, edition_line: words(line), edition_date: when ? `${when.year}-${String(MONTHS.indexOf(when.month) + 1).padStart(2, '0')}-${when.day.padStart(2, '0')}` : null, contents_id: 'toc',
      parts: parts.map((p) => ({ id: p.id, label: p.label, title: p.plain, chapters: p.chapters })),
      chapters: model.chapters.map((c) => ({ id: c.id, label: labels.get(c.id), title: c.title, blocks: c.blocks })),
      signature: model.signature.slice(0, 1),
      after: after ? { id: after.id, title_id: after.title_id, title: after.title, units: model.signature.slice(1) } : null };
    const late = [];
    for (const p of m.parts) for (const [id, text] of [[p.id, `${p.label}${SEPARATOR}${p.title}`], ...p.chapters.map((i) => { const c = m.chapters[titles.get(i)]; return [i, `${c.label} ${plain(c.title)}`]; })]) {
      const t = inToc.find((x) => x[0] === id)[1]; if (fold(text).trim() !== t) late.push(`The contents call ${id} "${t}", the text calls it "${text}".`);
    }
    // Last check: letter for letter, nothing of the source is missing and nothing was added.
    const seen = (n) => (n.nodeName === '#text' ? n.value : attr(n, 'class') === 'up' ? '' : (n.childNodes || []).map(seen).join(''));
    const from = squeeze(seen(header) + seen(main)), to = squeeze([m.edition_line, m.title, ...m.parts.flatMap((p) => [p.label, p.title, ...p.chapters.flatMap((i) => { const c = m.chapters[titles.get(i)]; return [c.label, plain(c.title), ...units({ chapters: [c], notes: [], signature: [] }).map((u) => plain(u.inline))]; })]), ...m.signature.map((s) => plain(s.inline)), ...(m.after ? [m.after.title, ...m.after.units.map((u) => plain(u.inline))] : [])].join(''));
    if (from !== to) { let i = 0; while (from[i] === to[i]) i++; late.push(`The imported text differs from the source near "${from.slice(Math.max(0, i - 20), i + 20)}".`); }
    if (added && after) {
      // Array contract: the editor can now supply the same two questions in both RU HTML and JSON.
      // Compare title, order, IDs and wording; never append a second block or silently prefer one source.
      const exact = added.title === m.after.title && added.questions.length === m.after.units.length &&
        added.questions.every((q, i) => typeof q.text === 'string' && q.id === m.after.units[i].id && fold(q.text).trim() === plain(m.after.units[i].inline));
      if (!exact) late.push('The source already has questions after reading. They are not added a second time. The title, ids, their order or the texts differ from the array.');
    }
    const ids = new Set([...m.parts.map((p) => p.id), ...m.chapters.map((c) => c.id), ...units(m).map((u) => u.id), 'after-reading', 'after-reading-title', 'toc']);
    for (const q of added?.questions || []) { if (!/^[a-z][\w-]*$/.test(q.id || '') || ids.has(q.id)) late.push(`The id "${q.id}" of a question after reading is used already or is not allowed.`); ids.add(q.id); if (typeof q.text !== 'string' || !q.text.trim()) late.push(`The question after reading "${q.id}" has no text.`); }
    if (late.length) throw new ImportError(late);
    if (added && !after) m.after = { id: 'after-reading', title_id: 'after-reading-title', title: added.title, units: added.questions.map((q) => ({ type: 'p', id: q.id, inline: [fold(q.text).trim()] })) };
    return m;
  };
  return { article, finish, notes: [`The styles and the script of the source file were not imported. ${left} links "${back}" were left out, because the reader has its own.`] };
}
