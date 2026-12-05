import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, featureCollection, intersect, multiPolygon, point } from '@turf/turf';

const dossier = JSON.parse(readFileSync(new URL(
  '../scripts/histrecon/archival-regions/ethiopia-arsi-shewa-1979.json', import.meta.url
)));
const geometry = dossier.regions.map(unit => multiPolygon(unit.polygons));
const at = coordinates => dossier.regions.filter((unit, index) =>
  booleanPointInPolygon(point(coordinates), geometry[index])
).map(unit => unit.names.en);
const edges = unit => new Set(unit.polygons.flatMap(polygon =>
  polygon.flatMap(ring => ring.slice(1).map((vertex, index) =>
    [ring[index].join(','), vertex.join(',')].sort().join('|')
  ))
));

test('the January 1979 map puts each historical capital in its region', () => {
  assert.equal(dossier.country, 'ETH');
  assert.equal(dossier.year, 1979);
  for (const coordinates of [[39.1258, 7.9506], [39.86, 8.59], [39.62, 7.89], [39.1937, 7.1058], [38.7797, 7.0666]]) {
    assert.deepEqual(at(coordinates), ['Arsi Region']);
  }
  for (const coordinates of [[38.7578, 9.0318], [39.267, 8.541], [39.535, 9.68], [38.3745, 8.119]]) {
    assert.deepEqual(at(coordinates), ['Shewa Region']);
  }
  for (const coordinates of [[38.4775, 7.0621], [39.9911, 7.0147], [37.7344, 10.35], [39.6333, 11.1333]]) {
    assert.deepEqual(at(coordinates), []);
  }
});

test('both regions share the exact seam and remain distinct rural and urban geography', () => {
  const [arsi, shewa] = dossier.regions.map(edges);
  assert.equal([...arsi].filter(edge => shewa.has(edge)).length, 27);
  assert.equal(intersect(featureCollection(geometry)), null);
  assert.ok(area(geometry[0]) / 1e6 > 24_000 && area(geometry[0]) / 1e6 < 25_000);
  assert.ok(area(geometry[1]) / 1e6 > 85_000 && area(geometry[1]) / 1e6 < 88_000);
});
