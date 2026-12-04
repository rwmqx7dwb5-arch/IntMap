// @ts-check
/* ============================================================================
 *  IntMap · CHRONOS — the spacetime kernel   (#R94, named and moved out #R289)
 * ----------------------------------------------------------------------------
 *  「IntMap統一時間機能を、これよりChronosという名称に。」 The one master clock the whole app
 *  runs on. It was declared inside js/app-body.js's DOMContentLoaded closure; naming it is what
 *  made it a subject, and a subject gets its own file (tests/news-module-split-checks.test.mjs (#R168) #8 — the shell's ceiling comes
 *  DOWN, never up, and this round adds to the shell).
 *
 *  ⚠ NOTHING ABOUT IT CHANGED IN THE MOVE. The body below is #R94's, word for word, with two
 *  edits and no others:
 *    · `ymdISO` was a helper in the closure and is four characters of arithmetic — it is declared
 *      here rather than reached for;
 *    · `newsDate` — the recent-archive facet — was ASSIGNED from inside broadcast(). It is a
 *      js/app-body.js closure variable and cannot be assigned from another file, so app-body now
 *      keeps it in lock-step through an ordinary subscriber, registered FIRST, which is the same
 *      guarantee the inline assignment gave: every later subscriber still sees the fresh value.
 *
 *  ⚠ IT IS NOW PUBLISHED AT IMPORT TIME rather than at DOMContentLoaded, which is strictly
 *  earlier than before — no module could have subscribed in between, because every factory is
 *  called from js/app-body.js, which is imported last.
 *
 *  ⚠ THE NAME `window.IntMapTime` DOES NOT CHANGE. 「Chronos」 is what the reader calls it; the
 *  global is what ~30 files call it, and renaming a contract to match a label would be a rename
 *  for its own sake. The panel (js/news-timeline.js) is where the name is spoken.
 * ==========================================================================*/
/* (#R94)'s own note, kept because it is the argument for the design:
 *  INTMAP TIME — the SPACETIME KERNEL. One master clock the whole app runs on.
 *  The time slider, the date/year inputs, Earth Replay and Atlas all WRITE to this
 *  single kernel; every time-aware subsystem (news, the dated NASA rasters, the
 *  Countries statistics, the NATO/EU accession fills, historical borders, the Köppen
 *  climate era and the day/night terminator) SUBSCRIBES to it (IntMapTime.on) and
 *  reconstructs itself for the chosen instant. `newsDate` stays the recent-archive
 *  facet (kept in lock-step) so every existing news/raster reader is untouched; the
 *  kernel adds deep-time reach (back to year 1 — #R604; it was 1850 in #R349 and 1900 before that) for the
 *  subsystems that carry a real
 *  historical series. Single source of truth = _when (a Date, or null = LIVE/now).
 *  When LIVE, every subsystem holds its own independent default; the moment you travel
 *  to a past instant they all sync to it, and returning to "Now" releases them. ====== */
/** (module-graph) the declared contract, stated on the EXPORT: readers import this binding now, so this is where
    the compiler holds the object to types/ (it used to be the typed window.* assignment) */
/* ══ (time-compare-lapse) A CLOCK IS SOMETHING A MAP HAS, NOT SOMETHING THE PAGE IS ══════════════════
   「1914 年 | 今日」 — the comparison window shows another instant beside the main map, and that is
   impossible while the clock is ONE object every reader imports: there was nothing a second map could
   hold. So the body below is a FACTORY, and the main clock is its first product. Nothing about the main
   clock changed — same members, same floor, same broadcast — and `IntMapTime` is still the one ~30
   files import. A second map (js/compare.js) makes its own with `makeClock('compare')` and hands it to
   the same readers the main map uses (js/layer-time-kernel.js `verdict(id, clock)`), which is what makes
   «the layer states this instant» a question about A MAP'S clock rather than about the page's.
   ⚠ THE INTENT IS THE PAGE'S, NOT A CLOCK'S. «The reader is heading into the past» (below) warms the
   history bundles every map draws from, so a second clock set to 1914 fires it exactly as the first does
   — one signal, held at module level, whichever clock moved. */
/** the factory, held for `makeClock` below — assigned inside the master clock's own body, which is where it lives */
/** @type {null | ((name?: string) => import('../types/chronos').Chronos)} */
let _make=null;
/** the master clock — the main map's, and the one every reader that holds no map of its own imports.
    ⚠ STILL ONE IIFE (tests/shell-chronos-clock-checks.test.mjs reads the clock's surface out of it): the factory is
    a function INSIDE it, and the IIFE returns the factory's first product. */
