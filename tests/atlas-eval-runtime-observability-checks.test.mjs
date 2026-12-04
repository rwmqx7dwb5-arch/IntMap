import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gradeAnswer, rubricRequest } from '../scripts/atlas-eval/grade.mjs';
import { artifactWithBytes } from '../scripts/atlas-eval/artifact-content.mjs';
import { askable, compareEffortReports, evaluationTurn, loadAnswerKey } from '../scripts/atlas-eval.mjs';
import { edgeLocalDependencies } from '../scripts/lib/edge-local-dependencies.mjs';
import { repositorySource } from '../scripts/lib/edge-source-body.mjs';
import { functionRosterFromConfig, planDeploy } from '../scripts/supabase-deploy.mjs';
import { evaluateCassettes, loadCassettes, loadSets } from '../scripts/atlas-eval/lab.mjs';
import { productModules } from '../scripts/atlas-eval/replay.mjs';

const expectedAnswer = id => loadAnswerKey().questions.find(row => row.id === id).answer;

test('a name only counts as an assertion of what was asked', () => {
  const grade = text => gradeAnswer(expectedAnswer('canada-capital-name'), text).verdict;
  assert.equal(grade('Ottawa is a city in Ontario. The capital of Canada is Toronto.'), 'incorrect');
  assert.equal(grade('Ottawa is in Ontario. Vancouver is in British Columbia.'), 'absent');
  assert.equal(grade('Canada’s capital city is Toronto. The capital city of Canada is Ottawa.'), 'incorrect');
  assert.equal(grade('Ottawa, Ontario, is the capital city of Canada.'), 'correct');
  assert.equal(grade('The capital of Canada is not Toronto but Ottawa.'), 'correct');
  assert.equal(grade('カナダの首都はオタワです。'), 'correct');
  assert.equal(grade('オタワはオンタリオ州の都市です。カナダの首都はトロントです。'), 'incorrect');
});

test('a date is attached to the event, with calendar precision and negative alternatives', () => {
  const grade = text => gradeAnswer(expectedAnswer('tokaido-shinkansen-opening-date'), text).verdict;
  assert.equal(grade('The report was published on 1 October 1964. The Tokaido Shinkansen opened on 2 October 1964.'), 'incorrect');
  assert.equal(grade('The Tokaido Shinkansen opened on 2 October 1964. The Sanyo Shinkansen opened on 1 October 1964.'), 'incorrect');
  assert.equal(grade('The Tokaido Shinkansen opened on October 1, 1964.'), 'correct');
  assert.equal(grade('東海道新幹線は1964年10月1日に開業しました。'), 'correct');
  assert.equal(grade('東海道新幹線は、1964年10月1日に開業しました。'), 'correct');
  assert.equal(grade('1964年10月1日'), 'correct');
  assert.equal(grade('東海道新幹線は1964年10月に開業しました。'), 'incorrect');
});

test('independent grade gets the ending of an inline or multipart reply', () => {
  const question = { text: 'What was observed?', answer: { kind: 'count', value: 4 } };
  const conclusion = 'The final observed count was 19.';
  const short = 'Supporting material\n'.repeat(400) + conclusion;
  assert.ok(rubricRequest(question, short).prompt.endsWith(conclusion));
  const long = '資料😀\n'.repeat(30_000) + conclusion;
  const parts = rubricRequest(question, long).files;
  assert.ok(parts.length > 1);
  assert.equal(parts.map(p => p.text).join(''), long);
  assert.ok(parts.every(p => p.text.length === p.window.total));
});

test('asserted relation, subject, polarity and calendar precision survive changes in wording', () => {
  const key = { kind: 'name', accept: ['Ardell', 'アーデル'], claim: {
    subject: [['Liria'], ['Lirian'], ['リリア']], metric: ['administrative seat', '行政中心地'],
  } };
  for (const reply of ["Liria has Ardell as its administrative seat.", "Ardell serves as the administrative seat of Liria.",
    "Liria's administrative seat is certainly Ardell.", "リリアでは、アーデルが行政中心地に当たります。",
    "Ardell is the Lirian administrative seat.", "Although Onny is larger, Liria's administrative seat is Ardell.",
    "The administrative seat is Ardell.", "Liria’s administrative seat, Ardell, is located in the East District.",
    "Ardell, the administrative seat of Liria, is inland."]) {
    assert.equal(gradeAnswer(key, reply).verdict, 'correct', reply);
  }
  for (const reply of ["If Liria's administrative seat is Ardell, that explains the document.", "Otherland has Ardell as its administrative seat."]) {
    assert.equal(gradeAnswer(key, reply).verdict, 'absent', reply);
  }
  assert.equal(gradeAnswer(key, "Liria has Onny as its administrative seat.").verdict, 'incorrect');
  assert.equal(gradeAnswer(key, "The administrative seat of Liria is disputed in the sources.").verdict, 'unresolved');
  assert.equal(gradeAnswer(key, 'A brochure claims "Ardell is the administrative seat of Liria".').verdict, 'unresolved');
  const date = { kind: 'date', value: '1980-05-18', claim: { subject: [['Mount St. Redal']], metric: ['opened', 'began service'] } };
  assert.equal(gradeAnswer(date, 'Mount St. Redal commenced operations on May 18, 1980.').verdict, 'correct');
  assert.equal(gradeAnswer(date, 'Mount St. Redal was inaugurated on May 18, 1980.').verdict, 'unresolved');
});

