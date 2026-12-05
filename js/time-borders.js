/* ============================================================================
 *  IntMap · Historical borders on the time axis — IntMapTimeBorders  (#R163)
 * ----------------------------------------------------------------------------
 *  Replaces the modern country polygons with the era's ones when the clock moves to a past year
 *  (aourednik/historical-basemaps snapshots), including the era-name index and point-in-polygon lookups.
 *
 *  Moved verbatim out of index.html's DOMContentLoaded closure (#R163). The values it used
 *  to inherit from that closure are now passed in explicitly — see Architecture.md §3.1.
 *   Reassigned at runtime, so read LIVE through HOST (never captured):
 *      currentLang -> HOST.lang
 *  Never rebound, so bound once under the original name:
 *      applyTheme, countryStats, showCountryDetail
 * 
 *  The CSS stays in css/intmap.css; this file adds no <style>.
 * ==========================================================================*/
import { IntMapTime } from './chronos.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { IntMapBorderCoast } from './border-coast.js';
import { jsonWithin, isUnobserved } from './fetch-deadline.js';   /* (hist-era-span-fidelity) the reviewed spans, read under a clock */
import { clockFor } from './proxy-fetch.js';
import { nearestSheet, pickSheet, sheetReach as _reachOf, pieceIn, sheetEpoch, sheetReviews, reviewedClioTitle } from './hist-sheet-pick.js';
import { ptInPoly } from './routing-ops.js';
import * as bus from './bus.js';
import { registerReader, wireLineClick, lineNear, decimalsOf, rowKey, shapesAt, observeBoundarySource } from './border-provenance.js';
/* (hist-modern-admin) where a past date's borders are today's borders, today's line draws them — js/admin-present.js */
import { makeRegion, segmentEvidence, detailedLineCoverage, clipLines, ownPieces, PRESENT_EPS_KM } from './admin-present.js';   /* (border-provenance) the line's own record, on a press */
import { ARCHIVAL_TERRITORY, archivalEdges, archivalFrontiers, archivalStroke, archivalTerritories } from './hist-archival-territory.js';

/* (then-now-card) THE CREDIT OF THE ERA BORDER RECORDS — the chain collectionAt() reads (CShapes 2.0 → OpenHistoricalMap →
   Cliopatria → historical-basemaps, with OSM under OHM). Written once: the main map's two sources below carry it, and so does
   the comparison window's own copy of the borders (js/compare.js `histb`), so a picture of either map credits the same records. */
export const ERA_BORDER_CREDIT='CShapes 2.0 (Schvitz et al.) · OpenHistoricalMap (CC0) · Cliopatria (Seshat Global History Databank, CC BY 4.0) · historical-basemaps (aourednik, GPL-3.0) · © OpenStreetMap contributors (ODbL) · Congo: A.-J. Wauters, J.-L. Goffart, Belgian colonial map collections';

/* ══ (#R700) `Base (Gloss)` — ONE DECOMPOSITION, READ BY THE PAGE AND BY THE BUILD ═════════════
   ⚠⚠⚠ THE BRACKET IS NOT DROPPED HERE, AND THAT IS THE WHOLE POINT. Two records write a trailing
   "(…)" and they mean OPPOSITE things. data/cshapes.js writes a gloss the reader never sees —
   `_csName` below strips "(Malagasy)" before it labels anything — so scripts/histnames/records.mjs
   asks the name table about the STRIPPED spelling, because that is what is drawn. The era
   snapshots write a polity AND its possessor in the same punctuation, and `_eraLocName` has since
   #R110 localized the two halves separately and put them back together, so what the reader sees is
   「セイロン（オランダ）」 and never 「セイロン」. A census that simply dropped the bracket for the
   era record would therefore look up a spelling no reader is ever shown — the cshapes error
   pointing the other way.
   ⇒ SO THE RULE IS PUBLISHED AS WHAT IT IS: a split, and the join that puts the halves back. Both
   sides read it from here — `_eraLocName` and `hnEraGloss` below, and scripts/histeras/census.mjs
   through the node harness that evaluates this file — so the build cannot end up restating a rule
   the page owns (#R536's cost; the shape of js/outbreaks.js `IntMapWhoDonName`, #R660).
   ⚠ THE JOIN OWNS THE PUNCTUATION, PER LANGUAGE — Japanese brackets are full-width, and that is a
   property of the label, not of the caller. */
export const IntMapEraName={
  /** «Ceylon (Dutch)» → {base:'Ceylon', gloss:'Dutch'}; anything else → null. */
  split:function(nm){ var m=/^(.+?)\s*\(([^)]+)\)\s*$/.exec(String(nm==null?'':nm).trim()); return m?{base:m[1].trim(),gloss:m[2].trim()}:null; },
  /** The label the reader sees, from the two localized halves. */
  join:function(base,gloss,lang){ return String(base)+((lang==='jp')?'（'+gloss+'）':' ('+gloss+')'); },
  /* ⚠ THE POSSESSOR IS PUT BACK IN EVERY LANGUAGE, TRANSLATED WHERE IT CAN BE AND CARRIED AS THE
     SOURCE WROTE IT WHERE IT CANNOT (CONSTITUTION §7). Dropping it would hand the reader a label
     naming a different thing from the one the map drew — «セイロン» is not the shape on screen.
     `baseNames` is a language→name object (the row data/histnames.json holds for the BASE);
     `glossFor(gloss, lang)` is the possessor lookup the caller owns (`_COLONIZER`), and a falsy
     answer means the upstream's own word rides through untouched. */
  compose:function(nm,baseNames,glossFor,codes){
    var p=this.split(nm); if(!p||!baseNames) return null;
    var out={en:String(nm)}, any=false, i, lg, lb, lc;
    for(i=0;i<codes.length;i++){ lg=codes[i]; if(lg==='en') continue;
      lb=baseNames[lg]; if(!lb) continue;
      lc=(glossFor&&glossFor(p.gloss,lg))||p.gloss;
      out[lg]=this.join(lb,lc,lg); any=true; }
    return any?out:null; }
};
/* (module-graph) imported by js/atlas-era-highlight.js and scripts/histeras/census.mjs; this publication remains for the console and the browser specs */
globalThis.IntMapEraName=IntMapEraName;

export function timeBorders(HOST){
  /* ⚠ (#R245) THE HISTORICAL NAMES THIS FILE HOLDS ARE TUPLES, AND THEY GO THROUGH THE REGISTRY.
     `LA` is `IntMapLang.pickArgs()` — it returns the array it is given, so the data is unchanged and
     the file now contains ordinary CALLS that every translation instrument reads; `_LTB.arr(x)` is
     `pick()` itself, so a language past the five positional slots reaches its inline table keyed by
     the English name instead of falling to English for ever (#R244's eleventh shape). */
  const LA=IntMapLang.pickArgs();
  const _LTB=IntMapLang.pick(()=>HOST.lang);
  /* (#R178) module state, not renderer state — it was map.__imtbClick (see data-layers.js) */
  let _clickWired=false;
  /* (#R707) the popup for a shape upstream did not name — module state for the same reason, and it
     is closed rather than left behind whenever the collection under it stops being what is drawn. */
  let _blankPop=null;
  function _blankClose(){ try{ if(_blankPop&&_blankPop.remove) _blankPop.remove(); }catch(_){} _blankPop=null; }
 const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */

  /* (#R170) "Is it safe to addSource/addLayer right now?" — the app-wide predicate declared in index.html.
     A function DECLARATION so nested closures above this line can call it (no TDZ). Falls back to the old
     isStyleLoaded() test only if the host is somehow absent. */
  function _imCanDraw(){ try{ return !!HOST.canDraw(); }catch(_){ try{ return !!GE().ready(); }catch(__){ return false; } } }
  /* ══ ⚠⚠⚠ (#R421) THIS FUNCTION WAS CALLED FOUR TIMES AND DEFINED NOWHERE ═══════════════════════
     `whenStyleReady()` is #R140's fix for 「歴史的国境が表示されない・再読み込みで治る」: when the style is
     mid-load, `apply()` and `go()` are supposed to DEFER and repaint once it is ready, instead of
     giving up and leaving the era borders absent until a reload. It lives in js/data-layers.js as a
     MODULE-LOCAL function, and #R163 moved this file out of the index.html closure where the name
     used to resolve — so from that round on all four call sites threw `ReferenceError: whenStyleReady
     is not defined`. MEASURED on this build before the fix: 6 uncaught rejections per boot, and the
     retry has therefore never once run. Three of the four sites are inside `try{}catch(_){}`, which is
     exactly why it stayed silent: the catch swallowed the ReferenceError and looked like "no retry
     needed". ⚠ A mechanism that throws on its first line is not a weaker safety net — it is none.
     It was then written here as a copy of the canonical one — listen + poll + hard-resolve after ~6 s.
     ⚠ The copy and its deadline are gone: the wait is the engine's (GE().whenCanDraw()), the one
     js/data-layers.js uses too, and it resolves only when canDraw() is true. A deadline that answers
     «ready» to a style that is not handed the add to a renderer that throws «Style is not done
     loading.» and left nothing to retry (dev-notes/2026-09-26-restored-layer-before-style.md). */
  function whenStyleReady(){ return GE().whenCanDraw(); }
  const applyTheme=HOST.applyTheme, countryStats=HOST.countryStats, showCountryDetail=HOST.showCountryDetail;
  /* (hist-border-same-look) every layer this module draws the era with — ONE list, read by `clear()` below
     and by js/app-body.js `_applyBorders` (via `layerIds`), which each kept a hand-typed copy; a casing
     added to one copy and not the other would have stayed on screen after the clock returned to Now. */
  const _STROKE_LAYERS=['imtb-casing','imtb-line','imtb-now-casing','imtb-now-line','imtb-approx-label'];
  const _DRAWN_LAYERS=['imtb-fill',..._STROKE_LAYERS,'imtb-lbl','imtb-lbl2'];
  return (function(){
    if(!GE().hasRenderer()||!GE().hasRenderer()||!IntMapTime) return {};
    /* (#R349) 1815 and 1880 are new. The clock's floor moved to 1850 (js/chronos.js) and CShapes —
       the YEARLY source below — starts at 1886, so without these two the whole of 1850-1885 had no
       era polygons at all and would have rendered the PRESENT-DAY world under a 19th-century year.
       They are the only two the upstream repo has in that reach (re-read 2026-09-07: world_1815 and
       world_1880 exist, nothing between them does).
       ⚠ (#R518) AND THAT IS NOW THE FALLBACK'S JOB ONLY. 1850-1885 had its own day-exact bundle
       (data/hist-borders.js, `hbFC` below — and #R690 widened that bundle down to 1689), so these
       snapshots answer that window only when it fails
       to load — exactly the role they already played above 1886. What they must never again be is
       the ANSWER: `nearest()` sends every year of 1850-1885 to world_1880, because the 1815/1880
       switch is at the midpoint 1847.5 and the floor is 1850, so 1815 is unreachable from the clock
       and 1850 was drawn with the borders of 1880 — one frame for thirty-six years. */
    /* ══ ⚠⚠⚠ (#R604) THE LIST WAS TWELVE BECAUSE THE CLOCK STOPPED AT 1850, NOT BECAUSE UPSTREAM
       HAS TWELVE. #R604 lowered the floor to year 1 so the era SUBDIVISIONS could be asked for in any
       century (js/chronos.js), and the first thing that showed was this: `nearest(1500)` found no
       snapshot at or below 1500, returned the earliest it had — 1815 — and the map drew the
       Congress of Vienna, labelled 1500, in Bavaria and Prussia and the Austrian Empire. Measured on
       screen before the fix. A boundary nobody surveyed for that year, wearing the authority of a
       drawn line, is what CONSTITUTION §「偽物・ハリボテ禁止」 forbids, and lowering the floor is what
       made it reachable.
       ⚠ THE ANSWER WAS ALREADY IN THE SOURCE. Re-read 2026-09-10 (`GET
       api.github.com/repos/aourednik/historical-basemaps/contents/geojson`, filtering `world_*.geojson`):
       the repo publishes THIRTY-SEVEN snapshots, from year 100 to 2010. Every one of the twenty-four
       below 1815 was fetched and parsed here the same day — all present, all the same shape, 204 to
       1,946 features each. The old note beside this list («world_1815 and world_1880 exist, nothing
       between them does») was true and is still true: it was answering about the 1850-1885 window,
       which is the only window anyone had asked about.
       ⚠ SO THE ERROR IS NOW THE DATASET'S OWN GRANULARITY, NOT THE LIST'S. A year in the deep past is
       answered by a snapshot at most ~50 years away (century steps before 1000, and 1279/1492/1530/
       1715/1783 where upstream chose to be finer). Years 1-99 are below the oldest snapshot and take
       world_100, which is that dataset's resolution there rather than a jump past anything it holds.
       ⚠ RE-MEASURE, DO NOT EDIT BY HAND: the list is what upstream publishes, so if it grows, read it
       from the repo's own directory rather than adding the one year somebody happened to notice. */
    /* ⚠ (#R679) THIS LIST IS NOW THE FALLBACK'S, NOT THE REACH. What the map can answer is
       data/hist-eras.js, which carries all 53 including the seventeen before the common era; these
       thirty-six are the file names the remote path can still ask `raw.githubusercontent` for when
       that bundle fails to load. Do not add to it by hand — it is what upstream published as plain
       decimal years, and the bundle is what upstream published. */
    const YEARS=[100,200,300,400,500,600,700,800,900,1000,1100,1200,1279,1300,1400,1492,1500,1530,
                 1600,1650,1700,1715,1783,1800,1815,1880,1900,1914,1920,1930,1938,1945,1960,1994,2000,2010];
    /* (own-fetch-relay) raw.githubusercontent.com answers the page itself (200 + Access-Control-Allow-Origin:*, measured
       2026-09-25 for world_1900.geojson), so the public CORS relays that stood behind it are gone — they only ever
       added a third party between the reader and the file. */
    const PROX=[x=>x];
    const HB=()=>window.IntMapHistBundles;
    const epochMemo=()=>HB()?.epochMemo?.() || new Map();
    const cache=epochMemo(); let active=false, shownY=null, seq=0, shownCorr=false;   /* (#R106) shownCorr = the display-year state of the shown sheet — the Tibet merge, and (hist-era-span-fidelity) which names the reader's year withholds (see _eraState) */
    /* (#R410) the YEAR the reader is on (shownY is the SNAPSHOT key, and one aourednik snapshot answers many
       years), and the collection currently on the source — the two things a re-tag of the labels needs. */
    let shownYear=null, shownFC=null, shownBase=null;
    let _provWhen=null;   /* (border-provenance) the instant go() was last asked for — the date the card reads the shapes at */
    let _drawnWhen=null;   /* (sales-pro-audiences) the instant the collection ON SCREEN answers — set only when it is applied, so a reader of the shapes (js/border-extract.js) is never handed the next instant while its collection is still loading */

    // Share the accepted dated geometry independently of its paint visibility.
    // Toggling a tier cannot change the other tier's course.
    const frontierObservers=new Set();
    let paintedEraStroke=null, paintedModernStroke=null, frontierRevision=0, sharedFrontierCourse=null;
    function announceFrontierStroke(previous){
      const day=paintedEraStroke?.day ?? null;
      if(!frontierObservers.size) return;
      frontierRevision++;
      for(const {applies,listener} of frontierObservers){
        if((day!=null&&applies(day))||(previous!=null&&applies(previous))) {
          try{ listener(day,previous); }catch(_) {}
        }
      }
    }
    function clearFrontierStroke(){
      const previous=paintedEraStroke?.day;
      paintedEraStroke=paintedModernStroke=sharedFrontierCourse=null;
      if(previous!=null) announceFrontierStroke(previous);
    }
    function setEraStroke(fc,stroke=_strokeFor(fc)){
      const previous=paintedEraStroke;
      const day=_drawnWhen==null?null:_whenYmd(_drawnWhen), reference=stroke.features;
      if(sharedFrontierCourse?.reference===reference && sharedFrontierCourse.day===day)
        stroke={...stroke,features:sharedFrontierCourse.features};
      try{ GE().layers.setSourceData('imtb-ln-src',stroke); }
      catch(error){ clearFrontierStroke(); throw error; }
      if(day==null){ clearFrontierStroke(); return; }
      const modern=paintedModernStroke?.fc===fc&&paintedModernStroke.day===day?paintedModernStroke.features:null;
      if(previous?.day===day&&previous.fc===fc&&previous.era===stroke.features&&previous.modern===modern) return;
      paintedEraStroke={fc,day,reference,era:stroke.features,modern};
      announceFrontierStroke(previous?.day);
    }
    function acceptSharedFrontierCourse(day,reference,features){
      const current=paintedEraStroke;
      if(!current||current.day!==day||current.reference!==reference||current.era===features) return;
      const ink=_BC().strokedOnce({type:'FeatureCollection',features});
      sharedFrontierCourse={day,reference,features:ink.features};
      repaintFrontierReference(current);
    }
    function repaintFrontierReference({fc,reference}){
      setEraStroke(fc,{type:'FeatureCollection',features:reference});
    }
    function acceptFrontierDay(when){
      const day=_whenYmd(when), previous=paintedEraStroke;
      if(!previous||previous.fc!==shownFC||previous.day===day) return;
      if(paintedModernStroke?.fc===shownFC&&paintedModernStroke.day===previous.day)
        paintedModernStroke={...paintedModernStroke,day};
      paintedEraStroke={...previous,day};
      if(sharedFrontierCourse?.day===previous.day) {
        sharedFrontierCourse=null;
        repaintFrontierReference(previous);
      } else announceFrontierStroke(previous.day);
    }
    function frontierStrokesAt(day){
      const rendered=paintedEraStroke;
      const L=GE().layers;
      if(!active||!rendered||rendered.day!==day||rendered.fc!==shownFC||
        !L.hasSource('imtb-ln-src')||!L.has('imtb-line')) return null;
      const modern=rendered.modern?.length&&L.hasSource('imtb-now-src')&&L.has('imtb-now-line');
      return {polities:new Set(rendered.fc.features.map(f=>f.properties?._gw??f.properties?._qid).filter(id=>id!=null)),
        strokes:modern?rendered.era.concat(rendered.modern):rendered.era,reference:rendered.reference,
        witness:modern&&_prTiles?.fc===rendered.fc?_prTiles.witness:rendered.reference,revision:frontierRevision};
    }
    function onFrontierStrokes(applies,listener){
      const observer={applies,listener}; frontierObservers.add(observer);
      return ()=>frontierObservers.delete(observer);
    }
    /* (chronos-prefetch) the receipt (js/chronos.js `drawn`) is an OBSERVATION of the hand-over, so it can never cost the hand-over: a clock that does not take receipts (an older build, a test's partial clock) leaves the borders drawn exactly as before. */
    function _receipt(when){ try{ if(typeof IntMapTime.drawn==='function') IntMapTime.drawn('borders',when); }catch(_){} }
    /* (hist-coverage-expansion) the sheet a COMPOSED collection draws its last layer from — `shownY` is
       the composition's key then, a string, and the sentence still has to name the sheet's year */
    let shownSheet=null;
    /* (#R94o) CLOSEST snapshot, not just the closest ≤ year — so a mid-gap year like 1910 shows the 1914 borders
       (Japan's southern Sakhalin/Karafuto, held since 1905) instead of the staler 1900, i.e. borders change at the
       gap midpoint, roughly halving how long a year is shown with the "wrong" borders. A FORWARD jump is only
       taken across a MODEST gap (≤ MAXGAP yr); the huge 1960→1994 gap keeps the earlier snapshot so the 1980s
       never render a post-Soviet world (the faithful state DATES already live in IntMapHistStates). */
    const nearest=(y,years)=>nearestSheet(y,(years&&years.length)?years:YEARS,CS_MIN);
      /* the rule lives in js/hist-sheet-pick.js (the gate calls the same function). ⚠ (#R349/#R518) MAXGAP GUARDS A FALLBACK, NOT A SOURCE — so it does not apply below CShapes.
         These snapshots now run ONLY when the bundle for the band failed to load (data/cshapes.js
         above 1886, data/hist-borders.js from 1689 to 1885), and the guard is there so that degraded
         mode never answers 1980 with the post-Soviet 1994 map. Below CS_MIN the gap between the two
         available snapshots is 65 years wide — exactly what would trip the guard — and refusing the
         forward jump would answer a degraded 1875 with the Congress-of-Vienna map, sixty years stale,
         for no gain. */

    /* ===== (#R117) DAY-EXACT borders 1886–2019 from CShapes 2.0 (Schvitz et al. 2022, ETH Zürich — international
       borders with per-feature validity DATES). Self-hosted simplified copy (data/cshapes.js, ring-pooled).
       aourednik snapshots remain the automatic FALLBACK (and nothing else about that path was removed).
       ══ (#R421) …AND UNTIL NOW THE DATES WERE THROWN AWAY AT THE LAST STEP ═══════════════════════
       「歴史国境の更新ペースをさらに細かくして。理想は月日単位。特に20s前半が荒い。」 The selector below
       asked "was this feature alive on JULY 1 of `year`?" — one sample per calendar year — even though
       every record carries `sy,sm,sd → ey,em,ed`. Measured on the shipped bundle: 710 records span
       365 DISTINCT transition dates but only 104 distinct years, so the July-1 convention discarded
       ~72% of the border changes IntMap already had on disk. 1920 is the worst year in the file —
       13 transition dates (Tartu 1/12, Sèvres 7/23, Bessarabia 10/28, …) collapsing to 5 genuinely
       different worlds, of which July 1 showed exactly ONE.
       ⚠ THE CLOCK AND THE MAP DISAGREED, TOO. `IntMapTime.setYear(y)` sets JUNE 15 (chronos.js), and
       for 1920 the June-15 world has 166 entities while the July-1 world has 167 — so the year slider
       drew a world sixteen days ahead of the instant it claimed to be showing. Reading the clock's own
       Y-M-D removes the second convention instead of reconciling it.
       ⚠ LOCAL getters, not `e.iso`. `ymdISO` is `toISOString()` = UTC, so a date picked as 1920-10-28
       east of Greenwich would arrive here as 10-27 — the user would name a date and get the day before.
       `e.year` is already `getFullYear()` (local); the month and day now come from the same place. */
    const CS_MIN=1886, CS_MAX=2019;
    /* (#R421) every instant on which the world changes, as sortable YYYYMMDD ints. Both edges: a record's
       START, and the day AFTER its END (a state that vanishes with no successor record still ends an epoch).
       Built once, lazily, off the same bundle the polygons come from — no second source to drift. */
    let _csBnd=null;
    const _ymd=(y,m,d)=>y*10000+m*100+d;
    /* ══ (border-stepper-every-record) EVERY RECORD THE MAP DRAWS FROM SAYS, WHEN IT OPENS, WHERE IT CHANGES ══════════
       The stepper (`changeAfter` / `changeBefore` / `changeDates`) and the precision a change is printed with
       (`changePrecision`) used to name each record's edge list one by one. The list missed one: the coast pieces
       (data/hist-coast-snap.js) are judged again where the sheet the map shows changes, so 1 July 150 and 151 draw
       Han, Mahan, the Goths … tens of km² apart — and 151 was in no list, so `‹ ›` stepped over it
       (dev-notes/2026-10-08-hist-product.md §2; scripts/build-polity-arcs.mjs filled the hole for itself).
       So a record whose loader asks the job for its edges registers them HERE, with the precision its dates are
       stated at, and the readers walk the register. A record added later is stepped through by registering, not by
       remembering to edit two readers. `precision` null: the record states no dates of its own (a coast piece
       begins and ends where its parent row or sheet does), and the year-based reading below answers. */
    const _EDGES=new Map();
    const _edgesOpened=(rec,precision,keys)=>{ _EDGES.set(rec,{keys:keys||[],precision}); return keys; };
    /* ⚠ (hist-bundles-off-main) THE LIST IS COMPUTED WHERE THE RECORD IS. The bundle lives on another
       thread now (js/hist-bundles.js) and the page holds only the records it has drawn, so «every
       start and every day-after-an-end» is asked of the thread that holds every record — `csLoad`
       awaits it once, and this returns what it answered. The rule itself (inclusive end → the day
       AFTER it is the edge) is the job's `edges` with end:'inclusive'. */
    function csBounds(){ return _csBnd||[]; }
    /* the epoch a date falls in = the last boundary at or before it. Two dates inside one epoch share a
       cache key, so scrubbing a quiet decade re-renders NOTHING while 1920 now steps thirteen times. */
    /* (#R518) the search itself, once — the OpenHistoricalMap record below asks the same question of its own
       boundary list, and a second copy of a binary search is a second place for it to be wrong. */
    /* the last edge at or before `t`, or null when every edge is after it (unlike _epochIn, which answers the first) */
    function _lastAtOrBefore(b,t){ if(!b.length||b[0]>t) return null; return _epochIn(b,t); }
    function _epochIn(b,t){ let lo=0,hi=b.length-1,ans=b.length?b[0]:t;
      while(lo<=hi){ const mid=(lo+hi)>>1; if(b[mid]<=t){ ans=b[mid]; lo=mid+1; } else hi=mid-1; }
      return ans; }
    /* ⚠ (wave4-refine) THE CACHE KEY OF A RECORD THAT MAY BE ASKED OUTSIDE ITS EDGES. `_epochIn` answers the FIRST edge for
       an instant before every edge, so an instant before a record's reach shared the key of its first epoch: measured
       2026-11-16, reading 1 July 3399 BC and then 122,999 BC drew Cliopatria's Sumerian City-States 119,600 years below
       Cliopatria's first row, and reading them the other way round cached the empty answer of 122,999 BC under that key
       and drew NO Cliopatria at 3399 BC — what the map drew depended on the order it was asked in. Before the first edge
       nothing of the record is in force, which is one state of its own ('pre'); before the edges are known, the instant
       itself is the key. */
    function _epochKey(b,t){ if(!b||!b.length) return 't'+t; return b[0]>t?'pre':String(_epochIn(b,t)); }
    function csEpoch(d,y,m,dd){
      const t=_ymd(y,m,dd), from=_epochIn(csBounds(d),t);
      const reviewed=_lastAtOrBefore(_EDGES.get('shared-courses')?.keys||[],t);
      return reviewed==null?from:Math.max(from,reviewed);
    }
    /* ══ (hist-bundles-off-main) THE THREE COUNTRY RECORDS ARE OPENED THROUGH js/hist-bundles.js ════
       They were <script> tags, so the first travel evaluated a 13-34 MB literal on the thread that
       paints. The bundle is fetched, parsed and asked on another thread now; `_csD` is the page's
       MIRROR of it — the same shape, holding only the records and rings some instant has needed — so
       everything below that reads `d.feats[i]` and `d.rings[ri]` reads the same objects as before.
       ⚠ What needs EVERY record (which are in force, where the epochs change) is asked of the handle,
       never walked here: the mirror is sparse. A failed open resolves null and is not remembered, so
       the next call reads again (the old `onerror` did the same). */
    let _csD=null,_csP=null,_csH=null; const _csGeom=new WeakMap();
    function csLoad(){ if(_csD) return Promise.resolve(_csD); if(_csP) return _csP;
      _csP=Promise.resolve().then(()=>HB().open({file:'data/cshapes.js',global:'__CSHAPES'}))
        .then(h=>h?h.edges('inclusive',_ymd(CS_MIN,1,1),_ymd(CS_MAX,12,31)).then(b=>{ _csBnd=_edgesOpened('cshapes','day',b); _csH=h; _csD=h.data; return _csD; }):null)
        .catch(()=>null)
        .then(d=>{ if(!d) _csP=null; return d; });
      return _csP; }
    /* era display names: gwcode → ordered [before, name] rules (the first rule whose `before` the reader's
       date has not reached wins); null name = default (the CShapes name with any "(…)" gloss stripped).
       "(UK)/(France)…" suffixes reuse the existing coloniser-suffix localization. This is the R117 歴史国家拡充
       curation table.
       ══ ⚠⚠⚠ (hist-fidelity-sweep) `before` IS AN INSTANT, AND THE RECORD SAYS WHICH DAY OF THE YEAR IT IS ══
       The table was written in YEARS and compared as `y<before`, so every change was read as happening on
       1 January. MEASURED 2026-10-02 on 1960-06-15: «Dahomey», «Niger», «Cote d'Ivoire» and «Nigeria» were
       drawn without their coloniser — 7 to 15 weeks before 1960-08-01 · 08-03 · 08-07 · 10-01 — and «India»
       stood un-bracketed from 1947-01-01 to 08-14. Of the 123 dated rules, 81 fall in a year in which
       CShapes ITSELF starts a new record for that gwcode: the record states the day.
       ⇒ a bare year Y means «this gwcode's record boundary in Y» (`_csBefore`): the drawn record is asked
       whether it began before Y and ends in Y (the change is still ahead) or began in Y (it is behind). A
       year in which the record has NO boundary keeps the 1-January reading — the table's own precision,
       which `npm run check:histfidelity --report` lists as such rather than inventing a day for it.
       A year with TWO boundaries cannot say which it means, so it is written [y,m,d], and that day must be
       one of the record's own — the gate evaluates `_csName` on both sides of every boundary.
       ⚠ The reason for a rule is the curated fact's, not this function's: Hawaii's republic ended with the
       1898 annexation, which is where the record's first row begins (1898-08-12, the transfer of sovereignty — scripts/cshapes/review.json hawaii-annexation-1898) — the old «1899» drew a
       republic over ground the record itself had already annexed. */
    /* ══ ⚠⚠ (marketing-engine) A STATE'S NAME IS NOT WRITTEN BEFORE THE STATE ══════════════════════════════
       260, 265, 731 and 732 were named «West Germany», «East Germany», «North Korea», «South Korea» from the
       first day the record draws them — 1945-05-08 and 1945-08-15 — while the record ITSELF starts a new row
       on the day each state began: 1949-09-21, 1949-10-05, 1948-09-09, 1948-08-15. Before that the ground was
       under occupation (the western zones, the Soviet zone, the US and Soviet zones of Korea) and is named
       that way, in the «Land (Occupier)» form the 1945 sheet already uses for the zones («Germany (USA)»).
       ⚠ The record's day governs (the gate holds every dated rule to it): the Federal Republic's Basic Law
       is of 1949-05-23 and the GDR of 1949-10-07; CShapes dates them 09-21 and 10-05, and no day is invented. */
    /* (clio-year-page-findings) «Land (Power)» names the power that governed the ground, whatever the legal form —
       colony, protectorate under a native ruler (Tunisia (France) from 1881), mandate (Iraq (UK)), occupation (Korea (USA)).
       Reviewed 2026-10-07 for 651 «Egypt (UK)» from 1886: Britain governed Egypt from the occupation of 1882 (Tel el-Kebir,
       13 September 1882; the army of occupation and the Consul-General, Cromer 1883–1907); the protectorate of
       1914-12-18 changed the legal form (it ended Ottoman suzerainty), not who governed — so the rule stands, and the
       record's own row of 1914-12-18 is not a change of this name.
       (era-names-by-day) 365 «Soviet Union» ends on 1991-12-21, the Alma-Ata Protocol («with the formation of the
       Commonwealth of Independent States, the USSR ceases to exist») and the record's own edge; the bare 1992 it replaced
       drew «Soviet Union» to 31 December, past the formal dissolution of 26 December as well. */
    const _CS_ERA={
      2:[[9999,'United States']], 3:[[9999,'Alaska (USA)']], 4:[[1894,'Kingdom of Hawaii'],[1898,'Republic of Hawaii'],[9999,'Hawaii (USA)']],
      6:[[1899,'Puerto Rico (Spain)'],[9999,'Puerto Rico (USA)']], 31:[[1973,'Bahamas (UK)']], 51:[[1962,'Jamaica (UK)']],
      52:[[1962,'Trinidad and Tobago (UK)']], 53:[[1966,'Barbados (UK)']], 65:[[9999,'Guadeloupe (France)']], 66:[[9999,'Martinique (France)']],
      80:[[1981,'British Honduras (UK)']], 110:[[1966,'British Guiana (UK)']], 115:[[1975,'Dutch Guiana (Netherlands)'],[9999,'Suriname']],
      120:[[9999,'French Guiana (France)']], 205:[[1937,'Irish Free State'],[9999,'Ireland']],
      255:[[9999,'Germany']], 260:[[1949,'Germany (Western Allies)'],[1990,'West Germany'],[9999,'Germany']], 265:[[1949,'Germany (USSR)'],[9999,'East Germany']],
      325:[[9999,'Italy']], 343:[[9999,'North Macedonia']], 360:[[9999,'Romania']],
      365:[[1923,'Russia'],[[1991,12,21],'Soviet Union'],[9999,'Russia']], 370:[[9999,'Belarus']],
      395:[[1918,'Iceland (Denmark)'],[1944,'Iceland (Denmark)'],[9999,'Iceland']],
      404:[[1974,'Portuguese Guinea (Portugal)'],[9999,'Guinea-Bissau']], 411:[[1968,'Spanish Guinea (Spain)'],[9999,'Equatorial Guinea']],
      420:[[1965,'Gambia (UK)']], 432:[[[1960,6,20],'French Sudan (France)'],[9999,'Mali']], 433:[[1960,'Senegal (France)']],
      434:[[1960,'Dahomey (France)'],[1975,'Dahomey'],[9999,'Benin']], 435:[[1960,'Mauritania (France)']],
      436:[[1960,'Niger (France)']], 437:[[1960,"Cote d'Ivoire (France)"]], 438:[[1958,'French Guinea (France)'],[9999,'Guinea']],
      439:[[1960,'Upper Volta (France)'],[1984,'Upper Volta'],[9999,'Burkina Faso']],
      451:[[1961,'Sierra Leone (UK)']], 452:[[1957,'Gold Coast (UK)'],[9999,'Ghana']],
      461:[[1960,'French Togoland (France)'],[9999,'Togo']], 471:[[1960,'French Cameroons (France)'],[9999,'Cameroon']],
      475:[[1960,'Nigeria (UK)']], 481:[[1960,'Gabon (France)']], 482:[[1960,'Ubangi-Shari (France)'],[9999,'Central African Republic']],
      483:[[1960,'Chad (France)']], 484:[[1960,'French Congo (France)'],[9999,'Congo']],
      490:[[1908,'Congo Free State'],[1960,'Belgian Congo (Belgium)'],[1971,'Democratic Republic of the Congo'],[1997,'Zaire'],[9999,'Democratic Republic of the Congo']],
      500:[[1962,'Uganda (UK)']], 501:[[1920,'British East Africa (UK)'],[1963,'Kenya (UK)'],[9999,'Kenya']],
      510:[[1919,'German East Africa'],[1961,'Tanganyika (UK)'],[1964,'Tanganyika'],[9999,'Tanzania']],
      511:[[1964,'Sultanate of Zanzibar']], 515:[[9999,'Ruanda-Urundi (Belgium)']],
      521:[[1960,'British Somaliland (UK)']], 522:[[1977,'French Somaliland (France)'],[9999,'Djibouti']],
      530:[[1937,'Abyssinia'],[9999,'Ethiopia']],
      531:[[1941,'Eritrea (Italy)'],[1952,'Eritrea (UK)'],[1993,'Eritrea (Ethiopia)'],[9999,'Eritrea']],
      540:[[1975,'Angola (Portugal)']], 541:[[1975,'Mozambique (Portugal)']],
      551:[[1964,'Northern Rhodesia (UK)'],[9999,'Zambia']], 552:[[1965,'Southern Rhodesia (UK)'],[1980,'Rhodesia'],[9999,'Zimbabwe']],
      553:[[[1964,7,6],'Nyasaland (UK)'],[9999,'Malawi']], 560:[[1961,'Union of South Africa'],[9999,'South Africa']],
      565:[[1916,'German South-West Africa'],[1990,'South West Africa (South Africa)'],[9999,'Namibia']],
      570:[[1966,'Basutoland (UK)'],[9999,'Lesotho']], 571:[[1966,'Bechuanaland (UK)'],[9999,'Botswana']],
      572:[[1968,'Swaziland (UK)'],[2018,'Swaziland'],[9999,'Eswatini']],
      580:[[1960,'Madagascar (France)'],[9999,'Madagascar']], 581:[[1975,'Comoros (France)']], 585:[[9999,'Reunion (France)']],
      590:[[1968,'Mauritius (UK)']], 600:[[1912,'Morocco'],[[1956,3,2],'Morocco (France)'],[9999,'Morocco']],
      615:[[1962,'Algeria (France)']], 616:[[1956,'Tunisia (France)']],
      620:[[1943,'Libya (Italy)'],[1951,'Libya (UK)'],[9999,'Libya']], 625:[[1956,'Anglo-Egyptian Sudan'],[9999,'Sudan']],
      630:[[9999,'Iran']], 640:[[1923,'Ottoman Empire'],[9999,'Turkey']], 645:[[[1932,10,3],'Iraq (UK)'],[9999,'Iraq']],
      651:[[1922,'Egypt (UK)'],[9999,'Egypt']], 652:[[1946,'Syria (France)']], 660:[[1943,'Lebanon (France)']],
      663:[[1946,'Transjordan (UK)'],[1949,'Transjordan'],[9999,'Jordan']], 665:[[9999,'Mandatory Palestine']],
      678:[[1967,'Yemen'],[1991,'North Yemen'],[9999,'Yemen']], 680:[[9999,'South Yemen']], 681:[[9999,'Aden (UK)']],
      694:[[1971,'Qatar (UK)']], 696:[[1971,'Trucial Oman (UK)'],[9999,'United Arab Emirates']],
      698:[[1970,'Muscat and Oman'],[9999,'Oman']], 703:[[9999,'Kyrgyzstan']],
      710:[[9999,'China']], 713:[[1945,'Taiwan (Japan)'],[1950,'Taiwan (China)'],[9999,'Taiwan']],
      730:[[1897,'Korea (Joseon)'],[1910,'Korean Empire'],[9999,'Korea (Japan)']],
      731:[[1948,'Korea (USSR)'],[9999,'North Korea']], 732:[[1948,'Korea (USA)'],[9999,'South Korea']],
      750:[[1947,'India (UK)'],[9999,'India']],
      775:[[1948,'Burma (UK)'],[1989,'Burma'],[9999,'Myanmar']],
      780:[[1948,'Ceylon (UK)'],[1972,'Ceylon'],[9999,'Sri Lanka']], 781:[[1965,'Maldives (UK)']],
      800:[[1939,'Siam'],[9999,'Thailand']],
      811:[[1953,'Cambodia (France)'],[1976,'Cambodia'],[1990,'Kampuchea'],[9999,'Cambodia']],
      812:[[1953,'Laos (France)']], 815:[[1887,'Annam'],[9999,'Vietnam (France)']],
      816:[[1977,'North Vietnam'],[9999,'Vietnam']], 817:[[9999,'South Vietnam']],
      820:[[1957,'Malaya (UK)'],[1964,'Malaya'],[9999,'Malaysia']],
      823:[[9999,'North Borneo (UK)']], 824:[[1946,'Sarawak'],[9999,'Sarawak (UK)']],
      830:[[1964,'Singapore (UK)'],[9999,'Singapore']], 835:[[1984,'Brunei (UK)']],
      840:[[1899,'Philippines (Spain)'],[1946,'Philippines (USA)'],[9999,'Philippines']],
      850:[[1950,'Dutch East Indies'],[9999,'Indonesia']],
      851:[[1963,'Dutch New Guinea (Netherlands)'],[9999,'West Irian (Indonesia)']],
      860:[[1976,'Portuguese Timor (Portugal)'],[2000,'East Timor (Indonesia)'],[9999,'East Timor']],
      910:[[1975,'Papua and New Guinea (Australia)'],[9999,'Papua New Guinea']],
      911:[[1906,'Papua (UK)'],[9999,'Papua (Australia)']], 912:[[1920,'German New Guinea'],[9999,'New Guinea (Australia)']],
      930:[[9999,'New Caledonia (France)']], 940:[[1978,'British Solomon Islands (UK)'],[9999,'Solomon Islands']],
      950:[[1970,'Fiji (UK)']], 960:[[9999,'French Polynesia (France)']],
      3461:[[9999,'Bosnia (Austria-Hungary)']], 3462:[[9999,'Herzegovina (Austria-Hungary)']],
      4781:[[9999,'Lagos Colony (UK)']], 4782:[[9999,'Oil Rivers Protectorate (UK)']],
      4783:[[9999,'Southern Nigeria (UK)']], 4784:[[9999,'Northern Nigeria (UK)']],
      5518:[[9999,'North-Eastern Rhodesia (UK)']], 5519:[[9999,'North-Western Rhodesia (UK)']],
      6511:[[9999,'Gaza (Egypt)']], 6631:[[9999,'West Bank (Jordan)']],
      7020:[[9999,'Emirate of Bukhara']], 7030:[[9999,'Khanate of Khiva']],
      7351:[[9999,'Karafuto (Japan)']], 9401:[[9999,'German Solomon Islands']],
      /* (cshapes-review-findings) not a CShapes unit: scripts/cshapes/review.json `units` — the Nansei Islands under United
         States administration, 1946-01-29 to 1972-05-14, drawn apart from Japan by the reviewed `ground` verdicts */
      7401:[[9999,'Ryukyu Islands (USA)']],
      /* (cshapes-review-cuts) not a CShapes unit: scripts/cshapes/review.json `units` — the Klaipėda (Memel) Territory under the
         High Commissioner of the Allied Powers, 1920-02-15 to 1923-02-18, cut out of Lithuania by the reviewed `cuts` */
      3681:[[9999,'Memel Territory (Allies)']]
    };
    /* is the reader's instant `t` (YYYYMMDD) still before a rule's `before`, given the record `row` drawn at
       `t`? [y,m,d] is an instant as written. A bare year is the record's boundary in that year (see the
       note on the table): a row that began before the year and ends inside it has the change still ahead;
       a row that began inside it has it behind. A row with no edge in that year — or no row at all (a
       year-only caller) — reads the year as 1 January, the precision the table states. */
    function _csBefore(cut,t,row){
      if(Array.isArray(cut)) return t<_ymd(cut[0],cut[1],cut[2]);
      const y0=_ymd(cut,1,1), y1=_ymd(cut+1,1,1);
      if(t<y0) return true; if(t>=y1) return false;
      if(row){ const rs=_ymd(row[2],row[3],row[4]), re=_ymd(row[5],row[6],row[7]);
        if(rs<y0&&re>=y0&&re<y1) return true; }
      return false; }
    function _csName(nm,gw,y,m,d,row){ const rules=_CS_ERA[gw];
      const t=_ymd(y,(m>=1&&m<=12)?m:7,(d>=1&&d<=31)?d:1);   /* no month = the July-1 sample csFC has always meant */
      if(rules){ for(const r of rules){ if(_csBefore(r[0],t,row)) return r[1]; } }
      return String(nm||'').replace(/\s*\([^)]*\)\s*$/,''); }   /* default: drop the "(…)" gloss (e.g. "Madagascar (Malagasy)") */
    /* ══ ⚠⚠ (marketing-next) A NAME CAN CHANGE INSIDE AN EPOCH, SO THE CACHE KEY CARRIES THE NAME'S INSTANT TOO ═══════
       A collection is cached by the record's EPOCH (`csEpoch` — the last day the record changes), and `csFC` writes each
       NAME for the instant it was BUILT at. A bare-year rule above whose year holds no boundary of that record reads the
       year as 1 January (`_csBefore`) — a day that is not an epoch edge. So the name followed whichever day of the epoch
       was asked FIRST. MEASURED 2026-10-03 on the instantiated module: 490's rule turns «Democratic Republic of the
       Congo» into «Zaire» on 1971-01-01, the epoch runs to 1971-08-14 (Bahrain begins the next one), and with an earlier
       day of the epoch asked first, 1971-08-14 was labelled «Democratic Republic of the Congo»; asked fresh, «Zaire» —
       the map's name depended on the reader's path, and «Zaire» appeared on the day Bahrain did. ⇒ every 1 January a
       bare-year rule can turn on is a second axis of the key (`_csNameKey`): two instants share a collection only when
       they share both the record's epoch and the rules' year. The list is DERIVED from _CS_ERA (a rule added there is
       in it), and an [y,m,d] rule needs nothing — the gate holds it to a record edge. */
    const _csNameCuts=(()=>{ const s=new Set(); for(const g in _CS_ERA) for(const r of _CS_ERA[g]) if(typeof r[0]==='number'&&r[0]<9999) s.add(_ymd(r[0],1,1)); return [...s].sort((a,b)=>a-b); })();
    /* ══ (cshapes-review-findings) …AND SO CAN A REVIEWED NOTE ══════════════════════════════════════════════════════════
       data/cshapes.js carries the reviewed findings' notes (`review.notes`, written by scripts/build-cshapes.mjs --review
       from scripts/cshapes/review.json) with the span each one speaks for, and `_csNotesOn` hangs a note on the outline it
       names while the instant is inside that span. A span need not start on a record edge — the Korean Empire is drawn
       for the six days CShapes already calls a colony (1910-08-23..28), and 08-23 is no longer an edge of the record —
       so the note's first day and the day after its last are cuts of the same axis as the name rules'. Read from the
       bundle when it arrives; nothing here lists a date. */
    let _csCutsOf=null,_csCuts=null;
    function _csCutList(){ if(!_csD) return _csNameCuts; if(_csCutsOf===_csD&&_csCuts) return _csCuts;
      const s=new Set(_csNameCuts);
      try{ for(const n of ((_csD.review&&_csD.review.notes)||[])){ if(!Array.isArray(n.s)||!Array.isArray(n.e)) continue;
        s.add(_ymd(n.s[0],n.s[1],n.s[2])); const a=new Date(Date.UTC(n.e[0],n.e[1]-1,n.e[2]+1)); s.add(_ymd(a.getUTCFullYear(),a.getUTCMonth()+1,a.getUTCDate())); } }catch(_){}
      _csCutsOf=_csD; _csCuts=[...s].sort((a,b)=>a-b); return _csCuts; }
    function _csNameKey(t){ let ans=0; for(const k of _csCutList()){ if(k<=t) ans=k; else break; } return ans; }
    /* the reviewed note that speaks for this code at this instant, as two plain strings (a rendered feature's
       properties are flattened to scalars, so an object would reach the card as text) */
    function _csNoteOf(gw,t){ try{ for(const n of ((_csD&&_csD.review&&_csD.review.notes)||[])){
        if(n.gw!==gw) continue; const a=_ymd(n.s[0],n.s[1],n.s[2]), b=_ymd(n.e[0],n.e[1],n.e[2]);
        if(a<=t&&t<=b) return { _csNoteEn:String(n.en||''), _csNoteJp:String(n.jp||'') }; }
      }catch(_){} return null; }
    /* hung on the collection `csFC` built for the instant `t` (its properties are its own, made in that call) —
       `csFC` decides which records are in force and stays that one question */
    function _csNotesOn(fc,t){ try{ for(const f of ((fc&&fc.features)||[])){ const n=_csNoteOf(f.properties&&f.properties._gw,t); if(n) Object.assign(f.properties,n); } }catch(_){} return fc; }
    /* ══ (#R531) WHICH EDGES OF AN OUTLINE ARE BORDER ═════════════════════════════════════════════
       data/border-coast.js marks, for every pooled ring of BOTH bundles, the runs that are a
       boundary between polities rather than the record's own copy of the coastline. The measurement,
       the rule and the one constant in it are in scripts/build-border-coast.mjs; here it is only read.
       ⚠ IT IS OPTIONAL. Without it every ring is stroked whole — which is what shipped before this
       round, and is what the aourednik fallback still gets, since there is no build step to mark a
       collection fetched from GitHub at the moment it is drawn.
       ⚠ THE CLOSED RING IS THE INDEX. data/cshapes.js repeats a ring's first point and
       data/hist-borders.js does not, so a run [a,b] is read off the ring CLOSED — the same walk the
       marks were measured on. Reading it off the raw ring would slide every run by one on one of the
       two records. */
    /* ⚠ DECLARED HERE, ABOVE THE ONLY THING THAT CLEARS THEM (#R505): a `const` further down the
       module would be in its temporal dead zone for `bcLoad`'s onload if the marks ever arrived
       during evaluation. */
    let _csLn=new WeakMap(), _hbLn=new WeakMap();
    /* ⚠ (#R564) THE READING OF THE MARKS MOVED TO js/border-coast.js, AND NOTHING ELSE MOVED WITH IT.
       #R564 had to do the same thing to the SUBDIVISION record (js/time-admin1.js), and copying the
       loader, the mark lookup and the ring slicer across would have put one fact in two files. The
       rule and the constant are still scripts/build-border-coast.mjs's; the loading, the late-arrival
       notice and the ring→LineString slice are now one owner's. These six names stay because they are
       what this file reads them by — they are the CALL, not a second copy. */
    const _BC=()=>IntMapBorderCoast;
    function bcLoad(){ try{ return _BC().load(); }catch(_){ return Promise.resolve(null); } }
    function _bcMarks(set){ try{ return _BC().marks(set); }catch(_){ return null; } }
    const _closedRing=r=>_BC().closedRing(r);
    const _ringLines=(ring,mark)=>_BC().ringLines(ring,mark);
    const _lineGeom=(d,idx,marks)=>_BC().lineGeom(d,idx,marks);
    const _wholeLines=(fc,t)=>_BC().wholeLines(fc,t);
    /* (hist-border-same-look) what `imtb-line` is handed: the outline with every shared edge struck once
       (js/border-coast.js `strokedOnce`). Neighbouring countries cut their common border from both rings. */
    const _strokeFor0=(fc,t)=>{ const local=_localOf.get(fc), source=local?.source||fc, v=_linesFor(source,t);
      const nodes=continuity?.nodes && source.features.some(f=>_csRings.has(f.geometry)) ? continuity.nodes : null;
      let once=v;
      try{ once=_BC().strokedOnce(v,nodes); }catch(_){}
      const drawn=local ? localCourses.draw(once.features,local.applied) : once.features;
      // Bilateral refinements may insert vertices into an ordinary segment.
      // A digitized shared exterior has already supplied both layers' vertices.
      const archive=v.features.filter(isArchivalStroke);
      return archive.length ? {...once,features:archive.concat(drawn.filter(f=>!isArchivalStroke(f)))} :
        local ? {...once,features:drawn} : once;
    };
    /* ══ (hist-modern-admin) TODAY'S LINE WHERE THE DATE'S BORDERS ARE TODAY'S ══════════════════════════════════════
       「今と同じにもかかわらず…変な感じになってる」 — measured 2026-11-16 at 1950-06-15 on the Pyrenees (unchanged since
       1868): the era line ran 0.56 km from today's at the median, 1.79 km at p90 and 8.25 km at worst. The rule is the
       subdivisions' (js/admin-present.js): where every polity in force is still in force today (`_open`), the border
       is drawn by today's supply (`borders-only-line`'s features, read back out of the tiles on screen) and the era
       outline is clipped away there; within PRESENT_EPS_KM of a polity that has since changed, the era record draws.
       Offline (no present-day tiles) nothing is handed over. */
    let _pr={fc:null,region:null}, _prTiles=null, _prT=0;
    const _csRings=new WeakMap();
    let continuity=null, continuityPending=null, localCourses=null;
    /* (hist-border-continuity) js/border-same-place.js — today's line wherever the date's line lies where today's does.
       Read with the ledger, when a past date is first drawn: it is not on the start-up path. */
    let samePlace=null, SAME_PLACE_RECORDS=null, statedOtherwise=null;
    const _localOf=new WeakMap(), _patched=new WeakMap();
    const _archiveOf=new WeakMap(), _archiveCollections=new WeakMap();
    const archival=archivalTerritories(file=>import('./data-door.js').then(({loadData})=>loadData(file)));
    const isArchivalStroke=f=>f.properties?._rec===ARCHIVAL_TERRITORY;
    const archivalCredit=source=>[source.title,source.licence].filter(Boolean).join(' · ');
    const archivalEvidence=({source,evidence})=>({kind:'era',precision:'approximate',source:archivalCredit(source),
      survey:source.url,...(evidence?.url&&{dateSource:evidence.url}),...(evidence?.review&&{review:evidence.review})});
    function readArchival(entries,sources){
      return Promise.all(entries.map(({id,file,read})=>
        observeBoundarySource(sources,{id,file,kind:'shapes'},read)
          .then(rows=>{
            const edges=archivalEdges(rows);
            for(const precision of ['day','month','year']){
              const keys=edges.filter(([,p])=>p===precision).map(([key])=>key);
              if(keys.length) _edgesOpened(ARCHIVAL_TERRITORY+':'+id+':'+precision,precision,keys);
            }
            return {id,file,rows};
          })
          .catch(error=>({id,file,error}))));
    }
    function loadContinuity(){
      if(continuity) return Promise.resolve(continuity);
      if(!continuityPending){
        const url='data/cshapes-continuity.json';
        continuityPending=Promise.all([
          jsonWithin(url,clockFor(url),undefined,{idle:true}),
          import('./hist-country-courses.js').then(module=>module.countryCourses),
          import('./border-same-place.js').then(module=>{ ({samePlace,SAME_PLACE_RECORDS,statedOtherwise}=module); }).catch(()=>null)
        ]).then(([data,countryCourses])=>{
            if(data&&data.rings&&Array.isArray(data.reviews)){
              continuity=data;
              localCourses=countryCourses(data.localCourses||[]);
              _edgesOpened('shared-courses','day',[...new Set(data.reviews.map(r=>r.effective).concat(localCourses.edges))].sort((a,b)=>a-b));
            }
            return continuity;
          })
          .catch(()=>null).finally(()=>{ continuityPending=null; });
      }
      return continuityPending;
    }
    function _prRegion(fc){
      if(!fc) return null;
      if(_pr.fc===fc && _pr.ledger===continuity) return _pr.region;
      const local=_localOf.get(fc), t=_tOf.get(fc), source=local?.source||fc;
      const features=(source.features||[]).filter(f=>!(f.properties&&f.properties._coastSnap));
      const base=makeRegion(features);
      const at=features.some(f=>_csRings.has(f.geometry)) ?
        segmentEvidence(features,continuity,t,f=>_csRings.get(f.geometry)) : null;
      const archiveOwners=new Set(features.filter(f=>_archiveOf.has(f.geometry)).map(f=>_GW2ISO[f.properties._gw]).filter(Boolean));
      const mask=(x,y,proof)=>local?.applied.find(entry=>entry.proof.phase==='before'&&entry.c.holds?.(x,y))?.c||
        localCourses?.mask(x,y,proof?.sides,t);
      const records=at ? localCourses?.records.filter(c=>!c.faces) : null;
      const approximate=(x,y)=>{
        if(at?.approximateAt?.(x,y)) return true;
        if(!records?.some(c=>c.window.holds(x,y))) return false;
        const review=mask(x,y,at(x,y));
        return !!review && !local?.applied.some(entry=>entry.c===review);
      };
      const region={ empty:base.empty&&!at, at, mask,
        localCuts:records?.length?(a,b)=>{
          let cuts;
          for(const c of records){
            const boundary=c.window.breaks(a,b);
            if(boundary?.length) cuts=cuts ? cuts.concat(boundary) : boundary;
          }
          return cuts;
        }:null,
        approximate,

        modernAt:(x,y,properties,a,b)=>{
          if(archiveOwners.has(properties?.adm0_l)||archiveOwners.has(properties?.adm0_r)) return false;
          const e=at?.(x,y);
          if(mask(x,y,e)) return false;
          if(e?.kind==='continuous'){
            if(!properties?.adm0_l&&!properties?.adm0_r) return true;
            const course=at.courseAt(x,y);
            if(!course||!a||!b) return false;
            const forward=(b[0]-a[0])*(course.b[0]-course.a[0])+(b[1]-a[1])*(course.b[1]-course.a[1]);
            if(!forward) return false;
            const left=_GW2ISO[forward>0?course.left:course.right], right=_GW2ISO[forward>0?course.right:course.left];
            return (!left||!properties.adm0_l||properties.adm0_l===left) && (!right||!properties.adm0_r||properties.adm0_r===right);
          }
          return !e?.review && base.modernAt(x,y);
        } };
      if(fc===shownFC) _pr={fc,ledger:continuity,region};
      return region;
    }
    const _strokeFor=(fc,t)=>{
      const tiles=_prTiles?.fc===fc?_prTiles:null;
      /* (hist-border-continuity) where the date's line lies where today's does, today's piece is on `imtb-now-src`
         and the record's piece is gone from what is stroked here (`_presentNow` decided both at once) */
      const v=tiles?.same&&(t==null||t===_tOf.get(fc))?{type:'FeatureCollection',features:tiles.same.era}:_strokeFor0(fc,t);
      const region=_prRegion(fc);
      const approximate=region?.at?.approximateAt;
      if(!tiles?.near&&!approximate&&!region.localCuts) return v;
      // The evidence and the loaded tiles can end at different positions inside a
      // single historical edge. Keep its uncovered portion until a tile arrives.
      const breaks=(a,b)=>{
        const local=tiles?.near?.mayCover(a,b);
        const limits=region.localCuts?.(a,b);
        if(!local&&!approximate?.mayCover(a,b)) return limits;
        const evidence=region.at?.breaks(a,b);
        const ends=local&&tiles.near.breaks(a,b);
        return (limits||[]).concat(evidence||[],ends||[]);
      };
      const legacy=v.features.filter(f=>!isArchivalStroke(f));
      const refinements=clipLines(legacy,(x,y,properties)=>{
        if(properties?.course) return true;
        if(coveredByDetail(tiles,region,x,y)) return false;
        return (region.approximate||approximate)?.(x,y)?'approximate':true;
      },breaks);
      return {type:'FeatureCollection',features:v.features.filter(isArchivalStroke).concat(refinements)};
    };
    /* (hist-border-continuity) where a record states a change the geometry cannot see, nothing is handed over by
       position: a dated local course, and a reviewed instrument not yet in force — unless the instrument itself states
       that the line it replaced lay within the tolerance (js/border-same-place.js `statedOtherwise`). The gate
       (scripts/hist-border-continuity.mjs `excludedAt`) asks the same questions. */
    function _sameExcluded(region){
      const stated=statedOtherwise(region.at,localCourses,_tOf.get(shownFC),PRESENT_EPS_KM);
      return (x,y)=>!!region.mask?.(x,y,region.at?.(x,y)) || stated(x,y);
    }
    function coveredByDetail(tiles,region,x,y){
      if(!tiles?.near?.(x,y) || region.mask?.(x,y,region.at?.(x,y))) return false;
      const course=region.at?.courseAt?.(x,y);
      if(course) return tiles.near(x,y,(lng,lat)=>{
        const source=region.at.courseAt(lng,lat);
        return source?.ring===course.ring && source.j===course.j;
      });
      return !region.at?.(x,y)?.sides && region.modernAt(x,y) && tiles.near(x,y,(lng,lat)=>!region.at?.courseAt?.(lng,lat));
    }
    function sameTileLines(before,after){
      if(before.length!==after.length) return false;
      return before.every((old,i)=>{
        const next=after[i],a=old.geometry.coordinates,b=next.geometry.coordinates;
        if(a.length!==b.length) return false;
        const p=old.properties,q=next.properties,keys=Object.keys(p);
        if(keys.length!==Object.keys(q).length||keys.some(k=>p[k]!==q[k])) return false;
        return a.every((v,j)=>v[0]===b[j][0]&&v[1]===b[j][1]);
      });
    }
    function _presentNow(){ try{
      if(!active||!shownFC||!GE().layers.hasSource('imtb-now-src')) return;
      const C=GE().coords, L=GE().layers, region=_prRegion(shownFC);
      const lines=C.querySourceFeatures('ofm',{sourceLayer:'boundary',filter:['all',['==',['get','admin_level'],2],['!=',['get','maritime'],1]]})||[];
      const pieces=ownPieces(lines);
      // Style idle fires after our own setData as well as after a tile arrives. Update both supplies
      // only on an actual change in today's lines, retaining the era stroke across tile misses.
      if(_prTiles?.fc===shownFC && _prTiles.ledger===continuity && _prTiles.matcher===samePlace && sameTileLines(_prTiles.pieces,pieces)) return;
      const cuts=(a,b)=>(region?.at?.breaks(a,b)||[]).concat(region?.localCuts?.(a,b)||[]);
      const proven=region&&!region.empty?region.modernAt:null;
      const now=proven?clipLines(pieces,proven,cuts):[];
      /* (hist-border-continuity) …and the rest of today's lines, wherever the date's line lies where they do. The
         complement is cut at the same points, so no stretch of today's line is offered twice. One pixel's length is
         the finest step worth comparing (js/border-same-place.js `stepKm`). */
      const rest=proven?clipLines(pieces,(x,y,p,a,b)=>!proven(x,y,p,a,b),cuts):pieces;
      const zoom=GE().camera?.get?.()?.zoom;
      const witness=now.length||(samePlace&&region&&rest.length)?_strokeFor0(shownFC).features:null;
      const same=samePlace&&region&&rest.length?samePlace(witness,rest,{epsKm:PRESENT_EPS_KM,stepKm:isFinite(zoom)?40075/(512*2**zoom):0,
        excluded:_sameExcluded(region),eligible:f=>SAME_PLACE_RECORDS.has(f.properties?._rec)}):null;
      const used=same?.matchedKm?same:null, drawn=used?.modern.length?now.concat(used.modern):now;
      _prTiles={fc:shownFC,ledger:continuity,matcher:samePlace,pieces,features:drawn,same:used,near:drawn.length?detailedLineCoverage(drawn):null,witness:drawn.length?witness:null};
      L.setSourceData('imtb-now-src',{type:'FeatureCollection',features:drawn});
      paintedModernStroke={fc:shownFC,day:_drawnWhen==null?null:_whenYmd(_drawnWhen),features:drawn};
      if(L.hasSource('imtb-ln-src')) setEraStroke(shownFC);
    }catch(_){} }
    const _presentSoon=()=>{ clearTimeout(_prT); _prT=setTimeout(_presentNow,60); };
    try{ GE().events.on('idle',()=>{ if(active) _presentSoon(); }); }catch(_){}
    /* (hist-border-refine) the course redraws (data/hist-courses.js) hold only while their fact does, so a line
       depends on the date as well as the collection: lines are memoised per collection AND per course epoch, and a
       composed collection remembers the instant it was composed for (`_tOf`) */
    const _courseEp=t=>{ try{ return _BC().courseEpoch(t); }catch(_){ return -1; } };
    const coursesLoad=()=>{ try{ _BC().loadCourses(); }catch(_){} };
    const _tOf=new WeakMap();
    /* (#R711) Marks/detail arrival changes only the currently drawn line. Dropping the
       year cache did not repaint anything (_applyBorders only controls visibility), and
       also made currentFC() lose the territory already on screen. Keep those identities
       and polygons, invalidate only line memos, and read shownFC at notification time so
       a response from an earlier date cannot put that date back on the map. */
    try{ _BC().onArrive(()=>{ _csLn=new WeakMap(); _hbLn=new WeakMap(); _lnOf=new WeakMap();
      if(active&&shownFC){ try{ if(GE().layers.hasSource('imtb-ln-src')) setEraStroke(shownFC); }catch(_){} }
    }); }catch(_){}
    /* `_rec`: the record that drew the line — js/border-same-place.js compares only a record whose position it measured */
    const _lineFeat=(g,gw,rec,qid)=>({type:'Feature',geometry:g,properties:Object.assign(
      gw==null?{}:{_gw:gw},qid?{_qid:qid}:{},rec?{_rec:rec}:{})});
    /* ⚠ THE OUTLINE HANGS OFF THE COLLECTION, NOT ON IT. A `fc._lines` property would ride inside
       every `setSourceData('imtb-src', fc)` — structured-cloned to the worker with the polygons it
       duplicates, and walked by js/geo-command-log.js's deep-equal (#R520). A WeakMap keyed by the
       same collection the year cache holds carries it without touching what is sent. */
    let _lnOf=new WeakMap();
    const _lineRecordOf=new WeakMap();   /* original polygon object -> bundle record; corrected geometry has no entry */
    /* (border-provenance) polygon object -> the row that drew it, for every record (the line memo above is only the two
       that are line-run sources). A shape re-composed by `_correctEra` is a new object and so has no entry, which is
       exactly the truth the card states for it. */
    const _rowOf=new WeakMap();
    function _linesFor(fc,t){ if(t==null) t=_tOf.has(fc)?_tOf.get(fc):null; const ep=_courseEp(t);
      let byEp=_lnOf.get(fc); if(!byEp){ byEp=new Map(); _lnOf.set(fc,byEp); } let v=byEp.get('*')||byEp.get(ep); if(v) return v;
      const feats=[],other=[],archives=[];
      for(const f of (fc.features||[])){
        /* (coast-snap-gaps) never stroked: every edge of a snap piece is the sea or its parent's own line */
        if(f.properties&&f.properties._coastSnap) continue;
        const archive=f.geometry&&_archiveOf.get(f.geometry);
        if(archive){ archives.push(archive); continue; }
        const rec=f.geometry&&_lineRecordOf.get(f.geometry);
        if(rec){ const g=_lineGeom(rec[0],rec[1],_bcMarks(rec[2])); if(g) feats.push(_lineFeat(g,f.properties?._gw,rec[2]==='cs'?'cshapes':'ohm',f.properties?._qid)); }
        else other.push(f);
      }
      if(other.length) feats.push(..._wholeLines({type:'FeatureCollection',features:other},t).features);
      const features=archives.length ? archives.map(r=>r.stroke).concat(archivalFrontiers(feats,archives)) : feats;
      v={type:'FeatureCollection',features}; byEp.set(ep,v); return v;
    }
    function _csGeomOf(d,idx){ let g=_csGeom.get(d.feats[idx]); if(g) return g;
      const polys=d.feats[idx][8].map(poly=>poly.map(ri=>d.rings[ri]));
      g=(polys.length===1)?{type:'Polygon',coordinates:polys[0]}:{type:'MultiPolygon',coordinates:polys};
      _csGeom.set(d.feats[idx],g); _csRings.set(g,d.feats[idx][8]); _lineRecordOf.set(g,[d,idx,'cs']); _rowOf.set(g,{sourceRow:d.feats[idx],rec:'cshapes',d,i:idx,bundle:_csH&&_csH.file}); return g; }
    function _csLineOf(d,idx){ if(_csLn.has(d.feats[idx])) return _csLn.get(d.feats[idx]);
      const g=_lineGeom(d,idx,_bcMarks('cs')); _csLn.set(d.feats[idx],g); return g; }
    async function csFC(d,year,mon,day){ const feats=[],lines=[];
      /* (#R421) `mon`/`day` absent = the old July-1 sample, kept so the aourednik-fallback and any
         year-only caller still get a defined instant rather than January 1. */
      const M=(mon>=1&&mon<=12)?mon:7, D=(day>=1&&day<=31)?day:1, t=_ymd(year,M,D);
      /* active ON that date: started at or before it, and not yet ended (CShapes end dates are
         INCLUSIVE) — asked of the thread that holds every record; the rows it names are on the mirror
         when it answers, in the record's own order */
      const ix=await _csH.at(t,'inclusive'); d=_csH.view?.(ix)||d;
      for(const i of ix){ const f=d.feats[i];
        const NAME=_csName(f[0],f[1],year,M,D,f);   /* (hist-fidelity-sweep) the instant and the drawn record: a change falls on the record's day, not on 1 January */
        /* (#R695) CShapes names are bare English; the table is what makes 1886-2019 readable in
           anything else. `_gw` is untouched — it is the record's identifier, not a name. */
        const i18=hnFor('cshapes',NAME,null,null);
        /* (hist-modern-admin) `_open`: the row is still in force on the last day CShapes covers (CS_MAX-12-31) — and on the
           day after, this file hands the map to today's borders itself (`modernAt`), so the record and the app together
           say this polity's border has not moved since. js/admin-present.js reads it. */
        const geometry=_csGeomOf(d,i);
        const _open=(f[5]>CS_MAX||(f[5]===CS_MAX&&f[6]===12&&f[7]>=31))?1:0;
        feats.push({type:'Feature',geometry,properties:Object.assign({NAME:NAME,name:NAME,_gw:f[1],_open},i18?{_i18n:i18}:{})});
        const lg=_csLineOf(d,i); if(lg) lines.push(_lineFeat(lg,f[1],'cshapes')); }
      const fc={type:'FeatureCollection',features:feats};
      _tOf.set(fc,t);
      _lnOf.set(fc,new Map([['*',{type:'FeatureCollection',features:lines}]]));   /* (#R531) what `imtb-line` strokes — the same at every date ('*'): CShapes and OHM are never redrawn */
      return fc; }
    /* ══ (#R518) …AND BELOW CShapes, THE SAME MACHINERY ON A SECOND RECORD ═════════════════════════
       「1850–1885の国境を本気で埋めて」 The clock's floor is 1850 (js/chronos.js) and CShapes begins on
       1886-01-01, so the thirty-six years between them had NO bundled polygons at all — not "coarse
       ones", none. `nearest()` answered every single one of them with the same remote aourednik file,
       world_1880 (1815 is unreachable: the switch is at the midpoint 1847.5, below the floor), so
       1850 was drawn with the borders of 1880 and the whole era was ONE FRAME.
       data/hist-borders.js is OpenHistoricalMap's admin_level=2 boundaries for exactly that window,
       into the same ring-pooled shape data/cshapes.js has, written by scripts/build-hist-borders.mjs.
       ⚠ ITS SIZE IS STATED ONCE, IN THE #R690 PARAGRAPH BELOW. This sentence carried a second copy
       of it until #R701 — #R518's figures, in the present tense, eleven lines above the paragraph
       holding the current ones, stale from the round that widened the window. Nothing saw it because
       `histb-count` asked only whether a LINE named the record, and the name was on the line above.
       ⚠ ITS END DATE IS EXCLUSIVE AND CShapes' IS NOT. Measured on the source: 151 of the 180
       consecutive same-entity successions in this window have `end_date === the successor's
       start_date`, so reading it the CShapes way would draw both polygons on the changeover day.
       `hbFC` is therefore `s <= t < e` and `csFC` is `s <= t <= e`, and `hbBounds` takes the end
       AS a boundary where `csBounds` takes the day after it. The two are not interchangeable.
       ══ ⚠⚠⚠ (#R690) …AND THE RECORD WAS NEVER A 19th-CENTURY ONE. THE WINDOW WAS. ═════════════════
       「1850年より前の国境を、スナップショットから日単位の記録へ」 Measured on the source: 2,101 of its
       3,985 admin_level=2 relations END before 1850 — 53% of what OHM publishes was BELOW the window
       #R518 cut, and every one of those years was answered by data/hist-eras.js instead, whose
       snapshots are 100 years apart below AD 1000 and 30-70 apart above it. The bundle now runs to
       1689: 1,411 records, 881 transition dates, 164-216 polities on any 15 June of it.
       ⚠⚠⚠ AND 1689 IS DERIVED, NOT CHOSEN — scripts/build-hist-borders.mjs measures it and writes it
       into the bundle as `window[0]`. OHM's deep end is THIN (at AD 100 it is thirteen polities over
       6% of the land), so the builder asks the record next door how much land a WORLD takes —
       data/cshapes.js draws 12,895-14,660 deg² — and keeps only the years where this record covers
       as much. 1688 covers 9,371 deg²; 1689 covers 11,314. Below that the snapshot series keeps
       answering, exactly as it did for the whole era before #R518.
       ⚠ HB_MIN BELOW IS A COPY OF THAT DERIVED FLOOR, and the only reason it is spelled here at all
       is that `go()` has to decide whether to open a 34 MB bundle BEFORE it can read the bundle's
       own window. tests/history-era-borders-checks.test.mjs (#R690) holds the two equal; the bundle is the
       canonical one. */
    const HB_MIN=1689, HB_MAX=1885;
    let _hbD=null,_hbP=null,_hbBnd=null,_hbH=null; const _hbGeom=new WeakMap();
    /* (hist-bundles-off-main) opened like data/cshapes.js above, and for the same reason; the end is
       EXCLUSIVE here, so the edge is the end itself (the job's end:'exclusive') */
    function hbLoad(){ if(_hbD) return Promise.resolve(_hbD); if(_hbP) return _hbP;
      _hbP=Promise.resolve().then(()=>HB().open({file:'data/hist-borders.js',global:'__HISTB'}))
        .then(h=>h?h.edges('exclusive',_ymd(HB_MIN,1,1),_ymd(HB_MAX,12,31)).then(b=>{ _hbBnd=_edgesOpened('ohm','day',b); _hbH=h; _hbD=h.data; return _hbD; }):null)
        .catch(()=>null)
        .then(d=>{ if(!d) _hbP=null; return d; });
      return _hbP; }
    function hbBounds(){ return _hbBnd||[]; }
    function hbEpoch(d,y,m,dd){ return _epochIn(hbBounds(d),_ymd(y,m,dd)); }
    function _hbLineOf(d,idx){ if(_hbLn.has(d.feats[idx])) return _hbLn.get(d.feats[idx]);
      const g=_lineGeom(d,idx,_bcMarks('hb')); _hbLn.set(d.feats[idx],g); return g; }
    function _hbGeomOf(d,idx){ let g=_hbGeom.get(d.feats[idx]); if(g) return g;
      const polys=d.feats[idx][8].map(poly=>poly.map(ri=>d.rings[ri]));
      g=(polys.length===1)?{type:'Polygon',coordinates:polys[0]}:{type:'MultiPolygon',coordinates:polys};
      _hbGeom.set(d.feats[idx],g); _lineRecordOf.set(g,[d,idx,'hb']); _rowOf.set(g,{sourceRow:d.feats[idx],rec:'ohm',d,i:idx,file:'data/hist-borders.js'}); return g; }
    /* ⚠ THE NAMES TRAVEL WITH THE POLYGON, in nine languages, because they have to. The era labels are
       otherwise localized by MATCHING an English name against the tables further down this file — which
       works for «Germany» and cannot work for «Kurhessen», «Zuid-Afrikaansche Republiek» or «Rupert's
       Land». OHM carries name:en/ja/de/ru/es/zh/fr/ko on 801-1,229 of these 1,411 records, so `_i18n` rides
       along on the feature and `tagSame` reads it before it reaches `_eraLocName`. It is re-read on
       every apply(), so switching language re-labels without re-selecting anything. */
    async function hbFC(d,year,mon,day){ const feats=[],lines=[];
      const M=(mon>=1&&mon<=12)?mon:7, D=(day>=1&&day<=31)?day:1, t=_ymd(year,M,D);
      const ix=await _hbH.at(t,'exclusive'); d=_hbH.view?.(ix)||d;   /* start <= t < end — the end is EXCLUSIVE here */
      for(const i of ix){ const f=d.feats[i];
        const NAME=f[0].en;
        /* (#R695) the record's QID fills the languages OHM did not write. ⚠ `f[0]` goes in LAST
           in `hnFor`, so what the upstream itself wrote always wins. */
        feats.push({type:'Feature',geometry:_hbGeomOf(d,i),properties:{NAME:NAME,name:NAME,_i18n:hnFor('histBorders',NAME,f[1],f[0])||f[0],...(f[1]?{_qid:f[1]}:{})}});
        const lg=_hbLineOf(d,i); if(lg) lines.push(_lineFeat(lg,null,'ohm',f[1])); }
      const fc={type:'FeatureCollection',features:feats};
      _lnOf.set(fc,new Map([['*',{type:'FeatureCollection',features:lines}]]));   /* (#R531) what `imtb-line` strokes — the same at every date ('*'): CShapes and OHM are never redrawn */
      return fc; }
    /* (#R105) vanished entities that occupy a modern country's territory (shared by the click resolver + the era
       correction) — a point-in-polygon would mis-resolve them to the modern occupant. */
    /* (#R128) flags for the vanished entities (were name+wiki only). Inline SVG data-URIs, no external assets —
       same mechanism as IntMapHistStates/IntMapHistId. Surfaced by resolveHist step 2b + the click popup. */
    const _vflag=(inner)=>'<img class="hist-flag" alt="" src="data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20">'+inner+'</svg>')+'">';
    const F_TIBET=_vflag('<rect width="30" height="20" fill="#1560BD"/><path d="M15.00,11.00 L8.27,-14.11 L21.73,-14.11 Z" fill="#9E1B32"/><path d="M15.00,11.00 L21.73,-14.11 L33.38,-7.38 Z" fill="#1560BD"/><path d="M15.00,11.00 L33.38,-7.38 L40.11,4.27 Z" fill="#9E1B32"/><path d="M15.00,11.00 L40.11,4.27 L40.11,17.73 Z" fill="#1560BD"/><path d="M15.00,11.00 L40.11,17.73 L33.38,29.38 Z" fill="#9E1B32"/><path d="M15.00,11.00 L33.38,29.38 L21.73,36.11 Z" fill="#1560BD"/><path d="M15.00,11.00 L21.73,36.11 L8.27,36.11 Z" fill="#9E1B32"/><path d="M15.00,11.00 L8.27,36.11 L-3.38,29.38 Z" fill="#1560BD"/><path d="M15.00,11.00 L-3.38,29.38 L-10.11,17.73 Z" fill="#9E1B32"/><path d="M15.00,11.00 L-10.11,17.73 L-10.11,4.27 Z" fill="#1560BD"/><path d="M15.00,11.00 L-10.11,4.27 L-3.38,-7.38 Z" fill="#9E1B32"/><path d="M15.00,11.00 L-3.38,-7.38 L8.27,-14.11 Z" fill="#1560BD"/><circle cx="15" cy="11" r="3.1" fill="#FFDE00"/><path d="M4,20 L11,11 L15,15 L19,11 L26,20 Z" fill="#ffffff"/><rect x="0.6" y="0.6" width="28.8" height="18.8" fill="none" stroke="#FFDE00" stroke-width="1.2"/>');
    const F_ETRK=_vflag('<rect width="30" height="20" fill="#0099DC"/><circle cx="12" cy="10" r="4.4" fill="#ffffff"/><circle cx="13.7" cy="10" r="3.5" fill="#0099DC"/><g transform="translate(17.4,10) scale(1.7)"><path d="M0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309Z" fill="#ffffff"/></g>');
    const F_MANK=_vflag('<rect width="30" height="20" fill="#FDD900"/><rect width="12" height="2.5" fill="#D7000F"/><rect y="2.5" width="12" height="2.5" fill="#002D9C"/><rect y="5" width="12" height="2.5" fill="#ffffff"/><rect y="7.5" width="12" height="2.5" fill="#111111"/>');
    /* (#R130) era flags for newly-distinguished vanished states — CShapes gave each its own polygon (gw265/817/680/291)
       but _GW2ISO collapsed them into a modern carrier, so a click showed the MODERN country's flag + the WRONG era
       Wikipedia (East Germany → West_Germany, South Vietnam → North_Vietnam, South Yemen → modern Yemen, Danzig → Poland).
       Adding them to _VANISHED (which resolves BEFORE the gwcode step) restores each real identity. */
    const F_DDR=_vflag('<rect width="30" height="6.667" fill="#000000"/><rect y="6.667" width="30" height="6.667" fill="#DD0000"/><rect y="13.333" width="30" height="6.667" fill="#FFCE00"/><g transform="translate(15,10)"><ellipse rx="4.4" ry="4.7" fill="none" stroke="#111" stroke-width="1.3"/><ellipse rx="4.4" ry="4.7" fill="none" stroke="#FFCE00" stroke-width="0.6"/><g fill="none" stroke-linecap="round"><g stroke="#111" stroke-width="1.4"><path d="M0,-3.1 -2,2.5"/><path d="M0,-3.1 2,2.5"/><path d="M-2.5,-0.7 2.5,1.7"/></g><g stroke="#FFCE00" stroke-width="0.7"><path d="M0,-3.1 -2,2.5"/><path d="M0,-3.1 2,2.5"/><path d="M-2.5,-0.7 2.5,1.7"/></g></g></g>');
    const F_RVN=_vflag('<rect width="30" height="20" fill="#FFF200"/><rect y="7.8" width="30" height="1.4" fill="#DA251D"/><rect y="9.6" width="30" height="1.4" fill="#DA251D"/><rect y="11.4" width="30" height="1.4" fill="#DA251D"/>');
    const F_PDRY=_vflag('<rect width="30" height="6.667" fill="#CE1126"/><rect y="6.667" width="30" height="6.667" fill="#ffffff"/><rect y="13.333" width="30" height="6.667" fill="#000000"/><path d="M0,0 11,10 0,20Z" fill="#00A9CE"/><g transform="translate(3.9,10) scale(1.7)"><path d="M0,-1 0.2245,-0.309 0.951,-0.309 0.363,0.118 0.588,0.809 0,0.382 -0.588,0.809 -0.363,0.118 -0.951,-0.309 -0.2245,-0.309Z" fill="#CE1126"/></g>');
    const F_DANZIG=_vflag('<rect width="30" height="20" fill="#DA121A"/><g fill="#ffffff"><rect x="13.1" y="9.1" width="3.8" height="1.2"/><rect x="14.4" y="7.8" width="1.2" height="3.8"/><rect x="13.1" y="12.9" width="3.8" height="1.2"/><rect x="14.4" y="11.6" width="1.2" height="3.8"/></g><path d="M12.2,6.6 13.4,4.9 15,6.1 16.6,4.9 17.8,6.6Z" fill="#FCD116"/>');
    /* (#R136) Union Jack — the OFFICIAL flag of the Dominion of Newfoundland (1931–1949) before it joined Canada. */
    const F_UNIONJACK=_vflag('<rect width="30" height="20" fill="#012169"/><path d="M0,0 30,20 M30,0 0,20" stroke="#fff" stroke-width="4.4"/><path d="M0,0 30,20 M30,0 0,20" stroke="#C8102E" stroke-width="1.8"/><rect x="11.4" width="7.2" height="20" fill="#fff"/><rect y="6.4" width="30" height="7.2" fill="#fff"/><rect x="12.75" width="4.5" height="20" fill="#C8102E"/><rect y="7.75" width="30" height="4.5" fill="#C8102E"/>');
    const _VANISHED=[
      {re:/^\s*(tibet|xizang|thibet)\s*$/i, nm:LA('Tibet','チベット','Tibet','Тибет','Tíbet'), wiki:'Tibet_(1912%E2%80%931951)', flag:F_TIBET},
      {re:/^\s*(east[ -]?turkest(an|än)|uygh?ur(istan)?|sinkiang|kashgaria|(first|second) east turkestan republic)\s*$/i, nm:LA('East Turkestan','東トルキスタン','Ostturkestan','Восточный Туркестан','Turkestán Oriental'), wiki:'East_Turkestan', flag:F_ETRK},
      {re:/^\s*(manchukuo|manchoukuo|manchuria)\s*$/i, nm:LA('Manchukuo','満洲国','Mandschukuo','Маньчжоу-го','Manchukuo'), wiki:'Manchukuo', flag:F_MANK},
      /* (#R130) states CShapes draws as their OWN polygon (gw265/817/680/291) but _GW2ISO folded into a modern carrier,
         so a click resolved to the modern country + its (wrong) era article/flag. Placed here (step 2b) so they win
         over the gwcode step. No stats carrier exists (their territory has no separate modern successor), so — like
         Tibet/Manchukuo — they surface identity/flag/Wikipedia honestly without comparable numbers. */
      {re:/^\s*(east germany|german democratic republic|d\.?\s?d\.?\s?r\.?|deutsche demokratische republik)\s*$/i, nm:LA('East Germany','東ドイツ','Deutsche Demokratische Republik','ГДР','Alemania Oriental'), wiki:'East_Germany', flag:F_DDR},
      {re:/^\s*(south vietnam|republic of vietnam)\s*$/i, nm:LA('South Vietnam','南ベトナム','Südvietnam','Южный Вьетнам','Vietnam del Sur'), wiki:'South_Vietnam', flag:F_RVN},
      {re:/^\s*(south yemen|people'?s democratic republic of yemen|p\.?d\.?r\.?y\.?)\s*$/i, nm:LA('South Yemen','南イエメン','Südjemen','Южный Йемен','Yemen del Sur'), wiki:'South_Yemen', flag:F_PDRY},
      {re:/^\s*(danzig|free city of danzig)\s*$/i, nm:LA('Free City of Danzig','ダンツィヒ自由市','Freie Stadt Danzig','Вольный город Данциг','Ciudad Libre de Dánzig'), wiki:'Free_City_of_Danzig', flag:F_DANZIG},
      /* (#R136) the Dominion of Newfoundland was a self-governing British dominion until it joined Canada in 1949 —
         _GW2ISO(21) folded it into modern CANADA, so a click showed Canada's flag/article. Restore its own identity
         (no separate Maddison series → honest name/flag/Wikipedia without comparable numbers, like Danzig). */
      {re:/^\s*(newfoundland|dominion of newfoundland)\s*$/i, nm:LA('Dominion of Newfoundland','ニューファンドランド自治領','Dominion Neufundland','Доминион Ньюфаундленд','Dominio de Terranova'), wiki:'Dominion_of_Newfoundland', flag:F_UNIONJACK}
    ];
    /* (#R105) correct a KNOWN anachronism in the aourednik data: it draws "Tibet" (and East Turkestan) as an
       INDEPENDENT country in the 1960 snapshot even though the PRC annexed Tibet in 1951 / East Turkestan by 1949.
       Because 1953–1993 all resolve to the 1960 snapshot, Tibet wrongly showed independent "for a while after 1951"
       ("1951年以降もしばらくは独立国として表記"). For any snapshot ≥ 1953 we merge those features into China's identity:
       renamed to China (so a click resolves to the PRC) with the independent LABEL suppressed. Snapshots ≤ 1945 keep
       Tibet independent (correct for their era). */
    const _TIBET_RE=/^\s*(tibet|xizang|thibet|east[ -]?turkest(an|än)|uygh?ur(istan)?|sinkiang|kashgaria)\s*$/i;
    /* (#R107) DISSOLVE Tibet/E-Turkestan INTO China's polygon (not just rename it). R105/R106 renamed the feature
       and suppressed its LABEL, but it stayed a SEPARATE feature so imtb-line kept drawing its outline — the border
       line stayed the independence-era one ("1951年以降もしばらくは国境線が独立時代のまま"). Here we turf.union the
       Tibet feature(s) into the China feature so the shared internal border is dissolved, then DROP the Tibet
       feature(s). China keeps its own name/properties so tagSame still gives it the normal localized label. Falls
       back to the R106 rename-only (label suppressed, geometry unchanged) when turf/union or a China feature is
       unavailable — never worse than before. Returns a NEW FeatureCollection; never mutates the input.
       ⚠ (Turf 7) union takes ONE FeatureCollection. The two-argument 6.5 form `union(a,b)` now throws
       «Must have at least 2 geometries», and the catch in the loop below would swallow that into the
       rename-only fallback without a word — which is why both dissolves pass featureCollection([…]). */
    function _mergeTibet(fc){ try{ if(!fc||!Array.isArray(fc.features)) return fc;
      const tibet=[]; let china=null;
      fc.features.forEach(f=>{ const p=f.properties||{}; const n=String((p.NAME||p.name)||'');
        if(!p._corrected && _TIBET_RE.test(n)){ tibet.push(f); }
        else if(china===null && /^\s*(china|people'?s republic of china|republic of china)\s*$/i.test(n)) china=f; });
      if(!tibet.length) return fc;
      const _renameOnly=()=>({type:'FeatureCollection',features:fc.features.map(f=>{ const p=f.properties||{}; if(!p._corrected && _TIBET_RE.test(String((p.NAME||p.name)||'')))
        return {type:'Feature',geometry:f.geometry,properties:Object.assign({},p,{NAME:'China',name:'China',_corrected:1,_same:1,_modName:''})}; return f; })});
      if(!china || !(window.turf&&window.turf.union)) return _renameOnly();
      let merged=china; for(const t of tibet){ try{ const u=window.turf.union(window.turf.featureCollection([merged,t])); if(u&&u.geometry) merged={type:'Feature',geometry:u.geometry,properties:china.properties}; }catch(_){} }
      if(merged===china) return _renameOnly();   /* union produced nothing usable → don't drop Tibet */
      const feats=[]; for(const f of fc.features){ if(tibet.indexOf(f)>=0) continue;   /* drop the dissolved Tibet feature(s) */
        if(f===china) feats.push({type:'Feature',geometry:merged.geometry,properties:Object.assign({},china.properties)});   /* China now includes Tibet's area, one border */
        else feats.push(f); }
      return {type:'FeatureCollection',features:feats};
    }catch(_){ return fc; } }
    /* (#R110) the aourednik 1920 & 1930 snapshots draw "East Prussia" as a SEPARATE feature from "Germany", so the
       interwar German exclave looked like an independent country ("東プロイセンが別国家であるかのような表記・範囲").
       East Prussia was part of Germany the whole interwar period (an exclave beyond the Polish Corridor, but the SAME
       state — Weimar Republic, then the Reich). Dissolve it INTO Germany — one identity, one label, one fill — exactly
       like the Tibet merge. Its Baltic coast / corridor border remains (it really was cut off), it is just no longer a
       separate country. The Free City of Danzig stays separate (it genuinely was a League of Nations territory). */
    const _EPRUS_RE=/^\s*(east[ -]?prussia|ostpreu(ss|ß)en)\s*$/i;
    const _DEU_RE=/^\s*(germany|german reich|deutsches reich|weimar republic)\s*$/i;
    function _mergeEastPrussia(fc){ try{ if(!fc||!Array.isArray(fc.features)) return fc;
      const ep=[]; let de=null;
      fc.features.forEach(f=>{ const p=f.properties||{}; const n=String((p.NAME||p.name)||'');
        if(!p._corrected && _EPRUS_RE.test(n)){ ep.push(f); }
        else if(de===null && _DEU_RE.test(n)) de=f; });
      if(!ep.length) return fc;
      /* fallback (no turf / no Germany feature): keep East Prussia's geometry but rename it to Germany + suppress its
         own label, so at least it no longer reads as a separate country — never worse than before. */
      const _renameOnly=()=>({type:'FeatureCollection',features:fc.features.map(f=>{ const p=f.properties||{}; if(!p._corrected && _EPRUS_RE.test(String((p.NAME||p.name)||'')))
        return {type:'Feature',geometry:f.geometry,properties:Object.assign({},p,{NAME:'Germany',name:'Germany',_corrected:1,_same:1,_modName:''})}; return f; })});
      if(!de || !(window.turf&&window.turf.union)) return _renameOnly();
      let merged=de; for(const t of ep){ try{ const u=window.turf.union(window.turf.featureCollection([merged,t])); if(u&&u.geometry) merged={type:'Feature',geometry:u.geometry,properties:de.properties}; }catch(_){} }
      if(merged===de) return _renameOnly();   /* union produced nothing usable → don't drop East Prussia */
      const feats=[]; for(const f of fc.features){ if(ep.indexOf(f)>=0) continue;   /* drop the dissolved East Prussia feature(s) */
        if(f===de) feats.push({type:'Feature',geometry:merged.geometry,properties:Object.assign({},de.properties)});   /* Germany now includes East Prussia, one identity */
        else feats.push(f); }
      return {type:'FeatureCollection',features:feats};
    }catch(_){ return fc; } }
    /* SNAPSHOT baking — the 1960 snapshot (only shown for years ≥1953) draws Tibet independent (aourednik anachronism);
       merge it once and cache the merged FC. The East Prussia merge runs on EVERY snapshot (a no-op unless both a
       Germany and an East Prussia feature are present, i.e. only the 1920 & 1930 snapshots). */
    function _correctEra(fc,year){ try{ if(!fc||!Array.isArray(fc.features)) return fc; let out=fc; if(year>=1951) out=_mergeTibet(out); out=_mergeEastPrussia(out); return out; }catch(_){ return fc; } }
    /* (#R106/#R107) DISPLAY-YEAR correction: for a displayed year ≥1951 whose snapshot still carries an independent
       Tibet/E-Turkestan (the 1945 snapshot shown for 1951-1952), merge on the fly (NEW FC — the raw cached snapshot is
       left intact so pre-1951 years still show Tibet independent). */
    function _eraCorrect(fc,year){ try{ if(!(year>=1951)||!fc||!Array.isArray(fc.features)) return fc;
      if(!fc.features.some(f=>{ const p=f.properties||{}; return !p._corrected && _TIBET_RE.test(String((p.NAME||p.name)||'')); })) return fc;
      return _mergeTibet(fc); }catch(_){ return fc; } }
    /* (hist-era-span-fidelity) everything the READER'S year does to a sheet, in one place — the go()
       path and the language re-apply both come through here, so neither can drop a step the other takes.
       `_eraSpan` is declared with the names lane below (function declarations hoist). */
    function _eraShow(fc,year){ return _eraSpan(_eraCorrect(fc,year),year); }
    /* the display state a sheet is in at `year` — what go() compares before deciding nothing changed */
    function _eraState(fc,year){ return (year>=1951)+'|'+(fc?_spanSig(fc,year):''); }
    /* ══ ⚠⚠⚠ (#R679) THE ERA SNAPSHOTS ARE BUNDLED NOW, AND THAT IS WHAT MADE THE DEEP PAST ══════
       REACHABLE AT ALL. Two facts, measured 2026-09-10, and the second is the whole round:
       ⚠ ① The list below said thirty-six. The repository publishes FIFTY-FOUR — the other
         seventeen are BEFORE THE COMMON ERA (world_bc1 … world_bc123000). #R604 read that same
         directory and reported thirty-six because it filtered to files whose year is a decimal
         number, and the pre-common-era ones are not; every one of the seventeen was fetched and
         parsed here and they are all present, all the same shape. The clock's floor of year 1 meant
         no reader could ask for them anyway, so nothing complained.
       ⚠ ② EVERY YEAR BELOW 1850 WAS ANSWERED FROM SOMEBODY ELSE'S SERVER, THROUGH SOMEBODY ELSE'S
         CORS PROXY. 1850-2019 has had bundled polygons since #R518/#R117 (1689-2019 since #R690);
         the deep past — the part
         with no other answer at all — was the one part that went out over `raw.githubusercontent`
         and, failing that, (until own-fetch-relay) corsproxy.io or allorigins. A century that only exists while three
         third parties are up is not coverage.
       ⇒ data/hist-eras.js: all 53, ring-pooled, 10.6 MB, built by scripts/build-hist-eras.mjs and
         held to its invariants by `npm run check:histeras`. Opened lazily like the two bundles
         above it (js/hist-bundles.js), so the deep past costs nothing until a reader travels.
       ⚠ THE REMOTE PATH BELOW IS KEPT AND IS NOW THE FALLBACK — the same demotion #R518 gave these
       snapshots for 1850-1885 and #R690 extended down to 1689. A bundle that fails to load still
       leaves a world on the screen, and so does a year inside that band the record has nothing for.
       ⚠ THE YEARS IN THE BUNDLE ARE ASTRONOMICAL (bc323 is −322; there is no year 0 in the era
       convention, js/hist-scale.js `era`). The upstream file NAME is carried beside each one, so
       the fallback can still ask for it, and so no second table maps between them. */
    let _erD=null,_erP=null; const _erFC=epochMemo();
    /* ══ (#R686) THE DEEP PAST IN NINE LANGUAGES ═══════════════════════════════════════════════
       data/hist-eras.js carries ONE name per feature, the upstream cartographer's English, so
       every polity before 1850 was English in all nine languages — 「Empire of Alexander」 at
       323 BC, 「Kalmar Union」 at 1500. data/histnames.json is the second lane (#R695 folded
       #R686's data/histeras-names.json into it; that file no longer exists): the
       upstream's own string → the same polity's name in the other eight languages, each one
       decided against Wikidata by agreement with THIS bundle's geometry and clock
       (scripts/histeras/match.mjs) and shipped only where a source actually wrote it.
       ⚠ IT RIDES ON THE FEATURE AS `_i18n`, which is the shape the 1850-1885 record has used
       since #R518 — so `tagSame` and `resolveHist` already know what to do with it and this
       round adds no second rule about which name wins. A name with no row simply has no `_i18n`,
       and the English the upstream wrote stands, exactly as before.
       ⚠ AND IT IS NOT A PRECONDITION. The table is small (tens of kB against 10.6 MB) but it is
       still a second request, so a failure to fetch it must not cost the reader the map: the
       promise resolves with the bundle either way and the names lane resolves to null. */
    /* ══ (#R695) ONE NAME TABLE FOR ALL THREE RECORDS ══════════════════════════════════════════
       #R686 built this lane for the era snapshots alone, because that is where it was asked for.
       Measured afterwards, the band that needed it MOST was the one nobody had looked at: a
       reader in 1950 is on data/cshapes.js, whose features carry a bare English string, and the
       hand tables below answered 18.6% of them in French, Korean and Chinese. So the table is now
       data/histnames.json and it answers for whichever record is drawing:
         · `byQid`  — data/hist-borders.js states the polity's Wikidata QID (1,305 of 1,411
           features). No spelling is involved, so nothing has to be made to agree; the row simply
           fills the languages OpenHistoricalMap left empty. ⚠ IT NEVER OVERWRITES OHM.
         · `byName.cshapes` / `byName.eras` — the records with no identifier, decided by #R686's
           measure against the map's own geometry and clock (scripts/histeras/match.mjs).
         · `prose` — the era cartographer's English DESCRIPTIONS 「Savanna hunter-gatherers」,
           said in the reader's language and marked `d` so the map can still tell a description
           from a polity's name (#R682 drew that distinction; this keeps it true of the text).
       ⚠ IT RIDES ON THE FEATURE AS `_i18n`, the shape the 1689-1885 record has carried since
       #R518, so `tagSame`, `resolveHist` and `_locName` gain no second rule about which name wins.
       ⚠ AND IT IS NOT A PRECONDITION. It is tens of kB against 29 MB of bundles, but it is still
       a second request: a failure to fetch it must cost the reader the names and never the map. */
    let _hn=null;
    function histNames(){ return _hn; }
    function hnLoad(){ if(_hn!==null) return Promise.resolve(_hn);
      /* ⚠ THE try/catch IS NOT DECORATION. `fetch(...)` can throw SYNCHRONOUSLY — there is no
         `fetch` at all in the node harnesses that evaluate this module — and a synchronous throw
         here would reject the promise the era tier awaits. */
      try{
        const u='data/histnames.json';   /* (fetch-deadline-layer) under the host's clock, idle: the longest silence, not the 0.4 MB read */
        return jsonWithin(u,clockFor(u),undefined,{idle:true})
          .then(j=>{ _hn=j||{}; return _hn; })
          .catch(()=>{ _hn={}; return _hn; });
      }catch(_){ _hn={}; return Promise.resolve(_hn); } }
    /* ══ ⚠⚠⚠ (hist-era-span-fidelity) A SHEET'S NAME IS ASKED AT THE READER'S YEAR ══════════════
       「1600 年に Songhai と Watassid Morocco が描かれる。」 Measured 2026-10-01 on the shipped bundle:
       upstream's world_1600 itself carries both (the Songhai Empire fell in 1591, the Wattasids in
       1554) and world_1700 still carries «Songhai»; on top of that `nearest()` above answers 1566-1625
       with world_1600, so «Dutch Republic» (1581) is drawn in 1570 by the gap alone. The sheet has no
       span per feature, so nothing in the record could say no.
       data/hist-era-spans.json is the reviewed answer (scripts/histeras/spans.mjs explains why it is
       reviewed and not a bare Wikidata join): a name, the QID verified to be the unit drawn, and the
       bound Wikidata states AND history agrees with. The rule that reads it is
       js/hist-scale.js `eraSpanOut`, the same function scripts/hist-fidelity.mjs gates with.
       ⚠ WHAT IS WITHHELD IS THE NAME, NOT THE SHAPE. The ground upstream drew is still ground the
       record has (Saadian Morocco occupies what «Watassid Morocco» outlines); the claim history
       refutes is «this polity, in this year». So the feature is drawn as an unnamed shape, and its
       card says which name upstream gave and why it is not drawn (`blankNote`) — never a name
       IntMap supplies instead.
       ⚠ AND IT IS NOT A PRECONDITION, like the names table: a failure to fetch it costs the reader
       the correction, never the map. */
    let _sp=null, _spBy=null;
    /* ⚠ «NOT OBSERVED» IS NOT «NOT THERE» (.agents/rules/one-pass-or-a-reason.md §5): a read that ran
       out of clock is not remembered as an empty ledger, so the next travel asks again; a refusal or a
       broken body is an answer, and is remembered as «no spans» for the session. */
    function spLoad(){ if(_sp!==null) return Promise.resolve(_sp);
      const u='data/hist-era-spans.json';
      return Promise.resolve().then(()=>jsonWithin(u,clockFor(u),undefined,{idle:true}))
        .then(j=>{ _sp=(j&&typeof j==='object')?j:{}; _spBy=null; return _sp; },
              e=>{ if(isUnobserved(e)) return {}; _sp={}; _spBy=null; return _sp; }); }
    function _spRow(nm){ if(!_sp) return null;
      if(!_spBy){ _spBy=new Map(); for(const r of (_sp.rows||[])) if(r&&r.name) _spBy.set(r.name,r); }
      return _spBy.get(nm)||null; }
    /* the identity's own label, for the card — what Wikidata calls the unit the row is bound to */
    function _spLabel(q){ try{ const f=_sp&&_sp.facts&&_sp.facts[q]; return (f&&f.en)||null; }catch(_){ return null; } }
    /* which features of `fc` the reader's year withholds the name of — indices, so the result can key a memo */
    function _spanOff(fc,year){ const out=[]; try{ const HS=window.IntMapHistScale; if(!HS||!HS.eraSpanOut||!fc||!Array.isArray(fc.features)) return out;
      fc.features.forEach((f,i)=>{ const p=f.properties||{}; const nm=String(p.NAME||p.name||'').trim(); if(!nm) return;
        const row=_spRow(nm); const o=row?HS.eraSpanOut(row,year):null; if(o) out.push({i,row,o,nm}); });
    }catch(_){} return out; }
    const _spMemo=new WeakMap();
    /* a NEW collection with those names withheld (the cached sheet stays as the record states it, so the
       next year asks again); the same object comes back for the same withheld set, so a year inside one
       state re-sends nothing */
    function _eraSpan(fc,year){ try{ const off=_spanOff(fc,year); if(!off.length) return fc;
      const sig=off.map(x=>x.i).join(','); let m=_spMemo.get(fc); if(!m){ m=new Map(); _spMemo.set(fc,m); }
      const hit=m.get(sig); if(hit) return hit;
      const by=new Map(off.map(x=>[x.i,x]));
      const feats=fc.features.map((f,i)=>{ const x=by.get(i); if(!x) return f;
        const p=Object.assign({},f.properties);
        /* every lane that would put the name back on the map goes with it: the translations, the
           description flag, and whatever `tagSame` baked for the label */
        for(const k of ['name','_i18n','_desc','_locName','_modName','_same']) delete p[k];
        p.NAME='';
        /* flat values, because the click hands back what the renderer kept and a nested object does not
           survive that trip */
        p._wName=x.nm; p._wQ=x.row.q; p._wSide=x.o.side; p._wYear=x.o.year;
        const lb=_spLabel(x.row.q); if(lb) p._wLabel=lb;
        /* (hist-fidelity-sweep) a start the historical record states and Wikidata does not (`sBy:'history'`)
           — the card must say whose year it is, and the later year Wikidata states instead */
        if(x.o.side==='start'&&x.row.sBy==='history'){ p._wBy='history'; if(x.row.circa) p._wCirca=1;
          const wf=_sp&&_sp.facts&&_sp.facts[x.row.q]; if(wf&&Array.isArray(wf.s)&&wf.s.length) p._wWd=Math.min(...wf.s); }
        return Object.assign({},f,{properties:p}); });
      const r={type:'FeatureCollection',features:feats}; m.set(sig,r); return r; }catch(_){ return fc; } }
    function _spanSig(fc,year){ return _spanOff(fc,year).map(x=>x.i).join(','); }
    /* The nine-language tuple for one drawn feature, or null. `own` is what the RECORD itself
       says (OHM's `name:xx`) and is never overwritten — the table only fills what is empty. */
    function hnFor(record,en,qid,own){
      const t=_hn; if(!t) return own||null;
      const byQ=(qid&&t.byQid&&t.byQid[qid])||null;
      const byN=(t.byName&&t.byName[record]&&t.byName[record][en])||null;
      const pr=(t.prose&&t.prose[en])||null;
      if(!byQ&&!byN&&!pr&&!own) return null;
      const out=Object.assign({},(byN&&byN.n)||null,(pr&&pr.n)||null,(byQ&&byQ.n)||null,own||null);
      out.en=en;
      if(pr) out._d=1;
      return out; }
    /* ⚠ (#R700) …AND THE SAME TABLE ANSWERS `Base (Gloss)`. The era cartographer writes a polity
       and its possessor in one string — «Ceylon (Dutch)», «Senegal (FR)», «Rome (Diocletianus)» —
       and the table is keyed by the WHOLE string, so a row that already says what «Ceylon» is in
       Japanese was unreachable from the one feature that needed it. Measured on the shipped
       bundle: 314 of the 3,028 era spellings (372 drawn features) are of this shape.
       ⚠ THE DECOMPOSITION IS NOT RESTATED HERE. `IntMapEraName` is the rule `_eraLocName`
       has used since #R110; this lane differs from that one only in WHERE the base's name comes
       from — the hand tables there, data/histnames.json here — and the possessor is put back the
       same way in both.
       ⚠ TWO LANES ANSWER FOR THE BASE, and neither is the whole name's. `eraBase` holds bases the
       record never draws on their own (asked because a glossed feature needs them);
       `eras` holds the ones it does. The whole string is always asked FIRST by the caller, so a
       row written for «Ceylon (Dutch)» itself can never be overtaken by one for «Ceylon».
       ⚠ A DESCRIPTION IS NOT A BASE. `prose` translates a SENTENCE the cartographer wrote about
       ground no polity is named for (#R682); appending a possessor to it would author a claim no
       source makes, so the prose flag refuses the lane outright. */
    /* ⚠⚠⚠ THE WHOLE STRING WINNING IS A PROPERTY OF THE NAME, NOT OF THE CALL SITE (#R429). It was
       written in `erFC`'s `||` first, and the era-base lane's own harvest produced the counter-
       example within the hour: «Sikkim (Indian princely state)» is a PROSE key — the bracket is
       Wikidata-style disambiguation that the upstream cartographer copied, not a possessor — and
       the base «Sikkim» now has a row, so asked directly this composed 「シッキム王国（Indian
       princely state）」 beside the prose lane's own answer for the same string. Two answers for
       one name is #R536 exactly, and the `||` hid it because only one caller ever asked. */
    function hnEraGloss(nm){ const R=IntMapEraName; if(!R||!_hn) return null;
      if(hnFor('eras',nm,null,null)) return null;
      const p=R.split(nm); if(!p) return null;
      const b=hnFor('eraBase',p.base,null,null)||hnFor('eras',p.base,null,null);
      if(!b||b._d) return null;
      return R.compose(nm,b,(g,lg)=>{ const c=_COLONIZER[_normNm(g)]; return c?IntMapLang.pick(()=>lg).arr(c):null; },IntMapLang.codes()); }

    /* (hist-bundles-off-main) opened like the two records above. The mirror carries every sheet's
       year and upstream file name from the start (`erYears` reads them), and a sheet's rows and rings
       arrive when that sheet is first drawn — `erSheet` below. */
    let _erH=null;
    function erLoad(){ if(_erD&&_hn!==null&&_sp!==null) return Promise.resolve(_erD); if(_erP) return _erP;   /* (#R695) the names lane is shared now — `_hn`, not the era-only `_erN` */
      _erP=Promise.resolve().then(()=>HB().open({file:'data/hist-eras.js',global:'__HISTERAS'}))
        .then(h=>{ if(h){ _erH=h; _erD=h.data; return _erD; } return null; }, ()=>null)
        /* ⚠ the names and the spans never fail the bundle — and the spans are asked even when the bundle
           failed, because the remote fallback sheets carry the same names and need the same rule */
        .then(d=>Promise.all([hnLoad(),spLoad()]).then(()=>{ if(!d) _erP=null; return d; }));
      return _erP; }
    /* the sheet for astronomical year `y`, with its rows and the rings they name on the mirror */
    function erSheet(y){ try{ return _erH?_erH.snap(y):Promise.resolve(null); }catch(_){ return Promise.resolve(null); } }
    /* the reach the record actually has, from the record — never a number typed here */
    function erYears(d){ return (d&&d.snaps)?d.snaps.map(s=>s.y):YEARS; }
    /* ⚠ THE UNNAMED POLYGONS ARE DRAWN AND NOT LABELLED, and both halves of that matter. In the
       deepest snapshots the geometry upstream leaves unnamed covers MORE ground than the named
       (bc123000: 18,345 deg² against 3,210) — dropping it empties the map — and inventing a name
       for it would be the thing CONSTITUTION「偽物・ハリボテ禁止」 forbids. So it is shipped as
       geometry with no name, and the label layers, which key off the name, pass over it. */
    async function erFC(d,y){ const k='er'+y; let fc=_erFC.get(k); if(fc) return fc;
      const sn=await erSheet(y); if(!sn||!sn.feats) return null;
      fc=_sheetFC(sn,_erH.view?.(sn)||d,null); _erFC.set(k,fc); return fc; }
    /* one sheet → one collection, for both records that carry sheets: data/hist-eras.js, and
       (hist-coverage-expansion) data/hist-eras-rest.js, the same sheets less the ground the records above
       them state. `rec` marks the second kind's features so the layer's sentence can count them apart. */
    /* (hist-polity-gaps) `t` (YYYYMMDD) draws only the pieces in force then — a sheet of data/hist-eras-rest.js is cut at every
       instant of its reach (js/hist-sheet-pick.js `pieceIn`); `bw` is the sheet's `blankWhen`, from the record's head */
    function _sheetFC(sn,d,rec,t,bw){
      const poly=ids=>ids.map(p=>p.map(ri=>d.rings[ri]));
      const R=rec?{_rec:rec}:{};
      const feats=[];
      for(const [fi,ft] of sn.feats.entries()){ const nm=(ft[0]&&ft[0].en)||'', at=ft[1]||{};
        if(t!=null&&!pieceIn(at.on,t)) continue;
        const ps=poly(ft[2]); if(!ps.length) continue;
        /* (#R686) the nine-language row for this name, when data/histnames.json has one. `en`
           is the upstream's and is put back here, so `_i18n` is the same self-describing tuple the
           1850-1885 features carry and every reader of it stays one reader. */
        const i18=hnFor('eras',nm,null,null)||hnEraGloss(nm);   /* (#R700) …and when the whole string has no row, the base's, with the possessor put back */
        feats.push({type:'Feature',
          properties:Object.assign({NAME:nm},i18?{_i18n:i18}:{},(i18&&i18._d)?{_desc:1}:{},at.s?{SUBJECTO:at.s}:{},at.p?{PARTOF:at.p}:{},at.t?{TYPE:at.t}:{},at.bp!=null?{BORDERPRECISION:at.bp}:{},R),
          geometry:(ps.length===1)?{type:'Polygon',coordinates:ps[0]}:{type:'MultiPolygon',coordinates:ps}});
        _rowOf.set(feats[feats.length-1].geometry,{rec:rec?'sheet-rest':'sheet',d,sheet:sn.y,key:sn.key,polys:ps,fi,bundle:rec?(_rsH&&_rsH.file):(_erH&&_erH.file)}); }
      for(const [i,ids] of (sn.blank||[]).entries()){ if(t!=null&&bw&&!pieceIn(bw[i],t)) continue; const ps=poly(ids); if(!ps.length) continue;
        const bp=sn.blankPrecision&&sn.blankPrecision[i];
        feats.push({type:'Feature',properties:Object.assign({NAME:''},bp!=null?{BORDERPRECISION:bp}:{},R),
          geometry:(ps.length===1)?{type:'Polygon',coordinates:ps[0]}:{type:'MultiPolygon',coordinates:ps}});
        _rowOf.set(feats[feats.length-1].geometry,{rec:rec?'sheet-rest':'sheet',d,sheet:sn.y,key:sn.key,polys:ps,blank:true,bundle:rec?(_rsH&&_rsH.file):(_erH&&_erH.file)}); }
      return {type:'FeatureCollection',features:feats}; }
    /* (hist-line-precision) the fallback below is the same historical-basemaps record the bundle carries, fetched whole: its
       features say so as the bundle's do (`_rec:'sheet'`), so the stroke reads its precision from the record
       (js/hist-courses.js RECORD_PRECISION) when its rings come from no bundle. Measured on production 2026-12-03: a cold load
       at 1750 drew 76 of these lines solid. */
    const _asSheet=fc=>{ for(const f of fc.features) if(f&&f.properties&&f.properties._rec==null) f.properties=Object.assign({},f.properties,{_rec:'sheet'}); return fc; };
    async function fetchFC(year){ if(cache.has(year)) return cache.get(year);
      /* ⚠ (Turf 7) `turf.union` is on its own chunk (src/vendor.js ensureUnion) and every path below
         hands its snapshot to _correctEra, whose two dissolves need it. Asked for in PARALLEL with the
         snapshot so it costs no extra round trip, and awaited before the first correction — never
         after, or the cached snapshot would keep the rename-only fallback for the whole session. */
      const unionP=(window.turf&&window.turf.ensureUnion)?window.turf.ensureUnion():null;
      const _union=async()=>{ if(unionP){ try{ await unionP; }catch(_){} } };
      /* the bundle answers first; `year` here is astronomical and `erFC` keys on that */
      try{ const d=await erLoad(); await _union(); if(d){ const b=await erFC(d,year);
        if(b&&b.features.length){ const bc=_correctEra(b,year); cache.set(year,bc); return bc; } } }catch(_){}
      /* ⚠ THE FALLBACK CAN ONLY ASK FOR WHAT THE FILE NAME IS, and below year 1 it has none to ask
         for without the bundle that carries them — so a deep year with no bundle is honestly absent
         rather than answered with the nearest year the old list happened to hold. */
      if(year<1) return null;
      if(window.IntMapCache){ try{ const c=await window.IntMapCache.get('hb_'+year); if(c&&Array.isArray(c.features)){ await _union(); const cc=_correctEra(_asSheet(c),year); cache.set(year,cc); return cc; } }catch(_){} }
      /* (fetch-deadline-layer) the body is read INSIDE the host's clock (idle: the longest silence of a multi-MB sheet);
         the hand-written 20 s used to be cleared at the headers, leaving `r.json()` with no end. A refusal or a body
         that is not JSON throws into the same `catch` the old `!r.ok` / `r.json()` reached. */
      for(const wrap of PROX){ try{ const u=wrap('https://raw.githubusercontent.com/aourednik/historical-basemaps/master/geojson/world_'+year+'.geojson');
        const j=await jsonWithin(u,clockFor(u),undefined,{idle:true}); if(!j||!Array.isArray(j.features)) continue;
        await _union(); const cj=_correctEra(_asSheet(j),year); cache.set(year,cj); try{ window.IntMapCache&&window.IntMapCache.set('hb_'+year,cj); }catch(_){} return cj;
      }catch(_){} } return null; }
    /* The whole fallback sheet must respect the same dated reviews as the generated residual.
       Match the selected polygon against the pinned reference before adopting its label. */
    const _sheetPolygons=g=>g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
    const _reviewPolygons=(fc,name,anchor)=>fc.features.flatMap(f=>f.properties?.NAME===name&&f.geometry
      ?_sheetPolygons(f.geometry).filter(p=>ptInPoly(anchor,{type:'Polygon',coordinates:p})).map(p=>({f,p})):[]);
    async function _reviewFallback(fc,d,t){
      let result=fc; const applied=[];
      for(const rule of sheetReviews){
        if(t<rule.start||t>=rule.end) continue;
        const hits=_reviewPolygons(result,rule.from,rule.anchor);
        if(hits.length!==1) continue;
        const {f,p}=hits[0], rest=_sheetPolygons(f.geometry).filter(r=>r!==p);
        const ref=d?await erFC(d,Number(rule.reference)).catch(()=>null):null;
        const candidates=ref?_reviewPolygons(ref,rule.name,rule.anchor):[];
        const match=candidates.length===1&&JSON.stringify(candidates[0].p)===JSON.stringify(p)?candidates[0]:null;
        const part=(polys,properties,row)=>{
          const geometry=polys.length===1?{type:'Polygon',coordinates:polys[0]}:{type:'MultiPolygon',coordinates:polys};
          if(row) _rowOf.set(geometry,{...row,polys});
          return {...f,properties,geometry};
        };
        const parts=[];
        if(rest.length) parts.push(part(rest,f.properties,_rowOf.get(f.geometry)));
        if(match) {
          const row=_rowOf.get(match.f.geometry);
          parts.push(part([p],match.f.properties,row?{...row,review:rule}:null));
        }
        else parts.push(part([p],{NAME:'',_rec:'sheet',_sheetNameUnavailable:rule.from,BORDERPRECISION:f.properties.BORDERPRECISION},null));
        result={...result,features:result.features.flatMap(x=>x===f?parts:[x])};
        applied.push(rule.id+(match?'':'-unresolved'));
      }
      return {fc:result,key:applied.join(',')};
    }
    /* ══ ⚠⚠⚠ (hist-coverage-expansion) BELOW 1886 THE WORLD IS A COMPOSITION, NOT A BAND ══════════════
       「歴史地図の coverage を徹底的に増強しろ。より広く、より正確に。」 Until this round one record answered
       each instant, chosen by the band the year fell in — OpenHistoricalMap 1689–1885, else the nearest
       historical-basemaps sheet — and the band decided, not the ground. Measured 2026-10-04 (0.5° grid,
       land weighted by area): OHM states 60.2% of the land in 1689 and 71.8% in 1800, and the map drew
       nothing on the rest although the sheets and Seshat's Cliopatria state most of it; below 1689 a
       sheet answered every year to its neighbour (the 1200 sheet drew 1200–1239, before the Mongols).
       Now three records answer every instant before 1886, in order of precision, each on the ground the
       ones above it leave:
           OpenHistoricalMap (day-exact, 1689–1885)  →  Cliopatria (to the year, 3400 BC–1885)
                                                   →  the historical-basemaps sheet (nearest sheet)
       ⚠ THE SUBTRACTION IS NOT DONE HERE. scripts/build-hist-clio.mjs cut each record against the ones
       above it when it wrote data/hist-clio.js and data/hist-eras-rest.js, so this draws the UNION of
       three files and makes no geometric decision of its own — and scripts/hist-fidelity.mjs measures the
       same three files. One rule, written once, in the data.
       ⚠ IT IS NOT A PRECONDITION. If either new record cannot be read, `compositeAt` answers null and
       the chain below answers exactly as before this round (OHM in its band, else the whole sheet). */
    /* which records drew how many shapes into a composed collection — what the layer's sentence counts */
    const _made=new WeakMap();
    /* the records a composed collection cites, in their own words — the year book reads this off the answer */
    function _recordFor(made){ const ps=[['cshapes',made.cs,_csD],['ohm',made.ohm,made.late?_olD:_hbD],['clio',made.clio,_clD],['sheet',made.sheet!=null?1:0,_rsD]]
        .filter(x=>x[1]&&x[2]&&x[2].src).map(x=>({ tier:x[0], src:x[2].src, citation:x[2].citation||null }));
      return ps.length?{ tier:'composite', src:ps.map(x=>x.src).join(' + '), built:null, parts:ps }:null; }
    /* ⚠ (hist-colonial-era-borders) FROM 1886 THE ORDER IS CShapes → OpenHistoricalMap → Cliopatria. CShapes states
       sovereign states, so on 1886-01-01 the colonial blocs OHM states (the Congo Free State, German East Africa,
       Greenland under Denmark…) left the map — measured on the gate's grid, 85.8% of the world's land inside a
       polity on 1 July 1885 and 79.1% a year later. data/hist-borders-late.js is OHM on CShapes' days already less
       CShapes' ground (scripts/build-hist-clio.mjs --ohm-late), and data/hist-clio.js is cut against both, so this
       is again a union with no geometric decision in it. Either record unreadable, the others still compose. */
    /* ══ (deep-tier-reds) WHAT THE COMPOSITION READS IS ASKED FOR AT ONCE, NOT ONE RECORD AFTER ANOTHER ══════════════
       Of the four records a 1886–2019 instant is composed from, only the coast-snap MATCH needs another record's answer
       (a piece is drawn when its parent is) — the OHM-late rows, the Cliopatria rows and the snap rows in force at `t`
       are each a question about `t` alone. They were asked in a chain: CShapes opened and answered, THEN the two others
       opened and answered one after the other, THEN the snap record opened and answered. MEASURED 2026-11-16 (Playwright
       Chromium on the built, tiled site, clock to 1916-07-01 over Europe, the Natural Earth attributes held back as
       tests/r410-late.spec.js holds them): cshapes open 0.4→3.1 s, edges →3.5, at →5.8; clio + ohm-late open →6.5,
       ohm-late at →7.9, clio at →9.1; coast-snap open →9.7, at →13.0; borders on the map 14.4 s — every step waiting
       on the one before it, and on the nightly deep tier (a slower runner) the same chain ran past the test's 20 s on
       6 of 14 nights. `csSide` starts the three beside CShapes, so the instant costs the longest of them rather than
       their sum. Nothing is decided differently: the same keys, the same caches, the same failure rules (a record that
       cannot be read is left out; a build that throws drops the composition to CShapes alone, as before). */
    function csSide(year,mon,day,sources){ const t=_ymd(year,mon,day);
      /* the course file is asked for but not waited on: its arrival repaints the line (onArrive), and a composition
         keyed before it arrived (`ce-1`) is never reused after */
      coursesLoad();
      /* a record's rows at `t`, built once the names they carry (`hnFor`) are there — as collectionAt awaited them before */
      const part=(src,load,bnd,pre,build)=>{
        const pending=Promise.all([load(),hnLoad()]).then(async([d])=>{ if(!d) return { d:null };
          const k=pre+_epochKey(bnd(),t); let fc=cache.get(k); if(!fc){ fc=await build(d,year,mon,day); cache.set(k,fc); } return { d, k, fc }; });
        // Report a failed row read even when the index loaded, then let the other record compose.
        return observeBoundarySource(sources,src,pending,r=>!!r.fc).catch(()=>({d:null}));
      };
      const s={
        ol:part({id:'ohm-late',file:'data/hist-borders-late.js',kind:'shapes'},olLoad,()=>_olBnd,'ol',olFC),
        cl:part({id:'clio',file:'data/hist-clio.js',kind:'shapes'},clLoad,()=>_clBnd,'cl',clFC),
        /* (hist-polity-gaps) …and the sheet the pick rule gives (js/hist-sheet-pick.js `pickSheet`), its pieces cut against these records on this day, on the ground
           none of them states. MEASURED 2026-12-02: with no sheet from 1886 the land only the 1880 sheet stated (the Dendi
           kingdom, the Borgu states, Damagaram, the Nejd) left the map on 1 January 1886 — 85.8% of the world's land inside
           a polity on 1 July 1885, 83.8% a year later. */
        rs:observeBoundarySource(sources,{id:'sheet',file:'data/hist-eras-rest.js',kind:'shapes'},Promise.all([rsLoad(),hnLoad(),spLoad()]).then(async([d])=>{
          if(!d||!d.snaps) return { d:null }; const pk=pickSheet(year,d.snaps,CS_MIN); if(!pk) return { d, fc:null };
          const raw=await rsFC(d,pk.y,t); if(!raw) return { d:null };
          const corr=_eraState(raw,year); return { d, y:pk.y, k:rsKey(d,pk.y,t)+'|'+corr, corr, fc:_eraShow(raw,year) }; }),r=>!!r.d).catch(()=>({d:null})),
        snk:_snapEpoch(t)
      };
      s.snIx=observeBoundarySource(sources,{id:'coast-snap',file:'data/hist-coast-snap.js',kind:'shapes'},s.snk.then(k=>k?_snIxAt(k,t):null));
      /* awaited by csComposite; when CShapes does not answer they are left unread, which must not be an unhandled rejection */
      for(const p of Object.values(s)) p.catch(()=>{});
      return s; }
    /* the snap rows in force in one epoch of the record — a question about the epoch alone, so it is asked once per epoch */
    const _snIx=epochMemo();
    function _snIxAt(snk,t){ let p=_snIx.get(snk); if(!p){ p=_snH.at(t,'exclusive'); _snIx.set(snk,p); p.catch(()=>{ if(_snIx.get(snk)===p) _snIx.delete(snk); }); } return p; }
    async function csComposite(csKey,csfc,year,mon,day,side){ try{
      side=side||csSide(year,mon,day);
      const [o,c,r]=await Promise.all([side.ol,side.cl,side.rs]); if(!c.d&&!o.d&&!r.d) return null;
      const missing=[]; if(!o.d) missing.push('ohm-late'); if(!c.d) missing.push('clio'); if(!r.d) missing.push('sheet');
      const t=_ymd(year,mon,day), parts=[], keys=[];
      let ol=null; if(o.d){ ol=o.fc; if(ol&&ol.features.length){ parts.push(ol); keys.push(o.k); } else ol=null; }
      let cl=null; if(c.d){ cl=c.fc; if(cl&&cl.features.length){ parts.push(cl); keys.push(c.k); } else cl=null; }
      let rs=null; if(r.d){ rs=r.fc; if(rs&&rs.features.length){ parts.push(rs); keys.push(r.k); } else rs=null; }
      if(!parts.length) return null;
      /* (coast-snap-gaps) the land the records' coasts left out, under the one polity that bounds it */
      const snk=await side.snk; if(snk) keys.push(snk); else missing.push('coast-snap');
      let key='cp:'+csKey+'|'+keys.join('|')+'|ce'+_courseEp(t);
      let fc=cache.get(key);
      if(!fc){ const base=csfc.features.concat(...parts.map(p=>p.features)), sn=snk?await _snapsFor(base,t,side.snIx):[];
        // The draw key must change when the rows recover even if the index already gave us the epoch.
        if(sn===null){ missing.push('coast-snap'); key+='|sn-unread'; }
        fc={type:'FeatureCollection',features:base.concat(sn||[])}; _tOf.set(fc,t);
        _lnOf.set(fc,new Map([[_courseEp(t),{type:'FeatureCollection',features:_linesFor(csfc,t).features.concat(...parts.map(p=>_linesFor(p,t).features))}]]));
        _made.set(fc,{cs:csfc.features.length,ohm:ol?ol.features.length:0,late:!!ol,clio:cl?cl.features.length:0,sheet:rs?r.y:null}); if(sn!==null) cache.set(key,fc); }
      return { key, fc, corr:rs?r.corr:false, tier:'composite', sheet:rs?r.y:null, record:_recordFor(_made.get(fc)), ...(missing.length?{missing}:{}) }; }catch(_){ return null; } }
    /* (hist-colonial-era-borders) data/hist-borders-late.js — OpenHistoricalMap's relations on CShapes' days, less the
       ground CShapes states, cut by scripts/build-hist-clio.mjs. Its reach is the bundle's own `window`; nothing here
       copies it (a year past it simply has no rows). Ends are EXCLUSIVE, as in data/hist-borders.js. The names travel
       with the polygon, as `hbFC` reads them. */
    let _olD=null,_olP=null,_olH=null,_olBnd=null; const _olGeom=new WeakMap();
    function olLoad(){ if(_olD) return Promise.resolve(_olD); if(_olP) return _olP;
      _olP=Promise.resolve().then(()=>HB().open({file:'data/hist-borders-late.js',global:'__HISTBLATE'}))
        .then(h=>h?h.edges('exclusive',_ymd(CS_MIN,1,1),_ymd(CS_MAX+1,1,1)).then(b=>{ _olBnd=_edgesOpened('ohm-late','day',b); _olH=h; _olD=h.data; return _olD; }):null)
        .catch(()=>null)
        .then(d=>{ if(!d) _olP=null; return d; });
      return _olP; }
    async function olFC(d,year,mon,day){ const feats=[];
      const ix=await _olH.at(_ymd(year,mon,day),'exclusive'); d=_olH.view?.(ix)||d;
      for(const i of ix){ const f=d.feats[i], NAME=f[0].en;
        let g=_olGeom.get(f); if(!g){ const polys=f[8].map(poly=>poly.map(ri=>d.rings[ri]));
          g=(polys.length===1)?{type:'Polygon',coordinates:polys[0]}:{type:'MultiPolygon',coordinates:polys}; _olGeom.set(f,g); _rowOf.set(g,{sourceRow:f,rec:'ohm-late',d,i,file:'data/hist-borders-late.js'}); }
        feats.push({type:'Feature',geometry:g,properties:Object.assign({NAME:NAME,name:NAME,_i18n:hnFor('histBorders',NAME,f[1],f[0])||f[0],_rec:'ohm'},f[1]?{_qid:f[1]}:{})}); }
      return {type:'FeatureCollection',features:feats}; }
    let _clD=null,_clP=null,_clH=null,_clBnd=null; const _clGeom=new WeakMap();
    function clLoad(){ if(_clD) return Promise.resolve(_clD); if(_clP) return _clP;
      _clP=Promise.resolve().then(()=>HB().open({file:'data/hist-clio.js',global:'__HISTCLIO'}))
        /* every edge the record has: its rows all end by CShapes' first day, and no clock reaches below the record's deepest sheet */
        .then(h=>h?h.edges('exclusive',_ymd(-999999,1,1),_ymd(CS_MAX+1,1,1)).then(b=>{ _clBnd=_edgesOpened('clio','year',b); _clH=h; _clD=h.data; return _clD; }):null)
        .catch(()=>null)
        .then(d=>{ if(!d) _clP=null; return d; });
      return _clP; }
    function _clGeomOf(d,idx){ let g=_clGeom.get(d.feats[idx]); if(g) return g;
      const polys=d.feats[idx][8].map(poly=>poly.map(ri=>d.rings[ri]));
      g=(polys.length===1)?{type:'Polygon',coordinates:polys[0]}:{type:'MultiPolygon',coordinates:polys};
      _clGeom.set(d.feats[idx],g); _rowOf.set(g,{sourceRow:d.feats[idx],rec:'clio',d,i:idx,file:'data/hist-clio.js'}); return g; }
    /* the Cliopatria rows in force at an instant. ⚠ A ROW IS DATED TO THE YEAR (its start is 1 January
       of the year Cliopatria names — the record states no day), except where its edge is a day
       OpenHistoricalMap states (the builder split it there). `_rec` names the record for the sentence and
       the click; `_wiki` is the English Wikipedia article Cliopatria binds the row to, `_of` the polity the
       row is a member of in Cliopatria's own hierarchy (`PARTOF`, the field the sheets use for the same fact).
       ⚠ A REALM IS DRAWN OVER ITS MEMBERS. Cliopatria states «(Holy Roman Empire)», «(Kingdom of France)»
       as the union of member rows that are polities of their own (the Kingdom of Bohemia, the County of
       Champagne); `_realm` marks the aggregate. Its outline and its name are on the map — a reader in 1250
       sees the Empire and its principalities at once — and the label layers, which are the click targets,
       answer for each by its own name. */
    async function clFC(d,year,mon,day){ const feats=[];
      const ix=await _clH.at(_ymd(year,mon,day),'exclusive'); d=_clH.view?.(ix)||d;
      for(const i of ix) feats.push({type:'Feature',geometry:_clGeomOf(d,i),properties:_clProps(d.feats[i],d)});
      return {type:'FeatureCollection',features:feats}; }
    /* one Cliopatria row's properties — the map's (`clFC`) and the place timeline's (`placeRecords`), so the two cannot
       disagree about which name a row carries, which it withholds, or which realm it belongs to */
    function _clProps(f,head){ const m=f[9]||{}, title=reviewedClioTitle(f), own=title?{en:title.nameEn,jp:title.nameJp}:f[0], NAME=own.en||'', qid=title?.qid||f[1];   /* `head`: the bundle's head (its `places` sentences) */
        /* (hist-coverage-expansion) a name scripts/histclio/review.json withholds — the shape is Cliopatria's,
           the name is not drawn before the year history places the polity's beginning or after its end
           (clio-lifespan-review: `ws` says which, `wc` that the year is approximate), or between two lives
           under one name (histclio-review-gaps: `ws` 'gap', `wy` the last year of the first, `wz` the
           first of the second), and the card says so (`blankNote`, the same lane the sheets' withheld names use) */
        const W=m.wn?{_wName:m.wn,_wSide:m.ws||'end',_wYear:m.wy,_wQ:m.wq||'',_wBy:'history',_wCirca:m.wc?1:0}:null;
        if(W&&m.ws==='gap') W._wYear2=m.wz;
        /* (hist-findings-sweep) a name review.json `places` withholds on ground that was not that polity's — the card's
           sentence is the reviewed one, shipped in the bundle's `places` (`wp` indexes it) */
        if(W&&m.ws==='place'){ const P=((head&&head.places)||[])[m.wp]; if(P){ W._wNoteEn=P.en; W._wNoteJp=P.jp||P.en; } }
        /* (sudan-mahdist-1886) a polity review.json `ground` draws back to the year history gives: the outline is
           Cliopatria's first one for it (`hy`), carried back to `hs`, in place of the rows Cliopatria draws there (`ho`) —
           a derivation, so the card says so (`typeNote`). (clio-year-page-findings) `he`: the ground was the polity's
           from `hs` to `he` between two of its own rows, and the outline is its row of `hy` drawn back over those years */
        const H=m.hy!=null?Object.assign({_heldFrom:m.hs,_heldShape:m.hy,_heldOver:m.ho||''},m.he!=null?{_heldTo:m.he}:{}):null;
        return Object.assign(W?{NAME:'',_rec:'clio'}:{NAME:NAME,name:NAME,_i18n:hnFor('clio',NAME,qid,own)||own,_rec:'clio'},W||{},H||{},
          qid?{_qid:qid}:{},((title?.wiki||m.w)&&!W)?{_wiki:title?.wiki||m.w}:{},m.of?{_of:m.of,PARTOF:m.of}:{},m.r?{_realm:1}:{}); }
    /* ══ (coast-snap-gaps) THE LAND A RECORD'S COAST LEFT OUT, DRAWN UNDER THE ONE POLITY THAT BOUNDS IT ══════════════
       data/hist-coast-snap.js (scripts/histclio/coast-snap.mjs): at each instant, the pieces of land between a row's copy
       of the coast and the real coast (OpenStreetMap's, the base map's own, for a record whose terms allow it; Natural Earth
       1:10m's for a share-alike record — the bundle's `coasts`) that touch that row and no other polity, each a row naming its parent
       (`t` the record, `i` its row, `y` a sheet's year) and its years. Nothing is decided here either: a piece is drawn
       only when its parent is drawn at that instant, with the parent's own properties (name, realm, withheld name, label
       — whatever the record's reader made of it), plus `_coastSnap`, which the card reads (`typeNote`). It is never
       stroked (`_linesFor`): every edge of it is the sea or its parent's own line.
       ⚠ IT IS NOT A PRECONDITION. Unreadable, the composition answers without it, exactly as before. */
    let _snD=null,_snP=null,_snH=null,_snBnd=null; const _snGeom=new WeakMap();
    function snLoad(){ if(_snD) return Promise.resolve(_snD); if(_snP) return _snP;
      _snP=Promise.resolve().then(()=>HB().open({file:'data/hist-coast-snap.js',global:'__HISTCOASTSNAP'}))
        .then(h=>h?h.edges('exclusive',_ymd(-999999,1,1),_ymd(CS_MAX+1,1,1)).then(b=>{ _snBnd=_edgesOpened('coast-snap',null,b); _snH=h; _snD=h.data; return _snD; }):null)
        .catch(()=>null)
        .then(d=>{ if(!d) _snP=null; return d; });
      return _snP; }
    /* the parent a drawn shape is, in the snap rows' own key (`t:i`, a sheet's `sheet:y:i`) — from the row that drew it */
    const _snParentKey=r=>!r?null:(r.rec==='cshapes'||r.rec==='ohm-late'||r.rec==='ohm'||r.rec==='clio')?r.rec+':'+r.i:(r.rec==='sheet-rest'&&r.fi!=null)?'sheet:'+r.sheet+':'+r.fi:null;
    /* (coast-snap-detail) which coast a snap row reaches — the bundle's own statement for its record (`coasts`): OpenStreetMap's
       for a record whose terms allow it, Natural Earth's for a share-alike record (scripts/histclio/coast-snap.mjs `coastOf`) */
    const _snCoast=(d,m)=>(d&&d.coasts&&m&&d.coasts[m.t])||'ne';
    function _snGeomOf(d,idx,parentRow){ let g=_snGeom.get(d.feats[idx]); if(g) return g;
      const polys=d.feats[idx][8].map(poly=>poly.map(ri=>d.rings[ri]));
      g=(polys.length===1)?{type:'Polygon',coordinates:polys[0]}:{type:'MultiPolygon',coordinates:polys};
      _snGeom.set(d.feats[idx],g); _rowOf.set(g,{sourceRow:d.feats[idx],rec:'coast-snap',d,i:idx,file:'data/hist-coast-snap.js',parent:parentRow||null}); return g; }
    /* the snap record's epoch at `t` — a part of the composition's cache key (null when the record cannot be read) */
    async function _snapEpoch(t){ try{ const d=await snLoad(); return (d&&_snH)?'sn'+_epochKey(_snBnd,t):null; }catch(_){ return null; } }
    /* the snap pieces in force at `t` whose parents are among `features` (the shapes the composition draws then) → the
       features ([] when nothing is in force, null when the record cannot be read) */
    async function _snapsFor(features,t,ixP){ try{   /* `ixP`: the rows in force, already asked for (csSide) */
      let d=await snLoad(); if(!d||!_snH) return null;
      const ix=await (ixP||_snH.at(t,'exclusive')), feats=[]; d=_snH.view?.(ix)||d;
      if(!ix||!ix.length) return feats;
      const by=new Map(); for(const f of features){ const r=f.geometry?_rowOf.get(f.geometry):null, pk=_snParentKey(r); if(pk&&!by.has(pk)) by.set(pk,[f,r]); }
      for(const i of ix){ const m=d.feats[i][9]||{}, hit=by.get(m.t+':'+(m.y!=null?m.y+':':'')+m.i); if(!hit) continue;
        feats.push({type:'Feature',geometry:_snGeomOf(d,i,hit[1]),properties:Object.assign({},hit[0].properties,{_coastSnap:1,_coastSrc:_snCoast(d,m)})}); }
      return feats; }catch(_){ return null; } }   /* (hist-border-partial-records) null: the rows could not be read — not «no piece here» */
    let _rsD=null,_rsP=null,_rsH=null;
    function rsLoad(){ if(_rsD) return Promise.resolve(_rsD); if(_rsP) return _rsP;
      _rsP=Promise.resolve().then(()=>HB().open({file:'data/hist-eras-rest.js',global:'__HISTERASREST'}))
        .then(h=>{ if(h){ _rsH=h; _rsD=h.data; return _rsD; } return null; }, ()=>null)
        .then(d=>{ if(!d) _rsP=null; return d; });
      return _rsP; }
    const rsYears=d=>(d&&d.snaps)?d.snaps.map(s=>s.y):[];
    /* the sheet of year `y` as drawn at `t` — keyed by the sheet and the instant's epoch among its cuts */
    const _rsHead=(d,y)=>((d&&d.snaps)||[]).find(x=>x.y===y)||null;
    const rsKey=(d,y,t)=>'rs'+y+'@'+sheetEpoch(_rsHead(d,y),t);
    async function rsFC(d,y,t){ const k=rsKey(d,y,t); if(cache.has(k)) return cache.get(k);
      let sn=null; try{ sn=_rsH?await _rsH.snap(y):null; }catch(_){ sn=null; }
      if(!sn||!sn.feats) return null;
      const hd=_rsHead(d,y);
      const fc=_correctEra(_sheetFC(sn,_rsH.view?.(sn)||d,'sheet',t,hd&&hd.blankWhen),y); cache.set(k,fc); return fc; }
    /* the composed world at an instant before CShapes, or null when it cannot be composed */
    async function compositeAt(year,mon,day,sources){
      if(year>=CS_MIN) return null;
      coursesLoad(); const [cd,rd]=await Promise.all([
        observeBoundarySource(sources,{id:'clio',file:'data/hist-clio.js',kind:'shapes'},clLoad()),
        observeBoundarySource(sources,{id:'sheet',file:'data/hist-eras-rest.js',kind:'shapes'},rsLoad()),
        bcLoad(),hnLoad(),spLoad()
      ]);
      /* ⚠ (hist-border-partial-records) A RECORD THAT COULD NOT BE READ LEAVES ITS OWN GROUND UNDRAWN, NOT THE OTHERS'.
         Until this round either Cliopatria or the sheet unreadable made the whole composition null, and the chain below
         drew OpenHistoricalMap alone (the production report: 1750 with no Cliopatria and no sheet, two openings in one)
         — the ground the readable record states was dropped with the one that failed. Like `csComposite`, the records
         that were read compose; the answer says which did not (`missing`), and `go` asks again for it. */
      const missing=[]; if(!cd) missing.push('clio'); if(!rd) missing.push('sheet');
      const parts=[], keys=[], made={ohm:0,clio:0,sheet:null};
      if(year>=HB_MIN&&year<=HB_MAX){ const hd=await observeBoundarySource(sources,{id:'ohm',file:'data/hist-borders.js',kind:'shapes'},hbLoad());
        if(!hd) missing.push('ohm');
        if(hd){ let k; try{ k='hb'+hbEpoch(hd,year,mon,day); }catch(_){ k='hb'+year; }
          let fc=cache.get(k); if(!fc){ try{ fc=await hbFC(hd,year,mon,day); cache.set(k,fc); }catch(_){ fc=null; } }
          if(fc){ parts.push(fc); keys.push(k); made.ohm=fc.features.length; } else missing.push('ohm'); } }
      if(cd){ const k='cl'+_epochKey(_clBnd,_ymd(year,mon,day));
        let fc=cache.get(k); if(!fc){ try{ fc=await clFC(cd,year,mon,day); cache.set(k,fc); }catch(_){ fc=null; } }
        if(fc){ parts.push(fc); keys.push(k); made.clio=fc.features.length; } else missing.push('clio'); }
      let corr=false;
      /* (hist-polity-gaps) the sheet the pick rule gives, its pieces in force at `t` (js/hist-sheet-pick.js `pickSheet`, `pieceIn`) */
      const pk=rd?.snaps?pickSheet(year,rd.snaps,CS_MIN):null, ny=pk?pk.y:null;
      const t=_ymd(year,mon,day);
      if(ny!=null){ const raw=await rsFC(rd,ny,t);
        if(raw){ corr=_eraState(raw,year); const shown=_eraShow(raw,year); parts.push(shown); keys.push(rsKey(rd,ny,t)); made.sheet=ny; } else missing.push('sheet'); }
      if(!parts.length) return null;
      /* (coast-snap-gaps) the land the records' coasts left out, under the one polity that bounds it */
      const snk=await observeBoundarySource(sources,{id:'coast-snap',file:'data/hist-coast-snap.js',kind:'shapes'},_snapEpoch(t));
      if(snk) keys.push(snk); else missing.push('coast-snap');
      let key='cp:'+keys.join('|')+'|'+corr+'|ce'+_courseEp(t);
      let fc=cache.get(key);
      if(!fc){ const base=[].concat(...parts.map(p=>p.features)), sn=snk?await _snapsFor(base,t):[];
        if(sn===null){ missing.push('coast-snap'); key+='|sn-unread'; }
        fc={type:'FeatureCollection',features:base.concat(sn||[])}; _tOf.set(fc,t);
        _lnOf.set(fc,new Map([[_courseEp(t),{type:'FeatureCollection',features:[].concat(...parts.map(p=>_linesFor(p,t).features))}]]));
        _made.set(fc,made); if(sn!==null) cache.set(key,fc); }
      return { key, fc, corr, tier:'composite', sheet:made.sheet, record:_recordFor(_made.get(fc)), ...(missing.length?{missing}:{}) }; }
    /* ══ (place-through-time) WHO HELD ONE POINT, AND WHEN — THE PIECES OF «この場所の歴史» ═══════════════════════════
       js/place-history.js composes the timeline; the pieces come from HERE because every rule that decides what the map
       SAYS at a point lives in this module: which record is drawn in which years (`collectionAt` — CShapes with
       OpenHistoricalMap-late and Cliopatria from 1886; OpenHistoricalMap 1689–1885, Cliopatria and the nearest sheet
       before), the name a row is drawn with (`_csName` and its table, `_clProps` and the names it withholds, `_sheetFC`
       and `_eraShow`), and how the label reads in the reader's language (`tagSame`, the text the two label layers draw).
       The records are disjoint by construction (scripts/build-hist-clio.mjs cut each against the ones above it), so the
       pieces of all of them together are what the map draws over the point, instant by instant — nothing is chosen here.
       Each record is asked ONCE, on the thread that holds it (js/hist-bundles.js `contains`: exact rings, no sampling).
       ⚠ IT DRAWS NOTHING AND CHANGES NO «WHAT IS SHOWN» STATE; it shares the handles and the names lane with `go`.
       ⚠ A RECORD THAT COULD NOT BE READ IS NAMED IN `missing`, never answered as «nothing here».
       → { at:{lng,lat}, pieces:[…], records:[{tier,file,src,citation}], missing:[{tier,file,reason}], order:[tier…] }. A piece:
         tier 'cshapes' | 'ohm' (1689–1885) | 'ohm-late' (from 1886) | 'clio' | 'sheet';  file — the record;
         id { gw | qid | wiki | sheet };  name — the record's English after the drawing rules ('' when none is drawn);
         i18n — the names tuple;  label — what the map writes there in the reader's language;
         s, e — YYYYMMDD, the END EXCLUSIVE;  sEdge / eEdge — what the edge IS:
           'stated'  the record states this day as an edge of this row here
           'reach'   the record's own first or last day, or the band the era layer draws it in — not an end of the polity
           'rename'  IntMap's era-name table (`_CS_ERA`, `tagSame`'s identities) changes the name drawn on this day
           'sheet'   a snapshot record: where the clock stops showing that sheet (its year is `sheet`)
           'review'  the reviewed span (data/hist-era-spans.json) turns a sheet's name on or off in that year
         rawS / rawE — the record's own edges before the reach was applied;  withheld { name, lines } — the name the
         record gives and why the map does not draw it;  unnamed — the record draws the shape without a name;
         realm / of / life — Cliopatria's hierarchy and the polity's own span in it;  notes — the record's own words. */
    const _kParts=k=>{ const y=Math.floor(k/10000), r=k-y*10000, m=Math.floor(r/100); return [y,m,r-m*100]; };
    const _today=()=>{ const now=new Date(); return _ymd(now.getFullYear(),now.getMonth()+1,now.getDate()); };
    const _kAfter=k=>{ const p=_kParts(k), t=new Date(0); t.setUTCFullYear(p[0],p[1]-1,p[2]); t.setUTCDate(t.getUTCDate()+1); return _ymd(t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate()); };
    const _kRow=(f,o)=>_ymd(f[o],f[o+1],f[o+2]);
    /* the text the two label layers draw for one feature's properties — `imtb-lbl2` (an unchanged country, `_same`)
       and `imtb-lbl` (the era name): their `text-field` expressions, read in JavaScript */
    const _labelText=p=>(p._same===1?(p._modName||p.NAME||p.name||''):(p._locName||p.NAME||p.name||''));
    /* the label one feature carries over the years [sY, eY], as `tagSame` writes it for each year drawn — the year
       enters only from `_labelFloor()` on, so below it one reading answers every year. → [{y, label}] runs */
    function _labelRuns(props,sY,eY){ const runs=[];
      const at=y=>{ const fc=tagSame({type:'FeatureCollection',features:[{type:'Feature',geometry:null,properties:Object.assign({},props)}]},y); return _labelText(fc.features[0].properties); };
      const push=(y,lb)=>{ const r=runs[runs.length-1]; if(!r||r.label!==lb) runs.push({y,label:lb}); };
      push(sY,at(sY));
      for(let y=Math.max(sY+1,_labelFloor()); y<=eY; y++) push(y,at(y));
      return runs; }
    /* a row's span cut where its drawn name changes (`_csName` reads the table at an instant and the drawn row; a bare
       year in the table is that gwcode's record boundary in that year, so the candidates are the table's instants
       clamped to the row) → [{k, name}] with k the first day of each name */
    function _csNameRuns(f){ const rs=_kRow(f,2), re=_kRow(f,5), cuts=new Set([rs]);
      for(const r of (_CS_ERA[f[1]]||[])){ const c=r[0]; let k=null;
        if(Array.isArray(c)) k=_ymd(c[0],c[1],c[2]); else if(typeof c==='number'&&c<9999) k=Math.max(_ymd(c,1,1),rs);
        if(k!=null&&k>rs&&k<=re) cuts.add(k); }
      const runs=[];
      for(const k of [...cuts].sort((a,b)=>a-b)){ const p=_kParts(k), nm=_csName(f[0],f[1],p[0],p[1],p[2],f);
        if(!runs.length||runs[runs.length-1].name!==nm) runs.push({k,name:nm}); }
      return runs; }
    /* the years the clock shows one sheet of data/hist-eras-rest.js — the pick rule's own answer (js/hist-sheet-pick.js
       `sheetReach`, which asks `pickSheet`) */
    function _sheetReach(y,sheets){ const floor=(()=>{ try{ return window.IntMapHistScale.FLOOR; }catch(_){ return Math.min(...sheets.map(s=>s.y)); } })();
      return _reachOf(y,sheets,CS_MIN,Math.min(floor,y),CS_MAX); }
    /* the last calendar year an exclusive end still covers */
    const _lastYear=e=>{ const p=_kParts(e); return (p[1]===1&&p[2]===1)?p[0]-1:p[0]; };
    function regionalInteriors(points){
      return localCourses?.regionalInteriors(points,{today:_today(),nextDay:_kAfter,
        load:file=>import('./data-door.js').then(({loadData})=>loadData(file,{as:'json'}))});
    }
    async function placeRecords(lng,lat,when){
      lng=+lng; lat=+lat; if(!isFinite(lng)||!isFinite(lat)) throw new Error('placeRecords: no point');
      const archive=readArchival(archival.near(lng,lat));
      const [csd,old,hbd,cld,rsd,snd]=await Promise.all([csLoad(),olLoad(),hbLoad(),clLoad(),rsLoad(),snLoad(),hnLoad(),spLoad(),loadContinuity()]);
      const L=[{tier:'cshapes',file:'data/cshapes.js',d:csd,h:()=>_csH},{tier:'ohm-late',file:'data/hist-borders-late.js',d:old,h:()=>_olH},{tier:'ohm',file:'data/hist-borders.js',d:hbd,h:()=>_hbH},
               {tier:'clio',file:'data/hist-clio.js',d:cld,h:()=>_clH},{tier:'sheet',file:'data/hist-eras-rest.js',d:rsd,h:()=>_rsH},
               /* (coast-snap-gaps) the land a record's coast left out — not a record of its own: each of its rows is its parent's piece */
               {tier:'coast-snap',file:'data/hist-coast-snap.js',d:snd,h:()=>_snH}];
      const ans=await Promise.all(L.map(x=>x.d?x.h().contains(lng,lat).then(v=>({v}),e=>({e})):Promise.resolve({e:{reason:'unreadable'}})));
      const out={ at:{lng,lat}, pieces:[], records:[], missing:[], order:L.slice(0,5).map(x=>x.tier),   /* `order` — highest precision first, the order the records were cut against each other */
        /* the first instant no record of the composition reaches (CShapes' last day + 1) — what a timeline's last gap runs to the present from */
        top:_ymd(CS_MAX+1,1,1) };
      out.governingAuthorities=(localCourses?.governingAreas||[]).filter(area=>area.holds(lng,lat)).map(area=>area.evidence);
      L.forEach((x,i)=>{ if(ans[i].e) out.missing.push({ tier:x.tier, file:x.file, reason:String((ans[i].e&&ans[i].e.reason)||'failed') });
        else out.records.push({ tier:x.tier, file:x.file, src:(x.d&&x.d.src)||null, citation:(x.d&&x.d.citation)||null }); });
      const P=out.pieces;
      /* one piece per run of one label (`props` null: the record draws no name there) */
      const emit=(base,props,s,e,sEdge,eEdge)=>{
        if(!(e>s)) return;
        const sY=_kParts(s)[0], runs=props?_labelRuns(props,sY,Math.max(sY,_lastYear(e))):[{y:sY,label:''}];
        runs.forEach((r,j)=>{ const a=j?_ymd(r.y,1,1):s, b=j<runs.length-1?_ymd(runs[j+1].y,1,1):e;
          P.push(Object.assign({},base,{ label:r.label, s:a, e:b, sEdge:j?'rename':sEdge, eEdge:j<runs.length-1?'rename':eEdge })); }); };
      /* (coast-snap-gaps) a piece of a snap row: its parent's piece over the snap row's years [s, e) — an edge that is not the
         parent's own is where the rows around the strip change and it is judged again (`snap`) */
      const within=(snap,lo,hi,sE,eE)=>!snap?{lo,hi,sE,eE}:{ lo:Math.max(lo,snap.s), hi:Math.min(hi,snap.e), sE:snap.s>lo?'snap':sE, eE:snap.e<hi?'snap':eE };
      const snapBase=(base,snap,props)=>{ if(!snap) return base;
        /* the snap's own sentence (a shape with only `_coastSnap` says nothing else), before what the parent's piece already says */
        const tn=typeNote({properties:{_coastSnap:1,_coastSrc:snap.coast}});
        return Object.assign({},base,{ coastSnap:{ file:snap.file, i:snap.i }, notes:[tn].concat(base.notes||[]) }); };
      /* CShapes: inclusive ends; its reach is 1886-01-01 … 2019-12-31 */
      const csRow=(f,snap,local)=>{ const rs=_kRow(f,2), reI=_kRow(f,5), re=_kAfter(reI);
        const w=within(snap,rs,re,rs<=_ymd(CS_MIN,1,1)?'reach':'stated',reI>=_ymd(CS_MAX,12,31)?'reach':'stated');
        const runs=_csNameRuns(f).map((r,j,a)=>({ name:r.name, s:r.k, e:j<a.length-1?a[j+1].k:re, sE:j?'rename':w.sE, eE:j<a.length-1?'rename':w.eE }))
          .map(r=>({ name:r.name, s:Math.max(r.s,w.lo), e:Math.min(r.e,w.hi), sE:r.s<w.lo?w.sE:r.sE, eE:r.e>w.hi?w.eE:r.eE }));
        runs.forEach(r=>{ const NAME=r.name, i18=hnFor('cshapes',NAME,null,null), props=Object.assign({NAME:NAME,name:NAME,_gw:f[1]},i18?{_i18n:i18}:{});
          const base={ tier:L[0].tier, file:L[0].file, id:{gw:f[1]}, name:NAME, i18n:i18||{en:NAME}, rawS:rs, rawE:re };
          if(local){
            const s=Math.max(r.s,local.from), e=Math.min(r.e,local.to);
            const date=local.proof.effective;
            const precision=local.proof.topology==='closed'?_LTB('Published geometry; parcel-scale tolerance unmeasured','公開境界データ。地籍単位の位置誤差は未測定'):
              local.proof.supply==='reviewed'?_LTB('Published boundary coordinates','公表された境界座標'):
              local.proof.precision==='surveyed'?_LTB('survey points','測点'):_LTB('line digitized from the annex','附属図から復元した線');
            const note=[local.proof.source,precision].filter(Boolean).join(' · ');
            emit({...base,notes:[note]},props,s,e,s===date?'stated':s===local.from?'handover':r.sE,e===date?'stated':r.eE);
          } else emit(snapBase(base,snap,props),props,r.s,r.e,r.sE,r.eE);
        }); };
      if(ans[0].v) for(const [,f] of ans[0].v.rows) csRow(f,null);
      for(const c of localCourses?.records||[]){
        if(!(c.holds||c.window.holds)(lng,lat)) continue;
        for(const [from,to] of localCourses.spans(c,out.top)){
          if(from>=to) continue;
          const [y,m,d]=_kParts(from), when=new Date(0);
          when.setFullYear(y,m-1,d); when.setHours(12,0,0,0);
          const patched=await collectionAt(when);
          const local=_localOf.get(patched?.fc)?.applied.find(entry=>entry.c===c);
          if(!local) continue;
          const hit=shapesAt(patched.fc.features,{lng,lat},0).find(f=>c.sides.includes(f.properties?._gw)&&!f.properties._coastSnap);
          const row=hit&&_rowOf.get(hit.geometry)?.sourceRow;
          if(!row) continue;
          // Only replace the affected owners' spans; leave the rest of the chronology intact.
          for(let i=P.length-1;i>=0;i--){
            const p=P[i];
            if(p.tier!==L[0].tier||!c.sides.includes(p.id?.gw)||p.e<=from||p.s>=to) continue;
            const outside=[];
            if(p.s<from) outside.push({...p,e:from,eEdge:'handover'});
            if(p.e>to) outside.push({...p,s:to,sEdge:'handover'});
            P.splice(i,1,...outside);
          }
          csRow(row,null,{from,to,proof:local.proof});
          if(!out.records.some(r=>r.file===local.proof.review.url))
            out.records.push({tier:'country-course',file:local.proof.review.url,src:local.proof.source,citation:null});
        }
      }
      /* OpenHistoricalMap — exclusive ends; drawn in the band its own head states (late) or the band the era layer draws it in */
      const ohmRow=(f,rec,lo0,hi0,snap)=>{ const tier=rec.tier, file=rec.file, rs=_kRow(f,2), re=_kRow(f,5), NAME=f[0].en;
        const s=Math.max(rs,lo0), e=Math.min(re,hi0); if(!(e>s)) return;
        const w=within(snap,s,e,rs<=lo0?'reach':'stated',re>=hi0?'reach':'stated');
        const i18=hnFor('histBorders',NAME,f[1],f[0])||f[0], props=Object.assign({NAME:NAME,name:NAME,_i18n:i18,_rec:'ohm'},f[1]?{_qid:f[1]}:{});
        emit(snapBase({ tier, file, id:f[1]?{qid:f[1]}:{}, name:NAME, i18n:i18, rawS:rs, rawE:re },snap,props), props, w.lo, w.hi, w.sE, w.eE); };
      const lateB=old&&old.window?[_ymd(old.window[0],1,1),_ymd(old.window[1]+1,1,1)]:null, hbB=[_ymd(HB_MIN,1,1),_ymd(HB_MAX+1,1,1)];
      if(ans[1].v&&lateB) for(const [,f] of ans[1].v.rows) ohmRow(f,L[1],lateB[0],lateB[1],null);
      if(ans[2].v) for(const [,f] of ans[2].v.rows) ohmRow(f,L[2],hbB[0],hbB[1],null);
      /* Cliopatria — exclusive ends, dated to the year; its reach is its head's window */
      const clB=(()=>{ const w=(cld&&cld.window)||[-Infinity,Infinity]; return [_ymd(w[0],1,1),_ymd(w[1]+1,1,1)]; })();
      const clRow=(f,snap)=>{ const rs=_kRow(f,2), re=_kRow(f,5), p=_clProps(f,cld);
        const s=Math.max(rs,clB[0]), e=Math.min(re,clB[1]); if(!(e>s)) return;
        const w=within(snap,s,e,rs<=clB[0]?'reach':'stated',re>=clB[1]?'reach':'stated');
        const en=(f[0]&&f[0].en)||'';
        const base={ tier:L[3].tier, file:L[3].file, id:Object.assign({},p._qid?{qid:p._qid}:{},p._wiki?{wiki:p._wiki}:{}), name:p.NAME||'', i18n:p._i18n||null, rawS:rs, rawE:re,
          realm:!!p._realm, of:p._of||null, life:(cld&&cld.ids&&en&&cld.ids[en])||null };
        if(p._wName) base.withheld={ name:p._wName, lines:(blankNote({properties:p})||{}).lines||[] };
        if(p._heldShape!=null){ const tn=typeNote({properties:p}); if(tn) base.notes=[tn]; }
        emit(snapBase(base,snap,p), p._wName?null:p, w.lo, w.hi, w.sE, w.eE); };
      if(ans[3].v) for(const [,f] of ans[3].v.rows) clRow(f,null);
      /* the sheets — a snapshot answers the years `nearest` gives it, and its names are asked at the reader's year (`_eraShow`).
         `ft` is [index, names, facts] (the door's `contains`), or null for an unnamed shape */
      const sheetRow=(y,ft,a0,b0,snap,blankDates)=>{
        const start=_ymd(a0,1,1), end=_ymd(b0+1,1,1);
        const dates=ft?ft[2]?.on:blankDates;
        const pieceStart=dates?Math.max(start,dates[0]):start;
        const pieceEnd=dates?Math.min(end,dates[1]):end;
        const span=within(snap,pieceStart,pieceEnd,pieceStart>start?'cut':'sheet',pieceEnd<end?'cut':'sheet');
        if(span.hi<=span.lo) return;
        const a=_kParts(span.lo)[0], b=_lastYear(span.hi);
        /* the row of the polygon, through the map's own sheet builder (the rings are not needed) */
        const mini=_sheetFC({feats:ft?[[ft[1],ft[2],[[0]]]]:[],blank:ft?[]:[[[0]]],blankPrecision:null},{rings:[]},'sheet');
        mini.features.forEach(fx=>{ const nm=fx.properties.NAME||'';
          /* where the reviewed span turns the name on or off inside the sheet's years — only the cut years; whether the
             name is drawn in each part is `_eraShow`'s answer at that part's first year */
          const row=nm?_spRow(nm):null, cuts=[a];
          if(row){ if(row.s!=null&&row.s>a&&row.s<=b) cuts.push(row.s); if(row.e!=null&&row.e+1>a&&row.e+1<=b) cuts.push(row.e+1); }
          cuts.sort((x,z)=>x-z);
          cuts.forEach((y0,j)=>{ const y1=j<cuts.length-1?cuts[j+1]-1:b;
            const p=_eraShow({type:'FeatureCollection',features:[fx]},y0).features[0].properties;
            let base={ tier:L[4].tier, file:L[4].file, id:{sheet:y}, sheet:y, name:p.NAME||'', i18n:p._i18n||null };
            if(!nm){ base.unnamed=true; base.notes=(blankNote({properties:p})||{}).lines||[]; }
            else if(p._wName) base.withheld={ name:p._wName, lines:(blankNote({properties:p})||{}).lines||[] };
            else if(p.PARTOF||p.SUBJECTO){ const nl=(blankNote({properties:Object.assign({},p,{NAME:''})})||{}).lines||[]; if(nl.length) base.notes=nl; }
            base=snapBase(base,snap,p);
            const first=j===0, last=j===cuts.length-1;
            emit(base, (p.NAME&&!p._wName)?p:null, first?span.lo:_ymd(y0,1,1), last?span.hi:_ymd(y1+1,1,1),
              first?span.sE:'review', last?span.eE:'review'); }); }); };
      const ys=rsd&&rsd.snaps?rsd.snaps:[];
      if(ans[4].v&&rsd) for(const sh of ans[4].v.sheets){ const [a,b]=_sheetReach(sh.y,ys); if(b<a) continue;
        /* (hist-polity-gaps) a piece is drawn only over its own dates inside the reach (js/hist-sheet-pick.js `pieceIn`) */
        const bw=_rsHead(rsd,sh.y)?.blankWhen||[];
        for(const ft of sh.feats) sheetRow(sh.y,ft,a,b,null);
        for(const k of sh.blank) sheetRow(sh.y,null,a,b,null,bw[k]); }
      /* (coast-snap-gaps) each snap row over the point is its parent's piece over the snap's years. The row carries what its
         parent says (its name and identifier, `d` its dates, `m` a Cliopatria row's meta, `a` a sheet polygon's facts), so
         the parent's whole instant is not fetched to name it */
      if(ans[5].v) for(const [i,f] of ans[5].v.rows){ const m=f[9]||{}, snap={ s:_kRow(f,2), e:_kRow(f,5), file:L[5].file, i, coast:_snCoast(snd,m) };
        const pf=m.d?[f[0],f[1],...m.d,null,m.m||undefined]:null;
        if(m.t==='cshapes'&&pf) csRow(pf,snap);
        else if(m.t==='ohm-late'&&pf&&lateB) ohmRow(pf,L[1],lateB[0],lateB[1],snap);
        else if(m.t==='ohm'&&pf) ohmRow(pf,L[2],hbB[0],hbB[1],snap);
        else if(m.t==='clio'&&pf) clRow(pf,snap);
        else if(m.t==='sheet'&&m.y!=null&&rsd){ const [a,b]=_sheetReach(m.y,ys); sheetRow(m.y,[m.i,f[0],m.a||{}],a,b,snap); } }
      out.order.unshift(ARCHIVAL_TERRITORY);
      for(const {file,rows,error} of await archive){
        if(error){ out.missing.push({tier:ARCHIVAL_TERRITORY,file,reason:error.reason||'unreadable'}); continue; }
        for(const {gw,qid,from,to,geometry,label,source} of rows){
          // The archive supersedes this country's earlier footprint within
          // its dates, including the old footprint outside the new one.
          let replaced=null;
          for(let i=P.length-1;i>=0;i--){
            const p=P[i];
            const owner=p.tier==='cshapes' ? p.id?.gw===gw : (p.tier==='ohm-late'&&qid&&p.id?.qid===qid);
            if(!owner||p.e<=from||p.s>=to) continue;
            replaced??=p;
            const outside=[];
            if(p.s<from) outside.push({...p,e:from,eEdge:'handover'});
            if(p.e>to) outside.push({...p,s:to,sEdge:'handover'});
            P.splice(i,1,...outside);
          }
          if(!shapesAt([{geometry}],{lng,lat},0).length) continue;
          const name=label?.en||replaced?.name, i18n=label||replaced?.i18n;
          if(!name) continue;
          const props={NAME:name,name,_gw:gw,_i18n:i18n};
          emit({tier:ARCHIVAL_TERRITORY,file,id:{gw,...(qid&&{qid})},name,i18n,rawS:from,rawE:to,
            notes:[archivalCredit(source)]},props,from,to,'handover','handover');
          if(!out.records.some(r=>r.file===file&&r.citation===source.url))
            out.records.push({tier:ARCHIVAL_TERRITORY,file,src:archivalCredit(source),citation:source.url});
        }
      }
      const regional=await regionalInteriors([[lng,lat]]);
      out.missing.push(...(regional?.missing||[]));
      for(const local of regional?.windows||[]){
        if(!local.holds(lng,lat)) continue;
        const {source,survey,since,until,owner}=local.evidence;
        const end=(local.exclusions||[]).reduce((day,area)=>area.holds(lng,lat)?Math.min(day,area.day):day,until);
        if(end<=since) continue;
        const gw=local.feature.properties._gw, i18=hnFor('cshapes',owner,null,null);
        const props={...local.feature.properties,...(i18&&{_i18n:i18})};
        const tier='dated-interior', file=survey;
        const ownership={...local.evidence,until:end};
        emit({tier,file,id:{gw},name:owner,i18n:i18||{en:owner},notes:[source],ownership},props,since,end,'reach','reach');
        if(!out.records.some(record=>record.tier===tier&&record.file===file))
          out.records.push({tier,file,src:source,citation:null});
      }
      if(when!=null) {
        try { out.boundaryEvidence=await boundaryEvidenceAt(when,{lng,lat},{regional:regional||null}); }
        catch (_) { out.boundaryEvidence=null; }
      }
      P.sort((x,y)=>x.s-y.s||x.e-y.e);
      return out; }
    /* ══ (#R520) 一国につき一つ — THE ERA NAMES GET THEIR OWN POINT SOURCE ══════════════════════
       「昔の国名ラベルが1国につき何十個も出る。」 `imtb-lbl` / `imtb-lbl2` took their text FROM THE
       BORDER POLYGONS — `source:'imtb-src'` with `symbol-placement:'point'` — and that is not one
       label per country. maplibre-gl's symbol bucket (dist/…-worker-dev.js, `addFeature`) does this
       with a polygon:
           else if (feature.type === 'Polygon') {
             for (const polygon of classifyRings(feature.geometry, 0)) {
               const poi = findPoleOfInaccessibility(polygon, 16);
               addSymbolAtAnchor(…, new Anchor(poi.x, poi.y, 0));
             } }
       — ONE label candidate PER OUTER RING. MEASURED against the data this app actually ships,
       data/cshapes.js, which answers every year 1886–2019:
           1900-07-01   151 features → 1,583 outer rings   (Japan 30 · Korea 7 · China 21 · Canada 268)
           1914-07-01   150 features → 1,642 outer rings
           1938-07-01   173 features → 1,671 outer rings   (Canada 268 · Indonesia 136 · Chile 124)
       — and it is not one dataset's shape. data/hist-borders.js, the OpenHistoricalMap window #R518
       gave 1850–1885 and #R690 widened to 1689–1885, is worse:
           1860-06-15   210 features → 1,934 outer rings
           1875-06-15   167 features → 2,192 outer rings
       and the remote aourednik snapshots, which answer whatever those two do not, are the same:
       world_1900 has 166 distinct names spread over 516 outer rings, world_1938's «Empire of Japan»
       alone has 62. So the collision grid was being asked to place ten times more country names than
       there were countries, and every island with room around it kept its own copy — the reported
       thicket of 「大日本帝国」「朝鮮」 over the Japanese and Korean archipelagos.
       ⚠ THIS IS NOT A COLLISION-DETECTION BUG, and `text-padding` is not the answer. `text-allow-overlap`
       is off, the two layers are mutually exclusive on `_same`, and collision only ever sees candidates
       that were already made. Widening the padding hides candidates that should never have existed —
       and hides real countries along with them. The candidates are what is wrong.
       The fix is the shape modern `ofm-country` has had all along: its names come from the vector
       tiles' `place` layer, which is POINT data — one point per country. So the era names get a point
       source of their own, one Point per era identity, rebuilt from `imtb-src` on every push.
       `imtb-src` itself is untouched: it is still the borders, the fill, the click target, the Compare
       paint and `resolveHist`'s geometry, and it is still the source that carries the attribution for
       both (its `imtb-line` is visible in exactly the moments the labels are). */
    const _lblParts=(typeof WeakMap!=='undefined')?new WeakMap():null;   /* geometry object → its parts, with their areas and their label anchors. `_csGeomOf` memoizes ONE geometry object per CShapes record, so a decade of travel pays for a country's poles once. */
    function _ringArea(r){ let s=0; for(let i=0,j=r.length-1;i<r.length;j=i++) s+=(r[j][0]-r[i][0])*(r[j][1]+r[i][1]); return Math.abs(s/2); }
    /* EVERY polygon (outer ring + its holes) a geometry is made of, largest first, so that
       `list[0]` is the one #R520 named: Honshū for Japan, the mainland for Chile — not whichever
       ring the data happens to list first. ⚠ That order is what chooses the ANCHOR EVERY EXISTING
       LABEL ALREADY HAS, so it is the old `_mainPoly`'s comparison unchanged: square degrees,
       first of equals (`sort` is stable, and the parts arrive in the record's own order). */
    function _partsOf(geom){ try{ if(_lblParts&&_lblParts.has(geom)) return _lblParts.get(geom); }catch(_){}
      let out=[];
      try{ const t=geom&&geom.type, cs=geom&&geom.coordinates;
        const polys=(t==='Polygon')?[cs]:(t==='MultiPolygon')?cs:null;
        if(polys) for(const p of polys){ const r=p&&p[0]; if(!r||r.length<4) continue; out.push({poly:p,area:_ringArea(r)}); }
        out.sort((a,b)=>b.area-a.area);
      }catch(_){ out=[]; }
      try{ if(_lblParts) _lblParts.set(geom,out); }catch(_){}
      return out; }
    /* ══ ⚠ (#R707) THE AREA A PART COVERS ON THE PLANET, WHICH SQUARE DEGREES ARE NOT ══════════
       One square degree is 12,364 km² at the equator and 1,078 at 80°N, so in `_ringArea`'s units
       Ellesmere Island and the Deccan are the same size. The rule below has to tell an Arctic
       island of a country that already has its name from a territory on another continent that
       does not, so it asks the sphere. Spherical excess, with dλ wrapped into (-180,180] so a ring
       crossing the antimeridian is measured rather than wrapped around the world.
       ⚠ The OUTER ring only, exactly as `_ringArea` does: a hole can only make a part look bigger
       than it is, never smaller, and no hole in this record is anywhere near the floor below. */
    const _R_KM=6371.0088, _D2R=Math.PI/180, _KM2_PER_DEG2=(_R_KM*Math.PI/180)*(_R_KM*Math.PI/180);
    function _ringKm2(r){ let s=0;
      for(let i=0,j=r.length-1;i<r.length;j=i++){ let dl=r[i][0]-r[j][0];
        if(dl>180) dl-=360; else if(dl<-180) dl+=360;
        s+=dl*_D2R*(2+Math.sin(r[j][1]*_D2R)+Math.sin(r[i][1]*_D2R)); }
      return Math.abs(s/2)*_R_KM*_R_KM; }
    function _partKm2(part){ if(part.km==null) part.km=_ringKm2(part.poly[0]); return part.km; }
    /* where the territory IS — the 3-D mean of its outline, put back on the sphere. ⚠ NOT the
       label anchor: `_pole` maximizes distance-to-edge, so on a concave body it lands nowhere near
       the middle (Canada's mainland anchor is at 119°W, its centre of outline at 90°W — 1,500 km
       apart), and the rule below asks where the two TERRITORIES are, not where their ink went.
       The 3-D mean needs no antimeridian case: a ring either side of 180° averages correctly. */
    function _partMid(part){ if(part.mid===undefined){ let x=0,y=0,z=0,n=0;
        for(const p of part.poly[0]){ const l=p[0]*_D2R,q=p[1]*_D2R,c=Math.cos(q); x+=c*Math.cos(l); y+=c*Math.sin(l); z+=Math.sin(q); n++; }
        part.mid=n?[Math.atan2(y/n,x/n)/_D2R,Math.atan2(z/n,Math.hypot(x/n,y/n))/_D2R]:null; }
      return part.mid; }
    function _gcKm(a,b){ const p1=a[1]*_D2R,p2=b[1]*_D2R,dl=(b[0]-a[0])*_D2R,dp=p2-p1;
      const sp=Math.sin(dp/2), sl=Math.sin(dl/2);
      return 2*_R_KM*Math.asin(Math.min(1,Math.sqrt(sp*sp+Math.cos(p1)*Math.cos(p2)*sl*sl))); }
    /* the radius of the disc of the same area — how wide the territory itself is, in the unit the
       distance between two territories’ centres is measured in. */
    const _discKm=(km2)=>Math.sqrt(km2/Math.PI);
    /* ══ ⚠⚠⚠ (#R707) THE ONE NUMBER IN THE RULE BELOW, AND WHAT IT WAS MEASURED AGAINST ══════
       OBSERVATION (2026-09-12, over the three shipped bundles — data/cshapes.js 1890-2015 by five,
       data/hist-borders.js 1690-1885 by five, and every sheet of data/hist-eras.js: 120 sheets,
       20,037 labels, 123,844 parts that are not their polity's largest):
         · every territory whose NAMELESSNESS is the defect is larger than this. The smallest is
           French Algeria (410,285 km², 1,304 km from the centre of France); above it sit Danish
           Greenland (404,671 km² / 2,201 km, 1800), Ottoman Tripolitania (883,277 / 2,091, 1900),
           Alaska (1,380,982 / 5,087, 1960) and Russian America (1,652,360 / 4,702, 1800).
         · every island the #R520 report was about is smaller, so none of them is renamed:
           Hokkaidō 78,061 km², Ireland 83,362, Luzon 94,455, Newfoundland 109,970, the South
           Island 113,916, Sulawesi 170,184.
       Any floor between 170,184 and 410,285 km² draws the same line for those two classes; this
       one sits inside that band. Its measured cost: +436 points on 20,033 (+2.2%), at most 7 added
       to any one sheet, and no polity in any bundle reaching five labels.
       EXPIRES when a bundle starts carrying territories BETWEEN those two sizes that belong to the
       other class — which is why the gate re-measures the two classes rather than this number
       (tests/shell-map-labels-checks.test.mjs (#R707)).
       CANONICAL: here. Nothing else in the app asks this question. */
    const _LBL_MIN_KM2=250000;
    /* signed distance from a point to a polygon's edges — positive inside, negative outside (the ray
       cast and the nearest edge in one pass). This is the function the pole below maximizes. */
    function _segD2(x,y,a,b){ let px=a[0],py=a[1],dx=b[0]-px,dy=b[1]-py;
      if(dx||dy){ const t=((x-px)*dx+(y-py)*dy)/(dx*dx+dy*dy); if(t>1){ px=b[0]; py=b[1]; } else if(t>0){ px+=dx*t; py+=dy*t; } }
      dx=x-px; dy=y-py; return dx*dx+dy*dy; }
    function _polyD(x,y,poly){ let inside=false,min=Infinity;
      for(let k=0;k<poly.length;k++){ const r=poly[k];
        for(let i=0,j=r.length-1;i<r.length;j=i++){ const a=r[i],b=r[j];
          if((a[1]>y)!==(b[1]>y)&&(x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])) inside=!inside;
          const dd=_segD2(x,y,a,b); if(dd<min) min=dd; } }
      return (min===Infinity?0:(inside?1:-1)*Math.sqrt(min)); }
    /* max-heap on a cell's optimistic bound — the priority queue the search below needs. Scanning the
       array for the best cell is O(n) per pop and turns one snapshot into seconds. */
    function _qPush(q,v){ q.push(v); let i=q.length-1; while(i>0){ const p=(i-1)>>1; if(q[p].m>=q[i].m) break; const t=q[p]; q[p]=q[i]; q[i]=t; i=p; } }
    function _qPop(q){ const top=q[0], last=q.pop(); if(q.length){ q[0]=last; let i=0; for(;;){ const l=2*i+1,r=l+1; let m=i;
      if(l<q.length&&q[l].m>q[m].m) m=l; if(r<q.length&&q[r].m>q[m].m) m=r; if(m===i) break; const t=q[m]; q[m]=q[i]; q[i]=t; i=m; } } return top; }
    /* pole of inaccessibility (Mapbox's polylabel, in lng/lat): the interior point furthest from any
       edge. The SAME quantity MapLibre computes per ring, so a country's one label lands where its
       biggest part's label already landed — the duplicates are simply never made. */
    function _pole(poly){ let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(const p of poly[0]){ if(p[0]<x0)x0=p[0]; if(p[1]<y0)y0=p[1]; if(p[0]>x1)x1=p[0]; if(p[1]>y1)y1=p[1]; }
      const w=x1-x0,h=y1-y0,cell=Math.min(w,h); if(!(cell>0)) return null;
      const prec=Math.max(Math.max(w,h)/1000,1e-4);
      const mk=(x,y,hh)=>{ const dd=_polyD(x,y,poly); return {x:x,y:y,h:hh,d:dd,m:dd+hh*Math.SQRT2}; };
      const q=[], hh0=cell/2;
      for(let x=x0;x<x1;x+=cell) for(let y=y0;y<y1;y+=cell) _qPush(q,mk(x+hh0,y+hh0,hh0));
      let best=mk(x0+w/2,y0+h/2,0);
      while(q.length){ const c=_qPop(q); if(c.d>best.d) best=c; if(c.m-best.d<=prec) continue;
        const g=c.h/2; _qPush(q,mk(c.x-g,c.y-g,g)); _qPush(q,mk(c.x+g,c.y-g,g)); _qPush(q,mk(c.x-g,c.y+g,g)); _qPush(q,mk(c.x+g,c.y+g,g)); }
      return (best.d>0)?[best.x,best.y]:null; }
    /* a ring of more than `n` points costs `n` distance tests per cell, and Russia's mainland ring has
       7,371 of them. Thinning the long ones halves a snapshot (MEASURED over CShapes 1914: 107 ms →
       59 ms for 150 countries) and moves the largest country's pole by 0.4°. ⚠ A thinned ring is a
       DIFFERENT polygon, so the answer is tested against the real one and recomputed exactly when it
       fell off the land: the label may be approximate, it may not be in the sea. */
    function _thinRing(r,n){ if(r.length<=n) return r; const o=[], st=r.length/n; for(let i=0;i<n;i++) o.push(r[Math.floor(i*st)]); o.push(r[0]); return o; }
    /* (#R707) ONE PART's anchor, memoized on the part — which is the same thing it was memoized on
       before, since a one-part geometry has exactly one part. `fbGeom` is what the degenerate-ring
       sampler falls back to: the whole geometry for the part that already carried the name (so that
       path is bit-for-bit what it was), the part alone for any added one. */
    function _anchor(part,fbGeom){ if(part.pt) return part.pt;
      let pt=null;
      try{ const lean=part.poly.map(r=>_thinRing(r,600));
        pt=_pole(lean);
        if(!pt||_polyD(pt[0],pt[1],part.poly)<=0) pt=_pole(part.poly);
        if(pt&&_polyD(pt[0],pt[1],part.poly)<=0) pt=null; }catch(_){ pt=null; }
      if(!pt){ try{ const p=_interiorPts(fbGeom||{type:'Polygon',coordinates:part.poly},1); pt=(p&&p[0])||null; }catch(_){} }   /* degenerate / self-intersecting ring → the sampler that already answers this question elsewhere */
      if(pt) part.pt=pt;
      return pt; }
    /* ══ ⚠⚠⚠ ONE Point per era identity — AND (#R707) ONE MORE WHERE THAT IDENTITY IS SOMEWHERE ELSE
       The grouping key is `NAME`, which is the identity the rest of this
       module already resolves by (`featureAt`, `geomFor`, `resolveHist`, `tagSame`), so a country whose
       snapshot lists it as several features still gets one name — and the point carries that feature's
       OWN properties, so `_same` (which of the two layers draws it), `_locName` / `_modName` (what it
       says) and `NAME` (what a click opens) are exactly what they were.
       ⚠ #R520 stopped at ONE point, and that is one CHANCE: `text-allow-overlap` is off, so a name
       whose single candidate loses the collision is not moved, it is GONE — and a record that puts
       a polity on two continents drew the second one with nothing on it. The parts that clear the
       two tests below (`_LBL_MIN_KM2`, and standing further from every kept part than the two are
       wide) get a point of their own; nothing else does, and the FIRST of them is bit-for-bit the
       point that was already there.
       ⚠ `_corrected` features are skipped: those are the ones `_mergeTibet` / `_mergeEastPrussia`
       renamed into their successor with `_modName:''`, i.e. whose label is deliberately empty already.
       ⚠⚠⚠ THE PROPERTIES ARE COPIED, AND THAT `Object.assign` IS LOAD-BEARING. Handing the point the
       polygon's own properties object costs nothing and reads better — and it makes this source
       UNWRITEABLE. js/geo-command-log.js `_sourceHolds` compares what a source already holds against
       what it is being handed, and skips a write that would change nothing; its own comment says why
       that needs care — «an object that was mutated is the same object». `tagSame` mutates each
       feature's properties IN PLACE when the late-arriving identities land (#R410), so a shared
       reference means the collection the source is holding changes at the same instant as the one
       being built from it: deep-equal, write skipped, tiles never re-parsed. `imtb-src` is exempt only
       because it is handed the very same object every time and `_sourceHolds` rule ① refuses to treat
       identity as equality. MEASURED at 1916: `imtb-src` re-parsed with «Austria-Hungary», the era
       labels kept drawing the untagged name, and the push that should have fixed them ran, built its
       151 features, and was dropped one layer below. A copy is a different object, so a real change is
       a real difference — and an unchanged year still skips, which is the point of that comparison.
       ══ ⚠⚠ (hist-fidelity-sweep) ONE NAME PER UNIT IS ONE RULE, AND THE SUBDIVISIONS WERE STILL ON THE OLD ONE ══
       js/time-admin1.js drew its era province names straight off the polygon source, so MapLibre made one
       candidate per OUTER RING — the #R520 thicket, one layer down. MEASURED on the 1950 view of Korea that
       landing-showcase photographed: Japan's 46 prefectures from data/hist-admin-fill.js are 135 outer rings
       — Okinawa 20, Tokyo 14, Kagoshima 12, Nagasaki 12 (Tsushima, Iki, the Gotō islands…) — so a name was
       offered up to twenty times (measured on the shipped bundle, 1950-07-01). So the subdivisions ask
       THIS function too (through `labelFC`), with `keyOf` naming a unit by its row rather than by its NAME:
       two different provinces may share a name at one instant (two «Washington County»), and one name per
       NAME would label only the larger of them.
       ══ ⚠⚠ …AND THE ORDER A NAME IS PLACED IN TRAVELS WITH IT ═══════════════════════════════════════════
       `_sort` is #R707's collision order, and its owner is js/time-admin1.js `sortKeyOf` (a polygon record
       publishes no rank, so the AREA a name stands on is the one quantity that orders two of them; MapLibre
       places the smallest key first, so the key is −log10 of the area). A subdivision arrives already
       stamped by `fcAt` and keeps its stamp (the copy below lets the feature's own properties win); a name
       that arrives without one is stamped here with the same key — tests/hist-fidelity-sweep-checks.test.mjs
       evaluates both and holds them equal. The era country names had no `symbol-sort-key` at all,
       and with `text-variable-anchor` a small country's name stepped onto its neighbour: MEASURED at
       1914-06-27, «Netherlands» (anchor 6.28°E 52.89°N, 0.7° from the German border) was placed over
       Germany while «Germany» — its pole 40 km from Kassel, under «Frankfurt am Main» — lost its only
       candidate. The area is the name's LARGEST part (`_partKm2`, the sphere) — every point of one name
       carries the same properties (#R707 ⑤), so a far territory's label is ordered with its polity's
       first one. The floor keeps log10 finite. */
    /* the box of the part each name point stands on, kept BESIDE the feature (not in its properties: every point of a name must read exactly what the first one does) */
    function _labelFC(fc,keyOf,asParts){ const feats=[];
      try{ const by=new Map();
        for(const f of ((fc&&fc.features)||[])){ const p=f.properties||{};
          if(p._corrected||!f.geometry) continue;
          const key=keyOf?String(keyOf(f)||''):String((p.NAME||p.name)||'').trim(); if(!key) continue;
          const ps=_partsOf(f.geometry); if(!ps.length) continue;
          /* ⚠ (#R707) EVERY part of EVERY feature of the name, not the largest feature's largest
             part. A record is free to list one polity as several features (Denmark and Greenland
             in the OHM window are two), and the old grouping dropped all but one of them before
             the question of where the name goes was even asked. */
          const cur=by.get(key)||[]; for(const part of ps) cur.push({part:part,f:f,geom:f.geometry}); by.set(key,cur); }
        by.forEach(list=>{
          /* largest first, across the features — so `list[0]` is the part the old code picked
             (the winning feature's main polygon IS the largest part of the name) and its anchor,
             the one label that exists today, does not move by a single degree. */
          list.sort((a,b)=>b.part.area-a.part.area);
          const own=list[0].f, kept=[];
          for(let i=0;i<list.length;i++){ const it=list[i];
            if(i>0){
              /* the sphere is only ever asked about a part that could clear the floor. A square
                 degree is at most _KM2_PER_DEG2 (at the equator), the list is sorted by square
                 degrees, so once that bound falls short nothing below it can pass either. */
              if(it.part.area*_KM2_PER_DEG2<_LBL_MIN_KM2) break;
              if(_partKm2(it.part)<_LBL_MIN_KM2) continue;
              /* …and two names must not read as one — which is NOT a second threshold, it is the
                 two territories measured against themselves. Their centres have to stand further
                 apart than the territories are wide: the sum of the radii of the discs of the same
                 area. Baffin Island (512,641 km², 1,099 km from the centre of the Canadian
                 mainland) fails on 404+1,606 km of radius, which is why «Canada» stays one label;
                 Alaska passes on 663+1,586 against 5,087 km. MEASURED over the three bundles: with
                 this rule «Canada», «Japan», «Philippines», «New Zealand», «United Kingdom» and
                 «French Polynesia (France)» gain no second label on any sheet of any of them.
                 ⚠ IT IS ASKED BEFORE THE POLE IS SEARCHED FOR. A rejected candidate must not pay
                 for an answer that is thrown away: Canada alone offers three islands over the floor
                 on every CShapes sheet, and `_pole` is the expensive half of this file. */
              const mid=_partMid(it.part);
              if(!mid||!kept.every(k=>{ const km=_partMid(k); return km&&_gcKm(mid,km)>_discKm(it.part.km)+_discKm(_partKm2(k)); })) continue;
            }
            /* (hist-fidelity-sweep) `asParts`: hand back the chosen PART as a polygon instead of its pole —
               the subdivision reader can choose its own anchor before the renderer splits the shape
               into tiles. The subdivisions ask this way: MEASURED on the shipped tier 1, searching the poles here
               took 391 ms for the 794 units in force at 1950-07-01 and 512 ms for the 688 of 1900, on the
               thread that paints; choosing the parts is the cheap half of this function. */
            const pt=asParts?null:_anchor(it.part,i===0?it.geom:null); if(!asParts&&!pt) continue;
            kept.push(it.part);
            /* every point of a name carries the SAME feature's properties — the one the single
               label carried before — so `_same` still decides which of the two layers draws it,
               `_locName`/`_modName` still say the same words, and `_clk` opens the same country
               from whichever of them was tapped. The copy is #R520's: see the note above. */
            feats.push({type:'Feature',geometry:asParts?{type:'Polygon',coordinates:it.part.poly}:{type:'Point',coordinates:[pt[0],pt[1]]},properties:Object.assign({_sort:-Math.log10(Math.max(_partKm2(list[0].part),1e-6))},own.properties)}); try{ const CE=window.IntMapCountryExtent; if(CE) Object.assign(feats.at(-1).properties,CE.labelDimensions(_polyBox(it.part.poly))); }catch(_){} } });
      }catch(_){}
      return {type:'FeatureCollection',features:feats}; }
    /* the names follow the borders on every push — one state, two sources. */
    /* (#R707) …and the unnamed-shape popup goes with them. It states what upstream says about ONE
       shape of the collection that was on the source; a new collection (another year, or the same
       year re-localized) makes that statement describe something that is no longer drawn. */
    /* The era label's extent is the polygon part it names, just as the modern label uses its
       own region. Base filters still distinguish the era and unchanged names. */
    function _polyBox(poly){ let w=Infinity,s=Infinity,e=-Infinity,n=-Infinity; try{ for(const r of (poly||[])) for(const c of r){ if(c[0]<w) w=c[0]; if(c[0]>e) e=c[0]; if(c[1]<s) s=c[1]; if(c[1]>n) n=c[1]; } }catch(_){} return isFinite(w)?[w,s,e,n]:null; }
    const _LBL_IDS=['imtb-lbl','imtb-lbl2'];
    function _fitEraNames(){ const CE=window.IntMapCountryExtent;
      if(CE) for(const id of _LBL_IDS) CE.applyNameFade(GE,id); }
    try{ GE().events.on('resize',_fitEraNames); }catch(_){}
    function _pushLbl(fc){ _blankClose(); try{ if(GE().layers.hasSource('imtb-lbl-src')){ const L=_labelFC(fc);
      _fitEraNames(); GE().layers.setSourceData('imtb-lbl-src',L); } }catch(_){} }
    function ensure(){ try{ if(!_imCanDraw()) return false;
      if(!GE().layers.hasSource('imtb-src')) GE().layers.addSource('imtb-src',{type:'geojson',data:{type:'FeatureCollection',features:[]},attribution:ERA_BORDER_CREDIT});
      /* ══ (#R531) THE STROKED OUTLINE IS NOT THE POLYGON ═══════════════════════════════════════
         「昔の国境は海岸より先まであるのが気持ち悪い。」 A political record's ring is two kinds of edge in
         one loop: the boundaries between polities, which only that record knows, and the polity's own
         copy of the COASTLINE, which the planet knows better. Measured on France 1900-07-01, the
         second kind runs up to 5.3 km from the real shore and contains one 40 km straight chord
         across open water from Sète to Le Grau-du-Roi — drawn in the same colour and the same width
         as `coast-only-line`, which was on screen at the same moment showing the true coast from the
         vector tiles. Two identical-looking lines, kilometres apart.
         So the coast copy is not corrected, it is not STROKED: `imtb-line` moved off the polygons to
         this line source, which carries only the BORDER runs (data/border-coast.js, built by
         scripts/build-border-coast.mjs). `imtb-fill` keeps the polygons — the click target and the
         label anchors are about the territory, which has not changed.
         ⚠ AND THE CREDIT MOVES WITH THE LINE. `imtb-src` kept the attribution because it was what
         drew; after this it only holds the click target, and the visible line would have come from a
         source that credits nobody. Both carry it — MapLibre folds identical strings into one. */
      if(!GE().layers.hasSource('imtb-ln-src')) { clearFrontierStroke(); GE().layers.addSource('imtb-ln-src',{type:'geojson',data:{type:'FeatureCollection',features:[]},attribution:ERA_BORDER_CREDIT}); }
      /* (#R520) the era NAMES — one Point per country, derived from `imtb-src` (see `_labelFC`). No `attribution`
         of its own: it is the same datasets, already credited by the source it is derived from, whose
         `imtb-line` is on screen in exactly the moments these labels are. */
      if(!GE().layers.hasSource('imtb-lbl-src')) GE().layers.addSource('imtb-lbl-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      const before=['ofm-country','ofm-city','ofm-other'].find(id=>{ try{ return !!GE().layers.has(id); }catch(_){ return false; } });
      /* whole-country click target (near-invisible fill) + a highlight fill (shown on click, like modern countries) */
      if(!GE().layers.has('imtb-fill')) GE().layers.add({id:'imtb-fill',type:'fill',source:'imtb-src',paint:{'fill-color':'#000000','fill-opacity':0.001}}, before);
      /* (#R212) 「歴史的国境線も同じものに統一して。」 — the same colour and the same zoom→width ladder as
         today's national border (js/border-style.js). Travelling in time must change WHERE a border
         runs, not what a border looks like. The literals are the fallback for a page where the module
         has not been evaluated, and they are the same numbers. */
      const _BS=(window.IntMapBorderStyle||{});
      /* Source precision changes the line pattern, never its geometry or legal recognition.
         Unknown precision keeps the existing solid stroke; it is not labelled as precise. */
      /* (hist-border-same-look) …and the WHOLE stroke, not only its colour and ladder: the layout, the
         paint and the dark casing under it are the objects today's `borders-only-line` /
         `borders-only-casing` are built from (js/border-style.js). Before, this layer had no casing
         and round caps, and was repainted dark grey on the pale base — three differences a reader saw
         the moment the clock left Now. The precision dash is the one thing this line adds. */
      if(!GE().layers.has('imtb-line')) GE().layers.add({id:'imtb-line',type:'line',source:'imtb-ln-src',layout:(_BS.layout?_BS.layout():{'line-join':'round'}),paint:Object.assign(_BS.paint?_BS.paint():{'line-color':'#d9dbe0','line-opacity':0.95,'line-width':['interpolate',['linear'],['zoom'],1,0.95,4,1.55,8,2.2,12,2.9]},{'line-dasharray':['match',['to-number',['coalesce',['get','BORDERPRECISION'],['get','borderprecision']],-1],1,['literal',[2,2]],2,['literal',[6,2]],['literal',[1,0]]]})}, before);
      // At the detail zoom where the historical outlines' simplification is visible,
      // label only a boundary whose source or reviewed local course states that it is approximate.
      const _LS=window.IntMapLabelScale;
      if(!GE().layers.has('imtb-approx-label')) GE().layers.add({id:'imtb-approx-label',type:'symbol',source:'imtb-ln-src',minzoom:8,
        filter:['==',['to-number',['coalesce',['get','BORDERPRECISION'],['get','borderprecision']],-1],1],
        layout:{'symbol-placement':'line','text-field':_approxLabel(),'text-size':_LS.sub(0.9),'text-font':['Noto Sans Regular']},
        paint:{'text-color':'#47494c','text-halo-color':'#ffffff','text-halo-width':_LS.halo(1.5)}},before);
      if(!GE().layers.has('imtb-casing')) GE().layers.add({id:'imtb-casing',type:'line',source:'imtb-ln-src',layout:(_BS.layout?_BS.layout():{'line-join':'round'}),paint:(_BS.casingPaint?_BS.casingPaint():{'line-color':'#000000','line-opacity':0.35,'line-width':['interpolate',['linear'],['zoom'],1,2.0,4,2.8,8,3.8,12,4.9]})}, 'imtb-line');
      /* (hist-modern-admin) today's border where the date's borders are today's — `borders-only-line` / `-casing`'s own
         layout and paint (js/border-style.js), so the two are the same stroke */
      if(!GE().layers.hasSource('imtb-now-src')) { paintedModernStroke=null; GE().layers.addSource('imtb-now-src',{type:'geojson',data:{type:'FeatureCollection',features:[]},attribution:'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}); }
      if(!GE().layers.has('imtb-now-line')) GE().layers.add({id:'imtb-now-line',type:'line',source:'imtb-now-src',layout:(_BS.layout?_BS.layout():{'line-join':'round'}),paint:(_BS.paint?_BS.paint():{'line-color':'#d9dbe0','line-opacity':0.95,'line-width':['interpolate',['linear'],['zoom'],1,0.95,4,1.55,8,2.2,12,2.9]})}, 'imtb-casing');   /* directly under the era line: a national border reads above every subdivision, as at Now */
      if(!GE().layers.has('imtb-now-casing')) GE().layers.add({id:'imtb-now-casing',type:'line',source:'imtb-now-src',layout:(_BS.layout?_BS.layout():{'line-join':'round'}),paint:(_BS.casingPaint?_BS.casingPaint():{'line-color':'#000000','line-opacity':0.35,'line-width':['interpolate',['linear'],['zoom'],1,2.0,4,2.8,8,3.8,12,4.9]})}, 'imtb-now-line');
      /* == (#R309) A PAST COUNTRY'S NAME IS A COUNTRY NAME ======================================
         「昔の国名ラベルの見た目や挙動も今の国名ラベルと完全に同じに。」 #R101 gave the RENAMED half its
         own smaller "era style" (that request was about the UNCHANGED half keeping the normal one), so
         the two era layers disagreed with each other AND with `ofm-country`. MEASURED on the built site
         at z4.2 in 1914, against js/place-labels.js `ofm-country`:
             text-font        imtb 'Noto Sans Regular'   ofm ['Noto Sans JP','Noto Sans SC']
             text-size (z1-4) imtb-lbl 8.5-12            ofm 12-17
             letter-spacing   imtb-lbl 0.06              ofm 0.08
             max-width        imtb-lbl 7                 ofm 8
             halo-width       1.5 / 1.4                  ofm 1.7
             colour           frozen #eef2ff / #e8eefc   ofm re-painted per basemap (applyLabelLang)
             maxzoom          imtb-lbl none              ofm 7
             minzoom          1.4                        ofm none
         Every number below is now the one `ofm-country` uses.
         ⚠ 'Noto Sans Regular' is the spelling js/map-typography.js documents as NOT AN INSTALLED
         FAMILY - MapLibre 5 treats a stack name as a CSS family list, so it fell to `sans-serif` and
         Windows drew one name in three system faces. The era text is ALREADY in the reader's language
         (`_locName` / `_modName` come out of `_LTB.arr`), which is exactly the case `readerFont()` exists
         for: `placeFont()` tests `name:ja` ON THE FEATURE, and an era feature carries no name keys at
         all, so it would send every era label to the pan-Han face. The colours below are the literals
         `ofm-country` is born with; `applyLabelLang` now re-applies them per basemap for these two too. */
      const _ERAFONT=(function(){ try{ return window.IntMapMapTypography.readerFont('bold'); }catch(_){ return ['Noto Sans SC Bold']; } })();   /* (news-type-polish) country names are bold, era and present alike */
      /* ⚠ (#R520) ONE CANDIDATE IS ONE CHANCE, AND THAT IS THE COST OF THE POINT SOURCE. Before this
         round a country had one label candidate per outer ring, so when the best one was blocked another
         island's copy was placed instead — the thicket was also, accidentally, the redundancy. MEASURED
         at 1916 over Europe the moment the duplicates went away: «German Empire» disappeared entirely,
         because Germany's pole of inaccessibility is 40 km from Kassel and its collision box lands on
         `ofm-city`'s «Frankfurt am Main», which wins. A country that had three parts kept its name; a
         country that has one never would have.
         `text-variable-anchor` is MapLibre's own answer to that: ONE symbol that may be placed at any of
         several positions around its anchor, rather than several symbols. The label stays single and
         stays on its country; it just steps aside from whatever is already there. `text-justify:'auto'`
         is required with it (otherwise a wrapped name keeps centre justification while sitting on the
         left of its anchor). ⚠ `ofm-country` does not need this and does not have it: its anchors come
         from OSM's `place` layer, where a cartographer put them in clear space. These anchors are
         computed from a border, which knows nothing about what else is drawn. */
      /* (hist-fidelity-sweep) …and the order they are tried in is the area each name stands on (`_sort`,
         stamped by `_labelFC` — see the note there): a variable anchor lets a small country's name step
         aside, and without an order it stepped onto the larger neighbour whose own name then had no room. */
      const _ERAVAR={'text-variable-anchor':['center','top','bottom','left','right'],'text-radial-offset':0.65,'text-justify':'auto','symbol-sort-key':['coalesce',['get','_sort'],0]};
      /* (#R711) Keep names eligible when zooming into their territory. The former z7 cutoff
         removed every country name even with its anchor in view and no competing symbol.
         Collision placement and the existing interior anchors still decide what fits. */
      /* (#R101) RENAMED countries (name differs from the present, e.g. Siam, Soviet Union, German Empire).
         Filtered to _same!=1 (see tagSame). */
      if(!GE().layers.has('imtb-lbl')) GE().layers.add({id:'imtb-lbl',type:'symbol',source:'imtb-lbl-src',filter:['!=',['coalesce',['get','_same'],0],1],layout:Object.assign({'symbol-placement':'point','text-field':['coalesce',['get','_locName'],['get','NAME'],['get','name'],''],'text-font':_ERAFONT,'text-letter-spacing':0.08,'text-size':_LS.place('country'),'text-max-width':8,'text-padding':6},_ERAVAR),paint:{'text-color':'#ffffff','text-halo-color':'rgba(0,0,0,0.9)','text-halo-width':_LS.halo(1.7)}});
      /* (#R101) UNCHANGED countries (same name as today, e.g. Japan, France) keep their normal country label style
         (matching ofm-country) rather than the era style — per request "国名が変わってない国は既存の国名ラベルのまま".
         Filtered to _same==1. Rendered from the era data so no country ever loses its label. */
      if(!GE().layers.has('imtb-lbl2')) GE().layers.add({id:'imtb-lbl2',type:'symbol',source:'imtb-lbl-src',filter:['==',['coalesce',['get','_same'],0],1],layout:Object.assign({'symbol-placement':'point','text-field':['coalesce',['get','_modName'],['get','NAME'],['get','name'],''],'text-font':_ERAFONT,'text-letter-spacing':0.08,'text-size':_LS.place('country'),'text-max-width':8,'text-padding':6},_ERAVAR),paint:{'text-color':'#ffffff','text-halo-color':'rgba(0,0,0,0.9)','text-halo-width':_LS.halo(1.7)}});
      /* (#R94k) clicking a historical label/border opens the SAME country card as a modern country: resolve the
         era polygon's NAME to its countryStats entry (a former state, or a modern country renamed for the era). */
      if(!_clickWired){ _clickWired=true;
        const _clk=(e)=>{ try{
          /* (#R108) while a country is ISOLATED, a click anywhere must NOT re-register as a historical-country click
             ("昔の国をisolateした状態でどこかをクリックすると国名をクリックした判定になってしまう"). */
          if(window.IntMapIsolate && window.IntMapIsolate.active && window.IntMapIsolate.active()) return;
          /* (#R102) FIX "過去に戻って地名ラベルをクリックすると強制的に当時の国をクリックしたことにされる": the whole-country
             fill / border line is a full-country click target that swallowed clicks meant for a place label. When the
             fill/line catches a click that ALSO lands on a specific place label (city / town / water / sea / peak /
             river), defer to that label so the PLACE opens — not the country. An era country-NAME label click
             (imtb-lbl / imtb-lbl2) still opens the country as before. */
          const _lyr=(e.features&&e.features[0]&&e.features[0].layer&&e.features[0].layer.id)||'';
          /* ⚠ (#R531) `_clk` IS BOUND TO THE NAME LAYERS ONLY (`onLayer('click','imtb-lbl'…)` below), so
             neither branch id here is reachable today. If one is ever bound again, bind `imtb-fill`:
             the line's geometry comes from `imtb-ln-src`, not the territory. Era lines retain source
             attributes, while the compact day-exact line records need not carry a name.
             The territory is what a click is about, and that is the fill. */
          if(_lyr==='imtb-fill'||_lyr==='imtb-line'){
            try{ const specific=['ofm-city','ofm-other','geo-sea','ofm-water','ofm-water2','ofm-river','ofm-peak'].concat(window.IntMapPlaceReaders?.ids()||[]).filter(id=>{ try{ return !!GE().layers.has(id); }catch(_){ return false; } });
              if(specific.length&&e.point&&GE().coords.queryRenderedFeatures(e.point,{layers:specific}).length) return; }catch(_){}
          }
          const f=e.features&&e.features[0]; if(!f) return; _openEra(f,e.lngLat,e); }catch(_){} };
        /* (#R94m) EXACTLY the modern-country reaction: the same place popup (Copy/Wikipedia/AI brief/Isolate)
           + blue outline — here the era polygon is outlined. No bespoke behaviour.
           (#R94n) resolve to the app's historical ENTITY → the era NAME + Wikipedia title (so the card/popup and
           the Wikipedia link land on e.g. "German Empire", NOT modern Germany), and take the FULL source polygon
           — the click event's feature.geometry is CLIPPED to the vector tile the tap landed in (a geojson-vt
           artifact), which is what drew the highlight "cut off in straight lines" for big countries.
           (#R309) split out of `_clk` so the padded tap below reaches the same door with the same feature. */
        function _openEra(f,lngLat,e){ const nm=(f&&f.properties&&(f.properties.NAME||f.properties.name))||''; if(!nm) return false;
          const R=resolveHist(nm,lngLat); const dispName=R.name||nm; const geom=R.geometry||f.geometry;
          /* == (#R309) SAY THAT THIS CLICK IS SPOKEN FOR =========================================
             「昔の国の国名ラベルを、今とおなじでクリック可能にして。」 The wiring was never missing.
             MEASURED on the built site at z4.2 in 1914: the delegated listener IS registered on both era
             layers, it DOES fire, the cursor IS a pointer, and `_imPlacePopup` IS called and does not
             throw. The popup was opened and destroyed inside the SAME MILLISECOND - a MutationObserver
             over one era-label click logged '+33100' then '-33100'. js/map-ui.js's generic map-click
             fallback calls `clearHL()`, which REMOVES the popup, whenever the tap missed everything in
             its own `ALL_LBL`; the era labels are not in that list. It runs in a microtask
             (`_deferLabel`), i.e. always AFTER this synchronous handler, so it could only ever undo it.
             #R210 built the answer to exactly this collision and this handler simply never used it:
             claim the click, and `_deferLabel`'s own `claimed()` check steps aside. */
          try{ if(e) GE().events.claimClick(e); }catch(_){}
          /* ⚠⚠ (#R682) AND THE OTHER HALF OF «say what is being drawn»: the row's sentence counts how
             many shapes upstream classified, and a reader who is told «14 of them» has no way to
             find WHICH without asking one. This is that ask — upstream's own free-text word for the
             shape that was clicked, VERBATIM and marked as upstream's, on the popup that already
             opens here. It is passed as finished text so js/map-ui.js gains no string of its own,
             and a feature upstream did not classify gets no line at all rather than a guess. */
          /* (border-provenance) «where this shape comes from» — the same card a press on the line opens, for the place
             the name stands on (every record drawing a shape there, country and subdivision) */
          const more={label:_LTB.arr(LA('Where this border comes from','この国境の根拠')),run:()=>{ import('./border-provenance-card.js').then(m=>m.BorderProvenanceCard.openArea({GE,HOST,lngLat:{lng:lngLat.lng,lat:lngLat.lat}})).catch(()=>{}); }};
          if(typeof window._imPlacePopup==='function'){ window._imPlacePopup(lngLat,dispName,true,{geojson:geom,wiki:R.wiki||nm,flag:R.flag,sub:typeNote(f),more}); return true; }
          if(R.code&&typeof showCountryDetail==='function'){ showCountryDetail(R.code); return true; }
          return false; }
        /* (#R122) ONLY the era country-NAME labels open the country card — NOT the whole-country fill/line. Clicking
           empty land inside a past country (no name label, no place label there) must NOT force a country-name click
           ("国名でも地名ラベルでもない場所をクリックしたら、強制的に国名をクリックした判定になる"). This mirrors the
           modern map, where clicking bare land opens nothing. The name labels (imtb-lbl / imtb-lbl2) remain clickable. */
        ['imtb-lbl','imtb-lbl2'].forEach(id=>{ GE().events.onLayer('click',id,_clk); GE().events.onLayer('mouseenter',id,()=>{ try{ GE().render.canvas().style.cursor='pointer'; }catch(_){} }); GE().events.onLayer('mouseleave',id,()=>{ try{ GE().render.canvas().style.cursor=''; }catch(_){} }); });
        /* (#R668/#R707) ONE reading of the tap tolerance for this file. Both users below are the
           same question — how much slop a tap needs — and it is decided by the POINTER, not by the
           viewport width: `isMobile()` is a 768 px media query, so an iPhone held sideways (844 px)
           was answered «mouse» on the device where the finger is the only pointer.
           `_imTouchPrimary()` (js/app-body.js:166) asks the pointer. */
        const _tapPad=()=>{ let pad=6; try{ if(typeof window._imTouchPrimary==='function'?window._imTouchPrimary():(HOST.isMobile&&HOST.isMobile())) pad=15; }catch(_){} return pad; };
        /* ══ ⚠⚠⚠ (#R707) THE SHAPE UPSTREAM DID NOT NAME IS STILL A SHAPE A READER MAY ASK ABOUT ══
           #R682 put「この枚の何件が無名か」into the layer row's sentence — and that sentence is a
           `title` attribute, so reaching it takes a HOVER, which a finger cannot produce. In the
           deep sheets the unnamed geometry is the MAJORITY of what is drawn (world_bc123000:
           18,345 deg² unnamed against 3,210 named), so over most of the map the only statement
           about what the reader was looking at was unreachable on the device most readers hold.
           `imtb-fill` has been the click target since #R94k and has never had a handler — the note
           beside `_clk` above says so in its own words («If one is ever bound again, bind
           `imtb-fill`»). This is that binding, and it is for the UNNAMED shapes ONLY.
           ⚠ A NAMED SHAPE IS UNCHANGED, AND THE TWO REASONS ARE BOTH HERE. `imtb-lbl`/`imtb-lbl2`
           are bound ABOVE, so a click on an era name has already run `_openEra` and CLAIMED the DOM
           event before this handler is reached — the first line steps aside on that. And a click
           landing INSIDE a named polygon returns without opening anything, which is #R122's rule
           kept exactly as it was (「国名でも地名ラベルでもない場所をクリックしたら、強制的に国名を
           クリックした判定になる」). Nothing about the country card changes.
           ⚠ AND IT YIELDS TO EVERY OTHER OWNER OF THE TAP, IN BOTH OF #R210's SHAPES. This fill
           covers most of the globe in a deep sheet, so «is something else under this point» must not
           be a hand-written list of layer ids that a later round has to remember to extend: it is
           asked of the engine's own registry of click-wired layers (`events.clickLayers()`, the same
           question js/map-ui.js `_ownedByOther` asks), at the same tolerance as the padded tap
           below, minus this layer's own four. The owners that listen at MAP level instead and hit-
           test themselves (live aircraft, satellites, the seismic pickers, the tsunami read-out, the
           terrain brush) appear in no such registry and are heard ONE MICROTASK LATER through
           `clickClaimed` — the first moment at which the whole synchronous dispatch has run. */
        /* (border-provenance) ONE listener for every registered line (this file's and js/time-admin1.js's) —
           wired here, before the fill handler below, so its decision is queued first */
        try{ wireLineClick(GE,HOST); }catch(_){}
        const _ERA_LAYERS=['imtb-fill','imtb-line','imtb-lbl','imtb-lbl2'];
        const _ownedElsewhere=(pt)=>{ try{
          if(!pt||!GE().hasRenderer()) return false;
          const all=(GE().events.clickLayers?GE().events.clickLayers({ownersOnly:true}):[])
            .filter(id=>_ERA_LAYERS.indexOf(id)<0)
            .filter(id=>{ try{ return !!GE().layers.get(id)&&GE().layers.getLayout(id,'visibility')!=='none'; }catch(_){ return false; } });
          if(!all.length) return false;
          const pad=_tapPad();
          const hit=GE().coords.queryRenderedFeatures([[pt.x-pad,pt.y-pad],[pt.x+pad,pt.y+pad]],{layers:all});
          return !!(hit&&hit.length);
        }catch(_){ return false; } };
        const _named=(f)=>{ const p=(f&&f.properties)||{}; return !!String(p.NAME||p.name||'').trim(); };
        GE().events.onLayer('click','imtb-fill',(e)=>{ try{
          if(!active) return;
          if(GE().events.clickClaimed&&GE().events.clickClaimed(e)) return;
          if(window.IntMapIsolate&&window.IntMapIsolate.active&&window.IntMapIsolate.active()) return;
          const fs=(e&&e.features)||[]; if(!fs.length) return;
          if(fs.some(_named)) return;
          if(_ownedElsewhere(e.point)) return;
          /* (border-provenance) a press on the drawn line is a question about the line, and js/border-provenance.js
             answers it (with this shape's own words among the sides) — the blank card is for the interior */
          if(lineNear(GE,e.point,HOST).length) return;
          const f=fs[0], ll=e.lngLat;
          Promise.resolve().then(()=>{ try{
            if(GE().events.clickClaimed&&GE().events.clickClaimed(e)) return;
            if(_openBlank(f,ll)){ try{ GE().events.claimClick(e); }catch(_){} }
          }catch(_){} });
        }catch(_){} },{ownership:'fallback'});
        /* == (#R309) THE PADDED TAP - THE OTHER HALF OF "the same as today's labels" ==============
           js/map-ui.js has given every modern place label a padded hit-box since #R23 (6 px on a
           mouse, 15 px on a finger) because "a finger tap almost never lands on the exact label
           glyph". The era labels only ever had the exact glyph, so on a phone they read as dead text.
           Same rule, same radii, through the same door as the exact hit above.
           ⚠ The exact hit is checked FIRST and returns: `_clk` already owns that click, and opening
           the popup twice would leave the first one's outline behind. */
        GE().events.on('click',(e)=>{ try{
          if(!active) return;
          if(GE().events.clickClaimed&&GE().events.clickClaimed(e)) return;
          if(window.IntMapIsolate&&window.IntMapIsolate.active&&window.IntMapIsolate.active()) return;
          const ids=['imtb-lbl','imtb-lbl2'].filter(id=>{ try{ return !!GE().layers.get(id); }catch(_){ return false; } });
          if(!ids.length||!e.point) return;
          if(GE().coords.queryRenderedFeatures(e.point,{layers:ids}).length) return;
          /* (#R668) the third copy of the same tap tolerance, and the same correction as
             js/map-ui.js's and js/map-readout.js's — (#R707) now read from `_tapPad()` above, so
             this file asks the pointer in ONE place rather than two that can drift. */
          const pad=_tapPad();
          const near=GE().coords.queryRenderedFeatures([[e.point.x-pad,e.point.y-pad],[e.point.x+pad,e.point.y+pad]],{layers:ids});
          if(near.length) _openEra(near[0],e.lngLat,e);
        }catch(_){} });
      }
      return true; }catch(_){ return false; } }
    /* visibility is owned by `window._applyBorders()`; `applyTheme()` additionally swaps the Carto base to its
       label-free variant while travelling (so the base tiles' BAKED-IN modern borders/labels disappear). */
    /* travelling → the robust `window._applyBorders()` (forces the label-free base + raises the era layers).
       Restoring at Now → `applyTheme()` (brings the labelled Carto base + modern labels back). */
    const _restoreBase=()=>{ try{ if(typeof applyTheme==='function') applyTheme(); else window._applyBorders(); }catch(_){ try{ window._applyBorders(); }catch(__){} } };
    /* (#R94n) once the era polygons are in, re-paint an OPEN Compare so it uses this year's borders (its own
       clock re-render can race ahead of the border fetch on the first, uncached travel to a year). */
    /* ══ (hist-border-labels) TODAY'S COUNTRY NAME STAYS ON A PAST DATE WHERE THE COUNTRY IS TODAY'S ══════════════════════
       Until this round `ofm-country` (the base map's country names) was hidden whole on every past date, and the era layer
       `imtb-lbl2` named the unchanged countries again in its own style. Now the base map's layer stays, narrowed to the
       countries the date draws as today's (`_nowA2`, OpenMapTiles' `iso_a2`), and `imtb-lbl2` leaves those to it — one
       name per country, decided feature by feature, the way `ofm-admin1` is narrowed by js/time-admin1.js
       `presentNames`. A renamed or vanished polity keeps its era name (`imtb-lbl`).
       `show`: whether place names are on (the caller's switch). Off a past date, the base filter comes back. */
    let _ofmCountryFilter;
    const _LBL2_FILTER=['==',['coalesce',['get','_same'],0],1];   /* the filter imtb-lbl2 is added with, spelled there too */
    function presentCountries(){ const out=new Set(); if(!active||!shownFC) return [];
      for(const f of shownFC.features||[]){ const a=f.properties&&f.properties._nowA2; if(a) out.add(a); }
      return [...out].sort(); }
    function countryNames(show){ try{ const L=GE().layers; if(!L.has('ofm-country')) return;
      if(_ofmCountryFilter===undefined){ try{ _ofmCountryFilter=L.getFilter('ofm-country')||null; }catch(_){ _ofmCountryFilter=null; } }
      const a2=presentCountries(), narrowed=active&&a2.length>0;
      const IN=['in',['get','iso_a2'],['literal',a2]];
      try{ L.setFilter('ofm-country',narrowed?(_ofmCountryFilter?['all',_ofmCountryFilter,IN]:IN):_ofmCountryFilter); }catch(_){}
      if(active) L.setLayout('ofm-country','visibility',(show&&narrowed)?'visible':'none');
      try{ if(L.has('imtb-lbl2')) L.setFilter('imtb-lbl2',(active&&show&&narrowed)?['all',_LBL2_FILTER,['!',['has','_nowA2']]]:_LBL2_FILTER); }catch(_){}
    }catch(_){} }
    function _afterApply(){ try{ const C=window.IntMapStatsCompare; if(C&&C.paintOnMap&&document.getElementById('scp-view')) C.paintOnMap(); }catch(_){} }
    /* (#R101) tag each era polygon with `_same`=1 when its name still matches a present-day country (Japan, France,
       …) so those keep the normal label style (imtb-lbl2); renamed/vanished states (_same=0) show the era name in
       the era style (imtb-lbl). If countryStats isn't loaded yet, leave everything as era-style (safe fallback —
       nothing loses a label). */
    /* (#R102) diacritic-insensitive normalization so "Mexico"/"Cote d'Ivoire" match regardless of accents.
       Uses \u escapes for the combining-mark range (avoids literal combining marks in source — an OneDrive-revert gotcha). */
    const _normNm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[.’']/g,'').replace(/\s+/g,' ').trim();
    /* (#R107) localize a RENAMED / vanished era name for the map LABEL ("昔の国名は英語以外の言語も対応させて"). The
       aourednik NAME is English (SOVIET UNION / GERMAN EMPIRE / SIAM…); resolve it to the current-language name via the
       former-state registry (IntMapHistStates, which already carries name[lg]) or the _VANISHED table. Returns null when
       no localization is known (→ keep the English era name) or for EN users (no work needed). */
    /* (#R108) broader era-name → localized-name table for map labels ("未対応の国がまだ残る") — common historical
       entities in the 1900-1960 snapshots that are neither present-day countries nor in the former-state registry. */
    const _ERA_LOC=[
      [/^\s*persia\s*$/i,LA('Persia','ペルシャ','Persien','Персия','Persia')],
      [/^\s*siam\s*$/i,LA('Siam','シャム','Siam','Сиам','Siam')],
      [/^\s*abyssinia\s*$/i,LA('Abyssinia','アビシニア','Abessinien','Абиссиния','Abisinia')],
      [/^\s*burma\s*$/i,LA('Burma','ビルマ','Birma','Бирма','Birmania')],
      [/^\s*ceylon\s*$/i,LA('Ceylon','セイロン','Ceylon','Цейлон','Ceilán')],
      [/^\s*formosa\s*$/i,LA('Formosa','フォルモサ','Formosa','Формоза','Formosa')],
      [/^\s*prussia\s*$/i,LA('Prussia','プロイセン','Preußen','Пруссия','Prusia')],
      [/^\s*bavaria\s*$/i,LA('Bavaria','バイエルン','Bayern','Бавария','Baviera')],
      [/^\s*rhodesia\s*$/i,LA('Rhodesia','ローデシア','Rhodesien','Родезия','Rodesia')],
      [/^\s*zaire\s*$/i,LA('Zaire','ザイール','Zaire','Заир','Zaire')],
      [/^\s*trans-?jordan\s*$/i,LA('Transjordan','トランスヨルダン','Transjordanien','Трансиордания','Transjordania')],
      [/^\s*bohemia\s*$/i,LA('Bohemia','ボヘミア','Böhmen','Богемия','Bohemia')],
      [/^\s*mesopotamia\s*$/i,LA('Mesopotamia','メソポタミア','Mesopotamien','Месопотамия','Mesopotamia')],
      [/^\s*newfoundland\s*$/i,LA('Newfoundland','ニューファンドランド','Neufundland','Ньюфаундленд','Terranova')],
      [/^\s*tanganyika\s*$/i,LA('Tanganyika','タンガニーカ','Tanganjika','Танганьика','Tanganica')],
      [/^\s*nyasaland\s*$/i,LA('Nyasaland','ニアサランド','Njassaland','Ньясаленд','Niasalandia')],
      [/^\s*dahomey\s*$/i,LA('Dahomey','ダホメ','Dahomey','Дагомея','Dahomey')],
      [/^\s*(upper volta|haute-?volta)\s*$/i,LA('Upper Volta','オートボルタ','Obervolta','Верхняя Вольта','Alto Volta')],
      [/^\s*basutoland\s*$/i,LA('Basutoland','バストランド','Basutoland','Басутоленд','Basutolandia')],
      [/^\s*bechuanaland\s*$/i,LA('Bechuanaland','ベチュアナランド','Betschuanaland','Бечуаналенд','Bechuanalandia')],
      [/^\s*(kampuchea|khmer republic)\s*$/i,LA('Kampuchea','カンプチア','Kamputschea','Кампучия','Kampuchea')],
      [/^\s*kingdom of hungary\s*$/i,LA('Kingdom of Hungary','ハンガリー王国','Königreich Ungarn','Королевство Венгрия','Reino de Hungría')],
      [/^\s*(kingdom of romania|rumania)\s*$/i,LA('Kingdom of Romania','ルーマニア王国','Königreich Rumänien','Королевство Румыния','Reino de Rumania')],
      [/^\s*kingdom of (bulgaria)\s*$/i,LA('Kingdom of Bulgaria','ブルガリア王国','Königreich Bulgarien','Царство Болгария','Reino de Bulgaria')],
      [/^\s*kingdom of (serbia)\s*$/i,LA('Kingdom of Serbia','セルビア王国','Königreich Serbien','Королевство Сербия','Reino de Serbia')],
      [/^\s*kingdom of (greece)\s*$/i,LA('Kingdom of Greece','ギリシャ王国','Königreich Griechenland','Королевство Греция','Reino de Grecia')],
      [/^\s*(kingdom of yugoslavia|kingdom of (the )?serbs.*)\s*$/i,LA('Kingdom of Yugoslavia','ユーゴスラビア王国','Königreich Jugoslawien','Королевство Югославия','Reino de Yugoslavia')],
      [/^\s*(gran colombia|greater colombia)\s*$/i,LA('Gran Colombia','大コロンビア','Großkolumbien','Великая Колумбия','Gran Colombia')],
      [/^\s*congo free state\s*$/i,LA('Congo Free State','コンゴ自由国','Kongo-Freistaat','Свободное государство Конго','Estado Libre del Congo')],
      [/^\s*(french indochina|indochina)\s*$/i,LA('French Indochina','仏領インドシナ','Französisch-Indochina','Французский Индокитай','Indochina francesa')],
      [/^\s*kingdom of (egypt)\s*$/i,LA('Kingdom of Egypt','エジプト王国','Königreich Ägypten','Королевство Египет','Reino de Egipto')],
      [/^\s*kingdom of (iraq)\s*$/i,LA('Kingdom of Iraq','イラク王国','Königreich Irak','Королевство Ирак','Reino de Irak')],
      [/^\s*(manchuria|manchoukuo)\s*$/i,LA('Manchuria','満洲','Mandschurei','Маньчжурия','Manchuria')],
      [/^\s*(cochin ?china)\s*$/i,LA('Cochin China','コーチシナ','Cochinchina','Кохинхина','Cochinchina')],
      [/^\s*(gold coast)\s*$/i,LA('Gold Coast','ゴールドコースト','Goldküste','Золотой Берег','Costa del Oro')],
      [/^\s*(east prussia)\s*$/i,LA('East Prussia','東プロイセン','Ostpreußen','Восточная Пруссия','Prusia Oriental')],
      /* (#R110) further historical entities seen in the 1900–1960 snapshots ("昔の国名にするのは…未対応の国がまだ残ってる") —
         colonial federations & territories, interwar/occupation states, and the more recognisable pre-colonial kingdoms. */
      [/^\s*french west africa\s*$/i,LA('French West Africa','フランス領西アフリカ','Französisch-Westafrika','Французская Западная Африка','África Occidental Francesa')],
      [/^\s*french equatorial africa\s*$/i,LA('French Equatorial Africa','フランス領赤道アフリカ','Französisch-Äquatorialafrika','Французская Экваториальная Африка','África Ecuatorial Francesa')],
      [/^\s*french indo-?china\s*$/i,LA('French Indo-China','フランス領インドシナ','Französisch-Indochina','Французский Индокитай','Indochina francesa')],
      [/^\s*french somaliland\s*$/i,LA('French Somaliland','フランス領ソマリランド','Französisch-Somaliland','Французский Сомалиленд','Somalilandia Francesa')],
      [/^\s*french cameroons?\s*$/i,LA('French Cameroons','フランス領カメルーン','Französisch-Kamerun','Французский Камерун','Camerún Francés')],
      [/^\s*belgian congo\s*$/i,LA('Belgian Congo','ベルギー領コンゴ','Belgisch-Kongo','Бельгийское Конго','Congo Belga')],
      [/^\s*british east africa\s*$/i,LA('British East Africa','イギリス領東アフリカ','Britisch-Ostafrika','Британская Восточная Африка','África Oriental Británica')],
      [/^\s*british somaliland\s*$/i,LA('British Somaliland','イギリス領ソマリランド','Britisch-Somaliland','Британский Сомалиленд','Somalilandia Británica')],
      [/^\s*italian somaliland\s*$/i,LA('Italian Somaliland','イタリア領ソマリランド','Italienisch-Somaliland','Итальянское Сомали','Somalia Italiana')],
      [/^\s*anglo-?egypt(ia|io)n sudan\s*$/i,LA('Anglo-Egyptian Sudan','英埃領スーダン','Anglo-Ägyptischer Sudan','Англо-Египетский Судан','Sudán Anglo-Egipcio')],
      [/^\s*german south-?west africa\s*$/i,LA('German South-West Africa','ドイツ領南西アフリカ','Deutsch-Südwestafrika','Германская Юго-Западная Африка','África del Sudoeste Alemana')],
      [/^\s*german e(ast|\.) africa.*$/i,LA('German East Africa','ドイツ領東アフリカ','Deutsch-Ostafrika','Германская Восточная Африка','África Oriental Alemana')],
      [/^\s*portuguese east africa\s*$/i,LA('Portuguese East Africa','ポルトガル領東アフリカ','Portugiesisch-Ostafrika','Португальская Восточная Африка','África Oriental Portuguesa')],
      [/^\s*portuguese guinea\s*$/i,LA('Portuguese Guinea','ポルトガル領ギニア','Portugiesisch-Guinea','Португальская Гвинея','Guinea Portuguesa')],
      [/^\s*spanish guinea\s*$/i,LA('Spanish Guinea','スペイン領ギニア','Spanisch-Guinea','Испанская Гвинея','Guinea Española')],
      [/^\s*spanish morocco\s*$/i,LA('Spanish Morocco','スペイン領モロッコ','Spanisch-Marokko','Испанское Марокко','Marruecos Español')],
      [/^\s*spanish sahara\s*$/i,LA('Spanish Sahara','スペイン領サハラ','Spanisch-Sahara','Испанская Сахара','Sahara Español')],
      [/^\s*rio de oro\s*$/i,LA('Rio de Oro','リオ・デ・オロ','Río de Oro','Рио-де-Оро','Río de Oro')],
      [/^\s*kamerun\s*$/i,LA('Kamerun','ドイツ領カメルーン','Kamerun','Камерун (нем.)','Camerún alemán')],
      [/^\s*togoland\s*$/i,LA('Togoland','トーゴランド','Togoland','Тоголенд','Togolandia')],
      [/^\s*northern rhodesia\s*$/i,LA('Northern Rhodesia','北ローデシア','Nordrhodesien','Северная Родезия','Rodesia del Norte')],
      [/^\s*southern rhodesia\s*$/i,LA('Southern Rhodesia','南ローデシア','Südrhodesien','Южная Родезия','Rodesia del Sur')],
      [/^\s*netherlands indies\s*$/i,LA('Netherlands Indies','オランダ領東インド','Niederländisch-Indien','Голландская Ост-Индия','Indias Orientales Neerlandesas')],
      [/^\s*trucial oman\s*$/i,LA('Trucial Oman','トルーシャル・オマーン','Vertragsoman','Договорный Оман','Omán de la Tregua')],
      [/^\s*muscat and oman\s*$/i,LA('Muscat and Oman','マスカット・オマーン','Maskat und Oman','Маскат и Оман','Mascate y Omán')],
      [/^\s*hejaz\s*$/i,LA('Hejaz','ヒジャーズ','Hedschas','Хиджаз','Hiyaz')],
      [/^\s*union of south africa\s*$/i,LA('Union of South Africa','南アフリカ連邦','Südafrikanische Union','Южно-Африканский Союз','Unión Sudafricana')],
      [/^\s*orange free state\s*$/i,LA('Orange Free State','オレンジ自由国','Oranje-Freistaat','Оранжевое Свободное государство','Estado Libre de Orange')],
      [/^\s*transvaal\s*$/i,LA('Transvaal','トランスヴァール共和国','Transvaal','Трансвааль','Transvaal')],
      [/^\s*cape colony\s*$/i,LA('Cape Colony','ケープ植民地','Kapkolonie','Капская колония','Colonia del Cabo')],
      [/^\s*natal\s*$/i,LA('Natal','ナタール','Natal','Наталь','Natal')],
      [/^\s*zululand\s*$/i,LA('Zululand','ズールーランド','Zululand','Зулуленд','Zululandia')],
      [/^\s*sokoto caliphate\s*$/i,LA('Sokoto Caliphate','ソコト帝国','Kalifat von Sokoto','Халифат Сокото','Califato de Sokoto')],
      [/^\s*asante\s*$/i,LA('Asante','アシャンティ王国','Aschanti','Ашанти','Ashanti')],
      [/^\s*buganda\s*$/i,LA('Buganda','ブガンダ王国','Buganda','Буганда','Buganda')],
      [/^\s*bunyoro\s*$/i,LA('Bunyoro','ブニョロ王国','Bunyoro','Буньоро','Bunyoro')],
      [/^\s*oyo\s*$/i,LA('Oyo','オヨ王国','Oyo','Ойо','Oyo')],
      [/^\s*kanem-?bornu\s*$/i,LA('Kanem-Bornu','カネム・ボルヌ帝国','Kanem-Bornu','Канем-Борну','Kanem-Bornu')],
      [/^\s*manchu empire\s*$/i,LA('Manchu Empire','満洲帝国','Mandschurisches Reich','Маньчжурская империя','Imperio manchú')],
      [/^\s*malaya\s*$/i,LA('Malaya','マラヤ','Malaya','Малайя','Malaca')],
      [/^\s*annam\s*$/i,LA('Annam','安南','Annam','Аннам','Annam')],
      [/^\s*tonkin\s*$/i,LA('Tonkin','トンキン','Tonkin','Тонкин','Tonkín')],
      [/^\s*mandatory palestine\s*$/i,LA('Mandatory Palestine','委任統治領パレスチナ','Mandatsgebiet Palästina','Подмандатная Палестина','Palestina del Mandato')],
      [/^\s*danzig\s*$/i,LA('Danzig','ダンツィヒ自由市','Danzig','Данциг','Dánzig')],
      [/^\s*saar( protectorate)?\s*$/i,LA('Saar Protectorate','ザール保護領','Saarprotektorat','Саарский протекторат','Protectorado del Sarre')],
      [/^\s*east germany\s*$/i,LA('East Germany','東ドイツ','Ostdeutschland (DDR)','Восточная Германия','Alemania Oriental')],
      [/^\s*west germany\s*$/i,LA('West Germany','西ドイツ','Westdeutschland','Западная Германия','Alemania Occidental')],
      /* (#R130) Cold-War Vietnam / Yemen splits — the era LABELS localized to match the new _VANISHED identities. */
      [/^\s*south vietnam\s*$/i,LA('South Vietnam','南ベトナム','Südvietnam','Южный Вьетнам','Vietnam del Sur')],
      [/^\s*north vietnam\s*$/i,LA('North Vietnam','北ベトナム','Nordvietnam','Северный Вьетнам','Vietnam del Norte')],
      [/^\s*south yemen\s*$/i,LA('South Yemen','南イエメン','Südjemen','Южный Йемен','Yemen del Sur')],
      [/^\s*north yemen\s*$/i,LA('North Yemen','北イエメン','Nordjemen','Северный Йемен','Yemen del Norte')],
      [/^\s*dominion of newfoundland\s*$/i,LA('Dominion of Newfoundland','ニューファンドランド自治領','Dominion Neufundland','Доминион Ньюфаундленд','Dominio de Terranova')],
      [/^\s*united kingdom of great britain and ireland\s*$/i,LA('United Kingdom of Great Britain and Ireland','グレートブリテン・アイルランド連合王国','Vereinigtes Königreich Großbritannien und Irland','Соединённое Королевство Великобритании и Ирландии','Reino Unido de Gran Bretaña e Irlanda')],
      [/^\s*sweden[\s–-]+norway\s*$/i,LA('Sweden–Norway','スウェーデン・ノルウェー連合','Schweden-Norwegen','Швеция и Норвегия','Suecia y Noruega')],
      [/^\s*chinese warlords\s*$/i,LA('Chinese Warlords','中国軍閥','Chinesische Warlords','Китайские милитаристы','Señores de la guerra chinos')],
      [/^\s*xinjiang\s*$/i,LA('Xinjiang','新疆','Xinjiang','Синьцзян','Sinkiang')],
      [/^\s*far eastern (ssr|republic)\s*$/i,LA('Far Eastern Republic','極東共和国','Fernöstliche Republik','Дальневосточная республика','República del Lejano Oriente')],
      [/^\s*white russia\s*$/i,LA('White Russia','白ロシア','Weißrussland','Белоруссия','Rusia Blanca')],
      [/^\s*south russia\s*$/i,LA('South Russia','南ロシア','Südrussland','Юг России','Rusia del Sur')],
      [/^\s*rattanakosin kingdom\s*$/i,LA('Rattanakosin Kingdom','ラッタナコーシン王国','Rattanakosin-Königreich','Королевство Раттанакосин','Reino de Rattanakosin')],
      [/^\s*kingdom of hawaii\s*$/i,LA('Kingdom of Hawaii','ハワイ王国','Königreich Hawaiʻi','Гавайское королевство','Reino de Hawái')],
      [/^\s*kingdom of brazil\s*$/i,LA('Kingdom of Brazil','ブラジル王国','Königreich Brasilien','Королевство Бразилия','Reino de Brasil')],
      [/^\s*sult[ia]nate of zanzibar\s*$/i,LA('Sultanate of Zanzibar','ザンジバル・スルタン国','Sultanat Sansibar','Занзибарский султанат','Sultanato de Zanzíbar')],
      [/^\s*bosnia-herzegovina\s*$/i,LA('Bosnia-Herzegovina','ボスニア・ヘルツェゴビナ','Bosnien und Herzegowina','Босния и Герцеговина','Bosnia y Herzegovina')],
      [/^\s*arabia\s*$/i,LA('Arabia','アラビア','Arabien','Аравия','Arabia')],
      [/^\s*imperial japan\s*$/i,LA('Imperial Japan','大日本帝国','Kaiserreich Japan','Японская империя','Imperio del Japón')],
      /* (#R110) modern countries that appear in the data only with a "(Coloniser)" suffix (French/Portuguese/… rule) —
         listed here so the suffix handler can localize the BASE in DE/RU/ES too (countryStats has no DE/RU/ES country
         names), e.g. Syria (France) → Syrien (Frankreich) / Сирия (Франция) / Siria (Francia). */
      [/^\s*algeria\s*$/i,LA('Algeria','アルジェリア','Algerien','Алжир','Argelia')],
      [/^\s*angola\s*$/i,LA('Angola','アンゴラ','Angola','Ангола','Angola')],
      [/^\s*congo\s*$/i,LA('Congo','コンゴ','Kongo','Конго','Congo')],
      [/^\s*madagascar\s*$/i,LA('Madagascar','マダガスカル','Madagaskar','Мадагаскар','Madagascar')],
      [/^\s*morocco\s*$/i,LA('Morocco','モロッコ','Marokko','Марокко','Marruecos')],
      [/^\s*mozambique\s*$/i,LA('Mozambique','モザンビーク','Mosambik','Мозамбик','Mozambique')],
      [/^\s*syria\s*$/i,LA('Syria','シリア','Syrien','Сирия','Siria')],
      [/^\s*eritrea\s*$/i,LA('Eritrea','エリトリア','Eritrea','Эритрея','Eritrea')],
      [/^\s*jamaica\s*$/i,LA('Jamaica','ジャマイカ','Jamaika','Ямайка','Jamaica')],
      [/^\s*rwanda\s*$/i,LA('Rwanda','ルワンダ','Ruanda','Руанда','Ruanda')],
      [/^\s*yemen\s*$/i,LA('Yemen','イエメン','Jemen','Йемен','Yemen')],
      [/^\s*guinea-?bissau\s*$/i,LA('Guinea-Bissau','ギニアビサウ','Guinea-Bissau','Гвинея-Бисау','Guinea-Bisáu')],
      [/^\s*libya\s*$/i,LA('Libya','リビア','Libyen','Ливия','Libia')],
      [/^\s*martinique\s*$/i,LA('Martinique','マルティニーク','Martinique','Мартиника','Martinica')],
      /* (#R111) remaining untranslated names ("未対応の国がまだ残ってる") — (a) modern territories the aourednik data
         spells differently from Natural Earth so they never matched (United States, Gambia The, Swaziland…);
         (b) more colonial / interwar territories; (c) recognisable pre-colonial polities (JP katakana + RU Cyrillic;
         DE/ES keep the proper noun where there is no distinct local form). */
      [/^\s*united states\s*$/i,LA('United States','アメリカ合衆国','Vereinigte Staaten','США','Estados Unidos')],
      [/^\s*china\s*$/i,LA('China','中国','China','Китай','China')],
      [/^\s*norway\s*$/i,LA('Norway','ノルウェー','Norwegen','Норвегия','Noruega')],
      [/^\s*western sahara\s*$/i,LA('Western Sahara','西サハラ','Westsahara','Западная Сахара','Sáhara Occidental')],
      [/^\s*antarctica\s*$/i,LA('Antarctica','南極','Antarktis','Антарктида','Antártida')],
      [/^\s*bahamas(,? the)?\s*$/i,LA('The Bahamas','バハマ','Bahamas','Багамы','Bahamas')],
      [/^\s*(the )?gambia(,? the)?\s*$/i,LA('The Gambia','ガンビア','Gambia','Гамбия','Gambia')],
      [/^\s*tanzania, united republic of\s*$/i,LA('Tanzania, United Republic of','タンザニア','Tansania','Танзания','Tanzania')],
      [/^\s*swaziland\s*$/i,LA('Swaziland','スワジランド','Swasiland','Свазиленд','Suazilandia')],
      [/^\s*trinidad\s*$/i,LA('Trinidad','トリニダード','Trinidad','Тринидад','Trinidad')],
      [/^\s*rapa nui\s*$/i,LA('Rapa Nui','ラパ・ヌイ','Rapa Nui','Рапануи','Rapa Nui')],
      [/^\s*wallis and futuna( islands)?\s*$/i,LA('Wallis and Futuna Islands','ウォリス・フツナ','Wallis und Futuna','Уоллис и Футуна','Wallis y Futuna')],
      [/^\s*french guiana\s*$/i,LA('French Guiana','仏領ギアナ','Französisch-Guayana','Французская Гвиана','Guayana Francesa')],
      [/^\s*guadeloupe\s*$/i,LA('Guadeloupe','グアドループ','Guadeloupe','Гваделупа','Guadalupe')],
      [/^\s*netherlands antilles\s*$/i,LA('Netherlands Antilles','オランダ領アンティル','Niederländische Antillen','Нидерландские Антильские острова','Antillas Neerlandesas')],
      [/^\s*korea, republic of\s*$/i,LA('Korea, Republic of','大韓民国','Republik Korea','Республика Корея','República de Corea')],
      [/^\s*korea, democratic people'?s republic of\s*$/i,LA('Korea, Democratic People\'s Republic of','朝鮮民主主義人民共和国','Nordkorea','КНДР','Corea del Norte')],
      [/^\s*korea\s*$/i,LA('Korea','朝鮮','Korea','Корея','Corea')],
      [/^\s*dutch east indies\s*$/i,LA('Dutch East Indies','オランダ領東インド','Niederländisch-Indien','Голландская Ост-Индия','Indias Orientales Neerlandesas')],
      [/^\s*german empire\s*$/i,LA('German Empire','ドイツ帝国','Deutsches Kaiserreich','Германская империя','Imperio alemán')],
      [/^\s*king(dom|fom) of italy\s*$/i,LA('Kingdom of Italy','イタリア王国','Königreich Italien','Королевство Италия','Reino de Italia')],
      [/^\s*cyr[ae]n[ae]ica.*$/i,LA('Cyrenaica','キレナイカ','Kyrenaika','Киренаика','Cirenaica')],
      [/^\s*tripolitan.*$/i,LA('Tripolitania','トリポリタニア','Tripolitanien','Триполитания','Tripolitania')],
      [/^\s*fezzan.*$/i,LA('Fezzan','フェザーン','Fessan','Феццан','Fezán')],
      [/^\s*arabia \(nejd\)\s*$/i,LA('Arabia (Nejd)','ナジュド（アラビア）','Nadschd (Arabien)','Неджд (Аравия)','Néyed (Arabia)')],
      [/^\s*hail\s*$/i,LA('Hail','ハーイル','Hail','Хаиль','Hail')],
      [/^\s*british guiana\s*$/i,LA('British Guiana','英領ギアナ','Britisch-Guayana','Британская Гвиана','Guayana Británica')],
      [/^\s*dutch gui(ana|nea)\s*$/i,LA('Dutch Guiana','オランダ領ギアナ','Niederländisch-Guayana','Голландская Гвиана','Guayana Neerlandesa')],
      [/^\s*southern cameroons?\s*$/i,LA('Southern Cameroons','南カメルーン','Südkamerun','Южный Камерун','Camerún del Sur')],
      [/^\s*gilbert and el?lice islands\s*$/i,LA('Gilbert and Ellice Islands','ギルバート・エリス諸島','Gilbert- und Ellice-Inseln','Острова Гилберта и Эллис','Islas Gilbert y Ellice')],
      [/^\s*new hebrides\s*$/i,LA('New Hebrides','ニューヘブリディーズ','Neue Hebriden','Новые Гебриды','Nuevas Hébridas')],
      [/^\s*wal[bv]is bay\s*$/i,LA('Walvis Bay','ウォルビスベイ','Walfischbai','Уолфиш-Бей','Bahía de Walvis')],
      [/^\s*saipan\s*$/i,LA('Saipan','サイパン','Saipan','Сайпан','Saipán')],
      [/^\s*british protectorate\s*$/i,LA('British Protectorate','イギリス保護領','Britisches Protektorat','Британский протекторат','Protectorado británico')],
      [/^\s*central asian khanates\s*$/i,LA('Central Asian Khanates','中央アジアのハン国','Zentralasiatische Khanate','Среднеазиатские ханства','Kanatos de Asia Central')],
      [/^\s*m.?ori\s*$/i,LA('Māori','マオリ','Māori','Маори','Maorí')],
      [/^\s*accra\s*$/i,LA('Accra','アクラ','Accra','Аккра','Acra')],
      [/^\s*barotse\s*$/i,LA('Barotse','バロツェ','Barotse','Баротсе','Barotse')],
      [/^\s*borgu states\s*$/i,LA('Borgu States','ボルグ諸国','Borgu-Staaten','Государства Боргу','Estados de Borgu')],
      [/^\s*calabar\s*$/i,LA('Calabar','カラバル','Calabar','Калабар','Calabar')],
      [/^\s*cotonou\s*$/i,LA('Cotonou','コトヌー','Cotonou','Котону','Cotonú')],
      [/^\s*futa jal.?n\s*$/i,LA('Futa Jallon','フータ・ジャロン','Futa Dschallon','Фута-Джаллон','Futa Yallón')],
      [/^\s*futa toro\s*$/i,LA('Futa Toro','フータ・トロ','Futa Toro','Фута-Торо','Futa Toro')],
      [/^\s*griqualand west\s*$/i,LA('Griqualand West','西グリカランド','Griqualand West','Западный Гриквеленд','Griqualand Occidental')],
      [/^\s*ibadan\s*$/i,LA('Ibadan','イバダン','Ibadan','Ибадан','Ibadán')],
      [/^\s*imerina\s*$/i,LA('Imerina','イメリナ','Imerina','Имерина','Imerina')],
      [/^\s*kong\s*$/i,LA('Kong','コング帝国','Kong','Конг','Kong')],
      [/^\s*kuba\s*$/i,LA('Kuba','クバ王国','Kuba','Куба','Kuba')],
      [/^\s*lagos\s*$/i,LA('Lagos','ラゴス','Lagos','Лагос','Lagos')],
      [/^\s*lozi\s*$/i,LA('Lozi','ロジ','Lozi','Лози','Lozi')],
      [/^\s*luba\s*$/i,LA('Luba','ルバ王国','Luba','Луба','Luba')],
      [/^\s*lunda\s*$/i,LA('Lunda','ルンダ王国','Lunda','Лунда','Lunda')],
      [/^\s*mbailundu\s*$/i,LA('Mbailundu','ンバイルンドゥ','Mbailundu','Мбаилунду','Mbailundu')],
      [/^\s*mossi states\s*$/i,LA('Mossi States','モシ諸王国','Mossi-Staaten','Государства Моси','Estados Mossi')],
      [/^\s*ndebele\s*$/i,LA('Ndebele','ンデベレ','Ndebele','Ндебеле','Ndebele')],
      [/^\s*nguni\s*$/i,LA('Nguni','ングニ','Nguni','Нгуни','Nguni')],
      [/^\s*ngwato\s*$/i,LA('Ngwato','ングワト','Ngwato','Нгвато','Ngwato')],
      [/^\s*opobo\s*$/i,LA('Opobo','オポボ','Opobo','Опобо','Opobo')],
      [/^\s*ovimbundu\s*$/i,LA('Ovimbundu','オヴィンブンドゥ','Ovimbundu','Овимбунду','Ovimbundu')],
      [/^\s*shona\s*$/i,LA('Shona','ショナ','Shona','Шона','Shona')],
      [/^\s*teke\s*$/i,LA('Teke','テケ王国','Teke','Теке','Teke')],
      [/^\s*tukular caliphate\s*$/i,LA('Tukular Caliphate','トゥクロール帝国','Tukulor-Reich','Империя Тукулёр','Imperio tukulor')],
      [/^\s*yaka\s*$/i,LA('Yaka','ヤカ','Yaka','Яка','Yaka')],
      [/^\s*yeke\s*$/i,LA('Yeke','イェケ王国','Yeke','Йеке','Yeke')],
      /* (#R117) era names introduced by the CShapes 2.0 yearly borders (colonial-period display names) */
      [/^\s*french sudan\s*$/i,LA('French Sudan','フランス領スーダン','Französisch-Sudan','Французский Судан','Sudán Francés')],
      [/^\s*british guiana\s*$/i,LA('British Guiana','イギリス領ギアナ','Britisch-Guayana','Британская Гвиана','Guayana Británica')],
      [/^\s*british honduras\s*$/i,LA('British Honduras','イギリス領ホンジュラス','Britisch-Honduras','Британский Гондурас','Honduras Británica')],
      [/^\s*dutch guiana\s*$/i,LA('Dutch Guiana','オランダ領ギアナ','Niederländisch-Guayana','Нидерландская Гвиана','Guayana Neerlandesa')],
      [/^\s*french guinea\s*$/i,LA('French Guinea','フランス領ギニア','Französisch-Guinea','Французская Гвинея','Guinea Francesa')],
      [/^\s*french togoland\s*$/i,LA('French Togoland','フランス領トーゴランド','Französisch-Togo','Французское Того','Togolandia Francesa')],
      [/^\s*ubangi-?shari\s*$/i,LA('Ubangi-Shari','ウバンギ・シャリ','Ubangi-Schari','Убанги-Шари','Ubangui-Chari')],
      [/^\s*french congo\s*$/i,LA('French Congo','フランス領コンゴ','Französisch-Kongo','Французское Конго','Congo Francés')],
      [/^\s*ruanda-?urundi\s*$/i,LA('Ruanda-Urundi','ルアンダ＝ウルンディ','Ruanda-Urundi','Руанда-Урунди','Ruanda-Urundi')],
      [/^\s*south west africa\s*$/i,LA('South West Africa','南西アフリカ','Südwestafrika','Юго-Западная Африка','África del Sudoeste')],
      [/^\s*north yemen\s*$/i,LA('North Yemen','北イエメン','Nordjemen','Северный Йемен','Yemen del Norte')],
      [/^\s*south yemen\s*$/i,LA('South Yemen','南イエメン','Südjemen','Южный Йемен','Yemen del Sur')],
      [/^\s*north vietnam\s*$/i,LA('North Vietnam','北ベトナム','Nordvietnam','Северный Вьетнам','Vietnam del Norte')],
      [/^\s*south vietnam\s*$/i,LA('South Vietnam','南ベトナム','Südvietnam','Южный Вьетнам','Vietnam del Sur')],
      [/^\s*north borneo\s*$/i,LA('North Borneo','北ボルネオ','Nordborneo','Северное Борнео','Borneo del Norte')],
      [/^\s*german new guinea\s*$/i,LA('German New Guinea','ドイツ領ニューギニア','Deutsch-Neuguinea','Германская Новая Гвинея','Nueva Guinea Alemana')],
      [/^\s*new guinea\s*$/i,LA('New Guinea','ニューギニア','Neuguinea','Новая Гвинея','Nueva Guinea')],
      [/^\s*papua and new guinea\s*$/i,LA('Papua and New Guinea','パプア・ニューギニア','Papua und Neuguinea','Папуа и Новая Гвинея','Papúa y Nueva Guinea')],
      [/^\s*papua\s*$/i,LA('Papua','パプア','Papua','Папуа','Papúa')],
      [/^\s*new caledonia( and dependencies)?\s*$/i,LA('New Caledonia and Dependencies','ニューカレドニア','Neukaledonien','Новая Каледония','Nueva Caledonia')],
      [/^\s*french polynesia\s*$/i,LA('French Polynesia','フランス領ポリネシア','Französisch-Polynesien','Французская Полинезия','Polinesia Francesa')],
      [/^\s*emirate of bukhara\s*$/i,LA('Emirate of Bukhara','ブハラ・アミール国','Emirat Buchara','Бухарский эмират','Emirato de Bujará')],
      [/^\s*khanate of khiva\s*$/i,LA('Khanate of Khiva','ヒヴァ・ハン国','Khanat Chiwa','Хивинское ханство','Kanato de Jiva')],
      [/^\s*karafuto\s*$/i,LA('Karafuto','樺太','Karafuto','Карафуто','Karafuto')],
      [/^\s*ryukyu islands\s*$/i,LA('Ryukyu Islands','琉球諸島')],   /* (cshapes-review-findings) new text is en + jp (CONSTITUTION §7) */
      [/^\s*memel territory\s*$/i,LA('Memel Territory','メーメル地方')],   /* (cshapes-review-cuts) new text is en + jp (CONSTITUTION §7) */
      [/^\s*straits settlements\s*$/i,LA('Straits Settlements','海峡植民地','Straits Settlements','Стрейтс-Сетлментс','Colonias del Estrecho')],
      [/^\s*federated malay states\s*$/i,LA('Federated Malay States','マレー連合州','Föderierte Malaiische Staaten','Федерированные малайские государства','Estados Malayos Federados')],
      [/^\s*unfederated malay states\s*$/i,LA('Unfederated Malay States','マレー非連合州','Unföderierte Malaiische Staaten','Нефедерированные малайские государства','Estados Malayos No Federados')],
      [/^\s*southern nigeria\s*$/i,LA('Southern Nigeria','南ナイジェリア','Südnigeria','Южная Нигерия','Nigeria del Sur')],
      [/^\s*northern nigeria\s*$/i,LA('Northern Nigeria','北ナイジェリア','Nordnigeria','Северная Нигерия','Nigeria del Norte')],
      [/^\s*oil rivers protectorate\s*$/i,LA('Oil Rivers Protectorate','オイル・リバーズ保護領','Oil-Rivers-Protektorat','Протекторат Ойл-Риверс','Protectorado de Oil Rivers')],
      [/^\s*british bechuanaland\s*$/i,LA('British Bechuanaland','イギリス領ベチュアナランド','Britisch-Betschuanaland','Британский Бечуаналенд','Bechuanalandia Británica')],
      [/^\s*federation of rhodesia and nyasaland\s*$/i,LA('Federation of Rhodesia and Nyasaland','ローデシア・ニヤサランド連邦','Föderation von Rhodesien und Njassaland','Федерация Родезии и Ньясаленда','Federación de Rodesia y Niasalandia')],
      [/^\s*federation of south arabia\s*$/i,LA('Federation of South Arabia','南アラビア連邦','Südarabische Föderation','Федерация Южной Аравии','Federación de Arabia del Sur')],
      [/^\s*east aden protectorate\s*$/i,LA('East Aden Protectorate','東アデン保護領','Ost-Aden-Protektorat','Восточный Аденский протекторат','Protectorado de Adén Oriental')],
      [/^\s*aden\s*$/i,LA('Aden','アデン','Aden','Аден','Adén')],
      [/^\s*(british )?solomon islands\s*$/i,LA('British Solomon Islands','ソロモン諸島','Salomonen','Соломоновы Острова','Islas Salomón')],
      [/^\s*german solomon islands\s*$/i,LA('German Solomon Islands','ドイツ領ソロモン諸島','Deutsche Salomonen','Германские Соломоновы острова','Islas Salomón Alemanas')],
      [/^\s*portuguese timor\s*$/i,LA('Portuguese Timor','ポルトガル領ティモール','Portugiesisch-Timor','Португальский Тимор','Timor Portugués')],
      [/^\s*west irian\s*$/i,LA('West Irian','西イリアン','West-Irian','Западный Ириан','Irián Occidental')],
      [/^\s*dutch new guinea\s*$/i,LA('Dutch New Guinea','オランダ領ニューギニア','Niederländisch-Neuguinea','Нидерландская Новая Гвинея','Nueva Guinea Neerlandesa')],
      [/^\s*inini\s*$/i,LA('Inini','イニニ','Inini','Инини','Inini')],
      [/^\s*kingdom of hawaii\s*$/i,LA('Kingdom of Hawaii','ハワイ王国','Königreich Hawaiʻi','Гавайское королевство','Reino de Hawái')],
      [/^\s*republic of hawaii\s*$/i,LA('Republic of Hawaii','ハワイ共和国','Republik Hawaii','Республика Гавайи','República de Hawái')],
      [/^\s*alaska\s*$/i,LA('Alaska','アラスカ','Alaska','Аляска','Alaska')],
      [/^\s*hawaii\s*$/i,LA('Hawaii','ハワイ','Hawaii','Гавайи','Hawái')],
      [/^\s*puerto rico\s*$/i,LA('Puerto Rico','プエルトリコ','Puerto Rico','Пуэрто-Рико','Puerto Rico')],
      [/^\s*guadeloupe\s*$/i,LA('Guadeloupe','グアドループ','Guadeloupe','Гваделупа','Guadalupe')],
      [/^\s*r(e|é)union\s*$/i,LA('Réunion','レユニオン','Réunion','Реюньон','Reunión')],
      [/^\s*irish free state\s*$/i,LA('Irish Free State','アイルランド自由国','Irischer Freistaat','Ирландское Свободное государство','Estado Libre Irlandés')],
      [/^\s*korean empire\s*$/i,LA('Korean Empire','大韓帝国','Kaiserreich Korea','Корейская империя','Imperio Coreano')],
      [/^\s*korea\s*$/i,LA('Korea','朝鮮','Korea','Корея','Corea')],
      [/^\s*lagos colony\s*$/i,LA('Lagos Colony','ラゴス植民地','Kolonie Lagos','Колония Лагос','Colonia de Lagos')],
      [/^\s*north-?eastern rhodesia\s*$/i,LA('North-Eastern Rhodesia','北東ローデシア','Nordostrhodesien','Северо-Восточная Родезия','Rodesia del Nordeste')],
      [/^\s*north-?western rhodesia\s*$/i,LA('North-Western Rhodesia','北西ローデシア','Nordwestrhodesien','Северо-Западная Родезия','Rodesia del Noroeste')],
      [/^\s*gaza\s*$/i,LA('Gaza','ガザ','Gaza','Газа','Gaza')],
      [/^\s*west bank\s*$/i,LA('West Bank','ヨルダン川西岸','Westjordanland','Западный берег','Cisjordania')],
      [/^\s*ottoman empire\s*$/i,LA('Ottoman Empire','オスマン帝国','Osmanisches Reich','Османская империя','Imperio Otomano')],
      [/^\s*(first |second )?samori empire\s*$/i,LA('Samori Empire','サモリ帝国','Samori-Reich','Империя Самори','Imperio de Samori')],
      [/^\s*sultanate of utetera\s*$/i,LA('Sultanate of Utetera','ウテテラ・スルタン国','Sultanat Utetera','Султанат Утетера','Sultanato de Utetera')],
      [/^\s*ato trading confederacy\s*$/i,LA('Ato Trading Confederacy','アト交易連合','Ato-Handelskonföderation','Торговая конфедерация Ато','Confederación comercial Ato')],
      [/^\s*mirambo.*$/i,LA('Mirambo','ミランボの領域','Mirambo-Reich','Государство Мирамбо','Reino de Mirambo')],
      [/^\s*emirate of bin shal.*$/i,LA('Emirate of Bin Shalan','ビン・シャアラーン首長国','Emirat Bin Schaalan','Эмират Бин-Шаалан','Emirato de Bin Shalan')]
    ];
    /* (#R110) coloniser / possessor names for the "(France)/(UK)/(Portugal)…" suffix the aourednik data appends to
       many interwar colonies, plus the 1945 occupation zones (Germany (USA)…). */
    const _COLONIZER={france:LA('France','フランス','Frankreich','Франция','Francia'),uk:LA('United Kingdom','イギリス','Vereinigtes Königreich','Великобритания','Reino Unido'),gb:LA('United Kingdom','イギリス','Vereinigtes Königreich','Великобритания','Reino Unido'),usa:LA('United States','アメリカ','USA','США','EE. UU.'),us:LA('United States','アメリカ','USA','США','EE. UU.'),portugal:LA('Portugal','ポルトガル','Portugal','Португалия','Portugal'),italy:LA('Italy','イタリア','Italien','Италия','Italia'),it:LA('Italy','イタリア','Italien','Италия','Italia'),belgium:LA('Belgium','ベルギー','Belgien','Бельгия','Bélgica'),spain:LA('Spain','スペイン','Spanien','Испания','España'),netherlands:LA('Netherlands','オランダ','Niederlande','Нидерланды','Países Bajos'),germany:LA('Germany','ドイツ','Deutschland','Германия','Alemania'),japan:LA('Japan','日本','Japan','Япония','Japón'),ru:LA('Russia','ロシア','Russland','Россия','Rusia'),russia:LA('Russia','ロシア','Russland','Россия','Rusia'),ussr:LA('Soviet Union','ソ連','UdSSR','СССР','URSS'),egypt:LA('Egypt','エジプト','Ägypten','Египет','Egipto'),'south africa':LA('South Africa','南アフリカ','Südafrika','ЮАР','Sudáfrica'),ethiopia:LA('Ethiopia','エチオピア','Äthiopien','Эфиопия','Etiopía'),jordan:LA('Jordan','ヨルダン','Jordanien','Иордания','Jordania'),indonesia:LA('Indonesia','インドネシア','Indonesien','Индонезия','Indonesia'),denmark:LA('Denmark','デンマーク','Dänemark','Дания','Dinamarca'),'austria-hungary':LA('Austria-Hungary','オーストリア＝ハンガリー','Österreich-Ungarn','Австро-Венгрия','Austria-Hungría'),australia:LA('Australia','オーストラリア','Australien','Австралия','Australia'),china:LA('China','中国','China','Китай','China'),joseon:LA('Joseon','李氏朝鮮','Joseon','Чосон','Joseon'),'western allies':LA('Western Allies','西側連合国'),allies:LA('Allied Powers','連合国')};   /* (#R117) owners used by the CShapes era names */
    /* ══ ⚠⚠ (marketing-engine) A PLACE NAME IS TRANSLATED AS A PLACE NAME, NOT AS TODAY'S STATE ══════════════════
       The present-day table (Natural Earth admin-0) pairs NAME_EN with NAME_JA, and for some rows NAME_JA is the
       STATE's formal name while NAME_EN is the place's: «Taiwan» → 中華民国, «South Korea» → 大韓民国, «Mali» →
       マリ共和国, «Mongolia» → モンゴル国, «Thailand» → タイ王国 (34 of 245 rows differ from CLDR's region name).
       Used as the translation of an era outline's name, that wrote the Republic of China on the island in 1492 and
       on Japanese Taiwan in 1900 (中華民国（日本）) — a state before it existed, and over ground it did not hold.
       ⇒ the reader's-language name of a PLACE is CLDR's region name (Intl.DisplayNames, short — 台湾, 香港, not the
       long form 中華人民共和国香港特別行政区), and only when CLDR's English name for that region IS the name being
       translated: then both lexicons name the same thing and one translates the other. Otherwise null, and the
       caller keeps the table's own name (e.g. «United States» — CLDR's short English is «US», so アメリカ合衆国 stays).
       Read for an outline from an UNDATED record (the era sheets and OpenHistoricalMap: a name, not a claim about
       which state stood there) and for the land half of «Land (Possessor)»; an outline the dated record names
       (`_gw`, _CS_ERA above) is that state on that day and keeps today's name for it. */
    /* (marketing-engine) «Land (Possessor)» where the gloss is a holder the possessor table knows: the outline is the
       LAND, held. A former state's polygon-name pattern (js/history.js HB_MATCH — SUN is /soviet|u.s.s.r/, unanchored)
       must not read the holder as the outline's own polity: «Germany (USSR)» and «Korea (USSR)» became «Soviet Union»
       on the map and in Japanese. Returns the land half, or null when the name is not of that form (a gloss that is
       not a holder — «Yugoslavia (SFRY)» — is a disambiguation and is left to the whole-name rules). */
    function _heldLand(nm){ try{ const m=IntMapEraName.split(nm); return (m&&_COLONIZER[_normNm(m.gloss)])?m.base:null; }catch(_){ return null; } }
    function _placeLoc(row,nm,lg){ try{
      if(!row||!row.a2||String(row.a2).length!==2||!lg||lg==='en') return null;
      const tag=IntMapLang.htmlTag(lg); if(!tag||tag==='en') return null;
      const c=_placeLoc._c||(_placeLoc._c={});
      const dn=(k)=>{ if(c[k]===undefined){ try{ c[k]=new Intl.DisplayNames([k],{type:'region',style:'short',fallback:'none'}); }catch(_){ c[k]=null; } } return c[k]; };
      const en=dn('en'), loc=dn(tag); if(!en||!loc) return null;
      const a2=String(row.a2).toUpperCase();
      if(_normNm(en.of(a2)||'')!==_normNm(nm)) return null;
      return loc.of(a2)||null; }catch(_){ return null; } }
    function _eraLocName(nm){ try{ const lg=(typeof HOST.lang!=='undefined')?HOST.lang:'en'; if(lg==='en') return null; const low0=String(nm||'').trim(); if(!low0) return null;
      const _loc1=(low)=>{
        /* (#R129) prefer the lifespan-CORRECT former state when several share a name (interwar "Kingdom of Yugoslavia"
           vs post-war "Yugoslavia (SFRY)" both match /yugoslav/i) — otherwise a 1925 label localized to the SFRY name. */
        const HS=_heldLand(low)?null:window.IntMapHistStates; if(HS&&HS.STATES){ let pick=null, matched=false, y=null;   /* (marketing-engine) not for a «Land (Possessor)» string — see _heldLand */
          try{ if(IntMapTime&&IntMapTime.year&&(!IntMapTime.isLive||!IntMapTime.isLive())) y=IntMapTime.year(); }catch(_){}
          for(const S of HS.STATES){ const re=HS.hbRe&&HS.hbRe(S.code); if(!(re&&re.test(low))) continue; matched=true;
            const n=S.name&&_LTB.arr(S.name); if(!(n&&n!==low)) continue;
            if(y!=null&&S.from&&S.to){ const a=+new Date(S.from+'T00:00:00Z'),b=+new Date(S.to+'T23:59:59Z'),t=+new Date(y+'-07-01T00:00:00Z'); if(isFinite(t)&&t>=a&&t<=b) return n;   /* era-correct wins outright */
              if(isFinite(t)&&_normNm((Array.isArray(S.name)&&S.name[0])||'')!==_normNm(low)) continue; }   /* (marketing-engine) …and OUTSIDE its span a state answers only a name that IS its own (then it translates the words drawn — «Austrian Empire» on the 1715 sheet), never one its pattern merely matches: «Korea (Japan)» in 1913 read 朝鮮（李氏朝鮮）（日本）, Joseon having ended in 1897; «India» in 2000 read as the British Raj */
            if(!pick) pick=n; }
          if(pick) return pick;   /* no year (the live map), or a state that states no span: first regex match (legacy behaviour) */ }
        for(const V of _VANISHED){ if(V.re.test(low)){ const n=V.nm&&_LTB.arr(V.nm); if(n&&n!==low) return n; } }
        for(const E of _ERA_LOC){ if(E[0].test(low)){ const n=_LTB.arr(E[1]); if(n&&n!==low) return n; } }
        const cm=_COLONIZER[_normNm(low)]; if(cm){ const n=_LTB.arr(cm); if(n) return n; }   /* the major powers double as country-name localizations (Germany/Japan… occupation-zone bases) */
        try{ if(typeof countryStats!=='undefined'&&countryStats){ const key=_normNm(low); for(const c in countryStats){ const s=countryStats[c]; if(s&&s.nameEn&&_normNm(s.nameEn)===key){ const d=(!s._hist&&_placeLoc(s,low,lg))||(s.name&&_LTB.arr(s.name))||((lg==='jp'&&s.nameJp)?s.nameJp:s.nameEn); if(d&&d!==low) return d; } } } }catch(_){}   /* (marketing-engine) a present-day row is read as a PLACE first (_placeLoc) — this is the land half of «Taiwan (Japan)», a territory, not today's state */   /* modern base (Algeria, Syria…) → its localized present-day name (JP via nameJp, matching tagSame; DE/RU/ES keep the English base as elsewhere on the era map) */
        return null; };
      const direct=_loc1(low0); if(direct) return direct;
      /* "(Coloniser)" / occupation suffix → localize the BASE + append the localized possessor (e.g. アルジェリア（フランス）).
         (#R700) the decomposition and the bracket are `IntMapEraName`'s now — the same rule
         the name table's lane below reads, so the two cannot part company over where a name stops. */
      const m=IntMapEraName.split(low0);
      if(m){ const col=_COLONIZER[_normNm(m.gloss)]; if(col){ const lb=_loc1(m.base)||m.base; const lc=_LTB.arr(col)||m.gloss; return IntMapEraName.join(lb,lc,lg); } }
      return null; }catch(_){ return null; } }
    /* ══ (#R410) THE ERA NAME IS A PROPERTY OF THE YEAR, NOT OF WHATEVER `countryStats` HAPPENS TO HOLD ══
       「地図の国名ラベルが、同じ画面の Countries 一覧と食い違う。」 TWO listeners answer the same clock and they
       do not run in step. This file draws the borders 45 ms after the event; js/time-countries.js waits
       340 ms and then AWAITS the country table, Maddison and the HDI series before it renames `countryStats`
       to the year's identities. `tagSame` read that rename (`s._histId`) — so the labels were always one
       travel behind, and NOTHING ever re-tagged them.
       MEASURED on the built site (tests/r410.spec.js), Europe at z4, English:
         · fresh page → 1916 with the Natural Earth attributes 8 s late — map «Germany / France / Italy /
           Spain / United Kingdom» beside a list saying «German Empire / French Third Republic / Kingdom of
           Italy / Spain / United Kingdom of Great Britain and Ireland». Still wrong 16 s later: the tag is
           written once, and the year never asks again.
         · 1939 → 1916 — «Nazi Germany» at 1916 (the year before's name), «Spanish Republic» (a state that
           began in 1931), «United Kingdom» (in 1916 it was the UK of Great Britain and Ireland).
       So the year is asked of the TABLES, which are pure functions of it — `IntMapHistId.at(code, year)` and
       `IntMapHistStates.activeAt(year)` — and `countryStats` supplies only the present-day names, read
       through `IntMapHistId._applied()` when an era rename is standing over them. The one thing that stays
       ordering-dependent (the table has not arrived AT ALL yet) is repaired by the `intmap-hist-identity`
       listener below rather than left on the screen.
       ⚠ THE FLOOR IS THE LIST'S FLOOR. js/time-countries.js overlays a year only from the Maddison floor
       upward and RESTORES the modern identities below it, so an era name applied at 1750 would be a NEW
       disagreement pointing the other way. Same expression, so the two cannot part company. */
    /* the first year whose label `tagSame` reads off the year itself (the era identities and the former states are asked
       at a date only from here on); below it a label depends on the name alone. js/time-countries.js's own floor, verbatim. */
    function _labelFloor(){ return (window.IntMapMaddison&&window.IntMapMaddison.minYear)||1900; }
    /* (era-names-by-day) the instant the labels are written for: the one go() was asked for when it is a day, else the year */
    const _tagWhen=()=>((_provWhen instanceof Date&&!isNaN(_provWhen.getTime()))?_provWhen:shownYear);
    function tagSame(fc,when){ try{ if(!fc||!Array.isArray(fc.features)) return fc;
      const _isD=(when instanceof Date)&&!isNaN(when.getTime()), year=_isD?when.getFullYear():when;
      const lg=(typeof HOST.lang!=='undefined')?HOST.lang:'en';
      const HID=window.IntMapHistId, HS=window.IntMapHistStates;
      const _disp=(o)=>((o.name&&_LTB.arr(o.name))||((lg==='jp'&&o.nameJp)?o.nameJp:o.nameEn)||o.nameEn||'');
      /* normalized present-day name -> the country's CURRENT localized display name (so an unchanged country shows its
         EXISTING label, e.g. "フランス" for a JP user — "国名が変わってない国は既存の国名ラベルのまま"). */
      const cur=new Map();
      const curRow=new Map();   /* (marketing-engine) name → the PRESENT-DAY row it came from, for _placeLoc; an era identity set below takes its name back out */
      try{ if(typeof countryStats!=='undefined'&&countryStats){ Object.values(countryStats).forEach(s=>{ if(s&&s.sov!==false){
        const disp=_disp(s);
        if(s.nameEn){ cur.set(_normNm(s.nameEn),disp); curRow.set(_normNm(s.nameEn),s); }   /* any row: _placeLoc answers only where CLDR's English for its region IS this name, which an era rename never is */ if(s.nameJp) cur.set(_normNm(s.nameJp),disp); } }); } }catch(_){}
      /* (#R410) …and the PRESENT-DAY name of every country an era rename is currently standing over, so the
         polygon called "Germany" still resolves in a year Germany has no era entry of its own (1946–1948)
         while `countryStats.DEU` is still called something else. */
      /* (hist-border-labels-renamed) the rows an era rename is standing over: while the clock travels, `countryStats.FRA` is
         called «French Third Republic», so a polygon its source names so (a Kerguelen piece, 1900) found that row by name
         and was tagged today's France. A renamed row is never today's country under today's name. */
      const _renamed=new Set();
      try{ const sav=(HID&&HID._applied&&HID._applied())||null;
        if(sav) for(const code in sav){ const o=sav[code]||{}; const disp=_disp(o);
          const row=(typeof countryStats!=='undefined'&&countryStats)?countryStats[code]:null;
          if(row&&o.nameEn&&_normNm(row.nameEn||'')!==_normNm(o.nameEn)) _renamed.add(row);
          if(o.nameEn){ cur.set(_normNm(o.nameEn),disp); curRow.delete(_normNm(o.nameEn)); } if(o.nameJp) cur.set(_normNm(o.nameJp),disp); } }catch(_){}
      const _y=(year!=null&&isFinite(year))?+year:null;
      const _mfloor=_labelFloor();
      /* (era-names-by-day) the DAY being drawn, when there is one — the era identities (js/history.js histId) and the former
         states change on days; a bare year is still read at 1 July. Noon UTC of the local calendar day, so a state that
         begins at 00:00Z of that day holds it. */
      const _pad2=n=>String(n).padStart(2,'0');
      const _d=(_y!=null&&_y>=_mfloor)?(_isD?(String(_y).padStart(4,'0')+'-'+_pad2(when.getMonth()+1)+'-'+_pad2(when.getDate())+'T12:00:00Z'):(_y+'-07-01T00:00:00Z')):null;
      /* successors a former state covers this year: their own era identity must NOT be applied on top of it —
         the Countries list hides those rows for the same reason (js/history.js `histStates.apply`). */
      const _cov=new Set();
      try{ if(_d&&HS&&HS.activeAt) HS.activeAt(_d).forEach(S=>((HS.succAt&&HS.succAt(S,_d))||S.succ||[]).forEach(c=>_cov.add(c))); }catch(_){}   /* (#R425) the successors it HELD on _d, not every one it ever aggregates — the same expression js/history.js hides by, so the labels and the list cannot part company over a country that was independent that year */
      /* (#R109) HistId single-country renamings (Germany→Weimar/Nazi/Empire, China→Qing/ROC, Italy, Persia, Siam, Dutch
         East Indies): the aourednik polygon keeps the MODERN name ("Germany") — map that name to the era display name
         (#R410) FOR THE YEAR BEING DRAWN, rather than to whatever rename happens to be standing in countryStats. */
      /* ⚠ (#R410) EVERY CODE `IntMapHistId` CAN RENAME MUST BE IN HERE, or the map keeps the modern name for a
         country the Countries list has already renamed. KOR and ETH were missing — measured at 1939, «Ethiopia»
         on the map against «Ethiopian Empire» in the list. tests/history-countries-registry-checks.test.mjs #R410 ② compares the two tables, so the
         next identity added to js/history.js cannot silently miss the labels. (KOR is covered by the Korean
         former states for every year it has an entry, so it changes nothing today; it is here because a table
         that is right only by coincidence is the thing that check exists to stop.) */
      try{ const MODNM={CHN:['China'],DEU:['Germany'],ITA:['Italy'],IRN:['Iran','Persia'],THA:['Thailand','Siam'],IDN:['Indonesia','Dutch East Indies'],JPN:['Japan'],RUS:['Russia'],GBR:['United Kingdom'],ESP:['Spain'],PRT:['Portugal'],BRA:['Brazil'],EGY:['Egypt'],FRA:['France'],HUN:['Hungary'],KOR:['Korea','South Korea'],ETH:['Ethiopia','Abyssinia']};   /* (#R117/#R118) expanded identities */
        if(_d&&HID&&HID.at) for(const code in MODNM){ if(_cov.has(code)) continue;
          const e=HID.at(code,_d); if(!e||!e.name) continue; const disp=_LTB.arr(e.name); if(!disp) continue;
          MODNM[code].forEach(mn=>{ cur.set(_normNm(mn),disp); curRow.delete(_normNm(mn)); }); } }catch(_){}
      /* ⚠ (#R410) …AND THE FORMER STATES, WHOSE POLYGON USUALLY CARRIES A SUCCESSOR'S MODERN NAME. At 1916 the
         CShapes polygons are «Russia» and «Japan» while the Countries rows are «Russian Empire» and «Empire of
         Japan» — the same disagreement, one table over. `hbRe` is the polygon-name pattern js/history.js has
         always kept for exactly this correspondence; the click path (`resolveHist`) used it and the LABEL never
         did. Only a state whose row is REALLY in countryStats counts, so the map can never name a polity the
         list is not listing (`histStates.apply` skips a state with no successor data at all). */
      const _former=[];
      try{ if(_d&&HS&&HS.activeAt&&HS.hbRe&&typeof countryStats!=='undefined'&&countryStats)
        HS.activeAt(_d).forEach(S=>{ const s=countryStats[S.code], re=HS.hbRe(S.code);
          if(s&&s._hist&&re) _former.push([re,_disp(s)]); }); }catch(_){}
      if(!cur.size&&!_former.length) return fc;
      fc.features.forEach(f=>{ try{ f.properties=f.properties||{};
        if(f.properties._corrected){ return; }   /* (#R105) _correctEra already set _same/_modName (Tibet→China, label suppressed) — don't re-tag */
        const nm=(f.properties.NAME||f.properties.name)||'';
        /* the former state is asked FIRST: at 1916 `countryStats.RUS` is still in `cur` (hidden, not removed),
           so a name lookup would answer «Russia» for the polygon the list is calling the Russian Empire. */
        let hit=null; const land=_heldLand(nm)||nm;   /* (marketing-engine) a held land is not its holder */
        for(const p of _former){ if(p[0].test(land)){ hit=p[1]; break; } }
        let nowRow=null;
        if(!hit){ const k=_normNm(nm); hit=cur.get(k); nowRow=hit?(curRow.get(k)||null):null;
          /* (marketing-engine) an UNDATED outline's name is a place, translated as one (_placeLoc) — not today's state */
          if(hit&&f.properties._gw==null&&curRow.has(k)){ const pl=_placeLoc(curRow.get(k),nm,lg); if(pl) hit=pl; } }
        /* (hist-border-labels) `_nowA2`: the polygon is today's country under today's name (a present-day row, no era
           rename, no former state) — today's own label names it (`countryNames`), so the era layer does not name it twice */
        if(hit&&nowRow&&nowRow.a2&&!_renamed.has(nowRow)&&!nowRow._hist) f.properties._nowA2=nowRow.a2; else if('_nowA2' in f.properties) delete f.properties._nowA2;
        if(hit){ f.properties._same=1; f.properties._modName=hit; }   /* unchanged → its present-day localized name */
        else { f.properties._same=0; f.properties._modName=null;      /* renamed / vanished → era name (imtb-lbl) */
          /* ⚠ (#R518) THE SOURCE'S OWN NAME FIRST. `_eraLocName` localizes by RECOGNISING an English
             name, so for the OpenHistoricalMap record — «Kurhessen», «Rupert's Land», «Zuid-Afrikaansche
             Republiek» — it can only ever return null, and this branch would then DELETE the name the
             data already carries. The nine-language tuple rides on the feature (hbFC); read it here. */
          const own=(f.properties._i18n&&(f.properties._i18n[lg]||null))||null;
          const loc=own||_eraLocName(nm); if(loc) f.properties._locName=loc; else if('_locName' in f.properties) delete f.properties._locName; }   /* (#R107) localized era label when known */
      }catch(_){} });
      return fc;
      }catch(_){ return fc; } }
    const _approxLabel=()=>_LTB.arr(LA('Approximate boundary','概略の境界'));
    function apply(fc){ const mySeq=seq; shownFC=fc; if(GE().layers.has('imtb-approx-label')) GE().layers.setLayout('imtb-approx-label','text-field',_approxLabel()); _writeNote(); _presentSoon(); try{ fc=tagSame(fc,_tagWhen()); }catch(_){}
      /* (#R94m) set the data on the EXISTING source directly (not gated by isStyleLoaded) — that gate was why a
         SECOND year change didn't update: ensure() could transiently return false and block setData, so the
         borders stayed on the first year until you went back to Now. No re-assert timeouts → no flicker.
         (#R126) …but ONLY when the imtb LAYERS also still exist: a mid-swap exception can leave the source added
         with the layers missing, and this early return then bypassed ensure() forever — the "年代を変えても歴史的
         国境が表示されない" report (data was being set on a source no layer drew). Layers gone → fall through to
         ensure(), which idempotently recreates them. */
      /* (#R531) the polygons and the stroked outline are two sources now, and the outline is derived
         from the collection, so a collection that arrived without marks (the aourednik fallback)
         still has one — computed once and kept on the object the year cache holds. */
      const _ln=()=>{ try{ return _strokeFor(fc); }catch(_){ return {type:'FeatureCollection',features:[]}; } };
      try{ if(GE().layers.hasSource('imtb-src')&&GE().layers.hasSource('imtb-ln-src')&&GE().layers.has('imtb-line')){ GE().layers.setSourceData('imtb-src',fc); setEraStroke(fc,_ln()); _pushLbl(fc); window._applyBorders(); _afterApply(); _receipt(_drawnWhen); return; } }catch(_){}
      if(ensure()){ try{ GE().layers.setSourceData('imtb-src',fc); setEraStroke(fc,_ln()); }catch(_){} _pushLbl(fc); try{ window._applyBorders(); }catch(_){} _afterApply(); _receipt(_drawnWhen); }
      /* (#R140) was map.once('idle',…) — a ONE-SHOT 'idle' that NEVER fires on a busy/backgrounded map (another source
         still tile-loading), so the era layers were never created and the borders stayed absent until a reload
         ("歴史的国境が表示されない・再読み込みで治る"). Reuse the app's own whenStyleReady() (polls canDraw(), so a busy
         map cannot strand it — R41's lesson; it no longer hard-resolves, see its note above), and guard on the travel seq so a stale deferred apply
         from an earlier year can't clobber a newer one ("タイムマシンで変更しても国境線が変化しない"). */
      else whenStyleReady().then(()=>{ if(active&&seq===mySeq) apply(fc); }); }
    function clear(){ const was=active; active=false; clearFrontierStroke(); _drawnWhen=null; shownY=null; shownCorr=false; shownYear=null; shownFC=null; shownBase=null; shownSheet=null; _prTiles=null; _pr={fc:null,region:null}; _turnClose();
      _writeNote();   /* (#R682) the row must never state a date the map has left */
      _blankClose();  /* (#R707) …and no popup may keep describing a shape the map has stopped drawing */
      /* (#R101) empty the era polygons + hide the near-invisible imtb-fill click-target so a returned-to-Now map has
         NO stale full-country interactive fill left over the present map (which would swallow place-label clicks —
         the "現在でも地名ラベルをクリックできない" half of the report). */
      try{ GE().layers.setSourceData('imtb-src',{type:'FeatureCollection',features:[]}); }catch(_){}
      try{ GE().layers.setSourceData('imtb-ln-src',{type:'FeatureCollection',features:[]}); }catch(_){}
      try{ clearTimeout(_prT); if(GE().layers.hasSource('imtb-now-src')) GE().layers.setSourceData('imtb-now-src',{type:'FeatureCollection',features:[]}); }catch(_){}
      try{ GE().layers.setSourceData('imtb-lbl-src',{type:'FeatureCollection',features:[]}); }catch(_){}
      try{ _DRAWN_LAYERS.forEach(id=>{ if(GE().layers.has(id)) GE().layers.setLayout(id,'visibility','none'); }); }catch(_){}
      _restoreBase(); try{ window._applyBorders&&window._applyBorders(); }catch(_){} }
    /* ══ (time-compare-lapse) WHICH COLLECTION ANSWERS AN INSTANT — ONE CHAIN, ANY MAP ══════════════════
       「1914 年 | 今日」: the comparison window (js/compare.js) is a second map at an instant of its own, and its
       borders must be the same answer this map would give at that instant — CShapes day-exact, then
       OpenHistoricalMap, then the historical-basemaps sheets, with every fall-through below. That chain lived
       inside `go`, interleaved with drawing on THIS map, so a second map could only have copied it. It is a
       function of the instant now; `go` draws what it answers, and js/compare.js asks it for its own clock.
       ⚠ IT DRAWS NOTHING AND OWNS NO «WHAT IS SHOWN» STATE (`shownY`, `seq`, `active` stay `go`'s): two maps
       asking at once share the caches, never each other's screen.
       → { modern:true } when the present-day base map is the answer (the clock is live, in the current year, or
         past the last CShapes year); { key, fc, corr, tier } for a collection; null when nothing answered yet
         (a bundle or a sheet did not arrive — the caller decides whether to try again). */
    function modernAt(when,live){
      const isD=(when instanceof Date)&&!isNaN(when.getTime());
      const year=isD?when.getFullYear():Math.round(+when);
      return !!live || IntMapTime.isPresentYear(year) || year>CS_MAX; }   /* (#R94i/#R117) recent years keep the MODERN borders — CShapes carries accurate borders through 2019 */
    function archivalCollection(result,replies,t){
      const missing=replies.filter(r=>r.error).map(r=>r.id);
      if(missing.length) result={...result,missing:[...(result.missing||[]),...missing]};
      const active=replies.flatMap(({rows,file,id})=>(rows||[])
        .filter(({from,to})=>from<=t&&t<to).map(epoch=>({epoch,file,id})));
      if(!active.length) return result;
      const base=result.fc;
      const suffix=active.map(({epoch,id})=>id+'@'+epoch.gw+':'+epoch.from).join('|');
      let archives=_archiveCollections.get(base);
      if(!archives){ archives=new Map(); _archiveCollections.set(base,archives); }
      let patched=archives.get(suffix);
      if(!patched){
        const pending=new Set(active), owners=new Map(), sources=new Map();
        for(const record of active){
          owners.set(record.epoch.gw,record);
          if(record.epoch.qid) owners.set(record.epoch.qid,record);
        }
        const add=(features,record,original)=>{
          const {epoch,file}=record, geometry={...epoch.geometry};
          const p={...original.properties,_gw:epoch.gw,_open:0,_rec:ARCHIVAL_TERRITORY,BORDERPRECISION:1};
          if(epoch.qid) p._qid=epoch.qid;
          if(epoch.label?.en) Object.assign(p,{NAME:epoch.label.en,name:epoch.label.en,_i18n:epoch.label});
          if(epoch.sovereign) p._sovereign=epoch.sovereign;
          const f={type:'Feature',geometry,properties:p};
          const sourceRow=_rowOf.get(original.geometry)?.sourceRow;
          const legacy=_linesFor({type:'FeatureCollection',features:[original]},t).features;
          const archive={epoch,file,legacy,stroke:archivalStroke(f,epoch)};
          _archiveOf.set(geometry,archive);
          _rowOf.set(geometry,{rec:ARCHIVAL_TERRITORY,file,archive,sourceRow});
          sources.set(epoch.source.url,epoch.source);
          features.push(f);
        };
        const features=[];
        for(const f of base.features){
          const owner=f.properties?._gw??f.properties?._qid, record=owners.get(owner);
          if(!record){ features.push(f); continue; }
          if(!pending.has(record)||f.properties._coastSnap) continue;
          add(features,record,f);
          pending.delete(record);
        }
        const fc={...base,features};
        _tOf.set(fc,t);
        if(_made.has(base)) _made.set(fc,_made.get(base));
        patched={fc,sources:[...sources.values()]};
        archives.set(suffix,patched);
      }
      if(!patched.sources.length) return result;
      const parts=result.record?.parts||[result.record||_recordFor({cs:1})].filter(Boolean);
      const citations=patched.sources.map(source=>({tier:ARCHIVAL_TERRITORY,src:archivalCredit(source),citation:source.url}));
      const all=parts.concat(citations);
      return {...result,key:result.key+'|'+suffix,fc:patched.fc,base:patched.fc,
        record:{tier:'composite',src:all.map(p=>p.src).filter(Boolean).join(' + '),built:null,parts:all}};
    }
    function localCollection(result,t){
      const governingAreas=localCourses?.authoritiesAt(t);
      if(governingAreas?.length) result={...result,governingAreas};
      if(!localCourses?.records.some(c=>localCourses.phase(c,t))) return result;
      const source=result.fc;
      let local=_patched.get(source);
      if(!local){
        const patch=localCourses.apply(source.features,t,(original,updated)=>_rowOf.set(updated,_rowOf.get(original)));
        const fc=patch.applied.length?{...source,features:patch.features}:source;
        if(fc!==source){
          _localOf.set(fc,{source,applied:patch.applied});
          _tOf.set(fc,t);
          if(_made.has(source)) _made.set(fc,_made.get(source));
        }
        local={fc,boundaryCourses:patch.applied.flatMap(({strokes,proof})=>strokes.map(f=>({...f,proof:{...proof,precision:f.properties.precision}})))};
        _patched.set(source,local);
      }
      return {...result,...local};
    }
    async function collectionAt(when,o){ o=o||{};
      const continuityRead=()=>observeBoundarySource(o.sources,{id:'continuity',file:'data/cshapes-continuity.json',kind:'evidence'},loadContinuity());
      const isD=(when instanceof Date)&&!isNaN(when.getTime());
      const year=isD?when.getFullYear():Math.round(+when), mon=isD?(when.getMonth()+1):7, day=isD?when.getDate():1;
      if(modernAt(when,o.live)){
        const t=_ymd(year,mon,day);
        if(o.live||o.baseOnly) return {modern:true,key:null,fc:null};
        await continuityRead();
        const regional=o.regional===undefined?await regionalInteriors(o.interiorPoints||[]):o.regional;
        if(o.sources&&regional?.sources) o.sources.push(...regional.sources);
        const reviewedInteriors=(regional?.windows||[]).map(entry=>localCourses.interiorAt(entry,t)).filter(Boolean);
        return {modern:true,key:null,fc:null,temporalCoverage:'undated-modern-preview',reviewedInteriors,
          regionalVariation:t<=_today()?regional?.variation:[],regionalMissing:regional?.missing,
          governingAreas:t<=_today()?localCourses?.authoritiesAt(t)||[]:[]};
      }
      let fallbackMissing;
      /* (#R117/#R421) 1886–2019 → DAY-EXACT CShapes borders. Falls back to the snapshot path below if the
         CShapes bundle can't be loaded. */
      if(year>=CS_MIN&&year<=CS_MAX){ const side=csSide(year,mon,day,o.sources);   /* (deep-tier-reds) the rest of the composition is asked for beside CShapes, not after it — see `csSide` */
        const cs=observeBoundarySource(o.sources,{id:'cshapes',file:'data/cshapes.js',kind:'shapes'},csLoad());
        const d=(await Promise.all([cs,bcLoad(),hnLoad(),continuityRead()]))[0];   /* (#R531) the marks settle before the first collection is built, so nothing is cached unmarked */
        if(d){ const t=_ymd(year,mon,day), courseEpoch=localCourses?.edges.filter(edge=>edge<=t).length||0;
          let key; try{ key='cs'+csEpoch(d,year,mon,day)+String(_csNameKey(t)).padStart(8,'0')+String(courseEpoch).padStart(4,'0'); }catch(_){ key='cs'+year+String(courseEpoch).padStart(4,'0'); }
          /* the EPOCH, not the date: a quiet decade keeps one cache entry and re-renders nothing — (marketing-next) and the year of the name rules, which can turn inside an epoch: eight more digits, so the key stays «record + digits» (the tier is what is left when the digits are taken off) */
          let fc=cache.get(key); if(!fc){ try{ fc=_csNotesOn(await csFC(d,year,mon,day),_ymd(year,mon,day)); cache.set(key,fc); }catch(_){ fc=null; } }
          if(fc){
            const archiveEntries=current=>archival.at(t,owner=>current.features.some(f=>(f.properties?._gw??f.properties?._qid)===owner));
            const entries=archiveEntries(fc);
            const archive=entries.length?readArchival(entries,o.sources):null;
            /* (hist-coverage-expansion) …and from 1886 the composition goes on: CShapes is the record above, and
               Cliopatria draws only the ground CShapes leaves (the builder subtracted it on CShapes' own dates).
               Measured 2026-10-04: CShapes alone puts 75.7% of the world's land inside a polity on 1 July 1886 —
               the interior of Africa before the partition is not in a state system's record. When Cliopatria has
               nothing there (or cannot be read) the answer is CShapes' alone, as before. */
            const cc=await csComposite(key,fc,year,mon,day,side);
            if(o.sources) await Promise.allSettled(Object.values(side));
            /* (hist-border-partial-records) Report any unavailable side record even when none adds a shape. */
            let alone=null; if(!cc){ const [ol,cl,rs]=await Promise.all([side.ol,side.cl,side.rs]);
              const missing=[]; if(!ol.d) missing.push('ohm-late'); if(!cl.d) missing.push('clio'); if(!rs.d) missing.push('sheet');
              alone={ key, fc, corr:false, tier:'cshapes', ...(missing.length?{missing}:{}) }; }
            const result=cc||alone;
            return localCollection(archivalCollection(result,await (archive||readArchival(archiveEntries(result.fc),o.sources)),t),t); }
          o.sources?.push({id:'cshapes',file:'data/cshapes.js',kind:'shapes',status:'unavailable',reason:'geometry-unavailable'});
        }
        if(o.sources) await Promise.allSettled(Object.values(side));
        fallbackMissing=['cshapes'];
      }
      /* (hist-coverage-expansion) below CShapes, the composed world — OHM, then Cliopatria, then the
         sheet, each on the ground the ones above leave. Null (a record that could not be read) falls
         through to the band-by-band chain below, which is unchanged. */
      /* (hist-border-partial-records) the composition not answering means none of its records could be read: what the
         chain below draws is a stand-in, so it says so (`missing`) and `go` asks the instant again */
      if(year<CS_MIN){ try{ const c=await compositeAt(year,mon,day,o.sources); if(c) return c; }catch(_){} fallbackMissing=['composite']; }
      /* (#R518, widened #R690) HB_MIN–1885 → the same day-exact treatment, off data/hist-borders.js.
         ⚠ AND THE FALL-THROUGH IS PER INSTANT, NOT PER BAND — `fc.features.length`. #R690 widened the
         band by nearly two centuries and the record does not fill it evenly, so a day inside the
         window for which OHM holds nothing must reach the snapshot below rather than blank the map. */
      if(year>=HB_MIN&&year<=HB_MAX){ const ohm=observeBoundarySource(o.sources,{id:'ohm',file:'data/hist-borders.js',kind:'shapes'},hbLoad());
        const d=(await Promise.all([ohm,bcLoad(),hnLoad()]))[0];   /* (#R531) as above */
        if(d){ let key; try{ key='hb'+hbEpoch(d,year,mon,day); }catch(_){ key='hb'+year; }
          let fc=cache.get(key); if(!fc){ try{ fc=await hbFC(d,year,mon,day); cache.set(key,fc); }catch(_){ fc=null; } }
          if(fc&&fc.features.length) return { key, fc, corr:false, tier:'ohm', ...(fallbackMissing?{missing:fallbackMissing}:{}) }; } }
      /* (#R679) the reach comes from the record, so the seventeen pre-common-era snapshots are
         selectable the moment the bundle is there and the fallback list still answers without it. */
      const _erd=await observeBoundarySource(o.sources,{id:'snapshot',file:'data/hist-eras.js',kind:'shapes'},erLoad());
      /* ══ ⚠⚠⚠ (#R679) A DEGRADED DEEP YEAR MUST BE ABSENT, NOT TWO THOUSAND YEARS WRONG ═══════
         The fallback list holds only the snapshots whose upstream file name is a plain decimal
         year, so it starts at 100. Ask `nearest` for 323 BC with that list and it answers 100 —
         and the map would draw the Roman world of AD 100 under the label «323 BC», which is
         exactly the defect #R604 found at 1500 (the Congress of Vienna drawn as 1500) and exactly
         what lowering a floor does to a path that was unreachable before.
         ⚠ #R604's own rule says years 1-99 taking world_100 is fine — that is the dataset's
         RESOLUTION there. Below year 1 it is not resolution: upstream HAS those snapshots, they
         are in the bundle, and answering with AD 100 would be jumping past something it holds.
         So a deep year with no bundle is honestly blank, and the caller's retry gets another chance
         at the file. CONSTITUTION「偽物・ハリボテ禁止」. */
      if(!_erd&&year<1) return null;
      const ny=nearest(year,erYears(_erd));
      /* (#R106) the Tibet merge is DISPLAY-year based — re-apply when it flips (e.g. 1950→1951) even on the same snapshot. */
      /* (#R106) the Tibet merge is DISPLAY-year based, and (hist-era-span-fidelity) so is which names the
         sheet may carry — `corr` is both, so 1591→1592 re-applies on the same sheet */
      const fc=await fetchFC(ny);
      if(!_erd || !fc) o.sources?.push({id:'snapshot-fallback',kind:'shapes',status:fc?'read':'unavailable',...(!fc?{reason:'unreadable'}:{})});
      if(!fc) return null;
      const reviewed=await _reviewFallback(fc,_erd,_ymd(year,mon,day));
      const corr=_eraState(reviewed.fc,year);
      return { key:ny, base:reviewed.fc, fc:_eraShow(reviewed.fc,year),
        corr:reviewed.key?corr+'|'+reviewed.key:corr, tier:'snapshot', ...(fallbackMissing?{missing:fallbackMissing}:{}) }; }
    /* (#R421) `go` takes the INSTANT now, not the year. Callers that still hand it a number keep the old
       meaning (that year's July 1) so nothing that predates this round has to change.
       (time-compare-lapse) It draws what `collectionAt` answers; the choice of record is no longer here. */
    /* ══ (deep-tier-reds) THE COUNTRY BORDERS OF AN INSTANT ARE DRAWN BEFORE ITS SUBDIVISIONS START ══════════════════
       js/time-admin1.js asks `settled()` before it loads and builds the subdivisions of the instant the clock moved to.
       MEASURED 2026-10-08 (Playwright Chromium on the built site, clock to 1916-07-01 over Europe, CPU throttled 3×,
       three runs each, interleaved): with both started at once the borders reached `imtb-src` after 23.6 / 31.5 /
       34.8 s; with the subdivision records held back 40 s at the network, after 12.1 / 13.1 s (one run 27.7 s). The
       CPU profile of the same window puts the subdivisions' own script at ~1.5 s; the rest of what they cost the
       borders is MapLibre taking ~11 MB of their GeoJSON (`_dispatchWorkerUpdate` clones it on the page thread) and
       rendering it — work no slicing of ours reaches, which is why this is an ORDER and not a time slice. On the
       nightly deep tier the borders' stage had read 13.3 s and 17.7 s against tests/r410-late.spec.js's 20 s and then
       passed it once #1020/#1021 made the subdivisions heavier. Nothing is withheld: the subdivisions follow as soon
       as the borders have been handed to the map, or the moment the borders have nothing to draw (Now, a modern
       year, an answer that did not come — retried on its own clock, never waited for).
       The turn is OPENED by the clock event itself (synchronously, before either module's 45 ms debounce runs), so
       a subdivision tier that reaches `settled()` first still waits for this instant's borders; it is CLOSED by the
       `go` that answers it, by `clear()`, or by the next turn (the subdivisions check their own sequence anyway). */
    let _turnRes=null, _turnP=Promise.resolve();
    function _turnOpen(){ if(!_turnRes) _turnP=new Promise(r=>{ _turnRes=r; }); }
    function _turnClose(){ const r=_turnRes; _turnRes=null; if(r) r(); }
    /* ══ (hist-border-partial-records) AN ANSWER WITH A RECORD MISSING IS DRAWN, AND ASKED AGAIN ══════════════════════
       A record whose read failed (a Range the network dropped, a clock that ran out) used to leave the instant drawn
       without it until the reader moved the clock — and moving it back did not help when the same read failed again.
       `collectionAt` now names the records it could not read (`missing`); `go` draws what was read and asks the same
       instant again, later each time (4 s doubling to a minute, RETRY_TRIES times — about five minutes; after that the
       next move of the clock asks afresh), while the clock stays there. The loaders forget a
       failed read (`_clP=null` …), so the next question reads it afresh; a complete answer has another key and replaces
       the partial one on screen. */
    const RETRY_MS=4000, RETRY_MAX_MS=60000, RETRY_TRIES=8;
    /* ══ (hist-border-partial-records) THE MAP DOES NOT KEEP DRAWING AN INSTANT THE CLOCK HAS LEFT ═══════════════════════
       Production report 2026-12-03: 1900 → 1750 left Germany and Austria-Hungary of 1900 on the map for 25 s — the new
       instant's records were being read (each read's clock is 6 s, and before this round a failed one fell to the next
       tier and waited again), and nothing took the old answer off while they were. An answer that comes within
       WITHDRAW_MS (a cached epoch, a year step inside one) simply replaces it; past that, the drawing is withdrawn and
       the map shows no era borders until the instant's own answer arrives. OBSERVATION: a one-year step inside an epoch
       answers from the cache in well under a second; a cold instant took 5–16 s with nothing failing. */
    const WITHDRAW_MS=1000;
    function _withdraw(){ clearFrontierStroke(); shownY=null; shownCorr=false; shownFC=null; shownBase=null; shownSheet=null; _drawnWhen=null; _prTiles=null; _pr={fc:null,region:null};
      _writeNote(); _blankClose();
      for(const id of ['imtb-src','imtb-ln-src','imtb-now-src','imtb-lbl-src']){ try{ if(GE().layers.hasSource(id)) GE().layers.setSourceData(id,{type:'FeatureCollection',features:[]}); }catch(_){} } }
    /* the retry's own state, handed to the next go() by the timer that schedules it: a call from the clock reads none */
    let _retryOf=null;
    async function go(when){ active=true; const my=++seq; const rt=_retryOf; _retryOf=null; const again=rt?rt.wait:0, tries=rt?rt.n:0; try{
      const isD=(when instanceof Date)&&!isNaN(when.getTime());
      const year=isD?when.getFullYear():Math.round(+when);
      _provWhen=when; shownYear=year;   /* (#R410) the reader's year, set BEFORE any early return — `shownY` is a snapshot key and one snapshot answers many years. ⚠ (#R421) it is derived from the INSTANT now, so it still answers "which year is on screen" while the borders under it moved to day precision. */
      const wd=(!again&&shownY!=null)?setTimeout(()=>{ try{ if(active&&my===seq) _withdraw(); }catch(_){} },WITHDRAW_MS):null;
      let r; try{ r=await collectionAt(when); } finally { clearTimeout(wd); } if(my!==seq||!active) return;
      /* (#R126) nothing answered (a network hiccup on the first, uncached travel, or a deep year whose bundle has not
         arrived) → the map stayed border-less with no retry until the user moved the year again. Retry this same
         request once conditions allow. */
      if(!r){ setTimeout(()=>{ try{ if(active&&my===seq) go(when); }catch(_){} },4000); return; }
      if(r.missing&&!r.modern&&tries<RETRY_TRIES){ const wait=Math.min(RETRY_MAX_MS,(again||RETRY_MS/2)*2), n=tries+1;
        setTimeout(()=>{ try{ if(active&&seq===my&&_drawnWhen===when){ _retryOf={wait,n}; go(when); } }catch(_){} },wait); }
      if(r.modern){ clear(); return; }
      /* (#R140) the same collection already on screen: don't re-push it — and don't silently give up when the style is
         mid-load, retry once ready instead of latching absent borders */
      if(shownY===r.key&&shownCorr===r.corr){
        const reuse=()=>{
          if(!active||my!==seq||shownY!==r.key||shownCorr!==r.corr) return;
          _drawnWhen=when; window._applyBorders(); acceptFrontierDay(when); _receipt(when);
        };
        try{ if(ensure()) reuse(); else whenStyleReady().then(()=>{ if(active&&my===seq&&ensure()) reuse(); }); }catch(_){} return; }
      shownY=r.key; shownBase=r.base||r.fc; shownCorr=r.corr; shownSheet=(r.sheet!=null)?r.sheet:null; _drawnWhen=when; apply(r.fc);
      } finally { if(my===seq||!active) _turnClose(); } }   /* (deep-tier-reds) the turn this instant's subdivisions wait on */
    IntMapTime.on(e=>{ clearTimeout(go._t);   /* cancel any pending apply first, so Now after a fast travel really clears */
      _turnOpen();   /* (deep-tier-reds) this instant's borders are now owed — see `settled` above `go` */
      /* (#R94i) recent years (after the last aourednik snapshot, 2010) → keep the MODERN borders: they are the
         accurate present-day borders (incl. South Sudan 2011, etc.), which the stale 2010 snapshot lacks. */
      if(modernAt(e.when,e.isLive)){ clear(); return; }   /* (#R117) CShapes carries accurate borders through 2019 (incl. South Sudan 2011) — only 2020+ keeps the modern base (the rule is `modernAt`, shared with every map that asks) */
      const w=e.when;   /* (#R421) the whole instant — `e.year` alone was the July-1 rounding */
      go._t=setTimeout(()=>{ try{ go(w); }catch(_){} },45); });   /* (#R122) 120→45ms: a single year change applies almost immediately, while a fast slider drag still coalesces */
    /* (#R107) re-localize the era LABELS (renamed states via _locName, unchanged countries via _modName) when the
       language changes WHILE travelling — tagSame bakes those at the current language, so re-apply the shown snapshot
       (no re-fetch; _eraShow recomputes the display-year state from the reader's year). */
    bus.on('intmap-lang',()=>{ try{ if(!active||shownY==null) return; const fc=shownBase; if(fc) apply(typeof shownY==='number'?_eraShow(fc,shownYear):fc); }catch(_){} });   /* (hist-era-span-fidelity) the reader's year, through the one function go() uses — the day-exact tiers (string keys) never had a display-year step */
    /* ⚠ (#R410) …AND THE SAME RE-READ WHEN THE IDENTITIES THEMSELVES ARRIVE. The present-day names live in
       `countryStats`, which comes off the network (Natural Earth attributes) long after the first era snapshot
       is drawn: measured at 1916 with that file 8 s late, `tagSame` found an EMPTY table, returned untagged,
       and the map still read «Germany / France / Italy» sixteen seconds later beside a list reading «German
       Empire / French Third Republic / Kingdom of Italy». js/time-countries.js `repaint()` announces every
       moment the year's identities in that table may have changed — including the return to Now and the years
       below the Maddison floor, where they are RESTORED to the modern ones.
       ⚠ It re-pushes the collection ONLY when a label actually moved. `repaint()` fires twice per travel (the
       local overlay, then the World Bank series), and the second one must not cost a `setSourceData` of a few
       hundred kilobytes to write back what is already there. */
    window.addEventListener('intmap-hist-identity',()=>{ try{ if(!active||!shownFC||!Array.isArray(shownFC.features)) return;
      const sig=()=>JSON.stringify(shownFC.features.map(f=>{ const p=f.properties||{}; return [p._same||0,p._modName||'',p._locName||'']; }));
      const before=sig(); tagSame(shownFC,_tagWhen()); if(sig()===before) return;
      if(GE().layers.hasSource('imtb-src')&&GE().layers.has('imtb-line')){ GE().layers.setSourceData('imtb-src',shownFC);
        /* (#R531) the identities changed, not the geometry — but this path also runs when the layers
           were rebuilt underneath, so the outline is re-asserted with them rather than left empty. */
        try{ if(GE().layers.hasSource('imtb-ln-src')) setEraStroke(shownFC); }catch(_){}
        _pushLbl(shownFC); }
    }catch(_){} });
    /* (#R94k) warm the cache in the background so the era borders swap INSTANTLY when a year is entered
       (the aourednik files are a few 100 KB each; once cached in IndexedDB via IntMapCache they load at once). */
    (function warm(){ const pf=()=>{ bcLoad(); hnLoad();   /* (#R531) the marks and the names, beside the bundle they mark */
      csLoad().then(d=>{ if(d) return;   /* (#R117) warm the CShapes bundle; only if it FAILED warm the aourednik fallback snapshots */
        /* (#R679) warming means the BUNDLE now — one file instead of 53 cross-origin
           requests through two public proxies. The per-year walk stays for the case where that
           file is the thing that failed. */
        erLoad().then(d=>{ if(d) return;
          let i=0; const nx=()=>{ if(i>=YEARS.length) return; const y=YEARS[i++]; fetchFC(y).catch(()=>{}).then(()=>setTimeout(nx,500)); }; nx(); }); }); };
      /* (#R122) the bundle is loaded AHEAD of the first time-travel so that journey does not block on
         parsing it — the reported "年代を変えてから国境が出るまで遅い".
         (#R192) …but not on the boot path: it waits for the browser to say the thread is FREE
         (requestIdleCallback, with a 6 s ceiling so a permanently busy page still gets it). That was
         written when the bundle was a <script> the main thread parsed whole; since
         hist-bundles-off-main it is parsed on another thread (js/hist-bundles.js), and the idle wait
         is kept because the fetch still shares the connection with the tiles the reader is looking at.
         (#R192/#R201/#R668) …and not at all where a speculative copy is dear — Data Saver, 2G, or a
         phone, whose connection is the one its visible tiles are queued on. That rule is answered in
         ONE place (js/mem-budget.js `maySpeculate`), which js/time-admin1.js asks too. csLoad() in the
         subscriber above is what actually draws, so a withheld head start loses nothing.
         ══ AND THE HEAD START WAITS FOR THE READER TO HEAD SOMEWHERE ═════════════════════════════
         「歴史機能に触れなくても起動直後に約 55 MB の歴史データを先読みして main thread で parse する」
         Until 2026-09-29 this ran at the map's first idle on EVERY desktop session: data/cshapes.js was
         fetched and parsed for readers who never touched a year (its size then, and why the old
         「5.5 MB」 notes here were wrong by more than double, is in
         dev-notes/2026-09-29-history-prefetch-on-demand.md). The head start is now
         bought at the reader's first intent to leave the present — the Chronos button pressed or
         focused, a year control touched, or the clock set to a past year by anybody (Atlas, a link,
         a restored session): js/chronos.js `IntMapTime.onIntent`. */
      try{ IntMapTime.onIntent(()=>{
        try{ if(!window.IntMapMemBudget.maySpeculate(HOST.isMobile)) return; }catch(_){ return; }   /* no owner to ask = no speculative copy; the real load still runs */
        if(typeof requestIdleCallback==='function') requestIdleCallback(pf,{timeout:6000}); else setTimeout(pf,2500); }); }catch(_){} })();
    /* re-assert ONLY when a base-style swap (globe/flat/satellite) WIPED our layers — detected by a missing
       imtb-line. Re-asserting on EVERY styledata would loop, because our own setLayoutProperty fires styledata
       (that was the fast-blink). */
    GE().events.on('styledata',()=>{ if(active&&shownY!=null&&_imCanDraw()&&!GE().layers.has('imtb-line')) setTimeout(()=>{ try{ if(active&&_imCanDraw()&&!GE().layers.has('imtb-line')){ ensure(); const fc=shownFC; if(fc){ try{ GE().layers.setSourceData('imtb-src',fc); setEraStroke(fc); }catch(_){} _pushLbl(fc); } window._applyBorders(); } }catch(_){} },160); });
    /* (#R94h) geometry of the era polygon whose NAME matches — used to paint compared former states.
       (#R94o) pick the LARGEST match, not the first: a broad regex like the British-Raj `/^india$/` also hits a
       tiny mislabeled "India" sliver in the 1900 data (a 28-pt strip near the Iran border), and `.find()` grabbed
       that instead of the whole subcontinent — the "British Raj highlight is a thin strip" bug. */
    /* ⚠⚠ (hist-era-span-fidelity) WHAT THE MAP DRAWS, NOT WHAT THE CACHE HOLDS. Every reader below — the
       click card, Compare, Atlas (`currentFC`), the narrator — used to read `cache.get(shownY)`, the sheet
       as the record states it, while the source received the display-year collection (the Tibet merge since
       #R106, and now the names the reader's year withholds). A name withheld on the map would still have
       been answered by every one of them: the second-reader shape of historical-verification.md §2b. For
       the day-exact tiers the two are the same object (`apply` is handed the cached collection), so this
       changes nothing there. */
    function _drawnFC(){ return shownFC||cache.get(shownY)||null; }
    function geomFor(re){ try{ const fc=_drawnFC(); if(!fc||!re) return null;
      let best=null,bestA=-1; for(const ff of fc.features){ const n=(ff.properties&&(ff.properties.NAME||ff.properties.name))||''; if(!ff.geometry||!re.test(n)) continue; const a=_bboxArea(ff.geometry); if(isFinite(a)&&a>bestA){ bestA=a; best=ff; } }
      return best?best.geometry:null; }catch(_){ return null; } }
    /* ===== (#R94n) geometry + historical-entity resolution shared by the click popup and the Compare paint ===== */
    function _bbox(geom){ let a=180,b=90,c=-180,d=-90; const scan=cs=>{ for(const x of cs){ if(typeof x[0]==='number'){ if(x[0]<a)a=x[0]; if(x[1]<b)b=x[1]; if(x[0]>c)c=x[0]; if(x[1]>d)d=x[1]; } else scan(x); } }; try{ scan(geom.coordinates); }catch(_){ return null; } return (isFinite(a)&&c>=a&&d>=b)?[a,b,c,d]:null; }
    function _bboxArea(geom){ const bb=_bbox(geom); return bb?((bb[2]-bb[0])*(bb[3]-bb[1])):Infinity; }
    function _contains(geom,lng,lat){ try{ if(typeof turf!=='undefined'&&turf.booleanPointInPolygon&&geom&&/Polygon/.test(geom.type||'')) return turf.booleanPointInPolygon(turf.point([lng,lat]),{type:'Feature',geometry:geom,properties:{}}); }catch(_){}
      const bb=_bbox(geom); return !!(bb&&lng>=bb[0]&&lng<=bb[2]&&lat>=bb[1]&&lat<=bb[3]); }
    /* several interior sample points of a polygon (a bbox grid kept to strictly-inside points, + one guaranteed
       on-surface point as a fallback). Used to match a modern country to its era polygon by MAJORITY VOTE — a
       single point can land on a coastline or in territory that changed hands (modern Italy's South Tyrol was
       Austria-Hungary in 1900), which would mis-key; the vote is robust to a few stray samples. */
    function _interiorPts(geom,k){ const pts=[]; try{ const bb=_bbox(geom); if(!bb) return pts; const N=7;
      for(let i=1;i<N&&pts.length<k;i++){ for(let j=1;j<N&&pts.length<k;j++){ const x=bb[0]+(bb[2]-bb[0])*i/N, y=bb[1]+(bb[3]-bb[1])*j/N; if(_contains(geom,x,y)) pts.push([x,y]); } }
      if(!pts.length){ try{ if(typeof turf!=='undefined'&&turf.pointOnFeature){ const p=turf.pointOnFeature({type:'Feature',geometry:geom,properties:{}}); if(p&&p.geometry&&Array.isArray(p.geometry.coordinates)) pts.push(p.geometry.coordinates); } }catch(_){}
        if(!pts.length) pts.push([(bb[0]+bb[2])/2,(bb[1]+bb[3])/2]); }
    }catch(_){} return pts; }
    /* per-FeatureCollection bbox+area index, built once and reused across the compared codes of one paint */
    function _fcIdx(fc){ if(fc.__imtbIdx) return fc.__imtbIdx; const idx=fc.features.map(ff=>{ const bb=ff.geometry?_bbox(ff.geometry):null; return { ff, bb, area: bb?((bb[2]-bb[0])*(bb[3]-bb[1])):Infinity }; }); try{ Object.defineProperty(fc,'__imtbIdx',{value:idx,enumerable:false,configurable:true}); }catch(_){ fc.__imtbIdx=idx; } return idx; }
    /* the FULL, untruncated source feature (NAME match, preferring one that contains the click) — the click
       event only ever hands back a tile-clipped copy, so we look the original up in the cached FeatureCollection. */
    function featureAt(nm,lngLat){ try{ const fc=_drawnFC(); if(!fc||!fc.features) return null; const low=String(nm||'').toLowerCase().trim(); if(!low) return null;
      const named=fc.features.filter(ff=>String((ff.properties&&(ff.properties.NAME||ff.properties.name))||'').toLowerCase().trim()===low);
      if(!named.length) return null; if(named.length===1||!lngLat||!isFinite(lngLat.lng)) return named[0];
      return named.find(ff=>_contains(ff.geometry,lngLat.lng,lngLat.lat))||named[0]; }catch(_){ return null; } }
    /* (#R128) CShapes gwcode (Gleditsch-Ward) → modern carrier ISO3. EVERY CShapes era feature carries this code
       in properties._gw (csFC, ~31127); it is border- and name-independent, so resolving through it deterministically
       fixes the whole long tail that the modern point-in-polygon fallback got WRONG ("国境線と国家は昔なのに、
       クリック判定は現在の国境になっている…まだ不完全"): a renamed/RESIZED single state whose historical territory
       spilled into today's neighbours (German Empire gw255 → DEU for the WHOLE feature incl. Poznań/Alsace; interwar
       Poland gw290 → POL incl. Lwów) and colonies with a different modern name (French Sudan gw432 → Mali). Only
       SINGLE-successor codes are listed; multi-successor empires (Austria-Hungary 300, Czechoslovakia 315,
       Yugoslavia 345…) and Tibet (711, a _VANISHED identity) are deliberately absent so step 1 / _VANISHED keep
       priority, and the _histHidden guard at the call site defers to an ACTIVE former state (Korea under the Empire
       of Japan). Table generated from data/cshapes.js (252 gwcodes actually used, 1886–2019). */
    const _GW2ISO={
      2:'USA',3:'USA',4:'USA',6:'PRI',20:'CAN',21:'CAN',31:'BHS',40:'CUB',41:'HTI',42:'DOM',51:'JAM',52:'TTO',53:'BRB',70:'MEX',80:'BLZ',90:'GTM',
      91:'HND',92:'SLV',93:'NIC',94:'CRI',95:'PAN',100:'COL',101:'VEN',110:'GUY',115:'SUR',130:'ECU',135:'PER',140:'BRA',145:'BOL',150:'PRY',155:'CHL',160:'ARG',
      165:'URY',200:'GBR',205:'IRL',210:'NLD',211:'BEL',212:'LUX',220:'FRA',225:'CHE',230:'ESP',235:'PRT',255:'DEU',260:'DEU',265:'DEU',290:'POL',291:'POL',305:'AUT',
      310:'HUN',316:'CZE',317:'SVK',325:'ITA',338:'MLT',339:'ALB',340:'SRB',341:'MNE',343:'MKD',344:'HRV',346:'BIH',347:'KOS',349:'SVN',350:'GRC',352:'CYP',355:'BGR',
      359:'MDA',360:'ROU',365:'RUS',366:'EST',367:'LVA',368:'LTU',369:'UKR',370:'BLR',371:'ARM',372:'GEO',373:'AZE',375:'FIN',380:'SWE',385:'NOR',390:'DNK',395:'ISL',
      402:'CPV',404:'GNB',411:'GNQ',420:'GMB',432:'MLI',433:'SEN',434:'BEN',435:'MRT',436:'NER',437:'CIV',438:'GIN',439:'BFA',450:'LBR',451:'SLE',452:'GHA',460:'TGO',
      461:'TGO',462:'GHA',470:'CMR',471:'CMR',475:'NGA',481:'GAB',482:'CAF',483:'TCD',484:'COG',490:'COD',500:'UGA',501:'KEN',510:'TZA',511:'TZA',516:'BDI',517:'RWA',
      520:'SOM',521:'SOM',522:'DJI',530:'ETH',531:'ERI',540:'AGO',541:'MOZ',551:'ZMB',552:'ZWE',553:'MWI',560:'ZAF',561:'ZAF',562:'ZAF',563:'ZAF',564:'ZAF',565:'NAM',
      570:'LSO',571:'BWA',572:'SWZ',580:'MDG',581:'COM',590:'MUS',600:'MAR',602:'MAR',609:'ESH',615:'DZA',616:'TUN',620:'LBY',625:'SDN',626:'SSD',630:'IRN',640:'TUR',
      645:'IRQ',651:'EGY',652:'SYR',660:'LBN',663:'JOR',665:'PSE',666:'ISR',670:'SAU',678:'YEM',680:'YEM',681:'YEM',690:'KWT',692:'BHR',694:'QAT',696:'ARE',698:'OMN',
      700:'AFG',701:'TKM',702:'TJK',703:'KGZ',704:'UZB',705:'KAZ',710:'CHN',712:'MNG',713:'TWN',730:'KOR',731:'PRK',732:'KOR',740:'JPN',750:'IND',760:'BTN',770:'PAK',
      771:'BGD',775:'MMR',780:'LKA',781:'MDV',790:'NPL',800:'THA',811:'KHM',812:'LAO',815:'VNM',816:'VNM',817:'VNM',820:'MYS',821:'MYS',822:'MYS',823:'MYS',824:'MYS',
      830:'SGP',835:'BRN',840:'PHL',850:'IDN',851:'IDN',860:'TLS',900:'AUS',901:'AUS',902:'AUS',903:'AUS',904:'AUS',905:'AUS',906:'AUS',910:'PNG',911:'PNG',912:'PNG',
      920:'NZL',940:'SLB',950:'FJI',3461:'BIH',3462:'BIH',4781:'NGA',4782:'NGA',4783:'NGA',4784:'NGA',5200:'SOM',5518:'ZMB',5519:'ZMB',5612:'BWA',6021:'MAR',6511:'PSE',6631:'PSE',
      6801:'YEM',6812:'YEM',7020:'UZB',7030:'UZB',7351:'RUS',7506:'IND',7708:'PAK',8201:'MYS',8202:'MYS',8203:'MYS',9401:'SLB'
    };
    /* resolve an era polygon (its NAME + the click point) to the app's historical entity → the era display name,
       Wikipedia title and the full geometry. countryStats already carries the era name/wiki (IntMapHistId +
       IntMapHistStates ran on this travel), so this just has to find the right code. */
    function resolveHist(nm,lngLat){ const lg=(typeof HOST.lang!=='undefined')?HOST.lang:'en';
      const out={ name:nm, wiki:String(nm||'').replace(/\s*\([^)]*\)\s*$/,'')||nm, code:null, geometry:null };   /* (#R117) fallback Wikipedia title without the "(France)/(UK)…" possessor suffix — "French Sudan (France)" → "French Sudan" */
      const authority=lngLat&&localCourses?.authoritiesAt(_tOf.get(_drawnFC())).find(a=>a.holds(lngLat.lng,lngLat.lat));
      if(authority) out.governingAuthority=authority.evidence;
      let gwCode=null;   /* (#R128) the era feature's CShapes Gleditsch-Ward code (properties._gw), for deterministic resolution below */
      /* Each record has its own identity — the source name used for Wikipedia and its localized
         display name. Translations enrich that identity; they do not make it authoritative. */
      /* The source name exists independently of the translation index. A missing translation
         must not turn a historical polity into whichever modern country contains the tap.
         Keep the statistical carrier below, but restore source identity for every record. */
      let hbEn=String(nm||''), hbLoc=_eraLocName(nm)||nm;
      try{ const ftr=featureAt(nm,lngLat); if(ftr){ if(ftr.geometry) out.geometry=ftr.geometry; if(ftr.properties&&ftr.properties._gw!=null) gwCode=ftr.properties._gw;
        const i18=ftr.properties&&ftr.properties._i18n; if(i18&&i18.en){ hbEn=i18.en; hbLoc=i18[lg]||i18.en; }
        /* (hist-coverage-expansion) Cliopatria binds each row to the English Wikipedia article for the polity in
           those years — the record's own identity, so it is the article the card opens */
        if(ftr.properties&&ftr.properties._wiki) out.wiki=String(ftr.properties._wiki).replace(/ /g,'_'); } }catch(_){}
      let code=null, empire=false;
      /* 1) empires / former states — the era polygon NAME matches a former-state regex. The historical basemap is
         AUTHORITATIVE about identity, so use the registry's canonical era name + Wikipedia even when the state has
         no Maddison economic data this year and so was never injected into countryStats (e.g. the Ottoman Empire in
         1914 — it is still the Ottoman Empire on the map, not modern Turkey). The faithful lifespan disambiguates
         loose patterns (^russia$/^india$/yugoslav) so they only bind inside the state's own era. */
      /* (#R125) test BOTH the raw era name and the possessor-suffix-stripped one ("India (UK)" → "India") — CShapes
         dependencies carry the "(UK)/(France)/(Japan)…" gloss, which made ^india$-style patterns miss entirely, so a
         click on 1914 British India resolved to NOTHING ("まだ不完全"). */
      const nmBare=String(nm||'').replace(/\s*\([^)]*\)\s*$/,'').trim();
      try{ const HS=window.IntMapHistStates; const when=(IntMapTime&&IntMapTime.when)?IntMapTime.when():null;
        if(HS&&HS.STATES){ for(const S of HS.STATES){ const re=HS.hbRe&&HS.hbRe(S.code); if(!re||!(re.test(nm)||re.test(nmBare))) continue;
          let act=true; try{ if(when){ const t=+when,a=+new Date(S.from+'T00:00:00Z'),b=+new Date(S.to+'T23:59:59Z'); if(isFinite(t)) act=(t>=a&&t<=b); } }catch(_){}
          if(!act) continue;
          empire=true; const nmS=(S.name&&_LTB.arr(S.name))||S.name; if(nmS) out.name=nmS; if(S.wiki) out.wiki=S.wiki;
          if(S.flag) out.flag=S.flag;   /* (#R127) registry flag — shows even for a data-less empire (Ottoman 1914) not yet in countryStats */
          if(countryStats[S.code]&&!countryStats[S.code]._histHidden){ code=S.code; out.code=S.code; }
          break; } } }catch(_){}
      if(!empire){
        /* 2) exact modern name still present (a country that kept its name: France, Turkey, Weimar Germany…) */
        { const low=String(nm||'').toLowerCase().trim(); for(const c in countryStats){ const s=countryStats[c]; if(!s||s._histHidden) continue; if((s.nameEn||'').toLowerCase()===low){ code=c; break; } } }
        /* (#R105) 2b) VANISHED historical entities that sit ON the modern territory of ANOTHER country — the
           point-in-polygon catch-all below would wrongly resolve them to the modern country (Tibet / East Turkestan →
           PRC, "PRCかROC扱いになる"). Keep THEIR OWN identity + Wikipedia (post-annexation years are already merged into
           China by _correctEra, so this only fires while the era polygon still carries the historical name). */
        if(!code){ const vlow=String(nm||'').trim(); for(const V of _VANISHED){ if(V.re.test(vlow)){ out.name=_LTB.arr(V.nm); out.wiki=V.wiki; if(V.flag) out.flag=V.flag; out.code=null; return out; } } }   /* (#R128) pass the vanished-state flag to the click popup */
        /* (#R128) 2.4) DETERMINISTIC gwcode → modern carrier. The era feature's own CShapes _gw is authoritative and
           border/name-independent, so it resolves the entire renamed/RESIZED/colonial long tail WITHOUT depending on
           the modern point-in-polygon fallback (step 3) that grabbed whatever present-day country sat under the cursor
           (German Empire's Poznań → modern Poland). Runs after the exact-name (2) and _VANISHED (2b) checks so those
           keep priority, and BEFORE BEC (2.5) / PIP (3). The _histHidden guard defers to an ACTIVE former state so a
           successor absorbed by an empire this year (Korea under the Empire of Japan) still routes through step 3b. */
        if(!code && gwCode!=null){ const gc=_GW2ISO[gwCode]; if(gc&&countryStats[gc]&&!countryStats[gc]._histHidden) code=gc; }
        /* (#R127) 2.5) RENAMED single-countries (IntMapHistId): the era polygon keeps the BASE name ("Germany",
           "Persia", "Siam", "Dutch East Indies", "Kingdom of Italy"…) while countryStats[code] was renamed to the
           era identity — so the exact-name match (2) misses and the MODERN point-in-polygon (3) below wrongly hands
           the click to whatever present-day country sits under the cursor (the German Empire's Poznań / Alsace →
           modern Poland / France; the reported "国境線と国家は昔なのに、クリック判定は現在の国境になっている" bug).
           The historical basemap already knows the entity — resolve the base era name straight to its modern carrier
           code. This ALSO survives the identity-load race (countryStats['DEU'] always exists, only its label is
           renamed later). Empires / multi-successor former states are handled by (1) above; this is single-country
           renames only, so it never over-claims a colony's separate modern successors. */
        if(!code){ const be=String(nmBare||'').toLowerCase().trim();
          const BEC={ 'germany':'DEU','german empire':'DEU','german reich':'DEU','nazi germany':'DEU','weimar republic':'DEU','prussia':'DEU','kingdom of prussia':'DEU',
            'china':'CHN','qing':'CHN','qing empire':'CHN','qing dynasty':'CHN','republic of china':'CHN','great qing':'CHN',
            'italy':'ITA','kingdom of italy':'ITA',
            'iran':'IRN','persia':'IRN','imperial state of iran':'IRN',
            'thailand':'THA','siam':'THA','kingdom of siam':'THA',
            'indonesia':'IDN','dutch east indies':'IDN','netherlands east indies':'IDN',
            'japan':'JPN','empire of japan':'JPN',
            'spain':'ESP','spanish state':'ESP',
            'portugal':'PRT',
            'brazil':'BRA','empire of brazil':'BRA',
            'egypt':'EGY','kingdom of egypt':'EGY',
            'hungary':'HUN','kingdom of hungary':'HUN',
            'france':'FRA','french third republic':'FRA','vichy france':'FRA','french state':'FRA',
            'united kingdom':'GBR','great britain':'GBR','britain':'GBR' };
          const bc=BEC[be]; if(bc&&countryStats[bc]&&!countryStats[bc]._histHidden){ code=bc; } }
        /* 3) point-in-polygon over the MODERN polygons — the robust catch-all that survives aourednik name variance
              (e.g. "Kingfom of Italy" typo, "Italy"→our "Kingdom of Italy") by using WHERE the click landed */
        if(!code&&lngLat&&isFinite(lngLat.lng)){ try{ const g=window.countryGeo; if(g&&g.features){ let best=null,bestA=Infinity,bestHid=null,bestHidA=Infinity; for(const f of g.features){ const cd=String(f.id!=null?f.id:(f.properties&&f.properties.__code)); const s=countryStats[cd]; if(!s||!f.geometry) continue; if(_contains(f.geometry,lngLat.lng,lngLat.lat)){ const a=_bboxArea(f.geometry); if(s._histHidden){ if(a<bestHidA){ bestHidA=a; bestHid=cd; } } else if(a<bestA){ bestA=a; best=cd; } } } if(best) code=best;
          /* (#R125) the modern country here is HIDDEN because an ACTIVE former state absorbs it this year (India
             1914 → British Raj, Korea 1914 → Empire of Japan). Resolve to THAT state — its aggregate series is the
             comparable data for this territory — instead of returning nothing. */
          else if(bestHid){ try{ const HS=window.IntMapHistStates, when2=(IntMapTime&&IntMapTime.when)?IntMapTime.when():null;
            if(HS&&HS.STATES){ for(const S of HS.STATES){ const su=(when2&&HS.succAt)?HS.succAt(S,when2):(S.succ||[]);   /* (#R425) …and it must have held it THEN */
              if(!su.length||su.indexOf(bestHid)<0) continue;
              let act=true; try{ if(when2){ const t=+when2,a2=+new Date(S.from+'T00:00:00Z'),b2=+new Date(S.to+'T23:59:59Z'); if(isFinite(t)) act=(t>=a2&&t<=b2); } }catch(_){}
              if(!act||!countryStats[S.code]||countryStats[S.code]._histHidden) continue;
              code=S.code; break; } } }catch(_){} } } }catch(_){} }
        if(code){ const s=countryStats[code]; if(s){ out.code=code; const nm2=(s.name&&_LTB.arr(s.name))||s.nameEn; if(nm2) out.name=nm2; if(s.wiki) out.wiki=s.wiki; } }
        /* (#R116) ERA-SPECIFIC Wikipedia for SAME-NAME countries ("国名に変化がない国は特に、その時代の国の
           Wikipediaに飛ばしてもらえない"): a country that kept its label (France, China, Italy…) resolved to the
           MODERN article. When the clock is in a curated era range, link that era's own article instead (the
           displayed name stays the map's era name; former states with their own registry entry never reach here). */
        try{ const y=(IntMapTime&&!IntMapTime.isLive())?IntMapTime.year():null;
          if(code&&y!=null&&isFinite(y)){ const spans=_ERA_WIKI[code]; if(spans){ for(const sp of spans){ if(y>=sp[0]&&y<=sp[1]){ out.wiki=sp[2]; break; } } } } }catch(_){}
        /* The historical record's own identity outranks its statistical carrier's. Everything above
           resolves a polygon to a MODERN country so the statistics have somewhere to come from, and then
           overwrites name and Wikipedia with that country's. For 1886-2019 that is usually right — the
           polygon really is «Germany». For this window it is usually wrong: measured before the fix, a
           click on the Kingdom of the Two Sicilies in 1860 answered «Italy» with the article for the
           Kingdom of Sardinia, and the Papal States answered the same. The carrier is still used for the
           numbers (`code` is untouched); the NAME and the ARTICLE go back to the polity that was clicked.
           ⚠ Only when the two really are different states — a record whose English name IS the carrier's
           keeps the carrier's LOCALIZED name, which is the better label. ⚠ And the carrier's flag is
           dropped with it: the Two Sicilies did not fly the Italian tricolour. This applies to
           untranslated snapshots and CShapes names as well as translated OHM records. */
        try{ if(hbEn&&hbLoc){ const s=code&&countryStats[code];
          const same=s&&String(s.nameEn||'').toLowerCase().trim()===hbEn.toLowerCase().trim();
          if(!same){ out.name=hbLoc; out.wiki=hbEn.replace(/\s*\([^)]*\)\s*$/,'').trim().replace(/\s+/g,'_'); out.flag=null; out._own=1; } } }catch(_){}
      }
      /* (#R127) surface the entity's flag (the era flag IntMapHistId/HistStates put on countryStats[code], e.g. the
         German Empire's flag on DEU, Siam's on THA) so the click popup can show it — the historical click path only
         passed name+wiki before, so historical flags never appeared on the map ("国旗…まだ詰められる箇所が大量にある"). */
      try{ if(!out.flag&&!out._own&&out.code&&countryStats[out.code]&&countryStats[out.code].flag) out.flag=countryStats[out.code].flag; }catch(_){}   /* ⚠ (#R518) `_own` = the identity came from the OpenHistoricalMap record, not from the carrier — the carrier's flag is the wrong flag for it */
      return out; }
    /* (#R116) curated era→article table (the time machine's whole window; en.wikipedia titles). Ranges are the
       state-form's lifespan; anything outside every range keeps the modern article. Kept to well-established,
       uncontroversial titles.
       ⚠ (#R349) THE LOWER BOUNDS USED TO BE THE WINDOW, NOT THE HISTORY. Every span below opened at 1900
       because that is where the clock stopped — so `1900` meant «as early as anyone can ask», not «this is
       when the state began». Moving the floor to 1850 turned each of those into a claim that was newly
       reachable and newly wrong: 1875 France resolved to the Third Republic five years before it existed
       only because nothing was asked before 1900. Each bound below is now the polity's OWN start date (or
       1850 where it began earlier), and the eras that ran between 1850 and 1900 are spans of their own.
       ⚠⚠ (#R380) THAT SWEEP REACHED 36 OF THE 51 ROWS, AND THE CHECK THAT NAMED IT ONLY ASKED ABOUT 20.
       `tests/history-era-borders-checks.test.mjs #R349 ④` is called «no era span still opens at 1900 just because the window used to» and
       it was green while FIFTEEN still did — because it spot-checks a hand-written list of codes instead of
       reading the table. Measured on the shipped bundle: 1875 British Guiana, Dutch Surinam, the Gambia,
       Sierra Leone, Mauritius, the Maldives, Fiji, Cape Verde, Portuguese Guinea, Spanish Guinea, Portuguese
       Timor, the Solomons, Kuwait and Laos ALL answered with their MODERN country article — a colony of
       1875 linking to a country founded a century later. Each bound below is now that polity's own start
       (British Guiana 1831, the Gambia 1821, Sierra Leone 1808, Mauritius 1810, the Maldive sultanate 1153,
       Cape Verde 1462, Portuguese Guinea 1588, Spanish Guinea 1778, Portuguese Timor 1702 → all clamped to
       the clock's own floor 1850; Fiji 1874, the Solomons 1893, Laos 1893, Kuwait 1899 → their real years,
       every one read off the article the row links to), and ④ now reads the TABLE. */
    const _ERA_WIKI={
      FRA:[[1850,1852,'French_Second_Republic'],[1852,1870,'Second_French_Empire'],[1870,1940,'French_Third_Republic'],[1940,1944,'Vichy_France'],[1944,1946,'Provisional_Government_of_the_French_Republic'],[1946,1958,'French_Fourth_Republic']],
      DEU:[[1850,1866,'German_Confederation'],[1867,1871,'North_German_Confederation'],[1871,1918,'German_Empire'],[1919,1933,'Weimar_Republic'],[1933,1945,'Nazi_Germany'],[1945,1949,'Allied-occupied_Germany'],[1949,1990,'West_Germany']],
      CHN:[[1850,1911,'Qing_dynasty'],[1912,1949,'Republic_of_China_(1912%E2%80%931949)']],
      JPN:[[1850,1868,'Tokugawa_shogunate'],[1868,1947,'Empire_of_Japan']],
      RUS:[[1850,1917,'Russian_Empire'],[1917,1922,'Russian_Soviet_Federative_Socialist_Republic'],[1922,1991,'Soviet_Union']],
      ITA:[[1850,1861,'Kingdom_of_Sardinia'],[1861,1946,'Kingdom_of_Italy']],
      GBR:[[1850,1922,'United_Kingdom_of_Great_Britain_and_Ireland']],
      TUR:[[1850,1922,'Ottoman_Empire']],
      ESP:[[1850,1868,'Reign_of_Isabella_II'],[1868,1873,'Sexenio_Democr%C3%A1tico'],[1873,1874,'First_Spanish_Republic'],[1874,1931,'Restoration_(Spain)'],[1931,1939,'Second_Spanish_Republic'],[1939,1975,'Francoist_Spain']],
      PRT:[[1850,1910,'Kingdom_of_Portugal'],[1910,1926,'First_Portuguese_Republic'],[1933,1974,'Estado_Novo_(Portugal)']],
      AUT:[[1850,1867,'Austrian_Empire'],[1867,1918,'Austria-Hungary'],[1919,1938,'First_Austrian_Republic'],[1945,1955,'Allied-occupied_Austria']],
      HUN:[[1850,1867,'Austrian_Empire'],[1867,1918,'Austria-Hungary'],[1920,1946,'Kingdom_of_Hungary_(1920%E2%80%931946)'],[1949,1989,'Hungarian_People%27s_Republic']],
      POL:[[1918,1939,'Second_Polish_Republic'],[1947,1989,'Polish_People%27s_Republic']],
      GRC:[[1850,1924,'Kingdom_of_Greece'],[1935,1973,'Kingdom_of_Greece']],
      ROU:[[1859,1881,'United_Principalities_of_Moldavia_and_Wallachia'],[1881,1947,'Kingdom_of_Romania'],[1947,1989,'Socialist_Republic_of_Romania']],
      BGR:[[1878,1908,'Principality_of_Bulgaria'],[1908,1946,'Kingdom_of_Bulgaria'],[1946,1990,'People%27s_Republic_of_Bulgaria']],
      SRB:[[1850,1882,'Principality_of_Serbia'],[1882,1918,'Kingdom_of_Serbia']],
      IRN:[[1850,1925,'Qajar_Iran'],[1925,1979,'Pahlavi_Iran']],
      THA:[[1850,1932,'Rattanakosin_Kingdom_(1782%E2%80%931932)']],
      EGY:[[1850,1867,'Ottoman_Egypt'],[1867,1914,'Khedivate_of_Egypt'],[1914,1922,'Sultanate_of_Egypt'],[1922,1953,'Kingdom_of_Egypt'],[1958,1971,'United_Arab_Republic']],
      ETH:[[1850,1974,'Ethiopian_Empire'],[1974,1987,'Derg']],
      IND:[[1850,1858,'Company_rule_in_India'],[1858,1947,'British_Raj'],[1947,1950,'Dominion_of_India']],
      KOR:[[1850,1897,'Joseon'],[1897,1910,'Korean_Empire'],[1910,1945,'Korea_under_Japanese_rule']],
      PRK:[[1910,1945,'Korea_under_Japanese_rule']],
      VNM:[[1850,1883,'Nguyen_dynasty'],[1883,1945,'French_Indochina'],[1954,1976,'North_Vietnam']],
      BRA:[[1850,1889,'Empire_of_Brazil'],[1889,1930,'First_Brazilian_Republic'],[1937,1946,'Estado_Novo_(Brazil)']],
      MEX:[[1864,1867,'Second_Mexican_Empire'],[1876,1911,'Porfiriato']],
      CZE:[[1918,1992,'Czechoslovakia']],
      SVK:[[1939,1945,'Slovak_Republic_(1939%E2%80%931945)']],
      IRL:[[1922,1937,'Irish_Free_State']],
      ISR:[[1920,1948,'Mandatory_Palestine']],
      SAU:[[1850,1891,'Second_Saudi_State'],[1902,1932,'Emirate_of_Nejd_and_Hasa']],
      IRQ:[[1921,1932,'Mandatory_Iraq'],[1932,1958,'Kingdom_of_Iraq']],
      SYR:[[1923,1946,'Mandate_for_Syria_and_the_Lebanon']],
      LBY:[[1850,1911,'Ottoman_Tripolitania'],[1911,1943,'Italian_Libya'],[1951,1969,'Kingdom_of_Libya']],
      IDN:[[1850,1949,'Dutch_East_Indies']],
      PHL:[[1850,1898,'Captaincy_General_of_the_Philippines'],[1902,1935,'Insular_Government_of_the_Philippine_Islands'],[1935,1946,'Commonwealth_of_the_Philippines']],
      COD:[[1885,1908,'Congo_Free_State'],[1908,1960,'Belgian_Congo'],[1971,1997,'Zaire']],
      ZAF:[[1910,1961,'Union_of_South_Africa']],
      ZWE:[[1923,1965,'Southern_Rhodesia'],[1965,1979,'Rhodesia']],
      LKA:[[1850,1948,'British_Ceylon'],[1948,1972,'Dominion_of_Ceylon']],
      MMR:[[1850,1885,'Konbaung_dynasty'],[1885,1948,'British_rule_in_Burma']],
      TWN:[[1850,1895,'Taiwan_under_Qing_rule'],[1895,1945,'Taiwan_under_Japanese_rule']],
      /* (#R127) colonial-era + former-state articles for entities that previously linked to the MODERN article (or
         showed no Wikipedia button at all) — "Wikipedia…まだ詰められる箇所が大量にある". A colony resolves to its
         modern successor code via the point-in-polygon fallback, so the era-Wikipedia override picks these by year.
         Titles are established en.wikipedia articles; the popup existence-probes each, so a miss just hides the button. */
      DZA:[[1850,1962,'French_Algeria']],
      MAR:[[1912,1956,'French_protectorate_in_Morocco']],
      TUN:[[1850,1881,'Beylik_of_Tunis'],[1881,1956,'French_protectorate_of_Tunisia']],
      SEN:[[1895,1960,'French_West_Africa']],
      MLI:[[1890,1960,'French_Sudan']],
      CIV:[[1895,1960,'French_West_Africa']],
      /* ⚠ (#R380) NER's 1900 is NOT the old window bound — the Third Military Territory of Niger was
         created in 1900 and there was no «Niger» to name before it, so this row is on ④'s allow-list with
         that reason rather than being pulled down to 1850 with the others. */
      NER:[[1900,1960,'French_West_Africa']],
      GIN:[[1895,1958,'French_West_Africa']],
      BFA:[[1919,1960,'French_Upper_Volta']],
      BEN:[[1894,1960,'French_Dahomey']],
      TCD:[[1910,1960,'French_Equatorial_Africa']],
      GAB:[[1910,1960,'French_Equatorial_Africa']],
      COG:[[1910,1960,'French_Equatorial_Africa']],
      CAF:[[1910,1958,'Ubangi-Shari']],
      MDG:[[1850,1897,'Kingdom_of_Madagascar'],[1897,1958,'French_Madagascar']],
      CMR:[[1884,1916,'Kamerun'],[1916,1960,'French_Cameroon']],
      KEN:[[1895,1920,'East_Africa_Protectorate'],[1920,1963,'Colony_of_Kenya']],
      NGA:[[1914,1960,'Colonial_Nigeria']],
      GHA:[[1874,1957,'Gold_Coast_(British_colony)']],
      SDN:[[1885,1899,'Mahdist_State'],[1899,1956,'Anglo-Egyptian_Sudan']],
      TZA:[[1885,1919,'German_East_Africa'],[1919,1961,'Tanganyika_(territory)']],
      AGO:[[1850,1975,'Portuguese_Angola']],
      MOZ:[[1850,1975,'Portuguese_Mozambique']],
      NAM:[[1884,1915,'German_South_West_Africa'],[1915,1990,'South_West_Africa']],
      UKR:[[1919,1991,'Ukrainian_Soviet_Socialist_Republic']],
      BLR:[[1919,1991,'Byelorussian_Soviet_Socialist_Republic']],
      KAZ:[[1936,1991,'Kazakh_Soviet_Socialist_Republic']],
      UZB:[[1924,1991,'Uzbek_Soviet_Socialist_Republic']],
      GEO:[[1921,1991,'Georgian_Soviet_Socialist_Republic']],
      FIN:[[1850,1917,'Grand_Duchy_of_Finland']],
      LBN:[[1920,1943,'Greater_Lebanon']],
      JOR:[[1921,1946,'Emirate_of_Transjordan']],
      PAK:[[1947,1956,'Dominion_of_Pakistan']],
      BGD:[[1947,1971,'East_Pakistan']],
      MYS:[[1850,1946,'British_Malaya']],
      LAO:[[1893,1953,'French_protectorate_of_Laos'],[1953,1975,'Kingdom_of_Laos']],
      KHM:[[1863,1953,'French_protectorate_of_Cambodia'],[1970,1975,'Khmer_Republic'],[1975,1979,'Democratic_Kampuchea'],[1979,1989,'People%27s_Republic_of_Kampuchea']],
      OMN:[[1850,1970,'Muscat_and_Oman']],
      ARE:[[1850,1971,'Trucial_States']],
      MNG:[[1850,1911,'Outer_Mongolia'],[1911,1924,'Bogd_Khanate_of_Mongolia'],[1924,1992,'Mongolian_People%27s_Republic']],
      CUB:[[1850,1898,'Captaincy_General_of_Cuba'],[1902,1959,'Republic_of_Cuba_(1902%E2%80%931959)']],
      /* (#R128) further era→article coverage — the remaining Soviet republics (only 5 of 15 were covered before, so a
         click on Soviet-era Armenia/Latvia/… linked the modern article) plus Afghanistan/Yemen/Eritrea/Palestine. */
      ARM:[[1920,1991,'Armenian_Soviet_Socialist_Republic']],
      AZE:[[1920,1991,'Azerbaijan_Soviet_Socialist_Republic']],
      LVA:[[1940,1991,'Latvian_Soviet_Socialist_Republic']],
      LTU:[[1940,1991,'Lithuanian_Soviet_Socialist_Republic']],
      EST:[[1940,1991,'Estonian_Soviet_Socialist_Republic']],
      MDA:[[1940,1991,'Moldavian_Soviet_Socialist_Republic']],
      TKM:[[1925,1991,'Turkmen_Soviet_Socialist_Republic']],
      KGZ:[[1936,1991,'Kirghiz_Soviet_Socialist_Republic']],
      TJK:[[1929,1991,'Tajik_Soviet_Socialist_Republic']],
      AFG:[[1850,1926,'Emirate_of_Afghanistan'],[1926,1973,'Kingdom_of_Afghanistan']],
      YEM:[[1918,1962,'Mutawakkilite_Kingdom_of_Yemen']],
      ERI:[[1890,1947,'Italian_Eritrea']],
      PSE:[[1920,1948,'Mandatory_Palestine']],
      /* (#R129) more monarchy/former-state articles that previously fell back to the modern country page (all
         existence-verified against en.wikipedia). */
      ALB:[[1925,1928,'Albanian_Republic_(1925%E2%80%931928)'],[1928,1939,'Albanian_Kingdom_(1928%E2%80%931939)'],[1946,1991,'People%27s_Socialist_Republic_of_Albania']],
      ISL:[[1918,1944,'Kingdom_of_Iceland']],
      MNE:[[1852,1910,'Principality_of_Montenegro'],[1910,1918,'Kingdom_of_Montenegro']],
      NPL:[[1850,2008,'Kingdom_of_Nepal']],
      NOR:[[1850,1905,'Union_between_Sweden_and_Norway']],
      /* (#R132) further era→article coverage for entities that still linked to their MODERN page: the WWII Independent
         State of Croatia, and colonial-era names for countries whose 1900-independence span had a distinct predecessor
         state. All established en.wikipedia titles; the popup existence-probes each, so any miss simply hides the button. */
      HRV:[[1941,1945,'Independent_State_of_Croatia']],
      SGP:[[1850,1946,'Straits_Settlements'],[1946,1963,'Colony_of_Singapore']],
      BLZ:[[1862,1981,'British_Honduras']],
      GUY:[[1850,1966,'British_Guiana']],
      SUR:[[1850,1975,'Surinam_(Dutch_colony)']],
      ZMB:[[1911,1964,'Northern_Rhodesia']],
      MWI:[[1907,1964,'Nyasaland']],
      BWA:[[1885,1966,'Bechuanaland_Protectorate']],
      LSO:[[1884,1966,'Basutoland']],
      SWZ:[[1903,1968,'Swaziland_(protectorate)']],
      UGA:[[1894,1962,'Uganda_Protectorate']],
      /* (#R136) further colonial-era → article coverage for colonies/protectorates that still linked to their MODERN
         country page ("Wikipedia…まだ詰められる箇所が大量にある"). All titles existence-verified against en.wikipedia
         (redirects resolved); ranges end at each territory's independence so the modern article returns afterwards. */
      GMB:[[1850,1965,'Gambia_Colony_and_Protectorate']],
      SLE:[[1850,1961,'Sierra_Leone_Colony_and_Protectorate']],
      MUS:[[1850,1968,'British_Mauritius']],
      MDV:[[1850,1965,'Sultanate_of_the_Maldive_Islands']],
      FJI:[[1874,1970,'Colony_of_Fiji']],
      CPV:[[1850,1975,'Portuguese_Cape_Verde']],
      GNB:[[1850,1974,'Portuguese_Guinea']],
      GNQ:[[1850,1968,'Spanish_Guinea']],
      TLS:[[1850,1975,'Portuguese_Timor']],
      SLB:[[1893,1978,'British_Solomon_Islands']],
      PNG:[[1949,1975,'Territory_of_Papua_and_New_Guinea']],
      KWT:[[1899,1961,'Emirate_of_Kuwait']]
    };
    /* (#R136) code → the era feature(s) that RESOLVE to that code, computed by running the SAME resolver the click
       picker uses (resolveHist: former-state identity → the feature's own CShapes _gw → base-name) over every era
       polygon, cached per FeatureCollection. This is what makes the Compare highlight paint EXACTLY what a click would
       detect. The majority-vote-over-the-MODERN-outline fallback below could disagree: 1925 Poland is detected as POL
       (its era feature's _gw=290), but a vote over MODERN Poland's outline — whose western third was Weimar Germany
       that year — tallied the German polygon and painted Germany ("1920sのポーランドをクリックしてもポーランド判定な
       もののドイツハイライトになる"). */
    function _eraCodeIndex(fc){ if(fc.__imtbCodeIdx) return fc.__imtbCodeIdx; const m=new Map();
      try{ for(const ff of fc.features){ try{ if(!ff.geometry) continue; const nm=(ff.properties&&(ff.properties.NAME||ff.properties.name))||'';
        const pts=_interiorPts(ff.geometry,1); const p=pts&&pts[0]; const R=resolveHist(nm, p?{lng:p[0],lat:p[1]}:null); const cd=R&&R.code;
        if(cd){ if(!m.has(cd)) m.set(cd,[]); m.get(cd).push(ff); } }catch(_){} } }catch(_){}
      try{ Object.defineProperty(fc,'__imtbCodeIdx',{value:m,enumerable:false,configurable:true}); }catch(_){ fc.__imtbCodeIdx=m; }
      return m; }
    /* merge several era features (a code can span more than one CShapes polygon) into one MultiPolygon geometry. */
    function _unionGeom(feats){ if(!feats||!feats.length) return null; if(feats.length===1) return feats[0].geometry;
      const polys=[]; for(const f of feats){ const g=f.geometry; if(!g) continue; if(g.type==='Polygon') polys.push(g.coordinates); else if(g.type==='MultiPolygon'){ for(const p of g.coordinates) polys.push(p); } }
      return polys.length?{type:'MultiPolygon',coordinates:polys}:(feats[0].geometry||null); }
    /* fraction of bbox B (the modern country) that bbox A (the era feature) covers — used to tell an era feature that
       IS the country that year (interwar Poland ≈ modern Poland) from a mere fragment sitting inside it. */
    function _bbCoverFrac(a,b){ try{ if(!a||!b) return 0; const ix=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0])); const iy=Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1])); const barea=(b[2]-b[0])*(b[3]-b[1]); return barea>0?(ix*iy)/barea:0; }catch(_){ return 0; } }
    /* era polygon for a compared country CODE — a former state via its NAME regex, else the era feature(s) that RESOLVE
       to this code (identical to the click picker), else — only as a last resort — the era polygon that contains an
       interior point of the country's modern shape (so a renamed / border-shifted country paints its THAT-YEAR extent,
       e.g. the German Empire's 1910 borders instead of modern Germany's). */
    function geomForCode(code){ try{ const fc=_drawnFC(); if(!fc||!fc.features) return null;
      const HS=window.IntMapHistStates; const re=HS&&HS.hbRe&&HS.hbRe(code); if(re){ const g=geomFor(re); if(g) return g; }
      const g=window.countryGeo; if(!g||!g.features) return null;
      const cf=g.features.find(f=>String(f.id!=null?f.id:(f.properties&&f.properties.__code))===String(code)); if(!cf||!cf.geometry) return null;
      const cfbb=_bbox(cf.geometry);
      /* (#R136) authoritative: the era feature(s) whose OWN identity resolves to this code — matches detection exactly.
         Use it only when it actually COVERS the country; a country that was ABSORBED that year keeps only a fragment
         feature (e.g. RUS in 1925 → just the Karafuto sliver, since mainland Russia is the Soviet Union), which would
         paint a misleading speck — those fall through to the modern-shape vote, which paints the enclosing extent. */
      try{ const cm=_eraCodeIndex(fc); const hit=cm.get(String(code)); if(hit&&hit.length){ const gg=_unionGeom(hit);
        if(gg){ const gb=_bbox(gg); if(!cfbb||!gb||_bbCoverFrac(gb,cfbb)>=0.3) return gg; } } }catch(_){}
      const samples=_interiorPts(cf.geometry,16); if(!samples.length) return null;
      /* majority vote: the era feature containing the MOST interior samples of this modern country (smallest
         bbox wins ties, so an enclosing empire never out-votes the actual country). bbox pre-filter keeps it cheap. */
      const idx=_fcIdx(fc); const tally=new Map();
      for(const pt of samples){ let best=null,bestA=Infinity; for(const e of idx){ const bb=e.bb; if(!bb||pt[0]<bb[0]||pt[0]>bb[2]||pt[1]<bb[1]||pt[1]>bb[3]) continue; if(e.area<bestA&&_contains(e.ff.geometry,pt[0],pt[1])){ bestA=e.area; best=e.ff; } } if(best) tally.set(best,(tally.get(best)||0)+1); }
      let win=null,wc=0; tally.forEach((c,ff)=>{ if(c>wc){ wc=c; win=ff; } });
      return win?win.geometry:null; }catch(_){ return null; } }
    /* ===== (#R421) WALK THE REAL TRANSITION DATES ==============================================
       「実際の国境変更日にスナップ」. The year slider stays the coarse control; these let the reader
       step onto the exact days the world changed, which is the only way the dense stretches are
       reachable at all — no amount of drag precision lands on 1920-10-28 in a 176-year slider.
       Async because the answer lives in the CShapes bundle, which is warmed only once the reader
       heads for the past (`warm` above) and may not be parsed yet; every one of these resolves to `null` rather than throwing if it never loads. */
    /* ⚠ (#R695) THIS HAD TWO YEAR-ZERO TRAPS IN ONE LINE, and both only fire once the list reaches
       below year 1 — which is what this round does by putting the era years in it.
         · `Math.floor(k/100)%100` on a NEGATIVE key gives a negative month (−1229989899 → −99).
           The remainder has to be taken against the year that was actually floored.
         · `new Date(y,…)` maps a year under 100 to 1900+y — #R602 paid for that four times in one
           round. The rule has ONE owner (js/hist-scale.js `utcAt`) and this reads it. */
    const _kToDate=k=>{ const y=Math.floor(k/10000), r=k-y*10000, m=Math.floor(r/100), d=r%100;
      try{ const HS=window.IntMapHistScale; if(HS&&HS.utcAt) return HS.utcAt(y,m-1,d,12); }catch(_){}
      const t=new Date(0); t.setUTCFullYear(y,m-1,d); t.setUTCHours(12,0,0,0); return t; };
    const _kOf=w=>{ const d=(w instanceof Date&&!isNaN(w.getTime()))?w:new Date(); return _ymd(d.getFullYear(),d.getMonth()+1,d.getDate()); };
    /* ⚠ (#R518) BOTH RECORDS, ONE LIST. The stepper is how the dense stretches are reached at all, and
       until this round its list stopped at 1886-01-01 — so inside #R518's window «next border change» had
       nothing to answer with and the stepper was dead for the whole era the clock could reach. The two
       bundles are asked together and their boundary lists merged; either may fail to load without
       taking the other's dates with it. */
    /* ⚠⚠⚠ (#R695) …AND BELOW 1689 THERE WERE NO DATES AT ALL, SO THE ONLY WAY TO REACH THE NEXT
       WORLD WAS TO DRAG. #R518's note above is exactly right about why the stepper exists — 「the
       only way the dense stretches are reachable at all」 — and the stretch it did not reach is the
       one where dragging is worst: below 1689 the slider is LOGARITHMIC over 124,688 years
       (js/hist-scale.js), so the 54 sheets between 123000 BC and 2010 sit inside a few pixels each.
       A reader in 500 AD had no way to ask for the next moment the map actually changes.
       ⚠ THE ERA YEARS ARE NOT CHANGE DATES AND ARE NOT PRETENDED TO BE. A snapshot states the year
       it depicts, not the day a border moved, so each contributes ONE key — 1 January of its own
       year — and the panel goes on printing the date of whatever is drawn. Calling it 「the day the
       world changed」 for a sheet would be the invention CONSTITUTION「偽物・ハリボテ禁止」 forbids;
       calling it 「the next moment this record can show you」 is what it is.
       ⚠ AND IT COSTS NOTHING WHERE IT IS NOT WANTED. The 10.6 MB bundle is only consulted when it
       is ALREADY THERE — opened by this module (js/hist-bundles.js), or published on `window` by a
       harness that evaluates the file itself. That is exactly when the map is drawing from it, so the stepper at 1950 does not
       pull a bundle to answer about 500 AD, and no path here can start a download. */
    async function _allBounds(){ const out=[];
      /* the two day-dated records the stepper has always opened for itself (OpenHistoricalMap 1689–1885, CShapes) */
      try{ await hbLoad(); }catch(_){}
      try{ await Promise.all([csLoad(),loadContinuity()]); }catch(_){}
      /* (border-stepper-every-record) every record that is open — the two above, and Cliopatria, OpenHistoricalMap on
         CShapes' days and the coast pieces when the map has drawn from them — asked only of what is already open */
      for(const {keys} of _EDGES.values()) for(const k of keys) out.push(k);
      try{ const e=_erD||window.__HISTERAS||null; if(e) for(const y of erYears(e)) if(y<HB_MIN) out.push(_ymd(y,1,1)); }catch(_){}
      try{ if(_rsD) for(const y of rsYears(_rsD)) out.push(_ymd(y,1,1)); }catch(_){}
      return [...new Set(out)].sort((a,b)=>a-b); }
    /* ⚠ (hist-coverage-expansion) A CHANGE DATE IS ONLY AS PRECISE AS THE RECORD THAT STATES IT. CShapes and
       OpenHistoricalMap state days; Cliopatria states years and the sheets state the year they depict, and
       both are keyed to 1 January only so they sort among the days. A reader that prints a change prints
       `'year'` ones as the year — 1 January is not a date anyone stated. A Cliopatria edge that the builder
       split on an OpenHistoricalMap day IS that day, and is found among OHM's own edges. */
    function changePrecision(when){ try{ const t=_kOf(when);
      const said=p=>{ for(const e of _EDGES.values()) if(e.precision===p&&e.keys.indexOf(t)>=0) return true; return false; };
      if(said('day')) return 'day';
      if(said('month')) return 'month';
      if(said('year')) return 'year';
      const y=Math.floor(t/10000); return (y<CS_MIN&&(_erD||_rsD))?'year':'day'; }catch(_){ return 'day'; } }
    async function changeAfter(when){ try{ const t=_kOf(when), b=await _allBounds();
      for(const k of b) if(k>t) return _kToDate(k); return null; }catch(_){ return null; } }
    async function changeBefore(when){ try{ const t=_kOf(when), b=await _allBounds();
      for(let i=b.length-1;i>=0;i--) if(b[i]<t) return _kToDate(b[i]); return null; }catch(_){ return null; } }
    /* the day the CURRENTLY DRAWN world came into being — what the panel prints under the stepper */
    async function changeAt(when){ try{
      const w=(when instanceof Date&&!isNaN(when.getTime()))?when:null; if(!w) return null;
      const y=w.getFullYear();   /* (#R695) LOCAL, like `_kOf` two lines up — one clock per function; mixing UTC and local here would shift a day at the year boundary */
      /* (hist-coverage-expansion) the composed world began on the latest of the edges its three layers stand on */
      if(y<CS_MIN&&_clD&&_rsD){ const t=_ymd(y,w.getMonth()+1,w.getDate()); let best=null;
        /* (border-stepper-every-record) the latest edge at or before `t` of every open record (_EDGES): Cliopatria, OHM
           1689–1885 and the coast pieces, which the stepper now stops at — so the panel names the world it stopped on.
           MEASURED: stepped to 151, the panel still read «Jan 1, 127» (a Cliopatria edge), the world before the step. */
        for(const {keys} of _EDGES.values()){ const e=_lastAtOrBefore(keys,t); if(e!=null&&(best==null||e>best)) best=e; }
        const pk=_rsD.snaps?pickSheet(y,_rsD.snaps,CS_MIN):null, ny=pk?pk.y:null; if(ny!=null){ const k=_ymd(ny,1,1); if(k<=t&&(best==null||k>best)) best=k; }
        return best==null?null:_kToDate(best); }
      if(y>=HB_MIN&&y<=HB_MAX){ const h=await hbLoad(); if(!h) return null;
        return _kToDate(hbEpoch(h,y,w.getMonth()+1,w.getDate())); }
      /* ⚠⚠⚠ (#R698) THIS ASKED `shownY`, AND `shownY` IS A PROMISE'S OUTPUT. #R695 wrote it as
         «the sheet the map is actually on — never a computed guess», which sounds like the safe
         choice and is the opposite: `go()` assigns `shownY` only AFTER `await fetchFC(ny)`, while
         the panel's `syncBorderStep` is an ordinary clock subscriber that runs immediately. So the
         label named the PREVIOUS sheet — measured in production 2026-09-11: standing on 3000 BC it
         read the sheet for 1500, standing on 1500 it read the one before that, and it never caught
         up because nothing re-runs it when the fetch lands. #R673's shape: reading mutable state
         that a promise has not written yet.
         ⇒ ASK THE FUNCTION `go()` ASKS. `nearest()` is pure and is the same call with the same
         list, so this is not a second opinion about which sheet is shown — it is the same one,
         available now. (The day-exact branches above already work this way: `hbEpoch`/`csEpoch`
         answer from the record and the date, never from what has been drawn.) */
      if(y<HB_MIN){ const e=_erD||window.__HISTERAS||null; if(!e) return null; const ny=nearest(y,erYears(e));   /* (#R698) same availability rule as `_allBounds`: opened here, or published on window by a harness */
        return (ny==null||ny>=HB_MIN)?null:_kToDate(_ymd(ny,1,1)); }
      if(y<CS_MIN||y>CS_MAX) return null;
      const d=await csLoad(); if(!d) return null;
      /* (hist-coverage-expansion) a Cliopatria edge under CShapes changes the composed world too */
      const t=_ymd(y,w.getMonth()+1,w.getDate()), ce=csEpoch(d,y,w.getMonth()+1,w.getDate()), le=(_clD&&_clBnd)?_epochIn(_clBnd,t):ce;
      /* (hist-colonial-era-borders) …and so does an OpenHistoricalMap edge on the ground CShapes leaves */
      const oe=(_olD&&_olBnd)?_epochIn(_olBnd,t):ce;
      await readArchival(archival.at(t));
      const ae=[..._EDGES].filter(([id])=>id.startsWith(ARCHIVAL_TERRITORY+':'))
        .map(([,edge])=>_lastAtOrBefore(edge.keys,t)??ce);
      return _kToDate(Math.max(ce,le<=t?le:ce,oe<=t?oe:ce,...ae)); }catch(_){ return null; } }
    async function changeDates(){ try{ return (await _allBounds()).map(_kToDate); }catch(_){ return []; } }
    /* ⚠ (#R695) THE FLOOR OF THE STEPPER IS NOT A NUMBER THIS FILE OWNS. It is the oldest year any
       record here can put on the screen, and #R682 recorded that this function was still naming
       1850 long after the clock reached 123000 BC. It reads the deepest subsystem's own floor
       (js/hist-scale.js `FLOOR`, which a gate compares against the shipped era bundle) and falls
       back to the day-exact floor when hist-scale has not evaluated — the same shape js/chronos.js
       `ymin` uses, and for the same reason. */
    function _stepMin(){ try{ const HS=window.IntMapHistScale; if(HS&&typeof HS.FLOOR==='number') return HS.FLOOR; }catch(_){} return HB_MIN; }

    /* ══ ⚠⚠⚠ (#R682) WHAT THIS LAYER IS DRAWING, SAID ON THE MAP AND NOT ONLY ON A SOURCE PAGE ══
       #R679 lowered the clock to 123000 BC and bundled the seventeen pre-common-era sheets, and its
       own comment in js/hist-scale.js already wrote down what was still missing: «the era layer says
       WHICH it is showing rather than letting a drawn line borrow the authority of a border». Until
       this round it did not. The only place that said so was the source page — a reader who opens
       123000 BC sees Homo heidelbergensis and Neanderthal inside closed outlines with no statement
       anywhere on the map that these are not polities. CONSTITUTION「偽物・ハリボテ禁止」.
       ⚠ THE SENTENCE IS COUNTED OFF THE COLLECTION THAT IS ON THE SOURCE, never spelled out — the
       same rule js/time-admin1.js `note()` carries for the derived 令制国 (#R669). A literal «141»
       or «6,892» would be a fact about the whole bundle printed at one instant; `shownFC` is the
       thing the map is drawing, so the sentence and the lines cannot disagree, and it stays true if
       upstream republishes a sheet with different contents.
       ⚠ AND IT SPEAKS ONLY FOR THE SNAPSHOT TIER. `shownY` is a NUMBER only for the aourednik
       snapshots; the day-exact tiers key it as 'cs…' / 'hb…' strings. That is the whole test — no
       second flag to fall out of step with which tier answered.
       ⚠ NOTHING IS INVENTED FOR A SHAPE UPSTREAM DOES NOT CLASSIFY. `TYPE` is upstream's own free
       text and is reported verbatim and counted; there is no table here that declares Neanderthal a
       species or Saba a kingdom (.agents/rules/no-ad-hoc-hardcoding.md). Measured across the bundle:
       141 features carry one, in nine sheets only, and world_bc123000 carries none at all — so the
       «none» half of this sentence is the half the deepest reader actually gets.
       ⚠ The neighbouring sheets are read out of the record too (`erYears`), which is how the reader
       learns there is nothing between 10000 BC and 123000 BC without that gap being typed here. */
    function coverage(){ try{
      /* (hist-coverage-expansion) a COMPOSED collection is keyed 'cp:…'; its sheet layer is the features the
         builder kept of the sheet (`_rec:'sheet'`), and those are what the sheet's sentence counts */
      const comp=(typeof shownY==='string')&&shownY.indexOf('cp:')===0;
      if(!active||(typeof shownY!=='number'&&!comp)||!shownFC||!shownFC.features) return {active:false,era:false};
      const feats=comp?shownFC.features.filter(f=>(f.properties||{})._rec==='sheet'):shownFC.features;
      const sy=comp?shownSheet:shownY;
      let named=0,blank=0,unconfirmed=0; const ty=new Map(), wh=new Map();
      for(const f of feats){ const p=f.properties||{};
        /* (hist-era-span-fidelity) a name THIS map withheld is not a shape upstream left unnamed — the
           sentence below says «upstream leaves unnamed», so the two are counted apart */
        if(p.NAME||p.name) named++; else if(p._sheetNameUnavailable) unconfirmed++; else if(p._wName){ if(!wh.has(p._wName)) wh.set(p._wName,Object.assign({name:String(p._wName),side:p._wSide,year:+p._wYear},p._wSide==='gap'?{year2:+p._wYear2}:{})); } else blank++;
        /* ⚠ upstream spells the same field both ways across its own files (48 `TYPE` / 93 `type`,
           measured in scripts/build-hist-eras.mjs). The bundle folds them to one; the remote
           fallback hands them over as upstream wrote them, so both are read here. */
        const t=p.TYPE||p.type; if(t) ty.set(String(t),(ty.get(String(t))||0)+1); }
      const ys=(comp?rsYears(_rsD):erYears(_erD))||[], i=ys.indexOf(sy);
      return { active:true, era:sy!=null, year:sy, asked:shownYear, feats:feats.length,
               composite:comp?Object.assign({},_made.get(shownFC)||{}):null,
               named, blank, unconfirmed, withheld:[...wh.values()], types:[...ty.entries()].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1)),
               prev:(i>0)?ys[i-1]:null, next:(i>=0&&i<ys.length-1)?ys[i+1]:null };
    }catch(_){ return {active:false,era:false}; } }
    /* the reader's-language year, through the platform — js/hist-scale.js owns the era convention and
       the tag comes from the registry, because a call site gets `zh` wrong (#R679). */
    function _yTag(){ try{ return IntMapLang.htmlTag(HOST.lang)||'en'; }catch(_){ return 'en'; } }
    function _yTxt(y){ try{ return window.IntMapHistScale.yearText(y,_yTag(),HOST.lang==='jp'?'年':null); }catch(_){ return String(y); } }
    /* the nine-language sentence the layer row carries while the snapshot tier is drawing.
       ⚠ THE POSITIONS ARE en, jp, de, ru, es, zh-Hant, zh-Hans, fr, ko — not alphabetical and not
       the language menu's order (js/time-admin1.js:112 records the measurement). */
    function note(){ const c=coverage(); if(!c.era&&!c.composite) return '';
      const head=c.composite?_compNote(c.composite):'';
      if(!c.era) return head;
      const Y=_yTxt(c.year), nb=[c.prev,c.next].filter(y=>y!=null).map(_yTxt).join(' / ');
      const n=String(c.feats), b=String(c.blank);
      const tn=c.types.reduce((s,e)=>s+e[1],0), t=String(tn), lst=c.types.map(e=>e[0]+' ×'+e[1]).join(' · ');
      const reviewed=c.unconfirmed?' '+_LTB.arr(LA(
        'A reviewed outline has no label because its match to the reference sheet could not be confirmed.',
        '参照図との輪郭の一致を確認できないため、史料を照合した領域には名前を表示していない。')):'';
      return head+_sheetNote(c,Y,nb,n,b,tn,t,lst)+_withheldNote(c)+reviewed; }
    /* (hist-coverage-expansion) what a composed world is made of, counted off the collection on the source.
       New text: en + jp (CONSTITUTION §7). */
    function _compNote(m){ const o=+m.ohm||0, c=+m.cs||0, k=String(+m.clio||0), sh=(m.sheet!=null)?_yTxt(m.sheet):null;
      const enP=[], jpP=[];
      if(c){ enP.push('CShapes 2.0 (dated to the day) — '+c+' shapes'); jpP.push('CShapes 2.0（日単位）— '+c+' 件'); }
      if(o){ enP.push('OpenHistoricalMap (dated to the day) — '+o+' shapes'); jpP.push('OpenHistoricalMap（日単位）— '+o+' 件'); }
      enP.push('Cliopatria, Seshat Global History Databank (dated to the year) — '+k+' shapes'); jpP.push('Cliopatria（Seshat Global History Databank・年単位）— '+k+' 件');
      if(sh){ enP.push('historical-basemaps, its '+sh+' sheet — on the ground neither states'); jpP.push('historical-basemaps の '+sh+' の枚——どちらも述べていない土地に'); }
      return _LTB.arr(LA(
        'These borders are composed from several records, each drawn only on ground the ones before it leave unstated at this date: '+enP.join('; ')+'. Where two records disagree, the more precise one is drawn. ',
        'この国境は複数の記録を重ねて描いている。各記録は、この日付に前の記録が述べていない土地にだけ描かれる: '+jpP.join('／')+'。2 つの記録が食い違う土地では、精度の高いほうを描く。')); }
    /* (hist-era-span-fidelity) the names the reader's year withholds, said where the layer says what it
       draws — counted off the collection on the source, like the rest of the row. New text: en + jp
       (CONSTITUTION §7). */
    function _withheldNote(c){ const w=(c&&c.withheld)||[]; if(!w.length) return '';
      const A=_yTxt(c.asked), k=String(w.length);
      /* (histclio-review-gaps) a gap is neither side: the first life ended in `year`, the second began in `year2` */
      const le=w.map(x=>'«'+x.name+'» ('+(x.side==='gap'?'ended '+_yTxt(x.year)+', again from '+_yTxt(x.year2):(x.side==='end'?'ended ':'began ')+_yTxt(x.year))+')').join(', ');
      const lj=w.map(x=>'「'+x.name+'」（'+(x.side==='gap'?_yTxt(x.year)+'に一度終わり、'+_yTxt(x.year2)+'に再興':_yTxt(x.year)+(x.side==='end'?'に終焉':'に成立'))+'）').join('、');
      return ' '+_LTB.arr(LA(
        'In ' + A + ', ' + k + ' of the names on this sheet are not drawn, because the polity each names had already ended or had not yet begun (Wikidata, checked against the historical record): ' + le + '. Their shapes are drawn as upstream drew them, without the name.',
        A + ' には、この枚の名前のうち ' + k + ' 件を描いていない——その名が指す政体が、その年にはもう終わっていたか、まだ始まっていなかったため（Wikidata の日付を史実と照合）: ' + lj + '。形は上流が描いたとおりに、名前を外して描いている。')); }
    function _sheetNote(c,Y,nb,n,b,tn,t,lst){
      return _LTB.arr(LA(
        'What is drawn is upstream’s ' + Y + ' sheet: this record is a series of dated sheets, not a continuous line' + (nb?'; the sheets beside it are ' + nb : '') + '. It holds ' + n + ' shapes, ' + b + ' of which upstream leaves unnamed — those are drawn without a label rather than dropped or given a name here. ' + (tn?('Upstream states the nature of ' + t + ' of them in its own words (' + lst + ') and says nothing about the rest.'):'Upstream states the nature of none of them.') + ' A shape here is not necessarily a state, and nothing upstream does not say is added.',
        'いま描かれているのは上流の ' + Y + ' の枚。この記録は連続した線ではなく年ごとの枚の連なり' + (nb?'で、隣の枚は ' + nb : '') + '。この枚が持つ形は ' + n + ' 件で、うち ' + b + ' 件は上流が名前を与えていない——捨てるのでも名前を付けるのでもなく、ラベル無しで描いている。' + (tn?('上流自身の言葉でその性質を述べているのは ' + t + ' 件（' + lst + '）で、残りについては何も述べていない。'):'上流は、どの形についてもその性質を述べていない。') + 'ここにある形は必ずしも国家ではなく、上流が言っていないことは足していない。',
        'Gezeichnet ist das Blatt der Quelle für ' + Y + ': dieser Bestand ist eine Folge datierter Blätter, keine durchgehende Linie' + (nb?'; die benachbarten Blätter sind ' + nb : '') + '. Es enthält ' + n + ' Formen, ' + b + ' davon lässt die Quelle unbenannt — diese werden ohne Beschriftung gezeichnet, statt sie wegzulassen oder hier zu benennen. ' + (tn?('Bei ' + t + ' davon nennt die Quelle deren Wesen mit eigenen Worten (' + lst + '); zu den übrigen sagt sie nichts.'):'Zu keiner einzigen nennt die Quelle deren Wesen.') + ' Eine Form hier ist nicht zwingend ein Staat, und es wird nichts ergänzt, was die Quelle nicht sagt.',
        'Нарисован лист источника за ' + Y + ': это не непрерывная линия, а ряд датированных листов' + (nb?'; соседние листы — ' + nb : '') + '. На нём ' + n + ' фигур, ' + b + ' из них источник оставляет без названия — они рисуются без подписи, а не отбрасываются и не получают имя здесь. ' + (tn?('Для ' + t + ' из них источник своими словами говорит, что это (' + lst + '), об остальных не говорит ничего.'):'Ни об одной из них источник не говорит, что это.') + ' Фигура здесь не обязательно государство, и ничего сверх сказанного источником не добавлено.',
        'Lo dibujado es la lámina de ' + Y + ' de la fuente: este registro es una serie de láminas fechadas, no una línea continua' + (nb?'; las láminas contiguas son ' + nb : '') + '. Contiene ' + n + ' formas, ' + b + ' de ellas sin nombre en la fuente: se dibujan sin etiqueta en lugar de descartarlas o nombrarlas aquí. ' + (tn?('De ' + t + ' de ellas la fuente dice con sus propias palabras qué son (' + lst + ') y de las demás no dice nada.'):'De ninguna de ellas dice la fuente qué es.') + ' Una forma de aquí no es necesariamente un Estado, y no se añade nada que la fuente no diga.',
        '目前描繪的是上游 ' + Y + ' 的圖幅。這份記錄是一系列有年代的圖幅，而非連續的線' + (nb?'；相鄰的圖幅是 ' + nb : '') + '。此幅共有 ' + n + ' 個形狀，其中 ' + b + ' 個上游未給名稱——這些不捨棄也不在此命名，而是不加標籤地描繪。' + (tn?('上游以自己的措辭說明其性質的有 ' + t + ' 個（' + lst + '），其餘則未作任何說明。'):'上游未對任何一個說明其性質。') + '此處的形狀未必是國家，上游沒有說的也不加上去。',
        '目前描绘的是上游 ' + Y + ' 的图幅。这份记录是一系列有年代的图幅，而非连续的线' + (nb?'；相邻的图幅是 ' + nb : '') + '。此幅共有 ' + n + ' 个形状，其中 ' + b + ' 个上游未给名称——这些不舍弃也不在此命名，而是不加标签地描绘。' + (tn?('上游以自己的措辞说明其性质的有 ' + t + ' 个（' + lst + '），其余则未作任何说明。'):'上游未对任何一个说明其性质。') + '此处的形状未必是国家，上游没有说的也不加上去。',
        'Ce qui est tracé est la planche de ' + Y + ' de la source : ce fonds est une série de planches datées, non une ligne continue' + (nb?' ; les planches voisines sont ' + nb : '') + '. Elle contient ' + n + ' formes, dont ' + b + ' que la source laisse sans nom — celles-ci sont tracées sans étiquette plutôt qu’écartées ou nommées ici. ' + (tn?('Pour ' + t + ' d’entre elles la source dit avec ses propres mots ce qu’elles sont (' + lst + ') et ne dit rien des autres.'):'Pour aucune d’entre elles la source ne dit ce qu’elle est.') + ' Une forme d’ici n’est pas nécessairement un État, et rien que la source ne dise n’est ajouté.',
        '지금 그려진 것은 상류의 ' + Y + ' 도엽입니다. 이 기록은 연속된 선이 아니라 연대별 도엽의 이어짐이며' + (nb?', 이웃한 도엽은 ' + nb + '입니다' : '') + '. 이 도엽이 가진 형태는 ' + n + '개이고, 그중 ' + b + '개는 상류가 이름을 주지 않았습니다 — 버리거나 여기서 이름을 붙이는 대신 라벨 없이 그립니다. ' + (tn?('상류가 자기 말로 그 성질을 밝힌 것은 ' + t + '개(' + lst + ')이며, 나머지에 대해서는 아무 말도 하지 않습니다.'):'상류는 어느 것에 대해서도 그 성질을 밝히지 않습니다.') + ' 여기의 형태가 반드시 국가인 것은 아니며, 상류가 말하지 않은 것은 덧붙이지 않습니다.'
      )); }
    /* (#R682) upstream's own word for what a shape IS, or nothing. Both spellings are read for the
       same reason `coverage()` reads both (upstream uses each in its own files).
       ⚠ Public because it is a real question about the record — the same kind `featureAt` and
       `geomFor` already answer — not an export made so that a test can reach it (#R175 ③). */
    function typeNote(f){ try{
      const p=(f&&f.properties)||{}, t=String(p.TYPE||p.type||'').trim();
      /* (coast-snap-gaps) a piece of data/hist-coast-snap.js — the record's coast matched to the real coastline. It says
         which record's line it extends and whose coast it is, and names no author for the piece itself; en + jp
         (CONSTITUTION §7). What the parent row's own note says follows it. */
      if(p._coastSnap){ const rest=typeNote({properties:Object.assign({},p,{_coastSnap:0})});
        /* (coast-snap-detail) whose coast it is, as the bundle states it for the parent's record */
        const osm=p._coastSrc==='osm', cEn=osm?'OpenStreetMap, © OpenStreetMap contributors, ODbL':'Natural Earth 1:10m', cJp=osm?'OpenStreetMap、© OpenStreetMap contributors、ODbL':'Natural Earth 1:10m';
        return _LTB.arr(LA('The record draws this polity only up to its own copy of the coast here. The land between that line and the real coastline ('+cEn+') touches no other polity, so it is drawn under the same polity: the record’s coast is matched to the real coastline. No record draws this strip itself.',
                           '記録はここでこの政体を自身の海岸線の写しまでしか描いていない。その線と本物の海岸線（'+cJp+'）のあいだの陸はほかのどの政体にも接していないため、同じ政体として描いている——記録の海岸を本物の海岸線に合わせた。この細い陸地そのものを描いた記録はない。'))+(rest?' · '+rest:''); }
      const bp=Number(p.BORDERPRECISION!=null?p.BORDERPRECISION:p.borderprecision);
      const precision=bp===1?_LTB.arr(LA('Source boundary precision: approximate','出典の境界精度分類: 概略',
        'Grenzgenauigkeit laut Quelle: ungefähr','Точность границ по источнику: приблизительная',
        'Precisión de los límites según la fuente: aproximada','來源的邊界精度分類：概略','来源的边界精度分类：概略',
        'Précision des frontières selon la source : approximative','출처의 경계 정밀도 분류: 대략적')):
        bp===2?_LTB.arr(LA('Source boundary precision: moderately precise','出典の境界精度分類: 中程度の精度',
          'Grenzgenauigkeit laut Quelle: mäßig genau','Точность границ по источнику: умеренная',
          'Precisión de los límites según la fuente: moderada','來源的邊界精度分類：中等精度','来源的边界精度分类：中等精度',
          'Précision des frontières selon la source : moyenne','출처의 경계 정밀도 분류: 중간 수준')):
        bp===3?_LTB.arr(LA('Source boundary precision: determined by international law','出典の境界精度分類: 国際法で定められた境界',
          'Grenzgenauigkeit laut Quelle: völkerrechtlich festgelegt','Точность границ по источнику: определены международным правом',
          'Precisión de los límites según la fuente: determinados por el derecho internacional','來源的邊界精度分類：由國際法界定','来源的边界精度分类：由国际法界定',
          'Précision des frontières selon la source : définies par le droit international','출처의 경계 정밀도 분류: 국제법으로 정해진 경계')):'';
      /* (cshapes-review-findings) a reviewed finding changed what this outline draws (scripts/cshapes/review.json) — the
         card says what was changed and on which treaty, beside anything else it says */
      const rn=String(p._csNoteEn||'').trim();
      if(rn) return _LTB.arr(LA(rn,String(p._csNoteJp||'').trim()||rn))+(precision?' · '+precision:'');
      /* (sudan-mahdist-1886) the outline is carried back: review.json `ground` (scripts/build-hist-clio.mjs) */
      if(p._heldShape!=null&&isFinite(+p._heldShape)&&isFinite(+p._heldFrom)){
        const hs=_yTxt(+p._heldFrom), hy=_yTxt(+p._heldShape), ov=String(p._heldOver||'').trim();
        /* (clio-year-page-findings) between two of the polity's own rows (review.json `ground` with `e`) — en + jp (CONSTITUTION §7) */
        if(p._heldTo!=null&&isFinite(+p._heldTo)){ const he=_yTxt(+p._heldTo);
          return _LTB.arr(LA('The historical record places this ground under this polity from '+hs+' to '+he+(ov?', the years Cliopatria draws «'+ov+'» on it':'')+'; Cliopatria’s outline of the polity of '+hy+' is drawn here for those years. The boundary in those years is not stated by any record.',
                             '史実は '+hs+' から '+he+' までこの土地をこの政体のものとする'+(ov?'（Cliopatria はその間この土地に「'+ov+'」を描いている）':'')+'。そのため Cliopatria の '+hy+' のこの政体の輪郭を、その間に描いている。その間の境界はどの記録も述べていない。'))+(precision?' · '+precision:'')+(t?' · '+t:''); }
        return _LTB.arr(LA('The historical record places this polity here from '+hs+'. Cliopatria’s first outline of it is of '+hy+(ov?' and draws «'+ov+'» on this ground until then':'')+', so that outline is drawn back to '+hs+'; the boundary before '+hy+' is not stated by any record.',
                           '史実はこの政体がここを '+hs+' から治めていたとする。Cliopatria の最初の輪郭は '+hy+' のもので'+(ov?'、それまでこの土地には「'+ov+'」を描いている':'')+'。そのためその輪郭を '+hs+' まで遡らせて描いている。'+hy+' より前の境界はどの記録も述べていない。'))+(precision?' · '+precision:'')+(t?' · '+t:''); }
      if(!t) return precision;
      return _LTB.arr(LA(
        'Upstream’s own word for this: ' + t, '上流自身の言葉での分類: ' + t,
        'Bezeichnung der Quelle hierfür: ' + t, 'Слово источника об этом: ' + t,
        'Palabra de la fuente para esto: ' + t, '上游對此的用語：' + t, '上游对此的用语：' + t,
        'Le mot de la source pour ceci : ' + t, '이에 대한 상류의 표현: ' + t
      ))+(precision?' · '+precision:'');
    }catch(_){ return ''; } }
    /* ══ ⚠⚠⚠ (#R707) WHAT CAN BE SAID ABOUT A SHAPE UPSTREAM DID NOT NAME ══════════════════════
       The same question `typeNote` answers, asked of the half of the record that has no name to
       hang an answer on — and it is the bigger half where a reader is most likely to be looking:
       in world_bc123000 the unnamed geometry covers 18,345 deg² against the named 3,210 (measured
       on data/hist-eras.js).
       ⚠ THE HEADING STATES THE ABSENCE; IT DOES NOT FILL IT. Upstream gave this shape no name, so
       neither does IntMap — CONSTITUTION「偽物・ハリボテ禁止」. Everything under the heading is
       upstream's own: `typeNote` (its `TYPE` verbatim, and its `BORDERPRECISION` classification)
       and the two relations it may state about a shape, `SUBJECTO` and `PARTOF`. Both spellings
       are read for the reason `coverage()` reads both — the bundle folds them to upper case, the
       remote fallback hands them over as upstream wrote them.
       ⚠ AND «NOTHING WAS SAID» IS SAID, rather than left as an empty card. #R699's shape: a reader
       who gets a blank popup cannot tell «upstream states nothing» from «nothing was asked».
       ⚠ Public for the same reason `typeNote` is — it is a real question about the record, of the
       kind `featureAt` / `geomFor` already answer, not an export made so a test can reach in
       (#R175 ③). The popup below is the only caller in js/, and it owns placement, not wording.
       ⚠ NEW TEXT IS en + jp (CONSTITUTION §7, 2026-09-11; scripts/lang-policy.mjs `authoredLangs`).
       The nine-language tuples already in this file are frozen, not withdrawn, and `typeNote`'s
       nine reach this card unchanged. */
    function blankNote(f){ const p=(f&&f.properties)||{}, lines=[];
      if(p._sheetNameUnavailable) return {
        title:_LTB.arr(LA('Historical label unavailable','歴史上の名前を表示していない領域')),
        lines:[_LTB.arr(LA(
          'The fallback sheet uses the name «'+p._sheetNameUnavailable+'». The outline has no label because its match to the reference sheet could not be confirmed.',
          '代替図では「'+p._sheetNameUnavailable+'」と記されている。参照図との輪郭の一致を確認できないため、この領域には名前を表示していない。'))]
      };
      /* ══ (hist-era-span-fidelity) A SHAPE WHOSE NAME THE READER'S YEAR WITHHOLDS ══════════════════
         Upstream DID name it — so the card must not say «upstream draws this without a name», which
         would be false. It says which name upstream gave, which unit that name is bound to, and the
         bound that both Wikidata states and history agrees with. Nothing is named in its place. */
      const wn=String(p._wName||'').trim();
      if(wn){ const Y=_yTxt(shownYear), B=_yTxt(+p._wYear), q=String(p._wQ||''), lb=String(p._wLabel||'').trim();
        const id=lb?(lb+', '+q):q;
        /* (hist-fidelity-sweep) …or the bound is history's, because Wikidata's start is later than the
           historical record (Elam: the Proto-Elamite period, against Wikidata's Old Elamite 2700 BCE) */
        if(p._wSide==='start'&&p._wBy==='history'){
          const Bc=p._wCirca?_LTB.arr(LA('c. '+B,B+'頃')):B, Wd=(p._wWd!=null&&isFinite(+p._wWd))?_yTxt(+p._wWd):null;
          lines.push(_LTB.arr(LA('The historical record places the beginning of this polity '+(p._wCirca?'at about ':'in ')+B+', so the name is not drawn before that year.'+(Wd?' Wikidata ('+id+') states a later beginning, '+Wd+', which the historical record contradicts; that later year is not used.':'')+' The shape is drawn as upstream drew it.',
                                  '史実はこの政体の成立を '+Bc+' に置く。そのためその年より前はこの名前を描かない。'+(Wd?'Wikidata（'+id+'）はそれより後の '+Wd+' を成立とするが、史実と食い違うため用いていない。':'')+'形は上流が描いたとおりに描いている。')));
          const tn=typeNote(f); if(tn) lines.push(tn);
          return { title:_LTB.arr(LA('Upstream names this shape «'+wn+'», but that polity did not exist in '+Y,
                                     '上流はこの形を「'+wn+'」と呼ぶが、その政体は '+Y+' には存在しない')),
                   lines:lines }; }
        /* (histclio-review-gaps) a Cliopatria name withheld between two lives the historical record places
           under one name — the first ended in B, the second began in B2, and neither existed in between */
        if(p._wSide==='gap'&&p._wBy==='history'){
          const B2=_yTxt(+p._wYear2);
          lines.push(_LTB.arr(LA('The historical record places a break in this polity: it ended in '+B+', and a polity of the same name arose again in '+B2+', so the name is not drawn between those years'+(q?' (Wikidata: '+id+')':'')+'. The shape is drawn as the record drew it.',
                                  '史実はこの政体に断絶を置く——'+B+' に一度終わり、同じ名の政体が '+B2+' に再び興った。そのためその間はこの名前を描かない'+(q?'（Wikidata: '+id+'）':'')+'。形は記録が描いたとおりに描いている。')));
          const tn=typeNote(f); if(tn) lines.push(tn);
          return { title:_LTB.arr(LA('The record names this shape «'+wn+'», but no polity of that name existed in '+Y,
                                     '記録はこの形を「'+wn+'」と呼ぶが、その名の政体は '+Y+' には存在しなかった')),
                   lines:lines }; }
        /* (hist-findings-sweep) a Cliopatria name withheld on ground the historical record places outside that polity
           (review.json `places`) — the reviewed sentence says whose it was; en + jp (CONSTITUTION §7) */
        if(p._wSide==='place'){
          const ne=String(p._wNoteEn||'').trim();
          if(ne) lines.push(_LTB.arr(LA(ne,String(p._wNoteJp||'').trim()||ne)));
          const tn=typeNote(f); if(tn) lines.push(tn);
          return { title:_LTB.arr(LA('The record names this shape «'+wn+'», but this ground was not that polity’s in '+Y,
                                     '記録はこの形を「'+wn+'」と呼ぶが、'+Y+' のこの土地はその政体のものではなかった')),
                   lines:lines }; }
        /* (hist-coverage-expansion) a Cliopatria name withheld after the end the historical record places */
        if(p._wSide==='end'&&p._wBy==='history'){
          const Bc=p._wCirca?_LTB.arr(LA('c. '+B,B+'頃')):B;
          lines.push(_LTB.arr(LA('The historical record places the end of this polity '+(p._wCirca?'at about ':'in ')+B+', so the name is not drawn after that year'+(q?' (Wikidata: '+id+')':'')+'. The shape is drawn as the record drew it.',
                                  '史実はこの政体の終焉を '+Bc+' に置く。そのためその年より後はこの名前を描かない'+(q?'（Wikidata: '+id+'）':'')+'。形は記録が描いたとおりに描いている。')));
          const tn=typeNote(f); if(tn) lines.push(tn);
          return { title:_LTB.arr(LA('The record names this shape «'+wn+'», but that polity no longer existed in '+Y,
                                     '記録はこの形を「'+wn+'」と呼ぶが、その政体は '+Y+' にはもう存在しない')),
                   lines:lines }; }
        lines.push(p._wSide==='start'
          ? _LTB.arr(LA('Wikidata ('+id+') states that this polity began in '+B+', and the historical record agrees, so the name is not drawn before that year. The shape is drawn as upstream drew it.',
                        'Wikidata（'+id+'）はこの政体の成立を '+B+' と述べ、史実もそれと一致する。そのためその年より前はこの名前を描かず、形だけを上流が描いたとおりに描いている。'))
          : _LTB.arr(LA('Wikidata ('+id+') states that this polity ended in '+B+', and the historical record agrees, so the name is not drawn after that year. The shape is drawn as upstream drew it.',
                        'Wikidata（'+id+'）はこの政体の終焉を '+B+' と述べ、史実もそれと一致する。そのためその年より後はこの名前を描かず、形だけを上流が描いたとおりに描いている。')));
        const tn=typeNote(f); if(tn) lines.push(tn);
        return { title:_LTB.arr(LA('Upstream names this shape «'+wn+'», but that polity did not exist in '+Y,
                                   '上流はこの形を「'+wn+'」と呼ぶが、その政体は '+Y+' には存在しない')),
                 lines:lines }; }
      const tn=typeNote(f); if(tn) lines.push(tn);
      const sj=String(p.SUBJECTO||p.subjecto||'').trim();
      if(sj) lines.push(_LTB.arr(LA('Upstream states this is subject to: '+sj,'上流は、これが次に従属すると述べている: '+sj)));
      const pa=String(p.PARTOF||p.partof||'').trim();
      if(pa) lines.push(_LTB.arr(LA('Upstream states this is part of: '+pa,'上流は、これが次の一部だと述べている: '+pa)));
      if(!lines.length) lines.push(_LTB.arr(LA(
        'Upstream states nothing further about this shape — not what it is, and not how precisely its boundary is drawn.',
        '上流はこの形について、これ以上何も述べていない——それが何であるかも、境界がどれだけ正確に引かれているかも。')));
      return { title:_LTB.arr(LA('Upstream draws this shape without giving it a name','この形を、上流は名前を与えずに描いている')),
               lines:lines }; }
    /* the card itself. `plc-popup` is the app's popup skin (js/map-ui.js owns the CSS), so this
       looks like every other popup on the map without a style of its own. */
    function _openBlank(f,lngLat){ try{
      const esc=(s)=>window.IntMapSafe.html(s);   /* the one encoder (js/safe-html.js) */
      const n=blankNote(f);
      const body=n.lines.map(t=>'<div style="font-size:10.5px;color:var(--text-muted);line-height:1.45;margin-top:5px;">'+esc(t)+'</div>').join('');
      const html='<div style="min-width:148px;"><div style="font-weight:700;font-size:13px;color:var(--text-main);padding-right:30px;line-height:1.35;">'+esc(n.title)+'</div>'+body+'</div>';
      _blankClose();
      _blankPop=GE().ui.attach(GE().ui.popup({closeButton:true,closeOnClick:true,maxWidth:'268px',className:'plc-popup'}).setLngLat(lngLat).setHTML(html));
      return !!_blankPop;
    }catch(_){ return false; } }
    /* ══ (border-provenance) WHAT DREW THIS SHAPE — the row, in the record's own fields ═══════════════════════
       The card (js/border-provenance-card.js) owns every word; this hands it the facts the drawn row carries and
       nothing else: which record, which row (the fingerprint the provenance index is keyed by), the row's own
       name, identifiers and dates, its vertices as written, the zoomed detail and reviewed courses that may
       redraw its line, and what `typeNote` / `blankNote` already say about it. A shape with no row (re-composed
       by `_correctEra`, or from the remote fallback copy) is handed over as unattributed — never guessed. */
    function _whenYmd(at){ try{ const w=at===undefined?_provWhen:at; if(w instanceof Date&&!isNaN(w.getTime())) return w.getFullYear()*10000+(w.getMonth()+1)*100+w.getDate(); if(w!=null&&isFinite(+w)) return Math.round(+w)*10000+701; }catch(_){} return null; }
    /* the instant the era layer is drawing, {y, m, d, exact} — the card's date and the extract's (js/border-extract.js) */
    function _provDate(at){ const t=_whenYmd(at); if(t==null) return null; const y=Math.floor(t/10000), r=t-y*10000;   /* a negative year's month and day are what is left above its floor */
      return { y, m:Math.floor(r/100), d:r%100, exact:((at===undefined?_provWhen:at) instanceof Date) }; }
    function _provSide(f,at){ const p=(f&&f.properties)||{}, own=(f&&f.geometry)?_rowOf.get(f.geometry):null;
      /* (coast-snap-gaps) a snap piece is answered as the row it extends (its record, its row, its fingerprint), with the
         snap row named beside it (`coastSnap`) and the note saying the coast is matched to the real coastline */
      const row=(own&&own.rec==='coast-snap'&&own.parent)?own.parent:own;
      const side={ name:String(p.NAME||p.name||''), i18n:p._i18n||null, rec:row?row.rec:(p._rec||null), ids:[], notes:[],
        realm:!!p._realm, of:p._of||p.PARTOF||null, corrected:!!p._corrected, withheld:p._wName?String(p._wName):null };
      try{ if(p._wName||!side.name){ const bn=blankNote(f); side.notes.push(bn.title,...bn.lines); } else { const tn=typeNote(f); if(tn) side.notes.push(tn); } }catch(_){}
      if(row?.archive){
        const {epoch,file}=row.archive, {source,from,to,gw}=epoch;
        return {...side,bundle:file,src:archivalCredit(source),citation:source.citation||source.url,
          archiveSource:source,archivePrecision:epoch.precision,archiveEvidence:epoch.evidence,recordName:side.name,
          start:_kParts(from),end:_kParts(to),endInclusive:false,
          ids:[{kind:'gw',value:gw},...(epoch.qid?[{kind:'wikidata',value:epoch.qid}]:[])],
          geometry:{...decimalsOf(epoch.geometry.coordinates),tolerance:null}};
      }
      if(own&&own.rec==='coast-snap'){ const sr=own.d&&own.d.feats&&own.d.feats[own.i]; side.coastSnap={ file:own.file, i:own.i, src:(own.d&&own.d.src)||null, start:sr?[sr[2],sr[3],sr[4]]:null, end:sr?[sr[5],sr[6],sr[7]]:null, coast:_snCoast(own.d,sr&&sr[9]) }; }
      if(!row){ side.unattributed=true; return side; }
      const d=row.d; side.src=(d&&d.src)||null; side.citation=(d&&d.citation)||null; side.upstream=(d&&d.upstream)||null;
      /* (sales-pro-audiences) the shipped file the row is in — the key the open-data catalogue states the file's terms under (js/border-extract.js) */
      side.bundle=row.file||row.bundle||null;
      if(row.rec==='sheet'||row.rec==='sheet-rest'){
        side.sheet=row.sheet; side.geometry=Object.assign(decimalsOf(row.polys),{tolerance:null});
        if(row.review) side.notes.push(...row.review.sources.map(s=>s.publisher+' · '+s.url));
        return side;
      }
      const r=d&&d.feats&&d.feats[row.i]; if(!r){ side.unattributed=true; return side; }
      side.recordName=(typeof r[0]==='string')?r[0]:((r[0]&&r[0].en)||'');
      side.start=[r[2],r[3],r[4]]; side.end=[r[5],r[6],r[7]]; side.endInclusive=row.rec==='cshapes';
      if(row.rec==='cshapes') side.ids.push({kind:'gw',value:r[1]});
      else if(r[1]&&row.rec!=='clio') side.ids.push({kind:'wikidata',value:r[1]});
      if(row.rec==='clio'){
        const m=r[9]||{}, title=reviewedClioTitle(r);
        if(title){
          side.wiki=title.wiki;
          side.nameReview={ originalWiki:m.w, originalQid:r[1]||null, sources:title.evidence };
        }else if(m.w) side.wiki=m.w;
        const qid=title?.qid||r[1];
        if(qid) side.ids.push({kind:'wikidata',value:qid});
        if(m.wq) side.ids.push({kind:'wikidata-withheld',value:m.wq});
      }
      side.geometry=Object.assign(decimalsOf(r[8].map(poly=>poly.map(ri=>d.rings[ri]))),{tolerance:(d.precision&&d.precision.targetTolerance!=null)?d.precision.targetTolerance:null});
      try{ side.detail=_BC().detailState(d,row.i); }catch(_){}
      try{ const t=at??_tOf.get(_drawnFC()); side.courses=_BC().coursesAt(d,row.i,t!=null?t:_whenYmd()); }catch(_){}
      if(row.file) side.index={ name:row.rec==='clio'?'clio':'ohm', file:row.file, i:row.i, key:rowKey(r) };
      return side; }
    function _liveNow(){ try{ return !!(IntMapTime&&typeof IntMapTime.isLive==='function'&&IntMapTime.isLive()); }catch(_){ return false; } }
    const modernSource='OpenStreetMap contributors · OpenFreeMap';
    function evidenceFor(fc,point,includeArchive=true){
      const x=+point.lng,y=+point.lat;
      const archived=includeArchive&&shapesAt(fc?.features.filter(f=>_archiveOf.has(f.geometry)),point,0)[0];
      if(archived) return archivalEvidence(_archiveOf.get(archived.geometry).epoch);
      const enclaves=_localOf.get(fc)?.applied.find(({c})=>c.holds?.(x,y));
      if(enclaves) return enclaves.proof;
      const region=_prRegion(fc), evidence=region&&region.at&&region.at(x,y);
      const local=region?.mask(x,y,evidence);
      if(local){
        const t=_tOf.get(fc), patch=_localOf.get(fc)?.applied.find(entry=>entry.c===local);
        return {...(patch?.proof||localCourses.evidence(local,t,'approximate')),
          ...(continuity.scope?{scope:continuity.scope}:{})};
      }
      if(evidence?.kind==='continuous'){
        const supply=fc===shownFC?(_prTiles?.fc===fc&&coveredByDetail(_prTiles,region,x,y)?'modern':'era'):'eligible';
        return {...evidence,supply};
      }
      if(evidence?.review) return evidence;
      if(!evidence) return null;
      return region.modernAt(x,y) ? {kind:'modern',source:modernSource} :
        {kind:'era',source:ERA_BORDER_CREDIT};
    }
    function boundaryEvidenceIn(result,point){
      if(!result) return null;
      const matches=entry=>entry.holds(point.lng,point.lat);
      const line=result.modern ? (result.reviewedInteriors?.find(matches)?.evidence||
        result.regionalVariation?.find(matches)?.evidence||
        {kind:'modern',source:modernSource,temporalCoverage:'undated-modern-preview'}) : evidenceFor(result.fc,point);
      const authority=result.governingAreas?.find(matches)?.evidence;
      if(!authority&&!result.regionalMissing?.length) return line;
      return {...line,...(authority&&{governingAuthority:authority}),
        ...(result.regionalMissing?.length&&{missing:result.regionalMissing})};
    }
    async function boundaryEvidenceAt(when,point,options){
      if(!point||!Number.isFinite(point.lng)||!Number.isFinite(point.lat)) return null;
      return boundaryEvidenceIn(await collectionAt(when,{...options,interiorPoints:[[point.lng,point.lat]]}),point);
    }
    async function boundaryQueryAt(point,rDeg,when,sources){
      const result=await collectionAt(when,{sources,interiorPoints:[[point.lng,point.lat]]});
      if(!result) return null;
      const date=_provDate(when), t=_whenYmd(when);
      return {
        date,
        sides:shapesAt(result.fc?.features,point,rDeg).map(f=>_provSide(f,t)),
        continuity:boundaryEvidenceIn(result,point)
      };
    }
    function tileBorderFacts(props){
      const p=props||{};
      return {adm0_l:p.adm0_l||null,adm0_r:p.adm0_r||null,
        disputed:p.disputed===1||p.disputed===true||p.disputed==='1',claimed_by:p.claimed_by||null};
    }
    registerReader({ id:'era-borders', family:'country', queryAt:boundaryQueryAt,
      layers:()=>active?['imtb-line','imtb-now-line']:[],
      lineFacts:(features,point)=>{
        if(!point) return null;
        const f=features.find(f=>f.layer?.id==='imtb-now-line');
        const e=evidenceFor(_drawnFC(),point,false);
        if(f) return {supply:'modern',source:modernSource,props:tileBorderFacts(f.properties),continuity:e?.kind==='continuous'?{...e,supply:'modern'}:e};
        const line=features.find(f=>f.layer?.id==='imtb-line');
        if(line&&isArchivalStroke(line)){
          const archived=_drawnFC()?.features.find(p=>p.properties?._gw===line.properties._gw&&_archiveOf.has(p.geometry));
          if(archived) return {supply:'era',continuity:archivalEvidence(_archiveOf.get(archived.geometry).epoch)};
        }
        const precision=+(line?.properties?.BORDERPRECISION??line?.properties?.borderprecision);
        const course=line?.properties?.course;
        const survey=line?.properties?.frontierSurvey;
        if(survey) return {supply:'era',continuity:{kind:'era',precision:'surveyed',source:line.properties.frontierAuthority,survey}};
        const frontierWay=+line?.properties?.frontierWay;
        if(Number.isSafeInteger(frontierWay)&&frontierWay>0) return {supply:'era',continuity:{
          kind:'era',source:e?.source||ERA_BORDER_CREDIT,review:{
            title:'OpenHistoricalMap',url:'https://www.openhistoricalmap.org/way/'+frontierWay,
          }}};
        const proof=course&&(e?.review?.id===course?e:
          _localOf.get(_drawnFC())?.applied.find(({c})=>c.id===course)?.proof);
        if(proof) return {supply:'era',continuity:{...proof,precision:line.properties.precision||proof.precision}};
        return {supply:'era',continuity:{kind:'era',source:e?.source||ERA_BORDER_CREDIT,
          ...(e?.review?{review:e.review}:{}), ...(e?.scope?{scope:e.scope}:{}),
          ...(precision===1||e?.precision==='approximate'?{precision:'approximate'}:{})}};
      },
      sidesAt:(lngLat,rDeg)=>{ const fc=active?_drawnFC():null; if(!fc||!fc.features) return []; return shapesAt(fc.features,lngLat,rDeg).map(_provSide); },
      date:()=>_provDate() });
    /* …and TODAY'S line, the one this file hands the map back to at Now (`borders-only-line`, js/app-body.js). It has no
       record row behind it — it is the base map's vector tile — so it answers only with what the tile itself states
       (the two sides it names, whether it is marked disputed) and the source's own credit; no date is claimed. */
    registerReader({ id:'today-borders', family:'country', lineOnly:true,
      /* ⚠ NOT WHILE THE MAP IS AT NOW. The user (2026-11-17): a press on a border line opens no card when the reader is
         looking at the present — the card's job is to say which record a line comes from and since when, and today's line
         is the base map's own tile with no dated record behind it. A clock set to a past year that still draws this line
         (no era sheet for it) keeps the card. */
      layers:()=>(active||_liveNow())?[]:['borders-only-line'],
      sidesAt:()=>[],
      lineFacts:(features)=>{ const f=(features||[]).find(x=>x&&x.layer&&x.layer.id==='borders-only-line'); if(!f) return null; const p=f.properties||{};
        return { supply:'modern', source:f.source||null, props:tileBorderFacts(p) }; },
      date:()=>null });
    /* ⚠ THE ROW IS WRITTEN FROM HERE, NOT FROM THE APP SHELL. `window._applyBorders` (js/app-body.js)
       is the visibility commander for this layer, and putting the sentence there would put the
       module's own claim in the shell — the split tests/r530-checks.test.mjs ⑤ measures for the
       admin1 half. `apply()` is the one place a new collection reaches the source, and the language
       change already routes through it (#R107), so the sentence re-localizes with no new listener. */
    function _writeNote(){ try{
      const box=document.getElementById('cb-borders'), lab=(box&&box.closest)?box.closest('label'):null;
      if(!lab) return; const n=note();
      if(n) lab.setAttribute('title',n); else lab.removeAttribute('title');
    }catch(_){} }
    /* ⚠ (#R686) THE HAND-WRITTEN NAME TABLES ARE NOW MEASURABLE. `_eraLocName` consults four of
       them in one order (IntMapHistStates.STATES 19, _VANISHED 8, _ERA_LOC 242, _COLONIZER 26)
       and nothing outside this closure could ask it anything, so «which era names does the table
       already answer?» had no answer — the shape #R575 and #R673 each paid for. It is published
       here so tests/history-era-names-checks.test.mjs (#R686) can hold the bundled table and this one
       apart: a name answered by both would be one judgement in two places (#R536). */
    function showLayers(traveling, bordersOn){
      const L=GE().layers;
      for(const id of _DRAWN_LAYERS){
        if(!L.has(id)) continue;
        const visible=traveling&&(bordersOn||!_STROKE_LAYERS.includes(id));
        L.setLayout(id,'visibility',visible?'visible':'none');
      }
    }
    return { layerIds:_DRAWN_LAYERS.slice(), showLayers, settled:()=>_turnP, frontierStrokesAt, onFrontierStrokes, acceptSharedFrontierCourse, _go:go, _clear:clear, collectionAt, modernAt, boundaryEvidenceAt, current:()=>shownY, active:()=>active, presentCountries, countryNames, coverage, note, typeNote, blankNote, refresh:()=>{ try{ window._applyBorders(); }catch(_){} }, currentFC:()=>_drawnFC(), shapesHolding:(lngLat)=>{ const fc=active?_drawnFC():null; return (fc&&fc.features)?shapesAt(fc.features,lngLat,0):[]; },   /* (exploration-flows) the drawn era shapes holding a point — js/border-provenance.js `shapesAt`, handed out by the layer that draws them so the place card asks the owner of the drawing (js/place-dossier.js `eraPolityAt`). ⚠ Its own name: this object already has `drawnAt` (the instant drawn, for js/map-cite.js), and a second key of that name was overwritten by it. */
      geomFor, geomForCode, resolveHist, featureAt, _nearest:nearest, _pickSheet:(y,sheets)=>{ const p=pickSheet(y,sheets,CS_MIN); return p?p.y:null; }, eraLocName:_eraLocName, histNames:histNames, histNameFor:hnFor, histNameForGloss:hnEraGloss, loadHistNames:hnLoad,
             /* (hist-era-span-fidelity) a sheet as the reader's year draws it, and the reviewed spans it is
                drawn under — a real question about the record («which names does 1600 withhold?»), the same
                kind `histNameFor` answers; scripts/hist-fidelity.mjs gates the map through it */
             eraShown:(fc,year)=>_eraShow(fc,year), loadEraSpans:spLoad,
             /* (hist-fidelity-sweep) the CShapes display name at an instant given the record drawn there, the table
                it reads, and the era names as the label source receives them — scripts/hist-fidelity.mjs asks the
                page which side of every record boundary a coloniser is named on, and what the name layer is handed */
             csName:(nm,gw,y,m,d,row)=>_csName(nm,gw,y,m,d,row), csEra:()=>_CS_ERA, labelFC:(fc,keyOf,asParts)=>_labelFC(fc,keyOf,asParts),
             /* (marketing-engine) the name each outline is labelled with for the year drawn — the same pass `apply`
                runs before the name layers are fed — so scripts/history-pages.mjs states what the map writes,
                not a second reading of the record. Reads only; draws nothing. */
             tagSame:(fc,year)=>tagSame(fc,year),
             changeAfter, changeBefore, changeAt, changeDates, range:()=>({min:_stepMin(),max:CS_MAX}),
             /* (map-layer-system) which record answered — `collectionAt` names its tier, and the record names itself:
                the bundle's own `src` and `built` (the mirror keeps every scalar the bundle states at its top), so the
                year book (js/year-book.js) cites the record in the record's words rather than in a copy of them */
             recordOf:(tier)=>{ try{
               /* (hist-coverage-expansion) a composed world cites each record it was composed of, in its own words */
               if(tier==='composite'){ const ps=[['ohm',_hbD],['clio',_clD],['sheet',_rsD]].filter(x=>x[1]&&x[1].src).map(x=>({ tier:x[0], src:x[1].src, citation:x[1].citation||null }));
                 return ps.length?{ tier, src:ps.map(x=>x.src).join(' + '), built:null, parts:ps }:null; }
               const d=tier==='cshapes'?_csD:tier==='ohm'?_hbD:tier==='snapshot'?(_erD||window.__HISTERAS||null):null; return d?{ tier, src:d.src||null, built:d.built||null }:null; }catch(_){ return null; } },
             changePrecision, compositeAt,
             /* (place-through-time) every record the era layer draws, asked at one point across all of time — js/place-history.js */
             placeRecords,
             /* (sales-pro-audiences) the drawn shapes as a reader can take them away: each shape's own record, row, dates,
                identifiers and outline facts — the same answer the line card gets (`_provSide`) — and the instant drawn.
                js/border-extract.js asks these; it draws nothing and changes nothing. */
             provenanceOf:(f)=>_provSide(f), drawnAt:()=>(active&&_drawnWhen!=null?_provDate(_drawnWhen):null) };   /* (#R518) the range the stepper can walk — both day-exact records, and (#R695) the era sheets below them */
  })();
}
