import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasWorkingMemory } from '../js/atlas-working-memory.js';
import { makeGisDatasets } from '../js/gis-datasets.js';

const prefs = new Map();
globalThis.window = globalThis;
globalThis.localStorage = {
  getItem: (key) => prefs.get(key) ?? null,
  setItem: (key, value) => prefs.set(key, String(value)),
};
const { default: caps } = await import('../js/atlas-cap-knowledge.js');
const { knowledgeStore } = await import('../js/atlas-knowledge.js');
const cap = (id) => caps.find((item) => item.row[0] === 'knowledge.' + id);
const turn = { turnId: 1, turnKey: 'knowledge-observed' };

async function investigation(t) {
  const workingMemory = makeAtlasWorkingMemory();
  const K = {
    HOST: {}, workingMemory, R: (ok, html, extra) => ({ ok, html, ...extra }),
    L: (en) => en, esc: String, warn: String, note: String,
  };
  const run = (id, args, ctx = turn) => cap(id).run(args, ctx, K);
  const remember = (statement, evidence, attrs = {}) =>
    run('remember', { claims: [{ statement, kind: 'verified', evidence, ...attrs }] });
  await run('setting', { on: true, clear: true });
  t.after(() => run('setting', { on: false, clear: true }));
  const record = (id, capability, details, turnId = turn.turnId) =>
    workingMemory.noteResult(turnId, id, 'run_capability', {}, { ok: true, status: 'completed', capability, details });
  return { run, remember, record };
}

test('calculation verification uses one observed subject, metric, period and quantity', async (t) => {
  const { run, remember, record } = await investigation(t);
  const result = {
    geography: 'Cedar Sound', concept: 'surveyed depth', seriesId: 'hydrographic:sounding',
    period: '2024', value: 17.5, unit: 'm',
  };
  const outputs = { result: { value: result }, bare: { value: 17.5, unit: 'm' },
    other: { value: { ...result, geography: 'Pine Sound', value: 175 } } };
  record('calc', 'compute.run', { compute: { ok: true, observed: true, values: outputs, codeSha256: 'example' } });
  const calc = { origin: 'calculation', resultRef: 'calc', path: 'details.compute.values.result.value.value' };
  const bare = { ...calc, path: 'details.compute.values.bare.value' };
  const original = 'The surveyed depth at Cedar Sound was 17.5 m in 2024';
  for (const statement of [
    'The surveyed depth at Pine Sound was 17.5 m in 2024',
    'The runway width at Cedar Sound was 17.5 m in 2024',
    'The surveyed depth at Cedar Sound was 17.5 m in 2025',
    'The surveyed depth at Cedar Sound was 175 m in 2024',
  ]) {
    const rejected = await remember(statement, [calc, { ...calc, path: 'details.compute.values.other.value.value' }]);
    assert.equal(rejected.ok, false, statement);
  }
  assert.equal((await remember(original, [{ ...bare, ...result }])).ok, false, 'caller-supplied metadata cannot label the scalar');
  const inference = await remember(original, [bare], { kind: 'inferred', basis: 'May be the surveyed depth; the scalar has no source label.' });
  assert.equal(inference.ok, true);
  const converted = await remember('The surveyed depth at Cedar Sound was 0.0175 km in 2024', [calc]);
  assert.equal(converted.ok, true);
  const saved = (await run('recall', {})).meta.knowledge.claims.find((item) => item.id === converted.meta.knowledge.ids[0]);
  assert.equal(saved.kind, 'verified');
  assert.equal(saved.sources[0].proof.measurement.seriesId, result.seriesId);
  assert.equal(saved.sources[0].proof.measurement.geography, result.geography);
  assert.equal(saved.sources[0].proof.measurement.period, result.period);
  assert.equal(saved.sources[0].proof.value, result.value);
  const recheck = (evidence) => run('recheck', { id: saved.id, results: [{
    outcome: 'confirmed', source: saved.sources[0].label, note: 'Still 17.5 m in the 2024 survey', evidence,
  }] });
  assert.equal((await recheck(bare)).meta.code, 'tool_claim_unsupported');
  assert.equal((await recheck(calc)).meta.knowledge.kind, 'verified');
});

