import assert from 'node:assert/strict';
import test from 'node:test';
import dataEntries from '../js/atlas-cap-data.js';
import { makeAtlasCapabilities } from '../js/atlas-capabilities.js';
import { installAtlasKernel } from '../js/atlas-executor.js';
import { makeAtlasSchemas } from '../js/atlas-schemas.js';
import { makeAtlasToolSurface } from '../js/atlas-toolsurface.js';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { classifyDataset } from '../js/atlas-data-classify.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeCapabilityBridge } from '../js/cap-bridge.js';

const decision = { status: 'classified', label: 'open', probability: 0.94 };
const reply = rows => ({ data: { rows }, meta: { modelServed: 'd1.3-ultra' } });
const row = (body, i) => ({ type: 'Feature', id: i, geometry: { type: 'Point', coordinates: [139, 35] }, properties: { body } });
const argsFor = dataset => ({ dataset, fields: ['body'], labels: ['open', 'closed'], question: 'Which status?', outputColumn: 'state' });

function classificationTool(t, registry, ask, runProgram) {
  const windowBefore = globalThis.window;
  globalThis.window = { IntMapData: registry, IntMapLazy: { need: async () => true } };
  t.after(() => { globalThis.window = windowBefore; });
  const capabilities = makeAtlasCapabilities({});
  const schemas = makeAtlasSchemas();
  const entry = dataEntries.find(item => item.row[0] === 'data.classify');
  const K = { L: en => en, esc: String, askAIJSONEnvelope: ask };
  capabilities.bindRuntime({ dispatch: (a, ctx) => a.type === 'python' ? runProgram(ctx) : entry.run(a, ctx, K), schemas });
  const kernel = installAtlasKernel({}, {}, { capabilities });
  const surface = makeAtlasToolSurface({ capabilities, schemas, runAction: async (action, turn) => {
    const { type, ...args } = action;
    return kernel.results.toLegacy(await kernel.exec.execute(type, args, { source: 'atlas', ...turn }));
  } });
  return { execute: surface.makeExecute(surface.baseTools(), makeAtlasAgent()), capabilities, kernel };
}

test('the executor and tool surface deliver the completion status and progress', async t => {
  const registry = makeGisDatasets();
  const input = registry.add({ features: Array.from({ length: 13 }, (_, i) => row('notice ' + i, i)) });
  let requests = 0;
  let blocked = true;
  const { execute } = classificationTool(t, registry, async payload => {
    const items = JSON.parse(payload).rows;
    if (blocked && requests++ > 0) return reply(items.map(() => ({ status: 'pending' })));
    return reply(items.map(() => decision));
  });
  const call = { name: 'run_capability', arguments: { id: 'data.classify', args: argsFor(input.id) } };
  const first = await execute(call);
  assert.equal(first.status, 'partial');
  assert.equal(first.details.classification.counts.classified, 6);
  assert.ok(first.progressKey);
  blocked = false;
  const next = await execute(call);
  assert.equal(next.status, 'completed');
  assert.equal(next.details.classification.counts.classified, 13);
  assert.notEqual(next.progressKey, first.progressKey);
});


test('100 rows use one operation, 17 proxy batches, two attribute windows and one registration', async t => {
  const registry = makeGisDatasets();
  const features = Array.from({ length: 100 }, (_, i) => row('notice ' + i, i));
  const input = registry.add({ features });
  const attributeReads = t.mock.method(input, 'attributeRows');
  const geometryReads = t.mock.method(input, 'features');
  const registrations = t.mock.method(registry, 'add');
  const requests = [];
  const { execute } = classificationTool(t, registry, async payload => {
    const batch = JSON.parse(payload).rows;
    requests.push(batch);
    assert.equal(geometryReads.mock.callCount(), 0);
    assert.equal(registrations.mock.callCount(), 0);
    return reply(batch.map(() => decision));
  });
  const call = { name: 'run_capability', arguments: { id: 'data.classify', args: argsFor(input.id) } };
  const result = await execute(call);
  assert.equal(result.status, 'completed');
  assert.equal(result.details.classification.counts.classified, 100);
  assert.equal(requests.length, 17);
  assert.equal(requests.flat().length, 100);
  assert.deepEqual(attributeReads.mock.calls.map(c => c.arguments), [[0, 96], [96, 4]]);
  assert.equal(geometryReads.mock.callCount(), 1);
  assert.equal(registrations.mock.callCount(), 1);
  const output = registry.get(result.details.classification.dataset);
  assert.equal(output.count, 100);
  assert.equal(output.features()[99].id, 99);
  assert.deepEqual(output.features()[99].geometry, features[99].geometry);
  const again = await execute(call);
  assert.equal(again.details.classification.dataset, output.id);
  assert.equal(attributeReads.mock.callCount(), 2);
  assert.equal(registrations.mock.callCount(), 1);
});

