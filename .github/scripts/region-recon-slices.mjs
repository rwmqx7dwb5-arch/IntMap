import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTopLevelSlice } from '../../scripts/build-hist-admin-recon.mjs';
import { verifyReceipt } from '../../scripts/heavy-job.mjs';

const groups = {
  west: ['GHA-territories-1874', 'GHA-territories-1950', 'NGA-colonial-1861'],
  east: ['KEN-provinces-1895', 'UGA-provinces-1894'],
  central: ['COD', 'ZWE-colonial-1890'],
};
const names = ['bundle.js', 'withheld.json', 'lock.json', 'report.json'];
const topFile = 'data/hist-admin-recon.js';
const lockFile = 'scripts/histrecon/atoms/catalogue-lock.json';
const read = file => readFileSync(file);
const js = file => JSON.parse(read(file).toString('utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { maxBuffer: 128 * 1024 * 1024 });
const writeJson = (file, data) => writeFileSync(file, JSON.stringify(data) + '\n');
const hashes = directory => Object.fromEntries(names.map(file => [file, sha(read(join(directory, file)))]));
const input = () => ({
  revision: git('rev-parse','HEAD').toString().trim(),
  packageLock: sha(read('package-lock.json')),
  dataManifest: sha(read('data-assets.json')),
});
const asBundle = file => {
  const s = read(file).toString('utf8');
  return JSON.parse(s.slice(s.indexOf('=') + 1, s.lastIndexOf(';')));
};
const order = (p, q) => p.s - q.s || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0);
const [mode, target, partsPath, baselineTop, priorParts] = process.argv.slice(2);
const request = process.env.REQUEST, revision = process.env.REVISION;
assert.match(request, /^[a-f0-9]{24}$/u);
assert.equal(input().revision, revision);
process.env.INTMAP_HISTRECON_BUILD_DATE = new Date(Number(git('show','-s','--format=%ct',revision).toString().trim()) * 1000).toISOString().slice(0,10);

if (mode === 'produce') {
  const keys = groups[partsPath];
  assert.ok(keys, 'Unrecognized dossier group');
  await buildTopLevelSlice(keys, target);
  const report = js(join(target,'report.json'));
  assert.deepEqual(Object.keys(report.records).sort(), keys.slice().sort());
  writeJson(join(target,'receipt.json'), { group:partsPath, keys, request, ...input(), hashes:hashes(target) });
} else {
  assert.equal(mode,'assemble');
  const before = asBundle(topFile);
  const original = js(baselineTop);
  const allowedKeys = new Set(Object.values(groups).flat());
  const lock = js(lockFile);
  const reports = new Map();
  const newRows = [];
  const replacementHolds = [];
  const decode = (b, f, i) => ({
    f, source:b.sources[f[10]], dates:b.dates[i],
    polygon:f[8].map(p=>p.map(ri=>b.rings[ri])),
  });
  const statements = data => data.feats.map((f,i)=>decode(data,f,i));
  for (const [group, keys] of Object.entries(groups)) {
    const dir = join(partsPath,'hist-recon-slice-'+group);
    const receipt = js(join(dir,'receipt.json'));
    assert.deepEqual(receipt,{group,keys,request,...input(),hashes:hashes(dir)});
    const report = js(join(dir,'report.json'));
    assert.deepEqual(Object.keys(report.records).sort(),keys.slice().sort());
    for (const [key,row] of Object.entries(report.records)) reports.set(key,row);
    const part = asBundle(join(dir,'bundle.js'));
    assert.ok(part.feats.every(f=>keys.includes(f[10].slice('recon:'.length))));
    const withheld = js(join(dir,'withheld.json'));
    assert.ok(withheld.units.every(u=>keys.includes(u.key)));
    assert.equal(withheld.tolerance,original.tolerance);
    assert.equal(withheld.decimals,original.decimals);
    replacementHolds.push(...withheld.units);
    newRows.push(...statements(part));
    for (const [set,countries] of Object.entries(js(join(dir,'lock.json')).sets)) {
      for (const [country,ids] of Object.entries(countries)) assert.deepEqual(ids,lock.sets[set]?.[country],set+' '+country+' source catalogue changed');
    }
  }
  const owned = row => allowedKeys.has(row.f[10].slice('recon:'.length));
  const rowHash = r => sha(JSON.stringify([r.f.slice(0,8),r.f.slice(9),r.polygon,r.dates,r.source]));
  const ownBefore = statements(before).filter(owned);
  const kept = statements(before).filter(row=>!owned(row));
  const repr = rows => rows.map(rowHash).sort();
  const changed = JSON.stringify(repr(ownBefore)) !== JSON.stringify(repr(newRows));
  if (changed) {
    const dateOf = ({f}) => f[2]*10000 + f[3]*100 + f[4];
    const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
    const all = [...kept,...newRows].sort((a,b)=>dateOf(a)-dateOf(b) || cmp(a.f[12],b.f[12]) || cmp(a.f[11],b.f[11]));
    const rings = [], sources = {}, dates = {}, indices = new Map();
    const ringIndex = r => {
      const key = JSON.stringify(r);
      if (!indices.has(key)) { indices.set(key,rings.length); rings.push(r); }
      return indices.get(key);
    };
    const feats = all.map(({f,source,dates:when,polygon},i) => {
      if (sources[f[10]]) assert.deepEqual(sources[f[10]],source);
      else sources[f[10]]=source;
      if (when) dates[i]=when;
      return [...f.slice(0,8),polygon.map(p=>p.map(ringIndex)),...f.slice(9)];
    });
    const after={...before,rings,sources,dates,feats};
    assert.deepEqual(repr(statements(after).filter(r=>!owned(r))),repr(kept));
    writeFileSync(topFile,'window.__HISTADMRECON='+JSON.stringify(after)+';\n');
  }
  const previousRevision = 'ec102a85e5400d945dfde2695c26f8990c602484';
  const copy = region => {
    const name='hist-recon-region-'+region;
    const dir=join(priorParts,name);
    const receipt=js(join(dir,'receipt.json'));
    assert.ok(verifyReceipt(receipt,name,previousRevision.slice(0,24),{...input(),revision:previousRevision},read(join(dir,'result.patch'))));
    assert.equal(sha(read(join(dir,'withheld.json'))),receipt.withheldSha256);
    return js(join(dir,'withheld.json'));
  };
  const adoptedEast=copy('east-asia'), adoptedOceania=copy('sasia-oceania');
  const remaining=original.units.filter(row=>!allowedKeys.has(row.key));
  const withheld = {
    ...original,
    parts:['recon-withheld.top-level.json','recon-withheld.east-asia.json','recon-withheld.sasia-oceania.json'],
    units:[...remaining,...replacementHolds,...adoptedEast.units,...adoptedOceania.units].sort(order),
  };
  mkdirSync(target,{recursive:true});
  writeJson(join(target,'withheld.json'),withheld);
  const patch=git('diff','--binary','--full-index','HEAD','--',topFile);
  writeFileSync(join(target,'result.patch'),patch);
  writeJson(join(target,'receipt.json'),{
    version:1,name:'hist-recon-scoped',request,...input(),
    patchSha256:sha(patch),withheldSha256:sha(read(join(target,'withheld.json'))),
    dossierCount:reports.size,keptRows:kept.length,previousSelected:ownBefore.length,selected:newRows.length,
    changed,previousTopWithheld:original.units.length,withheld:withheld.units.length,
    reports:Object.fromEntries(reports),
  });
}
