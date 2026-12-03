import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasAnswerPipeline } from '../js/atlas-answer-pipeline.js';
import { makeAtlasAnswerRender } from '../js/atlas-answer-render.js';
import { makeAtlasAnswerAudit } from '../js/atlas-answer-audit.js';
import { makeAtlasAnswerContract } from '../js/atlas-answer-contract.js';
import { makeAtlasEvidence } from '../js/atlas-evidence.js';
import { compareObservedClaim, compareObservedFact } from '../js/atlas-claim-evidence.js';
import { atlasAnswerView } from '../js/atlas-answer-view.js';

const { runStructuredAnswer, auditMeta } = makeAtlasAnswerPipeline();
const { auditAnswer } = makeAtlasAnswerAudit();
const { normalizeAnswer } = makeAtlasAnswerContract();
const { makeEvidenceRegistry } = makeAtlasEvidence();
const { renderAnswer } = makeAtlasAnswerRender();
const ui = { L: (en) => en, esc: (s) => s, mdMini: (s) => s, linkCards: () => '' };
const observed = { geography: 'Alpha', period: '2025', concept: 'share', seriesId: 'survey:share', unit: '%', value: 3 };
const supported = 'Alpha share was 3% in 2025.';
const claim = { id: 'c1', text: supported, claimType: 'fact', dimension: 'share', importance: 'primary',
  metric: { ...observed, kind: 'stated' }, evidenceIds: ['e1'] };

