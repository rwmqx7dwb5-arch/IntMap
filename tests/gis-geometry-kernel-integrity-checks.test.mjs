import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { makeGisGeometry } from '../js/gis-geometry.js';

globalThis.window = {};
new Function('window', readFileSync(new URL('../js/geodesy.js', import.meta.url), 'utf8'))(window);
const geom = makeGisGeometry();
await geom.ready();

const point = (x, y) => ({ type: 'Point', coordinates: [x, y] });
const line = (...coordinates) => ({ type: 'LineString', coordinates });
const polygon = (...positions) => ({ type: 'Polygon', coordinates: [[...positions, positions[0]]] });

test('small valid triangles preserve strict interiors and closed intersections at different scales', () => {
  for (const s of [1e-8, 1e-6, 1e-4, 1]) {
    const a = polygon([0, 0], [s, 0], [s, s]);
    assert.equal(geom.within(point(0.7 * s, 0.6 * s), a), true, 'inside at ' + s);
    assert.equal(geom.intersects(point(0.5 * s, 0.7 * s), a), false, 'outside at ' + s);
    assert.equal(geom.intersects(point(0.5 * s, 0.5 * s), a), true, 'boundary at ' + s);
    assert.equal(geom.within(point(0.5 * s, 0.5 * s), a), false, 'boundary at ' + s);
  }
});

test('adding a collinear point to a polygon edge cannot change the nearest distance', () => {
  const p = point(40, 40);
  const common = [[60, 80], [60, 89], [-60, 89]];
  const original = polygon([-60, 60], ...common);
  const subdivided = polygon([-60, 60], [18.36, 73.06], ...common);
  const a = geom.distanceKm(p, original);
  const b = geom.distanceKm(p, subdivided);
  assert.ok(a < 3860 && b < 3860 && Math.abs(a - b) < 1e-7, a + ' vs ' + b);
});

test('great-circle line distance and bounds agree with its buffer at a latitude extremum', () => {
  const l = line([-1, 60], [1, 60]);
  const q = point(0, 60.00377879663051);
  const d = geom.attempt.distanceKm(q, l);
  assert.equal(d.ok, true);
  assert.ok(d.value < 1e-7, 'distance km: ' + d.value);
  assert.ok(geom.bbox(l)[3] >= q.coordinates[1] - 1e-12, 'arc lies beyond the bbox');
  assert.equal(geom.intersects(geom.bufferKm(l, 0.1, 64), q), true);
});

test('coverage report capacity cannot hide a forbidden uncovered region', () => {
  const members = [
    polygon([0, 0], [1, 0], [1, 1], [0, 1]),
    polygon([0.5, 0], [1.5, 0], [1.5, 1], [0.5, 1]),
  ];
  const cover = polygon([0, 0], [2, 0], [2, 1], [0, 1]);
  const r = geom.coverage(members, { overlaps: 'report', cover, limit: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.value.conforms, false);
  assert.equal(r.value.truncated, true);
  assert.equal(r.value.counts.uncovered, 1);
});

test('dissolve combines overlapping pieces across intermediate groups and observes cancellation', async () => {
  const members = Array.from({ length: 33 }, (_, i) => polygon(
    [i * 0.1, 0], [i * 0.1 + 0.15, 0], [i * 0.1 + 0.15, 1], [i * 0.1, 1]));
  const expected = geom.attempt.union(members).geometry;
  let ticks = 0;
  const cancelled = await geom.attempt.dissolveAsync(members, () => ++ticks < 5);
  assert.equal(cancelled.why, 'cancelled');
  assert.equal(cancelled.geometry, null);
  const merged = await geom.attempt.dissolveAsync(members, () => true);
  assert.equal(merged.ok, true);
  assert.equal(merged.geometry.type, 'Polygon');
  assert.equal(geom.difference(expected, merged.geometry), null);
  assert.equal(geom.difference(merged.geometry, expected), null);
});

test('shared coverage simplification replaces a shared arc once and keeps the footprint', () => {
  const zig = [[1, 0], [1.02, 0.2], [0.98, 0.4], [1.03, 0.6], [0.98, 0.8], [1, 1]];
  const a = polygon([0, 0], ...zig, [0, 1]);
  const b = polygon(...zig.slice().reverse(), [2, 0], [2, 1]);
  const footprint = polygon([0, 0], [2, 0], [2, 1], [0, 1]);
  const r = geom.attempt.simplifyCoverage([a, b], 5, { cover: footprint });
  assert.equal(r.ok, true, JSON.stringify(r.detail));
  assert.equal(r.positionsAfter, 10);
  const [left, right] = r.geometries;
  assert.deepEqual(left.coordinates[0], [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]);
  assert.deepEqual(right.coordinates[0], [[1, 1], [1, 0], [2, 0], [2, 1], [1, 1]]);
  assert.equal(geom.coverage(r.geometries, { overlaps: 'forbid', edges: 'forbid', cover: footprint }).value.conforms, true);

  const overlap = polygon([0.999999, 0], [2, 0], [2, 1], [0.999999, 1]);
  assert.equal(geom.attempt.simplifyCoverage([left, overlap], 5).ok, false);
  const gap = polygon([1.000001, 0], [2, 0], [2, 1], [1.000001, 1]);
  assert.equal(geom.attempt.simplifyCoverage([left, gap], 5, { cover: footprint }).ok, false);
});

test('a great-circle segment crosses a narrow window beyond its drawn chord, and a seam cut preserves arc bounds', () => {
  const arc = line([-1, 60], [1, 60]);
  const top = 60.00377879663051;
  const window = polygon([-0.01, top - 0.0001], [0.01, top - 0.0001], [0.01, top + 0.0001], [-0.01, top + 0.0001]);
  assert.equal(geom.intersects(arc, window), true);
  assert.equal(geom.intersects(arc, point(0, 60)), false);
  assert.ok(geom.distanceKm(arc, point(0, 60)) > 0.4);
  const across = line([179, 60], [-179, 60]);
  const cut = { type: 'MultiLineString', coordinates: [[[179, 60], [180, top]], [[-180, top], [-179, 60]]] };
  for (const l of [across, cut]) {
    const bbox = geom.bbox(l);
    assert.equal(bbox[0], 179);
    assert.equal(bbox[2], -179);
    assert.ok(Math.abs(bbox[3] - top) < 1e-12);
    assert.ok(geom.distanceKm(point(180, top), l) < 1e-7);
  }
});

test('disjoint curved and straight edges can have their closest points in both interiors', () => {
  const arc = line([-1, 60], [1, 60]);
  const north = polygon([-2, 60.01], [2, 60.01], [2, 60.1], [-2, 60.1]);
  const expected = geom.distanceKm(point(0, 60.00377879663051), point(0, 60.01));
  for (const d of [geom.distanceKm(arc, north), geom.distanceKm(north, arc)]) {
    assert.ok(Math.abs(d - expected) <= 1e-6, 'distance km ' + d + ' vs ' + expected);
  }
});
