import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fakeDb } from './helpers/atlas-job-runner-db.mjs';
import { planJob, readJobFeaturePart } from '../js/atlas-job-core.js';
import { makeJobsClient } from '../js/atlas-jobs-client.js';
import { makeAtlasComputeClient } from '../supabase/functions/_shared/atlas-compute-client.js';
import { runJob } from '../supabase/functions/_shared/atlas-job-runner.js';
import { makeServerCaps } from '../supabase/functions/_shared/atlas-server-caps.js';
import { loadGis } from '../supabase/functions/_shared/gis-loader.js';
import { makeHeadlessGis } from '../supabase/functions/_shared/gis-headless.js';
import { createComputeWorker } from '../scripts/atlas-compute-worker.mjs';
import { chooseWorkspace } from '../js/atlas-work-store.js';

const money = { estimate: () => 10, actual: () => 5 };
const replay = (db, capabilities, options = {}) => runJob({
  db, job: db.st.job, holder: db.st.job.lease_holder, capabilities, money, leaseSeconds: 150,
  system: 'test system', budgetMs: 5000, now: () => 0, ...options,
});

test('over-width tool plans survive a worker interruption with stable numbers and saved fast calls', async () => {
  const db = fakeDb([{ id: 'w', deps: [], contract: { goal: 'Read all inputs', tools: ['demo.read'] } }]);
  const row = db.st.tasks.get('w');
  let releaseSlow;
  const slow = new Promise((resolve) => { releaseSlow = resolve; });
  const made = [];
  let active = 0, peak = 0, requests = 0, now = 0;
  const planned = Array.from({ length: 9 }, (_, i) => ({ capability: 'demo.read', args: { i } }));
  const lane = {
    has: () => true, catalogue: () => [{ id: 'demo.read' }], exclusive: () => false,
    async run(_id, { i }) {
      if (i !== 1) await slow;
      return { ok: true, data: { i } };
    },
  };
  const read = lane.run;
  lane.run = async (...args) => {
    peak = Math.max(peak, ++active);
    try { return await read(...args); } finally { active--; }
  };
  const rpc = db.rpc;
  db.rpc = async (name, args) => {
    const result = await rpc(name, args);
    if (name === 'atlas_job_task_progress' && args.p_progress.entries.length) {
      const last = args.p_progress.entries.at(-1);
      if (!made.includes(last.args.i)) made.push(last.args.i);
      if (args.p_progress.entries.length === 1) { now = 6000; releaseSlow(); }
    }
    return result;
  };
  const callModel = async (_system, prompt) => {
    requests++;
    if (requests > 1) {
      for (let n = 1; n <= planned.length; n++) assert.ok(prompt.includes('[' + n + ']'), 'missing call ' + n);
    }
    return { text: JSON.stringify(requests === 1 ? { calls: planned } : { summary: 'all read' }), usage: {} };
  };
  assert.equal((await replay(db, lane, { callModel, now: () => now })).outcome, 'more');
  assert.equal(row.progress.pendingPlan.numbers.length, 9);
  assert.ok(row.progress.entries.length >= 1);
  assert.ok(row.progress.pendingPlan.calls.length >= 1);
  const completed = row.progress.entries.map((entry) => entry.args.i);
  const original = lane.run;
  lane.run = async (...args) => {
    assert.ok(!completed.includes(args[1].i), 'a completed call was repeated');
    return original(...args);
  };
  now = 0;
  db.st.job.lease_holder = 'h2';
  assert.equal((await replay(db, lane, { callModel, now: () => now })).outcome, 'finished');
  assert.equal(row.status, 'done');
  assert.equal(row.progress.entries.length, 9);
  assert.equal(peak, 4);
  assert.equal(requests, 2);
});