test('the ordinary answer pipeline binds the lead and each displayed block independently', async () => {
  for (const altered of ['Alpha share was 30% in 2025.', 'Beta share was 3% in 2025.', 'Alpha share was 3% in 2024.',
    'Alpha net share was 3% in 2025.', 'Alpha share was not 3% in 2025.', 'Alpha share was 3% in 2025, assuming a different population.']) {
    for (const location of ['lead', 'body']) {
      const lead = location === 'lead' ? altered : supported;
      const body = location === 'body' ? altered : supported;
      const result = await runStructuredAnswer({
        question: 'What was the Alpha share?', webMode: 'off',
        appFacts: [{ title: 'Survey', supportFacts: [observed] }],
        ask: async () => ({ data: { directAnswer: { text: lead, claimIds: ['c1'] },
          sections: [{ blocks: [{ text: body, claimIds: ['c1'] }] }], claims: [claim] } }),
      });
      const text = renderAnswer(result.env, result.registry, ui);
      assert.equal((text.match(/class="atl-cite /g) || []).length, 1, altered);
      assert.ok(text.includes(altered), 'the authored answer remains readable');
      assert.equal(result.audit.citationQuality.contextualSupport.ratio, 0.5);
      assert.equal(auditMeta(result.env).visibleEvidenceFindings[0].detail.startsWith(location === 'lead' ? 'directAnswer' : 'block 1'), true);
      const part = location === 'lead' ? result.env.answer.sections[0].blocks[0] : result.env.answer.directAnswer;
      part.text = altered;
      assert.doesNotMatch(renderAnswer(result.env, result.registry, ui), /class="atl-cite /, 'changed wording invalidates the saved binding');
    }
  }
});

test('a verified full observation is independent of prose and retains qualifications in the registry', () => {
  const fact = { ...observed, definition: 'standing water', scope: 'basin', modality: 'forecast', version: 'survey-2025-04' };
  const registry = makeEvidenceRegistry();
  for (let n = 0; n < 45; n++) registry.addClientSources([{ url: 'https://example.com/reference/' + n }]);
  const record = registry.addAppData({ title: 'Alpha land survey', supportFacts: [fact] });
  assert.equal(registry.size(), 46);
  assert.deepEqual(registry.get(record.id).supportFacts, [fact]);
  assert.equal(registry.promptRecords('Alpha land survey').length, 40);
  assert.match(registry.promptBlock(registry.promptRecords('Alpha land survey')), /modality=forecast/);
  assert.equal(compareObservedClaim(supported, record.supportFacts[0]).reason, 'qualification');
  assert.equal(compareObservedFact(fact, record.supportFacts[0]).status, 'supported');
  for (const changed of [{ geography: 'Beta' }, { period: '2024' }, { concept: 'level' }, { unit: 'km' },
    { definition: 'total area' }, { scope: 'country' }, { modality: 'observed' }, { version: 'current' }]) {
    assert.notEqual(compareObservedFact({ ...fact, ...changed }, fact).status, 'supported');
  }
});

test('prose and limitations keep their full original text', () => {
  const lead = 'word '.repeat(274) + 'No causal claim.';
  const body = 'paragraph '.repeat(500) + 'This only applies to the surveyed area.';
  const limitation = 'qualification '.repeat(100) + 'Do not generalize.';
  const { answer, claims } = normalizeAnswer({ directAnswer: { text: lead }, sections: [{ blocks: [{ text: body }] }],
    limitations: [limitation], claims: [{ text: body }] });
  assert.equal(answer.directAnswer.text, lead);
  assert.equal(answer.sections[0].blocks[0].text, body);
  assert.equal(answer.limitations[0], limitation);
  assert.equal(claims[0].text, body);
});

test('comparison checks share a measurement scope and convert compatible units', () => {
  const candidate = (id, text, changes) => ({ ...claim, id, text, metric: { ...claim.metric, ...changes } });
  const run = (a, b) => auditAnswer(normalizeAnswer({ directAnswer: { text: a.text, claimIds: [a.id] }, claims: [a, b] }),
    makeEvidenceRegistry(), { temporalMode: 'historical' }).errors.map(e => e.code);
  const a = candidate('a', 'Alpha share rose to 3%.', {});
  const b = candidate('b', 'Beta share fell to 5%.', { geography: 'Beta', value: 5 });
  assert.equal(run(a, b).some(code => code.startsWith('contradiction.')), false);
  assert.equal(run(a, { ...b, metric: { ...b.metric, geography: 'Alpha' } }).includes('contradiction.direction_flip'), true);
  assert.equal(run(a, { ...b, metric: { ...b.metric, geography: 'Alpha', adjustment: 'seasonal' } }).some(code => code.startsWith('contradiction.')), false);
  const km = candidate('a', 'Alpha height was 1 km.', { seriesId: 'height', unit: 'km', value: 1 });
  const m = candidate('b', 'Alpha height was 1000 m.', { seriesId: 'height', unit: 'm', value: 1000 });
  assert.equal(run(km, m).includes('contradiction.value_mismatch'), false);
  assert.equal(run(km, { ...m, metric: { ...m.metric, value: 1500 } }).includes('contradiction.value_mismatch'), true);
  const top = candidate('a', 'Alpha has the largest share at 3%.', { comparisonSet: 'survey' });
  assert.equal(run(top, { ...b, metric: { ...b.metric, comparisonSet: 'unrelated' } }).includes('contradiction.superlative_beaten'), false);
  assert.equal(run(top, { ...b, metric: { ...b.metric, comparisonSet: 'survey' } }).includes('contradiction.superlative_beaten'), true);
});

test('restore waits for explicit map commands and reads the basemap, projection and layer back', async () => {
  const host = { mapType: 'sat', proj: 'flat', terrain3D: false };
  const layer = { id: 'layer', checked: false };
  const extra = { id: 'extra', checked: true };
  const calls = [];
  const os = { exec: async (key) => {
    calls.push(key);
    await Promise.resolve();
    if (key === 'view.base.map') host.mapType = 'map';
    if (key === 'view.proj.globe') host.proj = 'globe';
    if (key === 'layer.on') return { ok: false };
  } };
  const doc = { getElementById: (id) => id === layer.id ? layer : null, querySelectorAll: () => [layer, extra] };
  const api = atlasAnswerView(host, { doc, os });
  const snapshot = { camera: { base: 'map', projection: 'globe' }, activeLayers: [{ id: layer.id }] };
  const result = await api.apply(snapshot);
  assert.deepEqual(calls, ['view.base.map', 'view.proj.globe', 'layer.on']);
  assert.deepEqual(result, { ok: false, applied: ['basemap', 'projection'], skipped: ['layer layer: state not observed'], extraLayers: ['extra'] });
  layer.checked = true;
  assert.deepEqual(await api.apply(snapshot), { ok: true, applied: [], skipped: [], extraLayers: ['extra'] });
  assert.equal(calls.length, 3, 'a restored view is idempotent');
});
