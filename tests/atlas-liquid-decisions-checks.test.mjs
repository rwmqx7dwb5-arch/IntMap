import assert from 'node:assert/strict';
import test from 'node:test';
import { TASKS } from '../supabase/functions/ai-proxy/tasks/index.ts';
import { readDecisions } from '../supabase/functions/ai-proxy/decision-plan.ts';
import { costMicros } from '../supabase/functions/_shared/ai-provider.js';
import { normalizeUsage } from '../supabase/functions/_shared/ai-usage.js';
import { classifyDataset } from '../js/atlas-data-classify.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { runCase } from './helpers/ai-proxy-contract-cases.mjs';

const choice = (value, probability = 0.9) => ({ type: 'choice', choice: value, probabilities: { [value]: probability } });

test('the signed-in AI proxy dispatches Liquid only for decisions and meters its actual tokens', async () => {
  const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key', AI_PROVIDER: 'openai', AI_MODEL: 'gpt-6.2-sol',
    OPENAI_API_KEY: 'test-openai', LIQUID_API_KEY: 'test-liquid' };
  const headers = { authorization: 'Bearer jwt', 'x-intmap-turn': 'test-turn-0001' };
  const user = { id: 'test-user' };
  const [effort, main] = await runCase(new URL('../supabase/functions/ai-proxy/index.ts', import.meta.url).href, { env, requests: [
    { headers, user, body: { task: 'atlas_effort', prompt: 'Change it to Kyoto', decisionMode: 'relation' }, provider: [
      { json: { model: 'd1.3-ultra', answers: { relation: choice('same_request') }, usage: { input_tokens: 5000, output_tokens: 0 } } },
    ] },
    { headers, user, body: { task: 'free_text', prompt: 'Tell me about Osaka' }, provider: [
      { json: { model: 'gpt-6.2-sol', status: 'completed', output_text: 'Osaka', usage: { input_tokens: 15, output_tokens: 8 } } },
    ] },
  ] });
  assert.equal(effort.status, 200);
  assert.deepEqual(JSON.parse(effort.body.text), { relation: 'same_request' });
  assert.equal(effort.body.meta.provider, 'liquid');
  assert.equal(effort.body.meta.costUsd, 0.00021);
  assert.equal(effort.body.meta.costComplete, true);
  const upstream = effort.calls.filter((c) => c.url.startsWith('https://api.liquid.ai/'));
  assert.equal(upstream.length, 1);
  assert.deepEqual(Object.keys(upstream[0].body.questions), ['relation']);
  assert.ok(main.calls.some((c) => c.url.startsWith('https://api.openai.com/')));
  assert.ok(!main.calls.some((c) => c.url.startsWith('https://api.liquid.ai/')));
});

test('sizing only asks the selected questions and rejects invented or unmetered options', () => {
  const spec = TASKS.get('atlas_effort').decision;
  const route = spec.prepare('new request', 'effort');
  const relation = spec.prepare('continuation', 'relation');
  assert.deepEqual(Object.keys(route.jobs[0].questions), ['effort']);
  assert.deepEqual(Object.keys(relation.jobs[0].questions), ['relation']);
  const ok = readDecisions(relation.jobs[0], { relation: choice('same_request') });
  assert.deepEqual(relation.result([ok]), { relation: 'same_request' });
  assert.equal(readDecisions(relation.jobs[0], { relation: choice('invented') }), null);
  assert.equal(readDecisions(route.jobs[0], { effort: choice('high', 1.1) }), null);
});

test('the Liquid meter charges input only and marks missing counts as unknown', () => {
  const usage = normalizeUsage('liquid', { usage: { input_tokens: 5000, output_tokens: 0 } });
  assert.deepEqual(usage, { input: 5000, cached_read: 0, cache_write: 0, output: 0 });
  assert.equal(costMicros('d1.3-ultra', usage, 'liquid'), 210);
  assert.equal(normalizeUsage('liquid', { usage: {} }), null);
});

test('selection maps the option back to its index and extraction checks literal Unicode ranges', () => {
  const spec = TASKS.get('atlas_decide').decision;
  const select = spec.prepare(JSON.stringify({ question: 'Which?', candidates: ['first', 'second'] }));
  assert.deepEqual(select.result([readDecisions(select.jobs[0], { selection: choice('candidate_1') })]), { index: 1, probability: 0.9 });
  const extract = spec.prepare(JSON.stringify({ question: 'When?', text: 'A🚧2026年。' }));
  const spans = { type: 'spans', spans: [{ text: '2026年', span: [2, 7], found: 0.98 }], count: 1, at_least: false };
  assert.deepEqual(extract.result([readDecisions(extract.jobs[0], { passage: spans })]), {
    spans: [{ text: '2026年', start: 2, end: 7, probability: 0.98 }], truncated: false, offsets: 'unicode_code_points',
  });
  assert.equal(readDecisions(extract.jobs[0], { passage: { ...spans, spans: [{ ...spans.spans[0], span: [3, 8] }] } }), null);
});

test('classification retains GIS rows and versioned provenance, then retries only unresolved rows', async () => {
  const reg = makeGisDatasets();
  const first = { type: 'Feature', id: 'a', geometry: { type: 'Point', coordinates: [139, 35] }, properties: { body: 'Reopened', source: 'notice-a' } };
  const second = { type: 'Feature', id: 'b', geometry: null, properties: { body: 'Closed', source: 'notice-b' } };
  const third = { type: 'Feature', id: 'c', geometry: null, properties: { body: '', source: 'notice-c' } };
  const source = reg.add({ features: [first, second, third] });
  const opts = { registry: reg, dataset: source.id, fields: ['body'], question: 'What is the state?', labels: ['open', 'closed'], outputColumn: 'status' };
  const mock = (rows) => ({ data: { rows }, meta: { modelServed: 'd1.3-ultra' } });
  const a = await classifyDataset({ ...opts, ask: async () => mock([{ status: 'classified', label: 'open', probability: 0.9 }, { status: 'failed' }]) });
  assert.deepEqual(a.counts, { classified: 1, insufficient: 1, failed: 1, too_large: 0, pending: 0 });
  assert.deepEqual(a.record.features()[0].geometry, first.geometry);
  assert.equal(a.record.features()[1].properties.status_status, 'failed');
  assert.equal(a.record.features()[1].properties.status, null);
  assert.equal(a.record.features()[2].properties.status_status, 'insufficient');
  assert.deepEqual(a.record.provenance.inputVersions, [{ id: source.id, version: reg.versionOf(source.id) }]);
  assert.deepEqual(source.features(), [first, second, third]);
  const b = await classifyDataset({ ...opts, ask: async (payload) => {
    assert.deepEqual(JSON.parse(payload).rows, ['{"body":"Closed"}']);
    return mock([{ status: 'classified', label: 'closed', probability: 0.8 }]);
  } });
  assert.equal(b.counts.classified, 2);
  assert.equal(b.record.features()[1].properties.source, 'notice-b');
  const c = await classifyDataset({ ...opts, ask: async () => assert.fail('cached rows should not be sent') });
  assert.equal(c.record.id, b.record.id);
});
