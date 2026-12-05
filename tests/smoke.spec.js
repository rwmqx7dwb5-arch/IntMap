// Smoke test: does IntMap actually RUN in a real browser?
// One shared boot (the app is a large single-file page), then focused assertions that
// map 1:1 to the commission's §4.4 checklist. Distinguishes a genuine product breakage
// (uncaught exception, missing UI, blank screen) from a blocked external API (benign).
import { test, expect } from '@playwright/test';
import { installHermeticRouting, collectPageDiagnostics } from './helpers/network.js';
import { seededStorageState } from './helpers/session-seed.js';
import { readdirSync } from 'node:fs';

// Critical globals that MUST exist for the app to be functional. (The page defines ~60
// window.IntMap* modules; these are the load-bearing ones checked as a boot signal.)
const CRITICAL_GLOBALS = [
  'IntMapOS', 'IntMapLayers', 'IntMapConsole', 'IntMapTime',
  'IntMapShare', 'IntMapAtlasQA', 'IntMapRegionResolver',
];

test.describe.configure({ mode: 'serial' });

let page, diag, response;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ storageState: seededStorageState() });
  await installHermeticRouting(context);
  // Count real DOCUMENT loads (survives reloads via sessionStorage; NOT incremented by the
  // app's same-document hash updates for shareable URLs). This is the honest reload-loop signal.
  await context.addInitScript(() => {
    try {
      const n = parseInt(sessionStorage.getItem('__smokeDocLoads') || '0', 10) + 1;
      sessionStorage.setItem('__smokeDocLoads', String(n));
    } catch { /* ignore */ }
  });
  /* ══ (#R286) EVERY URL THE APP HANDS TO AN <img>, RECORDED AT THE ONE DOOR THEY ALL PASS ═══════
     The round's defect was a tile template whose scheme only a REGISTERED PROTOCOL understands
     (`imapsat://…`, js/sat-proto.js) being assigned to `new Image().src`: the browser cannot fetch
     that, so nothing was warmed and index.html's `img-src` policy refused one load per tile. Pinning
     that one spelling would only ever catch the leak somebody has already thought of, so the property
     is measured where every image URL in the app must pass — the `src` setter — and it is stated as
     the CSP's own list rather than as a name. Only VIOLATIONS are kept, so a boot that loads hundreds
     of images costs one regex each and nothing else.
     ⚠ BOTH DOORS. `.src = …` and `setAttribute('src', …)` are separate paths into the same load, and
     shadowing setAttribute on the IMAGE prototype leaves every other element's untouched — measuring
     the property alone would legislate a source style instead of watching the behaviour. */
  await context.addInitScript(() => {
    try {
      window.__imgSrc = { n: 0, bad: [] };
      const note = (v) => {
        try {
          const s = String(v); window.__imgSrc.n++;
          const m = /^\s*([a-z0-9+.-]+):/i.exec(s);
          if (m && !/^(https?|data|blob)$/i.test(m[1]) && window.__imgSrc.bad.length < 40) window.__imgSrc.bad.push(s.slice(0, 140));
        } catch { /* ignore */ }
      };
      const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true, enumerable: d.enumerable,
        get() { return d.get.call(this); },
        set(v) { note(v); d.set.call(this, v); },
      });
      const setAttr = Element.prototype.setAttribute;
      HTMLImageElement.prototype.setAttribute = function (name, value) {
        if (String(name).toLowerCase() === 'src') note(value);
        return setAttr.call(this, name, value);
      };
    } catch { /* ignore */ }
  });
  page = await context.newPage();
  diag = collectPageDiagnostics(page);
  response = await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  // Wait until the core app has booted: critical globals defined + the map container mounted.
  await page.waitForFunction(
    (globals) => globals.every((g) => typeof window[g] !== 'undefined') && !!document.getElementById('map'),
    CRITICAL_GLOBALS,
    { timeout: 45_000 },
  );
  // Let late boot work settle so we catch any deferred exceptions too.
  await page.waitForTimeout(2500);
});

test.afterAll(async () => {
  await page?.context()?.close();
});

test('serves the top page with a 2xx status (no 4xx/5xx)', async () => {
  expect(response, 'navigation returned a response').toBeTruthy();
  expect(response.status(), `HTTP status was ${response.status()}`).toBeLessThan(400);
});

test('no uncaught JavaScript exceptions (pageerror)', async () => {
  expect(diag.pageErrors, `pageerror(s):\n${diag.pageErrors.join('\n---\n')}`).toHaveLength(0);
});

test('no critical console.error from the app itself', async () => {
  // Blocked-external / network errors are filtered out by isBenign(); only app-origin errors remain.
  expect(diag.consoleErrors, `unexpected console.error(s):\n${diag.consoleErrors.join('\n---\n')}`).toHaveLength(0);
});

test('critical window.IntMap* modules are defined', async () => {
  const present = await page.evaluate(
    (globals) => globals.filter((g) => typeof window[g] !== 'undefined'),
    CRITICAL_GLOBALS,
  );
  expect(present, 'all critical globals present').toEqual(CRITICAL_GLOBALS);
});

/* ══ (#R356) THE FORECAST-MODEL PLATFORM, IN A REAL BROWSER ═══════════════════════════════════
   Every other check on this round reads SOURCE. #R318 measured what that misses: a cross-chunk TDZ
   passed `node --check`, 1,900 node checks and a 20-item audit while Atlas had never once mounted
   in a production build, and one real-browser spec was what found it. So the claims asserted here
   are the ones that stop being true if the module simply does not run: that the registry publishes,
   that `window.IntMapECMWF` IS the default instance rather than a copy of it, and that a second
   model is a second instance pointing at its own files.
   ⚠ It rides the existing shared boot — no new spec file. tests/test-budget.mjs is at 80.1 of 80.1
   minutes, so a new .spec.js would fail the budget gate rather than measure anything. */
test('R356 the model registry published, and IntMapECMWF IS the default instance', async () => {
  const r = await page.evaluate(() => {
    const M = window.IntMapWxModels, E = window.IntMapWxEngine, D = window.IntMapECMWF;
    if (!M || !E || !D) return { M: !!M, E: !!E, D: !!D };
    const other = M.ids().find((i) => i !== M.defaultId());
    const inst = E.model(other);
    return {
      M: true, E: true, D: true,
      ids: M.ids(),
      defaultIsSameObject: E.model(M.defaultId()) === D,   /* not a facade over a copy */
      defaultDomain: D.DOMAIN,
      defaultName: D.MODEL,
      otherId: other,
      otherIsDistinct: !!inst && inst !== D,
      otherDomain: inst && inst.DOMAIN,
      otherBaseIsItsOwn: !!(inst && inst.BASE !== D.BASE && inst.BASE.endsWith('/' + other)),
      rampsShared: !!(inst && inst.WINDY_WIND === D.WINDY_WIND),
      open: E.open().sort(),
      unknownIsNull: E.model('no_such_model_at_all') === null,
    };
  });
  expect(r.M, 'window.IntMapWxModels is published').toBe(true);
  expect(r.E, 'window.IntMapWxEngine is published').toBe(true);
  expect(r.D, 'window.IntMapECMWF is published').toBe(true);
  expect(r.ids.length, 'more than one model is offered').toBeGreaterThan(1);
  expect(r.defaultIsSameObject, 'IntMapECMWF is the default instance itself').toBe(true);
  expect(r.defaultDomain, 'the default is still the 9 km ECMWF field').toBe('ecmwf_ifs');
  expect(r.defaultName, 'and it names itself from its own row').toBe('ECMWF IFS HRES');
  expect(r.otherIsDistinct, 'a second model is a second instance').toBe(true);
  expect(r.otherDomain, 'with its own domain').toBe(r.otherId);
  expect(r.otherBaseIsItsOwn, 'and its own directory on the host').toBe(true);
  expect(r.rampsShared, 'while the colour ramps are built once for the page').toBe(true);
  expect(r.unknownIsNull, 'an unknown id is null, not a broken instance').toBe(true);
});

test('R356 no weather layer is labelled with a model it may not be reading', async () => {
  const labels = await page.evaluate(() => {
    const W = window.IntMapWeatherEC;
    if (!W || !W._layers) return null;
    const L = window.IntMapLang && window.IntMapLang.pickArgs ? window.IntMapLang.pickArgs() : null;
    return W._layers.map((l) => {
      const row = document.querySelector('#lyrrow-' + l.id + ' .ec-lbl');
      return row ? row.textContent : String(l.label);
    });
  });
  expect(labels, 'the weather layer table is reachable').toBeTruthy();
  expect(labels.length, 'the rows are built').toBeGreaterThan(4);
  /* the model is stated in the legend, which is rebuilt when the model changes — never in the
     layer's NAME, which is not */
  for (const t of labels) expect(t, 'label does not name a model: ' + t).not.toMatch(/ECMWF|GFS|ICON/);
});

test('the map container is mounted and visible', async () => {
  const mapEl = page.locator('#map');
  await expect(mapEl).toBeVisible();
  const box = await mapEl.boundingBox();
  expect(box, 'map container has a bounding box').toBeTruthy();
  expect(box.width).toBeGreaterThan(100);
  expect(box.height).toBeGreaterThan(100);
});

test('the layer UI initialised (~130 layer rows built)', async () => {
  const rows = await page.locator('.lyr-row').count();
  // The catalogue builds ~130 rows; assert a healthy lower bound so a boot that half-builds
  // the UI (a classic index.html regression) fails loudly, without being brittle to +/- a few.
  expect(rows, `only ${rows} .lyr-row elements built`).toBeGreaterThanOrEqual(100);
});

test('the initial screen is not blank', async () => {
  const text = (await page.locator('body').innerText()).trim();
  expect(text.length, 'body has visible text').toBeGreaterThan(20);
  const visibleControls = await page.locator('button:visible, [role="button"]:visible').count();
  expect(visibleControls, 'has visible interactive controls').toBeGreaterThan(0);
});

test('no infinite-reload loop', async () => {
  // The app writes the map camera into the URL hash (shareable links), which fires
  // framenavigated without reloading — so count real DOCUMENT loads instead. A fresh
  // context has empty storage, so the stale-build guard must not reload: expect exactly 1
  // (allow 2 for a single legitimate stale-guard reload); more means a reload loop.
  const docLoads = await page.evaluate(() => Number(sessionStorage.getItem('__smokeDocLoads') || '0'));
  expect(docLoads, `document loads: ${docLoads} (hash updates seen: ${diag.navigations.length})`).toBeLessThanOrEqual(2);
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════
 *  #R207 — THE ROUND'S BROWSER REGRESSIONS LIVE HERE, NOT IN A FILE OF THEIR OWN
 * ----------------------------------------------------------------------------------------------
 *  「毎回毎回、テストに時間がかかりすぎ。…テスト時間が短くなりさえすればなんでもいい。」
 *
 *  MEASURED: a per-round spec file that boots this app costs 29–37 s, and almost all of it IS the
 *  boot — six assertions written against an already-booted page cost milliseconds. Four rounds have
 *  made the suite cheaper by moving files between tiers and machines; the thing none of them changed
 *  is that every round adds another full boot to the total, for ever. #R204 named the shape («the
 *  gate grows by one file per round»); this is the same accumulation one level down, in the TOTAL.
 *
 *  So this round adds NO spec file. Its browser assertions are appended to the suite that is always
 *  in the gate and has already paid for a boot, so R207's browser coverage costs the time its
 *  assertions take rather than another 30 s of Chromium starting up. The source-level half stays
 *  where it belongs: tests/r207-checks.test.mjs, ~100 ms, no browser at all.
 * ══════════════════════════════════════════════════════════════════════════════════════════════ */

/* ① 「初回時にはmapではなくsatelliteに。3Dはオフ。」 — asked of the RENDERER and of the control,
   not of a module-private variable (`IM_HOST` is a closure const and never reaches `window`), and
   "which layer is actually painting" is the invariant anyway. */
test('R207 ① a fresh session opens on the satellite basemap with 3-D off', async () => {
  await page.waitForFunction(() => {
    try { return window.__imap.getLayoutProperty('layer-sat', 'visibility') === 'visible'; } catch { return false; }
  }, null, { timeout: 30_000 });
  const seen = await page.evaluate(() => ({
    satVisible: window.__imap.getLayoutProperty('layer-sat', 'visibility'),
    satActive: !!document.getElementById('btn-view-sat')?.classList.contains('active'),
    mapActive: !!document.getElementById('btn-view-map')?.classList.contains('active'),
    d3Active: !!document.getElementById('btn-view-3d')?.classList.contains('active'),
    terrain: !!window.__imap.getTerrain(),
  }));
  expect(seen.satVisible, 'the satellite layer is the one painting').toBe('visible');
  expect(seen.satActive, 'and the Satellite segment is the lit one').toBe(true);
  expect(seen.mapActive, 'and Map is not').toBe(false);
  expect(seen.terrain, '3-D terrain is not attached').toBe(false);
  expect(seen.d3Active).toBe(false);
});

/* ② 「MapLibreで南極付近が衛星画像零の暗黒領域になっている。」 Web Mercator ends at ±85.0511° and
   the globe is drawn to ±90°, so no raster source in this style can cover the caps. The invariant is
   that something opaque is underneath, that it is at the BOTTOM of the style (a background layer
   anywhere else is a curtain over the map), and that it is not the black it used to be. */
test('R207 ② the polar caps have an opaque floor beneath every layer', async () => {
  const seen = await page.evaluate(async () => {
    const m = window.__imap;
    try { window.IntMapWorldBase && window.IntMapWorldBase.apply(true); } catch { /* ignore */ }
    for (let i = 0; i < 12; i++) {
      const c = m.getPaintProperty('layer-polar-cap', 'background-color');
      if (c && c !== '#e9edf2') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const ids = m.getStyle().layers.map((l) => l.id);
    return {
      first: ids[0], idx: ids.indexOf('layer-polar-cap'),
      vis: m.getLayoutProperty('layer-polar-cap', 'visibility'),
      colour: String(m.getPaintProperty('layer-polar-cap', 'background-color') || '').toLowerCase(),
    };
  });
  expect(seen.idx, 'the cap exists in the style').toBeGreaterThanOrEqual(0);
  expect(seen.first, 'and it is beneath everything').toBe('layer-polar-cap');
  expect(seen.vis, 'it is shown with the satellite basemap').toBe('visible');
  expect(seen.colour).not.toBe('#000000');
  expect(seen.colour).not.toBe('rgba(0, 0, 0, 1)');
});

/* ③ 「地図上の他のものをクリックした際は、その下にある地名ラベルを同時にクリックした判定になる
   ことがある」 — the rank is only enforceable if the app knows what else is clickable, so that
   registry is what is measured: populated, and not made only of the label layers. */
test('R207 ③ the engine records the clickable layers, and the labels are not the whole list', async () => {
  const LBL = ['ofm-country', 'ofm-admin1', 'ofm-city', 'ofm-other', 'geo-sea', 'ofm-water', 'ofm-water2', 'ofm-river', 'ofm-peak'];
  const seen = await page.evaluate((lbl) => {
    let all = [];
    try { all = window.IntMapGeoEngine.events.clickLayers(); } catch { /* ignore */ }
    return { n: all.length, labels: all.filter((i) => lbl.includes(i)).length, others: all.filter((i) => !lbl.includes(i)).length };
  }, LBL);
  expect(seen.n, 'click registrations are recorded through the contract').toBeGreaterThan(0);
  expect(seen.labels, 'the label layers are among them').toBeGreaterThan(0);
  expect(seen.others, 'and so are layers that must OUTRANK them').toBeGreaterThan(0);
});

/* ④ 「ティッカーの項目選択欄は、オフ時は表示せず、オン時にだけ表示されるように。」 */
test('R207 ④ the ticker item picker follows the ticker switch', async () => {
  const seen = await page.evaluate(() => {
    const sel = document.getElementById('setting-ticker'), host = document.getElementById('ticker-syms');
    if (!sel || !host) return null;
    const out = {};
    sel.value = 'off'; window._populateTickerSyms && window._populateTickerSyms();
    out.offDisplay = host.style.display; out.offHtml = host.innerHTML.length;
    sel.value = 'on'; window._populateTickerSyms && window._populateTickerSyms();
    out.onDisplay = host.style.display; out.onHtml = host.innerHTML.length;
    sel.value = 'off'; window._populateTickerSyms && window._populateTickerSyms();
    return out;
  });
  expect(seen, 'the settings markup is present').not.toBeNull();
  expect(seen.offDisplay, 'off → the picker is not on screen').toBe('none');
  expect(seen.offHtml, 'and it is not merely hidden with its contents left behind').toBe(0);
  expect(seen.onDisplay, 'on → the picker is shown').not.toBe('none');
  expect(seen.onHtml, 'with rows in it').toBeGreaterThan(0);
});

/* ⑤ 「デスクトップ版の設定画面の横幅が狭すぎる。」 The number is not the point; the RELATION is —
   Settings must be wider than the 340 px generic dialog width it used to borrow. */
test('R207 ⑤ Settings is wider than the generic modal on a desktop viewport', async () => {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 900 });
  const w = await page.evaluate(async () => {
    document.getElementById('btn-open-settings')?.click();
    await new Promise((r) => setTimeout(r, 250));
    const mc = document.querySelector('#settings-modal .modal-content');
    const width = mc ? mc.getBoundingClientRect().width : 0;
    document.getElementById('settings-close-x')?.click();
    return width;
  });
  if (before) await page.setViewportSize(before);   // leave the page as this suite found it
  expect(w, 'the settings card is measurably wider than the 340 px it used to borrow').toBeGreaterThan(340);
});

/* ⑥ space: 「実寸大とモデル大を切り替えると視点位置が変な場所に飛ばされる」 and
   「月を拡大したら地球に戻ってしまうのはおかしい」. Driven through the module's public API rather
   than through the WebGL view, so this costs milliseconds and no frames. */
test('R207 ⑥ switching the space scale keeps the framing; only the Earth hands the map back', async () => {
  const seen = await page.evaluate(async () => {
    const S = window.IntMapSpace;
    if (S && S.ready) await S.ready();   /* (startup-lazy-layers) the explorer arrives on first demand — without it this would skip, not pass */
    if (!S || !S.setScale || !S.state) return { skip: true };
    S.setScale('model'); const a = S.state();
    S.setScale('real'); const b = S.state();
    S.setScale('model'); const c = S.state();
    S.setBody && S.setBody('moon'); const moon = S.state();
    S.setBody && S.setBody('earth');
    return { skip: false, aDist: a.dist, bDist: b.dist, backDist: c.dist,
      aScale: a.scale, bScale: b.scale, moonNear: moon.atNearLimit, moonFocus: moon.focus };
  });
  test.skip(!!seen.skip, 'the space explorer exposes no state surface in this build');
  expect(seen.aScale).toBe('model');
  expect(seen.bScale, 'the switch actually changes the scale').toBe('real');
  expect(seen.aDist, 'the camera distance is a real number in both scales').toBeGreaterThan(0);
  expect(seen.bDist).toBeGreaterThan(0);
  /* the FRAMING survives the round trip — that is what 「視点位置が変な場所に飛ばされる」 was about */
  expect(Math.abs(seen.backDist - seen.aDist) / seen.aDist,
    'model → real → model returns to the same framing').toBeLessThan(0.02);
  expect(seen.moonFocus).toBe('moon');
  expect(seen.moonNear, 'with the Moon as the subject, zooming in must not hand the map back').toBe(false);
});

/* ══ #R208 ═══════════════════════════════════════════════════════════════════════════════════════
   Appended here rather than given a spec file of their own, for the reason #R207 MEASURED: adding
   six assertions to this file moved it 29.6 s → 29.2 s, because the assertions are free and the
   BOOT is the whole price. Everything answerable without a browser is in tests/r208-checks.test.mjs
   (~1 s, starts nothing); what is left here is what genuinely needs the running application. */

/* ⑦ 「Gazetteer拡張（cities1000相当15万件、圧縮して数MB、クライアント同梱）」 — end to end: the
   compressed artefact is fetched over HTTP, un-gzipped by the browser, and reaches the locator.
   ⚠ Driven through the module's own `warm()` so this tests the shipped path, not a re-implementation
   of it; a host that served the file with Content-Encoding would be caught here and nowhere else. */
test('R208 ⑦ the gzipped world gazetteer loads in the browser and reaches the locator', async () => {
  const r = await page.evaluate(async () => {
    const G = window.IntMapGazetteer;
    if (!G || !G.warm) return { skip: true };
    const rows = await G.warm();
    const meta = G.worldMeta && G.worldMeta();
    return { skip: false, rows: (rows || []).length, url: G.worldUrl,
      count: meta && meta.count, attribution: meta && meta.attribution, langs: (meta && meta.langs) || [] };
  });
  test.skip(!!r.skip, 'no gazetteer module in this build');
  expect(r.url, 'the client asks for the compressed artefact').toMatch(/gazetteer-world\.json\.gz$/);
  expect(r.count, 'all 148k rows arrived — DecompressionStream really ran').toBeGreaterThan(120000);
  expect(r.rows, 'and were converted for the locator').toBeGreaterThan(0);
  expect(r.attribution, 'the source travels with the data (standing instruction 4)').toMatch(/GeoNames/);
  expect(r.langs.length, 'the languages it carries are declared').toBeGreaterThanOrEqual(10);
});

/* ⑧ 「太陽系外のはるか遠くまでズームアウト」. The stars are no longer painted on a shell that
   follows the camera; they sit at the distances the Hipparcos parallaxes measure, so flying out
   actually goes somewhere. Asked through the module's state rather than by counting pixels — the
   claim is about the mechanism, and #R203 spent a round learning that a pixel count answers a
   different question. */
test('R208 ⑧ the space camera can leave the solar system, and the stars have real depth', async () => {
  const s = await page.evaluate(async () => {
    const S = window.IntMapSpace;
    if (!S || !S.state || !S.open) return { skip: true };
    await S.open();
    const t0 = Date.now();
    /* the catalogue is fetched on first draw; wait for the field rather than sleeping for it */
    while (Date.now() - t0 < 20000 && !S.state().starDepth) await new Promise((r) => setTimeout(r, 200));
    S.setScale && S.setScale('real');
    const real = S.state();
    S.setScale && S.setScale('model');
    const model = S.state();
    S.close && S.close();
    return { skip: false, real, model };
  });
  test.skip(!!s.skip, 'the space explorer exposes no state surface in this build');
  expect(s.real.starDepth, 'the stars are placed from their measured parallaxes').toBe(true);
  /* 1 pc = 206,264.8 AU and the nearest star is 1.34 pc, so a true-scale ceiling below ~276,000
     cannot reach ANY star — 10,000 AU (the old literal) is inside the Oort cloud. */
  expect(s.real.distCeil, 'true scale must reach past the nearest star').toBeGreaterThan(276000 * 2);
  expect(s.real.starFarEdge, 'and the star field extends at least that far').toBeGreaterThan(276000);
  /* model scale compresses distance by the same power law it applies to the planets — if the stars
     used raw AU there, the whole solar system would collapse into one pixel */
  expect(s.model.distCeil, 'the model-scale ceiling is the compressed one').toBeLessThan(s.real.distCeil);
  expect(s.model.starFarEdge).toBeLessThan(s.real.starFarEdge);
  expect(s.model.starFarEdge, 'and is still the outermost thing in the scene').toBeGreaterThan(0);
});

/* ══ #R276 ═══════════════════════════════════════════════════════════════════════════════════════
   Appended here rather than given a spec file of their own, for the reason #R207 MEASURED: the
   assertions are free and the BOOT is the whole price. Everything answerable without a browser is
   in tests/r276-checks.test.mjs; the LIVE-data half (a typhoon eye in the rendered raster, the
   readout against the field it is standing on, the forecast axis against the real feed) is in
   tests/prod-smoke.spec.js, because it needs data this hermetic context deliberately blocks.

   ⚠ AND THAT BLOCK IS ITSELF ONE OF THE THINGS THIS ROUND HAS TO PROVE. 「API失敗」 is on the list:
   with the model host (js/wx-models.js) unreachable, the wind layer must SAY SO rather than show a picture
   that is not there. This context blocks every host but the two boot CDNs, so it is the honest
   place to ask. */

test('R276 ⑯ the weather model and its renderer are on the page, and the SDK is only fetched when asked for', async () => {
  const s = await page.evaluate(() => ({
    ec: typeof window.IntMapECMWF, gl: typeof window.IntMapWindGL,
    api: Object.keys(window.IntMapECMWF || {}).sort(),
    sdkLoaded: !!window.IntMapECMWF.sdk(),
    webgl: window.IntMapWindGL.supported(),
  }));
  expect(s.ec, 'the ECMWF model publishes itself').toBe('object');
  expect(s.gl, 'and so does the particle renderer').toBe('object');
  expect(s.api, 'the model exposes the surface every reader of it uses').toEqual(
    expect.arrayContaining(['omUrl', 'load', 'sampler', 'valueNow', 'legend', 'before', 'lift',
      'play', 'pause', 'step', 'setIndex', 'nowIndex', 'validTime', 'referenceTime', 'prefetch']));
  /* the tile SDK is 340 kB compressed; a session that never opens a weather layer must not pay it */
  expect(s.sdkLoaded, 'the SDK is not fetched at boot').toBe(false);
  expect(s.webgl, 'this browser can run the particle renderer').toBe(true);
});

