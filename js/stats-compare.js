/* ============================================================================
 *  IntMap · Multi-country statistics comparison — IntMapStatsCompare  (#R163)
 * ----------------------------------------------------------------------------
 *  Up to 10 countries side by side over ~20 indicators, World Bank <-> IMF source switching,
 *  latest-value table and overlaid time-series charts with a shared crosshair.
 *
 *  Moved verbatim out of index.html's DOMContentLoaded closure (#R163). The values it used
 *  to inherit from that closure are now passed in explicitly — see Architecture.md §3.1.
 *   Reassigned at runtime, so read LIVE through HOST (never captured):
 *      countryGeo -> HOST.countryGeo
 *      currentLang -> HOST.lang
 *  Never rebound, so bound once under the original name:
 *      cName, countryStats, imToast, renderCompareFixed, renderStats, resolveCountryId, searchVal
 * 
 *  The CSS stays in css/intmap.css; this file adds no <style>.
 * ==========================================================================*/
import { readWorldBank, wbIndicator } from './wb-indicators.js';   /* (country-analysis-unify) the one World Bank read — its cache, its 6-slot limit and its ok / none / unavailable — and the one catalogue of its series */
import { IntMapTime } from './chronos.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { figure } from './country-figures.js';   /* (countries-companies) a bundled value in its base unit, with the year and source it is for */
import * as bus from './bus.js';
import { csvText } from './csv-cell.js';   /* (security-review-nov) the one CSV text-cell rule: a label beginning with = + - @ stays text */

