import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { makeAtlasWorkingMemory } from '../js/atlas-working-memory.js';
import { makeWorkerExecutor } from '../js/atlas-delegate.js';
import { observedAbsence, selectJobData } from '../js/atlas-job-core.js';
import { compareObservedClaim, visibleClaimSpans } from '../js/atlas-claim-evidence.js';
import { controlRows, viewBlockHtml } from '../js/atlas-ui-render.js';
import { widgetCommand } from '../js/atlas-reply-widget-actions.js';
import { makeRunLedger } from '../js/atlas-run-ledger.js';
import { callOpenAI } from '../supabase/functions/ai-proxy/providers/openai.ts';
import { normalizeTurn } from '../supabase/functions/ai-proxy/turn.ts';

const call = (id, name, args = {}) => ({ id, name, arguments: args });
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('the native loop saves a completed read with its version even when it cannot advance to another model call', async () => {
  const agent = makeAtlasAgent();
  const memory = makeAtlasWorkingMemory({});
  const execution = [];
  const tools = Object.fromEntries(['survey', 'compare'].map(name => [name, { name }]));
  const footprint = () => ({ readOnly: true, reads: [] });
  const controller = new AbortController();
  const reads = [call('survey-1', 'survey', { month: 3 }), call('compare-1', 'compare')];
  let checkpoint;
  const first = agent.runTurn({ tools, memory, memoryTurn: 1, signal: controller.signal, footprint,
    onCheckpoint: (out) => { checkpoint = out; },
    model: async () => ({ toolCalls: reads, waitForCalls: [1, 2] }),
    execute: async (c) => {
      execution.push(c.name);
      if (c.name === 'compare') return new Promise(() => {});
      return { ok: true, text: 'Original reading', details: { datasetsRead: [{ id: 'observations', version: 'v1' }] } };
    },
  });
  await tick();
  controller.abort();
  assert.equal((await first).stopped, 'aborted');
  assert.deepEqual(execution, ['survey', 'compare']);
  assert.equal(checkpoint.readReceipts[0][1].datasets[0].version, 'v1');
  assert.match((await memory.recallStored('t1.survey-1')).text, /Original reading/);
  const resumed = await agent.runTurn({ tools, memory, memoryTurn: 2, footprint, resume: checkpoint,
    canReuseResult: (_, __, receipt) => !receipt || receipt.datasets[0].version === 'v1',
    model: async ({ step }) => step === 0
      ? { toolCalls: [call('survey-2', 'survey', { month: 3 }), call('compare-2', 'compare')], waitForCalls: [1, 2] }
      : { text: 'Comparison finished' },
    execute: async (c) => { execution.push(c.name); return { ok: true, text: 'New reading' }; },
  });
  assert.equal(resumed.results.find((row) => row.id === 'survey-2').text, 'Original reading');
  assert.deepEqual(execution, ['survey', 'compare', 'compare']);
});

test('worker checkpoints survive two stops with out-of-order successes and unchanged material references', async () => {
  const attempts = [];
  const requests = ['read.a', 'read.b', 'read.c'].map((capability) => ({ capability, args: {} }));
  const task = { id: 'survey', goal: 'Survey three sources', tools: requests.map((r) => r.capability) };
  let saved;
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const read = ['read.c', 'read.b', 'read.a'][attempt];
    let calls = 0;
    const worker = makeWorkerExecutor({
      ask: async () => ({ data: calls++ ? { summary: 'Survey complete', output: '@3:data.rows' } : { calls: requests } }),
      capability: { classify: () => 'read', describe: () => '{}', run: async (id) => {
        attempts.push(id);
        if (id !== read) return new Promise(() => {});
        return { ok: true, text: id + ' original', meta: { rows: [{ substance: id }] } };
      } },
    });
    const run = worker.run(task, { signal: controller.signal, resume: saved,
      checkpoint: (record) => { if (record) saved = record; }, emit: () => ({ id: 'effect' }) });
    await tick();
    if (attempt < 2) {
      controller.abort();
      assert.equal((await run).state, 'cancelled');
    } else {
      assert.deepEqual((await run).data.rows, [{ substance: 'read.c' }]);
    }
    assert.equal(saved.steps.find((step) => step.capability === read).ref, String(3 - attempt));
  }
  assert.equal(attempts.filter((id) => id === 'read.c').length, 1);
  assert.equal(attempts.filter((id) => id === 'read.b').length, 2);
});

