import test, {before} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync} from 'node:fs';
import {parse} from 'parse5';
import {root,temp,read,runReal} from './helpers.mjs';
import {expected,readHtml,units,plain,same} from '../scripts/model.mjs';
import {addSearchPages,seoRegistry,chapterMap,localePath,routeFile,chapterRoute,canonicalDownloadHeaders,EN_LABELS,CONTENT_ROUTES} from '../scripts/seo.mjs';

import {examples,fixture,build} from './seo-fixture.mjs';
import {locales,build as buildSet} from './fixtures.mjs';
import {checkRelease} from './release-checks.mjs';
const origin='https://manifesto-human.ai',dist=temp()+'/dist',m=JSON.parse(read(root+'/manifesto/manifesto.json'));
const cfg=JSON.parse(read(root+'/site.config.json'));
const get=(f)=>read(dist+'/'+f);
const hrefs=html=>[...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map(x=>[x[1],x[2]]);
const canonical=html=>[...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map(x=>x[1]);
const sitemap=xml=>[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(x=>x[1]);
const track=html=>(html.match(/\/_vercel\/insights\/script\.js/g)||[]).length;
const en={lang:'en',hreflang:'en',prefix:'',dir:'ltr',nativeName:'English',published:true,doc:m,labels:EN_LABELS,routes:CONTENT_ROUTES};
// English alone, whatever else the project has published. The release as it stands is checked further down.
before(()=>{const r=buildSet(locales([]),['--release'],dist);assert.equal(r.code,0,r.text);});

test('the release as it stands: 33 pages for each published language, paired, counted once and complete',()=>{
 const out=temp()+'/dist',r=runReal('build.mjs',['--release','--out',out]);assert.equal(r.code,0,r.text);
 checkRelease(out,JSON.parse(read(root+'/locales/registry.json')).published);checkRelease(dist,['en']);
});

test('all 21 chapter pages preserve exact authoritative content and stable IDs',()=>{
 const map=chapterMap(en), reader=get('manifesto/index.html');
 assert.equal(map.length,21); assert.equal(map.reduce((n,x)=>n+x.count,0),245);
 assert.ok(map.find(x=>x.id==='ch-poka'));assert.ok(map.find(x=>x.id==='ch-gotova'));
 assert.deepEqual(readHtml(reader),expected(m));
 const bodies=[], titles=new Set(),desc=new Set();
 for(const c of m.chapters) {
   const route=chapterRoute(c.id),html=get(routeFile(route)), want=units({chapters:[c],notes:[],signature:[]}).map(u=>[u.id,same(plain(u.inline))]);
   assert.deepEqual(readHtml(html),[[c.id,same((c.label||'')+' '+plain(c.title))],...want],c.id);
   bodies.push(...want.map(x=>x[0]));
   assert.ok(reader.includes('href="#'+c.id+'"'),c.id);
   assert.ok(reader.includes('class="chapter-page-link" data-ui href="'+route+'"'),c.id);
   assert.ok(html.includes('href="/manifesto#'+c.id+'"'),c.id);
   for(const [id] of want) assert.ok(html.includes('href="/manifesto#'+id+'"'),id);
   assert.deepEqual(canonical(html),[origin+route]);assert.deepEqual(hrefs(html),[['en',origin+route],['x-default',origin+route]]);
   assert.equal(track(html),1); assert.match(html,/<html lang="en" dir="ltr"/);
   assert.doesNotMatch(html,/data-unit="(?:sig-1|need-to-develop|limits-of-care|after-reading)"/);
   const title=/<title>([^<]+)<\/title>/.exec(html)[1],description=/<meta name="description" content="([^"]+)">/.exec(html)[1];
   assert.ok(title.includes(plain(c.title).replaceAll('&','&amp;')));assert.ok(description.length>45);
   assert.ok(!titles.has(title) && !desc.has(description));titles.add(title);desc.add(description);
 }
 assert.equal(new Set(bodies).size,245);assert.deepEqual(bodies,units({...m,signature:[],notes:[]}).map(u=>u.id));
 assert.equal(track(get('downloads/manifesto.html')),0);assert.equal(track(get('404.html')),0);
 const p=JSON.parse(get('project.json'));for(const h of p.chapters){assert.equal(h.url,origin+'/manifesto#'+h.id);assert.equal(h.chapter_url,origin+chapterRoute(h.id));}
});

test('sitemap contains only the canonical, existing and indexable pages; no download or fabricated lastmod',()=>{
 const xml=get('sitemap.xml'),urls=sitemap(xml),cases=readdirSync(`${root}/docs/evolution/cases`).filter(f=>f.endsWith('.json')).map(f=>`/evolution/${f.slice(0,-5)}`),want=[...CONTENT_ROUTES,...m.chapters.map(c=>chapterRoute(c.id)),...cases].map(r=>origin+r);
 assert.deepEqual([...urls].sort(),[...want].sort());assert.equal(new Set(urls).size,33+cases.length);assert.doesNotMatch(xml,/<lastmod>/);for(const u of urls)assert.doesNotMatch(u,/[?#]|downloads|404|project\.json|llms\.txt|manifesto\.md/);
 assert.equal(get('robots.txt'),'User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n');
 for(const u of urls){const html=get(routeFile(u.slice(origin.length)));assert.deepEqual(canonical(html),[u]);assert.doesNotMatch(html,/<meta name="robots" content="noindex/);assert.equal(track(html),1);}
 for(const rule of canonicalDownloadHeaders([en],origin)){
   const h=JSON.parse(read(root+'/vercel.json')).headers.find(x=>x.source===rule.source);assert.deepEqual(h.headers.find(x=>x.key==='Link'),rule.headers[0]);
 }
 const headers=JSON.parse(read(root+'/vercel.json')).headers;
 assert.ok(headers.some(h=>h.missing?.some(x=>x.type==='host'&&x.value==='manifesto-human.ai')&&h.headers.some(x=>x.key==='X-Robots-Tag'&&x.value==='noindex, nofollow')));
});

test('ten simulated published languages: all chapter ID pairs reciprocal, accurate tags, RTL and Unicode',()=>{
 const locales=examples.map(x=>fixture(x));const {files,result}=build(locales);
 assert.equal(result.paths.length,50); assert.equal(result.maps.length,20);
 const urls=sitemap(files.get('sitemap.xml').toString());assert.equal(urls.length,50);
 for(const l of locales)for(const path of result.paths.filter(p=>l.prefix?p===l.prefix||p.startsWith(l.prefix+'/'):!examples.slice(1).some(x=>p===x[2]||p.startsWith(x[2]+'/')))) {
   const html=files.get(routeFile(path)).toString(), route=l.prefix?path.slice(l.prefix.length)||'/':path;
   assert.deepEqual(canonical(html),[origin+path]);
   assert.deepEqual(hrefs(html),[...locales.map(a=>[a.hreflang,origin+localePath(a,route)]),['x-default',origin+route]]);
   assert.ok(html.includes('lang="'+l.lang+'" dir="'+l.dir+'"'));assert.equal(track(html),1);
   if(route.startsWith('/manifesto/chapters/')) {assert.ok(html.includes(l.doc.chapters[0].title[0].slice(0,-1)));assert.ok(html.includes('href="'+localePath(l,'/manifesto')+'#test-p'));assert.equal(hrefs(html).length,11);}
 }
 const links=canonicalDownloadHeaders(locales,origin);assert.equal(links.length,20);assert.ok(links.some(x=>x.source==='/ru/downloads/manifesto.html'&&x.headers[0].value==='<'+origin+'/ru/manifesto>; rel="canonical"'));
});

test('unreleased language and missing chapter cannot enter public URLs or alternate cluster, removed language is gone',()=>{
 const locs=examples.map(x=>fixture(x,x[0]==='ja',x[0]!=='fr'));
 const {files,result}=build(locs);
 assert.ok(!result.paths.some(p=>p.startsWith('/fr')||p==='/ja/manifesto/chapters/ch-gotova'));
 const en2=files.get('manifesto/chapters/ch-gotova/index.html').toString();
 assert.ok(!hrefs(en2).some(x=>['ja','fr'].includes(x[0])));
 assert.ok(hrefs(files.get('manifesto/chapters/ch-poka/index.html').toString()).some(x=>x[0]==='ja'));
 assert.ok(!files.has('fr/index.html'));assert.ok(!files.has('ja/manifesto/chapters/ch-gotova/index.html'));
 assert.ok(!sitemap(files.get('sitemap.xml').toString()).some(u=>u.startsWith(origin+'/fr')));
 const removed=build(locs.filter(l=>l.lang!=='ru'));assert.ok(![...removed.files.keys()].some(k=>k.startsWith('ru/')));
 const reader=removed.files.get('manifesto/index.html').toString();assert.ok(!hrefs(reader).some(x=>x[0]==='ru'));
 const bad=locs.map(l=>l.lang==='fr'?{...l,published:true,doc:{...l.doc,approved:false}}:l);assert.throws(()=>seoRegistry(bad),/Unapproved/);
 assert.throws(()=>seoRegistry([locs[0],{...locs[1],prefix:'/manifesto'}]),/Invalid locale prefix/);
 assert.throws(()=>seoRegistry([locs[0],{...locs[1],prefix:''}]),/Invalid locale prefix/);
 assert.throws(()=>seoRegistry([locs[0],{...locs[1],hreflang:'en'}]),/Duplicate/);
 assert.throws(()=>seoRegistry([locs[0],{...locs[1],hreflang:'es-419'}]),/Invalid locale\/search tag/);
 assert.throws(()=>seoRegistry([{...locs[0],publishedChapterIds:['ch-unknown']}]),/Unknown/);
});

test('private preview has no sitemap, canonical, alternate or analytics; draft locale files fail closed',()=>{
 const locs=examples.map(x=>fixture(x,false,x[0]==='en'));
 const {files}=build(locs,false);assert.ok(!files.has('sitemap.xml'));assert.equal(files.get('robots.txt').toString(),'User-agent: *\nDisallow: /\n');
 const html=files.get('manifesto/chapters/ch-poka/index.html').toString();assert.match(html,/noindex, nofollow/);assert.equal(canonical(html).length,0);assert.equal(hrefs(html).length,0);assert.equal(track(html),0);
 const leaked=new Map([['fr/index.html',Buffer.from('private fixture')]]);
 assert.throws(()=>addSearchPages({files:leaked,locales:locs,origin,brand:'fixture',release:true}),/Unpublished locale files/);
});

