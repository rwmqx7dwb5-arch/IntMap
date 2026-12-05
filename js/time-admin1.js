/* ============================================================================
 *  time-admin1.js — the SUBDIVISIONS of the year on the clock  (#R530, #R564, #R604)
 * ----------------------------------------------------------------------------
 *  「国境線だけでなく地方区分の境界もChronosに完全対応させるように。完全対応。」  (#R530)
 *  「歴史的地方区分境界のcoverageがまだ全然。もっと充実させろ。また、現在のものは海上に境界線が
 *    ないのに、昔のはある。それにクリック時の挙動が違う。全部同じにしろ。」        (#R564)
 *  「歴史的地方区分の境界線のcoverageがくそ。全時代、全地域で完璧に網羅しろ。
 *    線の解像度も低すぎる。」                                                    (#R604)
 *
 *  ══ ⚠⚠⚠ (#R604) BOTH COMPLAINTS WERE TRUE, AND BOTH WERE THE BUNDLE'S ══════
 *  #R564 answered 「coverage が足りない」 by measuring upstream and reporting that the
 *  thinness was OHM's. That was true of the ONE YEAR it measured (1900) and it hid two
 *  things that were entirely ours:
 *  ① THE RESOLUTION WAS THE BUILD'S, NOT UPSTREAM'S. Measured 2026-09-10 against OHM's
 *     Overpass: 伊豆国 (relation 2687374) is 2,800 vertices, 787 km of perimeter, 281 m
 *     mean spacing. The shipped bundle drew it with TWENTY-NINE — 0.02° Douglas-Peucker
 *     and 3 decimals, chosen so a world-wide polygon file stays parseable. A bundle has
 *     one resolution; a map has twenty. No tolerance fixes that, so the line stopped
 *     coming from the bundle: OHM publishes the same records as VECTOR TILES
 *     (vtiles.openhistoricalmap.org, TileJSON maps/ohm.json, z0-20, CC0) whose admin
 *     lines carry `start_decdate`/`end_decdate` as numbers. The era boundary is now
 *     drawn from those at the tile's own geometry, and travelling is a `setFilter`.
 *  ② THE ERAS WERE THE BUILD'S TOO. `--since 1850` dropped every unit that ENDED before
 *     the clock's floor, so the record held almost nothing for any earlier century — and
 *     the floor itself was 1850. The build now follows js/hist-scale.js's clock floor,
 *     dating unknown starts from the unit's own system rather than from the clock
 *     (levels 3-4: 4,837 units, and the number of them in force in a given June: year 1 → 22,
 *     1000 → 116, 1500 → 399, 1800 → 418, where the old bundle held none before 1850 — counted
 *     2026-09-15 off data/hist-admin1.js itself), and the tiles were never limited to begin with.
 *     ⚠ THE YEAR-1 FIGURE FELL FROM 73 BECAUSE 73 WAS NOT TRUE: the ritsuryō provinces reaching
 *     back to 200 BC were drawn from a bound nobody stated (scripts/histadmin/class-dates.mjs).
 *  ⚠ AND THE THINNESS THAT IS REALLY UPSTREAM'S IS STILL REPORTED, NOT FILLED IN. On a
 *  160-tile z5 sweep of the tiles, dated admin_level≥3 segments in force number 936 in
 *  year 1, 3,712 in 1500 and 8,341 in 1900, touching 14, 23 and 66 of those tiles — the
 *  older the century, the more REGIONAL the record. `coverage()` counts it and the layer
 *  row says it in nine languages. A country with no line is a country the record is
 *  silent about, in every century.
 *
 *  ══ ⚠⚠⚠ WHAT #R530 FIXED, MEASURED ═════════════════════════════════════════
 *  The province layer (`ref-admin1`, js/app-body.js) is drawn from OpenFreeMap's
 *  live vector tiles and read NO clock at all. It is not in `window._applyBorders`,
 *  so travelling to 1900 hid the modern country border, drew the CShapes 1900 one —
 *  and left TODAY'S provinces on top of it, in violet dashes, as if Slovakia had
 *  had its 2026 kraje under Austria-Hungary. The label half was already right
 *  (js/place-labels.js hides `ofm-admin1` while travelling, #R198/#R103), which is
 *  precisely why the lines looked deliberate: the names went away and the wrong
 *  boundaries stayed. `git grep ref-admin1 tests/` was 0 — nothing could catch it.
 *
 *  ══ THE RULE, AND IT IS THE COUNTRY BORDER'S RULE ══════════════════════════
 *  One time machine, one behaviour. While travelling the present-day subdivision
 *  line hides and the ERA subdivisions draw, exactly as `borders-only-line` hides
 *  and `imtb-*` draws (js/time-borders.js). At Now the modern set returns.
 *  ⚠ ONE FEATURE, ONE SWITCH — and in BOTH directions. #R94g's principle, without
 *  #R94l's carve-out: `cb-admin1` governs the era units too, because a reader who
 *  switched province borders off has said what they want, and unlike the country
 *  case (where the exception exists so travelling never leaves the map border-less)
 *  honouring it here leaves the country borders and coastlines untouched.
 *
 *  ══ (#R564) THE THREE THINGS THIS ROUND CHANGED ════════════════════════════
 *  ① COVERAGE, BY DEPTH RATHER THAN BY WISHING. Measured against OHM's Overpass on
 *     2026-09-09: the first-level tier (admin_level 3-4, dated) holds 647 units in
 *     force in 1900 and the shipped bundle already had 642 of them — the thinness is
 *     UPSTREAM, not in the build, and no spelling of a date tag adds a single record
 *     (`start_date`/`end_date` already carry every one; `*_date:edtf` adds 0). What
 *     upstream does have is DEPTH: 16,323 dated relations at admin_level 5-6, 4,168
 *     of them in force in 1900. They are not first-level units and must not pretend
 *     to be, so they are a SECOND TIER on a SECOND BUNDLE, drawn only once the reader
 *     has zoomed past the first — the same map at a scale where a county is legible.
 *     ⚠ And the present-day map gains the same tier at the same zoom (`ref-admin2`),
 *     because a reader who zooms in at Now and at 1900 must be shown the same KIND of
 *     thing. Travel changes WHERE a boundary runs, never what the map is willing to
 *     show (#R212).
 *  ② THE SEA. `imta-line` stroked whole polygon rings, so every coastal province drew
 *     the record's own copy of the coastline a few kilometres out to sea — the exact
 *     defect #R531 removed from the country line, still present here because
 *     data/border-coast.js only marked the two country bundles. It now marks these two
 *     as well, the reading of those marks moved to js/border-coast.js so that one fact
 *     has one owner, and the line layers stroke a LINE source carrying only the border
 *     runs. The polygons stay in `imta-src`: they are the label anchor and the answer
 *     to a click.
 *  ③ THE CLICK. An era province label opened the same popup as a modern one and then
 *     asked IntMapOutline for «the boundary of this NAME», i.e. TODAY'S namesake — a
 *     1900 click answered with a 2026 outline, which is #R530's own defect wearing a
 *     different hat. The era polygon is right here; `geomAt()` hands it over, and
 *     js/map-ui.js passes it exactly as the era COUNTRY label has passed its own since
 *     #R94m. Same popup, same rows, and now the same claim.
 *
 *  ══ THE DATA, AND WHY IT IS THE ONLY ONE ═══════════════════════════════════
 *  data/hist-admin1.js (levels 3-4) and data/hist-admin2.js (levels 5-6) — both
 *  OpenHistoricalMap, CC0, both built by scripts/build-hist-admin1.mjs, ring-pooled in
 *  the SAME literal shape as data/cshapes.js so every module that reads a historical
 *  record reads it with one set of habits. OHM end dates are exclusive (as on the country side) and
 *  DAY-EXACT where OHM knows the day, so the epoch index below is CShapes' verbatim
 *  (#R421): two dates inside one epoch share a cache key, and a quiet decade
 *  re-renders nothing while a busy year steps every time something moved.
 *  The header of the build script records every other candidate that was measured
 *  and what it actually was; OHM is the only global, dated, openly-licensed one.
 *
 *  ⚠⚠ THE COVERAGE IS PARTIAL AND THE MAP SAYS SO, RATHER THAN FILLING IT IN.
 *  Measured 2026-09-09: of the 151 polities CShapes holds in 1900, 56 have any dated
 *  subdivision in OHM at all, and widening the level filter does NOT fix that — it
 *  deepens the countries already covered (67% of the added units are United States
 *  counties) and adds five countries. Two "fixes" were available and both are
 *  forbidden by CONSTITUTION §「偽物・ハリボテ禁止」: drawing a present-day province
 *  under a past date (the very bug this file exists to remove), and clipping today's
 *  provinces to the era's country (a boundary nobody ever surveyed, wearing the
 *  authority of a drawn line). `coverage()` therefore reports what IS in force, the
 *  layer row says it in nine languages, and a country the record is silent about is
 *  drawn with no subdivision line — which is the true statement.
 * ==========================================================================*/
import { IntMapTime } from './chronos.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
/* (#R564) which edges are border; (hist-coverage-depth) and the records spliced in beside OpenHistoricalMap —
   ONE list, read by this file, scripts/hist-fidelity.mjs and the builders that yield to the records (see GAPS below) */
import { IntMapBorderCoast, HIST_ADMIN_GAPS } from './border-coast.js';
/* (hist-coverage) the subdivision line's colour from its owner (the hatch and the coverage label are drawn in it),
   and the one clock on a read with the host's own budget for it */
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { ADMIN1_COLOR, ADMIN_PAINT, ADMIN_MIN_ZOOM } from './border-style.js';
import { jsonWithin } from './fetch-deadline.js';
import { clockFor } from './proxy-fetch.js';
/* (border-provenance) a press on a subdivision line names the records on either side of it */
import { registerReader, decimalsOf, rowKey, shapesAt, observeBoundarySource } from './border-provenance.js';
/* (hist-modern-admin) the line pieces and «is this row still today's» */
import { clipLines, detailedLineCoverage, ownPieces, rowIsToday, PRESENT_EPS_KM } from './admin-present.js';
/* (hist-admin-continuity) a past date's subdivisions are today's where a tracking source covers the ground and no record
   says it changed — js/admin-continuity.js */
/* ⚠ LOADED ON TRAVEL, NOT AT BOOT: the rule is needed only once the clock leaves Now, and a static import put it in the
   start-up bundle (check:perf measured +1 module). `AC` is set before any region can exist — newerAt awaits it, and a
   region is built only from a collection whose `newer` has arrived. */
let AC = null;
const continuityRule = () => AC ? Promise.resolve(AC) : import('./admin-continuity.js').then((m) => (AC = m));
/* (hist-admin-continuity (C)) the tracking ledger and the outline set it is keyed to — read once, on travel, through the
   app's one clock and the shared door that already serves the present-day first-level index to Atlas and the labels */
let _contP = null;
function continuityInputs() {
  const U = 'data/hist-admin-continuity.json';
  return _contP ||= Promise.all([jsonWithin(U, clockFor(U)), import('./data-door.js').then((m) => m.loadData('data/admin1-world.json.gz'))])
    .then(([ledger, today]) => ({ ledger, today }), (e) => { _contP = null; throw e; });
}

// Classification is needed when subdivisions become legible or the clock moves.
let hierarchy = null, hierarchyLoad = null;
function loadHierarchy() {
  return hierarchy ? Promise.resolve(hierarchy) : hierarchyLoad ||= import('./admin-display-hierarchy.js')
    .then(module => (hierarchy = module), () => { hierarchyLoad = null; return null; });
}

