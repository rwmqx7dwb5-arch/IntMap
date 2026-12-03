import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { makeWorkerExecutor } from '../js/atlas-delegate.js';
import { makeAtlasTurnContinuity } from '../js/atlas-turn-continuity.js';
import { normalizeTurn } from '../supabase/functions/ai-proxy/turn.ts';
import { callOpenAI } from '../supabase/functions/ai-proxy/providers/openai.ts';
import { runJob, WORKER_WINDOW_MS } from '../supabase/functions/_shared/atlas-job-runner.js';
import { fakeDb } from './helpers/atlas-job-runner-db.mjs';
import { makeAtlasTurnResults } from '../js/atlas-turn-results.js';
import { contractKey, normaliseContract, planJob, workerPrompt } from '../js/atlas-job-core.js';
import { planOutline, runLongform } from '../js/atlas-longform.js';

test('call identity preserves payload spelling, whitespace and list order across reordered object keys', () => {
  const { callKey } = makeAtlasTurnResults();
  const args = { args: { rows: [['MW', '  quoted  '], ['mW', 'quoted']], flag: true }, id: 'data.table' };
  const key = (a) => callKey('run_capability', a);
  assert.equal(key(args), key({ id: args.id, args: { flag: true, rows: args.args.rows } }));
  for (const rows of [[['mW', '  quoted  '], ['mW', 'quoted']], [['MW', 'quoted'], ['mW', 'quoted']], args.args.rows.toReversed()]) {
    assert.notEqual(key(args), key({ ...args, args: { ...args.args, rows } }));
  }
});

test('contracts keep the entire goal and return requirements, and distinguish input order and roles', () => {
  const raw = { goal: 'request '.repeat(460) + 'last condition', returns: 'requirement '.repeat(110) + 'last field',
    inputs: [{ from: 'a', role: 'numerator' }, { from: 'b', role: 'denominator' }] };
  const c = normaliseContract(raw).contract;
  const prompt = workerPrompt(c, [], {});
  assert.match(prompt, /last condition/);
  assert.match(prompt, /last field/);
  assert.notEqual(contractKey(c), contractKey(normaliseContract({ ...raw, goal: raw.goal + ' revised' }).contract));
  assert.notEqual(contractKey(c), contractKey(normaliseContract({ ...raw, inputs: raw.inputs.toReversed() }).contract));
  assert.notEqual(contractKey(c), contractKey(normaliseContract({ ...raw, inputs: [{ ...raw.inputs[0], role: 'denominator' }, raw.inputs[1]] }).contract));
});

test('durable jobs preserve aliases in inputs, paths and schema-declared dataset slots', () => {
  const duplicate = { kind: 'capability', capability: 'acquire', args: { query: 'x' } };
  const result = planJob([{ ...duplicate, id: 'original' }, { ...duplicate, id: 'alias' },
    { id: 'analysis', kind: 'capability', capability: 'analyse', args: { datum: '@alias:data.rows', datasets: ['alias'], literal: 'alias' } },
    { id: 'worker', goal: 'inspect the source', inputs: [{ from: 'alias' }] }],
  { kinds: ['worker', 'capability'], capabilityOk: () => true, datasetSlots: (id) => id === 'analyse' ? ['datasets'] : [] });
  assert.ok(result.ok, result.error);
  assert.deepEqual(result.tasks.map((t) => t.id), ['original', 'analysis', 'worker']);
  assert.deepEqual(result.tasks[1].deps, ['original']);
  assert.deepEqual(result.tasks[2].deps, ['original']);
  assert.equal(result.tasks[1].contract.args.literal, 'alias');
});

test('failed longform resumption retains saved partial text and has a fresh bounded allotment of continuations', async () => {
  const plan = planOutline({ sections: [{ title: 'Scope', goal: 'Explain scope' }] });
  const records = new Map();
  const store = { read: (k) => structuredClone(records.get(k)), write: (k, v) => records.set(k, structuredClone(v)) };
  const cut = { text: 'partial opening ', meta: { incompleteReason: 'max_output_tokens' } };
  const first = await runLongform({ plan, store, maxContinues: 0, ask: async () => cut });
  assert.equal(first.remaining, 1);
  const failed = await runLongform({ plan, store, ask: async () => { throw new Error('connection lost'); } });
  assert.equal(failed.remaining, 1);
  assert.equal(failed.chapters[0].text, cut.text);
  let calls = 0;
  const further = await runLongform({ plan, store, maxContinues: 1, ask: async () => { calls++; return cut; } });
  assert.equal(calls, 1);
  assert.equal(further.remaining, 1);
  const final = await runLongform({ plan, store, ask: async (p) => {
    assert.match(p, /partial opening/);
    return { text: 'closing.', meta: {} };
  } });
  assert.equal(final.remaining, 0);
  assert.equal(final.state, 'done');
});


