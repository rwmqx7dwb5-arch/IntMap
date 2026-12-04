import { test, expect } from '@playwright/test';
import { collectPageDiagnostics, installHermeticRouting } from './helpers/network.js';
import { BASE, SESSION_KEY, SESSION_VALUE, seededStorageState } from './helpers/session-seed.js';

test.use({ channel: 'chromium', launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

const withoutWebGL = test.extend({
  page: async ({ playwright }, use) => {
    const browser = await playwright.chromium.launch({ channel: 'chromium', args: ['--disable-webgl'] });
    try {
      const context = await browser.newContext({ storageState: seededStorageState(), viewport: { width: 1280, height: 900 }, locale: 'en-US',
        timezoneId: 'UTC', serviceWorkers: 'block' });
      await use(await context.newPage());
    } finally {
      await browser.close();
    }
  },
});

const appURL = process.env.INTMAP_VERIFY_RENDERER_URL || BASE + '/';
const SOURCE = 'https://example.com/intmap-renderer-test/reference';
const ANSWER = 'The ferry service runs on weekdays.';
const WORK_TITLE = 'Harbor access survey';
const PRODUCT_NAME = 'Ferry service notes';
const PRODUCT_TEXT = 'The harbor ferry has exactly three scheduled stops.';
const RESEARCH_LEAD = 'The survey includes a reproducible example.';
const RESEARCH_CODE = 'const endpoint = "https://example.com/survey";\n  const value = 4;';
const RESEARCH_REPLY = {
  directAnswer: { text: RESEARCH_LEAD, claimIds: ['c1'] },
  sections: [{ id: 's1', heading: 'Reproducible example', blocks: [{ type: 'paragraph', claimIds: [],
    text: 'The example uses the original endpoints.\n\n```js\n' + RESEARCH_CODE +
      '\n```\n\n$$\\frac{1}{2}$$\n\n> The observation applies only at this site.',
  }] }],
  claims: [{ id: 'c1', text: RESEARCH_LEAD, claimType: 'fact', importance: 'primary',
    dimension: 'level', evidenceIds: [], confidence: 'high' }],
  limitations: ['This survey covers the shoreline. '.repeat(20) + 'It does not establish causation.'],
};
const FAKE_SESSION = {
  access_token: 'hermetic.test.token', token_type: 'bearer', expires_in: 86400,
  expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: 'hermetic-test-refresh',
  user: { id: '00000000-0000-4000-8000-00000000c17e', aud: 'authenticated', role: 'authenticated',
    email: 'renderer.reader@example.invalid', app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Atlas Reader' } },
};

async function fixture(page) {
  const context = page.context();
  const origin = new URL(appURL).origin;
  await installHermeticRouting(context, [new URL(appURL).hostname]);
  await context.addInitScript(({ origin, session, sessionKey, sessionValue }) => {
    if (location.origin !== origin) return;
    if (!localStorage.getItem(sessionKey)) localStorage.setItem(sessionKey, sessionValue);
    if (!localStorage.getItem('intmap_settings')) localStorage.setItem('intmap_settings', JSON.stringify({ lang: 'en' }));
    if (!localStorage.getItem('intmap_ws4')) localStorage.setItem('intmap_ws4', JSON.stringify({ on: false }));
    localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify(session));
  }, { origin, session: FAKE_SESSION, sessionKey: SESSION_KEY, sessionValue: SESSION_VALUE });
  await context.route(SOURCE, route => route.fulfill({ contentType: 'text/html', body: '<title>Ferry timetable reference</title>' }));
  let calls = 0, researchCalls = 0, workId;
  await context.route('**/functions/v1/ai-proxy', async route => {
    const body = route.request().postDataJSON() || {};
    if (body.task === 'analysis_structured') {
      researchCalls++;
      await route.fulfill({ json: { text: JSON.stringify(RESEARCH_REPLY), used: 1, limit: 100, charged: true, meta: { status: 'complete' } } });
      return;
    }
    const turn = { turn: 'final', final_text: ANSWER + ' ([example.com](' + SOURCE + '))' };
    const citations = [{ url: SOURCE, title: 'Ferry timetable reference' }];
    const output = [];
    if (body.task === 'atlas_turn' && body.protocol === 2) {
      calls++;
      if (workId) {
        const returned = body.input?.filter?.(item => item.type === 'function_call_output') || [];
        const listing = returned.find(item => item.call_id === 'saved-work-list');
        const product = returned.find(item => item.call_id === 'saved-work-product');
        if (listing && product) {
          const found = String(listing.output).includes(WORK_TITLE) && String(product.output).includes(PRODUCT_TEXT);
          turn.final_text = found ? WORK_TITLE + ' — ' + PRODUCT_TEXT : 'The saved product was not returned.';
        } else {
          turn.turn = 'continuing';
          turn.final_text = '';
          for (const [call_id, args] of [
            ['saved-work-list', { action: 'list', query: WORK_TITLE }],
            ['saved-work-product', { action: 'get', id: workId, name: PRODUCT_NAME }],
          ]) {
            if (!returned.some(item => item.call_id === call_id)) {
              output.push({ type: 'function_call', call_id, name: 'run_capability', arguments: JSON.stringify({ id: 'work.job', args }) });
            }
          }
        }
      }
    }
    await route.fulfill({ json: { text: JSON.stringify(turn), used: 1, limit: 100, charged: true,
      citations: workId ? [] : citations, output, meta: { protocol: 2 } } });
  });
  const diag = collectPageDiagnostics(page);
  return { diag, calls: () => calls, researchCalls: () => researchCalls, readWork: id => { workId = id; } };
}

async function openAtlasTab(page) {
  await page.waitForFunction(() => {
    const tab = document.getElementById('btn-community');
    if (typeof tab?.onclick !== 'function') return false;
    // Reload can finish selecting Atlas while a separate Playwright click is waiting for layout.
    if (!tab.classList.contains('active')) tab.click();
    return true;
  });
  const panel = page.locator('#atlas-feed #atlas-panel');
  await expect(panel.locator('.atl-in')).toBeVisible({ timeout: 20_000 });
  return panel;
}

async function ask(panel, question) {
  await panel.locator('.atl-in').fill(question);
  await panel.locator('.atl-go').click();
}

withoutWebGL('Atlas opens in the sidebar and recovers a cited answer and saved work without WebGL', async ({ page }) => {
  test.setTimeout(90_000);
  const service = await fixture(page);
  let releaseAtlas;
  const heldAtlas = new Promise(resolve => { releaseAtlas = resolve; });
  await page.route('**/assets/atlas-console-*.js', async route => {
    await heldAtlas;
    await route.continue();
  });
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  // The small executor is already ready while the dispatcher is still downloading.
  // A click must carry through that gap without making the reader press the tab again.
  await page.waitForFunction(() => typeof document.getElementById('btn-community')?.onclick === 'function');
  await page.evaluate(async () => { await IntMapOS.kernel(); });
  expect(await page.evaluate(() => window.IntMapAtlas.loaded())).toBe(false);
  const atlasButton = page.locator('#btn-community');
  try {
    await atlasButton.evaluate(button => {
      // The session restore can select Atlas while the reader's click is waiting for its console.
      button.testPendingAtlasPress = button.onclick();
      window.IntMapOS.exec('tab.atlas', { source: 'restore' });
    });
  } finally { releaseAtlas(); }
  await atlasButton.evaluate(button => button.testPendingAtlasPress);
  let panel = page.locator('#atlas-feed #atlas-panel');
  await expect(panel.locator('.atl-in')).toBeVisible({ timeout: 20_000 });
  const mountedPress = await page.evaluate(async () => {
    const os = window.IntMapOS;
    const button = document.getElementById('btn-community');
    os.exec('tab.atlas', { source: 'ui' });
    const closedBeforePress = !button.classList.contains('active');
    const execute = os.execute;
    let release;
    const pendingExecution = new Promise(resolve => { release = resolve; });
    os.execute = (...args) => args[0] === 'panel.tab'
      ? pendingExecution.then(() => execute.apply(os, args))
      : execute.apply(os, args);
    try {
      const pendingPress = button.onclick();
      // Complete the saved-tab restore while the mounted tab's press waits for the executor.
      os.exec('tab.atlas', { source: 'restore' });
      release();
      await pendingPress;
      return { closedBeforePress, openAfterPress: button.classList.contains('active') };
    } finally {
      os.execute = execute;
      release();
    }
  });
  expect(mountedPress).toEqual({ closedBeforePress: true, openAfterPress: true });
  await expect(panel.locator('.atl-in')).toBeVisible();
  expect(await page.evaluate(() => ({
    hasWebGL: !!document.createElement('canvas').getContext('webgl2'),
    renderer: window.IntMapGeoEngine.render.available(),
    historicalNames: typeof window.IntMapHistPlaces?.records === 'function',
  }))).toEqual({ hasWebGL: false, renderer: false, historicalNames: true });
  await expect(panel.locator('.atl-map-status')).toBeVisible();
  expect(await page.evaluate(() => window.IntMapGeoEngine.render.diagnostics())).toMatchObject({
    state: 'initialization_failed', failure: { stage: 'construction', reason: expect.any(String) },
  });
  await expect(page.locator('#btn-account .acct-av')).toBeAttached({ timeout: 15_000 });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => window.IntMapConsole.runDirect('Explain the shoreline survey', [
    { type: 'analyze', question: 'Explain the shoreline survey', use: [], temporalMode: 'historical' },
  ]));
  const research = panel.locator('.atl-b.a').filter({ hasText: RESEARCH_LEAD });
  await expect(research.locator('.atl-codeblock code')).toHaveText(RESEARCH_CODE);
  expect(service.researchCalls()).toBe(1);
  await ask(panel, 'Which days does the ferry service operate?');
  await expect(panel.locator('.atl-r-head .atl-md').last()).toContainText(ANSWER, { timeout: 20_000 });
  await expect(panel.locator('details.atl-srcs a[href="' + SOURCE + '"]')).toHaveCount(1);
  await expect.poll(() => page.evaluate(answer => sessionStorage.getItem('intmap_resume_atlas')?.includes(answer), ANSWER)).toBe(true);

  // File a real work product through the capability. The next page has to find it in IndexedDB.
  const work = await page.evaluate(async ({ title, product, text }) => {
    const execute = args => window.IntMapOS.execute('work.job', args);
    const started = await execute({ action: 'start', title, goal: 'Document harbor ferry access' });
    const id = started.meta?.work?.id;
    const added = id && await execute({ action: 'add', id, kind: 'document', name: product, text });
    return { id, added: added?.status };
  }, { title: WORK_TITLE, product: PRODUCT_NAME, text: PRODUCT_TEXT });
  expect(work).toMatchObject({ id: expect.any(String), added: 'completed' });

  const firstCalls = service.calls();
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    panel.locator('.atl-map-status').getByRole('button', { name: 'Reload page' }).click(),
  ]);
  panel = await openAtlasTab(page);
  await expect(panel.locator('.atl-r-head').last()).toContainText(ANSWER);
  expect(service.calls()).toBe(firstCalls);
  await expect(research.getByRole('heading', { name: 'Reproducible example' })).toBeVisible();
  await expect(research.locator('.atl-lim')).toContainText('It does not establish causation.');
  await expect(research.locator('blockquote')).toContainText('only at this site');
  await expect(research.locator('.katex .mfrac')).toHaveCount(1);
  await expect(research.locator('.atl-codeblock code')).toHaveJSProperty('textContent', RESEARCH_CODE);
  await research.getByRole('button', { name: 'Copy', exact: true }).click();
  // Windows exposes the clipboard's native CRLF even when the page writes LF.
  await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n')))
    .toBe(RESEARCH_CODE);
  expect(service.researchCalls()).toBe(1);
  await panel.locator('details.atl-srcs > summary').last().click();
  const popup = page.waitForEvent('popup');
  await panel.locator('details.atl-srcs a[href="' + SOURCE + '"]').click();
  const sourcePage = await popup;
  await expect(sourcePage).toHaveTitle('Ferry timetable reference');
  await sourcePage.close();

  service.readWork(work.id);
  await ask(panel, 'Open the ferry service notes from the saved harbor access survey.');
  await expect(panel.locator('.atl-r-head .atl-md').last()).toContainText(WORK_TITLE + ' — ' + PRODUCT_TEXT, { timeout: 20_000 });
  expect(service.diag.pageErrors).toEqual([]);
});