test('a clearly stated adjacent period binds a quantity with its own subject and metric', () => {
  const key = { kind: 'number', value: 123000, unit: 'people', claim: {
    subject: [['Liria']], metric: ['population', 'census'], period: '2021',
  } };
  assert.equal(gradeAnswer(key, 'The census was held in 2021. The population of Liria was 123,000 people.').verdict, 'correct');
  assert.equal(gradeAnswer(key, 'The census was held in 2011. The population of Liria was 123,000 people.').verdict, 'incorrect');
  assert.equal(gradeAnswer(key, 'The source was published in 2021. The population of Elsewhere was 123,000 people.').verdict, 'incorrect');
});

test('the CLI publishes an unmeasured receipt with no loaded dependencies', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-offline-test-'));
  const loader = 'data:text/javascript,' + encodeURIComponent([
    'import { registerHooks } from "node:module";',
    'registerHooks({ resolve(name, ctx, next) {',
    ' if (name === "@turf/turf") throw Object.assign(Error("test dependency missing"), { code: "ERR_MODULE_NOT_FOUND" });',
    ' return next(name, ctx); } });',
  ].join('\n'));
  try {
    for (const [phase, args, reason] of [
      ['install_dependencies', ['--offline-unavailable', 'install_dependencies'], 'runner_setup_failed'],
      ['load_evaluation', [], 'missing_dependency'],
    ]) {
      const r = spawnSync(process.execPath, ['--import', loader, 'scripts/atlas-eval.mjs', '--offline', '--out', dir, ...args],
        { encoding: 'utf8', timeout: 30_000, env: { ...process.env, GITHUB_SHA: '0123456789abcdef' } });
      assert.equal(r.status, 2, r.stderr);
      const report = JSON.parse(readFileSync(join(dir, 'atlas-eval-offline.json')));
      assert.equal(report.state, 'unmeasured');
      assert.equal(report.requestedCommit, '0123456789abcdef');
      assert.deepEqual(report.unavailable, [{ phase, reason }]);
      assert.equal(report.replay, null);
      assert.equal(report.reach, null);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('private cases carry file targets through the normal manual evaluation entry point', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-private-cases-'));
  try {
    const cases = join(dir, 'cases.json');
    writeFileSync(cases, JSON.stringify({ questions: [{
      id: 'test-export', lang: 'en', text: 'Export the features.', deliverables: [{ kind: 'file', extension: 'geojson' }],
    }] }));
    const [q] = askable('user', cases);
    const observation = { measured: true, reply: 'Done', completion: 'complete' };
    const rules = { cutStops: {}, callKey: () => '' };
    const feature = { type: 'Feature', properties: { unit: 'm', value: 10, on: '2026-12-03' },
      geometry: { type: 'Point', coordinates: [135, 35] } };
    const target = q.deliverables[0];
    target.content = { bbox: [130, 30, 140, 40], each: [
      { path: 'properties.unit', equals: 'm' }, { path: 'properties.value', min: 8, max: 12 },
      { path: 'properties.on', from: '2026-12-03', through: '2026-12-04' },
    ] };
    const bytes = value => Buffer.from(JSON.stringify(value));
    const artifact = data => artifactWithBytes({ name: 'features.geojson', bytes: data.length,
      sha256: createHash('sha256').update(data).digest('hex') }, data);
    const inspect = (exports, artifactLinks = ['features.geojson']) =>
      evaluationTurn(q, observation, rules, { before: { exports, artifactLinks } }).deliverables.finished;
    assert.equal(inspect([artifact(bytes(feature))]), true);
    assert.equal(inspect([artifact(Buffer.from('not JSON'))]), false);
    assert.equal(inspect([artifact(bytes({ type: 'FeatureCollection', features: [] }))]), false);
    assert.equal(inspect([artifact(bytes({ ...feature, geometry: { type: 'Point', coordinates: [-120, 35] } }))]), false);
    assert.equal(inspect([artifact(bytes({ ...feature, properties: { ...feature.properties, unit: 'km' } }))]), false);
    assert.equal(inspect([artifact(bytes({ ...feature, properties: { ...feature.properties, on: '2026-11-03' } }))]), false);
    assert.equal(inspect([{ name: 'features.geojson', bytes: 100, sha256: 'a'.repeat(64) }]), null);
    assert.equal(inspect([]), null);
    assert.equal(inspect([], []), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('bundled delivery cases distinguish a valid CSV from the same totals assigned to the wrong rows', () => {
  const cases = askable('delivery');
  const q = cases.find(entry => entry.id === 'station-summary-csv');
  assert.equal(q.set, 'delivery');
  assert.ok(askable('all').some(entry => entry.id === q.id));
  const judge = text => {
    const bytes = Buffer.from(text);
    const artifact = artifactWithBytes({ name: 'summary.csv', bytes: bytes.length }, bytes);
    return evaluationTurn(q, { measured: true, reply: 'Done', completion: 'complete' },
      { cutStops: {}, callKey: () => '' }, { before: { exports: [artifact], artifactLinks: ['summary.csv'] } })
      .deliverables.finished;
  };
  assert.equal(judge('station,count,total\nB,1,9\nA,2,11\n'), true);
  assert.equal(judge('station,count,total\nB,2,11\nA,1,9\n'), false);
});

test('a private-case receipt replays and identifies a changed download', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-private-replay-'));
  const cases = join(dir, 'cases.json');
  const fixture = JSON.parse(readFileSync('scripts/atlas-eval/cassettes/direct-census-total-no-delegation.json'));
  const content = '{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[135,35]}}';
  try {
    writeFileSync(cases, JSON.stringify({ questions: [{ id: 'private-example', text: fixture.text, lang: fixture.lang,
      deliverables: [{ kind: 'file', extension: 'geojson' }],
    }] }));
    const cassette = { ...fixture, question: { set: 'user', id: 'private-example' },
      origin: { kind: 'recorded', from: 'synthetic archive verification' }, expect: { verdict: 'pass' },
      artifacts: [{ name: 'sample.geojson', file: 'sample.geojson', bytes: Buffer.byteLength(content),
        sha256: createHash('sha256').update(content).digest('hex') }],
    };
    const records = mkdtempSync(join(dir, 'records-'));
    writeFileSync(join(records, 'record.json'), JSON.stringify(cassette));
    writeFileSync(join(records, 'sample.geojson'), content);
    const root = process.cwd();
    const P = await productModules(path => import(pathToFileURL(join(root, path)).href));
    const replay = () => evaluateCassettes(loadCassettes(root, records), { P, sets: loadSets(root, cases), root });
    const [original] = await replay();
    assert.deepEqual(original.problems, []);
    assert.equal(original.delivery.rows[0].verdict, 'present');
    writeFileSync(join(records, 'sample.geojson'), content + '\n');
    const [modified] = await replay();
    assert.equal(modified.delivery.rows[0].verdict, 'unobserved');
    assert.match(modified.problems[0], /digest has changed/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Edge source comparison retains repository imports beside supabase/ without creating archive paths', () => {
  const entry = 'source/supabase/functions/example/index.ts';
  const body = '\r\n--boundary\r\nnear-boundary';
  const multipart = entries => Buffer.from(entries.map(([name, text]) =>
    '--atlas-source\r\nContent-Disposition: form-data; name="bundle"\r\nSupabase-Path: ' + name + '\r\n\r\n' + text + '\r\n',
  ).join('') + '--atlas-source--\r\n');
  const parse = entries => repositorySource('multipart/form-data; boundary=atlas-source', multipart(entries), 'example');
  const files = parse([[entry, 'export {};'], ['source/js/shared.js', body]]);
  assert.equal(files.get('js/shared.js').toString(), body);
  assert.throws(() => parse([[entry, ''], ['source/../elsewhere.js', '']]), /invalid_source_path/);
  assert.throws(() => parse([[entry, ''], ['other/js/shared.js', '']]), /outside_bundle_root/);
});

test('a browser-side module bundled by Edge triggers the owning deployments only', () => {
  const roster = functionRosterFromConfig(readFileSync('supabase/config.toml', 'utf8'));
  const graph = edgeLocalDependencies(process.cwd(), roster);
  const file = 'js/gis-core.js';
  assert.ok(graph.get(file)?.has('atlas-jobs'));
  assert.ok(graph.get(file)?.has('mcp-server'));
  const changed = planDeploy([{ status: 'M', file }], roster, graph);
  assert.deepEqual(changed.functions, roster.filter(slug => graph.get(file).has(slug)));
  assert.ok(changed.functions.length < roster.length);
  const sibling = planDeploy([{ status: 'M', file: 'supabase/functions/ai-proxy/config.ts' }], roster, graph);
  assert.ok(sibling.functions.includes('ai-proxy'));
  assert.ok(sibling.functions.includes('atlas-jobs'));
});

test('the model comparison holds policies fixed and requires distinct observed served models for deltas', () => {
  const report = (model, firstUsefulMs, policy = 'auto') => ({
    build: 'one-build', url: 'one-site', effortComparison: { policy, conditions: 'same-cases' },
    turns: [{ id: 'one-case', lang: 'en', text: 'Draw the map.', firstUsefulMs,
      effort: { stages: model ? [{ model }] : [] } }],
  });
  const options = { axis: 'model' };
  const first = report('model-a', 20);
  const pair = compareEffortReports(first, report('model-b', 12), options).pairs[0];
  assert.equal(pair.servedModels, 'different');
  assert.equal(pair.delta.firstUsefulMs, 8);
  assert.equal(compareEffortReports(first, report('model-a', 12), options).pairs[0].delta.firstUsefulMs, null);
  assert.equal(compareEffortReports(first, report(null, 12), options).pairs[0].servedModels, 'unobserved');
  assert.throws(() => compareEffortReports(first, report('model-b', 12, 'high-fixed'), options), /same effort/);
});
