import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { askable, askOnFreshPage, cassetteOf, evaluationTurn, offlineReport, PAGE } from '../scripts/atlas-eval.mjs';
import { completionRateOf, mapDeliverySummary, requestedDeliverables } from '../scripts/atlas-eval/deliverables.mjs';
import { loadSets, questionOf } from '../scripts/atlas-eval/lab.mjs';

const root = resolve(import.meta.dirname, '..');
const rules = { callKey: (name) => name, cutStops: {} };

test('every selected map remains in the denominator before Atlas can act', () => {
  const answers = askable('all');
  const targets = answers.filter(q => requestedDeliverables(q).some(row => row.kind === 'map'));
  assert.ok(targets.length > 0);
  for (const unmeasured of ['deadline', 'not_reached', 'not_signed_in', 'dry_run', 'no_observation', 'page_error', 'harness_timeout']) {
    const turns = answers.map(q => evaluationTurn(q, { measured: false, unmeasured }, rules));
    const maps = mapDeliverySummary(turns);
    assert.equal(maps.mapTasks, targets.length, unmeasured);
    assert.equal(maps.firstUnobserved, targets.length, unmeasured);
    assert.equal(maps.delivered, 0, unmeasured);
    const completion = completionRateOf(turns.map(row => row.deliverables));
    assert.equal(completion.unobservedTurns, answers.filter(q => requestedDeliverables(q).length).length);
  }
});

test('a completed table cannot certify a mixed request with no map observation', () => {
  const q = { id: 'storm-drain-audit', text: 'Show the drainage line with an inventory of inlets.', sendable: true, deliverables: [
    { kind: 'map', mapState: { objects: [{ kind: 'line', count: { min: 1 } }] } },
    { kind: 'result', capability: 'geo.query' },
  ] };
  const obs = { measured: true, completion: 'complete', operations: [{ capabilityId: 'geo.query', status: 'completed' }], snapshot: { objects: { items: [] } } };
  const turn = evaluationTurn(q, obs, rules);
  assert.deepEqual(turn.deliverables.rows.map(r => r.verdict), ['absent', 'present']);
  assert.equal(turn.deliverables.falseCompletion, true);
  assert.equal(turn.mapDelivery.displayed, 'unobserved');
  assert.equal(mapDeliverySummary([turn]).mapTasks, 1);
});

test('an open case with an accepted map remains even without a map answer', () => {
  const [q] = askable('open');
  const obs = { measured: true, completion: 'complete', operations: [],
    measurement: { row: { map_requested_at_acceptance: true, map_requested: true, map_outcome: null } } };
  const turn = evaluationTurn(q, obs, rules, {});
  assert.equal(turn.review.map.accepted, true);
  assert.equal(turn.review.map.requiredAtEnd, true);
  assert.equal(turn.mapDelivery.displayed, 'unobserved');
});
test('open cases resolve to the same case in the CLI and the offline replay', () => {
  const [q] = askable('open');
  assert.ok(q);
  const cassette = cassetteOf(q, { measured: true, stopped: 'answered', calls: [], replies: [{ text: 'A result.' }], dispatches: [] },
    { failures: [], metrics: {} }, { url: 'http://localhost/', when: '2026-12-01' });
  assert.deepEqual(cassette.question, { set: 'open', id: q.id });
  assert.equal(questionOf(loadSets(root), cassette).text, q.text);
  assert.equal(cassette.origin.kind, 'recorded');
});

test('manual review retains the published observation and uses distinct owner and browser receipts', () => {
  const q = askable('records').find(row => row.id === 'rail-tokyo-osaka');
  const spendPolicy = { account: 'standard', reservation: 'reserved', requestCostCapMicros: 3_000_000 };
  const split = { parent_journal_micros: 120, child_journal_micros: 40, durable_job_micros: 10 };
  const observation = { measured: true, stopped: 'output_unmet', completion: 'partial', reply: 'Here is the duration.', operations: [],
    measurement: {
      row: { first_useful_ms: 123, total_ms: 390, model_calls: 2, delegated_tasks: 1, cost_micros: 151, delegated_cost_micros: 31,
        cost_known: true, effortStages: [{ spendPolicy }] },
      requestAccounting: { cost_micros: 170, cost_known: true, attempts: 1, jobs: 1, cost_split: split },
    } };
  const turn = evaluationTurn(q, observation, rules, { before: { screenshot: { file: 'answer.png' }, delivery: { adoptedObjectIds: ['original-line'] } } });
  assert.equal(turn.review.request.text, q.text);
  assert.equal(turn.review.origin.kind, 'published-manual-record');
  assert.deepEqual(turn.review.origin.observedDefect, q.recordedDefect);
  assert.deepEqual(turn.review.attempt.cost.owner.split, split);
  assert.equal(turn.review.attempt.cost.browser.rootMicros, 120);
  assert.equal(turn.review.attempt.cost.browser.childMicros, 31);
  assert.deepEqual(turn.review.attempt.cost.spendPolicy, [spendPolicy]);
  assert.equal(turn.review.attempt.firstUsefulMs, 123);
  assert.deepEqual(turn.review.screen.delivery.adoptedObjectIds, ['original-line']);
  assert.equal(evaluationTurn(q, observation, rules, {}).review.recovery, null);
});

