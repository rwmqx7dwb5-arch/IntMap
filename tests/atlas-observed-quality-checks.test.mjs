import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTurnRecorder, reportComposed, summarize } from '../js/atlas-turn-metrics.js';
import { makeAtlasPlan, trackMapRequirement } from '../js/atlas-plan.js';
import { tallyShapes } from '../js/atlas-shape-resolve.js';
import { mapDeliveryOfTurn, mapDeliverySummary } from '../scripts/atlas-eval/deliverables.mjs';

function recorder(turnKey) {
  const startedAt = Date.UTC(2026, 10, 29);
  let offset = 0;
  const mapIntent = trackMapRequirement();
  return {
    at(ms) { offset = ms; return new Date(startedAt + ms).toISOString(); },
    mapIntent,
    rec: makeTurnRecorder({ startedAt, now: () => startedAt + offset, turnKey, mapIntent: mapIntent.read, emit() {} }),
  };
}

test('a map toggle and the assistant saying it is drawn cannot stand in for screen observation', () => {
  const { rec, at } = recorder();
  at(80);
  rec.shown({ ok: true, drew: [{ visible: true }], meta: { produced: ['map'] } });
  const observedAt = at(150);
  at(190);
  const row = rec.row({
    completion: 'unobserved', answerMode: 'map', text: 'I drew the survey boundary.',
  }, { mapVisibility: { seen: 0, total: 1, bad: [{ reason: 'viewport' }], observedAt } });
  assert.equal(row.first_useful_ms, null);
  assert.equal(row.useful_shown, false);
  assert.equal(row.completion, 'unobserved');
  assert.equal(row.map_outcome, 'not_visible');
  assert.equal(row.goal_outcome, 'unmet');
});

test('a final map witness and actual table and file deliveries keep their measured times', () => {
  const { rec, at } = recorder();
  at(95);
  rec.shown({ table: true });
  at(100);
  rec.shown({ file: true });
  const observedAt = at(85);
  at(150);
  const row = rec.row({ completion: 'complete', answerMode: 'map' }, {
    mapVisibility: { seen: 1, total: 1, bad: [], observedAt },
  });
  assert.equal(row.first_useful_ms, 85);
  assert.equal(row.map_outcome, 'visible');
  assert.equal(row.goal_outcome, 'unobserved', 'a seen shape alone does not prove the requested shape was drawn');
  assert.equal(rec.row({}).first_useful_ms, 95, 'the first independent output remains the table');
  const file = recorder();
  file.at(110);
  file.rec.shown({ file: true });
  file.at(145);
  assert.equal(file.rec.row({ completion: 'partial' }).first_useful_ms, 110);
});

test('mixed work retains the map requested by the plan independently of other visible outputs', () => {
  const { rec, at, mapIntent } = recorder('survey');
  const plan = makeAtlasPlan();
  plan.subscribe((event, snapshot) => {
    if (event.type === 'plan' || event.type === 'turn') mapIntent.observe(snapshot);
  });
  plan.beginTurn({ request: 'Draw the wetland boundary and show the species counts.' });
  const table = { id: 'count', step: 1, label: 'Species count', output: 'table' };
  const area = { id: 'area', step: 1, label: 'Boundary', receipts: [{ args: { name: 'Wetland boundary' }, mode: 'map' }] };
  const first = plan.declare({ action: 'new', goal: 'Wetland survey', steps: ['Summarize survey'], requirements: [area, table] });
  assert.equal(first.ok, true);
  at(95);
  rec.shown({ table: true });
  at(190);
  const answer = { completion: 'complete', answerMode: 'mixed', text: 'Three species.',
    trace: { goalCheck: 'met', goalLedger: { met: [{ how: 'The table shows the count.' }] } } };
  const unfinished = rec.row({ ...answer, plan: plan.snapshot() });
  assert.equal(unfinished.map_requested_at_acceptance, true);
  assert.equal(unfinished.map_requested, true);
  assert.equal(unfinished.map_outcome, 'unobserved');
  assert.equal(unfinished.first_useful_ms, 95);
  assert.equal(unfinished.goal_outcome, 'unobserved');
  assert.equal(rec.row({ ...answer, plan: plan.snapshot() },
    { mapVisibility: { seen: 1, total: 1 } }).goal_outcome, 'unobserved', 'an unrelated visible feature cannot satisfy a pending map requirement');

  assert.equal(plan.declare({ action: 'revise', planId: first.plan.planId, requirements: [table] }).ok, true);
  const revised = rec.row({ ...answer, plan: plan.snapshot() });
  assert.equal(revised.map_requested_at_acceptance, true);
  assert.equal(revised.map_requested, false);
  assert.equal(revised.map_outcome, null);
  assert.equal(revised.goal_outcome, 'met');
  assert.equal(rec.row(answer).map_requested, false);
});