export function timeAdmin1(HOST) {
  const GE = () => IntMapGeoEngine;   /* the renderer, through the contract — never the raw handle */
  const BC = () => IntMapBorderCoast; /* (#R564) which edges are border — js/border-coast.js */
  /* ⚠ (#R241/#R502) THE TUPLE IS BUILT BY `LA(…)` AND RESOLVED BY `_LT.arr(…)`, AND THOSE ARE TWO
     DIFFERENT JOBS. `pickArgs()` returns the array it is given — it exists so the strings appear to
     the translation instruments as a CallExpression rather than an invisible array literal; it does
     NOT choose one. `pick(getLang)` is the chooser, and it must be handed a live accessor because the
     app reassigns the language at runtime (#R165). Calling `LA(…)` and printing the result is how a
     nine-string tuple reaches the screen as all nine at once — measured here before the fix.
     ⚠ AND THE POSITIONS ARE en, jp, de, ru, es, zh-Hant, zh-Hans, fr, ko. Not alphabetical, and not
     the order the language menu shows: `IntMapLang.index()` reports fr=7 and ko=8 with the two
     Chinese scripts at 5 and 6, so a tuple written en/ja/de/ru/es/fr/ko/zh/zh — the natural order —
     hands French text to a Traditional-Chinese reader. */
  const LA = IntMapLang.pickArgs();
  const _LT = IntMapLang.pick(() => HOST.lang);

  /* (#R170/#R421) "Is it safe to addSource/addLayer right now?" — the app-wide predicate, and the
     wait that goes with it. A one-shot `once('idle')` never fires on a busy map, so the wait polls;
     it is the engine's (GE().whenCanDraw(), shared with js/time-borders.js and js/data-layers.js) and
     it no longer hard-resolves — see the note on whenCanDraw in js/geo-engine.js. */
  function _imCanDraw() { try { return !!HOST.canDraw(); } catch (_) { try { return !!GE().ready(); } catch (__) { return false; } } }
  function whenStyleReady() { return GE().whenCanDraw(); }

  return (function () {
    if (!GE().hasRenderer() || !IntMapTime) return {};

    /* ══ (#R564) THE DEEPER TIER'S ZOOM, AND WHY IT IS 6 ═══════════════════════════════════════
       The second tier is admin_level 5-6 — Prussian Regierungsbezirke, United States counties,
       Peruvian provinces. They are second-level units, so they may never stand in for the first
       level; they may only ADD, and only where they are legible. Measured on the shipped bundle:
       the median unit of the deeper tier spans 0.66° of longitude (measured 2026-09-11 over every
       unit in data/hist-admin2.js), which on 512-px tiles — 45.5 px per degree at z5 — is 30 px at z5
       and 60 px at z6: the point at which a unit is a shape rather than a smudge, and the point at which
       the first tier's own labels (minzoom 4) are still on screen so the two tiers read
       as one hierarchy rather than as a replacement. Below it the tier is not drawn AND NOT
       FETCHED: 15.5 MB is not a speculative cost a reader looking at a continent should pay. */
    const DEEP_Z = 6;
    /* ══ (#R719) …AND THE THIRD TIER'S, MEASURED THE SAME WAY ════════════════════════════════════
       data/hist-admin3.js is OpenHistoricalMap's admin_level 7 — 2,067 units, 1.10 MB. #R713 wrote
       that levels above 6 were left out for a DELIVERY BUDGET and not because they are not history;
       this is that budget being paid for the cheaper of the two (level 8 is 23,922 relations and
       would roughly double the 82 MB the first two tiers ship).
       The zoom is chosen by #R564's own rule rather than by taste: at 45.5 px per degree at z5, the
       MEDIAN unit of each tier is a shape rather than a smudge at
           tier 2  median 0.656°  →  59.7 px at z6      (the number #R564 chose 6 for)
           tier 3  median 0.139°  →  25.3 px at z7, 50.6 px at z8, 101 px at z9
       so the third tier starts at z8, the first zoom at which it is legible at all, and its labels
       one zoom deeper again — the same `minZ + 1` the other tiers use. (Measured 2026-09-15 over
       every unit of each shipped bundle.) */
    const DEEP3_Z = 8;

    /* ══ (#R604) THE LINE COMES FROM OPENHISTORICALMAP'S OWN TILES, NOT FROM THE BUNDLE ═══════════
       「歴史的地方区分の境界線のcoverageがくそ。全時代、全地域で完璧に網羅しろ。線の解像度も低すぎる。」
       Both halves of that were measured, and both were true of the BUNDLE rather than of upstream:

       · RESOLUTION. The original scripts/build-hist-admin1.mjs simplified at 0.02° (~2.2 km) and quantises to 3
         decimals (~110 m) to keep the file parseable. Measured 2026-09-10 against OHM's Overpass,
         伊豆国 (relation 2687374) is 2,800 vertices / 787 km of perimeter / 281 m mean spacing
         upstream; the shipped bundle draws it with 29. That is not a boundary at any zoom past a
         country view, and no tolerance that keeps a 10 MB file can fix it — a bundle has ONE
         resolution and a map has twenty.
       · COVERAGE. The build's `--since` dropped every unit that ENDED before the clock's floor, so
         with the floor at 1850 the record held essentially nothing for any earlier century. Measured
         on OHM's Overpass the same day: 4,841 dated relations at admin_level 3-4 and 22,808 at 5-6,
         of which 1,142 and 1,600 end before 1800.

       The fallback geometry now uses 0.004° / 4 decimals in both tiers. Measured
       2026-09-15: data/hist-admin1.js is 41,460,688 B (2026-12-04, after the reviewed handover, calendar dates and dispute spans
       were written into its `dates` and its tile `lines`, and one withdrawn relation left it; the rings did not move) and 2,180,014 vertices;
       data/hist-admin2.js is 40,660,646 B and 1,871,841 vertices (LF bytes); and (#R719)
       data/hist-admin3.js is 1,165,187 B and 39,725 vertices.
       This is the build target, not a guarantee about the source's survey accuracy.
       Geometry-only refinement preserves labels, validity intervals and corrected shapes.
       On the cached Izu record, the maximum source-to-outline deviation fell from
       1,895.5 m to 416.2 m (58 to 127 vertices). These measurements expire when the
       source or build settings change; tests/history-admin-tiers-checks.test.mjs (#R700) verifies
       the shipped bytes and targets, and r710-boundary-precision checks preservation.

       The tile layer remains the primary line. After GRACE_MS, the bundle fills any
       portion that a current, same-tier rendered line does not corroborate. The
       deeper tier still starts at DEEP_Z. A pan, a tile loss or a date change can
       return a previously replaced piece to the bundle.
       The primary display remains scale-dependent. OHM publishes the same records as VECTOR TILES —
       vtiles.openhistoricalmap.org, TileJSON `maps/ohm.json`, minzoom 0 / maxzoom 20, CC0 — and every
       admin line in them carries `start_decdate` / `end_decdate` as numbers. So the era boundary is
       drawn at the tile's own native geometry at whatever zoom the reader is at, for every level and
       every century upstream has, and TRAVELLING IS A `setFilter`, not a re-fetch: one tile cache
       serves all 2,000 years.
       ⚠ `maritime` IS UPSTREAM'S OWN ANSWER, and that is why it is used here. #R564 had to derive
       "which run of this ring is a border rather than a coast" against Natural Earth
       (data/border-coast.js) because a polygon bundle does not say. The tiles say — the same clause
       `ref-admin1` and `ref-admin2` already carry at Now, so the two eras stop at the shore for the
       same stated reason instead of two of them.
       ⚠ THE BUNDLE IS NOT DELETED AND IS NOT DEAD. It is still the label (nine languages, which the
       tiles do not carry — they hold a bare `name`), still the answer to a click (`geomAt`), still
       what `coverage()` counts, and still the line when the tiles do not arrive: a reader offline, or
       behind a filter that blocks the host, keeps the coarse line rather than losing the layer. */
    const VT_SRC = 'ohm-vt', VT_LAYER = 'land_ohm_lines', FRONTIER_TILES = 'ohm-vt-frontier';
    const VT_TILES = 'https://vtiles.openhistoricalmap.org/maps/ohm/{z}/{x}/{y}.pbf';
    /* the derived units carry their own attribution: the raster is CC0 and Wikidata is CC0, and a
       derived work still says where it came from. */
    /* ⚠ (#R719) THE DERIVED RECORDS NAME THEMSELVES. This was one hand-written string about one
       bundle, so the second derived record would have shipped under the first one's credit — the
       shape .agents/rules/no-ad-hoc-hardcoding.md §2-4 calls a hand-written list. Each gap bundle
       already states its own provenance and licence in its `src` (`npm run check:histadmin` and
       `check:histfill` both require it), so the attribution is assembled from what is loaded. */
    const GAP_ATTR_FALLBACK = '<a href="https://www.wikidata.org/" target="_blank" rel="noopener">Wikidata</a> (CC0)';
    /* ⚠ (hist-bundles-off-main) the gap records are spliced on another thread now and are not on
       `window`; the splice carries each one's `src` onto the record as `gapSrcs`, in the same order,
       so the credit is read from there. A record a harness published on `window` is still read. */
    function gapAttrFor(gaps, d) {
      const out = [];
      if (d && Array.isArray(d.gapSrcs)) { for (const x of d.gapSrcs) if (x) out.push(String(x)); }
      else for (const e of (gaps || [])) { try { const X = window[e.global]; if (X && X.src) out.push(String(X.src)); } catch (_) {} }
      return out.length ? out.join(' · ') : GAP_ATTR_FALLBACK;
    }
    const VT_ATTR = '<a href="https://www.openhistoricalmap.org/copyright" target="_blank" rel="noopener">OpenHistoricalMap</a> (CC0)';

    /* ⚠ (#R604) THE ARITHMETIC IS NOT HERE, AND THAT IS THE POINT. `decYear` and `ohmFilter` live in
       js/hist-scale.js because a function inside this factory cannot be evaluated by a check — it
       needs a map, a language table and a HOST to exist at all — and #R570 measured what that costs:
       six wrong invariants in one round, none of them reachable by a test. One owner, two readers
       (js/news-timeline.js reads the rail half). */
    const HS = () => window.IntMapHistScale;
    /* (hist-coverage) the era module and the reader's label face, each read through the global in ONE place — the
       subdivision names and the coverage label both ask for the face, the tier's labels and the coverage measure both
       ask for the era module (js/app-body.js builds it from js/time-borders.js; js/map-typography.js publishes the face — neither is an export) */
    function eraBorders() { return window.IntMapTimeBorders; }
    function countriesDrawnOn(day) {
      const borders = eraBorders(), when = borders?.drawnAt?.();
      return when && _ymd(when.y, when.m, when.d) === day ? borders.currentFC() : null;
    }
    function upperDrawnOn(day) {
      const upper = T1.when();
      return upper && _ymd(...partsOfDay(upper)) === day ? T1.fc() : null;
    }
    const readerFont = () => { try { return window.IntMapMapTypography.readerFont(); } catch (_) { return ['Noto Sans SC']; } };
    const _dec = (y, m, d) => HS().decYear(y, m, d);
    const _vtFilter = (lo, hi, t, rev) => HS().ohmFilter(lo, hi, t, rev);
    function ensureVTSource() {
      try {
        if (GE().layers.hasSource(VT_SRC)) return true;
        GE().layers.addSource(VT_SRC, { type: 'vector', tiles: [VT_TILES], minzoom: 0, maxzoom: 20, attribution: VT_ATTR });
        return true;
      } catch (_) { return false; }
    }

    /* ══ (#R707) WHICH NAME SURVIVES A COLLISION — AND WHY IT MUST NOT BE THE FILE'S ROW ORDER ═══
       The era label layers carry `text-optional: true`, so a name that collides with one already
       placed is dropped IN SILENCE. With no `symbol-sort-key` MapLibre resolves that collision by
       the order the features reach the source, which here is the order of the rows in
       data/hist-admin{1,2}.js — the order OpenHistoricalMap's Overpass happened to answer the build
       in. So WHICH province a reader of 1900 ever sees the name of was decided by an upstream query
       plan. The present-day counterpart does not work that way: `ofm-admin1`
       (js/place-labels.js) sorts by `['coalesce',['get','rank'],6]`, because OpenMapTiles publishes
       a rank. This record publishes none — a row is [name, admin_level, dates…, rings, names, id]
       and nothing in it ranks two units — so the key is DERIVED, from the one quantity the record
       states about every unit and the reader is actually looking at: the AREA IT DRAWS, largest
       first. ⚠ MapLibre places the SMALLEST key first, so the key is the negative log of the area;
       inverting it would hide every large unit and keep the slivers.

       ⚠ MEASURED, NOT ASSUMED — THE ROW ORDER CARRIES NO INFORMATION. Spearman rank correlation
       between a row's index in the bundle and the area that row draws, computed 2026-09-12 over
       every row of both shipped files: +0.076 (data/hist-admin1.js) and −0.061 (data/hist-admin2.js),
       over the 4,836 and 22,691 rows those files hold today. The order the labels were being
       prioritised in was noise.

       ⚠ `admin_level` WAS MEASURED AS THE KEY AND REJECTED, and that is the point of writing this
       down. It looks like the record's own hierarchy, but OSM's levels are a PER-COUNTRY tagging
       convention, not a global rank: of the 648 first-tier units in force on 1900-06-15, 37 are
       level 3 and 611 are level 4, and the SMALLEST of those level-3 rows is the Germany-Luxembourg
       condominium at 10.5 km² while the largest level-4 row on the same date is the North-West
       Territories at 5,602,445 km². Banding the key by level would put the condominium's name ahead
       of a fifth of Canada's, in the same view, at every zoom the labels live in. Where levels
       genuinely nest — a level-3 region holding that same country's level-4 units — the container
       is the larger shape, so area already orders them the way the hierarchy would.

       ⚠ IT CHANGES THE ORDER THINGS ARE TRIED IN, NOT WHAT IS DRAWN. Nothing here filters; a unit
       that had room keeps its name, and a unit that never had room still loses it — to a bigger
       neighbour now, instead of to a smaller one that happened to be earlier in the file.

       ⚠ ONE RULE, BOTH TIERS. `sortKeyOf` is written once, at module scope, and `fcAt` stamps
       SORT_PROP on every feature of both bundles — the tiers are separated by their own
       minimum zooms (4 and DEEP_Z+1) and separate layers, so the key is never asked to
       compare a province with a county. Names remain eligible above those zooms.
       ⚠ EXPIRES WHEN: the bundle starts carrying an upstream rank (scripts/build-hist-admin1.mjs
       writes the columns; OHM tags `wikidata`, from which a population or a prominence could be
       joined). A rank the record STATES is a claim by the record and outranks anything derived
       here, exactly as `ofm-admin1` prefers OpenMapTiles' own. */
    /* Mean Earth radius, IUGG: 6,371.0088 km. The spherical-excess sum below is the same one
       @turf/area and geojson-area use (Chamberlain & Duquette, JPL 2007) — chosen over a
       degrees-squared box because a unit 60° from the equator would otherwise weigh twice what it
       draws. It is an ORDERING, so the ellipsoid's 0.3% is far below anything that could reorder
       two units. EXPIRES only if this stops being a ranking and starts being a reported figure. */
    const R_KM = 6371.0088, D2R = Math.PI / 180;
    function ringAreaKm2(ring) {
      let s = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
        s += (ring[i][0] - ring[j][0]) * D2R * (2 + Math.sin(ring[j][1] * D2R) + Math.sin(ring[i][1] * D2R));
      return Math.abs(s * R_KM * R_KM / 2);
    }
    /* first ring of a polygon is the outer one, the rest are holes — the shape the reader sees is
       what is left, so an enclave does not inflate the unit that surrounds it. */
    function areaKm2(geom) {
      try {
        const polys = (geom.type === 'Polygon') ? [geom.coordinates] : (geom.coordinates || []);
        let a = 0;
        for (const poly of polys) for (let k = 0; k < poly.length; k++) {
          const r = ringAreaKm2(poly[k]); a += (k === 0) ? r : -r;
        }
        return a > 0 ? a : 0;
      } catch (_) { return 0; }
    }
    const SORT_PROP = '_sort';
    /* The measured spread is 0.5526 km² to 20,578,796 km² — 7.57 orders of magnitude (2026-09-12,
       every row of both bundles) — so the key is the order of magnitude rather than the raw area: any
       strictly decreasing function of area induces the same collision order, and this one stays a
       small, readable number that a check can compare against the record.
       The floor keeps `log10` finite for a degenerate ring; no unit measures anywhere near it. */
    function sortKeyOf(km2) { return -Math.log10(Math.max(km2, 1e-6)); }

    /* ── the tier ──────────────────────────────────────────────────────────
       ⚠ ONE FACTORY, TWO INSTANCES, AND THE MEMOS LIVE INSIDE IT. Before #R564 the epoch index and
       the assembled-geometry memo were module-level singletons keyed by FEATURE INDEX — which is
       fine for one bundle and silently wrong for two, because index 12 means a different province
       in each. Everything a bundle knows about itself now lives in its own closure, and the module
       holds only what the two tiers must agree on: the clock, and the switchboard. */
    const frontierDay = when => when ? _ymd(when.getFullYear(), when.getMonth() + 1, when.getDate()) : null;
    let frontierPolicy = null, frontierPolicyPending = false, latestFrontierGuides = null;
    function prepareFrontierPolicy() {
      if (frontierPolicy || frontierPolicyPending) return;
      frontierPolicyPending = true;
      import('./hist-admin-frontiers.js').then(({
        alignReviewedFrontierInk, alignedSubdivisionInk, alignedTileInk,
        continuousSubdivisionInk, frontierGuides, frontierWayInForce,
        isSharedFrontierDay, loadSharedFrontierGeometry, partitionNativeFrontiers,
      }) => {
        frontierPolicy = {
          alignReviewedFrontierInk, alignedSubdivisionInk, alignedTileInk,
          continuousSubdivisionInk, frontierGuides, frontierWayInForce,
          isSharedFrontierDay, loadSharedFrontierGeometry, partitionNativeFrontiers,
        };
        const refresh = (day, previous) => TIERS.forEach(t => t.frontierStrokeChanged(day, previous));
        eraBorders()?.onFrontierStrokes?.(day => day != null, refresh);
        refresh();
      }).catch(() => {});
    }

    const STYLE_RETRY_MS = 160;  /* the styledata re-assert delay: let the adapter finish replacing its style */
    const partsOfDay = when => when instanceof Date && !isNaN(when.getTime())
      ? [when.getFullYear(), when.getMonth() + 1, when.getDate()] : [Math.round(+when), 7, 1];
    function makeTier(cfg) {
      let active = false, shownKey = null, shownFC = null, shownWhen = null, seq = 0;
      let wantedWhen, shownSeq = 0, declaredSeq = 0, sentFC = null, readRetry = 0, drawRetry = 0, waitingForStyle = false;
      let handingOff = false, labelSourceKey = null;
      let drawnDay = null, frontierGeometry = null, frontierReady = false, frontierWatch = null;
      let frontierDirty = false, modernFrontierMemo = null, guideContext = null, nativeFrontierMemo = null;
      const tileRemainder = cfg.now?.vtoLine || cfg.vtLine + '-remainder';
      const tileRemainderSrc = cfg.now?.vtoSrc || cfg.vtLine + '-remainder-src';
      const current = my => active && my === seq && wantedWhen === lastWhen;
      /* The JSON hand-off owns these sources. Native tiles and modern continuity are additional supplies. */
      const sources = [cfg.src, cfg.lnSrc], layers = [cfg.line];
      if (cfg.gaps) { sources.push(cfg.gapSrc); layers.push(cfg.gapLine); }
      function hasStyle(requireLabel = true) {
        const L = GE().layers;
        return sources.every(id => L.hasSource(id)) && layers.every(id => L.has(id)) && (!requireLabel || L.has(cfg.lbl));
      }
      const hasTileStyle = () => GE().layers.hasSource(VT_SRC) && GE().layers.has(cfg.vtLine);
      function writeSource(id, fc) {
        const L = GE().layers;
        /* Both adapters silently ignore setSourceData on a missing source. Check at each write:
           another write can emit events while the style is being replaced. */
        if (!L.hasSource(id)) throw new Error('historical subdivision source is missing: ' + id);
        L.setSourceData(id, fc);
      }
      const HB = () => window.IntMapHistBundles;
      const cache = HB()?.epochMemo?.() || new Map();

      /* ── the bundle ────────────────────────────────────────────────────────
         ⚠ (hist-bundles-off-main) OPENED ON ANOTHER THREAD, NOT INJECTED. It was a <script> tag —
         «a literal, not JSON, so the browser's own parser is the fastest reader of it» — and that
         reader ran on the thread that paints: the first travel evaluated 41.5 MB (this tier) or
         40.7 MB (the next) there. js/hist-bundles.js now fetches, parses and holds it in a Worker,
         and `_D` is the page's MIRROR: the same shape, holding the rows and rings some instant has
         drawn. So `geomOf`, `linesFor`, `idAt` and the click read the same row by the same index
         as before; what needs EVERY row (`bounds`, which rows are in force) is asked of the handle.
         == (#R669) THE SUBDIVISIONS UPSTREAM DOES NOT HOLD, SPLICED INTO THE SAME RECORD =======
         「日本は北半分の令制国が全滅。」 Measured: OpenHistoricalMap holds 53 of the 68 classical
         provinces of Japan and no relation at all for the other fifteen — the whole of 東山道 and
         北陸道. data/hist-kuni.js is those fifteen, derived by scripts/build-hist-kuni.mjs from a
         CC0 raster at ~112 m per cell and named from Wikidata.
         (!) IT IS APPENDED TO _D, NOT HELD BESIDE IT. A second record beside this one would need a
         second epoch index, a second label layer, a second click path and a second count — four
         places to disagree with each other. Appended, every one of those already works, and the
         ONE thing that differs about these units is already in the row: their relation id is
         null, because there is no relation.
         ⚠ (#R719) …AND THERE IS MORE THAN ONE OF THEM NOW, SO IT IS A FOLD AND NOT A STEP. The rows
         of the Nth gap record carry N in column 12, because column 11 is «my index in MY file» and
         two files both start at 0 — without the twelfth column the second record's row 3 would be
         drawn with the first record's row 3 coastline marks.
         ⚠ THE SPLICE ITSELF NOW RUNS WHERE THE RECORD IS (js/hist-bundles.js `splice`), unchanged,
         and `d.gapPools[gi].view` is the page's view of the Nth gap record by ITS OWN indices —
         what js/border-coast.js addresses that record's marks by. */
      let _D = null, _P = null, _H = null, changes = null;
      // Only the first-level survey has local transfers. Loading the module on travel
      // keeps the overlay and its polygon operations off the landing page.
      let changeLoad;
      function loadChanges() {
        if (!cfg.gaps) return null;
        return changeLoad ||= import('./hist-admin-changes.js').then(m => m.loadAdminChanges()).then(value => changes = value)
          .catch(() => { changeLoad = null; return null; });
      }
      function load() {
        if (_D) return Promise.resolve(_D);
        if (_P) return _P;
        _P = Promise.resolve().then(() => HB().open({ file: cfg.file, global: cfg.global, gaps: cfg.gaps || [] }))
          .then(h => h ? h.edges('exclusive', _ymd(h.data.since ?? window.IntMapHistScale.FLOOR, 1, 1), _ymd(9998, 12, 31)).then(b => { _bnd = b; _H = h; _D = h.data; return _D; }) : null)
          .catch(() => null)
          .then(d => { if (!d) _P = null; return d; });
        return _P;
      }

      /* ── the epoch index (OHM uses the end itself, unlike CShapes) ───────────
         Every instant on which the subdivisions change, as sortable YYYYMMDD ints: a
         record's START and its exclusive END (a unit that vanishes with no successor
         still ends an epoch). Built once, lazily, off the same bundle the polygons come
         from — there is no second source to drift from.
         ⚠ (hist-bundles-off-main) computed by the thread that holds every row (the job's `edges`
         with end:'exclusive', from the record's own `since` to 9998-12-31) and handed over once in
         `load()`; the page's mirror is sparse and must not be walked for it. */
      let _bnd = null;
      function bounds() { return _bnd || []; }
      function epoch(d, y, m, dd) {
        const t = _ymd(y, m, dd), b = bounds();
        let lo = 0, hi = b.length - 1, ans = b.length ? b[0] : t;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (b[mid] <= t) { ans = b[mid]; lo = mid + 1; } else hi = mid - 1; }
        if (changes) for (const edge of changes.edges) if (ans < edge && edge <= t) ans = edge;
        return ans;
      }

      /* ── geometry, memoised by feature index (the rings are shared, the assembled
         GeoJSON is not — building it once per unit is what keeps a scrub cheap) ── */
      const _geom = new WeakMap(), sourceRows = new WeakMap(), collectionViews = new WeakMap();
      const dataFor = fc => collectionViews.get(fc)?.data || _D;
      function geomOf(d, ix) {
        const row = d.feats[ix];
        let g = _geom.get(row); if (g) return g;
        const polys = d.feats[ix][8].map(poly => poly.map(ri => d.rings[ri]));
        g = (polys.length === 1) ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
        _geom.set(row, g);
        // A displayed geometry owns its source row and the matching gap view.
        // This preserves click/line detail while the bundle releases old years.
        const gap = row[12] == null ? null : d.gapPools?.[row[12]];
        sourceRows.set(g, [row, gap?.view?.feats[row[11]]]);
        return g;
      }
      /* (#R707) …and the area of that geometry, memoised the same way and for the same reason: it
         is a property of the UNIT, not of the instant, so a scrub across fifty epochs measures each
         unit once. (Same closure as `_geom`, so index 12 cannot mean one province in one bundle and
         another in the other — #R564.) */
      const _area = new WeakMap();
      function areaOf(d, ix) {
        let a = _area.get(d.feats[ix]); if (a !== undefined) return a;
        a = areaKm2(geomOf(d, ix)); _area.set(d.feats[ix], a); return a;
      }

      /* the rows in force at the instant (`start <= t < end`) are asked of the handle; it answers in
         the record's own order, with each row and its rings already on the mirror */
      function claimKeyOf(f) {
        if (f[10] != null && isFinite(f[10])) return 'r' + f[10];
        return (cfg.gaps && f[12] != null && cfg.gaps[f[12]]) ? cfg.gaps[f[12]].file.replace(/^.*\//, '').replace(/\.js$/, '') + ':' + f[11] : null;
      }
      async function fcAt(d, y, m, dd, onReadFailure) {
        const t = _ymd(y, m, dd), feats = [];
        let ix;
        try { ix = await _H.at(t, 'exclusive'); }
        catch (e) { onReadFailure?.(e); throw e; }
        d = _H.view?.(ix) || d;
        for (const i of ix) {
          const f = d.feats[i];
          const NAME = nameOf(f);
          /* Keep the source's precision beside the rendered feature. The normalized bounds
             select geometry; they must never masquerade as day-exact source dates. */
          /* ⚠ (hist-coverage-depth) A GAP ROW HAS NO RELATION ID, SO IT CANNOT ADDRESS `d.dates` — but a
             surveyed record states its own dates, by ITS OWN row (column 11), and the door carries them
             as `d.gapDates[<record>]` (js/hist-bundles.js). Without this the popup would print «? – ?»
             under a unit whose publisher dated it to the day. A derived record has none and stays «?». */
          const gd = (f[10] == null && f[12] != null && d.gapDates) ? d.gapDates[f[12]] : null;
          const dates = (f[10] != null) ? (d.dates && d.dates[f[10]]) : (gd && f[11] != null ? gd[f[11]] : null);
          const sem = (f[10] == null && f[12] != null && d.gapPools && d.gapPools[f[12]] && d.gapPools[f[12]].dateSemantics) || d.dateSemantics;
          feats.push({ type: 'Feature', geometry: geomOf(d, i), properties: { NAME: NAME, name: NAME, ...(dates ? { dates: dates, dateSemantics: sem } : {}), _lvl: f[1], _ix: i, _tier: cfg.key, _gap: (f[10] == null) ? 1 : 0, _gapIx: (f[11] == null) ? -1 : f[11], _gapSet: (f[12] == null) ? -1 : f[12],
            /* (hist-modern-admin) the record says this unit is still in force today — admin-present.js */
            _open: rowIsToday(f, (f[10] == null && f[12] != null && cfg.gaps) ? cfg.gaps[f[12]] : null) ? 1 : 0,
            /* (#R707) the collision order of the NAME — see sortKeyOf above. Stamped here, on the
               feature, because the layer must not have to know which bundle it is drawing. */
            [SORT_PROP]: sortKeyOf(areaOf(d, i)),
            /* (hist-coverage) the row's identity in data/hist-claims.json: OHM's relation id, or
               «<gap file>:<its own row>» for a derived row — scripts/hist-fidelity.mjs claimKey */
            _ck: claimKeyOf(f) } });
        }
        const fc = changes ? changes.shapes(feats, t, cfg.gaps, d.gapPools) : { type: 'FeatureCollection', features: feats };
        // A reviewed transfer can replace its source geometry. Let the final collection
        // own the rows and rings it may still need for clicks and source detail.
        collectionViews.set(fc, {data:d, rows:ix});
        return fc;
      }

      const continuityReads = new WeakSet();
      let continuityRetry = 0;
      function readContinuity(fc, t, d) {
        if (!cfg.now || fc.newer || continuityReads.has(fc)) return;
        clearTimeout(continuityRetry); continuityRetry = 0;
        continuityReads.add(fc);
        newerAt(t, d).then(g => {
          continuityReads.delete(fc);
          fc.newer = g.newer; fc.tracked = g.tracked; fc.unknown = g.unknown;
          // The evidence can replace both lines and labels with their present-day equivalents.
          if (shownFC === fc && current(shownSeq)) {
            regionFC = null;
            if (sentFC === fc) apply(fc);   /* a pending hand-off will already see this evidence */
          }
        }, () => {
          continuityReads.delete(fc);
          const my = shownSeq;
          if (shownFC === fc && current(my)) continuityRetry = setTimeout(() => {
            continuityRetry = 0;
            if (shownFC === fc && current(my)) readContinuity(fc, t, d);
          }, 4000);
        });
      }

      /* (hist-admin-continuity) the record's own dates for a row: OHM's by relation, a gap record's by its own row */
      function datesOfRow(d, f) {
        if (f[10] != null) return d.dates && d.dates[f[10]];
        const gd = (f[12] != null && d.gapDates) ? d.gapDates[f[12]] : null;
        return (gd && f[11] != null) ? gd[f[11]] : null;
      }
      async function newerAt(t, d) {
        await continuityRule();
        const now = new Date(), today = _ymd(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
        if (t >= today) return { newer: [], tracked: [], unknown: [] };
        /* ⚠ ONLY THE FIRST TIER ASKS FOR TODAY'S UNITS. The deeper tiers have no tracking source, so their «T» is only a
           record's open row in force at the date, and a unit that began later cannot lie under such a row — asking for every
           unit in force today, with its rings, would cost the deep bundle's whole present (tens of thousands of rows) for
           nothing it could change. */
        if (!cfg.gaps) return { newer: [], tracked: [], unknown: [] };
        const ix = await _H.at(today, 'exclusive');
        const v = _H.view?.(ix) || d, out = [];
        for (const i of ix) {
          const f = v.feats[i]; if (!f) continue;
          const open = rowIsToday(f, (f[10] == null && f[12] != null && cfg.gaps) ? cfg.gaps[f[12]] : null);
          if (AC.evidenceOf(f, datesOfRow(v, f), t, open) !== 'newer') continue;
          out.push({ type: 'Feature', geometry: geomOf(v, i), properties: { NAME: nameOf(f), _ix: i, _newer: 1 } });
        }
        /* (hist-admin-continuity (C)) which of today's first-level units a tracking source covers at this date */
        const L = await continuityInputs();
        const g = AC.trackedGround(L.ledger, L.today, t);
        return { newer: out.concat(g.newer), tracked: g.tracked, unknown: g.unknown };
      }

      /* ══ (#R564) THE LINE IS NOT THE POLYGON ══════════════════════════════════════════════════
         Stroking the polygons drew the record's own copy of the coastline as if it were a boundary
         — the same wrong claim #R531 removed from the country line, several kilometres out to sea
         and in the same colour as the real coast that js/coast-line.js draws from live tiles. The
         marks say which runs of each pooled ring are border; js/border-coast.js reads them; this
         builds the LineString collection the line layer strokes. A collection built before the
         marks land is drawn whole and rebuilt when they arrive (`_onMarks`), which is the same
         "never latch the un-measured picture" rule the country side has. */
      /* (!) (#R669) A UNIT WITH NO UPSTREAM RELATION HAS NO UPSTREAM LINE EITHER. The era line is
         OpenHistoricalMap's own tiles (#R604) and the bundle line stands in only when the tiles are
         measured absent — which is right for every unit OHM holds and wrong for the fifteen it does
         not: those would have a label and a click and no boundary at all. So they get a line of
         their own, from the same rings, drawn whenever the layer is on. The rule is not «Japan» and
         not a list of names — it is _gap, which is «this row has no relation id», which is «the
         tiles cannot be carrying it». */
      function frontierEvidence(fc, day, my) {
        if (!frontierPolicy || day == null) return null;
        const evidence = eraBorders()?.frontierStrokesAt?.(day);
        if (!evidence) return null;
        if (!cfg.gaps || frontierReady || !frontierPolicy.isSharedFrontierDay(day)) return evidence;
        if (frontierWatch?.seq !== my || frontierWatch.fc !== fc) {
          frontierWatch = { seq: my, fc };
          frontierGeometry ||= frontierPolicy.loadSharedFrontierGeometry();
          frontierGeometry.then(() => {
            frontierReady = true;
            refreshFrontier(fc, day, my);
          }).catch(() => { frontierGeometry = null; frontierWatch = null; });
        }
        return evidence;
      }
      const isDrawn = (fc, day, my) => fc && !handingOff && current(my) && declaredSeq === my &&
        sentFC === fc && shownFC === fc && drawnDay === day;
      function refreshGap(fc, day, my) {
        if (!isDrawn(fc, day, my)) return;
        try { _setGap(fc, day, my); } catch (_) {}
      }
      function refreshFrontier(fc, day, my) {
        if (!isDrawn(fc, day, my)) return;
        frontierDirty = true;
        schedulePresent();
      }
      function frontierStrokeChanged(day, previous) {
        if (drawnDay != null && (day === undefined || day === drawnDay || previous === drawnDay))
          refreshFrontier(shownFC, drawnDay, shownSeq);
      }
      function gapLinesFor(fc, day, my) {
        const evidence = frontierEvidence(fc, day, my);
        /* ⚠ AND IT IS NOT THE POLYGON EITHER. Stroking these rings whole draws the record's own copy
           of the coastline in the same violet dashes as a real provincial border — the claim #R531
           took off the country line and #R564 took off the provinces, and Japan is almost all coast.
           data/border-coast.js carries the marks for this bundle too (set 'hk'), addressed by the
           row's index in the KUNI file. Marks that have not landed yet mean the line is drawn whole
           for a moment and rebuilt when they arrive (refreshLines) — the same «never latch the
           un-measured picture» rule the rest of this file follows. */
        /* ⚠ (hist-bundles-off-main) the Nth gap record is read through the mirror's view of it, by its
           own indices — it is no longer on `window` (one a harness published there is still read) */
        const pools = dataFor(fc)?.gapPools || [];
        const viewOf = gi => (pools[gi] && pools[gi].view) || (cfg.gaps && cfg.gaps[gi] ? window[cfg.gaps[gi].global] : null) || null;
        const marks = (cfg.gaps || []).map((e, gi) => { try { return (BC() && viewOf(gi)) ? BC().marks(e.set) : null; } catch (_) { return null; } });
        const feats = [];
        for (const f of (fc.features || [])) {
          if (!f.properties || !f.properties._gap) continue;
          const gi = (f.properties._gapSet >= 0) ? f.properties._gapSet : -1;
          const K = (gi >= 0 && cfg.gaps[gi]) ? viewOf(gi) : null;
          const m = (gi >= 0) ? marks[gi] : null;
          const mine = [];
          let g = (K && m && f.properties._gapIx >= 0) ? BC().lineGeom(K, f.properties._gapIx, m) : null;
          if (g) mine.push({ type: 'Feature', geometry: g, properties: { _lvl: f.properties._lvl } });
          else {
            g = f.geometry; if (!g) continue;
            const polys = (g.type === 'Polygon') ? [g.coordinates] : (g.coordinates || []);
            for (const poly of polys) for (const ring of poly) mine.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: ring }, properties: { _lvl: f.properties._lvl } });
          }
          const source = evidence ? K?.feats?.[f.properties._gapIx]?.[10] : null;
          for (const x of eraPart(f, mine)) feats.push(source == null ? x :
            { ...x, properties: { ...x.properties, _frontierSet: cfg.gaps[gi].set, _frontierSource: source } });
        }
        let lines = changes ? changes.lines(feats, fc, true) : feats;
        if (evidence && frontierReady) lines = frontierPolicy.alignReviewedFrontierInk(lines, day, evidence);
        return subdivisionInk(lines, day, evidence);
      }
      function subdivisionInk(lines, day, evidence) {
        const aligned = evidence?.strokes.length
          ? frontierPolicy.alignedSubdivisionInk(lines, evidence, guidesFor(day, evidence)) : lines;
        return onceEach({ type: 'FeatureCollection', features: aligned });
      }
      function _setGap(fc, day, my) {
        if (cfg.gaps) writeSource(cfg.gapSrc, gapLinesFor(fc, day, my));
      }

      /* ══ (hist-fidelity-sweep) ONE NAME PER UNIT — #R520'S RULE, ONE LAYER DOWN ══════════════════════
         「1950 年の朝鮮半島の地図で日本の府県名ラベルが何度も繰り返される」. The label layer read the POLYGON
         source with `symbol-placement: point`, and MapLibre's symbol bucket makes one candidate per OUTER
         RING of a polygon — measured on the shipped data/hist-admin-fill.js at 1950-07-01: Japan's 46
         prefectures are 135 outer rings (Okinawa 20, Tokyo 14, Kagoshima 12, Nagasaki 12). js/time-borders.js
         removed exactly that from the era country names in #R520 (and #R707 added the far-territory rule);
         its `labelFC` is the one owner of «where does a unit's name go», so this asks it rather than
         carrying a second copy. `keyOf` names the unit by its ROW (`_ix`), not by NAME: two provinces may
         share a name at one instant, and grouping by NAME would label only the larger.
         Choose the same labelled parts here and give each one a stable interior point before
         vector tiling. Each part retains the picking and extent properties of its owning unit. */
      function fitLabelNames() {
        const CE = window.IntMapCountryExtent;
        if (CE) CE.applyNameFade(GE, cfg.lbl);
      }
      try { GE().events.on('resize', fitLabelNames); } catch (_) {}

      let displayRules = [];
      let lineDisplay = cfg.displayLevel;
      let fallbackDisplay = cfg.displayLevel;
      const labelDisplay = ['number', ['get', '_displayLevel'], cfg.displayLevel];
      function presentLabelInOriginalTier(point) {
        if (!hierarchy || !displayRules.length) return true;
        // The modern place point gives a class, with no historical administrative level.
        for (let raw = cfg.lo; raw <= cfg.hi; raw++) {
          if (hierarchy.displayLevelAt(displayRules, raw, point, booleanPointInPolygon) !== cfg.displayLevel) return false;
        }
        return true;
      }
      function labelsFor(fc) {
        /* A source polygon can be split into independently labelled tiles. Create stable
           interior points once, before handing the labels to either renderer. */
        const reusePresentLabels = presentOn() && cfg.now?.names;
        if (reusePresentLabels && !hierarchy)
          fc = { type: 'FeatureCollection', features: (fc.features || []).filter(f => !f.properties?._open) };
        try {
          const TB = eraBorders();
          if (TB && typeof TB.labelFC === 'function') {
            const labels = TB.labelFC(fc, f => (f.properties && f.properties._ix != null) ? 'ix' + f.properties._ix : '', !!hierarchy);
            if (!hierarchy) return labels;
            labels.features = labels.features.flatMap(f => {
              const coordinates = hierarchy.administrativeAnchor(f.geometry.coordinates);
              if (!coordinates || (reusePresentLabels && f.properties._open && presentLabelInOriginalTier(coordinates))) return [];
              const level = hierarchy.displayLevelAt(displayRules, f.properties._lvl, coordinates, booleanPointInPolygon);
              return [{ ...f, properties: { ...f.properties, _displayLevel: level },
                geometry: { type: 'Point', coordinates } }];
            });
            return labels;
          }
        } catch (_) {}
        return fc;
      }

      // Filter each source into rank layers once. Repeating geographic containment
      // for color, dashes, width and opacity can delay continental tiles by seconds.
      const lineSpecs = new Map(), alternateIds = new Map();
      const lineIds = id => [id, ...(alternateIds.get(id) || [])];
      const baseLine = id => [...alternateIds].find(([, ids]) => ids.includes(id))?.[0] ?? id;
      function syncLine(id) {
        const entry = lineSpecs.get(id), L = GE().layers;
        if (!entry || !L.has(id)) return;
        const { spec, before, native } = entry;
        const expression = native ? lineDisplay : fallbackDisplay;
        const ranks = typeof expression === 'number' ? [] :
          [...new Set(expression.slice(2, -1).filter((_, i) => i % 2 === 0))];
        const alternate = ranks.map(rank => id + '-rank-' + rank);
        const baseFilter = spec.filter ?? null;
        const filterFor = rank => {
          const match = ['==', expression, rank];
          return baseFilter ? ['all', baseFilter, match] : match;
        };
        L.setFilter(id, ranks.length ? filterFor(cfg.displayLevel) : baseFilter);
        for (const other of alternateIds.get(id) || []) if (!alternate.includes(other) && L.has(other)) L.remove(other);
        alternateIds.set(id, alternate);
        for (let i = 0; i < alternate.length; i++) {
          const other = alternate[i], rank = ranks[i], filter = filterFor(rank);
          if (L.has(other)) L.setFilter(other, filter);
          else L.add({ ...spec, id: other, filter, paint: ADMIN_PAINT(rank),
            minzoom: Math.max(spec.minzoom ?? 0, ADMIN_MIN_ZOOM[rank - 1]),
            layout: { ...spec.layout, visibility: L.getLayout?.(id, 'visibility') ?? spec.layout.visibility } }, before);
        }
      }
      function addRankedLine(spec, before, native = false) {
        lineSpecs.set(spec.id, { spec, before, native });
        GE().layers.add(spec, before);
        if (typeof (native ? lineDisplay : fallbackDisplay) !== 'number') syncLine(spec.id);
      }
      function setRankedFilter(id, filter) {
        const entry = lineSpecs.get(id);
        if (!entry) { GE().layers.setFilter(id, filter); return; }
        entry.spec = { ...entry.spec, filter };
        syncLine(id);
      }
      let rankedCountries = null, rankingCountries = null;
      function setDisplayRules(day, upper, countries = countriesDrawnOn(day)) {
        if (!hierarchy) return false;
        rankedCountries = countries;
        const nextRules = hierarchy.administrativeDisplayRules('ohm', countries, day, upper);
        if (nextRules.length === displayRules.length && nextRules.every((rule, i) =>
          rule.levels === displayRules[i].levels && rule.within[0] === displayRules[i].within[0] &&
          rule.ground.coordinates.length === displayRules[i].ground.coordinates.length &&
          rule.ground.coordinates.every((polygon, j) => polygon === displayRules[i].ground.coordinates[j]))) return false;
        displayRules = nextRules;
        const nextLine = hierarchy.displayLevelExpression(displayRules, ['get', 'admin_level'], cfg.displayLevel, cfg.displayLevel);
        const nextFallback = hierarchy.displayLevelExpression(displayRules, ['get', '_lvl'], cfg.displayLevel, cfg.displayLevel);
        if (typeof nextLine === 'number' && typeof lineDisplay === 'number' &&
            typeof nextFallback === 'number' && typeof fallbackDisplay === 'number') return false;
        lineDisplay = nextLine;
        fallbackDisplay = nextFallback;
        tileEvidence = null;
        sentProof = null;
        for (const id of lineSpecs.keys()) syncLine(id);
        return true;
      }

      function reconcileCountryRank() {
        if (cfg.displayLevel >= 3 || !hierarchy || !shownWhen || !current(shownSeq)) return;
        const day = _ymd(...partsOfDay(shownWhen)), countries = countriesDrawnOn(day);
        if (!countries || countries === rankedCountries || countries === rankingCountries) return;
        const my = shownSeq, fc = shownFC;
        rankingCountries = countries;
        const settle = () => {
          if (rankingCountries === countries) rankingCountries = null;
          if (!current(my) || fc !== shownFC || countries !== countriesDrawnOn(day) || countries === rankedCountries) return;
          const upper = cfg.displayLevel === 1 ? fc : upperDrawnOn(day);
          if (setDisplayRules(day, upper, countries)) apply(fc);
        };
        const preparing = hierarchy.prepareHistoricalDisplayGeometry(countries, day, cfg.displayLevel === 1 ? fc : upperDrawnOn(day));
        if (preparing) preparing.then(settle);
        else settle();
      }

      function matchUpperDay(day, upper) {
        if (!shownWhen || !current(shownSeq) || _ymd(...partsOfDay(shownWhen)) !== day) return;
        if (setDisplayRules(day, upper)) apply(shownFC);
      }

      let baseStroke = null;
      function linesFor(fc) {
        const revision = changes?.revision(fc);
        const day = frontierDay(shownWhen), evidence = frontierEvidence(fc, day, shownSeq);
        if (baseStroke?.fc !== fc || baseStroke.revision !== revision || baseStroke.day !== day
            || baseStroke.frontier !== evidence?.revision || baseStroke.guides !== guideContext) {
          baseStroke = { fc, revision, day, frontier: evidence?.revision, guides: guideContext, lines: baseLinesFor(fc, day, evidence) };
        }
        return remainingLines(baseStroke.lines, fc);
      }
      function baseLinesFor(fc, day, evidence) {
        // A gap's own supply is visible even when OHM is absent. Keep it out of
        // both forms of the OHM fallback so every row has one line source.
        const ordinary = cfg.gaps ? { ...fc, features: (fc.features || []).filter(f => !f.properties?._gap) } : fc;
        const m = BC() ? BC().marks(cfg.set) : null;
        if (!_D || !m) {
          try {
            const all = BC().wholeLines(ordinary);
            return subdivisionInk(changes ? changes.lines(all.features, fc) : all.features, day, evidence);
          } catch (_) { return EMPTY(); }
        }
        const feats = [];
        for (const f of ordinary.features || []) {
          const g = BC().lineGeom(dataFor(fc), f.properties._ix, m, true);
          if (g) feats.push({ type: 'Feature', geometry: g, properties: { _ix: f.properties._ix, _lvl: f.properties._lvl } });
        }
        return subdivisionInk(changes ? changes.lines(feats, fc) : feats, day, evidence);
      }

      /* ══ (hist-admin-continuity) TODAY'S LINE WHERE A TRACKING SOURCE COVERS THE GROUND AND NO RECORD SAYS IT CHANGED ══
         利用者の決定と規則 (C)（2026-12-02）: 今と同じ所は今と同じ線・同じ精度で描き、「変更の記録が無い」を連続の根拠に
         してよいのは資料が対象にしている期間の中だけ. The rule and its measurement are in js/admin-continuity.js; here it is
         applied to every supply this tier draws:
           · today's line (`cfg.now.nowLine`) is OpenFreeMap's `boundary` at this tier's levels — the very features
             `ref-admin1` / `ref-admin2` draw at Now, read back out of the tiles on screen — kept where a side lies on ground
             a source tracks as unchanged («T»), or where a boundary in force at the date runs along it;
           · the era lines of a unit still in force today are not drawn (today's line is that boundary), and the era lines of
             a unit that has ended since (the tiles' ended ways through `cfg.now.vtoSrc`, the bundle's and the gap records'
             outlines) are drawn except where today's line runs along them or «T» lies beside them.
         So a boundary is struck once. ⚠ ONLY ON EVIDENCE THAT TODAY'S TILES ARE THERE (`ofmLive`): offline, the era lines are
         drawn whole, as before — a reader with no present-day supply keeps the record's line rather than losing it. */
      let region = null, regionFC = null, ofmLive = false, presentStyle = false, presentNames = [], _presT = 0, vtF = null;
      let continuityFrontierMemo = null;
      let excludedWays = '', nearModern = null, nearSig = '', nativeClipped = false;
      function regionOf() {
        if (!cfg.now || !shownFC || !shownFC.newer || !AC) return null;   /* the tracking evidence is not in yet */
        if (regionFC !== shownFC) {
          regionFC = shownFC; nearModern = null; nearSig = '';
          region = AC.makeContinuity({ inForce: shownFC.features || [], newer: shownFC.newer || [], tracked: shownFC.tracked || [] });
          // An attested later move rules out unchanged modern detail here. Keep
          // the era supply outside the dated survey's coverage, however old it is.
          if (changes && changes.edges.some(edge => shownFC.adminChangeDay < edge)) {
            const base = region, day = shownFC.adminChangeDay;
            region = { ...base, keepModern: (ways) => { const k = base.keepModern(ways); return (x, y, p, a, b) => !changes.earlier(day, x, y) && k(x, y, p, a, b); } };
          }
        }
        return region;
      }
      function presentOn() { return presentStyle && ofmLive && !!regionOf(); }
      function readPresentTiles() {
        // Today's supply counts only with a loaded boundary tile and a record for this date.
        ofmLive = false;
        if (!presentStyle || !regionOf()) return null;
        try { ofmLive = (GE().coords.querySourceFeatures('ofm', { sourceLayer: 'boundary' }) || []).length > 0; } catch (_) {}
        return ofmLive ? region : null;
      }
      function readPresentNames(r) {
        if (!r || !cfg.now.names) return [];
        const ids = new Set();
        try {
          const filter = ['in', ['get', 'class'], ['literal', ['state', 'province']]];
          for (const p of (GE().coords.querySourceFeatures('ofm', { sourceLayer: 'place', filter }) || [])) {
            const c = p.geometry?.coordinates;
            if (c && p.id != null && r.todayAt(c[0], c[1]) && presentLabelInOriginalTier(c)) ids.add(p.id);
          }
        } catch (_) {}
        return Array.from(ids).sort((a, b) => a - b);
      }
      /* the length a line is judged along: the tolerance, or eight pixels at this zoom, whichever is longer —
         a world view does not need a 2 km verdict on a line drawn a kilometre a pixel */
      /* the zoom is taken at its next whole step, so the pieces are never longer than eight pixels and one step's answer
         can be kept while the reader zooms within it */
      function pieceKm() { let z = 4; try { z = Math.ceil(GE().camera.getZoom()); } catch (_) {} return Math.max(AC.CONTINUITY_TOL_KM, 8 * 40075 / (512 * Math.pow(2, z))); }
      /* ⚠ A UNIT'S CLIPPED LINE IS WORKED OUT ONCE. linesFor() runs again whenever today's lines on screen change (every pan);
         re-clipping every unit of the world each time held CI's page for 30 s at z6.2 on the second tier (tests/r530.spec.js,
         2026-12-04). What a unit keeps depends on the rule (one per date), the piece length (one per zoom step) and — only
         where they reach it — today's lines on screen; so it is kept per unit until the rule or the step changes, and only
         the units today's lines reach are asked again. A unit nowhere near «today» keeps its whole line, asked of its box. */
      let eraKept = new WeakMap(), eraKeptOf = null;
      function eraPart(f, lines) {
        if (!presentOn()) return lines;
        if (f.properties && f.properties._open) return [];
        const pk = pieceKm(), key = vtState === 'absent' ? 'a' : 'p';
        if (eraKeptOf !== region || eraKept.pk !== pk) { eraKept = new WeakMap(); eraKept.pk = pk; eraKeptOf = region; }
        let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
        for (const l of AC.linesOf(lines)) for (const p of l) { if (p[0] < w) w = p[0]; if (p[0] > e) e = p[0]; if (p[1] < s) s = p[1]; if (p[1] > n) n = p[1]; }
        if (!isFinite(w)) return lines;
        if (nearModern && !nearModern.empty && nearModern.reaches(w, s, e, n)) return clipLines(lines, region.keepEra(nearModern), AC.pieces(pk));
        const was = eraKept.get(f);
        if (was && was.key === key) return was.out;
        const out = region.eraWhole(w, s, e, n, null) ? lines : clipLines(lines, region.keepEra(null), AC.pieces(pk));
        eraKept.set(f, { key, out });
        return out;
      }
      const EMPTY = () => ({ type: 'FeatureCollection', features: [] });
      /* what a line set is, for «did it change»: every vertex counts, so a moved line is never mistaken for the same one */
      let _nowKey = null, _vtoKey = null;
      const guidesFor = (day, evidence) =>
        guideContext?.day === day && guideContext.revision === evidence.revision ? guideContext.lines : [];
      function readGuides(day, evidence, shown, tolerance) {
        if (!evidence || !aimDate) {
          const changed = guideContext?.lines.length > 0;
          guideContext = null;
          return changed;
        }
        const at = _dec(...aimDate), C = GE().coords;
        const f = _vtFilter(1, 2, at);
        const dated = f => frontierPolicy.frontierWayInForce(f, at);
        const outside = ownPieces(shown(C.querySourceFeatures(VT_SRC, { sourceLayer: VT_LAYER, filter: f })).filter(dated));
        const review = T1.frontierWitnesses(day, outside);
        if (!review) {
          const changed = guideContext?.lines.length > 0;
          guideContext = null;
          return changed;
        }
        const { ways, surveyed } = review;
        const key = shapeKey(ways, true) + '/' + shapeKey(surveyed), previous = guideContext, cached = latestFrontierGuides;
        const reference = evidence.reference || evidence.strokes, witness = evidence.witness || reference;
        if (cached?.day !== day || cached.reference !== reference || cached.witness !== witness || cached.key !== key || cached.tolerance !== tolerance) {
          const IDs = [...new Set(ways.map(f => f.properties?.osm_id).filter(id => id != null))];
          let confirmed = [];
          if (IDs.length && evidence.reference) {
            const query = ['all', _vtFilter(3, 7, at), ['in', ['get','osm_id'], ['literal', IDs]]];
            const subdivisions = shown(C.querySourceFeatures(VT_SRC, { sourceLayer: VT_LAYER, filter: query })).filter(dated);
            const sameWays = new Set(subdivisions.map(f => f.properties.osm_id));
            confirmed = ways.filter(f => sameWays.has(f.properties?.osm_id));
          }
          const { strokes, lines, native } = frontierPolicy.frontierGuides(reference, witness, ways, confirmed, tolerance, surveyed);
          if (strokes !== reference) eraBorders()?.acceptSharedFrontierCourse?.(day, reference, strokes);
          latestFrontierGuides = { day, reference, witness, key, tolerance, lines, native };
        }
        const resolved = latestFrontierGuides;
        const revision = eraBorders()?.frontierStrokesAt?.(day)?.revision ?? evidence.revision;
        if (previous?.resolved === resolved && previous.revision === revision) return false;
        guideContext = { day, revision, lines: resolved.lines, native: resolved.native, resolved };
        return !!previous?.lines.length || resolved.lines.length > 0;
      }
      function nativeFrontierInk(ended, evidence, day, tolerance) {
        if (!evidence || !guideContext?.native.length) return { ids: new Set(), remainder: [] };
        const key = shapeKey(ended, true), memo = nativeFrontierMemo;
        if (memo?.context === guideContext && memo?.day === day && memo?.revision === evidence.revision
          && memo?.key === key && memo?.tolerance === tolerance) return memo.ink;
        const ink = frontierPolicy.partitionNativeFrontiers(ended, evidence, guideContext.native, tolerance);
        nativeFrontierMemo = { context: guideContext, day, revision: evidence.revision, key, tolerance, ink };
        return ink;
      }
      function setNativeExclusions(ids, on) {
        const key = [...ids].sort().join(',');
        if (!vtF || (excludedWays === key && nativeClipped === on)) return;
        const base = nativeVt(vtF, on);
        setRankedFilter(cfg.vtLine, key ? ['all', base, ['!', ['in', ['get', 'osm_id'], ['literal', [...ids]]]]] : base);
        excludedWays = key;
        nativeClipped = on;
      }
      function shapeKey(fs, ways = false) {
        let n = 0, h = 0;
        const run = (l) => { for (const p of l) { n++; h = (h * 31 + Math.round(p[0] * 1e5) * 7 + Math.round(p[1] * 1e5)) | 0; } };
        for (const f of fs) {
          const g = f?.geometry; if (!g) continue;
          if (ways) h = (h * 31 + (+f.properties?.osm_id || 0)) | 0;
          if (g.type === 'LineString') run(g.coordinates);
          else if (g.type === 'MultiLineString') g.coordinates.forEach(run);
        }
        return fs.length + ':' + n + ':' + h;
      }
      function modernFrontierLines(lines, fc, day, my) {
        if (!lines.length) return lines;
        const evidence = frontierEvidence(fc, day, my);
        if (!evidence) return lines;
        const key = shapeKey(lines), memo = modernFrontierMemo;
        if (memo?.fc === fc && memo.day === day && memo.revision === evidence.revision && memo.guide === guideContext && memo.ready === frontierReady && memo.key === key)
          return memo.unchanged ? lines : memo.lines;
        const reviewed = cfg.gaps && frontierReady ? frontierPolicy.alignReviewedFrontierInk(lines, day, evidence, true) : lines;
        const kept = frontierPolicy.alignedSubdivisionInk(reviewed, evidence, guidesFor(day, evidence));
        modernFrontierMemo = { fc, day, revision: evidence.revision, guide: guideContext, ready: frontierReady, key, unchanged: kept === lines, lines: kept };
        return kept;
      }
      function continuityFrontierInk(ended, now, evidence, region, day, step, tolerance) {
        const keep = region.keepEra(nearModern), cut = AC.pieces(step);
        const guides = evidence ? guidesFor(day, evidence) : [];
        if (!guides.length) return clipLines(ended, keep, cut);
        const key = shapeKey(ended, true) + '/' + shapeKey(now), memo = continuityFrontierMemo;
        if (memo?.region === region && memo.context === guideContext && memo.step === step && memo.key === key) return memo.lines;
        const lines = frontierPolicy.continuousSubdivisionInk(ended, now, evidence, guides, keep, cut, tolerance);
        continuityFrontierMemo = { region, context: guideContext, step, key, lines };
        return lines;
      }
      function presentNow() {
        const fc = shownFC, day = drawnDay, my = shownSeq;
        if (!isDrawn(fc, day, my)) return;
        try {
          const was = presentOn();
          if (!ensure()) return;
          if (sentFC !== fc) { handoff(my); return; }
          const C = GE().coords, L = GE().layers;
          let evidence = frontierEvidence(fc, day, my);
          let tz = 22; try { tz = Math.floor(GE().camera.getZoom()); } catch (_) {}
          if (GE().camera?.getZoom?.() < cfg.minZ) return;
          const shown = (fs) => (fs || []).filter((f) => f._z == null || f._z <= tz);
          // The equatorial 1024-unit overview tile grid gives the largest quantisation
          // displacement at this zoom. The historical record's error is separate.
          const tolerance = Math.min(0.65, 40075 / (1024 * 2 ** Math.max(0, tz)));
          const newGuides = readGuides(day, evidence, shown, tolerance);
          if (newGuides) evidence = frontierEvidence(fc, day, my);
          const reviseGap = frontierDirty || newGuides; frontierDirty = false;
          if (!cfg.now) {
            const pieces = evidence && vtF && guideContext?.native.length
              ? ownPieces(shown(C.querySourceFeatures(VT_SRC, { sourceLayer: VT_LAYER, filter: vtF }))) : [];
            const { ids, remainder } = nativeFrontierInk(pieces, evidence, day, tolerance);
            writeTileRemainder(remainder);
            if (hasTileStyle() && L.has(tileRemainder)) setNativeExclusions(ids, false);
            drawnPresentAt = vtAt;
            if (reviseGap && vtFallback) refreshLines();
            return;
          }
          if (!presentStyle) {
            if (was && isDrawn(fc, day, my)) apply(fc);
            else if (reviseGap) refreshLines();
            return;
          }
          const lv = ['all', ['>=', ['get', 'admin_level'], cfg.lo], ['<=', ['get', 'admin_level'], cfg.hi], ['!=', ['get', 'maritime'], 1]];
          const r = readPresentTiles(), on = !!r, names = readPresentNames(r);
          let now = [], vto = [], sig = '';
          const revision = changes?.revision(shownFC);
          let ids = new Set();
          if (on) {
            const step = pieceKm(), cut = AC.pieces(step);
            /* ⚠ ONLY THE TILES THE MAP IS SHOWING. The source cache also holds deeper tiles from earlier views (and a globe
               keeps several zooms at once); reading those drew a finer «today's line» at a past date than `ref-admin1`
               draws at Now at the same zoom (measured 2026-12-02 over China at z3.6: the z3 tile's 11 lines at Now,
               977 pieces at 2023). A 512 px tile is shown at floor(zoom); nothing deeper is today's line on this screen. */
            /* every tile way in force at the date — the ended ones are drawn below where today's line does not run;
               all of them state that a boundary ran there at the date */
            let ways = vtF ? ownPieces(shown(C.querySourceFeatures(VT_SRC, { sourceLayer: VT_LAYER, filter: vtF }))) : [];
            if (changes) ways = changes.upstreamLines(ways, shownFC);
            now = clipLines(ownPieces(shown(C.querySourceFeatures('ofm', { sourceLayer: 'boundary', filter: lv }))), r.keepModern(AC.linesOf(ways)), cut);
            if (changes) now = changes.lines(now, shownFC, false, true);
            if (cfg.gaps) now = modernFrontierLines(now, fc, day, my);
            const lines = AC.linesOf(now);
            nearModern = AC.nearLines(lines, AC.CONTINUITY_TOL_KM);
            sig = lines.length + ':' + lines.reduce((n, l) => n + l.length, 0);
            const ended = ways.filter(f => f.properties && f.properties.end_decdate != null);
            vto = continuityFrontierInk(ended, now, evidence, r, day, step, tolerance);
            if (changes) vto = changes.lines(vto, shownFC);
          } else {
            nearModern = null;
            /* The native layer paints ended ways. Transfer only ways that a
               survey or a corroborated frontier cuts, with their remaining tile pieces. */
            const ways = vtF ? shown(C.querySourceFeatures(VT_SRC, { sourceLayer: VT_LAYER, filter: vtF })) : [];
            const open = ways.filter(f => f.properties?.end_decdate == null);
            const ended = ways.filter(f => f.properties?.end_decdate != null);
            const reviewed = changes?.inView(shownFC, GE().camera?.getBounds?.())
              ? new Set(ended.filter(f => changes.touches(f.geometry, shownFC, f.properties)).map(f => f.properties?.osm_id).filter(id => id != null))
              : new Set();
            const affectedByFrontier = guideContext?.native.length
              ? ownPieces(ended.filter(f => !reviewed.has(f.properties?.osm_id))) : [];
            const native = nativeFrontierInk(affectedByFrontier, evidence, day, tolerance);
            const affected = ownPieces(ended.filter(f => reviewed.has(f.properties?.osm_id)));
            vto = ownPieces(open).concat(affected);
            if (changes) vto = changes.lines(changes.upstreamLines(vto, shownFC), shownFC);
            ids = new Set([...reviewed, ...native.ids]);
            if (evidence) vto = frontierPolicy.alignedTileInk(vto, evidence, guideContext?.native || [], tolerance);
            vto = vto.concat(native.remainder);
          }
          /* ⚠ ONLY WHAT CHANGED IS HANDED TO THE MAP. This runs on every `idle`; handing the same lines back re-tiles the
             source, the map renders, goes idle, and asks again — a loop that held the page in CI (tests/r530.spec.js,
             2026-12-03). The same lines are «already there», not work to redo (.agents/rules/one-pass-or-a-reason.md). */
          const nowKey = shapeKey(now);
          const linesMoved = sig !== nearSig || (nowKey !== _nowKey && (reviseGap || frontierPolicy?.isSharedFrontierDay(day)));
          if (nowKey !== _nowKey) { _nowKey = nowKey; L.setSourceData(cfg.now.nowSrc, { type: 'FeatureCollection', features: now }); }
          writeTileRemainder(vto);
          if (hasTileStyle() && L.has(tileRemainder)) setNativeExclusions(ids, on);
          drawnPresentAt = vtAt;
          const namesMoved = names.join(',') !== presentNames.join(',');
          presentNames = names;
          nearSig = sig;
          if (was !== on) { try { L.setSourceData(cfg.src, labelsFor(shownFC)); } catch (_) {} }
          if (reviseGap && vtFallback) refreshLines();
          else if (cfg.gaps && (was !== on || linesMoved || reviseGap || revision !== changes?.revision(shownFC))) refreshGap(fc, day, my);
          if (namesMoved || was !== on) _applyNow();
        } catch (_) {}
      }
      function writeTileRemainder(lines) {
        const key = shapeKey(lines, true);
        if (key === _vtoKey || !GE().layers.hasSource(tileRemainderSrc)) return;
        writeSource(tileRemainderSrc, { type: 'FeatureCollection', features: lines });
        _vtoKey = key;
      }
      function schedulePresent() { clearTimeout(_presT); _presT = setTimeout(presentNow, 60); }
      /* (hist-border-same-look) a boundary two units share is cut from both of their rings; strike it once,
         as `ref-admin1` does at Now (js/border-coast.js `strokedOnce`, which says what doubling looked like) */
      function onceEach(lfc) { try { return BC().strokedOnce(lfc); } catch (_) { return lfc; } }

      /* Give the first tiles their ordinary loading interval. After that, each
         boundary interval stays in the bundle until its own replacement is
         drawn. Receipts are from the active date, camera and administrative tier. */
      let vtState = 'unknown', vtAt = null, vtSince = 0, vtFallback = false;
      let tileEvidence = null, drawnPresentAt = null, sentProof = null;

      function viewKey() {
        const bounds = GE().camera?.getBounds?.();
        return JSON.stringify([_zoom(), bounds?.toArray?.() || bounds]);
      }
      const activeTileEvidence = () => tileEvidence?.at === vtAt && tileEvidence.view === viewKey() ? tileEvidence : null;
      const toleranceOf = fc => {
        const d = dataFor(fc);
        // The bundle's simplification tolerance is in degrees. Use the largest local
        // degrees-to-km scale for its error envelope; the line matcher still trims endpoints.
        return Math.min(PRESENT_EPS_KM, Math.max(0.0001, d?.precision?.targetTolerance || d?.tolerance || 0) * 111.32);
      };
      function projectOn(nearest, point, tolerance) {
        const cos = Math.cos(point[1] * Math.PI / 180);
        const kx = 111.32 * cos;
        // Search only as far as the accepted projection. Allow for the index's
        // clamped longitude metric near the poles and rounding of kilometre scales.
        const search = Math.min(PRESENT_EPS_KM, tolerance * Math.max(1.01, 0.05 / cos));
        let best = null, distance = tolerance;
        nearest(point[0], point[1], (x, y) => {
          const test = Math.hypot((x - point[0]) * kx, (y - point[1]) * 110.57);
          if (test > distance) return false;
          distance = test;
          best = [x, y];
          return true;
        }, search);
        return best;
      }
      function coveredInterval(nearest, a, b, tolerance) {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        if (Math.abs(dx) > 180) return false;
        const at = t => projectOn(nearest, [a[0] + dx * t, a[1] + dy * t], tolerance);
        const start = at(0.25), end = at(0.75);
        if (!start || !end || !at(0.5)) return false;
        // A perpendicular crossing can be close, but its projections don't
        // progress along the bundle stroke in the same direction.
        const sx = Math.cos((a[1] + b[1]) * Math.PI / 360) ** 2;
        return (end[0] - start[0]) * dx * sx + (end[1] - start[1]) * dy >= (dx * dx * sx + dy * dy) / 4;
      }
      function remainingLines(lines, fc) {
        const evidence = activeTileEvidence();
        if (!evidence?.byLevel.size && !evidence?.modern) return lines;
        const features = [], tolerance = toleranceOf(fc);
        const replaced = new Map();
        for (const f of lines.features) {
          const historic = evidence.byLevel.get(Number(f.properties?._lvl));
          const candidates = [historic, evidence.modern].filter(Boolean);
          const near = candidates.filter(index => {
            const paths = f.geometry?.type === 'LineString' ? [f.geometry.coordinates] : f.geometry?.coordinates || [];
            return paths.some(line => line.some((p, i) => i && index.mayCover(line[i - 1], p)));
          });
          if (!near.length) { features.push(f); continue; }
          const cuts = (a, b) => near.flatMap(index => index.mayCover(a,b) ? index.breaks(a,b) : []);
          const keep = (_x, _y, _p, a, b) => {
            if (near.includes(historic) && historic.mayCover(a, b) && coveredInterval(historic, a, b, tolerance)) {
              const ix = f.properties?._ix;
              if (!replaced.has(ix)) replaced.set(ix, []);
              replaced.get(ix).push({ geometry: { type: 'LineString', coordinates: [a, b] } });
              return false;
            }
            return !near.includes(evidence.modern) || !evidence.modern.mayCover(a,b) || !coveredInterval(evidence.modern, a, b, tolerance);
          };
          features.push(...clipLines([f], keep, cuts));
        }
        evidence.unitReplacements = { fc, replaced };
        return { ...lines, features };
      }
      function tilesAt(f, point, fc) {
        if (!active || !current(shownSeq) || fc !== shownFC || !point) return 'unknown';
        const coordinates = Array.isArray(point) ? point : [point.lng, point.lat];
        if (!coordinates.every(Number.isFinite)) return 'unknown';
        const unit = activeTileEvidence()?.unitReplacements;
        const replaced = unit?.fc === fc && unit.replaced.get(f.properties?._ix);
        return replaced?.length && projectOn(detailedLineCoverage(replaced), coordinates, toleranceOf(fc)) ? 'live' : vtFallback ? 'absent' : 'unknown';
      }
      /* (meiji-lunisolar-dates) the reviewed days for lines upstream misdated — the tier's own `lines`
         (scripts/histadmin/calendar.mjs). They arrive with the bundle, after the first aim; the aim is
         taken again once they do (see go()). */
      let vtRev = null;
      /* ⚠ MEASURED, NOT GUESSED: on this machine a cold z5 view over Germany has the first OHM tile
         painting 0.9-2.1 s after the clock moves. Six seconds is that with room for a slow link;
         below the round trip it would declare failure on a page that was merely loading, and far
         above it a genuinely offline reader waits with no line at all. EXPIRES if the tile host's
         latency changes character — the symptom is a coarse line that appears and then swaps. */
      const GRACE_MS = 6000;
      /* The visible native layer asks the renderer to load OHM tiles at the camera. When the
         clipped layer owns the stroke, reject native features using its filter so the source
         stays active while panning and after toggling boundaries back on. */
      const nativeVt = (f, clipped = presentOn()) => !cfg.now ? f
        : ['all', f, clipped ? ['literal', false] : ['has', 'end_decdate']];
      let _aimWait = false, aimDate = null;
      function vtAim(y, m, dd) {
        try {
          aimDate = [y, m, dd];
          const t = _dec(y, m, dd);
          /* ⚠ THE AIM IS KEPT EVEN WHEN THE LAYER CANNOT BE MADE YET. MEASURED 2026-11-16: a page opened on a
             share link at 1950 (`tt=1950-06-15`) asked here while the style was still loading; `ensure()` said no,
             the date was dropped, and the layer was later made by `apply()` with ensure()'s own default —
             1900-07-01 — so the tile line drew 1900's boundaries under a 1950 clock until the reader moved the
             clock. `ensure()` now makes the layer with the aim held here. */
          if (vtAt !== t || !vtF) { vtF = _vtFilter(cfg.lo, cfg.hi, t, vtRev); }
          if (!ensure()) {
            /* one wait per aim — if the layer still cannot be made once the style can draw, the next clock move asks again */
            if (!_aimWait && !_imCanDraw()) { _aimWait = true; whenStyleReady().then(() => { _aimWait = false; if (current(seq) && aimDate && _imCanDraw()) { vtAt = null; vtAim(...aimDate); } }, () => { _aimWait = false; }); }
            return;
          }
          if (!hasTileStyle()) { vtAt = null; vtState = 'absent'; vtFallback = true; tileEvidence = null; return; }
          if (vtAt === t) return;
          vtAt = null;
          nativeClipped = drawnPresentAt === t && presentOn();
          setRankedFilter(cfg.vtLine, nativeVt(vtF, nativeClipped));
          writeTileRemainder([]);
          vtAt = t; if (!vtSince) vtSince = Date.now();
          vtState = vtFallback ? 'absent' : 'unknown';
          tileEvidence = null;
          excludedWays = '';
          // The renderer must be able to load and paint this layer before
          // rendered evidence or the independent label and fallback bundle arrives.
          _applyNow();
          schedulePresent();
          vtPoll();
        } catch (_) {}
      }
      /* Idle alone missed the first tile arrival in tests/r530.spec.js. Observe
         while the reader is travelling, including after the first successful arrival. */
      let _pollT = 0;
      function vtPoll() {
        clearTimeout(_pollT);
        if (!active) return;
        /* Idle normally observes a changed tile composition. The bounded poll also
           covers arrivals and losses that do not send a new idle event. */
        _pollT = setTimeout(() => { _pollT = 0; if (!active) return; vtProbe(); vtPoll(); },
                            vtFallback ? 3000 : 400);
      }
      /* Source-cache features cannot certify a stroke. Read the rendered
         layers and recheck the current day before they can remove anything. */
      function vtProbe() {
        try {
          if (vtAt == null || !GE().layers.has(cfg.vtLine)) return vtState;
          const at = vtAt, view = viewKey(), layers = lineIds(cfg.vtLine);
          if (drawnPresentAt === at) for (const id of [tileRemainder, cfg.now?.nowLine]) {
            if (id && GE().layers.has(id)) layers.push(...lineIds(id));
          }
          const rows = GE().coords.queryRenderedFeatures(undefined, { layers }) || [];
          const modernLayers = cfg.now ? new Set(lineIds(cfg.now.nowLine)) : new Set();
          const historical = rows.filter(f => !modernLayers.has(f.layer?.id) && HS().inForce(f.properties, cfg.lo, cfg.hi, at, vtRev));
          const modern = rows.filter(f => modernLayers.has(f.layer?.id));
          const group = new Map();
          for (const f of historical) {
            const level = Number(f.properties?.admin_level);
            if (!group.has(level)) group.set(level, []);
            group.get(level).push(f);
          }
          const key = JSON.stringify([at, shapeKey(modern), [...group].map(([level, f]) => [level, shapeKey(f)])]);
          if (at !== vtAt || view !== viewKey()) return vtState;
          if (tileEvidence?.key !== key) {
            const byLevel = new Map();
            for (const [level, rows] of group) {
              const pieces = ownPieces(rows);
              if (pieces.length) byLevel.set(level, detailedLineCoverage(pieces));
            }
            const present = ownPieces(modern);
            tileEvidence = { at, view, key, byLevel, modern: present.length ? detailedLineCoverage(present) : null };
          } else tileEvidence.view = view;
          const settled = !vtFallback && vtSince && Date.now() - vtSince > GRACE_MS && shownFC?.features?.length;
          if (settled) vtFallback = true;
          const was = vtState;
          vtState = tileEvidence.byLevel.size ? 'live' : vtFallback ? 'absent' : 'unknown';
          if (vtFallback && (sentProof !== key || settled) && current(shownSeq) && sentFC === shownFC) {
            writeSource(cfg.lnSrc, linesFor(shownFC));
            sentProof = key;
          }
          if (settled || vtState !== was) _applyNow();
        } catch (_) {}
        return vtState;
      }

      // All supplies for a display level use the same paint.
      function ensure(labelData, key = null) {
        try {
          if (!_imCanDraw()) return false;
          if (sentFC && !hasStyle(false)) sentFC = null;   /* any replacement source starts empty */
          if (!GE().layers.hasSource(cfg.src)) {
            GE().layers.addSource(cfg.src, { type: 'geojson', data: labelData || EMPTY(), attribution: 'OpenHistoricalMap (CC0)' });
            labelSourceKey = key;
          }
          if (!GE().layers.hasSource(cfg.lnSrc)) GE().layers.addSource(cfg.lnSrc, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'OpenHistoricalMap (CC0)' });
          if (cfg.gaps && !GE().layers.hasSource(cfg.gapSrc)) GE().layers.addSource(cfg.gapSrc, { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: gapAttrFor(cfg.gaps, _D) });
          /* below the labels, and below the era COUNTRY line, so a national border always
             reads on top of a provincial one — the order `ref-admin1`/`borders-only-line`
             already have at Now. */
          const before = ['imtb-lbl', 'ofm-admin1', 'ofm-country', 'ofm-city'].find(id => { try { return !!GE().layers.has(id); } catch (_) { return false; } });
          const PAINT = ADMIN_PAINT(cfg.displayLevel);
          if (!GE().layers.has(cfg.line)) addRankedLine(Object.assign({
            id: cfg.line, type: 'line', source: cfg.lnSrc,
            layout: { visibility: 'none', 'line-join': 'round' },
            paint: PAINT
          }, cfg.minZ ? { minzoom: cfg.minZ } : {}), before);
          /* (#R604) the same line, at upstream's own resolution and for every century it holds.
             Identical paint to the bundle fallback above on purpose: which SOURCE answered must
             never be visible as a change of style — #R212's rule applied to the supply, not to the
             clock. It is added AFTER the fallback so it draws on top of it in the rare frame where
             both are briefly visible. */
          try { if (ensureVTSource() && !GE().layers.has(cfg.vtLine)) addRankedLine(Object.assign({
            id: cfg.vtLine, type: 'line', source: VT_SRC, 'source-layer': VT_LAYER,
            filter: nativeVt(vtF || _vtFilter(cfg.lo, cfg.hi, _dec(1900, 7, 1))),
            layout: { visibility: 'none', 'line-join': 'round' },
            paint: PAINT
          }, cfg.minZ ? { minzoom: cfg.minZ } : {}), before, true); } catch (_) {}
          // Shared country geometry still needs its dated tile evidence when the
          // subdivision switch is off. This source user never paints a line.
          if (cfg.gaps && ensureVTSource() && !GE().layers.has(FRONTIER_TILES)) GE().layers.add({
            id: FRONTIER_TILES, type: 'line', source: VT_SRC, 'source-layer': VT_LAYER,
            filter: ['literal', false], layout: { visibility: 'none' },
          }, before);
          if (!cfg.now && ensureVTSource()) {
            const L = GE().layers;
            if (!L.hasSource(tileRemainderSrc)) {
              L.addSource(tileRemainderSrc, { type: 'geojson', data: EMPTY(), attribution: VT_ATTR });
              _vtoKey = null;
            }
            if (!L.has(tileRemainder)) addRankedLine({
              id: tileRemainder, type: 'line', source: tileRemainderSrc, minzoom: cfg.minZ,
              layout: { visibility: 'none', 'line-join': 'round' }, paint: PAINT
            }, before, true);
          }
          /* (#R669) …and the same paint again for the units upstream does not hold, so that WHICH
             record answered is never visible as a change of style (#R212 applied to the supply). */
          if (cfg.gaps && !GE().layers.has(cfg.gapLine)) addRankedLine(Object.assign({
            id: cfg.gapLine, type: 'line', source: cfg.gapSrc,
            layout: { visibility: 'none', 'line-join': 'round' },
            paint: PAINT
          }, cfg.minZ ? { minzoom: cfg.minZ } : {}), before);
          /* (hist-modern-admin) today's line where the date's units are today's, and the tiles' open-ended lines
             where they are not — the same paint once more (it is `ref-admin1`'s / `ref-admin2`'s, see PAINT) */
          if (cfg.now) try {
            if (!GE().layers.hasSource(cfg.now.nowSrc) || !GE().layers.hasSource(cfg.now.vtoSrc)) { _nowKey = _vtoKey = null; }   /* a new source is empty */
            if (!GE().layers.hasSource(cfg.now.nowSrc)) GE().layers.addSource(cfg.now.nowSrc, { type: 'geojson', data: EMPTY(), attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' });
            if (!GE().layers.hasSource(cfg.now.vtoSrc)) GE().layers.addSource(cfg.now.vtoSrc, { type: 'geojson', data: EMPTY(), attribution: VT_ATTR });
            for (const [id, src] of [[cfg.now.nowLine, cfg.now.nowSrc], [cfg.now.vtoLine, cfg.now.vtoSrc]]) if (!GE().layers.has(id)) {
              const spec = Object.assign({ id, type: 'line', source: src,
                layout: { visibility: 'none', 'line-join': 'round' }, paint: PAINT
              }, cfg.minZ ? { minzoom: cfg.minZ } : {});
              addRankedLine(spec, before, true);
            }
            const L = GE().layers;
            presentStyle = L.hasSource(cfg.now.nowSrc) && L.hasSource(cfg.now.vtoSrc) && L.has(cfg.now.nowLine) && L.has(cfg.now.vtoLine);
          } catch (_) { presentStyle = false; }
          /* the era unit's NAME, in the style `ofm-admin1` uses for the present-day one —
             same zoom window, same size ladder, same colour-of-its-own-boundary (#R252),
             same dark halo on both basemaps.
             ⚠ readerFont(), not a name-key test: `placeFont()` decides the face by looking
             for `name:ja` ON THE FEATURE, and an era feature carries none — the localized
             name is already baked into `NAME` above, which is exactly the case readerFont()
             exists for (js/time-borders.js `_ERAFONT`, #R309). */
          const FONT = readerFont();
          const sizes = [1, 2, 3].map(level => window.IntMapLabelScale.admin(level));
          const SIZE = sizes[0].slice(0, 3);
          const byTier = values => ['match', labelDisplay, 1, values[0], 2, values[1], values[2]];
          for (let i = 3; i < sizes[0].length; i += 2) {
            SIZE.push(sizes[0][i], byTier(sizes.map(size => size[i + 1])));
          }
          const labelColor = byTier([1, 2, 3].map(level => ADMIN_PAINT(level)['line-color']));
          const useLabels = !labelsOutdated();
          if (useLabels && !GE().layers.has(cfg.lbl)) {
            GE().layers.add({
              id: cfg.lbl, type: 'symbol', source: cfg.src, minzoom: cfg.minZ ? cfg.minZ + 1 : 4,
              filter: ['>=', ['zoom'], byTier([4, 7, 9])],
              layout: {
                visibility: 'none', 'symbol-placement': 'point', 'text-field': ['coalesce', ['get', 'NAME'], ['get', 'name'], ''],
                'text-font': FONT, 'text-size': SIZE, 'text-letter-spacing': 0.06, 'text-max-width': 8,
                'text-padding': 4, 'text-optional': true,
                /* (#R711) Computed polygon anchors need placement alternatives just as era
                   country anchors do. Keep collision detection; move the one name aside. */
                'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'],
                'text-radial-offset': 0.65, 'text-justify': 'auto',
                /* (#R707) …and with `text-optional` the loser of a collision disappears without a
                   word, so the order the placer tries them in is a decision about what the reader
                   sees. `sortKeyOf` above is that decision; 0 is «one square kilometre», i.e. the
                   bottom, for a feature that somehow arrived without a measured area. */
                'symbol-sort-key': ['coalesce', ['get', SORT_PROP], 0]
              },
              paint: { 'text-color': labelColor, 'text-halo-color': 'rgba(0,0,0,0.9)', 'text-halo-width': window.IntMapLabelScale.halo(1.5), 'text-opacity': cfg.displayLevel === 1 ? 1 : 0.8 }
            });
            fitLabelNames();
          }
          /* ⚠ THE CLICK IS NOT WIRED HERE. An era province name is a place label like any other, and
             js/map-ui.js is the ONE place that decides what a place label does when it is tapped —
             #R201 put `ofm-admin1` into all four of its lists after 「クリック可能ではない！ほかの地名
             ラベルと違う挙動にするな！」, and a second owner in this file would be the same defect
             wearing a different name. Both era label layers join that list instead, so travelling
             does not turn a working label into a dead one for the years it is on screen. */
          return hasStyle(useLabels);
        } catch (_) { return false; }
      }

      function labelsOutdated() {
        return labelSourceKey != null && lastWhen != null && keyFor(_D, ...partsOfDay(lastWhen)) !== labelSourceKey;
      }
      function retireLabelLayer() {
        const L = GE().layers;
        // Existing symbol tiles may still be queryable after a visibility write.
        // Retiring the layer immediately also withdraws its old hit targets.
        try { if (L.has(cfg.lbl)) L.remove(cfg.lbl); } catch (_) {}
        if (!L.has(cfg.lbl)) return true;
        try { if (L.getLayout?.(cfg.lbl, 'visibility') !== 'none') L.setLayout(cfg.lbl, 'visibility', 'none'); } catch (_) {}
        return false;
      }
      function handoffLabels(my, data, key) {
        if (labelSourceKey != null && key !== labelSourceKey) {
          // A same-source GeoJSON update keeps the previous symbol tiles until replacements
          // arrive. A fresh source has no tiles for the previous epoch, even mid-load.
          const L = GE().layers;
          if (!retireLabelLayer() || !current(my)) return false;
          L.removeSource(cfg.src);
          if (L.hasSource(cfg.src)) return false;
          return current(my) && ensure(data, key);
        }
        writeSource(cfg.src, data);
        labelSourceKey = key;
        return true;
      }

      /* (chronos-prefetch) this tier's receipt: the instant whose units it has just handed the map (js/chronos.js `drawn`) */
      function _declare() { try { IntMapTime.drawn('subdivisions:' + cfg.key, shownWhen); } catch (_) {} }
      /* The epoch collection and its renderer hand-off are separate. A style may still be
         loading after a successful read, or a source write may fail after the layer exists. */
      function handoff(my, retries = 2) {
        if (handingOff || !current(my) || my !== shownSeq || !shownFC) return;
        handingOff = true;
        try {
          if (_imCanDraw() && (hasStyle() || ensure())) {
            if (!hasTileStyle()) { vtState = 'absent'; vtFallback = true; }
            else if (vtAt == null && aimDate) vtAim(...aimDate);
            const fc = shownFC, sent = sentFC === fc;
            const day = frontierDay(shownWhen);
            const newDate = declaredSeq !== my;
            if (!sent) {
              if (cfg.now) presentNames = readPresentNames(readPresentTiles());
              if (!handoffLabels(my, labelsFor(fc), shownKey) || !current(my)) throw new Error('historical subdivision labels could not be handed off');
            }
            if (!sent || newDate) {
              writeSource(cfg.lnSrc, linesFor(fc));
              sentProof = activeTileEvidence()?.key ?? null;
            }
            // A reused epoch can enter or leave a review, including a return to the
            // same rendered day after another request superseded its pending evidence.
            const revisitsFrontier = declaredSeq !== my && day !== drawnDay;
            if (sent && revisitsFrontier && vtState === 'absent') writeSource(cfg.lnSrc, linesFor(fc));
            if (!sent || revisitsFrontier) _setGap(fc, day, my);
            if (current(my) && hasStyle() && _applyNow(cfg) && current(my) && hasStyle()) {
              if (day !== drawnDay) frontierDirty = false;
              if (sent && revisitsFrontier) frontierDirty = true;
              sentFC = fc; drawnDay = day;
              clearTimeout(drawRetry); drawRetry = 0;
              if (newDate) { declaredSeq = my; _declare(); }
              if (!sent || revisitsFrontier) schedulePresent();
              if (!sent || newDate) { try { cfg.onApply?.(fc); } catch (_) {} }
              return;
            }
          }
        } catch (_) {} finally { handingOff = false; }
        if (!current(my)) return;
        sentFC = null;
        if (!_imCanDraw() && !waitingForStyle) {
          waitingForStyle = true;
          whenStyleReady().then(() => {
            waitingForStyle = false;
            if (current(shownSeq) && sentFC !== shownFC && _imCanDraw()) handoff(shownSeq);
          }, () => { waitingForStyle = false; });
        }
        /* After an observed write failure a ready promise may already resolve. Defer two
           coalesced attempts across style transitions without spinning on that promise. */
        if (retries && !drawRetry && _imCanDraw()) drawRetry = setTimeout(() => {
          drawRetry = 0;
          handoff(my, retries - 1);
        }, STYLE_RETRY_MS);
      }
      function apply(fc) {
        shownFC = fc; sentFC = null;
        handoff(shownSeq);
      }

      /* the marks landed after a collection had already been drawn whole: re-derive the lines from
         the collection on screen. The identities did not change, so the polygons are left alone. */
      function refreshLines() {
        // Marks and detail can change the line without changing the feature or its epoch.
        eraKept = new WeakMap();
        baseStroke = null;
        try { if (shownFC && GE().layers.hasSource(cfg.lnSrc)) GE().layers.setSourceData(cfg.lnSrc, linesFor(shownFC)); } catch (_) {}
        if (cfg.gaps) refreshGap(shownFC, drawnDay, shownSeq);
      }

      function clear() {
        active = false; seq++; shownKey = null; shownFC = null; sentFC = null; shownWhen = null; drawnDay = null; vtSince = 0; vtAt = null; aimDate = null; presentStyle = false;
        vtState = 'unknown'; vtFallback = false; tileEvidence = null; drawnPresentAt = null; sentProof = null; baseStroke = null;
        clearTimeout(readRetry); readRetry = 0;
        clearTimeout(continuityRetry); continuityRetry = 0;
        clearTimeout(drawRetry); drawRetry = 0;
        clearTimeout(_pollT); _pollT = 0;
        clearTimeout(_presT); _presT = 0; presentNames = []; region = null; regionFC = null;
        frontierDirty = false; modernFrontierMemo = guideContext = nativeFrontierMemo = null;
        if (!cfg.now) { try { writeTileRemainder([]); } catch (_) {} }
        if (labelSourceKey != null) retireLabelLayer();
        if (cfg.now) { _nowKey = _vtoKey = null; }
        if (cfg.now) for (const s of [cfg.now.nowSrc, cfg.now.vtoSrc]) { try { if (GE().layers.hasSource(s)) GE().layers.setSourceData(s, EMPTY()); } catch (_) {} }
        try { GE().layers.setSourceData(cfg.src, { type: 'FeatureCollection', features: [] }); } catch (_) {}
        try { GE().layers.setSourceData(cfg.lnSrc, { type: 'FeatureCollection', features: [] }); } catch (_) {}
        try { if (cfg.gaps && GE().layers.hasSource(cfg.gapSrc)) GE().layers.setSourceData(cfg.gapSrc, { type: 'FeatureCollection', features: [] }); } catch (_) {}
        try { [cfg.line, cfg.vtLine, tileRemainder, cfg.now?.nowLine, cfg.gapLine, cfg.lbl].filter(Boolean).flatMap(lineIds)
          .forEach(id => { if (GE().layers.has(id)) GE().layers.setLayout(id, 'visibility', 'none'); }); } catch (_) {}
      }

      function keyFor(d, y, m, day) {
        let key;
        try { key = 'a' + epoch(d, y, m, day); } catch (_) { key = 'a' + y; }
        return cfg.gaps && !changes ? key + '-unreviewed' : key;
      }
      async function queryCollection(y, m, day, sources) {
        const source = { id: cfg.key, file: cfg.file, kind: 'shapes' };
        const [d] = await Promise.all([load(), loadChanges()]);
        if (!d) {
          sources.push({ ...source, status: 'unavailable', reason: 'unreadable' });
          return null;
        }
        const key = keyFor(d, y, m, day);
        const observed = observeBoundarySource(sources, source, cache.get(key) || fcAt(d, y, m, day));
        const fc = await observed.catch(() => null);
        if (fc) cache.set(key, fc);
        for (const [i, gap] of (cfg.gaps || []).entries()) {
          const read = !!fc && !!d.gapPools?.[i];
          sources.push({ id: gap.set, file: gap.file, kind: 'shapes', status: read ? 'read' : 'unavailable', ...(read ? {} : { reason: 'unreadable' }) });
        }
        return fc;
      }

      function retryRead(my, when) {
        if (!current(my)) return;
        readRetry = setTimeout(() => { readRetry = 0; if (current(my)) go(when); }, 4000);
      }
      async function go(when) {
        active = true; wantedWhen = when; const my = ++seq;
        clearTimeout(readRetry); readRetry = 0;
        clearTimeout(continuityRetry); continuityRetry = 0;
        clearTimeout(drawRetry); drawRetry = 0;
        const [y, m, dd] = partsOfDay(when);
        const stamp = when instanceof Date && !isNaN(when.getTime()) ? when : new Date(y, 6, 1, 12, 0, 0);
        prepareFrontierPolicy();
        /* ══ (#R604) THE TILE LINE IS AIMED BEFORE THE BUNDLE IS EVEN ASKED FOR ══════════════════
           The date the reader chose is known synchronously; the 10 MB bundle is not, and on a cold
           page it is seconds away (the window #R530 measured as modern provinces painted over 1900).
           A `setFilter` on a source the map already has costs nothing and needs nothing, so the era
           boundary is on screen while the label half is still downloading. */
        vtAim(y, m, dd);
        /* (deep-tier-reds) …and THEN this instant's country borders go first: the subdivisions are loaded and built
           once js/time-borders.js has handed its collection to the map (or has nothing to draw). Started together, the
           subdivisions' records, their collection and MapLibre's copy of it held the borders back by 10–20 s under a
           3× CPU throttle (measured; the note above `settled` in js/time-borders.js has the numbers). The tile
           line aimed above is not held — it is the map's own tiles, filtered, and it costs nothing here. */
        try { const TB = eraBorders(); if (TB && typeof TB.settled === 'function') await TB.settled(); } catch (_) {}
        if (!current(my)) return;
        /* ══ (chronos-prefetch) …AND THIS INSTANT'S UNITS ARE READ THE MOMENT THE BORDERS ARE HANDED OVER ══════════
           MEASURED 2026-11-16 (scripts/chronos-latency.mjs, built site, desktop GPU): the next line's `await` of two
           promises that had ALREADY resolved returned ~0.4 s later, because MapLibre's ingestion of the borders this
           turn just handed it was queued first and runs on this thread; only then did `fcAt` ask the history thread
           for the instant's units — and the Range reads and the parse ran after it, in series. Reading them is the
           other thread's and the network's work, so it is started here and runs while this thread is busy: `warm`
           reads into the thread exactly the chunks `fcAt`'s question below will read, answers nothing and puts
           nothing on the page, so what is drawn is decided by that question as before. Still after the borders,
           as the order above requires. */
        try { if (_H && keyFor(_D, y, m, dd) !== shownKey) _H.warm(_ymd(y, m, dd), 'exclusive'); } catch (_) {}
        const d = (await Promise.all([load(), BC() ? BC().load() : null, loadChanges(), loadHierarchy()]))[0];   /* (#R564) the marks settle before the first collection is built, so nothing is cached unmarked */
        if (!current(my)) return;
        if (!d) { retryRead(my, when); return; }
        if (d.lines && vtRev !== d.lines) { vtRev = d.lines; vtAt = null; vtAim(y, m, dd); }
        const key = keyFor(d, y, m, dd);
        const day = _ymd(y, m, dd);
        const sameDayUpper = upperDrawnOn(day);
        if (shownKey === key) {
          const territories = cfg.displayLevel === 1 ? shownFC : sameDayUpper;
          const preparing = cfg.displayLevel < 3 && hierarchy?.prepareHistoricalDisplayGeometry(countriesDrawnOn(day), day, territories);
          if (preparing) await preparing;
          if (!current(my)) return;
          if (setDisplayRules(day, territories)) sentFC = null;
          shownSeq = my; shownWhen = stamp;
          readContinuity(shownFC, _ymd(y, m, dd), d);
          handoff(my);
          if (cfg.displayLevel === 1) T2.matchUpperDay(day, shownFC);
          return;
        }
        let fc = cache.get(key);
        if (!fc) {
          try {
            fc = await fcAt(d, y, m, dd, e => {
              if (e?.reason === 'timeout' || e?.reason === 'network' || e?.reason === 'worker' || (e?.reason === 'http' && e.status >= 500)) retryRead(my, when);
            });
            cache.set(key, fc);
          } catch (_) { return; }
          if (!current(my)) return;
        }
        const territories = cfg.displayLevel === 1 ? fc : sameDayUpper;
        const preparing = cfg.displayLevel < 3 && hierarchy?.prepareHistoricalDisplayGeometry(countriesDrawnOn(day), day, territories);
        if (preparing) await preparing;
        if (!current(my)) return;
        setDisplayRules(day, territories);
        shownKey = key; shownSeq = my; shownWhen = stamp;
        apply(fc);
        if (cfg.displayLevel === 1) T2.matchUpperDay(day, fc);
        // The existing boundary collection can draw while the continuity evidence is read.
        readContinuity(fc, _ymd(y, m, dd), d);
      }

      async function relocalize() {
        try {
          if (!current(shownSeq) || shownKey == null || !_D) return;
          const w = shownWhen, key = shownKey, my = seq; if (!w) return;
          const fc = await fcAt(_D, w.getFullYear(), w.getMonth() + 1, w.getDate());
          if (!current(my) || shownKey !== key) return;   /* the reader moved on while it was asked */
          cache.set(key, fc); apply(fc);
          readContinuity(fc, _ymd(...partsOfDay(w)), _D);
        } catch (_) {}
      }

      const needsStyle = () => !handingOff && current(shownSeq) && !!shownFC && !drawRetry && (sentFC !== shownFC || !hasStyle());
      function reassert() { if (needsStyle()) handoff(shownSeq); }

      return {
        cfg, tileRemainder, load, go, clear, refreshLines, relocalize, matchUpperDay, reconcileCountryRank, needsStyle, reassert, ensure, vtProbe,
        vtState: () => vtState, vtFallback: () => vtFallback && current(shownSeq), tilesAt,
        frontierWitnesses(day, ways) {
          // Every level uses the same active reconstruction and review.
          if (day !== drawnDay || !shownFC) return null;
          return changes ? changes.frontierWitnesses(ways, shownFC) : { ways, surveyed: [] };
        },
        queryCollection, labelsOutdated, retireLabelLayer, frontierStrokeChanged, lineIds, baseLine,
        schedulePresent, presentNames: () => labelsOutdated() ? [] : presentNames, presentOn,
        presentEvidence: (p, level) => changes?.evidenceOnPresent(shownFC, p, level) || null,
        earlierSurvey: (p) => p && changes?.earlier(shownFC?.adminChangeDay, p.lng, p.lat),
        setActive: v => { active = v; }, isActive: () => active, key: () => shownKey,
        fc: () => shownFC, sent: () => current(declaredSeq) ? sentFC : null, when: () => shownWhen, data: (fc = shownFC) => dataFor(fc),
        geom: ix => { try { return _D ? geomOf(dataFor(shownFC), ix) : null; } catch (_) { return null; } },
        contains
      };

      /* (place-through-time) every row of this tier, of all time — the gap records spliced in included — whose polygon
         holds [lng, lat], asked of the thread that holds every row (js/hist-bundles.js `contains`: exact rings). Each comes
         back as what the row SAYS: its name as this tier writes it (`nameOf`), its span (END EXCLUSIVE), the record's own
         dates for it (the same lookup `fcAt` puts on the feature the popup reads), and which record it is.
         ⚠ An edge is classified, never filled: `stated` (the record gives the date), `derived` (the record says it
         derived it, and how), `unstated` (the record states no date and the row is drawn from a bound nobody stated),
         `undocumented` (the row carries no date entry at all), `open` (the record says it is still in force). */
      async function contains(lng, lat) {
        const [d] = await Promise.all([load(), loadChanges()]);
        if (!d || !_H) { const e = new Error('the ' + cfg.key + ' record could not be read'); e.reason = 'unreadable'; throw e; }
        const v = await _H.contains(lng, lat);
        const dated = new Map(v.dates || []);
        const edge = (x, open) => open ? 'open' : !x ? 'undocumented' : (x.raw ? 'stated' : (x.derived ? 'derived' : 'unstated'));
        const rows = v.rows.map(([i, f]) => {
          const gap = (f[10] == null && f[12] != null && cfg.gaps) ? cfg.gaps[f[12]] : null;
          const gd = (gap && d.gapDates) ? d.gapDates[f[12]] : null;
          const dates = (f[10] != null) ? (dated.get(f[10]) || (d.dates && d.dates[f[10]]) || null) : (gd && f[11] != null ? gd[f[11]] : null);
          const s = _ymd(f[2], f[3], f[4]), e = _ymd(f[5], f[6], f[7]);
          return { tier: cfg.key, file: gap ? gap.file : cfg.file, ix: i, level: f[1],
            record: gap ? { gap: true, derived: !!gap.derived, reconstructed: !!gap.reconstructed, nonCommercial: !!gap.nonCommercial } : { gap: false, derived: false },
            id: Object.assign(f[10] != null ? { relation: f[10] } : { row: f[11] }, dates && dates.wikidata ? { qid: dates.wikidata } : {}),
            name: (f[9] && f[9].en) || f[0] || anyLabel(f[9]), label: nameOf(f), names: f[9] || null, s, e,
            sEdge: edge(dates && dates.start, false), eEdge: edge(dates && dates.end, f[5] >= 9999), dates };
        });
        return changes ? changes.history(rows, lng, lat, IntMapLang.htmlTag(HOST.lang)) : rows;
      }
    }

    const _ymd = (y, m, d) => y * 10000 + m * 100 + d;

    /* the reader's language → the unit's own name in it. OHM carries `name:<code>` for
       the nine; the bare `name` is the local/official one and is the honest fallback —
       a province's endonym is a better answer than a machine transliteration. */
    /* ⚠ INTMAP'S LANGUAGE CODES AND OSM'S `name:*` TAGS ARE NOT THE SAME ALPHABET. IntMap says `jp`
       where OSM says `ja`, and `zh` / `zh-hans` where OSM says `zh-Hant` / `zh-Hans` — so a lookup
       that used HOST.lang directly would miss Japanese, both Chinese scripts, and nothing else, i.e.
       it would look like it worked. The bare `name` is the last rung on purpose: a province's own
       official name is a better answer than no name at all, and better than a transliteration this
       file would have to invent.
       ⚠ (#R695) AND THE CROSSING IS NOT WRITTEN HERE. It was — a three-entry table — and the build
       that WRITES these keys had a nine-entry table of its own, so the bundle's key alphabet was
       stated twice with nothing joining the two. `IntMapLang.htmlTag` is that alphabet (a language's
       row already carries its real tag), and scripts/histadmin/langs.mjs evaluates the same registry
       to key the bundle. A tenth language now needs no edit on either side. */
    function nameOf(f) {
      const nm = f[9] || {};
      let tag = 'en';
      try { tag = IntMapLang.htmlTag(HOST.lang) || 'en'; } catch (_) { try { tag = String(HOST.lang || 'en'); } catch (__) {} }
      return nm[tag] || nm.en || f[0] || anyLabel(nm);
    }
    /* (hist-region-cover) a unit the source names only in another language (Turgay Oblast: ru only) kept
       its label off the en/ja map — an erased name. The source's own label is shown rather than none
       (CONSTITUTION.md §7: source labels are carried in every language the source wrote).
       check:histregioncover counts drawn units left without any label. */
    function anyLabel(nm) {
      for (const k in (nm || {})) { const v = nm[k]; if (typeof v === 'string' && v.trim()) return v; }
      return '';
    }

    /* ⚠ (#R604) `lo`/`hi` ARE THE SAME LEVELS THE BUNDLE WAS BUILT FROM, and they are stated here
       rather than inside the filter because the two supplies must answer for the same tier or the
       fallback would be a different map. Levels 1-2 are the COUNTRY border and belong to
       js/time-borders.js; historical bundle coverage determines the available label levels. */
    /* ⚠ (#R719) THE GAP RECORDS ARE A LIST, BECAUSE THERE ARE TWO OF THEM NOW. #R669 spliced
       data/hist-kuni.js into the first tier and wrote the splice for exactly one file — the global,
       the border-coast set key ('hk') and the row's own index were all singular. A second derived
       record (data/hist-admin-fill.js, #R719) would have had to be a whole second mechanism: a
       second source, a second layer, a second count, a second click path. It is a list instead, and
       each entry carries the ONE thing that differs between them — which set of coastline marks
       addresses its rings. */
    /* ⚠ (hist-coverage-depth) …AND THE LIST IS NOT WRITTEN HERE ANY MORE. It lived in this file and a
       regex in scripts/hist-fidelity.mjs held a second copy of it, so a third record would have been
       drawn and not measured, or measured and not drawn (.agents/rules/no-ad-hoc-hardcoding.md §1).
       HIST_ADMIN_GAPS (js/border-coast.js) is the one list; it now names records that are NOT derived as well — the
       national and research atlases scripts/build-hist-admin-surveys.mjs reads, which state their own
       dates — and each entry says which of the two it is (`derived`), because `note()` tells the reader
       which rows IntMap assembled and which a publisher surveyed. Nothing here may assume how many
       there are or which ordinal is which: a row says its record by column 12, and the record says
       what it is by its entry. */
    const GAPS = HIST_ADMIN_GAPS;
    /* (hist-modern-admin) `now` — the tier has a present-day counterpart drawn at Now (`ref-admin1` at levels 3-4,
       `ref-admin2` at 5-6), so where its units are today's, today's line and (first tier) today's names stand in.
       The third tier has no continuity hand-off: a present-day tile alone supplies no historical evidence. */
    const T1 = makeTier({ key: 'a1', file: 'data/hist-admin1.js', global: '__HISTADM1', set: 'ha', lo: 3, hi: 4,
                          gaps: GAPS, gapSrc: 'imta-gap-src', gapLine: 'imta-gap-line', onApply: () => _know.schedule(),
                          src: 'imta-src', lnSrc: 'imta-ln-src', line: 'imta-line', vtLine: 'imta-vt-line', lbl: 'imta-lbl', displayLevel: 1, minZ: 0,
                          now: { nowSrc: 'imta-now-src', nowLine: 'imta-now-line', vtoSrc: 'imta-vto-src', vtoLine: 'imta-vto-line', names: true } });
    const T2 = makeTier({ key: 'a2', file: 'data/hist-admin2.js', global: '__HISTADM2', set: 'ha2', lo: 5, hi: 6,
                          src: 'imta2-src', lnSrc: 'imta2-ln-src', line: 'imta2-line', vtLine: 'imta2-vt-line', lbl: 'imta2-lbl', displayLevel: 2, minZ: DEEP_Z,
                          now: { nowSrc: 'imta2-now-src', nowLine: 'imta2-now-line', vtoSrc: 'imta2-vto-src', vtoLine: 'imta2-vto-line', names: false } });
    const T3 = makeTier({ key: 'a3', file: 'data/hist-admin3.js', global: '__HISTADM3', set: 'ha3', lo: 7, hi: 7,
                          src: 'imta3-src', lnSrc: 'imta3-ln-src', line: 'imta3-line', vtLine: 'imta3-vt-line', lbl: 'imta3-lbl', displayLevel: 3, minZ: DEEP3_Z });
    const TIERS = [T1, T2, T3];

    /* ══ (hist-admin-continuity, 2026-12-02) THE HATCH NOW MARKS ONLY GROUND THE MAP CANNOT ANSWER FOR ══════════
       The paragraphs below describe the hatch as it was — every polity without a unit. Since the subdivisions draw
       today's boundaries wherever a tracking source covers the ground unchanged (js/admin-continuity.js), that ground is
       answered. What remains is ground no source covers at the date, or stated to have begun later, where no unit in
       force at the date says what was there. That ground, per present-day country, is what `compute()` measures. */
    /* ══ ⚠⚠⚠ (hist-coverage) WHAT THE RECORD DOES NOT KNOW, DRAWN WHERE IT DOES NOT KNOW IT ══════════
       「未知を空白や平穏に見せない。」 Measured 2026-10-03: in 1900, 82 of the 150 polities on the map carry
       no first-level unit at all and 29 carry some; in 1500 it is 108 and 30 of 141. A polity with no
       subdivision line looked exactly like a polity that had none — the empty ground read as calm, and
       the only place the map admitted otherwise was `note()`, a tooltip on the layer row.
       ⇒ The ground the record is silent about is HATCHED and NAMED, on the map, at the reader's date:
       a polity with no record carries the hatch over its own outline and «No subdivision record for this
       date»; a polity recorded in part carries it over the uncovered ground and says how much is
       recorded. A polity recorded whole carries nothing.
       The coverage report and npm run check:histfidelity share the grid measure in js/hist-knowledge.js.
       The visible hatch uses the exact remaining surface from js/hist-knowledge-hatch.js.
       ⚠ IT IS LOADED WHEN THE READER TRAVELS, not at boot (a dynamic import), and it runs off the clock's
       critical path: the boundaries and names go up first, this follows, and a result for a date the
       reader has already left is dropped.
       ⚠ ONE SWITCH: the province-border box, like every other line this file draws — a reader who
       switched subdivisions off has said they do not want to read about subdivisions.
       ⚠ (hist-coverage) …AND THE SAME GROUND CLAIMED TWICE IS COUNTED HERE, BY KIND. data/hist-claims.json
       is the first-level pairs scripts/hist-fidelity.mjs measured to share ground, classified by
       js/hist-scale.js `claimKind` (seam · duplicate · contested); the rows of both are in force exactly
       when both are drawn, so the count at the reader's date is the pairs whose two rows are on the map. */
    const _know = (function () {
      const SRC = 'imta-know-src', LSRC = 'imta-know-lbl-src', FILL = 'imta-know-fill', LBL = 'imta-know-lbl', IMG = 'imta-know-hatch';
      let mod = null, seq = 0, timer = 0, sig = null, last = null, published = null, ledger = null, ledgerP = null, img = false, pending = null, landP = null;
      let coastFrame = null, coastShapes = null;
      function coastSnapshot() {
        const borders = eraBorders(), when = borders?.drawnAt?.();
        if (!when || !lastWhen || _ymd(when.y, when.m, when.d) !== _ymd(...partsOfDay(lastWhen))) return null;
        const frame = borders.currentFC();
        if (frame !== coastFrame) {
          coastFrame = frame;
          // The Natural Earth supplements reuse the reference land below.
          // OSM supplements can include smaller islands outside that reference.
          const shapes = (frame?.features || [])
            .filter(f => f.properties?._coastSnap && f.properties._coastSrc === 'osm').map(f => f.geometry);
          if (shapes.length !== (coastShapes?.length || 0) || shapes.some((shape, i) => shape !== coastShapes?.[i]))
            coastShapes = shapes.length ? shapes : null;
        }
        return coastShapes;
      }
      function currentCollection() {
        const fc = T1.sent();
        // The dated rows arrive before continuity evidence. Computing with its lists still
        // undefined turns that intermediate frame into an apparently completed 0% result.
        return active && fc?.newer ? fc : null;
      }
      const measured = fc => !!fc && sig?.[0] === fc && sig[1] === fc.newer && sig[2] === HOST.lang &&
        sig[3] === fc.unknown && sig[4] === coastSnapshot();
      const ready = () => published === lastWhen && measured(currentCollection());
      function declare() {
        published = lastWhen;
        _applyNow();
        IntMapTime.drawn?.('subdivisions:coverage', T1.when());
      }
      const load = () => mod || (mod = Promise.all([
        import('./hist-knowledge-hatch.js'), import('../src/hist-knowledge-worker-client.js'),
      ]).catch(() => { mod = null; return null; }));
      function loadLand() {
        return landP ||= HOST.loadNECountries('10m').then(fc => fc.features, () => { landP = null; return null; });
      }
      function claims() {
        if (ledger) return Promise.resolve(ledger);
        if (ledgerP) return ledgerP;
        /* through the one clock every read of the page goes through (js/fetch-deadline.js, imported from its
           owner) — a read with no end would leave the counts pending */
        const U = 'data/hist-claims.json';
        ledgerP = Promise.resolve().then(() => jsonWithin(U, clockFor(U))).then(j => {
          if (!j || !Array.isArray(j.pairs)) { ledgerP = null; return null; }
          const by = new Map();
          for (const p of j.pairs) { const [kind, a, b] = p; if (!by.has(a)) by.set(a, []); by.get(a).push([kind, b]); }
          return (ledger = by);
        }).catch(() => { ledgerP = null; return null; });
        return ledgerP;
      }
      /* the hatch: thin diagonal strokes in the subdivision line's own colour — the same family as the
         lines it stands in for, so it reads as «this layer has nothing here», never as a new layer */
      function hatch() {
        if (img) return true;
        try { if (GE().scene.hasImage(IMG)) return (img = true); } catch (_) {}
        try {
          /* (hist-hatch-no-readback, 2026-11-21) 「崩壊してます」: on the reader's Edge the no-record ground was a near-black opaque
             block with the stripes faint inside it, while the same page in a clean Chromium drew only the stripes. The old code drew
             the stripes on a <canvas> and read them back with getImageData — a path browsers and privacy extensions are allowed to
             perturb (canvas-fingerprint protection), which turns the transparent pixels into noise. The pixels are now computed
             directly (no canvas, nothing to read back): the same diagonal lines, period S/2 along x+y, 1.1 css px wide, alpha 0.5, in
             ADMIN1_COLOR. NOT VERIFIED on that browser — the cause is the readback by elimination, not by reproduction. */
          const DPR = 2, S = 10 * DPR, half = S / 2, w = 1.1 * DPR;
          const hex = String(ADMIN1_COLOR).replace('#', ''), R = parseInt(hex.slice(0, 2), 16), G = parseInt(hex.slice(2, 4), 16), B = parseInt(hex.slice(4, 6), 16);
          const data = new Uint8Array(S * S * 4);
          for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
            const d = (x + y + 1) % half, dist = Math.min(d, half - d) / Math.SQRT2;   /* distance to the nearest line, in px */
            const cov = Math.max(0, Math.min(1, w / 2 + 0.5 - dist)), i = (y * S + x) * 4;
            if (cov > 0) { data[i] = R; data[i + 1] = G; data[i + 2] = B; data[i + 3] = Math.round(255 * 0.5 * cov); }
          }
          return (img = !!GE().scene.addImage(IMG, { width: S, height: S, data }, { pixelRatio: DPR }));
        } catch (_) { return false; }
      }
      function ensure() {
        try {
          if (!_imCanDraw()) return false;
          if (!GE().layers.hasSource(SRC)) GE().layers.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
          if (!GE().layers.hasSource(LSRC)) GE().layers.addSource(LSRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
          /* under every line — the era country line and the subdivision lines read on top of the hatch */
          const before = ['imtb-line', 'imta-line', 'imta-vt-line', 'imtb-lbl', 'ofm-admin1'].find(id => { try { return !!GE().layers.has(id); } catch (_) { return false; } });
          if (!GE().layers.has(FILL) && hatch()) GE().layers.add({ id: FILL, type: 'fill', source: SRC, layout: { visibility: 'none' },
            paint: { 'fill-pattern': IMG, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.75, 8, 0.45] } }, before);
          const FONT = readerFont();
          if (!GE().layers.has(LBL)) GE().layers.add({ id: LBL, type: 'symbol', source: LSRC, minzoom: 2.5,
            layout: { visibility: 'none', 'text-field': ['get', 'txt'], 'text-font': FONT,
              'text-size': ['interpolate', ['linear'], ['zoom'], 3, 9.5, 7, 11], 'text-max-width': 9, 'text-padding': 6,
              'text-optional': true, 'text-offset': [0, 1.6], 'symbol-sort-key': ['get', 'rank'] },
            paint: { 'text-color': ADMIN1_COLOR, 'text-opacity': 0.85, 'text-halo-color': 'rgba(0,0,0,0.9)', 'text-halo-width': window.IntMapLabelScale.halo(1.4) } });
          return true;
        } catch (_) { return false; }
      }
      function text(p) {
        return p.kind === 'none'
          ? _LT.arr(LA('No subdivision record for this date', 'この年代の地方区分の記録なし'))
          : _LT.arr(LA('Subdivisions recorded for ' + p.pct + '% of this land', '地方区分の記録はこの土地の ' + p.pct + '% だけ'));
      }
      function cancelPending() {
        pending?.cancel?.();
        pending = null;
      }
      async function compute() {
        const fc = currentCollection();
        if (!fc) { cancelPending(); return; }
        if (ready()) return;
        if (measured(fc)) { declare(); return; }
        const { newer, unknown } = fc, lang = HOST.lang, coast = coastSnapshot();
        if (pending?.fc === fc && pending.newer === newer && pending.unknown === unknown &&
            pending.lang === lang && pending.coast === coast) return;
        cancelPending();
        const my = ++seq;
        const ticket = pending = { fc, newer, unknown, lang, coast };
        const current = () => my === seq && currentCollection() === fc &&
          fc.newer === newer && fc.unknown === unknown && HOST.lang === lang && coast === coastSnapshot();
        try {
          const needsLand = newer.length > 0 || !!unknown?.length;
          const [modules, earth] = await Promise.all([load(), needsLand ? loadLand() : []]);
          if (!modules || (needsLand && !earth?.length) || !current()) return;
          const [M, { startHistoricalCoverage }] = modules;
          const land = earth.flatMap(f => M.polysOf(f.geometry)).concat((coast || []).flatMap(M.polysOf));
          /* (hist-admin-continuity) THE GROUND THE MAP CANNOT ANSWER FOR is no longer «every polity without a unit»: where a
             tracking source covers today's units unchanged, today's are drawn (js/admin-continuity.js). What is unanswered is
             the ground of today's units no source covers at this date, or that are stated to have begun later, where no unit
             in force at the date says what was there — measured per present-day country (the ledger's units carry `iso3`),
             a record's own row apart, by the same function the gate records. */
          const byC = new Map(), pol = [];
          for (const f of (fc.unknown || []).concat(fc.newer || [])) {
            const p = f.properties || {}, polys = M.polysOf(f.geometry); if (!polys.length) continue;
            if (!p.iso3) { pol.push({ nm: p.NAME || p.name || '', polys }); continue; }
            let g = byC.get(p.iso3); if (!g) { byC.set(p.iso3, g = { nm: p.iso3, polys: [] }); pol.push(g); }
            g.polys.push(...polys);
          }
          const units = fc.features.map(f => ({ polys: M.polysOf(f.geometry) }));
          const request = startHistoricalCoverage(pol, units, M.unknownGround, land);
          ticket.cancel = request.cancel;
          const [r, by] = await Promise.all([request.promise, claims()]);
          if (!r || !current()) return;
          const k = { seam: 0, duplicate: 0, contested: 0 };
          if (by) {
            const live = new Map(); for (const f of fc.features) { const ck = f.properties && f.properties._ck; if (ck) live.set(ck, f); }
            for (const [ck, f] of live) for (const [kind, other] of (by.get(ck) || [])) {
              const g = live.get(other); if (!g) continue;
              k[kind] = (k[kind] || 0) + 1;
              f.properties._claim = kind; g.properties._claim = kind;   /* for the click and for Atlas */
            }
          }
          for (const lf of r.labels.features) { lf.properties.txt = text(lf.properties); lf.properties.rank = -lf.properties.pct; }
          if (!ensure()) return;
          const L = GE().layers;
          L.setSourceData(SRC, r.areas);
          L.setSourceData(LSRC, r.labels);
          if (!current() || !L.has(FILL) || !L.has(LBL)) return;
          last = { pct: r.measure.pct, pctArea: r.measure.pctArea, none: r.measure.zero, partial: r.measure.partial, full: r.measure.full, claims: k };
          sig = [fc, newer, lang, unknown, coast];
          declare();
        } finally {
          if (pending === ticket) pending = null;
        }
      }
      return {
        schedule() { clearTimeout(timer); timer = setTimeout(() => { compute().catch(() => {}); }, 120); },
        /* asked again whenever the map settles, and a no-op when the collection has not moved */
        settle() { if (currentCollection() && !ready()) this.schedule(); },
        relabel() { sig = null; this.schedule(); },
        clear() { seq++; clearTimeout(timer); cancelPending(); sig = null; last = null; published = null;
          try { if (GE().layers.hasSource(SRC)) GE().layers.setSourceData(SRC, { type: 'FeatureCollection', features: [] }); } catch (_) {}
          try { if (GE().layers.hasSource(LSRC)) GE().layers.setSourceData(LSRC, { type: 'FeatureCollection', features: [] }); } catch (_) {} },
        reassert() { img = false; sig = null; if (active) this.schedule(); },
        visible(on) {
          const visibility = on && ready() ? 'visible' : 'none';
          try {
            const L = GE().layers;
            for (const id of [FILL, LBL]) if (L.has(id) && L.getLayout?.(id, 'visibility') !== visibility) L.setLayout(id, 'visibility', visibility);
          } catch (_) {}
        },
        state: () => ready() ? last : null
      };
    })();
    let active = false, lastWhen = null;

    /* the marks may land after a bundle has already been drawn whole */
    try { BC().onArrive(() => { for (const t of TIERS) t.refreshLines(); }); } catch (_) {}

    /* A settled view can gain or lose tile pieces after its first successful
       arrival. Check the rendered scope again when the map settles. */
    try { GE().events.on('idle', () => { if (active) { for (const t of TIERS) { t.vtProbe(); t.schedulePresent(); t.reconcileCountryRank(); } _know.settle(); }
      else if (HOST.countryGeo !== modernCountries) applyAdmin1(); }); } catch (_) {}

    let modernCountries, modernDisplay = null, modernHierarchyPending = false;
    // OpenFreeMap's existing boundary source also carries lower levels at local zooms.
    function ensureModernDeep() {
      try {
        if (!_imCanDraw() || !GE().layers.hasSource('ofm')) return;
        const before = ['ref-admin1', 'ofm-admin1', 'ofm-country', 'ofm-city'].find(id => GE().layers.has(id));
        const countries = HOST.countryGeo;
        if (!hierarchy && !modernHierarchyPending && (GE().camera?.getZoom?.() ?? 0) >= DEEP_Z - 0.5) {
          modernHierarchyPending = true;
          loadHierarchy().then(module => {
            modernHierarchyPending = false;
            if (module && !active) applyAdmin1();
          });
        }
        if (countries !== modernCountries || (hierarchy && !modernDisplay)) {
          modernCountries = countries;
          if (hierarchy) modernDisplay = hierarchy.displayLevelExpression(hierarchy.administrativeDisplayRules('osm', countries));
        }
        for (const { minZ, displayLevel } of [T3.cfg, T2.cfg]) {
          const id = 'ref-admin' + displayLevel;
          const raw = ['get', 'admin_level'];
          const rank = modernDisplay ? ['==', modernDisplay, displayLevel]
            : [displayLevel === 2 ? '<=' : '>', raw, 6];
          const filter = ['all', ['>=', raw, 5], ['!=', ['get', 'maritime'], 1], rank];
          if (GE().layers.has(id)) {
            if (JSON.stringify(GE().layers.getFilter(id)) !== JSON.stringify(filter)) GE().layers.setFilter(id, filter);
            continue;
          }
          GE().layers.add({
            id, type: 'line', source: 'ofm', 'source-layer': 'boundary', minzoom: minZ, filter,
            layout: { visibility: 'none', 'line-join': 'round' },
            paint: ADMIN_PAINT(displayLevel),
          }, before);
        }
      } catch (_) {}
    }

    /* ══ (#R530) THE SWITCHBOARD — WHICH SET OF SUBDIVISIONS IS ON SCREEN ══════════════════════
       ⚠ IT LIVES HERE, NOT IN js/app-body.js, AND THAT IS NOT A STYLE CHOICE. The app shell has a
       LINE BUDGET (tests/news-module-split-checks.test.mjs (#R168) #8, and r350 ⑨c and r479 ⑧ hold copies of the same number): six files
       may total 8,050 lines. It also belongs here on the merits — the module that draws the era
       units is the right owner of the rule that decides whether they or the live ones are shown.
       app-body keeps one call and one hand-back.
       ⚠ ONE FEATURE, ONE SWITCH, IN BOTH DIRECTIONS — #R94g's principle without #R94l's carve-out.
       The country and subdivision switches are independent in both periods.
       The chosen course is available to either layer even if the other is hidden.
       ⚠ The NAMES follow `cb-names`, not `cb-admin1` — that is the split the present-day pair
       already has (#R198: a prefecture name is a place name). Travelling must not re-cut a switch. */
    const applyAdmin1 = window._applyAdmin1 = function () {
      try {
        if (!GE().hasRenderer()) return false;
        const required = arguments[0], L = GE().layers;
        let accepted = true;
        const show = (id, visible, needed = false) => {
          try {
            if (!L.has(id)) { if (needed) accepted = false; return; }
            const value = visible ? 'visible' : 'none';
            const get = () => L.getLayout(id, 'visibility') ?? 'visible';
            if (!L.getLayout || get() !== value) L.setLayout(id, 'visibility', value);
            if (needed && L.getLayout && get() !== value) accepted = false;
          } catch (_) { if (needed) accepted = false; }
        };
        /* ⚠ `active` DIRECTLY, not `window.IntMapTimeAdmin1.active()`. This function is published at
           factory time and js/app-body.js calls it on the very next statement — before it has
           assigned the module to `window.IntMapTimeAdmin1` — so the window route is undefined for
           exactly the first call, which is the one that decides the boot state. */
        const traveling = active;
        const box = document.getElementById('cb-admin1'), on = box ? !!box.checked : true;
        const nbox = document.getElementById('cb-names'), namesOn = nbox ? !!nbox.checked : true;
        if (on) ensureModernDeep();
        show(FRONTIER_TILES, traveling);
        show('ref-admin1', on && !traveling);
        show('ref-admin2', on && !traveling);
        show('ref-admin3', on && !traveling);
        for (const t of TIERS) {
          /* Only the pieces left after the detailed supplies were compared. */
          const stand = t.vtFallback();
          const needed = t.cfg === required;
          const showLine = (id, visible, essential = false) => {
            show(id, visible, essential);
            for (const alternate of t.lineIds?.(id)?.slice(1) || []) show(alternate, visible, essential);
          };
          showLine(t.cfg.vtLine, on && traveling);
          showLine(t.tileRemainder, on && traveling);
          /* (hist-modern-admin) today's line and the tiles' open-ended lines: the same switch as the tile line */
          if (t.cfg.now) showLine(t.cfg.now.nowLine, on && traveling);
          showLine(t.cfg.line, on && traveling && stand, needed);
          /* (!) (#R669) NOT gated on `stand`. The tiles being alive is exactly why the bundle line is
             hidden, and exactly why these fifteen would vanish if they were hidden along with it. */
          if (t.cfg.gapLine) showLine(t.cfg.gapLine, on && traveling, needed);
          show(t.cfg.lbl, namesOn && traveling && !t.labelsOutdated?.(), needed);
        }
        /* ⚠ THE PRESENT-DAY PROVINCE NAME IS SET HERE TOO, AND THAT IS NOT A SECOND OWNER — it is the
           same rule from the same two inputs. js/place-labels.js `applyLabelLang` also writes it, but
           that function runs on `styledata`, on the Place-names box and on a language change, NOT on
           the clock, so leaving the clock's half to it means the name waits for whatever fires next.
           MEASURED on the return to Now: `ref-admin1` was back at `visible` while `ofm-admin1` was
           still `none`, and the names returned 0.8-2.9 s after the boundaries — a layer and its own
           label visibly out of step. `window._applyBorders` has had this exact shape for
           `ofm-country` since #R94g. */
        /* (hist-modern-admin) …and while travelling, today's name where the date's units are today's — the same layer,
           narrowed to the names whose point lies in such a unit (`presentNames`, OpenMapTiles' own feature ids) */
        if (GE().layers.has('ofm-admin1')) {
          if (_a1Filter === undefined) { try { _a1Filter = GE().layers.getFilter('ofm-admin1') || null; } catch (_) { _a1Filter = null; } }
          const pn = (traveling && T1.presentNames) ? T1.presentNames() : [];
          try { GE().layers.setFilter('ofm-admin1', (traveling && pn.length && _a1Filter) ? ['all', _a1Filter, ['in', ['id'], ['literal', pn]]] : _a1Filter); } catch (_) {}
          show('ofm-admin1', namesOn && (!traveling || pn.length));
        }
        /* (hist-coverage) the unknown ground follows the same box as the lines it stands in for */
        _know.visible(on && traveling);
        /* ⚠ AND SAY WHAT IS NOT THERE. A country drawn with no subdivision line is either a country
           that had none or one nobody has mapped yet, and a map cannot tell those apart by staying
           silent — so the row that switched the layer on carries the count, in the reader's language.
           Cleared at Now, so the label never states a date the map has left. */
        try {
          const lab = box && box.closest ? box.closest('label') : null;
          if (lab) { const n = traveling ? note() : ''; if (n) lab.setAttribute('title', n); else lab.removeAttribute('title'); }
        } catch (_) {}
        return accepted;
      } catch (_) { return false; }
    };
    function _applyNow(cfg) { try { return window._applyAdmin1(cfg); } catch (_) { return false; } }
    let retiringNames = false;
    function hideOutdatedNames() {
      const L = GE().layers;
      retiringNames = false;
      for (const t of TIERS) if (t.labelsOutdated()) {
        if (!t.retireLabelLayer()) retiringNames = true;
        try {
          if (t === T1 && L.has('ofm-admin1') && L.getLayout?.('ofm-admin1', 'visibility') !== 'none')
            L.setLayout('ofm-admin1', 'visibility', 'none');
        } catch (_) {}
      }
    }
    let _a1Filter;   /* `ofm-admin1`'s own filter, read once from the layer (js/place-labels.js owns it) */

    /* ══ (#R564) THE DEEPER TIER IS FETCHED BY THE CAMERA, NOT BY THE CLOCK ═══════════════════════
       15.5 MB is not a cost a reader looking at a continent should pay for units that are not drawn
       at that scale. `_deep()` is called from the clock AND from `zoomend`, and it is idempotent —
       once the tier is on the year it needs, calling it again costs a map lookup. Going back out
       does NOT clear it: the bytes are already paid for and the layer's own `minzoom` hides it. */
    function _zoom() { try { return GE().camera.getZoom(); } catch (_) { return 0; } }
    function _deep() {
      try {
        if (!active || !lastWhen) { for (const t of TIERS) if (t.cfg.minZ) t.clear(); return; }
        /* ⚠ (#R719) EACH DEEP TIER ASKS ITS OWN ZOOM. This read `>= DEEP_Z - 0.5` for the one deep
           tier there was; with two, one number would have fetched 1.10 MB of level-7 units two
           zooms before anything could draw them. */
        const z = _zoom();
        for (const t of TIERS) if (t.cfg.minZ && z >= t.cfg.minZ - 0.5) t.go(lastWhen);
      } catch (_) {}
    }
    try { GE().events.on('zoomend', () => { if (active) _deep(); else if (!hierarchy) applyAdmin1(); }); } catch (_) {}

    /* ⚠ DECLARED ABOVE THE HANDLER THAT CLEARS IT (#R505): a `let` further down is in its temporal
       dead zone for anything that runs during evaluation. */
    let _tick = 0;

    /* ── the clock ─────────────────────────────────────────────────────────
       ⚠ the INSTANT, not the year (#R421): `IntMapTime.setYear(y)` sets June 15, and a
       selector that sampled July 1 would draw a world sixteen days from the one the
       reader named. The 45 ms debounce is #R122's number — a single year change applies
       almost immediately while a slider drag still coalesces.
       ⚠ THE SAME "IS THIS TRAVELLING?" TEST AS THE COUNTRY BORDER, so the two halves of
       one map can never disagree about which era they are in: live, or the present year,
       is Now — everything else is the past and the modern line steps aside. */
    IntMapTime.on(e => {
      clearTimeout(_tick);
      if (e.isLive || IntMapTime.isPresentYear(e.year)) { active = false; lastWhen = null; for (const t of TIERS) t.clear(); _know.clear(); _applyNow(); return; }
      const w = e.when; lastWhen = w;
      /* ══ ⚠⚠⚠ TODAY'S PROVINCES GO THE MOMENT THE CLOCK LEAVES NOW, NOT WHEN THE ERA DATA ARRIVES ══
         MEASURED as an intermittent failure of tests/r530.spec.js ① — 1 run in 3, and only ever the
         COLD one, with four modern province lines still painted over 1900. The window is exactly the
         time `load()` takes: `active` becomes true inside `go()`, but the switchboard is only called
         from `apply()` / `clear()`, i.e. AFTER the 10 MB bundle has been fetched and parsed. On a warm
         page that is a few milliseconds and invisible; on a cold one it is seconds of a past date
         wearing the present-day boundaries — which is the very defect this file exists to remove.
         ⚠ The fix is a RULE, not a longer wait: the instant the clock says "past", today's provinces
         are known to be wrong, and that is true whether or not anything is ready to replace them.
         Drawing nothing for a moment is correct; drawing the wrong thing is not. So travel is declared
         here, synchronously, and the era units arrive when they arrive. */
      if (!active) { active = true; for (const t of TIERS) t.setActive(true); _applyNow(); }
      else _know.visible(false);
      hideOutdatedNames();
      _tick = setTimeout(() => { try { T1.go(w); _deep(); } catch (_) {} }, 45);
    });

    /* re-localize the era names when the language changes WHILE travelling: `nameOf`
       bakes one language into the feature, so the collection has to be rebuilt — but
       only the CURRENT epoch, and only when something actually moved. */
    window.addEventListener('intmap-lang', () => { for (const t of TIERS) t.relocalize(); _know.relabel(); });

    /* Re-assert when a style swap removed any part of the hand-off. Layout updates
       also emit styledata, so coalesce and recheck before writing anything. */
    let styleRetry = 0;
    GE().events.on('styledata', e => {
      if (e?.dataType === 'source' || !active || !_imCanDraw()) return;
      if (retiringNames) hideOutdatedNames();
      if (styleRetry || !TIERS.some(t => t.needsStyle())) return;
      styleRetry = setTimeout(() => {
        styleRetry = 0;
        if (!active || !TIERS.some(t => t.needsStyle())) return;
        for (const t of TIERS) t.reassert();
        _know.reassert();
      }, STYLE_RETRY_MS);
    });

    /* ── warm the first tier when the reader heads for the past, and NOT on a phone or Data Saver ──
       The same rule and the same reasons as data/cshapes.js (js/time-borders.js `warm`): it is a
       speculative copy for a feature that has not been asked for, and on a phone it queues in front
       of the tiles the reader is actually looking at (#R192/#R201; «phone» asks the DEVICE, #R669).
       Both halves of that rule are answered in ONE place, js/mem-budget.js `maySpeculate` — this
       file used to carry its own word-for-word copy. `load()` below is what draws, so nothing is
       lost by skipping it — only the head start.
       ⚠ (2026-09-29) NOT AT BOOT. This ran at the map's first idle on every desktop session and put
       the largest file the app ships through the main thread's parser for readers who never touched
       a year. It now waits for js/chronos.js `IntMapTime.onIntent` — the Chronos button, a year
       control, or the clock set to a past year — and then for an idle thread, as before.
       ⚠ ONLY THE FIRST TIER IS WARMED. The deeper one is not drawn until the reader has zoomed past
       its own minimum zoom, so warming it would be a speculative copy of a speculative copy. */
    (function warm() {
      const pf = () => { T1.load().catch(() => {}); };
      try {
        IntMapTime.onIntent(() => {
          try { if (!window.IntMapMemBudget.maySpeculate(HOST.isMobile)) return; } catch (_) { return; }
          if (typeof requestIdleCallback === 'function') requestIdleCallback(pf, { timeout: 8000 }); else setTimeout(pf, 3500);
        });
      } catch (_) {}
    })();

    /* ── what the reader (and Atlas) can ask ───────────────────────────────
       ⚠ `coverage()` is the honest half of this file. It answers "how many dated
       subdivisions are in force right now", which is the only way to tell a country
       that HAD no first-level subdivisions from one whose subdivisions nobody has
       mapped yet. It is deliberately a COUNT of what is drawn, not a percentage of
       some denominator — there is no census of "how many provinces the world had in
       1900" to be a percentage of. The deeper tier is counted separately because it is
       a different claim: those are not first-level units. */
    function coverage() {
      try {
        const fc = T1.fc();
        if (!active || !fc) return { active: false, units: 0, deeper: 0, when: null, source: null };
        const d = T1.data();
        return { active: true, units: fc.features.length, deeper: (T2.fc() ? T2.fc().features.length : 0),
                 when: T1.when() ? new Date(T1.when().getTime()) : null, source: (d && d.src) || null,
                 /* (hist-coverage) how much of the land inside a polity is recorded at this date, and the
                    same ground claimed twice by kind — null until the measure has run for this date */
                 known: _know.state() };
      } catch (_) { return { active: false, units: 0, deeper: 0, when: null, source: null }; }
    }
    /* the nine-language sentence the layer row shows while travelling (AGENTS.md §3.5). */
    function note() {
      const c = coverage(); if (!c.active) return '';
      const n = String(c.units);
      /* ⚠ (#R669) The derived provinces are COUNTED, not spelled out. data/hist-kuni.js exists
         because OpenHistoricalMap holds no relation for those 令制国, and how many of them are in
         force depends on the date the reader is standing on — a literal «15» would be a fact about
         one instant printed at every instant. _gap is the same flag the gap LINE is drawn from
         («this row has no relation id»), so the sentence and the line can never disagree. */
      /* ⚠ (hist-coverage-depth) …AND DERIVED AND SURVEYED ARE COUNTED APART. The sentence below says the
         gap rows were «derived by IntMap from open data», which was true while every gap record was a
         derivation and is false for a row a publisher surveyed and dated. The row's record (_gapSet)
         says which it is through its entry in the one list (`derived`); a row whose record is unknown
         is not counted as either rather than guessed into one. */
      let g = 0, sv = 0;
      try { const fc = T1.fc(); if (fc) for (const f of fc.features) {
        if (!f.properties || !f.properties._gap) continue;
        const e = (f.properties._gapSet >= 0) ? GAPS[f.properties._gapSet] : null;
        if (e && e.derived === false) sv++; else if (e && e.derived === true) g++;
      } } catch (_) { g = 0; sv = 0; }
      const gs = String(g), svs = String(sv);
      /* (hist-coverage) the share of the land the record covers, and the double claims by kind — the
         same numbers the hatch and the gate are drawn from (js/hist-knowledge.js, data/hist-claims.json) */
      const K = c.known;
      let kn = '';
      if (K) {
        const P = String(Math.round(K.pct * 10) / 10), N = String(K.none), Q = String(K.partial);
        /* (hist-admin-continuity) the measure is over the ground the map cannot answer for (`_know`), per present-day country */
        kn = (K.none + K.partial) ? ' ' + _LT.arr(LA('For ' + N + ' present-day countries no source shows their subdivisions on this date, and for ' + Q + ' only partly; records of the time cover ' + P + '% of that ground, and the rest is hatched.',
                               'この日付の地方区分をどの資料も示していない今日の国が ' + N + '、一部だけの国が ' + Q + '。その土地のうち当時の記録があるのは ' + P + '% で、残りには斜線を引いている。')) : '';
        const C = K.claims || {}, cs = String(C.seam || 0), cd = String(C.duplicate || 0), cc = String(C.contested || 0);
        if ((C.seam || 0) + (C.duplicate || 0) + (C.contested || 0)) kn += ' ' + _LT.arr(LA(
          'Some ground is claimed by two units at once: ' + cs + ' seam(s) — a handover both records date only to the year; ' + cd + ' duplicate(s) — upstream holds one unit twice; ' + cc + ' contested — two different units claim the same ground (a dispute, an overlapping jurisdiction, or a change whose end was not recorded; IntMap has not judged which held it).',
          '同じ土地を二つの単位が同時に主張している箇所がある：継ぎ目 ' + cs + '（両方の記録が年までしか述べない引き継ぎ）・重複 ' + cd + '（上流が一つの単位を二度持つ）・係争 ' + cc + '（別々の単位が同じ土地を主張する。係争・管轄の重なり・終わりが記録されていない変更のいずれかで、IntMap はどちらが治めたかを判定していない）。'));
      }
      const base = _LT.arr(LA(
        n + ' subdivisions are in force on this date. Where a source tracking changes covers the ground and records none, today\'s boundaries are drawn; elsewhere the record of the time is drawn, or nothing where no source speaks. Zoom in for the second-level units the record also holds.' + (g ? ' ' + gs + ' of them are outlines OpenHistoricalMap holds no record for, derived by IntMap from open data (Natural Earth, Wikidata, Asukana/Ryoseikoku) and drawn in their own style; the credit under the map names each source.' : ''),
        'この日付で有効な地方区分は ' + n + ' 件。変化を追跡する資料がその土地を対象にしていて変更の記録が無い所は今の境界を描き、それ以外は当時の記録を描き、どの資料も述べない所は描かない。拡大すると、記録が持つ下位の区分も出る。' + (g ? 'うち ' + gs + ' 件は OpenHistoricalMap に記録が無いため、公開データ（Natural Earth・Wikidata・Asukana/Ryoseikoku）から IntMap 自身が導出し、別の線種で描いたもの。出典は地図下の帰属表示に出る。' : ''),
        n + ' Verwaltungseinheiten gelten an diesem Datum. Wo eine Quelle, die Änderungen verfolgt, das Gebiet erfasst und keine nennt, werden die heutigen Grenzen gezeichnet; sonst die Überlieferung der Zeit, und nichts, wo keine Quelle spricht. Hineinzoomen zeigt die Einheiten der zweiten Ebene.' + (g ? ' ' + gs + ' davon sind Umrisse, zu denen OpenHistoricalMap keinen Eintrag hat; IntMap leitet sie aus offenen Daten (Natural Earth, Wikidata, Asukana/Ryoseikoku) ab und zeichnet sie in eigenem Stil. Die Quellenangabe unter der Karte nennt jede Quelle.' : ''),
        'На эту дату действует ' + n + ' единиц. Где источник, отслеживающий изменения, охватывает территорию и не отмечает их, рисуются сегодняшние границы; иначе — записи того времени, а где источники молчат, ничего. При приближении показываются единицы второго уровня.' + (g ? ' Из них ' + gs + ' — контуры, которых нет в OpenHistoricalMap: IntMap выводит их из открытых данных (Natural Earth, Wikidata, Asukana/Ryoseikoku) и рисует отдельным стилем. Источники указаны в подписи под картой.' : ''),
        n + ' subdivisiones están en vigor en esta fecha. Donde una fuente que sigue los cambios cubre la zona y no registra ninguno, se dibujan los límites actuales; si no, el registro de la época, y nada donde ninguna fuente habla. Al acercar aparecen las unidades de segundo nivel.' + (g ? ' ' + gs + ' de ellas son contornos que OpenHistoricalMap no registra: IntMap los deriva de datos abiertos (Natural Earth, Wikidata, Asukana/Ryoseikoku) y los dibuja con su propio trazo. La atribución bajo el mapa nombra cada fuente.' : ''),
        '此日期有效的行政區共 ' + n + ' 個。追蹤變動的資料涵蓋該地且未記載變動之處，繪製現今的界線；其餘繪製當時的記錄，無任何資料之處則不繪製。放大後會顯示記錄中的次級行政區。' + (g ? '其中 ' + gs + ' 個在 OpenHistoricalMap 中沒有記錄，為 IntMap 依公開資料（Natural Earth、Wikidata、Asukana/Ryoseikoku）自行推導並以另一種線型繪製；地圖下方的出處標示列出各來源。' : ''),
        '此日期有效的行政区共 ' + n + ' 个。追踪变动的资料覆盖该地且未记载变动之处，绘制现今的界线；其余绘制当时的记录，无任何资料之处则不绘制。放大后会显示记录中的次级行政区。' + (g ? '其中 ' + gs + ' 个在 OpenHistoricalMap 中没有记录，为 IntMap 依公开数据（Natural Earth、Wikidata、Asukana/Ryoseikoku）自行推导并以另一种线型绘制；地图下方的出处标示列出各来源。' : ''),
        n + ' subdivisions sont en vigueur à cette date. Là où une source qui suit les changements couvre la zone sans en signaler, les limites actuelles sont tracées ; sinon le registre de l’époque, et rien là où aucune source ne parle. En zoomant apparaissent les unités de second niveau.' + (g ? ' ' + gs + ' d’entre elles sont des tracés qu’OpenHistoricalMap ne conserve pas : IntMap les dérive de données ouvertes (Natural Earth, Wikidata, Asukana/Ryoseikoku) et les dessine dans un style distinct. L’attribution sous la carte nomme chaque source.' : ''),
        '이 날짜에 유효한 행정구역은 ' + n + '개입니다. 변화를 추적하는 자료가 그 땅을 다루고 변화를 기록하지 않은 곳은 오늘의 경계를, 그 밖에는 당시의 기록을 그리며, 어떤 자료도 없는 곳은 그리지 않습니다. 확대하면 기록이 가진 하위 행정구역도 나타납니다.' + (g ? ' 그중 ' + gs + '개는 OpenHistoricalMap에 기록이 없어, IntMap이 공개 데이터(Natural Earth, Wikidata, Asukana/Ryoseikoku)에서 직접 도출해 다른 선으로 그린 것입니다. 지도 아래 출처 표시에 각 출처가 나옵니다.' : '')
      ));
      /* the surveyed rows — IntMap-authored, so en + jp (AGENTS.md §3-5); the other languages fall
         back through `pick` as every two-argument tuple does */
      const sur = sv ? ' ' + _LT.arr(LA(
        svs + ' of them are dated records published by national and research atlases (named in the credit under the map) that OpenHistoricalMap does not hold.',
        'うち ' + svs + ' 件は、OpenHistoricalMap に無い単位を、各国・研究機関の歴史地図が日付とともに記録したもの（出典は地図下の帰属表示）。')) : '';
      return base + sur + kn;
    }

    /* ══ (#R564) THE ERA UNIT'S OWN OUTLINE, FOR THE POPUP ═════════════════════════════════════════
       js/map-ui.js opens the same popup for an era province label as for a present-day one, and that
       popup draws «this place's real boundary» through IntMapOutline. Asked by NAME, IntMapOutline
       answers with TODAY'S namesake — a 1900 click answered with a 2026 outline, which is exactly the
       defect #R530 exists to remove, moved from the line layer to the click. The polygon is already
       in memory; this hands it over, and map-ui passes it as `opts.geojson` the way the era COUNTRY
       label has passed its own since #R94m. */
    function geomAt(props) {
      try {
        if (!props || props._ix == null) return null;
        const t = (props._tier === 'a2') ? T2 : T1;
        return t.fc()?.features?.find(f => f.properties._ix === props._ix)?.geometry || t.geom(props._ix);
      } catch (_) { return null; }
    }

    /* ══ ⚠⚠⚠ (#R669) …AND AT THE LINE'S OWN RESOLUTION, WHICH THE BUNDLE CANNOT GIVE ═════════════
       「クリックしたときのハイライト線が線に比べて解像度が低い。」
       Measured, and true. #R604 moved the LINE off the bundle and onto OpenHistoricalMap's vector
       tiles precisely because «a bundle has ONE resolution and a map has twenty» — and left the
       CLICK on the bundle. So a reader taps 伊豆国, and the highlight that appears over the tile
       line is the same boundary drawn with 29 vertices against upstream's 2,800: a hundredfold
       coarser, in the same view, at the same instant, in the accent colour that says «this is the
       thing you tapped».
       ⚠ THE FIX IS NOT A FINER BUNDLE. #R604 priced that: 0.008° / 4 decimals is 15.5 MB for the
       first tier alone, and it would STILL be one resolution. What is different about a click is
       that it names ONE record, and one record can be fetched whole — 伊豆国 measured 148 KB and
       789 ms from the same Overpass the build uses, which is a fair price for a deliberate tap and
       is paid once per unit per session.
       ⚠ AND IT IS FETCHED BY ID, NOT BY NAME. Column 10 of every feature row is the OHM relation id
       (scripts/build-hist-admin1.mjs). Asking upstream for «the thing called 伊豆国» is the mistake
       #R515 exists to forbid; asking it for relation 2687374 cannot return a different unit.
       ⚠ THE COARSE SHAPE IS STILL DRAWN FIRST. The reader gets an outline on the tap, not after a
       round trip, and js/map-tools.js replaces it in place when the true one lands — the same
       "never latch the un-measured picture" rule the line itself follows. If the fetch fails, the
       coarse outline is what stays, which is exactly what shipped before this round. */
    const _fullGeom = new Map();   /* relation id → Promise<geometry|null>, one flight per unit */
    function idAt(props) {
      try {
        if (!props || props._ix == null) return null;
        const t = (props._tier === 'a2') ? T2 : T1;
        const d = t.data(); if (!d || !d.feats) return null;
        const f = d.feats[props._ix]; if (!f) return null;
        const id = f[10];
        return Number.isFinite(id) ? id : null;
      } catch (_) { return null; }
    }
    function geomFullAt(props) {
      const id = idAt(props);
      if (id == null) return Promise.resolve(null);
      let p = _fullGeom.get(id); if (p) return p;
      p = (async function () {
        try {
          /* OpenHistoricalMap's Overpass, through the one client (js/overpass.js): it used to have no clock */
          const j = await window.IntMapOverpass('[out:json][timeout:60];relation(id:' + id + ');out geom;', { historical: true });
          const el = (j.elements || []).find(e => e.type === 'relation');
          if (!el) return null;
          const R = window.IntMapOhmRings; if (!R) return null;
          return R.geometryOf(el);   /* no area floor: the sliver may BE the unit the reader tapped */
        } catch (_) { return null; }
      })();
      /* a failed flight is not remembered as an answer — the next click may succeed */
      p.then(g => { if (!g) _fullGeom.delete(id); });
      _fullGeom.set(id, p);
      /* ⚠ AN UPSTREAM POLYGON IS BIG (148 KB for 伊豆国) AND A SESSION IS LONG. The memo exists so
         that re-tapping the unit you just tapped costs nothing, not so that every unit a reader has
         ever opened is held for the life of the page — that is a leak with a cache's name on it.
         Oldest out, insertion order being what Map iterates in. */
      while (_fullGeom.size > 24) { const k = _fullGeom.keys().next().value; if (k === id) break; _fullGeom.delete(k); }
      return p;
    }

    /* ══ (border-provenance) THE SUBDIVISION SIDE OF «WHERE THIS LINE COMES FROM» ═══════════════════════════
       Three supplies draw a subdivision line — OpenHistoricalMap's own vector tiles (`vtLine`), the bundle's
       outline when the tiles are measured absent (`line`), and the gap records' outline for units OHM holds no
       relation for (`gapLine`). The tile feature states its own way id and date tags verbatim; the units on
       either side state theirs through the row (column 10 is the relation id; a gap row's own keys come from
       data/border-provenance-gaps.json, keyed by the row's fingerprint). The card owns the words. */
    function _provSide(t, f, fc, point = null) {
      const p = (f && f.properties) || {}, d = t.data(fc);
      const side = { name: String(p.NAME || p.name || ''), rec: null, ids: [], notes: [], level: p._lvl == null ? null : p._lvl };
      const r = d && d.feats && d.feats[p._ix];
      if (!r) { side.unattributed = true; return side; }
      side.recordName = r[0]; side.start = [r[2], r[3], r[4]]; side.end = [r[5], r[6], r[7]];
      let dates = p.dates; if (typeof dates === 'string') { try { dates = JSON.parse(dates); } catch (_) { dates = null; } }
      side.dates = dates || null; side.dateSemantics = p.dateSemantics || d.dateSemantics || null;
      if (dates && dates.wikidata) side.ids.push({ kind: 'wikidata', value: dates.wikidata });
      side.geometry = decimalsOf(r[8].map(poly => poly.map(ri => d.rings[ri])));
      if (r[10] != null) {
        side.rec = 'ohm-admin'; side.src = d.src || null;
        side.ids.unshift({ kind: 'ohm-relation', value: r[10] });
        side.geometry.tolerance = (d.precision && d.precision.targetTolerance != null) ? d.precision.targetTolerance : (d.tolerance != null ? d.tolerance : null);
        try { side.detail = BC().detailState(d, p._ix); } catch (_) {}
        side.tiles = t.tilesAt(f, point, fc);
      } else {
        const gi = r[12], e = (t.cfg.gaps && t.cfg.gaps[gi]) || null;
        side.rec = 'gap'; side.geometry.tolerance = null;
        side.gap = e ? { file: e.file, derived: !!e.derived, reconstructed: !!e.reconstructed, nonCommercial: !!e.nonCommercial } : null;
        if (e) side.index = { name: 'gaps', file: e.file, i: r[11], key: rowKey(r) };
      }
      return side;
    }
    /* what the pressed line feature itself states — only the tiles state anything; the other two are outlines */
    function _provLine(t, features, point) {
      const ways = [], seen = new Set(); let supply = null, evidence = null;
      const d = t.data(), reviewed = (d && Array.isArray(d.lines)) ? d.lines : [];
      for (const f of features || []) {
        const id = t.baseLine(f?.layer?.id);
        if (t.cfg.now && id === t.cfg.now.nowLine) {
          const continuity = t.presentEvidence(point, +f.properties?.admin_level);
          return {supply:'modern', source:'ofm', props:f.properties, ...(continuity ? {continuity} : {})};
        }
        if (f?.properties?.transfer) {
          const p = f.properties;
          evidence = { kind: p.kind, precision: p.precision, effective: p.effective, source: p.source, survey: p.survey, dateSource: p.dateSource };
        }
        if (id === t.cfg.vtLine || id === t.tileRemainder) {
          supply = 'tiles'; const p = f.properties || {}; const w = Number(p.osm_id);
          if (!isFinite(w) || seen.has(w)) continue; seen.add(w);
          const rv = reviewed.filter(x => Array.isArray(x.ways) && x.ways.indexOf(w) >= 0).map(x => ({ relation: x.id, edge: x.edge, raw: x.raw, at: x.at, wareki: x.wareki || null }));
          ways.push({ way: w, level: p.admin_level == null ? null : p.admin_level, start_date: p.start_date == null ? null : String(p.start_date), end_date: p.end_date == null ? null : String(p.end_date), reviewed: rv });
        } else if (id === t.cfg.line && !supply) supply = 'bundle';
        else if (id === t.cfg.gapLine && !supply) supply = 'gap';
      }
      const later = t.earlierSurvey(point);
      if (!evidence && later) evidence = {kind:'era', precision:'approximate', source:later.source, survey:later.survey, dateSource:later.dateSource};
      return { supply, ways, ...(evidence ? {continuity: evidence} : {}) };
    }
    registerReader({ id: 'era-subdivisions', family: 'subdivision',
      queryAt: async (point, rDeg, when, sources) => {
        const exact = when instanceof Date;
        const y = exact ? when.getFullYear() : Math.round(+when);
        const m = exact ? when.getMonth() + 1 : 7;
        const d = exact ? when.getDate() : 1;
        if (!Number.isFinite(y)) return null;
        const date = { y, m, d, exact };
        const reviewed = observeBoundarySource(sources, { id: 'admin-transfers', file: 'data/hist-admin-changes.json', kind: 'evidence' },
          import('./hist-admin-changes.js').then(mod => mod.loadAdminChanges()));
        const tiers = IntMapTime.isPresentYear(y) ? [] : TIERS.filter(t => !t.cfg.minZ || _zoom() >= t.cfg.minZ - 0.5);
        const collections = Promise.all(tiers.map(t => t.queryCollection(y, m, d, sources)));
        const [records, fc] = await Promise.all([reviewed.catch(() => null), collections]);
        return {
          date,
          sides: tiers.flatMap((t, i) => shapesAt(fc[i]?.features, point, rDeg).map(f => _provSide(t, f, fc[i]))),
          continuity: records?.evidenceAt(_ymd(y, m, d), point) || null,
        };
      },
      layers: () => active ? TIERS.filter(t => t.isActive() && t.fc()).flatMap(t => [t.cfg.vtLine, t.tileRemainder, t.cfg.now?.nowLine, t.cfg.line, t.cfg.gapLine].filter(Boolean).flatMap(t.lineIds)) : [],
      sidesAt: (lngLat, rDeg) => {
        if (!active) return [];
        const out = [];
        for (const t of TIERS) { const fc = t.fc(); if (!t.isActive() || !fc || !fc.features) continue;
          for (const f of shapesAt(fc.features, lngLat, rDeg)) out.push(_provSide(t, f, fc, lngLat)); }
        return out;
      },
      lineFacts: (features, point) => {
        const ids = new Set((features || []).map(f => f && f.layer && f.layer.id));
        const t = TIERS.find(x => [x.cfg.vtLine, x.tileRemainder, x.cfg.now?.nowLine, x.cfg.line, x.cfg.gapLine]
          .filter(Boolean).some(id => x.lineIds(id).some(layer => ids.has(layer))));
        if (!t) return null;
        const facts = _provLine(t, features, point);
        return features[0]?.properties?._frontierOrigin ? { ...facts, sharedFrontier: true } : facts;
      },
      date: () => { try { const w = lastWhen; if (w instanceof Date && !isNaN(w.getTime())) return { y: w.getFullYear(), m: w.getMonth() + 1, d: w.getDate(), exact: true }; if (w != null && isFinite(+w)) return { y: Math.round(+w), m: 7, d: 1, exact: false }; } catch (_) {} return null; } });

    /* ⚠ THERE IS DELIBERATELY NO `changeAfter` / `featureAt` HERE, AND THE OMISSION IS THE POINT.
       js/time-borders.js exposes four "step to the next date the world changed" helpers because the
       Chronos panel has a row that calls them — and that row is NAMED «Borders / 国境 / Grenzen /
       Границы / Fronteras» in js/news-timeline.js. The subdivisions carry 3,323 change dates against
       the borders' 369, so folding them into that row would make its own label false, and giving them
       a row of their own is a change to a panel nobody asked about. Writing the four functions anyway,
       with no caller, would be untested surface that looks like a feature — so the module ends at what
       is actually used. They are ten lines whenever a round has a reason for them. */
    return {
      _go: w => { lastWhen = w; active = true; for (const t of TIERS) t.setActive(true); hideOutdatedNames(); T1.go(w); _deep(); },
      _clear: () => { active = false; lastWhen = null; for (const t of TIERS) t.clear(); _know.clear(); _applyNow(); },
      active: () => active, current: () => T1.key(),
      currentFC: () => T1.fc(), deepFC: () => T2.fc(), refresh: _applyNow, coverage, note, geomAt, idAt, geomFullAt,
      /* (place-through-time) the first-level units of all time that held one point — js/place-history.js's lower band */
      placeRecords: (lng, lat) => T1.contains(lng, lat),
      /* (#R604) which supply is drawing the era line: 'unknown' (tiles asked, not yet seen),
         'live' (tiles measured painting) or 'absent' (the grace period passed with nothing, so the
         bundle's coarse line stands in). Read by tests/r530.spec.js, which cannot see a closure. */
      /* (hist-modern-admin) today's province names standing in for this date's, and whether today's line is drawn */
      presentNames: () => T1.presentNames(), presentOn: () => T1.presentOn(),
      tileState: () => (T1.vtState() === 'live' || T2.vtState() === 'live') ? 'live'
                     : (T1.vtState() === 'absent' ? 'absent' : T1.vtState()),
      deepZoom: () => DEEP_Z,
      /* ⚠ (#R604) THE FLOOR IS THE KERNEL'S WHEN THE BUNDLE HAS NOT LANDED, NOT A TYPED 1850. The
         drawn line is the tiles now, and they reach every century upstream holds, so a `range()`
         that answered 1850 while the label bundle was still downloading would understate the layer
         to Atlas and to the panel — and would go on understating it forever on a page that never
         fetches the bundle at all. */
      range: () => { const kern = (function(){ try { const m = +IntMapTime.min; return isFinite(m) ? m : 1; } catch (_) { return 1; } })();
        try { const d = T1.data(); return { min: Math.min(kern, (d && d.since) || kern), max: new Date().getFullYear() }; } catch (_) { return { min: kern, max: new Date().getFullYear() }; } }
    };
  })();
}
