import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasCapabilities, MAP_RENDERER_UNAVAILABLE } from '../js/atlas-capabilities.js';
import { applyParked, deviceJobFacts } from '../js/atlas-jobs-client.js';
import { IntMapGeoEngine } from '../js/geo-engine.js';

test('renderer loss blocks camera effects and leaves saved work and data capabilities available', () => {
  let available = false;
  const caps = makeAtlasCapabilities({});
  caps.bindRuntime({ dispatch: () => {}, mapAvailable: () => available });
  const camera = caps.resolve('view.zoom');
  const query = caps.resolve('data.query');
  assert.deepEqual(camera.availability(), { available: false, reason: MAP_RENDERER_UNAVAILABLE });
  assert.equal(caps.resolve('work.job').availability().available, true);
  assert.equal(query.availability().available, true);
  const data = query.verify({}, {}, { ids: [] }, { ids: ['point'] }, { ok: true, objectIds: ['point'], html: '<table></table>' });
  assert.equal(data.status, 'unobserved');
  assert.deepEqual(data.produced, ['explanation']);
  assert.deepEqual(data.objectIds, []);
  assert.equal(data.html, '<table></table>');
  available = true;
  assert.equal(camera.availability().available, true);
});

test('drawing observes both WebGL loss and an adapter that needs its view rebuilt', async () => {
  let lost = false, usable = true;
  const canvas = { getContext: () => ({ isContextLost: () => lost }) };
  const geo = IntMapGeoEngine.makeFacade({
    raw: () => ({}), getCanvas: () => canvas, contextUsable: () => usable,
    canDraw: () => true, styleReady: () => true,
  });
  assert.equal(geo.render.drawn({}).observable, true);
  lost = true;
  assert.equal(geo.hasRenderer(), true);
  assert.equal(geo.canDraw(), false);
  assert.equal(await geo.render.ticking(), false);
  lost = false;
  assert.equal(geo.render.available(), true);
  usable = false;
  assert.equal(geo.ready(), false);
  assert.equal(geo.render.drawn({}).observable, false);
});

test('reading a saved job keeps unapplied map steps and their dependants pending', async () => {
  const job = { id: 'job-test', status: 'done', tasksDone: 2, tasksEnded: 2, tasks: [
    { id: 'view', state: 'done', parked: { capability: 'view.zoom' } },
    { id: 'draw', state: 'done', deps: ['view'], parked: { capability: 'map.drawLine' } },
  ] };
  const applied = new Set(), memory = { has: id => applied.has(id), add: id => applied.add(id) };
  const calls = [];
  const apply = async step => { calls.push(step.capability); return { ok: true }; };
  const results = await applyParked(job, async () => ({ ok: false, deferred: true }), memory);
  const pending = deviceJobFacts(job, memory, results);
  assert.deepEqual(pending.tasks.map(task => task.application), ['pending', 'pending']);
  assert.equal(pending.applicationsPending, 2);
  assert.equal(memory.attempts.size, 0);
  const finished = deviceJobFacts(job, memory, await applyParked(job, apply, memory));
  assert.deepEqual(finished.tasks.map(task => task.application), ['applied', 'applied']);
  await applyParked(job, apply, memory);
  assert.deepEqual(calls, ['view.zoom', 'map.drawLine']);
});
