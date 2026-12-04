import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGisPipeline } from '../js/gis-pipeline.js';
import { makeGisRemote } from '../js/gis-remote.js';
import capabilities from '../js/atlas-cap-data.js';

const bounds = [130, 32, 134, 36];
const datetime = '2024-06-01T00:00:00Z';
const query = { bbox: bounds, catalogs: ['test'], width: 16, height: 16, until: 'ready' };

function setup(ids, read, gsd = {}) {
  const pipeline = makeGisPipeline({});
  const started = [];
  const data = new Map();
  const collections = ids.map(id => ({ id, title: id, extent: { spatial: { bbox: [bounds] } } }));
  const fetch = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'pixels.test') return new Response(new Uint8Array(1024), { status: 206, headers: { 'Content-Type': 'image/tiff' } });
    if (u.pathname.endsWith('/collections')) return Response.json({ collections, links: [] });
    const id = JSON.parse(init.body).collections[0];
    const item = { id, bbox: bounds, properties: { datetime, gsd: gsd[id] }, assets: { data: { href: 'https://pixels.test/' + id + '.tif', type: 'image/tiff' } } };
    return Response.json({ features: [item], links: [] });
  };
  const readGrid = async (href, win) => {
    const name = new URL(href).pathname.slice(1, -4);
    started.push(name);
    const cells = await read(name, win.signal);
    if (cells?.ok === false) return cells;
    const id = 'data-' + name;
    const coverage = { requested: win.bounds, served: win.bounds, completeness: 'all' };
    data.set(id, { id, kind: 'raster', provenance: { coverage } });
    pipeline.readSucceeded(win.ledgerKey, coverage, pipeline.inspectRaster(cells), id);
    return { ok: true, id, version: 1 };
  };
  const remote = makeGisRemote({ fetch, pipeline, readGrid, data });
  remote.add({ kind: 'stac', id: 'test', url: 'https://catalogue.test/stac' });
  return { remote, started };
}

test('STAC first usable search advances past the initial two and retains failed evidence', { timeout: 3000 }, async () => {
  const { remote, started } = setup(['a', 'b', 'c', 'd'], async (name, signal) => {
    if (name === 'a') return [NaN, NaN];
    if (name === 'b') return { ok: false, why: 'fetch-failed' };
    if (name === 'c') return [1, 2];
    if (signal?.aborted) return { ok: false, why: 'cancelled' };
    await new Promise(resolve => signal?.addEventListener('abort', resolve, { once: true }));
    return { ok: false, why: 'cancelled' };
  });
  const r = await remote.search(query);
  assert.equal(r.early?.ref, 'test/c');
  assert.ok(started.includes('c'));
  const summaries = [r, await remote.follow(r.follow)];
  for (const summary of summaries) {
    const attempts = new Map(summary.acquisitionAttempts.map(attempt => [attempt.ref, attempt]));
    const empty = attempts.get('test/a');
    assert.equal(empty.status, 'not-ready');
    assert.equal(empty.parts[0].validPixels, 0);
    assert.equal(empty.parts[0].noDataPixels, 2);
    assert.equal(empty.parts[0].datetime, datetime);
    assert.deepEqual(empty.parts[0].bounds, bounds);
    assert.deepEqual(empty.requestedBounds, bounds);
    assert.ok(Date.parse(empty.observedAt));
    assert.equal(attempts.get('test/b').parts[0].state.stages.fetched.why, 'fetch-failed');
    assert.equal(attempts.get('test/c').status, 'ready');
    const possible = summary === r ? ['not-tried', 'reading', 'cancelled'] : ['not-tried', 'cancelled'];
    assert.ok(possible.includes(attempts.get('test/d').status));
  }
});


const waitForAbort = signal => signal.aborted ? Promise.resolve()
  : new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));

