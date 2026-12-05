import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';

const window = {};
new Function('window', readFileSync(new URL('../data/hist-admin-archival-regions.js', import.meta.url), 'utf8'))(window);
const regions = window.__HISTADMARCHIVALREGIONS;
const saudi = regions.feats.flatMap((row, index) => row[10] === 'SAU-1974' ? [{ row, index }] : []);
const dateAt = (row, index) => row[index] * 10_000 + row[index + 1] * 100 + row[index + 2];
const geometry = row => multiPolygon(row[8].map(polygon => polygon.map(index => regions.rings[index])));
const at = (lon, lat, date) => saudi
  .filter(({ row }) => dateAt(row, 2) <= date && date < dateAt(row, 5)
    && booleanPointInPolygon(point([lon, lat]), geometry(row)))
  .map(({ row }) => row[0]);

test('Saudi archival provinces retain the rank, language and date precision of their sources', () => {
  assert.equal(saudi.length, 3);
  assert.deepEqual(at(43.97497, 26.32599, 19750701), ['Al-Qasim Province']); // Buraydah
  assert.deepEqual(at(46.72185, 24.68773, 19750701), ['Riyadh Province']);
  assert.deepEqual(at(42.84751, 21.25040, 19740701), ['Ranyah Province']);
  assert.deepEqual(at(42.84751, 21.25040, 19750701), []);
  assert.deepEqual(at(43.97497, 26.32599, 19760101), []);
  assert.deepEqual(at(43.39462, 27.25445, 19750701), []); // Shari, outside Al-Qasim
  assert.deepEqual(at(42.03092, 21.91149, 19740701), []); // Al Khurmah, outside Ranyah
  assert.deepEqual(Object.fromEntries(saudi.map(({ row }) => [row[0], row[9].local])), {
    'Al-Qasim Province': 'القصيم',
    'Riyadh Province': 'الرياض',
    'Ranyah Province': 'رنية',
  });
  for (const { index } of saudi) {
    assert.equal(regions.dates[index].start.precision, 'year');
    assert.equal(regions.dates[index].end.precision, 'year');
    assert.equal(regions.dates[index].line.certainty, 'approximate');
  }
  assert.match(regions.sources['SAU-1974'].title, /CIA Base 500151/);
});

test('Al-Qasim and Riyadh share the same reviewed vertices without reducing the covered area', () => {
  const byName = Object.fromEntries(saudi.map(({ row }) => [row[0], geometry(row)]));
  const edges = (feature) => {
    const ring = feature.geometry.coordinates[0][0];
    return new Set(ring.slice(1).map((next, index) => [ring[index].join(','), next.join(',')].sort().join('|')));
  };
  const qasim = byName['Al-Qasim Province'];
  const riyadh = byName['Riyadh Province'];
  const riyadhEdges = edges(riyadh);
  assert.ok([...edges(qasim)].filter(edge => riyadhEdges.has(edge)).length >= 10);
  const km2 = (area(qasim) + area(riyadh)) / 1e6;
  assert.ok(km2 > 470_000 && km2 < 485_000);
});

test('the 1975 Farasan component contains the two surveyed islands and preserves their water separation', () => {
  const index = regions.feats.findIndex(row => row[11] === 'SAU:Jazan-Farasan@1975');
  assert.ok(index >= 0);
  const row = regions.feats[index];
  assert.deepEqual(row.slice(1, 8), [4, 1975, 1, 1, 1976, 1, 1]);
  assert.equal(row[9].local, 'جازان — جزر فرسان');
  const dates = regions.dates[index];
  assert.equal(dates.start.precision, 'year');
  assert.equal(dates.end.precision, 'year');
  assert.equal(dates.line.certainty, 'approximate');
  const source = regions.sources[row[10]];
  assert.match(source.geometrySource, /LM02_L1TP_180048_19751026_20200908_02_T2/u);
  assert.match(source.repeatGeometryCheck.url, /LM02_L1TP_180048_19751008_20200908_02_T2/u);
  const shape = geometry(row);
  const inside = (lon, lat) => booleanPointInPolygon(point([lon, lat]), shape);
  assert.equal(shape.geometry.coordinates.length, 2);
  assert.ok(inside(42.11833, 16.70222), 'Greater Farasan');
  assert.ok(inside(41.9989, 16.7618), 'Sajid');
  assert.ok(inside(41.9122, 16.8744), 'Khutob, Sajid');
  assert.ok(!inside(42.178, 16.790), 'open Red Sea');
  assert.ok(!inside(42.56, 16.90), 'Jazan mainland');
  assert.ok(Math.abs(area(shape) / 1e6 - 595.125) < 3);
});
