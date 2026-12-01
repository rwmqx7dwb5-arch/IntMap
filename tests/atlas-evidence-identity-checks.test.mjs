import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareDocumentClaim } from '../js/atlas-claim-evidence.js';
import { makeDelegation, makeWorkerExecutor } from '../js/atlas-delegate.js';
import { integrate, verifyOutcome } from '../js/atlas-orchestrate.js';
import { claimFromInput, makeKnowledgeStore, memoryBackend, recall } from '../js/atlas-knowledge-store.js';
import { makeKnowledgeSync } from '../js/atlas-knowledge-sync.js';
import { makeWebEvidence } from '../js/atlas-web-evidence.js';
import { gradeAnswer } from '../scripts/atlas-eval/grade.mjs';
import { parseHtml, snapshotOf } from '../supabase/functions/_shared/web-browse.js';

const url = 'https://example.org/stone-survey';
const claim = 'Kestrel Ridge mean discharge was 18 L/s in 2016.';

test('the worker, review, integration and adoption keep the same query observation and its meaning', async () => {
  const query = { table: 'survey', version: 'field-7', columns: [
    { id: 'flow', label: 'discharge', definition: 'mean', unit: 'L/s' },
    { id: 'state', label: 'operating status' },
  ], rows: [{ id: 'ridge-one', name: 'Kestrel Ridge', year: 2016, v: { flow: 18, state: 'closed' } }] };
  const subjects = [claim, claim.replace('Kestrel', 'Tern'), claim.replace('discharge', 'velocity'), claim.replace('2016', '2017'),
    claim.replace('mean', 'peak'), claim.replace('18', '81'), 'Kestrel Ridge operating status was open in 2016.',
    'Kestrel Ridge operating status was closed in 2016.', claim.replace('was 18', 'was not 18')];
  const findings = subjects.map((statement, index) => {
    const status = index === 6 || index === 7;
    return { id: 'claim-' + index, claim: statement, verdict: 'supported', source: 'data.query',
      excerpt: status ? 'closed' : '18', dataRef: '@1:data.query.rows.0.v.' + (status ? 'state' : 'flow') };
  });
  const replies = [{ calls: [{ capability: 'data.query', args: {} }] }, { summary: 'Survey readings', findings }];
  const executor = makeWorkerExecutor({ parentTurn: 'source-test', ask: async () => ({ data: replies.shift() }),
    capability: { classify: () => 'read', run: async () => ({ ok: true, meta: { query } }) } });
  const [review] = await makeDelegation({ executor }).run([{ id: 'review', goal: 'Check survey readings', tools: ['data.query'] }]);
  const want = ['supported', 'insufficient', 'insufficient', 'insufficient', 'insufficient', 'contradicted', 'contradicted', 'supported', 'insufficient'];
  assert.deepEqual(review.findings.map((f) => f.support.status), want);
  assert.equal(review.adoption.observedFindings, 2);
  assert.equal(review.adoption.complete, false);
  const [matched] = integrate([review]).findings;
  assert.deepEqual(matched.observation.path, ['query', 'rows', '0', 'v', 'flow']);
  assert.deepEqual([matched.observation.row, matched.observation.version, matched.observation.period, matched.observation.definition],
    ['ridge-one', 'field-7', '2016', 'mean']);
  assert.ok(matched.observation.runId);
  const det = { claims: findings.map(({ id, claim: statement }) => ({ id, claim: statement, finding: {} })), byClaim: {}, resultDefects: [] };
  const { checked } = verifyOutcome([{ of: { id: 'subject' }, by: review, det }]);
  assert.deepEqual(checked.map((row) => row.verdict), want.map((s) => s === 'insufficient' ? 'asserted' : s));
});

