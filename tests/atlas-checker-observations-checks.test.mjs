import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeOf, jobDataVersion } from '../js/atlas-job-core.js';
import { verifyContract, verifyOutcome } from '../js/atlas-orchestrate.js';
import { makeDelegation, makeWorkerExecutor } from '../js/atlas-delegate.js';

const claim = 'The dataset has 42 rows';
const of = { id: 'research', state: 'done', findings: [{ claim }] };
const finding = (fields) => ({ id: 'research#1', claim, verdict: 'supported', ...fields });
const checker = (fields) => ({
  id: 'check', state: 'done', ...shapeOf({ summary: 'Checked the dataset', findings: [finding(fields)] }).out,
});

test('every source spelling requires a held observation and a model cannot supply its own receipt', () => {
  for (const source of ['unknown.dataset', 'National survey', 'https://example.org/survey']) {
    const by = checker({ source, excerpt: '42', observation: { kind: 'capability', capability: source, value: 42 } });
    const verdict = verifyOutcome([{ of, by }]);
    assert.equal(verdict.counts.asserted, 1);
    assert.equal(verdict.checked[0].excerpt, 'not_looked_up');
  }
});

test('complete paragraphs are verified before shortening for display, and the same publication remains one source', () => {
  const para = 'Survey data '.repeat(240).trim() + '. ' + claim + '.';
  const url = 'https://example.org/survey';
  const pairs = [url, url + '?utm_source=summary'].map((source) => ({
    of, by: checker({ source, sourceVersion: 'edition-5', excerpt: para }),
  }));
  const checked = verifyOutcome(pairs, { heldText: (source, version) => version === 'edition-5'
    ? { text: 'Introduction.\n\n' + para, sourceVersion: version, url: source } : null });
  assert.equal(checked.counts.supported, 2);
  assert.equal(checked.distinctCheckedSources.length, 1);
  assert.equal(checked.checked[0].observation.paragraph, 2);
  assert.equal(checked.checked[0].sourceVersion, 'edition-5');
  assert.ok(checked.checked[0].context.length < para.length);
  // This exact excerpt ends before the supporting statement.
  pairs[0].by.findings[0].excerpt = para.slice(0, para.lastIndexOf(claim)).trim();
  assert.equal(verifyOutcome(pairs, { heldText: () => para }).counts.supported, 1);
});

test('a checker verifies a specific cell from its own successful read and returns the actual run, version and value', async () => {
  const data = { query: { table: 'town_counts', columns: [{ id: 'count', label: 'count', unit: 'rows' }],
    rows: [{ id: 'town-1', name: 'Bunting survey', v: { count: 42 } }], spec: { userSupplied: 42 } }, sources: ['https://example.org/survey'] };
  const measured = 'Bunting survey count was 42 rows';
  const fields = { source: 'local.table', claim: measured, excerpt: '42', dataRef: '@1:data.query.rows.0.v.count' };
  for (const [overrides, supported] of [[{}, 1], [{ dataRef: '@1:data.query.rows.3.v.count' }, 0], [{ excerpt: '43' }, 0], [{ dataRef: '@1:data.query.spec.userSupplied' }, 0]]) {
    const replies = [{ calls: [{ capability: 'local.table', args: {} }] },
      { summary: 'Read a specific cell.', findings: [finding({ ...fields, ...overrides })] }];
    const executor = makeWorkerExecutor({ parentTurn: 'review', maxCalls: 3, ask: async () => ({ data: replies.shift() }),
      capability: { classify: () => 'read', run: async () => ({ ok: true, meta: data }) } });
    const task = { ...verifyContract(of.id, { tools: ['local.table'] }), inputs: [] };
    const [by] = await makeDelegation({ executor }).run([task]);
    const result = verifyOutcome([{ of: { ...of, findings: [{ claim: measured }] }, by }]);
    assert.equal(result.counts.supported, supported);
    if (supported) {
      const receipt = result.checked[0].observation;
      assert.ok(receipt.runId);
      assert.deepEqual(receipt.path, ['query', 'rows', '0', 'v', 'count']);
      assert.equal(receipt.version, jobDataVersion([data.query.columns, data.query.rows]));
      assert.equal(receipt.row, 'town-1');
      assert.equal(receipt.dataset, 'town_counts');
      assert.equal(receipt.value, 42);
      assert.equal(result.distinctCheckedSources.length, 1);
    }
  }
});

