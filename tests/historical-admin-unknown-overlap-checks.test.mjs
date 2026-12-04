import test from 'node:test';
import assert from 'node:assert/strict';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { unknownGround } from '../js/hist-knowledge.js';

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
  const hole = rect(1.91, 1.91, 2.09, 2.09)[0];
  const enrolled = region('active subdivision', [...boundary, hole]);
  const result = unknownGround([region('target', boundary)], [enrolled]);
  assert.equal(result.measure.full, 1);
  assert.equal(result.areas.features[0].properties.pct, 99.8);
  assert.equal(inside([2, 2], result.areas.features), true);
  assert.equal(inside([1, 1], result.areas.features), false);
  assert.equal(inside(result.labels.features[0].geometry.coordinates, result.areas.features), true);
});