/** @type {import('../types/chronos').Chronos} */
export const IntMapTime=(function(){
/** @param {string} [name] the map this clock belongs to (diagnostics) @returns {import('../types/chronos').Chronos} */
function clock(name){
  /* ⚠⚠⚠ (#R679) `toISOString().slice(0,10)` WAS NOT A DATE ONCE THE FLOOR WENT BELOW YEAR 0.
     ECMA-262 writes a year outside 0…9999 in the expanded form, so an instant in 323 BC comes
     back as `-000322-01-01T00:00:00.000Z` and its first ten characters are `-000322-01` — a
     string with no day in it, broadcast to every subscriber as `e.iso`. Measured on Node 24
     before the fix. Same shape as #R604's `Date.UTC` trap one floor down: a rule that was right
     for every year the clock could reach starts lying the moment the floor moves, silently.
     ⚠ AND THERE WERE TWO COPIES — this one and js/app-body.js's, which is what `HOST.ymdISO`
     hands the news feed and the screenshot filename. The rule now has ONE owner
     (js/hist-scale.js `ymd`) and both read it; the local body is the same four lines, for a
     page on which hist-scale has not evaluated. */
  function ymdISO(d){
    try{ const HS=histScale(); if(HS&&HS.ymd) return HS.ymd(d); }catch(_){}
    const y=d.getUTCFullYear(), p=n=>String(n).padStart(2,'0');
    const ys=(y>=0&&y<=9999)?String(y).padStart(4,'0'):(y<0?'-':'+')+String(Math.abs(y)).padStart(6,'0');
    return ys+'-'+p(d.getUTCMonth()+1)+'-'+p(d.getUTCDate()); }
  /* ⚠ (#R679) THE FLOOR IS NOT A NUMBER THIS FILE OWNS ANY MORE. It is the oldest year the
     deepest subsystem can answer, and that subsystem's own arithmetic file states it with the
     measurement and the expiry beside it (js/hist-scale.js `FLOOR`), where a gate compares it
     against the shipped era bundle. A copy here is what #R604 spent a round undoing. */
  const subs=[]; let _when=null; let _precision=null; let _bcast=false;
  /* ══ (chronos-prefetch) WHAT EACH DRAWER HAS DRAWN, SAID BY THE DRAWER ══════════════════════════
     «The map shows the new instant» is a claim only the module that handed its collection to the map
     can make: an observer that counts features in a source sees an EMPTY source as «not drawn» and a
     source still holding the last instant's collection as «drawn» (memory: an observer that cannot see
     the painted surface reports every success as a failure). So each drawer declares, at the moment it
     has handed the map an instant's data, WHICH instant that was — `drawn(layer, when)` — and the
     clock keeps the last declaration per layer beside the moment it last moved. Nothing decides on
     these; they are read by the latency instrument (scripts/chronos-latency.mjs) and its check. */
  const _drawn=new Map(); let _movedAt=0;
  const _perf=()=>{ try{ return performance.now(); }catch(_){ return Date.now(); } };
  /* ⚠⚠⚠ READ, NOT CAPTURED. `src/main.js:77` imports THIS FILE BEFORE js/hist-scale.js, so a
     `const YMIN = HS.FLOOR` evaluated here reads `undefined` and falls back to 1 — the floor
     would be silently wrong, every deep-time subsystem would be clamped, and nothing would
     throw. Reordering the two imports would fix this one site and leave the shape (the app
     shell's order is load-bearing and tests/layer-boot-graph-checks.test.mjs (#R175) exists because of it); reading the
     value at CALL time removes the ordering question instead of answering it. Every caller of
     `ymin()` runs long after both modules have evaluated. */
  const ymin=()=>{ try{ const v=window.IntMapHistScale&&window.IntMapHistScale.FLOOR;
    if(Number.isFinite(v)) return Math.round(v); }catch(_){} return 1; };
  /* ⚠⚠⚠ (#R604) `new Date(Date.UTC(y,…))` IS NOT A DATE IN YEAR y WHEN y < 100 — IT IS y+1900.
     ECMA-262's Date.UTC applies the two-digit-year rule to its first argument, so Date.UTC(1,0,1)
     is 1901-01-01 and Date.UTC(50,…) is 1950. That silent shift is the whole reason a clock floor
     below 100 is not just a smaller number: every construction of an instant in this kernel has to
     go through `setUTCFullYear`, which does NOT apply the rule. Measured before the fix — asking for
     year 1 landed the map in 1901 and drew 1901's boundaries under the label «1年».
  ⚠ AND IT HAS TWO CALLERS, so the rule lives in js/hist-scale.js (`utcAt`) rather than here: the
     Chronos panel's own floor was still going through `Date.UTC` after this file was fixed, and a
     copy here is exactly what made that invisible. The local body is the fallback for a page on
     which js/hist-scale.js has not evaluated, and it is the same four lines. */
  function atUTC(y,mo,d,h,mi,s){
    try{ const HS=histScale(); if(HS&&HS.utcAt) return HS.utcAt(y,mo,d,h,mi,s); }catch(_){}
    const t=new Date(0); t.setUTCFullYear(y,mo,d); t.setUTCHours(h||0,mi||0,s||0,0); return t; }
  /* ⚠ (#R349, lowered again #R604) THE FLOOR IS THE CLOCK'S, NOT ANY ONE SUBSYSTEM'S.
     「1850年までさかのぼれるように。（1900までと完全に同様に。単に対応年を延長するだけです。）」(#R349)
     「歴史的地方区分の境界線のcoverageがくそ。全時代、全地域で完璧に網羅しろ。」(#R604)
     Every subsystem below reaches as far back as ITS OWN SOURCE reaches and says so where it stops —
     the kernel does not pretend they all stop together, and it never clamps a reader to the shortest
     of them:
       · subdivisions the deepest reach on the map, and the reason the floor moved to 1 (#R604):
                      OpenHistoricalMap's own vector tiles, date-filtered per frame, hold dated
                      admin_level 3-6 units in every century — measured on a 160-tile z5 sweep,
                      936 line segments in force in year 1, 1,195 in 1000, 3,712 in 1500, 8,341 in
                      1900. Older centuries are REGIONALLY thin (year 1 touches 14 of those tiles
                      against 1900's 66) and the layer row says so rather than filling it in.
       · borders      day-exact for the WHOLE reach since #R518: CShapes 2.0 from 1886-01-01 to 2019,
                      OpenHistoricalMap (data/hist-borders.js) from 1689 to 1885 — #R690 widened
                      that band from 1850, and its floor is DERIVED from how much land the record
                      covers rather than chosen. The historical-basemaps snapshots are now only the
                      fallback for both bands, and
                      before 1689 they are the only country answer there is.
       · GDP / pop    Maddison Project 2020, now carried back to 1850 (data/maddison.json — measured, not
                      declared: js/history.js reads the smallest year in the shipped file).
       · climate era  the oldest Köppen period that exists is 1901-1930; earlier years show it and
                      are labelled with the period, so nobody reads 1850 weather off a 1901 raster.
     Lowering this number is therefore the whole of «extend the supported years» for the kernel; what
     each subsystem does with a year it cannot source is that subsystem's own answer. */
  const now=()=>new Date();
  function ev(source){ const w=_when, live=(w==null); const d=live?now():new Date(w);
    return { date: live?null:new Date(w), when:d, iso: ymdISO(d), year:d.getFullYear(), precision:_precision, isLive:live, source:source||'api' }; }
  function broadcast(source){ if(_bcast) return; _bcast=true;
    _movedAt=_perf();
    const e=ev(source);
    /* (#R289) `newsDate` was assigned HERE and it is a js/app-body.js closure variable, which
       another file cannot write. That file keeps it in lock-step through an ordinary subscriber
       registered before any other, so every later subscriber still sees the fresh value —
       which is the only property the inline assignment was providing. */
    subs.forEach(f=>{ try{ f(e); }catch(_){} });
    _bcast=false; return e; }
  const OS={};
  OS.get=()=>_when?new Date(_when):null;         /* the raw instant, or null when live */
  OS.when=()=>_when?new Date(_when):now();       /* always a Date (now when live) */
  /* the instant in epoch ms (now when live). Twelve subsystems wrote `isLive ? Date.now() : when`
     for themselves; this is that question asked of the one clock, so «live» is decided here only. */
  OS.nowMs=()=>(_when?new Date(_when):now()).getTime();
  OS.iso=()=>ymdISO(_when||now());
  OS.year=()=>(_when||now()).getFullYear();
  OS.isLive=()=>_when==null;
  /* «is year y the present year or later?» — the one place that decides a year folds into live. LOCAL calendar year
     (`now().getFullYear()`), like `year()`/`setYear` — a UTC read would disagree with the clock for the hours around
     New Year. Callers ask this instead of writing `y >= new Date().getFullYear()` themselves. */
  OS.isPresentYear=y=>Math.round(+y)>=now().getFullYear();
  try{ Object.defineProperty(OS,'min',{get:ymin,enumerable:true,configurable:true}); }catch(_){ /** @type {{min:number}} */ (OS).min=ymin(); }
  OS.state=()=>ev('query');
  OS.on=function(fn){ if(typeof fn==='function'){ subs.push(fn); return ()=>{ const i=subs.indexOf(fn); if(i>=0) subs.splice(i,1); }; } return ()=>{}; };
  OS.set=function(d,opts){ opts=opts||{};
    let nd=(d instanceof Date)?new Date(d):(d!=null?new Date(d):null);
    if(nd && isNaN(nd.getTime())) return OS;
    if(nd){ const floor=atUTC(ymin(),0,1); if(nd<floor) nd=floor;
      if(!opts.allowFuture){ const n=now(); if(nd.getTime()>n.getTime()) nd=null; } }   /* future → live */
    _when=nd;
    _precision=nd ? (opts.precision === 'year' ? 'year' : 'day') : null;
    /* a past YEAR is the strongest intent there is — Atlas, a share link, a restored session and every
       control in the panel all arrive here, so none of them has to remember to say so separately.
       Future instants (the forecast, the tides) and «earlier this year» are not a journey into the
       past and do not count. */
    if(nd&&!OS.isPresentYear(nd.getFullYear())) OS.intent('clock:'+(opts.source||'api'));
    return broadcast(opts.source), OS; };
  OS.setYear=function(y,opts){ y=Math.round(+y); if(!(y>=ymin())) return OS;
    if(OS.isPresentYear(y)) return OS.setNow(opts);
    return OS.set(atUTC(y,5,15,12,0,0), { ...opts, precision:'year' }); };   /* mid-June noon UTC: neutral season/terminator */
  OS.setDaysAgo=function(days,opts){ days=Math.round(+days||0);
    if(days<=0) return OS.setNow(opts);
    const d=new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-days); return OS.set(d,opts); };
  OS.setNow=function(opts){ _when=null; _precision=null; return broadcast((opts||{}).source), OS; };
  /* the reader's intent to leave the present is the PAGE's (see the note above the factory) — every clock answers it */
  OS.intent=function(source){ pageIntent(source); return OS; };
  OS.intended=()=>pageIntended();
  OS.onIntent=function(fn){ return pageOnIntent(fn); };
  /* (chronos-prefetch) a drawer's receipt: `when` is the instant whose data it has just handed the map (null:
     it drew the present). `drawnState()` → { movedAt, layers: { [layer]: { iso, at } } } in performance.now() ms. */
  OS.drawn=function(layer,when){ if(!layer) return OS; const d=(when==null)?null:new Date(when);
    _drawn.set(String(layer),{ iso:(d&&!isNaN(d.getTime()))?ymdISO(d):null, at:_perf() }); return OS; };
  OS.drawnState=()=>{ const layers={}; _drawn.forEach((v,k)=>{ layers[k]={ iso:v.iso, at:v.at }; }); return { movedAt:_movedAt, layers }; };
  return OS;
}
_make=clock;
return clock('main');
})();
/** a clock for another map (js/compare.js) — the same body as the master clock's, a separate instant
    @param {string} [name] the map it belongs to @returns {import('../types/chronos').Chronos} */
