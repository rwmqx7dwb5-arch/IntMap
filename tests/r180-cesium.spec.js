// (#R180) THE SECOND ENGINE, IN A REAL BROWSER.
//
// 「デフォルトはこれまで通りMapLibreだが、設定から選択すれば、Cesiumも選べるように。」
//
// Everything here is measured against the built site with the setting actually switched, not
// asserted from the source — #R179's own note is that a reference count of 0 was true about
// what it counted and false about the app, and the same trap is open here: an adapter can
// implement every method name and draw nothing. So these ask the SCENE what it has.
//
// The MapLibre half matters just as much and is asserted first: the default session must not
// be able to tell that a second engine exists.
import { test, expect } from './helpers/app.js';
import { bootEngine } from './helpers/engine.js';

const BOOT = { timeout: 90_000 };
/* (#R201) ONE page load, not two — tests/helpers/engine.js seeds the stored choice before the
   first script runs, and only if nothing has written it, so "switch back to MapLibre" still wins. */
const asCesium = (page) => bootEngine(page, 'cesium', BOOT);

/* (suite-time-room) FOUR OF THESE ASK ABOUT THE SCENE, NOT ABOUT THE BOOT, and now share ONE Cesium
   page per worker (tests/helpers/app.js, `appEngine: 'cesium'`, booted in one load and only once
   IntMapGeoEngine.id() IS 'cesium', and put back to the view its boot showed before each test) instead
   of booting one each: ④ ⑥ ⑥b ⑦. The others keep their own page because their subject is a boot:
   ⓪ the default session, ① the boot style and its errors, ② the drawing surface at deviceScaleFactor 2
   (a per-test context option), ③ the startup camera, ⑧ switching back — and ⑤, which was moved and
   MEASURED red on the shared page (0 entities where a fresh page decodes hundreds); the cause was not
   isolated, so that claim stays on its own boot. The Cesium pool runs at one worker on CI, so the
   shared page is also one boot in wall clock. */
test.use({ appEngine: 'cesium' });

/* ── ⓪ THE DEFAULT IS UNTOUCHED ───────────────────────────────────────────────────────────
   The most important test in the file. MapLibre stays the default, and a default session must
   transfer none of the second engine — not the 4.8 MB chunk, not its Workers, not its Assets. */