async function launchWorker(t) {
  const secret = 'synthetic-test-secret';
  const script = fileURLToPath(new URL('../scripts/atlas-compute-worker.mjs', import.meta.url));
  const child = spawn(process.execPath, [script], { env: { ...process.env, ATLAS_COMPUTE_PORT: '0', ATLAS_COMPUTE_SECRET: secret }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  const line = await Promise.race([once(child.stdout, 'data').then(([buf]) => String(buf)), once(child, 'exit').then(([code]) => { throw new Error('worker exited: ' + code); })]);
  return { child, executor: makeAtlasComputeClient({ url: 'http://127.0.0.1:' + line.trim().split(' ').at(-1), secret, allowLoopback: true }) };
}

const sourceUrl = 'https://data.example/observations.geojson';
const points = (count) => Array.from({ length: count }, (_, sample) => ({
  type: 'Feature', properties: { sample, height: sample / 1000, description: 'station ' + sample },
  geometry: { type: 'Point', coordinates: [((sample * 19) % 35900) / 100 - 179.5, ((sample * 41) % 17000) / 100 - 85] },
}));
const sourceDataset = {
  provenance: { publisher: 'Synthetic survey', statedTime: '2024', licence: 'CC-BY-4.0', bounds: [-180, -85, 180, 85] },
  fields: [{ name: 'height', type: 'number', unit: 'm', quantity: { kind: 'intensive', concept: 'station height' } }],
  time: { kind: 'constant', start: '2024-01-01', end: '2024-12-31' }, sourceCrs: 'EPSG:4326',
};

const quantityPlan = [
  { id: 'source', kind: 'capability', capability: 'data.gis', args: { inputs: [sourceUrl] } },
  { id: 'buffer', kind: 'capability', capability: 'data.gis', args: { op: 'buffer', inputs: ['@source:data.result'], params: { radiusKm: 1 } } },
  { id: 'filtered', kind: 'capability', capability: 'data.gis', args: { op: 'filter', inputs: ['buffer'], params: { where: [{ field: 'sample', op: '<', value: 23 }] } } },
];

test('spatial joins and zonal vector aggregation resume against the same right-side version', async () => {
  const west = 178, east = -178;
  const polygon = { type: 'Polygon', coordinates: [[[west, -2], [east, -2], [east, 2], [west, 2], [west, -2]]] };
  const zones = Array.from({ length: 520 }, (_, i) => ({ type: 'Feature', geometry: polygon, properties: { zone: i } }));
  const members = [179, -179, 17].map((lon, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, 0] }, properties: { sample: i } }));
  const fc = features => ({ type: 'FeatureCollection', features });
  const make = (id, args) => ({ id, kind: 'capability', capability: 'data.gis', args });
  const join = { op: 'spatialJoin', params: { predicate: 'contains', cardinality: 'all' } };
  const count = { op: 'aggregate', params: { stat: 'count' } };
  const plan = planJob([
    make('zones', { inputs: [sourceUrl] }), make('members', { inputs: [fc(members)] }),
    make('join', { ...join, inputs: ['@zones:data.result', 'members'] }),
    make('count', { ...count, inputs: ['zones', '@members:data.result'] }),
  ], { kinds: ['capability'], capabilityOk: () => true, datasetSlots: () => ['inputs'] });
  assert.equal(plan.ok, true, plan.error);
  const db = fakeDb(plan.tasks);
  const runtime = await loadGis();
  const rightRegistrations = [];
  const rightReads = [];
  const unsubscribe = runtime.data.subscribe((event, dataset) => {
    if (event !== 'add' || dataset.id !== 'in2') return;
    rightRegistrations.push(dataset.count);
    const index = rightReads.push(0) - 1;
    const original = dataset.features;
    dataset.features = function () {
      rightReads[index]++;
      return original.call(this);
    };
  });
  const gis = makeHeadlessGis({ loadGis, now: () => 0 });
  const lane = makeServerCaps({ gis, fetchGeoJson: async () => ({ ok: true, json: fc(zones) }) });
  const run = lane.run.bind(lane), completed = new Set();
  let stopped = false;
  lane.run = async (id, args, opts) => {
    if (!opts.partition) return run(id, args, opts);
    const key = JSON.stringify([args.op, opts.partition.ref]);
    assert.ok(!completed.has(key), 'completed work was repeated after resuming');
    if (!stopped && args.op === 'spatialJoin' && completed.size) {
      stopped = true;
      return { ok: false, code: 'test_interruption', text: 'Stopped between committed parts' };
    }
    const result = await run(id, args, opts);
    if (result.ok) completed.add(key);
    return result;
  };
  await replay(db, lane, { inlineOutputBytes: 30_000 });
  const row = db.st.tasks.get('join');
  assert.equal(row.code, 'test_interruption');
  assert.ok(row.progress.partVersions.length);
  assert.deepEqual(runtime.data.ids(), [], 'the stopped lease releases its registered input');
  const first = row.progress.partVersions[0];
  Object.assign(db.st.job, { status: 'running', lease_holder: 'next-holder' });
  Object.assign(row, { status: 'queued', result: null });
  assert.equal((await replay(db, lane, { inlineOutputBytes: 30_000 })).outcome, 'finished');
  assert.equal(row.result.data.output.partVersions[0], first);
  unsubscribe();
  assert.deepEqual(rightRegistrations, [3, 3, 3], 'one registration per active lease and binary operation');
  assert.deepEqual(rightReads, [1, 1, 1], 'one traversal to prepare each right index');
  assert.deepEqual(runtime.data.ids(), [], 'no job state crosses the serial GIS registry boundary');
  for (const [task, spec] of [['join', join], ['count', count]]) {
    const got = db.st.tasks.get(task);
    assert.equal(got.status, 'done', JSON.stringify(got.result?.gaps));
    const fixed = db.st.tasks.get('members').result.data.output;
    assert.deepEqual(got.result.data.execution.right, { source: fixed.id, version: fixed.version });
    const output = got.result.data.output;
    const parts = Array.from({ length: output.parts }, (_, i) => db.st.artifacts.find(a => a.task_id === task && a.part === output.first + i).body.features);
    const expected = await gis.run({ ...spec, inputs: [zones, members] });
    assert.deepEqual(parts.flat(), expected.features);
  }
});

