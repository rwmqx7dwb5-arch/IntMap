/* (atlas-knowledge) the rules of the knowledge layer — js/atlas-knowledge-store.js: a past answer is not a fact. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimFromInput, makeKnowledgeStore, recall, withinBudget, expired } from '../js/atlas-knowledge-store.js';

const NOW = Date.UTC(2026, 10, 20);
const src = { id: 'ev3', url: 'https://www.example.org/report?utm_source=x', title: 'Report', publisher: 'Example' };
const reports = [
  [src, ['Terminal X has 5 Mtpa capacity', 'Terminal X operated by Y from 2018 to 2020', 'Operator is Alpha', 'Operator is Beta',
    'Terminal X capacity is 5 Mtpa from 2019 to 2020', 'Terminal Q capacity is 1', 'The observatory is operating.']],
  [{ id: 'ev8', url: 'https://other.example.net/p', title: 'P' }, ['Operator is Alpha', 'Terminal Q capacity is 2', 'The observatory is operating.']],
];
const observed = new Map(reports.map(([s, statements]) => [s.id, { ...s, proof: { fetchedAt: NOW, version: s.id },
  heldDocument: { url: s.url, sourceVersion: s.id, text: statements.join('\n') } }]));
const ok = (a, context) => {
  const r = claimFromInput(a, NOW, undefined, { observeEvidence: (e) => observed.get(e.id), ...context });
  assert.ok(r.claim, JSON.stringify(r.error));
  return r.claim;
};

test('verification needs an observation receipt from the reader; addresses and labels by themselves are leads', () => {
  assert.equal(claimFromInput({ statement: 'Terminal X has 5 Mtpa capacity', kind: 'verified' }, NOW).error.code, 'verified_needs_source');
  assert.equal(claimFromInput({ statement: 'Terminal X has 5 Mtpa capacity', kind: 'verified', evidence: [{ id: 'e3' }] }, NOW).error.code, 'verified_needs_source');
  assert.equal(claimFromInput({ statement: 'Terminal X has 5 Mtpa capacity', kind: 'verified', evidence: [{ url: 'http://localhost/x' }] }, NOW).error.code, 'verified_needs_source');
  for (const evidence of [
    { url: 'https://public.example.org/report' },
    { origin: 'app_data', dataset: 'Unregistered coastal inventory', proof: { version: '1', resultRef: 't2.c0' } },
    { origin: 'calculation', dataset: 'Travel time', proof: { resultRef: 't2.c0', path: 'value', value: 55 } },
  ]) {
    assert.equal(claimFromInput({ statement: 'Terminal X has 5 Mtpa capacity', kind: 'verified', evidence: [evidence] }, NOW).error.code, 'verified_needs_source');
  }
  const c = ok({ statement: 'Terminal X has 5 Mtpa capacity', kind: 'verified', evidence: [src] });
  assert.equal(c.sources[0].evidenceId, 'ev3'); assert.ok(!/utm_source/.test(c.sources[0].canonicalUrl));
  assert.equal(c.sources[0].proof.fetchedAt, NOW);
  assert.equal(c.sources[0].proof.support.location.paragraph, 1);
});
test('inferred needs its basis; stale and contested cannot be written directly', () => {
  assert.equal(claimFromInput({ statement: 'X will expand', kind: 'inferred' }, NOW).error.code, 'inferred_needs_basis');
  assert.equal(ok({ statement: 'X will expand', basis: 'announced tender' }).kind, 'inferred');
  assert.equal(claimFromInput({ statement: 'old thing', kind: 'stale' }, NOW).error.code, 'kind_not_writable');
  assert.equal(claimFromInput({ statement: 'ab', basis: 'x' }, NOW).error.code, 'needs_statement');
});
test('place, period and world refs are validated, not guessed', () => {
  const c = ok({ statement: 'Terminal X operated by Y from 2018 to 2020', kind: 'verified', evidence: [src], validFrom: '2018', validTo: '2020', refs: ['facility:wd-Q1', 'not a ref'], place: { name: 'Terminal X', lng: 1, lat: 2 } });
  assert.deepEqual(c.refs, ['facility:wd-Q1']); assert.equal(c.validToMs, Date.UTC(2021, 0, 1) - 1);
  assert.equal(claimFromInput({ statement: 'abc', basis: 'b', validFrom: '2020', validTo: '2019' }, NOW).error.code, 'period_reversed');
  assert.equal(claimFromInput({ statement: 'abc', basis: 'b', validFrom: '2023-02-29' }, NOW).error.code, 'period_invalid');
  const early = ok({ statement: 'Settlement was recorded', basis: 'Inscription', validFrom: '0050', validTo: '0050', place: { name: 'Unplaced', lng: null, lat: null } });
  assert.equal(new Date(early.validFromMs).toISOString(), '0050-01-01T00:00:00.000Z');
  assert.equal(new Date(early.validToMs).toISOString(), '0050-12-31T23:59:59.999Z');
  assert.equal(early.place.lat, undefined, 'missing coordinates do not make an observation at the origin');
  assert.equal(claimFromInput({ statement: 'abc', basis: 'b', supersedes: ['kn-aaaa-bbbb'] }, NOW, new Map()).error.code, 'unknown_claim');
});
test('supersedes makes stale; contradicts marks both; nothing is deleted; identical claims merge', async () => {
  const S = makeKnowledgeStore();
  const a = (await S.remember(ok({ statement: 'Operator is Alpha', kind: 'verified', evidence: [src] }), NOW)).claim;
  const dup = await S.remember(ok({ statement: 'operator is alpha.', kind: 'verified', evidence: [{ id: 'ev8' }] }), NOW);
  assert.equal(dup.merged, true); assert.equal(dup.claim.id, a.id); assert.equal(dup.claim.sources.length, 2);
  const b = (await S.remember(ok({ statement: 'Operator is Beta', kind: 'verified', evidence: [src], supersedes: [a.id] }), NOW + 1)).claim;
  assert.equal((await S.get(a.id)).kind, 'stale'); assert.equal((await S.get(a.id)).wasKind, 'verified'); assert.equal((await S.get(a.id)).supersededBy, b.id);
  const c = (await S.remember(ok({ statement: 'Operator is Gamma', basis: 'press hint', contradicts: [b.id] }), NOW + 2)).claim;
  assert.equal(c.kind, 'contested'); assert.equal((await S.get(b.id)).kind, 'contested'); assert.equal(await S.count(), 3);
});
test('recall filters by words, place, ref and date; stale is left out and counted; budget loads only what fits', async () => {
  const S = makeKnowledgeStore();
  const ref = 'facility:wd-Q1';
  await S.remember(ok({ statement: 'Terminal X capacity is 5 Mtpa from 2019 to 2020', kind: 'verified', evidence: [src], refs: [ref], place: { name: 'Terminal X', lng: 10, lat: 10 }, validFrom: '2019', validTo: '2020' },
    { refObjects: { [ref]: { ref, name: 'Terminal X', lng: 10, lat: 10 } } }), NOW);
  await S.remember(ok({ statement: 'Terminal Z capacity may double', basis: 'tender', place: { name: 'Far', lng: 100, lat: -40 } }), NOW + 1);
  const old = (await S.remember(ok({ statement: 'Terminal Q capacity is 1', kind: 'verified', evidence: [src] }), NOW + 2)).claim;
  await S.remember(ok({ statement: 'Terminal Q capacity is 2', kind: 'verified', evidence: [{ id: 'ev8' }], supersedes: [old.id] }), NOW + 3);
  const all = await S.list();
  assert.equal(recall(all, { query: 'capacity' }, NOW).claims.length, 3);
  assert.equal(recall(all, { query: 'capacity' }, NOW).omittedStale, 1);
  assert.deepEqual(recall(all, { refs: ['facility:wd-Q1'] }, NOW).claims.map((c) => c.statement), ['Terminal X capacity is 5 Mtpa from 2019 to 2020']);
  assert.equal(recall(all, { near: { lng: 10.2, lat: 10.1, km: 100 } }, NOW).claims.length, 1);
  assert.equal(recall(all, { at: '2019-06-01' }, NOW).claims.length, 2);   /* undated inferences remain leads */
  assert.equal(recall(all, { at: '2025-01-01' }, NOW).claims.length, 1);
  assert.equal(recall(all, { at: '2025-01-01', refs: ['facility:wd-Q1'] }, NOW).claims.length, 0);
  assert.equal(recall(all, { refs: ['facility:wd-Q1'] }, NOW).claims[0].expired, true);
  assert.equal(recall(all, { query: 'capacity' }, NOW).claims[0].kind, 'verified');
  const big = recall(all, { query: 'capacity' }, NOW).claims;
  assert.equal(withinBudget(big, 1, 10).shown.length, 1); assert.equal(expired({ validToMs: 5 }, 6), true);
});
test('legacy verification without a receipt is retained as an inferred lead and is due for review', async () => {
  const { normalize } = await import('../js/atlas-knowledge-store.js');
  assert.equal(normalize({ id: 'kn-abcd-1234', statement: 'x y z', kind: 'verified', sources: [] }).kind, 'inferred');
  const S = makeKnowledgeStore();
  await S.adopt({ id: 'kn-abcd-1234', statement: 'Observatory is operating', kind: 'verified', sources: [{ origin: 'app_data', label: 'Unregistered inventory' }] });
  const [lead] = recall(await S.list(), { due: true }, NOW).claims;
  assert.equal(lead.kind, 'inferred');
  assert.equal(lead.standing.verificationUnobserved, true);
  assert.equal(lead.sources[0].label, 'Unregistered inventory');
});

