// The three kinds of draft. Pages, the reader and the documents all take their wording from here.
// place: what a draft is about when it does not start from a paragraph.
export const FORMS = {
  question: { name: 'Question', title: 'Draft a question', fields: [['question', 'Your question or reply']] },
  objection: { name: 'Objection', title: 'Draft an objection', place: 'Claim, rule or decision you object to', fields: [['why', 'What is wrong with it?'], ['case', 'A case where it fails (optional)'], ['change', 'Suggested change (optional)']] },
  evidence: { name: 'Request evidence', title: 'Request evidence (draft)', place: 'Paragraph ID or quote (optional)', fields: [['claim', 'Which claim needs support?'], ['help', 'What evidence would help you decide? (optional)']] },
};
// Two questions that anyone can skip. Nothing is filled in for the person.
export const ORIGINS = ['Human', 'AI', 'Human and AI', 'Undisclosed'];
export const EXTRA = [['origin', 'Who did the idea or the text come from? (optional)'], ['emerged', 'What emerged from working together that neither of you had proposed at the outset? (optional)']];
export const fieldsFor = (kind, hasParagraph) => [...(hasParagraph || !FORMS[kind].place ? [] : [['passage', FORMS[kind].place]]), ...FORMS[kind].fields];

// head: pairs such as ['Edition', '1.0']. quote: text of the paragraph, or null. values: what the person typed, or null for a blank form.
export function compose(kind, head, quote, values) {
  const label = (s) => (values ? s.replace(' (optional)', '') : s), filled = ([key, name]) => !values || !name.endsWith('(optional)') || values[key]?.trim();
  return [
    `${FORMS[kind].name}\n${head.map((h) => h.join(': ')).join('\n')}`,
    ...(quote ? [`Quote:\n“${quote}”`] : []),
    ...[...fieldsFor(kind, head.some(([k]) => k === 'Paragraph')), ...(values ? EXTRA : [])].filter(filled).map(([key, name]) => `${label(name)}${/\?( \(optional\))?$/.test(name) ? '' : ':'}\n${values?.[key] || ''}`.trimEnd()),
  ].join('\n\n');
}
