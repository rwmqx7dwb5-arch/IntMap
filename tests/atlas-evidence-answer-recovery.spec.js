import { test, expect } from '@playwright/test';
import { collectPageDiagnostics, installHermeticRouting } from './helpers/network.js';
import { seededStorageState } from './helpers/session-seed.js';

test.use({ channel: 'chromium', storageState: seededStorageState(),
  launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

async function openAtlas(page) {
  await page.waitForFunction(() => window.__imBoot?.isDone() && window.IntMapAtlas?.ensure);
  await page.evaluate(async () => (await window.IntMapAtlas.ensure()).open());
  await expect(page.locator('#atlas-panel .atl-in')).toBeVisible();
}

test('a structured research answer restores code, TeX and the original limitations without another model call', async ({ page }) => {
  test.setTimeout(120_000);
  await installHermeticRouting(page.context());
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const htmlCode = 'const endpoint = "https://example.com/survey";\n  const value = 4;';
  const limitation = 'This survey covers the shoreline. '.repeat(20) + 'It does not establish causation.';
  const response = {
    directAnswer: { text: 'The survey includes a reproducible example.', claimIds: ['c1'] },
    sections: [{ id: 's1', heading: 'Reproducible example', blocks: [
      { type: 'paragraph', text: 'The example uses the original endpoints.\n\n```js\n' + htmlCode +
        '\n```\n\n$$\\frac{1}{2}$$\n\n> The observation applies only at this site.', claimIds: [] },
    ] }],
    claims: [{ id: 'c1', text: 'The survey includes a reproducible example.', claimType: 'fact', importance: 'primary',
      dimension: 'level', evidenceIds: [], confidence: 'high' }],
    limitations: [limitation],
  };
  let modelCalls = 0;
  await page.context().route('**/functions/v1/ai-proxy', async route => {
    const body = route.request().postDataJSON() || {};
    if (body.task === 'analysis_structured') modelCalls++;
    await route.fulfill({ json: { text: JSON.stringify(response), used: 1, limit: 100, charged: true, meta: { status: 'complete' } } });
  });
  await page.context().addInitScript(() => {
    const session = { access_token: 'hermetic.test.token', token_type: 'bearer', expires_in: 86400,
      expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: 'hermetic-refresh',
      user: { id: '00000000-0000-4000-8000-00000000c17e', aud: 'authenticated', role: 'authenticated',
        email: 'reader@example.invalid', app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Atlas reader' } } };
    localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify(session));
  });
  await page.goto('/');
  await openAtlas(page);
  await expect(page.locator('#btn-account .acct-av')).toBeAttached();
  await page.evaluate(async () => window.IntMapConsole.runDirect('Explain the shoreline survey', [
    { type: 'analyze', question: 'Explain the shoreline survey', use: [], temporalMode: 'historical' },
  ]));
  const answer = page.locator('#atlas-panel .atl-b.a').filter({ hasText: 'The survey includes a reproducible example.' });
  await expect(answer.locator('.atl-codeblock code')).toHaveText(htmlCode);
  expect(modelCalls).toBe(1);
  await expect.poll(() => page.evaluate(() => Boolean(sessionStorage.getItem('intmap_resume_atlas')))).toBe(true);

  await page.reload();
  await openAtlas(page);
  await expect(answer.getByRole('heading', { name: 'Reproducible example' })).toBeVisible();
  await expect(answer.locator('.atl-lim')).toContainText('It does not establish causation.');
  await expect(answer.locator('blockquote')).toContainText('only at this site');
  await expect(answer.locator('.katex .mfrac')).toHaveCount(1);
  await answer.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(htmlCode);
  expect(modelCalls).toBe(1);
});

test('the saved dashboard reopens its controls and board with the same product and selection', async ({ page }) => {
  test.setTimeout(120_000);
  const diag = collectPageDiagnostics(page);
  await installHermeticRouting(page.context());
  await page.goto('/');
  await openAtlas(page);
  const measure = 'Recorded gauge height';
  const savedRows = await page.evaluate(async (measure) => {
    await window.IntMapLazy.need('gisCore');
    const registry = window.IntMapData;
    const id = registry.add({ id: 'gauge-observations', title: measure, features: [
      { type: 'Feature', id: 'a', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { name: 'Recorded Alpha', level: 4 } },
      { type: 'Feature', id: 'b', geometry: { type: 'Point', coordinates: [2, 3] }, properties: { name: 'Recorded Beta', level: 8 } },
    ] }).id;
    await window.IntMapConsole.runDirect('Show a gauge dashboard', [{ type: 'dashboard', title: 'Gauge dashboard', blocks: [
      { kind: 'text', md: '## Gauge observations\n\n`Gauge`\n\n> This applies only to the surveyed area.\n\n```js\nif (true) {\n  console.log(4);\n}\n```\n\n$$\\frac{1}{2}$$' },
      { kind: 'controls', items: [
        { kind: 'button', label: 'Ask about this gauge', run: 'What is this gauge?' },
        { kind: 'tabs', label: 'Calendar', options: [
          { label: '1950', calls: [{ type: 'timeTravel', year: 1950 }] },
          { label: '2000', calls: [{ type: 'timeTravel', year: 2000 }] },
        ] },
        { kind: 'steps', label: 'Observations', options: [
          { label: 'Then', calls: [{ type: 'timeTravel', year: 1960 }] },
          { label: 'Later', calls: [{ type: 'timeTravel', year: 1980 }] },
        ] },
      ] },
      { kind: 'board', board: { title: measure, source: 'Recorded survey', data: { dataset: id },
        widgets: [{ kind: 'table', columns: ['name', 'level'] }] } },
    ] }]);
    return { id, version: registry.versionOf(id) };
  }, measure);
  const answer = page.locator('#atlas-panel .atl-b.a').filter({ hasText: 'Gauge dashboard' });
  const tabs = answer.locator('.atl-ctl-tabrow');
  const code = answer.locator('.atl-codeblock code');
  const codeText = await code.textContent();
  const select = answer.getByRole('tab', { name: '2000' });
  const widgetId = await tabs.getAttribute('data-ctl-id');
  await select.click();
  await expect(select).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => page.evaluate(() => window.IntMapTime.year())).toBe(2000);
  await answer.getByRole('button', { name: 'Open the workspace' }).click();
  const board = page.getByRole('dialog', { name: measure });
  await expect(board.getByText('Recorded Alpha')).toBeVisible();
  await board.getByText('Recorded Alpha').click();
  await expect(board.locator('tr.sel')).toHaveCount(1);
  await board.getByRole('button', { name: 'Close', exact: true }).click();
  await page.evaluate(() => window.IntMapTime.setYear(1990, { source: 'test' }));
  await expect.poll(() => answer.evaluate(el => el.querySelector('.atl-recovery-status')?.textContent)).toContain('Results saved');

  await page.reload();
  await openAtlas(page);
  await expect(answer.getByRole('heading', { name: 'Gauge observations' })).toBeVisible();
  await expect(answer.locator('blockquote')).toContainText('only to the surveyed area');
  await expect(answer.locator('.katex .mfrac')).toHaveCount(1);
  await expect(code).toHaveText(codeText);
  await answer.getByRole('button', { name: 'Wrap', exact: true }).click();
  await expect(answer.locator('.atl-codeblock')).toHaveClass(/wrap/);
  await expect(answer.getByRole('button', { name: 'Copy', exact: true })).toHaveCount(1);
  await expect(answer.getByRole('button', { name: 'Ask about this gauge' })).toBeEnabled();
  await expect(tabs).toHaveAttribute('data-ctl-id', widgetId);
  await expect(select).toHaveAttribute('aria-selected', 'true');
  await expect(board).toHaveCount(0);
  expect(await page.evaluate(() => window.IntMapTime.year())).not.toBe(2000);
  await answer.locator('.atl-ctl-step').fill('1');
  await expect.poll(() => page.evaluate(() => window.IntMapTime.year())).toBe(1980);

  await expect.poll(() => page.evaluate(id => window.IntMapData?.versionOf(id), savedRows.id)).toBe(savedRows.version);
  await page.evaluate(id => {
    const registry = window.IntMapData;
    registry.remove(id);
    registry.add({ id, features: [
      { type: 'Feature', id: 'current', geometry: { type: 'Point', coordinates: [3, 4] }, properties: { name: 'New revision', level: 11 } },
    ] });
  }, savedRows.id);
  await answer.getByRole('button', { name: 'Open the workspace' }).click();
  await expect(board.getByText('Recorded Alpha')).toBeVisible();
  await expect(board.getByText('New revision')).toHaveCount(0);
  await expect(board.locator('tr.sel')).toHaveCount(1);
  expect(diag.pageErrors).toEqual([]);
});

test('restoring an answer view switches the engine from satellite flat mode back to the globe map', async ({ page }) => {
  test.setTimeout(90_000);
  await installHermeticRouting(page.context());
  await page.goto('/');
  await page.waitForFunction(() => window.__imBoot?.isDone() && window.IntMapGeoEngine?.render.available());
  const state = await page.evaluate(async () => {
    await window.IntMapLazy.need('atlasAnswerView');
    const os = window.IntMapOS, engine = window.IntMapGeoEngine;
    await os.exec('view.base.sat');
    await os.exec('view.proj.flat');
    const before = { base: window.IntMapBasemapSwitch.state().showing, projection: engine.camera.getProjection().type };
    const result = await window.IntMapAnswerView.apply({ camera: { base: 'map', projection: 'globe' } }, { duration: 0 });
    return { before, result, after: { base: window.IntMapBasemapSwitch.state().showing, projection: engine.camera.getProjection().type },
      satellitePainted: engine.layers.has('layer-sat') && engine.layers.getLayout('layer-sat', 'visibility') === 'visible' };
  });
  expect(state.before.base).toBe('satellite');
  expect(['flat', 'mercator']).toContain(state.before.projection);
  expect(state.result).toMatchObject({ ok: true, applied: ['basemap', 'projection'], skipped: [] });
  expect(state.after).toEqual({ base: 'map', projection: 'globe' });
  expect(state.satellitePainted).toBe(false);
  await expect(page.locator('#btn-view-sat')).not.toHaveClass(/active/);
});
