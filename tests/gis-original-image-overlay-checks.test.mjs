import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMapOverlay } from '../js/gis-map-overlay.js';
import { makeGisCrs } from '../js/gis-crs.js';
import { makeGisRaster } from '../js/gis-raster.js';

const gis = { crs: makeGisCrs(), raster: makeGisRaster() };
const rgba = ([r,g,b,a]) => r*0x1000000 + g*0x10000 + b*0x100 + a;

function image(width, height) {
  const data = new Uint8ClampedArray(width*height*4);
  for (let y=0; y<height; y++) {
    for (let x=0; x<width; x++) data.set([x*31,y*31,167,255], 4*(y*width+x));
  }
  return { width, height, data };
}

function selection(crop, excluded = []) {
  const contains = (x,y,[l,t,r,b]) => x>=l && x<r && y>=t && y<b;
  return { crop, visible: (x,y) => contains(x,y,crop) && !excluded.some(box => contains(x,y,box)) };
}

const plate = ([lng,lat], hull) => ({
  calibrationHull: hull,
  locate: ([x,y]) => [lng + x/8,lat - y/8],
  unlocate: ([x,y]) => [8*(x-lng),8*(lat-y)],
});

test('source image overlay keeps exact RGBA and leaves masked or invisible source pixels clear', async () => {
  const source = image(8,6);
  source.data.set([0,0,0,1], 4*(2*8+5));
  source.data.set([50,61,72,0], 4*(3*8+3));
  const fit = plate([135,40], [[0,0],[8,0],[8,6],[0,6]]);
  const result = await buildMapOverlay(gis, source, selection([1,1,7,5], [[1,1,2,2]]), fit);
  assert.equal(result.ok, true);
  assert.deepEqual(result.metrics, {
    bounds: [135.125,39.375,135.875,39.875], width: 6, height: 4, painted: 22,
    masked: 1, outsideCalibration: 0, sourceTransparent: 1, inverseFailure: 0,
    failed: 0, resampling: 'nearest', pixelEncoding: 'rgba32',
  });
  const grid = result.raster.read(0);
  assert.ok(Number.isNaN(grid[0]));
  assert.equal(grid[1], rgba([62,31,167,255]));
  assert.equal(grid[10], 1);
  assert.ok(Number.isNaN(grid[14]));
  assert.equal(grid.at(-1), rgba([186,124,167,255]));
});

test('curved registration is inverse sampled across its bowed edge and stops at the calibrated hull', async () => {
  const bow = y => y*(8-y)/16;
  const fit = {
    calibrationHull: [[0,0],[8,0],[8,8],[0,8]],
    locate: ([x,y]) => [10+x+bow(y),50-y],
    unlocate: ([lng,lat]) => [lng-10-bow(50-lat),50-lat],
  };
  const result = await buildMapOverlay(gis, image(8,8), selection([0,0,8,8]), fit);
  assert.equal(result.ok, true);
  assert.deepEqual(result.metrics.bounds,[10,42,19,50]);
  assert.equal(result.metrics.outsideCalibration, 8);
  const grid = result.raster.read(0);
  assert.equal(grid[0], rgba([0,0,167,255]));
  assert.ok(Number.isNaN(grid[7]));
  assert.ok(Number.isNaN(grid[3*8]));
  assert.equal(grid[3*8+7], rgba([217,93,167,255]));
});

test('oblique hulls, world seam, transparent-only input and cancellation retain distinct evidence', async () => {
  const source = image(8,8), entire = selection([0,0,8,8]);
  const triangle = plate([0,0], [[0,0],[8,0],[8,8]]);
  const fitted = await buildMapOverlay(gis, source, entire, triangle);
  assert.equal(fitted.metrics.painted, 36);
  assert.equal(fitted.metrics.outsideCalibration, 28);
  const seam = { ...triangle, locate: ([x,y]) => [x < 4 ? 179+x/4 : -180+(x-4)/4, -y/8] };
  assert.equal((await buildMapOverlay(gis, source, entire, seam)).why, 'map-overlay-extent-unsupported');
  assert.equal((await buildMapOverlay(gis, source, entire, plate([0,88], triangle.calibrationHull))).why, 'map-overlay-extent-unsupported');
  assert.equal((await buildMapOverlay(gis, source, selection([0,0,8,8], [[0,0,8,8]]), triangle)).why, 'map-overlay-empty');
  const abort = new AbortController();
  abort.abort();
  assert.equal((await buildMapOverlay(gis, source, entire, triangle, { signal: abort.signal })).why, 'cancelled');
});
