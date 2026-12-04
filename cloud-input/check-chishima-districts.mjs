import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { ringMarkerForBundle } from '../scripts/build-border-coast.mjs';

const out = process.argv[2];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
assert.match(process.env.GITHUB_SHA, /^[a-f0-9]{40}$/u);
assert.match(process.env.REQUEST, /^[a-f0-9]{24}$/u);

function inside([x, y], ring) {
  let b = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) b = !b;
  }
  return b;
}

function contains(d, row, point) {
  return row[8].some(polygon => inside(point, d.rings[polygon[0]])
    && !polygon.slice(1).some(ring => inside(point, d.rings[ring])));
}

const at = (row, day) => row[2] * 10000 + row[3] * 100 + row[4] <= day
  && day < row[5] * 10000 + row[6] * 100 + row[7];
const nameof = row => row[11].split(':')[2];
function published(tier) {
  const file = 'data/hist-admin-recon-east-asia-a' + tier + '.js';
  const bytes = readFileSync(file);
  const text = bytes.toString('utf8');
  const value = JSON.parse(text.slice(text.indexOf('=') + 1).replace(/;\s*$/u, ''));
  return { file, bytes, value, sha256: digest(bytes) };
}

function distanceKm(a, b) {
  const rad = n => n * Math.PI / 180;
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2
    + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(h));
}

const county = published(2);
const towns = published(3);
const y1924 = 19240615;
const find = (d, day, p) => d.feats.filter(row => at(row, day) && contains(d, row, p)).map(nameof);
const observations = [
  [[150.733, 46.721], 'Uruppu'], [[156.32, 50.74], 'Shumshu'],
  [[153.251, 48.294], 'Shimushiru'], [[146.050014, 44.179742], 'Kunashiri'],
  [[146.583881, 44.459822], 'Kunashiri'], [[146.694002, 43.726824], 'Shikotan'],
  [[146.713228, 43.734205], 'Shikotan'], [[146.842747, 43.800031], 'Shikotan'],
  [[146.850986, 43.791358], 'Shikotan'],
];
for (const [point, name] of observations) assert.deepEqual(find(county.value, y1924, point), [name], JSON.stringify(point));
assert.equal(county.value.feats.filter(row => at(row, y1924)).length, 5);
assert.equal(towns.value.feats.filter(row => at(row, y1924)).length, 6);
assert.equal(towns.value.feats.filter(row => at(row, 19230331)).length, 0);
assert.equal(towns.value.feats.filter(row => at(row, 19230401)).length, 6);
assert.equal(towns.value.feats.filter(row => at(row, 19450901)).length, 0);
assert.equal(towns.value.feats.find(row => nameof(row) === 'Shikotan' && at(row, 19330930))[9].ja, '斜古丹村');
assert.equal(towns.value.feats.find(row => nameof(row) === 'Shikotan' && at(row, 19331001))[9].ja, '色丹村');
const countyMark = ringMarkerForBundle(county.value);
assert.ok(county.value.rings.every((_, i) => countyMark(i) === 0));

const mark = ringMarkerForBundle(towns.value);
const exposed = new Map(), ownerGroups = new Map();
for (const row of towns.value.feats.filter(row => at(row, y1924))) {
  for (const i of row[8].flat()) {
    const found = mark(i), ring = towns.value.rings[i];
    if (found === 0) continue;
    assert.ok(Array.isArray(found), 'a municipality must not draw a full coastline');
    for (const [first, last] of found) for (let x = first; x < last; x++) {
      const id = [ring[x].join(','), ring[x + 1].join(',')].sort().join('|');
      const used = exposed.get(id) || [];
      used.push({ unit: nameof(row), length: distanceKm(ring[x], ring[x + 1]), points: [ring[x], ring[x + 1]] });
      exposed.set(id, used);
    }
  }
}
for (const used of exposed.values()) {
  assert.equal(used.length, 2, 'a drawn segment must have two villages');
  const [line, neighbour] = used;
  const key = [line.unit, neighbour.unit].sort().join('/');
  const group = ownerGroups.get(key) || { distanceKm: 0, segments: 0, longest: null };
  group.distanceKm += line.length;
  group.segments += 1;
  if (!group.longest || group.longest.length < line.length) group.longest = line;
  ownerGroups.set(key, group);
}
const estimates = { 'Ruyabetsu/Tomari': 16.712, 'Rubetsu/Shana': 29.169, 'Shana/Shibetoro': 9.088 };
assert.equal(ownerGroups.size, Object.keys(estimates).length);
for (const [id, length] of Object.entries(estimates)) assert.ok(
  Math.abs(ownerGroups.get(id).distanceKm - length) < 0.5, id + ' measured boundary length',
);

mkdirSync(out, { recursive: true });
for (const data of [county, towns]) writeFileSync(join(out, basename(data.file)), data.bytes);
const receipt = {
  revision: process.env.GITHUB_SHA,
  request: process.env.REQUEST,
  factsSha256: digest(readFileSync('scripts/histrecon/districts/east-asia.json')),
  files: Object.fromEntries([county, towns].map(d => [basename(d.file), { sha256: d.sha256, bytes: d.bytes.length }])),
  counties: county.value.metrics,
  villages: towns.value.metrics,
  activeIn1924: { observations, shared: Object.fromEntries(ownerGroups) },
};
writeFileSync(join(out, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify(receipt));