test('R180 ⓪: a default session runs MapLibre and downloads nothing of Cesium', async ({ page }) => {
  const urls = [];
  page.on('request', (r) => urls.push(r.url()));
  await page.goto('/?rafshim=1');
  await page.waitForFunction(() => !!window.__imap, null, BOOT);
  await page.waitForTimeout(2500);
  const id = await page.evaluate(() => window.IntMapGeoEngine.id());
  expect(id).toBe('maplibre');
  const cesiumish = urls.filter((u) => /\/cesium[/-]|cesium\.js|Cesium\//i.test(u));
  expect(cesiumish, 'a MapLibre session must not fetch one byte of the second engine').toEqual([]);
  /* and the choice is readable, so the Settings panel is not guessing */
  const sel = await page.evaluate(() => ({
    choice: window.IntMapEngineSelect.choice(),
    active: window.IntMapEngineSelect.active(),
    pending: typeof window.IntMapEnginePending,
  }));
  expect(sel.choice).toBe('maplibre');
  expect(sel.active).toBe('maplibre');
  expect(sel.pending, 'with the default there is no promise in the boot path at all').toBe('undefined');
});

/* ── ① IT STARTS, AND IT IS REALLY CESIUM ─────────────────────────────────────────────── */
test('R180 ①: selecting Cesium boots the app on Cesium with the whole boot style built', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await asCesium(page);
  const got = await page.evaluate(() => {
    const E = window.IntMapGeoEngine, v = window.__imap, s = v._scene;
    let vec = 0, ents = 0;
    for (let i = 0; i < v._dsColl.length; i++) { const d = v._dsColl.get(i); vec++; ents += d.entities.values.length; }
    return {
      id: E.id(), caps: E.capabilities().engine,
      sources: Object.keys(E.scene.getStyle().sources || {}).length,
      imagery: s.imageryLayers.length, vectorLayers: vec, entities: ents,
      ready: E.ready(), canDraw: E.canDraw(), hasRenderer: E.hasRenderer(),
      failure: window.IntMapEngineSelect.failure(),
      appErrors: (window.__imErrors || []).map((e) => e.msg).slice(0, 3),
    };
  });
  expect(got.failure, 'Cesium must have started, not fallen back').toBe(null);
  expect(got.id).toBe('cesium');
  expect(got.caps).toBe('cesium');
  expect(got.hasRenderer).toBe(true);
  expect(got.canDraw).toBe(true);
  /* the boot style has 20 layers over 8 sources, and the app adds a great many more; these
     bounds are deliberately loose — the claim is "it built the style", not an exact census.
     ── WHAT THIS TEST MUST NOT ASSERT ────────────────────────────────────────────────────
     The first version also required `entities > 100`, and that is a claim about the app's
     DATA PIPELINE, not about the engine: an entity exists once a source's GeoJSON has been
     fetched. It passed on a developer machine and failed on CI, where the app's own upstreams
     answer 429 and the CORS proxy is refused — measured in the failing run. So the engine
     claim stops at "the layers were created": that a DataSource carries features is proved by
     ④, which supplies its own data, and by ⑤, which decodes real vector tiles. Asserting
     someone else's uptime here would make this test a weather report. */
  expect(got.sources, 'the app\'s sources were accepted').toBeGreaterThan(15);
  expect(got.imagery, 'raster layers became Cesium ImageryLayers').toBeGreaterThanOrEqual(6);
  expect(got.vectorLayers, 'and vector layers became DataSources').toBeGreaterThan(20);
  expect(errors, 'no uncaught exception').toEqual([]);
  /* likewise: window.__imErrors collects unhandled rejections, and a blocked upstream fetch is
     one. Only the engine's own faults belong here. */
  const mine = (got.appErrors || []).filter((m) => !/fetch|network|CORS|Failed to load|429|503|ERR_/i.test(m));
  expect(mine, 'no error from the engine itself').toEqual([]);
});

/* ── ② THE CANVAS AND ITS RESOLUTION ──────────────────────────────────────────────────────
   Two defects found by measuring: Cesium's own default sizes the drawing buffer in CSS pixels
   (the half-resolution defect #R178/#R179 fixed twice already, arriving through a third door),
   and without the widget CSS the canvas stays at the HTML default of 300×150. The second is
   not cosmetic — the engine derives the ZOOM from the canvas height, so a wrong canvas is a
   wrong camera. */
test.describe('R180 ②: the drawing surface', () => {
  test.use({ deviceScaleFactor: 2 });
  test('the canvas fills its container and renders at devicePixelRatio', async ({ page }) => {
    await asCesium(page);
    const got = await page.evaluate(() => {
      const v = window.__imap, c = v.getContainer(), cv = v.getCanvas();
      return { dpr: window.devicePixelRatio, cw: c.clientWidth, ch: c.clientHeight,
               cssW: cv.clientWidth, cssH: cv.clientHeight, bufW: cv.width, bufH: cv.height };
    });
    expect(got.dpr).toBe(2);
    expect(got.cw).toBeGreaterThan(200);
    expect(got.cssW, 'the canvas fills the container — 300×150 is the bug').toBe(got.cw);
    expect(got.cssH).toBe(got.ch);
    expect(got.bufW, 'and carries devicePixelRatio pixels, not CSS pixels').toBe(got.cssW * 2);
    expect(got.bufH).toBe(got.cssH * 2);
  });
});

/* ── ③ THE CAMERA AGREES WITH MAPLIBRE ────────────────────────────────────────────────────
   The two engines have incompatible camera models — MapLibre's is (centre, zoom, pitch,
   bearing) over a Mercator world in pixels, Cesium's is a position and an orientation in ECEF
   metres — so "the same view after switching" is a claim that has to be measured, not assumed.
   The anchor is #R178's own figure for MapLibre at the app's startup view. */
