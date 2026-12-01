// Runs IntMap's own in-page QA harnesses from CI.
// Both are PURE (fixtures + deterministic math, no network, no AI, no auth), so they are
// safe to run hermetically. See docs/TESTING.md for the full classification of every
// IntMap*QA / *Test / *Audit / *Health entry point and why the others are not run here.
import { test, expect } from '@playwright/test';
import { installHermeticRouting } from './helpers/network.js';
import { seededStorageState } from './helpers/session-seed.js';

test.describe.configure({ mode: 'serial' });

let page;
const appURL = process.env.INTMAP_VERIFY_DISCOVERY_URL || '/';

test.beforeAll(async ({ browser }) => {
  /* (#R201) its own context, so it needs the session seed the config only gives the `page`
     fixture — without it this booted the slow way (#R186: 9,160 ms against 3,192 ms). */
  const context = await browser.newContext({ storageState: seededStorageState() });
  await installHermeticRouting(context, appURL === '/' ? [] : [new URL(appURL).hostname]);
  page = await context.newPage();
  await page.goto(appURL, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  /* ⚠ (#R224) THE ATLAS KERNEL IS ON DEMAND NOW — 658 kB that a session which never opens Atlas never
     downloads. So a spec that needs its globals has to reach for it the way a reader does, rather
     than waiting for something the boot no longer publishes. */
  await page.waitForFunction(() => !!window.IntMapAtlas, null, { timeout: 45_000 });
  await page.evaluate(() => window.IntMapAtlas.ensure());
  await page.waitForFunction(
    () => typeof window.IntMapAtlasQA !== 'undefined' && typeof window.IntMapRegionResolverTest !== 'undefined',
    null,
    { timeout: 45_000 },
  );
});

test.afterAll(async () => {
  await page?.context()?.close();
});

test('IntMapAtlasQA.run() — analysis/evidence/freshness harness passes', async () => {
  const res = await page.evaluate(() => window.IntMapAtlasQA.run());
  const failed = (res.results || []).filter((r) => !r.ok).map((r) => r.id);
  expect(failed, `failed sub-checks: ${failed.join(', ')}`).toHaveLength(0);
  expect(res.pass, `AtlasQA passed ${res.passed}/${res.total}`).toBe(true);
});

test('IntMapRegionResolverTest.run() — region-resolver geometry math passes', async () => {
  const res = await page.evaluate(() => window.IntMapRegionResolverTest.run());
  const failed = (res.results || []).filter((r) => !r.pass).map((r) => r.name);
  expect(failed, `failed cases: ${failed.join(', ')}`).toHaveLength(0);
  expect(res.ok, `RegionResolverTest passed ${res.pass}/${res.total}`).toBe(true);
});

test('IntMapUIAudit.run() — Atlas UI naming coverage runs and reports totals', async () => {
  // Not a strict pass/fail gate (coverage %, not a boolean), but exercising it in CI
  // catches a throw and confirms the UI is addressable. Informational thresholds only.
  const res = await page.evaluate(() => window.IntMapUIAudit.run());
  expect(res, 'UIAudit returned a report').toBeTruthy();
  expect(res.total, 'UIAudit counted interactive elements').toBeGreaterThan(0);
});

test('Atlas discovery finds the existing line ID and its edit preserves the course', async () => {
  await page.waitForFunction(() => (window.__imap?.getStyle()?.layers?.length ?? 0) > 0);
  const coordinates = [[-0.3, 51.6], [-0.2, 51.7], [-0.15, 51.72]];
  const outcome = await page.evaluate(async (points) => {
    const label = 'Site transect';
    await window.IntMapOS.execute('map.drawLine', { label, points, color: '#ff0000' }, { source: 'atlas', turnId: 1 });
    const drawn = window.IntMapObjects.list().find(object => object.name === label);
    const id = drawn?.id;
    const readLine = () => {
      const data = window.IntMapGeoEngine.layers.sourceData('nlq-line-src');
      const feature = data?.features?.find(feature => feature.properties?.name === label);
      return feature?.geometry?.coordinates ?? null;
    };
    const before = readLine();
    const discovery = await window.IntMapAtlasDebug.findCapabilities('Make the stroke you just drew blue.');
    const match = discovery.matches[0];
    const target = discovery.objectContext?.targets?.[0];
    if (match?.id === 'map.object' && target?.id) {
      await window.IntMapOS.execute(match.id, { op: 'set', id: target.id, color: '#0000ff' }, { source: 'atlas', turnId: 2 });
    }
    return { id, before, after: readLine(), color: window.IntMapObjects.getObj(id)?.color, match, target,
      author: drawn?.shape?.provenance?.author, semantic: discovery.semantic };
  }, coordinates);
  expect(outcome.before).toEqual(coordinates);
  expect(outcome.author).toBe('atlas');
  expect(outcome.target).toMatchObject({ id: outcome.id, kind: 'line' });
  expect(outcome.match).toMatchObject({ id: 'map.object', position: 1, rank: 1 });
  expect(outcome.semantic).toHaveProperty('state');
  expect(outcome.after).toEqual(coordinates);
  expect(outcome.color).toBe('#0000ff');
});
