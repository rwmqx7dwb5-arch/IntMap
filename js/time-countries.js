/* ============================================================================
 *  IntMap · the Countries tab, as it was in the year on the clock  (#R200)
 * ----------------------------------------------------------------------------
 *  When the master clock travels to a past year, the real World Bank annual figures for THAT year
 *  are fetched and overlaid onto countryStats, so the choropleths, the rows and the open country card
 *  all show the world as it was. Returning to "Now" restores the present exactly.
 *
 *  Lifted verbatim out of js/app-body.js (#R200): 96 of its 97 lines are byte-identical,
 *  and the 1 that are not are all the same rule — #R165's: a closure value js/app-body.js
 *  REASSIGNS at runtime is read through IM_HOST's live accessor (countryDataLoaded → HOST.countryDataLoaded),
 *  never captured when this factory ran. Everything else arrives through CTX under its ORIGINAL name,
 *  which is what lets the body below stay word-for-word what it was.
 *
 *  It is a REAL ES module: nothing registers it on window.IntMapModules, nothing in src/main.js orders
 *  it, and js/app-body.js reaches it only through a static `import`. tests/shell-app-body-modules-checks.test.mjs (#R200) derives
 *  both halves of the hand-off — what this file returns and reads, what the core takes and passes — from
 *  the two files themselves, so neither list can drift into a silent `undefined`.
 * ==========================================================================*/