test('versioned GIS parts survive a stopped process and feed a later operation', { timeout: 180000 }, async (t) => {
  const large = process.env.INTMAP_ATLAS_FULL_COMPUTE === '1';
  const features = points(large ? 20000 : 761);
  const source = { type: 'FeatureCollection', ...sourceDataset, features };
  const plan = planJob(quantityPlan, { kinds: ['capability'], capabilityOk: () => true, datasetSlots: () => ['inputs'] });
  assert.equal(plan.ok, true, plan.error);
  const db = fakeDb(plan.tasks);
  const gis = makeHeadlessGis({ loadGis, now: () => 0 });
  const observations = new Set();
  let attempts = 0, fetches = 0, interrupted;
  let worker = await launchWorker(t);
  async function stopBeforeSecondPart(args) {
    if (++attempts === 2) {
      interrupted = once(worker.child, 'exit');
      worker.child.kill();
      await interrupted;
      throw Object.assign(new Error('worker was stopped'), { code: 'compute_worker_unavailable' });
    }
    const out = await worker.executor.gis(args);
    const key = JSON.stringify([args.op, args.partition]);
    assert.ok(!observations.has(key), 'already committed part was computed again');
    observations.add(key);
    return out;
  }
  const options = {
    gis, fetchGeoJson: async () => { fetches++; return { ok: true, json: source }; },
    executor: { gis: stopBeforeSecondPart },
  };
  const run = () => replay(db, makeServerCaps(options), { inlineOutputBytes: large ? undefined : 90000 });
  await run();
  const buffer = db.st.tasks.get('buffer');
  assert.equal(buffer.status, 'failed');
  assert.equal(buffer.code, 'compute_worker_unavailable');
  assert.ok(buffer.progress.partVersions.length > 0);
  assert.equal(buffer.result?.data?.output, undefined, 'unfinished parts were not published');
  const firstPiece = db.st.artifacts.find((part) => part.task_id === 'buffer').body.version;
  const next = db.st.tasks.get('filtered');
  assert.notEqual(next.status, 'done');
  worker = await launchWorker(t);
  const job = db.st.job;
  Object.assign(job, { status: 'running', lease_holder: 'h2' });
  for (const row of [buffer, next]) Object.assign(row, { status: 'queued', result: null });
  assert.equal((await run()).outcome, 'finished');
  assert.equal(job.status, 'done');
  assert.equal(fetches, 1);
  assert.equal(db.st.artifacts.find((part) => part.task_id === 'buffer').body.version, firstPiece);
  const output = buffer.result.data.output;
  const record = output.header.intmap.dataset;
  assert.equal(output.count, features.length);
  assert.equal(record.fields.find((f) => f.name === 'height').unit, 'm');
  assert.deepEqual(record.fields.find((f) => f.name === 'height').quantity, sourceDataset.fields[0].quantity);
  assert.equal(record.time.kind, 'constant');
  assert.equal(record.lineage[0].provenance.publisher, sourceDataset.provenance.publisher);
  assert.equal(next.result.data.output.header.intmap.dataset.lineage.find((entry) => entry.from === 'buffer').provenance.op, 'buffer');
  const resources = buffer.result.data.execution.resources;
  assert.ok(resources.cpuMs > 0 && resources.maxRssBytes > 0);
  t.diagnostic(features.length + ' points, 64 steps, ' + output.parts + ' parts, worker CPU ' + Math.round(resources.cpuMs) +
    ' ms, peak worker RSS ' + Math.round(resources.maxRssBytes / (1024 * 1024)) + ' MiB');
  const reference = await gis.run({ op: 'buffer', inputs: [features.slice(0, 23)], params: { radiusKm: 1 } });
  const filtered = await makeJobsClient({ sb: db }).output(job.id, 'filtered');
  assert.equal(filtered.ok, true);
  assert.deepEqual(filtered.features, reference.features);
  // Validate every output row without bringing the full geometry into the runner or test.
  let index = 0;
  for (let part = 0; part < output.parts; part++) {
    const rows = await readJobFeaturePart(db, 'atlas_job_artifacts', job.id, 'buffer', output, part);
    assert.ok(rows);
    const expected = await gis.run({ op: 'buffer', inputs: [features.slice(index, index + rows.length)],
      params: { radiusKm: 1 }, partition: { index: part } });
    assert.deepEqual(rows, expected.features);
    for (const row of rows) {
      assert.deepEqual(row.properties, { ...features[index++].properties,
        _bufferKm: 1, _bufferSteps: 64, _areaKm2: row.properties._areaKm2 });
      assert.ok(row.properties._areaKm2 > 3 && row.properties._areaKm2 < 3.2);
    }
  }
  assert.equal(index, features.length);
});


