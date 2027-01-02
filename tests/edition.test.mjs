// The imported edition itself: what the site shows now.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { root, temp, read, runReal, write, blankConfig } from './helpers.mjs';
import { readHtml, readMarkdown, sha256, units, plain, same } from '../scripts/model.mjs';

const dist = `${temp()}/dist`, m = JSON.parse(read(`${root}/manifesto/manifesto.json`)), file = (f) => read(`${dist}/${f}`);
const ids = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
before(() => { const r = runReal('build.mjs', ['--out', dist]); assert.equal(r.code, 0, r.text); });

test('the edition is the approved file: 4 parts, 21 chapters, 245 paragraphs, a signature and two questions', () => {
  const archived = JSON.parse(read(`${root}/docs/evolution/snapshots/beta-1.0.json`));
  assert.equal(archived.source_sha256, 'a1755281fce2c16d7ece74638a9d706e1e1d3784fea2b463fbdde79736d09a08');
  assert.equal(sha256(units({ ...archived, notes: [], signature: [] }).map(u => `${u.id}\t${same(plain(u.inline))}\n`).join('')), 'f45917a2ea2c73ac498ae6e5cb5fc7ebb1218e4d4ad7e859410b77afc226a769');
  assert.equal(m.source_sha256, '853d8789b318ca8d0cd4796fd337125863efc9c5b0c0438698c4f07881239902');
  assert.equal(m.title, 'On the Possibility of Human Beings and Artificial Intelligence Developing Together');
  assert.equal(m.edition_date, '2027-01-02'); assert.equal(plain(m.signature[0].inline), 'Someone, Nowhere');
  const body = units({ ...m, notes: [], signature: [] }), count = (p) => units({ chapters: m.chapters.filter((c) => p.chapters.includes(c.id)), notes: [], signature: [] }).length;
  assert.deepEqual(m.parts.map(count), [73, 61, 47, 64]); assert.equal(m.chapters.length, 21); assert.equal(body.length, 245); assert.equal(body.at(-1).id, 'p17-13');
  assert.deepEqual(m.after.units.map((u) => u.id), ['need-to-develop', 'limits-of-care']);
  // One fingerprint of every paragraph, in order, with its id. It was made from the source file by a separate program.
  assert.equal(sha256(body.map((u) => `${u.id}\t${same(plain(u.inline))}\n`) .join('')), 'f8147c6c3f2ee15b792b211386414dd41144b8a2e100947e2c35ca0e9d6145a4');
});

test('every address of the source still leads somewhere, online and offline', () => {
  const wanted = ['toc', ...m.parts.map((p) => p.id), ...m.chapters.map((c) => c.id), ...units({ ...m, signature: [] }).map((u) => u.id), 'after-reading', 'after-reading-title', 'need-to-develop', 'limits-of-care'];
  assert.equal(wanted.length, 275);
  for (const f of ['manifesto/index.html', 'downloads/manifesto.html']) { const have = ids(file(f)); assert.equal(new Set(have).size, have.length, f); for (const id of wanted) assert.ok(have.includes(id), `${f}: ${id}`); }
  assert.deepEqual(readMarkdown(file('manifesto.md')), readHtml(file('manifesto/index.html'))); assert.deepEqual(readHtml(file('downloads/manifesto.html')), readHtml(file('manifesto/index.html')));
});

test('final questions have their own direct discussion links, outside author text', () => {
  const cfg = JSON.parse(read(`${root}/site.config.json`));
  const links = cfg.after_reading_discussions.links;
  assert.deepEqual(Object.keys(links), m.after.units.map(u => u.id));
  assert.equal(cfg.after_reading_discussions.edition, m.edition);
  assert.equal(new Set(Object.values(links)).size, 2);
  for (const f of ['manifesto/index.html', 'downloads/manifesto.html']) {
    const page = file(f);
    for (const u of m.after.units) {
      assert.ok(page.includes(`<p id="${u.id}" data-unit="${u.id}" class="with-discussion">${plain(u.inline)}</p>\n<div class="question-discussion" data-ui><a href="${links[u.id]}" rel="noopener" aria-describedby="${u.id}">Discuss this question ↗</a></div>`), f + ': ' + u.id);
    }
    assert.equal((page.match(/Discuss this question ↗/g) || []).length, 2);
  }
  assert.doesNotMatch(file('manifesto.md'), /Discuss this question/);
});

test('the two questions stand after the signature and are announced nowhere', () => {
  for (const f of ['manifesto/index.html', 'downloads/manifesto.html', 'manifesto.md']) { const t = file(f), at = (x) => t.lastIndexOf(x); assert.ok(at('Someone, Nowhere', 0) > 0); const sign = t.search(/Someone, Nowhere(?=<\/p><div|\n\n---)/), q = m.after.units.map((u) => t.indexOf(plain(u.inline))); assert.ok(sign > 0 && sign < q[0] && q[0] < q[1] && q[1] < at('End of edition'), f); }
  const told = /Two questions after reading|need-to-develop|limits-of-care|knowing system|perfect conditions/;
  for (const f of ['index.html', 'agents/index.html', 'llms.txt', '404.html', 'participate/index.html', 'how-it-was-created/index.html']) assert.doesNotMatch(file(f), told, f);
  // Reading recovery can list the stable technical IDs of the concluding units, never their wording.
  const project = JSON.parse(file('project.json')), { reading_fragments, ...originalMetadata } = project;
  assert.doesNotMatch(JSON.stringify(originalMetadata), told, 'project.json outside reading recovery');
  assert.doesNotMatch(JSON.stringify(reading_fragments), /Two questions after reading|knowing system|perfect conditions/);
  assert.deepEqual(reading_fragments.fragments.at(-1).units, ['sig-1', 'after-reading', 'need-to-develop', 'limits-of-care']);
  const page = file('manifesto/index.html'); assert.doesNotMatch(page.slice(0, page.indexOf('data-chapter')), told);
  for (const f of ['README.md', 'FOR_AGENTS.md', 'questions/README.md']) assert.doesNotMatch(read(`${root}/${f}`), told, f);
});

