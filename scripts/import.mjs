// npm run import -- path/to/edition.html --edition 1.0 [--date YYYY-MM-DD] [--approved] [--accept-changes] [--after questions.json]
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseManuscript, units, plain, same, sha256, stats, ImportError } from './model.mjs';
import { isBeta, adaptBeta } from './adapt.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1]; };
const has = (n) => args.includes(n);
const file = args[0]?.startsWith('--') ? null : args[0];
const out = resolve(opt('--out') || `${root}/manifesto/manifesto.json`);
const edition = opt('--edition'), date = opt('--date');
const stop = (msg) => { console.error(`Import stopped. Nothing was changed.\n${msg}`); process.exit(1); };

if (!file || !edition) stop('Usage: npm run import -- file.html --edition 1.0 [--date YYYY-MM-DD] [--approved] [--accept-changes]');
if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) stop('--date must look like 2027-03-01');

const words = (s) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const likeness = (a, b) => { const x = words(a), y = words(b); const n = [...x].filter((w) => y.has(w)).length; return n / Math.max(1, Math.min(x.size, y.size)); };

try {
  const raw = readFileSync(file);
  let html;
  try { html = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { stop('The file is not valid UTF-8.'); }
  const beta = isBeta(html) ? adaptBeta(html) : null, parsed = parseManuscript(beta ? beta.article : html);
  const model = beta ? beta.finish(parsed.model) : parsed.model, warnings = [...parsed.warnings, ...(beta ? beta.notes : [])];
  if (opt('--after')) {
    const want = JSON.parse(readFileSync(opt('--after'), 'utf8')), got = model.after;
    if (!got || got.title !== want.title || JSON.stringify(got.units.map((u) => [u.id, plain(u.inline)])) !== JSON.stringify(want.questions.map((q) => [q.id, q.en]))) stop('The questions after reading differ from the file given with --after.');
  }
  if (model.language !== 'en') stop(`Expected <html lang="en">, found "${model.language}".`);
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
  const s = stats(model);
  console.log(`Imported "${model.title}": ${s.chapters} chapters, ${s.paragraphs} paragraphs, ${s.words} words, ${model.notes.length} notes. Approved: ${record.approved ? 'yes' : 'no'}.`);
} catch (e) {
  if (e instanceof ImportError) stop(e.problems.join('\n'));
  stop(e.message);
}