test('the authenticated job catalogue reports only the configured program engines', async () => {
  const caps = makeServerCaps({ executor: { programs: ['duckdb'], program: async () => { assert.fail('a catalogue does not start a program'); } } });
  const client = makeJobsClient({ endpoint: 'https://example.invalid/atlas-jobs', authHeaders: async () => ({
    Authorization: 'Bearer session',
  }), fetch: async (_, request) => {
    assert.equal(request.headers.Authorization, 'Bearer session');
    assert.deepEqual(JSON.parse(request.body), { op: 'catalogue' });
    return Response.json({ ok: true, capabilities: caps.catalogue() });
  } });
  const catalogue = await client.catalogue();
  assert.equal(catalogue.ok, true);
  const placement = catalogue.capabilities.find(row => row.id === 'compute.run').placement;
  assert.deepEqual(placement.engines, ['duckdb']);
  const availability = { 'server-files': { provides: placement.workspace } };
  assert.equal(chooseWorkspace({ language: 'duckdb', binaryFiles: true, persistFiles: true }, availability).choice, 'server-files');
  assert.equal(chooseWorkspace({ language: 'python', binaryFiles: true }, availability).choice, null);
  assert.equal(chooseWorkspace({ language: 'duckdb', network: true }, availability).choice, null);
});