test('first five candidates are counted by display position even through a tie', () => {
  const reach = { byQuestion: [{ expected: [{ id: 'first', rank: 1, position: 1 }, { id: 'sixth', rank: 1, position: 6 }] }] };
  const report = offlineReport({ replay: [], reach, at: '2026-12-01' });
  assert.equal(report.reach.reachedInFirstFive, 1);
  assert.equal(report.reach.reachedAtRankFiveOrBetter, 2);
});

test('manual capture reads and screenshots the same turn before and after browser reload', async () => {
  const events = [];
  const text = 'Show the original map.';
  let reloaded = false, downloadListener;
  const build = 'a'.repeat(40);
  const delivery = { adoptedObjectIds: ['original-line'], surfaces: [{ source: 'draw1', kind: 'map.object', state: 'drawn' }] };
  const S = {
    boot: async () => { events.push('boot'); },
    page: {
      on(name, listener) { assert.equal(name, 'download'); downloadListener = listener; },
      off(name, listener) { assert.equal(name, 'download'); assert.equal(listener, downloadListener); downloadListener = null; },
      url: () => 'https://example.test/map/',
      request: { get: async url => {
        assert.equal(url, 'https://example.test/map/build-info.json');
        return { ok: () => true, json: async () => ({ sha: build }) };
      } },
      async waitForFunction(fn, arg) {
        if (fn === PAGE.restoredAnswer) { assert.equal(arg, 17); events.push('recovered'); }
        if (fn === PAGE.restoredSurfaces) assert.deepEqual(arg, { turn: 17, expected: [['map.object', 1]] });
      },
      async evaluate(fn, arg) {
        if (fn === PAGE.ask) {
          assert.equal(arg.text, text);
          events.push('ask');
          downloadListener({ suggestedFilename: () => 'observed.csv', saveAs: async () => { throw new Error('fixture refusal'); } });
          return { ms: 10 };
        }
        if (fn === PAGE.readDelivery) { assert.equal(arg, 17); return reloaded ? { ...delivery, restored: true } : delivery; }
        if (fn === PAGE.observe) {
          if (reloaded) assert.deepEqual(arg, { sections: ['objects'], turn: 17 });
          return { turn: { question: text, turnId: 17, status: 'answered' }, answerSurface: { text: 'Result' }, calls: [], snapshot: { objects: { items: [] } } };
        }
        assert.notEqual(fn, PAGE.press);
      },
      async screenshot({ path }) { events.push(reloaded ? 'reloaded-image' : 'answered-image'); assert.match(path, /original-(answered|reloaded)\.png$/); },
      async reload() { reloaded = true; events.push('reload'); },
    },
  };
  const result = await askOnFreshPage(S, text, { patienceMs: 2000, sections: ['objects'], manual: { id: 'original', outDir: root } });
  assert.deepEqual(events, ['boot', 'ask', 'answered-image', 'reload', 'recovered', 'reloaded-image']);
  assert.deepEqual(result.capture.before.delivery.adoptedObjectIds, ['original-line']);
  assert.equal(result.capture.after.delivery.restored, true);
  assert.equal(result.capture.after.mapReady, true);
  assert.equal(result.capture.before.frontend.sha, build);
  assert.equal(result.capture.after.frontend.sha, build);
  assert.deepEqual(result.capture.before.exports, [{ name: 'observed.csv', unavailable: 'download_unavailable' }]);
});

test('manual provider observation reads events from the exact linked durable request', async () => {
  const priorWindow = globalThis.window;
  const at = '2026-12-01T10:00:00Z';
  globalThis.window = { sb: { from(table) {
    if (table === 'atlas_jobs') return {
      select(fields) {
        assert.equal(fields, 'id,status');
        return { eq(column, key) {
          assert.deepEqual([column, key], ['request_key', 'request-1']);
          return { limit: async () => ({ data: [{ id: 'job-1', status: 'done' }] }) };
        } };
      },
    };
    assert.equal(table, 'atlas_job_events');
    const query = {
      select(fields) { assert.equal(fields, 'job_id,at,data'); return query; },
      in(column, ids) { assert.deepEqual([column, ids], ['job_id', ['job-1']]); return query; },
      eq(column, value) { assert.deepEqual([column, value], ['kind', 'task.provider']); return query; },
      order(key) { assert.equal(key, 'id'); return query; },
      async limit() {
        return { data: [{ job_id: 'job-1', at, data: { task: 'verify', round: 2, model: 'provider-model-v2', confirmedMicros: 12,
          usage: { cached_read: 35 }, conditionsVersion: 3 } }] };
      },
    };
    return query;
  } } };
  try {
    const receipt = await PAGE.jobProviderStages('request-1');
    assert.equal(receipt.state, 'observed');
    assert.deepEqual(receipt.stages, [{ jobId: 'job-1', at, task: 'verify', round: 2,
      modelReported: 'provider-model-v2', effectiveEffort: null, confirmedMicros: 12,
      usage: { cached_read: 35 }, conditionsVersion: 3 }]);
  } finally {
    if (priorWindow === undefined) delete globalThis.window;
    else globalThis.window = priorWindow;
  }
});
