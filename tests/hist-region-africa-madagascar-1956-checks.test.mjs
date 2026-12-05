import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, featureCollection, intersect, multiPolygon, point } from '@turf/turf';

const read = file => JSON.parse(readFileSync(new URL('../scripts/histrecon/archival-regions/' + file, import.meta.url)));
const previous = read('madagascar-1948.json');
const current = read('madagascar-1957.json');
const shapes = current.regions.map(unit => [unit.names.en, multiPolygon(unit.polygons)]);
const earlier = previous.regions.map(unit => [unit.names.en, multiPolygon(unit.polygons)]);
const namesAt = (shapes, position) => shapes.filter(([, geometry]) =>
  booleanPointInPolygon(point(position), geometry)).map(([name]) => name);

test('the six provinces follow the reorganisation and the three western transfers', () => {
  assert.deepEqual([current.span.from, current.span.to], ['1957-01-19', '1960-06-26']);
  assert.equal(current.sharedInteriorEdges, true);
  assert.equal(shapes.length, 6);
  const transferred = [[44.033, -18.05], [44.967, -17.85], [44.617, -18.667]];
  for (const position of transferred) {
    assert.deepEqual(namesAt(earlier, position), ['Tuléar Province']);
    assert.deepEqual(namesAt(shapes, position), ['Majunga Province']);
  }
  const capitals = [
    [[49.292, -12.278], 'Diégo-Suarez Province'],
    [[46.34, -15.70], 'Majunga Province'],
    [[49.396, -18.169], 'Tamatave Province'],
    [[47.536, -18.914], 'Tananarive Province'],
    [[47.086, -21.452], 'Fianarantsoa Province'],
    [[43.708, -23.355], 'Tuléar Province'],
    [[50.167, -14.267], 'Diégo-Suarez Province'],
    [[47.817, -18.406], 'Tananarive Province'],
  ];
  for (const [position, name] of capitals) assert.deepEqual(namesAt(shapes, position), [name]);
  for (const position of [[43.25, -11.73], [49.78, -17.05]]) assert.deepEqual(namesAt(shapes, position), []);
  assert.deepEqual(namesAt(shapes, [46, -17]), ['Majunga Province']);
});

test('six first-level regions partition the mainland and the two independently assigned islands', () => {
  const km2 = shapes.reduce((sum, [, geometry]) => sum + area(geometry) / 1e6, 0);
  const priorKm2 = earlier.reduce((sum, [, geometry]) => sum + area(geometry) / 1e6, 0);
  assert.ok(Math.abs(km2 - priorKm2) < 0.01, String(km2 - priorKm2));
  for (const [index, [, region]] of shapes.entries()) {
    for (const [, neighbor] of shapes.slice(index + 1)) {
      const overlap = intersect(featureCollection([region, neighbor]));
      assert.ok(!overlap || area(overlap) < 1);
    }
  }
});
