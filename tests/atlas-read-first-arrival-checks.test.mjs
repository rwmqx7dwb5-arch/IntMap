import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { makeAtlasToolSurface } from '../js/atlas-toolsurface.js';
import { makeAtlasCapabilities } from '../js/atlas-capabilities.js';
import { CAPABILITY_MODULES } from '../js/atlas-caps-modules.js';
import { capabilityEntries } from '../js/atlas-caps.js';
import { makeAtlasVerify } from '../js/atlas-verify.js';
import { makeAtlasGeoObject } from '../js/atlas-geo-object.js';

const gate = () => Promise.withResolvers();
const tick = () => new Promise((resolve) => setImmediate(resolve));
const call = (id, name = id, args = {}) => ({ id, name, arguments: args });
const reply = (...calls) => ({
  toolCalls: calls,
  items: calls.map((c) => ({ type: 'function_call', call_id: c.id, name: c.name, arguments: JSON.stringify(c.arguments) })),
});
const tools = Object.fromEntries(['fast', 'slow', 'dependent', 'paint'].map((name) => [name, {
  name, parameters: { type: 'object', properties: { value: { type: 'number' } } },
}]));
const messages = [{ role: 'user', content: 'q' }];
const footprint = (c) => c.name === 'paint' ? { writes: ['map.object'] } : { reads: ['dataset'], writes: [], readOnly: true };

test('independent reads deliver the first result and start a dependent read before the slow sibling settles', async () => {
  const agent = makeAtlasAgent(), slow = gate(), started = [];
  const requests = [];
  const run = agent.runTurn({
    tools, footprint, messages, memoryTurn: 19,
    model: async (req) => {
      requests.push(req);
      if (req.step === 0) return reply(call('fast'), call('slow'));
      if (req.step === 1) return reply(call('dependent', 'dependent', { value: 7 }));
      if (req.step === 2) return { text: 'Tentative', toolCalls: [] };
      return { text: 'Complete', toolCalls: [] };
    },
    execute: async (c) => {
      started.push(c.name);
      if (c.name === 'slow') return slow.promise;
      return { ok: true, value: c.arguments.value ?? 7 };
    },
  });
  try {
    await tick();
    assert.deepEqual(started, ['fast', 'slow', 'dependent']);
    assert.equal(requests.length, 3);
    const built = agent.composeInput({ transcript: requests[1].messages, request: 'q' });
    assert.deepEqual(built.input.filter((it) => it.type === 'function_call').map((it) => it.call_id), ['fast']);
    assert.deepEqual(built.input.filter((it) => it.type === 'function_call_output').map((it) => it.call_id), ['fast']);
    assert.ok(built.input.some((it) => it.type === 'message' && String(it.content).includes('slow')));
  } finally { slow.resolve({ ok: true, value: 11, delegatedCostUsd: 0.01, delegated: [{ id: 'child' }] }); await run; }
  const out = await run;
  assert.equal(out.text, 'Complete');
  assert.deepEqual(out.results.map((r) => r.id), ['fast', 'slow', 'dependent']);
  const finalInput = agent.composeInput({ transcript: requests[3].messages, request: 'q' });
  assert.deepEqual(finalInput.input.filter((it) => it.type === 'function_call_output').map((it) => it.call_id), ['fast', 'slow', 'dependent']);
  assert.deepEqual(finalInput.input.filter((it) => it.type === 'function_call').map((it) => it.call_id), ['fast', 'slow', 'dependent']);
  assert.deepEqual(out.results.map((r) => r.requestVersion), [19, 19, 19]);
  assert.equal(out.run.delegatedCostUsd, 0.01);
  assert.equal(out.run.delegatedTasks, 1);
  assert.equal(out.run.modelCalls, 4);
  assert.equal(out.trace.stepTiming[0].pendingAtUse, 1);
  assert.equal(out.trace.stepTiming[0].ran, 2);
});

test('shipped capability declarations admit isolated readers and keep portal state and map writers out', () => {
  const surface = makeAtlasToolSurface({
    capabilities: makeAtlasCapabilities(), independentReads: new Set(capabilityEntries(CAPABILITY_MODULES).filter((e) => e.independentRead).map((e) => e.id)),
  });
  const footprintOf = (id) => surface.footprintOf(call(id, 'run_capability', { id }));
  assert.equal(footprintOf('web.render').readOnly, false);
  assert.equal(footprintOf('web.search').readOnly, true);
  assert.equal(footprintOf('web.browse').readOnly, false);
  assert.notEqual(footprintOf('map.drawDataset').readOnly, true);
  assert.notEqual(footprintOf('data.gis').readOnly, true);
});

