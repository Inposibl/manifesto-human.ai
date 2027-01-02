import { t } from './text.js';
// Filters of the records. They work together, the address keeps the choice, and nothing is sent or stored.
const d = document, form = d.querySelector('.filters'), fields = [...form.querySelectorAll('[data-filter]')], items = [...d.querySelectorAll('.records > li')], reset = form.querySelector('[data-reset]'), said = form.querySelector('[role=status]');
const fits = (li, k, v) => !v || (k === 'place' ? li.dataset.places.split(' ') : [li.dataset[k]]).includes(v);
function show(keep) {
  const on = fields.map((f) => [f.dataset.filter, f.value]); let n = 0;
  for (const li of items) { const good = on.every(([k, v]) => fits(li, k, v)); li.hidden = !good; if (good) n++; }
  for (const g of d.querySelectorAll('[data-group]')) g.hidden = !g.querySelector('.records > li:not([hidden])');
  const some = on.some(([, v]) => v); reset.hidden = !some;
  said.textContent = !n ? t('evolution.filter_none') : some ? t('evolution.filter_shown', { n: n, total: items.length }) : '';
  const q = new URLSearchParams(location.search); for (const [k, v] of on) if (v) q.set(k, v); else q.delete(k);
  const search = q.size ? `?${q}` : ''; if (keep) history.replaceState(history.state, '', location.pathname + search + location.hash);
  for (const a of d.querySelectorAll('.langs a[hreflang]')) { a.dataset.page = a.pathname + search; a.href = a.dataset.page; }
}
// A value from an old link that is not in the list stays visible as the choice, so the empty result explains itself.
function read() {
  const q = new URLSearchParams(location.search);
  for (const f of fields) { const v = (q.get(f.dataset.filter) || '').slice(0, 60); f.querySelector('[data-odd]')?.remove(); if (v && ![...f.options].some((o) => o.value === v)) { const o = new Option(v, v); o.dataset.odd = ''; f.add(o); } f.value = v; }
}
for (const f of fields) f.addEventListener('change', () => show(true));
form.addEventListener('submit', (e) => e.preventDefault());
reset.addEventListener('click', () => { for (const f of fields) f.value = ''; show(true); fields[0].focus(); });
addEventListener('pageshow', () => { read(); show(false); });
addEventListener('popstate', () => { read(); show(false); });
