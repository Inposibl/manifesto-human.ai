import { t } from './text.js';
// The three kinds of draft. Pages, the reader and the documents all take their wording from here.
// place: what a draft is about when it does not start from a paragraph.
export const FORMS = {
  question: { name: t('forms.question'), title: t('forms.question_title'), fields: [['question', t('forms.question_field')]] },
  objection: { name: t('forms.objection'), title: t('forms.objection_title'), place: t('forms.objection_place'), fields: [['why', t('forms.objection_why')], ['case', t('forms.objection_case')], ['change', t('forms.objection_change')]] },
  evidence: { name: t('forms.evidence'), title: t('forms.evidence_title'), place: t('forms.evidence_place'), fields: [['claim', t('forms.evidence_claim')], ['help', t('forms.evidence_help')]] },
};
// Two questions that anyone can skip. Nothing is filled in for the person.
export const ORIGINS = [t('forms.human'), t('forms.ai'), t('forms.both'), t('forms.undisclosed')];
export const EXTRA = [['origin', t('forms.origin')], ['emerged', t('forms.emerged')]];
export const fieldsFor = (kind, hasParagraph) => [...(hasParagraph || !FORMS[kind].place ? [] : [['passage', FORMS[kind].place]]), ...FORMS[kind].fields];

// head: pairs such as ['Edition', '1.0']. quote: text of the paragraph, or null. values: what the person typed, or null for a blank form.
export function compose(kind, head, quote, values) {
  const label = (s) => (values ? s.replace(' (optional)', '') : s), filled = ([key, name]) => !values || !name.endsWith('(optional)') || values[key]?.trim();
  return [
    `${FORMS[kind].name}\n${head.map((h) => h.join(': ')).join('\n')}`,
    ...(quote ? [t('forms.quote', { quote })] : []),
    ...[...fieldsFor(kind, head.some(([k]) => k === t('forms.paragraph'))), ...(values ? EXTRA : [])].filter(filled).map(([key, name]) => `${label(name)}${/\?( \(optional\))?$/.test(name) ? '' : ':'}\n${values?.[key] || ''}`.trimEnd()),
  ].join('\n\n');
}