test('R276 ⑰ with the model host unreachable, the wind layer says so instead of drawing nothing quietly', async () => {
  const r = await page.evaluate(async () => {
    const cb = document.getElementById('dl-wind');
    if (!cb) return { skip: true };
    if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      const d = window.Wind._dbg();
      if (!d.loading && (d.lastErr || d.hasField)) break;
      await new Promise((res) => setTimeout(res, 250));
    }
    const d = window.Wind._dbg();
    const legend = (document.querySelector('#data-legend-wind .wind-legend-body') || {}).textContent || '';
    /* leave the map as we found it */
    cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
    return { skip: false, dbg: d, legend };
  });
  test.skip(!!r.skip, 'no wind row in this build');
  expect(r.dbg.hasField, 'no data can have arrived — the host is blocked').toBe(false);
  expect(r.dbg.loading, 'and the attempt finished rather than hanging').toBe(false);
  expect(r.dbg.lastErr, 'the failure is recorded, not swallowed').toBeTruthy();
  expect(r.legend, 'and the legend says the field is unavailable').toMatch(
    /unavailable|nicht verfügbar|недоступны|no disponibles|取得できませんでした|indisponibles|없|無法|无法/);
});

test('R276 ⑱ the particle renderer holds a 1080p frame, and its speed does not depend on the frame rate', async () => {
  const r = await page.evaluate(async () => {
    /* An ANALYTIC field, so this measures the renderer and not the network: a solid-body vortex —
       calm at the centre, strongest on a ring — which is also the shape the eye test looks for. */
    const field = {
      uv(lat, lng, out) {
        const dx = (lng - 140) * Math.cos(lat * Math.PI / 180), dy = lat - 20;
        const r2 = Math.hypot(dx, dy) || 1e-6;
        const sp = 55 * Math.min(1, r2 / 2) * Math.exp(-r2 / 6);
        out[0] = -sp * dy / r2; out[1] = sp * dx / r2; return out;
      },
    };
    const cv = document.createElement('canvas');
    document.body.appendChild(cv);
    const R = window.IntMapWindGL.create(cv, {
      perPixels: 320, maxParts: 6000,
      project: (lng, lat) => ({ x: (lng + 180) / 360 * 1920, y: (90 - lat) / 180 * 1080 }),
      visible: () => true, zoom: () => 4,
      randomLL: () => [130 + Math.random() * 20, 10 + Math.random() * 20],
    });
    R.resize(1920, 1080, 1);
    R.setField(field);
    /* two runs at DIFFERENT step lengths: 60 Hz and 144 Hz over the same WALL-CLOCK second */
    const run = (hz) => {
      R.reseed();
      const dtMs = 1000 / hz;
      let t = 1000, drawn = 0;
      for (let i = 0; i < hz; i++) { t += dtMs; drawn = R.tick(t, false); }
      return { drawn, stats: R.stats() };
    };
    const a = run(60);
    const b = run(144);
    /* and the same again, timed for real, to price a frame at 1080p */
    R.reseed();
    let t = 5000; const t0 = performance.now();
    for (let i = 0; i < 60; i++) { t += 16.7; R.tick(t, false); }
    const wall = (performance.now() - t0) / 60;
    const st = R.stats();
    R.dispose(); cv.remove();
    return { a, b, wall, st };
  });
  expect(r.st.webgl, 'the field is drawn with WebGL').toBe(true);
  expect(r.st.w, 'at 1080p').toBe(1920);
  expect(r.a.drawn, 'a 60 Hz second draws a full field').toBeGreaterThan(500);
  expect(r.b.drawn, 'and so does a 144 Hz second').toBeGreaterThan(500);
  /* ⚠ THE POINT OF THIS TEST. The old loop moved a fixed distance PER FRAME, so 144 Hz blew the
     wind 2.4× harder. Both runs cover one wall-clock second, so both must place the particles the
     same distance downwind: the count of segments actually on screen is within a few per cent. */
  const ratio = r.b.drawn / Math.max(1, r.a.drawn);
  expect(ratio, 'the same second of wind is the same picture at either refresh rate').toBeGreaterThan(0.88);
  expect(ratio).toBeLessThan(1.14);
  /* a frame at 1080p costs a small part of a 16.7 ms budget — measured on THIS machine, and
     deliberately generous, because a shared CI runner has no GPU and this is a floor, not a target */
  expect(r.wall, 'a 1080p frame costs a fraction of the budget: ' + r.wall.toFixed(2) + ' ms').toBeLessThan(12);
});

test('R276 ⑲ the wind legend is the renderer\'s own colour table, ends where the table ends, and is opaque', async () => {
  const r = await page.evaluate(async () => {
    const EC = window.IntMapECMWF;
    await EC.loadSDK();                       /* unpkg is allowed in this context; the DATA is not */
    const lg = EC.legend('wind_u_component_10m', true);
    const sc = EC.scale('wind_u_component_10m', true);
    const raw = EC.sdk().getColorScale('wind_u_component_10m', true);   /* the SDK's own default */
    return { lg, unit: sc && sc.unit, max: sc && sc.breakpoints && sc.breakpoints[sc.breakpoints.length - 1],
      bps: sc && sc.breakpoints,
      alphas: [...new Set((sc.colors || []).map((c) => c[3]))],
      overridden: JSON.stringify(raw) !== JSON.stringify(sc) };
  });
  expect(r.unit, 'the scale carries its unit').toBe('m/s');
  /* ⚠ (#R297) 「風レイヤーのカラー凡例は、30m/sまでにして。」 — the KEY now ends at 30 m/s while the
     TABLE still paints to Windy's own clamp at 104. The property #R276 pinned was 「the legend does
     not invent a range」, and that is what is asserted: the key ends on a real breakpoint of the
     table, and when it ends short it SAYS so (`capped`), because a key that stopped at 30 without
     a mark would be claiming 30 is the maximum. */
  expect(r.lg.max, 'the legend ends on a breakpoint of the table').toBeLessThanOrEqual(r.max);
  expect(r.bps, 'and that breakpoint is one the table really has').toContain(r.lg.max);
  expect(r.lg.capped, 'a key that stops short says so').toBe(r.lg.max < r.max);
  expect(r.lg.min).toBe(0);
  expect(r.lg.stops.length, 'every breakpoint is a stop in the printed ramp').toBeGreaterThan(8);
  expect(r.lg.css, 'which is what the swatch is painted with').toMatch(/^linear-gradient\(to right,rgb\(/);
  /* the Windy-style table is opaque throughout — that is what stops calm air being a hole */
  expect(r.alphas, 'the wind palette is fully opaque').toEqual([1]);
  expect(r.overridden, 'and it is OUR table, not the SDK default (whose alpha ramps from 0)').toBe(true);
});

/* ══ #R286 ══════════════════════════════════════════════════════════════════════════════════════
   the area-monitors spec's console-error gate (since retired) failed intermittently with twenty refusals of
   「Loading the image 'imapsat://2/0/2' violates … "img-src 'self' https: data: blob:"」.
   `imapsat://` is IntMap's OWN scheme (js/sat-proto.js registers it), so a tile served through it
   never becomes a browser image load at all — the message meant some path was handing the raw
   template to the browser instead of to the handler. It was js/dash-extended.js's speculative
   prefetch, which read the ACTIVE STYLE's tile template and assigned it to `new Image().src`; the
   satellite source has held the protocol URL since #R158 and is the default basemap since #R207.
   Intermittent because that block fires only on a fast `moveend` PAIR, which the monitors spec
   produced when `_radiusFromPoint` moves the camera Tokyo → Paris.

   This asserts the whole shape rather than the absence of one string: the subject is live (the
   satellite source really is protocol-backed), the prefetch SAW that template and refused it (so a
   path that silently stopped running could not pass instead), the imagery is still warmed by the
   module that owns it, and no <img> anywhere in this session was given a scheme the page's own CSP
   cannot admit. Appended to this file rather than given a spec of its own for #R207's reason: the
   boot is already paid for here, and this file is always in the gate. */
test('R286 ⑳ the tile prefetch never hands the browser a scheme only a protocol handler understands', async () => {
  const before = diag.consoleErrors.length;
  const seen = await page.evaluate(async () => {
    const st = window.__imap.getStyle();
    const out = {
      satTiles: (st && st.sources && st.sources.satellite && st.sources.satellite.tiles) || null,
      satProto: !!window.__imSatProto,
      hasPrefetch: !!(window.SpeculativePrefetch && window.SpeculativePrefetch.prefetch),
    };
    /* the call the reported `moveend` pair makes: Paris, at the world zoom the failure named */
    window.SpeculativePrefetch.prefetch(2.35, 48.85, 2);
    await new Promise((r) => setTimeout(r, 600));
    out.last = (typeof window.SpeculativePrefetch.last === 'function') ? window.SpeculativePrefetch.last() : null;
    out.imgSeen = window.__imgSrc ? window.__imgSrc.n : null;
    out.badImg = window.__imgSrc ? window.__imgSrc.bad.slice() : null;
    return out;
  });
  /* ① the subject is live — this is only a regression if the satellite source is still the protocol's */
  expect(seen.satProto, 'the imapsat protocol is registered').toBe(true);
  expect(seen.satTiles, 'and the satellite source is served through it').toEqual(['imapsat://{z}/{y}/{x}']);
  expect(seen.hasPrefetch).toBe(true);
  /* ② THE DEFECT ITSELF, stated over every image this session has loaded rather than over one URL.
     Asserted first, so a run against the unrepaired app reports the leak rather than the instrument. */
  expect(seen.imgSeen, 'the recorder saw the app load images at all').toBeGreaterThan(0);
  expect(seen.badImg, `<img> given a scheme index.html's img-src cannot admit:\n${(seen.badImg || []).join('\n')}`).toEqual([]);
  /* ③ …and the refusals the gate reported are gone with it */
  const csp = diag.consoleErrors.slice(before).filter((t) => /Content Security Policy/i.test(t));
  expect(csp, `CSP violations raised by the prefetch:\n${csp.join('\n')}`).toHaveLength(0);
  /* ④ the prefetch ran, saw that template and REFUSED it — not "the path quietly disappeared",
     which is the other way both assertions above could come out clean */
  expect(seen.last, 'the prefetch ran at all').toBeTruthy();
  expect(seen.last.tpl, 'on the template the style actually holds').toBe('imapsat://{z}/{y}/{x}');
  expect(seen.last.refused, 'a protocol template is not warmed HERE — js/tile-warm.js owns it (#R206)').toBe(true);
  expect(seen.last.warmed, 'so not one <img> was created for it').toBe(0);
  /* ⑤ …and the imagery it declined to warm is warmed by that owner, through a URL the browser CAN load */
  const owner = await page.evaluate(() => {
    const f = window.IntMapSatProto && window.IntMapSatProto.tileUrl;
    return { url: f ? f(2, 0, 2) : null, warmer: typeof window._imPredictivePrefetch };
  });
  expect(owner.warmer, 'satellite prefetch has an owner (js/tile-warm.js)').toBe('function');
  expect(owner.url, 'and it asks for the tile by a URL the browser can load').toMatch(/^https:\/\/[\w.-]+\.arcgisonline\.com\/.+\/2\/0\/2$/);
});

/* ══ #R289 ═══════════════════════════════════════════════════════════════════════════════════
   Ten instructions in one message. The source-level halves are in tests/r289-checks.test.mjs;
   these are the ones only a running browser can answer — a layer that is really on the map, a
   legend control that really redraws it, a popup that really has the state's numbers in it.

   ⚠ APPENDED HERE RATHER THAN GIVEN A SPEC OF ITS OWN, for #R207's reason and #R286's: the boot
   is already paid for in this file, this file is always in the gate, and the core test budget
   (scripts/test-budget.mjs) is at its ceiling — a new spec is charged at p75 ≈ 156 s.

   ⚠ AND IT HAS TO BE A REAL VIEWPORT. The Browser preview pane reports `document.hidden === true`
   and `innerWidth === 0`, so the map never finishes building there and every one of these
   assertions would be about a page that had not started — which is why they are here and not in a
   hand-driven session ([[intmap-headless-preview-limits]]). */
test('R289 ㉑ the coastline is the border line drawn round the water, and the wind offers it once', async () => {
  const r = await page.evaluate(async () => {
    const E = window.IntMapGeoEngine;
    const cb = document.getElementById('cb-coast');
    /* ⚠ THIS FILE IS SERIAL AND THE WIND HAS ALREADY BEEN SWITCHED ON ABOVE (#R276 ⑰–⑲), so the
       latch may already have fired. What the row ships as is a fact about the markup and the default
       list, and it is asserted where it can be — tests/r289-checks ③ and tests/r476-checks ①
       (#R476: it now ships ON). What only a browser can answer is the two things below: the wind
       LEAVES it on, and switching it off STAYS off. */
    const out = { row: !!cb, latched: !!(cb && cb.__windAuto) };
    /* switching the WIND on is what is supposed to offer the coastline — 「風レイヤーオン時は既定でオン」 */
    const w = document.getElementById('dl-wind');
    if (w && !w.checked) { w.checked = true; w.dispatchEvent(new Event('change', { bubbles: true })); }
    await new Promise((s) => setTimeout(s, 4200));   /* the ofm retry ladder: 250/700/1600/3200 ms */
    out.checkedAfterWind = !!(cb && cb.checked);
    const get = (id, prop) => { try { return E.layers.has(id) ? E.layers.getPaint(id, prop) : null; } catch (_) { return null; } };
    out.line = E.layers.has('coast-only-line');
    out.casing = E.layers.has('coast-only-casing');
    out.vis = out.line ? E.layers.getLayout('coast-only-line', 'visibility') : null;
    out.coastColor = get('coast-only-line', 'line-color');
    out.borderColor = get('borders-only-line', 'line-color');
    out.coastWidth = JSON.stringify(get('coast-only-line', 'line-width'));
    out.borderWidth = JSON.stringify(get('borders-only-line', 'line-width'));
    out.coastCasingWidth = JSON.stringify(get('coast-only-casing', 'line-width'));
    out.borderCasingWidth = JSON.stringify(get('borders-only-casing', 'line-width'));
    /* ══ ⚠⚠⚠ (#R477) …AND WHERE IT IS IN THE STACK, WHICH IS THE HALF THAT WAS WRONG ═══════════
       Everything above compares the coastline against the border's OWN paint and every one of them
       was green while 「Wind gustsでCoastlines & shoresが見えない」 was true: the gust field is a
       raster at `raster-opacity` 1 and the coastline was NINE layers under it while the border was
       above it (measured order in tests/r477-checks). Colour, width and casing ladder cannot see
       that. Only the order can.

       ⚠ IT IS ASKED WITHOUT THE WEATHER, ON PURPOSE. What made the gust raster able to bury the
       coastline is not the gust raster — it is that ANY layer added with no `beforeId` lands on top
       (#R26 wrote that sentence) and js/label-occlusion.js's `raise()` only pulls back what is in
       its STACK. So the probe below IS that condition, with no network and no forecast in it. */
    try { E.raw().addLayer({ id: 'r477-probe-top', type: 'background',
      paint: { 'background-color': '#000000', 'background-opacity': 0 } }); } catch (_) {}
    /* the re-assert is debounced 140 ms behind `styledata`/`idle` — wait for the CONDITION, and let
       it fail on its own timeout rather than on a sleep that guessed short */
    const pos = () => E.scene.getStyle().layers.map((l) => l.id);
    const t0 = Date.now();
    while (Date.now() - t0 < 6000) {
      const ids = pos();
      if (ids.indexOf('coast-only-line') > ids.indexOf('r477-probe-top')) break;
      await new Promise((s) => setTimeout(s, 120));
    }
    const ord = pos(); const at = (id) => ord.indexOf(id);
    out.stack = { probe: at('r477-probe-top'), coastLine: at('coast-only-line'),
      coastCasing: at('coast-only-casing'), borderLine: at('borders-only-line'),
      borderCasing: at('borders-only-casing') };
    try { E.layers.remove('r477-probe-top'); } catch (_) {}
    /* ⚠ AND SWITCHING IT OFF MUST STICK — the latch is what makes 「既定でオン」 a default */
    cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
    if (w) { w.checked = false; w.dispatchEvent(new Event('change', { bubbles: true })); }
    await new Promise((s) => setTimeout(s, 200));
    if (w) { w.checked = true; w.dispatchEvent(new Event('change', { bubbles: true })); }
    await new Promise((s) => setTimeout(s, 600));
    out.stayedOff = !cb.checked;
    out.visAfterOff = E.layers.has('coast-only-line') ? E.layers.getLayout('coast-only-line', 'visibility') : null;
    if (w) { w.checked = false; w.dispatchEvent(new Event('change', { bubbles: true })); }
    return out;
  });
  expect(r.row, 'the 基本表示 row exists').toBe(true);
  expect(r.checkedAfterWind, 'the wind layer offers it').toBe(true);
  expect(r.line && r.casing, 'both halves of the line are on the map').toBe(true);
  expect(r.vis).toBe('visible');
  /* 「全く同じ手法で」 — measured against the border's OWN paint, not against a written-down colour */
  expect(r.coastColor, 'the coastline is the border colour').toBe(r.borderColor);
  expect(r.coastWidth, 'and the border width ladder').toBe(r.borderWidth);
  expect(r.coastCasingWidth, 'and the border casing ladder').toBe(r.borderCasingWidth);
  /* (#R477) …and the border's own PLACE. A layer that lands on top is pulled back under the label
     stack; the coastline has to be in that stack, whole, or an opaque data layer erases it. */
  expect(r.stack.probe, 'the probe layer was added').toBeGreaterThanOrEqual(0);
  expect(r.stack.coastLine, `the coastline (${r.stack.coastLine}) is re-asserted above a layer `
    + `added on top of everything (${r.stack.probe}) — this is what an opaque raster is`)
    .toBeGreaterThan(r.stack.probe);
  expect(r.stack.borderLine, 'as the border it is a copy of always was').toBeGreaterThan(r.stack.probe);
  /* a casing is not a layer of its own — it is the underside of one stroke (#R210), so it travels */
  expect(r.stack.coastCasing, 'the coast casing is directly under the coast line')
    .toBe(r.stack.coastLine - 1);
  expect(r.stack.borderCasing, 'and the border casing directly under the border line')
    .toBe(r.stack.borderLine - 1);
  expect(r.stack.coastLine, 'where a border runs along a shore the border is drawn last')
    .toBeLessThan(r.stack.borderLine);
  expect(r.stayedOff, 'a reader who switches it off is not overruled the next time the wind goes on').toBe(true);
  expect(r.visAfterOff).toBe('none');
});

test('R289 ㉒ Chronos names itself, offers a clock, and reads the time back in it', async () => {
  const r = await page.evaluate(async () => {
    const out = {};
    out.title = (document.getElementById('ntl-title') || {}).textContent;
    out.sub = (document.getElementById('ntl-sub') || {}).textContent;
    out.openT = (document.getElementById('ntl-open-t') || {}).textContent;
    out.openS = (document.getElementById('ntl-open-s') || {}).textContent;
    out.before = getComputedStyle(document.getElementById('ntl-title'), '::before').content;
    const z = document.getElementById('ntl-zone');
    out.zoneCount = z ? z.options.length : 0;
    out.zoneFirst = z ? [...z.options].slice(0, 3).map((o) => o.value) : null;
    /* ⚠ THE READ-BACK IS THE HALF THAT CAN BE WRONG. Pick UTC, open the Time tab, ask for 14:30,
       and the instant the kernel holds must be 14:30 UTC — not 14:30 of wherever this runner is. */
    z.value = 'UTC'; z.dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('ntl-mode-time').click();
    const sl = document.getElementById('ntl-slider');
    sl.value = String(14 * 60 + 30); sl.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((s) => setTimeout(s, 250));
    const w = window.IntMapTime.when();
    out.utcHM = String(w.getUTCHours()).padStart(2, '0') + ':' + String(w.getUTCMinutes()).padStart(2, '0');
    out.shown = (document.getElementById('ntl-bigval') || {}).textContent;
    /* …and back to the device's clock, where the same 14:30 means the local one */
    z.value = 'user'; z.dispatchEvent(new Event('change', { bubbles: true }));
    sl.value = String(9 * 60 + 15); sl.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((s) => setTimeout(s, 250));
    const w2 = window.IntMapTime.when();
    out.localHM = String(w2.getHours()).padStart(2, '0') + ':' + String(w2.getMinutes()).padStart(2, '0');
    window.IntMapTime.setNow({ source: 'test' });
    document.getElementById('ntl-mode-year').click();
    return out;
  });
  expect(r.title).toBe('Chronos');
  expect(r.openT).toBe('Chronos');
  expect(r.sub, 'the line under the name says what it operates').toBeTruthy();
  expect(r.openS, 'and so does the collapsed button').toBeTruthy();
  expect(r.before, '「⌛絵文字は削除です。」').toBe('none');
  expect(r.zoneCount, 'device + UTC + map centre + the major zones').toBeGreaterThan(20);
  expect(r.zoneFirst).toEqual(['user', 'UTC', 'map']);
  expect(r.utcHM, 'with UTC chosen, 14:30 means 14:30 UTC').toBe('14:30');
  expect(r.shown, 'and the panel prints the same thing it set').toBe('14:30');
  expect(r.localHM, 'with the device chosen, 09:15 means the device 09:15').toBe('09:15');
});

/* ══ (#R378) 「年/日付/時刻の下に置くのではなく外に、直接年月日時選ぶとこ作って。」 ══════════════
   ⚠ THE ASSERTION IS 「OUTSIDE」, NOT 「PRESENT」. A picker that only appears in one tab would pass
   any check that merely finds the element, so the row is measured in ALL THREE tabs and the instant
   is written from the YEAR tab — the tab that on its own can name nothing smaller than a year.
   ⚠ It is added to this spec rather than to one of its own: #R207 measured that the boot is the
   whole price of a browser file and the assertions are free (tests/durations.json is unchanged). */
test('R378 ① Chronos has a direct year-month-day-hour picker outside the Year/Date/Time tabs, and it writes the master clock', async () => {
  const r = await page.evaluate(async () => {
    const out = {};
    const wait = (ms) => new Promise((s) => setTimeout(s, ms));
    const tl = document.getElementById('news-timeline');
    const jump = document.getElementById('ntl-jump');
    out.exists = !!jump;
    out.type = jump ? jump.type : null;
    out.label = (document.getElementById('ntl-jump-lbl') || {}).textContent;
    out.inModes = jump ? !!jump.closest('#ntl-modes') : null;
    if (tl.classList.contains('collapsed')) document.getElementById('ntl-toggle').click();
    out.shownIn = {};
    for (const m of ['year', 'date', 'time']) {
      document.getElementById('ntl-mode-' + m).click();
      await wait(80);
      out.shownIn[m] = !!jump.offsetParent && getComputedStyle(jump).display !== 'none';
    }
    out.min = jump.min;
    /* WRITE — the whole instant, named from the tab that can only name a year */
    const z = document.getElementById('ntl-zone');
    z.value = 'UTC'; z.dispatchEvent(new Event('change', { bubbles: true }));
    out.kernelMin = window.IntMapTime.min;
    document.getElementById('ntl-mode-year').click();
    jump.value = '1943-08-05T14:30';
    jump.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(700);
    out.setISO = window.IntMapTime.when().toISOString().slice(0, 16);
    out.live = window.IntMapTime.isLive();
    /* READ — a clock moved from anywhere else is reflected back into the field */
    window.IntMapTime.setYear(1972, { source: 'test' });
    await wait(300);
    out.readBack = jump.value;
    /* (#R604) a year still being typed ("0019") is now a LEGAL year, and must mean year 19 —
       `new Date(19,…)` and `Date.UTC(19,…)` are both 1919, which is what it meant before this round */
    jump.value = '0019-03-02T00:00';
    jump.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(700);
    out.clampedMs = window.IntMapTime.when().getTime();
    /* WARNING (#R604) THIS WAS `Date.UTC(min, 0, 1)` AND IT COMPUTED 1901 — the same two-digit-year
       trap the product was being checked for, in the check. An expectation built with the broken
       call cannot see the broken call. The floor comes from the kernel itself now. */
    out.floorMs = (function () { const t = new Date(0); t.setUTCFullYear(window.IntMapTime.min, 0, 1); t.setUTCHours(0, 0, 0, 0); return t.getTime(); })();
    out.typedYear = window.IntMapTime.when().getUTCFullYear();
    window.IntMapTime.setNow({ source: 'test' });
    z.value = 'user'; z.dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('ntl-mode-year').click();
    document.getElementById('ntl-x').click();
    return out;
  });
  expect(r.exists, 'the panel has a direct picker').toBe(true);
  expect(r.type, '「独自UIを作らなくてよい」 — it is the browser’s own control').toBe('datetime-local');
  expect(r.label, 'and the row says what it is').toBeTruthy();
  expect(r.inModes, 'it is not one of the tabs').toBe(false);
  expect(r.shownIn, '「外に」 — every tab can reach it').toEqual({ year: true, date: true, time: true });
  /* WARNING (#R604) THE FLOOR MOVED TO YEAR 1, AND THIS ASSERTION IS WHAT CAUGHT THE BUG.
     floorMs() in js/news-timeline.js was still Date.UTC(YMIN(),0,1), which for year 1 is
     1901-01-01 - the exact two-digit-year trap js/chronos.js had just been fixed for, surviving
     in the SECOND caller. This check saw it because it reads the ATTRIBUTE the control ends up
     with rather than the source that sets it.
     WARNING - and the expected value is DERIVED, not typed: a datetime-local value pads the year
     to four digits, so a floor of 1 is 0001-. A literal here would have to be edited by the next
     round that moves the floor, which is the round that would need this check to fail. */
  /* ══ ⚠⚠⚠ (#R679) THIS CONTROL CANNOT REACH THE KERNEL'S FLOOR ANY MORE, AND THAT IS CORRECT ══
     HTML's date grammar has no sign: a valid date string's year is four-or-more DIGITS, so there is
     no string a `datetime-local` can hold that means 323 BC. Writing `-000322-01-01T00:00` into the
     attribute does not error — the browser discards it as invalid — so the control would silently
     lose its `min` on the round that lowered the floor below zero.
     ⚠ AND THE OLD CLAMP WOULD HAVE BEEN WORSE THAN THE MISSING ATTRIBUTE: `jumpParse` sent any year
     under the KERNEL's floor to the kernel's floor, so typing «0001» into the year segment would
     land the reader in 123,000 BC.
     ⚠ SO THE INVARIANT CHANGED, AND IT IS NOT WEAKER. What must hold is that this control's floor
     is DERIVED from the kernel's rather than typed — the lowest year it can name — and that deep
     time is still reachable, on the Year tab, whose rail carries the whole range (asserted by the
     #R349/#R604 test below). A control that pretended to a syntax the platform does not parse is
     what CONSTITUTION「偽物・ハリボテ禁止」 forbids. */
  expect(r.min, 'the jump control must state the lowest year HTML can express')
    .toBe(String(Math.max(1, r.kernelMin)).padStart(4, '0') + '-01-01T00:00');
  expect(r.setISO, 'with UTC chosen, 1943-08-05 14:30 is that instant').toBe('1943-08-05T14:30');
  expect(r.live, '…and the clock is no longer live').toBe(false);
  expect(r.readBack, 'a clock moved elsewhere is reflected back into the field').toMatch(/^1972-/);
  /* WARNING (#R604) THE CLAIM MOVED WITH THE FLOOR. #R378 clamped a half-typed year because every
     year a keyboard walks through on the way to 1990 (0001, 0019, 0199) was BELOW the floor and so
     illegal; what made it dangerous was that `new Date(19,…)` is 1919, i.e. a real, wrong instant.
     At a floor of 1 those years are legal requests, and the debounce #R378 added is what stops the
     intermediate ones reaching the kernel. So the clamp no longer fires here — and the thing that
     must still be true is the half it was protecting: year 19 must MEAN year 19.
     Measured before the fix: it meant 1919. */
  expect(r.typedYear, 'a two-digit year must name itself, not itself plus 1900').toBe(19);
  expect(r.clampedMs, 'and it is not silently rounded to the floor').not.toBe(r.floorMs);
});

test('R289 ㉓ the merged rows really repaint, and the year colouring really changes the fill', async () => {
  const r = await page.evaluate(async () => {
    const E = window.IntMapGeoEngine;
    const out = {};
    /* ① CO₂: one row, two series. The RAMP must move with the mode or the map paints megatonnes
          through a per-capita scale — the defect the re-assert exists for. */
    const co2 = document.getElementById('bx-wbco2');
    out.co2Name0 = document.querySelector('#lyrrow-wbco2 .bx-name').textContent;
    co2.checked = true; co2.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((s) => setTimeout(s, 2500));
    out.ramp0 = JSON.stringify(window.IntMapWB.rampOf('wbco2'));
    out.code0 = window.IntMapWB.codeOf('wbco2');
    out.fill0 = JSON.stringify(E.layers.has('wbco2-fill') ? E.layers.getPaint('wbco2-fill', 'fill-color') : null);
    const btn = document.querySelector('#data-legend-wbco2 .bx-mode[data-k=\'pc\']');
    out.hasSwitch = !!btn;
    if (btn) btn.click();
    await new Promise((s) => setTimeout(s, 2500));
    out.co2Name1 = document.querySelector('#lyrrow-wbco2 .bx-name').textContent;
    out.ramp1 = JSON.stringify(window.IntMapWB.rampOf('wbco2'));
    out.code1 = window.IntMapWB.codeOf('wbco2');
    out.fill1 = JSON.stringify(E.layers.has('wbco2-fill') ? E.layers.getPaint('wbco2-fill', 'fill-color') : null);
    co2.checked = false; co2.dispatchEvent(new Event('change', { bubbles: true }));
    /* ② NATO: one colour ↔ by accession year */
    const nato = document.getElementById('dl-nato');
    nato.checked = true; nato.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((s) => setTimeout(s, 2500));
    out.natoFill0 = JSON.stringify(E.layers.has('nato-fill') ? E.layers.getPaint('nato-fill', 'fill-color') : null);
    const nb = document.querySelector('#data-legend-nato .nato-style-row button[data-s=\'byYear\']');
    out.natoSwitch = !!nb;
    if (nb) nb.click();
    await new Promise((s) => setTimeout(s, 800));
    out.natoFill1 = JSON.stringify(E.layers.has('nato-fill') ? E.layers.getPaint('nato-fill', 'fill-color') : null);
    out.natoKey = (document.querySelector('#data-legend-nato .dl-yearkey') || {}).textContent || '';
    out.barHidden = (() => { const b = document.querySelector('#data-legend-nato .dl-bar'); return b ? b.style.display : null; })();
    nato.checked = false; nato.dispatchEvent(new Event('change', { bubbles: true }));
    return out;
  });
  expect(r.hasSwitch, 'the CO₂ legend carries the total/per-capita switch').toBe(true);
  expect(r.code0, 'the default mode is the country total').toBe('EN.GHG.CO2.MT.CE.AR5');
  expect(r.code1, 'and the switch really changes the series').toBe('EN.GHG.CO2.PC.CE.AR5');
  expect(r.ramp1, 'the published ramp moves with it').not.toBe(r.ramp0);
  expect(r.fill1, 'and so does the paint the map is actually using').not.toBe(r.fill0);
  expect(r.co2Name1, 'the row is named for the mode it is showing').not.toBe(r.co2Name0);
  expect(r.natoSwitch, 'the NATO legend carries the colouring switch').toBe(true);
  expect(r.natoFill0, 'one colour is one colour').toBe('"#2f6bff"');
  expect(r.natoFill1, 'and by-year is an expression over the accession year').toMatch(/"match",\["to-number",\["get","__y"\]/);
  expect(r.natoKey, 'with a chip per wave').toMatch(/1949/);
  expect(r.barHidden, 'and the flat gradient bar, which describes the OTHER mode, is hidden').toBe('none');
});

test('R289 ㉔ a click on a state answers with that state’s own votes and electors', async () => {
  const r = await page.evaluate(async () => {
    const cb = document.getElementById('dl-uselect');
    cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((s) => setTimeout(s, 3000));
    const E = window.IntMapGeoEngine;
    const out = { layer: E.layers.has('usel-fill'), year: window.IntMapUSElections.year() };
    /* the popup is built from the data, so ask the builder the same question the click does */
    const g = await fetch('data/us-elections.json').then((x) => x.json());
    const e = g.elections.find((x) => x.y === 2024);
    out.ga = e.sv.GA; out.me = e.sv.ME;
    out.stepper = (() => { const b = document.querySelector('#data-legend-uselect .usel-step'); if (!b) return null;
      const c = getComputedStyle(b); return { w: c.width, f: c.fontSize }; })();
    cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
    return out;
  });
  expect(r.layer, 'the election layer is on the map').toBe(true);
  expect(r.year).toBe(2024);
  expect(r.ga.e, 'Georgia 2024: all sixteen to the winner').toEqual([16, 0]);
  expect(r.ga.v, 'and its certified popular vote').toEqual([2663117, 2548017]);
  expect(r.me.e, 'Maine 2024 split its four — 3 and 1').toEqual([1, 3]);
  expect(r.stepper, 'the year stepper exists').toBeTruthy();
  expect(parseFloat(r.stepper.w), '「<>のサイズが小さすぎる」 — it was 30 px').toBeGreaterThanOrEqual(38);
  expect(parseFloat(r.stepper.f), 'and the chevron itself was 13 px').toBeGreaterThanOrEqual(22);
});

test('R289 ㉕ the wind readout names the direction in the reader’s language and points downwind', async () => {
  const r = await page.evaluate(() => {
    /* the readout is driven by the cursor; call the renderer directly with a known sample rather
       than trying to synthesise a hover over a canvas that may still be loading tiles. */
    const out = { pointJp: window.IntMapCompass.point(45, 'jp', 8), pointEn: window.IntMapCompass.point(45, 'en', 8) };
    const wind = window.Wind;
    out.hasSample = !!(wind && wind.sampleAt);
    return out;
  });
  expect(r.pointEn).toBe('NE');
  expect(r.pointJp, '「ちゃんと北東と書くように」').toBe('北東');
  expect(r.hasSample).toBe(true);
});

test('R289 ㉖ the flat map refuses the crossing into space, and the globe still allows it', async () => {
  const r = await page.evaluate(async () => {
    const S = window.IntMapSpace;
    const out = { has: !!(S && S._pushOut) };
    if (!out.has) return out;
    document.getElementById('btn-view-flat').click();
    await new Promise((s) => setTimeout(s, 900));
    /* ⚠ `setZoom` on the flat projection did not land in one call (measured: z stayed 1.70 against
       a floor of 1.20), so the camera is JUMPED and then re-asserted until it is actually there.
       An assertion about «at the floor» that never reached the floor would be measuring nothing. */
    for (let i = 0; i < 8 && !S.atFloor(); i++) {
      try { const C = window.IntMapGeoEngine.camera; C.jumpTo({ zoom: C.getMinZoom() }); } catch (_) {}
      await new Promise((s) => setTimeout(s, 250));
    }
    out.atFloorFlat = S.atFloor();
    for (let i = 0; i < 12; i++) S._pushOut(0.5);   /* six zoom levels of refused zoom-out */
    await new Promise((s) => setTimeout(s, 300));
    out.openedFromFlat = S.isOpen();
    document.getElementById('btn-view-globe').click();
    await new Promise((s) => setTimeout(s, 1200));
    /* ⚠ `setZoom` on the flat projection did not land in one call (measured: z stayed 1.70 against
       a floor of 1.20), so the camera is JUMPED and then re-asserted until it is actually there.
       An assertion about «at the floor» that never reached the floor would be measuring nothing. */
    for (let i = 0; i < 8 && !S.atFloor(); i++) {
      try { const C = window.IntMapGeoEngine.camera; C.jumpTo({ zoom: C.getMinZoom() }); } catch (_) {}
      await new Promise((s) => setTimeout(s, 250));
    }
    out.atFloorGlobe = S.atFloor();
    for (let i = 0; i < 12; i++) S._pushOut(0.5);
    await new Promise((s) => setTimeout(s, 400));
    out.openedFromGlobe = S.isOpen();
    if (S.isOpen()) S.close();
    return out;
  });
  expect(r.has, 'the space view exposes its own gesture integral').toBe(true);
  expect(r.atFloorFlat, 'the flat camera really is at its zoom floor').toBe(true);
  expect(r.openedFromFlat, '「Flat地図では、ズームし続ければ宇宙へ行く機能を無効に。」').toBe(false);
  /* ⚠ AND THE OTHER HALF: this must be a REFUSAL, not a broken trigger. The same gesture on the
     globe still crosses over, or the assertion above would pass for the wrong reason. */
  expect(r.atFloorGlobe).toBe(true);
  expect(r.openedFromGlobe, 'the globe still leads to space').toBe(true);
});

/* ══ (#R290) THE CLAIMS THAT ONLY A BROWSER CAN SETTLE ═════════════════════════════════════════
   Three of this round's defects were invisible to a source-level check because each one was a
   fact about what the page ENDED UP with, not about what any one file says:
     · `window.IntMapTimeZones` had six members declared across two blocks of js/layer-packs.js and
       three on the page, because the second block assigned the name instead of extending it —
       measured, Object.keys() was ['highlight','highlighted','clear'];
     · the collapsed Chronos button said 「過去を表示中」 for an instant in the FUTURE;
     · the layer-search box scrolls with its list (#R23), so typing in it while scrolled down
       filtered a list whose top — and whose search box — were off-screen.                       */
test('R290 ㉗ the time-zone accessor survives to the page, and Chronos names the side of now', async () => {
  const r = await page.evaluate(async () => {
    const out = { keys: Object.keys(window.IntMapTimeZones || {}).sort() };
    try { await window.IntMapTimeZones.ensure(); } catch (_) {}
    out.ready = !!(window.IntMapTimeZones.ready && window.IntMapTimeZones.ready());
    out.tokyo = window.IntMapTimeZones.offsetAt(139.7, 35.7);
    out.newYork = window.IntMapTimeZones.offsetAt(-74.0, 40.7);
    const os = document.getElementById('ntl-open-s');
    window.IntMapTime.set(new Date(Date.now() + 36 * 3600e3), { allowFuture: true, source: 'test' });
    out.future = os.textContent;
    window.IntMapTime.set(new Date(Date.now() - 36 * 3600e3), { source: 'test' });
    out.past = os.textContent;
    window.IntMapTime.setNow({ source: 'test' });
    out.applied = !!document.getElementById('ntl-synced');
    return out;
  });
  expect(r.keys, 'one object, both publishers').toEqual(['clear', 'ensure', 'highlight', 'highlighted', 'offsetAt', 'ready']);
  expect(r.ready).toBe(true);
  expect(r.tokyo, 'Natural Earth’s STANDARD offset for Tokyo').toBe(9);
  expect(r.newYork).toBe(-5);
  expect(r.future, '「未来を見てるときに『過去を表示中』と出てくる」').toMatch(/future|未来|Zukunft|Будущее|futuro/i);
  expect(r.past).toMatch(/past|過去|Vergangenheit|Прошлое|pasado/i);
  expect(r.future).not.toMatch(/tap|タップ/i);
  expect(r.applied, '「反映内容を表示する箇所はいらない」').toBe(false);
});

/* ⚠⚠ (#R296) THE CLASSIC PANEL THIS MEASURED NO LONGER OPENS — 「レイヤー選択欄はclassic dropdownを
   完全削除。（右サイドバー形式に一本化し、設定から該当項目を削除。）」 The `.show` class this test added
   by hand is gone from the stylesheet, and so is `#layer-search-wrap` (its module went with it).
   What #R290 ㉘ was FOR — 「検索欄が見えない位置にあるまま絞り込みが起きる」 — still applies to the
   surviving box, so the check follows it to the tile sidebar rather than being deleted. */
test('R290 ㉘ / R296 the surviving layer-search box brings itself to the top of its own scroller', async () => {
  const r = await page.evaluate(async () => {
    const out = { classicGone: !document.getElementById('layer-search-wrap') };
    /* the classic panel cannot be shown at all any more — that IS the requirement */
    const dd = document.getElementById('layer-dropdown');
    dd.classList.add('show');
    out.stillHidden = getComputedStyle(dd).display === 'none';
    dd.classList.remove('show');

    const SB = window.IntMapLayerSidebar;
    if (SB && SB.apply) SB.apply();
    await new Promise((s) => setTimeout(s, 900));
    const sb = document.getElementById('layer-sidebar-r');
    if (!sb) return Object.assign(out, { noSidebar: true });
    if (!sb.classList.contains('open') && SB.toggle) { SB.toggle(); await new Promise((s) => setTimeout(s, 700)); }
    const box = sb.querySelector('.lsr-search');
    const sc = box && box.closest('[class]') && [...sb.querySelectorAll('*')].find((e) => {
      const cs = getComputedStyle(e); return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && e.contains(box);
    });
    if (!box || !sc) return Object.assign(out, { noBox: !box, noScroller: !sc });
    out.scrollable = sc.scrollHeight > sc.clientHeight + 2;
    if (!out.scrollable) return out;
    sc.scrollTop = sc.scrollHeight - sc.clientHeight - 5;
    out.boxTopBefore = Math.round(box.getBoundingClientRect().top - sc.getBoundingClientRect().top);
    const inp = box.querySelector('input');
    inp.value = 'wind'; inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((s) => setTimeout(s, 900));
    out.boxTopAfter = Math.round(box.getBoundingClientRect().top - sc.getBoundingClientRect().top);
    out.padTop = Math.round(parseFloat(getComputedStyle(sc).paddingTop) || 0);
    inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true }));
    return out;
  });
  expect(r.classicGone, 'the classic panel’s search box is gone with the panel').toBe(true);
  expect(r.stillHidden, 'and the panel cannot be shown even by adding the old class').toBe(true);
  if (r.noSidebar || r.noBox || r.noScroller || r.scrollable === false) return;   /* nothing to measure here */
  expect(r.boxTopBefore, 'the box starts above the visible area').toBeLessThan(-40);
  expect(r.boxTopAfter, 'and typing brings it to the top').toBeLessThanOrEqual(r.padTop + 8);
  expect(r.boxTopAfter).toBeGreaterThanOrEqual(-4);
});
/* ══════════════════════════════════════════════════════════════════════════════════════════════
   (#R291) THE DIRECTIONS PANEL — what only a real page can answer
   ──────────────────────────────────────────────────────────────────────────────────────────────
   §24.1's list is answered in Node (tests/r291-checks.test.mjs) because the store, the provider
   table, the render layer and the export are pure. What is left is the part that IS a page: the
   entry in Layers → Tools, the combobox keyboard, the bottom sheet, and the map's own layers.

   ⚠ THE ROUTERS ARE MOCKED. 「外部APIを用いる新規テストは最小限とし、大部分はモックまたは純粋関数で
   検証する」 — and the hermetic policy blocks every external host anyway, so a real OSRM call could
   only ever be a flake. `page.route` handlers take priority over the context's blanket block.
   ⚠ AND THEY ARE INSTALLED ONCE, on the shared page, rather than per test — this file boots the
   app exactly once and every assertion below rides that boot (#R207: the assertions are free, the
   boot is the whole price).
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
const R291_OSRM = {
  code: 'Ok',
  waypoints: [{ distance: 12 }, { distance: 20 }],
  routes: [
    {
      duration: 2160, distance: 31000,
      geometry: { type: 'LineString', coordinates: [[139.767, 35.681], [139.70, 35.60], [139.638, 35.4658]] },
      legs: [{ duration: 2160, steps: [
        { distance: 400, name: 'Chuo-dori', maneuver: { type: 'depart', modifier: '' } },
        { distance: 12000, name: 'Metropolitan Expressway', ref: 'C1', maneuver: { type: 'turn', modifier: 'right' },
          intersections: [{ lanes: [{ valid: false }, { valid: true }, { valid: true }] }] },
        { distance: 0, name: '', maneuver: { type: 'arrive', modifier: 'left' } },
      ] }],
    },
    {
      duration: 2460, distance: 39000,
      geometry: { type: 'LineString', coordinates: [[139.767, 35.681], [139.85, 35.58], [139.638, 35.4658]] },
      legs: [{ duration: 2460, steps: [
        { distance: 500, name: 'Route 15', ref: 'R15', maneuver: { type: 'depart', modifier: '' } },
        { distance: 0, name: '', maneuver: { type: 'arrive', modifier: 'right' } },
      ] }],
    },
  ],
};
const R291_GEO = {
  results: [
    { id: 1, name: 'Springfield', latitude: 39.799, longitude: -89.644, country: 'United States', admin1: 'Illinois', population: 116250, feature_code: 'PPLA' },
    { id: 2, name: 'Springfield', latitude: 42.101, longitude: -72.590, country: 'United States', admin1: 'Massachusetts', population: 154758, feature_code: 'PPLA2' },
    { id: 3, name: 'Springfield', latitude: 37.215, longitude: -93.298, country: 'United States', admin1: 'Missouri', population: 167882, feature_code: 'PPLA2' },
  ],
};
let r291Osrm = 0;                       /* how many road requests the app has actually made */
async function r291Mock() {
  r291Osrm = 0;
  await page.route(/router\.project-osrm\.org|routing\.openstreetmap\.de/, async (route) => {
    r291Osrm++;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(R291_OSRM) });
  });
  await page.route(/geocoding-api\.open-meteo\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(R291_GEO) }));
  await page.route(/nominatim\.openstreetmap\.org/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
}
/* (tools-out-of-layers) the door is the toolbar's 「ツール ▾」 now — the Layers panel holds no tool row. A row press
   closes the menu, so every press opens it first, the way a reader does. */