test('R180 ③: the startup view puts the eye where MapLibre puts it, and the round trip is exact', async ({ page }) => {
  await asCesium(page);
  const boot = await page.evaluate(() => {
    const E = window.IntMapGeoEngine;
    const cv = document.querySelector('#map canvas');
    return { z: E.camera.getZoom(), c: E.camera.getCenter(), eye: E.camera.eye(),
             /* ⚠ (#R700) THE CANVAS HEIGHT IS HALF OF THE ANSWER — see below */
             canvasH: cv ? cv.clientHeight : null };
  });
  expect(boot.z, 'the app boots at zoom 1.7').toBeCloseTo(1.7, 3);
  /* ⚠ (#R203) THE LONGITUDE IS NOT A LITERAL ANY MORE, AND PINNING IT AS ONE IS WHAT BROKE THIS.
     js/opening-view.js opens on the daylit hemisphere — the sub-solar longitude whenever the Sun is
     under 12° over 10°E — so the boot centre now depends on the clock, and it moves 0.25° a MINUTE.
     A test cannot re-derive it after the fact (the boot itself takes seconds). What this test is
     about is that CESIUM PUTS THE EYE WHERE MapLibre PUTS IT, so it reads the centre the app
     decided and checks Cesium honoured it — the same rule as #R202's altitude floor: read the
     number from the app, never write it down a second time. */
  const want = await page.evaluate(() => window.__imOpeningCentre);
  expect(Array.isArray(want), 'the app publishes the centre it opened at').toBe(true);
  expect(boot.c.lng, 'Cesium boots at the centre the app chose').toBeCloseTo(want[0], 4);
  expect(boot.c.lat).toBeCloseTo(want[1], 4);
  expect(want[1], 'and the opening latitude is still 20').toBeCloseTo(20, 4);
  /* ══ ⚠⚠⚠ (#R700) 24,422 km IS NOT A CONSTANT — IT IS A HEIGHT TIMES A CANVAS ═══════════════
     #R178 measured MapLibre's eye at globe z1.7 as 24,422 km, and this line pinned that number.
     But the eye distance is (metres per screen pixel) × (canvas height): js/cesium-engine.js's
     `rangeFor` multiplies by `_c2cPx()`, which is `0.5/tan(fovy/2) × canvasHeight`. #R178's
     figure was measured when `#map` filled the 720 px test viewport; #R485 put `#map-credit`
     into the flow and `#map` became 697 px, so the SAME correct camera answered 23,641,606 m
     and this assertion reported a bug that did not exist — measured to the last digit, and
     identically in CI and here.
     ⚠ So the anchor is stated PER CANVAS PIXEL and multiplied by the canvas this run really has.
     · observation: #R178, MapLibre's eye at z1.7 / lat 20 with a 720 px map canvas → 24,422 km
     · expires: if the boot zoom or latitude changes — both are asserted just above, so a change
       to either fails there first rather than silently re-scaling this one
     · canonical: the proportionality itself is js/cesium-engine.js (`rangeFor` × `_c2cPx`)
     1 % is still a generous band for a number with six significant figures of agreement. */
  const ML_ALT_PER_CANVAS_PX = 24_422_000 / 720;
  expect(boot.canvasH, 'the run has a real canvas to scale by').toBeGreaterThan(100);
  const wantAlt = ML_ALT_PER_CANVAS_PX * boot.canvasH;
  expect(boot.eye.alt, 'Cesium puts the eye where MapLibre would, for THIS canvas')
    .toBeGreaterThan(wantAlt * 0.99);
  expect(boot.eye.alt).toBeLessThan(wantAlt * 1.01);

  /* …and a single jumpTo round-trips exactly, across the bands and past the horizon-adjacent
     pitches. The look-at point sits ON the terrain, so the engine re-asserts the camera when
     the ground under it arrives (_settle); without that a mountain lands kilometres out. */
  const rounds = await page.evaluate(async () => {
    const E = window.IntMapGeoEngine;
    const out = [];
    for (const t of [[2.35, 48.86, 4, 0, 0], [139.69, 35.68, 9, 55, 30], [-122.4, 37.8, 14, 60, 215]]) {
      E.camera.jumpTo({ center: [t[0], t[1]], zoom: t[2], pitch: t[3], bearing: t[4] });
      await new Promise((r) => setTimeout(r, 3500));
      const c = E.camera.getCenter();
      out.push({
        z: t[2], p: t[3],
        dM: Math.hypot((c.lng - t[0]) * 111320 * Math.cos(t[1] * Math.PI / 180), (c.lat - t[1]) * 110574),
        dZ: E.camera.getZoom() - t[2],
        dP: E.camera.getPitch() - t[3],
      });
    }
    return out;
  });
  for (const r of rounds) {
    expect(Math.abs(r.dM), `centre at z${r.z}/pitch${r.p}`).toBeLessThan(60);
    expect(Math.abs(r.dZ), `zoom at z${r.z}/pitch${r.p}`).toBeLessThan(0.02);
    expect(Math.abs(r.dP), `pitch at z${r.z}/pitch${r.p}`).toBeLessThan(0.5);
  }
});

