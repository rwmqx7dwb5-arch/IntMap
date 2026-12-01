import test from 'node:test';
import assert from 'node:assert/strict';
import researchEntries from '../js/atlas-cap-research.js';
import { claimFromInput, normalize } from '../js/atlas-knowledge-store.js';
import { makeDelegationStore, useDelegationStore } from '../js/atlas-delegate.js';
import { makeAtlasEvidence } from '../js/atlas-evidence.js';
import { buildTurnMetrics } from '../js/atlas-turn-metrics.js';
import { integrate, verifyOutcome } from '../js/atlas-orchestrate.js';
import { decideClaims } from '../js/atlas-claim-check.js';
import { datasetFacts } from '../js/evidence-graph-record.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { memoryBackend } from '../js/atlas-notebook-store.js';
import { gradeAnswer } from '../scripts/atlas-eval/grade.mjs';
import { boundRegistry, FIND_OPTS } from '../scripts/atlas-eval/reach.mjs';
import { productModules } from '../scripts/atlas-eval/replay.mjs';

const finding = (id, claim, source = 'https://example.org/' + id, excerpt = claim) => ({
  id, state: 'done', findings: [{ claim, source, excerpt, place: 'Lower basin', date: '2024' }],
});
const row = (properties) => ({ type: 'Feature', geometry: null, properties });

test('source observations survive integration in both orders, including signs and comparison operators', () => {
  for (const pair of [['Annual flow changed by −2%', 'Annual flow changed by +2%'],
    ['The stage was <20 m', 'The stage was >20 m'], ['The annual flow rose 7%', 'The annual flow fell 7%']]) {
    for (const claims of [pair, [...pair].reverse()]) {
      const workers = claims.map((claim, index) => finding(String(index), claim));
      const out = integrate(workers);
      assert.deepEqual(out.findings.map((f) => f.claim).sort(), [...pair].sort());
      assert.ok(out.findings.every((f) => f.alsoFoundBy.length === 0 && f.observations[0].source));
      assert.equal(out.placeOverlaps[0].numbersDiffer, true);
    }
  }
  const a = finding('a', 'Salt load changed by 8%', 'https://example.org/table?utm_source=mail');
  const b = finding('b', a.findings[0].claim, 'https://example.org/table');
  const c = finding('c', a.findings[0].claim, 'https://example.net/table');
  const heldText = (url) => new URL(url).hostname === 'example.org' ? { text: a.findings[0].excerpt, sourceVersion: 'held-table' } : null;
  const integrated = integrate([a, b, c], { heldText });
  assert.deepEqual(integrated.sourceStages, { cited: 2, retrieved: 1, matched: 1 });
  assert.deepEqual(integrated.findings[0].observations.map((f) => f.stage), ['matched', 'matched', 'cited']);
  const citedOnly = integrated.findings[0].observations[2];
  const m = buildTurnMetrics({ results: [{ delegated: [{ findings: [citedOnly] }] }] }, { cites: [citedOnly.source] });
  assert.deepEqual([m.claims_cited, m.claims_evidenced, m.claims_backing, m.verify_unchecked], [1, 0, 0, 1]);
});

test('a matching full paragraph can contradict the claimed direction despite a checker saying supported', () => {
  const of = finding('a', 'Annual flow increased 2%');
  delete of.findings[0].place;
  delete of.findings[0].date;
  const det = decideClaims(of, null);
  const text = 'Annual flow decreased 2%';
  const by = finding('b', of.findings[0].claim, 'https://example.org/report', text);
  Object.assign(by.findings[0], { id: det.claims[0].id, verdict: 'supported' });
  const report = verifyOutcome([{ of, by, det }], { heldText: () => ({ text, sourceVersion: 'v1' }) });
  assert.equal(report.counts.supported, 0);
  assert.equal(report.counts.contradicted, 1);
  assert.equal(report.checked[0].mismatch, 'direction');
  assert.equal(report.checked[0].sourceVersion, 'v1');
});

