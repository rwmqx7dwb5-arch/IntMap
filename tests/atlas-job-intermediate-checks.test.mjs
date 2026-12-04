import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeDb } from './helpers/atlas-job-runner-db.mjs';
import { runJob } from '../supabase/functions/_shared/atlas-job-runner.js';
import { makeJobsClient } from '../js/atlas-jobs-client.js';

const url = 'https://example.org/points.geojson';
const features = Array.from({ length: 51 }, (_, id) => ({ type: 'Feature', properties: { id }, geometry: { type: 'Point', coordinates: [id, 0] } }));
const call = { capability: 'data.gis', args: { op: 'filter', inputs: [url], params: { where: [] } } };
async function stopped(reason = 'cost_cap') {
  const db = fakeDb([{ id: 'source', deps: [], contract: {} }, { id: 'w', deps: ['source'], contract: { goal: 'Analyze points', tools: ['data.gis'] } }]);
  const task = db.st.tasks.get('w');
  const input = db.st.tasks.get('source');
  Object.assign(input, { status: 'done', result: { data: { output: { id: 'source', version: 'first' } } } });
  const job = db.st.job;
  const originalRpc = db.rpc;
  let reserves = 0, fetches = 0;
  db.rpc = (name, args) => name === 'atlas_job_reserve' && ++reserves === 2 && reason === 'cost_cap' ? { data: false } : originalRpc(name, args);
  const run = (reply) => runJob({ db, job, holder: job.lease_holder, leaseSeconds: 150, budgetMs: 5000, now: () => 0,
    capabilities: { has: () => true, catalogue: () => [{ id: 'data.gis' }], run: async () => {
      fetches++;
      return { ok: true, data: { result: { type: 'FeatureCollection', features } }, sources: [{ url }] };
    } }, callModel: async () => ({ text: JSON.stringify(reply()), usage: {} }), system: 'SYS',
    inlineOutputBytes: 900, money: { estimate: () => 10, actual: () => 5 } });
  await run(() => {
    if (reason === 'offline' && reserves > 1) throw Object.assign(new Error('connection closed'), { code: reason });
    return { calls: [call] };
  });
  assert.equal(task.code, reason);
  return { db, run, task, job, fetches: () => fetches };
}

for (const change of ['none', 'request', 'contract', 'input']) {
  test('51 saved GIS rows survive cost refusal and resume checks ' + change, async () => {
    const { db, run, job, task, fetches } = await stopped();
    const client = makeJobsClient({ sb: db });
    const got = await client.output(job.id, 'w');
    assert.equal(got.ok, true, got.code);
    assert.deepEqual(got.features, features);
    assert.equal(got.sources[0].url, url);
    assert.equal(task.status, 'refused');
    assert.equal(task.result.intermediate, true);
    if (change === 'input') db.st.tasks.get('source').result.data.output.version = 'revised';
    if (change === 'request') job.amends.push('Use the revised area filter.');
    if (change === 'contract') task.contract.goal = 'New conditions';
    Object.assign(job, { status: 'running', lease_holder: 'h2' });
    task.status = 'queued';
    let rounds = 0;
    const revised = change === 'request' ? { ...call, args: { ...call.args, params: { where: [{ field: 'id', op: '>=', value: 0 }] } } } : call;
    const output = change === 'request' ? '@2:data.result' : '@1:data.result';
    await run(() => ++rounds === 1 ? { calls: [revised] } : { summary: 'Finished', output });
    assert.equal(task.status, 'done');
    assert.equal(fetches(), change === 'none' ? 1 : 2);
    if (change === 'request') assert.deepEqual(task.progress.entries.map(entry => entry.conditionsVersion), [0, 1]);
    assert.deepEqual((await client.output(job.id, 'w')).features, features);
  });
}

test('a provider disconnect after the GIS round leaves the verified output readable', async () => {
  const { db, task, job, fetches } = await stopped('offline');
  assert.equal(task.status, 'failed');
  const got = await makeJobsClient({ sb: db }).output(job.id, 'w');
  assert.deepEqual(got.features, features);
  assert.deepEqual(got.sources, [{ url }]);
  assert.equal(fetches(), 1);
});
