/* ============================================================================
 *  R388 — World railways: the ONE claim that must hold on every push.
 *
 *  Over Iberia the layer draws BOTH 1668 mm and 1435 mm. That one sentence is the whole round: the
 *  layer this replaced could not have drawn it, because its gauge was a lookup on a country code —
 *  `_rail_convert.py` found which country a line's MIDPOINT fell in and painted the whole line with
 *  that country's "predominant gauge". Spain's entry was 1668, so the entire Spanish high-speed
 *  network — which is standard gauge, and which OpenStreetMap states as 1435 mm on 169 ways — was
 *  painted Iberian broad gauge, under a legend that said «by gauge».
 *
 *  ⚠ WHY ONLY THIS ONE, AND WHY IT IS CHEAP. scripts/tiers.mjs puts the CURRENT ROUND's
 *  `rNNN.spec.js` in front of every push whatever it costs, and scripts/test-budget.mjs holds that
 *  gate to 50 s across six files. So the expensive half of this round — the click-through card, the
 *  colour-axis switch, the legend — is in tests/r388-detail.spec.js, whose name the «r + digits»
 *  rule does not pull into the gate. Same split as #R337's r337 / r337-atlas.
 *
 *  ⚠ AND NOTHING HERE TOUCHES THE NETWORK. The claim is served entirely from data/railways/, built
 *  offline by scripts/rail/*. Overpass is a build-time dependency, never a runtime one — a gate
 *  that goes red because a mirror had a bad afternoon is a gate people learn to ignore (#R341).
 * ==========================================================================*/
import { test, expect } from './helpers/app.js';
import { railLayerOn } from './helpers/rail.js';

test('R388 Iberian gauges and the lifetime of the railway data in two maps', async ({ app }) => {
  const page = app.page;
  await railLayerOn(page);

  /* ⚠ ASK THE DATA, NOT THE PIXELS. The claim is about what the layer HOLDS for Iberia; whether a
     1435 mm line happens to be under the cursor at this window size is a different question and a
     flaky one. #R352 measured two separate false "still broken" reports from a harness that clicked
     where it believed a feature was. */
  const iberia = await page.evaluate(() => {
    const fc = window.IntMapRailways.world();
    const feats = fc ? fc.features : [];
    const g = new Set();
    let stated = 0;
    for (const f of feats) {
      if (f.properties.g == null) continue;
      if (!f.geometry.coordinates.some((p) => p[1] >= 36 && p[1] <= 44 && p[0] >= -10 && p[0] <= 3)) continue;
      g.add(f.properties.g); stated++;
    }
    return { gauges: [...g].sort((a, b) => a - b), stated, total: feats.length };
  });
  expect(iberia.total).toBeGreaterThan(20000);
  expect(iberia.stated).toBeGreaterThan(100);
  expect(iberia.gauges).toContain(1668);
  /* the whole point */
  expect(iberia.gauges).toContain(1435);

  /* Keep this decoded world file in a comparison while the main map releases it. */
  await page.evaluate(() => window.IntMapCompare.open());
  await page.locator('#cmp-layers-sel').selectOption('rail');
  const comparisonDrawn = () => page.waitForFunction(() =>
    window.IntMapCompare._map().layers.hasSource('cmp-rail'));
  await comparisonDrawn();
  await page.evaluate(() => {
    const cb = document.getElementById('beta-dl-rail');
    cb.checked = false;
    cb.dispatchEvent(new Event('change', {bubbles: true}));
  });
  await page.waitForFunction(() => window.IntMapRailways.count() === 0 &&
    !window.IntMapGeoEngine.layers.hasSource('rail-src'));
  expect(await page.evaluate(() => window.IntMapCompare._map().layers.hasSource('cmp-rail'))).toBe(true);
  await page.evaluate(() => window.IntMapCompare.close());
  expect(await page.evaluate(() => window.IntMapCompare._map().layers.hasSource('cmp-rail'))).toBe(false);
  await page.evaluate(() => window.IntMapCompare.open());
  await comparisonDrawn();
  await page.locator('#cmp-layers-sel').selectOption('pharma');
  await page.waitForFunction(() => window.IntMapCompare._map().layers.hasSource('cmp-ph'));
  expect(await page.evaluate(() => window.IntMapCompare._map().layers.hasSource('cmp-rail'))).toBe(false);
  await page.evaluate(() => window.IntMapCompare.close());
  expect(await page.evaluate(() => window.IntMapCompare._map().layers.hasSource('cmp-ph'))).toBe(false);

  // A turn can inspect any registered layer, then explicitly keep it on the final map.
  const use = await page.evaluate(async () => {
    await window.IntMapLazy.need('atlasConsole');
    const os = window.IntMapOS, ledger = os.stateLedger();
    const cb = document.getElementById('beta-dl-pharma');
    const outcomes = [];
    for (const promote of [false, true]) {
      const turnId = promote ? 302 : 301;
      ledger.beginTurn(turnId, 'Inspect the manufacturing layer');
      const toggle = (temporary) => os.execute('layers.toggle',
        { name: cb.id, on: true, temporary }, { source: 'atlas', turnId });
      const inspected = await toggle(true);
      const saved = () => (JSON.parse(localStorage.getItem('intmap_session2') || '{}').layers || []).includes(cb.id);
      const during = cb.checked, savedDuring = saved();
      const kept = promote ? await toggle(false) : null;
      ledger.endTurn(turnId, {});
      outcomes.push([inspected.status, during, savedDuring, kept?.status ?? null, cb.checked, saved()]);
    }
    return outcomes;
  });
  expect(use).toEqual([['completed', true, false, null, false, false], ['completed', true, false, 'completed', true, true]]);
  // Reload while inspection is still running. The promoted layer witnesses that restoration ran.
  const scratch = await page.evaluate(async () => {
    const os=window.IntMapOS;
    os.stateLedger().beginTurn(303, 'Inspect the network without adding it to the map');
    const result=await os.execute('layers.toggle', {name:'beta-dl-rail',on:true,temporary:true}, {source:'atlas',turnId:303});
    const saved=JSON.parse(localStorage.getItem('intmap_session2')||'{}').layers||[];
    return [result.status,document.getElementById('beta-dl-rail').checked,saved.includes('beta-dl-rail'),window.IntMapBookmark.link().includes('beta-dl-rail')];
  });
  expect(scratch).toEqual(['completed',true,false,false]);
  await page.reload();
  await expect(page.locator('#beta-dl-pharma')).toBeChecked();
  await expect(page.locator('#beta-dl-rail')).not.toBeChecked();
});
