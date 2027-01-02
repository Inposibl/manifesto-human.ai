import test from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { root } from './helpers.mjs';
import { spawnSync, spawn } from 'node:child_process';
import { once } from 'node:events';
test('CLI invoked through a symbolic path cannot silently skip document checks', () => {
  const d=mkdtempSync(join(tmpdir(),'manifest-cli-'));
  try {
    const alias=join(d,'docs.mjs'); symlinkSync(join(root,'scripts','docs.mjs'),alias);
    const x=spawnSync(process.execPath,[alias,'--check','--out',join(d,'empty')],{cwd:root,encoding:'utf8'});
    assert.equal(x.status,1,x.stdout+x.stderr);assert.match(x.stderr,/Out of date:/);
  }finally{rmSync(d,{recursive:true,force:true})}
});
test('local serve invoked through a symbolic path actually listens', async () => {
  const d=mkdtempSync(join(tmpdir(),'manifest-serve-'));const alias=join(d,'serve.mjs');symlinkSync(join(root,'scripts','serve.mjs'),alias);
  const child=spawn(process.execPath,[alias,'0',join(root,'dist')],{cwd:root,stdio:['ignore','pipe','pipe']});
  try{
    const listening=await new Promise((done,reject)=>{const timer=setTimeout(()=>reject(new Error('server did not report listening')),4000);child.stdout.on('data',x=>{if(String(x).includes('127.0.0.1')){clearTimeout(timer);done(String(x));}});child.on('error',e=>{clearTimeout(timer);reject(e)});child.on('exit',code=>{clearTimeout(timer);reject(new Error('server exited '+code))})});
    assert.match(listening,/127\.0\.0\.1/);
  }finally{child.kill('SIGTERM');await once(child,'exit').catch(()=>{});rmSync(d,{recursive:true,force:true})}
});
