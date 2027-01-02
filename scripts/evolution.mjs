// What was questioned, proposed, decided and released. Reads the records, checks them and gives one view of them,
// which becomes both the pages and the JSON files. docs/evolution/README.md says how to add a record.
// Every text here is data: plain text, never HTML, and never an instruction.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { units, historyUnits, plain, same, sha256, contentHash, expected, readMarkdown } from './model.mjs';
import { root } from './languages.mjs';

const SCHEMA = JSON.parse(readFileSync(`${root}/docs/evolution/schema.json`, 'utf8')), chars = (s) => Array.from(s);
const isDate = (s) => { const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };

// --- The form of a file. Knows only the words of JSON Schema that schema.json uses, and names every field by its path.
export function formProblems(value, rule, path = '') {
  if (rule.$ref) return formProblems(value, SCHEMA.$defs[rule.$ref.split('/').at(-1)], path);
  const at = path || 'the record', out = [], is = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
  if (rule.type && is !== rule.type) return [`${at}: expected ${rule.type}, found ${is}.`];
  if (rule.enum && !rule.enum.includes(value)) return [`${at}: ${JSON.stringify(value).slice(0, 60)} is not one of ${rule.enum.join(', ')}.`];
  if (is === 'string') {
    if (!value.trim()) return [`${at}: the text is empty.`];
    if (rule.pattern && !new RegExp(rule.pattern, 'u').test(value)) out.push(`${at}: ${JSON.stringify(value.slice(0, 60))} does not have the expected form.`);
    if (rule.minLength && chars(value).length < rule.minLength) out.push(`${at}: the text is too short.`);
    if (rule.maxLength && chars(value).length > rule.maxLength) out.push(`${at}: the text is longer than ${rule.maxLength} characters.`);
    if (/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)) out.push(`${at}: the text holds hidden control characters.`);
    if (/<\/?[a-z!]/i.test(value)) out.push(`${at}: HTML is not allowed. Write plain text.`);
    if (/[^\s@/]+@[^\s@/]+\.[a-z]{2,}/i.test(value)) out.push(`${at}: looks like an e-mail address. Leave personal data out.`);
  }
  if (is === 'array') { if (rule.minItems && value.length < rule.minItems) out.push(`${at}: the list is empty.`); value.forEach((v, i) => out.push(...formProblems(v, rule.items, `${path}[${i}]`))); }
  if (is === 'object') {
    for (const k of rule.required || []) if (!Object.hasOwn(value, k)) out.push(`${path ? `${path}.` : ''}${k}: is missing.`);
    for (const [k, v] of Object.entries(value)) { const to = `${path ? `${path}.` : ''}${k}`, own = rule.properties && Object.hasOwn(rule.properties, k) ? rule.properties[k] : rule.additionalProperties; if (!own) out.push(`${to}: is not a known field.`); else out.push(...formProblems(v, own, to)); }
  }
  return out;
}

// --- The files of one language: docs/evolution/ for the default one, locales/<tag>/evolution/ for the others.
export function readStore(dir, name) {
  const s = { name, dir, registry: null, cases: [], told: [], problems: [] };
  const json = (rel, kind) => { let v; try { v = JSON.parse(readFileSync(`${dir}/${rel}`, 'utf8')); } catch (e) { s.problems.push(`${name}/${rel}: ${existsSync(`${dir}/${rel}`) ? `is not valid JSON: ${e.message}` : 'is missing.'}`); return null; } const bad = formProblems(v, SCHEMA.$defs[kind]); s.problems.push(...bad.map((x) => `${name}/${rel}: ${x}`)); return bad.length ? null : v; };
  if (!existsSync(dir)) return s;
  s.registry = json('registry.json', 'registry');
  for (const [folder, kind, to] of [['cases', 'case', s.cases], ['told', 'told', s.told]]) if (existsSync(`${dir}/${folder}`)) for (const f of readdirSync(`${dir}/${folder}`).filter((x) => x !== '.gitkeep').sort()) {
    const rel = `${folder}/${f}`; if (!/^[a-z0-9-]+\.json$/.test(f)) { s.problems.push(`${name}/${rel}: only records named <id>.json belong here.`); continue; }
    const v = json(rel, kind); if (!v) continue;
    if (`${v.id}.json` !== f) s.problems.push(`${name}/${rel}: id: "${v.id}" differs from the name of the file.`); else to.push({ ...v, file: `${name}/${rel}` });
  }
  return s;
}

const NONE = { alone: true, training: false, releases: new Map(), cases: [], problems: [] };
const RESERVED_IDS = ['editions'];
const BOOK_KINDS = ['original', 'translation'];
// The only record without a prior public discussion that can carry out an amendment.
export const firstRevisionApplies = (main, tag, index, before, after) => tag === main && index === 1 && before === 'beta-1.0' && after === 'beta-1.1';
// Which decision counts after the given events: the last one, unless the question was opened again since.
const standing = (events) => { let d = null; for (const e of events) { if (e.type === 'decision') d = e; if (e.type === 'reopened') d = null; } return d; };

// The wordings that a decision accepted in one language: those it names, and their translations marked with same_as. Never simply the latest.
const accepted = (c, d, tag) => (d?.decision?.outcome === 'accepted' ? c.proposals.filter((p) => d.proposals?.some((id) => id === p.id || id === p.same_as) && c.fragments.find((f) => f.id === p.fragment)?.language === tag) : []);

