import test from 'node:test';
import assert from 'node:assert/strict';
import { makeChunkStore, memoryBackend } from '../js/gis-packed.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisOps } from '../js/gis-ops.js';
import { makeGisProject } from '../js/gis-project.js';
import { makeHeadlessGis } from '../supabase/functions/_shared/gis-headless.js';
import { readFileSync } from 'node:fs';

const feature = (x, properties = { x }) => ({
  type: 'Feature', properties, geometry: { type: 'Point', coordinates: [x, 0] },
});

async function boot() {
  const w = {};
  globalThis.window = w;
  new Function('window', readFileSync(new URL('../js/geodesy.js', import.meta.url), 'utf8'))(w);
  const data = makeGisDatasets(), geometry = makeGisGeometry(), ops = makeGisOps();
  await geometry.ready();
  Object.assign(w, { IntMapData: data, IntMapGisGeometry: geometry, IntMapGisOps: ops });
  return { data, ops };
}

class Directory {
  kind = 'directory';
  children = new Map();
  async getDirectoryHandle(name, { create } = {}) {
    if (create && !this.children.has(name)) this.children.set(name, new Directory());
    if (!this.children.has(name)) throw new DOMException(name, 'NotFoundError');
    return this.children.get(name);
  }
  async getFileHandle(name, { create } = {}) {
    if (create && !this.children.has(name)) {
      let bytes, lastModified;
      this.children.set(name, {
        kind: 'file', name,
        async createWritable() {
          return { async write(body) { bytes = body; lastModified = Date.now(); }, async close() {} };
        },
        async getFile() { return { lastModified, arrayBuffer: async () => bytes }; },
      });
    }
    if (!this.children.has(name)) throw new DOMException(name, 'NotFoundError');
    return this.children.get(name);
  }
  async removeEntry(name) { this.children.delete(name); }
  async *entries() { yield* this.children; }
}

test('OPFS startup can collect dead owners while a live tab can still read after 25 hours', async () => {
  const root = new Directory();
  const active = new Set();
  const locks = { async request(name, options, callback) {
    if (active.has(name)) {
      assert.equal(options.ifAvailable, true);
      return callback(null);
    }
    active.add(name);
    try { return await callback({ name }); } finally { active.delete(name); }
  } };
  const clock = Date.now;
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const started = clock();
  Date.now = () => started;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks, storage: { getDirectory: async () => root } } });
  globalThis.IntMapGisScale = { residentBytes: 1 };
  const a = (await import('../js/gis-packed.js?opfs-first')).makeChunkStore();
  const b = (await import('../js/gis-packed.js?opfs-second')).makeChunkStore();
  try {
    a.addFeatures([feature(1)]);
    a.addFeatures([feature(2)]);
    await a.settle();
    assert.equal(a.spilledCount, 1);
    const directory = [...root.children.values()][0];
    const live = [...directory.children.keys()][0];
    const dead = await directory.getDirectoryHandle('owner-orphan', { create: true });
    const handle = await dead.getFileHandle('0', { create: true });
    const writable = await handle.createWritable();
    await writable.write(new ArrayBuffer(8));
    await writable.close();
    Date.now = () => started + 25 * 60 * 60 * 1000;
    b.addFeatures([feature(3)]);
    b.addFeatures([feature(4)]);
    await b.settle();
    assert.deepEqual(await a.chunkAsync(0), [feature(1)]);
    assert.ok(directory.children.has(live));
    assert.ok(!directory.children.has('owner-orphan'));
  } finally {
    await Promise.all([a.dispose(), b.dispose()]);
    delete globalThis.IntMapGisScale;
    Object.defineProperty(globalThis, 'navigator', navigator);
    Date.now = clock;
  }
  assert.equal(active.size, 0);
});

test('packed registration measures sparse columns, temporal evidence and geometry without stubs or geometry reads', () => {
  const data = makeGisDatasets();
  const store = makeChunkStore();
  const rows = [
    feature(1, { n: 2, started: '2020-01-01' }),
    { type: 'Feature', properties: { n: '', late: 7 }, geometry: null },
    feature(3, { n: -5, late: 8, started: 'bad' }),
  ];
  store.addFeatures(rows.slice(0, 1));
  store.addFeatures(rows.slice(1));
  const unexpected = () => assert.fail('Registry opened a full feature or stub reader');
  store.stubs = store.chunk = store.chunkAsync = unexpected;
  const time = { kind: 'instant', field: 'started' };
  const regular = data.add({ features: rows, time });
  const packed = data.add({ chunked: store, time });
  assert.deepEqual(packed.fields, regular.fields);
  assert.deepEqual(packed.time, regular.time);
  assert.equal(packed.geometryType, regular.geometryType);
  assert.equal(packed.withGeometry, 2);
  assert.deepEqual(packed.attributeRows(1, 2).map(row => row.properties), rows.slice(1).map(row => row.properties));
});

test('aborting chunked buffer after spilling releases its partial output', async () => {
  const { data, ops } = await boot();
  const control = new AbortController();
  const backend = memoryBackend();
  const put = backend.put;
  backend.put = async (key, body) => {
    await put(key, body);
    control.abort();
  };
  globalThis.IntMapGisScale = { chunkAbovePositions: 0, residentBytes: 1, backend };
  try {
    const source = data.add({ features: Array.from({ length: 2000 }, (_, i) => feature(i / 100)) });
    const result = await ops.run({ op: 'buffer', inputs: [source.id], params: { radiusKm: 1 } }, { signal: control.signal });
    assert.equal(result.why, 'cancelled');
    assert.ok(control.signal.aborted, 'test must have reached a successful spill');
    assert.equal(backend.size(), 0);
  } finally {
    delete globalThis.IntMapGisScale;
    delete globalThis.window;
  }
});