export function makeClock(name){ return /** @type {(name?: string) => import('../types/chronos').Chronos} */ (_make)(name); }
/* (mobile-product) js/hist-scale.js's object — the clock's arithmetic. It is a classic script that publishes itself on
   the page's window (node checks evaluate it as one: tests/helpers/hist-scale.mjs), so it cannot export; the clock,
   which depends on it already, is where its readers import it from — ONE read of the global for the clock, the
   phone's clock and its thumb, instead of one each. A hoisted declaration: the master clock's IIFE above calls it. */
/** @returns {any} */
/* ⚠ `window`, as the clock's own reads always were — a check that hands the clock a window of its own
   (tests/history-chronos-clock-checks.test.mjs) must be the window this answers from, not globalThis */
export function histScale(){ return typeof window!=='undefined'?window.IntMapHistScale:undefined; }
/* ══ (mobile-product) A POSITION ON THE YEAR RAIL → A WRITE ON THE CLOCK — ONE RULE, EVERY RAIL ══════════════════
   The Chronos Year slider and its desktop peek (js/news-timeline.js) and the thumb on the phone's clock
   (js/time-thumb.js) all turn a rail position into a year the same way: js/hist-scale.js `rail.toYear` between the
   clock's floor and this year; the current year or later is the live clock, anything at or above the floor is that
   year. It lived inside the panel's factory; a second rail would have been a second copy of it, so it is here, beside
   the clock it writes. → the year the position stands for (a year ≥ this one is returned as this one). */
