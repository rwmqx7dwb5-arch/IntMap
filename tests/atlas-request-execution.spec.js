import { test, expect } from '@playwright/test';
import { installHermeticRouting } from './helpers/network.js';
import { seededStorageState } from './helpers/session-seed.js';

test.use({ storageState: seededStorageState() });

test('Atlas shows request spending and only offers a continuation that can change the stop', async ({ context, page }) => {
  await installHermeticRouting(context);
  await context.addInitScript(() => {
    localStorage.setItem('intmap_ws4', JSON.stringify({ on: false }));
    localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify({
      access_token: 'hermetic.test.token', token_type: 'bearer', refresh_token: 'hermetic-test-refresh',
      expires_at: Math.floor(Date.now() / 1000) + 86400,
      user: { id: 'bc8a066c-8d76-4a0d-8c74-1b93d9ffcf3a', aud: 'authenticated', role: 'authenticated',
        email: 'request-budget@example.invalid', app_metadata: { provider: 'google' } },
    }));
  });
  const attempts = [];
  const measurements = [];
  await context.route('**/rest/v1/rpc/log_atlas_turn_metrics', async route => route.fulfill({ json: true }));
  await context.route('**/rest/v1/rpc/atlas_request_accounting*', async route => {
    const request = route.request();
    measurements.push(new URL(request.url()).searchParams.get('p_request') ?? request.postDataJSON()?.p_request);
    await route.fulfill({ json: { cost_micros: measurements.length === 1 ? 375000 : 410000, cost_known: true, attempts: measurements.length, jobs: 1 } });
  });
  await context.route('**/functions/v1/ai-proxy', async route => {
    const task = route.request().postDataJSON().task;
    if (task === 'atlas_turn') {
      const headers = route.request().headers();
      attempts.push({ turn: headers['x-intmap-turn'], request: headers['x-intmap-request'] });
      const error = attempts.length === 1 ? 'turn_calls' : 'request_cost';
      if (attempts.length === 1) {
        return route.fulfill({ status: 429, json: { error, used: 1, limit: 100 } });
      }
      return route.fulfill({ status: 409, json: { error, spend: { capUsd: 0.41, spentUsd: 0.41, reservedUsd: 0, estimateUsd: 0.02 },
        meta: { costUsd: 0, costComplete: true } } });
    }
    await route.fulfill({ json: { text: JSON.stringify({ effort: 'low', relation: 'new_request' }), output: [], used: 1, limit: 100,
      meta: { protocol: 2, costUsd: 0.01, costComplete: true } } });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#btn-account .acct-av', { state: 'attached' });
  await page.waitForFunction(() => !!window.IntMapLazy);
  await page.evaluate(async () => {
    await window.IntMapLazy.need('atlasConsole');
    window.IntMapConsole.open();
    await window.IntMapConsole.run('Check the lake gauge readings.');
  });
  const panel = page.locator('#atlas-panel');
  const answer = panel.locator('.atl-b.a').last();
  await expect(answer.locator('.atl-cut')).toContainText('This attempt reached its AI call limit.');
  await expect(answer.locator('.atl-request-cost')).toHaveText('Request cost so far: $0.375');
  await answer.getByRole('button', { name: 'Continue' }).click();
  await expect(answer.locator('.atl-cut')).toContainText('The request’s remaining budget');
  await expect(answer.locator('.atl-request-cost')).toHaveText('Request cost so far: $0.41');
  await expect(answer.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await expect(panel.locator('.atl-msgt').last().getByRole('button', { name: 'Continue' })).toHaveCount(0);
  expect(attempts).toHaveLength(2);
  expect(attempts[0].turn).not.toBe(attempts[1].turn);
  expect(attempts[1].request).toBe(attempts[0].turn);
  expect(measurements).toEqual([attempts[0].turn, attempts[0].turn]);
});