async function toolsMenuOpen() {
  /* (tools-split) the rows live in 「その他のツール ▾」 left of Tools ▾ */
  if (!(await page.evaluate(() => document.querySelector('.more-tools-container').classList.contains('open')))) await page.click('#btn-more-tools');
  await page.waitForSelector('#more-tools-dropdown .lst-toolrow', { state: 'visible', timeout: 30_000 });
}
const R291_ROW = '#more-tools-dropdown .lst-toolrow[data-act="tool.directions"]';
async function r291Open() {
  await toolsMenuOpen();
  await page.locator(R291_ROW).click();
  await page.waitForFunction(() => !!(window.IntMapRouteUI && window.IntMapRouteUI.isOpen()), null, { timeout: 20_000 });
}
/* every test below rides the same boot, but any one of them may also be run alone with `-g` —
   so the ones that need the panel say so instead of inheriting it from the test before. */
async function r291Ensure() {
  await r291Mock();
  const up = await page.evaluate(() => !!(window.IntMapRouteUI && window.IntMapRouteUI.isOpen()));
  if (!up) await r291Open();
}
async function r291Route() {
  await r291Ensure();
  await page.evaluate(async () => {
    const S = window.IntMapRouteStore;
    S.setPlace('from', { lng: 139.7671, lat: 35.6812, name: 'Tokyo Station', kind: 'station' });
    S.setPlace('to', { lng: 139.6380, lat: 35.4658, name: 'Yokohama Station', kind: 'station' });
    await window.IntMapRouteUI._recompute();
  });
  await page.waitForFunction(() => window.IntMapRouteStore.hasRoute(), null, { timeout: 20_000 });
}

test('R291 ① Tools carries Directions, and the keyboard opens it', async () => {
  await r291Mock();
  const row = page.locator(R291_ROW);
  await toolsMenuOpen();
  await expect(row).toBeVisible();
  await expect(row).toContainText(/Directions/);
  /* ⚠ 「マウス、タッチ、キーボードの全てで開ける」 — a <button> is what makes that true by
     construction, and Enter on a focused row is the keyboard path. */
  expect(await row.evaluate((b) => b.tagName)).toBe('BUTTON');
  await row.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !!(window.IntMapRouteUI && window.IntMapRouteUI.isOpen()), null, { timeout: 20_000 });
  await expect(page.locator('#route-panel')).toBeVisible();
  /* (tools-out-of-layers) the panel focuses its first field 60 ms after opening (js/routing-ui.js), and that focus makes it
     the panel being used — above the toolbar's menu. A reader's next press comes after it; so does this one. */
  await page.waitForFunction(() => !!(document.activeElement && document.activeElement.closest('#route-panel')), null, { timeout: 5_000 })
    .catch(() => { /* a panel opened with its start already chosen does not take the focus */ });
  /* pressing it again closes the PANEL — and a second press must never build a second one */
  const before = await page.locator('#route-panel').count();
  await toolsMenuOpen(); await row.click(); await page.waitForTimeout(400);
  await toolsMenuOpen(); await row.click(); await page.waitForTimeout(1200);
  expect(await page.locator('#route-panel').count(), 'a second press must not build a second panel').toBe(before);
  await expect(page.locator('#route-panel')).toBeVisible();
});

test('R291 ② the place search offers candidates and the keyboard picks one', async () => {
  await r291Ensure();
  const input = page.locator('#route-panel .rtp-field[data-f="from"] input');
  await input.click();
  await input.fill('');
  /* ⚠ TYPING MUST NOT ROUTE (§23). The counter is reset here and checked after the keystrokes. */
  await page.evaluate(() => { window.__r291Before = document.querySelectorAll('.rt-alt').length; });
  await input.type('Springfield', { delay: 40 });
  /* ⚠ (#R298) WAIT FOR THE LIST, NOT FOR ITS FIRST ROW. The field now shows the SHIPPED place index
     the instant it matches and merges the network's answer into it when that lands (「打鍵のたびに
     候補を『検索中…』で消していた」), so the first `.rtp-sug` appears in milliseconds and this used to
     count one row and stop. The property #R291 pins — an ambiguous name offers more than one — is
     unchanged and is still required within the same fifteen seconds; only the moment it is sampled
     moved to when the list has actually filled. */
  await page.waitForFunction(() => document.querySelectorAll('#rtp-suggest .rtp-sug').length > 1, null, { timeout: 15_000 });
  const rows = page.locator('#rtp-suggest .rtp-sug');
  expect(await rows.count(), 'an ambiguous name must offer more than one row (§4.1)').toBeGreaterThan(1);
  /* each row is distinguishable — the admin area is what tells three Springfields apart */
  await expect(rows.first()).toContainText(/Illinois|Massachusetts|Missouri/);
  expect(await input.getAttribute('aria-expanded')).toBe('true');
  /* ArrowDown moves the active option; Enter confirms it */
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const active = await input.getAttribute('aria-activedescendant');
  expect(active, 'the combobox must name its active option').toMatch(/^rtp-sug-\d+$/);
  const chosen = (await page.locator('#' + active + ' b').innerText()).trim();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  expect(await input.inputValue()).toBe(chosen);
  expect(await page.evaluate(() => !!window.IntMapRouteStore.get().from.place), 'the pick is confirmed').toBe(true);
  await expect(page.locator('#rtp-suggest')).toBeHidden();
  /* Escape closes the list without confirming anything */
  await input.fill(''); await input.type('Spring', { delay: 30 });
  await page.waitForSelector('#rtp-suggest .rtp-sug', { timeout: 15_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#rtp-suggest')).toBeHidden();
  await expect(page.locator('#route-panel')).toBeVisible();   /* the first Escape closed the LIST, not the panel */
  /* ⚠ and editing the field invalidated the confirmed place, so nothing was routed from stale coords */
  expect(await page.evaluate(() => window.IntMapRouteStore.get().from.place)).toBe(null);
});

test('R291 ③ a route draws, its alternatives are selectable from the card and from the map', async () => {
  await r291Route();
  const cards = page.locator('#route-panel .rt-alt');
  expect(await cards.count()).toBe(2);
  await expect(cards.first()).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#route-panel .rtp-summary')).toContainText(/36 min/);
  /* the second card selects, and the STORE follows — which is what Atlas reads */
  await cards.nth(1).click();
  await page.waitForTimeout(300);
  await expect(cards.nth(1)).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => window.IntMapRouteStore.get().sel)).toBe(1);
  /* …and the map drives the card the same way (§10) — this is the tap on the line */
  await page.evaluate(() => window.IntMapRouting.selectAlt(0, window.IntMapRouteStore.get().routeSetId));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.IntMapRouteStore.get().sel)).toBe(0);
  await expect(page.locator('#route-panel .rt-alt').first()).toHaveAttribute('aria-checked', 'true');
  /* a turn is a real button, and picking one highlights it */
  const steps = page.locator('#route-panel .rt-step');
  expect(await steps.count()).toBeGreaterThan(1);
  expect(await steps.first().evaluate((b) => b.tagName)).toBe('BUTTON');
  await steps.nth(1).click(); await page.waitForTimeout(200);
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(1)).toContainText(/Lanes: use 2, 3 of 3/);
  /* the honest note is present, and it is the one that matters most */
  await expect(page.locator('#route-panel .rt-note')).toContainText(/live traffic is not included/i);
});

