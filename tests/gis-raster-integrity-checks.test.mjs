import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rasterFingerprint, rasterParts, restoreRaster } from '../js/gis-recovery.js';
import { GEO_IMPORT } from '../js/geo-import.js';
import { makeGisExport } from '../js/gis-export.js';
import { makeGisGeotiff } from '../js/gis-geotiff.js';
import { makeGisRaster } from '../js/gis-raster.js';
import { makeGisWarp } from '../js/gis-warp.js';
import { makeGisCrs } from '../js/gis-crs.js';
import { stacRasterBands } from '../js/gis-http.js';
import { makeGisCog } from '../js/gis-cog.js';

// GDAL 3.12.2 GTiff with GDAL_TIFF_INTERNAL_MASK=YES, four 1° cells per side,
// NoData=65535, internal mask at (1,1), and a 2× average overview.
const bytes = readFileSync(new URL('./fixtures/gis-internal-mask.tif', import.meta.url));

test('GDAL-escaped band metadata retains the declared quality meanings', async () => {
  const file = readFileSync(new URL('./fixtures/gis-gdal-quality-height.tif', import.meta.url));
  const { cog } = rasterModules();
  const r = await cog.readWindow('https://example.org/gdal-metadata.tif', { fetch: rangeServer(file),
    bounds: [130, 39.98, 130.02, 40], width: 2, height: 2, quality: {
      band: 1, rules: [0, 1, 2].map(offset => ({ offset, length: 1, acceptedValues: [0] })),
    } });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([...r.raster.read(0)], [10, NaN, NaN, NaN]);
  assert.deepEqual(r.coverage.quality.rules.map(rule => rule.meaning?.name), ['cloud', 'saturation', 'defect']);
  assert.equal(r.coverage.quality.classificationSource, 'geotiff');
  assert.equal(r.band.verticalReference.crsCode, 5773);
});

test('resident and ranged TIFF reads combine the internal mask with numeric NoData', async () => {
  const reader = makeGisGeotiff();
  const opened = await reader.read(bytes);
  assert.equal(opened.ok, true);
  const { grid } = opened;
  assert.deepEqual(Array.from(grid.read(0)).filter(Number.isFinite), [10, 20, 1, 1, 30, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  assert.equal(grid.overviews, 1);
  const ranged = await reader.readSource({ size: bytes.length, async read(at, len) { return bytes.subarray(at, at + len); } });
  assert.equal(ranged.ok, true);
  const result = await ranged.grid.readRegion({ x: 1, y: 0, width: 2, height: 2 });
  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(result.region.values), [20, 1, NaN, 1]);
});

function rasterModules() {
  const w = globalThis.window = {};
  new Function('window', readFileSync(new URL('../js/geodesy.js', import.meta.url), 'utf8'))(w);
  w.IntMapGisRaster = makeGisRaster();
  const warp = w.IntMapGisWarp = makeGisWarp();
  const crs = w.IntMapGisCrs = makeGisCrs();
  const geotiff = makeGisGeotiff();
  return { w, geotiff, warp, cog: makeGisCog({ geotiff, warp, crs }) };
}

function rangeServer(file) {
  return async (_url, { headers }) => {
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const from = Number(start), to = Math.min(Number(end), file.length - 1);
    return new Response(file.subarray(from, to + 1), { status: 206, headers: {
      'content-range': 'bytes ' + from + '-' + to + '/' + file.length, etag: '"fixture-v1"',
    } });
  };
}

test('COG sum uses full-resolution values even when a smaller average overview fits', async () => {
  const { cog } = rasterModules();
  const fetch = rangeServer(bytes);
  const result = await cog.readWindow('https://example.org/gdal-mask.tif', { bounds: [0, 0, 4, 4],
    width: 2, height: 2, method: 'sum', band: { quantity: { kind: 'count', space: 'total' } }, fetch });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.coverage.resolution.level, 0);
  const values = Array.from(result.raster.read(0));
  assert.ok(values.every((v, i) => Math.abs(v - [60, 4, 4, 3][i]) < 1e-8), String(values));
});


test('a local TIFF above the import size limit is opened and read through Blob ranges', async () => {
  let transferred = 0;
  const file = {
    size: 1024 ** 3, name: 'grid.bin',
    async arrayBuffer() { throw new Error('cannot read the file whole'); },
    slice(start, end) {
      transferred += end - start;
      assert.ok(end - start < 2 ** 20);
      const part = new Uint8Array(end - start);
      part.set(bytes.subarray(start, end));
      return new Blob([part]);
    },
  };
  const result = await GEO_IMPORT.readGeoFile(file);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.grid.source.ranged, true);
  const { region } = await result.grid.readRegion({ x: 1, y: 1, width: 2, height: 1 });
  assert.deepEqual(Array.from(region.values), [NaN, 1]);
  assert.ok(transferred < 2 ** 20);
});