test('the caller deadline halts the bounded queue and preserves completed and untried evidence', { timeout: 3000 }, async () => {
  const controller = new AbortController();
  const thirdRead = Promise.withResolvers();
  let reading = 0;
  let peak = 0;
  const { remote, started } = setup(['a', 'b', 'c', 'd'], async (name, signal) => {
    peak = Math.max(peak, ++reading);
    try {
      if (name === 'a') return [1, NaN];
      if (name === 'c') thirdRead.resolve();
      await waitForAbort(signal);
      return { ok: false, why: 'cancelled' };
    } finally {
      reading--;
    }
  });
  const pending = remote.search({ ...query, signal: controller.signal });
  await thirdRead.promise;
  controller.abort(new DOMException('Test deadline', 'TimeoutError'));
  const r = await pending;

  assert.equal(r.why, 'cancelled');
  assert.equal(peak, 2);
  assert.deepEqual(started, ['a', 'b', 'c']);
  const attempts = new Map(r.detail.acquisitionAttempts.map(attempt => [attempt.ref, attempt]));
  assert.equal(attempts.get('test/a').status, 'ready-partial');
  assert.deepEqual(r.datasetsCreated, [{ id: 'data-a', version: 1 }]);
  assert.equal(attempts.get('test/b').status, 'cancelled');
  assert.equal(attempts.get('test/c').why, 'deadline');
  assert.equal(attempts.get('test/d').status, 'not-tried');
  assert.equal(attempts.get('test/d').why, 'deadline');

  const cap = capabilities.find(c => c.row[0] === 'data.gisRemote');
  const previous = globalThis.window;
  globalThis.window = { IntMapLazy: { need: async () => {} }, IntMapGis: { atlas: { remote: async () => r } } };
  try {
    const observed = await cap.run({ action: 'search' }, {}, { R: (ok, html, detail) => ({ ok, html, ...detail }) });
    const [partial, , , untried] = observed.meta.gisRemote.acquisitionAttempts;
    assert.equal(partial.parts[0].noDataPixels, 1);
    assert.equal(partial.parts[0].why, 'some-nodata');
    assert.equal(untried.status, 'not-tried');
    assert.equal(untried.why, 'deadline');
    assert.deepEqual(observed.meta.datasetsCreated, r.datasetsCreated);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});

test('follow delivers receipts registered during cancellation once, alongside the finished attempt list', { timeout: 3000 }, async () => {
  const thirdRead = Promise.withResolvers();
  const { remote } = setup(['a', 'b', 'c'], async (name, signal) => {
    if (name === 'a') return [NaN];
    if (name === 'b') {
      await thirdRead.promise;
      return [1];
    }
    thirdRead.resolve();
    // The runner had already registered its dataset when the cancellation arrived.
    await waitForAbort(signal);
    return [2];
  });
  const r = await remote.search(query);
  assert.equal(r.early.ref, 'test/b');
  assert.deepEqual(r.datasetsCreated, [{ id: 'data-b', version: 1 }]);
  const followed = await remote.follow(r.follow);
  assert.deepEqual(followed.datasetsCreated, [{ id: 'data-c', version: 1 }]);
  assert.equal(followed.acquisitionAttempts[2].status, 'cancelled');
  assert.equal(followed.acquisitionAttempts[2].why, 'ready-found');
  const repeated = await remote.follow(r.follow);
  assert.deepEqual(repeated.datasetsCreated, []);
  assert.deepEqual(repeated.acquisitionAttempts, followed.acquisitionAttempts);
});


test('an exhausted queue reports insufficient resolution and a reader failure with their evidence', async () => {
  const { remote, started } = setup(['coarse', 'reader-error'], async () => { throw new Error('decoder rejected data'); }, { coarse: 60, 'reader-error': 10 });
  const r = await remote.search({ ...query, maxGsd: 20 });
  assert.equal(r.early, undefined);
  assert.deepEqual(started, ['reader-error']);
  const [coarse, broken] = r.acquisitionAttempts;
  assert.equal(coarse.status, 'not-ready');
  assert.equal(coarse.why, 'no-item-meets-conditions');
  assert.equal(coarse.parts[0].state.stages.fetched.detail.rejected.resolution, 1);
  assert.equal(broken.why, 'no-window-read');
  assert.equal(broken.parts[0].item, 'reader-error');
  assert.equal(broken.parts[0].state.stages.fetched.why, 'no-window-read');
});
