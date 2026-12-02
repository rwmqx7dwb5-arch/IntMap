import { test } from 'node:test';
import assert from 'node:assert/strict';
import capabilities from '../js/atlas-cap-geo.js';
import { makeGisCog } from '../js/gis-cog.js';
import { makeGisCrs } from '../js/gis-crs.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeGisExport } from '../js/gis-export.js';
import { makeGisExpr } from '../js/gis-expr.js';
import { makeGisFetch, CHUNK_BYTES } from '../js/gis-fetch.js';
import { makeGisGeotiff } from '../js/gis-geotiff.js';
import { makeGisOgcApi } from '../js/gis-ogcapi.js';
import { makeGisOps } from '../js/gis-ops.js';
import { makeChunkStore, memoryBackend } from '../js/gis-packed.js';
import { makeGisRaster } from '../js/gis-raster.js';
import { makeGisWarp } from '../js/gis-warp.js';
import { latticeFor, makeImageryChange } from '../js/imagery-change-io.js';
import { classTransitions, pairedChange, reflectanceOf } from '../js/imagery-change.js';
import { installWindow } from './helpers/geo-shared.mjs';

const annualBounds = [8, 46, 8.01, 46.01];
const annual = { bounds: annualBounds, before: '2019', after: '2022', pixelM: 100 };
const label = { item_assets: { data: { 'file:values': [{ values: [1], summary: 'forest' }, { values: [2], summary: 'grass' }] } } };
const scene = year => ({ id: String(year), bbox: annualBounds, properties: { datetime: year + '-07-01' },
  assets: { data: { href: 'https://fixture.example/' + year + '.tiff' } } });
const filledRasters = async (url, { width, height }) => ({ ok: true, raster: {
  read: () => new Float64Array(width * height).fill(url.includes('2019') ? 1 : 2),
} });

test('annual pixels on a later STAC page are recovered and continuation merges only the original request', async () => {
  let nextCalls = 0, spared = 0;
  const fetch = async (href, init) => {
    const url = new URL(href);
    if (url.pathname.includes('/collections/')) return Response.json(label);
    if (url.pathname.includes('/token/')) return Response.json({ token: 'anonymous' });
    const body = JSON.parse(init.body || '{}');
    if (url.searchParams.has('spared')) { spared++; return new Response(null, { status: 503 }); }
    if (url.searchParams.has('page')) {
      nextCalls++;
      assert.equal(init.method, 'POST');
      assert.equal(new Headers(init.headers).get('x-cursor'), 'second');
      assert.equal(body.datetime.slice(0, 4), '2019');
      assert.deepEqual(body.collections, ['io-lulc-annual-v02']);
      assert.deepEqual(body.bbox, annualBounds);
      assert.equal(body.token, 'offset');
      return Response.json({ features: [scene(2019)] });
    }
    return body.datetime.startsWith('2019')
      ? Response.json({ features: [scene(2018)], links: [{ rel: 'next', href: '?page=2', method: 'POST', merge: true,
          headers: { 'X-Cursor': 'second' }, body: { token: 'offset' } }] })
      : Response.json({ features: [scene(2022)], links: [{ rel: 'next', href: '?spared=1' }] });
  };
  const paged = await makeImageryChange({ fetch, readWindow: filledRasters }).landcover(annual);
  const firstPage = await makeImageryChange({ readWindow: filledRasters, fetch: async (url, init) => {
    if (!url.endsWith('/search')) return fetch(url, init);
    return Response.json({ features: [scene(Number(JSON.parse(init.body).datetime.slice(0, 4)))] });
  } }).landcover(annual);
  assert.equal(paged.ok, true, JSON.stringify(paged));
  assert.equal(firstPage.ok, true);
  assert.deepEqual(paged.transitions, firstPage.transitions);
  assert.equal(nextCalls, 1);
  assert.equal(spared, 0);
  assert.equal(paged.evidence.quality.search.before[0].state, 'complete');
  assert.equal(paged.evidence.quality.search.after[0].state, 'sufficient');
  assert.match(paged.evidence.quality.search.after[0].next.url, /spared=1/);

  const interrupted = await makeImageryChange({ readWindow: filledRasters, fetch: (url, init) =>
    url.includes('?page=') ? new Response(null, { status: 503 }) : fetch(url, init) }).landcover(annual);
  assert.equal(interrupted.why, 'stac-search-incomplete');
  assert.equal(interrupted.detail.search[0].pages, 1);
  assert.equal(interrupted.detail.search[0].next.body.token, 'offset');
});

