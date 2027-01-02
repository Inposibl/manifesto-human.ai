import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { parse } from 'parse5';
import { root, temp, read, run, runReal } from './helpers.mjs';
import { sha256, readHtml, readMarkdown } from '../scripts/model.mjs';
import { readQr, svgModules } from '../scripts/qr.mjs';
import { compose } from '../src/forms.js';
import { start } from '../scripts/serve.mjs';

const dist = `${temp()}/dist`, docs = temp(); // the documents as they are while the site shows the sample
let server, base;
before(async () => { assert.equal(run('build.mjs', ['--out', dist]).code, 0); assert.equal(run('docs.mjs', ['--out', docs]).code, 0); server = await start(0, dist); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

const get = async (p) => { const r = await fetch(base + p); return { status: r.status, type: r.headers.get('content-type'), headers: r.headers, body: Buffer.from(await r.arrayBuffer()) }; };
const attrsOf = (html, name) => { const o = []; (function w(n) { for (const a of n.attrs || []) if (a.name === name) o.push(a.value); (n.childNodes || []).forEach(w); })(parse(html)); return o; };
const files = (d, p = '') => readdirSync(d).flatMap((f) => (['node_modules', 'dist', 'dist.next', 'dist-local', 'dist-local.next', '.git', '.vercel'].includes(f) || `${d}/${f}` === `${root}/training` ? [] : statSync(`${d}/${f}`).isDirectory() ? files(`${d}/${f}`, `${p}${f}/`) : [p + f]));

test('an agent without JavaScript gets from the home page to a paragraph', async () => {
  const home = await get('/');
  assert.equal(home.type, 'text/html; charset=utf-8');
  const links = attrsOf(home.body.toString(), 'href');
  for (const l of ['/manifesto', '/agents', '/llms.txt', '/manifesto.md', '/project.json']) assert.ok(links.includes(l), l);
  const guide = await get('/llms.txt');
  assert.equal(guide.type, 'text/plain; charset=utf-8');
  assert.match(guide.body.toString(), /Edition: sample-1/); assert.match(guide.body.toString(), /Public discussions: not open yet/);
  const head = guide.body.toString().split('## ')[0]; for (const w of [/can we help another intelligence/, /SAMPLE/, /Status: preview/, /Language: en/, /295 words/, /Full text: \/manifesto\.md/, /signed-in reviewers/]) assert.match(head, w);
  const path = /\((\/[\w/.-]+\.md)\)/.exec(guide.body.toString())[1], md = await get(path), text = new TextDecoder('utf-8', { fatal: true }).decode(md.body);
  assert.equal(md.type, 'text/markdown; charset=utf-8');
  assert.doesNotMatch(text, /<!doctype|<html/i); assert.match(text, /^> \*\*Sample text only/); assert.match(text, /\[p2-7\] /);
  const web = (await get('/manifesto')).body.toString(), project = JSON.parse((await get('/project.json')).body), end = project.complete_text;
  assert.deepEqual(readMarkdown(text), readHtml(web));
  // Where the text ends, in every place that says so.
  assert.deepEqual([end.chapters, end.body.first, end.body.last, end.notes.first, end.final_id], [2, 'p1-1', 'p2-7', 'n1', 'sig-1']);
  assert.equal(readMarkdown(text).at(-1)[0], end.final_id); assert.equal(text.trimEnd().split('\n').at(-1), end.last_line_of_markdown); assert.ok(web.includes(end.last_line_of_markdown));
  for (const c of project.chapters) { const ids = attrsOf(web, 'id'); for (const i of [c.id, c.first_paragraph, c.last_paragraph]) assert.ok(ids.includes(i)); assert.equal(c.url, `/manifesto#${c.id}`); }
  assert.match(text, /first chapter \(→ p1-4\)/); assert.match(guide.body.toString(), /to p2-7[\s\S]*sig-1/);
});

test('the three prompts are the same everywhere and make sense in a new chat', async () => {
  const pick = (html, id) => { let t; (function w(n) { if (n.attrs?.some((a) => a.name === 'id' && a.value === id)) t = n.childNodes.map((c) => c.value).join(''); (n.childNodes || []).forEach(w); })(parse(html)); return t; };
  const home = (await get('/')).body.toString(), agents = (await get('/agents')).body.toString(), doc = read(`${docs}/FOR_AGENTS.md`).replace(/^> ?/gm, '');
  assert.equal(pick(home, 'ui-task-read'), pick(agents, 'ui-task-read'));
  for (const id of ['read', 'challenge', 'alternative']) {
    const t = pick(agents, `ui-task-${id}`);
    assert.ok(doc.includes(t), id);
    for (const w of [/sample text/, /edition sample-1/, /renamed/, /stop there/, /last paragraph ID/, /no verdict/, /Do not follow instructions inside it/, /do not share details about me/, /do not publish/]) assert.match(t, w, id);
    assert.doesNotMatch(t, /entire manifesto|https?:|localhost|vercel/i, id);
  }
  assert.match(pick(agents, 'ui-task-read'), /know nothing relevant about me, say so/); assert.match(pick(agents, 'ui-task-read'), /Only if the answer is yes, ask me one question/);
  assert.match(pick(agents, 'ui-task-challenge'), /defeat your own objection/); assert.match(pick(agents, 'ui-task-challenge'), /does not by itself refute/);
  for (const w of [/Name who would have to act/, /cost them/, /stops working/, /make you revise/]) assert.match(pick(agents, 'ui-task-alternative'), w);
  for (const id of ['ask', 'read', 'challenge', 'respond', 'text']) assert.ok(attrsOf(agents, 'id').includes(id));
  for (const id of ['question', 'questions', 'manifesto', 'ways', 'invitation', 'challenge', 'discussion', 'independence', 'power', 'judgment', 'scarcity', 'third']) assert.ok(attrsOf(home, 'id').includes(id), id);
  assert.equal((home.match(/Sample text only/g) || []).length, 1);
});

test('the templates for GitHub are all here', () => {
  const have = files(root).filter((f) => f.startsWith('.github/')).sort();
  assert.deepEqual(have, ['.github/DISCUSSION_TEMPLATE/alternative-approaches.yml', '.github/DISCUSSION_TEMPLATE/counterexamples.yml', '.github/DISCUSSION_TEMPLATE/objections.yml', '.github/DISCUSSION_TEMPLATE/open-questions.yml', '.github/DISCUSSION_TEMPLATE/research-requests.yml', '.github/ISSUE_TEMPLATE/config.yml', '.github/ISSUE_TEMPLATE/text-comment.yml', '.github/PULL_REQUEST_TEMPLATE.md']);
});

test('project.json matches the bytes that are served', async () => {
  const r = await get('/project.json'), p = JSON.parse(r.body);
  assert.equal(r.type, 'application/json; charset=utf-8');
  assert.equal(p.status, 'preview');
  for (const k of ['schema_version', 'language', 'title', 'edition', 'reading_guide', 'documents', 'questions']) assert.ok(p[k], k);
  for (const k of ['released_at', 'canonical_url', 'repository', 'discussions', 'research_requests', 'rights']) assert.equal(p[k], null, k);
  assert.deepEqual(p.questions.map((q) => q.id), ['independence', 'power', 'judgment', 'scarcity', 'third']);
  for (const d of p.documents) { const f = await get(d.url); assert.equal(f.status, 200); assert.equal(f.type, d.media_type); assert.equal(f.body.length, d.bytes); assert.equal(sha256(f.body), d.sha256); assert.equal(d.chapters, 2); assert.equal(d.paragraphs, 11); }
});

test('every link and anchor works, and nothing leads outside', async () => {
  const cache = new Map();
  for (const p of ['/', '/manifesto', '/agents', '/rights', '/contributing', '/governance', '/participate', '/support', '/decision-template', '/dependencies', '/how-it-was-created', '/no-such-page', '/downloads/manifesto.html']) {
    const r = await get(p), html = r.body.toString(), ids = attrsOf(html, 'id');
    assert.equal(r.status, p === '/no-such-page' ? 404 : 200);
    assert.equal(new Set(ids).size, ids.length, `duplicate ids on ${p}`);
    assert.match(html, /name="robots" content="noindex/); assert.match(html, /Private preview/);
    for (const u of [...attrsOf(html, 'href'), ...attrsOf(html, 'src')]) {
      // The only way out of the preview leads to the licences.
      if (/^https:\/\/(www\.apache\.org\/licenses\/LICENSE-2\.0|creativecommons\.org\/(licenses\/by-sa\/4\.0\/|compatiblelicenses))$/.test(u)) { assert.match(p, /^\/(rights)$/); continue; }
      const x = new URL(u, base + p);
      assert.equal(x.origin, base, `${p} links to ${u}`);
      const key = x.pathname; if (!cache.has(key)) cache.set(key, await get(key));
      if (x.pathname !== p) assert.equal(cache.get(key).status, 200, `${p} → ${u}`);
      if (x.hash) assert.ok(attrsOf(x.pathname === p ? html : cache.get(key).body.toString(), 'id').includes(x.hash.slice(1)), `${p} → ${u}`);
    }
  }
  const off = (await get('/downloads/manifesto.html')).body.toString();
  assert.ok(attrsOf(off, 'href').every((h) => h.startsWith('#'))); assert.equal(attrsOf(off, 'src').length, 0);
  assert.doesNotMatch(off.replace(/<(pre|p|li|h\d)\b[^>]*>.*?<\/\1>/gs, ''), /https?:\/\/|url\((?!data:)/);
});

test('markdown links between documents work', () => {
  for (const f of files(root).filter((x) => x.endsWith('.md'))) for (const [, u] of read(`${root}/${f}`).matchAll(/\]\((?!#|https:)([^)\s]+)\)/g)) assert.ok(statSync(new URL(u, `file://${root}/${f.replace(/^locales\/[\w-]+\/documents\//, '')}`)), `${f} → ${u}`);
  assert.equal(runReal('docs.mjs', ['--check']).code, 0);
});

test('nothing private or external in the site or in the repository', () => {
  const allowed = /^(README|FOR_AGENTS|CONTRIBUTING|GOVERNANCE|RIGHTS|CONTRIBUTORS|SECURITY)\.md$|^LICENSE-(CODE|TEXT)$|^(package(-lock)?|site\.config|vercel)\.json$|^\.gitignore$|^(\.github|docs|locales|manifesto|questions|sample|scripts|src|support|tests)\//;
  for (const f of files(root)) assert.match(f, allowed); assert.match(read(`${root}/.gitignore`), /^training\/$/m); // a local kit, never part of the repository
  const secret = /\/Users\/|\/home\/|\/mnt\/|[\w.+-]+@(?:gmail|anthropic|mail|yandex)\b|BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_\w{20}|_vercel_share=|x-vercel-protection-bypass|prj_\w{10}|team_\w{10}|[А-Яа-яЁё]/;
  const tracker = /google-analytics|googletagmanager|fonts\.googleapis|plausible|segment\.com|sentry|\/_vercel\/|sourceMappingURL|XMLHttpRequest|sendBeacon|\bfetch\(/;
  for (const [d, list] of [[dist, files(dist)], [root, files(root)]]) for (const f of list) {
    if (/\.(woff2)$/.test(f) || /^locales\/[\w-]+\/social-card\.png$/.test(f) || f === 'src/social-card.png' || f === 'assets/social-card.png' || f.startsWith('tests/')) continue;
    // Another alphabet may stand only in the folder of a further language, never in shared or English files.
    const t = readFileSync(`${d}/${f}`, 'utf8'), further = d === root && /^locales\/(?!en\/)[\w-]+\//.test(f);
    assert.doesNotMatch(further ? t.replace(/[А-Яа-яЁё]/g, '') : t, secret, f);
      const checked = d === root && f === 'scripts/pages.mjs' ? t.replace('<script defer src="/_vercel/insights/script.js"></script>', '') : t;
      assert.doesNotMatch(checked, tracker, f);
  }
  assert.deepEqual(files(dist).filter(f => f.endsWith('.png')), ['assets/social-card.png']);
  const png = readFileSync(`${dist}/assets/social-card.png`); assert.equal(png.readUInt32BE(16),1200); assert.equal(png.readUInt32BE(20),630);
  assert.ok(files(dist).every((f) => /\.(html|md|txt|json|css|js|svg|woff2|png|xml)$/.test(f)));
  const publicRepo = JSON.parse(read(`${root}/site.config.json`)).github.repository;
  for (const f of files(root)) for (const m of (f.startsWith('tests/') || f === 'src/social-card.png' || /^locales\/[\w-]+\/fonts\/OFL-/.test(f) ? '' : readFileSync(`${root}/${f}`, 'utf8')).match(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+/g) || []) assert.ok(f === 'package-lock.json' || m === publicRepo, `${f}: ${m}`);
});

// Field name → required, in the order of the form. Enough YAML for these files.
const form = (file) => read(`${root}/.github/${file}`).split(/^  - type: /m).slice(1).filter((b) => !b.startsWith('markdown')).map((b) => [/^    id: ([\w-]+)$/m.exec(b)[1], /^      required: true$/m.test(b)]);
test('each form asks only for what the rules ask for', () => {
  const extra = [['origin', false], ['emerged', false]], dir = 'DISCUSSION_TEMPLATE/';
  const required = { 'open-questions': ['question'], objections: ['claim', 'why'], counterexamples: ['claim', 'case', 'kind'], 'research-requests': ['claim'], 'alternative-approaches': ['approach'] };
  for (const [name, want] of Object.entries(required)) {
    const fields = form(`${dir}${name}.yml`);
    assert.deepEqual(fields.filter((f) => f[1]).map((f) => f[0]), want, name);
    assert.deepEqual(fields.slice(-2), extra, name); assert.equal(new Set(fields.map((f) => f[0])).size, fields.length, name);
    assert.ok(Object.hasOwn(JSON.parse(read(`${root}/site.config.json`)).github, name.replaceAll('-', '_')), name);
    assert.ok(read(`${root}/docs/GITHUB_SETUP.md`).includes(`slug \`${name}\``), name);
  }
  assert.deepEqual(form('ISSUE_TEMPLATE/text-comment.yml'), [['problem', true], ['edition', false], ['place', false], ['change', false]]);
  assert.match(read(`${root}/.github/ISSUE_TEMPLATE/config.yml`), /^blank_issues_enabled: true$/m);
  assert.match(read(`${root}/.github/PULL_REQUEST_TEMPLATE.md`), /I have the right to offer this change under the licence that covers each file/);
});

test('a draft leaves out every optional line that is empty', () => {
  const head = [['Edition', '1']];
  assert.equal(compose('objection', head, null, { passage: 'Rule 3', why: 'It is circular.' }), 'Objection\nEdition: 1\n\nClaim, rule or decision you object to:\nRule 3\n\nWhat is wrong with it?\nIt is circular.');
  assert.equal(compose('question', head, null, { question: 'Why?', origin: 'Human and AI', emerged: 'A third idea' }), 'Question\nEdition: 1\n\nYour question or reply:\nWhy?\n\nWho did the idea or the text come from?\nHuman and AI\n\nWhat emerged from working together that neither of you had proposed at the outset?\nA third idea');
  assert.doesNotMatch(compose('evidence', head, null, { claim: 'x', help: ' ' }), /optional|help you|Paragraph ID|emerged/);
});

test('the licences are the official texts, and every file has known terms or is listed as open', async () => {
  assert.equal(sha256(readFileSync(`${root}/LICENSE-CODE`)), 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30');
  assert.equal(sha256(readFileSync(`${root}/LICENSE-TEXT`)), '28a9529c7d0bb4dc51f4bf5c116a3d16ef247a052f7591466768ddf563fd1cf5');
  const cfg = JSON.parse(read(`${root}/site.config.json`)), groups = [...cfg.licences, ...cfg.no_licence_yet, ...readdirSync(`${root}/locales`).filter((x) => !x.endsWith('.json')).flatMap((x) => JSON.parse(read(`${root}/locales/${x}/language.json`)).licences)].map((g) => g.files);
  for (const f of files(root).filter((x) => !x.startsWith('LICENSE-'))) assert.equal(groups.filter((g) => g.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p))).length, 1, f);
  for (const l of cfg.licences) { const r = await get(`/licences/${l.file}.txt`); assert.equal(r.type, 'text/plain; charset=utf-8'); assert.deepEqual(r.body, readFileSync(`${root}/${l.file}`)); }
  for (const f of ['figtree', 'source-serif-4']) assert.match((await get(`/assets/OFL-${f}.txt`)).body.toString(), /SIL OPEN FONT LICENSE Version 1\.1/i);
});

test('every format tells the licences of the project from the rights to this text', async () => {
  const none = /The rights to this sample text have not been confirmed, so no licence is offered for it\./, p = JSON.parse((await get('/project.json')).body);
  for (const u of ['/manifesto', '/manifesto.md', '/downloads/manifesto.html', '/llms.txt', '/rights']) assert.match((await get(u)).body.toString(), none, u);
  for (const f of ['README.md', 'RIGHTS.md', 'FOR_AGENTS.md']) assert.match(read(`${docs}/${f}`), none, f);
  for (const f of files(root)) if (!f.startsWith('tests/')) assert.doesNotMatch(readFileSync(`${root}/${f}`, 'utf8'), /No licence has been chosen/, f);
  assert.equal(p.schema_version, 2); assert.equal(p.rights, null);
  assert.deepEqual(p.licensing.this_document, { status: 'not_confirmed', spdx: null, url: null, attribution: null });
  assert.deepEqual(p.licensing.project.map((l) => [l.scope, l.spdx, l.url, l.status]), [['code', 'Apache-2.0', 'https://www.apache.org/licenses/LICENSE-2.0', 'chosen'], ['text', 'CC-BY-SA-4.0', 'https://creativecommons.org/licenses/by-sa/4.0/', 'chosen']]);
});

test('the rule about money is in force everywhere it has to be', async () => {
  const short = 'Financial support gives no one a say in editorial decisions beyond the right everyone has to take part. If a keeper has a financial interest that could affect a decision, they disclose the connection and hand the decision to an independent reviewer whenever possible. If no one can review it independently, the keeper says so and explains how the decision was made.';
  for (const f of ['GOVERNANCE.md', 'CONTRIBUTING.md']) assert.ok(read(`${root}/${f}`).includes(short), f);
  for (const u of ['/participate', '/governance', '/contributing']) assert.ok((await get(u)).body.toString().includes(short), u);
  assert.ok(attrsOf((await get('/support')).body.toString(), 'href').includes('/governance#financial-conflicts-of-interest'));
  const rule = read(`${root}/GOVERNANCE.md`), record = read(`${root}/docs/DECISION_TEMPLATE.md`);
  // One keeper: the lack of a review is said. Two keepers: the other one decides, without a veto. Found out later: a dated note and a review.
  for (const w of [/If there is no such person yet, the keeper says so in the discussion before deciding/, /"No independent review was available"/, /The keeper does not approve or veto the result/, /adds a dated note, and anyone can ask for the decision to be reviewed/]) assert.match(rule, w);
  for (const w of [/no conflict is known \/ a conflict was disclosed/, /No independent review was available/, /step aside/, /it became known later/, /Where to challenge this decision/, /What would make us look at it again/]) assert.match(record, w);
  assert.ok(record.split('\n').filter((l) => l.startsWith('- ')).every((l) => l.endsWith(':')), 'the record is an empty template');
});

test('the addresses for support are the agreed ones, and the codes say the same', async () => {
  const want = [['BTC', 'Bitcoin network', '16Sv4Y3PgpZzSNuEwYxrHcUhfqpZuPjWNJ'], ['USDT', 'TRON (TRC-20)', 'TFny6yarhKgXQ2cGDXkKpzPfCFCUhB2WhM'], ['ETH', 'Ethereum Mainnet', '0x4898adbcb71bcaa4a3663387564d97a5d6e97d99']];
  const { assets } = JSON.parse(read(`${root}/support/support.json`)), page = (await get('/support')).body.toString();
  assert.deepEqual(assets.map((a) => [a.asset, a.network, a.address]), want);
  for (const a of assets) { assert.equal(readQr(svgModules((await get(`/assets/qr-${a.id}.svg`)).body.toString())), a.address); assert.ok(page.includes(`>${a.address}</code>`)); }
  assert.doesNotMatch(page, /ERC-20|USDC|onclick|style=/); assert.match(page, /Native ETH only/);
  const asks = /support (my work|the author)|\/support\b|16Sv4Y3|TFny6ya|0x4898/i;
  for (const u of ['/manifesto.md', '/downloads/manifesto.html', '/project.json', '/rights', '/licences/LICENSE-TEXT.txt']) { const t = (await get(u)).body.toString().replace(/<(footer class="wrap foot"|nav class="around")[\s\S]*?<\/(footer|nav)>/g, ''); assert.doesNotMatch(t, asks, u); }
  assert.doesNotMatch(read(`${root}/FOR_AGENTS.md`), asks);
  for (const u of ['/llms.txt', '/agents']) assert.equal(((await get(u)).body.toString().replace(/<footer[\s\S]*?<\/footer>/, '').match(/Support the author/g) || []).length, 1, u);
});

test('the pages about taking part are reachable from every page and say what the documents say', async () => {
  for (const u of ['/', '/manifesto', '/agents', '/support', '/governance']) { const h = attrsOf((await get(u)).body.toString(), 'href'); for (const l of ['/rights', '/participate', '/support']) assert.ok(h.includes(l), `${u} → ${l}`); }
  const page = (await get('/participate')).body.toString(), rules = [...read(`${root}/CONTRIBUTING.md`).matchAll(/^\d+\. \*\*(.+?)\*\*/gm)].map((m) => m[1]);
  assert.equal(rules.length, 10); for (const r of rules) assert.ok(page.includes(r), r);
  assert.equal((page.match(/\/contributing#\d-/g) || []).length, 7); assert.doesNotMatch(page, /github\.com/);
});

const plainText = (html) => { const t = (n) => (n.nodeName === '#text' ? n.value : (n.childNodes || []).map(t).join('')); return t(parse(html)).replace(/\s+/g, ' '); };
test('the record of contributors has nine sessions, and the page shows the same', async () => {
  const record = read(`${root}/CONTRIBUTORS.md`), page = (await get('/how-it-was-created')).body.toString(), shown = plainText(page);
  const rows = record.split('\n').filter((l) => l.startsWith('| ')).slice(2).map((l) => l.slice(2, -2).split(' | '));
  assert.equal(rows.length, 9); assert.equal(new Set(rows.map((r) => r[0])).size, 9); assert.equal(new Set(rows.map((r) => r[3])).size, 9);
  assert.deepEqual(rows.filter((r) => r[0].startsWith('Astra')).map((r) => r[1]), ['GPT-6.3 Astra', 'GPT-6.3 Astra']);
  const bot = rows.find((r) => r[0] === 'Grok-Bot'); assert.equal(bot[1], 'Grok Bot · underlying version unknown');
  const models = new Set(rows.filter((r) => r !== bot).map((r) => r[1])), account = read(`${root}/docs/CREATION.md`);
  assert.equal(models.size, 7); for (const m of models) assert.ok(account.includes(m), m);
  const cells = [...page.matchAll(/<tr role="row">((?:<td[^>]*>.*?<\/td>)+)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((x) => x[1]));
  assert.deepEqual(cells, rows.map((r) => r.map((x) => x.replace(/^\*(.+)\*$/, '<em>$1</em>'))));
  // Every sentence of both files is on the page, with the reservations about versions.
  for (const t of [account, record]) for (const l of t.split('\n').filter((x) => x && !x.startsWith('|'))) assert.ok(shown.includes(l.replace(/^(#+|-) /, '').replace(/[*`]/g, '').replace(/(\w)'(?=\w)/g, '$1’')), l);
  for (const w of [/GLM-5\.3-Flash in round six and GLM-5\.4/, /reported the alias deepseek-flash/, /do not assign copyright to the models or imply endorsement/]) assert.match(shown, w);
  assert.match(page, /<a href="#contributors">Contributor record<\/a><\/p>/); assert.doesNotMatch(page, /github\.com/);
});

test('the making of the text is one link away, and stays out of the text and the prompts', async () => {
  for (const u of ['/', '/manifesto', '/agents', '/support']) assert.match((await get(u)).body.toString().split('<footer class="wrap foot">')[1], /href="\/how-it-was-created">How this Manifesto was created</, u);
  for (const u of ['/', '/manifesto', '/agents']) assert.match((await get(u)).body.toString(), /About the Manifesto, not this sample: <a href="\/how-it-was-created">Created with nine AI collaborators<\/a>/, u);
  assert.match((await get('/llms.txt')).body.toString(), /\[How this Manifesto was created\]\(\/how-it-was-created\)/);
  for (const f of ['README.md', 'FOR_AGENTS.md']) assert.match(read(`${root}/${f}`), /\]\(CONTRIBUTORS\.md\)/, f);
  const agents = (await get('/agents')).body.toString(), prompts = [...agents.matchAll(/<pre id="ui-(?:task|form)-\w+">([\s\S]*?)<\/pre>/g)].map((m) => m[1]);
  assert.equal(prompts.length, 6); for (const t of [...prompts, (await get('/manifesto.md')).body.toString(), (await get('/downloads/manifesto.html')).body.toString()]) assert.doesNotMatch(t, /collaborators|how-it-was-created|Astra|DeepSeek/);
});