test('zero evidence requires the specific complete collection and carries its scope and version', () => {
  const rows = { query: { rows: [{ id: 'seen' }], warnings: [], columns: [], complete: true },
    batch: { matches: [], warnings: [], resultSets: [{ path: ['matches'], complete: true, count: 0, scope: { year: 2024 }, version: 'release-4' }] },
    partial: { rows: [], complete: true, coverage: { status: 'partial' }, nextCursor: 'p2' },
    geometry: { type: 'FeatureCollection', features: [], resultSets: [{ path: [], complete: true, version: 'features-7' }] },
    empty: { rows: [], complete: true, count: 0 } };
  const materials = [{ from: '1', data: rows, origin: { runId: 'call-key', capability: 'inspect', args: { year: 2024 } } }];
  const observe = (path) => observedAbsence(selectJobData('@1:data.' + path, materials));
  for (const path of ['query.columns', 'query.warnings', 'query.rows', 'batch.warnings', 'partial.rows']) {
    assert.equal(observe(path), undefined, path);
  }
  assert.equal(observe('empty.rows').complete, true);
  assert.equal(observe('batch.matches').version, 'release-4');
  assert.deepEqual(observe('batch.matches').scope, { year: 2024 });
  assert.equal(observe('geometry').version, 'features-7');
  assert.equal(observe('geometry.features').version, 'features-7');
});

test('display spans match measured facts while retaining periods, definition, case and conflicting clauses', () => {
  const measured = { geography: 'District Birch', concept: 'energy', conceptLabels: ['エネルギー'],
    seriesId: 'energy-series', value: 5, unit: 'MWh', period: '2024' };
  for (const wording of ['In 2024, District Birch had an energy of 5 MWh.',
    'District Birch’s energy stood at 5 MWh (2024).', '2024年におけるDistrict Birchのエネルギーは5 MWhです。']) {
    assert.equal(compareObservedClaim(wording, measured).status, 'supported', wording);
  }
  for (const wording of ['District Ash’s energy stood at 5 MWh (2024).', 'District Birch’s energy stood at 5 MWh (2023).',
    'District Birch’s energy stood at 5 mWh (2024).', 'District Birch’s energy was not 5 MWh (2024).',
    'District Birch’s residential energy stood at 5 MWh (2024).']) {
    assert.notEqual(compareObservedClaim(wording, measured).status, 'supported', wording);
  }
  const content = 'District Birch’s energy stood at 5 MWh (2024), while District Ash’s energy was 9 MWh (2024).';
  const spans = visibleClaimSpans(content).filter(({ text }) => compareObservedClaim(text, measured).status === 'supported');
  assert.deepEqual(spans.map(({ start, end }) => content.slice(start, end)), ['District Birch’s energy stood at 5 MWh (2024)']);
  const mixed = 'District Birch’s energy stood at 5 MWh (2024), while District Ash’s energy was not 9 MWh (2024).';
  assert.equal(visibleClaimSpans(mixed).filter(({ text }) => compareObservedClaim(text, measured).status === 'supported').length, 1);
});

test('provider observations attribute cached usage and charge a replay only to its original request', async () => {
  const ledger = makeRunLedger({ now: () => 0 });
  const meta = { modelServed: 'effective-model', reasoningEffort: 'high', cache: {},
    usage: { input: 20, cached_read: 200, cache_write: 50 }, costUsd: 0.02, meteringId: 'original' };
  await ledger.ask(async () => ({ meta }), 'atlas_turn', 'original');
  await ledger.ask(async () => ({ meta: { ...meta, replay: { kind: 'replayed' } } }), 'atlas_delegate', 'new-replay', 'worker');
  const summary = ledger.summary();
  assert.equal(summary.costUsd, 0.02);
  assert.deepEqual(summary.providerCallIds, ['original']);
  const [original, reused] = summary.stages;
  assert.deepEqual(original.cache, { read: 200, write: 50, uncachedInput: 20, unmeteredCalls: 0 });
  assert.equal(original.effort, 'high');
  assert.equal(original.model, 'effective-model');
  assert.equal(reused.meteringId, 'original');
  assert.equal(reused.costUsd, 0);
});