/** @param {number} p a rail position, 0 … rail.POS @param {import('../types/chronos').Chronos} [clock] @returns {number} */
export function writeRailPos(p, clock){
  const C=clock||IntMapTime, cur=new Date().getFullYear(), HS=histScale();
  let y=cur; try{ y=HS.rail.toYear(p, C.min, cur); }catch(_){ y=cur; }
  if(y>=cur){ C.setNow({source:'ui'}); return cur; }
  if(y>=C.min) C.setYear(y,{source:'ui'});
  return y; }

/* ══ THE READER'S INTENT TO LEAVE THE PRESENT — one signal, fired once ══════════════════════════
   「歴史機能に触れなくても起動直後に約 55 MB の歴史データを先読みして main thread で parse する」のを
   やめる. Measured 2026-09-29 on a desktop boot: the historical border module warmed data/cshapes.js
   (and, had it failed, data/hist-eras.js) and the historical subdivision module warmed
   data/hist-admin1.js with its three companions, at the map's first idle — for every session, whether
   or not the reader ever touched a year. The byte counts are in dev-notes/2026-09-29-history-prefetch-on-demand.md (they move with every
   rebuild of those files; this note does not copy them).
   The head start those warm-ups bought (#R122: the first journey must not wait on a parse) is kept,
   but it is now bought when the reader shows they are going somewhere: `intent()` is the moment,
   `onIntent(fn)` is who wants to know.
     · WHO FIRES IT: the clock itself, the first time it is set to a past year (above), and the time
       UI — any element that declares `data-time-intent` fires it on the reader's first pointerdown or
       focus inside it (the listener below), which is earlier than the first year change by the
       length of a click. The UI declares; this file does not name any control.
     · WHO LISTENS: whatever has a speculative copy to make. Deciding WHETHER to make it on this
       device and connection is not this file's question (js/mem-budget.js `maySpeculate`).
   ⚠ ONCE, AND LATE SUBSCRIBERS ARE NOT LEFT OUT. A module that subscribes after the intent has
   already fired is called at once — otherwise the order of two imports would decide whether a
   bundle is warmed, which is the shape `ymin()` above exists to avoid. */
