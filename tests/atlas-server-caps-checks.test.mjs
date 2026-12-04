/* atlas-server-caps — the server twin of the page's GIS (data.gis) runs the page's own GIS on a whole table in ONE call (no model per row) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHeadlessGis } from '../supabase/functions/_shared/gis-headless.js';
import { loadGis } from '../supabase/functions/_shared/gis-loader.js';
import { SERVER_CAPS, makeServerCaps } from '../supabase/functions/_shared/atlas-server-caps.js';
import { runJob } from '../supabase/functions/_shared/atlas-job-runner.js';
import { fakeDb } from './helpers/atlas-job-runner-db.mjs';

const gis = makeHeadlessGis({ loadGis, now: () => Date.now() });
const lane = makeServerCaps({ gis });

test('① data.gis is a twin the lane hands out, and its operations are the ones the GIS declares', async () => {
  assert.ok(SERVER_CAPS['data.gis']);
  assert.ok(lane.catalogue().some((c) => c.id === 'data.gis'));
  const r = await lane.run('data.gis', { describe: true });
  assert.equal(r.ok, true);
  assert.ok(r.data.ops.length >= 10, 'discovered, not written: ' + r.data.ops.length);
  assert.deepEqual(r.data.ops.map((o) => o.id), (await gis.ops()).map((o) => o.id));
});

test('② a whole table is answered by one operation: 500 points against 40 sites, no per-row call', async () => {
  const pt = (k, id, lng, lat) => ({ type: 'Feature', properties: { [k]: id }, geometry: { type: 'Point', coordinates: [lng, lat] } });
  const cities = Array.from({ length: 500 }, (_, i) => pt('city', 'c' + i, -170 + (i * 340) / 500, -60 + ((i * 37) % 120)));
  const ports = Array.from({ length: 40 }, (_, i) => pt('port', 'p' + i, -170 + i * 8.5, -50 + ((i * 53) % 100)));
  const r = await lane.run('data.gis', { op: 'nearestJoin', inputs: [cities, ports], params: {} });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 400));
  assert.equal(r.data.count, 500);
  assert.equal(r.data.result.features.length, 500, 'the whole answer: where it is kept is decided by the runner (keepOutput), not by the twin');
  const keys = Object.keys(r.data.result.features[0].properties);
  assert.ok(keys.some((k) => /dist|km|nearest/i.test(k)), 'a distance column came back: ' + keys.join(','));
});

test('③ what the server cannot do is named, never a smaller answer', async () => {
  assert.equal((await lane.run('data.gis', { op: 'buffer', inputs: ['layer:ports'] })).code, 'part_unsupported_on_server');
  assert.equal((await lane.run('data.gis', { op: 'buffer', inputs: [], acquire: { bounds: [0, 0, 1, 1] } })).code, 'part_unsupported_on_server');
  assert.equal((await lane.run('data.gis', { op: 'nope', inputs: [[]] })).code, 'unknown_op');
  assert.equal((await makeServerCaps({}).run('data.gis', { describe: true })).code, 'no_gis', 'a runtime with no GIS says so');
});

test('separate capability runners sharing a GIS return only their own data and source', async () => {
  const run = (name) => makeServerCaps({
    gis: makeHeadlessGis({ loadGis, now: () => 0 }),
    fetchGeoJson: async () => ({
      ok: true, json: { type: 'FeatureCollection', features: [
        { type: 'Feature', properties: { name, measured: 1 }, geometry: { type: 'Point', coordinates: [1, 2] } },
      ] },
    }),
  }).run('data.gis', { op: 'filter', inputs: ['https://data.example/' + name + '.geojson'],
    params: { where: [{ field: 'measured', op: '==', value: 1 }] } });
  const names = ['alder', 'birch', 'cedar'];
  const results = await Promise.all(names.map(run));
  for (const [i, name] of names.entries()) {
    const r = results[i];
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(r.data.result.features.map(f => f.properties.name), [name]);
    const manifest = JSON.stringify(r.data.manifest);
    assert.ok(manifest.includes(name + '.geojson'), manifest);
    assert.ok(names.filter(x => x !== name).every(x => !manifest.includes(x + '.geojson')), manifest);
  }
});

test('④ a worker task\'s maxOutput is carried by a runner that says so, and still refused by name by one that does not; images stay refused by name', async () => {
  const { planJob } = await import('../js/atlas-job-core.js');
  assert.equal(planJob([{ goal: 'g', maxOutput: 8000 }], { maxOutput: true }).ok, true);
  assert.equal(planJob([{ goal: 'g', maxOutput: 8000 }], {}).error, 'output_size_unsupported_on_server');
  assert.equal(planJob([{ goal: 'g', images: ['image-1'] }], { maxOutput: true }).error, 'images_unsupported_on_server');
  const taskId = 'W', reserved = [], requested = [];
  const db = fakeDb([{ id: taskId, deps: [], contract: { goal: 'Summarize the report', maxOutput: 8000 } }]);
  await runJob({
    db, job: db.st.job, holder: db.st.job.lease_holder, now: () => 0, budgetMs: 5000, leaseSeconds: 150,
    system: 'SYS', money: { estimate(_chars, _web, maxOutput) { reserved.push(maxOutput); return 100; }, actual: () => 10 },
    async callModel(_system, _prompt, { maxOutput }) {
      requested.push(maxOutput);
      return { text: requested.length === 1 ? '{}' : '{"summary":"Read the report"}', usage: {} };
    },
  });
  assert.deepEqual(requested, [8000, 8000]);
  assert.deepEqual(reserved, requested);
  assert.equal(db.st.tasks.get(taskId).status, 'done');
});