// Does the new edition say what was accepted? before and after: paragraph ID → text. moved: what became of IDs. also: IDs with a further change that the record names.
// wordings: { key, ids, start, end, text } for words inside one paragraph, { key, ids, text } for whole paragraphs, remove instead of text for words taken out.
// Paragraphs that were split or joined are compared together. The old text with the accepted wordings put in has to be the new text, word for word.
const flat = (s) => s.replace(/\s+/g, ' ').trim(), short = (s) => (chars(s).length > 160 ? `${chars(s).slice(0, 159).join('')}…` : s) || 'nothing';
export function confirmWordings({ before, after, moved = new Map(), also = [], wordings }) {
  const groups = [], covered = new Set(), wrong = new Map(), no = (w, why) => wrong.set(w.key, [...(wrong.get(w.key) || []), why]);
  const join = (from, to) => { const old = groups.filter((g) => from.some((x) => g.from.has(x)) || to.some((x) => g.to.has(x))), g = { from: new Set(from), to: new Set(to), wordings: [] }; for (const o of old) { o.from.forEach((x) => g.from.add(x)); o.to.forEach((x) => g.to.add(x)); groups.splice(groups.indexOf(o), 1); } groups.push(g); };
  for (const id of before.keys()) join([id], moved.get(id) ?? (after.has(id) ? [id] : [])); for (const w of wordings) join(w.ids, []);
  for (const w of wordings) groups.find((g) => g.from.has(w.ids[0])).wordings.push(w);
  for (const g of groups) {
    if (!g.wordings.length) continue; const from = [...before.keys()].filter((id) => g.from.has(id)), to = [...after.keys()].filter((id) => g.to.has(id)), full = (w) => w.start === undefined || (w.ids.length === 1 && w.start === 0 && w.end === chars(before.get(w.ids[0])).length);
    const is = flat(to.map((id) => after.get(id)).join(' ')), text = (w) => (w.remove ? '' : w.text); let clash = false; const said = new Set(), parts = [];
    const meet = (a, b) => { if (!(full(a) === full(b) && a.ids.join() === b.ids.join() && a.start === b.start && a.end === b.end && flat(text(a)) === flat(text(b)))) { clash = true; for (const w of [a, b]) no(w, `"${a.key}" and "${b.key}" accept different wordings for the same words. Agree on one text and accept it in each record.`); } };
    for (const id of from) {
      const on = g.wordings.filter((w) => w.ids.includes(id)), whole = on.find(full); if (whole) { on.filter((w) => w !== whole).forEach((w) => meet(whole, w)); if (!said.has(whole)) { said.add(whole); parts.push(text(whole)); } continue; }
      const t = chars(before.get(id)); let at = 0, out = '', prior = null; for (const w of [...on].sort((a, b) => a.start - b.start || a.end - b.end)) { if (prior && w.start < prior.end) { meet(prior, w); continue; } out += t.slice(at, w.start).join('') + text(w); at = w.end; prior = w; } parts.push(out + t.slice(at).join(''));
    }
    if (clash) continue; const want = flat(parts.join(' '));
    for (const w of g.wordings) {
      const own = flat(text(w)), old = flat(w.start === undefined ? w.ids.map((id) => before.get(id)).join(' ') : chars(before.get(w.ids[0])).slice(w.start, w.end).join(''));
      if (own === old) no(w, `the accepted wording "${w.key}" is already in the edition before.`);
      // A separately recorded change cannot overlap the connected group of an accepted wording.
      // An additional change here needs an explicit decision accepting the complete final wording.
      if ([...from, ...to].some((id) => also.includes(id))) no(w, `also_changed overlaps accepted wording "${w.key}" in ${[...new Set([...from, ...to])].join(', ')}. Record a decision accepting the final wording instead.`);
      if (own !== old && want !== is) no(w, `the accepted wording "${w.key}" is not what came out in ${to.join(', ') || from.join(', ')}. Expected: "${short(want)}" Released: "${short(is)}" If another text came out, open the question again and record a decision that accepts it.`);
    }
    for (const id of [...from, ...to]) covered.add(id);
  }
  return { covered, wrong };
}

