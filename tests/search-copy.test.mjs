import test from 'node:test';
import assert from 'node:assert/strict';
import { contentHash, readHtml } from '../scripts/model.mjs';
import { checkedSearchCopy, publicWorkData, indexNowFile } from '../scripts/search-copy.mjs';
import { build, fixture, examples } from './seo-fixture.mjs';
const make=()=>{
 const l=fixture(examples[0]),doc=l.doc;
 const copy={edition:doc.edition,language:doc.language,content_sha256:contentHash(doc),home:{title:'Fixture project',description:'A neutral description of the fixture project.'},reader:{title:'Fixture complete text',description:'The complete fixture text and its stable addresses.'},chapters:Object.fromEntries(doc.chapters.map((c,i)=>[c.id,{title:c.title[0]+' chapter '+i,description:'An independently described fixture chapter '+i}]))};
 return {l,doc,copy};
};
test('search copy covers exactly one edition, language, content fingerprint and unique titles/descriptions',()=>{
 const {doc,copy}=make();assert.equal(checkedSearchCopy(doc,copy,doc.edition),copy);
 for (const wrong of [
  {...copy,edition:'other'}, {...copy,language:'ru'},{...copy,content_sha256:'0'.repeat(64)},
  {...copy,chapters:{...copy.chapters,foreign:{title:'X',description:'Y'}}},
  {...copy,chapters:{[doc.chapters[0].id]:copy.chapters[doc.chapters[0].id]}},
  {...copy,home:{...copy.home,title:copy.reader.title}},
  {...copy,home:{...copy.home,description:'<script>bad</script>'}},
 ]) assert.throws(()=>checkedSearchCopy(doc,wrong,doc.edition));
 assert.throws(()=>checkedSearchCopy({...doc,title:'changed'},copy,doc.edition));
});
test('released metadata disambiguates home and reader, includes public work data and preserves chapter body',()=>{
 const {l,doc,copy}=make();l.searchCopy=checkedSearchCopy(doc,copy,doc.edition);l.descriptions=Object.fromEntries(Object.entries(copy.chapters).map(([id,x])=>[id,x.description]));
 const {files}=build([l]),home=files.get('index.html').toString(),reader=files.get('manifesto/index.html').toString(),chapter=files.get('manifesto/chapters/ch-poka/index.html').toString(),ld=s=>JSON.parse(s.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
 assert.ok(home.includes('<title>'+copy.home.title+'</title>'));assert.ok(reader.includes('<title>'+copy.reader.title+'</title>'));assert.ok(chapter.includes('<title>'+copy.chapters['ch-poka'].title+'</title>'));assert.ok(chapter.includes(copy.chapters['ch-poka'].description));
 assert.equal(ld(home).mainEntity.name,doc.title);assert.equal(ld(chapter).isPartOf.version,doc.edition);assert.equal(ld(chapter).isPartOf.license,'https://creativecommons.org/licenses/by-sa/4.0/');
 assert.deepEqual(readHtml(chapter).map(x=>x[0]),['ch-poka','test-p1']);
 const preview=build([l],false).files;for(const html of ['index.html','manifesto/index.html','manifesto/chapters/ch-poka/index.html']){const t=preview.get(html).toString();assert.match(t,/noindex, nofollow/);assert.doesNotMatch(t,/application\/ld\+json/)}
 assert.equal(publicWorkData({...doc,approved:false},copy,'https://example.com','','/manifesto'),null);
});

test('IndexNow verification file is absent in protected/local previews and is not a credential',()=>{
 const key='abcdef0123456789'.repeat(2);
 assert.equal(indexNowFile(key,false),null);
 assert.deepEqual(indexNowFile(key,true),{name:key+'.txt',body:key+'\n'});
 assert.equal(indexNowFile(undefined,true),null);
 assert.throws(()=>indexNowFile('../secret',true));
});