test('wrapped OGC bbox uses native CRS84 first and preserves per-side coverage after fallback', async () => {
  const api = makeGisOgcApi(), url = 'https://fixture.example/collections/points';
  const bounds = [179, -34, -178, -31], east = [179, -34, 180, -31], west = [-180, -34, -178, -31];
  const row = (id, x) => ({ type: 'Feature', id, geometry: { type: 'Point', coordinates: [x, -32] } });
  const features = (rows, links = []) => Response.json({ type: 'FeatureCollection', features: rows, links });
  const native = await api.readItems(url, { bounds, fetch(href) {
    assert.equal(new URL(href).searchParams.get('bbox'), bounds.join(','));
    return features([row('east', 179.8), row('west', -178.8)]);
  } });
  assert.deepEqual(native.coverage.served, bounds);
  let failed = true;
  const fetch = href => {
    const params = new URL(href).searchParams, box = params.get('bbox');
    if (params.has('page')) return failed ? new Response(null, { status: 503 }) : features([row('west-2', -178.4)]);
    if (box === bounds.join(',')) return new Response('unsupported bbox', { status: 400 });
    if (box === east.join(',')) return features([row('east', 179.8), row('seam', 180)]);
    assert.equal(box, west.join(','));
    return features([row('west', -178.8), row('seam', -180)], [{ rel: 'next', href: '?page=2' }]);
  };
  const partial = await api.readItems(url, { bounds, limit: 10, fetch });
  assert.equal(partial.ok, true);
  assert.deepEqual(partial.features.map(f => f.id), ['east', 'seam', 'west']);
  assert.equal(partial.coverage.duplicates, 1);
  assert.equal(partial.coverage.completeness, 'partial');
  assert.deepEqual(partial.coverage.parts[0].served, east);
  assert.equal(partial.coverage.parts[1].served, null);
  assert.equal(partial.coverage.parts[1].interruption.detail.status, 503);
  failed = false;
  const resumed = await api.readItems(url, { bounds, limit: 10, cursor: partial.next, fetch });
  assert.deepEqual(resumed.features.map(f => f.id), ['west-2']);
  assert.equal(resumed.next, null);
});

test('every later COG range must match its requested offset, length, whole-file size and strong validator', async () => {
  const url = 'https://fixture.example/large.tiff', total = 200000, prefix = new Uint8Array(65536);
  const result = async (contentRange, size, etag, opts = {}, firstTag = '"v1"') => {
    let calls = 0;
    const response = (body, range, tag) => new Response(body, { status: 206,
      headers: { 'content-range': range, ...(tag ? { etag: tag } : {}) } });
    const r = await makeGisGeotiff().httpSource(url, { ...opts, fetch: () => ++calls === 1
      ? response(prefix, 'bytes 0-65535/' + total, firstTag)
      : response(new Uint8Array(size), contentRange, etag) });
    assert.equal(r.ok, true);
    return r.source.read(65536, 64);
  };
  for (const [range, size] of [['bytes 0-63/200000', 64], ['bytes 65536-65599/200000', 63], ['bytes 65536-65599/200001', 64]]) {
    await assert.rejects(result(range, size, '"v1"'), e => e.detail?.reason === 'content-range');
  }
  const goodRange = 'bytes 65536-65599/200000';
  await assert.rejects(result(goodRange, 64, '"v2"'), e => e.detail?.reason === 'range-version-changed');
  await assert.rejects(result(goodRange, 64, null, {}, 'W/"v1"'), e => e.detail?.reason === 'range-version-unverified');
  assert.equal((await result(goodRange, 64, '"v1"')).length, 64);
  assert.equal((await result(goodRange, 64, null, { assetVersion: 'immutable:42' }, null)).length, 64);
});

