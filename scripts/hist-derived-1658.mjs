import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifyReceipt } from './heavy-job.mjs';

const [input, out] = process.argv.slice(2);
const revision = '9c29c236288d47b9ec67edc08c982ba3bdaaf8bc';
const request = 'hist-recon-1658-9c29c2362';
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
run('scripts/build-hist-admin-fill.mjs');
run('scripts/build-hist-admin-fill.mjs','--check');
run('scripts/build-border-coast.mjs');
run('scripts/build-hist-courses.mjs','--rebasis');
run('scripts/build-hist-courses.mjs','--check');
run('scripts/build-border-provenance.mjs','--gaps');
run('scripts/build-hist-admin-continuity.mjs','--check');
run('scripts/hist-fidelity.mjs','--update');
run('scripts/hist-continuity.mjs','--update');
run('scripts/data-assets.mjs','materialize','border-detail');
run('scripts/build-border-detail.mjs','--sets','hist-admin-fill');
const fillDir = 'data/border-detail';
const indexFile = 'index-hist-admin-fill.json';
const root = JSON.parse(read(join(fillDir,indexFile)));
const stats = root.stats.__HISTADMFILL;
assert.equal(stats.records,stats.refined,'Fill contains rows without official detail');
const assets = [...new Set(Object.values(root.sets.__HISTADMFILL).flatMap(e=>e[1].map(([name])=>name)))].sort();
const outputDetail = join(out,'fill-detail');
mkdirSync(outputDetail);
for (const file of [indexFile,...assets]) {
  assert.match(file,/^(index-hist-admin-fill|hist-admin-fill-[0-9a-f]{16})\.json$/);
  copyFileSync(join(fillDir,file),join(outputDetail,file));
}
const result = git('diff','--binary','--full-index','HEAD');
writeFileSync(join(out,'result.patch'),result);
writeFileSync(join(out,'receipt.json'),JSON.stringify({
  sourceRevision: revision,
  sourcePatchSha256: source.patchSha256,
  revision: git('rev-parse','HEAD').toString().trim(),
  patchSha256: digest(result),
  fillFiles: Object.fromEntries([indexFile,...assets].map(name=>[name,digest(read(join(outputDetail,name)))])),
},null,2)+'\n');