test('R291 ④ the map really draws it: lettered waypoints, a touch target, and a fit that misses the panel', async () => {
  const r = await page.evaluate(async () => {
    const GE = window.IntMapGeoEngine;
    const t0 = Date.now();
    while (Date.now() - t0 < 20000 && !GE.canDraw()) await new Promise((s) => setTimeout(s, 200));
    if (!GE.canDraw()) return { skipped: 'the style never became ready' };
    window.IntMapRouting.ensureLayers();
    await new Promise((s) => setTimeout(s, 300));
    const d = GE.layers.sourceData('imroute-src') || { features: [] };
    const props = d.features.map((f) => f.properties || {});
    return {
      layers: ['imroute-cas', 'imroute-walk', 'imroute-rail', 'imroute-wp', 'imroute-durlab', 'imroute-hit']
        .filter((id) => GE.layers.has(id)),
      wp: props.filter((p) => p.wp).map((p) => p.wp),
      alts: [...new Set(props.filter((p) => p.alt != null).map((p) => p.alt))].sort(),
      hitWidth: GE.layers.getPaint ? GE.layers.getPaint('imroute-hit', 'line-width') : null,
      clickable: GE.events.clickLayers().filter((x) => /imroute/.test(x)),
    };
  });
  if (r.skipped) { test.skip(true, r.skipped); return; }
  expect(r.layers).toContain('imroute-wp');
  expect(r.layers).toContain('imroute-hit');
  /* ⚠ A AND B, NOT TWO COLOURED DOTS (§5.1) */
  expect(r.wp).toEqual(['A', 'B']);
  expect(r.alts, 'both alternatives are on the map, each tagged with its index').toEqual([0, 1]);
  /* ⚠ (#R298) THE WIDTH IS A ZOOM RAMP NOW, SO THE QUESTION IS ABOUT ITS SMALLEST STOP. 22 px was a
     constant, and WCAG 2.2 asks for 44 — but widening it everywhere would make two alternatives that
     lie a few pixels apart at world zoom impossible to tell apart by tapping. So it runs 22 at z10 to
     44 at z14, and what this test pins is unchanged: the invisible target is never narrower than a
     finger's worth, at any zoom the ramp can produce. */
  /* `['interpolate',['linear'],['zoom'], z1,w1, z2,w2, …]` — the widths are the odd slots after the input */
  const hitStops = Array.isArray(r.hitWidth)
    ? r.hitWidth.slice(3).filter((v, i) => i % 2 === 1 && typeof v === 'number')
    : [Number(r.hitWidth)];
  expect(hitStops.length, 'the width is a number or a zoom ramp of numbers').toBeGreaterThan(0);
  const narrowest = Math.min(...hitStops);
  expect(narrowest, 'the invisible touch target is wider than a finger at every zoom').toBeGreaterThanOrEqual(20);
  expect(r.clickable).toContain('imroute-hit');
});

/* ⚠⚠ ⑤ (#R296) THE READER REVERSED THIS ────────────────────────────────────────────────────────
   #R291 read §2.2 as 「the panel's × must not destroy the route」. 「経路機能を閉じても地図に経路が
   残り続けるのをやめろ」 says the opposite in as many words, so what is measured is inverted: closing
   takes the route off the map, the ENDPOINTS survive it, and 「経路を消去」 still clears WITHOUT closing. */
test('R291 ⑤ / R296 closing the panel takes the route with it; the endpoints stay', async () => {
  await page.locator('#route-panel .rtp-closeb').click();
  await expect(page.locator('#route-panel')).toBeHidden();
  expect(await page.evaluate(() => window.IntMapRouteStore.hasRoute()), 'the route goes with the panel').toBe(false);
  /* the endpoints are what makes re-opening a continuation rather than a blank form */
  expect(await page.evaluate(() => {
    const s = window.IntMapRouteStore.get();
    return [s.from.place && s.from.place.name, s.to.place && s.to.place.name];
  })).toEqual(['Tokyo Station', 'Yokohama Station']);
  /* re-opening shows the same journey, ready to recompute */
  await toolsMenuOpen();
  await page.locator(R291_ROW).click();
  await page.waitForFunction(() => !!(window.IntMapRouteUI && window.IntMapRouteUI.isOpen()), null, { timeout: 20_000 });
  expect(await page.locator('#route-panel .rtp-field[data-f="to"] input').inputValue()).toBe('Yokohama Station');
  /* …and 「経路を消去」 clears without closing */
  await r291Route();
  expect(await page.evaluate(() => window.IntMapRouteStore.hasRoute())).toBe(true);
  await page.locator('#route-panel .rtp-clear').click();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.IntMapRouteStore.hasRoute())).toBe(false);
  expect(await page.evaluate(() => window.IntMapRouteUI.isOpen()), 'clearing does not close').toBe(true);
  expect(await page.locator('#route-panel .rt-alt').count()).toBe(0);
  /* ⚠ these specs ride one boot in order, so this one hands the next a page with a route on it —
     the state ④ left before this test started clearing things to make its point. */
  await r291Route();
});

test('R291 ⑥ stops: added, reordered by keyboard, and reversed WITH the itinerary', async () => {
  await r291Route();
  await page.locator('#route-panel .rtp-addvia').click();
  await page.locator('#route-panel .rtp-addvia').click();
  await page.evaluate(() => {
    const S = window.IntMapRouteStore;
    S.setPlace(0, { lng: 139.70, lat: 35.55, name: 'Kawasaki' });
    S.setPlace(1, { lng: 139.62, lat: 35.50, name: 'Tsurumi' });
    window.IntMapRouteUI._render();
  });
  const order = () => page.evaluate(() => [...document.querySelectorAll('#route-panel .rtp-field')].map((f) => f.dataset.f + '=' + f.querySelector('input').value));
  expect(await order()).toEqual(['from=Tokyo Station', 'via:0=Kawasaki', 'via:1=Tsurumi', 'to=Yokohama Station']);
  /* the letters beside the fields are the letters on the map */
  expect(await page.evaluate(() => [...document.querySelectorAll('#route-panel .rtp-mark')].map((m) => m.textContent)))
    .toEqual(['A', '1', '2', 'B']);
  /* ⚠ KEYBOARD REORDER, not only drag (§5.2) */
  await page.locator('#route-panel .rtp-field[data-f="via:1"] .rtp-up').click();
  await page.waitForTimeout(200);
  expect(await order()).toEqual(['from=Tokyo Station', 'via:0=Tsurumi', 'via:1=Kawasaki', 'to=Yokohama Station']);
  /* ⚠ AND SWAP REVERSES THE WHOLE JOURNEY (§5.3) */
  await page.locator('#route-panel .rtp-swap').click();
  await page.waitForTimeout(300);
  expect(await order()).toEqual(['from=Yokohama Station', 'via:0=Kawasaki', 'via:1=Tsurumi', 'to=Tokyo Station']);
  /* with a stop, this provider returns no alternatives — and the panel SAYS so rather than showing one silently */
  await page.waitForFunction(() => window.IntMapRouteStore.get().request.state !== 'loading', null, { timeout: 20_000 });
});

test('R291 ⑦ an unreachable router is an error with a way forward, not an empty panel', async () => {
  await r291Ensure();
  await page.unroute(/router\.project-osrm\.org|routing\.openstreetmap\.de/);
  await page.route(/router\.project-osrm\.org|routing\.openstreetmap\.de/, (route) => route.abort('failed'));
  await page.evaluate(async () => {
    const S = window.IntMapRouteStore;
    while (S.get().via.length) S.removeVia(S.get().via.length - 1);
    S.setPlace('from', { lng: 2.35, lat: 48.85, name: 'Paris' });
    S.setPlace('to', { lng: 4.9, lat: 52.37, name: 'Amsterdam' });
    await window.IntMapRouteUI._recompute();
  });
  await page.waitForSelector('#route-panel .rtp-err', { timeout: 30_000 });
  const err = page.locator('#route-panel .rtp-err');
  await expect(err).toHaveAttribute('role', 'alert');
  await expect(err).toContainText(/unreachable|NOT computed|timed out/i);
  await expect(err.locator('.rtp-act')).toHaveCount(1);
  await expect(err.locator('.rtp-act')).toContainText(/Try again/i);
  /* the retry really retries */
  await page.unroute(/router\.project-osrm\.org|routing\.openstreetmap\.de/);
  await r291Mock();
  await err.locator('.rtp-act').click();
  await page.waitForFunction(() => window.IntMapRouteStore.hasRoute(), null, { timeout: 20_000 });
});

test('R291 ⑧ on a 320 px phone it is a bottom sheet that does not overflow', async () => {
  await r291Route();          /* the sheet is measured WITH answers in it — an empty one proves nothing */
  const before = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.IntMapRouteUI._render(); });
  const m = await page.evaluate(() => {
    const el = document.getElementById('route-panel');
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const grip = getComputedStyle(el.querySelector('.rtp-grip')).display;
    /* ⚠ THE RULE IS 「横方向にはみ出さない」, AND A SCROLLER IS HOW WIDE CONTENT OBEYS IT.
       The footer's chip strip scrolls sideways inside its own box; its children legitimately extend
       past the viewport, and measuring them would forbid the very pattern that fixes the problem.
       What must hold is that every element is inside the viewport OR inside a horizontal scroller
       that is itself inside the viewport — and that the PAGE never scrolls sideways. */
    const inScroller = (n) => { for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
    let worst = 0;
    el.querySelectorAll('*').forEach((n) => { const b = n.getBoundingClientRect(); if (b.width && !inScroller(n)) worst = Math.max(worst, b.right); });
    const tap = [...el.querySelectorAll('button:not([hidden])')]
      .map((b) => { const bb = b.getBoundingClientRect(); return { c: (b.className || '') + '', w: bb.width, h: bb.height }; })
      .filter((x) => x.w > 0 && !/rtp-tab|rt-step|rt-alt/.test(x.c));
    const fonts = [...el.querySelectorAll('.rtp-summary, .rtp-in, .rt-alt-main, .rt-step-tx, .rtp-chip')]
      .map((n) => parseFloat(getComputedStyle(n).fontSize)).filter((x) => x > 0);
    return {
      left: Math.round(r.left), width: Math.round(r.width), bottom: Math.round(r.bottom),
      pos: cs.position, grip, worst: Math.round(worst),
      docScroll: document.documentElement.scrollWidth, inner: window.innerWidth,
      minTap: tap.length ? Math.min(...tap.map((x) => Math.min(x.w, x.h))) : null,
      minFont: fonts.length ? Math.min(...fonts) : null,
      detent: el.getAttribute('data-detent'),
    };
  });
  expect(m.pos, 'the sheet is fixed to the bottom of the screen').toBe('fixed');
  expect(m.grip, 'a phone sheet has a grip to drag').toBe('block');
  expect(m.left).toBe(0);
  expect(m.width).toBe(320);
  expect(m.worst, 'nothing may reach past a 320 px viewport').toBeLessThanOrEqual(321);
  expect(m.docScroll, 'and the page itself must not scroll sideways').toBeLessThanOrEqual(m.inner + 1);
  expect(m.minTap, 'every button a finger has to hit is at least 44 px (WCAG 2.2)').toBeGreaterThanOrEqual(44);
  expect(m.minFont, '「10～11pxの主要文字を使わない」').toBeGreaterThanOrEqual(13);
  expect(['min', 'mid', 'full']).toContain(m.detent);
  /* the detents really change the height, and the two smaller ones leave the map alone */
  const heights = await page.evaluate(async () => {
    const out = {};
    for (const d of ['min', 'mid', 'full']) {
      window.IntMapRouteUI._el().setAttribute('data-detent', d);
      await new Promise((r) => setTimeout(r, 420));
      out[d] = Math.round(window.IntMapRouteUI._el().getBoundingClientRect().height);
    }
    return out;
  });
  expect(heights.min).toBeLessThan(heights.mid);
  expect(heights.mid).toBeLessThan(heights.full);
  expect(heights.min, 'the smallest detent leaves most of the map visible').toBeLessThan(220);
  /* ⚠ AND NOTHING IS DRAWN ON TOP OF IT. A z-index is a claim; `elementFromPoint` is the
     measurement. Before the `body.rtp-open` rules existed, the app's own bottom sheet, the FAB
     column and the base-map square all answered here instead of the panel. */
  const covered = await page.evaluate(async () => {
    window.IntMapRouteUI._el().setAttribute('data-detent', 'full');
    await new Promise((r) => setTimeout(r, 500));
    const el = window.IntMapRouteUI._el();
    const r = el.getBoundingClientRect();
    const probe = [[0.5, 0.06], [0.5, 0.3], [0.5, 0.6], [0.12, 0.3], [0.88, 0.3], [0.5, 0.92]];
    return probe.map(([fx, fy]) => {
      const x = Math.round(r.left + r.width * fx), y = Math.round(r.top + r.height * fy);
      const n = document.elementFromPoint(x, y);
      return { at: fx + ',' + fy, inPanel: !!(n && el.contains(n)), who: n ? (n.tagName + '.' + String(n.className).slice(0, 30)) : 'null' };
    });
  });
  const blocked = covered.filter((c) => !c.inPanel);
  expect(blocked, 'something is drawn over the sheet: ' + JSON.stringify(blocked)).toEqual([]);
  /* ⚠ AND THE ROUTES ARE ACTUALLY ON SCREEN AT THE MIDDLE DETENT. The point of a directions sheet
     is the answers; at 62dvh the pinned search block alone was taller than the sheet and the
     alternative cards had nowhere to be drawn. This measures the card, not the rule. */
  const cardsVisible = await page.evaluate(async () => {
    window.IntMapRouteUI._el().setAttribute('data-detent', 'mid');
    await new Promise((r) => setTimeout(r, 500));
    const cards = [...document.querySelectorAll('#route-panel .rt-alt')];
    const body = document.querySelector('#route-panel .rtp-body').getBoundingClientRect();
    return { n: cards.length, bodyH: Math.round(body.height),
             onScreen: cards.filter((c) => { const r = c.getBoundingClientRect(); return r.height > 20 && r.top < window.innerHeight && r.bottom > body.top; }).length };
  });
  expect(cardsVisible.bodyH, 'the sheet must leave room for the answers').toBeGreaterThan(80);
  expect(cardsVisible.onScreen, 'at least one route option must be visible at the middle detent').toBeGreaterThanOrEqual(1);
  /* and the app's own bottom sheet has stepped aside rather than fighting it */
  const sidebarOut = await page.evaluate(() => {
    const sb = document.querySelector('.sidebar');
    return sb ? sb.getBoundingClientRect().top >= window.innerHeight - 2 : true;
  });
  expect(sidebarOut, 'the app’s own bottom sheet must yield while directions is open').toBe(true);
  await page.setViewportSize(before);
  await page.waitForTimeout(500);
});