test('a table receipt carries its title and notes, and a later observed section stands on its own', () => {
  const cells = '<table><caption>Reserve estimates</caption><tr><th>Station</th><th>Year</th><th>Mean discharge (L/s)</th></tr>'
    + '<tr><td>Kestrel Ridge</td><td>2016</td><td>18</td></tr><tfoot><tr><td>These are simulated measurements only.</td></tr></tfoot></table>';
  const html = '<h2>Contingency figures</h2>' + cells + '<h2>Survey results</h2><p>' + claim + '</p>'
    + '<blockquote><p>Quarry Hill discharge was 2 L/s in 2016.</p></blockquote>';
  const page = snapshotOf(parseHtml(html, url));
  const held = { ...page, url, sourceVersion: 'edition-one' };
  const simulated = compareDocumentClaim(claim, held, { excerpt: 'Kestrel Ridge | 2016 | 18 |' });
  assert.equal(simulated.status, 'insufficient');
  assert.equal(simulated.qualification, 'hypothetical');
  assert.ok(simulated.context.some((c) => c.kind === 'caption'));
  assert.ok(simulated.context.some((c) => c.kind === 'note'));
  assert.equal(compareDocumentClaim(claim, held, { excerpt: claim }).status, 'supported');
  const quote = 'Quarry Hill discharge was 2 L/s in 2016.';
  assert.equal(compareDocumentClaim(quote, held, { excerpt: quote }).qualification, 'attributed-or-unconfirmed');
});

test('verified recall uses the observed dates and an observed object, rather than search annotations', async () => {
  const makeClaim = (extra) => claimFromInput({ kind: 'verified', statement: claim, evidence: [{ excerpt: claim }], ...extra }, 99, null, {
    observeEvidence: () => ({ id: 'version-a', url, proof: { fetchedAt: 42, version: 'version-a' },
      heldDocument: { text: claim, url, sourceVersion: 'version-a' } }),
    refObjects: {
      'facility:correct': { ref: 'facility:correct', name: 'Kestrel Ridge', lng: 1, lat: 2 },
      'facility:wrong': { ref: 'facility:wrong', name: 'Gannet Point', lng: 16, lat: 18 },
    },
  });
  assert.equal(makeClaim({ place: { name: 'Gannet Point' } }).error.code, 'document_claim_unsupported');
  assert.equal(makeClaim({ validFrom: '2018', validTo: '2018' }).error.code, 'observation_scope_mismatch');
  const { claim: record } = makeClaim({ topic: 'Gannet Point', refs: ['facility:correct', 'facility:wrong'],
    place: { name: 'Kestrel Ridge', lng: 16, lat: 18 }, recheckAfterDays: 3 });
  const S = makeKnowledgeStore();
  await S.remember(record, 99);
  const rows = await S.list();
  const query = (params) => recall(rows, { kinds: ['verified'], ...params }, 100).claims;
  assert.equal(query({ at: '2016-10-01', refs: ['facility:correct'] })[0].observationPeriod, '2016');
  assert.equal(query({ at: '2018-10-01' }).length, 0);
  assert.equal(query({ refs: ['facility:wrong'] }).length, 0);
  assert.equal(query({ query: 'Gannet' }).length, 0);
  assert.equal(query({ near: { lng: 16, lat: 18, km: 5 } }).length, 0);
  assert.equal(query({ near: { lng: 1, lat: 2, km: 5 } }).length, 1);
});

test('rejected replacement preserves disk, cache and notification; a retry commits both rows', async () => {
  const backend = memoryBackend();
  const store = makeKnowledgeStore(backend);
  let events = 0;
  store.on(() => events++);
  const prepare = (statement, supersedes) => claimFromInput({ statement, supersedes, basis: 'survey archive' }, 1).claim;
  const old = (await store.remember(prepare('Earlier observation'), 1)).claim;
  const next = prepare('Later observation', [old.id]);
  await assert.rejects(store.remember({ ...next, unclonable: () => null }, 2), { name: 'DataCloneError' });
  assert.deepEqual((await backend.all()).map(({ id, kind }) => [id, kind]), [[old.id, 'inferred']]);
  assert.equal((await store.get(old.id)).supersededBy, undefined);
  assert.equal(events, 1);
  const result = await store.remember(next, 3);
  assert.equal(events, 2);
  assert.equal((await store.get(old.id)).supersededBy, result.claim.id);
});

