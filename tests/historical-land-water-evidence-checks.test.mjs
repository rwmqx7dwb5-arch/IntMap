import assert from 'node:assert/strict';
import test from 'node:test';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import polygonClipping from 'polygon-clipping';
import { polysOf } from '../js/hist-knowledge-hatch.js';
import { unknownGroundWithEvidence as unknownGround } from '../js/historical-surface-geometry.js';
import { datedSurfaces, surfaceEvidence, surfaceIndex } from '../js/historical-surface.js';
import { resolveCoverageFaces } from '../js/historical-coverage-faces.js';
import { IntMapBorderCoast } from '../js/border-coast.js';

const rect = (x, end, y = 0, top = 2) => [[[x, y], [end, y], [end, top], [x, top], [x, y]]];
const polygon = (surface, geometry) => ({
  type: 'Feature', properties: { surface }, geometry: { type: 'Polygon', coordinates: geometry },
});
const entry = (from, until, precision) => {
  const sha256 = 'a'.repeat(64);
  return { from, until, precision, sha256, file: sha256 + '.geojson',
    source: { name: precision, url: 'https://example.org/source', version: '1', licence: 'CC0',
      attribution: 'Example survey', sha256 } };
};
const observed = (receipt, features) => surfaceEvidence(receipt, { type: 'FeatureCollection', features });
const drawn = (result, point) => result.areas.features.some(feature => booleanPointInPolygon(point, feature));

test('selection preserves the source interval and never assumes a month for a year-only date', () => {
  const packages = surfaceIndex({ version: 1, entries: [
    entry('-000044-01-01', '-000043-01-01', 'year'), entry('0000-02-29', '0000-03-01', 'day'),
    entry('2024-01-01', '2025-01-01', 'year'), entry('2024-07-01', '2024-08-01', 'month'),
  ] });
  assert.deepEqual(datedSurfaces(packages, [-44, 12, 31], true), [packages[0]]);
  assert.deepEqual(datedSurfaces(packages, [-43, 1, 1], true), []);
  assert.deepEqual(datedSurfaces(packages, [0, 2, 29], true), [packages[1]]);
  assert.deepEqual(datedSurfaces(packages, [2024, 7, 10], false), [packages[2]]);
  assert.deepEqual(datedSurfaces(packages, [2024, 7, 10], true), packages.slice(2));
  assert.deepEqual(datedSurfaces(packages, [2024, 8, 1], true), [packages[2]]);
  assert.throws(() => surfaceIndex({ version: 1, entries: [entry('2025-02-29', '2025-03-01', 'day')] }));
  assert.throws(() => surfaceIndex({ version: 1, entries: [{ ...packages[0], file: '../broken' }] }));
});

test('the dated hatch and dated statistic restore land while the comparison stays on present ground', () => {
  const opts = { land: [rect(0, 6)], res: 0.1 };
  const targets = [{ nm: 'A', polys: [rect(0, 10)] }, { nm: 'B', polys: [rect(0, 2)] }];
  const units = [{ polys: [rect(0, 2)] }];
  const results = unknownGround(targets, units, { ...opts, evidence: [
    observed(entry('1924-01-01', '1925-01-01', 'year'), [
      polygon('water', [rect(2, 4)[0], rect(2.5, 3.5, 0.4, 1.6)[0]]),
      polygon('land', rect(6, 7)), polygon('unobserved', rect(4, 5)),
      polygon('seasonal', rect(5, 6)), polygon('land', rect(11, 12)),
    ]),
  ] });
  assert.equal(drawn(results, [3, 0.2]), false);
  assert.equal(drawn(results, [3, 1]), true);
  assert.equal(drawn(results, [4.5, 1]), true);
  assert.equal(drawn(results, [5.5, 1]), true);
  assert.equal(drawn(results, [6.5, 1]), true);
  assert.equal(drawn(results, [8, 1]), false);
  assert.equal(drawn(results, [11.5, 1]), false);
  assert.equal(drawn(results, [1, 1]), false);
  assert.deepEqual(results.areas.features.map(f => f.properties), [{ nm: 'A', pct: 35.7, kind: 'partial' }]);
  assert.equal(Math.round(results.measure.pctArea * 10) / 10, 33.3);
  assert.equal(Math.round(results.datedMeasure.pctArea * 10) / 10, 35.7);
  assert.equal(results.surfaceSources[0].from, '1924-01-01');
});

