import test from 'node:test';
import assert from 'node:assert/strict';
import { LAZY_REGISTRY, makeLazyModules } from '../js/lazy-modules.js';

test('a parent waits for a failed dependency and can recover on real demand', async (t) => {
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  const calls = [];
  const child = LAZY_REGISTRY.companyData;
  const parent = LAZY_REGISTRY.companyFootprint;
  let available = false;
  t.mock.method(child, 'load', async () => {
    calls.push('dependency');
    if (!available) throw Error('503');
    return { companyData: () => ({}) };
  });
  t.mock.method(parent, 'load', async () => {
    calls.push('parent');
    return { companyFootprint: () => ({}) };
  });
  const api = makeLazyModules({});
  api.hint('companyFootprint');
  assert.equal(await api.need('companyFootprint'), false);
  assert.equal(api.ready('companyFootprint'), false);
  assert.deepEqual(calls, ['dependency']);
  assert.deepEqual(api.downloadFailure('companyFootprint'), { module: 'companyData', retryAfterMs: 0 });
  available = true;
  assert.deepEqual(await Promise.all([api.need('companyFootprint'), api.need('companyFootprint')]), [true, true]);
  assert.equal(api.ready('companyFootprint'), true);
  assert.equal(api.downloadFailure('companyFootprint'), null);
  assert.deepEqual(calls, ['dependency', 'dependency', 'parent']);
});

test('row and filter queries share one footprint download after the index recovers', async (t) => {
  const { companyFootprint } = await import('../js/company-footprint.js');
  const { readFileSync } = await import('node:fs');
  const bytes = readFileSync(new URL('../data/companies/footprint.json', import.meta.url));
  let recovered = false;
  let downloads = 0;
  globalThis.window = {
    IntMapLazy: { need: async () => true },
    IntMapCompanyData: {
      index: async () => { if (!recovered) throw Error('index unavailable'); },
      groupOf: () => 'other',
      get: () => null,
    },
  };
  t.after(() => { delete globalThis.window; });
  t.mock.method(globalThis, 'fetch', async () => { downloads++; return new Response(bytes); });
  const sites = companyFootprint({ lang: 'en' });
  await assert.rejects(sites.query({}), /index unavailable/);
  assert.equal(downloads, 0);
  recovered = true;
  const [rows, query] = await Promise.all([sites.rows(), sites.query({})]);
  assert.equal(rows.rows.length, JSON.parse(bytes).f.length);
  assert.equal(query.sites, rows.rows.length);
  assert.equal(downloads, 1);
});
