import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { root, temp, read, write, run, sample, longText, blankQuestions, blankConfig, runReal, betaBook } from './helpers.mjs';
import { readHtml, readMarkdown, sha256, units, plain } from '../scripts/model.mjs';

const dir = temp(), out = `${dir}/m.json`;
const imp = (html, ...more) => run('import.mjs', [write(`${dir}/in.html`, html), '--edition', 't1', '--out', out, ...more]);
const sub = (a, b) => { assert.ok(sample.includes(a)); return sample.replace(a, b); };

test('import keeps the working edition when the new file is broken', () => {
  assert.equal(imp(sample).code, 0);
  const before = read(out);
  const cases = [
    [sub('<p id="p1-2">', '<script>alert(1)</script><p id="p1-2">'), /<script> unknown block/],
    [sub('<em>waxed</em>', '<script>alert(1)</script>'), /<script> unknown element inside text/],
    [sub('<p id="p1-2">', '<p id="p1-2" onclick="x()">'), /attribute "onclick"/],
    [sub('href="#p1-4"', 'href="#p9-9"'), /missing id "p9-9"/],
    [sub('href="#p1-4"', 'href="javascript:x()"'), /must be an internal/],
    [sub('id="p1-2"', 'id="p1-1"'), /duplicate id "p1-1"/],
    [sub('<p id="p1-2">', '<p>'), /paragraph has no id/],
    [sub('<p id="p1-2">', '<table><tr><td>x</td></tr></table><p id="p1-2">'), /<table> unknown block/],
    [sub('<p id="p1-2">', 'loose words <p id="p1-2">'), /text outside a paragraph: "loose words/],
    [sub('<section class="notes">', '<section class="chapter" id="ch3"><h2>Empty</h2></section><section class="notes">'), /chapter "ch3" is empty/],
    [sub('<article data-manifesto>', '<article>'), /exactly one <article data-manifesto>/],
  ];
  for (const [html, why] of cases) {
    const r = imp(html);
    assert.equal(r.code, 1); assert.match(r.text, why); assert.match(r.text, /line \d+|exactly one/);
    assert.equal(read(out), before);
  }
});

test('a second version reports what changed and never reuses an id silently', () => {
  const added = imp(sub('<p id="p1-3">', '<p id="p1-2a">A new paragraph in the second version.</p><p id="p1-3">'));
  assert.equal(added.code, 0); assert.match(added.text, /added p1-2a; edited none; removed none/);
  const before = read(out);
  const moved = imp(sub('<p id="p1-4">She keeps the old figures and writes the correction beside them, so that anyone can see <strong>what changed and when</strong>.</p>', '<p id="p1-4">Completely unrelated words about mountains, goats, cheese.</p>'));
  assert.equal(moved.code, 1); assert.match(moved.text, /now point to different text: p1-4/); assert.equal(read(out), before);
  assert.equal(imp(sample).code, 0);
  assert.deepEqual(JSON.parse(read(out)).retired_ids, ['p1-2a']);
  const back = imp(sub('<p id="p1-3">', '<p id="p1-2a">Another thing.</p><p id="p1-3">'));
  assert.equal(back.code, 1); assert.match(back.text, /p1-2a/);
});

test('text outside the manuscript is reported, not lost silently', () => {
  const r = imp(sub('<article data-manifesto>', '<nav>Old menu</nav><article data-manifesto>'));
  assert.equal(r.code, 0); assert.match(r.text, /not imported: "Old menu"/);
});

test('the same source gives the same bytes', () => {
  for (const d of ['a', 'b']) assert.equal(run('build.mjs', ['--out', `${dir}/${d}`]).code, 0);
  for (const f of ['manifesto.md', 'downloads/manifesto.html', 'project.json', 'manifesto/index.html']) assert.equal(sha256(read(`${dir}/a/${f}`)), sha256(read(`${dir}/b/${f}`)));
});

test('a long text survives in every format, down to the last line', () => {
  const big = `${dir}/big.json`;
  assert.equal(run('import.mjs', [write(`${dir}/big.html`, longText()), '--edition', 'long', '--out', big]).code, 0);
  assert.equal(run('build.mjs', ['--manuscript', big, '--out', `${dir}/big`]).code, 0);
  const web = readHtml(read(`${dir}/big/manifesto/index.html`));
  assert.equal(web.length, 30 * 41 + 2);
  assert.deepEqual(web.at(-1), ['sig-1', 'The very last line.']);
  assert.deepEqual(web.at(-2), ['n1', 'Last note: “é, ß, Ω” & 1 < 2.']);
  assert.deepEqual(readMarkdown(read(`${dir}/big/manifesto.md`)), web);
  assert.deepEqual(readHtml(read(`${dir}/big/downloads/manifesto.html`)), web);
});

test('release refuses to build by default and keeps the previous build', () => {
  const before = read(`${dir}/a/index.html`);
  for (const [args, env] of [[['--release'], {}], [[], { VERCEL: '1', VERCEL_ENV: 'production' }], [[], { VERCEL: '1' }]]) {
    const r = run('build.mjs', [...args, '--out', `${dir}/a`], env);
    assert.equal(r.code, 1);
    for (const w of [/No imported English edition/, /sample text/, /not marked as approved/, /date is missing/, /canonical_origin/, /github\.repository/, /has no discussion address/]) assert.match(r.text, w);
    assert.equal(read(`${dir}/a/index.html`), before);
  }
  assert.equal(run('import.mjs', [`${root}/sample/sample.html`, '--edition', '1.0', '--approved', '--out', `${dir}/no.json`]).code, 1);
  assert.ok(!existsSync(`${dir}/no.json`));
});

test('release mode fills in every address from the configuration (local stand-ins only)', () => {
  const approved = `${dir}/ok.json`, gh = 'https://github.com/example-org/example-repo';
  const edition = (who) => assert.equal(run('import.mjs', [write(`${dir}/ok.html`, longText(2, 3).replace('The very last line.', who)), '--edition', '1.0', '--date', '2030-01-02', '--approved', '--accept-changes', '--out', approved]).code, 0);
  edition('Somebody Else');
  const cfg = blankConfig(), qs = blankQuestions();
  cfg.canonical_origin = 'https://example.org';
  cfg.github = { repository: gh, source: `${gh}/tree/main/manifesto`, contributors: `${gh}/blob/main/CONTRIBUTORS.md`, discussions: `${gh}/discussions`, ...Object.fromEntries(['open_questions', 'objections', 'counterexamples', 'research_requests', 'alternative_approaches'].map((k) => [k, `${gh}/discussions/new?category=${k.replace('_', '-')}`])) };
  const pay = JSON.parse(read(`${root}/support/support.json`)); pay.owner_confirmed = false;
  qs.forEach((q, i) => Object.assign(q, { passage_id: 'p1-1', verified_for_edition: '1.0', discussion_url: `${gh}/discussions/${i + 1}` }));
  const go = (c, q) => run('build.mjs', ['--release', '--manuscript', approved, '--config', write(`${dir}/c.json`, JSON.stringify(c)), '--questions', write(`${dir}/q.json`, JSON.stringify(q)), '--support', write(`${dir}/s.json`, JSON.stringify(pay)), '--docs', `${dir}/docs`, '--vercel', write(`${dir}/v.json`, read(`${root}/vercel.json`).replaceAll('https://manifesto-human.ai/', 'https://example.org/')), '--out', `${dir}/rel`]);
  const open = go(cfg, qs).text;
  for (const w of [/rights to edition 1\.0 are not confirmed/, /signature in the edition is not "Someone, Nowhere"/, /has not confirmed the addresses for support/]) assert.match(open, w);
  cfg.rights_confirmed_for_edition = '1.0'; assert.match(go(cfg, qs).text, /signature in the edition/);
  edition('Someone, Nowhere'); pay.owner_confirmed = true;
  assert.match(go(cfg, qs).text, /README\.md does not match this edition/);
  assert.equal(run('docs.mjs', ['--manuscript', approved, '--config', `${dir}/c.json`, '--questions', `${dir}/q.json`, '--out', `${dir}/docs`]).code, 0);
  const r = go(cfg, qs); assert.equal(r.code, 0, r.text);
  const left = /sample|preview|\bnot open|test prompt|attached file|until then|tide table/i;
  for (const f of ['README.md', 'FOR_AGENTS.md', 'CONTRIBUTING.md', 'questions/README.md']) assert.doesNotMatch(read(`${dir}/docs/${f}`), left, f);
  for (const f of ['index.html', 'agents/index.html', 'manifesto/index.html', 'downloads/manifesto.html', '404.html', 'participate/index.html', 'support/index.html', 'governance/index.html', 'how-it-was-created/index.html', 'llms.txt', 'project.json', 'manifesto.md']) {
    const t = read(`${dir}/rel/${f}`).replace(/<style>[\s\S]*?<\/style>|<script>[\s\S]*?<\/script>|"sample_text": false,/g, '');
    assert.doesNotMatch(t, left, f); assert.doesNotMatch(t, /href=""|undefined|\[object/, f);
  }
  assert.match(read(`${dir}/rel/manifesto.md`), /\[the chapter before\]\(https:\/\/example\.org\/manifesto#p1-1\) \(→ p1-1\)/);
  const home = read(`${dir}/rel/index.html`), p = JSON.parse(read(`${dir}/rel/project.json`));
  assert.doesNotMatch(home, /noindex/); assert.match(home, /Copy prompt for my AI/); assert.match(home, /Read the manifesto/);
  assert.match(home, /rel="canonical" href="https:\/\/example.org\/"/);
  assert.equal(p.status, 'published'); assert.equal(p.canonical_url, 'https://example.org/');
  assert.equal(p.documents[0].url, 'https://example.org/manifesto.md'); assert.equal(p.questions[0].passage_url, 'https://example.org/manifesto#p1-1');
  const agentPrompt = read(`${dir}/rel/agents/index.html`);
  assert.match(agentPrompt, /Read all of “Long test text”, edition 1\.0, in UTF-8 plain text: https:\/\/example\.org\/manifesto\.txt\./);
  for (const url of ['https://example.org/manifesto.md','https://example.org/manifesto','https://example.org/manifesto/reading/batch-1.txt','https://example.org/manifesto/reading/index.txt']) assert.ok(agentPrompt.includes(url), url);
  assert.equal(p.documents[2].url, 'https://example.org/manifesto.txt');
  assert.deepEqual(read(`${dir}/rel/manifesto.txt`),read(`${dir}/rel/manifesto.md`));
  assert.match(read(`${dir}/rel/llms.txt`), /\(https:\/\/example\.org\/manifesto\.md\)/);
  const credit = '“Long test text” by Someone, Nowhere. Edition 1.0. Source: https://example.org/manifesto. Licence: CC BY-SA 4.0 International, https://creativecommons.org/licenses/by-sa/4.0/. Changes: none.';
  const visible = (f) => read(`${dir}/rel/${f}`).replace(/<\/?a\b[^>]*>/g, '');
  for (const f of ['manifesto.md', 'llms.txt', 'manifesto/index.html', 'downloads/manifesto.html', 'rights/index.html']) assert.ok(visible(f).includes(credit), f);
  for (const f of ['README.md', 'RIGHTS.md', 'FOR_AGENTS.md']) assert.ok(read(`${dir}/docs/${f}`).includes(credit), f);
  assert.equal(p.rights, credit); assert.equal(p.schema_version, 2);
  assert.deepEqual([p.licensing.this_document.status, p.licensing.this_document.spdx, p.licensing.this_document.attribution.signature], ['confirmed', 'CC-BY-SA-4.0', 'Someone, Nowhere']);
  assert.equal(p.licensing.details, 'https://example.org/rights');
  for (const [k, f] of ['manifesto.md', 'downloads/manifesto.html'].entries()) assert.equal(p.documents[k].sha256, sha256(read(`${dir}/rel/${f}`)));
  // The credit line is not part of the text: same paragraphs, same last line.
  const insights = '<script defer src="/_vercel/insights/script.js"></script>';
  for (const f of ['index.html', 'manifesto/index.html', 'agents/index.html', 'participate/index.html']) {
    const html = read(`${dir}/rel/${f}`);
    assert.equal(html.split(insights).length, 2, f);
    assert.ok(html.includes(insights + '\n</head>'), f);
  }
  assert.ok(!read(`${dir}/rel/downloads/manifesto.html`).includes('/_vercel/'));
  const web = readHtml(read(`${dir}/rel/manifesto/index.html`)); assert.deepEqual(web.at(-1), ['sig-1', 'Someone, Nowhere']); assert.deepEqual(readMarkdown(read(`${dir}/rel/manifesto.md`)), web); assert.deepEqual(readHtml(read(`${dir}/rel/downloads/manifesto.html`)), web);
  assert.equal(read(`${dir}/rel/manifesto.md`).trimEnd().split('\n').at(-1), 'End of edition 1.0.');
  assert.match(read(`${dir}/rel/participate/index.html`), /category=alternative-approaches[\s\S]*example-repo\/issues\/new\/choose[\s\S]*example-repo\/pulls/);
  assert.match(read(`${dir}/rel/how-it-was-created/index.html`), /<a href="#contributors">Contributor record<\/a> · <a href="https:\/\/github\.com\/example-org\/example-repo\/blob\/main\/CONTRIBUTORS\.md"/);
  assert.match(home, /<p class="note"><a href="\/how-it-was-created">Created with nine AI collaborators<\/a><\/p>/);
  const other = structuredClone(cfg); other.rights_confirmed_for_edition = '0.9'; assert.match(go(other, qs).text, /rights to edition 1\.0 are not confirmed/);
  const broken = structuredClone(qs); broken[0].passage_id = 'p8-8';
  assert.match(go(cfg, broken).text, /missing paragraph "p8-8"/);
  const stale = structuredClone(qs); stale[0].verified_for_edition = '0.9';
  assert.match(go(cfg, stale).text, /no paragraph checked for edition 1.0/);
});

test('each kind of response follows its own address', () => {
  const gh = 'https://github.com/example-org/example-repo/discussions', cfg = blankConfig(), qs = blankQuestions();
  const go = (github) => { cfg.github = { ...cfg.github, ...github }; const r = run('build.mjs', ['--config', write(`${dir}/p.json`, JSON.stringify(cfg)), '--questions', write(`${dir}/pq.json`, JSON.stringify(qs)), '--out', `${dir}/part`]); assert.equal(r.code, 0, r.text); return [read(`${dir}/part/index.html`), r.text]; };
  const has = (html) => ['Ask on GitHub', 'Object on GitHub', 'Request on GitHub', 'Discuss on GitHub'].map((l) => html.includes(l));
  assert.deepEqual(has(go({})[0]), [false, false, false, false]);
  const one = go({ objections: `${gh}/new?category=objections` })[0];
  assert.deepEqual(has(one), [false, true, false, false]); assert.match(one, /Posts on GitHub are public/); assert.match(one, /data-draft="question"/);
  qs[1].discussion_url = `${gh}/2`; qs[0].passage_id = 'p1-2'; qs[2].passage_id = 'p1-3'; qs[2].verified_for_edition = 'sample-1';
  const [two, log] = go({ objections: null, research_requests: `${gh}/new?category=research-requests` });
  assert.deepEqual(has(two), [false, false, true, true]);
  assert.match(two, /href="\/manifesto#p1-3">Read the passage/); assert.doesNotMatch(two, /#p1-2/); assert.match(log, /"independence" has a paragraph that was not checked/);
});

test('an address of the wrong kind, and a code for another address, stop the build', () => {
  const gh = 'https://github.com/example-org/example-repo', d = `${gh}/discussions`, fresh = () => [blankConfig(), blankQuestions(), JSON.parse(read(`${root}/support/support.json`))];
  const go = (change) => { const [c, q, s] = fresh(); change(c, q, s); return run('build.mjs', ['--config', write(`${dir}/w.json`, JSON.stringify(c)), '--questions', write(`${dir}/wq.json`, JSON.stringify(q)), '--support', write(`${dir}/ws.json`, JSON.stringify(s)), '--out', `${dir}/wrong`]); };
  for (const [change, why] of [
    [(c) => { c.github.objections = `${d}/12`; }, /objections is not the address of the category "objections"/],
    [(c) => { c.github.objections = `${d}/new?category=open-questions`; }, /not the address of the category "objections"/],
    [(c, q) => { q[0].discussion_url = `${d}/new?category=open-questions`; }, /not one discussion/],
    [(c) => { c.github.contributors = `${gh}/blob/main/README.md`; }, /contributors is not the kind of page/],
    [(c) => { c.github.repository = 'https://example.org/a/b'; }, /not a https:\/\/github\.com\/ address/],
    [(c) => { c.github.repository = gh; c.github.discussions = 'https://github.com/someone/else/discussions'; }, /different repositories/],
    [(c, q, s) => { s.assets[0].address = s.assets[0].address.toLowerCase(); }, /QR code for BTC does not match/],
    [(c, q, s) => { const [a, b] = s.assets; [a.address, b.address] = [b.address, a.address]; }, /QR code for USDT does not match/],
  ]) { const r = go(change); assert.equal(r.code, 1); assert.match(r.text, why); }
  assert.equal(go(() => {}).code, 0);
});

test('245 paragraphs, a signature and two closing questions pass untouched, without a word from the site', () => {
  const closing = '<p id="sig-1">Someone, Nowhere</p><p id="sig-2">A first closing question?</p><p id="sig-3">A second closing question?</p>';
  const html = longText(7, 35).replace('<p id="sig-1">The very last line.</p>', closing), made = `${dir}/b245`;
  assert.equal(run('import.mjs', [write(`${dir}/b.html`, html), '--edition', 'b', '--out', `${made}.json`]).code, 0);
  assert.equal(run('build.mjs', ['--manuscript', `${made}.json`, '--out', made]).code, 0);
  const web = readHtml(read(`${made}/manifesto/index.html`)), page = read(`${made}/manifesto/index.html`), p = JSON.parse(read(`${made}/project.json`));
  assert.equal(p.documents[0].paragraphs, 245); assert.deepEqual(web.slice(-3).map((x) => x[0]), ['sig-1', 'sig-2', 'sig-3']); assert.equal(web.at(-1)[1], 'A second closing question?');
  assert.deepEqual(readMarkdown(read(`${made}/manifesto.md`)), web); assert.deepEqual(readHtml(read(`${made}/downloads/manifesto.html`)), web);
  assert.doesNotMatch(JSON.stringify(web), /collaborator|created/i); assert.doesNotMatch(/<nav aria-label="Contents">[\s\S]*?<\/nav>/.exec(page)[0], /created/i);
  // Above the text there is one short link; everything else from the site stands below the last question.
  assert.ok(page.indexOf('Created with nine AI collaborators') < page.indexOf('id="ch1"')); for (const w of ['id="ui-end"', 'id="ui-rights"', 'How this Manifesto was created']) assert.ok(page.indexOf(w) > page.indexOf('id="sig-3"'), w);
});

test('the layout of the beta edition is imported whole, or not at all', () => {
  const book = betaBook(), file = `${dir}/beta.json`, go = (html, ...more) => run('import.mjs', [write(`${dir}/beta.html`, html), '--edition', 'local-t', '--out', file, ...more]);
  const first = go(book); assert.equal(first.code, 0, first.text); assert.match(first.text, /styles and the script of the source file were not imported/);
  const m = JSON.parse(read(file)), before = read(file);
  assert.deepEqual([m.title, m.edition_line, m.edition_date, m.approved, m.released_at], ['A book for tests', 'Test edition. 2\u00a0January\u00a02030', '2030-01-02', false, null]);
  assert.deepEqual(m.parts.map((p) => [p.id, p.label, p.title, p.chapters]), [['part1', 'Part One', 'First half', ['a', 'odd']], ['part2', 'Part Two', 'Second half', ['b']]]);
  assert.deepEqual(m.chapters.map((c) => [c.id, c.label, plain(c.title)]), [['a', 'I.', 'Start'], ['odd', 'II.', 'Middle'], ['b', 'III.', 'End']]);
  assert.deepEqual(units(m).map((u) => u.id), ['p1-1', 'p1-2', 'p1-3', 'p1-4', 'p2-1', 'sig-1']); assert.deepEqual(m.after.units.map((u) => [u.id, plain(u.inline)]), [['q-one', 'First question?'], ['q-two', 'Second question?']]);
  assert.doesNotMatch(before, /window\.x|color:red/);
  const swap = (a, b) => { assert.ok(book.includes(a), a); return book.replace(a, b); };
  for (const [html, why] of [
    [swap('<p id="p1-3">', '<figure>picture</figure><p id="p1-3">'), /<figure>/],
    [swap('<p id="p1-3">', 'loose words<p id="p1-3">'), /text outside a paragraph: "loose words/],
    [swap('<section class="ch" id="b">', '<p id="p9">Between chapters.</p><section class="ch" id="b">'), /is not a chapter/],
    [swap('<aside', '<div>More</div><aside'), /is not a part of the book/],
    [swap('<div class="sign">Someone, Nowhere</div>', ''), /has no signature/],
    [swap('<div class="sign">', '<div class="sign" data-x="1">'), /unexpected attribute data-x/],
    [swap('<div class="sign">Someone, Nowhere</div>', '<div class="sign">Someone, Nowhere</div><p id="p2-2">After the signature.</p>'), /stands after the signature/],
    [swap('<span>II.</span> <span>Middle</span>', '<span>II.</span> <span>Center</span>'), /contents call odd "II\. Center"/],
    [swap('<li><a href="#odd"><span>II.</span> <span>Middle</span></a></li>', ''), /lists other parts or chapters/],
    [swap('<p id="q-two">', '<p id="q-one">'), /duplicate id "q-one"/],
    [swap('<p id="q-two">', '<p onclick="x()" id="q-two">'), /unexpected attribute onclick/],
    [swap('Back to contents</a></div></section>', 'Back to contents</a> and more</div></section>'), /not the usual link/],
    [swap('</h1></header>', '</h1><p>A motto.</p></header>'), /contains "p h1 p"/],
    [swap('</div><script>', '</div><p>Late words</p><script>'), /not expected after the text/],
  ]) { const r = go(html); assert.equal(r.code, 1, String(why)); assert.match(r.text, why); assert.equal(read(file), before); }
  const good = { title: 'Afterwards', questions: [{ id: 'q-one', en: 'First question?' }, { id: 'q-two', en: 'Second question?' }] }, list = (x) => write(`${dir}/after.json`, JSON.stringify(x));
  assert.equal(go(book, '--after', list(good)).code, 0);
  assert.match(go(book, '--after', list({ ...good, questions: [...good.questions].reverse() })).text, /questions after reading differ/); assert.equal(read(file), before);
  assert.equal(run('build.mjs', ['--manuscript', file, '--out', `${dir}/beta`]).code, 0);
  assert.match(run('build.mjs', ['--release', '--manuscript', file, '--out', `${dir}/beta`]).text, /edition number is missing or temporary/);
});
