import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { surveyAnswers } from '../scripts/build-hist-admin-surveys.mjs';
import { histScale } from '../scripts/hist-fidelity.mjs';
import { spanLines, spanProblems } from '../scripts/histadmin/spans.mjs';
import { applyReviewedSuccession } from '../scripts/histadmin/geometry-reviews.mjs';
import { ptInPoly } from '../js/routing-ops.js';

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

test('the 1914 Uralsk record contains its own districts and stops short of Turgay', () => {
  const path = new URL('../data/hist-admin-surveys-ristat-rsfsr.js', import.meta.url);
  const window = {};
  new Function('window', fs.readFileSync(path, 'utf8'))(window);
  const data = Object.values(window)[0];
  const on = (r, i) => r[i] * 10000 + r[i + 1] * 100 + r[i + 2];
  const i = data.feats.findIndex(r => r[11] === 'ristat-rsfsr:81' && on(r, 2) <= 19140615 && on(r, 5) > 19140615);
  assert.ok(i >= 0);
  const row = data.feats[i];
  const geometry = { type: 'MultiPolygon', coordinates: row[8].map(poly => poly.map(ring => data.rings[ring])) };
  for (const point of [[51.37, 51.23], [51.91, 47.10], [57.13, 49.14]]) {
    assert.ok(ptInPoly(point, geometry));
  }
  assert.equal(ptInPoly([57.18, 50.28], geometry), false);
  assert.match(data.dates[i].start.basis, /1914 Atlas of Asiatic Russia/);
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

test('reviewed closures replace an expanded year only for the tile claim that stated it', () => {
  const ledger = JSON.parse(fs.readFileSync(new URL('../data/hist-admin-edges.json', import.meta.url), 'utf8'));
  const rows = spanLines([3, 4], ledger);
  const scale = histScale();
  const cases = [
    [205127183, '1796-01-01', '1929-12-31', [1929, 9, 30], [1929, 10, 1]],
    [205139535, '1780-11-07', '1929-12-31', [1928, 5, 20], [1928, 5, 21]],
    [200930131, '1865-01-01', '1928-05-14', [1919, 8, 26], [1919, 8, 27]],
  ];
  const drawn = (p, day) => featureFilter(scale.ohmFilter(3, 4, day, rows), 'historical subdivisions')
    .filter({ zoom: 7 }, { type: 2, properties: p });
  for (const [id, rawStart, rawEnd, last, closed] of cases) {
    const feature = {
      type: 'administrative', admin_level: 4, osm_id: id,
      start_date: rawStart, start_decdate: Number(rawStart.slice(0, 4)),
      end_date: rawEnd, end_decdate: scale.decYear(...rawEnd.split('-').map(Number)),
    };
    const previous = scale.decYear(...last), at = scale.decYear(...closed);
    assert.equal(drawn(feature, previous), true);
    assert.equal(drawn(feature, at), false);
    assert.equal(scale.inForce(feature, 3, 4, at, rows), false);
    assert.equal(drawn({ ...feature, start_date: '1717-01-01', start_decdate: 1717 }, at), true);
  }
});

test('the surveyed Orenburg geometry replaces only the dated native way claim', () => {
  const path = new URL('../scripts/histadmin/geometry-reviews/imperial-orenburg.json', import.meta.url);
  const { tileReviews } = JSON.parse(fs.readFileSync(path, 'utf8'));
  const scale = histScale();
  const feature = {
    type: 'administrative', admin_level: 4, osm_id: 200930131, group_id: 0,
    start_date: '1865-01-01', start_decdate: 1865.00137, end_date: '1928-05-14', end_decdate: 1928.36749,
  };
  const results = (properties, day) => [
    scale.inForce(properties, 3, 4, day, tileReviews),
    featureFilter(scale.ohmFilter(3, 4, day, tileReviews), 'historical subdivisions')
      .filter({ zoom: 9 }, { type: 2, properties }),
  ];
  assert.deepEqual(results(feature, scale.decYear(1896, 12, 31)), [true, true]);
  assert.deepEqual(results(feature, scale.decYear(1897, 1, 1)), [false, false]);
  assert.deepEqual(results(feature, scale.decYear(1900, 7, 1)), [false, false]);
  assert.deepEqual(results(feature, scale.decYear(1917, 11, 7)), [true, true]);
  assert.deepEqual(results({ ...feature, admin_level: 3 }, scale.decYear(1900, 7, 1)), [true, true]);
  assert.deepEqual(results({ ...feature, end_date: '1929-01-01' }, scale.decYear(1900, 7, 1)), [true, true]);
});

test('Orenburg draws one province with the surveyed five-district outline at the 1900 date', () => {
  const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
  const window = {};
  new Function('window', read('../data/hist-admin1.js'))(window);
  const bundle = window.__HISTADM1;
  const review = JSON.parse(read('../scripts/histadmin/geometry-reviews/imperial-orenburg.json'));
  applyReviewedSuccession(bundle, review);
  const rows = bundle.feats.filter(row => row[10] === 2854637);
  assert.equal(rows.length, 3);
  const day = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
  const [current] = rows.filter(row => day(row, 2) <= 19000701 && 19000701 < day(row, 5));
  const geometry = { type: 'MultiPolygon', coordinates: current[8].map(poly => poly.map(i => bundle.rings[i])) };
  for (const point of [[55.09883, 51.76712], [58.553, 51.232], [59.21651, 53.87897], [61.56756, 54.09224], [61.42877, 55.1611]]) {
    assert.ok(ptInPoly(point, geometry));
  }
  for (const point of [[59.65471, 55.17182], [51.37, 51.23]]) assert.ok(!ptInPoly(point, geometry));
  const dates = bundle.dates[2854637].variants['1897-01-01'];
  assert.equal(dates.start.precision, 'year');
  assert.equal(dates.drawReviewedLine, true);
  assert.equal(dates.geometrySources[0].url, 'https://doi.org/10.34894/NQOASN');
  const ledger = JSON.parse(read('../data/hist-admin-edges.json'));
  assert.deepEqual(spanProblems([{ file: 'hist-admin1', b: bundle }], { spans: ledger.spans.filter(r => r.id === 2854637) }, () => true), []);
});