test('R291 ⑨ the route survives a base-map switch, and reads on light, dark and satellite', async () => {
  await r291Route();
  const paint = async () => page.evaluate(() => {
    const GE = window.IntMapGeoEngine;
    if (!GE.canDraw() || !GE.layers.has('imroute-cas')) return null;
    const d = GE.layers.sourceData('imroute-src') || { features: [] };
    return { lines: d.features.filter((f) => f.geometry.type === 'LineString').length,
             casing: GE.layers.getPaint('imroute-cas', 'line-color') };
  });
  const before = await paint();
  if (!before) { test.skip(true, 'the style never became ready'); return; }
  expect(before.lines).toBeGreaterThan(0);
  await page.evaluate(() => window.IntMapOS.exec('view.base.sat', { source: 'test' }));
  await page.waitForTimeout(2500);
  const after = await paint();
  expect(after && after.lines, 'the route must still be drawn after a base-map switch (§11.3)').toBeGreaterThan(0);
  /* the casing is a solid white outline — that is what makes the line readable on imagery */
  expect(String(after.casing)).toMatch(/#ffffff|rgb\(255,\s*255,\s*255\)/i);
  await page.evaluate(() => window.IntMapOS.exec('view.base.map', { source: 'test' }));
  await page.waitForTimeout(1500);
});

test('R291 ⑩ every control has an accessible name, and the panel is a labelled dialog', async () => {
  await r291Ensure();
  const a = await page.evaluate(() => {
    const el = document.getElementById('route-panel');
    const named = (n) => !!(n.getAttribute('aria-label') || n.getAttribute('aria-labelledby')
      || (n.textContent || '').trim() || (n.labels && n.labels.length));
    const unnamed = [...el.querySelectorAll('button, input, select')].filter((n) => !named(n))
      .map((n) => n.className + '|' + n.tagName);
    return {
      role: el.getAttribute('role'), labelled: el.getAttribute('aria-labelledby'),
      title: (document.getElementById('rtp-title') || {}).textContent,
      unnamed,
      modes: [...el.querySelectorAll('.rtp-mode')].map((b) => b.getAttribute('aria-pressed')),
      tabs: [...el.querySelectorAll('[role="tab"]')].length,
      live: [...el.querySelectorAll('[aria-live]')].length,
    };
  });
  expect(a.role).toBe('dialog');
  expect(a.labelled).toBe('rtp-title');
  expect((a.title || '').trim().length).toBeGreaterThan(0);
  expect(a.unnamed, 'controls with no accessible name: ' + a.unnamed.join(', ')).toEqual([]);
  expect(a.modes.filter((x) => x === 'true')).toHaveLength(1);
  expect(a.tabs).toBe(3);
  expect(a.live).toBeGreaterThan(0);
  /* Escape closes the panel and puts focus back where it came from (§19) */
  await page.locator('#route-panel .rtp-tab[data-tab="opts"]').click();
  await expect(page.locator('#rtp-p-opts')).toBeVisible();
  await page.locator('#route-panel .rtp-tab[data-tab="ana"]').press('ArrowRight');
  await page.waitForTimeout(200);
  await expect(page.locator('#rtp-p-route')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await expect(page.locator('#route-panel')).toBeHidden();
  /* ⚠ (#R296) Escape is a CLOSE, and closing now takes the route with it — 「経路機能を閉じても
     地図に経路が残り続けるのをやめろ」. What §19 asks of Escape is that it be the SAME act as the ×,
     and that is what this now checks: the panel is hidden and the map is clean, by one path. */
  expect(await page.evaluate(() => window.IntMapRouteStore.hasRoute()), 'Escape is a close, and a close clears').toBe(false);
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   #R292 · THE WIDGET PLATFORM, IN A REAL BROWSER
   ----------------------------------------------------------------------------------------------
   Appended here rather than given a spec of its own: a boot is what a browser test costs (#R207),
   this file already pays for one, and the assertions are free. They ask the four things a source
   check cannot answer — does the documented default board actually appear, do two cards asking the
   same question cost one request, do the three sizes really differ, and does a hidden board stop
   doing work.

   ⚠ THE BOARD IS DRIVEN THROUGH ITS OWN API, NOT THROUGH THE STORAGE KEY. `_setActive` /
   `IntMapWidgetStore` are the contract; writing the key by hand would test the key.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
test('#R292 the default board is the five documented cards, not one', async () => {
  const r = await page.evaluate(async () => {
    /* start from nothing saved — this is the FIRST-VISIT board, which is what was broken */
    localStorage.removeItem('intmap_widgets4');
    localStorage.removeItem('intmap_widgets3');
    localStorage.removeItem('intmap_widgets2');
    window.IntMapWidgetStore._reset();
    window.IntMapWidgets2._layout.render();
    await new Promise((s) => setTimeout(s, 400));
    return {
      ids: window.IntMapWidgetStore.raw().map((x) => x.d),
      cards: document.querySelectorAll('#widget-board .wgt-card').length,
      saved: !!localStorage.getItem('intmap_widgets4'),
      legacy: window.IntMapWidgets2._active().map((e) => e.t),
      defs: window.IntMapWidgetCore.ids().length,
    };
  });
  /* ⚠ THE MEASUREMENT THAT STARTED THIS ROUND: with storage cleared the previous board produced
     `["clock"]`, saved nothing, and re-attempted the same failing seed on every load. */
  expect(r.ids, 'the documented default board is seeded whole').toEqual([
    'time.digital', 'markets.fx', 'map.featured-layer', 'world.country', 'knowledge.on-this-day']);
  expect(r.cards, 'and all five are on screen').toBe(5);
  expect(r.saved, 'and the seed is persisted, so it happens once rather than every load').toBe(true);
  /* the published contract still answers in the OLD spelling, for a device on the previous build */
  expect(r.legacy).toEqual(['clock', 'fx', 'featured', 'country', 'otd']);
  expect(r.defs, 'the registry holds every widget').toBeGreaterThanOrEqual(40);
});

test('#R292 a v3 board migrates without losing an order, an id or a setting', async () => {
  const r = await page.evaluate(async () => {
    localStorage.removeItem('intmap_widgets4');
    localStorage.setItem('intmap_widgets3', JSON.stringify([
      { u: 'wA', t: 'fx', cfg: { base: 'USD', quote: 'JPY' } },
      { u: 'wB', t: 'aclock', cfg: {} },
      { u: 'wC', t: 'countdown', cfg: { title: 'Trip', date: '2026-12-01' } },
      { u: 'wD', t: 'worldclock', cfg: { tz: 'Europe/Paris' } },
      { u: 'wE', t: 'holiday', cfg: { cc: 'FR' } },
      { u: 'wF', t: 'fx', cfg: { base: 'EUR', quote: 'GBP' } },
      { u: 'wG', t: 'nonexistent', cfg: {} },
    ]));
    window.IntMapWidgetStore._reset();
    const first = window.IntMapWidgetStore.load().items;
    const snap = (a) => a.map((x) => x.i + '|' + x.d + '|' + x.s + '|' + JSON.stringify(x.c) + '|' + x.at).join('\n');
    const a = snap(first);
    /* running the migration twice must produce a byte-identical board */
    localStorage.removeItem('intmap_widgets4');
    window.IntMapWidgetStore._reset();
    const b = snap(window.IntMapWidgetStore.load().items);
    return {
      ids: first.map((x) => x.i),
      defs: first.map((x) => x.d),
      fx: first.filter((x) => x.d === 'markets.fx').map((x) => x.c.base + '/' + x.c.quote),
      countdown: first.filter((x) => x.d === 'time.countdown').map((x) => x.c.title + '@' + x.c.date),
      tz: first.filter((x) => x.d === 'time.world').map((x) => x.c.tz),
      cc: first.filter((x) => x.d === 'world.holiday').map((x) => x.c.cc),
      idempotent: a === b,
      v3Kept: !!localStorage.getItem('intmap_widgets3'),
    };
  });
  expect(r.ids, 'the previous instance ids ARE the new ones — a reorder or a sync must not see new cards')
    .toEqual(['wA', 'wB', 'wC', 'wD', 'wE', 'wF']);
  expect(r.defs, 'order is preserved and the unknown type is dropped rather than guessed at').toEqual(
    ['markets.fx', 'time.analog', 'time.countdown', 'time.world', 'world.holiday', 'markets.fx']);
  expect(r.fx, 'both FX instances keep their own pair').toEqual(['USD/JPY', 'EUR/GBP']);
  expect(r.countdown).toEqual(['Trip@2026-12-01']);
  expect(r.tz).toEqual(['Europe/Paris']);
  expect(r.cc).toEqual(['FR']);
  expect(r.idempotent, 'migrating twice gives the same board — it runs on every load').toBe(true);
  expect(r.v3Kept, 'the previous format is the backup generation and is never deleted').toBe(true);
});

test('#R292 two cards asking the same question cost one request, and three sizes differ', async () => {
  const r = await page.evaluate(async () => {
    localStorage.removeItem('intmap_widgets3');
    window.IntMapWidgetStore._reset();
    /* ⚠ THE SIZES ARE MEASURED ON A CARD THAT NEEDS NO NETWORK, and deliberately so: this suite is
       HERMETIC (helpers/network.js blocks every external host), so a weather card here can only
       ever be a skeleton — and three skeletons of different heights would satisfy an s < m < l
       assertion while proving nothing about the renderers. `progress.day` computes locally, so what
       is counted below really is what the three renderers emit. The DEDUPLICATION half is measured
       on the weather cards in the same board, where the request never has to succeed for the
       request KEY to be the thing under test. */
    window.IntMapWidgets2._setActive(null, { v: 4, items: [
      { i: 'a1', d: 'weather.map-centre', s: 's', c: { source: 'map' }, at: 1 },
      { i: 'a2', d: 'weather.map-centre', s: 'm', c: { source: 'map' }, at: 2 },
      { i: 'a3', d: 'weather.here', s: 'l', c: { source: 'map' }, at: 3 },
      { i: 'p1', d: 'progress.day', s: 's', c: { zone: 'UTC', style: 'bar', follow: false }, at: 4 },
      { i: 'p2', d: 'progress.day', s: 'm', c: { zone: 'UTC', style: 'bar', follow: false }, at: 5 },
      { i: 'p3', d: 'progress.day', s: 'l', c: { zone: 'UTC', style: 'bar', follow: false }, at: 6 },
    ] });
    window.IntMapWidgets2._layout.render();
    await new Promise((s) => setTimeout(s, 1200));
    const stats = window.IntMapWidgetScheduler.stats();
    const body = (id) => document.querySelector('[data-wid="' + id + '"] .wgt-cardbody');
    const count = (id) => { const c = body(id); return c ? c.querySelectorAll('*').length : 0; };
    const text = (id) => { const c = body(id); return c ? (c.innerText || '').replace(/\s+/g, ' ').trim() : ''; };
    return {
      stats, s: count('p1'), m: count('p2'), l: count('p3'),
      st: text('p1'), mt: text('p2'), lt: text('p3'),
      wxDrawn: [count('a1'), count('a2'), count('a3')],
    };
  });
  /* ⚠ THE MEASUREMENT THIS SCHEDULER EXISTS FOR. On the previous board four cards produced seven
     identical CoinGecko requests in eight seconds, because the unit of work was the CARD. Here three
     weather cards over one place produce ONE key — and `weather.here` falls back to the map centre,
     so it is genuinely the same question rather than a coincidence of spelling. */
  expect(r.stats.cards, 'six cards are subscribed or ticking').toBeGreaterThanOrEqual(3);
  const wx = r.stats.byKey.filter((k) => k.key.indexOf('wx:') === 0);
  expect(wx.length, 'the three weather cards resolve to ONE request key').toBe(1);
  expect(wx[0].members, 'and all three share it').toBe(3);
  /* ⚠ AND A CARD WITH NO ANSWER IS NEVER AN EMPTY BOX. Under hermetic routing the weather cards
     cannot load; they must still draw a skeleton or a state notice. MEASURED: before render()
     painted after attaching, all three were literally empty for ever. */
  r.wxDrawn.forEach((n) => expect(n, 'a card with no data still draws its state').toBeGreaterThan(0));
  /* and the three sizes are three different amounts of information, not one layout scaled */
  expect(r.s).toBeGreaterThan(0);
  expect(r.m, 'M says more than S').toBeGreaterThan(r.s);
  expect(r.l, 'L says more than M').toBeGreaterThan(r.m);
  expect(r.mt, 'M is not S with a bigger font — it says different words').not.toBe(r.st);
  expect(r.lt, 'and L is not M either').not.toBe(r.mt);
});

test('#R292 a hidden board does no work, and the gallery opens without calling an API', async () => {
  const r = await page.evaluate(async () => {
    const api = /open-meteo|coingecko|gold-api|alternative\.me|earthquake\.usgs|wikimedia|hacker-news|wheretheiss|thespacedevs|mempool|nager|swpc\.noaa|fxratesapi|er-api/;
    let calls = 0;
    const realFetch = window.fetch;
    window.fetch = function (u) { try { if (api.test(String((u && u.url) || u))) calls++; } catch (e) {} return realFetch.apply(this, arguments); };
    /* a board with a ticking clock on it */
    window.IntMapWidgets2._setActive(null, { v: 4, items: [
      { i: 'c1', d: 'time.digital', s: 's', c: { zone: 'UTC', seconds: true, face: 'digital', cities: [] }, at: 1 },
    ] });
    window.IntMapWidgets2._layout.render();
    await new Promise((s) => setTimeout(s, 500));
    const tickingWhileShown = window.IntMapWidgetCore.tickRunning();
    const before = document.querySelector('[data-wid="c1"]').innerText;
    await new Promise((s) => setTimeout(s, 1600));
    const moved = document.querySelector('[data-wid="c1"]').innerText !== before;

    /* the gallery: forty-eight rows, a search, categories and a preview — and no network */
    const at0 = calls;
    window.IntMapWidgetGallery.open();
    await new Promise((s) => setTimeout(s, 900));
    const rows = document.querySelectorAll('.wgt-grow').length;
    const cats = document.querySelectorAll('.wgt-cat').length;
    const search = document.querySelector('.wgt-search');
    search.value = 'moon';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const found = document.querySelectorAll('.wgt-grow').length;
    document.querySelector('.wgt-grow-b').click();
    const preview = { card: !!document.querySelector('.wgt-preview'), sizes: document.querySelectorAll('.wgt-size').length };
    const galleryCalls = calls - at0;
    document.querySelector('.wgt-sheet-x').click();

    /* the board hidden: the ticker must stop entirely, not merely return early */
    const board = document.getElementById('widget-board');
    window.IntMapWidgets2._setActive(null, { v: 4, items: [] });
    board.style.display = 'none';
    window.IntMapWidgets2._layout.updateBoardVisibility();
    await new Promise((s) => setTimeout(s, 300));
    const out = { tickingWhileShown, moved, rows, cats, found, preview, galleryCalls,
      tickingWhileHidden: window.IntMapWidgetCore.tickRunning(), subs: window.IntMapWidgetCore.tickCount() };
    board.style.display = 'block';
    window.fetch = realFetch;
    return out;
  });
  expect(r.tickingWhileShown, 'a visible clock ticks').toBe(true);
  expect(r.moved, 'and the seconds really move').toBe(true);
  expect(r.rows, 'the gallery lists every widget').toBeGreaterThanOrEqual(40);
  expect(r.cats, 'with the nine categories').toBe(9);
  expect(r.found, 'and a search narrows it').toBeGreaterThan(0);
  expect(r.found).toBeLessThan(r.rows);
  expect(r.preview.card, 'a widget opens into a real preview').toBe(true);
  expect(r.preview.sizes, 'with the three sizes offered').toBe(3);
  /* ⚠ §8.8 / §20: opening the picker must not call thirty-nine APIs. */
  expect(r.galleryCalls, 'the gallery previews from cache or from a declared sample — it fetches nothing').toBe(0);
  /* ⚠ §12: not "the callback returns early" — the timer is not running at all. */
  expect(r.subs, 'a board with no cards has no ticker subscribers').toBe(0);
  expect(r.tickingWhileHidden, 'so the 1 Hz timer is not running either').toBe(false);
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   #R296 · THE TWO WIDGET-BOARD COMPLAINTS A SOURCE CHECK CANNOT ANSWER
   ----------------------------------------------------------------------------------------------
   Appended to this boot rather than given a spec of its own (#R207/#R292): both questions are about
   LAYOUT — whether the board can be scrolled at all, and whether the cards actually tile — and a
   stylesheet assertion cannot answer either. The measurement that produced these is in DEV-NOTES:
   every ancestor of #widget-board was `overflow-y: visible` or `hidden`, so nothing scrolled.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
test('#R296 the widget board scrolls, and the cards tile without a fillable hole', async () => {
  const r = await page.evaluate(async () => {
    /* the board is the sidebar's pane when NO tab is open — close whichever is active */
    const on = document.querySelector('.control-panel .mode-btn.active');
    if (on) on.click();
    await new Promise((s) => setTimeout(s, 800));
    try { window.IntMapWidgets2.sync(); } catch (e) {}
    await new Promise((s) => setTimeout(s, 800));

    const bo = document.getElementById('widget-board');
    if (!bo || getComputedStyle(bo).display === 'none') return { hidden: true };

    /* ⚠ THE QUESTION IS «does anything scroll», so walk the ancestors the way the report did */
    let e = bo, scroller = null;
    while (e && e !== document.documentElement) {
      const oy = getComputedStyle(e).overflowY;
      if (oy === 'auto' || oy === 'scroll') { scroller = e; break; }
      e = e.parentElement;
    }

    /* a board of mixed sizes: S alone in front of M would leave a hole without packing */
    const ST = window.IntMapWidgets2._store, LAY = window.IntMapWidgets2._layout, WC = window.IntMapWidgetCore;
    const ids = WC.ids();
    for (let i = 0; i < 14 && i < ids.length; i++) { try { ST.add(ids[i]); } catch (er) {} }
    ST.raw().forEach((it, i) => { try { ST.setSize(it.i, i % 3 === 0 ? 's' : 'm'); } catch (er) {} });
    LAY.render();
    await new Promise((s) => setTimeout(s, 1200));

    const g = bo.querySelector('.wgt-grid');
    const rows = {};
    [...g.children].forEach((c) => {
      const t = Math.round(c.getBoundingClientRect().top);
      (rows[t] = rows[t] || []).push((c.className.match(/wgt-([slm])\b/) || [])[1] || '?');
    });
    const before = bo.scrollTop;
    bo.scrollTop = 600;
    const after = bo.scrollTop;
    return {
      scrollerIs: scroller ? (scroller.id || scroller.className) : null,
      ch: bo.clientHeight, sh: bo.scrollHeight, before, after,
      store: ST.raw().map((x) => x.s).join(''),
      dom: [...g.children].map((c) => (c.className.match(/wgt-([slm])\b/) || [])[1] || '?').join(''),
      /* a row holding a LONE s while another s came later is the hole the report named */
      loneS: Object.values(rows).filter((v) => v.length === 1 && v[0] === 's').length,
      pairedS: Object.values(rows).filter((v) => v.length === 2 && v.every((x) => x === 's')).length,
    };
  });
  if (r.hidden) return;                       /* no board to measure on this boot */
  expect(r.scrollerIs, 'the board itself is the scrolling region').toContain('widget-board');
  expect(r.sh, 'a board of 14+ cards is taller than its box, or this measures nothing').toBeGreaterThan(r.ch + 20);
  expect(r.after, 'and it can actually be scrolled').toBeGreaterThan(r.before);
  /* the stored order alternates s,m,m — so every s would sit alone without packing */
  expect(r.store).toMatch(/^smm/);
  expect(r.pairedS, 'the S cards are paired up rather than each leaving half a row empty').toBeGreaterThan(0);
  /* at most ONE lone s may remain: the last one, with nothing 1-wide left to pair it with */
  expect(r.loneS, 'no S card is left alone while another S came after it').toBeLessThanOrEqual(1);
});

/* ══ #R349 — the clock reaches 1850, and the war layer paints the day it is given ══════════════
   These two ran as tests/r349.spec.js first and were folded in here for the reason #R207 gives:
   the suite's total is a ratchet, a new spec file costs a whole boot, and the assertions
   themselves cost almost nothing on a page that is already up. Nothing about what they assert
   changed in the move. */

test('#R349/#R604 the clock reaches the deep past — the slider drags there, and it answers', async () => {
  const r = await page.evaluate(async () => {
    const tl = document.getElementById('news-timeline');
    tl.classList.remove('collapsed');
    document.getElementById('ntl-mode-year').click();
    await new Promise((res) => setTimeout(res, 60));
    const sl = document.getElementById('ntl-slider');
    const min = sl.min, max = sl.max;
    /* ⚠ (#R604) THE SLIDER CARRIES A POSITION, NOT A YEAR. The rail is piecewise since the floor
       came down to year 1 (js/hist-scale.js), so writing «1850» into the value would ask for
       position 1850 — off the end of a 0…1000 rail, silently clamped to «now». The reader's gesture
       is «drag to 1850», and the position that means 1850 is what the rail says it is. */
    const HS = window.IntMapHistScale;
    const wanted = HS.rail.toPos(1850, window.IntMapTime.min, new Date().getFullYear());
    sl.value = String(wanted);
    sl.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((res) => setTimeout(res, 120));
    /* the Year tab moved from `.ntl-scale` (evenly spaced, which a piecewise rail makes false) to the
       positioned ruler the Time tab already used */
    const ticks = [...document.querySelectorAll('#ntl-ticks b')].map((s) => s.textContent);
    /* ⚠ (#R679) BOTH OF THESE ARE READ BEFORE THE CLOCK IS MOVED BELOW. js/news-timeline.js writes
       `slider.value = y2p(e.year)` on every clock change, so a `sl.value` read after the jump to the
       floor is always «0» — the first draft moved the clock and left `settled` behind it, and the
       failure looked like the drag not settling. */
    const applied = window.IntMapTime.year();
    const settled = sl.value;
    /* (#R679) the ruler at the DEEP end, where the widest labels live — measured as boxes */
    window.IntMapTime.setYear(HS.FLOOR, { source: 'test' });
    await new Promise((res) => setTimeout(res, 200));
    const bx = [...document.querySelectorAll('#ntl-ticks b')].map((b) => {
      const q = b.getBoundingClientRect(); return { t: b.textContent, l: q.left, r: q.right };
    });
    const labelOverlaps = [];
    for (let i = 1; i < bx.length; i++) {
      if (bx[i].l < bx[i - 1].r) labelOverlaps.push(bx[i - 1].t + ' ↔ ' + bx[i].t);
    }
    const deepest = (() => { const t = HS.rail.toYear(0, window.IntMapTime.min, new Date().getFullYear()); return t; })();
    /* the shipped snapshot resolver, run in the shipped bundle */
    const N = window.IntMapTimeBorders._nearest;
    const nearest = { y1875: N(1875), y1850: N(1850), y1830: N(1830), y1980: N(1980) };
    /* …and a figure the bundle did not carry before this round */
    const M = window.IntMapMaddison;
    await M.load();
    const mad = { min: M.minYear, deu1875: M.gdppc('DEU', 1875), gbr1850: M.gdppc('GBR', 1850) };
    return { min, max, wanted: String(wanted), settled, applied,
             labelOverlaps, floorOwner: HS.FLOOR,
             ticks, deepest, nearest, mad, kernelMin: window.IntMapTime.min };
  });
  /* tests/r349-checks proves the kernel's floor and that the panel READS it. None of that proves a
     reader can drag to 1850: `applyMode` rewrites the attribute at runtime and a range input
     silently clamps a value below its own `min`. */
  /* (#R604) the floor is year 1 now; 1850 is the MIDDLE of the rail, and it is still reachable —
     which is the whole of what this test was ever about. */
  /* ⚠ (#R679) THE FLOOR MOVED AGAIN — BELOW ZERO. What this line ever asserted is that the panel
     and the kernel agree, so it reads the kernel rather than naming a year that a later round has
     to come back and edit. tests/r604-checks ① proves the clock actually travels to it. */
  expect(r.kernelMin).toBe(r.floorOwner);
  expect(r.kernelMin, 'the clock no longer reaches before the common era').toBeLessThan(1);
  expect(r.min).toBe('0');
  expect(r.max).toBe('1000');
  expect(r.settled).toBe(r.wanted);
  expect(r.applied).toBe(1850);
  expect(r.deepest, 'position 0 of the rail is not the floor').toBe(r.kernelMin);
  expect(r.ticks.length, 'the year ruler lost its labels').toBeGreaterThan(2);
  /* ⚠ (#R679) THE FIRST LABEL IS AN ERA-FORMATTED YEAR NOW, not a bare number — «123000 BC» /
     「紀元前123000年」 — so what is asserted is that it NAMES the floor, in whatever form this
     reader's locale writes it, rather than matching one spelling. */
  expect(r.ticks[0], 'the first labelled tick is the floor the kernel declares')
    .toContain(String(Math.abs(r.kernelMin) + 1));
  /* ══ ⚠⚠⚠ (#R679) AND THE LABELS MUST NOT OVERLAP — MEASURED, BECAUSE NOTHING ELSE CAN SEE IT ══
     The emitter thins labels by rail distance, which assumes they are all the same width. The deep
     band broke that assumption the moment it arrived: 「紀元前123000年」/«123000 г. до н. э.» is
     several times «1880», and the first two labels overlapped by 22 px on the built panel. A source
     scan cannot see a collision and neither can a static check — only boxes on a laid-out page can,
     which is why the assertion is here and not in tests/r677-…-checks. */
  expect(r.labelOverlaps, 'the year ruler’s labels overlap: ' + r.labelOverlaps.join(', ')).toEqual([]);
  /* 1886 is where the yearly source starts; below it the only frames that exist are 1815 and 1880 */
  expect(r.nearest.y1875).toBe(1880);
  expect(r.nearest.y1850).toBe(1880);      /* the midpoint of that 65-year gap is 1847.5 */
  expect(r.nearest.y1830).toBe(1815);
  expect(r.nearest.y1980).toBe(1960);      /* …and the guard still holds ABOVE CShapes */
  expect(r.mad.min).toBe(1850);
  expect(r.mad.deu1875).toBeGreaterThan(0);
  expect(r.mad.gbr1850).toBeGreaterThan(0);
});

test('#R349 the war layer draws nothing until it is asked, then paints the day it is given', async () => {
  /* (#R409) one row became two. Everything this test proved about the cut is proved on `dl-ww2`,
     and the two extra assertions are the split itself: switching WW2 on must not create WW1's
     sources, and the legend's own slider must move the day WITHOUT moving Chronos. */
  const before = await page.evaluate(() => ({
    checked: document.getElementById('dl-ww2').checked,
    checked1: document.getElementById('dl-ww1').checked,
    on: window.IntMapWarFronts.isOn('ww2'),
    hasSource: window.IntMapGeoEngine.layers.hasSource('ww2-src'),
  }));
  /* the round promised a session that never asks for it is unchanged */
  expect(before.checked).toBe(false);
  expect(before.checked1).toBe(false);
  expect(before.on).toBe(false);
  expect(before.hasSource).toBe(false);

  const r = await page.evaluate(async () => {
    const el = document.getElementById('dl-ww2');
    el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true }));
    window.IntMapTime.set(new Date('1941-12-05T12:00:00Z'), { source: 'test' });
    const GE = window.IntMapGeoEngine;
    GE.camera.jumpTo({ center: [32, 54], zoom: 3.6, pitch: 0, bearing: 0 });
    const at = (ll) => {
      const p = GE.coords.project(ll);
      const f = GE.coords.queryRenderedFeatures([p.x, p.y], { layers: ['ww2-fill'] })[0];
      return f ? { fac: f.properties.fac, nm: f.properties.nm } : null;
    };
    const c = GE.render.canvas();
    const drawnFronts = () => GE.coords.queryRenderedFeatures([[0, 0], [c.clientWidth, c.clientHeight]], { layers: ['ww2-front'] }).length;
    /* ⚠ (#R409) THE OPERATION DOTS ARE ASKED FOR SEPARATELY, because they are the one part of this
       layer that went missing without anything saying so. The engine facade swallows a rejected
       `addLayer`, so a circle layer built from a record that had not arrived yet simply was not
       there — four of five layers drawing, operation names on the map with no dot under them, and
       every later `ensure()` returning early because the SOURCE existed. */
    const drawnEvents = () => GE.coords.queryRenderedFeatures([[0, 0], [c.clientWidth, c.clientHeight]], { layers: ['ww2-evt'] }).length;
    /* ⚠ WAIT FOR THE RENDERER, NOT FOR THE DATA, AND FOR EVERY THING THIS TEST ASKS ABOUT.
       `setSourceData` returns long before MapLibre has drawn a tile, and `queryRenderedFeatures`
       answers about what is DRAWN. A fixed sleep passed on a quiet page and failed on a busy one —
       the assertion was right and the wait was measuring the wrong thing. */
    const t0 = Date.now();
    while (Date.now() - t0 < 25000) {
      await new Promise((res) => setTimeout(res, 250));
      if (window.IntMapWarFronts.date('ww2') === '1941-12-05' && at([13.405, 52.520]) && drawnFronts() && drawnEvents()) break;
    }
    return {
      date: window.IntMapWarFronts.date('ww2'),
      ww1Src: GE.layers.hasSource('ww1-src'),
      fronts: drawnFronts(), events: drawnEvents(), evtLayer: GE.layers.has('ww2-evt'),
      frontsBuilt: window.IntMapWarFronts._build('ww2', '1941-12-05').lines.features.length,
      minsk: at([27.567, 53.902]), moscow: at([37.618, 55.756]), berlin: at([13.405, 52.520]),
    };
  });
  expect(r.date).toBe('1941-12-05');
  /* the OTHER war has not been built: an instance is created by its own row, not by the module */
  expect(r.ww1Src).toBe(false);
  /* ⚠ THE POINT OF THIS TEST. Minsk and Moscow are inside the SAME CShapes polygon — the Soviet
     Union — and they are on opposite sides of the front, so the only thing that can tell them apart
     is the cut. A layer that failed to cut answers both the same; one cut the wrong way round
     answers both, swapped. */
  expect(r.minsk && r.minsk.fac).toBe('AXIS');
  expect(r.moscow && r.moscow.fac).toBe('ALLIED');
  expect(r.minsk.nm).toBe(r.moscow.nm);
  expect(r.berlin && r.berlin.fac).toBe('AXIS');
  expect(r.frontsBuilt).toBeGreaterThan(0);
  expect(r.fronts, 'front lines built=' + r.frontsBuilt).toBeGreaterThan(0);
  expect(r.evtLayer, 'the operation-dot layer exists at all').toBe(true);
  expect(r.events, 'operation dots are drawn, not just their labels').toBeGreaterThan(0);

  /* ⚠ (#R409 追記) CLICKING AN OPERATION OVER LAND MUST OPEN THE OPERATION, NOT THE COUNTRY UNDER IT.
     Found on production: onLayer is a plain per-layer listener and NOT «topmost wins», so one click
     ran both handlers and whichever popup was shown second removed the other — every operation that
     is not at sea was unreachable, and Kursk opened the card for the Soviet Union underneath it.
     The fix is #R210's claimClick / clickClaimed; this is the assertion that keeps it. */
  const pop = await page.evaluate(async () => {
    const GE = window.IntMapGeoEngine;
    window.IntMapWarFronts.setDate('ww2', '1943-07-05');
    GE.camera.jumpTo({ center: [36.187, 51.731], zoom: 6, pitch: 0, bearing: 0 });
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      await new Promise((res) => setTimeout(res, 250));
      const q = GE.coords.project([36.187, 51.731]);
      if (GE.coords.queryRenderedFeatures([q.x, q.y], { layers: ['ww2-evt'] }).length) break;
    }
    const c = GE.render.canvas(), b = c.getBoundingClientRect(), q = GE.coords.project([36.187, 51.731]);
    const at = { bubbles: true, clientX: q.x + b.left, clientY: q.y + b.top };
    for (const type of ['mousedown', 'mouseup', 'click']) c.dispatchEvent(new MouseEvent(type, at));
    await new Promise((res) => setTimeout(res, 900));
    const el = document.querySelector('.plc-popup');
    return { onDot: GE.coords.queryRenderedFeatures([q.x, q.y], { layers: ['ww2-evt'] }).length,
      kind: !!(el && el.querySelector('.war-pop-k')), wiki: !!(el && el.querySelector('a')),
      text: (el ? el.textContent : '').replace(/\s+/g, ' ').slice(0, 80) };
  });
  expect(pop.onDot, 'the click landed on an operation dot').toBeGreaterThan(0);
  expect(pop.kind, 'the operation card opened, not the country under it: ' + pop.text).toBe(true);
  expect(pop.wiki, 'the operation card carries its Wikipedia link').toBe(true);

  /* ⚠ (#R409) 「Chronosは動かすな。」 — the legend's own range moves the layer and NOTHING else. */
  /* ⚠ the expectation is RELATIVE to wherever the slider was standing, not a date written here.
     The first spelling pinned '1942-02-03', which was only true while this block happened to run
     first; adding the click check above it moved the starting day and the assertion failed for a
     reason that had nothing to do with what it measures. A test that depends on the order of the
     blocks around it measures the order. */
  const slid = await page.evaluate(async () => {
    const clockBefore = window.IntMapTime.iso();
    const rng = document.querySelector('#data-legend-ww2 .war-range');
    if (!rng) return { missing: true };
    const from = window.IntMapWarFronts.date('ww2');
    const step = Math.min(+rng.max - +rng.value, 60);
    rng.value = String(+rng.value + step);
    rng.dispatchEvent(new Event('input', { bubbles: true }));
    const t0 = Date.now();
    while (Date.now() - t0 < 8000) {
      await new Promise((res) => setTimeout(res, 150));
      if (window.IntMapWarFronts.date('ww2') !== from) break;
    }
    const want = new Date(Date.parse(from + 'T00:00:00Z') + step * 86400000).toISOString().slice(0, 10);
    return { missing: false, clockBefore, clockAfter: window.IntMapTime.iso(), from, step, want, layerDate: window.IntMapWarFronts.date('ww2') };
  });
  expect(slid.missing, 'the legend has a day slider').toBe(false);
  expect(slid.step, 'the slider had room to move').toBeGreaterThan(0);
  expect(slid.layerDate, 'the slider moved the layer by exactly the days it was dragged, from ' + slid.from).toBe(slid.want);
  expect(slid.clockAfter, 'the slider must not move the master clock').toBe(slid.clockBefore);

  const after = await page.evaluate(async () => {
    const el = document.getElementById('dl-ww2');
    el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true }));
    const GE = window.IntMapGeoEngine;
    const drawn = () => GE.coords.queryRenderedFeatures(undefined, { layers: ['ww2-fill'] }).length;
    /* hiding a layer is a style change, so «switched off» and «no longer drawn» are a repaint apart */
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      await new Promise((res) => setTimeout(res, 200));
      if (!window.IntMapWarFronts.isOn('ww2') && !drawn()) break;
    }
    return { on: window.IntMapWarFronts.isOn('ww2'), drawn: drawn() };
  });
  expect(after.on).toBe(false);
  expect(after.drawn).toBe(0);
});