test('relay memory and persistent chunks expire together, and immutable versions have distinct cache keys', async () => {
  let tick = 1000, version = 1, reads = 0;
  const url = 'https://fixture.example/sample.tiff';
  const cached = new Map();
  const caches = { open: async () => ({ match: async key => cached.get(key)?.clone(), put: async (key, res) => cached.set(key, res) }) };
  const options = { caches, base: 'https://relay.example/', always: true, now: () => tick, fetch() {
    reads++;
    return new Response(new Uint8Array(128).fill(version), { status: 206,
      headers: { 'content-range': 'bytes 0-127/128', 'x-gis-upstream-etag': '"v' + version + '"' } });
  } };
  const get = async (g, requirements) => {
    const r = await g.fetch(url, { headers: { Range: 'bytes=10-11' } }, requirements);
    return new Uint8Array(await r.arrayBuffer())[0];
  };
  const g = makeGisFetch(options);
  assert.equal(await get(g), 1);
  assert.equal(await get(makeGisFetch(options)), 1);
  assert.equal(reads, 1);
  tick += 48 * 3600 * 1000;
  version = 2;
  assert.equal(await get(g), 2);
  assert.equal(await get(makeGisFetch(options)), 2);
  assert.equal(reads, 2);
  assert.equal(await get(g, { assetVersion: 'v2' }), 2);
  tick += 48 * 3600 * 1000;
  version = 3;
  assert.equal(await get(g, { assetVersion: 'v2' }), 2);
  assert.equal(await get(g, { assetVersion: 'v3' }), 3);
  assert.equal(reads, 4);
});

test('relay refuses to synthesize a range across chunks from different versions', async () => {
  const g = makeGisFetch({ base: 'https://relay.example/', always: true, caches: null, fetch(href) {
    const [from, to] = new URL(href).searchParams.get('range').split('-').map(Number);
    return new Response(new Uint8Array(CHUNK_BYTES), { status: 206, headers: {
      'content-range': 'bytes ' + from + '-' + to + '/' + CHUNK_BYTES * 2, 'x-gis-upstream-etag': from ? '"new"' : '"old"',
    } });
  } });
  await assert.rejects(g.fetch('https://fixture.example/sample.tiff', {
    headers: { Range: 'bytes=' + (CHUNK_BYTES - 1) + '-' + CHUNK_BYTES },
  }), e => e.explained?.relay === 'upstream_range_version_mismatch');
});

function scaledTiff() {
  const grid = { west: 8, north: 47, pixelLng: 1, pixelLat: 1 };
  const raw = makeGisExport().write({ kind: 'raster', width: 4, height: 1, grid, bands: [{ name: 'raw', nodata: 2000 }],
    read: () => Float64Array.of(1000, 2000, 3000, 21000) }, { format: 'geotiff' }).bytes;
  const xml = new TextEncoder().encode('<GDALMetadata><Item name="SCALE" sample="0" role="scale">0.1</Item><Item name="OFFSET" sample="0">-100</Item><Item name="UNITTYPE" sample="0">m</Item></GDALMetadata>\0');
  const file = new Uint8Array(raw.length + xml.length), dv = new DataView(file.buffer);
  file.set(raw);
  file.set(xml, raw.length);
  const ifd = dv.getUint32(4, true), tags = dv.getUint16(ifd, true);
  for (let i = 0; i < tags; i++) {
    const entry = ifd + 2 + i * 12;
    if (dv.getUint16(entry, true) === 42112) {
      dv.setUint32(entry + 4, xml.length, true);
      dv.setUint32(entry + 8, raw.length, true);
    }
  }
  return file;
}

test('resident TIFF and COG apply GDAL conversion once after raw nodata, including a physical value equal to the sentinel', async t => {
  const previous = globalThis.window;
  const w = installWindow();
  t.after(() => { globalThis.window = previous; });
  w.IntMapGisRaster = makeGisRaster();
  const file = scaledTiff(), tiff = makeGisGeotiff(), crs = makeGisCrs(), warp = makeGisWarp();
  const opened = await tiff.read(file);
  assert.equal(opened.ok, true, JSON.stringify(opened));
  assert.deepEqual([...opened.grid.read(0)], [0, NaN, 200, 2000]);
  assert.deepEqual([...((await opened.grid.readRegion({ bands: [0] })).region.valuesByBand[0])], [0, NaN, 200, 2000]);
  assert.deepEqual([...((await opened.grid.readRegion({ rawSamples: true })).region.values)], [1000, NaN, 3000, 21000]);
  const cog = makeGisCog({ crs, warp });
  const r = await cog.readWindow('https://fixture.example/scaled.tiff', {
    bounds: [8, 46, 12, 47], width: 4, height: 1,
    fetch: () => new Response(file, { status: 206, headers: { 'content-range': 'bytes 0-' + (file.length - 1) + '/' + file.length } }),
  });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.raster.bands[0].rawNodata, 2000);
  assert.equal(r.raster.bands[0].unit, 'm');
  assert.equal(r.raster.bands[0].scaleApplied, true);
  const stac = { 'raster:bands': [{ scale: 0.1, offset: -100, nodata: 2000 }] };
  assert.deepEqual([...reflectanceOf(r.raster.read(0), stac, r.band)], [0, NaN, 200, 2000]);
  assert.deepEqual([...reflectanceOf(Float64Array.of(1000, 2000, 3000, 21000), stac)], [0, NaN, 200, 2000]);
});

