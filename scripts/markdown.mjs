// Turns this project's own documents into web pages. It knows only the Markdown they use and stops on anything else.
import { esc } from './model.mjs';

export const slug = (s) => s.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');

const headings = (s) => { let code = false; return s.split('\n').flatMap((l) => { if (l.startsWith('```')) code = !code; const h = !code && /^(#{1,3}) (.+)$/.exec(l); return h ? [[h[1].length, h[2]]] : []; }); };

// level moves the headings down and prefix keeps their ids apart when a document becomes part of a page.
export function toHtml(source, link, file, { level = 0, prefix = '', ids } = {}) {
  // A translation takes the anchors of the source, so a link to a rule leads to the same rule in every language.
  const heads = ids && headings(ids), own = ids && headings(source); let at = 0;
  if (ids && heads.map((h) => h[0]).join() !== own.map((h) => h[0]).join()) throw new Error(`${file}: the translation has other headings than the source (${own.map((h) => h[0]).join(' ')}, expected ${heads.map((h) => h[0]).join(' ')}).`);
  const inline = (s) => s.split(/(`[^`]+`)/).map((part) => (/^`.+`$/.test(part) ? `<code>${esc(part.slice(1, -1))}</code>`
    : esc(part).replace(/(\w)'(?=\w)/g, '$1’').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => { const to = link(u); return `<a href="${to}"${to.startsWith('https:') ? ' rel="noopener"' : ''}>${t}</a>`; }).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>'))).join('');
  const lines = source.replace(/<!--.*?-->\n?/g, '').split('\n'), out = [];
  const row = (l) => l.slice(1, -1).split('|').map((x) => inline(x.trim()));
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], h = /^(#{1,3}) (.+)$/.exec(l), take = (re) => { const a = []; while (i < lines.length && re.test(lines[i])) a.push(lines[i++]); i--; return a; };
    if (!l) continue;
    if (h) { const n = h[1].length + level; out.push(`<h${n} id="${h[1].length > 1 ? prefix : ''}${slug(ids ? heads[at++][1] : h[2])}">${inline(h[2])}</h${n}>`); }
    else if (l.startsWith('```')) { i++; const body = take(/^(?!```)/); i++; out.push(`<pre class="sample">${esc(body.join('\n'))}</pre>`); }
    else if (l.startsWith('| ')) { const [head, , ...rows] = take(/^\|/).map(row); out.push(`<div class="scroll"><table role="table"><thead role="rowgroup"><tr role="row">${head.map((x) => `<th scope="col" role="columnheader">${x}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.map((r) => `<tr role="row">${r.map((x, k) => `<td role="cell" data-label="${head[k].replace(/<[^>]+>/g, '')}">${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`); }
    else if (/^(- |\d+\. )/.test(l)) { const tag = l.startsWith('- ') ? 'ul' : 'ol', re = tag === 'ul' ? /^- / : /^\d+\. /; out.push(`<${tag}>${take(re).map((x) => `<li>${inline(x.replace(re, ''))}</li>`).join('')}</${tag}>`); }
    else if (/^(>|#|\s|\*(?!\*)|<)/.test(l)) throw new Error(`${file}, line "${l.slice(0, 60)}": this Markdown is not supported on the site.`);
    else out.push(`<p>${inline(l)}</p>`);
  }
  return out.join('\n');
}