/* ══ (#R438) THE OBJECT COUNT IS PART OF THE BUTTON'S LINE OF TEXT ══════════════════════════════
   「オブジェクトの数がこんな感じで位置がおかしい」 — the count on the toolbar Objects button floated
   near the TOP of the pill like a superscript instead of standing on the label's baseline.

   The cause is a formatting context, not a number: js/map-tools.js `tickFab` revealed the button
   with `display:inline-flex`, which makes its two spans FLEX ITEMS, each with its own line box and
   (with `align-items` unset) both TOP-aligned. The digit then rides above the label's baseline by
   however much taller the label's line box is — which depends entirely on the font that paints it,
   so the same build looks fine on one machine and wrong on the next (measured at 12 px, 「🗂 オブ
   ジェクト」 vs 「1」: Noto Sans JP 16 px vs 15, Meiryo 18 vs 15, MS PGothic 19 vs 15).

   ⚠ SO THIS TEST MUST NOT DEPEND ON THE FONTS THIS MACHINE HAPPENS TO HAVE. It gives the label an
   explicitly taller line box, which separates the two layouts by ~8 px on ANY font: under inline
   layout the spans still share one baseline (that is what inline layout IS), under flex they do
   not. The baselines are read with an empty inline-block probe, whose bottom margin edge is the
   line's baseline by definition — the only way to see a baseline from script. */
test('#R438 the object count stands on the label\'s baseline, not above it', async () => {
  const r = await page.evaluate(async () => {
    const btn = document.getElementById('btn-tool-objects');
    const label = btn && btn.querySelector('[data-i18n="objectsBtn"]');
    const num = document.getElementById('tool-objects-n');
    if (!btn || !label || !num) return { missing: true };
    /* a REAL object through the public API — the button only exists while the map holds one */
    const id = window.IntMapAnnotations.add(
      { type: 'Polygon', coordinates: [[[0, 0], [0.4, 0], [0.4, 0.4], [0, 0]]] },
      { color: '#ff3b30', name: 'R430' },
    );
    window.IntMapObjects.refresh();
    const prevLH = label.style.lineHeight;
    label.style.lineHeight = '2.6';
    const baseline = (el) => {
      const p = document.createElement('span');
      p.style.cssText = 'display:inline-block;width:0;height:0;';
      el.appendChild(p);
      const b = p.getBoundingClientRect().bottom;
      p.remove();
      return b;
    };
    const out = {
      missing: false,
      shown: btn.offsetParent !== null && btn.getBoundingClientRect().width > 0,
      display: getComputedStyle(btn).display,
      count: num.textContent,
      labelBase: baseline(label),
      numBase: baseline(num),
    };
    label.style.lineHeight = prevLH;
    window.IntMapAnnotations.remove(id);
    window.IntMapObjects.refresh();
    return out;
  });
  expect(r.missing, 'the toolbar Objects button and its count span exist').toBe(false);
  /* without these two the baselines would both read 0 and the assertion below would pass blind */
  expect(r.shown, 'one object on the map reveals the button').toBe(true);
  expect(r.count, 'the button is painting the count').toBe('1');
  expect(Math.abs(r.labelBase - r.numBase),
    'count baseline vs label baseline (button display=' + r.display + ')').toBeLessThan(0.6);
});

/* ══ (#R479) EVERY CARTO URL THE APP BUILT CARRIES THE KEY ══════════════════════════════════════
   CARTO began requiring an API key on the raster basemaps in August 2026. An unkeyed tile does not
   fail — it returns 200 with "API KEY REQUIRED" painted into the picture — so no error handler, no
   status check and no console listener in this file could ever have noticed. What CAN be seen is
   the URL the app assembled, and this suite is hermetic anyway, so the style is the honest place
   to ask. The wire itself is checked against live CARTO in tests/r179-imagery.spec.js. */
test('R479 ⑧ every CARTO source in the live style carries the API key', async () => {
  const srcs = await page.evaluate(() => {
    const out = [];
    try {
      const st = window.__imap.getStyle();
      for (const [id, s] of Object.entries(st.sources || {})) {
        for (const t of (s.tiles || [])) if (/cartocdn\.com/.test(t)) out.push({ id, t });
      }
    } catch (_) { /* reported as an empty list below */ }
    return out;
  });
  expect(srcs.length, 'the style really does draw CARTO rasters').toBeGreaterThan(0);
  const unkeyed = srcs.filter((s) => !/[?&]key=[^&]+/.test(s.t));
  expect(unkeyed.map((s) => s.id + ' → ' + s.t),
    'an unkeyed CARTO tile is served watermarked, not refused — nothing downstream can catch it').toEqual([]);
});

/* ══ (#R479) …AND THE CREDIT CARTO'S TERMS BUY IS ON THE MAP ════════════════════════════════════
   The free tier is granted in exchange for keeping CARTO and OpenStreetMap attribution visible.
   Before this round both engines had their credit suppressed and the only attribution was inside
   a modal, so a reader looking at the map saw none. A fresh session opens on satellite (R207 ①),
   so what is asserted here is that the element is real, on screen, and names the base that is
   ACTUALLY drawn — crediting CARTO over Esri imagery would be a false credit, which is worse than
   the omission it replaces. The CARTO wording is asserted in tests/r179-imagery.spec.js, which
   already selects the base map. */
test('R479 ⑨ the basemap credit is visible and names the base that is drawn', async () => {
  const c = await page.evaluate(() => {
    const el = document.getElementById('map-credit');
    if (!el) return { missing: true };
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return {
      missing: false,
      text: (el.textContent || "").trim(),
      links: [...el.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
      w: Math.round(r.width), h: Math.round(r.height),
      onScreen: r.width > 0 && r.height > 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && r.top >= 0,
      sat: !!document.getElementById("btn-view-sat")?.classList.contains("active"),
      physical: window.IntMapGeoEngine.layers.has('imhb-ground') && window.IntMapGeoEngine.layers.getLayout('imhb-ground', 'visibility') !== 'none',
      carto: ['layer-light', 'layer-light-nl', 'layer-dark', 'layer-dark-nl'].some(id => window.IntMapGeoEngine.layers.has(id) && window.IntMapGeoEngine.layers.getLayout(id, 'visibility') !== 'none'),
      /* (#R485) hit-test the CREDIT TEXT — left, middle and right of every link in it. The strip
         spans the map column and the layer panel is legitimately drawn over its far end; what may
         never be covered is the credit itself. */
      covered: (() => {
        const bad = [];
        for (const a of el.querySelectorAll("a")) {
          const q = a.getBoundingClientRect();
          for (const [nm, x, y] of [["L", q.left + 2, q.top + q.height / 2],
                                    ["M", q.left + q.width / 2, q.top + q.height / 2],
                                    ["R", q.right - 2, q.top + q.height / 2]]) {
            const t = document.elementFromPoint(x, y);
            if (!(t && (t === el || el.contains(t)))) {
              bad.push(a.textContent.trim() + nm + " < " + String(t ? (t.id || t.className || t.tagName) : "null").slice(0, 24));
            }
          }
        }
        return bad;
      })(),
    };
  });
  expect(c.missing, 'the credit element exists').toBe(false);
  expect(c.display, 'it is not display:none').not.toBe('none');
  expect(c.visibility, 'nor visibility:hidden').toBe('visible');
  expect(Number(c.opacity), 'nor transparent').toBeGreaterThan(0.5);
  expect(c.onScreen, 'and it is inside the viewport (w=' + c.w + ' h=' + c.h + ')').toBe(true);
  /* ══ (#R485) …AND NOTHING IS DRAWN ON TOP OF IT ═════════════════════════════════════════════
     Every assertion above passed on a credit that was COMPLETELY HIDDEN under the layer panel:
     display, visibility, opacity and "inside the viewport" are all true of a thing with an opaque
     board over it. #R477 and #R455 are the same lesson one level down. So ask the browser what is
     actually frontmost at the credit's own text — the only question a reader cares about. */
  expect(c.covered, 'nothing is drawn over the credit text').toEqual([]);
  expect(c.text.length, 'it says something').toBeGreaterThan(3);
  /* it credits what is on screen, and links out rather than just naming */
  expect(c.sat || c.physical || c.carto, 'a credited basemap is actually visible').toBe(true);
  const want = c.sat ? /Esri/ : c.physical ? /OpenFreeMap/ : /CARTO/;
  expect(c.text, 'the credit names the base actually drawn (sat=' + c.sat + ')').toMatch(want);
  expect(c.links.length, 'and the credit links out').toBeGreaterThan(0);
});

/* ══ (#R766) THE TOOLS STRIP'S DOORS ARE REACHABLE FROM THE PANEL A READER OPENS ═══════════════
   「「データと分析」を開くボタンが、試したどの幅でも押せなかった。」 — and the reason it was
   reported a THIRD time is that the two earlier answers each copied ONE door into the tile
   browser's row list (#R242 the earthquake sim, redone by #R243; #R666 the pandemic sim, redone by
   #R670), which rescues that door and leaves the next one dark.

   MEASURED ON PRODUCTION (build R765) BEFORE THE FIX — 18 widths, 320 / 375 / 414 / 500 / 600 /
   680 / 700 / 740 / 767 / 768 / 769 / 800 / 900 / 1000 / 1024 / 1200 / 1440 / 1920, each reloaded
   so the load-time branch re-ran, each with the layer UI actually opened:

       #btn-gis-panel #btn-upload-geojson #btn-compare #btn-correlate
       #btn-edu #lp-save #btn-seismic-sim #btn-pandemic-sim
           → rect 0,0,0,0 and offsetParent null AT EVERY ONE OF THE 18 WIDTHS.

   None of the eight was hidden: each had display block/flex and visibility visible. Their ANCESTOR
   was. `imLayerPanel` is a constant 'right' since #R296, so no rule can show `#layer-dropdown`
   above 768px, and at/below 768px css/intmap.css hides `#layer-tools` by name. There was no width
   at which any of them was reachable. Forcing `#layer-dropdown` visible at 1440 gave all eight a
   258×31 rect and `elementFromPoint` returned each button at its own centre — the parts were fine,
   the ROUTE was missing (js/map-ui.js `_placeLayerTools`, Architecture.md §8.6).

   ⚠⚠ WHY THIS IS HERE AND NOT IN A FILE OF ITS OWN. A new spec is core only while its round is the
   highest-numbered one (scripts/tiers.mjs) and drops to the nightly deep tier the round after —
   which is where a check against a defect that has recurred three times is least use. This suite is
   CORE_ALWAYS, it already booted the app, and scripts/test-budget.mjs says the rest out loud:
   "the assertions are free, the boot was the whole price".

   ⚠⚠⚠ AND THE ASSERTION IS NOT 「#btn-gis-panel EXISTS」. It existed the whole time, and so did its
   handler and its lazy module — a check spelling that id would have passed on the shipped build
   ([[intmap-restate-the-defect-not-the-fix]]). What is measured is the defect: 「a door the strip
   offers is not reachable from the panel a reader opens」, for EVERY door the strip offers,
   DISCOVERED from the DOM rather than listed here, because a list is what let the second door stay
   dark while the first was being fixed. Reachability is asked of the browser
   ([[intmap-visible-is-not-unoccluded]]): display / visibility / opacity / 「inside the viewport」
   are all true of a button with an opaque plate over it. */

/** Reachability of every door the strip offers, asked of the page — ids are never written here.
 *  ⚠ THE SCROLL IS WAITED ON, NOT TIMED. A first draft did `scrollIntoView` then slept 120 ms, and
 *  it failed about one run in three — measured, `#btn-correlate` sat at y=890 in an 812-high
 *  viewport and `elementFromPoint` returned null, and the button it happened to be was different
 *  every time. A sleep guesses; polling the rect asks the thing that is moving whether it has
 *  arrived. A door that never comes into view is reported unreachable, which is the truth. */
const r766Doors = () => page.evaluate(async () => {
  const strip = document.getElementById('layer-tools');
  if (!strip) return { strip: 'MISSING', doors: [], dupes: [] };
  const doors = [];
  for (const el of Array.from(strip.children)) {
    if (getComputedStyle(el).display === 'none') continue;          /* deduped twin, or empty */
    const btn = el.tagName === 'BUTTON' ? el : el.querySelector('button');
    if (!btn) continue;                                             /* a heading is not a door */
    let r = null;
    for (let i = 0; i < 40; i++) {
      btn.scrollIntoView({ block: 'center' });
      await new Promise((res) => setTimeout(res, 100));
      r = btn.getBoundingClientRect();
      if (r.width && r.height && r.top >= 0 && r.bottom <= window.innerHeight) break;
    }
    const hit = (r && r.width && r.height && r.top >= 0 && r.bottom <= window.innerHeight)
      ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    doors.push({
      id: btn.id || el.id || '(unnamed)',
      w: Math.round(r ? r.width : 0), h: Math.round(r ? r.height : 0),
      y: Math.round(r ? r.top : -1),
      reach: !!(hit && (btn === hit || btn.contains(hit))),
    });
  }
  /* the strip and the tile browser's rows are two surfaces over the same OS commands; the overlap
     is computed from two declarations (`data-os-act` on the button, `data-act` on the row) rather
     than from a written pairing of ids, so this measures that the computation actually ran. */
  const tb = strip.closest('.tlp-root');   /* (tools-out-of-layers) the Tools panel the strip is carried into */
  const rows = new Set(tb ? Array.from(tb.querySelectorAll('.lst-toolrow[data-act]'))
    .filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.dataset.act) : []);
  const dupes = Array.from(strip.querySelectorAll('[data-os-act]'))
    .filter((b) => getComputedStyle(b).display !== 'none' && rows.has(b.dataset.osAct))
    .map((b) => b.dataset.osAct);
  return {
    strip: strip.closest('#tools-sheet') ? '#tools-sheet'
      : strip.closest('#more-tools-dropdown') ? '#more-tools-dropdown'
        : strip.closest('#layer-dropdown') ? '#layer-dropdown' : '?',
    doors, dupes,
  };
});

function r766Assert(d, where) {
  expect(d.strip, where + ': the strip is carried into the panel the reader opens').not.toBe('#layer-dropdown');
  expect(d.strip, where + ': the strip still exists').not.toBe('MISSING');
  /* ⚠ THE FLOOR IS NOT A COUNT OF TODAY'S BUTTONS. It says 「the strip offers something」, so a
     rebuild that silently empties it cannot pass by having nothing left to measure. The exact set
     differs by width on purpose — #btn-correlate / #edu-mount / #lyr-presets are not built on a
     phone — and pinning a number here would make that difference a failure. */
  expect(d.doors.length, where + ': the tools strip offers at least one door').toBeGreaterThan(0);
  expect(d.doors.filter((x) => !x.reach), where + ': unreachable doors').toEqual([]);
  expect(d.doors.filter((x) => !x.w || !x.h), where + ': doors with no box').toEqual([]);
  expect(d.dupes, where + ': commands offered by both a row and a button').toEqual([]);
}

/** Open the desktop layer panel and hand back whether it had to be opened, so the suite is left
 *  as it was found. ⚠ THE PANEL IS OPENED RATHER THAN ASSUMED OPEN: measured on this suite's
 *  seeded session at 1280×720, `body.lsr-open` was still false 30 s after load, and the doors
 *  inside a shut panel are of course unreachable. 「The panel a reader opens」 is the claim, so the
 *  test opens it the way a reader does — by pressing #lsr-toggle — instead of waiting for it to
 *  happen by itself. This is also what puts the strip in place: `_placeLayerTools` runs on a build,
 *  an open, a close and a rebuild, so before the first open the strip may still be parked in
 *  `#layer-dropdown` (measured — the earlier draft's wait for `.lst-toolbody` was a race). */
/* (tools-out-of-layers) …and the panel a reader opens for these doors is the toolbar's 「ツール ▾」 now: the strip is
   carried into its 「分析」 section, not into the Layers panel. Opened by pressing its trigger, as a reader does. */
async function r766OpenPanel() {
  const wasOpen = await page.evaluate(() => document.querySelector('.more-tools-container').classList.contains('open'));
  if (!wasOpen) await page.click('#btn-more-tools');   /* (tools-split) 分析 lives in 「その他のツール ▾」 */
  await page.waitForFunction(() => {
    const t = document.getElementById('layer-tools');
    return !!t && !!t.closest('#more-tools-dropdown .tlp-body');
  }, null, { timeout: 30_000 });
  return wasOpen;
}
async function r766RestorePanel(wasOpen) {
  if (wasOpen) return;
  await page.evaluate(() => { try { window._closeMoreToolsMenu && window._closeMoreToolsMenu(); } catch { /* nothing to restore */ } });
}

test('R766 ① every door the layer tools strip offers is reachable on a desktop viewport', async () => {
  const wasOpen = await r766OpenPanel();
  try { r766Assert(await r766Doors(), 'desktop'); } finally { await r766RestorePanel(wasOpen); }
});

/* ② the reported case, stated as what the reader could not do — the door is found by what it
   SAYS, in whatever language is live, and the press goes to the element a finger would land on. */
test('R766 ② the data-and-analysis panel can be opened from the layer UI', async () => {
  const wasOpen = await r766OpenPanel();
  try {
    const got = await page.evaluate(async () => {
      const strip = document.getElementById('layer-tools');
      const want = /data\s*&\s*analysis|データと分析|Daten und Analyse|Данные и анализ|Datos y análisis|Données et analyse|데이터와 분석|資料與分析|数据与分析/i;
      const btn = Array.from(strip ? strip.querySelectorAll('button') : []).find((b) => want.test(b.textContent || ''));
      if (!btn) return { found: false };
      let r = null;
      for (let i = 0; i < 40; i++) {
        btn.scrollIntoView({ block: 'center' });
        await new Promise((res) => setTimeout(res, 100));
        r = btn.getBoundingClientRect();
        if (r.width && r.height && r.top >= 0 && r.bottom <= window.innerHeight) break;
      }
      const hit = (r && r.width && r.top >= 0 && r.bottom <= window.innerHeight)
        ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      if (!hit || !(btn === hit || btn.contains(hit))) return { found: true, reach: false };
      hit.click();
      for (let i = 0; i < 80; i++) {
        await new Promise((res) => setTimeout(res, 250));
        try {
          if (window.IntMapGis && window.IntMapGis.panel && window.IntMapGis.panel.isOpen()) {
            window.IntMapGis.close();                 /* leave the page as this suite found it */
            return { found: true, reach: true, open: true };
          }
        } catch { /* the lazy chunk has not landed yet */ }
      }
      return { found: true, reach: true, open: false };
    });
    expect(got.found, 'the strip offers a door to the dataset-and-analysis panel').toBe(true);
    expect(got.reach, 'that door is the front-most element at its own centre').toBe(true);
    expect(got.open, 'pressing it opens the panel').toBe(true);
  } finally { await r766RestorePanel(wasOpen); }
});

/* ③ the other layout. ⚠ NO RELOAD: js/mobile-ui.js `syncResponsive` re-runs `applyLayout` on
   `resize` and on the media query's own change event, so the phone surface is reached for the price
   of a resize rather than a second boot — which is the whole reason these three fit in this suite.
   The strip is ONE REAL NODE, so this also exercises the hand-off between the two hosts. */
test('R766 ③ every door is reachable on a phone viewport too', async () => {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await page.waitForFunction(() => document.body.classList.contains('m-lyr-tiles'), null, { timeout: 30_000 });
    /* (tools-out-of-layers) the phone's panel for these doors is the Map tools sheet */
    await page.click('#m-fab-tools');
    /* the sheet arrives by transition; poll the thing that is moving rather than guess a number */
    await page.waitForFunction(() => {
      const sh = document.getElementById('tools-sheet');
      return !!sh && sh.classList.contains('show')
        && sh.getBoundingClientRect().top < window.innerHeight - 200;
    }, null, { timeout: 30_000 });
    await page.waitForFunction(() => {
      const t = document.getElementById('layer-tools');
      return !!t && !!t.closest('#tools-sheet .tlp-body');
    }, null, { timeout: 30_000 });
    r766Assert(await r766Doors(), 'phone 375');
    await page.evaluate(() => { try { document.getElementById('tools-done').click(); } catch { /* courtesy */ } });
  } finally {
    if (before) await page.setViewportSize(before);
    /* the strip is handed back to the desktop host by the same placement call; wait for it so a
       later test in this serial suite never sees the page mid-hand-off */
    await page.waitForFunction(() => !document.body.classList.contains('m-lyr-tiles'), null, { timeout: 30_000 })
      .catch(() => { /* restore is courtesy — nothing below asserts on the layout */ });
  }
});

/* ══ (tools-out-of-layers) 「何を見るか」と「何をするか」を分ける — on this suite's booted page ════════════════════
   The Layers panel held the tool rows and the analysis strip under the layers, and the measuring tools sat in a separate
   「Measure ▾」. They are ONE Tools panel now — the toolbar's 「ツール ▾」, and the Map tools sheet on a phone — in four
   sections built by js/map-ui.js `mountTools` from SIM_TOOLS, and every row presses the IntMapOS command the palette,
   the right-click menu and Atlas press. ⚠ HERE AND NOT IN A FILE OF ITS OWN for the reason R766 gives above: a new
   spec is charged the p75 of a boot (36 s) against a core ceiling of 0.3 min (`npm run check:testbudget`, measured
   this round: 0.9 min with the file), and this suite has already booted. Each test leaves the page as it found it.
   The rows are DISCOVERED and compared between surfaces; only the three doors ③ presses are named. */
/** what a Tools panel holds, read off the page: its sections in order, and the rows/buttons of each */
const toolsPanel = (rootSel) => page.evaluate((sel) => {
  const root = document.querySelector(sel); if (!root) return null;
  return Array.from(root.querySelectorAll(':scope > .tlp-sec')).map((s) => ({
    sec: s.dataset.sec, hidden: s.hidden,
    heading: ((s.querySelector('.tlp-sech') || {}).textContent || '').trim(),
    rows: Array.from(s.querySelectorAll('.lst-toolrow[data-act]')).map((b) => b.dataset.act),
    named: Array.from(s.querySelectorAll('.lst-toolrow')).every((b) => !!(b.querySelector('b') || {}).textContent),
    buttons: s.querySelectorAll('button').length,
    strip: !!s.querySelector('#layer-tools'),
  }));
}, rootSel);
const toolsMenuIsOpen = () => page.evaluate(() => document.querySelector('.more-tools-container').classList.contains('open'));
const measureMenuIsOpen = () => page.evaluate(() => document.querySelector('.measure-menu-container').classList.contains('open'));

test('tools-out-of-layers ① Tools holds 測る・描く, the menu left of it the other three sections, and each row is a kernel command', async () => {
  await expect(page.locator('#btn-measure-menu')).toContainText(/Tools|ツール/);
  /* (tools-split) 「Toolsボタンを押したときに出てくるものが多すぎる。Measure & drawの三つだけ出るように。それ以外はその左に。」 */
  await page.click('#btn-measure-menu');
  await page.waitForSelector('#measure-dropdown .tlp-root', { state: 'visible', timeout: 30_000 });
  const own = await toolsPanel('#measure-dropdown .tlp-root');
  await page.evaluate(() => { try { window._closeMeasureMenu(); } catch { /* courtesy */ } });
  /* (ui-polish) a host that holds ONE section draws no heading: the measure controls sit straight in Tools, not inside a fold named after them */
  const bare = await page.evaluate(() => { const r = document.querySelector('#measure-dropdown .tlp-root'); return { bare: r.classList.contains('tlp-bare'), secs: r.querySelectorAll(':scope > .tlp-sec').length, buttons: r.querySelectorAll('button').length }; });
  expect(bare.bare && bare.secs === 0 && bare.buttons > 0, 'Tools holds the measure controls directly, with no section fold').toBe(true);
  void own;
  await toolsMenuOpen();
  try {
    const secs = await toolsPanel('#more-tools-dropdown .tlp-root');
    expect(secs.map((s) => s.sec), 'the other three sections, in order, in the menu left of Tools').toEqual(['tool', 'sim', 'analysis']);
    for (const s of secs) {
      expect(s.hidden, s.sec + ' is shown').toBe(false);
      expect(s.heading.length, s.sec + ' has a heading').toBeGreaterThan(1);
      expect(s.buttons, s.sec + ' offers something to press').toBeGreaterThan(0);
    }
    const by = Object.fromEntries(secs.map((s) => [s.sec, s]));
    /* 測る・描く is the four controls the Measure menu had — the same nodes, so their ids and handlers are unchanged */
    for (const id of ['btn-tool-measure', 'btn-tool-draw', 'btn-tool-radius', 'btn-tool-volume']) {
      expect(await page.locator('#measure-dropdown .tlp-root #' + id).count(), id + ' is in 測る・描く').toBe(1);
    }
    expect(by.tool.rows.length > 0 && by.tool.rows.every((a) => a.startsWith('tool.')), '道具 holds the tool.* rows').toBe(true);
    expect(by.sim.rows.length > 0 && by.sim.rows.every((a) => a.startsWith('sim.')), 'シミュレーション holds the sim.* rows').toBe(true);
    expect(by.tool.named && by.sim.named, 'every row has a name').toBe(true);
    expect(by.analysis.strip, '分析 holds the analysis strip').toBe(true);
    /* every row presses a command the kernel holds — the one door the palette, the right-click menu and Atlas share */
    const all = by.tool.rows.concat(by.sim.rows);
    expect(await page.evaluate((ids) => ids.filter((id) => !(window.IntMapOS && window.IntMapOS.has(id))), all),
      'rows whose command the kernel does not hold').toEqual([]);
    /* one door per simulator: the strip carries no twin of a row */
    expect(await page.locator('#btn-seismic-sim, #btn-pandemic-sim').count(), 'the strip buttons that duplicated two rows are gone').toBe(0);
  } finally { await page.evaluate(() => { try { window._closeMoreToolsMenu(); } catch { /* courtesy */ } }); }
});

