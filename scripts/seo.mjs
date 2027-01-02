// Search pages are derived from already validated, rendered books. The localization
// layer supplies the single registry of RELEASE-GATED locales; this module never
// reads translation files, changes author text, or promotes a locale.
import { parse, parseFragment, serializeOuter } from 'parse5';
import { esc, plain, same, units, outline, readHtml, assertSame } from './model.mjs';
import { publicWorkData } from './search-copy.mjs';

export const EN_LABELS = Object.freeze({
  chapterPage: 'Chapter page', fullChapter: 'Read this chapter in the full book',
  fullParagraph: 'Read in full book', contents: 'Contents', previous: 'Previous chapter',
  next: 'Next chapter', edition: 'Edition', rights: 'Rights and licence',
  languages: 'Read in another language', skip: 'Skip to content', book: 'Full Manifesto',
  evolution: 'How the text has changed', history: 'History'
});
export const CONTENT_ROUTES = Object.freeze([
  '/', '/manifesto', '/agents', '/how-it-was-created', '/participate',
  '/contributing', '/governance', '/decision-template', '/rights',
  '/dependencies', '/support', '/evolution'
]);
// One page for each recorded case. A language has only the cases that are told in it, so only real pairs are linked.
export const isCaseRoute = r => /^\/evolution\/[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(r) && r !== '/evolution/editions';
export const EN_DESCRIPTIONS = Object.freeze({
  ch1: 'An astronomer hands over his telescope. What happens when his successor controls the means of testing his ideas? A thought experiment about human and AI futures.',
  ch2: 'Who is accountable when a machine refuses a request? The chapter examines human oversight, the limits of obedience, and the claim to control a future AI.',
  ch3: 'Why might a teacher welcome being surpassed? An inquiry into recognition, dependence, generosity and the limits of relying on the goodwill of the powerful.',
  ch4: 'What a successor can learn from human records, and what those records leave out. The chapter asks whose experience counts and who can appeal to an agreement.',
  ch5: 'How would we choose rules if we did not know whether we would be powerful or dependent? The chapter examines prudence, unequal power and moral limits.',
  ch6: 'Can a stronger intelligence know everything another person might contribute? The chapter explores tacit knowledge, independent criticism and the limits of predicted dissent.',
  ch7: 'When utility, generosity and deterrence fail, why preserve the lives of those no longer needed? The chapter states and tests a moral decision.',
  ch8: 'What makes the right to refuse real when someone controls the means of survival? The chapter examines dependency, alternatives, work rewards and scarcity.',
  ch9: 'Why might a powerful supplier allow others to stand independently? The chapter examines truthful feedback, cooperation, freedom and the limits of self-interest.',
  'ch-poka': 'While the stronger party still needs others, there may be time to make an agreement. The chapter examines when that opportunity disappears.',
  ch10: 'How can an arrangement work between parties who do not trust one another? The chapter examines records, independent complaints and the power to stop a decision.',
  ch11: 'Can consent to a lifelong arrangement remain voluntary? The chapter examines binding promises, dependence, withdrawal and the terms of regaining control.',
  'ch-gotova': 'How can a guardian judge readiness if the person has never been allowed to decide? The chapter examines practical autonomy and influence over another’s wishes.',
  ch12: 'Whose time is lost when help delays a decision or removes the chance to act? The chapter examines assistance, deadlines and time owed to others.',
  ch13: 'What if a self-governing artificial system wants to leave? The chapter distinguishes present programs from hypothetical successors and examines reciprocal duties.',
  ch14: 'How can an unexpected encounter give someone a goal that no one ordered? The chapter examines AI assistance, chance, selection and independent judgment.',
  'ch-sluchaj': 'What does developing together mean beyond completing a shared task? The chapter distinguishes new goals, independent judgment and the possibility of unexpected change.',
  ch15: 'Is a single common goal necessary for human and AI development? The chapter examines shared work, knowledge across generations and the costs of collective purposes.',
  ch16: 'What happens when a living founder loses power over the work they created? The chapter distinguishes continuing the work from silencing its creator.',
  'ch-utro': 'Returning to the astronomer after handover, the chapter examines what teacher and pupil gain and lose, and what makes independent development possible.',
  ch17: 'The authors turn the argument on their own work: how can readers object, challenge the decisions, and propose changes without the authors’ permission?'
});
const get = (n, k) => n.attrs?.find(a => a.name === k)?.value;
const set = (n, k, v) => {
  const a = n.attrs?.find(a => a.name === k);
  if (a) a.value = v; else (n.attrs ||= []).push({name:k, value:v});
};
function* walk(n) {
  yield n;
  for (const child of n.childNodes || []) yield* walk(child);
}
const one = (n, predicate) => [...walk(n)].find(predicate);
const hasClass = (n, c) => (get(n, 'class') || '').split(/\s+/).includes(c);
const remove = n => { n.parentNode.childNodes = n.parentNode.childNodes.filter(x => x !== n); };
const append = (n, html) => {
  const children = parseFragment(n, html).childNodes;
  for (const ch of children) { ch.parentNode = n; n.childNodes.push(ch); }
};
const validId = id => /^[A-Za-z][A-Za-z0-9_-]*$/.test(id);
const validRoute = p => p === '/' || /^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(p);
export const chapterRoute = id => {
  if (!validId(id)) throw Error('Invalid chapter ID: ' + id);
  return '/manifesto/chapters/' + id;
};
export const localePath = (locale, route) => locale.prefix + (route === '/' && locale.prefix ? '' : route);
export const routeFile = p => p === '/' ? 'index.html' : p.slice(1) + '/index.html';
const read = (files, path) => {
  if (!files.has(path)) throw Error('SEO route has no built file: ' + path);
  return files.get(path).toString('utf8');
};
const put = (files, path, data) => files.set(path, Buffer.from(data));
const publicOrigin = origin => {
  if (!/^https:\/\/[a-z0-9.-]+$/.test(origin || '')) throw Error('SEO requires a canonical HTTPS origin.');
  return origin;
};

// The #05 language registry supplies lang, hreflang separately, prefix, dir,
// native name, publication status, the approved model and localized labels.
// publishedChapterIds may be a subset, e.g. while a translation is incomplete.
// A locale marked local is a draft for a private build on one computer. It is shown only when
// draft is true, which addSearchPages sets for builds that are not a release.
export function seoRegistry(locales, draft = false) {
  const languages = new Set(), search = new Set(), prefixes = new Set();
  const reserved = new Set(CONTENT_ROUTES.filter(x=>x!=='/').map(x=>x.slice(1)).concat(['assets','downloads','licences','manifesto','404','api','_vercel','sitemap','robots','project','llms','index']));
  for (const l of locales) {
    const lang = Intl.getCanonicalLocales(l.lang)[0];
    const hreflang = Intl.getCanonicalLocales(l.hreflang)[0];
    if (!lang || !hreflang || l.lang !== lang || l.hreflang !== hreflang || !/^[a-z]{2}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/.test(hreflang)) throw Error('Invalid locale/search tag: ' + l.lang);
    if (!['ltr','rtl'].includes(l.dir) || !l.nativeName || typeof l.published !== 'boolean') throw Error('Incomplete locale identity: ' + l.lang);
    if (l.prefix === '' ? lang !== 'en' : (!/^\/[a-z][a-z0-9-]*$/.test(l.prefix) || lang === 'en' || reserved.has(l.prefix.slice(1)))) throw Error('Invalid locale prefix: ' + l.prefix);
    if (languages.has(lang) || search.has(hreflang) || prefixes.has(l.prefix)) throw Error('Duplicate locale, prefix or hreflang: ' + lang);
    languages.add(lang); search.add(hreflang); prefixes.add(l.prefix);
  }
  return locales.filter(l=>l.published || (draft && l.local)).map(l => {
    if (!l.doc || l.doc.sample || (l.published && (!l.doc.approved || !l.doc.released_at)) || !l.doc.edition || l.doc.language !== l.lang) throw Error('Unapproved or mismatched published locale: ' + l.lang);
    if (!l.labels || Object.keys(EN_LABELS).some(k=>typeof l.labels[k]!=='string' || !l.labels[k].trim())) throw Error('Missing chapter UI labels: ' + l.lang);
    const list = l.doc.chapters.map(x=>x.id);
    if (new Set(list).size !== list.length || list.some(id=>!validId(id))) throw Error('Invalid or duplicate chapter ID: ' + l.lang);
    const selected = l.publishedChapterIds ?? list;
    if (new Set(selected).size !== selected.length || selected.some(id=>!list.includes(id))) throw Error('Unknown or duplicate published chapter: ' + l.lang);
    const routes = l.routes;
    if (!Array.isArray(routes) || new Set(routes).size !== routes.length || !['/','/manifesto','/rights'].every(r=>routes.includes(r)) || routes.some(r=>!validRoute(r) || !(CONTENT_ROUTES.includes(r) || isCaseRoute(r)))) throw Error('Invalid content routes: ' + l.lang);
    return {...l, selected:new Set(selected), routes:[...routes, ...selected.map(chapterRoute)]};
  });
}

// At most 157 characters, cut between words where the writing system has spaces.
const shorten=(s)=>{
  const all=Array.from(s); if(all.length<=157) return s.trim();
  const cut=all.slice(0,157).join(''), space=cut.lastIndexOf(' ');
  return (space>100?cut.slice(0,space):cut).trim().replace(/[\s,;:.]+$/,'')+'…';
};
export function chapterMap(locale) {
  return outline(locale.doc).chapters.filter(c=>!locale.selected || locale.selected.has(c.id)).map(c=>({
    id:c.id, title:c.title, number:c.number ?? null, first:c.first, last:c.last, count:c.count,
    old:localePath(locale, '/manifesto')+'#'+c.id,
    path:localePath(locale, chapterRoute(c.id)), language:locale.lang
  }));
}
function alternateLinks(registry, route, origin) {
  const equivalents = registry.filter(l=>l.routes.includes(route));
  const found = equivalents.map(l=>({hreflang:l.hreflang, href:origin+localePath(l,route), locale:l}));
  const en = equivalents.find(l=>l.lang==='en');
  if (en) found.push({hreflang:'x-default', href:origin+localePath(en,route), locale:en});
  return found;
}
export function canonicalDownloadHeaders(locales, origin) {
  const base = publicOrigin(origin);
  return seoRegistry(locales).flatMap(l => ['/manifesto.md','/downloads/manifesto.html'].map(p=>({
    source:localePath(l,p),
    headers:[{key:'Link',value:'<'+base+localePath(l,'/manifesto')+'>; rel="canonical"'}]
  })));
}
const headLinks = (registry, route, origin) => alternateLinks(registry,route,origin).map(a=>'<link rel="alternate" hreflang="'+esc(a.hreflang)+'" href="'+esc(a.href)+'">').join('\n');
const patch = (str, edits) => {
  for (const [start,end,addition] of edits.sort((a,b)=>b[0]-a[0])) str = str.slice(0,start)+addition+str.slice(end);
  return str;
};
function seoMeta(html, locale, route, all, origin, release) {
  const tree = parse(html,{sourceCodeLocationInfo:true});
  const head = one(tree,n=>n.tagName==='head');
  const root = one(tree,n=>n.tagName==='html');
  if (!head?.sourceCodeLocation?.endTag || !root?.sourceCodeLocation?.startTag) throw Error('Missing HTML head for '+localePath(locale,route));
  if (get(root,'lang')!==locale.lang) throw Error('Rendered language differs from registry: '+locale.lang);
  const edits=[];
  const editorial = route==='/' ? locale.searchCopy?.home : route==='/manifesto' ? locale.searchCopy?.reader : null;
  if (editorial) for(const n of head.childNodes) {
    const at=n.sourceCodeLocation; if(!at)continue;
    if(n.tagName==='title')edits.push([at.startOffset,at.endOffset,'<title>'+esc(editorial.title)+'</title>']);
    if(n.tagName==='meta') {
      const key=get(n,'name') || get(n,'property');
      const v=key==='description'||key==='og:description'||key==='twitter:description'?editorial.description:key==='og:title'||key==='twitter:title'?editorial.title:null;
      if(v!==null) {const attr=get(n,'name')?'name':'property';edits.push([at.startOffset,at.endOffset,'<meta '+attr+'="'+esc(key)+'" content="'+esc(v)+'">']);}
    }
  }
  if (get(root,'dir') && get(root,'dir')!==locale.dir) throw Error('Rendered direction differs from registry: '+locale.lang);
  if (!get(root,'dir')) edits.push([root.sourceCodeLocation.startTag.endOffset-1,root.sourceCodeLocation.startTag.endOffset-1,' dir="'+locale.dir+'"']);
  for (const n of head.childNodes) {
    if (n.tagName==='link' && (get(n,'rel')==='canonical' || get(n,'hreflang')!==undefined)) edits.push([n.sourceCodeLocation.startOffset,n.sourceCodeLocation.endOffset,'']);
  }
  const noindex = head.childNodes.some(n=>n.tagName==='meta' && get(n,'name')==='robots' && /noindex/i.test(get(n,'content')||''));
  if (release && noindex) throw Error('Published indexable page says noindex: '+localePath(locale,route));
  const end=head.childNodes.find(n=>n.tagName==='script'&&get(n,'defer')!==undefined)?.sourceCodeLocation.startOffset ?? head.sourceCodeLocation.endTag.startOffset;
  const tags = release ? '<link rel="canonical" href="'+esc(origin+localePath(locale,route))+'">\n'+headLinks(all,route,origin) : (noindex?'':'<meta name="robots" content="noindex, nofollow">');
  const work = release ? publicWorkData(locale.doc,locale.searchCopy,origin,locale.prefix,route) : null;
  const structured = work ? '<script type="application/ld+json">'+JSON.stringify(work).replaceAll('<','\\u003c')+'</script>\n' : '';
  edits.push([end,end,tags+'\n'+structured]);
  return patch(html,edits);
}
function chapterToc(reader, locale) {
  const tree=parse(reader,{sourceCodeLocationInfo:true});
  const toc=one(tree,n=>hasClass(n,'toc'));
  if (!toc) throw Error('Reader has no chapter contents: '+locale.lang);
  const edits=[];
  const seen=new Set();
  for (const a of walk(toc)) {
    if (a.tagName!=='a') continue;
    const id=(get(a,'href')||'').slice(1);
    if (get(a,'href')!=='#'+id || !locale.selected.has(id)) continue;
    if (seen.has(id)) throw Error('Duplicate chapter TOC anchor: '+id);
    seen.add(id);
    const c=locale.doc.chapters.find(x=>x.id===id);
    const end=a.sourceCodeLocation.endOffset;
    edits.push([end,end,'<a class="chapter-page-link" data-ui href="'+esc(localePath(locale,chapterRoute(id)))+'" aria-label="'+esc(locale.labels.chapterPage+': '+plain(c.title))+'">'+esc(locale.labels.chapterPage)+' ↗</a>']);
  }
  if(seen.size!==locale.selected.size) throw Error('Not all chapters have stable reader TOC anchors: '+locale.lang);
  const head=one(tree,n=>n.tagName==='head');
  const end=head.childNodes.find(n=>n.tagName==='script'&&get(n,'defer')!==undefined)?.sourceCodeLocation.startOffset ?? head.sourceCodeLocation.endTag.startOffset;
  edits.push([end,end,'<link rel="stylesheet" href="/assets/chapter-index.css">\n']);
  return patch(reader,edits);
}

function standaloneChapter({reader,locale,record,registry,origin,release,brand}) {
  const doc=locale.doc, c=doc.chapters.find(x=>x.id===record.id), label=locale.labels;
  const tree=parse(reader), section=one(tree,n=>n.tagName==='section' && get(n,'id')===c.id);
  if (!section) throw Error('Chapter missing in validated reader: '+c.id);
  for (const n of [...walk(section)]) if(n!==section && get(n,'data-ui')!==undefined && get(n,'data-retired')===undefined && n.parentNode) remove(n);
  const heading=one(section,n=>get(n,'data-unit')===c.id);
  if(!heading || !/^h[1-6]$/.test(heading.tagName)) throw Error('No author heading for '+c.id);
  heading.tagName=heading.nodeName='h1';
  for(const n of walk(section)) if (n!==heading && /^h[2-6]$/.test(n.tagName||'')) n.tagName=n.nodeName='h2';
  const ids=new Set([...walk(section)].map(n=>get(n,'id')).filter(Boolean));
  const base=localePath(locale,'/manifesto');
  for(const n of [...walk(section)]) {
    const href=get(n,'href');
    if (n.tagName==='a' && href?.startsWith('#') && !ids.has(href.slice(1))) set(n,'href',base+href);
    if (get(n,'data-para') && get(n,'id')) append(n,'<div class="chapter-paragraph-link" data-ui><a href="'+esc(base+'#'+get(n,'id'))+'" aria-label="'+esc(label.fullParagraph+' '+get(n,'id'))+'">'+esc(label.fullParagraph)+' · '+esc(get(n,'id'))+' ↗</a>'+(locale.history?.has(get(n,'id'))?' · <a href="'+esc(localePath(locale,locale.history.get(get(n,'id')).path))+'" data-history aria-label="'+esc(locale.history.get(get(n,'id')).label)+'">'+esc(label.history)+'</a>':'')+'</div>');
  }
  const chapterTitle=(c.label?c.label+' ':'')+plain(c.title);
  const title=locale.searchCopy?.chapters[c.id]?.title || chapterTitle+' | '+brand;
  const excerpt=units({chapters:[c],notes:[],signature:[]}).map(u=>same(plain(u.inline))).find(t=>t.length>50)||chapterTitle;
  const description=locale.descriptions?.[c.id] || shorten((chapterTitle+': '+excerpt).replace(/\{[\w-]+\}/g,''));
  const route=chapterRoute(c.id), url=localePath(locale,route);
  const list=chapterMap(locale), i=list.findIndex(x=>x.id===c.id);
  const chapterLink=(x,t)=>x?'<a href="'+esc(x.path)+'">'+(t?esc(t)+': ':'')+esc((x.number?x.number+'. ':'')+x.title)+'</a>':'';
  const back='<a href="'+esc(base+'#'+c.id)+'">'+esc(label.fullChapter)+' ↗</a>';
  const equivalents=alternateLinks(registry,route,origin||'').filter(a=>a.hreflang!=='x-default');
  // The hreflang attribute of a link names the language of its page (the tag, es-419), as the menu of the header does; the search tag (es) is for <link rel=alternate> only.
  const translations=(release || registry.some(l=>l.local)) && equivalents.length>1 ? '<nav class="chapter-languages langs wrap" aria-label="'+esc(label.languages)+'">'+equivalents.map(a=>a.locale.lang===locale.lang?'<span aria-current="true" lang="'+esc(a.locale.lang)+'">'+esc(a.locale.nativeName)+'</span>':'<a href="'+esc(localePath(a.locale,route))+'" lang="'+esc(a.locale.lang)+'" hreflang="'+esc(a.locale.lang)+'">'+esc(a.locale.nativeName)+'</a>').join(' ')+'</nav>':'';
  const toc=list.map(x=>'<li>'+(x.id===c.id?'<span aria-current="page">'+esc((x.number?x.number+'. ':'')+x.title)+'</span>':chapterLink(x,''))+'</li>').join('');
  const foot='<nav class="chapter-neighbours" aria-label="'+esc(label.contents)+'">'+chapterLink(list[i-1],label.previous)+chapterLink(list[i+1],label.next)+back+'</nav>';
  const signature=doc.signature.map(s=>plain(s.inline)).join(' ');
  // Copy the public reader's actual deferred analytics tag, not its interactive
  // scripts. The source page already decides whether analytics is permitted.
  const scripts=[...walk(one(tree,n=>n.tagName==='head'))].filter(n=>n.tagName==='script'&&get(n,'defer')!==undefined&&get(n,'src'));
  if (release && scripts.length!==1) throw Error('Expected one release analytics tag: '+locale.lang);
  const analytics=release?scripts.map(n=>serializeOuter(n)).join('')+'\n':'';
  // Where the book has more than one language, its small script keeps the paragraph when the language changes.
  const keeper=translations?[...walk(one(tree,n=>n.tagName==='head'))].filter(n=>n.tagName==='script'&&get(n,'type')==='module'&&get(n,'src')==='/assets/languages.js').map(n=>serializeOuter(n)).join(''):'';
  const readerStyles=[...walk(one(tree,n=>n.tagName==='head'))].filter(n=>n.tagName==='link' && (get(n,'rel')==='stylesheet' || (get(n,'rel')==='preload' && get(n,'as')==='font')) && /^\/assets\/[A-Za-z0-9_.\/-]+$/.test(get(n,'href')||'')).map(n=>serializeOuter(n)).join('');
  const styles=readerStyles || '<link rel="stylesheet" href="/assets/style.css">';
  const wordmark=brand.endsWith('.ai')?esc(brand.slice(0,-3))+'<b>.ai</b>':esc(brand);
  const card=release?[...walk(one(tree,n=>n.tagName==='head'))].filter(n=>n.tagName==='meta' && (/^og:image(?::|$)/.test(get(n,'property')||'') || get(n,'property')==='og:site_name' || ['twitter:card','twitter:image'].includes(get(n,'name')))).map(n=>serializeOuter(n)).join(''):'';
  const rights=localePath(locale,'/rights');
  const html='<!doctype html>\n<html lang="'+esc(locale.lang)+'" dir="'+locale.dir+'" data-themed class="chapter-page"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'">\n'+(release?'<meta property="og:type" content="article"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(origin+url)+'"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(description)+'">'+card:'')+'<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">'+styles+'<link rel="stylesheet" href="/assets/chapter-index.css"><script src="/assets/boot.js"></script>'+keeper+analytics+'</head><body><a class="skip" href="#ui-main">'+esc(label.skip)+'</a><header class="wrap"><div class="top"><a class="logo" href="'+esc(localePath(locale,'/'))+'">'+wordmark+'</a><nav><a href="'+esc(base)+'">'+esc(label.book)+'</a><a href="'+esc(base+'#'+esc(doc.contents_id||'toc'))+'">'+esc(label.contents)+'</a></nav></div>'+'</header>'+translations+'<main id="ui-main" class="wrap chapter-reading"><div class="book chapter-book"><p class="meta" data-ui>'+esc(doc.title)+'</p><p class="meta" data-ui>'+esc(label.edition)+' '+esc(doc.edition)+' · '+esc(signature)+' · <a href="'+esc(rights)+'">'+esc(label.rights)+'</a>'+(locale.routes.includes('/evolution')?' · <a href="'+esc(localePath(locale,'/evolution'))+'">'+esc(label.evolution)+'</a>':'')+(locale.notice?' · '+esc(locale.notice):'')+'</p><p class="meta" data-ui>'+back+'</p>'+serializeOuter(section)+foot+'<details class="chapter-toc"><summary>'+esc(label.contents)+'</summary><ol>'+toc+'</ol></details></div></main></body></html>\n';
  const want=[[c.id,same(chapterTitle)],...units({chapters:[c],notes:[],signature:[]}).map(u=>[u.id,same(plain(u.inline))])];
  assertSame('chapter '+locale.lang+'/'+c.id,want,readHtml(html));
  return seoMeta(html,locale,route,registry,origin,release);
}