test('exported quantity, vertical reference, and attribution survive COG acquisition', async () => {
  const { geotiff, cog } = rasterModules();
  const width = 514, height = 514;
  const quantity = { kind: 'count', space: 'total', time: 'instant' };
  const verticalReference = { crsCode: 5773 };
  const grid = { kind: 'raster', id: 'fixture', width, height, crs: 'EPSG:4326',
    grid: { west: 0, north: 4, pixelLng: 1 / 128, pixelLat: 1 / 128 },
    bands: [{ name: '人数', unit: 'person', quantity, verticalReference }],
    provenance: { attribution: 'A & B', raw: { source: '資料' } },
    read: () => new Uint16Array(width * height).fill(1) };
  const file = makeGisExport().write(grid, { format: 'cog', dataType: 'uint16' });
  assert.equal(file.ok, true, JSON.stringify(file));
  const opened = await geotiff.read(file.bytes);
  assert.ok(opened.grid.overviews > 0);
  assert.equal(opened.grid.bands[0].name, '人数');
  assert.deepEqual(opened.grid.bands[0].quantity, quantity);
  assert.deepEqual(opened.grid.bands[0].verticalReference, verticalReference);
  const window = await cog.readWindow('https://example.org/quantity.tif', { bounds: [0, 4 - height / 128, width / 128, 4],
    width: width / 2, height: height / 2, method: 'sum', fetch: rangeServer(file.bytes) });
  assert.equal(window.ok, true, JSON.stringify(window));
  assert.equal(window.coverage.memory.sourceHeld, 'window');
  assert.equal(window.coverage.resolution.level, 0);
  assert.equal(window.source.fileProvenance.attribution, 'A & B');
  assert.deepEqual(window.source.fileProvenance.raw.raw, { source: '資料' });
  assert.deepEqual(window.raster.bands[0].quantity, quantity);
  const sum = window.raster.read(0).reduce((sum, n) => sum + n, 0);
  assert.ok(Math.abs(sum - width * height) < 1e-6, String(sum));
});

test('explicit quality codes filter raw samples before areal resampling', async () => {
  const { cog } = rasterModules();
  const grid = { kind: 'raster', width: 2, height: 2, crs: 'EPSG:4326',
    grid: { west: 0, north: 2, pixelLng: 1, pixelLat: 1 },
    bands: [{ name: 'value' }, { name: 'quality' }],
    read: i => i ? [1, 2, 1, 2] : [20, 900, 30, 999] };
  const file = makeGisExport().write(grid, { format: 'geotiff' });
  const result = await cog.readWindow('https://example.org/qa.tif', { bounds: [0, 0, 2, 2],
    width: 1, height: 1, method: 'sum', quality: { band: 1, acceptedValues: [1] }, fetch: rangeServer(file.bytes) });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.coverage.quality.status, 'applied');
  assert.ok(Math.abs(result.raster.read(0)[0] - 50) < 1e-8);
});