/* ── ④ THE STYLE LANGUAGE, INTERPRETED INTO A REAL SCENE ─────────────────────────────────
   The Node checks prove the evaluator; this proves the evaluator is WIRED — that a layer added
   through the contract with an expression paint really produces a Cesium primitive carrying
   the value the expression computes. */
test('R180 ④: a layer added through the contract draws, with its expressions evaluated', async ({ app }) => {
  const page = app.page;   /* the worker's booted page (tests/helpers/app.js) — reset to the view its boot showed before this test */
  const got = await page.evaluate(async () => {
    const E = window.IntMapGeoEngine, v = window.__imap;
    E.layers.addSource('r180', { type: 'geojson', data: { type: 'FeatureCollection', features: [
      { type: 'Feature', id: 1, properties: { kind: 'a', n: 7 }, geometry: { type: 'Point', coordinates: [139.69, 35.68] } },
      { type: 'Feature', id: 2, properties: { kind: 'b' }, geometry: { type: 'Polygon', coordinates: [[[2, 48], [3, 48], [3, 49], [2, 49], [2, 48]]] } },
    ] } });
    E.layers.add({ id: 'r180-pt', type: 'circle', source: 'r180', filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'n'], 0, 4, 10, 18],
               'circle-color': ['case', ['==', ['get', 'kind'], 'a'], '#ff3b30', '#0a84ff'] } });
    E.layers.add({ id: 'r180-fill', type: 'fill', source: 'r180', filter: ['==', '$type', 'Polygon'],
      paint: { 'fill-color': '#30a46c', 'fill-opacity': 0.5 } });
    /* DataSourceCollection.add is asynchronous — a probe that reads immediately sees nothing */
    await new Promise((r) => setTimeout(r, 800));
    const gv = (x) => (x && x.getValue ? x.getValue() : x);
    const ds = (id) => { const rec = v._layerById.get(id); return rec && rec.ds; };
    const pt = ds('r180-pt').entities.values, fl = ds('r180-fill').entities.values;
    const before = { n: pt.length, size: gv(pt[0].point.pixelSize), col: gv(pt[0].point.color).toCssHexString() };
    E.layers.setPaint('r180-fill', 'fill-color', '#ff00ff');
    await new Promise((r) => setTimeout(r, 400));
    const after = gv(ds('r180-fill').entities.values[0].polygon.material.color).toCssHexString();
    E.layers.setVisible('r180-fill', false);
    const hidden = E.layers.isVisible('r180-fill');
    /* pick where the feature actually IS. The camera is still at the boot view, so the screen
       centre is the middle of the Atlantic — the first draft of this test asked there and
       reported "not pickable" about a point 9,000 km away. */
    E.camera.jumpTo({ center: [139.69, 35.68], zoom: 10, pitch: 0, bearing: 0 });
    await new Promise((r) => setTimeout(r, 1200));
    const at = E.coords.project({ lng: 139.69, lat: 35.68 });
    const picked = E.coords.queryRenderedFeatures([at.x, at.y]).map((f) => f.layer.id);
    return { before, fillCount: fl.length, after, hidden, picked, has: E.layers.has('r180-pt') };
  });
  expect(got.has).toBe(true);
  expect(got.before.n, 'the geometry-type filter kept only the Point').toBe(1);
  /* n=7 through interpolate(0→4, 10→18) is 13.8, and a circle-radius is a RADIUS */
  expect(got.before.size).toBeCloseTo(27.6, 4);
  expect(got.before.col, 'the case/== on a property chose the right branch').toBe('#ff3b30');
  expect(got.fillCount, 'the legacy $type filter kept only the Polygon').toBe(1);
  expect(got.after, 'setPaint re-resolves, and fill-opacity 0.5 is carried into the alpha').toBe('#ff00ff80');
  expect(got.hidden).toBe(false);
  expect(got.picked, 'and the drawn feature is pickable — queryRenderedFeatures answers').toContain('r180-pt');
});