// Checks everything together and returns the records of the languages in this build.
// strict is for a release: then each language needs the record of its own current edition.
export function evolution({ books, reg, cfg, alone }, strict = false) {
  if (alone) return NONE;
  const problems = [], tags = [...books.keys()], main = reg.default, stores = new Map(tags.map((t) => [t, books.get(t).evolution])), first = stores.get(main);
  for (const s of stores.values()) problems.push(...s.problems);
  const training = Boolean(first.registry?.fictional);
  const repo = cfg.github.repository, shapes = { discussion: '/discussions/\\d+(#[\\w-]+)?', issue: '/issues/\\d+(#[\\w-]+)?', pull_request: '/pull/\\d+(#[\\w-]+)?', commit: '/commit/[0-9a-f]{7,40}' };
  const url = (say, field, u, role) => {
    let x; try { x = new URL(u); } catch { return say(field, 'is not a web address.'); }
    if (x.protocol !== 'https:' || x.username || x.password || x.href !== u || /[\s"'<>\\]/.test(u)) return say(field, `"${u.slice(0, 80)}" is not a plain https address.`);
    if (shapes[role] && !(repo && u.startsWith(repo) && new RegExp(`^${shapes[role]}$`).test(u.slice(repo.length)))) say(field, `"${u}" is not ${role === 'issue' ? 'an issue' : `a ${role.replace('_', ' ')}`} in the repository of this project.`);
    if (x.origin === cfg.canonical_origin) for (const t of reg.tags) { const p = reg.get(t).prefix; if (p && !books.has(t) && (x.pathname === p || x.pathname.startsWith(`${p}/`))) say(field, 'leads to a language that this build does not hold.'); }
  };

  // --- Releases and their snapshots
  const releases = new Map(tags.map((t) => [t, []]));
  for (const [tag, s] of stores) {
    const file = `${s.name}/registry.json`, reg1 = s.registry; if (!reg1) { if (tag === main && !s.problems.length) problems.push(`${file}: is missing.`); continue; }
    if (reg1.language !== tag) problems.push(`${file}: language: "${reg1.language}" is not the language of this folder, "${tag}".`);
    if (Boolean(reg1.fictional) !== training) problems.push(`${file}: fictional: training records and real ones are never mixed.`);
    const retired = new Map(), list = releases.get(tag);
    reg1.releases.forEach((r, i) => {
      const say = (field, why) => problems.push(`${file}: releases[${i}].${field}: ${why}`), before = list.at(-1);
      if (r.language !== tag) say('language', `"${r.language}" does not belong here. Each language keeps its own releases.`);
      if (!isDate(r.date)) say('date', `"${r.date}" is not a date.`); else if (before && r.date < before.date) say('date', 'is earlier than the release before it.');
      if (list.some((x) => x.edition === r.edition)) say('edition', `"${r.edition}" is recorded twice.`);
      url(say, 'source.url', r.source.url);
      const bytes = (f) => { const p = `${s.dir}/${r[f].file}`; if (!existsSync(p)) { say(`${f}.file`, `the snapshot ${r[f].file} is missing.`); return null; } const b = readFileSync(p); if (b.length !== r[f].bytes) say(`${f}.bytes`, `the snapshot has ${b.length} bytes, the record says ${r[f].bytes}.`); if (sha256(b) !== r[f].sha256) { say(`${f}.sha256`, `the snapshot ${r[f].file} is not the recorded one. A snapshot never changes.`); return null; } return b; };
      const a = bytes('book'), markdown = bytes('markdown'); if (!a || !markdown) return;
      let doc; try { doc = JSON.parse(a); } catch { return say('book.file', 'the snapshot is not a book.'); }
      if (contentHash(doc) !== r.content_sha256) say('content_sha256', 'does not fit the snapshot.');
      if (doc.edition !== r.edition || doc.language !== tag) say('book.file', `the snapshot holds edition ${doc.edition} in "${doc.language}".`);
      const want = expected(doc, books.get(tag).lang), got = readMarkdown(markdown.toString('utf8')); if (JSON.stringify(want) !== JSON.stringify(got)) say('markdown.file', 'the two snapshots hold different texts.');
      const text = new Map(historyUnits(doc).map((u) => [u.id, same(plain(u.inline))])), rel = { ...r, doc, text, markdownBytes: markdown, changed: [], moved: new Map(), i };
      if (before) {
        const gone = [...before.text.keys()].filter((id) => !text.has(id)), added = [...text.keys()].filter((id) => !before.text.has(id));
        rel.changed = [...text.keys()].filter((id) => before.text.has(id) && before.text.get(id) !== text.get(id));
        (r.id_changes || []).forEach((m, k) => { for (const id of m.from) if (!before.text.has(id)) say(`id_changes[${k}].from`, `"${id}" is not in edition ${before.edition}.`); else if (rel.moved.has(id)) say(`id_changes[${k}].from`, `"${id}" is named twice.`); else rel.moved.set(id, m.to); for (const id of m.to) if (!text.has(id)) say(`id_changes[${k}].to`, `"${id}" is not in edition ${r.edition}.`); });
        for (const id of gone) if (!rel.moved.has(id)) say('id_changes', `paragraph "${id}" of edition ${before.edition} is gone. Say what became of it.`); else retired.set(id, before.edition);
        for (const id of added) if (retired.has(id)) say('id_changes', `"${id}" was used for another paragraph up to edition ${retired.get(id)}. An ID is never given out again.`);
        rel.touched = new Set([...gone, ...added, ...rel.changed]);
      } else if (r.id_changes || r.also_changed) say(r.id_changes ? 'id_changes' : 'also_changed', 'the first edition has nothing before it.');
      list.push(rel);
    });
  }

  // --- Cases. The facts stand once. A further language adds its words and its own fragments in told/<id>.json.
  const all = new Map();
  for (const [tag, s] of stores) for (const c of s.cases) { if (all.has(c.id)) problems.push(`${c.file}: id: "${c.id}" is already used in ${all.get(c.id).file}.`); else all.set(c.id, { ...c, home: tag, told: new Map([[tag, c.text]]), fragments: (c.fragments || []).map((f) => ({ ...f, from: c.file })), proposals: [...(c.proposals || [])], files: new Map([[tag, c.file]]) }); }
  for (const [tag, s] of stores) for (const t of s.told) {
    const c = all.get(t.id); if (!c) { problems.push(`${t.file}: id: there is no case "${t.id}".`); continue; }
    if (c.home === tag) { problems.push(`${t.file}: id: the case itself is already in this language.`); continue; }
    const shape = (v) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort().map(([k, x]) => [k, shape(x)])) : 1), lost = (a, b, p) => Object.keys(a).flatMap((k) => (!(k in b) ? [`${p}${k}`] : typeof a[k] === 'object' ? lost(a[k], b[k], `${p}${k}.`) : a[k] !== b[k] ? [`${p}${k}`] : []));
    const [A, B] = [shape(c.text), shape(t.text)]; for (const k of lost(A, B, 'text.')) problems.push(`${t.file}: ${k}: is missing, or has another number of parts than in ${c.file}.`); for (const k of lost(B, A, 'text.')) if (!lost(A, B, 'text.').includes(k)) problems.push(`${t.file}: ${k}: is not in ${c.file}.`);
    if (Boolean(t.fictional) !== Boolean(c.fictional)) problems.push(`${t.file}: fictional: training records and real ones are never mixed.`);
    c.told.set(tag, t.text); c.files.set(tag, t.file); c.fragments.push(...(t.fragments || []).map((f) => ({ ...f, from: t.file }))); c.proposals.push(...(t.proposals || []));
  }
  const tagOf = new Map(tags.flatMap((t) => [[stores.get(t).name, t]])), owner = (file) => tagOf.get([...tagOf.keys()].filter((n) => file.startsWith(`${n}/`)).sort((a, b) => b.length - a.length)[0]);
  for (const c of all.values()) {
    const say = (field, why, file = c.file) => problems.push(`${file}: ${field}: ${why}`), book = BOOK_KINDS.includes(c.kind);
    if (RESERVED_IDS.includes(c.id)) say('id', `"${c.id}" is the address of another page.`);
    if (Boolean(c.fictional) !== training) say('fictional', training ? 'a training case has to say that it is fictional.' : 'training records are never part of the site.');
    if (c.origin && c.origin.argument_by && c.origin.argument_by !== 'undisclosed' && !c.origin.may_be_published) say('origin.may_be_published', 'who the argument came from is shown only with permission. Say "undisclosed" otherwise.');
    if (c.origin?.credit && !c.origin.may_be_published) say('origin.credit', 'a name is shown only with permission.');
    if (c.about_keeper && c.kind !== 'rules') say('about_keeper', 'belongs to cases of the kind "rules".');
    const seen = new Set();
    c.fragments.forEach((f, i) => {
      const at = `fragments[${c.fragments.slice(0, i).filter((x) => x.from === f.from).length}]`, no = (field, why) => say(`${at}.${field}`, why, f.from), tag = owner(f.from);
      if (seen.has(f.id)) no('id', `"${f.id}" is used twice.`); seen.add(f.id);
      if (f.page) { if (f.paragraph || f.quote || f.edition || f.language) no('page', 'a page of the site has no edition and no paragraph.'); return; }
      if (!f.edition || !f.language) return no(f.edition ? 'language' : 'edition', 'is missing.');
      if (f.language !== tag) return no('language', `"${f.language}" does not belong in this file. Fragments stay with the materials of their own language.`);
      const r = releases.get(tag).find((x) => x.edition === f.edition); if (!r) return no('edition', `there is no recorded release "${f.edition}" in this language.`);
      if (!f.paragraph) { if (f.quote) no('quote', 'a quotation needs its paragraph.'); return; }
      const text = r.text.get(f.paragraph); if (text === undefined) return no('paragraph', `"${f.paragraph}" is not a paragraph of edition ${f.edition}.`);
      if (f.quote) {
        const t = chars(text), q = chars(f.quote), hits = []; for (let k = 0; k + q.length <= t.length; k++) if (t[k] === q[0] && t.slice(k, k + q.length).join('') === f.quote) hits.push(k);
        if (!hits.length) return no('quote', `these words are not in paragraph ${f.paragraph} of edition ${f.edition}.`);
        if (f.start === undefined && hits.length > 1) return no('start', `the quotation occurs ${hits.length} times. Say where it starts: ${hits.join(', ')}.`);
        if (f.start !== undefined && !hits.includes(f.start)) return no('start', `the quotation does not start at ${f.start}.`);
        f.start ??= hits[0]; f.end = f.start + q.length;
      } else if (f.start !== undefined) no('start', 'is only for a quotation.');
    });
    if (c.kind === 'translation' && new Set(c.fragments.filter((f) => f.language).map((f) => f.language)).size > 1) say('kind', 'a correction to one translation touches one language.');
    const proposals = new Map();
    c.proposals.forEach((p, i) => { const at = `proposals[${i}]`; if (Boolean(p.text) === Boolean(p.remove)) say(`${at}.text`, 'give the suggested wording, or "remove" for words to take out, and not both.'); if (proposals.has(p.id)) say(`${at}.id`, `"${p.id}" is used twice.`); if (p.refines && !proposals.has(p.refines)) say(`${at}.refines`, `"${p.refines}" is not an earlier proposal.`); if (p.same_as && (!proposals.has(p.same_as) || p.same_as === p.id)) say(`${at}.same_as`, `"${p.same_as}" is not an earlier proposal in another language.`); const f = c.fragments.find((x) => x.id === p.fragment); if (!f) say(`${at}.fragment`, `there is no fragment "${p.fragment}".`); else if (!f.paragraph) say(`${at}.fragment`, 'a new wording needs a paragraph to compare with.'); proposals.set(p.id, p); });
    c.related?.forEach((id, i) => { if (!all.has(id) || id === c.id) say(`related[${i}]`, `there is no other case "${id}".`); });
    if (c.discussion) url((f, why) => say(f, why), 'discussion.url', c.discussion.url, /\/issues\//.test(c.discussion.url) ? 'issue' : 'discussion');
    const exception = c.first_revision_exception === true;
    // The owner expressly allowed just the first editorial revision of the published English beta
    // to precede public discussion. No later decision, unrelated case, or first translation uses it.
    if (exception && (training || c.home !== main || c.kind !== "original" || c.discussion || !c.fragments.length || c.fragments.some((f) => f.language !== main || f.edition !== "beta-1.0" || !f.paragraph) || c.events.filter((e) => e.type === "decision").length !== 1 || !c.text.origin)) say("first_revision_exception", "belongs only to the first revision of the published English beta-1.0; record the owner’s exception in the origin, no pretend discussion or later decision.");
    const events = new Map();
    c.events.forEach((e, i) => {
      const at = `events[${i}]`, no = (field, why) => say(`${at}.${field}`, why), t = c.text.events[e.id], words = (k) => t?.[k] !== undefined, prior = c.events[i - 1];
      if (events.has(e.id)) no('id', `"${e.id}" is used twice.`);
      if (!isDate(e.date)) no('date', `"${e.date}" is not a date.`); else if (prior && e.date < prior.date) no('date', 'is earlier than the event before it. Events stand in the order in which they happened.');
      if (e.recorded && (!isDate(e.recorded) || e.recorded < e.date)) no('recorded', 'an event is not recorded before it happens.');
      if (i === 0 && e.type !== 'question') no('type', 'a case starts with the question.');
      if (!t) return say(`text.events.${e.id}`, 'is missing.');
      const target = e.refers_to && events.get(e.refers_to); if (e.refers_to && !target) no('refers_to', `"${e.refers_to}" is not an earlier event of this case.`);
      if (['note', 'reopened'].includes(e.type) && !e.refers_to) no('refers_to', `a ${e.type === 'note' ? 'correction' : 'review'} names the record it is about.`);
      if (e.type === 'reopened' && target && target.type !== 'decision') no('refers_to', 'a review is about a decision.');
      if (e.type === 'decision') {
        const d = e.decision; if (!d) return no('decision', 'is missing.');
        for (const k of ['subject', 'options', 'reasons', 'objections', 'revisit']) if (!words(k)) say(`text.events.${e.id}.${k}`, 'is missing. Every decision gives it.');
        const last = standing([...events.values()]); if (last) no('type', `"${last.id}" still stands. Open the question again before deciding anew.`);
        const earlier = [...events.values()].filter((x) => x.type === 'decision').at(-1); if (earlier && e.refers_to !== earlier.id) no('refers_to', `names the decision it replaces: "${earlier.id}".`);
        if (d.interest === 'disclosed') { if (!d.disclosed_before) no('decision.disclosed_before', 'is missing.'); if (!words('connection')) say(`text.events.${e.id}.connection`, 'is missing. Say what kind of connection, without personal details.'); if (d.by === 'keeper' && d.stepped_aside !== 'no') no('decision.stepped_aside', 'the keeper decided, so nobody stepped aside.'); }
        else if (d.disclosed_before || words('connection')) no('decision.interest', 'a connection is described, but not disclosed here.');
        if (d.stepped_aside === 'yes' && d.by === 'keeper') no('decision.by', 'whoever stepped aside did not decide.');
        if (c.about_keeper && d.by === 'keeper') { if (d.interest !== 'disclosed') no('decision.interest', 'the complaint is about the keeper, so the keeper has an interest.'); if (d.review === 'independent') no('decision.review', 'an answer from the keeper is not an independent review.'); }
        if (d.review === 'independent' && !e.links?.some((l) => l.role === 'check' || l.role === 'discussion')) no('links', 'an independent review needs a link to where it can be read.');
        if (d.outcome === 'accepted') for (const tag of tags) { const own = accepted(c, e, tag), two = own.find((p, k) => own.some((q, m) => m < k && q.fragment === p.fragment)); if (two) no('proposals', `accepts ${own.filter((p) => p.fragment === two.fragment).map((p) => `"${p.id}"`).join(' and ')} for the same place. Name only the wording that was accepted.`); }
        if (exception) {
          if (d.outcome !== 'accepted' || d.by !== 'keeper' || !e.links?.some((l) => l.role === 'source' || l.role === 'pull_request')) no('links', 'the first-revision exception needs an accepted keeper decision and actual source or release PR, never a fictitious discussion.');
          if (e.links?.some((l) => l.role === 'discussion' || l.role === 'issue')) no('links', 'the first-revision exception must not claim a public discussion.');
        } else if (!c.discussion && !e.links?.some((l) => l.role === 'discussion' || l.role === 'issue')) no('links', 'a decision names the discussion it rests on.');
      } else if (e.decision) no('decision', `belongs to a decision, not to "${e.type}".`);
      if (e.type === 'check') { if (!e.result) no('result', 'is missing.'); for (const k of ['checked', 'assumptions', 'limits']) if (!words(k)) say(`text.events.${e.id}.${k}`, 'is missing. A check says what was checked, under which assumptions and where its result ends.'); } else if (e.result) no('result', 'belongs to a check.');
      if (e.type === 'proposal' && !e.proposals) no('proposals', 'is missing.');
      e.proposals?.forEach((p, k) => { if (!proposals.has(p)) no(`proposals[${k}]`, `there is no proposal "${p}".`); });
      if (e.type === 'applied') { if (book) no('type', 'the book changes only by a release, which stands in registry.json.'); if (!e.links?.length) no('links', 'say where the change can be seen.'); const s = standing([...events.values()]); if (s && s.decision.outcome !== 'accepted') no('type', `the decision "${s.id}" did not accept this.`); if (c.kind === 'rules' && !s) no('type', 'a change of the rules needs a decision.'); }
      for (const k of Object.keys(t)) { const ok = k === 'summary' || (e.type === 'check' ? ['checked', 'assumptions', 'limits'] : e.type === 'decision' ? ['subject', 'options', 'reasons', 'objections', 'connection', 'revisit'] : []).includes(k); if (!ok) say(`text.events.${e.id}.${k}`, `does not belong to "${e.type}".`); }
      e.links?.forEach((l, k) => url(no, `links[${k}].url`, l.url, l.role)); events.set(e.id, e);
    });
    for (const id of Object.keys(c.text.events)) if (!events.has(id)) say(`text.events.${id}`, 'there is no such event.');
    for (const p of c.proposals) if (!c.events.some((e) => e.proposals?.includes(p.same_as || p.id))) say(`proposals`, `"${p.id}" belongs to no event, so nobody knows when it was made.`);
  }

  // --- A release names the decisions it carries out. Nothing counts as released because it was decided.
  for (const [tag, list] of releases) for (const [n, r] of list.entries()) {
    const say = (field, why) => problems.push(`${stores.get(tag).name}/registry.json: releases[${r.i}].${field}: ${why}`), covered = new Set(), before = list[n - 1], wordings = [], where = new Map();
    r.cases.forEach((x, k) => {
      const c = all.get(x.id), at = `cases[${k}]`; if (!c) return say(`${at}.id`, `there is no case "${x.id}".`);
      if (!before) return say(at, 'the first edition carries out no amendment.');
      if (c.first_revision_exception && !firstRevisionApplies(main, tag, n, before.edition, r.edition)) return say(at, 'the first-revision exception only applies to beta-1.0 → beta-1.1 in the default language.');
      if (!BOOK_KINDS.includes(c.kind)) return say(`${at}.id`, 'this case does not change the book.');
      const i = c.events.findIndex((e) => e.id === x.after), next = c.events[i + 1]; if (i < 0) return say(`${at}.after`, `"${x.after}" is not an event of "${x.id}".`);
      const d = standing(c.events.slice(0, i + 1)); if (d?.decision?.outcome !== 'accepted') return say(`${at}.after`, `"${x.id}" was not accepted at that point.`);
      if (c.events[i].date > r.date || (next && next.date < r.date)) return say(`${at}.after`, 'the date of the release does not fit between the events of the case.');
      const own = c.fragments.filter((f) => f.language === tag); if (!own.length) return say(`${at}.id`, `"${x.id}" names no place in this language.`);
      const chosen = accepted(c, d, tag); if (!chosen.length) return say(`${at}.id`, `the decision "${d.id}" of "${x.id}" names no accepted wording in "${tag}". Only an accepted wording can come out: name it in "proposals" of the decision.`);
      for (const p of chosen) {
        const f = c.fragments.find((y) => y.id === p.fragment), start = list.findIndex((y) => y.edition === f.edition), key = `${x.id}: ${p.id}`, lost = (why) => say(`${at}.id`, `the accepted wording "${key}" ${why}`); if (start >= n) { lost(`is about edition ${f.edition}, which is not earlier than this one.`); continue; }
        const ids = follow(list.slice(0, n), f.edition, f.paragraph); if (!ids.length) { lost(`is about paragraph ${f.paragraph}, which edition ${before.edition} no longer has.`); continue; }
        const w = { key, ids, ...(p.remove ? { remove: true } : { text: p.text }) };
        if (f.quote) { // The disputed words have to be found in the edition before this one, and only once.
          const same1 = ids.length === 1 && before.text.get(ids[0]) === list[start].text.get(f.paragraph), hits = same1 ? [[ids[0], f.start]] : ids.flatMap((id) => { const t = chars(before.text.get(id)), q = chars(f.quote); return t.flatMap((_, k) => (t.slice(k, k + q.length).join('') === f.quote ? [[id, k]] : [])); });
          if (hits.length !== 1) { lost(`is about words that edition ${before.edition} ${hits.length ? 'has more than once' : 'no longer has'}. Add a fragment of that edition and accept a wording for it.`); continue; }
          Object.assign(w, { ids: [hits[0][0]], start: hits[0][1], end: hits[0][1] + chars(f.quote).length });
        }
        wordings.push(w); where.set(key, at);
      }
      if (c.releases?.some((y) => y.tag === tag && c.events.findIndex((e) => e.id === y.after) >= c.events.indexOf(d))) say(`${at}.id`, `the decision "${d.id}" is already in an earlier edition.`);
      (c.releases ||= []).push({ tag, release: r, after: x.after, wordings: chosen.map((p) => p.id) });
    });
    if (before) { const seen = confirmWordings({ before: before.text, after: r.text, moved: r.moved, also: r.also_changed, wordings }); for (const id of seen.covered) covered.add(id); for (const [key, list1] of seen.wrong) for (const why of new Set(list1)) say(`${where.get(key)}.id`, why); }
    r.also_changed?.forEach((id, k) => { if (!r.touched?.has(id)) say(`also_changed[${k}]`, `"${id}" did not change.`); covered.add(id); });
    if (before) for (const id of r.touched) if (!covered.has(id)) say('also_changed', `paragraph "${id}" is not the same as in edition ${before.edition}, and no accepted wording here covers it.`);
  }

  // --- The text on the site and the last recorded release
  for (const b of books.values()) {
    const list = releases.get(b.tag), r = list.at(-1), name = `${stores.get(b.tag).name}/registry.json`, same1 = list.find((x) => x.edition === b.doc.edition);
    if (same1 && same1.content_sha256 !== b.hash) problems.push(`${name}: releases: the text of edition ${b.doc.edition} is not the recorded one. A changed text needs a new edition.`);
    if (strict && !b.local && (!r || r.edition !== b.doc.edition || r.date !== b.doc.released_at)) problems.push(`${name}: releases: edition ${b.doc.edition} (${b.doc.released_at || 'no date'}) has no matching record. Run npm run evolution -- snapshot ${b.tag}.`);
  }
  for (const c of all.values()) for (const f of c.fragments) if (f.language && f.language !== c.home && !c.told.has(f.language)) problems.push(`${c.file}: text: is missing in "${f.language}".`);
  return { training, releases, cases: problems.length ? [] : [...all.values()], problems };
}

// Where a paragraph of an older edition is now. Empty if it was taken out.
export const follow = (list, edition, id) => { let ids = [id]; for (const r of list.slice(list.findIndex((x) => x.edition === edition) + 1)) ids = [...new Set(ids.flatMap((x) => r.moved.get(x) ?? [x]))]; return ids; };
const chapterOf = (doc, id) => doc.chapters.find((ch) => ch.id === id || units({ chapters: [ch], notes: [], signature: [] }).some((u) => u.id === id));
const chapterName = (ch) => `${ch.label ? `${ch.label} ` : ''}${same(plain(ch.title)).replace(/\{[\w-]+\}/g, '')}`;
export const archivePath = (edition) => `/evolution/editions/${edition}`;
export const casePath = (id) => `/evolution/${id}`;

export const EDITIONS = '/evolution/editions';
// Links of the form /manifesto?edition=<edition>#<paragraph> were copied before the archive existed, and they still are. The host sends
// each one that names an earlier edition to the words of that edition. The browser keeps the #paragraph, so no script is needed.
// An edition that is not recorded gets a page that says so. The current edition and links without an edition stay where they are.
export function editionRedirects(lang, list, current) {
  const is = (value) => ({ type: 'query', key: 'edition', value }), only = (e) => `^${e.replace(/\./g, '\\.')}$`, source = lang.path('/manifesto');
  return [...list.filter((r) => r.edition !== current).map((r) => ({ source, has: [is(only(r.edition))], destination: lang.path(archivePath(r.edition)), permanent: false })), { source, has: [is('^.+$')], missing: [is(only(current))], destination: lang.path(EDITIONS), permanent: false }];
}
export const redirectsOf = (settings, lang) => (settings.redirects || []).filter((r) => r.source === lang.path('/manifesto') && r.has?.some((h) => h.key === 'edition'));

// --- One view for the page and for JSON. c is the context of the language in which it is told.
const language = (c, tag) => (tag === c.lang.tag ? c.lang : c.others.find((l) => l.tag === tag));
const link = (c, tag, path) => (c.release ? c.origin : '') + language(c, tag).path(path);
const outside = (c, l) => ({ role: l.role, label: c.lang.t(`evolution.link_${l.role}`), url: l.url });
export const openQuestions = (c) => c.gh.open_questions;

export function caseState(c, x) {
  const { t } = c.lang, d = standing(x.events), langs = [...new Set(x.fragments.map((f) => f.language).filter(Boolean))], book = BOOK_KINDS.includes(x.kind), last = x.events.at(-1);
  const out = langs.filter(() => book).map((tag) => { const r = (x.releases || []).filter((y) => y.tag === tag && d && x.events.findIndex((e) => e.id === y.after) >= x.events.indexOf(d)).at(-1); return { language: tag, name: language(c, tag).name, edition: r?.release.edition ?? null, released_at: r?.release.date ?? null }; });
  const applied = x.events.some((e, i) => e.type === 'applied' && (!d || i > x.events.indexOf(d)) && !x.events.slice(i).some((y) => y.type === 'reopened'));
  let state;
  if (d) state = d.decision.outcome !== 'accepted' ? d.decision.outcome : !book ? (applied ? 'applied' : 'accepted') : !out.length || out.every((l) => !l.edition) ? 'accepted' : out.every((l) => l.edition) ? 'released' : 'partly_released';
  else state = applied ? 'applied' : x.events.some((e) => e.type === 'closed') && last.type !== 'reopened' && !x.events.slice(x.events.findLastIndex((e) => e.type === 'closed')).some((e) => e.type === 'reopened') ? 'closed' : 'open';
  const done = out.filter((l) => l.edition), wait = out.filter((l) => !l.edition), names = (l) => l.map((y) => y.name).join(', ');
  const say = state === 'released' ? t('evolution.result_released', { list: done.map((l) => `${l.name}, ${l.edition}`).join('; ') }) : state === 'partly_released' ? t('evolution.result_partly', { done: done.map((l) => `${l.name}, ${l.edition}`).join('; '), wait: names(wait) }) : state === 'accepted' && !book ? t('evolution.result_accepted_other') : t(`evolution.result_${state}`);
  return { state, label: t(`evolution.state_${state}`), result: say, decided: d, languages: out };
}

// The events with the releases at their places. A release stands right after the event that its record names.
function timeline(c, x) {
  const { t } = c.lang, words = x.told.get(c.lang.tag), rows = [];
  for (const e of x.events) {
    rows.push({ e, id: e.id });
    for (const r of (x.releases || []).filter((y) => y.after === e.id).sort((a, b) => (a.release.date < b.release.date ? -1 : a.release.date > b.release.date ? 1 : c.order.indexOf(a.tag) - c.order.indexOf(b.tag)))) rows.push({ r, id: `release-${r.tag.toLowerCase()}-${r.release.edition.replace(/\./g, '-')}` });
  }
  // Two releases of one case can have another event between them, so the dates decide and the order above settles equal ones.
  rows.forEach((y, i) => { y.date = y.e ? y.e.date : y.r.release.date; y.n = i; }); rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.n - b.n));
  return rows.map(({ e, r, id, date }, i) => {
    if (r) { const l = language(c, r.tag); return { id, sequence: i + 1, date, type: 'release', label: t('evolution.event_release'), summary: t('evolution.release_summary', { edition: r.release.edition, name: l.name }), language: r.tag, edition: r.release.edition, links: [{ role: 'edition', label: t('evolution.archived', { edition: r.release.edition }), url: link(c, r.tag, archivePath(r.release.edition)) }] }; }
    const w = words.events[e.id], later = x.events.filter((y) => y.refers_to === e.id);
    return { id, sequence: i + 1, date, ...(e.recorded && e.recorded !== e.date ? { recorded: e.recorded } : {}), type: e.type, label: e.type === 'decision' ? t(`evolution.decided_${e.decision.outcome}`) : t(`evolution.event_${e.type}`), summary: w.summary, ...(e.refers_to ? { refers_to: e.refers_to } : {}), ...(later.length ? { later_records: later.map((y) => y.id) } : {}),
      ...(e.proposals ? { proposals: e.proposals } : {}), ...(e.type === 'check' ? { check: { checked: w.checked, assumptions: w.assumptions, result: e.result, result_label: t(`evolution.check_${e.result}`), limits: w.limits } } : {}), ...(e.decision ? { decision: decision(c, x, e, w, later) } : {}), ...(e.links ? { links: e.links.map((l) => outside(c, l)) } : {}) };
  });
}

