import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';
import { HIST_ADMIN_GAPS } from '../js/border-coast.js';

const root = new URL('../', import.meta.url);
const regionsFile = 'data/hist-admin-archival-regions.js';
const districtsFile = 'data/hist-admin-districts.js';
const bundle = file => {
  const w = {};
  new Function('window', readFileSync(new URL(file, root), 'utf8'))(w);
  return Object.values(w)[0];
};
const dates = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
const geometry = (data, row) => multiPolygon(row[8].map(polygon => polygon.map(i => data.rings[i])));
const rowsAt = (data, date) => data.feats.filter(row => dates(row, 2) <= date && date < dates(row, 5));
const at = (data, longitude, latitude) => rowsAt(data, 19370615).filter(row =>
  booleanPointInPolygon(point([longitude, latitude]), geometry(data, row))).map(row => row[0]);

test('the archival regions and districts are reproducible and routed through separate tiers', () => {
  execFileSync(process.execPath, ['scripts/build-hist-admin-archives.mjs', '--check'], { cwd: root });
  const regions = bundle(regionsFile), districts = bundle(districtsFile);
  const record = file => HIST_ADMIN_GAPS.find(entry => entry.file === file);
  assert.equal(record(regionsFile).tier ?? 1, 1);
  assert.equal(record(districtsFile).tier, 2);
  assert.deepEqual(regions.levels, [4]);
  assert.deepEqual(districts.levels, [6]);
  assert.equal(regions.precision.targetTolerance, 0);
  assert.equal(districts.precision.targetTolerance, 0);
  for (const data of [regions, districts]) {
    for (const row of rowsAt(data, 19370615)) {
      const index = data.feats.indexOf(row);
      assert.equal(data.dates[index].start.precision, 'year');
      assert.equal(data.dates[index].end.derived, true);
      assert.equal(data.dates[index].line.certainty, 'approximate');
    }
  }
});

test('the 1937 regions cover the documented Tamatave mainland and island affiliations and retain the unverified area', () => {
  const data = bundle(regionsFile);
  const rows = rowsAt(data, 19370615);
  assert.equal(rows.length, 6);
  assert.deepEqual(at(data, 48.277, -13.315), ['Diégo-Suarez Region']);
  assert.deepEqual(at(data, 49.86, -17.003), ['Tamatave Region']);
  assert.deepEqual(at(data, 49.402, -18.149), ['Tamatave Region']);
  assert.deepEqual(at(data, 45.883725, -19.629556), []);
  assert.deepEqual(at(data, 45.4, -19.5), []);
  assert.deepEqual(at(data, 43.25, -11.73), []);
  const km2 = rows.reduce((sum, row) => sum + area(geometry(data, row)) / 1e6, 0);
  assert.ok(km2 > 432000 && km2 < 442000, 'geometry should carry the reviewed land area');
});

test('the reviewed district names follow the gazette and keep modern labels out of 1937', () => {
  const data = bundle(districtsFile);
  const names = data.feats.map(row => row[0]);
  assert.equal(names.length, 16);
  for (const name of ['Midongy-sud', 'Iakora', 'Betroka', 'Ankazobe']) assert.ok(names.includes(name));
  for (const name of ['Comores', 'Melaky', 'Anjozorobe', 'Ankilizato']) assert.ok(!names.includes(name));
});