test('the parent checks the version and address read by the verifier', async () => {
  globalThis.window ??= globalThis;
  const { webEvidence } = await import('../js/atlas-web-evidence.js');
  const caps = (await import('../js/atlas-cap-research.js')).default;
  const delegate = caps.find((c) => c.row[0] === 'research.delegate');
  const source = 'https://source.example/registry', other = 'https://source.example/related';
  const excerpt = claim + '.';
  const originalTurn = 'held-version-turn';
  const page = await webEvidence.acquire('page', source, async () => ({
    ok: true, url: source, text: excerpt, sources: [{ url: other }], value: { r: { page: { textTruncated: false } } },
  }), { turn: originalTurn });
  for (const [turn, cited, version, verifierRead, count] of [
    [originalTurn, source, page.entry.id, false, 0],
    [originalTurn, source, page.entry.id, true, 1],
    [originalTurn, other, undefined, true, 0],
    ['unused-version-turn', source, page.entry.id, false, 0],
  ]) {
    const fields = { source: cited, sourceVersion: version, excerpt };
    const response = await delegate.run({ fresh: true, tasks: [{ id: 'research', goal: 'Read the registry.', verify: true }] }, {}, {
      _curTurnKey: turn, R: (ok, html, meta) => ({ ok, html, ...meta }), L: en => en, esc: String, warn: String,
      askAIJSONEnvelope: async (prompt, _system, _images, options) => {
        const checking = /Independently check/.test(prompt);
        if (checking && verifierRead) webEvidence.read(page.entry.id, 500, { turn, reader: options.turnId, worker: true });
        return { data: { summary: 'Read', findings: [checking ? finding(fields) : { claim, source }] } };
      },
    });
    const check = response.meta.integrated.verification;
    assert.equal(check.counts.supported, count);
    if (count) assert.equal(check.checked[0].sourceRelation, 'shared_source');
  }
});

test('only recorded compute output bindings may attest a calculation; a checker inherits only the granted tools', async () => {
  assert.deepEqual(verifyContract('calculate', { tools: ['compute.python'] }).tools, ['compute.python']);
  assert.equal(verifyContract('calculate').tools, undefined);
  const compute = { ok: true, observed: true, values: { result: { value: {
    value: 6, unit: 'm', concept: 'elevation', geography: 'Cedar Hill', seriesId: 'surface:elevation',
  } } }, elapsedMs: 6, codeSha256: 'code-version' };
  const statement = 'Cedar Hill elevation was 6 m';
  for (const [dataRef, count] of [['@1:data.compute.values.result.value.value', 1], ['@1:data.compute.elapsedMs', 0]]) {
    const replies = [{ calls: [{ capability: 'compute.python', args: {} }] },
      { summary: 'Calculated.', findings: [finding({ source: 'compute.python', claim: statement, excerpt: '6', dataRef })] }];
    const executor = makeWorkerExecutor({ parentTurn: 'run', maxCalls: 3, ask: async () => ({ data: replies.shift() }),
      capability: { classify: () => 'read', run: async () => ({ ok: true, meta: { compute } }) } });
    const [by] = await makeDelegation({ executor }).run([{ id: 'verify', goal: 'Check the product', tools: ['compute.python'] }]);
    const computed = { ...of, findings: [{ claim: statement }] };
    const check = verifyOutcome([{ of: computed, by }]);
    assert.equal(check.counts.supported, count);
    if (count) assert.equal(check.checked[0].observation.codeSha256, compute.codeSha256);
  }
});
