import { FORMS, ORIGINS, EXTRA, fieldsFor, compose } from './forms.js';
// Copying and drafting happen in the browser. Nothing is sent anywhere.
const d = document, data = d.documentElement.dataset;
const announce = (t) => { const s = d.querySelector('#ui-status'); if (s) { s.textContent = ''; setTimeout(() => { s.textContent = t; }, 30); } };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(d.createElement(tag), props); e.append(...kids); return e; };
const button = (text, cls, click) => { const b = el('button', { type: 'button', className: cls, textContent: text }); b.addEventListener('click', click); return b; };

// One dialog at a time. keep() returns true while closing would lose something.
let box;
function dialog(title, back, keep = () => false) {
  box?.remove();
  const head = el('h2', { id: 'ui-dialog-title', textContent: title, tabIndex: -1 }), me = el('dialog', {}, head);
  me.setAttribute('aria-labelledby', 'ui-dialog-title');
  const ask = el('div', { className: 'ask-close', hidden: true });
  me.done = false;
  me.leave = (force) => {
    if (!force && keep()) { ask.hidden = false; ask.querySelector('button')?.focus(); return; }
    me.done = true; me.close();
  };
  me.question = ask;
  me.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); if (ask.hidden) me.leave(); else { ask.hidden = true; head.focus(); } } });
  me.addEventListener('cancel', (e) => { e.preventDefault(); me.leave(); });
  const fit = () => { me.style.maxHeight = `${visualViewport.height - 16}px`; };
  me.addEventListener('close', () => {
    // A browser may close a dialog by force, for example with the system Back gesture.
    if (!me.done && keep()) { me.showModal(); ask.hidden = false; return; }
    window.visualViewport?.removeEventListener('resize', fit);
    me.remove(); box = null; back?.focus({ preventScroll: true });
  });
  d.body.append(me); box = me; me.showModal(); head.focus();
  window.visualViewport?.addEventListener('resize', fit);
  return me;
}

const BLOCKED = 'Copying is blocked here. The text is selected, so you can copy it with your keyboard or menu.';
function byHand(text, back) {
  const me = dialog('Copy this text', back), area = el('textarea', { rows: 10, readOnly: true, value: text });
  area.setAttribute('aria-label', 'Text to copy');
  me.append(el('p', { className: 'status', textContent: BLOCKED }), area, el('div', { className: 'row' }, button('Close', 'btn quiet', () => me.leave())));
  area.focus(); area.select();
}

const timers = new WeakMap();
async function copy(text, b) {
  try { await navigator.clipboard.writeText(text); } catch { byHand(text, b); return; }
  const prompt = b.dataset.copyFrom?.startsWith('ui-task-'), line = d.querySelector(`[data-said="${b.dataset.copyFrom}"]`), full = prompt ? 'Copied. Paste it into your AI chat.' : 'Copied.';
  announce(full);
  if (line) line.textContent = full;
  else {
    // The button keeps its size, so nothing around it moves.
    b.dataset.label ||= b.textContent; b.style.minWidth = `${b.getBoundingClientRect().width}px`; b.textContent = 'Copied';
  }
  clearTimeout(timers.get(b));
  timers.set(b, setTimeout(() => { if (line) line.textContent = ''; else { b.textContent = b.dataset.label; b.style.minWidth = ''; } }, line ? 6000 : 2200));
}

// The link carries the edition, so that a later edition can say that its text may differ. Other parts of the query are dropped.
function address(id) {
  const base = data.canonical || (location.protocol === 'file:' ? '' : location.origin);
  return base && `${base}/manifesto?edition=${encodeURIComponent(data.edition)}#${id}`;
}

// The words of a paragraph, without note numbers and buttons.
function wording(unit) {
  const copyOf = unit.querySelector('[data-unit]').cloneNode(true);
  copyOf.querySelectorAll('[data-ui],[data-note]').forEach((n) => n.remove());
  copyOf.querySelectorAll('br').forEach((n) => n.replaceWith('\n'));
  copyOf.querySelectorAll('q').forEach((n) => n.replaceWith(`“${n.textContent}”`));
  return copyOf.textContent.trim();
}

