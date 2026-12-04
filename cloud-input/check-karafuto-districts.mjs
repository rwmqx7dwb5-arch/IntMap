import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ringMarkerForBundle } from '../scripts/build-border-coast.mjs';

const out = process.argv[2];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
assert.match(process.env.GITHUB_SHA, /^[a-f0-9]{40}$/u);
assert.match(process.env.REQUEST, /^[a-f0-9]{24}$/u);

function dataFor(tier) {
  const file = 'data/hist-admin-recon-karafuto-a' + tier + '.js';
  const bytes = readFileSync(file);
  const text = bytes.toString('utf8');
  const value = JSON.parse(text.slice(text.indexOf('=') + 1).replace(/;\s*$/u, ''));
  return { file, bytes, value, sha256: digest(bytes) };
}

const second = dataFor(2), third = dataFor(3);
const codes = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
const active = (data, day) => data.feats.filter(row => codes(row, 2) <= day && day < codes(row, 5));
const y1924 = 19240615;
assert.equal(active(second.value, y1924).filter(row => row[1] === 5).length, 9);
assert.equal(active(second.value, y1924).filter(row => row[1] === 6).length, 16);
assert.equal(active(third.value, y1924).length, 3);
for (const d of [second.value, third.value]) {
  assert.equal(active(d, 19240331).length, 0);
  assert.equal(active(d, 19241225).length, 0);
  assert.ok(d.rings.every(ring=>ring.every(p=>p[1] <= 50.0000001)));
}
const source = readFileSync('scripts/histrecon/districts/karafuto-1924.geojson');
assert.equal(digest(source), '58ceae1aa5ad371a9f60adbbf1fbcd7f35f620e438e3f21a7aef3321d854ff0b');
assert.equal(second.value.sourceSha256['official-karafuto-map-1924'], digest(source));
assert.equal(third.value.sourceSha256['official-karafuto-map-1924'], digest(source));

const onGround2 = ringMarkerForBundle(second.value);
const onGround3 = ringMarkerForBundle(third.value);
const from = (d,p) => p.map(ring=>d.rings[ring]);
const findById = (d,id) => d.feats.find(row=>row[11] === id);
const marks = {};
for (const village of third.value.feats) {
  const county = findById(second.value, village[11].replace(/:village$/u, ':county'));
  assert.ok(county);
  assert.deepEqual(village[8].map(p=>from(third.value,p)), county[8].map(p=>from(second.value,p)));
  assert.deepEqual(village[8].flat().map(onGround3), county[8].flat().map(onGround2));
  assert.ok(village[8].flat().map(onGround3).some(Boolean), village[11] + ' needs its legally documented interior line');
  marks[village[11]] = village[8].flat().map(onGround3);
}
const facets = active(second.value,y1924).filter(row=>row[1]===6).flatMap(row=>row[8].flat().filter(index=>onGround2(index)));
assert.ok(facets.length >= 16);
const areas = Object.fromEntries([5, 6].map(level => [level, second.value.metrics
  .filter((_, i) => second.value.feats[i][1] === level).reduce((total, row) => total + row.squareKilometres, 0)]));
// The separately projected, dissolved archival footprints cover 33,659.581 km².
// The delivery uses spherical area and rounds each unit to one square kilometre.
for (const area of Object.values(areas)) assert.ok(Math.abs(area - 33659.581) < 170, 'each tier must cover the independent archival footprint');
assert.ok(Math.abs(areas[5] - areas[6]) <= 13, 'subprefectures must cover exactly the counties assigned to them');
mkdirSync(out, { recursive: true });
for (const d of [second,third]) writeFileSync(join(out,basename(d.file)),d.bytes);
const receipt = {
  revision: process.env.GITHUB_SHA, request: process.env.REQUEST,
  factsSha256: digest(readFileSync('scripts/histrecon/districts/karafuto.json')),
  files: Object.fromEntries([second,third].map(d=>[basename(d.file),{sha256:d.sha256,bytes:d.bytes.length}])),
  administrative: { second:second.value.metrics, villages:third.value.metrics, activeIn1924:{districts:16,subprefectures:9,villages:3} },
  areas,
  sourceSha256: digest(source), villageLandMarks:marks,
};
writeFileSync(join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt));