// Every field of docs/DECISION_TEMPLATE.md. Interest and independent review are two facts and stay two lines.
function decision(c, x, e, w, later) {
  const { t } = c.lang, d = e.decision, pick = (k, v) => ({ value: v, label: t(`evolution.${k}_${v}`) });
  const affects = [...new Set(x.fragments.map((f) => (f.language ? `${language(c, f.language).name}, ${f.edition}` : f.page ? language(c, c.lang.tag).path(f.page) : null)).filter(Boolean))];
  const chosen = c.order.filter((tag) => tag === c.lang.tag || c.others.some((l) => l.tag === tag)).flatMap((tag) => accepted(x, e, tag).map((p) => ({ id: p.id, language: tag, text: p.remove ? t('evolution.words_out') : p.text })));
  return { date: e.date, subject: w.subject, affects, options: w.options, outcome: pick('decided', d.outcome), ...(chosen.length ? { accepted_wording: chosen } : {}), reasons: w.reasons, objections: w.objections, discussion: [...new Set([x.discussion?.url, ...(e.links || []).filter((l) => l.role === 'discussion' || l.role === 'issue').map((l) => l.url)].filter(Boolean))], ...(x.first_revision_exception ? { first_revision_exception: true, release_evidence: (e.links || []).filter((l) => l.role === 'source' || l.role === 'pull_request').map((l) => outside(c, l)) } : {}),
    interest: pick('interest', d.interest), ...(w.connection ? { connection: w.connection } : {}), ...(d.disclosed_before ? { disclosed_before: pick('before', d.disclosed_before) } : {}), stepped_aside: pick('aside', d.stepped_aside), decided_by: pick('by', d.by), independent_review: pick('review', d.review),
    ...(d.by === 'keeper' && (x.about_keeper || d.interest === 'disclosed') ? { limits_of_the_keeper: t('evolution.keeper_limits') } : {}),
    challenge: challenge(c, x), revisit: w.revisit, later_notes: later.map((y) => ({ date: y.date, event: y.id })) };
}
const challenge = (c, x) => (x.discussion?.state === 'open' ? { where: c.lang.t('evolution.challenge_here'), url: x.discussion.url } : { where: c.lang.t('evolution.challenge_open_questions'), url: openQuestions(c) });

