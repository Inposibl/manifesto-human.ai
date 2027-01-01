const d = document, root = d.documentElement, EDITION = root.dataset.edition, KEY = 'mh-reader', PLACE = `mh-place-${EDITION}`;
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* optional */ } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* optional */ } } };
const $ = (s) => d.querySelector(s), SIZES = ['s', 'm', 'l', 'xl'];
const status = (t) => { $('#ui-status').textContent = t; };
const wide = matchMedia('(min-width: 1100px)');
// The bar that stays on screen: the header on wide displays, the contents strip on narrow ones.
const bar = () => $(wide.matches ? '.bar' : '.toc summary').offsetHeight + 8;
const paras = [...d.querySelectorAll('[data-para]')], chapters = [...d.querySelectorAll('[data-chapter]')];
const current = () => paras.find((p) => p.getBoundingClientRect().bottom > bar() + 4);
const go = (id) => { const t = d.getElementById(id); if (t) scrollTo({ top: t.getBoundingClientRect().top + scrollY - bar() - 12, behavior: 'instant' }); return t; };
const toc = $('.toc'), place = $('.place'), find = $('#ui-find'), hits = $('.hits');

// Settings keep the reader on the same paragraph when the text reflows: the first one that starts near the top, or the one being read.
const change = (f) => { const p = paras.find((x) => { const t = x.getBoundingClientRect().top; return t >= bar() - 12 && t < innerHeight / 3; }) || current(), y = p?.getBoundingClientRect().top; f(); if (p) scrollBy({ top: p.getBoundingClientRect().top - y, behavior: 'instant' }); };
const themeNow = () => root.dataset.theme || 'dark';
const paint = () => { $('[data-set=theme]').textContent = themeNow() === 'dark' ? 'Light' : 'Dark'; };
const save = () => store.set(KEY, { theme: root.dataset.theme, size: root.dataset.size });

// Messages stand in the text, above the place they are about, and never cover it.
function say(before, text, ...actions) {
  $('.say')?.remove();
  const box = d.createElement('div'), p = d.createElement('p'); box.className = 'say'; box.dataset.ui = ''; p.textContent = text; box.append(p);
  for (const [label, act] of [...actions, ['Dismiss', () => {}]]) {
    const b = d.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = label;
    b.addEventListener('click', () => { const h = box.offsetHeight, above = box.getBoundingClientRect().top < bar(); box.remove(); if (above) scrollBy({ top: -h, behavior: 'instant' }); act(); }); box.append(b);
  }
  before.before(box); status(text);
}
const openContents = () => { toc.open = true; };
const search = () => { openContents(); find.focus(); };

const after = $('#after-reading');
// Where am I: the chapter in the strip and in the contents.
let chapter;
const locate = () => {
  const line = bar() + 40, now = after?.getBoundingClientRect().top <= line ? undefined : chapters.findLast((c) => c.getBoundingClientRect().top <= line);
  if (now === chapter && chapter !== undefined) return;
  chapter = now ?? null;
  d.querySelectorAll('.toc nav [aria-current]').forEach((a) => a.removeAttribute('aria-current'));
  const a = now && $(`.toc nav a[href="#${now.id}"]`); a?.setAttribute('aria-current', 'true');
  $('.now').textContent = now ? a.querySelector('.no') ? a.textContent : `${chapters.indexOf(now) + 1} of ${chapters.length}: ${a.textContent}` : '';
  if (a && wide.matches) { const side = $('.tocbar'); side.scrollTop += a.getBoundingClientRect().top - side.getBoundingClientRect().top - side.clientHeight / 2; }
};

const options = (p, on) => { p.classList.toggle('on', on); p.querySelector('.opt').setAttribute('aria-expanded', String(p.classList.contains('on'))); };
d.addEventListener('click', (e) => {
  const set = e.target.closest('[data-set]')?.dataset.set;
  if (set === 'theme') { root.dataset.theme = themeNow() === 'dark' ? 'light' : 'dark'; paint(); save(); }
  if (set === 'bigger' || set === 'smaller') {
    const i = SIZES.indexOf(root.dataset.size || 'm') + (set === 'bigger' ? 1 : -1);
    if (SIZES[i]) { change(() => { root.dataset.size = SIZES[i]; }); save(); status(`Text size ${i + 1} of ${SIZES.length}`); }
  }
  if (set === 'reset') { change(() => { delete root.dataset.theme; delete root.dataset.size; }); store.del(KEY); paint(); status('Text size and colours are back to normal. Your place is kept.'); }
  const act = e.target.closest('[data-place]')?.dataset.place;
  if (act === 'go') { if (!wide.matches) toc.open = false; go(saved); }
  if (act === 'forget') { store.del(PLACE); forgotten = true; place.querySelector('span').textContent = 'Your place was forgotten and will not be saved on this visit.'; place.querySelectorAll('button').forEach((b) => { b.hidden = true; }); }
  if (e.target.closest('[data-act=options]')) { const p = e.target.closest('[data-para]'); d.querySelectorAll('.para.on').forEach((x) => x !== p && options(x, false)); options(p); }
  if (e.target.closest('.toc a') && !wide.matches) toc.open = false;
});

