import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { seededStorageState } from './helpers/session-seed.js';
import { installHermeticRouting } from './helpers/network.js';

test.use({ storageState: seededStorageState() });

test('a stopped job opens all 51 saved rows and draws the same sourced points', async ({ page, context }) => {
  await installHermeticRouting(context);
  // The app ships these ESM entry points under content hashes with minified export names.
  // Mount the production card source against the real page's bundled GIS and map.
  for (const name of ['atlas-jobs-client', 'atlas-job-core', 'safe-html']) {
    await page.route('**/job-card-test/' + name + '.js', route => route.fulfill({
      path: fileURLToPath(new URL('../js/' + name + '.js', import.meta.url)), contentType: 'text/javascript' }));
  }
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.IntMapLazy && window.GeoJSONUpload && window.__imap?.isStyleLoaded());
  await page.evaluate(async () => {
    const { jobFacts, mountJobCards } = await import('/job-card-test/atlas-jobs-client.js');
    const features = Array.from({ length: 51 }, (_, i) => ({ type: 'Feature', properties: { row: i }, geometry: { type: 'Point', coordinates: [139 + i / 1000, 35] } }));
    const sources = [{ url: 'https://example.org/points.geojson' }];
    const output = { id: 'job:test/selection', version: 'snapshot', count: 51, columns: ['row'], geometryTypes: ['Point'], sources: sources.map(s => s.url), stored: 'inline' };
    const facts = jobFacts({ id: 'test', status: 'failed' }, [{ task_id: 'selection', status: 'refused', code: 'cost_cap', contract: { goal: 'Selected places' }, result: { intermediate: true, sources, data: { output } } }]);
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;top:10px;left:10px;z-index:2147483647;background:white;color:black';
    const card = document.createElement('div');
    card.setAttribute('data-atl-job', 'test');
    host.append(card);
    document.body.append(host);
    const client = { get: async () => facts, output: async () => ({ ok: true, output, sources, features }) };
    mountJobCards(() => client, { L: en => en }, { root: host });
  });
  await page.getByRole('button', { name: 'Open table' }).click();
  const rows = page.locator('#gis-panel [data-ds] table tbody tr');
  await expect(rows).toHaveCount(51);
  await expect(rows.last()).toContainText('50');
  await page.getByRole('button', { name: 'Show on map' }).click();
  await expect.poll(() => page.evaluate(() => {
    const datasets = window.IntMapData.list().filter(ds => ds.provenance.output === 'job:test/selection');
    const drawn = datasets.length === 1 && window.GeoJSONUpload.find(datasets[0].id);
    const data = drawn && window.__imap.getSource(drawn.sid)?.serialize().data;
    return data ? { count: data.features.length, last: data.features.at(-1).properties.row, url: datasets[0].provenance.file } : null;
  })).toEqual({ count: 51, last: 50, url: 'https://example.org/points.geojson' });
});