/* ── ⑤ VECTOR TILES ───────────────────────────────────────────────────────────────────────
   The coverage bar chosen for this round was full parity INCLUDING vector tiles — the six
   `type:'vector'` sources (OpenFreeMap place labels, the languages tileset, the DEM contours,
   two Open-Meteo tilesets). Cesium has no vector-tile pipeline; this is the one built for it. */
test('R180 ⑤: an MVT source decodes and its features reach the scene', async ({ page }) => {
  test.setTimeout(150000);   /* a Cesium boot plus a whole tile pyramid does not fit the default */
  await asCesium(page);
  const got = await page.evaluate(async () => {
    const E = window.IntMapGeoEngine, v = window.__imap;
    E.camera.jumpTo({ center: [10, 20], zoom: 3, pitch: 0, bearing: 0 });
    /* the OpenFreeMap tileset the place-label layer uses; give the pyramid time to fetch.
       (#R185) ⚠ "some entities exist" is not "the tiles have arrived". The first tiles to decode
       are wherever the queue reached, and the declutter pass that runs with them can legitimately
       hide every one of them — measured on a partial set: 117 entities, 0 shown, while the settled
       set is 669 entities with 45 shown. The source itself knows when it is done, so ask it. */
    /* ⚠ AND THE WAIT MUST NOT OUTLAST THE TEST. The first version of this loop ran 60 x 500 ms —
       thirty seconds inside one page.evaluate, against a 60 s test budget that also has to cover
       the Cesium boot. It passed locally and timed out on all three CI attempts. Wait for the STATE
       THIS TEST ASSERTS, with the settled tileset as the fallback, and cap it well inside the
       budget. */
    const gvw = (x) => (x && x.getValue ? x.getValue() : x);
    for (let i = 0; i < 36; i++) {
      const rec = v._layerById.get('ofm-country');
      const ds = rec && rec.ds;
      const n = ds ? ds.entities.values.length : 0;
      if (n > 50) {
        const shown = ds.entities.values.filter((e) => e.label && gvw(e.label.show) === true).length;
        if (shown > 0) break;
        const st = (() => { try { return v._sources.get(rec.def.source).vt.stats(); } catch (_) { return null; } })();
        if (st && st.pending === 0) break;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    /* …and one more frame for the flush that the last tile scheduled */
    await new Promise((r) => setTimeout(r, 600));
    const rec = v._layerById.get('ofm-country');
    const src = v._sources.get(rec && rec.def.source);
    const gv = (x) => (x && x.getValue ? x.getValue() : x);
    const labels = rec && rec.ds ? rec.ds.entities.values : [];
    return {
      sourceType: src && src.type,
      sourceLayer: rec && rec.def['source-layer'],
      stats: src && src.vt && src.vt.stats(),
      entities: labels.length,
      sampleText: labels.slice(0, 3).map((e) => gv(e.label && e.label.text)),
      shown: labels.filter((e) => gv(e.label && e.label.show) === true).length,
    };
  });
  expect(got.sourceType, 'this really is a vector-tile source').toBe('vector');
  expect(got.sourceLayer, 'and the layer selects a source-layer within the tileset').toBe('place');
  expect(got.stats.tiles, 'the TileJSON resolved to a tile template').toBe(true);
  expect(got.stats.error, 'no tile failed to decode').toBe(0);
  expect(got.stats.ready, 'tiles decoded').toBeGreaterThan(3);
  expect(got.entities, 'and their features became drawable entities').toBeGreaterThan(50);
  expect(got.sampleText.filter(Boolean).length, 'carrying real names from the tile').toBe(3);
  /* the declutter must HIDE most of them — that is the whole point of it — but not all */
  expect(got.shown).toBeGreaterThan(0);
  expect(got.shown).toBeLessThan(got.entities);
});

/* ── ⑥ TERRAIN, FROM THE SAME DEM THE MAPLIBRE SIDE STREAMS ──────────────────────────────
   Keyless: no Cesium Ion asset, no token. Two defects lived here and both produced plausible
   numbers rather than errors — the terrarium encoding resampled as RGB (Tokyo −6,592 m) and
   HeightmapTerrainData's default highestEncodedHeight of 255 clamping everything (Fuji
   −57,092 m). So the test is three known summits and a depression. */
test('R180 ⑥: terrain comes from the app\'s own terrarium DEM and reads true heights', async ({ app }) => {
  test.slow();
  const page = app.page;   /* the worker's booted page (tests/helpers/app.js) — reset to the view its boot showed before this test */
  const got = await page.evaluate(async () => {
    const E = window.IntMapGeoEngine, v = window.__imap;
    const terrain0 = E.scene.getTerrain(), hadDem = E.layers.hasSource('terrain-dem');
    E.layers.addSource('terrain-dem', { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 15,
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] });
    const attached = E.scene.setTerrain({ source: 'terrain-dem', exaggeration: 1.0 });
    /* wait for the height to STOP MOVING, not for it to become non-zero. The DEM refines in
       levels — over Mt Fuji the reading went 0 → coarse → 3,752 m across about four seconds —
       so taking the first non-zero value samples a half-loaded pyramid and reports a smoothed
       figure from a tile that spans ocean. This is the same convergence the engine's own
       _settle waits for. */
    const sample = async (lng, lat, zoom) => {
      E.camera.jumpTo({ center: [lng, lat], zoom, pitch: 0, bearing: 0 });
      let last = null, stable = 0;
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const h = E.coords.terrainElevation({ lng, lat });
        const quiet = !!v._scene.globe.tilesLoaded;
        if (h != null && last != null && Math.abs(h - last) < 1) { stable++; if (stable >= 2 && quiet) return h; }
        else stable = 0;
        last = h;
      }
      return last;
    };
    const fuji = await sample(138.7274, 35.3606, 12);
    const dead = await sample(35.5, 31.5, 11);
    const out = { attached, fuji, dead, ion: !!(window.__imCesium && window.__imCesium.Cesium.Ion.defaultAccessToken),
             provider: v._scene.terrainProvider.constructor.name };
    /* (suite-time-room) read, then taken back off: the page is shared, and terrain left attached changes
       the camera every later test on it measures (measured: left attached, tests/r181-cesium.spec.js ②'s
       pitch moved 0.028° against a 0.01° bound on the same page; taken off, it holds) */
    try { E.scene.setTerrain(terrain0); } catch (_) { }
    if (!hadDem) { try { E.layers.removeSource('terrain-dem'); } catch (_) { } }
    return out;
  });
  expect(got.attached).toBe(true);
  expect(got.ion, 'no Ion token — the app is keyless').toBe(false);
  /* Mt Fuji is 3,776 m; a z12 terrarium sample is ~38 m/px and does not land on the survey
     marker, so the band is generous — but −6,592 m and −57,092 m are both far outside it, and
     those were the two real bugs. */
  expect(got.fuji, 'Mt Fuji').toBeGreaterThan(3400);
  expect(got.fuji).toBeLessThan(3900);
  /* the Dead Sea shore is about −430 m: the sign matters as much as the magnitude, because the
     clamped structure could not represent a negative height at all */
  expect(got.dead, 'the Dead Sea is below sea level').toBeLessThan(-250);
  expect(got.dead).toBeGreaterThan(-600);
});

