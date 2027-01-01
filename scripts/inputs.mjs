// Reads the text, the questions and the addresses once, for the site and for the documents alike.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseManuscript, stats, outline } from './model.mjs';
import { describeRights } from './rights.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const option = (args, n, d) => { const i = args.indexOf(n); return i < 0 ? d : resolve(args[i + 1]); };
const json = (f) => JSON.parse(readFileSync(f, 'utf8'));

export function load(args) {
  const cfg = json(option(args, '--config', `${root}/site.config.json`));
  const questions = json(option(args, '--questions', `${root}/questions/questions.json`));
  const manuscript = option(args, '--manuscript', `${root}/manifesto/manifesto.json`), sample = `${root}/sample/sample.html`;
  // --sample builds the sample text even when an edition has been imported. The tests use it.
  const imported = !args.includes('--sample') && existsSync(manuscript);
  const doc = imported ? json(manuscript) : existsSync(sample)
    ? { edition: 'sample-1', released_at: null, approved: false, ...parseManuscript(readFileSync(sample, 'utf8')).model } : null;
  const support = json(option(args, '--support', `${root}/support/support.json`));
  return { cfg, questions, doc, imported, support };
}
export const ready = ({ cfg, doc }) => Boolean(doc && !doc.sample && doc.approved && cfg.canonical_origin);

export function context({ cfg, questions, doc, support }, release) {
  const url = (p) => (release ? cfg.canonical_origin + p : p);
  return {
    release, doc, questions, url, status: release ? 'Published' : 'Preview', origin: cfg.canonical_origin, gh: cfg.github, brand: cfg.brand, working: cfg.working_title,
    rights: describeRights(cfg, doc, { release, url }), attribution: cfg.attribution, licences: cfg.licences, unlicensed: cfg.no_licence_yet, support,
    stats: stats(doc), outline: outline(doc), sampleFile: doc.sample ? 'manifesto-sample.md' : 'manifesto-beta.md',
    editionLine: doc.edition_line || `Edition ${doc.edition}`, temporary: /^local-/.test(doc.edition),
    afterDiscussion: (id) => cfg.after_reading_discussions?.edition === doc.edition ? cfg.after_reading_discussions.links[id] : null,
    // A paragraph is offered for a question only after someone has checked it in this edition.
    passage: (q) => (q.passage_id && q.verified_for_edition === doc.edition ? q.passage_id : null),
  };
}