function draft(kind, back, para) {
  const values = {}, id = para?.dataset.para, quote = para && wording(para);
  let copied = '', withQuote = Boolean(quote);
  const head = [['Edition', data.edition], ...(id ? [['Text', data.title], ['Paragraph', id]] : [])];
  if (id) head.push(['Link', data.canonical ? address(id) : 'none yet, private preview']);
  const text = () => compose(kind, head, withQuote ? quote : null, values);
  const dirty = () => Object.values(values).some((v) => v.trim()) && text() !== copied;
  const me = dialog(id ? `Respond to ${id}` : FORMS[kind].title, back, dirty);
  const status = el('p', { className: 'status' }), fields = el('div'), out = el('a', { className: 'btn quiet', rel: 'noopener', target: '_blank' }), note = el('p', { className: 'note' });
  status.setAttribute('role', 'status');
  const area = el('textarea', { rows: 8, readOnly: true, hidden: true }); area.setAttribute('aria-label', 'Complete draft');
  const save = async () => {
    const t = text(); area.hidden = true;
    try { await navigator.clipboard.writeText(t); copied = t; me.question.hidden = true; status.textContent = 'Draft copied.'; return true; }
    catch { me.question.hidden = true; area.value = t; area.hidden = false; area.focus(); area.select(); status.textContent = BLOCKED; return false; }
  };
  const copyButton = button('Copy draft', 'btn', save);
  const paint = () => {
    fields.replaceChildren(...fieldsFor(kind, Boolean(id)).map(([key, label]) => {
      const input = el('textarea', { rows: 3, value: values[key] || '', id: `ui-f-${key}` });
      input.addEventListener('input', () => { values[key] = input.value; status.textContent = ''; area.hidden = true; });
      return el('p', { className: 'field-row' }, el('label', { htmlFor: input.id, textContent: label }), input);
    }));
    const gh = data[`gh${kind[0].toUpperCase()}${kind.slice(1)}`];
    out.remove(); if (gh) { out.href = gh; out.textContent = 'Open GitHub ↗'; copyButton.after(out); }
    note.textContent = gh ? 'This page sends nothing. Copy the draft, then paste it on GitHub yourself. Posts there are public, so leave out personal information.' : 'This page sends nothing and does not save the draft. Copy it to keep it.';
  };
  const touched = () => { status.textContent = ''; area.hidden = true; };
  const origin = el('select', { id: 'ui-f-origin' }, el('option', { value: '', textContent: 'No answer' }), ...ORIGINS.map((o) => el('option', { value: o, textContent: o }))), emerged = el('textarea', { id: 'ui-f-emerged', rows: 2 });
  origin.addEventListener('change', () => { values.origin = origin.value; touched(); });
  emerged.addEventListener('input', () => { values.emerged = emerged.value; touched(); });
  const extra = el('details', { className: 'extra' }, el('summary', { textContent: 'Two questions you can skip' }), ...[origin, emerged].map((input, i) => el('p', { className: 'field-row' }, el('label', { htmlFor: input.id, textContent: EXTRA[i][1] }), input)));
  if (id) {
    const q = el('blockquote', { textContent: quote }), more = button('Show the whole paragraph', 'link', () => { q.classList.toggle('all'); more.textContent = q.classList.contains('all') ? 'Show less' : 'Show the whole paragraph'; });
    const check = el('input', { type: 'checkbox', checked: withQuote }); check.addEventListener('change', () => { withQuote = check.checked; status.textContent = ''; area.hidden = true; });
    me.append(q, more, el('label', { className: 'check' }, check, ' Include this quote in the draft'));
    more.hidden = q.scrollHeight <= q.clientHeight + 1;
    const kinds = el('fieldset', { className: 'kinds' }, el('legend', { textContent: 'What do you want to write?' }));
    for (const [k, f] of Object.entries(FORMS)) {
      const r = el('input', { type: 'radio', name: 'ui-kind', value: k, checked: k === kind });
      r.addEventListener('change', () => { kind = k; status.textContent = ''; area.hidden = true; paint(); });
      kinds.append(el('label', { className: 'check' }, r, ` ${f.name}`));
    }
    me.append(kinds);
  }
  me.question.append(el('p', { textContent: 'You have not copied this draft. It will be lost if you close it.' }), el('div', { className: 'row' },
    button('Copy and close', 'btn', async () => { if (await save()) me.leave(true); }), button('Discard draft', 'btn quiet', () => me.leave(true)), button('Keep writing', 'btn quiet', () => { me.question.hidden = true; fields.querySelector('textarea').focus(); })));
  me.append(fields, extra, note, el('div', { className: 'row' }, copyButton, button('Close', 'btn quiet', () => me.leave())), status, area, me.question);
  paint();
  me.dirty = dirty;
  // On a touch screen the keyboard would cover the quote at once, so the first field waits for a tap.
  if (matchMedia('(hover: hover)').matches) fields.querySelector('textarea').focus();
}
addEventListener('beforeunload', (e) => { if (box?.dirty?.()) e.preventDefault(); });

d.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.copyFrom) copy(d.getElementById(b.dataset.copyFrom).textContent.trim(), b);
  if (b.dataset.draft) draft(b.dataset.draft, b);
  const para = b.closest('[data-para]'), id = para?.dataset.para;
  if (b.dataset.act === 'link') copy(address(id) || `${data.title}, edition ${data.edition}, ${id}`, b);
  if (b.dataset.act === 'draft') draft('question', b, para);
});

// A link to a question that is folded away opens the list.
const unfold = () => { let t = null; try { t = d.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { /* not an id */ } const fold = t?.closest('details:not([open])'); if (fold) { fold.open = true; t.scrollIntoView(); } };
addEventListener('hashchange', unfold); unfold();