test('area contributions follow cell latitude while pixel fractions count pixels equally', () => {
  const width = 10, height = 40, grid = { west: 150, north: 70, pixelLng: 1, pixelLat: 1 };
  const opt = { lattice: { width, height, grid } };
  const a = new Float64Array(400).fill(1);
  const b = a.map((v, i) => i < 100 ? 2 : i >= 300 ? 3 : i === 200 ? NaN : v);
  const c = classTransitions(a, b, { 1: 'forest', 2: 'grass', 3: 'built' }, opt);
  const R = 6371.0088, rad = Math.PI / 180;
  const region = (s, n, longitude = 10) => R ** 2 * longitude * rad * (Math.sin(n * rad) - Math.sin(s * rad));
  const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' != ' + expected);
  assert.equal(c.transitions[0].count, c.transitions[1].count);
  close(c.transitions.find(row => row.to === 2).km2, region(60, 70));
  close(c.transitions.find(row => row.to === 3).km2, region(30, 40));
  close(c.coverage.unobservedKm2, region(49, 50, 1));
  close(c.coverage.commonAreaFraction, 1 - region(49, 50, 1) / region(30, 70));
  assert.equal(c.coverage.commonFraction, 399 / 400);
  const numeric = pairedChange(a, a.map((v, i) => i < 100 ? v + 2 : v), opt);
  close(numeric.stats.increaseKm2, region(60, 70));
  assert.equal(numeric.stats.increaseFraction, .25);
});

test('AlphaEarth window reads adjacent intersecting tiles of the requested year on one lattice', async () => {
  const bounds = [12.10, 45, 12.12, 45.01], left = [12.10, 45, 12.11, 45.01], right = [12.11, 45, 12.12, 45.01];
  const row = (year, name, box) => '"POLYGON((0 0,1 0,1 1,0 0))",EPSG:32633,s3://us-west-2.opendata.source.coop/tge-labs/aef/v1/annual/' +
    year + '/' + name + '.tiff,' + year + ',33N,0,0,1,1,' + box.join(',');
  const index = 'header\n' + [row(2018, 'adjacent-year', bounds), row(2019, 'left', left), row(2019, 'right', right)].join('\n') + '\n';
  const read = [];
  const io = makeImageryChange({
    fetch: async (_, init) => {
      if (init.method === 'HEAD') return new Response(null, { headers: { 'content-length': String(index.length) } });
      const [, from, to] = /^bytes=(\d+)-(\d+)$/.exec(init.headers.Range);
      return new Response(index.slice(Number(from), Number(to) + 1), { status: 206,
        headers: { 'content-range': 'bytes ' + from + '-' + to + '/' + index.length } });
    },
    readWindow: async (url, options) => {
      read.push({ url, ...options });
      const component = url.endsWith('/left.tiff') ? 0 : 1;
      return { ok: true, rasters: options.bands.map((_, i) => ({
        read: () => new Float64Array(options.width * options.height).fill(i === component ? 127 : 0),
      })), coverage: { completeness: 'all' } };
    },
  });
  const whole = await io.regionEmbedding(bounds, 2019, { pixelM: 80 });
  const [west, east] = await Promise.all([io.regionEmbedding(left, 2019, { pixelM: 80 }), io.regionEmbedding(right, 2019, { pixelM: 80 })]);
  assert.equal(whole.ok, true, JSON.stringify(whole));
  assert.equal(whole.embedding.coverage, 1);
  assert.equal(west.embedding.coverage, 1);
  assert.equal(east.embedding.coverage, 1);
  const weights = [west.embedding.pixels, east.embedding.pixels], norm = Math.hypot(...weights);
  assert.deepEqual(whole.embedding.vector.slice(0, 2).map(v => +v.toFixed(12)), weights.map(w => +(w / norm).toFixed(12)));
  assert.ok(read.every(result => result.url.includes('/2019/')));
  assert.ok(read.slice(0, 2).every(result => result.width < latticeFor(bounds, 80, 4096).width));
});

