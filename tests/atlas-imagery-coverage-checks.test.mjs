import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeGisCog } from '../js/gis-cog.js';
import { makeGisCrs } from '../js/gis-crs.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeGisExport } from '../js/gis-export.js';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisGeotiff } from '../js/gis-geotiff.js';
import { makeGisProject } from '../js/gis-project.js';
import { makeGisRaster } from '../js/gis-raster.js';
import { makeGisWarp } from '../js/gis-warp.js';
import { classTransitions, pairedChange, pixelAreaKm2 } from '../js/imagery-change.js';
import { imageChangeRun } from '../js/imagery-change-atlas.js';
import { latticeFor, makeImageryChange } from '../js/imagery-change-io.js';
import { installWindow } from './helpers/geo-shared.mjs';

/* Only the database calls exercised by GIS project save/load. IndexedDB clones
   typed samples, including NaN; a JSON-backed mock would turn them into objects. */
function rasterIdb() {
  const stored = new Map();
  const requestOf = value => {
    const request = { result: value };
    queueMicrotask(() => request.onsuccess?.({ target: request }));
    return request;
  };
  const store = {
    put: value => requestOf(stored.set(value.id, structuredClone(value))),
    get: id => requestOf(structuredClone(stored.get(id))),
  };
  return { open: () => requestOf({
    objectStoreNames: { contains: () => true },
    transaction() {
      const tx = { objectStore: () => store };
      setTimeout(() => tx.oncomplete?.(), 0);
      return tx;
    },
    close() {},
  }) };
}

function boot(t) {
  const previous = globalThis.window;
  t.after(() => { globalThis.window = previous; });
  const w = installWindow();
  w.IntMapGisCrs = makeGisCrs();
  w.IntMapGisRaster = makeGisRaster();
  w.IntMapGisWarp = makeGisWarp();
  w.IntMapGisGeometry = makeGisGeometry();
  w.IntMapData = makeGisDatasets();
  return w;
}

function tiffOf(width, height, grid, cells) {
  const result = makeGisExport().write({
    kind: 'raster', width, height, grid, bands: cells.map((_, i) => ({ name: String(i + 1) })),
    read: (band) => cells[band],
  }, { format: 'geotiff' });
  assert.equal(result.ok, true, JSON.stringify(result.why));
  return result.bytes;
}

function byteRange(bytes, init) {
  const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(init.headers.Range);
  const from = Number(start), to = Math.min(Number(end), bytes.length - 1);
  return new Response(bytes.slice(from, to + 1), {
    status: 206, headers: { 'content-range': 'bytes ' + from + '-' + to + '/' + bytes.length },
  });
}

test('a same-sized shifted window has the same lattice and pixel area across 180°', () => {
  const ordinary = latticeFor([25, -.01, 25.02, .01], 20);
  const wrapped = latticeFor([179.99, -.01, -179.99, .01], 20);
  const continuous = latticeFor([-180.01, -.01, -179.99, .01], 20);
  for (const lat of [wrapped, continuous]) {
    assert.equal(lat.width, ordinary.width);
    assert.equal(lat.height, ordinary.height);
    assert.ok(Math.abs(lat.pixelKm2 - ordinary.pixelKm2) < 1e-12);
    assert.ok(lat.grid.pixelLng > 0);
  }
  assert.ok(pixelAreaKm2([179.99, -.01, -179.99, .01], 111, 111) > 0);
  assert.equal(latticeFor([0, 1, 1, 0], 20), null);
});

test('COG reads every requested band across 180° and normalizes a one-cell window', async t => {
  const w = boot(t), width = 720, height = 2, grid = { west: -180, north: 1, pixelLng: .5, pixelLat: 1 };
  const cells = [Float32Array.from({ length: width * height }, (_, i) => i % width)];
  cells.push(cells[0].map(v => v + 10000));
  const bytes = tiffOf(width, height, grid, cells);
  const cog = makeGisCog({ warp: w.IntMapGisWarp, crs: w.IntMapGisCrs });
  const fetch = (_, init) => byteRange(bytes, init);
  const across = await cog.readWindow('https://fixture.example/tiles.tif', {
    bounds: [179, -1, -179, 1], width: 4, height, bands: [0, 1], fetch,
  });
  assert.equal(across.ok, true, JSON.stringify(across));
  assert.deepEqual(across.coverage.acrossAntimeridian.halves, ['read', 'read']);
  assert.deepEqual(across.raster.grid, { west: 179, north: 1, pixelLng: .5, pixelLat: 1 });
  assert.deepEqual([...across.rasters[0].read(0)], [718, 719, 0, 1, 718, 719, 0, 1]);
  assert.deepEqual([...across.rasters[1].read(0)], [10718, 10719, 10000, 10001, 10718, 10719, 10000, 10001]);
  const one = await cog.readWindow('https://fixture.example/tiles.tif', {
    bounds: [179.9, 0, -179.6, 1], width: 1, height: 1, fetch,
  });
  assert.equal(one.ok, true, JSON.stringify(one));
  assert.equal(one.raster.grid.west, 179.9);
  assert.deepEqual([...one.raster.read(0)], [0]);
  assert.deepEqual(one.coverage.acrossAntimeridian.halves, ['no-cell-centre', 'read']);
});

