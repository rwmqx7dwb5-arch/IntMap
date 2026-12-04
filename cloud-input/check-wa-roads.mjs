import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ringMarkerForBundle } from '../scripts/build-border-coast.mjs';

const out = process.argv[2];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const ledger = JSON.parse(readFileSync('scripts/histrecon/districts/western-australia.json'));
assert.match(process.env.GITHUB_SHA, /^[a-f0-9]{40}$/u);
assert.match(process.env.REQUEST, /^[a-f0-9]{24}$/u);

function published(tier) {
  const file = 'data/hist-admin-recon-western-australia-a' + tier + '.js';
  const bytes = readFileSync(file);
  const text = bytes.toString('utf8');
  const value = JSON.parse(text.slice(text.indexOf('=') + 1).replace(/;\s*$/u, ''));
  return { file, bytes, value, sha256: digest(bytes) };
}

const period = (row, i) => row[i] * 10000 + row[i+1] * 100 + row[i+2];
const at = (d, day) => d.feats.filter(row => period(row, 2) <= day && day < period(row, 5));
const before = published(1), after = published(2);
const days = [[19000430,0,0],[19000504,2,0],[19000525,4,0],[19000615,4,0],
  [19001231,4,0],[19010101,0,4],[19020221,0,4],[19050331,0,3]];
for (const [day, first, second] of days) {
  assert.equal(at(before.value,day).length, first);
  assert.equal(at(after.value,day).length, second);
}
const southPerth = after.value.feats.filter(row => row[11].includes('south-perth'));
assert.equal(southPerth.length,2);
assert.deepEqual(southPerth[0][8], southPerth[1][8]);
assert.equal(at(after.value,19020221).find(row=>row[11].includes('south-perth'))[0],'Municipality of South Perth');
assert.ok(!at(after.value,19140109).some(row=>row[11].includes('south-perth')));

for (const published of [before,after]) {
  const d = published.value, mark = ringMarkerForBundle(d);
  for (const row of d.feats) {
    const fact = ledger.districts.find(f => f.id === row[11] && f.level === row[1]);
    assert.ok(fact);
    for (const { part, ring, runs } of fact.landEdges) assert.deepEqual(mark(row[8][part][ring]), runs);
  }
}
const measured = before.value.metrics.reduce((a,r)=>a+r.squareKilometres,0);
// Independent projected area is 34,316.07 km²; the application integrates on
// a sphere and rounds each record. Their relative difference must stay below 0.6%.
assert.ok(Math.abs(measured / 34316.07 - 1) < 0.006, 'area of the four independently traced districts');
mkdirSync(out, { recursive: true });
for (const d of [before,after]) writeFileSync(join(out, basename(d.file)), d.bytes);
const receipt = {
  revision: process.env.GITHUB_SHA, request: process.env.REQUEST,
  factsSha256: digest(readFileSync('scripts/histrecon/districts/western-australia.json')),
  files: Object.fromEntries([before,after].map(d=>[basename(d.file),{sha256:d.sha256,bytes:d.bytes.length}])),
  areaKm2: measured, metrics: before.value.metrics, days,
};
writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt));
