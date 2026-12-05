import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';

const source = readFileSync(new URL('../data/hist-admin-recon-east-asia.js', import.meta.url), 'utf8');
const pack = JSON.parse(source.slice(source.indexOf('{'), source.lastIndexOf('}') + 1));
const day = ([y, m, d]) => y * 10000 + m * 100 + d;
const mongolia = pack.feats.flatMap((feature, i) => {
  if (feature[12] !== 'MNG') return [];
  return [{
    label: feature[0],
    start: day(feature.slice(2, 5)),
    end: day(feature.slice(5, 8)),
    geometry: { type: 'MultiPolygon', coordinates: feature[8].map(polygon => polygon.map(ring => pack.rings[ring])) },
    evidence: pack.dates[i],
  }];
});

function at(date, point) {
  return mongolia.filter(row => row.start <= date && date < row.end && booleanPointInPolygon(point, row.geometry));
}

test('Selenge restoration preserves the earlier Töv assignment through 30 December 1959', () => {
  const darkhan = [105.97992, 49.49858];
  const northernSukhbaatar = [106.24923, 50.27129];
  assert.deepEqual(at(19590615, darkhan).map(row => row.label), ['Töv Province']);
  assert.deepEqual(at(19591230, northernSukhbaatar).map(row => row.label), ['Töv Province']);
  assert.deepEqual(at(19591231, northernSukhbaatar), []);
  assert.deepEqual(at(19600101, northernSukhbaatar).map(row => row.label), ['Selenge Province']);
  assert.deepEqual(at(19590615, [113.25990, 46.66682]).map(row => row.label), ['Sükhbaatar Province']);
});

test('Erdenet remains in Bulgan through the day before decree 266 takes effect', () => {
  const erdenet = [104.045, 49.027];
  for (const date of [19750615, 19751211, 19751231]) {
    assert.deepEqual(at(date, erdenet).map(row => row.label), ['Bulgan Province']);
  }
  const rows = at(19760101, erdenet);
  assert.deepEqual(rows.map(row => row.label), ['Erdenet (city)']);
  assert.deepEqual(rows[0].evidence.start, { raw: '1976-01-01', precision: 'day' });
  assert.deepEqual(rows[0].evidence.end, { raw: '1978-01-30', precision: 'day' });
  assert.deepEqual(at(19780130, erdenet).map(row => row.evidence.start.raw), ['1978-01-30']);
});
