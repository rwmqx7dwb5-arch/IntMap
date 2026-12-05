import assert from 'node:assert/strict';
import test from 'node:test';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import polygonClipping from 'polygon-clipping';
import { unknownGround } from '../js/hist-knowledge-hatch.js';

const rect = (west, south, east, north) =>
  [[[west, south], [east, south], [east, north], [west, north], [west, south]]];
const region = (nm, ...polys) => ({ nm, polys });
const drawn = (result, point) => result.areas.features.some(f => booleanPointInPolygon(point, f, { ignoreBoundary: true }));

test('offshore administrative waters do not count as covered or uncovered land', () => {
  const target = region('coastal district', rect(0, 0, 8, 2));
  const known = region('dated unit', rect(0, 0, 4, 2));
  const land = [rect(3, 0, 5, 2)];
  const result = unknownGround([target, region('wholly offshore', rect(0, 0, 2, 2))], [known], { land });
  assert.deepEqual(result.areas.features.map(f => f.properties), [{ nm: 'coastal district', kind: 'partial', pct: 50 }]);
  assert.equal(Math.round(result.measure.pctArea), 50);
  assert.equal(drawn(result, [1, 1]), false);
  assert.equal(drawn(result, [3.5, 1]), false);
  assert.equal(drawn(result, [4.5, 1]), true);
  assert.equal(drawn(result, [6, 1]), false);
  assert.ok(drawn(result, result.labels.features[0].geometry.coordinates));
});

test('dated coast additions, islands and shoreline holes survive the land intersection', () => {
  const target = region('several islands', rect(0, 0, 9, 5));
  const shore = [rect(1, 1, 4, 4)[0], rect(2, 2, 3, 3)[0]];
  const island = rect(5, 1, 5.3, 1.4);
  const datedCoast = rect(7, 2, 7.8, 3);
  const result = unknownGround([target], [], { land: [shore, island, datedCoast] });
  for (const point of [[1.5, 1.5], [5.1, 1.2], [7.25, 2.5]]) assert.ok(drawn(result, point));
  for (const point of [[2.5, 2.5], [4.5, 1.25], [8.5, 2.5]]) assert.ok(!drawn(result, point));
});

test('the decimal intersection preserves the same coast when the floating sweep fails', t => {
  t.mock.method(polygonClipping, 'intersection', () => { throw new Error('sweep failed'); });
  const result = unknownGround([region('coastal ground', rect(0, 0, 6, 2))],
    [region('recorded', rect(0, 0, 3, 2))], { land: [rect(2, 0, 4, 2), rect(3.5, 0, 5, 2)] });
  assert.deepEqual(result.areas.features.map(f => f.properties), [{ nm: 'coastal ground', kind: 'partial', pct: 33.3 }]);
  assert.equal(drawn(result, [1.5, 1]), false);
  assert.equal(drawn(result, [3.5, 1]), true);
  assert.equal(drawn(result, [5.5, 1]), false);
});

test('a cropped concave shore keeps separate pieces without bridging the water between them', () => {
  const coast = [[[0, 0], [8, 0], [8, 8], [6, 8], [6, 2], [2, 2], [2, 8], [0, 8], [0, 0]]];
  const result = unknownGround([region('offshore district', rect(1, 4, 7, 6))], [], { land: [coast] });
  assert.ok(drawn(result, [1.5, 5]));
  assert.ok(drawn(result, [6.5, 5]));
  assert.equal(drawn(result, [4, 5]), false);
  assert.equal(result.areas.features[0].geometry.coordinates.length, 2);
});
