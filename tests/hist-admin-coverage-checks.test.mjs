/* (hist-admin-coverage) `node scripts/hist-fidelity.mjs --gaps` — the area-weighted backlog the next
   fill is chosen from. Measured, not asserted: the ranking must be in km² (not cells), sorted, and every
   reason it prints must be one the ledger (data/hist-coverage-holes.json) defines, because both come
   from the one `holeWhy` — two readings of «why is this ground empty» is how a backlog and a ledger drift. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { grid, KNOW, measure, status } from '../js/hist-knowledge.js';
import { makeContinuity } from '../js/admin-continuity.js';
import { holes } from '../scripts/hist-fidelity.mjs';

const run = () => execFileSync(process.execPath, ['scripts/hist-fidelity.mjs', '--gaps', '--from', '1800', '--top', '8'], { encoding: 'utf8', maxBuffer: 1 << 24 });

test('--gaps ranks uncovered land by area, with a reason the holes ledger knows', () => {
  const lines = run().trim().split('\n');
  assert.match(lines[0], /^uncovered candidate land \(million km², summed over the measured years from 1800\)/);
  const rows = lines.slice(1).map((l) => l.match(/^ {2}(\S+)\s+(\S+)\s+([\d.]+)\s/));
  assert.equal(rows.length, 8);
  const reasons = Object.keys(JSON.parse(fs.readFileSync('data/hist-coverage-holes.json', 'utf8')).reasons);
  const sums = rows.map((m) => { assert.ok(m, 'a row is «ISO3 reason million-km²»'); assert.ok(reasons.includes(m[2]), 'unknown reason ' + m[2]); return +m[3]; });
  assert.deepEqual(sums, [...sums].sort((a, b) => b - a), 'sorted by area, largest first');
  assert.ok(sums[0] > 1, 'the largest gap is more than a million km²-years — a cell count would not be');
});

test('the holes ledger counts land inside a historical outline using the physical coast', () => {
  const { NX, NY } = grid(KNOW.res);
  const cid = new Int16Array(NX * NY).fill(-1);
  const cov = new Uint8Array(cid.length);
  const at = (lon, lat) => Math.floor((lat + 90) / KNOW.res) * NX + Math.floor((lon + 180) / KNOW.res);
  cid[at(2.375, 48.875)] = 0; // Paris
  cid[at(0.125, 0.125)] = 0; // Gulf of Guinea
  cid[at(-40.125, 0.125)] = 1; // open Atlantic
  const per = [{ ix: 0, nm: 'Coarse outline', cells: 2, pct: 0 }, { ix: 1, nm: 'Offshore outline', cells: 1, pct: 0 }];
  assert.deepEqual(holes([], 1900, { cells: { cid, cov }, per }), [['Coarse outline', 0, 1, [['FRA', 100, 'withheld']]]]);
});

test('a remaining land gap above 95% coverage still appears in the ledger', () => {
  const rectangle = (east) => [[[2, 48], [east, 48], [east, 49], [2, 49], [2, 48]]];
  const result = measure([{ nm: 'Measured outline', polys: [rectangle(8.25)] }], [{ polys: [rectangle(8)] }]);
  assert.equal(result.per[0].pct, 96);
  assert.equal(status(96), 'partial');
  assert.equal(status(0.5), 'partial');
  const [[name, pct, cells, places]] = holes([], 1900, result);
  assert.equal(name, 'Measured outline');
  assert.equal(pct, 96);
  assert.equal(cells, 100);
  assert.equal(places.reduce((sum, place) => sum + place[1], 0), 100);
});

test('continuity covers only the unchanged portion of a present-day unit', () => {
  const rectangle = (west, east) => [[[west, 48], [east, 48], [east, 49], [west, 49], [west, 48]]];
  const tracked = { geometry: { type: 'Polygon', coordinates: rectangle(2, 8.25) }, properties: { code: 'TEST' } };
  const changed = { geometry: { type: 'Polygon', coordinates: rectangle(8, 8.25) } };
  const continuity = makeContinuity({ tracked: [tracked], newer: [changed] });
  const polys = [tracked.geometry.coordinates];
  const result = measure([{ nm: 'Measured outline', polys }], [{ polys, coversAt: continuity.todayAt }]);
  assert.equal(result.per[0].pct, 96);
  assert.equal(holes([], 1900, result)[0][1], 96);
});
