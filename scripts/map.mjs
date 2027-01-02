// Compares an imported book with a map of its source: the fingerprint of the file, the parts, the chapters
// and every paragraph with its id, its place and the fingerprint of its text. Spaces are folded, nothing else.
import { plain, sha256, units } from './model.mjs';

const text = (list) => plain(list).replace(/\s+/gu, ' ').trim();
// separator: how the language joins the label of a part and its title (import.part_separator in language.json), ". " by default.
export function checkMap(map, model, fileHash, separator = '. ') {
  const bad = [], same = (what, want, got) => { if (want !== got) bad.push(`${what}: the map says "${want}", the file has "${got}".`); }, one = (s) => String(s ?? '').replace(/\s+/gu, ' ').trim();
  if (fileHash && map.sha256 !== fileHash) bad.push(`The file is not the one the map describes: SHA-256 ${fileHash}, expected ${map.sha256}.`);
  same('Title', one(map.title), one(model.title)); same('Edition line', one(map.edition), one(model.edition_line)); same('Signature', one(map.signature), model.signature.map((s) => text(s.inline)).join(' '));
  same('Number of parts', map.parts.length, model.parts?.length ?? 0);
  map.parts.forEach((p, i) => {
    const mine = model.parts?.[i]; if (!mine) return;
    same(`Part ${i + 1}, id`, p.id, mine.id); if (![`${mine.label}${separator}${mine.title}`, `${mine.label}. ${mine.title}`, `${mine.label} ${mine.title}`, mine.title].map(one).includes(one(p.title))) same(`${p.id}, title`, one(p.title), one(`${mine.label}${separator}${mine.title}`));
    same(`${p.id}, number of chapters`, p.chapters.length, mine.chapters.length);
    p.chapters.forEach((c, k) => {
      const ch = model.chapters.find((x) => x.id === mine.chapters[k]); if (!ch) return;
      same(`${p.id}, chapter ${k + 1}, id`, c.id, ch.id); if (one(c.title) !== one(`${ch.label} ${text(ch.title)}`)) same(`${c.id}, title`, one(c.title), text(ch.title));
      const list = units({ chapters: [ch], notes: [], signature: [] });
      c.paragraphs.forEach((q, n) => {
        const u = list[n], place = n + 1;
        if (q.position !== undefined && q.position !== place) bad.push(`The map counts ${q.id} as paragraph ${q.position}, but it is paragraph ${place} of ${c.id}.`);
        if (!u) { bad.push(`${q.id}: the paragraph is missing from ${c.id}.`); return; }
        if (u.id !== q.id) bad.push(`${c.id}, paragraph ${n + 1}: the map says ${q.id}, the file has ${u.id}.`);
        else if (sha256(text(u.inline)) !== q.sha256_text) bad.push(`${q.id}: the text differs from the map. It begins "${text(u.inline).slice(0, 50)}".`);
      });
      for (const u of list.slice(c.paragraphs.length)) bad.push(`${u.id}: this paragraph of ${c.id} is not in the map.`);
    });
  });
  return bad.slice(0, 30);
}
