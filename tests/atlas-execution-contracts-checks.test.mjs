import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasTurnContinuity } from '../js/atlas-turn-continuity.js';
import { makeAtlasPlan } from '../js/atlas-plan.js';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { makeAtlasTurnResults } from '../js/atlas-turn-results.js';
import { makeDelegation, makeWorkerExecutor } from '../js/atlas-delegate.js';

import { runJob } from '../supabase/functions/_shared/atlas-job-runner.js';
import { fakeDb } from './helpers/atlas-job-runner-db.mjs';

const tool = (id, name, args = {}) => ({ id, name, arguments: args });
const read = (id, call_id, args = {}) => tool(id, 'read_result', { call_id, ...args });
const records = (messages) => new Map(messages.filter((m) => m.role === 'tool')
  .flatMap((m) => m.content || []).map((r) => [r.id, r]));

test('the native turn keeps case-sensitive requirement identities through successive checks', async () => {
  const out = await makeAtlasAgent().runTurn({ request: 'Report MW and mW', tools: {},
    execute: async () => ({}),
    model: async ({ step }) => ({ text: step ? 'MW: 2' : 'First draft' }),
    verify: async ({ round }) => round === 1
      ? { unmet: [{ need: 'Report MW' }, { need: 'Report mW' }], met: [] }
      : { unmet: [], met: [{ need: 'Report MW', how: '2 MW is in the answer' }] },
  });
  assert.equal(out.completion, 'partial');
  assert.deepEqual(out.unmet.map((u) => u.need), ['Report mW']);
});

test('native result index follows new observations and an addressed value is paged without losing its tail', async () => {
  const value = 'abc'.repeat(26000) + ':tail';
  const steps = [
    [tool('a', 'inspect')],
    [read('old', 'intmap:turn-results')],
    [tool('b', 'inspect', { second: true })],
    [read('new', 'intmap:turn-results'), read('head', 'a', { path: 'details.body' })],
  ];
  let seen;
  await makeAtlasAgent().runTurn({
    request: 'Inspect two records', tools: { inspect: { name: 'inspect' } },
    execute: async ({ arguments: args }) => ({ ok: true, details: { body: args.second ? 'new' : value } }),
    model: async ({ step, messages }) => {
      seen = records(messages);
      if (steps[step]) return { toolCalls: steps[step] };
      if (step === steps.length && seen.get('head')?.next) {
        return { toolCalls: [read('tail', 'a', { path: 'details.body', offset: seen.get('head').next })] };
      }
      return { text: 'Done.' };
    },
  });
  assert.deepEqual(JSON.parse(seen.get('old').text).map(([id]) => id), ['a']);
  assert.deepEqual(JSON.parse(seen.get('new').text).map(([id]) => id), ['a', 'b']);
  const head = seen.get('head'), tail = seen.get('tail');
  assert.equal(tail.offset, head.next);
  assert.equal(tail.next, null);
  assert.equal(JSON.parse(head.text + tail.text), value);
  assert.equal(head.total, JSON.stringify(value).length);
});

test('reply cards only replace an explicitly revised artifact', () => {
  const id = 'measurement';
  const card = (topic, artifact, value) => ({ act: { type: 'analyze', topic }, ok: true,
    meta: { subject: 'same site', facet: 'power', artifact }, value });
  const a = card('Report MW', { id, revision: 0 }, 1);
  const b = card('Report mW', undefined, 2);
  const c = card('Revised megawatts', { id, revision: 1 }, 3);
  assert.deepEqual(makeAtlasTurnResults().keep([a, b, c]), [c, b]);
});

