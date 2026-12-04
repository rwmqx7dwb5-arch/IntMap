import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HIST_ADMIN_GAP_RECORDS } from '../js/border-coast.js';
import { IntMapRefData } from '../js/reference-data.js';
import { GOVERNANCE } from '../scripts/histrecon/districts/governance.mjs';
import { pointInRing } from '../scripts/histborders/geom.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const facts = JSON.parse(read('scripts/histrecon/districts/western-australia-nullagine.json'));
const source = facts.geometry['wa-nullagine-1898'];
const outline = read(source.path);
const [ring] = JSON.parse(outline).features[0].geometry.coordinates;
const readBundle = file => {
  const text = read(file).toString('utf8');
  return JSON.parse(text.slice(text.indexOf('=') + 1).replace(/;\s*$/u, ''));
};
const dateStamp = ([year, month, day]) => year * 10000 + month * 100 + day;
const covers = (bundle, date) => bundle.feats.filter(row =>
  dateStamp(row.slice(2, 5)) <= date && date < dateStamp(row.slice(5, 8)));

test('the fixed Nullagine source shows its statutory limits and discloses uncertainty in both languages', () => {
  assert.equal(createHash('sha256').update(outline).digest('hex'), source.sha256);
  const tiles = read('scripts/histrecon/districts/sources/wa-nullagine-1898-tiles.json');
  assert.equal(createHash('sha256').update(tiles).digest('hex'), source.inputSha256);
  assert.deepEqual(ring[0], ring.at(-1));
  assert.equal(Math.max(...ring.map(([longitude]) => longitude)), 129);
  assert.equal(Math.min(...ring.map(([, latitude]) => latitude)), -23.4524192);
  assert.ok(pointInRing([120.10, -21.89], ring), 'Nullagine town is within the outline');
  for (const point of [[119.74, -21.17], [129.12, -22.25], [123.10, -23.55]]) {
    assert.ok(!pointInRing(point, ring), `outside control ${point.join(', ')}`);
  }
  for (const row of facts.districts) {
    assert.match(row.note, /15\.7 km/);
    assert.match(row.noteJp, /15\.7 km/);
    assert.ok(row.evidence.some(evidence => evidence.url.includes('gg1904_016a.pdf')));
  }
});

test('Nullagine is shipped once at the applicable tier and both tiers preserve the reviewed outline', () => {
  const files = [1, 2].map(tier => 'data/hist-admin-recon-western-australia-nullagine-a' + tier + '.js');
  const registered = files.map(file => HIST_ADMIN_GAP_RECORDS.find(record => record.file === file));
  assert.deepEqual(registered.map(record => record.tier), [1, 2]);
  const bundles = files.map(readBundle);
  for (const [date, colony, state] of [
    [18980707, 0, 0], [18980708, 1, 0], [19001231, 1, 0],
    [19010101, 0, 1], [19040317, 0, 1], [19040318, 0, 0],
  ]) assert.deepEqual(bundles.map(bundle => covers(bundle, date).length), [colony, state], String(date));

  for (const [index, bundle] of bundles.entries()) {
    const [row] = bundle.feats;
    assert.equal(row[11], 'AUS:WA:nullagine:road-district');
    assert.deepEqual(row[8].map(polygon => polygon.map(part => bundle.rings[part])), [[ring]]);
    assert.deepEqual(bundle.landEdgeMarks, { 0: [[0, ring.length - 1]] });
    assert.deepEqual(bundle.gov, GOVERNANCE[files[index]]);
    const credit = IntMapRefData.dataSources.find(entry => entry.n === bundle.gov.paidBy);
    assert.ok(credit?.credit && credit.cite);
    assert.equal(credit.lic, bundle.gov.licence);
    assert.match(bundle.dates[0].note, /15\.7 km/);
    assert.match(bundle.dates[0].noteJp, /15\.7 km/);
  }
});