test('a model can await both documents before comparing and incurs two model calls', async () => {
  const agent = makeAtlasAgent(), slow = gate(), asks = [];
  const run = agent.runTurn({
    tools, footprint, messages,
    model: async (req) => {
      asks.push(req);
      if (req.step > 0) return { text: 'Compared.' };
      const r = reply(call('table-2021', 'fast'), call('table-2026', 'slow'));
      return agent.readReply({ turn: 'continuing', final_text: '', wait_for_calls: [1, 2] }, '', JSON.parse, {}, r.items);
    },
    execute: async (c) => c.name === 'slow' ? slow.promise : { ok: true, value: 21 },
  });
  try {
    await tick();
    assert.equal(asks.length, 1);
  } finally { slow.resolve({ ok: true, value: 26 }); await run; }
  const out = await run;
  assert.equal(out.text, 'Compared.');
  assert.equal(out.run.modelCalls, 2);
  assert.deepEqual(out.results.map((r) => r.id), ['table-2021', 'table-2026']);
  assert.deepEqual(asks[1].messages.find((m) => m.role === 'tool').content.map((r) => r.id), ['table-2021', 'table-2026']);
});

test('a specific read gate opens on its required failure without waiting for unrelated research', async () => {
  const agent = makeAtlasAgent(), other = gate(), required = gate(), asks = [];
  const run = agent.runTurn({
    tools, footprint, messages,
    model: async (req) => {
      asks.push(req);
      if (req.step === 0) return { ...reply(call('nearby', 'fast'), call('background', 'slow'), call('required', 'dependent')), waitForCalls: [1, 3] };
      if (req.step === 1) return { text: 'Preliminary.' };
      return { text: 'Done.' };
    },
    execute: async (c) => c.id === 'required' ? required.promise : c.id === 'background' ? other.promise : { ok: true, value: 11 },
  });
  try {
    await tick();
    assert.equal(asks.length, 1, 'the fast read does not open the gate alone');
    required.resolve({ ok: false, error: 'no_coverage' });
    await tick();
    assert.equal(asks.length, 2, 'the required failure is an outcome the model can act on');
    const seen = asks[1].messages.find((m) => m.role === 'tool').content;
    assert.deepEqual(seen.map((r) => r.id), ['nearby', 'required']);
  } finally {
    required.resolve({ ok: false });
    other.resolve({ ok: true, value: 32 });
    await run;
  }
  assert.deepEqual((await run).results.map((r) => r.id), ['nearby', 'background', 'required']);
});

test('a superseded turn cannot dispatch a planned map write when its slow reader finishes', async () => {
  const slow = gate(), ctrl = new AbortController(), started = [];
  const run = makeAtlasAgent().runTurn({
    tools, footprint, messages, memoryTurn: 26, requestVersion: 'submission-2', signal: ctrl.signal,
    model: async ({ step }) => step === 0 ? reply(call('first', 'fast'), call('second', 'slow')) : reply(call('paint')),
    execute: async (c, facts) => {
      assert.equal(facts.requestVersion, 'submission-2');
      started.push(c.name);
      if (c.name === 'slow') return slow.promise;
      return { ok: true, value: 12 };
    },
  });
  try {
    await tick();
    assert.deepEqual(started, ['fast', 'slow']);
    ctrl.abort();
    const out = await run;
    assert.equal(out.stopped, 'aborted');
    assert.deepEqual(out.results.map((r) => r.id), ['first']);
    slow.resolve({ id: 'overridden', ok: true, value: 24, delegatedCostUsd: 0.03 });
    await tick();
    assert.deepEqual(started, ['fast', 'slow']);
    assert.equal(out.run.delegatedCostUsd, 0.03);
  } finally { ctrl.abort(); slow.resolve({ ok: true }); await run; }
});

