import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ringMarkerForBundle } from '../scripts/build-border-coast.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const region = 'western-australia-kimberley';
const facts = readFileSync('scripts/histrecon/districts/' + region + '.json');
const contract = JSON.parse(facts);
assert.match(process.env.GITHUB_SHA, /^[a-f0-9]{40}$/u);
assert.match(process.env.REQUEST, /^[a-f0-9]{24}$/u);

const bundles = [1, 2].map(tier => {
  const name = 'hist-admin-recon-' + region + '-a' + tier + '.js';
  const bytes = readFileSync('data/' + name);
  const text = bytes.toString('utf8');
  const pack = JSON.parse(text.slice(text.indexOf('=') + 1).replace(/;\s*$/u, ''));
  const mark = ringMarkerForBundle(pack);
  for (const row of pack.feats) {
    const fact = contract.districts.find(item => item.id === row[11] && item.names.en === row[0] && item.level === row[1]);
    assert.ok(fact);
    for (const {part, ring, runs} of fact.landEdges) assert.deepEqual(mark(row[8][part][ring]), runs);
  }
  return {name,bytes,pack};
});
const date = (row, n) => row[n] * 10000 + row[n + 1] * 100 + row[n + 2];
const at = (pack, day) => pack.feats.filter(row => date(row, 2) <= day && day < date(row, 5));
const days = [[18870209,0,0],[18870210,3,0],[18960903,3,0],[18960904,3,0],
  [19000615,3,0],[19001231,3,0],[19010101,0,3],[19011114,0,3],[19011115,0,2],
  [19150108,0,2],[19180718,0,2],[19180719,0,0]];
for (const [day, first, second] of days) {
  assert.equal(at(bundles[0].pack, day).length, first);
  assert.equal(at(bundles[1].pack, day).length, second);
}
const [first, second] = bundles.map(x => x.pack);
for (const historic of at(first, 19001231)) {
  const federal = at(second, 19010101).find(row => row[11] === historic[11]);
  assert.ok(federal);
  const rings = (pack, row) => row[8].map(part => part.map(i => pack.rings[i]));
  assert.deepEqual(rings(first, historic), rings(second, federal));
}
assert.ok(at(first, 18960903).some(row => row[0].includes('East Kimberley')));
assert.ok(at(first, 18960904).some(row => row[0].includes('Wyndham')));
assert.ok(at(second, 19150108).some(row => /Hall.s Creek/u.test(row[0])));
const records = [...new Map(first.metrics.map(record => [record.district, record])).values()];
const areaKm2 = records.reduce((total, record) => total + record.squareKilometres, 0);
assert.ok(Math.abs(areaKm2 / 347810.803 - 1) < 0.007);
const out = process.argv[2];
mkdirSync(out, {recursive: true});
for (const {name, bytes} of bundles) writeFileSync(join(out, name), bytes);
const receipt = {
  revision: process.env.GITHUB_SHA, request: process.env.REQUEST, factsSha256: sha(facts), areaKm2, days,
  files: Object.fromEntries(bundles.map(({name, bytes}) => [name, {sha256: sha(bytes), bytes:bytes.length}])),
};
writeFileSync(join(out, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify(receipt));
