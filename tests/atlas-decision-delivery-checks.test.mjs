import assert from 'node:assert/strict';
import test from 'node:test';
import { runCase } from './helpers/ai-proxy-contract-cases.mjs';
import { bindDecisionReplayKey, runHeldAnswer } from '../supabase/functions/ai-proxy/replay.ts';
import { turnCostCapMicros } from '../supabase/functions/ai-proxy/config.ts';
import { decisionJobMicros } from '../supabase/functions/ai-proxy/providers/liquid-decisions.ts';
import { TASKS } from '../supabase/functions/ai-proxy/tasks/index.ts';

const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key', LIQUID_API_KEY: 'test-liquid' };
const entry = new URL('../supabase/functions/ai-proxy/index.ts', import.meta.url).href;
const user = { id: 'test-user' };
const turn = 'test-turn-0001';
const headers = { authorization: 'Bearer jwt', 'x-intmap-turn': turn };
const choice = (id) => ({ type: 'choice', choice: id, probabilities: { [id]: 0.97 } });
const selected = (ids) => ({ type: 'choice', choices: ids, probabilities: Object.fromEntries(ids.map((id) => [id, 0.97])) });
const provider = (answers) => ({ json: { model: 'd1.3-ultra', answers, usage: { input_tokens: 100, output_tokens: 0 } } });
const label = (id = 'label_0') => provider({ category: choice(id) });
const reply = (status, wait, code) => ({ status,
  ...(wait === undefined ? {} : { headers: { 'retry-after': String(wait) } }),
  json: { error: { code, message: 'upstream private text' } },
});
const liquidCalls = (result) => result.calls.filter((call) => call.url.startsWith('https://api.liquid.ai/'));
const rpcCalls = (result, name) => result.calls.filter((call) => call.url.endsWith('/rpc/' + name));
const classified = (rows) => ({ task: 'atlas_classify', prompt: JSON.stringify({ question: 'Road status?', labels: ['open', 'closed'], rows }) });
const decide = (input) => ({ task: 'atlas_decide', prompt: JSON.stringify(input) });
const ask = (requests, extra = {}) => runCase(entry, { env, requests, ...extra });

test('the signed-in Edge route validates the observed multiple-choice response and preserves singular results', async () => {
  const input = { mode: 'select', multiple: true, question: 'Select the fruits', candidates: ['apples', 'carrots', 'pears'],
    candidateIds: ['a-1', 'c-2', 'p-3'] };
  const requests = [
    { body: decide(input), provider: [provider({ selection: selected(['candidate_0', 'candidate_2']) })] },
    { body: decide(input), provider: [provider({ selection: selected([]) })] },
    { body: decide(input), provider: [provider({ selection: selected(['insufficient']) })] },
    { body: decide(input), provider: [provider({ selection: selected(['candidate_2', 'insufficient']) })] },
    { body: decide(input), provider: [provider({ selection: selected(['candidate_30']) })] },
    { body: decide(input), provider: [provider({ selection: selected(['candidate_0', 'candidate_0']) })] },
    { body: decide(input), provider: [provider({ selection: { type: 'choice', choices: ['candidate_0'], probabilities: { candidate_0: 3 } } })] },
    { body: decide({ question: input.question, candidates: input.candidates }), provider: [provider({ selection: choice('candidate_1') })] },
  ];
  const [match, empty, insufficient, some, unknown, duplicate, invalid, single] = await ask(requests.map((request) => ({ headers, user, ...request })));
  assert.deepEqual(JSON.parse(match.body.text), {
    choices: ['a-1', 'p-3'], matches: [{ id: 'a-1', probability: 0.97 }, { id: 'p-3', probability: 0.97 }], status: 'matched',
  });
  assert.deepEqual(JSON.parse(empty.body.text), { choices: [], matches: [], status: 'no_match' });
  assert.deepEqual(JSON.parse(insufficient.body.text), { choices: [], matches: [], status: 'insufficient' });
  assert.deepEqual(JSON.parse(some.body.text), {
    choices: ['p-3'], matches: [{ id: 'p-3', probability: 0.97 }], status: 'partial_evidence',
  });
  for (const failure of [unknown, duplicate, invalid]) assert.equal(failure.body.error, 'invalid_structured_output');
  assert.deepEqual(JSON.parse(single.body.text), { index: 1, probability: 0.97 });
  const [{ body }] = liquidCalls(match);
  assert.equal(body.questions.selection.multiple, true);
  assert.equal(body.model, 'd1.3-ultra');
  assert.equal(Object.hasOwn(body.questions.selection.criteria, 'no_match'), false);
  assert.equal(Object.hasOwn(liquidCalls(single)[0].body.questions.selection, 'multiple'), false);
});

