/* ============================================================================
 *  IntMap · THE APPLICATION BODY  (#R175)
 * ----------------------------------------------------------------------------
 *  The 496 KB `window.addEventListener('DOMContentLoaded', …)` block that had been the last thing
 *  living inside index.html, moved out VERBATIM — not one statement reordered, renamed or reindented.
 *
 *  Two reasons, and the second is the one that made it urgent:
 *    ① Standing rule 13: index.html must stop being the program. It was 556 KB before this move and
 *       is ~60 KB after it — markup, styles and one module tag.
 *    ② A bundler cannot touch an inline <script>. Vite minifies what it can see, and this block was
 *       invisible to it, so half a megabyte of comments and whitespace shipped to every visitor on
 *       every uncached load. As a module it is minified and hashed with everything else.
 *
 *  SAFE FOR THE SAME MECHANICAL REASON AS THE js/ FILES: the block is a SINGLE expression statement
 *  with no top-level declaration of its own — every `let`/`function` in it is already inside the
 *  arrow function — so nothing it defines was ever a global, and module scope takes nothing away.
 *  (An AST sweep asserts this in tests/layer-boot-graph-checks.test.mjs (#R175).) It is imported LAST by src/main.js, and
 *  a type="module" script runs before DOMContentLoaded fires, so the listener below is still
 *  registered in time — the same guarantee the inline tag had.
 * ==========================================================================*/
/* (#R180) THE BOOT BARRIER — two lines, and the body below is untouched.
   A second engine cannot be installed after the app has built its view: every
   source, layer, marker and camera hook is created through whichever adapter was
   in place at `GE().ui.createView(…)`. js/engine-select.js starts loading Cesium
   before DOMContentLoaded but `import('cesium')` is asynchronous, so the choice is
   published as a PROMISE and this waits for it. With no pending engine — the
   default, and every MapLibre session — `_p` is undefined, `_imAppBoot()` runs
   synchronously on the DOMContentLoaded tick exactly as before, and there is no
   promise anywhere in the path. Wrapping rather than re-indenting is deliberate:
   the 5,000-line body below is byte-identical to #R179's, so nothing in it can
   have changed meaning. */
/* (#R199) Real ES imports, not window.IntMapModules: each is a named binding the bundler resolves, so it cannot be missing at runtime and cannot depend on load order. */
import { makeThemeSky } from './theme-sky.js';
import { makeSidebarStyle } from './sidebar-style.js';   /* (#R299) the sidebar's material + the frosted mode's camera inset */
import { personaPrompt } from './atlas-persona.js';   /* (#R285) WHO Atlas is — the ONE copy; see js/atlas-persona.js */
/* (#R203) the opening view: a lit Earth rather than a black one — see the file for the measurement. */
import { OpeningView } from './opening-view.js';
import { askInApp } from './ask-dialog.js';   /* the one in-app asker (replaces window.confirm for the engine switch) */
import { makeI18nLate } from './i18n-late.js';
import { hostSlice } from './host-slice.js';
import { makeKeyboardShortcuts } from './keyboard-shortcuts.js';
import { makeMapNarrator } from './map-narrator.js';   /* (map-a11y-structure) the map's text alternative + keyboard feature walk */
import { makeLazyModules } from './lazy-modules.js';
import { makeRuntime, everyTick, stopTick } from './runtime.js';
import { makeDemSource } from './dem-source.js';
import { gridLayerSpecs } from './grid-style.js';
import { BORDER_COLOR, ADMIN1_COLOR, BORDER_WIDTH, BORDER_CASING, ADMIN1_WIDTH, ADMIN1_OPACITY, BORDER_LAYOUT, BORDER_PAINT, BORDER_CASING_PAINT, NATIONAL_BORDER_FILTER } from './border-style.js';
import { makeCoastLine } from './coast-line.js';
import { countryShapeOnMap } from './frontier-fit.js';   /* the one shape of a country on the map — handed to lazy readers in IM_HOST */   /* (#R289) the border line, drawn round the water */
import { fetchViaProxy, clockFor } from './proxy-fetch.js';
import { readWithin, jsonWithin, isUnobserved } from './fetch-deadline.js';   /* (stalled-fetch-and-surface-gauge) the PPP table from the World Bank, under the host's clock */
import { makeLabelOcclusion } from './label-occlusion.js';
import { makeWheelZoom } from './wheel-zoom.js';
import { makeLayerDropdown } from './layer-dropdown.js';
import { MapState } from './map-state.js';
import { makeLayerFavs } from './layer-favs.js';
import { makeProjection, openingProjection } from './map-projection.js';   /* (#R298) Globe / Flat and the flat map's free scroll — one subject, five places, see the file */
import { STRIPE_DONATE, installSupporter, renderSupportCosts } from './supporter.js';   /* (supporter-funnel) where support goes, and when to mention it */
import { readWorldBank, wbIndicator, wbIndicatorFor } from './wb-indicators.js';   /* (country-analysis-unify) the one World Bank read and its catalogue */
import { installCapabilityKernel } from './atlas-capabilities.js';   /* (#R318) EAGER: the 124 capability descriptors, so a capability is discoverable before its module loads (§3/§10). The executor, the result shape and the state ledger are NOT — installCapabilityKernel installs IntMapOS.execute() as a thin await over an import(), because nothing needs the machinery until something actually runs. #R311's startup budget measured what mounting all of it eagerly costs a reader who never asks a question: +18.9 kB brotli. */
import { makeSessionTabs } from './session-tabs.js';
import { makeTimeCountries } from './time-countries.js';
import { IntMapTime } from './chronos.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { aiCore } from './ai-core.js';
import { correlate, edu, worldEvents } from './analysis-panels.js';
import { articleReader } from './article-reader.js';
import { authUi } from './auth-ui.js';
import { betaOverlays } from './beta-overlays.js';
import { cameras } from './cameras.js';
import { communityBoard } from './community-board.js';
import { community } from './community.js';
import { companiesUi } from './companies-ui.js';
import { companies } from './companies.js';
import { compare } from './compare.js';
import { imageryTiles, imagerySources, useImageryMetaReader } from './esri-imagery.js';   /* (sat-arcgis-3d) the one place World Imagery's URL is built */
import { countriesUi } from './countries-ui.js';
import { setFigure } from './country-figures.js';   /* (countries-companies) a value's year and source travel with it */
import { loadNECountries, neCountriesPath } from './ne-countries.js';   /* (data-studio) handed to the lazy data studio through IM_HOST — see the note at its getters */
import { dashExtended } from './dash-extended.js';
import { dataLayers } from './data-layers.js';
import { elections } from './elections.js';
import { elevationProfile } from './elevation-profile.js';
import { feedback } from './feedback.js';
import { histPlaces } from './hist-places.js';
import { histId, histStates, maddison } from './history.js';
import { industryWeb } from './industry-web.js';
import { insolation } from './insolation.js';
import { betaPack2, earthSky, gibsScience, landCover, religionLang, timeZones } from './layer-packs.js';
import { layerPreviews } from './layer-previews.js';
import { legal } from './legal.js';
import { annotations, layerHoverPopup, locate, railSeaOverlays, runwaySearch, terrain } from './map-extras.js';
import { mapReadout } from './map-readout.js';
import { arc3d, drawTool, isochrone, isolate, moveShape, objectList, outline, projView, seaRoute } from './map-tools.js';
import { userMapClick } from './map-feature-geometry.js';
import { mapTooltip } from './map-tooltip.js';
import { geojsonUpload, labelPopup, layerPresets, layerRegistry, layerSidebar, share, ticker, viewHash } from './map-ui.js';
import { mobileMapInput } from './mobile-map-input.js';
import { layoutReflow, mobileUI } from './mobile-ui.js';
import { netHealth } from './net-health.js';
import { newsPulse } from './news-pulse.js';   /* (news-intelligence) the News pulse row and its doors; the body (js/news-intel.js) is lazy */
import { newsContext } from './news-context.js';
import { newsFeed } from './news-feed.js';
import { newsSources } from './news-sources.js';
import { newsTimeline } from './news-timeline.js';
import { newsUi } from './news-ui.js';
import { oceanCurrents } from './ocean-currents.js';
import { onboarding, progressCtl } from './onboarding.js';
import { facilities } from './osm-facilities.js';
import { outbreaks } from './outbreaks.js';
import { placeLabels } from './place-labels.js';
import { precipAnnual } from './precip-annual.js';
import { routingOps } from './routing-ops.js';
import { routing } from './routing.js';
import { satProto } from './sat-proto.js';
import { satellite } from './satellite.js';
import { searchGeocode } from './search-geocode.js';
import { space } from './space-approach.js';
import { timeAdmin1 } from './time-admin1.js';
import { timeBorders } from './time-borders.js';
import { toolPanel } from './tool-panel.js';
import { usElections } from './us-elections.js';
import { viewControls } from './view-controls.js';
import { warFronts } from './war-fronts.js';
import { wbLayers } from './wb-layers.js';
import { weatherEC, weatherPanel, wind } from './weather.js';
import { widgets } from './widgets.js';
import { windowManager } from './window-manager.js';
import { workspace } from './workspace.js';
import { worldPacks } from './world-packs-rows.js';
import { IntMapRefData } from './reference-data.js';
import { IntMapTables } from './tables.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
/* (mobile-performance) when a phone may warm the country table — js/boot-stage.js */
import { BootStage } from './boot-stage.js';
import * as bus from './bus.js';
import { setHost } from './host-door.js';   /* (mobile-next) the doors opened by a URL or a delegated tap read the host there */

/* (fetch-deadline-layer) the classic scripts' handle on the fetch clock (js/countries-ui.js, js/routing-ops.js —
   see the end of js/fetch-deadline.js). Assembled HERE because this file is in main alone and imports both
   halves: js/fetch-deadline.js importing js/proxy-fetch.js to publish it put proxy-fetch in a boot request of
   its own (MEASURED eager.requests 9 → 10 — vite.config.js, codeSplitting, has why). Read at call time. */
window.IntMapFetchWithin = { jsonWithin, readWithin, clockFor, isUnobserved };
window.addEventListener('DOMContentLoaded', () => { const _imAppBoot = () => {
  useImageryMetaReader((u) => jsonWithin(u, clockFor(u)));   /* (sat-arcgis-3d) the credit's copyrightText, under the host's fetch clock */
  /* (#R178) THE renderer handle for this file — the same `const GE=()=>window.IntMapGeoEngine` every
     split module already uses. A getter, not the object: the engine is built inside map.on('load'),
     i.e. long after this line runs (#R170 learned that the hard way). */
  const GE=()=>IntMapGeoEngine;
  /* ===== State ===== */
  /* (#R207) 「初回時にはmapではなくsatelliteに。3Dはオフ。」 The base type has never been persisted —
     nothing writes it to `intmap_settings` and nothing reads it back — so this literal IS the state
     every load starts in, and it said 'map'. ⚠ Deliberately NO new persistence: recording a pressed
     button as "the user's choice" is the mistake #R188 made. 3-D is already off (`terrain3D=false`,
     and nothing turns it on at boot) — verified, then left alone. */
  let userTheme='auto', userTZ='auto', currentMapType='sat', currentProj='globe', currentLang='en';
  /* (#R7-i18n) Read the SAVED language up-front, before any legend / option / popup is built. Many
     surfaces bake their text with a `currentLang==='jp'?…:…` ternary at construction time (they predate
     data-i18n), and loadSettings() only ran AFTER they were built — so a Japanese user saw English in
     those spots. Seeding currentLang here makes everything build in the right language from the start. */
  try{ const _s0=JSON.parse(localStorage.getItem('intmap_settings')||'{}'); if(_s0&&IntMapLang.has(_s0.lang)) currentLang=_s0.lang; }catch(_){}   /* (#R38) seed ALL FOUR UI languages up-front. RU was missing here, so a saved Russian setting fell back to English in every construction-time-baked surface until loadSettings re-ran — a real DE/RU "別の言語が混じる" source. */
  /* (#R242) the app's text — the face, a news band's width, the flag webfont — is js/map-typography.js */
  function MT(){ return window.IntMapMapTypography; }
  let isGridOn=false, toolMode=null, measurePoints=[];
  let namesOn=true, countryInfoOn=false, geoLabelsOn=true, poiOn=true;   /* (#R211) 「既定でオン」 — shop/facility/company names are on from the start. Not persisted anywhere, so this literal IS the default (like currentMapType, #R207). It costs nothing below z12: the gate admits only tier 1 there. */  /* (#R41) water/terrain labels now toggle SEPARATELY from place names */   /* (#R186) …and the shop/facility names are a third, independent set (cb-poi) */
  let map=null, markersArray=[], forceHoverLayers=new Set();
  /* ===== (#R170) canDraw() — the ONE predicate the whole app uses before touching the style =====
     "Is it safe to addSource / addLayer RIGHT NOW?" This is NOT the same question as
     `map.isStyleLoaded()`, and conflating the two was the root cause of the reported
     「レイヤーをオンオフしても、時間差で表示されたり表示されなかったりする」.

     MapLibre's isStyleLoaded() means *the style is parsed AND every source cache is fully loaded*.
     Tiles stream continuously while a user pans/zooms, so it is FALSE most of the time during
     ordinary browsing — measured on this app: FALSE for 12 of 14 samples (86%) across a 12 s pan,
     with contiguous false runs of ~2 s. Every `ensureX(){ if(!map.isStyleLoaded()) return false; … }`
     guard and whenStyleReady() therefore refused to build the layer and fell back to waiting for the
     map to go idle (or whenStyleReady's 6 s hard-resolve). Measured toggle-ON → layer painted:
     **4497 ms / 3171 ms when the map was busy vs 189 ms when it happened to be idle** — i.e. the same
     click either paints instantly or seconds later, purely by luck. Toggle-OFF has no such gate, so
     off is instant while on lags: exactly the reported asymmetry.

     addSource/addLayer only need the STYLE OBJECT to be parsed; in-flight tiles are irrelevant
     (verified: adding a source+layer while isStyleLoaded()===false succeeds and the layer is live).
     During a real setStyle() swap (Map ⇄ Satellite) the parsed flag genuinely goes false and back,
     so the guard still protects that window — it just stops firing on ordinary tile traffic. */
  /* (#R178) …and the test itself now lives in the engine (adapter.styleParsed): the fast path was
     reading `map.style._loaded`, a private field of a MapLibre class. This stays as the app's named
     predicate — every call site and window.IntMapCanDraw keep working — but it no longer knows what
     a style object looks like. */
  function canDraw(){ try{ const E=GE(); return !!(E&&E.hasRenderer()&&E.canDraw()); }catch(_){ return false; } }
  window.IntMapCanDraw=canDraw;   /* also reachable from js/ modules that hold no HOST (see IM_HOST.canDraw) */
  let globalData=[], currentMode=null, activeSearchQuery='', statsSort='gdp', statsSortDir='desc';   /* (#R11) no tab auto-selected; (#R102) Countries sort direction (desc/asc) */
  let newsFiltered=[], renderedCount=0, NEWS_BATCH=30;
  let activeDashCategories=new Set(['mil','tech','maritime','geo']);
  let bookmarks=JSON.parse(localStorage.getItem('intmap_bookmarks'))||[];
  let radiusItems=[]; /* multiple radius circles */
  let radiusKm=1000, radiusColor='#007aff', radiusOpacity=0.18;
  let unitMode='both', panelDrag=null, searchMarker=null, liveCursor=null;
  let aiLocateMode=localStorage.getItem('intmap_ai_locate')||'manual'; /* 'manual' | 'auto' */
  let newsLangMode=localStorage.getItem('intmap_news_lang')||'ui';     /* 'ui' | 'multi' */
  /* Individually-selectable news languages (multi mode). ⚠ (#R246) THE NAMES ARE NOT A TABLE: eleven
     `{en:'English',jp:'英語'}` objects made fr/ko/zh/zh-Hans read English for ever (the eleventh shape).
     A language's name in another language is CLDR data the browser already ships — `Intl.DisplayNames`,
     as js/countries-ui.js does for countries — so there is nothing left here to maintain. */
  const NEWS_LANG_CODES=['en','ja','fr','de','es','pt','it','ar','ru','zh','ko'];
  let newsLangs; try{ newsLangs=JSON.parse(localStorage.getItem('intmap_news_langs')||'null'); }catch(_){ newsLangs=null; }
  if(!Array.isArray(newsLangs)||!newsLangs.length) newsLangs=NEWS_LANG_CODES.slice();   /* default: all */
  const KM2MI=0.621371;
  /* (#R22) Fall back to English when a key is missing in the active language (so newly-added DE/RU,
     which only translate the static UI, never render `undefined`). */
  const t=(k)=>{ const o=i18n[currentLang]||i18n.en; const v=o[k]; return (v!==undefined?v:i18n.en[k]); };
  const hasTurf=()=>typeof turf!=='undefined';
  const searchVal=()=>document.getElementById('search-input').value.toLowerCase();
  /* Industry-standard responsive breakpoint (#10): the JS "mobile" test tracks the SAME media
     query the stylesheet uses (Bootstrap/Tailwind-style boundary) via matchMedia, so the script
     and CSS can never disagree by a scrollbar width or a rounding pixel. (ui-layer-owner) The
     boundary is js/ui-device.js's `COMPACT`, the one place js/ writes it, and `isMobile()` is that
     owner's layout answer. */
  const isMobile=()=>window.IntMapDevice.compact();
  /* ⚠⚠ (#R232) 「携帯か」IS A GPU QUESTION AND WIDTH ANSWERS IT WRONG IN LANDSCAPE: an iPhone turned sideways is 844 px, so isMobile() flips false and the renderer gets the DESKTOP settings (MSAA, DPR 3) on the same phone GPU. 「横向きを縦向きと同じ品質設定に揃えてよい」 — asked first. QUALITY asks the device; LAYOUT still asks isMobile(). See DEV-NOTES #R232. */
  /* ══ ⚠⚠⚠ (#R498) …AND #R232 ONLY MOVED THREE OF THEM ═══════════════════════════════════════════
     #R232 established the rule — 「携帯か」 is a question about the DEVICE, and a 768 px media query
     answers it wrong the moment the phone is turned sideways — and then applied it to `antialias`,
     `pixelRatio` and `maxTileCacheSize`. Everything else that is also a device question kept asking
     the WIDTH, so an iPhone in landscape (844 px) still took, all at once:
       · `_hiDPITiles` true → @2x CARTO tiles and the @2x Esri stitch: 512² per tile, FOUR times the
         pixels to decode and upload per tile, on the phone GPU #R232 had just protected;
       · `maxCanvasSize` raised to the GPU's own limit (up to 8192²) instead of the 4096² RAM guard;
       · the per-frame marker-occlusion recompute that #R33 measured as the heaviest per-move work
         and switched off on phones — back on, on every frame of every drag;
       · `_DEM_CACHE_MAX` 560 instead of 140, and the settle-time DEM viewport prefetch.
     They are one question, so they ask one predicate now, and it has the name of the question.
     ⚠ WHAT IS **NOT** MOVED, deliberately. `maxZoom` (18 on phones, 19 elsewhere) is a CAPABILITY,
     not a cost — asked, and the answer was to leave landscape at 19. Every LAYOUT test stays a width
     question because that is what it is about: `isMobile()` drives the sheet, the crosshair and the
     mobile readout, and moving those would leave a landscape phone with NO readout at all (the
     desktop one early-returns when the crosshair owns it, and the crosshair early-returns when it
     does not). `_imTouchPrimary` keeps its own name for the same reason — it answers "click or
     tap", which is a question about the POINTER, not about the GPU. */
  /* ⚠⚠ (#R499) A PHONE WITH A STYLUS IS STILL A PHONE. `!(any-pointer:fine)` was meant to keep a
     touchscreen LAPTOP out, and `(pointer:coarse)` already does that (its primary pointer is the
     mouse) — what it actually excluded was the phone with a fine pointer AS WELL: an S Pen out, a
     Bluetooth mouse paired. Those took the DESKTOP budget on the hardware this list protects.
     ⚠ The third term can only move devices INTO the phone budget, never out of one, and it asks
     the DEVICE the way #R232 chose — `screen`, not the viewport, and the SMALLER of its two
     dimensions, so a phone held sideways answers as it does upright. See DEV-NOTES #R499 §2. */
  const _imPhoneClass=()=>window.IntMapDevice.phoneBudget();   /* (ui-layer-owner) the predicate lives in js/ui-device.js, beside the layout it must not be confused with */
  try{ window._imPhoneClass=_imPhoneClass; }catch(_){}   /* js/ modules that hold no HOST ask through this */
  /* (#R234) the elevation source — hosts, encoding and DEPTH — in one place three files can ask. */
  const _IM_DEM=makeDemSource();
  /* (#R25) Touch-vs-mouse for WORDING (e.g. Köppen "tap/long-press" vs "click/right-click"). isMobile()
     is width-only, so a desktop with a narrow window wrongly got the touch wording. A machine that has a
     fine pointer (a mouse/trackpad) — even a touchscreen laptop — should read as a "click" device. */
  const _imTouchPrimary=()=>window.IntMapDevice.touchPrimary();   /* (ui-layer-owner) js/ui-device.js */
  window._imTouchPrimary=_imTouchPrimary;
  /* ══ (#R200) HOISTED SHIMS FOR THE THREE NAMES THE LAYERS MENU HANDS BACK ═══════════════════════
     ⚠ MEASURED, AND IT KILLED THE BOOT. The layers menu and the layer favourites left this file for
     js/layer-dropdown.js and js/layer-favs.js this round, and the first version took their three
     names back as `const {…} = makeX(…)` AT THE POSITION THE BLOCKS HAD OCCUPIED — line ~1,928 and
     line ~3,720. But `layerCbInfo` / `renderLayerFavs` are ALSO read off IM_HOST by js/map-ui.js,
     which is instantiated at line 1,944: a `const` is in the temporal dead zone until its own line
     runs, so that read threw `ReferenceError: Cannot access … before initialization`, the boot
     aborted there, and IntMapOS / the session persistence / the year-aware Countries tab / the
     premium section were never created at all. A function DECLARATION is hoisted — which is exactly
     what these three were before they moved — so the NAME is available from the first line of the
     closure again and only the IMPLEMENTATION arrives later, at the position the block always had.
     Same shim shape, and same reason, as the six modules at #R168's mount point below. */
  let _IM_LDROP=null, _IM_LFAVS=null, _IM_LABELOCCLUSION=null;
  function _collapseGroup(){ return _IM_LDROP._collapseGroup.apply(this,arguments); }
  function layerCbInfo(){ return _IM_LFAVS.layerCbInfo.apply(this,arguments); }
  function renderLayerFavs(){ return _IM_LFAVS.renderLayerFavs.apply(this,arguments); }
  /* …and the marker occluder, for the same reason: IM_HOST publishes it, the map event wiring calls
     it on every `move`, and both would be reaching for a const that its own line had not run yet. */
  function updateOcclusion(){ return _IM_LABELOCCLUSION.updateOcclusion.apply(this,arguments); }
  /* ===== (#R163) IM_HOST — the HOST INTERFACE every split-out module receives =====
     All of this app's code lives inside ONE DOMContentLoaded closure, so the names declared at its
     top level are closure variables, NOT globals. A block moved into js/ simply loses them — and
     because soft dependencies here are written as `typeof X!=='undefined'` inside try/catch, that
     loss is SILENT: no error, the branch is just skipped and the feature quietly disappears (#R162
     lost the Area-Monitors radius capture exactly that way). So a split-out module is a FACTORY,
     called at the spot the original block occupied:
         window.IntMapX = window.IntMapModules.x(map, IM_HOST);
     and it reads everything it needs from this one object. #R162 gave the (since retired) area-monitors module a private host
     object; #R163 promotes it to the project-wide convention so the next module costs nothing.

     EVERY member is a getter, deliberately, for two independent reasons:
       · LIVE — currentLang/currentUser/currentProj/currentMapType/terrain3D/radiusItems/countryGeo are
         all REASSIGNED at runtime (language switch, login, projection change, 3D toggle,
         clearAllRadius(), the boundary file finishing its load). A captured copy freezes at factory
         time and the module then reads a dead value for the rest of the session — silently.
       · LAZY — a getter body does not run until it is read, so this object can sit here near the top
         of the closure while naming `const`s and `let`s that are declared much further down
         (currentUser is ~13k lines below). No temporal-dead-zone hazard, whatever the order.
     `map` stays a separate first argument: it is assigned exactly once at boot and every module body
     refers to it by the bare name. See Architecture.md §3.1.

     (#R165) READ-WRITE members — the ONLY exception to getter-only, introduced for the Atlas kernel
     (js/atlas-console.js): Atlas actions WRITE five closure variables (theme/units/radius/measure
     state). The variable itself stays here in index.html as the single source of truth; the module
     writes THROUGH the host (`HOST.radiusKm=v` runs the setter, which assigns the closure variable),
     so index.html code and module code keep reading the same live value. Every RW member is a
     `get x(){…}, set x(v){ x=v; }` pair on ONE line; everything else stays getter-only.
     tests/atlas-console-kernel-checks.test.mjs (#R165) pins the RW list to exactly these five. */
  function countryShape(geo,iso3){ return countryShapeOnMap(GE(),countryGeo,geo,iso3); }
  const IM_HOST={
    /* mutable UI / session state */
    get lang(){ return currentLang; },              get user(){ return currentUser; },
    get mode(){ return currentMode; },              get proj(){ return currentProj; },
    get mapType(){ return currentMapType; },        get terrain3D(){ return terrain3D; },
    get radiusItems(){ return radiusItems; },
    /* datasets — countryGeo is REPLACED when the boundary file lands; countryStats is filled in place */
    get countryGeo(){ return countryGeo; },         get countryStats(){ return countryStats; },
    /* (#R200) the news/dashboard markers, for js/label-occlusion.js. A getter and not a captured copy
     * for the usual reason and a real one: clearMarkers() REPLACES the array, so a module holding the
     * old one would go on hiding markers that are no longer on the map. */
    get markersArray(){ return markersArray; },
    /* stable helpers (function declarations / consts — never rebound, but still getters for the reasons above) */
    /* (#R170) canDraw = "is it safe to addSource/addLayer right now?" — see the declaration above for why
     * that is NOT the same question as map.isStyleLoaded(). */
    get canDraw(){ return canDraw; },
    /* ⚠ (#R195) the one value js/sat-proto.js cannot inherit — see that file's header for why
     * letting it arrive undefined would stop @2x for everybody with nothing in the console. */
    get hiDPITiles(){ return _hiDPITiles; },
    get isMobile(){ return isMobile; },             get t(){ return t; },
    get cName(){ return cName; },                   get searchVal(){ return searchVal; },
    get loadCountryData(){ return loadCountryData; }, get resolveCountryId(){ return resolveCountryId; },
    /* (data-studio) the Natural Earth loader the country table uses, for the lazy data studio (js/data-studio.js): a static import of
     * js/ne-countries.js from a lazy chunk costs every session two start-up requests (the note in js/data-studio.js) */
    get loadNECountries(){ return loadNECountries; }, get neCountriesPath(){ return neCountriesPath; },
    /* (isolate-outline-geometry) a country's shape as this map draws it — the polygon whose land frontier is the visible border
     * (js/frontier-fit.js). Atlas's country highlight (a lazy chunk) reaches it here for the same reason as loadNECountries above. */
    get countryShape(){ return countryShape; },
    get showCountryDetail(){ return showCountryDetail; }, get renderStats(){ return renderStats; },
    get renderCompareFixed(){ return renderCompareFixed; }, get applyTheme(){ return applyTheme; },
    get makeDraggable(){ return makeDraggable; },   get bringToFront(){ return bringToFront; },
    /* (map-next) distTXT: the same measurement as plain text — js/my-map.js writes it through the encoder */
    get distHTML(){ return distHTML; },             get distTXT(){ return distTXT; },             get imToast(){ return imToast; },
    get aiToast(){ return aiToast; },               get satToast(){ return satToast; },
    get requireLogin(){ return requireLogin; },     get openAuthModal(){ return openAuthModal; },
    /* ── (#R164) members added for the third split (data-layers / workspace / widgets / wb-layers,
     *    beta-overlays / cameras). Same rule as above: EVERY member is a getter. ── */
    /* mutable — reassigned at runtime, so a captured copy would go silently stale */
    get userTZ(){ return userTZ; },
    /* (#R311) moved to js/map-tooltip.js → the #R198 delegating form: it holds no value at all. */
    get mapTooltipEl(){ return window.IntMapMapTooltip.element(); },     get globalData(){ return globalData; },
    get newsFeatures(){ return newsFeatures; },     get renderUI(){ return renderUI; },
    /* stable helpers and tables (never rebound — getters anyway, see LAZY above) */
    get i18n(){ return i18n; },                     get escapeHtml(){ return escapeHtml; },
    get fmtPc(){ return fmtPc; },                   get fmtMoney(){ return fmtMoney; },
    get fmtTemp(){ return fmtTemp; },               get convTempText(){ return convTempText; },
    get addCountryLayers(){ return addCountryLayers; }, get ensureMapTooltip(){ return ensureMapTooltip; },
    get ensureTerrainSource(){ return ensureTerrainSource; }, get positionTooltip(){ return positionTooltip; },
    get renderCoordReadout(){ return renderCoordReadout; }, get _collapseGroup(){ return _collapseGroup; },
    /* (#R498) js/mobile-map-input.js reaches these three through the host rather than inheriting them */
    get updateLayerReadout(){ return updateLayerReadout; }, get handleMapClick(){ return handleMapClick; }, get showContextMenu(){ return showContextMenu; },
    get _imTouchPrimary(){ return _imTouchPrimary; }, get fetchData(){ return fetchData; },
    get loadCommunity(){ return loadCommunity; },   get registerWindow(){ return registerWindow; },
    get renderCompanies(){ return renderCompanies; }, get renderDashboard(){ return renderDashboard; },
    get setMode(){ return setMode; },               get startNews(){ return startNews; },      get newsFeatureOf(){ return newsFeatureOf; },
    get computeFilteredNews(){ return computeFilteredNews; },
    /* ── (#R165) members added for the Atlas-kernel split (js/atlas-console.js). ── */
    /* READ-WRITE — the console's Atlas actions assign these five (theme/units/radius/measure state).
     * The closure variable stays the single source of truth; `HOST.x=v` writes it through the
     * setter. Get+set pairs on ONE line each; the RW list is pinned by tests/atlas-console-kernel-checks.test.mjs (#R165). */
    get measurePoints(){ return measurePoints; },   set measurePoints(v){ measurePoints=v; },   get measureReading(){ return measureReading; },
    get radiusColor(){ return radiusColor; },       set radiusColor(v){ radiusColor=v; },
    get radiusKm(){ return radiusKm; },             set radiusKm(v){ radiusKm=v; },
    get unitMode(){ return unitMode; },             set unitMode(v){ unitMode=v; },
    get userTheme(){ return userTheme; },           set userTheme(v){ userTheme=v; },
    /* mutable — reassigned at runtime, read-only for modules (getter as ever) */
    get newsDate(){ return newsDate; },             get toolMode(){ return toolMode; },
    get userPins(){ return userPins; },
    /* stable helpers (never rebound — getters anyway, see LAZY above) */
    get _aiLangName(){ return _aiLangName; },       get addEdgeResize(){ return addEdgeResize; },
    get addPin(){ return addPin; },                 get aiGate(){ return aiGate; },   get aiDev(){ return aiDev; },
    get aiLimitMsg(){ return aiLimitMsg; },         get aiLoginMsg(){ return aiLoginMsg; },
    get aiParseJSON(){ return aiParseJSON; },       get aiQuotaBlocked(){ return aiQuotaBlocked; },
    get aiToday(){ return aiToday; },
    get aiUsage(){ return aiUsage; },               get aiUsesLeft(){ return aiUsesLeft; },
    get applyAccent(){ return applyAccent; },       get askAI(){ return askAI; },
    get askAIJSON(){ return askAIJSON; },           get askAIJSONEnvelope(){ return askAIJSONEnvelope; }, get askAIGloss(){ return askAIGloss; },
    get clearAllPins(){ return clearAllPins; },     get compressImage(){ return compressImage; },
    get diskFillPolys(){ return diskFillPolys; },   get exitTool(){ return exitTool; },
    get localFuzzyPlaces(){ return localFuzzyPlaces; }, get parseDate(){ return parseDate; },
    /* (ux-next) goToLocalPlace: one row of localFuzzyPlaces, flown the way the result list flies it — js/command-palette.js */
    get goToLocalPlace(){ return goToLocalPlace; },
    get refreshTool(){ return refreshTool; },       get saveSettings(){ return saveSettings; },
    get setGrid(){ return setGrid; },               get setLang(){ return setLang; },
    get setTool(){ return setTool; },               get updateToolPanel(){ return updateToolPanel; },
    get ymdISO(){ return ymdISO; },
    /* ── (#R166) members added for the fifth split (map-tools / sims / weather / layer-packs /
     *    analysis-panels / map-ui / playground — 41 factories across 7 files). ── */
    /* READ-WRITE — the Playground hub (js/playground.js) takes the whole screen over: entering World
     * Explorer clears the active sidebar tab and hides the satellite controller, so it assigns both.
     * `mode` already has its live getter above with the rest of the mutable state; this is its write
     * half. The RW list (now seven) is pinned by tests/atlas-console-kernel-checks.test.mjs (#R165). */
    set mode(v){ currentMode=v; },
    get satPanelDismissed(){ return satPanelDismissed; }, set satPanelDismissed(v){ satPanelDismissed=v; },
    /* mutable — reassigned at runtime (layer toggles rebind namesOn/bordersOn; rebuildGeoIndex
     * REPLACES geoDB whenever the gazetteer is rebuilt), so a captured copy would go stale */
    get namesOn(){ return namesOn; },               get bordersOn(){ return bordersOn; },
    get geoDB(){ return geoDB; },
    /* stable helpers (never rebound — getters anyway, see LAZY above) */
    get areaHTML(){ return areaHTML; },             get areaTXT(){ return areaTXT; },             get ringArea(){ return ringArea; },
    get fmtLL(){ return fmtLL; },                   get hasTurf(){ return hasTurf; },
    get demElevAt(){ return demElevAt; },           get demElevBilinear(){ return demElevBilinear; },
    get _demZoomForSpan(){ return _demZoomForSpan; }, get warmDEMTiles(){ return warmDEMTiles; }, get demSnapshot(){ return demSnapshot; }, get demTilePoints(){ return demTilePoints; }, get releaseDEMHold(){ return releaseDEMHold; }, get demVoidStats(){ return demVoidStats; },
    get layerCbInfo(){ return layerCbInfo; },       get renderLayerFavs(){ return renderLayerFavs; },
    get removePin(){ return removePin; },           get setupIntelLayers(){ return setupIntelLayers; },
    /* ── (#R167) members added for the sixth split (legal / feedback / onboarding / mobile-ui /
     *    news-timeline / dash-extended / map-extras — 15 factories across 7 files). ── */
    /* READ-WRITE — two new owners. js/news-timeline.js REPLACES the news arrays when the clock moves
     * (a different day is a different set of articles), and js/dash-extended.js assigns the
     * IndexedDB-cached card list back into extendedDashDB on a cold start. Both variables stay
     * declared in index.html as the single source of truth; the RW list (now ten) is pinned by
     * tests/atlas-console-kernel-checks.test.mjs (#R165). globalData and newsFeatures already have their live getters above
     * with the rest of the mutable state, so these two lines are only their write halves. */
    set globalData(v){ globalData=v; },             set newsFeatures(v){ newsFeatures=v; },
    get extendedDashDB(){ return extendedDashDB; }, set extendedDashDB(v){ extendedDashDB=v; },
    /* mutable — reassigned at runtime (setGrid() flips isGridOn, the countries checkbox flips
     * countryInfoOn), so a captured copy would go stale */
    get isGridOn(){ return isGridOn; },             get countryInfoOn(){ return countryInfoOn; },
    /* stable helpers (never rebound — getters anyway, see LAZY above). DB is `const DB=window.sb`
     * declared ~1,300 lines below js/feedback.js's call site, so that module reads HOST.DB at USE
     * time and never binds it at factory time — binding it would land in that const's dead zone. */
    get DB(){ return DB; },                         get ensurePlaceLabels(){ return ensurePlaceLabels; },
    get applyLabelLang(){ return applyLabelLang; }, get applySidebarStyle(){ return applySidebarStyle; },
    get loadDashFromSupabase(){ return loadDashFromSupabase; }, get diskOutlineLines(){ return diskOutlineLines; },
    /* ── (#R168) members added for the seventh split (countries-ui / news-ui / companies-ui /
     *    tool-panel / auth-ui / community — six SUBJECT modules carved out of the core). ── */
    /* READ-WRITE — each of these is state that the subject owning it is the one to change: the
     *  country loader latches its promise, the tool panel writes the live tool/radius state, auth
     *  replaces currentUser on every session change, the community feed owns its filters. The
     *  variables stay declared here as the single source of truth; the owner of each member is
     *  pinned by tests/atlas-console-kernel-checks.test.mjs (#R165) — widened in #R168 to an owner SET, because bookmarks
     *  and the radius/measure state genuinely have two writers each. */
    get _coTimeDeb(){ return _coTimeDeb; }, set _coTimeDeb(v){ _coTimeDeb=v; },
    get _coTimeWired(){ return _coTimeWired; }, set _coTimeWired(v){ _coTimeWired=v; },
    get bookmarks(){ return bookmarks; }, set bookmarks(v){ bookmarks=v; },
    get commCatFilter(){ return commCatFilter; }, set commCatFilter(v){ commCatFilter=v; },
    get commInView(){ return commInView; }, set commInView(v){ commInView=v; },
    get commSearch(){ return commSearch; }, set commSearch(v){ commSearch=v; },
    get communityAddArmed(){ return communityAddArmed; }, set communityAddArmed(v){ communityAddArmed=v; },
    get communitySort(){ return communitySort; }, set communitySort(v){ communitySort=v; },
    get countryDataLoaded(){ return countryDataLoaded; }, set countryDataLoaded(v){ countryDataLoaded=v; },
    get countryDataPromise(){ return countryDataPromise; }, set countryDataPromise(v){ countryDataPromise=v; },
    get dashFeatures(){ return dashFeatures; }, set dashFeatures(v){ dashFeatures=v; },
    get geoRaw(){ return geoRaw; }, set geoRaw(v){ geoRaw=v; },
    get pendingPostLoc(){ return pendingPostLoc; }, set pendingPostLoc(v){ pendingPostLoc=v; },
    get radiusOpacity(){ return radiusOpacity; }, set radiusOpacity(v){ radiusOpacity=v; },
    get renderedCount(){ return renderedCount; }, set renderedCount(v){ renderedCount=v; },
    get replyingTo(){ return replyingTo; }, set replyingTo(v){ replyingTo=v; },
    /* write halves only — these three already have their live getters above with the rest of the
     *  mutable state (same shape as `mode` in #R166 and globalData/newsFeatures in #R167). */
    set countryGeo(v){ countryGeo=v; }, set user(v){ currentUser=v; }, set toolMode(v){ toolMode=v; },
    /* mutable — reassigned at runtime, read-only for these modules (live getters as ever) */
    get activeSearchQuery(){ return activeSearchQuery; }, get coFilterOpen(){ return coFilterOpen; },
    get coFilters(){ return coFilters; }, get coSort(){ return coSort; }, get coSortDir(){ return coSortDir; },
    get commCaps(){ return commCaps; }, get communityPosts(){ return communityPosts; },
    get liveCursor(){ return liveCursor; }, get measureSnapClose(){ return measureSnapClose; },
    get newsFiltered(){ return newsFiltered; }, get newsLangMode(){ return newsLangMode; },
    get statsFilterOpen(){ return statsFilterOpen; },
    get statsFilters(){ return statsFilters; }, get statsSort(){ return statsSort; },
    get statsSortDir(){ return statsSortDir; },
    /* stable helpers and tables (never rebound — getters anyway, see LAZY above) */
    get COMM_CATEGORIES(){ return COMM_CATEGORIES; }, get NEWS_BATCH(){ return NEWS_BATCH; },
    get _aiAreaSummarize(){ return _aiAreaSummarize; }, get _coL(){ return _coL; }, get _coName(){ return _coName; },
    get _companiesSearchVal(){ return _companiesSearchVal; }, get _gcRingUnwrapped(){ return _gcRingUnwrapped; },
    get _newsHasForeignLang(){ return _newsHasForeignLang; }, get _respreadNews(){ return _respreadNews; },
    get _sfL(){ return _sfL; }, get _splitLineToWindows(){ return _splitLineToWindows; },
    get _splitPolyToWindows(){ return _splitPolyToWindows; }, get _syncToolBtns(){ return _syncToolBtns; },
    get activeDashCategories(){ return activeDashCategories; }, get aiEsc(){ return aiEsc; },
    get aiFetchUsage(){ return aiFetchUsage; }, get aiReady(){ return aiReady; }, get aiRefreshUsage(){ return aiRefreshUsage; }, get aiUsageSummary(){ return aiUsageSummary; },
    get aiSetBtnBusy(){ return aiSetBtnBusy; }, get aiSyncFeatureButtons(){ return aiSyncFeatureButtons; },
    get applyCountryVisibility(){ return applyCountryVisibility; }, get applyPinMode(){ return applyPinMode; },
    get bearingDeg(){ return bearingDeg; }, get clearMarkers(){ return clearMarkers; },
    /* (#R435) one reading surface — one way in, one way out */
    get closeReaderPane(){ return closeReaderPane; }, get enterReaderPane(){ return enterReaderPane; },
    /* (#R451) …and one bar, so an exit cannot exist on one surface and be missing from another */
    get readerBar(){ return readerBar; },
    get coCompareSet(){ return coCompareSet; },
    get commCatLabel(){ return commCatLabel; }, get commCollapsed(){ return commCollapsed; },
    get compareSet(){ return compareSet; }, get compassDir(){ return compassDir; },
    get ensureBordersLayer(){ return ensureBordersLayer; }, get ensureLabelPill(){ return ensureLabelPill; },
    get escForReader(){ return escForReader; }, get hideCountryInfo(){ return hideCountryInfo; },
    get hideMeasureTip(){ return hideMeasureTip; }, get loadGdpPPP(){ return loadGdpPPP; }, get reapplyPPP(){ return _reapplyPPP; },
    get loadNewsFromSupabase(){ return loadNewsFromSupabase; }, get newsTitleHTML(){ return newsTitleHTML; },
    get openComposeModal(){ return openComposeModal; }, get openPinPopup(){ return openPinPopup; },
    get pushCommunityFeatures(){ return pushCommunityFeatures; }, get rebuildGeoIndex(){ return rebuildGeoIndex; },
    get recordLogin(){ return recordLogin; }, get refreshNewsPill(){ return refreshNewsPill; },
    get renderCoCompareFixed(){ return renderCoCompareFixed; }, get renderCommList(){ return renderCommList; },
    get satHasKey(){ return satHasKey; }, get satProviderById(){ return satProviderById; },
    /* (#R196) js/tile-warm.js builds the prefetch URLs from it */
    get satBuildTiles(){ return satBuildTiles; },
    get satRenderController(){ return satRenderController; }, get satRevertToFallback(){ return satRevertToFallback; },
    get satState(){ return satState; }, get scheduleNewsDeclutter(){ return scheduleNewsDeclutter; },
    get setupCommunityLayer(){ return setupCommunityLayer; }, get showCoCompare(){ return showCoCompare; },
    get totalDistance(){ return totalDistance; }, get updateAccountButton(){ return updateAccountButton; },
    get updateOcclusion(){ return updateOcclusion; },
    /* ── (#R169) members added for the eighth split — eleven SUBJECT modules (satellite, ai-core,
     *    place-labels, window-manager, search-geocode, news-context, news-feed, article-reader,
     *    community-board, map-readout, elevation-profile). Same rule as ever: getter-only unless the
     *    module is the OWNER of the state, in which case it gets the write half too. ── */
    /* READ-WRITE — each name below is written by exactly the module that owns the subject: the
     * satellite controller owns its provider/error state, the search box owns its result marker,
     * the gazetteer builder replaces geoDB, the news feed replaces the article arrays, the reader
     * owns its open/current article, the community board owns its post cache and compose draft, and
     * the readout/graticule owns the cursor + grid + measure state. The variable itself stays
     * declared in index.html as the single source of truth; `HOST.x=v` runs the setter, so
     * index.html and the module always read the same live value. Pinned by tests/atlas-console-kernel-checks.test.mjs (#R165). */
    get _crLat(){ return _crLat; }, set _crLat(v){ _crLat=v; },
    get _crLng(){ return _crLng; }, set _crLng(v){ _crLng=v; },
    get _elevSeq(){ return _elevSeq; }, set _elevSeq(v){ _elevSeq=v; },
    get composeCat(){ return composeCat; }, set composeCat(v){ composeCat=v; },
    get composeEditId(){ return composeEditId; }, set composeEditId(v){ composeEditId=v; },
    get elevTimer(){ return elevTimer; }, set elevTimer(v){ elevTimer=v; },
    get lastElev(){ return lastElev; }, set lastElev(v){ lastElev=v; },
    get lastLayerVal(){ return lastLayerVal; }, set lastLayerVal(v){ lastLayerVal=v; },
    get panelDrag(){ return panelDrag; }, set panelDrag(v){ panelDrag=v; },
    get pendingImg(){ return pendingImg; }, set pendingImg(v){ pendingImg=v; },
    get readerCurrent(){ return readerCurrent; }, set readerCurrent(v){ readerCurrent=v; },
    get readerOpen(){ return readerOpen; }, set readerOpen(v){ readerOpen=v; },
    get satActive(){ return satActive; }, set satActive(v){ satActive=v; },
    get satAutoBackoff(){ return satAutoBackoff; }, set satAutoBackoff(v){ satAutoBackoff=v; },
    get satErrCount(){ return satErrCount; }, set satErrCount(v){ satErrCount=v; },
    get satLastGood(){ return satLastGood; }, set satLastGood(v){ satLastGood=v; },
    get searchMarker(){ return searchMarker; }, set searchMarker(v){ searchMarker=v; },
    /* write halves only — these already have their live getters above with the rest of the mutable state */
    set commCaps(v){ commCaps=v; },
    set communityPosts(v){ communityPosts=v; },
    set geoDB(v){ geoDB=v; },
    set isGridOn(v){ isGridOn=v; },
    set measureSnapClose(v){ measureSnapClose=v; },
    set newsFiltered(v){ newsFiltered=v; },
    /* read-only for these modules (live getters as ever) */
    /* (#R198) BUILTIN_GAZETTEER asks js/gazetteer.js on every read rather than closing over one
     * snapshot: the world rows (data/gazetteer-world.json) arrive after boot, and a captured object
     * would be the pre-#R198 table forever. */
    get AI_FREE_DAILY(){ return AI_FREE_DAILY; }, get BUILTIN_GAZETTEER(){ return window.IntMapGazetteer.index(); },
    get SAT_PROVIDERS(){ return SAT_PROVIDERS; },
    get SNAP_PX(){ return SNAP_PX; }, get USE_SERVER_NEWS(){ return USE_SERVER_NEWS; }, get NEWS_EVENT_MODE(){ return NEWS_EVENT_MODE; }, get newsSurfaceMode(){ return newsSurfaceMode; },
    get _DEMONYM_GZ(){ return _DEMONYM_GZ; }, get _DEM_CACHE_MAX(){ return _DEM_CACHE_MAX; }, get _DEM_LEASE_MAX(){ return _DEM_LEASE_MAX; },
    get _ORG_GZ(){ return _ORG_GZ; }, get _pubMatchers(){ return _pubMatchers; },
    get _spreadDupNewsPins(){ return _spreadDupNewsPins; }, get _stabIdx(){ return _stabIdx; },
    get _wsNewsHidden(){ return _wsNewsHidden; }, get aiButtonSyncers(){ return aiButtonSyncers; },
    get aiConfig(){ return aiConfig; }, get aiReport(){ return aiReport; },
    get aiVisionReady(){ return aiVisionReady; }, get aiWaitMapIdle(){ return aiWaitMapIdle; },
    get analyzeContext(){ return analyzeContext; }, get appendNewsBatch(){ return appendNewsBatch; },
    get elevText(){ return elevText; }, get fetchBathymetry(){ return fetchBathymetry; },
    get fetchViaProxy(){ return fetchViaProxy; }, get fmtElevVal(){ return fmtElevVal; },
    get forceHoverLayers(){ return forceHoverLayers; }, get geoLabelsOn(){ return geoLabelsOn; }, get poiOn(){ return poiOn; },
    get mapLabelsViaVector(){ return mapLabelsViaVector; }, get newsLangs(){ return newsLangs; },
    get renderCommunity(){ return renderCommunity; }, get renderReaderMode(){ return renderReaderMode; },
    get satKeys(){ return satKeys; }, get showComposeImgPreview(){ return showComposeImgPreview; },
    get wireCommList(){ return wireCommList; }
  };
  setHost(IM_HOST);
  /* (atlas-knowledge) the Settings row «Atlas knowledge» (js/atlas-knowledge-prefs.js) needs to know whether a reader is signed in before it offers the account copy, and runs before Atlas is loaded */
  window.IntMapKnowledgeHost=()=>IM_HOST;

  /* ===== i18n ===== */
  /* (#R162) moved to js/i18n.js — see Architecture.md "File layout". */
  const i18n=window.IntMapI18N;
  try{ window.i18n=i18n; }catch(_){}   /* (#R84) expose for language-coverage tooling */
  /* (#R84) filled RU/ES to 100 % of the UI keys; (#R221) those keys are js/locales/ui.<code>.js now, so
     the merge that used to sit here is gone. (#R252) its empty `try{}catch{}` husk went with it. */
  function updateI18n(){
    /* (#R22) Merge English under the active language so DE/RU (static-UI only) fall back cleanly. */
    const base=i18n.en, lang=i18n[currentLang]||base, d=(currentLang==='en')?base:Object.assign({},base,lang);
    document.querySelectorAll('[data-i18n]').forEach(el=>{ if(d[el.getAttribute('data-i18n')]!==undefined) el.innerText=d[el.getAttribute('data-i18n')]; });
    document.querySelectorAll('[data-i18n-ph]').forEach(el=>{ if(d[el.getAttribute('data-i18n-ph')]!==undefined) el.placeholder=d[el.getAttribute('data-i18n-ph')]; });
    document.querySelectorAll('[data-i18n-title]').forEach(el=>{ if(d[el.getAttribute('data-i18n-title')]!==undefined) el.title=d[el.getAttribute('data-i18n-title')]; });
    /* ⚠⚠ (#R240) THE FOURTH ATTRIBUTE — `aria-label`. It had no key at all, so every screen-reader
       label and every icon-only control's accessible name was English in all nine languages. It is
       the same one-line mechanism as the three above; what was missing was the line.
       See scripts/i18n-attr-audit.mjs, which is the gate that stops a fifth one being forgotten. */
    document.querySelectorAll('[data-i18n-aria]').forEach(el=>{ if(d[el.getAttribute('data-i18n-aria')]!==undefined) el.setAttribute('aria-label',d[el.getAttribute('data-i18n-aria')]); });
    document.querySelectorAll('[data-i18n-alt]').forEach(el=>{ if(d[el.getAttribute('data-i18n-alt')]!==undefined) el.setAttribute('alt',d[el.getAttribute('data-i18n-alt')]); });
    /* (#R249) the fifteenth surface — the document's own <title>/<meta description>. The whole of it
       lives in js/lang-registry.js's syncDocument (that file already owns `lang` and the keyed
       table, and this file has a ceiling — [[intmap-recurring-lessons]] K). */
    try{ IntMapLang.syncDocument(currentLang); }catch(_){}
    document.getElementById('text-settings').innerText=d.settings; document.getElementById('modal-title').innerText=d.modalTitle;
    document.getElementById('lbl-theme').innerText=d.lblTheme; document.getElementById('lbl-tz').innerText=d.lblTz;
    { const tzs=document.getElementById('setting-tz-search'); if(tzs) tzs.placeholder=d.tzSearch;   /* (#R459) no English fallback: keyed() puts en under every language */ }
    document.getElementById('opt-theme-auto').innerText=d.optAuto;
    /* ⚠ (#R466) a relabel of `#opt-tz-auto` stood here — an id index.html lost in #R18, so it found nothing and 「Local (System Default)」 stayed English all session. The combo is rebuilt from `intmap-lang` now (wireTzSearch). */
    if(toolMode) updateToolPanel();
    try{ if(currentMapType==='sat'){ satRenderController(); satRefreshReadout(); } }catch(_){}
    try{ if(window._imSyncMobile) window._imSyncMobile(); }catch(_){}   /* (#R8) mobile proxy buttons follow every language change */
    try{ window.dispatchEvent(new Event('intmap-lang')); }catch(_){}     /* (#R8c) lets modules (wind time pill, etc.) re-localize */
    /* re-evaluate place-label language + basemap on EN/JP switch (retry on idle if style busy) */
    try{ applyTheme(); if(!GE().ready()) GE().events.once('idle',()=>{ try{ applyTheme(); }catch(_){} }); }catch(_){}
    try{ if(typeof updateAccountButton==='function') updateAccountButton(); }catch(_){}
    try{ if(typeof renderNewsLangChecks==='function') renderNewsLangChecks(); }catch(_){}
    renderUI();
  }
  /* (#R169) moved verbatim to js/place-labels.js — see Architecture.md §3.1. */

  /* ===== Theme ===== */
  let bordersOn=true;   /* (#R40) Country borders DEFAULT ON per request. The lazy-create + retry path (R39) now draws them reliably on first load, so the default is honoured (see the startup dispatch after _wireRef). */
  /* (#R94g) ONE source of truth for the "Country borders" display so the SAME toggle governs BOTH the modern
     boundary line AND the clock-driven historical borders (imtb-*) — one feature, one switch. While travelling
     the modern line + modern country labels hide and the era's borders + names show; at Now the modern set
     returns. This replaced the two layers fighting each other (which fast-blinked when the toggle was flipped). */
  let _imbOfmWas=null;
  window._applyBorders=function(){ try{ if(!GE().hasRenderer()||!GE().hasRenderer()) return;
    const TB=window.IntMapTimeBorders, traveling=!!(TB&&TB.active&&TB.active());
    const bon=!!bordersOn;
    /* modern boundary line: only when NOT travelling (and the toggle is on). */
    ['borders-only-line','borders-only-casing'].forEach(id=>{ if(GE().layers.has(id)) GE().layers.setLayout(id,'visibility',(bon&&!traveling)?'visible':'none'); });   /* (#R210) casing follows the border */
    /* (#R94l) era borders + names show WHENEVER travelling — the whole point of moving the clock is to see them
       (not gated by the modern-border toggle, which previously left the map border-less). */
    ((TB&&TB.layerIds)||[]).forEach(id=>{ if(GE().layers.has(id)) GE().layers.setLayout(id,'visibility',traveling?'visible':'none'); });
    /* modern country labels off while travelling — the era names come from imtb-lbl. */
    /* (hist-border-labels) …except the countries the date draws as today's: js/time-borders.js `countryNames` narrows the layer to them */
    if(GE().layers.has('ofm-country')){ if(traveling){ if(_imbOfmWas===null){ try{ _imbOfmWas=GE().layers.getLayout('ofm-country','visibility')||'visible'; }catch(_){ _imbOfmWas='visible'; } } if(TB.countryNames) TB.countryNames(_imbOfmWas==='visible'); else GE().layers.setLayout('ofm-country','visibility','none'); }
      else if(_imbOfmWas!==null){ try{ TB&&TB.countryNames&&TB.countryNames(false); }catch(_){} GE().layers.setLayout('ofm-country','visibility',_imbOfmWas); _imbOfmWas=null; } }
    /* CARTO nolabels still contains modern boundaries; use physical vector geography. */
    try{ ensurePlaceLabels();
      const mc=window.imMapColor||'auto';
      window.IntMapHistoricalBasemap.apply(GE(),{active:traveling,sat:currentMapType==='sat',
        light:mc==='light'||(mc!=='dark'&&document.documentElement.getAttribute('data-theme')==='light'),
        labels:IM_HOST.namesOn&&!mapLabelsViaVector()});
    }catch(_){}
  }catch(_){} };
  /* (#R199) ↳ js/theme-sky.js — the UI theme, the basemap pair and the real sky/atmosphere.
     Moved whole; the three names below are what the rest of this file still calls. */
  const { applyTheme, _applySkyAtmosphere, _skyFollowCamera } = makeThemeSky(IM_HOST, { GE, applyLabelLang, canDraw, ensurePlaceLabels, mapLabelsViaVector, satRefreshReadout, satRenderController });
  /* ===== Language-aware vector place labels (OpenFreeMap, free, no key) ===== */
  /* (#R21) Map mode now ALWAYS uses the same crisp OFM vector labels as satellite mode ("mapを選択した
     際も、同じ地名ラベルにして。（mapの旧来の地名ラベルは廃止）") — the labeled carto base is retired, the
     basemap is always the _nolabels variant, and because the labels are vector layers the
     label-raise self-heal keeps them above EVERY data layer. */
  function mapLabelsViaVector(){ return true; }
  /* (#R169) moved verbatim to js/place-labels.js — see Architecture.md §3.1. */
  /* (#R64/#R67) the water label-anchor index — pinning belongs to js/place-labels.js, which is the only
     reader; the Map itself lives here because IM_HOST hands it over. (#R252) its explanation and the
     `window._imLabelStats` diagnostics moved there with the rest of the subject. */
  const _stabIdx={water:new Map()};
  /* (#R169) moved verbatim to js/place-labels.js — see Architecture.md §3.1. */
  window.applyLabelLang=applyLabelLang;
  /* (#R167) moved verbatim to js/tables.js — see Architecture.md §3.1. */
  const {SAT_PROVIDERS}=IntMapTables;
  /* Default to YESTERDAY — the freshest near-real-time imagery that is essentially always
     processed. If a chosen day isn't ready yet, satOnError steps back automatically (below). */
  const satDefaultDay=new Date(Date.now()-1*864e5).toISOString().slice(0,10);
  let satState={ providerId:'esri', day:satDefaultDay, year:2024, opacity:1 };
  let satActive=-1, satErrCount=0, satLastGood='esri', satAutoBackoff=0;
  /* (#R101) default CLOSED on desktop — switching to Satellite must NOT auto-pop the provider/date panel
     ("衛星画像ポップアップが出るのは不要"). Re-clicking the active Satellite button opens it on demand.
     On mobile the panel lives inside the tools sheet, so it stays available there regardless. */
  let satPanelDismissed=true;   /* desktop floating panel: open only when the user asks for it */
  let satKeys={}; try{ satKeys=JSON.parse(localStorage.getItem('intmap_sat_keys')||'{}')||{}; }catch(_){ satKeys={}; }
  /* (#R169) moved verbatim to js/satellite.js — see Architecture.md §3.1. */
  /* (#R169) moved verbatim to js/satellite.js — see Architecture.md §3.1. */
  /* Debug aid (same spirit as window.__imap / window.refreshDatedLayer): inspect the sat engine. */
  try{ window.__sat={ providers:SAT_PROVIDERS, state:satState, keys:()=>satKeys, build:satBuildTiles, hasKey:satHasKey,
    render:satRenderController, apply:satApply, select:satSelectProvider, setOpacity:satSetOpacity, step:satStepDay,
    chip:satChipHTML, capture:satCaptureLabel, renderKeys:satRenderKeyInputs, saveKeys:satSaveKeyInputs,
    mapReady:()=>{ try{ return !!(GE().ready()); }catch(e){ return 'err:'+e.message; } } }; }catch(_){}

  /* =====================================================================
   *  AI ENGINE — account-based, first-party (#R27; BYOK retired, its dead client
   *  call/model-picker code removed in #R115). Single entry point:
   *  askAI(prompt, systemPrompt, imageDatas, opts) -> Promise<string> — every AI
   *  feature routes through the ai-proxy Edge Function with the user's session JWT;
   *  provider keys live ONLY on the server.
   * ===================================================================== */
  let aiConfig={ provider:'openai', models:{} };
  try{ const s=JSON.parse(localStorage.getItem('intmap_ai_config')||'null'); if(s&&typeof s==='object'){
    if(s.provider) aiConfig.provider=s.provider;
    aiConfig.models=Object.assign({},s.models||{});
    if(typeof s.model==='string' && s.model && !aiConfig.models[aiConfig.provider]) aiConfig.models[aiConfig.provider]=s.model; /* migrate legacy single-model field */
    /* (wave4-security) ⚠ THE RETIRED BYOK KEYS WERE CARRIED FORWARD. `s.keys` (a reader's own AI provider keys, from
       before #R27) was copied into aiConfig and written back by every saveAIConfig() — nothing reads it, and Privacy §2
       says no AI key is kept in the browser. It is no longer loaded, and a stored copy is rewritten without it once. */
    if(s.keys && Object.keys(s.keys).length){ const c=Object.assign({},s); delete c.keys; localStorage.setItem('intmap_ai_config',JSON.stringify(c)); }
  } }catch(_){}
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */


  /* ---- (#R27) FIRST-PARTY, ACCOUNT-BASED AI -----------------------------------------------------
     BYOK is retired. Every AI call now routes through a Supabase Edge Function (ai-proxy) that holds
     the provider key SERVER-SIDE, identifies the user from their Supabase session JWT, and enforces a
     per-day free-use quota (default 10/day, reset daily, stored in the `ai_usage` table). The model is
     fixed on the server — users never see a key or a model picker. Login is REQUIRED: an un-logged-in
     click opens the auth modal; an over-quota click shows the "本日の無料AI使用回数に達しました" message.
     See supabase/functions/ai-proxy/ask.ts (the request: session, allowance) + supabase/migrations/20260929120000_ai_usage.sql for the server half. */
  const AI_FREE_DAILY = 10;                                  /* free plan daily quota (display + pre-check). #R40: 5→10; #R101: 10→30; #R147: 30→10 per request */
  window.INTMAP_AI_PROXY = window.INTMAP_AI_PROXY || {};
  if(!window.INTMAP_AI_PROXY.url){
    try{ window.INTMAP_AI_PROXY.url = (window.SUPABASE_URL||'').replace(/\/$/,'') + '/functions/v1/ai-proxy'; }catch(_){ window.INTMAP_AI_PROXY.url=''; }
  }
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
   /* UTC date — matches the server */
  /* Quota state, kept in sync from each server response + an on-login fetch. limit is plan-driven
     (the server is the source of truth); aiDailyLimit() centralizes the number for easy plan tiers. */
  let aiUsage = { date:'', used:0, limit:AI_FREE_DAILY };
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
  window.aiDev=aiDev;
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
  window.aiFetchUsage=aiFetchUsage;
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
  window.aiGate=aiGate;
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
  /* (#R39) Force the AI OUTPUT language to follow the app language. The inline brief/summary prompts only had
     EN/JP branches, so German/Russian users got English answers ("AI Briefがドイツ語・ロシア語では英語になる").
     Appended to the SYSTEM prompt of the free-TEXT generators ONLY — never the JSON geocoders (place names
     must stay canonical) nor the connectivity test. Harmless/​reinforcing for EN/JP. */
  function _aiLangName(){ return IM_AI._aiLangName.apply(this,arguments); } function _aiLangLine(){ return IM_AI._aiLangLine.apply(this,arguments); } window._aiLangLine=_aiLangLine;   /* (#R318) both moved to js/ai-core.js — the instruction that names the reply language belongs with the transport that carries it, and the app shell has no line to spare (tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795). ⚠ `_aiLangName` used to tell THREE of the nine languages to answer in English; js/lang-registry.js `englishName()` says why. */
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
  window.aiRenderSettings=aiRenderSettings;
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
   /* (#R115) BYOK inputs are gone — nothing to read back */
  /* Each AI feature registers a syncer here; called after the AI config changes so
     feature buttons can refresh their enabled/disabled state. */
  const aiButtonSyncers=[];
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
  /* Debug hook (same spirit as window.__sat / window.__imap). */
  try{ window.__ai={ config:()=>aiConfig, ready:aiReady, visionReady:aiVisionReady,
    ask:askAI, askJSON:askAIJSON, parse:aiParseJSON, report:aiReport, toast:aiToast, render:aiRenderSettings }; }catch(_){}

  /* (#R169) moved verbatim to js/satellite.js — see Architecture.md §3.1. */
  /* (#R169) moved verbatim to js/ai-core.js — see Architecture.md §3.1. */
  /* (#R169) moved verbatim to js/satellite.js — see Architecture.md §3.1. */
  /* (#R119) SPLIT into reusable stages so the Atlas `satelliteCompare` action shares the exact same pipeline
     (capture two dated frames → vision analysis) — the button UI below is unchanged. */
  window._imSatCapture=async function(va,vb){
    if(currentMapType!=='sat') return {err:t('aiVisNeedsDated')};
    const p=satProviderById(satState.providerId);
    if(!p||!p.dated) return {err:t('aiVisNeedsDated')};
    if(!va||!vb) return {err:t('aiVisPickDates')};
    const save={ day:satState.day, year:satState.year, opacity:satState.opacity };
    /* hide map overlays so the captured frame is imagery, not pins/grid */
    const overlays=['news-dots','news-labels','news-labels-left','news-pin-shadow','dash-dots','dash-labels','user-pin-dot','user-pin-shadow','grid-lines','grid-lines-casing','grid-tropic','grid-tropic-label','grid-major'].filter(id=>{ try{ return !!GE().layers.has(id); }catch(_){ return false; } });
    const vis=overlays.map(id=>{ try{ return GE().layers.getLayout(id,'visibility')||'visible'; }catch(_){ return 'visible'; } });
    overlays.forEach(id=>{ try{ GE().layers.setLayout(id,'visibility','none'); }catch(_){} });
    satState.opacity=1;
    let imgA=null,imgB=null,err=null;
    try{ imgA=await aiCaptureSatAt(p,va); imgB=await aiCaptureSatAt(p,vb); }catch(e){ err=e; }
    satState.day=save.day; satState.year=save.year; satState.opacity=save.opacity;
    overlays.forEach((id,k)=>{ try{ GE().layers.setLayout(id,'visibility',vis[k]); }catch(_){} });
    try{ satApply(false); satRefreshReadout(); }catch(_){}
    if(err||!imgA||!imgB) return {err:(err&&err.message)||t('aiVisCapFail')};
    return {imgA,imgB}; };
  window._imSatAnalyze=async function(va,vb,imgA,imgB){
    const sys=personaPrompt('working here as the satellite-imagery analyst of IntMap')+(IntMapLang.t(currentLang,"Compare two images of the same area (first = earlier, second = later). Report: military construction/expansion, movement of ships/aircraft/vehicles, land clearing, natural disasters (floods, fires, landslides), and urban/infrastructure change. Use bullet points, each with a confidence level (high/medium/low). If nothing changed, say so, and beware false positives from clouds, image quality, or seasonal differences.","同一地域の2枚の衛星画像を比較してください（1枚目=過去、2枚目=新しい日付）。軍事施設の建設・拡張、艦船・航空機・車両など装備の移動、土地造成や伐採、自然災害（洪水・火災・地滑り等）、都市・インフラの変化を日本語で報告してください。各項目は箇条書きにし、確度（高/中/低）を付けてください。変化が無ければその旨を述べ、雲量や画質・季節差による誤検出に注意してください。"))+window._aiLangLine();
    const prompt=currentLang==='jp'?`1枚目の日付: ${va}\n2枚目の日付: ${vb}\nこの2枚を比較し、変化を報告してください。`:`First image date: ${va}\nSecond image date: ${vb}\nCompare the two images and report the changes.`;
    return askAI(prompt,sys,[imgA,imgB]); };
  /* (#R169) moved verbatim to js/satellite.js — see Architecture.md §3.1. */
  aiButtonSyncers.push(function(){ const b=document.getElementById('ai-satchange-btn'); if(!b) return; b.classList.toggle('ai-needs-key',!aiVisionReady()); b.title=aiVisionReady()?'':(aiReady()?t('aiNoVision'):t('aiNoKey')); });

  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change',()=>{ if(userTheme==='auto') applyTheme(); });

  /* ===== Sidebar toggle ===== */
  const sidebar = document.getElementById('sidebar');
  /* ══ (#R195) THE SIDEBARS COME BACK THE WAY THEY WERE LEFT ════════════════════════════════════
     「再読み込み時に、サイドバーの開閉状態を保持するように。」 The session snapshot below (#R122) has
     restored the active layers, the open tab, the base map and the year since #R122 — but not
     whether either sidebar was open, so every reload re-opened a panel the user had just closed.

     ⚠ READ SYNCHRONOUSLY, HERE. _restore() runs ~600 ms after the map loads, and applying the state
     then would show the sidebar in the wrong position first and correct it in front of the user. At
     this point in the boot the element exists and nothing has been painted, so setting the class is
     invisible. The right-hand layer panel builds later still (js/map-ui.js, on a 1.5 s timer), so
     the answer is published on `window` for it to read rather than pushed at it — the panel decides,
     as it already does for mobile.
     ⚠ The key is `intmap_session2`. Exactly one place WRITES it — the persistence block further down
     this file — and this is the second of two early readers (#R122 already reads the layer list the
     same way). tests/process-map-shell-source-lines-checks.test.mjs (#R195) pins all three literals together: a typo here would fail
     as "the sidebar state was never saved", with nothing in the console to say otherwise. */
  const _sessUI=window.IntMapDevice.embedded()?{ left:false, right:false }:(()=>{ try{ const s=JSON.parse(localStorage.getItem('intmap_session2')||'null');
      return { left:(s&&typeof s.sbOpen==='boolean')?s.sbOpen:null,
               right:(s&&typeof s.lsrOpen==='boolean')?s.lsrOpen:null }; }
    catch(_){ return { left:null, right:null }; } })();
  window._imSessionUI=_sessUI;   /* (share-embed-distribution) an EMBED (js/ui-device.js embedded()) opens neither sidebar: neither is part of a frame, and an open Layers panel buys its thumbnails */
  /* ══ (first-impression) A FIRST VISIT IS THE MAP, WHOLE — ON EVERY DEVICE ═════════════════════════════════
     「初回も地図が全面。パネルは読者が開いたときだけ。」 An unanswered session (`left===null`: nobody has ever
     opened or shut this column) used to fall through to index.html's markup, which ships the column OPEN, so the
     first desktop screen — MEASURED on production at 1024×768 — gave 400 px to a GDP list and, with the right
     panel's own first-visit open (js/map-ui.js), left the globe a ~250 px strip. The second visit was the full
     map, i.e. the first impression was the worst one. The rule is now one sentence for both columns: a panel
     is open at boot only when the reader's own last session left it open. The Countries tab is still the
     selected one (js/session-tabs.js `_defaultTab`), so the first press of the toggle lands where it did. */
  sidebar.classList.toggle('collapsed',_sessUI.left!==true);
  document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
    /* (#R160) DELIBERATELY minimal. The LEFT sidebar keeps its ORIGINAL mechanism (solid = flex sibling with the map
       beside it; frosted = overlay). The toggle itself drives NOTHING: it flips `collapsed` and lets the two things
       that own geometry re-derive themselves. The existing ResizeObserver re-fits the canvas on its own. Every
       "compensation" tried HERE made things worse: an easeTo/pin drove the camera, and panBy — on the default GLOBE
       projection — ROTATES the planet ("地球が回る"). So there is no pin, no anchor, no per-frame loop, and no map.resize()
       call from here. ⚠ (#R299) …and the ONE number that follows the column is DERIVED, not driven: `applySidebarStyle`
       re-reads how much of the map the sidebar is covering (0 unless the frosted overlay is actually over it) and writes
       it as camera padding when — and only when — that width changed. See the ⚠⚠⚠ box on that function. */
    sidebar.classList.toggle('collapsed');
    try{ applySidebarStyle(false); }catch(_){}   /* material classes + (#R299) the frosted overlay's own width */
    try{ window.dispatchEvent(new Event('intmap-sidebar-resize')); }catch(_){}   /* recompute the search-pill layout only */
    try{ window._imSaveSession&&window._imSaveSession(); }catch(_){}   /* (#R195) remember it for the next load */
  });
  /* (#R15) Keyboard shortcut: Esc collapses the sidebar. Ignored while typing in a field, while a modal
     or popup is open (Esc should close those first), or on mobile (it uses the bottom sheet, not a sidebar). */
  document.addEventListener('keydown',(e)=>{
    if(e.key!=='Escape') return;
    if(isMobile()) return;
    /* (map-chrome-search-expand) an Escape something nearer the reader already answered is not this one's: the folded
       search field takes the caret to its button on Escape, and reading the focus AFTER that move made the same key
       press also toggle the sidebar (measured: the left panel shut under the open field) */
    if(e.defaultPrevented) return;
    const ae=document.activeElement, tag=ae&&ae.tagName;
    if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||(ae&&ae.isContentEditable)) return;
    /* (a11y-shared-dialog) «is a modal open?» is the dialog registry's answer (js/dialog.js), not a selector list —
       the list here named two classes no element carried and missed Terms, Sources, Support and Feedback */
    if(window.IntMapDialog.anyOpen()) return;
    /* (#R62) ESC now TOGGLES the sidebar (open AND close), not close-only. */
    document.getElementById('btn-toggle-sidebar').click();
  });
  /* (#R200) moved to js/keyboard-shortcuts.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  makeKeyboardShortcuts(IM_HOST, { GE, applyTheme, imToast, isMobile }); makeMapNarrator(IM_HOST, { GE });
  /* ===== Map init ===== */
  const isInitiallyDark=document.documentElement.getAttribute('data-theme')==='dark';
  /* ══ (#R179) WHETHER THIS SCREEN WANTS DOUBLE-DENSITY TILES — ONE rule, ONE owner ═════════════
     #R178 established the defect and the trade for the satellite layer: MapLibre picks a raster's
     tile zoom from `zoom + log2(512/tileSize)` and `pixelRatio` is not in that expression, while the
     canvas is drawn at devicePixelRatio — so a 256-pixel tile is stretched across 512 device pixels
     and every raster has been at half the resolution the screen can show. It then wrote the decision
     («desktop, DPR ≥ 1.5, not Data Saver, not 2G») inline inside the satellite protocol.
     It is hoisted here because it now has TWO callers, and #R178's own lesson ⑥ is that the moment a
     value has two owners one of them silently wins. */
  const _hiDPITiles=(function(){
    try{
      if(_imPhoneClass()) return false;                  /* RAM + radio: #R20's tab-kills. (#R498) the DEVICE — a phone held sideways is the same phone */
      if(!((window.devicePixelRatio||1)>=1.5)) return false;   /* nothing to gain on a 1× screen */
      const c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
      if(c&&(c.saveData===true||/(^|-)2g$/.test(c.effectiveType||''))) return false;
      return true;
    }catch(_){ return false; }
  })();
  try{ window.__imHiDPITiles=_hiDPITiles; }catch(_){}
  /* Use all FOUR CARTO subdomains (a–d), not just a/b (#7): on HTTP/1.1 the browser caps concurrent
     connections per host at ~6, so spreading tiles over 4 hosts ~doubles basemap throughput while
     tilted in 3D; on HTTP/2 it's harmless. */
  /* (#R179) …and at @2x on a HiDPI screen. THE BASE MAP HAD THE SAME HALF-RESOLUTION DEFECT #R178
     FOUND IN THE SATELLITE LAYER, and it is the more important of the two because it is what the app
     opens on — every label, coastline and road on the default view has been drawn from a 256-pixel
     tile stretched over 512 device pixels. Unlike Esri, Carto publishes the double-density tile
     itself (`{z}/{x}/{y}@2x.png`), so this needs no stitching, no extra requests and no fallback
     path: it is the SAME tile count, each tile carrying the pixels the display was always going to
     use. Off on phones and 1× screens for the reasons in _hiDPITiles above. */
  const carto=(s)=>window.cartoTiles(s,{hiDPI:_hiDPITiles});   /* (#R479) key + hosts + @2x: js/carto-basemap.js */
  /* Saturate HTTP/2 / HTTP/3 multiplexing: one tile host can serve dozens of concurrent
     requests over a single connection, so lift MapLibre's default 16-request cap. This is
     the single biggest win for satellite-tile throughput (no quality change — same tiles). */
  /* (#R20) Mobile gets HALF the in-flight tile decodes (each request holds a decode buffer; 128
     simultaneous decodes is real OOM pressure on a phone — part of "重い動作をするとブラウザが落ちる").
     Desktop keeps the full firehose. */
  /* ══ ⚠⚠ (#R230) THE PHONE'S 48 IS WITHDRAWN — MAPLIBRE'S OWN 16 IS THE BASELINE ═════════════════
     「48並列を撤回し、MapLibre標準の16／移動中8を基準に実機調整」. What the number does, read in
     maplibre-gl 5.24.0 rather than assumed: `config.MAX_PARALLEL_IMAGE_REQUESTS` (default 16) is the
     ceiling `processQueue` starts requests up to, and `MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME` (8) is
     the ceiling it uses instead WHILE THROTTLED — and Map registers the throttle itself
     (`ImageRequest.addThrottleControl(() => this.isMoving())`). So the 8 is already in force during
     every gesture and is not ours to set; 48 only ever applied to the STILL map.
     ⚠ WHICH IS EXACTLY WHY IT COSTS THE GESTURE. Starting a request is throttled, FINISHING one is
     not: up to 48 decodes begin while the map is still, and each one lands — decode plus GPU upload —
     whenever it lands, including in the middle of the pinch that follows. Sixteen in flight is
     sixteen landings; forty-eight is forty-eight, into the same frames.
     ⚠ NOTHING ABOUT THE PICTURE CHANGES. Same tile URLs, same zoom levels, same resolution, same
     source — only how many of them are in the air at once (「見た目は一切落とすな」).
     ⚠ THE TEST IS THE UA AND STAYS THE UA. Unlike isMobile() (a 768 px media query) this reads the
     user agent, so it is already true for an iPhone in BOTH orientations — the one device-class test
     in this file that landscape does not fall out of. Desktop keeps 256 (#R22): it is not the machine
     the instruction is about, and no measurement here says otherwise.
     ⚠ 「実機調整」 CANNOT BE DONE FROM HERE. No environment this project can automate is an iPhone, so
     the value is published for js/perf-hud.js to A/B against on the phone itself (`?perf=1`), which
     is where the four previous rounds' numbers should have come from. */
  const _imgConcurrency=/Mobi|Android|iPhone|iPad/.test(navigator.userAgent)?16:256;   function _tileCacheMax(){ if(!_imPhoneClass()) return _hiDPITiles?2048:8192; const dm=+navigator.deviceMemory; return (isFinite(dm)&&dm>4)?1024:640; }   /* (#R671) the resident-tile budget. ⚠ AN UNKNOWN deviceMemory IS NOT EVIDENCE OF HEADROOM — WebKit does not implement it, so it is undefined on every iPhone and undefined&&… selected the LARGER number: we were not told meant more than 4 GB. The numbers are #R21s; which one an unknown answer picks is what changed. Why, and what it costs: js/map-readout.js */
  try{ window.__imImgConcurrency=_imgConcurrency; }catch(_){}   try{ window.__imDemStore=()=>IM_READOUT.demStoreStats(); }catch(_){}   /* (#R671) what the DEM tile store is holding, for js/perf-hud.js — the renderer's own tile count says nothing about it */
  try{ GE().scene.setImageConcurrency(_imgConcurrency); }catch(_){}   /* (#R22) desktop 192→256: the user still measures spare bandwidth + idle GPU in 3D — fill the pipe harder */
  /* ══ (#R195) THE SATELLITE TILE PROTOCOL LIVES IN js/sat-proto.js ═══════════════════════════
     259 lines of Esri fetching, placeholder detection, ancestor cropping, the imagery-depth memo
     and the @2x stitch, moved out whole. Called from exactly here because the style object below
     reads the `window.__imSatProto` flag this sets — see the file header. `_hiDPITiles` is the one
     value it needs from this scope and is handed over explicitly (scripts/check-split-scope.mjs). */
  try{ satProto(hostSlice(IM_HOST, ['hiDPITiles'])); }catch(_){}
  /* (#R209) …and the loader for the modules that are NOT downloaded at boot. Built here, this early,
     because every entry point below reaches it through window.IntMapLazy rather than through a
     parameter, and an entry point that fires before the loader exists is the silent no-op #R205. */
  makeLazyModules(IM_HOST);
  /* (#R234) …and the RUNTIME: one camera subscription, one animation frame, one timer for the whole
     program (js/runtime.js — its header has the why, Architecture §9.1 the shape). Built beside the
     lazy loader for the same reason: a caller that registers before it exists is #R205's no-op. */
  makeRuntime(IM_HOST);
  const RT=()=>window.IntMapRuntime;
  /* (#R498) the mobile touch-input surface — long-press, crosshair, centre readout, "Add point". */
  const IM_MOBIN=mobileMapInput(IM_HOST);
  /* (#R203) …and the centre is COMPUTED ONCE AND PUBLISHED. A test cannot re-derive it — it moves
     0.25° a minute, so "boot, then compute what the centre should be" is off by however long the
     boot took — and tests/r180-cesium pinned the literal 10 and went red the moment this stopped
     being a literal. What a test can do is read what the app decided, which is a fact rather than a
     re-derivation (the rule #R202 wrote down after r185's altitude floor). */
  /* (map-motion) how long a label takes to cross-fade in or out. ⚠ It is #R191's number — the 180 ms
     the satellite layers' `raster-fade-duration` declares in the style below (and js/world-base.js
     beneath them), which is its 正本; tests/map-motion-checks.test.mjs ③ holds the two equal. */
  const ARRIVAL_FADE_MS=180;
  const _openingCentre=OpeningView.openingCentre(OpeningView.openingClockMs(),[10,20]);
  try{ window.__imOpeningCentre=_openingCentre.slice(); }catch(_){}
  try{
    /* (#R178) even the primary view is built through the contract. It could not be while the engine
       was created inside this map's own 'load' handler; js/geo-engine.js is imported before anything
       else now, so `maplibregl` is named in exactly one file in the project. */
    /* (opening-projection) a flat session always wraps (#R297, js/map-projection.js applyFlatPanSetting), so a
       `?flat` view is BUILT wrapping too — with copies off its first resize clamps the opening centre to ±85° */
    map=GE().ui.createView({ container:'map', renderWorldCopies:openingProjection()==='flat', attributionControl:false,
      /* (#R18) MSAA antialiasing — DESKTOP ONLY. The 3D globe/terrain silhouette and the satellite
         horizon read jagged without it; MSAA smooths every polygon + terrain edge for a clear quality
         jump WITHOUT dropping tile resolution (so quality up, nothing sacrificed — the user: "表示速度、
         画質を高めて。どちらか一方犠牲はNG"). It's left OFF on phones, where the extra sample buffers are a
         real GPU/VRAM cost that risks the tab ("ブラウザが落ちることがないように"). */
      antialias:!_imPhoneClass(),   /* (#R232) the DEVICE, not the viewport width — see _imPhoneClass */
      /* preserveDrawingBuffer is intentionally OFF (it can cause a visible flash/flicker on resize
         and costs perf). The Screenshot feature reads the canvas inside a render tick instead, which
         works without it. (fadeDuration is the LABELS' cross-fade, not the tiles' — see below.) A large in-memory tile
         cache keeps recently-seen tiles hot when panning back. */
      /* (#R8) Retain far more recently-seen tiles in RAM so panning/tilting back is instant and never
         refetches — the user measured spare bandwidth (<20 Mbps) and headroom, so trade memory for speed.
         Phones keep a tighter cap to stay within the mobile GPU/RAM budget. */
      /* (#R179) …and the desktop cap is stated in BYTES, not tiles, when the tiles are double-density.
         #R21 chose 8192 while every raster tile was 256², i.e. ~0.26 MB of texture. #R178's satellite
         stitch and this round's @2x base map both make them 512² — four times the memory for the same
         count — so keeping the number would have quietly quadrupled a budget that was picked against
         「ブラウザが落ちることがないように」. 2048 double-density tiles hold the same bytes 8192 single-
         density ones did, which is the cap #R21 actually decided on. Phones do not take @2x at all
         (see _hiDPITiles), so their numbers are untouched. */
      /* ══ (map-motion) LABELS ARRIVE AND LEAVE; THEY DO NOT BLINK ══════════════════════════════
         `fadeDuration` was 0 on the belief that it is what makes raster
         tiles appear at once. MEASURED in maplibre-gl 6.11.2, it is not: a raster's fade is the layer's
         own `raster-fade-duration` (style.ts setRasterFadeDuration), which #R191 already sets per layer.
         The map-level number is the SYMBOL placement's — and at 0 the renderer forces a FULL collision
         placement on EVERY frame (style.ts `forceFullPlacement ||= … fadeDuration === 0`) and swaps
         each label on or off instantly. scripts/map-motion.mjs counted it on an eight-notch wheel zoom:
         122 placements in 122 frames, 234 labels changed state and 85 of them were shown and hidden
         again within 600 ms — the label 点滅. With a fade, placement runs when the last one is no
         longer recent and a label crosses over instead of popping. ⚠ The number is #R191's 180 ms (the
         satellite layers below use the same one, for the same reason: under ~200 ms a transition does
         not read as a delay), not the renderer's 300. */
      fadeDuration:ARRIVAL_FADE_MS, maxTileCacheSize:_tileCacheMax(), refreshExpiredTiles:false,   /* (#R21) genuinely low-RAM phones get a smaller resident-tile budget */   /* (#R20) mobile 1536→1024 (~1/3 less resident tile memory vs the OOM tab-kills); (#R21) desktop 6144→8192 — desktop RAM is cheap, 3D pan/tilt-back stays fully cache-hot */
      /* Cap the render resolution on phones (#3): a DPR-3 screen otherwise shades 9× the fragments of
         DPR-1, which is the main cause of pan/zoom stutter on mobile GPUs. 2× stays crisp (retina) while
         roughly halving fragment work, so gestures stay smooth. Desktop keeps full device resolution. */
      pixelRatio:(_imPhoneClass()?Math.min(2,window.devicePixelRatio||1):(window.devicePixelRatio||1)),   /* (#R232) …and landscape is the same phone */
      /* ══ (#R180) TWO CEILINGS INSIDE THE RENDERER THAT WERE THROWING PIXELS AWAY ═══════════
         #R178 and #R179 found the satellite layer and then the base map running at half the
         resolution the display can show. Both were OUR arithmetic. These two are MapLibre's
         own defaults, and they cost resolution in exactly the situations this app is built
         for — a tilted 3-D view, and a large high-density monitor.

         ① ANISOTROPIC FILTERING, which MapLibre applies to a raster tile only when
            `transform.pitch > options.anisotropicFilterPitch`, default 20°. Read it in the
            renderer: `P.texture.useMipmap && d.extTextureFilterAnisotropic &&
            e.transform.pitch > e.options.anisotropicFilterPitch`. A surface receding from the
            camera is minified far harder along one axis than the other, and an isotropic
            sampler has to pick one mip level for both — which is why ground near the horizon
            goes to mush. Below 20° of pitch that correction was simply off, and on the GLOBE
            (the app's default projection) the surface curves away towards the limb at EVERY
            pitch, including zero. 0 turns it on wherever the GPU offers it; where there is no
            anisotropy to correct the sampler costs the same as the trilinear one it replaces.

         ② maxCanvasSize, default [4096, 4096]. MapLibre clamps the drawing buffer to it, so
            on any display whose CSS size × devicePixelRatio exceeds 4096 the canvas is
            silently scaled DOWN and the `pixelRatio` set above stops being honoured — a
            1440p screen at DPR 2 is already 5120 px wide, i.e. the common case, not an exotic
            one. Raised to the GPU's own limit (capped at 8192, and never above what it
            reports), so full device resolution survives on a large monitor. Phones keep
            4096: there the cap is a RAM guard, and 「ブラウザが落ちることがないように」 has
            outranked sharpness on mobile since #R20. */
      anisotropicFilterPitch:0,
      maxCanvasSize:(function(){
        if(_imPhoneClass()) return [4096,4096];   /* (#R498) …in landscape too: this cap is a RAM guard, not a layout */
        let lim=4096;
        try{ const c=document.createElement('canvas'), gl=c.getContext('webgl2')||c.getContext('webgl');
          if(gl){ const t=gl.getParameter(gl.MAX_TEXTURE_SIZE)||0, r=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)||0;
            lim=Math.max(4096,Math.min(8192,Math.min(t||8192,r||8192))); }
        }catch(_){}
        return [lim,lim];
      })(),
      glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      /* ⚠⚠⚠ (#R242) 「地名ラベルも例外ではない」 — the map's typeface, both halves, in js/map-typography.js */
      localIdeographFontFamily:MT().cjkFamily(),
      transformRequest:MT().glyphRewrite,
      /* (#R19) Desktop maxZoom 18→19: Esri World Imagery serves real z19 tiles over most urban areas,
         so 3D/satellite close-ups gain a full extra level of native detail (no upscaling). Phones stay
         at 18 — the extra tile set is pure GPU/RAM cost there ("ブラウザが落ちることがないように"). */
      /* ⚠ (#R203) THE DEFAULT CENTRE IS A LONGITUDE, AND THE LONGITUDE DECIDES WHETHER THE APP
         OPENS ON A BLACK PLANET. 「起動したときに地図が真っ暗になっている場合がある」— measured at
         [29,30,36] over the whole canvas with 52 % of pixels under luminance 15, because at 22:49 UTC
         10°E is half past midnight and #R201's night side is (as it was asked to be) the Black Marble
         product at full alpha. js/opening-view.js keeps this centre whenever the Sun is at least 12°
         above it and rotates to the sub-solar longitude when it is not. Same latitude, same zoom, and
         a hash, a search or one drag overrides it immediately. */
      /* ⚠ (#R498) THIS ONE STAYS A WIDTH TEST ON PURPOSE. Everything else #R498 moved onto
         `_imPhoneClass()` is a COST; this is a CAPABILITY, and how far a landscape phone can zoom
         in is not something to take away for speed without being asked. It was asked. Left at 19. */
      /* (opening-projection) …and it is BUILT in the projection it opens in, or the centre above is clamped
         to ±85° before the globe exists (js/map-projection.js openingProjection has the measurement) */
      projection:openingProjection(),
      center:_openingCentre, zoom:1.7, minZoom:0, maxZoom:(isMobile()?18:19),
      style:{ version:8, glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources:{ 'bl':{type:'raster',tiles:carto('light_all'),tileSize:256,attribution:window.CARTO_ATTRIBUTION},'bln':{type:'raster',tiles:carto('light_nolabels'),tileSize:256,attribution:window.CARTO_ATTRIBUTION},'bd':{type:'raster',tiles:carto('dark_all'),tileSize:256,attribution:window.CARTO_ATTRIBUTION},'bdn':{type:'raster',tiles:carto('dark_nolabels'),tileSize:256,attribution:window.CARTO_ATTRIBUTION},'sat-labels':{type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}','https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],tileSize:256},'satellite':{type:'raster',tiles:(window.__imSatProto?['imapsat://{z}/{y}/{x}']:imageryTiles()),tileSize:256,maxzoom:19,attribution:'Powered by Esri · Sources: '+imagerySources()},'tool-source':{type:'geojson',data:{type:'FeatureCollection',features:[]}},'grid-source':{type:'geojson',data:{type:'FeatureCollection',features:[]}} },
        /* ══ (#R191) A TILE SHOULD ARRIVE, NOT APPEAR ═══════════════════════════════════════════════
           「衛星画像の読み込み時の動作を、極限までシームレスにして。（高速・違和感低減・点滅軽減）」
           #R147 set this to 0 against MapLibre's 300 ms default, and it was right about the default:
           300 ms of half-drawn imagery under a moving finger reads as lag. But 0 is the other extreme
           — it is a HARD SWAP, per tile. Zooming in, each child replaces its parent the instant it
           lands, so a screenful becomes a checkerboard of sharp and blurry squares flipping one at a
           time, and that flipping is the reported 点滅. `raster-fade-duration` is also what holds the
           parent while the child loads; at 0 there is nothing holding it.
           180 ms is under the ~200 ms at which a transition stops reading as a delay and still long
           enough for the eye to see one image become another instead of being replaced by it. The
           whole-Earth floor beneath (js/world-base.js) gets the same number, so the very first paint
           of a view fades from the floor rather than snapping off it — and #R190 already made the two
           the same colour, which is what makes a cross-fade between them read as one picture
           sharpening. Every OTHER raster overlay keeps 0: they are data layers, not photographs, and
           a half-faded thermal-anomaly value is a wrong value. */
        layers:[
          /* (#R207) 「南極付近が衛星画像零の暗黒領域」 — the ±85.05°…±90° caps, which no Mercator source
             can address. Declared FIRST because a background layer must be at the very bottom, and a
             declaration is the only place that is guaranteed rather than arranged. Owned by
             js/world-base.js (`applyCap`/`polarColour`); the long note is there. */
          {id:'layer-polar-cap',type:'background',layout:{visibility:'none'},paint:{'background-color':'#e9edf2'}},
          {id:'layer-sat',type:'raster',source:'satellite',layout:{visibility:'none'},paint:{'raster-fade-duration':180}},
          {id:'layer-sat-labels',type:'raster',source:'sat-labels',layout:{visibility:'none'},paint:{'raster-opacity':0.95,'raster-fade-duration':180}},
          /* (#R24) START on the NO-LABEL carto base (we ALWAYS use crisp vector labels now) so the old
             baked-in carto labels never flash at startup before applyTheme swaps them ("スタート時は旧来のまま"). */
          /* (#R34) DARK-MAP CONTRAST — done by genuinely INCREASING the base raster's contrast (the only
             thing asked for), NOT by painting anything over it. Measured the real Carto dark_nolabels pixels:
             ocean≈luminance 9, land≈38 — both far below the 0.5 contrast pivot, which is why the old bare
             `raster-contrast:0.45` crushed BOTH to pure black. The fix is contrast for the steeper land/sea
             slope PLUS a brightness floor applied AFTER contrast (MapLibre order: saturation→contrast→
             brightness) that rescues land from the crush while the ocean stays dark. Simulated on the real
             tile: ocean→~11 (dark), land→~44-50 (clearly visible grey), separation 29→~38. Never black. */
          {id:'layer-dark',type:'raster',source:'bd',layout:{visibility:'none'},paint:{'raster-contrast':0.5,'raster-brightness-min':0.33,'raster-saturation':0.1}},
          {id:'layer-dark-nl',type:'raster',source:'bdn',layout:{visibility:isInitiallyDark?'visible':'none'},paint:{'raster-contrast':0.5,'raster-brightness-min':0.33,'raster-saturation':0.1}},
          {id:'layer-light',type:'raster',source:'bl',layout:{visibility:'none'}},
          {id:'layer-light-nl',type:'raster',source:'bln',layout:{visibility:isInitiallyDark?'none':'visible'}},
          ...gridLayerSpecs(),   /* (#R210) js/grid-style.js — white graticule + 山吹色 tropics; see the note there on why this is an import and not IM_READOUT */
          {id:'tool-poly',type:'fill',source:'tool-source',filter:['all',['==','$type','Polygon'],['!=','preview',true]],paint:{'fill-color':['coalesce',['get','color'],'#007aff'],'fill-opacity':['coalesce',['get','opacity'],0.18]}},
          {id:'tool-poly-line',type:'line',source:'tool-source',filter:['all',['==','$type','Polygon'],['!=','preview',true],['!=','noStroke',true]],paint:{'line-color':['coalesce',['get','color'],'#007aff'],'line-width':2,'line-opacity':0.8}},
          {id:'tool-ring-line',type:'line',source:'tool-source',filter:['==','ringline',true],paint:{'line-color':['coalesce',['get','color'],'#007aff'],'line-width':2,'line-opacity':0.85}},
          {id:'tool-line',type:'line',source:'tool-source',filter:['all',['==','$type','LineString'],['!=','preview',true],['!=','ringline',true]],paint:{'line-color':'#ff3b30','line-width':3}},
          {id:'tool-line-preview',type:'line',source:'tool-source',filter:['all',['==','$type','LineString'],['==','preview',true]],paint:{'line-color':'#ff3b30','line-width':2,'line-opacity':0.85,'line-dasharray':[2,2]}},
          {id:'tool-poly-preview',type:'line',source:'tool-source',filter:['all',['==','$type','Polygon'],['==','preview',true]],paint:{'line-color':'#007aff','line-width':2,'line-opacity':0.7,'line-dasharray':[2,2]}},
          {id:'tool-snap',type:'circle',source:'tool-source',filter:['==',['get','snap'],true],paint:{'circle-radius':16,'circle-color':'rgba(0,122,255,0.18)','circle-stroke-width':2.5,'circle-stroke-color':'#0a84ff'}},
          {id:'tool-point',type:'circle',source:'tool-source',filter:['==','$type','Point'],paint:{'circle-radius':['case',['==',['get','snap'],true],8,6],'circle-color':['case',['==',['get','snap'],true],'#0a84ff',['coalesce',['get','color'],'#ff3b30']],'circle-stroke-width':2,'circle-stroke-color':'#fff'}} ] } });
  }catch(e){ console.warn('Map renderer initialization failed:',e); }
  /* (#R178) HAND THE RENDERER TO THE ENGINE THE MOMENT IT EXISTS. This used to happen inside
     map.on('load'), which was fine while the engine was built there too — but every module below is
     now written against IntMapGeoEngine, and their factories run immediately. The engine reads the
     map through window.__imap, so publishing it here (rather than one event later) is what makes
     `GE()` answer for real from the first factory onward instead of quietly no-op'ing until 'load'. */
  try{ window.__imap=map; }catch(_){}
  /* ══ (globe-polish) THE RENDER RESOLUTION FOLLOWS THE SCREEN, NOT THE SCREEN AT BOOT ═════════════════
     `pixelRatio` above is an explicit option, and MapLibre's `getPixelRatio()` is `_overridePixelRatio ??
     devicePixelRatio` — passing it FREEZES the ratio at whatever devicePixelRatio was when the map was built.
     Nothing re-reads it: the window `resize` that browser zoom (Ctrl +/-) and a drag onto another monitor
     fire goes through `getPixelRatio()` and gets the old number back. MEASURED in the preview (dpr 1.5, map
     built at 1): getPixelRatio()=1, canvas 1024 px for a 1024 CSS-px box — every label, border line and
     glyph drawn at 1× and stretched by the compositor, which is what a reader sees as blurred place names.
     The engine adapter (js/geo-engine.js followDevicePixelRatio) tells the renderer the new ratio when the browser's own `(resolution: Ndppx)` query stops matching
     (the one signal that fires on both zoom and monitor change); the phone ceiling of 2 is the same rule as
     above. A ratio somebody ELSE set (GE().render.setRenderScale: a quality governor, a capture) is left
     alone — only a value this block applied last is replaced. */
  try{ GE().render.followDevicePixelRatio(()=>_imPhoneClass()?2:Infinity); }catch(_){}   /* the renderer-side half lives in js/geo-engine.js (only that file may name the renderer) */
  /* (#R186) LAUNCH-SCREEN MILESTONE 3 of 5: the renderer object exists. The remaining two — the
     style is parsed, and the first idle after the default layers have been switched on — are
     reported from the map's own 'load' handler below. If there is no renderer at all (no WebGL,
     a blocked chunk) the launch screen must not sit there forever waiting for events that will
     never fire, so say ready now and let the app show whatever it can. */
  try{ if(window.__imBoot){ if(GE().hasRenderer()) window.__imBoot.set(58,'renderer');
    else { console.warn('[boot] no renderer — revealing the app without waiting for the map',GE().render.diagnostics()); window.__imBoot.done('no-renderer'); } } }catch(_){}

  /* ── (#R168) SEVENTH SPLIT — six SUBJECT modules carved out of the core (Architecture.md §3.1 #R168).
   *  #R167 emptied the file of self-contained BLOCKS; what remained was one dense core in which no
   *  single statement is independent. The unit that IS independent is a SUBJECT: a set of statements
   *  whose private helpers nothing else reads. Each module below is such a set, moved verbatim.
   *
   *  These six are the first modules index.html still CALLS BY NAME, so each exported function keeps a
   *  hoisted `function` shim here. A shim is a function DECLARATION for a reason: the originals were
   *  hoisted too, so every call site — including ones textually above this line — behaves exactly as
   *  before, and `.apply(this,arguments)` preserves the receiver and the argument list byte for byte.
   *
   *  Instantiated HERE, immediately after `map` exists (it is assigned once, in the try above) and
   *  before the first statement that evaluates any of these names eagerly. The factories only DECLARE:
   *  none of them touches closure state while running, so there is no dead zone to fall into. */
  const IM_COUNTRIES_UI=countriesUi(IM_HOST);
  function renderStats(){ return IM_COUNTRIES_UI.renderStats.apply(this,arguments); }
  function showCountryDetail(){ return IM_COUNTRIES_UI.showCountryDetail.apply(this,arguments); }
  function renderCountryDetailBody(){ return IM_COUNTRIES_UI.renderCountryDetailBody.apply(this,arguments); }
  function loadCountryData(){ return IM_COUNTRIES_UI.loadCountryData.apply(this,arguments); }
  function addCountryLayers(){ return IM_COUNTRIES_UI.addCountryLayers.apply(this,arguments); }
  const IM_NEWS_UI=newsUi(IM_HOST);
  function renderUI(){ return IM_NEWS_UI.renderUI.apply(this,arguments); }
  function setupIntelLayers(){ return IM_NEWS_UI.setupIntelLayers.apply(this,arguments); }
  function appendNewsBatch(){ return IM_NEWS_UI.appendNewsBatch.apply(this,arguments); }
  function renderReaderMode(){ return IM_NEWS_UI.renderReaderMode.apply(this,arguments); }
  function _spreadDupNewsPins(){ return IM_NEWS_UI._spreadDupNewsPins.apply(this,arguments); }
  const IM_COMPANIES_UI=companiesUi(IM_HOST);
  function renderCompanies(){ return IM_COMPANIES_UI.renderCompanies.apply(this,arguments); }
  function showCompanyDetail(){ return IM_COMPANIES_UI.showCompanyDetail.apply(this,arguments); }
  function renderDashboard(){ return IM_COMPANIES_UI.renderDashboard.apply(this,arguments); }
  function _coCmpEnsureCss(){ return IM_COMPANIES_UI._coCmpEnsureCss.apply(this,arguments); }
  function _coCmpRender(){ return IM_COMPANIES_UI._coCmpRender.apply(this,arguments); }
  const IM_TOOL_PANEL=toolPanel(IM_HOST);
  /* (#R170) Measure ▸ 3-D volume. Exposed globally because the tool panel, exitTool and the Atlas volume3d
     action all drive the same single box. (#R311) Built when the tool is OPENED, by its two doors
     (`#btn-tool-volume` and Atlas's volume3d action); it polls for IntMapGeoEngine itself, so no order changes. */
  /* (#R171) The tilt-limit setting + the eye-altitude readout chip (window.IntMapTilt / window.IntMapEyeAlt).
     Engine-only like volume3d; both wait for IntMapGeoEngine themselves before touching the camera. */
  viewControls(hostSlice(IM_HOST, ['fmtElevVal', 'lang', 'renderCoordReadout']));
  /* (#R174) DRONE NAVIGATION (window.IntMapDrone). Reads the terrain through HOST's DEM sampler and draws
     through IntMapGeoEngine only; it owns no camera and installs exactly one map click handler, which
     does nothing unless its own "add waypoint" mode is armed. See js/drone-nav.js.
     (startup-weight) fetched on demand — js/lazy-modules.js `drone`: nothing of it is drawn at boot, and every door
     (the Tools row, Atlas, a shared link's `drone` state) asks the registry for it first. */
  /* (#R184) …and the operational layer on top of it (window.IntMapDroneOps): the wind field and the
     hazard sources that #R174 left as declared-but-unfilled seams, plus route comparison,
     return-to-home and the multi-aircraft conflict check. It registers itself INTO the planner, so
     the planner keeps working unchanged if this file is absent.
     (startup-weight) fetched on demand — js/lazy-modules.js `droneOps`, which arrives with `drone`. */
  /* (#R175) the live-aircraft DETAIL CARD (window.IntMapAircraftPanel). js/data-layers.js reaches for it by
     name when an aircraft is clicked and falls back to the pinned tooltip if it is not there, so this is a
     pure addition to the traffic layer rather than a change to it. See js/aircraft-detail.js.
     (#R311) …and it is FETCHED by that click — its one door — so the factory call is the loader's mount. */
  /* (#R184) LIVE SATELLITES (window.IntMapSatellites) and their detail card (window.IntMapSatPanel).
     The layer owns its own feed, propagation, hover, click and timer — js/data-layers.js only turns it
     on and off and gives it a legend, exactly as it does for the two traffic layers. The panel is built
     first so the layer's click handler can always find it. See js/satellites-live.js.
     (#R311) Both on-demand now, fetched by `startSats()`; the loader's ALSO keeps the panel first. */
  function updateToolPanel(){ return IM_TOOL_PANEL.updateToolPanel.apply(this,arguments); }
  function buildToolFeatures(){ return IM_TOOL_PANEL.buildToolFeatures.apply(this,arguments); }
  function showContextMenu(){ return IM_TOOL_PANEL.showContextMenu.apply(this,arguments); }
  const IM_AUTH_UI=authUi(IM_HOST);
  function bootSupabase(){ return IM_AUTH_UI.bootSupabase.apply(this,arguments); }
  function _openSetPassword(){ return IM_AUTH_UI._openSetPassword.apply(this,arguments); }
  function openAuthModal(){ return IM_AUTH_UI.openAuthModal.apply(this,arguments); }
  const IM_COMMUNITY=community(IM_HOST);
  function renderCommunity(){ return IM_COMMUNITY.renderCommunity.apply(this,arguments); }
  function wireCommList(){ return IM_COMMUNITY.wireCommList.apply(this,arguments); }
  /* ── (#R169) EIGHTH SPLIT — eleven more SUBJECT modules (Architecture.md §3.1 #R169).
   *  Same shape as the #R168 block above: each factory only DECLARES (verified statement-by-statement
   *  with a parser — see tests/engine-app-shell-split-checks.test.mjs (#R169)), so instantiating them all here, once `map`
   *  exists, cannot run app code early. Every name index.html still calls keeps a hoisted `function`
   *  shim, so call sites textually above this line behave exactly as before. */
  const IM_SAT=satellite(IM_HOST);
  function aiCaptureSatAt(){ return IM_SAT.aiCaptureSatAt.apply(this,arguments); }
  function satApply(){ return IM_SAT.satApply.apply(this,arguments); }
  function satBuildTiles(){ return IM_SAT.satBuildTiles.apply(this,arguments); }
  function satCaptureLabel(){ return IM_SAT.satCaptureLabel.apply(this,arguments); }
  function satChipHTML(){ return IM_SAT.satChipHTML.apply(this,arguments); }
  function satHasKey(){ return IM_SAT.satHasKey.apply(this,arguments); }
  function satProviderById(){ return IM_SAT.satProviderById.apply(this,arguments); }
  function satReady(){ return IM_SAT.satReady.apply(this,arguments); }
  function satRefreshReadout(){ return IM_SAT.satRefreshReadout.apply(this,arguments); }
  function satRenderController(){ return IM_SAT.satRenderController.apply(this,arguments); }
  function satRenderKeyInputs(){ return IM_SAT.satRenderKeyInputs.apply(this,arguments); }
  function satRevertToFallback(){ return IM_SAT.satRevertToFallback.apply(this,arguments); }
  function satSaveKeyInputs(){ return IM_SAT.satSaveKeyInputs.apply(this,arguments); }
  function satSelectProvider(){ return IM_SAT.satSelectProvider.apply(this,arguments); }
  function satSetOpacity(){ return IM_SAT.satSetOpacity.apply(this,arguments); }
  function satSetup(){ return IM_SAT.satSetup.apply(this,arguments); }
  function satStepDay(){ return IM_SAT.satStepDay.apply(this,arguments); }
  function satToast(){ return IM_SAT.satToast.apply(this,arguments); }
  const IM_AI=aiCore(IM_HOST);
  function aiDev(){ return IM_AI.aiDev.apply(this,arguments); }
  function aiEsc(){ return IM_AI.aiEsc.apply(this,arguments); }
  function aiFetchUsage(){ return IM_AI.aiFetchUsage.apply(this,arguments); }
  function aiGate(){ return IM_AI.aiGate.apply(this,arguments); }
  function aiLimitMsg(){ return IM_AI.aiLimitMsg.apply(this,arguments); }
  function aiLoginMsg(){ return IM_AI.aiLoginMsg.apply(this,arguments); }
  function aiParseJSON(){ return IM_AI.aiParseJSON.apply(this,arguments); }
  function aiQuotaBlocked(){ return IM_AI.aiQuotaBlocked.apply(this,arguments); }
  function aiReady(){ return IM_AI.aiReady.apply(this,arguments); } function aiRefreshUsage(){ return IM_AI.aiRefreshUsage.apply(this,arguments); }
  function aiRenderSettings(){ return IM_AI.aiRenderSettings.apply(this,arguments); }
  function aiReport(){ return IM_AI.aiReport.apply(this,arguments); }
  function aiSaveSettings(){ return IM_AI.aiSaveSettings.apply(this,arguments); }
  function aiSetBtnBusy(){ return IM_AI.aiSetBtnBusy.apply(this,arguments); }
  function aiSyncFeatureButtons(){ return IM_AI.aiSyncFeatureButtons.apply(this,arguments); }
  function aiToast(){ return IM_AI.aiToast.apply(this,arguments); }
  function aiToday(){ return IM_AI.aiToday.apply(this,arguments); } function aiUsageSummary(){ return IM_AI.aiUsageSummary.apply(this,arguments); }   /* (#R753) these two share a line with their neighbour on purpose: the app SHELL is line-budgeted (tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795) and a bridge is not code */
  function aiUsesLeft(){ return IM_AI.aiUsesLeft.apply(this,arguments); }
  function aiVisionReady(){ return IM_AI.aiVisionReady.apply(this,arguments); }
  function aiWaitMapIdle(){ return IM_AI.aiWaitMapIdle.apply(this,arguments); }
  function askAI(){ return IM_AI.askAI.apply(this,arguments); }
  function askAIJSON(){ return IM_AI.askAIJSON.apply(this,arguments); }
  function askAIJSONEnvelope(){ return IM_AI.askAIJSONEnvelope.apply(this,arguments); }
  function askAIGloss(){ return IM_AI.askAIGloss.apply(this,arguments); }   /* (#R491) the term-gloss lane. It answers with its OWN remaining count, so the reader's question counter (HOST.aiUsage) is never read or written for a lookup */
  const IM_LABELS=placeLabels(IM_HOST);
  function applyLabelLang(){ return IM_LABELS.applyLabelLang.apply(this,arguments); }
  function ensurePlaceLabels(){ return IM_LABELS.ensurePlaceLabels.apply(this,arguments); }
  const IM_WINMGR=windowManager(IM_HOST);
  function addEdgeResize(){ return IM_WINMGR.addEdgeResize.apply(this,arguments); }
  function bringToFront(){ return IM_WINMGR.bringToFront.apply(this,arguments); }
  function makeDraggable(){ return IM_WINMGR.makeDraggable.apply(this,arguments); }
  function registerWindow(){ return IM_WINMGR.registerWindow.apply(this,arguments); }
  const IM_SEARCH=searchGeocode(IM_HOST);
  function doGeocode(){ return IM_SEARCH.doGeocode.apply(this,arguments); }
  function localFuzzyPlaces(){ return IM_SEARCH.localFuzzyPlaces.apply(this,arguments); }
  function goToLocalPlace(){ return IM_SEARCH.goToLocal.apply(this,arguments); }   /* (ux-next) the host's name for IM_SEARCH.goToLocal (a direct export, so not the shim tests/engine-app-shell-split names) */
  const IM_NEWSCTX=newsContext(IM_HOST);
  function analyzeContext(){ return IM_NEWSCTX.analyzeContext.apply(this,arguments); }
  function rebuildGeoIndex(){ return IM_NEWSCTX.rebuildGeoIndex.apply(this,arguments); }
  const IM_NEWSFEED=newsFeed(IM_HOST);
  function aiTranslateTitles(){ return IM_NEWSFEED.aiTranslateTitles.apply(this,arguments); }
  function fetchData(){ return IM_NEWSFEED.fetchData.apply(this,arguments); }
  function loadNewsFromSupabase(){ return IM_NEWSFEED.loadNewsFromSupabase.apply(this,arguments); }
  function startNews(){ return IM_NEWSFEED.startNews.apply(this,arguments); }
  function newsFeatureOf(){ return IM_NEWSFEED.newsFeatureOf.apply(this,arguments); }   /* (#R416) the ONE news-pin builder */
  const IM_READER=articleReader(IM_HOST);
  function openArticleInSidebar(){ return IM_READER.openArticleInSidebar.apply(this,arguments); }
  function enterReaderPane(){ return IM_READER.enterReaderPane.apply(this,arguments); }   /* (#R435) the Event detail enters the same surface */
  function readerBar(){ return IM_READER.readerBar.apply(this,arguments); }   /* (#R451) …and wears the same bar */
  const IM_COMMBOARD=communityBoard(IM_HOST);
  function cmAddPost(){ return IM_COMMBOARD.cmAddPost.apply(this,arguments); }
  function cmEditPost(){ return IM_COMMBOARD.cmEditPost.apply(this,arguments); }
  function commCatLabel(){ return IM_COMMBOARD.commCatLabel.apply(this,arguments); }
  function imViewProfile(){ return IM_COMMBOARD.imViewProfile.apply(this,arguments); }
  function loadCommunity(){ return IM_COMMBOARD.loadCommunity.apply(this,arguments); }
  function openComposeModal(){ return IM_COMMBOARD.openComposeModal.apply(this,arguments); }
  function renderCommList(){ return IM_COMMBOARD.renderCommList.apply(this,arguments); }
  function setupCommunityLayer(){ return IM_COMMBOARD.setupCommunityLayer.apply(this,arguments); }
  function visibleCommunityPosts(){ return IM_COMMBOARD.visibleCommunityPosts.apply(this,arguments); }
  const IM_READOUT=mapReadout(IM_HOST);
  function _demZoomForSpan(){ return IM_READOUT._demZoomForSpan.apply(this,arguments); }
  function demElevAt(){ return IM_READOUT.demElevAt.apply(this,arguments); }
  function demElevBilinear(){ return IM_READOUT.demElevBilinear.apply(this,arguments); }
  function demZoomForMap(){ return IM_READOUT.demZoomForMap.apply(this,arguments); }
  function fetchBathymetry(){ return IM_READOUT.fetchBathymetry.apply(this,arguments); }
  function fmtElevVal(){ return IM_READOUT.fmtElevVal.apply(this,arguments); }
  function fmtLL(){ return IM_READOUT.fmtLL.apply(this,arguments); }
  function handleMapClick(){ return IM_READOUT.handleMapClick.apply(this,arguments); }
  function refreshGrid(){ return IM_READOUT.refreshGrid.apply(this,arguments); }
  function renderCoordReadout(){ return IM_READOUT.renderCoordReadout.apply(this,arguments); }
  function setGrid(){ return IM_READOUT.setGrid.apply(this,arguments); }
  function showMeasureTip(){ return IM_READOUT.showMeasureTip.apply(this,arguments); }
  function updateCompass(){ return IM_READOUT.updateCompass.apply(this,arguments); }
  function updateCoord(){ return IM_READOUT.updateCoord.apply(this,arguments); }
  function updateLayerReadout(){ return IM_READOUT.updateLayerReadout.apply(this,arguments); }
  function warmDEMTiles(){ return IM_READOUT.warmDEMTiles.apply(this,arguments); } function demTilePoints(){ return IM_READOUT.demTilePoints.apply(this,arguments); } function releaseDEMHold(){ return IM_READOUT.releaseDEMHold.apply(this,arguments); }   /* (#R221) one point per DEM TILE, and the pin the intensity field holds them with */
  function demSnapshot(){ return IM_READOUT.demSnapshot.apply(this,arguments); } function demVoidStats(){ return IM_READOUT.demVoidStats.apply(this,arguments); }   /* (#R191) a frozen DEM for a field built over several frames; (#R265) …and the holes in the published elevation data, counted (the shell has a line budget — tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795) */
  const IM_ELEVPROF=elevationProfile(IM_HOST);
  function _openProfilePanel(){ return IM_ELEVPROF._openProfilePanel.apply(this,arguments); }

  /* Coalesce resizes to one per frame (#32) — the sidebar open/close transition fires the
     ResizeObserver dozens of times; calling map.resize() on each caused a visible flicker. */
  /* (#R158) SIDEBAR-SLIDE FLICKER ("左右のサイドバーを開閉する際の地図のフリッカーを無くして"). Root cause: while a
     sidebar's width animates (left: .sidebar margin-left reflows the flex map-container; right: #map-container margin-right),
     the map-container box changes EVERY frame, so the ResizeObserver → map.resize() reallocates the WebGL back-buffer ~25×
     during the ~0.4 s slide, each realloc a brief blank/stretched frame. Fix (the frosted-mode path already proves it):
     SUPPRESS the per-frame resize while a known sidebar slide is in flight and resize the buffer exactly ONCE at
     transitionend — the canvas CSS-scales its existing buffer for the ~0.4 s (imperceptible) then snaps sharp. Only the
     TIMING of the buffer resize changes; layout, animation curves and camera are untouched. */
  /* (#R160) The sidebars now OVERLAY a fixed full-width map (desktop; mobile uses the bottom sheet) — see the
     layout CSS. The map-container NEVER changes size when a panel opens or closes, so there is nothing to resize
     or re-anchor on toggle: the map physically cannot move. The entire R158/R159 per-frame-resize + edge-anchor
     machinery (`_sbBeginAnim`/`_sbReanchor`/`_sbCaptureAnchor`/`_sbFinishAnim`) is DELETED — it was the "余計な事"
     that fought a problem which no longer exists, and it was itself what jerked the map around. We keep only a
     coalesced resize for GENUINE viewport/container size changes (window resize, devtools, rotation). */
  let _rsRAF=0; const coalescedResize=()=>{ if(_rsRAF) return; _rsRAF=requestAnimationFrame(()=>{ _rsRAF=0; try{ GE().render.resize(); }catch(_){} }); };
  if('ResizeObserver' in window) new ResizeObserver(coalescedResize).observe(document.getElementById('map-container'));
  window.addEventListener('resize',coalescedResize);
  /* (#R160) Back-compat shim: a couple of callers still do `_sbBeginAnim(onEnd)` to "reveal the panel, then
     notify". There is no camera animation to run anymore (the map doesn't move), so just coalesce a resize in
     case the viewport genuinely changed and fire the callback on the next frame. */
  window._sbBeginAnim=function(onEnd){ try{ coalescedResize(); }catch(_){} if(typeof onEnd==='function') requestAnimationFrame(()=>{ try{ onEnd(); }catch(_){} }); };

  /* Google-Earth-style navigation feel: stepless wheel zoom centerd on the cursor, a little
     snappier than the default, plus a low-angle tilt limit so you can lean into the horizon. */
  if(GE().hasRenderer()){ try{
    GE().input.setZoomRate(1/300,true);       /* default 1/450 → a touch more responsive */
    GE().input.setZoomRate(1/90);             /* trackpad pinch */
    /* (#R171) 78° is the STANDARD ceiling, not the only one — Settings ▸ Map behaviour ▸ "Map tilt limit"
       can hand over the renderer's whole 0-180° range.
       (#R178) …and this line no longer WRITES it. It used to set 78 outright and win by accident of
       ordering: window.IntMapTilt polled for IntMapGeoEngine, which did not exist until map.on('load'),
       which is after here. The engine is imported before the map now, so the tilt module applied the
       saved "unlimited" first and this line silently took it back — measured, the ceiling read 78 after
       a reload with the setting on. There is one owner of the ceiling, and it is the tilt module;
       asking it to apply gives 78 for a fresh profile and 180 for a saved choice, from one place. */
    if(window.IntMapTilt&&window.IntMapTilt.apply) window.IntMapTilt.apply();
    else GE().camera.setMaxPitch(78);
    GE().input.set('keyboard',true);
    GE().input.set('dragRotate',true);
  }catch(_){} }
  /* (#R200) moved to js/wheel-zoom.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  /* The Settings sliders show a PERCENT OF THE DEFAULT, and the default is the feel the owner tuned: observed 2026-11-27 (owner's own
     settings: Zoom 170% / Pan 170% / Inertia 110% of the older raw scale), adopted as the new 100%. imNav* hold the slider value
     (1 = default); NAV_BASE is the one place that turns it into the raw rate (wheel-zoom, double-tap zoom, loadSettings' migration).
     Expires when the owner re-tunes the default. */
  const NAV_BASE=Object.freeze({ zoom:1.7, pan:1.7, inertia:1.1 });
  makeWheelZoom(IM_HOST, { GE, i18n, NAV_BASE });
  /* (#R200) moved to js/label-occlusion.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  _IM_LABELOCCLUSION = makeLabelOcclusion(IM_HOST, { GE, isMobile });
  /* =============================================================================
   *  EXPANDED GEO DICTIONARY — drives accurate news pin placement.
   *  Longer keywords are checked first to prefer "Tel Aviv" over "Israel".
   *  ============================================================================= */
  /* Grouped by type so every entry can be stamped flashpoint / city / country / region,
     then flattened into `geoDB` below. The scorer uses `type` to reward more local /
     higher-risk places (see scoreGeo). */
  let geoRaw={};
  /* geoDB is the flat, matcher-compiled index, rebuilt from geoRaw whenever the
     Supabase data (re)loads. Starts empty; populated by loadGeoFromSupabase(). */
  let geoDB=[];

  /* (#R162) moved to js/gazetteer.js — see Architecture.md "File layout". */
  const _BUILTIN_GZ=window.IntMapGazetteer.builtin, _EXTRA_GZ=window.IntMapGazetteer.extra;
  /* (#R198) the reduce that used to build this index moved into js/gazetteer.js — see the note there.
     Nothing in THIS file reads it any more; HOST.BUILTIN_GAZETTEER (above) calls index() on every
     access, because the world rows (data/gazetteer-world.json) arrive after boot and a captured
     object would be the pre-#R198 table forever. */
  /* (#R167) moved verbatim to js/tables.js — see Architecture.md §3.1. */
  const {_ORG_GZ,_DEMONYM_GZ,sourceDict}=IntMapTables;
  /* Precompiled longest-first matchers. Latin keys use word boundaries so short acronyms
     ("AP","RT") don't match inside unrelated words; CJK keys use substring. */
  const _pubMatchers=(()=>{ const cjk=/[　-ヿ㐀-鿿ｦ-ﾟ]/;
    return Object.entries(sourceDict).map(([k,v])=>{ const isC=cjk.test(k);
      return { loc:v.loc, label:k, cjk:isC, re:isC?null:new RegExp('\\b'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i') }; })
      .sort((a,b)=>b.label.length-a.label.length); })();
  /* (#R169) moved verbatim to js/news-context.js — see Architecture.md §3.1. */

  /* (#R167) moved verbatim to js/tables.js — see Architecture.md §3.1. */
  /* (#R169) moved verbatim to js/place-labels.js — see Architecture.md §3.1. */
  /* (#R169) moved verbatim to js/place-labels.js — see Architecture.md §3.1. */
  /* (#R225) there are no geo sources any more. ⚠ `triggerLayerHover` KEEPS ITS NAME — js/companies-ui.js and
     js/news-ui.js call it from inline handlers with a `layerRef` that is now always empty, and the
     early return was always the answer for that. It no longer drives a layer family that is gone. */
  window.triggerLayerHover=function(k,h){ if(!k) return; if(h) forceHoverLayers.add(k); else forceHoverLayers.delete(k); };

  let countryGeo=null, countryStats={}, countryDataLoaded=false, countryDataPromise=null;
  /* (#R22) GDP (PPP) + GDP-per-capita (PPP), live from the World Bank (NY.GDP.MKTP.PP.CD /
     NY.GDP.PCAP.PP.CD, most-recent value per country), merged into countryStats as gdpPPP (billions)
     and gdppcPPP (current international $). Cached 30 days. Used by Stats, the country popup, compare
     and the GDP-per-capita layer (its readout shows nominal + PPP). */
  let gdpPPPLoaded=false, gdpPPPPromise=null, _pppLast=null;
  function _mergePPP(pc,tot){ try{ _pppLast={pc,tot};
      Object.keys(countryStats).forEach(code=>{ const s=countryStats[code];
        const _v=(m)=>m&&m[code]!=null?(typeof m[code]==='object'?m[code]:{v:m[code],y:null}):null, a=_v(pc), b=_v(tot);   /* (countries-companies) {v,y}: the year rides with the value — js/country-figures.js */
        if(a) setFigure(s,'gdppcPPP',a.v,a.y,'World Bank'); if(b) setFigure(s,'gdpPPP',b.v/1e9,b.y,'World Bank'); });
      gdpPPPLoaded=true;
      /* refresh anything currently showing GDP */
      try{ if(typeof window._imCountryCardRefresh==='function') window._imCountryCardRefresh(); }catch(_){}   /* (countries-companies) the open card's own refresher — the old line called `topBtns`, which exists only inside js/countries-ui.js, so a ReferenceError (swallowed here) left the card without the PPP that had just arrived */
      try{ if(typeof currentMode!=='undefined'&&currentMode==='stats'&&typeof renderStats==='function') renderStats(); }catch(_){}
      try{ if(GE().layers.has('gdppc-fill')) { /* readout fmt already reads the new field */ } }catch(_){}
    }catch(_){} }  function _reapplyPPP(){ if(_pppLast) _mergePPP(_pppLast.pc,_pppLast.tot); }   /* (#R375) js/countries-ui.js adds rows to this table long after the merge ran; they need the same figures. Replays the KEPT payload — never a second copy of the merge. ⚠ ON THIS LINE because tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795 budgets the app shell at 8,000 lines and it was at 7,999; the WHY lives at the call site, which is not in the shell. */
  function loadGdpPPP(){
    if(gdpPPPPromise) return gdpPPPPromise;
    gdpPPPPromise=(async()=>{
      try{ const c=JSON.parse(localStorage.getItem('intmap_gdpppp_v2')||'null');
        if(c&&c.ts&&(Date.now()-c.ts<30*864e5)&&c.pc){ _mergePPP(c.pc,c.tot); return; } }catch(_){}
      const fetchInd=async(k)=>{ const r=await readWorldBank({ code:wbIndicator(k).code, mrnev:1, perPage:400 }); const out={};   /* (country-analysis-unify) js/wb-indicators.js — anything but an answer is `{}`, as before */ r.rows.forEach(d=>{ if(d.iso3) out[d.iso3]={v:d.v,y:d.y||null}; }); return out; };
      const [pc,tot]=await Promise.all([fetchInd('gdppcppp'),fetchInd('gdpppp')]);
      if(Object.keys(pc).length||Object.keys(tot).length){ try{ localStorage.setItem('intmap_gdpppp_v2',JSON.stringify({ts:Date.now(),pc,tot})); }catch(_){} }
      _mergePPP(pc,tot);
    })();
    return gdpPPPPromise;
  }
  /* (#R195) the held 10 m country geometry (js/countries-ui.js) reaches the renderer HERE — the one
     moment something is about to draw it. Flushed before the layers are shown, so the first frame
     with Countries(info) on already carries the fine outline rather than the 110 m stand-in. ⚠⚠ (#R216) `force` — «about to draw it» was only ever the Countries tab, so every choropleth painted that stand-in under the 10 m border line. setSourceData CLEARS FEATURE STATE: flush BEFORE the paint, and repaint when a later one lands (js/world-packs.js hiResCountries). DEV-NOTES #R216 §4. */
  window._imFlushCountryGeo=function(force){ try{
    const hi=window._imCountryGeoPending; if(!hi) return false;
    if(!(GE().hasRenderer()&&GE().layers.hasSource('countries'))) return false;
    if(!(force===true||countryInfoOn)) return false;
    GE().layers.setSourceData('countries',hi); window._imCountryGeoPending=null; return true;
  }catch(_){ return false; } };
  function applyCountryVisibility(){ if(!GE().hasRenderer()||!GE().layers.has('country-fill'))return; const v=countryInfoOn?'visible':'none';
    if(countryInfoOn){ try{ window._imFlushCountryGeo(); }catch(_){} }
    GE().layers.setLayout('country-fill','visibility',v); GE().layers.setLayout('country-line','visibility',v); }
  const fmtMoney=(b)=>!b?'—':(b>=1000?'$'+(b/1000).toFixed(2)+'T':'$'+b.toFixed(0)+'B');
  const fmtPc=(v)=>v?'$'+Math.round(v).toLocaleString():'—';
  /* (#R240) a country's name in the reader's language. The MECHANISM is in js/countries-ui.js
     (`window._imCldrRegion`) rather than here: a mechanism with a name is a subject of its own
     file, and the shell does not grow to hold one — so a new mechanism goes
     where the feature lives, never into the shell. See there for why it is CLDR and not a table. */
  const cName=(s,f)=>{
    if(currentLang==='jp'&&s&&s.nameJp) return s.nameJp;
    if(currentLang!=='en'&&s&&s.a2&&window._imCldrRegion){ const n=window._imCldrRegion(s.a2,currentLang); if(n) return n; }
    return (s&&s.nameEn)||f||'—';
  };
  function hideCountryInfo(){ document.getElementById('country-info').style.display='none'; }
  function resolveCountryId(feat){
    const p=(feat&&feat.properties)||{};
    /* Only accept a candidate that actually exists in countryStats. MapLibre may
       auto-assign a NUMERIC feature id (our GeoJSON used non-numeric string ids),
       so the old code returned feat.id like "12" → countryStats miss → all N/A. */
    const cands=[feat&&feat.id, p.ISO_A3_EH, p.ISO_A3, p.ADM0_A3, p.SOV_A3, p.ADM0_A3_US, p.ADM0_ISO];
    for(const c of cands){ if(c!=null && c!=='' && c!=='-99' && countryStats[String(c)]) return String(c); }
    /* Fallback: match by English name */
    const nm=(p.NAME_EN||p.ADMIN||p.NAME||'').toLowerCase();
    if(nm){ const hit=Object.values(countryStats).find(s=>(s.nameEn||'').toLowerCase()===nm); if(hit) return hit.code; }
    return '';
  }
  /* (#R39) Wikipedia-style integrated page: an intro placeholder (filled async with a Wikipedia extract +
     thumbnail) then the data GROUPED into Geography / Economy / Society / Politics & defense sections —
     not a bare flat列挙. ("Wikipediaのような統合情報ページにして") */
  /* Close handler for the country popup */
  function _wireCountryPopupClose(){
    const popup=document.getElementById('country-popup');
    const closeBtn=document.getElementById('cp-close');
    if(closeBtn) closeBtn.onclick=()=>{ popup.style.display='none'; };
  }

  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */
  function toggleGrid(){ setGrid(!isGridOn); }
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */

  /* ===== Units & measurement =====
   * Auto-scale: metric flips km→m below 1 km; imperial flips mi→ft (yd for mid range) below 0.19 mi.
   */
  function fmtMetricDist(km){
    if(km<1){
      const m=km*1000;
      return (m<10?m.toFixed(1):Math.round(m))+' m';
    }
    return (km<10?km.toFixed(2):km<100?km.toFixed(1):Math.round(km).toLocaleString())+' km';
  }
  function fmtImperialDist(km){
    const mi=km*KM2MI;
    if(mi<0.0095){ /* less than 50 ft → show ft */
      const ft=mi*5280;
      return (ft<10?ft.toFixed(1):Math.round(ft))+' ft';
    }
    if(mi<0.19){ /* up to ~1000 ft → show yards */
      const yd=mi*1760;
      return Math.round(yd).toLocaleString()+' yd';
    }
    return (mi<10?mi.toFixed(2):mi<100?mi.toFixed(1):Math.round(mi).toLocaleString())+' mi';
  }
  const uDist=(km)=>({m:fmtMetricDist(km), i:fmtImperialDist(km)});
  function fmtMetricArea(k){
    if(k<0.01){ /* < 10,000 m² → m² */
      const m2=k*1e6;
      return Math.round(m2).toLocaleString()+' m²';
    }
    if(k<1){ /* hectares range */
      return (k*100).toFixed(2)+' ha';
    }
    return Math.round(k).toLocaleString()+' km²';
  }
  function fmtImperialArea(k){
    const mi2=k*0.386102;
    if(mi2<0.0004){ /* < ~10,000 ft² */
      const ft2=k*10763910;
      return Math.round(ft2).toLocaleString()+' ft²';
    }
    if(mi2<1){
      const ac=mi2*640;
      return ac.toFixed(2)+' ac';
    }
    return Math.round(mi2).toLocaleString()+' mi²';
  }
  const uArea=(k)=>({m:fmtMetricArea(k), i:fmtImperialArea(k)});
  function distHTML(km){ const u=uDist(km); return unitMode==='metric'?u.m:unitMode==='imperial'?u.i:`${u.m} <span class="unit-sub">(${u.i})</span>`; }
  function distTXT(km){ const u=uDist(km); return unitMode==='metric'?u.m:unitMode==='imperial'?u.i:`${u.m} (${u.i})`; }
  function areaHTML(k){ const u=uArea(k); return unitMode==='metric'?u.m:unitMode==='imperial'?u.i:`${u.m} <span class="unit-sub">(${u.i})</span>`; }
  function areaTXT(k){ const u=uArea(k); return unitMode==='metric'?u.m:unitMode==='imperial'?u.i:`${u.m} (${u.i})`; }
  /* (#R11) Temperature in °C / °F / both, chosen in Settings (default both). */
  window.imUnitTemp = (function(){ try{ return localStorage.getItem('intmap_temp_unit')||'both'; }catch(_){ return 'both'; } })();
  function fmtTemp(c){ if(c==null||isNaN(c)) return '—'; const C=Math.round(c)+'°C', F=Math.round(c*9/5+32)+'°F'; const m=window.imUnitTemp||'both'; return m==='c'?C:m==='f'?F:C+' ('+F+')'; }
  window.fmtTemp=fmtTemp;
  /* Convert °C literals embedded in prose (Köppen criteria, scale ticks) to the chosen unit so a
     Fahrenheit setting never leaks °C. Handles single values and ranges ("0–18 °C", "0〜18°C") and
     both minus signs (ASCII "-" and U+2212 "−"). Default ('both') keeps °C and appends (°F). (#R13c) */
  function convTempText(s){ if(s==null) return s; const m=window.imUnitTemp||'both'; if(m==='c') return String(s);
    const f=t=>Math.round(parseFloat(String(t).replace('−','-'))*9/5+32);
    return String(s).replace(/([−-]?\d+(?:\.\d+)?)(?:(\s*[–—~〜]\s*)([−-]?\d+(?:\.\d+)?))?\s*°C/g,(mm,a,sep,b)=>{
      if(b!=null){ return m==='f' ? (f(a)+sep+f(b)+' °F') : (mm+' ('+f(a)+sep+f(b)+' °F)'); }
      return m==='f' ? (f(a)+' °F') : (mm+' ('+f(a)+' °F)'); }); }
  window.convTempText=convTempText;
  function bearingDeg(a,b){ return (turf.bearing(turf.point(a),turf.point(b))+360)%360; }
  /* (#R289) the sixteen points come from js/compass.js — see its header for why 「NE」 was the
     answer in nine languages until this round. */
  function compassDir(deg){ return window.IntMapCompass.point(deg,currentLang,16); }

  let measureSnapClose=false;        /* true while the cursor hovers the first measure vertex */
  const SNAP_PX=22;                  /* screen-space radius that counts as "on the first point" */
  /* ══ (#R196) MOVED VERBATIM TO js/geodesy.js ════════════════════════════════════
     111 lines of antimeridian / pole-safe geometry — the seam clipping, the polar caps, the geodesic
     disk and the feature sanitiser. It reads nothing from this scope, so the move needed no handover
     at all, and tests/shell-panels-tools-checks.test.mjs (#R196) proves the 111 lines are byte-identical to what was here.
     ⚠ Re-bound under the ORIGINAL names below: IM_HOST publishes five of them and js/tool-panel.js,
     js/seismic.js, js/dash-extended.js and js/atlas-console.js read them through it. */
  /* ⚠ HOISTED FUNCTION DECLARATIONS, NOT `const`. Five of these six are bound AT FACTORY TIME by
     js/tool-panel.js, js/seismic.js, js/dash-extended.js and js/atlas-console.js through IM_HOST, and
     a factory can run before a `const` further down this closure is initialised — which is exactly
     #R167's dead-zone rule and #R189's silent total loss. Written as declarations they are defined
     from the first line of the closure, like every other IM_HOST function. (Caught by
     tests/module-split-checks.test.mjs (#R167) #5 on the first attempt, which is what that test is for.) */
  function _gcRingUnwrapped(){ return window.IntMapGeodesy._gcRingUnwrapped.apply(null,arguments); }
  function _splitPolyToWindows(){ return window.IntMapGeodesy._splitPolyToWindows.apply(null,arguments); }
  function _splitLineToWindows(){ return window.IntMapGeodesy._splitLineToWindows.apply(null,arguments); }
  function diskFillPolys(){ return window.IntMapGeodesy.diskFillPolys.apply(null,arguments); }
  function diskOutlineLines(){ return window.IntMapGeodesy.diskOutlineLines.apply(null,arguments); }
  function sanitizeFeatures(){ return window.IntMapGeodesy.sanitizeFeatures.apply(null,arguments); }
  function refreshTool(){ if(GE().layers.hasSource('tool-source')) GE().layers.setSourceData('tool-source',{type:'FeatureCollection',features:sanitizeFeatures(buildToolFeatures())}); }

  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */
  function hideMeasureTip(){ document.getElementById('measure-tooltip').style.display='none'; }
  function totalDistance(p){ let s=0; for(let i=1;i<p.length;i++)s+=turf.distance(turf.point(p[i-1]),turf.point(p[i]),{units:'kilometers'}); return s; }   /* ⚠⚠⚠ (#R747) THE MEASUREMENT ITSELF, SO THE ANSWER CAN CONTAIN IT: js/atlas-console.js's `case 'measure'` put the number on the tool panel and NOWHERE in the reply, so a reader who asked for a distance got a drawn line and no distance (measured on production). `distTXT` honours their unit setting. DEV-NOTES #R747 §8. */ function measureReading(pts){ try{ const p=(pts&&pts.length?pts:measurePoints)||[]; if(p.length<2) return null; const km=totalDistance(p), b=bearingDeg(p[0],p[p.length-1]); return { km, text:distTXT(km), bearing:b, bearingText:compassDir(b) }; }catch(_){ return null; } }
  function ringArea(p){
    if(p.length<3)return 0;
    try{
      /* Great-circle ring in CONTINUOUS longitude (#5): turf.area's spherical formula uses lon/lat
         differences, so an unwrapped ring (lon possibly outside ±180) yields the correct geodesic
         area even across the antimeridian — no seam-jump distortion. */
      const ring=_gcRingUnwrapped(p,48);
      const first=ring[0], last=ring[ring.length-1];
      if(first[0]!==last[0]||first[1]!==last[1]) ring.push(first.slice());
      if(ring.length<4) return turf.area(turf.polygon([[...p,p[0]]]))/1e6;
      return turf.area(turf.polygon([ring]))/1e6;
    }catch(e){return 0;}
  }

  /* (#R9) Area is no longer a standalone button — Measure auto-closes into area mode — and Measure/Draw
     live inside one "Measure ▾" dropdown, so the toolbar highlight is computed null-safe here and the
     dropdown trigger lights up for measure/area/draw. */
  function _syncToolBtns(){
    ['measure','radius'].forEach(m=>{ const b=document.getElementById('btn-tool-'+m); if(b) b.classList.toggle('tool-on', toolMode===m); });
    const trig=document.getElementById('btn-measure-menu');
    if(trig) trig.classList.toggle('tool-on', toolMode==='measure'||toolMode==='area'||toolMode==='radius'||toolMode==='volume'||!!(window.DrawTool&&window.DrawTool.active&&window.DrawTool.active()));   /* (#R170) +volume */   /* (#R151) Radius now lives in the Measure menu → its trigger reflects an active radius too */
    try{ window._mAddPointUpdate&&window._mAddPointUpdate(); }catch(_){}   /* show/hide the mobile "+Add point" button with the tool state (#R13) */
  }
  window._syncToolBtns=_syncToolBtns;
  /* ══ (radius-close-clears) LEAVING THE RADIUS TOOL TAKES ITS CIRCLES WITH IT ══════════════════════════════════
     「この中で、Radiusだけウィンドウを消しても消えないのはキモイ。」 (2026-10-05, the Measure menu: Distance / area, Draw,
     Radius, 3-D volume). Closing Distance/area drops its unsaved line (`measurePoints=[]` below) and closing 3-D volume
     drops its box (`release()`), but the radius circles lived in `radiusItems`, which `buildToolFeatures` draws whatever
     the tool — so they stayed on the map with no window left to edit or remove them. The same rule now holds for all
     four: what the tool made and was not kept goes when the tool is left (closed, or another tool chosen). Keeping a
     circle is the panel's «Done» (`_finalizeMeasurement`), which writes it as a map annotation before it leaves. */
  function _leaveRadius(){ if(toolMode!=='radius'||!radiusItems.length) return; radiusItems=[]; window._activeRadiusId=null; }
  function exitTool(){
    try{ if(toolMode==='volume'&&window.IntMapVolume3D) window.IntMapVolume3D.release(); }catch(_){}   /* (#R170) closing the tool removes its 3-D box; (#R171) release() also hands the drag gesture back */
    _leaveRadius();
    toolMode=null; liveCursor=null; measureSnapClose=false;
    _syncToolBtns();
    measurePoints=[]; hideMeasureTip(); refreshTool();
    document.getElementById('map-container').classList.remove('tool-active');   /* (#R25) double-tap zoom is now the custom sensitivity-aware handler (built-in stays off) */
    document.getElementById('tool-panel').style.display='none';
  }
  function setTool(mode){
    if(toolMode===mode){ exitTool(); return; }
    try{ if(toolMode==='volume'&&mode!=='volume'&&window.IntMapVolume3D) window.IntMapVolume3D.release(); }catch(_){}   /* (#R170/#R171) */
    _leaveRadius();   /* (radius-close-clears) another tool chosen: the same as closing */
    toolMode=mode; _syncToolBtns();
    measurePoints=[]; hideMeasureTip(); refreshTool();
    document.getElementById('map-container').classList.add('tool-active'); if(GE().hasRenderer())GE().input.set('doubleClickZoom',false);
    const p=document.getElementById('tool-panel'); p.style.left=''; p.style.top=''; p.style.right=''; updateToolPanel();
  }
  /* (#R169) moved verbatim to js/window-manager.js — see Architecture.md §3.1. */
  try{ window.bringToFront=bringToFront; window.addEdgeResize=addEdgeResize; window.registerWindow=registerWindow; }catch(_){}

  window.removeRadiusItem=function(id){ radiusItems=radiusItems.filter(c=>c.id!==id); if(window._activeRadiusId===id) window._activeRadiusId=null; refreshTool(); updateToolPanel(); };
  window.clearAllRadius=function(){ radiusItems=[]; window._activeRadiusId=null; refreshTool(); updateToolPanel(); };
  /* Radius from an already-chosen point (right-click menu + map-click popup, #54): drop the circle at
     a fixed center, then let the user tune radius / color in the tool panel. */
  window._radiusFromPoint=function(lng,lat){ if(toolMode!=='radius') setTool('radius'); const same=radiusItems.find(r=>r&&r.center&&(+r.center[0]).toFixed(5)===(+lng).toFixed(5)&&(+r.center[1]).toFixed(5)===(+lat).toFixed(5)&&Math.abs((+r.radiusKm||0)-(+radiusKm||0))<1e-6); if(same){ same.color=radiusColor; same.opacity=radiusOpacity; window._activeRadiusId=same.id; refreshTool(); updateToolPanel(); return; } const id='r_'+Date.now()+'_'+Math.random().toString(36).slice(2,6); radiusItems.push({id,center:[lng,lat],radiusKm,color:radiusColor,opacity:radiusOpacity}); window._activeRadiusId=id; refreshTool(); updateToolPanel(); };   /* ⚠⚠⚠ (#R747) A CIRCLE IS ITS CENTRE AND ITS RADIUS, NOT ITS COLOUR: seven identical 500 km circles stacked on Tokyo because each retry re-issued the draw in a different colour. A different radius is a real second circle. DEV-NOTES #R747 §9. */
  /* Measure: step back one point (#38). If a closed area drops below 3 points it re-opens as a line. */
  window._measureUndo=function(){ if(!measurePoints.length) return; measurePoints.pop(); if(toolMode==='area' && measurePoints.length<3){ toolMode='measure'; _syncToolBtns(); } liveCursor=null; refreshTool(); updateToolPanel(); };
  /* (#R9/#51) "News in this area": filter the analyzed news to the drawn radius/polygon and show it in
     the News feed, with a dismissable banner. Reuses the same geometry as the AI area-summary. */
  window._searchNewsInArea=function(){
    if(!hasTurf()){ try{ imToast(IntMapLang.t(currentLang,'Turf.js unavailable','Turf.js（図形計算）を読み込めませんでした')); }catch(_){} return; }
    let test=null;
    if(toolMode==='radius'){ if(!radiusItems.length){ try{ imToast(t('aiSumNoArea')); }catch(_){} return; } const items=radiusItems.slice(); test=(lng,lat)=>items.some(c=>{ try{ return turf.distance(turf.point(c.center),turf.point([lng,lat]),{units:'kilometers'})<=c.radiusKm; }catch(_){ return false; } }); }
    else if(toolMode==='area'){ if(measurePoints.length<3){ try{ imToast(t('aiSumNoArea')); }catch(_){} return; } let poly; try{ poly=turf.polygon([[...measurePoints,measurePoints[0]]]); }catch(_){ return; } test=(lng,lat)=>{ try{ return turf.booleanPointInPolygon(turf.point([lng,lat]),poly); }catch(_){ return false; } }; }
    else return;
    window._newsAreaTest=test;
    if(currentMode!=='news'){ try{ const b=document.getElementById('btn-news'); if(b) b.click(); }catch(_){} }
    try{ startNews(); }catch(_){}
    showAreaNewsBanner();
  };
  window._clearNewsArea=function(){ window._newsAreaTest=null; const b=document.getElementById('area-news-banner'); if(b) b.remove(); try{ if(currentMode==='news'||currentMode==='saved') startNews(); }catch(_){} };
  function showAreaNewsBanner(){
    let b=document.getElementById('area-news-banner');
    if(!b){ b=document.createElement('div'); b.id='area-news-banner'; b.style.cssText='display:flex;align-items:center;gap:8px;justify-content:space-between;margin:0 0 8px;padding:7px 11px;border-radius:9px;background:rgba(10,132,255,0.12);border:1px solid var(--primary-color);font-size:12px;color:var(--text-main);';
      const feed=document.getElementById('live-news-feed'); if(feed&&feed.parentNode) feed.parentNode.insertBefore(b,feed); }
    b.innerHTML='<span>'+icon('pin')+' '+(IntMapLang.t(currentLang,'Showing news in the selected area','選択範囲のニュースのみ表示中','Nur News im gewählten Bereich','Показаны новости выбранной области','Mostrando noticias del área seleccionada'))+'</span><button data-im-click="newsAreaClear" style="background:none;border:none;color:var(--primary-color);font-weight:700;cursor:pointer;font-size:12px;white-space:nowrap;">× '+(IntMapLang.t(currentLang,'Clear','解除','Aufheben','Сбросить','Quitar'))+'</button>';
  }

  /* ===== AI FEATURE 3: spatial news summarization (radius / area) =====
     Collect the news pins whose coordinates fall inside the drawn circle(s) or polygon,
     then ask the LLM for a ~3-line geopolitical read on the region. */
  /* Shared report+run used by BOTH the drawn-area summary and the live-view summary. */
  function _aiAreaSummarize(uniq, titleKey){
    const rep=aiReport({ title:t(titleKey), sub:t('aiSumSub').replace('{n}',uniq.length) });
    const run=async()=>{
      rep.setLoading(t('aiThinking'));
      try{
        const lines=uniq.map((p,i)=>`${i+1}. [${p.name||'?'}] ${p.title||''}${p.publisher?' ('+p.publisher+')':''}`).join('\n');
        const sys = personaPrompt('working here as the geopolitical analyst of IntMap')+(IntMapLang.t(currentLang,"Below are news headlines reported within a single geographic area. In about three concise lines, summarize what is happening in this region from a geopolitical perspective. Begin each line with '- '. Stay grounded in the given headlines and avoid over-speculation.","以下は、ある地理的範囲内で報じられているニュース見出しの一覧です。この地域で今何が起きているのかを地政学的観点から、日本語で簡潔に3行程度に要約してください。各行は「・」で始めてください。与えられた見出しの範囲内で述べ、過度な推測は避けてください。"))+window._aiLangLine();
        const out=await askAI('Headlines:\n'+lines, sys);
        rep.setBody(out||'');
      }catch(e){ rep.setError((e&&e.message)||t('aiError'), run); }
    };
    run();
  }
  /* (#R101/#R430) "Summarize this view" is GONE, by the user's own explicit request
     (「今の表示エリアを要約ボタンはいらない」, commit 12958ef). #R101 removed the button and left this
     function behind null-guarded; #R430 removed the function, its CSS and its 9-language strings.
     ⚠ The AREA summary (#ai-summarize-btn -> js/tool-panel.js) is a DIFFERENT, live feature that
     shares _aiAreaSummarize() and the 'aiSum*' strings — do not follow this removal into those. */
  aiButtonSyncers.push(function(){ const b=document.getElementById('ai-summarize-btn'); if(!b) return; b.classList.toggle('ai-needs-key',!aiReady()); b.title=aiReady()?'':t('aiNoKey'); });
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */

  /* ===== Coord readout (coords + elevation/depth) ===== */
  let elevTimer=null, lastElev='', _elevSeq=0, _crLng=null, _crLat=null, lastLayerVal='';
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */
  /* (#R19) Hard cap on retained DEM tiles (LRU): a 400 km Line-of-Sight at z13 touches hundreds of
     tiles; each cached 256² canvas+pixels is ~½ MB, and they previously accumulated FOREVER — a real
     mobile OOM vector ("重い動作をすると頻繁にブラウザが落ちます"). Map preserves insertion order, so
     evicting the first non-loading entries is a cheap LRU. */
  const _DEM_CACHE_MAX=_imPhoneClass()?140:560, _DEM_LEASE_MAX=_imPhoneClass()?(480+128):(1600+512);   /* (#R21) follows the raised desktop LOS tile budget; (#R498) the DEVICE, not the width; (#R671) …and how far the ceiling may float while a build PINS — the two windows one intensity field holds (js/seismic.js TILE_BUDGET + TILE_BUDGET_FAR). Why it must be exactly that, and what it is in bytes: js/map-readout.js */
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */
  /* (#R169) moved verbatim to js/elevation-profile.js — see Architecture.md §3.1. */
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */
  window.fmtElevVal=fmtElevVal;
  function elevText(e){ return e<0 ? `${t('depth')} ${fmtElevVal(Math.abs(e))}` : `${t('elev')} ${fmtElevVal(e)}`; }
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */
  /* Warm the DEM tile cache across the visible area once the camera settles, so the
     elevation/depth readout is instant on hover (kills the first-hover network wait). */
  /* ══ (sat-arcgis-3d) THE GRID IS LAID OVER THE SCREEN, NOT OVER THE BOUNDS ══════════════════════════
     The readout reads the tile under the POINTER, so what is worth warming is what a pointer can reach:
     the screen. The old grid was laid over `getBounds()` — the same thing only while the view is flat and
     north-up. Pitched, the bounds run to the horizon (and rotated, past the corners), so the 49 points fell
     on 49 different far-away tiles the pointer barely covers: MEASURED with terrain OFF at pitch 70°, 35–112
     DEM reads per camera move, issued while the satellite tiles were still loading. The same 7×7 points
     taken on the screen (sky excluded — `onSurface`) are the same warm-up flat, and pitched they follow
     where the ground actually is on screen. */
  /* (map-smooth) THE WARM-UP RUNS IN IDLE TIME, ONE ROW OF THE GRID AT A TIME, AND STOPS WHEN THE MAP MOVES AGAIN.
     MEASURED (scripts/map-motion.mjs, desktop, --cpu 4): this function was a 98 ms task on the frame after a
     gesture ended — 49 demElevAt calls in one go, which is exactly when the next wheel notch or drag arrives. The
     reads are a warm-up for a hover that has not happened yet, so they yield: one row (7 points) per idle slice,
     and a new movestart drops what is left (the next moveend asks again from where the map is then). */
  function prefetchDEMViewport(){
    if(!GE().hasRenderer()||_imPhoneClass()) return;   /* (#R498) 49 DEM reads on every settle is a phone cost in either orientation */
    const run=(prefetchDEMViewport.run=(prefetchDEMViewport.run||0)+1), STEP=6;
    const idle=(fn)=>{ try{ if(typeof requestIdleCallback==='function') return requestIdleCallback(fn,{timeout:500}); }catch(_){} return setTimeout(fn,16); };
    let i=0;
    const row=()=>{
      if(run!==prefetchDEMViewport.run) return;
      try{ const z=demZoomForMap(); const sz=GE().render.size(), W=sz.width, H=sz.height; if(!(W>0&&H>0)) return;
        for(let j=0;j<=STEP;j++){ const pt=[W*i/STEP, H*j/STEP];
          if(GE().coords.onSurface(pt)===false) continue;
          const ll=GE().coords.unproject(pt); if(ll&&isFinite(ll.lng)&&isFinite(ll.lat)) demElevAt(ll.lng, ll.lat, null, z); }
      }catch(_){ return; }
      if(++i<=STEP) idle(row);
    };
    idle(row);
  }
  let _demPrefetchT=null;
  if(GE().hasRenderer()){ GE().events.on('moveend',()=>{ clearTimeout(_demPrefetchT); _demPrefetchT=setTimeout(prefetchDEMViewport,200); });
           GE().events.on('zoomend',()=>{ clearTimeout(_demPrefetchT); _demPrefetchT=setTimeout(prefetchDEMViewport,120); });
           GE().events.on('movestart',()=>{ prefetchDEMViewport.run=(prefetchDEMViewport.run||0)+1; clearTimeout(_demPrefetchT); }); }
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */

  /* ===== (#R119) IntMapLayers — the COMMON LAYER DATA CONTRACT ("Atlasが表示中レイヤーの実値を読める仕組み").
     Every registered layer exposes the same tiny interface:
       on()        → is it currently displayed
       label()     → localized display name
       sampleAt(lng,lat) → the REAL value at a point (number/string; may be async) — from the same live sources
                     the layer itself represents (Open-Meteo / marine / air-quality / Köppen pixel sample)
       featuresIn(bounds) → the actual FEATURES in view (point layers: webcams, news, volcanoes…)
       time() / source() / legend() / summary()
     Consumers: Atlas state context (per-layer live summary), the `layerData` action, and analyze evidence.
     Register new layers here in the SAME change that adds them (control-plane rule). ===== */
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  layerRegistry(IM_HOST);

  /* ===== Map event wiring ===== */
  if(GE().hasRenderer()){
    GE().events.on('click',(e)=>{
      if(e.originalEvent?.isTrusted) userMapClick.record(e.lngLat);
      handleMapClick(e.lngLat.lng,e.lngLat.lat,e.point);
    });
    /* (#R25 / #21) Double-tap / double-click zoom now respects the Zoom-sensitivity setting — this is the
       ONE zoom gesture whose amount we CAN tune on touch (MapLibre exposes no pinch-rate API, so continuous
       pinch stays 1:1 — a documented platform limit). The built-in doubleClickZoom is disabled in
       _applyNavSens so this is the sole double-tap zoom path. */
    GE().events.on('dblclick',(e)=>{ refreshTool(); hideMeasureTip();
      if(typeof toolMode!=='undefined' && toolMode) return;
      try{ const s=NAV_BASE.zoom*Math.max(0.25,Math.min(3,+window.imNavZoomSens||1));
        GE().camera.easeTo({zoom:GE().camera.getZoom()+s, around:(e&&e.lngLat)||GE().camera.getCenter(), duration:Math.round(260/Math.max(0.6,s))}); }catch(_){}
    });
    GE().events.on('mousemove',(e)=>{
      updateCoord(e.lngLat.lng,e.lngLat.lat);
      if(!toolMode||!hasTurf())return;
      const c=[e.lngLat.lng,Math.max(-88,Math.min(88,e.lngLat.lat))];   /* polar-safe (#10) */
      liveCursor=c;
      if(toolMode==='measure'&&measurePoints.length>=1){
        const last=measurePoints[measurePoints.length-1];
        /* Detect hover over the first vertex → snap-to-close (#47) */
        const wasSnap=measureSnapClose; measureSnapClose=false;
        if(measurePoints.length>=3){
          try{ const ps=GE().coords.project(measurePoints[0]); if(Math.hypot(ps.x-e.point.x,ps.y-e.point.y)<SNAP_PX) measureSnapClose=true; }catch(_){}
        }
        const tip=document.getElementById('measure-tooltip');
        if(measureSnapClose){ tip.classList.add('closing'); const ar=ringArea(measurePoints); showMeasureTip(e.point,`✓ ${t('measureClickClose')} · ${ar?areaTXT(ar):''}`); }
        else{ tip.classList.remove('closing'); const seg=turf.distance(turf.point(last),turf.point(c),{units:'kilometers'}); showMeasureTip(e.point,`+${distTXT(seg)} · ${bearingDeg(last,c).toFixed(0)}°${compassDir(bearingDeg(last,c))} | Σ ${distTXT(totalDistance([...measurePoints,c]))}`); }
        refreshTool();
      } else if(toolMode==='area'){
        if(measurePoints.length>=2) showMeasureTip(e.point, areaTXT(ringArea([...measurePoints,c])));
        refreshTool();
      }
    });
    GE().events.on('mouseout',()=>{ _crLng=null; if(currentMapType==='sat'){ renderCoordReadout(); } else { const _cr=document.getElementById('coord-readout'); if(_cr) _cr.style.display='none'; } liveCursor=null; if(toolMode) refreshTool(); });
    /* Coalesce occlusion updates to one per animation frame so dragging/spinning the globe stays smooth. */
    /* (#R33) Smoother MOBILE pan/zoom ("カクツク"): skip the per-frame occlusion recompute during a gesture on
       phones (it's the heaviest per-move work) and just settle it on moveend. Desktop keeps per-move.
       ⚠ (#R234) THE GATE IS UNCHANGED — only WHERE the frame comes from (js/runtime.js's one rAF). */
    GE().events.on('move',()=>{ if(window.__fsCamActive) return;
      try{ if(_imPhoneClass()) return; }catch(_){ } RT().frame('shell.occlusion',updateOcclusion); });   /* (#R498) …and the same phone held sideways */
    GE().events.on('moveend',()=>{ if(window.__fsCamActive) return; updateOcclusion(); });   /* (#R95) skip per-frame label declutter while the flight sim drives the camera */
    GE().events.on('rotate',updateCompass); GE().events.on('pitch',updateCompass);
    GE().events.on('moveend',refreshGrid); GE().events.on('zoomend',refreshGrid);
    /* ══ THE BOOT RUNS WHEN THE STYLE CAN TAKE LAYERS, NOT ON MapLibre's `load` ════════════════════
       Everything below asks the renderer to add or show things — the question canDraw() answers
       (#R170) — and its own milestone says so: «4: the style is parsed and the map is usable». It was
       registered on `load`, which MapLibre fires from inside a render and only once every source
       present has loaded: a map busy with a restored link's layers can go minutes without one
       (measured under 4x CPU throttling: never, in 311 s), and a render that throws never reaches it.
       Then the whole-Earth floor, the default layers and the launch-screen milestones never happened
       (dev-notes/2026-09-26-restored-layer-before-style.md). GE().whenCanDraw() resolves once, when
       the style is parsed — and because this wait is registered here, before any layer box exists,
       it is answered before the layer changes js/layer-rows.js held back. */
    GE().whenCanDraw().then(()=>{
      /* (#R178) the contract takes a MODE ('flat' | 'globe' | 'globe-true'), not a MapLibre projection
         spec — the point of the seam is that "a globe" is a request, and each engine decides what
         object expresses it. __imap is published at construction now (see there), not here. */
      PROJ.boot();   /* (#R298) 「平面地図は自由スクロールに一本化して」 — the projection this session opens in, `?flat` included, through the kernel command. js/map-projection.js */
      setupIntelLayers(); setupPinLayers(); applyTheme(); try{ satSetup(); }catch(_){} if(countryGeo)addCountryLayers(); renderUI();
      /* (#R207) the satellite default goes through the SAME kernel command the button does, so the
         provider controller and `_reassertBase` are set up identically. `IntMapOS.has` is real (it is
         defined beside `exec`), and the registration exists by the time this event fires. */
      try{ if(currentMapType==='sat') IntMapOS.exec('view.base.sat',{source:'default'}); }catch(_){}
      /* Belt-and-suspenders: re-ensure geopolitical layers once the map settles (covers slow CDN / projection timing). */
      GE().events.once('idle',()=>{ try{ ensurePlaceLabels(); applyLabelLang(); }catch(_){} });
      /* (#R26) "デフォルト選択なのに地名ラベル/国境が出ない、再チェックで初めて出る": both default ON but
         occasionally weren't DRAWN on first load (OFM vector source + country data settle after the first
         idle). Re-assert the place labels + borders visibility a few times, and the moment the OFM source's
         tiles arrive — so names/borders appear on load without the user toggling them. */
      const _assertNamesBorders=()=>{ try{ ensurePlaceLabels(); applyLabelLang(); window._applyBorders(); }catch(_){} };
      [500,1400,3000].forEach(ms=>setTimeout(_assertNamesBorders,ms));
      { const beat=GE().layers.witness(); GE().events.on('sourcedata',(e)=>{ if(e&&e.sourceId==='ofm'&&e.isSourceLoaded&&!beat.unchanged()){ try{ beat.run(()=>{ ensurePlaceLabels(); applyLabelLang(); }); }catch(_){} } }); }   /* only when a label layer is new, recreated or gone — not on every tile (layers.witness, js/geo-engine.js) */
      /* (#R186) the real night sky behind the globe, and the whole-Earth floor under the satellite
         tiles. Both start here because both need a renderer; the sky decides for itself whether the
         conditions (dark theme, globe, an engine with no sky of its own) are met, and the floor is
         installed now — before anyone presses Satellite — precisely so that pressing it does not
         start with a wait. */
      try{ window.IntMapSky&&window.IntMapSky.start(); }catch(_){}
      /* (#R186) The floor's picture is 284 KB and decoding it is a few milliseconds — but neither is
         on the critical path of a map that is still settling. Register the protocol and the layer now
         (so pressing Satellite has nothing to set up), and pre-decode the picture when the browser is
         next idle. If Satellite is already on, apply() warms it immediately anyway. */
      try{ if(window.IntMapWorldBase){ window.IntMapWorldBase.install();
        window.IntMapWorldBase.apply(currentMapType==='sat');
        const _warm=()=>{ try{ window.IntMapWorldBase.warm(); }catch(_){} };
        if(window.requestIdleCallback) requestIdleCallback(_warm,{timeout:8000}); else setTimeout(_warm,3000);
      } }catch(_){}
      try{ _applySkyAtmosphere(currentMapType==='sat'); }catch(_){}
      /* (#R196) the horizon band follows where the camera is looking; the night side and the city
         lights build themselves the first time the camera is wide enough for either to be visible. */
      try{ GE().events.on('moveend',_skyFollowCamera); }catch(_){}
      try{ window.IntMapNightSide&&window.IntMapNightSide.apply(); }catch(_){}
      /* (#R197/#R201) the space explorer's mount() — three passive input listeners that only add up
         while the camera is standing on the zoom floor; nothing exists until the crossing happens */
      try{ space(hostSlice(IM_HOST, ['lang', 'proj'])); window.IntMapSpace.mount(); }catch(_){}
      /* (#R186) LAUNCH-SCREEN MILESTONES 4 and 5. 4 is here: the style is parsed and the map is
         usable. 5 is "the default layers are actually painting" — 「完全に準備完了なるまで」 means
         the first thing the user sees should be the finished map, not a bare basemap that grows
         Köppen and the cables a second later. So the default-layer dispatch is FORCED rather than
         waited for, and the screen lifts on the idle after it.
         Both stages carry their own escape: an idle can be delayed indefinitely by one slow tile
         host, and a launch screen that outlives the app it is covering is the worse failure. */
      /* ══ (#R190) THE LAUNCH SCREEN WAS WAITING IN SERIES, AND LIFTING BEFORE THE END ═══════════════
         「初期画面のローディングが遅い。また、ローディング画面終了後も読み込みが終わっていない。
           これでは初期画面の意味がない。」

         Both halves of that came out of the same shape. #R186's sequence was:
             wait for idle #1  →  fire the default layers  →  wait 380 ms  →  wait for idle #2
         The default layers were not ASKED FOR until the basemap had already gone quiet, so their
         download (a multi-megabyte climate raster and the cable network) started after the basemap's
         instead of alongside it — the two waits ran end to end when they could have overlapped. That
         is the 「遅い」. And the second wait had a 3-second escape, so on exactly the slow load the
         escape exists for, the screen lifted with those layers still arriving — 「終了後も読み込みが
         終わっていない」.

         Now the default layers are fired IMMEDIATELY at style-ready, so everything downloads at once,
         and the screen lifts only when the map is idle AND the layers it was told to wait for are
         actually on the map. The escapes are still there — a launch screen that outlives its app is
         the worse failure (#R186) — but they are now the failure path rather than the normal one:
         20 s total, and the console says which milestone never arrived. */
      try{ if(window.__imBoot&&!window.__imBoot.isDone()){
        window.__imBoot.set(80,'style');
        /* concurrently, not after: this is the whole speed-up */
        try{ window.__imFireDefaultLayers&&window.__imFireDefaultLayers(); }catch(_){}
        window.__imBoot.set(88,'layers-fired');
        /* ⚠ (#R190) THE ENDING NAMES ARE A CONTRACT, NOT A LABEL. tests/shell-sky-space-checks.test.mjs (#R186) asserts that exactly ONE
           of `idle` / `timeout` / `no-renderer` is recorded — "a launch screen that lifts without
           saying why is the failure mode", in its own words. The first draft here invented
           `idle-timeout` and `layers-timeout`, which are outside that vocabulary, so on a runner slow
           enough to take an escape the screen lifted correctly and the test found NO ending at all
           (measured in CI: layers painted at 9,290 ms, escape at 12,134 ms, zero recognised endings).
           It passed elsewhere only because those runners reached `idle` first — a latent flake.
           Which escape fired is still said, in the console, where a diagnosis is read. */
        let ended=false;
        const go=(why)=>{ if(ended) return; ended=true; try{ window.__imBoot.done(why||'idle'); }catch(_){} };
        /* "the default layers are actually painting" — asked of the renderer, never of a checkbox
           (#R170: `isStyleLoaded()` is not "may I add layers", and a ticked box is not a drawn layer). */
        const _pending=()=>{ let n=0; try{
            (window.IntMapDefaultLayers||[]).forEach(id=>{
              const cb=document.getElementById(id);
              if(!cb||!cb.checked) return;                       /* the user's own session may not want it */
              const p=window.__imLayerPainted&&window.__imLayerPainted(id);
              if(p===false) n++;                                 /* null = "no id table" → nothing to wait for */
            });
          }catch(_){}
          return n; };
        let waits=0;
        const settle=()=>{ if(ended) return;
          const left=_pending();
          try{ window.__imBoot.set(left?92:97,'layers'); }catch(_){}
          if(!left){ try{ GE().events.once('idle',()=>go('idle')); }catch(_){ go('idle'); }
            setTimeout(()=>{ if(!ended) console.warn('[boot] the layers are painted but the map did not go idle within 2.5 s — revealing anyway'); go('timeout'); },2500); return; }
          if(++waits>28){ console.warn('[boot] default layers still not on the map after ~14 s — revealing anyway'); go('timeout'); return; }
          setTimeout(settle,500); };
        try{ GE().events.once('idle',settle); }catch(_){ setTimeout(settle,900); }
        setTimeout(settle,4000);
      } }catch(_){}
    });
    /* (#R23) WebGL context-loss recovery — some browsers (notably Edge on flaky GPU drivers) drop the GL
       context and leave a BLACK canvas ("Edgeでは地図が黒くて見えない"). Preventing the default lets the
       browser restore the context, and on restore we force a fresh repaint + re-assert our layers. */
    try{ const _cv=GE().render.canvas&&GE().render.canvas(); if(_cv&&_cv.addEventListener){
      _cv.addEventListener('webglcontextlost',(ev)=>{ try{ ev.preventDefault(); }catch(_){} },false);
      _cv.addEventListener('webglcontextrestored',()=>{ try{ if(GE().render.available()){ GE().render.resize(); GE().render.triggerRepaint(); applyTheme(); } }catch(_){} },false);
    } }catch(_){}
    GE().events.on('styledata',()=>{ setupIntelLayers(); setupPinLayers(); });
    GE().events.on('contextmenu',(e)=>{ e.preventDefault();
      let pt=e.point, ll=e.lngLat;
      /* (#R16) On mobile the interaction is center-fixed (crosshair). A long-press anywhere acts on the
         CROSSHAIR point and the menu opens there (always on-screen) — the old behavior opened it under the
         finger, often off the edge / behind the sheet ("画面からはみ出して何も見えない"). */
      try{ if(window._mCenterLL && window.IntMapDevice.compact()){ const c=window._mCenterLL(); pt={x:c.px.x,y:c.px.y}; ll={lng:c.lng,lat:c.lat}; } }catch(_){}
      showContextMenu(pt, ll); });
    /* (#R498) the long-press, the crosshair, the centre readout and the "Add point" pill left for
       js/mobile-map-input.js — one surface, in one file. Mounted from the two positions the blocks occupied, because both
       register listeners whose order relative to their neighbours is observable. */
    IM_MOBIN.longPress();
    /* Reposition pin popup on every render — keeps it pinned to lng/lat with no drift */
    GE().events.on('render',()=>{ if(activePinId!=null) positionPinPopup(); });
  }
  document.getElementById('btn-tool-grid').onclick=toggleGrid;
  { const _gcb=document.getElementById('cb-grid'); if(_gcb) _gcb.onchange=(e)=>setGrid(e.target.checked); }   /* (#R10/#R38) Grid in Layers — drive state FROM the box (idempotent) so a re-asserted change can't re-enable it */
  document.getElementById('btn-tool-measure').onclick=()=>{ setTool('measure'); if(window._closeMeasureMenu)window._closeMeasureMenu(); };
  document.getElementById('btn-tool-radius').onclick=()=>{ setTool('radius'); if(window._closeMeasureMenu) window._closeMeasureMenu(); };   /* (#R151) Radius is a Measure-menu item → close the menu after picking it */
  /* (#R170) 3-D volume — same Measure menu, same point-collection path as Distance/Area (measurePoints); the
     altitude band and the extrusion live in js/volume3d.js. */
  /* (#R311) THE DOOR — mobile's data-proxy tile and Atlas's clickId arrive here too; the tool panel reads the global synchronously, so the fetch is BEFORE setTool. */
  { const bv=document.getElementById('btn-tool-volume'); if(bv) bv.onclick=()=>{ window.IntMapLazy.need('volume3d').then(()=>{ setTool('volume'); if(window._closeMeasureMenu) window._closeMeasureMenu(); }); }; }
  /* (#R313) ONE place knows the pair — both triggers stopPropagation(), so neither reaches the other's click-away. DEV-NOTES #R313 §5. */
  window._closeMapMenus=function(except){ if(except!=='measure'){ try{ window._closeMeasureMenu&&window._closeMeasureMenu(); }catch(_){} } if(except!=='share'){ try{ window._closeShareMenu&&window._closeShareMenu(); }catch(_){} } if(except!=='more'){ try{ window._closeMoreToolsMenu&&window._closeMoreToolsMenu(); }catch(_){} } };
  /* (tools-split) the menu left of 「ツール ▾」 — 道具・シミュレーション・分析 (js/map-ui.js mountDesktopTools fills it) */
  (function(){
    const c=document.querySelector('.more-tools-container'), trig=document.getElementById('btn-more-tools');
    window._closeMoreToolsMenu=()=>{ if(c) c.classList.remove('open'); };
    if(trig){ trig.onclick=(e)=>{ e.stopPropagation(); window._closeMapMenus('more'); if(c) c.classList.toggle('open'); }; }
    document.addEventListener('click',(e)=>{ if(c && !c.contains(e.target)) c.classList.remove('open'); });
  })();
  /* (#R9) "Measure ▾" groups Measure + Draw under one trigger; click-away closes it. */
  (function(){
    const c=document.querySelector('.measure-menu-container'), trig=document.getElementById('btn-measure-menu');
    window._closeMeasureMenu=()=>{ if(c) c.classList.remove('open'); };
    if(trig){ trig.onclick=(e)=>{ e.stopPropagation(); window._closeMapMenus('measure'); if(c) c.classList.toggle('open'); }; }   /* (#R313) opening this one closes the other */
    document.addEventListener('click',(e)=>{ if(c && !c.contains(e.target)) c.classList.remove('open'); });
    const dr=document.getElementById('btn-tool-draw'); if(dr) dr.addEventListener('click',()=>window._closeMeasureMenu&&window._closeMeasureMenu());
  })();
  /* (#R151) "Share ▾" groups Screenshot + link/share under one trigger (mirrors the Measure menu); click-away + item-click close it.
     The item buttons keep their original ids (#btn-screenshot / #btn-share) so their existing handlers are unchanged. */
  (function(){
    const c=document.querySelector('.share-menu-container'), trig=document.getElementById('btn-share-menu');
    window._closeShareMenu=()=>{ if(c) c.classList.remove('open'); };
    if(trig){ trig.onclick=(e)=>{ e.stopPropagation(); window._closeMapMenus('share'); if(c) c.classList.toggle('open'); }; }   /* (#R313) — as above */
    document.addEventListener('click',(e)=>{ if(c && !c.contains(e.target)) c.classList.remove('open'); });
    ['btn-screenshot','btn-share'].forEach(id=>{ const b=document.getElementById(id); if(b) b.addEventListener('click',()=>window._closeShareMenu&&window._closeShareMenu()); });
  })();
  /* (#R169) moved verbatim to js/map-readout.js — see Architecture.md §3.1. */
  document.getElementById('btn-compass').onclick=()=>GE().camera.easeTo({bearing:0,pitch:0,duration:500});
  /* (#R152) DESKTOP: right-click the compass → a popup to type an EXACT bearing / pitch (elevation) / zoom, applied to
     the current view ("方位磁針ボタンを右クリックしたら、方角、視点の仰角等を数値で打ち込めるポップアップ"). Left-click still resets north. */
  (function(){ const btn=document.getElementById('btn-compass'); if(!btn) return; let pop=null;
    const CL=IntMapLang.pick(()=>currentLang);
    function closePop(){ if(pop){ try{ pop.remove(); }catch(_){} pop=null; document.removeEventListener('mousedown',onDoc,true); document.removeEventListener('keydown',onKey,true); } }
    function onDoc(e){ if(pop && !pop.contains(e.target) && e.target!==btn) closePop(); }
    function onKey(e){ if(e.key==='Escape') closePop(); }
    btn.addEventListener('contextmenu',(e)=>{ e.preventDefault(); if(!GE().hasRenderer()) return;
      try{ if(typeof _imTouchPrimary==='function' && _imTouchPrimary()) return; }catch(_){}   /* desktop only, per the request */
      if(pop){ closePop(); return; }
      const b=Math.round(((GE().camera.getBearing()%360)+360)%360), p=Math.round(GE().camera.getPitch()||0), z=Math.round((GE().camera.getZoom()||0)*10)/10;
      /* (#R171) With the tilt limit set to Unlimited this field takes ANY angle from 0 to 360: past 180° the
         camera comes back down the far side with the bearing reversed (IntMapTilt.fromAngle), which is the
         one place "keep tilting round" is expressible without re-implementing the drag gesture. */
      const _unl=(()=>{ try{ return !!(window.IntMapTilt&&window.IntMapTilt.isUnlimited()); }catch(_){ return false; } })();
      const maxP=_unl?360:Math.round((GE().camera.getMaxPitch&&GE().camera.getMaxPitch())||85);
      pop=document.createElement('div'); pop.className='compass-num-pop';
      pop.innerHTML='<div class="cnp-t">'+CL('Set view','視点を設定','Ansicht einstellen','Задать вид','Definir vista')+'</div>'
        +'<label>'+CL('Bearing','方位','Richtung','Азимут','Rumbo')+' (°)<input type="number" id="cnp-bear" min="0" max="360" step="1" value="'+b+'"></label>'
        +'<label>'+CL('Pitch','仰角','Neigung','Наклон','Inclinación')+' (°)<input type="number" id="cnp-pitch" min="0" max="'+maxP+'" step="1" value="'+p+'"></label>'
        +'<label>'+CL('Zoom','ズーム','Zoom','Масштаб','Zoom')+'<input type="number" id="cnp-zoom" min="0" max="22" step="0.1" value="'+z+'"></label>'
        +'<div class="cnp-btns"><button id="cnp-apply">'+CL('Apply','適用','Übernehmen','Применить','Aplicar')+'</button><button id="cnp-reset" class="cnp-sec">'+CL('North','北','Norden','Север','Norte')+'</button></div>';
      document.body.appendChild(pop);
      const r=btn.getBoundingClientRect(); pop.style.top=Math.round(r.bottom+6)+'px'; pop.style.left=Math.round(Math.max(8,Math.min(r.left, window.innerWidth-pop.offsetWidth-10)))+'px';
      const apply=()=>{ const bb=parseFloat(pop.querySelector('#cnp-bear').value), pp=parseFloat(pop.querySelector('#cnp-pitch').value), zz=parseFloat(pop.querySelector('#cnp-zoom').value);
        const opt={duration:500}; if(isFinite(bb)) opt.bearing=((bb%360)+360)%360; if(isFinite(pp)) opt.pitch=Math.max(0,Math.min(maxP,pp)); if(isFinite(zz)) opt.zoom=Math.max(0,Math.min(22,zz));
        /* (#R171) an angle past the top is the same view aimed the other way — resolve it into a real
           (pitch, bearing) pair rather than clamping it flat against the ceiling. */
        if(_unl&&isFinite(pp)&&pp>180){ try{ const r=window.IntMapTilt.fromAngle(pp, isFinite(bb)?bb:GE().camera.getBearing()); opt.pitch=r.pitch; opt.bearing=r.bearing; }catch(_){} }
        try{ GE().camera.easeTo(opt); }catch(_){} closePop(); };
      pop.querySelector('#cnp-apply').onclick=apply;
      pop.querySelector('#cnp-reset').onclick=()=>{ try{ GE().camera.easeTo({bearing:0,pitch:0,duration:500}); }catch(_){} closePop(); };
      pop.addEventListener('keydown',(ev)=>{ if(ev.key==='Enter'){ ev.preventDefault(); apply(); } });
      setTimeout(()=>{ document.addEventListener('mousedown',onDoc,true); document.addEventListener('keydown',onKey,true); const f=pop.querySelector('#cnp-bear'); if(f){ f.focus(); f.select(); } },0);
    });
  })();

  /* (#R169) moved verbatim to js/search-geocode.js — see Architecture.md §3.1. */
  /* (#R15 / #32) Mobile place search was broken: the search field collapses to a 46px circle on phones
     (input width:0, opacity:0) and nothing ever expanded it, so tapping Search just ran doGeocode() on an
     invisible empty input → no results. Now the button expands the field first, then searches. */
  (function wireMapSearch(){
    const box=document.getElementById('map-search'), btn=document.getElementById('ms-btn'), inp=document.getElementById('ms-input');
    if(!box||!btn||!inp) return;
    /* (mobile-shell) on a phone the field is no longer a circle that has to be opened first: it is the head of the
       sheet (js/mobile-ui.js), always a field. An empty press puts the caret in it; a press with text searches. */
    /* ⚠ (desktop-one-entry) a full search ENDS the suggestion that is still waiting: the candidates follow the typing (below)
       120 ms after a keystroke, and a press or an Enter inside that window used to be overwritten by the device-only rows a
       moment later — measured on a desktop: the card for 「Tokyo」 lost its second row before it could be picked. */
    let _sugT=0;
    /* (map-search-reopen) the field is FOLDED when the map frame has shrunk it to its button — its input then has no width.
       Asked of the field as drawn, not of a class: it is folded whether it was never opened or shut by Escape (.ms-shut). */
    const folded=()=>{ try{ return inp.getBoundingClientRect().width<1; }catch(_){ return false; } };
    btn.onclick=()=>{
      /* (map-chrome-layout) on a desktop too: where the map frame is narrow the pill is only this button, and an empty
         press is the reader reaching for the field — it opens (css: :focus-within) instead of searching nothing.
         (map-search-reopen) …and so is a press on a FOLDED field that still holds words: it reopens the field over them
         (focus takes .ms-shut off) instead of searching into a list the folded field has no room to show — MEASURED in
         production: after Escape the button and Enter left the field at 45 px and 12 results in a 44 px list. */
      if(!inp.value.trim()||folded()){ try{ inp.focus(); }catch(_){} return; }
      clearTimeout(_sugT); doGeocode();
    };
    /* Enter searches AND GOES to the first candidate (search-identity, js/search-geocode.js `go`) — unless a result is
       highlighted with the arrow keys, which Enter then picks (js/search-geocode.js listbox), or the Enter is an IME
       confirming its conversion (`isComposing`; 229 is the keyCode a browser reports for a key the IME consumed) */
    inp.addEventListener('keydown',(e)=>{ if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.defaultPrevented&&!inp.getAttribute('aria-activedescendant')){ clearTimeout(_sugT); doGeocode({go:true}); } });
    /* (map-chrome-search-expand → map-search-reopen) ESCAPE INSIDE THE SEARCH IS THE SEARCH'S. One listener on the pill, so
       it hears the key wherever in the pill it was pressed (the field, the button, a result row): an open result list is
       closed first, then — where the map frame folds the field into its button — the caret leaves the field for the
       button, which folds it (css: open = focus inside other than the button, or words not shut away by `.ms-shut`; the
       tier states that it folds with `--ms-folds` on .map-frame-top, so a wide pill keeps its caret). It always marks the
       key as answered (pressed inside the search, it is the search's even when there is nothing left to close), so the shell's «Esc toggles the sidebar» (which skips an answered Escape) leaves the
       left panel alone — MEASURED in production: closing the list with Escape also shut the left panel. */
    box.addEventListener('keydown',(e)=>{ if(e.key!=='Escape'||e.isComposing) return;
      /* answered whatever happens below — an Escape on the folded button has nothing to close, and is still not the
         sidebar's (measured: pressed there, it shut the left panel and the frame grew past the fold) */
      e.preventDefault();
      const res=document.getElementById('ms-results');
      if(res&&res.style.display==='block'){ res.style.display='none'; clearTimeout(_sugT); return; }
      if(folded()||!box.contains(document.activeElement)) return;
      let folds=''; try{ folds=getComputedStyle(box.parentElement).getPropertyValue('--ms-folds').trim(); }catch(_){}
      /* the words stay in the field: `.ms-shut` folds it over them, and coming back into the field takes the mark off */
      if(folds==='1'){ clearTimeout(_sugT); box.classList.add('ms-shut'); try{ btn.focus(); }catch(_){} } },true);   /* capture: the list's state is read before the field's own listbox closes it, so one press does one thing */
    inp.addEventListener('focus',()=>box.classList.remove('ms-shut'));
    /* (mobile-shell) …and the candidates follow the typing — local rows only, no network (js/search-geocode.js), with
       «Ask Atlas» last. (desktop-one-entry) on every device, not only a phone. */
    inp.addEventListener('input',()=>{ clearTimeout(_sugT); _sugT=setTimeout(()=>doGeocode({suggest:true}),120); });
    /* (#R106) blue only while the field has text — toggle a class the CSS keys off. */
    const _msHas=()=>{ try{ box.classList.toggle('has-text', !!inp.value.trim()); }catch(_){} };
    inp.addEventListener('input',_msHas); _msHas();
    /* (#R16) Warm the bundled country data the moment the user reaches for search, so country/capital
       names match LOCALLY (instant, offline) by the time they finish typing — without slowing startup. */
    /* (first-impression) …and the WORLD gazetteer, on the same gesture. Its first fetch used to ride the boot (the news
       index build — js/news-context.js says why it no longer does), so a search typed seconds after load had the long
       tail already. Asking at the reach keeps that: the field is focused before the first letter, and warm() is the
       one fetch every reader shares (js/gazetteer.js), so the search's own warm() at submit is then a property read. */
    const _reach=()=>{ try{ if(typeof loadCountryData==='function') loadCountryData(); }catch(_){}
      try{ const G=window.IntMapGazetteer; if(G&&G.warm) G.warm(); }catch(_){} };
    inp.addEventListener('focus',_reach,{once:true});
    btn.addEventListener('pointerdown',_reach,{once:true});
  })();
  document.addEventListener('click',(e)=>{ const ms=document.getElementById('map-search'); if(ms&&!ms.contains(e.target)) document.getElementById('ms-results').style.display='none'; });

  /* (#R200) moved to js/layer-dropdown.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  _IM_LDROP = makeLayerDropdown(IM_HOST, { GE });
  /* ===== (#R62) RIGHT layer sidebar (opt-in via Settings → Layer panel) — the layer list REPARENTED into a
     full-height right sidebar that mirrors the left one, with a search box and a PREVIEW SQUARE on every row
     (real tile thumbnails where a stable endpoint exists, a deterministic colour swatch + icon otherwise).
     The existing #layer-dropdown node moves as-is, so every checkbox/slider/handler keeps working. ===== */
  /* ===== (#R70) LAYER PREVIEW ENGINE — an example image for EVERY layer ("例画像が全く準備できていない。
     10程度でいいわけがない"). No shipped binaries: each preview is derived from the layer's OWN source —
     a real example tile (GIBS / Esri / OpenRailwayMap / OpenSeaMap / Terrascope / RainViewer / Köppen PNG),
     a real mini-choropleth painted from the layer's own data + its own color ramp (countryStats client data,
     or the SAME cached World-Bank loader the layer itself uses — fetched lazily, only when the tile scrolls
     into view, max 2 in flight), real member sets (NATO/EU/FSU), the real geoLayersDB geometry (chokepoints,
     island chains, pipelines…), live USGS quakes, a real day/night terminator — and a hand-drawn
     REPRESENTATIVE sketch only where the layer's data is a live stream that cannot be sampled cheaply. ===== */
  window.IntMapLayerPreviews=layerPreviews(countryStats,loadCountryData);   /* (#R162) moved to js/layer-previews.js — see Architecture.md "File layout". */
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  layerSidebar(IM_HOST);
  /* ===== (#R63) BOTTOM TICKER ("設定から選択すれば、画面下部に最新ニュースや為替、株価やその他指標が取引所の
     ように流れる画面") — a thin exchange-style strip BELOW the map area (the app shell shrinks by 30px; nothing
     overlays the map), scrolling right→left: loaded news headlines (clickable), FX (er-api → fxratesapi fallback — #R372 swapped them; the keyless fxratesapi quota is 61/h and the app was spending it),
     stock indices (Stooq via the CORS-proxy ladder), gold/silver (gold-api) and BTC/ETH (CoinGecko). Default OFF
     (Settings → Bottom ticker). Desktop only (mobile uses the bottom sheet). ===== */
  /* ================= (#R78) WORKSPACE MODE ("動画編集ソフトのように、ユーザー自身が自由にIntMapのウィンドウを
     大きさ変更したり組み替えたりできるモード") =================
     Settings → "Window workspace": the LEFT PANEL, the MAP, the LAYERS sidebar and the top-right MAP CONTROLS
     each become a real desktop-style window on an empty workspace — freely placed, dragged by the title bar,
     resized from any edge/corner (the existing R47 window manager), raised on click, collapsible (traffic-light
     buttons: hide / collapse-to-bar / maximize, macOS-style but themed with the app's iOS glass variables),
     with a bottom DOCK to reopen hidden windows, reset the layout, or exit the mode. Layout persists.
     Default OFF; desktop only; disable restores the exact original DOM via placeholders (fully additive). */
  /* (#R164) moved to js/workspace.js — see Architecture.md §3.1. */
  window.IntMapWorkspace=workspace(IM_HOST);
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  ticker(IM_HOST);
  /* (#R225) the `.geo-layer-cb` change listener went with the nine geopolitics rows it served —
     see the note in index.html. There are no such checkboxes any more. */
  document.getElementById('cb-names').addEventListener('change',(e)=>{ namesOn=e.target.checked; applyTheme();
    /* (#R34) "Place namesが反応しない" — the OFM label layers are added inside ensurePlaceLabels and the vector
       source can finish loading a beat AFTER the first applyTheme, so a single call sometimes toggled nothing.
       Re-assert the label layers a few times so the toggle always lands. */
    [120,400,1000].forEach(ms=>setTimeout(()=>{ try{ ensurePlaceLabels(); applyLabelLang(); window._raiseLabelLayers&&window._raiseLabelLayers(); }catch(_){} },ms)); });
  /* (#R41) separate water/terrain label toggle ("水域や地形のラベルは別チェックで") */
  { const _gl=document.getElementById('cb-geolabels'); if(_gl) _gl.addEventListener('change',(e)=>{ geoLabelsOn=e.target.checked;
    const ap=()=>{ try{ ensurePlaceLabels(); applyLabelLang(); window._raiseLabelLayers&&window._raiseLabelLayers(); }catch(_){} };
    ap(); [120,400,1000].forEach(ms=>setTimeout(ap,ms)); }); }
  /* (#R186) shop / facility names — the same shape as the two toggles above it, including the
     re-assert schedule: the OFM vector source can finish loading a beat after the first apply, and
     #R34 already recorded that a single call sometimes toggles nothing. */
  { const _po=document.getElementById('cb-poi'); if(_po) _po.addEventListener('change',(e)=>{ poiOn=e.target.checked;
    const ap=()=>{ try{ ensurePlaceLabels(); applyLabelLang(); window._raiseLabelLayers&&window._raiseLabelLayers(); }catch(_){} };
    ap(); [120,400,1000].forEach(ms=>setTimeout(ap,ms)); }); }
  document.getElementById('cb-borders').addEventListener('change',(e)=>{
    bordersOn=e.target.checked;
    /* (#R40) Now sourced from the OFM `boundary` layer (see ensureBordersLayer). Same retry treatment as
       roads/rail — the `ofm` vector source often settles AFTER the first cold toggle, so re-assert on idle +
       a backoff + when the OFM tiles arrive (the sourcedata listener below), else borders only appeared
       after a reload. */
    const mkBorders=()=>{ try{ if(!GE().hasRenderer()) return;
      if(bordersOn) ensureBordersLayer();
      window._applyBorders();   /* (#R94g) governs modern OR historical borders (whichever the clock wants) — one toggle */
      applyTheme();
    }catch(_){} };
    if(bordersOn){
      if(!canDraw()){ GE().events.once('idle',mkBorders); }
      mkBorders();
      [250,700,1600,3200].forEach(ms=>setTimeout(mkBorders,ms));
    } else { mkBorders(); }
  });
  document.getElementById('cb-countries').addEventListener('change',(e)=>{ countryInfoOn=e.target.checked;
    /* (#R29) ROBUST: a basemap style swap (Map↔Sat) drops the `countries` source + `country-fill` layer,
       but countryDataLoaded stays true — so the old `else applyCountryVisibility()` path was a no-op and
       Countries(info) "使えなくなっていた". Always RE-ENSURE the layers exist before showing them. */
    const ensure=()=>{ try{ if(countryInfoOn && countryGeo && canDraw() && !GE().layers.hasSource('countries')) addCountryLayers(); }catch(_){} applyCountryVisibility(); };
    if(countryInfoOn && !countryDataLoaded){ loadCountryData().then(ensure); } else ensure();
    if(!countryInfoOn) hideCountryInfo(); });

  /* (#R32) State/prefecture borders + road network + railways ("州界、県界や道路網、鉄道なども表示できるように").
     Drawn from the SAME OpenFreeMap/OpenMapTiles vector source already used for labels — `boundary`
     (admin_level 3–4 = states/provinces/prefectures) and `transportation` (road classes + rail). Rendered
     UNDER the place labels so names stay readable. Theme-independent muted colors that read on light & dark. */
  /* (#R40) Country borders drawn from the OSM-based OFM `boundary` source (admin_level 2) rather than the
     generalized Natural Earth geojson, so the lines align exactly with the OSM basemap & coastlines
     ("国境線が実際とずれる" → accurate where possible). Same reliable `ofm` path as state/road/rail (no
     countryGeo dependency → also fixes "borders only after reload"). */
  function ensureBordersLayer(){ try{
    if(!canDraw()) return false;
    ensurePlaceLabels(); if(!GE().layers.hasSource('ofm')) return false;
    if(!GE().layers.has('borders-only-line')){
      const before=['ofm-country','ofm-city','ofm-other'].find(id=>GE().layers.get(id)) || (GE().layers.has('tool-poly')?'tool-poly':undefined);
      GE().layers.add({id:'borders-only-line',type:'line',source:'ofm','source-layer':'boundary',
        filter:NATIONAL_BORDER_FILTER(),
        layout:{...BORDER_LAYOUT(),visibility:bordersOn?'visible':'none'},
        /* (#R210) WHITE and ~2x thicker (国境線は白・太く). `borders-only-casing` goes UNDER it so white still reads over a pale basemap; both are driven together by _applyBorders/cb-borders.
           (#R212) 「国境線は少しだけ灰色に。…両者とも少しだけ細く。」 — pure white against a pale basemap is
           the same value as the basemap, so it now sits one step down the grey scale, and both widths
           come back ~15 %. The same colour and the same ladder are used by the HISTORICAL border layer
           (js/time-borders.js `imtb-line`), because 「歴史的国境線も同じものに統一」 — one line for
           «this is a national border», whichever year is on the clock. */
        paint:BORDER_PAINT()}, before);
      if(!GE().layers.has('borders-only-casing')) GE().layers.add({id:'borders-only-casing',type:'line',source:'ofm','source-layer':'boundary',filter:NATIONAL_BORDER_FILTER(),layout:{...BORDER_LAYOUT(),visibility:bordersOn?'visible':'none'},paint:BORDER_CASING_PAINT()}, 'borders-only-line');
    }
    return true; }catch(e){ return false; } }
  window.ensureBordersLayer=ensureBordersLayer;
  makeCoastLine({ GE, canDraw, ensurePlaceLabels, BORDER_LAYOUT, BORDER_PAINT, BORDER_CASING_PAINT });   /* (#R289) 「海岸線も国境線が全く同じ手法で」 */
  function ensureRefLayers(){
    try{
      if(!canDraw()) return false;
      ensurePlaceLabels();                                  /* guarantees the `ofm` vector source exists */
      if(!GE().layers.hasSource('ofm')) return false;
      const before = GE().layers.has('ofm-country') ? 'ofm-country' : undefined;   /* keep lines below labels */
      if(!GE().layers.has('ref-admin1')) GE().layers.add({id:'ref-admin1',type:'line',source:'ofm','source-layer':'boundary',
        filter:['all',['>=',['get','admin_level'],3],['<=',['get','admin_level'],4],['!=',['get','maritime'],1]],
        layout:{visibility:'none','line-join':'round'},
        paint:/* (#R210) thicker too (地方区分). Kept violet on purpose — only the NATIONAL border was asked to go white; two white lines would erase country-vs-province.
                 (#R212) 「地方区分は少しだけ明るい色に。両者とも少しだけ細く。」 — same violet hue, one step
                 brighter so it separates from a dark basemap, and the same ~15 % off the widths. */
              {'line-color':ADMIN1_COLOR,'line-opacity':ADMIN1_OPACITY,'line-dasharray':[3,2],'line-width':ADMIN1_WIDTH}}, before);
      if(!GE().layers.has('ref-roads')) GE().layers.add({id:'ref-roads',type:'line',source:'ofm','source-layer':'transportation',minzoom:4,
        filter:['in',['get','class'],['literal',['motorway','trunk','primary','secondary']]],
        layout:{visibility:'none','line-join':'round','line-cap':'round'},
        paint:{'line-color':['match',['get','class'],'motorway','#f5a623','trunk','#f5a623','primary','#e8a94e','#d9b878'],'line-opacity':0.8,'line-width':['interpolate',['linear'],['zoom'],5,0.3,10,1.1,14,2.4]}}, before);
      /* (#R41) Railways: gray was still hard to see ("灰色は視認性が悪すぎる"). Render the standard two-part rail
         symbol that reads on BOTH light AND dark basemaps: a strong dark SOLID base (visible on light terrain)
         with WHITE cross-tie dashes on top (visible on dark/satellite). */
      if(!GE().layers.has('ref-rail')) GE().layers.add({id:'ref-rail',type:'line',source:'ofm','source-layer':'transportation',minzoom:5,
        filter:['==',['get','class'],'rail'],
        layout:{visibility:'none','line-join':'round','line-cap':'butt'},
        paint:{'line-color':'#2b2f36','line-opacity':0.96,'line-width':['interpolate',['linear'],['zoom'],5,0.8,9,1.5,12,2.5,15,3.6]}}, before);
      if(!GE().layers.has('ref-rail-dash')) GE().layers.add({id:'ref-rail-dash',type:'line',source:'ofm','source-layer':'transportation',minzoom:6,
        filter:['==',['get','class'],'rail'],
        layout:{visibility:'none','line-join':'round','line-cap':'butt'},
        paint:{'line-color':'#f4f6fa','line-opacity':0.95,'line-dasharray':[1.4,3.2],'line-width':['interpolate',['linear'],['zoom'],6,0.7,9,1.3,12,2,15,2.8]}}, before);
      return true;
    }catch(e){ console.warn('ensureRefLayers',e); return false; }
  }
  window.ensureRefLayers=ensureRefLayers;
  /* (world-at-time) ticked AND not held for the instant (js/layer-time-kernel.js) — the box stays ticked for the reader while
     the clock is somewhere its layer states nothing about, so a re-assert that read `checked` drew it back */
  function _drawsBox(cb){ try{ const LT=window.IntMapLayerTime; return LT&&LT.draws?LT.draws(cb.id):!!cb.checked; }catch(_){ return !!cb.checked; } }
  function _wireRef(cbId,layerId){ const cb=document.getElementById(cbId); if(!cb) return;
    /* (#R38) Apply from the LIVE box state, and re-assert several times + when the OFM vector tiles arrive.
       Root of "Roads/Railways/State borders をチェックしても表示されない、再読み込みで治る": the `ofm` source/layer
       often settled AFTER the single 400ms retry, so the visibility set hit nothing and never re-ran. */
    const apply=()=>{ try{ const on=_drawsBox(cb); if(on) ensureRefLayers(); if(GE().layers.has(layerId)) GE().layers.setLayout(layerId,'visibility',on?'visible':'none'); if(GE().layers.has(layerId+'-dash')) GE().layers.setLayout(layerId+'-dash','visibility',on?'visible':'none'); if(layerId==='ref-admin1'){ try{ window._applyAdmin1&&window._applyAdmin1(); }catch(_){} }   /* (#R530) the province row also owns an ERA layer, so the box hands the decision straight back to the switchboard (js/time-admin1.js) — otherwise this line would re-show today's boundaries over a past year every time the box, the four retries or the `sourcedata` heal re-fired. */ }catch(_){} };
    cb.__refApply=apply;
    cb.addEventListener('change',()=>{
      if(cb.checked && !canDraw()){ GE().events.once('idle',apply); }
      apply();
      if(cb.checked){ [250,700,1600,3200].forEach(ms=>setTimeout(apply,ms)); }
    }); }
  _wireRef('cb-admin1','ref-admin1'); _wireRef('cb-roads','ref-roads'); _wireRef('cb-rail2','ref-rail');
  /* (#R38) re-assert any checked state/road/rail ref layer the moment the OFM vector tiles (re)load. */
  /* …and, like the label pass above, only when a layer it looks at is new, recreated or gone (layers.witness, js/geo-engine.js). */
  try{ const beat=GE().layers.witness(); GE().events.on('sourcedata',(e)=>{ if(e&&e.sourceId==='ofm'&&e.isSourceLoaded&&!beat.unchanged()) beat.run(()=>{ ['cb-admin1','cb-roads','cb-rail2'].forEach(id=>{ const c=document.getElementById(id); if(c&&c.__refApply) c.__refApply(); });
    /* (#R40) re-assert OFM-sourced country borders the moment the vector tiles (re)load too */
    try{ if(bordersOn) ensureBordersLayer(); window._applyBorders(); }catch(_){}
    try{ window._imCoastReassert&&window._imCoastReassert(); }catch(_){}   /* (#R289) the coastline rides the same source, so the same race */ }); }); }catch(_){}
  /* (#R40) Country borders / State-province / Roads / Railways now DEFAULT ON (HTML `checked`). Fire their
     (retry-hardened) change handlers once at startup so the layers are created + shown on first load; they
     self-heal if the style/ofm source isn't ready yet. These 4 utility toggles are NOT persisted in the URL
     hash, so this only sets the initial default — unchecking one still sticks for the session. */
  /* (#R186) …and the same treatment for the two THEMATIC layers that are now on out of the box
     (window.IntMapDefaultLayers = Köppen climate + submarine cables). Their rows are built by
     js/data-layers.js a moment later than this static HTML, so the ids simply join the same retry
     list: `fire` skips a box that does not exist yet and the 1,600 ms pass catches it. The
     `__defFired` latch keeps it to one dispatch each however many times fire() runs. */
  (function(){ const IDS=()=>(window.IntMapDefaultOn||['cb-borders','cb-admin1','cb-roads','cb-rail2'].concat(window.IntMapDefaultLayers||[]));   /* (#R225) one list — see js/data-layers.js */
    /* Read the saved layer set ONCE, synchronously, so the default-on decision and the session
       restore (which runs ~600 ms later) can never disagree for a few hundred milliseconds — that
       gap would show as Köppen appearing and then vanishing on every reload for a user who had
       switched it off. `null` = no saved session at all, i.e. the defaults apply unopposed. */
    let saved=null; try{ const s=JSON.parse(localStorage.getItem('intmap_session2')||'null'); if(s&&Array.isArray(s.layers)) saved=s.layers; }catch(_){}
    const wanted=id=>!saved || (window.IntMapDefaultLayers||[]).indexOf(id)<0 || saved.indexOf(id)>=0;
    const fire=()=>IDS().forEach(id=>{ const c=document.getElementById(id); if(!c||c.__defFired) return;
      if(!wanted(id)){ c.__defFired=true; if(c.checked){ c.checked=false; const r=c.closest('.lyr-row'); if(r) r.classList.remove('on'); const ex=r&&r.querySelector('.lyr-extras'); if(ex) ex.style.display='none'; } return; }
      if(c.checked){ c.__defFired=true; try{ c.dispatchEvent(new Event('change',{bubbles:true})); }catch(_){} } });
    window.__imFireDefaultLayers=fire;
    try{ if(GE().ready()) setTimeout(fire,300); GE().whenCanDraw().then(()=>setTimeout(fire,300)); setTimeout(fire,600); setTimeout(fire,1600); setTimeout(fire,2600); }catch(_){} })();

  /* ===== Date / TZ ===== */
  function parseDate(input){ if(input instanceof Date)return isNaN(input.getTime())?new Date():input; let d=new Date(input); if(isNaN(d.getTime())&&typeof input==='string')d=new Date(input.replace(' ','T')+'Z'); return isNaN(d.getTime())?new Date():d; }

  /* ══ (#R311) THE HOVER TOOLTIP LIVES IN js/map-tooltip.js NOW ══════════════════════════════════
     One surface, moved whole (its own header says why and what did not change). Instantiated here,
     on the line it used to be declared on, so nothing about the order moved with it. The three
     forwarders below are function DECLARATIONS on purpose: `IM_HOST`'s getters (see the top of this
     file) name them, and a getter read before this point would hit the temporal dead zone of a
     `const`. */
  const IM_TIP=mapTooltip();
  function ensureMapTooltip(){ return IM_TIP.ensureMapTooltip(); }
  function positionTooltip(point){ return IM_TIP.positionTooltip(point); }
  let newsFeatures=[], dashFeatures=[];
  /* (news-type-polish) THE NEWS BAND — 「現在の白い吹き出しは、周囲の黒いUIから浮いて見えます。半透明のチャコール背景、
     白文字、細い枠、弱い影に変更。角丸を抑え…」 Until now the pill FLIPPED with the theme (#R32: near-white on
     the dark map), which is the white balloon the reader saw floating off the dark chrome. It is now ONE
     material in every theme — translucent charcoal, white type, a 1 px light rim, a soft shadow — the
     same family as the dark map chrome; on a light map a charcoal pill is what #R32 already used there.
     Radius 6 (cards 12, controls 8: the reduced-rounding scale). The sprite carries a SHADOW MARGIN `m`
     around the pill; `content` and the stretch zones are given in pill coordinates offset by it, so the
     renderer fits the PILL (not the shadow) to the text. */
  function ensureLabelPill(force){
    if(!GE().hasRenderer()) return;
    if(force && GE().scene.hasImage('news-pill')){ try{ GE().scene.removeImage('news-pill'); }catch(_){} }
    if(GE().scene.hasImage('news-pill')) return;
    try{
      const dpr=2, w=40, h=30, r=6, m=4, W=w+2*m, H=h+2*m;
      const cv=document.createElement('canvas'); cv.width=W*dpr; cv.height=H*dpr;
      const ctx=cv.getContext('2d',{willReadFrequently:true}); ctx.scale(dpr,dpr);
      const rr=(x,y,ww,hh,rad)=>{ ctx.beginPath(); ctx.moveTo(x+rad,y); ctx.arcTo(x+ww,y,x+ww,y+hh,rad); ctx.arcTo(x+ww,y+hh,x,y+hh,rad); ctx.arcTo(x,y+hh,x,y,rad); ctx.arcTo(x,y,x+ww,y,rad); ctx.closePath(); };
      ctx.save(); ctx.shadowColor='rgba(0,0,0,0.35)'; ctx.shadowBlur=4; ctx.shadowOffsetY=1;
      ctx.fillStyle='rgba(28,28,32,0.84)'; rr(m+0.5,m+0.5,w-1,h-1,r); ctx.fill(); ctx.restore();
      ctx.lineWidth=1; ctx.strokeStyle='rgba(255,255,255,0.16)';
      rr(m+0.5,m+0.5,w-1,h-1,r); ctx.stroke();
      const data=ctx.getImageData(0,0,W*dpr,H*dpr).data;
      GE().scene.addImage('news-pill',{width:W*dpr,height:H*dpr,data},{
        pixelRatio:dpr, stretchX:[[(m+r)*dpr,(m+w-r)*dpr]], stretchY:[[(m+r)*dpr,(m+h-r)*dpr]], content:[m*dpr,m*dpr,(m+w)*dpr,(m+h)*dpr]   /* the whole pill: BAND.padX/padY (js/map-typography.js) are its only padding */
      });
    }catch(_){}
  }
  /* (#R32) re-skin when the theme flips — the material no longer changes with it, but the sprite is
     rebuilt (a style reload drops images) and the text colours are re-asserted: white, no halo (the
     charcoal behind the type IS its contrast; a dark halo on charcoal only thickened the letters). */
  function refreshNewsPill(){ try{ if(!GE().hasRenderer()) return; ensureLabelPill(true);
      const _GEp=IntMapGeoEngine;
      if(_GEp&&_GEp.layers.has('news-labels')){
        _GEp.layers.setPaint('news-labels','text-color','#ffffff');
        _GEp.layers.setPaint('news-labels','text-halo-width',0);
      }
    }catch(_){} }
  window.refreshNewsPill=refreshNewsPill;
  /* (#R36) NEWS-BAND DE-CLUTTER — decides which title bands show, considering ONLY other news bands (never the
     base-map labels). A band is granted screen space greedily, highest priority first (subject-located >
     publisher > unlocated), to the RIGHT of its dot; a band that would overlap an already-granted band stays a
     bare dot. Runs on moveend/zoomend + after every data update, so: zoom in → pins spread → more bands appear;
     dense clusters stay dots until there's room; and because it never recomputes mid-gesture, the bands never
     blink. Visibility is applied via the `bnd` feature-state the layer's opacity reads. */
  let _ndcT=null;
  /* (#R242) …and which bands win the room: a text measurement, so it moved with bandBox */
  function _declutterNewsBands(){ try{ MT().declutterNewsBands(newsFeatures); }catch(_){} }
  window._declutterNewsBands=_declutterNewsBands;
  function scheduleNewsDeclutter(){ if(_ndcT) clearTimeout(_ndcT); _ndcT=setTimeout(()=>{ _ndcT=null; _declutterNewsBands(); },90); }
  window.scheduleNewsDeclutter=scheduleNewsDeclutter;
  window.highlightDashMarker=function(id,on){ if(GE().layers.hasSource('dash-points')){ try{ GE().layers.setFeatureState({source:'dash-points',id},{hover:on}); }catch(e){} } };
  function clearIntelSources(){ if(GE().hasRenderer()){ if(GE().layers.hasSource('news-points')) GE().layers.setSourceData('news-points',{type:'FeatureCollection',features:[]}); if(GE().layers.hasSource('dash-points')) GE().layers.setSourceData('dash-points',{type:'FeatureCollection',features:[]}); newsFeatures=[]; dashFeatures=[]; } }
  /* (#R122/#R123) SPREAD DUPLICATE NEWS PINS — many stories geolocate to the SAME anchor (a country/city point, e.g.
     everything filed under "USA" lands on one dot), so pins stack and only the top one is clickable.
     (#R123) FIX "対象領域に分散的に配置できていない": the R122 version fanned every cluster over a FIXED small spiral,
     so a country cluster stayed a tiny dot in the middle of the country. Now the spread is REGION-AWARE using the
     place type carried on each pin (ptype) and the real country polygon (window.countryGeo):
       • country-typed clusters are DISTRIBUTED ACROSS the country's real boundary (deterministic rejection sampling
         inside the polygon → a US cluster fills the US, a UK cluster fills the UK);
       • city / flashpoint / region clusters fan over a golden-angle disk sized to the type (a city stays tight, a
         region spreads wider), latitude-corrected and clipped to the containing country so they never spill over a
         border.
     Deterministic (seeded from the anchor) so the layout is stable across re-renders. Degrades to the golden-angle
     disk when countryGeo/turf aren't available yet. */
  /* (#R127) re-run the duplicate spread on the CURRENT pins — called once the async country borders finish loading.
     A cold-load race left a country cluster as a tight blob because regionFor() had no polygon yet; the pins kept
     their ORIGINAL anchors in __oc, so re-spreading now fills the real territory. No-op unless news pins are live. */
  function _respreadNews(){ try{ if(!GE().hasRenderer()||!GE().layers.hasSource('news-points')) return; if(!Array.isArray(newsFeatures)||newsFeatures.length<2) return;
    const _m=(typeof currentMode!=='undefined')?currentMode:null; if(_m!=='news'&&_m!=='saved') return;
    _spreadDupNewsPins(newsFeatures);
    try{ GE().layers.setSourceData('news-points',{type:'FeatureCollection',features:(typeof _wsNewsHidden==='function'&&_wsNewsHidden())?[]:newsFeatures}); }catch(_){}
    try{ scheduleNewsDeclutter(); }catch(_){}
  }catch(_){} }
  try{ window._respreadNews=_respreadNews; }catch(_){}

  /* ===== News location analysis =====
   * Result fields:
   *   subjectLoc / subjectName  — best subject match from title (highest precision)
   *   loc / name / mapped       — the pin's place (see applyPinMode below)
   * An article the gazetteer cannot place falls to a title-hash point, dim and mapped=false.
   * (#R416) the publisher-HQ pin mode is gone; `pubLoc` is still resolved by js/news-context.js
   * but nothing places a pin with it.
   */
  function hashLocFromString(s){
    let h=0; for(let i=0;i<s.length;i++) h=((h<<5)-h)+s.charCodeAt(i)|0;
    const lng=((Math.abs(h)%36000)/100)-180;
    const lat=(((Math.abs(h>>8))%6000)/100)-30;
    return [lng,lat];
  }
  /* (#R169) moved verbatim to js/news-context.js — see Architecture.md §3.1. */
  /* (#R161) Verification seam — the whole non-AI locator is only trustworthy if it can be checked
     end-to-end from outside, so expose the real function (same pattern as _declutterNewsBands /
     _atlExtractPlaces). Tests call it with a headline and assert the pin it produces. */
  window._imAnalyzeContext=analyzeContext;
  /* ══ (#R416) THE PIN IS THE SUBJECT'S PLACE. THERE IS NO SECOND ANSWER ══════════════════════
     This used to switch on `newsPinMode`, and the publisher branch is gone with the toggle that
     drove it. What it did in the surface that is now the DEFAULT was not a feature: an出来事 has no
     publisher location (`pubLoc` is null for every event by construction), so flipping to Publisher
     sent all of them to `hashLocFromString()` — measured 200 of 200 events scattered to invented
     coordinates in the Pacific (NPR at 144.9E/2.0S, AP News at 163.8E/23.4N). A control whose only
     effect is to replace real places with fabricated ones is not a mode.
     ⚠ The unresolved-subject scatter BELOW stays: it is what the article path has always done for a
     story it cannot place, and it is marked `mapped=false` so the dot is dim and the chip says
     「場所不明」. The event path does not use it — js/news-events.js drops `loc` entirely rather
     than invent one (docs/NEWS-EVENTS.md §9). */
  function applyPinMode(a){
    if(!a) return;
    if(a.subjectLoc){ a.loc=a.subjectLoc; a.name=a.subjectName; a.mapped=true; a.ptype=a.subjectType||''; }
    else { a.loc=hashLocFromString('sub:'+(a._title||'')); a.name=(IntMapLang.t(currentLang,'Location unknown','場所不明','Ort unbekannt','Место неизвестно','Ubicación desconocida')); a.mapped=false; a.ptype=''; }
  }
  function clearMarkers(){ markersArray.forEach(m=>m.remove()); markersArray=[]; clearIntelSources(); }
  window.flyToLoc=function(lng,lat){ if(GE().hasRenderer())GE().camera.flyTo({center:[lng,lat],zoom:4,speed:1.2}); };
  window.toggleDashCat=function(cat){ if(activeDashCategories.has(cat))activeDashCategories.delete(cat); else activeDashCategories.add(cat); renderDashboard(); };
  /* (#R102) selecting an indicator applies its DEFAULT direction (numeric = descending / biggest first; A–Z = ascending;
     a "lower is better" indicator would default to ascending), then re-renders. Lazy WB metrics (life-expectancy,
     fertility) are back-filled on demand so they are REAL, not blank. */
  window.setStatsSort=function(k){ const D={ gdp:'desc', gdppc:'desc', gdpPPP:'desc', gdppcPPP:'desc', pop:'desc', area:'desc', hdi:'desc', milSpend:'desc', lifeExp:'desc', tfr:'desc', name:'asc' }; statsSort=k; statsSortDir=D[k]||'desc';
    try{ if((k==='lifeExp'||k==='tfr')&&window._imFillStat) window._imFillStat(k); }catch(_){}
    /* (#R105) sorting by a PPP indicator → ensure the World-Bank PPP fields are loaded, then re-render with real values. */
    try{ if((k==='gdpPPP'||k==='gdppcPPP')&&typeof loadGdpPPP==='function'){ loadGdpPPP().then(()=>{ try{ if(window._countriesActive&&window._countriesActive()&&statsSort===k) renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){} }); } }catch(_){}
    try{ renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){ renderStats(searchVal()); } };
  window.toggleStatsSortDir=function(){ statsSortDir=(statsSortDir==='asc')?'desc':'asc';
    try{ renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){ renderStats(searchVal()); } };

  /* (#R30) Does the active news-language setting include a language OTHER than the UI language? If not
     (Current-language-only, or Multi with only the UI language ticked) there is nothing to translate, so
     the Translate-titles button is hidden entirely. UI 'jp' maps to news code 'ja'. */
  function _newsHasForeignLang(){
    try{ const ui = IntMapLang.locale(currentLang,"en");
      if(newsLangMode!=='multi') return false;
      const sel = (Array.isArray(newsLangs)&&newsLangs.length) ? newsLangs : [];
      return sel.some(c=>c!==ui);
    }catch(_){ return false; }
  }
  window._newsHasForeignLang=_newsHasForeignLang;
  (function(){
    /* Manual "Translate titles" button (#28) — translates the visible headlines into the UI language. */
    const tb=document.getElementById('ai-translate-btn');
    if(tb) tb.onclick=()=>{ try{ if(!aiGate()) return; aiTranslateTitles(); }catch(_){} };
    aiButtonSyncers.push(function(){ const b=document.getElementById('ai-translate-btn'); if(!b) return; b.classList.toggle('ai-needs-key',!aiReady()); b.title=aiReady()?'':t('aiNoKey'); });
  })();

  /* ===== News pin location =====
     (#R430) The client-side AI locator that used to sit here is GONE along with #ai-geocode-btn.
     CONSTITUTION §5: the browser never calls the AI to place a headline, and there is no
     user-facing "AI-locate" button. The markup went away in #R29 when location moved server-side,
     so this handler had been binding itself to null ever since. Event-mode locations now come from
     news-ingest's `locate` step; article mode uses the deterministic js/newsgeo.js (no network).
     aiReaffirmLoc(), which had NO caller since then either (measured #R430), has been removed. */

  /* (#R29) Hide anything older than 72h from the live feed — the server also deletes >72h rows, this is
     the matching client guard (covers the live-RSS fallback + any stale cache). Saved/bookmarked items
     and explicit time-travel (newsDate) are exempt so the user never loses what they deliberately kept. */
  const NEWS_MAX_AGE_MS=72*3600e3;
  /* (#R207) the outlet filter lives in js/news-sources.js; this asks, and FAILS OPEN. */
  function newsSourceAllows(pub){
    try{ const N=window.IntMapNewsSources; return N?N.allows(pub):true; }catch(_){ return true; }
  }
  /* (news-search-count-age) THE LIST AND ITS COUNTS ARE ONE DECISION. The topic chips (js/news-events.js renderChips)
     count `computeFilteredNews({ allTopics:true })` — this same predicate with ONLY the topic axis left out — so every
     other condition (scope, age, outlet, search words, map area) is applied to the count exactly as to the list. They
     used to count `globalData` raw: «Kerch» counted an event the list's search text did not carry, «cheating» counted
     5 events the age cut below hid (production 2026-11-18: 18 counted, 13 listed).
     ⚠ A SEARCH'S EVENTS ARE NOT CUT AT 72 h. The cut guards the LIVE feed (the server deletes articles at 72 h); an Event
     search is a deliberate ask of the event table, which keeps events 30 days (docs/NEWS-EVENTS.md §9) — like Saved and
     date travel, it is exempt. Article-mode search (live RSS) keeps the cut. */
  function computeFilteredNews(opts){ const q=searchVal(), at=window._newsAreaTest, allTopics=!!(opts&&opts.allTopics);
    const ageCut=(currentMode==='saved'||newsDate)?0:(Date.now()-NEWS_MAX_AGE_MS);
    /* (#R210) ★ Saved is no longer only what the LIVE feed still carries — see js/news-ui.js
       ⚠ (#R386) …and the article snapshot is never poured into an EVENT surface (link-keyed, no `_event`).
       ⚠ (#R386) Event mode の違いは★の在り処・検索の当たる範囲・カテゴリの3つだけで、記事モードの述語は1ビットも変わらない。 */
    const base=(currentMode==='saved'&&window.IntMapNewsSaved&&newsSurfaceMode()!=='events')?window.IntMapNewsSaved.merge(globalData,bookmarks):globalData;
    const EV=()=>{ try{ return window.IntMapNewsEvents; }catch(_){ return null; } };
    const starred=(it)=>it._event ? !!(EV()&&EV().isSaved(it._event.publicId)) : bookmarks.includes(it.link);
    return base.filter(it=>{ if(currentMode==='saved'&&!starred(it))return false;
      if(ageCut&&it.pubDate&&!(it._event&&activeSearchQuery)){ const pd=parseDate(it.pubDate).getTime(); if(pd&&pd<ageCut) return false; }
      /* (#R207) …except in Saved: the user kept that item deliberately (as with the age cut). */
      if(currentMode!=='saved'&&!it._event&&!newsSourceAllows(it.publisher)) return false;
      if(!allTopics&&it._event&&EV()&&!EV().passes(it)) return false;
      if(q&&!(it._search||it.title.toLowerCase()).includes(q))return false; if(at){ const a=it.analysis, c=a&&a.loc; if(!c||!at(c[0],c[1])) return false; } return true; }); }
  /* Title shown on a news card. When the translation pass (Settings → multi-language) has
     produced a translated title in the current UI language, show it plus a '(原文: …)' note. */
  function newsTitleHTML(item){
    const a=item.analysis||{};
    if(a.titleTranslated && a.titleTranslated!==item.title){
      const lang=a.titleOrigLangLabel||a.titleOrigLang||'';
      /* ⚠ (#R236) German and Spanish fell through to English here — the chain handled jp and ru and
         nothing else, so 「原文」 read '(orig: …)' in two of the five languages. Through the registry
         now, where the five slots are positional and a missing one is visible. */
      const note=lang?IntMapLang.t(currentLang,'(orig: '+lang+')','（原文: '+lang+'）','(Original: '+lang+')','(ориг.: '+lang+')','(orig.: '+lang+')'):'';
      return IntMapSafe.html(a.titleTranslated) + (note?`<div class="news-origlang">${IntMapSafe.html(note)}</div>`:'');   /* (#R138 SEC) titleTranslated/lang are AI output → escape */
    }
    return IntMapSafe.html(item.title);   /* (#R138 SEC) news title comes from external RSS → escape (this string is written to innerHTML by the card + rerenderNewsFeedTitles) */
  }
  /* (#R79b) In workspace mode the News window can be hidden (it is hidden by default now). When it is,
     news pins must NOT sit on the map ("ニュースウィンドウがオンになってないのに勝手にマップ上に現れる").
     This is the single source of truth used by startNews so a later data refresh can't re-push stray pins. */
  function _wsNewsHidden(){ try{ if(!document.body.classList.contains('ws-mode')) return false; const w=document.querySelector('.ws-win.ws-news'); return !!(w && w.style.display==='none'); }catch(_){ return false; } }
  window._wsNewsHidden=_wsNewsHidden;
  /* (#R169) moved verbatim to js/news-feed.js — see Architecture.md §3.1. */
  /* Optional automatic AI passes (debounced so rapid re-renders don't stack runs).
     Gated on Settings (AI location = automatic / News languages = all) AND a saved API key. */
  let _autoEnrichT=null;
  /* (#R169) moved verbatim to js/news-feed.js — see Architecture.md §3.1. */
  document.getElementById('live-news-feed').addEventListener('scroll',(e)=>{
    if(currentMode!=='news'&&currentMode!=='saved') return;
    const f=e.target;
    if(f.scrollTop+f.clientHeight>=f.scrollHeight-120 && renderedCount<newsFiltered.length) appendNewsBatch();
  });

  /* (#R169) moved verbatim to js/news-feed.js — see Architecture.md §3.1. */
  /* ===== In-sidebar article reader (the sidebar becomes the reading zone) ===== */
  let readerOpen=false, readerCurrent=null;
  function escForReader(s){ const d=document.createElement('div'); d.textContent=(s==null?'':String(s)); return d.innerHTML.replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }   /* (#R138 SEC) textContent escapes &<> but NOT quotes; this helper is used in attribute context (href/src) too, so quote-escape as well (prevents attribute breakout / srcdoc injection) */
  /* (#R169) moved verbatim to js/article-reader.js — see Architecture.md §3.1. */
  /* ===== AI FEATURE 2: in-reader translation to Japanese =====
     Translates the extracted reader text (res.blocks); toggles original/translated and
     caches the result on `res` so flipping back and forth is instant. */
  /* ⚠ (#R435) THE EXIT FROM THE READING SURFACE, FOR WHATEVER IS IN IT. `#news-reader-pane` holds the
     article reader AND the Event detail, so there is one close and it puts back what
     `enterReaderPane()` (js/article-reader.js) hid. The rows renderUI() decides for itself every time
     (#sidebar-search-bar, #news-filter-toggle, #ai-geocode-row, the feeds) are left to it; `.control-panel`
     is NOT one of those, so it is restored here.
     `quiet` is for callers that are already re-rendering — renderUI() and setMode() — so a single
     gesture does not render the tab twice. */
  function closeReaderPane(quiet,carryArticle){
    readerOpen=false; readerCurrent=null;
    /* ⚠⚠⚠ (#R451) LEAVING THE SURFACE AND DROPPING ATLAS'S SUBJECT ARE TWO THINGS, AND ONE GESTURE
       NEEDED THEM SEPARATED. Every route to Atlas in the normal sidebar goes through setMode(), which
       leaves the reading surface first — so the ONE gesture that means «ask Atlas about what I am
       reading» was also the one that erased what was being read. MEASURED before this change
       (1280×800 and 375×812, local build of R441): open an Event detail → `window._imReader` carries
       title+body; open Atlas → `_imReader` is null and `IntMapConsole.state()` has no OPEN NEWS
       ARTICLE line at all. #R430's bridge only ever crossed in workspace mode, where Atlas is a
       separate window and setMode() is never called.
       ⚠ `carryArticle` is NOT «keep it around a while». It is set by exactly one caller — setMode()
         ENTERING Atlas — and the very next tab gesture (including deselecting Atlas) clears it, so the
         subject lives precisely as long as the conversation the reader opened it for.
       ⚠ AND IT IS MARKED, NOT SILENTLY PRESERVED: `onScreen:false` is how js/atlas-state.js knows to
         say "the reader brought this here" instead of "the user is reading this right now". #R340's
         produces-observed — a carried article is a real fact, but it is a different fact. */
    try{ const _rd=window._imReader;
         if(carryArticle===true && _rd && _rd.open) _rd.onScreen=false;
         else window._imReader=null; }catch(_){ }   /* (#R80) clear the open-article bridge (vision §2) */
    const pane=document.getElementById('news-reader-pane'); if(pane){ pane.style.display='none'; pane.innerHTML=''; }
    const cp=document.querySelector('.control-panel'); if(cp) cp.style.display='';
    try{ document.body.classList.remove('im-reading'); }catch(_){}   /* (#R435) the pair of enterReaderPane()'s switch — workspace mode reads it */
    if(quiet!==true) renderUI();
  }

  /* ===== Stats — list with multi-select country comparison ===== */
  /* (#R70) ONE comparison system ("似た機能なのに別の場所にあって分かりづらい"): clicking country rows still
     builds the selection (the dock below), but "view comparison" now opens the UNIFIED IntMapStatsCompare
     (bar chart default ⇄ time-series ⇄ free table) — the old separate static-bar page is merged into it.
     Selection cap raised 3→5 to match. */
  let compareSet=new Set();
  /* (#R102) selecting an indicator applies its DEFAULT direction (numeric = descending / biggest first; A–Z = ascending;
     a "lower is better" indicator would default to ascending), then re-renders. Lazy WB metrics (life-expectancy,
     fertility) are back-filled on demand so they are REAL, not blank. */
  window.setStatsSort=function(k){ const D={ gdp:'desc', gdppc:'desc', gdpPPP:'desc', gdppcPPP:'desc', pop:'desc', area:'desc', hdi:'desc', milSpend:'desc', lifeExp:'desc', tfr:'desc', name:'asc' }; statsSort=k; statsSortDir=D[k]||'desc';
    try{ if((k==='lifeExp'||k==='tfr')&&window._imFillStat) window._imFillStat(k); }catch(_){}
    /* (#R105) sorting by a PPP indicator → ensure the World-Bank PPP fields are loaded, then re-render with real values. */
    try{ if((k==='gdpPPP'||k==='gdppcPPP')&&typeof loadGdpPPP==='function'){ loadGdpPPP().then(()=>{ try{ if(window._countriesActive&&window._countriesActive()&&statsSort===k) renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){} }); } }catch(_){}
    try{ renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){ renderStats(searchVal()); } };
  window.toggleStatsSortDir=function(){ statsSortDir=(statsSortDir==='asc')?'desc':'asc';
    try{ renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){ renderStats(searchVal()); } };
  /* (#R102) back-fill a lazy World-Bank metric (life-expectancy / fertility) so sorting by it shows REAL values, not "—".
     One indicator = one WB request; re-renders when it lands (only if that metric is still selected). */
  /* (ui-feedback-nov17) …through the ONE writer (js/wb-layers.js `applyStat`): it replaces undated bundled values with the
     latest dated ones and records who published them, where this used to fill only empty cells and stop at 25 countries. */
  window._imFillStat=async function(key){ try{ if(!(window.IntMapWB&&window.IntMapWB.applyStat)) return; const r=await window.IntMapWB.applyStat(key); if(!r) return;
    try{ if(statsSort===key && window._countriesActive && window._countriesActive()) renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){}
  }catch(_){} };
  /* Toggle a country in the compare set WITHOUT re-rendering the whole list (keeps scroll
     position) — only the row outline + the fixed bottom panel update (#26). */
  window._toggleCompare=function(code){
    if(compareSet.has(code)) compareSet.delete(code);
    else if(compareSet.size<10) compareSet.add(code);
    else { const first=compareSet.values().next().value; compareSet.delete(first); compareSet.add(code); }
    document.querySelectorAll('#countries-feed .stat-row').forEach(r=>{ const on=compareSet.has(r.getAttribute('data-ccn')); r.classList.toggle('compare-on',on); r.setAttribute('aria-pressed',on?'true':'false'); });
    /* (#R311) ticking a country PAINTS THE MAP, so this is a door, not a passive read. Both calls unchanged. */
    window.IntMapLazy.need('statsCompare').then(()=>{
    /* (#R122) highlight the current selection on the map AS it is built in the Countries tab (not only once the
       compare view opens) — "Countriesで国を選択した時点でハイライト". */
    try{ const C=window.IntMapStatsCompare; if(C&&C.previewOnMap){ if(compareSet.size) C.previewOnMap([...compareSet]); else C.clearMap&&C.clearMap(); } }catch(_){}
    /* (#R124) if the compare view is already open, mirror this toggle into it so its time-series updates without a
       reload (the Countries tray and an open compare view now stay in sync). */
    try{ const C2=window.IntMapStatsCompare; if(C2&&C2.toggleCountry) C2.toggleCountry(code, compareSet.has(code)); }catch(_){} });
    renderCompareFixed();
  };
  window._clearCompare=function(){ compareSet.clear(); document.querySelectorAll('#countries-feed .stat-row.compare-on').forEach(r=>r.classList.remove('compare-on')); renderCompareFixed(); try{ window.IntMapStatsCompare&&window.IntMapStatsCompare.clearMap&&window.IntMapStatsCompare.clearMap(); }catch(_){} };
  window._showCompare=function(){   /* (#R311) the tray's 「view comparison」 button — the main door into js/stats-compare.js */ if(compareSet.size<2) return; window.IntMapLazy.need('statsCompare').then(()=>{ try{ window.IntMapStatsCompare&&window.IntMapStatsCompare.open([...compareSet]); }catch(_){} }); };
  /* (#R79b) Countries has its OWN search box in workspace mode (the shared #search-input lives in the News
     window). Read from it there; fall back to the shared search in the normal tabbed sidebar. */
  function _countriesSearchVal(){ try{ const ci=document.getElementById('countries-search-input'); if(document.body.classList.contains('ws-mode')&&ci) return ci.value.trim().toLowerCase(); }catch(_){} return searchVal(); }
  window._wsRenderCountries=function(){ try{ const q=_countriesSearchVal(); if(typeof loadCountryData==='function'){ loadCountryData().then(()=>{ try{ renderStats(q); }catch(_){} }); } renderStats(q); }catch(_){} };
  (function(){ const ci=document.getElementById('countries-search-input'); if(ci) ci.addEventListener('input',()=>{ try{ renderStats(ci.value.trim().toLowerCase()); }catch(_){} }); })();
  /* (#R153) Companies filter box (workspace-mode Companies window) — mirrors _countriesSearchVal + its input wiring so
     companies can be filtered by name/ticker/sector in ws-mode (previously renderCompanies got '' and nothing filtered). */
  function _companiesSearchVal(){ try{ const ci=document.getElementById('companies-search-input'); if(document.body.classList.contains('ws-mode')&&ci) return ci.value.trim().toLowerCase(); }catch(_){} return (currentMode==='info')?searchVal():''; }
  window._companiesSearchVal=_companiesSearchVal;
  (function(){ const ci=document.getElementById('companies-search-input'); if(ci) ci.addEventListener('input',()=>{ try{ renderCompanies(ci.value.trim().toLowerCase()); }catch(_){} }); })();
  /* (#R129) COUNTRIES-screen "pick a country on the map" (search-bar crosshair #csearch-pick / #csearch-pick-ws).
     The compare pick control used to live ONLY inside the opened compare window; the INITIAL Countries screen had no
     map-pick, and a plain map click there ran showCountryDetail on the MODERN polygon — so while time-travelling it
     picked the present-day country, not the era one ("昔の年代でも…地図クリック国選択"). This resolver goes ERA-AWARE
     first (Kingdom of Yugoslavia, colonies, empires via resolveHist), else the modern country, then toggles the
     result into the compare set via _toggleCompare (same store the country rows use). */
  (function(){
    let picking=false, bound=null, keyH=null;
    const _pl=IntMapLang.pick(()=>currentLang);
    const _btns=()=>[document.getElementById('csearch-pick'),document.getElementById('csearch-pick-ws')].filter(Boolean);
    function resolveAt(lngLat){
      try{ const TB=window.IntMapTimeBorders;
        if(TB&&TB.active&&TB.active()&&GE().hasRenderer()&&GE().hasRenderer()){
          let nm=null;
          /* era polygon under the click — SMALLEST-area containing feature (simplified era polygons overlap at borders) */
          try{ const fc=TB.currentFC&&TB.currentFC(); if(fc&&fc.features&&typeof turf!=='undefined'){ const tp=turf.point([lngLat.lng,lngLat.lat]); let bA=Infinity;
            for(const f of fc.features){ try{ if(f.geometry&&turf.booleanPointInPolygon(tp,f)){ const bb=turf.bbox(f); const a=(bb[2]-bb[0])*(bb[3]-bb[1]); if(a<bA){ bA=a; nm=f.properties&&(f.properties.NAME||f.properties.name); } } }catch(_){} } } }catch(_){}
          /* coastal near-miss rescue (a shoreline click just outside the simplified era coastline) */
          if(!nm){ try{ const fc2=TB.currentFC&&TB.currentFC(); if(fc2&&fc2.features){ let bd=0.7,bn=null;
            const scan=(cs,f)=>{ if(typeof cs[0]==='number'){ const dx=(cs[0]-lngLat.lng)*Math.cos(lngLat.lat*Math.PI/180), dy=cs[1]-lngLat.lat; const d=Math.hypot(dx,dy); if(d<bd){ bd=d; bn=f.properties&&(f.properties.NAME||f.properties.name); } } else cs.forEach(c2=>scan(c2,f)); };
            for(const f of fc2.features){ try{ if(!f.geometry) continue; const bb=turf.bbox(f); if(lngLat.lng<bb[0]-0.8||lngLat.lng>bb[2]+0.8||lngLat.lat<bb[1]-0.8||lngLat.lat>bb[3]+0.8) continue; scan(f.geometry.coordinates,f); }catch(_){} }
            if(bn) nm=bn; } }catch(_){} }
          if(nm&&TB.resolveHist){ const R=TB.resolveHist(nm,lngLat);
            if(R&&R.code&&countryStats[R.code]) return {code:R.code};
            /* a REAL era entity with no comparable data — report honestly, do NOT snap to the modern country */
            if(R&&R.name) return {eraNoData:true, eraName:R.name}; }
          /* (#R132) TRAVELLING but the era polygon under the click couldn't be resolved (FC still loading, or a click in
             a simplified-coastline gap): report honestly — NEVER fall through to the modern countryGeo below (that is the
             reported "国境線と国家は昔なのに、クリック判定は現在の国境になっている"). */
          const _fcReady=(function(){ try{ const fc=TB.currentFC&&TB.currentFC(); return !!(fc&&fc.features&&fc.features.length); }catch(_){ return false; } })();
          return _fcReady?{code:''}:{code:'', eraLoading:true};
        } }catch(_){}
      try{ const cg=window.countryGeo; if(cg&&cg.features&&typeof turf!=='undefined'){ const pt=turf.point([lngLat.lng,lngLat.lat]); let best=null,bA=Infinity; for(const f of cg.features){ try{ if(turf.booleanPointInPolygon(pt,f)){ const bb=turf.bbox(f); const a=(bb[2]-bb[0])*(bb[3]-bb[1]); if(a<bA){ bA=a; best=f; } } }catch(_){} } if(best) return {code:resolveCountryId(best)}; } }catch(_){}
      return {code:''};
    }
    function onClick(e){ if(!picking||!e||!e.lngLat) return;
      const res=resolveAt(e.lngLat)||{};
      if(res.eraNoData){ try{ imToast(_pl('No comparable data for '+res.eraName+' in this era','「'+res.eraName+'」はこの年代の比較データがありません','Keine Vergleichsdaten für '+res.eraName+' in dieser Epoche','Нет данных для «'+res.eraName+'» в эту эпоху','Sin datos comparables para '+res.eraName+' en esta época')); }catch(_){} return; }
      if(res.eraLoading){ try{ imToast(_pl('Era borders are still loading here — click again in a moment','この年代の国境を読み込み中です。少し後にもう一度クリックしてください','Epochengrenzen laden noch — gleich erneut klicken','Границы эпохи ещё загружаются — кликните ещё раз','Los límites de la época aún se cargan — haz clic de nuevo')); }catch(_){} return; }
      const cd=res.code; if(!cd){ try{ imToast(_pl('Click on a country (land)','国（陸地）をクリックしてください','Auf ein Land klicken','Кликните по суше (страна)','Haz clic en un país')); }catch(_){} return; }
      try{ window._toggleCompare(cd); }catch(_){}
      try{ const s=(typeof countryStats!=='undefined')&&countryStats[cd]; const nm=(s&&((currentLang==='jp'&&s.nameJp)?s.nameJp:s.nameEn))||cd; imToast((compareSet.has(cd)?'✓ ':'− ')+nm); }catch(_){}
    }
    window.__countryPickActive=()=>picking;
    window.__countryPick=function(on){ const nv=(on==null)?!picking:!!on;
      _btns().forEach(b=>b.classList.toggle('on',nv));
      if(nv===picking) return; picking=nv; window.__scpPick=picking;
      try{ const cv=GE().render.canvas&&GE().render.canvas(); if(cv) cv.style.cursor=picking?'crosshair':''; }catch(_){}
      if(picking&&!bound){ try{ GE().events.on('click',onClick); bound=onClick; }catch(_){} }
      if(!picking&&bound){ try{ GE().events.off('click',bound); }catch(_){} bound=null; }
      if(picking&&!keyH){ keyH=(ev)=>{ if(ev.key==='Escape') window.__countryPick(false); }; try{ document.addEventListener('keydown',keyH); }catch(_){} }
      else if(!picking&&keyH){ try{ document.removeEventListener('keydown',keyH); }catch(_){} keyH=null; }
      if(picking){ try{ imToast(_pl('Click a country on the map to add it','地図で国をクリックすると比較に追加されます','Land auf der Karte anklicken zum Hinzufügen','Кликните страну на карте, чтобы добавить','Haz clic en un país del mapa para añadirlo')); }catch(_){} }
    };
    /* wire the button(s); guard against a rebuild double-binding */
    _btns().forEach(b=>{ if(b&&!b.__cpWired){ b.__cpWired=1; b.onclick=()=>window.__countryPick(); } });
  })();
  /* (#R122) COUNTRIES NUMERIC FILTER — filter the list by indicator thresholds (≥ / ≤), combinable with the sort.
     e.g. population ≥ 5M then sort by GDP desc. Conditions persist across re-renders. */
  let statsFilters=[], statsFilterOpen=false;
  const _sfL=IntMapLang.pick(()=>currentLang);
  function _sfParse(str){ let s=String(str==null?'':str).trim().replace(/[, _]/g,'').replace(/%$/,''); if(!s) return NaN;
    const m=s.match(/^(-?\d*\.?\d+)\s*([kmbtKMBT万億兆])?$/); if(!m) return (isFinite(+s)?+s:NaN);
    let v=+m[1]; const u=(m[2]||'').toLowerCase(); const mul={k:1e3,m:1e6,b:1e9,t:1e12,'万':1e4,'億':1e8,'兆':1e12}[u]||1; return v*mul; }
  function _sfRerender(){ try{ renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){ try{ renderStats(searchVal()); }catch(__){} } }
  window._sfToggle=()=>{ statsFilterOpen=!statsFilterOpen; _sfRerender(); };
  window._sfAdd=()=>{ statsFilters.push({key:'pop',op:'gte',raw:'',val:NaN}); statsFilterOpen=true; _sfRerender(); };
  window._sfRemove=(i)=>{ statsFilters.splice(i,1); _sfRerender(); };
  window._sfClear=()=>{ statsFilters=[]; _sfRerender(); };
  window._sfSetKey=(i,k)=>{ if(statsFilters[i]){ statsFilters[i].key=k; _sfRerender(); } };
  window._sfSetOp=(i,op)=>{ if(statsFilters[i]){ statsFilters[i].op=op; _sfRerender(); } };
  window._sfSetVal=(i,raw)=>{ if(statsFilters[i]){ statsFilters[i].raw=raw; statsFilters[i].val=_sfParse(raw); _sfRerender(); } };
  /* (#R163) moved to js/companies.js — see Architecture.md §3.1. */
  window.IntMapCompanies=companies(IM_HOST);
  let coSort='mcap', coSortDir='desc', coFilters=[], coFilterOpen=false;
  const _coL=IntMapLang.pick(()=>currentLang);
  /* (#R142) Companies COMPARE + TIME MACHINE. Compare mirrors Countries: single-click a row selects it, double-click opens
     detail; a sticky tray shows the selection and opens a side-by-side bar view. Everything reads mcap()/_coVal, which
     follow the time-machine year, so both the ranking and the comparison reflect past statistics. */
  let coCompareSet=new Set(), _coTimeWired=false, _coTimeDeb=null;
  window._coToggleCompare=function(tk){ if(coCompareSet.has(tk)) coCompareSet.delete(tk); else if(coCompareSet.size<10) coCompareSet.add(tk); else { const f=coCompareSet.values().next().value; coCompareSet.delete(f); coCompareSet.add(tk); }
    document.querySelectorAll('#info-dashboard .co-row').forEach(r=>r.classList.toggle('compare-on',coCompareSet.has(r.getAttribute('data-tk'))));
    try{ const c=IntMapCompanies.DATA.find(x=>x.tk===tk); if(c) imToast((coCompareSet.has(tk)?'✓ ':'− ')+_coName(c)); }catch(_){}
    renderCoCompareFixed(); };
  window._coClearCompare=function(){ coCompareSet.clear(); document.querySelectorAll('#info-dashboard .co-row.compare-on').forEach(r=>r.classList.remove('compare-on')); renderCoCompareFixed(); };
  window._coShowCompare=function(){ if(coCompareSet.size<2) return; try{ showCoCompare([...coCompareSet]); }catch(_){} };
  /* (#R152) Companies-active test — mirrors _countriesActive() (currentMode==='info', or the ws-mode Companies window visible). */
  function _companiesActive(){ try{ if(currentMode==='info') return true; if(document.body.classList.contains('ws-mode')){ const w=document.querySelector('.ws-win.ws-info'); return !!(w&&w.style.display!=='none'); } }catch(_){} return false; }
  window._companiesActive=_companiesActive;
  /* (#R152) TRUE Countries parity — the compare dock is now the static absolute-overlay #co-compare-fixed (sibling of
     #stats-compare-fixed), shown via .show, with the SAME empty-hint / head / chips markup and the SAME visibility
     logic as renderCompareFixed(): show only when Companies is active and the compare VIEW (#co-cmp-view) isn't open. */
  function renderCoCompareFixed(){
    const panel=document.getElementById('co-compare-fixed'); if(!panel) return;
    const cmpOpen=!!document.getElementById('co-cmp-view');   /* the compare VIEW owns the feed → hide the dock */
    const active=_companiesActive();
    panel.classList.toggle('show', active && !cmpOpen);   /* VISIBILITY is gated on the active tab; CONTENT is always kept fresh so the count never goes stale (renderUI clears it on tab-leave) */
    if(cmpOpen){ panel.innerHTML=''; return; }
    if(!coCompareSet.size){ panel.innerHTML=`<div class="scf-empty">${t('coCompareEmpty')}</div>`; return; }
    const items=[...coCompareSet].map(tk=>IntMapCompanies.DATA.find(x=>x.tk===tk)).filter(Boolean);
    const chips=items.map(c=>`<span class="scb-chip">${IntMapSafe.html(_coName(c))}<button aria-label="${IntMapLang.t(currentLang,'Remove','削除','Entfernen','Удалить','Quitar')}" data-cx="${IntMapSafe.html(c.tk)}">×</button></span>`).join('');
    panel.innerHTML=`<div class="scf-head"><span class="scf-title">${_coL('Compare','比較','Vergleich','Сравнение','Comparar')} (${coCompareSet.size}/10)</span><div style="display:flex;gap:6px;">`+(coCompareSet.size>=2?`<button class="scf-view" data-cv="1">${t('compareView')}</button>`:'')+`<button data-cc="1">${t('compareClear')}</button></div></div><div class="scf-chips">${chips}</div>`;
    panel.querySelectorAll('[data-cx]').forEach(b=>b.onclick=()=>window._coToggleCompare(b.getAttribute('data-cx')));
    const cv=panel.querySelector('[data-cv]'); if(cv) cv.onclick=()=>window._coShowCompare();
    const cc=panel.querySelector('[data-cc]'); if(cc) cc.onclick=()=>window._coClearCompare(); }
  /* (#R145) Companies compare rebuilt to MIRROR the Countries #scp-view ("CompaniesもCountriesと同様に比較…できるだけ同じUIに"):
     sticky header + Back, a Bar-chart / Time-series / Table mode segment, a metric picker, palette chips with remove,
     an add-a-company search, a signed zero-axis bar view, an Excel-like table with CSV, and a price-history time-series.
     Reuses the .scp-* visual language (scoped to #co-cmp-view via _coCmpEnsureCss) so Countries stays untouched. */
  function showCoCompare(tks){ const feed=document.getElementById('info-dashboard'); if(!feed) return;
    const cos=(tks||[...coCompareSet]).map(tk=>IntMapCompanies.DATA.find(x=>x.tk===tk)).filter(Boolean);
    if(cos.length<2){ try{ renderCompanies(); }catch(_){} return; }
    _coCmpEnsureCss();
    const tray=document.getElementById('co-compare-fixed'); if(tray){ tray.classList.remove('show'); tray.innerHTML=''; }   /* (#R152) dock is now a STATIC overlay — hide it (don't remove the node) while the compare view owns the feed */
    if(!document.getElementById('co-cmp-view')){ feed.innerHTML='<div id="co-cmp-view"></div>'; feed.style.paddingBottom='24px'; }
    _coCmpRender(cos); }
  const _coName=(c)=>(currentLang==='jp'&&c.nJp)?c.nJp:c.n;
  window.setCoSort=function(k){ const D={mcap:'desc',rev:'desc',ni:'desc',pe:'asc',emp:'desc',price:'desc',fnd:'desc',name:'asc'}; coSort=k; coSortDir=D[k]||'desc'; renderCompanies(); };
  window.toggleCoSortDir=function(){ coSortDir=(coSortDir==='asc')?'desc':'asc'; renderCompanies(); };
  window._coSfToggle=()=>{ coFilterOpen=!coFilterOpen; renderCompanies(); };
  window._coSfAdd=()=>{ coFilters.push({key:'mcap',op:'gte',raw:'',val:NaN}); coFilterOpen=true; renderCompanies(); };
  window._coSfRemove=(i)=>{ coFilters.splice(i,1); renderCompanies(); };
  window._coSfClear=()=>{ coFilters=[]; renderCompanies(); };
  window._coSfSetKey=(i,k)=>{ if(coFilters[i]){ coFilters[i].key=k; renderCompanies(); } };
  window._coSfSetOp=(i,op)=>{ if(coFilters[i]){ coFilters[i].op=op; renderCompanies(); } };
  window._coSfSetVal=(i,raw)=>{ if(coFilters[i]){ coFilters[i].raw=raw; coFilters[i].val=_sfParse(raw); renderCompanies(); } };
  /* Countries-style ranking of companies, rendered into the (repurposed) #info-dashboard container. */
  /* (#R147) Company logos flickered ("ロゴがちかちか点滅") because the whole list is rebuilt via innerHTML on
     every progressive price update, and each rebuild re-started the Clearbit→favicon→monogram ladder from
     scratch (blank → 404 → favicon fetch → swap). Cache the RESOLVED logo per domain so a rebuild emits the
     already-working src (or the monogram) directly — no re-ladder, no flash. Plus debounce the price-driven
     re-render so the list repaints a few times, not ~25 times, during the load. */
  window.renderCompanies=renderCompanies;
  window.showCompanyDetail=showCompanyDetail;

  /* (#R79b) Countries is "active" either as the normal Stats tab OR as its own visible workspace window
     (in ws-mode currentMode isn't 'stats', which used to hide the compare dock → "比較機能が消えている"). */
  function _countriesActive(){ try{ if(currentMode==='stats') return true; if(document.body.classList.contains('ws-mode')){ const w=document.querySelector('.ws-win.ws-countries'); return !!(w&&w.style.display!=='none'); } }catch(_){} return false; }
  window._countriesActive=_countriesActive;
  /* Fixed bottom comparison panel (#26) — stays put while the country list scrolls. */
  function renderCompareFixed(){
    const panel=document.getElementById('stats-compare-fixed'); if(!panel) return;
    /* (#R70) the dock is the SELECTION tray only; the comparison itself lives in the unified view (scp-view).
       Hide the dock while that view owns the feed. */
    const scpOpen=!!document.getElementById('scp-view');
    try{ document.body.classList.toggle('scp-open', scpOpen); }catch(_){}   /* (#R102) keep the filter-hide class in sync with the compare view's real presence */
    const active=_countriesActive();
    panel.classList.toggle('show', active && !scpOpen);
    /* (#R105) only BLANK the dock when the compare VIEW owns the feed. A transiently-inactive Countries window
       (a ws re-tile / brief hide) must NOT blank it, or the "you can compare" hint vanishes and doesn't come back
       until the next renderStats ("比較できます案内が消えることがまれにある"). Just hide it; keep the content. */
    if(scpOpen){ panel.innerHTML=''; return; }
    if(!active){ return; }
    if(compareSet.size===0){ panel.innerHTML=`<div class="scf-empty">${t('compareEmpty')}</div>`; return; }
    const items=[...compareSet].map(c=>countryStats[c]).filter(Boolean);
    const chips=items.map((s)=>`<span class="scb-chip">${s.flag?window.IntMapSafe.flag(s.flag):icon('flag')} ${IntMapSafe.html(cName(s))}<button aria-label="${IntMapLang.t(currentLang,'Remove','削除','Entfernen','Удалить','Quitar')}" data-cmptoggle="${IntMapSafe.html(s.code)}">×</button></span>`).join('');
    let head=`<div class="scf-head"><span class="scf-title">${t('compare')} (${compareSet.size}/10)</span><div style="display:flex;gap:6px;">`+
      (compareSet.size>=2?`<button class="scf-view" data-im-click="compareShow">${t('compareView')}</button>`:'')+
      `<button data-im-click="compareClear">${t('compareClear')}</button></div></div>`;
    panel.innerHTML=head+`<div class="scf-chips">${chips}</div>`;
    if(!panel.__imCmpWired){ panel.__imCmpWired=1; panel.addEventListener('click',(ev)=>{ const b=ev.target.closest('[data-cmptoggle]'); if(b&&panel.contains(b)) window._toggleCompare(b.getAttribute('data-cmptoggle')); }); }   /* ⚠ (#R272 SEC) the country code used to be pasted into an onclick string — see the pin popup above. */
  }
  /* (#R70) renderCompareView (the separate static-bar comparison page) was MERGED into IntMapStatsCompare —
     its bar view is the unified comparison's default mode, on live per-indicator data, incl. all the bundled
     reference indicators (GDP PPP, area, HDI, democracy, military $, …) it used to show. */

  /* ===== Information Dashboard data
   *  `specs` is the structured "neat" view requested for military bases (runway, garrison, etc.).
   * ===================================================================== */
  let extendedDashDB=[];


  /* (#R212) moved to js/proxy-fetch.js — the deadline, the abort of the losers and the bounded
     fallback all live there, with the measurements that made them necessary. */
  /* Time-travel state: when newsDate is set (not null), feed URLs gain after:/before: qualifiers */
  let newsDate=null;
  function ymdISO(d){ return window.IntMapHistScale.ymd(d); }   /* (#R679) ONE owner — the second copy broke below year 0 (js/hist-scale.js `ymd`). ⚠ A HOISTED DECLARATION, not a const: js/news-timeline.js binds `HOST.ymdISO` at FACTORY time (tests/module-split-checks.test.mjs #R167 ⑤'s dead-zone rule) */

  /* (#R289) THE KERNEL MOVED TO js/chronos.js — 「IntMap統一時間機能を、これよりChronosという名称に」,
     and a thing with a name is a subject, which gets its own file. What stays here is the ONE thing it used
     to reach into this closure for — `newsDate`, the recent-archive facet every news reader tests.
     Registered FIRST, so «the kernel keeps newsDate in lock-step before anybody else runs» is still
     exactly true. */
  try{ IntMapTime.on(e=>{ try{ newsDate = e.isLive ? null : new Date(e.when); }catch(_){} }); }catch(_){}
  /* (#R169) moved verbatim to js/news-feed.js — see Architecture.md §3.1. */
  /* (#R40) TEMPORARY per request ("AIで解析済みのニュースをサーバーから取得というシステムは一時的に停止し、
     フロントエンドでの非AI地点解析システムのみを使って。全言語で"): force the client-side, non-AI gazetteer
     locator for EVERY language by skipping the Supabase current_news fast-path. Flip this back to true to
     re-enable the pre-analysed server feed. The realtime current_news subscription is gated on the same flag. */
  const USE_SERVER_NEWS = false;
  window.__IM_USE_SERVER_NEWS = USE_SERVER_NEWS;
  /* (#R386) EVENT MODE — `news_events` の経路。⚠ すぐ上の `USE_SERVER_NEWS` とは**別のスイッチ**で、
     二つが別物である理由と記事モードへ落ちる条件は docs/NEWS-EVENTS.md §12。`newsSurfaceMode()` は
     旗ではなく**中身**に訊く（「そのつもり」ではなく実際に何が入っているか。Atlas と本番検証が読む）。 */
  const NEWS_EVENT_MODE = true; window.__IM_NEWS_EVENT_MODE = NEWS_EVENT_MODE;
  function newsSurfaceMode(){ try{ return (globalData||[]).some(x=>x&&x._event) ? 'events' : 'articles'; }catch(_){ return 'articles'; } }
  window.__IM_NEWS_SURFACE = newsSurfaceMode;
  /* (#R169) moved verbatim to js/news-feed.js — see Architecture.md §3.1. */

  /* ===== Search =====
     Stats & Information filter live as you type (#27). News & Saved wait for the button /
     Enter (matching the request that those tabs are button-driven since search is heavier). */
  const searchInput=document.getElementById('search-input');
  /* (#R9/#52) Paste coordinates into the search box → instantly fly there. Accepts "lat, lng",
     "lat lng", and hemisphere forms like "35.68N, 139.76E" / "139.76°W 35.68°S" (either order). */
  function parseLatLng(raw){
    if(!raw) return null; const s=String(raw).trim();
    let m=s.match(/^(-?\d{1,3}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if(m){ const a=+m[1], b=+m[2];
      if(Math.abs(a)<=90&&Math.abs(b)<=180) return [b,a];           /* lat,lng → [lng,lat] */
      if(Math.abs(b)<=90&&Math.abs(a)<=180) return [a,b];           /* given lng,lat */
      return null; }
    const N='(\\d{1,3}(?:\\.\\d+)?)';
    m=s.match(new RegExp('^'+N+'\\s*°?\\s*([NSns])\\s*[,\\s]\\s*'+N+'\\s*°?\\s*([EWew])$'));
    if(m){ const lat=+m[1]*(/[Ss]/.test(m[2])?-1:1), lng=+m[3]*(/[Ww]/.test(m[4])?-1:1); if(Math.abs(lat)<=90&&Math.abs(lng)<=180) return [lng,lat]; }
    m=s.match(new RegExp('^'+N+'\\s*°?\\s*([EWew])\\s*[,\\s]\\s*'+N+'\\s*°?\\s*([NSns])$'));
    if(m){ const lng=+m[1]*(/[Ww]/.test(m[2])?-1:1), lat=+m[3]*(/[Ss]/.test(m[4])?-1:1); if(Math.abs(lat)<=90&&Math.abs(lng)<=180) return [lng,lat]; }
    return null;
  }
  let _coordFlyT=null;
  function coordFly(ll){ if(!ll||!GE().hasRenderer()) return; clearTimeout(_coordFlyT); _coordFlyT=setTimeout(()=>{ try{ GE().camera.flyTo({center:ll, zoom:Math.max(GE().camera.getZoom?GE().camera.getZoom():2,6), speed:1.3, essential:true}); }catch(_){} },160); }
  searchInput.addEventListener('input',()=>{ const ll=parseLatLng(searchInput.value); if(ll){ coordFly(ll); return; } if(currentMode==='stats')renderStats(searchVal()); else if(currentMode==='info')renderDashboard(); });
  function runSearch(){ const ll=parseLatLng(searchInput.value); if(ll){ coordFly(ll); return; } if(currentMode==='stats'){ renderStats(searchVal()); return; } if(currentMode==='info'){ renderDashboard(); return; } if(currentMode==='saved'){ startNews(); return; } activeSearchQuery=searchInput.value.trim(); globalData=[]; fetchData(); }
  document.getElementById('btn-search').onclick=runSearch;
  searchInput.addEventListener('keydown',(e)=>{ if(e.key==='Enter')runSearch(); });

  /* ===== View / Projection ===== */
  /* (#R13c) Map/Sat switching was "often" failing: btn-view-map early-returned whenever currentMapType
     was already 'map', so if the state ever desynced from what's drawn (a style op overwrote the basemap
     visibility), clicking Map did nothing. Now both always re-assert, and schedule one more reassert on the
     next idle to win any race with a concurrent style/layer change. */
  /* (#R15c) "反応しないことがある" — re-assert a few times after the click too, so a click that lands while
     the style is mid-swap (idle may have already passed) still takes effect. Cheap + idempotent. */
  /* (#R16) "反応しないことがある" for good: POLL until the basemap visibility actually matches the chosen
     mode. Fixed-delay re-asserts (120/400/900 ms) all miss when the style finishes loading later than that
     and the (continuously-rendering globe) never fires `idle`. This keeps re-applying every 150 ms until
     layer-sat visibility == wanted (or the user switches again / a ~5 s cap), so the switch always lands. */
  function _reassertBase(mode){
    let n=0; stopTick(window._baseReassertT);
    window._baseReassertT=everyTick('app-body:base-reassert',150,()=>{
      n++;
      try{
        if(typeof currentMapType==='undefined' || currentMapType!==mode){ stopTick(window._baseReassertT); return; }
        if(canDraw() && GE().layers.has('layer-sat')){
          const wantSat=(mode==='sat'), isSat=(GE().layers.getLayout('layer-sat','visibility')==='visible');
          if(wantSat!==isSat) applyTheme(); else { stopTick(window._baseReassertT); }
        }
      }catch(_){}
      if(n>34){ stopTick(window._baseReassertT); }
    });
  }
  /* ===================================================================
     (#R82) IntMap OS — the ATLAS KERNEL.  ★ Structural inversion (ATLAS-VISION 最終定義) ★
     Not "Atlas lives inside IntMap" but "all of IntMap runs ON TOP OF Atlas." Every operation flows through
     THIS one kernel. The graphical UI and the Atlas chat are both thin SHELLS that submit intents to it; the
     kernel executes them via registered commands (the real engine work) and the Atlas action dispatcher. This
     replaces the old indirection where Atlas operated IntMap by SIMULATING UI clicks (clickId) — now the UI
     shell → kernel → engine AND the NL shell → kernel → engine (one path, observable). Additive + staged: the
     map-view + tab controls are TRULY inverted this round (their real logic lives in kernel COMMANDS that both
     the button onclick and Atlas call); the rest of the UI stays reachable through the bound Atlas dispatch
     (IntMapOS.dispatch) + catalogued (IntMapOS.catalog) and is logged, then progressively converted. Every op
     from either shell is recorded in the syscall log + broadcast on the bus. ============================= */
  window.IntMapOS=(function(){
    const OS={}, commands={}, subs=[], _log=[];
    let _dispatch=null;
    function emit(ev){ subs.forEach(f=>{ try{ f(ev); }catch(_){} }); }
    function rec(o){ _log.push(o); if(_log.length>200) _log.shift(); emit(o); return o; }
    OS.register=function(id,run,meta){ if(id&&typeof run==='function') commands[id]={run:run,meta:meta||{}}; return id; };
    OS.has=function(id){ return !!commands[id]; };
    OS.meta=function(id){ return commands[id]?commands[id].meta:null; };
    OS.list=function(){ return Object.keys(commands); };
    OS.on=function(fn){ if(typeof fn==='function'){ subs.push(fn); return function(){ const i=subs.indexOf(fn); if(i>=0) subs.splice(i,1); }; } return function(){}; };
    OS.emit=emit;
    OS.log=function(){ return _log.slice(-80); };
    /* exec(id, ctx) — run a registered COMMAND: the canonical, INVERTED path (real engine work). */
    OS.exec=function(id, ctx){ ctx=ctx||{}; const c=commands[id];   /* ⚠ (#R318) THE LOG NO LONGER CLAIMS A SUCCESS THE COMMAND HAS NOT REACHED. `ok:true` was written BEFORE `run` was called and downgraded only if the RETURN VALUE said `.ok===false` — which a Promise never does, so ten of the forty-two commands registered here were recorded as successful before their first await resumed, and a rejection after that was never recorded at all. Signature, return value and synchronous behaviour are UNCHANGED (41 call sites and every toolbar button depend on them); a thenable now settles the record it earned. js/atlas-executor.js's header has the long form. */
      const r={t:Date.now(), cmd:id, source:ctx.source||'ui', ok:true};
      if(!c){ r.ok=false; r.err='no command'; rec(r); return {ok:false,err:'no command: '+id}; }
      let res, threw=false; try{ res=c.run(ctx); if(res&&res.ok===false) r.ok=false; }catch(e){ r.ok=false; threw=true; r.err=(e&&e.message)||'error'; } const pend=!threw&&res&&typeof res.then==='function'; if(pend) r.pending=true; rec(r);
      if(pend) res.then(v=>{ r.pending=false; if(v&&v.ok===false){ r.ok=false; r.err=r.err||'command reported failure'; } emit(r); }, e=>{ r.pending=false; r.ok=false; r.err=(e&&e.message)||'error'; emit(r); });  return (res===undefined)?{ok:r.ok}:res; };
    /* dispatch(action) — the Atlas semantic (typed-action) layer, attached by Atlas at init. A bare
       {cmd:'id'} runs a registered command; everything else goes to the Atlas dispatcher. Both are logged. */
    OS.dispatch=function(a, ctx){ ctx=ctx||{};
      if(a&&a.cmd&&commands[a.cmd]) return OS.exec(a.cmd,{source:ctx.source||'api',params:a});
      /* the record is written AFTER the dispatcher has answered, never before: it used to say ok:true first and so claimed a success a missing dispatcher or a rejected action never reached (same rule as exec above). A thenable settles the record it earned. */
      const r={t:Date.now(), cmd:(a&&a.type)||'action', source:ctx.source||'api', ok:true, action:true};
      if(!_dispatch){ r.ok=false; r.err='kernel dispatcher not ready'; rec(r); return {ok:false,err:r.err}; }
      let res, threw=false; try{ res=_dispatch(a); if(res&&res.ok===false){ r.ok=false; r.err=res.err||res.error||'action reported failure'; } }catch(e){ r.ok=false; threw=true; r.err=(e&&e.message)||'error'; }
      const pend=!threw&&res&&typeof res.then==='function'; if(pend) r.pending=true; rec(r);
      if(pend) res.then(v=>{ r.pending=false; if(v&&v.ok===false){ r.ok=false; r.err=r.err||v.err||v.error||'action reported failure'; } emit(r); }, e=>{ r.pending=false; r.ok=false; r.err=(e&&e.message)||'error'; emit(r); });
      if(threw) throw new Error(r.err); return res; };
    OS.state=function(){ return ''; };                       /* replaced by Atlas (stateContext) */
    OS.catalog=function(){ return {commands:OS.list()}; };   /* replaced by Atlas (full control/layer/module catalog) */
    OS._setDispatch=function(fn){ _dispatch=fn; };
    OS._bindState=function(fn){ if(typeof fn==='function') OS.state=fn; };
    OS._bindCatalog=function(fn){ if(typeof fn==='function') OS.catalog=fn; };
    OS.ready=function(){ return !!_dispatch; };
    return OS;
  })();  try{ installCapabilityKernel(window.IntMapOS, IM_HOST, { GE:()=>IntMapGeoEngine, record:window.IntMapOS.emit }); }catch(e){ try{ console.warn('atlas capability registry not installed',e); }catch(_){} }   /* (#R318) execute() and the rest of the capability kernel — js/atlas-executor.js holds the eleven steps AND the reason they are not written out here (the app-shell budget, tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795). ⚠ the lifecycle goes to `emit`, not into the 200-entry syscall ring: one operation emits four to six events and would flush the command log it shares. */
  /* map basemap — TRUE kernel commands (logic lives here; button + Atlas both call the SAME command). */
  /* ══ (#R243) 「自動で左サイドバーをあける動作もやれ」 — one action, not a second mechanism ═══════
     js/window-manager.js has to open this column when a panel arrives in it while the dock mode is
     on, and the only way to do that up to now was to poke `sidebar.classList` from another file —
     which would have skipped `applySidebarStyle`, the resize event and the session save, i.e. three
     of the four things the toggle above exists to keep in step. Registered as an OS action so the
     command palette and Atlas reach it too (Architecture.md §3: everything the app can do is an
     action). It OPENS; it never closes, because nothing here knows why a reader collapsed it. */
  IntMapOS.register('ui.sidebar.open', ()=>{ try{
      if(!sidebar.classList.contains('collapsed')) return false;
      sidebar.classList.remove('collapsed');
      try{ applySidebarStyle(false); }catch(_){}
      try{ window.dispatchEvent(new Event('intmap-sidebar-resize')); }catch(_){}
      try{ window._imSaveSession&&window._imSaveSession(); }catch(_){}
      return true; }catch(_){ return false; } }, {label:'Open the left sidebar', group:'view'});
  IntMapOS.register('view.base.map', ()=>{ currentMapType='map'; document.getElementById('btn-view-map').classList.add('active'); document.getElementById('btn-view-sat').classList.remove('active'); applyTheme(); if(GE().hasRenderer()) GE().events.once('idle',()=>{ try{ if(currentMapType==='map') applyTheme(); }catch(_){} }); _reassertBase('map'); window.IntMapCartoCredit(); }, {label:'Map basemap', btn:'btn-view-map', group:'view'});
  /* (#R101) switching to Satellite no longer force-opens the provider/date panel (satPanelDismissed stays true on
     desktop). The panel is rendered ready; it opens only when the user re-clicks the active Satellite button. */
  IntMapOS.register('view.base.sat', ()=>{ currentMapType='sat'; document.getElementById('btn-view-sat').classList.add('active'); document.getElementById('btn-view-map').classList.remove('active'); applyTheme(); satReady(()=>{ satRenderController(); satApply(false); }); if(GE().hasRenderer()) GE().events.once('idle',()=>{ try{ if(currentMapType==='sat') applyTheme(); }catch(_){} }); _reassertBase('sat'); window.IntMapCartoCredit(); }, {label:'Satellite basemap', btn:'btn-view-sat', group:'view'});
  document.getElementById('btn-view-map').onclick=()=>IntMapOS.press('view.basemap',{mode:'map'},'view.base.map');
  /* (#R101) already on Satellite → toggle the provider/date panel (desktop). Otherwise switch to Satellite. */
  document.getElementById('btn-view-sat').onclick=()=>{ const _mob=window.IntMapDevice.compact();
    if(!_mob && typeof currentMapType!=='undefined' && currentMapType==='sat'){ const p=document.getElementById('sat-controller'); if(p){ const showing=(p.style.display==='block'); satPanelDismissed=showing; p.style.display=showing?'none':'block'; if(!showing){ try{ satRenderController(); }catch(_){} } } return; }
    IntMapOS.press('view.basemap',{mode:'satellite'},'view.base.sat'); };
  /* Self-heal: whenever the style changes (a layer add/remove can re-stack or reset basemap visibility),
     re-assert the basemap if it no longer matches the chosen mode. Guarded to a real mismatch → no loop. */
  if(GE().hasRenderer()) GE().events.on('styledata',()=>{ try{ if(!GE().ready()||!GE().layers.has('layer-sat')) return; const wantSat=(currentMapType==='sat'); const isSat=(GE().layers.getLayout('layer-sat','visibility')==='visible'); if(wantSat!==isSat) applyTheme(); }catch(_){} });
  /* (#R298) PROJECTION — Globe / Flat, the min-zoom floor, the rule that a flat map wraps and the
     watchdog that keeps it wrapping, all in js/map-projection.js (its header says what moved and what
     changed). `wire()` runs from exactly where the two registrations stood, because the `load` handler
     above looks `view.proj.flat` up BY NAME. ⚠ `currentProj` stays HERE, because IM_HOST publishes it
     as `proj` and ten other modules read that — so it goes over as a live pair, never as a copy. */
  const PROJ=makeProjection({ GE, os:IntMapOS, isMobile, updateOcclusion:()=>updateOcclusion(),
    getProj:()=>currentProj, setProj:(v)=>{ currentProj=v; }, cmpFollowProj:()=>{ try{ window._cmpFollowProj&&window._cmpFollowProj(); }catch(_){} } });
  PROJ.wire();

  /* ===== 3D terrain (Google-Earth-style relief) ===== */
  let terrain3D=false;
  function ensureTerrainSource(){
    if(GE().layers.hasSource('terrain-dem')) return true;
    /* (#R234) the hosts, the encoding and the DEPTH all come from js/dem-source.js now — three files
       stream this same bucket and two of them had capped themselves below this one. See that file. */
    try{ GE().layers.addSource('terrain-dem',_IM_DEM.spec()); return true; }
    catch(e){ console.warn('terrain source failed',e); return false; }
  }
  function set3D(on){
    if(!GE().hasRenderer()) return;
    const b3=document.getElementById('btn-view-3d');
    const syncBtns=()=>{ if(b3) b3.classList.toggle('active',terrain3D); document.querySelectorAll('[data-proxy="btn-view-3d"]').forEach(b=>b.classList.toggle('active',terrain3D)); };
    if(on){
      if(!ensureTerrainSource()){ try{ imToast(IntMapLang.t(currentLang,'Could not load 3D terrain','3D地形を読み込めませんでした','3D-Gelände konnte nicht geladen werden','Не удалось загрузить 3D-рельеф','No se pudo cargar el terreno 3D')); }catch(_){} return; }
      terrain3D=true; syncBtns();
      try{ GE().scene.setTerrain({source:'terrain-dem',exaggeration:1.0}); }catch(e){}   /* true 1:1 vertical scale */
      /* ⚠ (#R196) THIS NO LONGER SETS THE SKY. It used to install a mercator-only block — a blue dome
         plus fog-ground-blend 0.35, i.e. the same white distance wash the flight simulator was told to
         drop this round — which then FOUGHT _applySkyAtmosphere for ownership: whichever ran last won,
         and the sky changed depending on the order in which 3-D and the basemap were toggled. The sky
         has one owner now (_applySkyAtmosphere) and it covers every projection, so switching terrain
         on simply leaves it alone. */
      /* (#R7-3D-notilt) Do NOT move the camera when 3D is enabled. The user asked that selecting 3D
         change nothing on screen — terrain is attached so relief appears the moment THEY tilt
         (right-drag / two-finger), but we never auto-pitch or auto-zoom. */
    } else {
      terrain3D=false; syncBtns();
      try{ GE().scene.setTerrain(null); }catch(e){}
      /* leave the camera exactly where it is — no forced flatten (don't move on toggle). */
    }
  }
  IntMapOS.register('view.terrain.set', ctx=>{ const on=ctx.params?.on===true; set3D(on); MapState.changed('terrain'); return {ok:terrain3D===on}; },
    {label:'Set 3D terrain',btn:'btn-view-3d',group:'view'});
  { const b3=document.getElementById('btn-view-3d'); if(b3) b3.onclick=()=>set3D(!terrain3D); }

  /* ===== Mode tabs (deselectable) ===== */
    /* (#R83) Countries(info) is NO LONGER auto-toggled by the Countries tab (user: 「Countriesで、Countries(info)が
       オンされるのは今後はなしで」). The Countries tab still loads the country DATA it needs for its rows/compare,
       but the MAP's Countries(info) overlay (cb-countries) is now fully manual — it is neither auto-enabled on
       entering the tab nor auto-disabled on leaving it. The checkbox in the Layers panel still works as always. */
  /* (#R238) the dock's glue is in js/window-manager.js beside the mechanism (`wireDock`) — which is also what keeps the glue beside the mechanism rather than in the shell. */
  /* (#R242) 「地震シミュレータはレイヤー欄からも開けるように」 — the Layers button, the palette and Atlas, one command (the module is lazy) */
  IntMapOS.register('sim.seismic', (ctx)=>window.IntMapLazy.need('seismic').then(()=>{ try{ return !!(window.IntMapSeismic&&window.IntMapSeismic.open(((ctx&&ctx.params)||{}).at||{})); }catch(_){ return false; } }),
    {label:'Earthquake simulator', group:'sim'});   /* (tools-out-of-layers) no `btn`: its one control is the Tools panel's row (`data-act`) */
  IntMapOS.register('sim.pandemic', ()=>window.IntMapLazy.need('playground').then(()=>{ try{ if(typeof window._pgPandemic!=='function') return false; window._pgPandemic(); return true; }catch(_){ return false; } }), {label:'Pandemic Simulator', group:'sim'});   /* (#R666) 「LayersのToolsからアクセスできるように。」 — same shape as the line above and the same reason: the Tools button, the palette and Atlas press ONE command instead of three copies of one open sequence. Why, and what the dead `#btn-playground` listener that stood below used to be, is in tests/shell-layer-panel-checks.test.mjs #R666 ①③ and DEV-NOTES #R666. ⚠ the app shell is at its #R168 line budget, which is why this is one line. */
  const applyDockMode=IM_HOST.applyDockMode=IM_WINMGR.wireDock({ setMode, renderUI, saveSettings, clearMode:()=>{ currentMode=null; }, mode:()=>currentMode });   IM_HOST.dockRefresh=()=>{ try{ return IM_WINMGR.dockRefresh(); }catch(_){ return 0; } };   IM_HOST.dockedCount=()=>{ try{ return IM_WINMGR.dockedCount(); }catch(_){ return 0; } };   /* (#R242) the empty line is a readout of this */
  function setMode(mode,btnId){
    /* ⚠ (#R435) A TAB OR SCOPE GESTURE LEAVES THE READING SURFACE. Without this the reader pane stayed
       up while renderUI() showed the tab it was asked for, and the sidebar — one flex column of
       `flex:1 1 auto` children — split its height between the two. MEASURED (390×780): #live-news-feed
       85 px at y=339 and #news-reader-pane 356 px at y=424, i.e. the reported 「半分だけになる謎の状態」.
       `renderUI()` guards the OTHER half (a background re-render, which is what makes it happen 勝手に). */
    /* ⚠ (#R451) …and ENTERING ATLAS carries the article it was reading (closeReaderPane's note).
       `currentMode!==mode` is what makes this «entering»: tapping the Atlas tab while already on it
       DESELECTS it (the branch below), which is the reader leaving Atlas — and that clears the subject. */
    try{ closeReaderPane(true, mode==='atlas' && currentMode!==mode); }catch(_){}
    if(currentMode===mode){ currentMode=null; document.querySelectorAll('.control-panel .mode-btn').forEach(b=>b.classList.remove('active')); renderUI(); return; }
    currentMode=mode; document.querySelectorAll('.control-panel .mode-btn').forEach(b=>b.classList.remove('active')); document.getElementById(btnId).classList.add('active');
    if(mode==='stats'){ if(!countryDataLoaded)loadCountryData(); }
    renderUI();
  }
  /* (#R200) moved to js/session-tabs.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  makeSessionTabs(IM_HOST, { GE, isMobile, setMode });

  /* ===== Language ===== */
  /* ⚠ (#R233) THE SWITCH WAITS FOR ITS STRINGS — js/lang-switch.js holds the whole rule and the
     measurement (168 own keys against English's 452 = 「基本的なUIですら言語が混在」). */
  function setLang(lang){
    if(!IntMapLang.codes().includes(lang) || currentLang===lang) return;
    const sl=document.getElementById('setting-lang'); if(sl) sl.value=lang;
    window.IntMapLangSwitch.when(lang,()=>{ currentLang=lang;
      try{ document.documentElement.setAttribute('lang', IntMapLang.htmlTag(lang)); }catch(_){}
      globalData=[]; updateI18n(); fetchData(); try{ saveSettings(); }catch(_){}
      try{ applyLabelLang(); }catch(_){}   /* (#R40) re-apply map place-label language immediately on pill switch (was only on Settings-Apply → RU/ES labels stayed English until Apply) */
      try{ window.dispatchEvent(new Event('intmap-lang')); }catch(_){} });   /* modules that relabel on language change */
  }
  try{ window.IntMapLangSwitch.bind(()=>currentLang, updateI18n); }catch(_){}   /* a locale landing by any other route repaints too */
  /* (desktop-one-entry) the header's EN/JP/DE/RU/ES pills that stood here were hidden at every width since #R11 —
     `#setting-lang` is the one way in (Atlas's settings.language calls setLang too) */
  { const sl=document.getElementById('setting-lang'); if(sl) sl.addEventListener('change',e=>setLang(e.target.value)); }
  /* Multi-select news languages (shown when "Multiple languages…" is chosen in Settings). */
  const _nlDN={};   /* (#R246) one Intl.DisplayNames per UI language, built on demand */
  function newsLangNameOf(c){ try{ const tag=IntMapLang.locale(currentLang);
      if(_nlDN[tag]===undefined){ try{ _nlDN[tag]=new Intl.DisplayNames([tag],{type:'language'}); }catch(_){ _nlDN[tag]=null; } }
      const n=_nlDN[tag]&&_nlDN[tag].of(c); if(n&&n!==c) return n; }catch(_){} return c; }
  function updateNewsLangLabel(){ const lbl=document.getElementById('newslang-dd-label'); if(!lbl) return;
    const sel=newsLangs||[]; lbl.textContent = sel.length? sel.map(newsLangNameOf).join(', ') : (IntMapLang.t(currentLang,'None selected','未選択','Nichts ausgewählt','Не выбрано','Nada seleccionado')); }
  function renderNewsLangChecks(){
    const wrap=document.getElementById('newslang-multi'), hint=document.getElementById('newslang-hint'), sel=document.getElementById('setting-newslang'), dd=document.getElementById('newslang-dd');
    if(!wrap||!sel) return;
    const show=(sel.value==='multi');
    if(dd) dd.style.display=show?'block':'none'; if(hint) hint.style.display=show?'block':'none';
    if(!wrap.dataset.built){
      wrap.innerHTML=NEWS_LANG_CODES.map(code=>`<label><input type="checkbox" value="${code}"> <span class="nlx" data-code="${code}"></span></label>`).join('');
      wrap.dataset.built='1';
      /* (#R33) The checked boxes are the SINGLE SOURCE OF TRUTH for newsLangs — update + persist on every
         change so the saved set always equals exactly what the user ticked (fixes the desync where other
         languages appeared checked / a tap didn't stick). */
      wrap.addEventListener('change',(e)=>{ if(e.target&&e.target.type==='checkbox'){ newsLangs=Array.from(wrap.querySelectorAll('input[type=checkbox]:checked')).map(c=>c.value);
          try{ localStorage.setItem('intmap_news_langs',JSON.stringify(newsLangs)); }catch(_){} try{ window._syncPrefsUp&&window._syncPrefsUp(); }catch(_){} }
        const lbl=document.getElementById('newslang-dd-label'); if(lbl) lbl.textContent=(newsLangs.length?newsLangs.map(newsLangNameOf).join(', '):(IntMapLang.t(currentLang,'None selected','未選択','Nichts ausgewählt','Не выбрано','Nada seleccionado'))); });
    }
    wrap.querySelectorAll('input[type=checkbox]').forEach(cb=>{ cb.checked=newsLangs.includes(cb.value); });
    wrap.querySelectorAll('.nlx').forEach(s=>{ const c=s.getAttribute('data-code'); s.textContent=newsLangNameOf(c); });
    updateNewsLangLabel();
  }
  { const sel=document.getElementById('setting-newslang'); if(sel) sel.addEventListener('change',renderNewsLangChecks); }
  (function wireNewsLangDD(){ const dd=document.getElementById('newslang-dd'), btn=document.getElementById('newslang-dd-btn'); if(!dd||!btn) return;
    btn.addEventListener('click',(e)=>{ e.stopPropagation(); dd.classList.toggle('open'); });
    document.addEventListener('click',(e)=>{ if(dd.classList.contains('open') && !dd.contains(e.target)) dd.classList.remove('open'); });
  })();
  /* (#R35) DETERMINISTIC toggle for the multi-select dropdown checkboxes (news languages + countries).
     ROOT CAUSE of "タップした言語と違う言語にチェックが入る" on mobile: a nested <label><input> fires a
     ~300ms-delayed synthetic click on iOS that, after any reflow, can land on an ADJACENT label → the wrong
     box toggles. (pointer-events:none on the box + touch-action alone did NOT fully kill it.) We now OWN the
     toggle: on a real tap inside a label we preventDefault the native activation and flip EXACTLY that
     label's checkbox — never a neighbour. This is the root-cause fix, NOT a spacing hack. Delegated on the
     panel so it also covers checkboxes added later; a genuine scroll/drag still passes through. */
  (function wireDetTap(){
    document.querySelectorAll('.nc-dd-panel').forEach(panel=>{
      if(panel.dataset.detTap) return; panel.dataset.detTap='1';
      let downLab=null, dX=0, dY=0, moved=false, lastT=0, lastCb=null;
      /* (#R37) Resolve the row the finger went DOWN on, falling back to elementFromPoint so a tap that lands a hair
         into the row GAP still resolves to a real row (the old code left downLab=null there and then toggled the
         CLICK target — a NEIGHBOUR after a reflow → "タップした言語と違う言語にチェックが入る"). */
      const labAt=(e)=>{ let l=e.target&&e.target.closest?e.target.closest('label'):null; if(!l){ try{ const el=document.elementFromPoint(e.clientX,e.clientY); l=el&&el.closest?el.closest('label'):null; }catch(_){} } return (l&&panel.contains(l))?l:null; };
      panel.addEventListener('pointerdown',e=>{ downLab=labAt(e); dX=e.clientX; dY=e.clientY; moved=false; },true);
      panel.addEventListener('pointermove',e=>{ if(Math.abs(e.clientX-dX)>26||Math.abs(e.clientY-dY)>26) moved=true; },true);
      panel.addEventListener('click',e=>{
        /* Toggle the label the FINGER WENT DOWN ON — never the (drift-prone) click target. We always OWN it, so a
           delayed click landing on a neighbour can neither toggle the wrong row nor double-fire. */
        const lab = downLab; if(!lab){ if(e.target.closest&&e.target.closest('label')){ e.preventDefault(); e.stopPropagation(); } return; }
        e.preventDefault(); e.stopPropagation();              /* cancel the native (mis-targetable) label toggle */
        if(moved) return;                                     /* a real scroll/drag → no toggle */
        const cb=lab.querySelector('input[type=checkbox]'); if(!cb||cb.disabled) return;
        const now=Date.now(); if(cb===lastCb && now-lastT<350) return;   /* swallow a duplicate/echo click on the same box */
        lastT=now; lastCb=cb;
        cb.checked=!cb.checked; cb.dispatchEvent(new Event('change',{bubbles:true}));
      },true);
    });
  })();

  /* ===== Settings + Timezones ===== */
  let _tzZones=null;
  /* (#R18) iOS-friendly timezone COMBOBOX. A native `<select size>` is miserable on iOS (it renders a
     single-line wheel even with size>1, so the "search" never showed a usable list — "検索窓が使いにくい").
     Now: a text input + a custom tappable dropdown of big rows; the hidden `<select id=setting-tz>` is
     kept purely as the value store the Save pipeline already reads, so nothing downstream changes.
     populateTimezones(filter) rebuilds BOTH the hidden options (for value) and the visible rows. */
  function _tzList(){ if(!_tzZones){ try{ _tzZones=Intl.supportedValuesOf('timeZone'); }catch(e){ _tzZones=['UTC','Asia/Tokyo','America/New_York','Europe/London','Europe/Moscow','Europe/Berlin','Asia/Shanghai','America/Los_Angeles','Asia/Kolkata','Australia/Sydney']; } } return _tzZones; }
  function _tzSelect(val){ const sel=document.getElementById('setting-tz'), inp=document.getElementById('setting-tz-search'); if(!sel) return;
    if(!sel.querySelector('option[value="'+(window.CSS&&CSS.escape?CSS.escape(val):val)+'"]')){ const o=document.createElement('option'); o.value=val; o.textContent=(val==='auto'?(i18n[currentLang].optLocal):val.replace(/_/g,' ')); sel.appendChild(o); }
    sel.value=val; if(inp) inp.value=(val==='auto'?'':val.replace(/_/g,' ')); sel.dispatchEvent(new Event('change',{bubbles:true})); }
  function populateTimezones(filter){
    const sel=document.getElementById('setting-tz'); if(!sel) return;
    const res=document.getElementById('tz-results');
    const zones=_tzList(); const q=(filter||'').trim().toLowerCase();
    const prev=(sel.value||userTZ);
    /* hidden <select> = the full set (so the saved value always resolves) */
    sel.innerHTML='';
    const addOpt=(v,label)=>{ const o=document.createElement('option'); o.value=v; o.textContent=label; sel.appendChild(o); };
    addOpt('auto', i18n[currentLang].optLocal); addOpt('UTC','UTC');
    zones.forEach(z=>{ if(z!=='UTC') addOpt(z, z.replace(/_/g,' ')); });
    if(prev && !sel.querySelector('option[value="'+(window.CSS&&CSS.escape?CSS.escape(prev):prev)+'"]')) addOpt(prev, prev.replace(/_/g,' '));
    sel.value=prev;
    /* visible tappable rows = filtered */
    if(!res) return; res.innerHTML='';
    const rows=[]; const add=(v,label)=>rows.push({v,label});
    if(!q || 'auto'.includes(q) || (i18n[currentLang].optLocal||'').toLowerCase().includes(q)) add('auto', i18n[currentLang].optLocal);
    if(!q || 'utc'.includes(q)) add('UTC','UTC');
    zones.forEach(z=>{ if(z==='UTC')return; const disp=z.replace(/_/g,' '); if(!q || disp.toLowerCase().includes(q) || z.toLowerCase().includes(q)) add(z,disp); });
    rows.slice(0,80).forEach(r=>{ const d=document.createElement('div'); d.className='tz-row'+(r.v===prev?' sel':''); d.textContent=r.label; d.setAttribute('role','option'); window.IntMapDialog.makeActionable(d);
      d.addEventListener('click',()=>{ _tzSelect(r.v); res.classList.remove('show'); }); res.appendChild(d); });
    if(!rows.length){ const d=document.createElement('div'); d.className='tz-row tz-empty'; d.textContent=(IntMapLang.t(currentLang,'No match','該当なし','Kein Treffer','Нет совпадений','Sin coincidencias')); res.appendChild(d); }
  }
  (function wireTzSearch(){ const inp=document.getElementById('setting-tz-search'), sel=document.getElementById('setting-tz'), res=document.getElementById('tz-results'); if(!inp||!res) return;
    const open=()=>{ populateTimezones(inp.value); res.classList.add('show'); };
    inp.addEventListener('input',open);
    inp.addEventListener('focus',()=>{ inp.value=''; open(); });
    /* Enter picks the first visible row (keyboard users) */
    inp.addEventListener('keydown',(e)=>{ if(e.key!=='Enter') return; e.preventDefault(); const first=res.querySelector('.tz-row:not(.tz-empty)'); if(first){ first.click(); inp.blur(); } });
    /* tapping outside the combo closes the list */
    document.addEventListener('click',(e)=>{ const combo=document.getElementById('tz-combo'); if(combo && !combo.contains(e.target)) res.classList.remove('show'); });
    window.addEventListener('intmap-lang',()=>{ try{ populateTimezones(res.classList.contains('show')?inp.value:''); }catch(_){} });   /* ⚠ (#R466) the language can change while this list is up — the <select> is in the same dialog, so nothing ever re-ran populateTimezones(). Rebuilding is safe: the value (`prev`) AND the filter are carried across, so a half-typed search survives. */
  })();
  const modal=document.getElementById('settings-modal');
  /* ══ (desktop-one-entry) A SETTING TAKES EFFECT WHEN IT IS CHANGED — THERE IS NO APPLY ══════════════════════
     The dialog had two ways out that disagreed: «Apply» committed every control, while × / Escape / the backdrop
     threw the edits away and asked about it first (#R212 already had to pull the day/night picker out of that
     pipeline because «close» looked like the way out). Like iOS Settings, each control now commits on its own
     `change` (a slider on `input`) — see commitSetting below — so there is nothing to save and nothing to discard:
     «Done» and × both just close. The one control that cannot take effect in place is the map engine, which asks
     before it reloads. */
  function closeSettings(){ modal.style.display='none'; }
  /* (#R21) Tutorial button (top of Settings) — closes the panel and plays the guide tour (js/onboarding.js is the door, js/tour-player.js the player). */
  (function(){ const tb=document.getElementById('btn-tutorial'); if(!tb) return;
    const lbl=()=>{ const e=document.getElementById('btn-tutorial-lbl'); if(e) e.textContent=IntMapLang.t(currentLang,'Tutorial — layer showcase','チュートリアル（レイヤー紹介ツアー）','Tutorial — Ebenen-Rundgang','Обучение — обзор слоёв','Tutorial — recorrido de capas'); };
    lbl(); window.addEventListener('intmap-lang',lbl);
    tb.onclick=(e)=>{ e.preventDefault(); modal.style.display='none';
      setTimeout(()=>{ try{ window._imStartDemo&&window._imStartDemo(true); }catch(_){} },150); };
  })();
  /* (#R180) the ENGINE line — see the note at its call site below. ⚠ (#R466) it has a NAME now because opening Settings was the only moment it could be right, and the language changes under it. */
  function syncEngineStatus(){ try{ const es=document.getElementById('setting-engine'), st=document.getElementById('engine-status'), ES=window.IntMapEngineSelect;
    if(!es||!ES) return; es.value=ES.choice(); if(!st) return; const live=ES.active(), fail=ES.failure();
    if(fail&&ES.choice()==='cesium'){ st.textContent=t('engineFellBack')+' ('+fail+')'; st.style.display=''; st.style.color='var(--danger-color,#ff3b30)'; }
    else if(live!==ES.choice()){ st.textContent=t('engineActive')+ES.label(live,currentLang); st.style.display=''; st.style.color=''; }
    else st.style.display='none'; }catch(_){} }
  window.addEventListener('intmap-lang',syncEngineStatus);
  document.getElementById('btn-open-settings').onclick=()=>{ const sl=document.getElementById('setting-lang'); if(sl) sl.value=currentLang; document.getElementById('setting-theme').value=userTheme;
    /* (#R18) Reflect the SAVED timezone in the combo input and rebuild the (closed) list on every open. */
    try{ const tzs=document.getElementById('setting-tz-search'); const tzr=document.getElementById('tz-results');
      if(typeof populateTimezones==='function') populateTimezones('');
      document.getElementById('setting-tz').value=userTZ;
      if(tzs) tzs.value=(userTZ&&userTZ!=='auto')?userTZ.replace(/_/g,' '):'';
      if(tzr) tzr.classList.remove('show');
    }catch(_){}
    document.getElementById('setting-tz').value=userTZ; document.getElementById('setting-units').value=unitMode; { const tu=document.getElementById('setting-temp-unit'); if(tu) tu.value=window.imUnitTemp||'both'; } { const al=document.getElementById('setting-ailocate'); if(al) al.value=aiLocateMode; } document.getElementById('setting-newslang').value=newsLangMode; try{ renderNewsLangChecks(); }catch(_){} try{ satRenderKeyInputs(); }catch(_){} try{ aiRenderSettings(); }catch(_){} try{ aiFetchUsage(); }catch(_){}
    /* (#R20) nav sensitivity sliders reflect the saved values + live % labels */
    try{ const zs=document.getElementById('setting-zoom-sens'), ps=document.getElementById('setting-pan-sens'), is=document.getElementById('setting-inertia');
      const zv=document.getElementById('zoom-sens-val'), pv=document.getElementById('pan-sens-val'), iv=document.getElementById('inertia-val');
      if(zs){ zs.value=Math.round((window.imNavZoomSens||1)*100); if(zv) zv.textContent=zs.value+'%'; zs.oninput=()=>{ if(zv) zv.textContent=zs.value+'%'; }; }
      if(ps){ ps.value=Math.round((window.imNavPanSens||1)*100); if(pv) pv.textContent=ps.value+'%'; ps.oninput=()=>{ if(pv) pv.textContent=ps.value+'%'; }; }
      if(is){ is.value=Math.round((window.imNavInertia==null?1:window.imNavInertia)*100); if(iv) iv.textContent=is.value+'%'; is.oninput=()=>{ if(iv) iv.textContent=is.value+'%'; }; }
    }catch(_){}
    /* (#R171) tilt ceiling + viewpoint-altitude readout reflect the SAVED state (each subsystem owns it) */
    try{ const tl=document.getElementById('setting-tilt-limit'); if(tl&&window.IntMapTilt) tl.value=window.IntMapTilt.isUnlimited()?'unlimited':'standard';
      const ea=document.getElementById('setting-eye-alt'); if(ea&&window.IntMapEyeAlt) ea.value=window.IntMapEyeAlt.isOn()?'on':'off'; }catch(_){}
    /* (#R180) the ENGINE, and — separately — the engine actually running. Those are two
       facts and conflating them is exactly how a silent fallback hides (#R162): Cesium can
       fail to load (no WebGL2, a blocked chunk, an offline first visit) and the session then
       runs on MapLibre while the stored choice still says otherwise. The select shows the
       CHOICE; the line under it shows what is really drawing, and only when they differ. */
    syncEngineStatus();
    try{ _settingsOpened(); }catch(_){}   /* (desktop-one-entry) the news feed's settings as of now — see commitSetting */
    modal.style.display='flex';
    /* (#R9) Always open scrolled to the TOP. Previously the Apply button kept focus, so reopening
       scrolled it into view at the very bottom. Reset both the content and the modal scroll positions. */
    try{ document.activeElement&&document.activeElement.blur&&document.activeElement.blur(); }catch(_){}
    const _mc=modal.querySelector('.settings-scroll')||modal.querySelector('.modal-content'); if(_mc){ _mc.scrollTop=0; requestAnimationFrame(()=>{ _mc.scrollTop=0; modal.scrollTop=0; }); }
  };
  /* (desktop-one-entry) «Done» — the footer button that was «Apply». Every control has already committed itself. */
  document.getElementById('btn-close-settings').onclick=closeSettings;
  document.getElementById('settings-close-x').onclick=closeSettings;
  modal.addEventListener('click',(e)=>{ if(e.target===modal) closeSettings(); });
  /* (a11y-shared-dialog) the Escape the #R212 note below promised now exists: the registry closes it through
     closeSettings; Tab stays inside; focus returns to the gear */
  window.IntMapDialog.adopt(modal,{ panel:modal.querySelector('.modal-content'), labelledby:'modal-title', close:closeSettings });

  /* ===== (#R9/#R10) "Buy me a blueberry" / 開発を支援する =====
     Stripe Payment Links — JPY page for the Japanese UI, USD page for the English UI. The "Continue"
     button is a direct <a href> to the hosted Stripe page (opens in a new tab). */
  window.INTMAP_STRIPE_URL_EN = STRIPE_DONATE.en;   /* (supporter-funnel) the two links are declared in js/supporter.js */
  window.INTMAP_STRIPE_URL_JP = STRIPE_DONATE.jp;
  window.stripeDonateURL = ()=> (currentLang==='jp' ? window.INTMAP_STRIPE_URL_JP : window.INTMAP_STRIPE_URL_EN);
  (function(){
    const bm=document.getElementById('blueberry-modal'); if(!bm) return;
    function fill(){ const set=(id,key)=>{ const el=document.getElementById(id); if(el) el.textContent=t(key); };
      set('blueberry-title','blueberryTitle'); set('blueberry-body','blueberryBody'); set('blueberry-go','blueberryGo'); set('blueberry-note','blueberryNote');
      const go=document.getElementById('blueberry-go'); if(go) go.href=window.stripeDonateURL();
      /* (#R22) Blueberry emoji removed everywhere per request (was EN-only before). */
      const em=document.getElementById('blueberry-emoji'); if(em) em.style.display='none'; }
    function open(){ fill(); bm.style.display='flex'; renderSupportCosts(bm); }   /* (supporter-funnel) «where support goes» — js/supporter.js */
    function close(){ bm.style.display='none'; }
    const btn=document.getElementById('btn-blueberry'); if(btn) btn.onclick=open;
    const x=document.getElementById('blueberry-close-x'); if(x) x.onclick=close;
    /* (#R29.1) Settings → bug report entry point (feedback itself is the header's #btn-feedback-hdr — desktop-one-entry). */
    { const bg=document.getElementById('btn-report-bug'); if(bg) bg.onclick=()=>{ try{ window._openBugReport&&window._openBugReport(); }catch(_){} }; }
    /* (community-next) the reader's map corrections and their answers — js/map-corrections.js, fetched by this click */
    { const mr=document.getElementById('btn-map-reports'); if(mr) mr.onclick=()=>{ import('./map-corrections.js').then(m=>m.openMine(IM_HOST)).catch(()=>{ try{ imToast(IntMapLang.t(currentLang,'My map reports could not be loaded','地図の誤り報告を読み込めませんでした')); }catch(_){} }); }; }
    bm.addEventListener('click',(e)=>{ if(e.target===bm) close(); });
    window.IntMapDialog.adopt(bm,{ panel:bm.querySelector('.modal-content'), labelledby:'blueberry-title', close });
    /* Record a donation INTENT for a logged-in user (so a future paid plan can recognise supporters).
       The actual payment is confirmed by Stripe; a webhook → Supabase can later upgrade this row. */
    const go=document.getElementById('blueberry-go'); if(go) go.setAttribute('data-effect','outward');   /* (atlas-outward-effects) its markup is index.html's; the write is wired here */
    if(go) go.addEventListener('click', ()=>{ try{ if(typeof DB!=='undefined' && DB && typeof currentUser!=='undefined' && currentUser){ DB.from('donations').insert({ user_id:currentUser.id, email:currentUser.email||null, locale:currentLang, source:'support_button', status:'initiated' }); } }catch(_){} });
    /* (supporter-funnel) the offer card and the Atlas door reach this panel through js/supporter.js; DB is read at use time (its `const` is declared below this block) */
    installSupporter({ lang:()=>currentLang, t, db:()=>{ try{ return (typeof DB!=='undefined')?DB:null; }catch(_){ return null; } }, openPanel:open });
  })();

  /* (#R167) moved to js/feedback.js — see Architecture.md §3.1. */
  feedback(IM_HOST);
  /* (community-next) a reader who sent a map correction from this device is told, once, when it is answered. A reader who
     never sent one pays this one localStorage read: the module is fetched only when the device holds an open receipt, and
     then only after the page is idle (js/map-corrections.js checkForNews decides how often it asks). */
  try{ const _mc=localStorage.getItem('intmap_corrections'); if(_mc&&_mc.indexOf('"receipt"')>=0){ const _go=()=>import('./map-corrections.js').then(m=>m.checkForNews(IM_HOST)).catch(()=>{}); if(window.requestIdleCallback) requestIdleCallback(_go,{timeout:15000}); else setTimeout(_go,6000); } }catch(_){}

  /* ============================================================================
     (#R29.1) PLAYGROUND (beta) — experimental interactive modes, all in one hub:
       1) World Explorer  — satellite "where am I?" GeoGuessr
       2) Pandemic Simulator — Plague-Inc-style world spread on real countries
       3) Nation Sim — lead a real country (1900–2026), dictator or democracy
     All built with createElement + inline styles (no CSS-in-template-literal). ===========*/
  /* (#R166) moved to js/playground.js; (#R209) fetched when Settings ▸ Playground is pressed. */

  /* (#R167) moved to js/legal.js — see Architecture.md §3.1. */
  legal(IM_HOST);
  _wireCountryPopupClose();

  /* ===================== Right-click pins ===================== */
  let userPins=[], activePinId=null, pinSeq=0;
  function setupPinLayers(){
    if(!canDraw()) return;
    if(!GE().layers.hasSource('user-pins')){
      GE().layers.addSource('user-pins',{type:'geojson',data:{type:'FeatureCollection',features:[]},promoteId:'fid'});
      GE().layers.add({id:'user-pin-shadow',type:'circle',source:'user-pins',paint:{'circle-radius':12,'circle-color':'#000','circle-opacity':0.18,'circle-blur':0.6}});
      GE().layers.add({id:'user-pin-dot',type:'circle',source:'user-pins',paint:{'circle-radius':['case',['boolean',['feature-state','hover'],false],10,8],'circle-color':'#ff3b30','circle-stroke-width':2.5,'circle-stroke-color':'#ffffff'}});
    }
    if(window._pinHandlersBound) return;
    window._pinHandlersBound=true;
    GE().events.onLayer('mouseenter','user-pin-dot',()=>{ GE().render.canvas().style.cursor='pointer'; });
    GE().events.onLayer('mouseleave','user-pin-dot',()=>{ GE().render.canvas().style.cursor=''; });
    GE().events.onLayer('click','user-pin-dot',(e)=>{
      if(!e.features.length) return;
      e.preventDefault();
      const fid=e.features[0].properties.fid; openPinPopup(fid);
    });
  }
  function refreshPins(){
    if(!GE().hasRenderer()||!GE().layers.hasSource('user-pins')) return;
    GE().layers.setSourceData('user-pins',{type:'FeatureCollection',features:userPins.map(p=>({type:'Feature',id:p.id,geometry:{type:'Point',coordinates:[p.lng,p.lat]},properties:{fid:p.id}}))});
  }
  async function fetchElevDepth(lat,lng){
    try{
      const j=await window.IntMapWx.guardedJSON(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}`,3600000);   /* (#R276) one guarded client */
      const e=j&&j.elevation&&j.elevation[0];
      return (typeof e==='number')?e:null;
    }catch(_){ return null; }
  }
  function addPin(lng,lat,meta){   /* ⚠⚠ (#R489) A PIN MAY CARRY WHAT IT IS — `meta` is the OPTIONAL {title,description,when,source,url}. A pin was four fields and its popup opened with 「Pin #3」, which is the whole of why Atlas could not answer 「着弾地点を説明付きでピンして」: the `pin` action had no field for the explanation, so a turn that wanted described markers went research → bare pin → research again → pin again, four passes whose conclusions disagreed. Every existing caller (the context menu, the search card, the popup's own buttons) passes nothing and is unchanged. */
    const _pk=(a,b)=>(+a).toFixed(5)+','+(+b).toFixed(5), _at=userPins.find(p=>p&&_pk(p.lng,p.lat)===_pk(lng,lat)); if(_at){ if(meta&&typeof meta==='object') _at.meta=meta; refreshPins(); if(activePinId===_at.id) renderPinPopup(); return _at.id; } const id='p'+(++pinSeq); const pin={id,lng,lat,elev:null,meta:(meta&&typeof meta==='object')?meta:null};   /* ⚠⚠⚠ (#R747) A MARKER IS IDENTIFIED BY WHERE IT IS, NOT BY WHAT IT IS CALLED: six pins landed on Machu Picchu, one per caption, and the elevation the reader asked for never arrived. `toFixed(5)` is ~1 m at the equator. DEV-NOTES #R747 §9. */
    userPins.push(pin); refreshPins();
    fetchElevDepth(lat,lng).then(e=>{ pin.elev=e; if(activePinId===id) renderPinPopup(); });
    return id;
  }
  function removePin(id){ userPins=userPins.filter(p=>p.id!==id); if(activePinId===id){ activePinId=null; document.getElementById('pin-popup').style.display='none'; } refreshPins(); }
  function clearAllPins(){ userPins=[]; activePinId=null; document.getElementById('pin-popup').style.display='none'; refreshPins(); }
  function openPinPopup(id){ activePinId=id; renderPinPopup(); positionPinPopup(); }
  function renderPinPopup(){
    const pin=userPins.find(p=>p.id===activePinId); if(!pin){ document.getElementById('pin-popup').style.display='none'; return; }
    const el=document.getElementById('pin-popup'); el.style.display='block';
    let elevHTML='—';
    if(pin.elev!=null){
      if(pin.elev<0) elevHTML=`<b style="color:var(--info-maritime)">${Math.abs(Math.round(pin.elev))} m ${IntMapLang.t(currentLang,'(below sea)','(海中)','(unter Meeresspiegel)','(ниже уровня моря)','(bajo el nivel del mar)')}</b>`;
      else elevHTML=`<b>${Math.round(pin.elev)} m</b>`;
    }
    let distHTML2='';
    const idx=userPins.findIndex(p=>p.id===pin.id);
    if(idx>0 && hasTurf()){
      const prev=userPins[idx-1];
      const km=turf.distance(turf.point([prev.lng,prev.lat]),turf.point([pin.lng,pin.lat]),{units:'kilometers'});
      const brg=bearingDeg([prev.lng,prev.lat],[pin.lng,pin.lat]);
      distHTML2=`<div class="pin-popup-row"><span>${t('ctxDistFrom')}</span><b>${distTXT(km)}</b></div><div class="pin-popup-row"><span>${t('bearing')}</span><b>${brg.toFixed(1)}° ${compassDir(brg)}</b></div>`;
    }
    const pm=pin.meta||{}, pmT=String(pm.title||'').trim(), pmD=String(pm.description||'').trim(), pmS=[String(pm.when||'').trim(),String(pm.source||'').trim()].filter(Boolean).join(' · '), pmU=pm.url?IntMapSafe.url(String(pm.url)):'';   /* ⚠ (#R489) EVERY VALUE HERE IS AN ATLAS-SUPPLIED STRING, so every one reaches innerHTML through IntMapSafe.html and the link through IntMapSafe.url — http(s)/mailto/tel only (index.html). A pin with no meta renders byte-identically to what it always did. */ const pmH=(pmD?`<div style="font-size:11.5px;line-height:1.55;margin:-2px 0 6px;opacity:.9;">${IntMapSafe.html(pmD)}</div>`:'')+(pmS?`<div style="font-size:10.5px;color:var(--text-muted);margin:-3px 0 6px;">${IntMapSafe.html(pmS)}</div>`:'')+(pmU?`<div style="font-size:10.5px;margin:-3px 0 6px;"><a href="${IntMapSafe.html(pmU)}" target="_blank" rel="noopener" style="color:var(--primary-color);text-decoration:none;">${IntMapLang.t(currentLang,'source','出典','Quelle','источник','fuente')} ↗</a></div>`:'');
    el.innerHTML=`<button aria-label="${IntMapLang.t(currentLang,'Close','閉じる','Schließen','Закрыть','Cerrar')}" class="pin-popup-close" data-im-click="pinPopupClose">×</button>
      <div style="font-weight:600; margin-bottom:6px;">${icon('pin')} ${pmT?IntMapSafe.html(pmT):`${IntMapLang.t(currentLang,'Pin','ピン','Pin','Метка','Pin')} #${idx+1}`}</div>${pmH}
      <div class="pin-popup-row"><span>${t('coords')}</span><b>${IntMapSafe.html(fmtLL(pin.lng,pin.lat))}</b></div>
      <div class="pin-popup-row"><span>${pin.elev!=null&&pin.elev<0?t('depth'):t('elev')}</span>${elevHTML}</div>
      ${distHTML2}
      <div class="pin-popup-actions"><button data-pinact="save" data-effect="private" data-pinid="${IntMapSafe.html(pin.id)}"${pm.savedPlaceId?' aria-pressed="true"':''}>${pm.savedPlaceId?IntMapLang.t(currentLang,'In My places','マイプレイスに保存済み'):IntMapLang.t(currentLang,'Save','保存')}</button><button data-pinact="measure" data-pinid="${IntMapSafe.html(pin.id)}">${t('measure')}</button><button data-pinact="radius" data-pinid="${IntMapSafe.html(pin.id)}">${icon('radius')} ${t('radius')}</button><button style="background:var(--info-mil); color:#fff;" data-pinact="remove" data-pinid="${IntMapSafe.html(pin.id)}">${t('deletePin')}</button></div>`;
    /* ⚠ (#R272 SEC) a value interpolated into an event attribute IS JavaScript source — data-attribute + one delegated listener instead (same call; delegation survives the re-render). Full note in js/companies-ui.js. */
    if(!el.__imPinWired){ el.__imPinWired=1; const PIN={measure:'_measureFromPin',radius:'_radiusFromPin',remove:'_removePin'}; el.addEventListener('click',(ev)=>{ const b=ev.target.closest('[data-pinact]'); if(!b||!el.contains(b)) return;
      /* (my-places) «Save» keeps this pin in the ACCOUNT (js/my-places.js — on demand, never on the boot path): its title and
         description become the place's name and note, and the database answers «already saved» for a pin saved before. */
      if(b.getAttribute('data-pinact')==='save'){ const p=userPins.find(x=>x.id===b.getAttribute('data-pinid')); if(p) import('./my-places.js').then(M=>M.savePinAsPlace(IM_HOST,p)).then(()=>{ if(activePinId===p.id) renderPinPopup(); }).catch(()=>{}); return; }
      const f=PIN[b.getAttribute('data-pinact')]; if(f) window[f](b.getAttribute('data-pinid')); }); }
  }
  function positionPinPopup(){
    const pin=userPins.find(p=>p.id===activePinId); if(!pin) return;
    const el=document.getElementById('pin-popup'); if(!el||el.style.display==='none')return;
    const pt=GE().coords.project([pin.lng,pin.lat]); el.style.left=pt.x+'px'; el.style.top=pt.y+'px';
  }
  window._closePinPopup=()=>{ activePinId=null; document.getElementById('pin-popup').style.display='none'; };
  window._removePin=(id)=>removePin(id);
  window._measureFromPin=(id)=>{ const p=userPins.find(x=>x.id===id); if(!p)return; if(toolMode!=='measure') setTool('measure'); measurePoints=[[p.lng,p.lat]]; refreshTool(); updateToolPanel(); _closePinPopup(); };
  /* Radius from this pin (#54) — fixed center, tune radius/color in the tool panel. */
  window._radiusFromPin=(id)=>{ const p=userPins.find(x=>x.id===id); if(!p)return; try{ window._radiusFromPoint(p.lng,p.lat); }catch(_){} _closePinPopup(); };

  document.addEventListener('click',(e)=>{ const m=document.getElementById('ctx-menu'); if(m&&!m.contains(e.target)) m.style.display='none'; });

  /* ===================== GROUP 3: DATA LAYERS ===================== */
  /* (#R164) moved to js/data-layers.js — see Architecture.md §3.1. */
  dataLayers(IM_HOST);
  /* ================ END GROUP 3 ================ */

  /* (#R167) moved to js/news-timeline.js — see Architecture.md §3.1. */
  newsTimeline(IM_HOST);

  /* (#R167) moved to js/map-extras.js — see Architecture.md §3.1. */
  locate(IM_HOST);

  /* =============================================================================
   *  COMMUNITY TAB — user-placed pins + posts + comments. Uses localStorage.
   *  Posts get a pin on the map (rendered on a dedicated MapLibre layer).
   *  Click a pin to scroll its post into view; "Show on map" flies to it.
   *  ============================================================================= */
  let communityPosts=[];   /* cache; the source of truth is Supabase (loadCommunity) */
  let communityAddArmed=false; /* When true, the next map click creates a post here */
  let pendingPostLoc=null;
  let pendingImg='', communitySort='hot';
  /* ---- Community v2 UI state ---- */
  let commCaps=null;                 /* detected schema capabilities (graceful degradation) */
  let commSearch='', commCatFilter='all', commInView=false;
  let composeEditId=null, composeCat='general', replyingTo=null;
  let commCollapsed={};              /* postId -> true when its comment thread is collapsed */
  /* (#R167) moved verbatim to js/tables.js — see Architecture.md §3.1. */
  const {COMM_CATEGORIES}=IntMapTables;
  /* (#R169) moved verbatim to js/community-board.js — see Architecture.md §3.1. */
  function compressImage(file, maxDim=1100, quality=0.72){
    return new Promise((resolve,reject)=>{
      const fr=new FileReader();
      fr.onload=()=>{ const img=new Image(); img.onload=()=>{
        let w=img.width, h=img.height;
        if(w>maxDim||h>maxDim){ const s=maxDim/Math.max(w,h); w=Math.round(w*s); h=Math.round(h*s); }
        try{ const c=document.createElement('canvas'); c.width=w; c.height=h; c.getContext('2d').drawImage(img,0,0,w,h); resolve(c.toDataURL('image/jpeg',quality)); }
        catch(_){ resolve(fr.result); }
      }; img.onerror=()=>resolve(fr.result); img.src=fr.result; };
      fr.onerror=reject; fr.readAsDataURL(file);
    });
  }
  /* Square-crop modal shown AFTER picking an avatar image (#12): drag to pan, slider to zoom, then
     Apply renders the visible square to a 256² JPEG. Resolves null if canceled. */
  window.imCropImage=function(file){
    return new Promise((resolve)=>{
      const url=URL.createObjectURL(file); const SIZE=260;
      const ov=document.createElement('div'); ov.className='crop-overlay';
      ov.innerHTML=`<div class="crop-card">
        <div class="crop-title">${IntMapLang.t(currentLang,'Crop image','画像をトリミング','Bild zuschneiden','Обрезать изображение','Recortar imagen')}</div>
        <div class="crop-stage" id="crop-stage"><img id="crop-img" alt="" draggable="false"><div class="crop-ring"></div></div>
        <div class="crop-zoom"><span aria-hidden="true">－</span><input type="range" id="crop-zoom" aria-label="${IntMapLang.t(currentLang,'Zoom','ズーム')}" min="1" max="4" step="0.01" value="1"><span aria-hidden="true">＋</span></div>
        <div class="crop-actions"><button id="crop-cancel">${IntMapLang.t(currentLang,'Cancel','キャンセル','Abbrechen','Отмена','Cancelar')}</button><button id="crop-ok" class="crop-ok">${IntMapLang.t(currentLang,'Apply','適用','Anwenden','Применить','Aplicar')}</button></div>
      </div>`;
      document.body.appendChild(ov);
      const stage=ov.querySelector('#crop-stage'), img=ov.querySelector('#crop-img'), zoom=ov.querySelector('#crop-zoom');
      let scale=1, tx=0, ty=0, natW=0, natH=0;
      function clampPan(){ const w=natW*scale, h=natH*scale; tx=Math.min(0,Math.max(SIZE-w,tx)); ty=Math.min(0,Math.max(SIZE-h,ty)); }
      function render(){ clampPan(); img.style.transform=`translate(${tx}px,${ty}px) scale(${scale})`; }
      img.onload=()=>{ natW=img.naturalWidth; natH=img.naturalHeight; const base=Math.max(SIZE/natW,SIZE/natH);
        scale=base; zoom.min=base; zoom.max=base*4; zoom.step=base/100; zoom.value=base;
        tx=(SIZE-natW*scale)/2; ty=(SIZE-natH*scale)/2; img.style.transformOrigin='0 0'; render(); };
      img.src=url;
      zoom.addEventListener('input',()=>{ const c=SIZE/2, ns=parseFloat(zoom.value), k=ns/scale; tx=c-(c-tx)*k; ty=c-(c-ty)*k; scale=ns; render(); });
      let drag=false,sx=0,sy=0; const down=(x,y)=>{ drag=true; sx=x-tx; sy=y-ty; }; const move=(x,y)=>{ if(!drag)return; tx=x-sx; ty=y-sy; render(); }; const up=()=>{ drag=false; };
      const onMM=e=>move(e.clientX,e.clientY), onMU=()=>up();
      stage.addEventListener('mousedown',e=>{ e.preventDefault(); down(e.clientX,e.clientY); });
      window.addEventListener('mousemove',onMM); window.addEventListener('mouseup',onMU);
      stage.addEventListener('touchstart',e=>{ const t=e.touches[0]; if(t) down(t.clientX,t.clientY); },{passive:true});
      stage.addEventListener('touchmove',e=>{ const t=e.touches[0]; if(t){ move(t.clientX,t.clientY); e.preventDefault(); } },{passive:false});
      stage.addEventListener('touchend',up);
      const close=()=>{ try{ URL.revokeObjectURL(url); }catch(_){} window.removeEventListener('mousemove',onMM); window.removeEventListener('mouseup',onMU); ov.remove(); };
      ov.querySelector('#crop-cancel').onclick=()=>{ close(); resolve(null); };
      ov.addEventListener('click',e=>{ if(e.target===ov){ close(); resolve(null); } });
      window.IntMapDialog.open(ov,{ panel:ov.querySelector('.crop-card'), label:ov.querySelector('.crop-title').textContent, close:()=>ov.querySelector('#crop-cancel').click() });   /* (a11y-shared-dialog) Escape = Cancel */
      ov.querySelector('#crop-ok').onclick=()=>{
        const out=document.createElement('canvas'); out.width=256; out.height=256; const cx=out.getContext('2d');
        const sxp=-tx/scale, syp=-ty/scale, sw=SIZE/scale, sh=SIZE/scale;
        let data=null; try{ cx.drawImage(img, sxp, syp, sw, sh, 0,0,256,256); data=out.toDataURL('image/jpeg',0.85); }catch(_){}
        close(); resolve(data);
      };
    });
  };
  function showComposeImgPreview(src){
    const wrap=document.getElementById('compose-img-preview'), thumb=document.getElementById('compose-img-thumb');
    if(!wrap||!thumb) return;
    if(src){ thumb.src=src; wrap.style.display='inline-block'; } else { thumb.removeAttribute('src'); wrap.style.display='none'; }
  }
  /* (#R169) moved verbatim to js/community-board.js — see Architecture.md §3.1. */
  function pushCommunityFeatures(){
    if(!GE().hasRenderer()||!GE().layers.hasSource('community-points')) return;
    /* Community pins are shown ONLY while the Community tab is active; selecting another
       tab clears them (the posts stay cached in communityPosts for an instant return). */
    const feats=(currentMode==='community') ? visibleCommunityPosts().map(p=>({
      type:'Feature', id:p.id, geometry:{type:'Point',coordinates:[p.lng,p.lat]},
      properties:{ fid:p.id, cat:p.category||'general', title:p.title||'', body:(p.body||'').slice(0,80), short:(p.title||'').slice(0,28)+((p.title||'').length>28?'…':'') }
    })) : [];
    GE().layers.setSourceData('community-points',{type:'FeatureCollection',features:feats});
  }
  /* (#R169) moved verbatim to js/community-board.js — see Architecture.md §3.1. */
  function escapeHtml(s){ return window.IntMapSafe.html(s||''); }   /* the one encoder (index.html IntMapSafe); the name stays — it is handed to six modules */
  /* When add-mode is armed, map-click drops a community post pin and opens the compose modal */
  if(GE().hasRenderer()){
    GE().events.on('click',(e)=>{
      if(!communityAddArmed) return;
      /* Skip if it's actually a tool action — handleMapClick will handle and toolMode set */
      if(toolMode) return;
      pendingPostLoc=[e.lngLat.lng, e.lngLat.lat];
      communityAddArmed=false;
      openComposeModal();
    });
  }
  /* (#R169) moved verbatim to js/community-board.js — see Architecture.md §3.1. */
  /* (a11y-shared-dialog) the composer is a registered dialog; Escape is its Cancel (the same discard, no second path) */
  window.IntMapDialog.adopt(document.getElementById('compose-modal'),{ panel:document.querySelector('#compose-modal .compose-content'), labelledby:'compose-title', close:()=>document.getElementById('compose-cancel').click() });
  document.getElementById('compose-cancel').onclick=()=>{
    document.getElementById('compose-modal').classList.remove('active'); pendingPostLoc=null; composeEditId=null;
    if(currentMode==='community') renderCommunity();
  };
  /* "Move pin on map": hide the composer, arm a one-shot map tap that re-opens it at the new spot */
  document.getElementById('compose-place').onclick=()=>{
    document.getElementById('compose-modal').classList.remove('active');
    communityAddArmed=true;
    imToast(IntMapLang.t(currentLang,'Tap the map to move the pin','地図をタップしてピンを移動','Karte antippen, um den Pin zu verschieben','Коснитесь карты, чтобы переместить метку','Toca el mapa para mover el pin'));
  };
  document.getElementById('compose-submit').onclick=async()=>{
    if(!requireLogin()) return;
    /* Anti-spam: enforce a 30-second cooldown between NEW posts (#community-cooldown). */
    if(!composeEditId){
      let last=0; try{ last=+localStorage.getItem('intmap_last_post')||0; }catch(_){}
      const wait=Math.ceil((30000-(Date.now()-last))/1000);
      if(wait>0){ imToast(currentLang==='jp'?`投稿は30秒に1回までです（あと${wait}秒）`:currentLang==='de'?`Bitte warte ${wait}s vor dem nächsten Beitrag`:currentLang==='ru'?`Подождите ${wait} с перед следующей публикацией`:currentLang==='es'?`Espera ${wait}s antes de publicar de nuevo`:`Please wait ${wait}s before posting again`); return; }
    }
    const title=document.getElementById('compose-post-title').value.trim();
    const body=document.getElementById('compose-post-body').value.trim();
    if(!title && !body){ imToast(IntMapLang.t(currentLang,'Enter a title or some text.','タイトルか本文を入力してください。','Titel oder Text eingeben.','Введите заголовок или текст.','Escribe un título o texto.')); return; }
    /* never dead-end on a missing location: fall back to the current map center */
    if(!pendingPostLoc){ if(GE().hasRenderer()){ const c=GE().camera.getCenter(); pendingPostLoc=[c.lng,c.lat]; } else { imToast(IntMapLang.t(currentLang,'Location not set.','位置が設定されていません。','Kein Ort festgelegt.','Местоположение не задано.','Ubicación no establecida.')); return; } }
    const loc=[pendingPostLoc[0],pendingPostLoc[1]], img=pendingImg||'';
    const btn=document.getElementById('compose-submit'); btn.disabled=true;
    try{
      if(composeEditId) await cmEditPost(composeEditId,{ title, body, img, category:composeCat, lat:loc[1], lng:loc[0] });
      else { await cmAddPost(title, body, img, loc[1], loc[0], composeCat); try{ localStorage.setItem('intmap_last_post',Date.now()); }catch(_){} }
    }
    catch(e){ btn.disabled=false; alert(((composeEditId?(IntMapLang.t(currentLang,'Update failed: ','更新に失敗しました: ','Aktualisierung fehlgeschlagen: ','Не удалось обновить: ','Error al actualizar: ')):(IntMapLang.t(currentLang,'Post failed: ','投稿に失敗しました: ','Beitrag fehlgeschlagen: ','Не удалось опубликовать: ','Error al publicar: '))))+((e&&e.message)||e)); return; }
    btn.disabled=false;
    document.getElementById('compose-modal').classList.remove('active');
    const wasEdit=!!composeEditId; composeEditId=null;
    pendingPostLoc=null; pendingImg=''; showComposeImgPreview('');
    await loadCommunity();
    /* Fly to the new / updated post */
    if(!wasEdit) GE().camera.flyTo({center:[loc[0],loc[1]],zoom:5,speed:1.0});
  };
  /* Compose image input wiring (bound once) */
  (function(){
    const inp=document.getElementById('compose-img');
    if(inp){
      inp.addEventListener('change', async (e)=>{
        const f=e.target.files&&e.target.files[0]; if(!f) return;
        if(!/^image\//.test(f.type||'')){ alert(IntMapLang.t(currentLang,'Please choose an image file','画像ファイルを選択してください','Bitte eine Bilddatei wählen','Выберите файл изображения','Elige un archivo de imagen')); e.target.value=''; return; }
        try{ pendingImg=await compressImage(f); showComposeImgPreview(pendingImg); }catch(_){ }
        e.target.value='';
      });
    }
    const rm=document.getElementById('compose-img-remove');
    if(rm) rm.onclick=()=>{ pendingImg=''; showComposeImgPreview(''); };
  })();
  /* Push community pins when style first loads, so they appear without needing to enter the tab */
  if(GE().hasRenderer()){
    if(canDraw()){ try{ setupCommunityLayer(); }catch(_){} }
    GE().events.on('load',()=>{ try{ setupCommunityLayer(); }catch(_){} });
    GE().events.on('styledata',()=>{ try{ setupCommunityLayer(); }catch(_){} });
    /* "In view" filter: as you pan, re-filter the feed + pins to the visible map area. */
    let _commViewT=null;
    GE().events.on('moveend',()=>{ if(commInView && currentMode==='community'){ clearTimeout(_commViewT); _commViewT=setTimeout(()=>{ try{ renderCommList(); }catch(_){} },120); } });
  }

  /* (#R167) moved to js/mobile-ui.js — see Architecture.md §3.1. */
  const initMobileUI=mobileUI(IM_HOST);

  /* =====================================================================
   *  SUPABASE INTEGRATION — cloud data loading, auth, community + favorites,
   *  and realtime. This block turns the prototype into a multi-user service.
   * ===================================================================== */
  const DB = window.sb;        /* Supabase client (null only if the SDK failed to load) */
  let currentUser = null;      /* {id,email,name,isPro,provider} when logged in, else null */
  function imToast(msg){ try{ aiToast(msg); }catch(_){ try{ satToast(msg); }catch(__){ try{ alert(msg); }catch(___){} } } }

  /* ---------- DATA: dashboard_cards -> extendedDashDB ---------- */
  /* 50 curated strategic-location cards (#info-cards). Bundled locally so the Information tab is
     rich even before/without Supabase; merged with any DB cards (deduped by English title).
     Images are lazy-fetched from Wikipedia by applyWikiImageBackground(). */
  /* (#R162) moved to js/reference-data.js — see Architecture.md "File layout". */
  const DEFAULT_DASH_CARDS=IntMapRefData.dashCards;
  async function loadDashFromSupabase(){
    let rows=[];
    if(DB){ const { data, error } = await DB.from('dashboard_cards').select('*').order('sort_order',{ascending:true});
      if(error){ console.warn('[IntMap] dashboard_cards load failed:', error.message); } else rows=data||[]; }
    const fromDB=rows.map(r=>({
      id: r.slug || ('card-'+r.id), layerRef: r.layer_ref||null, cat: r.cat, type: r.type, loc:[r.lng,r.lat],
      img: r.img||'', title:{en:r.title_en, jp:r.title_jp||r.title_en}, badge:r.badge||'',
      body:{en:r.body_en||'', jp:r.body_jp||r.body_en||''},
      wiki: (r.wiki_en||r.wiki_jp)?{en:r.wiki_en||r.wiki_jp, jp:r.wiki_jp||r.wiki_en}:null,
      specs: r.specs||undefined
    }));
    /* Append the bundled cards that aren't already provided by the DB (dedupe by English title). */
    const have=new Set(fromDB.map(c=>(c.title.en||'').toLowerCase()));
    extendedDashDB=fromDB.concat(DEFAULT_DASH_CARDS.filter(c=>!have.has((c.title.en||'').toLowerCase())));
  }

  /* (#R155) Have-I-Been-Pwned k-ANONYMITY breach check. Only the first 5 hex chars of the SHA-1
     are ever sent — the password/full hash never leaves the device. Returns the breach count
     (0 = not found). FAIL-OPEN on any error: the dashboard's server-side leaked-password
     protection is the backstop, so a HIBP outage never blocks a legitimate signup. */
  /* (#R155) Render the signed-in user's passkeys into #acct-passkeys (management list).
     Defensive about the exact SDK return/param shape (Beta API) so a shape change degrades
     gracefully instead of throwing. */
  /* Account avatar (#28) — chosen emoji icon, persisted locally. */
  window.imGetAvatar=function(){ try{ return localStorage.getItem('intmap_avatar')||'👤'; }catch(_){ return '👤'; } };
  window.imGetAvatarImg=function(){ try{ return localStorage.getItem('intmap_avatar_img')||''; }catch(_){ return ''; } };
  window.imSetAvatarImg=function(d){ try{ if(d) localStorage.setItem('intmap_avatar_img',d); else localStorage.removeItem('intmap_avatar_img'); }catch(_){} try{ updateAccountButton(); }catch(_){} try{ window._syncPrefsUp&&window._syncPrefsUp(); }catch(_){} };
  window.imAvatarHue=function(){ const s=(currentUser&&(currentUser.name||currentUser.email))||'?'; let h=0; for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))|0; return Math.abs(h)%360; };
  window.imSetAvatar=function(e){ try{ localStorage.setItem('intmap_avatar',e); }catch(_){} try{ updateAccountButton(); }catch(_){} try{ window._syncPrefsUp&&window._syncPrefsUp(); }catch(_){} };
  function updateAccountButton(){ const b=document.getElementById('btn-account'); if(b){
      if(!currentUser){ b.textContent=(IntMapLang.t(currentLang,'Log in','ログイン','Anmelden','Войти','Iniciar sesión')); }
      else { const nm=(currentUser.name||currentUser.email.split('@')[0]), img=window.imGetAvatarImg();
        /* (#R30) name wrapped in .acct-name so mobile can show the avatar ONLY (the full name made the
           account / feedback / settings row wrap = "横一列に並ばず改行されてしまう"). */
        b.innerHTML = (img?`<span class="acct-av" style="background:url('${IntMapSafe.html(IntMapSafe.url(img,{allowData:true}))}') center/cover;"></span>`:`<span class="acct-av">${IntMapSafe.html(window.imGetAvatar())}</span>`)+'<span class="acct-name">'+escapeHtml(nm)+'</span>'; }   /* (#R138 SEC) validate+escape the stored avatar data-URL */
    }
  }
  /* (#R169) moved verbatim to js/community-board.js — see Architecture.md §3.1. */
  window.imViewProfile=imViewProfile;
  document.addEventListener('click',e=>{ const a=e.target.closest&&e.target.closest('.comm-author-link'); if(a && !(e.target.closest&&e.target.closest('.comm-post-loc'))){ e.preventDefault(); imViewProfile(a.getAttribute('data-uid'),a.getAttribute('data-author')); } });


  /* ---------- COMMUNITY (cloud) ---------- */
  function requireLogin(){ if(!currentUser){ openAuthModal(); return false; } return true; }
  /* (#R169) moved verbatim to js/community-board.js — see Architecture.md §3.1. */


  /* (#R27) Count a genuine, user-initiated login (email submit success OR an OAuth return — NOT a
     session restore on reload, NOT a token refresh) and, on the user's 3rd login, show the feedback
     popup once. _loginCounted caps it at one per page load so OAuth's double signal can't double-count.
     Stored per-user in localStorage and mirrored best-effort to profiles.login_count (column optional). */
  let _loginCounted=false;
  function recordLogin(uid){
    try{
      uid=uid||(currentUser&&currentUser.id); if(_loginCounted||!uid) return; _loginCounted=true;
      const key='intmap_login_count_'+uid; let n=parseInt(localStorage.getItem(key)||'0',10)||0; n++;
      try{ localStorage.setItem(key,String(n)); }catch(_){}
      try{ if(window.sb) window.sb.from('profiles').update({login_count:n}).eq('id',uid); }catch(_){}
      if(n===3){ const dk='intmap_fb_prompted_'+uid; let done=false; try{ done=!!localStorage.getItem(dk); }catch(_){}
        if(!done){ try{ localStorage.setItem(dk,'1'); }catch(_){} setTimeout(()=>{ try{ window._openFeedback&&window._openFeedback(); }catch(_){} },1500); } }
    }catch(_){}
  }
  window.recordLogin=recordLogin;


  /* (#R200) moved to js/i18n-late.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  makeI18nLate(IM_HOST, { i18n });
  /* ---------- Settings persistence (#48) ---------- */
  window.imLabelLang='ui+local';   /* (#R772) 「このハイブリッド方式をデフォルト設定に。」 — a first visit gets the app language with the tile's own name under it. A reader who already chose ui / local / en keeps it: loadSettings restores the saved value below. */   /* (#R297) 「平面地図は自由スクロールに一本化し、ヨーロッパ中心の固定地図は完全削除。設定の該当項目も削除。」 — `imFlatPan` is gone: a flat map ALWAYS wraps (see applyFlatPanSetting). */ window.imSidebarStyle='opaque'; window.imMapColor='auto'; window.imDockPanels='off';   /* (#R238) 「規定オフ」 — the dock is opt-in on every device */ window.imLayerPanel='right';   /* ⚠ (#R296) NOT A SETTING ANY MORE — 「classic dropdownを完全削除…設定から該当項目を削除」. It is still read by js/map-ui.js `apply()`, which is the one place that decides whether to build and open the sidebar, so the name survives as a constant rather than as a choice. A saved 'classic' from before this round is ignored: see loadSettings. */
  /* (#R170) ticker defaults to OFF everywhere ("ティッカーはオフをデフォルトに"). This also removes a long-standing
     lie: the Settings dropdown has said "Off (default)" since #R63 while #R101 actually defaulted desktop to ON.
     A saved 'on' still wins (see loadSettings); mobile hides the bar via CSS regardless. */
  window.imTicker='off';
  window.imNewsCountries=[]; window.imLayerFavs=[];
  /* (#R207) the chosen news OUTLETS — empty = every one. Persisted beside the country list. */
  window.imNewsSources=[];
  /* (#R167) moved verbatim to js/tables.js — see Architecture.md §3.1. */
  const {NEWS_COUNTRY_FEEDS}=IntMapTables;
  window.NEWS_COUNTRY_FEEDS=NEWS_COUNTRY_FEEDS;
  /* (#R114) ===== Accent color ===== recolour the UI accent (--primary-color) from Settings.
     window.imAccent = 'default' (theme blue) | '#rrggbb'. A custom value is injected as an !important override on
     :root/body so it beats each theme's --primary-color; 'default' removes it. Persisted in intmap_settings (so it
     syncs to the account) and applied on load. Live-previews while the panel is open; commits on Apply, reverts on Cancel. */
  if(typeof window.imAccent==='undefined') window.imAccent='default';
  function applyAccentColor(val){ try{
    const ok=(typeof val==='string')&&/^#[0-9a-fA-F]{6}$/.test(val);
    let st=document.getElementById('im-accent-style');
    if(ok){ if(!st){ st=document.createElement('style'); st.id='im-accent-style'; (document.head||document.documentElement).appendChild(st); }
      st.textContent=':root,body{--primary-color:'+val+' !important;}'; }
    else if(st&&st.parentNode){ st.parentNode.removeChild(st); }
  }catch(_){} }
  function applyAccent(){ applyAccentColor((window.imAccent&&window.imAccent!=='default')?window.imAccent:null); }
  window.applyAccent=applyAccent;
  (function(){
    const pk=()=>document.getElementById('accent-picker');
    const ci=()=>document.getElementById('setting-accent-custom');
    function markSel(val){ const p=pk(); if(!p) return;
      p.querySelectorAll('.accent-sw,.accent-custom').forEach(el=>el.classList.remove('sel'));
      const hex=/^#[0-9a-fA-F]{6}$/.test(val||''); let sw=null;
      if(val==='default') sw=p.querySelector('.accent-sw[data-accent="default"]');
      else if(hex){ const lc=String(val).toLowerCase(); sw=Array.prototype.find.call(p.querySelectorAll('.accent-sw'),b=>(b.getAttribute('data-accent')||'').toLowerCase()===lc)||null; }
      if(sw){ sw.classList.add('sel'); }
      else if(hex){ const c=p.querySelector('.accent-custom'); if(c) c.classList.add('sel'); const x=ci(); if(x) x.value=val; }
    }
    /* (desktop-one-entry) a pick IS the commit — there is no Apply to wait for (see closeSettings). The colour well
       recolours on every `input` while it is dragged and is persisted once, on its `change`, so a drag does not write
       the account's prefs (saveSettings → _syncPrefsUp) a hundred times. */
    function pick(val,persist){ window.imAccent=val; applyAccent(); markSel(val); if(persist) saveSettings(); }
    /* reflect the accent in the picker (called on Settings open + after Atlas changes it) */
    window._syncAccentPicker=function(){ const x=ci(); if(x&&/^#[0-9a-fA-F]{6}$/.test(window.imAccent||'')) x.value=window.imAccent; markSel(window.imAccent||'default'); };
    /* on the picker itself (index.html markup, there before this runs) — which is also where its `data-effect` is declared;
       the swatches are buttons, which fire no input/change */
    const P=document.getElementById('accent-picker');
    if(P){ P.addEventListener('click',(e)=>{ try{ const b=e.target&&e.target.closest&&e.target.closest('.accent-sw'); if(!b||!P.contains(b)) return; e.preventDefault(); pick(b.getAttribute('data-accent')||'default',true); }catch(_){} });
      ['input','change'].forEach(ev=>P.addEventListener(ev,(e)=>{ try{ const t2=e.target; if(!t2||t2.id!=='setting-accent-custom') return; pick(String(t2.value||''),ev==='change'); }catch(_){} })); }
  })();
  /* (ui-feedback-nov17) where Atlas's conversation is shown — 'tab' (default) or 'float' over the map. js/atlas-float.js is
     fetched only when a reader has chosen it (or changes it), so a default session loads none of it. */
  window.imAtlasDisplay='tab';
  const _applyAtlasDisplay=()=>import('./atlas-float.js').then(m=>m.applyAtlasDisplay(window.imAtlasDisplay)).catch(()=>{});
  function loadSettings(){
    let s={}; try{ s=JSON.parse(localStorage.getItem('intmap_settings')||'{}')||{}; }catch(_){ s={}; }
    window.imAccent=(typeof s.accent==='string'&&s.accent)?s.accent:'default'; try{ applyAccent(); }catch(_){}   /* (#R114) restore accent */
    if(s.theme) userTheme=(s.theme==='tactical'?'cyber':s.theme); if(s.tz) userTZ=s.tz; if(s.units) unitMode=s.units;   /* (#R22) migrate retired Tactical → Cyber */
    if(IntMapLang.codes().includes(s.lang)){ currentLang=s.lang; }   /* (#R37) restore ALL four UI languages (was en/jp only → DE/RU never persisted across reloads) */
    if(s.sidebarStyle) window.imSidebarStyle=s.sidebarStyle;
    if(s.aiModel&&typeof s.aiModel==='object') window.imAiModel=s.aiModel;   /* (#R722) developer model pick. Restored AND saved here: saveSettings() rebuilds the record from these globals, so a key written straight to localStorage is dropped by the next save. It rides in intmap_settings, so user_prefs carries it across devices. It grants nothing — ai-proxy re-decides from the account id. */
    if(s.labelLang) window.imLabelLang=s.labelLang;
    if(s.mapColor) window.imMapColor=s.mapColor;   if(s.dockPanels==='on'||s.dockPanels==='off') window.imDockPanels=s.dockPanels;   /* (#R238) */
    /* ⚠ (#R296) A SAVED 'classic' NO LONGER WINS, because there is no classic panel to win with. #R155
       made an explicit choice outlive the right-hand default; this round removed the thing that was
       chosen, so the saved value is dropped on load rather than migrated — a reader who had picked
       'classic' gets the sidebar, which is now the only layer panel there is. */
    if(s.showRank==='on'||s.showRank==='off') window.imShowRank=s.showRank;   /* (#R137) Countries rank numbers (default off) */
    if(s.ticker==='on'||s.ticker==='off') window.imTicker=s.ticker;   /* (#R63) */
    if(s.atlasDisplay==='tab'||s.atlasDisplay==='float') window.imAtlasDisplay=s.atlasDisplay; if(window.imAtlasDisplay==='float') _applyAtlasDisplay();   /* (ui-feedback-nov17) */
    if(Array.isArray(s.newsCountries)) window.imNewsCountries=s.newsCountries;
    if(Array.isArray(s.newsSources)) window.imNewsSources=s.newsSources;   /* (#R207) */
    if(Array.isArray(s.layerFavs)) window.imLayerFavs=s.layerFavs;
    /* Sliders are a percent of the default, and the default was re-based (navVer 2: the owner's tuned 170/170/110
       became 100). A value saved before that was a percent of the OLD raw scale. 1 was the old default, which
       is what an untouched slider saved, so it follows the new default; any other value was a deliberate choice
       and keeps its raw feel (value / base, to the slider's 5% step). */
    const _nb=NAV_BASE, _nv=(v,b)=>(s.navVer>=2||v===1)?v:Math.round(v/b*20)/20;
    if(s.navZoom) window.imNavZoomSens=_nv(+s.navZoom||1,_nb.zoom);   /* (#R20) nav sensitivity */
    if(s.navPan)  window.imNavPanSens=_nv(+s.navPan||1,_nb.pan);
    if(s.navInertia!=null) window.imNavInertia=_nv(+s.navInertia,_nb.inertia);   /* (#R23) inertia (0..1.5); 0 allowed */
    try{ window._applyNavSens&&window._applyNavSens(); }catch(_){}
    applySidebarStyle();   try{ applyDockMode(); }catch(_){}   /* (#R238) a saved dock comes back with its tab and its panels; LAST because it re-parents live DOM */
  }
  function saveSettings(){
    try{ localStorage.setItem('intmap_settings',JSON.stringify({
      theme:userTheme, tz:userTZ, units:unitMode, lang:currentLang, accent:(window.imAccent||'default'),   /* (#R114) accent colour */
      sidebarStyle:window.imSidebarStyle, labelLang:window.imLabelLang, mapColor:window.imMapColor, dockPanels:window.imDockPanels, /* (#R296) layerPanel / layerPanelSet are no longer saved — the setting is gone */ ticker:window.imTicker, showRank:window.imShowRank, atlasDisplay:(window.imAtlasDisplay||'tab'),
      newsCountries:window.imNewsCountries, newsSources:window.imNewsSources, layerFavs:window.imLayerFavs,
      navVer:2, navZoom:window.imNavZoomSens||1, navPan:window.imNavPanSens||1, navInertia:(window.imNavInertia==null?1:window.imNavInertia), aiModel:(window.imAiModel||null)   /* (#R722) developer model pick — see loadSettings */
    })); }catch(_){}
    try{ window._syncPrefsUp&&window._syncPrefsUp(); }catch(_){}   /* (#R20) mirror to the account when logged in */
  }
  window.imSaveSettings=saveSettings;
  /* (#R299) moved to js/sidebar-style.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. It carries the frosted mode's
     camera inset with it; the note that explains why frosted needs one and solid does not is in that file. */
  /* ⚠ (#R167's DEAD-ZONE RULE, caught by tests/module-split-checks.test.mjs (#R167) #5 the moment this moved) js/mobile-ui.js binds
     `applySidebarStyle` AT FACTORY TIME, so the name has to be a HOISTED declaration — a `const`
     assigned here would have been `undefined` for every factory that ran above this line. The body
     is in the module; the name stays a function. */
  function applySidebarStyle(animate){ return _sidebarStyle(animate); }
  const _sidebarStyle = makeSidebarStyle({ GE, isMobile });

  /* (#R167) moved to js/mobile-ui.js — see Architecture.md §3.1. */
  layoutReflow(IM_HOST);

  /* (#R200) moved to js/layer-favs.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  _IM_LFAVS = makeLayerFavs(IM_HOST, { escapeHtml, i18n, saveSettings, t });

  /* ---------- Data sources & attribution modal (#37) ---------- */  /* (#R162) the list moved to js/reference-data.js — see Architecture.md "File layout". */
  const DATA_SOURCES=IntMapRefData.dataSources;
  /* (#R246) the descriptions are `sourceUse` in js/locales/pages.<code>.js, lazily fetched, and the lookup
     lives with the registry (js/reference-data.js `useText`/`ensureDocs`) — one implementation, not a copy. */
  function openSourcesModal(){
    const m=document.getElementById('sources-modal'); if(!m) return;
    document.getElementById('sources-title').textContent=t('srcModalTitle'); document.getElementById('sources-sub').textContent=t('srcModalSub');
    const use=(s)=>IntMapRefData.useText(s.n,currentLang);
    let note=()=>'', rec=()=>''; const paint=()=>{ document.getElementById('sources-body').innerHTML=DATA_SOURCES.map(s=>{ const n=note(s.u), r=rec(s.u); return `<div class="src-item"><b>${escapeHtml(s.n)}</b> — <span class="src-use">${escapeHtml(use(s))}</span>${n?`<br><span class="src-down" style="color:var(--widget-warning);font-size:12px;">${escapeHtml(n)}</span>`:''}${r?`<br><span class="src-rec" style="color:var(--text-muted);font-size:12px;">${escapeHtml(r)}</span>`:''}<br><a href="${escapeHtml(window.IntMapSafe.url(s.u))}" target="_blank" rel="noopener">${escapeHtml(s.u)}</a></div>`; }).join(''); };
    paint(); m.style.display='flex'; import('./service-status.js').then(S=>S.loadStatus().then(b=>{ if(S.usable(b)){ note=(u)=>S.sourceNote(b,u,currentLang); rec=(u)=>S.sourceRecord(b,u,currentLang); paint(); } })).catch(()=>{});   /* (shell-experience) a credit whose supplier did not answer last night's check says so (js/service-status.js sourceNote) */
    IntMapRefData.ensureDocs(currentLang,paint); }
  { window.imOpenSources=openSourcesModal;   /* (#R215) Settings offers the PAGE, not a lesser in-app copy beside it (see index.html) — the dialog is kept reachable by name rather than deleted, so its markup and its ~90-entry renderer are not dead code */
    const x=document.getElementById('sources-close-x'); if(x) x.onclick=()=>{ document.getElementById('sources-modal').style.display='none'; };
    const m=document.getElementById('sources-modal'); if(m){ m.addEventListener('click',e=>{ if(e.target===m) m.style.display='none'; }); window.IntMapDialog.adopt(m,{ panel:m.querySelector('.modal-content'), labelledby:'sources-title' }); } }   /* (#R218) folded onto one line: tests/shell-app-body-modules-checks.test.mjs #R200 ⑤ ratchets this file and the Sources dialog's language fetch cost it two */

  /* (#R207) BOTH news pickers (by-country #29, by-outlet new) live in js/news-sources.js — one
     feature, one nc-dd shape, and instruction 13 says new work leaves the core. Thin names only here. */
  newsSources(hostSlice(IM_HOST, ['globalData', 'lang']),{ NEWS_COUNTRY_FEEDS });
  const NS=()=>window.IntMapNewsSources;
  const renderNewsCountryChecks=()=>{ try{ NS().renderCountries(); }catch(_){} };
  const updateNewsCountryLabel=()=>{ try{ NS().syncCountryLabel(); }catch(_){} };
  const renderNewsSourceChecks=()=>{ try{ NS().render(); }catch(_){} };
  const updateNewsSourceLabel=()=>{ try{ NS().syncLabel(); }catch(_){} };

  /* ---------- Wire the new Settings controls (open → fill; each control commits itself — commitSetting below) ---------- */
  { const open=document.getElementById('btn-open-settings');
    if(open) open.addEventListener('click',()=>{
      const v=(id)=>document.getElementById(id);
      if(v('setting-sidebar-style')) v('setting-sidebar-style').value=window.imSidebarStyle;
      if(v('setting-label-lang'))    v('setting-label-lang').value=window.imLabelLang;
      if(v('setting-map-color'))     v('setting-map-color').value=window.imMapColor;   if(v('setting-dock-panels')) v('setting-dock-panels').value=(window.imDockPanels||'off');   /* (#R238) */
      if(v('setting-showrank'))      v('setting-showrank').value=(window.imShowRank||'on');   /* (#R139) default ON */
      if(v('setting-ticker'))        v('setting-ticker').value=(window.imTicker||'off');
      if(v('setting-atlas-display')) v('setting-atlas-display').value=(window.imAtlasDisplay||'tab');   /* (ui-feedback-nov17) */
      try{ window._populateTickerSyms&&window._populateTickerSyms(); }catch(_){}   /* (#R102) ticker symbol/item picker */
      /* (#R207) the ticker's item picker follows the SELECT (`_populateTickerSyms` reads it — js/i18n-late.js), so
         On/Off shows and hides it the moment it is chosen. */
      try{ const ts=v('setting-ticker'); if(ts&&!ts.__imTickVis){ ts.__imTickVis=true;
        ts.addEventListener('change',()=>{ try{ window._populateTickerSyms&&window._populateTickerSyms(); }catch(_){} }); } }catch(_){}
      try{ window._syncAccentPicker&&window._syncAccentPicker(); }catch(_){}   /* (#R114) reflect the committed accent */
      renderNewsCountryChecks();
      try{ renderNewsSourceChecks(); }catch(_){}   /* (#R207) rebuilt on every open — the feed it lists changes */
    });
  }
  /* ══ (desktop-one-entry) EACH SETTINGS CONTROL COMMITS ITSELF — the step that used to wait for «Apply» ═════════════
     One delegated listener on the dialog: a `change` (or a slider's `input`) runs that control's own step and nothing
     else, so a value Atlas or a shortcut set while the dialog was open is never written back from a stale field.
     Controls that already commit on their own (language, ticker items, keyboard, map reading, usage counts, the
     accent, the AIS key — js/data-layers.js) have no step here. */
  let _newsSig=null, _newsT=0, _reflectT=0, _reflectFull=false, _navT=0;
  /* which feeds the news fetch asks for: the language scope and, when it is «multi», the languages, and the
     national outlets. A refetch runs only when this moved since the last fetch (or since the dialog opened). */
  function _newsFeedSig(){ return JSON.stringify([newsLangMode,newsLangMode==='multi'?newsLangs:[],(window.imNewsCountries||[]).slice().sort()]); }
  function _settingsOpened(){ if(!_newsT) _newsSig=_newsFeedSig(); }
  /* ⚠ A RUN OF TICKS FETCHES ONCE. Ticking three countries is three `change`s; each restarts the wait, and when the
     ticks stop the feed is fetched for where they ended — or not at all, if they ended where they started. */
  function _newsRefetchSoon(){ clearTimeout(_newsT); _newsT=setTimeout(()=>{ _newsT=0; const sig=_newsFeedSig(); if(sig===_newsSig) return; _newsSig=sig; globalData=[]; try{ fetchData(); }catch(_){} },700); }
  /* persist now; repaint once the burst is over. `full` re-runs updateI18n — the time-zone, unit and map-label
     dependent text it re-emits (#R8c) — and the rest only need the active tab redrawn. */
  function _reflectSettings(full){ saveSettings(); _reflectFull=_reflectFull||!!full; clearTimeout(_reflectT);
    _reflectT=setTimeout(()=>{ const f=_reflectFull; _reflectFull=false;
      if(f){ try{ updateI18n(); }catch(_){} } else { try{ renderUI(); }catch(_){} }
      try{ if(typeof renderCoordReadout==='function') renderCoordReadout(); }catch(_){} },120); }
  function commitSetting(e){ const el=e&&e.target; if(!el||!el.closest) return; const id=el.id||'', v=el.value;
    const _in=(sel)=>!!el.closest(sel);
    if(e.type==='input'&&!/^setting-(zoom-sens|pan-sens|inertia)$/.test(id)) return;   /* only the sliders commit while they move */
    switch(id){
      case 'setting-theme': userTheme=v; try{ applyTheme(); }catch(_){} return _reflectSettings(true);
      case 'setting-tz': userTZ=v; return _reflectSettings(true);
      case 'setting-units': unitMode=v; return _reflectSettings(true);
      case 'setting-temp-unit': window.imUnitTemp=v; try{ localStorage.setItem('intmap_temp_unit',v); }catch(_){} try{ bus.emit('intmap-units'); }catch(_){} return _reflectSettings(false);   /* (#R276) every legend that prints a temperature redraws from one event */
      case 'setting-ailocate': aiLocateMode=v; try{ localStorage.setItem('intmap_ai_locate',v); }catch(_){} return;
      case 'setting-zoom-sens': case 'setting-pan-sens': case 'setting-inertia': {   /* (#R20/#R23) read, apply live, persist once the hand stops */
        const g=(x)=>document.getElementById(x), zs=g('setting-zoom-sens'), ps=g('setting-pan-sens'), is=g('setting-inertia');
        if(zs) window.imNavZoomSens=Math.max(0.25,Math.min(3,(+zs.value||100)/100));
        if(ps) window.imNavPanSens=Math.max(0.25,Math.min(3,(+ps.value||100)/100));
        if(is) window.imNavInertia=Math.max(0,Math.min(1.5,(+is.value||0)/100));   /* (#R23) 0 → no inertia */
        try{ window._applyNavSens&&window._applyNavSens(); }catch(_){}
        clearTimeout(_navT); _navT=setTimeout(saveSettings,300); return; }
      /* (#R171) tilt ceiling + viewpoint altitude — each subsystem applies and persists itself */
      case 'setting-tilt-limit': try{ window.IntMapTilt&&window.IntMapTilt.set(v==='unlimited'); }catch(_){} return;
      case 'setting-eye-alt': try{ window.IntMapEyeAlt&&window.IntMapEyeAlt.set(v==='on'); }catch(_){} return;
      /* (#R180) THE ENGINE cannot take effect in place: a scene cannot move from one renderer to another once its
         sources, layers, markers and camera hooks exist. So it is stored and the page reloads — asked first, because
         that reload is the one consequence of this dialog the reader cannot undo by choosing again. */
      case 'setting-engine': { const ES=window.IntMapEngineSelect; if(!ES||v===ES.choice()) return;
        /* ⚠ ASKED IN THE APP, NOT THROUGH window.confirm(): a host that does not open native dialogs (the Claude
           desktop app's browser pane) answers «no» without showing anything, which left the select snapping back
           and the engine impossible to change there. js/ask-dialog.js is the one asker. */
        askInApp({ title:IntMapLang.t(currentLang,'Switch the map engine?','地図エンジンを切り替えますか？'),
                   body:IntMapLang.t(currentLang,'Switching the map engine reloads the page.','切り替えるとページを再読み込みします。'),
                   confirmLabel:IntMapLang.t(currentLang,'Switch and reload','切り替えて再読み込み') },()=>currentLang).then(r=>{
          if(r===null){ el.value=ES.choice(); return; }
          ES.set(v); try{ imToast(t('engineSwitching')); }catch(_){}
          setTimeout(()=>{ try{ location.reload(); }catch(_){} },700); });   /* only long enough for the toast to be read */
        return; }
      case 'setting-sidebar-style': window.imSidebarStyle=v; applySidebarStyle(); return _reflectSettings(false);
      case 'setting-label-lang': window.imLabelLang=v; try{ applyLabelLang(); }catch(_){} return _reflectSettings(true);
      case 'setting-map-color': window.imMapColor=v; try{ applyTheme(); }catch(_){} return _reflectSettings(false);   /* a Map-color change is applyTheme's */
      case 'setting-dock-panels': window.imDockPanels=v; try{ applyDockMode(); }catch(_){} return _reflectSettings(false);   /* (#R238) */
      case 'setting-showrank': window.imShowRank=v; try{ if(window._countriesActive&&window._countriesActive()&&typeof renderStats==='function') renderStats((typeof _countriesSearchVal==='function')?_countriesSearchVal():searchVal()); }catch(_){} return _reflectSettings(false);   /* (#R137) the rank column appears/disappears now */
      case 'setting-ticker': window.imTicker=v; try{ window.IntMapTicker&&window.IntMapTicker.apply(); }catch(_){} return _reflectSettings(false);
      case 'setting-atlas-display': window.imAtlasDisplay=(v==='float'?'float':'tab'); _applyAtlasDisplay(); saveSettings(); return;   /* (ui-feedback-nov17) js/atlas-float.js moves the panel itself; nothing else repaints */
      case 'setting-newslang': newsLangMode=v; try{ localStorage.setItem('intmap_news_lang',v); }catch(_){} try{ updateNewsLangLabel(); }catch(_){} return _newsRefetchSoon();
    }
    /* the news-language ticks persist themselves (renderNewsLangChecks); what follows from them is the fetch */
    if(_in('#newslang-multi')) return _newsRefetchSoon();
    /* (#R207) both news pickers commit in js/news-sources.js. The COUNTRY one changes which feeds are fetched; the
       OUTLET one is a view filter, so it repaints rather than refetching. */
    if(id==='setting-newscountry'||_in('#newscountry-multi')){ let ch=false; try{ ch=!!NS().commitCountries(); }catch(_){}
      if(ch){ try{ updateNewsCountryLabel(); }catch(_){} saveSettings(); _newsRefetchSoon(); } return; }
    if(id==='setting-newssource'||_in('#newssource-multi')){ let ch=false; try{ ch=!!NS().commit(); }catch(_){}
      if(ch){ try{ updateNewsSourceLabel(); }catch(_){} saveSettings();
        try{ newsFiltered=computeFilteredNews(); renderedCount=0; renderUI(); }catch(_){}
        try{ window._refreshNewsPins&&window._refreshNewsPins(); }catch(_){} } return; }
    if(_in('#sat-keys-list')){ try{ satSaveKeyInputs(); }catch(_){} return; }
    if(_in('#ai-settings-body')){ try{ aiSaveSettings(); }catch(_){} return; }
  }
  modal.addEventListener('change',commitSetting); modal.addEventListener('input',commitSetting);

  /* (#R298) the wrap rule (#R297) and its watchdog moved with the rest of the projection; the local
     name survives because the Settings commit above calls it and the global because it is a public
     one, and `watch()` registers the styledata/idle listeners from exactly the position they had. */
  const applyFlatPanSetting=PROJ.applyFlatPanSetting;
  window.applyFlatPanSetting=applyFlatPanSetting;
  PROJ.watch();

  /* ---------- Unified time slider → dated weather layers + community (#8) ---------- */
  window.applyGlobalDate=function(){
    const iso=newsDate?ymdISO(newsDate):null;
    try{ if(typeof window.setGlobalLayerDate==='function') window.setGlobalLayerDate(iso); }catch(_){}
    try{ if(typeof pushCommunityFeatures==='function') pushCommunityFeatures(); }catch(_){}
    try{ if(currentMode==='community' && typeof renderCommunity==='function') renderCommunity(); }catch(_){}
    /* update the slider gradient fill (#R101: min-aware — the slider is year-based and its min is the kernel's own floor `IntMapTime.min`, never a number written down here) */
    const sl=document.getElementById('ntl-slider'); if(sl){ const mn=+sl.min||0, mx=+sl.max||1; const pct=(mx>mn?((+sl.value-mn)/(mx-mn)*100):0); sl.style.setProperty('--ntl-fill',pct+'%'); }
  };
  /* (#R94) news + dated-raster + community core now runs on EVERY kernel change (the slider used to call it
     directly; the kernel keeps newsDate in lock-step first, so applyGlobalDate reads the fresh instant). */
  try{ IntMapTime.on(()=>{ try{ applyGlobalDate(); }catch(_){} }); }catch(_){}

  /* ============================================================================
   *  (#R94e) MADDISON PROJECT — authoritative HISTORICAL GDP & population back to 1850 (real GDP in constant
   *  2011 international dollars; Bolt & van Zanden 2020). World Bank annual series only start in 1960 and give
   *  no figure at all for dissolved states, so the deep past & the former states (Former USSR / Yugoslavia /
   *  Czechoslovakia are first-class Maddison entities) come from here. Bundled as data/maddison.json =
   *  { ISO3|SUN|YUG|CSK : { year : [gdpPerCapita2011intl, populationThousands] } }, lazy-loaded on first travel.
   *  ========================================================================== */
  /* (#R162) moved to js/history.js — see Architecture.md "File layout". */
  window.IntMapMaddison=maddison();

  /* (#R200) moved to js/time-countries.js — a real ES module (see the import at the top of this file), not a
     window.IntMapModules entry and not a line in src/main.js's ordered list. */
  makeTimeCountries(IM_HOST, { countryStats, loadCountryData, renderStats, searchVal });

  /* ============================================================================
   *  (#R94b) HISTORICAL / FORMER STATES — when the master clock is inside a former country's real lifespan,
   *  the Countries tab & country card show THAT state (Soviet Union, Yugoslavia, Serbia & Montenegro,
   *  Czechoslovakia …) with its historical flag, instead of the modern successors — faithful to the actual
   *  dissolution dates (e.g. Yugoslavia at 1991, Serbia & Montenegro at 2000, all-separate from 2007). Its
   *  figures are the REAL aggregate of the successor states' World Bank data for that year (populations & GDP
   *  summed; life-expectancy / fertility / internet population-weighted) — honest, no invented numbers. The
   *  period BORDERS come from the Historical-borders layer (aourednik) that the clock already drives. The
   *  table is data-driven, so more former states extend it trivially. ========================================= */
  /* (#R162) moved to js/history.js — see Architecture.md "File layout". */
  window.IntMapHistStates=histStates(countryStats);

  /* ============================================================================
   *  (#R94k) HISTORICAL COUNTRY IDENTITY — a modern country whose TERRITORY is roughly the same but whose
   *  NAME and FLAG were different in an earlier era (China: Qing→Republic of China→PRC; German Empire; Kingdom
   *  of Italy; Persia; Siam …). When the clock is in that era, the country keeps its own Maddison data but shows
   *  the historical name + flag. Multi-nation empires that HID several modern countries live in IntMapHistStates
   *  instead; this is only for single-country renamings. ============================================= */
  /* (#R162) moved to js/history.js — see Architecture.md "File layout". */
  window.IntMapHistId=histId(countryStats);

  /* (#R94) Köppen climate era follows the clock (uses the existing period rasters, no new assets). Only
     reloads the texture when the climate layer is actually on; otherwise just remembers the era. */
  try{ IntMapTime.on(e=>{
    const on=(()=>{ try{ const c=document.getElementById('dl-climate'); return !!(c&&c.checked); }catch(_){ return false; } })();
    const y=e.year; const era=e.isLive?'1991-2020':(y>=1991?'1991-2020':y>=1961?'1961-1990':y>=1931?'1931-1960':'1901-1930');
    if(window._koppenPeriod===era) return;
    if(on && typeof window.setKoppenPeriod==='function'){ window.setKoppenPeriod(era); }
    else { window._koppenPeriod=era; }
  }); }catch(_){}

  /* (#R94) Dated NASA rasters that Earth Replay used to reload (air-temp, NO₂, CO, active-fire, true-color,
     VIIRS) now follow the master clock centrally. sst/snow/aod/thermal/precip stay with setGlobalLayerDate
     (called from applyGlobalDate) so each dated layer is refreshed by exactly one subscriber. GIBS lags ~2 d,
     so the request date is clamped back to the freshest processed day. */
  try{ IntMapTime.on(e=>{ try{ const LD=window._imLayerDates; if(!LD) return;
    const maxIso=new Date(Date.now()-2*864e5).toISOString().slice(0,10);
    let d=e.isLive?maxIso:e.iso; if(d>maxIso) d=maxIso;
    ['no2','co','fire','truecolor','viirs'].forEach(k=>{ try{ const cb=document.getElementById('dl-'+k); if(cb&&cb.checked){ LD[k]=d; if(window.refreshDatedLayer&&GE().layers.has('lyr-'+k)&&GE().layers.getLayout('lyr-'+k,'visibility')==='visible') window.refreshDatedLayer(k); } }catch(_){} });
  }catch(_){} }); }catch(_){}

  /* ══ ⚠ (#R289) THE SUBSYSTEM THAT KEPT ITS OWN CLOCK ═══════════════════════════════════════
     「時間で変わるものは、IntMapの統一時間にすべて合わせること。（タイムマシンで変更された瞬間に）」
     Everything else here already subscribes — news, Countries, borders, the Köppen era, the dated
     NASA rasters, the day/night side, the sky — and #R288 brought the ECMWF forecast axis in, from
     inside js/wx-ecmwf.js. The live-satellite layer was the one left: SGP4 takes an instant and was
     being handed `new Date()`, so the one layer whose entire content is a function of time was the
     one layer the clock did not move.
     ⚠ 「変更された瞬間に」 IS THE REQUIREMENT — this runs on the broadcast, not on whatever redraws
     next. Re-propagating is arithmetic on elements already in hand, so there is nothing to debounce. */
  try{ IntMapTime.on(()=>{
    try{ if(window.IntMapSatellites&&window.IntMapSatellites.refresh) window.IntMapSatellites.refresh(); }catch(_){}
  }); }catch(_){}

  /* ============================================================================
   *  PROJECTION VIEWER (#16 flat-map projections, #17 azimuthal-equidistant on a pin)
   *  MapLibre GL renders ONLY mercator + globe, so true equal-area / compromise /
   *  azimuthal projections can't come from the basemap. This draws them on a 2D
   *  canvas from real Natural-Earth country geometry + a graticule. Self-contained:
   *  own DOM, CSS, projection math and input handling.
   *  ========================================================================== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  projView(IM_HOST);

  /* ---------- Animated wind layer (#9) ---------- */
  /* REAL global 10 m wind field from Open-Meteo (GFS), no key, CORS-enabled (Access-Control-Allow-
     Origin:* — works from file:// too). The previous version advected particles in SCREEN space using a
     single center-based px/degree, which is badly wrong everywhere except the center on the globe (the
     projection curves and the bearing rotates north away from "up") — that is why it looked like
     nonsense. This version keeps every particle as a true GEOGRAPHIC coordinate (lng/lat), advects it
     through the wind field in degrees, and PROJECTS it with the live map each frame — so the flow is
     correct under any projection/zoom/rotation and pans & zooms locked to the map ("座標ベース"). */
  /* (#R166) moved to js/weather.js — see Architecture.md §3.1. */
  wind(IM_HOST);

  /* ===================== Freehand DRAW / trace tool (#R7) =====================
     Click (or tap) once to start, move the cursor to trace a freehand curve in real time, click again
     to finish — no repeated clicking. Shows live geodesic LENGTH and, where the trajectory crosses
     itself, the total spherical AREA of the enclosed loops.
       • Length is measured along the displayed (smoothed) polyline → a "resolution / smoothing" slider
         thins the points (Douglas–Peucker) so the line simplifies and the length shrinks live.
       • Area is ALWAYS computed from the full-resolution RAW trajectory and pinned, so moving the
         smoothing slider never changes the area number — only the line's look & length change.
       • Distance = great-circle (turf), area = spherical-excess polygon (ringArea) → correct at any
         latitude, antimeridian/pole-safe like the other tools. ============================= */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  drawTool(IM_HOST);

  /* (#R167) moved to js/dash-extended.js — see Architecture.md §3.1. */
  dashExtended(IM_HOST);

  /* ===== (#R9b/#40/#41/#42/#14) Earth, sky & airspace: major dams, active volcanoes, NOAA aurora
     forecast (live), and approximate Air-Defense Identification Zones. Self-contained, additive. ===== */
  /* (#R166) moved to js/layer-packs.js — see Architecture.md §3.1. */
  earthSky(IM_HOST);

  /* ===== (#R11) Land cover & earth science: ESA WorldCover 2021 (WMTS raster), RESOLVE/WWF Ecoregions
     2017 (self-hosted GeoJSON), and tectonic plates (real polygons + boundaries). Self-contained. ===== */
  /* (#R166) moved to js/layer-packs.js — see Architecture.md §3.1. */
  landCover(IM_HOST);

  /* ===== (#R19) Beta layers — Ukraine frontline (LIVE, DeepState API) · 3D city buildings
     (OpenFreeMap vector building footprints, fill-extrusion) · Historical borders time slider
     (aourednik/historical-basemaps, 1815→2010 — ≥100 years back as requested).
     All three rows are swept into "Others (beta)" by reorganizeLayerPanel. Each registers an
     opacity legend via _registerLayerOpacity. Everything lazy-loads on first toggle. ===== */
  /* (#R164) moved to js/beta-overlays.js — see Architecture.md §3.1. */
  betaOverlays(IM_HOST);

  /* ===== (#R21) Beta layer pack 2 — Data centers & AI infra · World railways by gauge · Pharma &
     health (factory hubs + life-expectancy choropleth) · Corruption indicator (World Bank WGI,
     live) · Globe tour (slow auto-rotation). All rows land in "Others (beta)" via the
     reorganize sweep; data is lazy-loaded on first toggle and exposed through
     window.IntMapBeta2.load(key,cb) so the Compare view reuses the same FeatureCollections. ===== */
  /* (#R166) moved to js/layer-packs.js — see Architecture.md §3.1. (#R254) js/datacenters.js owns the data-center row's layer; (#R311) it is now the eleventh ON-DEMAND module, so the call that used to stand here is js/lazy-modules.js's mount and it runs when `dcToggle` (or Compare's `load('dc')`) asks for it. */
  betaPack2(IM_HOST);

  /* ===== (#R243) 「それまでのアメリカ大統領選挙の結果をすべて見れるレイヤーを作れ。」 — all sixty
     elections 1789–2024, states coloured by who took their electoral votes, with the year picker
     and the electoral-vote / popular-vote bar chart in the layer's own legend. See
     js/us-elections.js and scripts/build-us-elections.mjs. ===== */
  usElections(hostSlice(IM_HOST, ['canDraw', 'escapeHtml', 'imToast', 'lang'])); warFronts(hostSlice(IM_HOST, ['imToast', 'lang'])); netHealth(hostSlice(IM_HOST, ['imToast', 'lang'])); elections(hostSlice(IM_HOST, ['canDraw', 'escapeHtml', 'imToast', 'lang'])); newsPulse(hostSlice(IM_HOST, ['imToast', 'lang']));   /* (#R588) …and the national-elections layer (js/elections.js, docs/ELECTIONS.md) — ON THIS LINE for the shell-line budget tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795 measures. (#R349) the two world wars' Layers row is here for the same reason; the layer it fetches (js/war-layer.js) is lazy */

  /* ===== (#R22) Religion & language distribution — categorical country choropleths (beta). Each
     country is shaded by its DOMINANT religion / PRIMARY official language (well-established facts;
     ISO-3 keyed; countries without an entry stay neutral gray — real data, nothing fabricated). ===== */
  /* (#R166) moved to js/layer-packs.js — see Architecture.md §3.1. */
  religionLang(IM_HOST);

  /* (#R21) Flag rendering that works on PCs: Windows has no color-emoji flags (a 🇩🇪 renders as the
     letters "DE"), so every flag display goes through this helper — it derives the ISO-2 code from the
     flag emoji's regional-indicator pair and serves a flagcdn.com PNG, with the emoji as alt/fallback. */
  window.imFlagISO2=function(fl){ try{ const cps=[...String(fl||'')].map(c=>c.codePointAt(0)).filter(c=>c>=0x1F1E6&&c<=0x1F1FF);
    if(cps.length===2) return String.fromCharCode(cps[0]-0x1F1E6+65,cps[1]-0x1F1E6+65).toLowerCase(); }catch(_){} return null; };
  /* the flag value is the country record's `flag` — an emoji, or the inline-SVG image of a former state: it reaches the
     markup through IntMapSafe.flag (the one place that tells the two apart) and the alt as an escaped value */
  window.imFlagHTML=function(fl,h){ const html=window.IntMapSafe.markup, c=window.imFlagISO2(fl); h=h||20;
    if(!c) return html`<span>${fl?window.IntMapSafe.trusted(window.IntMapSafe.flag(fl)):icon('flag')}</span>`;
    return html`<img src="https://flagcdn.com/h${h<=24?'24':h<=40?'40':'80'}/${c}.png" alt="${fl||''}" style="height:${h}px;border-radius:3px;vertical-align:-3px;box-shadow:0 0 0 1px rgba(128,128,128,0.25);" loading="lazy">`; };

  /* ===== (#R19) Apple-style SIDEBAR widgets — shown ONLY in the no-tab-selected blank state.
     Per the spec: default = NONE; the user adds widgets from a gallery ("+"), iOS-widget look
     (rounded glass cards, 2-col grid), removable (hover/tap ×), prefs persist. Data: clock (user TZ),
     weather (Open-Meteo @ map center), FX (open.er-api.com), markets (CoinGecko — keyless+CORS;
     stock APIs are key-walled/CORS-blocked, so markets = crypto majors, honestly labeled). ===== */
  /* (#R164) moved to js/widgets.js — see Architecture.md §3.1. */
  widgets(IM_HOST);

  /* (#R167) moved to js/map-extras.js — see Architecture.md §3.1. */
  annotations(IM_HOST);
  /* Densify a click-path into a great-circle polyline so the saved annotation matches the drawn arc. */
  function _gcDensify(pts){ if(!hasTurf()||pts.length<2) return pts.slice(); const out=[pts[0].slice()];
    for(let i=1;i<pts.length;i++){ try{ const gc=turf.greatCircle(turf.point(pts[i-1]),turf.point(pts[i]),{npoints:24}); const g=gc.geometry;
      if(g.type==='LineString') out.push(...g.coordinates.slice(1)); else g.coordinates.forEach(seg=>out.push(...seg)); }catch(_){ out.push(pts[i].slice()); } }
    return out; }
  window._finalizeMeasurement=function(){
    try{
      if(toolMode==='measure' && measurePoints.length>=2){ const v=hasTurf()?distHTML(totalDistance(measurePoints)):''; window.IntMapAnnotations.add({type:'LineString',coordinates:_gcDensify(measurePoints)},{color:'#0a84ff',name:(IntMapLang.t(currentLang,'Measured line','計測線','Messlinie','Измеренная линия','Línea medida')),value:v}); }
      else if(toolMode==='area' && measurePoints.length>=3){ const v=hasTurf()?areaHTML(ringArea(measurePoints)):''; window.IntMapAnnotations.add({type:'Polygon',coordinates:[_gcDensify([...measurePoints,measurePoints[0]])]},{color:'#34c759',op:0.18,name:(IntMapLang.t(currentLang,'Measured area','計測範囲','Gemessene Fläche','Измеренная площадь','Área medida')),value:v}); }
      else if(toolMode==='radius' && radiusItems.length){ radiusItems.forEach(c=>{ try{ const v=hasTurf()?(distHTML(c.radiusKm)+' ('+areaHTML(Math.PI*c.radiusKm*c.radiusKm)+')'):''; diskFillPolys(c.center,c.radiusKm,c.radiusKm>3000?200:140).forEach(poly=>{ const g=poly.geometry||poly; window.IntMapAnnotations.add(g,{color:c.color,op:c.opacity,name:(IntMapLang.t(currentLang,'Radius ','半径 ','Radius ','Радиус ','Radio '))+c.radiusKm+' km',value:v}); }); }catch(_){} }); }
      else return;
      exitTool();
    }catch(_){}
  };

  /* (#R169) moved verbatim to js/elevation-profile.js — see Architecture.md §3.1. */
  /* (#R154) reusable core — profile ANY [lng,lat][] path (≥2 pts). Extracted from _elevationProfile so the freehand
     Draw tool can reach it too ("DrawでもElevation profileを使えるように"). Same densify → sample → DEM → chart pipeline. */
  window._profileFromCoords=function(pts){
    if(!hasTurf() || !pts || pts.length<2) return null;
    let line; try{ line=turf.lineString(_gcDensify(pts)); }catch(_){ return null; }
    let len; try{ len=turf.length(line,{units:'kilometers'}); }catch(_){ len=0; }
    if(!(len>0)) return null;
    /* High resolution: ~1 sample / 1.5 km, 60–240 samples (DEM tiles are cached so many samples share fetches). */
    const N=Math.min(240, Math.max(60, Math.round(len/1.5)));
    const samples=[], dist=[];
    for(let i=0;i<N;i++){ const d=len*i/(N-1); let pt=null; try{ pt=turf.along(line,d,{units:'kilometers'}).geometry.coordinates; }catch(_){} if(pt){ samples.push(pt); dist.push(d); } }
    if(samples.length<2) return null;
    return _openProfilePanel(samples,dist);   /* (atlas-capability-inputs) → Promise<{samples,dist,els}|null> */
  };
  window._elevationProfile=function(){
    if(toolMode!=='measure' && toolMode!=='area') return;
    const pts = (toolMode==='area')?[...measurePoints,measurePoints[0]]:measurePoints;
    window._profileFromCoords(pts);
  };
  /* (#R169) moved verbatim to js/elevation-profile.js — see Architecture.md §3.1. */

  /* ===== (#R9b/#53) Country isolation — show only the selected country; mask the rest with the globe-style
     background. A floating "Exit isolation" pill restores the full map. ===== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  isolate(IM_HOST);

  /* (#R167) moved to js/map-extras.js — see Architecture.md §3.1. */
  layerHoverPopup(IM_HOST);

  /* ===== (#R62) COUNTRY COMPARISON — rebuilt from the ground up ("根本的な部分から作り変えて"): up to FIVE
     countries side by side, ~20 indicators (multi-select), SOURCE switching (World Bank ⇄ IMF WEO for the
     economic series — different institutions report different GDP figures), latest values table + overlaid
     multi-country time-series charts with a shared crosshair, fully wired into Atlas (compareStats action).
     Desktop = wide modal; mobile = the same modal compacted (smaller charts, scrollable columns). ===== */
  /* (#R163) moved to js/stats-compare.js — see Architecture.md §3.1. (#R311) …and fetched on demand: 113 kB of
     comparison UI for a session that never opens it. Its doors — the Countries tray's two compare calls above, the
     country card's Compare item (js/countries-ui.js), `compare.open` (js/session-tabs.js) and Atlas's compareStats
     — all await it; the factory call is the loader's mount. */

  /* ===== (#R11) Line-of-sight / radar-shadow viewshed. Place a "radar site", set antenna height + range,
     and the terrain DEM is cast in 96 rays (earth-curvature-corrected) → terrain-blocked dead zones are
     filled red, the visible coverage outlined green. Uses the same cached terrarium DEM as the readout. ===== */
  /* (#R166) moved to js/map-tools.js, then (#R176) to js/viewshed.js — see Architecture.md §3.1.
     ===== (#R176) The three simulators the round was asked for. Each is self-contained in its own file
     and reached from the map's right-click menu and from Atlas (never from the Measure menu).
     (#R192) 「波の伝播のわかるアニメーション津波シミュレーター」 — linear long waves over the real sea
     floor, offered by the seismic panel when the event screens as tsunamigenic; it is fetched WITH
     seismic (js/lazy-modules.js ALSO) because that is what hands it an event.
     ⚠ (#R209) los / terrainWater / seismic / tsunami are no longer instantiated here — 162 kB of
     minified source that a session which never right-clicks the map never downloads. The four are
     fetched by js/lazy-modules.js from the context-menu items and from Atlas. */
  insolation(IM_HOST);     /* terrain shade + the year, driven by the Sun panel */

  /* ===== (#R12 / #57) Maritime routing & pathfinding engine — click two SEA points → an A* route that
     avoids land, follows open water (a near-coast cost penalty keeps it off the 0 m coastline, per
     international-navigation common sense), honours user no-go zones, and offers a pure-shortest-distance
     (great-circle) mode. Land is rasterised ONCE from countryGeo into an equirectangular mask (fast pixel
     test); A* runs on that grid; the staircase path is string-pulled along clear-sea sightlines (faithful,
     not an invented curve). Canals (Suez/Panama) are land in the mask → not auto-traversed (documented). ===== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  seaRoute(IM_HOST);

  /* ===== (#R12 / #20,#21) ECMWF (Open-Meteo data_spatial) weather suite — the official Open-Meteo
     weather-map-layer SDK decodes the ECMWF IFS .om tiles through a MapLibre `om://` protocol and applies
     Windy-style color scales per variable. We lazy-load the UMD build, register the protocol once, and
     add each variable as a raster (or vector contours for isobars) BETWEEN the basemap and the labels via
     beforeId. Hourly time selection comes from latest.json's valid_times; the active valid-time is shown.
     Everything is guarded — if the SDK/endpoint fails, the rest of the app is unaffected. Per-layer
     toggle + opacity. ===== */
  /* (#R166) moved to js/weather.js — see Architecture.md §3.1. */
  weatherEC(IM_HOST);

  /* ===== (#R12 / compare) Compare-mode window — a resizable / minimisable / draggable floating window
     holding a SECOND MapLibre instance with its own basemap, projection and data layers, so two states
     can be viewed side by side (the whole point of "compare"). It mirrors the main map's controls (view +
     layers) minus the sidebar, and can optionally lock its camera to the main map. Independent layer state
     is intentional. (Full parity with every main-map tool isn't cloned — the app is single-instance — but
     the core comparison surface is here and behaves like the main map.) ===== */
  /* (#R20) Compare REBUILT to the requested spec:
     · NO Flat/Globe selector — the compare projection auto-follows the MAIN map in every mode.
     · THREE exclusive modes ("二択なものです…三択にして"): SYNC / FREE (independent) / X-RAY.
       - SYNC: bidirectional ("メインとサブ、どちらの地図を動かしても同期") and the compare window
         shows, at its center, the geography under the CENTROID OF THE UNCOVERED MAIN-MAP AREA
         ("compare viewに隠れていない領域の中心を、compare viewの中心とする").
       - FREE: fully independent camera, no interference with the main map.
       - X-RAY: the R18 pixel-registered clip-path lens.
     · Map/Satellite buttons now RETRY until the style is ready (the "押しても地図が変わらない" bug
       was a click landing before cmap load → setVis silently no-oped with no retry).
     · A "Layers ▾" pulldown with EVERY portable layer (Köppen, land cover, ecoregions, plates,
       hillshade, night lights, snow, aerosol, SST, temperature, precipitation, thermal, population
       grid, Ukraine frontline, volcanoes). Country choropleths are main-map feature-state layers and
       are not cloned (documented in DEV-NOTES).
     · Resizable from ALL FOUR corners ("四隅でできるように"). */
  /* (#R163) moved to js/compare.js — see Architecture.md §3.1. */
  window.IntMapCompare=compare(IM_HOST);

  /* ===== (#R20) LAYER PRESETS — save the current layer set (selection + opacities) under a name and
     re-apply it in one tap ("レイヤーを自分の好きな設定や透明度、複数選択…で保存できる機能").
     Lives in Layers → Tools; persists locally + (when logged in) in the account prefs blob. ===== */
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  layerPresets(IM_HOST);

  /* ===== (#R20) ACCOUNT PREFS SYNC — a logged-in user's settings / layer favorites / widget board /
     layer presets live in Supabase `user_prefs` (supabase_user_prefs.sql, own-row RLS) so they follow
     the account across devices ("ユーザーが設定できるものなどは、アカウント登録者では保持して"). ===== */
  (function(){
    let upT=null, applying=false;
    function collect(){ const d={};
      try{ d.settings=JSON.parse(localStorage.getItem('intmap_settings')||'{}'); }catch(_){ d.settings={}; }
      /* ⚠⚠⚠ (#R296) 「消したはずのウィジェットが勝手に復元して出現するのを辞めろ」 — MEASURED: one key.
         #R292 moved the board to `intmap_widgets4` and left v3 as a migration SOURCE the new store
         never writes again; this line still read v3, so the account held the pre-migration board,
         frozen, and `_syncPrefsDown` fed it back through `_setActive` — which REPLACES the board.
         Every deleted card returned on the next sign-in, on every device. ⚠ And `_payload()` (the
         v4 record #R292 published for this round trip) was never called, so stacks came back as
         loose cards. ⚠ `[]` must survive too: an empty board is a board (js/widget-store.js). */
      try{ const W=window.IntMapWidgets2;
        if(W&&W._active){ d.widgets=W._active(); if(W._payload) d.widgets4=W._payload(); }
        else { const v4=JSON.parse(localStorage.getItem('intmap_widgets4')||'null');
          d.widgets=(v4&&Array.isArray(v4.items))?v4.items.map(function(x){ return {u:x.i,t:x.d,cfg:x.c||{}}; })
            :JSON.parse(localStorage.getItem('intmap_widgets3')||'[]');
          if(v4) d.widgets4=v4; }
      }catch(_){ d.widgets=[]; }
      try{ d.presets=JSON.parse(localStorage.getItem('intmap_layer_presets')||'[]'); }catch(_){ d.presets=[]; }
      try{ d.tempUnit=localStorage.getItem('intmap_temp_unit')||null; }catch(_){}
      try{ d.newsLang=localStorage.getItem('intmap_news_lang')||null; d.newsLangs=JSON.parse(localStorage.getItem('intmap_news_langs')||'null'); }catch(_){}
      try{ d.aiLocate=localStorage.getItem('intmap_ai_locate')||null; }catch(_){}
      /* (#R32b) Avatar (emoji + cropped image) now syncs with the account so it follows across devices and
         never silently reverts to the default ("デバイス間で共有されておらず…デフォルトに戻ってしまう"). */
      try{ d.avatar=localStorage.getItem('intmap_avatar')||null; d.avatarImg=localStorage.getItem('intmap_avatar_img')||null; }catch(_){}
      return d; }
    window._syncPrefsUp=function(){ if(applying) return; clearTimeout(upT);
      upT=setTimeout(async ()=>{ try{
        if(typeof DB==='undefined'||!DB||typeof currentUser==='undefined'||!currentUser) return;
        await DB.from('user_prefs').upsert({ user_id:currentUser.id, data:collect(), updated_at:new Date().toISOString() });
      }catch(_){} },1500); };
    window._syncPrefsDown=async function(){ try{
      if(typeof DB==='undefined'||!DB||typeof currentUser==='undefined'||!currentUser) return;
      const {data,error}=await DB.from('user_prefs').select('data').eq('user_id',currentUser.id).maybeSingle();
      if(error||!data||!data.data){ window._syncPrefsUp(); return; }   /* nothing stored yet → seed from this device */
      const d=data.data; applying=true;
      try{
        if(d.settings&&typeof d.settings==='object'){ localStorage.setItem('intmap_settings',JSON.stringify(d.settings)); try{ loadSettings(); }catch(_){} }
        if(d.tempUnit){ localStorage.setItem('intmap_temp_unit',d.tempUnit); window.imUnitTemp=d.tempUnit; }
        if(d.newsLang) localStorage.setItem('intmap_news_lang',d.newsLang);
        if(Array.isArray(d.newsLangs)) localStorage.setItem('intmap_news_langs',JSON.stringify(d.newsLangs));
        if(d.aiLocate) localStorage.setItem('intmap_ai_locate',d.aiLocate);
        if(d.avatar){ localStorage.setItem('intmap_avatar',d.avatar); } if(d.avatarImg){ localStorage.setItem('intmap_avatar_img',d.avatarImg); } try{ if(d.avatar||d.avatarImg) updateAccountButton(); }catch(_){}
        if(Array.isArray(d.presets)&&window.IntMapPresets) window.IntMapPresets._set(d.presets);
        /* (#R296) …and the same trip back down, with the v4 record when the account has one. */
        if(Array.isArray(d.widgets)&&window.IntMapWidgets2&&window.IntMapWidgets2._setActive) window.IntMapWidgets2._setActive(d.widgets,(d.widgets4&&d.widgets4.v===4)?d.widgets4:null);
        try{ applyTheme(); }catch(_){} try{ updateI18n(); }catch(_){} try{ applySidebarStyle(); }catch(_){}
      }finally{ applying=false; }
    }catch(_){ applying=false; } };
  })();

  /* ===== (#R39) TWO-LAYER CORRELATION / SCATTER — pick any two NUMERIC, ABSOLUTE-SCALE country metrics
     ("数値があるかつ絶対尺度のレイヤーのみ") and see a scatter plot + correlation coefficient over every
     country that has both values. Opened from a button at the bottom of the Layers panel. ===== */
  /* (#R166) moved to js/analysis-panels.js — see Architecture.md §3.1. */
  correlate(IM_HOST);

  /* ===== (#R20) WORLD EVENTS ARCHIVE — the Information tab gains a Places | Events split
     ("既存カードをplaceとして中分類…eventとして新たな中分類を新設"). Events = curated key moments
     (wars, disasters, revolutions, assassinations, space, economic crises) searchable by TEXT
     (existing search box) and YEAR RANGE, each plotted on the map. ===== */
  /* (#R166) moved to js/analysis-panels.js — see Architecture.md §3.1. */
  worldEvents(IM_HOST);

  /* (#R22) The ACLED conflict-events card was retired from the News tab; its body sat behind an early
     `return` and never ran. Removed as dead code 2026-09-29 (dev-notes/2026-09-29-dead-code-removal.md). */

  /* ⚠ (#R296) `layerSearch` is gone — it filtered the classic dropdown, which no longer opens. */

  /* ===== (#R20) EDUCATION MODE — quizzes + learning cards built on the bundled country data
     ("世界地理…を学べるモード。クイズ、解説カード"). Entry: Layers → Tools → 🎓 Learn. Three quiz
     types: flag→country, capital→country, find-the-country-on-the-map (click; point-in-polygon). ===== */
  /* (#R166) moved to js/analysis-panels.js — see Architecture.md §3.1. */
  edu(IM_HOST);

    /* (#R498) …and the crosshair half, at the position its block occupied — see js/mobile-map-input.js */
  IM_MOBIN.crosshair();

  /* ===== (#R8c) Click a place LABEL → paint that place's area red + a popup with a copy button.
     Country labels fill the real country polygon (point-in-polygon over countryGeo); city/other labels
     drop a red highlight at the point. Non-destructive: layer-scoped handlers fire only on a label. ===== */
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  labelPopup(IM_HOST);

  /* ===== (#R9/#49) User GeoJSON upload — load any .geojson/.json from the Layers menu OR by dropping
     it on the map. Auto-styles fill/line/point, fits bounds, and each upload is removable. ===== */
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  geojsonUpload(IM_HOST);

  /* ===== (#R40) Comprehensive LIVE weather popup (right-click → "Weather here"). Open-Meteo forecast API
     (free, no key, CORS-enabled) → always-latest current conditions + a 5-day outlook. Self-contained;
     5-language; reuses fmtTemp for the unit setting. CSS is added via cssText with single quotes only (no
     back-tick in a CSS template-literal → no blank-site risk). ===== */
  /* (#R166) moved to js/weather.js — see Architecture.md §3.1. */
  weatherPanel(IM_HOST);

  /* ===== (#R8c) View bookmarks — the live map state (center, zoom, bearing, pitch, projection AND the
     set of active data layers) is mirrored into the URL hash, so the address bar is a shareable permalink
     and a reload restores the exact analysis view. "Copy link to this view" lives in the right-click menu. ===== */
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  viewHash(IM_HOST);

  /* ===== (#R42/#R42b) "Share this view" — a REAL, surfaced share PANEL ("今の状態をそのままURLで共有"). The
     permalink (IntMapBookmark / the address bar) encodes center/zoom/bearing/pitch, projection, satellite base,
     ALL active layers, the time-travel slider AND the compare state; R42b made the address bar itself a complete
     shareable link and restore() now reproduces it on a fresh open OR a same-tab paste (the hashchange fix), so
     "コピーしたリンクを開いてもそのままにならない" is resolved. This panel SURFACES the link with one-tap copy +
     the native share sheet + a list of exactly what travels in the URL. 5-language. CSS via cssText with single
     quotes only (no back-tick in CSS → no blank-site risk). ===== */
  /* (#R166) moved to js/map-ui.js — see Architecture.md §3.1. */
  share(IM_HOST);
  try{ const _sb=document.getElementById('btn-share'); if(_sb) _sb.onclick=()=>{ try{ window.IntMapShare.open(); }catch(_){} }; }catch(_){}
  /* (country-analysis-unify) 「Screenshot」 is the share panel's Image tab: one picture of the map, with its legends and every data credit burned in
     (js/map-recorder.js postcard). The PNG it used to save (js/screenshot.js) was #map-container alone, and the attribution row (#map-credit) sits OUTSIDE it — a picture of the map without the credits it owes. */
  /* (share-simple) …and it SAVES that picture at once rather than opening the panel on it (「どちらを押してもShare this viewウィンドウが開くのはきもい」):
     js/map-ui.js `IntMapShare.screenshot`. Choosing a shape or a caption is the share panel's «More options ▸ Image». */
  try{ const _ss=document.getElementById('btn-screenshot'); if(_ss) _ss.onclick=()=>{ try{ window.IntMapShare.screenshot(); }catch(_){} }; }catch(_){}

  /* ===== (#R42) "Atlas" — natural-language console (beta) ("自然言語版ターミナル"). Type a request in plain
     language and the AI turns it into a STRICT JSON action plan that this REAL dispatcher executes against the
     live map: toggle any data layer, fly to a place, switch projection/base map, open compare/weather/AI-brief,
     AND run genuine country-data analysis over countryStats — rank top/bottom N by a metric, rank by a ratio, or
     a regression-RESIDUAL "relate" (e.g. "map countries with low HDI relative to GDP per capita" = the most
     negative residual of HDI on log(GDP per-capita)) — highlighting the matched countries on the shared
     `countries` source and listing them. Not a facade: every action maps to existing engine code. 5-language.
     Launch: a small ⌨ toolbar button (beta), the right-click menu, or Ctrl/⌘+K. CSS via single-quoted cssText
     (no back-tick in CSS → no blank-site risk). ===== */
  /* ===== (#R53) Place-label OUTLINE — click any place-name label on the map and its REAL extent is drawn as a
     polygon (user request: "地名ラベルをクリックしたら、その地域の範囲がポリゴンで表示されるように"). Also exposed as
     window.IntMapOutline.show(name, ctx) so Atlas can outline any place. Click-point disambiguation picks the match
     nearest the label (so the "Paris" label near France → France's Paris, not Paris TX). CSS via single-quoted
     cssText (no back-tick → no blank-site risk). 5-language. ===== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  outline(IM_HOST);
  /* ===== (#R122) MOVE / TRUE-SIZE — drag any outlined place (country or sub-national/region) to a new location. In
     Mercator, projected size distorts with latitude, so as the shape is dragged its vertices rescale by
     cos(lat0)/cos(latNew) to keep its REAL area constant ("メルカトルでは面積一定になるように") — the classic
     "true size of…" comparison. Painted in its own source so it never disturbs the layer state. ===== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  moveShape(IM_HOST);
  /* ===== (#R83) ROAD ROUTING ("Atlasで経路機能を…（Google Map）のような") — real turn-by-turn directions from the
     public OSRM road network (car via router.project-osrm.org; foot/bike via routing.openstreetmap.de). Draws the
     route on the map with start/end pins and returns distance, duration and step-by-step guidance. Separate from
     the existing IntMapRoute (which is a maritime/sea A* route). ===== */
  /* (#R163) moved to js/routing.js — see Architecture.md §3.1. */
  window.IntMapRouting=routing(IM_HOST);
  /* (#R184) the analyses the directions panel runs on a computed route (window.IntMapRoutingOps):
     elevation from the DEM, border crossings from the country polygons, weather/earthquakes/news
     along the way, arrival times, where the alternatives differ, and routing on OSM's record of the
     network as it was in a chosen year. The panel reaches for it by name and simply offers nothing
     if it is absent, so this is an addition to routing rather than a change to it. */
  routingOps(IM_HOST);
  /* ===== (#R86) ISOCHRONE / 到達圏 — "車で30分" "徒歩15分" "自転車1時間" as a real REACHABILITY AREA that follows the
     road network & terrain (not a distance circle). Keyless public Valhalla (FOSSGIS) /isochrone → time-contour GeoJSON
     polygons for drive / walk / cycle. Opened from the right-click menu or Atlas. Store-siting, evacuation, travel, etc. ===== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  isochrone(IM_HOST);
  /* ===== (#R83) STREET VIEW ("ストリートビューを使えるように") — an embedded, KEYLESS Google Street View panel
     (the classic maps.google.com output=svembed endpoint, no API key/billing) plus an "open in Google Maps" jump.
     Draggable floating window; used from the map context menu and from Atlas. ===== */
  /* (#R163) moved to js/street-view.js; (#R209) fetched on the context menu's Street View item. */
  /* ===== (#R83) RADIATION DISPERSION — a real Lagrangian particle model ("流体力学にのっとった粒子飛散モデルで、
     風向きや気温、降水も考慮"). Particles are released from a source and advected by a LIVE, space+time-varying
     wind field (Open-Meteo 6×6 grid, hourly, 3-day forecast), spread by turbulent diffusion scaled by atmospheric
     stability (from temperature), scavenged by real precipitation (wet deposition), dry-deposited, and decayed by
     radioactive half-life. Rendered as an animated particle plume + concentration heatmap. Not an operational
     forecast — clearly labelled educational. ===== */
  /* (#R166) moved to js/sims.js — see Architecture.md §3.1. (startup-weight) fetched on demand — js/lazy-modules.js `radiation`. */
  /* ===== (#R84) 3-D ARC OVERLAY — a screen-space canvas that lifts a ground track off the map by REAL altitude so
     ballistic trajectories read as a dimensional arc (「地図にのっぺりではなく立体的な軌道」), coloured by altitude.
     MapLibre line layers can't be raised off the surface, so this projects each ground point every frame and
     offsets it upward by its altitude — the arc pans/zooms/rotates with the map. ===== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  arc3d(IM_HOST);
  /* ===== (#R83) FLIGHT SIMULATOR ("Atlasでフライトシミュレーターを使えるように") — a real, flyable arcade flight
     model over the actual world map: coordinated-turn banking, pitch/throttle, stall, gravity and ground/terrain
     collision, with the MapLibre camera as the cockpit view and a live HUD (airspeed, altitude, heading, VSI,
     throttle, artificial horizon). Keyboard: W/S throttle, ↑/↓ pitch, ←/→ bank, A/D rudder, Esc exit. ===== */
  /* (#R163) moved to js/flight-sim.js; (#R209) 102 kB fetched when a flight is actually started. */
  /* (#R224) THE ATLAS KERNEL IS FETCHED WHEN IT IS REACHED FOR — 658 kB of boot bundle for a panel most
     sessions never open. js/atlas-loader.js owns window.IntMapAtlas, the reasoning and the entry-point
     wiring that used to be these four lines (⌘K, the button, the tab's prefetch); #R199/#R200's rule. */
  try{ window.IntMapAtlas.wire(); }catch(_){}

  /* (#R167) moved to js/map-extras.js — see Architecture.md §3.1. */
  runwaySearch(IM_HOST);

  loadSettings();

  /* (#R167) moved to js/onboarding.js — see Architecture.md §3.1. */
  onboarding(IM_HOST);

  /* ===== (#R31) NEW BETA LAYERS — 10 real-data additions (≥10 to β, per request) =====
     Self-contained: each row owns a change handler (no edits to the big toggleLayer switch); rows are
     swept into "Others (beta)" by reorganizeLayerPanel; active-layers + the deterministic toggle pick them
     up automatically. Data: World Bank Open Data (latest value per country, CORS) + USGS earthquakes
     (realtime feed + historical query) + a news-density "Heat of Attention" heatmap. */
  /* (#R164) moved to js/wb-layers.js — see Architecture.md §3.1. */
  wbLayers(IM_HOST);

  /* ===== (#R86/#R87) LIVE CAMERAS — REBUILT REAL, then GREATLY EXPANDED ("coverageが限定的すぎる…20倍にしろ").
     EVERY pin genuinely displays live imagery IN-APP (no link-out facade). Sources, all KEYLESS + CORS-open + direct
     images verified to actually load (list-access AND image-display both tested — a proxy-only list whose image won't
     hotlink was rejected, e.g. NYC): (1) OpenStreetMap webcams via Overpass, worldwide, FILTERED to cams that show
     (direct refreshing image / YouTube-live / Roundshot·Panomax 360° / video); (2) Transport for London JamCams —
     882 cams; (3) Caltrans (California DOT) — ~3,500 cams across 12 districts (direct refreshing JPEG); (4) Fintraffic
     / Digitraffic Finland road-weather cams — 811 stations / 2,272 views (deterministic weathercam.digitraffic.fi
     JPEGs; the popup switches between a station's views); (5) more US state DOTs (Colorado / Indiana / Alaska /
     Arizona = 1,815 cams) via the MIT OpenTrafficCamMap dataset on the jsDelivr CDN, pinned to a commit and host-
     allowlisted to only the feeds whose images verifiably hotlink. Pins colour-coded by network. The popup plays the live image
     AUTO-REFRESHING every few seconds (or a looping clip / embedded stream); a momentarily-offline cam says so
     honestly. Each dense network is fetched ONCE. Keyless, worldwide, ODbL / TfL / Caltrans / Fintraffic.
     (#R96c) MASSIVELY EXPANDED again ("coverageを5倍に"): added the US-state + Canadian-province DOT "511" camera
     platform — ~17,000 more live cameras across 13 regions (FL/GA/NY/PA/NC/NV/WI/ID/LA + New England + ON/AB/YT),
     each list proxied ONCE (/map/mapIcons/Cameras) and every image hotlinking directly (/map/Cctv/{id}). ===== */
  /* (#R164) moved to js/cameras.js — see Architecture.md §3.1. */
  cameras(IM_HOST);

  /* ===== (#R88) UNIVERSAL OBJECT LIST ("汎用オブジェクト一覧") — ONE place to see & manage EVERY user object on the
     map (pins · radius circles · kept drawings/annotations · uploaded GeoJSON · the active route · the reachable-area
     isochrone), instead of six scattered UIs. Per object: fly-to, rename, recolour, hide, delete — done where each
     subsystem supports it. Reads the REAL existing state and calls the REAL existing remove APIs (fully additive — no
     subsystem is refactored). A small count-badge button appears bottom-left whenever ≥1 object exists. ===== */
  /* (#R166) moved to js/map-tools.js — see Architecture.md §3.1. */
  objectList(IM_HOST);

  /* (#R167) moved to js/onboarding.js — see Architecture.md §3.1. */
  progressCtl(IM_HOST);

  /* ===== (#R118) PRECISE POPULATION INSIDE A DRAWN AREA ("囲んだ範囲の人口を超正確に算出") =====
     Real gridded-census data, not a country-share guess: the WorldPop Global Project population raster
     (~100 m grid, 2020) summed over the exact polygon by the WorldPop stats API (api.worldpop.org, CORS-open,
     async task polling). Rings are decimated to ≤80 vertices for the GET URL; results are cached per shape. */
  /* (#R166) moved to js/sims.js — see Architecture.md §3.1. (startup-weight) fetched on demand — js/lazy-modules.js `popArea`. */

  /* (#R167) moved to js/map-extras.js — see Architecture.md §3.1. */
  terrain(IM_HOST);

  /* ⚠ (#R469) `slope` is gone — 「⛰ 傾斜・斜面方向レイヤーは完全削除。」. The layer row, its
     legend, the Atlas capability and its dispatch case went with it; see the note in js/sims.js. */

  /* ⚠ (#R296) `rf` is gone — 「電波・通信圏と見通し線解析を統合して」. Its physics was a strict
     subset of js/viewshed.js, which is the merged tool; the TX power and link budget moved there. */

  /* ===== (#R90) SUN & SHADOW ("日照・影") — pick a date+time and see the sun's position, the day's sun-path times,
     and REAL cast shadows: OSM buildings in view are projected along the sun vector (length = height / tan(altitude))
     into ground-shadow polygons, and maplibre's 3D light is aimed from the sun so extrusions self-shade. Astronomy
     is the standard SunCalc solar-position algorithm. Keyless. ===== */
  /* (#R166) moved to js/sims.js — see Architecture.md §3.1. (startup-weight) fetched on demand — js/lazy-modules.js `sun`. */

  /* ===== (#R91) TRANSIT ISOCHRONE — REACHABLE BY RAIL ("鉄道で1時間以内") — the area you can reach from a point
     within a time budget riding the REAL OSM rail network: fetch rail ways + stations (Overpass), build a welded
     graph, Dijkstra from the nearest station (edge time = length / class speed), then every station reached within
     budget is plotted (coloured by minutes) and a reachable-area hull (stations buffered by the leftover walk time)
     is drawn. Complements the drive/walk/cycle Valhalla isochrone. Keyless. ===== */
  /* (#R166) moved to js/sims.js. ⚠ (#R296) it still LOADS and has no row of its own: it is the
     `transit` mode of the reachable-area panel (js/map-tools.js). Only the door moved.
     (startup-weight) fetched on demand — js/lazy-modules.js `transitReach`. */

  /* ⚠ (#R296) `disaster` is gone — 「4つのうち、放射性物質拡散シミュレーションを残し全削除」. Its
     fourth hazard only opened `IntMapRadiation`, which has its own row — and, now, its own panel. */

  /* ⚠ (#R296) `earthReplay` is gone — 「存在意義が不明だから全削除」. Chronos is that clock. */

  /* (#R167) moved to js/map-extras.js — see Architecture.md §3.1. */
  railSeaOverlays(IM_HOST);

  /* ===== (#R41) Time-zone layer — REAL boundaries (Natural Earth ne_10m_time_zones, loaded on demand from
     jsDelivr, CORS-OK) PLUS the CURRENT local time labelled on every zone, refreshed each minute
     ("タイムゾーンの境界…現在の時間もそれぞれのタイムゾーン上に表示"). Key-free; only fetched when toggled. Layer
     ids are `tzl-*` so they don't collide with the generic dl- orphan sweep (id `tz`). ===== */
  timeZones(IM_HOST);   /* (#R166) moved to js/layer-packs.js — see Architecture.md §3.1. */

  /* (#R38) the NASA GIBS science rasters; every tile endpoint curl-verified before wiring, daily layers
     asking for the freshest reliably-processed day (−2 d). ⚠ (#R266) EIGHT OF THEM WERE DELETED BY
     INSTRUCTION (「以下のレイヤーは削除」) — seven remain and the list lives in js/layer-packs.js. */
  gibsScience(IM_HOST);   /* (#R166) moved to js/layer-packs.js — see Architecture.md §3.1. */
  worldPacks(IM_HOST);    /* (#R211) trade / energy mix / warnings / tides / crops — js/world-packs.js */
  facilities(hostSlice(IM_HOST, ['canDraw', 'lang', 'makeDraggable'])); industryWeb(hostSlice(IM_HOST, ['lang'])); oceanCurrents(hostSlice(IM_HOST, ['canDraw', 'lang']));   /* (#R213/#R216) the industry ownership web (js/industry-web.js) and the ocean currents (js/ocean-currents.js). BOTH after worldPacks: they borrow that module's panel/row toolkit. (#R255) …and the four surveyed-facility layers (js/osm-facilities.js) join them ON THIS LINE on purpose: the shell budget (tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795) stood at 8,200 of 8,200, and #R254 already recorded that hitting it means spending nothing rather than raising it. */ precipAnnual(hostSlice(IM_HOST, ['canDraw', 'imToast', 'lang'])); outbreaks(IM_HOST);   /* (#R650) WHO Disease Outbreak News — ON THIS LINE for the same (since retired) shell budget, and after worldPacks for the same toolkit reason as the two above. */

  /* ===== (#R94f) MAP BORDERS FOLLOW THE CLOCK — travel to a past year and the map's OWN borders (and the
     country names) become that era's, drawn crisp exactly like the modern ones — NOT the optional "Historical
     borders" overlay. Historical polygons come from aourednik/historical-basemaps (the nearest snapshot at or
     before the year; the repo jumps 1960→1994, so 1960 covers the late-Cold-War world incl. the USSR). The
     modern boundary line + country labels are hidden while a past year is shown and restored at "Now". ===== */
  /* (#R163) moved to js/time-borders.js — see Architecture.md §3.1. */
  window.IntMapTimeBorders=timeBorders(IM_HOST); window.IntMapTimeAdmin1=timeAdmin1(IM_HOST); window.IntMapHistPlaces=histPlaces(hostSlice(IM_HOST, ['canDraw', 'lang'])); try{ window._applyAdmin1(); }catch(_){}

  /* ===== Init ===== */
  /* (#R21) Mobile-start smoothness: the gazetteer index + the 420-zone timezone list build in an
     idle slice on phones (both are re-built on demand anyway — search warms the index, opening
     Settings repopulates the list). Desktop keeps the synchronous boot. */
  (function(){ const heavy=()=>{ try{ rebuildGeoIndex(); }catch(_){} try{ populateTimezones(); }catch(_){} };
    if(typeof isMobile==='function'&&isMobile()&&window.requestIdleCallback) requestIdleCallback(heavy,{timeout:3500}); else heavy(); })();
  updateI18n(); fetchData({background:true}); everyTick('app-body:news-poll',180000,()=>fetchData({background:true})); if(!window.IntMapDevice.embedded()) bootSupabase();   /* (#R372) background: no upstream, no chunk, until a reader asks — js/news-feed.js. (share-embed-distribution) an EMBED has no account, no search, no Information or Community tab, so the account and data boot (sign-in, geo_pins, dashboard_cards, favourites, community, realtime) does not run there — js/ui-device.js embedded() */
  /* (#R17) Warm the country gazetteer shortly AFTER first paint (idle, non-blocking) so place search has
     strong LOCAL matches (countries/capitals/major places) even if the online geocoders are slow/blocked —
     the search then practically never comes back empty, without delaying initial load. */
  /* ══ (#R193) …AND 4 s IS NOT LATE ENOUGH EITHER ═══════════════════════════════════════════════════
     「起動時の読み込みをもっと早く。」 Measured on a cold load: the Natural Earth 10 m country file is
     4.3 MB and started at 2,846 ms — while the first satellite tiles and the Köppen raster were still
     arriving, so it competed for the connection with everything the user can actually see. Nothing on
     screen waits for it: it warms the LOCAL gazetteer, and every real consumer (the Countries tab, the
     search box on focus, Atlas) calls loadCountryData() itself and awaits the same latched promise.
     Same treatment #R192 gave data/cshapes.js, for the same reason and with the same guarantees: still
     eager, but behind the map's own first idle and the browser's idle callback, with a ceiling so a
     permanently busy page still gets it, and not at all on Data Saver or 2G. */
  (function(){ const warm=()=>{ try{ if(typeof loadCountryData==='function') loadCountryData(); }catch(_){} };
    const go=()=>{ try{ const c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
        if(c&&(c.saveData===true||/(^|-)2g$/.test(c.effectiveType||''))) return; }catch(_){}
      /* (mobile-performance) a phone's main thread is busy for most of its boot, so «idle» landed INSIDE it
         (MEASURED 390×844 CPU ×4: the country file started at 8.8 s of a 8.4–9 s boot). js/boot-stage.js row
         `ne-countries` puts it behind the moment the app can be touched — on every device since speed-overhaul. */
      if(BootStage.stageOf('ne-countries')!=='boot'){ BootStage.at('ne-countries',()=>{ try{ return loadCountryData(); }catch(_){ return null; } }); return; }
      if('requestIdleCallback' in window) requestIdleCallback(warm,{timeout:7000}); else setTimeout(warm,4000); };
    let started=false; const once=()=>{ if(started) return; started=true; go(); };
    try{ GE().events.once('idle',()=>setTimeout(once,300)); }catch(_){}
    setTimeout(once,5000); })();
  try{ initMobileUI(); }catch(e){ console.warn('initMobileUI failed:',e); }
  try{ IntMapLang.syncChrome(); const sl=document.getElementById('setting-lang'); if(sl) sl.value=currentLang; }catch(_){}   /* (#R37) the language picker shows the saved language from boot */
};
  /* (#R180) …and the other half of the barrier. `then(boot, boot)` on purpose: a
     Cesium that fails to load must still give the user the app — on MapLibre,
     which is still the installed adapter because js/cesium-engine.js only calls
     IntMapGeoEngine.use() after the widget is actually up. */
  let _p=null; try{ _p=window.IntMapEnginePending; }catch(_){}
  /* ⚠ (#R232) …AND THE LOCALE IS THE SECOND HALF: locale files are dynamic imports now and the text below bakes at construction time (#R38). Awaited, not raced. */
  let _l=null; try{ _l=window.IntMapLocalePending; }catch(_){}
  const _afterLocale=()=>{ if(_p&&typeof _p.then==='function') _p.then(_imAppBoot,_imAppBoot); else _imAppBoot(); };
  if(_l&&typeof _l.then==='function') _l.then(_afterLocale,_afterLocale); else _afterLocale();
});