test('nearer observation precision overrides a coarser one and peers leave disputed ground at reference', () => {
  const broad = observed(entry('2024-01-01', '2025-01-01', 'year'), [polygon('water', rect(1, 4))]);
  const close = observed(entry('2024-07-01', '2024-08-01', 'month'), [polygon('land', rect(2, 5))]);
  const peer = observed(entry('2024-07-01', '2024-08-01', 'month'), [polygon('water', rect(3, 4))]);
  const options = { land: [rect(0, 3)], evidence: [close, broad, peer] };
  const targets = [{ polys: [rect(0, 8)] }];
  const result = unknownGround(targets, [], options);
  for (const x of [0.5, 2.5, 4.5]) assert.equal(drawn(result, [x, 1]), true);
  for (const x of [1.5, 3.5, 5.5]) assert.equal(drawn(result, [x, 1]), false);
});

test('original faces replace only the exact active edition and do not erase a separate historical gap', async () => {
  const coarse = polygon('land', rect(0, 1));
  coarse.properties = { _ck: 'r42', _lvl: 4 };
  const detailed = polygon('land', rect(0, 2)).geometry;
  const changed = { ...coarse, geometry: polygon('land', rect(0, 0.9)).geometry };
  const wrongLevel = { ...coarse, properties: { ...coarse.properties, _lvl: 3 } };
  const otherSource = { ...coarse, properties: { ...coarse.properties, _ck: 'source:42' } };
  const source = { publisher: 'OpenHistoricalMap', relation: 42, sha256: 'a'.repeat(64) };
  const entry = { id: 42, level: 4, from: 19010101, until: 19100101,
    coarse: IntMapBorderCoast.geometryKey([coarse.geometry.coordinates]),
    file: 'detail', source };
  const index = new Map([[42, [entry]]]);
  let reads = 0;
  const load = async () => { reads++; return [{ ...entry, geometry: detailed }]; };
  const geometry = { geometryKey: IntMapBorderCoast.geometryKey, polysOf, load };
  const face = await resolveCoverageFaces([coarse, changed, wrongLevel, otherSource], 19060101, index, geometry);
  assert.deepEqual([...face.shapes], [[coarse, detailed]]);
  assert.deepEqual(face.sources, [source]);
  assert.equal((await resolveCoverageFaces([coarse], 19100101, index, geometry)).shapes.size, 0);
  assert.equal(reads, 1);
  const target = [{ polys: [rect(0, 3)] }];
  const after = unknownGround(target, [{ polys: [face.shapes.get(coarse).coordinates] }]);
  assert.equal(drawn(after, [1.5, 1]), false);
  assert.equal(drawn(after, [2.5, 1]), true);
  assert.deepEqual(coarse.geometry.coordinates, rect(0, 1));
  const invalid = await resolveCoverageFaces([coarse], 19060101, index,
    { ...geometry, load: async () => [{ ...entry, source: { sha256: 'b'.repeat(64) }, geometry: detailed }] });
  assert.equal(invalid.shapes.size, 0);
});

test('coincident dated cuts still apply if the fast intersection sweep fails', t => {
  t.mock.method(polygonClipping, 'intersection', () => { throw new Error('test fallback'); });
  const evidence = [observed(entry('2020-01-01', '2021-01-01', 'year'), [polygon('water', rect(2, 4))])];
  const result = unknownGround([{ polys: [rect(0, 6)] }], [], { land: [rect(0, 6)], evidence });
  assert.equal(drawn(result, [2.5, 1]), false);
  assert.equal(drawn(result, [4.5, 1]), true);
});
