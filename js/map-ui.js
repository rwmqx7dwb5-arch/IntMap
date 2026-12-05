/* ============================================================================
 *  IntMap · Map chrome — IntMapModules.{layerRegistry,layerSidebar,ticker,layerPresets,labelPopup,geojsonUpload,viewHash,share}  (#R166)
 * ----------------------------------------------------------------------------
 *  The UI wrapped around the map: the layer registry, the right-hand layer sidebar, the news
 *  ticker strip, layer presets, the click-a-label popup, user GeoJSON upload, the shareable view hash
 *  and the share panel.
 *
 *  Moved verbatim out of index.html's DOMContentLoaded closure (#R166): each body below is
 *  byte-identical to the block that used to live there, except that closure values which are
 *  REASSIGNED at runtime are read through the live host interface (Architecture.md §3.1):
 *      currentLang -> HOST.lang
 *      currentMapType -> HOST.mapType
 *      currentProj -> HOST.proj
 *      globalData -> HOST.globalData
 *      toolMode -> HOST.toolMode
 *
 *  Every factory is called at the exact spot its block used to occupy, so execution order is
 *  unchanged. The CSS stays in css/intmap.css; this file adds no <style>.
 * ==========================================================================*/
import { everyTick, stopTick, tickKey } from './runtime.js';
import { researchLayers, watchLayerChanges } from './layer-state.js';
import { whenBoxes } from './layer-rows.js';
import { sharedIds, sharedDisplayIds, isDisplay, LAYERS, BASE, HIDDEN, BETA, layerDeclaration, translateRetired } from './layer-manifest.js';   /* (layer-manifest) which layers exist — the share link and the tile browser ask this, not the rows */   /* the one timer wheel — js/runtime.js */
import { ownRelayUrl, clockFor } from './proxy-fetch.js';   /* (own-fetch-relay) our own relays — the ticker's second rung; (fetch-deadline-layer) and each rung's clock */
import { readWithin } from './fetch-deadline.js';   /* (fetch-deadline-layer) the ticker's reads, under that clock — see fjson */
import { IntMapTime } from './chronos.js';
import { hasCheckpoint, readCheckpoint, readStoredCheckpoint, writeCheckpoint } from './session-recovery.js';
import { MapState, viewOf, timeOf } from './map-state.js';   /* (map-state-store) the map's one named state — the share link and its restore are its projections */
import './briefing-link.js';   /* (atlas-briefing) the owner of the store's `brief` field — a link may carry an Atlas briefing; js/briefing-link.js */
import { IntMapGeoEngine, choosePlacement, collectObstacles, measureHtml, optionsFor } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { icon, iconNode } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */


/* ══ ⚠⚠⚠ (#R273) THE CLOSE MARK, ONE CHARACTER, EVERYWHERE ════════════════════════════════════════
   「複数のポップアップで、×の形がおかしくなっている。改悪をするな。元に戻せ。」
   「なにか形がおかしい×をやめろと言っている。明らかに×の形が変な感じ。」

   MEASURED in the running page, `measureText` at 16 px:

       U+2715   Inter 13.07 · Noto Sans JP 13.07 · system-ui 13.07 · sans-serif 13.07 · Arial 13.07
       U+00D7   Inter 10.59 · Noto Sans JP 16.00 · system-ui 10.95 · sans-serif 16.00 · Arial  9.34

   ⚠ THE TWO CODE POINTS ARE NAMED HERE RATHER THAN TYPED. tests/hazard-weather-alerts-checks.test.mjs (#R273) sweeps every js/ and css/
   file for U+2715 and would find this note if it spelled the character out — the shape #R266
   recorded as 「自分の検査が自分のコメントに当たった」, for the ninth time.

   An advance that is IDENTICAL in every family is the signature of a glyph NO family has: every one
   of them was falling through to the platform's symbol font, so the mark was drawn at a weight, a
   size and a baseline belonging to nothing else on screen — and to a different font on every
   operating system. U+00D7 varies per family because Inter, the app's own typeface, actually draws
   it. THAT is the 「形が変な感じ」, and this app was using BOTH: 177 occurrences of the first across
   46 files, next to a dozen buttons already on the second.

   → ONE mark, U+00D7, in the app's own font, in every popup, panel, chip and search box. #R270
   replaced the search boxes' U+2715 with two SVG strokes, which fixed the fallback for two of the
   app's forty-odd close buttons and left the rest on the character nobody draws — 「改悪をするな。
   元に戻せ」 is that, and the answer is the mark the rest of the app was already using rather than a
   third one. This function stays the ONE definition: the layer-search box it was shared between two
   copies of (this file's `.lsr-clear` and the classic panel's `.ls-clear`, removed in #R296) is one
   box now, and the other close marks read it too. */
window.IntMapClearGlyph=function(){ return '×'; };
/* ══ ⚠⚠ (#R271) A CLEAR MARK BELONGS TO ITS FIELD, NOT TO THE BOX AROUND IT ══════════════════════
   「レイヤー検索欄の×の様子がおかしい。不自然な位置の×。」 — #R270 fixed the SHAPE (that half holds:
   #R273 has since replaced that SVG with `×`, the character the rest of the app uses) and left
   the placement written in CSS as `top:50%`, which resolves against the POSITIONED ANCESTOR. MEASURED on the built site,
   desktop, default profile, with a query typed so the button is on screen:

       .lsr-search (the wrapper, and the positioned ancestor)   y = 53   h = 48   centre 77
       its <input> (the field the mark belongs to)              y = 55   h = 36   centre 73
       .lsr-clear  (the mark)                                   y = 67   h = 20   centre 77

   Four pixels low, on a 20 px control inside a 36 px field, because the wrapper is twelve pixels
   taller than the field it wraps. It is not a rounding error and it is not a font: the mark is
   centred on the wrong box.
   → It is placed from the FIELD'S OWN offset rectangle — `offsetTop`/`offsetLeft`/`offsetWidth`
   are measured against the same padding box CSS `top`/`right` are, so the two cannot disagree
   however the wrapper is padded. Re-measured when the button appears, when the window resizes and
   whenever the field itself changes size. ONE definition, because there are two search boxes and
   #R239's standing lesson is a defect fixed in one copy and left in the other. */
/* ══ ⚠⚠ (#R290) TYPING IN A BOX THAT HAS SCROLLED OFF THE TOP ═════════════════════════════════
   「レイヤー検索欄に入力があったり変更があったら、レイヤー検索欄の最上部の位置に自動的になるように。」
   #R23 took this box OUT of sticky position on the reader's own instruction (「レイヤー検索窓の上部
   固定はやめて」), so it scrolls with the list — and a reader who has scrolled a thousand pixels down
   and then types is filtering a list they cannot see the top of, with the box they are typing in
   somewhere above the viewport. Sticky is not the answer twice; scrolling to it on input is: the
   box comes to the top of its own scroll container the moment there is a query, and stays put
   otherwise.
   ⚠ IT SCROLLS A PANEL, NOT THE MAP. The camera is untouched — CONSTITUTION §3, 「レイヤーを選択
   しても視点を一切動かさない」 — and it scrolls only the nearest ancestor that is actually
   scrollable, so on a phone (where the sheet is the scroller) it is the sheet that moves.
   ⚠ ONE DEFINITION — this file's tile-grid `.lsr-q` is the only layer-search box since #R296 removed
   the classic panel's. */
window.IntMapSearchToTop=function(el){
  try{
    if(!el||!el.getBoundingClientRect) return false;
    var sc=el.parentElement;
    while(sc&&sc!==document.body&&sc!==document.documentElement){
      var cs=window.getComputedStyle(sc);
      if(/(auto|scroll)/.test(cs.overflowY)&&sc.scrollHeight>sc.clientHeight+2) break;
      sc=sc.parentElement;
    }
    if(!sc||sc===document.body||sc===document.documentElement) return false;
    var pad=parseFloat(window.getComputedStyle(sc).paddingTop)||0;
    var top=sc.scrollTop+(el.getBoundingClientRect().top-sc.getBoundingClientRect().top)-pad;
    top=Math.max(0,Math.round(top));
    if(Math.abs(top-sc.scrollTop)<2) return false;
    try{ sc.scrollTo({top:top,behavior:'smooth'}); }catch(_){ sc.scrollTop=top; }
    return true;
  }catch(_){ return false; }
};
window.IntMapPlaceClear=function(inp,btn,gap){
  if(!inp||!btn) return function(){};
  var pad=(typeof gap==='number')?gap:9;
  function place(){ try{
    var host=btn.offsetParent; if(!host||!inp.offsetHeight) return;
    var h=btn.offsetHeight||20;
    btn.style.top=Math.round(inp.offsetTop+(inp.offsetHeight-h)/2)+'px';
    btn.style.right=Math.round(host.clientWidth-(inp.offsetLeft+inp.offsetWidth)+pad)+'px';
    btn.style.transform='none';   /* the CSS fallback centred on the wrapper; the measurement wins */
  }catch(_){} }
  /* ⚠ (mobile-heavy-work) THE FIRST PLACEMENT IS THE OBSERVER'S, NOT A SYNCHRONOUS READ. Measuring here forced a
     layout of the whole page at wiring time — MEASURED (390×844, CPU ×4) 73 ms inside the phone's boot, for the
     desktop sidebar's field, which a phone never shows. A ResizeObserver delivers its first observation after the
     next layout and before that frame paints, for any field that is rendered (a hidden one has nothing to place
     until it is shown, which the observer also reports), so the button is placed in the same frame as before. */
  var ro=null;
  try{ if(window.ResizeObserver){ ro=new ResizeObserver(place); ro.observe(inp); } }catch(_){ ro=null; }
  if(!ro) place();
  try{ window.addEventListener('resize',place); }catch(_){}
  return place; };

/* ══ (map-state-store) THE CLOCK IS A FIELD OF THE MAP'S STATE — Chronos decides it, this file wires it ═══════════
   The value of the store's `time` field is the master clock's (js/chronos.js), read through the same `timeOf` Atlas's
   picture uses; a restore hands it back to the clock: an instant (`tt` — a day, or any instant Date parses), the
   day-based form links used before #R101 (`ts`), or — a link with no instant — «now» (share-embed-distribution: the
   absence is a statement). Its source is 'restore', so a subscriber that must not answer a restore as if the reader
   had moved the clock (a war layer jumping to its first day, a forecast writing its hour) can tell from the event.
   ⚠ REGISTERED HERE, NOT IN js/chronos.js, FOR A MEASURED REASON. js/chronos.js is imported by lazy chunks as well
   as by main, so Rolldown gives it a common chunk and folds that into main; a static import from it to
   js/map-state.js (shared with Atlas's lazy chunks too) is the edge vite.config.js's note describes — the fold would
   make a cycle, so js/map-state.js was left as a chunk of its own: MEASURED eager.requests 9 → 10, modules 299 → 300,
   gzip +8.5 kB for every session. This module is main's alone, so the edge costs nothing here and the clock keeps
   importing nothing it does not need. Registered at import: the store and the clock both exist by then. */
MapState.own('time', {
  read: () => timeOf(IntMapTime),
  apply: (v) => { try {
    if (v && 'at' in v) { const d = new Date(v.at); if (!isNaN(d.getTime())) IntMapTime.set(d, { source: 'restore' }); }
    else if (v && 'daysAgo' in v) IntMapTime.setDaysAgo(v.daysAgo, { source: 'restore' });
    else if (!IntMapTime.isLive()) IntMapTime.setNow({ source: 'restore' });
  } catch (_) { } },
});
/* ⚠ this subscriber is registered at import, i.e. BEFORE js/app-body.js's newsDate keeper (js/chronos.js, #R289); it
   only tells the store, whose readers act on timers, so nothing it reaches reads a stale newsDate */
IntMapTime.on(() => MapState.changed('time'));

export function layerRegistry(HOST){
 const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */

  /* stable closure values (never reassigned) — rebound under their original names so the moved body stays verbatim */
  const demElevAt=HOST.demElevAt;
  window.IntMapLayers=(function(){
    const REG={};
    /* ⚠⚠⚠ (#R251) THIS WAS A PRIVATE FIVE-LANGUAGE HELPER, AND FIVE IS NOT NINE.
       `const L5=(en,jp2,de,ru,es)=>({en,jp:jp2,de,ru,es})[HOST.lang]||en;` built a language-keyed
       object and subscripted it, so every one of the 36 readout labels below was ENGLISH for
       fr / ko / zh / zh-Hans — and invisible while it happened: the callee is not bound to the
       registry, so scripts/i18n-report.mjs never put the strings in the inline universe, and the
       langmap audit never saw the object because it is BUILT from parameters rather than written
       as a literal (the same blindness #R250 found in `_dc(…,en,jp,…)` → `title:{en,jp}`).
       `pick()` IS this function, minus the ceiling: positional for the first five, the inline table
       keyed by the English string for the rest, English underneath both. */
    const L5=IntMapLang.pick(()=>HOST.lang);

    /* ⚠ (#R251) THE MAP CANVAS NAMES ITSELF, AND IT NAMES ITSELF IN ENGLISH. MapLibre writes
       `aria-label="Map"` on its canvas, so a screen-reader user in any of the other eight languages
       is told 「Map」 — the one string on the screen that only a blind reader ever meets, which is
       exactly why nothing had noticed it. Found by tests/r251.spec.js, which reads attributes as
       well as text. Re-applied on `intmap-lang` because the canvas outlives the language. */
    const _nameCanvas=()=>{ try{ const cv=GE().render.canvas&&GE().render.canvas();
      if(cv) cv.setAttribute('aria-label', L5('Map','地図','Karte','Карта','Mapa')); }catch(_){} };
    try{ _nameCanvas(); }catch(_){}
    window.addEventListener('intmap-lang', ()=>setTimeout(_nameCanvas, 30));
    const isOn=id=>{ const cb=document.getElementById('dl-'+id)||document.getElementById(id); return !!(cb&&cb.checked); };
    /* ══ ⚠⚠⚠ (#R763) 表示用に整えた値は、解析用の値ではない ═══════════════════════════════════
       MEASURED before this round: of the 18 registrations that implement a point sampler, ZERO
       returned a number. Every one of them rounded its value and concatenated a unit onto it —
       「12.3°C」, 「0.2 mm/h」, 「1240 m」 — and js/gis-sources.js region() hands that answer to
       js/gis-datasets.js asNumber(), which refuses a cell that is not a number ALL THE WAY THROUGH
       (「"12 km" is text: parseFloat would call it 12」). So every numeric field on this map —
       temperature, precipitation, elevation, NO₂, sea-surface temperature, snow, the five GIBS
       scales — answered `layer-values-not-numeric` to zonal statistics, and the one layer that got
       through (`aod`) got through because its unit string happens to be empty.
       ⚠ THE FIX IS NOT parseFloat. Splitting 「12.3°C」 back apart would recover neither the unit as
       a statement, nor the digits the rounding threw away, nor a classification code, nor wind's two
       components — and it would invent a number out of 「45% (sparse → dense)」.
       ⇒ A REGISTRATION STATES A QUANTITY, AND THE DISPLAY STRING IS DERIVED FROM IT. `measure` is
       the raw door: {value, unit} for a number, {code, label} for a classification, and `text` is
       what the reader sees. The two are produced from ONE value at ONE place — the unit was already
       written once per kind (see the branches below), so nothing here is a second list.
       ⚠ `sampleAt` IS NOT REPLACED. A row that can only compose a sentence (thermal, choropleth)
       keeps it, and says so by having no `measure` — the population is discovered, not listed
       (.agents/rules/no-ad-hoc-hardcoding.md §2-4).
       ⚠ AND THE RAW VALUE IS IN THE UNIT THE UPSTREAM PUBLISHED, never the reader's. The GIBS
       scales convert to °F when the reader has asked for Fahrenheit (js/layer-packs.js), so a
       display preference would otherwise have changed the numbers an analysis was computed from. */
    const _numCache=new Map();   /* per (kind,0.25°cell) quantity cache shared by all Open-Meteo samplers */
    /* ⚠⚠ ONE DECLARATION PER KIND, READ BY BOTH ROADS. The point road (_om, one position) and the
       window road (_omRegion, many positions in one request) used to be one road, and only the first
       existed: a GIS acquisition of `layer:temp` while the layer was off walked width×height pixels
       through _om — measured 2026-11-16, 91 sequential Open-Meteo requests in 30 s for a 16×16 window
       and still unfinished. Which endpoint, which variable, which unit is stated here once; the two
       roads differ only in how many positions they put in the URL. */
    /* the reader's wind unit, asked in ONE place for every road that prints a wind speed */
    const _fmtWind=(v)=>{ const F=window.fmtWindSpeed; return F?F(v):((Math.round(v*10)/10)+' m/s'); };
    /* (#R276) through window.IntMapWx — one cache, one de-duplicator, one circuit breaker; asked here once */
    const _omJSON=(url,opts)=>window.IntMapWx.guardedJSON(url,300000,opts);
    function _omSpec(kind){
      if(kind==='temp') return { base:'https://api.open-meteo.com/v1/forecast', ask:'current=temperature_2m', pick:j=>j.current&&j.current.temperature_2m, unit:'°C' };
      if(kind==='sst') return { base:'https://marine-api.open-meteo.com/v1/marine', ask:'current=sea_surface_temperature', pick:j=>j.current&&j.current.sea_surface_temperature, unit:'°C' };
      /* ⚠ (#R763) THE SPEED IS THE VALUE AND THE BEARING TRAVELS BESIDE IT. This branch used to
         compose 「12.3 km/h @240°」 inside `pick` and hand it over as the whole answer, so the one
         field on the map with TWO numbers in it arrived downstream as neither. The text below is
         built from the same two values, unrounded, exactly as it was. */
      /* ⚠ AND IN THE FIELD'S OWN UNIT. The ECMWF road below states m/s; this road used to state km/h
         under the same `value`, so one wind gave two numbers depending on whether a frame was held.
         The upstream is asked for m/s, and the sentence is formatted the way the field road formats it
         (the reader's chosen unit), so what the reader sees did not change. */
      if(kind==='wind') return { base:'https://api.open-meteo.com/v1/forecast', ask:'current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms', pick:j=>j.current&&j.current.wind_speed_10m, unit:' m/s',
        more:j=>{ const v=j.current&&j.current.wind_speed_10m, d=Math.round((j.current&&j.current.wind_direction_10m)||0);
          const sp=(typeof v==='number')?_fmtWind(v):(v+' m/s'); return { direction:d, text:sp+' @'+d+'°' }; } };
      if(kind==='precip') return { base:'https://api.open-meteo.com/v1/forecast', ask:'current=precipitation', pick:j=>j.current&&j.current.precipitation, unit:' mm/h' };
      if(kind==='snow') return { base:'https://api.open-meteo.com/v1/forecast', ask:'hourly=snow_depth&forecast_days=1', pick:j=>j.hourly&&j.hourly.snow_depth&&j.hourly.snow_depth[0], unit:' m' };
      if(kind==='aod') return { base:'https://air-quality-api.open-meteo.com/v1/air-quality', ask:'current=aerosol_optical_depth', pick:j=>j.current&&j.current.aerosol_optical_depth, unit:'' };
      if(kind==='no2') return { base:'https://air-quality-api.open-meteo.com/v1/air-quality', ask:'current=nitrogen_dioxide', pick:j=>j.current&&j.current.nitrogen_dioxide, unit:' µg/m³' };
      if(kind==='co') return { base:'https://air-quality-api.open-meteo.com/v1/air-quality', ask:'current=carbon_monoxide', pick:j=>j.current&&j.current.carbon_monoxide, unit:' µg/m³' };
      return null; }
    const _omQ=v=>Math.round(v*4)/4;   /* the 0.25° cell both roads cache by — the grid the model publishes */
    /* ⚠ THE DISPLAY STRING IS DERIVED HERE AND ONLY HERE, from the value one line above it. The
       reader sees the same characters as before — a number rounded to 2 dp with this kind's unit
       written after it — and `value` is the number that was rounded, which is the part that used
       to be thrown away. A non-numeric upstream answer keeps its own words and states no value. */
    function _omRead(sp,j){ const v=sp.pick(j); if(v==null||v==='') return null;
      const x=(typeof v==='number')?v:null, extra=(sp.more&&typeof sp.more==='function')?sp.more(j):null;
      return Object.assign({ value:x, unit:(sp.unit===''?null:sp.unit.trim()), text:(x==null)?String(v):(Math.round(x*100)/100+sp.unit) },extra||{}); }
    async function _om(kind,lng,lat){ const qla=_omQ(lat), qlo=_omQ(lng), key=kind+':'+qla+','+qlo;
      if(_numCache.has(key)) return _numCache.get(key);
      const sp=_omSpec(kind); if(!sp) return null;
      try{ const j=await _omJSON(sp.base+'?latitude='+qla+'&longitude='+qlo+'&'+sp.ask); if(!j) return null;
        const out=_omRead(sp,j); if(out) _numCache.set(key,out); return out; }catch(_){ return null; } }
    /* ── the window road: js/gis-sources.js supply({region}) ──────────────────────────────────────
       Open-Meteo answers a comma-separated list of positions in ONE request (an array back, one
       object per position, in order). ⚠ _OM_BATCH IS A URL-LENGTH BOUND, NOT A CAP ON THE ANSWER:
       every requested cell is still asked, in as many requests as it takes. Observation: a 0.25°
       position is at most 7 characters per axis, so 100 positions put ≈1.6 KB of query in the URL,
       well under the ~8 KB request line common HTTP servers accept; void if Open-Meteo states a
       smaller per-request position limit. ⚠ A REQUEST THAT FAILED IS NOT A CELL WITHOUT A VALUE:
       if any block could not be read the whole window is refused with the count, rather than
       handing back a grid whose holes would read as 「そこには値が無い」 (.agents/rules/one-pass-or-a-reason.md §5). */
    const _OM_BATCH=100;
    /* `local(lng,lat)` is the row's own in-memory field (the one its picture is drawn from), read first
       for every pixel exactly as the row's `measure` reads it first; only the pixels it cannot answer
       go upstream. A row whose `measure` would answer nothing at all says so through `refuse()`. */
    function _omRegion(kind,local,refuse){ const sp=_omSpec(kind); if(!sp) return null;
      return async function(req){ const b=req.bbox, W=req.width, H=req.height;
        const why=(typeof refuse==='function')?refuse():null; if(why) return why;
        const keys=new Array(W*H), here=new Array(W*H), want=new Map();
        for(let r=0;r<H;r++){ const y=b.n-(r+0.5)*(b.n-b.s)/H, lat=_omQ(y);
          for(let c=0;c<W;c++){ const x=b.w+(c+0.5)*(b.e-b.w)/W, i=r*W+c;
            let v=null; if(typeof local==='function'){ try{ v=local(x,y); }catch(_){ v=null; } }
            if(typeof v==='number'&&isFinite(v)){ here[i]=v; continue; }
            const lng=_omQ(x), k=kind+':'+lat+','+lng; keys[i]=k;
            if(!_numCache.has(k)&&!want.has(k)) want.set(k,[lat,lng]); } }
        const todo=[...want.entries()]; let failed=0, done=0;
        for(let i=0;i<todo.length;i+=_OM_BATCH){
          if(req.signal&&req.signal.aborted) return { ok:false, why:'cancelled' };
          const part=todo.slice(i,i+_OM_BATCH), note={};
          const j=await _omJSON(sp.base+'?latitude='+part.map(p=>p[1][0]).join(',')+'&longitude='+part.map(p=>p[1][1]).join(',')+'&'+sp.ask,{ signal:req.signal||null, note });
          const rows=Array.isArray(j)?j:(j?[j]:null);
          if(!rows||rows.length!==part.length){ failed+=part.length; }
          else part.forEach((p,n)=>{ const out=_omRead(sp,rows[n]); _numCache.set(p[0],out); });
          done+=part.length;
          try{ if(typeof req.onProgress==='function') req.onProgress({ done, total:todo.length }); }catch(_){}
        }
        if(failed) throw new Error('open-meteo: '+failed+' of '+todo.length+' cells could not be read');
        const cells=keys.map((k,i)=>{ if(here[i]!=null) return here[i]; const o=k?_numCache.get(k):null; return (o&&typeof o.value==='number')?o.value:null; });
        return { ok:true, cells, band:{ unit:(sp.unit===''?null:sp.unit.trim()) } }; }; }
    /* ══ ⚠ (#R732) 「この範囲に入っているか」を「点であるか」で代用していた ═══════════════════════
       `_srcFeatsIn` asked `f.geometry.type==='Point'` before looking at a single coordinate, so a
       LineString or a Polygon in one of these sources could not be counted, listed or handed to
       anything: the filter answered 0 for it, always, and 0 is a number a reader believes. The
       question this window is asked is 「いま見えている範囲にあるもの」 — a question every geometry
       type can answer — and it is now the question that is measured.
       ⚠ ONE RULE, NOT A TABLE PER TYPE. The coordinates of every GeoJSON geometry are nested arrays
       of positions, so walking them to the deepest level that holds positions covers Point,
       MultiPoint, LineString, MultiLineString, Polygon, MultiPolygon and GeometryCollection with no
       branch per name (.agents/rules/no-ad-hoc-hardcoding.md). The ONE fact that does depend on the
       type is whether consecutive positions are JOINED — 「LineString の隣り合う2点は辺だが
       MultiPoint の隣り合う2点は辺ではない」 — and the two are indistinguishable by shape alone
       (both are a list of positions), so that single fact is read from the type string.
       ⚠ AND THE TEST IS EXACT RATHER THAN A BOUNDING-BOX OVERLAP. A vertex inside the box, an edge
       crossing the box (Liang–Barsky against the same four half-planes), or — for an areal shape —
       the box lying wholly inside the polygon, which has neither of the first two. A bbox overlap
       would report a diagonal river as 「in view」 when the view sits beside it, and these counts are
       printed to a reader (js/atlas-console.js `layers`, js/atlas-view-subject.js `contentInView`).
       ⚠ NOTHING CHANGES FOR A POINT SOURCE: a single position is inside the box or it is not, which
       is the predicate that was already there. Every source registered below holds points today, so
       the existing readouts are the same numbers; what changed is that a non-point source is no
       longer silently empty. */
    const _jointed=t=>/Line|Polygon/.test(String(t||''));
    /* the deepest arrays that hold positions — a bare position becomes a one-vertex part */
    function _posParts(v,out){ if(!Array.isArray(v)||!v.length) return out;
      if(typeof v[0]==='number'){ out.push([v]); return out; }
      if(Array.isArray(v[0])&&typeof v[0][0]==='number'){ out.push(v); return out; }
      for(let i=0;i<v.length;i++) _posParts(v[i],out); return out; }
    /* Liang–Barsky: does the segment meet the axis-aligned box at all (endpoints inside included)? */
    function _segBox(x0,y0,x1,y1,w,e,s,n){ let t0=0,t1=1; const dx=x1-x0, dy=y1-y0;
      const cl=(p,q)=>{ if(p===0) return q>=0; const r=q/p;
        if(p<0){ if(r>t1) return false; if(r>t0) t0=r; } else { if(r<t0) return false; if(r<t1) t1=r; } return true; };
      return cl(-dx,x0-w)&&cl(dx,e-x0)&&cl(-dy,y0-s)&&cl(dy,n-y0); }
    function _geomInBox(g,w,e,s,n){ if(!g) return false;
      if(Array.isArray(g.geometries)) return g.geometries.some(x=>_geomInBox(x,w,e,s,n));
      const parts=_posParts(g.coordinates,[]); if(!parts.length) return false;
      const joined=_jointed(g.type);
      const inside=p=>!!p&&p.length>=2&&p[0]>=w&&p[0]<=e&&p[1]>=s&&p[1]<=n;
      for(let k=0;k<parts.length;k++){ const part=parts[k];
        for(let i=0;i<part.length;i++){ if(inside(part[i])) return true;
          if(joined&&i>0){ const a=part[i-1],b=part[i];
            if(a&&b&&_segBox(a[0],a[1],b[0],b[1],w,e,s,n)) return true; } } }
      /* a polygon can CONTAIN the whole box: no vertex of it is inside and no edge of it crosses */
      if(/Polygon/.test(String(g.type||''))){ try{ return !!window._imPipGeo(w,s,g); }catch(_){ return false; } }
      return false; }
    function _srcFeatsIn(srcId,bounds){ try{ const d=GE().layers.sourceData(srcId); if(!d||!Array.isArray(d.features)) return null;
      return _featsIn(d.features,bounds); }catch(_){ return null; } }
    function _featsIn(features,bounds){ try{
      const b=bounds||GE().camera.getBounds(); const w=b.getWest?b.getWest():b[0][0], e=b.getEast?b.getEast():b[1][0], so=b.getSouth?b.getSouth():b[0][1], n=b.getNorth?b.getNorth():b[1][1];
      return features.filter(f=>{ try{ return _geomInBox(f&&f.geometry,w,e,so,n); }catch(_){ return false; } }); }catch(_){ return null; } }
    function register(id,impl){ REG[id]=impl||{}; }
    function list(){ return Object.keys(REG); }
    function activeIds(){ return Object.keys(REG).filter(id=>{ try{ const r=REG[id]; return r.on?!!r.on():isOn(id); }catch(_){ return false; } }); }
    /* ══ ⚠⚠⚠ (#729) ライセンスが、人にしか読めない文の中に在った ═══════════════════════════════
       MEASURED before this round: `source()` was the ONLY thing a registration said about where its
       numbers come from, and it said it as a SENTENCE. The `ships` row read
       「aisstream.io / Digitraffic (Fintraffic, CC BY 4.0) AIS」 — a REDISTRIBUTION OBLIGATION spelled
       inside prose — so 「この数字はどの条件で使えるか」 could be answered by a human reading that
       line and by nothing else: Atlas was handed the same sentence (js/gis-atlas.js prefetch()
       `quantity.attribution`), and no gate, no planner and no export could tell CC BY 4.0 from the
       word 「AIS」 beside it.
       ⇒ A REGISTRATION STATES ITS PROVENANCE AS VALUES. This is the `measure`→`text` precedent
       twenty lines down (#R763) applied to credit: `rights` carries publisher / licence / terms as
       VALUES, in the vocabulary js/data-governance.js is the single owner of, and the sentence is
       never parsed back out of.
       ⚠ THE SENTENCE IS NOT DELETED AND NOT REWRITTEN. `source()` has readers (js/gis-atlas.js:354,
       context() below → Atlas state, js/atlas-console.js `layerData`), and #R510's parenthetical is
       how a reader with no GIS chunk loaded sees the obligation at all — the kernel lives behind the
       lazy `gisCore` chunk (js/lazy-modules.js), so a display that REQUIRED it would show the terms
       only to readers who had opened a GIS panel. So the row keeps its line and the values are
       stated beside it; what the values buy is that a machine can now answer on what terms.
       ⚠ WHICH ROWS STATE IT IS DISCOVERED, NOT LISTED (.agents/rules/no-ad-hoc-hardcoding.md §2-4):
       `rights` is read off whatever registration carries it, here and in js/gis-atlas.js, and a row
       that says nothing is `undeclared` rather than unlicensed.
       ⚠ AND NOTHING IS WRITTEN THAT THE ROW DID NOT ALREADY STATE. Every publisher and every licence
       below is a value taken from that row's own sentence (or, for `radiation`, from the feed's own
       `sources[]`). A row whose sentence names no terms states no terms — the claim with no author
       this project keeps removing ([[intmap-data-must-not-claim-an-author-it-lacks]]). */
    function rightsOf(id){ const r=REG[id]; if(!r||r.rights==null) return null;
      /* read at CALL time and allowed to be a function, for the reason `holds` is: what a row credits
         changes while it runs (the AIS relay serves one supplier with the reader's own key and two
         without it; the radiation feed credits whichever networks answered). */
      try{ const v=(typeof r.rights==='function')?r.rights():r.rights; return (v&&typeof v==='object')?v:null; }catch(_){ return null; } }
    /* ⚠ THE TERMS REACH THE LINE THE READER ALREADY SEES, AND ONLY FROM THE VALUE. No new surface:
       the licence is appended to the sentence this row has always published, so a row that states no
       licence is byte-identical to before. ⚠ A row whose own sentence already carries those
       characters is not told twice (#R510's `ships` line states CC BY 4.0 inside it). ⚠ THE KERNEL IS
       ASKED, NOT COPIED — a second rule here about which key means 「licence」 is exactly how the
       shipped bundles and the reader-visible credits came to disagree (js/data-governance.js header);
       its absence costs the suffix and never the sentence. */
    function _credited(id,text){
      const rec=rightsOf(id); if(!rec) return text;
      let lic=null;
      try{ const G=window.IntMapDataGovernance;
        if(G){ const r=G.read(rec);
          /* ⚠ ONE SUFFIX CANNOT SPEAK FOR SUPPLIERS ON DIFFERENT TERMS. read() answers the row-wide
             licence when exactly one upstream states one — the right answer for a FILE (「a file is
             only as redistributable as its least permissive part」) and the wrong SENTENCE for a
             credit line naming several networks: 「EURDEP / REM, Safecast · CC BY 4.0」 would state
             Safecast's terms, which nobody stated. Such rows print their terms per supplier where
             the supplier is named (js/radiation-layer.js prints each station's own). */
          const ups=r.upstreams;
          if(!ups||!ups.length||ups.every(u=>u.licence===r.licence)) lic=r.licence; } }catch(_){}
      if(lic==null||lic==='') return text;
      const s=(text==null||text==='')?'':String(text);
      if(s.indexOf(String(lic))>=0) return s;
      return s?(s+' · '+String(lic)):String(lic); }
    function state(id){ const r=REG[id]; if(!r) return null; const g=(fn,fb)=>{ try{ return r[fn]?r[fn]():fb; }catch(_){ return fb; } };
      const row={ id, on:(r.on?!!r.on():isOn(id)), label:g('label',id), time:g('time',null), source:_credited(id,g('source',null)), legend:g('legend',null) };
      /* ⚠ THE FIELD IS ABSENT WHEN NOTHING WAS STATED — `rights:null` would be 「無条件」, which is a
         claim about somebody else's terms. Built in ONE place, for the reason
         [[intmap-object-built-twice-and-hidden-class]] gives. */
      const rt=rightsOf(id); if(rt) row.rights=rt;
      return row; }
    /* ⚠⚠ (#R763) ONE WALK, TWO KINDS OF ANSWER, AND THE ROW CARRIES BOTH. `value` is what it has
       always been — the sentence the reader is shown, which js/atlas-console.js and js/session-tabs.js
       print verbatim — and a row that MEASURED also carries `number`/`unit` (or `code`/`label`), which
       is the part js/gis-sources.js needs and could never get. ⚠ A row with neither door is skipped,
       exactly as before; which rows measure is decided by the registrations, not by a list here.
       ⚠ AND A THROWN SAMPLER IS STILL DISTINCT FROM A MISSING VALUE: `failed` says the row was asked
       and could not answer, so a caller counting holes is not told a failure was a hole.
       ⚠⚠⚠ (#R774) AND 「訊いたが、そこには値が無かった」 IS ALSO ITS OWN ANSWER. Until this round a
       row whose sampler answered null produced NO ROW AT ALL, so this door handed back one silence
       for two facts: 「この登録には訊いた。その地点に値が無い」 and 「そもそも訊ける登録が無い」.
       js/gis-sources.js's probe read that silence as the second and refused whole windows the layer
       could serve everywhere else — the same answer changing with the layer's visibility. So EVERY
       registration that was actually asked now comes back as a row (`asked:true`), with `value`
       present only when there was one. ⚠ THE ROW IS BUILT IN ONE PLACE, not once per road
       ([[intmap-object-built-twice-and-hidden-class]]): a field written on only one of two
       constructions is a field half the callers never see.
       ⚠ NOTHING A READER SEES CHANGES — js/atlas-console.js filters on `value != null` at all three
       of its call sites, and a row without a value carries no sentence to print. */
    async function sampleAt(lng,lat,ids){ const out=[]; const use=(ids&&ids.length)?ids:activeIds();
      for(const id of use){ const r=REG[id]; if(!r||(!r.measure&&!r.sampleAt)) continue;
        const row={ id, label:state(id).label, asked:true };
        try{
          if(r.measure){ const q=await Promise.resolve(r.measure(lng,lat));
            if(q&&typeof q==='object'){ const t=(q.text!=null&&q.text!=='')?q.text:((q.value!=null)?(q.value+(q.unit?(' '+q.unit):'')):q.code);
              if(t!=null&&t!=='') row.value=t;
              if(typeof q.value==='number'&&isFinite(q.value)){ row.number=q.value; if(q.unit!=null) row.unit=q.unit; }
              if(q.quality) row.quality=q.quality;
              if(q.code!=null) row.code=q.code;
              if(q.direction!=null&&isFinite(q.direction)) row.direction=q.direction; } }
          else { const v=await Promise.resolve(r.sampleAt(lng,lat)); if(v!=null&&v!=='') row.value=v; }
        }catch(_){ row.failed=true; }
        out.push(row); }
      return out; }
    function featuresIn(id,bounds){ const r=REG[id]; if(!r||!r.featuresIn) return null; try{ return r.featuresIn(bounds); }catch(_){ return null; } }
    /* ══ ⚠⚠⚠ (#R756) 登録は状態を運べたが、主張は運べなかった ═══════════════════════════════════
       `state()` builds six fields — {id,on,label,time,source,legend} — and every other thing a
       registration below says about ITS OWN DATA died at this door. js/gis-sources.js can only reach
       `completeness:'all'` when the supplier says so, and the ONLY caller of its declare() is the
       upload path further down this file: so every built-in layer was structurally incapable of
       reaching it, and 「この範囲の平均」 over the world's volcanoes came back 「一部かもしれない」
       forever, whatever was actually in the source.
       ⚠ THIS IS NOT A TABLE OF WHICH LAYERS HOLD EVERYTHING. Nothing is listed here: each
       registration states `holds` about itself (or does not), and this door hands over whatever it
       said. A layer added tomorrow declares by existing (.agents/rules/no-ad-hoc-hardcoding.md §2-4).
       ⚠ AND IT IS A SEPARATE DOOR FROM state() ON PURPOSE. state() is what the READER is shown —
        「いま点いているか・いつのものか」 — and a claim about what a source contains is not that.
       ⚠ READ AT CALL TIME. `holds` may be a function, because what a live row holds is not fixed at
       registration; an object is accepted for a row whose answer never changes. */
    function declarationOf(id){ const r=REG[id]; if(!r||r.holds==null) return null;
      try{ const d=(typeof r.holds==='function')?r.holds():r.holds; return (d&&typeof d==='object')?d:null; }catch(_){ return null; } }
    /* 「everything」, in the vocabulary js/gis-sources.js reads extents in. Stated once because two
       rows below say it, and a second literal is a second thing to get wrong. */
    const _HOLDS_WORLD={w:-180,s:-90,e:180,n:90};
    /* (#729) The two publishers six of the rows below credit — the imagery and the point service.
       Stated once for the same reason `_HOLDS_WORLD` is: a second literal is a second thing to get
       wrong, and these are values rather than a table of sources. ⚠ NO LICENCE IS WRITTEN HERE
       BECAUSE NOT ONE OF THOSE SIX SENTENCES STATES ONE, and a licence nobody stated would be worse
       than a silence that can be filled. */
    const _RGT_GIBS_OM={upstreams:[{publisher:'NASA GIBS'},{publisher:'Open-Meteo'}]};
    function context(){ try{ return activeIds().map(id=>{ const s=state(id); if(!s) return null; const bits=[];
        if(s.time) bits.push('time='+s.time); if(s.source) bits.push('source='+s.source);
        try{ const r=REG[id]; if(r.summary){ const sm=r.summary(); if(sm) bits.push(sm); } }catch(_){}
        return s.label+(bits.length?(' ['+bits.join(' · ')+']'):''); }).filter(Boolean); }catch(_){ return []; } }
    /* ---- first registration set: the layers with REAL live data hooks ---- */
    const _ld=k=>{ try{ return (window._imLayerDates&&window._imLayerDates[k])||null; }catch(_){ return null; } };
    /* ⚠ (#R288) `dl-temp` is not a checkbox any more — air temperature is ONE layer with two
       sources (js/weather.js). The registry follows that row, answers from the SAME field the
       picture is drawn from when the forecast source is up, and only falls back to a live point
       request when it cannot (the reanalysis raster has no point-value service). */
    const _wxEC=()=>{ try{ return window.IntMapWeatherEC; }catch(_){ return null; } };
    const _tempSrc=()=>{ try{ const W=_wxEC(); return (W&&W.source)?W.source('ec-temp'):'ecmwf'; }catch(_){ return 'ecmwf'; } };
    const _tempField=(x,y)=>window.IntMapECMWF.valueNow('temperature_2m',y,x);
    register('temp',   { label:()=>L5('Air temperature','気温','Lufttemperatur','Темп. воздуха','Temp. del aire'),
      on:()=>isOn('ec-temp'),
      /* (#R763) both roads state the same quantity: the ECMWF field it is drawn from, and the
         Open-Meteo point reading when no frame is held. °C either way — the unit the upstream
         publishes, not the one the reader picked. */
      measure:(x,y)=>{ try{ if(_tempSrc()!=='merra2'){ const v=_tempField(x,y);
          if(v!=null) return { value:v, unit:'°C', text:(Math.round(v*10)/10)+'°C' }; } }catch(_){}
        return (_tempSrc()==='merra2')?null:_om('temp',x,y); },
      region:_omRegion('temp',(x,y)=>{ try{ return _tempField(x,y); }catch(_){ return null; } },
        ()=>(_tempSrc()==='merra2')?{ ok:false, why:'layer-values-not-numeric', detail:{ id:'temp', from:'merra2-imagery' } }:null),
      time:()=>{ try{ const W=_wxEC(); if(_tempSrc()==='merra2') return (W&&W.month)?W.month('ec-temp'):null;
          return window.IntMapECMWF.validTime(); }catch(_){ return null; } },
      source:()=>(_tempSrc()==='merra2')?'NASA GIBS · MERRA-2':'ECMWF IFS HRES · Open-Meteo',
      /* the two roads credit two different sets of publishers, so the values follow the road the
         same way the sentence above does */
      rights:()=>(_tempSrc()==='merra2')?{publisher:'NASA GIBS'}:{upstreams:[{publisher:'ECMWF'},{publisher:'Open-Meteo'}]} });
    /* ⚠⚠ POPULATION AS VALUES (js/population-grid.js). The 「人口密度（グリッド）」 checkbox is GPW
       IMAGERY from NASA GIBS — colours — so nothing could read a population out of it. This row is the
       NUMBERS, from a different publisher (WorldPop 1 km, 2000–2020), and it says so: it draws nothing
       (`on` is false — there is no picture of it to switch), it is reached only through acquisition, and
       its credit names WorldPop, never GPW. The module is imported when a window is asked for. */
    let _popGrid=null;
    register('population',{ label:()=>IntMapLang.t(HOST.lang,'Population (WorldPop 1 km, values)','人口（WorldPop 1 km・数値）'),
      on:()=>false,
      region:async(req)=>{ if(!_popGrid) _popGrid=(await import('./population-grid.js')).makePopulationGrid(); return _popGrid.region(req); },
      /* no `time`: the year is the request's (acquire.time, 2000–2020); the answer's coverage names it */
      source:()=>'WorldPop (University of Southampton) · CC BY 4.0',
      rights:()=>({publisher:'WorldPop (University of Southampton) & CIESIN, Columbia University',licence:'CC BY 4.0',licenceUrl:'https://creativecommons.org/licenses/by/4.0/'}) });
    register('sst',    { label:()=>L5('Sea surface temp','海面水温','Meerestemperatur','Темп. моря','Temp. del mar'), measure:(x,y)=>_om('sst',x,y), region:_omRegion('sst'), time:()=>_ld('sst'), source:()=>'NASA GIBS / Open-Meteo marine', rights:()=>_RGT_GIBS_OM });
    /* ⚠ (#R302) THE WIND ANSWERS FROM THE FIELD THAT IS ON SCREEN, THE WAY `temp` ABOVE DOES.
       This row asked api.open-meteo.com for a point value while the ECMWF field the particles and the
       colour slot are drawn from was already decoded IN RAM — a live 「now」 reading from a different
       hour, printed under a picture of another one. That is precisely what #R276 forbade
       (「地図上の地点値は、表示中のレイヤー・モデル・時刻と同じデータから取得する」); #R288 fixed the `temp`
       row against it and this one alone was never carried over.
       ⚠ `window.Wind.sampleAt` IS that field — `IntMapECMWF.sampler('wind_u_component_10m').uv`, through
       the single accessor js/map-readout.js's corner already reads (js/weather.js) — so the bearing and
       the frame's own hour come with it instead of the u/v maths being written a second time here.
       Open-Meteo stays as the fallback for when no frame is held: the layer off, or the first one still
       downloading. `time` is null on that path because an Open-Meteo `current=` reading is not of the
       hour the axis is standing on. */
    const _WIND_VAR='wind_u_component_10m';
    const _windFld=()=>{ try{ return !!(window.IntMapECMWF&&window.IntMapECMWF.sampler(_WIND_VAR)); }catch(_){ return false; } };
    /* the field the particles are drawn from, read in ONE place for both of the row's roads below */
    const _windAt=(x,y)=>{ try{ return window.Wind.sampleAt(x,y); }catch(_){ return null; } };
    register('wind',   { label:()=>L5('Wind','風','Wind','Ветер','Viento'),
      /* ⚠ (#R763) THE VALUE IS THE SPEED IN m/s, WHICH IS NOT WHAT THE READER IS SHOWN. fmtWindSpeed
         honours the reader's chosen unit (km/h, kt, mph), and a zonal mean computed out of whichever
         one they last clicked would be a different number for the same wind. So `text` stays exactly
         what it was — formatted speed, compass word, bearing — and `value` is the field's own m/s,
         with the bearing beside it rather than inside the sentence. */
      measure:(x,y)=>{ try{ const w=_windAt(x,y);
          if(w&&isFinite(w.speed)){ const sp=_fmtWind(w.speed);
            /* (#R289) one compass table for the whole app — the word, not just the number */
            const card=(()=>{ try{ return window.IntMapCompass.point(w.dir,HOST.lang,8); }catch(_){ return ''; } })();
            return { value:w.speed, unit:'m/s', direction:w.dir, text:sp+' '+(card?(card+' '):'')+'@'+Math.round(w.dir)+'°' }; } }catch(_){}
        return _om('wind',x,y); },
      region:_omRegion('wind',(x,y)=>{ const w=_windAt(x,y); return (w&&isFinite(w.speed))?w.speed:null; }),
      time:()=>{ try{ return _windFld()?window.IntMapECMWF.validTime():null; }catch(_){ return null; } },
      source:()=>_windFld()?'ECMWF IFS HRES · Open-Meteo':'Open-Meteo',
      rights:()=>_windFld()?{upstreams:[{publisher:'ECMWF'},{publisher:'Open-Meteo'}]}:{publisher:'Open-Meteo'} });
    register('precip', { label:()=>L5('Precipitation','降水','Niederschlag','Осадки','Precipitación'), measure:(x,y)=>_om('precip',x,y), region:_omRegion('precip'), time:()=>_ld('precip'), source:()=>'NASA GIBS (IMERG) / Open-Meteo', rights:()=>_RGT_GIBS_OM });
    register('snow',   { label:()=>L5('Snow & ice','積雪・氷','Schnee & Eis','Снег и лёд','Nieve y hielo'), measure:(x,y)=>_om('snow',x,y), region:_omRegion('snow'), time:()=>_ld('snow'), source:()=>'NASA GIBS / Open-Meteo', rights:()=>_RGT_GIBS_OM });
    register('aod',    { label:()=>L5('Aerosol / haze','エアロゾル','Aerosol','Аэрозоль','Aerosol'), measure:(x,y)=>_om('aod',x,y), region:_omRegion('aod'), time:()=>_ld('aod'), source:()=>'NASA GIBS / Open-Meteo air-quality', rights:()=>_RGT_GIBS_OM });
    register('no2',    { label:()=>'NO₂', measure:(x,y)=>_om('no2',x,y), region:_omRegion('no2'), time:()=>_ld('no2'), source:()=>'NASA GIBS / Open-Meteo air-quality', rights:()=>_RGT_GIBS_OM });
    register('co',     { label:()=>'CO', measure:(x,y)=>_om('co',x,y), region:_omRegion('co'), time:()=>_ld('co'), source:()=>'NASA GIBS / Open-Meteo air-quality', rights:()=>_RGT_GIBS_OM });
    register('climate',{ label:()=>L5('Köppen climate','ケッペン気候区分','Köppen-Klima','Климат Кёппена','Clima de Köppen'),
      /* (#R245) one climate-name lookup for the whole app — see window.kName in js/data-layers.js */
      /* ⚠ (#R763) A CLASSIFICATION IS NOT A MEASUREMENT, AND IT STATES SO BY HAVING A `code` AND NO
         `value`. 「Cfa」 is a stable identifier an analysis may group and count by; 「温暖湿潤気候」 is
         the name in the reader's language and changes when they change it. Collapsing the two into
         one string is how 「気候区分ごとの面積」 became a question this layer could not answer. */
      measure:(x,y)=>{ try{ const c=window.sampleKoppenAt&&window.sampleKoppenAt(x,y); if(!c) return null; const nm=window.kName&&window.kName(c);
          return { code:c, label:(nm&&nm!==c)?nm:null, text:c+((nm&&nm!==c)?(' · '+nm):'') }; }catch(_){ return null; } },
      time:()=>{ try{ return window._koppenPeriod||null; }catch(_){ return null; } }, source:()=>'Beck et al. Köppen-Geiger', rights:()=>({publisher:'Beck et al.'}) });
    register('webcams',{ label:()=>L5('Live cameras','ライブカメラ','Live-Kameras','Камеры','Cámaras en vivo'),
      featuresIn:b=>_srcFeatsIn('webcams-src',b), summary:()=>{ const f=_srcFeatsIn('webcams-src',null); return f?(f.length+' '+L5('in view','表示範囲内','im Blick','в поле зрения','a la vista')):null; }, source:()=>'OSM/DOT public cams' });
    register('news',   { label:()=>L5('News points','ニュース地点','Nachrichtenpunkte','Точки новостей','Puntos de noticias'),
      on:()=>{ const f=_srcFeatsIn('news-points',null); return !!(f&&f.length); },
      featuresIn:b=>_srcFeatsIn('news-points',b), summary:()=>{ const f=_srcFeatsIn('news-points',null); return f?(f.length+' '+L5('in view','表示範囲内','im Blick','в поле зрения','a la vista')):null; } });
    register('volcanoes',{ label:()=>L5('Volcanoes','火山','Vulkane','Вулканы','Volcanes'), on:()=>{ try{ return !!(GE().layers.has('volc2-pt')&&GE().layers.getLayout('volc2-pt','visibility')!=='none'); }catch(_){ return false; } },
      featuresIn:b=>_srcFeatsIn('volc2-src',b),
      /* ⚠ (#R756) THE SOURCE HOLDS THE WHOLE FILE, AND THAT IS WHY IT MAY SAY SO. js/beta-overlays.js
         loads data/volcanoes_gvp.json once and writes the ENTIRE collection into volc2-src; the
         reader's era and type filters are paint expressions on the layers, so nothing ever narrows
         what the source contains. ⚠ `live` IS LEFT UNSTATED rather than written false: the volcano
         STATUSES are refreshed from observatory bulletins onto these same features, so 「更新されない
         保持だ」 would be a claim this row cannot make — the membership is fixed, the properties are
         not, and js/gis-sources.js reads a missing `live` as 「述べていない」. */
      holds:()=>({extent:_HOLDS_WORLD,complete:true,viewBound:false}),
      /* (#R763) the document, without the map — see featuresOf in js/beta-overlays.js */
      load:()=>window.IntMapBeta.featuresOf('volcanoes'), source:()=>'Smithsonian GVP', rights:()=>({publisher:'Smithsonian GVP'}) });
    register('heritage',{ label:()=>L5('World Heritage','世界遺産','Welterbe','Всемирное наследие','Patrimonio Mundial'),
      on:()=>{ try{ return !!(GE().layers.has('whs-pt')&&GE().layers.getLayout('whs-pt','visibility')!=='none'); }catch(_){ return false; } },
      featuresIn:b=>_srcFeatsIn('whs-src',b),
      /* ⚠ (#R756) EVERY POINT OF THE SHIPPED DOCUMENT IS IN THE SOURCE. whsBuild() walks the whole
         `points` array of the bundled file and writes all of it; the category switches the reader
         flicks are paint filters, and the language rebuild makes a new collection with the same
         membership. `live:false` is therefore a statement and not a default — a holding nothing
         refreshes cannot be a holding refreshed for the camera, which is the one thing
         js/gis-sources.js needs to tell `all` apart from 「たまたま画面内が全部だった」. */
      holds:()=>({extent:_HOLDS_WORLD,complete:true,viewBound:false,live:false}),
      load:()=>window.IntMapBeta.featuresOf('heritage'),
      source:()=>'UNESCO World Heritage Centre', rights:()=>({publisher:'UNESCO World Heritage Centre'}) });
    /* (#R585) MEASURED radiation, so that 「いま画面に見えている観測局は？」 has an answer. The
       summary states the RANGE rather than a count: with ~8,500 stations on the map the number in
       view says nothing, while «71–140 nSv/h» is the reading a person actually wanted. `source`
       names the networks that answered, because which ones did is not fixed. */
    register('radiation',{ label:()=>L5('Measured radiation','実測放射線','Gemessene Strahlung','Измеренная радиация','Radiación medida'),
      on:()=>{ try{ return !!(GE().layers.has('imrad-obs-pt')&&GE().layers.getLayout('imrad-obs-pt','visibility')!=='none'); }catch(_){ return false; } },
      featuresIn:b=>_srcFeatsIn('imrad-obs-src',b),
      summary:()=>{ try{ const f=_srcFeatsIn('imrad-obs-src',null)||[]; const v=f.map(x=>x&&x.properties&&x.properties.v).filter(x=>typeof x==='number');
        if(!v.length) return null; return Math.min.apply(null,v)+'–'+Math.max.apply(null,v)+' nSv/h ('+v.length+')'; }catch(_){ return null; } },
      source:()=>_radNets().map(s=>s.attribution||s.name).join(', ')||null,
      /* ⚠ (#729) THE FEED ALREADY CARRIED THE TERMS PER NETWORK — js/radiation-layer.js prints
         「attribution · licence」 in every station popup — and this row threw the licence away on its
         way to "source()". The values are the feed's own, network by network; nothing is written
         here that a network did not state. */
      rights:()=>{ const n=_radNets(); return n.length?{upstreams:n.map(s=>({publisher:s.name,credit:s.attribution||s.name,licence:s.licence||null}))}:null; } });
    register('elevation',{ label:()=>L5('Elevation','標高','Höhe','Высота','Elevación'), on:()=>true,
      /* (#R763) the DEM answers in metres; the rounding is the display's, not the field's. */
      measure:(x,y)=>{
        const quality={state:'unavailable',requestedLevel:null,sourceLevel:null};
        const value=demElevAt(x,y,null,null,0,quality);
        if(value==null) return {quality};
        const text=Math.round(value)+' m'+(quality.state==='coarser'?L5(' (coarser DEM estimate)','（粗い標高データからの推定）'):'');
        return {value,unit:'m',text,quality};
      },
      source:()=>'Mapzen/AWS terrarium DEM', rights:()=>({upstreams:[{publisher:'Mapzen'},{publisher:'AWS'}]}) });
    /* ---- (#R120) live traffic layers — the REAL features currently on the map (same geojson the symbols paint) ---- */
    /* (#729) read once, answered twice — see the `ships` and `radiation` rows below */
    const _aisOwnKey=()=>{ let own=''; try{ own=localStorage.getItem('intmap_ais_key')||''; }catch(_){} return !!own; };
    const _radNets=()=>{ try{ return (window.IntMapRadiationObs.sources()||[]).filter(s=>s.read); }catch(_){ return []; } };
    const _lyrVis=id=>{ try{ return !!(GE().layers.has(id)&&GE().layers.getLayout(id,'visibility')==='visible'); }catch(_){ return false; } };
    /* (remove-synthetic-planes) the aircraft ON THE MAP are the GPU cloud's — js/aviation-live.js
       snapshotFor() reads the very buffers the renderer draws. The `src-planes` GeoJSON this row used to
       read belonged to the per-browser airplanes.live sweep, which is removed; since #R341 it had held
       nothing, so this row answered 「no aircraft」 over a sky full of them. */
    const _av=()=>{ try{ return window.IntMapAviation||null; }catch(_){ return null; } };
    const _acFeats=()=>{ try{ const A=_av(); if(!A||!A.isOn()) return null;
      return (A.snapshotFor(Infinity)||[]).map(a=>({ type:'Feature', geometry:{type:'Point',coordinates:[a.lon,a.lat]},
        properties:{ hex:a.hex, altFt:a.altFt, track:a.track } })); }catch(_){ return null; } };
    const _acCredit=()=>{ try{ const s=_av()&&_av().stats(); return (s&&(s.attribution||s.provider))||''; }catch(_){ return ''; } };
    register('aircraft',{ label:()=>L5('Live aircraft','航空機（リアルタイム）','Live-Flugverkehr','Самолёты (онлайн)','Aviones en vivo'),
      on:()=>{ try{ const A=_av(); return !!(A&&A.isOn()); }catch(_){ return false; } },
      featuresIn:b=>{ const f=_acFeats(); return f?_featsIn(f,b):null; },
      /* ⚠ (#R756) THE OPPOSITE STATEMENT, AND IT IS EXACTLY AS IMPORTANT. js/aviation-live.js's drawn
         set is filled by the feed's world channel and by the CAMERA'S rectangle, so what is on the map
         is never the world's traffic. Saying so is what makes an analysis
         over it read 「表示範囲に限られる」 instead of 「宣言が無い」: two different silences. */
      holds:()=>({complete:false,viewBound:true,live:true}),
      summary:()=>{ const a=_acFeats(); const f=a?_featsIn(a,null):null; return f?(f.length+' '+L5('in view','表示範囲内','im Blick','в поле зрения','a la vista')):null; },
      /* the provider the feed names in x-intmap-attribution (ODbL requires it), never a literal */
      source:()=>{ const c=_acCredit(); return c?(c+' · ADS-B'):'ADS-B'; }, rights:()=>{ const c=_acCredit(); return c?{publisher:c}:null; } });
    register('ships',{ label:()=>L5('Live ships','船舶（リアルタイム）','Live-Schiffe','Суда (онлайн)','Barcos en vivo'),
      on:()=>_lyrVis('lyr-ships'), featuresIn:b=>_srcFeatsIn('src-ships',b),
      /* ⚠ (#R756) THE AIS SUBSCRIPTION CARRIES THE CAMERA'S BOX (js/data-layers.js aisBBox), and the
         relay is asked with the same `bbox`, so what is held is 「いま見ている海域の船」. */
      holds:()=>({complete:false,viewBound:true,live:true}),
      summary:()=>{ const f=_srcFeatsIn('src-ships',null); return f?(f.length+' '+L5('in view','表示範囲内','im Blick','в поле зрения','a la vista')):null; },
      /* (#R510) with the reader's own key the browser streams aisstream.io directly; without one the
         shared relay serves aisstream.io AND Digitraffic (CC BY 4.0 — naming it is an obligation) */
      /* ⚠ ONE READ OF THE KEY, TWO ANSWERS FROM IT. The sentence and the values must not be able to
         credit different suppliers, and that is a 「同じ判断を2か所に持たせない」
         (.agents/rules/no-ad-hoc-hardcoding.md §2-3) rather than a tidy-up. */
      source:()=>_aisOwnKey()?'aisstream.io AIS':'aisstream.io / Digitraffic (Fintraffic, CC BY 4.0) AIS',
      /* ⚠⚠⚠ (#729) THE OBLIGATION IS A VALUE NOW, AND IT IS ATTACHED TO THE SUPPLIER THAT IMPOSES
         IT. 「CC BY 4.0」 belonged to Digitraffic alone, so a row-level licence would state terms
         aisstream.io never published — js/data-governance.js read() takes the file-wide answer from
         the upstreams itself (「the strictest obligation wins」), which is a rule this row must not
         hold a second copy of. "attribution:true" is 「表記が再配布の条件か」 and is exactly what the
         comment above has said since #R510; the sentence keeps the parenthetical, so a reader whose
         session never loaded the GIS chunk still sees the credit. */
      rights:()=>_aisOwnKey()?{publisher:'aisstream.io',credit:'aisstream.io AIS'}
        :{upstreams:[{publisher:'aisstream.io',credit:'aisstream.io AIS'},
                     {publisher:'Digitraffic (Fintraffic)',attribution:true,licence:'CC BY 4.0'}]} });
    /* (#R184) live satellites. Unlike the two above, this one does NOT read the source back out of the
       renderer: the layer's own state() is authoritative (a GeoJSON source's data is not readable in
       MapLibre 5 — #R183), and "how many are above the horizon from here" is the meaningful count. */
    register('satellites',{ label:()=>L5('Live satellites','人工衛星（リアルタイム）','Live-Satelliten','Спутники (онлайн)','Satélites en vivo'),
      on:()=>{ try{ return !!(window.IntMapSatellites&&window.IntMapSatellites.isOn()); }catch(_){ return false; } },
      featuresIn:b=>_srcFeatsIn('src-sats',b),
      summary:()=>{ try{ const s=window.IntMapSatellites&&window.IntMapSatellites.state(); if(!s) return null;
          return s.drawn+' / '+s.catalogue+' '+L5('tracked','追跡中','verfolgt','отслеживается','en seguimiento'); }catch(_){ return null; } },
      source:()=>'CelesTrak GP · SGP4/SDP4', rights:()=>({publisher:'CelesTrak'}) });
    /* ---- (#R120/#R121) country choropleths — the value of every VISIBLE choropleth family at a point.
       Core stat fills go through window.choroValueAt (countryStats; R121: works OFF-SCREEN too via
       point-in-polygon over countryGeo), the World-Bank beta fills carry their raw value in the feature
       properties (R121: PIP over the source data when the point is off screen), and the ~40 bx World-Bank
       choropleths report through window._imBxChoroValueAt (registered by their own module). ---- */
    /* shared point-in-polygon (Polygon/MultiPolygon with holes) — also used by choroValueAt & the bx module */
    /* ⚠⚠ (#R671) IT READ EVERY VERTEX OF EVERY SHAPE, EVERY TIME. Five call sites share this one
       predicate — js/data-layers.js's `choroValueAt`, this file's World-Bank fallback below,
       js/layer-packs.js's `offsetAt`, js/wb-layers.js's `_imBxChoroValueAt` and js/datacenters.js's
       "which country is this card in" — and the heaviest of them walks `countryGeo`: 258 features and
       ~548,000 vertices once the idle swap to the 10 m outlines lands (that count is measured in
       js/countries-ui.js:470). On the main thread, for every hover readout and every mobile moveend.
       A bounding box answers "no" for nearly all of it without touching a single ring.
       ⚠ THE ANSWER DOES NOT CHANGE — THE BOX ONLY EVER SAYS NO. Being inside a box proves nothing, so a
       point in the box still goes through exactly the ray-cast below. Rejection is EXACT for this
       algorithm: outside the y-span no edge can satisfy `(yi>y)!==(yj>y)`, and left of the x-span every
       crossing edge passes the `x < …` test, which for a closed ring is an even number of toggles. So no
       true hit can be discarded — including across the antimeridian, where Natural Earth clips Russia,
       Fiji and the USA at ±180 and the box merely becomes the whole world (the rejection stops helping,
       it never becomes wrong). Holes need no box of their own: a hole lies inside its own outer ring.
       The boxes are memoised on the coordinate ARRAYS THEMSELVES, so when `countryGeo` is replaced by the
       10 m data the old arrays — and their boxes — are unreachable and collected. There is nothing to
       invalidate by hand, which is the whole reason the key is the array and not a feature id. (These
       arrays come from parsed GeoJSON and are never edited in place; a changed length is caught anyway.) */
    const _bbCache=new WeakMap();
    /* ⚠ A SHAPE WITH ONE UNUSABLE COORDINATE GETS NO BOX AT ALL — `{bad:1}`, and the old full walk decides.
       MEASURED by tests/layer-waves-checks.test.mjs #R577 ① against the naive walk: a ring containing [NaN,NaN] (or [null,null], which
       JSON.parse produces from a truncated file) breaks the "a closed ring crosses a ray an even number of
       times" identity the rejection rests on — the NaN edges silently drop out of the count, so such a ring
       CAN report "inside" for a point far outside the box its finite vertices span. Refusing to box it is
       the only answer that cannot change what the predicate says. */
    const _bbCalc=a=>{ const p0=a[0]; if(!p0||!p0.length) return {bad:1};
      let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      if(typeof p0[0]==='number'){ for(let i=0;i<a.length;i++){ const p=a[i]; if(!p) return {bad:1};   /* a ring of positions */
          const px=p[0],py=p[1]; if(!Number.isFinite(px)||!Number.isFinite(py)) return {bad:1};
          if(px<x0)x0=px; if(px>x1)x1=px; if(py<y0)y0=py; if(py>y1)y1=py; } }
      else { for(let i=0;i<a.length;i++){ const s=_bbOf(a[i]); if(!s) return {bad:1};   /* rings of a polygon / parts of a multipolygon */
          if(s.x0<x0)x0=s.x0; if(s.x1>x1)x1=s.x1; if(s.y0<y0)y0=s.y0; if(s.y1>y1)y1=s.y1; } }
      return (x0<=x1&&y0<=y1)?{x0,y0,x1,y1}:{bad:1}; };
    const _bbOf=a=>{ if(!a||!a.length) return null; const c=_bbCache.get(a); if(c&&c.n===a.length) return c.bad?null:c;
      const b=_bbCalc(a); b.n=a.length; _bbCache.set(a,b); return b.bad?null:b; };
    const _bbOut=(x,y,b)=>!!b&&(x<b.x0||x>b.x1||y<b.y0||y>b.y1);
    window._imPipGeo=function(x,y,g){ const ring=r=>{ let ins=false; for(let i=0,j=r.length-1;i<r.length;j=i++){ const xi=r[i][0],yi=r[i][1],xj=r[j][0],yj=r[j][1]; if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/((yj-yi)||1e-12)+xi)) ins=!ins; } return ins; };
      const poly=p=>{ if(!p||!p.length||_bbOut(x,y,_bbOf(p))||!ring(p[0])) return false; for(let k=1;k<p.length;k++){ if(ring(p[k])) return false; } return true; };
      try{ if(!g) return false; if(g.type==='Polygon') return poly(g.coordinates);
        /* the whole shape first, then each part: one box rejects an archipelago's every island at once */
        if(g.type==='MultiPolygon') return _bbOut(x,y,_bbOf(g.coordinates))?false:g.coordinates.some(poly); }catch(_){} return false; };
    const _CHF=['pop','hdi','dem','milSpend','milSpendGDP','gdppc','tfr'].map(id=>id+'-fill');
    const _srcData=sid=>{ try{ const d=GE().layers.sourceData(sid); return (d&&d.features)?d:null; }catch(_){ return null; } };
    register('choropleth',{ label:()=>L5('Country choropleth','国別コロプレス','Länder-Choroplethe','Хороплет по странам','Coropleta por países'),
      on:()=>_CHF.some(_lyrVis)||!!(window._imBxChoroOn&&window._imBxChoroOn()),
      sampleAt:(x,y)=>{ const outs=[];
        try{ const v=window.choroValueAt&&window.choroValueAt(x,y); if(v) outs.push(v); }catch(_){}
        try{ const bx=window._imBxChoroValueAt&&window._imBxChoroValueAt(x,y); if(bx&&bx.length) outs.push.apply(outs,bx.slice(0,4)); }catch(_){}
        return outs.length?outs.join(' | '):null; }, source:()=>'World Bank / SIPRI / UNDP',
      rights:()=>({upstreams:[{publisher:'World Bank'},{publisher:'SIPRI'},{publisher:'UNDP'}]}) });
    /* ---- (#R121) more REAL feature layers on the contract ---- */
    register('earthquakes',{ label:()=>L5('Earthquakes','地震','Erdbeben','Землетрясения','Terremotos'),
      on:()=>_lyrVis('eq-pt'), featuresIn:b=>_srcFeatsIn('src-eq',b),
      summary:()=>{ const f=_srcFeatsIn('src-eq',null); if(!f) return null; let mx=null; f.forEach(q=>{ const m=q.properties&&+q.properties.mag; if(m!=null&&isFinite(m)&&(mx==null||m>mx)) mx=m; });
        return f.length+' '+L5('in view','表示範囲内','im Blick','в поле зрения','a la vista')+(mx!=null?(' · max M'+mx.toFixed(1)):''); }, source:()=>'USGS', rights:()=>({publisher:'USGS'}) });
    register('datacenters',{ label:()=>L5('Data centers & AI infra','データセンター・AIインフラ','Rechenzentren & KI-Infrastruktur','Дата-центры и ИИ-инфраструктура','Centros de datos e infra de IA'),
      on:()=>_lyrVis('dc-pt'), featuresIn:b=>_srcFeatsIn('dc-src',b),
      summary:()=>{ const f=_srcFeatsIn('dc-src',null); return f?(f.length+' '+L5('in view','表示範囲内','im Blick','в поле зрения','a la vista')):null; } });
    register('pharma',{ label:()=>L5('Pharma manufacturing hubs','製薬・医薬品製造拠点','Pharma-Produktionszentren','Центры фармпроизводства','Centros farmacéuticos'),
      on:()=>_lyrVis('ph-pt'), featuresIn:b=>_srcFeatsIn('ph-src',b),
      /* (#R763) js/layer-packs.js has had this door since #R311 (js/compare.js draws the curated
         half through it, with no row and no toggle involved) — the acquisition layer asks it now too. */
      /* ⚠⚠⚠ (#R783) THIS PROMISE HAD NO WAY TO LOSE. `IntMapBeta2.load(key, cb)` calls the callback
         only when the bundle arrived — the old arms returned silently when the fetch produced no
         features — so a failed bundle left this promise pending FOREVER and whatever awaited the
         acquisition simply never answered (not a refusal, not an error: nothing). #R783 gave
         js/layer-packs.js a door that always settles; this reads that one, and turns «came back with
         nothing» into a named failure the caller can report. */
      load:()=>window.IntMapBeta2.acquireBundle('pharma').then((fc)=>{ if(!fc) throw new Error('bundle-unavailable: pharma'); return fc; }),
      /* ⚠ (#R759) THE THIRD ROW THAT MAY SAY THIS, AND THE AUDIT THAT FOUND IT IS THE POINT. #R756
         built the declaration and two rows used it; this round asked the question of ALL THIRTY
         registrations — what narrows each one — and the answer is that twenty-six of them CANNOT say
         it, because a bbox, a limit, a page, a time window, a zoom or the camera itself is in their
         read path (DEV-NOTES.md #R759 has the table, with the line of code for each). This one has
         none: js/layer-packs.js turns its whole bundled array into the collection and writes all of
         it, and no reader control narrows the source.
         ⚠ 「全部」 IS ABOUT THE HOLDING, NOT ABOUT THE WORLD — the same reading volcanoes and heritage
         take one screen up. The bundled list is a selection somebody made; what this row states is
         that a caller asking for its rows over any window gets every one that is in it. */
      holds:()=>({extent:_HOLDS_WORLD,complete:true,viewBound:false,live:false}),
      summary:()=>{ const f=_srcFeatsIn('ph-src',null); return f?(f.length+' '+L5('in view','表示範囲内','im Blick','в поле зрения','a la vista')):null; } });
    /* (#R121) thermal anomalies (active fires) — REAL pixel count from the same NASA FIRMS/GIBS WMS imagery the
       layer paints: fetch a small GetMap around the point (per day-offset of the user's 24/48/72h window) and
       count non-transparent pixels. 0 = "none detected" (a real answer); fetch failure = null (no data). */
    const _fireCache=new Map();
    async function _fireCount(lng,lat){ const R=20037508.342789244;
      const mx=lng/180*R, my=Math.log(Math.tan((90+lat)*Math.PI/360))/Math.PI*R; if(!isFinite(my)) return null;
      const half=15000, n={'24':2,'48':3,'72':4}[window._thermalWindow||'24']||2, W=96;
      /* one GetMap PER PRODUCT (a combined LAYERS= request fails ENTIRELY with a ServiceException when any one
         product has no shapefile for that day — live-verified with VIIRS_SNPP); the detections are OR-ed into a
         pixel mask so the count matches the UNION the painted layer shows (no sensor double-counting). */
      const days=[]; for(let off=0;off<n;off++) days.push(new Date(Date.now()-off*86400000).toISOString().slice(0,10));
      const key=days[0]+':'+n+':'+Math.round(mx/5000)+','+Math.round(my/5000);
      if(_fireCache.has(key)) return _fireCache.get(key);
      const PRODUCTS=['VIIRS_NOAA20_Thermal_Anomalies_375m_All','VIIRS_SNPP_Thermal_Anomalies_375m_All','MODIS_Terra_Thermal_Anomalies_All','MODIS_Aqua_Thermal_Anomalies_All'];
      const mask=new Uint8Array(W*W); let got=false;
      await Promise.all(days.map(day=>Promise.all(PRODUCTS.map(ly=>new Promise(res=>{ const im=new Image(); im.crossOrigin='anonymous';
        im.onload=()=>{ try{ const cv=document.createElement('canvas'); cv.width=cv.height=W; const cx=cv.getContext('2d',{willReadFrequently:true}); cx.drawImage(im,0,0,W,W); const d=cx.getImageData(0,0,W,W).data;
          for(let i=0;i<W*W;i++){ if(d[i*4+3]>60) mask[i]=1; } got=true; }catch(_){} res(); };
        im.onerror=()=>res();
        im.src='https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS='+ly+'&CRS=EPSG:3857&BBOX='+(mx-half)+','+(my-half)+','+(mx+half)+','+(my+half)+'&WIDTH='+W+'&HEIGHT='+W+'&FORMAT=image/png&TRANSPARENT=TRUE&STYLES=&TIME='+day; })))));
      if(!got) return null;
      let total=0; for(let i=0;i<W*W;i++) total+=mask[i];
      const out= total>0 ? (total+' '+L5('fire pixels within ~15 km','火災ピクセル（約15km圏）','Feuerpixel in ~15 km','пикс. пожаров в ~15 км','píxeles de fuego en ~15 km'))
                         : L5('none detected within ~15 km','約15km圏で検出なし','keine in ~15 km erkannt','не обнаружено в ~15 км','ninguno en ~15 km');
      if(_fireCache.size>60) _fireCache.clear(); _fireCache.set(key,out); return out; }
    register('thermal',{ label:()=>L5('Thermal anomalies (fires)','熱異常（火災）','Thermale Anomalien (Brände)','Тепловые аномалии (пожары)','Anomalías térmicas (incendios)'),
      on:()=>['lyr-thermal','lyr-thermal-1','lyr-thermal-2','lyr-thermal-3'].some(_lyrVis), sampleAt:(x,y)=>_fireCount(x,y),
      time:()=>L5('last','直近','letzte','последние','últimas')+' '+(window._thermalWindow||'24')+' h',
      source:()=>'NASA FIRMS / GIBS (MODIS+VIIRS)', rights:()=>({upstreams:[{publisher:'NASA FIRMS'},{publisher:'NASA GIBS'}]}) });
    /* ⚠ (#R732) THE SHARED WINDOW, BY NAME. `_srcFeatsIn` is the app's one 「この範囲にある地物」
       predicate, and every registered row above reaches it — but a GeoJSON source that no row
       speaks for (a file the reader dropped, a module that draws without registering) had no way
       to. js/gis-layers.js needs exactly this question answered for those sources, and writing a
       second box test there would be the 「同じ判断を2か所に持たせる」 that
       .agents/rules/no-ad-hoc-hardcoding.md §2-3 forbids — the copy would be the one that keeps the
       point-only mistake this round removed. Same argument order and same null meaning (「the
       current view」) as featuresIn above. */
    function featuresInSource(srcId,bounds){ return _srcFeatsIn(srcId,bounds); }
    /* ══ ⚠⚠⚠ (#R763) 表示していないレイヤーを読む扉 ══════════════════════════════════════════════
       `featuresIn` reads what the RENDERER is holding, so a row that has never been switched on has
       nothing to hand over and js/gis-layers.js could not build a supplier for it — docs/GIS-CORE.md
       §5.6 named that as the last camera dependency in the acquisition layer. A registration may now
       state `load`: 「頼まれたら、描かずに自分の保持を全部渡せる」. It is a function returning the
       features (or a promise of them), and the rows that have one are the rows whose data comes from
       a document rather than from the camera.
       ⚠ NOTHING IS LISTED HERE. Which ids can be read undrawn is decided by the registrations.
       ⚠ AND `narrow` EXISTS SO THERE IS ONE ANSWER TO 「この範囲に入っているか」. The drawn road runs
       features through _geomInBox; a loader road with its own predicate would return a different set
       of rows for the same request depending on whether the layer happened to be on screen, which is
       two readers of one contract ([[intmap-two-readers-one-field-list]]) with a map in between. */
    function loaderOf(id){ const r=REG[id]; return (r&&typeof r.load==='function')?(()=>r.load()):null; }
    /* ⚠⚠ WHAT KIND OF ANSWER A ROW GIVES, ASKED OF THE REGISTRATION'S OWN DOORS. js/gis-sources.js
       list() used to decide 「features か格子か」 from whether the RENDERER held a source for the row,
       so a point layer nobody had switched on (earthquakes, ships, news …) was listed as a grid and its
       acquisition was refused for having no `width` — a statement about the camera, not the layer.
       A row that hands features over (`featuresIn` / `load`) and has no per-position value door is a
       features row whether or not it has been drawn; a row with `measure` / `sampleAt` answers
       values. Nothing is listed here: each registration answers by what it registered. */
    /* the window door a registration stated (js/gis-sources.js supply({region})), or null */
    function regionOf(id){ const r=REG[id]; return (r&&typeof r.region==='function')?r.region:null; }
    function payloadOf(id){ const r=REG[id]; if(!r) return null;
      const feats=(typeof r.featuresIn==='function')||(typeof r.load==='function');
      const vals=(typeof r.measure==='function')||(typeof r.sampleAt==='function');
      return (feats&&!vals)?'features':(vals?'values':null); }
    function narrow(features,bounds){ if(!Array.isArray(features)) return null; if(!bounds) return features.slice();
      const b=bounds, w=b.getWest?b.getWest():b[0][0], e=b.getEast?b.getEast():b[1][0], so=b.getSouth?b.getSouth():b[0][1], n=b.getNorth?b.getNorth():b[1][1];
      return features.filter(f=>{ try{ return _geomInBox(f&&f.geometry,w,e,so,n); }catch(_){ return false; } }); }
    /* (layer-descriptor) WHAT A LAYER IS — its declaration (js/layers/<id>.js), asked by its checkbox id or by any id it
       registers here. `declarationOf` (above) is a different question: what a SUPPLIER holds (gis-sources). A module
       that is also evaluated as a script (js/outbreaks.js) reads its own ids through this, since it cannot import. */
    const declaration=(id)=>layerDeclaration(String(id||''));
    return { register, list, active:activeIds, state, sampleAt, featuresIn, featuresInSource, declarationOf, loaderOf, payloadOf, regionOf, narrow, context, declaration };
  })();
}

export function layerSidebar(HOST){
  const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  /* stable closure values (never reassigned) — rebound under their original names so the moved body stays verbatim */
  const layerCbInfo=HOST.layerCbInfo, saveSettings=HOST.saveSettings, renderLayerFavs=HOST.renderLayerFavs;
  window.IntMapLayerSidebar=(function(){
    let sb=null,built=false;
    const isMob=()=>window.IntMapDevice.compact();
    /* ══ (#R253–#R258, #R508, front-mark-outer-context) WHO IS IN FRONT — the sidebar, or the panel being
       used — is decided by js/ui-stack.js (window.IntMapStack), which also orders the floating
       windows among themselves. The reasoning of every round that shaped it moved there with the code. */
    const T=IntMapLang.pick(()=>HOST.lang);
    /* ⚠ (#R459) AN ATTRIBUTE THAT OUTLIVES A LANGUAGE CHANGE NEEDS BOTH HALVES. The text is right the
       moment the element is built; the KEY is what js/app-body.js's updateI18n() re-applies on every
       switch. `tg.title='Layers'` and `st.title='Favorite'` had neither and shipped English in all nine
       languages — invisibly, because scripts/i18n-attr-audit.mjs read only index.html until #R459. */
    const titleKey=(el,k)=>{ try{ el.title=IntMapLang.keyed(HOST.lang)[k]||el.title; }catch(_){} el.setAttribute('data-i18n-title',k); return el; };
    /* (#R70) REBUILT FROM SCRATCH ("単にデフォルトの Layers選択欄を移植するな。一から同じ機能かつ洗練された
       UIで作り直せ。タイル形式にして"): the sidebar no longer adopts/reparents #layer-dropdown. It is its own
       TILE GRID — every layer row of the classic panel becomes a visual tile (preview image via
       IntMapLayerPreviews, full name, ✓ active state, ★ favorite), grouped under the same category headers,
       with live search. The classic dropdown stays untouched in its home (hidden) and remains the single
       source of truth: a tile click toggles the REAL checkbox and dispatches its change event, so every
       existing layer engine, legend, Active-layers chip and Atlas action keeps working unchanged. */
    function css(){ const st=document.createElement('style');
      /* (#R66) DECOUPLED layout ("右サイドバーそのものが覆いかぶさる" report): the MAP cedes the strip itself —
         `.map-container{margin-right:var(--lsr-w)}` (also set INLINE by open()) — and the sidebar merely fills
         the vacated strip as an absolute panel. The map's width never depends on the sidebar's flex/transition
         state, so no failure mode of the panel can ever leave it covering the map: worst case is an empty strip. */
      st.textContent=':root{--lsr-w:min(300px,92vw);}'   /* (#R154/#R159/#R160) smaller default width ("もう少し小さく") — 430→380→340→300 */
        +'body.lsr-avail .operation-room{position:relative;}'
        /* (#R154) LEFT-EDGE drag-resizer — mirror of the left sidebar's #sb-resizer so the right sidebar is
           left-right adjustable too ("左サイドバーと同様に左右に調整"). Grows as the cursor moves LEFT. Desktop only. */
        +'#layer-sidebar-r .lsr-resizer{position:absolute;top:0;left:-3px;width:8px;height:100%;cursor:col-resize;z-index:calc(var(--z-dropdown) - 100);touch-action:none;}'
        +'#layer-sidebar-r .lsr-resizer:hover{background:linear-gradient(to left,transparent,rgba(0,122,255,0.35),transparent);}'
        +'@media'+window.IntMapDevice.COMPACT+'{#layer-sidebar-r .lsr-resizer{display:none;}}'
        /* (#R160) The right sidebar now OVERLAYS the map on DESKTOP too (previously it pushed the map with
           margin-right, which resized + recentred the map = "地図領域の位置が動く"). The map-container keeps its
           fixed full width; the panel slides over the right strip. The right-anchored HUD slides left to clear
           it (rules above). Mobile already overlaid — this just makes desktop match. */
        +'@media'+window.IntMapDevice.COMPACT+'{#layer-sidebar-r{z-index:calc(var(--z-dropdown) + 160);box-shadow:-6px 0 30px rgba(0,0,0,0.32);}#lsr-toggle{display:none !important;}}'
        +'#layer-sidebar-r{position:absolute;top:0;right:0;bottom:0;width:var(--lsr-w);z-index:var(--z-controls);background:var(--sidebar-bg);backdrop-filter:blur(25px) saturate(160%);-webkit-backdrop-filter:blur(25px) saturate(160%);border-left:1px solid rgba(128,128,128,0.18);display:flex;flex-direction:column;box-sizing:border-box;transform:translateX(102%);transition:transform .38s cubic-bezier(0.25,1,0.5,1);min-height:0;pointer-events:none;visibility:hidden;}'
        +'#layer-sidebar-r.open{transform:translateX(0);pointer-events:auto;visibility:visible;}'
        /* ══ (#R191) THE LAYER SIDEBAR FOLLOWS THE APPEARANCE SETTING LIKE EVERY OTHER SURFACE ═══════
           「レイヤーサイドバーは無条件で透過するな。」 The rule above paints it with --sidebar-bg, which
           is rgba(255,255,255,0.85) / rgba(28,28,30,0.85) — translucent in EVERY mode, including
           「不透過（デフォルト）」. Settings › サイドバーの外観 has said Solid / Frosted / More frosted
           since #R33 («全てのUIはこの設定に従うように»), and the left .sidebar has honoured it since
           #R104; this panel was simply never wired to it. Solid now paints the same recessed
           --panel-bg the left sidebar uses (so its rows read as elevated tiles) with the blur off —
           a blur behind an opaque fill is GPU work nobody can see. The two frosted modes keep the
           frosted material above untouched, which is the other half of the instruction: not
           unconditionally opaque either. */
        +'body:not(.sidebar-translucent):not(.sidebar-glass2) #layer-sidebar-r{background:var(--panel-bg,var(--card-bg));backdrop-filter:none;-webkit-backdrop-filter:none;}'
        +'#layer-sidebar-r .lsr-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px 8px;padding-top:max(14px,var(--safe-top));}'
        +'#layer-sidebar-r .lsr-head b{font-size:16px;color:var(--text-main);}'
        +'#layer-sidebar-r .lsr-x{background:none;border:none;font-size:20px;color:var(--text-muted);cursor:pointer;border-radius:8px;padding:2px 8px;}'
        +'#layer-sidebar-r .lsr-x:hover{background:var(--input-bg);color:var(--text-main);}'
        /* (#R70) the sidebar's OWN search pill (it filters the tile grid — the classic dropdown is untouched) */
        +'#layer-sidebar-r .lsr-search{display:block;padding:2px 14px 10px;}'
        +'#layer-sidebar-r .lsr-search input{width:100%;box-sizing:border-box;height:36px;border-radius:18px;border:1px solid rgba(128,128,128,0.28);background:var(--card-bg);color:var(--text-main);font-size:12.5px;padding:0 14px;outline:none;}'
        +'#layer-sidebar-r .lsr-search input:focus{border-color:var(--primary-color);}'
        /* (#R255) 「レイヤー検索欄に入力内容をクリアするボタンを。」 — the pill is the positioning
           context; the button sits inside its right-hand padding and appears only with a query. */
        +'.lsr-search{position:relative;}'
        +'.lsr-search input{padding-right:38px !important;}'
        /* (#R268) 「レイヤー検索欄の×ボタンに背景は不要」 — no disc; hover moves the glyph, not a plate. */
        /* ══ ⚠⚠ (#R270) THE × WAS A CHARACTER NOBODY IN THIS APP'S TYPEFACE DRAWS ══════════════════
           「レイヤー検索欄の×の様子がおかしい。不自然な形の×。」
           MEASURED in the running page: `measureText('×')` returns 9.8027 px at 12 px in EVERY
           family this app names — Inter, Noto Sans JP, system-ui, sans-serif — i.e. none of them has
           the glyph and every one of them falls through to the platform's symbol font. So the mark
           was drawn at a weight, a size and a baseline that belong to no other glyph on the screen,
           and it is a different mark on every operating system. That is the 不自然な形.
           → It is GEOMETRY now: two strokes of one SVG, 1.6 px wide with round caps, centred in the
           box. Exactly symmetric, the same on every platform, and it inherits `currentColor` so the
           hover state is unchanged. */
        +'.lsr-search .lsr-clear{display:none;position:absolute;right:22px;top:50%;transform:translateY(-50%);width:20px;height:20px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--text-muted);cursor:pointer;align-items:center;justify-content:center;line-height:1;}'
        +'.lsr-search .lsr-clear[data-on="1"]{display:flex;}'
        /* (#R273) the mark is a CHARACTER again (see IntMapClearGlyph) — sized and weighted to sit
           in the field the way the app's other close marks sit in their panels */
        +'.lsr-search .lsr-clear{font-size:17px;font-weight:400;line-height:1;}'
        +'.lsr-search .lsr-clear:hover{background:transparent;color:var(--text-main);}'
        +'.lsr-mount .lsr-search .lsr-clear{right:8px;}'
        /* the native WebKit clear button would sit UNDER this one on Chrome (`type=search`), i.e.
           two marks in one place — the other half of 「不自然な形の×」 */
        +'.lsr-search input::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none;display:none;}'
        +'#layer-sidebar-r .lsr-body{flex:1;overflow-y:auto;padding:0 12px 24px;min-height:0;}'
        /* (#R70/#R71) TILE GRID — 3 columns, mercator-true previews (aspect matches the canvas exactly:
           nothing stretched), tightened typography, quieter card chrome ("素人が作ったようなダサい"対策). */
        /* (#R72) category headers: real COLLAPSIBLE section controls (chevron + name + count), normal-case,
           readable size — the old tiny all-caps row read as decoration ("形骸化しており、折りたたみが不可能かつ
           …テキストやフォント、UIがダサい").
           ⚠ (#R313) 「レイヤーカテゴリの見出しをもっと大きく目立つ感じにしろ。」 #R108 had pulled these to
           13.5px/500 ("slightly larger, NOT bold") and at that weight a section title read as one more
           row of the list rather than as the thing the rows hang under. They are titles now — 17px/700,
           with the chevron and the count pill scaled to sit beside a title instead of beside a row.
           ⚠ THE MOBILE SHEET CARRIES ITS OWN COPY of these declarations (css/intmap.css, `.m-sheet
           .lsr-mount .lst-sech`) because this block is injected under an #id selector that never matches
           there — both were moved together. */
        +'#layer-sidebar-r .lst-sech{font-size:17px;font-weight:700;letter-spacing:-0.015em;text-transform:none;color:var(--text-main);margin:20px 0 9px;display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none;padding:4px 2px;border-radius:8px;}'   /* (#R313) a title, not a row */
        +'#layer-sidebar-r .lst-sech:hover{background:var(--input-bg);}'
        +'#layer-sidebar-r .lst-sech .lst-chev{flex:0 0 auto;width:8.5px;height:8.5px;border-right:2px solid var(--text-muted);border-bottom:2px solid var(--text-muted);transform:rotate(45deg);transition:transform .18s ease;position:relative;top:-2px;}'
        +'#layer-sidebar-r .lst-sech.closed .lst-chev{transform:rotate(-45deg);top:0;}'
        +'#layer-sidebar-r .lst-sech .lst-cnt{font-weight:600;font-size:11px;color:var(--text-muted);background:var(--input-bg);border-radius:999px;padding:2px 8px;letter-spacing:0;}'
        +'#layer-sidebar-r .lst-sech::after{content:"";flex:1;height:1px;background:rgba(128,128,128,0.14);}'
        +'#layer-sidebar-r .lst-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}'
        +'#layer-sidebar-r .lst-grid.closed{display:none;}'
        +'#layer-sidebar-r .lst-tile{position:relative;border-radius:11px;overflow:hidden;border:1px solid rgba(128,128,128,0.18);cursor:pointer;background:var(--card-bg);transition:border-color .13s ease,box-shadow .13s ease;-webkit-tap-highlight-color:transparent;}'
        +'#layer-sidebar-r .lst-tile:hover{box-shadow:0 4px 14px rgba(0,0,0,0.20);border-color:rgba(128,128,128,0.38);}'
        +'#layer-sidebar-r .lst-tile.on{border-color:var(--primary-color);box-shadow:0 0 0 1px var(--primary-color);}'
        /* (#R101) shorter tiles per request — flatter preview thumbnail */
        +'#layer-sidebar-r .lst-prev{aspect-ratio:240/96;background-size:cover;background-position:center;background-color:#14212f;border-bottom:1px solid rgba(128,128,128,0.14);}'
        /* (#R72) tile caption: slightly larger, evenly padded, vertically centered within its fixed 2-line box */
        +'#layer-sidebar-r .lst-nm{padding:5px 8px 5px;font-size:11px;font-weight:500;line-height:1.3;color:var(--text-main);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:26px;box-sizing:content-box;text-align:left;overflow-wrap:break-word;}'   /* (#R103) reverted to the original 11px per request */
        /* (#R114) .lst-check ✓ badge removed — the `.on` accent border is the ON-layer highlight now. */
        +'#layer-sidebar-r .lst-star{position:absolute;top:3px;right:3px;width:19px;height:19px;border:none;border-radius:50%;background:rgba(10,14,22,0.5);color:rgba(255,255,255,0.8);font-size:10.5px;line-height:1;cursor:pointer;display:none;align-items:center;justify-content:center;padding:0;}'
        +'#layer-sidebar-r .lst-tile:hover .lst-star,#layer-sidebar-r .lst-star.on{display:flex;}'
        +'#layer-sidebar-r .lst-star.on{color:#ffd60a;}'
        +'#layer-sidebar-r .lst-empty{color:var(--text-muted);font-size:12px;padding:18px 4px;text-align:center;}'
        /* == (#R309) "Base map & labels" IS A LIST OF SWITCHES, NOT A GRID OF PICTURES ============
           「Base map & labelsは、タイル形式ではなく、トグルで行で並べる形式に。サムネイル画像はいらない。」
           Every section of this browser was drawn by the same `buildTiles` loop, so the basics were
           thirteen 3-up cards whose thumbnails are pictures of the map itself — a photograph of «Place
           names» tells a reader nothing that the words do not. The rows keep the `lst-tile` class on
           purpose: `syncTiles`, `filterTiles`, `_setTileOn` and the three rebuild-if-the-count-changed
           guards all query `.lst-tile`, and a second class name would have meant finding every one of
           them. `.lst-row` only re-shapes what the card looks like.
           The switch is the `.wgt-sw` geometry (42x26, 20 px knob, 16 px throw) so the one iOS switch
           this app draws is the same object in the widget deck and here; the ON colour is the panel's
           own `--primary-color`, which is what `.lst-tile.on` already used to say.
           ⚠ Both mounts, exactly as `.lst-toolrow` above does it — the phone sheet builds through the
           SAME `buildTiles(host)`, so a rule written only for the sidebar would leave the sheet with
           thumbnail-less cards. */
        +'#layer-sidebar-r .lst-grid.lst-rows,.lsr-mount .lst-grid.lst-rows{display:flex;flex-direction:column;gap:6px;}'
        +'#layer-sidebar-r .lst-grid.lst-rows.closed,.lsr-mount .lst-grid.lst-rows.closed{display:none;}'
        +'#layer-sidebar-r .lst-tile.lst-row,.lsr-mount .lst-tile.lst-row{display:flex;align-items:center;gap:10px;box-sizing:border-box;min-height:46px;padding:8px 12px;border-radius:12px;overflow:visible;}'
        /* ⚠ the accent RING is what a picture card needs to say "on" from across a grid. A row says it
           with the switch, so the ring would be a second, louder voice for the same fact. */
        +'#layer-sidebar-r .lst-tile.lst-row.on,.lsr-mount .lst-tile.lst-row.on{border-color:rgba(128,128,128,0.18);box-shadow:none;}'
        +'#layer-sidebar-r .lst-tile.lst-row:hover,.lsr-mount .lst-tile.lst-row:hover{box-shadow:none;border-color:rgba(128,128,128,0.38);background:var(--input-bg);}'
        +'#layer-sidebar-r .lst-tile.lst-row .lst-nm,.lsr-mount .lst-tile.lst-row .lst-nm{flex:1;min-width:0;padding:0;min-height:0;font-size:12.5px;}'
        +'#layer-sidebar-r .lst-tile.lst-row .lst-star,.lsr-mount .lst-tile.lst-row .lst-star{position:static;flex:0 0 auto;background:transparent;color:var(--text-muted);width:20px;height:20px;font-size:12px;}'
        +'#layer-sidebar-r .lst-tile.lst-row .lst-star.on,.lsr-mount .lst-tile.lst-row .lst-star.on{color:#ffd60a;}'
        +'#layer-sidebar-r .lst-sw,.lsr-mount .lst-sw{position:relative;flex:0 0 auto;width:42px;height:26px;border-radius:13px;background:rgba(128,128,128,0.32);transition:background .16s;pointer-events:none;}'
        +'#layer-sidebar-r .lst-tile.on .lst-sw,.lsr-mount .lst-tile.on .lst-sw{background:var(--primary-fill);}'
        +'#layer-sidebar-r .lst-sw i,.lsr-mount .lst-sw i{position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:10px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,0.28);transition:transform .16s cubic-bezier(0.2,0.7,0.2,1);}'
        +'#layer-sidebar-r .lst-tile.on .lst-sw i,.lsr-mount .lst-tile.on .lst-sw i{transform:translateX(16px);}'
        /* ══ ⚠⚠ (#R483) 「基本表示の、カスタムにしたときに出てくる選択肢は、もっと縦方向をコンパクトに。」 ═══
           The eleven `.lst-basic` rows are the SUB-choices of one of the three modes above them, and they
           are the only rows a reader ever sees eleven of at once — 46 px each put the bottom of the list
           past the fold on every phone. They compact; the three `.lst-mode` rows above them do NOT.
           ⚠ THAT SPLIT IS THE WHOLE POINT OF SCOPING THIS TO `.lst-basic`. The note on `.lst-sw` above
           states a standing rule — the 42×26 / 20 px knob / 16 px throw switch is ONE object shared with
           the widget deck's `.wgt-sw`, and shrinking the base rule would have silently resized that too.
           A sub-option's switch is a smaller instance of the same shape (34×21 / 15 px knob / 13 px throw:
           the same 3 px inset all round, so 34−3−15−3 = 13), not a different switch.
           ⚠ The row gap is a flex `gap` on the shared grid, which cannot differ per child — the negative
           margin BETWEEN two basics is how 6 px becomes 4 px without touching the mode rows' spacing.
           It is written `.lst-basic + .lst-basic` for that reason: the first basic keeps its full 6 px
           of air under 「カスタム」, which is the boundary between the choice and what it opens. */
        +'#layer-sidebar-r .lst-tile.lst-row.lst-basic,.lsr-mount .lst-tile.lst-row.lst-basic{min-height:34px;padding:3px 10px;gap:8px;border-radius:9px;}'
        +'#layer-sidebar-r .lst-tile.lst-row.lst-basic .lst-nm,.lsr-mount .lst-tile.lst-row.lst-basic .lst-nm{font-size:12px;line-height:1.25;}'
        +'#layer-sidebar-r .lst-tile.lst-row.lst-basic .lst-star,.lsr-mount .lst-tile.lst-row.lst-basic .lst-star{width:18px;height:18px;font-size:11px;}'
        +'#layer-sidebar-r .lst-tile.lst-row.lst-basic .lst-sw,.lsr-mount .lst-tile.lst-row.lst-basic .lst-sw{width:34px;height:21px;border-radius:10.5px;}'
        +'#layer-sidebar-r .lst-tile.lst-row.lst-basic .lst-sw i,.lsr-mount .lst-tile.lst-row.lst-basic .lst-sw i{width:15px;height:15px;border-radius:7.5px;}'
        +'#layer-sidebar-r .lst-tile.lst-row.lst-basic.on .lst-sw i,.lsr-mount .lst-tile.lst-row.lst-basic.on .lst-sw i{transform:translateX(13px);}'
        +'#layer-sidebar-r .lst-tile.lst-basic+.lst-tile.lst-basic,.lsr-mount .lst-tile.lst-basic+.lst-tile.lst-basic{margin-top:-2px;}'
        /* ══ ⚠⚠⚠ (#R243) THE TOOL ROW — 「地震シミュレータはレイヤー欄からも開けるようにしろ。」 ══════
           (tools-out-of-layers) HISTORY: the row is drawn in the Tools panel now, not in the tile browser —
           the note after these two explains where, and why the Layers panel no longer holds it.
           #R242 answered this by appending a button to `#layer-tools`, which lives inside
           `#layer-dropdown` — the CLASSIC dropdown, and `imLayerPanel` has defaulted to `'right'`
           since #R154. MEASURED on the shipped build: the button exists, `display:block`, and its
           bounding rect is 0×0, because its ancestor `#layer-dropdown` is `display:none` for every
           reader on the default setting. So the instruction was re-sent, and correctly.
           ⚠ THE PANEL A READER OPENS IS THIS ONE, so the row is drawn here, at the end of the tile
           browser, in the two places the browser is mounted (the right sidebar and the phone's
           「地図とレイヤー」 sheet — see `mountInto`). It is NOT a tile: a tile toggles a layer, and this
           opens a simulator, so it gets the full-width inset shape the rest of the app uses for a
           verb. ⚠ AND THE OPEN GOES THROUGH THE OS ACTION (`sim.seismic`), which is what the classic
           dropdown's button, the map's right-click menu and the command palette all call — one path,
           three doors ([[intmap-recurring-lessons]] G). */
        /* ══ ⚠⚠ (#R264) THE TOOL CARDS ARE CARDS, SO THEY BEHAVE LIKE THE OTHER CARDS ══════════════
           「レイヤー欄のToolsのカードは、タイルカードと同様に選択中はハイライトし、カード間の間隔が今ない
             から少し開けること。もう一度タイルを押したら選択解除されるように。」
           Two of the three are here. MEASURED on the shipped build: the four visible rows had gaps
           of 0, 0, 0 px (the tile grid beside them is `gap:8px`) because the block was a plain
           `display:block` wrapper of full-width buttons, and no row ever carried an `on` class —
           there was no such rule and nothing set one. The gap is now the SAME 8 px the tile grid
           uses, and `.on` is the SAME accent border + 1 px ring `.lst-tile.on` already draws, so
           «selected» reads identically whichever kind of card it is. The section heading keeps its
           16 px of air above and gives up its own bottom margin to the flex gap, so the first card
           does not sit 16 px further down than the tiles' first row. */
        /* (#R469) the gap moved onto the collapsible body so the section can be closed without the
           wrapper still reserving a row of empty space where the tools were. */
        /* ══ (tools-out-of-layers) THE TOOLS LEFT THE LAYERS PANEL ══════════════════════════════════════
           「何を見るか」と「何をするか」が 1 つの箱にあった. The rows are drawn into the Tools panel now — the
           desktop's 「ツール ▾」 (`#measure-dropdown`) and the phone's Map tools sheet, both through
           `mountTools` below — and the Layers panel keeps only what is layer state: the presets.
           The card rules below are scoped to `.tlp-root` (the Tools panel) and `.lst-toolhits` (the rows a
           Layers search still finds, #R291), the only two places a tool row is drawn. */
        +'#layer-sidebar-r .lst-presets,.lsr-mount .lst-presets{margin-top:18px;display:block;}'
        +'#layer-sidebar-r .lst-presets[hidden],.lsr-mount .lst-presets[hidden]{display:none;}'
        +'#layer-sidebar-r .lst-presets-body.closed,.lsr-mount .lst-presets-body.closed{display:none;}'
        +'#layer-sidebar-r .lst-presets>.lst-sech,.lsr-mount .lst-presets>.lst-sech{margin-bottom:8px;}'
        +'#layer-sidebar-r .lst-toolhits,.lsr-mount .lst-toolhits{margin-top:18px;display:flex;flex-direction:column;gap:8px;}'
        +'#layer-sidebar-r .lst-toolhits[hidden],.lsr-mount .lst-toolhits[hidden]{display:none;}'
        +'#layer-sidebar-r .lst-toolhits>.lst-sech,.lsr-mount .lst-toolhits>.lst-sech{cursor:default;margin-bottom:0;}'
        +'.tlp-root{display:flex;flex-direction:column;gap:2px;min-width:0;}'
        +'.tlp-sec[hidden]{display:none;}'
        +'.tlp-sech{display:flex;align-items:center;gap:7px;margin:10px 2px 6px;padding:3px 4px;border-radius:7px;font-size:12px;font-weight:600;letter-spacing:0.01em;color:var(--text-muted);cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent;}'
        +'.tlp-sec:first-child>.tlp-sech{margin-top:2px;}'
        +'.tlp-sech:hover{color:var(--text-main);}'
        +'.tlp-sech .lst-chev{flex:0 0 auto;width:6.5px;height:6.5px;border-right:1.8px solid currentColor;border-bottom:1.8px solid currentColor;transform:rotate(45deg);transition:transform .18s ease;position:relative;top:-2px;}'
        +'.tlp-sech.closed .lst-chev{transform:rotate(-45deg);top:0;}'
        +'.tlp-body{display:flex;flex-direction:column;gap:8px;min-width:0;}'
        +'.tlp-body.closed{display:none;}'
        +'.tlp-body>.tlp-measure{display:grid;grid-template-columns:1fr 1fr;gap:4px;}'
        +'.tlp-body>.m-tool-grid{margin-bottom:0;}'
        /* a host that holds ONE section draws no heading and carries the body straight into the root (ui-polish-popup) —
           the same rules as .tlp-body, written against the root because the body is the root there */
        +'.tlp-root.tlp-bare{gap:8px;}'
        +'.tlp-root.tlp-bare>.tlp-measure{display:grid;grid-template-columns:1fr 1fr;gap:4px;}'
        +'.tlp-root.tlp-bare>.m-tool-grid{margin-bottom:0;}'
        /* ══ ⚠⚠⚠ (#R766) #layer-tools IS CARRIED IN HERE, SO ITS OWN SECTION HEADER IS A SECOND ONE ═══
           `_placeLayerTools` below moves the real `#layer-tools` node into the Tools panel's 「分析」 body;
           the strip carries a 「ツール」 header of its own (js/data-layers.js builds one on every rebuild),
           which inside this section is the same heading twice. It is HIDDEN rather than not built, because
           the strip is also the classic dropdown's own section and that copy still needs its heading
           — the rule is written against the PLACEMENT (「a section header nested inside a section」)
           rather than against the id of one button, so a module that adds a third heading is covered. */
        +'.tlp-body > #layer-tools > .lyr-section-label{display:none;}'
        +'.tlp-body > #layer-tools{gap:8px;margin:0;}'
        /* ══ (#R469) 「その他N件」 — the fold inside a category ═══════════════════════════════════════
           Full-width in a 3-column grid, and quiet: it is a way IN to rows the reader did not name,
           not a control competing with the layers themselves. The chevron is the same glyph the
           section headers use, so «this opens» reads the same in both places. */
        +'#layer-sidebar-r .lst-more,.lsr-mount .lst-more{grid-column:1/-1;width:100%;box-sizing:border-box;display:flex;align-items:center;gap:7px;'
          +'min-height:34px;padding:6px 10px;margin-top:2px;border:1px dashed rgba(128,128,128,0.28);border-radius:10px;'
          +'background:transparent;color:var(--text-muted);font-size:11.5px;font-weight:500;cursor:pointer;text-align:left;'
          +'transition:background .13s ease,border-color .13s ease,color .13s ease;-webkit-tap-highlight-color:transparent;}'
        +'#layer-sidebar-r .lst-more:hover,.lsr-mount .lst-more:hover{border-color:rgba(128,128,128,0.45);color:var(--text-main);background:var(--input-bg);}'
        /* ⚠ the section headers' chevron rule is scoped to `.lst-sech`, so this one needs the geometry
           of its own — a `.lst-chev` inside `.lst-more` would otherwise be an unstyled empty span. */
        +'#layer-sidebar-r .lst-more .lst-chev,.lsr-mount .lst-more .lst-chev{flex:0 0 auto;width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);transition:transform .18s ease;position:relative;top:0;}'
        +'#layer-sidebar-r .lst-more.open .lst-chev,.lsr-mount .lst-more.open .lst-chev{transform:rotate(-135deg);top:2px;}'
        /* (#R469) the three exclusive 基本表示 choices. `role=radio` + the switch the rows already use;
           only one carries `.on`, because `IntMapBaseDisplay` only ever names one. */
        +'#layer-sidebar-r .lst-tile.lst-mode .lst-nm,.lsr-mount .lst-tile.lst-mode .lst-nm{font-weight:600;}'
        +'.tlp-root .lst-toolrow,.lst-toolhits .lst-toolrow{width:100%;box-sizing:border-box;display:flex;align-items:center;gap:10px;'
          +'min-height:46px;padding:9px 12px;border-radius:12px;border:1px solid rgba(128,128,128,0.18);'
          +'background:var(--card-bg);color:var(--text-main);font-size:12.5px;font-weight:500;cursor:pointer;text-align:left;'
          +'transition:background .13s ease,border-color .13s ease;-webkit-tap-highlight-color:transparent;}'
        +'.tlp-root .lst-toolrow:hover,.lst-toolhits .lst-toolrow:hover{border-color:rgba(128,128,128,0.38);background:var(--input-bg);}'
        +'.tlp-root .lst-toolrow:active,.lst-toolhits .lst-toolrow:active{transform:scale(0.995);}'
        /* ⚠ (#R264) AFTER `:hover`, exactly as `.lst-tile.on` is. `#id .cls:hover` and `#id .cls.on`
           have the SAME specificity, so the one written later wins — an `on` row the pointer happens
           to be over would otherwise lose its accent border while it is being pressed. */
        +'.tlp-root .lst-toolrow.on,.lst-toolhits .lst-toolrow.on{border-color:var(--primary-color);box-shadow:0 0 0 1px var(--primary-color);}'
        +'.tlp-root .lst-toolic,.lst-toolhits .lst-toolic{flex:0 0 auto;width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;'
          +'background:color-mix(in srgb, var(--primary-color) 16%, transparent);color:var(--primary-color);}'
        +'.tlp-root .lst-toolt,.lst-toolhits .lst-toolt{flex:1;min-width:0;position:relative;}'
        /* (#R291) 「現在経路が存在する場合は、控えめなアクティブ表示」 — a route outlives its panel, so a
           row needs a way to say «there is one» that is not the same signal as «the panel is open». */
        +'.tlp-root .lst-tooldot,.lst-toolhits .lst-tooldot{position:absolute;top:2px;right:-2px;width:7px;height:7px;border-radius:50%;background:var(--primary-fill);}'
        +'.tlp-root .lst-toolgo,.lst-toolhits .lst-toolgo{flex:0 0 auto;color:var(--text-muted);font-size:15px;}'
        /* Active-layers bar pinned at the top of the tile browser — COMPACT here: the chip strip is hidden
           (it turns into clutter as layers pile up — "選択レイヤーが増加すると煩雑"); the counter + List
           overlay + Clear-all carry the same functions in one constant-height row. */
        /* (#R102) tighten the always-shown ACTIVE-LAYERS bar's LEFT + BOTTOM gap a little more (kept non-flush) */
        /* ⚠ (#R252) THE BAR READS THE PANEL'S OWN BACKGROUND VARIABLE, NOT A SECOND ONE.
           「LayersのActive layersの背景が、Layersの背景の色と微妙に違う。合わせて。」 — and it was, by
           exactly one elevation step: this rule painted `--card-bg` while the rule 60 lines above paints
           the sidebar `--panel-bg` in the default (solid) appearance. Measured on the shipped build:
           dark rgb(28,28,30) on rgb(20,20,22), light rgb(255,255,255) on rgb(233,235,239) — the light
           pair is plainly visible. It is the same `var(--panel-bg,var(--card-bg))` the sidebar itself
           uses, so the two can no longer disagree, and in the two FROSTED appearances `--panel-bg` is
           undefined and the fallback keeps #R115's rule («Active layers is OPAQUE — never transparent»)
           byte-for-byte. */
        +'#layer-sidebar-r #layer-active-section{position:sticky;top:0;bottom:auto;background:var(--panel-bg,var(--card-bg));z-index:calc(var(--z-inset) + 6);margin:0 -8px 1px;padding:5px 7px 3px;border-radius:0;}'   /* (#R115) opaque — never transparent */
        /* ══ ⚠⚠⚠ (#R469) 「フロストガラス時に、『表示中のレイヤー』の背景の色が濃すぎ。」 ═══════════════
           MEASURED, frosted + dark, same moment: this bar computed to `rgb(28,28,30)` — FULLY OPAQUE —
           sitting on a panel computed at `rgba(28,28,30,0.85)` with a 25 px blur. The rule above is why:
           `--panel-bg` is declared only under `body:not(.sidebar-translucent):not(.sidebar-glass2)`
           (css/intmap.css), so in the two frosted appearances the fallback fires and paints the one
           strip of this panel that never lets the map through.
           ⚠ THE ANSWER IS THE PANEL'S OWN MATERIAL, NOT «MORE TRANSPARENT». `--sidebar-bg` is exactly
           what `#layer-sidebar-r` itself is painted with two rules above, so the bar stops being a
           darker slab and becomes the same surface — and it keeps its OWN backdrop-filter, which is what
           preserves #R115's actual requirement: the rows scrolling underneath a sticky bar must not
           read through it. A blur over a translucent fill hides them; dropping the fill would not.
           ⚠ Solid mode is untouched — `--panel-bg` is declared there and the rule above still wins. */
        +'body.sidebar-translucent #layer-sidebar-r #layer-active-section,body.sidebar-glass2 #layer-sidebar-r #layer-active-section{background:var(--sidebar-bg);backdrop-filter:saturate(var(--glass-sat)) blur(var(--glass-blur));-webkit-backdrop-filter:saturate(var(--glass-sat)) blur(var(--glass-blur));}'
        +'#layer-sidebar-r #layer-active-section .active-lyr-chips{display:none;}'
        +'#layer-sidebar-r .lsr-body{padding-top:0;}'   /* (#R106) flush the Search box to the Active-layers bar (was a 2px see-through seam) */
        /* (#R63) left-style edge toggle — mirrors .btn-toggle-sidebar */
        +'#lsr-toggle{position:fixed;top:50%;right:0;z-index:calc(var(--z-dropdown) + 160);background:var(--sidebar-bg);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid rgba(128,128,128,0.18);border-right:none;color:var(--text-muted);width:22px;height:64px;padding:0;border-radius:10px 0 0 10px;display:none;align-items:center;justify-content:center;cursor:pointer;box-shadow:-4px 0 16px rgba(0,0,0,0.12);transition:right 0.38s cubic-bezier(0.25,1,0.5,1),background .2s,color .2s;transform:translateY(-50%);}'
        +'body.lsr-avail #lsr-toggle{display:flex;}'
        +'body.lsr-open #lsr-toggle{right:var(--lsr-w);}'
        +'#lsr-toggle:hover{background:var(--card-bg);color:var(--primary-color);}'
        +'#lsr-toggle .chev{width:7px;height:7px;border-left:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);transition:transform 0.38s cubic-bezier(0.25,1,0.5,1);}'
        +'body.lsr-open #lsr-toggle .chev{transform:rotate(-135deg);}'
        +'@media'+window.IntMapDevice.COMPACT+'{ #layer-sidebar-r{display:none;} #lsr-toggle{display:none !important;} }';
      document.head.appendChild(st); }
    /* ⚠⚠⚠ (#R251) THE PANEL FOLLOWS THE LANGUAGE. `build()` runs once and `sb.innerHTML` carries the
       panel title, the close button's tooltip and the search placeholder, so a reader who switched
       language kept the one the sidebar was BUILT in — 「Close」 and 「Search layers…」 stayed English
       in French. The app dispatches `intmap-lang` for exactly this; the head is relabelled in place
       rather than rebuilt, so the body's rows, its scroll position and the resize handle survive. */
    function relabelHead(){ try{ if(!built||!sb) return;
      const h=sb.querySelector('.lsr-head b'); if(h) h.textContent='▤ '+T('Layers','レイヤー','Ebenen','Слои','Capas');
      const x=sb.querySelector('.lsr-x'); if(x) x.title=T('Close','閉じる','Schließen','Закрыть','Cerrar');
      const q=sb.querySelector('#lsr-q'); if(q) q.placeholder=T('Search layers…','レイヤーを検索…','Ebenen suchen…','Поиск слоёв…','Buscar capas…');
    }catch(_){} }
    window.addEventListener('intmap-lang',()=>setTimeout(relabelHead,30));
    function build(){ if(built) return; built=true; css();
      sb=document.createElement('div'); sb.id='layer-sidebar-r';
      sb.innerHTML='<div class="lsr-head"><b>▤ '+T('Layers','レイヤー','Ebenen','Слои','Capas')+'</b><button class="lsr-x" title="'+T('Close','閉じる','Schließen','Закрыть','Cerrar')+'">×</button></div>'
        +'<div class="lsr-search"><input id="lsr-q" type="text" placeholder="'+T('Search layers…','レイヤーを検索…','Ebenen suchen…','Поиск слоёв…','Buscar capas…')+'"></div>'
        +'<div class="lsr-body"></div>';
      /* (#R64) live INSIDE the app shell flex row (last child) so opening pushes the map like the left sidebar */
      (document.querySelector('.operation-room')||document.body).appendChild(sb);
      /* (#R154) drag-to-resize handle on the LEFT edge (the right sidebar grows as the cursor moves left).
         Persists to intmap_lsr_w; open() honours the saved width instead of the auto-formula. Desktop only. */
      (function(){ const rh=document.createElement('div'); rh.className='lsr-resizer';
        /* ⚠ (#R251) THIS TITLE WAS A BARE ENGLISH LITERAL — `rh.title='Drag to resize'` — so it read
           the same in all nine languages. Found by tests/r251.spec.js, which reads `title` as well as
           text. ⚠ AND IT HAS TO FOLLOW THE LANGUAGE: the handle is appended BESIDE `sb.innerHTML`, so
           the rebuild that relabels the panel head leaves it untouched and it would otherwise keep
           the language the reader started in. */
        const _rt=()=>{ rh.title=T('Drag to resize','高さを調節','Zum Ändern der Höhe ziehen','Потяните, чтобы изменить размер','Arrastra para redimensionar'); };
        _rt(); window.addEventListener('intmap-lang',()=>setTimeout(_rt,30));
        sb.appendChild(rh);
        let rdrag=false, rsx=0, rsw=0;
        rh.addEventListener('pointerdown',e=>{ if(isMob()) return; rdrag=true; rsx=e.clientX; rsw=sb.offsetWidth; try{ rh.setPointerCapture(e.pointerId); }catch(_){} document.body.style.userSelect='none'; sb.style.transition='none'; e.preventDefault(); e.stopPropagation(); });
        rh.addEventListener('pointermove',e=>{ if(!rdrag) return; const ls=document.getElementById('sidebar'); const lw=(ls&&!ls.classList.contains('collapsed'))?ls.getBoundingClientRect().width:0;
          let w=rsw-(e.clientX-rsx); w=Math.max(260,Math.min(Math.max(300,window.innerWidth-lw-320),w));   /* keep ≥320px of map, ≥260px panel */
          document.documentElement.style.setProperty('--lsr-w', w+'px');   /* (#R160) overlay: only the panel width changes; the map stays full-width behind it (no margin push, no resize) */
          try{ window.dispatchEvent(new Event('intmap-sidebar-resize')); }catch(_){} });
        const end=e=>{ if(!rdrag) return; rdrag=false; try{ rh.releasePointerCapture(e.pointerId); }catch(_){} document.body.style.userSelect=''; sb.style.transition='';
          try{ localStorage.setItem('intmap_lsr_w', String(sb.offsetWidth)); }catch(_){} try{ if(GE().hasRenderer()&&GE().hasRenderer()) GE().render.resize(); }catch(_){} };
        rh.addEventListener('pointerup',end); rh.addEventListener('pointercancel',end);
      })();
      sb.querySelector('.lsr-x').onclick=close;
      _hosts.push(sb);   /* (#R232) the sidebar is simply the FIRST host */
      sb.querySelector('#lsr-q').addEventListener('input',(ev)=>{ filterTiles(sb);   /* ⚠ (#R232) not `filterTiles` bare — it takes a host now, and an Event is not one */
        try{ window.IntMapSearchToTop(ev.target.closest('.lsr-search')||ev.target); }catch(_){} });
      wireSearchClear(sb);   /* (#R255) the × that empties it */
      sb.addEventListener('click',e=>e.stopPropagation());
      /* keep every tile's ✓ in sync with its real checkbox, whoever toggles it (classic panel, Atlas, legends) */
      document.addEventListener('change',e=>{ try{ const t2=e.target; if(!t2||t2.type!=='checkbox') return; if(!t2.closest||!t2.closest('#layer-dropdown')) return;
        const id=t2.id||t2.getAttribute('data-layer'); if(!id) return;
        const sel='.lst-tile[data-lid="'+(window.CSS&&CSS.escape?CSS.escape(id):id)+'"]';
        /* ⚠ (#R483) querySelectorAll, not querySelector: a starred layer now has TWO tiles in the same
           host (its own category's, and its copy in 「お気に入り」), and the singular form left the copy
           showing the previous state — a checkbox that disagrees with its own row is #R72's report. */
        _liveHosts().forEach(h=>{ h.querySelectorAll(sel).forEach(tile=>tileOn(tile,t2.checked)); }); }catch(_){} });   /* (#R232) every mounted grid, not only the sidebar */
      /* (#R63) left-style edge toggle button (open AND close, like the left sidebar's chevron) */
      const tg=document.createElement('button'); tg.id='lsr-toggle'; titleKey(tg,'ttlLayersPanel'); tg.setAttribute('data-i18n-aria','ttlLayersPanel'); tg.setAttribute('aria-label',tg.title); tg.innerHTML='<span class="chev"></span>';
      tg.addEventListener('click',e=>{ e.stopPropagation(); toggle(); });
      document.body.appendChild(tg); }
    window.IntMapStack.wire();
    /* ---- (#R70) tile-grid builder: the classic dropdown is the data source, never the UI ---- */
    function rowsFromDropdown(){ const dd=document.getElementById('layer-dropdown'); const out=[]; if(!dd) return out;
      /* ══ (layer-manifest) THE ROWS ARE LISTED BY THE MANIFEST, NOT FOUND BY WALKING THE REGISTRY ═════════════
         This walked `#layer-dropdown` child by child and learned three things from the DOM: which rows
         exist, which heading each is under, and their order. All three are js/layer-manifest.js now (the
         order reorganizeLayerPanel files them in IS the manifest's), so the walk is a loop over the
         manifest. What is still read off the row is what only the row knows: the checkbox (its state)
         and the name a module composes for it. A row the manifest does not declare still gets a tile,
         under Beta — where reorganizeLayerPanel's safety sweep files it — and the spec fails for it. */
      const skipIn=el=>el.closest&&(el.closest('#layer-active-section')||el.closest('#layer-fav-section')||el.closest('#layer-tools'));
      const secOf=(key)=>{ if(key===BASE) return '';   /* the always-on block has no heading above it */
        const h=dd.querySelector(':scope > .lyr-head[data-i18n="'+key+'"]'); if(h) return (h.textContent||'').replace(/\s+/g,' ').trim();
        try{ const T=window.IntMapI18N||{}; return ((T[HOST.lang]&&T[HOST.lang][key])||(T.en&&T.en[key])||key); }catch(_){ return key; } };
      const hiddenIds=(window.IntMapHiddenLayerRows||[]);
      const push=(cb,sec,secBeta,rest)=>{ const ch=cb.closest('label'); if(!ch||skipIn(ch)) return;
        const sp=ch.querySelector('span:not(.lyr-sw):not(.lfc-sw):not(.lsr-thumb)');
        const name=((sp?sp.textContent:ch.textContent)||'').replace(/★/g,'').replace(/\s+/g,' ').trim();
        const id=cb.id||cb.getAttribute('data-layer')||'';
        /* ⚠ (#R469) a row whose checkbox is in `IntMapHiddenLayerRows` is NOT a row of this browser.
           The box stays in the registry so the layer, its legend, the session snapshot and Atlas's
           door to it all keep working — it simply has no tile. 国境・国情報 (the reader asked for the
           row) and 等高線 (now a switch inside three legends) are the two. */
        const hidden=hiddenIds.indexOf(id)>=0;
        /* (#R469) 「以下に指定されたレイヤー以外は、『その他N件』と、各カテゴリの中で畳む」 — the mark is
           written onto the ROW by reorganizeLayerPanel, which is where the reader's order lives. */
        if(name&&id&&!hidden) out.push({cb,id,name,sec,secBeta,rest,gk:cb.getAttribute('data-layer')||''}); };
      const seen=new Set();
      LAYERS.forEach(l=>{ if(l.shelf===HIDDEN) return; const cb=document.getElementById(l.id); if(!cb||!dd.contains(cb)) return;
        seen.add(cb); push(cb,secOf(l.shelf),l.shelf===BETA,!!l.rest); });
      dd.querySelectorAll('input[type=checkbox]').forEach(cb=>{ if(seen.has(cb)) return; const r=cb.closest('.lyr-row')||cb.closest('label');
        if(r&&r.querySelector('input[type=checkbox]')===cb) push(cb,secOf(BETA),true,false); });
      return out; }
    /* (#R309) `asRow` — the "Base map & labels" shape: a full-width switch row with no thumbnail.
       Same element, same dataset, same click path; only the children and the class differ. */
    /* (a11y-shared-dialog) a tile's ON state has two readers — the accent (class) and a screen reader
       (aria-checked) — and every writer goes through here so the two cannot disagree (syncTiles and the
       checkbox listener used to toggle only the class, leaving role=switch rows announcing a stale state) */
    function tileOn(t,on){ t.classList.toggle('on',!!on); if(t.getAttribute('role')==='switch') t.setAttribute('aria-checked',on?'true':'false'); }
    function tileFor(r,asRow){ const d=document.createElement('div'); d.className='lst-tile'+(asRow?' lst-row':'')+(r.cb.checked?' on':''); d.dataset.lid=r.id; d.dataset.nm=r.name.toLowerCase();
      const nm=document.createElement('div'); nm.className='lst-nm'; nm.textContent=r.name; nm.title=r.name;
      /* both shapes are one switch to a keyboard and a screen reader: Tab reaches it, Space/Enter flips it
         (js/dialog.js presses a focusable role=switch), and the view does not move (CONSTITUTION §3) */
      d.setAttribute('role','switch'); d.setAttribute('aria-checked',r.cb.checked?'true':'false'); window.IntMapDialog.makeActionable(d,{label:r.name});
      if(asRow){ d.appendChild(nm); }
      else{
        const pv=document.createElement('div'); pv.className='lst-prev'; if(r.gk) pv.dataset.gk=r.gk;
        try{ window.IntMapLayerPreviews&&window.IntMapLayerPreviews.into(pv,r.id,r.name); }catch(_){}
        /* (#R114) no ✓ badge on the ON-layer highlight (requested): the `.on` accent border already marks an
           enabled layer, and a bare ✓ is exactly what the standing UI rule tells us to drop. */
        d.appendChild(pv); d.appendChild(nm);
      }
      /* ★ favorite — the SAME store as the classic panel (imLayerFavs), mirrored both ways */
      try{ if(typeof layerCbInfo==='function'&&Array.isArray(window.imLayerFavs)){ const info=layerCbInfo(r.cb);
        if(info){ const st=document.createElement('button'); st.className='lst-star'+(window.imLayerFavs.includes(info.key)?' on':''); st.type='button'; st.textContent='★'; titleKey(st,'ttlFavorite');
          /* (#R483) the key is written onto the button so every ★ standing for the same layer can be
             re-synced from the store — there are two of them now (its category's tile and its copy in
             the お気に入り category), plus one per mounted host. */
          st.dataset.key=info.key;
          st.onclick=(e)=>{ e.preventDefault(); e.stopPropagation();
            const i=window.imLayerFavs.indexOf(info.key); if(i>=0) window.imLayerFavs.splice(i,1); else window.imLayerFavs.push(info.key);
            st.classList.toggle('on');
            try{ saveSettings(); }catch(_){} try{ renderLayerFavs(); }catch(_){}
            try{ const cls=document.querySelector('#layer-dropdown .lyr-star[data-key="'+info.key+'"]'); if(cls) cls.classList.toggle('on',st.classList.contains('on')); }catch(_){}
            /* ⚠ (#R483) LAST — `refreshFavs` rebuilds the お気に入り grid, which can be the very grid
               `st` lives in. Everything this handler still needs from that element is already read. */
            try{ window.dispatchEvent(new Event('intmap-layerfavs')); }catch(_){} };
          d.appendChild(st); } } }catch(_){}
      if(asRow){ const sw=document.createElement('span'); sw.className='lst-sw'; sw.appendChild(document.createElement('i')); d.appendChild(sw); }
      /* (#R72) toggle the LIVE checkbox, not a possibly-stale captured node ("押しても反応しないレイヤーがある" /
         "レイヤーのオンオフが地図上と一致していない"): reorganizeLayerPanel / language switches can rebuild the
         classic dropdown, detaching the element this tile captured — clicking it then toggled a dead node and
         nothing happened on the map. Resolve by id at CLICK TIME, and re-read the final state a tick later so
         rows whose handlers reject the toggle (login-gated etc.) can't leave the tile out of sync. */
      d.addEventListener('click',()=>{ try{
        let cb=r.cb;
        if(!cb||!cb.isConnected){ cb=(r.id&&document.getElementById(r.id))||null;
          if(!cb){ const dd2=document.getElementById('layer-dropdown'); if(dd2&&r.gk) cb=dd2.querySelector('input[type=checkbox][data-layer="'+(window.CSS&&CSS.escape?CSS.escape(r.gk):r.gk)+'"]'); }
          if(cb) r.cb=cb; }
        if(!cb) return;
        cb.checked=!cb.checked; cb.dispatchEvent(new Event('change',{bubbles:true}));
        tileOn(d,cb.checked);   /* (#R309) role=switch has to say so — see tileOn */
        setTimeout(()=>{ try{ tileOn(d,cb.checked); }catch(_){} },320);
      }catch(_){} });
      return d; }
    /* (#R72) collapse state per section title — default OPEN, Others (beta) starts CLOSED ("デフォルト状態では
       すべてのレイヤーが見える状態にし、折りたたまないように。ただし、Others(beta)は折りたたんでおくこと") */
    const _secClosed={};
    /* (#R101) match the beta group across ALL languages (was English-only, so JP/DE/RU/ES showed it EXPANDED) */
    const _isBeta=(t2)=>/others?\s*\(?\s*beta|ベータ|бета/i.test(String(t2||''));
    /* ══ (#R232) THE TILE GRID IS NO LONGER WELDED TO THE DESKTOP SIDEBAR ═════════════════════════
       「モバイル版のレイヤー選択欄についても、タイル形式のものに。」 Everything below already builds a
       tile browser; it just built it into ONE element — the module-level `sb` (#layer-sidebar-r), which
       the stylesheet at the end of css() hides outright below 768 px. The phone therefore kept the
       classic checkbox list that #R70 replaced on the desktop three dozen rounds ago.
       ⚠ THE FIX IS A HOST PARAMETER, NOT A SECOND IMPLEMENTATION. `_hosts` is every element currently
       showing a grid (the sidebar, and the mobile sheet's mount); build/sync/filter take the one they
       are working on, and the live-sync listener walks them all. There is still ONE tile builder, ONE
       data source (#layer-dropdown, untouched) and ONE click path, so the phone cannot drift from the
       desktop the way a copied panel would. */
    const _hosts=[];
    const _liveHosts=()=>_hosts.filter(h=>h&&h.isConnected);
    /* ══ ⚠⚠⚠ (#R408 追記) THE QUESTION IS «IS THE SHEET SHOWN», NOT «IS THIS BOX IN THE VIEWPORT» ══
       Two wrong answers were tried before this one, and the second was MEASURED to break the feature:
         · `display`-style tests (`offsetParent`, `getClientRects().length`, `checkVisibility()`) all
           say VISIBLE for a shut sheet, because the phone's sheet is not hidden when it is shut — it
           is parked below the fold (MEASURED on production: top 879 px of an 812 px viewport).
         · intersecting the VIEWPORT says NO for a sheet the reader has just opened: the tile grid is
           a long list inside a scrollable sheet, and at the `peek`/`half` detent its top sits below
           the fold (MEASURED here: sheet `m-sheet show`, host top 1026 px of 812). That answer would
           have shut the gate for good and left a phone with no thumbnails at all — the exact
           regression #R72→#R73 produced, and the one js/layer-previews.js's note is about.
       What actually separates the two `mountInto` callers is whether the SHEET carrying the grid is
       shown. js/mobile-ui.js `openSheet()` adds `.show` before it mounts; `applyLayout()` at boot
       mounts with no sheet shown at all. A host that is not inside a sheet (the desktop sidebar) is
       not this question's business and answers TRUE.
       ⚠ AND IT FAILS OPEN, on every path it cannot read: a preview that never appears is a worse
       defect than one that appears early. */
    function _hostShown(el){ try{
      if(!el||!el.isConnected) return false;
      const sheet=el.closest&&el.closest('.m-sheet');
      if(!sheet) return true;                       /* desktop sidebar / anything not in a sheet */
      return sheet.classList.contains('show');
    }catch(_){ return true; } }
    /* ══ ⚠⚠⚠ (#R469) 基本表示 = デフォルト / クリーン / カスタム ═════════════════════════════════════
       「もとは基本表示があった場所をデフォルト/クリーン/カスタムとして、カスタムを選択すれば今の基本表示の
         一覧が出てくるように。…複数選択ではないです。どれか一つ。どれかをオンにしたら、それまでのやつが
         勝手にトグルがオフになる形式に。」
       ⚠ THE STATE IS NOT HERE. `window.IntMapBaseDisplay` (js/data-layers.js) owns the mode, applies it
       to the eleven checkboxes and demotes itself to 「カスタム」 the moment anything at all disagrees.
       These rows are a VIEW of it — the same relationship #R232 gave the day/night row to
       `IntMapNightSide`, and for the same reason: one quantity, one owner. `syncModes` re-reads that
       owner, so a mode changed from anywhere lands here without this file keeping a second copy. */
    const BD=()=>window.IntMapBaseDisplay;
    const MODE_LBL={
      'default':()=>T('Default','デフォルト','Standard','По умолчанию','Predeterminado'),
      'clean'  :()=>T('Clean','クリーン','Klar','Чисто','Limpio'),
      'custom' :()=>T('Custom','カスタム','Benutzerdefiniert','Свой','Personalizado') };
    /* (#R469) 「その他N件」 — the count is part of the sentence, so it is substituted, not appended. */
    const LA_MORE=(n)=>String(T('{n} more','その他{n}件','{n} weitere','ещё {n}','{n} más')).replace('{n}',n);
    function modeRows(grid){ ['default','clean','custom'].forEach(m=>{
      const d=document.createElement('div'); d.className='lst-tile lst-row lst-mode'; d.dataset.mode=m;
      d.setAttribute('role','radio'); d.setAttribute('aria-checked','false'); window.IntMapDialog.makeActionable(d);
      const nm=document.createElement('div'); nm.className='lst-nm'; nm.textContent=MODE_LBL[m]();
      d.dataset.nm=(MODE_LBL[m]()+' '+m).toLowerCase();
      const sw=document.createElement('span'); sw.className='lst-sw'; sw.appendChild(document.createElement('i'));
      d.appendChild(nm); d.appendChild(sw);
      d.addEventListener('click',()=>{ try{ const B=BD(); if(B) B.set(m); }catch(_){} });
      grid.appendChild(d); }); }
    /* ⚠ The eleven rows are shown or hidden by `filterTiles`, not by a CSS rule: that function writes an
       inline `display` on every tile, and an inline value beats a stylesheet — two mechanisms deciding
       one property is how a search that force-opens a section would have fought the mode. */
    function syncModes(){ try{ const m=(BD()&&BD().get())||'default';
      _liveHosts().forEach(h=>{
        h.querySelectorAll('.lst-tile.lst-mode').forEach(d=>{ const on=d.dataset.mode===m;
          d.classList.toggle('on',on); d.setAttribute('aria-checked',on?'true':'false'); });
        h.querySelectorAll('.lst-grid.lst-rows').forEach(g=>g.classList.toggle('custom-open',m==='custom'));
        try{ filterTiles(h); }catch(_){} }); }catch(_){} }
    try{ window.addEventListener('intmap-basemode',()=>{ try{ syncModes(); }catch(_){} }); }catch(_){}
    /* ══ ⚠⚠⚠ (#R483) 「お気に入りにしているレイヤーがある場合のみ、お気に入りレイヤーカテゴリを
       ほかとおなじように作り、基本表示のあとに出すように。」 ═══════════════════════════════════════
       ★ has worked since #R200 and the store (`window.imLayerFavs`) is shared by every surface — but the
       one place that LISTED the starred layers (`#layer-fav-section`'s chip strip) lives inside
       `#layer-dropdown`, which is the永久 `display:none` registry this browser reads its data from, and
       css/intmap.css hides it outright in tile mode. So a reader could star a layer and then had nowhere
       to see what they had starred. This is that list, built as a CATEGORY like every other one.
       ⚠ IT IS A SECOND TILE FOR THE SAME LAYER, NOT A MOVED ONE. #R469 measured what moving costs: a row
       nobody re-homes falls into the beta group (`order.push` MOVES the element), and a layer with no row
       is a layer that cannot be switched off once it is on. A copy keeps the layer in its own category,
       where the count badge and 「その他N件」 still describe the taxonomy truthfully.
       ⚠ AND THE COPIES DO NOT COUNT. `open()` / `mountInto()` rebuild the whole grid when the drawn tile
       count disagrees with `rowsFromDropdown().length` — the #R72 slowness guard — so a duplicate tile
       carrying `data-lid` would make the two numbers permanently disagree and rebuild the panel on every
       single open, invisibly. `data-fav="1"` is what the four guards subtract, exactly as #R469's
       `[data-lid]` subtracted the three mode rows.
       ⚠ 「ある場合のみ」 IS NOT A BRANCH HERE. The header and grid are always built; `filterTiles` already
       hides any grid with zero visible tiles AND its header, so an empty favourites list disappears
       through the mechanism that was going to run anyway. Two mechanisms deciding one `display` is the
       defect #R469's note warns about, and this avoids being the second one. */
    const FAV_SEC='__favs';   /* collapse-state key: fixed, so remembering it survives a language change */
    const favLabel=()=>{ try{ return IntMapLang.keyed(HOST.lang)['favLayers']||'Favorite layers'; }catch(_){ return 'Favorite layers'; } };
    /* the starred rows, in the reader's own star order — `imLayerFavs` is the order they starred them in */
    function favRowsOf(rows){ try{
      if(!Array.isArray(window.imLayerFavs)||typeof layerCbInfo!=='function') return [];
      const byKey=new Map();
      rows.forEach(r=>{ try{ const i=layerCbInfo(r.cb); if(i&&i.key&&!byKey.has(i.key)) byKey.set(i.key,r); }catch(_){} });
      return window.imLayerFavs.map(k=>byKey.get(k)).filter(Boolean);
    }catch(_){ return []; } }
    function fillFavGrid(grid,rows){ grid.innerHTML='';
      favRowsOf(rows).forEach(r=>{ const t2=tileFor(r,false); t2.dataset.fav='1'; grid.appendChild(t2); }); }
    /* one ★ per layer per host was true until this round; now re-read them all from the store */
    function syncStars(){ try{ if(!Array.isArray(window.imLayerFavs)) return;
      _liveHosts().forEach(h=>h.querySelectorAll('.lst-star[data-key]').forEach(st=>{
        st.classList.toggle('on',window.imLayerFavs.indexOf(st.dataset.key)>=0); })); }catch(_){} }
    function refreshFavs(){ try{ const rows=rowsFromDropdown();
      _liveHosts().forEach(h=>{ const g=h.querySelector('.lst-favgrid'); if(!g) return;
        fillFavGrid(g,rows);
        const hd=g.previousElementSibling; if(hd&&hd.classList.contains('lst-sech')){ const c=hd.querySelector('.lst-cnt'); if(c) c.textContent=g.querySelectorAll('.lst-tile').length; }
        /* (first-impression) kick() means «this grid is on screen» (js/layer-previews.js) — a ★ changed while
           the panel is shut (a synced favourite arriving at boot) is not the reader opening it */
        try{ if(h===sb?sb.classList.contains('open'):_hostShown(h)) window.IntMapLayerPreviews&&window.IntMapLayerPreviews.kick&&window.IntMapLayerPreviews.kick(h); }catch(_){}
        try{ filterTiles(h); }catch(_){} });
      syncStars(); }catch(_){} }
    /* the classic panel's ★ (js/layer-favs.js) fires this too, so starring from either surface lands here */
    try{ window.addEventListener('intmap-layerfavs',()=>{ try{ refreshFavs(); }catch(_){} }); }catch(_){}
    function buildTiles(host){ host=host||sb; if(!host) return; const bodyEl=host.querySelector('.lsr-body'); if(!bodyEl) return;
      const rows=rowsFromDropdown(); if(!rows.length) return;
      const root=document.createElement('div'); root.className='lst-root';
      const basics=T('Base map & labels','基本表示','Grundkarte & Labels','Основа и подписи','Base y etiquetas');
      let curSec=null,curGrid=null,curRow=false;
      rows.forEach(r=>{ const secName=r.sec||basics;
        if(secName!==curSec){ curSec=secName;
          /* (#R101) default the beta section CLOSED, detected by the header's data-i18n (robust across languages) */
          /* (#R108) "Base map & labels" also defaults CLOSED per request (kept openable + remembered per session).
             ⚠ (#R210) REVERSED, by a later instruction: 「レイヤー欄の基本表示は、デフォルトでは今まで
             折りたたまれていましたが、今後はデフォルトでは開いた状態に。」 Only `basics` changes — the
             beta group still starts closed (#R72/#R101), and both are still remembered per session. */
          if(!(secName in _secClosed)) _secClosed[secName]=(!!r.secBeta || _isBeta(secName));
          const closed=!!_secClosed[secName];
          const h=document.createElement('div'); h.className='lst-sech'+(closed?' closed':''); h.setAttribute('aria-expanded',closed?'false':'true'); window.IntMapDialog.makeActionable(h);
          const ch=document.createElement('span'); ch.className='lst-chev'; h.appendChild(ch);
          const tt=document.createElement('span'); tt.textContent=secName; h.appendChild(tt);
          root.appendChild(h);
          /* (#R309) the basics are the one section drawn as rows — see the CSS note on `.lst-row`.
             It is identified the same way the section itself is: `rowsFromDropdown` gives every row
             before the first `.lyr-head` an empty `sec`, and `basics` is the name those get. */
          curRow=(secName===basics);
          curGrid=document.createElement('div'); curGrid.className='lst-grid'+(curRow?' lst-rows':'')+(closed?' closed':''); root.appendChild(curGrid);
          h.addEventListener('click',()=>{ const now=!h.classList.contains('closed');
            h.classList.toggle('closed',now); h.setAttribute('aria-expanded',now?'false':'true');
            const g2=h.nextElementSibling; if(g2&&g2.classList.contains('lst-grid')) g2.classList.toggle('closed',now);
            _secClosed[secName]=now; });
          /* (#R469) the three exclusive choices stand where the eleven switches used to — see `modeRows` */
          if(curRow) modeRows(curGrid); }
        const t=tileFor(r,curRow);
        /* (#R469) 「カスタム」 is the only mode that shows the eleven, and `filterTiles` is what shows
           them — this marks them, it does not hide them.
           ⚠ THEY ARE BUILT IN EVERY MODE. `open()`'s cheap path compares the drawn tile count against
           `rowsFromDropdown().length`, so a section that rendered a different NUMBER of tiles per mode
           would rebuild the whole grid on every open — the #R72 slowness this browser was written to
           end, and it would look like nothing at all was wrong. */
        if(curRow) t.classList.add('lst-basic');
        if(r.rest) t.dataset.rest='1';
        curGrid.appendChild(t); });
      /* (#R483) 「基本表示のあと」 — the basics section is the one holding the three mode rows, so the
         insertion point is found the same way #R469's count-badge rule identifies it, not by position.
         Built BEFORE the badge/disclosure sweep below so this category gets its count badge from the
         same line every other category gets one from. */
      (function(){ try{
        const anchor=Array.from(root.querySelectorAll('.lst-grid')).find(x=>x.querySelector('.lst-mode'))||null;
        if(!(FAV_SEC in _secClosed)) _secClosed[FAV_SEC]=false;
        const closed=!!_secClosed[FAV_SEC];
        const h=document.createElement('div'); h.className='lst-sech'+(closed?' closed':''); h.setAttribute('aria-expanded',closed?'false':'true'); window.IntMapDialog.makeActionable(h);
        const ch=document.createElement('span'); ch.className='lst-chev'; h.appendChild(ch);
        const tt=document.createElement('span'); tt.textContent=favLabel(); h.appendChild(tt);
        const g=document.createElement('div'); g.className='lst-grid lst-favgrid'+(closed?' closed':'');
        h.addEventListener('click',()=>{ const now=!h.classList.contains('closed');
          h.classList.toggle('closed',now); h.setAttribute('aria-expanded',now?'false':'true');
          g.classList.toggle('closed',now); _secClosed[FAV_SEC]=now; });
        fillFavGrid(g,rows);
        if(anchor&&anchor.parentNode){ anchor.insertAdjacentElement('afterend',g); g.insertAdjacentElement('beforebegin',h); }
        else { root.insertBefore(g,root.firstChild); root.insertBefore(h,g); }
      }catch(_){} })();
      /* ══ ⚠⚠ (#R469) 「その他N件」 — ONE DISCLOSURE PER CATEGORY, AFTER ITS NAMED ROWS ═══════════════
         The rows the reader named are `data-rest`-less and stand open; the rest of the category folds
         behind one line. ⚠ The button is a CHILD OF THE GRID (so it flows with the tiles and is found
         by `filterTiles` on the same element), and it is excluded from the header's count badge — that
         badge answers 「how many layers are in this category」, not 「how many boxes did we draw」. */
      root.querySelectorAll('.lst-grid').forEach(g=>{
        const restT=Array.from(g.querySelectorAll('.lst-tile[data-rest="1"]'));
        if(restT.length){
          const b=document.createElement('button'); b.type='button'; b.className='lst-more';
          b.setAttribute('aria-expanded','false');
          const cv=document.createElement('span'); cv.className='lst-chev'; b.appendChild(cv);
          const tx=document.createElement('span'); tx.textContent=LA_MORE(restT.length); b.appendChild(tx);
          restT.forEach(t2=>{ t2.style.display='none'; });
          b.addEventListener('click',()=>{ const open=!g.classList.contains('rest-open');
            g.classList.toggle('rest-open',open); b.classList.toggle('open',open);
            b.setAttribute('aria-expanded',open?'true':'false');
            restT.forEach(t2=>{ t2.style.display=open?'':'none'; }); });
          g.appendChild(b);
        }
        /* ⚠ (#R469) the basics section carries no count: its answer is one of three choices, and a
           number beside it would be counting the switches those choices SET, not options to pick from. */
        if(g.querySelector('.lst-mode')) return;
        const h=g.previousElementSibling; if(h&&h.classList.contains('lst-sech')){ const c=document.createElement('span'); c.className='lst-cnt'; c.textContent=g.querySelectorAll('.lst-tile').length; h.appendChild(c); } });
      /* (tools-out-of-layers) the foot of the Layers panel is the layer PRESETS — layer state, so it stays here.
         The tools and the analysis strip that stood here (#R243 / #R766) are the Tools panel now (`mountTools`). */
      root.appendChild(presetsBlock());
      /* ⚠ (#R232) `#lst-root` was an ID and there can now be two of them on the page at once, so the
         root is found by CLASS within its own host. The id is kept on the sidebar's copy because
         tests and older selectors name it. */
      /* ══ ⚠⚠⚠ (#R766) THE STRIP IS RESCUED BEFORE THE ROOT THAT HOLDS IT IS THROWN AWAY ════════
         (tools-out-of-layers) The node carried in here is `#lyr-presets` now — `#layer-tools` goes to the
         Tools panel, which is not rebuilt by this — and the hazard below is the same one, measured on the strip:
         `#layer-tools` is a REAL node carried in here by `_placeLayerTools`, not a copy — so the
         `replaceWith` below discards it along with the root it is sitting in, and a DETACHED node is
         one `document.getElementById` can no longer find. MEASURED on a 375px phone before this
         block: after the second rebuild `#btn-correlate`, `#edu-mount` and `#lyr-presets` were gone
         from the document for the rest of the session — reorganizeLayerPanel rescues those three BY
         ID, the ids resolved to null, and it built a fresh empty strip over the top of them. Nothing
         reported it, because every surviving door still measured reachable.
         ⚠ IT IS PARKED IN `#layer-dropdown`, WHICH IS WHERE IT LIVED BEFORE THIS ROUND — never in
         `document.body`, where a strip with no panel around it would be drawn ON the map. The next
         `_placeLayerTools()` (the line after this rebuild) carries it back into the new section. */
      const old=host.querySelector('.lst-root');
      try{ const lt=old&&old.querySelector('#lyr-presets'); const dd=document.getElementById('layer-dropdown');
        if(lt&&dd) dd.appendChild(lt); }catch(_){}
      if(old) old.replaceWith(root); else bodyEl.appendChild(root);
      if(host===sb) root.id='lst-root';
      try{ window._placeLayerTools&&window._placeLayerTools(); }catch(_){}   /* (#R766) the strip follows the rebuild that just replaced its section */
      syncModes();   /* (#R469) marks the live mode and runs filterTiles, which is what shows/hides the eleven */
      filterTiles(host); }
    /* ══ (#R243) THE TOOLS BLOCK AT THE FOOT OF THE TILE BROWSER ═════════════════════════════════
       One entry today — the seismic-wave simulator — declared as data so a second one is a row in
       this array and nothing else. The glyph is inline SVG rather than an emoji (standing rule: no
       decorative emoji), and the press goes through `IntMapOS` so the palette, the map's right-click
       menu, the classic dropdown's button and this row are ONE path.
       ══ (#R258) …AND THE OTHER SIMULATIONS ARE ROWS IN IT ══════════════════════════════════════════
       「シミュレーション系のもので、レイヤーではないものは、地震波シミュレーターのようにツール欄に追加
         して。」 Everything below already existed and was reachable ONLY from the map's right-click
       menu — i.e. you had to know to right-click the ground to discover that this app can route
       water, propagate a tsunami or measure a radar shadow. They are not layers (nothing to switch
       on over the map; each opens a panel and owns the pointer), so the tools list is where they
       belong, exactly as #R243 put the earthquake simulator there.
       ⚠ EACH IS AN `IntMapOS` ACTION, REGISTERED HERE. #R242's rule is that a feature has one door
       and every UI presses the same one; the registration lives beside the row that needs it because
       js/app-body.js is at the tests/shell-app-body-modules-checks.test.mjs #R200 ⑤ line ceiling (4,400) with 22 lines of headroom, and the
       standing lesson from #R253 ⑥ / #R254 ⑨ is that a dependency goes to the CONSUMER.
       ⚠ A TOOL OPENED FROM A LIST HAS NO POINT UNDER THE CURSOR. The right-click menu hands each of
       these the coordinate it was opened on; from here there is none, so (#R298) a row that CANNOT
       OPEN without one ASKS — `_askPoint` below, three of them (#R299). Until then the camera's own
       centre was passed as though it had been chosen, which is the report this round answers. */
    /* a tool row's icon is a MARKUP OBJECT (js/safe-html.js) — the row (_toolRow) escapes one that is not */
    const _svg=(d)=>window.IntMapSafe.trusted('<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>');
    const SVG_QUAKE=_svg('<path d="M2 13h3.2l2.1-6.4 3 12.2 2.6-9.1 1.9 3.3H22"/>');
    /* ⚠ (#R296) SVG_WAVE / SVG_FLOOD / SVG_TRANSIT / SVG_RF / SVG_REPLAY stood here — the five icons of the rows removed below. An icon nothing draws is dead weight in the shell budget. */
    const SVG_TERR=_svg('<path d="M2 19l6-9 4 5.5 3-4L22 19z"/><path d="M2 19h20"/>');
    const SVG_LOS=_svg('<path d="M3 20V9"/><path d="M3 9l16 5"/><circle cx="20" cy="14.5" r="1.8"/><path d="M3 5v2"/>');
    const SVG_REACH=_svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>');
    const SVG_SUN=_svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>');
    const SVG_STAR=_svg('<path d="M12 3l1.9 4.6 5 .4-3.8 3.3 1.2 4.9L12 13.6 7.7 16.2l1.2-4.9L5.1 8l5-.4z"/>');
    const SVG_MOON=_svg('<path d="M20 14.2A8.4 8.4 0 0 1 9.8 4 8.5 8.5 0 1 0 20 14.2"/>');   /* (space-expansion) js/icons.js `moon` */
    const SVG_PLUME=_svg('<path d="M4 20c0-5 3-6 3-9a3 3 0 016 0c0 4 4 3 4 7"/><path d="M3 20h18"/>');
    /* (#R670) a virion: a body with the spikes that make it one rather than a plain circle */
    const SVG_VIRUS=_svg('<circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>');
    /* (#R261) the five below — see the ⚠⚠⚠ note on SIM_TOOLS */
    const SVG_DRONE=_svg('<circle cx="12" cy="12" r="2.4"/><path d="M10 10L6.5 6.5M14 10l3.5-3.5M10 14l-3.5 3.5M14 14l3.5 3.5"/><circle cx="5" cy="5" r="2.1"/><circle cx="19" cy="5" r="2.1"/><circle cx="5" cy="19" r="2.1"/><circle cx="19" cy="19" r="2.1"/>');
    /* (#R291) a signpost: the fork this app has been unable to show anybody for seven rounds */
    const SVG_PHOTO_LOCATE=window.IntMapSafe.trusted('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 18l5-6 3.5 4L15 11l6 7z"/><rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><circle cx="8" cy="9" r="1.6"/></svg>');
    const SVG_DIRECTIONS=_svg('<path d="M12 21.5v-6.2"/><path d="M12 15.3L6.6 9.9V5.4"/><path d="M12 15.3l5.4-5.4V5.4"/><circle cx="6.6" cy="4" r="1.6"/><circle cx="17.4" cy="4" r="1.6"/>');
    /* ══ ⚠⚠⚠ (#R298) A TOOL THAT NEEDS A POINT ASKS FOR THE POINT ═════════════════════════════════
       「地点を選ばないといけない系のツール、押したら勝手に地図中心を選択しているものとして結果を出すのを
         辞めろ。」 Five rows below handed the CAMERA's centre to a tool as though the reader had chosen
       it: pressing 「ここからの星空」 produced a sky, a horizon and a set of rise times
       for a coordinate nobody named, and because the answer looks exactly like an answer there is
       nothing about it to notice. The comment two blocks up said so in as many words («from here the
       subject is «where I am looking»»), which is a decision the reader never made.

       ⚠⚠ #R298 ALSO WROTE 「a point the reader has already chosen is not asked for twice — a pin they
       dropped, or the point they picked for the previous tool — but only while it is on screen」, AND
       #R307 REMOVED THAT: it is the 「そのあとのやつも全部その地点で強制開始」 the reader named. See the
       note beside `_askPoint` below; there is no remembered point and no pin fallback in this file.
       ══ ⚠⚠⚠ (#R299) …AND THE ROWS THAT DO NOT NEED ONE ARE NOT ASKED AT ALL ════════════════════════
       「いやあたらしいピルUI勝手に作るな。既存のやつを、いきなり勝手に地図中心を選択しているという前提で
         勝手に計算して結果を表示するのを辞めろってこと。まずは地点を選ばせろってこと。最初に地点選ぶ必要
         のないものまで全部最初に選ばせようとするな。」 Two separate corrections, and #R298 got both wrong
       in the same direction — it made the centre reachable again by GROWING the shared bar.
         ① The extra pill 「地図の中心を使う」 (`.im-pick-alt`, built into #R196's bar from here) is gone.
            It is the 「あたらしいピルUI」 the reader means, and `_hereLL()` went with it: no row in this
            file names the camera's centre any more, so there is no door left for it to come back
            through. #R196's bar itself — crosshair, one line of instruction, × and Esc — is untouched.
         ② `_askPoint` is on the rows that cannot answer without a point: `sim.los` (js/viewshed.js
            `open()` dereferences `lngLat.lng`), `sim.nightSky` (an invalid ll returns false) and
            `sim.reach` (its panel had no way to name a point at all until the ◎ button #R299 adds to
            it). `sim.terrainWater` opens on the CURRENT VIEW RECTANGLE when given nothing
            (js/terrain-water.js `build()`), so it is not asked — 「最初に地点選ぶ必要のないものまで全部
            最初に選ばせようとするな」 is the other half of the same sentence.
       ⚠ AND `sim.sun` NO LONGER RUNS THE ANNUAL ANALYSIS ON OPENING. `analysePoint(centre)` printed a
       year's sunlight hours for a coordinate nobody had chosen, which is the second half of the
       sentence above; the ◎ 「地点の日照時間」 button and Atlas's `sunHours` still run it, for a point
       somebody named. Nothing is removed — the automatic guess is.
       ══ ⚠⚠⚠ (#R302) …AND `sim.sun` IS ASKED TOO, BECAUSE NAMING THE GUESS IS STILL GUESSING ═══════
       The sentence came a third time. #R299's exemption for this row rested on the panel WRITING
       「観測地点は地図の中心」 above its numbers — but the numbers were still computed, still printed and
       still drawn on the map for a coordinate nobody chose. It is a fourth `_askPoint` row now, and
       js/sims.js treats 「no point」 as a real state instead of falling back to the camera. */
    /* ══ ⚠⚠⚠ (#R307) 「一回地点選んだらそのあとのやつも全部その地点で強制開始とかあほか。」 ═══════
       #R298 wrote 「A POINT THE READER HAS ALREADY CHOSEN IS NOT ASKED FOR TWICE — a pin they dropped,
       or the point they picked for the previous tool — but only while it is ON SCREEN」, and that
       second half is what the reader has now rejected. `_picked` was remembered for the session, so
       the FIRST tool asked and every tool after it opened silently on that coordinate: 「ここからの
       星空」 answered for wherever the reachable-area origin happened to be, and nothing on screen
       said which point it had used. A point chosen for one question is not the answer to the next
       one, and 「まずは地点を選ばせろ」 has now been said four times.
       → A ROW IN THIS LIST ALWAYS ASKS. There is no remembered point and no pin fallback left here,
         so there is no door for a coordinate nobody chose FOR THIS TOOL to come back through.
       ⚠ NOTHING IS REMOVED FROM THE TOOLS THEMSELVES. Every one of them still opens on a named point
         from the doors that HAVE one — the map's right-click item (the coordinate it was opened on),
         Atlas, and each panel's own ◎ 「地点を変える…」 button. What is gone is the guess.
       ⚠ AND THE ROWS THAT DO NOT NEED A POINT ARE STILL NOT ASKED (#R299): `sim.terrainWater` opens
         on the current view rectangle, and the four rows below are the only callers of this. */
    function _askPoint(run,id){
      const fire=(ll)=>{
        try{ return Promise.resolve(run({ lng:+ll.lng, lat:+ll.lat })); }catch(_){ return Promise.resolve(false); } };
      const P=window.IntMapPick;
      const name=(()=>{ try{ const t=TOOLS.find(x=>x.id===id); return t?t.label():''; }catch(_){ return ''; } })();
      return new Promise(resolve=>{
        let done=false, watch=0;
        const tidy=()=>{ if(watch){ stopTick(watch); watch=0; } };
        /* (#R299) a cancelled pick opens NOTHING — not the tool at the centre, not the tool empty */
        const end=(ll)=>{ if(done) return; done=true; tidy();
          if(!ll){ resolve(false); return; }
          Promise.resolve(fire(ll)).then(resolve,()=>resolve(false)); };
        /* ⚠ (#R302) THE APP'S OWN RED MESSAGE SAYS IT, NOT A NEW PIECE OF CHROME ═══════════════════
           「普通の既存の赤メッセージ使ってください。…まずは地点を選ばせろってこと。」 #R298 answered the same
           sentence by inventing a pill on the shared bar and #R299 took it away again, which left the bar
           arming SILENTLY: the map waits for a tap and nothing in the reader's own language says so.
           `imToast` is the app's existing toast — `.sat-toast` on --info-mil (#ff3b30), the same red
           js/community.js's 「まず初めに場所を選ばせろ」 uses — and the sentence it carries is the SAME one
           the bar's hint carries, so the two cannot drift apart in nine languages. No new element, no
           new class, no new string.
           ══ ⚠⚠⚠ (#R305) …AND IT SAYS IT **INSTEAD OF**, NOT AS WELL AS ═══════════════════════════
           「いや並行してどちらも出てくるとかあほか。」 #R302 added the toast and left #R298's bar armed, so
           one press of one row put the same sentence on the screen twice, in two different shapes, at
           the same moment. The reader asked for the red message; the pill is the thing they asked
           twice not to have. `announce:false` arms the same gesture — crosshair, Esc, one-shot click,
           `abort()` — with the banner off (js/map-pick.js), so exactly one thing speaks. */
        const ask=(name?(name+' — '):'')+T('Tap the map to choose a point','地図をタップして地点を選んでください','Zum Wählen eines Punktes auf die Karte tippen','Нажмите на карту, чтобы выбрать точку','Toca el mapa para elegir un punto');
        let armed=false;
        try{ armed=!!(P&&P.start&&P.start({ onPick:(ll)=>end(ll), onCancel:()=>end(null), hint:ask, announce:false })); }catch(_){ armed=false; }
        /* a tool that cannot ask says why, rather than quietly answering for the centre instead */
        if(!armed){ try{ HOST.satToast(T('The map is not ready to choose a point yet','地図がまだ地点を選べる状態ではありません','Die Karte ist noch nicht bereit, einen Punkt zu wählen','Карта ещё не готова к выбору точки','El mapa aún no está listo para elegir un punto')); }catch(_){}
          end(null); return; }
        try{ (HOST.imToast||HOST.satToast)(ask); }catch(_){}   /* (#R302) armed → the red toast that says so */
        /* the bar can also be torn down by `abort()` — a panel closing, the engine swapping — and that
           path notifies nobody, so a gesture that stopped existing is noticed by watching it. */
        /* ⚠ the key carries the serial: two rows asked one after the other are two live watches, and a
           shared key would REPLACE the first — leaving its promise waiting for ever. */
        watch=everyTick(tickKey('map-ui:ask-point'),400,()=>{ try{ if(!P.active()) end(null); }catch(_){ end(null); } });
      });
    }
    const _lazy=(name,fn)=>(a)=>window.IntMapLazy.need(name).then(()=>{ try{ return !!fn(a); }catch(_){ return false; } });
    /* (data-studio) the studio's controller once a press of its row has fetched it — the row's `mod` (below) asks it, not window */
    let dsOpened=null;
    const SIM_TOOLS=[
      /* ══ ⚠⚠⚠ (#R291) THE ROUTING ENTRY, AND WHY IT IS THE FIRST ROW ═════════════════════════════
         「経路機能の正式な入口は、必ず Layers → Tools → Directions / 経路 に置いてください。」
         MEASURED before writing this: js/routing.js exported `openPanel` and NOTHING in the program
         called it — not this list, not the right-click menu, not IntMapOS, not index.html. A rich
         directions panel with via points, avoid options, drawn keep-out areas and six analyses had
         been unreachable since #R84; typing a sentence at Atlas was the only way into routing at
         all. That is the same shape as #R261's five simulators with no door, one notch worse,
         because this one is the everyday feature rather than a specialist one — which is also why
         it sits ABOVE the simulators rather than at the end of them.
         ⚠ (#R299 追記) THIS PARAGRAPH DESCRIBED #R291's RULE, WHICH #R296 INVERTED FOUR ROUNDS AGO.
         It said 「a second press closes the panel and the route stays drawn (§2.2); only 『経路を消去』
         throws it away」. MEASURED on production R299: a second press leaves `hasRoute()` false and
         every `imroute-*` layer at 0 features — because 「経路機能を閉じても地図に経路が残り続ける
         のをやめろ」 made CLOSING mean CLEARING, and this row closes through the same `close()` as
         the × does. The behaviour is the instruction; the sentence was the stale copy, in the third
         of three files that stated the same fact.
         ⚠ `isOpen` / `close` are still THE PANEL's — the row asks them to decide whether a press
         opens or closes. What follows from closing belongs to js/routing-ui.js `close()`.
         `dot` reads the store, so it goes out with the route rather than lying about one that is
         no longer drawn.
         ⚠ NO NEW FLOATING BUTTON ANYWHERE — 「地図上へ新しい常設フローティングボタンを追加しない」. */
      { id:'tool.directions', mod:'IntMapRouteUI', ic:SVG_DIRECTIONS, en:'Directions', group:'tool',
        keys:'route directions navigation journey trip 経路 ルート 道順 経路案内 ナビ Route Wegbeschreibung маршрут путь ruta indicaciones',
        run:_lazy('routeUi',()=>window.IntMapRouteUI&&window.IntMapRouteUI.open()),
        dot:()=>{ try{ return !!(window.IntMapRouteStore&&window.IntMapRouteStore.hasRoute()); }catch(_){ return false; } },
        label:()=>T('Directions','経路','Route','Маршрут','Cómo llegar'),
        hint:()=>T('Plan routes by car, transit, walking or cycling','車・公共交通・徒歩・自転車の経路を検索','Routen mit Auto, ÖPNV, zu Fuß oder Rad planen','Маршруты на авто, транспорте, пешком или на велосипеде','Rutas en coche, transporte, a pie o en bici') },
      /* ══ (#R527) 「山並み写真から撮影地点・撮影方向を探す」 ═══════════════════════════════════════
         The panel is a lazy chunk and so is everything it computes with; this row costs the shell a
         label. docs/PHOTO-GEOLOCATION.md says what it can and cannot do. */
      { id:'tool.photoLocate', mod:'IntMapPhotoGeo', ic:SVG_PHOTO_LOCATE, en:'Photo location', group:'tool',
        keys:'photo picture skyline mountain where taken geolocate camera 写真 山並み 稜線 撮影地 撮影地点 撮影方向 位置特定 Foto Berg Kammlinie Aufnahmeort фото гора горизонт место съёмки foto montaña cumbres lugar',
        run:_lazy('photoGeo',()=>window.IntMapPhotoGeo&&window.IntMapPhotoGeo.open()),
        dot:()=>{ try{ return !!(window.IntMapPhotoGeo&&window.IntMapPhotoGeo.hasPhoto()); }catch(_){ return false; } },
        label:()=>T('Photo location','写真の撮影地点','Aufnahmeort eines Fotos','Место съёмки фото','Lugar de la foto'),
        hint:()=>T('Match a mountain skyline in a photo against the terrain','写真の山並みを地形と照合して撮影地点を探す','Kammlinie eines Fotos mit dem Gelände abgleichen','Сопоставить линию гор на фото с рельефом','Comparar la línea de cumbres de una foto con el terreno') },
      /* (map-next) MY MAP — the reader's own pins, lines and areas with names and notes, kept in this browser, carried by
         the share link (js/map-state.js `mymap`), measured, analysed and exported (js/my-map.js). A lazy chunk: this row
         costs the shell a label. `mod` lights the row while the panel is open and makes a second press close it. */
      { id:'tool.myMap', mod:'IntMapMyMap', ic:_svg('<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'), en:'My map', group:'tool',
        keys:'my map mymap custom map draw pin line area note annotate sketch share story マイマップ 自分の地図 地図を作る 作図 描く ピン 線 範囲 メモ 注記 共有 書き出し',
        run:_lazy('myMap',()=>{ const M=window.IntMapMyMap; return !!(M&&M.open()); }),
        dot:()=>{ try{ const M=window.IntMapMyMap, s=M&&M.state(); return !!(s&&s.showing&&s.showing.count); }catch(_){ return false; } },
        label:()=>T('My map','マイマップ'),
        hint:()=>T('Draw pins, lines and areas with notes; keep, share and analyse them','ピン・線・範囲とメモを描き、保存・共有・分析する') },
      /* (learn-quests) questions made from the map's own data, answered on the map (js/quest-panel.js — a chunk of its own,
         reached by import(); it publishes no global, so the row carries no `mod` and a press always opens it). */
      { id:'tool.learnQuest', ic:_svg('<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>'), en:'Learn quests', group:'tool',
        keys:'learn quest quiz game geography history where when city year challenge class lesson 学ぶ クエスト クイズ 場所当て 年代当て 地理 歴史 挑戦 授業',
        run:()=>import('./quest-panel.js').then(m=>m.openQuest()).then(()=>true,()=>{ try{ HOST.imToast(T('Learn quests could not be loaded — check your connection and try again.','学ぶクエストを読み込めませんでした。接続を確認して、もう一度お試しください。')); }catch(_){} return false; }),
        label:()=>T('Learn quests','学ぶクエスト'),
        hint:()=>T('Find cities and guess years on the map, then share the same set with a class','都市の場所当てと年代当てを地図で。同じ問題をクラスに配れる') },
      /* (data-studio) DATA STUDIO — the reader's own table (CSV, TSV, Excel, pasted) bound to countries or cities, coloured by a
         column, handed to analysis and published as a link (js/data-studio.js). A lazy chunk: this row costs the shell a label. */
      { id:'tool.dataStudio', mod:()=>dsOpened, ic:_svg('<path d="M3 5h18M3 12h18M3 19h18M9 5v14"/>'), en:'Data studio', group:'tool',
        keys:'data studio table spreadsheet csv excel xlsx choropleth colour by country city join publish link データスタジオ 表 スプレッドシート エクセル 塗り分け 国別 都市別 結合 公開 リンク',
        run:()=>import('./data-studio.js').then(m=>{ dsOpened=m.studio(HOST); return !!dsOpened.open(); }).catch(()=>false),
        dot:()=>{ try{ const s=dsOpened&&dsOpened.state(); return !!(s&&s.drawn); }catch(_){ return false; } },
        label:()=>T('Data studio','データスタジオ'),
        hint:()=>T('Map your own table by country or city, colour it, analyse it and share it as a link','自分の表を国や都市に結び、塗り分け・分析し、リンクで公開する') },
      /* (wave4-mobility) WORLD FLOWS — who a country is connected to by people, goods, submarine cables and airline routes, as arcs
         on the map that follow the clock (js/world-flows.js — a chunk of its own, reached by import(); it publishes no global, so
         the row carries no `mod` and a press always opens it). */
      { id:'tool.worldFlows', ic:_svg('<circle cx="5" cy="17" r="2"/><circle cx="19" cy="17" r="2"/><path d="M6.6 15.6C8.6 8.5 15.4 8.5 17.4 15.6"/><path d="M15.2 11.6l2.2 4 1.6-4.2"/>'), en:'World flows', group:'tool',
        keys:'world flows connections migration migrants diaspora trade exports imports partners cables flights routes 世界とのつながり つながり 移民 在外 出身者 貿易 輸出 輸入 貿易相手 海底ケーブル 航空路',
        run:()=>import('./world-flows.js').then(m=>m.openFlows({})).then(()=>true,()=>{ try{ HOST.imToast(T('World flows could not be loaded — check your connection and try again.','世界とのつながりを読み込めませんでした。接続を確認して、もう一度お試しください。')); }catch(_){} return false; }),
        label:()=>T('World flows','世界とのつながり'),
        hint:()=>T('Who a country is connected to — people, goods, data cables and flights — over time','国と国のつながり（人・モノ・データ・航空路）とその変化') },
      { id:'sim.seismic', mod:'IntMapSeismic', ic:SVG_QUAKE, run:null,   /* registered in js/app-body.js beside the OS kernel */
        label:()=>T('Earthquake simulator','地震シミュレーター','Erdbeben-Simulator','Симулятор землетрясений','Simulador de terremotos'),
        hint:()=>T('Place a source and watch the shaking spread','震源を置いて揺れの広がりを見る','Herd setzen und die Erschütterung verfolgen','Задайте очаг и смотрите, как расходятся колебания','Coloque una fuente y vea propagarse el temblor') },
      /* ══ ⚠⚠⚠ (#R670) 「LayersのToolsからアクセスできるように。」 — AND THE ROW GOES *HERE* ═══════════
         #R666 answered that instruction by appending a button to `#layer-tools`, and the note thirty
         lines above this file's tool CSS is the reason that was wrong: `#layer-tools` lives inside
         `#layer-dropdown`, the CLASSIC dropdown, and `imLayerPanel` has defaulted to `'right'` since
         #R154. MEASURED on the shipped R666 build: `#btn-pandemic-sim` exists, its handler opens the
         simulator correctly, `IntMapOS.has('sim.pandemic')` is true — and the button's bounding rect
         is 0×0 because its ancestor is `display:none` for every reader on the default setting. The
         reader's Tools list had ten rows and none of them was this one.
         ⚠ THIS IS THE SECOND TIME THE SAME ANSWER WAS GIVEN TO THE SAME INSTRUCTION. #R242 did it for
         the earthquake simulator and #R243 had to re-do it here. What makes a tool reachable is a row
         in THIS list, because this is the list the panel a reader opens is built from.
         ⚠ `mod` IS WHY THE ROW LIGHTS AND A SECOND PRESS CLOSES (#R264). js/playground.js publishes
         `window.IntMapPandemic` with `isOpen` / `close` for exactly the contract `_toolOn`/`_toolOff`
         ask for; before the lazy module has ever run, the global is absent and the row is simply
         unlit, which is the truth. The OPEN goes through `IntMapOS.exec('sim.pandemic')` like every
         other row — one door, and the Layers button, the palette and Atlas all press it. */
      { id:'sim.pandemic', mod:'IntMapPandemic', ic:SVG_VIRUS, run:null,   /* registered in js/app-body.js beside the OS kernel */
        keys:'pandemic epidemic outbreak virus disease infection seir パンデミック 感染症 流行 感染 疫病 ウイルス Pandemie Seuche Ausbruch пандемия эпидемия вспышка вирус pandemia epidemia brote virus',
        label:()=>T('Pandemic Simulator','パンデミック・シミュレーター','Pandemie-Simulator','Симулятор пандемии','Simulador de pandemia'),
        hint:()=>T('Seed an outbreak and watch it cross real borders','流行の発生地点を置いて、実際の国境を越える様子を見る','Einen Ausbruch setzen und über echte Grenzen verfolgen','Задайте очаг и смотрите, как он пересекает реальные границы','Siembre un brote y véalo cruzar fronteras reales') },
      /* ══ ⚠ (#R296) NO ROW FOR THE TSUNAMI — 「津波シミュレータはボタンを設置しないように。（地震シミュ
         レータありきの機能なため、直接アクセスUIは不要。）」 ═════════════════════════════════════════════
         `IntMapTsunami` (js/tsunami.js) is NOT removed and nothing about it changes: it is the shallow-
         water propagation model the earthquake simulator opens once a source has a magnitude and a
         depth, which is the only state in which it has anything to solve. A row here offered it from a
         standing start, where the reader would have had to invent a rupture for it — the same
         「invented data」 the standing rules forbid. Atlas still reaches it, and so does #R261's share
         link; what is gone is the button that starts with nothing. */
      { id:'sim.terrainWater', mod:'IntMapTerrainWater', ic:SVG_TERR, en:'Terrain & water simulator',
        /* (#R299) NO POINT IS ASKED FOR — with none, `open()` builds on the rectangle now in view */
        run:_lazy('terrainWater',()=>window.IntMapTerrainWater&&window.IntMapTerrainWater.open()),
        label:()=>T('Terrain & water simulator','地形編集・水流シミュレーター','Gelände- & Wasser-Simulator','Симулятор рельефа и водотока','Simulador de terreno y agua'),
        hint:()=>T('Sculpt the ground, pour water, build a levee','地形を盛る・削る、水を流す、堤防を引く','Gelände formen, Wasser gießen, Deich ziehen','Лепите рельеф, лейте воду, стройте дамбу','Modele el terreno, vierta agua, trace un dique') },
      /* ⚠⚠ (#R264) THIS ROW HAS NEVER OPENED ANYTHING, AND THAT IS NOT THIS ROUND'S FIX. MEASURED on
         the shipped build: `IntMapRadiation` (js/sims.js) exposes `run / clear / ISOTOPES / SOURCES /
         ZONES / resolveSite` and has NO `openPanel` — `typeof` it is `undefined`, the call throws,
         the catch returns false, and `IntMapOS.exec('sim.radiation')` measured **false**. Unlike the
         other twelve this simulator has no panel AT ALL; Atlas's `run(site, opts)` is its only door,
         and picking an isotope and a release rate on the reader's behalf is exactly the invented
         data the standing rules forbid. Reported rather than papered over. `mod` is still real: the
         row lights when a plume IS on the map and a second press clears it. */
      { id:'sim.radiation', mod:'IntMapRadiation', ic:SVG_PLUME, en:'Radioactive plume simulator',
        run:_lazy('radiation',()=>window.IntMapRadiation&&window.IntMapRadiation.openPanel()),
        label:()=>T('Radioactive plume simulator','放射性プルーム拡散シミュレーター','Simulator radioaktiver Fahnen','Симулятор радиоактивного шлейфа','Simulador de pluma radiactiva'),
        hint:()=>T('Disperse a release on the live wind field','実際の風の場で放出を拡散させる','Freisetzung im realen Windfeld ausbreiten','Выброс в реальном поле ветра','Dispersa una emisión con el viento real') },
      /* ══ (science-instruments) IF IT ERUPTED NOW — the volcanic-ash what-if (js/ash-plume.js) ══════
         The volcano card's 「いま噴火したら、灰はどこへ？」 and Atlas's `sim.ashPlume` open it on a named GVP
         volcano. From this list there is no volcano under the cursor, and the panel opened on nothing
         shows 「火山が選ばれていません」 above a disabled Run — so, like the four rows that answer for one
         coordinate (#R298/#R299), it ASKS: the tapped point becomes the vent, exactly the `lng`+`lat`
         door Atlas's schema already offers. ⚠ A stated point carries no vent height, so the panel takes
         the vent at 0 m (js/ash-plume.js `open`); a named volcano brings its GVP elevation and rock.
         ⚠ The kernel id is the Atlas capability's own (`sim.ashPlume`), so the palette, this row and
         Atlas press one door. `ic` is read when the list is built — js/icons.js needs IntMapSafe. */
      { id:'sim.ashPlume', mod:'IntMapAshPlume', get ic(){ return icon('volcano',{size:16}); }, en:'Volcanic ash — if it erupted now',
        keys:'volcano volcanic ash eruption tephra plume ashfall vaac 火山 火山灰 噴火 降灰 噴煙',
        run:()=>_askPoint(_lazy('ashPlume',(ll)=>{ const A=window.IntMapAshPlume; return A&&A.open({ lng:ll.lng, lat:ll.lat }); }),'sim.ashPlume'),
        label:()=>T('Volcanic ash — if it erupted now','火山灰 — いま噴火したら'),
        hint:()=>T('Where the ash of an eruption here would go on the live upper-air wind','ここで噴火したら、実際の上空の風で灰がどこへ行くか') },
      /* ══ (wave4-science) AFTERSHOCK FORECAST (js/aftershock.js) ══════════════════════════════════════
         From this list there is no earthquake under the cursor, so the card opens on its chooser — the M5.5+ earthquakes of the
         last 30 days (USGS's own summary feed) — rather than asking for a point: a forecast belongs to an earthquake, not to a
         place. The popup, the earthquake record and Atlas `sim.aftershocks` open it on a named quake. One kernel id for all. */
      { id:'sim.aftershocks', mod:'IntMapAftershock', get ic(){ return icon('chart',{size:16}); }, en:'Aftershock forecast',
        keys:'aftershock aftershocks forecast probability omori earthquake sequence seismic 余震 余震確率 余震の見通し 地震 確率 大森',
        run:_lazy('aftershock',()=>{ const A=window.IntMapAftershock; return A&&A.open({}); }),
        label:()=>T('Aftershock forecast','余震の見通し'),
        hint:()=>T('After a large earthquake, the chance of aftershocks of each size — and how well such forecasts have done','大きな地震のあと、各規模の余震が起きる確率と、その見通しの当たり具合') },
      /* ⚠ (#R296) ONE ROW FOR BOTH — 「電波・通信圏と見通し線解析を統合して」. The panel switches between
         「見通し線」 (geometry / radar shadow) and 「電波・通信圏」 (the same viewshed with refraction, a
         frequency and a link-budget range); the `sim.rf` row that stood below is gone with it. */
      { id:'sim.los', mod:'IntMapLOS', ic:SVG_LOS, en:'Radio coverage & line of sight',
        keys:'radio rf coverage signal antenna line of sight viewshed radar shadow 電波 通信圏 アンテナ 見通し線 レーダー Funkabdeckung Sichtlinie радиопокрытие видимость cobertura visión',
        run:()=>_askPoint(_lazy('los',(ll)=>window.IntMapLOS&&window.IntMapLOS.open(ll)),'sim.los'),
        label:()=>T('Radio coverage & line of sight','電波・通信圏／見通し線','Funkabdeckung & Sichtlinie','Радиопокрытие и линия видимости','Cobertura de radio y línea de visión'),
        hint:()=>T('Signal from a transmitter here, and what the terrain hides','ここに置いた送信機の到達範囲と、地形が隠すもの','Reichweite eines Senders hier und was das Gelände verbirgt','Дальность передатчика здесь и что скрывает рельеф','Alcance de un emisor aquí y lo que oculta el terreno') },
      /* ⚠ (#R296) ONE REACHABILITY ROW — 「到達圏と公共交通機関の到達圏に分離するのを辞めろ」. 公共交通 is
         a fourth transport in this panel now (js/map-tools.js), answered by the same rail model that
         used to have a row of its own; the `sim.transitReach` row that stood below is gone with it. */
      { id:'sim.reach', mod:'IntMapIsochrone', ic:SVG_REACH, en:'Reachable area',
        keys:'isochrone reach transit rail 到達圏 公共交通 鉄道 電車 Erreichbarkeit ÖPNV доступность транспорт alcanzable transporte',
        run:()=>_askPoint((ll)=>{ try{ return !!(window.IntMapIsochrone&&window.IntMapIsochrone.open(ll)); }catch(_){ return false; } },'sim.reach'),
        label:()=>T('Reachable area (drive/walk/cycle/transit)','到達圏（車・徒歩・自転車・公共交通）','Erreichbarkeit (Auto/Fuß/Rad/ÖPNV)','Зона доступности (авто/пешком/вело/транспорт)','Área alcanzable (coche/pie/bici/transporte)'),
        hint:()=>T('How far you get in a given time','決めた時間でどこまで行けるか','Wie weit man in einer Zeit kommt','Как далеко можно уехать за время','Hasta dónde se llega en un tiempo') },
      { id:'sim.sun', mod:'IntMapSun', ic:SVG_SUN, en:'Sunlight hours & shade',
        /* ⚠⚠⚠ (#R302) THIS ROW WAS THE ONE THE SENTENCE WAS ABOUT ═══════════════════════════════════
           「いきなり勝手に地図中心を選択しているという前提で勝手に計算して結果を表示するのを辞めろってこと。
             まずは地点を選ばせろってこと。」 #R299 exempted this row on the grounds that the panel NAMES its
           own observer. MEASURED on that build: pressing it printed the sun's altitude, its azimuth,
           sunrise, noon and sunset, and drew the cast shadows, for `GE().camera.getCenter()` — with
           「観測地点は地図の中心」 written above them. Naming the guess is not the same as not guessing, and
           the reader has now said so. It asks first, like the three rows above it. */
        run:()=>_askPoint(_lazy('sun',(ll)=>{ if(!window.IntMapSun) return false; window.IntMapSun.open(ll); return true; }),'sim.sun'),
        label:()=>T('Sunlight hours & shade','日照時間・影の解析','Sonnenstunden & Schatten','Часы солнца и тени','Horas de sol y sombra'),
        hint:()=>T('Where the sun reaches, hour by hour','時間ごとに日が当たる場所','Wo die Sonne stündlich hinkommt','Куда солнце попадает по часам','Dónde llega el sol, hora a hora') },
      { id:'sim.nightSky', mod:'IntMapNightSky', ic:SVG_STAR, en:'Night sky from here',
        run:()=>_askPoint(_lazy('nightSky',(ll)=>window.IntMapNightSky&&window.IntMapNightSky.open(ll)),'sim.nightSky'),
        label:()=>T('Night sky from here','ここからの星空','Sternhimmel von hier','Ночное небо отсюда','El cielo nocturno desde aquí'),
        hint:()=>T('The sky a person standing here has','ここに立つ人に見える空','Der Himmel, den man hier hat','Небо, которое видно отсюда','El cielo que se ve desde aquí') },
      /* (space-expansion) the almanac for one point and one night — sun, twilight, moon, planets, meteor showers,
         satellite passes and the eclipses seen from there. It asks for the point first, like the rows above (#R302). */
      { id:'sim.skyTonight', mod:'IntMapSkyAlmanac', ic:SVG_MOON, en:'The sky tonight',
        run:()=>_askPoint(_lazy('skyAlmanac',(ll)=>window.IntMapSkyAlmanac&&window.IntMapSkyAlmanac.open(ll)),'sim.skyTonight'),
        label:()=>T('The sky tonight','今夜の空（天文暦）'),
        hint:()=>T('Moon, planets, meteors, passes and eclipses from a point','月・惑星・流星群・衛星の通過・食をその地点から') },
      /* ══ ⚠⚠⚠ (#R261) FIVE MORE, AND THEY HAD NO UI DOOR AT ALL ═════════════════════════════════════
         「シミュレーション系のもので、レイヤーではないものは、地震波シミュレーターのようにツール欄に
           追加して。（続き）」 — the same sentence as #R258, sent again, and #R258's fix was real but
         one shelf short. It swept the tools reachable from the MAP'S RIGHT-CLICK MENU into this list
         (that was the set it went looking at). MEASURED on the shipped build by asking, for every
         `window.IntMap*` object that has an `open`/`toggle`, which UI presses it:

             IntMapDrone         js/atlas-console.js:2383   — and nothing else
             IntMapDisaster      js/atlas-console.js:2654   — and nothing else
             IntMapTransitReach  js/atlas-console.js:2116   — and nothing else
             IntMapRF            js/atlas-console.js:2522   — and nothing else
             IntMapEarthReplay   js/atlas-console.js:2658   — and nothing else

         Every one of them is a simulation, none of them is a layer, and the ONLY way to run any of
         them was to type a sentence at the AI and hope it picked that intent — no button, no menu
         entry, not even a right-click. A terrain-aware drone flight planner (#R174/#R184) and a
         radio-coverage model have been in this program for seventy rounds behind a door nobody can
         see. They are rows here now, exactly like the other eight.
         ⚠ (#R296) #R261's note here said 「⛰ Slope / aspect」 (`IntMapSlope`) was NOT added on purpose,
         because it was a LAYER with a row of its own and this instruction is about the things that are
         not. #R469 deleted that layer outright — 「⛰ 傾斜・斜面方向レイヤーは完全削除。」 — so there is
         no longer anything to exclude, and nothing here was ever a door to it. */
      { id:'sim.drone', mod:'IntMapDrone', ic:SVG_DRONE, en:'Drone flight planner',
        run:_lazy('drone',()=>window.IntMapDrone&&window.IntMapDrone.open()),
        label:()=>T('Drone flight planner','ドローン飛行計画','Drohnen-Flugplanung','Планировщик полёта дрона','Planificador de vuelo de dron'),
        hint:()=>T('Battery, clearance and no-fly zones over the real terrain','実地形の上で電池・対地高度・飛行禁止区域を解く','Akku, Bodenabstand und Sperrzonen über echtem Gelände','Батарея, высота над землёй и бесполётные зоны над реальным рельефом','Batería, margen sobre el suelo y zonas prohibidas en terreno real') },
      /* ══ ⚠⚠ (#R296) FOUR ROWS STOOD HERE AND NONE OF THEM DOES ANY MORE ═══════════════════════════
         · `sim.disaster` 「浸水・津波ハザード」 — 「災害シミュレーターは4つのうち、放射性物質拡散シミュ
           レーションを残し全削除」. Its fourth hazard only opened `IntMapRadiation`, which has its own row
           above (and, this round, its own panel), so nothing it could do is unreachable.
         · `sim.transitReach` 「公共交通の到達圏」 — 「到達圏と…分離するのを辞めろ」: the same model, as the
           `transit` transport of the reachable-area row above.
         · `sim.rf` 「電波到達範囲」 — 「電波・通信圏と見通し線解析を統合して」: a mode of the row above.
         · `sim.earthReplay` 「地球リプレイ」 — 「存在意義が不明だから全削除」: Chronos is that clock.
         ⚠ THE MODULES WENT WITH THEM where nothing else uses them (js/sims.js), which is what keeps this
         list from being a menu of names that no longer resolve. `IntMapTransitReach` and `IntMapTsunami`
         are the two that STAY — both are called by something else now. */
    ];
    /* one door per tool — the palette, Atlas and this row all press the same one (#R242).
       ⚠ CALLED FROM `mountTools()`, not from the factory body: this module is constructed during
       boot and `window.IntMapOS` is built later in js/app-body.js, so a registration at load time
       would be a silent no-op (#R200 ⑥'s shape, in a different file). The tile browser is assembled
       long after both exist (the desktop's Tools panel is built 1.5 s in), and `OS.has` keeps it idempotent. */
    /* ══ ⚠⚠⚠ (#R264) A TOOL CARD NOW CARRIES THE TOOL'S STATE ══════════════════════════════════════
       「…選択中はハイライトし…もう一度タイルを押したら選択解除されるように。」 A layer tile can do this
       because it owns a checkbox; a tool card owns nothing — the state lives in the simulator, so
       the card has to ASK it. `mod` on each row above is that module's global name, written ONCE
       per row beside the `run` that opens it, and these two read it:

         · `isOn` — `isOpen()` where the module has one, else `state().open`. Modules whose answer is
           a drawing rather than a panel (the plume, the transit reach) report their own source, so
           the highlight is read off what is on the map and cannot disagree with it.
         · `off`  — the module's `close()`. Five simulators had no way to be shut from outside and
           two could not say whether they were open at all; those are added in their own files this
           round (js/sims.js, js/viewshed.js, js/map-tools.js), reusing the body of the × their
           header already had, so there is one way out rather than two that drift apart.

       ⚠ NOT A SECOND SOURCE OF TRUTH. Nothing is cached here — every read goes to the module, so a
       panel closed by its own ×, by Atlas or by a keyboard shortcut is reflected the moment the row
       is re-synced, and a row can never be lit for a tool that is not running. */
    /* (data-studio) `mod` names a window global — or, for a module that publishes none (js/data-studio.js), is a function that
       answers its controller (null until it was fetched) */
    const _tmod=(t)=>{ try{ return (t&&t.mod)?((typeof t.mod==='function'?t.mod():window[t.mod])||null):null; }catch(_){ return null; } };
    const _toolOn=(t)=>{ const m=_tmod(t); if(!m) return false;
      try{ if(typeof m.isOpen==='function') return !!m.isOpen(); }catch(_){}
      try{ if(typeof m.state==='function'){ const s=m.state(); return !!(s&&s.open); } }catch(_){}
      return false; };
    const _toolOff=(t)=>{ const m=_tmod(t); if(!m||typeof m.close!=='function') return false;
      try{ return m.close()!==false; }catch(_){ return false; } };
    function registerSimTools(){ try{ const OS=window.IntMapOS; if(!OS||!OS.register) return;
      SIM_TOOLS.forEach(t=>{ if(!t.run) return; try{ if(OS.has&&OS.has(t.id)) return;
        OS.register(t.id,()=>Promise.resolve(t.run()),{label:t.en,group:t.group||'sim'}); }catch(_){} }); }catch(_){} }
    const TOOLS=SIM_TOOLS;
    /* ══ (tools-out-of-layers) THE TOOLS PANEL — 「何を見るか」と「何をするか」を分ける ══════════════════════════
       These rows stood at the foot of the Layers panel (#R243 → #R469), with the analysis strip carried in beside them
       (#R766), and the measuring tools — the same kind of thing — sat in a separate 「Measure ▾」 menu. A reader who
       opened Layers to choose what to SEE found fifteen things to DO under the layers. They are ONE panel now, in four
       sections, drawn where a reader goes for a verb: the desktop's 「ツール ▾」 (`#measure-dropdown`, the Measure menu
       it replaces) and the phone's Map tools sheet (`#tools-sheet`). ONE builder for both (`mountTools`), ONE registry
       (`SIM_TOOLS`), ONE door per row (`IntMapOS.exec`) — and the Layers panel draws none of them.
         · 測る・描く — the container's own measuring controls (`opts.measure`: the desktop's four buttons, the phone's
           proxy tiles). They are CARRIED in, not redrawn, so their handlers are the ones they always had.
         · 道具 / シミュレーション — the rows of `SIM_TOOLS`, split by the `group` each row already declares (the same
           field `registerSimTools` hands the kernel), so a new row lands in its section with no list written here.
         · 分析 — the real `#layer-tools` strip (compare, correlation, import, data & analysis, Playground), carried by
           `_placeLayerTools` exactly as #R766 carried it; only the place it is carried TO changed.
       ⚠ THE LAYERS SEARCH STILL FINDS A TOOL — #R291 「Layersの検索で route / directions / 経路 …から発見できるように」.
       While a query is typed, the matching rows are drawn under the layers by `filterTiles`, through the same `_toolRow`;
       with no query the Layers panel holds no tool row at all. */
    const TOOL_SECS=[
      ['measure', ()=>T('Measure & draw','測る・描く')],
      ['tool',    ()=>T('Utilities','道具')],
      ['sim',     ()=>T('Simulations','シミュレーション')],
      ['analysis',()=>T('Analysis','分析')] ];
    const _toolGroup=(t)=>t.group||'sim';   /* the same default `registerSimTools` hands the kernel */
    const _toolHosts=[];                    /* { root, opts } — every mounted Tools panel */
    const _toolNm=(t)=>((t.label()+' '+t.hint()+' '+(t.en||'')+' '+(t.keys||'')).toLowerCase());   /* (#R291) findable by what it IS too */
    const _pick=(f)=>{ try{ if(typeof f==='function') f(); }catch(_){} };
    /* ONE ROW — drawn by the Tools panel and by a Layers search alike. `pick` is what the surface it sits in does after
       a press (the desktop menu closes, the phone's sheet goes down, the Layers overlay on a phone closes). */
    function _toolRow(t,pick){
      const b=document.createElement('button'); b.type='button'; b.className='lst-toolrow'+(_toolOn(t)?' on':''); b.dataset.act=t.id;
      const ic=document.createElement('span'); ic.className='lst-toolic'; ic.innerHTML=window.IntMapSafe.markup`${t.ic}`;
      const tx=document.createElement('span'); tx.className='lst-toolt';
      const nm=document.createElement('b'); nm.style.cssText='display:block;font-weight:600;'; nm.textContent=t.label();
      const hn=document.createElement('span'); hn.style.cssText='display:block;font-size:11px;color:var(--text-muted);line-height:1.35;margin-top:1px;'; hn.textContent=t.hint();
      tx.appendChild(nm); tx.appendChild(hn);
      const go=document.createElement('span'); go.className='lst-toolgo'; go.textContent='›';
      /* (#R291) a tool may own something that outlives its panel — a drawn route is the first —
         so a row can carry a quiet mark that says so without claiming the panel is open. */
      if(t.dot){ const d=document.createElement('span'); d.className='lst-tooldot'; d.hidden=!_toolDot(t);
        d.setAttribute('aria-label',T('active','使用中','aktiv','активно','activo')); tx.appendChild(d); }
      b.dataset.nm=_toolNm(t);
      b.appendChild(ic); b.appendChild(tx); b.appendChild(go);
      /* ⚠ (#R264) THE SECOND PRESS CLOSES — and it asks the module, not the class on this button.
         A row rebuilt while its tool is running, or a tool closed by its own × since this row was
         drawn, would both make a cached class lie; `_toolOn` is the live answer either way.
         ⚠ The OPEN still goes through `IntMapOS.exec` — one door, pressed by the palette, the
         right-click menu, Atlas and this row alike (#R242). Only the CLOSE is direct, because there is no
         OS action for it and inventing thirteen would be a second registry to keep in step. */
      b.addEventListener('click',()=>{
        if(_toolOn(t)){ _toolOff(t); syncTools(); _pick(pick); return; }
        /* ⚠⚠ (#R264 追記) THE SYNC WAITS FOR THE OPEN, IT DOES NOT GUESS HOW LONG IT TAKES. Eight of
           these rows are LAZY CHUNKS that take seconds, not the 340 ms a timeout was willing to wait;
           `OS.exec` hands back whatever the command returned, which for every lazy tool is the promise
           of its arrival, so that is what the sync hangs off. The timeout stays for plain values. */
        let p=null;
        try{ const OS=window.IntMapOS; if(OS&&OS.exec) p=OS.exec(t.id,{source:'ui'}); }catch(_){}
        syncTools(); setTimeout(syncTools,340);
        try{ if(p&&typeof p.then==='function') p.then(syncTools,syncTools); }catch(_){}
        _pick(pick); });   /* the panel over the map gets out of the way of the tool that needs the map */
      return b;
    }
    /* ONE FOLDING HEADING — a heading that folds its body, remembered for the session in `_secClosed` under a key no
       translated name can collide with: the ability #R469 gave the old Tools block, kept for each Tools section and for
       the Layers presets. Appends the heading and the body to `wrap` and hands back the body. */
    function _foldSec(wrap,headCls,bodyCls,sk,label){
      if(!(sk in _secClosed)) _secClosed[sk]=false;
      const closed=!!_secClosed[sk];
      const h=document.createElement('div'); h.className=headCls+(closed?' closed':'');
      h.setAttribute('aria-expanded',closed?'false':'true'); window.IntMapDialog.makeActionable(h);
      const cv=document.createElement('span'); cv.className='lst-chev'; h.appendChild(cv);
      const tt=document.createElement('span'); tt.textContent=label; h.appendChild(tt);
      const body=document.createElement('div'); body.className=bodyCls+(closed?' closed':'');
      h.addEventListener('click',()=>{ const now=!h.classList.contains('closed');
        h.classList.toggle('closed',now); h.setAttribute('aria-expanded',now?'false':'true');
        body.classList.toggle('closed',now); _secClosed[sk]=now; });
      wrap.appendChild(h); wrap.appendChild(body); return body; }
    /* a Tools section: a quiet iOS-style heading over its rows */
    function _toolSec(key,label,headless){
      const sec=document.createElement('div'); sec.className='tlp-sec'; sec.dataset.sec=key;
      if(headless){ const b=document.createElement('div'); b.className='tlp-body'; sec.appendChild(b); return sec; }
      _foldSec(sec,'tlp-sech','tlp-body','__tools_'+key+'__',label); return sec; }
    function _fillTools(h){ const root=h.root, o=h.opts||{};
      /* ⚠ (#R766's hazard) the carried strip leaves before the sections it sits in are thrown away, and is parked in
         `#layer-dropdown` — where it lived before it was ever carried — never in `document.body` */
      try{ const lt=root.querySelector('#layer-tools'), dd=document.getElementById('layer-dropdown'); if(lt&&dd) dd.appendChild(lt); }catch(_){}
      const meas=o.measure||null;
      root.textContent='';
      /* (tools-split) a host may hold only some sections — the desktop's 「ツール ▾」 holds 測る・描く and the button to its
         left holds the rest (the user, 2026-11-17: 「Tools…Measure & drawの三つだけ出るように。それ以外はその左に。」); a host
         that names none holds all of them (the phone's sheet). */
      const want=Array.isArray(o.sections)?o.sections:null;
      /* ⚠ A HOST THAT HOLDS EXACTLY ONE SECTION DRAWS NO HEADING: a fold over the only thing in the panel is a second
         press for nothing (the desktop's 「ツール ▾」 held a collapsible 「測る・描く」 over four buttons). The body goes
         straight into the root. The 分析 section is the exception only in shape: `placeLayerTools` finds the strip's
         place by `.tlp-sec[data-sec="analysis"] > .tlp-body`, so it keeps that wrapper — still without a heading. */
      const secs=TOOL_SECS.filter(([k])=>!want||want.indexOf(k)>=0), bare=secs.length===1;
      root.classList.toggle('tlp-bare',bare&&secs[0][0]!=='analysis');
      secs.forEach(([k,lbl])=>{
        const direct=bare&&k!=='analysis';
        const sec=direct?null:_toolSec(k,lbl(),bare);
        const body=direct?root:sec.querySelector('.tlp-body');
        if(k==='measure'){ if(meas) body.appendChild(meas); }
        else if(k!=='analysis') TOOLS.filter(t=>_toolGroup(t)===k).forEach(t=>body.appendChild(_toolRow(t,o.onPick)));
        /* 分析 is decided by `_placeLayerTools` (it holds the strip or it does not); the others by what they hold */
        if(sec){ sec.hidden=(k==='analysis')?true:!body.childElementCount; root.appendChild(sec); } });
      root.dataset.lang=String(HOST.lang||''); }
    /* Idempotent: the first call builds the panel into `container`; every later call re-syncs the rows' state (or
       rebuilds them after a language change) and carries the analysis strip to the panel being opened. */
    function mountTools(container,opts){ if(!container) return null;
      build(); registerSimTools();   /* build() runs css(); the kernel registration is the rows' door (#R242) */
      let h=_toolHosts.find(x=>x.root.parentNode===container);
      if(!h){ const root=document.createElement('div'); root.className='tlp-root';
        container.appendChild(root); h={ root, opts:opts||{} }; _toolHosts.push(h);
        /* a door of the carried strip closes the panel it was pressed in, as a row does — a button that is a direct
           child of the strip, or the button of a direct child that wraps one (#edu-mount). The buttons inside the
           uploaded-file list are not doors: they act on a file and leave the panel open. */
        const hh=h;
        root.addEventListener('click',(e)=>{ try{ const lt=root.querySelector('#layer-tools'); const b=e.target.closest&&e.target.closest('button');
          if(!lt||!b||!lt.contains(b)) return;
          const p=b.parentElement, door=(p===lt)||(p&&p.parentElement===lt&&p.querySelector(':scope > button')===b);
          if(door) _pick(hh.opts.onPick); }catch(_){} });
        _fillTools(h); }
      else { if(opts) h.opts=opts; if(h.root.dataset.lang!==String(HOST.lang||'')) _fillTools(h); else syncTools(); }
      try{ placeLayerTools(h.root); }catch(_){}
      return h.root; }
    /* the desktop's 「ツール ▾」 — built at boot (so the kernel holds every row's command, and the palette finds each row,
       before anyone opens anything), and re-synced on every press of its trigger */
    function mountDesktopTools(){ const dd=document.getElementById('measure-dropdown'); if(!dd) return null;
      const more=document.getElementById('more-tools-dropdown');
      if(more) mountTools(more,{ sections:TOOL_SECS.map(([k])=>k).filter(k=>k!=='measure'),
        onPick:()=>{ try{ window._closeMoreToolsMenu&&window._closeMoreToolsMenu(); }catch(_){} } });
      return mountTools(dd,{ measure:dd.querySelector('.tlp-measure'), sections:more?['measure']:null,
        onPick:()=>{ try{ window._closeMeasureMenu&&window._closeMeasureMenu(); }catch(_){} } }); }
    /* ⚠ THE MENU IS WHAT IS BEING USED. It opens over the map beside floating windows (the route panel is one), and a
       fronted window (`.im-front`) stands above every menu — measured: with the route panel open, a press on the
       Directions row landed on the panel's header. A pointer press on the trigger already raises the toolbar
       (js/ui-stack.js `wire`); a press that is not a pointer (the palette, Atlas' clickId, a test) does not, so the
       opener says that it opened something — the same `opened()` the Chronos panel's openers use. */
    [['btn-measure-menu','measure-dropdown'],['btn-more-tools','more-tools-dropdown']].forEach(([tid,did])=>{
      try{ const trig=document.getElementById(tid); if(trig) trig.addEventListener('click',()=>{ try{ mountDesktopTools();
        const dd=document.getElementById(did); if(dd&&dd.getClientRects().length){ window.IntMapStack.opened(dd); placeLayerTools(dd.querySelector('.tlp-root')); } }catch(_){} }); }catch(_){} });
    setTimeout(()=>{ try{ mountDesktopTools(); }catch(_){} },1500);
    window.addEventListener('intmap-lang',()=>setTimeout(()=>{ try{ _toolHosts.forEach(h=>{ if(h.root.isConnected) _fillTools(h); });
      placeLayerTools(); }catch(_){} },40));
    /* ══ (#R264) …AND THE ROWS FOLLOW THE TOOLS, NOT ONLY THE PRESSES ═══════════════════════════════
       A simulator is closed from its own × far more often than from this list, and #R254's lesson is
       that a highlight which only updates on its own button is a highlight that goes stale and lies.
       The cheapest honest signal is that closing anything is a POINTER RELEASE somewhere on the page,
       so the rows re-read the modules just after one — a few property reads per row, wherever rows are drawn.
       No timer, no observer, no second copy of the state. */
    const _toolDot=(t)=>{ try{ return !!(t&&t.dot&&t.dot()); }catch(_){ return false; } };
    function syncTools(){ try{ document.querySelectorAll('.lst-toolrow[data-act]').forEach(b=>{
      const t=TOOLS.find(x=>x.id===b.dataset.act); if(!t) return; b.classList.toggle('on',_toolOn(t));
      const d=b.querySelector('.lst-tooldot'); if(d) d.hidden=!_toolDot(t); }); }catch(_){} }
    try{ document.addEventListener('pointerup',()=>{ try{ if(document.querySelector('.lst-toolrow')) setTimeout(syncTools,60); }catch(_){} },true); }catch(_){}
    /* ══ (tools-out-of-layers) THE LAYER PRESETS ARE LAYER STATE, SO THEY STAY IN THE LAYERS PANEL ═══════════════
       「現在のレイヤー構成を保存」 and the saved presets were one of the strip's doors; they are the only one that is
       about what the map SHOWS, so they are a section of their own at the foot of the tile browser. */
    const PRESETS_SEC='__presets__';
    function presetsBlock(){
      const wrap=document.createElement('div'); wrap.className='lst-presets'; wrap.hidden=true;   /* shown once it holds #lyr-presets */
      _foldSec(wrap,'lst-sech','lst-presets-body',PRESETS_SEC,T('Presets','プリセット')); return wrap; }
    /* ══ ⚠⚠⚠ (#R766) THE DOORS PARKED IN #layer-dropdown ARE CARRIED TO THE PANEL A READER OPENS ════════
       THE THIRD TIME THE SAME DEFECT WAS REPORTED: a module appends a button to `#layer-tools`, the button
       exists, its handler is correct, its OS action is registered — and `#layer-tools` lives inside
       `#layer-dropdown`, which no reader is shown (`imLayerPanel` is a constant `'right'`). MEASURED then: all nine
       children of `#layer-tools` had a 0×0 rect at every width tried.
       ⚠⚠ THE ROUTE IS FIXED, NOT THE BUTTONS: the real node is MOVED into the panel the reader is looking at, exactly
       as `_placeActiveSection` (js/data-layers.js) moves `#layer-active-section`. A module that appends to
       `#layer-tools` tomorrow is carried with no list to update.
       (tools-out-of-layers) TWO NODES, TWO PANELS: `#layer-tools` goes to the Tools panel's 「分析」, and `#lyr-presets`
       (layer state) to the Layers panel's presets section.
       ⚠ THE HOST IS ASKED, NOT DERIVED FROM THE WIDTH. Every host stays `isConnected` — on a phone the desktop's
       panels are `display:none`, not removed — so `getClientRects().length` (the browser's own 「is this laid out」)
       picks, `_hostShown` prefers a sheet that is actually pulled up, and `prefer` is the panel whose trigger was just
       pressed. It FAILS SAFE: with no host to carry it, a node is left where reorganizeLayerPanel put it. */
    const _laidOut=(cands,prefer)=>((prefer&&cands.indexOf(prefer)>=0&&prefer.getClientRects().length)?prefer:null)
      || cands.find(h=>_hostShown(h)&&h.getClientRects().length) || cands.find(h=>h.getClientRects().length) || cands[0] || null;
    function placeLayerTools(prefer){
      try{
        const tools=document.getElementById('layer-tools');
        /* only a panel that HAS an 分析 section can hold the strip (tools-split: the desktop's 「ツール ▾」 has none) */
        const roots=_toolHosts.map(h=>h.root).filter(r=>r.isConnected&&r.querySelector('.tlp-sec[data-sec="analysis"]'));
        const root=tools?_laidOut(roots,prefer):null;
        const body=root?root.querySelector('.tlp-sec[data-sec="analysis"] > .tlp-body'):null;
        if(tools&&body){
          if(tools.parentNode!==body) body.appendChild(tools);
          /* ⚠ A DUPLICATE IS FOUND BY THE DOOR EACH SIDE PRESSES, NOT BY A WRITTEN PAIRING OF IDS. A strip button
             that declares the OS action it presses (`data-os-act`) is hidden when a row of the same panel already
             declares it (`data-act`) — computed from the two declarations, so a row added tomorrow silences its
             twin without this line being edited. A button that declares nothing is shown. */
          const acts=new Set(Array.from(root.querySelectorAll('.lst-toolrow[data-act]')).map(b=>b.dataset.act));
          tools.querySelectorAll('[data-os-act]').forEach(b=>{ b.style.display=acts.has(b.dataset.osAct)?'none':''; });
        }
        /* each panel says whether it holds the strip, so an empty 「分析」 heading is never drawn */
        roots.forEach(r=>{ const s=r.querySelector('.tlp-sec[data-sec="analysis"]'); if(s) s.hidden=!s.querySelector('#layer-tools'); });
      }catch(_){}
      try{
        const pr=document.getElementById('lyr-presets');
        const hosts=_liveHosts().filter(h=>h.querySelector('.lst-presets-body'));
        const host=pr?_laidOut(hosts,null):null;
        const body=host?host.querySelector('.lst-presets-body'):null;
        if(pr&&body&&pr.parentNode!==body) body.appendChild(pr);
        hosts.forEach(h=>{ const s=h.querySelector('.lst-presets'); if(s) s.hidden=!s.querySelector('#lyr-presets'); });
      }catch(_){}
    }
    window._placeLayerTools=placeLayerTools;   /* js/data-layers.js calls it after every rebuild of the registry */
    /* cheap state re-sync (no rebuild): reflect the live checkboxes onto the existing tiles */
    function syncTiles(){ try{ _liveHosts().forEach(h=>h.querySelectorAll('.lst-tile').forEach(t2=>{ const id=t2.dataset.lid; if(!id) return;
      const cb=document.getElementById(id); if(cb) tileOn(t2,!!cb.checked); })); }catch(_){} }
    /* ══ (#R255) THE CLEAR BUTTON — ONE IMPLEMENTATION, EVERY MOUNT ════════════════════════════════
       「レイヤー検索欄に入力内容をクリアするボタンを。」 This grid is mounted in at least two places
       (the desktop sidebar and the phone's «Map & layers» sheet) and the classic panel has a search
       box of its own in js/map-extras.js. #R239's lesson is a defect fixed in one of two copies of a
       thing and left in the other, so this is a function every host calls rather than markup written
       twice — the third box (a different panel entirely) gets its own, beside its own filter. */
    function wireSearchClear(host){ try{
      const wrap=host&&host.querySelector('.lsr-search'); if(!wrap||wrap.querySelector('.lsr-clear')) return;
      const inp=wrap.querySelector('input'); if(!inp) return;
      const b=document.createElement('button'); b.type='button'; b.className='lsr-clear'; b.innerHTML=window.IntMapClearGlyph();
      const lbl=()=>T('Clear search','検索をクリア','Suche leeren','Очистить поиск','Borrar búsqueda');
      b.title=lbl(); b.setAttribute('aria-label',lbl());
      wrap.appendChild(b);
      /* (#R271) the mark is placed from the field, not from the wrapper — see IntMapPlaceClear */
      const place=window.IntMapPlaceClear(inp,b);
      const sync=()=>{ b.setAttribute('data-on',inp.value?'1':'0'); if(inp.value) place(); };
      sync();
      inp.addEventListener('input',sync);
      inp.addEventListener('keydown',e=>{ if(e.key==='Escape'&&inp.value){ inp.value=''; filterTiles(host); sync(); } });
      b.addEventListener('click',e=>{ e.stopPropagation(); e.preventDefault(); inp.value=''; filterTiles(host); sync(); inp.focus(); });
      window.addEventListener('intmap-lang',()=>{ b.title=lbl(); b.setAttribute('aria-label',lbl()); });
    }catch(_){} }
    function filterTiles(host){ host=host||sb; if(!host) return; const qi=host.querySelector('.lsr-search input');
      const q=((qi&&qi.value)||'').toLowerCase().trim();
      const root=host.querySelector('.lst-root'); if(!root) return;
      root.querySelectorAll('.lst-grid').forEach(g=>{ let vis=0;
        /* ══ ⚠⚠ (#R469) THREE THINGS DECIDE ONE `display`, AND THEY DECIDE IT HERE ═══════════════════
           ① does the row match the query, ② is it one of the eleven 基本表示 rows (shown only in
           「カスタム」), ③ is it past its category's named rows (folded behind 「その他N件」).
           ⚠ A SEARCH OVERRIDES ② AND ③, exactly as it already force-opens a collapsed section: a reader
           who types 「道路」 is looking for that row, and answering 「no such layer」 because the section
           happens to be folded is the instrument lying about the app. */
        const restOpen=g.classList.contains('rest-open'), customOpen=g.classList.contains('custom-open');
        g.querySelectorAll('.lst-tile').forEach(t2=>{
          const match=!q||t2.dataset.nm.indexOf(q)>=0;
          const folded=!q&&((t2.dataset.rest==='1'&&!restOpen)||(t2.classList.contains('lst-basic')&&!customOpen));
          const show=match&&!folded; t2.style.display=show?'':'none'; if(show) vis++; });
        /* the disclosure itself is meaningless while a query is narrowing the list */
        const more=g.querySelector('.lst-more'); if(more) more.style.display=q?'none':'';
        /* while searching, a collapsed section with matches is forced open (inline display beats .closed) */
        /* (#R309) …and a section drawn as rows is `flex`, not `grid` — this inline value is what forces a
           collapsed section open while a search is running, so it has to name that section's own display. */
        g.style.display=vis?(q?(g.classList.contains('lst-rows')?'flex':'grid'):''):'none'; const h=g.previousElementSibling; if(h&&h.classList.contains('lst-sech')) h.style.display=vis?'':'none'; });
      /* (#R291) 「Layersの検索で route / directions / 経路 / ルート / 道順 等から発見できるように」 — a search that
         narrowed the layers and left the tools unfindable was the defect then, and moving the tools to their own
         panel must not bring it back. (tools-out-of-layers) While a query is typed, the tools it matches are drawn
         HERE, under the layers, by the same `_toolRow` the Tools panel uses — matched on their name, their hint,
         their English id and a keyword list. With no query nothing is drawn: the Layers panel holds no tool row. */
      try{ let hits=root.querySelector(':scope > .lst-toolhits');
        if(!hits){ hits=document.createElement('div'); hits.className='lst-toolhits'; root.insertBefore(hits,root.querySelector(':scope > .lst-presets')); }
        hits.textContent='';
        const found=q?TOOLS.filter(t=>_toolNm(t).indexOf(q)>=0):[];
        if(found.length){ const h=document.createElement('div'); h.className='lst-sech';
          const tt=document.createElement('span'); tt.textContent=T('Tools','ツール','Werkzeuge','Инструменты','Herramientas'); h.appendChild(tt); hits.appendChild(h);
          found.forEach(t=>hits.appendChild(_toolRow(t,()=>{ try{ if(isMob()) close(); }catch(_){} }))); }   /* on a phone the panel covers the map the tool needs */
        hits.hidden=!found.length; }catch(_){}
      /* the presets are found by what they say, like every other row; while a query narrows the list they stand aside */
      try{ const ps=root.querySelector(':scope > .lst-presets'); if(ps) ps.style.display=(q&&String(ps.textContent||'').toLowerCase().indexOf(q)<0)?'none':''; }catch(_){} }
    function open(){ build();   /* (#R107) mobile allowed — the right-sidebar layer panel now works on phones too (overlay, no map push) */
      /* (#R72) SPEED ("layersをクリックしたときの反応が非常に遅い"): the full reorganize+rebuild ran on EVERY
         open. Now the grid is rebuilt only when the row set actually changed; an unchanged grid just re-syncs
         its ✓ states (milliseconds). */
      try{ const have=sb.querySelectorAll('.lst-tile[data-lid]:not([data-fav="1"])').length;   /* (#R469) the layer tiles, not the three mode rows */
        if(!have){ try{ window.reorganizeLayerPanel&&window.reorganizeLayerPanel(); }catch(_){} buildTiles(); }
        else{ const want=rowsFromDropdown().length; if(want&&want!==have) buildTiles(); else syncTiles(); } }catch(_){ try{ buildTiles(); }catch(__){} }
      /* (#R66) dynamic width: the map ALWAYS keeps ≥320px when geometrically possible — on a narrow window or
         with a widened left sidebar, a fixed 430px panel swallowed the map ("覆いかぶさる" perception). */
      try{ if(isMob()){ document.documentElement.style.setProperty('--lsr-w','min(430px,92vw)'); }   /* (#R107) mobile: near-full-width overlay */
        else { const ls=document.getElementById('sidebar');
        /* (#R160) the LEFT sidebar now always OVERLAYS the map (absolute), but it still visually covers its strip,
           so subtract its width whenever it is open — keep ≥320px of VISIBLE map between the two overlays. */
        const lw=(ls&&!ls.classList.contains('collapsed'))?ls.getBoundingClientRect().width:0;
        const cap=Math.max(300, Math.round(window.innerWidth-lw-320));   /* keep ≥320px of map */
        let saved=parseInt(localStorage.getItem('intmap_lsr_w')||'',10);   /* (#R154) honour a user-dragged width instead of clobbering it every open */
        const w=(saved>=260)?Math.min(saved,cap):Math.max(280,Math.min(300, Math.round(window.innerWidth-lw-320)));   /* (#R154/#R159/#R160) default cap 430→380→340→300 (smaller) */
        document.documentElement.style.setProperty('--lsr-w', w+'px'); } }catch(_){}
      sb.classList.add('open'); document.body.classList.add('lsr-open');
      document.body.classList.remove('im-float-front');   /* (#R253) 「サイドバーをあけたときに」— opening puts it in front, whatever was raised before */
      /* (#R73) fire any lazy previews that IO missed while the panel was prebuilt off-screen */
      setTimeout(()=>{ try{ window.IntMapLayerPreviews&&window.IntMapLayerPreviews.kick&&window.IntMapLayerPreviews.kick(sb); }catch(_){} },450);
      /* (#R66) INLINE, decoupled: the MAP cedes the strip via its own margin (one line, no cascade, no flex
         math), the panel just slides into the vacated strip. Neither depends on the other. */
      sb.style.transform='translateX(0)'; sb.style.visibility='visible'; sb.style.pointerEvents='auto';
      try{ const mc=document.querySelector('.map-container'); if(mc&&mc.style.marginRight) mc.style.marginRight=''; }catch(_){}   /* (#R160) overlay: the panel never pushes the map — clear any stale inline margin from an older session */
      /* the Active-layers bar re-homes to the top of the tile browser (returns to the dropdown on close) */
      try{ window._placeActiveSection&&window._placeActiveSection(); }catch(_){} try{ window._refreshActiveLayers&&window._refreshActiveLayers(); }catch(_){}
      try{ window._placeLayerTools&&window._placeLayerTools(); }catch(_){}   /* (#R766) …and so do the doors parked in #layer-tools */
      /* rows built by late modules (eco/l9/beta, ~1.5 s) — one deferred rebuild picks them up */
      setTimeout(()=>{ try{ if(sb.classList.contains('open')&&sb.querySelectorAll('.lst-tile[data-lid]:not([data-fav="1"])').length<rowsFromDropdown().length) buildTiles(); }catch(_){} },900);
      /* (#R72) clicking the MAP closes the sidebar, same as the classic dropdown ("地図上のどこかをクリックしたら
         閉まるように") */
      if(!open._mapCloser){ open._mapCloser=()=>{ try{ if(sb&&sb.classList.contains('open')) close(); }catch(_){} }; }
      try{ GE().events.on('click',open._mapCloser); }catch(_){}
      /* (#R160) overlay: the map-container did NOT change size, so no resize/recentre — just let the search-pill
         layout recompute against the now-open panel (the right-anchored HUD slides left via CSS). */
      try{ window.dispatchEvent(new Event('intmap-sidebar-resize')); }catch(_){}
      try{ window._imSaveSession&&window._imSaveSession(); }catch(_){} }   /* (#R195) remember it */
    function close(){ if(document.body.classList.contains('ws-mode')) return;   /* (#R78d) in workspace mode the layer panel lives in its own window and must never auto-close (that turned the window black) */
      if(sb){ sb.classList.remove('open'); sb.style.transform='translateX(102%)'; sb.style.pointerEvents='none'; setTimeout(()=>{ try{ if(!sb.classList.contains('open')) sb.style.visibility='hidden'; }catch(_){} },400); }
      try{ if(open._mapCloser&&GE().hasRenderer()) GE().events.off('click',open._mapCloser); }catch(_){}
      document.body.classList.remove('lsr-open');
      try{ const mc=document.querySelector('.map-container'); if(mc) mc.style.marginRight=''; }catch(_){}
      try{ window._placeActiveSection&&window._placeActiveSection(); }catch(_){}   /* Active bar back to the classic dropdown */
      try{ window._placeLayerTools&&window._placeLayerTools(); }catch(_){}   /* (#R766) …and so do the doors parked in #layer-tools */
      /* (#R160) overlay: closing the panel doesn't resize the map — just recompute the search-pill layout. */
      try{ window.dispatchEvent(new Event('intmap-sidebar-resize')); }catch(_){}
      try{ window._imSaveSession&&window._imSaveSession(); }catch(_){} }   /* (#R195) remember it */
    /* (#R195) every route in and out of this panel records itself, so the next load can restore it */
    function toggle(){ if(sb&&sb.classList.contains('open')) close(); else open();
      try{ window._imSaveSession&&window._imSaveSession(); }catch(_){} }
    function apply(){ if(window.imLayerPanel==='right'){ build(); document.body.classList.add('lsr-avail'); if(!isMob()) open(); } else { close(); document.body.classList.remove('lsr-avail'); } }   /* (#R107) build on mobile too; only auto-OPEN on desktop (mobile opens on the layer button) */
    setTimeout(()=>{ try{ if(window.imLayerPanel==='right'){ build(); document.body.classList.add('lsr-avail');
      /* (#R72) PRE-BUILD the tile grid while idle so the FIRST open is instant too */
      const pre=()=>{ try{ window.reorganizeLayerPanel&&window.reorganizeLayerPanel(); }catch(_){} try{ buildTiles(); }catch(_){} };
      if('requestIdleCallback' in window) requestIdleCallback(pre,{timeout:4000}); else setTimeout(pre,2500);
      /* (#R195) 「再読み込み時に、サイドバーの開閉状態を保持するように。」 Boot has always left this panel
         closed, so a user who had it open lost it on every reload. It re-opens only when the last
         session actually ended with it open — a first visit still boots closed, which is the
         behaviour the line below was written for and the one nobody asked to change. */
      /* ⚠ (#R210) …AND A FIRST VISIT NOW BOOTS IT OPEN. The note above says a first visit stays
         closed and that nobody asked to change it; 「初回時は、右サイドバーも開かれた状態にして。」 is
         that ask. Only the FIRST visit changes: a returning user who closed the panel saved
         `right:false`, and that still wins — the new case is the one where there is no saved answer
         at all. Mobile is unchanged (the panel is an overlay there, opened by the layer button). */
      /* ══ (first-impression) …AND IT IS WITHDRAWN. 「初回も地図が全面。パネルは読者が開いたときだけ。」 — the
         same reader's later instruction. Opening the panel on a first visit put 300 px of layer tiles over
         the map (MEASURED on production at 1024×768: the globe was left a ~250 px strip between this and
         the left column, js/app-body.js) for a reader who had not asked for either. The restored case below is
         unchanged: a reader whose last session ended with the panel open gets it back, at once — the grid
         was pre-built by the idle callback above, so open() is cheap (#R210's WARN: only the never-built
         first-visit grid had to wait for idle, and that case no longer opens anything). */
      { const ui=window._imSessionUI;
        if(!isMob()&&ui&&ui.right===true) open(); }
    } }catch(_){} },1500);   /* edge toggle available on boot in right mode (without auto-opening) */
    /* (#R104) rebuild the tile grid on a language change so the layer NAMES follow the new language immediately
       (the tiles are a copy of the classic dropdown, which updateI18n localizes — rebuild AFTER that). This was
       the biggest "ワークスペースで言語を変えてもすぐ変わらない（再読み込みが必要）" offender (dozens of layer names). */
    window.addEventListener('intmap-lang',()=>{ if(!_liveHosts().length) return;
      /* (#R106) the "Search layers…" placeholder was set once at build and never re-localized ("言語設定を変えても
         すぐ変わらない" in ws mode — the layers window search stayed English). Update it live on a language change.
         (#R232) …for every mounted grid, not only the sidebar's. */
      try{ _liveHosts().forEach(h=>{ const q=h.querySelector('.lsr-search input'); if(q) q.placeholder=T('Search layers…','レイヤーを検索…','Ebenen suchen…','Поиск слоёв…','Buscar capas…'); }); }catch(_){}
      setTimeout(()=>{ try{ window.reorganizeLayerPanel&&window.reorganizeLayerPanel(); }catch(_){} try{ _liveHosts().forEach(h=>buildTiles(h)); }catch(_){} },40); });
    /* ══ (#R232) MOUNT THE SAME GRID SOMEWHERE ELSE — the phone's Map & layers sheet ═══════════════
       Idempotent: called on every layout change and every sheet open. It creates its own search pill
       and body once, registers the host, and thereafter only rebuilds when the row set has actually
       changed (rows arrive late — the eco / l9 / beta modules build theirs ~1.5 s in), which is the
       same cheap-resync rule open() uses so that opening the sheet is not a full rebuild. */
    function mountInto(container){
      if(!container) return null;
      build();                       /* ensures css() has run — the .lst-* rules are shared */
      let host=container.querySelector('.lsr-mount');
      if(!host){
        host=document.createElement('div'); host.className='lsr-mount';
        host.innerHTML='<div class="lsr-search"><input class="lsr-q" type="text" placeholder="'+T('Search layers…','レイヤーを検索…','Ebenen suchen…','Поиск слоёв…','Buscar capas…')+'"></div><div class="lsr-body"></div>';
        container.insertBefore(host, container.firstChild);
        host.querySelector('.lsr-q').addEventListener('input',(ev)=>{ filterTiles(host);
          try{ window.IntMapSearchToTop(ev.target.closest('.lsr-search')||ev.target); }catch(_){} });
        wireSearchClear(host);   /* (#R255) …and the phone's sheet gets the same button, from the same code */
        _hosts.push(host);
      }
      try{
        const have=host.querySelectorAll('.lst-tile[data-lid]:not([data-fav="1"])').length;   /* (#R469) as above */
        if(!have){ try{ window.reorganizeLayerPanel&&window.reorganizeLayerPanel(); }catch(_){} buildTiles(host); }
        else { const want=rowsFromDropdown().length; if(want&&want!==have) buildTiles(host); else syncTiles(); }
      }catch(_){ try{ buildTiles(host); }catch(__){} }
      /* ══ ⚠⚠⚠ (#R408 追記) `kick()` MEANS «THE PANEL IS ON SCREEN», AND THIS CALLER WAS NOT CHECKING ══
         #R408 shut the boot path in js/layer-previews.js so a phone does not buy 28 pictures
         (4,051,978 B) and 33 canvas painters for a sheet nobody has pulled up. PRODUCTION VERIFICATION
         FOUND THEM STILL ARRIVING: 27–35 `preview_*.png` from 2.1 s, with the sheet measurably shut
         (`class="m-sheet"`, top 879 px of an 812 px viewport). The gate was never reached, because
         mountInto is called TWICE and only one of the two means what kick() says:
           · js/mobile-ui.js openSheet() — the reader pulled the sheet up. `.show` is added BEFORE this
             call, so the host is on screen and the pictures are exactly what was asked for.
           · js/mobile-ui.js applyLayout() — at BOOT, from syncResponsive(), to have the grid ready.
             Nothing is on screen. This is the one that was buying them.
         So the caller checks the claim it is making. ⚠ NOT an IntersectionObserver: #R72→#R73 replaced
         this gate with one and rows built off-screen were never revisited, so the note in
         js/layer-previews.js states the rule as «the gate must always open». It still always opens —
         openSheet() calls mountInto() every time, so the first pull-up kicks. The bounded retries are
         only for the sheet's transition still being in flight when the first attempt lands.
         ⚠ AND IT FAILS OPEN: if the geometry cannot be read, kick as before. A preview that never
         appears is a worse defect than one that appears early. */
      (function(){ const at=[300,700,1500];
        const go=(i)=>setTimeout(()=>{ try{
          if(!host.isConnected) return;
          if(!_hostShown(host)){ if(i+1<at.length) go(i+1); return; }
          window.IntMapLayerPreviews&&window.IntMapLayerPreviews.kick&&window.IntMapLayerPreviews.kick(host);
        }catch(_){} },at[i]);
        go(0); })();
      setTimeout(()=>{ try{ if(host.isConnected&&host.querySelectorAll('.lst-tile[data-lid]:not([data-fav="1"])').length<rowsFromDropdown().length) buildTiles(host); }catch(_){} },1200);
      return host;
    }
    /* ⚠ (#R766) same hazard as the rebuild above, one level up: this removes the whole host, and the
       carried `#lyr-presets` may be inside it. Park it back in the classic dropdown first. */
    function unmountFrom(container){ try{ const host=container&&container.querySelector('.lsr-mount');
      try{ const lt=host&&host.querySelector('#lyr-presets'); const dd=document.getElementById('layer-dropdown');
        if(lt&&dd) dd.appendChild(lt); }catch(_){}
      if(host){ const i=_hosts.indexOf(host); if(i>=0) _hosts.splice(i,1); host.remove(); } }catch(_){} }
    /* (wave4-ux-mobile) `rows` is the panel's own reading of its rows (id, the name the row shows, its checkbox, `rest`),
       handed to the phone sheet's home (js/start-home.js) so its «Live now» chips say what the tiles say — not a copy. */
    return { open, close, toggle, apply, mountInto, unmountFrom, mountTools, rows: rowsFromDropdown };
  })();
}

export function ticker(HOST){
 const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  /* stable closure values (never reassigned) — rebound under their original names so the moved body stays verbatim */
  const fetchData=HOST.fetchData, saveSettings=HOST.saveSettings;
  window.IntMapTicker=(function(){
    const T=IntMapLang.pick(()=>HOST.lang);
    const esc=window.IntMapSafe.html;   /* the one encoder (index.html IntMapSafe) — the local copy here did not encode ' */
    const isMob=()=>window.IntMapDevice.compact();
    let bar=null,track=null,built=false,timer=0,mkt=[],news=[];
    /* (#R102) which symbols / items the ticker shows is user-configurable in Settings ("表示銘柄や表示項目を設定から
       変更可能に"). Each market instrument carries a stable key; `cfg.syms` is the enabled set, `cfg.news` gates the
       news headlines. Defaults = everything on. */
    const TK_SYMS=[
      {k:'usdjpy',l:'USD/JPY',g:'fx'},{k:'eurusd',l:'EUR/USD',g:'fx'},{k:'gbpusd',l:'GBP/USD',g:'fx'},{k:'usdcny',l:'USD/CNY',g:'fx'},
      {k:'spx',l:'S&P 500',g:'idx'},{k:'dow',l:'Dow',g:'idx'},{k:'nasdaq',l:'Nasdaq',g:'idx'},{k:'nikkei',l:'Nikkei 225',g:'idx'},{k:'dax',l:'DAX',g:'idx'},
      {k:'gold',l:()=>T('Gold','金','Gold','Золото','Oro'),g:'com'},{k:'silver',l:()=>T('Silver','銀','Silber','Серебро','Plata'),g:'com'},
      {k:'btc',l:'BTC',g:'crypto'},{k:'eth',l:'ETH',g:'crypto'} ];
    const CFG_KEY='intmap_ticker_cfg';
    function loadCfg(){ try{ const j=JSON.parse(localStorage.getItem(CFG_KEY)||'null'); if(j&&Array.isArray(j.syms)) return {syms:new Set(j.syms),news:j.news!==false}; }catch(_){} return {syms:new Set(TK_SYMS.map(s=>s.k)),news:true}; }
    let cfg=loadCfg();
    function saveCfg(){ try{ localStorage.setItem(CFG_KEY,JSON.stringify({syms:[...cfg.syms],news:cfg.news})); }catch(_){} }
    /* (own-fetch-relay) rung 1 is OUR relay for the URL, or nothing: the FX, gold and crypto hosts answer the page directly
       (open.er-api.com, api.fxratesapi.com, api.gold-api.com, api.coingecko.com all 200 + ACAO:*, measured 2026-09-25)
       and Yahoo's chart endpoint has quotes-relay. The two public CORS relays that were rungs 1 and 2 are gone. */
    const rungs=(url)=>[url, ownRelayUrl(url)];
    /* ⚠ THE PROXY LADDER IS FOR "CORS WILL NOT LET ME REACH IT", NOT FOR "IT ANSWERED 429".
       Rung 0 is the host itself; rung 1 is our relay. A CORS refusal never produces a status
       at all — fetch rejects — so a status on rung 0 means the HOST really answered, and re-asking
       the same host through two relays was three requests against one keyless allowance from three
       different addresses. That is how the FX endpoint's 61 calls a day disappeared. A relay's own
       status stays ambiguous (it may be the relay that is busy), so only rung 0 stops the descent. */
    const PEER_REFUSED=new Set([400,401,403,404,410,429,451]);
    /* (fetch-deadline-layer) EACH RUNG UNDER ITS OWN CLOCK. The ticker awaits its sources one after another, so one bare
       fetch to a host that stopped answering froze every item after it — and every later refresh queued behind it — for
       the session. The host is read under its direct clock and our relay under the relay's (js/proxy-fetch.js clockFor);
       a status is still an answer (readWithin does not throw on one), so PEER_REFUSED keeps stopping the descent. */
    async function fjson(url){ const R=rungs(url); for(let i=0;i<R.length;i++){ try{ const u=R[i]; if(!u) continue; const r=await readWithin(u,clockFor(url,i===0?'direct':'relay')); if(r.ok) return JSON.parse(r.text); if(i===0&&PEER_REFUSED.has(r.status)) return null; }catch(_){} } return null; }
    function css(){ const st=document.createElement('style');
      /* (#R65) DETERMINISTIC column layout — no height calc at all: body becomes a flex column, the app shell
         takes the remaining space and the bar its fixed 30px row BELOW it. There is no arithmetic (dvh/scaling
         rounding) that can ever make the bar overlap the map. */
      st.textContent='body.ticker-on{display:flex;flex-direction:column;height:100vh;height:100dvh;overflow:hidden;}'
        +'body.ticker-on .operation-room{flex:1 1 auto;min-height:0;height:auto !important;}'
        +'#ticker-bar{position:relative;flex:0 0 30px;width:100%;height:30px;z-index:calc(var(--z-marker) + 400);display:flex;align-items:center;background:var(--bg-color);border-top:1px solid rgba(128,128,128,0.25);overflow:hidden;font-size:12px;font-variant-numeric:tabular-nums;box-sizing:border-box;}'
        +'#ticker-bar .tk-track{display:inline-flex;white-space:nowrap;will-change:transform;animation:tkScroll var(--tk-dur,70s) linear infinite;align-items:center;}'
        +'#ticker-bar:hover .tk-track{animation-play-state:paused;}'
        +'@keyframes tkScroll{from{transform:translateX(0);}to{transform:translateX(-50%);}}'
        +'#ticker-bar .tk-half{display:inline-flex;align-items:center;gap:30px;padding-right:30px;}'
        +'#ticker-bar .tk-item{display:inline-flex;align-items:center;gap:6px;color:var(--text-main);}'
        +'#ticker-bar .tk-lbl{color:var(--text-muted);}'
        +'#ticker-bar .tk-up{color:#34c759;} #ticker-bar .tk-dn{color:#ff453a;}'
        +'#ticker-bar a{color:var(--text-main);text-decoration:none;} #ticker-bar a:hover{color:var(--primary-color);}'
        /* (#R102/#R103) a small hide button at the FAR RIGHT of the ticker — clicking it turns the whole ticker off.
           The scrolling text lives in a CLIPPED flex wrap (.tk-scroll) and the button is a real flex sibling, so the
           text can never run under the button (the earlier absolute overlay overlapped it — "重なって汚い"). */
        +'#ticker-bar .tk-scroll{flex:1 1 auto;min-width:0;height:100%;overflow:hidden;display:flex;align-items:center;}'
        +'#ticker-bar .tk-hide{flex:0 0 auto;width:28px;align-self:stretch;display:flex;align-items:center;justify-content:center;background:transparent;border-left:1px solid rgba(128,128,128,0.22);color:var(--text-muted);cursor:pointer;font-size:15px;line-height:1;padding:0;}'
        +'#ticker-bar .tk-hide:hover{color:var(--text-main);background:var(--input-bg);}'
        +'@media'+window.IntMapDevice.COMPACT+'{ #ticker-bar{display:none !important;} body.ticker-on{display:block;} body.ticker-on .operation-room{height:100vh !important;height:100dvh !important;} }';
      document.head.appendChild(st); }
    async function loadMarkets(){ const out=[];
      /* ⚠ ER-API FIRST. Measured in production: api.fxratesapi.com answers 429 with
         `x-ratelimit-remaining: 0` on a plain load while open.er-api.com answers 200 — the keyless
         fxratesapi allowance is 61 calls a day and the app was spending it on itself. fxratesapi is
         kept as the second choice because an API key restores it. */
      let rt=null; try{ const j=await fjson('https://open.er-api.com/v6/latest/USD'); rt=j&&j.rates; }catch(_){}
      if(!rt){ try{ const j2=await fjson('https://api.fxratesapi.com/latest?base=USD&currencies=JPY,EUR,GBP,CNY'); rt=j2&&j2.rates; }catch(_){} }
      if(rt){ if(rt.JPY!=null) out.push({l:'USD/JPY',v:(+rt.JPY).toFixed(2),k:'usdjpy'}); if(rt.EUR!=null&&+rt.EUR>0) out.push({l:'EUR/USD',v:(1/+rt.EUR).toFixed(4),k:'eurusd'}); if(rt.GBP!=null&&+rt.GBP>0) out.push({l:'GBP/USD',v:(1/+rt.GBP).toFixed(4),k:'gbpusd'}); if(rt.CNY!=null) out.push({l:'USD/CNY',v:(+rt.CNY).toFixed(3),k:'usdcny'}); }
      /* stock indices — Yahoo Finance chart endpoint (real price + true day change vs previous close);
         Stooq rejected datacenter/proxy requests, Yahoo verified working through the proxy ladder. */
      const YSYM=[['%5EGSPC','S&P 500','spx'],['%5EDJI','Dow','dow'],['%5EIXIC','Nasdaq','nasdaq'],['%5EN225','Nikkei 225','nikkei'],['%5EGDAXI','DAX','dax']];
      for(const ys of YSYM){ if(!cfg.syms.has(ys[2])) continue; try{ const j=await fjson('https://query1.finance.yahoo.com/v8/finance/chart/'+ys[0]+'?range=1d&interval=1d');
        const m=j&&j.chart&&j.chart.result&&j.chart.result[0]&&j.chart.result[0].meta;
        if(m&&m.regularMarketPrice!=null){ const prev=(m.chartPreviousClose!=null)?+m.chartPreviousClose:(+m.previousClose||null);
          const d=(prev&&prev>0)?((+m.regularMarketPrice-prev)/prev*100):null;
          out.push({l:ys[1],v:(+m.regularMarketPrice).toLocaleString(undefined,{maximumFractionDigits:2}),d,k:ys[2]}); } }catch(_){} }
      if(cfg.syms.has('gold')){ try{ const g=await fjson('https://api.gold-api.com/price/XAU'); if(g&&g.price) out.push({l:T('Gold','金','Gold','Золото','Oro'),v:'$'+(+g.price).toLocaleString(undefined,{maximumFractionDigits:0})+'/oz',k:'gold'}); }catch(_){} }
      if(cfg.syms.has('silver')){ try{ const s2=await fjson('https://api.gold-api.com/price/XAG'); if(s2&&s2.price) out.push({l:T('Silver','銀','Silber','Серебро','Plata'),v:'$'+(+s2.price).toFixed(2)+'/oz',k:'silver'}); }catch(_){} }
      if(cfg.syms.has('btc')||cfg.syms.has('eth')){ try{ const c=await fjson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true');
        if(cfg.syms.has('btc')&&c&&c.bitcoin&&c.bitcoin.usd!=null) out.push({l:'BTC',v:'$'+(+c.bitcoin.usd).toLocaleString(),d:c.bitcoin.usd_24h_change,k:'btc'});
        if(cfg.syms.has('eth')&&c&&c.ethereum&&c.ethereum.usd!=null) out.push({l:'ETH',v:'$'+(+c.ethereum.usd).toLocaleString(),d:c.ethereum.usd_24h_change,k:'eth'}); }catch(_){} }
      mkt=out; }
    function loadNews(){ try{ if(typeof HOST.globalData!=='undefined'&&HOST.globalData&&HOST.globalData.length){ news=HOST.globalData.slice(0,14).map(it=>({t:String(it.title||'').slice(0,110),u:it.link||''})); }
      else { news=[]; if(typeof fetchData==='function'&&!loadNews._asked){ loadNews._asked=1; try{ fetchData(); }catch(_){} [8000,16000,30000].forEach(ms=>setTimeout(()=>{ try{ loadNews(); render(); }catch(_){} },ms)); } } }catch(_){ news=[]; } }
    function render(){ if(!track) return; const parts=[];
      mkt.forEach(m=>{ if(m.k&&!cfg.syms.has(m.k)) return;   /* (#R102) respect the user's ticker symbol selection */
        const dd=(m.d!=null&&isFinite(m.d))?(' <span class="'+(m.d>=0?'tk-up':'tk-dn')+'">'+(m.d>=0?'▲':'▼')+Math.abs(m.d).toFixed(2)+'%</span>'):''; parts.push('<span class="tk-item"><span class="tk-lbl">'+esc(m.l)+'</span>'+esc(m.v)+dd+'</span>'); });
      /* (#R72) no 📰 emoji on ticker items ("Tickerに📰の絵文字はいらない") */
      if(cfg.news) news.forEach(n=>{ const tkHref=window.IntMapSafe.url(n.u||''); parts.push('<span class="tk-item">'+(tkHref?('<a href="'+esc(tkHref)+'" target="_blank" rel="noopener">'+esc(n.t)+'</a>'):esc(n.t))+'</span>'); });
      if(!parts.length) parts.push('<span class="tk-item tk-lbl">'+T('Loading ticker…','ティッカー読込中…','Ticker lädt…','Загрузка ленты…','Cargando cinta…')+'</span>');
      const html=parts.join('');
      track.innerHTML='<span class="tk-half">'+html+'</span><span class="tk-half" aria-hidden="true">'+html+'</span>';
      requestAnimationFrame(()=>{ try{ const w=track.scrollWidth/2; if(w>0) track.style.setProperty('--tk-dur',Math.max(28,Math.round(w/65))+'s'); }catch(_){} }); }
    async function refresh(){ loadNews(); render(); await loadMarkets(); render(); }
    function build(){ if(built) return; built=true; css();
      bar=document.createElement('div'); bar.id='ticker-bar'; bar.innerHTML='<div class="tk-scroll"><div class="tk-track"></div></div>';
      /* (#R102/#R103) far-right hide button — a real flex sibling (not an overlay) so it never overlaps the text */
      const hb=document.createElement('button'); hb.className='tk-hide'; hb.type='button'; hb.setAttribute('aria-label',T('Hide ticker','ティッカーを隠す','Ticker ausblenden','Скрыть ленту','Ocultar cinta')); hb.title=T('Hide ticker','ティッカーを隠す','Ticker ausblenden','Скрыть ленту','Ocultar cinta'); hb.textContent='×';
      hb.onclick=(e)=>{ e.stopPropagation(); if(document.body.classList.contains('ticker-on')) toggle(); };
      bar.appendChild(hb);
      /* insert directly after the app shell so the bar occupies the vacated strip in normal flow */
      const or=document.querySelector('.operation-room');
      if(or&&or.parentNode){ or.parentNode.insertBefore(bar,or.nextSibling); } else document.body.appendChild(bar);
      track=bar.querySelector('.tk-track'); }
    function open(){ build(); document.body.classList.add('ticker-on'); bar.style.display='flex'; refresh(); if(!timer) timer=everyTick('map-ui:ticker',300000,refresh);
      try{ GE().render.resize(); }catch(_){} setTimeout(()=>{ try{ GE().render.resize(); }catch(_){} },350);
      try{ window.IntMapWorkspace&&IntMapWorkspace.tickerReflow&&IntMapWorkspace.tickerReflow(); IntMapWorkspace.syncTicker&&IntMapWorkspace.syncTicker(); }catch(_){} }   /* (#R102) ws windows fill the vacated strip */
    function close(){ if(bar) bar.style.display='none'; document.body.classList.remove('ticker-on'); if(timer){ stopTick(timer); timer=0; }
      try{ GE().render.resize(); }catch(_){} setTimeout(()=>{ try{ GE().render.resize(); }catch(_){} },350);
      try{ window.IntMapWorkspace&&IntMapWorkspace.tickerReflow&&IntMapWorkspace.tickerReflow(); IntMapWorkspace.syncTicker&&IntMapWorkspace.syncTicker(); }catch(_){} }
    function toggle(){ if(document.body.classList.contains('ticker-on')){ window.imTicker='off'; close(); } else { window.imTicker='on'; open(); } try{ saveSettings&&saveSettings(); }catch(_){} }
    function apply(){ if(window.imTicker==='on') open(); else close(); }
    setTimeout(()=>{ try{ apply(); }catch(_){} },1500);   /* honour the saved setting on boot */
    /* (#R102) config API for the Settings ticker panel: read the symbol list + current selection, write a new one
       (persisted) and re-pull/re-render immediately. */
    function getConfig(){ return { syms:new Set(cfg.syms), news:cfg.news, list:TK_SYMS.map(s=>({k:s.k,g:s.g,l:(typeof s.l==='function'?s.l():s.l)})) }; }
    function setConfig(nc){ try{ if(nc){ if(nc.syms) cfg.syms=(nc.syms instanceof Set)?new Set(nc.syms):new Set(nc.syms||[]); if(nc.news!=null) cfg.news=!!nc.news; } saveCfg();
      try{ render(); }catch(_){} try{ if(document.body.classList.contains('ticker-on')) refresh(); }catch(_){} }catch(_){} }
    return { open, close, toggle, apply, getConfig, setConfig, isOpen:()=>document.body.classList.contains('ticker-on') };
  })();
}

export function layerPresets(HOST){
  /* stable closure values (never reassigned) — rebound under their original names so the moved body stays verbatim */
  const imToast=HOST.imToast;
  (function(){
    const jp=()=>HOST.lang==='jp';
    const KEY='intmap_layer_presets';
    let presets=[]; try{ const s=JSON.parse(localStorage.getItem(KEY)||'[]'); if(Array.isArray(s)) presets=s; }catch(_){}
    function save(){ try{ localStorage.setItem(KEY,JSON.stringify(presets)); }catch(_){} try{ window._syncPrefsUp&&window._syncPrefsUp(); }catch(_){} }
    function cbKey(cb){ if(cb.id) return 'id:'+cb.id; const dl=cb.getAttribute&&cb.getAttribute('data-layer'); return dl?('dl:'+dl):null; }
    function findCb(key){ if(!key) return null; if(key.startsWith('id:')) return document.getElementById(key.slice(3));
      if(key.startsWith('dl:')){ const dd=document.getElementById('layer-dropdown'); return dd&&dd.querySelector('input[data-layer="'+key.slice(3)+'"]'); } return null; }
    /* ⚠⚠ (#R469) DERIVED, because a hand-written copy of this membership had already drifted. #R309
       reduced the panel's three copies of 「what is in 基本表示」 to one list and this fourth one, which
       answers a different question (which toggles are base chrome a preset must neither capture nor
       clear), was not part of that pass: it was missing `cb-poi` — added to the section by #R186 —
       so 「施設・店舗・企業名」 was captured into every preset and switched off by 「全解除」, while its
       eight neighbours were left alone. Reading `IntMapBasicLayerRows` makes the two questions share
       one answer about membership, and this round's departure (`cb-countries`, no longer base chrome)
       lands here without a second edit. */
    const SKIP=new Set(window.IntMapBasicLayerRows||[]);
    function capture(){ const dd=document.getElementById('layer-dropdown'); if(!dd) return null;
      const ids=[]; dd.querySelectorAll('input[type=checkbox]').forEach(cb=>{ if(!cb.checked||SKIP.has(cb.id)) return; const k=cbKey(cb); if(k&&!ids.includes(k)) ids.push(k); });
      let ops={}; try{ ops=JSON.parse(JSON.stringify(opacities)); }catch(_){}
      return { ids, ops }; }
    function clearAll(){ const dd=document.getElementById('layer-dropdown'); if(!dd) return;
      dd.querySelectorAll('input[type=checkbox]').forEach(cb=>{ if(!cb.checked||SKIP.has(cb.id)) return; cb.checked=false; try{ cb.dispatchEvent(new Event('change',{bubbles:true})); }catch(_){} }); }
    function apply(p){ if(!p) return;
      try{ if(p.ops) Object.keys(p.ops).forEach(k=>{ opacities[k]=p.ops[k]; }); }catch(_){}
      clearAll();
      setTimeout(()=>{ (p.ids||[]).forEach(k=>{ const cb=findCb(k); if(cb&&!cb.checked){ cb.checked=true; try{ cb.dispatchEvent(new Event('change',{bubbles:true})); }catch(_){} } });
        /* re-assert the saved opacities once the layers exist */
        setTimeout(()=>{ try{ if(p.ops) Object.keys(p.ops).forEach(k=>{ try{ setLayerOpacity(k,p.ops[k]); }catch(_){} }); }catch(_){} },900);
      },60); }
    function render(){ const host=document.getElementById('lyr-presets'); if(!host) return;
      host.innerHTML=('<button id="lp-save" data-effect="private" class="ai-test-btn" style="width:100%;">'+icon('save')+' <span>')+(IntMapLang.t(HOST.lang,"Save current layers as preset","現在のレイヤー構成を保存","Aktuelle Ebenen als Voreinstellung speichern","Сохранить текущие слои как пресет","Guardar las capas actuales como preajuste"))+'</span></button>'+
        (presets.length?('<div style="display:flex;flex-direction:column;gap:4px;margin-top:6px;">'+presets.map((p,i)=>
          '<div style="display:flex;align-items:center;gap:6px;">'+
          '<button data-ap="'+i+'" style="flex:1;text-align:left;background:var(--input-bg);border:1px solid rgba(128,128,128,0.2);color:var(--text-main);border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+icon('play')+' '+window.IntMapSafe.html(p.name)+' <span style="color:var(--text-muted);font-size:10px;">('+(p.ids||[]).length+')</span></button>'+
          '<button data-del="'+i+'" data-effect="destructive" title="'+(IntMapLang.t(HOST.lang,"Delete","削除","Löschen","Удалить","Eliminar"))+'" style="flex:0 0 auto;width:26px;height:26px;border:none;border-radius:7px;background:var(--input-bg);color:var(--text-muted);cursor:pointer;font-size:12px;">×</button></div>').join('')+'</div>'):'');
      const sv=host.querySelector('#lp-save');
      if(sv) sv.onclick=()=>{ const snap=capture(); if(!snap||!snap.ids.length){ try{ imToast(IntMapLang.t(HOST.lang,"No layers are on","表示中のレイヤーがありません","Keine Ebene ist eingeschaltet","Ни один слой не включён","No hay capas activas")); }catch(_){} return; }
        const name=prompt(IntMapLang.t(HOST.lang,"Preset name:","プリセット名:","Name der Voreinstellung:","Название пресета:","Nombre del preajuste:"), jp()?('プリセット '+(presets.length+1)):('Preset '+(presets.length+1)));
        if(!name) return; presets.push({name:String(name).slice(0,40), ids:snap.ids, ops:snap.ops}); save(); render(); };
      host.querySelectorAll('[data-ap]').forEach(b=>b.onclick=()=>{ apply(presets[+b.getAttribute('data-ap')]); try{ imToast(IntMapLang.t(HOST.lang,"Preset applied","プリセットを適用しました","Voreinstellung angewendet","Пресет применён","Preajuste aplicado")); }catch(_){} });
      host.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{ presets.splice(+b.getAttribute('data-del'),1); save(); render(); });
    }
    function mount(){ if(document.getElementById('lyr-presets')) { render(); return; }
      const host=document.createElement('div'); host.id='lyr-presets'; host.style.marginTop='4px';
      const tools=document.getElementById('layer-tools'); const dd=document.getElementById('layer-dropdown');
      (tools||dd||document.body).appendChild(host); render();
      try{ window.reorganizeLayerPanel&&window.reorganizeLayerPanel(); }catch(_){} }
    if(document.readyState!=='loading') mount(); else document.addEventListener('DOMContentLoaded',mount);   /* no fixed delay: mount() is idempotent, falls back to the dropdown when #layer-tools is not built yet, and js/data-layers.js rescues #lyr-presets before it rebuilds the panel */
    window.addEventListener('intmap-lang',render);
    window.IntMapPresets={ render, _get:()=>presets, _set:(a)=>{ if(Array.isArray(a)){ presets=a; try{ localStorage.setItem(KEY,JSON.stringify(presets)); }catch(_){} render(); } } };
  })();
}

export function labelPopup(HOST){
 const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */

  /* (#R170) "Is it safe to addSource/addLayer right now?" — the app-wide predicate declared in index.html.
     A function DECLARATION so nested closures above this line can call it (no TDZ). Falls back to the old
     isStyleLoaded() test only if the host is somehow absent. */
  function _imCanDraw(){ try{ return !!HOST.canDraw(); }catch(_){ try{ return !!GE().ready(); }catch(__){ return false; } } }
  /* stable closure values (never reassigned) — rebound under their original names so the moved body stays verbatim */
  const imToast=HOST.imToast, isMobile=HOST.isMobile;
  (function(){
    let popup=null, wired=false, placePin=null;
    const placeReaders=new Map();
    function closeReaders(){ for(const reader of placeReaders.values()){ try{ if(reader.close) reader.close(); }catch(_){} } }
    function readPlace(f,e){
      const reader=placeReaders.get(f&&f.layer&&f.layer.id); if(!reader) return false;
      clearHL();
      if(reader.open(f,e)) GE().events.claimClick(e);
      return true;
    }
    function firstSym(){ try{ for(const l of (GE().scene.getStyle().layers||[])) if(l.type==='symbol') return l.id; }catch(_){} }
    function ensureHL(){ if(GE().layers.hasSource('place-hl-src')) return true; if(!_imCanDraw()) return false;
      try{ GE().layers.addSource('place-hl-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}}); const before=firstSym();
        GE().layers.add({id:'place-hl-fill',type:'fill',source:'place-hl-src',filter:['==','$type','Polygon'],paint:{'fill-color':'#ff3b30','fill-opacity':0.30}},before);
        GE().layers.add({id:'place-hl-line',type:'line',source:'place-hl-src',filter:['==','$type','Polygon'],paint:{'line-color':'#ff3b30','line-width':1.8,'line-opacity':0.9}},before);
        GE().layers.add({id:'place-hl-dot',type:'circle',source:'place-hl-src',filter:['==','$type','Point'],paint:{'circle-radius':9,'circle-color':'#ff3b30','circle-opacity':0.35,'circle-stroke-color':'#ff3b30','circle-stroke-width':2.5}},before);
        return true; }catch(_){ return false; }
    }
    /* ══ (#R210) A RIVER NAME HIGHLIGHTS THE RIVER ═════════════════════════════════════════════════
       「河川名のラベルをクリックしたら、その河川が線でハイライトされるように。」 A river label is placed
       ALONG the line it names (#R41 moved it onto the `waterway` layer for exactly that reason), so
       the geometry is already in the tiles — what was missing is that a click drew nothing, because
       water/terrain labels pass `noOutline` (they have no polygon, and IntMapOutline draws polygons).
       A river is a LINE, so it gets a line highlight of its own.
       ⚠ `querySourceFeatures`, not `queryRenderedFeatures`: the point is to light up the WHOLE river
       that is loaded, not the one segment under the pointer. Tiles cut a river into many features,
       so every segment carrying the same name is taken.

       ══ (#R217) …AND BOTH OF THE LIMITS #R210 WROTE DOWN WERE THE REPORTED BUG ═══════════════════
       「河川名ラベルクリック時に、クリック地点によっては全区間がハイライトされない問題を解決して。」

       #R210 stated two limits honestly: a river outside the loaded tiles is not in the highlight,
       and one name is one river. The second one was doing more damage than it sounded, because a
       river IS renamed at every border — Donau / Duna / Dunav / Dunărea are one river, linked in the
       data through `name:en=Danube` that the single-field comparison never looked at. So which
       segments lit up depended on which segment you clicked. js/river-course.js owns that comparison
       now: a SET of names per feature, merged transitively, so the same click lights the same river
       wherever it lands. The `class` filter there also stops a ditch that shares a name from joining.

       The first limit is answered by asking OpenStreetMap for the river's real course (same two
       sources, same order Atlas has used since #R65) and drawing it BESIDE the tile segments. It
       arrives late and it may not arrive at all; the tile highlight is drawn first and is never
       taken away, so the worst case is exactly what #R210 shipped. */
    function ensureRiverHL(){ if(GE().layers.hasSource('river-hl-src')) return true; if(!_imCanDraw()) return false;
      try{ GE().layers.addSource('river-hl-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
        const before=firstSym();
        GE().layers.add({id:'river-hl-glow',type:'line',source:'river-hl-src',layout:{'line-join':'round','line-cap':'round'},
          paint:{'line-color':'#00e5ff','line-opacity':0.35,'line-width':['interpolate',['linear'],['zoom'],5,7,12,18]}},before);
        GE().layers.add({id:'river-hl-line',type:'line',source:'river-hl-src',layout:{'line-join':'round','line-cap':'round'},
          paint:{'line-color':'#00e5ff','line-opacity':0.95,'line-width':['interpolate',['linear'],['zoom'],5,2.2,12,5]}},before);
        return true; }catch(_){ return false; } }
    /* (#R217) one sequence for the whole river highlight: a later click (or any clear) must be able
       to overrule a fetch that is still in the air, or a slow answer would repaint a river the user
       has already moved away from. */
    /* ⚠ declared HERE, beside _riverSeq and ABOVE clearRiverHL — a `let` further down is in the
       temporal dead zone for any call that happens during boot, and #R200 lost a whole boot to that. */
    let _riverSeq=0, _riverLive=null;
    function clearRiverHL(){ _riverSeq++; _riverLive=null; try{ if(GE().layers.hasSource('river-hl-src')) GE().layers.setSourceData('river-hl-src',{type:'FeatureCollection',features:[]}); }catch(_){} }
    function _riverBbox(feats){
      let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
      const eat=(ln)=>{ for(const pt of ln){ const x=+pt[0],y=+pt[1]; if(!isFinite(x)||!isFinite(y)) continue; if(x<a)a=x; if(y<b)b=y; if(x>c)c=x; if(y>d)d=y; } };
      for(const f of feats){ for(const ln of (window.IntMapRiverCourse?window.IntMapRiverCourse.linesOf(f.geometry):[])) eat(ln); }
      return [a,b,c,d];
    }
    /* ══ ⚠⚠ (#R219) THE TILE PASS ONLY EVER SEES THE TILES THAT ARE LOADED ═══════════════════════
       「河川名ラベルクリック時に、クリック地点によっては全区間がハイライトされない問題を解決して。
        （河川名が変わるから云々の話じゃないわボケ。同じ川の同じ名前の区間の話じゃ）」

       #R217 and #R218 both answered the NAME question (the transitive closure, and asking the fetch
       with the whole closure) and both were right about it — this report is about a river whose
       segments all carry the SAME name, so neither of those is what is missing. What is missing is
       simpler and is in this function: `querySourceFeatures` answers from the tiles the renderer has
       IN MEMORY, which is the current viewport plus a margin. Half of a 900 km river is not in them,
       so half of it cannot be highlighted, and WHICH half depends on where the map happens to be —
       「クリック地点によっては」 exactly.
       The fetched course (`RC.course`) is the answer when it lands, but it is one Nominatim/Overpass
       round trip that can be slow, partial or refused, and when it is, the highlight is whatever the
       tiles held at the instant of the click and it never grows again.
       So the highlight is now LIVE: while a river is lit, every `idle` re-runs the closure over the
       tiles that are loaded NOW and unions anything new into it. Panning along the river completes
       it, and it never shrinks — a highlight that loses segments as you move is worse than one that
       is short. The accumulated name set is carried, so the closure keeps its #R217 transitivity
       across the panning too. */
    function _riverKeyOf(g){
      try{ const ls=window.IntMapRiverCourse.linesOf(g);
        let k='';
        for(const ln of ls){ if(!ln||!ln.length) continue;
          const a=ln[0], b=ln[ln.length-1];
          k+=a[0].toFixed(5)+','+a[1].toFixed(5)+'>'+b[0].toFixed(5)+','+b[1].toFixed(5)+';'+ln.length+'|'; }
        return k; }catch(_){ return ''; }
    }
    function _riverGrow(){
      const st=_riverLive; if(!st||st.seq!==_riverSeq) return;
      const RC=window.IntMapRiverCourse; if(!RC) return;
      let raw=[]; try{ raw=GE().coords.querySourceFeatures('ofm',{sourceLayer:'waterway'})||[]; }catch(_){ return; }
      if(!raw.length) return;
      /* the closure is asked with EVERY name gathered so far, not with the clicked segment's — that is
         what makes a river picked up in Hungary keep growing when the map reaches Austria */
      const picked=RC.sameRiver(st.seedProps,raw,{limit:4000,names:st.names});
      let grew=false;
      for(const f of picked){
        const g=f&&f.geometry; if(!g||(g.type!=='LineString'&&g.type!=='MultiLineString')) continue;
        const k=_riverKeyOf(g); if(!k||st.keys.has(k)) continue;
        st.keys.add(k); st.feats.push({type:'Feature',geometry:g,properties:{}}); grew=true;
        RC.nameSet(f.properties).forEach(n=>st.names.add(n));
      }
      if(grew){ try{ GE().layers.setSourceData('river-hl-src',{type:'FeatureCollection',features:st.feats.concat(st.fetched||[])}); }catch(_){} }
    }
    if(!highlightRiver._grow){ highlightRiver._grow=true;
      try{ GE().events.on('idle',()=>{ try{ _riverGrow(); }catch(_){} }); }catch(_){} }
    function highlightRiver(props,lngLat){
      try{
        const RC=window.IntMapRiverCourse;
        if(!props||!RC||!ensureRiverHL()) return;
        const seq=++_riverSeq;
        const raw=GE().coords.querySourceFeatures('ofm',{sourceLayer:'waterway'})||[];
        /* a long river in loaded tiles is thousands of segments; the cap is the frame budget (#R210) */
        const picked=RC.sameRiver(props,raw,{limit:4000});
        const tile=[];
        for(const f of picked){
          const g=f&&f.geometry; if(!g||(g.type!=='LineString'&&g.type!=='MultiLineString')) continue;
          tile.push({type:'Feature',geometry:g,properties:{}});
        }
        GE().layers.setSourceData('river-hl-src',{type:'FeatureCollection',features:tile});
        /* what the live pass carries forward: the segments already lit (by identity, so a tile that
           reloads does not double them) and the names the closure has agreed on so far */
        { const keys=new Set(); tile.forEach(f=>{ const k=_riverKeyOf(f.geometry); if(k) keys.add(k); });
          const acc=new Set();
          for(const f of picked) RC.nameSet(f&&f.properties).forEach(n=>acc.add(n));
          RC.nameSet(props).forEach(n=>acc.add(n));
          _riverLive={ seq, keys, feats:tile.slice(), fetched:null, names:acc, seedProps:props }; }
        if(!lngLat||!isFinite(lngLat.lng)) return;
        /* ══ ⚠ (#R218) ASK ABOUT THE RIVER, NOT ABOUT THE PIXEL ═══════════════════════════════════
           「クリック地点によっては全区間がハイライトされない」— see js/river-course.js for the two
           click-dependent things inside `course()`. Both need the caller to hand over what the TILE
           closure already established: every name in it (so a Hungarian click asks the same question
           an Austrian one does), its extent (so the Overpass box is the river's, not the finger's),
           and points along it (so a candidate is accepted for passing THIS RIVER rather than for
           passing this click, which a 2,850 km river's far reach never does). */
        const allNames=new Set(), allList=[];
        for(const f of picked){ const s=RC.nameSet(f&&f.properties); s.forEach(n=>allNames.add(n));
          for(const n of RC.nameList(f&&f.properties)) if(allList.indexOf(n)<0) allList.push(n); }
        const anchors=[]; { const step=Math.max(1,Math.floor(tile.length/24));
          for(let i=0;i<tile.length;i+=step){ const ln=RC.linesOf(tile[i].geometry)[0];
            if(ln&&ln.length) anchors.push(ln[(ln.length/2)|0]); } }
        if(!anchors.length) anchors.push([lngLat.lng,lngLat.lat]);
        RC.course(props,lngLat,{ names:allNames, nameList:allList, anchors, bbox:_riverBbox(tile) }).then(hit=>{
          if(!hit||!hit.geo||seq!==_riverSeq) return;
          const full=RC.linesOf(hit.geo).filter(ln=>ln&&ln.length>1)
            .map(ln=>({type:'Feature',geometry:{type:'LineString',coordinates:ln},properties:{}}));
          if(!full.length) return;
          /* ⚠ THE FETCHED COURSE REPLACES THE TILE SEGMENTS ONLY WHEN IT COVERS THEM. Nominatim
             answers for ONE named OSM object, so a query for "Donau" can come back with less of the
             river than the tiles are already showing; replacing blindly would SHRINK the highlight
             the user just got. Compare the two extents and union whenever the answer is not a
             superset — a doubled line looks slightly brighter, a vanished one looks broken. */
          const tb=_riverBbox(tile), cb=_riverBbox(full), e=0.02;
          const covers=isFinite(tb[0])&&cb[0]<=tb[0]+e&&cb[1]<=tb[1]+e&&cb[2]>=tb[2]-e&&cb[3]>=tb[3]-e;
          /* ⚠ the fetched course is kept BESIDE the live tile set, not instead of it: the live pass
             keeps adding tile segments as the reader pans, and it must not undo this. */
          if(_riverLive&&_riverLive.seq===seq){ _riverLive.fetched=full;
            GE().layers.setSourceData('river-hl-src',{type:'FeatureCollection',
              features:covers?full:_riverLive.feats.concat(full)});
            return; }
          GE().layers.setSourceData('river-hl-src',{type:'FeatureCollection',features:covers?full:full.concat(tile)});
        }).catch(()=>{});
      }catch(_){}
    }
    /* ══ (ui-polish-popup) THE PIN A PLACE POPUP STANDS BESIDE ═════════════════════════════════════════
       「Google Earth のように、ラベルをクリックするとピンが立ち、地名がその上に出て、情報はピンの右に出る」
       The pin is a renderer marker (`ui.marker`, so MapLibre and Cesium both draw it) whose element carries the place
       NAME above the teardrop. The city label and dot under it are hidden while it stands (_hideLabelAt, city layers only:
       other label layers' filters are rewritten by time-admin1.js / place-labels.js, so they keep showing under the pin). */
    function _pinCss(){ if(document.getElementById('plc-pin-css')) return;
      const st=document.createElement('style'); st.id='plc-pin-css';
      st.textContent='.plc-pin{position:relative;width:30px;height:38px;pointer-events:none;}'
        +'.plc-pin .pp-body{position:absolute;left:3px;top:0;width:24px;height:24px;border-radius:50% 50% 50% 0;background:linear-gradient(135deg,#ff3b30,#c2271f);transform-origin:bottom;transform:rotate(-45deg);box-shadow:0 4px 10px rgba(0,0,0,0.3);border:2px solid #fff;box-sizing:border-box;}'
        +'.plc-pin .pp-body::after{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:8px;height:8px;border-radius:50%;background:#fff;}'
        +'.plc-pin .pp-name{position:absolute;left:50%;bottom:100%;transform:translateX(-50%);margin-bottom:2px;max-width:240px;color:#fff;font-size:13px;font-weight:600;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 0 3px rgba(0,0,0,0.9),0 0 3px rgba(0,0,0,0.9),0 1px 4px rgba(0,0,0,0.6);}';
      (document.head||document.documentElement).appendChild(st); }
    /* A pin temporarily hides the name it replaces. The extent fade owns text opacity on
       region labels and composes the pin into that expression, so moving or dismissing the pin
       can never restore an obsolete fade. Other place labels keep the ordinary opacity override. */
    let _hidLbl=null;
    function _restoreLabel(){ const h=_hidLbl; _hidLbl=null; if(!h) return;
      for(const id of Object.keys(h)){ try{
        if(h[id]===null) window.IntMapCountryExtent?.suppressNameFade(GE,id,[]);
        else GE().layers.setPaint(id,'text-opacity',h[id]);
      }catch(_){} } }
    function _hideLabelAt(lngLat){ _restoreLabel();
      try{ const p=GE().coords.project([lngLat.lng,lngLat.lat]); if(!p||!isFinite(p.x)||!isFinite(p.y)) return;
        const ids=PLACE_LBL.filter(id=>GE().layers.has(id)); if(!ids.length) return;
        const pad=14, hit=GE().coords.queryRenderedFeatures([[p.x-pad,p.y-pad],[p.x+pad,p.y+pad]],{layers:ids})||[];
        const byLayer={}; for(const h of hit){ const n=h&&h.properties&&h.properties.name, id=h&&h.layer&&h.layer.id;
          if(typeof n==='string'&&n&&id&&ids.includes(id)) (byLayer[id]=byLayer[id]||new Set()).add(n); }
        const keep={}; for(const id of Object.keys(byLayer)){ const names=[...byLayer[id]];
          if(window.IntMapCountryExtent?.suppressNameFade(GE,id,names)){ keep[id]=null; continue; }
          keep[id]=GE().layers.getPaint(id,'text-opacity')??1;
          GE().layers.setPaint(id,'text-opacity',['case',['in',['get','name'],['literal',names]],0,keep[id]]); }
        if(Object.keys(keep).length) _hidLbl=keep; }catch(_){ _restoreLabel(); } }
    function _dropPin(mine){ if(!placePin||(mine&&mine!==placePin)) return; const p=placePin; placePin=null; _restoreLabel(); try{ p.remove(); }catch(_){} }
    /* stand the pin on the point; hands back its box (the name chip counts: it is what a popup beside it must clear) */
    function _standPin(lngLat,name){ try{ return _standPinNow(lngLat,name); }catch(_){ return null; } }   /* a pin is decoration: a host that cannot draw one (no DOM) still opens the card */
    function _standPinNow(lngLat,name){ _dropPin(); _pinCss();
      const el=document.createElement('div'); el.className='plc-pin';
      const nm=document.createElement('div'); nm.className='pp-name'; nm.textContent=String(name||''); const bd=document.createElement('div'); bd.className='pp-body';
      el.appendChild(bd); el.appendChild(nm);
      let mk=null; try{ mk=GE().ui.attach(GE().ui.marker({element:el,anchor:'bottom'}).setLngLat(lngLat)); }catch(_){ mk=null; }
      if(!mk) return null;
      placePin=mk; _hideLabelAt(lngLat);
      let w=30,h=38; try{ const r=el.getBoundingClientRect(); const nr=nm.getBoundingClientRect();
        if(r.width>0){ w=Math.max(30,Math.round(nr.width)); h=Math.round(Math.max(38,r.bottom-nr.top)); } }catch(_){}
      return { mk, box:{w,h} }; }
    /* which side of the pin the card opens on: right unless something is in the way (js/popup-placement.js) */
    function _placeBeside(lngLat,html,pin){ try{ return _placeBesideNow(lngLat,html,pin); }catch(_){ return {}; } }   /* no placement is still a popup: the engine's own default anchor */
    function _placeBesideNow(lngLat,html,pin){
      const box=pin&&pin.box||{w:30,h:38};
      try{ const cv=GE().render.canvas(), host=document.getElementById('map-container'); const cr=cv.getBoundingClientRect();
        const p=GE().coords.project([lngLat.lng,lngLat.lat]);
        if(!p||!isFinite(p.x)||!isFinite(p.y)||!host) return optionsFor('right',box);
        const bounds={left:cr.left,top:cr.top,right:cr.right,bottom:cr.bottom};
        const size=measureHtml(host,(c)=>{ c.innerHTML=html; },{className:'plc-popup',maxWidth:'268px'});
        const skip=[pin&&pin.mk&&pin.mk.getElement&&pin.mk.getElement()].filter(Boolean);
        const pl=choosePlacement({ point:{x:cr.left+p.x,y:cr.top+p.y}, size, pin:box, bounds, obstacles:collectObstacles(host,bounds,skip) });
        return { anchor:pl.anchor, offset:pl.offset };
      }catch(_){ return optionsFor('right',box); } }
    function clearHL(){ _dropPin(); closeReaders(); try{ GE().layers.setSourceData('place-hl-src',{type:'FeatureCollection',features:[]}); }catch(_){} clearRiverHL(); if(popup){ try{popup.remove();}catch(_){} popup=null; }
      /* (#R59) the place popup now OWNS the boundary outline (#R8c popup + IntMapOutline unified) — closing/clearing
         the popup (×, click-away, or a new label) also clears the blue boundary, so it can never linger. */
      try{ window.IntMapOutline && window.IntMapOutline.clear && window.IntMapOutline.clear(); }catch(_){} }
    /* ⚠ (#R252) `opts.title` is the HEADING ONLY. `name` stays the place's identity — it is what Copy
       writes, what the Wikipedia probe and the AI brief are asked about, and what IntMapOutline looks
       the boundary up by — so the two must not be confused: 「大阪府 (Osaka Prefecture)」 is a caption,
       not a query. See `_bothNames` below for what builds it. */
    function showPopup(lngLat,name,isCountry,opts){ closeReaders(); opts=opts||{}; if(popup){ try{popup.remove();}catch(_){} } _dropPin(); const jp=HOST.lang==='jp', safe=window.IntMapSafe.html(String(opts.title||name));
      /* (#R22) Cleaner layout: name on its own line, then an even button row (equal widths on desktop,
         stacked vertically on mobile via .plc-acts — "ボタンの配置が不格好／モバイルでは縦に三つ"). */
      /* (#R210) 「地名ラベルクリック時のポップアップをすこし小さくして」— one step down across the
         board (button 12→11px / 7-10→6-9 padding, title 14→13px, min-width 172→148, max 300→268).
         Deliberately a step, not a redesign: the row still holds Copy/Wikipedia/AI/Isolate/Move
         without wrapping on desktop, which is what #R22 built this layout to do. */
      const btnBase='border:none;color:var(--text-main);border-radius:7px;padding:6px 9px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;';
      /* (#R33) Isolate now lives in this SAME action row as Copy/Wikipedia/AI brief (for countries) — no more
         separate floating button ("既存のcopy, wikipedia, AI briefと同じ並びに、同じUIで"). */
      const de=HOST.lang==='de';   /* (#R33) 3-language labels */
      /* (#R122) Isolate is available for ANY outlined place now (not just countries) via the outline geometry;
         Move drags the place (true-size) to a new spot. */
      const isoLbl=de?'Isolieren':jp?'この地域だけ':IntMapLang.t(HOST.lang,'Isolate',undefined,undefined,'Только это','Aislar');
      const moveLbl=de?'Verschieben':jp?'移動':IntMapLang.t(HOST.lang,'Move',undefined,undefined,'Переместить','Mover');
      /* (#R123) Isolate/Move are only meaningful for AREA-bearing places (countries, regions, cities with a
         boundary) — NOT for point/line classifications like mountains (ofm-peak), rivers (ofm-river) or seas
         (geo-sea) which have no polygon ("領域のない分類のものはボタンをつけないように"). The terrain/water label
         handler passes opts.noAreaTools to suppress both buttons. */
      const areaTools=!opts.noAreaTools;
      const isoBtn=areaTools?`<button class="plc-iso" style="background:var(--input-bg);${btnBase}">${isoLbl}</button>`:'';
      const moveBtn=areaTools?`<button class="plc-move" style="background:var(--input-bg);${btnBase}">${moveLbl}</button>`:'';
      /* (#R127) historical entities pass their flag (opts.flag = the countryStats/registry flag HTML) so the click
         popup shows it too — previously the flag only appeared in the full country card, never here ("国旗…まだ詰め
         られる箇所が大量にある"). Modern place labels pass no flag, so their popup is unchanged. */
      const flagHtml=(opts&&opts.flag)?('<span class="plc-flag" style="flex:0 0 auto;line-height:0;display:inline-flex;align-items:center;font-size:19px;">'+window.IntMapSafe.flag(opts.flag)+'</span>'):'';
      /* (#R682) one optional line under the title, for a caller that has something the map itself
         must say about the thing clicked — today the era layer's «what upstream calls this», which
         is upstream's own free text and must not be read as a name IntMap chose. The caller hands
         over FINISHED text in the reader's language: this function owns the placement, not the
         wording, so no ninth string is created here, and a caller that omits it is unchanged. */
      /* (border-provenance) one optional button a caller supplies with its FINISHED label and its action (handed the popup's point) — today
         «where this border comes from» on the era cards. Placement only: no string is created here. */
      const moreBtn=(opts&&opts.more&&opts.more.label&&typeof opts.more.run==='function')?('<button class="plc-more" style="background:var(--input-bg);'+btnBase+'">'+window.IntMapSafe.html(String(opts.more.label))+'</button>'):'';
      const subHtml=(opts&&opts.sub)?('<div class="plc-sub" style="font-size:10.5px;color:var(--text-muted);line-height:1.45;margin:-4px 0 8px;padding-right:30px;">'+window.IntMapSafe.html(opts.sub)+'</div>'):'';
      const html=`<div style="min-width:148px;"><div style="font-weight:700;font-size:13px;color:var(--text-main);margin-bottom:8px;padding-right:30px;display:flex;align-items:center;gap:7px;">${flagHtml}<span>${safe}</span></div>${subHtml}<div class="plc-acts"><button class="plc-copy" style="background:var(--input-bg);${btnBase}">${IntMapLang.t(HOST.lang,'Copy name','地名をコピー','Namen kopieren','Копировать название','Copiar el nombre')}</button><button class="plc-wiki" style="display:none;background:var(--input-bg);${btnBase}">Wikipedia</button>${isoBtn}${moveBtn}${moreBtn}</div></div>`;
      const _pin=_standPin(lngLat,name), _pl=_placeBeside(lngLat,html,_pin);
      try{ popup=GE().ui.attach(GE().ui.popup({closeButton:true,closeOnClick:false,maxWidth:'268px',className:'plc-popup',anchor:_pl.anchor,offset:_pl.offset,onClose:()=>_dropPin(_pin&&_pin.mk)}).setLngLat(lngLat).setHTML(html));
        try{ if(popup.on) popup.on('close',()=>_dropPin(_pin&&_pin.mk)); }catch(_){}
        /* (#R59) draw this place's REAL boundary as a polygon (cities/towns/regions; NOT countries). IntMapOutline
           uses point-in-polygon (no fixed threshold → no far same-named place) and draws NOTHING if there is no real
           boundary (no ugly rectangle). The popup's × / click-away clears it (clearHL → IntMapOutline.clear). */
        if(!opts.noOutline){
          /* (#R122) the place-label click highlight uses the user's ACCENT colour (falls back to the default blue). */
          try{ if(window.IntMapOutline&&window.IntMapOutline.setColor){ const ac=(window.imAccent&&/^#[0-9a-fA-F]{6}$/.test(window.imAccent))?window.imAccent:'#0a84ff'; window.IntMapOutline.setColor(ac); } }catch(_){}
          if(opts.geojson){ try{ window.IntMapOutline && window.IntMapOutline.show && window.IntMapOutline.show(name,{geojson:opts.geojson,refine:opts.refine,lng:lngLat.lng,lat:lngLat.lat,fit:false}); }catch(_){} }   /* (#R94m) caller-supplied polygon (historical era border) — (#R671) `refine`: upstream's own geometry for the same unit, drawn in place when it arrives */
          else if(!isCountry){ try{ window.IntMapOutline && window.IntMapOutline.show && window.IntMapOutline.show(name,{lng:lngLat.lng,lat:lngLat.lat,fit:false}); }catch(_){} }
          /* (#R62) "国名のラベルをクリックしても国の範囲がハイライトされない" — countries now outline too, from the
             LOCAL countryGeo polygon (point-in-polygon; no network, no wrong-namesake risk). */
          else { try{ const cg=window.countryGeo; if(cg&&cg.features&&typeof turf!=='undefined'){ const pt=turf.point([lngLat.lng,lngLat.lat]);
            for(const f of cg.features){ try{ if(turf.booleanPointInPolygon(pt,f)){ window.IntMapOutline&&window.IntMapOutline.show&&window.IntMapOutline.show(name,{geojson:f.geometry,iso3:(f.properties&&(f.properties.ISO_A3_EH||f.properties.ADM0_A3)),lng:lngLat.lng,lat:lngLat.lat,fit:false}); break; } }catch(_){} } } }catch(_){} }
        }
        setTimeout(()=>{ try{ const xb=document.querySelector('.plc-popup .maplibregl-popup-close-button'); if(xb) xb.addEventListener('click',()=>{ try{ clearHL(); }catch(_){} }); }catch(_){}
          const b=document.querySelector('.plc-copy'); if(b) b.onclick=()=>{ try{ navigator.clipboard.writeText(name); }catch(_){} b.textContent=IntMapLang.t(HOST.lang,'✓ Copied','✓ コピーしました','✓ Kopiert','✓ Скопировано','✓ Copiado'); };
          /* (#R20) Wikipedia button — shown only when an article actually EXISTS for this name
             (REST summary probe, CORS*). Opens the article in a new tab. */
          const w=document.querySelector('.plc-wiki');
          if(w){ /* ⚠⚠ (ux-next) THE READER'S WIKI AND EVERY TITLE COME FROM THE NAME FIELDS THE LABEL READS. Measured on
               production: the Libya label asked en.wikipedia for «ⵍⵉⴱⵢⴰ ليبيا Libya» — OSM's side-by-side DISPLAY name —
               and 404'd, while the same feature carried name:en «Libya» and name:ja «リビア». js/wiki-lookup.js turns the
               feature's own query fields into (wiki, title) targets; the display `name` is asked last and only when it
               is one name. The reader's wiki is the language of the first label key (js/place-labels.js), which also
               gives fr/ko/zh readers their own wiki — the old five-entry table sent them to English. */
            const _keys=(()=>{ try{ return (window.IntMapOsmNameKeys&&window.IntMapOsmNameKeys(HOST.lang))||[]; }catch(_){ return []; } })();
            /* the module that knows how a feature names its article is fetched by the popup that needs it (not at boot); the
               reader's wiki is the language of the first `name:*` key (`siteOfKey`), so fr/ko/zh readers get their own wiki */
            import('./wiki-lookup.js').then(W=>{
            const wl=_keys.map(W.siteOfKey).find(Boolean)||'en';
            /* (#R94n) a historical entity passes an explicit Wikipedia title (opts.wiki: "German Empire",
               "Kingdom of Italy", "Qajar Iran"…) so the button opens the ERA article, not the modern namesake. */
            const wtitle=(opts&&opts.wiki)||name;
            const _probe=(lang,title)=>{ const u='https://'+lang+'.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(String(title).replace(/ /g,'_')); return readWithin(u,clockFor(u)).then(r=>r.ok?JSON.parse(r.text):null).catch(()=>null); };   /* (fetch-deadline-layer) each probe ends */
            const _showW=(j)=>{ const url=j&&j.content_urls&&j.content_urls.desktop&&j.content_urls.desktop.page; if(url){ w.style.display='inline-block'; w.onclick=()=>{ try{ window.open(url,'_blank','noopener'); }catch(_){} }; return true; } return false; };
            /* (#R108) FIX "設定言語ではなく英語Wikipediaに飛ばされる": for a historical entity the passed title is
               ENGLISH, so a direct ja/de/ru/es probe with that title fails → it fell back to English. Resolve the
               CURRENT-language article title via the EN langlinks API first, then open that; only fall back to the
               English article when no langlink exists (fallback is acceptable per request). */
            const _langlink=(title)=>{ const u='https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=langlinks&lllang='+wl+'&lllimit=1&titles='+encodeURIComponent(String(title).replace(/ /g,'_')); return readWithin(u,clockFor(u)).then(r=>r.ok?JSON.parse(r.text):null).then(j=>{ try{ const pg=j&&j.query&&j.query.pages; for(const k in pg){ const ll=pg[k].langlinks; if(ll&&ll[0]&&ll[0]['*']) return ll[0]['*']; } }catch(_){} return null; }).catch(()=>null); };
            /* ⚠ (ux-next) THE ENGLISH READER'S BRANCH USED TO COME FIRST and probed `wtitle` — the display name — before the
               modern/historical split, so the Libya label 404'd for exactly the readers it was reported by. The split is now the
               first question: a historical entity's explicit English title, else the feature's query fields. */
            if(opts&&opts.wiki&&wl==='en'){ _probe('en',wtitle).then(_showW); }
            else if(opts&&opts.wiki){   /* historical: English title → localized via langlinks, else EN fallback */
              _langlink(wtitle).then(loc=>{ const t2=loc||wtitle; _probe(wl,t2).then(j=>{ if(!_showW(j)) _probe('en',wtitle).then(_showW); }); }); }
            else { /* a modern place: the feature's query fields, in order (js/wiki-lookup.js) */
              const P=opts&&opts.props, props=P||{name};
              const refused=(k)=>{ try{ return !!(P&&window.IntMapOsmName&&P[k]&&window.IntMapOsmName(P,[k])!==String(P[k])); }catch(_){ return false; } };
              const _json=(u)=>readWithin(u,clockFor(u,'direct')).then(r=>r.ok?JSON.parse(r.text):null).catch(()=>null);   /* (fetch-deadline-layer) each probe ends — a hung article lookup must not hold the walk */
              W.findArticle(W.wikiTargets(props,_keys,{refused}),_json).then(hit=>{ if(hit) _showW({content_urls:{desktop:{page:hit.url}}}); }).catch(()=>{}); }
            }).catch(()=>{}); }
          /* (#R122) resolve the clicked place's polygon: the caller-supplied era border, else the outline this
             popup drew (works for sub-national regions / cities too), else the modern country polygon under the point. */
          const _placeGeo=()=>{ try{ if(opts&&opts.geojson&&/Polygon/.test(opts.geojson.type||'')) return opts.geojson;
              const c=window.IntMapOutline&&window.IntMapOutline.current&&window.IntMapOutline.current(); if(c&&c.geo&&/Polygon/.test(c.geo.type||'')) return c.geo; }catch(_){}
            try{ if(window.countryGeo&&typeof turf!=='undefined'){ const pt=turf.point([lngLat.lng,lngLat.lat]); for(const f of window.countryGeo.features){ try{ if(turf.booleanPointInPolygon(pt,f)) return f.geometry; }catch(_){} } } }catch(_){}
            return null; };
          /* the outline may still be loading (async Nominatim for a non-country) — resolve now or poll briefly */
          const _withGeo=(cb)=>{ let g=_placeGeo(); if(g){ cb(g); return; } let n=0; const iv=everyTick(tickKey('map-ui:with-geo'),200,()=>{ n++; const g2=_placeGeo(); if(g2){ stopTick(iv); cb(g2); } else if(n>15){ stopTick(iv); cb(null); } }); };   /* ⚠ serial: both buttons on this popup poll, and each popup builds its own */
          const iso=document.querySelector('.plc-iso');
          if(iso) iso.onclick=()=>{ _withGeo(g=>{ try{ popup&&popup.remove(); }catch(_){}
            /* (#R106/#R122) isolate the EXACT clicked shape — era polygon, outlined sub-national region, city, or the
               modern country — via enterGeom; only fall back to the point-based country path when no polygon exists. */
            try{ if(g&&window.IntMapIsolate&&window.IntMapIsolate.enterGeom){ window.IntMapIsolate.enterGeom(g,name); }
              else if(window.IntMapIsolate&&window.IntMapIsolate.enterAt){ window.IntMapIsolate.enterAt(lngLat.lng,lngLat.lat,name); } }catch(_){} }); };
          const mo=document.querySelector('.plc-more'); if(mo&&opts.more) mo.onclick=()=>{ try{ opts.more.run(lngLat); }catch(_){} };
          const mv=document.querySelector('.plc-move');
          if(mv) mv.onclick=()=>{ _withGeo(g=>{ if(!g){ try{ if(typeof imToast==='function') imToast(IntMapLang.t(HOST.lang,'No boundary available for this place','この場所の範囲が取得できませんでした','Für diesen Ort ist keine Grenze verfügbar','Для этого места нет границы','No hay límite disponible para este lugar')); }catch(_){} return; }
            try{ popup&&popup.remove(); }catch(_){} try{ window.IntMapOutline&&window.IntMapOutline.clear&&window.IntMapOutline.clear(); }catch(_){}
            try{ window.IntMapMoveShape&&window.IntMapMoveShape.start(g,name); }catch(_){} }); };
        },0);
      }catch(_){}
    }
    /* (#R62) anchor the popup at the LABEL's own point (its symbol geometry), not the raw click position —
       "ポップアップの位置は、クリック地点に固定ではなく、地名ラベルの位置に固定に". Line-placed labels (rivers)
       have no single point, so those keep the click position. */
    function labelAnchor(f,e){ try{ const g=f&&f.geometry; if(g&&g.type==='Point'&&Array.isArray(g.coordinates)){ let lng=+g.coordinates[0]; const lat=+g.coordinates[1];
      if(isFinite(lng)&&isFinite(lat)){ try{ const c=e&&e.lngLat?e.lngLat.lng:lng; while(lng-c>180) lng-=360; while(lng-c<-180) lng+=360; }catch(_){} return {lng,lat}; } } }catch(_){} return e.lngLat; }
    /* ══ (#R207) A PLACE LABEL IS THE LOWEST-PRIORITY CLICK TARGET ═════════════════════════════════
       「地図上の他のものをクリックした際は、その下にある地名ラベルを同時にクリックした判定になることがある
        から、そうならないように。」

       MapLibre delivers a click to EVERY per-layer handler whose feature is under the pointer, in no
       particular order and with no notion of "on top". So a tap on a volcano, a quake, a live plane,
       a user pin, a news dot or a community marker also reached the city name drawn beneath it, and
       two things opened at once. #R122 fixed the same collision in the other direction (a label tap
       was also toggling the Köppen zone) by asking whether a label was under the point; this is that
       question turned around, and it is answered from the engine's own registry of click-wired layers
       (`events.clickLayers`) rather than from a hand-written list that every later round would have to
       remember to extend.

       ⚠ ONLY LAYERS THAT ARE NOT LABELS COUNT. The label layers are click-wired too, and a label
       yielding to another label would mean no label is ever clickable. */
    function _ownedByOther(pt){
      try{
        if(!pt||!GE().hasRenderer()) return false;
        const all=(GE().events.clickLayers?GE().events.clickLayers({ownersOnly:true}):[])
          .filter(id=>ALL_LBL.indexOf(id)<0)
          .filter(id=>{ try{ return !!GE().layers.get(id)&&GE().layers.getLayout(id,'visibility')!=='none'; }catch(_){ return false; } });
        if(!all.length) return false;
        const hit=GE().coords.queryRenderedFeatures(pt,{layers:all});
        return !!(hit&&hit.length);
      }catch(_){ return false; }
    }
    /* ══ (#R210) A LABEL DECIDES LAST, NOT FIRST ═══════════════════════════════════════════════════
       #R207's `_ownedByOther` only sees owners that registered a per-LAYER click handler. The ones
       that were still stealing the tap (aircraft, satellites, the seismic pickers, tsunami, the
       terrain brush, Street-View coverage) listen at MAP level and hit-test themselves, so no list
       of layer ids can contain them — see the note in js/geo-engine.js beside `_clickLayers`.
       Every listener for one click runs synchronously, so a microtask is exactly "after all of
       them": by the time this resolves, anyone who consumed the click has said so. There is no
       perceptible delay — it is the same frame — and the popup is skipped, not closed, so nothing
       flashes open first. */
    function _deferLabel(e,fn){
      const claimed=()=>{ try{ return !!(GE().events.clickClaimed&&GE().events.clickClaimed(e)); }catch(_){ return false; } };
      Promise.resolve().then(()=>{ if(claimed()) return; try{ fn(); }catch(_){} });
    }
    /* ══ ⚠⚠⚠ (#R252) THE POPUP NAMES THE PLACE TWICE: LOCALLY, AND AS THE MAP DREW IT ═══════════════
       「地名ラベルをクリックしたときに出るポップアップには、現地名に()で地名ラベルに表示されていた
         名前を併記して」

       The popup has always shown `name` — the OpenMapTiles LOCAL name — while the label beside it is
       drawn from whatever `text-field` js/place-labels.js resolved for the reader's language and
       「地名ラベル」 setting. So an English reader tapped 「Osaka Prefecture」 and got 「大阪府」, with
       nothing on screen connecting the two.

       ⚠ THE SECOND NAME IS COMPUTED FROM THE RENDERER'S OWN RULE, not from a copy of it. `applyLabelLang`
       builds `text-field` as `coalesce(OSM_NAME_KEYS(lang)…, name)` for the 「ui」 setting, a fixed
       en/latin/int chain for 「英語で」, and bare `name` for 「現地表記で」; `_labelShown` asks that same
       exported key list (`window.IntMapOsmNameKeys`) of ONE feature's properties. A second list of
       languages here is exactly the shape this project keeps paying for.
       ⚠ AND IT NEVER PRINTS A NAME TWICE. 「現地表記で」, a Japanese reader in Japan, or any place whose
       localised name IS its local name resolves to one string and the parentheses do not appear. */
    function _labelShown(p,f){
      try{
        const mode=window.imLabelLang||'ui';
        const hc=window.IntMapHistCities;
        const historical=hc&&hc.forFeature&&hc.forFeature(f,HOST.lang,mode);
        if(historical) return historical;
        if(mode==='local') return String(p.name||'');
        const keys=(mode==='en')?['name:en','name:latin','name_int']
          :((window.IntMapOsmNameKeys&&window.IntMapOsmNameKeys(HOST.lang))||['name:en','name:latin','name_int']);
        /* ⚠ (#R691) the key order is no longer the whole rule — js/place-labels.js also REFUSES
           recorded upstream wrecks (`Yüreğir → 良癖`), and a loop here would print the very string
           the label beside it does not. Ask for the answer; fall back to the loop only if the module
           has not published yet. */
        if(window.IntMapOsmName) return String(window.IntMapOsmName(p,keys)||p.name||'');
        for(let i=0;i<keys.length;i++){ const v=p[keys[i]]; if(v) return String(v); }
      }catch(_){}
      return String(p.name||'');
    }
    function _bothNames(p,name,f){
      try{ const local=String((p&&p.name)||''), shown=_labelShown(p||{},f);
        if(local&&shown&&shown!==local) return local+' ('+shown+')';
        return local||shown||name;
      }catch(_){ return name; }
    }
    /* ══ (#R564) AN ERA LABEL IS ANSWERED WITH THE ERA POLYGON ════════════════════════════════════
       The popup draws «this place's real boundary» through IntMapOutline, and IntMapOutline asked by
       NAME answers with TODAY'S namesake. For `ofm-admin1` that is right; for the era layers it means
       a 1900 click is answered with a 2026 outline — #R530's defect moved from the line to the click.
       The era polygon is in memory (js/time-admin1.js `geomAt`), so it is handed over as
       `opts.geojson`, which is the SAME door the era COUNTRY label has used since #R94m. Returns null
       for every other layer, so nothing else changes shape. */
    /* ══ (#R671) …AND WITH THE SHARP ONE FOLLOWING IT ════════════════════════════════════════════
       The polygon in memory is the BUNDLE's, simplified at ~2.2 km; the line the reader is looking
       at is OpenHistoricalMap's own tile geometry (#R604). Handing over only the first is what made
       the highlight visibly coarser than the boundary it is tracing — 伊豆国 measured 29 vertices
       against upstream's 2,800. So both go: `geo` is drawn on the tap, `refine` is the same unit
       fetched whole from upstream BY ITS RELATION ID and replaces it in place when it lands
       (js/map-tools.js). Returns null for every other layer, so nothing else changes shape. */
    function _eraSourceDates(props){
      let dates=props&&props.dates;
      try{ if(typeof dates==='string') dates=JSON.parse(dates); }catch(_){ dates=null; }
      const raw=edge=>dates&&dates[edge]&&typeof dates[edge].raw==='string'&&dates[edge].raw.trim()?dates[edge].raw:'?';
      const line=IntMapLang.t(HOST.lang,'Source dates: ','出典の日付: ','Datumsangaben der Quelle: ','Даты в источнике: ','Fechas de la fuente: ')+raw('start')+' – '+raw('end');
      /* ══ ⚠ (#R730) A «?» HERE MEANS THE MAP IS DRAWING SOMETHING NOBODY DATED ════════════════
         The bundle's `?` was already honest about the source; the map beside it was not, because
         the row still had to be drawn FROM some instant, and that instant used to be a fossil
         clock floor (48 ritsuryō provinces in 200 BC). scripts/histadmin/class-dates.mjs now
         derives the bound from the unit's own system and records how, so the popup says which of
         the two the reader is looking at rather than leaving a bare «?» under a drawn boundary. */
      const how=[];
      for(const edge of ['start','end']){ const d=dates&&dates[edge];
        if(d&&!d.raw&&d.derived&&d.bound) how.push(edge+' '+d.bound); }
      /* ⚠ (hist-coverage-depth) A SURVEYED RECORD SAYS HOW IT GOT AN EDGE IT DID NOT STATE. A publisher's
         snapshot atlas (scripts/build-hist-admin-surveys.mjs) dates a unit's end from the next survey
         that no longer shows it, and writes that edge as `derived` with its `basis`. Printing the raw
         alone would present the inference as the publisher's statement; the basis goes beside it, in
         the record's own words. A null raw is still «?» above — nothing here invents a date. */
      const basis=[];
      for(const edge of ['start','end']){ const d=dates&&dates[edge];
        if(d&&d.derived&&typeof d.basis==='string'&&d.basis.trim()) basis.push(IntMapLang.t(HOST.lang,
          (edge==='start'?'start':'end')+' derived: '+d.basis,
          (edge==='start'?'始まり':'終わり')+'は導出: '+d.basis)); }
      /* (meiji-lunisolar-dates) A REVIEWED CORRECTION IS SAID BESIDE THE SOURCE'S OWN DATE. The map draws the edge
         from the reviewed day (data/hist-admin-edges.json) while «Source dates» above prints upstream's words — 滋賀県's
         1872-09-28 is the lunisolar 明治5年9月28日, drawn from 1872-10-30 — so the popup says which day it draws. */
      for(const edge of ['start','end']){ const d=dates&&dates[edge], c=d&&d.corrected;
        if(c&&typeof c.at==='string'&&c.at) basis.push(IntMapLang.t(HOST.lang,
          (edge==='start'?'start':'end')+' drawn from the reviewed date '+c.at+(c.wareki?' ('+c.wareki+')':''),
          (edge==='start'?'始まり':'終わり')+'は査読済みの日付 '+c.at+(c.wareki?'（'+c.wareki+'）':'')+' で描いている')); }
      const tail=basis.length?' · '+basis.join(' · '):'';
      if(!how.length) return line+tail;
      return line+tail+' · '+IntMapLang.t(HOST.lang,
        'undated upstream; drawn from '+how.join(', ')+', taken from other units of the same system',
        '上流は日付を述べていない。同じ制度の他の単位が述べる '+how.join('、')+' から描いている',
        'stromaufwärts undatiert; gezeichnet ab '+how.join(', ')+', von anderen Einheiten desselben Systems',
        'в источнике без даты; нарисовано с '+how.join(', ')+' по другим единицам той же системы',
        'sin fecha en la fuente; dibujado desde '+how.join(', ')+', tomado de otras unidades del mismo sistema');
    }
    function _eraGeom(f){ try{ const id=(f&&f.layer&&f.layer.id)||'';
      if(!/^imta[23]?-lbl$/.test(id)) return null;
      const TA=window.IntMapTimeAdmin1; if(!TA||!TA.geomAt) return null;
      const props=f.properties||{};
      const geo=TA.geomAt(props); if(!geo) return null;
      return { geo, refine:(TA.geomFullAt?TA.geomFullAt(props):null), sub:_eraSourceDates(props),
        /* (border-provenance) the records drawing this unit and its country, in js/border-provenance-card.js */
        more:{ label:IntMapLang.t(HOST.lang,'Where this boundary comes from','この区分の根拠'), run:(ll)=>{ import('./border-provenance-card.js').then(m=>m.BorderProvenanceCard.openArea({GE,HOST,lngLat:{lng:ll.lng,lat:ll.lat}})).catch(()=>{}); } } };
    }catch(_){ return null; } }
    function onLabel(isCountry){ return (e)=>{ if(!e.features||!e.features.length) return; if(_ownedByOther(e.point)) return; const p=e.features[0].properties||{}; const name=p.name||p['name:en']||p['name_en']||p.name_en||''; if(!name) return;
      /* (#R9/#12) The red area/dot highlight was unwanted — only the copyable popup remains. */
      const f=e.features[0];
      const eg=_eraGeom(f);
      _deferLabel(e,()=>{ if(readPlace(f,e)) return; showPopup(labelAnchor(f,e),name,isCountry,eg?{title:_bothNames(p,name,f),geojson:eg.geo,refine:eg.refine,sub:eg.sub,props:p,more:eg.more}:{title:_bothNames(p,name,f),props:p}); }); }; }
    /* (#R62) water / terrain labels are now clickable too (popup with Copy/Wikipedia/AI brief; NO highlight). */
    function onGeoLabel(){ return (e)=>{ if(!e.features||!e.features.length) return; if(_ownedByOther(e.point)) return; const f=e.features[0]; const p=f.properties||{};
      const gl=(({jp:'jp',de:'de',ru:'ru',es:'es'})[HOST.lang])||'en';
      const name=(f.layer&&f.layer.id==='geo-sea')?(p[gl]||p.en||''):(p.name||p['name:en']||p.name_en||''); if(!name) return;
      /* (#R252) the curated sea gazetteer has no endonym column, so only the tile-sourced water /
         river / peak labels can carry both names — those are `name` + the same `name:*` fields. */
      const both=(f.layer&&f.layer.id==='geo-sea')?name:_bothNames(p,name);
      _deferLabel(e,()=>{ showPopup(labelAnchor(f,e),name,false,{noOutline:true,noAreaTools:true,title:both,props:(f.layer&&f.layer.id==='geo-sea')?null:p});
        /* (#R217) the whole property bag, not the one name the popup shows — see js/river-course.js */
        if(f.layer&&f.layer.id==='ofm-river') highlightRiver(p,e.lngLat); }); }; }   /* (#R123) water/terrain = no area → no Isolate/Move */
    /* ══ (#R201) THE ADMIN-1 LABEL IS A PLACE LABEL, SO IT IS ONE HERE TOO ═══════════════════════════
       「クリック可能ではない！ほかの地名ラベルと違う挙動にするな！」 #R198 added `ofm-admin1` (prefectures,
       states, provinces) as NAMES only and wrote down that leaving it out of these lists was deliberate.
       It was the wrong call: a prefecture name looks exactly like a city name on the map, so a tap that
       does nothing reads as a broken label rather than as a decision. It joins every list in this
       function — the per-layer click, the cursor, the exact-hit query and the padded-tap fallback — with
       `onLabel(false)`, which is what `ofm-city` and `ofm-other` already get: the same popup, the same
       Copy / Wikipedia / AI brief / Isolate / Move row, and the same real boundary from IntMapOutline
       (a region HAS an area, so the area tools are not suppressed the way water/terrain labels are). */
    /* ══ (#R530) …AND THE ERA PROVINCE LABEL IS THE SAME PLACE LABEL, ON THE SAME MAP ═══════════
       js/time-admin1.js replaces `ofm-admin1` with `imta-lbl` for every past date, so without this
       line a prefecture name that answers a tap at Now stops answering it the moment the clock
       moves — which is #R201's own report («クリック可能ではない！ほかの地名ラベルと違う挙動に
       するな！») re-created for the years the time machine is on. It gets `onLabel(false)`, exactly
       what `ofm-admin1` gets: same popup, same Copy / Wikipedia / AI brief row, area tools not
       suppressed. ⚠ Registering before the layer exists is fine — `onLayer` resolves the id at
       EVENT time, and the era layer is created lazily on the first travel. */
    /* (#R564) …and `imta2-lbl`, the deeper era tier, for the same reason `imta-lbl` is here: a name
       that answers a tap at one zoom must not stop answering it at the next. */
    const PLACE_LBL=['ofm-country','ofm-admin1','imta-lbl','imta2-lbl','imta3-lbl','ofm-city','ofm-other'];
    /* ══ (poi-label-click) THE POINT LABELS ARE LABELS TOO ═════════════════════════════════════════════════════════
       「地点・施設ラベルをクリックしても無反応なのは不親切では？」 (2026-10-05, «Places, businesses & facilities»): the
       station, hospital and shop names (`ofm-poi`, and its dot `ofm-poi-dot`) were in none of these lists — no click,
       no cursor, no padded tap — so a name that looks exactly like a peak's answered nothing. They are named points with
       no area, which is what the geo labels already are (a peak, a river), so they join THAT group: the same popup with
       the name in both scripts, copy, Wikipedia and the AI brief, and no Isolate/Move. The group is ONE list now — it
       was written out three times (this line, the per-layer wiring and the padded tap's pattern), so a fourth member
       would have had to be added in three places. */
    const GEO_LBL=['geo-sea','ofm-water','ofm-water2','ofm-river','ofm-peak','ofm-poi','ofm-poi-dot'];
    const ALL_LBL=PLACE_LBL.concat(GEO_LBL);
    // Source-owned places use the same exact/padded arbitration as every existing place label.
    // Their source supplies the answer, not another competing map click listener.
    window.IntMapPlaceReaders={ids:()=>Array.from(placeReaders.keys()),register(id,reader){
      if(typeof id!=='string'||!reader||typeof reader.open!=='function'||ALL_LBL.includes(id)) throw new Error('Invalid or duplicate place reader');
      placeReaders.set(id,reader); ALL_LBL.push(id);
      const click=onLabel(false), enter=()=>{ GE().render.canvas().style.cursor='pointer'; }, leave=()=>{ GE().render.canvas().style.cursor=''; };
      GE().events.onLayer('click',id,click); GE().events.onLayer('mouseenter',id,enter); GE().events.onLayer('mouseleave',id,leave);
      return ()=>{ if(placeReaders.get(id)!==reader) return; if(reader.close) reader.close(); placeReaders.delete(id);
        ALL_LBL.splice(ALL_LBL.indexOf(id),1);
        GE().events.offLayer('click',id,click); GE().events.offLayer('mouseenter',id,enter); GE().events.offLayer('mouseleave',id,leave);
      };
    }};
    if(!GE().hasRenderer()) return;
    function wire(){ if(wired) return; if(!GE().layers.has('ofm-country')) return; wired=true;
      GE().events.onLayer('click','ofm-country',onLabel(true)); GE().events.onLayer('click','ofm-admin1',onLabel(false)); GE().events.onLayer('click','imta-lbl',onLabel(false));
      for(const id of ['imta2-lbl','imta3-lbl','ofm-city','ofm-other']) GE().events.onLayer('click',id,onLabel(false));
      GEO_LBL.forEach(id=>{ try{ GE().events.onLayer('click',id,onGeoLabel()); }catch(_){} });
      ALL_LBL.filter(id=>!placeReaders.has(id)).forEach(id=>{ GE().events.onLayer('mouseenter',id,()=>{ GE().render.canvas().style.cursor='pointer'; }); GE().events.onLayer('mouseleave',id,()=>{ GE().render.canvas().style.cursor=''; }); });
      /* clicking the map away from any label clears the highlight */
      /* (#R210) …and the padded fallback runs in the SAME microtask defer as the per-layer path.
         Checking `clickClaimed` synchronously here would be a coin-flip on listener registration
         order: js/data-layers.js registers the aircraft click handler when the layer is switched
         on, which is usually AFTER this one. Deferring makes the order irrelevant. */
      GE().events.on('click',(e)=>{ _deferLabel(e,()=>{ try{
        const ls=ALL_LBL.filter(id=>GE().layers.get(id)); if(!ls.length) return;
        /* (#R207) the padded fallback below is a SECOND way into the same popup, so it needs the same
           rule — a tap that landed on a marker must not open the nearest place name instead. */
        if(_ownedByOther(e.point)){ clearHL(); return; }
        const hit=GE().coords.queryRenderedFeatures(e.point,{layers:ls});
        if(hit.length) return;   /* exact glyph hit → the per-layer onLabel handler already opened the popup */
        /* (#R23) PADDED hit-box: a finger tap almost never lands on the exact label glyph, so the popup
           "モバイル版では出ない". Re-query a small box around the tap (bigger on touch) and open the nearest
           label's popup. Skipped while a measurement/draw tool owns the gesture. */
        if(typeof HOST.toolMode==='undefined' || !HOST.toolMode){
          /* ⚠ (#R671) THIS ONE IS NEITHER A WIDTH NOR A DEVICE QUESTION — IT IS A POINTER QUESTION.
             How much slop a tap needs is decided by what is doing the tapping: a fingertip covers
             about 15 px of map, a mouse cursor about 6. `isMobile()` is a `(max-width:768px)` media
             query, so an iPhone held sideways (844 px) was answered «mouse» and got the 6 px box —
             on the device where the finger is the ONLY pointer, which is why labels became hard to
             hit in landscape. `_imTouchPrimary()` (js/app-body.js:166) is the predicate that asks
             the pointer, and it is also right about the case width and device both get wrong: a
             touchscreen laptop, where the primary pointer really is a mouse.
             ⚠ IT IS A COST TOO, WHICH IS WHY THIS ROUND FOUND IT: the query box is 31²=961 px²
             against 13²=169, so the wrong answer also makes every one of these tests 5.7× cheaper
             than it should be and the reader pays for it in missed taps rather than in frames. */
          const pad=((typeof window._imTouchPrimary==='function'?window._imTouchPrimary():(typeof isMobile==='function'&&isMobile()))?15:6);
          const near=GE().coords.queryRenderedFeatures([[e.point.x-pad,e.point.y-pad],[e.point.x+pad,e.point.y+pad]],{layers:ls});
          if(near.length){ if(readPlace(near[0],e)) return; const lid=(near[0].layer&&near[0].layer.id)||''; const p=near[0].properties||{}; const geoLbl=GEO_LBL.includes(lid);
            const gl=(({jp:'jp',de:'de',ru:'ru',es:'es'})[HOST.lang])||'en';
            const nm=(lid==='geo-sea')?(p[gl]||p.en||''):(p.name||p['name:en']||p.name_en||p['name_en']||'');
            /* (#R252) the padded tap is the same click, so it gets the same two-name heading */
            const ttl=(lid==='geo-sea')?nm:_bothNames(p,nm,near[0]);
            const peg=_eraGeom(near[0]);   /* (#R564) the padded tap is the same click, so it gets the same era polygon */
            if(nm){ showPopup(labelAnchor(near[0],e),nm,lid==='ofm-country',geoLbl?{noOutline:true,noAreaTools:true,title:ttl,props:(lid==='geo-sea')?null:p}:(peg?{title:ttl,geojson:peg.geo,refine:peg.refine,sub:peg.sub,props:p}:{title:ttl,props:p}));
              if(lid==='ofm-river') highlightRiver(p,e.lngLat);   /* (#R210) the padded tap is the same click */
              return; } }
        }
        clearHL();
      }catch(_){} }); });
    }
    function tryWire(n){ if(GE().layers.has('ofm-country')){ wire(); return; } if((n||0)<300) setTimeout(()=>tryWire((n||0)+1),200); }
    if(_imCanDraw()) tryWire(0); else GE().events.on('load',()=>tryWire(0));
    /* (#R101) RE-ARM the label-click wiring on every style/source update. The old bounded 12 s retry could give up
       before the (sometimes slow) OpenFreeMap label layers finished loading — and because BOTH the per-layer
       handlers AND the padded-hit fallback live inside wire(), that left place-name labels completely UNCLICKABLE
       in the present (and past). styledata fires whenever the ofm source settles / after a basemap swap, so wire()
       now binds the moment ofm-country exists, however late. Also re-creates the highlight layers after a swap. */
    GE().events.on('styledata',()=>{ if(!wired){ try{ tryWire(0); }catch(_){} } setTimeout(()=>{ try{ ensureHL(); }catch(_){} }, 120); });
    /* (#R94m) EXACT same reaction for historical labels: reuse this place popup (Copy/Wikipedia/AI brief/Isolate
       + blue outline). `geojson` lets the caller outline the era polygon (an empire, not just one modern country). */
    window._imPlacePopup=(lngLat,name,isCountry,opts)=>{ try{ showPopup(lngLat,name,isCountry,opts); }catch(_){} };
  })();
}

export function geojsonUpload(HOST){
 const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  /* stable closure values (never reassigned) — rebound under their original names so the moved body stays verbatim */
  const imToast=HOST.imToast;
  (function(){
    if(!GE().hasRenderer()) return;
    let seq=0; const items=[]; let listEl=null;
    const PALETTE=['#ff9500','#34c759','#5856d6','#ff2d55','#00b8d4','#ffcc00','#af52de','#0a84ff'];
    const jp=()=>HOST.lang==='jp';
    const toast=(m)=>{ try{ imToast(m); }catch(_){} };
    /* ⚠ (#R576) NO `accept`, DELIBERATELY — the same decision js/atlas-console.js made in #R158.
       An accept list is a list of extensions, and js/geo-import.js decides what a file is by
       reading it. Filtering the picker by name would hide from the reader exactly the files the
       decoders can now read (a .txt that is a CSV, a .xml that is a GPX, a name with no suffix). */
    const fileInput=document.createElement('input'); fileInput.type='file'; fileInput.multiple=true; fileInput.style.display='none';
    /* named by the key of the button that opens it (#btn-upload-geojson), and re-titled with it by updateI18n */
    try{ fileInput.setAttribute('data-i18n-aria','importGeoFile'); fileInput.setAttribute('aria-label',HOST.t('importGeoFile')); }catch(_){}
    document.body.appendChild(fileInput);
    /* (#R576) the four shapes this function used to normalise now live in js/geo-import.js's
       GeoJSON decoder, alongside the other formats, so every path gets the same coordinate repair. */
    function fit(fc){ try{ if(typeof turf!=='undefined'){ const bb=turf.bbox(fc); if(bb.every(isFinite) && bb[0]>=-180 && bb[2]<=180) GE().camera.fitBounds([[bb[0],bb[1]],[bb[2],bb[3]]],{padding:60,duration:900,maxZoom:12}); } }catch(_){} }
    /* ══ (#R738) 属性値による着色 — THE THREE LAYERS ARE NAMED FROM ONE TABLE ═══════════════════
       An import becomes three layers, and their suffixes used to be spelled out twice (created in
       addFC, removed in removeItem). Colouring adds a third reader, and a colouring that reached the
       fill but not the line is exactly the half-done state this round exists to forbid — so the
       suffix AND the paint property that carries a colour are declared once and all three walk it. */
    const PARTS=[{sfx:'-fill',paint:'fill-color'},{sfx:'-line',paint:'line-color'},{sfx:'-pt',paint:'circle-color'}];
    const POINT_RADIUS=5, POINT_STROKE=1.4;
    /* ⚠ THESE TWO GREYS ARE NOT CLASSES. 「その他」 is a fold of real values, 「値なし」 is the absence
       of one, and neither may be read as a step of the ramp — so both come from the iOS system greys
       (systemGray / systemGray4), of which PALETTE contains none. Missing is the LIGHTER of the two on
       purpose: a missing cell painted in the darkest — or the first — class colour tells the reader
       the feature HAS a value, which is the one thing that is certainly untrue about it. */
    const OTHER_COL='#8e8e93', MISSING_COL='#c7c7cc';
    /* ⚠ HOW MANY CLASSES — THE NUMBER IS PALETTE.length, AND IT IS NOT A TASTE.
       OBSERVATION: the app ships exactly one set of distinguishable layer colours, the 8 above.
       Two classes drawn in the same colour are not two classes, so 8 is where a classification stops
       being one. A graduated ramp is generated rather than taken from PALETTE, but it is bounded by
       the same number for the same reason — the legend has to name one colour per class, and the app
       has no measured claim about how many lightness steps a reader can order beyond the set it
       already ships. EXPIRES when the app gains a runtime perceptual measure (tests/helpers/
       colour-difference.js is a test-only helper today); then the bound is measured, not borrowed.
       ⚠ THE REMAINDER IS NOT DROPPED. Categories past the cap are folded into 「その他」 and the fold
       states how many values and how many features it swallowed (legendRows below). */
    const MAX_CLASSES=PALETTE.length;
    /* A single-hue ordered ramp: the layer's OWN colour mixed toward white. Hue is held constant so
       the steps can only be read in one order (a cycling palette on ordered data invites the reader
       to see groups where there is a scale), and the darkest step is the colour the layer already
       had, so a reader who switches a layer to graduated still recognises which layer it is. */
    function tint(hex,t){ const m=/^#([0-9a-f]{6})$/i.exec(String(hex||'')); if(!m) return String(hex||OTHER_COL);
      const v=parseInt(m[1],16), f=(c)=>Math.max(0,Math.min(255,Math.round(255+(c-255)*t)));
      return '#'+[f((v>>16)&255),f((v>>8)&255),f(v&255)].map(c=>c.toString(16).padStart(2,'0')).join(''); }
    function ramp(col,k){ const out=[]; for(let i=0;i<k;i++) out.push(tint(col, k<2?1:0.22+(1-0.22)*(i/(k-1)))); return out; }
    /* ══ THE CLASSIFIER ════════════════════════════════════════════════════════════════════════
       ⚠ PURE, AND ITS RULES ARE HANDED TO IT. It reads no DOM, no renderer and no language, and the
       three judgements it needs about VALUES — is this cell empty, is this cell a number, is this
       column numeric — are passed in rather than re-implemented here. That is the same rule
       docs/GIS-CORE.md §1.1 states for js/gis-ops.js: a second spelling of 「これは数か」 here would
       produce a column the panel can compare and the map cannot (「01100」 is the measured case).
       It is exposed on window.GeoJSONUpload so the panel and the tests call the SHIPPED function
       rather than a copy — a classifier only reachable through a DOM closure is one nothing can
       measure, which is how #R575's arithmetic went untested inside a closure.
       Returns {ok:true,legend} or {ok:false,why,detail}: refusals are CODES, sentences live in
       styleReason() below (docs/GIS-CORE.md §2.2 — the same split js/geo-import.js uses). */
    /* ══ SHARED SCALES — 「同じカテゴリ = 同じ色」「同じ濃さ = 同じ値」を地図をまたいで保つ ═══════════════════
       classify は 1 つの地図の値だけから色を決める。出現頻度順に色を割り当てる（上）ので、年代を切り替えて
       比較する 2 枚の地図で [A,A,B] と [B,B,A] が来ると A の色が反転する（実測）。比較する地図が同じ
       spec.compare（文字列）を持つとき、その鍵の尺度を共有する: カテゴリは最初に見た順に 1 度だけ色を
       受け取り以後変わらない／数値は最初の地図の階級境界と基調色を以後の地図が引き継ぐ。
       鍵を持たない呼び出しの挙動は従来どおり（1 枚の地図の中で閉じる）。尺度は会話の間だけ生きる。 */
    const SCALES=new Map();
    function scaleOf(key){ const k=String(key==null?'':key).trim(); if(!k) return null;
      let sc=SCALES.get(k); if(!sc){ sc={cats:[],cuts:null,base:null}; SCALES.set(k,sc); } return sc; }
    function classify(values,spec,rules,sourceLegend=false){
      const R=rules||(function(){ try{ return window.IntMapData; }catch(_){ return null; } })();
      if(!R||typeof R.isEmpty!=='function'||typeof R.typeColumn!=='function'||typeof R.asNumber!=='function') return {ok:false,why:'data-unavailable'};
      const field=(spec&&spec.field)?String(spec.field):'';
      if(!field) return {ok:false,why:'no-field'};
      const vals=Array.isArray(values)?values:[];
      const mode=(spec&&spec.mode)||'categorical';
      /* 欠損の集合は先に取り、その綴りも覚える。表現式は文字列で照合するので、空白だけのセルが
         凡例では欠損・地図では 1 つの分類、という離れ方をここで閉じる。'' は常に入れる——
         属性そのものが無い地物に対して MapLibre の ['to-string',['get',f]] が返すのがそれ。 */
      const missKeys=new Set(['']); let missing=0; const present=[];
      for(const v of vals){ if(R.isEmpty(v)){ missing++; if(typeof v==='string') missKeys.add(v); } else present.push(v); }
      if(!present.length && !spec.classes) return {ok:false,why:'field-empty',detail:{field,total:vals.length,missing}};
      const base=(spec&&spec.color)||PALETTE[0];
      const legend={field,mode,method:null,classes:[],other:null,
        missing:{color:MISSING_COL,count:missing,keys:Array.from(missKeys)},collapsed:0,total:vals.length};
      if(mode==='categorical'){
        const counts=new Map();
        for(const v of present){ const k=String(v); counts.set(k,(counts.get(k)||0)+1); }
        if(spec.classes!=null){
          const known=new Set();
          if(!Array.isArray(spec.classes)||!spec.classes.length) return {ok:false,why:'invalid-classes',detail:{field}};
          for(const c of spec.classes){
            const id=(typeof c?.id==='string'||Number.isFinite(c?.id))?String(c.id):'';
            const color=/^#[0-9a-f]{6}$/i.test(c?.color||'')?c.color:sourceLegend&&c?.color==null?MISSING_COL:null;
            if(!id.trim()||known.has(id)||typeof c.label!=='string'||!c.label.trim()||!color) return {ok:false,why:'invalid-classes',detail:{field,id}};
            known.add(id);
            legend.classes.push({id,keys:[id],label:c.label,color,count:counts.get(id)||0});
          }
          const other=[...counts].filter(([id])=>!known.has(id));
          if(other.length) legend.other={color:OTHER_COL,distinct:other.length,count:other.reduce((sum,[,n])=>sum+n,0)};
          legend.method='declared';
          return {ok:true,legend};
        }
        let keys;
        if(Array.isArray(spec.values)&&spec.values.length) keys=spec.values.map(String).filter(k=>counts.has(k));
        else keys=Array.from(counts.keys()).sort((a,b)=>(counts.get(b)-counts.get(a))||(a<b?-1:a>b?1:0));
        const cap=keys.length>MAX_CLASSES?MAX_CLASSES-1:MAX_CLASSES;   /* one slot kept for 「その他」 */
        const shown=keys.slice(0,cap), folded=keys.slice(cap);
        /* spec.values は読者が選んだ並びだが、その値が 1 つもこのデータに無いことはある——
           そのとき「全部その他」の地図を描くのではなく、着色できないと述べる。 */
        if(!shown.length) return {ok:false,why:'field-empty',detail:{field,total:vals.length,missing}};
        const sc=scaleOf(spec&&spec.compare);
        if(sc){
          /* 色の位置は尺度の中の登録順。その他の枠 1 つを常に残す（尺度は後から増える） */
          keys.forEach(k=>{ if(!sc.cats.includes(k)&&sc.cats.length<MAX_CLASSES-1) sc.cats.push(k); });
          const reg=keys.filter(k=>sc.cats.includes(k)).sort((a,b)=>sc.cats.indexOf(a)-sc.cats.indexOf(b));
          const rest=keys.filter(k=>!sc.cats.includes(k));
          if(!reg.length) return {ok:false,why:'field-empty',detail:{field,total:vals.length,missing}};
          legend.classes=reg.map(k=>({keys:[k],label:k,color:PALETTE[sc.cats.indexOf(k)],count:counts.get(k)}));
          if(rest.length) legend.other={color:OTHER_COL,distinct:rest.length,count:rest.reduce((n,k)=>n+counts.get(k),0)};
          legend.compare=String(spec.compare);
          return {ok:true,legend};
        }
        legend.classes=shown.map((k,i)=>({keys:[k],label:k,color:PALETTE[i%PALETTE.length],count:counts.get(k)}));
        if(folded.length) legend.other={color:OTHER_COL,distinct:folded.length,count:folded.reduce((s,k)=>s+counts.get(k),0)};
        return {ok:true,legend};
      }
      if(mode==='graduated'){
        /* ⚠ 数値かどうかは列の型づけ 1 か所に訊く。ここで parseFloat を書くと「12 km」が 12 になり、
           先頭ゼロのコード列が尺度を持ったふりを始める（docs/GIS-CORE.md §1.1）。 */
        const col=R.typeColumn(field,vals);
        if(!col||col.type!=='number') return {ok:false,why:'field-not-numeric',detail:{field,type:col&&col.type||null,padded:(col&&col.padded)||0}};
        const nums=[]; for(const v of present){ const n=R.asNumber(v); if(n!=null) nums.push(n); }
        if(!nums.length) return {ok:false,why:'field-empty',detail:{field,total:vals.length,missing}};
        nums.sort((a,b)=>a-b);
        const method=(spec.method==='equal')?'equal':'quantile';
        const want=Math.max(2,Math.min(MAX_CLASSES,Math.round(Number(spec.classes)||5)));
        const lo=nums[0], hi=nums[nums.length-1];
        const raw=[];
        if(method==='equal'){ for(let i=1;i<want;i++) raw.push(lo+(hi-lo)*(i/want)); }
        else { for(let i=1;i<want;i++){ const p=(i/want)*(nums.length-1), f=Math.floor(p), fr=p-f;
          raw.push(nums[f]+((nums[Math.min(f+1,nums.length-1)]-nums[f])*fr)); } }
        /* ⚠ 潰れた区分は黙って消さない。分位は同値が多いと同じ切れ目を何度も返す——そこで区分を
           減らすのは正しいが、減ったことを述べないと「5 段で塗った」という嘘が凡例に残る。 */
        const sh=scaleOf(spec&&spec.compare);
        const given=(Array.isArray(spec&&spec.cuts)?spec.cuts.map(Number).filter(Number.isFinite).sort((a,b)=>a-b):null);
        const fixed=given&&given.length?given:(sh&&sh.cuts?sh.cuts:null);
        const cuts=[]; for(const c of (fixed||raw)){ if(fixed||(c>lo&&(!cuts.length||c>cuts[cuts.length-1]))) cuts.push(c); }
        legend.method=fixed?'shared':method; legend.collapsed=fixed?0:want-(cuts.length+1);
        const rampBase=(sh&&sh.base)||base;
        if(sh&&!sh.cuts){ sh.cuts=cuts.slice(); sh.base=base; }
        if(sh) legend.compare=String(spec.compare);
        const cols=ramp(rampBase,cuts.length+1);
        legend.classes=cols.map((c,i)=>({color:c,count:0,from:i===0?Math.min(lo,cuts.length?cuts[0]:lo):cuts[i-1],to:i===cuts.length?Math.max(hi,cuts.length?cuts[cuts.length-1]:hi):cuts[i]}));
        legend.cuts=cuts.slice();
        for(const n of nums){ let i=0; while(i<cuts.length&&n>=cuts[i]) i++; legend.classes[i].count++; }
        return {ok:true,legend};
      }
      return {ok:false,why:'mode-unknown',detail:{mode}};
    }
    /* ══ 地図の式は凡例と同じ 1 つの snapshot から作る（#R650 の教訓）═══════════════════════════
       描くものと説明するものを別々に計算すると、必ず離れる。だから paintExpr が読むのは classify が
       返した legend だけで、値にも spec にも触らない。
       ⚠ `to-number` の扱い: 数値の梯子に入るのは、列の型づけが number と答えた列の、欠損でないセル
       だけである（欠損は先に ['in'] で分岐して抜ける）。だから to-number が判定を下す機会は無く、
       「MapLibre は 01100 を数と読み、IntMapData は読まない」という食い違いはここに到達しない。
       第 2 引数の 0 は到達不能な既定値で、式に既定が要るから置いてある。 */
    function paintExpr(lg){
      if(!lg||!lg.classes.length) return null;
      const key=['to-string',['get',lg.field]], miss=['in',key,['literal',lg.missing.keys]];
      if(lg.mode==='graduated'){
        const step=['step',['to-number',['get',lg.field],0],lg.classes[0].color];
        (lg.cuts||[]).forEach((c,i)=>{ step.push(c,lg.classes[i+1].color); });
        return ['case',miss,lg.missing.color,step];
      }
      const m=['match',key,lg.missing.keys,lg.missing.color];
      lg.classes.forEach(c=>{ m.push(c.keys.length===1?c.keys[0]:c.keys,c.color); });
      m.push(lg.other?lg.other.color:lg.missing.color);
      return m;
    }
    /* Repaint all three layers from one value — the item's own colour when nothing is classified,
       the expression otherwise. ⚠ Returns how many layers actually took it: a legend that claims a
       colouring the renderer refused is the reverse of this round's point, so style() rolls back
       when this returns 0, and every individual failure is named to the console. */
    function applyStyle(it){
      const v=it.legend?paintExpr(it.legend):it.col; let n=0;
      PARTS.forEach(p=>{ const id=it.sid+p.sfx;
        try{ if(GE().layers.has(id)){ GE().layers.setPaint(id,p.paint,v); n++; } }
        catch(e){ try{ console.warn('[upload] could not paint '+id,e); }catch(_){} } });
      return n;
    }
    function find(ref){ if(ref==null) return null; const s=String(ref);
      return items.find(it=>it.datasetId&&String(it.datasetId)===s)||items.find(it=>String(it.n)===s)||null; }
    /* The dataset id the file became, bound to the drawn layer AFTER the fact — addFC runs first
       (the reader sees the shapes immediately) and the registry answers later, so the binding needs a
       door of its own. ⚠ By id, never by title: two files with the same name are two datasets. */
    function link(n,datasetId){ const it=items.find(x=>x.n===n); if(it) it.datasetId=datasetId||null; return !!it; }
    /* One typing rule for the whole app, fetched on demand: a reader who asks to colour by a column
       has, by that act, asked for the data layer — so gisCore is loaded rather than refused, and the
       refusal is kept for the session where it genuinely does not arrive. */
    async function dataRules(){
      try{ if(window.IntMapData) return window.IntMapData;
        const ok=window.IntMapLazy?await window.IntMapLazy.need('gisCore'):false;
        if(ok&&window.IntMapData) return window.IntMapData;
        try{ console.warn('[upload] gisCore did not arrive; attribute colouring is unavailable'); }catch(_){}
        return null;
      }catch(e){ try{ console.warn('[upload] gisCore failed to load',e); }catch(_){} return null; }
    }
    /* window.GeoJSONUpload.style(ref, spec) — ref is the import number or the dataset id.
         null                                       → back to the single colour
         {field, mode:'categorical', values?}       → one colour per value
         {field, mode:'graduated', method, classes} → a numeric ladder ('quantile' | 'equal')  */
    async function style(ref,spec){
      const it=find(ref); if(!it) return {ok:false,why:'no-such-layer',detail:{ref:String(ref)}};
      /* ⚠ (#R749) A GRID HAS NO ATTRIBUTE TABLE TO COLOUR BY. Falling through would have answered
         'no-features' — true of the item and false about the reason — and clearing the legend would
         have wiped the one the picture is painted from. */
      if(it.kind==='raster') return {ok:false,why:'raster-not-attribute-coloured',detail:{ref:String(ref)}};
      it.styleRead?.abort();
      if(spec==null){ it.spec=null; it.legend=null; applyStyle(it); renderList(); return {ok:true,legend:null}; }
      const read=it.viewport ? (it.styleRead=new AbortController()) : null;
      const R=await dataRules(); if(!R) return {ok:false,why:'data-unavailable'};
      if(!items.includes(it)||read?.signal.aborted) return {ok:false,why:'cancelled'};
      const feats=(it.fc&&Array.isArray(it.fc.features))?it.fc.features:null;
      if(!feats) return {ok:false,why:'no-features',detail:{ref:String(ref)}};
      let values;
      try { values=read ? await it.viewport.mapValues(spec.field,true,read.signal) : feats.map(f=>f?.properties?.[spec.field]); }
      catch(e){ return {ok:false,why:read?.signal.aborted?'cancelled':e.why||'data-unavailable'}; }
      if(!items.includes(it)||read?.signal.aborted) return {ok:false,why:'cancelled'};
      const c=classify(values,Object.assign({},spec,{color:it.col}),R);
      if(!c.ok) return c;
      it.spec=Object.assign({},spec); it.legend=c.legend;
      if(!applyStyle(it)){ it.spec=null; it.legend=null; applyStyle(it); renderList(); return {ok:false,why:'paint-failed'}; }
      renderList(); return {ok:true,legend:c.legend};
    }
    function styleOf(ref){ const it=find(ref); return it?{spec:it.spec||null,legend:it.legend||null}:null; }
    /* The sentences for every code style() and classify() can return. Here, not inside them, for the
       reason js/geo-import.js gives: a classifier has no business knowing what UI it is in. */
    function styleReason(why){
      if(why==='no-such-layer') return IntMapLang.t(HOST.lang,"That imported layer is no longer on the map","その取り込みレイヤーは地図にありません");
      if(why==='data-unavailable') return IntMapLang.t(HOST.lang,"The analysis module did not load, so this column cannot be read","分析モジュールを読み込めなかったため、この列を読めません");
      if(why==='field-not-numeric') return IntMapLang.t(HOST.lang,"Graduated colours need a column whose every value is a number","段階着色には、すべての値が数値である列が必要です");
      if(why==='field-empty') return IntMapLang.t(HOST.lang,"This column has no values to colour by","この列には着色に使える値がありません");
      if(why==='no-field') return IntMapLang.t(HOST.lang,"No column was chosen","列が選ばれていません");
      if(why==='no-features') return IntMapLang.t(HOST.lang,"This layer holds no features to colour","このレイヤーには着色できる地物がありません");
      if(why==='paint-failed') return IntMapLang.t(HOST.lang,"The map could not apply this colouring","この着色を地図に適用できませんでした");
      if(why==='invalid-classes') return IntMapLang.t(HOST.lang,"Give each class a unique ID, a label and a hex colour","区分ごとに固有のID、名前、16進数の色を指定してください");
      if(why==='mode-unknown') return IntMapLang.t(HOST.lang,"Unknown colouring mode","不明な着色方式です");
      return IntMapLang.t(HOST.lang,"This column could not be coloured","この列で着色できませんでした");
    }
    /* (#R576) `r` is js/geo-import.js's report. Optional: window.GeoJSONUpload.add(fc,name) is
       called by other code with a FeatureCollection it built itself, and that still works.
       (#R738) `opts.datasetId` is optional too, and the return value is new — {n,sid} is how the
       caller binds the registration that happens after this. Both are additive: js/gis-core.js's
       draw() calls add(fc,title) with two arguments and behaves exactly as before. */
    /* ══ (#R749) 数値ラスターを地図に出す — A GRID IS NOT A FeatureCollection ═══════════════════
       The GIS core could compute grids since #R735 — a difference, a masked extract, a layer baked
       into a grid — and then had nowhere to put them: js/gis-core.js draw() answered
       'draw-needs-features' for every one of them, and js/gis-panel.js printed that sentence to a
       reader holding a result they could not look at. A raster op could be RUN but not SEEN, which
       makes it the end of a chain rather than a step in one.

       ⚠ THIS BORROWS THE ENGINE'S DYNAMIC IMAGE; IT DOES NOT ADD A SECOND ONE. GE().layers
       .addDynamicImage is the canvas-source primitive js/tsunami.js and js/night-side.js already
       draw through, and BOTH renderers implement it (js/geo-engine.js, js/cesium-engine.js). A
       fresh addSource here would be a third spelling of 「画素を地図に置く」 and would work on one
       renderer only — the exact shape #R739 measured when draw() reported ok:true on the Globe.

       ⚠ AND THE ROWS ARE LOOKED UP, NOT STEPPED. A canvas source is placed by four corners and its
       texture is interpolated in MERCATOR Y, so a grid sampled at equal steps of LATITUDE lands in
       the wrong place — measured at 895 km on the #R193 tsunami box. imageRowLatitudes() is the
       engine answering 「row r is at what latitude?」, and it is the reason this paints correctly
       under the globe projection as well as the flat map. Columns need no such call: Mercator X is
       linear in longitude. */

    /* ⚠ HOW BIG THE PAINTED IMAGE MAY BE, AND WHY IT IS NOT A TASTE.
       OBSERVATION: the canvas is uploaded to the renderer as a single GL texture, and WebGL 2
       guarantees MAX_TEXTURE_SIZE of at least 2048 — that is the floor every device this app runs on
       is required to clear, not a number measured on one machine.
       EXPIRES: when the engine contract publishes the renderer's own MAX_TEXTURE_SIZE, ask it
       instead of assuming the floor.
       正本: this line. A grid wider or taller than this is drawn RESAMPLED, and addRaster() says so
       in drawnAt rather than letting the reader believe they are looking at every pixel. */
    const RASTER_MAX_PX=2048;

    /* ══ the raster legend — one snapshot, read by the map AND by the list (#R650 の教訓) ══════
       Takes ONE entry of IntMapGisRaster.describeBands(), which walks the band and reports what is
       actually in it. ⚠ It is not given the raw values: min/max measured in two places is how the
       ramp and the legend come to disagree, and describeBands already exists to answer this.
       Returns {ok:true,legend} or {ok:false,why,detail} — refusals are CODES (docs/GIS-CORE.md §2.2). */
    function classifyRaster(stat,spec){
      if(!stat||typeof stat!=='object') return {ok:false,why:'raster-stats-missing'};
      const mode=(spec&&spec.mode)||'continuous';
      const base=(spec&&spec.color)||PALETTE[0];
      const legend={field:(stat.name!=null&&String(stat.name))||'',unit:(stat.unit!=null?String(stat.unit):null),
        mode:mode,method:null,classes:[],other:null,
        missing:{color:MISSING_COL,count:stat.nodataCount||0,keys:[]},collapsed:0,
        total:(stat.count||0)+(stat.nodataCount||0)};
      if(mode==='categorical'){
        /* ⚠ WHICH VALUES ARE THE CLASSES IS NOT GUESSABLE FROM THE NUMBERS. 「整数だから分類」 is
           the inference .agents/rules/no-ad-hoc-hardcoding.md forbids: an elevation band in whole
           metres is integer and is not a classification. So the caller states them, or this refuses. */
        const vals=(spec&&Array.isArray(spec.values))?spec.values.slice(0,MAX_CLASSES):null;
        if(!vals||!vals.length) return {ok:false,why:'raster-categories-not-stated',detail:{band:legend.field}};
        legend.method='unique';
        legend.classes=vals.map((v,i)=>({value:Number(v),label:String(v),color:PALETTE[i%PALETTE.length],count:0}));
        return {ok:true,legend};
      }
      if(mode!=='continuous') return {ok:false,why:'raster-mode-unknown',detail:{mode:String(mode)}};
      // One valid value has one swatch. A fully missing band has no swatches.
      if(stat.count===0||stat.min==null||stat.max==null) return {ok:false,why:'raster-band-empty',detail:{band:legend.field,nodata:stat.nodataCount||0}};
      if(stat.max===stat.min){
        legend.method='constant';
        legend.min=legend.max=stat.min;
        legend.classes=[{value:stat.min,from:stat.min,to:stat.min,color:base,count:0}];
        return {ok:true,legend};
      }
      const want=Math.max(2,Math.min(MAX_CLASSES,Math.round(Number(spec&&spec.classes)||MAX_CLASSES)));
      /* ⚠ EQUAL INTERVALS, AND THE LEGEND SAYS SO. Quantiles would read better on a skewed band and
         cost a sort of every pixel — 16 million doubles for a 4k grid — and a legend that claimed
         quantiles over a SAMPLE would be a claim nobody measured. The honest ladder is the one whose
         cuts are arithmetic on min and max, and the legend's own method field names it. */
      legend.method='equal';
      const cols=ramp(base,want), cuts=[];
      for(let i=1;i<want;i++) cuts.push(stat.min+(stat.max-stat.min)*(i/want));
      legend.cuts=cuts.slice();
      legend.classes=cols.map((c,i)=>({color:c,count:0,from:i===0?stat.min:cuts[i-1],to:i===cuts.length?stat.max:cuts[i]}));
      legend.min=stat.min; legend.max=stat.max;
      return {ok:true,legend};
    }

    /* Which class a value falls in — ONE walk of the legend the map and the list share. */
    function rasterClassOf(lg,v){
      if(lg.mode==='categorical'){ for(let i=0;i<lg.classes.length;i++) if(lg.classes[i].value===v) return i; return -1; }
      let i=0; const cuts=lg.cuts||[]; while(i<cuts.length&&v>=cuts[i]) i++; return i;
    }

    /* The draw callback the engine calls back with a 2-D context (js/geo-engine.js addDynamicImage).
       ⚠ IT COUNTS WHAT IT PAINTS. The legend arrives with zero counts because describeBands reports
       the band and not the picture; a reader looking at a class with no pixels in it has been told
       something untrue about their data, and 「欠損が何画素あったか」 is the number that says whether
       they are looking at a grid or at its holes. */
    function rasterDrawFn(it,coords){
      return function(ctx,W,H){
        const R=window.IntMapGisRaster; if(!R||typeof R.values!=='function') return;
        const V=R.values(it.ds,it.band); if(!V||!V.ok) return;
        const g=it.ds.grid, lg=it.legend;
        const west=g.west, north=g.north, sw=it.ds.width, sh=it.ds.height;
        const east=west+sw*g.pixelLng, south=north-sh*g.pixelLat;
        let rows=null; try{ rows=GE().layers.imageRowLatitudes(coords,H); }catch(_){ rows=null; }
        const img=ctx.createImageData(W,H), px=img.data;
        const rgb=lg?.classes.map(c=>{ const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c.color);
          return m?[parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)]:[128,128,128]; });
        const miss=lg&&(()=>{ const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(lg.missing.color); return m?[parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)]:[199,199,204]; })();
        lg?.classes.forEach(c=>{ c.count=0; });
        let painted=0, absent=0, off=0;
        for(let r=0;r<H;r++){
          /* ⚠ the engine's parameterisation, not a linear walk of latitude (see the header). */
          const lat=rows?rows[r]:(north+(south-north)*(r+0.5)/H);
          const sr=Math.floor((north-lat)/g.pixelLat);
          for(let c=0;c<W;c++){
            const lon=west+(east-west)*(c+0.5)/W;
            const sc=Math.floor((lon-west)/g.pixelLng);
            const o=(r*W+c)*4;
            if(!(sr>=0&&sr<sh&&sc>=0&&sc<sw)){ px[o+3]=0; off++; continue; }
            const v=V.values[sr*sw+sc];
            if(it.sourceImage){
              // RGBA32 comes from the source image; NaN leaves the canvas clear.
              if(R.missing(v,V.nodata)||!(v&255)) continue;
              px[o]=v>>>24; px[o+1]=(v>>>16)&255; px[o+2]=(v>>>8)&255; px[o+3]=v&255;
              painted++;
              continue;
            }
            if(R.missing(v,V.nodata)){ px[o]=miss[0]; px[o+1]=miss[1]; px[o+2]=miss[2]; px[o+3]=110; absent++; continue; }
            const k=rasterClassOf(lg,v);
            if(k<0||k>=rgb.length){ px[o+3]=0; off++; continue; }
            px[o]=rgb[k][0]; px[o+1]=rgb[k][1]; px[o+2]=rgb[k][2]; px[o+3]=255;
            lg.classes[k].count++; painted++;
          }
        }
        ctx.putImageData(img,0,0);
        if(it.sourceImage){ it.painted=painted; return; }
        /* The picture is now a measured thing, and the row beside it has to say the same numbers. */
        lg.missing.count=absent; lg.painted=painted; lg.outside=off;
        if(!it.detail) try{ renderList(); }catch(_){}
      };
    }

    function attachRasterDetail(it){
      const engine=GE(), detailId=it.sid+'-detail';
      const g=it.ds.grid, sw=it.ds.width, sh=it.ds.height;
      let pending=null, key=null, attached=false;
      function clear(){
        if(attached) engine.layers.removeDynamicImage(detailId);
        if(attached) engine.layers.setDynamicImageOpacity(it.sid,it.alpha);
        attached=false; key=null;
      }
      async function refresh(){
        const bounds=engine.camera.getBounds?.();
        if(!bounds) return;
        let west=bounds.getWest(), east=bounds.getEast();
        if(east<west) east+=360;
        const mid=g.west+sw*g.pixelLng/2;
        const shift=Math.round((mid-(west+east)/2)/360)*360;
        west+=shift; east+=shift;
        const x=Math.max(0,Math.floor((west-g.west)/g.pixelLng));
        const y=Math.max(0,Math.floor((g.north-bounds.getNorth())/g.pixelLat));
        const right=Math.min(sw,Math.ceil((east-g.west)/g.pixelLng));
        const bottom=Math.min(sh,Math.ceil((g.north-bounds.getSouth())/g.pixelLat));
        const width=right-x, height=bottom-y;
        const next=[x,y,width,height].join('/');
        if(next===key||next===pending?.key) return;
        pending?.controller.abort();
        pending=null;
        clear();
        if(!(width>0&&height>0&&width<=RASTER_MAX_PX&&height<=RASTER_MAX_PX)) return;
        const controller=new AbortController();
        pending={key:next,controller};
        let values;
        if(it.ds.readRegion){
          const tile=await it.ds.readRegion({band:it.band,x,y,width,height,signal:controller.signal});
          if(tile.ok) values=tile.region.values;
        }else{
          const v=it.ds.read(it.band);
          if(v){
            values=new Float64Array(width*height);
            for(let row=0;row<height;row++) for(let col=0;col<width;col++){
              values[row*width+col]=v[(y+row)*sw+x+col];
            }
          }
        }
        if(controller.signal.aborted) return;
        pending=null;
        if(!values) { clear(); return; }
        const west0=g.west+x*g.pixelLng, north=g.north-y*g.pixelLat;
        const east0=west0+width*g.pixelLng, south=north-height*g.pixelLat;
        const coords=[[west0,north],[east0,north],[east0,south],[west0,south]];
        const crop={...it.ds,width,height,grid:{...g,west:west0,north},read:()=>values};
        const legend=it.legend&&{...it.legend,missing:{...it.legend.missing},classes:it.legend.classes.map(c=>({...c}))};
        const draw=rasterDrawFn({...it,ds:crop,legend,detail:true},coords);
        attached=engine.layers.addDynamicImage(detailId,{width,height,coordinates:coords,opacity:it.alpha,smooth:false,draw},it.sid+'-lyr');
        if(!attached) { clear(); return; }
        engine.layers.setDynamicImageCoords(detailId,coords);
        engine.layers.touchDynamicImage(detailId);
        engine.layers.setDynamicImageOpacity(it.sid,0);
        key=next;
      }
      const update=()=>{refresh().catch(()=>{pending=null; clear();});};
      engine.events?.on('moveend',update);
      it.refreshDetail=update;
      it.disposeDetail=()=>{
        pending?.controller.abort();
        pending=null;
        engine.events?.off('moveend',update);
        clear();
      };
    }

    /* window.GeoJSONUpload.addRaster(ds, name, opts) — the raster twin of addFC.
         ds    a registry record with kind:'raster' (js/gis-datasets.js)
         opts  {datasetId, band, stats, spec, sourceImage} — sourceImage draws the original RGBA colours
       Returns {n,sid,legend,drawnAt} or null. ⚠ NULL IS AN ANSWER SOMEBODY MEASURED, exactly as in
       addFC: the engine reports whether the image went on, and this reports what the engine said. */
    function addRaster(ds,name,opts){
      if(!GE().render.available()) return null;
      const R=window.IntMapGisRaster;
      if(!R||typeof R.values!=='function'||typeof R.missing!=='function') return null;
      if(!ds||ds.kind!=='raster'||!ds.grid||typeof ds.read!=='function') return null;
      const band=Math.max(0,Math.round(Number(opts&&opts.band)||0));
      const sourceImage=opts?.sourceImage===true;
      const stats=(opts&&Array.isArray(opts.stats))?opts.stats:null;
      const stat=stats?stats[band]:null;
      if(!sourceImage&&!stat) return null;
      const n=++seq, sid='ugr-'+n, col=PALETTE[(n-1)%PALETTE.length];
      let legend=null;
      if(!sourceImage){
        const c=classifyRaster(stat,Object.assign({color:col},(opts&&opts.spec)||{}));
        if(!c.ok){ toast(rasterReason(c.why,c.detail)); return null; }
        legend=c.legend;
      }
      const g=ds.grid, west=g.west, north=g.north;
      const east=west+ds.width*g.pixelLng, south=north-ds.height*g.pixelLat;
      if(!(isFinite(west)&&isFinite(east)&&isFinite(north)&&isFinite(south))) return null;
      const coords=[[west,north],[east,north],[east,south],[west,south]];
      const W=Math.max(1,Math.min(ds.width,RASTER_MAX_PX)), H=Math.max(1,Math.min(ds.height,RASTER_MAX_PX));
      const it={n,sid,name,col,fc:null,kind:'raster',ds,band,coords,alpha:sourceImage?0.55:0.85,
        datasetId:(opts&&opts.datasetId)||null,spec:null,legend,sourceImage};
      let on=false;
      try{
        const before=sourceImage?items.flatMap(item=>PARTS.map(part=>item.sid+part.sfx)).find(id=>GE().layers.has(id)):undefined;
        const preview=opts?.preview;
        const image=preview?{...it,ds:{...ds,width:preview.width,height:preview.height,read:()=>preview.values,
          grid:{west,north,pixelLng:(east-west)/preview.width,pixelLat:(north-south)/preview.height}}}:it;
        on=!!GE().layers.addDynamicImage(sid,{width:W,height:H,coordinates:coords,opacity:it.alpha,smooth:false,draw:rasterDrawFn(image,coords)},before);
        if(preview&&sourceImage) it.painted=image.painted;
        if(sourceImage&&on&&!it.painted){ GE().layers.removeDynamicImage(sid); on=false; }
      }catch(_){ on=false; }
      if(!on){ toast(IntMapLang.t(HOST.lang,"This map view cannot draw grids","この地図表示では格子を描けません")); return null; }
      items.push(it); renderList();
      if(W<ds.width||H<ds.height){
        attachRasterDetail(it);
        it.refreshDetail();
      }
      try{ GE().render.claim(sid,'map.object',{clear:()=>removeItem(n)}); }catch(_){}
      if(opts?.fit!==false) try{ GE().camera.fitBounds([[west,south],[east,north]],{padding:60,duration:900,maxZoom:12}); }catch(_){}
      try{ window._imNoteObjects&&window._imNoteObjects(['up_'+n]); }catch(_){}
      const resampled=(W<ds.width||H<ds.height);
      const num=(ds.width*ds.height).toLocaleString(IntMapLang.locale(HOST.lang));
      let msg=(IntMapLang.t(HOST.lang,"Added: ","読み込みました: "))+name+' · '+ds.width+'×'+ds.height+' · '+num;
      /* ⚠ SAY THAT IT WAS RESAMPLED. A reader looking at a 2048-wide picture of a 10,000-wide grid
         is looking at a resampled one, and 「全部見えている」 is the assumption this sentence removes. */
      if(resampled) msg+=' · '+IntMapLang.t(HOST.lang,"drawn resampled","再標本化して描画")+' ('+W+'×'+H+')';
      toast(msg);
      return {n,sid,legend,drawnAt:{width:W,height:H,resampled:resampled,...(sourceImage&&{painted:it.painted,opacity:it.alpha})}};
    }

    /* Why a grid could not be painted, in the reader's language. Same split as reasonText() below:
       the codes are produced where the rule is, the sentences are here. */
    function rasterReason(why,detail){
      if(why==='raster-band-empty') return IntMapLang.t(HOST.lang,"This grid has no values in it — every cell is missing","この格子には値がありません。すべてのセルが欠損です");
      if(why==='raster-categories-not-stated') return IntMapLang.t(HOST.lang,"Say which values are the categories — this reader will not guess them from the numbers","どの値が分類なのかを指定してください。数値からは推測しません");
      if(why==='raster-stats-missing') return IntMapLang.t(HOST.lang,"The grid was not measured, so it cannot be drawn","この格子は測定されていないため描けません");
      if(why==='raster-mode-unknown') return IntMapLang.t(HOST.lang,"That is not a way of colouring a grid","それは格子の着色方法ではありません");
      return IntMapLang.t(HOST.lang,"This grid could not be drawn","この格子を描けませんでした");
    }
    function addViewport(name,opts,attach){
      return attach(name,opts,{engine:GE(),add:addFC,item:n=>items.find(it=>it.n===n),remove:removeItem,renderList,
        padding:Math.ceil(POINT_RADIUS+POINT_STROKE)});
    }

    function addFC(fc,name,r,opts){
      if(!GE().render.available()) return null;
      const n=++seq, sid='ugj-'+n, col=PALETTE[(n-1)%PALETTE.length];
      const legend=opts?.legend||null, paint=legend?paintExpr(legend):col;
      const partitioned=opts?.sourceQuality?.quality?.geometry?.partitioned>0;
      const lineTypes=['in','$type','Polygon','LineString'];
      try{ GE().layers.addSource(sid,{type:'geojson',data:fc}); }catch(e){ toast(IntMapLang.t(HOST.lang,"Failed to add layer","読み込みに失敗しました","Ebene konnte nicht hinzugefügt werden","Не удалось добавить слой","No se pudo añadir la capa")); return null; }
      const before = GE().layers.has('tool-poly')?'tool-poly':undefined;
      /* ⚠ (#R739) THE CATCH USED TO SWALLOW ALL THREE, AND SILENCE IS NOT AN OUTCOME. A renderer that
         accepts the source and refuses every layer leaves a row in the list, a source in the engine
         and NOTHING on the map — and js/gis-core.js's draw() went on answering ok:true about it
         (measured in production on the Globe renderer: draw ok:true, find() false, style()
         'no-such-layer'). Counting what was actually added is what lets the caller be told. */
      const drawn=new Set();
      for(const spec of [
        {id:sid+'-fill',type:'fill',source:sid,filter:['==','$type','Polygon'],paint:{'fill-color':paint,'fill-opacity':0.22,...(partitioned&&{'fill-antialias':false})}},
        {id:sid+'-line',type:'line',source:sid,filter:partitioned?['all',lineTypes,['!has','sourcePartition']]:lineTypes,layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':paint,'line-width':2.2}},
        {id:sid+'-pt',type:'circle',source:sid,filter:['==','$type','Point'],paint:{'circle-radius':POINT_RADIUS,'circle-color':paint,'circle-stroke-color':'#fff','circle-stroke-width':POINT_STROKE}},
      ]){ try{ GE().layers.add(spec,before); if(GE().layers.has(spec.id)) drawn.add(spec.type); }catch(_){} }
      const visible=(geometry,properties)=>{
        const type=geometry?.type?.replace(/^Multi/,'');
        if(type==='GeometryCollection') return geometry.geometries?.some(g=>visible(g,properties));
        if(type==='LineString') return drawn.has('line');
        if(type==='Point') return drawn.has('circle');
        return type==='Polygon'&&(drawn.has('fill')||((!partitioned||!properties?.sourcePartition)&&drawn.has('line')));
      };
      const mapped=fc.features.reduce((n,f)=>n+(visible(f.geometry,f.properties)?1:0),0);
      /* An accepted source or an unrelated layer does not show the requested geometry. */
      if((opts?.viewport ? drawn.size!==PARTS.length : !mapped)||opts?.requiredMapped>mapped){
        for(const kind of PARTS) try{ if(GE().layers.has(sid+kind.sfx)) GE().layers.remove(sid+kind.sfx); }catch(_){}
        try{ if(GE().layers.hasSource(sid)) GE().layers.removeSource(sid); }catch(_){}
        toast(IntMapLang.t(HOST.lang,"This map view cannot draw imported shapes — switch to the flat map","この地図表示では取り込んだ図形を描けません。平面地図に切り替えてください"));
        return null;
      }
      /* ⚠ the SAME FeatureCollection object the renderer holds, not a copy — colouring has to read the
         attributes, and a second copy of a 200,000-feature import would double what the tab costs. */
      items.push({n,sid,name,col,fc,datasetId:(opts&&opts.datasetId)||null,spec:opts?.spec||null,legend,sourceQuality:opts?.sourceQuality,viewport:opts?.viewport}); renderList(); if(opts?.fit!==false) fit(fc);
      /* (atlas-controls-receipts) CLAIMED under the effect key the operations that add it write ('map.object' — geo.shadeAreas, a GIS result): a layer added here is a surface
         the renderer can report, so the turn that added it records it (by source id), and that reply's switch turns exactly this layer off — one upload is not another's. */
      try{ GE().render.claim(sid,'map.object',{ clear:()=>removeItem(n) }); }catch(_){}
      /* ⚠ (#R749) THIS IS THE ONE SUPPLIER THAT CAN HONESTLY SAY 「全部です」. js/gis-sources.js will
         not infer completeness — a renderer holding 400 aircraft looks exactly like a renderer that
         fetched 400 for the current viewport, so it answers 'partial' and names why. An upload is
         different by construction: the whole FeatureCollection the file decoded to is in this source
         and nothing about it is a view. Saying so here is what lets an analysis over it report
         「全件」 instead of 「一部かもしれない」 — and a declare() with no caller would be an export
         that is not a feature. ⚠ Nothing else in the app may copy this line without the same
         argument: an unearned 'all' is worse than an honest 'partial'. */
      try{
        const S=window.IntMapGisSources;
        if(S&&typeof S.declare==='function'&&opts?.viewport){
          S.declare(sid,{extent:opts.viewport.extent,complete:false,viewBound:true,live:false});
        }else if(S&&typeof S.declare==='function'&&typeof turf!=='undefined'){
          const bb=turf.bbox(fc);
          if(bb.every(isFinite)) S.declare(sid,{extent:{w:bb[0],s:bb[1],e:bb[2],n:bb[3]},complete:true,viewBound:false,live:false,asOf:new Date().toISOString()});
        }
      }catch(_){ }
      try{ window._imNoteObjects&&window._imNoteObjects(['up_'+n]); }catch(_){}   /* (#R120) uploads join Atlas's "さっき作ったやつ" deixis */
      /* ⚠ (#R576) THE TOAST NAMES WHAT WAS INFERRED, BECAUSE IT WAS INFERRED. When the reader
         drops a CSV, two of its columns were CHOSEN as the coordinates; if the guess is wrong the
         pins are wrong, and the only way to notice is to be told which columns were used. */
      const num=(r?.stats?.features??fc.features.length).toLocaleString(IntMapLang.locale(HOST.lang));
      let msg=(IntMapLang.t(HOST.lang,"Added: ","読み込みました: ","Hinzugefügt: ","Добавлено: ","Añadido: "))+name;
      if(r&&r.format) msg+=' · '+String(r.format).toUpperCase().replace('-',' ')+' · '+num;
      if(r&&r.stats&&r.stats.lat) msg+=' · '+IntMapLang.t(HOST.lang,"columns","列","Spalten","столбцы","columnas")+': '+r.stats.lat+' / '+r.stats.lon;
      /* a tile archive was read at ONE zoom: say which, because a lower zoom is a generalised drawing, not the source's geometry */
      if(r&&r.format==='pmtiles'&&r.stats&&r.stats.zoom!=null) msg+=' · z'+r.stats.zoom+' · '+IntMapLang.t(HOST.lang,"tiles","タイル")+' '+r.stats.tiles;
      if(r?.stats?.unplaced>0) msg+=' · '+r.stats.mapped+'/'+num+' '+IntMapLang.t(HOST.lang,"mapped","行を地図に表示")+' · '+r.stats.unplaced+' '+IntMapLang.t(HOST.lang,"without location","行は位置不明");
      if(r&&r.stats&&r.stats.dropped>0) msg+=' · '+r.stats.dropped+' '+IntMapLang.t(HOST.lang,"skipped","を除外","übersprungen","пропущено","omitidos");
      toast(msg);
      return {n,sid,legend,mapped};
    }
    function removeItem(n){ const i=items.findIndex(x=>x.n===n); if(i<0) return; const it=items[i];
      /* ⚠ (#R749) A GRID IS NOT THREE LAYERS AND A GeoJSON SOURCE. Removing a raster by the vector
         path left the canvas source and its -lyr on the map with no row to remove them from — a
         layer the reader had deleted and could still see. */
      if(it.kind==='raster'){ try{ it.disposeDetail?.(); GE().layers.removeDynamicImage(it.sid); }catch(_){}; items.splice(i,1); renderList(); return; }
      it.disposeViewport?.();
      it.styleRead?.abort();
      PARTS.forEach(p=>{ const l=it.sid+p.sfx; try{ if(GE().layers.has(l)) GE().layers.remove(l); }catch(_){} });
      try{ if(GE().layers.hasSource(it.sid)) GE().layers.removeSource(it.sid); }catch(_){}
      items.splice(i,1); renderList(); }
    const IntMapSafe=window.IntMapSafe, esc=IntMapSafe.html;
    const nfmt=(v)=>{ try{ return Number(v).toLocaleString(IntMapLang.locale(HOST.lang),{maximumFractionDigits:3}); }catch(_){ return String(v); } };
    /* ══ (#R738) 凡例 — 地図が塗ったのと同じ snapshot を読む ════════════════════════════════════
       ⚠ item.legend is the object paintExpr() was built from. Recomputing the classes here would be
       the #R650 shape: two calculations of one fact, drifting the first time either is edited. */
    function legendRows(lg){
      if(!lg||!lg.classes.length) return '';
      const note=(s)=>`<div style="font-size:10px;padding:1px 0 1px 18px;color:var(--text-muted);">${esc(s)}</div>`;
      const row=(color,label,count)=>`<div style="display:flex;align-items:center;gap:6px;font-size:10px;padding:1px 0 1px 18px;color:var(--text-muted);"><span style="width:9px;height:9px;border-radius:2px;background:${esc(color)};flex:0 0 auto;"></span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(label)}</span><span style="flex:0 0 auto;">${esc(nfmt(count))}</span></div>`;
      const out=[];
      /* ⚠ WHICH METHOD CUT THE CLASSES IS PART OF THE ANSWER. The same column, the same map and the
         same colours say different things under quantile and equal intervals, so the reader is told
         which one they are looking at rather than left to assume. */
      const how=lg.method==='constant'?'':(lg.mode==='graduated'||lg.mode==='continuous')
        ? (lg.method==='equal'?IntMapLang.t(HOST.lang,"equal intervals","等間隔"):IntMapLang.t(HOST.lang,"quantiles","分位"))
        : IntMapLang.t(HOST.lang,"categories","分類");
      /* (#R749) a band carries its UNIT, and a ladder of numbers without one is not readable —
         「500」 is metres, people, or millimetres depending on a fact the legend was dropping. */
      out.push(note(lg.field+(lg.unit?' ('+lg.unit+')':'')+(how?' · '+how:'')));
      lg.classes.forEach(c=>out.push(row(c.color, c.label!=null?c.label:(c.from===c.to?nfmt(c.from):nfmt(c.from)+' – '+nfmt(c.to)), c.count)));
      if(lg.other) out.push(row(lg.other.color, IntMapLang.t(HOST.lang,"Other","その他")+' ('+lg.other.distinct+')', lg.other.count));
      if(lg.missing&&lg.missing.count) out.push(row(lg.missing.color, IntMapLang.t(HOST.lang,"No value","値なし"), lg.missing.count));
      /* 同値が多くて分位が潰れたとき、区分が減ったことを述べる（黙って減らすと凡例が嘘をつく）。 */
      if(lg.collapsed>0) out.push(note(IntMapLang.t(HOST.lang,"Tied values merged classes","同値が多く区分が統合されました")+' (−'+lg.collapsed+')'));
      return out.join('');
    }
    function sourceQuality(it){
      const sourceLabel=IntMapLang.pick(()=>HOST.lang);
      const details=(title,body)=>'<details style="font-size:10px;padding-left:18px;overflow-wrap:anywhere"><summary>'+esc(title)+'</summary>'+body+'</details>';
      const link=(url,title)=>{
        const href=IntMapSafe.url(url||'');
        return href?'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(title)+'</a>':esc(title);
      };
      const p=it.sourceQuality||window.IntMapData?.get?.(it.datasetId)?.provenance;
      const version=it.viewport?esc(sourceLabel('Dataset version','データセット版')+' · '+it.viewport.version):null;
      if(p?.kind==='import'&&(p.url||p.gtfs)){
        const g=p.gtfs, url=p.sourceUrl||p.url, licence=g?.shapeRights?.licence||p.licence;
        const rows=[];
        if(url) rows.push(link(url,g?.source?.publisher||sourceLabel('Publisher data','提供元データ')));
        if(p.url&&p.url!==url) rows.push(link(p.url,sourceLabel('Source file','元ファイル')));
        if(licence) rows.push(esc(sourceLabel('Licence','ライセンス')+' · ')+link(licence,licence));
        if(p.updated) rows.push(esc(sourceLabel('Publisher update','提供元の更新日')+' · '+p.updated));
        if(g) rows.push(esc(sourceLabel('Matching trips with a published shape','公表形状を持つ該当便')+' '+g.shapedTrips+'/'+g.matchedTrips));
        if(version) rows.push(version);
        return details(sourceLabel('Source','出典'),rows.length?'<div>'+rows.join('</div><div>')+'</div>':'');
      }
      const q=p?.quality, position=q?.positional;
      if(!p?.mapSource||!q){
        if(!version) return '';
        const url=p?.sourceUrl||p?.url;
        const rows=url?[link(url,sourceLabel('Publisher data','提供元データ'))]:[];
        const edition=p?.edition||p?.assetVersion;
        if(edition!=null) rows.push(esc(sourceLabel('Source edition','出典の版')+' · '+edition));
        rows.push(version);
        return details(sourceLabel('Source','出典'),rows.length?'<div>'+rows.join('</div><div>')+'</div>':'');
      }
      const c=q.classification;
      const rows=version?[version]:[];
      const checkedMapSourceHref=IntMapSafe.url(p.mapSource.url||p.sourceUrl||'');
      const sourceName=esc(p.mapSource.name||sourceLabel('Source map','原図'));
      if(checkedMapSourceHref) rows.push('<a href="'+esc(checkedMapSourceHref)+'" target="_blank" rel="noopener noreferrer">'+sourceName+'</a>');
      else rows.push(sourceName);
      if(p.kind==='map-source-overlay'){
        rows.push(esc(sourceLabel('Source image within the calibrated area','位置合わせした範囲の原図')));
        if(p.licence) rows.push(esc(sourceLabel('Licence','ライセンス')+' · ')+link(p.licence,p.licence));
        const key=p.recipe?.sourceLegend?.classes;
        if(key?.length){
          rows.push(esc(sourceLabel('Source legend','原図の凡例')+' · '+key.map(v=>v.id+' '+v.label).join(', ')));
          const missing=new Set(q.coverage?.missingClassIds);
          const labels=key.filter(v=>missing.has(v.id)).map(v=>v.label);
          if(labels.length) rows.push(esc(sourceLabel('Classes awaiting geometry','地物形状が未抽出の区分')+' · '+labels.join(', ')));
        }
      }
      if(p.retrievedAt) rows.push(esc(sourceLabel('Retrieved','取得日時')+' · '+p.retrievedAt));
      if(p.mapSource.sha256) rows.push('<code>'+esc(p.mapSource.sha256)+'</code>');
      if(c?.classes?.length){
        const missing=c.classes.filter(v=>!v.registeredFeatures);
        const extracted=c.extractedClassCount??c.classes.length-missing.length;
        const identified=q.coverage?.legendCoverage?.fullFigure==='unconfirmed'||!['numbered-source-list','figure-region'].includes(c.inventory)
          ?null:(c.identifiedClassCount??c.classes.length);
        rows.push(esc(sourceLabel('Classes with geometry','形状を取得した区分')+' '+extracted+(identified==null?'':'/'+identified)));
        if(missing.length) rows.push(esc(sourceLabel('Missing classes','未収録区分')+' · '+missing.map(v=>v.label).join(', ')));
      }
      if(q.coverage?.legendCoverage?.fullFigure==='unconfirmed'){
        rows.push(esc(sourceLabel('Legend coverage for the whole figure is unconfirmed','図全体の凡例の網羅性は未確認')));
      }
      const excluded=q.coverage?.sourceExtent;
      if(excluded?.excluded?.length){
        const count=excluded.excludedPixels??q.overlay?.masked;
        rows.push(esc(sourceLabel('Excluded source regions','原図の除外範囲')+' · '+nfmt(excluded.excluded.length)
          +(count==null?'':' · '+nfmt(count)+' '+(q.overlay?sourceLabel('masked samples','非表示の標本'):sourceLabel('excluded pixels','除外画素')))));
      }
      const extraction=q.extraction;
      if(extraction?.interpolated!=null&&extraction.selected!=null){
        rows.push(esc(sourceLabel('Source line traces','原図から抽出した線分')+' · '
          +nfmt(extraction.selected-extraction.interpolated)+' '+sourceLabel('observed','原図から直接確認')
          +' · '+nfmt(extraction.interpolated)+' '+sourceLabel('interpolated','補間')));
      }
      const addCheck=(label,checks)=>rows.push(esc(label+' '+checks.count+' · RMSE '+nfmt(checks.rmseM)+' m · '+sourceLabel('Maximum','最大')+' '+nfmt(checks.maxM)+' m'));
      const heldOut=position?.independent, independent=position?.checkEvidence?.['independent-observation'];
      if(heldOut) addCheck(sourceLabel('Held-out check points','位置合わせから外した検証点'),heldOut);
      const regions=position?.spatialCoverage;
      if(regions?.unchecked.length&&heldOut){
        const names={
          northwest:sourceLabel('top left','左上'),north:sourceLabel('top','上部'),northeast:sourceLabel('top right','右上'),
          west:sourceLabel('left side of source map','左側'),center:sourceLabel('centre of source map','中央'),east:sourceLabel('right','右側'),
          southwest:sourceLabel('bottom left','左下'),south:sourceLabel('bottom','下部'),southeast:sourceLabel('bottom right','右下'),
        };
        rows.push(esc(sourceLabel('Source regions without check points','検証点のない原図上の範囲')+' · '+regions.unchecked.map(region=>names[region]).join(', ')));
      }
      if(independent) addCheck(sourceLabel('Independently verified points','別途確認した検証点'),independent);
      else rows.push(esc(sourceLabel('Independent positional check unavailable','独立した位置精度は未確認')));
      if(q.coverageStatus==='unknown') rows.push(esc(sourceLabel('Spatial coverage unverified','地域全体の網羅性は未確認')));

      if(position?.maxAllowedM != null) rows.push(esc(sourceLabel('Tolerance','許容値')+' '+nfmt(position.maxAllowedM)+' m'));
      if(p.recipe?.method&&p.kind!=='map-source-overlay') rows.push(esc(sourceLabel('Extraction','抽出方法')+' · '+p.recipe.method));
      const size=p.recipe?.viewport;
      if(size?.width&&size?.height) rows.push(esc(sourceLabel('Source dimensions','処理寸法')+' · '+size.width+' × '+size.height));
      if(p.output?.sha256) rows.push('<code>'+esc(p.output.sha256)+'</code>');
      return details(sourceLabel('Source and accuracy','出典と精度'),rows.length?'<div>'+rows.join('</div><div>')+'</div>':'');
    }
    function viewStatus(it){
      const v=it.viewport;
      if(!v||v.complete&&v.loaded) return '';
      const label=IntMapLang.pick(()=>HOST.lang);
      const text=v.error?label('Could not read this view','この表示範囲を読み込めませんでした')
        :v.complete?label('No features in this view','この表示範囲に地物はありません')
        :label('Some features exceed the drawing limit for this view.','この表示範囲では描画上限を超えた地物を省略しています。');
      return '<div style="font-size:10px;padding-left:18px">'+esc(text)+'</div>';
    }
    function swatchBackground(it){
      const colors=it.legend?.classes.map(c=>c.color)||[];
      return colors.length>1?'linear-gradient(90deg,'+colors.join(',')+')':colors[0]||it.col;
    }
    function renderList(){ if(!listEl) return;
      listEl.innerHTML=items.map(it=>`<div style="display:flex;align-items:center;gap:6px;font-size:11px;padding:2px 0;"><span style="width:11px;height:11px;border-radius:3px;background:${esc(swatchBackground(it))};flex:0 0 auto;"></span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(it.name)}</span><button data-rm="${it.n}" title="${IntMapLang.t(HOST.lang,"Remove","削除","Entfernen","Удалить","Quitar")}" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-size:13px;line-height:1;">×</button></div>`+viewStatus(it)+legendRows(it.legend)+sourceQuality(it)).join('');
      listEl.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>removeItem(+b.getAttribute('data-rm'))); }
    /* ══ (#R576) WHY THE FILE COULD NOT BE READ, IN THE READER'S LANGUAGE ═══════════════════
       js/geo-import.js returns a CODE. The sentences are here because a decoder has no business
       knowing what UI it is in — and because the sentence has to be a SENTENCE: "not valid
       GeoJSON" was told to every KML, GPX, CSV and Shift_JIS spreadsheet ever dropped on this map,
       and it was wrong about all of them. Every code below names what the file actually is. */
    function reasonText(why,detail){
      if(why==='no-coordinate-columns'||why==='coordinates-not-identifiable'){
        /* ⚠ SAY WHICH COLUMNS WERE CONSIDERED. A refusal the reader cannot act on is a dead end;
           this one names the columns and lets them fix the header or the file. */
        const cols=((detail&&detail.considered)||[]).map(c=>c.column).slice(0,8).join(', ');
        const head=IntMapLang.t(HOST.lang,"No latitude/longitude columns found","緯度・経度の列が見つかりません","Keine Breiten-/Längengrad-Spalten gefunden","Столбцы широты и долготы не найдены","No se encontraron columnas de latitud/longitud");
        return cols?head+' ('+cols+')':head; }
      /* ══ (#R732) THE TWO THE COORDINATE SYSTEM CAN REFUSE FOR ═══════════════════════════════
         Both are new refusals of files that USED TO BE ACCEPTED and drawn in the wrong place, so
         each has to say what is wrong with the file rather than only that something is.
         ⚠ `crs-unsupported` carries an inner `reason` from js/gis-crs.js. It is folded into the
         one sentence rather than given nine of its own: the reader's next action is the same in
         every case — state the system, or convert the file — and the code itself is put in the
         parenthesis for a reader who is going to search for it. */
      if(why==='crs-unsupported'){
        const code=(detail&&detail.crs)?String(detail.crs):'';
        const reason=(detail&&detail.reason)?String(detail.reason):'';
        const head=IntMapLang.t(HOST.lang,"This file uses a coordinate system this map cannot convert from","このファイルの座標系は、この地図が変換できないものです","Diese Datei nutzt ein Koordinatensystem, aus dem diese Karte nicht umrechnen kann","В файле используется система координат, из которой карта не может пересчитать","Este archivo usa un sistema de coordenadas que este mapa no puede convertir");
        const tail=[code,reason].filter(Boolean).join(' · ');
        return tail?head+' ('+tail+')':head; }
      if(why==='crs-not-stated-and-not-degrees'){
        /* ⚠ THE MEASUREMENT IS IN THE SENTENCE. 「度ではない」 is a claim about their file, and a
           reader who is told how many values were out of range and shown one of them can check it
           against what they exported in a way that 「対応していない形式です」 never allowed. */
        const n=(detail&&detail.outOfRange)!=null?String(detail.outOfRange):'';
        const tot=(detail&&detail.total)!=null?String(detail.total):'';
        const smp=(detail&&Array.isArray(detail.sample))?detail.sample.slice(0,2).join(', '):'';
        const head=IntMapLang.t(HOST.lang,"The file does not say which coordinate system it uses, and its numbers are not degrees","このファイルは座標系を述べておらず、数値も経緯度ではありません","Die Datei nennt kein Koordinatensystem, und ihre Zahlen sind keine Gradangaben","Файл не указывает систему координат, и его числа — не градусы","El archivo no indica su sistema de coordenadas y sus números no son grados");
        const bits=[];
        if(n&&tot) bits.push(n+'/'+tot);
        if(smp) bits.push(smp);
        return bits.length?head+' ('+bits.join(' · ')+')':head; }
      /* ══ (#R738) THE SHAPEFILE AND THE GeoPackage ════════════════════════════════════════════
         「まだ対応していません」 was true for the life of this sentence and is not true any more:
         js/gis-shapefile.js and js/gis-geopackage.js read both, and js/geo-import.js hands their
         report back UNCHANGED. So their codes arrive here exactly as the CSV decoder's do, and each
         one has to say what is wrong with the FILE — 「読み込めませんでした」 for twenty-one different
         causes is the answer this whole table was written to replace.
         ⚠ `shapefile` survives as the one case where the reader could not be fetched at all: the
         archive IS a shapefile and this session cannot read it, which is a different fact from any
         of the six below. */
      if(why==='shapefile') return IntMapLang.t(HOST.lang,"This is a Shapefile, but the module that reads it could not be loaded","これは Shapefile ですが、読み取る部品を読み込めませんでした");
      if(why==='shapefile-missing-shp') return IntMapLang.t(HOST.lang,"The archive has no .shp file in it","この書庫に .shp ファイルがありません");
      if(why==='shapefile-multiple') return IntMapLang.t(HOST.lang,"The archive holds more than one Shapefile — unzip it and add the one you want","この書庫には Shapefile が複数入っています。展開して、必要なものを 1 つ追加してください")+(detail&&Array.isArray(detail.sets)?' ('+detail.sets.slice(0,6).join(', ')+')':'');
      if(why==='shapefile-type') return IntMapLang.t(HOST.lang,"That kind of Shapefile geometry is not one this reader handles","その種類の Shapefile 図形は、この読み取りが扱えないものです")+(detail&&detail.shapeType!=null?' ('+detail.shapeType+')':'');
      if(why==='shapefile-dbf-field-type') return IntMapLang.t(HOST.lang,"A column in the .dbf is of a type this reader will not guess at","'.dbf の列に、この読み取りが推測で扱わない型があります")+(detail&&detail.type?' ('+detail.type+')':'');
      /* ⚠ THE TWO COUNTS ARE THE SENTENCE. Shapes and attribute rows that disagree mean every row
         after the gap describes a different place, and a reader shown 「1,742 / 1,741」 can see which
         of their two files was re-exported. */
      if(why==='shapefile-count-mismatch') return IntMapLang.t(HOST.lang,"The shapes and the attribute rows are different in number, so the attributes would be attached to the wrong shapes","図形の数と属性の行数が違うため、属性が別の図形に付いてしまいます")+(detail&&detail.shapes!=null?' ('+detail.shapes+' / '+detail.records+')':'');
      if(why==='shapefile-corrupt') return IntMapLang.t(HOST.lang,"The Shapefile ends earlier than its own header says it should","Shapefile が、自身のヘッダが述べる長さより前で終わっています")+(detail&&detail.at!=null?' ('+detail.at+')':'');
      /* PMTiles — each code is a measurement js/gis-pmtiles.js made; the number or name in `detail` is the sentence's evidence. */
      if(why==='pmtiles-not-pmtiles') return IntMapLang.t(HOST.lang,"This is not a PMTiles archive","これは PMTiles のアーカイブではありません");
      if(why==='pmtiles-version') return IntMapLang.t(HOST.lang,"Only PMTiles version 3 is read; this file states another version","PMTiles は version 3 のみ読めます。このファイルは別の version です")+(detail&&detail.version!=null?' ('+detail.version+')':'');
      if(why==='pmtiles-truncated') return IntMapLang.t(HOST.lang,"The PMTiles file ends earlier than its own header says it should","PMTiles ファイルが、自身のヘッダが述べる長さより前で終わっています");
      if(why==='pmtiles-corrupt') return IntMapLang.t(HOST.lang,"The PMTiles index contradicts itself, so the tiles cannot be located","PMTiles の索引が矛盾しており、タイルの場所を特定できません");
      if(why==='pmtiles-mvt') return IntMapLang.t(HOST.lang,"A vector tile in this archive is broken, so it was not read","このアーカイブのベクタタイルが壊れているため、読み取りませんでした");
      if(why==='pmtiles-compression') return IntMapLang.t(HOST.lang,"This archive is compressed with a codec the browser cannot unpack here (only gzip or none)","このアーカイブは、ここで展開できない方式（gzip・無圧縮以外）で圧縮されています")+(detail&&detail.codec?' ('+detail.codec+')':'');
      if(why==='pmtiles-raster') return IntMapLang.t(HOST.lang,"This PMTiles archive holds map pictures (raster), not vector features","この PMTiles アーカイブは、地物ではなく地図の画像（ラスタ）を持っています");
      if(why==='pmtiles-tile-type') return IntMapLang.t(HOST.lang,"This PMTiles archive states a tile type this reader does not know","この PMTiles アーカイブは、この読み取りが知らないタイル種別を述べています");
      if(why==='pmtiles-zoom') return IntMapLang.t(HOST.lang,"That zoom level is outside what this archive holds","そのズームレベルは、このアーカイブの範囲外です");
      if(why==='pmtiles-bbox') return IntMapLang.t(HOST.lang,"The area to read is not a valid box","読み取る範囲が正しい矩形ではありません");
      if(why==='pmtiles-too-many-tiles') return IntMapLang.t(HOST.lang,"That area needs more tiles than one read allows — choose a smaller area or a lower zoom","その範囲は 1 回で読めるタイル数を超えます。範囲を狭めるかズームを下げてください")+(detail&&detail.tiles!=null?' ('+detail.tiles+' / '+detail.maxTiles+')':'');
      if(why==='gpkg-not-sqlite') return IntMapLang.t(HOST.lang,"This is not a SQLite file, so it is not a GeoPackage","これは SQLite ファイルではないため、GeoPackage ではありません");
      if(why==='gpkg-not-a-geopackage') return IntMapLang.t(HOST.lang,"This is a SQLite database, but it holds no GeoPackage contents table","これは SQLite のデータベースですが、GeoPackage の目録表がありません");
      if(why==='gpkg-truncated'||why==='gpkg-corrupt') return IntMapLang.t(HOST.lang,"The GeoPackage ends or breaks part-way through, so the rest cannot be read","GeoPackage が途中で途切れているため、続きを読めません")+(detail&&detail.at!=null?' ('+detail.at+')':'');
      if(why==='gpkg-page-size') return IntMapLang.t(HOST.lang,"The page size in this file's header is not one SQLite defines","このファイルのヘッダのページサイズが、SQLite の定める値ではありません");
      if(why==='gpkg-wal') return IntMapLang.t(HOST.lang,"This GeoPackage was left with a write-ahead log, and the log is not in the file — reopen and close it in the program that wrote it","この GeoPackage には write-ahead log が残っており、その中身がファイルに含まれていません。書き出した側で開き直して閉じてください");
      /* ⚠ (#R783) THE SIX ABOVE ARE ABOUT READING A FILE SOMEBODY ELSE WROTE; THESE SIX ARE ABOUT
         WRITING ONE. A writer refuses for different reasons than a reader, and the reader cannot
         guess which — so each says what in THIS data the format cannot carry, rather than that the
         export failed. */
      if(why==='gpkg-write-empty') return IntMapLang.t(HOST.lang,"There is nothing to write: this dataset holds no rows","書き出すものがありません。このデータセットに行が 1 つもありません");
      if(why==='gpkg-write-crs-unsupported') return IntMapLang.t(HOST.lang,"A GeoPackage has to name the coordinate system it stores, and this data does not state one this writer can declare","GeoPackage は座標系を明示する必要がありますが、このデータはこの書き手が宣言できる座標系を述べていません");
      if(why==='gpkg-write-geometry-unsupported') return IntMapLang.t(HOST.lang,"One of these shapes is of a kind this writer does not put into a GeoPackage yet","この形のうち 1 つは、この書き手がまだ GeoPackage に入れられない種類です");
      if(why==='gpkg-write-geometry-mixed-dimensions') return IntMapLang.t(HOST.lang,"Some of these shapes carry a height and some do not, and one GeoPackage layer states a single dimensionality for all of them","この形の一部は高さを持ち一部は持ちません。GeoPackage の 1 レイヤーは全体で 1 つの次元数を述べます");
      if(why==='gpkg-write-value-unsupported') return IntMapLang.t(HOST.lang,"A value in this table is of a kind the format has no column type for","この表の値のうち 1 つは、この形式に対応する列の型がない種類です");
      if(why==='gpkg-write-table-name') return IntMapLang.t(HOST.lang,"That layer name cannot be a table name in a GeoPackage — rename it and write again","そのレイヤー名は GeoPackage の表名にできません。名前を変えてもう一度書き出してください");
      if(why==='gpkg-text-encoding') return IntMapLang.t(HOST.lang,"This GeoPackage stores its text in an encoding this reader will not guess at","この GeoPackage の文字符号化は、この読み取りが推測で扱わないものです");
      if(why==='gpkg-schema') return IntMapLang.t(HOST.lang,"A table definition in this GeoPackage could not be read, and it was not guessed at","この GeoPackage の表定義を読み取れず、推測もしていません")+(detail&&detail.table?' ('+detail.table+')':'');
      if(why==='gpkg-no-tables') return IntMapLang.t(HOST.lang,"This GeoPackage holds nothing this map can read","この GeoPackage に、この地図が読めるものがありません");
      if(why==='gpkg-multiple-tables') return IntMapLang.t(HOST.lang,"This GeoPackage holds several tables — say which one to read","この GeoPackage には表が複数あります。どれを読むか指定してください")+(detail&&Array.isArray(detail.tables)?' ('+detail.tables.slice(0,6).join(', ')+')':'');
      if(why==='gpkg-no-such-table') return IntMapLang.t(HOST.lang,"There is no readable table of that name in this GeoPackage","その名前の読める表は、この GeoPackage にありません")+(detail&&detail.table?' ('+detail.table+')':'');
      if(why==='gpkg-tiles-unsupported') return IntMapLang.t(HOST.lang,"That table holds map tiles rather than features or values","その表は、地物でも数値でもなく地図タイルを持っています");
      if(why==='gpkg-geometry-column') return IntMapLang.t(HOST.lang,"The column this GeoPackage names as its geometry is not in the table","この GeoPackage が幾何として名指している列が、その表にありません");
      if(why==='gpkg-geometry-blob') return IntMapLang.t(HOST.lang,"A geometry in this GeoPackage is not in the format the standard defines","この GeoPackage の幾何が、規格の定める形になっていません");
      if(why==='gpkg-geometry-type') return IntMapLang.t(HOST.lang,"This GeoPackage uses a geometry type this reader does not draw","この GeoPackage は、この読み取りが描かない種類の幾何を使っています")+(detail&&detail.geometryType?' ('+detail.geometryType+')':'');
      /* ══ (#R749) THE GRID READERS — js/gis-geotiff.js AND js/gis-warp.js ════════════════════
         Both answer in CODES, and both can refuse a file the reader chose deliberately. 「読み込め
         ませんでした」 covering forty causes is the answer this whole table was written to replace,
         so each sentence says what is wrong with THEIR file and, where the reader can act, what to
         do about it. ⚠ Where several codes send the reader to the same action they share a sentence
         and carry their own detail — the shape 'crs-unsupported' above already uses — but every code
         is named, and tests/shell-gis-upload-raster-checks.test.mjs #R749 ⑪ reads the two modules' own refusal
         sets and fails on any that is not. */
      if(why==='not-tiff') return IntMapLang.t(HOST.lang,"This file is not a TIFF","このファイルは TIFF ではありません");
      /* ⚠ (#R756) 「これは BigTIFF です」 WAS THE WHOLE SENTENCE, AND IT STOPPED BEING TRUE. BigTIFF is
         read now; what is refused is a BigTIFF whose header states an offset width this reader does
         not implement — a variant, not the container. A message that names the container would send
         the reader to convert a file that would have opened. */
      if(why==='bigtiff-unsupported') return IntMapLang.t(HOST.lang,"This BigTIFF states an offset width this reader does not handle","この BigTIFF は、この読み取りが扱えない offset 幅を述べています")+(detail&&detail.offsetBytes!=null?' ('+detail.offsetBytes+' bytes)':'');
      if(why==='tiff-truncated'||why==='chunk-short') return IntMapLang.t(HOST.lang,"This TIFF ends part way through its pixels — the file is incomplete","この TIFF は画素の途中で終わっています。ファイルが欠けています")+(detail&&detail.need!=null?' ('+detail.need+')':'');
      if(why==='tiff-corrupt'||why==='lzw-corrupt'||why==='packbits-corrupt') return IntMapLang.t(HOST.lang,"The pixel data in this TIFF does not decode — the file is damaged","この TIFF の画素データが復号できません。ファイルが壊れています")+(detail&&detail.at!=null?' ('+detail.at+')':'');
      if(why==='compression-unsupported') return IntMapLang.t(HOST.lang,"This TIFF is compressed in a way this reader does not decode","この TIFF の圧縮方式は、この読み取りが復号しないものです")+(detail?' ('+[detail.name,detail.compression].filter(v=>v!=null).join(' ')+')':'');
      if(why==='jpeg-in-tiff-unsupported') return IntMapLang.t(HOST.lang,"This TIFF holds JPEG-compressed tiles, which this reader does not decode — export it uncompressed or as Deflate","この TIFF は JPEG 圧縮のタイルを持っており、この読み取りは復号しません。無圧縮か Deflate で書き出してください");
      if(why==='deflate-unavailable') return IntMapLang.t(HOST.lang,"This browser cannot decompress the TIFF (no DecompressionStream)","このブラウザでは、この TIFF を展開できません（DecompressionStream が無い）");
      if(why==='predictor-unsupported'||why==='sample-format-unsupported'||why==='bits-unsupported'||why==='planar-separate-unsupported') return IntMapLang.t(HOST.lang,"This TIFF stores its numbers in a form this reader does not read","この TIFF は、この読み取りが読まない形で数値を格納しています")+(detail?' ('+[why,detail.predictor,detail.sampleFormat,detail.bits,detail.planar].filter(v=>v!=null).join(' ')+')':'');
      /* ⚠ THE ONE REFUSAL THAT IS ABOUT THE FILE'S MEANING RATHER THAN ITS BYTES. A TIFF with no
         tiepoint and no transform is a picture, not a map: nothing in it says where a pixel is, and
         placing it anywhere would be this project's 「誰も述べていない主張」 drawn to scale. */
      if(why==='no-georeference') return IntMapLang.t(HOST.lang,"This TIFF does not say where on Earth its pixels are, so it cannot be placed on the map","この TIFF は、画素が地球上のどこなのかを述べていないため、地図に置けません");
      if(why==='grid-degenerate') return IntMapLang.t(HOST.lang,"This TIFF describes a grid with no size: a pixel of zero or negative extent","この TIFF が述べている格子は大きさを持ちません（画素の幅か高さが 0 以下です）")+(detail&&detail.field?' ('+detail.field+')':'');
      if(why==='crs-not-stated') return IntMapLang.t(HOST.lang,"This grid does not state its coordinate system, so it cannot be converted to lon/lat","この格子は座標系を述べていないため、経緯度へ変換できません");
      if(why==='align-needs-4326'||why==='resample-source-not-4326') return IntMapLang.t(HOST.lang,"That grid is not in lon/lat yet — convert it first, then put the two on one grid","その格子はまだ経緯度ではありません。先に変換してから、2 つを 1 つの格子に合わせてください")+(detail&&detail.crs?' ('+detail.crs+')':'');
      if(why==='crs-unavailable') return IntMapLang.t(HOST.lang,"The coordinate-conversion library did not load, so this grid was not converted — nothing was guessed at","座標変換の部品を読み込めなかったため、この格子は変換していません。推測もしていません");
      if(why==='raster-unavailable') return IntMapLang.t(HOST.lang,"The grid module is not loaded, so this file was not read at all","格子の部品が読み込まれていないため、このファイルは読み取っていません");
      if(why==='resample-quantity-incompatible') return IntMapLang.t(HOST.lang,"Area apportionment requires a total per source cell","面積按分には元の画素ごとの総量が必要です");
      if(why==='raster-integrity-failed') return IntMapLang.t(HOST.lang,"Source and output values disagree at sampled coordinates","抽出した座標で入力と出力の値が一致しません");
      if(why==='align-intersection-disconnected') return IntMapLang.t(HOST.lang,"The shared extent has separate longitude intervals","共通範囲は経度方向に分かれています");
      if(why==='resample-method-not-stated'||why==='resample-method-unknown') return IntMapLang.t(HOST.lang,"Say how the grid should be resampled — an interpolation nobody named is an answer nobody made","格子をどう再標本化するかを指定してください。誰も名づけていない補間は、誰も出していない答えです")+(detail&&detail.method?' ('+detail.method+')':'');
      /* ⚠ 「3」と「5」の中間の「4」は別の分類であって中間ではない。 A classification is not a scale,
         and smoothing one invents land-cover types nobody defined (docs/GIS-CORE.md §1.4 refuses the
         same thing for 「値ごとの面積」). */
      if(why==='bilinear-on-categorical') return IntMapLang.t(HOST.lang,"This band holds categories, not measurements — interpolating them would invent categories nobody defined; use nearest","このバンドは測定値ではなく分類です。補間すると、誰も定義していない分類を作ってしまいます。nearest を使ってください")+(detail&&detail.band!=null?' ('+detail.band+')':'');
      if(why==='align-rule-not-stated'||why==='align-rule-unknown') return IntMapLang.t(HOST.lang,"Say which of the two grids the result should follow — the finer one, the coarser one, or the first","結果をどちらの格子に合わせるかを指定してください（細かいほう・粗いほう・1 つ目）")+(detail&&detail.rule?' ('+detail.rule+')':'');
      if(why==='grids-disjoint') return IntMapLang.t(HOST.lang,"These two grids do not overlap anywhere, so there is no common grid to put them on","この 2 つの格子はどこも重なっていないため、共通の格子がありません");
      if(why==='align-grid-rotated'||why==='align-grid-not-north-up'||why==='affine-invalid'||why==='affine-missing'||why==='affine-singular') return IntMapLang.t(HOST.lang,"This grid is not a plain north-up grid, and this reader will not straighten it silently","この格子は北が上の単純な格子ではありません。この読み取りは黙って整えることをしません")+(detail&&detail.field?' ('+detail.field+')':'');
      if(why==='warp-spans-world'||why==='extent-degenerate'||why==='pixel-size-underivable') return IntMapLang.t(HOST.lang,"The area this grid covers could not be worked out in lon/lat — it wraps the world, or collapses to nothing","この格子が覆う範囲を経緯度で求められませんでした（地球を一周している、あるいは面積が 0 です）");
      if(why==='size-invalid'||why==='target-invalid') return IntMapLang.t(HOST.lang,"The grid asked for is not a grid: one of its size or spacing values is missing or not positive","指定された格子が格子の形になっていません（大きさか間隔が欠けている、または正の数ではありません）")+(detail&&detail.field?' ('+detail.field+')':'');
      if(why==='raster-invalid') return IntMapLang.t(HOST.lang,"That grid does not describe a grid: one of its size or spacing fields is missing or not a positive number","その格子は格子の形になっていません（大きさか間隔のどれかが欠けている、または正の数ではない）")+(detail&&detail.field?' ('+detail.field+')':'');
      if(why==='read-length-mismatch') return IntMapLang.t(HOST.lang,"The grid window returned a different number of cells than requested","格子の読込範囲で、指定と異なる数の画素が返りました");
      if(why==='raster-too-large') return IntMapLang.t(HOST.lang,"This browser could not allocate a grid that size","このブラウザでは、その大きさの格子を確保できませんでした")+(detail&&detail.cells!=null?' ('+detail.cells+')':'');
      if(why==='band-out-of-range') return IntMapLang.t(HOST.lang,"That grid has fewer bands than the one asked for","その格子には、指定された番号のバンドがありません")+(detail&&detail.bandIndex!=null?' ('+detail.bandIndex+')':'');
      if(why==='read-failed') return IntMapLang.t(HOST.lang,"The grid handed back nothing when its values were asked for","格子に値を求めたところ、何も返ってきませんでした");
      /* ══ ⚠ (#R819) 再投影が、予算・受け皿・footprint の精度について断る十二 ══════════════════
         ⚠ どれも「できませんでした」ではなく「**述べられていないこと**がある」と言う。予算と許容誤差は
         読者が決める値で、この層が既定を発明すれば、読者は自分が選んでいない精度で世界を測ったことに
         なる。受け皿の失敗だけは別で、そこは「穴の空いた格子を成功として返さない」という約束の表れ。
         ⚠ en + jp（CONSTITUTION.md §7）。 */
      if(why==='warp-budget-invalid') return IntMapLang.t(HOST.lang,"The memory budget given for this reprojection is not a positive number of bytes","この再投影に渡されたメモリ予算が、正のバイト数になっていません")+(detail&&detail.budgetBytes!=null?' ('+detail.budgetBytes+')':'');
      if(why==='warp-budget-not-stated') return IntMapLang.t(HOST.lang,"Nothing said how much memory this reprojection may use, and this reader will not pick a limit on your behalf","この再投影が使ってよいメモリ量が述べられていません。この読み取りは、その上限を代わりに決めることをしません");
      if(why==='warp-sink-invalid') return IntMapLang.t(HOST.lang,"The place to write the output to does not have the parts this reader needs — it must at least be able to take a window of rows","出力の書き出し先に、必要な手続きがありません（少なくとも、行の窓を受け取れる必要があります）")+(detail&&detail.needs!=null?' ('+detail.needs+')':'');
      if(why==='warp-sink-failed') return IntMapLang.t(HOST.lang,"The place the output was being written to stopped part way, so the grid is incomplete and is not being handed back as a finished one","出力の書き出し先が途中で止まったため、格子は不完全です。完成したものとしては返しません")+(detail&&detail.row0!=null?' ('+detail.row0+')':'');
      if(why==='warp-footprint-unknown') return IntMapLang.t(HOST.lang,"That is not one of the ways this reader can work out the shape a pixel takes after reprojection","再投影後に画素が取る形の求め方として、その名前は知られていません")+(detail&&detail.footprint!=null?' ('+detail.footprint+')':'');
      if(why==='warp-footprint-not-areal') return IntMapLang.t(HOST.lang,"Working out each pixel's exact shape only means something when the values are combined by area — choose an area-based method, or leave the fast approximation in place","画素の正確な形を求めることに意味があるのは、値を面積で合成するときだけです。面積にもとづく方式を選ぶか、速い近似のままにしてください")+(detail&&detail.method!=null?' ('+detail.method+')':'');
      if(why==='warp-footprint-unsupported') return IntMapLang.t(HOST.lang,"This reprojection cannot refine pixel shapes on the path it is taking, and it says so rather than reporting the approximation as exact","この経路では画素の形を精密化できません。近似を厳密なものとして報告せず、その事実を述べます")+(detail&&detail.reason!=null?' ('+detail.reason+')':'');
      if(why==='warp-footprint-tolerance-not-stated') return IntMapLang.t(HOST.lang,"Ask for exact pixel shapes and you must also say how close is close enough, in source pixels — there is no default that would be yours","画素の形を厳密に求めるなら、どこまで近ければ十分かを（元画素を単位として）述べてください。既定値は、読者のものにはなりません");
      if(why==='warp-footprint-tolerance-invalid') return IntMapLang.t(HOST.lang,"The closeness asked of the pixel shapes is not a positive number of source pixels","画素の形に求める許容誤差が、正の元画素数になっていません")+(detail&&detail.footprintTolerance!=null?' ('+detail.footprintTolerance+')':'');
      if(why==='warp-area-tolerance-invalid') return IntMapLang.t(HOST.lang,"The accuracy asked of the areas is not a positive number","面積に求める精度が正の数になっていません")+(detail&&detail.areaTolerance!=null?' ('+detail.areaTolerance+')':'');
      if(why==='warp-accuracy-unmeasured') return IntMapLang.t(HOST.lang,"The accuracy you asked about could not be measured on this path, and an unmeasured number is not being reported as a met one","求められた精度は、この経路では測れませんでした。測れなかった数を「満たした」とは報告しません")+(detail&&detail.reason!=null?' ('+detail.reason+')':'');
      if(why==='warp-accuracy-outside-tolerance') return IntMapLang.t(HOST.lang,"The areas this reprojection produces are further off than the accuracy you asked for, so the result is refused rather than handed over looking exact","この再投影が出す面積は、求められた精度より大きくずれます。厳密に見える形で渡さず、拒否します")+(detail&&detail.error!=null?' ('+detail.error+')':'');
      /* ══ (#R752) THE EIGHT THE GRID READER RAISES WHILE FETCHING, not while decoding ════════
         js/gis-geotiff.js reads a GeoTIFF over the network in pieces, and every way that can go
         wrong is a DIFFERENT thing for the reader to do: retry, host it elsewhere, ask for the
         whole file, or name the resolution they meant. 「読み込めませんでした」 for all eight is
         the answer this table exists to replace, so each one says what happened to THEIR file and
         what is left to try. ⚠ The set is published by refusals(); the sentences are here. */
      if(why==='fetch-failed') return IntMapLang.t(HOST.lang,"The file could not be fetched from that address at all","そのアドレスからファイルを取得できませんでした")+(detail?' ('+[detail.url,detail.reason].filter(Boolean).join(' · ')+')':'');
      if(why==='http-status') return IntMapLang.t(HOST.lang,"The server answered with an error rather than the file","サーバがファイルではなくエラーを返しました")+(detail&&detail.status!=null?' (HTTP '+detail.status+[detail.redirectedTo&&'→ '+detail.redirectedTo,detail.serverSaid&&'"'+detail.serverSaid+'"'].filter(Boolean).map(x=>' · '+x).join('')+')':'');
      /* ⚠ THIS ONE IS NOT A FAILURE OF THE FILE. The server sent the WHOLE body where a piece was
         asked for, and reading it as a piece would decode the wrong bytes — so it is refused, and
         the reader is told the one thing that makes it work: ask for the whole file. */
      if(why==='range-unsupported') return IntMapLang.t(HOST.lang,"That server does not serve parts of a file — read the whole file instead of a window of it","そのサーバはファイルの一部だけの取得に対応していません。範囲ではなくファイル全体を読み込んでください")+(detail&&detail.url?' ('+detail.url+')':'');
      if(why==='source-unreadable') return IntMapLang.t(HOST.lang,"The supply of bytes did not answer as it promised — fewer bytes came back than were asked for","バイトの供給元が約束どおりに答えませんでした（要求した長さより短い応答です）")+(detail?' ('+[detail.reason,(detail.want!=null&&detail.got!=null)?(detail.got+'/'+detail.want):null].filter(Boolean).join(' · ')+')':'');
      if(why==='pixels-not-resident') return IntMapLang.t(HOST.lang,"Those pixels have not been fetched yet — read the region, or the whole file, before asking for its values","その画素はまだ取得していません。値を求める前に、範囲またはファイル全体を読み込んでください")+(detail&&detail.level!=null?' ('+detail.level+')':'');
      if(why==='level-out-of-range') return IntMapLang.t(HOST.lang,"This file has no image at that resolution step","このファイルには、その解像度の段がありません")+(detail&&detail.levels!=null?' ('+detail.level+' / '+detail.levels+')':'');
      if(why==='region-out-of-range') return IntMapLang.t(HOST.lang,"The area asked for is outside this image","指定された範囲が、この画像の外にあります")+(detail&&detail.reason?' ('+detail.reason+')':'');
      /* ⚠ 「どれでもいい」 は答えではない。 Picking a resolution nobody named would hand back a
         picture of a different grid than the one the reader believes they asked for. */
      if(why==='resolution-not-stated') return IntMapLang.t(HOST.lang,"Say which resolution to read at — this reader will not choose one on your behalf","どの解像度で読むかを指定してください。この読み取りが代わりに選ぶことはしません");
      if(why==='cancelled') return IntMapLang.t(HOST.lang,"Stopped before it finished","完了する前に中止しました");
      if(why==='too-big') return IntMapLang.t(HOST.lang,"File is too large to read","ファイルが大きすぎて読み込めません","Die Datei ist zu groß zum Lesen","Файл слишком велик для чтения","El archivo es demasiado grande");
      if(why==='too-many-features') return IntMapLang.t(HOST.lang,"Too many features to draw","地物が多すぎて描画できません","Zu viele Objekte zum Zeichnen","Слишком много объектов для отрисовки","Demasiados elementos para dibujar");
      if(why==='no-valid-coordinates') return IntMapLang.t(HOST.lang,"No usable coordinates in this file","このファイルに使える座標がありません","Keine brauchbaren Koordinaten in dieser Datei","В этом файле нет пригодных координат","No hay coordenadas utilizables en este archivo");
      if(why==='gtfs-format-required') return IntMapLang.t(HOST.lang,"The selection requires a GTFS Schedule archive.","この選択にはGTFS時刻表のZIPが必要です。");
      if(why==='invalid-feature-selection') return IntMapLang.t(HOST.lang,"The feature selection has an invalid value.","地物の選択条件に無効な値があります。");
      if(why==='feature-selection-needs-vector') return IntMapLang.t(HOST.lang,"This selection applies to features. The file contains a grid.","この選択条件は地物を対象とします。ファイルの内容は格子です。");
      if(why==='gtfs-licence-restricted') return IntMapLang.t(HOST.lang,"The stated licence restricts commercial reuse of these shapes.","明記されたライセンスにより、この形状の商用再利用が制限されています。");
      if(why==='gtfs-service-date-outside') return IntMapLang.t(HOST.lang,"The requested service date lies outside this timetable.","指定日はこの時刻表の収録期間外です。");
      if(why==='gtfs-multiple-feeds') return IntMapLang.t(HOST.lang,"The archive contains more than one GTFS feed.","ZIPには複数のGTFS時刻表が入っています。");
      if(why==='gtfs-invalid-table'||why==='gtfs-unreadable-part') return IntMapLang.t(HOST.lang,"A required GTFS table could not be read.","読み取りに必要なGTFSの表を読み込めませんでした。")+(detail?.part?' · '+detail.part:'');
      if(why==='gtfs-shape-missing') return IntMapLang.t(HOST.lang,"The timetable has matching trips without a usable published shape.","該当便の時刻表はありますが、使える公表形状がありません。");
      if(why==='gtfs-no-matching-trip') return IntMapLang.t(HOST.lang,"No timetable trip meets the selection.","時刻表に選択条件を満たす便がありません。");
      if(why==='no-matching-features'||why==='requested-geometry-missing') return IntMapLang.t(HOST.lang,"The requested geographic features were not found in this file.","このファイルには指定された地物が見つかりませんでした。");
      if(why==='no-features') return IntMapLang.t(HOST.lang,"The file has no map features","地図に描ける地物がありません","Die Datei enthält keine Kartenobjekte","В файле нет картографических объектов","El archivo no contiene elementos de mapa");
      if(why==='kml-network-link-only') return IntMapLang.t(HOST.lang,"This KML only links to data held elsewhere","この KML は外部データへのリンクだけです","Dieses KML verweist nur auf externe Daten","Этот KML только ссылается на внешние данные","Este KML solo enlaza a datos externos");
      if(why==='json-not-geojson') return IntMapLang.t(HOST.lang,"This JSON is not GeoJSON","この JSON は GeoJSON ではありません","Dieses JSON ist kein GeoJSON","Этот JSON не является GeoJSON","Este JSON no es GeoJSON");
      if(why==='xml-unknown'||why==='xml-no-parser') return IntMapLang.t(HOST.lang,"Unsupported XML format","対応していない XML 形式です","Nicht unterstütztes XML-Format","Неподдерживаемый формат XML","Formato XML no compatible");
      if(why==='not-geodata'||why==='not-text'||why==='unrecognised'||why==='archive'||why==='not-a-table') return IntMapLang.t(HOST.lang,"Unsupported file format","対応していないファイル形式です","Nicht unterstütztes Dateiformat","Неподдерживаемый формат файла","Formato de archivo no compatible");
      if(why==='empty') return IntMapLang.t(HOST.lang,"The file is empty","ファイルが空です","Die Datei ist leer","Файл пуст","El archivo está vacío");
      if(why==='unreadable') return IntMapLang.t(HOST.lang,"Could not read this file","このファイルを読み込めませんでした","Diese Datei konnte nicht gelesen werden","Не удалось прочитать этот файл","No se pudo leer este archivo");
      return IntMapLang.t(HOST.lang,"Could not read this file","このファイルを読み込めませんでした","Diese Datei konnte nicht gelesen werden","Не удалось прочитать этот файл","No se pudo leer este archivo");
    }
    /* What the layer is CALLED. The file name, plus the entry when it came out of an archive —
       "route.kmz › doc.kml" says where the shape on screen came from without the reader guessing. */
    function labelFor(f,r){ const base=(f&&f.name)||'data'; return r.entry?base+' › '+r.entry:base; }
    /* (data-studio) handleFiles(files, {quiet}) → one outcome per file: {ok, label, format, stats, fc, n, datasetId} or
       {ok:false, why}. It returned nothing before, so the data studio (js/data-studio.js), which takes files through
       THIS door rather than a second reader, had no way to learn what a file became. A table with no coordinates
       (format 'table' — the right-hand side of a join, js/geo-import.js) is offered to the studio, which is the step
       that binds its rows to places; `quiet` is the studio's own call, which takes the outcome itself. */
    async function handleFiles(files,opts){
      const list=Array.from(files||[]);
      const out=[];
      if(!list.length) return out;
      const draw=opts?.draw!==false;
      const tell=draw?toast:()=>{};
      const describe=opts?.inspect||opts?.source;
      const source=opts?.source?{url:opts.source}:{};
      if(opts?.source&&/^[a-f0-9]{64}$/i.test(opts.sourceSha256||'')) source.sha256=opts.sourceSha256.toLowerCase();
      if(opts?.sourceUrl) source.sourceUrl=opts.sourceUrl;
      if(opts?.licence) source.licence=opts.licence;
      if(opts?.updated) source.updated=opts.updated;
      let readGeoFile=null;
      /* on demand: nothing about reading a dropped file belongs in the startup bundle */
      try{ readGeoFile=(await import('./geo-import.js')).GEO_IMPORT.readGeoFile; }
      catch(_){ tell(IntMapLang.t(HOST.lang,"Could not read this file","このファイルを読み込めませんでした","Diese Datei konnte nicht gelesen werden","Не удалось прочитать этот файл","No se pudo leer este archivo")); return; }
      for(const f of list){
        let r=null;
        try{ r=await readGeoFile(f,{select:opts?.select,source}); }catch(_){ r={ok:false,why:'unreadable'}; }
        if(!r||!r.ok){ tell(reasonText(r&&r.why,r&&r.detail)); out.push({ok:false,why:(r&&r.why)||'unreadable',detail:r?.detail,name:(f&&f.name)||''}); continue; }
        const label=opts?.label||labelFor(f,r);
        /* A grid needs its own measured range and coordinate transform before picture or registration. */
        if(r.grid){
          const grid=await registerRaster(r,label,{draw,tell,inspect:opts?.inspect,source});
          out.push({ok:grid.ok,grid:true,label,format:r.format,why:grid.why,datasetId:grid.id||null,
            description:describe?importDescription(grid.id):undefined});
          continue;
        }
        const did=await registerDataset(r,label,f,{tell,source});
        const mapped=r.stats.mapped;
        let put=null;
        if(draw&&mapped){
          const visible=r.format==='gtfs'?{...r.fc,features:r.fc.features.filter((f)=>f.geometry)}:r.fc;
          try{ put=addFC(visible,label,r,{datasetId:did,requiredMapped:opts?.select||r.format==='gtfs'?mapped:0}); }catch(e){ console.warn('[upload] draw failed',e); }
        }
        /* ⚠ `n` IS THE MAP LAYER'S SERIAL (addFC's `put.n`), NOT A COUNT — a reader that took it for «rows» told Atlas a 47-feature file had 1 row, and a
           registration that failed (`did` null) came back ok with nothing to say so. The count is what was read (`features`), and whether the analysis
           registry accepted the file is stated (`registered`) rather than left to a toast the caller never sees. */
        const feats=(r.fc&&Array.isArray(r.fc.features))?r.fc.features.length:null;
        const o={ok:true,label,file:f,format:r.format||null,stats:r.stats||null,fc:r.fc,n:put?put.n:null,layer:put?put.n:null,
          sourceId:put?.sid||null,features:feats,mapped,drawnGeometry:put?.mapped||0,registered:!!did,datasetId:did||null,description:describe?importDescription(did):undefined};
        out.push(o);
        if(draw&&r.format==='table'&&!opts?.quiet) offerStudio(o);
      }
      return out;
    }
    function importDescription(id){
      return id?window.IntMapGis?.atlas?.describeDataset?.(id):undefined;
    }
    /* (data-studio) a dropped table that states no place: the studio is fetched and handed what the file became, and it
       opens on the step that binds the rows to places. Not a second import — the layer and the dataset above exist already. */
    function offerStudio(o){
      import('./data-studio.js').then(m=>m.studio(HOST).receive(o)).catch(()=>{});
    }
    /* ══ (#R749) 落ちてきた格子 — READ, PLACED IN DEGREES, REGISTERED, DRAWN ═══════════════════
       ⚠ THE CONVERSION IS STATED, NOT HIDDEN. js/gis-raster.js's contract is a grid in degrees, and
       a GeoTIFF is usually in something else, so one has to happen. Which interpolation it used is
       part of what the reader is looking at — a 30 m land-cover grid smoothed on its way in is a
       different map from the one in the file — so nearest neighbour is chosen HERE, where the sentence can
       say so, rather than defaulted inside js/gis-warp.js, which refuses to have a default at all.

       ⚠ AND THE FILE THAT STATES NO COORDINATE SYSTEM IS TREATED THE WAY THE VECTOR PATH TREATS ONE.
       js/geo-import.js accepts unstated coordinates when they are within degree bounds and refuses
       them when they are not (settleCrs, #R732). The same rule, asked of a grid's extent: one rule
       with two readers rather than two rules. The reader is told that the file said nothing. */
    async function registerRaster(r,label,{draw,tell,inspect,source}){
      const refuse=(why,detail)=>{ tell(reasonText(why,detail)); return {ok:false,why}; };
      let mod=false;
      try{ mod=window.IntMapLazy?await window.IntMapLazy.need('gisCore'):false; }
      catch(e){ try{ console.warn('[upload] gisCore failed to load',e); }catch(_){} mod=false; }
      const gridWarp=mod&&window.IntMapGisWarp;
      if(!mod||!window.IntMapData||!gridWarp){
        tell(IntMapLang.t(HOST.lang,"This file is a grid, and the module that reads grids did not load","このファイルは格子ですが、格子を扱う部品を読み込めませんでした"));
        return {ok:false,why:'gis-module-unavailable'};
      }
      let g=r.grid, code=g.crs||null, stated=!!code, converted=null;
      const {fileProvenance, time, verticalReference}=g;
      if(!stated){
        /* The extent the file DOES state, asked whether it could be degrees. */
        const a=window.IntMapGisWarp.affineOf(g);
        if(!a.ok) return refuse(a.why,a.detail);
        const A=a.affine, xs=[], ys=[];
        for(const [i,j] of [[0,0],[g.width,0],[0,g.height],[g.width,g.height]]){
          xs.push(A[0]+A[1]*i+A[2]*j); ys.push(A[3]+A[4]*i+A[5]*j); }
        const inDeg=xs.every(v=>v>=-180&&v<=180)&&ys.every(v=>v>=-90&&v<=90);
        if(!inDeg) return refuse('crs-not-stated',null);
        code='EPSG:4326';
      }
      const retained=gridWarp.retainNorthUp?.(g,code);
      if(retained) g=retained;
      else if(code!=='EPSG:4326'||g.affine||g.model){
        /* ⚠ EVEN A GRID THAT IS ALREADY IN DEGREES GOES THROUGH, when what it carries is a FILE's
           affine rather than the registry's {west,north,pixelLng,pixelLat}: the warp is where the
           two shapes are reconciled, and a second conversion written here would be the copy this
           project keeps removing. An identity warp moves no pixel (tests/geo-gis-raster-checks.test.mjs #R749 ①). */
        const out=await window.IntMapGisWarp.to4326(Object.assign({},g,{crs:code}),{method:'nearest'});
        if(!out.ok) return refuse(out.why,out.detail);
        converted=out.report; g=out.grid;
      }
      let rec=null;
      try{
        const spec={
          kind:'raster', title:label, crs:'EPSG:4326', sourceCrs:(stated?code:null),
          width:g.width, height:g.height, grid:g.grid, bands:g.bands, read:(i)=>g.read(i),
          ...(retained&&{loadBand:retained.loadBand,readRegion:retained.readRegion,readPreview:retained.readPreview}),
          time,
          provenance:{kind:'import',file:label,format:r.format,readAt:new Date().toISOString(),...source,
            ...(fileProvenance&&Object.keys(fileProvenance).length&&{fileProvenance}),
            ...(verticalReference&&{verticalReference,verticalTransform:'none'})},
        };
        if(inspect){
          if(retained) for(let i=0;i<retained.bands.length;i++) await retained.loadBand(i);
          spec.provenance.inspection=window.IntMapGisRaster.describeBands(spec);
        }
        rec=window.IntMapData.add(spec);
      }catch(e){ rec=null; try{ console.warn('[upload] grid not registered',e); }catch(_){} }
      /* ⚠ add() RETURNS THE RECORD OR THROWS — it has no {ok:false} arm (js/gis-datasets.js
         addRaster), so the only honest test is whether a record with an id came back. Writing a
         refusal branch for a refusal this door cannot make would be a dead arm that reads like a
         guarantee. */
      if(!rec||!rec.id){
        tell(reasonText('add-failed',null));
        return {ok:false,why:'not_registered'};
      }
      const id=rec.id;
      /* ⚠ SAY WHAT WAS DONE TO IT ON THE WAY IN. Two facts the reader cannot recover from the
         picture: that the file named no coordinate system, and that the pixels were resampled. */
      const notes=[];
      if(!stated) notes.push(IntMapLang.t(HOST.lang,"the file states no coordinate system; read as lon/lat","ファイルが座標系を述べていないため、経緯度として読みました"));
      if(converted&&converted.from&&converted.from!=='EPSG:4326') notes.push(IntMapLang.t(HOST.lang,"converted from","変換元")+' '+converted.from+' · '+IntMapLang.t(HOST.lang,"nearest neighbour","最近傍"));
      if(notes.length) tell(label+' — '+notes.join(' · '));
      /* Registered and measured; now the picture, through the one door (js/gis-core.js draw()). */
      try{
        const C=window.IntMapGis;
        if(draw&&C&&typeof C.draw==='function'){
          const d=C.draw(id,null);
          if(d&&d.ok===false) toast(reasonText(d.why,d.detail));
        }
      }catch(e){ try{ console.warn('[upload] grid drawn nowhere',e); }catch(_){} }
      return {ok:true,id};
    }

    /* ══ (#R729) THE FILE BECOMES A DATASET, NOT JUST A DRAWING ════════════════════════════════
       Registration precedes drawing so a failed renderer leaves the selected features available.
       addFC() puts the features in the renderer and a row in `items`; that is what the map needs
       and it is all that used to survive. It could not be filtered, joined, aggregated or asked
       anything, because the attributes were inside a MapLibre source and the only record of the
       import was a label and a colour. Registering it with window.IntMapData (js/gis-datasets.js)
       is what makes 「地図に載せたデータ」 and 「分析できるデータ」 the same thing.
       ⚠ HERE AND NOT INSIDE addFC(): window.IntMapGis.draw() calls addFC to put an ANALYSIS RESULT
       on the map, and a registration inside addFC would register that result as a second, freshly
       imported dataset every time the reader drew it. This path is «a file was read», which happens
       exactly once per file. */
    /* ⚠⚠ (#R738) A FAILED REGISTRATION IS NOW SAID OUT LOUD. This function used to end in
       `catch(_){}` and in a bare `return`, and both were silent: the file was drawn, the reader saw
       it, and 「地図には出たのに解析用データセットには登録されていない」 was a state with no outward
       sign at all — the next thing that happened was the Data panel not listing a file the reader had
       just imported. Losing the LAYER is still forbidden (that part of the design was right), so the
       two failures are named instead: the module never arrived, or the registry refused the file.
       ⚠ The exception's own message is not shown to the reader — it is a JS string written for a
       developer, in one language, about an internal object; it goes to console.warn, and the reader
       gets the sentence that tells them what they can no longer do. */
    async function registerDataset(r,label,f,options){
      const {tell,source}=options;
      let mod=false;
      try{ mod=window.IntMapLazy?await window.IntMapLazy.need('gisCore'):false; }
      catch(e){ try{ console.warn('[upload] gisCore failed to load',e); }catch(_){} mod=false; }
      if(!mod||!window.IntMapData){
        try{ console.warn('[upload] not registered as a dataset: gisCore='+mod+', IntMapData='+!!window.IntMapData); }catch(_){}
        tell(IntMapLang.t(HOST.lang,"The analysis module did not load, so the file could not be registered.","分析モジュールを読み込めなかったため、ファイルを登録できませんでした。"));
        return null;
      }
      try{
        /* (#R735) `time` is the DECLARATION the decoder made from the file itself — a GPX track's
           per-fix axis, a gx:Track's <when>s, or null when the bytes said nothing about time. It is
           passed on rather than re-derived here: js/gis-datasets.js verifies it against the features
           and refuses it by name if it does not hold, and this path has no knowledge to add. */
        const rec=window.IntMapData.add({ title:label, features:r.fc.features, sourceCrs:r.sourceCrs||null, time:r.time||null,
          provenance:{ kind:'import', file:(f&&f.name)||label, format:r.format||null, readAt:Date.now(), ...source,
            ...(r.stats?.selection&&{selection:r.stats.selection}), ...(r.stats?.gtfs&&{gtfs:r.stats.gtfs}) } });
        if(!rec||!rec.id){
          try{ console.warn('[upload] the dataset registry returned no record for',label); }catch(_){}
          tell(IntMapLang.t(HOST.lang,"The data panel could not register this file for analysis.","このファイルをデータパネルに分析用として登録できませんでした。"));
          return null;
        }
        return rec.id;
      }catch(e){
        /* Report the registry failure independently of the drawing attempt. */
        try{ console.warn('[upload] the dataset registry refused this file',e); }catch(_){}
        tell(IntMapLang.t(HOST.lang,"The data panel could not register this file for analysis.","このファイルをデータパネルに分析用として登録できませんでした。"));
        return null;
      }
    }
    fileInput.addEventListener('change',()=>{ handleFiles(fileInput.files); fileInput.value=''; });
    function mountButton(){ const dd=document.getElementById('layer-dropdown'); if(!dd||document.getElementById('btn-upload-geojson')) return;
      const wrap=document.createElement('div'); wrap.id='ugj-mount'; wrap.style.marginTop='6px';
      /* ⚠ (#R729) `data-lyr-tool` IS WHY THE SECOND BUTTON SURVIVES. js/data-layers.js rebuilds the
         Layers panel by rescuing a few named buttons into #layer-tools and then DELETING #ugj-mount,
         so a button that is only in this wrapper is removed a second after it is created — measured
         on this branch: #btn-gis-panel existed for ~1 s and was gone. Adding one more id to that
         rescue list would fix this button and drop the next one, so the rescue reads the ATTRIBUTE
         instead, and the mark belongs to the button rather than to the list. */
      wrap.innerHTML=`<hr style="border:0;border-top:1px solid rgba(128,128,128,0.2);width:100%;margin:6px 0;"><button id="btn-upload-geojson" data-lyr-tool="upload" class="ai-test-btn" style="width:100%;">${icon('folder')} <span data-i18n="importGeoFile">Import map data</span></button><button id="btn-gis-panel" data-lyr-tool="upload" class="ai-test-btn" style="width:100%;margin-top:5px;"><span data-i18n="gisWorkbench">Data &amp; analysis</span></button><div id="ugj-list" style="margin-top:5px;"></div>`;
      dd.appendChild(wrap); listEl=wrap.querySelector('#ugj-list');
      wrap.querySelector('#btn-upload-geojson').onclick=()=>fileInput.click();
      /* (#R729) the operating surface for everything that was imported or computed. The module is
         fetched when the button is pressed, never before — a session that only looks at layers
         downloads no polygon clipper (js/gis-core.js). */
      /* (desktop-one-entry) a «Data studio — map your table» button stood here, a second door to the studio beside the
         Layers ▸ Tools row `tool.dataStudio` (SIM_TOOLS above), which opens the same instance (js/data-studio.js studio())
         and also shows whether a table is drawn. The row is the one door. */
      wrap.querySelector('#btn-gis-panel').onclick=async()=>{ try{ const ok=window.IntMapLazy?await window.IntMapLazy.need('gisCore'):false; if(ok&&window.IntMapGis) window.IntMapGis.toggle(); else toast(IntMapLang.t(HOST.lang,"Could not open the data panel","データパネルを開けませんでした","Das Datenpanel konnte nicht geöffnet werden","Не удалось открыть панель данных","No se pudo abrir el panel de datos")); }catch(_){} };
      try{ window.reorganizeLayerPanel&&window.reorganizeLayerPanel(); }catch(_){} }
    mountButton();   /* once: #layer-dropdown is static in index.html, and js/data-layers.js keeps the buttons by their data-lyr-tool mark when it rebuilds the panel — a second mount 1.5 s later found the button already there and returned */
    const mc=document.getElementById('map-container');
    if(mc){ mc.addEventListener('dragover',e=>{ if(e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files')) e.preventDefault(); });
      mc.addEventListener('drop',e=>{ if(e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files.length){ e.preventDefault(); handleFiles(e.dataTransfer.files); } }); }
    /* (#R88) expose remove so the universal Object List can delete an uploaded layer.
       (#R738) find/style/styleOf/styleReason/classify are the attribute-colouring face: `find` because
       a caller that holds a DATASET id has no other way to reach the drawn layer, and `classify`
       because the classifier is the part worth measuring on its own (tests/atlas-geo-resolve-checks.test.mjs (#R737)…). */
    /* (#R749) addRaster/classifyRaster join them for the same reason classify did: the classifier is
       the part worth measuring on its own, and js/gis-core.js needs a door for a grid. */
    /* (data-studio) `handle` is the file door itself (the studio's drop, picker and paste come through it), and `maxClasses`
       the classifier's own bound — so a control that offers a number of classes offers the number the classifier keeps. */
    let classPopup=null;
    GE().events.on('click', e=>{
      if(HOST.toolMode||GE().events.clickClaimed(e)) return;
      const declared=items.filter(it=>it.legend?.method==='declared');
      if(!declared.length) return;
      const layers=declared.flatMap(it=>PARTS.map(p=>it.sid+p.sfx).filter(id=>GE().layers.has(id)));
      if(!layers.length) return;
      const hit=GE().coords.queryRenderedFeatures(e.point,{layers})[0];
      const it=declared.find(x=>x.sid===hit?.source||PARTS.some(p=>x.sid+p.sfx===hit?.layer?.id));
      if(!it) return;
      const id=String(hit.properties?.[it.legend.field]??'');
      const category=it.legend.classes.find(c=>c.id===id);
      const label=category?.label||IntMapLang.t(HOST.lang,"Unclassified","未分類");
      GE().events.claimClick(e);
      classPopup?.remove();
      const body=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('div');
      title.textContent=label; detail.textContent=it.name+(category?' · '+category.id:''); body.append(title,detail);
      classPopup=GE().ui.attach(GE().ui.popup({maxWidth:'280px'}).setLngLat(e.lngLat).setDOMContent(body));
    });
    window.GeoJSONUpload={ open:()=>fileInput.click(), add:addFC, addRaster,rasterPreviewSize:()=>({width:RASTER_MAX_PX,height:RASTER_MAX_PX}), addViewport, remove:removeItem,
      find, link, fit, style, styleOf, styleReason, classify, resetScales:()=>SCALES.clear(), classifyRaster, handle:handleFiles, maxClasses:MAX_CLASSES, _items:items };
  })();
}

export function viewHash(HOST){
 const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */

  /* (#R170) "Is it safe to addSource/addLayer right now?" — the app-wide predicate declared in index.html.
     A function DECLARATION so nested closures above this line can call it (no TDZ). Falls back to the old
     isStyleLoaded() test only if the host is somehow absent. */
  function _imCanDraw(){ try{ return !!HOST.canDraw(); }catch(_){ try{ return !!GE().ready(); }catch(__){ return false; } } }
  (function(){
    if(!GE().hasRenderer()) return;
    let restoring=false, t=null, queued=false;   /* queued: a link that arrived during a restore (share-embed-distribution — see the hashchange listener) */
    /* (map-state-store) which restore owns the staged steps is the store's generation now (js/map-state.js
       `restore` — #881's restoreGen moved there), so every owner's staged step answers to the same one */
    /* ══ ⚠⚠⚠ (#R244) THE URL THE READER OPENED IS READ ONCE, BEFORE ANYTHING CAN OVERWRITE IT ═══════
       「再読み込み時に情報が保持されなくなっている。」

       MEASURED: open `…#v=2.3522,48.8566,6.00,0,0,g&l=dl-subcables`, and one second later the address
       bar reads `#v=-84.7787,20.0000,1.70,0,0,g&l=…` — the DEFAULT view — and the map is at the
       default. `sessionStorage.intmap_restore_try`, which `markAttempt` writes from inside
       `restore()`, held the DEFAULT hash too: by the time the restorer looked, the hash it was
       supposed to restore was already gone.

       The writer is `save()` in this same closure. It is armed on `moveend` with a 400 ms timer,
       and the restorer waits for the renderer — `GE().events.on('load',restore)` — so on any load
       where the initial camera settles before the style finishes, the sequence is
           moveend → save() (writes the DEFAULT camera over the hash) → load → restore() (reads it).
       `restoring` cannot help: it is only set once `restore` has started, i.e. after the damage.
       That is [[intmap-recurring-lessons]] G one level up — TWO things own the hash, and the one
       that writes runs first.

       ⚠ TWO LATCHES, AND THE FIRST ONE IS THE FIX. `BOOT_HASH` is the address the document was
       opened with, captured at evaluation time, and it is what a boot restore parses — so even a
       writer that beats the restorer cannot cost the reader their state. `booted` then says 「the
       boot restore has had its turn」, and nothing is written to the address bar before it is true,
       so the URL a reader shares is never a default that overwrote their own. The backstop timer
       exists because `load` may already have fired when this module is evaluated, in which case
       `on('load',…)` never calls back and the hash would freeze for the whole session. */
    const currentAddress=()=>location.hash || '';
    const initialAddress=location.hash || '';
    function withCheckpoint(saved) {
      if (saved && saved.address===initialAddress && saved.view)
        return MapState.encode({...MapState.decode(initialAddress),view:saved.view,time:saved.time});
      return initialAddress;
    }
    const savedView=readCheckpoint('map');
    let BOOT_HASH=withCheckpoint(savedView);
    MapState.boot(BOOT_HASH);   /* (map-state-store) the store answers carriesState() from the same latch */
    let booted=false, bootDone=false, bootRan=false;
    /* (#R42b) Per-TAB flag: true on the FIRST load of a tab (a fresh open / a shared link / a copied address
       bar opened on another device), false on a plain RELOAD of the same tab. sessionStorage survives reload
       but is absent in a new tab. This lets a shared/opened URL restore the FULL state while a reload of your
       own tab stays clean (the R33 "落ちても通常の初期時に" intent) — WITHOUT the old self=1 marker, so the
       address bar is now itself a complete, copy-and-share link. */
    let firstLoad; try{ firstLoad = (sessionStorage.getItem('intmap_session')!=='1'); sessionStorage.setItem('intmap_session','1'); }catch(_){ firstLoad=null; }
    /* ══ (#R211) A RELOAD NOW COMES BACK TO WHERE YOU WERE — WITH ONE WAY OUT ══════════════════════
       「あわせてリロード時にできる限り元の状態へ復帰。」

       ⚠ THIS REVERSES #R33 ON PURPOSE, AND THE REASON #R33 EXISTED IS STILL REAL. #R33 made a reload
       return to a clean map so that a layer which brings the app down cannot be restored into the
       same crash on every reload — 「落ちても通常の初期時に」. Simply restoring everything would put
       that trap back. So the full restore is attempted, and the attempt is RECORDED before it runs:
       `intmap_restore_try` holds the hash being restored and is cleared once the session has stayed
       up for six seconds. If a load starts and finds that marker still set for the SAME hash, the
       previous attempt did not survive, and this one falls back to the view alone.
       Net effect: a reload reproduces the session; a reload after a crash reproduces the map only. */
    let failedHash='';
    try{ failedHash=sessionStorage.getItem('intmap_restore_try') || ''; }catch(_){}
    function markAttempt(h){ try{ sessionStorage.setItem('intmap_restore_try',h||currentAddress());
      setTimeout(()=>{ try{ sessionStorage.removeItem('intmap_restore_try'); }catch(_){} },6000); }catch(_){} }

    /* ══ (#R211) THE SIMULATORS' OWN NUMBERS TRAVEL TOO ═══════════════════════════════════════════
       「シミュレーションに入力された数値まで共有して同じ状態で開ける。」
       A registry rather than a list, because the alternative is this file knowing the field names of
       every simulator — which is the coupling #R178 spent a round removing. A module registers a
       `get()` that returns a small JSON-able object (or null when it has nothing to say) and a
       `set(v)` that applies one. Everything registered is packed into ONE `s=` parameter. */
    const SIMS=Object.create(null); let PENDING=null;
    window.IntMapShareState={
      /* ⚠ THE KEY IS THE LAZY-MODULE NAME where the simulator has one. Most of these panels are
         fetched on demand (#R209), so at restore time the module that owns the state does not exist
         yet — and a state that silently does not arrive is this project's most expensive recurring
         defect. So `apply` (a) asks IntMapLazy for the module by that name, and (b) KEEPS the value:
         whatever registers later gets its own entry handed to it on registration. */
      register(key,io){ if(!(key&&io&&typeof io.get==='function'&&typeof io.set==='function')) return this;
        SIMS[key]=io;
        if(PENDING&&PENDING[key]!==undefined){ try{ io.set(PENDING[key]); }catch(_){} }
        return this; },
      collect(){ const o={}; Object.keys(SIMS).forEach(k=>{ try{ const v=SIMS[k].get(); if(v!=null) o[k]=v; }catch(_){} });
        return Object.keys(o).length?o:null; },
      apply(o,ctx){ if(!o) return; PENDING=Object.assign(PENDING||{},o);
        Object.keys(o).forEach(k=>{
          if(SIMS[k]){ try{ SIMS[k].set(o[k],ctx); }catch(_){} return; }
          try{ const p=window.IntMapLazy&&window.IntMapLazy.need(k); if(p&&p.catch) p.catch(()=>{}); }catch(_){} }); },
      pending(){ return PENDING; },
      keys(){ return Object.keys(SIMS); } };
    /* ⚠⚠ (#R214) A MODULE THAT LOADS BEFORE THIS FILE COULD NOT REGISTER, AND SAID NOTHING.
       Every `register` call site is `try{ window.IntMapShareState&&…register(…) }catch(_){}` — which
       is correct for a module that may run without a map, and is ALSO a silent no-op for one that
       simply ran first. MEASURED: with the six simulators registering themselves, `keys()` after boot
       held sun / disaster / radiation but NOT drone — js/drone-nav.js is evaluated before this file,
       so its call saw `undefined` and the `&&` swallowed it. That is #R162's trap exactly: the
       feature does not break, it is never there. So a module may leave its entry HERE instead, and
       this drains whatever arrived early. Load order stops being something anybody has to know. */
    try{ const early=window._imShareEarly; if(Array.isArray(early)){
      early.splice(0).forEach(e=>{ try{ window.IntMapShareState.register(e[0],e[1]); }catch(_){} }); } }catch(_){}
    try{ window._imShareEarly={ push(e){ try{ window.IntMapShareState.register(e[0],e[1]); }catch(_){} } }; }catch(_){}
    /* (map-state-store) the base64url packing of the simulators' values is the codec's now (js/map-state.js
       `packObject` / `unpackObject`), so the link and its reader cannot spell it two ways */
    function activeLayers(){ const ids=new Set(); try{
      /* (#R40) capture EVERY data-layer checkbox convention so the share link carries ALL selected layers
         (previously only dl-* / geo-layer-cb → GIBS gx-*, eco-dl-*, round-9 l9-dl-*, beta-dl-* were lost). */
      /* (layer-manifest) …and "every convention" was a selector of nine id prefixes, i.e. a list of families that
         the next family would not be on. Which layers the link carries is the manifest's `share` now —
         the same rows that selector matched on the day it was replaced (scripts/layer-manifest-extract.mjs
         read them off the document), one field per layer instead of one prefix per family. */
      sharedIds().forEach(id=>{ const cb=document.getElementById(id); if(cb&&researchLayers.sessionOn(cb)) ids.add(id); });
    }catch(_){} return Array.from(ids); }
    /* ══ (map-state-store) THE ADDRESS IS THE STORE'S PROJECTION, NOT A STRING THIS FILE CONCATENATES ══════
       encode() was nine hand-appended `h+='&…='` segments and restore() nine hand-written `[#&]…=` regular
       expressions — the same state spelled twice in one closure, and a third and fourth time by the session
       and by Atlas. The spelling is js/map-state.js's SCHEMA now and both directions are its codec; what this
       closure keeps is what only it can do: OWN the fields that live in this app's DOM and host (the camera,
       the base map, the terrain, the shared layer rows, the simulators' registry) and carry out a restore's
       intent through the same buttons and checkboxes the reader presses. (#R101) the clock's field is wired at the
       top of this file (its value is js/chronos.js's) and (time-compare-lapse) the comparison window registers its own. */
    function encode(){ return MapState.hash(); }
    /* (data-studio) a restore that carries a data studio table (`ds`) fetches the studio by the same import() every entry writes;
       its owner registration receives the value the restore left pending (js/map-state.js `ds`). A restore without one fetches nothing. */
    MapState.onRestore((e)=>{ if(e&&e.phase==='start'&&e.state&&e.state.ds) import('./data-studio.js').then(m=>{ m.studio(HOST); }).catch(()=>{}); });
    MapState.own('view',{ read:()=>viewOf(GE(),HOST),
      /* the projection buttons first (a projection switch may move the camera), then the camera */
      apply:(v)=>{ try{ const lng=v.lng,lat=v.lat,z=v.zoom,br=v.bearing,pi=v.pitch,proj=v.proj;
        if(proj==='flat'&&HOST.proj!=='flat'){ const b=document.getElementById('btn-view-flat'); if(b) b.click(); }
        else if(proj==='globe'&&HOST.proj!=='globe'){ const b=document.getElementById('btn-view-globe'); if(b) b.click(); }
        if(isFinite(lng)&&isFinite(lat)) GE().camera.jumpTo({center:[lng,lat],zoom:isFinite(z)?z:2,bearing:br,pitch:pi}); }catch(_){} } });
    /* (#R42) satellite base view too, so "今の状態をそのまま" share/restore reproduces Map-vs-Satellite.
       Switch ON if wanted; on a FULL restore also switch back to Map if NOT wanted (so a shared link reproduces the
       base exactly, e.g. pasting a no-sat link over a satellite session). Decided when the restore begins, pressed
       at the schema's instant. */
    MapState.own('base',{ read:()=>((typeof HOST.mapType!=='undefined'&&HOST.mapType==='sat')?'sat':'map'),
      prepare:(want,ctx)=>{ if(typeof HOST.mapType==='undefined') return null;
        if(want==='sat') return HOST.mapType!=='sat'?document.getElementById('btn-view-sat'):null;
        return (ctx.full&&HOST.mapType==='sat')?document.getElementById('btn-view-map'):null; },
      apply:(_v,_ctx,btn)=>{ try{ if(btn) btn.click(); }catch(_){} } });
    /* (#R211) 「視点の高度と角度」 — bearing and pitch were already in `v`; 3-D terrain was not, and
       without it the same zoom/pitch produces a flat scene where the shared one had relief. */
    MapState.own('terrain',{ read:()=>!!HOST.terrain3D,
      apply:(on)=>{ if(!on) return; const tb=document.getElementById('btn-terrain-3d')||document.getElementById('setting-terrain-3d'); if(!tb) return;
        try{ if(tb.type==='checkbox'){ if(!tb.checked){ tb.checked=true; tb.dispatchEvent(new Event('change',{bubbles:true})); } } else tb.click(); }catch(_){} } });
    /* (#R211) …and every simulator's own inputs, in one opaque parameter (see IntMapShareState). The sims go LAST
       and late: several of them are lazy modules that are only fetched when their layer or panel is asked for, so
       applying at 900 ms would reach a module that does not exist yet. Each `set` is expected to no-op safely when
       its module is absent (they all guard). */
    MapState.own('sims',{ read:()=>{ try{ return window.IntMapShareState.collect(); }catch(_){ return null; } },
      apply:(obj,ctx)=>{ if(obj){ try{ window.IntMapShareState.apply(obj,ctx); }catch(_){} } } });
    const chosenDuringRestore=new Set();
    let layerWatch;
    MapState.onRestore(({phase})=>{ if(phase==='start') layerWatch?.abort(); });
    MapState.own('layers',{ read:()=>activeLayers(),
      prepare:(list,ctx)=>{ const later=ctx.later;
        /* (basic-display-not-layers) a link from before the `display` field carried day & night and 3-D buildings
           here; they are the `display` field's now (js/map-state.js), so this field opens layers only */
        /* (feature-consolidation) a link naming a row that was merged, renamed or split opens what replaced it — the row's
           own `formerly` (js/layer-manifest.js translateRetired; the saved session and the favourites ask the same) */
        const want=translateRetired(list||[]).filter(k=>!isDisplay(k)); const wantSet=new Set(want);
        /* ⚠ (#R439) …AND THE SAME FOR THE ISOBARS, WHICH ARE NOT A ROW ANY MORE. 「等圧線レイヤーを
           取り込み」 moved that switch into the sea-level-pressure legend, so a link that names
           `dl-ec-isobars` resolves to nothing. It means 「pressure, with contours」 and it is opened
           as exactly that: the raster's row plus the switch, through the one door the legend box
           and Atlas also use. ⚠ The switch is set LATE, with `apply`, because the module that owns
           it is only wired once the layer has been turned on. */
        if(wantSet.has('dl-ec-isobars')){ wantSet.delete('dl-ec-isobars');
          if(!wantSet.has('dl-ec-slp')){ wantSet.add('dl-ec-slp'); want.push('dl-ec-slp'); }
          const i=want.indexOf('dl-ec-isobars'); if(i>=0) want.splice(i,1);
          [900,2000,3400].forEach(ms=>later(()=>{ try{ window._imWxIsobars&&window._imWxIsobars(true); }catch(_){} },ms)); }
        return { wantSet, watching:false }; },
      apply:(_list,ctx,p)=>{ const wantSet=p.wantSet;
        /* ⚠ (#R225) A RETIRED KEY MUST STOP BEING READ, NOT MERELY STOP BEING WRITTEN. `activeLayers()` no
           longer WRITES `.geo-layer-cb` keys into the hash, but a link (or an address bar) saved months
           ago still CARRIES them — and this loop resolving them by `data-layer` is precisely how the nine
           geopolitics layers kept switching themselves on («大昔に捨てたはずの地政学レイヤーが勝手にオンに
           なる»). Only ids are resolved now, so a retired key finds nothing. */
        /* ⚠ (share-embed-distribution) …AND MARKED AS A RESTORE, like js/session-tabs.js marks its own.
           A layer in js/layer-home.js (EU, NATO, Ukraine, the U.S. election) flies the camera to its
           data when the READER switches it on, and it tells the two apart only by `__imRestored`.
           This loop did not set it, so a shared link naming one of those layers opened at the
           layer's home instead of the view in `v=` — MEASURED: `#v=15,50,3…&l=dl-nato` settled at
           `#v=-48.1019,54.7064,1.20` — and every embed of such a map showed the wrong place. */
        const sync=cb=>{
          if(!ctx.current()||chosenDuringRestore.has(cb.id)) return;
          const on=wantSet.has(cb.id);
          if(cb.checked===on) return;
          if(on) cb.__imRestored=1;
          cb.checked=on;
          cb.dispatchEvent(new Event('change',{bubbles:true}));
        };
        const ids=[...wantSet,...sharedIds().filter(id=>!wantSet.has(id))];
        for(const id of ids){ const cb=document.getElementById(id); if(cb) sync(cb); }
        // A lazy row can register after all scheduled passes, particularly in a hidden tab.
        if(!p.watching){
          p.watching=true;
          layerWatch=new AbortController();
          whenBoxes(ids.filter(id=>!document.getElementById(id)),sync,document,layerWatch.signal);
        }
      } });
    /* (basic-display-not-layers) THE MAP DISPLAY THE LINK CARRIES, in its own field — 「基本表示をレイヤーって言うな」.
       Exactly what the layers' loop above did for these rows while they travelled in `l=`: tick what the link
       names, untick the carried ones it does not (a full restore reproduces the map). The value is `d=`; for a
       link from before that field the codec hands null, and the ids are the ones in `l=` (the restore's state).
       Only display items are taken from either. */
    MapState.own('display',{ read:()=>sharedDisplayIds().filter(id=>{ const cb=document.getElementById(id); return !!(cb&&researchLayers.sessionOn(cb)); }),
      apply:(list,ctx)=>{ const src=list==null?((ctx&&ctx.state&&ctx.state.layers)||[]):list; const want=new Set(src.filter(k=>isDisplay(k)));
        want.forEach(k=>{ const cb=document.getElementById(k); if(cb&&!cb.checked&&!chosenDuringRestore.has(k)){ cb.__imRestored=1; cb.checked=true; cb.dispatchEvent(new Event('change',{bubbles:true})); } });
        sharedDisplayIds().forEach(k=>{ const cb=document.getElementById(k); if(cb && cb.checked && !chosenDuringRestore.has(k) && !want.has(k)){ cb.checked=false; cb.dispatchEvent(new Event('change',{bubbles:true})); } }); } });
    /* (#R23) never persist layers while the intro AUTO-demo is toggling them — otherwise a demo layer
       lands in the URL hash and gets restored on the next load, so a layer the user never chose appears
       on its own ("なにも操作していないのに勝手にレイヤーがオンになる"). */
    /* (#R33→#R42b) The R33 "reload returns clean" intent ("落ちても通常の初期時に") used a self=1 URL marker,
       but that made the address bar non-shareable (copying it lost the layers). R42b drops the marker and writes
       the FULL state straight to the address bar — so the URL is itself a complete copy-and-share link — while
       the SAME reload-clean behaviour is preserved via the per-tab `firstLoad` sessionStorage flag (a reload of
       your own tab restores the view only; a fresh open / shared link / same-tab paste restores everything). */
    /* (#R244) …and nothing is written until the boot restore has had its turn — see BOOT_HASH */
    function save(){ if(!booted || restoring || MapState.addressHeld()) return; const h=encode(); if(!h) return; try{ history.replaceState(null,'',location.pathname+location.search+h); }catch(_){} }
    /* (#R42b) restore. The VIEW (center/zoom/bearing/pitch/projection) is ALWAYS restored. The FULL state
       (layers + time-travel + compare + base map, EXACTLY) is restored when this is a shared/explicit open —
       i.e. a hashchange navigation (opts.shared, e.g. pasting a link in the same tab) OR the first load of the
       tab (firstLoad: a new tab / another device / a copied link). A plain RELOAD of the same tab restores the
       view only (R33). Legacy self=1 links still fully restore (firstLoad handles them). */
    function restore(opts){
      /* ⚠ (#R244) THE BOOT PASS PARSES THE ADDRESS THE DOCUMENT WAS OPENED WITH, not whatever is in
         the bar by the time the renderer got round to calling back — see BOOT_HASH above. A hash
         NAVIGATION (`opts.shared`) is a new intention and reads the live value, as it must. */
      if(opts?.shared) chosenDuringRestore.clear();
      const H=opts?.shared || bootDone ? location.hash : BOOT_HASH;
      if(!MapState.decode(H).view){ booted=true; return; } restoring=true;
      /* (#R211) a plain reload restores everything too — unless the previous attempt at this very
         hash did not survive, in which case only the view comes back (see `crashed` above). */
      const full = (!!(opts&&opts.shared===true) || firstLoad!==false || failedHash!==H);
      if(full) markAttempt(H);
      /* ⚠⚠ (restore-clock-and-elam → map-state-store) ONE application of the decoded state. The store hands each
         field to its owner at the instants js/map-state.js SCHEMA declares (layers 700/1800/3200 ms, the clock 900,
         terrain 1200, the comparison window 1300, the simulators 1500/4000), and a newer restore supersedes every
         staged step of an older one — MEASURED before #881: `l=dl-ww2&tt=1942-11-01` and, 1 s later,
         `tt=1985-07-01` ended on 1939-08-23, because the older link's layer pass re-ticked a war the newer one had
         switched off. The generation that prevents it is the store's, so it now covers every owner, the ones in
         other files included. ⚠ A LINK WITH NO INSTANT IS A LINK AT «NOW», and a link with no `ct` follows the
         main clock: the codec gives every absent field the value its absence states (js/map-state.js `decode`). */
      MapState.restore(H,{ full, cause:opts?.shared?'shared':'restore', onSettle:()=>{ restoring=false;
        /* (share-embed-distribution) a link that arrived while this one was being applied — see the hashchange listener */
        if(queued){ queued=false; try{ restore({shared:true}); }catch(_){} } } });   /* a shared restore reads the live address (H) and does nothing if it names no view */
      booted=true;   /* (#R244) the boot restore has read the address — the bar may be written now */
    }
    /* (map-state-store) the address bar follows the STORE: any field the link spells that moves — the camera on
       `moveend`, a shared layer row, the clock, the comparison window, the base map, the terrain — re-arms the
       one writer. The camera keeps its 400 ms settle; the rest 300 ms, as before. */
    const LINKED=new Set(MapState.SCHEMA.filter(f=>f.params.length).map(f=>f.key));
    MapState.on(e=>{ if(!LINKED.has(e.key)) return;
      // A moveend or clock change is already committed. The share URL can still be
      // debounced, but a renderer discard can happen before that timer ever runs.
      if (booted && !restoring && !MapState.addressHeld() && (e.key==='view' || e.key==='time')) {
        writeCheckpoint('map', { address:location.hash, ...MapState.snapshot(['view','time']) });
      }
      clearTimeout(t); t=setTimeout(save,e.key==='view'?400:300); });
    GE().events.on('moveend',()=>MapState.changed('view'));
    /* the base map and the terrain are this file's fields; their buttons are where they move */
    [['btn-view-map','base'],['btn-view-sat','base'],['btn-view-3d','terrain']].forEach(([id,k])=>{ const b=document.getElementById(id); if(b) b.addEventListener('click',()=>MapState.changed(k)); });
    /* (#R42b) ROOT CAUSE of "コピーしたリンクを開いてもそのままにならない": pasting a link into the SAME tab is a
       hash-only navigation — no reload — so restore() never re-ran. history.replaceState (used by save) does NOT
       fire hashchange, so this can't loop. Re-run a FULL restore on any user hash navigation to a state link. */
    /* ⚠ (share-embed-distribution) …AND A SECOND LINK PASTED WHILE THE FIRST IS STILL BEING APPLIED IS NOT DROPPED.
       `restoring` covers 3.5 s of staged steps (layers at 700/1800/3200 ms, the clock at 900), and this listener
       used to `return` inside it — measured: two links 0.8 s apart left the map at the FIRST one while the
       address bar showed the SECOND. Running the second at once would interleave two sets of staged steps, so
       it is remembered and applied when the first finishes; it reads the live address then, so of several
       links pasted in that window the LAST one is the one applied. (`queued` is declared with `restoring`.) */
    window.addEventListener('hashchange',()=>{ try{ if(!MapState.carries(location.hash)) return; if(restoring){ queued=true; return; } restore({shared:true}); }catch(_){} });
    /* (#R16) GHOST-LAYER fix: the hash (which restore() re-applies on reload) used to update ONLY on pan,
       so toggling a layer OFF without panning left it in the hash → it "came back" on the next/crash reload
       ("表示を辞めたはずのレイヤーが残り続ける"). Persist the hash on EVERY layer change so the restored set
       always matches what's actually on. (map-state-store) …by telling the store the field moved. */
    /* (basic-display-not-layers) a carried display item (day & night, 3-D buildings) moves its own field, not the layers' */
    function changedShareRow(cb,confirmed){
      const key=isDisplay(cb.id)?'display':'layers';
      if(!(key==='display'?sharedDisplayIds():sharedIds()).includes(cb.id)) return;
      if(confirmed){
        if(!bootDone||restoring) chosenDuringRestore.add(cb.id);
        // A reload can precede the address debounce. Patch this choice into the existing
        // link without capturing unrelated fields that may still be restoring.
        const address=currentAddress(), st=MapState.decode(address);
        if(st.view&&!MapState.addressHeld()){
          const old=st.layers||[];
          st.display=st.display||old.filter(isDisplay);
          st.layers=old.filter(id=>!isDisplay(id));
          const ids=new Set(st[key]);
          if(researchLayers.sessionOn(cb)) ids.add(cb.id); else ids.delete(cb.id);
          st[key]=Array.from(ids);
          const hash=MapState.encode(st);
          if(hash!==address) MapState.address(null,hash);
        }
      }
      MapState.changed(key);
    }
    watchLayerChanges((e,reader)=>changedShareRow(e.target,reader));
    researchLayers.onCommit(cb=>changedShareRow(cb,true));
    /* ⚠ (#R244) ONE boot pass, whichever way the renderer becomes ready — and a backstop, because
       `load` may already have fired when this module is evaluated, in which case `on('load',…)`
       never calls back and `booted` would stay false for the whole session (the address bar would
       stop following the map). `bootDone` makes the three entries idempotent.
       (restored-layer-before-style) The event entry is GE().whenCanDraw() now, not MapLibre's `load`,
       which a busy map may not fire for minutes. The 8 s backstop stays: a restore that runs before
       the style is parsed is safe, because js/layer-rows.js holds its layer changes until it is. */
    const _boot=()=>{ if(bootRan) return; bootRan=true;
      const apply=()=>{ try{ restore(); }catch(_){} bootDone=true; booted=true; };
      if (!savedView && hasCheckpoint('map')) readStoredCheckpoint('map').then(saved=>{
        BOOT_HASH=withCheckpoint(saved); MapState.boot(BOOT_HASH); apply();
      }); else apply();
    };
    if(_imCanDraw()) _boot(); else { GE().whenCanDraw().then(_boot); setTimeout(_boot,8000); }
    /* carriesState(): did this document open on a map state (`v=`)? Then the link — not the reader's saved
       session — owns everything it describes, the clock included (js/session-tabs.js asks the store, which
       holds the same BOOT_HASH). `state()` is the store's tree, for the specs' page.evaluate (no new global). */
    window.IntMapBookmark={ link:()=>MapState.link(), save:save, restore:restore,
      carriesState:()=>MapState.carriesState(), state:()=>MapState.snapshot() };
  })();
}

export function share(HOST){
  /* stable closure values (never reassigned) — rebound under their original names so the moved body stays verbatim */
  const t=HOST.t;
  /* ══ (map-postcard) THE LINK'S CAPTION — a title and a note the link carries (js/map-state.js `title` / `note`) ══════
     「共有リンクは状態を運ぶが意味を運ばない。」 The sender writes them in the share panel (or Atlas does); whoever opens the
     link sees them as a quiet caption over the map, in the document's title, in an embed and on the map postcard. This
     closure OWNS the two fields: its `cap` is their truth, the store reads it and hands a restore's value to it.
     ⚠ TEXT ONLY, EVERYWHERE: textContent and fillText — never markup (a link is written by anyone). */
  const cap={ title:'', note:'', hidden:false };
  const dev=()=>window.IntMapDevice;   /* the screen's three questions (js/ui-device.js — classic, no exports): one edge for this closure */
  let capEl=null, capStyled=false, appliedTitle=null, baseTitle=null, titleWatch=null, placeT=0;
  /* the caption's widest (a headline's measure at 14 px — ESTIMATE) and the boxes at the top of the map it keeps clear of:
     the map controls, the embed bar, the legends (the classes js/data-layers.js discoverLegends() treats as «a legend»),
     the search field */
  const CAP_MAX=520, CAP_AVOID='.map-controls-top, #im-embed-bar, .data-legend, .koppen-legend, #map-search';
  function capStyle(){ if(capStyled) return; capStyled=true; const s=document.createElement('style');
    s.textContent='#im-caption{position:absolute;z-index:var(--z-controls);top:10px;left:50%;transform:translateX(-50%);max-width:min('+CAP_MAX+'px,calc(100% - 24px));box-sizing:border-box;padding:9px 38px 10px 14px;border-radius:14px;background:var(--popup-bg);color:var(--text-main);border:1px solid var(--glass-border,rgba(128,128,128,0.2));box-shadow:var(--shadow);backdrop-filter:saturate(180%) blur(18px);-webkit-backdrop-filter:saturate(180%) blur(18px);font-size:13px;line-height:1.38;}'
      +'#im-caption[hidden]{display:none;}'
      +'#im-caption .imc-t{font-weight:700;font-size:14px;overflow-wrap:anywhere;}'
      +'#im-caption .imc-n{color:var(--text-muted);font-size:12.5px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer;}'
      +'#im-caption .imc-t + .imc-n{margin-top:2px;}'
      +'#im-caption .imc-n[aria-expanded="true"]{-webkit-line-clamp:unset;display:block;}'
      +'#im-caption :is(.imc-t,.imc-n):empty{display:none;}'
      +'#im-caption .imc-x{position:absolute;top:5px;right:5px;width:28px;height:28px;padding:0;border:none;border-radius:8px;background:none;color:var(--text-muted);cursor:pointer;display:flex;align-items:center;justify-content:center;}'
      +'#im-caption .imc-x:hover{background:var(--input-bg);color:var(--text-main);}'
      +'#im-caption .imc-x:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px;}'
      /* an embed keeps the caption and is read-only: no close, and the note is shown whole (js/embed-mode.js) */
      +'html[data-embed] #im-caption{padding-right:14px;}html[data-embed] #im-caption .imc-x{display:none;}html[data-embed] #im-caption .imc-n{-webkit-line-clamp:4;cursor:default;}'
      /* a phone: the top is the legend chip and the control group, so the caption sits above the credit pill, which sits
         above the sheet (css/intmap.css); --imc-credit is the pill's MEASURED height (placeCaption) */
      +dev().media('#im-caption{position:fixed;top:auto;transform:none;left:calc(12px + var(--safe-left));right:calc(12px + var(--safe-right));max-width:none;bottom:calc(var(--sheet-cover, var(--peek-h)) + 12px + var(--imc-credit,23px) + 8px);z-index:var(--z-map-overlay);}#im-caption .imc-x{width:36px;height:36px;top:2px;right:2px;}body.sheet-full #im-caption{visibility:hidden;}');
    document.head.appendChild(s); }
  /* ⚠ WHERE IT GOES ON A DESKTOP IS MEASURED, NOT GUESSED. The top of the map holds the search field (centred), the
     map controls (right), the legend stack (left, from the top — js/data-layers.js) and, in an embed, the embed bar. The
     caption goes under the search field, centred in the widest stretch of that row no other box occupies. On a phone the
     stylesheet places it; only the credit pill's height is measured, because the pill wraps. */
  function placeCaption(){ if(!capEl||capEl.hidden) return;
    try{
      if(dev().compact()){ const cr=document.getElementById('map-credit'); const h=cr?cr.getBoundingClientRect().height:0; capEl.style.setProperty('--imc-credit',(h>0?Math.round(h):23)+'px');
        capEl.style.left=''; capEl.style.top=''; capEl.style.maxWidth=''; return; }
      const mc=capEl.offsetParent||capEl.parentElement; if(!mc) return; const M=mc.getBoundingClientRect();
      const vis=(el)=>{ if(!el||el===capEl) return null; const r=el.getBoundingClientRect(); if(r.width<1||r.height<1) return null; const cs=getComputedStyle(el); return (cs.display==='none'||cs.visibility==='hidden')?null:r; };
      const search=vis(document.getElementById('map-search'));
      const top=(search&&search.bottom>M.top&&search.top<M.top+M.height/3)?Math.round(search.bottom-M.top+8):10;   /* under the search field when it is at the top of the map */
      /* the right Layers sidebar lies OVER the map container (#R160); the visible map ends at its edge (--lsr-w, the
         width the share panel centres by) */
      let lsr=0; try{ if(document.body.classList.contains('lsr-open')&&!document.body.classList.contains('ws-mode')) lsr=parseFloat(getComputedStyle(document.body).getPropertyValue('--lsr-w'))||0; }catch(_){ lsr=0; }
      const boxes=[]; document.querySelectorAll(CAP_AVOID).forEach(el=>{ const r=vis(el); if(r) boxes.push(r); });
      /* twice: narrowing the caption makes it taller, and the taller row may meet a box the first row did not */
      for(let pass=0;pass<2;pass++){
        const h=capEl.getBoundingClientRect().height||48;
        let lo=M.left+12, hi=M.right-lsr-12; const centre=(lo+hi)/2;
        boxes.forEach(r=>{ if(r.bottom<=M.top+top||r.top>=M.top+top+h) return;   /* not in the caption's row */
          if(r.right<=centre) lo=Math.max(lo,r.right+10); else if(r.left>=centre) hi=Math.min(hi,r.left-10); else lo=Math.max(lo,r.right+10); });
        /* ESTIMATE: under ~200 px a 14 px title wraps every two or three words; then the whole row is taken (the caption
           may cover a box rather than become unreadable — the reader can close it) */
        if(hi-lo<200){ lo=M.left+12; hi=M.right-lsr-12; }
        capEl.style.top=top+'px'; capEl.style.left=Math.round((lo+hi)/2-M.left)+'px'; capEl.style.maxWidth=Math.round(Math.min(CAP_MAX,hi-lo))+'px';
      }
    }catch(_){} }
  function placeSoon(ms){ clearTimeout(placeT); placeT=setTimeout(placeCaption,ms==null?120:ms); }
  /* the document's title: «<title> — <the app's title>» while the map has a title. The app's own title is written by
     js/lang-registry.js on every language change, so the base is whatever it wrote last and the caption is put back in
     front of it (a <title> watcher, only once a caption exists). */
  function syncDocTitle(){ try{
    const now=document.title; if(baseTitle==null||now!==appliedTitle) baseTitle=now;
    const want=cap.title?cap.title+' — '+baseTitle:baseTitle;
    appliedTitle=want; if(now!==want) document.title=want;
    if(cap.title&&!titleWatch&&typeof MutationObserver==='function'){ const te=document.querySelector('title');
      if(te){ titleWatch=new MutationObserver(()=>{ if(document.title!==appliedTitle) syncDocTitle(); }); titleWatch.observe(te,{childList:true,characterData:true,subtree:true}); } }
  }catch(_){} }
  function paintCaption(){
    const has=!!(cap.title||cap.note);
    if(!capEl&&!has){ syncDocTitle(); return; }
    capStyle();
    if(!capEl){ capEl=document.createElement('div'); capEl.id='im-caption'; capEl.setAttribute('role','group');
      const tt=document.createElement('div'); tt.className='imc-t'; const nn=document.createElement('div'); nn.className='imc-n';
      nn.setAttribute('role','button'); nn.tabIndex=0; nn.setAttribute('aria-expanded','false');
      const x=document.createElement('button'); x.type='button'; x.className='imc-x'; x.appendChild(iconNode('close'));
      x.onclick=()=>{ cap.hidden=true; paintCaption(); };
      nn.onclick=()=>{ nn.setAttribute('aria-expanded',String(nn.getAttribute('aria-expanded')!=='true')); };
      capEl.append(tt,nn,x); (document.getElementById('map-container')||document.body).appendChild(capEl);
      window.addEventListener('resize',()=>placeSoon());
      /* a box it keeps clear of appears (a legend's size goes from 0 when its layer comes on), grows or folds, and the
         phone's credit pill wraps: each is watched for its size — a legend made later is picked up when the layers move */
      const ro=typeof ResizeObserver==='function'?new ResizeObserver(()=>placeSoon(60)):null, seen=new WeakSet();
      const watch=()=>{ if(!ro) return; try{ document.querySelectorAll(CAP_AVOID+', #map-credit').forEach(el=>{ if(!seen.has(el)){ seen.add(el); ro.observe(el); } }); }catch(_){} };
      watch(); MapState.on(e=>{ if(e.key==='layers'||e.key==='display'){ watch(); placeSoon(900); } }); }
    capEl.setAttribute('aria-label',t('captionLabel'));
    capEl.querySelector('.imc-x').setAttribute('aria-label',t('captionHide')); capEl.querySelector('.imc-x').title=t('captionHide');
    capEl.querySelector('.imc-t').textContent=cap.title; capEl.querySelector('.imc-n').textContent=cap.note;
    capEl.hidden=!has||cap.hidden;
    syncDocTitle(); placeSoon(0);
  }
  /* set the caption (the share panel's fields, Atlas). Text is cleaned and cut by the codec's own rule, so what the panel
     shows, what the link carries and what the picture prints are the same characters. → the caption now */
  function setCaption(o){ o=o||{};
    const ti=o.title!=null?MapState.captionText(o.title,MapState.TITLE_MAX):cap.title, no=o.note!=null?MapState.captionText(o.note,MapState.NOTE_MAX):cap.note;
    const moved=[]; if(ti!==cap.title){ cap.title=ti; moved.push('title'); } if(no!==cap.note){ cap.note=no; moved.push('note'); }
    if(moved.length){ cap.hidden=false; paintCaption(); moved.forEach(k=>MapState.changed(k)); }
    return { title:cap.title, note:cap.note }; }
  /* the store's two fields. A restore hands the link's value (absent = '', «no caption») — and a new link shows its
     caption again even if the reader hid the previous one */
  MapState.own('title',{ read:()=>cap.title, apply:(v)=>{ const s=MapState.captionText(v,MapState.TITLE_MAX); if(s!==cap.title||cap.hidden){ cap.title=s; cap.hidden=false; paintCaption(); MapState.changed('title'); } } });
  MapState.own('note',{ read:()=>cap.note, apply:(v)=>{ const s=MapState.captionText(v,MapState.NOTE_MAX); if(s!==cap.note||cap.hidden){ cap.note=s; cap.hidden=false; paintCaption(); MapState.changed('note'); } } });
  window.IntMapShare=(function(){
    const L=IntMapLang.pick(()=>HOST.lang);
    let panel=null, styled=false;
    function ensureStyle(){ if(styled) return; styled=true; const s=document.createElement('style');
      s.textContent='#share-panel{position:absolute;z-index:calc(var(--z-sheet) + 150);left:50%;top:80px;transform:translateX(-50%);width:min(440px,calc(100vw - 24px));background:var(--popup-bg);color:var(--text-main);border:1px solid var(--glass-border,rgba(128,128,128,0.2));border-radius:16px;box-shadow:var(--shadow);backdrop-filter:saturate(180%) blur(18px);-webkit-backdrop-filter:saturate(180%) blur(18px);padding:16px 18px;font-size:13px;}'
        +'#share-panel h4{margin:0 0 4px;font-size:15px;font-weight:700;}'
        +'#share-panel .sh-x{position:absolute;top:10px;right:12px;background:none;border:none;color:var(--text-muted);font-size:20px;line-height:1;cursor:pointer;padding:2px 7px;border-radius:8px;}'
        +'#share-panel .sh-x:hover{background:var(--input-bg);color:var(--text-main);}'
        +'#share-panel .sh-row{display:flex;gap:8px;margin-top:12px;}'
        +'#share-panel .sh-url{flex:1;min-width:0;height:40px;padding:0 12px;border-radius:11px;border:1px solid rgba(128,128,128,0.3);background:var(--input-bg);color:var(--text-main);font-size:12px;box-sizing:border-box;}'
        +'#share-panel .sh-btn{flex:0 0 auto;height:40px;padding:0 16px;border:none;border-radius:11px;background:var(--primary-fill);color:#fff;font-size:13px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;transition:transform .08s ease,filter .15s ease;}'
        +'#share-panel .sh-btn.sec{background:var(--input-bg);color:var(--text-main);}'
        +'#share-panel .sh-btn:hover{filter:brightness(1.06);}'
        +'#share-panel .sh-btn:active{transform:scale(0.96);}'
        +'#share-panel .sh-inc{margin-top:13px;font-size:11px;color:var(--text-muted);line-height:1.6;border-top:1px solid rgba(128,128,128,0.16);padding-top:10px;}'
        +'#share-panel .sh-inc b{color:var(--text-main);font-weight:600;}'
        /* (share-embed-distribution) the Link / Embed segmented control (the Embed tab's own fields: js/embed-mode.js TAB_CSS) */
        +'#share-panel .sh-tabs{display:flex;gap:2px;margin:10px 0 10px;padding:2px;border-radius:10px;background:var(--input-bg);}'
        +'#share-panel .sh-tab{flex:1;height:30px;border:none;border-radius:8px;background:none;color:var(--text-muted);font-size:12.5px;font-weight:600;cursor:pointer;}'
        +'#share-panel .sh-tab[aria-selected="true"]{background:var(--popup-bg);color:var(--text-main);box-shadow:0 1px 3px rgba(0,0,0,0.12);}'
        +'#share-panel .sh-tab:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px;}'
        +'#share-panel .sh-pane[hidden]{display:none;}'
        /* (share-simple) the options the first glance does not need, folded under one quiet line */
        +'#share-panel .sh-more{margin-top:12px;border-top:1px solid rgba(128,128,128,0.16);padding-top:8px;}'
        +'#share-panel .sh-more>summary{cursor:pointer;list-style:none;font-size:12.5px;font-weight:600;color:var(--text-muted);padding:4px 0;display:flex;align-items:center;gap:6px;}'
        +'#share-panel .sh-more>summary::-webkit-details-marker{display:none;}'
        +'#share-panel .sh-more>summary::before{content:"";width:6px;height:6px;border-right:1.6px solid currentColor;border-bottom:1.6px solid currentColor;transform:rotate(-45deg);transition:transform .15s ease;margin:0 3px 0 1px;}'
        +'#share-panel .sh-more[open]>summary::before{transform:rotate(45deg);}'
        +'#share-panel .sh-more>summary:hover{color:var(--text-main);}'
        +'#share-panel{max-height:calc(100vh - 96px);overflow-y:auto;}'
        /* (map-postcard) the caption fields above the tabs */
        +'#share-panel .sh-cap{display:flex;flex-direction:column;gap:6px;margin-top:10px;}'
        +'#share-panel .sh-cap-t,#share-panel .sh-cap-n{width:100%;box-sizing:border-box;padding:9px 12px;border-radius:11px;border:1px solid rgba(128,128,128,0.3);background:var(--input-bg);color:var(--text-main);font-family:inherit;font-size:13px;}'
        +'#share-panel .sh-cap-t{height:40px;font-weight:600;}'
        +'#share-panel .sh-cap-n{resize:vertical;min-height:46px;line-height:1.4;}'
        +'#share-panel :is(.sh-cap-t,.sh-cap-n):focus-visible{outline:2px solid var(--primary-color);outline-offset:0;}'
        +'#share-panel .sh-cap-hint{font-size:11px;color:var(--text-muted);line-height:1.4;}'
        +dev().media('#share-panel .sh-cap-t,#share-panel .sh-cap-n{font-size:16px;}')   /* 16 px stops iOS focus-zoom */
        /* (share-embed-distribution) the right Layers sidebar overlays the map container (#R160), and the panel was centred
           on the whole container — at 1280 px with both sidebars open its right third (the Copy and Preview buttons) sat
           under the Layers list and could not be pressed. Centre it on the map that is VISIBLE, the way the other
           overlays read --lsr-w (css/intmap.css body.lsr-open rules). */
        +dev().media('body.lsr-open:not(.ws-mode) #share-panel{left:calc((100% - var(--lsr-w)) / 2);width:min(440px,calc(100% - var(--lsr-w) - 24px));}',true)
        +'@media'+window.IntMapDevice.COMPACT+'{#share-panel{left:8px;right:8px;width:auto;transform:none;top:auto;bottom:calc(var(--sheet-cover, var(--peek-h)) + 12px);}}';
      document.head.appendChild(s); }
    /* ══ (share-embed-distribution) TWO TABS: THE LINK, AND THE SAME LINK AS AN <iframe> ═══════════════
       「他サイトへ埋め込む手段が無い。」 The embed is the share link with `?embed=1`, so both tabs read
       ONE address — link() below, IntMapBookmark.link(), the encoder the address bar is written by —
       and cannot describe two different maps. The Embed tab itself is js/embed-mode.js
       (`createEmbedTab`), fetched the first time this panel opens: a session that never shares
       does not download it, and a normal start-up does not parse it. */
    /* (map-postcard) …AND A THIRD: THE SAME MAP AS ONE PICTURE (js/map-recorder.js `createPostcardTab`, fetched the first
       time the Image tab is shown). Above the tabs, the caption — the title and note the link carries — so the link, the
       embed code and the picture all say it. */
    /* ══ (share-simple) ONE THING AT FIRST GLANCE: THE LINK ══════════════════════════════════════════════════════
       「shareからどちらを押してもShare this viewウィンドウが開くのはちょっときもい。しかも、素人からしたら画面が複雑すぎ。」
       (2026-10-05) The panel opened with a title field, a note field, three tabs, three picture shapes and a picture
       preview all at once — for a reader who wanted a link. Now it opens on the link and its Copy button; the caption,
       the embed and the picture are all still here, under «More options», and open by themselves when a caller asks
       for one of them (Atlas, a size, a caption). Nothing was removed. The Link is no longer a tab: it is always shown. */
    /* (sales-pro-audiences) …AND A FOURTH: THE SAME MAP AS A CITATION (js/map-cite.js `createCiteTab`, fetched the first time the
       Cite tab is shown) — the credit line for a figure, a reference in five styles, the data to cite and, while the era
       borders are drawn, those borders as GeoJSON. It reads the same link() and caption, so the reference opens this view. */
    let tab='link', embedTab=null, embedLoad=null, pcTab=null, pcLoad=null, pcHost=null, capT=0, pcT=0, ciTab=null, ciLoad=null;
    const TABS=['link','embed','image','cite'];
    function link(){ return (window.IntMapBookmark&&window.IntMapBookmark.link)?window.IntMapBookmark.link():location.href; }
    function copyText(btn,text,field,label){ return async()=>{ let ok=false;
      try{ await navigator.clipboard.writeText(text()); ok=true; }catch(_){ try{ field.select(); ok=document.execCommand('copy'); }catch(__){} }
      btn.replaceChildren(iconNode(ok?'check':'warning'),' '+(ok?L('Copied!','コピー完了','Kopiert!','Скопировано!','¡Copiado!'):'Ctrl+C'));
      setTimeout(()=>{ btn.replaceChildren(iconNode('clipboard'),' '+label()); },1900); }; }   /* (icon-system) the copy button's glyph is drawn here; label() is its words */
    function loadEmbedTab(){
      if(!embedLoad) embedLoad=import('./embed-mode.js').then(m=>(embedTab=m.createEmbedTab({ link, t, copy:copyText })))
        .catch(e=>{ embedLoad=null; throw e; });   /* a failed fetch is tried again on the next open, not remembered */
      return embedLoad; }
    function loadPostcardTab(){
      if(!pcLoad) pcLoad=import('./map-recorder.js').then(m=>(pcTab=m.createPostcardTab({ link, t, caption:()=>({ title:cap.title, note:cap.note }), lang:()=>HOST.lang })))
        .catch(e=>{ pcLoad=null; throw e; });
      return pcLoad; }
    function loadCiteTab(){
      if(!ciLoad) ciLoad=import('./map-cite.js').then(m=>(ciTab={ citeNow:m.citeNow, tab:m.createCiteTab({ link, lang:()=>HOST.lang, caption:()=>({ title:cap.title, note:cap.note }), copy:copyText }) }))
        .catch(e=>{ ciLoad=null; throw e; });
      return ciLoad; }
    /* the Cite pane built for the map as it is now */
    function showCite(){ const pane=panel&&panel.querySelector('.sh-pane[data-pane="cite"]'); if(!pane) return Promise.resolve(false);
      return loadCiteTab().then(c=>{ c.tab.render(pane); return true; })
        .catch(()=>{ pane.replaceChildren(iconNode('warning'),' '+L('The citation could not be made','引用を作れませんでした')); return false; }); }
    /* → the picture tab built into the panel's Image pane and a fresh picture made (with `o.size`); the result of make() */
    function showPostcard(o){ const pane=panel&&panel.querySelector('.sh-pane[data-pane="image"]'); if(!pane) return Promise.resolve(null);
      return loadPostcardTab().then(c=>{ if(pcHost!==pane){ pcHost=pane; c.render(pane); } return c.make(o||{}); })
        .catch(()=>{ pane.replaceChildren(iconNode('warning'),' '+t('postcardUnavailable')); return null; }); }
    /* → { url, size, interactive, code } for the current map, or null while the tab's module has not arrived */
    function embed(o){ return embedTab?embedTab.embed(o):null; }
    function close(){ try{ embedTab&&embedTab.stopPreview(); }catch(_){} if(panel) panel.style.display='none'; }
    /* open({ tab:'link'|'embed'|'image'|'cite', size, width, height, interactive, title, note }) — every field optional; the
       callers that pass nothing (the Share menu, the tool sheet, the routing card) get the link tab
       exactly as before. A DOM event handed in by an `onclick=open` is not an options object.
       `title` / `note` (map-postcard) set the caption first, so the link the panel shows already carries them.
       → a Promise that settles once the Embed tab is built — or, on the Image tab, with the picture once it is made
       (Atlas waits for it; the menu does not). */
    function open(o){
      ensureStyle(); o=(o&&typeof o==='object'&&!(typeof Event!=='undefined'&&o instanceof Event))?o:{};
      tab=TABS.indexOf(o.tab)>=0?o.tab:'link';
      if(o.title!=null||o.note!=null) setCaption({ title:o.title, note:o.note });
      const lk=link();
      if(!panel){ panel=document.createElement('div'); panel.id='share-panel'; panel.setAttribute('data-panel','share'); (document.getElementById('map-container')||document.body).appendChild(panel); }
      try{ embedTab&&embedTab.stopPreview(); }catch(_){}
      panel.style.display='block'; pcHost=null;
      const inc=L('Includes: position, zoom, projection, base map, every active layer, time-travel & compare state.',
        '含まれる情報: 位置・ズーム・投影・ベースマップ・選択中の全レイヤー・時刻（タイムトラベル）・比較状態。',
        'Enthalten: Position, Zoom, Projektion, Basiskarte, alle aktiven Ebenen, Zeitreise & Vergleich.',
        'Включено: позиция, зум, проекция, базовая карта, все активные слои, время и режим сравнения.',
        'Incluye: posición, zoom, proyección, mapa base, todas las capas activas, viaje en el tiempo y comparación.');
      panel.innerHTML='<button class="sh-x" title="'+t('close')+'">×</button>'
        +'<h4>'+icon('link')+' '+L('Share this view','このビューを共有','Diese Ansicht teilen','Поделиться видом','Compartir esta vista')+'</h4>'
        +'<div class="sh-pane" data-pane="link">'
          +'<div style="font-size:11.5px;color:var(--text-muted);">'+L('Anyone who opens this link sees the map exactly as you do now.','このリンクを開くと、今あなたが見ている状態がそのまま再現されます。','Wer den Link öffnet, sieht die Karte genau wie Sie jetzt.','Открывший ссылку увидит карту точно как вы сейчас.','Quien abra el enlace verá el mapa tal como lo ves ahora.')+'</div>'
          +'<div class="sh-row"><input class="sh-url" type="text" readonly aria-label="'+L('Share link','共有リンク','Link zum Teilen','Ссылка для общего доступа','Enlace para compartir')+'" value="'+IntMapSafe.html(lk)+'"><button class="sh-btn sh-copy">'+icon('clipboard')+' '+L('Copy','コピー','Kopieren','Копировать','Copiar')+'</button></div>'
          +(navigator.share?('<div class="sh-row"><button class="sh-btn sec sh-native" style="flex:1;">'+icon('share')+' '+L('Share…','共有…','Teilen…','Поделиться…','Compartir…')+'</button></div>'):'')
          +'</div>'
        +'<details class="sh-more"><summary>'+L('More options','その他のオプション')+'</summary>'
          +'<div class="sh-inc" style="margin-top:4px;border-top:none;padding-top:0;">'+inc+'</div>'
          /* (map-postcard) the caption's fields are built below, and their values set as properties — never written into this markup */
          +'<div class="sh-cap"></div>'
          +'<div class="sh-tabs" role="tablist">'
            +'<button class="sh-tab" type="button" role="tab" data-tab="embed">'+t('shareTabEmbed')+'</button>'
            +'<button class="sh-tab" type="button" role="tab" data-tab="image">'+t('shareTabImage')+'</button>'
            +'<button class="sh-tab" type="button" role="tab" data-tab="cite">'+L('Cite','引用')+'</button></div>'
          +'<div class="sh-pane" data-pane="embed" role="tabpanel"></div>'
          +'<div class="sh-pane" data-pane="image" role="tabpanel"></div>'
          +'<div class="sh-pane" data-pane="cite" role="tabpanel"></div></details>';
      const urlEl=panel.querySelector('.sh-url'), embedPane=panel.querySelector('.sh-pane[data-pane="embed"]');
      const capTi=document.createElement('input'); capTi.type='text'; capTi.className='sh-cap-t'; capTi.maxLength=MapState.TITLE_MAX; capTi.enterKeyHint='done';
      capTi.setAttribute('aria-label',t('captionTitle')); capTi.placeholder=t('captionTitlePh'); capTi.value=cap.title;
      const capNo=document.createElement('textarea'); capNo.className='sh-cap-n'; capNo.rows=2; capNo.maxLength=MapState.NOTE_MAX;
      capNo.setAttribute('aria-label',t('captionNote')); capNo.placeholder=t('captionNotePh'); capNo.value=cap.note;
      const capHint=document.createElement('div'); capHint.className='sh-cap-hint'; capHint.textContent=t('captionHint');
      panel.querySelector('.sh-cap').append(capTi,capNo,capHint);
      let built=null;
      /* the link pane is never hidden; the tabs choose between the folded panes, and a fold opened on the link shows the embed */
      const more=panel.querySelector('.sh-more');
      const show=(name)=>{ tab=name; const sel=name==='link'?'embed':name;
        panel.querySelectorAll('.sh-tab').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.tab===sel)));
        panel.querySelectorAll('.sh-pane').forEach(p=>{ if(p.dataset.pane!=='link') p.hidden=(p.dataset.pane!==sel); }); };
      show(tab);
      if(tab!=='link'||o.title!=null||o.note!=null) more.open=true;   /* a caller who asked for the embed, the picture or a caption sees it */
      more.addEventListener('toggle',()=>{ if(!more.open){ try{ embedTab&&embedTab.stopPreview(); }catch(_){} } });
      if(tab==='link'){ try{ urlEl.focus(); urlEl.select(); }catch(_){} }
      panel.querySelector('.sh-x').onclick=close;
      const copyBtn=panel.querySelector('.sh-copy');
      copyBtn.onclick=copyText(copyBtn,()=>link(),urlEl,()=>L('Copy','コピー','Kopieren','Копировать','Copiar'));
      const nb=panel.querySelector('.sh-native'); if(nb) nb.onclick=()=>{ try{ navigator.share({ title:cap.title||'IntMap', text:cap.note||undefined, url:link() }); }catch(_){} };
      /* (map-postcard) a caption edit re-makes everything that says it: the address, the embed code, the picture */
      const onCap=()=>{ clearTimeout(capT); capT=setTimeout(()=>{ setCaption({ title:capTi.value, note:capNo.value });
        try{ urlEl.value=link(); }catch(_){} try{ built&&built.refresh(); }catch(_){}
        if(tab==='image'){ clearTimeout(pcT); pcT=setTimeout(()=>{ showPostcard(); },400); } },250); };
      capTi.addEventListener('input',onCap); capNo.addEventListener('input',onCap);
      capTi.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); onCap(); } });
      panel.querySelectorAll('.sh-tab').forEach(b=>{ b.onclick=()=>{ try{ embedTab&&embedTab.stopPreview(); }catch(_){}
        show(b.dataset.tab); if(b.dataset.tab==='embed'&&built) built.refresh();   /* the map may have moved since the panel opened */
        if(b.dataset.tab==='image') showPostcard();
        if(b.dataset.tab==='cite') showCite(); }; });
      const embedReady=loadEmbedTab().then(c=>{ if(o.tab==='embed') c.embed(o); built=c.render(embedPane); return true; })
        .catch(()=>{ embedPane.replaceChildren(iconNode('warning'),' '+t('embedUnavailable')); return false; });
      if(tab==='image') return showPostcard({ size:o.size });
      if(tab==='cite') return showCite();
      return embedReady;
    }
    /* (sales-pro-audiences) the citation's face for Atlas: open the Cite tab and hand back what it shows — the credit line,
       the references, and (while the era borders are drawn) what a GeoJSON of them holds and what it leaves out, and why.
       It makes no file: the reader presses Save. → { facts, refs, borders } or null */
    function cite(){ return Promise.resolve(open({ tab:'cite' })).then(()=>loadCiteTab()).then(c=>c.citeNow(link(),{ title:cap.title, note:cap.note })).catch(()=>null); }
    /* (map-postcard) the picture's face for Atlas: open the Image tab (caption and shape as asked) and hand back what was
       made — the file name, its size, what it credits, how many legends it carries — or null when it could not be made */
    function postcard(o){ o=o||{}; return Promise.resolve(open({ tab:'image', size:o.size, title:o.title, note:o.note })).then(r=>r||null); }
    /* (share-simple) «Map screenshot» SAVES — it does not open this panel. The same picture the Image tab makes (the map, its
       legends, every data credit, the wordmark and the link — js/map-recorder.js `postcard`, the tab's default shape), written
       to a file at once, and a toast that says so. The panel's Image tab is still the place to choose a shape or add a caption.
       → the postcard's result without its blob ({ ok, name, … } or { ok:false, error }) */
    async function screenshot(o){ o=o||{};
      let r=null;
      try{ const m=await import('./map-recorder.js');
        r=await m.postcard({ size:o.size, title:cap.title, note:cap.note, link:link(), lang:HOST.lang }); }
      catch(_){ r={ ok:false, error:'unavailable' }; }
      if(r&&r.ok){ const a=document.createElement('a'); a.href=r.url; a.download=r.name; a.rel='noopener'; document.body.appendChild(a);
        try{ a.click(); }finally{ a.remove(); }
        try{ HOST.imToast(t('screenshotSaved')); }catch(_){} }
      else { try{ HOST.imToast(r&&r.error==='busy'?t('postcardBusy'):r&&r.error==='not-drawn'?t('postcardNotDrawn'):t('postcardFailed')); }catch(_){} }
      return r?Object.assign({},r,{ blob:undefined }):null; }
    return { open, close, link, embed, caption:(o)=>(o?setCaption(o):{ title:cap.title, note:cap.note }), postcard, screenshot, cite };
  })();
}
