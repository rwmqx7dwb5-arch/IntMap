import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, distance, multiPolygon, point } from '@turf/turf';
import { markRecordRing } from '../scripts/build-border-coast.mjs';

const bundles = {};
for (const file of ['hist-admin-archival-regions', 'border-coast']) {
  new Function('window', readFileSync(new URL('../data/' + file + '.js', import.meta.url), 'utf8'))(bundles);
}
const regions = bundles.__HISTADMARCHIVALREGIONS;
const provinceRows = regions.feats.filter(row => row[10] === 'MDG-1948');
const dateAt = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
const geom = row => multiPolygon(row[8].map(polygon => polygon.map(i => regions.rings[i])));
const at = (lon, lat, date) => provinceRows.filter(row =>
  dateAt(row, 2) <= date && date < dateAt(row, 5) && booleanPointInPolygon(point([lon, lat]), geom(row))
).map(row => row[0]);

test('the gazetted provincial assignment starts in March and includes the last observed January day', () => {
  assert.equal(provinceRows.length, 5);
  const sambava = [50.16667, -14.26667];
  assert.deepEqual(at(...sambava, 19470101), []);
  assert.deepEqual(at(...sambava, 19470321), []);
  assert.deepEqual(at(...sambava, 19470322), ['Tamatave Province']);
  assert.deepEqual(at(...sambava, 19520101), ['Tamatave Province']);
  assert.deepEqual(at(...sambava, 19520102), []);
  assert.deepEqual(at(49.65141, -14.65, 19481001), ['Tamatave Province']);
  assert.deepEqual(at(49.32, -12.35, 19481001), ['Majunga Province']);
  assert.deepEqual(at(48.277, -13.315, 19481001), ['Majunga Province']);
  assert.deepEqual(at(49.86, -17.003, 19481001), ['Tamatave Province']);
  assert.deepEqual(at(43.25, -11.73, 19481001), []);
  assert.deepEqual(at(45.44, -19.52, 19481001), ['Tuléar Province']);
  assert.deepEqual(at(47.53613, -18.91368, 19481001), ['Tananarive Province']);
  assert.deepEqual(at(47.08569, -21.45267, 19481001), ['Fianarantsoa Province']);
  const km2 = provinceRows.reduce((sum, row) => sum + area(geom(row)) / 1e6, 0);
  assert.ok(km2 > 590_000 && km2 < 595_000);
});

test('only paired province edges are stroked and the Bemarivo line reaches the mouth', () => {
  const mask = bundles.__IMBCOAST.sets.histadmarchivalregions;
  const coastMouth = [50.1553, -14.1458];
  const edges = new Map();
  let reachesMouth = false;
  for (const [index, runs] of Object.entries(regions.reviewedInteriorRuns)) {
    assert.deepEqual(mask.draw[index], markRecordRing(null, regions, index, 6));
    if (!runs) continue;
    const ring = regions.rings[index];
    for (const [start, end] of runs) {
      const points = ring.slice(start, end + 1);
      if ([points[0], points.at(-1)].some(position => distance(position, coastMouth) < 1.5)) reachesMouth = true;
      for (let i = 1; i < points.length; i++) {
        const key = [points[i - 1].join(','), points[i].join(',')].sort().join('|');
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
  }
  assert.ok(edges.size > 350);
  assert.ok([...edges.values()].every(n => n === 2));
  assert.ok(reachesMouth);
});