import { readWorldBank, WB_INDICATORS, applyLatest } from './wb-indicators.js';   /* (country-analysis-unify) the one World Bank read (under the host's clock, stalled-fetch-and-surface-gauge) and the one catalogue */
import { IntMapTime } from './chronos.js';
/* (fetch-deadline-layer) the HDI series is read under a clock */
import { jsonWithin } from './fetch-deadline.js';
import { clockFor } from './proxy-fetch.js';
import * as bus from './bus.js';
import { stampFigure, stampOf, setFigure, figureYear } from './country-figures.js';
import { IntMapTables } from './tables.js';   /* (countries-companies) the year a value is for travels with it */
export function makeTimeCountries(HOST, CTX) {
  const countryStats=CTX.countryStats, loadCountryData=CTX.loadCountryData, renderStats=CTX.renderStats, searchVal=CTX.searchVal;
  /* ============================================================================
   *  (#R94) INTMAP TIME · COUNTRIES — the Countries tab, the country choropleths, the hover read-outs
   *  and the open country card all become YEAR-AWARE. When the master clock travels to a past year the
   *  real World Bank figures for THAT year (GDP, GDP/capita, population, life-expectancy, fertility,
   *  internet use, military spending) are fetched and overlaid onto countryStats, so the whole app shows
   *  the world as it was; returning to "Now" restores the present. Honest by construction: WB annual
   *  series begin in 1960 (deeper past keeps the latest figures with a clear banner), and indicators
   *  WITHOUT an annual series are never relabelled with the wrong year.
   *  (#R270) HDI is NO LONGER one of those: UNDP publishes 1990–2022 and the app now ships it
   *  (data/hdi-series.json). The Democracy Index (EIU) still is — no open series exists.
   *  ========================================================================== */
  window.IntMapTimeCountries=(function(){
    const WB_FLOOR=1960;
    /* field on countryStats ← World Bank indicator (all-countries, one year). scale normalises to the
       units countryStats already uses (gdp & milSpend in US$ billions; the rest raw). */
    /* (country-analysis-unify) the fields are the catalogue's: every indicator in js/wb-indicators.js that names a country-table
       field (`stat`) is read for the year, scaled to the table's unit (`statScale` — GDP and military spending are US$ billions).
       It was a seven-row copy of the same codes here. */
    const FIELDS=WB_INDICATORS.filter(I=>I.stat).map(I=>({ f:I.stat, ind:I.code, scale:I.statScale||1 }));
    /* ══ ⚠⚠⚠ (#R270) HDI DOES HAVE AN ANNUAL SERIES, AND THIS FILE SAID IT DOES NOT ═════════════════
       「年を変えることに意味があるレイヤーは一つ残らずすべて、変えられるようにしろ。」 (re-sent.)

       The header above says «indicators WITHOUT a WB annual series (HDI/UNDP, Democracy Index/EIU)
       are never relabelled with the wrong year», and #R268's audit repeated it as 「年系列そのものが
       無い」. The rule is right; the FACT was wrong for HDI. UNDP's Human Development Report Office
       publishes the complete composite-indices time series 1990 → 2022 — one CSV, one column per
       year — and the app was shipping exactly one of those columns (js/tables.js, the 2022 one).
       data/hdi-series.json is that table, built by scripts/build-hdi.mjs; 193 countries, 33 years.

       ⚠ IT IS NOT A WORLD-BANK INDICATOR, so it is not in FIELDS: there is nothing to fetch per year.
       The whole series is local, which is why travelling in time updates HDI with no network at all —
       PHASE 1 of the two-phase update below, like Maddison.
       ⚠ AND THE RULE ITSELF STILL HOLDS. Outside 1990–2022 the value is NOT carried over: before
       1990 UNDP publishes nothing, so `hdi` is null there and the map shows 「データなし」; after the
       last published year the latest column stands and `hdiYear` says which year that is, so the
       legend never claims a year UNDP has not published. */
    let hdiSeries=null, hdiP=null;
    function loadHDI(){ if(hdiSeries) return Promise.resolve(hdiSeries); if(hdiP) return hdiP;
      const u=(()=>{ try{ return new URL('data/hdi-series.json',document.baseURI).toString(); }catch(_){ return 'data/hdi-series.json'; } })();
      hdiP=jsonWithin(u,clockFor(u),undefined,{idle:true}).then(j=>{ hdiSeries=(j&&j.years&&j.hdi)?j:null; return hdiSeries; })
        .catch(()=>{ hdiP=null; return null; });
      return hdiP; }
    /* the index into `years` this year should read, or -1 when UNDP publishes nothing for it */
    function hdiIndex(year){ if(!hdiSeries) return -1; const ys=hdiSeries.years;
      if(year<ys[0]) return -1;
      if(year>=ys[ys.length-1]) return ys.length-1;
      const i=ys.indexOf(year); return i>=0?i:-1; }
    const yearCache={};        /* year -> { field -> {iso3 -> { v, y }} } — the World Bank's own value and year, unscaled (applyLatest scales) */
    /* (country-figure-year-on-time) the citations of the two other authors a travelled year reads */
    const MADDISON={ source:'Maddison Project Database 2020 (Bolt & van Zanden)', publisher:'Maddison Project' };
    const UNDP_HDI=IntMapTables.STAT_SOURCES.hdi;
    let base=null;             /* present-day snapshot of the overlaid fields (+ density) */
    let curYear=null;          /* the year currently overlaid, or null */
    let seq=0, deb=null;
    /* ⚠⚠⚠ (#R393) THE TABLE GAINS ROWS AFTER THE OVERLAY HAS ALREADY RUN, AND THIS SNAPSHOT WAS TAKEN
       ONCE. js/countries-ui.js loads the country table in TWO passes — the 110 m file at boot for the
       attributes, the 10 m file when the browser goes idle for the geometry — and #R375 made the second
       pass CREATE the 75 codes the first one does not carry (Singapore, Hong Kong, Malta, Monaco, the
       small island states…). That pass lands 3-15 s after boot, which is AFTER a travelled year has been
       overlaid, and it builds each row straight from the file: present-day population and GDP.
       MEASURED on production at 1860, in a list headed 「1860 · real GDP (2011 int$)」:
         1 🇸🇬 Singapore $501B · 2 Russian Empire $435B · 3 🇭🇰 Hong Kong $382B · 4 British Raj $300B
       Two separate things have to be true for a row that appears late. It must be brought INTO the year
       on screen (`reapply` below), and it must have a present-day snapshot to go back to when the reader
       returns to Now — so this is INCREMENTAL: every code gets a base the first time it is seen, and a
       code already snapshotted is never re-snapshotted from its overlaid values. */
    function snapshotBase(){ if(!base) base={}; try{ for(const iso in countryStats){ if(base[iso]) continue; const s=countryStats[iso]; if(!s) continue; const o={density:s.density,hdi:s.hdi}; FIELDS.forEach(F=>o[F.f]=s[F.f]);
      /* the present's years and sources, so the return to Now gives the card back «2023 · World Bank», not the travel year */
      const m={}; Object.keys(o).forEach(k=>{ m[k]=stampOf(s,k); }); FIGMETA.set(o,m);   /* the stamp whole — year, publisher, citation */ base[iso]=o; } }catch(_){} }
    const FIGMETA=new WeakMap();
    function restore(){ try{ if(window.IntMapHistId) window.IntMapHistId.clear(); }catch(_){}   /* restore modern names/flags */
      try{ if(window.IntMapHistStates) window.IntMapHistStates.clear(); }catch(_){}   /* remove former-state entries */
      window._imHdiYear=null;
      curWhen=null;   /* (#R425) …and the instant, or the next same-year move compares against a stale one */
      if(!base) return; try{ for(const iso in base){ const s=countryStats[iso]; if(!s) continue; const o=base[iso]; for(const k in o) s[k]=o[k]; const m=FIGMETA.get(o); if(m) for(const k in m) stampFigure(s,k,m[k]?m[k].y:null,m[k]?m[k].src:null);   /* a field Now had no stamp for gets none back (not the travelled year's) */ } }catch(_){} curYear=null; window._imTimeYear=null; window._imTimeReal=false; }
    /* Fetch the year's figures from the World Bank. SEQUENTIALLY, not in parallel: the WB throttles a single
       IP on request bursts, so 7 concurrent calls get dropped — one-at-a-time (≈100 ms each) is reliable.
       A run that returns essentially nothing is NOT cached, so the next travel transparently retries. */
    async function fetchYear(year){ if(yearCache[year]) return yearCache[year];
      const out={}; FIELDS.forEach(F=>out[F.f]={});
      for(const F of FIELDS){ try{
        const r=await readWorldBank({ code:F.ind, date:String(year), perPage:400 });
        r.rows.forEach(row=>{ if(row.iso3&&row.iso3.length===3) out[F.f][row.iso3]={ v:row.v, y:row.y }; });
      }catch(_){} }
      if(Object.keys(out.gdp).length>10||Object.keys(out.pop).length>10) yearCache[year]=out;   /* cache only a real result */
      return out; }
    /* the figures a clock below the series' first year may not claim: cleared with their stamps, density and HDI included */
    let belowFloor=false;   /* the clock is on a year below the Maddison floor: nothing overlaid, figures cleared */
    function clearFigures(){ snapshotBase();
      try{ for(const iso in countryStats){ const s=countryStats[iso]; if(!s) continue;
        FIELDS.forEach(F=>setFigure(s,F.f,null,null,null));
        ['gdp','gdppc','pop','density','hdi'].forEach(k=>setFigure(s,k,null,null,null)); } }catch(_){}
      window._imHdiYear=null; }
    function overlay(year,data){ snapshotBase();
      /* (#R94i) Maddison covers 1850–2018 (#R349 extended it; the floor is read from the file); for 2019+
         there is NO Maddison year → keep the World Bank NOMINAL
         figures (and mark the basis NOT-real so the banner/labels say World Bank, not "real 2011 int$"). */
      const M=window.IntMapMaddison, useM=!!(M&&M.ready()&&year<=(M.maxYear||2018));
      /* ⚠ (country-figure-year-on-time) A VALUE, ITS YEAR AND ITS SOURCE ARE WRITTEN TOGETHER, OR NOT AT ALL. This overlay
         replaced values by assignment and stamped some of them separately — HDI not at all, so in 2010 France's card
         read 0.880 «(2022 · UNDP)» (production, build d37d1a3, 2026-11-18). Every value written here goes through
         setFigure (js/country-figures.js): the World Bank's through applyLatest, the same writer as the latest values
         (its citation, the year the World Bank gives the row); Maddison's and UNDP's with their citations and the year
         of the row read. A country the year has no value for is cleared with its stamp — never a present value under
         a past heading, never a past value under the present one. */
      try{
        FIELDS.forEach(F=>{ const d=(data&&data[F.f])||{};
          for(const iso in countryStats){ const s=countryStats[iso]; if(s&&!d[iso]) setFigure(s,F.f,null,null,null); }
          applyLatest(countryStats,F.f,d); });
        for(const iso in countryStats){ const s=countryStats[iso]; if(!s) continue;
        /* (#R94e) real GDP / GDP-per-capita / population from Maddison (2011 int$) — consistent across every
           country back to the Maddison floor, and the only source before the World Bank's 1960 floor. WB nominal is discarded
           for GDP while travelling so a historical ranking is on ONE basis; life-exp/fertility/internet/military
           stay World Bank. Population prefers Maddison, else keeps the WB value (head-count is basis-free). */
        if(useM){ const mpc=M.gdppc(iso,year), mp=M.popN(iso,year), mg=M.gdpBil(iso,year), has=M.has(iso,year);
          if(mg!=null) setFigure(s,'gdp',mg,year,MADDISON); else if(has) setFigure(s,'gdp',null,null,null);
          if(mpc!=null) setFigure(s,'gdppc',mpc,year,MADDISON); else if(has) setFigure(s,'gdppc',null,null,null);
          if(mp!=null) setFigure(s,'pop',mp,year,MADDISON); }
        /* density from the year's population — derived, so it carries that population's year and no source of its own */
        setFigure(s,'density',(s.pop&&s.area)?s.pop/s.area:null,(s.pop&&s.area)?figureYear(s,'pop'):null,null);
        /* (#R270) HDI from UNDP's own annual series — local, so it lands in PHASE 1. Its year is the year of the
           column read (the series carries its last year forward), not the clock's. */
        if(hdiSeries){ const hi=hdiIndex(year); const row=hdiSeries.hdi[iso];
          const v=(hi>=0&&row&&row[hi]!=null)?row[hi]:null;
          setFigure(s,'hdi',v,v!=null?hdiSeries.years[hi]:null,v!=null?UNDP_HDI:null); }
      } }catch(_){}
      /* which year the HDI on screen actually IS — the legend prints this rather than 「2022」 */
      if(hdiSeries){ const hi=hdiIndex(year); window._imHdiYear=(hi>=0)?hdiSeries.years[hi]:null; }
      curYear=year; window._imTimeYear=year; window._imTimeReal=useM;
      applyHist();   /* (#R425) former states + era identities — the half that is keyed on the DAY, not the year */
    }
    /* ⚠⚠⚠ (#R425) THE DAY-DEPENDENT HALF OF THE OVERLAY, ON ITS OWN, BECAUSE THE YEAR NO LONGER ANSWERS FOR IT.
       Former states replace their successors for the state's real lifespan (using the year values just overlaid),
       then the remaining single countries are renamed to their era identity (Qing/ROC, German Empire, …).
       ⚠ BOTH REGISTRIES ARE KEYED ON THE INSTANT, NOT THE YEAR. Every lifespan in js/history.js is a real date
       (Austria-Hungary ends 1918-11-11, the USSR 1991-12-26), and #R425 added successor windows that open in the
       MIDDLE of a year — the Baltic states become Soviet on 1940-06-02. #R421 gave the clock day precision and the
       borders under it followed; this overlay did not, because the listener below returned early on `y===curYear`.
       MEASURED on the built bundle: 1940-03-01 → 1940-08-01 left Latvia, Estonia and Lithuania in the list, while
       reaching THE SAME 1940-08-01 from 1937 removed them — the answer depended on which year the reader had come
       from rather than on the date they asked for, which is the shape #R410 spent a round on. So the day-dependent
       half is factored out here, called from both places, and `curWhen` is what the second caller compares against. */
    let curWhen=null;
    function applyHist(){ const w=IntMapTime.when(); curWhen=+new Date(w);
      try{ if(window.IntMapHistStates) window.IntMapHistStates.apply(w); }catch(_){}
      try{ if(window.IntMapHistId) window.IntMapHistId.apply(w); }catch(_){} }
    function repaint(){
      try{ if(window._countriesActive&&window._countriesActive()&&typeof renderStats==='function') renderStats((typeof searchVal==='function')?searchVal():''); }catch(_){}
      try{ if(typeof window._imReapplyChoros==='function') window._imReapplyChoros(); }catch(_){}
      try{ if(typeof window._imCountryCardRefresh==='function') window._imCountryCardRefresh(); }catch(_){}
      try{ if(typeof window._imTimeSyncedRefresh==='function') window._imTimeSyncedRefresh(); }catch(_){}
      /* ⚠ (#R410) THE MAP'S COUNTRY LABELS READ THIS TABLE TOO, AND THEY READ IT EARLIER THAN THIS RUNS.
         js/time-borders.js `tagSame` resolves «Germany» → «German Empire» out of the same identities, but its
         own clock listener fires at 45 ms and this one at 340 ms plus three awaits — so the labels were
         written from the PREVIOUS year's table and never written again (measured: «Nazi Germany» at 1916, and
         «Germany» beside a list already saying «German Empire» when the country file was late). This says the
         moment the identities in the table changed — which includes `restore()`, i.e. the return to Now and
         the years below the Maddison floor, where the modern names come back. */
      try{ bus.emit('intmap-hist-identity', {year:curYear}); }catch(_){}
    }
    IntMapTime.on(e=>{ clearTimeout(deb); const my=++seq;
      deb=setTimeout(async()=>{
        const y=e.year;
        if(e.isLive || IntMapTime.isPresentYear(y)){ belowFloor=false; if(curYear!=null||window._imTimePreWB){ window._imTimePreWB=null; restore(); repaint(); } return; }
        const MFLOOR=(window.IntMapMaddison&&window.IntMapMaddison.minYear)||1900;
        if(y<MFLOOR){ /* below the series' first year nothing is known, and nothing is claimed: every country's figures are CLEARED with their
             stamps (the way overlay() clears a country a year has no value for) instead of the whole world being sent back to present
             figures under a past heading. Names stay modern here — js/time-borders.js withholds era names below the same floor. */
          if(curYear!=null){ restore(); curYear=null; }
          try{ if(!HOST.countryDataLoaded) await loadCountryData(); }catch(_){}
          if(my!==seq) return;
          clearFigures(); belowFloor=true; window._imTimePreWB=y; window._imTimeYear=y; repaint(); return; }
        window._imTimePreWB=null; belowFloor=false;
        if(y===curYear){   /* same year → the country annual data really is unchanged, so none of the work below runs… */
          const w=+new Date(IntMapTime.when());
          if(w!==curWhen){ applyHist(); repaint(); }   /* …but the DAY moved, and both registries are keyed on the day (#R425) */
          return; }
        try{ if(!HOST.countryDataLoaded) await loadCountryData(); }catch(_){}
        try{ await window.IntMapMaddison.load(); }catch(_){}
        try{ await loadHDI(); }catch(_){}      /* (#R270) local, ~38 kB, cached after the first travel */
        if(my!==seq) return;
        /* (#R110) TWO-PHASE update so the Countries tab reflects the new year IMMEDIATELY ("タイムマシンでの年代変更が、
           すぐにCountriesに反映されない。時間がかかる"): PHASE 1 overlays the LOCAL Maddison GDP / population /
           GDP-per-capita + the former-state identities right away (zero network) and repaints, so the tab, choropleths
           and open card update at once. PHASE 2 then fetches the World Bank life-expectancy / fertility / internet /
           military series for the year (the slow, throttled, sequential part) and repaints again when it lands. */
        const emptyWB={}; FIELDS.forEach(F=>emptyWB[F.f]={});
        restore(); overlay(y,emptyWB); repaint();
        let data; try{ data=(y>=WB_FLOOR)?await fetchYear(y):null; }catch(_){ data=null; }   /* WB annual series from 1960; earlier years = Maddison only */
        if(my!==seq) return;              /* superseded by a newer time change */
        if(data){ FIELDS.forEach(F=>{ if(!data[F.f]) data[F.f]={}; }); overlay(y,data); repaint(); }
      }, 340);
    });
    /* (#R393) re-run the overlay for the year ALREADY on screen. For a caller that has just added rows
       to countryStats and has no idea what year the clock is on — it answers false when the clock is
       live, so the caller does not have to ask. Cheap and local: the World Bank figures for the year are
       already in `yearCache` if this year ever had any, and below the 1960 floor there are none by
       construction, which is exactly the range where nothing else would ever repair the row. */
    function reapply(){ try{
      /* below the Maddison floor nothing is on screen (curYear stays null) — but rows that arrive late must not show today's figures under that year */
      if(curYear==null){ if(belowFloor){ clearFigures(); repaint(); return true; } return false; }
      const y=curYear, empty={}; FIELDS.forEach(F=>empty[F.f]={});
      overlay(y, yearCache[y]||empty); repaint(); return true; }catch(_){ return false; } }
    return { year:()=>curYear, floor:WB_FLOOR, _fetchYear:fetchYear, _restore:restore, reapply,
      /* (#R270) the HDI series, as facts — the legend prints the year and the tests read the range */
      hdiLoad:loadHDI, hdiYears:()=>(hdiSeries?hdiSeries.years.slice():null), hdiYear:()=>window._imHdiYear||null };
  })();
}