test('MAD zero distinguishes a uniform shift, a rare shift, and missing values', () => {
  const before = new Float64Array(1000).fill(3);
  const uniform = pairedChange(before, before.map(v => v + .25));
  assert.equal(uniform.stats.mad, 0);
  assert.equal(uniform.stats.measuredIncrease, 1000);
  assert.equal(uniform.stats.increase, 0);
  assert.equal(uniform.direction[500], 1);
  const sparse = pairedChange(before, before.map((v, i) => i < 3 ? v + .25 : i < 10 ? v - .5 : i === 10 ? NaN : v));
  assert.equal(sparse.stats.mad, 0);
  assert.equal(sparse.stats.increase, 3);
  assert.equal(sparse.stats.decrease, 7);
  assert.equal(sparse.stats.measuredUnchanged, 989);
  assert.deepEqual([...sparse.flag.subarray(8, 12)], [-1, -1, NaN, 0]);
  assert.deepEqual([...sparse.mask.subarray(8, 12)], [3, 3, 1, 3]);
});

test('an optical acquisition reports jointly observed pixels separately from scene cloud', async () => {
  const searched = [];
  const item = (role, day) => ({
    id: role, bbox: [179.97, -.05, -179.97, .05],
    properties: { datetime: day + 'T12:00:00Z', 'eo:cloud_cover': 2, 'grid:code': 'test' },
    assets: Object.fromEntries(['scl', 'nir', 'red'].map(key => [key, { href: 'https://imagery.example/' + role + '/' + key, 'raster:bands': [{ scale: .001 }] }])),
  });
  const io = makeImageryChange({
    fetch: async (_, request) => {
      const query = JSON.parse(request.body);
      searched.push(query.bbox);
      const scene = query.datetime.startsWith('2024') ? item('before', '2024-10-05') : item('after', '2025-10-05');
      return Response.json({ features: [scene] });
    },
    readWindow: async (url, opts) => {
      const n = opts.width * opts.height, values = new Float32Array(n);
      if (url.endsWith('/scl')) {
        values.fill(4);
        if (url.includes('/before/')) values.fill(9, 0, n / 5);
        else values.fill(9, 4 * n / 5);
      } else values.fill(url.endsWith('/nir') ? 600 : 200);
      return { ok: true, raster: { read: () => values }, coverage: { completeness: 'all' } };
    },
  });
  const result = await io.optical({ bounds: [179.99, -.01, -179.99, .01], before: '2024-10-05', after: '2025-10-05', pixelM: 40 });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(searched.length, 4);
  assert.equal(searched.filter(b => b[2] === 180).length, 2);
  assert.equal(searched.filter(b => b[0] === -180).length, 2);
  assert.ok(searched.every(b => b[2] > b[0] && b[2] - b[0] < .02));
  const coverage = result.evidence.quality.coverage;
  assert.equal(coverage.completeness, 'partial');
  for (const f of [coverage.beforeFraction, coverage.afterFraction]) assert.ok(Math.abs(f - .8) < .001);
  assert.ok(Math.abs(coverage.commonFraction - .6) < .001);
  assert.equal(result.evidence.scenes[0].cloudCover, 2);
  assert.equal(result.evidence.quality.evaluatedPairs, 1);
});