test('a stopped child books a provider reply already received before discarding its contents', async () => {
  const controller = new AbortController();
  const events = [];
  const executor = makeWorkerExecutor({ ask: async () => {
    controller.abort();
    return { data: { summary: 'Must not publish' }, meta: { costUsd: .123, usage: { outputTokens: 20 } } };
  } });
  const out = await executor.run({ id: 'child', goal: 'Investigate' }, {
    signal: controller.signal, emit: (kind, data) => { events.push([kind, data]); return { id: String(events.length) }; },
  });
  assert.equal(out.state, 'cancelled');
  assert.equal(out.costUsd, .123);
  assert.equal(out.costUnknownCalls, 0);
  assert.equal(events.filter(([kind]) => kind === 'effect.done').length, 1);
  assert.equal(out.summary, undefined);
});

test('folded hosted searches are readable by original reference with the provider citation span', async () => {
  const AGENT = makeAtlasAgent();
  const receipt = { type: 'item_reference', id: 'ws_bound', searchReceipt: { original: { action: { query: 'a query' } }, responseCitations: [{ startIndex: 2, endIndex: 9 }] }, evidence: [
    { url: 'https://example.org/archive', title: 'Archive', citedText: 'The original response attached the citation here.' },
  ] };
  const wire = {};
  let seen;
  let compacted;
  await AGENT.runTurn({ request: 'Inspect sources', tools: { inspect: { name: 'inspect' } },
    execute: async () => ({ ok: true, details: { payload: 'x'.repeat(49000) } }),
    model: async ({ step, messages }) => {
      seen = records(messages);
      const built = AGENT.composeInput({ request: 'Inspect sources', transcript: messages, wire,
        budget: { total: 18000, item: 11000, squeezed: 2500 } });
      if (built.trim.foldedSteps && !compacted) compacted = built.input.map((item) => item.content).join('\n');
      if (step === 0) return {
        webUsed: true,
        items: [receipt, { type: 'function_call', name: 'inspect', call_id: 'inspect0', arguments: '{}' }],
        toolCalls: [tool('inspect0', 'inspect')],
      };
      if (step < 5) return { toolCalls: [tool('inspect' + step, 'inspect', { step })] };
      if (step === 5) return { toolCalls: [read('searchRead', 'search:ws_bound')] };
      return { text: 'Done.' };
    },
  });
  assert.match(compacted, /hosted search search:ws_bound/);
  assert.deepEqual(JSON.parse(seen.get('searchRead').text).searchReceipt, receipt.searchReceipt);
});

test('a child reads complete argument JSON for a granted capability instead of a chopped prefix', async () => {
  const schema = JSON.stringify({ type: 'object', properties: { arg: { description: 'description '.repeat(200) },
    final: { type: 'boolean' } }, required: ['final'] });
  const prompts = [];
  const worker = makeWorkerExecutor({ maxCalls: 3,
    ask: async (prompt) => {
      prompts.push(prompt);
      return { data: prompts.length === 1 ? { calls: [{ capability: 'read_step', args: { ref: 'schema:inspect' } }] }
        : { summary: 'Complete schema read' }, meta: {} };
    },
    capability: { classify: () => 'read', run: async () => undefined, describe: () => schema },
  });
  await worker.run({ id: 'child', goal: 'Inspect the schema', tools: ['inspect'] }, { emit: () => ({ id: 'record' }) });
  assert.match(prompts[0], /schema:<capability id>/);
  assert.ok(prompts[1].includes(schema), 'exact complete schema JSON including the last required field');
});