let _intent=null; const intentSubs=[];
function pageIntent(source){ if(_intent) return;
  _intent={ source:String(source||'ui'), at:Date.now() };
  const fs=intentSubs.splice(0); fs.forEach(f=>{ try{ f(_intent); }catch(_){} });
  try{ if(typeof document!=='undefined'){ document.removeEventListener('pointerdown',_onIntentEvent,true); document.removeEventListener('focusin',_onIntentEvent,true); } }catch(_){}
}
function pageIntended(){ return _intent?{ source:_intent.source, at:_intent.at }:null; }
function pageOnIntent(fn){ if(typeof fn!=='function') return ()=>{};
  if(_intent){ try{ fn(_intent); }catch(_){} return ()=>{}; }
  intentSubs.push(fn); return ()=>{ const i=intentSubs.indexOf(fn); if(i>=0) intentSubs.splice(i,1); }; }
/** @param {Event} ev */
function _onIntentEvent(ev){ try{ const t=/** @type {any} */ (ev.target);
  if(t&&typeof t.closest==='function'&&t.closest('[data-time-intent]')) pageIntent('ui:'+ev.type); }catch(_){} }
try{ if(typeof document!=='undefined'&&document.addEventListener){
  document.addEventListener('pointerdown',_onIntentEvent,true); document.addEventListener('focusin',_onIntentEvent,true); } }catch(_){}
/* (module-graph) THE COMPAT WINDOW. Every js/ and src/ reader IMPORTS IntMapTime from this file; this one
   publication remains for what cannot import: the browser specs' page.evaluate, the console, and the
   static pages' inline scripts. scripts/global-surface.mjs counts it, and its `reads` register is what
   says no module reads it back off the global. */
globalThis.IntMapTime=IntMapTime;