export function statsCompare(HOST){
  const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  /* (#R172) THROUGH IntMapGeoEngine — this module no longer names the renderer. */
  const _GE=()=>IntMapGeoEngine;
  const _LY=()=>{ const E=_GE(); return E?E.layers:null; };
  const _EV=()=>{ const E=_GE(); return E?E.events:null; };
  const _CM=()=>{ const E=_GE(); return E?E.camera:null; };
  const cName=HOST.cName, countryStats=HOST.countryStats, imToast=HOST.imToast, renderCompareFixed=HOST.renderCompareFixed, renderStats=HOST.renderStats, resolveCountryId=HOST.resolveCountryId, searchVal=HOST.searchVal;
  return (function(){
    const LL=IntMapLang.pick(()=>HOST.lang);
    /* (#R241) the ARRAY form of the language helper — see `pickArgs` in js/lang-registry.js.
       These tables held their translations as a bare array indexed by the language's position:
       no inline-table fallback (so fr/ko/zh got element 0 for ever) and invisible to every
       translation instrument. Written as a call, they are ordinary L(…) sites to the audits. */
    const LA=IntMapLang.pickArgs();
    const esc=s=>window.IntMapSafe.html(s);
    /* (safe-dom-template) the markup tag (js/safe-html.js): a value interpolated into html`…` is escaped for
       where it lands unless it is markup a template made. The builders below RETURN such markup, so they
       go into another html`…` — never `+` (a joined string is text again and would be escaped twice).
       A flag is the one value that may be an <img>: IntMapSafe.flag decides that, and its answer is
       markup by construction, so it is vouched for here and nowhere else. */
    const html=window.IntMapSafe.markup;
    const flagM=f=>window.IntMapSafe.trusted(window.IntMapSafe.flag(f));
    /* (countries-companies) THE NAME A NARROW COLUMN SHOWS. English reads Natural Earth's long form
       (`nameEn` = «United States of America»), which the 128 px bar column cut to «United Stat…».
       CLDR's standard region name is the short form a reader expects («United States», «United Kingdom»,
       «Russia») and the browser already ships it; every other language already reads CLDR through
       cName. A code with no ISO alpha-2 (a former state) keeps cName. The full name stays in the title. */
    let _enDN; function shortName(cd){ const s2=_cs(cd);
      try{ if(HOST.lang==='en'&&s2&&s2.a2&&s2.a2.length===2){ if(_enDN===undefined){ try{ _enDN=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'}); }catch(_){ _enDN=null; } }
        const n=_enDN&&_enDN.of(String(s2.a2).toUpperCase()); if(n) return n; } }catch(_){}
      return cName(s2)||cd; }
    const PAL=['#0a84ff','#ff9500','#34c759','#bf5af2','#ff453a','#5ac8fa','#ffd60a','#ff2d92','#30b0c7','#a2845e'];   /* (#R71) up to 10 countries */
    function short(v){ const a=Math.abs(v); if(a>=1e12) return (v/1e12).toFixed(2)+'T'; if(a>=1e9) return (v/1e9).toFixed(2)+'B'; if(a>=1e6) return (v/1e6).toFixed(2)+'M'; if(a>=1e3) return (v/1e3).toFixed(1)+'k'; return (Math.round(v*100)/100).toLocaleString(); }
    const pct=v=>(Math.round(v*100)/100)+'%', usd=v=>'$'+short(v), num=v=>short(v);
    /* (country-analysis-unify) THE ROWS SAY WHAT THIS PANEL DOES WITH AN INDICATOR — its IMF counterpart (imf: the WEO
       datamapper code, null = World Bank only; imfScale: the factor to the World Bank's unit), how it is formatted, whether
       it starts selected (def), whether it carries a sign (signed) and whether one country's timeline shows it (tl).
       WHAT the indicator is — its World Bank series (with the retired codes after it, read in order: `wb` may be an
       array), and its name — is js/wb-indicators.js's, read in by `W()`. It used to be written here a second time. */
    const W=(k,o)=>{ const I=wbIndicator(k); return Object.assign({ k, wb:I.fallback?[I.code].concat(I.fallback):I.code, l:I.n }, o); };
    const N=(k)=>wbIndicator(k).n;   /* the name alone, for a row this panel reads from the country table */
    const IND=[
      W('gdp',    {imf:'NGDPD',      imfScale:1e9, fmt:usd, def:1, tl:1}),
      W('gdppc',  {imf:'NGDPDPC',    imfScale:1,   fmt:usd, def:1, tl:1}),
      W('growth', {imf:'NGDP_RPCH',  imfScale:1,   fmt:pct, def:1, signed:1}),
      W('infl',   {imf:'PCPIPCH',    imfScale:1,   fmt:pct, def:0, signed:1}),
      W('unemp',  {imf:'LUR',        imfScale:1,   fmt:pct, def:0}),
      W('debt',   {imf:'GGXWDG_NGDP', imfScale:1,  fmt:pct, def:0}),
      W('cab',    {imf:'BCA_NGDPD',  imfScale:1,   fmt:pct, def:0, signed:1}),
      W('pop',    {imf:'LP',         imfScale:1e6, fmt:num, def:1, tl:1}),
      W('life',   {imf:null, fmt:v=>v.toFixed(1), def:1, tl:1}),
      W('tfr',    {imf:null, fmt:v=>v.toFixed(2), def:0}),
      W('mil',    {imf:null, fmt:pct, def:0, tl:1}),
      W('co2',    {imf:null, fmt:v=>v.toFixed(2)+' t', def:0, tl:1}),
      W('net',    {imf:null, fmt:pct, def:0}),
      W('urban',  {imf:null, fmt:pct, def:0}),
      W('exp',    {imf:null, fmt:pct, def:0}),
      W('fdi',    {imf:null, fmt:pct, def:0, signed:1}),
      W('health', {imf:null, fmt:pct, def:0}),
      W('edu',    {imf:null, fmt:pct, def:0}),
      W('rnd',    {imf:null, fmt:pct, def:0}),
      W('renew',  {imf:null, fmt:pct, def:0}),
      W('forest', {imf:null, fmt:pct, def:0}),
      W('hom',    {imf:null, fmt:v=>v.toFixed(1), def:0}),
      /* (#R70) 機能拡充: the bundled per-country reference values (the old bar-compare's data) become
         first-class indicators — instantly available (no fetch), bars/table always work, time-series shows the
         honest single point. `stat` reads countryStats; `src` is the real underlying source. */
      /* (countries-companies) `fig` names the countryStats field: js/country-figures.js answers it in the BASE unit
         (dollars, not billions) with the year its writer stated — no row here writes a unit or a year of its own. */
      {k:'area',     fig:'area',      fmt:v=>short(v)+' km²', l:LA('Area','面積','Fläche','Площадь','Superficie'), def:0, src:'Natural Earth'},
      {k:'hdi',      fig:'hdi',       fmt:v=>(+v).toFixed(3), l:LA('HDI','人間開発指数 (HDI)','HDI','ИЧР','IDH'), def:0, src:'UNDP'},
      {k:'demi',     fig:'dem',       fmt:v=>(+v).toFixed(2), l:LA('Democracy Index','民主主義指数','Demokratieindex','Индекс демократии','Índice de democracia'), def:0, src:'EIU'},
      /* (countries-companies) GDP (PPP) read the country table's `gdpPPP` — held in BILLIONS — through `usd`, which
         formats dollars: Japan's $6.84T printed as «$6.8k». They are the World Bank's PPP series (wb-indicators.js), so
         they are World Bank rows like the others: dollars, a year per value, a time series and a year to compare at. */
      W('gdpppp',   {imf:null, fmt:usd, def:0}),
      W('gdppcppp', {imf:null, fmt:usd, def:0}),
      {k:'milb',     fig:'milSpend',  fmt:usd, l:N('milb'), def:0, src:'SIPRI'}
    ];
    /* (#R71) indicator metadata: category (the picker is grouped — "指標選択画面が煩雑"), sign-carrying
       indicators (green/red ± in bars & table — "増減指標は…緑赤"), and bundled-reference fallbacks used to
       fill gaps ("主要国でも…抜けてしまって比較にならない"). */
    const INDCAT={gdp:'eco',gdppc:'eco',gdpppp:'eco',gdppcppp:'eco',growth:'eco',infl:'eco',unemp:'eco',
      debt:'fis',cab:'fis',exp:'fis',fdi:'fis',
      pop:'soc',life:'soc',tfr:'soc',net:'soc',urban:'soc',health:'soc',edu:'soc',rnd:'soc',hom:'soc',hdi:'soc',demi:'soc',
      co2:'env',renew:'env',forest:'env', area:'base',mil:'base',milb:'base'};
    const CATL={eco:LA('Economy','経済','Wirtschaft','Экономика','Economía'),fis:LA('Fiscal & trade','財政・貿易','Fiskal & Handel','Финансы и торговля','Fiscal y comercio'),
      soc:LA('People & society','人口・社会','Bevölkerung & Gesellschaft','Население и общество','Población y sociedad'),
      env:LA('Environment & energy','環境・エネルギー','Umwelt & Energie','Экология и энергия','Medio ambiente y energía'),
      base:LA('Reference','基礎・参照','Referenz','Справочные','Referencia')};
    const CATORD=['eco','fis','soc','env','base'];
    const SIGNED={growth:1,cab:1,fdi:1};
    /* the gap-fill from the bundled table — the FIELD, so js/country-figures.js gives it in the series' unit (GDP was billions
       here while the World Bank's is dollars) and with its own year */
    const REFV={gdp:'gdp',gdppc:'gdppc',pop:'pop',life:'lifeExp',net:'internet'};
    /* (#R63) reworked per explicit feedback: NO popup — the comparison renders INSIDE the sidebar (stats area);
       source switching is PER-INDICATOR and only shown where a second source actually exists (no fake implication
       that every metric has two sources). */
    /* (#R69) debt defaults to IMF WEO: the World Bank central-government-debt series is EMPTY for Japan and
       many majors (verified 0 non-null values) — the old WB default guaranteed "時系列データなし". */
    /* (#R70) ONE unified comparison ("似た機能なのに別の場所にあって分かりづらい"): mode = 'bar' (default,
       the old click-country bar view) | 'ts' (time-series) | 'table' (Excel-like pivot). indOrder keeps the
       user's indicator order (table columns are drag-reorderable); tYear/tSort/tFlip are the table state. */
    let host=null, codes=[], sel=null, indOrder=null, mode='bar'; const srcSel={debt:'imf'};
    /* (news-type-polish) 「Countriesのbar-chartは順番を昇順降順等にも並び替えできるように。一つのボタンで。」
       The bars' ORDER, cycled by one button: as added → largest first → smallest first. Each bar keeps its
       country's colour (PAL by the country's position in `codes`), so re-ordering never re-colours a country. */
    const BAR_SORTS=['added','desc','asc']; let barSort='added';
    let tYear=null, tSort=null, tFlip=false;
    let tsFrom=null, tsTo=null;   /* (#R122) user-set time-series year window (null = full available range) */
    let _tsAvailYears=new Set(), _tsYearsSig='';   /* (#R123) years that actually have data across the current comparison → the year pickers list ONLY these ("利用可能な年代のみ選択肢に") */
    /* (#R69) MEASURED root cause of "No time-series available" + "ソース切替でいちいち全再読み込み": every
       chip/metric/source change re-rendered EVERY block and fired a fresh fetch per (indicator,country) — one
       test session produced 321 parallel WB requests (34 for a single indicator), the browser's 6-per-host limit
       queued them for minutes, and the World Bank then throttled the IP so EVERYTHING showed "no data".
       Fixed at the root: the cache stores the IN-FLIGHT PROMISE (concurrent duplicates share one request), a
       6-slot scheduler bounds concurrency, and rendering below is incremental. */
    const cache={};   /* the IMF DataMapper's whole-world payloads (the World Bank's answers are kept by js/wb-indicators.js) */
    /* (country-analysis-unify) the shared-promise cache and the 6-slot scheduler that were here (#R69) are js/wb-indicators.js's now,
       for every World Bank reader at once: 'ok' and 'none' are kept, 'unavailable' (network, parse, the clock) is not —
       the next render asks again, which is what this file's own cache did. */
    function _wbOne(code,id){ return readWorldBank({ country:code, code:id, date:'1970:2030', perPage:80 })
      .then(r=>(r.status==='ok'?r.rows.map(d=>({y:d.y,v:d.v})).sort((a,b)=>a.y-b.y):null)); }
    /* id may be an ARRAY of codes tried in order — used where the World Bank RETIRED a series (CO₂:
       EN.ATM.CO2E.PC now returns 0 values; the successor is EN.GHG.CO2.PC.CE.AR5). */
    async function fetchWB(code,id){ const ids=Array.isArray(id)?id:[id];
      for(const one of ids){ const v=await _wbOne(code,one); if(v) return v; } return null; }
    /* (#R69) IMF DataMapper returns EVERY country in one response — fetch each indicator ONCE (shared promise),
       then slice the requested countries locally. Country changes and WB⇄IMF flips become instant after the
       first load. */
    function _imfRaw(imfCode){ const key='imfraw|'+imfCode;
      if(cache[key]===undefined){
        let wrapped=null;
        wrapped=(async()=>{
          /* (#R118) RELIABILITY — "WB/IMFの切り替えが効かなくなっている" root cause: the IMF DataMapper call rides
             PUBLIC CORS proxies; when the ladder was down/hung the code silently fell back to World Bank (button
             said IMF, data said WB = a toggle that "does nothing"). Three fixes: ① a 5-day IndexedDB cache of the
             whole-world payload (after ONE success, source flips work offline-fast forever), ② a 12s per-rung
             timeout so a hung proxy can't stall the whole ladder, ③ an extra proxy rung. */
          try{ if(window.IntMapCache&&window.IntMapCache.get){ const c=await window.IntMapCache.get('imfraw_v1_'+imfCode);
            if(c&&c.t&&(Date.now()-c.t)<5*864e5&&c.vals) return c.vals; } }catch(_){}
          const url='https://www.imf.org/external/datamapper/api/v1/'+encodeURIComponent(imfCode);
          /* (own-fetch-relay) ONE RUNG, AND IT IS OURS. www.imf.org sends no Access-Control-Allow-Origin (measured 2026-09-25:
             200 application/json, NGDPD 157,531 B in 9.98 s), so the direct rung could never succeed and the three
             after it were public CORS relays. supabase/functions/fetch-relay admits the DataMapper series
             (_shared/fetch-relay-policy.js), and js/proxy-fetch.js gives that attempt the rule's own clock — the
             upstream routinely takes ten seconds, which the 12 s per-rung timeout above was already sized for. */
          try{ const txt=await HOST.fetchViaProxy(url,{as:'json'}); const j=txt?JSON.parse(txt):null;
            const vals=j&&j.values&&j.values[imfCode];
            if(vals){ try{ window.IntMapCache&&window.IntMapCache.set&&window.IntMapCache.set('imfraw_v1_'+imfCode,{t:Date.now(),vals}); }catch(_){} return vals; } }catch(_){}
          throw 0;   /* whole ladder failed → retryable, not negative-cached */
        })().catch(()=>{ if(cache[key]===wrapped) delete cache[key]; return null; });
        cache[key]=wrapped;
      }
      return cache[key]; }
    async function fetchIMF(imfCode,cs,scale){ const vals=await _imfRaw(imfCode); if(!vals) return null;
      const out={}; const nowY=new Date().getFullYear();
      cs.forEach(c=>{ const o=vals[c]; if(!o) return; const arr=[]; for(const y in o){ const yy=+y, vv=+o[y]; if(isFinite(yy)&&isFinite(vv)&&yy<=nowY) arr.push({y:yy,v:vv*(scale||1)}); } if(arr.length) out[c]=arr.sort((a,b)=>a.y-b.y); });
      return Object.keys(out).length?out:null; }
    /* ===== (#R71) FAST latest values ("Loading data…の時間が長すぎる"): the bar view and the table's
       latest column need ONE number per country — fetched as ONE country/all&mrnev=1 request per indicator
       (all ~220 countries at once, shared-promise cached) instead of a request per (indicator,country).
       Gaps are FILLED from the other source (WB⇄IMF) and finally from the bundled reference values, so major
       countries stop showing "—" just because one source lacks one year ("比較にならない"). ===== */
    function _wbLatestOne(code){ return readWorldBank({ code, mrnev:1, perPage:400 }).then(r=>{ const m={}; r.rows.forEach(d=>{ if(d.iso3) m[d.iso3]={v:d.v,y:d.y||0}; }); return m; }); }
    async function wbLatest(id){ const ids=Array.isArray(id)?id:[id]; for(const one of ids){ const m=await _wbLatestOne(one); if(m&&Object.keys(m).length) return m; } return {}; }
    /* (#R94) TIME MACHINE: when the master clock is on a past year, the bar/table/focus show THAT year's real
       figures (World Bank date=<year>, IMF WEO at the year) — honestly, with no present-day gap-fill while
       travelling. `_ttYear()` is the active year, or null when live. */
    /* read the year from the kernel (set synchronously on travel), NOT window._imTimeYear which the Countries
       engine only writes after its ~1 s fetch — the compare re-renders sooner, so it must not race that. */
    /* ⚠⚠ (#R380) THE FLOOR HERE WAS A THIRD COPY OF THE CLOCK'S, AND IT STAYED AT 1900. Every reader of
       `_ttYear()` treats null as «we are live», so between 1850 and 1899 — years the clock accepts, the
       Countries tab answers and Maddison covers — the comparison panel quietly drew TODAY'S figures under
       a nineteenth-century year, with no banner, because null means live and «too far back» produced the
       same null. The floor is the kernel's (js/chronos.js) and is read from it. Years the sources cannot
       reach are still answered honestly further down: Maddison decides GDP/population and the World Bank
       series simply have no row before 1960. */
    function _ttYear(){ try{ const T=IntMapTime; if(!T||T.isLive()) return null; const y=T.year(), now=new Date().getFullYear(), lo=(+T.min||1850); return (y>=lo&&y<now)?y:null; }catch(_){ const y=window._imTimeYear, lo=((IntMapTime&&+IntMapTime.min)||1850); return (y&&y>=lo)?y:null; } }
    /* (#R94e) GDP & population come from Maddison (real 2011 int$) while travelling, matching the Countries tab. */
    function _madField(ind){ return (ind&&ind.k==='gdp')?'gdp':((ind&&ind.k==='pop')?'pop':((ind&&ind.k==='gdppc')?'gdppc':null)); }
    function _madOne(M,mf,cd,year){ if(mf==='gdp'){ const g=M.gdpBil(cd,year); return g!=null?g*1e9:null; } if(mf==='pop') return M.popN(cd,year); return M.gdppc(cd,year); }   /* gdppc = real 2011 int$ per capita (unscaled) */
    function _madMap(mf,year){ const M=window.IntMapMaddison; const m={}; if(!M||!M.ready()) return m;
      const need=new Set(codes); codes.forEach(cd=>{ const S=_histEntry&&_histEntry(cd); if(S) S.succ.forEach(c=>need.add(c)); });
      need.forEach(cd=>{ const v=_madOne(M,mf,cd,year); if(v!=null) m[cd]={v:v,y:year,real:true}; });
      return m; }
    function _wbYearOne(code,year){ return readWorldBank({ code, date:String(year), perPage:400 }).then(r=>{ const m={}; r.rows.forEach(d=>{ if(d.iso3) m[d.iso3]={v:d.v,y:d.y||year}; }); return m; }); }
    async function wbYear(id,year){ const ids=Array.isArray(id)?id:[id]; for(const one of ids){ const m=await _wbYearOne(one,year); if(m&&Object.keys(m).length) return m; } return {}; }
    function imfAt(vals,scale,year){ const out={}; for(const cd in vals){ const o=vals[cd]; if(o&&o[year]!=null&&isFinite(+o[year])) out[cd]={v:+o[year]*(scale||1),y:year}; } return out; }
    function imfLatest(vals,scale){ const nowY=new Date().getFullYear(); const out={};
      for(const cd in vals){ const o=vals[cd]; let best=null; for(const y in o){ const yy=+y,vv=+o[y]; if(isFinite(yy)&&isFinite(vv)&&yy<=nowY&&(!best||yy>best.y)) best={y:yy,v:vv*(scale||1)}; } if(best) out[cd]=best; }
      return out; }
    /* (#R94d) FORMER STATES are comparable: their value = the aggregate of the successor ISO3 codes (which are
       in the very same country/all fetch) — totals summed, rates population-weighted, GDP via the sourced
       estimate. So the Soviet Union etc. appear in the bar ranking, the time-series and the table. */
    const _HSUM={gdp:1,pop:1};   /* WB-path totals to SUM; every other WB indicator = population-weighted mean */
    function _histEntry(cd){ try{ const H=window.IntMapHistStates; if(!H) return null; return (H.STATES||[]).find(S=>S.code===cd)||null; }catch(_){ return null; } }
    function _histCodes(){ try{ return codes.filter(cd=>!!_histEntry(cd)); }catch(_){ return []; } }
    /* (#R429) THE ROW'S `name` IS A TUPLE (IntMapLang.pickArgs), NOT AN {en,jp} OBJECT, so `S.name.en` and
       `S.name.jp` were undefined on all nineteen states and cName() rendered the literal 「—」 — for the chip,
       the bars, both table headers and the cross-table legend — the moment countryStats stopped carrying the
       entry (returning to Now, standing at a year the state does not span, a restored session). This is the
       defect #R380 found in js/history.js, in the one reader it did not reach; the cure is the same and it is
       the SHARED one, window.IntMapHistName. The tuple itself still travels on `name`, exactly as histStates.agg
       hands it out, so a per-language resolver downstream reads it rather than the English slot.
       MEASURED before the fix (local build, Countries → Soviet Union + United States at 1960 → back to Now):
       chip 「—×」, bar 「— —」, table header 「—」. */
    function _histMini(cd){ const S=_histEntry(cd); if(!S) return null; const nm=S.name;
      return {code:cd,nameEn:window.IntMapHistName(nm,0),nameJp:window.IntMapHistName(nm,1),name:nm,flag:S.flag,_hist:true}; }
    const _cs=(cd)=>countryStats[cd]||_histMini(cd)||{};   /* resolve name/flag even when a former state isn't currently applied */
    /* (#R110) ONE Maddison-path value for a former state in a given year — used by the bar/table (_histAddLatest) AND
       the time-series (_histAddSeries), so they can never diverge again. Mirrors IntMapHistStates.agg's EMPIRE-ESTIMATE
       fallback: Maddison has NO single entity for the pre-WWI multi-nation empires (Austria-Hungary, Ottoman, Russian
       Empire…) and most of their successors have no pre-1950 data, so a raw successor-SUM collapses — Austria-Hungary
       1915 became just Austria's 6.84M ("明らかにおかしい"), and its GDP likewise. When the sum is missing or
       implausibly low (< 60% of the documented census/GDP estimate) fall back to that estimate, exactly as the
       Countries tab already does. First-class Maddison entities (SUN/YUG/CSK) are used directly and never overridden. */
    function _histMadVal(S, mf, year){ const M=window.IntMapMaddison; if(!M||!M.ready()||!S) return null;
      if(M.has(S.code,year)) return _madOne(M,mf,S.code,year);   /* Soviet Union / Yugoslavia / Czechoslovakia = real single entity */
      if(mf==='pop'||mf==='gdp'){ let sum=0,h=false; S.succ.forEach(c=>{ const cv=_madOne(M,mf,c,year); if(cv!=null){ sum+=cv; h=true; } });
        let val=h?sum:null;
        if(mf==='pop'){ if(S.popEst && (val==null || val < S.popEst*0.6)) val=S.popEst; return val; }
        if(S.gdpEst && year>=(S.gdpEstFrom||0) && (val==null || val < S.gdpEst*1e9*0.6)) val=S.gdpEst*1e9; return val; }
      if(mf==='gdppc'){   /* aggregate per-capita = ΣGDP / Σpop, with the SAME empire estimate so it stays consistent with the pop & GDP shown */
        let g=0,p=0,h=false; S.succ.forEach(c=>{ const cg=M.gdpBil(c,year), cp=M.popN(c,year); if(cg!=null&&cp!=null){ g+=cg*1e9; p+=cp; h=true; } });
        let gg=h?g:null, pp=h?p:null;
        if(S.popEst && (pp==null || pp < S.popEst*0.6)) pp=S.popEst;
        if(S.gdpEst && year>=(S.gdpEstFrom||0) && (gg==null || gg < S.gdpEst*1e9*0.6)) gg=S.gdpEst*1e9;
        return (gg!=null&&pp)?gg/pp:null; }
      return null; }
    async function _histAddLatest(m, ind, year){
      const hcs=_histCodes(); if(!hcs.length) return;
      const mf=_madField(ind), M=window.IntMapMaddison, useMad=(mf&&M&&M.ready());
      const needW=!_HSUM[ind.k]; let popMap=null;
      for(const cd of hcs){ const S=_histEntry(cd); if(!S){ continue; }
        const fy=+String(S.from).slice(0,4), ty=+String(S.to).slice(0,4);
        if(year==null||year<fy||year>ty){ m[cd]=null; continue; }   /* outside its lifespan → no value */
        if(useMad){   /* GDP / population / per-capita → Maddison real, with the empire-estimate fallback (see _histMadVal) */
          const val=_histMadVal(S,mf,year);
          m[cd]=(val!=null)?{v:val,y:year,hist:true,real:true}:null; continue;
        }
        if(needW&&!popMap){ try{ popMap=await wbYear(wbIndicator('pop').code,year)||{}; }catch(_){ popMap={}; } }
        let sum=0,num=0,den=0,have=0;
        S.succ.forEach(c=>{ const e=m[c]; if(!e||e.v==null) return; const v=e.v;
          if(_HSUM[ind.k]){ sum+=v; have++; } else { const p=popMap[c]&&popMap[c].v; if(p){ num+=v*p; den+=p; have++; } } });
        m[cd]= have ? {v:(_HSUM[ind.k]?sum:(den?num/den:null)), y:year, hist:true} : null;
      }
    }
    /* (countries-companies) «各国の最新値» or «同一年»: `tYear` (one state for the bars AND the table) is the year every
       country is read at; null = each country's own latest value, whose year is printed beside it. The clock's year,
       while travelling, is the same request. */
    async function latestData(ind){
      const travel=_ttYear(), ttY=(tYear!=null)?tYear:travel;
      if(ttY&&window.IntMapMaddison){ try{ await window.IntMapMaddison.load(); }catch(_){} }
      if(ind.fig){ const m={}; codes.forEach(cd=>{ const fg=figure(countryStats[cd],ind.fig); if(fg&&(tYear==null||fg.y===tYear)) m[cd]={v:fg.v,y:fg.y||0}; });   /* a same-year comparison shows a bundled value only when it IS that year's */
        return {ind,map:m,srcName:ind.src||'IntMap',mixed:false}; }
      if(ttY){   /* travelling → THAT year only, honest (no present-day gap-fill) */
        const mf=_madField(ind), M=window.IntMapMaddison;
        if(travel && mf && M && M.ready() && ttY<=(M.maxYear||2018)){   /* Maddison while the clock travels; a year picked here reads the nominal series */   /* GDP/pop → Maddison (real 2011 int$) up to 2018; 2019+ falls through to the World Bank nominal path below */
          const m2=_madMap(mf,ttY); await _histAddLatest(m2, ind, ttY);
          return {ind,map:m2,srcName:'Maddison Project',mixed:false,ttY:ttY,real:true}; }
        const wantImf2=(ind.imf&&srcSel[ind.k]==='imf');
        let m2={}, src2='World Bank';
        if(wantImf2){ const vals=await _imfRaw(ind.imf); if(vals){ m2=Object.assign({},imfAt(vals,ind.imfScale,ttY)); if(Object.keys(m2).length) src2='IMF WEO'; } }
        if(!Object.keys(m2).length){ m2=Object.assign({},await wbYear(ind.wb,ttY)); src2='World Bank'; }
        await _histAddLatest(m2, ind, ttY);
        return {ind,map:m2,srcName:src2,mixed:false,ttY:ttY,imfFail:(wantImf2&&src2!=='IMF WEO')}; }   /* (#R118) IMF selected but unavailable → say so (bar view too) */
      const wantImf=(ind.imf&&srcSel[ind.k]==='imf');
      let m={}, srcName='World Bank';
      if(wantImf){ const vals=await _imfRaw(ind.imf); if(vals){ m=Object.assign({},imfLatest(vals,ind.imfScale)); srcName='IMF WEO'; } }
      if(!Object.keys(m).length){ m=Object.assign({},await wbLatest(ind.wb)); srcName='World Bank'; }
      const imfFail=(wantImf&&srcName!=='IMF WEO');   /* (#R118) honest bar-mode note instead of a silently "dead" toggle */
      let mixed=false;
      for(const cd of codes){ if(m[cd]||_histEntry(cd)) continue;
        if(ind.imf&&srcName!=='IMF WEO'){ const vals=await _imfRaw(ind.imf); if(vals){ const im=imfLatest(vals,ind.imfScale); if(im[cd]){ m[cd]=Object.assign({src:'IMF'},im[cd]); mixed=true; continue; } } }
        if(ind.imf&&srcName==='IMF WEO'){ const wl=await wbLatest(ind.wb); if(wl[cd]){ m[cd]=Object.assign({src:'WB'},wl[cd]); mixed=true; continue; } }
        const rf=REFV[ind.k]; if(rf){ const fg=figure(countryStats[cd],rf); if(fg){ m[cd]={v:fg.v,y:fg.y||0,src:'ref'}; mixed=true; } } }
      await _histAddLatest(m, ind, _ttYear());   /* also when a former state lingers in the selection after leaving its era → resolves to — */
      return {ind,map:m,srcName,mixed,imfFail}; }
    /* (#R94d) the picker lists whatever's in countryStats — former states are injected there only while the clock is inside their lifespan, so they appear exactly when they can be compared. */
    /* (#R101) exclude non-sovereign geographic features (sov:false) from the compare picker too */
    function cList(){ try{ return Object.keys(countryStats).filter(cd=>{ const s=countryStats[cd]; return s&&s.sov!==false; }).map(cd=>({code:cd,name:cName(_cs(cd))})).sort((a,b)=>a.name.localeCompare(b.name)); }catch(_){ return []; } }
    function ensureView(){ if(host&&document.body.contains(host)) return host;
      if(!ensureView._css){ ensureView._css=1; const st=document.createElement('style');
      st.textContent='#scp-view .scp-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;font-size:12px;font-weight:600;background:var(--input-bg);color:var(--text-main);border:1px solid rgba(128,128,128,0.22);}'
        +'#scp-view .scp-chip .scp-x{cursor:pointer;color:var(--text-muted);font-weight:700;} #scp-view .scp-chip .scp-x:hover{color:#ff453a;}'
        +'#scp-view .scp-dot{width:9px;height:9px;border-radius:50%;flex:0 0 auto;}'
        +'#scp-view .scp-add{height:34px;padding:0 12px;border-radius:10px;border:1px solid rgba(128,128,128,0.3);background:var(--card-bg);color:var(--text-main);font-size:12.5px;outline:none;min-width:0;flex:1;box-sizing:border-box;}'
        +'#scp-view .scp-pickbtn{flex:0 0 auto;width:38px;height:34px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;border:1px solid rgba(128,128,128,0.3);background:var(--card-bg);color:var(--text-muted);cursor:pointer;transition:.15s;}'
        +'#scp-view .scp-pickbtn:hover{color:var(--text-main);border-color:var(--primary-color);}'
        +'#scp-view .scp-pickbtn.on{background:var(--primary-fill);border-color:var(--primary-fill);color:#fff;}'
        +'#scp-view .scp-metrics{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0 2px;}'
        +'#scp-view .scp-m{font-size:11px;padding:4px 9px;border-radius:999px;border:1px solid rgba(128,128,128,0.28);background:transparent;color:var(--text-muted);cursor:pointer;}'
        +'#scp-view .scp-m.on{background:var(--primary-fill);border-color:var(--primary-fill);color:#fff;font-weight:600;}'
        +'#scp-view .scp-tblwrap{overflow-x:auto;-webkit-overflow-scrolling:touch;}'
        /* (countries-companies) the edge that still has columns behind it FADES — «まだ列が続く». A mask, not a painted
           cover: the sidebar may be frosted glass (#R309), where any colour painted over the table edge is a patch.
           The classes are set by _tblShade() from the scroll position. */
        +'#scp-view .scp-tblwrap.more-r{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 28px),transparent);}'
        +'#scp-view .scp-tblwrap.more-l{-webkit-mask-image:linear-gradient(to left,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(to left,#000 calc(100% - 28px),transparent);}'
        +'#scp-view .scp-tblwrap.more-l.more-r{-webkit-mask-image:linear-gradient(to right,transparent,#000 28px,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(to right,transparent,#000 28px,#000 calc(100% - 28px),transparent);}'
        +'#scp-view .scp-tbl{width:100%;border-collapse:collapse;font-size:11.5px;margin:4px 0 6px;}'
        +'#scp-view .scp-tbl td,#scp-view .scp-tbl th{padding:4px 7px;text-align:right;border-bottom:1px solid rgba(128,128,128,0.12);white-space:nowrap;}'
        +'#scp-view .scp-tbl th{color:var(--text-muted);font-weight:600;text-align:right;}'
        +'#scp-view .scp-tbl td:first-child,#scp-view .scp-tbl th:first-child{text-align:left;}'
        +'#scp-view .scp-sec{margin:14px 0 4px;font-weight:700;font-size:13px;color:var(--text-main);display:flex;align-items:center;gap:8px;flex-wrap:wrap;}'
        /* (#R108) thin divider between each indicator block in the bar / time-series results (white in dark, subtle grey in light). */
        +'#scp-view .scp-blk + .scp-blk{border-top:1px solid rgba(128,128,128,0.2);padding-top:9px;margin-top:9px;}'   /* (countries-companies) a hairline and air between indicators — the 2 px white bar out-shouted the numbers */
        +'#scp-view .scp-src{font-size:10.5px;color:var(--text-muted);font-weight:400;}'
        +'#scp-view .scp-srcsw{display:inline-flex;border:1px solid rgba(128,128,128,0.3);border-radius:8px;overflow:hidden;}'
        +'#scp-view .scp-srcsw button{border:none;background:transparent;color:var(--text-muted);font-size:10px;padding:2.5px 8px;cursor:pointer;font-weight:600;}'
        +'#scp-view .scp-srcsw button.on{background:var(--primary-fill);color:#fff;}'
        /* (#R105) Back button: white background, black text, a refined minimal arrow (no plain "←"). */
        +'#scp-view .scp-back{display:inline-flex;align-items:center;gap:4px;border:none;border-radius:8px;background:transparent;color:var(--text-muted);padding:3px 6px 3px 2px;font-size:12px;font-weight:600;cursor:pointer;margin:0;flex:0 0 auto;}'   /* (countries-companies) a way back, not the loudest thing on the screen — no fill, muted text */
        +'#scp-view .scp-back:hover{color:var(--primary-color);}'
        +'#scp-view .scp-back .scp-backarr{flex:0 0 auto;display:block;}'
        /* (#R105) sticky compact header: title + view modes + Indicators toggle pinned to the top of the compare view. */
        /* == (#R309) ...and NOT a second time over the sidebar's own glass ====================
           Same defect as `#countries-feed .stats-toolbar`: `--panel-bg` is declared only under
           `body:not(.sidebar-translucent):not(.sidebar-glass2)`, so in the frosted modes this
           falls through to `--glass-fill` — which the sidebar behind it has ALREADY painted.
           MEASURED with the compare view open: this strip and `.sidebar` both come out
           `rgba(255,255,255,0.34)` (light) / `rgba(30,30,38,0.42)` (dark), and the doubled alpha
           reads as a bright hard-edged rectangle behind the Back / title / view-mode row.
           #R40's answer, unchanged: drop the fill, and do NOT add a second backdrop-filter —
           re-blurring an already-frosted surface is what draws the 「四角い枠」 in the first place.
           The opaque mode keeps the panel tone it has always had. */
        +'#scp-view .scp-stickhead{position:sticky;top:0;z-index:calc(var(--z-inset) + 8);background:var(--panel-bg,var(--glass-fill));display:flex;flex-direction:column;gap:6px;margin:0 0 6px;padding:8px 0 6px;}'
        +'body.sidebar-translucent #scp-view .scp-stickhead,body.sidebar-glass2 #scp-view .scp-stickhead{background:transparent;-webkit-backdrop-filter:none;backdrop-filter:none;}'   /* (#R109) slight painted gap above the Back button (2→8) */
        +'#scp-view .scp-cmptitle{font-weight:700;font-size:13px;text-transform:none;line-height:1.15;}'
        +'#scp-view .scp-cmpsub{font-weight:500;font-size:10.5px;color:var(--text-muted);}'
        /* (#R64) proper country picker ("国を選択するときのUIがくそ"): search box + scrollable flag list with
           check state, click to add/remove — replaces the bare <datalist>. */
        +'#scp-list{display:none;position:absolute;left:0;right:0;top:38px;max-height:240px;overflow-y:auto;background:var(--popup-bg);border:1px solid var(--glass-border,rgba(128,128,128,0.3));border-radius:12px;box-shadow:var(--shadow);z-index:calc(var(--z-inset) + 40);padding:4px;}'
        +'#scp-list .scp-cr{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;cursor:pointer;font-size:12.5px;color:var(--text-main);}'
        +'#scp-list .scp-cr:hover{background:var(--input-bg);}'
        +'#scp-list .scp-cr.sel{background:rgba(10,132,255,0.10);}'
        +'#scp-view .ts-wrap svg{height:170px !important;}'
        /* (countries-companies) the axis values sit over the plot's left edge as crisp HTML (the SVG is stretched) */
        +'#scp-view .scp-plot{position:relative;}'
        +'#scp-view .scp-tick{position:absolute;left:6px;transform:translateY(-50%);font-size:9px;line-height:1;color:var(--text-muted);opacity:0.85;pointer-events:none;font-variant-numeric:tabular-nums;background:var(--input-bg);padding:0 2px;border-radius:3px;}'
        /* the legend WRAPS — a one-line table header cut its last countries off */
        +'#scp-view .scp-legend{display:flex;flex-wrap:wrap;gap:4px 12px;margin:2px 0 6px;font-size:11.5px;}'
        +'#scp-view .scp-lg{display:inline-flex;align-items:baseline;gap:5px;min-width:0;}'
        +'#scp-view .scp-lg .scp-dot{align-self:center;width:8px;height:8px;}'
        +'#scp-view .scp-lgn{color:var(--text-muted);}'
        +'#scp-view .scp-lgh{color:var(--text-muted);font-size:10.5px;font-weight:700;align-self:center;}'
        +'#scp-view .scp-lg b{font-variant-numeric:tabular-nums;}'
        /* (#R70) unified compare: mode segment + bar view + Excel-like table */
        +'#scp-view .scp-ctrlrow{display:flex;align-items:center;gap:5px;flex-wrap:wrap;}'   /* (#R106) modes + Indicators on one row */
        +'#scp-view .scp-modes{display:inline-flex;border:1px solid rgba(128,128,128,0.3);border-radius:10px;overflow:hidden;margin:0;align-self:center;}'
        +'#scp-view .scp-modes button{border:none;background:transparent;color:var(--text-muted);font-size:15px;font-weight:600;padding:5px 6px;cursor:pointer;}'   /* (#R110) larger text (14→15) with tighter padding; the @container tiers below keep "Bar chart | Time-series | Table" + Indicators on ONE line at every width ("文字サイズを大きく…二行になるのは厳禁") */
        /* (#R108) white divider lines between Bar chart / Time-series / Table (white in dark, subtle grey in light so visible in both) */
        +'#scp-view .scp-modes button + button{border-left:1px solid rgba(128,128,128,0.35);}'
        +'[data-theme="dark"] #scp-view .scp-modes button + button{border-left-color:rgba(255,255,255,0.6);}'
        +'#scp-view .scp-modes button.on{background:var(--primary-fill);color:#fff;}'
        +'#scp-view .scp-sortbar{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 6px;}'
        +'#scp-view .scp-yearpick select{background:var(--input-bg);color:var(--text-main);border:1px solid rgba(128,128,128,0.25);border-radius:8px;font-size:12px;font-weight:600;padding:5px 8px;cursor:pointer;outline:none;}'
        +'#scp-view .scp-sortbtn{display:inline-flex;align-items:center;gap:6px;background:var(--input-bg);color:var(--text-main);border:1px solid rgba(128,128,128,0.25);border-radius:8px;font-size:12px;font-weight:600;padding:5px 10px;cursor:pointer;}'
        +'#scp-view .scp-sortbtn:hover{border-color:var(--primary-color);color:var(--primary-color);}'
        +'#scp-view .scp-sortbtn[data-sort="desc"],#scp-view .scp-sortbtn[data-sort="asc"]{color:var(--primary-color);border-color:var(--primary-color);}'
        /* (#R122) time-series year-range control */
        +'#scp-view .scp-tsrange{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 8px;padding:6px 8px;background:var(--input-bg);border:1px solid rgba(128,128,128,0.2);border-radius:9px;font-size:12px;}'
        +'#scp-view .scp-tsrange .scp-tsl{color:var(--text-muted);font-weight:600;}'
        +'#scp-view .scp-tsrange select{background:var(--card-bg);color:var(--text-main);border:1px solid rgba(128,128,128,0.25);border-radius:7px;font-size:12px;padding:4px 6px;cursor:pointer;outline:none;}'
        +'#scp-view .scp-tsrange .scp-tsdash{color:var(--text-muted);}'
        +'#scp-view .scp-tsrange #scp-tsreset{margin-left:auto;background:var(--card-bg);border:1px solid rgba(128,128,128,0.25);color:var(--text-main);border-radius:7px;font-size:11.5px;font-weight:600;padding:4px 10px;cursor:pointer;}'
        +'#scp-view .scp-tsrange #scp-tsreset:hover{border-color:var(--primary-color);color:var(--primary-color);}'
        /* (#R71) bars: FIXED name + value columns so every track is the same length ("長さが統一されていなくて
           気持ち悪い"); absolute-positioned fills allow a true 0 axis (bars grow left/right from the line). */
        +'#scp-view .scp-bars{display:flex;flex-direction:column;gap:5px;margin:4px 0 10px;}'
        +'#scp-view .scp-brow{display:flex;align-items:center;gap:8px;font-size:12px;}'
        +'#scp-view .scp-bnm{flex:0 0 128px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-main);}'
        +'#scp-view .scp-btrack{flex:1;height:14px;border-radius:7px;background:var(--input-bg);overflow:hidden;display:block;position:relative;}'
        +'#scp-view .scp-bfill{position:absolute;top:0;bottom:0;border-radius:4px;transition:width .35s ease,left .35s ease;}'
        +'#scp-view .scp-zline{position:absolute;top:-1px;bottom:-1px;width:1.5px;background:var(--text-muted);opacity:0.65;z-index:calc(var(--z-inset) + 1);}'
        +'#scp-view .scp-bval{flex:0 0 104px;font-size:11.5px;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums;}'
        +'#scp-view .scp-fill{color:var(--primary-color);font-weight:700;cursor:help;}'
        +'#scp-view .scp-secl{font-weight:700;}'
        +'#scp-view .scp-focus{margin-left:auto;border:1px solid rgba(128,128,128,0.28);background:transparent;color:var(--text-muted);border-radius:8px;font-size:10.5px;padding:2.5px 8px;cursor:pointer;}'
        +'#scp-view .scp-onmap{margin-left:auto;border:1px solid rgba(128,128,128,0.28);background:transparent;color:var(--text-muted);border-radius:8px;font-size:10.5px;padding:2.5px 8px;cursor:pointer;}'
        +'#scp-view .scp-onmap:hover{color:var(--primary-color);border-color:var(--primary-color);}'
        +'#scp-view .scp-onmap ~ .scp-focus{margin-left:0;}'
        +'#scp-view .scp-onmapnote{flex-basis:100%;order:9;}'
        +'#scp-view .scp-focus:hover{color:var(--primary-color);border-color:var(--primary-color);}'
        +'#scp-view #scp-fx .ts-wrap svg{height:240px !important;}'
        /* (#R71) grouped indicator picker ("指標選択画面が煩雑") */
        +'#scp-view .scp-mtog{display:inline-flex;align-items:center;gap:4px;border:1px solid rgba(128,128,128,0.3);background:var(--input-bg);color:var(--text-main);border-radius:10px;font-size:15px;font-weight:600;padding:5px 6px;cursor:pointer;margin:0;align-self:center;white-space:nowrap;transition:background .13s,border-color .13s,color .13s;}'   /* (#R107/#R108/#R110) single line, no wrap; larger text (14→15) */
        /* (#R107) count reserves a constant 2-digit width so the button never changes size / re-flows as indicators are toggled */
        +'#scp-view .scp-mtog .scp-mcount{font-weight:500;color:var(--text-muted);font-variant-numeric:tabular-nums;display:inline-block;min-width:2.9em;text-align:right;}'
        /* (#R107) Indicators button turns primary-blue while its cloud is expanded */
        +'#scp-view .scp-mtog.open{background:var(--primary-fill);border-color:var(--primary-fill);color:#fff;}'
        +'#scp-view .scp-mtog.open .scp-mcount{color:rgba(255,255,255,0.85);}'
        /* (#R107) "灰色枠から白枠に" — the mode segment + the Indicators toggle get a WHITE frame in dark mode (matching
           the R105 indicator pills); the expanded (blue) Indicators button keeps its primary border. */
        +'[data-theme="dark"] #scp-view .scp-modes,[data-theme="dark"] #scp-view .scp-mtog:not(.open){border-color:rgba(255,255,255,0.85);}'
        +'[data-theme="dark"] #scp-view .scp-m{border-color:rgba(255,255,255,0.85);}'   /* (#R105) dark-mode indicator pill border → white */
        +'#scp-view .scp-mcat{width:100%;font-size:10.5px;color:var(--text-muted);font-weight:700;letter-spacing:.03em;margin:7px 0 1px;}'
        +'#scp-view .scp-ttools{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:2px 0 8px;}'
        +'#scp-view .scp-ttools button,#scp-view .scp-ttools select{height:28px;border-radius:8px;border:1px solid rgba(128,128,128,0.3);background:var(--input-bg);color:var(--text-main);font-size:11.5px;padding:0 10px;cursor:pointer;outline:none;}'
        +'#scp-view .scp-ttools button:hover{border-color:var(--primary-color);color:var(--primary-color);}'
        +'#scp-view .scp-xl th.scp-h{cursor:pointer;user-select:none;background:var(--input-bg);position:sticky;top:0;}'
        +'#scp-view .scp-xl th.scp-h:hover{color:var(--primary-color);}'
        +'#scp-view .scp-xl th.scp-rowh{text-align:left;cursor:grab;}'
        +'#scp-view .scp-xl td{font-variant-numeric:tabular-nums;min-width:84px;text-align:right;}'
        +'#scp-view .scp-xl td,#scp-view .scp-xl th{padding:7px 8px;}'
        +'#scp-view .scp-xl th.scp-rowh{max-width:118px;overflow:hidden;text-overflow:ellipsis;}'
        +'#scp-view .scp-xl th.scp-h[data-ax="col"]{text-align:right;}'
        +'#scp-view .scp-colsrc{display:block;font-size:9.5px;font-weight:400;color:var(--text-muted);opacity:0.8;margin-top:1px;}'
        +'#scp-view .scp-yr{color:var(--text-muted);font-size:9.5px;opacity:0.72;font-weight:400;}'
        /* (#R79e) the bar chart was crushing in a narrow Countries WINDOW ("countriesウィンドウの幅によっては
           つぶれてしまう") because the name(118)+value(112) columns are fixed and the old media query keys off the
           VIEWPORT, not the window. Make the bars respond to the CONTAINER width: shrink the columns as it
           narrows, then stack (name on its own line, bar+value below) so the bar always has room. */
        +'#scp-view{container-type:inline-size;}'
        +'@container (max-width:430px){ #scp-view .scp-bnm{flex-basis:112px;} #scp-view .scp-bval{flex-basis:92px;font-size:10.5px;} }'   /* (countries-companies) measured at the 350 px sidebar: 94 px cut «United Kingdom» to «United King…» even with the short name; the track keeps ~130 px */
        +'@container (max-width:340px){ #scp-view .scp-brow{flex-wrap:wrap;gap:2px 8px;} #scp-view .scp-bnm{flex:1 1 100%;} #scp-view .scp-btrack{flex:1 1 62%;min-width:70px;} #scp-view .scp-bval{flex:0 0 auto;text-align:left;} }'
        /* (#R106) NARROW compare view (the ws Countries window is ~270 px): compact the mode segment + Indicators
           toggle so "Bar chart | Time-series | Table" + Indicators still fit on ONE row ("一列に"). The Indicators
           WORD collapses to just its count, the mode buttons tighten — full labels return in a wider view. */
        /* (#R107) NARROW compare view (the ~270 px ws Countries window): the Indicators WORD stays visible ("Indicators
           n/m" required), so tighten the MODE buttons + the toggle instead to keep everything on ONE row. */
        /* (#R111) The mode row + Indicators toggle are AUTO-FIT to the largest one-line font PER LANGUAGE & width by
           _fitModeFont() (inline styles, incl. workspace-mode's narrow ~274px Countries pane). These @container tiers
           are only the pre-JS / no-JS FALLBACK, sized to the WORST case (ES/RU labels are the LONGEST — the R110 tiers
           were sized for DE/EN and actually wrapped ES/RU) so the row never wraps even before the JS runs; JS then
           enlarges the shorter languages (JP fits ~13px in a 274px ws pane vs the old 10.5px). */
        +'@container (max-width:395px){ #scp-view .scp-modes button{font-size:13.5px;} #scp-view .scp-mtog{font-size:13.5px;} }'
        +'@container (max-width:360px){ #scp-view .scp-modes button{font-size:12px;} #scp-view .scp-mtog{font-size:12px;} }'
        +'@container (max-width:335px){ #scp-view .scp-modes button{font-size:11px;} #scp-view .scp-mtog{font-size:11px;} #scp-view .scp-mtog .scp-mcount{min-width:2.5em;} }'
        +'@container (max-width:313px){ #scp-view .scp-modes button{font-size:10.5px;} #scp-view .scp-mtog{font-size:10.5px;} #scp-view .scp-mtog .scp-mcount{min-width:2.4em;} }'
        +'@container (max-width:292px){ #scp-view .scp-modes button{font-size:9.5px;} #scp-view .scp-mtog{font-size:9.5px;} #scp-view .scp-mtog .scp-mcount{min-width:2.2em;} }'
        +'@media'+window.IntMapDevice.COMPACT+'{ #scp-view .ts-wrap svg{height:150px !important;} #scp-view .scp-tbl{font-size:10.5px;} #scp-view .scp-bnm{flex-basis:96px;} }';
      document.head.appendChild(st); }
      /* render INSIDE the country-list area — no popup. (#R79c) ROOT CAUSE of "比較機能死んでんぞ": the
         comparison mounted into #live-news-feed, but the country list moved to #countries-feed at the R78e
         split — so #scp-view rendered into the NEWS feed (hidden in the Stats tab, and in workspace mode it is
         the hidden News window → the comparison was invisible). Mount into #countries-feed (same element
         renderStats + the back button use). In workspace mode there are no tabs, so don't click the Stats tab. */
      if(!document.body.classList.contains('ws-mode')){ try{ const bs=document.getElementById('btn-stats'); if(bs&&!bs.classList.contains('active')) bs.click(); }catch(_){} }
      const feed=document.getElementById('countries-feed')||document.getElementById('live-news-feed'); if(!feed) return null;
      feed.innerHTML='';
      host=document.createElement('div'); host.id='scp-view'; feed.appendChild(host);
      /* (#R111) re-fit the mode-row font whenever the pane resizes (esp. dragging a workspace-mode Countries window) */
      try{ if('ResizeObserver' in window){ new ResizeObserver(()=>_fitModeFontSoon()).observe(host); } }catch(_){}
      /* (#R101) hide the outer "Filter countries…" box while comparing — the compare view has its own add-country
         search, so the top filter is redundant. Restored by the Back button.
         (#R102) in workspace mode a `!important` show-rule (body.ws-mode .ws-countries #countries-search-bar) beat the
         inline display:none, so the box stayed ("変化なし"). Add a `scp-open` body class + a higher-specificity CSS
         override (see ws-style) so it truly hides in BOTH modes. */
      try{ document.body.classList.add('scp-open'); }catch(_){}
      try{ ['countries-search-bar','sidebar-search-bar'].forEach(id=>{ const e=document.getElementById(id); if(e&&e.dataset.scpPrevDisp===undefined){ e.dataset.scpPrevDisp=e.style.display||''; e.style.display='none'; } }); }catch(_){}
      /* (#R105) compact STICKY header: [Back] + title on one row, then the view modes, then the Indicators pulldown —
         all pinned to the top so they stay reachable while the chart/table scrolls. */
      const _backArr='<svg class="scp-backarr" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>';
      host.innerHTML='<div class="scp-stickhead">'
          +'<div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;">'
            +'<button class="scp-back">'+_backArr+LL('Back to statistics','統計一覧へ戻る','Zurück zur Statistik','Назад к статистике','Volver a estadísticas')+'</button>'
            +'<div class="scp-cmptitle">'+LL('Compare countries','国を比較','Länder vergleichen','Сравнение стран','Comparar países')+' <span class="scp-cmpsub">'+LL('(up to 10)','（最大10か国）','(bis zu 10)','(до 10)','(hasta 10)')+'</span></div>'
          +'</div>'
          /* (#R106) view modes (Bar chart | Time-series | Table) + the Indicators pulldown on ONE row per request
             ("Bar chart/Time-series/Table, Indicatorsは一列に") */
          +'<div class="scp-ctrlrow">'
            +'<div id="scp-modes" class="scp-modes">'
              +'<button data-m="bar">'+LL('Bar chart','棒グラフ','Balken','Столбцы','Barras')+'</button>'
              +'<button data-m="ts">'+LL('Time-series','時系列','Zeitreihen','Динамика','Series temporales')+'</button>'
              +'<button data-m="table">'+LL('Table','表','Tabelle','Таблица','Tabla')+'</button>'
            +'</div>'
            /* (#R71) indicators live behind ONE compact toggle; the cloud itself is grouped by category */
            +'<button class="scp-mtog" id="scp-mtog"></button>'
          +'</div>'
          /* (#R106) the indicator cloud lives INSIDE the sticky header (was floating at the top of the non-sticky
             body — "Indicatorsの選択肢はスティックではないほうの上部に表示されてしまう"). */
          +'<div class="scp-metrics" id="scp-metrics" style="display:none;"></div>'
        +'</div>'
        +'<div id="scp-chips" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;"></div>'
        +'<div style="position:relative;"><div style="display:flex;gap:6px;align-items:stretch;"><input class="scp-add" id="scp-add" autocomplete="off" style="flex:1;min-width:0;" placeholder="'+LL('Search & add countries…','国を検索して追加…','Länder suchen & hinzufügen…','Найти и добавить страны…','Buscar y añadir países…')+'"><button id="scp-pick" class="scp-pickbtn" type="button" title="'+LL('Pick a country on the map','地図で国をクリックして追加','Land auf der Karte wählen','Выбрать страну на карте','Elegir país en el mapa')+'" aria-label="'+LL('Pick a country on the map','地図で国をクリックして追加','Land auf der Karte wählen','Выбрать страну на карте','Elegir país en el mapa')+'"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><line x1="12" y1="1.5" x2="12" y2="4.5"/><line x1="12" y1="19.5" x2="12" y2="22.5"/><line x1="1.5" y1="12" x2="4.5" y2="12"/><line x1="19.5" y1="12" x2="22.5" y2="12"/></svg></button></div><div id="scp-list"></div></div>'
        +'<div id="scp-timebanner" class="stats-timebanner" style="display:none;"></div>'
        +'<div id="scp-body" style="margin-top:6px;"></div>';
      host.querySelector('.scp-back').onclick=()=>{ try{ _endPick(); }catch(_){} try{ clearMap(); }catch(_){}   /* (#R94h) leaving the comparison clears the map colouring */
        /* (#R101) restore the outer "Filter countries…" box that was hidden while comparing */
        try{ document.body.classList.remove('scp-open'); }catch(_){}
        try{ ['countries-search-bar','sidebar-search-bar'].forEach(id=>{ const e=document.getElementById(id); if(e&&e.dataset.scpPrevDisp!==undefined){ e.style.display=e.dataset.scpPrevDisp; delete e.dataset.scpPrevDisp; } }); }catch(_){}
        try{ const v0=document.getElementById('scp-view'); if(v0) v0.remove(); host=null; if(typeof renderStats==='function') renderStats(typeof searchVal==='function'?searchVal():''); }catch(_){} };
      host.querySelectorAll('#scp-modes button').forEach(b=>{ b.onclick=()=>{ const m=b.getAttribute('data-m'); if(m===mode) return; mode=m; render(); }; });
      try{ if(typeof renderCompareFixed==='function') setTimeout(renderCompareFixed,0); }catch(_){}   /* hide the selection dock while the comparison owns the feed */
      /* (#R64) real picker: type-to-filter list with flags + check state; click toggles; Enter adds the first
         match; closes on outside click. */
      const addI=host.querySelector('#scp-add'), listEl=host.querySelector('#scp-list');
      const openList=()=>{ listEl.style.display='block'; refreshList(); };
      const closeList=()=>{ listEl.style.display='none'; };
      function refreshList(){ const qRaw=addI.value.trim(), q=qRaw.toLowerCase();
        const items=cList().filter(c=>{ if(!q) return true; const s2=countryStats[c.code]||{};
          return c.name.toLowerCase().indexOf(q)>=0||(s2.nameEn||'').toLowerCase().indexOf(q)>=0||(s2.nameJp||'').indexOf(qRaw)>=0; }).slice(0,300);
        listEl.innerHTML=items.map(c=>{ const s2=countryStats[c.code]||{}; const on=codes.indexOf(c.code)>=0;
          return '<div class="scp-cr'+(on?' sel':'')+'" data-c="'+esc(c.code)+'"><span style="width:20px;text-align:center;">'+window.IntMapSafe.flag(s2.flag)+'</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;">'+esc(c.name)+'</span>'+(on?'<span style="color:var(--primary-color);font-weight:700;">✓</span>':'')+'</div>'; }).join('')
          ||'<div style="padding:8px 10px;color:var(--text-muted);font-size:11.5px;">'+LL('No match','該当なし','Kein Treffer','Нет совпадений','Sin coincidencias')+'</div>';
        listEl.querySelectorAll('.scp-cr').forEach(r=>{ r.onmousedown=(e)=>{ e.preventDefault(); const cd=r.getAttribute('data-c');
          if(codes.indexOf(cd)>=0) codes=codes.filter(x=>x!==cd);
          else { if(codes.length>=10){ try{ imToast(LL('Maximum 10 countries','最大10か国です','Maximal 10 Länder','Максимум 10 стран','Máximo 10 países')); }catch(_){} return; } codes.push(cd); }
          render(); setTimeout(()=>{ try{ const a2=host&&host.querySelector('#scp-add'); if(a2){ a2.focus(); const l2=host.querySelector('#scp-list'); if(l2){ l2.style.display='block'; } } }catch(_){} },0); }; }); }
      addI.addEventListener('input',openList); addI.addEventListener('focus',openList);
      addI.addEventListener('keydown',e=>{ if(e.key==='Escape'){ closeList(); } if(e.key==='Enter'){ e.preventDefault();
        const first=listEl.querySelector('.scp-cr:not(.sel)'); if(first){ const cd=first.getAttribute('data-c'); if(codes.length<10&&codes.indexOf(cd)<0){ codes.push(cd); addI.value=''; render(); } } } });
      document.addEventListener('mousedown',e=>{ try{ if(host&&!host.contains(e.target)) closeList(); else if(host&&!e.target.closest('#scp-list')&&e.target!==addI) closeList(); }catch(_){} });
      host.__refreshList=refreshList;
      /* (#R86) pick-on-map button — wired here so it survives panel rebuilds; reflects the current pick state */
      const pickBtn=host.querySelector('#scp-pick'); if(pickBtn){ pickBtn.classList.toggle('on',_picking); pickBtn.onclick=()=>{ _setPick(!_picking); }; }
      return host; }
    /* (#R86) "地図上でクリックした国を比較に追加" — press ◎, then click countries on the globe. Continuous until pressed
       again / Esc / 10 reached / the panel closes. Resolves the click to a country via turf point-in-polygon (countryGeo). */
    let _picking=false, _pickBound=false, _pickKey=null;
    function _pickResolve(lngLat){
      /* (#R122) while the time machine is travelling, resolve a map click to the ERA polygon / historical entity at
         that point (e.g. click the USSR's territory in 1960 → add the Soviet Union), not the modern country that sits
         there today ("昔の年代でも、地図クリック国選択…現在は強制的に現行国家が選択される"). Falls back to the modern
         country when there is no era entity with comparable data there. */
      try{ const TB=window.IntMapTimeBorders;
        if(TB&&TB.active&&TB.active()&&GE().hasRenderer()&&GE().hasRenderer()){
          /* (#R123) resolve the era entity at the click from the ERA polygon FeatureCollection via point-in-polygon
             FIRST — queryRenderedFeatures on imtb-fill only sees what is CURRENTLY painted, so if the era layer
             hadn't finished rendering the pick fell through to the modern countryGeo below ("国境線と国家は昔なのに、
             クリック判定は現在の国境になっている"). The FC is authoritative regardless of render timing. */
          let nm=null;
          /* (#R129) pick the SMALLEST-area containing feature, not the first — simplified era polygons can OVERLAP at
             borders (a big neighbour listed earlier would win a first-match and mis-resolve a border click, e.g. a
             Polish-Kresy click grabbing the USSR polygon). Matches the popup path's majority/smallest-area logic. */
          try{ const fc=TB.currentFC&&TB.currentFC(); if(fc&&fc.features&&typeof turf!=='undefined'){ const tp=turf.point([lngLat.lng,lngLat.lat]); let bestA=Infinity;
            for(const f of fc.features){ try{ if(f.geometry&&turf.booleanPointInPolygon(tp,f)){ const bb=turf.bbox(f); const a=(bb[2]-bb[0])*(bb[3]-bb[1]); if(a<bestA){ bestA=a; nm=f.properties&&(f.properties.NAME||f.properties.name); } } }catch(_){} } } }catch(_){}
          if(!nm){ try{ const pt=_GE().coords.project([lngLat.lng,lngLat.lat]); const hit=_GE().coords.queryRenderedFeatures(pt,{layers:['imtb-fill']}); nm=hit&&hit.length&&hit[0].properties&&(hit[0].properties.NAME||hit[0].properties.name); }catch(_){} }
          /* (#R125) COASTAL near-miss rescue: simplified era coastlines can exclude a shoreline city (Istanbul sits
             outside the 1914 Ottoman polygon), so the PIP above finds nothing and the pick used to fall through to
             the MODERN borders ("クリック判定は現在の国境…まだ不完全"). Snap to the era feature whose ring passes
             closest to the click (vertex distance, ≤0.7°) — never a cross-country jump. */
          if(!nm){ try{ const fc2=TB.currentFC&&TB.currentFC(); if(fc2&&fc2.features){ let bd=0.7,bn=null;
            const scan=(cs,f)=>{ if(typeof cs[0]==='number'){ const dx=(cs[0]-lngLat.lng)*Math.cos(lngLat.lat*Math.PI/180), dy=cs[1]-lngLat.lat; const d=Math.hypot(dx,dy); if(d<bd){ bd=d; bn=f.properties&&(f.properties.NAME||f.properties.name); } } else cs.forEach(c2=>scan(c2,f)); };
            for(const f of fc2.features){ try{ if(!f.geometry) continue; const bb=turf.bbox(f); if(lngLat.lng<bb[0]-0.8||lngLat.lng>bb[2]+0.8||lngLat.lat<bb[1]-0.8||lngLat.lat>bb[3]+0.8) continue; scan(f.geometry.coordinates,f); }catch(_){} }
            if(bn) nm=bn; } }catch(_){} }
          if(nm&&TB.resolveHist){ const R=TB.resolveHist(nm,lngLat);
            if(R&&R.code&&countryStats[R.code]) return {code:R.code};
            /* the click landed on a REAL era entity that has no comparable time-series data — do NOT silently snap
               to the modern country that sits there today. Report it honestly instead. */
            if(R&&R.name) return {code:'', eraNoData:true, eraName:R.name}; }
          /* (#R132) TRAVELLING but the era polygon couldn't be resolved (FC loading / coastline gap): report honestly.
             NEVER fall through to the modern countryGeo below — that IS the reported "クリック判定が現在の国境になっている". */
          const _fcReady=(function(){ try{ const fc=TB.currentFC&&TB.currentFC(); return !!(fc&&fc.features&&fc.features.length); }catch(_){ return false; } })();
          return _fcReady?{code:''}:{code:'', eraLoading:true};
        } }catch(_){}
      try{ const cg=window.countryGeo; if(cg&&cg.features&&typeof turf!=='undefined'){ const pt=turf.point([lngLat.lng,lngLat.lat]); for(const f of cg.features){ try{ if(turf.booleanPointInPolygon(pt,f)) return {code:resolveCountryId(f)}; }catch(_){} } } }catch(_){} return {code:''}; }
    function _pickClick(e){ if(!_picking) return;
      if(!host||!document.body.contains(host)){ _setPick(false); return; }   /* panel gone → stop picking */
      const res=_pickResolve(e.lngLat)||{};
      if(res.eraNoData){ try{ imToast(LL('No comparable data for '+res.eraName+' in this era','「'+res.eraName+'」はこの年代の比較データがありません','Keine Vergleichsdaten für '+res.eraName+' in dieser Epoche','Нет данных для «'+res.eraName+'» в эту эпоху','Sin datos comparables para '+res.eraName+' en esta época')); }catch(_){} return; }
      if(res.eraLoading){ try{ imToast(LL('Era borders are still loading here — click again in a moment','この年代の国境を読み込み中です。少し後にもう一度クリックしてください','Epochengrenzen laden noch — gleich erneut klicken','Границы эпохи ещё загружаются — кликните ещё раз','Los límites de la época aún se cargan — haz clic de nuevo')); }catch(_){} return; }
      const cd=res.code;
      if(!cd){ try{ imToast(LL('Click on a country (land)','国（陸地）をクリックしてください','Auf ein Land klicken','Кликните по суше (страна)','Haz clic en un país')); }catch(_){} return; }
      const nm=cName(_cs(cd))||cd;
      /* (#R124) re-clicking a country already in the set DESELECTS it — a true toggle ("再クリックで選択解除").
         The 10-country cap only blocks ADDING, so a deselect always works even when the set is full. */
      const idx=codes.indexOf(cd);
      if(idx>=0){ codes.splice(idx,1); try{ render(); }catch(_){} try{ imToast('− '+nm); }catch(_){} return; }
      if(codes.length>=10){ try{ imToast(LL('Maximum 10 countries','最大10か国です','Maximal 10 Länder','Максимум 10 стран','Máximo 10 países')); }catch(_){} return; }
      codes.push(cd); try{ render(); }catch(_){} try{ imToast('✓ '+nm); }catch(_){} }
    function _setPick(on){ _picking=!!on; window.__scpPick=_picking;
      const b=host&&host.querySelector('#scp-pick'); if(b) b.classList.toggle('on',_picking);
      try{ _GE().render.setCursor(_picking?'crosshair':''); }catch(_){}
      if(_picking&&!_pickBound){ try{ _EV().on('click',_pickClick); _pickBound=true; }catch(_){} }
      if(_picking&&!_pickKey){ _pickKey=(ev)=>{ if(ev.key==='Escape') _setPick(false); }; try{ document.addEventListener('keydown',_pickKey); }catch(_){} }
      else if(!_picking&&_pickKey){ try{ document.removeEventListener('keydown',_pickKey); }catch(_){} _pickKey=null; }
      if(_picking){ try{ imToast(LL('Click a country on the map to add it','地図で国をクリックすると比較に追加されます','Land auf der Karte anklicken zum Hinzufügen','Кликните страну на карте, чтобы добавить','Haz clic en un país del mapa para añadirlo')); }catch(_){} } }
    function _endPick(){ try{ _setPick(false); }catch(_){} }
    function chipRow(){ const w=host&&host.querySelector('#scp-chips'); if(!w) return; w.innerHTML='';
      codes.forEach((cd,i)=>{ const s2=_cs(cd); const el=document.createElement('span'); el.className='scp-chip';
        el.innerHTML='<span class="scp-dot" style="background:'+PAL[i]+';"></span>'+(s2.flag?window.IntMapSafe.flag(s2.flag)+' ':'')+'<span title="'+esc(cName(s2)||cd)+'">'+esc(shortName(cd))+'</span><span class="scp-x" role="button" tabindex="0" aria-label="'+LL('remove','削除','Entfernen','Удалить','Quitar')+'" title="'+LL('remove','削除','Entfernen','Удалить','Quitar')+'">×</span>';
        el.querySelector('.scp-x').onclick=()=>{ codes=codes.filter(x=>x!==cd); render(); }; w.appendChild(el); });
      try{ paintOnMap(); }catch(_){} }   /* (#R83) keep the map fill in sync with the current selection */
    /* (#R71) grouped picker behind a single toggle ("指標選択画面が煩雑になっている。ごちゃごちゃ") */
    let mOpen=false;
    function metricRow(){ const w=host&&host.querySelector('#scp-metrics'); if(!w) return; w.innerHTML='';
      const tog=host.querySelector('#scp-mtog');
      /* (#R107) always "Indicators n/m" (word kept, never a bare number), NO ⌃/⌄ chevron, constant width (the count
         reserves 2-digit space so it never re-flows), single line. */
      const _mtogHTML=()=>'<span class="scp-mtoglbl">'+LL('Indicators','指標を選択','Kennzahlen','Показатели','Indicadores')+'</span> <span class="scp-mcount">'+sel.size+'/'+IND.length+'</span>';
      if(tog){ tog.innerHTML=_mtogHTML(); tog.classList.toggle('open',mOpen);   /* (#R107) blue while expanded */
        tog.onclick=()=>{ mOpen=!mOpen; w.style.display=mOpen?'flex':'none'; tog.innerHTML=_mtogHTML(); tog.classList.toggle('open',mOpen); };
        w.style.display=mOpen?'flex':'none'; }
      CATORD.forEach(cat=>{ const inds=IND.filter(i2=>(INDCAT[i2.k]||'base')===cat); if(!inds.length) return;
        const h=document.createElement('div'); h.className='scp-mcat'; const cl=CATL[cat]; h.textContent=LL(cl[0],cl[1],cl[2],cl[3],cl[4]); w.appendChild(h);
        inds.forEach(ind=>{ const b=document.createElement('button'); b.className='scp-m'+(sel.has(ind.k)?' on':''); b.textContent=LL(ind.l[0],ind.l[1],ind.l[2],ind.l[3],ind.l[4]);
          b.onclick=()=>{ if(!indOrder) indOrder=IND.filter(i2=>sel.has(i2.k)).map(i2=>i2.k);
            if(sel.has(ind.k)){ sel.delete(ind.k); indOrder=indOrder.filter(k2=>k2!==ind.k); }
            else { sel.add(ind.k); indOrder.push(ind.k); }
            render(); }; w.appendChild(b); }); }); }
    /* (#R70) selected indicators in the USER'S order (table columns are drag-reorderable) */
    function orderedInds(){ const ks=(indOrder&&indOrder.length)?indOrder.filter(k2=>sel.has(k2)):IND.filter(i2=>sel.has(i2.k)).map(i2=>i2.k);
      return ks.map(k2=>IND.find(i2=>i2.k===k2)).filter(Boolean); }
    /* multi-country chart with a shared crosshair (values for EVERY country at the hovered year) */
    const CW=760, CH=120;
    /* (#R71) hh = pixel height override (the focus view uses a LARGE chart); a dashed 0-axis gridline is
       drawn whenever the value range crosses zero ("0の位置に補助線があった方が見やすい"). */
    /* (countries-companies) a FEW round values across [lo,hi] — the axis a reader can actually read off
       («縦軸には少数の目盛りと薄い補助線»). 1/2/5 × 10^n steps, about three of them. */
    function _niceTicks(lo,hi,want){ const span=hi-lo; if(!(span>0)||!isFinite(span)) return [];
      const raw=span/(want||3), p=Math.pow(10,Math.floor(Math.log10(raw))), m=raw/p, step=(m<1.5?1:m<3?2:m<7?5:10)*p;
      const out=[]; for(let v=Math.ceil(lo/step)*step; v<=hi+step*1e-9; v+=step) out.push(Math.abs(v)<step*1e-9?0:v); return out; }
    function mChart(ind,serMap,hh){ const _lo=(tsFrom!=null?tsFrom:-Infinity), _hi=(tsTo!=null?tsTo:Infinity);
      const entries=codes.map((cd,i)=>({cd,i,s:(serMap[cd]||[]).filter(p=>p.y>=_lo&&p.y<=_hi)})).filter(e=>e.s&&e.s.length>1);   /* (#R122) clip to the chosen year window */
      if(!entries.length) return html`<div style="color:var(--text-muted);font-size:11px;padding:2px 0 8px;">${LL('No time-series available','時系列データなし','Keine Zeitreihe','Нет динамики','Sin series')}${tsFrom!=null||tsTo!=null?(' ('+(tsFrom!=null?tsFrom:'…')+'–'+(tsTo!=null?tsTo:'…')+')'):''}</div>`;
      let y0=Infinity,y1=-Infinity,v0=Infinity,v1=-Infinity;
      entries.forEach(e=>e.s.forEach(p=>{ if(p.y<y0)y0=p.y; if(p.y>y1)y1=p.y; if(p.v<v0)v0=p.v; if(p.v>v1)v1=p.v; }));
      /* (#R108) SIGNED indicators (any negative value present) get a 0 guide line in the TIME-SERIES too, matching the
         bar chart's 0-axis ("Time-seriesには0の場所に補助線を…プラスマイナス系指標のように") — force 0 into the value
         range so the baseline is always visible. */
      /* (#R109) SIGNED-capable indicators (growth / inflation / current account / FDI — ind.signed) ALWAYS include 0.
         (#R111) and now, like the single-country 時系列グラフ, EVERY indicator gets the 0 baseline ("数値が0の場所に
         補助線を引いて") — all-positive data extends down to 0 unless it is a near-constant high band (min within 10%
         of max), where a 0 baseline would crush the traces. */
      const _tsNeg=ind.signed||entries.some(e=>e.s.some(p=>p.v<0))||(v0>=0&&v1>0&&v0<v1*0.9);
      if(_tsNeg){ v0=Math.min(v0,0); v1=Math.max(v1,0); }
      const padL=8,padR=8,padT=10,padB=16; const X=y=>padL+((y-y0)/((y1-y0)||1))*(CW-padL-padR), Y=v=>padT+(1-(v-v0)/((v1-v0)||1))*(CH-padT-padB);
      const paths=[]; const meta=[];
      const ticks=_niceTicks(v0,v1,3); const tickLbls=[];
      ticks.forEach(t=>{ if(t===0) return; const ty=Y(t); paths.push(html`<line x1="${padL}" x2="${CW-padR}" y1="${ty.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="var(--text-muted)" stroke-width="1" opacity="0.16" vector-effect="non-scaling-stroke"/>`); });
      ticks.forEach(t=>{ tickLbls.push(html`<span class="scp-tick" style="top:${(Y(t)/CH*100).toFixed(2)}%;">${ind.fmt(t)}</span>`); });
      if(v0<=0&&v1>=0&&(v1-v0)>0){ const zy=Y(0).toFixed(1); paths.push(html`<line x1="${padL}" x2="${CW-padR}" y1="${zy}" y2="${zy}" stroke="var(--text-muted)" stroke-width="1" stroke-dasharray="4 4" opacity="0.55" vector-effect="non-scaling-stroke"/>`); }
      entries.forEach(e=>{ let d=''; const pts=[]; e.s.forEach((p,j)=>{ const x=X(p.y),y=Y(p.v); d+=(j?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)+' '; pts.push([p.y,+x.toFixed(1),+y.toFixed(1),ind.fmt(p.v)]); });
        paths.push(html`<path d="${d}" fill="none" stroke="${PAL[e.i]}" stroke-width="2" vector-effect="non-scaling-stroke"/>`); meta.push({i:e.i,cd:e.cd,pts}); });
      const hpx=hh||110;
      /* (#R84) year labels moved OUT of the SVG — with preserveAspectRatio="none" the SVG stretches to the
         container width and squashed the <text> ("年号の数字が潰れている"). As crisp HTML they never distort. */
      /* the meta rides a single-quoted attribute: the tag escapes ' as well as " there */
      return html`${[
        html`<div class="ts-wrap scp-chart" style="margin:0 0 10px;position:relative;" data-m='${JSON.stringify(meta)}'>`,
        html`<div class="scp-plot">`,
        html`<svg class="ts-svg" width="100%" viewBox="0 0 ${CW} ${CH}" preserveAspectRatio="none" style="display:block;height:${hpx}px;background:var(--input-bg);border-radius:10px;cursor:crosshair;touch-action:none;">`,
        paths,
        html`<line class="ts-cursor" y1="0" y2="${CH}" stroke="var(--text-muted)" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" style="display:none;"/>`,
        html`</svg>`,
        tickLbls,
        html`</div>`,
        html`<div style="display:flex;justify-content:space-between;font-size:9.5px;color:var(--text-muted);padding:1px 8px 0;font-variant-numeric:tabular-nums;"><span>${y0}</span><span>${y1}</span></div>`,
        html`<div class="ts-tip" style="display:none;position:absolute;pointer-events:none;background:var(--popup-bg);border:1px solid var(--glass-border,rgba(128,128,128,0.25));border-radius:8px;padding:5px 9px;font-size:11px;color:var(--text-main);box-shadow:var(--shadow);white-space:nowrap;z-index:calc(var(--z-inset) + 5);transform:translate(-50%,-104%);line-height:1.5;"></div>`,
        html`</div>`]}`; }
    function wireM(root){ root.querySelectorAll('.scp-chart').forEach(wrap=>{
      const svg=wrap.querySelector('.ts-svg'), cur=wrap.querySelector('.ts-cursor'), tip=wrap.querySelector('.ts-tip');
      let meta=[]; try{ meta=JSON.parse(wrap.getAttribute('data-m')||'[]'); }catch(_){}
      if(!svg||!cur||!tip||!meta.length) return;
      const move=(e)=>{ const r=svg.getBoundingClientRect(); if(!r.width) return; const cx=(e.clientX!=null)?e.clientX:(e.touches&&e.touches[0]?e.touches[0].clientX:null); if(cx==null) return;
        const vx=(cx-r.left)/r.width*CW; let year=null,bd=Infinity,px=0;
        meta.forEach(m=>m.pts.forEach(p=>{ const d=Math.abs(p[1]-vx); if(d<bd){ bd=d; year=p[0]; px=p[1]; } }));
        if(year==null) return; cur.setAttribute('x1',px); cur.setAttribute('x2',px); cur.style.display='';
        const tipRows=[html`<b>${year}</b>`];
        meta.forEach(m=>{ const p=m.pts.find(q=>q[0]===year); if(p){ const s2=countryStats[m.cd]||{}; tipRows.push(html`<br><span style="color:${PAL[m.i]};">●</span> ${cName(s2)||m.cd}: <b>${p[3]}</b>`); } });
        tip.innerHTML=html`${tipRows}`; tip.style.display='block'; const wr=wrap.getBoundingClientRect();
        /* (#R72) keep the tooltip fully INSIDE the panel ("端の方になると端からは隠れて見えなくなってしまう"):
           clamp horizontally to the chart width (it renders translateX(-50%)) and flip it BELOW the crosshair
           when the chart sits so close to the top that the above-anchor tip would be clipped. */
        let lx=(px/CW)*r.width+(r.left-wr.left);
        const tw=tip.offsetWidth||120, th=tip.offsetHeight||40;
        lx=Math.max(tw/2+2, Math.min((wr.width||r.width)-tw/2-2, lx));
        tip.style.left=lx+'px';
        if(wr.top-th<52){ tip.style.top=(r.top-wr.top+r.height-6)+'px'; tip.style.transform='translate(-50%,0)'; }
        else { tip.style.top=(r.top-wr.top+14)+'px'; tip.style.transform='translate(-50%,-104%)'; } };
      const leave=()=>{ cur.style.display='none'; tip.style.display='none'; };
      svg.addEventListener('pointermove',move); svg.addEventListener('pointerdown',move); svg.addEventListener('pointerleave',leave); }); }
    /* (#R94d) build a former state's TIME-SERIES from the successor ISO3 series, over its lifespan only */
    async function _histAddSeries(serMap, ind){
      const hcs=_histCodes(); if(!hcs.length) return;
      const mf=_madField(ind), M=window.IntMapMaddison, useMad=(mf&&M&&M.ready());
      const needW=!_HSUM[ind.k];
      for(const cd of hcs){ const S=_histEntry(cd); if(!S) continue;
        if(useMad){   /* GDP / pop / per-capita time-series from Maddison, over the state's lifespan (empire-estimate fallback via _histMadVal — keeps the series consistent with the bar/table, fixing A-H's 6.84M) */
          const fy2=Math.max(M.minYear,+String(S.from).slice(0,4)), ty2=Math.min(M.maxYear,+String(S.to).slice(0,4)); const out2=[];
          for(let y=fy2;y<=ty2;y++){ const val=_histMadVal(S,mf,y); if(val!=null) out2.push({y,v:val}); }
          if(out2.length) serMap[cd]=out2; continue; }
        const fy=Math.max(1960,+String(S.from).slice(0,4)), ty=Math.min(new Date().getFullYear(),+String(S.to).slice(0,4));
        const rs=await Promise.all(S.succ.map(c=>fetchWB(c,ind.wb))); const byC={}; S.succ.forEach((c,i)=>{ if(rs[i]) byC[c]=rs[i]; });
        let popByC=null;
        if(needW){ const rp=await Promise.all(S.succ.map(c=>fetchWB(c,wbIndicator('pop').code))); popByC={}; S.succ.forEach((c,i)=>{ if(rp[i]) popByC[c]=rp[i]; }); }
        const out=[];
        for(let y=fy;y<=ty;y++){
          if(ind.k==='gdp'&&S.gdpEst&&y>=(S.gdpEstFrom||0)){ out.push({y,v:S.gdpEst*1e9}); continue; }
          let sum=0,num=0,den=0,have=0;
          S.succ.forEach(c=>{ const ser=byC[c]; if(!ser) return; const pt=ser.find(p=>p.y===y); if(!pt||pt.v==null) return;
            if(_HSUM[ind.k]){ sum+=pt.v; have++; } else { const ps=popByC&&popByC[c]; const pp=ps&&ps.find(p=>p.y===y); if(pp&&pp.v){ num+=pt.v*pp.v; den+=pp.v; have++; } } });
          if(have) out.push({y,v:_HSUM[ind.k]?sum:(den?num/den:null)});
        }
        if(out.length) serMap[cd]=out;
      }
    }
    async function blockData(ind){
      /* (#R70) bundled reference indicators — instant, no fetch, single latest point */
      if(ind.fig){ const sm={};   /* y=0 → no writer stated a year; display suppressed */
        codes.forEach(cd=>{ const fg=figure(countryStats[cd],ind.fig); if(fg) sm[cd]=[{y:fg.y||0,v:fg.v}]; });
        return {ind,serMap:sm,srcName:ind.src||'IntMap',imfFail:false,statOnly:true}; }
      /* (#R94e) GDP/pop time-series → Maddison (real 2011 int$) while travelling, matching the bar view & Countries tab */
      const _mf=_madField(ind);
      if(_ttYear()&&_mf&&window.IntMapMaddison){ try{ await window.IntMapMaddison.load(); }catch(_){} }
      if(_ttYear() && _mf && window.IntMapMaddison && window.IntMapMaddison.ready() && _ttYear()<=(window.IntMapMaddison.maxYear||2018)){
        const M=window.IntMapMaddison, serMapM={};
        codes.forEach(cd=>{ const arr=[]; for(let y=M.minYear;y<=M.maxYear;y++){ const v=_madOne(M,_mf,cd,y); if(v!=null) arr.push({y,v:v}); } if(arr.length) serMapM[cd]=arr; });
        await _histAddSeries(serMapM, ind);
        return {ind,serMap:serMapM,srcName:'Maddison Project',imfFail:false,real:true}; }
      /* (#R63) source is PER-INDICATOR; IMF only where a real IMF series exists for it */
      const wantImf=(ind.imf&&srcSel[ind.k]==='imf');
      let serMap={}, srcName='World Bank', imfFail=false;
      if(wantImf){ const im=await fetchIMF(ind.imf,codes,ind.imfScale); if(im){ serMap=im; srcName='IMF WEO'; } else imfFail=true; }
      if(!Object.keys(serMap).length){ const rs=await Promise.all(codes.map(cd=>fetchWB(cd,ind.wb))); codes.forEach((cd,i)=>{ if(rs[i]) serMap[cd]=rs[i]; }); srcName='World Bank'; }
      await _histAddSeries(serMap, ind);
      return {ind,serMap,srcName,imfFail}; }
    /* shared block header: label · WB⇄IMF switch · source · 詳細 (focus) button */
    function secHtml(ind,srcName,extra,hideFocus,mixed){ const lbl=LL(ind.l[0],ind.l[1],ind.l[2],ind.l[3],ind.l[4]);
      /* (#R109) the WB/IMF toggle only shows for years IMF WEO actually covers (~1980+; earlier years are World-Bank /
         Maddison only) — "利用可能年度のみ表示". Deep-past travel hides it and shows the real source. */
      const _ty=_ttYear();
      const imfOn=srcSel[ind.k]==='imf';
      const sw=(ind.imf && (_ty==null || (_ty>=1980 && _ty<=2030)))
        ?html`<span class="scp-srcsw" data-k="${ind.k}">${imfOn?html`<button data-s="wb">WB</button><button data-s="imf" class="on">IMF</button>`:html`<button data-s="wb" class="on">WB</button><button data-s="imf">IMF</button>`}</span><span class="scp-src">· ${srcName}</span>`
        :html`<span class="scp-src">· ${ind.fig?(ind.src||'IntMap'):srcName||'World Bank'}</span>`;
      /* (safe-dom-template) the focus view hides its own 詳細 button by an attribute the template writes —
         not by a search-and-replace on the finished markup */
      const detT=LL('Details','詳細','Details','Подробно','Detalles'), det=LL('Details','詳細','Details','Подробно','Detalles');   /* the title and the label, as before */
      /* (exploration-flows) «SHOW THIS INDICATOR ON THE MAP» — the map's own layer for the same World Bank series (js/wb-layers.js
         `layerFor` / `showIndicator`, the row the Layers panel and the indicator browser paint), so its legend, its hover and this
         block read one series. Where the values here are not the World Bank's (IMF WEO, a gap-fill) it says so beside the button
         instead of letting the two look alike. The country colours this panel lays on the map are a HIGHLIGHT of which country
         is which, not this indicator; they give way to the layer's fill while it is on (_paintCodes). */
      const WBm=window.IntMapWB, lay=(!ind.fig&&WBm&&typeof WBm.layerFor==='function')?WBm.layerFor(ind.k):null;
      const mapB=lay?html`<button class="scp-onmap" data-k="${ind.k}" title="${LL('Show this indicator on the map (World Bank layer)','この指標を地図に表示（世界銀行のレイヤー）')}">${LL('Show on map','地図に表示')}</button>${((srcName&&srcName!=='World Bank')||mixed)?html`<span class="scp-src scp-onmapnote">${LL('the map layer shows World Bank data','地図のレイヤーは世界銀行のデータ')}</span>`:''}`:'';
      return html`<div class="scp-sec"><span class="scp-secl">${lbl}</span> ${sw}${extra||''}${mapB}${hideFocus
        ?html`<button class="scp-focus" style="display:none;" data-k="${ind.k}" title="${detT}">${det} ›</button>`
        :html`<button class="scp-focus" data-k="${ind.k}" title="${detT}">${det} ›</button>`}</div>`; }
    const fmtSigned=(ind,v)=>{ if(!SIGNED[ind.k]) return html`<b>${ind.fmt(v)}</b>`;
      const col=v>0?'#30d158':(v<0?'#ff453a':'var(--text-main)');
      return html`<b style="color:${col};">${v>0?'+':''}${ind.fmt(v)}</b>`; };
    /* (#R71) bars — one shared track geometry (fixed name & value columns → identical bar lengths), a REAL
       zero axis for sign-carrying indicators (bars grow left/right from the 0 line), ± colouring, per-value
       year, and a ° marker + note when a gap was filled from the other source / bundled reference. */
    function barsHtml(b){ const entries=codes.map((cd,i)=>({cd,i,e:b.map[cd]||null}));
      /* a country without a value stays after every country with one, in either direction */
      if(barSort!=='added'){ const dir=barSort==='desc'?-1:1; entries.sort((p,q)=>(!p.e)-(!q.e)||(p.e&&q.e?dir*(p.e.v-q.e.v):0)||p.i-q.i); }
      const vals=entries.filter(x=>x.e).map(x=>x.e.v);
      if(!vals.length) return html`<div style="color:var(--text-muted);font-size:11px;padding:2px 0 8px;">${LL('No data','データなし','Keine Daten','Нет данных','Sin datos')}</div>`;
      const hasNeg=vals.some(v=>v<0);
      const min0=Math.min(0,Math.min.apply(null,vals)), max0=Math.max(0,Math.max.apply(null,vals));
      const range=(max0-min0)||1, zero=(-min0)/range*100;
      const rows=entries.map(x=>{ const s2=_cs(x.cd);
        /* (#R94g) the flag may be an <img> (former states) — insert it RAW, escape only the NAME (an emoji is a
           safe char, but esc() turned the <img> into visible tag text). The title attr gets the plain name. */
        const nmTxt=cName(s2)||x.cd, nm=html`${s2.flag?[flagM(s2.flag),' ']:''}${shortName(x.cd)}`;
        if(!x.e) return html`<div class="scp-brow"><span class="scp-bnm" title="${nmTxt}">${nm}</span>${hasNeg?html`<span class="scp-btrack" data-z="1"><span class="scp-zline" style="left:${zero.toFixed(2)}%;"></span></span>`:html`<span class="scp-btrack"></span>`}<span class="scp-bval" style="color:var(--text-muted);">—</span></div>`;
        const v=x.e.v, w=Math.max(0.8,Math.abs(v)/range*100), left=v<0?(zero-w):zero;
        const bar=hasNeg
          ?html`<span class="scp-zline" style="left:${zero.toFixed(2)}%;"></span><span class="scp-bfill" style="left:${Math.max(0,left).toFixed(2)}%;width:${w.toFixed(2)}%;background:${v<0?'#ff453a':PAL[x.i]};"></span>`
          :html`<span class="scp-bfill" style="left:0;width:${Math.max(1.2,Math.abs(v)/(max0||1)*100).toFixed(2)}%;background:${PAL[x.i]};"></span>`;
        const yT=x.e.y?html`<span class="scp-yr">(${x.e.y})</span>`:'';
        const srcM=x.e.src?html`<span class="scp-fill" title="${x.e.src==='ref'?LL('from bundled reference data','内蔵参照データで補完','aus Referenzdaten','из справочных данных','de datos de referencia'):LL('filled from ','補完: ','ergänzt aus ','дополнено из ','completado de ')+x.e.src}">°</span>`:'';
        return html`<div class="scp-brow"><span class="scp-bnm" title="${nmTxt}">${nm}</span><span class="scp-btrack">${bar}</span><span class="scp-bval">${fmtSigned(b.ind,v)}${srcM} ${yT}</span></div>`;
      });
      const yrsSeen=new Set(entries.filter(x=>x.e&&x.e.y).map(x=>x.e.y));
      const yrNote=(tYear==null&&!_ttYear()&&yrsSeen.size>1)?html`<div class="scp-src" style="margin:-4px 0 8px;">${LL('Each country’s latest value — the years differ (shown beside each value)','各国の最新値です。年が国によって異なります（値の横に表示）')}</div>`:'';
      return html`<div class="scp-bars">${rows}</div>${yrNote}${b.mixed?html`<div class="scp-src" style="margin:-4px 0 8px;">° ${LL('gap filled from the other source / bundled reference','欠損値は他ソース・内蔵参照データで補完','Lücke aus anderer Quelle/Referenz ergänzt','пробел дополнен из другого источника','hueco completado de otra fuente/referencia')}</div>`:''}`; }
    function barBlockHtml(b){ return html`${secHtml(b.ind,b.srcName,(b.imfFail?html`<span class="scp-src">(${LL('IMF unavailable — World Bank used','IMF取得不可のため世界銀行','IWF nicht verfügbar — Weltbank','МВФ недоступен — Всемирный банк','FMI no disponible — Banco Mundial')})</span>`:''),false,b.mixed)}${barsHtml(b)}`; }   /* (#R118) bar view is honest about an IMF fallback too */
    function blockHtml(b){
      const head=secHtml(b.ind,b.srcName,(b.imfFail?html`<span class="scp-src">(${LL('IMF unavailable — World Bank used','IMF取得不可のため世界銀行','IWF nicht verfügbar — Weltbank','МВФ недоступен — Всемирный банк','FMI no disponible — Banco Mundial')})</span>`:''));
      /* (countries-companies) a wrapping legend — colour dot, short name, latest value and its year */
      const lg=codes.map((cd,i)=>{ const s2=_cs(cd), ser=b.serMap[cd], last=(ser&&ser.length)?ser[ser.length-1]:null;
        return html`<span class="scp-lg"><span class="scp-dot" style="background:${PAL[i]};"></span><span class="scp-lgn">${shortName(cd)}</span>${last?html`${fmtSigned(b.ind,last.v)}${last.y?html` <span class="scp-yr">(${last.y})</span>`:''}`:html`<span class="scp-yr">—</span>`}</span>`; });
      return html`${head}<div class="scp-legend"><span class="scp-lgh">${LL('Latest','最新値','Aktuell','Последнее','Último')}</span>${lg}</div>${mChart(b.ind,b.serMap,170)}`; }
    /* (#R64) PER-INDICATOR rendering: a source switch re-renders ONLY its own block, from cache when available —
       no full "Loading data…" wipe, no scroll jump ("ソースを切り替えたらいちいち再度すべて読み込み").
       (#R69) each block additionally remembers WHAT it rendered (countries+source signature): re-renders with an
       unchanged signature are skipped entirely, so toggling a metric or switching one block's source no longer
       touches any other block. */
    /* (#R123) time-series year pickers list ONLY years that actually have data. `_tsAvailYears` accumulates as the
       per-indicator series load; the option lists rebuild in place so a range change never re-fetches. */
    function _tsYearList(){ return [..._tsAvailYears].filter(y=>isFinite(y)).sort((a,b)=>b-a); }   /* newest first */
    function _yoptsAvail(selV){ const ys=_tsYearList();
      /* ⚠ (#R380) …AND SO WAS THIS ONE. Before any series has loaded the control still has to list
         something, and that placeholder was a FOURTH copy of the clock's floor, left at 1900 — so the
         only years a reader could pick before the data landed were the years the old window allowed.
         The real list replaces it the moment a series arrives (`_tsAvailYears`), and the series that
         reach furthest back are the Maddison ones, which start where the clock does. */
      if(!ys.length){ /* before any series has loaded: fall back to a full floor→now list so the control isn't empty */
        const o=[]; const nowY=new Date().getFullYear(), lo=((IntMapTime&&+IntMapTime.min)||1850);
        for(let y=nowY;y>=lo;y--) o.push(html`<option value="${y}"${String(selV)===String(y)?' selected':''}>${y}</option>`); return html`${o}`; }
      return html`${ys.map(y=>html`<option value="${y}"${String(selV)===String(y)?' selected':''}>${y}</option>`)}`; }
    function _tsRangeHtml(){ return html`${[
        html`<span class="scp-tsl">${LL('Years','期間','Zeitraum','Годы','Años')}</span>`,
        html`<select id="scp-tsfrom" aria-label="${LL('Years','期間','Zeitraum','Годы','Años')} · ${LL('start','開始','Start','начало','inicio')}"><option value="">${LL('start','開始','Start','начало','inicio')}</option>${_yoptsAvail(tsFrom!=null?tsFrom:'')}</select>`,
        html`<span class="scp-tsdash">–</span>`,
        html`<select id="scp-tsto" aria-label="${LL('Years','期間','Zeitraum','Годы','Años')} · ${LL('end','終了','Ende','конец','fin')}"><option value="">${LL('end','終了','Ende','конец','fin')}</option>${_yoptsAvail(tsTo!=null?tsTo:'')}</select>`,
        (tsFrom!=null||tsTo!=null)?html`<button id="scp-tsreset" type="button">${LL('Reset','リセット','Zurücksetzen','Сброс','Reiniciar')}</button>`:'']}`; }
    function _wireTsRange(bar){ if(!bar) return;
      const f=bar.querySelector('#scp-tsfrom'); if(f) f.onchange=e=>{ tsFrom=e.target.value?+e.target.value:null; if(tsFrom!=null&&tsTo!=null&&tsFrom>tsTo) tsTo=null; render(); };
      const t2=bar.querySelector('#scp-tsto'); if(t2) t2.onchange=e=>{ tsTo=e.target.value?+e.target.value:null; if(tsFrom!=null&&tsTo!=null&&tsTo<tsFrom) tsFrom=null; render(); };
      const rb=bar.querySelector('#scp-tsreset'); if(rb) rb.onclick=()=>{ tsFrom=null; tsTo=null; render(); }; }
    function _refreshTsYearOpts(){ try{ const bar=host&&host.querySelector('#scp-tsrange'); if(!bar) return;
      const f=bar.querySelector('#scp-tsfrom'), t2=bar.querySelector('#scp-tsto');   /* re-fill options in place — keeps the selects + their onchange handlers */
      if(f) f.innerHTML=html`<option value="">${LL('start','開始','Start','начало','inicio')}</option>${_yoptsAvail(tsFrom!=null?tsFrom:'')}`;
      if(t2) t2.innerHTML=html`<option value="">${LL('end','終了','Ende','конец','fin')}</option>${_yoptsAvail(tsTo!=null?tsTo:'')}`; }catch(_){} }
    async function renderInd(k){ if(!host) return; const el=host.querySelector('.scp-blk[data-k="'+k+'"]'); const ind=IND.find(i2=>i2.k===k); if(!el||!ind) return;
      const sig=codes.join(',')+'|'+(srcSel[k]||'wb')+'|'+mode+'|'+barSort+'|'+(_ttYear()||'now')+'|y'+(tYear==null?'':tYear)+'|'+(tsFrom==null?'':tsFrom)+'-'+(tsTo==null?'':tsTo);   /* (#R94) master-clock year; (#R122) time-series year window so a range change re-renders */
      if(el.dataset.sig===sig&&el.querySelector('.scp-sec')) return;   /* already showing exactly this */
      const my=(el.__seq=(el.__seq||0)+1);
      /* (#R71) bar mode reads the FAST latest-value path (1 request per indicator); only the time-series
         view pays for full per-country series */
      const b=(mode==='bar')?await latestData(ind):await blockData(ind);
      if(el.__seq!==my||!el.isConnected) return;
      /* (#R123) collect the years that actually carry data so the time-series year pickers list only those */
      if(mode==='ts'&&b&&b.serMap){ let added=false; codes.forEach(cd=>{ (b.serMap[cd]||[]).forEach(p=>{ if(p&&isFinite(p.y)&&!_tsAvailYears.has(+p.y)){ _tsAvailYears.add(+p.y); added=true; } }); }); if(added) _refreshTsYearOpts(); }
      el.dataset.sig=sig;
      el.innerHTML=(mode==='bar')?barBlockHtml(b):blockHtml(b);
      el.querySelectorAll('.scp-srcsw button').forEach(btn=>{ btn.onclick=(e)=>{ e.stopPropagation(); srcSel[k]=btn.getAttribute('data-s'); renderInd(k); }; });
      el.querySelectorAll('.scp-focus').forEach(btn=>{ btn.onclick=(e)=>{ e.stopPropagation(); renderFocus(k); }; });
      el.querySelectorAll('.scp-onmap').forEach(btn=>{ btn.onclick=(e)=>{ e.stopPropagation(); _showOnMap(k); }; });
      try{ wireM(el); }catch(_){}
    }
    /* ===== (#R71) FOCUS view ("一つだけ選択したら詳細設定をできるとかなら尚いい"): one indicator, full
       width — source switch, latest bars, a LARGE time-series chart and a per-year value table. ===== */
    async function renderFocus(k){ if(!host) return; const ind=IND.find(i2=>i2.k===k); if(!ind) return;
      const body=host.querySelector('#scp-body'); if(!body) return;
      body.innerHTML='<div id="scp-fx"><button class="scp-back" id="scp-fxback">← '+LL('All indicators','指標一覧へ','Alle Kennzahlen','Все показатели','Todos los indicadores')+'</button><div style="color:var(--text-muted);font-size:12px;padding:8px 2px;">'+LL('Loading data…','データ読み込み中…','Lade Daten…','Загрузка данных…','Cargando datos…')+'</div></div>';
      body.querySelector('#scp-fxback').onclick=()=>{ render(); };
      const my=(renderFocus._seq=(renderFocus._seq||0)+1);
      const [lb,sb2]=await Promise.all([latestData(ind),blockData(ind)]);
      if(my!==renderFocus._seq||!host.isConnected) return;
      const fx=body.querySelector('#scp-fx'); if(!fx) return;
      /* per-year table: union of years, newest first, capped at 24 rows */
      const yset=new Set(); codes.forEach(cd=>{ (sb2.serMap[cd]||[]).forEach(p=>yset.add(p.y)); });
      const years=[...yset].sort((a,b2)=>b2-a).slice(0,24);
      let yt='';
      if(years.length){ const ths=codes.map((cd,i)=>{ const s2=_cs(cd); return html`<th><span style="color:${PAL[i]};">●</span> ${cName(s2)||cd}</th>`; });
        const trs=years.map(y2=>html`<tr><th class="scp-rowh" style="cursor:default;">${y2}</th>${codes.map(cd=>{ const p=(sb2.serMap[cd]||[]).find(q=>q.y===y2); return p?html`<td>${fmtSigned(ind,p.v)}</td>`:html`<td style="color:var(--text-muted);">—</td>`; })}</tr>`);
        yt=html`<div class="scp-tblwrap" style="max-height:300px;overflow-y:auto;"><table class="scp-tbl scp-xl"><tr><th>${LL('Year','年','Jahr','Год','Año')}</th>${ths}</tr>${trs}</table></div>`; }
      fx.innerHTML=html`<button class="scp-back" id="scp-fxback">← ${LL('All indicators','指標一覧へ','Alle Kennzahlen','Все показатели','Todos los indicadores')}</button>${secHtml(ind,sb2.srcName,'',true,lb.mixed)}${barsHtml(lb)}${mChart(ind,sb2.serMap,240)}${yt}`;
      fx.querySelector('#scp-fxback').onclick=()=>{ render(); };
      fx.querySelectorAll('.scp-srcsw button').forEach(btn=>{ btn.onclick=()=>{ srcSel[k]=btn.getAttribute('data-s'); renderFocus(k); }; });
      fx.querySelectorAll('.scp-onmap').forEach(btn=>{ btn.onclick=()=>{ _showOnMap(k); }; });
      try{ wireM(fx); }catch(_){}
    }
    /* (#R114) time-machine banner — HONEST about the source. While travelling, GDP & population come from the
       Maddison long-run series (real 2011 int$); other indicators show their World Bank / IMF value for that year
       WHERE the annual series reaches it (WB/IMF begin in 1960). The old copy wrongly claimed EVERY travelled year
       was "this year's World Bank / IMF figures" (plainly false for e.g. 1939) and carried a 📅 emoji (removed). */
    /* (exploration-flows) …AND IT STATES THE YEAR THE VALUES ARE FOR, NOT ONLY THE CLOCK'S. MEASURED: with the clock at 1990 and
       «Same year: 2015» the table showed 2015 and this banner said 1990 — it read `_ttYear()` while the values are read at
       `tYear ?? travel` (latestData). It reads the same rule (_yearShown), and is repainted where the year is changed. */
    function _paintBanner(v){
      try{ const tb=v&&v.querySelector('#scp-timebanner'); if(tb){ const Y=_yearShown(tYear,_ttYear(),mode), ty=Y.y, pw=(window._imTimePreWB||null);
        if(Y.kind==='same'){ tb.style.display='block'; tb.classList.remove('warn'); tb.innerHTML=html`<b>${ty}</b> · ${LL('every country’s value for this one year, by each indicator’s source — a country with no value for it shows —','各国のこの年の値（各指標の出典による）— この年の値が無い国は —')}`; }
        else if(Y.kind==='travel'){ tb.style.display='block';
          if(ty<1960){ tb.classList.add('warn'); tb.innerHTML=html`<b>${ty}</b> · ${LL('long-run estimates for this year — World Bank / IMF annual series begin in 1960','この年の長期推計値 — 世界銀行・IMFの年次データは1960年以降','Langzeitschätzungen für dieses Jahr — Weltbank-/IWF-Reihen ab 1960','долгосрочные оценки за этот год — ряды Всемирного банка/МВФ с 1960','estimaciones de largo plazo para este año — las series del Banco Mundial/FMI empiezan en 1960')}`; }
          else { tb.classList.remove('warn'); tb.innerHTML=html`<b>${ty}</b> · ${LL('each indicator’s value for this year, by its own source','この年の各指標の値（各出典による）','Werte je Kennzahl für dieses Jahr, nach Quelle','значение каждого показателя за этот год, по своему источнику','valor de cada indicador para este año, según su fuente')}`; } }
        else if(pw){ tb.style.display='block'; tb.classList.add('warn'); tb.innerHTML=html`<b>${pw}</b> · ${LL('World Bank annual series begin in 1960 — latest available','世界銀行の年次データは1960年以降','Weltbank-Reihen ab 1960','ряды Всемирного банка с 1960','series desde 1960')}`; }
        else if(Y.kind==='latest'){ tb.style.display='block'; tb.classList.remove('warn'); tb.innerHTML=html`${LL('Latest available value for each country — the year is beside each value','各国の最新値 — 年は各値の横に表示')}`; }
        else tb.style.display='none'; } }catch(_){}
    }
    async function render(){ const v=ensureView(); if(!v) return; chipRow(); metricRow(); modeRow(); try{ v.__refreshList&&v.__refreshList(); }catch(_){}
      _paintBanner(v);
      const body=v.querySelector('#scp-body');
      /* (#R108) FIX the rare "bar→time-series が切り替わらない（tableを経由すると変わる）" bug: a MODE change must fully
         rebuild the blocks. The incremental keep-blocks path (kept for country/indicator changes) occasionally left the
         previous mode's chart in place; wiping ONLY on a real mode change forces a clean render like the table path does. */
      if(body && render._lastMode!==undefined && render._lastMode!==mode){ try{ body.innerHTML=''; }catch(_){} }
      render._lastMode=mode;
      if(!codes.length){ body.innerHTML='<div style="color:var(--text-muted);font-size:12.5px;padding:16px 2px;">'+LL('Add countries above to compare them.','上の欄から国を追加してください。','Länder oben hinzufügen.','Добавьте страны выше.','Añade países arriba.')+'</div>'; return; }
      const inds=orderedInds();
      if(!inds.length){ body.innerHTML='<div style="color:var(--text-muted);font-size:12px;">'+LL('Select at least one indicator.','指標を選択してください。','Mindestens eine Kennzahl wählen.','Выберите показатель.','Selecciona un indicador.')+'</div>'; return; }
      if(mode==='table'){ renderTable(); return; }   /* (#R70) Excel-like pivot view */
      /* (#R69) INCREMENTAL ("いちいち再度すべて読み込みになる動作がうざい"): existing blocks are KEPT (their
         content stays visible while data refreshes from the shared cache), deselected ones are removed, new ones
         are inserted in IND order — never a full wipe back to "Loading data…". */
      if(!body.querySelector('.scp-blk')) body.innerHTML='';
      /* (#R122) time-series YEAR-RANGE control (inserted AFTER the possible wipe above, so it survives the first
         render): pick a start & end year and the graphs redraw to that window. */
      /* the ONE order button, above the bars, only where there are bars to order */
      try{ let sb=body.querySelector('#scp-sortbar');
        if(mode==='bar'){
          if(!sb){ sb=document.createElement('div'); sb.id='scp-sortbar'; sb.className='scp-sortbar'; body.insertBefore(sb,body.firstChild); }
          const lab={added:LL('Order: as added','並び順: 追加順'),desc:LL('Order: largest first','並び順: 大きい順'),asc:LL('Order: smallest first','並び順: 小さい順')}[barSort];
          sb.innerHTML=html`<button type="button" class="scp-sortbtn" id="scp-sortbtn" data-sort="${barSort}" title="${LL('Change the order of the bars','棒の並び順を切り替える')}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg>${lab}</button>`;
          sb.querySelector('#scp-sortbtn').onclick=()=>{ barSort=BAR_SORTS[(BAR_SORTS.indexOf(barSort)+1)%BAR_SORTS.length]; render(); };
          /* (countries-companies) the year the bars compare at — the table's own picker, shared */
          const ys=[]; for(let y2=new Date().getFullYear()-1;y2>=1960;y2--) ys.push(y2);
          const yw=document.createElement('label'); yw.className='scp-yearpick';
          yw.innerHTML=html`<select id="scp-byear" aria-label="${LL('Year to compare','比較する年')}"><option value=""${tYear==null?' selected':''}>${LL('Latest for each country','各国の最新値')}</option>${ys.map(y2=>html`<option value="${y2}"${tYear===y2?' selected':''}>${LL('Same year: ','同一年: ')}${y2}</option>`)}</select>`;
          sb.insertBefore(yw,sb.firstChild);
          yw.querySelector('select').onchange=(e)=>{ const v2=e.target.value; tYear=v2?+v2:null; render(); };
        } else if(sb) sb.remove();
      }catch(_){}
      if(mode==='ts'){ try{ let bar=body.querySelector('#scp-tsrange');
        /* (#R123) reset the collected available-year set when the comparison (countries × indicators) changes, so
           the pickers rebuild from the new selection's real data years. A tsFrom/tsTo change keeps the same sig. */
        const csig=codes.join(',')+'|'+inds.map(i2=>i2.k).join(',');
        if(csig!==_tsYearsSig){ _tsAvailYears=new Set(); _tsYearsSig=csig; }
        if(!bar){ bar=document.createElement('div'); bar.id='scp-tsrange'; bar.className='scp-tsrange'; body.insertBefore(bar,body.firstChild); }
        bar.innerHTML=_tsRangeHtml(); _wireTsRange(bar);
      }catch(_){} }
      const wantKs=inds.map(i2=>i2.k);
      Array.prototype.slice.call(body.querySelectorAll('.scp-blk')).forEach(el=>{ if(wantKs.indexOf(el.getAttribute('data-k'))<0) el.remove(); });
      let prev=null;
      inds.forEach(ind=>{ let el=body.querySelector('.scp-blk[data-k="'+ind.k+'"]');
        if(!el){ el=document.createElement('div'); el.className='scp-blk'; el.setAttribute('data-k',ind.k);
          el.innerHTML='<div style="color:var(--text-muted);font-size:12px;padding:10px 2px;">'+LL('Loading data…','データ読み込み中…','Lade Daten…','Загрузка данных…','Cargando datos…')+'</div>';
          if(prev){ if(prev.nextSibling) body.insertBefore(el,prev.nextSibling); else body.appendChild(el); }
          else { const _tb=body.querySelector('#scp-tsrange')||body.querySelector('#scp-sortbar'); if(_tb) body.insertBefore(el,_tb.nextSibling); else body.insertBefore(el,body.firstChild); } }   /* (#R122) keep the year-range bar (or the order button) on top */
        prev=el; renderInd(ind.k); });
    }
    /* (#R70) mode segmented control (bar | time-series | table) */
    function modeRow(){ const w=host&&host.querySelector('#scp-modes'); if(!w) return;
      w.querySelectorAll('button').forEach(b=>{ b.classList.toggle('on',b.getAttribute('data-m')===mode); }); try{ _fitModeFont(); }catch(_){} }
    /* (#R111) auto-fit "Bar chart | Time-series | Table" + the Indicators toggle to the LARGEST font that keeps them
       on ONE line at the CURRENT container width AND language ("文字サイズを大きく…二行になるのは厳禁"). A fixed CSS
       tier can't be optimal for every language (ES/RU labels are long, JP short), and it especially matters in the
       narrow workspace-mode Countries pane (~274px). Sets inline font-size (overrides the fallback tiers); runs on
       every render + a ResizeObserver (window/pane resize). */
    let _fitRAF=0;
    function _fitModeFont(){ const h=host; if(!h||!document.body.contains(h)) return;
      const row=h.querySelector('.scp-ctrlrow'), modes=h.querySelector('#scp-modes'), tog=h.querySelector('#scp-mtog');
      if(!row||!modes||!tog) return; const btns=[...modes.querySelectorAll('button')]; if(!btns.length) return;
      if(!row.clientWidth) return;   /* not laid out yet */
      const setF=f=>{ btns.forEach(b=>b.style.fontSize=f+'px'); tog.style.fontSize=f+'px'; };
      const wrapped=()=>{ const kids=[...row.children].filter(c=>c.getClientRects().length); if(kids.length<2) return false; const t0=kids[0].offsetTop; return kids.some(k=>k.offsetTop>t0+2); };
      let best=9; for(let f=16;f>=9;f-=0.25){ setF(f); if(!wrapped()){ best=f; break; } }
      setF(best); }
    function _fitModeFontSoon(){ if(_fitRAF) return; _fitRAF=requestAnimationFrame(()=>{ _fitRAF=0; try{ _fitModeFont(); }catch(_){} }); }
    /* ===== (#R70) TABLE mode — "エクセルのように、表を自由に組み替えて複数国家を複数指標で分析":
       countries × indicators grid; ⇄ transposes rows/columns; column-header click sorts (desc → asc → off);
       headers are DRAG-reorderable (real column/row rearrangement); a year selector re-reads every cell at
       that year (latest value ≤ the chosen year, year shown per cell); CSV export. All values come from the
       SAME cached series as the charts — no extra fetches. ===== */
    /* which edges of a horizontally scrolling table still hide columns */
    function _tblShade(w){ if(!w) return; const upd=()=>{ const max=w.scrollWidth-w.clientWidth; w.classList.toggle('more-r',max>1&&w.scrollLeft<max-1); w.classList.toggle('more-l',max>1&&w.scrollLeft>1); };
      upd(); if(!w.__shadeWired){ w.__shadeWired=1; w.addEventListener('scroll',upd,{passive:true}); try{ new ResizeObserver(upd).observe(w); }catch(_){} } }
    function _valAt(ser,yr){ if(!ser||!ser.length) return null; if(yr==null) return ser[ser.length-1];
      for(let i=ser.length-1;i>=0;i--){ if(ser[i].y<=yr) return ser[i]; } return null; }
    async function renderTable(){ if(!host) return; const body=host.querySelector('#scp-body');
      const inds=orderedInds(); if(!inds.length||!codes.length) return;
      if(!body.querySelector('#scp-tblv')) body.innerHTML='<div id="scp-tblv"><div style="color:var(--text-muted);font-size:12px;padding:10px 2px;">'+LL('Loading data…','データ読み込み中…','Lade Daten…','Загрузка данных…','Cargando datos…')+'</div></div>';
      const my=(renderTable._seq=(renderTable._seq||0)+1);
      /* (#R71) latest values ride the FAST path (1 request per indicator, WB⇄IMF⇄reference gap-fill);
         only a specific-year selection needs the full per-country series */
      const bByK={};
      /* ⚠⚠ (exploration-flows) ONE PATH FOR THE BARS AND THE TABLE. A picked year used to go through the per-country full
         series (blockData) while the bars asked latestData for that year: measured on production 2026-11-18, «2020» with
         Brazil — the World Bank's single-country requests timed out and the table showed «—» under values the bars beside it
         showed. latestData answers the picked year with one request per indicator for every country (wbYear) — the same
         numbers, the same source, in both views. */
      const ls=await Promise.all(inds.map(ind=>latestData(ind))); if(my!==renderTable._seq||!host||!host.isConnected) return; ls.forEach(b=>{ bByK[b.ind.k]={ind:b.ind,latest:b.map,src:b.srcName||'',mixed:!!b.mixed}; });
      const wrap=body.querySelector('#scp-tblv'); if(!wrap) return;
      const cellAt=(indK,cd)=>{ const b=bByK[indK]; if(!b) return null; const p=b.latest[cd]||null; return (p&&(tYear==null||!p.y||p.y===tYear))?p:null; };   /* (countries-companies) «2020» compares 2020 — an older value is not quietly put in its column */
      /* row/col axes — default rows=countries; tFlip transposes */
      const rows=tFlip?inds.map(i2=>i2.k):codes.slice();
      const cols=tFlip?codes.slice():inds.map(i2=>i2.k);
      /* sorting: tSort={col,dir} sorts the ROW axis by that column's value */
      let rowOrder=rows.slice();
      if(tSort&&cols.indexOf(tSort.col)>=0){ const colKey=tSort.col;
        const cellV=(rk)=>{ const indK=tFlip?rk:colKey, cd=tFlip?colKey:rk; const p=cellAt(indK,cd); return p?p.v:null; };
        rowOrder.sort((a,b2)=>{ const va=cellV(a),vb=cellV(b2); if(va==null&&vb==null) return 0; if(va==null) return 1; if(vb==null) return -1; return tSort.dir==='asc'?va-vb:vb-va; }); }
      const cLbl=cd=>{ const s2=_cs(cd); return html`${s2.flag?[flagM(s2.flag),' ']:''}<span title="${cName(s2)||cd}">${shortName(cd)}</span>`; };
      const iLbl=k2=>{ const i2=IND.find(x=>x.k===k2); return html`${i2?LL(i2.l[0],i2.l[1],i2.l[2],i2.l[3],i2.l[4]):k2}`; };
      /* the header's PLAIN text, from the same sources the markup is built from (a country's name, an indicator's label) — never by stripping tags out of the markup */
      const hText=(key,isCol)=>{ if(tFlip?isCol:!isCol){ const s2=_cs(key), f=s2.flag&&!/^<img /.test(s2.flag)?s2.flag+' ':''; return f+(cName(s2)||key); } const i2=IND.find(x=>x.k===key); return i2?LL(i2.l[0],i2.l[1],i2.l[2],i2.l[3],i2.l[4]):key; };
      /* (exploration-flows) THE TABLE NAMES ITS SOURCES. It said they were «shown in bar & time-series views», so a reader who
         compared in the table — or exported it — had numbers with no publisher. Each indicator's header carries the source its
         values were read from (the same `srcName` the bars print), ° the cells filled from another one; the CSV carries both. */
      const iSrc=k2=>{ const b=bByK[k2]; return (b&&b.src)?b.src:''; };
      const iLblH=k2=>{ const sN=iSrc(k2); return html`${iLbl(k2)}${sN?html`<span class="scp-colsrc">${sN}${(bByK[k2]&&bByK[k2].mixed)?' °':''}</span>`:''}`; };
      const hLbl=(key,isCol)=>((tFlip?isCol:!isCol)?cLbl(key):iLblH(key));
      const csvLbl=(key,isCol)=>{ const t=hText(key,isCol); if(tFlip?isCol:!isCol) return t; const sN=iSrc(key); return t+(sN?' ('+sN+')':''); };   /* plain text from the sources (security review), with the column's publisher */
      const yrs=[]; for(let y2=new Date().getFullYear();y2>=1960;y2--) yrs.push(y2);
      const _selY=(tYear!=null)?tYear:_ttYear();   /* (#R94) the dropdown reflects the master clock while travelling */
      const h=[html`<div class="scp-ttools">`,
        html`<button id="scp-flip" title="${LL('Swap rows/columns','行と列を入れ替え','Zeilen/Spalten tauschen','Поменять строки/столбцы','Intercambiar filas/columnas')}">⇄ ${LL('Transpose','行列入替','Transponieren','Транспонировать','Transponer')}</button>`,
        html`<select id="scp-year" aria-label="${LL('Year','年','Jahr','Год','Año')}"><option value=""${_selY==null?' selected':''}>${LL('Latest','最新値','Aktuell','Последнее','Último')}</option>${yrs.map(y2=>html`<option value="${y2}"${_selY===y2?' selected':''}>${y2}</option>`)}</select>`,
        html`<button id="scp-csv">CSV</button>`,
        tSort?html`<button id="scp-unsort">${LL('Clear sort','並べ替え解除','Sortierung aufheben','Сбросить сортировку','Quitar orden')}</button>`:'',
        html`<span class="scp-src" style="margin-left:auto;">${LL('Drag headers to reorder · click to sort','ヘッダーをドラッグで並べ替え・クリックでソート','Header ziehen = umordnen · Klick = sortieren','Перетащите заголовки · клик = сортировка','Arrastra encabezados · clic = ordenar')}</span></div>`];
      h.push(html`<div class="scp-tblwrap"><table class="scp-tbl scp-xl" id="scp-pivot"><tr><th class="scp-corner"></th>`);
      cols.forEach((ck,ci)=>{ const srt=(tSort&&tSort.col===ck)?(tSort.dir==='asc'?' ▲':' ▼'):'';
        h.push(html`<th class="scp-h" draggable="true" tabindex="0" aria-sort="${(tSort&&tSort.col===ck)?(tSort.dir==='asc'?'ascending':'descending'):'none'}" data-ax="col" data-i="${ci}" data-k="${ck}">${hLbl(ck,true)}${srt}</th>`); });
      h.push(html`</tr>`);
      rowOrder.forEach(rk=>{ h.push(html`<tr><th class="scp-h scp-rowh" draggable="true" data-ax="row" data-k="${rk}">${hLbl(rk,false)}</th>`);
        cols.forEach(ck=>{ const indK=tFlip?rk:ck, cd=tFlip?ck:rk; const i2=IND.find(x=>x.k===indK);
          const p=cellAt(indK,cd);
          /* (#R71) sign-carrying indicators show ±green/red; ° marks a gap-filled value */
          h.push(p?html`<td>${fmtSigned(i2,p.v)}${p.src?html`<span class="scp-fill" title="${p.src==='ref'?LL('from bundled reference data','内蔵参照データで補完','aus Referenzdaten','из справочных данных','de datos de referencia'):LL('filled from ','補完: ','ergänzt aus ','дополнено из ','completado de ')+p.src}">°</span>`:''}${p.y?html` <span class="scp-yr">(${p.y})</span>`:''}</td>`:html`<td style="color:var(--text-muted);">—</td>`); });
        h.push(html`</tr>`); });
      h.push(html`</table></div>`);
      h.push(html`<div class="scp-src" style="margin-top:6px;">${LL('Source under each indicator · the year beside each value · ° filled from another source or the bundled reference','出典は各指標の下・年は各値の横・°は他の出典または内蔵参照データで補完')}</div>`);
      wrap.innerHTML=html`${h}`;
      _tblShade(wrap.querySelector('.scp-tblwrap'));
      wrap.querySelector('#scp-flip').onclick=()=>{ tFlip=!tFlip; tSort=null; renderTable(); };
      wrap.querySelector('#scp-year').onchange=(e)=>{ const v2=e.target.value; tYear=v2?+v2:null; _paintBanner(host); renderTable(); };
      const un=wrap.querySelector('#scp-unsort'); if(un) un.onclick=()=>{ tSort=null; renderTable(); };
      wrap.querySelector('#scp-csv').onclick=()=>{ try{
        const esc2=s=>{ s=String(s==null?'':s); return /[",\n]/.test(s)?('"'+s.replace(/"/g,'""')+'"'):s; };
        let csv=esc2('')+','+cols.map(ck=>esc2(csvText(csvLbl(ck,true)))).join(',')+'\n';
        rowOrder.forEach(rk=>{ const cells=cols.map(ck=>{ const indK=tFlip?rk:ck, cd=tFlip?ck:rk; const p=cellAt(indK,cd); return p?esc2(p.y?(p.v+' ('+p.y+')'):String(p.v)):''; });
          csv+=esc2(csvText(csvLbl(rk,false)))+','+cells.join(',')+'\n'; });
        const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv'})); a.download='intmap-compare.csv'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
      }catch(_){} };
      /* column-header click = sort; drag = reorder the underlying codes[]/indOrder[] */
      wrap.querySelectorAll('th.scp-h[data-ax="col"]').forEach(th=>{
        th.onclick=()=>{ const k2=th.getAttribute('data-k');
          if(tSort&&tSort.col===k2) tSort=(tSort.dir==='desc')?{col:k2,dir:'asc'}:null;
          else tSort={col:k2,dir:'desc'};
          renderTable(); }; });
      let dragK=null, dragAx=null;
      wrap.querySelectorAll('th.scp-h').forEach(th=>{
        th.addEventListener('dragstart',e=>{ dragK=th.getAttribute('data-k'); dragAx=th.getAttribute('data-ax'); try{ e.dataTransfer.setData('text/plain',dragK); e.dataTransfer.effectAllowed='move'; }catch(_){} });
        th.addEventListener('dragover',e=>{ if(dragAx===th.getAttribute('data-ax')) e.preventDefault(); });
        th.addEventListener('drop',e=>{ e.preventDefault(); const toK=th.getAttribute('data-k'); if(!dragK||dragK===toK||dragAx!==th.getAttribute('data-ax')) return;
          /* axis identity: cols = tFlip?countries:indicators; rows = the other */
          const isCountryAxis=(dragAx==='col')?tFlip:!tFlip;
          const arr=isCountryAxis?codes:(indOrder||(indOrder=orderedInds().map(i2=>i2.k)));
          const fi=arr.indexOf(dragK), ti=arr.indexOf(toK); if(fi<0||ti<0) return;
          arr.splice(ti,0,arr.splice(fi,1)[0]); dragK=null; chipRow(); renderTable(); }); });
    }
    /* (#R83) PAINT the compared countries ON THE MAP in the SAME colours as the chart (user request:
       「Compareで選択された国家は、地図上でも同じ色で塗られるように（Show comparisonクリック時に）」). An independent
       categorical fill built directly from window.countryGeo — needs no layer toggle and never disturbs Atlas's
       own highlight/choropleth layers. Country codes[i] gets PAL[i], exactly matching the chips/bars/table. */
    function ensureCmpMap(){ if(!GE().hasRenderer()||!GE().hasRenderer()) return false; const g=window.countryGeo||(typeof HOST.countryGeo!=='undefined'?HOST.countryGeo:null); if(!g||!g.features) return false;
      try{ GE().render.claim('imcmp-src','panel.compare'); }catch(_){}   /* (atlas-one-declaration) claimed under the effect key its capability declares, so the Atlas chip switches — and the observers see — what this module draws, from this line and not from a copied id list in js/atlas-console.js. No remover is passed: the one undo keeps treating these as it did */
      try{ if(!_LY().hasSource('imcmp-src')) _LY().addSource('imcmp-src',{type:'geojson',data:{type:'FeatureCollection',features:[]}}); }catch(_){}
      if(!_LY()) return false;   /* engine not built yet (#R172) */
      if(_LY().has('imcmp-fill')) return true;
      const before=['nlq-fill','ofm-country','ofm-city','ofm-other','tool-poly'].find(id=>{ try{ return !!_LY().has(id); }catch(_){ return false; } });
      try{ _LY().add({id:'imcmp-fill',type:'fill',source:'imcmp-src',paint:{'fill-color':['coalesce',['get','color'],'#0a84ff'],'fill-opacity':0.34}},before);
        _LY().add({id:'imcmp-line',type:'line',source:'imcmp-src',paint:{'line-color':['coalesce',['get','color'],'#0a84ff'],'line-width':1,'line-opacity':0.8}},before); return true; }catch(_){ return false; } }
    /* (#R94h/#R94n) while travelling, paint each compared country's ERA polygon (its borders THAT year) rather
       than the modern one, so the Compare highlight matches history — the German Empire's 1910 extent (≠ modern
       Germany), 1910 France (no Alsace-Lorraine), and former states like the USSR that have no modern polygon
       at all. Off-era (LIVE) or when the era shape is unavailable, it falls back to the modern polygon. */
    function _paintCodes(list){ if(!ensureCmpMap()) return false; const g=window.countryGeo||(typeof HOST.countryGeo!=='undefined'?HOST.countryGeo:null); if(!g) return false;
      const TB=window.IntMapTimeBorders; const traveling=!!(TB&&TB.active&&TB.active());
      const modernOf={}; g.features.forEach(f=>{ const cd=String(f.id!=null?f.id:(f.properties&&f.properties.__code)); if(f.geometry&&!modernOf[cd]) modernOf[cd]=f.geometry; });
      const feats=[]; (list||[]).forEach((cd,i)=>{ const col=PAL[i%PAL.length]; let geom=null;
        if(traveling&&TB.geomForCode){ try{ geom=TB.geomForCode(cd); }catch(_){} }
        if(!geom) geom=modernOf[String(cd)]||null;
        if(geom) feats.push({type:'Feature',geometry:geom,properties:{color:col}}); });
      try{ _LY().setSourceData('imcmp-src',{type:'FeatureCollection',features:feats}); }catch(_){}
      /* (exploration-flows) the highlight is the countries' colours; while the indicator layer paints, the fill would tint its ramp —
         so only the outline stays (the same colours, still saying which country is which) */
      try{ _LY().setLayout('imcmp-fill','visibility',_indicatorOnMap()?'none':'visible'); }catch(_){}
      return feats.length>0; }
    function _indicatorOnMap(){ try{ const W=window.IntMapWB, cb=document.getElementById('bx-wbind'); return !!(W&&W.currentIndicator&&W.currentIndicator()&&cb&&cb.checked); }catch(_){ return false; } }
    /* (exploration-flows) the button's action: the layer, at the year these values are for — a year picked here (bars, table), else
       the clock's (js/wb-layers.js paints the clock's year while it travels) or each country's latest on the live clock */
    function _showOnMap(k){ const W=window.IntMapWB; if(!W||typeof W.showIndicator!=='function') return Promise.resolve(null);
      const Y=_yearShown(tYear,_ttYear(),mode);
      return Promise.resolve(W.showIndicator(k,Y.kind==='same'?Y.y:null)).then(r=>{
        if(!r){ try{ imToast(LL('This indicator has no map layer','この指標には地図のレイヤーがありません')); }catch(_){} return null; }
        try{ paintOnMap(); }catch(_){} return r; }).catch(()=>null); }
    function paintOnMap(){ return _paintCodes(codes); }
    /* (#R122) live preview from the Countries-tab selection tray (compareSet) BEFORE the compare view opens — the
       same imcmp-src / palette, so selecting a country in Countries highlights it on the map immediately. */
    function previewOnMap(list){ return _paintCodes(Array.isArray(list)?list:[]); }
    function clearMap(){ try{ _LY().setSourceData('imcmp-src',{type:'FeatureCollection',features:[]}); }catch(_){} }
    /* re-apply after a base-style swap (globe/flat/satellite reload wipes runtime sources) */
    /* (#R94k) only re-paint while the comparison is actually OPEN — otherwise a styledata after "Back to
       statistics" (codes[] is still populated) re-painted the cleared map colouring. */
    try{ if(_EV()) _EV().on('styledata',()=>{ if(codes&&codes.length&&document.getElementById('scp-view')){ setTimeout(()=>{ try{ if(document.getElementById('scp-view')) paintOnMap(); }catch(_){} },160); } }); }catch(_){}
    /* (#R94) re-render the OPEN comparison when the master clock moves — bars/table/focus follow the year. */
    let _ttReb=null;
    try{ if(IntMapTime) IntMapTime.on(()=>{ if(host&&document.getElementById('scp-view')){ clearTimeout(_ttReb); _ttReb=setTimeout(()=>{ try{ render(); }catch(_){} },380); } }); }catch(_){}
    /* (#R105) re-localize the OPEN comparison immediately on a language change (was stuck until reload in ws mode).
       ensureView() returns the EXISTING host without rebuilding its header (title/back/modes), so we drop the host
       first → render() rebuilds it fresh in the new language (state — codes/sel/mode — is preserved in module vars). */
    try{ bus.on('intmap-lang',()=>{ try{ if(host&&document.getElementById('scp-view')){ try{ host.remove(); }catch(_){} host=null; render(); } }catch(_){} }); }catch(_){}
    /* ══ (exploration-flows) WHICH COUNTRIES A COMPARISON OPENS WITH, AND WHETHER ITS YEAR STILL APPLIES ══════════
       MEASURED: the country card's Compare called open() with nothing, and the card's country was added only when
       `codes` was EMPTY — so after any earlier comparison the country the reader was looking at was not in it. And
       the Countries tray (`compareSet`, js/app-body.js, read through HOST) is a second store of the same selection
       that open() never read.
       · an ARRAY names the whole selection (the tray's «view comparison», Atlas, a session) — it replaces;
       · a CODE (the card) is ADDED to what is already compared plus what the tray holds, and is never the one
         dropped at the 10-country limit;
       · nothing: what is compared plus the tray, else the card's country.
       The year (`tYear`) belongs to ONE comparison: a different set of countries is a new comparison and starts
       at «latest for each country»; the same set re-shown keeps the year the reader chose. */
    function _openState(prev,prevYear,init,tray,card,known){
      const ok=(cd)=>!!cd&&known(cd); let next;
      if(Array.isArray(init)&&init.length) next=init.filter(ok).slice(0,10);   /* (#R71) cap 5→10 */
      else { next=[]; const add=(cd)=>{ if(ok(cd)&&next.indexOf(cd)<0) next.push(cd); };
        (prev||[]).forEach(add); (tray||[]).forEach(add); next=next.slice(0,10);
        const want=(typeof init==='string')?init:null;
        if(ok(want)&&next.indexOf(want)<0){ if(next.length>=10) next=next.slice(0,9); next.push(want); } }
      if(!next.length&&ok(card)) next=[card];
      const same=next.length===(prev||[]).length&&next.every(cd=>prev.indexOf(cd)>=0);
      return { codes:next, tYear:same?prevYear:null }; }
    /* (exploration-flows) THE YEAR THE VALUES ON SCREEN ARE FOR — the rule latestData() reads them by, said once:
       a year picked in the panel (bars and table only — the time-series draws every year), else the clock's year
       while it travels, else each country's own latest value ('latest'; 'series' in the time-series view). */
    function _yearShown(tY,travel,m){
      if(m!=='ts'&&tY!=null) return { y:tY, kind:'same' };
      if(travel) return { y:travel, kind:'travel' };
      return { y:null, kind:(m==='ts')?'series':'latest' }; }
    function open(initCodes,initMetrics,initSource,initMode,initSort){
      if(BAR_SORTS.indexOf(initSort)>=0) barSort=initSort;   /* (news-type-polish) the bar order, when the caller names one */
      if(!sel){ sel=new Set(IND.filter(i=>i.def).map(i=>i.k)); }
      if(Array.isArray(initMetrics)&&initMetrics.length){ const ok=initMetrics.filter(k=>IND.some(i=>i.k===k)); if(ok.length){ sel=new Set(ok); indOrder=ok.slice(); } }
      if(initSource==='imf'||initSource==='wb'){ IND.forEach(i2=>{ if(i2.imf) srcSel[i2.k]=initSource; }); }
      /* (#R105) default to the BAR chart unless a view is explicitly requested ("明示がない限りbar-chartを開いて"). */
      mode=(initMode==='bar'||initMode==='ts'||initMode==='table')?initMode:'bar';   /* (#R70) callers may open straight into a view */
      /* (exploration-flows) the selection and the year it is compared at — see _openState */
      let tray=[]; try{ const T=HOST.compareSet; if(T&&typeof T.forEach==='function') T.forEach(cd=>tray.push(cd)); }catch(_){ tray=[]; }
      const card=(window._cpCurrent&&window._cpCurrent.code)||null;
      const st=_openState(codes,tYear,initCodes,tray,card,(cd)=>!!countryStats[cd]);
      codes=st.codes; tYear=st.tYear;
      host=null;   /* rebuild inside the sidebar (the feed may have been re-rendered by tab switches) */
      render(); try{ paintOnMap(); }catch(_){} }
    /* (#R124) sync a single Countries-tab toggle into an ALREADY-OPEN compare view. The bug: the Countries tray
       (compareSet) and this panel's `codes` are separate stores, so adding a country in the Countries tab while
       the compare view was open never updated `codes` → the time-series only reflected it after a reload
       ("国を追加したとき、Time-seriesは再読み込みしないと反映されない"). This applies the DELTA (never clobbers a
       country added via the panel's own input) and re-renders in place, PRESERVING the current mode (bar/ts/table). */
    function toggleCountry(code, on){ if(!code||!countryStats[code]) return false;
      const i=codes.indexOf(code);
      if(on){ if(i>=0) return false; if(codes.length>=10) return false; codes.push(code); }
      else { if(i<0) return false; codes.splice(i,1); }
      if(host&&host.isConnected&&document.getElementById('scp-view')){ try{ render(); }catch(_){} try{ paintOnMap(); }catch(_){} }
      return true; }
    /* (#R115) Atlas needs the indicator vocabulary to honour "compare … — GDP, defense and population":
       expose the valid metric keys + a localized label so the compareStats action can resolve & report them. */
    function indLabel(k){ try{ const i2=IND.find(x=>x.k===k); if(!i2) return k; return (i2.l&&LL.arr(i2.l))||k; }catch(_){ return k; } }
    /* (#R118) state() — the compare panel's LIVE state (also when the user built it BY HAND), so Atlas's
       working context reflects reality instead of only its own past actions. */
    function state(){ try{ return { open:!!(host&&host.isConnected&&document.getElementById('scp-view')), codes:codes.slice(), indicators:(indOrder||[]).slice(), mode, order:barSort, sources:Object.assign({},srcSel) }; }catch(_){ return null; } }
    /* (country-analysis-unify) ONE COUNTRY'S TIMELINE IS THIS PANEL'S TIME-SERIES VIEW, NOT A SECOND CHART. The country card's
       「時系列グラフ」 and Atlas's `timeSeries` used to open js/analysis-timeseries.js — a modal with six of these same World
       Bank series, its own fetch, its own cache and its own crosshair. They open this, with the one country and the rows
       marked `tl` (the six that chart showed), straight into the time-series view — and from there the reader can add a
       country, pick any of the other indicators, switch to IMF or to the table, which the modal could not. → state() */
    function timeline(code){ if(!code||!countryStats[code]) return null;
      open([code], IND.filter(i2=>i2.tl).map(i2=>i2.k), null, 'ts'); return state(); }
    return { open, timeline, paintOnMap, previewOnMap, clearMap, toggleCountry, indKeys:()=>IND.map(i2=>i2.k), indLabel, state };
  })();
}
