import assert from 'node:assert/strict';
import test from 'node:test';
import clipping from 'polygon-clipping';
import { militaryDistrictBundle, readDistrictParent } from '../scripts/build-hist-admin-districts.mjs';
import { locateOnGraticule } from '../scripts/histadmin/partition-record.mjs';
import evidence from '../scripts/histadmin/northern-sakhalin-districts.json' with { type: 'json' };

const parent = readDistrictParent();
const districts = militaryDistrictBundle(parent);
const date = ([y, m, d]) => y * 10000 + m * 100 + d;
const present = (row, day) => date(row.slice(2, 5)) <= day && day < date(row.slice(5, 8));
const polygons = (bundle, row) => row[8].map(part => part.map(i => bundle.rings[i]));
const inRing = (ring, [x, y]) => {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
};
const districtAt = (point, day) => districts.feats.filter(row =>
  present(row, day) && polygons(districts, row).some(([outer, ...holes]) =>
    inRing(outer, point) && !holes.some(ring => inRing(ring, point)))).map(row => row[11].split(':')[1]);
const aleksandrovsk = [142.163, 50.897];
const rykovskoye = [142.7175, 50.71028];
const okha = [142.947, 53.584];

test('the calibration reproduces the printed graticule at the known intersections', () => {
  const { gridIntersections, primeMeridian } = evidence.map;
  const locate = locateOnGraticule(gridIntersections, primeMeridian);
  for (const [x, y, lon, lat] of gridIntersections) {
    const [east, north] = locate([x, y]);
    assert.ok(Math.abs(east - lon - primeMeridian) < 1e-4);
    assert.ok(Math.abs(north - lat) < 1e-4);
  }
});

test('the two districts cover the then-occupied island and share a single inland border', () => {
  const day = 19240615;
  const occupying = parent.feats.find(row => row[11] === evidence.parent && present(row, day));
  assert.ok(occupying);
  const active = districts.feats.filter(row => present(row, day));
  assert.deepEqual(active.map(row => row[1]), [5, 5]);
  assert.deepEqual(districtAt(aleksandrovsk, day), ['Aleksandrovsk-military-district']);
  assert.deepEqual(districtAt(rykovskoye, day), ['Rykovskoye-military-district']);
  assert.deepEqual(districtAt(okha, day), ['Rykovskoye-military-district']);
  assert.deepEqual(districtAt([142.544,47.944], day), []);
  const [west, east] = active.map(row => polygons(districts, row));
  const overlap = clipping.intersection(west, east);
  assert.deepEqual(overlap, []);
  const points = district => district.flat(2);
  for (const row of active) {
    const dates = districts.dates[districts.feats.indexOf(row)];
    assert.equal(dates.line.certainty, 'approximate');
    assert.equal(dates.authorities[0].state.en, 'Japan (military administration)');
    assert.equal(dates.authorities[1].state.en, 'Soviet Union');
    assert.notEqual(dates.authorities[0].url, dates.authorities[1].url);
    assert.ok(dates.internalBoundary.length);
    for (const [x, y] of dates.internalBoundary.flat()) {
      assert.ok(points(west).some(p => p[0] === x && p[1] === y));
      assert.ok(points(east).some(p => p[0] === x && p[1] === y));
    }
  }
  const total = clipping.xor(clipping.union(west, east), polygons(parent, occupying));
  const area = ring => Math.abs(ring.slice(1).reduce((sum, p, i) =>
    sum + (ring[i][0] - p[0]) * ((ring[i][1] + p[1]) / 2), 0));
  assert.ok(total.flat().map(area).reduce((sum, x) => sum + x, 0) < 1e-9);
});

test('administration starts after August establishment and follows both April releases', () => {
  assert.deepEqual(districtAt(aleksandrovsk, 19200801), []);
  assert.equal(districtAt(aleksandrovsk, 19200901).length, 1);
  assert.equal(districtAt(okha, 19250403).length, 1);
  assert.deepEqual(districtAt(okha, 19250404), []);
  assert.equal(districtAt(rykovskoye, 19250413).length, 1);
  assert.deepEqual(districtAt(rykovskoye, 19250414), []);
  assert.equal(districtAt(aleksandrovsk, 19250513).length, 1);
  assert.deepEqual(districtAt(aleksandrovsk, 19250514), []);
  const last = districts.feats.findIndex(row => present(row, 19250414));
  assert.deepEqual(districts.dates[last].internalBoundary, []);
});