test('delegation reuses an unchanged exact GIS read across camera movement and refreshes only edited input', async (t) => {
  const prev = globalThis.window;
  globalThis.window = globalThis;
  const data = makeGisDatasets();
  useDelegationStore(makeDelegationStore(memoryBackend()));
  t.after(() => { useDelegationStore(null); delete globalThis.IntMapData; globalThis.window = prev; });
  const a = data.add({ id: 'sample-a', title: 'Early observations', provenance: { kind: 'import' }, features: [row({ value: 11 }), row({ value: 31 })] });
  const b = data.add({ id: 'sample-b', title: 'Other observations', provenance: { kind: 'import' }, features: [row({ value: 45 })] });
  const e = researchEntries.find((entry) => entry.row[0] === 'research.delegate');
  let x = 0;
  const reads = [];
  const K = { R: (ok, html, rest) => ({ ok, html, ...rest }), esc: String, L: (en) => en,
    _curTurnKey: 'dataset-resume', ASTATE: { snapshot: () => ({ camera: { x } }) },
    classifyCapability: () => 'read', askAIJSONEnvelope: () => { throw new Error('A direct capability task must not call the model'); },
    async runReadCapability(_id, args) {
      const id = args.inputs[0];
      reads.push(id);
      const count = data.get(id).features().filter((f) => f.properties.value >= 20).length;
      return { ok: true, meta: { count, datasetsRead: [data.readRecord(id, 'filter', true)] } };
    },
  };
  const tasks = [a, b].map((ds) => ({ id: ds.id, kind: 'capability', capability: 'data.gis', args: { inputs: [ds.id], op: 'filter' } }));
  const run = async () => (await e.run({ tasks }, {}, K)).meta.delegated;
  assert.deepEqual((await run()).map((d) => d.data.count), [1, 1]);
  x++;
  assert.ok((await run()).every((d) => d.resumed));
  assert.ok(data.editValues(a.id, [{ index: 0, field: 'value', value: '28' }]).ok);
  const edited = await run();
  assert.deepEqual(edited.map((d) => d.data.count), [2, 1]);
  assert.deepEqual(edited.map((d) => d.resumed), [undefined, true]);
  assert.deepEqual(reads, [a.id, b.id, a.id]);
});

test('the last GIS column can supply evidence while the model receives a bounded preview', () => {
  const evidence = makeAtlasEvidence().makeEvidenceRegistry({});
  const fields = Array.from({ length: 5 }, (_, i) => ({
    name: 'field' + i, type: 'number', filled: 3, min: i, max: 48 + i, unit: 'm',
  }));
  for (const order of [fields, [...fields].reverse()]) {
    const data = { get: () => ({ title: 'Survey field maxima', id: 'survey', count: 3, fields: order }) };
    const [fact] = datasetFacts(data, ['survey'], () => 'survey-node', () => 'survey-v2');
    const record = evidence.addAppData(fact);
    assert.equal(record.supportFacts.find((f) => f.seriesId === 'gis.survey.field4.max')?.value, 52);
    assert.equal(record.graphVersion, 'survey-v2');
    const line = evidence.promptBlock().split('\n').at(-1);
    assert.equal(line.match(/fact: /g).length, 12);
  }
});

test('kept calculation quantities respect recorded units, sign, and the original value', () => {
  const resultRef = 't9.call', path = 'details.compute.values.result.value.value';
  const proof = { resultRef, path, value: -17.5, unit: 'm' };
  const measurement = { seriesId: 'survey:elevation', concept: 'elevation', geography: 'Shoal X', period: '2024', value: -17.5, unit: 'm' };
  const context = { observeEvidence: () => ({ origin: 'calculation', label: resultRef, proof, measurements: [measurement] }) };
  const checked = (statement) => claimFromInput({ statement, kind: 'verified', evidence: [{}] }, 1, null, context);
  assert.deepEqual(checked('Shoal X elevation was −1,750 cm in 2024.').claim.quantities, [{ ...measurement, path, resultRef, version: undefined }]);
  for (const statement of ['Shoal X elevation was −175 m in 2024.', 'Shoal X elevation was +17.5 m in 2024.']) {
    assert.equal(checked(statement).error.code, 'calculation_value_mismatch');
  }
  assert.equal(checked('Shoal X elevation was not −17.5 m in 2024.').error.code, 'tool_claim_unsupported');
  const old = normalize({ id: 'kn-aaaa-bbbb', statement: 'The elevation was −175 m.', kind: 'verified',
    sources: [{ origin: 'calculation', label: resultRef, proof }] });
  assert.equal(old.kind, 'inferred');
  assert.equal(old.verificationUnobserved, true);
});

test('offline grading handles positive and rejected names and avoids matching substrings', () => {
  const name = { kind: 'name', accept: ['Ottawa', 'オタワ'] };
  for (const answer of ['The capital is Toronto, not Ottawa.', 'Ottawa is not the capital.', '首都はオタワではなくトロントです。']) {
    assert.equal(gradeAnswer(name, answer).verdict, 'incorrect');
  }
  for (const answer of ['The capital is Ottawa, not Toronto.', 'トロントではなくオタワです。']) {
    assert.equal(gradeAnswer(name, answer).verdict, 'correct');
  }
  assert.equal(gradeAnswer({ kind: 'name', accept: ['York'] }, 'The answer is Yorkshire.').verdict, 'absent');
});

