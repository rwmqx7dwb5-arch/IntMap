import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeGisPipeline } from '../js/gis-analysis-pipeline.js';
import { makeGisWorker } from '../js/gis-worker.js';
import { makeGisRuntime } from '../js/gis-core.js';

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


test('the real sampler reserves memory for its selected band only', async () => {
  globalThis.IntMapGisScale = { jobBudgetBytes: 300000 };
  const runtime = makeGisRuntime({ scope: {} });
  assert.equal(runtime.ok, true);
  const { data, ops, worker } = runtime.gis;
  const loaded = [], bands = new Map();
  const shape = data.add({ features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [.5, .5] }, properties: {} },
  ] });
  const raster = data.add({ kind: 'raster', width: 128, height: 128,
    grid: { west: 0, north: 1, pixelLng: 1/128, pixelLat: 1/128 },
    bands: ['red', 'green', 'blue', 'nir'].map(name => ({ name })),
    read: i => bands.get(i) ?? null,
    async loadBand(i) { loaded.push(i); const values = new Float64Array(128 * 128).fill(42); bands.set(i, values); return values; },
  });
  try {
    const run = await ops.run({ op: 'sample', inputs: [shape.id, raster.id], params: { band: 'green' } });
    assert.equal(run.ok, true, JSON.stringify(run.detail));
    assert.equal(run.dataset.features()[0].properties.green, 42);
    assert.deepEqual(loaded, [1]);
    assert.equal(run.stats.jobMemory.parts.coordinates, 128 * 128 * 8 + 108);
    assert.equal(worker.status().jobMemory.live, 0);
  } finally {
    data.clear();
    makeGisRuntime.release(runtime.context.id);
    delete globalThis.IntMapGisScale;
  }
});

test('rasterize charges the accumulator and count grids before allocating them', async () => {
  const budgetBytes = 1024 * 1024;
  globalThis.IntMapGisScale = { jobBudgetBytes: budgetBytes };
  const runtime = makeGisRuntime({ scope: {} });
  assert.equal(runtime.ok, true);
  const { data, ops, worker } = runtime.gis;
  const input = data.add({ features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: {} },
  ] });
  try {
    const run = (width, height) => ops.run({
      op: 'rasterize', inputs: [input.id], params: { width, height, stat: 'count' },
    });
    const raster = await run(64, 64);
    assert.equal(raster.ok, true, JSON.stringify(raster.detail));
    assert.equal(raster.dataset.read(0).byteLength, 64 * 64 * 8);
    assert.ok(raster.stats.jobMemory.parts.output >= 64 * 64 * 16);
    const oversized = await run(1024, 1024);
    assert.equal(oversized.why, 'job-memory-budget');
    assert.ok(oversized.detail.parts.output >= 1024 * 1024 * 16);
    assert.equal(worker.status().jobMemory.live, 0);
  } finally {
    data.clear();
    makeGisRuntime.release(runtime.context.id);
    delete globalThis.IntMapGisScale;
  }
});

test('mosaic reserves its union grid without a transfer that the local kernel does not use', async () => {
  globalThis.IntMapGisScale = { jobBudgetBytes: 600000 };
  const runtime = makeGisRuntime({ scope: {} });
  assert.equal(runtime.ok, true);
  const { data, ops, worker } = runtime.gis;
  const width = 128, height = 128;
  const add = (west, value) => {
    const cells = new Float64Array(width * height).fill(value);
    return data.add({
      kind: 'raster', width, height, grid: { west, north: 1, pixelLng: 1 / width, pixelLat: 1 / height },
      bands: [{ name: 'height' }], read: i => i === 0 ? cells : null,
    });
  };
  const a = add(0, 1), b = add(1, 2);
  try {
    const mosaic = await ops.run({
      op: 'mosaic', inputs: [a.id, b.id], params: { overlap: 'first', method: 'nearest' },
    });
    assert.equal(mosaic.ok, true, JSON.stringify(mosaic.detail));
    const { parts, bytes } = mosaic.stats.jobMemory;
    assert.equal(parts.coordinates, 2 * 128 * 128 * 8);
    assert.equal(parts.output, 256 * 128 * 8);
    assert.equal(parts.transfer, 0);
    assert.equal(bytes, parts.coordinates + parts.output);
    assert.equal(mosaic.dataset.width, 256);
    assert.deepEqual([...mosaic.dataset.read(0).slice(127, 129)], [1, 2]);
    assert.equal(worker.status().jobMemory.live, 0);
  } finally {
    data.clear();
    makeGisRuntime.release(runtime.context.id);
    delete globalThis.IntMapGisScale;
  }
});

test('resample reserves its chosen common lattice rather than the entire reference grid', async () => {
  globalThis.IntMapGisScale = { jobBudgetBytes: 700000 };
  const runtime = makeGisRuntime({ scope: {} });
  assert.equal(runtime.ok, true);
  const { data, ops, worker } = runtime.gis;
  const add = (width, height, value) => {
    const cells = new Float64Array(width * height).fill(value);
    return data.add({
      kind: 'raster', width, height, grid: { west: 0, north: 1, pixelLng: 1 / 128, pixelLat: 1 / 128 },
      bands: [{ name: 'height' }], read: i => i === 0 ? cells : null,
    });
  };
  const input = add(128, 128, 3), reference = add(512, 512, 7);
  try {
    const run = await ops.run({
      op: 'resample', inputs: [input.id, reference.id], params: { rule: 'first', method: 'nearest' },
    });
    assert.equal(run.ok, true, JSON.stringify(run.detail));
    assert.deepEqual([run.dataset.width, run.dataset.height], [128, 128]);
    assert.equal(run.dataset.read(0)[128 * 128 - 1], 3);
    assert.equal(run.stats.jobMemory.parts.output, 128 * 128 * 8);
    assert.equal(worker.status().jobMemory.live, 0);
  } finally {
    data.clear();
    makeGisRuntime.release(runtime.context.id);
    delete globalThis.IntMapGisScale;
  }
});
