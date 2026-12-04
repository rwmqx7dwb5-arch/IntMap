import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownPieces } from '../js/admin-present.js';
import { ringWaySpans } from '../scripts/histsurveys/member-way-spans.mjs';
import { alignMemberWayInk, memberWayCoordinates, memberSpansFor, visibleMemberWays } from '../js/hist-admin-member-ways.js';

const geometry = { type: 'Polygon', coordinates: [[[0, 0], [0.03, 0], [0.07, 0], [0.07, 0.02], [0, 0.02], [0, 0]]] };
const line = (coordinates, properties = {}) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties });
const members = [[42, 0, 0, 0, 3]];
const props = { osm_id: 42, admin_level: 4, start_decdate: 1923.8, end_decdate: 1934, start_date: '1923-11-03', end_date: '1934-01-01' };
const native = line([[0.01, 0.00019], [0.04, 0.00021], [0.06, 0.00019]], props);

function insideCourse(point, lines) {
  return lines.some(feature => feature.geometry.coordinates.slice(1).some((b, i) => {
    const a = feature.geometry.coordinates[i];
    const t = (point[0] - a[0]) / (b[0] - a[0]);
    return t >= -1e-8 && t <= 1 + 1e-8 && Math.abs(point[1] - (a[1] + (b[1] - a[1]) * t)) < 1e-8;
  }));
}

test('an identical member may run backwards across the closing vertex; a different line cannot be indexed', () => {
  const reference = [{ ref: 42, geometry: [{ lon: 0.03, lat: 0 }, { lon: 0, lat: 0 }, { lon: 0, lat: 0.02 }] }];
  const spans = ringWaySpans([geometry.coordinates], reference);
  assert.deepEqual(spans, [[42, 0, 0, 1, -3]]);
  assert.deepEqual(memberWayCoordinates(geometry, spans[0]), [[0.03, 0], [0, 0], [0, 0.02]]);
  assert.throws(() => ringWaySpans([geometry.coordinates], [{ ref: 42, geometry: [{ lon: 0.03, lat: 0 }, { lon: 0, lat: 0.01 }] }]), /0 exact/);
});

test('the way ledger points into the actual published ring arrays', () => {
  const data = readFileSync(new URL('../data/hist-admin-surveys-ohm-rsfsr.js', import.meta.url), 'utf8');
  const bundle = JSON.parse(data.slice(data.indexOf('=') + 1, data.lastIndexOf(';')));
  const tally = {};
  for (const row of bundle.feats) {
    const geometry = { type: 'MultiPolygon', coordinates: row[8].map(poly => poly.map(ring => bundle.rings[ring])) };
    const spans = memberSpansFor(row[10], row[11]);
    assert.ok(spans.every(span => memberWayCoordinates(geometry, span).length === Math.abs(span[4])));
    tally[row[11]] = spans.length;
  }
  assert.deepEqual(tally, { 'relation/2958556': 130, 'relation/2958557': 117, 'relation/2959788': 49 });
});

test('only the dated native copy of the same hierarchical way is a witness', () => {
  const expired = line(native.geometry.coordinates, { ...props, end_decdate: 1926 });
  const differentRank = line(native.geometry.coordinates, { ...props, admin_level: 5 });
  const unqualified = line(native.geometry.coordinates, { ...props, start_decdate: null });
  const qualified = visibleMemberWays([expired, differentRank, native, unqualified], 1926, 4);
  assert.deepEqual(qualified.get(42), [native]);
  assert.equal(visibleMemberWays([native], 1934, 4).size, 0);
});

test('matching ink shares coordinates, retains both source properties and leaves the other shore alone', () => {
  const compared = line([[0, 0], [0.03, 0], [0.07, 0]], { claim: 'publisher:outline' });
  const parallel = line([[0.01, 0.0006], [0.06, 0.0006]], { claim: 'other' });
  const ink = [compared, parallel];
  const differentWay = visibleMemberWays([line(native.geometry.coordinates, { ...props, osm_id: 48 })], 1926, 4);
  assert.strictEqual(alignMemberWayInk(ink, geometry, members, differentWay, 0.13), ink);
  const active = visibleMemberWays([native], 1926, 4);
  const result = alignMemberWayInk(ink, geometry, members, active, 0.13);
  const shared = result.filter(f => f.properties.sharedMemberWay === 42);
  assert.ok(shared.length);
  for (const f of shared) {
    assert.equal(f.properties.claim, 'publisher:outline');
    assert.ok(f.geometry.coordinates.every(point => insideCourse(point, [native])));
  }
  assert.deepEqual(result.find(f => f.properties.claim === 'other'), parallel);
  assert.ok(result.some(f => f.properties.claim === 'publisher:outline' && f.geometry.coordinates[0][0] === 0));
  assert.equal(native.properties.osm_id, 42);
});


test('neighbouring rendered tiles contribute only their own side of a buffered seam', () => {
  const west = { ...line([[89, 30], [91, 30]], props), _z: 2, _x: 2, _y: 1 };
  const east = { ...line([[89, 30.001], [91, 30.001]], props), _z: 2, _x: 3, _y: 1 };
  assert.deepEqual(ownPieces([west, east], { exactTileEdges: true }).map(f => f.geometry.coordinates), [
    [[89, 30], [90, 30]], [[90, 30.001], [91, 30.001]],
  ]);
});
