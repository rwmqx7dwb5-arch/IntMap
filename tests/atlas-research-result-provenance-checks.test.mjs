import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeFacts } from '../js/atlas-fact-merge.js';
import { makeGisUnits } from '../js/gis-units.js';
import { compareDocumentClaim } from '../js/atlas-claim-evidence.js';
import { webEvidence } from '../js/atlas-web-evidence.js';
import { writeKnowledgePrefs } from '../js/atlas-knowledge-prefs.js';
import knowledgeCapabilities from '../js/atlas-cap-knowledge.js';

const base = { subject: { ref: 'facility:survey-81' }, metricId: 'survey:crest-height',
  attribute: 'Crest height', scope: 'facility', at: '2024', unit: 'm', value: 15 };
const merge = (a, b) => mergeFacts([a, b].map((overrides, i) => ({
  id: 'surveyor-' + i, state: 'done', adoption: { usable: true }, facts: [{ ...base, ...overrides }],
})), { units: makeGisUnits({ publish: false }) });

test('source metric IDs match translations and convert the reported quantities', async () => {
  const other = { attribute: '堤頂高', value: 1500, unit: 'cm' };
  const same = await merge({}, other);
  assert.equal(same.counts.agree, 1);
  assert.equal(same.counts.single, 0);
  const row = same.objects[0].attributes[0];
  assert.equal(row.metricId, base.metricId);
  assert.deepEqual(row.values.flatMap((v) => v.observations.map((o) => o.attribute)), ['Crest height', '堤頂高']);
  const conflict = await merge({}, { ...other, value: 1700 });
  assert.equal(conflict.counts.conflict, 1);
});

test('different measurement details prevent numerical agreement and conflict alike', async () => {
  for (const [a, b, facet] of [
    [{ scope: 'radius', radiusKm: 5 }, { scope: 'radius', radiusKm: 10 }, 'radiusKm'],
    [{ boundaryVersion: '42' }, { boundaryVersion: '43' }, 'boundaryVersion'],
    [{ scope: 'facility' }, { scope: 'admin-area' }, 'scope'],
    [{ aggregation: 'mean' }, { aggregation: 'max' }, 'aggregation'],
  ]) {
    for (const value of [15, 20]) {
      const m = await merge(a, { ...b, value });
      assert.deepEqual([m.counts.pending, m.counts.agree, m.counts.conflict], [1, 0, 0], facet);
      const row = m.objects[0].attributes[0];
      assert.ok(row.comparability.differing.includes(facet), facet);
      assert.equal(row.relDiff, undefined, facet);
    }
  }
});

test('changing the subject, period, or source metric ID keeps observations separate', async () => {
  for (const other of [
    { subject: { ref: 'facility:survey-97' } },
    { at: '2025' },
    { metricId: 'survey:height-above-channel' },
  ]) {
    const m = await merge({}, other);
    assert.deepEqual([m.counts.single, m.counts.agree, m.counts.conflict], [2, 0, 0]);
  }
  const noIdentity = await merge({ metricId: undefined }, { metricId: undefined });
  assert.equal(noIdentity.counts.pending, 1);
  const noScope = await merge({}, { scope: undefined });
  assert.equal(noScope.counts.pending, 1);
});

test('a column identifier joins translations when the dataset actually declares that field', async () => {
  const facts = ['Crest height', '堤頂高'].map((attribute, i) => ({
    id: String(i), state: 'done', facts: [{ ...base, attribute, metricId: undefined,
      column: { dataset: 'levee-register', field: 'crest_elevation' } }],
  }));
  const unseen = await mergeFacts(facts);
  assert.equal(unseen.counts.pending, 1);
  const registry = { describe: (id) => ({ ok: id === 'levee-register', columns: [{ name: 'crest_elevation' }] }) };
  const seen = await mergeFacts(facts, { semantics: registry });
  assert.equal(seen.counts.agree, 1);
});

test('an unadopted worker does not vote in the comparison', async () => {
  const result = await mergeFacts([
    { id: 'reader', state: 'done', adoption: { usable: true }, facts: [base] },
    { id: 'missed', state: 'done', adoption: { usable: false }, facts: [{ ...base, value: 999 }] },
  ]);
  assert.deepEqual(result.objects[0].attributes[0].tasks, ['reader']);
  assert.equal(result.counts.single, 1);
});

test('knowledge can cite an observed passage of a clipped edition only for the reader who received it', async (t) => {
  const prefs = new Map();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => prefs.get(key), setItem: (key, value) => prefs.set(key, value),
  } });
  t.after(() => {
    webEvidence.clear();
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  });
  writeKnowledgePrefs({ on: true });
  const turn = 'flood-survey', child = { turn, reader: turn + '~appendix', worker: true };
  const url = 'https://water.example/flood-survey';
  const lead = 'Basin P flood clearance was 42 cm in 2024.';
  const annex = 'Basin Q flood clearance was 51 cm in 2024.';
  const body = lead + '\n' + 'Survey notes '.repeat(70) + '\n' + annex;
  const fetchBody = async (end) => {
    const text = body.slice(0, end);
    return { ok: true, url, text, value: { r: { page: { text, textTruncated: end < body.length ? body.length : undefined } } } };
  };
  const short = await webEvidence.acquire('page', url, fetchBody, { turn, reader: turn, chars: 500 });
  const long = await webEvidence.acquire('page', url, fetchBody, { ...child, chars: 2000 });
  const remember = knowledgeCapabilities.find((c) => c.row[0] === 'knowledge.remember');
  const K = { HOST: {}, R: (ok, html, rest) => ({ ok, html, ...rest }), L: (en) => en,
    esc: String, note: String, warn: String };
  const save = (statement, id, turnKey, excerpt = statement) => remember.run({
    claims: [{ statement, kind: 'verified', evidence: [{ id, url, excerpt }] }],
  }, { turnKey }, K);
  assert.equal((await save(lead, short.entry.id, turn)).meta.knowledge.kept, 1);
  assert.equal((await save(annex, short.entry.id, turn)).meta.code, 'document_claim_unsupported');
  assert.equal((await save(annex, long.entry.id, turn)).meta.code, 'verified_needs_source');
  assert.equal((await save(annex, long.entry.id, child.reader)).meta.knowledge.kept, 1);
  const seen = webEvidence.documentForReader(short.entry.id, { turn });
  const support = compareDocumentClaim(lead, seen, { excerpt: lead });
  assert.equal(support.range.complete, false);
  assert.equal(support.range.totalChars, body.length);
  assert.equal(support.version, short.entry.id);
  assert.equal(compareDocumentClaim(annex, seen, { excerpt: annex }).reason, 'document-incomplete');
  const clippedParagraph = seen.text.split('\n').at(-1);
  assert.equal(compareDocumentClaim(clippedParagraph, seen, { excerpt: clippedParagraph }).reason, 'document-incomplete');
});
