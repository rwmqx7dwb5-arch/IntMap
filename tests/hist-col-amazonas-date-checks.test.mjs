import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { tierLines } from '../scripts/histadmin/calendar.mjs';
import { applySpans, spanProblems } from '../scripts/histadmin/spans.mjs';
import { historyNames } from '../scripts/hist-fidelity.mjs';

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const ledger = JSON.parse(read('data/hist-admin-edges.json'));
const ids = [2900819, 2900820];
const amazonas = { spans: ledger.spans.filter((row) => ids.includes(row.id)) };
const windows = {};
new Function('window', read('data/hist-admin1.js'))(windows);
const bundled = Object.values(windows)[0];
const fixture = () => structuredClone({
  feats: ids.map((id) => bundled.feats.find((row) => row[10] === id)),
  dates: Object.fromEntries(ids.map((id) => [id, bundled.dates[id]])),
});
const tier = (b) => [{ file: 'data/hist-admin1.js', b }];

test('the Amazonas labels and areas hand over on the promulgation day at the same boundary', async () => {
  const data = fixture();
  const [prior, successor] = data.feats;
  const shape = structuredClone(prior[8]);
  applySpans([{ file: 'data/hist-admin1.js', data }], amazonas);
  assert.equal(prior[0], 'Intendencia del Amazonas');
  assert.equal(successor[0], 'Comisaría del Amazonas');
  assert.deepEqual(prior.slice(5, 8), [1943, 3, 6]);
  assert.deepEqual(successor.slice(2, 5), [1943, 3, 6]);
  assert.deepEqual(prior[8], shape);
  assert.deepEqual(successor[8], shape);
  for (const [id, edge] of [[ids[0], 'end'], [ids[1], 'start']]) {
    assert.equal(data.dates[id][edge].raw, '1943');
    assert.equal(data.dates[id][edge].corrected.at, '1943-03-06');
  }
  assert.deepEqual(spanProblems(tier(data), amazonas, historyNames), []);

  const context = { window: {}, TextDecoder };
  runInNewContext(read('js/hist-bundles.js'), context);
  const { histJob } = context.window.IntMapHistBundles;
  const state = {};
  const global = '__AMAZONAS';
  const record = { ...data, rings: [bundled.rings[shape[0][0]]], feats: data.feats.map((row) => {
    const copy = row.slice();
    copy[8] = [[0]];
    return copy;
  }) };
  const bytes = new TextEncoder().encode('window.' + global + '=' + JSON.stringify(record) + ';');
  await histJob(state, { op: 'open', global, bytes }, () => {});
  const rowsAt = async (t) => Array.from(await histJob(state, { op: 'at', global, t, end: 'exclusive' }, () => {}));
  assert.deepEqual(await rowsAt(19430305), [0]);
  assert.deepEqual(await rowsAt(19430306), [1]);
  assert.deepEqual(await rowsAt(19430307), [1]);
});

test('leaving a tile boundary unchanged requires paired positive evidence and the same shipped shape', () => {
  const data = fixture();
  applySpans([{ file: 'data/hist-admin1.js', data }], amazonas);
  const corrections = structuredClone(amazonas);
  const [former, next] = corrections.spans;
  const originalWays = former.lineContinuity.ways;
  former.lineContinuity.ways = [];
  assert.ok(spanProblems(tier(data), corrections, historyNames).some(([kind]) => kind === 'span-continuity'));
  former.lineContinuity.ways = originalWays;
  next.at = '1943-03-07';
  assert.ok(spanProblems(tier(data), corrections, historyNames).some(([kind]) => kind === 'span-continuity'));
  next.at = former.at;
  data.feats[1][8] = [[data.feats[0][8][0][0] + 1]];
  assert.ok(spanProblems(tier(data), corrections, historyNames).some(([kind]) => kind === 'span-continuity-shape'));
});

test('the live line reader keeps the shared Colombian line and the Brazilian line dates', () => {
  const before = { ...ledger, spans: ledger.spans.filter((row) => !ids.includes(row.id)) };
  const lines = tierLines(bundled.levels, ledger);
  assert.deepEqual(lines, tierLines(bundled.levels, before));
  const context = { window: {} };
  runInNewContext(read('js/hist-scale.js'), context);
  const { decYear, inForce } = context.window.IntMapHistScale;
  // Both features were observed in OHM tile 5/9/16 on the same outer way.
  const colombia = { type: 'administrative', admin_level: 4, osm_id: 201985261, group_id: 1,
    start_date: '1920-01-01', start_decdate: 1920.00137 };
  const brazil = { type: 'administrative', admin_level: 4, osm_id: 201985261, group_id: 0,
    start_date: '1904-05-06', start_decdate: 1904.34563, end_date: '1943-09-13', end_decdate: 1943.7 };
  for (const day of [5, 6, 7]) assert.ok(inForce(colombia, 3, 4, decYear(1943, 3, day), lines));
  assert.ok(inForce(brazil, 3, 4, decYear(1943, 9, 12), lines));
  assert.equal(inForce(brazil, 3, 4, decYear(1943, 9, 14), lines), false);
});