test('the adapter decodes several typed questions against one state and validates every answer', async () => {
  const { readDecisions, choice: question } = await import('../supabase/functions/ai-proxy/decision-plan.ts');
  const state = 'A🚧2026年。';
  const job = { state, questions: { applies: question('Choose all', { a: 'First', b: 'Second' }, true),
    passage: { type: 'spans', instructions: 'When?', max: 3 } } };
  const passage = { type: 'spans', spans: [{ text: '2026年', span: [2, 7], found: 0.98 }], count: 1, at_least: false };
  const decoded = readDecisions(job, { applies: selected(['a', 'b']), passage });
  assert.deepEqual(decoded.selections.applies.map(({ value }) => value), ['a', 'b']);
  assert.equal(decoded.passages.passage.spans[0].text, '2026年');
  assert.equal(readDecisions(job, { applies: selected(['a', 'b']) }), null);
});

test('partial classification gives ordered success, input errors, throttling, outages and unstarted rows', async () => {
  const body = classified(['one', 'two', 'three', 'four', 'five', 'six']);
  const [result] = await ask([{ headers, user, body, provider: [
    label(), reply(400), reply(429, 60, 'rate_limit_exceeded'), reply(503, 40, 'server_is_overloaded'),
  ] }]);
  assert.equal(result.status, 200);
  assert.equal(liquidCalls(result).length, 4);
  assert.deepEqual(result.body.meta.decisionProgress, { completed: 1, total: 6 });
  assert.equal(result.body.meta.status, "incomplete");
  assert.deepEqual(JSON.parse(result.body.text).rows, [
    { status: 'classified', label: 'open', probability: 0.97 },
    { status: 'failed', reason: 'provider_input', retryable: false, providerStatus: 400 },
    { status: 'failed', reason: 'provider_rate_limit', retryable: true, providerStatus: 429, retryAfterMs: 60000 },
    { status: 'failed', reason: 'provider_unavailable', retryable: true, providerStatus: 503, retryAfterMs: 40000 },
    ...Array(2).fill({ status: 'pending', reason: 'provider_rate_limit', retryable: true, providerStatus: 429, retryAfterMs: 60000 }),
  ]);
  assert.doesNotMatch(JSON.stringify(result.body), /upstream private text/);
});

test('only eligible failed calls are retried, and an unmetered upstream failure keeps its budget reserved', async () => {
  const body = classified(['one']);
  const cases = [
    [reply(429, 0, 'rate_limit_exceeded'), label()],
    [reply(503, 0, 'server_is_overloaded'), label()],
    [reply(503, 0, 'unknown'), label()],
    [reply(403), label()],
    [reply(402), label()],
  ];
  const [rate, capacity, outage, auth, quota] = await ask(cases.map((provider) => ({
    headers, user, body, provider, rpc: { refund_ai_turn: 'refunded' },
  })));
  for (const recovered of [rate, capacity]) {
    assert.equal(liquidCalls(recovered).length, 2);
    assert.equal(recovered.body.meta.retries, 1);
    assert.equal(JSON.parse(recovered.body.text).rows[0].label, 'open');
  }
  for (const [result, reason] of [[outage, 'provider_unavailable'], [auth, 'provider_auth'], [quota, 'provider_quota']]) {
    assert.equal(liquidCalls(result).length, 1);
    assert.equal(JSON.parse(result.body.text).rows[0].reason, reason);
    assert.equal(rpcCalls(result, 'refund_ai_turn').length, 1);
    assert.equal(result.body.charged, false);
    assert.equal(result.body.used, 0);
  }
});

test('a non-batch rate limit exposes the upstream Retry-After without waiting beyond its deadline', async () => {
  const [result] = await ask([{ headers, user, body: decide({ question: 'When?', text: 'Built in 2024.' }),
    provider: [reply(429, 90, 'rate_limit_exceeded')] }]);
  assert.equal(result.status, 503);
  assert.equal(result.body.error, 'provider_rate_limit');
  assert.equal(result.body.retryable, true);
  assert.equal(result.headers['retry-after'], '90');
  assert.equal(liquidCalls(result).length, 1);
});

test('a partial batch fits the reserved paid budget and reports rows that could not be admitted', async () => {
  const body = classified(['one', 'two', 'six']);
  const plan = TASKS.get('atlas_classify').decision.prepare(body.prompt);
  const firstCost = decisionJobMicros(plan.jobs[0]);
  const cap = turnCostCapMicros(() => '');
  const reserve_ai_spend = { seq: [
    [{ allowed: false, spent_micros: cap - firstCost, scope: 'turn' }],
    [{ allowed: true }],
  ] };
  const [result] = await ask([{ headers, user, body, rpc: { reserve_ai_spend }, provider: [label()] }]);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.meta.decisionProgress, { completed: 1, total: 3 });
  assert.equal(rpcCalls(result, 'reserve_ai_spend')[1].body.p_micros, firstCost);
  assert.equal(liquidCalls(result).length, 1);
  assert.deepEqual(JSON.parse(result.body.text).rows.slice(1), Array(2).fill({
    status: 'pending', reason: 'turn_cost', retryable: false,
  }));
});