test('tools-out-of-layers ② the Layers panel holds no tool row and no analysis strip; a search still finds a tool; the presets stay', async () => {
  const wasOpen = await page.evaluate(() => document.body.classList.contains('lsr-open'));
  if (!wasOpen) await page.click('#lsr-toggle');
  try {
    await page.waitForFunction(() => document.body.classList.contains('lsr-open')
      && document.querySelectorAll('#layer-sidebar-r .lst-tile[data-lid]').length > 20, null, { timeout: 30_000 });
    const inLayers = await page.evaluate(() => ({
      rows: document.querySelectorAll('#layer-sidebar-r .lst-toolrow').length,
      strip: !!document.querySelector('#layer-sidebar-r #layer-tools'),
      presetsMade: !!document.getElementById('lyr-presets'),
      presetsHere: !!document.querySelector('#layer-sidebar-r .lst-presets #lyr-presets'),
    }));
    expect(inLayers.rows, 'tool rows in the Layers panel').toBe(0);
    expect(inLayers.strip, 'the analysis strip is not in the Layers panel').toBe(false);
    if (inLayers.presetsMade) expect(inLayers.presetsHere, 'the layer presets are a section of the Layers panel').toBe(true);
    /* #R291: the Layers search still finds a tool — drawn only while the query is typed */
    await page.fill('#lsr-q', 'directions');
    await expect(page.locator('#layer-sidebar-r .lst-toolhits .lst-toolrow[data-act="tool.directions"]')).toBeVisible();
    await page.fill('#lsr-q', '');
    await expect(page.locator('#layer-sidebar-r .lst-toolrow')).toHaveCount(0);
  } finally {
    if (!wasOpen) await page.evaluate(() => { try { document.getElementById('lsr-toggle').click(); } catch { /* courtesy */ } });
  }
});

test('tools-out-of-layers ③ a row opens its tool, and the menu gets out of the way', async () => {
  await page.evaluate(() => { try { if (window.IntMapRouteUI && window.IntMapRouteUI.isOpen()) window.IntMapRouteUI.close(); } catch { /* none open */ } });
  await toolsMenuOpen();
  await page.locator('#more-tools-dropdown .lst-toolrow[data-act="tool.directions"]').click();
  await page.waitForFunction(() => !!(window.IntMapRouteUI && window.IntMapRouteUI.isOpen()), null, { timeout: 30_000 });
  expect(await toolsMenuIsOpen(), 'the menu closed behind the tool').toBe(false);
  await page.evaluate(() => window.IntMapRouteUI.close());

  await toolsMenuOpen();
  await page.locator('#more-tools-dropdown .lst-toolrow[data-act="sim.seismic"]').click();
  await page.waitForFunction(() => !!(window.IntMapSeismic && window.IntMapSeismic.state().open), null, { timeout: 45_000 });
  await expect(page.locator('#sq-panel')).toBeVisible();
  /* the row reads the module, so it is lit while the simulator runs, and a second press closes it (#R264) */
  await toolsMenuOpen();
  const row = page.locator('#more-tools-dropdown .lst-toolrow[data-act="sim.seismic"]');
  await expect(row).toHaveClass(/\bon\b/);
  await row.click();
  await page.waitForFunction(() => !window.IntMapSeismic.state().open, null, { timeout: 15_000 });

  await page.click('#btn-measure-menu');
  await page.locator('#btn-tool-measure').click();
  await expect(page.locator('#tool-panel')).toBeVisible();
  await expect(page.locator('#btn-measure-menu')).toHaveClass(/tool-on/);
  expect(await measureMenuIsOpen(), 'the menu closed behind the measuring tool').toBe(false);
  await page.locator('#tool-panel .tp-close').click();
  await expect(page.locator('#tool-panel')).toBeHidden();
});

test('tools-out-of-layers ④ on a phone the Map tools sheet has the same sections and rows; the Layers sheet has none', async () => {
  await toolsMenuOpen();   /* (tools-split) the desktop rows are in the menu left of Tools; it builds on first open */
  const desk = await toolsPanel('#more-tools-dropdown .tlp-root');
  await page.evaluate(() => { try { window._closeMoreToolsMenu(); } catch { /* courtesy */ } });
  const before = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await page.waitForFunction(() => document.body.classList.contains('m-lyr-tiles'), null, { timeout: 30_000 });
    await page.click('#m-fab-tools');
    await page.waitForFunction(() => {
      const sh = document.getElementById('tools-sheet');
      return !!sh && sh.classList.contains('show') && !!sh.querySelector('.tlp-root');
    }, null, { timeout: 30_000 });
    const phone = await toolsPanel('#tools-sheet .tlp-root');
    expect(phone.map((s) => s.sec), 'the same four sections').toEqual(['measure', 'tool', 'sim', 'analysis']);
    const rowsOf = (p) => p.filter((s) => s.sec === 'tool' || s.sec === 'sim').flatMap((s) => s.rows);
    expect(rowsOf(phone), 'the same rows as the desktop menu').toEqual(rowsOf(desk));
    expect(await page.locator('#tools-sheet .tlp-sec[data-sec="measure"] [data-proxy="btn-tool-measure"]').count(),
      '測る・描く holds the proxy tiles').toBe(1);
    /* every proxy tile says the WHOLE label of the control it presses (2026-10-11: «Distance / area» read
       «/ area» and «3-D volume» read «volume» — the first word was dropped as if it were an emoji icon) */
    const labels = await page.evaluate(() => [...document.querySelectorAll('#tools-sheet .m-tool-btn[data-proxy]')].map((b) => {
      const real = document.getElementById(b.getAttribute('data-proxy'));
      const word = real && real.querySelector('[data-i18n]');
      return { id: b.getAttribute('data-proxy'), tile: (b.querySelector('span:last-child') || b).textContent.trim(), real: word ? word.textContent.trim() : null };
    }).filter((x) => x.real));
    expect(labels.length, 'proxy tiles with a labelled real control').toBeGreaterThan(3);
    for (const x of labels) expect(x.tile, x.id + ' tile label').toBe(x.real);
    /* a row is pressable where a finger lands, and pressing it lowers the sheet */
    const r = page.locator('#tools-sheet .lst-toolrow[data-act="tool.directions"]');
    await r.scrollIntoViewIfNeeded();
    await r.click();
    await page.waitForFunction(() => !!(window.IntMapRouteUI && window.IntMapRouteUI.isOpen()), null, { timeout: 30_000 });
    expect(await page.evaluate(() => document.getElementById('tools-sheet').classList.contains('show')), 'the sheet went down').toBe(false);
    await page.evaluate(() => window.IntMapRouteUI.close());
    /* the Layers sheet: tiles, and no tool row */
    await page.click('#m-fab-map');
    await page.waitForFunction(() => document.querySelectorAll('#mo-mount-layers .lst-tile[data-lid]').length > 20, null, { timeout: 30_000 });
    expect(await page.locator('#mo-mount-layers .lst-toolrow').count(), 'tool rows in the Layers sheet').toBe(0);
    await page.evaluate(() => { try { document.getElementById('mo-done').click(); } catch { /* courtesy */ } });
  } finally {
    if (before) await page.setViewportSize(before);
    await page.waitForFunction(() => !document.body.classList.contains('m-lyr-tiles'), null, { timeout: 30_000 })
      .catch(() => { /* restore is courtesy — nothing below asserts on the layout */ });
  }
});

/* ══ (time-compare-lapse) 「1914 年 | 今日」 AND THE CLOCK PLAYED FORWARD — on this suite's booted page ══════════
   Not a spec of its own (docs/TESTING.md: a new file is charged an unmeasured p75 to core and to the whole suite,
   and the boot is the whole price). Each test puts back what it moved — the clock, the window, the box it ticked,
   the panel — because the page is shared. The node half is tests/time-compare-lapse-checks.test.mjs.
   ① The comparison window holds its own clock: at 1914 beside a main map at 1960 BOTH draw borders and they are
     different records (js/time-borders.js `collectionAt` for each clock); the window's base is physical geography
     while an era record answers; a present-only feed is not drawn in it, with the reason; the era rule of the main
     map (a polity that had ended is drawn without its name — hist-era-span-fidelity) holds in the window too; the
     share link (`ct=`) brings the window's instant back; Atlas `time.compare` is verified off the window.
   ② The time-lapse plays 1898→1903 one drawn frame per year without skipping, and Köppen (first period 1901) is
     held at 1899 and drawn at the end — which the lapse reports to Atlas. */
const tclWindow = () => page.evaluate(() => {
  const C = window.IntMapCompare, s = C.timeState(), m = C._map();
  let data = null; try { data = m.layers.sourceData('cmp-hb'); } catch (_) { data = null; }
  const feats = data && data.features ? data.features : [];
  const names = [...new Set(feats.map((f) => f.properties && (f.properties.NAME || f.properties.name)).filter(Boolean))];
  const withheld = [...new Set(feats.map((f) => f.properties && f.properties._wName).filter(Boolean))];
  return { s, names, withheld, badge: (document.getElementById('cmp-when') || {}).textContent || '' };
});

