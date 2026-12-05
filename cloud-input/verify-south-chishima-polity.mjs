import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';

const [base, auditPath, mode] = process.argv.slice(2);
assert.match(base, /^[0-9a-f]{40}$/);
assert.ok(auditPath);
const resolveHere = file => pathToFileURL(resolve(file));
const { bboxOf, mpArea } = await import(resolveHere('scripts/cshapes/cuts.mjs'));
const { applyReview } = await import(resolveHere('scripts/build-cshapes.mjs'));
const clip = createRequire(resolveHere('scripts/build-cshapes.mjs'))('polygon-clipping');
const bundle = bytes => JSON.parse(bytes.slice(bytes.indexOf('=') + 1, bytes.lastIndexOf(';')));
const file = name => readFileSync(name, 'utf8').replaceAll('\r\n', '\n');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fromBase = name => execFileSync('git', ['show', base + ':' + name], {
  encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
});

const names = ['habomai-historical-japan', 'shibotsu-taraku-1945'];
const csFile = 'data/cshapes.js';
const csBefore = fromBase(csFile);
const csAfter = file(csFile);
const ledger = JSON.parse(file('scripts/cshapes/review.json'));
const oldLedger = JSON.parse(fromBase('scripts/cshapes/review.json'));
const photo = JSON.parse(file('scripts/cshapes/regions.json'));
const cuts = ledger.cuts.filter(cut => names.includes(cut.id));
assert.equal(cuts.length, names.length);
assert.deepEqual(ledger.cuts.filter(cut => !names.includes(cut.id)), oldLedger.cuts);
const added = applyReview(bundle(csBefore), ledger, photo).data;
assert.deepEqual(bundle(csAfter), added, 'The new CShapes output must be the prior bundle plus the declared cuts');
const without = applyReview(bundle(csBefore), {
  ...ledger,
  cuts: ledger.cuts.filter(cut => !names.includes(cut.id)),
  notes: oldLedger.notes,
}, photo).data;
assert.deepEqual(bundle(csBefore), without, 'The source of the difference must be the two absent-land cuts');

const date = parts => parts[0] * 10000 + parts[1] * 100 + parts[2];
const touches = (a,b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const latePath = 'data/hist-borders-late.js';
const clioPath = 'data/hist-clio.js';
const erasPath = 'data/hist-eras-rest.js';
const snapshotFiles = [latePath,clioPath,erasPath];
const dependencies = new Map([[sha(csBefore),sha(csAfter)]]);
const sources = [];
for (const name of snapshotFiles) {
  const bytes = file(name);
  assert.equal(bytes, fromBase(name), name + ' was changed before verifying the disjoint update');
  const data = bundle(bytes);
  if (name !== erasPath) {
    for (const cut of cuts) {
      const polygons = photo.regions[cut.region].geometry;
      const [s,e,box] = [date(cut.s),date(cut.e),bboxOf(polygons)];
      for (const row of data.feats) {
        if (date(row.slice(2,5)) > e || date(row.slice(5,8)) <= s) continue;
        for (const ids of row[8]) {
          const part = [ids.map(index => data.rings[index])];
          if (touches(box,bboxOf(part))) {
            assert.equal(mpArea(clip.intersection(part,polygons)),0,name + ' overlaps ' + cut.region);
          }
        }
      }
    }
  }
  // The era residuals read Cliopatria's rows and geometries, which stay identical.
  let basis = bytes;
  for (const [path, previous] of Object.entries(data.basis)) {
    const replacement = dependencies.get(previous);
    if (replacement) basis = basis.replace(JSON.stringify(path) + ':' + JSON.stringify(previous),
      JSON.stringify(path) + ':' + JSON.stringify(replacement));
  }
  assert.notEqual(bytes,basis,name + ' must be bound to the new version');
  assert.deepEqual({ ...data, basis:null },{ ...bundle(basis), basis:null },name + ' lost geometry/metadata');
  dependencies.set(sha(bytes),sha(basis));
  sources.push({name, before:sha(bytes), after:sha(basis), geometricPayloadUnchanged:true});
  if (mode !== '--audit') writeFileSync(name,basis);
}
const last = Math.max(...added.feats.map(row => date(row.slice(5,8))));
const lastRows = data => data.feats
  .filter(row => date(row.slice(5,8)) === last)
  .map(row => [...row.slice(0,8), row[8].map(polygon => polygon.map(i => data.rings[i]))]);
assert.deepEqual(lastRows(added), lastRows(bundle(csBefore)), 'The regional interior builders must keep the same final-day national references');
assert.deepEqual(ledger.localCourses,oldLedger.localCourses);
for (const { interiorFile, observations, modernId } of ledger.localCourses.filter(course => course.interiorFile)) {
  const old = readFileSync(interiorFile);
  const baseline = execFileSync('git',['show',base + ':' + interiorFile],{maxBuffer:16 * 1024 * 1024});
  assert.deepEqual(old,baseline);
  const bytes = gunzipSync(old).toString('utf8');
  const data = JSON.parse(bytes);
  assert.deepEqual(data.observations,observations);
  assert.deepEqual(data.inputs.cshapes,{ sha256:sha(csBefore), through:last });
  assert.deepEqual(data.inputs.modern,{
    sha256:sha(readFileSync('data/ne-countries/ne_10m_admin_0_countries.json.gz')), id:modernId,
  });
  const protectedBasis = bytes.replace(JSON.stringify(sha(csBefore)),JSON.stringify(sha(csAfter)));
  assert.notEqual(protectedBasis,bytes);
  assert.deepEqual({ ...data,inputs:null },{ ...JSON.parse(protectedBasis),inputs:null });
  const rebuilt = gzipSync(protectedBasis,{ level:9 });
  sources.push({name:interiorFile, before:sha(old), after:sha(rebuilt), geometricPayloadUnchanged:true});
  if (mode !== '--audit') writeFileSync(interiorFile,rebuilt);
}
writeFileSync(auditPath,JSON.stringify({base, csAfter:sha(csAfter), last, added:cuts.map(cut => ({
  id:cut.id, from:cut.s, to:cut.e, polygons:photo.regions[cut.region].geometry.length,
})), sources},null,2) + '\n');
