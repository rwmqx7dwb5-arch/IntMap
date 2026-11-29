import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRunLedger, registerRunLedger, bindAtlasResourceSignal, observeAtlasProviderCall } from '../js/atlas-run-ledger.js';
import { buildTurnMetrics, makeTurnRecorder, reportShown } from '../js/atlas-turn-metrics.js';
import { readWithin } from '../js/fetch-deadline.js';
import { compareEffortReports, effortSample } from '../scripts/atlas-eval.mjs';

test('first artifact time starts at submit and ignores model-only and superseded tool results', () => {
  let time = 20;
  const rec = makeTurnRecorder({ startedAt: 0, now: () => time, turnKey: 'current', emit() {} });
  reportShown({ meta: { produced: ['map'] } }, 'older');
  reportShown({ meta: { modelOnly: true, produced: ['chart'] } }, 'current');
  time = 25;
  reportShown({ drew: [{ visible: false }] }, 'current');
  time = 39;
  reportShown({ meta: { produced: ['table'] } }, 'current');
  time = 60;
  const row = rec.recordAnswer({ completion: 'partial' }, 'current');
  assert.deepEqual([row.first_useful_ms, row.total_ms], [39, 60]);
});

test('origin call IDs, known zero, paid failures and unobserved calls survive turn replacement', async () => {
  const old = makeRunLedger(), current = makeRunLedger(), gate = Promise.withResolvers();
  const closeOld = registerRunLedger('older', old);
  const closeCurrent = registerRunLedger('current', current);
  const ask = (turnId, id, call) => observeAtlasProviderCall({ turnId, task: 'web_search' }, id, call);
  try {
    const running = ask('older', 'zero', () => gate.promise);
    assert.deepEqual(old.summary().providerCallIds, ['zero']);
    assert.equal(old.summary().costUnknownCalls, 1);
    closeOld();
    await assert.rejects(ask('current', 'billed', () => { throw Object.assign(new Error('invalid'), { meta: { costUsd: 0.004 } }); }));
    await assert.rejects(ask('current', 'unknown', () => { throw new Error('network timeout'); }));
    gate.resolve({ meta: { costUsd: 0, costComplete: true } });
    await running;
    assert.deepEqual([old.summary().costUsd, old.summary().costUnknownCalls], [0, 0]);
    assert.deepEqual([current.summary().costUsd, current.summary().costUnknownCalls], [0.004, 1]);
    assert.deepEqual(current.summary().providerCallIds, ['billed', 'unknown']);
  } finally { closeOld(); closeCurrent(); }
});

test('pending worker and durable work do not masquerade as complete price observations', () => {
  const delegate = (state, calls) => ({ details: { delegationRun: 'batch' }, delegated: [{ id: 'reader', state, calls }] });
  const running = delegate('running', 0);
  assert.equal(buildTurnMetrics({ results: [running] }).pending_delegation, true);
  const completed = buildTurnMetrics({ results: [running, delegate('done', 2)] });
  assert.equal(completed.pending_delegation, false);
  assert.equal(completed.delegated_model_tasks, 1);
  assert.equal(buildTurnMetrics({ results: [{ details: { job: { created: true } } }] }).pending_delegation, true);
});

test('paired comparison keeps zero and missing measurements distinct and validates the conditions', () => {
  const report = (policy, n) => ({
    build: { sha: 'same' }, url: 'https://example.test/', effortComparison: { policy, conditions: 'same' },
    turns: [{ id: 'paired', text: 'Show two study areas.', lang: 'en',
      effort: { costMicros: n, firstUsefulMs: n, totalMs: n },
      deliverables: { rows: [{ kind: 'map', why: 'requested' }, { kind: 'table', why: 'requested' }], present: 1, unobserved: 1 } }],
  });
  const auto = report('auto', 0), high = report('high-fixed', null);
  const [pair] = compareEffortReports(auto, high).pairs;
  assert.equal(pair.auto.totalCostMicros, 0);
  assert.equal(pair.highFixed.totalCostMicros, null);
  assert.equal(pair.delta.totalCostMicros, null);
  assert.deepEqual([pair.auto.achievedTargets, pair.auto.requestedTargets, pair.auto.unobservedTargets], [1, 2, 1]);
  assert.equal(effortSample(auto.turns, 'auto').observedCostMicros, 0);
  assert.equal(effortSample(high.turns, 'high-fixed').observedCostMicros, null);
  high.effortComparison.conditions = 'changed image';
  assert.throws(() => compareEffortReports(auto, high), /images/);
});

