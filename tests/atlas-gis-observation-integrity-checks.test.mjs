import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGis } from '../supabase/functions/_shared/gis-loader.js';
import { makeGisExport } from '../js/gis-export.js';

const bounds = [130, 32, 130.02, 32.02];
const endpoint = 'https://geo.example/stac/search';
const assetUrl = 'https://geo.example/items/samples.tif';
const itemUrl = 'https://geo.example/items/scene-1.json';
const type = 'image/tiff; application=geotiff; profile=cloud-optimized';
const samples = [1000, 2000, 3000, -9999];

function tiff() {
  const data = {
    kind: 'raster', crs: 'EPSG:4326', width: 2, height: 2,
    grid: { west: bounds[0], north: bounds[3], pixelLng: 0.01, pixelLat: 0.01 },
    bands: [{ name: 'values' }, { name: 'other' }],
    read: index => Float64Array.from(index ? [10, 20, 30, -9999] : samples),
  };
  const out = makeGisExport().write(data, { format: 'geotiff', bands: [0, 1], dataType: 'float64' });
  assert.equal(out.ok, true, JSON.stringify(out));
  return out.bytes;
}

function range(bytes, headers) {
  const match = /^bytes=(\d+)-(\d+)$/.exec(new Headers(headers).get('Range'));
  if (!match) return new Response(bytes, { headers: { 'Content-Type': type } });
  const start = Number(match[1]), end = Math.min(Number(match[2]), bytes.length - 1);
  return new Response(bytes.slice(start, end + 1), {
    status: 206, headers: { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${bytes.length}` },
  });
}

test('catalogue and URL acquisitions preserve measured values, timestamps and the requested resolution', async (t) => {
  const g = await loadGis();
  const bytes = tiff();
  const observation = '2025-05-01T00:00:00Z';
  let metadata;
  t.mock.method(globalThis, 'fetch', async (address, init) => {
    if (String(address) === assetUrl) return range(bytes, init?.headers);
    if (String(address) === endpoint) return Response.json({
      type: 'FeatureCollection', features: [{
        type: 'Feature', id: 'scene-1', collection: 'surface', bbox: bounds,
        geometry: { type: 'Point', coordinates: [130.01, 32.01] },
        properties: { datetime: observation },
        links: [{ rel: 'self', href: itemUrl }],
        assets: { measurement: { href: 'samples.tif', type, ...metadata } },
      }], links: [],
    });
    if (String(address) === 'https://geo.example/stac/collections/surface') return Response.json({ id: 'surface' });
    throw new Error('unexpected request ' + address);
  });
  await g.atlas.remote({ action: 'add', id: 'sensor-catalog', kind: 'stac', url: 'https://geo.example/stac' });
  const window = { bounds, width: 2, height: 2 };
  for (const [format, bands] of [
    ['raster:bands', [{ scale: 0.1, offset: -100, nodata: -9999, unit: 'm' }, { scale: 2, offset: 1, nodata: -9999, unit: 'K' }]],
    ['bands', [{ 'raster:scale': 0.1, 'raster:offset': -100, nodata: -9999, unit: 'm' }, { 'raster:scale': 2, 'raster:offset': 1, nodata: -9999, unit: 'K' }]],
  ]) {
    metadata = { [format]: bands };
    const r = await g.atlas.remote({ action: 'acquire', ref: 'sensor-catalog/surface', ...window, band: { index: 0 } });
    assert.equal(r.ok, true, JSON.stringify(r.detail));
    assert.equal(r.state.analysis, 'ready-partial');
    assert.equal(r.parts[0].validPixelFraction, 0.75);
    assert.equal(r.parts[0].readResolution.meets, true);
    const grid = g.data.get(r.datasets[0]);
    assert.deepEqual(Array.from(grid.read(0)), [0, 100, 200, NaN]);
    assert.equal(grid.bands[0].unit, 'm');
    assert.equal(grid.bands[0].rawNodata, -9999);
    assert.equal(grid.bands[0].scaleApplied, true);
    assert.equal(grid.provenance.inspection.facts.finite, 3);
    const results = await g.atlas.run({ inputs: ['stac:' + endpoint], acquire: { method: 'POST' } });
    assert.equal(results.ok, true, JSON.stringify(results.detail));
    assert.equal(results.dataset.time.kind, 'instant');
    const item = g.data.get(results.dataset.id).features()[0];
    assert.equal(item.properties['asset:measurement'], assetUrl);
    const second = await g.atlas.run({ inputs: ['url:' + assetUrl], kind: 'raster', acquire: {
      ...window, band: { index: 1 }, assetSource: { dataset: results.dataset.id, item: 'scene-1', key: 'measurement' },
    } });
    assert.equal(second.ok, true, JSON.stringify(second.detail));
    assert.deepEqual(Array.from(g.data.get(second.dataset.id).read(0)), [21, 41, 61, NaN]);
    assert.equal(second.dataset.bands[0].unit, 'K');
  }
});

test('a failed OGC retry gets its own verdict and cancellation prevents late publication', async (t) => {
  const g = await loadGis();
  const id = 'feature-catalog';
  const args = { action: 'acquire', ref: id + '/ports', bounds };
  let stage = 'success', sawSignal, calls = 0;
  let release, started;
  const pending = new Promise(res => { release = res; });
  const reading = new Promise(res => { started = res; });
  const rows = { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'p1',
    geometry: { type: 'Point', coordinates: [130.01, 32.01] }, properties: { name: 'Bay' } }] };
  t.mock.method(globalThis, 'fetch', async (address, init) => {
    calls++;
    if (new URL(address).pathname.endsWith('/ports')) return Response.json({ id: 'ports' });
    if (stage === 'failure') return new Response('', { status: 503 });
    if (stage === 'cancel') { sawSignal = init.signal; started(); await pending; }
    return Response.json(rows);
  });
  await g.atlas.remote({ action: 'add', id, kind: 'ogc-features', url: 'https://ports.example/ogc' });
  const first = await g.atlas.remote(args);
  assert.equal(first.state.analysis, 'ready');
  assert.equal(first.datasetsCreated.length, 1);
  stage = 'failure';
  const failed = await g.atlas.remote(args);
  assert.equal(failed.state.analysis, 'not-ready');
  assert.equal(failed.state.stages.fetched.why, 'http-status');
  assert.deepEqual(failed.datasets, []);
  assert.notEqual(failed.state.attempt.id, first.state.attempt.id);
  const before = g.data.list().length;
  stage = 'cancel';
  const ctl = new AbortController();
  const result = g.atlas.remote(args, { signal: ctl.signal });
  await reading;
  ctl.abort();
  release();
  assert.equal((await result).why, 'cancelled');
  assert.equal(sawSignal, ctl.signal);
  assert.equal(g.data.list().length, before);
  const lastCalls = calls;
  assert.equal((await g.atlas.remote(args, { signal: ctl.signal })).why, 'cancelled');
  assert.equal(calls, lastCalls);
});

test('an interrupted paged acquisition resumes from the held page without publishing during cancellation', async (t) => {
  const g = await loadGis();
  const ref = 'ogc:https://shore.example/collections/observations';
  const calls = [];
  let start, release;
  const started = new Promise(resolve => { start = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  t.mock.method(globalThis, 'fetch', async address => {
    const second = new URL(address).searchParams.get('page') === '2';
    calls.push(second ? 2 : 1);
    if (second && calls.length === 2) { start(); await held; }
    return Response.json({ type: 'FeatureCollection', numberMatched: 2,
      features: [{ type: 'Feature', id: second ? 'b' : 'a', geometry: { type: 'Point', coordinates: [130.01, 32.01] }, properties: { water: second ? 2 : 1 } }],
      links: second ? [] : [{ rel: 'next', href: '?page=2' }],
    });
  });
  const ctl = new AbortController();
  const registered = g.data.list().length;
  const stopped = g.atlas.run({ inputs: [ref], acquire: { bounds, limit: 2 } }, { signal: ctl.signal });
  await started;
  ctl.abort();
  release();
  const interrupted = await stopped;
  assert.equal(interrupted.why, 'cancelled');
  assert.equal(interrupted.detail.resume.rows, 1);
  assert.equal(g.data.list().length, registered);
  const cursor = interrupted.detail.resume.cursor;
  const changed = await g.atlas.run({ inputs: [ref], acquire: { cursor, limit: 5 } });
  assert.equal(changed.why, 'cursor-not-recognised');
  const resumed = await g.atlas.run({ inputs: [ref], acquire: { cursor } });
  assert.equal(resumed.ok, true, JSON.stringify(resumed.detail));
  assert.deepEqual(calls, [1, 2, 2]);
  assert.equal(resumed.dataset.coverage.completeness, 'all');
  assert.deepEqual(g.data.get(resumed.dataset.id).features().map(f => f.properties.water), [1, 2]);
  assert.equal((await g.atlas.run({ inputs: [ref], acquire: { cursor } })).why, 'cursor-not-recognised');
});