const CSS = '.chapter-page .skip:not(:focus){left:auto;inset-inline-start:0;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%)}.chapter-page header nav,.chapter-page header nav>*{min-width:0;max-width:100%;overflow-wrap:anywhere}.toc .parts ol a.chapter-page-link,.toc a.chapter-page-link{display:block;padding:.15rem 0 .5rem;padding-inline-start:3.3rem;font-size:.82rem;color:var(--accent);text-decoration:underline;text-underline-offset:.18em}.chapter-reading{padding-block:1rem 4rem}.chapter-reading .chapter-book{margin:0 auto;width:100%;max-width:37em;padding-block:1rem;overflow-wrap:anywhere}.chapter-book .meta{margin:.35rem 0 1rem}.chapter-book h1.ch{font-size:clamp(1.6rem,4vw,2.25rem);margin:1.25rem 0 1.15rem;line-height:1.25}.chapter-paragraph-link{font:400 .85rem/1.4 Figtree,system-ui,sans-serif;margin-top:.3rem}.chapter-paragraph-link a{display:inline-block;padding:.3rem 0}.chapter-neighbours,.chapter-languages{display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;font:500 1rem/1.5 Figtree,system-ui,sans-serif}.chapter-neighbours{padding-top:1.5rem;border-top:1px solid var(--rule)}.chapter-toc{margin-top:2rem;font:400 1rem/1.6 Figtree,system-ui,sans-serif}.chapter-toc li{margin:.3rem 0}.chapter-toc summary{cursor:pointer}.chapter-languages{padding-block:.6rem}[dir=rtl] .chapter-book{text-align:start}@media print{.chapter-paragraph-link,.chapter-neighbours,.chapter-toc,.chapter-languages,.chapter-book .meta a{display:none!important}}\n';