test('GIS verification reads the exact registered dataset observation and its period', async (t) => {
  const { run, remember, record } = await investigation(t);
  const dataset = makeGisDatasets();
  t.after(() => { delete globalThis.IntMapData; });
  const field = '測深値';
  const id = 'ds-cedar-sound';
  const add = (value, createdAt, start = '2024', end) => dataset.add({
    id, title: 'シーダー湾測深記録', createdAt, time: { kind: 'constant', start, end },
    features: [value, 25].map((depth, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [i, i] }, properties: { [field]: depth } })),
  });
  add(17.5, 1000);
  assert.equal(dataset.declareField(id, field, { unit: 'm' }).ok, true);
  const receipt = dataset.readRecord(id, 'sample', true);
  record('import', 'data.gis', { datasetsRead: [receipt], gis: { record: dataset.describe(id) } });
  const evidence = { origin: 'app_data', resultRef: 'import', dataset: id };
  const original = '2024年のデータセット「シーダー湾測深記録」の測深値 minは1750センチメートル';
  record('two-versions', 'data.gis', { datasetsRead: [receipt], datasetsCreated: [{ id, version: '900' }], gis: { record: dataset.describe(id) } });
  const ambiguous = await remember(original, [{ ...evidence, resultRef: 'two-versions', version: '900' }]);
  assert.equal(ambiguous.meta.code, 'tool_claim_unsupported', 'a version receipt does not identify the accompanying description');
  for (const statement of [
    original.replace('シーダー', 'フレーザー'),
    original.replace('測深値', '滑走路幅'),
    original.replace('2024年', '2025年'),
    original.replace('1750', '175'),
    original.replace(' min', ' max'),
    original.replace('データセット「シーダー湾測深記録」', 'シーダー湾'),
  ]) assert.equal((await remember(statement, [evidence])).ok, false, statement);
  assert.equal((await remember(original, [{ ...evidence, version: 'another-version' }])).meta.code, 'verified_needs_source');
  const good = await remember(original, [evidence]);
  assert.equal(good.ok, true);
  const saved = (await run('recall', {})).meta.knowledge.claims.find((item) => item.id === good.meta.knowledge.ids[0]);
  assert.equal(saved.kind, 'verified');
  assert.equal(saved.sources[0].proof.version, receipt.version);
  assert.equal(saved.sources[0].proof.measurement.seriesId, 'gis.' + id + '.' + field + '.min');
  assert.equal(dataset.declareField(id, field, { unit: 'km' }).ok, true);
  assert.notEqual(dataset.versionOf(id), receipt.version, 'a changed unit must invalidate the earlier observation version');
  assert.equal((await remember(original.replace('1750センチメートル', '17.5 km'), [evidence])).ok, false);
  dataset.remove(id);
  add(18, 2000, Date.UTC(2024, 2, 14), Date.UTC(2024, 2, 15) - 1);
  assert.equal(dataset.declareField(id, field, { unit: 'm' }).ok, true);
  const narrowReceipt = dataset.readRecord(id, 'sample', true);
  record('dated', 'data.gis', { datasetsRead: [narrowReceipt], gis: { record: dataset.describe(id) } });
  const dated = original.replace('2024年', '2024-03-14年').replace('1750', '1800');
  assert.equal((await remember(dated, [evidence])).ok, false, 'an older receipt cannot read the replacement under the same id');
  assert.equal((await remember(dated, [{ ...evidence, resultRef: 'dated' }])).ok, true);
  assert.equal((await remember(dated.replace('03-14', '03-15'), [{ ...evidence, resultRef: 'dated' }])).ok, false);
});

test('old local or synchronized tool receipts remain recallable as inferences', async (t) => {
  const { run } = await investigation(t);
  const proofs = [
    { origin: 'app_data', label: 'old-airfields', proof: { resultRef: 't1.call', version: '8' } },
    { origin: 'calculation', label: 't1.call', proof: { resultRef: 't1.call', path: 'value', value: 100, unit: 'm' } },
  ];
  const ids = [];
  for (const [i, source] of proofs.entries()) {
    const id = 'kn-legacy-' + i;
    ids.push(id);
    assert.equal(await knowledgeStore().adopt({
      id, statement: 'Airport Western runway width is 100 m', kind: 'verified', at: 1000 + i, sources: [source], quantities: [{ value: 100 }],
    }), true);
  }
  const claims = (await run('recall', {})).meta.knowledge.claims.filter((item) => ids.includes(item.id));
  assert.equal(claims.length, 2);
  assert.ok(claims.every((item) => item.kind === 'inferred' && item.standing.verificationUnobserved));
  assert.deepEqual(claims.map((item) => item.sources[0].proof).reverse(), proofs.map((source) => source.proof));
  assert.ok(claims.every((item) => item.quantities === undefined));
});
