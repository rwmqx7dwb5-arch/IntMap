import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseHeldDatasets, chooseSearchCapabilities, decideFromData } from '../js/atlas-data-decide.js';
import { ATTACH_LOG } from '../js/atlas-attach-log.js';
import { webEvidence } from '../js/atlas-web-evidence.js';
import { makeAtlasWorkingMemory } from '../js/atlas-working-memory.js';
import { makeAtlasToolSurface } from '../js/atlas-toolsurface.js';
import { LIQUID_DECISION_MODEL } from '../supabase/functions/_shared/atlas-input-limits.js';

const turn = { turnId: 2, turnKey: 'decision-reference-test', signal: new AbortController().signal };
const question = '確認したい情報';
const literal = '解除しました🚲。';
const wrap = data => ({ meta: { modelServed: LIQUID_DECISION_MODEL }, data });

function kitchen(answer) {
  const requests = [];
  return { requests, L: (_, jp) => jp, esc: value => value,
    askAIJSONEnvelope: async (json, system, images, options) => {
      const input = JSON.parse(json);
      requests.push({ input, options });
      return wrap(answer(input));
    },
  };
}

function locate({ text }) {
  const index = text.indexOf(literal);
  const start = Array.from(text.slice(0, Math.max(0, index))).length;
  return { offsets: 'unicode_code_points', truncated: false,
    spans: index < 0 ? [] : [{ start, end: start + Array.from(literal).length, text: literal, probability: 0.91 }] };
}

function datasetFixture() {
  let version = 'edition-1';
  const record = { id: 'roads', title: 'Street inventory', kind: 'vector', count: 1,
    fields: [{ name: 'status', type: 'string' }, { name: 'km', type: 'number', unit: 'km' }],
    attributeRows: async () => [{ properties: { status: literal } }] };
  return { get: id => id === record.id ? record : null, versionOf: () => version, stale: () => false,
    list: () => [record], change: () => { version += '+'; } };
}

test('original dataset calls and exact field IDs retain their shapes and bypass a model where possible', async () => {
  const K = kitchen(locate);
  const registry = datasetFixture();
  const decide = args => decideFromData({ question, ...args }, turn, K, () => registry);
  const old = await decide({ dataset: 'roads', row: 1, field: 'status' });
  assert.equal(old.meta.extraction.dataset, 'roads');
  assert.equal(old.meta.extraction.spans[0].text, literal);
  assert.equal(old.meta.extraction.spans[0].start, 0);
  assert.equal(old.meta.extraction.offsets, 'unicode_code_points');
  const fields = { kind: 'dataset-fields', dataset: 'roads', version: 'edition-1' };
  const exact = await decide({ question: 'km', candidatesRef: fields });
  assert.equal(exact.meta.selection.id, 'km');
  assert.equal(exact.meta.selection.basis, 'exact');
  assert.equal(K.requests.length, 1);
  registry.change();
  assert.equal((await decide({ candidatesRef: fields })).meta.code, 'decision_candidates_unavailable');
  assert.equal(K.requests.length, 1);
});

test('returns verified original spans and two coordinate systems after a long Japanese window', async () => {
  ATTACH_LOG.reset();
  const text = '前。'.repeat(5290) + '😀原文から' + literal + '末尾';
  const rec = { name: 'roads.txt', kind: 'text', text, truncated: true, incompleteText: false };
  ATTACH_LOG.remember(2, [], [rec]);
  const issued = JSON.parse(ATTACH_LOG.decisionRefs(2, ['roads.txt']).match(/sourceRef (\{[^\n]+\})/)[1]);
  const K = { ...kitchen(locate), ATTACH_LOG };
  const decide = sourceRef => decideFromData({ question, sourceRef }, turn, K);
  const first = await decide(issued);
  assert.equal(first.exec.status, 'partial');
  assert.deepEqual(first.meta.extraction.missing, ['unprocessed_range']);
  assert.equal(first.meta.extraction.range.processed.end, 10500);
  assert.ok(K.requests[0].input.text.length <= 10500);
  const next = await decide(first.meta.extraction.nextSourceRef);
  assert.equal(next.meta.extraction.status, 'matched');
  assert.equal(next.meta.extraction.spans[0].sourceRange.start, text.indexOf(literal));
  assert.equal(next.meta.extraction.spans[0].start, Array.from(text.slice(10500, text.indexOf(literal))).length);
  assert.equal(next.meta.externalSource, true);
  const split = await decide({ ...issued, range: { start: text.indexOf('😀') + 1, end: text.length } });
  assert.equal(split.meta.code, 'decision_range_invalid');
  assert.equal(K.requests.length, 2);
  ATTACH_LOG.rewind(2);
  assert.equal((await decide(issued)).meta.code, 'decision_source_unavailable');
});

