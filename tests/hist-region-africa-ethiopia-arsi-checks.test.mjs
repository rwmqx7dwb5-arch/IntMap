import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, featureCollection, intersect, multiPolygon, point, union } from '@turf/turf';

const read = file => JSON.parse(readFileSync(new URL('../scripts/histrecon/' + file, import.meta.url)));
const province = read('archival-regions/ethiopia-arsi-1975.json');
const districts = read('districts/ethiopia-arsi-1976.json');
const [region] = province.regions;
const parent = multiPolygon(region.polygons);
const shapes = districts.districts.map(unit => multiPolygon(unit.polygons));

test('the documented Arsi region covers the capitals of its three 1976 Awrajas', () => {
  assert.equal(province.country, 'ETH');
  assert.deepEqual([province.span.from, province.span.to], ['1975', '1977']);
  assert.equal(districts.year, 1976);
  const members = [
    [[39.13333, 7.95], 'Chilalo Awraja'], [[39.25, 7.53333], 'Chilalo Awraja'],
    [[39.85, 8.58333], 'Arbagugu Awraja'], [[39.9, 8.13333], 'Arbagugu Awraja'],
    [[39.63333, 7.86667], 'Ticho Awraja'], [[40.2, 7.66667], 'Ticho Awraja'],
  ];
  for (const [coordinates, name] of members) {
    const place = point(coordinates);
    assert.ok(booleanPointInPolygon(place, parent), name);
    const matches = districts.districts.filter((unit, index) => booleanPointInPolygon(place, shapes[index]));
    assert.deepEqual(matches.map(unit => [unit.names.en, unit.region]), [[name, region.names.en]]);
  }
  for (const coordinates of [[38.48, 7.06], [40.0, 7.01], [39.27, 8.54]]) {
    assert.equal(booleanPointInPolygon(point(coordinates), parent), false);
  }
});

test('the Awrajas partition the independently checked regional perimeter', () => {
  assert.equal(districts.sharedInteriorEdges, true);
  assert.equal(districts.source.dataSha256, province.source.dataSha256);
  assert.equal(province.source.requiredCredit.name, 'GeoNames');
  for (const [left, shape] of shapes.entries()) {
    for (const right of shapes.slice(left + 1)) {
      assert.equal(intersect(featureCollection([shape, right])), null);
    }
  }
  const reconstructed = union(featureCollection(shapes));
  const sourceArea = area(parent);
  assert.ok(Math.abs(area(reconstructed) - sourceArea) < 10);
  assert.ok(Math.abs(area(intersect(featureCollection([parent, reconstructed]))) - sourceArea) < 10);
  assert.ok(Math.abs(sourceArea / 1e6 - 23_500) < 750);
});
