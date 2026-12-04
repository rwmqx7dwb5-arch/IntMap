import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { discoverBundles, INLAND_KM, inlandKmFor, markRing, water } from '../../scripts/build-border-coast.mjs';

const [donorPath, scopePath, outputPath, revision] = process.argv.slice(2);
const out = resolve(outputPath);
const donor = resolve(donorPath);
const scope = resolve(scopePath);
const hash = value => createHash('sha256').update(value).digest('hex');
const read = path => readFileSync(path);
const json = path => JSON.parse(read(path));
const git = (...args) => execFileSync('git', args, { maxBuffer: 128 * 1024 * 1024 });
const run = (name, ...args) => execFileSync(process.execPath, [resolve('scripts', name + '.mjs'), ...args], { stdio: 'inherit' });
const fromHead = path => JSON.parse(git('show', 'HEAD:' + path));
const composed = json(join(out, 'receipt.json'));
assert.equal(composed.stage,'composition');
assert.equal(composed.revision,revision);
assert.equal(git('rev-parse','HEAD').toString().trim(),revision);

const archived = json(join(donor, 'receipt.json'));
assert.equal(archived.patchSha256,composed.checkpointPatchSha256);
const withheld = join(scope, 'withheld.json');
assert.equal(hash(read(withheld)),archived.input.withheldSha256);
const withheldDir = join(out,'source-withheld');
mkdirSync(withheldDir);
copyFileSync(withheld,join(withheldDir,'recon-withheld.json'));
process.env.INTMAP_HISTRECON_WITHHELD_DIR = withheldDir;

const marksFile = 'data/border-coast.js';
const decode = (path, global) => {
  const text = readFileSync(path,'utf8');
  assert.ok(text.startsWith('window.' + global + '='));
  return JSON.parse(text.slice(text.indexOf('=')+1,text.lastIndexOf(';')));
};
const marks = decode(marksFile,'__IMBCOAST');
const bundles = discoverBundles();
const additions = bundles.filter(bundle => !Object.hasOwn(marks.sets,bundle.key));
assert.deepEqual(additions.map(bundle=>bundle.key).sort(),['histadmarchivalregions','histadmdistricts']);
const coast = water();
for (const { file,global,key } of additions) {
  const path = 'data/' + file;
  const { rings } = decode(path,global);
  const cut = inlandKmFor(global);
  marks.sets[key] = { file:path,global,rings:rings.length,
    ...(cut !== INLAND_KM ? { inlandKm:cut } : {}),
    draw:rings.map(ring=>markRing(coast,ring,cut)) };
}
marks.src = 'derived: ' + bundles.map(bundle=>'data/' + bundle.file).join(' + ') + ' against data/coastline.json.gz';
marks.sets = Object.fromEntries(bundles.map(bundle=>[bundle.key,marks.sets[bundle.key]]));
writeFileSync(marksFile,'window.__IMBCOAST='+JSON.stringify(marks)+';\n');

run('build-hist-admin-archives','--check');
run('build-hist-admin-continuity');
run('build-hist-admin-continuity','--check');
run('build-hist-courses','--rebasis');
run('build-border-provenance','--gaps');
run('hist-fidelity','--update');
run('hist-continuity','--update');
run('hist-region-cover','--update');
run('hist-not-drawn','--tighten');
run('data-governance','--update');

const compare = (path, rows, key, directions) => {
  const before = fromHead(path)[rows], after = new Map(json(path)[rows].map(row=>[row[key],row]));
  return before.flatMap(row=>Object.entries(directions).flatMap(([field,direction])=>{
    const next = after.get(row[key]);
    assert.ok(next,path+' lost observation '+row[key]);
    if (row[field]===next[field]) return [];
    const delta = { observation:row[key],field,before:row[field],after:next[field] };
    assert.ok(direction*(next[field]-row[field])>=0,path+' regressed: '+JSON.stringify(delta));
    return [delta];
  }));
};
const coverage = compare('data/hist-fidelity.json','years','year',{pct:1,pctArea:1,polityLand:1,unitLand:1});
const continuity = compare('data/hist-continuity.json','dates','t',{kept:1,lostUnknown:-1});
const paths = git('diff','--name-only','-z','HEAD').toString('utf8').split('\0').filter(Boolean);
const allowed = new Set([
  ...composed.paths, 'data/hist-admin-continuity.json','data/hist-courses.js','data/border-provenance-gaps.json','data/hist-fidelity.json',
  'data/hist-continuity.json','data/hist-coverage-holes.json','data/hist-claims.json','data/data-facts.json',
  'data/governance-ledger.json','scripts/hist-region-cover-ledger.json','scripts/hist-not-drawn-loans.json',
]);
assert.ok(paths.every(path=>allowed.has(path)), 'Unexpected combined outputs: '+paths.filter(p=>!allowed.has(p)));
const patch = git('diff','--binary','--full-index','HEAD','--',...paths);
writeFileSync(join(out,'result.patch'),patch);
writeFileSync(join(out,'receipt.json'),JSON.stringify({
  ...composed, stage:'finalization', composedPatchSha256:composed.patchSha256,
  patchSha256:hash(patch),paths,coverage,continuity,
  coastRings:Object.values(marks.sets).reduce((sum,set)=>sum+set.rings,0),
  archivalSets:Object.fromEntries(additions.map(({key,file})=>[key,{
    sha256:hash(read('data/'+file)),rings:marks.sets[key].rings,
  }])),
},null,2)+'\n');
