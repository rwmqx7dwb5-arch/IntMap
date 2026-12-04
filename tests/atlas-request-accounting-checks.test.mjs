import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasTurnContinuity } from '../js/atlas-turn-continuity.js';
import { makeTurnRecorder, installTurnMetricsSink } from '../js/atlas-turn-metrics.js';
import { registerRunLedger, requestKeyFor } from '../js/atlas-run-ledger.js';
import { makeJobsClient } from '../js/atlas-jobs-client.js';
import { requestCutNote } from '../js/atlas-msg-tools.js';
import { makeAtlasAgent } from '../js/atlas-agent.js';

test('a stopped attachment request, its resumed worker and job share ownership across distinct attempts', async () => {
  const first = 'atlas-first', second = 'atlas-second';
  const stopped = { completion: 'partial', stopped: 'budget' };
  const checkpoint = makeAtlasTurnContinuity().checkpoint(stopped, {}, 1, 'read my attachment', null, first);
  const saved = [];
  const record = (turnKey, requestKey, question) => makeTurnRecorder({ turnKey, requestKey, question, emit: ({ row }) => saved.push(row.task_key) });
  record(first, first, '').recordAnswer(stopped, first);
  const resumed = record(second, checkpoint.requestKey, 'Continue from where you stopped.');
  const release = registerRunLedger(second, {}, checkpoint.requestKey);
  try {
    const client = makeJobsClient({ endpoint: 'https://example.test', fetch: async (_, req) => {
      assert.equal(JSON.parse(req.body).requestKey, first);
      return { ok: true, json: async () => ({ jobId: 'durable-job' }) };
    } });
    await client.start({ tasks: [], idem: 'job-attempt', requestKey: requestKeyFor(second) });
    resumed.recordAnswer({ completion: 'complete' }, second);
  } finally { release(); }
  record('new', 'new', 'Continue from where you stopped.').recordAnswer(stopped, 'new');
  assert.deepEqual(saved, [first, first, 'new']);
});

test('the stop card reads cumulative spend after its own measurement is persisted', async () => {
  let listener;
  const calls = [];
  const rpc = async (name, args) => {
    calls.push([name, args]);
    return { data: name === 'atlas_request_accounting' ? { cost_micros: 62000, cost_known: false } : true };
  };
  installTurnMetricsSink((_, cb) => { listener = cb; }, () => ({ rpc }));
  const cost = await new Promise((resolve) => listener({ detail: { turn: 'attempt2', row: { task_key: 'request1' }, onRequestCost: resolve } }));
  assert.deepEqual(calls.map(([name]) => name), ['log_atlas_turn_metrics', 'atlas_request_accounting']);
  assert.equal(calls[1][1].p_request, 'request1');
  assert.deepEqual(cost, { cost_micros: 62000, cost_known: false });
});

test('the stop card distinguishes the ways a new attempt can or cannot free room', () => {
  const agent = makeAtlasAgent();
  const stops = {
    request_cost: ['request’s remaining budget', false], day_cost: ['daily AI spending limit', false],
    provider_quota: ['AI provider’s quota', false], spend_ceiling: ['shared AI quota', false],
    turn_cost: ['budget for this attempt', true], turn_calls: ['attempt reached its AI call limit', true],
  };
  for (const [budgetCode, [reason, mayContinue]] of Object.entries(stops)) {
    assert.equal(agent.isBudgetStop({ code: budgetCode }), true);
    assert.equal(agent.canContinueBudgetStop(budgetCode), mayContinue);
    const html = String(requestCutNote('budget', { cost_micros: 187500, cost_known: true },
      { budgetCode, budgetBlocked: !mayContinue, unfinished: true }, en => en, String));
    assert.ok(html.includes(reason));
    assert.ok(html.includes('$0.1875'));
    assert.equal(html.includes('atl-cut-go'), mayContinue);
  }
});

test('a lost settlement response retries the same immutable hold without opening a new reservation', async () => {
  const { settleSpend } = await import('../supabase/functions/_shared/ai-ledger.js');
  const calls = [];
  const db = { rpc: async (name, args) => {
    calls.push([name, structuredClone(args)]);
    return calls.length === 2 ? { data: null, error: new Error('response interrupted') } : { data: true };
  } };
  assert.equal(await settleSpend(db, { id: 'account' }, 'hold-44', 90, 10, 'request-a'), 'settled');
  assert.deepEqual(calls.map(([name]) => name), ['note_atlas_request_settlement', 'settle_atlas_request_spend', 'settle_atlas_request_spend']);
  assert.deepEqual(calls.map(([, args]) => args), Array(3).fill({ p_user: 'account', p_request: 'request-a', p_hold: 'hold-44', p_actual: 10 }));
  calls.length = 0;
  assert.equal(await settleSpend({ rpc: async (name) => { calls.push(name); return { error: true }; } }, { id: 'account' }, 'legacy-turn', 90, 10), 'error');
  assert.deepEqual(calls, ['settle_ai_spend']);
});
