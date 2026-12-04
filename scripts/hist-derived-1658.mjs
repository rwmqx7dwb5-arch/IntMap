import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';

const [checkpoint, out] = process.argv.slice(2);
const revision = '2287d35057ddd0043015111a984d8adcd3d4a809';
const read = p => readFileSync(p);
const digest = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git',args,{maxBuffer:256*1024*1024});
assert.equal(git('status','--porcelain','--untracked-files=no').length,0);
const parent = '30b15a27e3f003729b47fe098a01888c5c89f4b8';
const checkpointHash = 'e6e7bcdde5653a828bb06c92ec0c226373432a16d56520d76b9e0648e9b63012';
const checkpointScopeHash = '03c02ea7915a46d07a977b85e799e1fa8da208ee636bc0ded9b12323ed02521c';
const patch = join(checkpoint,'partial.patch');
const receipt = JSON.parse(read(join(checkpoint,'partial-receipt.json')));
assert.equal(receipt.revision,parent);
assert.equal(receipt.patchSha256,checkpointHash);
assert.equal(digest(read(patch)),checkpointHash);
assert.equal(digest(read(join(checkpoint,'arg-reconstruction.js'))),checkpointScopeHash);
const naturalEarthPath = join(process.env.RUNNER_TEMP,'intmap-derived-ne.geojson');
const naturalEarthSha256 = '22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5';
assert.equal(digest(read(naturalEarthPath)),naturalEarthSha256);
process.env.INTMAP_NE_ADMIN1 = naturalEarthPath;
const disputeSource = read('.cloud-input-lacar/ohm-2941568.json');
const disputeSourceSha256 = '5a6613d975592cae9ded9ac71d7c9c5babd892dd1e407b6bcd5d2b73991d6ced';
assert.equal(digest(disputeSource),disputeSourceSha256);
const relationCache = join(tmpdir(),'ohm-adm34-cache','rel');
mkdirSync(relationCache,{recursive:true});
writeFileSync(join(relationCache,'2941568.json'),disputeSource,{flag:'wx'});
const checkpointTop = 'data/hist-admin-recon.js';
git('apply','--check','--include='+checkpointTop,patch);
git('apply','--include='+checkpointTop,patch);
const inputs = {
  'recon-withheld.top-level.json': '6df5b138e0872df4b0854798d90ba6f93bb8ab2e8a608928c63a9df6b61133b9',
  'recon-withheld.east-asia.json': '1d5237198a12dcee8ace50febc419bfe9ec2533688ff62ca854e46c40abc7fd6',
  'recon-withheld.sasia-oceania.json': 'd615c6154dcacf795323bf8f22d6d1301dff32db30ef3a92568f1a82cdb97e27',
};
const source = { patchSha256: digest(Buffer.from(JSON.stringify(inputs))) };
const parts = Object.entries(inputs).map(([name,hash])=>{
  const raw=gunzipSync(read('.cloud-input-lacar/'+name+'.gz'));
  assert.equal(digest(raw),hash,'Withheld seed hash mismatch: '+name);
  return JSON.parse(raw);
});
mkdirSync(out,{recursive:true});
process.env.INTMAP_HISTRECON_WITHHELD_DIR = join(out,'withheld-input');
mkdirSync(process.env.INTMAP_HISTRECON_WITHHELD_DIR,{recursive:true});
const run = (...args) => execFileSync(process.execPath,args,{stdio:'inherit'});
try {
const scopedHeld = [];
for (const country of ['ARG','VEN','COL']) {
  const report=join(out,'report-'+country+'.json'), held=join(out,'withheld-'+country+'.json');
  const args=['scripts/build-hist-admin-recon.mjs','--region','top-level','--only',country,'--scope-withheld',held,'--report',report];
  if (country==='ARG') args.push('--scope-out',join(out,'arg-reconstruction.js'));
  run(...args);
  scopedHeld.push(...JSON.parse(read(held)).units);
}
const keys=new Set(['ARG','VEN','COL-departments-1910']);
const units=parts.flatMap(part=>part.units).filter(unit=>!keys.has(unit.key));
units.push(...scopedHeld.filter(unit=>keys.has(unit.key)));
units.sort((a,b)=>a.s-b.s||a.key.localeCompare(b.key));
writeFileSync(join(process.env.INTMAP_HISTRECON_WITHHELD_DIR,'recon-withheld.json'),JSON.stringify({
  ...parts[0],parts:Object.keys(inputs),units,
})+'\n');
const wholePath = 'data/hist-admin-recon.js';
const scopedPath = join(out,'arg-reconstruction.js');
const parse = (s) => JSON.parse(s.slice(s.indexOf('=') + 1, s.lastIndexOf(';')));
const whole = parse(read(wholePath).toString('utf8'));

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
assert.equal(combined,read(wholePath).toString('utf8'),'Updated inputs changed the checkpoint reconstruction');
writeFileSync(wholePath,combined);
run('scripts/build-hist-admin-recon.mjs','--check');
const baselineClaims=JSON.parse(read('data/hist-fidelity.json')).claims;
run('scripts/build-hist-admin-fill.mjs');
const fillVerified = new Promise(resolve => {
  const child=spawn(process.execPath,['scripts/build-hist-admin-fill.mjs','--check'],{stdio:'inherit'});
  child.once('error',()=>resolve(false));
  child.once('exit',code=>resolve(code===0));
});
run('scripts/build-border-coast.mjs');
run('scripts/build-hist-courses.mjs','--rebasis');
run('scripts/build-hist-courses.mjs','--check');
run('scripts/build-border-provenance.mjs','--gaps');
try {
  run('scripts/build-hist-admin-continuity.mjs','--check');
} catch {
  run('scripts/build-hist-admin-continuity.mjs');
  run('scripts/build-hist-admin-continuity.mjs','--check');
}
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
assert.ok(await fillVerified,'The fill must pass its independent verification');
const result = git('diff','--binary','--full-index','HEAD');
writeFileSync(join(out,'result.patch'),result);
writeFileSync(join(out,'receipt.json'),JSON.stringify({
  sourceRevision: revision,
  sourcePatchSha256: source.patchSha256,
  checkpointSha256: checkpointHash,
  naturalEarthSha256,
  disputeSourceSha256,
  revision: git('rev-parse','HEAD').toString().trim(),
  patchSha256: digest(result),
  fillFiles, argFiles,
},null,2)+'\n');
} catch (error) {
  const patch=git('diff','--binary','--full-index','HEAD');
  writeFileSync(join(out,'partial.patch'),patch);
  writeFileSync(join(out,'partial-receipt.json'),JSON.stringify({
    revision:git('rev-parse','HEAD').toString().trim(),
    patchSha256:digest(patch),reason:error.message,
  },null,2)+'\n');
  throw error;
}
