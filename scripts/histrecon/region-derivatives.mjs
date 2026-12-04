import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [sourcePath, outputPath, priorTopManifestPath, expectedRevision, expectedRequest] = process.argv.slice(2);
assert.ok(sourcePath && outputPath && priorTopManifestPath);
assert.match(expectedRevision, /^[a-f0-9]{40}$/u);
assert.match(expectedRequest, /^[a-f0-9]{24}$/u);
const source=resolve(sourcePath), out=resolve(outputPath);
const cwd=resolve('.');
const mjs=p=>import(pathToFileURL(resolve('scripts',p)));
const json=p=>JSON.parse(readFileSync(p,'utf8'));
const read=p=>readFileSync(p);
const sha=value=>createHash('sha256').update(value).digest('hex');
const git=(...args)=>execFileSync('git',args,{maxBuffer:128*1024*1024});
const run=(name,...args)=>execFileSync(process.execPath,[resolve('scripts',name+'.mjs'),...args],{stdio:'inherit'});
const writeJson=(p,x)=>writeFileSync(p,JSON.stringify(x,null,2)+'\n');
const assertFile=(p,expected)=>assert.equal(sha(read(p)),expected,p);
const manifests='data-assets.json';
const bundleTop='data/hist-admin-recon.js', fill='data/hist-admin-fill.js';
const unaffected=['data/hist-admin-recon-east-asia.js','data/hist-admin-recon-sasia-oceania.js'];
const reconstructionPaths=new Set([bundleTop,...unaffected,...['','-east-asia','-sasia-oceania'].map(s=>'scripts/histrecon/atoms/catalogue-lock'+s+'.json'),'scripts/histrecon/region-governance-facts.mjs']);
const receipt=json(join(source,'receipt.json'));
const patchFile=join(source,'result.patch'), withheld=join(source,'withheld.json');
const { verifyReceipt }=await mjs('heavy-job.mjs');
assert.ok(verifyReceipt(receipt,'hist-recon-scoped',expectedRequest,{revision:expectedRevision,dataManifest:sha(read(manifests)),packageLock:sha(read('package-lock.json'))},read(patchFile)),'Wrong reconstruction receipt');
assertFile(withheld,receipt.withheldSha256);
assert.equal(git('status','--porcelain=v1','--untracked-files=no').length,0);
git('merge-base','--is-ancestor',expectedRevision,'HEAD');

const fillSources=process.env.INTMAP_HISTFILL_CACHE;
const naturalEarth=process.env.INTMAP_NE_ADMIN1;
assert.ok(fillSources && naturalEarth,'Provide the verified Wikidata and Natural Earth snapshots');
assertFile(join(fillSources,'p300-spans-ranked.json'),'84f8290636fe2fe643aa6fd2416bd23a0d9a77cded3f8f9c509c2d9c643f068a');
assertFile(join(fillSources,'p8119-spans-ranked.json'),'0fb13be1e20efaa5a19530255ee0e6f25dc68a527670a94ffa0315cf8459e8a0');
assertFile(naturalEarth,'22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5');

const shapeOrder=(path, isFill=false)=>{
  const s=readFileSync(path,'utf8');
  const data=JSON.parse(s.slice(s.indexOf('=')+1,s.lastIndexOf(';')));
  return data.feats.map(f=>sha(JSON.stringify([f[10],isFill?null:f[11],f[8].map(p=>p.map(i=>data.rings[i]))])));
};
const pathsToKeep=[bundleTop,fill,...unaffected];
const previous=Object.fromEntries(pathsToKeep.map(p=>[p,shapeOrder(p,p===fill)]));
const equalDetail=(p)=>JSON.stringify(previous[p])===JSON.stringify(shapeOrder(p,p===fill));
if (read(patchFile).length) {
  const paths=git('apply','--numstat','-z',patchFile).toString('utf8').split('\0').filter(Boolean).map(r=>r.split('\t')[2]);
  assert.ok(paths.length && paths.every(p=>reconstructionPaths.has(p)),'Unexpected reconstruction output');
  const ownedFiles = [bundleTop,'scripts/histrecon/atoms/catalogue-lock.json'];
  const selected = ownedFiles.filter(path => paths.includes(path)).map(path => '--include='+path);
  assert.ok(selected.length, 'The artifact changed no file for the requested region');
  git('apply','--check',...selected,patchFile);
  git('apply',...selected,patchFile);
}
for (const p of unaffected) assert.ok(equalDetail(p),'A separate region changed detailed geometry: '+p);
mkdirSync(out,{recursive:true});
process.env.INTMAP_HISTRECON_WITHHELD_DIR=join(out,'input-withheld');
mkdirSync(process.env.INTMAP_HISTRECON_WITHHELD_DIR,{recursive:true});
copyFileSync(withheld,join(process.env.INTMAP_HISTRECON_WITHHELD_DIR,'recon-withheld.json'));

