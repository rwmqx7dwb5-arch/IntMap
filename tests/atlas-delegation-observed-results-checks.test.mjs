import test from 'node:test';
import assert from 'node:assert/strict';
import research from '../js/atlas-cap-research.js';
import jobs from '../js/atlas-cap-jobs.js';
import { workerTurnKey } from '../js/atlas-delegate.js';
import { normaliseContract, planJob, readStepObservation } from '../js/atlas-job-core.js';
import { jobFacts } from '../js/atlas-jobs-client.js';
import { runMarkSink } from '../js/atlas-run-ledger.js';
import { webEvidence } from '../js/atlas-web-evidence.js';
import { runJob } from '../supabase/functions/_shared/atlas-job-runner.js';
import { fakeDb } from './helpers/atlas-job-runner-db.mjs';

const delegate = research.find(({ row }) => row[0] === 'research.delegate');
const start = jobs.find(({ row }) => row[0] === 'jobs.start');
const picture = 'data:image/png;base64,AA';
const answer = (data, citations = []) => ({ data, meta: { costUsd: 0 }, citations });
const kit = (turnKey, askAIJSONEnvelope, attachments = {}) => ({
  R: (ok, html, extra) => ({ ok, html, ...extra }), L: (en) => en, esc: String, warn: String,
  _curTurnKey: turnKey, turnSignal: () => undefined, askAIJSONEnvelope,
  _delegationPolicy: { mode: 'independent', maxChildren: null, childMaxCalls: null },
  ATTACH_LOG: { find: (_, name) => attachments[name] },
});

test('read-step evidence identifies the received range and refuses cropped, ambiguous or unobserved quotes', () => {
  const text = 'incomplete fragment\nreported marker\n{"code":"trough-48"}\nnext fragment';
  const range = { ref: 'input:survey', off: 630, total: 900 };
  const reads = [{ step: '4', text, range, version: 'field-v8' }];
  const quote = (excerpt, extra) => readStepObservation({ source: 'read_step', excerpt, ...extra }, reads);
  assert.deepEqual(quote('trough-48', { dataRef: '@4:data' }).range, { ...range, end: range.off + text.length });
  assert.equal(quote('reported marker').version, 'field-v8');
  for (const excerpt of ['trough-4', 'trough-49', 'incomplete fragment', 'next fragment']) {
    assert.equal(quote(excerpt), undefined, excerpt);
  }
  reads.push({ ...reads[0], step: '5', range: { ...range, ref: 'input:regional' } });
  assert.equal(quote('trough-48'), undefined);
  assert.equal(quote('trough-48', { dataRef: '@5:data' }).range.ref, 'input:regional');
});

test('a returned attachment request can be done with no adoptable results', async () => {
  const K = kit('observed-missing-image', async (_prompt, _system, images) => {
    assert.equal(images, null);
    return answer({ summary: 'The photo was unavailable.', notFound: [{ looked: 'tray label', where: 'attachment' }] });
  });
  const result = await delegate.run({ tasks: [{ id: 'tray', goal: 'Read the tray label', images: ['tray.png'] }] }, {}, K);
  const [task] = result.meta.delegated;
  assert.equal(task.state, 'done');
  assert.equal(task.findingCount, 0);
  assert.equal(task.gaps.length, 2);
  assert.deepEqual(task.adoption, {
    usable: false, complete: false, observedFindings: 0, reasons: ['no_observed_result', 'images_missing'],
    images: { requested: ['tray.png'], delivered: [], observed: [], missing: ['tray.png'], unobserved: [] },
  });
  assert.equal(result.ok, false);
  assert.equal(result.meta.status, 'failed');
  assert.deepEqual(result.meta.integrated.coverage, { tasks: 1, usable: 0, byState: { done: 1 } });
  assert.equal(result.meta.integrated.unmet[0].task, 'tray');
  assert.deepEqual(result.meta.integrated.unreturned, []);
});

test('a citation lead is not evidence; an observed absence is a usable result', async () => {
  const turn = 'observed-absence';
  const url = 'https://example.org/freight-timetable';
  const text = 'No freight trains run on Sundays.';
  const stored = await webEvidence.acquire('page', url, async () => ({
    ok: true, url, text, value: { r: { page: { text } }, chars: 6000 },
  }), { turn, worker: true, reader: workerTurnKey(turn, 'checked') });
  const K = kit(turn, async (_p, _s, _i, options) => answer({
    summary: 'Timetable findings',
    findings: [{ claim: text, source: url, excerpt: text,
      ...(options.turnId.endsWith('~checked') && { sourceVersion: stored.entry.id }) }],
  }, [{ url }]));
  const result = await delegate.run({ tasks: [
    { id: 'checked', goal: 'Read the freight schedule' },
    { id: 'lead', goal: 'Look for a route on a different website' },
  ] }, {}, K);
  const checked = result.meta.delegated[0];
  // The equivalent no-body control runs in another turn so it cannot inherit the read.
  const candidate = await delegate.run({ tasks: [{ id: 'lead', goal: 'Look for the schedule' }] }, {}, kit('citation-only', K.askAIJSONEnvelope));
  assert.equal(checked.findings[0].support.status, 'supported');
  assert.equal(checked.adoption.usable, true);
  assert.equal(candidate.meta.delegated[0].adoption.usable, false);
  assert.equal(candidate.meta.delegated[0].evidence.sourced, 1, 'the claim and its quote are retained for follow-up');
});

