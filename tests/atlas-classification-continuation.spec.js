import { test, expect } from '@playwright/test';
import { installHermeticRouting } from './helpers/network.js';

test('Python sends classified rows through GIS filtering to a map layer', async ({ page }) => {
  test.skip(!process.env.INTMAP_RUN_PTC_BROWSER, 'Run with INTMAP_RUN_PTC_BROWSER=1 to load the pinned Python runtime.');
  test.setTimeout(180_000);
  const context = page.context();
  await installHermeticRouting(context);
  await context.addInitScript(() => {
    localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify({
      access_token: 'hermetic.test.token', token_type: 'bearer', refresh_token: 'hermetic-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 86400,
      user: { id: '00000000-0000-4000-8000-000000000241', role: 'authenticated', aud: 'authenticated',
        email: 'classification@example.invalid', app_metadata: { provider: 'google' }, user_metadata: {} },
    }));
  });
  const calls = [];
  await context.route('**/functions/v1/ai-proxy', async route => {
    const payload = route.request().postDataJSON();
    calls.push(payload?.task);
    if (!['atlas_decide', 'atlas_classify'].includes(payload?.task)) {
      return route.fulfill({ status: 400, json: { error: 'unexpected_model_call' } });
    }
    const input = JSON.parse(payload.prompt);
    let answer;
    if (payload.task === 'atlas_decide') {
      answer = { index: input.candidates.findIndex(description => description.startsWith('body')), probability: 0.98 };
    } else {
      answer = { rows: input.rows.map(value => ({
        status: 'classified', label: JSON.parse(value).body.endsWith('reopened') ? 'open' : 'closed', probability: 0.95,
      })) };
    }
    return route.fulfill({ json: { text: JSON.stringify(answer), meta: { modelServed: 'd1.3-ultra' } } });
  });

  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.IntMapLazy && window.IntMapOS);
  const result = await page.evaluate(async () => {
    await window.IntMapLazy.need('gisCore');
    await window.IntMapLazy.need('atlasConsole');
    const registry = window.IntMapData;
    const input = registry.add({
      id: 'decision-pipeline-notices',
      features: Array.from({ length: 14 }, (_, i) => ({
        type: 'Feature', id: i, geometry: { type: 'Point', coordinates: [139.65 + 0.009 * i, 35.68] },
        properties: { body: 'Road ' + i + (i % 2 ? ' remained closed' : ' reopened'), source: 'notice-' + i },
      })),
    });
    const code = [
      'chosen = await cap_call("data.decide", {"question": "Which column contains the notice text?",',
      '    "candidatesRef": {"kind": "dataset-fields", "dataset": "decision-pipeline-notices", "version": ' + JSON.stringify(registry.versionOf(input.id)) + '}})',
      'column = chosen["result"]["details"]["selection"]["id"]',
      'assert column == "body"',
      'classified = await cap_call("data.classify", {"dataset": "decision-pipeline-notices", "fields": [column],',
      '    "question": "Is the road now open?", "labels": ["open", "closed"], "outputColumn": "status"})',
      'c = classified["result"]["details"]["classification"]',
      'assert c["complete"] and c["covered"]',
      'retained = await cap_call("data.gis", {"op": "filter", "inputs": [c["dataset"]],',
      '    "params": {"where": [{"field": "status", "op": "==", "value": "open"}]}})',
      'gis = retained["result"]["details"]["gis"]',
      'painted = await cap_call("map.drawDataset", {"dataset": gis["dataset"]})',
      'result = {"counts": c["counts"], "filtered": gis["dataset"], "painted": painted["result"]["details"]["gis"]}',
    ].join('\n');
    const run = await window.IntMapOS.execute('compute.run', { code, grants: ['read', 'state'], title: 'Road notices on a map' });
    const out = run.meta?.compute;
    const evidence = out?.values?.result?.value;
    return { classification: evidence?.counts, source: registry.get(evidence?.filtered)?.features().map(row => row.properties.source),
      mapped: evidence?.painted?.drawn, surface: evidence?.painted?.sid, input: input.count,
      fail: out?.ok ? null : (out?.detail ?? run.meta?.code), steps: out?.bridge?.summary };
  });
  expect(result.fail, JSON.stringify(result)).toBeNull();
  expect(result.input).toBe(14);
  expect(result.classification).toEqual({ classified: 14, insufficient: 0, failed: 0, too_large: 0, pending: 0 });
  expect(result.source).toEqual(['notice-0', 'notice-2', 'notice-4', 'notice-6', 'notice-8', 'notice-10', 'notice-12']);
  expect(result.mapped).toBe(true);
  expect(result.surface).toBeTruthy();
  expect(result.steps.executed).toBe(4);
  expect(calls).toEqual(['atlas_decide', 'atlas_classify', 'atlas_classify', 'atlas_classify']);
});
