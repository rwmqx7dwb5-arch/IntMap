import test from 'node:test';
import assert from 'node:assert/strict';
import { makeChunkStore, memoryBackend } from '../js/gis-packed.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisOps } from '../js/gis-ops.js';
import { makeGisUnits } from '../js/gis-units.js';
import { makeGisProject } from '../js/gis-project.js';
import { makeGisPipeline } from '../js/gis-analysis-pipeline.js';
import { makeGisRuntime } from '../js/gis-core.js';
import { makeRenderWitness } from '../js/render-witness.js';
import { packedParts, restorePacked } from '../js/gis-recovery.js';
import { fakeIDB } from './helpers/geo-shared.mjs';
import { importModule } from './helpers/import-module.mjs';
import { makeHeadlessGis } from '../supabase/functions/_shared/gis-headless.js';
import { readFileSync } from 'node:fs';
import { atlasQuery } from '../js/atlas-query.js';
import entries from '../js/atlas-cap-data.js';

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
  constructor(refuseWrite) { this.refuseWrite = refuseWrite; }
  async getDirectoryHandle(name, { create } = {}) {
    if (create && !this.children.has(name)) this.children.set(name, new Directory(this.refuseWrite));
    if (!this.children.has(name)) throw new DOMException(name, 'NotFoundError');
    return this.children.get(name);
  }
  async getFileHandle(name, { create } = {}) {
    if (create && !this.children.has(name)) {
      let bytes, lastModified;
      const refuse = this.refuseWrite;
      this.children.set(name, {
        kind: 'file', name,
        async createWritable() {
          if (refuse?.(name)) throw new DOMException('quota', 'QuotaExceededError');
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

test('OPFS write failure moves the next chunk to IndexedDB and disposes both stores', async () => {
  const root = new Directory(name => name.startsWith('owner-') && name.endsWith('-1'));
  const liveLocks = new Set();
  const navigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    storage: { getDirectory: async () => root },
    locks: { async request(name, _, callback) {
      liveLocks.add(name);
      try { return await callback({ name }); } finally { liveLocks.delete(name); }
    } },
  } });
  const table = new Map();
  globalThis.indexedDB = { open() {
    const store = {
      put(value, key) { table.set(key, value); return { result: key }; },
      get(key) { return { result: table.get(key) }; },
      delete(key) { table.delete(key); return {}; },
    };
    const request = { result: { transaction() {
      const tx = { objectStore: () => store };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    } } };
    queueMicrotask(() => request.onsuccess());
    return request;
  } };
  globalThis.IntMapGisScale = { residentBytes: 1 };
  const { makeChunkStore: newStore } = await import('../js/gis-packed.js?opfs-fallback');
  const chunks = newStore();
  try {
    for (let i = 0; i < 3; i++) { chunks.addFeatures([feature(i)]); await chunks.settle(); }
    assert.equal(chunks.spilledCount, 2);
    assert.deepEqual([...table.keys()].map(key => key.slice(-2)), ['-1']);
    const geometry = await Promise.all([0, 1, 2].map(i => chunks.geometryAt(i)));
    assert.deepEqual(geometry.map(value => value.coordinates[0]), [0, 1, 2]);
  } finally {
    await chunks.dispose();
    delete globalThis.IntMapGisScale;
    delete globalThis.indexedDB;
    if (navigator) Object.defineProperty(globalThis, 'navigator', navigator);
    else delete globalThis.navigator;
  }
  assert.equal(table.size, 0);
  assert.equal(liveLocks.size, 0);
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

test('headless jobs cancel while queued and count one registry wait per fixed-input lease', async () => {
  const { promise: gate, resolve: finish } = Promise.withResolvers();
  const { promise: busy, resolve: start } = Promise.withResolvers();
  const registry = makeGisDatasets();
  let runs = 0;
  const headless = makeHeadlessGis({ now: () => 0, loadGis: async () => ({
    data: registry,
    ops: { ops: () => [{ id: 'filter', inputs: 1 }, { id: 'spatialJoin', inputs: 2 }] },
    geometry: { ready: async () => {} },
    flow: {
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
  const fixed = headless.withFixedRight(undefined, async run => {
    const right = [feature(4)];
    const params = {};
    const first = await run({ op: 'spatialJoin', partition: true, params, inputs: [[feature(5)], right] });
    const retained = registry.get('in2');
    assert.ok(retained);
    const second = await run({ op: 'spatialJoin', partition: true, params, inputs: [[feature(6)], right] });
    assert.equal(registry.get('in2'), retained);
    assert.ok(first.resources.registryWaitMs > 0);
    assert.equal(second.resources.registryWaitMs, 0);
    assert.deepEqual(second.features, [feature(6)]);
  });
  const state = cancelled.then(() => 'computed', error => error.code);
  try {
    controller.abort();
    assert.equal(await Promise.race([state, new Promise(resolve => setTimeout(resolve, 30, 'still queued'))]), 'cancelled');
    assert.equal(runs, 1);
  } finally {
    finish();
    await Promise.allSettled([pending, cancelled, following, fixed]);
  }
  assert.deepEqual((await following).features, [feature(3)]);
  await fixed;
  assert.equal(runs, 4);
  assert.deepEqual(registry.ids(), []);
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
    assert.equal(record.spilled(), 3);
    assert.equal(data.declareField(record.id, 'x', { type: 'number' }).ok, true);
    assert.equal(data.restoreDeclarations(record.id, { x: { type: 'text', at: 0 } }).ok, true);
    assert.equal(reads.length, 0);
    assert.equal(record.fields.find(field => field.name === 'x').typeStated, 'text');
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

test('a raster with a saved content digest does not open bands to make a manifest or cache key', async () => {
  const { data } = await boot();
  const project = makeGisProject();
  let calls = 0;
  try {
    const record = data.add({
      kind: 'raster', width: 2, height: 1, grid: { west: 0, north: 1, pixelLng: 1, pixelLat: 1 },
      bands: [{ name: 'height' }], read: () => { calls++; throw Error('read'); },
      loadBand: async () => { calls++; throw Error('loadBand'); },
    });
    Object.defineProperty(record, 'recoveryFingerprint', {
      value: { algorithm: 'sha256/raster-parts-v1', sha256: 'ab'.repeat(32) },
    });
    const manifest = await project.manifest(record.id);
    assert.equal(manifest.answer.fingerprint, 'ab'.repeat(32));
    assert.equal(manifest.answer.fingerprintOf, 'sha256/raster-parts-v1');
    assert.equal((await project.verify(record.id, manifest)).verdict, 'same');
    const key = await project.cache.keyFor({ op: 'sample', inputs: [record.id] });
    assert.equal(key.ok, true, key.reason);
    assert.equal(calls, 0);
  } finally { delete globalThis.window; }
});

test('reopening a cancelled project reuses completed datasets of the same versions', async () => {
  const { data } = await boot();
  const project = makeGisProject();
  const projects = new Map();
  globalThis.indexedDB = fakeIDB(projects);
  try {
    const first = data.add({ features: [feature(1)] });
    const second = data.add({ features: [feature(2)] });
    const saved = await project.save('resume interrupted');
    assert.equal(saved.ok, true, saved.why);
    data.clear();
    const controller = new AbortController();
    const interrupted = await project.load(saved.id, {
      signal: controller.signal,
      onProgress: event => { if (event.id === second.id) controller.abort(); },
    });
    assert.equal(interrupted.cancelled, true);
    assert.deepEqual(interrupted.restoredIds, [first.id]);
    const version = data.versionOf(first.id);
    const resumed = await project.load(saved.id);
    assert.equal(resumed.ok, true);
    assert.deepEqual(resumed.resumed, [first.id]);
    assert.equal(data.versionOf(first.id), version);
    assert.deepEqual(data.get(second.id).features(), [feature(2)]);
  } finally {
    delete globalThis.indexedDB;
    delete globalThis.window;
  }
});

test('independent acquisitions overlap, and computation starts after both dependencies commit', async () => {
  const data = makeGisDatasets();
  const { promise: release, resolve } = Promise.withResolvers();
  const { promise: overlap, resolve: bothStarted } = Promise.withResolvers();
  let running = 0;
  const pipeline = makeGisPipeline({ data, concurrency: 2, exec: async action => {
    if (action.acquire) {
      if (++running === 2) bothStarted();
      await release;
      return { ok: true, dataset: data.add({ features: [feature(action.acquire.value)] }) };
    }
    const features = action.inputs.map(id => data.get(id).features()[0]);
    return { ok: true, dataset: data.add({ features }) };
  } });
  const defined = pipeline.define({ steps: [
    { id: 'a', action: { acquire: { value: 1 } } },
    { id: 'b', action: { acquire: { value: 2 } } },
    { id: 'join', action: { op: 'join', inputs: ['$step:a', '$step:b'] } },
  ] });
  assert.equal(defined.ok, true);
  const pending = pipeline.run(defined.id);
  try {
    assert.equal(await Promise.race([overlap.then(() => true), new Promise(done => setTimeout(done, 80, false))]), true);
    assert.equal(data.ids().length, 0);
  } finally { resolve(); }
  const report = await pending;
  assert.deepEqual(report.ran, ['a', 'b', 'join']);
  assert.deepEqual(data.get(report.datasets.join).features(), [feature(1), feature(2)]);
});

test('a witness leaves the old viewport unconfirmed when the observed generation changed', async () => {
  const witness = makeRenderWitness({});
  const old = { version: 'vector:4', generation: 2, loaded: 1, ready: true };
  const adapter = {
    getStyle: () => ({ layers: [{ id: 'dots', source: 'gis' }] }),
    getZoom: () => 6,
    getCanvas: () => ({ width: 640, height: 480 }),
    isVisible: () => true,
    queryRenderedFeatures: () => assert.fail('Should not attribute pixels to an obsolete generation'),
  };
  const drawn = { observable: true, surfaces: { gis: { state: 'drawn', owners: [], viewport: old } } };
  const result = await witness.look(adapter, drawn, { pixels: false }, null, observe => observe(true),
    () => ({ ...old, generation: 3 }));
  assert.equal(result.surfaces.gis.verdict, 'unconfirmed');
  assert.equal(result.surfaces.gis.reason, 'viewport_pending');
  assert.equal(result.surfaces.gis.viewport.observedGeneration, null);
});

test('a giant polygon supplies a viewport-sized display and a geometry-only pan diff', async () => {
  const scope = {};
  new Function('window', readFileSync(new URL('../js/geodesy.js', import.meta.url), 'utf8'))(scope);
  let box = [-1, -1, 1, 1];
  const events = new Map(), writes = [];
  let item;
  const bridge = {
    padding: 0,
    engine: {
      camera: { getBounds: () => ({
        getWest: () => box[0], getSouth: () => box[1], getEast: () => box[2], getNorth: () => box[3],
      }) },
      render: { size: () => ({ width: 400, height: 400 }) },
      events: {
        on: (name, listener) => events.set(name, listener),
        off: name => events.delete(name),
      },
      layers: {
        hasSource: () => true,
        setSourceData: (sid, payload, options) => writes.push({ sid, payload, options }),
      },
    },
    add(fc, _, __, opts) {
      item = { n: 1, sid: 'shape', fc, viewport: opts.viewport };
      return item;
    },
    item: () => item,
    remove: () => {},
    renderList: () => {},
  };
  scope.GeoJSONUpload = {
    add: () => assert.fail('A packed result should use the viewport reader'),
    addViewport: (name, opts, attach) => attach(name, opts, bridge),
  };
  const runtime = makeGisRuntime({ scope });
  assert.equal(runtime.ok, true);
  globalThis.IntMapGisScale = { mapGroupPositions: 20 };
  try {
    const ring = Array.from({ length: 500 }, (_, i) => {
      const theta = i * 2 * Math.PI / 500;
      return [Math.cos(theta) * 10, Math.sin(theta) * 10];
    });
    ring.push(ring[0]);
    const row = { type: 'Feature', id: 'source', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
    const chunks = makeChunkStore();
    chunks.addFeatures([row]);
    const ds = runtime.gis.data.add({ chunked: chunks });
    const draw = await runtime.gis.draw(ds.id, { fit: false });
    assert.equal(draw.ok, true, JSON.stringify(draw));
    assert.deepEqual([draw.viewport.loaded, draw.viewport.complete, draw.viewport.simplified], [1, true, 1]);
    assert.equal(draw.viewport.positions, 5);
    box = [0, 0, 2, 2];
    events.get('move')();
    await events.get('moveend')();
    assert.equal(writes.length, 1);
    const diff = writes[0].options.diff;
    assert.deepEqual(diff.add, []);
    assert.deepEqual(diff.remove, []);
    assert.equal(diff.update.length, 1);
    assert.equal(diff.update[0].id, 0);
    assert.equal(item.viewport.generation, draw.viewport.generation + 1);
    assert.deepEqual(await ds.geometryAt(0), row.geometry);
  } finally {
    item?.disposeViewport?.();
    runtime.gis.data.clear();
    makeGisRuntime.release(runtime.context.id);
    delete globalThis.IntMapGisScale;
  }
});

test('packed project parts preserve XY, XYZ, XYM, XYZM and mixed coordinate dimensions', async () => {
  const geometries = [
    { type: 'Point', coordinates: [139, 35] },
    { type: 'Point', coordinates: [140, 35, -0] },
    { type: 'Point', coordinates: [141, 35, 172800] },
    { type: 'LineString', coordinates: [[142, 35, 11, 0], [143, 36, -5, 60800]] },
    { type: 'GeometryCollection', geometries: [
      { type: 'Point', coordinates: [144, 35, 10, 17] }, { type: 'Point', coordinates: [145, 36, 3] },
    ] },
  ];
  const rows = geometries.map((geometry, index) => ({
    type: 'Feature', id: String(index), geometry, properties: { dims: ['XY', 'XYZ', 'XYM', 'XYZM', 'mixed'][index] },
  }));
  const store = makeChunkStore();
  for (const row of rows) store.addFeatures([row]);
  const data = makeGisDatasets();
  const dataset = data.add({ chunked: store, sourceCrs: 'EPSG:4326' });
  const blobs = [];
  const parts = await packedParts(dataset, async blob => ({ id: blobs.push(blob) - 1 }));
  const restored = await restorePacked(parts, { get: async ({ id }) => blobs[id], local: true });
  try {
    const after = [];
    for (let i = 0; i < restored.chunkCount; i++) after.push(...await restored.chunkAsync(i));
    assert.deepEqual(after, rows);
    assert.equal(Object.is(after[1].geometry.coordinates[2], -0), true);
  } finally {
    data.clear();
    await restored.dispose();
  }
});

test('Atlas text ranges and membership use the same comparisons as array and packed GIS filters', async () => {
  const { data, ops } = await boot();
  globalThis.window.IntMapGisUnits = makeGisUnits();
  const pick = () => Object.assign(value => value, { arr: values => values[0] });
  const { atlasQuery } = await importModule('js/atlas-query.js', {
    globals: { window: globalThis.window },
    mocks: { 'js/lang-registry.js': { IntMapLang: { pick, pickArgs: () => (...args) => args } } },
  });
  try {
    const rows = [
      feature(0, { code: '9007199254740992', text: '11', word: 'abc' }),
      feature(1, { code: '9007199254740993', text: '11.0', word: 'ABC' }),
    ];
    const chunks = makeChunkStore();
    for (const row of rows) chunks.addFeatures([row]);
    const records = [data.add({ features: rows }), data.add({ chunked: chunks })];
    const atlas = atlasQuery({ lang: 'en' });
    const cases = [
      { field: 'code', op: 'between', value: [rows[1].properties.code, rows[1].properties.code], expected: rows[1] },
      { field: 'text', op: 'between', value: ['11', '11'], expected: rows[0] },
      { field: 'text', op: 'in', value: ['11'], expected: rows[0] },
      { field: 'word', op: 'in', value: ['abc'], expected: rows[0] },
    ];
    for (const record of records) {
      assert.equal(record.fields.find(field => field.name === 'code').type, 'text');
      assert.equal(data.declareField(record.id, 'text', { type: 'text' }).ok, true);
      for (const { field, op, value, expected } of cases) {
        const hit = await ops.run({ op: 'filter', inputs: [record.id], params: { where: [{ field, op, value }] } });
        assert.deepEqual(hit.dataset.features(), [expected]);
        const condition = op === 'between'
          ? { col: field, op, min: value[0], max: value[1] }
          : { col: field, op, values: value };
        const queried = await atlas.run({ from: record.id, show: ['code'], where: [condition] });
        assert.equal(queried.matched, 1, field + ' ' + op);
        assert.equal(queried.rows[0].v.code, expected.properties.code);
      }
    }
    const meaningInput = data.add({ features: [
      feature(4, { flow: '12' }),
    ], fieldStatements: { flow: { unit: 'm³/s', unitStated: 'source',
      quantity: { kind: 'intensity', time: 'mean', period: { count: 1, unit: 'd', ignored: [1, 2] }, ignored: [3, 4] },
      quantityStated: 'source' } } });
    const meaning = atlas.compact(await atlas.run({ from: meaningInput.id, show: ['flow'] })).columns;
    assert.deepEqual(meaning, [{ id: 'flow', label: 'flow', unit: 'm³/s', type: 'number',
      unitStated: 'inherited', unitStatedAt: 'source', quantityStated: 'inherited', quantityStatedAt: 'source',
      quantity: { kind: 'intensity', time: 'mean', period: { count: 1, unit: 'd' } } }]);
    window.IntMapGazetteer = { warm: async () => [
      [null, null, 1, 2, 'Alpha', '', 1200],
      [null, null, 1, 3, 'Alpha', '', 2500],
      [null, null, 1, 4, 'Omega', '', 1500],
    ] };
    const builtIn = await atlas.run({ from: 'cities', show: ['name', 'pop'], where: [
      { col: 'pop', op: 'between', min: '1k', max: '2k' },
      { col: 'name', op: 'in', values: ['ALPHA'] },
    ] });
    assert.equal(builtIn.matched, 1);
    assert.equal(builtIn.rows[0].v.pop, 1200);
    assert.deepEqual(Object.keys(atlas.compact(builtIn).columns[0]).sort(), ['id', 'label', 'unit']);
  } finally {
    data.clear();
    delete globalThis.window;
  }
});

test('spatial spill reads one physical page for a narrow viewport and reconstructs the original ordinals', async () => {
  const backend = memoryBackend();
  let readBytes = 0;
  const get = backend.get;
  backend.get = async key => {
    const body = await get(key);
    readBytes += body?.byteLength || 0;
    return body;
  };
  const store = makeChunkStore();
  const rows = Array.from({ length: 8192 }, (_, i) =>
    ({ ...feature(i % 2 ? 140 : -140, { i }), id: 'row-' + i }));
  globalThis.IntMapGisScale = { residentBytes: 1, backend };
  try {
    store.addFeatures(rows);
    store.addFeatures([feature(0)]);
    await store.settle();
    assert.equal(store.spilledCount, 1);
    assert.equal(backend.size(), 2);
    const page = await store.readWindow({ w: -141, s: -1, e: -139, n: 1 });
    assert.equal(page.complete, true);
    assert.equal(page.chunksRead, 1);
    assert.equal(page.pagesRead, 1);
    assert.equal(page.bytesRead, readBytes);
    assert.equal(readBytes, 4096 * 16 + 8);
    assert.deepEqual(page.features, rows.filter((_, i) => i % 2 === 0));
    assert.deepEqual(page.rowIds, rows.map((_, i) => i).filter(i => i % 2 === 0));
    assert.deepEqual(await store.geometryAt(5193), rows[5193].geometry);
    assert.deepEqual(await store.chunkAsync(0), rows);
    const saved = await store.checkpointChunk(0);
    assert.equal(saved.body.byteLength, 8192 * 16 + 8);
  } finally {
    await store.dispose();
    assert.equal(backend.size(), 0);
    delete globalThis.IntMapGisScale;
  }
});

test('a quota failure keeps complete chunks private and retries only the failed position via the public GIS API', async () => {
  const { data, ops } = await boot();
  const backend = memoryBackend();
  const input = makeChunkStore();
  const rows = [1, 2, 3, 4, 5].map(n => ({ ...feature(n), id: 'row-' + n }));
  for (const row of rows) input.addFeatures([row]);
  const record = data.add({ chunked: input });
  const step = { op: 'filter', inputs: [record.id], params: { where: [{ field: 'x', op: '>', value: 0 }] } };
  const put = backend.put, writes = [];
  let refuse = true;
  backend.put = async (key, bytes) => {
    writes.push(key);
    if (refuse && !key.endsWith('-0')) throw new DOMException('quota', 'QuotaExceededError');
    return put(key, bytes);
  };
  globalThis.IntMapGisScale = { residentBytes: 1, backend };
  try {
    const stopped = await ops.run(step);
    assert.equal(stopped.why, 'chunk-spill-failed');
    assert.equal(stopped.detail.reason, 'QuotaExceededError');
    assert.equal(stopped.detail.chunksWritten, 1);
    assert.equal(stopped.detail.nextChunk, 3);
    assert.equal(stopped.detail.rowsDone, 3);
    assert.equal(data.list().length, 1);
    assert.equal(backend.size(), 1);
    const resume = stopped.detail.resume;
    const different = await ops.run({ ...step, params: { where: [{ field: 'x', op: '>', value: 3 }] } }, { resume });
    assert.equal(different.why, 'resume-step-changed');
    const again = await ops.run(step, { resume });
    assert.equal(again.detail.resume, resume);
    assert.deepEqual(writes, [writes[0], writes[1], writes[1]]);
    refuse = false;
    const result = await ops.run(step, { resume });
    assert.equal(result.ok, true);
    assert.deepEqual(await result.dataset.featuresAsync(), rows);
    assert.equal(writes.filter(key => key === writes[0]).length, 1);
    assert.equal((await ops.run(step, { resume })).why, 'resume-not-found');
    await result.dataset.release();
    refuse = true;
    const discarded = await ops.run(step);
    assert.equal(await ops.discardResume(discarded.detail.resume), true);
    assert.equal(await ops.discardResume(discarded.detail.resume), false);
    assert.equal(backend.size(), 0);
  } finally {
    data.clear();
    delete globalThis.window;
    delete globalThis.IntMapGisScale;
  }
});

test('reopening a project resumes a paused buffer at its recorded output block', async () => {
  const { data, ops } = await boot();
  const backend = memoryBackend();
  const project = makeGisProject();
  globalThis.indexedDB = fakeIDB(new Map());
  const put = backend.put, writes = [];
  let refuse = true;
  backend.put = async (key, body) => {
    writes.push(key);
    if (refuse) throw new DOMException('quota', 'QuotaExceededError');
    await put(key, body);
  };
  try {
    const source = data.add({ features: Array.from({ length: 1750 }, (_, i) => feature(i / 100)) });
    const step = { op: 'buffer', inputs: [source.id], params: { radiusKm: 1 } };
    const expected = await ops.run(step);
    assert.equal(expected.ok, true);
    const saved = await project.save('resume quota failure');
    assert.equal(saved.ok, true);
    data.clear();
    globalThis.IntMapGisScale = { chunkAbovePositions: 0, residentBytes: 1, backend };
    const stopped = await project.load(saved.id);
    assert.equal(stopped.paused, true);
    assert.equal(stopped.failed[0].why, 'chunk-spill-failed');
    assert.equal(stopped.failed[0].detail.nextChunk, 2);
    assert.equal(data.get(expected.dataset.id), null);
    const version = data.versionOf(source.id);
    refuse = false;
    const opened = await project.load(saved.id);
    assert.equal(opened.ok, true);
    assert.deepEqual(opened.resumed, [source.id]);
    assert.equal(data.versionOf(source.id), version);
    assert.equal(writes[0], writes[1]);
    const result = data.get(expected.dataset.id);
    assert.deepEqual(await result.featuresAsync(), expected.dataset.features());
    await result.release();
  } finally {
    data.clear();
    delete globalThis.indexedDB;
    delete globalThis.IntMapGisScale;
    delete globalThis.window;
  }
});

test('Atlas capability selects by direct distance and plans scalar queries without table or pins', async () => {
  const { data } = await boot();
  const shape = (name, geometry) => ({ type: 'Feature', properties: { name }, geometry });
  const points = data.add({ id: 'points', features: [
    shape('near-a', { type: 'Point', coordinates: [.004, .002] }),
    shape('far', { type: 'Point', coordinates: [.05, .02] }),
    shape('near-b', { type: 'Point', coordinates: [.196, .003] }),
  ] });
  const road = (name, y) => shape(name, { type: 'LineString', coordinates: [[0, y], [.2, y]] });
  const roads = data.add({ id: 'roads', features: [road('a', 0), road('b', .001)] });
  const incomplete = data.add({ id: 'incomplete', features: [road('other', .1), shape('unknown', null)] });
  let calls = 0, pins = 0;
  const geometry = window.IntMapGisGeometry;
  const distance = geometry.distanceKm;
  geometry.distanceKm = (...args) => { calls++; return distance(...args); };
  window.IntMapLazy = { need: async () => {
    window.IntMapQuery ||= atlasQuery({ lang: 'en', addPin() { pins++; } });
    return true;
  } };
  const cap = entries.find(entry => entry.row[0] === 'data.query');
  const K = { L: en => en, ensureData: async () => true, _mirrorLang: () => 'en', countryStats: {}, esc: String };
  const spec = { from: points.id, spatial: [{ rel: 'nearer_than', of: roads.id, km: .5, as: 'along' }] };
  try {
    assert.deepEqual(cap.schema().properties.output.enum, ['rows', 'count', 'exists']);
    const selected = (await cap.run(spec, { source: 'atlas-worker' }, K)).meta.query;
    assert.equal(calls, 4);
    assert.deepEqual(selected.rows.map(row => row.name), ['near-a', 'near-b']);
    assert.deepEqual(selected.rows[0].joins.along, { count: 2, km: .1, complete: true });

    calls = 0;
    const count = (await cap.run({ ...spec, output: 'count', limit: 1 }, {}, K)).meta.query;
    assert.equal(calls, 2);
    assert.deepEqual(count.summary, { output: 'count', count: 2, complete: true });
    assert.deepEqual(count.rows, []);

    calls = 0;
    const exists = (await cap.run({ ...spec, output: 'exists' }, {}, K)).meta.query;
    assert.equal(calls, 1);
    assert.deepEqual(exists.summary, { output: 'exists', exists: true, complete: true });
    assert.deepEqual(exists.rows, []);
    assert.equal(pins, 0);

    const negatives = { ...spec, spatial: [{ ...spec.spatial[0], of: incomplete.id }] };
    const unobserved = (await cap.run({ ...negatives, output: 'exists' }, {}, K)).meta.query;
    assert.deepEqual(unobserved.summary, { output: 'exists', exists: null, complete: false });
    const absent = (await cap.run({ ...spec, output: 'exists', where: [{ col: 'name', op: '==', value: 'far' }] }, {}, K)).meta.query;
    assert.deepEqual(absent.summary, { output: 'exists', exists: false, complete: true });
  } finally {
    geometry.distanceKm = distance;
    data.clear();
    delete globalThis.window;
  }
});


test('a packed track validates time and elevation arrays without opening spilled positions', async () => {
  const data = makeGisDatasets(), store = makeChunkStore();
  const backend = memoryBackend();
  backend.get = () => assert.fail('Time validation must use the packed position count');
  globalThis.IntMapGisScale = { residentBytes: 1, backend };
  const track = { type: 'Feature', properties: { times: ['2010', '2011'], heights: [14, 15] },
    geometry: { type: 'LineString', coordinates: [[139, 35, 14], [140, 35, 15]] } };
  const time = { kind: 'track', timesField: 'times', elevationField: 'heights' };
  try {
    store.addFeatures([feature(138), track]);
    store.addFeatures([feature(141)]);
    await store.settle();
    assert.equal(store.spilledCount, 1);
    const original = data.add({ time, features: [feature(138), track, feature(141)] });
    const packed = data.add({ time, chunked: store });
    assert.equal(packed.timeRefused, null);
    assert.deepEqual(packed.time, original.time);
    assert.equal(packed.time.readable, 1);
  } finally {
    data.clear();
    await store.dispose();
    delete globalThis.IntMapGisScale;
  }
});


test('attribute editing and undo work on a restored packed record without loading geometry', async () => {
  const data = makeGisDatasets(), store = makeChunkStore(), backend = memoryBackend();
  const get = backend.get;
  let reads = 0;
  backend.get = key => { reads++; return get(key); };
  globalThis.IntMapGisScale = { residentBytes: 1, backend };
  const rows = [1, 2, 3].map(n => ({ ...feature(n), id: 'source-' + n }));
  try {
    for (const row of rows) { store.addFeatures([row]); await store.settle(); }
    const record = data.add({ chunked: store, provenance: { kind: 'import' } });
    assert.equal(record.spilled(), 2);
    const before = record.operationFootprint().attributes;
    const edited = data.editValues(record.id, [
      { index: 0, field: 'x', value: 'intermediate' },
      { index: 2, field: 'x', value: 'third' },
      { index: 0, field: 'x', value: 'long value '.repeat(100) },
    ]);
    assert.equal(edited.ok, true);
    assert.equal(record.attributeRows(0, 3)[0].properties.x.length, 1100);
    assert.ok(record.operationFootprint().attributes > before);
    assert.equal(data.undo(record.id).ok, true);
    assert.deepEqual(record.attributeRows(0, 3).map(row => row.properties.x), [1, 2, 3]);
    assert.equal(record.operationFootprint().attributes, before);
    assert.equal(data.redo(record.id).ok, true);
    assert.equal(data.addField(record.id, 'new', 7).ok, true);
    assert.equal(data.renameField(record.id, 'new', 'updated').ok, true);
    assert.equal(data.removeField(record.id, 'updated').ok, true);
    assert.equal(data.undo(record.id).ok, true);
    const attributes = record.attributeRows(0, 3);
    assert.deepEqual(attributes.map(row => row.properties.updated), [7, 7, 7]);
    assert.deepEqual(attributes.map(row => row.id), rows.map(row => row.id));
    assert.equal(reads, 0);
    assert.deepEqual(await record.geometryAt(0), rows[0].geometry);
  } finally {
    data.clear();
    await store.dispose();
    delete globalThis.IntMapGisScale;
  }
});


test('a local packed restore spills its only geometry chunk when it exceeds the resident budget', async () => {
  const source = makeChunkStore(), data = makeGisDatasets();
  const input = [feature(10), feature(20), feature(30)];
  source.addFeatures(input);
  const rec = data.add({ chunked: source });
  const blobs = [];
  const parts = await packedParts(rec, async blob => ({ id: blobs.push(blob) - 1 }));
  const backend = memoryBackend();
  globalThis.IntMapGisScale = { residentBytes: 1, backend };
  let restored;
  try {
    restored = await restorePacked(parts, { get: async ref => blobs[ref.id], local: true });
    assert.equal(restored.spilledCount, 1);
    assert.equal(backend.size(), 1);
    blobs.length = 0;
    assert.deepEqual(await restored.chunkAsync(0), input);
  } finally {
    await restored?.dispose();
    await source.dispose();
    data.clear();
    delete globalThis.IntMapGisScale;
  }
});