test('wait:any and firstUsefulData observe adoption, not the first reply or attachment delivery', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let arrived;
  const firstReply = new Promise((resolve) => { arrived = resolve; });
  const marks = [];
  runMarkSink.current = (mark) => marks.push(mark);
  try {
    const K = kit('first-observed-result', async (_p, _s, images, options) => {
      assert.deepEqual(images, [picture]);
      if (options.turnId.endsWith('~delivered')) {
        arrived();
        return answer({ summary: 'Could not identify a label.',
          findings: [{ claim: 'The unlabeled second image shows a code.', source: 'image 2', excerpt: 'COLD' }] });
      }
      await gate;
      return answer({ summary: 'Label observed.', findings: [{ claim: 'The label reads DRY.', source: 'image 1', excerpt: 'DRY' }] });
    }, { 'sample.png': { kind: 'image', name: 'sample-original.png', dataUrl: picture } });
    const pending = delegate.run({ tasks: [
      { id: 'delivered', goal: 'Find the second tray label', images: ['sample.png'] },
      { id: 'observed', goal: 'Read the first tray label', images: ['sample.png'] },
    ], wait: 'any' }, {}, K);
    let returned = false;
    pending.then(() => { returned = true; });
    await firstReply;
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(returned, false);
    assert.ok(!marks.includes('firstUsefulData'));
    release();
    const result = await pending;
    assert.equal(result.meta.integrated.coverage.usable, 1);
    assert.equal(result.meta.status, 'partial');
    assert.deepEqual(result.meta.delegated[0].adoption.images.unobserved, ['sample.png']);
    assert.deepEqual(result.meta.delegated[1].adoption.images.observed, ['sample.png']);
    assert.deepEqual(result.meta.delegated[1].findings[0].imageObservation, {
      name: 'sample-original.png', requested: 'sample.png', index: 1,
    });
    assert.equal(marks.filter((name) => name === 'firstUsefulData').length, 1);
  } finally {
    release();
    runMarkSink.current = null;
  }
});

test('durable jobs keep task execution and image observation separate on readback', async () => {
  const plan = planJob([
    { id: 'unavailable', goal: 'Read tray B', images: ['b.png'] },
    { id: 'observed', goal: 'Read tray A', images: ['a.png'] },
  ], { images: true });
  const db = fakeDb(plan.tasks);
  db.st.tasks.get('observed').images = [{ name: 'a.png', urls: [picture] }];
  const executed = await runJob({
    db, job: db.st.job, holder: 'h1', now: () => 0, budgetMs: 30000, leaseSeconds: 150, system: 'SYS',
    money: { estimate: () => 1, actual: () => 1 },
    callModel: async (_system, prompt, options) => {
      const records = /Read tray A/.test(prompt);
      assert.deepEqual(options.images, records ? [picture] : []);
      return { text: JSON.stringify(records ? {
        summary: 'Read the tray label.', findings: [{ claim: 'The label reads DRY.', source: 'image 1', excerpt: 'DRY' }],
      } : { summary: 'The image could not be loaded.' }), citations: [], usage: {}, model: 'mock' };
    },
  });
  assert.equal(executed.outcome, 'finished');
  const result = jobFacts(db.st.job, Array.from(db.st.tasks.values()));
  assert.equal(result.status, 'partial');
  assert.equal(result.tasksEnded, 2);
  assert.equal(result.tasksUsable, 1);
  assert.equal(result.tasks[0].state, 'done');
  assert.deepEqual(result.tasks[0].adoption.images.missing, ['b.png']);
  assert.deepEqual(result.tasks[1].adoption.images.observed, ['a.png']);
  assert.deepEqual(result.incomplete.map(({ id }) => id), ['unavailable']);
});

test('foreground and durable task schemas expose the same available reasoning effort levels', () => {
  const choices = (capability) => capability.schema().properties.tasks.items.properties.effort;
  assert.deepEqual(choices(delegate), choices(start));
  assert.deepEqual(choices(delegate).enum, ['low', 'medium', 'high', 'xhigh']);
  for (const effort of choices(delegate).enum) assert.equal(normaliseContract({ goal: 'lookup', effort }).contract.effort, effort);
});