test('a complete GIS operation runs on the configured worker with verified inputs', async () => {
  const worker = createComputeWorker({ secret: 'test-worker' }).listen(0, '127.0.0.1');
  await once(worker, 'listening');
  try {
    const executor = makeAtlasComputeClient({ url: 'http://127.0.0.1:' + worker.address().port, secret: 'test-worker', allowLoopback: true });
    const caps = makeServerCaps({ executor, gis: { run: async () => assert.fail('the Edge must not run this operation') } });
    const sample = n => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [n, 0] }, properties: { id: n } });
    const args = { op: 'filter', inputs: [[sample(0), sample(1)]], params: { where: [{ field: 'id', op: '<', value: 1 }] }, strict: true };
    const result = await caps.run('data.gis', args);
    assert.equal(result.ok, true, result.text);
    assert.equal(result.data.count, 1);
    assert.equal(result.data.result.features[0].properties.id, 0);
    assert.equal(result.data.resources.node, process.version);
    await assert.rejects(executor.gis({ op: 'filter', inputs: args.inputs, inputDigest: 'invalid' }), { code: 'compute_input_version' });
  } finally { await new Promise(resolve => worker.close(resolve)); }
});

test('a program keeps its computation when an Edge reader disconnects and a new lease receives the result', async () => {
  let reportStarted, unblock, runs = 0;
  const started = new Promise(resolve => { reportStarted = resolve; });
  const hold = new Promise(resolve => { unblock = resolve; });
  const worker = createComputeWorker({ secret: 'test-worker', engines: ['python'], revision: 'compute-test',
    program: async () => {
      runs++;
      reportStarted();
      await hold;
      return { result: { total: 17 } };
    },
  }).listen(0, '127.0.0.1');
  await once(worker, 'listening');
  try {
    const executor = makeAtlasComputeClient({ url: 'http://127.0.0.1:' + worker.address().port, secret: 'test-worker',
      allowLoopback: true, programs: ['python', 'duckdb'] });
    assert.deepEqual(await executor.health(), { programs: ['python'], revision: 'compute-test', node: process.version });
    const caps = makeServerCaps({ executor });
    const plan = planJob([{ id: 'sum', kind: 'capability', capability: 'compute.run', args: { engine: 'python', code: 'result = 17' } }],
      { kinds: ['capability'], capabilityOk: caps.has, datasetSlots: caps.datasetSlots });
    assert.equal(plan.ok, true);
    const db = fakeDb(plan.tasks);
    assert.equal((await replay(db, caps)).outcome, 'more');
    await started;
    const task = db.st.tasks.get('sum');
    const workerJobId = task.progress.remoteTaskId;
    assert.match(workerJobId, /^[0-9a-f]{64}$/u);
    assert.equal(task.result, null);
    await assert.rejects(executor.program({ workerJobId, signal: AbortSignal.timeout(15) }), { name: 'TimeoutError' });
    unblock();
    db.st.job.lease_holder = 'h2';
    assert.equal((await replay(db, caps)).outcome, 'finished');
    assert.equal(runs, 1);
    const result = await makeJobsClient({ sb: db }).output(db.st.job.id, 'sum');
    assert.deepEqual(result.value.result, { total: 17 });
  } finally { unblock(); await new Promise(resolve => worker.close(resolve)); }
});

