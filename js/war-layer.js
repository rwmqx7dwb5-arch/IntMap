/* ============================================================================
 *  IntMap · THE WORLD WARS ON THE CLOCK — the layer itself   (#R349, split in two at #R409)
 * ----------------------------------------------------------------------------
 *  「WW1, WW2の月日ごとの勢力変遷も見れるように。」 While a row is on, it redraws itself for the day
 *  its own legend is standing on: who held what, where the front ran, and which operations were
 *  being fought — on that day.
 *
 *  ══ ONE FACTORY, ONE INSTANCE PER WAR   (#R409) ═════════════════════════════════════════════
 *  「WW1とWW2でレイヤーを分けろ。」 There are now TWO rows and two of everything the map carries:
 *  ww1-fill / ww1-out / ww1-front / ww1-evt / ww1-evtlbl over ww1-src / ww1-line-src / ww1-evt-src,
 *  and the same again for ww2. What is NOT duplicated is the arithmetic: data/wars.json, the
 *  CShapes table and the ring cache are read once and shared, and `makeWar()` is one closure that
 *  both instances are built from — the reason the two can never disagree about how a cut is drawn.
 *  An instance is created the first time ITS row is switched on, so a reader who only ever opens
 *  WW2 never pays for WW1's sources.
 *
 *  ══ ITS OWN CLOCK, AND CHRONOS IS NOT ITS SLAVE   (#R409) ═══════════════════════════════════
 *  「凡例内にタイムスライダーをつけろ。」「付ける。Chronosは動かすな。」 The legend carries the
 *  transport and the day slider, and BOTH move only this layer's date. Chronos is read, never
 *  written by them: a play button that dragged the master clock forward would move the news, the
 *  borders, the terminator and every statistic in the app once every hundred milliseconds.
 *  The two clocks are tied in one direction and it is stated in the legend:
 *    · switching the row ON seeds the layer's date from Chronos — and, if Chronos is outside this
 *      war, moves Chronos to the war's first day, ONCE, because a layer switched on into an empty
 *      map is a layer that looks broken (the reader chose this over a legend that only offers a
 *      button);
 *    · moving Chronos afterwards re-seeds the layer and PAUSES playback — an explicit move of the
 *      master clock wins over an animation — but ONLY when the instant lands inside this war. A
 *      clock at 1916 says nothing about WW2, so the WW2 layer holds the day it was showing rather
 *      than clamping itself to 1 September 1939;
 *    · moving the slider, or playing, changes nothing but this layer.
 *  ⚠ Chronos has no ticker (js/chronos.js broadcasts only when something sets it), so «follow
 *  Chronos» cannot fight the slider on its own.
 *
 *  ══ IT ARRIVES WHEN SOMEBODY ASKS, AND NOT BEFORE ═══════════════════════════════════════════
 *  ⚠ THIS FILE IS NOT IN src/main.js. js/war-fronts.js is — a shell that builds the two Layers rows
 *  and the IntMapOS commands and nothing else — and it fetches this one through js/lazy-modules.js
 *  the first time a row is switched on. The reason is measured rather than stylistic: eager and
 *  whole, these files cost tens of kB on EVERY session, and both rows are off by default. That is
 *  precisely what scripts/perf-budget.mjs exists to notice.
 *
 *  ══ WHERE EVERY SHAPE ON SCREEN COMES FROM ══════════════════════════════════════════════════
 *   · the OUTLINES are CShapes 2.0 (data/cshapes.js — already on the machine, the time machine loads
 *     it), taken at the EXACT DATE rather than by year, which is how Poland can exist on 1 September
 *     1939 and be redrawn on 8 May 1945 without this file knowing anything about borders;
 *   · WHO HELD each of them is data/wars.json, keyed by CShapes' own gwcode, changing on the days the
 *     record gives;
 *   · the AREA either side of a front is not stored anywhere — it is cut from the outline by the line
 *     itself, in js/war-geom.js, by the same code scripts/build-wars.mjs used to prove the line cuts
 *     the country it claims to and that named cities land under the right army;
 *   · the COLOUR AND NAME OF EACH KIND OF OPERATION are the shipped `kinds` table (#R409). They are
 *     not written here: a kind that had a colour in this file and no name in the record was exactly
 *     how three kinds came to exist with nothing checking the record against them.
 *
 *  ⚠ THE LINE ON SCREEN IS ALWAYS DATED, AND THE DATE IS NOT TODAY'S. The record gives front
 *  positions for the days somebody wrote one down. Between those days this layer holds the last one
 *  and the legend says which day it is from — it never slides a line to make the animation smooth,
 *  because a line that moves on a day no source describes is a claim nobody made.
 * ==========================================================================*/
import { WarGeom } from './war-geom.js';
import { everyTick, stopTick } from './runtime.js';
import { IntMapTime } from './chronos.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import * as bus from './bus.js';
import { readWithin } from './fetch-deadline.js';   /* (exempting-ledgers-fetch) data/wars.json, under a clock of silence */
import { clockFor } from './proxy-fetch.js';