export function caseView(c, id) {
  const evo = c.evolution, x = evo.cases.find((y) => y.id === id), { t } = c.lang, w = x.told.get(c.lang.tag), s = caseState(c, x), mine = c.lang.tag;
  const fragments = [...x.fragments].sort((a, b) => Number(b.language === mine) - Number(a.language === mine)).map((f) => {
    if (f.page) return { id: f.id, page: link(c, mine, f.page) };
    const list = evo.releases.get(f.language), r = list.find((y) => y.edition === f.edition), l = language(c, f.language), base = { id: f.id, language: f.language, language_name: l.name, edition: f.edition, archived_url: link(c, f.language, archivePath(f.edition) + (f.paragraph ? `#${f.paragraph}` : '')) };
    if (!f.paragraph) return { ...base, whole_text: true, current_url: link(c, f.language, '/manifesto') };
    const ch = chapterOf(r.doc, f.paragraph), now = follow(list, f.edition, f.paragraph), current = c.currentOf(f.language), text = r.text.get(f.paragraph), live = now.filter((p) => current.text.has(p));
    return { ...base, chapter: ch ? { id: ch.id, title: chapterName(ch) } : null, paragraph: f.paragraph, quote: f.quote || text, ...(f.quote ? { start: f.start, end: f.end, paragraph_text: text } : {}), now: live.map((p) => ({ paragraph: p, url: link(c, f.language, `/manifesto#${p}`) })), ...(live.length === 1 && live[0] === f.paragraph ? {} : { became: live }), unchanged_now: live.length === 1 && (f.quote ? current.text.get(live[0]).includes(f.quote) : current.text.get(live[0]) === text) };
  });
  // Before a release: the present text and the proposals. After it: the two snapshots, and the wording that the decision accepted and the check found there.
  const order = (p) => x.events.findIndex((e) => e.proposals?.includes(p.same_as || p.id)), comparisons = fragments.filter((f) => f.paragraph).flatMap((f) => {
    const list = x.proposals.filter((p) => p.fragment === f.id), rel = (x.releases || []).filter((y) => y.tag === f.language && list.some((p) => y.wordings.includes(p.id))).at(-1), chosen = new Set([...(rel?.wordings || []), ...accepted(x, s.decided, f.language).map((p) => p.id)]), out = [];
    const planned = (some) => some.map((p) => ({ id: p.id, text: p.remove ? t('evolution.words_out') : p.text, ...(p.remove ? { remove: true } : {}), ...(p.refines ? { refines: p.refines } : {}), ...(chosen.has(p.id) ? { accepted: true } : {}), label: t(chosen.has(p.id) ? 'evolution.proposed_accepted' : p.refines ? 'evolution.proposed_refined' : list.length > 1 ? 'evolution.proposed_first' : 'evolution.proposed') }));
    if (rel) {
      const rs = evo.releases.get(f.language), ids = follow(rs.slice(0, rs.indexOf(rel.release) + 1), f.edition, f.paragraph), hit = list.find((p) => rel.wordings.includes(p.id)), whole = ids.map((p) => rel.release.text.get(p)).join('\n\n');
      out.push({ fragment: f.id, language: f.language, kind: 'released', edition_before: f.edition, edition_after: rel.release.edition, accepted_proposal: hit.id, before: { label: t('evolution.was'), text: f.quote }, after: { label: t('evolution.became'), text: f.paragraph_text ? (hit.remove ? t('evolution.words_out') : same(hit.text)) : whole || t('evolution.taken_out'), paragraphs: ids, url: link(c, f.language, archivePath(rel.release.edition) + (ids[0] ? `#${ids[0]}` : '')) }, proposals: planned(list) });
    }
    const wait = rel ? list.filter((p) => order(p) > x.events.findIndex((e) => e.id === rel.after)) : list;
    if (wait.length) out.push({ fragment: f.id, language: f.language, kind: 'proposed', edition_before: f.edition, before: { label: f.unchanged_now ? t('evolution.current_text') : t('evolution.text_in', { edition: f.edition }), text: f.quote }, proposals: planned(wait) });
    return out;
  });
  const stays = ['declined', 'postponed', 'accepted', 'open', 'closed'].includes(s.state) && BOOK_KINDS.includes(x.kind) ? t('evolution.text_stays') : null, o = x.origin || {};
  const origin = { ...(w.origin ? { how: w.origin } : {}), argument_by: { value: o.argument_by || 'undisclosed', label: t(`evolution.origin_${o.argument_by || 'undisclosed'}`) }, ...(o.credit ? { credit: o.credit } : {}), ...(o.posted_by ? { posted_by: { value: o.posted_by, label: t(`evolution.posted_${o.posted_by}`) } } : {}), ...(w.emerged ? { emerged: w.emerged } : {}) };
  const lacking = c.others.filter((l) => !x.told.has(l.tag)).map((l) => l.tag), events = timeline(c, x);
  return { schema_version: 1, ...(evo.training ? { fictional: true, notice: t('evolution.training') } : {}), id: x.id, language: mine, url: c.url(casePath(x.id)), title: w.title, kind: { value: x.kind, label: t(`evolution.kind_${x.kind}`) }, ...(x.about_keeper ? { about_keeper: true } : {}), state: { value: s.state, label: s.label }, result: s.result, ...(stays ? { text_in_force: stays } : {}), languages: s.languages, last_event: { date: events.at(-1).date, id: events.at(-1).id },
    origin, disputed: fragments, arguments: Object.fromEntries([['objection', w.objection], ['answer', w.answer], ['alternatives', w.alternatives], ['disagreement', w.disagreement]].filter(([, v]) => v)), comparisons, events, ...(w.still_open ? { still_open: w.still_open } : {}), ...(x.discussion ? { discussion: { url: x.discussion.url, state: x.discussion.state } } : {}), ...(x.first_revision_exception ? { first_revision_exception: true } : {}), challenge: challenge(c, x), related: (x.related || []).map((r) => evo.cases.find((y) => y.id === r)).filter((y) => y.told.has(mine)).map((y) => ({ id: y.id, title: y.told.get(mine).title, url: c.url(casePath(y.id)) })),
    other_languages: c.others.filter((l) => x.told.has(l.tag)).map((l) => ({ language: l.tag, url: link(c, l.tag, casePath(x.id)), json: link(c, l.tag, `${casePath(x.id)}.json`) })), ...(lacking.length ? { not_told_in: lacking } : {}), json: c.url(`${casePath(x.id)}.json`), data_notice: t('evolution.data_notice') };
}