test('search policies compare at fixed effort and effort policies compare at fixed search', () => {
  const sample = (policy, searchPolicy, effort) => ({
    build: 'revision', url: 'https://example.test/', effortComparison: { policy, searchPolicy, conditions: 'same' },
    turns: [{ id: 'find', text: 'Find the source.', lang: 'en', effort,
      metrics: { grade: { verdict: 'correct' }, rubric: { verdict: 'pass' }, map: { verdict: 'present' } } }],
  });
  const parallel = sample('low-adaptive', 'parallel', { costMicros: 40, firstUsefulMs: 90, totalMs: 130, completion: 'complete' });
  const serial = sample('low-adaptive', 'first_source', { costMicros: null, observedCostMicros: 9, firstUsefulMs: 60, totalMs: null, outcomeMs: 105, completion: 'partial' });
  const { policies, pairs: [pair] } = compareEffortReports(parallel, serial);
  assert.deepEqual(policies.candidate, { effort: 'low-adaptive', search: 'first_source' });
  assert.equal(pair.delta.firstUsefulMs, 30);
  assert.equal(pair.delta.totalMs, null);
  assert.equal(pair.delta.totalCostMicros, null);
  assert.equal(pair.candidate.observedCostMicros, 9);
  assert.equal(pair.candidate.outcomeMs, 105);
  assert.equal(pair.candidate.completion, 'partial');
  assert.equal(pair.baseline.rubricVerdict, 'pass');
  assert.equal(pair.baseline.answerVerdict, 'correct');
  assert.throws(() => compareEffortReports(serial, serial), /different search or effort/);
  const high = sample('high-fixed', 'parallel', { costMicros: 80 });
  assert.equal(compareEffortReports(parallel, high).pairs[0].delta.totalCostMicros, -40);
});

test('resource reads follow their originating signal, preserving retries, ranges, failures and privacy', async (t) => {
  const old = makeRunLedger(), next = makeRunLedger();
  const oldSignal = new AbortController().signal, newSignal = new AbortController().signal;
  const release = registerRunLedger('old', old), close = registerRunLedger('new', next);
  t.after(() => { release(); close(); });
  bindAtlasResourceSignal('old', oldSignal);
  bindAtlasResourceSignal('new', newSignal);
  t.mock.method(globalThis, 'fetch', async url => new Response('', { status: url.endsWith('broken') ? 503 : 200 }));
  const url = 'https://source.test/private?selection=123';
  const read = (address, signal, range) => readWithin(address, 1000, { signal, headers: range ? { Range: range } : {} });
  await Promise.all([read(url, oldSignal), read(url + '#view', oldSignal), read(url, newSignal), read(url)]);
  await read(url, oldSignal, 'bytes=0-19');
  await read(url + '&layer=broken', oldSignal);
  release();
  await read(url, oldSignal);
  old.model({ model: 'model', costUsd: 0 });
  const out = { completion: 'complete', run: old.summary(), trace: { goalCheck: 'met', goalLedger: { met: [{ how: 'private datum' }] } } };
  const m = buildTurnMetrics(out);
  assert.deepEqual([m.model_calls, m.observed_fetches, m.repeated_fetches, m.goal_outcome, m.goal_evidence_count], [1, 4, 1, 'met', 1]);
  assert.doesNotMatch(JSON.stringify(m), /source\.test|private|selection=/);
  assert.deepEqual([next.summary().observedFetches, next.summary().repeatedFetches], [1, 0]);
  assert.equal(buildTurnMetrics({ completion: 'complete' }).goal_outcome, 'unobserved');
  assert.equal(buildTurnMetrics({ ...out, verificationPending: true }).goal_outcome, 'unobserved');
  assert.equal(buildTurnMetrics({ ...out, trace: { goalCheck: 'unmet' } }).goal_outcome, 'unmet');
});

test('a failed company table read and its recovery are attributed once each, while the index stays cached', async (t) => {
  const { readFile } = await import('node:fs/promises');
  const { companyData } = await import('../js/company-data.js');
  const { companyFootprint } = await import('../js/company-footprint.js');
  const host = { lang: 'en' };
  globalThis.window = { IntMapLazy: { need: async () => true } };
  companyData(host);
  t.after(() => { delete globalThis.window; });
  const ledger = makeRunLedger(), release = registerRunLedger('company', ledger);
  const signal = new AbortController().signal;
  t.after(release);
  bindAtlasResourceSignal('company', signal);
  let failed = false;
  t.mock.method(globalThis, 'fetch', async path => {
    if (path.endsWith('/footprint.json') && !failed) { failed = true; return new Response('', { status: 503 }); }
    return new Response(await readFile(new URL('../' + path, import.meta.url)));
  });
  const sites = companyFootprint(host);
  await assert.rejects(sites.query({}, signal));
  const [q, r] = await Promise.all([sites.query({}, signal), sites.rows(signal)]);
  assert.ok(q.sites > 0);
  assert.equal(r.rows.length, q.sites);
  const row = buildTurnMetrics({ run: ledger.summary() });
  assert.deepEqual([row.observed_fetches, row.repeated_fetches], [3, 1]);
});

test('a continuation counts a repeated resource against the original request without serializing its identity', () => {
  const first = makeRunLedger(), checkpoint = { requestKey: 'first' };
  first.resource('https://example.test/private');
  first.checkpointResources(checkpoint);
  const next = makeRunLedger({ resume: checkpoint });
  next.resource('https://example.test/private');
  assert.deepEqual([next.summary().observedFetches, next.summary().repeatedFetches], [1, 1]);
  const other = makeRunLedger();
  other.resource('https://example.test/private');
  assert.equal(other.summary().repeatedFetches, 0);
  assert.deepEqual(checkpoint, { requestKey: 'first' });
});
