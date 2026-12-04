import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifyReceipt } from './heavy-job.mjs';

const [input, out] = process.argv.slice(2);
const revision = '2287d35057ddd0043015111a984d8adcd3d4a809';
const request = 'c93c6a466bea2e3f5e97f613';
const read = p => readFileSync(p);
const digest = data => createHash('sha256').update(data).digest('hex');
const source = JSON.parse(read(join(input,'receipt.json')));
const patchPath = join(input,'result.patch');
const patch = read(patchPath);
const withheld = join(input,'withheld.json');
assert.ok(verifyReceipt(source,'hist-recon',request,{
  revision,
  dataManifest: digest(read('data-assets.json')),
  packageLock: digest(read('package-lock.json')),
},patch),'Cannot verify the reconstruction patch');
assert.equal(digest(read(withheld)),source.withheldSha256);
const git = (...args) => execFileSync('git',args,{maxBuffer:256*1024*1024});
assert.equal(git('status','--porcelain','--untracked-files=no').length,0);
if (patch.length) {
  const pathList = git('apply','--numstat',patchPath).toString().trim().split('\n').map(s=>s.split('\t').at(-1));
  const allowed = /^(data\/hist-admin-recon(?:-east-asia|-sasia-oceania)?\.js|scripts\/histrecon\/(?:atoms\/catalogue-lock(?:-east-asia|-sasia-oceania)?\.json|region-governance-facts\.mjs))$/;
  assert.ok(pathList.every(p=>allowed.test(p)),'Unexpected file in the reconstruction patch');
  git('apply','--check',patchPath);
  git('apply',patchPath);
}
mkdirSync(out,{recursive:true});
process.env.INTMAP_HISTRECON_WITHHELD_DIR = join(out,'withheld-input');
mkdirSync(process.env.INTMAP_HISTRECON_WITHHELD_DIR,{recursive:true});
copyFileSync(withheld,join(process.env.INTMAP_HISTRECON_WITHHELD_DIR,'recon-withheld.json'));
const run = (...args) => execFileSync(process.execPath,args,{stdio:'inherit'});
const wholePath = 'data/hist-admin-recon.js';
const scopedPath = join(out,'arg-reconstruction.js');
const parse = (s) => JSON.parse(s.slice(s.indexOf('=') + 1, s.lastIndexOf(';')));
const whole = parse(read(wholePath).toString('utf8'));
run('scripts/build-hist-admin-recon.mjs','--region','top-level','--only','ARG','--scope-out',scopedPath,'--report',join(out,'arg-report.json'));
const scoped = parse(read(scopedPath).toString('utf8'));
const target = 'recon:ARG';
assert.ok(scoped.feats.length && scoped.feats.every(f=>f[10] === target));
for (const field of ['v','tolerance','decimals','dateSemantics']) assert.deepEqual(scoped[field],whole[field]);
const entries = [whole,scoped].flatMap((bundle,source)=>bundle.feats.flatMap((row,index)=>
  (row[10] === target) === Boolean(source) ? [{bundle,row,index}] : []));
const date = f => f[2]*10000+f[3]*100+f[4];
const cmp = (a,b) => a<b ? -1 : a>b ? 1 : 0;
entries.sort(({row:a},{row:b})=>date(a)-date(b)||cmp(a[12],b[12])||cmp(a[11],b[11]));
const ringPool = new Map(), rings = [], dates = {}, feats = [];
for (const {bundle,row,index} of entries) {
  const shape = row[8].map(p=>p.map(i=>{
    const ring=bundle.rings[i], key=JSON.stringify(ring);
    if (!ringPool.has(key)) ringPool.set(key,rings.push(ring)-1);
    return ringPool.get(key);
  }));
  const copy=row.slice(); copy[8]=shape;
  dates[feats.length]=bundle.dates[index];
  feats.push(copy);
}
const combined='window.__HISTADMRECON='+JSON.stringify({...whole, dates, rings, feats,
  sources:{...whole.sources,[target]:scoped.sources[target]}})+';\n';
writeFileSync(wholePath,combined);
run('scripts/build-hist-admin-recon.mjs','--check');
const baselineClaims=JSON.parse(read('data/hist-fidelity.json')).claims;
run('scripts/build-hist-admin-fill.mjs');
run('scripts/build-hist-admin-fill.mjs','--check');
run('scripts/build-border-coast.mjs');
run('scripts/build-hist-courses.mjs','--rebasis');
run('scripts/build-hist-courses.mjs','--check');
run('scripts/build-border-provenance.mjs','--gaps');
run('scripts/build-hist-admin-continuity.mjs','--check');
run('scripts/hist-fidelity.mjs','--update');
const claims=JSON.parse(read('data/hist-fidelity.json')).claims;
for (const [kind,count] of Object.entries(baselineClaims)) {
  assert.ok(claims[kind] <= count, kind + ' overlaps grew from ' + count + ' to ' + claims[kind]);
}
run('scripts/hist-continuity.mjs','--update');
run('scripts/data-assets.mjs','materialize','border-detail');
writeFileSync(wholePath,read(scopedPath));
try { run('scripts/build-border-detail.mjs','--sets','hist-admin-fill,hist-admin-recon'); }
finally { writeFileSync(wholePath,combined); }
const fillDir = 'data/border-detail';
function collectDetail(family,global,output) {
  const indexFile = 'index-' + family + '.json';
  const root = JSON.parse(read(join(fillDir,indexFile)));
  const stats = root.stats[global];
  assert.equal(stats.records,stats.refined,family+' contains rows without official detail');
  const assets = [...new Set(Object.values(root.sets[global]).flatMap(e=>e[1].map(([name])=>name)))].sort();
  const dir = join(out,output);
  mkdirSync(dir);
  const hashes={};
  for (const name of [indexFile,...assets]) {
    assert.match(name,/^(index-hist-admin-(?:fill|recon)|hist-admin-(?:fill|recon)-[0-9a-f]{16})\.json$/);
    copyFileSync(join(fillDir,name),join(dir,name));
    hashes[name]=digest(read(join(dir,name)));
  }
  return hashes;
}
const fillFiles=collectDetail('hist-admin-fill','__HISTADMFILL','fill-detail');
const argFiles=collectDetail('hist-admin-recon','__HISTADMRECON','arg-detail');
const result = git('diff','--binary','--full-index','HEAD');
writeFileSync(join(out,'result.patch'),result);
writeFileSync(join(out,'receipt.json'),JSON.stringify({
  sourceRevision: revision,
  sourcePatchSha256: source.patchSha256,
  revision: git('rev-parse','HEAD').toString().trim(),
  patchSha256: digest(result),
  fillFiles, argFiles,
},null,2)+'\n');