test('a structured, versioned cell survives language changes and rejects a different measurement', async () => {
  const query = { table: 'river', version: 'release-1', columns: [{ id: 'flow', label: 'mean discharge', unit: 'L/s' }],
    rows: [{ id: 'kr', name: 'Kestrel Ridge', year: 2016, v: { flow: 18 } }] };
  const fact = { geography: 'Kestrel Ridge', seriesId: 'river:flow', period: '2016', value: 18, unit: 'L/s' };
  const run = async (claim, patch) => {
    let call = 0;
    const worker = makeWorkerExecutor({ maxCalls: 3,
      ask: async () => ({ data: !call++ ? { calls: [{ capability: 'inspect', args: {} }] }
        : { summary: 'Measured flow', findings: [{ claim, source: 'inspect', sourceVersion: query.version,
          dataRef: '@1:data.query.rows.0.v.flow', fact: { ...fact, ...patch } }] }, meta: {} }),
      capability: { classify: () => 'read', run: async () => ({ ok: true, meta: { query } }) },
    });
    const [result] = await makeDelegation({ executor: worker }).run([{ id: 'result', goal: 'Find flow', tools: ['inspect'] }]);
    return result;
  };
  for (const claim of ['In 2016 Kestrel Ridge recorded mean flow of 18 L/s.', 'Kestrel Ridgeの2016年の平均流量は18 L/sでした。']) {
    const result = await run(claim);
    assert.equal(result.adoption.complete, true);
    assert.equal(result.findings[0].observedFact.version, 'release-1');
    assert.equal(result.findings[0].observedFact.seriesId, 'river:flow');
    assert.equal(result.findings[0].support?.status === 'supported', false, 'typed evidence does not certify presentation text');
  }
  for (const patch of [{ geography: 'Other' }, { period: '2017' }, { unit: 'mL/s' }, { seriesId: 'river:peak' }, { value: 19 }]) {
    assert.equal((await run('A different measurement', patch)).adoption.usable, false);
  }
});

test('delegation accepts an observed empty query only when the exact execution covered all pages', async () => {
  for (const [query, usable] of [
    [{ rows: [], complete: true, count: 0 }, true],
    [{ rows: [], complete: true, nextCursor: 'p2' }, false],
    [{ rows: [], complete: false }, false],
    [{ rows: [] }, false],
    [{ rows: [{ name: 'match' }], complete: true }, false],
  ]) {
    let call = 0;
    const worker = makeWorkerExecutor({ maxCalls: 3,
      ask: async () => ({ data: !call++ ? { calls: [{ capability: 'inspect', args: { year: 2016 } }] }
        : { summary: 'No matching rows', notFound: [{ looked: '2016 rows', where: 'archive', dataRef: '@1:data.query.rows' }] }, meta: {} }),
      capability: { classify: () => 'read', run: async () => ({ ok: true, meta: { query } }) },
    });
    const [result] = await makeDelegation({ executor: worker }).run([{ id: 'result', goal: 'Find rows', tools: ['inspect'] }]);
    assert.equal(result.adoption.usable, usable);
    assert.deepEqual(result.notFound[0].observation?.args, usable ? { year: 2016 } : undefined);
  }
});

test('replay, continue and restart are distinct intents for a saved worker task', async () => {
  const contract = { id: 'child', goal: 'Inspect both pages' };
  const calls = [];
  const executor = { run: async (task, ctx) => {
    calls.push({ task, ctx });
    if (calls.length === 1) {
      ctx.checkpoint({ observations: ['first page'] });
      return { state: 'partial', summary: 'First page acquired', gaps: ['second page'], data: { page: 1 } };
    }
    return { state: 'done', summary: 'Finished', data: { page: 2 } };
  } };
  const first = makeDelegation({ executor });
  await first.run([contract]);
  const resume = first.snapshot();
  const [replayed] = await makeDelegation({ executor, resume }).run([{ ...contract, continuationMode: 'replay' }]);
  assert.equal(calls.length, 1);
  assert.equal(replayed.resumed, true);
  assert.deepEqual(replayed.gaps, ['second page']);
  await makeDelegation({ executor, resume }).run([{ ...contract, continuationMode: 'continue' }]);
  assert.deepEqual(calls[1].ctx.resume.observations, ['first page']);
  assert.deepEqual(calls[1].ctx.previous.data, { page: 1 });
  await makeDelegation({ executor, resume }).run([{ ...contract, continuationMode: 'restart' }]);
  assert.equal(calls[2].ctx.resume, undefined);
  assert.equal(calls[2].ctx.previous, undefined);
  assert.ok(calls[2].ctx.replaySalt);
});