test('provider phases and search receipts survive the real Responses adapter; a schema-only refusal changes only the format', async () => {
  const seen = [];
  const previous = { type: 'message', role: 'user', content: 'First request' };
  const finish = (phase, text) => ({ type: 'message', role: 'assistant', phase, content: [{ type: 'output_text', text }] });
  const replies = [
    [200, { status: 'completed', output: [{ type: 'reasoning', id: 'rs_a', encrypted_content: 'opaque' }, { type: 'web_search_call', id: 'ws_a', action: { sources: [{ url: 'https://example.org/source', title: 'source' }] } }, finish('commentary', 'Checking.'), { type: 'function_call', call_id: 'call_a', name: 'find_capability', arguments: '{}' }] }],
    [400, { error: { code: 'invalid_json_schema', param: 'text.format.schema', message: 'Bad schema' } }],
    [200, { status: 'completed', input_transformations: [{ type: 'reasoning.remove', id: 'rs_a', reason: 'prefix_mismatch' }], output: [finish('final_answer', 'Finished.')] }],
    [400, { error: { code: 'item_not_found', param: 'input[3].id', message: 'Stored item is unavailable' } }],
    [200, { status: 'completed', output: [finish('final_answer', 'Finished with receipt.')] }],
  ];
  const keep = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    seen.push(JSON.parse(init.body));
    const [status, body] = replies.shift();
    return Response.json(body, { status });
  };
  const ask = (input) => callOpenAI('gpt-6.2-sol', 'test', '', 'system', [], [], [], true, 256, true, false, 'low', 'auto', true,
    { type: 'json_schema', name: 'test', schema: { type: 'object' } }, normalizeTurn({ protocol: 2, input }), 'cache',
    { ceiling: { take: async () => ({ ok: true }) }, add() {}, startedAt: Date.now() });
  try {
    const a = await ask([previous]);
    assert.equal(a.output.find((i) => i.type === 'message').phase, 'commentary');
    assert.equal(a.output.find((i) => i.type === 'item_reference').searchReceipt.original.action.sources[0].url,
      'https://example.org/source');
    const replay = [previous, ...a.output, { type: 'function_call_output', call_id: 'call_a', output: 'result' }];
    const b = await ask(replay);
    assert.equal(b.output[0].phase, 'final_answer');
    assert.equal(b.inputTransformations[0].reason, 'prefix_mismatch');
    assert.equal(seen[1].text.format.type, 'json_schema');
    assert.equal(seen[2].text.format.type, 'json_object');
    assert.deepEqual({ ...seen[1], text: seen[2].text }, seen[2]);
    assert.equal(seen[2].input.find((row) => row.content === 'Checking.').phase, 'commentary');
    await ask([...replay, ...b.output]);
    assert.ok(seen[4].input.some((i) => i.type === 'reasoning'));
    const receipt = seen[4].input.find((i) => i.role === 'user' && /^\[ATLAS SEARCH RECEIPT: /.test(i.content));
    assert.ok(receipt);
    const evidence = JSON.parse(receipt.content.split('\n').at(-1));
    assert.deepEqual(evidence.map(({ url }) => url), ['https://example.org/source']);
    assert.ok(!seen[4].input.some((i) => i.type === 'item_reference'));
  } finally { globalThis.fetch = keep; }
});

test('compaction keeps every previously sent output byte-identical if still replayed', () => {
  const agent = makeAtlasAgent();
  const wire = {};
  const steps = Array.from({ length: 6 }, (_, i) => [
    { role: 'assistant', items: [{ type: 'message', role: 'assistant', phase: 'commentary', content: 'step ' + i },
      { type: 'function_call', call_id: 'id_' + i, name: 'lookup', arguments: '{}' }] },
    { role: 'tool', content: [{ id: 'id_' + i, ok: true, message: 'x'.repeat(45000) + 'tail_' + i }] },
  ]);
  const transcript = [{ role: 'user', content: 'request' }];
  const held = new Map();
  for (const step of steps) {
    transcript.push(...step);
    const built = agent.composeInput({ wire, request: 'request', transcript });
    for (const { call_id, output } of built.input.filter((row) => row.type === 'function_call_output')) {
      if (held.has(call_id)) assert.equal(output, held.get(call_id));
      held.set(call_id, output);
    }
    if (steps.at(-1) === step) {
      assert.ok(built.trim.foldedSteps > 0);
      assert.match(built.input.map((row) => row.content).join('\n'), /CONTINUATION CHECKPOINT[\s\S]*id_0[\s\S]*read_result|CONTINUATION CHECKPOINT[\s\S]*read_result[\s\S]*id_0/);
      assert.match(held.get('id_5'), /tail_5/);
    }
  }
});