test('stopping the Atlas satellite capability during TIFF fetch prevents later fetches and registration', async t => {
  const previousWindow = globalThis.window, previousFetch = globalThis.fetch;
  t.after(() => { globalThis.window = previousWindow; globalThis.fetch = previousFetch; });
  const w = installWindow(), ctrl = new AbortController();
  w.IntMapLazy = { need: async () => {} };
  w.IntMapGisCrs = makeGisCrs();
  w.IntMapGisWarp = makeGisWarp();
  let tiffs = 0, registrations = 0;
  w.IntMapData = { add: () => { registrations++; } };
  globalThis.fetch = async (href, init) => {
    if (href.includes('/collections/')) return Response.json(label);
    if (href.includes('/token/')) {
      assert.equal(init.signal, ctrl.signal);
      return Response.json({ token: 'anonymous' });
    }
    if (href.endsWith('/search')) return Response.json({ features: [scene(Number(JSON.parse(init.body).datetime.slice(0, 4)))] });
    tiffs++;
    assert.equal(init.signal, ctrl.signal);
    ctrl.abort();
    // A late success from a transport which ignores abort must not be committed.
    const file = scaledTiff();
    return new Response(file, { status: 206, headers: { 'content-range': 'bytes 0-' + (file.length - 1) + '/' + file.length } });
  };
  const entry = capabilities.find(cap => cap.row[0] === 'geo.imageChange');
  const K = { R: (ok, html, extra) => ({ ok, html, ...extra }), L: en => en, warn: x => x, esc: x => x };
  const result = await entry.run({ ...annual, kind: 'landcover' }, { signal: ctrl.signal }, K);
  assert.equal(result.meta.code, 'CANCELLED');
  assert.equal(tiffs, 1);
  assert.equal(registrations, 0);
});

test('a spill-backed computation and both exports preserve the ordinary ordered rows', async t => {
  const previousWindow = globalThis.window, previousScale = globalThis.IntMapGisScale;
  t.after(() => { globalThis.window = previousWindow; globalThis.IntMapGisScale = previousScale; });
  const w = installWindow(), backend = memoryBackend();
  globalThis.IntMapGisScale = { backend, residentBytes: 180, materializeMaxPositions: 30, mapGroupPositions: 15 };
  const data = makeGisDatasets(), ops = makeGisOps(), csv = makeGisExport();
  w.IntMapData = data;
  w.IntMapGisExpr = makeGisExpr();
  const rows = Array.from({ length: 64 }, (_, i) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: [60 + i / 10, -35] },
    properties: i % 3 ? { value: i, name: 'row,' + i } : { name: 'row,' + i },
  }));
  const chunks = makeChunkStore();
  for (let i = 0; i < rows.length; i += 8) { chunks.addFeatures(rows.slice(i, i + 8)); await chunks.settle(); }
  const plain = data.add({ features: rows }), stored = data.add({ chunked: chunks });
  assert.ok(stored.spilled() > 0);
  assert.throws(() => stored.features(), /too-large-to-materialize/);
  const compute = input => ops.run({ op: 'compute', inputs: [input.id], params: { outName: 'doubled', expr: 'value * 2' } });
  const a = await compute(plain), b = await compute(stored);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.ok(b.dataset.spilled() > 0);
  const restored = [];
  for await (const batch of b.dataset.chunksAsync()) restored.push(...batch);
  assert.deepEqual(restored, a.dataset.features());
  for (const format of ['csv', 'geojson']) {
    const aOut = csv.write(a.dataset, { format, pretty: false, bom: true });
    const bOut = await csv.writeAsync(b.dataset, { format, pretty: false, bom: true });
    assert.equal(bOut.ok, true, JSON.stringify(bOut));
    if (format === 'csv') {
      const bytes = new Uint8Array(await bOut.bytes.arrayBuffer());
      assert.deepEqual(bytes, new TextEncoder().encode(aOut.text));
      assert.deepEqual(bOut.stated, aOut.stated);
    } else {
      assert.deepEqual(JSON.parse(await bOut.bytes.text()).features, JSON.parse(aOut.text).features);
    }
  }
  await stored.release();
  await b.dataset.release();
  assert.equal(backend.size(), 0);
});
