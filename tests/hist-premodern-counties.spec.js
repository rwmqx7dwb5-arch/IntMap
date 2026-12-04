import { test, expect } from './helpers/app.js';

test('the 1775 county layer gives a dated county and its two sources', async ({ app }) => {
  const { page } = app;
  await page.evaluate(() => {
    window.IntMapGeoEngine.camera.jumpTo({ center: [-63.0, 46.43], zoom: 8.1 });
    window.IntMapTime.setYear(1775, { source: 'test' });
  });
  await expect.poll(() => page.evaluate(() => {
    const map = window.__imap;
    if (!map.getLayer('imta2-gap-line') || !map.loaded() || !map.areTilesLoaded()) return [];
    if (!map.queryRenderedFeatures({ layers: ['imta2-gap-line'] }).length) return [];
    const data = window.IntMapTimeAdmin1.deepFC();
    return (data?.features || []).filter(f => f.properties._gap === 1).map(f => f.properties.NAME).sort();
  }), { timeout: 65_000 }).toEqual(['Kings County', 'Prince County', 'Queens County']);
  const point = await page.evaluate(() => {
    const map = window.__imap, canvas = map.getCanvas().getBoundingClientRect();
    const label = map.queryRenderedFeatures({ layers: ['imta2-lbl'] }).find(
      f => f.properties.NAME === 'Kings County' && f.properties._gap === 1 && f.geometry.type === 'Point',
    );
    if (!label) return null;
    const { x, y } = map.project(label.geometry.coordinates);
    return { x: x + canvas.left, y: y + canvas.top };
  });
  expect(point).toBeTruthy();
  await page.mouse.click(point.x, point.y);
  await page.getByText(/^(Where this boundary comes from|この区分の根拠)$/).click();
  const card = page.locator('.bp-popup').filter({ hasText: 'Kings County' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('link', { name: 'Government of Prince Edward Island — Lot Township Zones' })).toBeVisible();
  await expect(card.getByText(/1775 plan supplies the county memberships|郡の所属は1775年の原図/)).toBeVisible();

  await page.evaluate(() => window.IntMapTime.setYear(1776, { source: 'test' }));
  await expect.poll(() => page.evaluate(() => {
    const m = window.__imap;
    return window.IntMapTime.state().iso.startsWith('1776') && m.loaded() && m.areTilesLoaded() &&
      m.queryRenderedFeatures({ layers: ['imta2-gap-line'] }).length === 0 &&
      !window.IntMapTimeAdmin1.deepFC()?.features.some(f => f.properties._gap === 1);
  }), { timeout: 55_000 }).toBe(true);
});
