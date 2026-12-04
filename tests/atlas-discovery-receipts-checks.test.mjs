import assert from 'node:assert/strict';
import test from 'node:test';

import { compactFind, productModules, replayOne } from '../scripts/atlas-eval/replay.mjs';
import { discoverySearches, FIND_OPTS, reachOf, turnReach } from '../scripts/atlas-eval/reach.mjs';
import { capOfCall } from '../scripts/atlas-eval/judge.mjs';

const P = await productModules((path) => import('../' + path));
const schema = P.makeAtlasSchemas();
const docs = P.makeAtlasCatalogText({}, {});
const search = (query, hints = {}) => ({ name: 'find_capability', arguments: { query, ...hints } });

function setup(deps = {}) {
  const { semantic = async () => ({ state: 'signed_out' }), ...hooks } = deps;
  const capabilities = P.makeAtlasCapabilities({});
  capabilities.bindRuntime({ docs, schemas: schema, semantic });
  const surface = P.makeAtlasToolSurface({ ...hooks, capabilities, schemas: schema });
  return { capabilities, surface };
}

test('the surface and reach report distinguish a tied rank, its presented position and semantic availability', async () => {
  const { capabilities, surface } = setup();
  const query = '稜線の両側の植生を比較';
  const ranked = capabilities.search(query, FIND_OPTS).ranked;
  const id = 'data.gisRemote';
  const position = ranked.findIndex((row) => row.id === id) + 1;
  const reply = await surface.find(query);
  assert.ok(position > 5);
  assert.equal(reply.matches[position - 1].rank, 1);
  assert.equal(reply.matches[position - 1].position, position);
  assert.equal(reply.semantic.state, 'unavailable');
  assert.equal(reply.semantic.reason, 'signed_out');
  assert.equal((await surface.find('qxklnvzxpsqw')).semantic.reason, 'signed_out');
  const original = reachOf([{ id: 'control', text: query, capabilities: [id] }], capabilities).byQuestion[0];
  assert.equal(original.firstCandidates.length, 5);
  assert.deepEqual(original.expected, [{ id, rank: 1, position }]);

  const trace = { calls: [{ name: 'find_capability', args: { query }, result: reply },
    { name: 'run_capability', args: { id, args: {} }, result: { capability: id, status: 'failed', code: 'no_coverage' } }],
  replies: [{ toolCalls: [{ name: 'run_capability', arguments: { id, args: {} } }] }],
  nativeDiscovery: { promoted: [{ step: 1, tool: reply.matches[position - 1].tool }],
    calls: [{ capability: id, status: 'failed', result: 'observed-result' }] },
  operations: [{ capabilityId: id, status: 'failed', code: 'no_coverage' }] };
  const [receipt] = discoverySearches(trace);
  assert.equal(receipt.matches[position - 1].position, position);
  const [stage] = turnReach(original.expected, trace, capOfCall);
  assert.equal(stage.originalLexicalPosition, position);
  assert.equal(stage.searches[0].rank, 1);
  assert.equal(stage.searches[0].position, position);
  assert.equal(stage.searches[0].semantic.reason, 'signed_out');
  assert.equal(stage.searches[0].firstCandidates.length, 5);
  assert.equal(stage.modelChoices.length, 1);
  assert.equal(stage.calls[0].code, 'no_coverage');
  assert.equal(stage.execution[0].status, 'failed');
  assert.equal(stage.promoted[0].step, 1);
  assert.equal(stage.nativeExecutions[0].result, 'observed-result');
});

test('the discovery path distinguishes browser readiness from a declared durable twin', async () => {
  const { surface } = setup();
  const twin = (await surface.find('data.gis')).matches.find(row => row.id === 'data.gis').execution;
  assert.equal(twin.browser.place, 'browser');
  assert.equal(twin.browser.registry.available, false, 'this registry has no live browser executor');
  assert.equal(twin.durableJob.place, 'supabase_edge');
  assert.equal(twin.durableJob.supported, true);
  assert.equal(twin.durableJob.available, null, 'discovery makes no Edge request');
  assert.ok(twin.durableJob.requires.includes('gis'));
  assert.ok(twin.durableJob.datasetSlots.includes('inputs'));
  const optional = (await surface.find('compute.run')).matches.find(row => row.id === 'compute.run').execution.durableJob;
  assert.equal(optional.place, 'compute_worker');
  assert.equal(optional.available, null);
  assert.equal(optional.configurationRequired, true);
  assert.deepEqual(optional.checkWith, { capability: 'jobs.status', args: { capabilities: true } });
  const pageOnly = (await surface.find('view.pitch')).matches.find(row => row.id === 'view.pitch').execution;
  assert.equal(pageOnly.durableJob.supported, false);
});