test('a place geocoded after a newer request arrives cannot replace its pins or move its camera', async () => {
  let current = true, places = [], moves = 0, writes = 0;
  const lookup = gate(), started = gate();
  const verify = makeAtlasVerify({}, { L: (en) => en, esc: String });
  const pin = verify.makePinReplyPlaces({
    GE: () => ({ camera: { flyTo: () => { moves++; }, fitBounds: () => { moves++; } } }),
    GEOBJ: makeAtlasGeoObject(), L: (en) => en,
    geocode: () => { started.resolve(); return lookup.promise; },
    paintPois: () => true, getPois: () => places,
    setPois: (value) => { writes++; places = value; },
  });
  const run = pin([{ name: 'Port Esperance', kind: 'port' }], { isCurrent: () => current, placesDeclared: true });
  await started.promise;
  current = false;
  places = [{ name: 'Newer map', lng: 10, lat: 20 }];
  lookup.resolve({ name: 'Port Esperance', lng: 145.3, lat: -43.2 });
  assert.equal(await run, '');
  assert.deepEqual(places.map(({ name }) => name), ['Newer map']);
  assert.deepEqual([writes, moves], [0, 0]);
});

test('the first usable alternative cancels the spare and ends without an extra model request', async () => {
  const agent = makeAtlasAgent(), spare = gate(), cancelled = gate(), asks = [];
  const out = await agent.runTurn({
    tools, footprint, messages,
    model: async (req) => {
      asks.push(req);
      if (req.step) return { text: 'Measured 42.' };
      const r = reply(call('empty', 'dependent'), call('live', 'fast'), call('spare', 'slow'));
      return agent.readReply({ turn: 'continuing', final_text: '', wait_for_any: [1, 2, 3] }, '', JSON.parse, {}, r.items);
    },
    execute: async (c, facts) => {
      if (c.id === 'empty') return { ok: true, rows: [] };
      if (c.id === 'live') return { ok: true, value: 42 };
      facts.callSignal.addEventListener('abort', () => { cancelled.resolve(); }, { once: true });
      return spare.promise;
    },
    limits: { toolTimeoutMs: 100 },
  });
  assert.equal(out.stopped, 'answered');
  assert.equal(asks.length, 2);
  assert.equal(out.text, 'Measured 42.');
  await cancelled.promise;
  assert.deepEqual(asks[1].messages.find((m) => m.role === 'tool').content.map((r) => [r.id, r.code]),
    [['empty', undefined], ['live', undefined], ['spare', 'alternate_satisfied']]);
  spare.resolve({ ok: false, delegatedCostUsd: 0.125 });
  await tick();
  assert.equal(out.run.delegatedCostUsd, 0.125);
});

test('all unavailable alternatives are delivered as distinct outcomes', async () => {
  const agent = makeAtlasAgent(), seen = [];
  const out = await agent.runTurn({
    tools, footprint, messages,
    model: async (req) => {
      if (req.step) {
        seen.push(...req.messages.find((m) => m.role === 'tool').content);
        return { text: 'No station observations.' };
      }
      return { ...reply(call('a', 'fast'), call('b', 'slow')), waitForAny: [1, 2] };
    },
    execute: async (c) => c.id === 'a' ? { ok: true, rows: [] } : { ok: false, code: 'unavailable' },
  });
  assert.equal(out.run.modelCalls, 2);
  assert.deepEqual(seen.map((r) => [r.id, r.code]), [['a', undefined], ['b', 'unavailable']]);
});

test('a partial result cannot cancel a complete alternative', async () => {
  const agent = makeAtlasAgent(), complete = gate(), started = gate(), snapshots = [];
  let cancelled = false;
  const out = agent.runTurn({
    tools, footprint, messages,
    model: async (req) => {
      snapshots.push(req);
      return req.step ? { text: 'The available observations.' }
        : { ...reply(call('first', 'fast'), call('verified', 'slow')), waitForAny: [1, 2] };
    },
    execute: async (c, facts) => {
      if (c.id === 'first') return { ok: true, status: 'partial', rows: [{ value: 10 }] };
      facts.callSignal.addEventListener('abort', () => { cancelled = true; }, { once: true });
      started.resolve();
      return complete.promise;
    },
  });
  await started.promise;
  await tick();
  assert.equal(cancelled, false);
  assert.equal(snapshots.length, 1);
  complete.resolve({ ok: true, rows: [{ value: 10 }, { value: 12 }] });
  const result = await out;
  assert.equal(result.stopped, 'answered');
  assert.equal(result.results.at(-1).id, 'verified');
  assert.equal(cancelled, false);
});
