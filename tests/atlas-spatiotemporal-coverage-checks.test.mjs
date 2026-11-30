import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisRaster } from '../js/gis-raster.js';
import { makeGisOps } from '../js/gis-ops.js';
import { decodeNECountries, neCountriesPath } from '../js/ne-countries.js';
import { countryCourses } from '../js/hist-country-courses.js';
import { installWindow } from './helpers/geo-shared.mjs';

const raster = makeGisRaster(), ops = makeGisOps();
const geometry = makeGisGeometry();
before(async () => {
  installWindow().IntMapGisGeometry = geometry;
  await geometry.ready();
});

const ring = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const box = (w, s, e, n) => ({ type: 'Polygon', coordinates: [ring(w, s, e, n)] });
function globe(value, west = -180) {
  const width = 720, height = 360;
  const data = Float64Array.from({ length: width * height }, (_, i) => value(i % width));
  return {
    width, height, crs: 'EPSG:4326', grid: { west, north: 90, pixelLng: 0.5, pixelLat: 0.5 },
    bands: [{ name: 'test band', nodata: null }], read: () => data,
  };
}

test('one split zone, one unwrapped zone and their union count the same cells and area', () => {
  const east = box(179.1, 10, 180, 11);
  const west = box(-180, 10, -179.1, 11);
  const overlap = box(-180, 10, -179.6, 10.5);
  const combined = { type: 'MultiPolygon', coordinates: [east, west, overlap].map(g => g.coordinates) };
  const unwrapped = box(179.1, 10, 180.9, 11);
  for (const grid of [globe(col => col + 4), globe(col => col + 4, 530)]) {
    for (const boundary of ['center', 'allTouched', 'fractional']) {
      const opts = { boundary, areaOf: ops.areaKm2 };
      const all = raster.zonal(grid, 0, combined, opts);
      const one = raster.zonal(grid, 0, unwrapped, opts);
      const halves = [east, west].map(g => raster.zonal(grid, 0, g, opts));
      assert.equal(all.ok, true, JSON.stringify(all));
      assert.equal(all.count, 8);
      assert.equal(all.count, one.count);
      assert.equal(all.count, halves.reduce((n, r) => n + r.count, 0));
      assert.equal(all.sum, one.sum);
      assert.equal(all.mean, one.mean);
      assert.ok(Math.abs(all.areaKm2 - one.areaKm2) < 1e-8);
      assert.ok(Math.abs(all.areaKm2 - halves.reduce((n, r) => n + r.areaKm2, 0)) < 1e-8);
    }
  }
});

test('country polygons from the shipped Natural Earth edition agree with their separate disjoint parts', () => {
  const source = decodeNECountries(JSON.parse(gunzipSync(readFileSync(new URL('../' + neCountriesPath('110m'), import.meta.url)))));
  const grid = globe(() => 7);
  for (const [code, expected] of [['FJI', 5], ['RUS', 11733], ['NZL', 120], ['JPN', 167]]) {
    const f = source.features.find(row => row.properties.ADM0_A3 === code);
    const combined = raster.zonal(grid, 0, f.geometry);
    assert.equal(combined.count, expected, code);
    assert.ok(Math.abs(combined.mean - 7) < 1e-10, code);
    const parts = f.geometry.coordinates.map(coordinates => raster.zonal(grid, 0, { type: 'Polygon', coordinates }));
    assert.equal(parts.reduce((n, r) => n + r.count, 0), expected, code);
    assert.ok(Math.abs(parts.reduce((n, r) => n + r.areaKm2, 0) - combined.areaKm2) < 1e-6, code);
  }
});

test('disconnected narrow components do not scan the rows or columns between them', async () => {
  const shape = { type: 'GeometryCollection', geometries: [
    box(46.05, -20.95, 46.45, -20.55),
    { type: 'Point', coordinates: [0, 0] },
    box(-171.95, 31.05, -171.55, 31.45),
  ] };
  let visited = 0;
  const response = await raster.zonal(globe(() => 7), 0, shape, {
    ctx: { tick: async (n, total) => { visited += n; assert.equal(total, 2); return true; } }
  });
  assert.equal(response.count, 2);
  assert.equal(visited, 2);
  const ambiguousPole = { type: 'Polygon', coordinates: [[[0, 80], [90, 85], [180, 80], [-90, 89], [0, 80]]] };
  assert.equal(raster.zonal(globe(() => 7), 0, ambiguousPole).why, 'zone-wraps-world');
});

test('regional continuity respects local legal changes and a contradictory modern reference', async () => {
  const footprint = box(0, 0, 8, 5), modern = box(0, 0, 7, 5), transfer = box(3, 1, 4, 2);
  const region = { id: 'test-region', owner: 1, ownerName: 'Example', since: 20260101, observedThrough: 20260105,
    bbox: [0, 0, 9, 5], interiorFile: 'data/test.json.gz', observations: [{ day: 20260101 }, { day: 20260105 }] };
  const courses = countryCourses([region, { id: 'transfer', since: 20260101, effective: 20260108, until: null,
    authority: { area: transfer, before: { state: 'Example' }, after: { state: 'Neighbour' } }
  }]);
  const edition = { v: 1, id: region.id, interior: footprint, modern, variation: box(8, 0, 9, 5), modernSource: { asOf: '2024-01-01' } };
  const deps = { load: async () => edition, today: 20260112, nextDay: day => day + 1 };
  const windows = (await courses.regionalInteriors([[1, 1]], deps)).windows;
  const resolve = (day, x, y) => windows.map(win => courses.interiorAt(win, day)).find(a => a?.holds(x, y));
  assert.equal(resolve(20260105, 7.5, 1).evidence.temporalCoverage, 'observed-edition');
  assert.equal(resolve(20260103, 7.5, 1).evidence.temporalCoverage, 'between-observations');
  assert.equal(resolve(20260106, 7.5, 1), undefined);
  assert.equal(resolve(20260107, 3.5, 1.5).evidence.temporalCoverage, 'inferred-to-present');
  assert.equal(resolve(20260108, 3.5, 1.5), undefined);
  assert.equal(resolve(20260112, 1, 1).evidence.observedThrough, 20260105);
  assert.equal(resolve(20260113, 1, 1), undefined);
  assert.equal(courses.authoritiesAt(20260112)[0].evidence.state, 'Neighbour');
  const different = await courses.regionalInteriors([[8.5, 1]], deps);
  assert.equal(different.variation[0].holds(8.5, 1), true);
  assert.equal(different.variation[0].evidence.temporalCoverage, 'edition-footprints-differ');
  const failed = await courses.regionalInteriors([[1, 1]], { ...deps, load: async () => { throw Object.assign(Error('unreadable'), { reason: 'http' }); } });
  assert.deepEqual(failed.missing, [{ tier: 'dated-interior', file: region.interiorFile, reason: 'http' }]);
});
