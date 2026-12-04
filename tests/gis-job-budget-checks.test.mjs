import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeGisPipeline } from '../js/gis-analysis-pipeline.js';
import { makeGisWorker } from '../js/gis-worker.js';

test('independent jobs share every memory charge and a queued abort releases its turn immediately', async () => {
  const worker = makeGisWorker({ jobBudgetBytes: 100 });
  const first = await worker.reserveJob({ attributes: 12, coordinates: 24, index: 16, candidates: 8, output: 24, transfer: 8 });
  assert.equal(first.bytes, 92);
  const second = await worker.reserveJob({ output: 8 });
  assert.equal(worker.status().jobMemory.live, 100);

  const controller = new AbortController();
  const cancelled = worker.reserveJob({ coordinates: 16 }, controller.signal);
  const following = worker.reserveJob({ transfer: 8 });
  assert.equal(worker.status().jobMemory.waiting, 2);
  controller.abort();
  assert.equal((await cancelled).why, 'cancelled');
  assert.equal(worker.status().jobMemory.waiting, 1);
  second.release();
  const lease = await following;
  assert.equal(lease.ok, true);
  assert.equal(worker.status().jobMemory.live, 100);
  first.release(); first.release(); lease.release();
  assert.deepEqual(worker.status().jobMemory, { live: 0, peak: 100, waiting: 0, budgetBytes: 100 });

  const oversized = await worker.reserveJob({ attributes: 30, coordinates: 40, output: 40 });
  assert.equal(oversized.why, 'job-memory-budget');
  assert.equal(oversized.detail.estimatedBytes, 110);
});

test('independent block runners wait before constructing payloads and abandon queued work on abort', async () => {
  const worker = makeGisWorker();
  const budgetBytes = worker.status().transitMemory.budgetBytes;
  const plan = worker.planBlocks({ units: 1, bytesPerUnit: budgetBytes, budgetBytes });
  const running = Promise.withResolvers(), release = Promise.withResolvers();
  const started = worker.runBlocks('measure', plan, {
    make: () => ({ bytesRepresented: budgetBytes }),
    async run() { running.resolve(); await release.promise; return { ok: true }; },
  });
  await running.promise;

  const controller = new AbortController();
  let built = 0;
  const queued = worker.runBlocks('measure', plan, {
    signal: controller.signal, make() { built++; return {}; }, run: () => ({ ok: true }),
  });
  assert.equal(worker.status().transitMemory.waiting, 1);
  controller.abort();
  assert.equal((await queued).why, 'aborted');
  assert.equal(built, 0);
  assert.equal(worker.status().transitMemory.live, budgetBytes);
  release.resolve();
  assert.equal((await started).ok, true);
  assert.equal(worker.status().transitMemory.live, 0);
});

test('a completed acquisition unblocks its dependent while an unrelated acquisition is still running', async () => {
  const slow = Promise.withResolvers();
  const inFlight = new Set();
  const steps = [];
  const pipeline = makeGisPipeline({ concurrency: 2, data: { has: () => true }, async exec(action) {
    const { title } = action;
    inFlight.add(title);
    steps.push(title);
    try {
      if (title === 'B') await slow.promise;
      if (title === 'C') assert.equal(inFlight.has('B'), true);
      return { ok: true, dataset: { id: title } };
    } finally { inFlight.delete(title); }
  } });
  const definition = pipeline.define({ steps: [
    { id: 'a', action: { title: 'A', action: 'acquire' } },
    { id: 'b', action: { title: 'B', action: 'acquire' } },
    { id: 'c', action: { title: 'C', action: 'acquire', inputs: ['$step:a'] } },
  ] });
  const run = pipeline.run(definition.id);
  await new Promise(resolve => setImmediate(resolve));
  slow.resolve();
  assert.deepEqual(steps, ['A', 'B', 'C']);
  assert.deepEqual((await run).ran, ['a', 'b', 'c']);
});


test('a budgeted computation starts while an independent supplier is pending', async () => {
  const worker = makeGisWorker({ jobBudgetBytes: 100 });
  const original = globalThis.window;
  const slow = Promise.withResolvers(), started = Promise.withResolvers();
  const data = new Set(['input']);
  const registry = { has: id => data.has(id), get: id => data.has(id) ? { id } : null };
  globalThis.window = { IntMapData: registry, IntMapGisWorker: worker, IntMapGis: { atlas: {
    async run(action) {
      if (!action.op) { await slow.promise; data.add('acquired'); return { ok: true, dataset: { id: 'acquired' } }; }
      const lease = await worker.reserveJob({ attributes: 20, output: 20 }, action.signal);
      assert.equal(lease.ok, true);
      started.resolve(action.inputs);
      lease.release();
      data.add('computed');
      return { ok: true, dataset: { id: 'computed' } };
    },
  } } };
  const pipeline = makeGisPipeline({ concurrency: 2 });
  const { id } = pipeline.define({ steps: [
    { id: 'supplier', action: { action: 'acquire' } },
    { id: 'compute', action: { op: 'compute', inputs: ['input'] } },
  ] });
  const run = pipeline.run(id);
  try {
    const turn = await Promise.race([started.promise, new Promise(resolve => setImmediate(() => resolve(null)))]);
    assert.deepEqual(turn, ['input']);
    assert.equal(data.has('acquired'), false);
  } finally {
    slow.resolve();
    await run;
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  }
  assert.deepEqual((await run).ran, ['supplier', 'compute']);
});
