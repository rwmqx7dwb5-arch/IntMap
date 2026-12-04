import assert from 'node:assert/strict';
import test from 'node:test';
import { borderLookup, observeBoundarySource, registerReader, shapesAt } from '../js/border-provenance.js';

const point = (lng, lat) => ({ lng, lat });
const ring = (west, south, east, north) => [[west, south], [east, south], [east, north], [west, north], [west, south]];
const polygon = (name, ...coordinates) => ({ type: 'Feature', properties: { name }, geometry: { type: 'Polygon', coordinates } });
const names = (features, at, radius) => shapesAt(features, at, radius).map(f => f.properties.name);
const radius = 180 / Math.PI / 6371.0088;

test('the circle finds a tiny off-axis polygon and a crossing edge with both endpoints outside', () => {
  const offAxis = polygon('island', ring(0.00289, 0.00289, 0.00309, 0.00309));
  const edge = polygon('strip', ring(-0.08, 0.0067, 0.08, 0.0068));
  const outside = polygon('outside', ring(0.007, 0.007, 0.008, 0.008));
  assert.deepEqual(names([offAxis, edge, outside], point(0, 0), radius), ['island', 'strip']);
  assert.deepEqual(names([offAxis, edge, outside], point(0.003, 0.003), 0), ['island']);
});

test('edge and hole decisions use the same radius across the antimeridian and near a pole', () => {
  const seam = polygon('seam', ring(179.997, 64.996, -179.997, 65.004));
  assert.deepEqual(names([seam], point(-179.989, 65), radius), ['seam']);
  assert.deepEqual(names([seam], point(-179.999, 65), 0), ['seam']);
  assert.deepEqual(names([seam], point(-179.965, 65), radius), []);

  const hole = polygon('hole', ring(19, 79, 21, 81), ring(19.95, 79.95, 20.05, 80.05));
  assert.deepEqual(names([hole], point(20, 80), radius / 2), []);
  assert.deepEqual(names([hole], point(20, 80), radius), ['hole']);

  const overPole = polygon('across pole', ring(175, 89.997, 179, 89.999));
  assert.deepEqual(names([overPole], point(0, 89.999), radius), ['across pole']);
});

test('a single Atlas lookup retains each independent source and differentiates partial, failed and empty', async () => {
  globalThis.window = globalThis;
  await import('../js/safe-html.js');
  const { BorderProvenanceCard } = await import('../js/border-provenance-card.js');
  const options = { HOST: { lang: 'en' }, R: (ok, html, extra) => ({ ok, html, ...extra }), esc: String, note: String, warn: String };
  const place = point(0, 0);
  const run = () => BorderProvenanceCard.atlas({ ...place, radiusKm: 1, open: false }, options);
  let state = 'partial';
  const book = { id: 'archive', file: 'data/authoritative-archive', kind: 'shapes' };
  const dated = { id: 'review', file: 'data/segment-review', kind: 'evidence' };
  const unavailable = reason => Promise.reject(Object.assign(new Error(reason), { reason }));
  registerReader({
    id: 'archive-reader', family: 'country', layers: () => [], sidesAt: () => [],
    async queryAt(at, rDeg, _when, sources) {
      assert.deepEqual(at, place);
      assert.ok(Math.abs(rDeg - radius) < 1e-15);
      const [sides, continuity] = await Promise.all([
        observeBoundarySource(sources, book, state === 'failed' ? unavailable('network') : [],
          Array.isArray).catch(() => []),
        observeBoundarySource(sources, dated, state === 'empty' ? { match: null } :
          state === 'partial' ? { match: { kind: 'continuous', source: 'Reviewed archive', supply: 'modern' } } :
            unavailable('timeout')).then(result => result.match).catch(() => null),
      ]);
      return { sides, continuity };
    },
  });
  registerReader({
    id: 'separate-chart', family: 'subdivision', layers: () => [],
    sidesAt: () => { if (state !== 'empty') throw Object.assign(new Error('unreadable'), { reason: 'network' }); return []; },
  });
  const partial = await run();
  assert.equal(partial.ok, true);
  assert.equal(partial.meta.status, 'partial');
  assert.equal(partial.meta.userGoalSatisfied, false);
  assert.match(String(partial.html), /Reviewed archive/);
  assert.match(String(partial.html), /separate-chart/);
  assert.deepEqual(partial.exec.borderSource.sources.map(s => [s.id, s.status]).sort(),
    [['archive', 'read'], ['review', 'read'], ['separate-chart', 'unavailable']]);

  state = 'failed';
  const failed = await run();
  assert.equal(failed.ok, false);
  assert.equal(failed.meta.code, 'SOURCE_UNREADABLE');
  assert.doesNotMatch(String(failed.html), /No matching historical/);
  assert.deepEqual(failed.exec.borderSource.sources.map(s => [s.id, s.reason]).sort(),
    [['archive', 'network'], ['review', 'timeout'], ['separate-chart', 'network']]);

  state = 'empty';
  const empty = await run();
  assert.equal(empty.ok, true);
  assert.match(String(empty.html), /No matching historical/);
  assert.equal(empty.exec.borderSource.sections.length, 0);
  assert.ok(empty.exec.borderSource.sources.every(s => s.status === 'read'));

  const pointRead = await borderLookup(place, radius);
  assert.ok(pointRead.sources.every(s => s.status === 'read'));
});
