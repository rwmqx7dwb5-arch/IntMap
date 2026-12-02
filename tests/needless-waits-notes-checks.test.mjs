/* ============================================================================
 *  Needless waits and a blanket caveat — regression checks
 *  A wait must be for a condition that can be named; a caveat must be about a thing that is broken.
 *   ① Atlas asks the gazetteer ONCE for a water-shaped name (the old second pass sent the same
 *      query 900 ms later), and a water body that is not found is still an honest miss (#R117).
 *   ② Every Atlas painter waits through js/atlas-paint-wait.js — behaviourally: it proceeds the
 *      moment the engine answers, never on a clock.
 *   ③ The layer panel's rows are built without a fixed delay.
 *   ④ The «Others» group carries no blanket «may be incomplete» note, in code or in locales.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePaintWhenDrawable, DRAW_FENCE_MS } from '../js/atlas-paint-wait.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('① a water-shaped name is asked of the gazetteer once, and a miss stays an honest miss', () => {
  const src = read('js/atlas-console.js');
  const a = src.indexOf('async function resolveHlTargetRaw');
  const b = src.indexOf('const dir=parseDirectional(nm)', a);
  assert.ok(a > 0 && b > a, 'resolveHlTargetRaw located');
  const body = src.slice(a, b);
  assert.equal((body.match(/_nomExtent\(nm, gv\)/g) || []).length, 1, 'one ask, not a second identical one');
  assert.doesNotMatch(body, /_wi\b|setTimeout\(r,900\)/, 'no second pass and no 900 ms gap');
  assert.match(body, /if\(isWaterQ\) return null;/, '#R117: never an AI-traced outline for water');
});

test('② the painter waits for the engine and not for a clock', async () => {
  const timers = [];
  const setTimer = (fn, ms) => { timers.push(ms); return 0; };
  let drawable = false; let release; const engine = new Promise((r) => { release = () => { drawable = true; r(); }; });
  let tries = 0;
  const wait = makePaintWhenDrawable({ whenCanDraw: () => engine, ensureData: async () => {}, setTimer });
  const p = wait(() => { tries++; return drawable; });
  await Promise.resolve();
  assert.equal(tries, 1, 'tried at once');
  release();
  assert.equal(await p, true);
  assert.equal(tries, 2, 'exactly one more try, after the engine said so');
  assert.deepEqual(timers, [DRAW_FENCE_MS], 'the only timer is the fence');
});

test('② an already-drawable map costs no wait; a map that never answers is fenced; data is awaited only when asked', async () => {
  const never = new Promise(() => {});
  let fence; const setTimer = (fn) => { fence = fn; return 0; };
  const w1 = makePaintWhenDrawable({ whenCanDraw: () => never, ensureData: async () => {}, setTimer });
  assert.equal(await w1(() => true), true);
  assert.equal(fence, undefined, 'no timer when the first try draws');
  const p = w1(() => false); await Promise.resolve(); await Promise.resolve(); fence();
  assert.equal(await p, false, 'honest false once the fence fires');
  let dataIn = false; let calls = 0;
  const w2 = makePaintWhenDrawable({ whenCanDraw: async () => {}, ensureData: async () => { dataIn = true; }, setTimer });
  assert.equal(await w2(() => { calls++; return dataIn; }, { data: true }), true);
  assert.equal(calls, 3);
  dataIn = false; calls = 0; let asked = 0;
  const w3 = makePaintWhenDrawable({ whenCanDraw: async () => {}, ensureData: async () => { asked++; }, setTimer });
  assert.equal(await w3(() => false), false);
  assert.equal(asked, 0, 'ensureData is for highlight only');
});

test('② no Atlas painter keeps its own 600/700 ms poll', () => {
  for (const f of ['js/atlas-cap-map.js', 'js/atlas-cap-research.js', 'js/atlas-console.js']) {
    assert.doesNotMatch(read(f), /setTimeout\(r\d?,[67]00\)/, f + ' polls on a fixed step');
  }
});

test('③ the layer panel rows are built without a fixed delay', () => {
  assert.doesNotMatch(read('js/layer-packs.js'), /setTimeout\(buildUI,(1000|800)\)/);
  const mu = read('js/map-ui.js');
  assert.doesNotMatch(mu, /setTimeout\(mount,400\)|setTimeout\(mountButton,1500\)/);
  assert.match(mu, /mountButton\(\);/);
});

test('④ the Others group has no blanket caveat anywhere', () => {
  for (const f of ['js/data-layers.js', 'js/layer-dropdown.js', 'css/intmap.css', 'js/locales/ui.fr.js', 'js/locales/ui.ko.js', 'js/locales/ui.zh.js', 'js/locales/ui.zh-hans.js']) {
    assert.doesNotMatch(read(f), /lyr-others-note|May be incomplete or not fully working/, f);
  }
});
