import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';

const window = {};
new Function('window', readFileSync(new URL('../data/hist-admin-archival-regions.js', import.meta.url), 'utf8'))(window);
const archive = window.__HISTADMARCHIVALREGIONS;
const iran = archive.feats.flatMap((row, index) => row[12] === 'IRN' && ['IRN-1966', 'IRN-1974'].includes(row[10])
  ? [{ row, date: archive.dates[index], geometry: multiPolygon(row[8].map(poly => poly.map(index => archive.rings[index]))) }]
  : []);
const ymd = (row, index) => row[index] * 10000 + row[index + 1] * 100 + row[index + 2];
const at = (lon, lat, date) => iran.filter(({ row, geometry }) =>
  ymd(row, 2) <= date && date < ymd(row, 5) && booleanPointInPolygon(point([lon, lat]), geometry)).map(({ row }) => row[0]);

test('the administrative map keeps the documented rank, dates and previous district memberships', () => {
  assert.equal(iran.length, 2);
  assert.deepEqual(at(53.3971, 35.5769, 19661031), []);
  assert.deepEqual(at(53.3971, 35.5769, 19661101), ['Semnan General Governorate']);
  assert.deepEqual(at(54.345, 36.168, 19750701), ['Semnan General Governorate']);
  assert.deepEqual(at(54.977, 36.419, 19750701), ['Semnan General Governorate']);
  assert.deepEqual(at(52.340, 35.218, 19750701), []); // Garmsar before the later transfer
  assert.deepEqual(at(50.864, 32.326, 19750701), ['Chaharmahal and Bakhtiyari Province']);
  assert.deepEqual(at(51.287, 31.967, 19750701), ['Chaharmahal and Bakhtiyari Province']);
  assert.deepEqual(at(51.567, 31.416, 19750701), []); // Semirom
  assert.deepEqual(at(50.864, 32.326, 19731231), []);
  assert.deepEqual(at(53.3971, 35.5769, 19760101), []);
  assert.deepEqual(iran.map(({ date }) => date.start.precision).sort(), ['month', 'year']);
  assert.ok(iran.every(({ date }) => date.end.precision === 'year' && date.line.certainty === 'approximate'));
  const total = iran.reduce((km2, { geometry }) => km2 + area(geometry) / 1e6, 0);
  assert.ok(total > 97_000 && total < 99_500);
});
