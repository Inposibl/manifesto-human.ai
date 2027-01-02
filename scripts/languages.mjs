// The registry of languages. locales/registry.json names the languages that a release contains. Each language
// keeps its own record in locales/<tag>/language.json, with its dictionary, book, questions and documents.
// Nothing falls back to another language in silence: a missing text stops the build and is named by its path.
import { readFileSync, existsSync, readdirSync, lstatSync, realpathSync } from 'node:fs';
import { resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Names at the top of the site that a language cannot take as its address.
export const RESERVED = ['manifesto', 'agents', 'how-it-was-created', 'participate', 'contributing', 'governance', 'decision-template', 'rights', 'dependencies', 'support', 'evolution', 'downloads', 'assets', 'licences', 'llms', 'project', 'sitemap', 'index', '404', 'api', '_vercel', '.well-known'];
const SHARED = /^\/(assets|licences)\//;

export class LanguageError extends Error {
  constructor(problems) { super(problems.join('\n')); this.problems = problems; }
}
const stop = (...problems) => { throw new LanguageError(problems.flat()); };
const json = (file, name) => { let t; try { t = readFileSync(file, 'utf8'); } catch { stop(`${name} is missing.`); } try { return JSON.parse(t); } catch (e) { stop(`${name} is not valid JSON: ${e.message}`); } };

// A tag such as "ja", "pt-BR" or "zh-Hant-TW", in its usual spelling. Anything else never becomes a path.
export function checkTag(tag, name = 'The registry') {
  let ok; try { ok = typeof tag === 'string' && /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|\d{3}))?$/.test(tag) && Intl.getCanonicalLocales(tag)[0] === tag; } catch { ok = false; }
  if (!ok) stop(`${name}: "${String(tag).slice(0, 40)}" is not a BCP 47 language tag in its usual spelling.`);
  return tag;
}
// A file of a language stays inside the project, also when a link on the disk points elsewhere.
const within = (base, rel, what) => {
  if (typeof rel !== 'string' || !rel || rel.includes('\\') || rel.startsWith('/') || rel.split('/').includes('..')) stop(`${what}: "${rel}" is not a path inside the project.`);
  const full = resolve(base, rel);
  if (existsSync(full) && !realpathSync(full).startsWith(realpathSync(base) + sep)) stop(`${what}: "${rel}" leads outside the project.`);
  return full;
};

// --- Dictionary
const leaves = (o, path = '') => (o && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k)) : [[path, o]]);
const merge = (a, b) => { const out = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' ? merge(out[k], v) : v; return out; };
const holes = (s) => [...new Set([...String(s).matchAll(/\{([a-z_]+|\/[^}]*)\}/g)].map((m) => m[1]))].sort().join(' ');
const PLURALS = new Set(['units']);
// Only these may be empty, because the same text then comes from the shared settings.
const MAY_BE_NULL = /^(licences\.applies\.|licences\.support_files$|support\.notes\.)/;

// Compares a dictionary with the one of the default language: same keys, same places for values, nothing empty.
export function dictionaryProblems(want, got, where, plurals = ['one', 'other']) {
  const problems = [], a = new Map(leaves(want)), b = new Map(leaves(got));
  const unit = (k) => PLURALS.has(k.split('.')[0]);
  for (const [k, v] of a) {
    if (/^sample(_prompts)?\.|^book\.sample$/.test(k) || unit(k)) continue; // only the default language shows the sample text
    if (!b.has(k)) problems.push(`${where}: the text "${k}" is missing.`);
    else if (b.get(k) === null ? !(MAY_BE_NULL.test(k) && v === null) : typeof b.get(k) !== 'string' || !b.get(k).trim()) problems.push(`${where}: the text "${k}" is empty.`);
    else if (v !== null && holes(v) !== holes(b.get(k))) problems.push(`${where}: the text "${k}" has the places {${holes(b.get(k))}}, expected {${holes(v)}}.`);
  }
  for (const k of b.keys()) if (!a.has(k) && !unit(k)) problems.push(`${where}: the text "${k}" is not known to the site.`);
  for (const u of Object.keys(want.units || {})) for (const form of plurals) if (!got.units?.[u]?.[form]?.includes('{n}')) problems.push(`${where}: the text "units.${u}.${form}" is missing.`);
  return problems;
}

