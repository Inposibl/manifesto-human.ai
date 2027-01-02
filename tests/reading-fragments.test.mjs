import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { root, temp, runReal, run } from './helpers.mjs';
import { readMarkdown, readHtml, sha256 } from '../scripts/model.mjs';
import { start } from '../scripts/serve.mjs';

const prefixes = ['', '/ru', '/es', '/zh', '/zh-hant-tw'];
const path = url => new URL(url, 'https://manifesto-human.ai').pathname;
async function verify(dist, published, prefixes) {
  const server = await start(0, dist), base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const prefix of prefixes) {
      const get = async p => { const r = await fetch(base + path(p)); assert.equal(r.status, 200, p); return { r, b: Buffer.from(await r.arrayBuffer()) }; };
      const meta = JSON.parse((await get(prefix + '/project.json')).b), idx = await get(meta.reading_fragments.index), index = idx.b.toString('utf8');
      assert.match(idx.r.headers.get('content-type'), /^text\/plain; charset=utf-8$/);
      assert.match(idx.r.headers.get('x-robots-tag'), /noindex/);
      const whole = (await get(prefix + '/manifesto.md')).b.toString('utf8'), want = readMarkdown(whole), have = [], pieces = meta.reading_fragments.fragments;
      const plain = await get(meta.reading_fragments.plain);
      assert.equal(plain.r.headers.get('content-type'),'text/plain; charset=utf-8');
      assert.equal(plain.b.toString('utf8'),whole);
      assert.equal(pieces.length, meta.chapters.length + 1);
      assert.deepEqual(pieces.map(x=>x.id), [...meta.chapters.map(x=>x.id), 'closing']);
      assert.equal(pieces.reduce((n,x)=>n+x.paragraphs,0), meta.complete_text.body.count);
      for (const [i,f] of pieces.entries()) {
        const { r,b } = await get(f.url), text=b.toString('utf8'), parsed=readMarkdown(text);
        const txt = await get(f.plain_url);
        assert.equal(txt.r.headers.get('content-type'),'text/plain; charset=utf-8');
        assert.deepEqual(txt.b,b); assert.ok(index.includes(f.plain_url));
        assert.equal(f.position,i+1); assert.equal(b.length,f.bytes); assert.equal(sha256(b),f.sha256); assert.equal(text.trimEnd().split('\n').at(-1),f.last_line);
        assert.equal(r.headers.get('content-type'),'text/markdown; charset=utf-8'); assert.match(r.headers.get('x-robots-tag'),/noindex/);
        assert.deepEqual(parsed.map(x=>x[0]),f.units); assert.ok(index.includes(f.url) && index.includes(f.units.join(', ')) && index.includes(f.last_line));
        if (f.id!=='closing') { assert.equal(f.last_line,`END-FRAGMENT ${meta.edition} ${meta.language} ${f.id}`); assert.ok(!text.includes(meta.complete_text.last_line_of_markdown)); }
        else { assert.equal(f.last_line,meta.complete_text.last_line_of_markdown); if(published) assert.deepEqual(f.units,['sig-1','after-reading','need-to-develop','limits-of-care']); }
        have.push(...parsed);
      }
      const batches=meta.reading_fragments.batches, viaBatches=[];
      assert.ok(batches.length <= 20);
      for (const batch of batches) {
        const {r,b}=await get(batch.url);
        assert.equal(r.headers.get('content-type'),'text/plain; charset=utf-8');
        assert.equal(sha256(b),batch.sha256); assert.equal(b.length,batch.bytes);
        const parsed=readMarkdown(b.toString('utf8'));
        assert.deepEqual(parsed.map(x=>x[0]),batch.units);
        assert.equal(b.toString('utf8').trimEnd().split('\n').at(-1),batch.last_line);
        assert.ok(index.includes(batch.url)); viaBatches.push(...parsed);
      }
      assert.deepEqual(viaBatches,want);
      if(published) assert.equal(batches.length,5);
      assert.deepEqual(have,want,prefix); assert.equal(new Set(have.map(x=>x[0])).size,have.length);
      assert.deepEqual(have,readHtml((await get(prefix+'/manifesto')).b.toString('utf8')));
      const guide=(await get(prefix+'/llms.txt')).b.toString('utf8'); assert.ok(guide.includes(meta.reading_fragments.index));
      if (published) { const home=(await get(prefix||'/')).b.toString('utf8'), agents=(await get(prefix+'/agents')).b.toString('utf8'); assert.ok(home.includes(meta.reading_fragments.index) && agents.includes(meta.reading_fragments.index)); assert.equal(pieces.length,22); for(const batch of batches) assert.ok(home.includes(batch.url)&&agents.includes(batch.url)&&guide.includes(batch.url)); }
      // A final line and the last question alone must not pass the ordered-ID coverage check.
      assert.notDeepEqual(readMarkdown((await get(pieces.at(-1).url)).b.toString('utf8')),want);
      if(published && prefix==='/ru') { const partial=whole.split('\n').slice(0,423).join('\n'); assert.notDeepEqual(readMarkdown(partial),want); assert.ok(!partial.trimEnd().endsWith(meta.complete_text.last_line_of_markdown)); }
    }
  } finally { server.closeAllConnections?.(); server.close(); }
}

test('short sections recover every approved unit in all five languages, exact ordered IDs and signatures/questions', async()=>{
 const dist=temp()+'/dist', r=runReal('build.mjs',['--release','--out',dist]); assert.equal(r.code,0,r.text); await verify(dist,true,prefixes);
 const sitemap=readFileSync(dist+'/sitemap.xml','utf8'); assert.doesNotMatch(sitemap,/\/reading\//); assert.equal((sitemap.match(/<loc>/g)||[]).length,235);
});
test('preview sample also retains all notes and signature without claiming publication',async()=>{
 const dist=temp()+'/dist', r=run('build.mjs',['--out',dist]); assert.equal(r.code,0,r.text); await verify(dist,false,['']);
});
