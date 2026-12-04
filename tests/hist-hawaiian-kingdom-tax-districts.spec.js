import { test, expect } from './helpers/app.js';

test('Chronos draws the joint Hawaiian tax district and links to its law', async ({ app }) => {
  const { page } = app;
  await page.evaluate(() => {
    window.IntMapGeoEngine.camera.jumpTo({ center: [-155.43, 19.65], zoom: 8.25 });
    window.IntMapTime.setYear(1847, { source: 'test' });
  });
  const taxDistrictPixel = () => page.evaluate(() => {
    const map = window.__imap;
    const state = window.IntMapTime.drawnState();
    if (state.layers['subdivisions:a2']?.iso !== '1847-06-15' || !map.loaded() || !map.areTilesLoaded()) return null;
    if (!map.getLayer('imta2-gap-line') || !map.queryRenderedFeatures({ layers: ['imta2-gap-line'] }).length) return null;
    const label = map.queryRenderedFeatures({ layers: ['imta2-lbl'] }).find(
      f => f.properties.NAME === 'Hilo and Puna' && f.properties._gap === 1 && f.geometry.type === 'Point',
    );
    if (!label) return null;
    const { left, top } = map.getCanvas().getBoundingClientRect();
    const { x, y } = map.project(label.geometry.coordinates);
    return { x: x + left, y: y + top };
  });
  await expect.poll(taxDistrictPixel, { timeout: 65_000 }).toBeTruthy();
  const pixel = await taxDistrictPixel();
  await page.mouse.click(pixel.x, pixel.y);
  await page.getByText(/^(Where this boundary comes from|この区分の根拠)$/).click();
  const card = page.locator('.bp-popup').filter({ hasText: 'Hilo and Puna' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('link', { name: 'Kamehameha III’s Organic Act, Part III, chapter II, §II' })).toBeVisible();
  await expect(card.getByText(/1847 tax ledger confirms the joint Hilo and Puna district|ヒロとプナの合同区は1847年の徴税台帳/)).toBeVisible();

  await page.evaluate(() => window.IntMapTime.setYear(1848, { source: 'test' }));
  await expect.poll(() => page.evaluate(() => {
    const map = window.__imap;
    if (window.IntMapTime.drawnState().layers['subdivisions:a2']?.iso !== '1848-06-15' ||
        !map.loaded() || !map.areTilesLoaded()) return false;
    return !window.IntMapTimeAdmin1.deepFC()?.features.some(f => f.properties.NAME === 'Hilo and Puna' && f.properties._gap === 1);
  }), { timeout: 55_000 }).toBe(true);
});
