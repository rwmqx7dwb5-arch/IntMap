import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { surveyAnswers } from '../scripts/build-hist-admin-surveys.mjs';
import { histScale } from '../scripts/hist-fidelity.mjs';
import { spanLines } from '../scripts/histadmin/spans.mjs';

const box = [0, 0, 10, 10];
const points = Array.from({ length: 10 }, (_, i) => [i + 0.5, 5]);
const start = 19260101, end = 19270101;
const covering = (level, x) => ({
  level, bb: [0, 0, x, 10], s: start, e: end,
  polys: [[[[0, 0], [x, 0], [x, 10], [0, 10], [0, 0]]]],
});

test('a containing republic cannot answer for its own subdivisions', () => {
  assert.deepEqual(surveyAnswers({ peerLevel: 4 }, points, box, [covering(3, 10)], start, end).spans, []);
});

test('a few points of same-tier overlap do not withdraw the rest of the surveyed polygon', () => {
  assert.deepEqual(surveyAnswers({ peerLevel: 4 }, points, box, [covering(4, 3)], start, end).spans, []);
  assert.deepEqual(surveyAnswers({ peerLevel: 4 }, points, box, [covering(4, 10)], start, end).spans, [[start, end]]);
});

test('the Volga German correction targets its tile claim and preserves neighbouring claims on the same way', () => {
  const ledger = JSON.parse(fs.readFileSync(new URL('../data/hist-admin-edges.json', import.meta.url), 'utf8'));
  const rows = spanLines([5, 6], ledger);
  const scale = histScale();
  const feature = {
    type: 'administrative', admin_level: 5, osm_id: 205139540,
    start_date: '1918-10-19', start_decdate: 1918.8, end_date: '1936-12-05', end_decdate: 1936.9,
  };
  assert.equal(scale.inForce(feature, 5, 6, scale.decYear(1920, 6, 15), rows), false);
  assert.equal(scale.inForce(feature, 5, 6, scale.decYear(1926, 12, 17), rows), true);
  const draws = (p, lo, hi, day) => featureFilter(scale.ohmFilter(lo, hi, day, rows), 'historical subdivisions')
    .filter({ zoom: 9 }, { type: 2, properties: p });
  assert.equal(draws(feature, 5, 6, scale.decYear(1920, 6, 15)), false);
  assert.equal(draws(feature, 5, 6, scale.decYear(1926, 12, 17)), true);
  const neighbour = { ...feature, admin_level: 4, end_date: '1928-12-31', end_decdate: 1928.99 };
  assert.equal(scale.inForce(neighbour, 3, 4, scale.decYear(1920, 6, 15), rows), true);
  assert.equal(draws(neighbour, 3, 4, scale.decYear(1920, 6, 15)), true);
});