test('a deadline or cancellation resumes without retransmitting already classified input', async () => {
  const registry = makeGisDatasets();
  const input = registry.add({ features: Array.from({ length: 15 }, (_, i) => row('notice ' + i, i)) });
  const requests = [];
  const signal = new AbortController();
  let stopped = true;
  const opts = { ...argsFor(input.id), registry, ask: async (payload, request) => {
    const items = JSON.parse(payload).rows;
    requests.push(items);
    if (stopped && requests.length === 2) {
      signal.abort();
      request.signal.throwIfAborted();
    }
    return reply(items.map(() => decision));
  } };
  await assert.rejects(classifyDataset({ ...opts, signal: signal.signal }), { name: 'AbortError' });
  const checkpoint = await classifyDataset({ ...opts, deadlineAt: Date.now() });
  assert.equal(checkpoint.complete, false);
  assert.equal(checkpoint.counts.classified, 6);
  assert.equal(checkpoint.halt, 'deadline');
  const unchanged = await classifyDataset({ ...opts, resume: checkpoint.continuation, deadlineAt: Date.now() });
  assert.equal(unchanged.record, checkpoint.record);
  assert.equal(unchanged.progressKey, checkpoint.progressKey);
  stopped = false;
  const resumed = await classifyDataset({ ...opts, resume: checkpoint.continuation });
  assert.equal(resumed.counts.classified, 15);
  assert.equal(resumed.complete, true);
  assert.notEqual(resumed.progressKey, unchanged.progressKey);
  assert.equal(requests.slice(2).flat().some(item => requests[0].includes(item)), false);
  assert.notEqual(resumed.record.id, checkpoint.record.id);
});

test('duplicate, edited and geometrically changed rows reuse semantic input only in the same conditions', async () => {
  const registry = makeGisDatasets();
  const first = registry.add({ features: [row('same notice', 1), row('same notice', 2), row('third', 3)] });
  const requests = [];
  const ask = async payload => {
    const request = JSON.parse(payload);
    requests.push(...request.rows);
    return reply(request.rows.map(() => decision));
  };
  const args = { ...argsFor(first.id), registry, ask, asOf: '2026-12-05' };
  const result = await classifyDataset(args);
  assert.equal(result.counts.classified, 3);
  assert.deepEqual(requests.splice(0), ['{"body":"same notice"}', '{"body":"third"}']);

  const changed = registry.add({ features: [row('same notice', 'new-id'), row('edited', 3)] });
  const newArgs = { ...args, dataset: changed.id, outputColumn: 'different_name' };
  const revised = await classifyDataset(newArgs);
  assert.equal(revised.record.features()[0].id, 'new-id');
  assert.equal(revised.record.features()[0].properties.different_name, 'open');
  assert.equal(revised.record.provenance.inputVersions[0].id, changed.id);
  assert.deepEqual(requests.splice(0), ['{"body":"edited"}']);
  await classifyDataset({ ...newArgs, asOf: '2026-12-06' });
  assert.deepEqual(requests, ['{"body":"same notice"}', '{"body":"edited"}']);
});

test('concurrent classifications share pending judgments and retain both output identities', async () => {
  const registry = makeGisDatasets();
  const first = registry.add({ features: [row('shared', 1), row('also shared', 2)] });
  const second = registry.add({ features: [row('shared', 'other')] });
  let release;
  let started;
  const began = new Promise(resolve => { started = resolve; });
  const hold = new Promise(resolve => { release = resolve; });
  const requests = [];
  const ask = async payload => {
    const batch = JSON.parse(payload).rows;
    requests.push(...batch);
    started();
    await hold;
    return reply(batch.map(() => decision));
  };
  const one = classifyDataset({ ...argsFor(first.id), registry, ask });
  await began;
  const two = classifyDataset({ ...argsFor(second.id), registry, ask });
  await new Promise(resolve => setTimeout(resolve, 0));
  release();
  const [a, b] = await Promise.all([one, two]);
  assert.deepEqual(requests, ['{"body":"shared"}', '{"body":"also shared"}']);
  assert.equal(a.counts.classified, 2);
  assert.equal(b.counts.classified, 1);
  assert.equal(b.record.features()[0].id, 'other');
  assert.notEqual(a.record.id, b.record.id);
});

test('retains source version and distinguishes long and insufficient rows from a stalled provider', async t => {
  const registry = makeGisDatasets();
  const input = registry.add({ features: [row('open', 1), row('  ', 2), row('長'.repeat(6100), 3)] });
  const args = { ...argsFor(input.id), registry };
  const result = await classifyDataset({ ...args, ask: async () => reply([decision]) });
  assert.equal(result.complete, true);
  assert.deepEqual(result.counts, { classified: 1, insufficient: 1, failed: 0, too_large: 1, pending: 0 });
  assert.equal(result.record.features()[2].properties.state_status, 'too_large');

  const changed = registry.add({ features: [row('changed', 'new')] });
  const version = registry.versionOf(changed.id);
  const versionOf = registry.versionOf;
  const register = t.mock.method(registry, 'add');
  const invalidated = await classifyDataset({ ...args, dataset: changed.id, ask: async () => {
    t.mock.method(registry, 'versionOf', id => id === changed.id ? version + '+new' : versionOf(id));
    return reply([decision]);
  } });
  assert.equal(invalidated.code, 'CLASSIFY_SOURCE_CHANGED');
  assert.equal(register.mock.callCount(), 0);
});

