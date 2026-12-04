import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { liftFunction } from './helpers/lift-function.mjs';
import assert from 'node:assert/strict';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { administrativeAnchor, administrativeDisplayRules, displayLevelAt, displayLevelExpression, prepareHistoricalDisplayGeometry } from '../js/admin-display-hierarchy.js';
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


test('lazy containment windows preserve the full border and its holes', async () => {
  const day = 19500615;
  const countries = collection([[{ _gw: 365 }, 0]]);
  const outline = Array.from({ length: 2048 }, (_, i) => {
    const angle = i * 2 * Math.PI / 2048;
    return [60 * Math.cos(angle), 30 * Math.sin(angle)];
  });
  outline.push(outline[0]);
  countries.features[0].geometry.coordinates = [outline, [[1, 1], [1, 3], [3, 3], [3, 1], [1, 1]]];
  const [original] = administrativeDisplayRules('ohm', countries, day);
  assert.equal(original.within[0], 'within');
  assert.equal(prepareHistoricalDisplayGeometry(countries, 20000101), undefined);
  await prepareHistoricalDisplayGeometry(countries, day);
  const [optimized] = administrativeDisplayRules('ohm', countries, day);
  assert.equal(optimized.within[0], 'case');
  assert.deepEqual(optimized.within.at(-1), original.within, 'lines crossing windows use the full geometry');
  const inShape = (point, [, geometry]) => booleanPointInPolygon(point, geometry, { ignoreBoundary: true });
  const withinWindows = point => {
    for (let i = 1; i < optimized.within.length - 1; i += 2) {
      if (inShape(point, optimized.within[i])) {
        const result = optimized.within[i + 1];
        return result !== false && inShape(point, result);
      }
    }
    return inShape(point, optimized.within.at(-1));
  };
  for (const point of [[2, 2], [6, 5], [29.9, 10], [30.1, 10], [80, 5]]) {
    assert.equal(withinWindows(point), inShape(point, original.within), point.join(','));
  }
  assert.strictEqual(administrativeDisplayRules('ohm', countries, day)[0].within, optimized.within);
});

test('a late country frame reranks already drawn subdivisions only for its own date', async () => {
  const day = 19500615, drawn = [], first = collection([[{ _gw: 365 }, 0]]);
  const second = collection([[{ _gw: 365 }, 10]]);
  const region = collection([[{ _lvl: 4 }, 3]]);
  let frame = { when: { y: 1949, m: 6, d: 15 }, countries: first };
  let finish;
  const preparing = new Promise(resolve => { finish = resolve; });
  const context = vm.createContext({
    cfg: { displayLevel: 1 }, shownSeq: 1, shownWhen: [1950, 6, 15], shownFC: region,
    rankedCountries: null, rankingCountries: null, partsOfDay: value => value,
    _ymd: (y, m, d) => y * 10000 + m * 100 + d,
    eraBorders: () => ({ drawnAt: () => frame.when, currentFC: () => frame.countries }),
    current: seq => seq === 1,
    hierarchy: { prepareHistoricalDisplayGeometry: countries => countries === first ? preparing : undefined },
    setDisplayRules: (date, upper, countries) => { drawn.push([date, upper, countries]); return true; },
    apply: fc => drawn.push(fc),
  });
  const source = readFileSync(new URL('../js/time-admin1.js', import.meta.url), 'utf8');
  vm.runInContext(['countriesDrawnOn', 'reconcileCountryRank'].map(name => liftFunction(source, name)).join('\n'), context);
  context.reconcileCountryRank();
  assert.deepEqual(drawn, [], 'the previous date may finish first');
  frame = { when: { y: 1950, m: 6, d: 15 }, countries: first };
  context.reconcileCountryRank();
  assert.deepEqual(drawn, [], 'wait for geometry preparation');
  frame = { ...frame, countries: second };
  context.reconcileCountryRank();
  finish();
  await preparing;
  assert.deepEqual(drawn, [[day, region, second], region], 'only the latest same-date geometry is applied');
});

test('dated labels take over where a reused modern label has an ambiguous display tier', () => {
  const dated = collection([[{ _lvl: 4, _open: 1, NAME: 'Changed tier' }, 0],
    [{ _lvl: 4, _open: 1, NAME: 'Same tier' }, 10]]);
  const features = [2, 12].map((x, id) => ({ id, geometry: { coordinates: [x, 2] } }));
  const rules = administrativeDisplayRules('ohm', collection([[{ _gw: 365 }, 0]]), 19500615);
  const context = vm.createContext({
    cfg: { displayLevel: 1, lo: 3, hi: 4, now: { names: true } }, displayRules: rules,
    hierarchy: { administrativeAnchor, displayLevelAt }, booleanPointInPolygon,
    presentOn: () => true, surveyed: () => false,
    eraBorders: () => ({ labelFC: fc => structuredClone(fc) }),
    GE: () => ({ coords: { querySourceFeatures: () => features } }),
  });
  const source = readFileSync(new URL('../js/time-admin1.js', import.meta.url), 'utf8');
  vm.runInContext(['presentLabelInOriginalTier', 'labelsFor', 'readPresentNames']
    .map(name => liftFunction(source, name)).join(String.fromCharCode(10)), context);
  assert.deepEqual(Array.from(context.readPresentNames({ todayAt: () => true })), [1]);
  assert.deepEqual(Array.from(context.labelsFor(dated).features, f => [f.properties.NAME, f.properties._displayLevel]),
    [['Changed tier', 2]]);
  context.cfg.now.names = false;
  assert.equal(context.labelsFor(dated).features.length, 2, 'a tier without reused place labels keeps its own names');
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
