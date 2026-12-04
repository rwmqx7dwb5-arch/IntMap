import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { liftFunction } from './helpers/lift-function.mjs';
import assert from 'node:assert/strict';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { administrativeAnchor, administrativeDisplayRules, displayLevelAt, displayLevelExpression } from '../js/admin-display-hierarchy.js';
import { ADMIN_MIN_ZOOM, ADMIN_PAINT } from '../js/border-style.js';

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

test('line classification selects a rank with its own stroke and zoom threshold', () => {
  const rules = administrativeDisplayRules('ohm', collection([[{ _gw: 365 }, 0]]), 19500615);
  const display = displayLevelExpression(rules, ['get', 'admin_level'], 1, 1);
  assert.deepEqual(display, ['case', ['all', ['==', ['to-number', ['get', 'admin_level'], 0], 4],
    ['within', rules[0].ground]], 2, 1]);
  assert.equal(ADMIN_PAINT(1)['line-color'], '#f2cc83');
  assert.equal(ADMIN_PAINT(2)['line-color'], '#cba6f7');
  assert.equal(ADMIN_PAINT(3)['line-color'], '#9fb5c8');
  assert.deepEqual(ADMIN_MIN_ZOOM, [0, 6, 8]);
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


test('rank variants follow the original dated filter and are removed outside the applicable system', () => {
  const layers = new Map();
  const engine = {
    add: layer => layers.set(layer.id, layer),
    has: id => layers.has(id),
    remove: id => layers.delete(id),
    getLayout: (id, key) => layers.get(id).layout[key],
    setFilter: (id, filter) => { layers.get(id).filter = filter; },
  };
  const rules = administrativeDisplayRules('ohm', collection([[{ _gw: 365 }, 0]]), 19500615);
  const expression = displayLevelExpression(rules, ['get', 'admin_level'], 1, 1);
  const context = vm.createContext({
    GE: () => ({ layers: engine }), cfg: { displayLevel: 1 }, ADMIN_PAINT, ADMIN_MIN_ZOOM,
    lineSpecs: new Map(), alternateIds: new Map(), lineDisplay: expression, fallbackDisplay: 1,
  });
  const source = readFileSync(new URL('../js/time-admin1.js', import.meta.url), 'utf8');
  vm.runInContext(['syncLine', 'addRankedLine', 'setRankedFilter'].map(name => liftFunction(source, name)).join('\n'), context);
  const dated = ['has', 'start_decdate'];
  context.addRankedLine({ id: 'tile', filter: dated, layout: { visibility: 'visible' }, paint: ADMIN_PAINT(1) }, undefined, true);
  assert.equal(layers.get('tile-rank-2').minzoom, 6);
  assert.equal(layers.get('tile-rank-2').layout.visibility, 'visible');
  assert.equal(layers.get('tile-rank-2').paint['line-color'], '#cba6f7');
  const changed = ['has', 'end_decdate'];
  context.setRankedFilter('tile', changed);
  for (const [id, rank] of [['tile', 1], ['tile-rank-2', 2]]) {
    assert.equal(JSON.stringify(layers.get(id).filter), JSON.stringify(['all', changed, ['==', expression, rank]]));
  }
  context.lineDisplay = 1;
  context.syncLine('tile');
  assert.deepEqual(layers.get('tile').filter, changed);
  assert.equal(layers.has('tile-rank-2'), false);
});