test('chunked nearest joins add event counts but keep the original search limits and schema', async () => {
  const { data, ops } = await boot();
  globalThis.IntMapGisScale = { mapGroupPositions: 1 };
  try {
    const features = Array.from({ length: 5 }, (_, i) => feature(i));
    const store = makeChunkStore();
    for (const row of features) store.addFeatures([row]);
    const left = data.add({ features });
    const packed = data.add({ chunked: store });
    const right = data.add({ features: [feature(0, { target: 'a' }), feature(4, { target: 'b' })] });
    const run = id => ops.run({ op: 'nearestJoin', inputs: [id, right.id], params: { fields: ['target'], maxKm: 300 } });
    const reference = await run(left.id);
    const grouped = await run(packed.id);
    assert.equal(reference.ok, true, reference.why);
    assert.equal(grouped.ok, true, grouped.why);
    assert.equal(grouped.stats.groups, 5);
    for (const key of ['matched', 'pairs', 'maxPartners', 'columns', 'seedKm', 'capKm']) {
      assert.equal(grouped.stats[key], reference.stats[key], key);
    }
  } finally {
    delete globalThis.IntMapGisScale;
    delete globalThis.window;
  }
});

test('a cancelled headless request leaves the registry queue before the previous run ends', async () => {
  const { promise: gate, resolve: finish } = Promise.withResolvers();
  const { promise: busy, resolve: start } = Promise.withResolvers();
  const registry = makeGisDatasets();
  let runs = 0;
  const headless = makeHeadlessGis({ now: () => 0, loadGis: async () => ({
    data: registry,
    geometry: { ready: async () => {} },
    flow: {
      find: () => ({ ops: [{ id: 'filter', inputs: 1 }] }),
      runsWithoutScreen: () => true,
      async run(step) {
        runs++;
        start();
        await gate;
        return { ok: true, dataset: { id: step.inputs[0] } };
      },
      account: async () => null,
    },
  }) });
  const pending = headless.run({ op: 'filter', inputs: [[feature(1)]] });
  await busy;
  const controller = new AbortController();
  const cancelled = headless.run({ op: 'filter', inputs: [[feature(2)]], signal: controller.signal });
  const following = headless.run({ op: 'filter', inputs: [[feature(3)]] });
  const state = cancelled.then(() => 'computed', error => error.code);
  try {
    controller.abort();
    assert.equal(await Promise.race([state, new Promise(resolve => setTimeout(resolve, 30, 'still queued'))]), 'cancelled');
    assert.equal(runs, 1);
  } finally {
    finish();
    await Promise.allSettled([pending, cancelled, following]);
  }
  assert.deepEqual((await following).features, [feature(3)]);
  assert.equal(runs, 2);
});

test('a narrow rendering window avoids every spilled body when only its chunk extents overlap', async () => {
  const backend = memoryBackend();
  let reads = 0;
  const get = backend.get;
  backend.get = key => { reads++; return get(key); };
  const store = makeChunkStore();
  globalThis.IntMapGisScale = { residentBytes: 1, backend };
  try {
    for (let i = 0; i < 10; i++) {
      store.addFeatures([feature(-60 - i), feature(60 + i)]);
      await store.settle();
    }
    assert.equal(store.spilledCount, 9);
    const view = await store.readWindow({ w: -1, s: -1, e: 1, n: 1 });
    assert.equal(view.complete, true);
    assert.deepEqual(view.features, []);
    assert.equal(reads, 0);
  } finally {
    await store.dispose();
    delete globalThis.IntMapGisScale;
  }
});

test('a packed attribute filter skips rejected bodies and preserves geometry and source IDs', async () => {
  const { data, ops } = await boot();
  const backend = memoryBackend(), reads = [];
  const get = backend.get;
  backend.get = key => { reads.push(key); return get(key); };
  globalThis.IntMapGisScale = { residentBytes: 1, backend, materializeMaxPositions: 2 };
  try {
    const keep = { ...feature(5), id: 'stable-id', geometry: { type: 'Point', coordinates: [5, -0, 40] } };
    const store = makeChunkStore();
    for (const group of [[feature(1)], [feature(2), keep], [feature(3)], [feature(4)]]) {
      store.addFeatures(group); await store.settle();
    }
    const record = data.add({ chunked: store });
    const result = await ops.run({ op: 'filter', inputs: [record.id], params: { where: [{ field: 'x', op: '==', value: 5 }] } });
    assert.equal(result.ok, true, result.why);
    assert.deepEqual(result.dataset.features(), [keep]);
    assert.equal(reads.length, 1);
  } finally {
    data.clear();
    delete globalThis.IntMapGisScale;
    delete globalThis.window;
  }
});

test('cache admission measures large typed arrays before cloning them', () => {
  const cache = makeGisProject().cache;
  cache.configure({ maxBytes: 100 });
  const original = globalThis.structuredClone;
  let clones = 0;
  globalThis.structuredClone = value => { clones++; return original(value); };
  try {
    assert.equal(cache.putValue('oversized', { samples: new Float64Array(1000) }), false);
    assert.equal(clones, 0);
    assert.equal(cache.stats().tooLarge, 1);
    assert.equal(cache.stats().entries, 0);
  } finally { globalThis.structuredClone = original; }
});
