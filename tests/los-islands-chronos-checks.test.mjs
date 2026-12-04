import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readArchivalShape, regionProblems } from '../scripts/cshapes/cuts.mjs';
import { pointInRing } from '../scripts/histborders/geom.mjs';
import { repoFetch } from '../scripts/hist-fidelity.mjs';
import { timeBorders } from '../scripts/histeras/time-borders.mjs';

const read = name => JSON.parse(readFileSync(new URL('../scripts/cshapes/' + name + '.json', import.meta.url), 'utf8'));
const review = read('review');
const photograph = read('regions');
const id = 'los-islands';

test('the archive photograph reproduces all seven islands from the pinned primary map', () => {
  assert.deepEqual(regionProblems(review, photograph), []);
  const spec = review.regions[id].of.archivalShape;
  const { mp, source } = readArchivalShape(spec);
  assert.equal(mp.length, 7);
  assert.equal(source.sha256, spec.sha256);
  assert.match(source.title, /figure 3/u);
  assert.throws(() => readArchivalShape({ ...spec, sha256: '0'.repeat(64) }), /digest differs/u);
  const altered = structuredClone(photograph);
  altered.regions[id].geometry.pop();
  assert.ok(regionProblems(review, altered).some(problem => problem.includes('pinned primary map')));
});

test('Chronos keeps the Los Islands with the actual administrator across the 1905 handover', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch });
  const mainIslands = [[-13.81788, 9.48860], [-13.74907, 9.47460], [-13.79320, 9.46310]];
  const checks = [
    [new Date(1900, 6, 1, 12), 451],
    [new Date(1904, 11, 8, 12), 451],
    [new Date(1905, 4, 1, 12), 451],
    [new Date(1905, 4, 2, 12), 438],
    [new Date(1958, 9, 2, 12), 438],
  ];
  for (const [date, expected] of checks) {
    const { fc } = await api.collectionAt(date);
    const owners = point => fc.features.filter(({ geometry }) => {
      const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      return polygons.some(([outer, ...holes]) =>
        pointInRing(point, outer) && holes.every(hole => !pointInRing(point, hole)));
    }).map(({ properties }) => properties);
    for (const point of mainIslands) {
      assert.deepEqual(owners(point).map(properties => properties._gw), [expected], date.toDateString());
    }
    assert.ok(owners([-13.663, 9.567]).some(properties => properties._gw === 438), 'inland Guinea retains its territory');
    assert.deepEqual(owners([-13.785, 9.488]), [], 'the shipping channel stays water');
  }
});