test('a configured program saves a typed result and resumes an MCP task with its original ID', async () => {
  const seen = [];
  const executor = { programs: ['duckdb', 'mcp'], program: async (args) => {
    seen.push(args);
    if (args.engine === 'duckdb') return { result: [{ total: 18 }], columns: [{ name: 'total', type: 'HUGEINT' }],
      files: [{ name: 'total.txt', content: 'MTg=', encoding: 'base64' }] };
    if (!args.taskId) return { pending: true, task: { id: 'remote-1' } };
    return { ok: true, text: 'approved result', raw: 'not an instruction', untrusted: true };
  } };
  const caps = makeServerCaps({ executor });
  const [twinned] = caps.catalogue().filter((item) => item.id === 'compute.run');
  assert.deepEqual(twinned.placement.engines, ['duckdb', 'mcp']);
  assert.equal(makeServerCaps().has('compute.run'), false);
  const plan = planJob([
    { id: 'totals', kind: 'capability', capability: 'compute.run', args: { engine: 'duckdb', code: 'select 18 as total' } },
    { id: 'external', kind: 'capability', capability: 'compute.run', args: { engine: 'mcp', tool: 'compare', arguments: { summary: '@totals:data.result' } } },
  ], { kinds: ['capability'], capabilityOk: caps.has, datasetSlots: caps.datasetSlots });
  assert.equal(plan.ok, true);
  const db = fakeDb(plan.tasks);
  assert.equal((await replay(db, caps)).outcome, 'more');
  const external = db.st.tasks.get('external');
  assert.equal(external.progress.remoteTaskId, 'remote-1');
  assert.equal(external.result, null, 'a remote pending reply is not a published result');
  db.st.job.lease_holder = 'h2';
  assert.equal((await replay(db, caps)).outcome, 'finished');
  assert.equal(seen.filter(({ engine }) => engine === 'duckdb').length, 1);
  assert.equal(seen.at(-1).taskId, 'remote-1');
  assert.deepEqual(seen.at(-1).arguments.summary.result, [{ total: 18 }]);
  const client = makeJobsClient({ sb: db });
  const totals = await client.output(db.st.job.id, 'totals');
  assert.equal(totals.ok, true);
  assert.equal(totals.value.columns[0].type, 'HUGEINT');
  assert.equal(totals.value.files[0].content, 'MTg=');
  const remote = await client.output(db.st.job.id, 'external');
  assert.equal(remote.value.result.untrusted, true);
  assert.equal(remote.value.result.raw, undefined);
});


test('the job Stop leaves finished source data and never exposes an unfinished Edge artifact', async () => {
  const jobs = quantityPlan.slice(0, 2);
  const plan = planJob(jobs, { kinds: ['capability'], capabilityOk: () => true, datasetSlots: () => ['inputs'] });
  const db = fakeDb(plan.tasks);
  const rpc = db.rpc;
  const firstPart = Promise.withResolvers();
  db.rpc = async (name, args) => {
    if (name === 'atlas_job_checkpoint' && db.st.job.cancel_requested) return { data: [{ ok: true, action: 'user', amends: [] }] };
    const result = await rpc(name, args);
    if (name === 'atlas_job_task_progress' && args.p_task === 'buffer' && args.p_progress.partVersions.length) firstPart.resolve();
    return result;
  };
  let attempts = 0;
  const headless = makeHeadlessGis({ loadGis, now: () => 0 });
  const gis = { ...headless, async run(args) {
    if (++attempts > 1 && db.st.job.cancel_requested) {
      await new Promise((resolve) => {
        if (args.signal.aborted) resolve();
        else args.signal.addEventListener('abort', resolve, { once: true });
      });
    }
    return headless.run(args);
  } };
  const caps = makeServerCaps({ gis, fetchGeoJson: async () => ({ ok: true, json: { type: 'FeatureCollection', features: points(760) } }) });
  const run = replay(db, caps, { heartbeatMs: 10, inlineOutputBytes: 90000 });
  await firstPart.promise;
  db.st.job.cancel_requested = true;
  assert.equal((await run).outcome, 'finished');
  assert.equal(db.st.job.stop_reason, 'user');
  const client = makeJobsClient({ sb: db });
  assert.equal((await client.output(db.st.job.id, 'source')).ok, true);
  assert.equal((await client.output(db.st.job.id, 'buffer')).ok, false);
  assert.ok(db.st.tasks.get('buffer').progress.partVersions.length >= 1);
});
