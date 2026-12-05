import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { makeGoalVerify } from '../js/atlas-goal-verify.js';
import { LIQUID_DECISION_MODEL } from '../supabase/functions/_shared/atlas-input-limits.js';

const agent = makeAtlasAgent();
const need = '二つの観測値と倍率を比較してください';
const request = need + '。';
const draft = '北側は42 Lでした。';
const prefix = '補足\u{1f5fa}\ufe0f ';
const corrected = prefix + '北側は42 L、南側は7 Lで、北側は南側の6倍です。';
const absent = { need, why: '南側と倍率の記載がありません。', seen: 'missing', evidence: 'answer' };
const adjusted = { need, how: '北側42 L、南側7 Lで6倍と比較した。', prev: 'g1' };
const baselineMeta = { modelServed: 'gpt-6.2-sol', costUsd: 0.01, usage: { inputTokens: 180, outputTokens: 35 } };
const liquidMeta = { modelServed: LIQUID_DECISION_MODEL, costUsd: 0.001, usage: { inputTokens: 90, outputTokens: 0 } };
const points = Array.from(corrected);
const start = Array.from(prefix).length;
const span = { start, end: points.length, text: points.slice(start).join('') };
const spans = (entries) => ({ data: { offsets: 'unicode_code_points', truncated: false, spans: entries }, meta: liquidMeta });
const tools = { noop: { name: 'noop', description: 'noop', parameters: { type: 'object', properties: {} } } };

async function runRevision({ compareRecheck, candidate, followUp = { met: [adjusted], unmet: [] }, revised = corrected }) {
  const calls = [];
  let baseline = 0;
  let step = 0;
  const verify = makeGoalVerify({ turnId: 'verify-1', compareRecheck, ask: async (prompt, system, images, options) => {
    calls.push({ task: options.task, prompt, turn: options.turnId });
    if (options.task === 'atlas_verify') {
      return { data: ++baseline === 1 ? { unmet: [absent] } : followUp, meta: baselineMeta };
    }
    return candidate();
  } });
  const out = await agent.runTurn({ tools, request, messages: [{ role: 'user', content: request }],
    model: async () => ({ text: step++ ? revised : draft, toolCalls: [] }),
    execute: async () => assert.fail('text-only revision must not access the map'), verify });
  return { out, calls };
}

test('compare on the real turn keeps the first independent reading, records two providers on the revision and preserves the result', async () => {
  const control = await runRevision({ compareRecheck: false, candidate: () => assert.fail('comparison disabled') });
  const trial = await runRevision({ compareRecheck: true, candidate: () => spans([span]) });
  assert.deepEqual(control.calls.map(({ task }) => task), ['atlas_verify', 'atlas_verify']);
  assert.deepEqual(trial.calls.map(({ task }) => task), ['atlas_verify', 'atlas_verify', 'atlas_decide']);
  assert.ok(trial.calls[0].prompt.includes(request), 'the first model still reads the original request');
  assert.ok(trial.calls[1].prompt.includes('g1'), 'the second full read still receives the prior finding');
  assert.ok(trial.calls.every((call) => call.turn === 'verify-1'));
  const input = JSON.parse(trial.calls[2].prompt);
  assert.equal(input.text, corrected);
  assert.ok(input.question.includes(need));
  assert.match(input.question, /negations and uncertainty/);
  assert.equal(trial.out.completion, 'complete');
  assert.deepEqual(trial.out.goalLedger, control.out.goalLedger);
  const [receipt] = trial.out.trace.goalRechecks;
  assert.equal(receipt.round, 2);
  assert.equal(receipt.requirement, 'g1');
  assert.equal(receipt.baseline.outcome, 'met');
  assert.equal(receipt.baseline.costUsd, baselineMeta.costUsd);
  assert.equal(receipt.liquid.outcome, 'met');
  assert.deepEqual(receipt.liquid.usage, liquidMeta.usage);
  assert.deepEqual(receipt.liquid.evidence, { start: span.start, end: span.end, offsets: 'unicode_code_points' });
  assert.equal(trial.out.run.modelCalls - control.out.run.modelCalls, 1);
});

test('a negated comparison can be a literal passage but the candidate cannot clear the independent finding', async () => {
  const revised = '北側は42 Lでした。南側の値は不明で、6倍とは確認できません。';
  const trial = await runRevision({ compareRecheck: true, revised,
    followUp: { unmet: [{ ...absent, prev: 'g1' }] },
    candidate: () => spans([{ start: 0, end: Array.from(revised).length, text: revised }]) });
  assert.equal(trial.out.completion, 'partial');
  assert.equal(trial.out.unmet[0].need, need);
  assert.equal(trial.out.trace.goalRechecks[0].baseline.outcome, 'unmet');
  assert.equal(trial.out.trace.goalRechecks[0].liquid.outcome, 'met');
});

test('missing evidence, mismatched Unicode offsets and provider failure remain distinct from a finding of unmet', async () => {
  for (const [candidate, outcome] of [
    [() => spans([]), 'unconfirmed'],
    [() => spans([{ ...span, start: span.start + 1 }]), 'unavailable'],
    [() => { throw new Error('Decision unavailable'); }, 'unavailable'],
  ]) {
    const trial = await runRevision({ compareRecheck: true, candidate });
    assert.equal(trial.out.completion, 'complete');
    assert.equal(trial.out.trace.goalRechecks[0].liquid.outcome, outcome);
  }
});

