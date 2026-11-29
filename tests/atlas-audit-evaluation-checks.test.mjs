import test from 'node:test';
import assert from 'node:assert/strict';
import { askOnFreshPage, PAGE, compareEffortReports } from '../scripts/atlas-eval.mjs';
import { mapDeliveryOfTurn, requestSpend } from '../scripts/atlas-eval/deliverables.mjs';
import { gradeAnswer } from '../scripts/atlas-eval/grade.mjs';
import { observedSourceVersions } from '../scripts/atlas-eval/reach.mjs';
import { armRow, summarise } from '../scripts/atlas-delegation-bench.mjs';

test('a rejected date does not count as the stated date, in either language or order', () => {
  const grade = text => gradeAnswer({ kind: 'date', value: '1987-08-04' }, text);
  for (const reply of [
    '1987年8月4日には起きていない。2002年8月16日に起きた。',
    'It was not Aug. 4, 1987 but Aug. 16, 2002.',
    'The date is August 16, 2002 rather than August 4, 1987.',
    '1987年8月4日ではなく2002年8月16日です。',
  ]) assert.deepEqual(grade(reply).stated, ['2002-08-16'], reply);
  assert.equal(grade('Not August 16, 2002, but August 4, 1987.').verdict, 'correct');
  assert.equal(grade('An earlier report mentions Aug. 4, 1987. The correct date is Aug. 16, 2002.').verdict, 'incorrect');
  assert.equal(grade('Aug. 4, 1987 was incorrect.').verdict, 'absent');
  assert.equal(grade('It was not until August 4, 1987 that it opened.').verdict, 'correct');
  assert.equal(grade('2002-08-16ではなく、1987-08-04です。').verdict, 'correct');
});

test('map accounting reads the request without requiring an effort experiment or a new model call', async () => {
  const reads = [];
  let modelCalls = 1;
  const page = { waitForFunction: async () => {}, evaluate: async (fn, args) => {
    if (fn === PAGE.ask) return { ms: 0 };
    if (fn === PAGE.observe) return { measurement: { turnKey: 'attempt', row: { task_key: 'request', model_calls: modelCalls } } };
    if (fn === PAGE.turnCost) { reads.push(args); return { attempts: 2, cost_known: true, cost_micros: 450 }; }
  } };
  const ask = () => askOnFreshPage({ page, boot: async () => {} }, 'Draw the study area.', { sections: [], requestCost: true, patienceMs: 1000 });
  const first = await ask();
  assert.equal(first.raw.measurement.requestAccounting.cost_micros, 450);
  assert.deepEqual(reads.splice(0), [{ key: 'attempt' }, { key: 'request', request: true }]);
  modelCalls = 0;
  assert.equal((await ask()).raw.measurement.requestAccounting.cost_micros, 450);
  assert.deepEqual(reads, [{ key: 'request', request: true }]);
});

test('paired reports expose the observed source editions, search trace, final delivery and request-wide cost', () => {
  const version = v => observedSourceVersions({ calls: [{ resultText: JSON.stringify({ details: { rows: [{ url: 'https://example.test/data', sourceVersion: v }] } }) }] });
  const report = (policy, v) => ({ build: 'revision', url: 'site', effortComparison: { policy, conditions: 'controls' }, turns: [{
    id: 'question', lang: 'en', text: 'Show this survey.', sourceVersions: version(v), reachStages: [{ id: 'data.gis', originalLexicalRank: null }],
    mapDelivery: { displayed: 'mismatch', costMicros: 17 },
  }] });
  const pair = compareEffortReports(report('auto', 'v1'), report('high-fixed', 'v2')).pairs[0];
  assert.equal(pair.observedSources, 'different');
  assert.equal(pair.baseline.requestCostMicros, 17);
  assert.equal(pair.baseline.displayedMap, 'mismatch');
  assert.equal(pair.baseline.capabilityDiscovery[0].id, 'data.gis');

  const observation = { measurement: { row: { first_useful_ms: 12 }, requestAccounting: { attempts: 2, cost_known: true, cost_micros: 50 } } };
  const judged = { measured: true, id: 'question', failures: [], metrics: { grade: { verdict: 'incorrect' } } };
  const direct = armRow('direct', judged, { observation });
  const delegated = armRow('delegate', judged, { observation: { measurement: { row: { first_useful_ms: 9 } } } });
  const comparison = summarise([direct, delegated]).pairs[0];
  assert.equal(comparison.observedSources, 'unobserved');
  assert.equal(comparison.delta.firstUsefulMs, -3);
  assert.equal(comparison.delta.requestCostMicros, null);
  assert.equal(direct.requestCostMicros, 50);
});


test('request spending includes job-only receipts and distinguishes a partial subtotal from the complete bill', () => {
  const receipt = { attempts: 0, jobs: 1, cost_known: true, cost_micros: 43 };
  const obs = { measurement: { requestAccounting: receipt } };
  const delivered = mapDeliveryOfTurn({ mapState: {} }, obs);
  assert.equal(delivered.costMicros, 43);
  assert.equal(delivered.observedCostMicros, 43);
  const row = armRow('direct', { measured: true, id: 'only-job', metrics: {}, failures: [] }, { observation: obs });
  assert.equal(row.requestCostMicros, 43);
  assert.deepEqual(requestSpend({ ...receipt, cost_known: false }), { costMicros: null, observedCostMicros: 43 });
  assert.deepEqual(requestSpend({ ...receipt, jobs: 0, cost_micros: 0 }), { costMicros: null, observedCostMicros: null });
  assert.equal(requestSpend({ ...receipt, cost_micros: 0 }).costMicros, 0);
});