test('stored raster regions read only intersecting parts and preserve missing samples', async () => {
  const parts = [
    new Blob([Float64Array.of(10, 11, 12, 13)]),
    new Blob([Float64Array.of(20, NaN, 22, 23)]),
    new Blob([Float64Array.of(30, 31, 32, 33)]),
  ];
  const reads = [];
  const source = { width: 4, height: 3, bands: [{name: 'v'}] };
  const raster = restoreRaster([{type: 'Float64Array', partCells: 4, refs: [{id: 0}, {id: 1}, {id: 2}]}], source, {
    get: async ({id}) => { reads.push(id); return parts[id]; },
  });
  const result = await raster.readRegion({x: 1, y: 1, width: 2, height: 2});
  assert.deepEqual(Array.from(result.region.values), [NaN, 22, 31, 32]);
  assert.deepEqual(reads, [1, 2]);
  assert.equal(raster.read(0), null, 'a region may be loaded without materializing the band');
  const preview = await raster.readPreview(0, 2, 2);
  assert.equal(preview.stats[0].nodataCount, 1);
  assert.equal(raster.read(0), null);
  const saved = [];
  const manifest = await rasterParts({...source, ...raster, loadBand() { throw new Error('must save by windows'); }},
    async blob => { saved.push(blob); return {id: saved.length - 1}; });
  const fingerprint = await rasterFingerprint(manifest, source);
  const reopened = restoreRaster(manifest, {...source, rasterFingerprint:fingerprint}, {get: async ({id}) => saved[id]});
  assert.equal(fingerprint.algorithm, 'sha256/raster-parts-v1');
  assert.match(fingerprint.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(reopened.recoveryFingerprint, fingerprint);
  assert.deepEqual(Array.from(await reopened.loadBand()), [10, 11, 12, 13, 20, NaN, 22, 23, 30, 31, 32, 33]);
});

test('windowed warp does not decode a whole source band and matches resident interpolation', async () => {
  const { warp, geotiff } = rasterModules();
  const opened = await geotiff.read(bytes);
  const observed = [];
  const range = { ...opened.grid, read() { throw new Error('whole-band read'); },
    readRegion(opts) { observed.push([opts.x, opts.y, opts.width, opts.height]); return opened.grid.readRegion(opts); } };
  for (const method of ['nearest', 'bilinear', 'cubic', 'sum']) {
    const target = {west: 0.25, north: 3.75, pixelLng: 0.5, pixelLat: 0.5, width: 5, height: 6};
    const expected = await warp.resample(opened.grid, target, {method});
    const actual = await warp.resample(range, target, {method, windowSource: true, budgetBytes: 32});
    assert.equal(actual.ok, true, JSON.stringify(actual));
    assert.equal(expected.ok, true);
    assert.deepEqual(actual.grid.read(0), expected.grid.read(0), method);
    assert.equal(actual.report.memory.sourceHeld, 'window');
  }
  assert.ok(observed.some(([, , width, height]) => width * height < 16));
});


test('large north-up TIFF registration retains windows and leaves the full band unloaded', async () => {
  const {geotiff, warp} = rasterModules();
  const opened = await geotiff.readSource({size: bytes.length, async read(at, len) { return bytes.subarray(at, at + len); }});
  assert.equal(opened.ok, true);
  const dataset = warp.retainNorthUp(opened.grid, 'EPSG:4326');
  assert.ok(dataset);
  assert.equal(dataset.read(), null);
  const before = await dataset.readRegion({x: 0, y: 1, width: 2, height: 1});
  assert.deepEqual(Array.from(before.region.values), [30, NaN]);
  const preview = await dataset.readPreview(0, 2, 2);
  assert.equal(preview.ok, true, JSON.stringify(preview));
  assert.equal(preview.values.length, 4);
  assert.equal(dataset.read(), null);
  assert.equal((await dataset.loadBand()).length, 16);
});


test('STAC-declared cloud, saturation, and defect flags reach the applied quality evidence', async () => {
  const {cog} = rasterModules();
  const grid = {kind:'raster', width:2, height:2, crs:'EPSG:4326',
    grid:{west:0,north:2,pixelLng:1,pixelLat:1}, bands:[{name:'value'}, {name:'QA'}],
    read:i => i ? [0,1,2,4] : [20,900,1000,2000]};
  const file = makeGisExport().write(grid, {format:'geotiff',dataType:'uint16'});
  assert.equal(file.ok, true);
  const declared = ['cloud','saturation','defect'].map((name,offset) => ({
    offset,length:1,name,classes:[{value:0,name:'good'},{value:1,name}],
  }));
  const measurementBands = stacRasterBands({bands:[{name:'value'},{name:'QA','classification:bitfields':declared}]}, {});
  const options = {bounds:[0,0,2,2],width:1,height:1,method:'sum',measurementBands,fetch:rangeServer(file.bytes)};
  const result = await cog.readWindow('https://example.org/stac-bitfields.tif', {...options, quality:{
    band:1, rules:declared.map(({offset,length}) => ({offset,length,acceptedValues:[0]})),
  }});
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.raster.read(0)[0], 20);
  assert.equal(result.coverage.quality.classificationSource, 'stac');
  assert.equal(result.coverage.quality.policySource, 'caller');
  assert.deepEqual(result.coverage.quality.rules.map(rule => rule.meaning.name), ['cloud','saturation','defect']);
  const unassessed = await cog.readWindow('https://example.org/stac-bitfields.tif', options);
  assert.equal(unassessed.coverage.quality.reason, 'pixel-quality-policy-not-stated');
  assert.equal(unassessed.coverage.vertical.status, 'not-stated');
});

test('raster arithmetic diagnoses different stated vertical references and preserves a shared reference on mosaic', () => {
  const {w} = rasterModules();
  const R = w.IntMapGisRaster;
  const spec = code => ({width:2,height:1,grid:{west:0,north:1,pixelLng:1,pixelLat:1},
    bands:[{name:'height',unit:'m',verticalReference:{crsCode:code}}],read:() => Float64Array.of(10,20)});
  const geoid1 = spec(5773), geoid2 = spec(3855);
  for (const result of [R.diff(geoid1, geoid2, 0), R.merge(geoid1, geoid2, 0, {overlap:'mean'})]) {
    assert.equal(result.ok, false);
    assert.equal(result.detail.verdict, 'different-vertical-references');
  }
  const compatible = R.merge(geoid1, spec(5773), 0, {overlap:'mean'});
  assert.equal(compatible.ok, true, JSON.stringify(compatible));
  assert.deepEqual(compatible.raster.bands[0].verticalReference, {crsCode:5773});
});