test('a stopped map attempt retains known intent and an untyped mixed answer leaves intent unknown', () => {
  const { rec, mapIntent } = recorder('stopped');
  assert.deepEqual(mapIntent.observe({ thisTurn: true, steps: [{ requirements: [{ output: 'map', state: 'pending' }] }] }),
    { requested: true, pending: true });
  const row = rec.recordFailure({ code: 'cancelled' }, 'stopped', {});
  assert.equal(row.map_requested_at_acceptance, true);
  assert.equal(row.map_requested, true);
  assert.equal(row.map_outcome, 'unobserved');
  assert.equal(row.goal_outcome, 'unobserved');
  const mixed = { completion: 'complete', answerMode: 'mixed',
    trace: { goalCheck: 'met', goalLedger: { met: [{ how: 'Checked independently.' }] } } };
  const unknown = recorder('unknown').rec.row(mixed);
  assert.equal(unknown.map_requested, null);
  assert.equal(unknown.map_outcome, null);
  assert.equal(unknown.goal_outcome, 'unobserved');
  const optional = recorder('incidental').rec.row({ ...mixed, mapDrawn: true },
    { mapVisibility: { total: 1, seen: 1 } });
  assert.equal(optional.map_requested, null, 'a displayed map does not establish that it was requested');
  assert.equal(optional.map_outcome, 'visible');
});

test('cost per goal-confirmed task uses all spend and reports the unobserved portion', () => {
  const summary = summarize([
    { task_key: 'a', completion: 'complete', goal_outcome: 'met', goal_evidence_count: 1, cost_micros: 1e6, cost_known: true },
    { task_key: 'b', completion: 'complete', goal_outcome: 'unobserved', cost_micros: 1e6, cost_known: true },
  ]);
  assert.equal(summary.cost_per_success_micros, 1e6);
  assert.equal(summary.cost_per_confirmed_micros, 2e6);
  assert.equal(summary.unobserved_task_rate, 0.5);
  assert.equal(summary.unobserved_observed_cost_micros, 1e6);
});

test('the mounted result counts visible data rows and real file cards, including files inside a fold', () => {
  const { rec, at } = recorder('mount');
  const query = (selectors) => ({ querySelectorAll: selector => selectors[selector] || [] });
  const closedCell = { closest: () => ({ open: false }) };
  const card = { dataset: { atlFile: 'available' } };
  const reply = { isConnected: true, __atlRegions: { el: {
    head: query({}), body: query({ 'tr > td': [closedCell], 'button[data-atl-file]:enabled': [card] }),
  } } };
  at(25);
  reportComposed(reply, [], false, 'mount');
  assert.equal(rec.row({}).first_useful_ms, null);
  at(47);
  reportComposed(reply, [{ ok: true, meta: { file: { id: 'available', bytes: 5 } } }], false, 'mount');
  assert.equal(rec.row({}).first_useful_ms, 47);
});

test('the map quality report prices the linked request and rejects a stale correct feature beside a new wrong one', () => {
  const q = { id: 'field-boundary', mapState: { drawn: [{ path: 'atlas.shapes.area:real', min: 1, named: ['Juniper reserve'] }] } };
  const shape = (name, turnId) => ({ name, turnId, kind: 'area', author: 'atlas', basis: 'real', source: 'County survey' });
  const attempt = (turnId, key, features, extra = {}) => ({
    measured: true, turnId, snapshot: { atlas: { shapes: tallyShapes(features) } },
    measurement: { row: { task_key: key, completion: 'complete', map_outcome: 'visible', ...extra } },
  });
  const setup = attempt(1, 'setup', [shape('Juniper reserve', 1)]);
  const wrong = attempt(2, 'request', [shape('Juniper reserve', 1), shape('Ash reserve', 2)], { total_ms: 51 });
  const corrected = attempt(3, 'request', [shape('Juniper reserve', 3)], { refetched_resources: 2, total_ms: 35 });
  corrected.earlier = [setup, wrong];
  corrected.measurement.requestAccounting = { cost_micros: 900000, cost_known: true, attempts: 2 };
  const correctedDelivery = mapDeliveryOfTurn(q, corrected);
  assert.deepEqual([correctedDelivery.first, correctedDelivery.displayed, correctedDelivery.refetchedResources], ['mismatch', 'present', 2]);
  const wrongDelivery = mapDeliveryOfTurn(q, wrong);
  assert.equal(wrongDelivery.falseMapSuccess, true);
  assert.equal(mapDeliveryOfTurn(q, { ...setup, measurement: null }).first, 'unobserved');
  const missing = { ...wrongDelivery, costMicros: null, observedCostMicros: 80000 };
  const summary = mapDeliverySummary([
    { id: 'corrected', mapDelivery: correctedDelivery, firstUsefulMs: 37 },
    { id: 'wrong', mapDelivery: missing },
  ]);
  assert.deepEqual(summary.falseMapSuccesses, ['wrong']);
  assert.equal(summary.observedCostMicros, 980000);
  assert.equal(summary.costPerDeliveredMapMicros, null);
  assert.equal(summary.firstUsefulMedianMs, 37);
  assert.equal(summary.mapCompletedMedianMs, 86);
});