test('the shared verifier sees an incomplete final and an empty-answer recovery; a later complete final clears the continuation', async () => {
  const agent = makeAtlasAgent();
  const answers = [];
  const verify = (ctx) => { answers.push(ctx); return { unmet: ctx.text === 'Everything was listed.' ? [{ need: 'list the actual records', why: 'the records are absent' }] : [], met: [{ need: 'answer', how: 'read the text' }] }; };
  const out = await agent.runTurn({ request: 'List the actual records', tools: {}, execute: async () => ({}), verify, model: async () => ({ text: 'Rows 1–3…', finish: { status: 'incomplete', reason: 'max_output_tokens' } }) });
  assert.equal(out.completion, 'partial');
  assert.equal(answers[0].finish.reason, 'max_output_tokens');
  const stored = makeAtlasTurnContinuity().checkpoint(out, null, 'one', 'List the actual records', null, 'key', {});
  assert.equal(stored.unfinished, true);
  assert.match(makeAtlasTurnContinuity().resumeRequest('List the actual records', stored, false), /Rows 1–3/);
  const done = await agent.runTurn({ request: 'List the actual records', resume: stored, tools: {}, execute: async () => ({}), verify,
    model: async () => ({ text: 'Here are the remaining rows.', finish: { status: 'complete', reason: null } }) });
  assert.equal(done.outputIncomplete, false);
  assert.equal(done.completion, 'complete');
  const recovered = await agent.runTurn({ request: 'List the actual records', tools: {}, execute: async () => ({}), verify,
    model: async (req) => ({ text: req.final ? 'Everything was listed.' : '' }) });
  assert.equal(answers.at(-1).text, 'Everything was listed.');
  assert.equal(recovered.completion, 'partial');
});

test('child requests keep newest tail and the continuation cue below the real prompt fence', async () => {
  const seen = [];
  const worker = makeWorkerExecutor({
    maxCalls: 7,
    ask: async (prompt) => {
      seen.push(prompt);
      const data = seen.length < 7 ? { calls: [{ capability: 'inspect', args: { i: seen.length } }] }
        : { summary: 'Findings', findings: [], gaps: [] };
      return { data, meta: {} };
    },
    capability: { classify: () => 'read', run: async (_id, args) => ({ ok: true, text: 'x'.repeat(29000) + ' new-tail-' + args.i }) },
  });
  const result = await worker.run({ id: 'worker', goal: 'Keep the latest observation', returns: 'Use current data', tools: ['inspect'] },
    { emit: () => ({ id: 'observed' }) });
  assert.equal(result.state, 'done');
  for (let i = 1; i < seen.length; i++) {
    assert.ok(seen[i].length <= 24000);
    assert.match(seen[i], new RegExp('new-tail-' + i));
    assert.match(seen[i], /request\(s\) left|THIS IS YOUR LAST REQUEST/);
  }
  assert.match(seen.at(-1), /OBSERVATION INDEX/);
});

test('a durable run resolves reference and dataset aliases and releases when the isolate has no full window left', async () => {
  const acquire = { kind: 'capability', capability: 'acquire' };
  const plan = planJob([{ ...acquire, id: 'input' }, { ...acquire, id: 'alias' },
    { id: 'target', kind: 'capability', capability: 'analyse', args: { raw: '@alias:data.result', datasets: ['alias'] } }],
    { kinds: ['capability'], capabilityOk: () => true, datasetSlots: () => ['datasets'] });
  const db = fakeDb(plan.tasks);
  const features = { type: 'FeatureCollection', features: [] };
  let did = 0;
  const ctx = { db, job: db.st.job, holder: 'h1', now: () => 100, budgetMs: 30000, leaseSeconds: 150,
    capabilities: { has: () => true, run: async (name, args, o) => {
      did++;
      if (name === 'analyse') {
        assert.equal(args.raw.type, 'FeatureCollection');
        assert.equal(o.outputs.get('alias').type, 'FeatureCollection');
      }
      return { ok: true, data: { result: features }, text: name };
    } },
  };
  assert.equal((await runJob({ ...ctx, deadlineAt: WORKER_WINDOW_MS })).outcome, 'more');
  assert.equal(did, 0);
  db.st.job.lease_holder = 'h2';
  assert.equal((await runJob({ ...ctx, holder: 'h2', deadlineAt: WORKER_WINDOW_MS + 1000 })).outcome, 'finished');
  assert.equal(did, 2);
  assert.equal(db.st.tasks.get('target').status, 'done');
});