test('transport replay is scoped to the authenticated user and input; a fresh attempt continues only missing rows', async () => {
  const body = classified(['already answered', 'during outage']);
  const first = { headers: { ...headers, 'x-intmap-replay': 'decision-attempt-one' }, user, body,
    provider: [label(), reply(429, 60, 'rate_limit_exceeded')] };
  const requests = [
    first,
    { ...first, body: { prompt: body.prompt, task: body.task }, provider: [] },
    { ...first, body: classified(['different input']), provider: [label('label_1')] },
    { ...first, user: { id: 'another-user' }, provider: [label('label_1'), label('label_1')] },
    { ...first, user: null, provider: [] },
    { ...first, headers: { ...headers, 'x-intmap-replay': 'decision-attempt-two' }, body: classified(['during outage']), provider: [label('label_1')] },
  ];
  const [partial, replay, different, otherUser, unauthenticated, continuation] = await ask(requests, { holdAnswers: true });
  assert.deepEqual(partial.body.meta.decisionProgress, { completed: 1, total: 2 });
  assert.equal(replay.body.text, partial.body.text);
  assert.equal(replay.body.charged, false);
  assert.deepEqual(replay.body.meta.replay, { kind: 'replayed', attempts: 1 });
  assert.equal(liquidCalls(replay).length, 0);
  assert.equal(rpcCalls(replay, 'consume_ai_turn').length, 0);
  assert.equal(rpcCalls(replay, 'reserve_ai_spend').length, 0);
  assert.equal(liquidCalls(different).length, 1);
  assert.notEqual(rpcCalls(different, 'claim_ai_answer')[0].body.p_key, rpcCalls(partial, 'claim_ai_answer')[0].body.p_key);
  assert.equal(liquidCalls(otherUser).length, 2);
  assert.equal(unauthenticated.status, 401);
  assert.equal(rpcCalls(unauthenticated, 'claim_ai_answer').length, 0);
  assert.deepEqual(liquidCalls(continuation).map(({ body }) => body.state), ['during outage']);
  assert.deepEqual(continuation.body.meta.decisionProgress, { completed: 1, total: 1 });
});

test('a receipt lookup failure cannot buy a duplicate decision or consume a turn', async () => {
  const body = classified(['one']);
  const [result] = await ask([{ headers: { ...headers, 'x-intmap-replay': 'decision-attempt-one' }, user, body,
    rpc: { claim_ai_answer: { error: 'test' } } }]);
  assert.equal(result.status, 503);
  assert.equal(result.body.retryable, true);
  assert.equal(result.body.meta.replay.kind, 'unheld');
  assert.equal(liquidCalls(result).length, 0);
  assert.equal(rpcCalls(result, 'consume_ai_turn').length, 0);
});

test('a storage key sent back verbatim cannot bypass the decision payload check', async () => {
  const input = classified(['one']);
  const key = 'decision-attempt-one';
  const storedKey = await bindDecisionReplayKey(key, input, ['d1.3-ultra', '', turn, '', 'independent', '']);
  const [result] = await ask([{ headers: { ...headers, 'x-intmap-replay': storedKey }, user,
    body: classified(['alternate input']), provider: [label()] }], { holdAnswers: true });
  assert.equal(rpcCalls(result, 'claim_ai_answer').length, 0);
  assert.equal(rpcCalls(result, 'peek_ai_answer').length, 0);
  assert.equal(liquidCalls(result)[0].body.state, 'alternate input');
});

test('two simultaneous deliveries share one run and wait for its settled receipt', async () => {
  let stored;
  let runs = 0;
  let release;
  const complete = new Promise((resolve) => { release = resolve; });
  let first;
  const seen = new Promise((resolve) => { first = resolve; });
  const db = { async rpc(name, args) {
    if (name === 'claim_ai_answer') {
      if (stored) return { data: [{ ...stored, outcome: stored.state }] };
      stored = { state: 'running', attempts: 1 };
      return { data: [{ outcome: 'claimed', attempts: 1 }] };
    }
    if (name === 'peek_ai_answer') {
      first();
      // Simulate the next successful read of the database after the first request settles.
      await complete;
      await new Promise((resolve) => setImmediate(resolve));
      return { data: [stored] };
    }
    if (name === 'finish_ai_answer') {
      stored = { state: 'done', attempts: 1, status: args.p_status, body: args.p_body };
      return { data: true };
    }
    return { data: true };
  } };
  const run = async () => { runs++; await complete; return { status: 200, body: { text: 'already selected' } }; };
  const one = runHeldAnswer(db, user.id, turn, 'key', run, { protectsSpend: true });
  const two = runHeldAnswer(db, user.id, turn, 'key', run, { protectsSpend: true });
  await seen;
  release();
  const [original, copy] = await Promise.all([one, two]);
  assert.equal(runs, 1);
  assert.equal(original.body.text, copy.body.text);
  assert.equal(copy.body.meta.replay.kind, 'replayed');
});