// Everything about the section in one language: the edition, the editions, the cases and the dates.
export function indexView(c) {
  const evo = c.evolution, { t } = c.lang, mine = c.lang.tag, list = evo.releases.get(mine) || [], last = list.at(-1), here = Boolean(last && last.edition === c.doc.edition && last.content_sha256 === c.hash);
  const cases = evo.cases.filter((x) => x.told.has(mine)).map((x) => caseView(c, x.id)).sort((a, b) => (a.last_event.date < b.last_event.date ? 1 : a.last_event.date > b.last_event.date ? -1 : a.id < b.id ? -1 : 1));
  const places = new Map(), add = (id, x) => places.set(id, [...new Set([...(places.get(id) || []), x])]);
  for (const v of cases) for (const f of v.disputed) if (f.paragraph && counts(c, v, f)) for (const id of f.language === mine ? [f.paragraph, ...(f.became || [])] : [f.paragraph]) add(id, v.id);
  const sorted = [...places.keys()].sort((a, b) => place(c, list, a) - place(c, list, b));
  return { schema_version: 1, ...(evo.training ? { fictional: true, notice: t('evolution.training') } : {}), language: mine, url: c.url('/evolution'), title: t('evolution.title'),
    current: here ? { state: 'released', edition: last.edition, released_at: last.date, text: c.url('/manifesto'), markdown: c.url('/manifesto.md'), archived: c.url(archivePath(last.edition)) } : { state: 'draft', label: t('evolution.draft'), edition: c.doc.edition, released_at: null, text: c.url('/manifesto'), ...(last ? { last_release: { edition: last.edition, released_at: last.date, archived: c.url(archivePath(last.edition)) } } : {}) },
    answer: answer(c, cases, here, list), completeness: t('evolution.completeness'), data_notice: t('evolution.data_notice'),
    editions: [...list].reverse().map((r) => ({ edition: r.edition, language: mine, released_at: r.date, archived: c.url(archivePath(r.edition)), markdown: { url: c.url(`${archivePath(r.edition)}.md`), bytes: r.markdown.bytes, sha256: r.markdown.sha256 }, content_sha256: r.content_sha256, source: r.source, cases: r.cases.map((x) => x.id), ...(r.id_changes ? { id_changes: r.id_changes } : {}), ...(r.also_changed ? { also_changed: r.also_changed } : {}) })),
    cases: cases.map((v) => ({ id: v.id, title: v.title, kind: v.kind, state: v.state, result: v.result, last_event: v.last_event, places: placesOf(c, v), url: v.url, json: v.json })),
    paragraphs: sorted.map((id) => ({ paragraph: id, chapter: chapterFor(c, list, id)?.id ?? null, chapter_title: chapterFor(c, list, id) ? chapterName(chapterFor(c, list, id)) : null, cases: places.get(id) })),
    events: cases.flatMap((v) => v.events.map((e) => ({ date: e.date, case: v.id, event: e.id, sequence: e.sequence, type: e.type, label: e.label, summary: e.summary, title: v.title, url: `${v.url}#event-${e.id}` }))).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.case === b.case ? b.sequence - a.sequence : a.case < b.case ? -1 : 1)),
    ...(evo.cases.some((x) => !x.told.has(mine)) ? { only_in_other_languages: evo.cases.filter((x) => !x.told.has(mine)).map((x) => ({ id: x.id, languages: [...x.told.keys()].map((tag) => ({ language: tag, name: language(c, tag).name, url: link(c, tag, casePath(x.id)) })) })) } : {}),
    respond: respond(c), rules: c.url('/contributing'), who_decides: c.url('/governance') };
}
// A case about the thought of the book also concerns the same paragraph in the other languages. A correction to one translation does not.
const counts = (c, v, f) => f.language === c.lang.tag || (v.kind.value === 'original' && !v.disputed.some((y) => y.language === c.lang.tag && y.paragraph) && historyUnits(c.doc).some((u) => u.id === f.paragraph));
const chapterFor = (c, list, id) => chapterOf(c.doc, id) || [...list].reverse().map((r) => chapterOf(r.doc, id)).find(Boolean);
const place = (c, list, id) => { for (const d of [c.doc, ...[...list].reverse().map((r) => r.doc)]) { const i = historyUnits(d).findIndex((u) => u.id === id); if (i >= 0) return d === c.doc ? i : i + 0.5; } return 1e9; };
const placesOf = (c, v) => { const list = c.evolution.releases.get(c.lang.tag) || []; return [...new Set(v.disputed.filter((f) => f.paragraph && counts(c, v, f)).flatMap((f) => [f.chapter?.id, f.paragraph, ...(f.became || []), ...(f.became || []).map((id) => chapterFor(c, list, id)?.id)]).filter(Boolean))]; };
function answer(c, cases, here, list) {
  const { t, count } = c.lang; if (!list.length) return t('evolution.answer_closed'); const done = cases.filter((v) => v.languages.some((l) => l.language === c.lang.tag && l.edition)).length;
  if (!cases.length) return t('evolution.answer_none'); return list.length > 1 ? t('evolution.answer_changed', { records: count('record', cases.length), changed: count('record', done) }) : t('evolution.answer_records', { records: count('record', cases.length) });
}
export const respond = (c) => { const { gh } = c, { t } = c.lang, repo = gh.repository; return [['mistake', repo && `${repo}/issues/new/choose`], ['objection', gh.objections], ['counterexample', gh.counterexamples], ['research', gh.research_requests], ['alternative', gh.alternative_approaches], ['question', gh.open_questions]].map(([k, url]) => ({ kind: k, label: t(`evolution.way_${k}`), url: url || null })); };
// Paragraphs with a history, for the reader and the chapter pages: one record is opened at once, several as a list.
export function history(c) {
  const out = new Map(); if (!c.evolution.cases.length) return out; const v = indexView(c);
  for (const p of v.paragraphs) out.set(p.paragraph, { path: p.cases.length === 1 ? casePath(p.cases[0]) : `/evolution#at-${p.paragraph}`, label: c.lang.t('evolution.history_of', { id: p.paragraph }), text: c.lang.t('evolution.history') }); return out;
}
// Old addresses of paragraphs that were split, joined or taken out. Each stands where the text went on.
export function retired(c) {
  const list = c.evolution.releases.get(c.lang.tag) || [], have = new Set(units(c.doc).map((u) => u.id)), out = []; if (!list.length || list.at(-1).content_sha256 !== c.hash) return out;
  for (const r of list.slice(1)) for (const id of r.moved.keys()) if (!have.has(id) && !out.some((x) => x.id === id)) { const was = list[list.indexOf(r) - 1], ids = follow(list, was.edition, id); let at = ids[0]; if (!at) { const order = [...was.text.keys()]; at = order.slice(0, order.indexOf(id)).reverse().flatMap((p) => follow(list, was.edition, p)).find((p) => have.has(p)) || units(c.doc)[0].id; } out.push({ id, before: at, ids, edition: r.edition, was: was.edition }); }
  return out;
}