test('the account sync keeps a replacement together even when it crosses the normal batch size', async () => {
  const store = makeKnowledgeStore();
  const prepare = (statement, supersedes) => claimFromInput({ statement, supersedes, basis: 'archive' }, 1).claim;
  const old = (await store.remember(prepare('Initial claim'), 1)).claim;
  const next = (await store.remember(prepare('Replacement claim', [old.id]), 50)).claim;
  for (let time = 51; time < 100; time++) await store.remember(prepare('Independent reading ' + time), time);
  const batches = [];
  const table = {
    select: () => ({ eq: () => ({ order: () => ({ range: async () => ({ data: [] }) }) }) }),
    upsert: async (batch) => {
      const ids = batch.map((row) => row.id);
      batches.push(ids);
      return ids.includes(next.id) ? { error: { message: 'injected refusal' } } : {};
    },
  };
  const sync = makeKnowledgeSync({ store, account: () => ({ user: { id: 'simulated' }, db: { from: () => table } }) });
  assert.equal((await sync.syncNow(100)).reason, 'write-failed');
  assert.deepEqual(batches.map((batch) => batch.length), [49, 2]);
  assert.deepEqual(new Set(batches[1]), new Set([old.id, next.id]));
  assert.equal((await store.get(old.id)).syncedAt, undefined);
});

test('historic short citations are scoped to the restored turn and new editions keep each reader window', async () => {
  const first = makeWebEvidence(), reopened = makeWebEvidence();
  const acquire = (store, location, text, turn) => store.acquire('page', location, async () => ({ ok: true, url: location, text }), { turn });
  const original = await acquire(first, url, claim + '\n' + 'Details. '.repeat(80), 'old');
  const recent = await acquire(reopened, 'https://example.org/different', 'A different source.', 'new');
  assert.notEqual(original.entry.id, recent.entry.id);
  first.read(original.entry.id, 240, { turn: 'old', reader: 'old~review', worker: true });
  reopened.restore(first.checkpoint('old'), 'continued');
  assert.equal(reopened.documentForReader(original.entry.id, { turn: 'continued', reader: 'continued~review' }).range.received.end, 240);
  assert.equal(reopened.documentForReader(original.entry.id, { turn: 'new' }), null);
  const oldRow = { ...first.checkpoint('old')[0], id: 'ev1', shortId: undefined, checkpointWindows: undefined };
  const newRow = { ...reopened.checkpoint('new')[0], id: 'ev1', shortId: undefined, checkpointWindows: undefined };
  reopened.restore([oldRow], 'archived-a');
  reopened.restore([newRow], 'archived-b');
  assert.equal(reopened.documentForReader('ev1', { turn: 'archived-a' }), null);
  assert.match(reopened.read('ev1', 220, { turn: 'archived-a' }).text, /Kestrel Ridge/);
  assert.equal(reopened.read('ev1', 220, { turn: 'archived-b' }).text, 'A different source.');
  assert.equal(reopened.lookup('ev1', { turn: 'new' }), null);
});

test('deterministic grading binds the value to the named route, dated claim or definition', () => {
  const { questions } = JSON.parse(readFileSync(new URL('../scripts/atlas-eval/answer-key.json', import.meta.url), 'utf8'));
  const tokaido = questions.find(({ id }) => id === 'tokaido-shinkansen-tokyo-shinosaka-length').answer;
  const date = questions.find(({ id }) => id === 'canada-population-2021-census').answer;
  const tunnel = questions.find(({ id }) => id === 'channel-tunnel-length').answer;
  for (const [key, good, ...bad] of [
    [tokaido, 'Track length: 515.4 km. Fare distance: 552.6 km.', 'Track length: 552.6 km. Fare distance: 515.4 km.',
      'Tokaido Shinkansen track length is 900 km. Another line has a track length of 515.4 km.',
      'Another line has a track length of 515.4 km.'],
    [date, 'Canada’s 2021 census recorded a population of 36,991,981 people.',
      'Canada’s 2022 census recorded a population of 36,991,981 people.',
      'In 2021 the United Kingdom recorded a population of 36,991,981 people.'],
    [tunnel, 'Operator distance is 49.6 km and portal-to-portal distance is 50.45 km.',
      'Operator distance is 50.45 km and portal-to-portal distance is 49.6 km.'],
  ]) {
    assert.equal(gradeAnswer(key, good).verdict, 'correct', good);
    for (const reply of bad) assert.equal(gradeAnswer(key, reply).verdict, 'incorrect', reply);
  }
});
