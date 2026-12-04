import test from 'node:test';
import assert from 'node:assert/strict';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import polygonClipping from 'polygon-clipping';
import { unknownGround } from '../js/hist-knowledge-hatch.js';
import { startHistoricalCoverage } from '../src/hist-knowledge-worker-client.js';

const rect = (west, south, east, north) =>
  [[[west, south], [east, south], [east, north], [west, north], [west, south]]];
const region = (nm, ...polys) => ({ nm, polys });
const inside = (point, features) => features.some(f => booleanPointInPolygon(point, f, { ignoreBoundary: true }));

test('known ground inside overlapping targets is excluded from both hatches', () => {
  const whole = region('A', rect(0, 0, 3, 2));
  const overlap = region('B', rect(0, 0, 1, 2));
  for (const targets of [[whole, overlap], [overlap, whole]]) {
    const result = unknownGround(targets, [overlap, overlap]);
    assert.ok(Math.abs(result.measure.pctArea - 100 / 3) < 1e-9, 'world coverage counts the overlap once');
    assert.deepEqual(result.areas.features.map(f => f.properties), [{ nm: 'A', kind: 'partial', pct: 33.3 }]);
    assert.equal(inside([0.5, 1], result.areas.features), false);
    assert.equal(inside([2, 1], result.areas.features), true);
    assert.equal(result.labels.features.length, 1);
    assert.equal(inside(result.labels.features[0].geometry.coordinates, result.areas.features), true);
  }
});

test('coverage smaller than a statistics cell still cuts the visible hatch', () => {
  const whole = region('thin coverage', rect(0, 0, 2, 1));
  const slit = region('active subdivision', rect(0.02, 0, 0.08, 1));
  const result = unknownGround([whole], [slit], { res: 0.25, fineRes: 0.1 });
  assert.equal(result.measure.pctArea, 0);
  assert.deepEqual(result.areas.features.map(f => f.properties), [{ nm: 'thin coverage', kind: 'partial', pct: 3 }]);
  assert.equal(inside([0.05, 0.5], result.areas.features), false);
  assert.equal(inside([0.2, 0.5], result.areas.features), true);
});

test('a hole in an active unit is still missing ground, even when almost all land is known', () => {
  const boundary = rect(0, 0, 4, 4);
  const hole = rect(1.96, 1.96, 2.04, 2.04)[0];
  const enrolled = region('active subdivision', [...boundary, hole]);
  const result = unknownGround([region('target', boundary)], [enrolled]);
  assert.equal(result.measure.full, 1);
  assert.equal(result.areas.features[0].properties.pct, 99.96);
  assert.equal(inside([2, 2], result.areas.features), true);
  assert.equal(inside([1, 1], result.areas.features), false);
  assert.equal(inside(result.labels.features[0].geometry.coordinates, result.areas.features), true);
});


test('the decimal clipper still subtracts all known shapes when the floating point sweep fails', t => {
  const failure = t.mock.method(polygonClipping, 'difference', () => { throw new Error('SweepLine tree'); });
  const result = unknownGround([region('target', rect(0, 0, 4, 2))],
    [region('first', rect(0, 0, 1, 2)), region('second', rect(1, 0, 2, 2))]);
  assert.equal(failure.mock.calls.length, 2);
  assert.equal(result.areas.features[0].properties.pct, 50);
  assert.equal(inside([0.5, 1], result.areas.features), false);
  assert.equal(inside([1.5, 1], result.areas.features), false);
  assert.equal(inside([3, 1], result.areas.features), true);
});


test('worker answers are used once and replacing a pending request terminates its worker', async t => {
  const workers = [];
  class CoverageWorker {
    constructor() { workers.push(this); }
    postMessage(data) { this.input = data; }
    terminate() { this.terminated = true; }
  }
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: CoverageWorker });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'Worker', descriptor);
    else delete globalThis.Worker;
  });
  const polities = [region('A', rect(0, 0, 3, 2))], units = [region('known', rect(0, 0, 1, 2))];
  const fallback = () => { throw new Error('the working worker must supply the result'); };
  const current = startHistoricalCoverage(polities, units, fallback);
  const pending = startHistoricalCoverage(polities, units, fallback);
  assert.deepEqual(workers[0].input, { polities, units });
  const result = unknownGround(polities, units);
  workers[0].onmessage({ data: result });
  assert.equal(await current.promise, result);
  assert.ok(workers[0].terminated);
  pending.cancel();
  assert.equal(await pending.promise, null);
  assert.ok(workers[1].terminated);
});
