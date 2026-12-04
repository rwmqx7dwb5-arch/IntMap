import test from 'node:test';
import assert from 'node:assert/strict';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { administrativeAnchor, administrativeDisplayRules, displayLevelAt, displayLevelExpression } from '../js/admin-display-hierarchy.js';
import { ADMIN_CLASSIFIED_PAINT } from '../js/border-style.js';

const polygon = x => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 5, 0], [x + 5, 5], [x, 5], [x, 0]]] });
const collection = rows => ({ type: 'FeatureCollection', features: rows.map(([properties, x]) =>
  ({ type: 'Feature', properties, geometry: polygon(x) })) });
const displayAt = (rules, raw, x) => displayLevelAt(rules, raw, [x, 2], booleanPointInPolygon);

test('the same source number can mean different levels for different administrations', () => {
  const world = collection([[{ __code: 'JPN' }, 0], [{ __code: 'CHN' }, 10], [{ __code: 'USA' }, 20]]);
  const rules = administrativeDisplayRules('osm', world);
  assert.equal(displayAt(rules, 7, 2), 2);
  assert.equal(displayAt(rules, 7, 22), 3);
  assert.equal(displayAt(rules, 6, 12), 3);
  assert.equal(displayAt(rules, 6, 22), 2);
  assert.equal(displayAt(rules, 4, 2), 1);
});

test('a dated historical system does not reclassify neighbours or its successors', () => {
  const world = collection([[{ _gw: 365 }, 0], [{ _gw: 290 }, 10]]);
  const soviet = administrativeDisplayRules('ohm', world, 19500615);
  assert.equal(displayAt(soviet, 3, 2), 1);
  assert.equal(displayAt(soviet, 4, 2), 2);
  assert.equal(displayAt(soviet, 4, 12), 1);
  assert.equal(displayAt(administrativeDisplayRules('ohm', world, 19920101), 4, 2), 1);
});

test('a dated constituent can give its own child units a visual tier without recoding its peers', () => {
  const polities = collection([[{ _gw: 255 }, 0]]);
  const constituent = collection([[{ _ck: 'r2745229' }, 0]]);
  const rules = administrativeDisplayRules('ohm', polities, 19000615, constituent);
  assert.equal(displayAt(rules, 3, 2), 1);
  assert.equal(displayAt(rules, 4, 2), 2);
  assert.equal(displayAt(rules, 4, 12), 1);
  assert.equal(displayAt(administrativeDisplayRules('ohm', polities, 19000615), 4, 2), 1);
});

test('line classification and paint distinguish the territorial condition from the source numbers', () => {
  const rules = administrativeDisplayRules('ohm', collection([[{ _gw: 365 }, 0]]), 19500615);
  const display = displayLevelExpression(rules, ['get', 'admin_level'], 1, 1);
  assert.deepEqual(display, ['case', ['all', ['==', ['to-number', ['get', 'admin_level'], 0], 4],
    ['within', rules[0].ground]], 2, 1]);
  const paint = ADMIN_CLASSIFIED_PAINT(display);
  assert.deepEqual(paint['line-color'], ['match', display, 1, '#f2cc83', 2, '#cba6f7', '#9fb5c8']);
  const opacity = paint['line-opacity'];
  assert.deepEqual(opacity[opacity.indexOf(5.999) + 1].slice(-3), [2, 0, 0]);
  assert.deepEqual(opacity[opacity.indexOf(6) + 1].slice(-3), [2, 0.72, 0]);
});


test('a historical label point stays inside a concave polygon and outside its hole', () => {
  const geometry = { type: 'Polygon', coordinates: [
    [[0, 0], [8, 0], [8, 2], [5, 2], [5, 8], [0, 8], [0, 0]],
    [[1, 1], [1, 6], [4, 6], [4, 1], [1, 1]],
  ] };
  const point = administrativeAnchor(geometry.coordinates);
  assert.ok(booleanPointInPolygon(point, geometry, { ignoreBoundary: true }));
  assert.deepEqual(administrativeAnchor(geometry.coordinates), point);
});