export function warLayer(HOST) {
  const L = IntMapLang.pick(() => HOST.lang);
  const GE = () => IntMapGeoEngine;

  let data = null, cs = null, door = null, loading = null, inWars = [];
  const insts = new Map();          /* war id → the instance, built on that row's first ON */

  const canDraw = () => { try { return !!HOST.canDraw(); } catch (_) { try { return !!GE().ready(); } catch (__) { return false; } } };
  /* a 9-language object out of data/wars.json — the keys are js/lang-registry.js's own codes */
  const say = (o) => (o && (o[HOST.lang] || o.en)) || '';
  const esc = (x) => HOST.escapeHtml(String(x == null ? '' : x));
  /* the Wikipedia subdomain for the reader's language — the registry's BCP-47 tag with the script
     subtag stripped, because zh-hans.wikipedia.org does not exist (js/atlas-sources.js, #R318). */
  const wikiHost = () => { try { return String(IntMapLang.htmlTag(HOST.lang) || 'en').split('-')[0].toLowerCase() || 'en'; } catch (_) { return 'en'; } };
  const DAY = 86400000;
  const dayOf = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY);
  const addDays = (d, n) => new Date((dayOf(d) + n) * DAY).toISOString().slice(0, 10);
  const clampDate = (d, lo, hi) => (d < lo ? lo : (d > hi ? hi : d));

  /* ⚠ (#R409) A FIGURE IS A CITED RANGE, NOT A MEASUREMENT. `cas` / `str` are «commonly cited, both
     sides together»; a pair means the sources disagree and the legend prints both ends. Compact
     notation is the reader's own — 1.2M in English is 120万 in Japanese. */
  let _nfKey = null, _nf = null;
  function num(n) {
    try {
      const tag = IntMapLang.htmlTag(HOST.lang) || 'en';
      if (_nfKey !== tag) { _nf = new Intl.NumberFormat(tag, { notation: 'compact', maximumFractionDigits: 1 }); _nfKey = tag; }
      return _nf.format(n);
    } catch (_) { return String(n); }
  }
  const figure = (v) => (Array.isArray(v) ? (num(v[0]) + '–' + num(v[1])) : num(v));

  /* ── the two files, read once and shared by both wars ───────────────────────────────────────── */
  /* ⚠ (hist-bundles-off-main) CShapes IS OPENED THROUGH js/hist-bundles.js, THE SAME DOOR AND THE SAME
     OPEN AS js/time-borders.js — it was a <script> tag here too, which evaluated the 13 MB literal on
     the thread that paints. The bundle lives on another thread; this layer asks it ONCE, when the
     wars are known, for every record in force at some instant of the widest span any war draws
     (`during`), and those rows and rings land on the shared mirror. `entitiesAt` then picks among
     them by the exact date, synchronously, as it always did — the mirror is sparse and is never
     walked whole. */
  function loadCShapes() {
    try { return window.IntMapHistBundles.open({ file: 'data/cshapes.js', global: '__CSHAPES' }); }
    catch (_) { return Promise.resolve(null); }
  }
  function load() {
    if (data && cs) return Promise.resolve(true);
    if (loading) return loading;
    loading = (async () => {
      try {
        const base = document.baseURI || './';
        const wu = new URL('data/wars.json', base).href;
        const [a, h] = await Promise.all([
          readWithin(wu, clockFor(wu), undefined, { idle: true }).then((r) => (r.ok ? JSON.parse(r.text) : null)),
          loadCShapes(),
        ]);
        data = a;
        if (data && h && Array.isArray(data.wars) && data.wars.length) {
          let t0 = Infinity, t1 = -Infinity;
          for (const w of data.wars) { const sp = spanOf(w); t0 = Math.min(t0, dnum(sp[0])); t1 = Math.max(t1, dnum(sp[1])); }
          inWars = await h.during(t0, t1);
          cs = h.view?.(inWars) || h.data; door = h;
        }
        return !!(data && cs);
      } catch (_) { return false; } finally { loading = null; }
    })();
    return loading;
  }

  /* ── reading CShapes at an exact instant (js/time-borders.js reads it by YEAR; a war does not) ─ */
  const dnum = (d) => { const p = String(d).split('-'); return (+p[0]) * 10000 + (+p[1]) * 100 + (+p[2]); };
  const geomCache = new WeakMap();
  function polysOf(i, record = cs) {
    const row = record.feats[i];
    let g = geomCache.get(row); if (g) return g;
    g = row[8].map((poly) => poly.map((ri) => record.rings[ri]));
    geomCache.set(row, g); return g;
  }
  function entitiesAt(dateStr) {
    const t = dnum(dateStr), out = [];
    for (const i of inWars) {
      const f = cs.feats[i];
      if (f[2] * 10000 + f[3] * 100 + f[4] > t) continue;
      if (f[5] * 10000 + f[6] * 100 + f[7] < t) continue;
      out.push({ i, name: f[0], gw: f[1] });
    }
    return out;
  }

  const warById = (id) => (data && data.wars.find((w) => w.id === id)) || null;
  /* the window the layer draws — DERIVED at build time so nothing in the record is unreachable
     (the assassination at Sarajevo is 30 days before WW1's `from` and was never on screen). */
  const spanOf = (w) => (w && w.span) || [w.from, w.to];

  /* ── what is true in a war on a day — the fill (makeWar) and the point reader (atPoint) read the same three ── */
  function baseFaction(W, gw, dateStr) {
    const tl = W.control[gw]; if (!tl) return 'NEUTRAL';
    let f = 'NEUTRAL';
    for (const [d, k] of tl) { if (d <= dateStr) f = k; }
    return f;
  }
  /* every front that is drawing a line today, with the line it is drawing */
  function activeFronts(W, dateStr) {
    const out = [];
    for (const F of W.fronts) {
      if (F.until && dateStr >= F.until) continue;
      let cur = null;
      for (const D of F.dates) { if (D.d <= dateStr) cur = D; }
      if (!cur || !cur.pts.length) continue;
      out.push({ F, D: cur, left: cur.left || F.left, right: cur.right || F.right });
    }
    return out;
  }
  /* ⚠ the SAME shape scripts/build-wars.mjs passes to WarGeom — one definition of «today's cuts» */
  const cutsFor = (fronts, gw) => fronts.filter((a) => a.D.cuts.indexOf(gw) >= 0)
    .map((a) => ({ pts: a.D.pts, left: a.left, right: a.right }));

  /* ── the stylesheet, once for both instances ────────────────────────────────────────────────── */
  function css() {
    if (document.getElementById('war-css')) return;
    const s = document.createElement('style'); s.id = 'war-css';
    /* ⚠ NO BACK-TICK MAY APPEAR ANYWHERE BELOW, comments included — CONSTITUTION §2. Every rule is
       a single-quoted string joined at the end, so there is no template literal to terminate. */
    s.textContent = [
      '.war-leg{font-size:11.5px;line-height:1.45;}',
      '.war-leg h5{margin:8px 0 4px;font-size:11px;font-weight:600;color:var(--text-main);}',
      '.war-when{font-size:12.5px;font-weight:600;color:var(--text-main);margin:6px 0 2px;font-variant-numeric:tabular-nums;}',
      '.war-key{display:flex;align-items:center;gap:6px;margin:3px 0;}',
      '.war-key i{flex:0 0 auto;width:11px;height:11px;border-radius:3px;font-style:normal;}',
      '.war-kind{display:flex;align-items:center;gap:6px;margin:3px 0;color:var(--text-muted);}',
      '.war-kind i{flex:0 0 auto;width:9px;height:9px;border-radius:50%;border:1px solid #1b1b1f;font-style:normal;}',
      '.war-fr{margin:4px 0;padding-left:12px;position:relative;color:var(--text-muted);}',
      '.war-fr::before{content:"";position:absolute;left:0;top:6px;width:8px;height:0;border-top:2px dashed var(--text-main);opacity:.75;}',
      '.war-fr b{color:var(--text-main);font-weight:600;}',
      '.war-ev{margin:3px 0;color:var(--text-muted);}',
      '.war-ev b{color:var(--text-main);font-weight:600;}',
      '.war-ev i{display:inline-block;width:8px;height:8px;border-radius:50%;border:1px solid #1b1b1f;margin-right:4px;vertical-align:baseline;}',
      '.war-fig{font-variant-numeric:tabular-nums;opacity:.9;}',
      '.war-more{margin:3px 0;color:var(--text-muted);font-size:10px;}',
      '.war-note{margin-top:7px;font-size:10px;color:var(--text-muted);line-height:1.4;}',
      '.war-src{margin-top:4px;font-size:9.5px;color:var(--text-muted);line-height:1.35;}',
      '.war-go{display:flex;gap:6px;margin-top:7px;flex-wrap:wrap;}',
      '.war-go button{flex:1 1 auto;min-width:96px;padding:7px 8px;border-radius:9px;border:1px solid rgba(128,128,128,0.28);'
        + 'background:var(--input-bg);color:var(--text-main);font-size:11.5px;cursor:pointer;}',
      '.war-go button:hover{background:var(--primary-fill);color:#fff;border-color:transparent;}',
      '.war-ctl{display:flex;align-items:center;gap:6px;margin:4px 0 2px;flex-wrap:wrap;font-size:10.5px;color:var(--text-muted);}',
      '.war-ctl input[type=date],.war-ctl select{padding:2px 5px;border-radius:6px;border:1px solid var(--glass-border,rgba(128,128,128,0.25));'
        + 'background:var(--input-bg);color:var(--text-main);font-size:10.5px;font-variant-numeric:tabular-nums;}',
      '.war-ctl input[type=date]{flex:1 1 auto;min-width:112px;}',
      /* ⚠⚠⚠ (#R409) THE PROSE SCROLLS AND THE CONTROLS DO NOT, AND THIS WAS MEASURED ON A
         SCREENSHOT. A day of July 1943 has four fronts with their notes and a list of operations;
         with the transport and the slider added on top, the box grew past the top of a 900 px
         window — and because a .data-legend is anchored by its BOTTOM, what fell off the screen
         was the header and every control this round exists to add. The reader could see the war
         and not the slider. Desktop has no height cap on .data-legend at all (mobile has had one
         since #R215), so the bound belongs to the part that varies: the text. */
      /* ⚠⚠⚠ (#R409 追記) THE CAP HAS TO KNOW IT IS NOT THE ONLY LEGEND ON THE MAP, and the first
         version did not. `min(42vh, 380px)` made this box 579 px, which fits a 1080 px window on its
         own — and production opens the submarine-cables legend (193 px) BY DEFAULT, and legends
         stack upward from a bottom anchor. Measured on the live site at 1440×900 the box started at
         y = −22, at 768 it started at −98, and `#map-container` is `overflow-y:hidden`, so what fell
         off the top — the close button, the title, the opacity row — could not be scrolled back.
         The cap is viewport-relative now and leaves room for a second legend and for this box's own
         ~200 px of title, transport, slider and date row. Measured after: 501 px at 900, 369 at 768.
         ⚠ THE REMAINDER IS STATED RATHER THAN HIDDEN: two war legends AND a third still overflow a
         900 px window. That is the framework's stacking — `.data-legend` has no desktop height cap
         at all (mobile has had one since #R215) — and it is true of any three tall legends. What
         this round owed was not being the layer that overflows on its own. */
      '.war-info{max-height:min(360px,max(110px,calc(100dvh - 600px)));overflow-y:auto;overscroll-behavior:contain;}',
      /* …except on the narrow layout, where the box itself is already capped at 30dvh and scrolls —
         two nested scroll areas on a phone is a trap, not a feature */
      window.IntMapDevice.media('.war-info{max-height:none;overflow:visible;}'),   /* (atlas-ui-owners) the boundary is js/ui-device.js's COMPACT */
      /* ⚠⚠⚠ (#R409) A BODY THAT ARRIVES AFTER THE MINIMIZE PASS NEVER GETS MINIMIZED — and this one
         cause produced BOTH of the phone's symptoms. On a narrow screen js/data-layers.js starts
         every floating legend collapsed, and it does that by walking the box's children ONCE and
         setting an inline display:none on each. This body is appended later (the first paint
         happens after `_registerLayerOpacity` returns), so it was never in that walk. The box
         therefore carried `legend-collapsed` — whose shared rules are `max-height:none !important;
         overflow:visible !important` and `display:none` for `.ecl-player` — while showing every
         word of the legend underneath it. Measured on a 390×844 phone: 1,095 px tall over an 844 px
         screen with the map gone (CONSTITUTION §4), and THE WHOLE TRANSPORT INVISIBLE.
         ⚠ The framework's own cap is not broken — measured 253.2 px (30dvh) the moment the class is
         off. It was `legend-collapsed`'s `!important` override all along.
         One rule, in the same shape the framework already writes for the bodies it knew about. */
      '.legend-collapsed .war-leg{display:none !important;}',
      '.war-pop{font-size:12px;} .war-pop-h{display:block;font-size:13px;margin-bottom:2px;}',
      '.war-pop-y{color:var(--text-muted);font-size:11px;font-variant-numeric:tabular-nums;}',
      '.war-pop-f{display:flex;align-items:center;gap:6px;margin-top:5px;}',
      '.war-pop-f i{width:11px;height:11px;border-radius:3px;}',
      '.war-pop-k{display:flex;align-items:center;gap:6px;margin-top:4px;color:var(--text-muted);font-size:11px;}',
      '.war-pop-k i{width:9px;height:9px;border-radius:50%;border:1px solid #1b1b1f;}',
      '.war-pop-n{margin-top:5px;font-size:11px;color:var(--text-muted);font-variant-numeric:tabular-nums;}',
      '.war-pop-a{display:inline-block;margin-top:6px;font-size:11.5px;}',
    ].join('');
    document.head.appendChild(s);
  }

  /* ══ ONE WAR ════════════════════════════════════════════════════════════════════════════════ */
  function makeWar(warId) {
    const P = warId + '-';                                   /* ww1- / ww2- */
    const IDS = [P + 'fill', P + 'out', P + 'front', P + 'evt', P + 'evtlbl'];
    const SRC = P + 'src', SRC_L = P + 'line-src', SRC_E = P + 'evt-src';
    const CB = 'dl-' + warId;

    let on = false, popup = null;
    /* (restore-clock-and-elam) switched on by a restore while the clock was outside the war: hidden, and shown
       by the clock subscription below the moment the clock reaches the record — never by moving the clock */
    let awaitClock = false;
    let shownKey = null, curDate = null, curFronts = [], curFrame = null;
    let playT = null, stepDays = 5;
    const pieceCache = new Map(), PIECE_CACHE = 64;

    const war = () => warById(warId);
    const setVis = (v) => IDS.forEach((id) => { try { if (GE().layers.has(id)) GE().layers.setLayout(id, 'visibility', v ? 'visible' : 'none'); } catch (_) { } });


    /* how big a dot an operation gets: 0 when the record carries no figure, 3 for the ones that
       cost a million. Computed here rather than in a MapLibre expression because the shipped value
       may be a pair, and `['get','cas']` cannot compare an array. */
    function magOf(v) {
      if (v == null) return 0;
      const hi = Array.isArray(v) ? v[1] : v;
      return hi >= 1000000 ? 3 : (hi >= 200000 ? 2 : (hi >= 50000 ? 1 : 0));
    }

    /* ── build the four FeatureCollections for one instant ────────────────────────────────────── */
    function build(dateStr) {
      const W = war(); if (!W) return null;
      const sp = spanOf(W);
      if (dateStr < sp[0] || dateStr > sp[1]) return null;
      const fronts = activeFronts(W, dateStr);
      const areas = { type: 'FeatureCollection', features: [] };
      for (const e of entitiesAt(dateStr)) {
        const base = baseFaction(W, e.gw, dateStr);
        const cuts = cutsFor(fronts, e.gw);
        /* (war-fill-nearest-front) the pieces depend only on the country, its base side and the dated lines cutting it,
           and those change on a line's date, not daily — so a played or scrubbed war asks WarGeom once per line, not per
           day. MEASURED 2026-10-13 (node 24): a country two fronts cut is split where the nearest front changes, mean 30 ms,
           worst 91 ms (Russia, 1915-08-05). */
        const pk = e.i + '|' + base + '|' + fronts.filter((a) => a.D.cuts.indexOf(e.gw) >= 0).map((a) => a.F.id + '@' + a.D.d).join(',');
        let pieces = pieceCache.get(pk);
        if (!pieces) {
          try { pieces = WarGeom.warPieces(polysOf(e.i), base, cuts); }
          catch (_) { pieces = [{ faction: base, polys: polysOf(e.i) }]; }   /* a country whose cut cannot be computed is drawn whole, under whoever the record says holds it — never dropped */
          pieceCache.set(pk, pieces);
          /* at most PIECE_CACHE keys: a day has one key per country a line cuts — at most nine in data/wars.json (measured
             2026-10-13: WW1 on 1916-11-18) — so this holds several line changes either side of the clock */
          if (pieceCache.size > PIECE_CACHE) pieceCache.delete(pieceCache.keys().next().value);
        }
        for (const p of pieces) {
          const fac = W.factions[p.faction] || W.factions.NEUTRAL;
          areas.features.push({
            type: 'Feature',
            geometry: { type: 'MultiPolygon', coordinates: p.polys },
            properties: { col: fac.col, gw: e.gw, nm: e.name, fac: p.faction, facnm: say(fac.name) },
          });
        }
      }
      /* the lines, and a POINT per line for its label. ⚠ (#R398) `symbol-placement:'line'` draws
         nothing on a source like this one — measured there as 0 labels against 25 for points — so
         the name is anchored at the line's own midpoint instead of asked to follow it. */
      const lines = { type: 'FeatureCollection', features: [] };
      const labels = { type: 'FeatureCollection', features: [] };
      for (const a of fronts) {
        lines.features.push({
          type: 'Feature', geometry: { type: 'LineString', coordinates: a.D.pts },
          properties: { id: a.F.id, nm: say(a.F.name), d: a.D.d },
        });
        const mid = a.D.pts[Math.floor(a.D.pts.length / 2)];
        if (mid) labels.features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: mid }, properties: { nm: say(a.F.name), kind: '' } });
      }
      const evList = W.events.filter((v) => v.d <= dateStr && (v.d2 || v.d) >= dateStr);
      const evts = {
        type: 'FeatureCollection',
        features: evList.map((v) => ({
          type: 'Feature', geometry: { type: 'Point', coordinates: v.at },
          properties: {
            nm: say(v.name), d: v.d, d2: v.d2 || '', wiki: v.wiki, kind: v.kind || 'battle',
            mag: magOf(v.cas), str: v.str == null ? '' : figure(v.str), cas: v.cas == null ? '' : figure(v.cas),
          },
        })),
      };
      for (const f of evts.features) labels.features.push({ type: 'Feature', geometry: f.geometry, properties: { nm: f.properties.nm, kind: f.properties.kind } });
      return { war: W, fronts, areas, lines, labels, evts, evList };
    }

    /* ── the layers ───────────────────────────────────────────────────────────────────────────── */
    /* ⚠⚠⚠ (#R409) A `match` WITH NO CASES IS INVALID, AND THAT IS HOW THE DOTS DISAPPEARED FOR A
       WHOLE SESSION. Built from an empty table this returned `['match', ['get','kind'], '#ffffff']`
       — input and fallback, zero label/output pairs — which MapLibre rejects. The engine facade
       swallows a bad `add`, so FOUR of the five layers went in and the circle layer silently did
       not; and because `ensure()` returns early once the SOURCE exists, no later call ever tried
       again. Measured: sources present, fill / outline / front / labels all drawing, operation
       names on the map with no dot under them, `layers.has('ww1-evt') === false`.
       The table is guaranteed non-empty by the build (check ⑧ refuses a record whose kinds are not
       in it), so an empty one here means it is being read too early — see `ensure()`. */
    function kindColourExpr() {
      const k = (data && data.kinds) || null;
      if (!k || !Object.keys(k).length) return '#ffffff';
      const out = ['match', ['get', 'kind']];
      for (const [key, v] of Object.entries(k)) { if (key !== 'battle') out.push(key, v.col); }
      if (out.length === 2) return (k.battle && k.battle.col) || '#ffffff';   /* one kind, no cases to match on */
      out.push((k.battle && k.battle.col) || '#ffffff');
      return out;
    }
    function ensure() {
      if (GE().layers.hasSource(SRC)) return true;
      /* ⚠ …AND THE OTHER HALF OF THE SAME BUG: DO NOT BUILD BEFORE THE RECORD ARRIVES. `ensure()` is
         reached from three places — `toggle()`, the `whenDrawable` retry and the `styledata` handler
         — and only the first of them waits for `load()`. A basemap swap while the fetch is in flight
         built the whole layer stack out of a record that was still null. Refusing here is free: the
         caller either retries or is `toggle()`, which has already awaited the file. */
      if (!data) return false;
      if (!canDraw()) return false;
      try {
        const empty = { type: 'FeatureCollection', features: [] };
        /* ⚠ (#R409) THE ATTRIBUTION IS THE RECORD'S OWN. `data.src` was written by
           scripts/build-wars.mjs from the first day and nothing had ever read it — the credit on
           screen was a second string, hand-kept in this file, that named CShapes and not the
           record. One sentence, one place, and the legend prints the same one. */
        const attrib = (data && data.src) || 'CShapes 2.0 (Schvitz et al. 2022)';
        GE().layers.addSource(SRC, { type: 'geojson', data: empty, attribution: attrib });
        GE().layers.addSource(SRC_L, { type: 'geojson', data: empty });
        GE().layers.addSource(SRC_E, { type: 'geojson', data: empty });
        const before = GE().layers.has('tool-poly') ? 'tool-poly' : undefined;
        GE().layers.add({ id: P + 'fill', type: 'fill', source: SRC, layout: { visibility: 'none' }, paint: { 'fill-color': ['coalesce', ['get', 'col'], 'rgba(0,0,0,0)'], 'fill-opacity': 0.55 } }, before);
        GE().layers.add({ id: P + 'out', type: 'line', source: SRC, layout: { visibility: 'none' }, paint: { 'line-color': 'rgba(255,255,255,0.45)', 'line-width': 0.6 } }, before);
        GE().layers.add({
          id: P + 'front', type: 'line', source: SRC_L, layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#1b1b1f', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 2.0, 6, 3.4], 'line-dasharray': [2.4, 1.2], 'line-opacity': 0.92 },
        }, before);
        GE().layers.add({
          id: P + 'evt', type: 'circle', source: SRC_E, layout: { visibility: 'none' },
          paint: {
            /* (#R409) the dot grows with the commonly cited cost, so a reader can see at a glance
               which of the twenty operations running today is Verdun. `mag` is 0 when the record
               carries no figure — an unmeasured operation is drawn at the base size, not hidden. */
            'circle-radius': ['interpolate', ['linear'], ['zoom'],
              2, ['+', 3.6, ['*', 0.85, ['coalesce', ['get', 'mag'], 0]]],
              6, ['+', 5.6, ['*', 1.5, ['coalesce', ['get', 'mag'], 0]]]],
            'circle-color': kindColourExpr(),
            'circle-stroke-color': '#1b1b1f', 'circle-stroke-width': 1.4, 'circle-opacity': 0.95,
          },
        }, before);
        GE().layers.add({
          id: P + 'evtlbl', type: 'symbol', source: SRC_LBL(), minzoom: 4.2,
          layout: {
            /* ⚠ the scale is guarded: this file is LAZY, and a paint expression that throws inside
               `ensure()` is caught by its own try and reported as «cannot draw» — the layer would
               simply never appear, with nothing in the console to say why. */
            visibility: 'none', 'text-field': ['get', 'nm'],
            'text-size': (window.IntMapLabelScale ? window.IntMapLabelScale.sub(0.82) : 11),
            'text-font': ['literal', ['Noto Sans Regular']], 'text-offset': [0, 1.0], 'text-anchor': 'top', 'text-optional': true,
          },
          paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.78)', 'text-halo-width': 1.3 },
        }, before);
        try { GE().events.onLayer('click', P + 'evt', onEvent); } catch (_) { }
        try { GE().events.onLayer('click', P + 'fill', onArea); } catch (_) { }
        try {
          GE().events.onLayer('mouseenter', P + 'evt', () => { try { GE().render.canvas().style.cursor = 'pointer'; } catch (_) { } });
          GE().events.onLayer('mouseleave', P + 'evt', () => { try { GE().render.canvas().style.cursor = ''; } catch (_) { } });
        } catch (_) { }
        return true;
      } catch (_) { return false; }
    }
    /* the label source is its own, because a symbol layer over the line source would try to place
       a name on every vertex of a front */
    const SRC_B = P + 'lbl-src';
    function SRC_LBL() {
      if (!GE().layers.hasSource(SRC_B)) GE().layers.addSource(SRC_B, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      return SRC_B;
    }

    /* ⚠ «THE STYLE IS NOT READY» IS NOT «THERE IS NOTHING TO DRAW». `canDraw()` is false for the whole
       of a cold load and for a second or two after every basemap swap, and the first version of this
       file answered that by returning false and forgetting — so a row switched on during the load, or
       a date set from Atlas before the map settled, left the layer silently empty until the reader
       happened to move the clock again. It is the shape #R140 fixed in js/time-borders.js and the same
       answer applies: ask again shortly. `_pending` keeps it to ONE outstanding retry.
       ⚠ AND THE RETRY IS A POLL, NOT AN `idle` LISTENER. `once('idle', …)` was written first and is
       the wrong instrument for exactly this case: a map that is ALREADY idle never fires it again, so
       the one situation where the retry is cheapest to satisfy is the one where it would never come. */
    /* ⚠ (#R409) «CAN BUILD» IS «the style is ready» AND «the record has arrived». The retry used to
       ask only the first, so a caller that arrived early — the `styledata` handler is the one that
       does — gave up the moment `ensure()` refused for the other reason. */
    const canBuild = () => !!data && canDraw();
    /* ⚠ (restored-layers-under-load) …AND IT WAITS FOR THE TWO EVENTS, NOT FOR 40 POLLS. The poll gave up
       after 40 × 300 ms («~12 s; a map that never draws is not our fault to log»); on a page whose main
       thread was taken — every layer of a share link restored at once, CI measured timers 20 s late — the
       tries ran out before the style or the record had arrived and the war was silently never drawn. Now
       it waits for what canBuild() is made of: the record (this file's own latched `load()`) and the
       renderer (`GE().whenCanDraw()`, which answers on styledata / load / idle and never before it is
       true — it also covers the «already idle» case the poll was written for). A record that did NOT
       arrive is an observed failure and is said on the row (js/layer-state.js), not dropped.
       `_pending` still keeps it to ONE outstanding wait — the newest request is the one that runs. */
    let _pending = null, _waiting = false;
    function whenDrawable(fn) {
      if (canBuild()) { fn(); return true; }
      _pending = fn;
      if (_waiting) return false;
      _waiting = true;
      Promise.all([data ? true : load(), GE().whenCanDraw()]).then(([ok]) => {
        _waiting = false;
        const f = _pending; _pending = null;
        if (!f) return;
        if (canBuild()) { f(); return; }
        if (!ok) {
          try { window.IntMapLayerState && window.IntMapLayerState.report(CB, 'failed', { reason: 'data', message: L('Could not load the war data', '大戦データを読み込めませんでした', 'Kriegsdaten konnten nicht geladen werden', 'Не удалось загрузить данные о войнах', 'No se pudieron cargar los datos de la guerra') }); } catch (_) { }
        }
      }, () => { _waiting = false; });
      return false;
    }

    function paint(dateStr) {
      if (!ensure()) { whenDrawable(() => { shownKey = null; paint(dateStr); }); return false; }
      if (shownKey === dateStr) return true;
      const r = build(dateStr);
      shownKey = dateStr; curDate = dateStr; curFronts = (r && r.fronts) || [];
      curFrame = r;
      const empty = { type: 'FeatureCollection', features: [] };
      try {
        GE().layers.setSourceData(SRC, r ? r.areas : empty);
        GE().layers.setSourceData(SRC_L, r ? r.lines : empty);
        GE().layers.setSourceData(SRC_E, r ? r.evts : empty);
        GE().layers.setSourceData(SRC_B, r ? r.labels : empty);
      } catch (_) { }
      renderPanel(r);
      return true;
    }

    /* ── clicks ───────────────────────────────────────────────────────────────────────────────── */
    function show(lngLat, html) {
      if (popup) { try { popup.remove(); } catch (_) { } }
      popup = GE().ui.attach(GE().ui.popup({ closeButton: true, closeOnClick: true, className: 'plc-popup', maxWidth: '300px' }).setLngLat(lngLat).setHTML(html));
    }
    /* ⚠⚠⚠ (#R409 追記) THE OPERATION IS ON TOP OF THE COUNTRY, AND BOTH LISTENERS GET THE SAME CLICK.
       Measured on production: clicking the dot for Kursk opened the AREA card («Russia (Soviet Union)
       / 1943-07-05 / Allies») and not the operation. `onLayer` is a plain per-layer listener — it is
       not «topmost wins» — so one click ran `onEvent` AND `onArea`, and whichever `show()` ran second
       removed the other's popup. Every operation over land was therefore unreachable; only the ones
       at sea, with no fill under them, ever opened. (Both were on screen for an instant: a
       MutationObserver recorded two popups inserted per click.)
       The engine already has the answer — #R210 built `claimClick` / `clickClaimed` for exactly this
       («the label underneath gets tapped too») and this file had never used it. The claim is by DOM
       event IDENTITY, so it cannot go stale, and it makes the outcome the same whichever order the
       two listeners happen to run in: the operation wins. */
    function onArea(ev) {
      try {
        if (GE().events.clickClaimed && GE().events.clickClaimed(ev)) return;
        const f = ev && ev.features && ev.features[0]; if (!f) return;
        const p = f.properties || {};
        show(ev.lngLat, '<div class="war-pop"><b class="war-pop-h">' + esc(p.nm) + '</b>'
          + '<div class="war-pop-y">' + esc(curDate) + '</div>'
          + '<div class="war-pop-f"><i style="background:' + esc(p.col) + '"></i>' + esc(p.facnm) + '</div></div>');
      } catch (_) { }
    }
    function onEvent(ev) {
      try {
        const f = ev && ev.features && ev.features[0]; if (!f) return;
        /* this tap belongs to the operation, not to the country under it (#R210's mechanism) */
        try { GE().events.claimClick && GE().events.claimClick(ev); } catch (_) { }
        const p = f.properties || {};
        const span = p.d2 && p.d2 !== p.d ? (p.d + ' – ' + p.d2) : p.d;
        const K = (data && data.kinds && data.kinds[p.kind]) || null;
        let h = '<div class="war-pop"><b class="war-pop-h">' + esc(p.nm) + '</b>'
          + '<div class="war-pop-y">' + esc(span) + '</div>';
        if (K) h += '<div class="war-pop-k"><i style="background:' + esc(K.col) + '"></i>' + esc(say(K.name)) + '</div>';
        if (p.str) h += '<div class="war-pop-n">' + esc(L('Forces engaged', '投入兵力', 'Eingesetzte Kräfte', 'Задействованные силы', 'Fuerzas empleadas')) + ': ' + esc(p.str) + '</div>';
        /* ⚠ (#R409) THE KEY IS «Casualties and prisoners», NOT «Casualties». The short word is
           already an inline key in this app meaning 人的被害 (a disaster's human toll), and fr / ko /
           zh resolve an inline string BY ITS ENGLISH TEXT — one row cannot carry two meanings, so
           reusing it would have printed the disaster wording here in four languages.
           `npm run check:i18n` names exactly this collision. */
        if (p.cas) h += '<div class="war-pop-n">' + esc(L('Casualties and prisoners', '死傷・捕虜', 'Verluste und Gefangene', 'Потери и пленные', 'Bajas y prisioneros')) + ': ' + esc(p.cas) + '</div>';
        if (p.str || p.cas) h += '<div class="war-pop-n" style="opacity:.75;">' + esc(L('Commonly cited totals, both sides together.', 'いずれも一般に引用される両軍合計の数値。', 'Häufig zitierte Gesamtzahlen, beide Seiten zusammen.', 'Обычно цитируемые итоги по обеим сторонам.', 'Totales habitualmente citados, ambos bandos juntos.')) + '</div>';
        h += '<a class="war-pop-a" target="_blank" rel="noopener" href="https://' + esc(wikiHost())
          + '.wikipedia.org/wiki/' + esc(p.wiki) + '">Wikipedia</a></div>';
        show(ev.lngLat, h);
      } catch (_) { }
    }

    /* ── the layer's own clock ────────────────────────────────────────────────────────────────── */
    function setDate(d, opts) {
      const W = war(); if (!W) return;
      const sp = spanOf(W);
      const next = clampDate(d, sp[0], sp[1]);
      if (next === curDate && shownKey === next) { if (opts && opts.force) renderPanel(); return; }
      paint(next);
    }
    function stopPlay() { if (playT) { stopTick(playT); playT = null; } }
    /* ⚠ (#R409) THE PLAYBACK TIMER IS ON THE WHEEL, NOT A RAW `setInterval`. #R408 moved «does a
       hidden tab tick?» inside js/runtime.js precisely so that no caller carries its own copy of
       the predicate — the first draft here had `if (document.hidden) return;` in the callback,
       which is that copy, and `tests/shell-runtime-checks.test.mjs #R408 ②a` names the file and the line.
       ⚠ THE KEY CARRIES THE WAR ID. Keys are global to the wheel and a second `everyTick` under the
       same key REPLACES the first — with both rows playing, one key would leave WW1 and WW2 fighting
       over one timer. */
    function togglePlay() {
      const W = war(); if (!W) return;
      if (playT) { stopPlay(); renderPanel(); return; }
      const sp = spanOf(W);
      if (curDate >= sp[1]) setDate(sp[0]);
      playT = everyTick('war-layer:play:' + warId, 110, () => {
        const s = spanOf(war() || W);
        const next = addDays(curDate || s[0], stepDays);
        if (next >= s[1]) { setDate(s[1]); stopPlay(); renderPanel(); return; }
        setDate(next);
      });
      renderPanel();
    }

    /* ── the legend ───────────────────────────────────────────────────────────────────────────── */
    function transportHTML() {
      const B = window.IntMapWxPlayer;
      if (!B) return '';
      const playing = !!playT;
      return '<div class="ecl-player">'
        + B.b('first', L('First day', '最初の日', 'Erster Tag', 'Первый день', 'Primer día'), B.IC.first)
        + B.b('prev', L('One day back', '1日戻る', 'Ein Tag zurück', 'На день назад', 'Un día atrás'), B.IC.prev)
        + B.b('play', (playing ? L('Pause', '一時停止', 'Pause', 'Пауза', 'Pausa') : L('Play', '再生', 'Abspielen', 'Воспроизвести', 'Reproducir')), (playing ? B.IC.pause : B.IC.play), 'ecl-play')
        + B.b('next', L('One day forward', '1日進む', 'Ein Tag vor', 'На день вперёд', 'Un día adelante'), B.IC.next)
        + B.b('clock', L('Match the time machine', 'タイムマシンに合わせる', 'Der Zeitmaschine folgen', 'Синхронизировать с машиной времени', 'Igualar la máquina del tiempo'), L('Clock', '時計', 'Uhr', 'Часы', 'Reloj'), 'ecl-now')
        + '</div>';
    }
    function sliderHTML(sp) {
      const n = dayOf(sp[1]) - dayOf(sp[0]);
      const i = Math.max(0, Math.min(n, dayOf(curDate || sp[0]) - dayOf(sp[0])));
      const pct = n > 0 ? ((i / n) * 100) : 0;
      const speeds = [[1, L('1 day', '1日', '1 Tag', '1 день', '1 día')],
        [5, L('5 days', '5日', '5 Tage', '5 дней', '5 días')],
        [15, L('15 days', '15日', '15 Tage', '15 дней', '15 días')]];
      return '<input type="range" class="ecl-timerange war-range" min="0" max="' + n + '" step="1" value="' + i + '" '
        + 'aria-label="' + esc(L('Day', '日付', 'Tag', 'Дата', 'Día')) + '" style="--ntl-fill:' + pct.toFixed(1) + '%;">'
        + '<div class="ecl-timescale"><span>' + esc(sp[0]) + '</span><span>' + esc(sp[1]) + '</span></div>'
        + '<div class="war-ctl">'
        + '<input type="date" class="war-day" aria-label="' + esc(L('Day', '日付')) + '" min="' + esc(sp[0]) + '" max="' + esc(sp[1]) + '" value="' + esc(curDate || sp[0]) + '">'
        + '<label style="display:flex;align-items:center;gap:4px;">' + esc(L('Step', '刻み', 'Schritt', 'Шаг', 'Paso'))
        + '<select class="war-speed">' + speeds.map((s) => '<option value="' + s[0] + '"' + (s[0] === stepDays ? ' selected' : '') + '>' + esc(s[1]) + '</option>').join('') + '</select></label>'
        + '</div>';
    }
    function wireLegend(body, sp) {
      const rng = body.querySelector('.war-range');
      const dayIn = body.querySelector('.war-day');
      const spd = body.querySelector('.war-speed');
      const fill = (el) => { try { const mn = +el.min, mx = +el.max; el.style.setProperty('--ntl-fill', (mx > mn ? (((+el.value - mn) / (mx - mn)) * 100) : 0) + '%'); } catch (_) { } };
      if (rng) {
        /* the range emits `input` on every pixel; the date field follows it without a re-render, and
           the frame is rebuilt on each step because one day IS the unit here (there is nothing to
           fetch — the cut is arithmetic on data already in memory) */
        rng.addEventListener('input', () => { stopPlay(); fill(rng); const d = addDays(sp[0], +rng.value); if (dayIn) dayIn.value = d; setDate(d); });
      }
      if (dayIn) dayIn.addEventListener('change', () => { stopPlay(); if (dayIn.value) setDate(dayIn.value); });
      if (spd) spd.addEventListener('change', () => { stepDays = +spd.value || 1; });
      body.querySelectorAll('.ecl-b').forEach((b) => {
        b.onclick = () => {
          const a = b.getAttribute('data-act');
          if (a === 'play') { togglePlay(); return; }
          stopPlay();
          if (a === 'first') setDate(sp[0]);
          else if (a === 'prev') setDate(addDays(curDate || sp[0], -1));
          else if (a === 'next') setDate(addDays(curDate || sp[0], 1));
          else if (a === 'clock') { let d = null; try { d = IntMapTime.iso(); } catch (_) { } if (d) setDate(d); }
          renderPanel();
        };
      });
    }

    /* ⚠⚠⚠ (#R409) THE CONTROLS ARE BUILT ONCE AND UPDATED IN PLACE, AND THAT IS NOT A REFINEMENT.
       The first version rebuilt the whole legend body on every date change — which is what a range
       emitting `input` on every pixel of a drag does — so the element the finger was holding was
       REPLACED between two frames of its own drag. The slider let go after one pixel and playback
       tore the play button out from under the click that started it. What may be rewritten every
       frame is the prose; the controls may not.
       ⚠ And `_tileLegends()` re-lays out EVERY legend on the map; at nine frames a second that is
       the animation's whole cost. It runs when the box was rebuilt, and when the reader is not
       playing — never inside the loop. */
    function syncControls(body, sp) {
      const rng = body.querySelector('.war-range');
      const dayIn = body.querySelector('.war-day');
      const n = dayOf(sp[1]) - dayOf(sp[0]);
      const i = Math.max(0, Math.min(n, dayOf(curDate || sp[0]) - dayOf(sp[0])));
      if (rng) { rng.value = String(i); try { rng.style.setProperty('--ntl-fill', (n > 0 ? ((i / n) * 100) : 0) + '%'); } catch (_) { } }
      /* never type over the reader's own keystrokes (a native date field emits a complete value
         per digit — #R378 — so an overwrite here would fight them character by character) */
      if (dayIn && document.activeElement !== dayIn) dayIn.value = curDate || sp[0];
      const pb = body.querySelector('.ecl-b.ecl-play');
      const B = window.IntMapWxPlayer;
      if (pb && B) {
        const playing = !!playT;
        const lbl = playing ? L('Pause', '一時停止', 'Pause', 'Пауза', 'Pausa') : L('Play', '再生', 'Abspielen', 'Воспроизвести', 'Reproducir');
        pb.innerHTML = playing ? B.IC.pause : B.IC.play;
        pb.setAttribute('aria-label', lbl); pb.setAttribute('title', lbl);
      }
    }

    function renderPanel(frame) {
      if (frame !== undefined) curFrame = frame;
      const box = document.getElementById('data-legend-' + warId); if (!box) return;
      css();
      const body = box.querySelector('.war-leg') || (() => { const d = document.createElement('div'); d.className = 'war-leg'; box.appendChild(d); return d; })();
      const W = war();
      const sp = W ? spanOf(W) : null;
      if (!W || !curDate || !curFrame) {
        body.dataset.built = '';
        body.innerHTML = '<div class="war-note">'
          + esc(L('This layer draws the days of one war. Move its slider, or jump to the first day:',
            'このレイヤーは1つの大戦の日々を描きます。下のスライダーを動かすか、開戦日へ飛んでください:',
            'Diese Ebene zeigt die Tage eines Krieges. Bewegen Sie den Regler oder springen Sie zum ersten Tag:',
            'Этот слой показывает дни одной войны. Двигайте ползунок или перейдите к первому дню:',
            'Esta capa muestra los días de una guerra. Mueva el control o salte al primer día:'))
          + '</div><div class="war-go">'
          + (W ? '<button data-d="' + esc(sp[0]) + '">' + esc(say(W.name)) + '</button>' : '')
          + '</div>';
        body.querySelectorAll('.war-go button').forEach((b) => { b.onclick = () => setDate(b.dataset.d); });
        try { window._tileLegends && window._tileLegends(); } catch (_) { }
        return;
      }
      const sig = sp[0] + '|' + sp[1] + '|' + String(HOST.lang);
      if (body.dataset.built !== sig) {
        body.innerHTML = '<div class="war-when"></div>' + transportHTML() + sliderHTML(sp) + '<div class="war-info"></div>';
        body.dataset.built = sig;
        wireLegend(body, sp);
      }
      body.querySelector('.war-when').textContent = say(W.name) + ' · ' + curDate;
      syncControls(body, sp);
      let h = '';
      /* only the sides that are actually on screen right now */
      const seen = new Set();
      ((curFrame && curFrame.areas.features) || []).forEach((f) => seen.add(f.properties.fac));
      const keys = Object.keys(W.factions).filter((k) => seen.has(k));
      h += keys.map((k) => '<div class="war-key"><i style="background:' + esc(W.factions[k].col) + '"></i>'
        + esc(say(W.factions[k].name)) + '</div>').join('');
      if (curFronts.length) {
        h += '<h5>' + esc(L('Front lines', '戦線', 'Frontlinien', 'Линии фронта', 'Líneas del frente')) + '</h5>';
        h += curFronts.map((a) => '<div class="war-fr"><b>' + esc(say(a.F.name)) + '</b> — '
          + esc(L('line of', '戦線の日付', 'Linie vom', 'линия от', 'línea del')) + ' ' + esc(a.D.d)
          + (a.D.note ? ('<br>' + esc(say(a.D.note))) : '') + '</div>').join('');
      }
      /* ⚠ (#R409) THE LIST IS RANKED AND THE REMAINDER IS COUNTED OUT LOUD. Twenty operations can be
         running on one day of 1944; a legend that silently kept the first ten would be telling the
         reader that ten is all there were. */
      const evs = (curFrame && curFrame.evList) || [];
      if (evs.length) {
        const KI = (data && data.kinds) || {};
        const rank = evs.slice().sort((a, b) => (magOf(b.cas) - magOf(a.cas)) || (a.d < b.d ? -1 : 1));
        const showN = Math.min(10, rank.length);
        /* ⚠ (#R409) THE KEY IS «On this day of the war», AND THE SHORT ONE WAS WRONG HERE. Bare
           «On this day» is already an inline key — js/widget-defs-data.js's 「今日は何の日」 widget,
           i.e. THIS DATE IN HISTORY — and fr / ko / zh resolve an inline string by its English text,
           so this heading was reading 「歴史上の今日」 in Korean and Chinese above a list of
           operations running on the day the slider is standing on. It was wrong before the split
           too; the split is when it was measured. One row, one meaning. */
        h += '<h5>' + esc(L('On this day of the war', 'この日の出来事', 'An diesem Kriegstag', 'В этот день войны', 'Ese día de la guerra')) + '</h5>';
        h += rank.slice(0, showN).map((v) => {
          const K = KI[v.kind || 'battle'];
          const span = v.d2 && v.d2 !== v.d ? (v.d + ' – ' + v.d2) : v.d;
          let s = '<div class="war-ev">' + (K ? '<i style="background:' + esc(K.col) + '"></i>' : '') + '<b>' + esc(say(v.name)) + '</b><br>' + esc(span);
          const fg = [];
          if (v.str != null) fg.push(esc(L('forces', '兵力', 'Kräfte', 'силы', 'fuerzas')) + ' ' + esc(figure(v.str)));
          if (v.cas != null) fg.push(esc(L('casualties', '死傷', 'Verluste', 'потери', 'bajas')) + ' ' + esc(figure(v.cas)));
          if (fg.length) s += '<br><span class="war-fig">' + fg.join(' · ') + '</span>';
          return s + '</div>';
        }).join('');
        if (rank.length > showN) {
          h += '<div class="war-more">' + esc(L('{n} more running today', '他に{n}件が進行中', 'Noch {n} weitere an diesem Tag',
            'Ещё {n} в этот день', '{n} más ese día').replace('{n}', String(rank.length - showN))) + '</div>';
        }
        /* the key for the symbols that are actually on screen */
        const kinds = [...new Set(evs.map((v) => v.kind || 'battle'))].filter((k) => KI[k]);
        if (kinds.length) {
          h += '<h5>' + esc(L('Symbols', '記号', 'Zeichen', 'Обозначения', 'Símbolos')) + '</h5>';
          h += kinds.map((k) => '<div class="war-kind"><i style="background:' + esc(KI[k].col) + '"></i>' + esc(say(KI[k].name)) + '</div>').join('');
        }
      }
      h += '<div class="war-note">'
        + esc(L('The slider moves this layer only — it never moves the time machine. Moving the time machine brings this layer with it. Front lines are shown for the dates the record gives a position for, and hold until the next one: the date beside each line is the date it is from.',
          'スライダーはこのレイヤーだけを動かします——タイムマシンは動かしません。逆に、タイムマシンを動かすとこのレイヤーもついてきます。戦線は、記録が位置を伝えている日付についてのみ描き、次の日付まで保持します——線の横の日付が、その線の日付です。',
          'Der Regler bewegt nur diese Ebene — nie die Zeitmaschine. Umgekehrt folgt diese Ebene der Zeitmaschine. Frontlinien werden für die Tage gezeigt, für die die Quellen eine Position angeben, und gelten bis zur nächsten: das Datum neben jeder Linie ist ihr Datum.',
          'Ползунок двигает только этот слой — машину времени он не трогает. Обратно: слой следует за машиной времени. Линии фронта показаны на те даты, для которых источники дают положение, и держатся до следующей: дата рядом с линией и есть её дата.',
          'El control mueve solo esta capa: nunca la máquina del tiempo. A la inversa, esta capa sigue a la máquina del tiempo. Las líneas del frente se muestran para las fechas en que las fuentes dan una posición y se mantienen hasta la siguiente: la fecha junto a cada línea es su fecha.'))
        + '</div>';
      h += '<div class="war-src">' + esc((data && data.src) || '') + '</div>';
      body.querySelector('.war-info').innerHTML = h;
      if (!playT) { try { window._tileLegends && window._tileLegends(); } catch (_) { } }
    }

    /* ── the switch ───────────────────────────────────────────────────────────────────────────── */
    async function toggle(want, opts) {
      on = !!want;
      awaitClock = false;
      if (!on) {
        stopPlay();
        setVis(false);
        if (popup) { try { popup.remove(); } catch (_) { } popup = null; }
        try { window._hideGenericLegend && window._hideGenericLegend(warId); } catch (_) { }
        return false;
      }
      const ok = await load();
      /* (world-at-time) `on` again after the wait: an «off» that arrived while the record loaded (954 kB — seconds
         under load) was overwritten here, and the layer then drew AND moved the clock to its own first day.
         MEASURED in CI: the share link's war rows held for 1960 (js/layer-time-kernel.js sent the «off») were drawn
         when data/wars.json arrived, and the clock jumped 1960 → 1991. */
      if (!on) return false;
      const W = war();
      if (!ok || !W) {
        try { HOST.imToast(L('Could not load the war data', '大戦データを読み込めませんでした', 'Kriegsdaten konnten nicht geladen werden', 'Не удалось загрузить данные о войнах', 'No se pudieron cargar los datos de la guerra')); } catch (_) { }
        on = false; return false;
      }
      /* (deep-tier-after-module-graph) the retry is the SAME request, so it carries the same provenance — re-asked as
         `toggle(true)`, a restored row that met an undrawable style came back as the reader's and moved the clock */
      if (!ensure()) { whenDrawable(() => { if (on) toggle(true, opts); }); return false; }
      setVis(true);
      try {
        window._registerLayerOpacity && window._registerLayerOpacity(warId, rowName(warId), [P + 'fill'], CB);
      } catch (_) { }
      /* ⚠ (#R409) THE ONE TIME THIS LAYER WRITES CHRONOS, and the reader chose it: switching a war
         on while the master clock is somewhere else would otherwise paint an empty map. It happens
         once, on the way on, and never again — the slider and the play button never touch it. */
      const sp = spanOf(W);
      let clock = null;
      try { clock = IntMapTime.iso(); } catch (_) { }
      if (!clock || clock < sp[0] || clock > sp[1]) {
        /* ⚠ (restore-clock-and-elam) …AND ONLY THE READER CHOSE IT. A row a share link or a saved session switched
           on (js/war-fronts.js passes `restored`, read from the restore's own mark at the moment of the change)
           arrives with a restore that states the instant itself — and this line runs only after data/wars.json
           has arrived, which can be after the restore set its clock. Writing the war's first day here then
           replaced the instant the link named (MEASURED: a link at 1985 ended on 1939-08-23). The restore owns
           the clock: the war draws nothing for an instant outside its record and leaves the row to the
           world-at-time hold (js/layer-time-kernel.js), which says why on the row and delivers the row again
           when the clock reaches the war.
           ⚠ (deep-tier-after-module-graph) …and the map's own re-dispatch (`own`: js/war-fronts.js reads `__syn`) is not
           the reader's choice either — the heal's pulse on a row that is blank on purpose is the case that was measured. */
        if (opts && (opts.restored || opts.own)) {
          awaitClock = true;
          setVis(false);
          try { window.IntMapLayerTime && window.IntMapLayerTime.ready(); } catch (_) { }
          return true;
        }
        try { IntMapTime.set(new Date(sp[0] + 'T12:00:00Z'), { source: 'ui' }); } catch (_) { }
        clock = sp[0];
      }
      shownKey = null;
      paint(clock);
      return true;
    }

    /* a language change needs a NEW frame, not a re-render of the old one: the names inside a frame
       are localized when it is built. The row's own label is the shell's business. */
    bus.on('intmap-lang', () => setTimeout(() => { if (on) { shownKey = null; paint(curDate || spanOf(war() || {})[0]); } }, 20));

    /* ⚠ THE CLOCK IS SUBSCRIBED TO ONCE, AT MOUNT, AND THE HANDLER RETURNS IMMEDIATELY WHEN THE ROW
       IS OFF. Subscribing on toggle-on and unsubscribing on toggle-off was measured first and is a
       leak waiting to happen: js/chronos.js's unsubscribe is a closure the caller has to keep, and a
       style reload or a second toggle while the first is still awaiting `load()` leaves two.
       ⚠ (#R409) AN EXPLICIT MOVE OF THE MASTER CLOCK WINS OVER AN ANIMATION — but only when the
       clock actually lands in THIS war. Before the split there was one layer and «follow Chronos»
       had no other case; now there are two, and a reader who moves the time machine to 1916 with
       both rows on would otherwise see the WW2 layer clamp itself to 1 September 1939 and stop
       playing, for a date that says nothing about it. A layer whose era the clock has left simply
       holds what it was showing, and its legend goes on naming its own day. */
    try {
      IntMapTime.on((e) => {
        if (!on) return;
        const W = war(); if (!W) return;
        const sp = spanOf(W);
        const d = IntMapTime.iso();
        if (d < sp[0] || d > sp[1]) return;
        stopPlay();
        if (awaitClock) { awaitClock = false; if (!ensure()) return; setVis(true); shownKey = null; }
        setDate(d);
      });
    } catch (_) { }
    /* self-heal across basemap swaps, exactly like the other vector overlays — and through the same
       retry, so a swap that lands while data/wars.json is still in flight is rebuilt rather than
       dropped (#R409) */
    try {
      GE().events.on('styledata', () => {
        if (!on) return;
        setTimeout(() => { if (!on || awaitClock) return; whenDrawable(() => { if (!on || awaitClock || !ensure()) return; setVis(true); shownKey = null; paint(curDate || spanOf(war() || {})[0]); }); }, 80);
      });
    } catch (_) { }

    return {
      id: warId, toggle, isOn: () => on, date: () => curDate,
      setDate, isPlaying: () => !!playT, togglePlay,
      span: () => { const W = war(); return W ? spanOf(W) : null; },
      _build: build,
    };
  }

  /* The row's own name, because both the Layers row and the legend title say it. ⚠ (#R519) IT IS
     ASKED FOR, NOT REPEATED. This was a two-branch ternary — `id === 'ww1' ? … : …` — which is not
     a lookup but a default, and the default was the Second World War: the day a third war existed,
     its legend would have opened under 「第二次世界大戦（日ごと）」 with every gate still green. The
     names now live once, in js/war-fronts.js's ROWS, which is the module that loads this one. */
  function rowName(id) {
    try { const n = window.IntMapWarFronts && window.IntMapWarFronts.label(id); if (n) return n; } catch (_) { }
    const W = warById(id);
    return W ? say(W.name) : id;
  }

  function inst(id) {
    let i = insts.get(id);
    if (!i) { i = makeWar(id); insts.set(id, i); }
    return i;
  }


  /* ══ (news-with-history) THIS GROUND IN THE RECORDED WARS ══════════════════════════════════════════
     The SAME record and the SAME rules the fill draws with (`baseFaction` · `activeFronts` · `cutsFor` ·
     `WarGeom.factionAt`), asked of one point instead of painted: for each war, which side the record puts the point on,
     from which day to which day, and the war's dated events in the country the point lay in on that day. The country is
     the CShapes row that holds the point (the bundle's door `contains`, an exact point-in-polygon test). The side changes
     only on a day the record states something — a control entry, a front's dated line, a country's first or last day — so
     those days are the only ones asked. `level:'country'` names the country instead of the point: the war's control
     record for the states that held THE COUNTRY'S LAND in each war, without the fronts' cuts, which are a statement about ground
     the country-level event does not place. ⚠ (news-past-fixes) ASKED OF THE LAND, NOT OF TODAY'S CODE (the user's decision,
     2026-11-17: 「土地で問う」). Asking only the present code (Ukraine: gw 369, from 1991) dropped every war fought before the
     country existed, although its land was in them (the USSR's, gw 365, in the Second World War). The present country's own
     CShapes territory is sampled (`landSamples`) and each sample asks which CShapes row held it during the war; every state
     found is a party of that era with its SHARE of the present territory, and a state that is not the present one is marked
     `predecessor` — its record, not this country's. The same mark is put on a point's periods whose state is not the one
     that holds the point now. ⚠ A SIDE IS NOT A BATTLEFIELD: the record puts every
     belligerent state on a side (France is on the UN side of the Korean War), so a side says the state was a party, and the
     events say where something is recorded. A war that lists neither the ground's state nor an event in it is
     `involved:false` — the record says nothing here, which is not «peace»; the reply says that. */
  const dstr = (k) => String(Math.floor(k / 10000)).padStart(4, '0') + '-' + String(Math.floor(k / 100) % 100).padStart(2, '0') + '-' + String(k % 100).padStart(2, '0');
  /* the present territory as points, at ONE spacing over every polygon of it (so each point stands for the same area and a
     share is a share of the land), plus the asked point. The spacing is set from the land's own area so about LAND_SAMPLES
     points fall on it; a polygon smaller than one spacing (an atoll) still gets one point of its own, inside it.
     ⚠ ONE LATTICE OVER THE TERRITORY'S BOX was measured first and rejected (2026-11-17, the 181 present CShapes rows): a
     32 × 32 box lattice keeps Ukraine 567 points but Japan 86, and an archipelago's box is mostly sea — the Maldives needed
     2048 × 2048 for 467 points, Fiji's box crosses the date line.
     ⚠ LAND_SAMPLES = 512: a state holding less than about 0.2 % of the land can go unseen; shares are reported to the whole
     percent, and a sliver where two eras' borders disagree by a few kilometres is not a party. Invalid if shares finer than
     a percent are ever shown. Used only here. */
  const LAND_SAMPLES = 512;
  const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return Math.abs(a / 2); };
  function landSamples(polys, pt) {
    const parts = polys.map((p) => {
      let w = Infinity, so = Infinity, e = -Infinity, n = -Infinity;
      for (const [x, y] of p[0]) { if (x < w) w = x; if (x > e) e = x; if (y < so) so = y; if (y > n) n = y; }
      return { p, w, so, e, n, area: Math.max(0, ringArea(p[0]) - p.slice(1).reduce((t, h) => t + ringArea(h), 0)) };
    });
    const total = parts.reduce((t, q) => t + q.area, 0);
    const d = Math.sqrt(total / LAND_SAMPLES) || 1;
    const out = [pt];
    for (const q of parts) {
      const before = out.length;
      for (let x = q.w + d / 2; x < q.e; x += d) for (let y = q.so + d / 2; y < q.n; y += d) {
        if (WarGeom.pointInPolys([x, y], [q.p])) out.push([x, y]);
      }
      if (out.length === before) { try { const c = WarGeom.interiorPoint(q.p[0]); if (c) out.push(c); } catch (_) { /* a degenerate ring holds no land */ } }
    }
    return out;
  }
  const rowBox = new Map();
  function boxOf(i) {
    let b = rowBox.get(i); if (b) return b;
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of polysOf(i)) for (const [x, y] of p[0]) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
    rowBox.set(i, b); return b;
  }
  /* which states held the land during [a, b]: per gw, its first and last day on the land, its name (the latest row's), the
     days its hold on the land changed (a row of it starting or ending), and its share of the land ON A GIVEN DAY — the share
     is asked per day because the land changes hands inside a war (CShapes: Lviv is Poland's until 1945-05-07) */
  function landParties(samples, a, b) {
    const cand = [];
    for (const i of inWars) {
      const f = cs.feats[i], s0 = f[2] * 10000 + f[3] * 100 + f[4], s1 = f[5] * 10000 + f[6] * 100 + f[7];
      if (s0 <= b && s1 >= a) cand.push({ i, gw: f[1], name: f[0], s: Math.max(s0, a), e: Math.min(s1, b), last: s1 });
    }
    const by = new Map();
    for (const q of samples) {
      const seen = new Set();
      for (const c of cand) {
        const bx = boxOf(c.i);
        if (q[0] < bx[0] || q[0] > bx[2] || q[1] < bx[1] || q[1] > bx[3]) continue;
        if (!WarGeom.pointInPolys(q, polysOf(c.i))) continue;
        let p = by.get(c.gw); if (!p) { p = { gw: c.gw, name: c.name, n: 0, a: c.s, b: c.e, last: c.last, held: [], days: new Set() }; by.set(c.gw, p); }
        if (c.s < p.a) p.a = c.s; if (c.e > p.b) p.b = c.e;
        if (c.last > p.last) { p.last = c.last; p.name = c.name; }
        if (!seen.has(c.gw)) { seen.add(c.gw); p.n++; }
        p.held.push([q, c.s, c.e]); p.days.add(c.s);
      }
    }
    const N = samples.length;
    return [...by.values()].map((p) => Object.assign(p, {
      shareAt: (k) => { const on = new Set(); for (const [q, s0, s1] of p.held) if (s0 <= k && k <= s1) on.add(q); return on.size / N; },
    })).sort((u, v) => v.n - u.n || u.gw - v.gw);
  }

  async function atPoint(lng, lat, { level = 'point' } = {}) {
    const x = +lng, y = +lat;
    if (!isFinite(x) || !isFinite(y)) return { status: 'unavailable', reason: 'no-point' };
    if (!(await load()) || !door) return { status: 'unavailable', reason: 'war-record-unreachable' };
    let hit;
    try { hit = await door.contains(x, y); } catch (e) { return { status: 'unavailable', reason: 'borders-' + String((e && e.reason) || 'failed') }; }
    const rows = (hit.rows || []).map(([i, r]) => ({ i, name: r[0], gw: r[1], s: r[2] * 10000 + r[3] * 100 + r[4], e: r[5] * 10000 + r[6] * 100 + r[7] }))
      .sort((a, b) => a.s - b.s);
    const pt = [x, y];
    const rowAt = (k) => rows.find((r) => r.s <= k && k <= r.e) || null;
    /* no border record draws a state here (open sea, a coast the record does not reach): no war can be asked */
    if (!rows.length) return { status: 'none', reason: 'no-country-at-point', at: { lng: x, lat: y }, level, wars: [], src: data.src || '' };
    /* the state that holds the point now (the latest row): any other state in the answer is a predecessor's record */
    const now = rows.slice().sort((a, b) => b.e - a.e)[0];
    let country = null, land = null, terr = null;
    if (level === 'country') {
      country = { gw: now.gw, name: now.name, to: dstr(now.e), askedOf: 'land' };
      /* ⚠ (news-past-land-rows) TODAY'S ROW IS BROUGHT ONTO THE MIRROR FIRST. The page holds a sparse mirror of CShapes
         (js/hist-bundles.js): this layer brought only the rows in force during its wars (`load`), and `contains` answers
         from the worker without landing anything. Today's outline of a country whose present row starts after the last
         recorded war — MEASURED in production 2026-11-17: Ukraine (2014-03-18 →), Russia, Serbia, Montenegro, Sudan,
         South Sudan — was not on the page, and the answer threw «reading '8'» unless another reader had happened to bring it. */
      let record = cs;
      const row = record.feats[now.i];
      if (!row || row[8].some(poly => poly.some(ri => !record.rings[ri]))) {
        try {
          const matching = await door.during(now.s, now.s);
          record = door.view?.(matching) || door.data;
        } catch (e) { return { status: 'unavailable', reason: 'borders-' + String((e && e.reason) || 'failed') }; }
      }
      if (!record.feats[now.i]) return { status: 'unavailable', reason: 'present-outline-unreachable' };
      terr = polysOf(now.i, record);
      land = landSamples(terr, pt);
    }
    const wars = data.wars.map((W) => {
      const sp = spanOf(W), s0 = dnum(sp[0]), s1 = dnum(sp[1]);
      const periods = [];
      const push = (from, to, row, fac) => {
        const prev = periods[periods.length - 1];
        const share = row.shareAt ? row.shareAt(from) : null;
        if (share === 0) return;   /* on that day this state held none of the land (it held some earlier or later in the war) */
        if (prev && prev.faction === fac && prev.gw === row.gw && prev.toK === from && prev.share === share) { prev.toK = to; return; }
        periods.push({ fromK: from, toK: to, gw: row.gw, state: row.name, faction: fac, share });
      };
      const cutting = (gw) => W.fronts.filter((F) => F.dates.some((D) => D.cuts.indexOf(gw) >= 0));
      const segs = level === 'country'
        ? landParties(land, s0, s1).map((p) => ({ row: { gw: p.gw, name: p.name, shareAt: p.shareAt }, a: p.a, b: p.b, fronts: [], days: p.days }))
        : rows.filter((r) => r.s <= s1 && r.e >= s0).map((r) => ({ row: r, a: Math.max(r.s, s0), b: Math.min(r.e, s1), fronts: cutting(r.gw) }));
      for (const g of segs) {
        const ks = new Set([g.a]);
        for (const k of g.days || []) if (k > g.a && k <= g.b) ks.add(k);   /* the land changed hands */
        for (const [d] of (W.control[g.row.gw] || [])) { const k = dnum(d); if (k > g.a && k <= g.b) ks.add(k); }
        for (const F of g.fronts) {
          for (const D of F.dates) { const k = dnum(D.d); if (k > g.a && k <= g.b) ks.add(k); }
          if (F.until) { const k = dnum(F.until); if (k > g.a && k <= g.b) ks.add(k); }
        }
        const days = [...ks].sort((u, v) => u - v);
        days.forEach((k, j) => {
          const d = dstr(k), base = baseFaction(W, g.row.gw, d);
          let fac = base;
          if (level !== 'country') {
            const cuts = cutsFor(activeFronts(W, d), g.row.gw);
            if (cuts.length) { try { fac = WarGeom.factionAt(pt, polysOf(g.row.i), base, cuts) || base; } catch (_) { fac = base; } }
          }
          push(k, j + 1 < days.length ? days[j + 1] : g.b, g.row, fac);
        });
      }
      /* the war's dated events in the country the point lay in that day (point), or on the country's present land (country) */
      const events = [];
      for (const E of W.events || []) {
        if (!Array.isArray(E.at)) continue;
        const k = dnum(E.d);
        let inside = false;
        if (level === 'country') inside = WarGeom.pointInPolys(E.at, terr);   /* on the present land, whoever held it */
        else { const r = rowAt(k); inside = !!(r && WarGeom.pointInPolys(E.at, polysOf(r.i))); }
        if (inside) events.push({ d: E.d, d2: E.d2 || null, name: E.name, kind: E.kind || null, wiki: E.wiki || null, cas: E.cas == null ? null : E.cas });
      }
      const listed = segs.some((g) => !!W.control[g.row.gw]) || segs.some((g) => g.fronts.length);
      const sided = periods.some((p) => p.faction !== 'NEUTRAL');
      return {
        id: W.id, name: W.name, span: sp, listed, involved: listed || events.length > 0,
        periods: periods.map((p) => ({ from: dstr(p.fromK), to: dstr(p.toK), gw: p.gw, state: p.state, faction: p.faction,
          predecessor: p.gw !== now.gw, share: p.share == null ? undefined : Math.round(p.share * 100),
          side: (W.factions[p.faction] || W.factions.NEUTRAL || {}).name || null, col: (W.factions[p.faction] || {}).col || null })),
        sided, events,
      };
    });
    return { status: 'ok', at: { lng: x, lat: y }, level, country, wars, kinds: data.kinds || {}, src: data.src || '' };
  }

  /* ⚠ THE FACADE IS BY WAR ID. `toggle(id, want)` rather than `toggle(want)` — js/war-fronts.js and
     tests/atlas-console-kernel-checks.test.mjs #R209 ③ both reach it here, and the id is what tells two identical layers apart. */
  window.__imWarFronts = {
    toggle: (id, want, opts) => inst(id).toggle(want, opts),
    isOn: (id) => (insts.has(id) ? insts.get(id).isOn() : false),
    date: (id) => (insts.has(id) ? insts.get(id).date() : null),
    setDate: (id, d) => inst(id).setDate(d),
    isPlaying: (id) => (insts.has(id) ? insts.get(id).isPlaying() : false),
    togglePlay: (id) => inst(id).togglePlay(),
    span: (id) => inst(id).span(),
    wars: () => ((data && data.wars.map((w) => ({ id: w.id, from: w.from, to: w.to, span: spanOf(w) }))) || []),
    kinds: () => (data && data.kinds) || {},
    atPoint,
    rowName,
    _build: (id, d) => inst(id)._build(d),
  };
  return window.__imWarFronts;
}
