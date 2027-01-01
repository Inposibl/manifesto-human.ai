import { addSearchPages, localePath, routeFile, EN_LABELS } from '../scripts/seo.mjs';
const origin='https://manifesto-human.ai';
export const examples=[
 ['en','en','','ltr','English','A distinct test sentence.'],
 ['ru','ru','/ru','ltr','Русский','Это тестовая строка на русском языке.'],
 ['zh-Hans','zh-Hans','/zh','ltr','简体中文','这是一段测试文字。'],
 ['es-419','es','/es','ltr','Español','Una frase de prueba.'],
 ['pt-BR','pt-BR','/pt','ltr','Português','Uma frase de teste.'],
 ['hi','hi','/hi','ltr','हिन्दी','यह एक परीक्षण वाक्य है।'],
 ['ar','ar','/ar','rtl','العربية','هذه جملة اختبار عربية.'],
 ['ja','ja','/ja','ltr','日本語','これはテスト文章です。'],
 ['de','de','/de','ltr','Deutsch','Dies ist ein Testsatz.'],
 ['fr','fr','/fr','ltr','Français','Ceci est une phrase de test.']
];
// Synthetic models and labels: only tests, never user translations.
export const fixture=(x, missing=false,published=true)=>{
 const [lang,hreflang,prefix,dir,nativeName,text]=x;
 const cs=['ch-poka','ch-gotova'].slice(0,missing?1:2).map((id,i)=>({id,label:i?'II.':'I.',title:[text+' '+(i+1)],blocks:[{type:'p',id:'test-p'+(i+1),inline:[text+' '+(i+1)]}]}));
 const doc={language:lang,sample:false,approved:true,released_at:'2020-01-01',edition:'fixture',title:text,contents_id:'toc',chapters:cs,notes:[],signature:[{id:'sig-1',inline:['Fixture']}]};
 const labels=Object.fromEntries(Object.keys(EN_LABELS).map(k=>[k,text+' '+k]));
 return {lang,hreflang,prefix,dir,nativeName,published,doc,labels,routes:['/','/manifesto','/rights']};
};
const page=(l,release,reader=false)=>{
 const links=l.doc.chapters.map(c=>'<li><a href="#'+c.id+'">'+c.title[0]+'</a></li>').join('');
 const chapters=l.doc.chapters.map(c=>'<section id="'+c.id+'" data-chapter><h2 data-unit="'+c.id+'">'+c.label+' '+c.title[0]+'</h2>'+c.blocks.map(u=>'<div id="'+u.id+'" data-para="'+u.id+'"><p data-unit="'+u.id+'">'+u.inline[0]+'</p><div data-ui>Removed UI</div></div>').join('')+'</section>').join('');
 return '<!doctype html><html lang="'+l.lang+'" dir="'+l.dir+'"><head><title>'+l.doc.title+'</title><meta name="description" content="'+l.doc.title+'">'+(release?'<script defer src="/_vercel/insights/script.js"></script>':'<meta name="robots" content="noindex, nofollow">')+'</head><body>'+ (reader?'<details class="toc" id="toc"><ol>'+links+'</ol></details>'+chapters:'<main>'+l.doc.title+'</main>')+'</body></html>';
};
export const build=(locales,release=true)=>{
 const files=new Map();for(const l of locales.filter(x=>x.published))for(const r of l.routes)files.set(routeFile(localePath(l,r)),Buffer.from(page(l,release,r==='/manifesto')));
 const result=addSearchPages({files,locales,origin,brand:'fixture',release});return {files,result};
};
