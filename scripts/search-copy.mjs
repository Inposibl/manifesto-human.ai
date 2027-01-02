// Optional edition-bound editorial search metadata. It is never manuscript text.
// A new edition may not silently reuse an old chapter summary.
import { readFileSync } from 'node:fs';
import { file } from './languages.mjs';
import { contentHash, plain } from './model.mjs';
const string = (s,max) => typeof s === 'string' && Boolean(s.trim()) && s===s.trim() && [...s].length<=max && !/[<>\u0000-\u001f]/.test(s);
export function checkedSearchCopy(doc, record, expectedEdition) {
  if (!doc || doc.sample || doc.edition!==expectedEdition) throw Error('Search metadata edition differs from current book.');
  if (!record || record.edition!==doc.edition || record.language!==doc.language || record.content_sha256!==contentHash(doc)) throw Error('Search metadata is not bound to this exact edition, language and text.');
  const shape=(x,keys)=>x && typeof x==='object' && !Array.isArray(x) && JSON.stringify(Object.keys(x).sort())===JSON.stringify([...keys].sort());
  if (!shape(record,['edition','language','content_sha256','home','reader','chapters'])) throw Error('Search metadata has unexpected fields.');
  const pair=(x)=>(shape(x,['title','description']) && string(x.title,180) && string(x.description,220));
  if (!pair(record.home)||!pair(record.reader)) throw Error('Search metadata needs separate home and reader titles/descriptions.');
  const ids=doc.chapters.map(x=>x.id);
  if (!shape(record.chapters,ids)) throw Error('Search copy must cover exactly the chapters of this edition.');
  const desc=[record.home.description,record.reader.description],titles=[record.home.title,record.reader.title];
  for (const id of ids) {const x=record.chapters[id];if(!pair(x))throw Error('Invalid search metadata for '+id);titles.push(x.title);desc.push(x.description)}
  if(new Set(desc).size!==desc.length || new Set(titles).size!==titles.length)throw Error('Duplicate search titles or descriptions.');
  return record;
}
export function loadSearchCopy(localesDir,doc,requiredEdition) {
  if (!requiredEdition) return null;
  if (doc.edition!==requiredEdition) throw Error('The search visibility configuration is for '+requiredEdition+', not '+doc.edition+'.');
  const pathname=file(localesDir,doc.language+'/search-copy.json');
  let record;try{record=JSON.parse(readFileSync(pathname,'utf8'))}catch(e){throw Error('Missing or invalid edition-bound search copy for '+doc.language+': '+e.message)}
  return checkedSearchCopy(doc,record,requiredEdition);
}
// JSON-LD states only verifiable public bibliographic data. No invented author identity,
// ratings, scholarly endorsement, publisher, FAQs, or ranking promises.
export function publicWorkData(doc,copy,origin,prefix,route) {
  if (!copy || !doc.approved || !doc.released_at) return null;
  const bookUrl=origin+prefix+'/manifesto',url=origin+prefix+(route==='/'&&prefix?'':route);
  const work={ '@type':'CreativeWork','@id':bookUrl+'#work',name:doc.title.replaceAll('\u00a0',' '),url:bookUrl,inLanguage:doc.language,version:doc.edition,datePublished:doc.released_at,license:'https://creativecommons.org/licenses/by-sa/4.0/',creditText:doc.signature.map(u=>plain(u.inline)).join(' '),description:copy.reader.description};
  if(route==='/'||route==='/manifesto')return {'@context':'https://schema.org','@type':'WebPage',url,name:(route==='/'?copy.home:copy.reader).title,description:(route==='/'?copy.home:copy.reader).description,inLanguage:doc.language,mainEntity:work};
  const id=route.startsWith('/manifesto/chapters/')?route.slice('/manifesto/chapters/'.length):null;
  if(!id || !Object.hasOwn(copy.chapters,id))return null;
  return {'@context':'https://schema.org','@type':'CreativeWork',url,inLanguage:doc.language,name:copy.chapters[id].title,description:copy.chapters[id].description,isPartOf:work};
}
// IndexNow's key is a deliberately public domain-controllability file, not an account credential.
// The release operator submits only actually published URLs after verifying the public version.
export function indexNowFile(key, isRelease) {
  if (key === undefined || key === null) return null;
  if (typeof key!=='string' || !/^[a-f0-9]{32}$/.test(key)) throw Error('IndexNow public verification key must be 32 lowercase hex characters.');
  return isRelease ? {name:key+'.txt',body:key+'\n'} : null;
}
