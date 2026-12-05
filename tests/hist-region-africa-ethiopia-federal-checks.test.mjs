import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';

const dossier = JSON.parse(readFileSync(new URL(
  '../scripts/histrecon/archival-regions/ethiopia-federal-2000.json', import.meta.url
)));
const geometry = dossier.regions.map(unit => multiPolygon(unit.polygons));
const at = coordinates => dossier.regions.filter((unit, index) =>
  booleanPointInPolygon(point(coordinates), geometry[index])
).map(unit => unit.names.en);
const key = (first, second) => [first.join(','), second.join(',')].sort().join('|');

test('each first-level federal region or administration contains its reviewed place', () => {
  assert.equal(dossier.regions.length, 11);
  for (const [name, coordinates] of [
    ['Tigray Region', [39.4753, 13.4967]], ['Afar Region', [41.4391, 11.5711]],
    ['Amhara Region', [39.6333, 11.1333]], ['Benishangul-Gumuz Region', [34.5333, 10.0667]],
    ['Gambela Region', [34.5833, 8.25]], ['Harari Region', [42.1182, 9.3138]],
    ['Addis Ababa', [38.7578, 9.0318]], ['Dire Dawa', [41.8661, 9.5931]],
    ['Somali Region', [42.7955, 9.3500]], ['Oromia Region', [39.267, 8.541]],
    ['Southern Nations, Nationalities and Peoples’ Region', [38.4775, 7.0621]],
  ]) assert.deepEqual(at(coordinates), [name]);
  assert.deepEqual(at([38.9318, 15.3381]), []);
  assert.deepEqual(at([42.5454, -0.358]), []);
});

test('shared internal edges and source terms survive the six-decimal dossier', () => {
  const counts = new Map();
  for (const unit of dossier.regions) for (const [shell, ...holes] of unit.polygons) {
    for (const ring of [shell, ...holes]) {
      assert.deepEqual(ring[0], ring.at(-1));
      for (let index = 1; index < ring.length; index++) {
        const edge = key(ring[index - 1], ring[index]);
        counts.set(edge, (counts.get(edge) ?? 0) + 1);
      }
    }
  }
  assert.ok([...counts.values()].every(count => count === 1 || count === 2));
  assert.equal([...counts.values()].filter(count => count === 2).length, 15_051);
  const land = geometry.reduce((total, unit) => total + area(unit) / 1e6, 0);
  assert.ok(land > 1_120_000 && land < 1_135_000);
  assert.deepEqual(dossier.source.requiredCredit, {name: 'FEWS NET', url: 'https://fews.net/'});
  assert.equal(dossier.span.from, '1995-08-21');
  assert.equal(dossier.span.to, '2001-01-01');
});
