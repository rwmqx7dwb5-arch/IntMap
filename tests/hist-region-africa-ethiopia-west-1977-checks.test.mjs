import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, featureCollection, intersect, multiPolygon, point } from '@turf/turf';

const source = JSON.parse(readFileSync(new URL('../scripts/histrecon/archival-regions/ethiopia-west-1977.json', import.meta.url)));
const features = source.regions.map(region => [region.names.en, multiPolygon(region.polygons)]);
const at = coordinates => features.filter(([, geometry]) => booleanPointInPolygon(point(coordinates), geometry))
  .map(([name]) => name);

test('four western regions retain their period towns and exclude neighboring country seats', () => {
  assert.equal(source.country, 'ETH');
  assert.equal(source.year, 1977);
  assert.deepEqual([source.span.from, source.span.to], ['1975', '1979']);
  const settlements = [
    [[37.7344, 10.35], 'Gojam Region'],
    [[37.3904, 11.5936], 'Gojam Region'],
    [[36.55, 9.0833], 'Welega Region'],
    [[35.8333, 9.1667], 'Welega Region'],
    [[35.5333, 8.15], 'Ilubabor Region'],
    [[35.5833, 8.3], 'Ilubabor Region'],
    [[34.5833, 8.25], 'Ilubabor Region'],
    [[37.4667, 12.6], 'Begemdir Region'],
  ];
  for (const [coordinates, name] of settlements) assert.deepEqual(at(coordinates), [name]);
  for (const coordinates of [[34.39, 11.86], [33.07, 8.62], [38.7578, 9.0318]]) {
    assert.deepEqual(at(coordinates), []);
  }
});

test('the neighboring western regions have shared traced edges and no overlapping land', () => {
  const edges = poly => new Set(poly.geometry.coordinates.flatMap(rings => rings.flatMap(
    ring => ring.slice(1).map((end, i) => [JSON.stringify(ring[i]), JSON.stringify(end)].sort().join('|')))));
  const joined = [];
  for (const [i, [name, geometry]] of features.entries()) {
    const boundary = edges(geometry);
    for (const [other, neighbor] of features.slice(i + 1)) {
      const overlap = intersect(featureCollection([geometry, neighbor]));
      assert.ok(!overlap || area(overlap) < 1);
      if ([...edges(neighbor)].some(edge => boundary.has(edge))) joined.push([name, other]);
    }
  }
  assert.deepEqual(joined, [
    ['Gojam Region', 'Welega Region'], ['Gojam Region', 'Begemdir Region'], ['Welega Region', 'Ilubabor Region'],
  ]);
});