/* ── ⑥b THE SATELLITE PROTOCOL — a near miss that would have shipped looking fine ─────────
   `maplibregl.addProtocol` is a STATIC registration, so js/app-body.js registers `imapsat://`
   at line 940 and asks the contract for a view at line 973. The first version of this adapter
   kept protocols PER VIEW, so the handler was dropped on the floor thirty lines before the view
   existed — and nothing would have said so, because the satellite layer boots with
   visibility:'none'. Everything #R158/#R178/#R179 built into that protocol (the grey-placeholder
   repair, the HiDPI stitch, the imagery-depth memo) would simply not have existed on this engine.
   The fix moved the registry out of the view; the SECOND attempt was needed because the adapter
   method still had an `if(view)` guard in front of it. Hence a test, not a comment. */
test('R180 ⑥b: tile protocols survive being registered before the view exists', async ({ app }) => {
  const page = app.page;   /* the worker's booted page (tests/helpers/app.js) — reset to the view its boot showed before this test */
  const got = await page.evaluate(async () => {
    const v = window.__imap;
    const out = { protocols: window.__imCesium.protocols() };
    const rec = v._layers.find((x) => x.def.id === 'layer-sat');
    out.satLayerExists = !!rec;
    out.satTiles = (window.IntMapGeoEngine.scene.getStyle().sources.satellite || {}).tiles;
    /* ask the provider for a real tile over Tokyo and see what comes back — this is the whole
       path: Cesium → the app's protocol → Esri → #R179's stitch/repair → an ImageBitmap */
    try {
      const img = await rec.provider.requestImage(1818, 806, 11);
      out.tile = { got: !!img, w: img && img.width, h: img && img.height,
                   bitmap: typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap };
    } catch (e) { out.tileErr = String((e && e.message) || e); }
    return out;
  });
  expect(got.protocols, 'the protocol registered before createView must still be there').toContain('imapsat');
  expect(got.satLayerExists).toBe(true);
  expect(got.satTiles, 'and the style really is pointing at it').toEqual(['imapsat://{z}/{y}/{x}']);
  expect(got.tileErr, 'no error from the provider').toBeUndefined();
  expect(got.tile.got, 'a real image came back through the app\'s own satellite path').toBe(true);
  expect(got.tile.bitmap, 'as an ImageBitmap — no re-encode, as #R178 arranged').toBe(true);
  expect(got.tile.w).toBeGreaterThanOrEqual(256);
});