test('a provider wait leaves successful decisions held and a repeated call does not bypass it', async () => {
  const registry = makeGisDatasets();
  const input = registry.add({ features: [row('open', 1), row('closed', 2)] });
  let posts = 0;
  const args = { ...argsFor(input.id), registry, deadlineAt: Date.now() + 10000, ask: async () => {
    posts++;
    return reply([decision, { status: 'failed', code: 'provider_rate_limit', retryable: true, retryAfterMs: 20000 }]);
  } };
  const partial = await classifyDataset(args);
  assert.equal(partial.complete, false);
  assert.equal(partial.halt, 'provider_rate_limit');
  assert.ok(partial.issues[0].retryAfterMs > 0);
  const early = await classifyDataset({ ...args, resume: partial.continuation });
  assert.equal(early.halt, 'retry_after');
  assert.equal(early.progressKey, partial.progressKey);
  assert.equal(posts, 1);
});

test('a provider retry still sends only unresolved rows when the wait elapsed before the scan could resume', async t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now });
  const registry = makeGisDatasets();
  const input = registry.add({ features: [row('open', 1), row('closed', 2)] });
  const requests = [];
  const answer = await classifyDataset({ ...argsFor(input.id), registry, onProgress: ({ done }) => {
    if (done === 1) queueMicrotask(() => t.mock.timers.setTime(now + 20));
  }, ask: async payload => {
    requests.push(JSON.parse(payload).rows);
    if (requests.length === 1) {
      return reply([decision, { status: 'failed', reason: 'provider_rate_limit', retryable: true, retryAfterMs: 10 }]);
    }
    return reply([{ status: 'classified', label: 'closed', probability: 0.85 }]);
  } });
  assert.deepEqual(requests, [['{"body":"open"}', '{"body":"closed"}'], ['{"body":"closed"}']]);
  assert.equal(answer.complete, true);
  assert.deepEqual(answer.labels, { open: 1, closed: 1 });
});

test('a retry wake-up before the provider time leaves the request waiting', async t => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now });
  let timerScheduled;
  let scheduled = new Promise(resolve => { timerScheduled = resolve; });
  t.mock.method(globalThis, 'setTimeout', (wake, delay) => { timerScheduled({ wake, delay }); return 1; });
  const registry = makeGisDatasets();
  const input = registry.add({ features: [row('closed', 1)] });
  let posts = 0;
  const result = classifyDataset({ ...argsFor(input.id), registry, ask: async () => {
    if (++posts === 1) return reply([{ status: 'pending', reason: 'provider_rate_limit', retryAfterMs: 10 }]);
    return reply([{ status: 'classified', label: 'closed', probability: 0.85 }]);
  } });
  const first = await Promise.race([scheduled, result]);
  assert.equal(first.delay, 10);
  scheduled = new Promise(resolve => { timerScheduled = resolve; });
  first.wake();
  const second = await Promise.race([scheduled, result]);
  assert.equal(second.delay, 10);
  assert.equal(posts, 1);
  t.mock.timers.setTime(now + 10);
  second.wake();
  assert.equal((await result).complete, true);
  assert.equal(posts, 2);
});

test('a state-granted program releases its GIS write lock while awaiting classification', async t => {
  const registry = makeGisDatasets();
  const input = registry.add({ features: [row('open', 1)] });
  const ask = async () => reply([decision]);
  const { execute, capabilities, kernel } = classificationTool(t, registry, ask, async ctx => {
    const key = 'gis.dataset';
    assert.equal(kernel.exec.holderOf(key), ctx.operationId);
    const call = { v: 1, kind: 'call', capability: 'data.classify', args: argsFor(input.id) };
    const readBridge = makeCapabilityBridge({ registry: capabilities, execute, grants: ['read'], turn: ctx });
    assert.equal((await readBridge.handle(call)).refused, 'not-granted');
    const stateBridge = makeCapabilityBridge({ registry: capabilities, execute, grants: ['read', 'state'], turn: ctx });
    const classified = await ctx.runWithoutWriteLock(() => stateBridge.handle(call));
    assert.equal(kernel.exec.holderOf(key), ctx.operationId);
    assert.equal(classified.result.details.classification.counts.classified, 1);
    return { ok: true, meta: { classified: classified.result.details.classification } };
  });
  const call = { name: 'run_capability', arguments: { id: 'compute.run', args: { code: 'result = 1', grants: ['read', 'state'] } } };
  const result = await execute(call);
  assert.equal(result.status, 'completed');
  assert.equal(result.details.classified.counts.classified, 1);
  assert.equal(kernel.exec.holderOf('gis.dataset'), null);
});