test('land-cover NoData survives Atlas dispatch, GIS zonal, GeoTIFF and project reopen', async t => {
  const w = boot(t), previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  const idb = globalThis.indexedDB;
  globalThis.indexedDB = rasterIdb();
  t.after(() => { globalThis.indexedDB = idb; });
  w.IntMapLazy = { need: async () => {} };
  const grid = { west: 16, north: .01, pixelLng: .001, pixelLat: .001 }, bounds = [16, 0, 16.01, .01];
  const before = new Float32Array(100).fill(1);
  const after = before.map((_, i) => i < 30 ? 0 : i < 40 ? 2 : 1);
  before.fill(0, 90);
  const dates = { before: 2019, after: 2022 };
  const adjacentYear = tiffOf(10, 10, grid, [new Float32Array(100).fill(2)]);
  const byYear = {
    [dates.before]: tiffOf(10, 10, grid, [before]),
    [dates.after]: tiffOf(10, 10, grid, [after]),
    [dates.before - 1]: adjacentYear,
    [dates.after - 1]: adjacentYear,
  };
  const readYears = new Set();
  const annualItem = (year, properties) => ({ id: String(year), bbox: bounds, properties,
    assets: { data: { href: 'https://imagery.example/' + year } } });
  const known = { 1: 'forest', 2: 'built' };
  const measured = classTransitions(before, after, known);
  assert.equal(measured.usable, 60);
  const metadata = { item_assets: { data: { 'file:values': Object.entries(known).map(([n, summary]) => ({ values: [Number(n)], summary })) } } };
  globalThis.fetch = async (ref, init) => {
    const url = String(ref);
    if (url.endsWith('/search')) {
      const year = Number(JSON.parse(init.body).datetime.slice(0, 4));
      const edition = y => ({ datetime: null, start_datetime: y + '-01-01T00:00:00Z', end_datetime: (y + 1) + '-01-01T00:00:00Z' });
      return Response.json({ features: [
        annualItem(year, year === dates.before ? edition(year) : { datetime: year + '-12-31T00:00:00Z' }),
        annualItem(year - 1, edition(year - 1)),
      ] });
    }
    if (url.includes('/token/')) return Response.json({ token: 'sig=fixture' });
    if (url.includes('/collections/')) return Response.json(metadata);
    const year = Number(new URL(url).pathname.slice(1));
    readYears.add(year);
    return byteRange(byYear[year], init);
  };
  const K = { R: (ok, h, r) => ({ ok, h, ...r }), esc: String, warn: String, L: en => en };
  const compared = await imageChangeRun({ kind: 'landcover', bounds, pixelM: 111, ...dates }, K);
  assert.equal(compared.ok, true, JSON.stringify(compared));
  assert.deepEqual([...readYears], [dates.before, dates.after], 'only COGs published for the requested years may supply pixels');
  assert.equal(compared.meta.userGoalSatisfied, false);
  assert.equal(compared.meta.code, 'PARTIAL');
  const { dataset, coverageMap, quality } = compared.meta.imageChange;
  assert.equal(quality.coverage.commonFraction, .6);
  assert.equal(quality.coverage.unobserved, 40);
  assert.equal(coverageMap.band, 1);
  assert.deepEqual(coverageMap.spec, { mode: 'categorical', values: [0, 1, 2, 3] });
  const result = w.IntMapData.get(dataset);
  assert.deepEqual([...result.read(0)], [...measured.flag]);
  assert.deepEqual([...result.read(1)], [...measured.mask]);
  const zone = { type: 'Polygon', coordinates: [[ [16,0], [16.01,0], [16.01,.01], [16,.01], [16,0] ]] };
  const picked = (band, row) => w.IntMapGisRaster.sample(result, band, 16.0005, .01 - (row + .5) * .001);
  assert.equal(picked(0, 0).nodata, true);
  assert.equal(picked(1, 0).value, 1);
  assert.equal(picked(0, 3).value, 1);
  assert.equal(picked(0, 4).value, 0);
  const z = w.IntMapGisRaster.zonal(result, 0, zone);
  assert.equal(z.ok, true);
  assert.equal(z.count, 60);
  assert.equal(z.nodataCount, 40);
  assert.ok(Math.abs(z.mean - 10 / 60) < 1e-9);

  const encoded = makeGisExport().write(result, { format: 'geotiff', bands: [0, 1] });
  assert.equal(encoded.ok, true, JSON.stringify(encoded.why));
  const reopened = await makeGisGeotiff().read(encoded.bytes);
  assert.equal(reopened.ok, true, JSON.stringify(reopened.why));
  assert.deepEqual([...reopened.grid.read(0)], [...measured.flag]);
  assert.deepEqual([...reopened.grid.read(1)], [...measured.mask]);

  const project = makeGisProject();
  const saved = await project.save('coverage');
  assert.equal(saved.ok, true, JSON.stringify(saved));
  w.IntMapData = makeGisDatasets();
  const loaded = await project.load(saved.id);
  assert.equal(loaded.restored, 1, JSON.stringify(loaded));
  const restored = w.IntMapData.get(dataset);
  assert.deepEqual([...restored.read(0)], [...measured.flag]);
  assert.deepEqual([...restored.read(1)], [...measured.mask]);
});