test('the job runner reports lost final commits and rereads a changed result snapshot', async () => {
  for (const [decision, expected, commits] of [['lost', 'lost', 1], ['changed', 'finished', 2]]) {
    const db = fakeDb([]);
    const innerRpc = db.rpc;
    let attempts = 0;
    db.rpc = async (name, args) => {
      if (name === 'atlas_job_checkpoint') {
        const ret = await innerRpc(name, args);
        ret.data[0].version = attempts;
        return ret;
      }
      if (name === 'atlas_job_finish') {
        assert.equal(args.p_version, attempts);
        if (!attempts++) return { data: decision, error: null };
      }
      return innerRpc(name, args);
    };
    assert.equal((await runJob({ db, job: db.st.job, holder: 'h1', now: () => 0, budgetMs: 30000, leaseSeconds: 150 })).outcome, expected);
    assert.equal(attempts, commits);
  }
});

test('a plan requirement keeps its ID through execution receipts, verifier rephrasing and the checkpoint', async () => {
  const plan = makeAtlasPlan();
  const declarations = ['MW', 'mW'].map((unit) => ({ id: 'unit-' + unit, label: 'Report power', step: 1,
    receipts: [{ result: { details: { unit } } }] }));
  const task = { action: 'new', goal: 'Report both units', steps: ['Measure'], requirements: declarations };
  const out = await makeAtlasAgent().runTurn({ request: 'Report both units', plan, tools: { inspect: { name: 'inspect' } },
    execute: async () => ({ ok: true, capability: 'inspect', details: { unit: 'MW' }, deliveryId: 'power-1' }),
    model: async ({ step }) => step === 0 ? { toolCalls: [tool('plan-1', plan.TOOL.name, task), tool('measurement', 'inspect')] }
      : { text: 'The megawatt measurement is available' },
    verify: async () => ({ met: [{ need: 'Megawatt measurement', how: 'measurement', requirementId: 'unit-MW' }],
      unmet: [{ need: 'Milliwatt measurement', why: 'second reading missing', requirementId: 'unit-mW' }] }),
  });
  const receipt = out.results.find((result) => result.id === 'measurement').requirementReceipts[0];
  assert.equal(receipt.id, 'unit-MW');
  assert.equal(receipt.planId, out.plan.id);
  assert.equal(receipt.deliveryId, 'power-1');
  assert.deepEqual(out.unmet.map(({ id, planId, need }) => [id, planId, need]), [['unit-mW', out.plan.id, 'Milliwatt measurement']]);
  const checkpoint = makeAtlasTurnContinuity().checkpoint(out, out.plan, 1, 'Report both units');
  assert.deepEqual(checkpoint.goalLedger.met.map(({ id, planId }) => [id, planId]), [['unit-MW', out.plan.id]]);
});

test('the durable tool worker adopts the exact completed zero-result read and hands it to later tasks', async () => {
  const db = fakeDb([{ id: 'query', deps: [], contract: { goal: 'Check all rows', tools: ['inspect'] } }]);
  let rounds = 0;
  const capability = { has: () => true, catalogue: () => [{ id: 'inspect' }],
    run: async () => ({ ok: true, data: { query: { rows: [], complete: true, count: 0 } } }) };
  const result = await runJob({ db, job: db.st.job, holder: 'h1', now: () => 0, budgetMs: 30000, leaseSeconds: 150,
    capabilities: capability, system: 'SYS', money: { estimate: () => 1, actual: () => 1 },
    callModel: async () => ({ text: JSON.stringify(rounds++ === 0
      ? { calls: [{ capability: 'inspect', args: { year: 2016 } }] }
      : { summary: 'No matching rows', notFound: [{ looked: '2016 rows', dataRef: '@1:data.query.rows' }] }), usage: {} }),
  });
  assert.equal(result.outcome, 'finished');
  assert.equal(db.st.job.finished.status, 'done');
  const task = db.st.job.finished.result.tasks[0];
  assert.equal(task.adoption.observedAbsences, 1);
  assert.deepEqual(task.notFound[0].observation.args, { year: 2016 });
});