test('retained web editions enforce the reader, and later ranges leave existing read receipts intact', async () => {
  const K = kitchen(locate);
  const text = '資料。'.repeat(8) + literal;
  const url = 'https://example.org/held';
  const ctx = { turn: turn.turnKey, reader: turn.turnKey, chars: 8 };
  const entry = webEvidence.rememberDocument('render', { url, text }, ctx).entry;
  const sourceRef = { kind: 'web', id: entry.id, version: entry.id,
    range: { start: text.indexOf(literal), end: text.length } };
  const out = await decideFromData({ question, sourceRef }, turn, K);
  assert.equal(out.meta.extraction.url, url);
  assert.equal(out.meta.extraction.spans[0].sourceRange.end, text.length);
  assert.equal(webEvidence.documentForReader(entry.id, ctx).text, text.slice(0, 8));
  const blocked = await decideFromData({ question, sourceRef }, { ...turn, turnKey: 'other' }, K);
  assert.equal(blocked.meta.code, 'decision_source_unavailable');
  const wrongVersion = await decideFromData({ question, sourceRef: { ...sourceRef, version: 'older' } }, turn, K);
  assert.equal(wrongVersion.meta.code, 'decision_source_unavailable');
  assert.equal(K.requests.length, 1);
  webEvidence.clear();
});

test('looks up tool text by retained path, rejects mismatched quotes and fails when the original result disappears', async () => {
  const workingMemory = makeAtlasWorkingMemory();
  const id = workingMemory.noteResult(1, 'operation', 'run_capability',
    {}, { ok: true, ingests: 'external', text: '余分', details: { body: literal } });
  const sourceRef = { ...workingMemory.resultReference(id), path: 'details.body' };
  const K = { ...kitchen(locate), workingMemory };
  const actual = await decideFromData({ question, sourceRef }, turn, K);
  assert.equal(actual.meta.extraction.spans[0].text, literal);
  assert.equal(K.requests[0].input.text, literal);
  assert.equal(actual.meta.externalSource, true);
  const malformed = { ...kitchen(input => {
    const answer = locate(input);
    answer.spans[0].text = 'changed';
    return answer;
  }), workingMemory };
  assert.equal((await decideFromData({ question, sourceRef }, turn, malformed)).meta.code, 'decision_unavailable');
  workingMemory.noteResult(1, 'operation', 'run_capability', {}, { ok: true, text: 'replacement' });
  assert.equal((await decideFromData({ question, sourceRef }, turn, K)).meta.code, 'decision_source_unavailable');
});

test('returns only distinct live choices, caches a stable field edition and detects revisions during model work', async () => {
  const K = kitchen(() => ({ choices: ['km', 'status'] }));
  const registry = datasetFixture();
  const candidatesRef = { kind: 'dataset-fields', dataset: 'roads', version: 'edition-1' };
  const choose = (deps, ref = candidatesRef) => decideFromData({ question, candidatesRef: ref, multiple: true }, turn, deps, () => registry);
  const received = await choose(K);
  assert.deepEqual(received.meta.selection.choices, ['km', 'status']);
  assert.equal(received.meta.selection.id, 'km');
  assert.deepEqual(K.requests[0].input.candidateIds, ['status', 'km']);
  assert.equal(K.requests[0].input.mode, 'select');
  assert.equal(K.requests[0].input.multiple, true);
  await choose(K);
  assert.equal(K.requests.length, 1);
  const invented = kitchen(() => ({ index: 1, probability: .91, choices: ['km', 'invented'] }));
  assert.equal((await choose(invented)).meta.code, 'decision_unavailable');
  const changed = kitchen(() => {
    registry.change();
    return { index: 1, probability: .91, choices: ['km'] };
  });
  assert.equal((await choose(changed)).meta.code, 'decision_candidates_changed');
});

test('candidate failures distinguish insufficient evidence from a conclusive no-match when reported by the model', async () => {
  const candidates = [{ id: 'one', description: 'One' }, { id: 'two', description: 'Two' }];
  const decide = status => decideFromData({ question, candidates }, turn,
    kitchen(() => ({ index: null, probability: .9, status })));
  assert.equal((await decide('insufficient_evidence')).meta.userGoalSatisfied, false);
  assert.equal((await decide('no_match')).meta.userGoalSatisfied, true);
  assert.equal((await decide(undefined)).meta.selection.status, 'no_match_or_insufficient');
});