/* ── ⑦ AN ADDITIONAL VIEW — #R179's per-view contract, on engine two ──────────────────────
   #R179 closed `ui.createView` because a second view kept the raw handle under a local name.
   The replacement is `ui.createSubView`, which returns the SAME contract scoped to the new
   view. That shape is only worth anything if the second engine can honour it. */
test('R180 ⑦: a sub-view is a full contract that answers about ITSELF', async ({ app }) => {
  const page = app.page;   /* the worker's booted page (tests/helpers/app.js) — reset to the view its boot showed before this test */
  const got = await page.evaluate(async () => {
    const E = window.IntMapGeoEngine;
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-9999px;top:0;width:320px;height:240px;';
    document.body.appendChild(host);
    E.camera.jumpTo({ center: [0, 0], zoom: 8 });
    const sub = E.ui.createSubView({ container: host, center: [10, 20], zoom: 3 });
    if (!sub) return { made: false };
    await new Promise((r) => setTimeout(r, 600));
    sub.layers.addSource('sub-only', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const out = {
      made: true, id: sub.id(),
      sections: ['camera', 'layers', 'scene', 'events', 'render', 'coords', 'input', 'ui'].filter((k) => !!sub[k]),
      subZoom: sub.camera.getZoom(), mainZoom: E.camera.getZoom(),
      subHasSource: sub.layers.hasSource('sub-only'),
      mainHasSource: E.layers.hasSource('sub-only'),
      destroys: typeof sub.destroy === 'function',
    };
    sub.destroy(); host.remove();
    return out;
  });
  expect(got.made, 'the second engine can build an additional view at all').toBe(true);
  expect(got.id).toBe('cesium');
  expect(got.sections).toEqual(['camera', 'layers', 'scene', 'events', 'render', 'coords', 'input', 'ui']);
  expect(Math.abs(got.subZoom - 3), 'it answers about its OWN camera').toBeLessThan(0.2);
  expect(Math.abs(got.mainZoom - 8), 'and the primary view is untouched').toBeLessThan(0.2);
  expect(got.subHasSource).toBe(true);
  expect(got.mainHasSource, 'its sources are its own').toBe(false);
  expect(got.destroys).toBe(true);
});

/* ── ⑧ AND IT CAN BE TURNED BACK OFF ─────────────────────────────────────────────────────
   A setting that cannot be undone is a trap. The stored value is the ONLY thing that decides,
   so clearing it must return the next session to MapLibre with nothing left behind. */
test('R180 ⑧: switching back leaves a plain MapLibre session', async ({ page }) => {
  await asCesium(page);
  await page.evaluate(() => { window.IntMapEngineSelect.set('maplibre'); });
  await page.reload();
  await page.waitForFunction(() => !!window.__imap, null, BOOT);
  const got = await page.evaluate(() => ({
    id: window.IntMapGeoEngine.id(),
    choice: window.IntMapEngineSelect.choice(),
    pending: typeof window.IntMapEnginePending,
    layers: window.IntMapGeoEngine.scene.getStyle().layers.length,
  }));
  expect(got.id).toBe('maplibre');
  expect(got.choice).toBe('maplibre');
  expect(got.pending, 'and no engine promise is created at all').toBe('undefined');
  expect(got.layers).toBeGreaterThan(10);
});

test('the globe verifies two painted points by feature ID away from box-pick samples', async ({ app }) => {
  const { observed, picks } = await app.page.evaluate(async () => {
    const E = window.IntMapGeoEngine;
    const source = 'screen-observation-points';
    E.camera.jumpTo({ center: [139.69, 35.68], zoom: 10, pitch: 0, bearing: 0 });
    const point = (id, coordinates) => ({ type: 'Feature', id, properties: { id }, geometry: { type: 'Point', coordinates } });
    const features = [point('survey-west', [139.69, 35.68]), point('survey-east', [139.73, 35.66])];
    E.layers.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features } });
    E.layers.add({ id: source, type: 'circle', source, paint: { 'circle-color': '#ed133b', 'circle-radius': 11 } });
    try {
      const ids = features.map(feature => feature.properties.id);
      const picksAt = () => features.map(({ geometry: { coordinates: [lng, lat] } }) => {
        const at = E.coords.project({ lng, lat });
        return E.coords.queryRenderedFeatures([at.x, at.y], { layers: [source] }).map(hit => hit.id);
      });
      let picks = picksAt();
      const deadline = performance.now() + 2500;
      while (performance.now() < deadline && picks.some(row => !row.length)) {
        await E.render.ticking(500);
        picks = picksAt();
      }
      const result = await E.render.witness({ sources: [source], objectIds: { [source]: ids } });
      return { observed: result.surfaces[source], picks };
    } finally {
      E.layers.remove(source);
      E.layers.removeSource(source);
    }
  });
  expect(observed, JSON.stringify({ observed, picks })).toMatchObject({ verdict: 'seen', objects: { seen: ['survey-west', 'survey-east'], unconfirmed: [] } });
});
