import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import vm from 'node:vm';
import { makeAtlasState } from '../js/atlas-state.js';
import { researchLayerUses } from '../js/layer-state.js';
import { RailSchema } from '../js/rail-schema.js';

const source = readFileSync(new URL('../js/railways.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace('export function railways', 'function railways');
const fixture = new URL('../data/railways/world.json.gz', import.meta.url);
function setup() {
  const sources = new Map(), reads = [];
  const layers = {
    hasSource: id => sources.has(id), addSource: (id, def) => sources.set(id, def.data),
    removeSource: id => sources.delete(id), setSourceData: (id, fc) => sources.set(id, fc),
    has: () => false, add() {}, setLayout() {}
  };
  const context = { window: {IntMapLabelScale: {sub: n => n}}, RailSchema, clearTimeout,
    IntMapLang: {pick: () => () => '', pickArgs: () => (...a) => a},
    IntMapGeoEngine: {layers, events: {onLayer() {}, on() {}}, camera: {getZoom: () => 3}},
    loadData: () => new Promise(resolve => reads.push(resolve)) };
  const rail = vm.runInNewContext(source + '\nrailways({canDraw: () => true})', context);
  return {rail, sources, reads};
}
const drain = () => new Promise(resolve => setImmediate(resolve));

test('a delayed world read still answers its other reader without restoring released map data', async () => {
  const {rail, sources, reads} = setup();
  rail.toggle(true);
  let comparison;
  rail.load(fc => { comparison = fc; });
  rail.toggle(false);
  rail.drop();
  assert.equal(rail.count(), 0);
  reads[0](JSON.parse(gunzipSync(readFileSync(fixture))));
  await drain();
  assert.ok(comparison.features.length > 100000);
  assert.equal(rail.count(), 0);
  assert.equal(sources.size, 0);
  assert.equal(reads.length, 1);
  rail.toggle(true);
  await drain();
  assert.equal(sources.get('rail-src'), comparison);
  assert.equal(reads.length, 1);
});

test('the last main-map reader releases all rail sources at the normal off switch', async () => {
  const {rail, sources, reads} = setup();
  rail.toggle(true);
  reads[0](JSON.parse(gunzipSync(readFileSync(fixture))));
  await drain();
  assert.ok(rail.count() > 100000);
  rail.toggle(false);
  assert.equal(rail.count(), 0);
  assert.equal(sources.size, 0);
});

test('inspection ownership follows actual checkboxes for any layer and preserves a final map', () => {
  const leases = researchLayerUses();
  function checked() { return Object.assign(new EventTarget(), {checked: true}); }
  const lake = checked(), reader = checked(), final = checked(), changed = checked();
  leases.hold(lake, 11, false);
  leases.hold(lake, 22, true);
  leases.hold(reader, 11, true);
  leases.hold(final, 11, false);
  leases.keep(final);
  leases.hold(changed, 11, false);
  changed.checked = false;
  changed.dispatchEvent(new Event('change'));
  changed.checked = true;
  changed.dispatchEvent(new Event('change'));
  leases.finish(11);
  for (const box of [reader, final, changed, lake]) assert.equal(box.checked, true);
  leases.finish(22);
  assert.equal(lake.checked, false);
});

test('answer delivery defers a discarded layer until the competing reader finishes, and restores its opacity', () => {
  const leases = researchLayerUses(), ledger = makeAtlasState({});
  const box = Object.assign(new EventTarget(), {id: 'wetlands', checked: false});
  let opacity = 0.4, changes = 0;
  box.addEventListener('change', () => {changes++;});
  ledger.registerRestorer('layers', {
    covers: ['map.layer'], undoEntries: true,
    capture: () => ({[box.id]: {on: box.checked, opacity}}),
    restore(want, now, delivery) {
      const target = want[box.id];
      if (target.on !== now[box.id].on && !leases.deferRelease(box, delivery.deliveryTurn)) {
        box.checked = target.on;
        box.dispatchEvent(new Event('change'));
      }
      opacity = target.opacity;
    },
  });
  ledger.beginTurn(1, 'Explore this layer', {observeWrites: true});
  const record = ledger.observeWrites(1, ['map.layer'], 'inspect');
  box.checked = true;
  opacity = 0.8;
  record();
  leases.hold(box, 2, true);
  leases.adopt(1, new Set());
  ledger.restoreExploratoryEntries(1, 'layers', [{id: 'inspect', key: box.id}], new Map());
  leases.finish(1);
  assert.deepEqual([box.checked, opacity, changes], [true, 0.4, 0]);
  leases.finish(2);
  assert.deepEqual([box.checked, changes], [false, 1]);
});

test('an explicit selection settles provisional promotion while a turn without that list keeps its requested map', () => {
  for (const selected of [new Set(), new Set(['quarries']), null]) {
    const leases = researchLayerUses();
    const box = Object.assign(new EventTarget(), {id: 'quarries', checked: true});
    leases.hold(box, 1, false);
    leases.keep(box, 1);
    if (selected) leases.adopt(1, selected);
    leases.finish(1);
    assert.equal(box.checked, selected === null || selected.has(box.id));
  }
});

test('releasing a provisional promotion withdraws only that turn’s claim', () => {
  const uses = researchLayerUses(), box = Object.assign(new EventTarget(), {checked: true});
  uses.hold(box, 1, false);
  uses.keep(box, 1);
  uses.hold(box, 2, true);
  uses.release(box, 1);
  uses.finish(1);
  assert.equal(box.checked, true);
  uses.finish(2);
  assert.equal(box.checked, false);
});

test('the desktop budget relieves pressure only after sustained high heap usage', () => {
  const guard = readFileSync(new URL('../js/label-occlusion.js', import.meta.url), 'utf8')
    .replace(/^import .*$/gm, '').replace('export function', 'function');
  let tick, relieved = 0, device;
  const memory = {usedJSHeapSize: 40, jsHeapSizeLimit: 100};
  const window = {_imPhoneClass: () => false,
    IntMapMemBudget: {adopt: value => {device = value;}, relieve: () => {relieved++;}}};
  vm.runInNewContext(guard + '\nmakeLabelOcclusion({}, {GE:()=>({hasRenderer:()=>false})});', {
    performance: {memory}, window, everyTick: (name, ms, action) => {tick = action;},
  });
  assert.equal(device, false);
  tick();
  memory.usedJSHeapSize = 90;
  tick();
  assert.equal(relieved, 0);
  tick();
  assert.equal(relieved, 1);
});
