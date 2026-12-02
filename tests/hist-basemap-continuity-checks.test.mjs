/* A past date must look like Now: same land/sea colours, and the base map's roads/rails are drawn (carried), not held.
   (hist-basemap-continuity) — the measured CARTO colours are the single source: js/historical-basemap.js `palette`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ctx = vm.createContext({ window: {}, console });
vm.runInContext(read('js/historical-basemap.js'), ctx);
const base = ctx.window.IntMapHistoricalBasemap;

/* what the CARTO raster paints on Now (fetched and counted 2026-12-02: the two dominant pixel colours of light_nolabels / dark_nolabels) */
const NOW = { light: { land: '#fafaf8', water: '#d4dadc' }, dark: { land: '#0e0e0e', water: '#2c353c' } };

test('a past date paints the same land and sea colours as Now, in both themes', () => {
  for (const theme of ['light', 'dark']) {
    const defs = base.definitions(theme === 'light');
    const paint = (id, k) => defs.find((d) => d.id === id).paint[k];
    assert.equal(paint('imhb-ground', 'background-color'), NOW[theme].land, theme);
    assert.equal(paint('imhb-water', 'fill-color'), NOW[theme].water, theme);
    assert.equal(paint('imhb-rivers', 'line-color'), NOW[theme].water, theme);
    /* nothing else is painted: any extra fill would make 2023 and 1900 differ from Now */
    assert.equal(defs.map((d) => d.id).join(), 'imhb-ground,imhb-water,imhb-rivers');
  }
});

/* the rule is year-independent: sample the whole clock range, ancient to last week, not a favourite year */
const YEARS = [-10000, -3000, -500, 0, 500, 1000, 1492, 1648, 1800, 1871, 1900, 1914, 1945, 1991, 2000, 2019, 2023, 2026];
const BASE_ROWS = ['cb-roads', 'cb-rail2', 'cb-coast', 'cb-geolabels', 'cb-poi'];

test('the base map’s roads, rails, coasts and names are drawn on every past year, and named as carried', async () => {
  const { verdict, explain, withholds } = await import('../js/layer-time.js');
  const { TIME } = await import('../js/layer-time-decl.js');
  const now = Date.UTC(2026, 11, 2);
  for (const y of YEARS) {
    const when = Date.UTC(2000, 0, 1) + (y - 2000) * 365.2425 * 86400000;
    for (const id of BASE_ROWS) {
      const v = verdict(TIME[id], { when, live: false, now });
      assert.equal(v.status, 'carried', id + ' ' + y);
      assert.equal(withholds(TIME[id], v), false, id + ' ' + y);
      const m = explain(TIME[id], v, { when, live: false });
      assert.ok(m.en && m.jp, id);
    }
  }
});

test('the past-date base is the same whatever the year: the definitions take no year, and apply() paints identical colours', () => {
  assert.equal(base.definitions.length, 1);
  const paints = [];
  for (const light of [true, false]) {
    const e = { defs: [], scene: { getStyle: () => ({ layers: [{ id: 'layer-dark-nl' }] }) }, layers: { hasSource: () => true, has: (id) => e.defs.some((d) => d.id === id), add: (d) => e.defs.push(d), setPaint: () => {}, setLayout: () => {} } };
    base.apply(e, { active: true, sat: false, light, labels: false });
    paints.push(e.defs.map((d) => d.id + JSON.stringify(d.paint)).join('|'));
    assert.equal(e.defs.map((d) => d.paint['background-color'] || d.paint['fill-color']).filter(Boolean)[0], NOW[light ? 'light' : 'dark'].land);
  }
  assert.notEqual(paints[0], paints[1]);
});