test('weak discovery adds descriptions for selected real tools while exact and unavailable searches keep their results', async () => {
  const caps = ['data.alpha', 'data.beta', 'data.gamma'].map(id => ({ id, description: id, category: 'data' }));
  const schema = { type: 'object', properties: {} };
  const capabilities = {
    all: () => caps,
    resolve: id => caps.find(cap => cap.id === id),
    catalogText: ids => ids.join(' '),
    searchFused: async text => text === 'data.beta'
      ? { basis: 'exact', ranked: [{ id: text }], strong: [{ id: text }] }
      : { basis: 'lexical', ranked: [{ id: 'data.alpha', rank: 1 }, { id: 'data.beta', rank: 2 }],
        strong: [], belowThreshold: [{ id: 'data.gamma' }] },
  };
  const calls = [];
  let choice = ['data.gamma', 'data.beta'];
  const K = { ...kitchen(() => choice && { choices: choice }), CAPS: capabilities };
  const surface = makeAtlasToolSurface({ capabilities, schemas: { get: () => schema },
    decideCapabilities: (q, ids) => { calls.push(ids); return chooseSearchCapabilities(q, ids, turn, K); },
  });
  const execute = surface.makeExecute({}, {});
  const find = (query, facts) => execute({ name: 'find_capability', arguments: { query } }, facts);
  assert.equal((await find('data.beta', {})).matches.length, 1);
  assert.deepEqual(calls, []);
  const weak = await find('未確定の地図操作', {});
  assert.deepEqual(calls[0], caps.map(cap => cap.id));
  assert.deepEqual(weak.matches.map(row => row.id), caps.map(cap => cap.id));
  assert.equal(weak.matches[0].rank, 1);
  assert.deepEqual(weak.documentedIds, ['data.beta', 'data.gamma']);
  assert.ok(weak.matches.slice(1).every(row => row.detail === undefined));
  choice = null;
  assert.deepEqual(await find('別の地図操作', {}), await find('別の地図操作'));
  const unknown = await find('data.unknown', {});
  assert.equal(unknown.decision, undefined);
  assert.equal(calls.length, 2);
});

test('held search uses a semantic decision only after lexical results are empty and retains its original response', async () => {
  const cap = { id: 'data.gisRemote', legacy: 'gisRemote' };
  let held = [];
  const invocations = [];
  const rows = ['roads', 'parks'].map(id => ({ id, title: id }));
  const registry = { get: id => rows.find(row => row.id === id), list: () => rows, versionOf: () => 'v1', stale: () => false };
  const K = kitchen(() => ({ index: 1, probability: 0.97 }));
  const gis = { remote: async action => ({ entries: rows.filter(row => action.bounds && !action.q), total: rows.length }) };
  const surface = makeAtlasToolSurface({
    capabilities: { resolve: id => id === cap.id ? cap : null }, schemas: {},
    decideHeldDatasets: (action, bounds) => {
      invocations.push({ action, bounds });
      return chooseHeldDatasets(action, bounds, turn, K, registry, gis);
    },
  });
  const bounds = [130, 35, 140, 45];
  const execute = surface.makeExecute({}, { validateAgainst() {} },
    async () => ({ ok: true, exec: { gisRemote: { held, bounds } }, meta: { gisRemote: { action: 'search', held } } }));
  const search = (overrides = {}) => execute({ name: 'run_capability', arguments: { id: cap.id, args: {
    action: 'search', origins: ['held'], q: question, inView: true, time: '2020', ...overrides,
  } } }, {});
  const weak = await search();
  assert.deepEqual(weak.details.gisRemote.held, []);
  assert.equal(weak.details.gisRemote.decision.id, 'parks');
  assert.deepEqual(weak.details.gisRemote.decision.candidate, rows[1]);
  assert.equal(invocations[0].action.time, '2020');
  assert.deepEqual(invocations[0].bounds, bounds);
  held = [{ id: 'current' }];
  assert.equal((await search()).details.gisRemote.decision, undefined);
  held = [];
  assert.equal((await search({ origins: ['held', 'catalogue'] })).details.gisRemote.decision, undefined);
  assert.equal((await search({ ref: 'dataset:current' })).details.gisRemote.decision, undefined);
  assert.equal(invocations.length, 1);
});

test('an escaped payload uses a window that survives the proxy JSON limit', async () => {
  ATTACH_LOG.reset();
  const text = '前'.repeat(4) + '\u0000'.repeat(8000) + literal;
  ATTACH_LOG.remember(2, [], [{ kind: 'text', name: 'escapes.txt', text }]);
  const ref = JSON.parse(ATTACH_LOG.decisionRefs(2, ['escapes.txt']).match(/sourceRef (\{[^\n]+\})/)[1]);
  const K = { ...kitchen(locate), ATTACH_LOG };
  const decision = await decideFromData({ question, sourceRef: ref }, turn, K);
  assert.equal(decision.exec.status, 'partial');
  assert.ok(decision.meta.extraction.range.processed.end < 8000);
  assert.ok(JSON.stringify(K.requests[0].input).length <= 24000);
});
