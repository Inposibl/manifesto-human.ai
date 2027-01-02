// npm run languages         lists the languages and says what each one still needs before it can be released
import { load, context, questionsHash } from './inputs.mjs';
import { registry } from './languages.mjs';
import { sha256, plain } from './model.mjs';

try {
  const args = process.argv.slice(2), at = args.indexOf('--locales'), reg = registry(at < 0 ? undefined : args[at + 1]), more = reg.tags.filter((t) => !reg.published.includes(t));
  const input = await load([...args, ...(more.length ? ['--local', more.join(',')] : [])]);
  for (const b of input.books.values()) {
    const c = context(input, b.tag, false), r = b.release, yes = (x) => x?.edition === b.doc.edition && x?.sha256 === b.hash;
    console.log(`\n${b.tag}  ${b.lang.name}  ${b.lang.path('/')}  ${b.lang.dir}  ${reg.published.includes(b.tag) ? 'published' : 'not published'}`);
    console.log(`  edition ${b.doc.edition}, ${c.stats.paragraphs} paragraphs, ${c.stats.words} words\n  content   ${b.hash}`);
    const qHash = questionsHash(b.questions, b.doc);
    const after = b.doc.after;
    const afterHash = sha256(JSON.stringify(after ? [after.title, after.units.map((u) => [u.id, plain(u.inline)])] : null));
    console.log('  questions ' + qHash + '  ' + (c.passage(b.questions[0]) ? 'checked' : 'not checked'));
    console.log('  after-reading ' + afterHash + '  (included in content)');
    if (b.lang.isDefault) { console.log(`  approval  ${r.text.sha256 === b.hash ? 'for this content' : 'FOR OTHER CONTENT'}`); continue; }
    for (const [name, good] of [['availability "approved"', b.lang.availability === 'approved'], ['text approved for this content', r.text?.approved && yes(r.text)], ['rights confirmed for this content', r.rights?.confirmed && yes(r.rights)], ['release date', Boolean(r.released_at)], ['listed under "published" in locales/registry.json', reg.published.includes(b.tag)]]) console.log(`  ${good ? '[x]' : '[ ]'} ${name}`);
  }
} catch (e) { console.error((e.problems || [e.message]).join('\n')); process.exit(1); }