test('text stays available during real context loss and the camera works again after restoration', async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const service = await fixture(page);
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  const panel = await openAtlasTab(page);
  const status = panel.locator('.atl-map-status');
  const zoom = to => page.evaluate(async to => {
    const result = await window.IntMapOS.execute('view.zoom', { to });
    return { status: result.status, code: result.code, produced: result.produced };
  }, to);
  const cameraZoom = () => page.evaluate(() => window.IntMapGeoEngine.camera.getZoom());
  await page.waitForFunction(() => window.IntMapGeoEngine?.canDraw());
  await expect(status).toBeHidden();
  expect(await zoom(4)).toMatchObject({ status: 'completed' });
  await expect.poll(cameraZoom).toBeCloseTo(4, 1);
  await page.evaluate(async () => {
    const canvas = window.IntMapGeoEngine.render.canvas();
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const extension = gl.getExtension('WEBGL_lose_context');
    if (!extension) throw Error('Chromium did not provide WEBGL_lose_context');
    const lost = new Promise(resolve => canvas.addEventListener('webglcontextlost', resolve, { once: true }));
    window.__restoreMapContext = async () => {
      const restored = new Promise(resolve => canvas.addEventListener('webglcontextrestored', resolve, { once: true }));
      extension.restoreContext();
      await restored;
    };
    extension.loseContext();
    await lost;
    if (!gl.isContextLost()) throw Error('WebGL context did not become lost');
  });
  await expect(status).toBeVisible();
  const unavailable = await page.evaluate(async () => {
    const engine = window.IntMapGeoEngine;
    return { hasRenderer: engine.hasRenderer(), available: engine.render.available(),
      canDraw: engine.canDraw(), observable: engine.render.drawn({}).observable, frame: await engine.render.ticking() };
  });
  expect(unavailable).toEqual({ hasRenderer: true, available: false, canDraw: false, observable: false, frame: false });
  const previousZoom = await cameraZoom();
  expect(await zoom(5)).toEqual({ status: 'failed', code: 'unavailable', produced: [] });
  expect(await cameraZoom()).toBe(previousZoom);

  await expect(page.locator('#btn-account .acct-av')).toBeAttached({ timeout: 15_000 });
  await ask(panel, 'Which days does the ferry service operate?');
  await expect(panel.locator('.atl-r-head .atl-md').last()).toContainText(ANSWER, { timeout: 20_000 });

  expect(await page.evaluate(() => window.IntMapGeoEngine.render.diagnostics())).toMatchObject({ state: 'context_lost' });
  await page.evaluate(() => window.__restoreMapContext());
  await expect.poll(() => page.evaluate(() => window.IntMapGeoEngine.render.diagnostics().state)).toBe('ready');
  await page.waitForFunction(() => window.IntMapGeoEngine?.canDraw());
  await expect(status).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.IntMapGeoEngine.render.ticking(1500))).toBe(true);
  expect(await zoom(5)).toMatchObject({ status: 'completed' });
  await expect.poll(cameraZoom).toBeCloseTo(5, 1);
  expect(await page.evaluate(() => window.IntMapGeoEngine.render.ticking())).toBe(true);
  await expect(panel.locator('.atl-r-head .atl-md').last()).toContainText(ANSWER);
  expect(service.diag.pageErrors).toEqual([]);
});

