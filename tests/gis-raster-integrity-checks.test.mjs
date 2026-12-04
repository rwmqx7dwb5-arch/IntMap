import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeGisGeotiff } from '../js/gis-geotiff.js';
import { makeGisRaster } from '../js/gis-raster.js';
import { makeGisWarp } from '../js/gis-warp.js';
import { makeGisCrs } from '../js/gis-crs.js';
import { makeGisCog } from '../js/gis-cog.js';

// GDAL 3.12.2 GTiff with GDAL_TIFF_INTERNAL_MASK=YES, four 1° cells per side,
// NoData=65535, internal mask at (1,1), and a 2× average overview.
const bytes = readFileSync(new URL('./fixtures/gis-internal-mask.tif', import.meta.url));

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

test('COG sum uses full-resolution values even when a smaller average overview fits', async () => {
  const w = globalThis.window = {};
  new Function('window', readFileSync(new URL('../js/geodesy.js', import.meta.url), 'utf8'))(w);
  w.IntMapGisRaster = makeGisRaster();
  const warp = w.IntMapGisWarp = makeGisWarp();
  const crs = w.IntMapGisCrs = makeGisCrs();
  const cog = makeGisCog({ geotiff: makeGisGeotiff(), warp, crs });
  const fetch = async (_url, { headers }) => {
    const [, start, end] = /bytes=(\d+)-(\d+)/.exec(headers.Range);
    const from = Number(start), to = Math.min(Number(end), bytes.length - 1);
    return new Response(bytes.subarray(from, to + 1), { status: 206, headers: {
      'content-range': 'bytes ' + from + '-' + to + '/' + bytes.length, etag: '"gdal-mask-v1"',
    } });
  };
  const result = await cog.readWindow('https://example.org/gdal-mask.tif', { bounds: [0, 0, 4, 4],
    width: 2, height: 2, method: 'sum', band: { quantity: { kind: 'count', space: 'total' } }, fetch });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.coverage.resolution.level, 0);
  const values = Array.from(result.raster.read(0));
  assert.ok(values.every((v, i) => Math.abs(v - [60, 4, 4, 3][i]) < 1e-8), String(values));
});
