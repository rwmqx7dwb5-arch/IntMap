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
const NOW = { light: { land: '#fafaf8', water: '#d4dadc' }, dark: { land: '#121212', water: '#384650' } };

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

/* the past-date base is CARTO's own published style on CARTO's vector tiles with its boundary layers left out — the picture Now shows */
test('once CARTO’s style has arrived the past base draws it, without any boundary layer', async () => {
  const style = (name) => ({
    sources: { protomaps: { type: 'vector', tiles: ['https://tiles.example/{z}/{x}/{y}.mvt'], minzoom: 0, maxzoom: 15 } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#0e0e0e' } },
      { id: 'water', type: 'fill', source: 'protomaps', 'source-layer': 'water', paint: { 'fill-color': '#2c353c' } },
      { id: 'road_minor_fill', type: 'line', source: 'protomaps', 'source-layer': 'roads', paint: { 'line-color': '#414758' } },
      { id: 'building-top', type: 'fill', source: 'protomaps', 'source-layer': 'buildings', paint: { 'fill-color': 'rgba(57,57,57,0.5)' } },
      { id: 'boundary_state', type: 'line', source: 'protomaps', 'source-layer': 'boundaries', paint: { 'line-color': '#676772' } },
      { id: 'place_town', type: 'symbol', source: 'protomaps', 'source-layer': 'places' },
    ],
  });
  let want = { active: true, sat: false, light: false };   /* the state the app holds NOW: the style arrives and the base re-reads it, not the arguments of the call that asked */
  const c = vm.createContext({ window: { cartoStyleJSON: async () => style(), cartoVectorTiles: () => ['https://tiles.example/{z}/{x}/{y}.mvt'], _applyBorders: () => B.apply(e, want) }, console });
  vm.runInContext(read('js/historical-basemap.js'), c);
  const B = c.window.IntMapHistoricalBasemap;
  const defs = [{ id: 'layer-dark-nl', type: 'raster', layout: { visibility: 'visible' } }];
  const sources = new Set(['ofm']);
  const e = { scene: { getStyle: () => ({ layers: defs }) }, layers: { hasSource: (s) => sources.has(s), addSource: (s) => sources.add(s), has: (id) => defs.some((d) => d.id === id), add: (d) => defs.push(d), setPaint: () => {}, setLayout: (id, k, v) => { defs.find((d) => d.id === id).layout[k] = v; } } };
  B.apply(e, want);
  await new Promise((r) => setTimeout(r, 20));   /* the style arrives, apply() runs again by itself */
  const carto = defs.filter((d) => d.id.startsWith('imhb-c-'));
  assert.deepEqual(carto.map((d) => d.id.replace('imhb-c-dark-', '')).sort(), ['background', 'building-top', 'road_minor_fill', 'water']);
  /* the dark raster is graded by the renderer (contrast / brightness-min / saturation); the vector layers carry the same grade in their colours, so Now and the past agree */
  const rgb = (s) => (/rgba?\((\d+),(\d+),(\d+)/.exec(s) || []).slice(1, 4).map(Number);
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const near = (a, b) => a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= 1);
  assert.ok(near(rgb(carto.find((d) => d.id.endsWith('-background')).paint['background-color']), hex(NOW.dark.land)), 'land is the colour Now shows');
  assert.ok(near(rgb(carto.find((d) => d.id.endsWith('-water')).paint['fill-color']), hex(NOW.dark.water)), 'sea is the colour Now shows');
  assert.match(carto.find((d) => d.id.endsWith('-building-top')).paint['fill-color'], /,0\.5\)$/, 'an alpha channel survives the grade');
  assert.ok(carto.every((d) => d['source-layer'] !== 'boundaries' && d.type !== 'symbol'));
  assert.ok(carto.every((d) => d.layout.visibility === 'visible'));
  assert.ok(defs.filter((d) => d.id.startsWith('imhb-') && !d.id.startsWith('imhb-c-')).every((d) => d.layout.visibility === 'none'), 'the flat fallback steps aside');
  want = { active: false, sat: false, light: false };
  B.apply(e, want);
  assert.ok(carto.every((d) => d.layout.visibility === 'none'), 'back at Now the CARTO raster is the base again');
});

/* the style arrives after the reader went back to Now: it must not draw a past base then */
test('a style that arrives after a return to Now draws nothing', async () => {
  const style = { sources: { p: { type: 'vector', tiles: ['x'] } }, layers: [{ id: 'water', type: 'fill', source: 'p', 'source-layer': 'water', paint: { 'fill-color': '#2c353c' } }] };
  let release; const gate = new Promise((r) => { release = r; });
  let want = { active: true, sat: false, light: false };
  const c = vm.createContext({ window: { cartoStyleJSON: () => gate.then(() => style), cartoVectorTiles: () => ['x'], _applyBorders: () => B.apply(e, want) }, console });
  vm.runInContext(read('js/historical-basemap.js'), c);
  const B = c.window.IntMapHistoricalBasemap;
  const defs = [{ id: 'layer-dark-nl', type: 'raster', layout: { visibility: 'visible' } }];
  const sources = new Set(['ofm']);
  const e = { scene: { getStyle: () => ({ layers: defs }) }, layers: { hasSource: (s) => sources.has(s), addSource: (s) => sources.add(s), has: (id) => defs.some((d) => d.id === id), add: (d) => defs.push(d), setPaint: () => {}, setLayout: (id, k, v) => { const d = defs.find((x) => x.id === id); if (d) d.layout = { ...d.layout, [k]: v }; }, remove: () => {} } };
  B.apply(e, want);
  want = { active: false, sat: false, light: false };
  B.apply(e, want);
  release(); await new Promise((r) => setTimeout(r, 20));
  assert.ok(defs.filter((d) => d.id.startsWith('imhb-c-')).every((d) => d.layout.visibility === 'none'));
});
