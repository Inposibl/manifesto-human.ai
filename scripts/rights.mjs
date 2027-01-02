// One description of the rights, used by the site, the documents and every reading format.
import { plain, same } from './model.mjs';

// The signature as the edition has it: one line, or a name and a place on two lines. Nothing is changed in the text.
const signatures = (doc) => { const l = doc.signature.map((s) => same(plain(s.inline)).replace(/^[—–-]\s*|\.$/g, '')); return [...l, ...l.slice(1).map((x, i) => `${l[i]}, ${x}`)]; };
export const signatureMatches = (attribution, doc) => signatures(doc).includes(attribution);

// confirmed is what the owner has settled for this edition in this language. It never passes from one language to another.
export function describeRights({ licences, attribution, confirmed: settled, lang: { t } }, doc, { release, url }) {
  const text = licences.find((l) => l.scope === 'text');
  const confirmed = !doc.sample && settled && signatureMatches(attribution, doc);
  const source = release ? url('/manifesto') : t('rights.no_source');
  const credit = confirmed ? { title: doc.title.replace(/\u00a0/g, ' '), signature: attribution, edition: doc.edition, source, licence: text.name, licence_url: text.url, changes: t('rights.changes') } : null;
  return {
    confirmed, credit, text, code: licences.find((l) => l.scope === 'code'),
    line: credit && t('rights.line', { ...credit, link: credit.licence_url }),
    missing: t(doc.sample ? 'sample.missing' : 'rights.missing'),
    data: {
      project: licences.map((l) => ({ scope: l.scope, applies_to: l.applies_to, spdx: l.spdx, url: l.url, full_text: url(licencePath(l)), status: 'chosen' })),
      this_document: { status: confirmed ? 'confirmed' : 'not_confirmed', spdx: confirmed ? text.spdx : null, url: confirmed ? text.url : null, attribution: credit },
      details: url('/rights'),
    },
  };
}
export const licencePath = (l) => `/licences/${l.file}.txt`;
