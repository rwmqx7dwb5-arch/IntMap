/* ============================================================================
 *  IntMap · News time-machine timeline strip  (#R167)
 * ----------------------------------------------------------------------------
 *  The news timeline under the map: year / date / time modes, the scrubber, and the "synced"
 *  badge that ties it to the master clock (window.IntMapTime).
 *  WRITES two host members — moving the clock REPLACES the news arrays, so globalData and
 *  newsFeatures are read-write here (see tests/atlas-console-kernel-checks.test.mjs (#R165) for the RW contract).
 * ==========================================================================*/

/* (time-index-unify) no timer of its own any more: the forecast transport plays through js/time-lapse.js (see fcPlay). */
import { IntMapTime, writeRailPos } from './chronos.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import * as bus from './bus.js';
import { compareTime } from './compare.js';   /* (then-now-card) the comparison window's face — its swipe is this panel's «Then & now» */



export function newsTimeline(HOST){
  const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  /* (#R170) "Is it safe to addSource/addLayer right now?" — the app-wide predicate declared in index.html.
     A function DECLARATION so nested closures above this line can call it (no TDZ). Falls back to the old
     isStyleLoaded() test only if the host is somehow absent. */
  function _imCanDraw(){ try{ return !!HOST.canDraw(); }catch(_){ try{ return !!GE().ready(); }catch(__){ return false; } } }
  const ymdISO=HOST.ymdISO, fetchData=HOST.fetchData;
  /* ================ END GROUP 4 (Pro removed) ================ */

  /* ===== (#R94) Time-machine wiring — the widget is now a SHELL over the IntMapTime kernel.
     Every input WRITES to the kernel (slider = recent day-precision, year field = deep time back to
     1900, date = exact day); a single kernel subscriber reflects the resulting instant back into the
     UI, prints the "what's synced" readout and (debounced) refreshes the news feed. ===== */
  (function(){
    const tl=document.getElementById('news-timeline'), tg=document.getElementById('ntl-toggle');
    const slider=document.getElementById('ntl-slider'), datePicker=document.getElementById('ntl-date');
    /* (#R421) the border-change stepper — the only control that can reach a day like 1920-10-28 */
    const bStep=document.getElementById('ntl-bstep'), bStepPrev=document.getElementById('ntl-bstep-prev'),
          bStepNext=document.getElementById('ntl-bstep-next'), bStepLbl=document.getElementById('ntl-bstep-lbl');
    /* ⚠ (#R349) THE FLOOR IS READ FROM THE KERNEL, NEVER WRITTEN DOWN HERE. This file held `1900` in
       four places — the slider's `min`, the guard on the slider's own input, the clamp that reflects
       the kernel back into the slider, and the ruler's first tick. `IntMapTime.min` is the one that
       decides (js/chronos.js), so a copy here is a second list that can disagree with it, and the way
       it disagrees is silent: a slider that stops at 1900 over a kernel that reaches 1850 simply
       cannot be dragged to 1850, and nothing anywhere reports a fault. Read it live. */
    const YMIN=()=>{ try{ const m=+IntMapTime.min; return isFinite(m)?m:1850; }catch(_){ return 1850; } };
    /* ══ ⚠⚠⚠ (#R604) THE YEAR RAIL IS NOT LINEAR ANY MORE, AND THAT IS FORCED BY THE FLOOR ═══════
       #R604 lowered the kernel's floor from 1850 to 1 so the era subdivisions can be asked for in
       any century they exist in (js/chronos.js). A rail that maps one year to one step then spends
       91% of its length on the 1,849 years before 1850 and leaves the whole of 1850-2026 in the last
       8.7% — measured on this panel's own 340 px track, 176 years in 30 px, i.e. six years per pixel
       exactly where the map has the most to show. Extending the reach must not take away precision
       that was already there, so the slider carries a POSITION and the year is a function of it.
       ⚠ THAT FUNCTION IS NOT DECLARED HERE. It is js/hist-scale.js's, with the measurements the
       breakpoints come from — a function inside this factory cannot be evaluated by any check, and
       #R570 measured what happens to arithmetic nothing can assert. This file supplies the two ends
       it owns (the kernel's floor, the current year) and reads the rail back.
       ⚠ AND `YPOS` IS READ FROM IT, NOT TYPED. `slider.max` and the ruler's `--p` divisor must be the
       same number the mapping uses, and a literal here is a second copy that can disagree in silence. */
    const HS = () => window.IntMapHistScale;
    /* the year-safe UTC instant, in milliseconds — js/hist-scale.js owns the rule; the fallback is
       the same four lines, for a page on which that module has not evaluated. */
    const HSutc = (y, mo, d, h, mi) => { try { return HS().utcAt(y, mo, d, h, mi, 0).getTime(); }
      catch (_) { const t = new Date(0); t.setUTCFullYear(y, mo, d); t.setUTCHours(h || 0, mi || 0, 0, 0); return t.getTime(); } };
    const YPOS = (function(){ try{ const v=+HS().rail.POS; return isFinite(v)&&v>0?v:1000; }catch(_){ return 1000; } })();
    const p2y = p => { try { return HS().rail.toYear(p, YMIN(), curY); } catch (_) { return curY; } };
    const y2p = y => { try { return HS().rail.toPos(y, YMIN(), curY); } catch (_) { return 0; } };
    const bigval=document.getElementById('ntl-bigval');
    /* (#R313) the Time tab's date line — a SECOND element beside the big value, not a longer
       string inside it: #ntl-bigval is what tests/smoke.spec.js reads to prove the panel prints the
       time it was set to, and it is the element with `text-overflow:ellipsis`. */
    const bigdate=document.getElementById('ntl-bigdate');
    const badge=document.getElementById('ntl-badge'), btnNow=document.getElementById('ntl-today');
    const modeYear=document.getElementById('ntl-mode-year'), modeDate=document.getElementById('ntl-mode-date'), modeTime=document.getElementById('ntl-mode-time');
    /* ══ ⚠⚠⚠ (#R293) 「時刻と予報タブを分けるな」 — THE FOURTH TAB IS GONE, ITS TRANSPORT IS NOT ═════
       #R288 gave the forecast its own tab beside 「時刻」, which put the same question — 「which
       instant am I looking at」 — behind two buttons. They are ONE tab now: 「時刻」 carries the
       time-of-day slider AND the model's transport, and both write the SAME thing, the master
       clock. What made two tabs necessary was that the transport used to move the MODEL's index
       directly while the slider moved the clock; now the clock is the only thing either of them
       touches and js/wx-ecmwf.js follows it (`followClock`), which is also the whole of
       「Chronosで時間を変更したら、IntMap内の対応するすべての要素をChronosの時間に合わせるように」. */
    const playerEl=document.getElementById('ntl-player');
    const timePicker=document.getElementById('ntl-time');
    const scale=document.getElementById('ntl-scale'), closeX=document.getElementById('ntl-x'), title=document.getElementById('ntl-title');
    const ticks=document.getElementById('ntl-ticks');   /* (#R337) the Time tab's ruler — see buildTicks */
    if(!tl||!slider) return;
    /* Explain the historical-name marker beside the clock that selects those names. */
    const namesToggle=document.getElementById('cb-names'), noteHost=document.getElementById('ntl-body');
    let nameDateNote=null;
    if(noteHost){ nameDateNote=document.createElement('div'); nameDateNote.id='ntl-name-date-note';
      nameDateNote.className='ntl-sub'; nameDateNote.hidden=true;
      nameDateNote.style.cssText='white-space:normal;margin-top:8px;line-height:1.4';
      noteHost.appendChild(nameDateNote); }
    function refreshNameDateNote(e){
      if(!nameDateNote) return;
      nameDateNote.hidden=!!e.isLive||!namesToggle||!namesToggle.checked;
      nameDateNote.textContent=L5('[?] marks a historical name whose start date is unknown.','[?] は、その地名が使われ始めた時期が不明であることを示します。','[?] kennzeichnet einen historischen Namen, dessen erste Verwendung zeitlich unbekannt ist.','[?] отмечает историческое название, время начала использования которого неизвестно.','[?] indica un nombre histórico cuya fecha de inicio de uso se desconoce.');
    }
    if(namesToggle) namesToggle.addEventListener('change',()=>{
      try{ refreshNameDateNote(IntMapTime.state()); }catch(_){} });
    /* The mobile attribution pill is positioned from the live sheet geometry. Reserve its
       measured rectangle instead of assuming its height or repeating the sheet offset here. */
    const mapCredit=document.getElementById('map-credit');
    let creditFrame=0;
    function measureCreditSpace(){
      creditFrame=0;
      const parent=tl.offsetParent;
      if(!parent||!mapCredit) return;
      const area=parent.getBoundingClientRect(), credit=mapCredit.getBoundingClientRect(), panel=tl.getBoundingClientRect();
      const gap=parseFloat(getComputedStyle(tl).paddingBottom)||0;
      const intersects=credit.width>0&&credit.height>0&&credit.left<panel.right&&credit.right>panel.left
        &&credit.top<area.bottom&&credit.bottom>area.top;
      const ceiling=intersects?Math.min(area.bottom,credit.top-gap):area.bottom;
      const floor=Math.max(0,area.bottom-ceiling);
      const room=Math.max(0,ceiling-Math.max(0,area.top)-gap);
      for(const [key,value] of [['--ntl-credit-floor',floor],['--ntl-available-height',room]]){
        const px=Math.ceil(value)+'px';
        if(tl.style.getPropertyValue(key)!==px) tl.style.setProperty(key,px);
      }
    }
    /* --ntl-clear: how far up from the bottom of the map the Chronos bar reaches (0 when it is not on the map). Popups anchored to the bottom read it
       (`bottom:max(24px,var(--ntl-clear,0px))`), so none opens on top of the bar. Its own function: measureCreditSpace is a unit of its own. */
    function measureClear(){ const parent=tl.offsetParent; if(!parent) return; const area=parent.getBoundingClientRect(), panel=tl.getBoundingClientRect();
      const on=panel.width>0&&panel.height>0&&getComputedStyle(tl).display!=='none';
      const px=(on?Math.ceil(Math.max(0,area.bottom-panel.top))+12:0)+'px';
      const root=document.documentElement; if(root.style.getPropertyValue('--ntl-clear')!==px) root.style.setProperty('--ntl-clear',px); }
    function queueCreditSpace(){ if(!creditFrame) creditFrame=requestAnimationFrame(()=>{ measureCreditSpace(); try{ measureClear(); }catch(_){} }); }
    let creditResize=null, creditMutation=null;
    if(mapCredit){
      if(window.ResizeObserver){ creditResize=new ResizeObserver(queueCreditSpace);
        for(const el of [mapCredit,tl,document.getElementById('map-container')]) if(el) creditResize.observe(el); }
      /* (map-motion) a record whose attribute ends where it started is not a layout change: a write of
         the SAME value still produces one (DOM "update steps"), and a per-frame writer of an unchanged
         class turned this into three rect reads and a computed style on every camera frame. */
      if(window.MutationObserver){ creditMutation=new MutationObserver((recs)=>{
          for(const r of recs){ if(r.oldValue!==r.target.getAttribute(r.attributeName)){ queueCreditSpace(); return; } } });
        for(const el of [document.documentElement,document.body,mapCredit,document.getElementById('map-container')])
          if(el) creditMutation.observe(el,{attributes:true,attributeOldValue:true,attributeFilter:['style','class']}); }
      window.addEventListener('resize',queueCreditSpace);
      window.addEventListener('pagehide',(event)=>{ if(event.persisted) return;
        if(creditResize) creditResize.disconnect();
        if(creditMutation) creditMutation.disconnect(); window.removeEventListener('resize',queueCreditSpace);
        if(creditFrame) cancelAnimationFrame(creditFrame); creditFrame=0; });
      queueCreditSpace();
    }
    let pendingTimer=null, _self=false, mode='year';   /* (#R101) Year (the kernel's floor → now — YMIN() above) | Date (recent days) | (#R137) Time (time-of-day) | (#R288) Forecast (the model's own hours) */
    /* ══ ⚠⚠⚠ (#R288) THE APP HAS ONE CLOCK, AND IT NOW REACHES FORWARD ══════════════════════════
       「ECMWF系レイヤーを開くと勝手にECMWFの時間ポップアップが出るのを辞めろ。わざわざ分けるな。」

       #R284 answered the forecast axis with a floating box of its own that opened by itself. This
       widget is the app's ONE time control — every other time-aware layer has followed it since
       #R94 — and it had no way to reach a future instant, which is the only reason a second clock
       was ever built. So it gets a fourth tab whose steps are the MODEL'S OWN valid times
       (js/wx-ecmwf.js), and the ECMWF layers follow the master clock like everything else.
       ⚠ The tab is present only when the model actually published an axis; a control for something
       that does not exist is the 「押しても何も起きない」 shape (#R268). */
    const EC=()=>{ try{ return window.IntMapECMWF; }catch(_){ return null; } };
    const fcReady=()=>{ try{ const E=EC(); return !!(E&&E.count()>0); }catch(_){ return false; } };
    const fcCount=()=>{ try{ return EC().count(); }catch(_){ return 0; } };
    const zoneSel=document.getElementById('ntl-zone'), zoneLbl=document.getElementById('ntl-zone-lbl'), subEl=document.getElementById('ntl-sub');
    /* ══ ⚠⚠⚠ (#R378) THE EXACT INSTANT, AND IT DOES NOT BELONG TO A TAB ═════════════════════════
       「Chronosポップアップに、年/日付/時刻の下に置くのではなく外に、直接年月日時選ぶとこ作って。
         （よくあるUI。独自UIを作らなくてよい。）」

       ⚠ WHAT WAS MISSING WAS NOT A PICKER — IT WAS A PICKER THAT IS NOT BEHIND A TAB. Every way of
       naming an instant in this panel was scoped to a mode: the year lives on the Year slider, the
       day in `#ntl-date` (shown only in Date), the time of day in `#ntl-time` (shown only in Time).
       So 「1943年8月5日の14時」 was three controls in two tabs, and neither tab could say it alone.
       This is ONE control, outside `applyMode` entirely, and it is written on every path through
       `refreshUI` — the tabs keep working exactly as they did and none of them owns this row.

       ⚠ AND IT IS THE BROWSER'S OWN CONTROL, not a spelling of one. 「独自UIを作らなくてよい」 —
       `<input type="datetime-local">` is the year/month/day/hour picker every platform already
       ships, with its own calendar, its own keyboard behaviour and its own locale order. What this
       file adds is only the two halves a native control cannot know: WHICH ZONE the wall clock it
       shows is written in (#R289 — `zFields`/`zInstant`, the same inversion the Time tab uses), and
       WHICH INSTANTS the kernel will accept (the floor `IntMapTime.min`, and the same forward reach
       `#ntl-date` already declares — the model's last valid time, or now). */
    const jumpEl=document.getElementById('ntl-jump'), jumpLbl=document.getElementById('ntl-jump-lbl');
    /* ══ ⚠⚠ (#R289) WHICH CLOCK CHRONOS SPEAKS IN ═══════════════════════════════════════════════
       「タイムマシンのUIに、どこの時刻を採用するかのプルダウンを付けて。デフォルトはユーザーが設定
         した時刻だが、UTCも選ぶことができるというように。」

       ⚠ THE INSTANT IS NOT WHAT CHANGES. window.IntMapTime holds one instant and every subsystem
       reads it; a time zone is a way of WRITING an instant down, not a second clock (which is the
       「2つの時計」 #R265 and #R267 each had to remove). So this setting decides two things and
       nothing else: how this panel PRINTS the instant, and how the Time tab's 「14:30」 is READ
       BACK into one. The terminator, the news, the borders and the statistics are unaffected —
       they were never told a time zone in the first place.

       ⚠ AND THE READ-BACK IS THE HALF THAT CAN BE WRONG. `base.setHours(h,m)` writes DEVICE local
       time, so before this the Time tab silently meant «the device's 14:30» however the reader
       had set the app's time zone. `zSet` inverts the chosen zone properly — build the wall clock
       as if it were UTC, subtract that zone's offset AT THAT INSTANT, then re-measure the offset
       and correct once, because the offset of a zone depends on the instant you are asking about
       and a DST boundary moves it under the first guess.

       Four kinds of answer, and each is a fact rather than a guess:
         · 'user'  — the app's own Settings time zone, or the device when that is 「auto」;
         · 'UTC'   — no offset at all;
         · an IANA name — resolved by Intl, so it carries that zone's real DST rules;
         · 'map'   — the STANDARD offset where the map is centred, read from the same Natural
                     Earth time-zone polygons the Time-zones layer draws (window.IntMapTimeZones).
                     ⚠ STANDARD time: that dataset has no DST rules, and the option says so.
       ⚠ A ZONE WHOSE DATA HAS NOT ARRIVED FALLS BACK TO THE DEVICE and re-renders when it does —
       never to a made-up offset. */
    const ZONES=['Pacific/Auckland','Australia/Sydney','Asia/Tokyo','Asia/Seoul','Asia/Shanghai','Asia/Singapore',
      'Asia/Bangkok','Asia/Kolkata','Asia/Dubai','Europe/Moscow','Africa/Nairobi','Europe/Istanbul','Europe/Athens',
      'Europe/Berlin','Europe/Paris','Europe/London','Atlantic/Reykjavik','America/Sao_Paulo','America/New_York',
      'America/Chicago','America/Denver','America/Los_Angeles','America/Anchorage','Pacific/Honolulu'];
    const ZKEY='intmap_chronos_zone';
    let zone='user';
    try{ const z0=localStorage.getItem(ZKEY); if(z0&&(z0==='user'||z0==='UTC'||z0==='map'||ZONES.indexOf(z0)>=0)) zone=z0; }catch(_){}
    /* resolve the SELECTION to something the arithmetic below can use */
    function zSpec(){
      if(zone==='UTC') return {tz:'UTC'};
      if(zone==='map'){ let h=null;
        try{ const c=GE().hasRenderer()?GE().camera.getCenter():null;
          if(c&&window.IntMapTimeZones) h=window.IntMapTimeZones.offsetAt(c.lng,c.lat); }catch(_){}
        return (h==null)?{local:true}:{off:h}; }
      if(zone!=='user') return {tz:zone};
      let u=null; try{ u=HOST.userTZ; }catch(_){}
      return (u&&u!=='auto')?{tz:u}:{local:true};
    }
    /* the offset of an IANA zone AT a given instant, in ms */
    function tzOffMs(d,tz){ try{
      const f=new Intl.DateTimeFormat('en-US',{timeZone:tz,hour12:false,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
      const o={}; f.formatToParts(d).forEach(x=>{ if(x.type!=='literal') o[x.type]=x.value; });
      /* WARNING (#R604) THIS WAS `Date.UTC(+o.year, …)`, AND IT IS WHY THE PICKER SAID 1901.
         The formatter answers «1» for a year-1 instant and Date.UTC turns that back into 1901, so the
         computed offset was +1900 years: `floorMs()` was correct, `jumpValue(new Date(floorMs()))`
         was not, and the control advertised a floor nineteen centuries above the kernel's. Measured
         through the shipped page (min="1901-01-01T00:00" against IntMapTime.min === 1).
         It is the FOURTH place this round found the same rule — the kernel, the panel floor,
         zInstant, and here — which is the argument for js/hist-scale.js owning it rather than each
         caller spelling it out. */
      const asUTC=HSutc(+o.year,+o.month-1,+o.day,(+o.hour)%24,+o.minute)+((+o.second)*1000);
      return asUTC-(Math.floor(d.getTime()/1000)*1000); }catch(_){ return 0; } }
    /* an instant → its wall-clock fields in the chosen zone */
    function zFields(d){ const sp=zSpec();
      if(sp.local) return {Y:d.getFullYear(),M:d.getMonth()+1,D:d.getDate(),h:d.getHours(),m:d.getMinutes()};
      const shift=sp.tz?tzOffMs(d,sp.tz):(sp.off*3600000);
      const t=new Date(d.getTime()+shift);
      return {Y:t.getUTCFullYear(),M:t.getUTCMonth()+1,D:t.getUTCDate(),h:t.getUTCHours(),m:t.getUTCMinutes()}; }
    /* wall-clock fields in the chosen zone → the instant they name */
    /* WARNING (#R604) BOTH CONSTRUCTIONS BELOW APPLIED THE TWO-DIGIT-YEAR RULE. `new Date(19,…)` and
       `Date.UTC(19,…)` are both 1919, and until this round that was harmless because no year under
       1850 could be named. The floor is year 1 now, so a reader who asks for year 19 was handed 1919
       — measured by tests/smoke.spec.js R378 ①, which types a year the way a keyboard does.
       The UTC half goes through js/hist-scale.js (`utcAt`), the one owner of this rule; the LOCAL
       half has no UTC equivalent, so it is built the same way `atUTC` builds its own and then read
       back in local terms via setFullYear, which is not subject to the rule either. */
    function zInstant(F){ const sp=zSpec();
      if(sp.local){ const d=new Date(0); d.setFullYear(F.Y,F.M-1,F.D); d.setHours(F.h,F.m,0,0); return d; }
      const naive=HSutc(F.Y,F.M-1,F.D,F.h,F.m);
      if(sp.off!=null) return new Date(naive-sp.off*3600000);
      let t=naive-tzOffMs(new Date(naive),sp.tz);
      t=naive-tzOffMs(new Date(t),sp.tz);            /* one correction: the offset depends on the instant */
      return new Date(t); }
    /* ── (#R378) the direct picker's two conversions and its two bounds ──────────────────────── */
    const _p2=(n)=>String(n).padStart(2,'0');
    /* an instant → the wall clock `datetime-local` shows, in the zone the reader chose */
    function jumpValue(d){ const f=zFields(d);
      return String(f.Y).padStart(4,'0')+'-'+_p2(f.M)+'-'+_p2(f.D)+'T'+_p2(f.h)+':'+_p2(f.m); }
    /* …and back. The string carries NO zone, so the reader's choice is what turns it into an instant.
       ⚠ A YEAR STILL BEING TYPED IS NOT A YEAR. Typing 1990 into the year segment of a native date
       control walks the value through 0001 → 0019 → 0199 → 1990, and `new Date(19,…)` is 1919, not
       19 — so a half-typed year would name a real, wrong instant rather than an impossible one. Any
       year under the kernel's floor is therefore the floor, which is also what the kernel would do
       with it (js/chronos.js clamps to the same floor, through the same `utcAt`). */
    function jumpParse(v){ const m=/^(\d{4,6})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(v||''));
      if(!m) return null;
      const Y=+m[1]; if(Y<jumpMinYear()) return new Date(jumpFloorMs());
      return zInstant({Y:Y,M:+m[2],D:+m[3],h:+m[4],m:+m[5]}); }
    /* ⚠⚠⚠ (#R604) THIS WAS `Date.UTC(YMIN(),0,1)` AND IT ANSWERED 1901. The kernel's floor is year 1
       since #R604, and ECMA-262's two-digit-year rule turns Date.UTC(1,0,1) into 1901-01-01 — so the
       date control's `min` and the clamp below both sat 1,900 years above the floor they claim to be,
       on the very round that lowered it. Measured by tests/smoke.spec.js R378 ①, and found only
       because that check reads the ATTRIBUTE the control ends up with rather than the source.
       ⚠ The rule is js/hist-scale.js's (`utcAt`), not a second copy here — one copy per caller is how
       the kernel got fixed while this line stayed wrong. */
    const floorMs=()=>{ try{ return HS().utcAt(YMIN(),0,1).getTime(); }catch(_){ const t=new Date(0); t.setUTCFullYear(YMIN(),0,1); t.setUTCHours(0,0,0,0); return t.getTime(); } };
    /* ══ ⚠⚠⚠ (#R679) THE NATIVE CONTROL HAS A FLOOR OF ITS OWN, AND IT IS YEAR 1 ══
       HTML's date grammar has no sign: a valid date string is four-or-more DIGITS
       for the year, so `datetime-local` cannot express 323 BC at all — there is no
       string for it. Feeding it `-000322-01-01T00:00` does not error; the browser
       simply discards the attribute as invalid, so the control silently loses its
       `min` on the round that lowered the floor.
       ⚠ AND THE CLAMP WOULD HAVE BEEN WORSE THAN THE ATTRIBUTE. `jumpParse` sent
       any year under the KERNEL's floor to the kernel's floor — correct while the
       two floors were the same number, and with a floor of −122999 it means that
       typing «0001» into the year segment lands the reader in 123,000 BC. A
       half-typed year has to become the lowest year THIS CONTROL can name.
       ⚠ THIS IS A LIMIT, NOT A GAP TO PAPER OVER. Deep time is reached on the Year
       tab, whose rail carries the whole range; the jump control keeps saying
       exactly what it can say. CONSTITUTION「偽物・ハリボテ禁止」 cuts the other way
       here — inventing a signed-year syntax the platform does not parse would be
       a control that looks like it works. */
    const jumpMinYear=()=>Math.max(1,YMIN());
    const jumpFloorMs=()=>{ try{ return HS().utcAt(jumpMinYear(),0,1).getTime(); }catch(_){ const t=new Date(0); t.setUTCFullYear(jumpMinYear(),0,1); t.setUTCHours(0,0,0,0); return t.getTime(); } };
    /* what the reader should see this zone called */
    function zoneName(k){
      if(k==='user'){ let u=null; try{ u=HOST.userTZ; }catch(_){}
        return (u&&u!=='auto')?(L5('Your setting','設定の時間帯','Ihre Einstellung','Ваша настройка','Su ajuste')+' · '+u.replace(/_/g,' '))
          :L5('Your device','端末の時刻','Ihr Gerät','Ваше устройство','Su dispositivo'); }
      if(k==='UTC') return 'UTC';
      if(k==='map') return L5('Where the map is centred (standard time)','地図の中心の標準時','Kartenmitte (Normalzeit)','Центр карты (стандартное время)','Centro del mapa (hora estándar)');
      return k.replace(/_/g,' '); }
    /* the printed offset, so the choice is a fact on screen rather than a name to be trusted */
    function zoneOffText(d){ const sp=zSpec();
      const ms=sp.local?(-d.getTimezoneOffset()*60000):(sp.tz?tzOffMs(d,sp.tz):sp.off*3600000);
      const mins=Math.round(ms/60000), sg=mins<0?'−':'+', a=Math.abs(mins);
      return 'UTC'+sg+String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0'); }
    /* (#R137) HH:MM (24h) label used by the Time tab. */
    /* (#R289) …in the zone the reader picked, not the device's — see the zone kernel above */
    const _hm=(w)=>{ const f=zFields(w); return String(f.h).padStart(2,'0')+':'+String(f.m).padStart(2,'0'); };
    /* (#R137/#R139) Time tab writes the chosen time-of-day onto the date SELECTED BY the Year/Date tabs (today when
       live) and pushes it to the master clock. (#R139) When that date is TODAY, times AFTER the current moment are NOT
       selectable (no future) — a PAST date is fully scrubbable 0–24h. Time-of-day data (day/night terminator, sun/shadow)
       then syncs to it, exactly like Year/Date already sync. */
    function _timeBase(){ return IntMapTime.when(); }
    /* ⚠ (#R210) THE TIME SLIDER IS NO LONGER CLIPPED AT "now" ══════════════════════════════════════
       「今日の中で、現在時刻以降を選択できないスライダーの仕様にするのはやめて。」 #R139 capped today at
       the current minute on the reasoning that the app must not claim to know the future. That is
       right about DATA and wrong about this control: the Time tab moves the time OF DAY, and what it
       drives — the sun's position, the day/night line, the shadow analysis — is astronomy, defined
       for any instant. Earth Replay has always passed `allowFuture:true` for exactly that reason
       (js/sims.js), so today the same slider answered differently in two places. Anything that
       genuinely cannot know the future (the news feed) already decides that for itself.
       `_timeMaxMins` is kept as the one place the range is stated, rather than deleted and inlined. */
    function _timeMaxMins(){ return 1439; }
    function _updTimeMax(){ try{ if(timePicker) timePicker.removeAttribute('max'); }catch(_){} }
    /* ⚠ (#R289) THE MINUTES ARE READ BACK IN THE CHOSEN ZONE. `setHours` writes DEVICE local time,
       so with «UTC» selected the slider used to say 14:30 and set 14:30 of wherever the reader's
       computer is — the control and the clock meaning two different things, which is the whole
       defect a zone selector exists to prevent. The DATE the time is applied TO is the one the
       reader sees in the same zone, so scrubbing past midnight stays on the day on screen. */
    function _applyTimeOfDay(mins){ try{ const base=_timeBase(); mins=Math.max(0,Math.min(_timeMaxMins(),mins|0));
      const f=zFields(base); f.h=Math.floor(mins/60); f.m=mins%60;
      IntMapTime.set(zInstant(f),{allowFuture:true,source:'ui'}); }catch(_){} }
    /* (#R137) genuine, visible time-of-day effect: the day/night terminator for the selected instant (computed via the
       existing Earth-Replay solar math). Drawn while the Time tab is open; cleared otherwise. Fully guarded. */
    /* (#R180) through the contract. This held window.__imap under the name `m` and drove it raw —
       the same "handle under another name" hole #R179 closed for the additional views. */
    /* ⚠ (#R210) THE SECOND NIGHT IS GONE ══════════════════════════════════════════════════════════
       「タイムマシンで日時を動かしたときだけ、昼夜境界に新たな影ができるのはやめて。すでにあるから、
        重複して付け足す必要はない。」 #R137 added `imtm-night` — a flat 33 %-black fill of the night
       hemisphere — as the Time tab's "visible effect", and at the time nothing else drew one. #R201
       then built the real one: js/night-side.js, a per-pixel twilight ramp with VIIRS city lights,
       which follows window.IntMapTime and therefore ALREADY moves when the time machine does. Since
       then opening the Time tab painted a second, cruder terminator over the good one — two edges,
       slightly apart, both moving.
       The function stays and always CLEARS, rather than being deleted with its callers: the layer
       may already exist in a session that opened the tab before this deploy, and a removed function
       would leave that fill on the map with nothing left that knows how to empty it. */
    function _tmTerminator(){ try{ const E=GE(); if(!(E&&E.hasRenderer())||!_imCanDraw()) return;
      if(E.layers.hasSource('imtm-night')){ try{ E.layers.setSourceData('imtm-night',{type:'FeatureCollection',features:[]}); }catch(_){} }
    }catch(_){} }
    function _tmSyncTerminator(){ try{ _tmTerminator(); }catch(_){} }   /* (#R210) js/night-side.js is the day/night line — this only clears the old duplicate */
    const curY=new Date().getFullYear();
    /* (#R289) ONE DATE FORMATTER, and it prints the day the CHOSEN zone is on — which is not always
       the day the device is on. `zFields` already answers that; formatting the fields back as a
       UTC noon keeps the calendar arithmetic out of the formatter, so no zone can shift the day a
       second time. */
    /* ⚠⚠⚠ (#R698) `year:'numeric'` DROPS THE ERA SILENTLY, so a date before year 1 came out as the
       SAME STRING as a date after it. MEASURED in production on 2026-09-11, with the border
       stepper standing on 3000 BC:
           ja-JP  {year:'numeric'}            → 「3000年1月1日」      ← says AD 3000
           ja-JP  {era:'short',year:'numeric'} → 「紀元前3000年1月1日」
           en-US  {year:'numeric'}            → «Jan 1, 3000»
           en-US  {era:'short',year:'numeric'} → «Jan 1, 3000 BC»
       This is the fifth thing #R602 warned about in one sentence: a rule that is right for every
       year the caller can reach starts lying the moment the floor moves, and nothing goes red.
       #R695 moved it — the stepper's list now holds the era sheets, so its label reaches 123000 BC
       — and #R679 had already left the matching note beside `yLabel` below.
       ⚠ THE ERA IS ASKED FOR ONLY WHEN THERE IS ONE TO SAY. Requesting it unconditionally prints
       「西暦1990年10月2日」 and «Oct 2, 1990 AD» on every ordinary date, which is noise the reader
       did not have before. WHERE the word goes is CLDR's answer, not a table of ours — the same
       rule js/hist-scale.js `yearText` follows for the bare year.
       ⚠ AND `Date.UTC` IS NOT USED. It maps a year under 100 to 1900+y (#R602 paid for that four
       times in one round, #R695 twice more), which is reachable here now. */
    function _dateText(d){ try{ const f=zFields(d);
      return HS().dateText(f.Y,f.M,f.D,IntMapLang.locale(HOST.lang,'en-US'));
    }catch(_){ return d.toLocaleDateString(); } }
    const L5=IntMapLang.pick(()=>HOST.lang);
    /* ⚠ (#R679) A YEAR BELOW 1 IS NOT A NUMBER THE READER CAN READ. This was
       `y+'年'` for jp and the bare number for the other eight, which is right for
       every year the clock could reach until this round and renders «−322» now.
       The era word, and WHERE it goes relative to the digits, is CLDR's answer,
       not a table of ours — js/hist-scale.js `yearText` asks the platform. The tag
       comes from the registry because a call site gets it wrong: `htmlTag('zh')`
       is `zh-Hant`, and a bare `zh` handed to ICU resolves to Simplified. */
    const _yTag=()=>{ try{ return IntMapLang.htmlTag(HOST.lang)||'en'; }catch(_){ return 'en'; } };
    const yLabel=(y)=>{ try{ return HS().yearText(y,_yTag(),HOST.lang==='jp'?'年':null); }
      catch(_){ return HOST.lang==='jp'?(y+'年'):(''+y); } };
    /* ══ (#R421) THE BORDER-CHANGE STEPPER ══════════════════════════════════════════════════════
       「実際の国境変更日にスナップ」. `IntMapTimeBorders` owns the dates — they are the validity edges of
       the very CShapes records the polygons are drawn from, so there is no second list here that could
       drift out of step with what is on the map. This row asks three questions and writes the answer to
       the master clock, like every other input in this panel.
       ⚠ ASYNC, AND AN ANSWER CAN ARRIVE AFTER THE READER HAS MOVED ON. The 5.5 MB bundle is warmed at
       idle (js/time-borders.js), so the first clicks resolve late; `_bsSeq` drops all but the newest. */
    let _bsSeq=0;
    const _TB=()=>window.IntMapTimeBorders;
    const _bsWord=()=>L5('Borders','国境','Grenzen','Границы','Fronteras');
    /* ══ (stepper-waits-for-borders) THE STEPPER ANSWERS FOR THE WORLD THE MAP HAS FINISHED OPENING ═══════════════
       Its answers are asked of the records the map has OPENED (js/time-borders.js _EDGES — it never starts a download),
       and the map opens them while it composes the instant. Asked at once, they were asked of a half-open world.
       MEASURED on production (2026-10-11, clock to 1 July 150): `›` went to 154 for the first ~7 s — before the coast
       pieces had arrived it could not know of 151 — and the label stayed «Borders» with no year for 148 s, because
       changeAt answered null while the records were still on their way and nothing asked again. So both wait for
       `settled()` — the turn the clock event opened for this instant's borders, the one the subdivisions already wait
       on — taken one microtask late, after the clock's synchronous broadcast has reached js/time-borders.js too. */
    const _bsReady=(TB)=>Promise.resolve().then(()=>(TB.settled?TB.settled():null)).catch(()=>null);
    function _bsInRange(y){ try{ const r=_TB().range(); return y>=r.min&&y<=r.max; }catch(_){ return false; } }
    function syncBorderStep(e){ if(!bStep) return;
      /* shown by the INSTANT, not by the open tab: the borders are on the map whichever tab is up */
      const show=!e.isLive&&_bsInRange(e.year); bStep.style.display=show?'':'none'; if(!show) return;
      /* ⚠ NAME THE ROW SYNCHRONOUSLY. The date arrives from a promise, and on a phone the 5.5 MB
         bundle is not prefetched at all (js/time-borders.js), so the answer can be seconds away —
         measured blank for >1.5 s at 375 px. A control that appears with no label reads as broken. */
      if(bStepLbl&&!bStepLbl.textContent) bStepLbl.textContent=_bsWord();
      const TB=_TB(); if(!TB||!TB.changeAt) return; const my=++_bsSeq;
      _bsReady(TB).then(()=>Promise.all([TB.changeAt(e.when),TB.changeBefore(e.when),TB.changeAfter(e.when)])).then(function(r){
        if(my!==_bsSeq) return;
        /* (border-stepper-every-record) a change the records state only to the year is printed as the year — «Jan 1, 127»
           was a day nobody stated (js/time-borders.js changePrecision; year-book and Atlas already read it). The year is the
           LOCAL one, like the key it came from (_kToDate) — a display zone could move 1 January into the year before */
        if(bStepLbl){
          const d=r[0], precision=d&&TB.changePrecision?.(d);
          const shown=!d?null:precision==='year'?yLabel(d.getFullYear()):precision==='month'
            ?new Intl.DateTimeFormat(IntMapLang.locale(HOST.lang,'en-US'),{year:'numeric',month:'short'}).format(d)
            :_dateText(d);
          bStepLbl.textContent=shown?_bsWord()+' · '+shown:_bsWord();
        }
        if(bStepPrev) bStepPrev.disabled=!r[1];
        if(bStepNext) bStepNext.disabled=!r[2]; }).catch(function(){}); }
    function _bsStep(dir){ const TB=_TB(); if(!TB||!TB.changeAfter) return;
      let st; try{ st=IntMapTime.state(); }catch(_){ return; }
      _bsReady(TB).then(()=>(dir<0?TB.changeBefore(st.when):TB.changeAfter(st.when))).then(function(d){
        if(d) try{ IntMapTime.set(d,{source:'ui'}); }catch(_){} }).catch(function(){}); }
    /* (#R290) `on()`, `kEra()`, `HBY` and `hbAt()` lived here to fill the 「反映内容」 chips — the
       Köppen era, the historical-borders snapshot and which of the year-driven layers were on.
       That block is gone (see the note further down), and so is everything that only fed it. */
    /* localize the static chrome (title / mode buttons / back-to-now / badge / scale) */
    function localizeChrome(){
      /* ⚠ (#R289) THE NAME IS NOT TRANSLATED — it is a name. 「IntMap統一時間機能を、これより
         Chronosという名称に。マスターUIであるタイムマシンも、Chronosという名前に改名。」 What IS
         translated is the line under it, which says what the name operates. */
      if(title) title.textContent='Chronos';
      if(subEl) subEl.textContent=L5('Control IntMap’s unified time','IntMapの統一時間を操作','IntMaps einheitliche Zeit steuern','Управление единым временем IntMap','Controla el tiempo unificado de IntMap');
      if(modeYear) modeYear.textContent=L5('Year','年','Jahr','Год','Año');
      if(modeDate) modeDate.textContent=L5('Date','日付','Datum','Дата','Fecha');
      if(modeTime) modeTime.textContent=L5('Time','時刻','Zeit','Время','Hora');   /* (#R137) time-of-day · (#R293) and the forecast transport */
      buildPlayer();
      if(btnNow) btnNow.textContent=L5('Back to now','現在へ戻る','Zurück zu heute','К настоящему','Volver al presente');
      /* ⚠⚠⚠ (#R293) 「Chronosポップアップの『過去表示中』は未来でもその表示」 — TWO ELEMENTS, ONE CLAIM ════
         #R290 answered the same sentence by teaching the COLLAPSED button's subtitle (`#ntl-open-s`)
         to read the instant and choose its word. This badge — the one INSIDE the open panel, which
         is the one the reader named — is a different element, and it was still being written here,
         from the localiser, with the word hard-coded. MEASURED on production: with the clock set two
         days ahead, `#ntl-open-s` said 「Viewing the future」 and `#ntl-badge` said 「Viewing the past」
         in the same frame.
         → the badge is no longer written by `localizeChrome`; `refreshUI` owns it, beside the other
         element that makes the same claim, so one instant can only produce one word (`sideWord`). */
      if(badge) badge.textContent=sideWord(IntMapTime.state().when);
      /* (#R289) 「Chronosボタンは、いまは「過去の世界を見る／1900年から現在」となっていますが、
         「Chronos／地図の時間を操作」にして。」 — the collapsed entry point, same name, same shape. */
      try{ const ot=document.getElementById('ntl-open-t'), os=document.getElementById('ntl-open-s');
        if(ot) ot.textContent='Chronos';
        if(os) os.textContent=L5('Control the map’s time','地図の時間を操作','Die Zeit der Karte steuern','Управление временем карты','Controla el tiempo del mapa'); }catch(_){}
      /* (#R378) the direct picker's label — the field itself is the browser's, so this is the only
         word this row owns, and it is a <label for> so the text focuses the field (index.html) */
      if(jumpLbl) jumpLbl.textContent=L5('Date & time','日時','Datum & Zeit','Дата и время','Fecha y hora');
      /* (#R421) the stepper's arrows carry no text of their own — the whole control is two glyphs and a
         readout, so the words live in the title/aria pair, which is also what a screen reader announces */
      if(bStepPrev){ const t=L5('Previous border change','前の国境変更','Vorherige Grenzänderung','Предыдущее изменение границы','Cambio de frontera anterior');
        bStepPrev.title=t; bStepPrev.setAttribute('aria-label',t); }
      if(bStepNext){ const t=L5('Next border change','次の国境変更','Nächste Grenzänderung','Следующее изменение границы','Cambio de frontera siguiente');
        bStepNext.title=t; bStepNext.setAttribute('aria-label',t); }
      buildZones();
      buildScale();
      try{ if(_lapse) _lapse.then(c=>{ if(c) c.relabel(); }); }catch(_){}   /* (time-compare-lapse) the lapse row's words, in the panel's language */
    }
    /* the ONE place an instant is turned into 「past」 or 「future」 — both the badge in the panel and
       the subtitle on the collapsed button read it, so they cannot disagree (#R293) */
    function sideWord(w){ try{ return (w&&w.getTime()>Date.now())
      ? L5('Viewing the future','未来を表示中','Zukunft','Будущее','Viendo el futuro')
      : L5('Viewing the past','過去を表示中','Vergangenheit','Прошлое','Viendo el pasado'); }catch(_){ return ''; } }
    function fcValid(i){ try{ return EC().validTime(i); }catch(_){ return ''; } }
    /* the model's valid times, as instants — the transport below moves the CLOCK to one of them */
    const fcMs=(i)=>{ const t=Date.parse(fcValid(i)||''); return isFinite(t)?t:null; };
    function fcNearest(ms){ let b=-1,d=Infinity; const n=fcCount();
      for(let k=0;k<n;k++){ const t=fcMs(k); if(t==null) continue; const g=Math.abs(t-ms); if(g<d){ d=g; b=k; } }
      return b; }
    /* which step the CLOCK is standing on (− 1 when it is outside the model's window) */
    function fcAtClock(){ if(!fcReady()) return -1;
      const st=IntMapTime.state(); const ms=st.when.getTime();
      const i=fcNearest(ms); if(i<0) return -1;
      const t=fcMs(i); return (t!=null&&Math.abs(t-ms)<=3600000)?i:-1; }
    function fcGo(i){ const n=fcCount(); if(!n) return;
      i=Math.max(0,Math.min(n-1,i)); const t=fcMs(i); if(t==null) return;
      IntMapTime.set(new Date(t),{allowFuture:true,source:'ui'}); }
    /* the SAME icon declaration the weather legends read (#R284), so the two views of one clock can
       never disagree about which button is 「再生」 and which is 「次へ」 */
    /* (#R293) the transport plays the CLOCK, not the model's index: one interval, one writer.
       (time-index-unify) …and it is the SAME run the weather legend's Play starts — js/time-lapse.js, through the model's
       valid times (js/wx-ecmwf.js `play`) — so the two buttons are one player and can never run at once. */
    const fcPlaying=()=>{ try{ return !!(EC()&&EC().isPlaying()); }catch(_){ return false; } };
    function fcStop(){ if(fcPlaying()){ try{ EC().pause(); }catch(_){} } }
    function fcPlay(){ if(!fcReady()) return;
      /* off the model's window the run starts at its «now» step, as this transport always did */
      if(fcAtClock()<0) fcGo(Math.max(0,EC().nowIndex?EC().nowIndex():0));
      try{ EC().play(); }catch(_){} }
    function buildPlayer(){
      if(!playerEl) return;
      if(mode!=='time'||!fcReady()){ fcStop(); playerEl.style.display='none'; playerEl.innerHTML=''; return; }
      const P=window.IntMapWxPlayer; if(!P){ playerEl.style.display='none'; return; }
      const playing=fcPlaying();
      playerEl.style.display='flex';
      playerEl.innerHTML=P.b('first',L5('First step','最初の時刻','Erster Schritt','Первый шаг','Primer paso'),P.IC.first)
        +P.b('prev',L5('One step back','1つ前の時刻','Ein Schritt zurück','На шаг назад','Un paso atrás'),P.IC.prev)
        +P.b('play',(playing?L5('Pause','一時停止','Pause','Пауза','Pausa'):L5('Play','再生','Abspielen','Воспроизвести','Reproducir')),(playing?P.IC.pause:P.IC.play),'ecl-play')
        +P.b('next',L5('One step forward','1つ次の時刻','Ein Schritt vor','На шаг вперёд','Un paso adelante'),P.IC.next)
        +P.b('now',L5('Back to now','現在に戻る','Zurück zu jetzt','К текущему времени','Volver a ahora'),L5('Now','現在','Jetzt','Сейчас','Ahora'),'ecl-now');
      playerEl.querySelectorAll('.ecl-b').forEach(b=>{ b.onclick=()=>{ const a=b.getAttribute('data-act');
        const i=fcAtClock();
        if(a==='first'){ fcStop(); fcGo(0); }
        else if(a==='prev'){ fcStop(); fcGo((i<0?0:i)-1); }
        else if(a==='next'){ fcStop(); fcGo((i<0?-1:i)+1); }
        else if(a==='now'){ fcStop(); IntMapTime.setNow({source:'ui'}); }
        else if(a==='play'){ if(fcPlaying()) fcStop(); else fcPlay(); }
        buildPlayer(); refreshUI(IntMapTime.state()); }; });
    }
    /* built once and only its VALUE re-set afterwards — the same rule the year <select> follows
       (#R266): rebuilding the list would close the dropdown under the finger that opened it. */
    function buildZones(){ if(!zoneSel) return;
      if(zoneLbl) zoneLbl.textContent=L5('Clock','時刻の基準','Uhr','Часы','Reloj');
      const sig=String(HOST.lang)+'|'+String((()=>{ try{ return HOST.userTZ; }catch(_){ return ''; } })());
      if(zoneSel.getAttribute('data-built')!==sig){
        const esc=(x)=>window.IntMapSafe.html(String(x));
        const opt=(v)=>'<option value="'+esc(v)+'">'+esc(zoneName(v))+'</option>';
        zoneSel.innerHTML=opt('user')+opt('UTC')+opt('map')
          +'<optgroup label="'+esc(L5('Time zones','タイムゾーン','Zeitzonen','Часовые пояса','Husos horarios'))+'">'
          +ZONES.map(opt).join('')+'</optgroup>';
        zoneSel.setAttribute('data-built',sig); }
      zoneSel.value=zone;
      if(zoneLbl){ try{ zoneLbl.title=zoneOffText(IntMapTime.when()); }catch(_){} }
    }
    /* ══ ⚠⚠⚠ (#R293) 「Chronosの地図中心の標準時にする機能、機能していない」 — THE THIRD TIME, AND THE
       THIRD DIFFERENT CAUSE ═══════════════════════════════════════════════════════════════════
       #R289 published the accessor; #R290 found that a second `window.IntMapTimeZones=` forty lines
       below replaced it and fixed that. MEASURED on production THIS round, with all six members
       present and `offsetAt` answering correctly (Tokyo +9, New York −5): a reader who had chosen
       the option in an EARLIER SESSION still got their own device clock.

           localStorage intmap_chronos_zone = 'map'   (restored)
           the <select>                     = 'map'   (restored)
           IntMapTimeZones.ready()          = FALSE
           map centred on New York, panel says 17:58 · UTC+09:00   ← the device, in Tokyo

       `ensure()` — the only thing that FETCHES the polygons — was called from ONE place: this
       change handler. A preference restored from localStorage fires no change event, so the data
       was never asked for, `offsetAt` returned null for ever, and `zSpec()` fell to `{local:true}`
       — the fallback #R290 already knew was written to be silent.
       → asking is a function, and it is called from BOTH doors: when the reader picks the option
       AND when a restored preference already is it.

       ⚠ AND IT HAS TO FOLLOW THE MAP. 「地図中心の」 is a claim about where the camera is, so an
       answer computed once when the option was chosen is only right until the reader pans. The
       panel closes on `dragstart`, so this costs one recomputation per view, not one per frame. */
    /* ⚠⚠⚠ (#R293 追記) …AND THE FIRST VERSION OF THIS FIX FELL INTO THE SAME SILENCE IT WAS FIXING.
       MEASURED on the deployed build, preference restored, map centred on New York:
           <select> = 'map'   ·   IntMapTimeZones.ready() = FALSE   ·   panel 19:56 · UTC+09:00
       i.e. the device clock, again. The accessor is published by js/layer-packs.js, which
       js/app-body.js calls at line 4296; this module is called at 3041. So at init
       `window.IntMapTimeZones` DOES NOT EXIST YET, and `TZ&&TZ.ensure` — written to be safe — was
       a second silent fallback in the same place as the first.
       → poll for the owner, the way every other cross-module reader in this app does
       (js/weather.js `wireClock`, js/wx-ecmwf.js `wireClock`). Sixty tries at 200 ms is twelve
       seconds; a reader whose zone is not 'map' never enters the ladder at all. */
    function zoneEnsure(n){ if(zone!=='map') return;
      let TZ=null; try{ TZ=window.IntMapTimeZones; }catch(_){}
      if(!TZ||!TZ.ensure){ if((n|0)<60) setTimeout(()=>zoneEnsure((n|0)+1),200); return; }
      try{ if(TZ.ready&&TZ.ready()){ refreshUI(IntMapTime.state()); return; }
        TZ.ensure().then(()=>{ try{ refreshUI(IntMapTime.state()); }catch(_){} });
      }catch(_){} }
    if(zoneSel) zoneSel.addEventListener('change',()=>{ zone=zoneSel.value||'user';
      try{ localStorage.setItem(ZKEY,zone); }catch(_){}
      zoneEnsure();
      try{ refreshUI(IntMapTime.state()); }catch(_){} });
    /* the ruler's marks, from the rail itself — one owner for both rows below */
    function _yearTicks(a,b){ try{ return HS().niceTicks(a,b,64); }catch(_){ return [a,b]; } }
    function buildScale(){ if(!scale){ buildTicks(); return; } const now=L5('Now','現在','Jetzt','Сейчас','Ahora');
      /* (#R349) the year ruler starts at the kernel's floor and steps in even fifties to the end of
         the last full century, so extending the clock moves the ticks with it instead of leaving a
         first tick that stands fifty years inside the track. */
      /* ⚠ (#R679) THIS WAS A FIFTY-YEAR STEP FROM THE FLOOR. Right for a floor of
         1850 and then of 1, and with the floor at −122999 it emits 2,499 <span>s —
         a flex row that spaces them evenly, i.e. 2,499 labels claiming positions
         they are not at. Same derivation as the ruler, same reason (#R337: the
         position has to be COMPUTED from the value, and this row cannot compute
         one — so at least it must not carry more labels than it can place). */
      const yTicks=()=>_yearTicks(YMIN(),2000).slice(0,8).map(y=>'<span>'+IntMapSafe.html(yLabel(y))+'</span>').join('');
      scale.innerHTML=(mode==='year')
        ? yTicks()+'<span>'+now+'</span>'
        : (mode==='time')
        /* (#R337) still written, and hidden by `buildTicks` the moment the ruler exists — a page
           whose index.html predates `#ntl-ticks` keeps these five labels rather than nothing. */
        ? '<span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>'
        : '<span>'+L5('−10y','10年前','−10 J','−10 л','−10 a')+'</span><span>'+L5('−5y','5年前','−5 J','−5 л','−5 a')+'</span><span>'+now+'</span>';
      buildPeek(now); buildTicks(); }
    /* ══ (first-impression) THE YEAR, ON THE FIRST SCREEN ═══════════════════════════════════════════════
       about.html promises «Every year of the world, on one map», and the first screen said so with a 23 px
       clock in a corner: nothing on it told a new reader that the map is not only today's. So the COLLAPSED
       entry carries the axis itself — a short rail beside the button, from the kernel's floor to now, with a
       few marks on it and a dot where the map is. A mark is an exact jump, and the rail between the marks is
       SCRUBBABLE — by drag and by wheel — (「Chronosボタンでスクロールするときに、1900や1600、123000BCといった目盛りの
       或る年代にしか離散的にしかスクラブできないのは不便。」). Every route writes the master clock through the ONE
       rule the Year slider uses (`writeYearAtPos`: setYear, or setNow at the end), so the map, the button's own label and its accent all
       follow through the one subscriber below (refreshUI), and nothing here keeps a second idea of the year.
       ⚠ NOTHING IS INVENTED HERE. The ends are the kernel's (`YMIN()`, `curY`), the positions are the rail's
       own mapping (`y2p`, js/hist-scale.js — the same one the slider uses, so a mark sits where the slider would
       put that year), and the marks are `niceTicks` — the derivation the ruler above already uses, asked for
       a handful instead of sixty-four. No list of «interesting years» to maintain (#R349, #R679).
       ⚠ NOT A POP-UP AND NOT A CARD (#R104 retired the welcome card on the reader's instruction): it opens
       nothing, it moves nothing until it is pressed, dragged or wheeled, and it is part of the button the reader already had.
       ⚠ Desktop only, by the stylesheet: on a phone the collapsed entry is the sheet head's clock (mobile-shell). */
    const peek=document.getElementById('ntl-peek');
    let _peekHere=null;
    /* the ONE rule that turns a rail position into a write on the master clock — the Year slider's 'input' handler
       and the peek rail both go through it (one judgment, one place) */
    /* (mobile-product) the rule itself is js/chronos.js `writeRailPos` — the phone's clock thumb (js/time-thumb.js) is a third rail */
    function writeYearAtPos(p){ return writeRailPos(p); }
    /* one write per animation frame: a pointer or wheel burst keeps only its latest position */
    let _pkScrubbed=false, _pkPos=null, _pkRaf=0, _pkLast=null, _pkFloat=null;
    function peekWrite(p){ _pkPos=p; if(_pkRaf) return; _pkRaf=requestAnimationFrame(()=>{ _pkRaf=0; const q=_pkPos; _pkPos=null; if(q==null) return;
      try{ _pkLast=Math.min(writeYearAtPos(q),curY); }catch(_){} }); }
    /* the float position behind the wheel: the clock holds integer years, so small deltas accumulate here; it is
       re-read from the clock whenever the clock moved for any other reason than our last write */
    function peekFloat(){ let e=null; try{ e=IntMapTime.state(); }catch(_){}
      const clockY=e?(e.isLive?curY:e.year):null;   /* a write still waiting for its frame is ours too */
      if(_pkFloat==null||(!_pkRaf&&clockY!==_pkLast)){ _pkFloat=e?(e.isLive?YPOS:y2p(e.year)):0; _pkLast=null; }
      return _pkFloat; }
    const peekClamp=p=>Math.max(0,Math.min(YPOS,p));
    if(peek) peek.addEventListener('wheel',ev=>{ ev.preventDefault(); ev.stopPropagation();
      const tr=peek.querySelector('.ntl-peek-track'), w=tr&&tr.getBoundingClientRect().width; if(!(w>0)) return;
      let d=ev.deltaY||ev.deltaX; if(ev.deltaMode===1) d*=16;   /* lines → px */
      /* 0.25 = how far a wheel pixel travels, as a fraction of a track pixel. ESTIMATE, not measured on a device: a 100 px notch
         then moves 25 px of track (~7% of a 360 px rail), slow enough to stop on one year in the dense recent part of the
         rail and still cross the whole rail in about 14 notches. Lapses when the rail's width or a device's notch size
         changes — retune against a real mouse and trackpad. */
      _pkFloat=peekClamp(peekFloat()+d*YPOS/w*0.25); peekWrite(_pkFloat); },{passive:false});
    /* `nowT` is buildScale's own «Now» — the word the ruler under the slider already ends on */
    function buildPeek(nowT){ if(!peek) return;
      const lo=YMIN();
      let marks=[]; try{ marks=HS().niceTicks(lo,curY,6); }catch(_){ marks=[lo]; }
      marks=marks.filter(y=>y>=lo&&y<curY);
      if(marks[0]!==lo) marks.unshift(lo);   /* the floor is always the first mark: it is the claim «from here» */
      const pct=p=>(Math.max(0,Math.min(YPOS,p))/YPOS*100).toFixed(3)+'%';
      peek.setAttribute('aria-label',L5('Show the map in another year','地図を別の年で見る'));
      const track=document.createElement('div'); track.className='ntl-peek-track';
      const mk=(key,label,p,go)=>{ const b=document.createElement('button'); b.type='button'; b.className='ntl-peek-m';
        b.dataset.year=key; b.style.setProperty('--p',pct(p)); b.textContent=label; b.title=label;
        b.addEventListener('click',ev=>{ ev.stopPropagation(); if(_pkScrubbed){ _pkScrubbed=false; return; } go(); });   /* a scrub must not end in a mark's click: it would snap back to that mark's year */ track.appendChild(b); };
      marks.forEach(y=>mk(String(y),yLabel(y),y2p(y),()=>IntMapTime.setYear(y,{source:'ui'})));
      mk('now',nowT,YPOS,()=>IntMapTime.setNow({source:'ui'}));
      _peekHere=document.createElement('span'); _peekHere.className='ntl-peek-here'; _peekHere.setAttribute('aria-hidden','true');
      track.appendChild(_peekHere);
      peek.replaceChildren(track);
      /* DRAG / PRESS on the rail. A press that never moves ≥3 px is a click: on a mark that mark's own exact jump runs
         (not written twice here); on bare track it jumps to where it was pressed. ≥3 px makes it a scrub. */
      let down=null;
      const posOf=ev=>{ const r=track.getBoundingClientRect(); return r.width>0?peekClamp((ev.clientX-r.left)/r.width*YPOS):0; };
      track.addEventListener('pointerdown',ev=>{ if(ev.button>0||ev.isPrimary===false) return; ev.stopPropagation();
        down={ id:ev.pointerId, x:ev.clientX, onMark:!!(ev.target.closest&&ev.target.closest('.ntl-peek-m')), moved:false }; _pkScrubbed=false; });
      track.addEventListener('pointermove',ev=>{ if(!down||ev.pointerId!==down.id) return; ev.stopPropagation();
        if(!down.moved){ if(Math.abs(ev.clientX-down.x)<3) return; down.moved=true; _pkScrubbed=true; peek.classList.add('scrub');
          try{ track.setPointerCapture(ev.pointerId); }catch(_){} }
        _pkFloat=posOf(ev); peekWrite(_pkFloat); });
      const end=(ev,cancel)=>{ if(!down||ev.pointerId!==down.id) return; ev.stopPropagation(); const d=down; down=null; peek.classList.remove('scrub');
        if(!d.moved&&!d.onMark&&!cancel){ _pkFloat=posOf(ev); peekWrite(_pkFloat); }
        if(_pkScrubbed) setTimeout(()=>{ _pkScrubbed=false; },0); };
      track.addEventListener('pointerup',ev=>end(ev,false));
      track.addEventListener('pointercancel',ev=>end(ev,true));
      track.addEventListener('lostpointercapture',ev=>end(ev,true));
      try{ placePeek(IntMapTime.state()); }catch(_){}
      thinPeek(); }
    /* where the map is on the rail — the same position the Year slider would show for this instant */
    function placePeek(e){ if(!_peekHere||!e) return;
      const p=e.isLive?YPOS:y2p(e.year);
      _peekHere.style.setProperty('--p',(Math.max(0,Math.min(YPOS,p))/YPOS*100).toFixed(3)+'%');
      if(peek) peek.querySelectorAll('.ntl-peek-m').forEach(b=>b.classList.toggle('on',
        e.isLive?b.dataset.year==='now':(b.dataset.year!=='now'&&+b.dataset.year===e.year))); }
    /* ⚠ A MARK THAT WOULD SIT ON ITS NEIGHBOUR'S LABEL IS HIDDEN, MEASURED ON THE LABELS AS DRAWN — not by a
       spacing constant: the label widths are the language's and the font's, and the rail's width is the
       stylesheet's. The floor and «Now» always stay (they are the claim); a hidden mark is still in the DOM,
       so the next layout can bring it back. Runs again when the window is resized. */
    function thinPeek(){ if(!peek) return; requestAnimationFrame(()=>{ try{
      const ms=Array.from(peek.querySelectorAll('.ntl-peek-m')); if(ms.length<3) return;
      ms.forEach(b=>b.classList.remove('thin'));
      const box=b=>b.getBoundingClientRect(); const last=box(ms[ms.length-1]);
      if(!(last.width>0)) return;   /* not laid out (a phone, or a hidden panel): nothing to measure */
      let prev=box(ms[0]);
      for(let i=1;i<ms.length-1;i++){ const r=box(ms[i]);
        if(r.left<prev.right||r.right>last.left){ ms[i].classList.add('thin'); continue; }
        prev=r; }
    }catch(_){} }); }
    /* (map-chrome-layout) the rail's width is the map frame's now (css `.map-frame`), and a side panel opening changes it
       without resizing the window — so the signal is the rail's own box, not the window's */
    try{ if(peek && typeof ResizeObserver==='function') new ResizeObserver(()=>thinPeek()).observe(peek); else window.addEventListener('resize',()=>thinPeek()); }catch(_){ window.addEventListener('resize',()=>thinPeek()); }
    /* ══ ⚠⚠⚠ (#R337) THE TIME TAB HAD FIVE NUMBERS, NOT A SCALE ═══════════════════════════════
       「ChronosのTimeのタイムスライダーは、目盛りを付けるように。」 What stood under the Time slider
       was `.ntl-scale` — five labels in a flex row spaced by `justify-content:space-between`, with
       nothing marking WHERE on the axis each one falls. Two things were wrong with using it here:
       ⚠ IT IS ON THE FAR SIDE OF THE FORECAST PLAYER. The markup order is slider → `.ntl-player`
       (the ECMWF transport, shown in this tab whenever a forecast is loaded) → `.ntl-scale`, so the
       numbers sat below a row of buttons. A graduation detached from its axis is not a graduation.
       ⚠ FLEXBOX SPACES LABELS EVENLY, WHICH IS NOT THE SAME AS PLACING THEM. It happens to be
       nearly right for a 0–1439 axis cut into quarters and it is not right in general — the
       position has to be COMPUTED FROM THE VALUE, or the next range that is not a round number
       silently lies about where its own marks are.
       → this ruler, in its own element directly under the slider (index.html `#ntl-ticks`): one
       mark per HOUR at `(v − min) / (max − min)` of the rail, every sixth mark labelled. The Year
       and Date tabs keep `.ntl-scale` exactly as it was — they were not part of the report.
       ⚠ `_timeMaxMins()` IS THE ONE PLACE THE RANGE IS STATED (#R210). The last mark is drawn at
       that value, not at a typed 1440, so a future round that shortens the axis moves the ruler
       with it instead of leaving marks pointing at minutes the slider cannot reach. */
    /* ══ ⚠⚠⚠ (#R679) THE SPACING RULE WAS AN ESTIMATE, AND THE ESTIMATE WAS WRONG ═══════════════
       The emitter above keeps a label only once a fixed fraction of the rail has passed since the
       last one — which assumes every label is the same width. It is not: the deep band introduced
       「123000 BC」/「紀元前123000年」/«123000 г. до н. э.», several times the width of «1880», and
       MEASURED on the built panel the first two labels overlapped by 22 px.
       ⚠ A WIDER FRACTION WOULD BE A SECOND ESTIMATE. The width depends on the reader's language,
       their font, and the panel's own width — three things this code cannot know and the browser
       already does. So the marks are emitted generously and the LABELS are thinned against their
       real boxes, once, after layout. #R660's rule: ask the thing that knows.
       ⚠ «Now» IS THE ONE THAT SURVIVES A COLLISION AT THE END — it is the anchor the reader
       returns to, and an unlabelled right edge reads as a broken ruler. */
    function _thinLbl(el){ try{
      const bs=[...el.querySelectorAll('.ntl-tk b')]; if(bs.length<2) return;
      const GAPPX=4;   /* the smallest gap that still reads as two labels rather than one word */
      const box=b=>{ const r=b.getBoundingClientRect(); return {l:r.left,r:r.right}; };
      const last=bs[bs.length-1], lastBox=box(last);
      let keptR=-Infinity;
      for(let i=0;i<bs.length-1;i++){ const bx=box(bs[i]);
        /* ⚠ THE MARK GOES BACK TO BEING A MINOR ONE. `.ntl-tk.maj i` is taller and darker (css/
           intmap.css) because it is the one carrying a label; leaving the class on a tick whose
           label was just dropped draws a major tick with nothing under it, which reads as a label
           that failed to render rather than as an ordinary graduation. */
        if(bx.l < keptR+GAPPX || bx.r+GAPPX > lastBox.l){
          try{ bs[i].parentNode.classList.remove('maj'); }catch(_){}
          bs[i].remove(); bs[i]=null; continue; }
        keptR=bx.r; }
    }catch(_){} }
    function buildTicks(){ if(!ticks) return;
      /* ══ (#R604) THE YEAR TAB JOINS THE RULER, FOR THE REASON THE RULER EXISTS ══════════════════
         `.ntl-scale` is a flex row spaced by `justify-content:space-between`, i.e. it places labels
         EVENLY. That was near enough while the year rail was linear and is simply false now that it
         is piecewise (`y2p` above) — «1500» would sit at the middle of a track whose middle is 1850.
         The comment on the Time tab already says it: the position has to be COMPUTED FROM THE VALUE.
         Same element, same marks, same class names; only the list of values differs.
         ⚠ The tick list is CLIPPED to the kernel's floor rather than typed twice, so a future round
         that raises or lowers `IntMapTime.min` moves the ruler with it. */
      if(mode==='year'){
        const a=YMIN(), want=_yearTicks(a,curY),
              maj=null;
        /* ⚠ (#R679) THE MARKS ARE DERIVED AND THE LABELS ARE THINNED, because the
           list that used to be here started at 1 and the rail now starts 123,000
           years earlier — a written list produces NO mark in the whole band it did
           not know about, and nothing fails when that happens. `niceTicks` walks
           this rail and rounds to numbers a person recognises (js/hist-scale.js).
           ⚠ LABELLING EVERY MARK WOULD OVERLAP. The track measures ~340 px and an
           era-formatted label runs to about ten characters (「紀元前123000年」,
           «123000 г. до н. э.»), so a label needs roughly an eighth of the track to
           itself; marks are drawn at every tick and a label is emitted only once
           that much rail has passed since the last one, and never so close to the
           end that it collides with «Now». EXPIRES if the panel's width changes. */
        let h='', lastLbl=-1e9; const LBL=0.12*YPOS;
        for(const y of want){ if(y<a||y>=curY) continue;
          const p=y2p(y), lbl=(p-lastLbl)>=LBL&&(YPOS-p)>=LBL; if(lbl) lastLbl=p;
          h+='<span class="ntl-tk'+(lbl?' maj':'')+(y===a?' first':'')+'" style="--p:'
            +(p/YPOS).toFixed(4)+'"><i></i>'+(lbl?('<b>'+IntMapSafe.html(yLabel(y))+'</b>'):'')+'</span>'; }
        h+='<span class="ntl-tk maj last" style="--p:1.0000"><i></i><b>'+L5('Now','現在','Jetzt','Сейчас','Ahora')+'</b></span>';
        ticks.innerHTML=h; ticks.style.display=''; if(scale) scale.style.display='none'; _thinLbl(ticks); return;
      }
      if(mode!=='time'){ ticks.innerHTML=''; ticks.style.display='none'; if(scale) scale.style.display=''; return; }
      const mx=_timeMaxMins()||1439;
      let h='';
      for(let hr=0;hr<=24;hr++){
        const v=Math.min(hr*60,mx), p=(mx>0)?(v/mx):0, maj=(hr%6===0);
        h+='<span class="ntl-tk'+(maj?' maj':'')+(hr===0?' first':'')+(hr===24?' last':'')
          +'" style="--p:'+p.toFixed(4)+'"><i></i>'
          +(maj?('<b>'+String(hr).padStart(2,'0')+':00</b>'):'')+'</span>';
      }
      ticks.innerHTML=h; ticks.style.display='';
      /* the ruler carries this tab's labels, so the row on the far side of the player is not a
         second copy of them */
      if(scale) scale.style.display='none'; }
    function applyMode(m){ mode=m;
      if(modeYear) modeYear.classList.toggle('on',m==='year');
      if(modeDate) modeDate.classList.toggle('on',m==='date');
      if(modeTime) modeTime.classList.toggle('on',m==='time');
      if(datePicker) datePicker.style.display=(m==='date')?'':'none';
      if(timePicker) timePicker.style.display=(m==='time')?'':'none';
      /* the slider is the active tab's axis, so the active tab is its name (index.html starts it on Year) */
      if(slider&&(m==='year'||m==='date'||m==='time')) slider.setAttribute('aria-labelledby','ntl-mode-'+m);
      if(m==='year'){ slider.min='0'; slider.max=String(YPOS); slider.step='1'; }   /* (#R604) a POSITION, read through p2y/y2p */
      else if(m==='time'){ slider.min='0'; slider.max=String(_timeMaxMins()); slider.step='1'; _updTimeMax(); }   /* (#R137) minutes-of-day; (#R210) the whole day, today included */
      else { slider.min='0'; slider.max='3650'; slider.step='1'; }
      if(m!=='time') _tmTerminator(false);   /* (#R137) leaving Time mode clears the day/night overlay */
      buildScale(); buildPlayer();
      try{ if(_lapse) _lapse.then(c=>{ if(c) c.panelMode(m); }); }catch(_){}   /* (time-compare-lapse) the lapse steps in this tab's unit */
      try{ refreshUI(IntMapTime.state()); }catch(_){}
    }
    /* (#R290) 「反映内容を表示する箇所はいらない」 — `buildSynced` built the 「Applied」 label and one
       chip per time-aware subsystem. It is gone with its markup. The hook other modules poke when
       their own year changes stays declared and does nothing, so a caller that has not been
       rebuilt is not a TypeError (js/time-countries.js calls it defensively already). */
    window._imTimeSyncedRefresh=()=>{};
    /* (time-compare-lapse) THE TIME-LAPSE — the clock played forward, beside the forecast transport and separate from it
       (that one steps a model's valid times; this one steps years, days or hours). Its module is fetched the first time
       the panel opens, and its unit follows this panel's tab while nothing is playing. See js/time-lapse.js. */
    const lapseEl=document.getElementById('ntl-lapse');
    let _lapse=null;
    function lapseMount(){ if(!lapseEl||_lapse) return _lapse;
      _lapse=import('./time-lapse.js').then(m=>m.mountLapse(lapseEl,{ lang:()=>HOST.lang, mode:()=>mode })).catch(()=>null);
      return _lapse; }
    /* (map-layer-system) THE YEAR BOOK — the instant on the clock as a page you read: the polities the border record
       draws, the days it changes, the wars it documents, Maddison's figures, what the layers can draw. One button
       above the time-lapse, built here so the shell's markup is unchanged; the module (js/year-book.js) is fetched
       when it is pressed. */
    let ybBtn=null;
    function ybMount(){ if(ybBtn||!lapseEl||!lapseEl.parentNode) return;
      ybBtn=document.createElement('button'); ybBtn.type='button'; ybBtn.id='ntl-yearbook'; ybBtn.className='ntl-yb';
      const lbl=()=>{ ybBtn.textContent=IntMapLang.t(HOST.lang,'Read this year','この年を読む'); };
      lbl(); bus.on('intmap-lang',lbl);
      ybBtn.onclick=()=>{ import('./year-book.js').then(m=>m.openFromPage({ lang:()=>HOST.lang, countryStats:()=>HOST.countryStats, escape:(s)=>IntMapSafe.html(s) })).catch(()=>{}); };
      lapseEl.parentNode.insertBefore(ybBtn,lapseEl); tnMount(); }
    /* (then-now-card) THEN & NOW — 「あの頃といま」: the place on the map at two instants, a divider between them (js/compare.js
       thenNow). From here the instant on this clock is the THEN when it is in the past, and the map goes to the present; on
       the present the comparison window's year field is focused for the reader's own year. Beside the year book, built here
       for the same reason (the shell's markup is unchanged). */
    let tnBtn=null;
    function tnMount(){ if(tnBtn||!ybBtn||!ybBtn.parentNode) return;
      tnBtn=document.createElement('button'); tnBtn.type='button'; tnBtn.id='ntl-thennow'; tnBtn.className='ntl-yb';
      const lbl=()=>{ tnBtn.textContent=IntMapLang.t(HOST.lang,'Then & now — swipe to compare','あの頃といま — スワイプで比べる'); };
      lbl(); bus.on('intmap-lang',lbl);
      tnBtn.onclick=()=>{ try{ compareTime.thenNow({}); }catch(_){} };
      ybBtn.parentNode.insertBefore(tnBtn,ybBtn.nextSibling); paMount(); }
    /* (hist-product) RISE AND FALL — one polity read across the whole of time: when the map draws it, how large, and the
       year of its largest drawn extent (js/polity-arc.js, fetched when it is pressed). Beside the two above, for the same reason. */
    let paBtn=null;
    function paMount(){ if(paBtn||!tnBtn||!tnBtn.parentNode) return;
      paBtn=document.createElement('button'); paBtn.type='button'; paBtn.id='ntl-polityarc'; paBtn.className='ntl-yb';
      const lbl=()=>{ paBtn.textContent=IntMapLang.t(HOST.lang,'Rise and fall of a polity','政体の盛衰'); };
      lbl(); bus.on('intmap-lang',lbl);
      paBtn.onclick=()=>{ import('./polity-arc.js').then(m=>m.openArc({ lang:()=>HOST.lang })).catch(()=>{}); };
      tnBtn.parentNode.insertBefore(paBtn,tnBtn.nextSibling); fhMount(); }
    /* (wave4-history) FAMILY HISTORY ACROSS BORDERS — the reader's own people, read at their own days over the same border
       records (js/family-history.js, fetched when it is pressed). Beside the three above, for the same reason. The
       gazetteer the sheet locates place names with is the search's own (HOST.localFuzzyPlaces). */
    let fhBtn=null;
    function fhMount(){ if(fhBtn||!paBtn||!paBtn.parentNode) return;
      fhBtn=document.createElement('button'); fhBtn.type='button'; fhBtn.id='ntl-family'; fhBtn.className='ntl-yb';
      const lbl=()=>{ fhBtn.textContent=IntMapLang.t(HOST.lang,'Family history across borders','家族史と国境'); };
      lbl(); bus.on('intmap-lang',lbl);
      fhBtn.onclick=()=>{ import('./family-history.js').then(m=>m.openFamily({ lang:()=>HOST.lang, local:(q)=>HOST.localFuzzyPlaces(q) })).catch(()=>{}); };
      paBtn.parentNode.insertBefore(fhBtn,paBtn.nextSibling); }
    /* WRITE side: inputs → kernel */
    tg.onclick=()=>{ tl.classList.toggle('collapsed'); if(!tl.classList.contains('collapsed')){ localizeChrome(); try{ refreshUI(IntMapTime.state()); }catch(_){} lapseMount(); ybMount(); } _tmSyncTerminator(); };
    if(closeX) closeX.onclick=()=>{ tl.classList.add('collapsed'); _tmSyncTerminator(); };
    if(bStepPrev) bStepPrev.onclick=()=>_bsStep(-1);   /* (#R421) */
    if(bStepNext) bStepNext.onclick=()=>_bsStep(1);
    if(modeYear) modeYear.onclick=()=>applyMode('year');
    if(modeDate) modeDate.onclick=()=>applyMode('date');
    if(modeTime) modeTime.onclick=()=>applyMode('time');   /* (#R137) · (#R293) and the forecast */
    /* the one entry point a weather legend uses to reach this control — it opens the strip on the
       「時刻」 tab, which is where the model's transport now lives (「わざわざ分けるな」, twice over) */
    window._imTimeMachineForecast=()=>{ try{ tl.classList.remove('collapsed'); localizeChrome(); applyMode('time'); lapseMount(); }catch(_){} };
    slider.addEventListener('input',()=>{ if(_self) return;
      if(mode==='year'){ writeYearAtPos(parseInt(slider.value,10)); }
      else if(mode==='time'){ _applyTimeOfDay(parseInt(slider.value,10)||0); }   /* (#R137) minutes-of-day → clock */
      else { IntMapTime.setDaysAgo(3650-parseInt(slider.value,10),{source:'ui'}); } });
    if(datePicker) datePicker.addEventListener('change',()=>{ if(_self) return; if(!datePicker.value){ IntMapTime.setNow({source:'ui'}); } else { const d=new Date(datePicker.value+'T00:00:00'); if(!isNaN(d.getTime())) IntMapTime.set(d,{source:'ui'}); } });
    if(timePicker) timePicker.addEventListener('change',()=>{ if(_self) return; const v=timePicker.value; if(!v) return; const p=String(v).split(':'); _applyTimeOfDay((+p[0]||0)*60+(+p[1]||0)); });   /* (#R137) */
    /* ══ (#R378) the direct picker WRITES the master clock, like every other input in this panel ══
       ⚠ IT IS DEBOUNCED, AND THE REASON IS THE CONTROL'S OWN TYPING BEHAVIOUR. A native date field
       edited from the keyboard emits a COMPLETE value after every keystroke, so «1990» arrives as
       four separate values (0001, 0019, 0199, 1990). Writing each of them to the kernel would send
       every time-aware subsystem — borders, statistics, the climate era, the terminator — to three
       instants nobody asked for on the way to the one they did. One write per burst; the calendar
       popup, which produces a single value, is unaffected at 320 ms.
       ⚠ AND IT MAY NAME A FUTURE INSTANT (`allowFuture`), because `fcMaxMs()` is the only thing that
       decides how far — the same bound `#ntl-date` advertises. Without the flag the kernel turns
       any future instant into LIVE, and a control whose own `max` reaches the model's last hour
       would silently answer «now» for every hour it offers past this one. */
    let jumpTimer=0;
    function jumpCommit(){ jumpTimer=0; if(!jumpEl) return;
      if(!jumpEl.value){ IntMapTime.setNow({source:'ui'}); return; }   /* cleared = live, as `#ntl-date` already means */
      const d=jumpParse(jumpEl.value); if(!d){ try{ refreshUI(IntMapTime.state()); }catch(_){} return; }
      IntMapTime.set(new Date(Math.min(d.getTime(),fcMaxMs())),{allowFuture:true,source:'ui'}); }
    if(jumpEl){ const jumpQueue=()=>{ if(_self) return; clearTimeout(jumpTimer); jumpTimer=setTimeout(jumpCommit,320); };
      jumpEl.addEventListener('input',jumpQueue);
      jumpEl.addEventListener('change',jumpQueue);
      /* the field is not rewritten while it has focus (see refreshUI), so leaving it is where the
         clock's answer — clamped floor, clamped ceiling, another control's instant — is reconciled */
      jumpEl.addEventListener('blur',()=>{ try{ refreshUI(IntMapTime.state()); }catch(_){} }); }
    if(btnNow) btnNow.onclick=()=>IntMapTime.setNow({source:'ui'});
    /* READ side: kernel → this widget's UI */
    function refreshUI(e){ _self=true; try{
      refreshNameDateNote(e);
      queueCreditSpace();
      /* (#R293) the badge is a claim about the CHOSEN INSTANT, so it is written where the instant
         arrives — not once, from the localiser, in the word that happened to be true in #R105 */
      if(badge&&!e.isLive) badge.textContent=sideWord(e.when);
      try{ syncBorderStep(e); }catch(_){}   /* (#R421) the day the borders on screen came into being */
      if(mode==='time'){ /* (#R137) Time tab: show the time-of-day of the current instant (now when live).
                           (#R139) keep the slider/picker max at "now" while the selected date is today (no future). */
        const w=e.when; const maxM=_timeMaxMins();
        if(slider.max!==String(maxM)) slider.max=String(maxM); _updTimeMax();
        const zf=zFields(w); let mins=zf.h*60+zf.m; if(mins>maxM) mins=maxM;   /* (#R289) in the chosen zone */
        tl.classList.toggle('active',!e.isLive);
        bigval.textContent=_hm(w);
        /* ⚠ (#R313) THE SAME `_dateText` THE DATE TAB USES — so the two tabs can never name different
           days for one instant. It resolves the day in the zone the reader CHOSE (#R289), which is
           the only day this readout could honestly claim: the clock beside it is that zone's. */
        if(bigdate) bigdate.textContent=_dateText(w);
        if(timePicker) timePicker.value=_hm(w);
        if(+slider.value!==mins) slider.value=mins;
        _tmSyncTerminator();
        /* (#R293) the model's transport lives in this tab and its ▶/⏸ state is local to it */
        if(playerEl&&playerEl.style.display==='none'&&fcReady()) buildPlayer();
      }
      else if(e.isLive){ tl.classList.remove('active'); if(datePicker) datePicker.value='';
        if(bigdate) bigdate.textContent='';   /* (#R313) Year prints a year and Date prints the date itself — neither has a second line */
        bigval.textContent=(mode==='year')?yLabel(curY):L5('Today','今日','Heute','Сегодня','Hoy');
        if(mode==='year'){ if(+slider.value!==YPOS) slider.value=YPOS; } else { if(+slider.value!==3650) slider.value=3650; } }
      else { tl.classList.add('active');
        if(bigdate) bigdate.textContent='';   /* (#R313) — as above */
        const today=new Date(); today.setHours(0,0,0,0); const t=new Date(e.when); t.setHours(0,0,0,0); const da=Math.round((today-t)/864e5);
        if(mode==='year'){ bigval.textContent=yLabel(e.year); const sv=y2p(e.year); if(+slider.value!==sv) slider.value=sv; }
        else { bigval.textContent=_dateText(e.when);   /* (#R289) in the chosen zone */
          const sv=Math.max(0,Math.min(3650,3650-da)); if(+slider.value!==sv) slider.value=sv; }
        if(datePicker) datePicker.value=(da>=0&&da<=3650)?ymdISO(e.when):'';   /* deep-past has no valid recent-picker value */
      }
      buildZones();
      /* ⚠ (#R378) THE DIRECT PICKER IS WRITTEN HERE — ON EVERY PATH, NOT INSIDE ONE OF THE THREE
         BRANCHES ABOVE. That is the whole of 「タブの下ではなく外に」 expressed in code: the row does
         not belong to a mode, so no mode decides whether it is current.
         ⚠ Its bounds are re-stated on every refresh rather than fixed at init, because BOTH of them
         move — the floor is the kernel's (`IntMapTime.min`) and the ceiling is the forecast's, which
         arrives minutes after boot. ⚠ And the VALUE is not rewritten while the field has focus: the
         reader typing a year is walking through values the kernel clamps, and a control that is
         reset under the caret cannot be typed into at all. `blur` reconciles it. */
      if(jumpEl){ const lo=jumpValue(new Date(jumpFloorMs())), hi=jumpValue(new Date(fcMaxMs()));
        if(jumpEl.min!==lo) jumpEl.min=lo;
        if(jumpEl.max!==hi) jumpEl.max=hi;
        if(document.activeElement!==jumpEl){ const v=jumpValue(e.when); if(jumpEl.value!==v) jumpEl.value=v; } }
      const mn=+slider.min, mx=+slider.max; slider.style.setProperty('--ntl-fill',(mx>mn?((+slider.value-mn)/(mx-mn)*100):0)+'%');
      /* (#R105) reflect the set year/date on the COLLAPSED Chronos button (it turns blue via .active) —
         same button, just its two label lines swap to the applied period; restored to the default on "Now". */
      try{ const ot=document.getElementById('ntl-open-t'), os=document.getElementById('ntl-open-s');
        if(ot&&os){
          if(e.isLive){ ot.textContent='Chronos';
            os.textContent=L5('Control the map’s time','地図の時間を操作','Die Zeit der Karte steuern','Управление временем карты','Controla el tiempo del mapa'); }
          else { ot.textContent=(mode==='year')?yLabel(e.year):(mode==='time')?_hm(e.when):_dateText(e.when);
            /* ══ ⚠⚠ (#R290) THE CLOCK REACHES FORWARD, AND THE LABEL DID NOT ═══════════════════
               「Chronosで時間を変更したとき、未来を見てるときに、『過去を表示中・タップ』と出てくる。
                 表示変えろ。タップも書かなくていい。」
               #R288 gave Chronos a forecast tab, so a chosen instant can be AFTER now — and this
               line has said 「過去を表示中」 for every non-live instant since #R105, because at the
               time there was no other kind. It reads the instant and says which side of now it is
               on. And 「タップ」 goes: the whole element is a button, it is already labelled as
               one, and telling a reader to tap the thing they are looking at is not information. */
            os.textContent=sideWord(e.when); }
        }
      }catch(_){}
      try{ placePeek(e); }catch(_){}   /* (first-impression) the year rail's dot follows the same instant */
    }catch(_){} _self=false; }
    /* the axis and the tab keep each other honest: a step taken from a weather legend moves this
       slider, and the tab appears as soon as the model's metadata lands */
    try{ (window.IntMapECMWF||{on:()=>{}}).on(ev=>{ try{
      if(ev.type==='meta'){ buildPlayer(); if(datePicker) datePicker.max=fcMaxISO(); }
      if(ev.type==='play') buildPlayer();   /* (time-index-unify) the one player started or stopped — from here or a legend */
    }catch(_){} }); }catch(_){}
    IntMapTime.on(e=>{ refreshUI(e);
      /* Refetch the news feed only when the DAY (or live-state) actually changed. */
      const key=e.isLive?'live':e.iso;
      if(key!==window._imTimeNewsKey){ window._imTimeNewsKey=key;
        clearTimeout(pendingTimer); pendingTimer=setTimeout(()=>{
          /* (#R107) a day/live change invalidates the loaded feed — DROP it (and the map news pins) so a past date can
             never keep showing today's news, then re-fetch (buildItems filters to the target date). Runs for ALL modes
             now (was news/saved only), so pins on the map also reflect the date, not the last-loaded latest set. */
          HOST.globalData=[];
          /* (#R171) source data through IntMapGeoEngine — this file no longer names the renderer. */
          try{ const E=IntMapGeoEngine; if(E&&E.layers.hasSource('news-points')){ E.layers.setSourceData('news-points',{type:'FeatureCollection',features:[]}); HOST.newsFeatures=[]; } }catch(_){}
          try{ fetchData(); }catch(_){}
        },230); } });
    /* (#R101) close the popup when the user starts operating elsewhere on the map (pan / zoom / click-away). */
    /* ⚠ (mobile-shell) …EXCEPT ON A PHONE, WHERE CHRONOS IS A SCREEN OF THE SHEET (js/mobile-sheet.js lends the
       panel into #m-screens). There it covers no map: the reader scrubs a year and pans to look at it, which is the
       whole point, so a pan, a pinch or a tap on the map must not shut it. It closes by its own × or the sheet. */
    (function autoClose(){ const inSheet=()=>{ try{ return !!tl.closest('#m-screens'); }catch(_){ return false; } };
      const closeIf=()=>{ try{ if(!tl.classList.contains('collapsed') && !inSheet()){ tl.classList.add('collapsed'); _tmSyncTerminator(); } }catch(_){} };
      function wireMap(){ try{ const E=GE(); if(E&&E.hasRenderer()){ E.events.on('dragstart',closeIf); E.events.on('zoomstart',ev=>{ if(ev&&ev.originalEvent) closeIf(); }); E.events.on('click',closeIf); E.events.on('styledata',()=>{ try{ _tmSyncTerminator(); }catch(_){} }); return true; } }catch(_){} return false; }
      if(!wireMap()) setTimeout(wireMap,1500);
      document.addEventListener('pointerdown',ev=>{ try{ if(tl.classList.contains('collapsed')) return; if(ev.target&&ev.target.closest&&ev.target.closest('#news-timeline')) return; closeIf(); }catch(_){} },true); })();
    bus.on('intmap-lang',()=>{ try{ localizeChrome(); refreshUI(IntMapTime.state()); }catch(_){} });
    /* init */
    /* (#R293) the date picker reaches as far as the MODEL does — 「時刻」 can now name a future
       instant, and a picker that stopped at today would be the one control that could not follow */
    /* (#R378) the reach as an INSTANT, because the direct picker names hours and `#ntl-date` names
       days — one statement of «how far forward Chronos may be sent», so the two controls in this
       panel cannot declare different futures. The day form is derived from it and is unchanged. */
    function fcMaxMs(){ try{ const n=fcCount(); if(n){ const t=fcMs(n-1); if(t!=null) return t; } }catch(_){}
      return Date.now(); }
    function fcMaxISO(){ return ymdISO(new Date(fcMaxMs())); }
    if(datePicker){ datePicker.max=fcMaxISO(); datePicker.min=ymdISO(new Date(Date.now()-3650*864e5)); }
    tl.classList.add('collapsed'); localizeChrome(); applyMode('year');
    /* (#R293) the OTHER door into `zoneEnsure` — a preference restored from localStorage, which
       fires no change event and was therefore never asking for the data at all (see above) */
    zoneEnsure();
    /* …and 「地図中心の」 has to keep meaning the centre it is centred on now */
    (function followCamera(n){ try{ const E=GE();
      if(E&&E.hasRenderer()){ E.events.on('moveend',()=>{ try{ if(zone==='map'&&!tl.classList.contains('collapsed'))
        refreshUI(IntMapTime.state()); }catch(_){} }); return; }
    }catch(_){}
      if((n|0)<40) setTimeout(()=>followCamera((n|0)+1),300); })(0);
    /* the metadata is a 3 kB JSON with no SDK behind it, so the transport can be honest from boot */
    try{ (window.IntMapECMWF||{meta:()=>Promise.resolve()}).meta()
      .then(()=>{ buildPlayer(); if(datePicker) datePicker.max=fcMaxISO(); }).catch(()=>{}); }catch(_){}
  })();
}