const fit = () => { toc.open = wide.matches; };
fit(); wide.addEventListener('change', fit);
d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && toc.open && !wide.matches) { toc.open = false; toc.querySelector('summary').focus(); } });

// Search reads the text on this page only.
let texts;
find.addEventListener('input', () => {
  const q = find.value.toLowerCase().replace(/\s+/g, ' ').trim(), nav = $('.toc nav');
  hits.hidden = q.length < 2; nav.hidden = !hits.hidden; hits.replaceChildren();
  if (hits.hidden) return;
  texts ||= paras.map((p) => p.querySelector('[data-unit]').textContent.replace(/\s+/g, ' '));
  const all = texts.map((t, i) => [t.toLowerCase().indexOf(q), i]).filter(([at, i]) => at >= 0 || paras[i].id.toLowerCase() === q);
  for (const [at, i] of all.slice(0, 20)) {
    const li = d.createElement('li'), a = d.createElement('a'), from = Math.max(0, at - 30);
    a.href = `#${paras[i].id}`; a.textContent = `${paras[i].id}: ${from ? '…' : ''}${texts[i].slice(from, Math.max(at, 0) + q.length + 50)}…`; li.append(a); hits.append(li);
  }
  const li = d.createElement('li'); li.textContent = all.length > 20 ? `First 20 of ${all.length} paragraphs` : all.length === 1 ? '1 paragraph' : `${all.length || 'No'} paragraphs`; hits.prepend(li); status(li.textContent);
});

const saved = store.get(PLACE), known = saved && d.getElementById(saved), type = performance.getEntriesByType('navigation')[0]?.type;
let forgotten = false, hold = true;
if (known) {
  const [words, jump] = [place.querySelector('span'), place.querySelector('[data-place=go]')]; place.hidden = false;
  words.textContent = 'Your last place, saved only in this browser:'; jump.textContent = `go to ${saved}`;
}
function arrive() {
  const raw = location.hash.slice(1); if (!raw) return false;
  let id = raw; try { id = decodeURIComponent(raw); } catch { /* shown as it came */ }
  const t = d.getElementById(id), made = new URLSearchParams(location.search).get('edition');
  if (!t) say($('.book').firstElementChild, `“${id.slice(0, 40)}” is not in edition ${EDITION}. It may belong to another edition. You are at the start of the text, not at the passage you were looking for.`, ['Open contents', openContents], ['Search the text', search]);
  else if (made && made !== EDITION && t.dataset.para) { say(t, `This link was made for edition ${made.slice(0, 20)}. You are reading edition ${EDITION}, where ${id} may say something else. Check a quotation before you rely on it.`, ['Search the text', search]); go(id); scrollBy({ top: -$('.say').offsetHeight - 12, behavior: 'instant' }); }
  else if (t.dataset.para) go(id);
  if (!t) scrollTo({ top: 0, behavior: 'instant' });
  if (t === toc) openContents();
  return true;
}
if (!arrive() && known && saved !== paras[0]?.id && type !== 'back_forward') {
  say(known, `You are back at ${saved}, where you stopped.`, ['Start from the beginning', () => scrollTo({ top: 0, behavior: 'instant' })]);
  go(saved); scrollBy({ top: -$('.say').offsetHeight - 12, behavior: 'instant' });
}
addEventListener('hashchange', arrive);
for (const ev of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(ev, () => { hold = false; }, { passive: true });
let timer, frame;
addEventListener('scroll', () => {
  frame ||= requestAnimationFrame(() => { frame = 0; locate(); });
  clearTimeout(timer); timer = setTimeout(() => { if (!hold && !forgotten) { const p = current(); if (p) store.set(PLACE, p.dataset.para); } }, 250);
}, { passive: true });
paint(); locate(); root.classList.add('ready');
// A full-book fragment can be laid out before the web fonts or module finish.
// Re-align an initial valid fragment only before the reader interacts.
const initialHash = location.hash;
if (initialHash && (!new URLSearchParams(location.search).get("edition") || new URLSearchParams(location.search).get("edition") === EDITION)) {
  const align = () => {
    if (!hold || location.hash !== initialHash) return;
    let id; try { id = decodeURIComponent(initialHash.slice(1)); } catch { return; }
    const t = d.getElementById(id);
    if (t?.dataset.para) go(id);
  };
  requestAnimationFrame(align);
  d.fonts?.ready.then(align);
  if (d.readyState !== "complete") addEventListener("load", align, { once: true });
}