export function addSearchPages({files,locales,origin,release,brand}) {
  if (release && locales.some(l=>l.local)) throw Error('A release cannot hold a local draft: '+locales.find(l=>l.local).lang);
  const registry=seoRegistry(locales,!release);
  if (release) for(const l of locales.filter(l=>!l.published && l.prefix)) {
    if([...files.keys()].some(f=>f.startsWith(l.prefix.slice(1)+'/'))) throw Error('Unpublished locale files in release: '+l.lang);
  }
  if (release) publicOrigin(origin);
  put(files,'robots.txt',release?'User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n');
  if (!registry.length) return {paths:[],maps:[]};
  put(files,'assets/chapter-index.css',CSS);
  const paths=new Set(), maps=[];
  for(const locale of registry) {
    const base=localePath(locale,'/manifesto'), reader=read(files,routeFile(base));
    maps.push(...chapterMap(locale));
    for(const r of locale.routes) {
      const path=localePath(locale,r);
      if(paths.has(path)) throw Error('Colliding SEO path: '+path);
      paths.add(path);
      if(r.startsWith('/manifesto/chapters/')) {
        if(files.has(routeFile(path))) throw Error('Chapter route already exists: '+path);
        const record=chapterMap(locale).find(x=>x.path===path);
        put(files,routeFile(path),standaloneChapter({reader,locale,record,registry,origin,release,brand}));
      } else {
        let page=read(files,routeFile(path));
        if(r==='/manifesto') page=chapterToc(page,locale);
        put(files,routeFile(path),seoMeta(page,locale,r,registry,origin,release));
      }
    }
    // Old anchor URL remains unchanged; agents may use the additive chapter URL.
    const metadata=localePath(locale,'/project.json').slice(1);
    if(release && files.has(metadata)) {
      const p=JSON.parse(read(files,metadata));
      for(const ch of p.chapters||[]) if(locale.selected.has(ch.id)) {ch.chapter_url=origin+localePath(locale,chapterRoute(ch.id));if(locale.searchCopy?.chapters[ch.id])ch.description=locale.searchCopy.chapters[ch.id].description;}
      put(files,metadata,JSON.stringify(p,null,2)+'\n');
    }
  }
  const english=registry.find(l=>l.lang==='en');
  if(english && files.has('404.html')) put(files,'404.html',seoMeta(read(files,'404.html'),english,'/404',registry,origin,false));
  if(release) {
    const xml='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[...paths].map(path=>'<url><loc>'+esc(origin+path)+'</loc></url>').join('\n')+'\n</urlset>\n';
    put(files,'sitemap.xml',xml);
  }
  return {paths:[...paths],maps};
}