run('build-hist-admin-fill');
run('build-hist-admin-fill','--check');
const iso='scripts/histadmin/iso3166-changes.json';
const continuityIndex='data/hist-admin-continuity.json';
const continuity=await mjs('build-hist-admin-continuity.mjs');
const observed=continuity.build(json(iso).countries,json(continuityIndex));
assert.deepEqual(observed.problems,[]);
if (JSON.stringify(observed.data)!==JSON.stringify(json(continuityIndex))) {
  writeFileSync(continuityIndex,JSON.stringify(observed.data)+'\n');
}
run('build-hist-admin-continuity','--check');
run('build-border-coast');
run('build-hist-courses','--rebasis');
run('build-hist-courses','--check');
run('build-border-provenance','--gaps');
run('build-border-provenance','--check');

run('data-assets','verify');
run('data-assets','materialize','border-detail');
const detailDir=resolve('data','border-detail');
const { filesUnder, digestOf, packSet }=await mjs('data-assets.mjs');
const priorManifest=json(priorTopManifestPath);
const detailSet=priorManifest.sets['border-detail'];
const reusable=equalDetail(bundleTop);
const changedDetailSets=[];
if (reusable) {
  const oldRoot=join(out,'top-reference');
  mkdirSync(oldRoot);
  copyFileSync(priorTopManifestPath,join(oldRoot,manifests));
  run('data-assets','pull','--root',oldRoot,'--set','border-detail');
  const previousDir=join(oldRoot,detailSet.path);
  const indexName='index-hist-admin-recon.json';
  const prefix=/^hist-admin-recon-[a-f0-9]{16}\.json$/;
  const idx=json(join(previousDir,indexName));
  const entries=idx.sets.__HISTADMRECON;
  assert.equal(idx.stats.__HISTADMRECON.refined,previous[bundleTop].length);
  const files=new Set(Object.values(entries).flatMap(e=>e[1].map(chunk=>chunk[0])));
  assert.ok(files.size && [...files].every(f=>prefix.test(f)));
  for (const f of readdirSync(detailDir)) if (prefix.test(f)&&!files.has(f)) unlinkSync(join(detailDir,f));
  for (const f of [indexName,...files]) copyFileSync(join(previousDir,f),join(detailDir,f));
} else changedDetailSets.push('hist-admin-recon');
if (!equalDetail(fill)) changedDetailSets.push('hist-admin-fill');
if (changedDetailSets.length) run('build-border-detail','--sets',changedDetailSets.join(','));
const { check: detailCheck }=await mjs('build-border-detail.mjs');
detailCheck(cwd);

const d=digestOf(detailDir,'dir');
const suffix=d.sha256.slice(0,12);
const payload=join(out,'asset');
mkdirSync(payload);
const asset='border-detail-'+suffix+'.tar.gz';
const packed=await packSet(detailDir,detailSet,join(payload,asset));
const m=json(manifests);
m.sets['border-detail']={...m.sets['border-detail'],...d,release:{tag:'data-border-detail-'+suffix,asset,...packed}};
writeJson(manifests,m);
run('data-assets','verify');
run('hist-fidelity','--update');
run('hist-continuity','--update');
run('hist-region-cover','--update');
run('hist-not-drawn','--tighten');
// The workflow uploads this candidate before running the final precision gate.
run('data-governance','--update');
run('data-governance','--check');


const historyFrom = path => JSON.parse(git('show',expectedRevision+':'+path).toString('utf8'));
const summarize = (path, collection, key, dimensions) => {
  const after = new Map(json(path)[collection].map(row => [row[key], row]));
  return historyFrom(path)[collection].flatMap(row => {
    const next = after.get(row[key]);
    assert.ok(next, path + ' lost a baseline observation at ' + row[key]);
    return dimensions.filter(name => row[name] !== next[name]).map(name => ({
      at: row[key], field: name, before: row[name], after: next[name],
    }));
  });
};
const coverageChanges = summarize('data/hist-fidelity.json','years','year',['pct','pctArea','polityLand','unitLand']);
const continuityChanges = summarize('data/hist-continuity.json','dates','t',['kept','lostUnknown']);

const derivedPaths=new Set([manifests,fill,continuityIndex,'data/border-coast.js','data/hist-courses.js','data/border-provenance-gaps.json','data/hist-fidelity.json','data/hist-continuity.json','data/hist-coverage-holes.json','data/hist-claims.json','data/data-facts.json','data/governance-ledger.json','scripts/hist-region-cover-ledger.json','scripts/hist-not-drawn-loans.json',...reconstructionPaths]);
const paths=git('diff','--name-only','HEAD').toString('utf8').trim().split('\n');
assert.ok(paths.every(p=>derivedPaths.has(p)),'Unexpected output '+paths.filter(p=>!derivedPaths.has(p)));
const result=git('diff','--binary','--full-index','HEAD','--',...paths);
writeFileSync(join(out,'result.patch'),result);
writeJson(join(out,'receipt.json'),{input:receipt,derivationRevision:git('rev-parse','HEAD').toString('utf8').trim(),patchSha256:sha(result),paths,asset:{content:d,release:m.sets['border-detail'].release},topRefinedReused:reusable?previous[bundleTop].length:0,recompiledDetailSets:changedDetailSets,coverageChanges,continuityChanges,assetFiles:filesUnder(detailDir).length});