test('time-compare-lapse ① the comparison window draws 1914 beside the main map at another instant', async () => {
  test.setTimeout(240_000);
  let navAt = 0;
  try {
    await page.evaluate(() => window.IntMapCompare.open());
    await expect(page.locator('#compare-window')).toBeVisible();
    /* a present-only layer in a 1914 window: not drawn, and the window says why */
    await page.selectOption('#cmp-layers-sel', 'eq');
    await page.click('#compare-window [data-t="own"]');
    await page.fill('#cmp-year', '1914');
    await page.locator('#cmp-year').evaluate((el) => el.dispatchEvent(new Event('change', { bubbles: true })));
    await page.waitForFunction(() => { const s = window.IntMapCompare.timeState(); return s.iso && s.iso.startsWith('1914') && s.verdict; }, null, { timeout: 60_000 });
    let w = await tclWindow();
    expect(w.s.follow).toBe(false);
    expect(w.s.verdict.status).toBe('unstated');
    expect(w.s.held).toBe(true);
    expect(((await page.locator('#cmp-tnote').textContent()) || '').length).toBeGreaterThan(10);
    expect(await page.evaluate(() => window.IntMapCompare._map().layers.getLayout('cmpx-eq', 'visibility'))).not.toBe('visible');

    /* the historical borders: the window at 1914, the main map at 1960 — CShapes' epoch, alone (`cs…`) or with
       Cliopatria composed on the ground CShapes leaves (`cp:cs…`, js/time-borders.js csComposite) */
    await page.selectOption('#cmp-layers-sel', 'histb');
    await page.evaluate(() => window.IntMapTime.setYear(1960, { source: 'ui' }));
    await page.waitForFunction(() => { const s = window.IntMapCompare.timeState(); return s.layer === 'histb' && s.drawn && s.drawn.features > 0 && String(s.drawn.iso).startsWith('1914'); }, null, { timeout: 120_000 });
    await page.waitForFunction(() => { const TB = window.IntMapTimeBorders; return TB.active() && !!TB.currentFC() && /^(cp:)?cs196/.test(String(TB.current())); }, null, { timeout: 120_000 });
    await page.waitForFunction(() => { try { return window.IntMapCompare._map().coords.queryRenderedFeatures(undefined, { layers: ['cmp-hb-l'] }).length > 0; } catch (_) { return false; } }, null, { timeout: 60_000 });
    w = await tclWindow();
    const main = await page.evaluate(() => { const TB = window.IntMapTimeBorders, fc = TB.currentFC();
      return { key: TB.current(), names: fc ? [...new Set(fc.features.map((f) => f.properties && (f.properties.NAME || f.properties.name)).filter(Boolean))] : [] }; });
    expect(w.s.main.iso.startsWith('1960')).toBe(true);
    expect(w.names.length).toBeGreaterThan(20);
    expect(main.names.length).toBeGreaterThan(20);
    /* two records, not one: each instant has polities the other does not */
    expect(w.names.filter((n) => !main.names.includes(n)).length).toBeGreaterThan(0);
    expect(main.names.filter((n) => !w.names.includes(n)).length).toBeGreaterThan(0);
    expect(w.s.drawn.key).not.toBe(main.key);
    expect(w.badge).toContain('1914');
    expect(w.badge).toContain('1960');
    /* under 1914's borders the window does not draw today's political base */
    const base = await page.evaluate(() => { const L = window.IntMapCompare._map().layers;
      return { carto: L.getLayout('cmp-base-carto', 'visibility'), dark: L.getLayout('cmp-base-dark', 'visibility'), water: L.has('cmp-imhb-water') ? L.getLayout('cmp-imhb-water', 'visibility') : 'absent' }; });
    expect(base.carto).not.toBe('visible');
    expect(base.dark).not.toBe('visible');
    expect(base.water).toBe('visible');

    /* the era rule holds in the window: at 1600 the sheet's polities that had already ended are drawn without their
       names (data/hist-era-spans.json — Songhai ended 1591), exactly as the main map's chain answers for 1600 */
    await page.evaluate(() => window.IntMapCompare.setTime({ year: 1600 }));
    await page.waitForFunction(() => { const s = window.IntMapCompare.timeState(); return s.drawn && s.drawn.features > 0 && String(s.drawn.iso).startsWith('1600'); }, null, { timeout: 120_000 });
    w = await tclWindow();
    expect(w.withheld.length).toBeGreaterThan(0);
    for (const n of w.withheld) expect(w.names).not.toContain(n);
    const mainAt1600 = await page.evaluate(async () => { const TB = window.IntMapTimeBorders, H = window.IntMapHistScale;
      const r = await TB.collectionAt(H.utcAt(1600, 5, 15, 12, 0, 0)); return [...new Set(r.fc.features.map((f) => f.properties._wName).filter(Boolean))]; });
    expect([...w.withheld].sort()).toEqual([...mainAt1600].sort());
    await page.evaluate(() => window.IntMapCompare.setTime({ year: 1914 }));

    /* the main map back to today: it draws no era record; the window keeps 1914 */
    await page.evaluate(() => window.IntMapTime.setNow({ source: 'ui' }));
    await page.waitForFunction(() => !window.IntMapTimeBorders.active(), null, { timeout: 30_000 });
    await page.waitForFunction(() => { const s = window.IntMapCompare.timeState(); return s.drawn && s.drawn.features > 0 && String(s.drawn.iso).startsWith('1914'); }, null, { timeout: 60_000 });
    expect((await tclWindow()).s.main.live).toBe(true);

    /* the share link carries the window's instant, and a hash navigation to it brings it back */
    await page.waitForFunction(() => /[#&]ct=1914(&|$)/.test(location.hash) && /[#&]cmp=1/.test(location.hash), null, { timeout: 15_000 });
    const hash = await page.evaluate(() => location.hash);
    await page.evaluate(() => window.IntMapCompare.setTime({ follow: true }));
    await page.waitForFunction(() => !/[#&]ct=/.test(location.hash), null, { timeout: 15_000 });
    navAt = await page.evaluate((h) => { location.hash = h; return Date.now(); }, hash);
    await page.waitForFunction(() => { const s = window.IntMapCompare.timeState(); return s.open && s.follow === false && s.iso && s.iso.startsWith('1914'); }, null, { timeout: 30_000 });
    /* …and a link with the window open but no `ct` is a window at the main map's instant, as a link with no `tt` is a
       map at «now» (js/map-ui.js). Pasted after the first restore has run its timers (see `finally`), so the two are
       not one restore queued behind the other */
    await page.waitForFunction((t) => Date.now() - t > 3600, navAt, { timeout: 15_000 });
    navAt = await page.evaluate((h) => { location.hash = h.replace(/&ct=[^&]*/, ''); return Date.now(); }, hash);
    await page.waitForFunction(() => { const s = window.IntMapCompare.timeState(); return s.open && s.follow === true && s.live === true; }, null, { timeout: 30_000 });

    /* Atlas sets the window through the capability; its verdict is read off the window */
    const res = await page.evaluate(async () => {
      const r = await window.IntMapOS.execute('time.compare', { year: 1500 }, { source: 'test' });
      return { status: r.status, iso: window.IntMapCompare.timeState().iso, state: window.IntMapOS.state() };
    });
    expect(res.status).toBe('completed');
    expect(res.iso.startsWith('1500')).toBe(true);
    expect(res.state).toContain('COMPARISON WINDOW is open at 1500');
    expect(await page.evaluate(async () => (await window.IntMapOS.execute('time.compare', { year: 1500 }, { source: 'test' })).code)).toBe('already_there');
  } finally {
    /* a hash navigation is a full restore whose last passes run on js/map-ui.js's own timers (the layer set re-applied
       at 3.2 s, `restoring` cleared at 3.5 s): let them finish here, or they untick the next test's boxes */
    if (navAt) await page.waitForFunction((t) => Date.now() - t > 3600, navAt, { timeout: 15_000 }).catch(() => {});
    await page.evaluate(() => { try { window.IntMapCompare.setTime({ follow: true }); window.IntMapCompare.close(); } catch (_) { /* nothing open */ }
      try { window.IntMapTime.setNow({ source: 'ui' }); } catch (_) { /* live */ } });
  }
});

test('time-compare-lapse ② the time-lapse plays one drawn frame per year, and Köppen begins to be drawn at 1901', async () => {
  test.setTimeout(240_000);
  const ticked = await page.evaluate(() => document.getElementById('dl-climate').checked);
  try {
    await page.evaluate(() => { window.__lapseYears = []; window.IntMapTime.on((e) => { if (e.source === 'lapse') window.__lapseYears.push(e.isLive ? 'now' : e.year); }); });
    await page.evaluate(() => { const cb = document.getElementById('dl-climate'); if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); } });
    if (await page.evaluate(() => document.getElementById('news-timeline').classList.contains('collapsed'))) await page.click('#ntl-toggle');
    await expect(page.locator('#ntl-lapse-play')).toBeVisible({ timeout: 30_000 });
    await page.click('#ntl-lapse [data-unit="year"]');
    await page.fill('#ntl-lapse-from', '1898');
    await page.fill('#ntl-lapse-to', '1903');
    await page.click('#ntl-lapse [data-fps="4"]');
    await page.click('#ntl-lapse-play');
    await page.waitForFunction(() => window.IntMapTime.when().getUTCFullYear() === 1899 && window.IntMapLayerTime && window.IntMapLayerTime.held('dl-climate'), null, { timeout: 120_000 });
    await page.waitForFunction(() => window.IntMapTime.when().getUTCFullYear() === 1903 && !document.getElementById('ntl-lapse-play').classList.contains('on'), null, { timeout: 180_000 });
    expect(await page.evaluate(() => window.__lapseYears)).toEqual([1898, 1899, 1900, 1901, 1902, 1903]);
    expect(await page.evaluate(() => window.IntMapLayerTime.held('dl-climate'))).toBe(false);
    const st = await page.evaluate(() => window.IntMapOS.state());
    expect(st).toMatch(/TIME-LAPSE stopped \(end\): 1898-06-15 → 1903-06-15/);
    expect(st).toMatch(/began to be drawn: (?!none)/);
    expect(await page.evaluate(async () => (await window.IntMapOS.execute('time.lapse', { from: '1950', to: '1990', unit: 'year', step: 10, fps: 1 }, { source: 'test' })).status)).toBe('completed');
    expect(await page.evaluate(async () => (await window.IntMapOS.execute('time.lapse', { play: false }, { source: 'test' })).status)).toBe('completed');
  } finally {
    await page.evaluate((was) => { try { window.IntMapTime.setNow({ source: 'ui' }); } catch (_) { /* live */ }
      const cb = document.getElementById('dl-climate'); if (cb && cb.checked !== was) { cb.checked = was; cb.dispatchEvent(new Event('change', { bubbles: true })); }
      const x = document.getElementById('ntl-x'); if (x && !document.getElementById('news-timeline').classList.contains('collapsed')) x.click(); }, ticked);
  }
});

/* ══ (timelapse-video-export) THE TIME-LAPSE AS A FILE, AND THE COMPARISON AS ONE PICTURE — on this suite's booted page ══
   Not a spec of its own (docs/TESTING.md, the reason above). The node half (the sink, the layout, the credit rule, the
   container) is tests/timelapse-video-export-checks.test.mjs; these ask Chromium what only it can answer — does the file
   the reader saves DECODE, does it hold one frame per drawn instant (plus the one hold frame that gives the last instant
   its time), and is the credit in its PIXELS. The recorder's own state is read from the same module instance the page
   loaded — its chunk in the dist/ this suite serves (the resource timing list is not a register: it stops at 250
   entries, and a Cesium page is past that before the recorder loads) — nothing is published on window for a test.
   ① the export row records 1900→1903 (square, the default container); the decoded file is 1080×1080, has 4 + 1 frames,
     and each credit line of the band is text on the band in the decoded frame; the credit names the borders' sources.
   ② Atlas `time.lapse {record:true}` writes a portrait WebM; ③ the comparison window at 1914 beside the main map is one
     1920×1080 PNG with both instants credited. */
/* read when asked, not at load: the suite's web server builds dist/ after the spec files are collected */
const tveChunk = () => readdirSync(new URL('../dist/assets/', import.meta.url)).find((f) => /^map-recorder-[^.]+\.js$/.test(f));
const tveRecorder = () => page.evaluate(async (f) => (await import(new URL('./assets/' + f, document.baseURI).href)).recorderState(), tveChunk());
const tveWaitDone = async (timeout) => {
  await expect.poll(async () => { const s = await tveRecorder(); return s && s.phase; }, { timeout, intervals: [500] }).toMatch(/^(done|failed|cancelled)$/);
  return tveRecorder();
};
/* decode the file the reader would save: frames presented while playing it through, its size, and — on its first frame —
   whether each credit line is text on the band (bright strokes on the band's dark ground) and the band's bottom margin,
   where no line is, is that dark ground with no strokes (the map shows through it at 18 %, so it is dark, not uniform) */
const tveDecode = (s) => page.evaluate(async (s) => {
  const blob = await (await fetch(s.url)).blob();
  const out = { type: blob.type, bytes: blob.size };
  const read = (src) => {
    const c = document.createElement('canvas'); c.width = src.width || src.videoWidth; c.height = src.height || src.videoHeight;
    const x = c.getContext('2d'); x.drawImage(src, 0, 0); return { w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data };
  };
  const luma = (im, x, y) => { const i = (y * im.w + x) * 4; return 0.2126 * im.d[i] + 0.7152 * im.d[i + 1] + 0.0722 * im.d[i + 2]; };
  const inspect = (im, band) => {
    const lines = band.lines.map((l) => {
      let bright = 0, n = 0;
      for (let y = l.y; y < l.y + l.h; y++) for (let x = l.x; x < l.x + l.w; x += 1) { n++; if (luma(im, x, y) > 150) bright++; }
      return bright / n;
    });
    /* the band's bottom margin (below the last line): the band's ground — dark, and no stroke in it */
    let sum = 0, bright = 0, n = 0;
    for (let y = im.h - Math.round(band.h * 0.08); y < im.h - 2; y++) for (let x = 0; x < im.w; x += 3) { const v = luma(im, x, y); sum += v; if (v > 150) bright++; n++; }
    return { lines, groundMean: sum / n, groundBright: bright / n };
  };
  if (s.kind === 'image') {
    const img = new Image(); img.src = URL.createObjectURL(blob); await img.decode();
    const im = read(img); return Object.assign(out, { w: im.w, h: im.h }, inspect(im, s.band));
  }
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = URL.createObjectURL(blob);
  await new Promise((r, j) => { v.onloadedmetadata = r; v.onerror = () => j(new Error('the file does not decode: ' + (v.error && v.error.message))); });
  out.w = v.videoWidth; out.h = v.videoHeight; out.duration = v.duration;
  await new Promise((r) => { v.onseeked = r; v.currentTime = 0; });
  Object.assign(out, inspect(read(v), s.firstBand));
  const shown = []; const cb = (_, md) => { shown.push(md.mediaTime); v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb);
  await v.play(); await new Promise((r) => { v.onended = r; setTimeout(r, 30_000); });
  out.decoded = v.getVideoPlaybackQuality().totalVideoFrames; out.shown = shown.length;
  return out;
}, s);
const tveBandIsText = (d) => {
  expect(d.lines.length, 'the decoded frame must carry credits').toBeGreaterThan(0);
  for (const f of d.lines) { expect(f, 'a credit line of the band holds no text').toBeGreaterThan(0.02); expect(f, 'a credit line is a solid block, not text').toBeLessThan(0.7); }
  expect(d.groundMean, 'the band\'s ground is not the dark band').toBeLessThan(70);
  expect(d.groundBright, 'the band\'s margin has strokes in it').toBeLessThan(0.01);
};

test('timelapse-video-export ① the lapse is written to a file that decodes, one frame per drawn instant, with the credit in its pixels', async () => {
  test.setTimeout(300_000);
  try {
    await page.evaluate(() => { window.__tveYears = []; window.IntMapTime.on((e) => { if (e.source === 'lapse') window.__tveYears.push(e.isLive ? 'now' : e.year); }); });
    if (await page.evaluate(() => document.getElementById('news-timeline').classList.contains('collapsed'))) await page.click('#ntl-toggle');
    await expect(page.locator('#ntl-lapse-play')).toBeVisible({ timeout: 30_000 });
    await page.click('#ntl-lapse [data-unit="year"]');
    await page.fill('#ntl-lapse-from', '1900');
    await page.fill('#ntl-lapse-step', '1');   /* the page is shared: an earlier run (Atlas, step 10) leaves its step in the field */
    await page.fill('#ntl-lapse-to', '1903');
    await page.click('#ntl-lapse [data-fps="4"]');
    await page.click('#ntl-rec-open');
    await expect(page.locator('#ntl-rec-video')).toBeVisible({ timeout: 30_000 });
    await page.click('#ntl-rec [data-size="square"]');
    await page.click('#ntl-rec-video');
    const s = await tveWaitDone(180_000);
    expect(s.phase, JSON.stringify(s)).toBe('done');
    expect(await page.evaluate(() => window.__tveYears)).toEqual([1900, 1901, 1902, 1903]);
    expect(s.frames).toBe(4); expect(s.total).toBe(4); expect(s.encoded).toBe(5);
    expect(s.instants).toEqual(['1900', '1901', '1902', '1903']);
    /* 1900–1903 is answered by CShapes 2.0's day-dated sheets: the band credits them — and the base credit the page shows
       (#map-credit), whichever base this page is on, is in the band or inside a fuller credit of the same source */
    expect(s.credits.join(' | ')).toMatch(/CShapes/);
    const base = (await page.locator('#map-credit').textContent()).replace(/\s+/g, ' ').trim();
    expect(base.length).toBeGreaterThan(0);
    expect(s.credits.some((c) => c.includes(base)), base + ' is not in ' + s.credits.join(' | ')).toBe(true);
    await expect(page.locator('#ntl-rec-credits')).toContainText('CShapes');
    expect(await page.locator('#ntl-rec-save').getAttribute('download')).toMatch(new RegExp('^intmap-timelapse-1900-1903-1080x1080\\.' + s.ext + '$'));
    const d = await tveDecode(s);
    expect([d.w, d.h]).toEqual([1080, 1080]);
    expect(d.type).toBe(s.ext === 'mp4' ? 'video/mp4' : 'video/webm');
    expect(d.decoded, 'decoded frames ≠ drawn instants + the hold').toBe(s.frames + 1);
    /* (timelapse-hold-frame) the file is written by the encoder that stamps every frame itself — the path that cannot
       drop one (js/map-recorder.js «THE VIDEO WRITERS») — so the map's waits are not in it and neither is the machine's
       load: four instants and the hold at 4 a second last exactly 5/4 s */
    expect(s.via).toBe('webcodecs');
    expect(d.duration).toBeCloseTo((s.frames + 1) / 4, 2);
    tveBandIsText(d);
  } finally {
    await page.evaluate(() => { try { window.IntMapTime.setNow({ source: 'ui' }); } catch (_) { /* live */ } });
  }
});

test('timelapse-video-export ② Atlas records a portrait WebM; ③ the comparison window beside the main map is one picture', async () => {
  test.setTimeout(240_000);
  try {
    const r = await page.evaluate(async () => { const x = await window.IntMapOS.execute('time.lapse', { from: '1910', to: '1911', unit: 'year', step: 1, fps: 4, record: true, size: 'portrait', format: 'webm' }, { source: 'test' }); return { status: x.status }; });
    expect(r.status).toBe('completed');
    const s = await tveWaitDone(120_000);
    expect(s.phase, JSON.stringify(s)).toBe('done');
    expect([s.ext, s.w, s.h, s.frames]).toEqual(['webm', 1080, 1920, 2]);
    const d = await tveDecode(s);
    expect([d.w, d.h, d.decoded]).toEqual([1080, 1920, 3]);
    expect(s.via).toBe('webcodecs'); expect(d.duration).toBeCloseTo(3 / 4, 2);
    tveBandIsText(d);
    /* ③ the comparison: the window at 1914, the main map at 1960 */
    /* both maps have drawn their instant's borders — the same waits as time-compare-lapse ① */
    await page.evaluate(() => window.IntMapCompare.open());
    await page.selectOption('#cmp-layers-sel', 'histb');
    await page.evaluate(() => { window.IntMapCompare.setTime({ year: 1914 }); window.IntMapTime.setYear(1960, { source: 'ui' }); });
    await page.waitForFunction(() => { const s = window.IntMapCompare.timeState(); return s.layer === 'histb' && s.drawn && s.drawn.features > 0 && String(s.drawn.iso).startsWith('1914'); }, null, { timeout: 120_000 });
    await page.waitForFunction(() => { const TB = window.IntMapTimeBorders; return TB.active() && !!TB.currentFC() && /^(cp:)?cs196/.test(String(TB.current())); }, null, { timeout: 120_000 });
    await page.waitForFunction(() => { try { return window.IntMapCompare._map().coords.queryRenderedFeatures(undefined, { layers: ['cmp-hb-l'] }).length > 0; } catch (_) { return false; } }, null, { timeout: 60_000 });
    await page.click('#ntl-rec [data-size="landscape"]');
    await page.click('#ntl-rec-image');
    const p = await tveWaitDone(60_000);
    expect(p.phase, JSON.stringify(p)).toBe('done');
    expect(p.kind).toBe('image');
    expect(p.instants[0]).toMatch(/1914/); expect(p.instants[1]).toMatch(/1960/);
    expect(p.credits.join(' | ')).toMatch(/CShapes/);
    const im = await tveDecode(p);
    expect([im.type, im.w, im.h]).toEqual(['image/png', 1920, 1080]);
    tveBandIsText(im);
  } finally {
    await page.evaluate(() => { try { window.IntMapCompare.setTime({ follow: true }); window.IntMapCompare.close(); } catch (_) { /* nothing open */ }
      try { window.IntMapTime.setNow({ source: 'ui' }); } catch (_) { /* live */ }
      const x = document.getElementById('ntl-x'); if (x && !document.getElementById('news-timeline').classList.contains('collapsed')) x.click(); });
  }
});

/* ══ (installable-app) INTMAP AS AN INSTALLED APP, ASKED OF THE BROWSER ══════════════════════════
   PRODUCT.md §1 said 「PWA としても入る」 while there was no manifest. tests/installable-app-checks.test.mjs
   evaluates the generator, the shell list and the worker in Node; these ask Chromium what only it can
   answer. ⚠ IN THIS SUITE, NOT A FILE OF THEIR OWN (docs/TESTING.md: a new spec file is charged to the
   gate's ceiling at the unmeasured p75): ①–④ reuse the boot above. ⑤ is the one that cannot — the
   suite's context blocks service workers (playwright.config.js), and the subject IS the worker — so it
   pays for a second boot in a context of its own, and runs last. */
const IA_TOKYO = { latitude: 35.6812, longitude: 139.7671, accuracy: 30 };
const iaCentreOff = () => page.evaluate((t) => { const c = window.IntMapGeoEngine.camera.getCenter(); return Math.hypot(c.lng - t.longitude, c.lat - t.latitude); }, IA_TOKYO);
const iaMarker = () => page.evaluate(() => {
  try { const f = window.IntMapLocate.last(); return { fix: f ? [f.lng, f.lat, f.acc] : null, circle: window.IntMapGeoEngine.layers.hasSource('imloc-acc') }; } catch (_) { return { fix: null, circle: false }; }
});
const iaAway = () => page.evaluate(() => { try { window.IntMapLocate.stop(); } catch (_) {} window.IntMapGeoEngine.camera.jumpTo({ center: [-60, -20], zoom: 3 }); });

test('installable-app ① Chromium parses the manifest and finds nothing that stops installation', async () => {
  const href = await page.evaluate(() => document.querySelector('link[rel="manifest"]').href);
  expect(href).toMatch(/\/manifest\.webmanifest$/);
  const cdp = await page.context().newCDPSession(page);
  try {
    const mf = await cdp.send('Page.getAppManifest');
    expect(mf.errors, 'the manifest parses without errors').toEqual([]);
    const parsed = JSON.parse(mf.data);
    expect(parsed.name).toBe(await page.evaluate(() => document.querySelector('meta[name="apple-mobile-web-app-title"]').content));
    for (const ic of parsed.icons) {
      const r = await page.request.get(new URL(ic.src, href).href);
      expect(r.status(), ic.src).toBe(200);
      expect(r.headers()['content-type']).toMatch(/image\/png/);
    }
    /* Chromium's own install criteria — the list the address bar's install button reads */
    await expect.poll(async () => (await cdp.send('Page.getInstallabilityErrors')).installabilityErrors.map((e) => e.errorId),
      { timeout: 30_000, message: 'the page is installable' }).toEqual([]);
  } finally { await cdp.detach().catch(() => {}); }
  expect(await page.evaluate(() => ({ apple: !!document.querySelector('link[rel="apple-touch-icon"]'), themes: document.querySelectorAll('meta[name="theme-color"]').length })))
    .toEqual({ apple: true, themes: 2 });
});

test('installable-app ② Atlas\'s view.locate moves the map to the device and draws the live marker from the SAME reading', async () => {
  const ctx = page.context();
  await ctx.grantPermissions(['geolocation']);
  await ctx.setGeolocation(IA_TOKYO);
  await iaAway();
  const res = await page.evaluate(() => window.IntMapConsole.dispatch({ type: 'locate' }));
  expect(res && res.ok, JSON.stringify(res)).toBe(true);
  expect(res.exec).toMatchObject({ lat: IA_TOKYO.latitude, lng: IA_TOKYO.longitude, provenance: 'device_location' });
  await expect.poll(iaCentreOff, { timeout: 20_000 }).toBeLessThan(0.01);
  /* the marker is drawn from the fix view.locate handed over — not from a second reading of the sensor */
  await expect.poll(iaMarker, { timeout: 20_000 }).toEqual({ fix: [IA_TOKYO.longitude, IA_TOKYO.latitude, IA_TOKYO.accuracy], circle: true });
});

test('installable-app ③ the desktop control under the compass does the same, and lights up only when the map is on the fix', async () => {
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation(IA_TOKYO);
  await iaAway();
  const btn = page.locator('#btn-locate');
  await expect(btn).toBeVisible();
  await expect(btn).not.toHaveClass(/\bon\b/);
  await btn.click();
  await expect.poll(iaCentreOff, { timeout: 20_000 }).toBeLessThan(0.01);
  await expect.poll(iaMarker, { timeout: 20_000 }).toEqual({ fix: [IA_TOKYO.longitude, IA_TOKYO.latitude, IA_TOKYO.accuracy], circle: true });
  await expect(btn).toHaveClass(/\bon\b/, { timeout: 10_000 });
  await page.evaluate(() => window.IntMapGeoEngine.camera.jumpTo({ center: [-60, -20] }));
  await expect(btn).not.toHaveClass(/\bon\b/, { timeout: 10_000 });
  await page.evaluate(() => { try { window.IntMapLocate.stop(); } catch (_) {} });
});

test('installable-app ④ a refused permission is said as a refusal, not swallowed', async () => {
  await page.context().clearPermissions();
  /* headless Chromium answers an ungranted geolocation as PERMISSION_DENIED */
  const res = await page.evaluate(async () => {
    const result = await window.IntMapConsole.dispatch({ type: 'locate' });
    return { ok: result.ok, html: String(result.html || '') };
  });
  expect(res.ok).toBe(false);
  expect(res.html).toMatch(/denied|blocked/i);
});

test('installable-app ⑤ with the shell filled, the app opens offline and says so — and says when it is back', async ({ browser }) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({ storageState: seededStorageState(), serviceWorkers: 'allow' });
  await installHermeticRouting(context);
  try {
    const p = await context.newPage();
    await p.goto('/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await p.waitForFunction(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller), null, { timeout: 60_000 });
    /* the worker has filled its shell: the document and every file the build wrote into dist/sw.js */
    const filled = await (await p.waitForFunction(async () => {
      const lit = /\/\*__INTMAP_APP_SHELL__\*\/(.*?)\/\*__INTMAP_APP_SHELL_END__\*\//s.exec(await (await fetch('sw.js')).text());
      const shell = JSON.parse(lit[1]);
      if (!shell.build) return { error: 'dist/sw.js carries no build — the shell was not injected' };
      const scope = (await navigator.serviceWorker.ready).scope;
      const keys = (await (await caches.open('intmap-shell-' + shell.build)).keys()).map((r) => r.url);
      const want = [scope, ...shell.immutable, ...shell.mutable].map((f) => new URL(f, scope).href);
      return want.every((u) => keys.includes(u)) ? { files: want.length } : false;
    }, null, { timeout: 90_000, polling: 1000 })).jsonValue();
    expect(filled.error, filled.error).toBeUndefined();
    expect(filled.files).toBeGreaterThan(5);

    await context.setOffline(true);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await expect(p).toHaveTitle(/IntMap/);
    /* the module graph ran out of the shell: js/installable-app.js is what shows the notice */
    await expect(p.locator('#im-offline')).toBeVisible({ timeout: 60_000 });
    await expect(p.locator('#im-offline-now')).toBeVisible();
    await expect(p.locator('#im-offline-reload')).toBeHidden();

    await context.setOffline(false);
    await expect(p.locator('#im-offline-back')).toBeVisible({ timeout: 30_000 });
    await expect(p.locator('#im-offline-now')).toBeHidden();
    await expect(p.locator('#im-offline-reload')).toBeVisible();
  } finally { await context.close().catch(() => {}); }
});

/* ══ (compare-window-bounds) 「ウィンドウは画面左上にはそれ以上外に行かないのに、右下には埋もれてしまう」「リサイズ、挙動がバグってる」
   「謎のToday/Today表示」 — on this suite's booted page, putting back what it moved. Measured before the fix at 1280×800: a header
   drag to the bottom-right left the window at [1220,770,1661,1111]; a press on the top edge started the header drag AND the
   resize, and after release the window followed the bare pointer; every edge grab grew it by its 2 px border; the time pill
   read «Today|Today» while following the main map. */
test('compare-window-bounds the compare window stays on screen on all four sides, and the top edge only resizes', async () => {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 1280, height: 800 });
  try {
    await page.evaluate(() => window.IntMapCompare.open());
    await expect(page.locator('#compare-window')).toBeVisible();
    const out = await page.evaluate(() => {
      const win = document.getElementById('compare-window'), h = win.querySelector('.cmp-head');
      const R = () => { const r = win.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
      const P = (el, type, x, y, b) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, buttons: b ? 1 : 0, isPrimary: true, pointerType: 'mouse' }));
      const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight, o = { vw, vh };
      const drag = (tx, ty) => { const r = win.getBoundingClientRect(); P(h, 'pointerdown', r.left + 100, r.top + 20, 1); P(h, 'pointermove', tx, ty, 1); P(h, 'pointerup', tx, ty, 0); };
      drag(vw + 600, vh + 600); o.br = R();
      drag(-600, -600); o.tl = R();
      drag(500, 300);
      /* the top edge: a resize, and nothing of the header drag survives the release */
      let r = R(); let x = r.l + r.w / 2, y = r.t + 3;
      P(document.elementFromPoint(x, y), 'pointerdown', x, y, 1); P(document, 'pointermove', x, y - 40, 1); P(document, 'pointerup', x, y - 40, 0);
      o.n0 = r; o.n1 = R();
      P(h, 'pointermove', o.n1.l + 150, o.n1.t + 200, 0); o.hover = R();
      /* the corner past the screen stops at the screen */
      r = R(); x = r.r - 3; y = r.b - 3;
      P(document.elementFromPoint(x, y), 'pointerdown', x, y, 1); P(document, 'pointermove', vw + 900, vh + 900, 1); P(document, 'pointerup', vw + 900, vh + 900, 0);
      o.se = R();
      return o;
    });
    expect(out.br.r).toBeLessThanOrEqual(out.vw + 0.5);
    expect(out.br.b).toBeLessThanOrEqual(out.vh + 0.5);
    expect(out.tl.l).toBeGreaterThanOrEqual(-0.5);
    expect(out.tl.t).toBeGreaterThanOrEqual(-0.5);
    expect(Math.abs(out.n1.t - (out.n0.t - 40))).toBeLessThan(1);
    expect(Math.abs(out.n1.b - out.n0.b)).toBeLessThan(1);
    expect(Math.abs(out.n1.w - out.n0.w)).toBeLessThan(1);
    expect(out.hover).toEqual(out.n1);
    expect(out.se.r).toBeLessThanOrEqual(out.vw + 0.5);
    expect(out.se.b).toBeLessThanOrEqual(out.vh + 0.5);
    /* one label while the two instants read the same, two when they differ */
    await page.evaluate(() => window.IntMapCompare.setTime({ follow: true }));
    expect(await page.locator('#cmp-when').textContent()).not.toContain('|');
    /* a year the main map is not at, whatever an earlier test left it on */
    const yr = await page.evaluate(() => { const y = window.IntMapTime.isLive() ? 1914 : (window.IntMapTime.when().getUTCFullYear() === 1914 ? 1915 : 1914); window.IntMapCompare.setTime({ year: y }); return y; });
    const diff = await page.locator('#cmp-when').textContent();
    expect(diff).toContain(String(yr));
    expect(diff).toContain('|');
  } finally {
    await page.evaluate(() => { try { window.IntMapCompare.setTime({ follow: true }); window.IntMapCompare.close(); } catch (_) {} });
    if (before) await page.setViewportSize(before);
  }
});

/* 「Chronosボタンでスクロールするときに、1900や1600、123000BCといった目盛りの或る年代にしか離散的にしかスクラブできないのは不便。」
   The collapsed rail is a scrub surface: a drag and the wheel reach years BETWEEN the marks, the panel stays shut,
   and a mark is still an exact jump. */
test('chronos-peek-scrub the collapsed Chronos rail scrubs continuously by drag and wheel', async () => {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 900 });
  try {
    await page.evaluate(() => document.getElementById('news-timeline').classList.add('collapsed'));
    await expect(page.locator('#ntl-peek .ntl-peek-track')).toBeVisible({ timeout: 15_000 });
    const r = await page.evaluate(async () => {
      const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const T = window.IntMapTime, tl = document.getElementById('news-timeline'), peek = document.getElementById('ntl-peek');
      const track = peek.querySelector('.ntl-peek-track'), box = track.getBoundingClientRect();
      const markYears = new Set(Array.from(peek.querySelectorAll('.ntl-peek-m')).map((m) => m.dataset.year));
      const yr = () => { const s = T.state(); return s.isLive ? 'now' : s.year; };
      const pe = (type, x, extra) => new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: box.top + box.height / 2, button: 0, buttons: type === 'pointerup' ? 0 : 1 }, extra));
      const y0 = box.top + box.height / 2;
      const out = { dragYears: [], wheelYears: [], markYears: Array.from(markYears) };
      /* a drag from 20% to 60% of the rail, in 8 steps, on bare track (between the marks) */
      const x = (f) => box.left + box.width * f;
      track.dispatchEvent(pe('pointerdown', x(0.2)));
      for (let i = 1; i <= 8; i++) { track.dispatchEvent(pe('pointermove', x(0.2 + 0.4 * i / 8))); await frame(); out.dragYears.push(yr()); }
      out.scrubClass = peek.classList.contains('scrub');
      track.dispatchEvent(pe('pointerup', x(0.6)));
      await frame();
      out.scrubClassAfter = peek.classList.contains('scrub');
      out.collapsedAfterDrag = tl.classList.contains('collapsed');
      /* the wheel, three notches down = later */
      for (let i = 0; i < 3; i++) { peek.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100, clientX: x(0.5), clientY: y0 })); await frame(); out.wheelYears.push(yr()); }
      out.collapsedAfterWheel = tl.classList.contains('collapsed');
      /* a mark is still an exact jump */
      const mk = Array.from(peek.querySelectorAll('.ntl-peek-m')).find((m) => m.dataset.year !== 'now' && +m.dataset.year > T.min);
      mk.click(); await frame();
      out.markTarget = +mk.dataset.year; out.markNow = yr();
      T.setNow({ source: 'ui' });
      return out;
    });
    const nums = r.dragYears.filter((y) => y !== 'now');
    expect(new Set(r.dragYears).size, 'a drag visits many distinct years: ' + r.dragYears).toBeGreaterThanOrEqual(5);
    expect(nums.some((y) => !r.markYears.includes(String(y))), 'a drag reaches a year that is not a mark').toBe(true);
    expect(r.scrubClass, 'the rail is in its scrubbing state mid-drag').toBe(true);
    expect(r.scrubClassAfter, 'and leaves it on release').toBe(false);
    expect(r.collapsedAfterDrag, 'a rail gesture does not open the panel').toBe(true);
    const w = r.wheelYears;
    expect(w.every((y) => y !== 'now' && (typeof w[0] === 'number')), 'the wheel stays on a past year: ' + w).toBe(true);
    expect(w[1] > w[0] && w[2] > w[1], 'wheel down moves later, monotonically: ' + w).toBe(true);
    expect(w.some((y) => !r.markYears.includes(String(y))), 'the wheel reaches a year that is not a mark').toBe(true);
    expect(r.collapsedAfterWheel, 'the wheel does not open the panel').toBe(true);
    expect(r.markNow, 'a mark still jumps to exactly its year').toBe(r.markTarget);
  } finally {
    await page.evaluate(() => { try { window.IntMapTime.setNow({ source: 'ui' }); } catch (_) { /* ignore */ } });
    if (before) await page.setViewportSize(before);
  }
});


/* ══ atlas-objects-unify — draw → restyle → open the same object, for a line and an area ═══════════════
   A line Atlas drew could not be recoloured. Asked through the door Atlas uses (IntMapConsole.dispatch), over several calls:
   ① drawLine / drawPolygon return an object id that is in the universal list; ② `object set` restyles THAT id and the list reads it back;
   ③ the Objects panel opens the same objects (frosted, colour, area); ④ an object that cannot take a change says so. (Lives here: one boot, not a spec of its own.) */
const dispatch = (a) => page.evaluate((x) => window.IntMapConsole.dispatch(x), a);
const obj = (id) => page.evaluate((i) => window.IntMapObjects.getObj(i), id);

test('atlas-objects-unify ① a line and an area Atlas draws come back with an id that is in the object list', async () => {
  await page.evaluate(() => window.IntMapLazy.need('atlasConsole'));
  await page.waitForFunction(() => !!(window.IntMapConsole && window.IntMapConsole.dispatch && window.IntMapObjects), null, { timeout: 45_000 });
  const line = await dispatch({ type: 'drawLine', points: [[-0.12, 51.5], [2.35, 48.85]], label: 'LP', color: '#0a84ff' });
  expect(line.ok).toBeTruthy();
  const lid = (line.objectIds || [])[0];
  expect(lid, 'drawLine returns an object id').toBeTruthy();
  const area = await dispatch({ type: 'drawPolygon', points: [[0, 50], [3, 50], [3, 52], [0, 52]], label: 'PG' });
  const aid = (area.objectIds || [])[0];
  expect(aid, 'drawPolygon returns an object id').toBeTruthy();
  const l = await obj(lid), a = await obj(aid);
  expect(l.kind).toBe('line');
  expect(l.editable).toEqual(expect.arrayContaining(['color', 'width', 'opacity']));
  expect(a.kind).toBe('poly');
  expect(a.areaKm2, 'an area has its size').toBeGreaterThan(1000);
  test.info().annotations.push({ type: 'ids', description: lid + ' ' + aid });
  await page.evaluate(([x, y]) => { window.__ids = { line: x, area: y }; }, [lid, aid]);
});

test('atlas-objects-unify ② object set restyles that id — colour, width, opacity — and the list reads it back (a line and an area)', async () => {
  const { line, area } = await page.evaluate(() => window.__ids);
  const r = await dispatch({ type: 'object', op: 'set', id: line, color: 'red', width: 6, opacity: 0.5 });
  expect(r.ok).toBeTruthy();
  const l = await obj(line);
  expect(l.color).toBe('#ff0000');
  expect(l.width).toBe(6);
  expect(l.opacity).toBe(0.5);
  /* the same turn on the map: the line source carries what the object now says */
  const fe = await page.evaluate(() => { const s = window.__imap.getSource('nlq-line-src'); const d = s && (s._data || s.serialize().data); return d && d.features && d.features[0] && d.features[0].properties; });
  if (fe) { expect(fe.color).toBe('#ff0000'); expect(fe.w).toBe(6); }
  const r2 = await dispatch({ type: 'object', op: 'set', id: area, color: '#00aa55', opacity: 0.8, width: 3 });
  expect(r2.ok).toBeTruthy();
  const a = await obj(area);
  expect(a.color).toBe('#00aa55');
});

test('atlas-objects-unify ③ the Objects panel opens the same objects: frosted, with the colour and the area', async () => {
  await page.evaluate(() => window.IntMapObjects.open());
  const panel = page.locator('#iol-panel');
  await expect(panel).toBeVisible();
  const bf = await panel.evaluate((el) => getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter);
  expect(bf).toMatch(/blur/);
  await expect(panel.locator('.iol-ar').first()).toContainText(/km²|m²/);
  const { line } = await page.evaluate(() => window.__ids);
  const row = panel.locator('.iol-row', { hasText: 'LP' }).first();
  await expect(row).toBeVisible();
  await expect(row.locator('input[data-act="color"]')).toHaveValue('#ff0000');
});

test('atlas-objects-unify ④ an object that cannot take a change says so', async () => {
  const r = await dispatch({ type: 'object', op: 'set', id: 'no-such-object', color: 'red' });
  expect(r.ok).toBeFalsy();
  const bad = await dispatch({ type: 'object', op: 'set', id: (await page.evaluate(() => window.__ids)).line, color: 'not-a-colour' });
  expect(bad.ok).toBeFalsy();
});
