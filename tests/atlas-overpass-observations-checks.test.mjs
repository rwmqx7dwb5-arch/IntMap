import assert from 'node:assert/strict';
import test from 'node:test';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import dataEntries from '../js/atlas-cap-data.js';
import { makeAtlasCapabilities } from '../js/atlas-capabilities.js';
import { installAtlasKernel } from '../js/atlas-executor.js';
import { atlasQuery } from '../js/atlas-query.js';
import { bindAtlasResourceSignal, makeRunLedger, registerRunLedger } from '../js/atlas-run-ledger.js';
import { makeAtlasSchemas } from '../js/atlas-schemas.js';
import { makeAtlasSources } from '../js/atlas-sources.js';
import { makeAtlasToolSurface } from '../js/atlas-toolsurface.js';
import { overpassQuery } from '../js/overpass.js';

const mirrors = overpassQuery.mirrors;
const query = '[out:json][timeout:5];node(46198752);out;';
const turn = (t, key, resume, now) => {
  const ledger = makeRunLedger({ resume, now });
  t.after(registerRunLedger(key, ledger));
  return {
    ledger,
    signal() {
      const signal = new AbortController().signal;
      bindAtlasResourceSignal(key, signal);
      return signal;
    },
  };
};
const json = (data) => Response.json(data);
const host = (url) => new URL(url).hostname;

test('each Overpass mirror POST reaches its originating Atlas ledger and a different turn can observe recovery', async (t) => {
  let time = 0;
  const first = turn(t, 'first', null, () => time);
  const outgoing = [];
  const checkpoint = { requestKey: 'same-task' };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    outgoing.push({ url, method: init.method });
    return outgoing.length > mirrors.length ? json({ elements: [{ id: 46198752 }] }) : new Response('', { status: 503 });
  });
  let observed;
  await assert.rejects(overpassQuery(query, { signal: first.signal() }), (e) => {
    observed = e.observation;
    return e.name === 'OverpassUnavailable' && e.attempts.length === mirrors.length;
  });
  assert.deepEqual(observed.attempts, mirrors.map(url => ({ host: host(url), reason: 'http', status: 503 })));
  assert.equal(observed.allMirrorsFailed, true);
  assert.equal(observed.reused, false);
  assert.deepEqual(outgoing, mirrors.map(url => ({ url, method: 'POST' })));
  assert.equal(first.ledger.summary().observedFetches, mirrors.length);
  assert.equal(first.ledger.summary().repeatedFetches, 0);
  assert.equal(first.ledger.summary().refetchedResources, null);
  await assert.rejects(overpassQuery(query, { signal: first.signal() }), (e) => e.observation.reused === true);
  assert.equal(outgoing.length, mirrors.length, 'a new operation in this turn sees the previous failure without another POST');
  first.ledger.checkpointResources(checkpoint);
  const continuation = turn(t, 'continuation', checkpoint, () => time);
  await assert.rejects(overpassQuery(query, { signal: continuation.signal() }), e => e.observation.reused === true);
  assert.equal(outgoing.length, mirrors.length);
  time += 10001; // the declared five seconds and the five-second body allowance

  const result = await overpassQuery(query, { signal: continuation.signal() });
  assert.deepEqual(result.elements, [{ id: 46198752 }]);
  await overpassQuery(query, { signal: continuation.signal() });
  assert.equal(continuation.ledger.summary().refetchedResources, 1, 'the same earlier document is counted once, even across more attempts');
  assert.equal(continuation.ledger.summary().repeatedFetches, 2);
  assert.doesNotMatch(JSON.stringify(continuation.ledger.summary()), /overpass|46198752/);
  assert.deepEqual(checkpoint, { requestKey: 'same-task' });
  assert.equal(makeRunLedger({ resume: { ...checkpoint } }).summary().refetchedResources, null);
});