test('lexical discovery reaches input and output tools for new Japanese mapping and travel requests', async () => {
  const registry = boundRegistry(await productModules((path) => import(new URL('../' + path, import.meta.url))));
  const requests = [
    ['高山植生の分布を原図から抽出して', 'web.fetchFile'],
    ['観測した花粉の分布を地図に示して', 'map.drawDataset'],
    ['トリノへ電車で行きたい。', 'routing.route'],
    ['1937年のバルカンの国境を拡大して', 'time.travel'],
    ['1924年の北海沿岸の国境を海岸まで細かく表示して', 'time.travel'],
  ];
  for (const [query, id] of requests) {
    assert.ok(registry.search(query, FIND_OPTS).ranked.slice(0, 3).some((m) => m.id === id), query);
  }
});

// Unseen source terms and periods exercise the product's verifier, independent of the checker model.
test('the checker cannot turn an annual reversal into support', () => {
  const of = finding('gauge', 'In 2018, Silver Beck discharge increased by 6%.');
  of.findings[0].place = 'Silver Beck';
  of.findings[0].date = '2018';
  const text = 'In 2018, Silver Beck discharge decreased by 6%.';
  const by = finding('check', of.findings[0].claim, 'https://example.org/gauge', text);
  Object.assign(by.findings[0], { id: 'gauge#1', verdict: 'supported' });
  const result = verifyOutcome([{ of, by }], { heldText: () => ({ text, sourceVersion: 'edition-2018' }) });
  assert.equal(result.checked[0].verdict, 'contradicted');
  assert.equal(result.checked[0].mismatch, 'direction');
});

test('an opened document must support the specific claim before memory verifies it', async (t) => {
  const { webEvidence } = await import('../js/atlas-web-evidence.js');
  const { default: knowledge } = await import('../js/atlas-cap-knowledge.js');
  const { useKnowledgeStore, setKnowledgeOn } = await import('../js/atlas-knowledge.js');
  const { makeKnowledgeStore } = await import('../js/atlas-knowledge-store.js');
  const cap = (id) => knowledge.find((entry) => entry.row[0] === id);
  const prefs = new Map();
  globalThis.localStorage = { getItem: (key) => prefs.get(key), setItem: (key, value) => prefs.set(key, value), removeItem: (key) => prefs.delete(key) };
  globalThis.window ??= globalThis;
  const K = { R: (ok, html, details) => ({ ok, html, ...details }), esc: String, L: (en) => en, note: String, warn: String, HOST: {} };
  const turn = { turnKey: 'evidence-sounding' };
  const url = 'https://example.org/quartz-sounding';
  const text = '2017年、石英港の水深は23.4メートルでした。';
  const read = await webEvidence.acquire('page', url, async () => ({ ok: true, url, text, value: { r: { page: { textTruncated: false } } } }), { turn: turn.turnKey });
  await cap('knowledge.setting').run({ on: true }, {}, K);
  t.after(async () => { await cap('knowledge.setting').run({ clear: true, on: false }, {}, K); webEvidence.clear(); });
  const statements = [text, '2017年、石英港の水深は234メートルでした。', '2017年、琥珀港の水深は23.4メートルでした。'];
  const result = await cap('knowledge.remember').run({ claims: statements.map((statement) => ({ kind: 'verified', statement, evidence: [{ id: read.entry.id }] })) }, turn, K);
  assert.equal(result.meta.knowledge.kept, 1);
  const recall = await cap('knowledge.recall').run({ kinds: ['verified'] }, turn, K);
  assert.deepEqual(recall.meta.knowledge.claims.map((claim) => claim.statement), [text]);
  const [claim] = recall.meta.knowledge.claims;
  assert.equal(claim.sources[0].proof.support.period, '2017');
  assert.equal(claim.sources[0].proof.support.location.paragraph, 1);
  const nextTurn = { turnKey: 'evidence-sounding-recheck' };
  const replacement = await webEvidence.acquire('page', url, async () => ({
    ok: true, url, text: '2017年、石英港の水深は25.1メートルでした。', value: { r: { page: { textTruncated: false } } },
  }), { turn: nextTurn.turnKey, refresh: true });
  const next = await cap('knowledge.recheck').run({ id: claim.id,
    results: [{ source: url, outcome: 'confirmed', note: 'Still 23.4 m', evidence: { id: replacement.entry.id } }] }, nextTurn, K);
  assert.equal(next.meta.code, 'document_claim_unsupported');
});
