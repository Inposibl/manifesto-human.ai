import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const temp = () => mkdtempSync(join(tmpdir(), 'mh-'));
export const read = (f) => readFileSync(f, 'utf8');
export const write = (f, t) => (writeFileSync(f, t), f);
// Questions without paragraphs, so that they fit any test text.
export const blankQuestions = () => JSON.parse(read(`${root}/questions/questions.json`)).map((q) => ({ ...q, passage_id: null, verified_for_edition: null, discussion_url: null }));
export const blankConfig = () => {
  const c = JSON.parse(read(`${root}/site.config.json`));
  c.canonical_origin = null; c.rights_confirmed_for_edition = null; delete c.after_reading_discussions; delete c.search_copy_edition; delete c.indexnow_public_key;
  c.github = Object.fromEntries(Object.keys(c.github).map(k => [k, null]));
  return c;
};
const neutralConfig = write(`${temp()}/config.json`, JSON.stringify(blankConfig()));
const neutralSupport = write(`${temp()}/support.json`, JSON.stringify({ ...JSON.parse(read(`${root}/support/support.json`)), owner_confirmed: false }));
const neutral = write(`${temp()}/questions.json`, JSON.stringify(blankQuestions()));
// Tests use the sample unless they name a text themselves. runReal works with the files of the project as they are.
export const run = (script, args = [], env = {}) => runReal(script, script === 'import.mjs' ? args : [...args, ...(args.includes('--manuscript') ? [] : ['--sample']), ...(args.includes('--questions') ? [] : ['--questions', neutral]), ...(args.includes('--config') ? [] : ['--config', neutralConfig]), ...(args.includes('--support') ? [] : ['--support', neutralSupport])], env);
export const runReal = (script, args = [], env = {}) => {
  // Synthetic locale sets and manuscripts predate real search metadata. Keep the feature
  // gate on for the exact actual release; explicitly omit it only in temporary fixture config.
  const li = args.indexOf('--locales'), testLocale = li >= 0 && resolve(args[li + 1]) !== resolve(root, 'locales');
  if (script === 'build.mjs' && (testLocale || args.includes('--manuscript') || args.includes('--sample')) && !args.includes('--config')) {
    const cfg = JSON.parse(read(`${root}/site.config.json`)); delete cfg.search_copy_edition; delete cfg.indexnow_public_key;
    args = [...args, '--config', write(`${temp()}/fixture-config.json`, JSON.stringify(cfg))];
  }
  const r = spawnSync(process.execPath, [`${root}/scripts/${script}`, ...args], { encoding: 'utf8', env: { ...process.env, VERCEL: '', VERCEL_ENV: '', ...env } });
  return { code: r.status, text: r.stdout + r.stderr };
};
export const sample = read(`${root}/sample/sample.html`);
// Long text for tests. It is generated here and never stored or published.
export function longText(chapters = 30, paragraphs = 40) {
  const w = 'the tide was measured at noon and written down by hand before the boats came back to the harbour with less than they had hoped for'.split(' ');
  let n = 0;
  const line = () => Array.from({ length: 60 }, () => w[(n = (n * 31 + 7) % 9973) % w.length]).join(' ');
  return `<!doctype html><html lang="en"><body><article data-manifesto><h1>Long test text</h1>${Array.from({ length: chapters }, (_, c) => `<section class="chapter" id="ch${c + 1}"><h2>Test chapter ${c + 1}</h2>${Array.from({ length: paragraphs }, (_, p) => `<p id="p${c + 1}-${p + 1}">${c + 1}.${p + 1} ${line()}.${p === 0 && c ? ` See <a href="#p${c}-1">the chapter before</a>.` : ''}${p === 1 && c === 0 ? '<a class="noteref" href="#n1">1</a>' : ''}</p>`).join('\n')}</section>`).join('\n')}<section class="notes"><ol><li id="n1">Last note: “é, ß, Ω” &amp; 1 &lt; 2.</li></ol></section><footer class="signature"><p id="sig-1">The very last line.</p></footer></article></body></html>`;
}

// A small book in the layout of the beta edition: parts, numbered chapters, a signature and two questions after it.
export const betaBook = () => {
  const part = (n, name, list) => ({ n, name, list }), parts = [part('One', 'First half', [['a', 'I.', 'Start'], ['odd', 'II.', 'Middle']]), part('Two', 'Second half', [['b', 'III.', 'End']])];
  const text = { a: '<p id="p1-1">One <em>marked</em> word and “é, ß &amp; 1 &lt; 2”.</p><blockquote><p id="p1-2">A quotation.</p></blockquote>', odd: '<p id="p1-3">See <a href="#p1-1">the start</a>.</p><ul><li id="p1-4">An item.</li></ul>', b: '<p id="p2-1">The last paragraph.</p><div class="sign">Someone, Nowhere</div>' };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A book for tests</title><style>p{color:red}</style></head><body><div class="page"><header><p class="edition">Test edition. 2&nbsp;January&nbsp;2030</p><h1>A book for tests</h1></header>
<nav id="toc" aria-label="Contents"><div class="toc"><h2>Contents</h2><ol class="parts">${parts.map((p, i) => `<li><a href="#part${i + 1}">Part ${p.n}. ${p.name}</a><ol class="chs">${p.list.map(([id, no, t]) => `<li><a href="#${id}"><span>${no}</span> <span>${t}</span></a></li>`).join('')}</ol></li>`).join('')}</ol></div></nav>
<main>${parts.map((p, i) => `<section class="part" id="part${i + 1}"><h2><span>Part ${p.n}</span> ${p.name}</h2>${p.list.map(([id, no, t]) => `<section class="ch" id="${id}"><h3><span>${no}</span> ${t}</h3>${text[id]}${id === 'b' ? '' : '<div class="up"><a href="#toc">Back to contents</a></div>'}</section>`).join('\n')}</section>`).join('\n')}
<aside id="after-reading" aria-labelledby="after-reading-title"><h2 id="after-reading-title">Afterwards</h2><p id="q-one">First question?</p><p id="q-two">Second question?</p></aside><div class="up"><a href="#toc">Back to contents</a></div></main></div><script>window.x = 1</script></body></html>`;
};
