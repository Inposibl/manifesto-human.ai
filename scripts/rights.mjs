// One description of the rights, used by the site, the documents and every reading format.
import { plain, same } from './model.mjs';

// The signature as the edition has it: one line, or a name and a place on two lines. Nothing is changed in the text.
const signatures = (doc) => { const l = doc.signature.map((s) => same(plain(s.inline)).replace(/^[—–-]\s*|\.$/g, '')); return [...l, ...l.slice(1).map((x, i) => `${l[i]}, ${x}`)]; };
export const signatureMatches = (cfg, doc) => signatures(doc).includes(cfg.attribution);

export function describeRights(cfg, doc, { release, url }) {
  const text = cfg.licences.find((l) => l.scope === 'text');
  const confirmed = !doc.sample && cfg.rights_confirmed_for_edition === doc.edition && signatureMatches(cfg, doc);
  const source = release ? url('/manifesto') : 'private preview, no public address yet';
  const credit = confirmed ? { title: doc.title, signature: cfg.attribution, edition: doc.edition, source, licence: text.name, licence_url: text.url, changes: 'none' } : null;
  return {
    confirmed, credit, text, code: cfg.licences.find((l) => l.scope === 'code'),
    line: credit && `“${credit.title}” by ${credit.signature}. Edition ${credit.edition}. Source: ${credit.source}. Licence: ${credit.licence}, ${credit.licence_url}. Changes: ${credit.changes}.`,
    missing: doc.sample ? 'The rights to this sample text have not been confirmed, so no licence is offered for it.' : 'The rights to this edition have not been confirmed yet, so no licence is offered for it.',
    data: {
      project: cfg.licences.map((l) => ({ scope: l.scope, applies_to: l.applies_to, spdx: l.spdx, url: l.url, full_text: url(licencePath(l)), status: 'chosen' })),
      this_document: { status: confirmed ? 'confirmed' : 'not_confirmed', spdx: confirmed ? text.spdx : null, url: confirmed ? text.url : null, attribution: credit },
      details: url('/rights'),
    },
  };
}
export const licencePath = (l) => `/licences/${l.file}.txt`;
