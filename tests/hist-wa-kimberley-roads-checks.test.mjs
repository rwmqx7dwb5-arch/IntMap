import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HIST_ADMIN_GAP_RECORDS, HIST_ADMIN_GAPS } from '../js/border-coast.js';
import { account } from '../js/data-governance.js';
import { IntMapRefData } from '../js/reference-data.js';
import { ringMarkerForBundle } from '../scripts/build-border-coast.mjs';
import { GOVERNANCE } from '../scripts/histrecon/districts/governance.mjs';

const files = [1, 2].map(tier => 'data/hist-admin-recon-western-australia-kimberley-a' + tier + '.js');
const records = files.map(file => HIST_ADMIN_GAP_RECORDS.find(record => record.file === file));
const [colony, state] = files.map(file => {
  const bytes = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  return JSON.parse(bytes.slice(bytes.indexOf('=') + 1).replace(/;\s*$/u, ''));
});
const dayOf = ([year, month, day]) => year * 10_000 + month * 100 + day;
const on = (bundle, day) => bundle.feats.filter(row => dayOf(row.slice(2, 5)) <= day && day < dayOf(row.slice(5, 8)));
const shape = (bundle, row) => row[8].map(poly => poly.map(index => bundle.rings[index]));

test('Kimberley road districts follow the gazetted dates and keep their shapes at federation', () => {
  assert.deepEqual(records.map(record => [record.tier, record.derived]), [[1, true], [2, true]]);
  assert.ok(HIST_ADMIN_GAPS.includes(records[0]));
  assert.ok(!HIST_ADMIN_GAPS.includes(records[1]));

  for (const [day, first, second] of [
    [18870209, 0, 0], [18870210, 3, 0], [18960903, 3, 0], [18960904, 3, 0],
    [19000615, 3, 0], [19001231, 3, 0], [19010101, 0, 3], [19011114, 0, 3],
    [19011115, 0, 2], [19150108, 0, 2], [19180718, 0, 2], [19180719, 0, 0],
  ]) assert.deepEqual([on(colony, day).length, on(state, day).length], [first, second], String(day));
  const area1900 = on(colony, 19000615).reduce((sum, row) =>
    sum + colony.metrics[colony.feats.indexOf(row)].squareKilometres, 0);
  assert.equal(area1900, 349737);

  const rowsOnFederation = on(state, 19010101);
  for (const district of on(colony, 19001231)) {
    const continued = rowsOnFederation.find(row => row[11] === district[11]);
    assert.ok(continued, district[11]);
    assert.equal(district[1], 4);
    assert.equal(continued[1], 6);
    assert.deepEqual(shape(colony, district), shape(state, continued), district[11]);
  }
  for (const [bundle, before, after, oldName, newName] of [
    [colony, 18960903, 18960904, 'East Kimberley Road District', 'Wyndham Road District'],
    [state, 19150107, 19150108, 'Kimberley Goldfields Road District', 'Hall’s Creek Road District'],
  ]) {
    const old = on(bundle, before).find(row => row[0] === oldName);
    const renamed = on(bundle, after).find(row => row[0] === newName);
    assert.ok(old && renamed);
    assert.equal(old[11], renamed[11]);
    assert.deepEqual(shape(bundle, old), shape(bundle, renamed));
  }
});

test('the marked legal boundaries agree on both sides and the coastline remains separate', () => {
  for (const [bundle, day] of [[colony, 19000615], [state, 19010101]]) {
    const mark = ringMarkerForBundle(bundle);
    const shared = on(bundle, day).map(row => {
      let on126E = 0, on16S = 0;
      let includesCoast = false;
      for (const index of row[8].flat()) {
        const ring = bundle.rings[index];
        const edge = mark(index);
        if (edge === 0) includesCoast = true;
        const runs = edge === 1 ? [[0, ring.length - 1]] : edge || [];
        for (const [first, last] of runs) {
          for (let j = first; j < last; j++) {
            const [[x1, y1], [x2, y2]] = ring.slice(j, j + 2);
            const meridian = x1 === x2 && (x1 === 126 || x1 === 129);
            const parallel = y1 === y2 && (y1 === -19.5 || y1 === -16);
            assert.ok(meridian || parallel, 'a rendered road district edge lies on a statutory line');
            if (x1 === 126 && x2 === 126 && Math.min(y1, y2) >= -19.5 && Math.max(y1, y2) <= -16) {
              on126E += Math.abs(y1 - y2);
            }
            if (y1 === -16 && y2 === -16 && Math.min(x1, x2) >= 126 && Math.max(x1, x2) <= 129) {
              on16S += Math.abs(x1 - x2);
            }
          }
        }
      }
      return [row[0], on126E, on16S, includesCoast];
    });
    assert.deepEqual(shared, [
      ['Kimberley Goldfields Road District', 3.5, 3, false],
      ['West Kimberley Road District', 3.5, 0, true],
      ['Wyndham Road District', 0, 3, true],
    ]);
  }
});

test('Kimberley source credits remain distinguishable from the legal evidence', () => {
  for (const [i, data] of [colony, state].entries()) {
    const declared = GOVERNANCE[files[i]];
    assert.equal(Object.keys(data)[0], 'gov');
    assert.deepEqual(data.gov, declared);
    assert.deepEqual(account(data).undeclared, []);
    assert.equal(data.gov.quality.rows, data.feats.length);
    assert.equal(data.gov.licence, 'Per component');
    const coast = declared.upstreams.find(source => source.publisher === 'Geoscience Australia');
    for (const source of [declared, coast]) {
      const credit = IntMapRefData.dataSources.find(row => row.n === source.paidBy);
      assert.ok(credit?.credit && credit.cite, source.paidBy);
      assert.equal(credit.lic, source.licence);
      assert.equal(credit.licUrl, source.licenceUrl);
    }
    assert.equal(coast.licence, 'CC BY 4.0');
    assert.ok(declared.upstreams.some(source => source.publisher === 'Western Australian Government Gazette'));
  }
});