test('tables and restored metric cards keep nonzero values and buttons execute the complete stored instruction', () => {
  const ui = { esc: String, L: (en) => en, mdMini: String, HOST: { lang: 'en' } };
  const table = { kind: 'table', columns: ['value'], rows: [[0], [0.0000002], [0.000001], [-0.0004]] };
  for (const spec of [table, JSON.parse(JSON.stringify(table))]) {
    const html = String(viewBlockHtml(spec, ui));
    assert.match(html, /\| 2E-7 \|/);
    assert.match(html, /\| 1E-6 \|/);
    assert.match(html, /\| -4E-4 \|/);
  }
  assert.match(String(viewBlockHtml({ kind: 'metrics', items: [{ label: 'Change', value: 0.000001, delta: -0.0004 }] }, ui)), /1E-6.*−4E-4/);
  const command = 'Keep all filtering conditions. '.repeat(9) + 'Exclude records with incomplete coverage.';
  const result = controlRows([{ kind: 'button', label: 'Refine', run: command }], { ...ui, esc: (v) => String(v).replaceAll('"', '&quot;') });
  const id = result.drawn[0].id;
  const saved = String(result.html).match(/data-atl-controls="([^"]+)"/)[1].replaceAll('&quot;', '"');
  const group = { dataset: { atlControls: saved } };
  const button = { dataset: { ctlId: id }, closest(selector) { return selector === '[data-atl-controls]' ? group : this; } };
  assert.equal(widgetCommand(button), command);
  assert.doesNotMatch(String(result.html), /\bdata-run=/);
});

test('the Responses adapter appends tools and reasoning changes without changing its earlier request', async () => {
  const fetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (_url, init) => {
    seen.push(JSON.parse(init.body));
    return Response.json({ status: 'completed', model: 'gpt-6.2-sol', output: [
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'ready' }] },
    ] });
  };
  const fixed = { name: 'find', description: 'Search', parameters: { type: 'object' } };
  const addition = { name: 'read_details', description: 'Read details', parameters: { type: 'object' }, promoted: true };
  const earlier = [{ type: 'message', role: 'user', content: 'Find a result' }];
  const continuation = [
    { type: 'reasoning', id: 'rs_earlier', encrypted_content: 'opaque' },
    { type: 'additional_tools', names: ['read_details', 'missing', 'find'] },
    { type: 'configuration_update', effort: 'high' },
  ];
  const ask = (items, tools, effort) => callOpenAI('gpt-6.2-sol', 'local', '', 'instructions', [], [], [],
    false, 300, false, false, effort, 'auto', true, null, normalizeTurn({ protocol: 2, input: items, tools, initialEffort: 'low' }), 'cache',
    { ceiling: { take: async () => ({ ok: true }) }, add() {}, startedAt: Date.now() });
  try {
    await ask(earlier, [fixed], 'low');
    const second = await ask([...earlier, ...continuation], [fixed, addition], 'low');
    await ask([...earlier, ...continuation, { type: 'message', role: 'user', content: 'Now summarize' }], [fixed, addition], 'high');
    assert.deepEqual(seen[1].tools, seen[0].tools);
    assert.deepEqual(seen[1].reasoning, seen[0].reasoning);
    assert.deepEqual(seen[2].input.slice(0, seen[1].input.length), seen[1].input);
    assert.deepEqual(seen[1].input.slice(0, seen[0].input.length), seen[0].input);
    assert.deepEqual(seen[1].input.find((item) => item.type === 'additional_tools').tools.map((tool) => tool.name), ['read_details']);
    assert.equal(seen[1].input.find((item) => item.type === 'configuration_update').reasoning.effort, 'high');
    assert.equal(second.reasoningEffort, 'high');
  } finally { globalThis.fetch = fetch; }
});
