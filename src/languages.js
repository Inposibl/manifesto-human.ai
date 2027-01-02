// Goes to the same place in another language. The links work without this script: it only adds the place on the page.
// Loaded only where the site has more than one language. Nothing is stored and nothing is sent.
const d = document, links = [...d.querySelectorAll('.langs a[hreflang]')];
const chapterOf = (e) => e?.closest('[data-chapter]');
const paras = [...d.querySelectorAll('[data-para]')], wide = matchMedia('(min-width: 1100px)');
const row = d.querySelector('.chapter-languages'); // stays at the top of a chapter page
const bar = () => (row ? row.offsetHeight + 8 : d.documentElement.hasAttribute('data-reader') ? (d.querySelector(wide.matches ? '.bar' : '.toc summary')?.offsetHeight || 0) + 8 : 0);
const target = () => { try { return d.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { return null; } };

// An address in the link counts while the reader stays there. After scrolling by hand, the paragraph at the top counts.
let quiet = true, rest = scrollY;
for (const ev of ['wheel', 'touchmove', 'pointerdown']) addEventListener(ev, (e) => { if (!e.target.closest?.('.langs')) quiet = false; }, { passive: true });
addEventListener('keydown', (e) => { if (/^(Arrow|Page|Home|End| $)/.test(e.key)) quiet = false; });
addEventListener('hashchange', () => { quiet = true; rest = scrollY; });
addEventListener('scroll', () => { if (quiet) rest = scrollY; }, { passive: true });
function here() {
  const t = target(), box = t?.getBoundingClientRect();
  if (t && box.bottom > 0 && box.top < innerHeight && (quiet || Math.abs(scrollY - rest) <= 40 || Math.abs(box.top - bar()) <= 48)) return t.id;
  if (!paras.length) return t?.id || '';
  // A paragraph of which less than a line is left in view does not count.
  if (scrollY <= 40) return ''; // The start of the page is the same place everywhere.
  const line = bar() + 4, p = paras.find((x) => x.getBoundingClientRect().bottom > line + 24), after = d.querySelector('#after-reading');
  // Below the signature the questions after reading are the place.
  if (after && after.getBoundingClientRect().top <= line) return ([...after.querySelectorAll('p[id]')].find((x) => x.getBoundingClientRect().bottom > line) || after).id;
  if (!p || (p === paras[0] && p.getBoundingClientRect().top > innerHeight * 0.6)) return '';
  return p.id;
}
// Moving the focus into the strip by keyboard can scroll the page. The place from before that counts, until the reader scrolls.
let held = ''; const inBar = () => Boolean(d.activeElement?.closest('.top, .langs'));
addEventListener('keydown', (e) => { if (e.key === 'Tab') { if (!held || !inBar()) held = here(); } else if (/^(Arrow|Page|Home|End)/.test(e.key)) held = ''; }, true);
for (const ev of ['wheel', 'touchmove', 'pointerdown']) addEventListener(ev, () => { held = ''; }, { passive: true, capture: true });
// Kept fresh before a press, so that a new tab, the menu of a link and a copied address get the place as well.
function aim() {
  const id = (inBar() && held) || here();
  for (const a of links) {
    a.dataset.page ||= a.getAttribute('href').split('#')[0];
    const lost = id && a.dataset.missing?.split(' ').includes(id);
    a.dataset.lost = lost ? id : ''; a.href = a.dataset.page + (id && !lost ? `#${id}` : '');
  }
  return id;
}
for (const a of links) {
  for (const ev of ['pointerenter', 'pointerdown', 'focus', 'contextmenu']) a.addEventListener(ev, aim);
  a.addEventListener('click', (e) => {
    const id = aim();
    if (a.dataset.lost) { // Said openly, with the nearest place that both languages have.
      e.preventDefault(); d.querySelector('.lang-note')?.remove();
      const p = d.createElement('p'), ch = chapterOf(d.getElementById(id)), to = d.createElement('a'), gone = a.dataset.missing.split(' ');
      p.className = 'lang-note'; p.setAttribute('role', 'status'); p.textContent = `${a.dataset.note.replace('{id}', id)} `;
      to.href = a.dataset.page + (ch && !gone.includes(ch.id) ? `#${ch.id}` : ''); to.hreflang = a.hreflang; to.textContent = a.dataset.nearest; p.append(to);
      a.closest('.top').append(p); to.focus(); return;
    }
    // The page that is left remembers the place, so Back leads to it. No entry is added to the history.
    if (id && paras.length && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0 && location.hash !== `#${id}`) history.replaceState(history.state, '', `#${id}`);
  });
}
const list = d.querySelector('.langs details');
if (list) {
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && list.open) { list.open = false; list.querySelector('summary').focus(); } });
  d.addEventListener('click', (e) => { if (!list.contains(e.target)) list.open = false; });
  list.addEventListener('focusout', (e) => { if (e.relatedTarget && !list.contains(e.relatedTarget)) list.open = false; });
}