test('the comparison sends only one previous explicit text finding on an answer-only revision', async () => {
  const targets = [];
  const verify = makeGoalVerify({ compareRecheck: true, ask: async (_p, _s, _i, { task }) => {
    targets.push(task);
    return { data: { unmet: [] } };
  } });
  const known = { ...absent, id: 'g1' };
  const context = { request, text: corrected, answerOnlyRevision: true };
  for (const overrides of [
    { previous: null },
    { answerOnlyRevision: false, previous: { unmet: [known] } },
    { previous: { unmet: [{ ...known, evidence: 'outputs' }] } },
    { previous: { unmet: [{ ...known, evidence: 'both' }] } },
    { previous: { unmet: [{ ...known, need: '二つの数値を比較すること' }] } },
    { previous: { unmet: [known, { ...known, id: 'g2' }] } },
    { previous: { unmet: [known], unconfirmed: [{ ...known, id: 'g2' }] } },
    { previous: { unmet: [known] }, text: 'あ'.repeat(10501) },
  ]) await verify({ ...context, ...overrides });
  assert.deepEqual(targets, Array(8).fill('atlas_verify'));
});

test('the full recheck can find another missing requirement and records it alongside the targeted comparison', async () => {
  const missing = { need: '観測地点の地図', why: '該当地点の描画がない。', seen: 'missing', evidence: 'outputs' };
  const trial = await runRevision({ compareRecheck: true, candidate: () => spans([span]),
    followUp: { met: [adjusted], unmet: [missing] } });
  assert.equal(trial.out.trace.goalRechecks[0].baseline.otherUnmet, 1);
  assert.equal(trial.out.trace.goalRechecks[0].baseline.outcome, 'met');
  assert.equal(trial.out.unmet[0].need, missing.need);
});

test('MapReport gets one synthesis call plus publisher metadata; choosing the article cannot supply missing incident details', async () => {
  globalThis.window ??= globalThis;
  const { default: research } = await import('../js/atlas-cap-research.js');
  const mapReport = research.find(({ row }) => row[0] === 'research.mapReport');
  const url = 'https://www.networkrailmediacentre.co.uk/news/m6-opens-early-after-successful-railway-bridge-installation';
  const article = {
    title: 'M6 opens half a day early after successful railway bridge installation',
    src: 'Network Rail', date: '2026-01-11', url, place: 'Penrith',
  };
  const calls = [];
  const maps = [];
  let decisionOnly = false;
  const K = {
    L: (en) => en, WORLD_RE: /a^/, _langLine: () => 'English', _lnorm: (s) => s, esc: String,
    _gdeltNews: async (_topic, sink) => sink.push(article), _gnewsNews: async () => {}, _newsData: () => {},
    geocode: async () => ({ lng: -2.75, lat: 54.66 }), GLEDGER: {},
    askAI: async (prompt, system, _images, { task }) => {
      calls.push({ task, prompt });
      return JSON.stringify(decisionOnly ? { index: 0 } : {
        title: 'M6 reopens after bridge installation',
        overview: 'The motorway reopened early after installation of a new railway bridge.',
        items: [{ name: 'M6 reopening', locationName: 'Penrith', country: 'UK',
          summary: 'The motorway reopened about half a day early after railway bridge works.', date: null, evidenceIds: ['e1'] }],
      });
    },
    aiParseJSON: JSON.parse, _poiAdd: () => false, clearPois: () => { K._pois = []; },
    paintPois: () => { maps.push(K._pois); return true; },
    _atlCleanUrl: (value) => ({ url: value }), linkCards: () => '', _PINNED: (extra) => extra,
  };
  const action = { topic: 'Map the M6 reopening and explain when the railway was scheduled to reopen', count: 1 };
  const result = await mapReport.run(action, {}, K);
  assert.equal(result.ok, true);
  assert.equal(maps.length, 1);
  assert.deepEqual(maps[0].map(({ lat, lng, url: source }) => ({ lat, lng, source })), [{ lat: 54.66, lng: -2.75, source: url }]);
  assert.match(String(result.html), /The motorway reopened early after installation/);
  assert.match(String(result.html), /half a day early after railway bridge works/);
  assert.deepEqual(calls.map(({ task }) => task), ['map_report']);
  assert.ok(calls[0].prompt.includes(article.title));
  const sourceLines = calls[0].prompt.split('\n').map(line => line.trim()).filter(line => line.startsWith('url: '));
  assert.deepEqual(sourceLines, ['url: ' + url]);
  for (const bodyFact of ['13 hours', '4,200-tonne', '15 January', 'Oxenholme']) {
    assert.ok(!calls[0].prompt.includes(bodyFact), bodyFact);
  }
  decisionOnly = true;
  calls.length = 0;
  maps.length = 0;
  const choice = await mapReport.run(action, {}, K);
  assert.equal(choice.meta.code, 'NO_MAPPABLE_ITEMS');
  assert.equal(maps.length, 0);
  assert.equal(calls.length, 1);
});
