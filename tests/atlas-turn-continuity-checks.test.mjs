import assert from 'node:assert/strict';
import test from 'node:test';
import { makeAtlasEffort } from '../js/atlas-effort.js';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { agentContext } from '../js/atlas-image-continue.js';
import { makeAtlasTurnContinuity } from '../js/atlas-turn-continuity.js';
import { makeMsgTools } from '../js/atlas-msg-tools.js';
import { continueRunLedger, makeRunLedger, registerRunLedger, requestKeyFor } from '../js/atlas-run-ledger.js';
import { makeTurnRecorder } from '../js/atlas-turn-metrics.js';

test('an unfinished observation remains addressable when a typed update changes the goal', () => {
  const continuity = makeAtlasTurnContinuity();
  const reading = { answer: 'The label reads Alder Basin.', verification: { status: 'verified' } };
  const prior = continuity.checkpoint(
    { completion: 'partial', unmet: [{ need: 'Check the public survey' }], failureReceipts: [['survey-v2', 'unavailable']] },
    { thisTurn: true, id: 'plan-survey' }, 2, 'Check the boundary shown in the image.', null, 'attempt-one',
    { owner: 'reader', imageAttachmentIds: [4], imageReading: reading, observedCostMicros: 150000 },
  );
  const revised = continuity.revisedRequest('Use the revised survey instead.', prior, true);
  const prompt = continuity.resumeRequest(revised, prior, true);
  assert.match(prompt, /Check the boundary[\s\S]*Use the revised survey instead/);
  assert.match(prompt, /plan-survey[\s\S]*Check the public survey[\s\S]*0\.15/);
  assert.deepEqual(prior.failureReceipts, [['survey-v2', 'unavailable']]);
  assert.equal(continuity.latestCheckpoint([{ __atlCheckpoint: prior }], 'different reader'), null);
  assert.equal(continuity.latestCheckpoint([{ __atlCheckpoint: prior }], 'reader'), prior);
  assert.equal(continuity.revisedRequest('Continue', prior, false), prior.request);
  assert.match(agentContext(reading, { resumed: true, imagesAvailable: false }), /no longer available[\s\S]*Alder Basin/);
  assert.equal(agentContext({ ...reading, verification: { status: 'failed' } }, { resumed: true }), '');
});

test('request relation uses model semantics without overriding an explicitly chosen effort', async () => {
  const effort = makeAtlasEffort({ L: en => en });
  const previous = { request: 'Read the tide chart from the scanned handbook.', unmet: [{ need: 'Read the midnight row' }] };
  let matches = 0;
  const decision = async relation => effort.decide({
    mode: 'medium', request: 'On second thought, use the table overleaf.', previous,
    onContinuation: () => matches++,
    ask: async (prompt, system, _images, options) => {
      assert.match(prompt, /table overleaf[\s\S]*scanned handbook[\s\S]*midnight row/);
      assert.match(system, /same_request/);
      assert.equal(options.task, 'atlas_effort');
      return { data: { effort: 'low', relation } };
    },
  });
  assert.equal(await decision('same_request'), 'medium');
  assert.equal(await decision('new_request'), 'medium');
  assert.equal(await decision(undefined), 'medium');
  assert.equal(matches, 1);
});

test('classification cost stays in the same attempt when the ledger links the request', async () => {
  const previous = { requestKey: 'request-one' };
  const first = makeRunLedger();
  first.resource('https://example.invalid/observations');
  first.checkpointResources(previous);
  const next = makeRunLedger();
  const release = registerRunLedger('attempt-two', next);
  const recorder = makeTurnRecorder({ turnKey: 'attempt-two', requestKey: 'attempt-two' });
  try {
    assert.equal(requestKeyFor('attempt-two'), 'attempt-two');
    await next.ask(async () => ({ meta: { costUsd: 0.01 } }), 'atlas_effort', 'classifier-call');
    continueRunLedger('attempt-two', previous);
    recorder.continueRequest(previous.requestKey);
    await next.ask(async () => ({ meta: { costUsd: 0.03 } }), 'atlas_turn', 'answer-call');
    next.resource('https://example.invalid/observations');
    assert.equal(requestKeyFor('attempt-two'), 'request-one');
    assert.equal(next.summary().repeatedFetches, 1);
    assert.equal(next.summary().costUsd, 0.04);
    assert.deepEqual(next.summary().providerCallIds, ['classifier-call', 'answer-call']);
    assert.equal(recorder.row({ run: next.summary() }).task_key, 'request-one');
  } finally { release(); }
});

test('a budget refusal at the first tool-model call keeps the prior attempt available', async () => {
  let calls = 0;
  const receipt = ['prior-map-operation', { objectIds: ['route-42'] }];
  const out = await makeAtlasAgent().runTurn({
    request: 'Overlay the revised readings on the saved route.',
    resume: { turnId: 12, mapReceipts: [receipt] },
    model: async () => {
      calls++;
      throw Object.assign(new Error('funding unavailable for this attempt'), { code: 'turn_cost', status: 409 });
    },
    execute: async () => assert.fail('a refused model call starts no tools'),
  });
  assert.equal(out.stopped, 'budget');
  assert.equal(out.resumedFrom, 12);
  assert.equal(calls, 1);
  assert.deepEqual(out.mapReceipts, [receipt]);
});

test('a second Continue press for the same checkpoint cannot supersede its in-flight attempt', async () => {
  let release;
  let starts = 0;
  const original = { imgs: [{ name: 'harbour gauge' }], files: [] };
  const { continueRequest } = makeMsgTools({
    L: en => en,
    originals: ids => { assert.deepEqual(ids, [6, 9]); return original; },
    resume: (_prior, resolved) => {
      assert.equal(resolved, original);
      starts++;
      return new Promise(resolve => { release = resolve; });
    },
  });
  const checkpoint = { attachmentIds: [6], imageAttachmentIds: [6, 9] };
  assert.equal(continueRequest(checkpoint, {}), true);
  assert.equal(continueRequest(checkpoint, {}), false);
  assert.equal(starts, 1);
  release();
  await Promise.resolve();
  assert.equal(continueRequest(checkpoint, {}), true);
  assert.equal(starts, 2);
  release();
});

test('Continue waits for a recovered attachment before accepting the press', async () => {
  const original = {imgs:[],files:[{name:'survey.csv',text:'station,value'}]};
  let supply;
  const ready=new Promise(resolve=>{ supply=resolve; });
  const calls=[];
  const checkpoint={attachmentIds:[7]};
  const {continueRequest}=makeMsgTools({
    L:en=>en,
    originals:ids=>{ assert.deepEqual(ids,[7]); return ready; },
    resume:(prior,resolved)=>{ calls.push([prior,resolved]); },
  });
  const accepted=()=>calls.push('accepted');
  assert.equal(continueRequest(checkpoint,{},accepted),true);
  assert.equal(continueRequest(checkpoint,{},accepted),false);
  assert.deepEqual(calls,[]);
  supply(original);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[[checkpoint,original],'accepted']);
});
