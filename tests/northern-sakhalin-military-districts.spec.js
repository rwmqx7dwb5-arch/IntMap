import { expect, test } from '@playwright/test';
import { ptInPoly } from '../js/routing-ops.js';

test('Chronos renders the two Northern Sakhalin military districts within the occupation', async ({ page }, testInfo) => {
  test.setTimeout(150000);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.IntMapTimeAdmin1 && window.__imap?.isStyleLoaded());
  const move = async (day, center) => {
    const movedAt = await page.evaluate(({ day, center }) => {
      window.__imap.jumpTo({ center, zoom: 8.5, pitch: 0, bearing: 0 });
      window.IntMapTime.set(new Date(day + 'T12:00:00Z'), { source: 'manual-verify' });
      return window.IntMapTime.drawnState().movedAt;
    }, { day, center });
    await page.waitForFunction(({ day, movedAt }) => {
      const map = window.__imap;
      const layers = window.IntMapTime.drawnState().layers;
      const sources = ['imtb-src', 'imta-src', 'imta-gap-src', 'imta2-src', 'imta2-gap-src'];
      return ['borders', 'subdivisions:a1', 'subdivisions:a2'].every(key =>
        layers[key]?.at >= movedAt && layers[key].iso.slice(0, 10) === day) &&
        sources.every(id => map.getSource(id) && map.isSourceLoaded(id)) && map.areTilesLoaded();
    }, { day, movedAt }, { timeout: 60000 });
  };
  const rykovskoye = [142.7175, 50.71028];
  const aleksandrovsk = [142.163, 50.897];
  const districtsAt = async point => {
    const districts = await page.evaluate(() => (window.IntMapTimeAdmin1.deepFC()?.features || [])
      .filter(feature => feature.properties._ck?.startsWith('hist-admin-districts:')));
    return districts.filter(feature => ptInPoly(point, feature.geometry))
      .map(({ properties }) => ({ name: properties.NAME, layer: properties._tier, authorities: properties.dates?.authorities }));
  };
  await move('1924-06-15', [142.54, 50.79]);
  if (process.env.INTMAP_DISTRICT_EVIDENCE)
    await page.screenshot({ path: testInfo.outputPath('northern-sakhalin-1924-drawn.png') });

  const [west] = await districtsAt(aleksandrovsk);
  const [east] = await districtsAt(rykovskoye);
  expect(west).toMatchObject({ name: 'Aleksandrovsk Military Administration District', layer: 'a2' });
  expect(east).toMatchObject({ name: 'Rykovskoye Military Administration District', layer: 'a2' });
  expect(east.authorities.map(authority => authority.role)).toEqual(['administration', 'sovereignty']);

  const boundary = await page.evaluate(async () => {
    const map = window.__imap;
    const canvas = map.getCanvas();
    const layers = map.getStyle().layers.filter(layer => layer.source === 'imta2-gap-src').map(layer => layer.id);
    const data = await map.getSource('imta2-gap-src').getData();
    for (const feature of data.features) {
      const lines = feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
      for (const line of lines) for (const coordinate of line) {
        const { x, y } = map.project(coordinate);
        if (document.elementFromPoint(x, y) !== canvas) continue;
        if (map.queryRenderedFeatures([[x - 2, y - 2], [x + 2, y + 2]], { layers }).length) return { x, y };
      }
    }
    return null;
  });
  expect(boundary).not.toBeNull();
  await page.mouse.click(boundary.x, boundary.y);
  const provenance = page.locator('.bp-popup');
  await expect(provenance).toContainText('Administration');
  await expect(provenance).toContainText('Sovereignty');
  await expect(provenance).toContainText('Military Administration District');
  await expect(provenance).toContainText('Approximate historical map trace');
  if (process.env.INTMAP_DISTRICT_EVIDENCE)
    await page.screenshot({ path: testInfo.outputPath('northern-sakhalin-1924-source.png') });
  await provenance.locator('button.maplibregl-popup-close-button').click();

  await move('1925-04-14', [142.54, 50.79]);
  expect(await districtsAt(rykovskoye)).toEqual([]);
  expect(await districtsAt(aleksandrovsk)).toHaveLength(1);
  if (process.env.INTMAP_DISTRICT_EVIDENCE)
    await page.screenshot({ path: testInfo.outputPath('northern-sakhalin-1925-04-14-drawn.png') });
});