test('cancelled or deadline-limited reads leave recovery possible in the same turn', async (t) => {
  const { ledger, signal } = turn(t, 'recovering');
  const controller = new AbortController();
  bindAtlasResourceSignal('recovering', controller.signal);
  let pending;
  let mode = 'hang', posts = 0, cancelled = 0;
  const started = new Promise(resolve => { pending = resolve; });
  t.mock.method(globalThis, 'fetch', (_url, init) => {
    posts++;
    if (mode === 'ready') return Promise.resolve(json({ elements: [] }));
    const response = new Promise((resolve, reject) => init.signal.addEventListener('abort', () => {
      cancelled++;
      reject(new DOMException('aborted', 'AbortError'));
    }, { once: true }));
    if (posts === mirrors.length) pending();
    return response;
  });
  const cancelledRead = overpassQuery(query, { signal: controller.signal, race: true, budgetMs: 1000 });
  await started;
  controller.abort();
  await assert.rejects(cancelledRead, (e) => e.name === 'AbortError' && e.observation === undefined);
  assert.equal(cancelled, mirrors.length);
  await assert.rejects(overpassQuery(query, { signal: signal(), race: true, budgetMs: 40 }), (e) => {
    assert.equal(e.observation.allMirrorsFailed, false, 'exhausting a local clock does not prove every source failed');
    assert.equal(e.observation.reused, false);
    return e.name === 'OverpassUnavailable';
  });
  const beforeReady = posts;
  mode = 'ready';
  assert.deepEqual(await overpassQuery(query, { signal: signal(), race: true, budgetMs: 40 }), { elements: [] });
  assert.ok(posts > beforeReady);
  assert.equal(ledger.summary().observedFetches, posts);
  const alreadyStopped = posts;
  await assert.rejects(overpassQuery(query, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(posts, alreadyStopped);
});

test('the facility query door returns bounded observations to Atlas and still tries a different read', async (t) => {
  const oldWindow = globalThis.window;
  globalThis.window = { IntMapLazy: { need: async () => true } };
  t.after(() => { globalThis.window = oldWindow; });
  atlasQuery({ lang: 'en' });
  const base = turn(t, 'query-turn');
  const sources = makeAtlasSources({ lang: 'en' }, {});
  const calls = [];
  let response = () => new Response('', { status: 503 });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, query: new URLSearchParams(init.body).get('data') });
    return response();
  });
  const dataQuery = dataEntries.find(e => e.row[0] === 'data.query');
  const K = {
    R: (ok, html, extras) => ({ ok, html, ...extras }),
    L: (en) => en,
    warn: (text) => text,
    ensureData: async () => {},
    _mirrorLang: () => 'en',
    overpassPOIs: sources.overpassPOIs,
  };
  const capabilities = makeAtlasCapabilities({});
  const schemas = makeAtlasSchemas();
  capabilities.bindRuntime({ dispatch: (a, dctx) => dataQuery.run(a, dctx, K), schemas });
  const kernel = installAtlasKernel({}, {}, { capabilities });
  const toolSurface = makeAtlasToolSurface({ capabilities, schemas, runAction: async (action) => {
    const { type, ...args } = action;
    const result = await kernel.exec.execute(type, args, { source: 'atlas-worker', turnKey: 'child-call', resourceTurnKey: 'query-turn' });
    return kernel.results.toLegacy(result);
  } });
  const execute = toolSurface.makeExecute(toolSurface.baseTools(), makeAtlasAgent());
  const ask = (kind) => execute({ name: 'run_capability', arguments: { id: 'data.query', args: { from: 'facilities', kind } } });
  const invented = 'fictional bioluminescence archive';
  const first = await ask(invented);
  assert.equal(first.ok, false);
  assert.equal(calls.length, mirrors.length * 2, 'full and lite are two distinct reads');
  assert.equal(new Set(calls.map(x => x.query)).size, 2);
  assert.equal(first.details.upstreamReads.failures.length, 2);
  assert.ok(first.details.upstreamReads.failures.every(r => r.allMirrorsFailed && !r.reused));
  assert.doesNotMatch(JSON.stringify(first.details.upstreamReads), /fictional|\[out:json\]/);
  const second = await ask(invented);
  assert.equal(calls.length, mirrors.length * 2);
  assert.ok(second.details.upstreamReads.failures.every(r => r.allMirrorsFailed && r.reused));
  response = () => json({ elements: [{ id: 213, type: 'node', lat: -18, lon: 179, tags: { name: 'Pacific laboratory' } }] });
  const other = await ask('fictional neutron observatory');
  assert.equal(other.ok, true);
  assert.ok(calls.length > mirrors.length * 2);
  assert.equal(base.ledger.summary().observedFetches, calls.length);
  assert.equal(base.ledger.summary().repeatedFetches, 0);
});

test('facility reads keep narrow windows and distinct OSM identities while sharing identical requests', async (t) => {
  const source = makeAtlasSources({ lang: 'en' }, {});
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    calls.push(new URLSearchParams(init.body).get('data'));
    return json({ elements: [
      { type: 'node', id: 1, lat: 35.0002, lon: 139.0002, tags: { name: 'Shared' } },
      { type: 'node', id: 2, lat: 35.0003, lon: 139.0003, tags: { name: 'Shared' } },
      { type: 'way', id: 1, center: { lat: 35.0003, lon: 139.0003 } },
      { type: 'node', id: 1, lat: 35.0002, lon: 139.0002 },
    ] });
  });
  const window = [[139.00011, 35.00011], [139.00049, 35.00049]];
  const [a, b] = await Promise.all([source.overpassPOIs('hospital', window), source.overpassPOIs('hospital', window)]);
  assert.deepEqual(a.map(row => row.osm), ['node/1', 'node/2', 'way/1']);
  assert.deepEqual(a, b);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /\(35\.00011,139\.00011,35\.00049,139\.00049\)/);
  await source.overpassPOIs('hospital', [[170, -20], [-170, 20]]);
  assert.match(calls[1], /\(-20,170,20,180\).*\(-20,-180,20,-170\)/);
});

test('a facility batch keeps per-kind counts and matching rows with one POST', async (t) => {
  const source = makeAtlasSources({ lang: 'en' }, {});
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    sent.push(new URLSearchParams(init.body).get('data'));
    return json({ elements: [
      { type: 'count', tags: { total: '1' } },
      { type: 'node', id: 3, lat: 40, lon: 12 },
      { type: 'count', tags: { total: '0' } },
    ] });
  });
  const result = await source.overpassPOIs(['hospital', 'dam'], [[11, 39], [13, 41]]);
  assert.deepEqual(result?.map(group => group.map(row => row.osm)), [['node/3'], []]);
  assert.equal(sent.length, 1);
  assert.match(sent[0], /amenity.*out count;out center 600;.*waterway.*out count;out center 600;/);
});

test('a re-fetch of the same read via a different mirror still uses one prior resource baseline', async (t) => {
  const initial = turn(t, 'initial');
  const checkpoint = {};
  let callNumber = 0;
  t.mock.method(globalThis, 'fetch', async () => ++callNumber === 2 ? new Response('', { status: 504 }) : json({ elements: [] }));
  await overpassQuery(query, { signal: initial.signal() });
  initial.ledger.checkpointResources(checkpoint);
  const next = turn(t, 'next', checkpoint);
  await overpassQuery(query, { signal: next.signal() });
  assert.equal(next.ledger.summary().observedFetches, 2);
  assert.equal(next.ledger.summary().repeatedFetches, 1);
  assert.equal(next.ledger.summary().refetchedResources, 1);
});
