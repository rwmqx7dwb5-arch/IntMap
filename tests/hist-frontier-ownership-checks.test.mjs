import test from 'node:test';
import assert from 'node:assert/strict';
import { alignedSubdivisionInk, corroboratedFrontiers, partitionNativeFrontiers, refineNationalFrontiers, frontierWayInForce } from '../js/hist-admin-frontiers.js';
import { frontierSourcePoint } from '../js/border-provenance.js';

const ink = (coordinates, properties = {}) => ({
  type: 'Feature', geometry: { type: 'LineString', coordinates }, properties,
});
const meridian = (longitude, properties) => ink([[longitude, 49], [longitude, 50], [longitude, 51]], properties);
const olderOutline = meridian(24.08, { _rec: 'cshapes' });
const publishedFrontier = meridian(24, { osm_id: 10 });
const visible = { strokes: [olderOutline] };

test('subdivision geometry and attributes stay available when the course is already shared or evidence is absent', () => {
  const same = ink(olderOutline.geometry.coordinates.slice().reverse(), { supply: 'fallback' });
  const nearby = meridian(24.01, { supply: 'survey' });
  const crossing = ink([[23.75, 50], [24.25, 50]], { supply: 'tile' });
  const administrative = [same, nearby, crossing];
  assert.strictEqual(alignedSubdivisionInk(administrative, visible), administrative);
  assert.strictEqual(alignedSubdivisionInk(administrative, null), administrative);
});

test('dated proof aligns the administrative course to the same coordinates and keeps parallel and crossing lines', () => {
  const guides = corroboratedFrontiers(visible, [publishedFrontier]);
  assert.ok(guides.length > 0);
  const same = meridian(24, { supply: 'bundle' });
  const parallel = meridian(24.0035, { supply: 'interior' });
  const crossing = ink([[23.75, 50], [24.25, 50]], { supply: 'survey' });
  for (const input of [[same, parallel, crossing], [parallel, crossing, same]]) {
    const remaining = alignedSubdivisionInk(input, visible, guides);
    const aligned = remaining.filter(f => f.properties.supply === 'bundle');
    assert.ok(remaining.includes(parallel));
    assert.ok(remaining.includes(crossing));
    assert.ok(aligned.length > 0);
    assert.ok(aligned.every(f => f.geometry.coordinates.every(([x]) => x === 24.08)));
    assert.ok(aligned.some(f => f.geometry.coordinates.some(([x, y]) => x === 24.08 && y === 50)));
    assert.deepEqual(visible.strokes, [olderOutline], 'the national line retains its course and properties');
  }
});

test('affected native ways retain their attribution, original remainder, and aligned frontier course', () => {
  const way = { osm_id: 10, end_date: '1950', start_date: '1900' };
  const overlap = meridian(24, way);
  const extension = ink([[24, 51], [24.7, 51]], way);
  const interior = meridian(24.02, { osm_id: 11 });
  const guides = corroboratedFrontiers(visible, [publishedFrontier]);
  const result = partitionNativeFrontiers([overlap, extension, interior], visible, guides, 0.1);
  assert.deepEqual([...result.ids], [10]);
  assert.ok(result.remainder.some(f => f.geometry === extension.geometry));
  assert.ok(result.remainder.some(f => f.geometry.coordinates.some(([x, y]) => x === 24.08 && y === 50)));
  assert.ok(result.remainder.every(f => f.properties.osm_id === way.osm_id && f.properties.start_date === way.start_date));
});

test('a shared dated OHM way supplies its detailed coordinates to the country without changing either attribution', () => {
  const path = ink([[24,49], [24.02,49.8], [24,50], [24.02,50.4], [24,51]],
    { osm_id: 10, start_date: '1900', end_date: '1935' });
  const reviewed = meridian(25, { _rec: 'cshapes', course: 'instrument' });
  const national = [olderOutline, reviewed];
  const refined = refineNationalFrontiers(national, [path]);
  assert.ok(refined.strokes.includes(reviewed));
  const detailed = refined.strokes.filter(f => f.properties.frontierWay === 10);
  assert.ok(detailed.length > 0);
  assert.ok(detailed.every(f => f.properties._rec === olderOutline.properties._rec));
  for (const vertex of path.geometry.coordinates.slice(1,-1))
    assert.ok(detailed.some(f => f.geometry.coordinates.includes(vertex)));
  assert.equal(path.properties.osm_id, 10, 'the administrative way retains its own ID');
  assert.deepEqual(detailed.map(f => f.geometry), refined.shared.map(f => f.geometry),
    'both representations carry the same accepted course');
});

test('a dated way can corroborate a match only during its ordered effective span', () => {
  const way = properties => meridian(10, properties);
  assert.ok(frontierWayInForce(way({ start_decdate: 1700.5, end_decdate: 1701.5 }), 1700.5));
  assert.ok(!frontierWayInForce(way({ start_decdate: 1700.5, end_decdate: 1701.5 }), 1701.5));
  assert.ok(!frontierWayInForce(way({ start_decdate: 1700, end_date: 'unknown' }), 1701));
  assert.ok(!frontierWayInForce(way({ start_date: '1700' }), 1701));
});

test('a detailed confirmed course replaces the old chords along its proven extent', () => {
  const loop = ink([[24,49],[23.94,49.3],[24.11,49.32],[24.01,49.65],[23.96,50.3],[24.03,50.8],[24,51]], { osm_id: 10 });
  const { strokes, shared } = refineNationalFrontiers([olderOutline], [loop]);
  assert.ok(shared.length);
  const remainingCoarse = strokes.filter(f => f.properties.frontierWay == null);
  assert.ok(!remainingCoarse.some(f => f.geometry.coordinates.some(([x,y]) => x === 24.08 && y > 49.16 && y < 50.84)),
    'the old course must not continue beside the matching bends');
});

test('the provenance click on the shared line reads the archived outline it represents', () => {
  const detailed = meridian(24, { osm_id: 10 });
  const { strokes } = refineNationalFrontiers([olderOutline], [detailed]);
  const click = { lng: 24, lat: 50 };
  const reference = frontierSourcePoint(click, strokes);
  assert.equal(reference.lng, 24.08);
  assert.equal(reference.lat, 50);
  const closerIndependent = meridian(24);
  assert.strictEqual(frontierSourcePoint(click, [closerIndependent, ...strokes]), click);
});