// --- Browser code
// The scripts in src/ take their words from the dictionary when the site is built: t('key') becomes a string and
// t('key', { name: value }) a template. p('/x') becomes the address in this language, and own() a prefix for what
// a visitor's browser keeps for this language alone. The published scripts hold no dictionary and load nothing.
const quoted = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const inTemplate = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${').replace(/\n/g, '\\n');
function closing(s, i, open, close) {
  let depth = 0, q = null;
  for (let k = i; k < s.length; k++) {
    if (q) { if (s[k] === '\\') k++; else if (s[k] === q) q = null; continue; }
    if (`'"\``.includes(s[k])) q = s[k];
    else if (s[k] === open) depth++;
    else if (s[k] === close && !--depth) return k;
  }
  return -1;
}
const pairs = (s) => { const out = []; let depth = 0, from = 0; for (let k = 0; k <= s.length; k++) { if ('([{'.includes(s[k] || ' ')) depth++; if (')]}'.includes(s[k] || ' ')) depth--; if (k === s.length || (s[k] === ',' && !depth)) { const m = /^\s*(\w+)(?:\s*:\s*([\s\S]+?))?\s*$/.exec(s.slice(from, k)); if (m) out.push([m[1], m[2] || m[1]]); from = k + 1; } } return Object.fromEntries(out); };
export function compile(source, lang, file = 'script') {
  let out = '', i = 0;
  const re = /\bt\('([\w.]+)'/g, s = source.replace(/^import \{ t \} from '\.\/text\.js';\n/m, '').replace(/\$\{p\('([^']*)'\)\}/g, (_, x) => lang.path(x)).replace(/\$\{own\(\)\}/g, lang.own).replaceAll('\\(optional\\)', lang.t('forms.optional').replace(/[()]/g, '\\$&')).replaceAll('(optional)', lang.t('forms.optional'));
  for (let m; (m = re.exec(s));) {
    const end = closing(s, m.index + 1, '(', ')'), rest = s.slice(re.lastIndex, end).trim(), text = lang.raw(m[1]);
    if (end < 0 || typeof text !== 'string') throw new Error(`${file}: cannot fill in t('${m[1]}').`);
    let made;
    if (!rest) made = quoted(text);
    else {
      const values = pairs(rest.replace(/^,\s*\{/, '').replace(/\}$/, '')), names = holes(text).split(' ').filter(Boolean);
      for (const n of names) if (!(n in values)) throw new Error(`${file}: t('${m[1]}') has no value for {${n}}.`);
      const only = /^\{(\w+)\}$/.exec(text), put = (n) => compile(values[n], lang, file);
      made = only ? put(only[1]) : `\`${text.split(/\{(\w+)\}/).map((x, k) => (k % 2 ? `\${${put(x)}}` : inTemplate(x))).join('')}\``;
    }
    out += s.slice(i, m.index) + made; i = end + 1; re.lastIndex = i;
  }
  return out + s.slice(i);
}

// --- One language
function language(dir, tag, seen = []) {
  const name = `locales/${tag}/language.json`, rec = json(`${dir}/${tag}/language.json`, name), bad = [];
  if (rec.tag !== tag) bad.push(`${name}: the tag is "${rec.tag}", but the folder is "${tag}".`);
  for (const k of ['name', 'short', 'numbers', 'book', 'questions', 'signature', 'social_card']) if (typeof rec[k] !== 'string' || !rec[k].trim()) bad.push(`${name}: "${k}" is missing.`);
  if (!['ltr', 'rtl'].includes(rec.dir)) bad.push(`${name}: "dir" has to be "ltr" or "rtl".`);
  if (!['approved', 'local'].includes(rec.availability)) bad.push(`${name}: "availability" has to be "approved" or "local".`);
  if (!['spaces', 'segments'].includes(rec.word_count)) bad.push(`${name}: "word_count" has to be "spaces" or "segments".`);
  if (rec.prefix !== '' && !/^\/[a-z0-9]+(-[a-z0-9]+)*$/.test(rec.prefix || 'x')) bad.push(`${name}: the address prefix "${rec.prefix}" is not allowed.`);
  if (RESERVED.includes((rec.prefix || '').slice(1))) bad.push(`${name}: the address prefix "${rec.prefix}" belongs to a page of the site.`);
  for (const k of ['html', 'markdown']) if (!/^[a-z0-9-]+\.(html|md)$/.test(rec.downloads?.[k] || '')) bad.push(`${name}: "downloads.${k}" is not a file name.`);
  if (!Array.isArray(rec.dictionary) || !rec.dictionary.length) bad.push(`${name}: "dictionary" lists no files.`);
  if (!Array.isArray(rec.import?.months) || rec.import.months.length !== 12 || ['contents', 'back', 'date'].some((k) => !rec.import[k])) bad.push(`${name}: "import" needs "contents", "back", "date" and twelve "months".`);
  // How the contents join the label of a part and its title. Only punctuation and spaces: ". " by default, U+3000 for Chinese.
  if (rec.import?.part_separator !== undefined && (typeof rec.import.part_separator !== 'string' || !rec.import.part_separator.length || /[\p{L}\p{N}]/u.test(rec.import.part_separator))) bad.push(`${name}: "import.part_separator" has to be punctuation or a space, such as ". " or "　".`);
  // The date pattern names its three places exactly: a typo such as {Year} would otherwise lose the date in silence.
  const places = [...String(rec.import?.date || '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  if (rec.import?.date && (places.length !== 3 || new Set(places).size !== 3 || places.some((k) => !['day', 'month', 'year'].includes(k)))) bad.push(`${name}: "import.date" has to name {day}, {month} and {year} once each, such as "{day} de {month} de {year}".`);
  let plurals = ['one', 'other'];
  try { plurals = new Intl.PluralRules(checkTag(rec.numbers)).resolvedOptions().pluralCategories; } catch { bad.push(`${name}: "numbers" is not a known language.`); }
  if (bad.length) stop(bad);
  let dict = {};
  // A regional language may start from the texts of its own base language, for example pt-BR from pt. Never from another one.
  if (rec.extends) {
    if (seen.includes(rec.extends) || rec.extends === tag) stop(`${name}: the languages ${[...seen, tag, rec.extends].join(' → ')} extend one another in a circle.`);
    if (checkTag(rec.extends, name).split('-')[0] !== tag.split('-')[0]) stop(`${name}: "${tag}" cannot take its texts from "${rec.extends}", which is another language.`);
    dict = language(dir, rec.extends, [...seen, tag]).dict;
  }
  for (const f of rec.dictionary) { const own = json(within(`${dir}/${tag}`, f, name), `locales/${tag}/${f}`); for (const k of Object.keys(own)) if (!rec.extends && k in dict) stop(`locales/${tag}/${f}: the group "${k}" is already in another file.`); dict = merge(dict, own); }
  return { ...rec, dict, plurals };
}

function speak(rec, isDefault) {
  const where = `locales/${rec.tag}`, prefix = rec.prefix;
  const raw = (key) => { const v = key.split('.').reduce((o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined), rec.dict); if (v === undefined) throw new Error(`${where}: the text "${key}" is missing.`); return v; };
  const path = (p) => (SHARED.test(p) || !prefix ? p : p === '/' ? prefix : p.startsWith('/#') ? prefix + p.slice(1) : prefix + p);
  // Values are put in once. A value that looks like a place for another value stays as it is, so there are no circles.
  const fill = (s, vars, key) => s.replace(/\{([a-z_]+|\/[^}]*)\}/g, (all, k) => { if (k[0] === '/') return path(k); if (!(k in vars)) throw new Error(`${where}: the text "${key}" has no value for ${all}.`); return vars[k]; });
  const t = (key, vars = {}) => { const v = raw(key); if (v === null || typeof v === 'string') return v && fill(v, vars, key); if (Array.isArray(v)) return v.map((x) => fill(x, vars, key)); throw new Error(`${where}: "${key}" is a group of texts, not a text.`); };
  const n = (x) => x.toLocaleString(rec.numbers), rules = new Intl.PluralRules(rec.numbers);
  const count = (unit, x) => { const forms = raw(`units.${unit}`), f = forms[rules.select(x)] ?? forms.other; if (!f) throw new Error(`${where}: the text "units.${unit}.${rules.select(x)}" is missing.`); return f.replace('{n}', n(x)); };
  return { ...rec, isDefault, raw, t, n, count, path, own: isDefault ? '' : `${rec.tag}-` };
}

// dir is the folder with the registry. check(tag) is called for every language that the build is going to show.
export function registry(dir = `${root}/locales`) {
  const reg = json(`${dir}/registry.json`, 'locales/registry.json');
  if (!Array.isArray(reg.published)) stop('locales/registry.json: "published" has to be a list of language tags.');
  for (const t of [reg.default, ...reg.published]) checkTag(t, 'locales/registry.json');
  if (new Set(reg.published).size !== reg.published.length) stop('locales/registry.json: a language is listed twice under "published".');
  if (!reg.published.includes(reg.default)) stop(`locales/registry.json: the default language "${reg.default}" is not published.`);
  const folders = readdirSync(dir).filter((f) => lstatSync(`${dir}/${f}`).isDirectory()).sort();
  for (const f of folders) checkTag(f, `locales/${f}`);
  for (const t of reg.published) if (!folders.includes(t)) stop(`locales/registry.json: "${t}" is published, but locales/${t}/ is missing. A published language is never left out in silence.`);
  const all = new Map(folders.map((f) => [f, language(dir, f)])), base = all.get(reg.default), bad = [];
  if (base.prefix !== '') bad.push(`locales/${reg.default}/language.json: the default language has no address prefix.`);
  for (const key of ['prefix', 'name', 'short']) { const seen = new Map(); for (const l of all.values()) { const v = l[key].toLowerCase(); if (seen.has(v)) bad.push(`locales/${l.tag}/language.json: "${key}" is the same as in locales/${seen.get(v)}/: "${l[key]}".`); seen.set(v, l.tag); } }
  if (bad.length) stop(bad);
  return { default: reg.default, published: reg.published, tags: [reg.default, ...folders.filter((f) => f !== reg.default)],
    problems: (tag) => (tag === reg.default ? [] : dictionaryProblems(base.dict, all.get(tag).dict, `locales/${tag}`, all.get(tag).plurals)),
    get: (tag) => { if (!all.has(tag)) stop(`There is no language "${String(tag).slice(0, 40)}" in locales/.`); return speak(all.get(tag), tag === reg.default); } };
}
export const file = (base, rel) => within(base, rel, 'Language file');