test('an inconclusive meaning search exposes leads and browsing without making them executable matches', async () => {
  const { capabilities, surface } = setup({ semantic: async (_query, catalogue) => ({
    state: 'ok', sims: Object.fromEntries(catalogue.entries.map((entry, index) => [entry.id, index % 19 / 100])),
  }) });
  const term = 'qzxnvblmpcrk';
  const reply = await surface.find(term, { category: capabilities.resolve('time.travel').category });
  assert.equal(reply.search.status, 'below_threshold');
  assert.equal(reply.search.lexicalMatches, 0);
  assert.equal(reply.search.semanticMatches, 0);
  assert.ok(reply.exploration.length);
  assert.ok(reply.browse.some((item) => item.id === 'time.travel'));
  assert.equal(reply.matches.length, 0);
  assert.equal(surface.promotionsOf(reply).length, 0);
  const [receipt] = discoverySearches({ calls: [{ name: 'find_capability', args: { query: term }, result: reply }] });
  assert.equal(receipt.status, 'below_threshold');
  assert.equal(receipt.lexicalMatches, 0);
  assert.equal(receipt.semanticMatches, 0);
  assert.equal(receipt.matches.length, 0);
  assert.deepEqual(receipt.exploration.map(row => row.id), reply.exploration.map(row => row.id));
  assert.ok(receipt.browsed.some(row => row.id === 'time.travel'));
  assert.match(reply.note, /Try different wording, a category/);
  assert.ok((await surface.find('time.travel')).matches.find((match) => match.id === 'time.travel').schema);
});

test('bilingual edits find a compatible existing shape and its stable ID without promoting it for other searches', async () => {
  const line = { id: 'trace-12', kind: 'line', editable: ['color', 'width'] };
  const area = { id: 'area-24', kind: 'area', selectedAt: '2026-12-01T00:00:00Z', editable: ['opacity'] };
  const point = { id: 'point-5', kind: 'point', editable: ['name'] };
  const { surface } = setup({
    focusedObjects: () => [area, line],
    objectById: (id) => [area, line, point].find((row) => row.id === id),
    parseColor: (value) => /^(?:red|赤)$/i.test(value) ? '#ff0000' : null,
  });
  const find = surface.makeExecute(surface.baseTools(), P.makeAtlasAgent());
  const examples = [
    ['Make the line you just drew red', {}, line, ['color']],
    ['さっき描いた線だけ赤くして', {}, line, ['color']],
    ['Make the selected polygon translucent', {}, area, ['opacity']],
    ['先ほどの面を透かして', {}, area, ['opacity']],
    ['Give it a new name', { objectId: point.id }, point, ['name']],
    ['Thicken it', { objectId: line.id }, line, ['width']],
  ];
  for (const [query, hints, object, fields] of examples) {
    const result = await find(search(query, hints));
    assert.equal(result.matches[0]?.id, 'map.object', query);
    assert.ok(result.matches[0].schema.properties.id);
    assert.deepEqual(result.objectContext, { fields, targets: [{ id: object.id, kind: object.kind }] }, query);
  }
  for (const [query, hints] of [
    ['How is the weather in this area?', {}],
    ['Draw another line in red', {}],
    ['Make the selected polygon red', {}],
    ['Thicken it', { objectId: 'absent' }],
    ['Explain the history of the coastline', { objectId: line.id }],
  ]) {
    const result = await find(search(query, hints));
    assert.equal(result.objectContext, undefined, query);
  }
});