test('same-name observations retain separate subjects, coordinates and periods; graph aliases merge', async () => {
  const S = makeKnowledgeStore();
  const claim = (overrides, context) => ok({
    statement: 'The observatory is operating.', kind: 'inferred', basis: 'Local observations',
    place: { name: 'Kingston', lng: -4, lat: 54 }, refs: ['facility:wd-Q7070'], validFrom: '2012', validTo: '2012', ...overrides,
  }, context);
  const shifted = await S.remember(claim({ refs: ['facility:wd-Q9070'], evidence: [{ id: 'ev8' }] }), NOW);
  const base = await S.remember(claim(), NOW);
  const later = await S.remember(claim({ validFrom: '2024', validTo: '2024' }), NOW);
  const moved = await S.remember(claim({ place: { name: 'Kingston', lng: 121, lat: 25 } }), NOW);
  const joint = await S.remember(claim({ refs: ['facility:wd-Q7070', 'facility:wd-Q9070'] }), NOW);
  for (const r of [shifted, base, later, moved, joint]) assert.equal(r.merged, false);
  assert.deepEqual((await S.get(shifted.claim.id)).refs, ['facility:wd-Q9070']);
  const alias = await S.remember(claim({ refs: ['wikidata:Q7070'], place: { name: 'Other spelling', lng: -4, lat: 54 } },
    { refKeys: { 'wikidata:Q7070': ['wikidata:Q7070', 'facility:wd-Q7070', 'osm:node/530'] } }), NOW);
  assert.equal(alias.claim.id, base.claim.id);
  assert.equal(alias.merged, true);
  assert.deepEqual(recall(await S.list(), { refs: ['osm:node/530'] }, NOW).claims.map((c) => c.id), [base.claim.id]);
  assert.equal(await S.count(), 5);
});

test('a name alone leaves distinct observations separate while concurrent writes to a confirmed scope merge', async () => {
  const S = makeKnowledgeStore();
  const common = { statement: 'The local beacon was decommissioned.', basis: 'A finding reported by the reader' };
  const nameOnly = ok({ ...common, place: { name: 'Fairview' } });
  await S.remember(nameOnly, NOW);
  assert.equal((await S.remember(nameOnly, NOW)).merged, false);
  const placed = ok({ ...common, place: { name: 'Fairview', lng: 0, lat: 0 } });
  const both = await Promise.all([S.remember(placed, NOW), S.remember(placed, NOW)]);
  assert.equal(both[0].claim.id, both[1].claim.id);
  assert.equal(both[1].merged, true);
  assert.equal(await S.count(), 3);
});
