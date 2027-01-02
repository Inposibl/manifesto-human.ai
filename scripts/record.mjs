// npm run evolution                                   checks the records about changes and lists them
// npm run evolution -- snapshot en [--source <url>]   keeps the text of the present edition of a language and records its release
// npm run evolution -- links                         writes the rules for old links with an edition into vercel.json, for every language here
// The second command writes only below docs/evolution/ or locales/<tag>/evolution/. It publishes nothing and approves nothing:
// it refuses a text that is not approved for release and dated.
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { load, context, option } from './inputs.mjs';
import { registry, root, checkTag, LanguageError } from './languages.mjs';
import { evolution, caseState, editionRedirects } from './evolution.mjs';
import { toMarkdown, sha256, historyUnits, plain, same } from './model.mjs';

const args = process.argv.slice(2), at = args.indexOf('--locales'), stop = (list) => { console.error(`Stopped. Nothing was recorded.\n${list.map((x) => `- ${x}`).join('\n')}`); process.exit(1); };
const command = args[0]?.startsWith('--') ? null : args[0], reg = (() => { try { return registry(at < 0 ? undefined : args[at + 1]); } catch (e) { return stop(e.problems || [e.message]); } })();
try {
  if (command && !['snapshot', 'links'].includes(command)) stop([`"${command}" is not known. There are "snapshot <language>" and "links".`]);
  if (command === 'snapshot') for (const tag of String(args[1] || '').split(',')) {
    checkTag(tag, 'snapshot'); reg.get(tag); const flags = args.slice(2).filter((x, i, l) => x !== '--source' && l[i - 1] !== '--source');
    const input = await load([...flags, '--languages', [...new Set([...reg.published, tag])].join(',')]), b = input.books.get(tag), d = b.doc, r = b.release, home = b.lang.isDefault;
    const good = (x) => x?.edition === d.edition && x?.sha256 === b.hash, ready = d.approved && /^\d{4}-\d{2}-\d{2}$/.test(d.released_at || '') && (home ? good(r.text) && input.cfg.rights_confirmed_for_edition === d.edition : good(r.text) && r.rights?.confirmed && good(r.rights));
    if (!ready) stop([`Edition ${d.edition} in "${tag}" is not approved and dated. Only a released text is recorded.`]);
    const dir = home ? option(args, '--evolution', `${root}/docs/evolution`) : `${b.base}/evolution`, file = `${dir}/registry.json`, all = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { schema_version: 1, language: tag, releases: [] }, before = all.releases.at(-1);
    if (all.releases.some((x) => x.edition === d.edition)) stop([`Edition ${d.edition} in "${tag}" is already recorded. A recorded edition never changes.`]);
    if (before) { const was = JSON.parse(readFileSync(`${dir}/${before.book.file}`, 'utf8')), map = (x) => new Map(historyUnits(x).map((u) => [u.id, same(plain(u.inline))])), [A, B] = [map(was), map(d)], list = (x) => x.join(', ') || 'none'; console.log(`Compared with ${before.edition}:\n  changed ${list([...B.keys()].filter((i) => A.has(i) && A.get(i) !== B.get(i)))}\n  gone    ${list([...A.keys()].filter((i) => !B.has(i)))}\n  new     ${list([...B.keys()].filter((i) => !A.has(i)))}\nFill in "cases", "id_changes" and "also_changed" in ${file}, then run npm run evolution.`); }
    const c = context(input, tag, true), book = readFileSync(b.at(b.lang.book)), md = Buffer.from(toMarkdown(d, { lang: b.lang, edition: d.edition, released_at: d.released_at, status: c.status.toLowerCase(), rights: c.rights.line || c.rights.missing, note: all.fictional && b.lang.t('evolution.training'), link: (id) => c.url(`/manifesto#${id}`) }));
    const keep = (ext, bytes) => { const rel = `snapshots/${d.edition}.${ext}`; if (existsSync(`${dir}/${rel}`) && !readFileSync(`${dir}/${rel}`).equals(bytes)) stop([`${dir}/${rel} already holds another text.`]); mkdirSync(`${dir}/snapshots`, { recursive: true }); writeFileSync(`${dir}/${rel}`, bytes); return { file: rel, bytes: bytes.length, sha256: sha256(bytes) }; };
    all.releases.push({ edition: d.edition, language: tag, date: d.released_at, source: { url: args.includes('--source') ? args[args.indexOf('--source') + 1] : c.url('/manifesto'), confirmed_by: 'The approval and the date in the files of the project' }, book: keep('json', book), content_sha256: b.hash, markdown: keep('md', md), cases: [] });
    writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`); console.log(`Recorded ${tag} ${d.edition}, ${d.released_at}: ${file}`);
  } else {
    const more = reg.tags.filter((t) => !reg.published.includes(t) && (command === 'links' || existsSync(`${at < 0 ? `${root}/locales` : args[at + 1]}/${t}/evolution`))), input = await load([...args, ...(more.length ? ['--local', more.join(',')] : [])]);
    const evo = input.evolution = evolution(input); if (evo.problems.length) { console.error(evo.problems.map((x) => `- ${x}`).join('\n')); process.exit(1); }
    if (command === 'links') {
      const file = option(args, '--vercel', `${root}/vercel.json`), text = readFileSync(file, 'utf8'), old = JSON.parse(text), rules = [...evo.releases].flatMap(([tag, list]) => editionRedirects(reg.get(tag), list, input.books.get(tag).doc.edition)), own = new Set(rules.map((r) => r.source)), all = [...(old.redirects || []).filter((r) => !(own.has(r.source) && r.has?.some((h) => h.key === 'edition'))), ...rules];
      // The file keeps its layout, with one rule in a line.
      const line = `  "redirects": [\n${all.map((r) => `    ${JSON.stringify(r, null, 1).replace(/\n\s*/g, ' ')}`).join(',\n')}\n  ],\n`, bare = text.replace(/^  "redirects": \[\n[\s\S]*?^  \],\n/m, ''), next = bare.replace(/^  "headers": /m, (x) => line + x), fits = (s) => { try { return JSON.stringify(JSON.parse(s).redirects) === JSON.stringify(all); } catch { return false; } };
      writeFileSync(file, fits(next) ? next : `${JSON.stringify({ ...old, redirects: all }, null, 2)}\n`); console.log(`${file}: ${rules.length} rules for links with an edition`); process.exit(0);
    }
    for (const [tag, list] of evo.releases) { const c = context(input, tag, false); console.log(`\n${tag}  ${list.map((r) => `${r.edition} (${r.date})`).join(', ') || 'no release recorded'}${evo.training ? '  FICTIONAL EXAMPLE' : ''}`); const own = evo.cases.filter((x) => x.told.has(tag)); if (!own.length) console.log('  no cases'); for (const x of own) console.log(`  ${x.id}  ${caseState(c, x).state}`); }
  }
} catch (e) { if (e instanceof LanguageError || e.problems) stop(e.problems); throw e; }