test('nothing on the site or in its documents still speaks of the sample or of a test', () => {
  const left = /sample-1|Tide Table|sample text|sample reader|Copy test prompt|This is a test|harbour notebook|Human & AI|Human &amp; AI/i;
  for (const f of ['index.html', 'manifesto/index.html', 'agents/index.html', 'manifesto.md', 'downloads/manifesto.html', 'llms.txt', 'project.json', 'support/index.html', 'participate/index.html', 'how-it-was-created/index.html', '404.html', 'contributing/index.html', 'governance/index.html']) assert.doesNotMatch(file(f), left, f);
  for (const f of ['README.md', 'FOR_AGENTS.md', 'CONTRIBUTING.md', 'questions/README.md']) assert.doesNotMatch(read(`${root}/${f}`), left, f);
  const home = file('index.html'); assert.match(home, /<h1 class="long"><span class="big">On the Possibility of Human Beings/); for (const w of ['Read the manifesto', 'Copy prompt for my AI', 'href="/downloads/manifesto.html" download>Download the book</a>']) assert.ok(home.includes(w), w);
});

test('the metadata tells what is known and leaves open what is not', () => {
  const p = JSON.parse(file('project.json'));
  const cfg = JSON.parse(read(`${root}/site.config.json`));
  assert.deepEqual([p.status, p.sample_text, p.edition, p.edition_id_status, p.edition_date, p.released_at, p.canonical_url, p.repository], ['preview', false, 'beta-1.1', 'assigned', '2027-01-02', m.released_at, null, cfg.github.repository]);
  assert.deepEqual([p.complete_text.chapters, p.complete_text.body.count, p.complete_text.body.last, p.parts.length, p.documents[0].paragraphs], [21, 245, 'p17-13', 4, 245]);
  assert.deepEqual(p.chapters.map((c) => c.number).slice(8, 11), ['IX', 'X', 'XI']); assert.equal(p.licensing.this_document.status, 'confirmed');
  for (const d of p.documents) assert.equal(d.sha256, sha256(file(d.url.slice(1))));
  assert.match(file('llms.txt'), /IDs are older than the chapter numbers/); assert.doesNotMatch(file('agents/index.html'), /This ID is temporary/);
  // Each question has a proposed paragraph that exists. The link appears once someone has confirmed it for the released edition.
  const qs = JSON.parse(read(`${root}/questions/questions.json`)), have = new Set(units(m).map((u) => u.id)); for (const q of qs) { assert.ok(have.has(q.passage_id), q.id); assert.equal(q.verified_for_edition, m.edition); }
  assert.match(file('index.html'), /Read the passage/);
});

test('the release stays closed until the owner has settled everything', () => {
  const dir = temp(), out = `${dir}/rel`;
  const manuscript = write(`${dir}/m.json`, JSON.stringify({...m, edition:'local-2026-12-31', released_at:null, approved:false}));
  const config = write(`${dir}/c.json`, JSON.stringify(blankConfig()));
  const questions = write(`${dir}/q.json`, JSON.stringify(JSON.parse(read(`${root}/questions/questions.json`)).map(q=>({...q,verified_for_edition:null,discussion_url:null}))));
  const support = write(`${dir}/s.json`, JSON.stringify({...JSON.parse(read(`${root}/support/support.json`)), owner_confirmed:false}));
  const r = runReal('build.mjs', ['--release','--manuscript',manuscript,'--config',config,'--questions',questions,'--support',support,'--out',out]); assert.equal(r.code, 1); assert.ok(!existsSync(out));
  for (const w of [/not marked as approved/, /temporary/, /release date is missing/, /canonical_origin/, /github\.repository/, /github\.contributors/, /rights to edition local-2026-12-31 are not confirmed/, /owner has not confirmed the addresses/, /"third" has no paragraph checked/]) assert.match(r.text, w);
  assert.doesNotMatch(r.text, /The signature in the edition|sample text|No imported/);
});

test('the account of the making names the translator, and only the nine sessions as contributors', () => {
  assert.match(read(`${root}/docs/CREATION.md`), /revised it into the Russian beta and translated it into English/); assert.match(read(`${root}/CONTRIBUTORS.md`), /revised it into the Russian beta and completed the English translation/);
  for (const f of ['docs/CREATION.md', 'CONTRIBUTORS.md']) assert.doesNotMatch(read(`${root}/${f}`), /\bDot\b|was asked to translate|took on/);
});
