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
  let calls = 0, workId;
  await context.route('**/functions/v1/ai-proxy', async route => {
    const body = route.request().postDataJSON() || {};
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
  return { diag, calls: () => calls, readWork: id => { workId = id; } };
}

async function openAtlasTab(page, afterPress) {
  await page.waitForFunction(() => typeof document.getElementById('btn-community')?.onclick === 'function');
  const panel = page.locator('#atlas-feed #atlas-panel');
  if (await panel.locator('.atl-in').isVisible()) return panel;
  await page.locator('#btn-community').click();
  afterPress?.();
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
  let panel;
  try { panel = await openAtlasTab(page, releaseAtlas); }
  finally { releaseAtlas(); }
  expect(await page.evaluate(() => ({
    hasWebGL: !!document.createElement('canvas').getContext('webgl2'),
    renderer: window.IntMapGeoEngine.render.available(),
    historicalNames: typeof window.IntMapHistPlaces?.records === 'function',
  }))).toEqual({ hasWebGL: false, renderer: false, historicalNames: true });
  await expect(panel.locator('.atl-map-status')).toBeVisible();
  await expect(page.locator('#btn-account .acct-av')).toBeAttached({ timeout: 15_000 });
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

  await page.evaluate(() => window.__restoreMapContext());
  await page.waitForFunction(() => window.IntMapGeoEngine?.canDraw());
  await expect(status).toBeHidden();
  expect(await zoom(5)).toMatchObject({ status: 'completed' });
  await expect.poll(cameraZoom).toBeCloseTo(5, 1);
  expect(await page.evaluate(() => window.IntMapGeoEngine.render.ticking())).toBe(true);
  await expect(panel.locator('.atl-r-head .atl-md').last()).toContainText(ANSWER);
  expect(service.diag.pageErrors).toEqual([]);
});
