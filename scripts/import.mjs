// npm run import -- path/to/edition.html --edition 1.0 [--date YYYY-MM-DD] [--approved] [--accept-changes] [--after questions.json]
// npm run import -- path/to/book.html --lang xx --edition 1.0 --after questions.json --map source-map.json
// A further language keeps its approval and its date in its release record, so --approved and --date are refused there.
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseManuscript, units, plain, same, sha256, stats, ImportError } from './model.mjs';
import { isBeta, adaptBeta } from './adapt.mjs';
import { checkMap } from './map.mjs';
import { root, registry, checkTag } from './languages.mjs';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
const has = (n) => args.includes(n);
const file = args[0]?.startsWith('--') ? null : args[0];
const edition = opt('--edition'), date = opt('--date'), locales = resolve(opt('--locales') || `${root}/locales`);
const stop = (msg) => { console.error(`Import stopped. Nothing was changed.\n${msg}`); process.exit(1); };

if (!file || !edition) stop('Usage: npm run import -- file.html --edition 1.0 [--date YYYY-MM-DD] [--approved] [--accept-changes]');
let lang; try { const reg = registry(locales); lang = reg.get(opt('--lang') ? checkTag(opt('--lang'), '--lang') : reg.default); } catch (e) { stop(e.message); }
const out = resolve(opt('--out') || (lang.isDefault ? `${root}/${lang.book}` : `${locales}/${lang.tag}/${lang.book}`));
if (!lang.isDefault && (date || has('--approved'))) stop(`The approval and the date of "${lang.tag}" belong to ${lang.release}, not to the import.`);
if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) stop('--date must look like 2027-03-01');

const words = (s) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const likeness = (a, b) => { const x = words(a), y = words(b); const n = [...x].filter((w) => y.has(w)).length; return n / Math.max(1, Math.min(x.size, y.size)); };

try {
  const raw = readFileSync(file);
  let html;
  try { html = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { stop('The file is not valid UTF-8.'); }
  // A language whose source lacks the questions after reading gets them from a separate file, once.
  const given = opt('--after') ? JSON.parse(readFileSync(opt('--after'), 'utf8')) : null, added = Array.isArray(given) ? { title: lang.import.after_title, questions: given.map((q) => ({ id: q.id, text: q[lang.tag] })) } : null;
  if (added && !added.title) stop(`locales/${lang.tag}/language.json: "import.after_title" is missing.`);
  const beta = isBeta(html) ? adaptBeta(html, lang.import, { strict: !lang.isDefault, added }) : null, parsed = parseManuscript(beta ? beta.article : html);
  const model = beta ? beta.finish(parsed.model) : parsed.model, warnings = [...parsed.warnings, ...(beta ? beta.notes : [])];
  if (given && !added) {
    // The file holds what the source already has: the title and the questions, each named in the language being imported under its own tag
    // (q.en for English, q["zh-Hans"] for zh-Hans). A text in another language is never taken in its place.
    const want = given, got = model.after, list = Array.isArray(want?.questions) ? want.questions : [];
    const differ = (why) => stop(`The questions after reading differ from the file given with --after. ${why}`);
    if (!got) differ('The source has no questions after reading.');
    if (typeof want?.title !== 'string' || !list.length) differ('The file has no title or no list of questions.');
    const ids = list.map((q) => q?.id);
    if (ids.some((id) => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) differ('Every question needs one id, and no id twice.');
    for (const q of list) if (typeof q[lang.tag] !== 'string' || !q[lang.tag].trim()) {
      const keys = Object.keys(q).filter((k) => k !== 'id');
      differ(`Question "${q.id}" has no text for "${lang.tag}"${keys.length ? ` (the file has ${keys.map((k) => `"${k}"`).join(', ')} instead)` : ''}. Nothing is taken from another language.`);
    }
    if (got.title !== want.title) differ(`The source calls them "${got.title}", the file "${want.title}".`);
    if (JSON.stringify(got.units.map((u) => [u.id, plain(u.inline)])) !== JSON.stringify(list.map((q) => [q.id, q[lang.tag]]))) differ('The ids, their order or the texts are not the same.');
  }
  if (model.language !== lang.tag) stop(`Expected <html lang="${lang.tag}">, found "${model.language}".`);
  if (opt('--map')) { const wrong = checkMap(JSON.parse(readFileSync(opt('--map'), 'utf8')), model, sha256(raw), lang.import.part_separator); if (wrong.length) stop(wrong.join('\n')); }
  if (has('--approved') && model.sample) stop('A file marked as sample text cannot be approved.');

  let retired = [];
  if (existsSync(out)) {
    const old = JSON.parse(readFileSync(out, 'utf8'));
    const was = new Map(units(old).map((u) => [u.id, same(plain(u.inline))]));
    const now = new Map(units(model).map((u) => [u.id, same(plain(u.inline))]));
    const gone = [...was.keys()].filter((i) => !now.has(i)), added = [...now.keys()].filter((i) => !was.has(i));
    const edited = [...now.keys()].filter((i) => was.has(i) && was.get(i) !== now.get(i));
    const reused = [...edited.filter((i) => likeness(was.get(i), now.get(i)) < 0.5), ...added.filter((i) => (old.retired_ids || []).includes(i))];
    console.log(`Compared with the previous import: added ${added.join(', ') || 'none'}; edited ${edited.join(', ') || 'none'}; removed ${gone.join(', ') || 'none'}.`);
    if (reused.length && !has('--accept-changes')) stop(`These ids now point to different text: ${reused.join(', ')}.\nGive the new paragraphs new ids, or confirm with --accept-changes.`);
    retired = [...new Set([...(old.retired_ids || []), ...gone])].filter((i) => !now.has(i)).sort();
  }
  const record = { schema_version: 1, edition, released_at: date, approved: has('--approved'), source_sha256: sha256(raw), retired_ids: retired, ...model };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(`${out}.tmp`, JSON.stringify(record, null, 1) + '\n');
  renameSync(`${out}.tmp`, out);
  for (const w of warnings) console.warn(`Note: ${w}`);
  const s = stats(model, lang); // counted as the language writes: by spaces or by segments
  console.log(`Imported "${model.title}": ${s.chapters} chapters, ${s.paragraphs} paragraphs, ${s.words} words, ${model.notes.length} notes. Approved: ${record.approved ? 'yes' : 'no'}.`);
} catch (e) {
  if (e instanceof ImportError) stop(e.problems.join('\n'));
  stop(e.message);
}
