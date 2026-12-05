import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [destination]=process.argv.slice(2);
const paths=execFileSync('git',['diff','--name-only','-z','HEAD']).toString('utf8').split('\0').filter(Boolean);
const allowed=new Set(['data-assets.json','scripts/hist-not-drawn-loans.json','scripts/hist-region-cover-ledger.json','data/upstream-fingerprints.json']);
for(const path of paths) assert.ok(allowed.has(path)||/^data\/(?:hist-|border-|data-facts|governance-ledger)/u.test(path),path);
assert.ok(paths.includes('data-assets.json') && paths.includes('data/border-coast.js'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=Object.fromEntries(paths.map(path=>[path,{
  prior:sha(execFileSync('git',['show','HEAD:'+path],{maxBuffer:128*1024*1024})),
  after:sha(readFileSync(path)),
}]));
const {REVISION:revision,BASIS:basis,PRIOR:prior,REQUEST:request}=process.env;
const asset=JSON.parse(readFileSync('data-assets.json','utf8')).sets['border-detail'];
const patchSha256=sha(readFileSync(join(destination,'result.patch')));
writeFileSync(join(destination,'receipt.json'),JSON.stringify({revision,basis,prior,request,asset,patchSha256,files},null,2)+'\n');
