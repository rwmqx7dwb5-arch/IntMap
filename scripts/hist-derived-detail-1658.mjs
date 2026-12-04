import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NE_ADMIN1_RAW } from './build-border-detail.mjs';

const [checkpoint, output] = process.argv.slice(2);
const parent = '59050cc5b891e89148fe75ce2abcc5f1fd2ed3cd';
const patchHash = 'bc976e72bfc07f1552038020f78a1721ee81f2208a4ba552da1191bbcb75b3bc';
const governingHash = '22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5';
const scopedHash = '0f39cd5c6c8278ba2c56481a9176ec3e32742367a1099c5481b037fd6fba0458';
const reportHash = 'd4c95ce1b9e1421c29f852415880d95260ac4f2237a72815ff6e23e087b23d91';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const run = (...args) => execFileSync(process.execPath,args,{stdio:'inherit'});
const git = (...args) => execFileSync('git',args,{encoding:'utf8',maxBuffer:100_000_000}).trim();
const patch = join(checkpoint,'partial.patch');
const scoped = join(checkpoint,'arg-reconstruction.js');
const report = join(checkpoint,'report-ARG.json');
const parentReceipt = JSON.parse(readFileSync(join(checkpoint,'partial-receipt.json')));
assert.equal(parentReceipt.revision,parent);
assert.equal(parentReceipt.patchSha256,patchHash);
assert.equal(digest(readFileSync(patch)),patchHash);
assert.equal(digest(readFileSync(scoped)),scopedHash);
assert.equal(digest(readFileSync(report)),reportHash);
assert.equal(git('rev-parse','HEAD^'),parent);
assert.equal(git('status','--porcelain','--untracked-files=no'),'');
assert.equal(digest(readFileSync(NE_ADMIN1_RAW)),governingHash,'Natural Earth bytes differ from the input verified for the fill');
git('apply','--check',patch);
git('apply',patch);
const currentTop = 'data/hist-admin-recon.js';
const combined = readFileSync(currentTop);
run('scripts/data-assets.mjs','materialize','border-detail');
copyFileSync(scoped,currentTop);
try {
  run('scripts/build-border-detail.mjs','--sets','hist-admin-fill,hist-admin-recon');
} finally {
  writeFileSync(currentTop,combined);
}
const readDetail = name => readFileSync(join('data/border-detail', name));
function collect(family, global, dir) {
  const indexName = 'index-' + family + '.json';
  const index = JSON.parse(readDetail(indexName));
  const stats = index.stats[global];
  assert.equal(stats.refined,stats.records,family + ' contains rows without publisher detail');
  const filenames = [...new Set(Object.values(index.sets[global]).flatMap(entry=>entry[1].map(part=>part[0])))].sort();
  const target = join(output,dir);
  mkdirSync(target,{recursive:true});
  return Object.fromEntries([indexName,...filenames].map(name=>{
    assert.match(name,/^(index-hist-admin-(?:fill|recon)|hist-admin-(?:fill|recon)-[0-9a-f]{16})\.json$/);
    const bytes=readDetail(name);
    writeFileSync(join(target,name),bytes,{flag:'wx'});
    return [name,digest(bytes)];
  }));
}
const fillFiles = collect('hist-admin-fill','__HISTADMFILL','fill-detail');
const argFiles = collect('hist-admin-recon','__HISTADMRECON','arg-detail');
copyFileSync(scoped,join(output,'arg-reconstruction.js'));
copyFileSync(report,join(output,'report-ARG.json'));
copyFileSync(patch,join(output,'result.patch'));
writeFileSync(join(output,'receipt.json'),JSON.stringify({
  revision: git('rev-parse','HEAD'), sourceRevision: parent, patchSha256: patchHash,
  naturalEarthSha256:governingHash, scopeSha256:scopedHash, reportSha256:reportHash,
  fillFiles, argFiles,
},null,2)+'\n');