test('the real turn loop refreshes an identical contextual search after a map writer', async () => {
  const first = { id: 'first-trace', kind: 'line', editable: ['width'] };
  const next = { id: 'replacement-trace', kind: 'line', editable: ['width'] };
  let recent = first;
  const { surface } = setup({ focusedObjects: () => [recent] });
  const agent = P.makeAtlasAgent();
  const tools = surface.baseTools();
  const edit = search('Make the previous line wider');
  const writer = { name: 'run_capability', arguments: { id: 'map.object', args: { op: 'remove', id: first.id } } };
  let count = 0;
  const execute = surface.makeExecute(tools, agent, async () => {
    recent = next;
    return { ok: true, meta: { status: 'completed' } };
  });
  const model = async () => {
    const action = [edit, writer, edit][count++];
    return action
      ? { turnState: 'continuing', toolCalls: [{ id: 'call-' + count, ...action }] }
      : { text: 'The target has been identified.', toolCalls: [] };
  };
  const result = await agent.runTurn({ model, tools, execute, footprint: (call) => surface.footprintOf(call, tools),
    promote: surface.promotionsOf, messages: [{ role: 'user', content: 'Update the selected line' }] });
  const searches = result.results.filter((record) => record.name === 'find_capability');
  assert.deepEqual(searches.map((record) => record.objectContext?.targets[0]?.id), [first.id, next.id]);
});

test('the parent retries a prior unavailable search and resolves an exact id without a semantic request', async () => {
  let transports = 0;
  const correct = 'data.gisRemote';
  const { surface } = setup({ semantic: async (_query, catalogue) => ++transports === 1
    ? { state: 'unreachable' }
    : { state: 'ok', sims: Object.fromEntries(catalogue.entries.map((row, i) => [row.id, row.id === correct ? 0.98 : i % 13 / 100])) } });
  const agent = P.makeAtlasAgent(), tools = surface.baseTools();
  const call = search('qzxnplrv');
  let step = 0;
  const result = await agent.runTurn({
    tools, execute: surface.makeExecute(tools, agent), messages: [{ role: 'user', content: 'Find a data capability.' }],
    model: async () => ++step <= 2
      ? { turnState: 'continuing', toolCalls: [{ id: 'find-' + step, ...call }] }
      : { text: 'Search complete.', toolCalls: [] },
  });
  assert.equal(transports, 2);
  assert.deepEqual(result.trace.discovery.searches.map(row => row.semantic.state), ['unavailable', 'ok']);
  assert.equal(result.trace.discovery.searches[1].candidates[0].id, correct);
  assert.deepEqual((await surface.find(correct)).matches.map(row => row.id), [correct]);
  assert.equal(transports, 2);
});

test('semantic replay preserves ranks, display details and different inputs to the same search wording', async () => {
  const { surface } = setup();
  const query = 'nearest hospital';
  const a = search(query, { have: ['place'] });
  const b = search(query, { have: ['point'] });
  const semantic = { state: 'ok', candidates: 2 };
  const left = surface.describe(query, [{ id: 'data.gisRemote', rank: 2 }, { id: 'data.weather', rank: 2 }],
    'lexical+semantic', semantic, ['data.gisRemote'], ['data.gisRemote']);
  const right = surface.describe(query, [{ id: 'data.weather', rank: 1 }], 'lexical+semantic', semantic);
  assert.equal(left.matches.length, 2);
  const find = [[a, left], [b, right]].map(([call, reply]) => ({ query, args: call.arguments, result: compactFind(reply, surface) }));
  const result = await replayOne({ id: 'semantics', text: query, lang: 'en',
    model: [
      { turnState: 'continuing', toolCalls: [{ id: 'left', ...a }, { id: 'right', ...b }] },
      { text: 'Both choices were examined.', toolCalls: [] },
    ], world: { find } }, P);
  const results = result.calls.map((call) => JSON.parse(call.resultText));
  assert.deepEqual(result.divergences, []);
  assert.deepEqual(results.map((reply) => reply.matches.map((m) => m.id)), [['data.gisRemote', 'data.weather'], ['data.weather']]);
  assert.deepEqual(results[0].matches.map(({ rank, position }) => [rank, position]), [[2, 1], [2, 2]]);
  assert.ok(results[0].matches[0].schema);
  assert.equal(results[0].matches[1].schema, undefined);
  assert.deepEqual(results[0].documentedIds, ['data.gisRemote']);
  assert.deepEqual(results[0].semantic, semantic);
});