test('a saved Atlas dashboard uses the same controls and dataset version after reload', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const { diag } = await fixture(page);
  await page.goto(appURL, { waitUntil: 'domcontentloaded' });
  await openAtlasTab(page);
  await page.waitForFunction(() => window.IntMapGeoEngine?.canDraw());
  const measure = 'Recorded gauge height';
  const savedRows = await page.evaluate(async (measure) => {
    await window.IntMapLazy.need('gisCore');
    const registry = window.IntMapData;
    // Exercise a dataset identifier at the board's supported limit.
    const id = registry.add({ id: 'gauge-observations'.padEnd(80, '-'), title: measure, features: [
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
  await openAtlasTab(page);
  await expect(answer.getByRole('heading', { name: 'Gauge observations' })).toBeVisible();
  await expect(answer.locator('blockquote')).toContainText('only to the surveyed area');
  await expect(answer.locator('.katex .mfrac')).toHaveCount(1);
  await expect(code).toHaveText(codeText);
  const wrap = answer.locator('.atl-codewrapbtn');
  await expect(async () => {
    await openAtlasTab(page);
    await expect(wrap).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 15000 });
  await wrap.click();
  await expect(wrap).toHaveAttribute('aria-pressed', 'true');
  await expect(answer.locator('.atl-codeblock')).toHaveClass(/wrap/);
  await expect(answer.locator('.atl-codecopy')).toBeVisible();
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
  const reopen = answer.getByRole('button', { name: 'Open the workspace' });
  await reopen.click();
  try {
    await expect(board.getByText('Recorded Alpha')).toBeVisible();
  } catch (error) {
    const opening = await reopen.evaluate((button, savedRows) => {
      const saved = button.closest('.atl-b')?.__atlSavedDatasets?.find(
        (item) => item.id === savedRows.id && item.version === savedRows.version);
      const registry = window.IntMapData;
      return {
        disabled: button.disabled,
        boardReady: window.IntMapLazy.ready('board'),
        boardFailure: window.IntMapLazy.downloadFailure('board'),
        currentVersion: registry.versionOf(savedRows.id),
        savedVersion: savedRows.version,
        archivedVersion: saved?.body ? registry.versionOf('atlas-saved-' + saved.body.id) : null,
        note: button.closest('.atl-ui-bd')?.querySelector('.atl-ctl-why')?.textContent,
        moduleRequests: performance.getEntriesByType('resource')
          .filter((entry) => /\/assets\/board-/.test(entry.name))
          .map((entry) => ({ start: entry.startTime, duration: entry.duration })),
      };
    }, savedRows, { timeout: 2000 }).catch((captureError) => ({ captureError: captureError.message }));
    await testInfo.attach('saved workspace opening', {
      body: JSON.stringify(opening, null, 2), contentType: 'application/json',
    });
    throw error;
  }
  await expect(board.getByText('New revision')).toHaveCount(0);
  await expect(board.locator('tr.sel')).toHaveCount(1);
  expect(diag.pageErrors).toEqual([]);
  await board.getByRole("button", { name: "Close" }).click();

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