test('the kernel stops before calling a capability when its before-observation was interrupted', async () => {
  const { installAtlasKernel } = await import('../js/atlas-executor.js');
  const beforeEntered = Promise.withResolvers();
  const unblock = Promise.withResolvers();
  const controller = new AbortController();
  let starts = 0;
  const descriptor = {
    id: 'test.inspect', effects: { conflictKeys: [] },
    observe: async () => { beforeEntered.resolve(); return unblock.promise; },
    execute: async () => { starts++; return { ok: true }; },
    verify: async () => ({ status: 'completed' }),
  };
  const kernel = installAtlasKernel({}, {}, { capabilities: { resolve: () => descriptor, context: () => ({}) } });
  const running = kernel.exec.execute(descriptor.id, {}, { signal: controller.signal });
  await beforeEntered.promise;
  controller.abort();
  unblock.resolve();
  assert.equal((await running).status, 'cancelled');
  assert.equal(starts, 0);
});

test('a child can resume from saved observations after the next provider request fails', async () => {
  let checkpoint;
  let calls = 0;
  let observations = 0;
  const task = { id: 'saved', goal: 'Observe station state', tools: ['inspect'] };
  const hooks = { emit: () => ({ id: 'intent' }), checkpoint: (value) => { checkpoint = structuredClone(value); } };
  const capability = { classify: () => 'read', run: async () => { observations++; return { ok: true, text: 'station signature 97C' }; } };
  const first = makeWorkerExecutor({ maxCalls: 3, capability, ask: async () => {
    if (calls++ === 0) return { data: { calls: [{ capability: 'inspect', args: {} }] } };
    throw Object.assign(new Error('network failed'), { code: 'network', status: 0 });
  } });
  const failed = await first.run(task, hooks);
  assert.equal(failed.state, 'unobservable');
  assert.equal(observations, 1);
  assert.ok(checkpoint.steps.length);
  const resumed = makeWorkerExecutor({ maxCalls: 3, capability, ask: async (prompt) => {
    assert.match(prompt, /station signature 97C/);
    return { data: { summary: 'Recovered', findings: [], gaps: [] } };
  } });
  assert.equal((await resumed.run(task, { ...hooks, resume: checkpoint })).state, 'done');
  assert.equal(observations, 1);
});

test('a durable worker reuses the paid decision after its isolate deadline, then completes the tool round', async () => {
  const plan = planJob([{ id: 'inspect', goal: 'inspect the record', tools: ['inspect'] }], { capabilityOk: () => true });
  const db = fakeDb(plan.tasks);
  const controller = new AbortController();
  let requests = 0;
  let reads = 0;
  const ctx = { db, job: db.st.job, holder: 'h1', now: () => 100, budgetMs: 30000, leaseSeconds: 150, system: '',
    money: { estimate: () => 500, actual: () => 200 },
    capabilities: { has: () => true, catalogue: () => [{ id: 'inspect' }], run: async () => {
      reads++;
      return { ok: true, text: 'stable observation' };
    } },
    callModel: async (_system, prompt) => {
      requests++;
      if (requests === 1) {
        controller.abort();
        return { text: JSON.stringify({ calls: [{ capability: 'inspect', args: {} }] }) };
      }
      assert.match(prompt, /stable observation/);
      return { text: JSON.stringify({ summary: 'Completed', findings: [], gaps: [] }) };
    },
  };
  assert.equal((await runJob({ ...ctx, signal: controller.signal })).outcome, 'more');
  assert.equal(reads, 0);
  assert.equal(db.st.tasks.get('inspect').progress.pendingCalls.length, 1);
  db.st.job.lease_holder = 'h2';
  assert.equal((await runJob({ ...ctx, holder: 'h2' })).outcome, 'finished');
  assert.equal(requests, 2);
  assert.equal(reads, 1);
});
