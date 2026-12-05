import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisIndex } from '../js/gis-index.js';
import { makeGisOps } from '../js/gis-ops.js';
import { makeChunkStore } from '../js/gis-packed.js';

const point = (id, coords) => ({ type: 'Feature', properties: { id }, geometry: coords && { type: 'Point', coordinates: coords } });

async function boot(t) {
  const previous = globalThis.window;
  const scale = globalThis.IntMapGisScale;
  const window = globalThis.window = {};
  t.after(() => { globalThis.window = previous; globalThis.IntMapGisScale = scale; });
  new Function('window', readFileSync(new URL('../js/geodesy.js', import.meta.url), 'utf8'))(window);
  const data = makeGisDatasets();
  const geometry = makeGisGeometry();
  const index = makeGisIndex();
  const ops = makeGisOps();
  await geometry.ready();
  return { window, data, geometry, index, ops };
}

function chunked(data, groups) {
  const store = makeChunkStore();
  for (const rows of groups) store.addFeatures(rows);
  return data.add({ kind: 'vector', chunked: store });
}

test('nearestJoin reports the original right row and reuses one index across left chunks', async (t) => {
  const { window, data, index, ops } = await boot(t);
  let builds = 0;
  window.IntMapGisIndex = { ...index, build(...args) { builds++; return index.build(...args); } };
  globalThis.IntMapGisScale = { mapGroupPositions: 1 };
  const left = chunked(data, [[point('a', [0, 0])], [point('b', [0, 0])], [point('c', [0, 0])]]);
  const right = data.add({ kind: 'vector', features: [point('none', null), point('near', [0, 0]), point('tie', [0, 0]), point('far', [0, 1])] });
  const r = await ops.run({ op: 'nearestJoin', inputs: [left.id, right.id], params: { idField: 'id', prefix: 'right_' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.dataset.features().map(({ properties: p }) => [p._nearestRow, p._nearestId, p._nearestKm]),
    [[1, 'near', 0], [1, 'near', 0], [1, 'near', 0]]);
  assert.equal(builds, 1);
  assert.equal(r.stats.groups, 3);
  assert.equal(r.stats.ties, 3);
  assert.equal(r.stats.capKm, Math.PI * window.IntMapGeodesy._R_EARTH_KM);
});

test('nearestJoin measures each admitted pair once across expanding index searches', async (t) => {
  const { window, data, geometry, ops } = await boot(t);
  const timesByPair = new Map();
  window.IntMapGisGeometry = { ...geometry, attempt: { ...geometry.attempt, distanceKm(a, b) {
    const key = JSON.stringify([a.coordinates, b.coordinates]);
    timesByPair.set(key, (timesByPair.get(key) || 0) + 1);
    return geometry.attempt.distanceKm(a, b);
  } } };
  let seed = 4;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 20 - 10;
  const dataset = () => data.add({ kind: 'vector', features: Array.from({ length: 30 }, (_, i) => point(i, [rand(), rand()])) });
  const left = dataset(), right = dataset();
  const r = await ops.run({ op: 'nearestJoin', inputs: [left.id, right.id], params: { prefix: 'right_' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.stats.passes > left.count);
  assert.ok(timesByPair.size > 0);
  assert.equal(Math.max(...timesByPair.values()), 1);
});


test('both spatial join variants stream right rows above the materialization ceiling', async (t) => {
  const { data, ops } = await boot(t);
  globalThis.IntMapGisScale = { mapGroupPositions: 1, materializeMaxPositions: 2 };
  const a = point('a', [0, 0]), b = point('b', [10, 0]), c = point('c', [20, 0]);
  const left = chunked(data, [[a], [b], [c]]);
  const r0 = point('no geometry', null), r1 = point('first', [0, 0]), r2 = point('second', [0, 0]), r3 = point('third', [10, 0]);
  const right = chunked(data, [[r0, r1], [r2], [r3]]);
  const wholeLeft = data.add({ kind: 'vector', features: [a, b, c] });
  const wholeRight = data.add({ kind: 'vector', features: [r0, r1, r2, r3] });
  const readRows = async (ds) => ds.featuresAsync ? ds.featuresAsync() : ds.features();
  for (const [op, params] of [
    ['spatialJoin', { predicate: 'intersects', cardinality: 'all' }],
    ['spatialJoin', { predicate: 'intersects', cardinality: 'first' }],
    ['spatialJoin', { predicate: 'intersects', cardinality: 'refuse' }],
    ['nearestJoin', { idField: 'id' }],
  ]) {
    for (const l of [left, wholeLeft]) {
      const request = { op, params: { ...params, prefix: 'right_' } };
      const want = await ops.run({ ...request, inputs: [wholeLeft.id, wholeRight.id] });
      const got = await ops.run({ ...request, inputs: [l.id, right.id] });
      assert.equal(got.ok, want.ok, JSON.stringify(got));
      if (!want.ok) {
        assert.equal(got.why, want.why);
        assert.deepEqual(got.detail, want.detail);
        continue;
      }
      const rows = [];
      for await (const part of got.dataset.chunksAsync()) rows.push(...part);
      assert.deepEqual(rows, await readRows(want.dataset));
    }
  }
});


test('zero-distance joins include both meridian spellings and polar longitudes', async (t) => {
  const { window, data, geometry, index, ops } = await boot(t);
  const left = data.add({ features: [point('left seam', [180, 0]), point('left pole', [0, 90])] });
  const right = data.add({ features: [point('right seam', [-180, 0]), point('right pole', [120, 90])] });
  const r = await ops.run({ op: 'spatialJoin', inputs: [left.id, right.id],
    params: { predicate: 'nearer-than', maxKm: 0, cardinality: 'all', prefix: 'right_' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.dataset.features().map(f => f.properties.right_id), ['right seam', 'right pole']);
  assert.deepEqual(r.dataset.features().map(f => f.properties._distanceKm), [0, 0]);
  for (let i = 0; i < left.count; i++) assert.equal(geometry.attempt.distanceKm(left.features()[i].geometry, right.features()[i].geometry).value, 0);
  let builds = 0;
  window.IntMapGisIndex = { ...index, build(...args) { builds++; return index.build(...args); } };
  const carry = {};
  const relate = (subject) => ops.run({ op: 'relate', inputs: [subject.id, right.id],
    params: { predicate: 'nearer-than', maxKm: 0 } }, { carry });
  const filter = await relate(left);
  assert.equal(filter.ok, true, JSON.stringify(filter));
  assert.deepEqual(filter.dataset.features().map(f => f.properties._distanceKm), [0, 0]);
  assert.deepEqual(filter.stats.distanceAccuracy, {
    datum: 'sphere', line: 'great-circle', polygonBoundary: 'linear-in-degrees', edgeInteriorToleranceKm: 1e-6,
  });
  assert.deepEqual(r.stats.distanceAccuracy, filter.stats.distanceAccuracy);
  const next = await relate(data.add({ features: [point('another spelling', [180, 0])] }));
  assert.equal(next.ok, true, JSON.stringify(next));
  assert.deepEqual(next.dataset.features().map(f => f.properties._distanceKm), [0]);
  assert.equal(builds, 1);
});

const square = (x, y = 0, width = 1) => [[x, y], [x + width, y], [x + width, y + 1], [x, y + 1], [x, y]];
const polygon = (id, x) => ({ type: 'Feature', properties: { id }, geometry: { type: 'Polygon', coordinates: [square(x)] } });

test('multipart candidate index skips the gap and evaluates intersecting members as one source row', async (t) => {
  const { window, data, geometry, ops } = await boot(t);
  let candidates = 0;
  window.IntMapGisGeometry = { ...geometry, relateBlock(...args) {
    for (const pairs of args[2]) candidates += pairs.length;
    return geometry.relateBlock(...args);
  } };
  const pts = data.add({ features: [point('gap', [0, 0.5]), point('in', [30.5, 0.5]),
    { type: 'Feature', properties: { id: 'both' }, geometry: { type: 'MultiPoint', coordinates: [[-29.5, 0.5], [30.5, 0.5]] } }] });
  const areas = data.add({ features: [{ type: 'Feature', properties: { id: 'parts' }, geometry: {
    type: 'MultiPolygon', coordinates: [[square(-30)], [square(30)]],
  } }] });
  const r = await ops.run({ op: 'spatialJoin', inputs: [pts.id, areas.id], params: { cardinality: 'all', predicate: 'intersects', prefix: 'right_' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.dataset.features().map(f => f.properties._joinPartners), [undefined, 1, 1]);
  assert.equal(candidates, 2);
});

test('dense all-pairs output is emitted in packed chunks in left and right input order', async (t) => {
  const { data, ops } = await boot(t);
  const left = data.add({ features: Array.from({ length: 4 }, (_, i) => point(i, [0, 0])) });
  const right = data.add({ features: Array.from({ length: 8 }, (_, i) => point(i, [0, 0])) });
  const request = { op: 'spatialJoin', inputs: [left.id, right.id], params: { predicate: 'intersects', cardinality: 'all', prefix: 'right_' } };
  const whole = await ops.run(request);
  globalThis.IntMapGisScale = { chunkAbovePositions: 10, residentBytes: 2600 };
  const r = await ops.run(request);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.dataset.chunkedCount > 1);
  assert.deepEqual(r.dataset.features(), whole.dataset.features());
  assert.equal(r.stats.maxPartners, 8);
  assert.equal(r.stats.outputPositions, 32);
});

test('dissolve reunites touching and overlapping polygons from different stored chunks', async (t) => {
  const { data, geometry, ops } = await boot(t);
  globalThis.IntMapGisScale = { materializeMaxPositions: 5 };
  const a = polygon('same', 0), b = polygon('same', 0.5), c = polygon('same', 1.5);
  const left = chunked(data, [[a], [b], [c]]);
  const r = await ops.run({ op: 'dissolve', inputs: [left.id], params: { by: 'id' } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.dataset.count, 1);
  const f = r.dataset.features()[0];
  assert.equal(f.properties._dissolvedFrom, 3);
  assert.equal(f.geometry.type, 'Polygon');
  const expected = { type: 'Polygon', coordinates: [square(0, 0, 2.5)] };
  assert.equal(geometry.attempt.difference(f.geometry, expected).geometry, null);
  assert.equal(geometry.attempt.difference(expected, f.geometry).geometry, null);
});

test('coverage and zone comparison honor declared extents and the requested overlap policy', async (t) => {
  const { data, ops } = await boot(t);
  const left = data.add({ features: [polygon('first', 0), polygon('second', 0.5)] });
  const right = data.add({ features: [polygon('right', 0)] });
  const cover = JSON.stringify({ type: 'Polygon', coordinates: [square(0, 0, 2)] });
  const coverage = await ops.run({ op: 'coverage', inputs: [left.id], params: { cover } });
  assert.equal(coverage.ok, true, JSON.stringify(coverage));
  assert.equal(coverage.stats.conforms, false);
  assert.equal(coverage.dataset.features()[0].properties._coverage, 'uncovered');
  const report = await ops.run({ op: 'compareZones', inputs: [left.id, right.id], params: { overlaps: 'report' } });
  assert.equal(report.ok, true, JSON.stringify(report));
  assert.equal(report.stats.partition.a.tolerated[0].kind, 'overlap');
  assert.ok(report.stats.partition.a.tolerated[0].areaKm2 > 0);
  const strict = await ops.run({ op: 'compareZones', inputs: [left.id, right.id], params: { overlaps: 'forbid' } });
  assert.equal(strict.why, 'geometry-invalid');
  assert.equal(strict.detail.input, 0);
  assert.equal(strict.detail.coverage.findings[0].kind, 'overlap');
});
