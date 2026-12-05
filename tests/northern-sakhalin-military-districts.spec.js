import { expect, test } from '@playwright/test';

test('Chronos renders the two Northern Sakhalin military districts within the occupation', async ({ page }, testInfo) => {
  test.setTimeout(150000);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.IntMapTimeAdmin1 && window.__imap?.isStyleLoaded());
  const move = async (day, center) => {
    const movedAt = await page.evaluate(({ day, center }) => {
      window.__imap.jumpTo({ center, zoom: 7.25, pitch: 0, bearing: 0 });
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
  const districtsAt = ([lng, lat], day) => page.evaluate(async ({ lng, lat, day }) => {
    const value = Number(day.replaceAll('-', ''));
    const rows = await window.IntMapTimeAdmin1.placeRecords(lng, lat);
    return rows.filter(row => row.file === 'data/hist-admin-districts.js' && row.s <= value && value < row.e)
      .map(row => ({ name: row.name, layer: row.tier, authorities: row.dates?.authorities }));
  }, { lng, lat, day });
  await move('1924-06-15', [142.54, 50.79]);
  const [west] = await districtsAt(aleksandrovsk, '1924-06-15');
  const [east] = await districtsAt(rykovskoye, '1924-06-15');
  expect(west).toMatchObject({ name: 'Aleksandrovsk Military Administration District', layer: 'a2' });
  expect(east).toMatchObject({ name: 'Rykovskoye Military Administration District', layer: 'a2' });
  expect(east.authorities.map(authority => authority.role)).toEqual(['administration', 'sovereignty']);
  const lines = await page.evaluate(() => {
    const map = window.__imap;
    const related = map.getStyle().layers.filter(layer => layer.source === 'imta2-gap-src').map(layer => layer.id);
    return map.queryRenderedFeatures(undefined, { layers: related }).length;
  });
  expect(lines).toBeGreaterThan(0);
  if (process.env.INTMAP_DISTRICT_EVIDENCE)
    await page.screenshot({ path: testInfo.outputPath('northern-sakhalin-1924-drawn.png') });
  await move('1925-04-14', [142.54, 50.79]);
  expect(await districtsAt(rykovskoye, '1925-04-14')).toEqual([]);
  expect(await districtsAt(aleksandrovsk, '1925-04-14')).toHaveLength(1);
  if (process.env.INTMAP_DISTRICT_EVIDENCE)
    await page.screenshot({ path: testInfo.outputPath('northern-sakhalin-1925-04-14-drawn.png') });
});
