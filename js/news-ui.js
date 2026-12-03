import { personaPrompt } from './atlas-persona.js';   /* (#R285) WHO Atlas is — the ONE copy; see js/atlas-persona.js */
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { icon, withIcons } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
/* ============================================================================
 *  IntMap · News feed, pins & reader  (#R168)
 * ----------------------------------------------------------------------------
 *  The news presentation layer: the intel/news map layers, duplicate-pin spreading, the feed
 *  renderer and its lazy batches, the article reader (with its AI translate) and the AI
 *  geocoding pass. The news DATA pipeline (fetch/cache/filter) stays in index.html — this is
 *  everything that turns it into pins and DOM.
 *
 *  Moved VERBATIM out of the index.html DOMContentLoaded closure: the only edit is that free
 *  references to closure variables became HOST.<member> reads (Architecture.md §3.1). The
 *  extraction was done by script and reversed byte-for-byte against the original text.
 * ==========================================================================*/

export function newsUi(HOST){
  const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  const saveBookmarks=()=>localStorage.setItem('intmap_bookmarks',JSON.stringify(HOST.bookmarks));

  /* ══ (#R210) ★ SAVED ARTICLES SURVIVE THE FEED THEY CAME FROM ═════════════════════════════════
     「ニュースの★保存機能あるけど、★付けても保持されず、次開いたときには消えてしまっている。」

     REPRODUCED IN THE SOURCE, and the star was never the thing that was lost. Both stores are
     correct — a guest's links go to `intmap_bookmarks`, an account's go to the `favorites` table
     and js/auth-ui.js reads them back on login. What was wrong is what ★ Saved is MADE of:
     `computeFilteredNews` (js/app-body.js) built it by FILTERING `globalData`, the live feed. RSS
     feeds carry roughly a day of headlines, so the morning after, the article the user deliberately
     kept is no longer in `globalData` and the filter has nothing to keep — the row vanishes while
     the favourite itself is still sitting in the database. Saving the link was never enough: a
     saved article has to carry its own copy of what it takes to draw a card.

     So a snapshot is written beside the link (title, outlet, date, image, resolved location) and
     `merge()` hands the missing ones back to the feed filter. The cap is a real cap: 800 most
     recently saved, oldest evicted, because this is localStorage and it is shared with everything
     else the app keeps there. Records are keyed by link — the same identity the star already uses.

     ⚠ THIS IS A CACHE, NOT THE RECORD. The authoritative list is still `HOST.bookmarks` (DB or
     localStorage). If the snapshot is missing — cleared storage, another device — `seed()` fills
     what it can from the account's own `favorites.article_title`, and a card with a title and a
     link is still a usable card. The star is never inferred FROM the snapshot. */
  const SNAP_KEY='intmap_saved_articles', SNAP_MAX=800;
  function snapAll(){ try{ const o=JSON.parse(localStorage.getItem(SNAP_KEY)||'{}'); return (o&&typeof o==='object')?o:{}; }catch(_){ return {}; } }
  function snapWrite(o){
    try{
      const keys=Object.keys(o);
      if(keys.length>SNAP_MAX){
        keys.sort((a,b)=>(o[b].savedAt||0)-(o[a].savedAt||0));
        const trimmed={}; keys.slice(0,SNAP_MAX).forEach(k=>{ trimmed[k]=o[k]; }); o=trimmed;
      }
      localStorage.setItem(SNAP_KEY,JSON.stringify(o));
    }catch(_){
      /* (#R215) a full quota must not make the star itself fail — AND it must not silently drop the
         one the user just added. Evict the oldest half and try again; if even that is refused the
         write is abandoned, which is where this used to give up on the first attempt. */
      try{ const keys=Object.keys(o).sort((a,b)=>(o[b].savedAt||0)-(o[a].savedAt||0));
        const half={}; keys.slice(0,Math.max(20,Math.floor(keys.length/2))).forEach(k=>{ half[k]=o[k]; });
        localStorage.setItem(SNAP_KEY,JSON.stringify(half));
      }catch(__){}
    }
  }
  /* ══ ⚠⚠ (#R215) A SAVED CARD WITH NO `analysis` THREW, AND ONE THROW EMPTIES THE WHOLE LIST ═════
     「★保存機能あるけど…（追記：いやその時は保存されるけど数日後とかには消えるって話だわボケ）」

     #R210 built the snapshot and it is written correctly — the record really is in localStorage days
     later, and the link really is in `favorites`. What was wrong is the SHAPE of what merge() hands
     back. `analysis` was stored as `null` for any article with no resolved location, and `seed()`
     (the account's own titles, i.e. every saved article on a browser that has never drawn it) stored
     `null` unconditionally. js/news-ui.js `appendNewsBatch` then reads `item.analysis.mapped` with
     no guard, inside a `forEach` — so the FIRST such card throws a TypeError and every card after it
     in that batch is never appended. The star is still there and the list is empty, which is exactly
     what «数日後に消える» looks like: it works while the live feed still carries the article (a real
     `analysis` object) and stops the day it does not.

     Two halves, and both are needed. Here: a snapshot always carries an `analysis` OBJECT, and it
     keeps the place NAME the card prints rather than only the coordinates. Below in appendNewsBatch:
     the renderer stops assuming — a card must not be able to take the list down with it. */
  function snapAnalysis(a){
    const src=a||{};
    const loc=(src.loc&&src.loc.length>=2&&isFinite(src.loc[0])&&isFinite(src.loc[1]))?[+src.loc[0],+src.loc[1]]:null;
    return { loc, name:src.name||'', short:src.short||'', place:src.place||'',
             ptype:src.ptype||'', mapped:loc?(src.mapped===true?true:(src.mapped==='publisher'?'publisher':true)):false }; }
  function snapPut(item){ if(!item||!item.link) return;
    const o=snapAll();
    o[item.link]={ link:item.link, title:item.title||'', publisher:item.publisher||'', pubDate:item.pubDate||'',
      image:item.image||'', analysis:snapAnalysis(item.analysis),
      savedAt:Date.now(), fromSnapshot:true };
    snapWrite(o); }
  function snapForget(link){ const o=snapAll(); if(link in o){ delete o[link]; snapWrite(o); } }
  /* WARN (#R210) PUBLISHED FROM A FUNCTION, NOT FROM THE FACTORY BODY. tests/news-module-split-checks.test.mjs (#R168) #4
     requires that a factory body only DECLARES — an assignment here would run the moment the
     factory is instantiated, which is the #R167 dead-zone trap this project has paid for twice.
     renderUI() and appendNewsBatch() both call it and both are idempotent, so the global exists
     before anything asks for it (computeFilteredNews guards with && either way). */
  function publishSaved(){ if(window.IntMapNewsSaved) return; window.IntMapNewsSaved={
    put:snapPut, forget:snapForget, all:snapAll,
    /* Fill in a title for links the account knows about but this browser has never drawn. */
    seed(rows){ try{ const o=snapAll(); let n=0;
      (rows||[]).forEach(r=>{ const l=r&&(r.article_link||r.link); if(!l||o[l]) return;
        o[l]={ link:l, title:(r.article_title||r.title||l), publisher:'', pubDate:'', image:'', analysis:snapAnalysis(null), savedAt:Date.now(), fromSnapshot:true }; n++; });
      if(n) snapWrite(o); return n; }catch(_){ return 0; } },
    /* The feed, plus a synthetic item for every bookmarked link the feed no longer carries. */
    merge(feed,links){
      try{
        const have=new Set((feed||[]).map(i=>i&&i.link)); const o=snapAll(); const extra=[];
        /* ⚠ a record written by an older build has `analysis:null`; normalise on the way OUT so the
           fix reaches snapshots that are already on disk, not only the ones written from now on */
        (links||[]).forEach(l=>{ if(have.has(l)) return; const s=o[l];
          if(s) extra.push(Object.assign({},s,{ analysis:snapAnalysis(s.analysis), title:s.title||l, publisher:s.publisher||'', pubDate:s.pubDate||'' })); });
        extra.sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
        return extra.length?(feed||[]).concat(extra):(feed||[]);
      }catch(_){ return feed||[]; }
    }
  }; }

  const tzOpt=()=>(HOST.userTZ==='auto'?undefined:HOST.userTZ);

  const ymd=(d,tz)=>new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);

  const hm=(d,tz)=>new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hour12:false}).format(d);

  function formatCustomDate(s){ const d=HOST.parseDate(s),tz=tzOpt(),now=new Date(); const a=ymd(d,tz),today=ymd(now,tz),yest=ymd(new Date(now.getTime()-864e5),tz),time=hm(d,tz);
    /* (#R37) localize "today"/"yesterday" for ALL four languages — the old en?…:… else-branch showed Japanese to DE/RU. */
    const TODAY=IntMapLang.t(HOST.lang,'today','今日','heute','сегодня','hoy'), YEST=IntMapLang.t(HOST.lang,'yesterday','昨日','gestern','вчера','ayer');
    if(a===today)return `${TODAY} ${time}`; if(a===yest)return `${YEST} ${time}`; const[,M,D]=a.split('-'); return `${+M}/${+D} ${time}`; }

  let hoveredNewsId=null, hoveredDashId=null;
  /* (news-map-legibility) the band drawn LEFT of its pin (see setupIntelLayers) */
  const NEWS_BAND_L='news-labels-left';
  /* ══ (news-map-legibility) THE NEWS PIN ══════════════════════════════════════════════════════════
     「白縁が強く、欧州・東アジアで白い輪の集まりが目立つ」. The dot was 7 px with a 2 px opaque white rim and
     grew to 10 only on hover; nothing marked the event whose detail is open. A resting pin is now 6 px with a
     1 px rim at 70 % white; a HOT pin (hovered, or the event whose detail is open) is 8 px with the old opaque
     2 px rim — the emphasis the resting pins gave up. js/map-typography.js `BAND.lead` (13) must clear the hot
     pin's outer edge (8 + 2), because the open event's band stays beside it. Design numbers of this request;
     they lapse if the reader asks for another weight. */
  const NEWS_PIN={ r:6, rim:1, rimA:0.7, rHot:8, rimHot:2 };

  function setupIntelLayers(){
    /* (#R161 MapLibre reduction, Phase 3) the NEWS overlay is created through IntMapGeoEngine, reached
       through the ONE accessor `GE()` at the top of this factory. If the renderer cannot draw yet we simply
       return and the styledata re-run creates the layers.
       ⚠ (news-crosshair-shadow) This function used to declare its own `const GE=IntMapGeoEngine`, which
       SHADOWED that accessor: everything written `GE().x` worked, and the first `GE()` below it threw
       `TypeError: GE is not a function` — swallowed by the caller, so the dashboard-pin hover/leave/click
       were never bound (from #R178 on). One name, one meaning; tests/news-crosshair-shadow-checks.test.mjs
       fails any js/ call to a function name that an inner non-function binding shadows. */
    /* (#R170) ready() → canDraw(). ready() means "the renderer has fully settled, tiles and all", which is
       false for most of the time a user spends panning — so the news pin layer, like every dl-* layer, was
       waiting for an idle frame it might not get for seconds. Creating sources/layers only needs a parsed
       style, which is what canDraw() answers. */
    if(!GE().canDraw()) return;
    HOST.ensureLabelPill();
    if(!GE().layers.hasSource('news-points')){
      GE().layers.addSource('news-points',{type:'geojson',data:{type:'FeatureCollection',features:[]},promoteId:'fid'});
      GE().layers.add({id:'news-pulse',type:'circle',source:'news-points',filter:['match',['get','mapped'],['true','publisher'],true,false],paint:{
        'circle-radius':['interpolate',['linear'],['zoom'],0,8,4,14,10,22],
        'circle-color':['match',['get','mapped'],'publisher','#5856d6','#007aff'],
        'circle-opacity':0.18,
        'circle-stroke-width':0
      }});
      const MTy=window.IntMapMapTypography;   /* the band's size, place and padding: js/map-typography.js BAND */
      /* (news-map-legibility) a HOT pin is the hovered one or the event whose detail is open (`sel`, written by
         js/map-typography.js declutterNewsBands); a resting pin is smaller with a thin, translucent rim so a
         dense cluster stops reading as a cluster of white rings. Sizes: NEWS_PIN above. */
      const HOT=['any',['boolean',['feature-state','hover'],false],['boolean',['feature-state','sel'],false]], P=NEWS_PIN;
      GE().layers.add({id:'news-dots',type:'circle',source:'news-points',paint:{
        'circle-radius':['case',HOT,P.rHot,P.r],
        'circle-color':['match',['get','mapped'],
          'true','#007aff',
          'publisher','#5856d6',
          'none','#9b59b6',
          '#9b59b6'],
        'circle-opacity':['match',['get','mapped'],
          'true',1.0,
          'publisher',0.85,
          'none',0.5,
          0.5],
        'circle-stroke-width':['case',HOT,P.rimHot,P.rim],
        'circle-stroke-color':'#ffffff',
        'circle-stroke-opacity':['case',HOT,1,P.rimA]
      }});
      /* Title preview "band" to the right of the pin; hidden when hovered (popup takes over).
         (#R15) Shown for publisher-located pins too, not just subject pins. */
      /* (news-map-legibility) the layout and paint are named so the mirrored band below is built FROM them */
      const bandLayout={   /* (#R15c) band on ALL pins incl. not-yet-located */
        'text-field':['get','short'],
        'text-size':window.IntMapLabelScale.sub(MTy.BAND_W),
        'text-font':['literal',['Noto Sans Regular']],
        'text-anchor':'left',
        'text-offset':MTy.bandOffset(),   /* (news-type-polish) clear of the pin: js/map-typography.js BAND */
        /* (#R36) ROOT CAUSE of "ズームインすると帯が見えなくなる / 空間に余裕があるピンにも帯が出ない / 高速点滅":
           GL collision is GLOBAL across every symbol layer, so allow-overlap:false made the news bands compete
           against ALL the base-map place labels (cities/towns/streets). Zooming in spawns more base labels →
           the bands lose the collision even when there's plenty of room between NEWS pins, and the per-frame
           re-placement flickered. Fix: take the bands OUT of GL collision entirely (allow-overlap + ignore
           placement) and decide visibility ourselves with a JS de-clutter that only considers OTHER NEWS bands
           (see _declutterNewsBands). A band shows iff feature-state `bnd` is true; it runs on moveend (not every
           frame) so it never blinks. Dense clusters → only the winners show, the rest stay dots; zoom in →
           pins spread → more win. Independent of base labels. */
        'symbol-sort-key':['match',['get','mapped'],'true',0,'publisher',1,'none',3,2],
        'text-allow-overlap':true,
        'text-ignore-placement':true,
        'text-optional':false,
        'text-max-width':14,
        'icon-image':'news-pill',
        'icon-text-fit':'both',
        'icon-text-fit-padding':(B=>[B.padY,B.padX,B.padY,B.padX])(MTy.BAND),
        'icon-allow-overlap':true,
        'icon-ignore-placement':true,
        'icon-optional':false
      }, bandPaint={
        'text-color':'#ffffff',
        'text-halo-color':'rgba(0,0,0,0)',
        'text-halo-width':0,
        'text-opacity':['case',['boolean',['feature-state','hover'],false],0,['case',['all',['boolean',['feature-state','bnd'],false],['!=',['feature-state','side'],'L']],1,0]],
        'icon-opacity':['case',['boolean',['feature-state','hover'],false],0,['case',['all',['boolean',['feature-state','bnd'],false],['!=',['feature-state','side'],'L']],1,0]]
      };
      GE().layers.add({id:'news-labels',type:'symbol',source:'news-points',layout:bandLayout,paint:bandPaint});
      /* (news-map-legibility) THE MIRRORED BAND — 「右端で文章が切れている」. A symbol's anchor and offset are LAYOUT
         properties, which feature-state cannot drive, so the band that sits LEFT of its pin is a second layer:
         the same definition with the text anchored right and the offset negated, shown iff the declutter put it
         there (`side` 'L'). Every other property is read from `bandLayout` / `bandPaint`, so the two cannot drift apart. */
      const shownL=['case',['boolean',['feature-state','hover'],false],0,['case',['all',['boolean',['feature-state','bnd'],false],['==',['feature-state','side'],'L']],1,0]];
      GE().layers.add({id:NEWS_BAND_L,type:'symbol',source:'news-points',
        layout:Object.assign({},bandLayout,{'text-anchor':'right','text-offset':MTy.bandOffset('L')}),
        paint:Object.assign({},bandPaint,{'text-opacity':shownL,'icon-opacity':shownL})});
      /* (news-quality-followup) THE DECLUTTER ASKS WHERE THE COUNTRY NAMES ARE, SO IT MUST ASK AFTER THEY ARE PLACED.
         At `moveend` the tiles of the new view are often still loading and their names not yet placed: the box query
         returns nothing, the band is granted, and the name appears under it a moment later. Measured on production
         2026-11-18 (375×812, globe, z2.2–2.6, six views): 4 of 6 views had a shown band over a country name 3.5 s after
         the move, and in all of them re-running the declutter cleared every overlap. So each settle also asks ONCE
         more, at the renderer's next `idle` (tiles loaded, placement done). ⚠ `once`, never `on('idle')`: the
         declutter writes feature-state, which repaints and raises `idle` again — a standing binding would loop. */
      const declutterSettled=()=>{ try{ HOST.scheduleNewsDeclutter(); }catch(_){} try{ GE().events.once('idle',HOST.scheduleNewsDeclutter); }catch(_){} };
      GE().events.on('moveend',declutterSettled); GE().events.on('zoomend',declutterSettled);
      /* If pins were accumulated before map.load, flush them now. */
      if(HOST.newsFeatures.length){ GE().layers.setSourceData('news-points',{type:'FeatureCollection',features:HOST.newsFeatures}); declutterSettled(); }
      try{ HOST.refreshNewsPill(); }catch(_){}   /* (#R32) set the band's initial colors for the current theme */
    }
    if(!GE().layers.hasSource('dash-points')){
      GE().layers.addSource('dash-points',{type:'geojson',data:{type:'FeatureCollection',features:[]},promoteId:'fid'});
      GE().layers.add({id:'dash-pulse',type:'circle',source:'dash-points',paint:{
        'circle-radius':['interpolate',['linear'],['zoom'],0,10,4,18,10,28],
        'circle-color':['get','color'],
        'circle-opacity':0.20,
        'circle-stroke-width':0
      }});
      GE().layers.add({id:'dash-dots',type:'circle',source:'dash-points',paint:{
        'circle-radius':['case',['boolean',['feature-state','hover'],false],11,8],
        'circle-color':['get','color'],
        'circle-stroke-width':2,
        'circle-stroke-color':'#ffffff'
      }});
      if(HOST.dashFeatures.length) GE().layers.setSourceData('dash-points',{type:'FeatureCollection',features:HOST.dashFeatures});
    }
    if(window._intelHandlersBound) return;
    window._intelHandlersBound=true;
    /* News hover/click — (#R161 Phase 3) bound through IntMapGeoEngine.events.onLayer */
    /* (#R416) 「N 媒体」— how many INDEPENDENT outlets stand behind this pin. On an出来事 that is the
       single most useful thing the map can say and the card already says it; the tooltip repeated the
       article's byline instead. Written once: the dot and the band had byte-identical tooltip strings,
       which is the same duplication that let the pin builder drift (see js/news-feed.js). */
    function _srcCountLabel(n){
      return String(n===1
        ? IntMapLang.t(HOST.lang,'1 source','1媒体','1 Quelle','1 источник','1 fuente')
        : IntMapLang.t(HOST.lang,'{n} sources','{n}媒体','{n} Quellen','{n} источников','{n} fuentes')).replace('{n}',n);
    }
    function _newsTipHTML(p){
      const isEv=p.ev==='1', n=+p.evSources||0;
      const foot=isEv&&n>0 ? (IntMapSafe.html(p.publisher||'')+' · '+IntMapSafe.html(_srcCountLabel(n))) : IntMapSafe.html(p.publisher||'');
      return `<div style="display:flex;justify-content:space-between;gap:8px;"><span style="color:var(--primary-color);font-weight:600;font-size:11px;">[${IntMapSafe.html(p.name)}]</span><span style="color:var(--text-muted);font-size:11px;font-weight:500;">${formatCustomDate(p.pubDate)}</span></div><div style="line-height:1.4;font-weight:500;margin-top:4px;">${IntMapSafe.html(p.title)}</div><div style="color:var(--text-muted);margin-top:6px;font-size:11px;">${foot}</div>`;   /* (#R138 SEC) news name/title/publisher come from external RSS → escape */
    }
    GE().events.onLayer('mousemove','news-dots',e=>{
      if(!e.features.length) return;
      GE().render.setCursor('pointer');
      const f=e.features[0];
      if(hoveredNewsId!==f.id){
        if(hoveredNewsId!=null) try{GE().layers.setFeatureState({source:'news-points',id:hoveredNewsId},{hover:false});}catch(err){}
        hoveredNewsId=f.id;
        try{GE().layers.setFeatureState({source:'news-points',id:hoveredNewsId},{hover:true});}catch(err){}
      }
      const el=HOST.ensureMapTooltip(); window.showMapTooltip(el);
      window.setMapTooltipHTML(el,_newsTipHTML(f.properties));   /* (#R138 SEC) news name/title/publisher come from external RSS → escape */
      HOST.positionTooltip(GE().coords.project(f.geometry.coordinates));
    });
    GE().events.onLayer('mouseleave','news-dots',()=>{
      if(hoveredNewsId!=null){ try{GE().layers.setFeatureState({source:'news-points',id:hoveredNewsId},{hover:false});}catch(err){} hoveredNewsId=null; }
      GE().render.setCursor('');
      if(HOST.mapTooltipEl) window.hideMapTooltip(HOST.mapTooltipEl);
    });
    /* (#R38) MOBILE: tapping a news pin/band shows a POPUP with a "Read" button rather than jumping straight
       to the article (the explicit request "直接ニュース記事に行くのではなく、ポップアップが出て、そこに読むボタン").
       Desktop keeps the direct open (its hover tooltip already previews the item). */
    /* ══ (#R416) WHERE A NEWS PIN LEADS ═════════════════════════════════════════════════════════
       Until #R416 the answer was always "the representative article's URL, in another tab" — the
       only thing the pin knew. The map therefore never once opened an出来事, even though every pin
       had BEEN one event since #R386. A pin that stands for an event now opens that event's detail
       in the News surface the sidebar already has (docs/NEWS-EVENTS.md §9.2: 「1 つの Event は
       IntMap の中だけで理解できなければならない」— sending the reader out to one outlet is the
       opposite of that). The external article is still one click away, per outlet, inside it.
       ⚠ The tab is only switched when we are NOT already on it: `setMode` is a TOGGLE, so calling
       it while News is open closes the panel the detail is about to render into (#R402 measured
       exactly that shape). ⚠ Falls through to the article whenever the event cannot be resolved —
       an id outside the loaded window, or the events module not loaded — so the pin never becomes
       a dead click. */
    function _openNewsFeature(p){
      if(!p) return;
      if(p.ev==='1'&&p.evId){
        try{ const NE=window.IntMapNewsEvents;
          if(NE&&NE.openByPublicId){
            if(HOST.mode!=='news'&&HOST.mode!=='saved') HOST.setMode('news','btn-news');
            if(NE.openByPublicId(p.evId)) return;
          } }catch(_){}
      }
      if(p.link){ const _u=IntMapSafe.url(p.link); if(_u) window.open(_u,'_blank','noopener'); }   /* (#R138 SEC) http(s)-only */
    }
    function _showMobileNewsPopup(pr){
      if(!pr) return;
      let back=document.getElementById('m-news-pop-back');
      if(!back){ back=document.createElement('div'); back.id='m-news-pop-back'; back.className='m-news-pop-back'; back.innerHTML='<div class="m-news-pop"></div>'; document.body.appendChild(back);
        back.addEventListener('click',(ev)=>{ if(ev.target===back) back.classList.remove('show'); }); }
      const pop=back.querySelector('.m-news-pop'), link=pr.link||'';
      /* (#R416) on an出来事 the sheet offers the EVENT, not one outlet's article: the detail is what
         answers 「何が起きたか」 without leaving IntMap (docs/NEWS-EVENTS.md §9.2), and it carries a
         per-outlet link list of its own. An article pin is unchanged. */
      const isEv=pr.ev==='1'&&!!pr.evId, nSrc=+pr.evSources||0;
      const readLbl=isEv
        ? IntMapLang.t(HOST.lang,'Open event','出来事を開く','Ereignis öffnen','Открыть событие','Abrir suceso')
        : IntMapLang.t(HOST.lang,'Read article','記事を読む','Artikel lesen','Читать статью','Leer el artículo');
      const closeLbl=IntMapLang.t(HOST.lang,'Close','閉じる','Schließen','Закрыть','Cerrar');
      const foot=isEv&&nSrc>0 ? (IntMapSafe.html(pr.publisher||'')+' · '+IntMapSafe.html(_srcCountLabel(nSrc))) : IntMapSafe.html(pr.publisher||'');
      pop.innerHTML=`<div class="mnp-head"><span class="mnp-loc">${pr.name?('['+IntMapSafe.html(pr.name)+']'):''}</span><span class="mnp-date">${formatCustomDate(pr.pubDate)}</span></div><div class="mnp-title">${IntMapSafe.html(pr.title||'')}</div><div class="mnp-pub">${foot}</div><div class="mnp-actions">${(isEv||link)?`<button class="mnp-read" type="button">${readLbl}</button>`:''}<button class="mnp-close" type="button">${closeLbl}</button></div>`;   /* (#R138 SEC) escape external news fields */
      const rb=pop.querySelector('.mnp-read'); if(rb) rb.onclick=()=>{ back.classList.remove('show'); _openNewsFeature(pr); };   /* (#R138 SEC) http(s) only — never open a javascript: link (inside _openNewsFeature) */
      const cb=pop.querySelector('.mnp-close'); if(cb) cb.onclick=()=>back.classList.remove('show');
      back.classList.add('show');
    }
    window._showMobileNewsPopup=_showMobileNewsPopup;
    GE().events.onLayer('click','news-dots',e=>{
      if(!e.features.length) return;
      const p=e.features[0].properties;
      if(HOST.isMobile()){ _showMobileNewsPopup(p); return; }
      _openNewsFeature(p);   /* (#R416) event → its detail in the News surface; article → its URL */
    });
    /* (#R37) The BAND (news-labels = the place-name pill) is the big, natural tap target — make it clickable
       too, not just the tiny dot ("地名ラベルを押しても反応しない"). */
    let _bandClick, _bandMove, _bandLeave;   /* (news-map-legibility) one handler each, bound to both band layers below */
    GE().events.onLayer('click','news-labels',_bandClick=e=>{ if(!e.features.length) return; const p=e.features[0].properties; if(HOST.isMobile()){ _showMobileNewsPopup(p); return; } _openNewsFeature(p); });
    GE().events.onLayer('mousemove','news-labels',_bandMove=e=>{ if(!e.features.length) return; GE().render.setCursor('pointer'); const f=e.features[0];
      /* (#R159) hovering the BAND itself must hide the band while the popup shows — the band's icon/text-opacity
         collapses to 0 when this feature's `hover` state is set (same rule the dot uses). The band sits offset to the
         right of the dot and swallows the pointer, so the news-dots handler never fires here; set the state directly,
         reusing the shared `hoveredNewsId` so crossing dot↔band never leaves a stuck-hover. */
      if(hoveredNewsId!==f.id){
        if(hoveredNewsId!=null) try{GE().layers.setFeatureState({source:'news-points',id:hoveredNewsId},{hover:false});}catch(err){}
        hoveredNewsId=f.id;
        try{GE().layers.setFeatureState({source:'news-points',id:hoveredNewsId},{hover:true});}catch(err){}
      }
      const el=HOST.ensureMapTooltip(); window.showMapTooltip(el);
      window.setMapTooltipHTML(el,_newsTipHTML(f.properties));   /* (#R138 SEC) news name/title/publisher come from external RSS → escape */
      HOST.positionTooltip(GE().coords.project(f.geometry.coordinates)); });
    GE().events.onLayer('mouseleave','news-labels',_bandLeave=()=>{ GE().render.setCursor(''); if(HOST.mapTooltipEl) window.hideMapTooltip(HOST.mapTooltipEl);
      if(hoveredNewsId!=null){ try{GE().layers.setFeatureState({source:'news-points',id:hoveredNewsId},{hover:false});}catch(err){} hoveredNewsId=null; }   /* (#R159) restore the band when the pointer leaves it */ });
    GE().events.onLayer('click',NEWS_BAND_L,_bandClick); GE().events.onLayer('mousemove',NEWS_BAND_L,_bandMove); GE().events.onLayer('mouseleave',NEWS_BAND_L,_bandLeave);
    /* (news-map-legibility) THE OPEN EVENT'S PIN IS DRAWN HOT. The detail opens and closes by several routes (its
       Back button, a tab switch, a re-render, an article reader — #R435), so the trigger is the pane itself: any
       change to it re-runs the declutter, which asks js/news-events.js which event is open and writes `sel`. */
    try{ const pane=document.getElementById('news-reader-pane');
      if(pane&&typeof MutationObserver==='function') new MutationObserver(()=>{ try{ HOST.scheduleNewsDeclutter(); }catch(_){} }).observe(pane,{attributes:true,attributeFilter:['style'],childList:true});
    }catch(_){}
    /* (news-crosshair-shadow) The #R37 MOBILE crosshair → news popup was turned off on request in #R107
       ("disable hover news pin and popping news popup in mobile version"): its body sat after an early `return;`,
       and the tap on its popup could only fire once that body had run. On a phone a news pin or band is opened by
       tapping it — the news-dots / news-labels click handlers above → _showMobileNewsPopup. The unreachable code,
       its moveend binding and its document click listener were removed rather than revived (dev-notes). */
    /* Dash hover/click */
    GE().events.onLayer('mousemove','dash-dots',e=>{
      if(!e.features.length) return;
      GE().render.canvas().style.cursor='pointer';
      const f=e.features[0];
      if(hoveredDashId!==f.id){
        if(hoveredDashId!=null){
          try{GE().layers.setFeatureState({source:'dash-points',id:hoveredDashId},{hover:false});}catch(err){}
          const oc=document.getElementById('card-'+hoveredDashId); if(oc) oc.classList.remove('hovered');
          const olditem=HOST.extendedDashDB.find(i=>i.id===hoveredDashId); if(olditem&&olditem.layerRef) window.triggerLayerHover(olditem.layerRef,false);
        }
        hoveredDashId=f.id;
        try{GE().layers.setFeatureState({source:'dash-points',id:hoveredDashId},{hover:true});}catch(err){}
        const card=document.getElementById('card-'+hoveredDashId);
        if(card){ card.classList.add('hovered'); }
        if(f.properties.layerRef) window.triggerLayerHover(f.properties.layerRef,true);
      }
      const el=HOST.ensureMapTooltip(); window.showMapTooltip(el);
      /* (news-crosshair-shadow SEC) escaped: the writer of dash-points (js/analysis-world-events.js) puts Wikidata's
         labels in `title` — external text — and this handler, bound again now, writes it as markup. */
      window.setMapTooltipHTML(el,`<div style="color:${IntMapSafe.html(f.properties.color)};font-weight:600;font-size:14px;">${IntMapSafe.html(f.properties.title)}</div><div style="line-height:1.4;margin-top:4px;color:var(--text-muted);">${IntMapSafe.html(f.properties.body)}</div>`);
      HOST.positionTooltip(GE().coords.project(f.geometry.coordinates));
    });
    GE().events.onLayer('mouseleave','dash-dots',()=>{
      if(hoveredDashId!=null){
        try{GE().layers.setFeatureState({source:'dash-points',id:hoveredDashId},{hover:false});}catch(err){}
        const oc=document.getElementById('card-'+hoveredDashId); if(oc) oc.classList.remove('hovered');
        const olditem=HOST.extendedDashDB.find(i=>i.id===hoveredDashId); if(olditem&&olditem.layerRef) window.triggerLayerHover(olditem.layerRef,false);
        hoveredDashId=null;
      }
      GE().render.canvas().style.cursor='';
      if(HOST.mapTooltipEl) window.hideMapTooltip(HOST.mapTooltipEl);
    });
    GE().events.onLayer('click','dash-dots',e=>{
      if(!e.features.length) return;
      const f=e.features[0], id=f.id;
      GE().camera.flyTo({center:f.geometry.coordinates,zoom:4,speed:1.2});
      const wasInfo=HOST.mode==='info';
      if(!wasInfo) HOST.setMode('info','btn-info');   /* clicking a pin reveals its card */
      setTimeout(()=>{ const card=document.getElementById('card-'+id); if(card){ card.scrollIntoView({behavior:'smooth',block:'center'}); card.classList.add('hovered'); setTimeout(()=>card.classList.remove('hovered'),1800); } }, wasInfo?60:280);
    });
  }

  function _spreadDupNewsPins(feats){ try{ if(!Array.isArray(feats)||feats.length<2) return feats;
    const groups=new Map();
    feats.forEach(f=>{ if(!f||!f.geometry) return;
      /* (#R127) remember each pin's ORIGINAL anchor so the spread is IDEMPOTENT — re-running it (once the async
         country borders finish loading, see _respreadNews) re-groups by the TRUE stacked coords instead of the
         already-scattered ones (which no longer collide → a permanent tight blob if countryGeo wasn't ready on the
         first pass — the strongest systemic cause of "密集的に散らすだけ"). */
      if(!f.__oc){ const c=f.geometry.coordinates; if(!c||!isFinite(+c[0])||!isFinite(+c[1])) return; f.__oc=[+c[0],+c[1]]; }
      const c=f.__oc; const k=c[0].toFixed(3)+','+c[1].toFixed(3); let g=groups.get(k); if(!g){ g=[]; groups.set(k,g); } g.push(f); });
    const GA=2.399963229; /* golden angle (rad) */
    const cg=(window.countryGeo&&window.countryGeo.features&&window.countryGeo.features.length)?window.countryGeo:null;
    const haveTurf=(typeof turf!=='undefined');
    const _regCache=new Map();
    /* the country polygon under an anchor + its bbox / representative centre, AND the LARGEST ring's own bbox +
       polygon (used to spread when the whole-feature bbox is an antimeridian artifact). */
    function regionFor(c0){ if(!cg||!haveTurf) return null; const key=c0[0].toFixed(2)+','+c0[1].toFixed(2);
      if(_regCache.has(key)) return _regCache.get(key);
      let out=null; try{ const pt=turf.point(c0);
        for(const f of cg.features){ if(!f.geometry) continue; try{ if(turf.booleanPointInPolygon(pt,f)){
          const bb=turf.bbox(f);
          /* (#R124) representative point = centroid of the LARGEST ring (by bbox area), NOT the whole-feature bbox
             centre — the latter is skewed by outlying territory (Alaska pulls the US centre up into Canada).
             (#R127) also keep that largest ring's OWN bbox + polygon: a country whose polygon crosses the
             antimeridian (USA/Aleutians, Russia, Fiji, NZ) has turf.bbox ≈ [-180…180], so sampling the WHOLE bbox
             lands ~99% in open ocean → EVERY rejection sample misses → the old code collapsed to a 0.12° dot. This
             is exactly the reported "アメリカに分類された…アメリカの領域内に分散できていない". Sample the mainland ring. */
          let bc=[(bb[0]+bb[2])/2,(bb[1]+bb[3])/2], rbb=bb.slice(), rPoly=f;
          try{ const polys=f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[f.geometry.coordinates]; let bestA=-1;
            polys.forEach(poly=>{ const ring=poly&&poly[0]; if(!ring||ring.length<3) return; let mnx=1e9,mny=1e9,mxx=-1e9,mxy=-1e9,sx=0,sy=0; ring.forEach(p=>{ if(p[0]<mnx)mnx=p[0]; if(p[0]>mxx)mxx=p[0]; if(p[1]<mny)mny=p[1]; if(p[1]>mxy)mxy=p[1]; sx+=p[0]; sy+=p[1]; }); const a=(mxx-mnx)*(mxy-mny); if(a>bestA){ bestA=a; bc=[sx/ring.length,sy/ring.length]; rbb=[mnx,mny,mxx,mxy]; rPoly={type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[ring]}}; } });
          }catch(_){}
          out={f,bb,bc,rbb,rPoly}; break; } }catch(_){} } }catch(_){}
      _regCache.set(key,out); return out; }
    function seeded(c0){ let s=Math.abs(Math.round(c0[0]*1000+c0[1]*7919))||1; return ()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; }; }
    groups.forEach(g=>{ if(g.length<2) return; const c0=g[0].__oc.slice();
      const ptype=String((g[0].properties&&g[0].properties.ptype)||'').toLowerCase();
      const reg=regionFor(c0);
      /* country-level = the gazetteer typed it 'country', OR the anchor sits near the containing country's
         representative centre — a country-representative point (a stacked cluster ON the centroid), not a real city
         inside it. (#R127) the proximity test now also rescues a country cluster mis-typed 'city' (a "US"/"America"
         headline that resolved to a city term) — a genuine city almost never sits within ~1.6° of the mainland
         centroid AND stacks dozens of duplicate stories there. */
      let countryLevel=false;
      if(reg){ if(ptype==='country'||ptype==='nation') countryLevel=true;
        else if(ptype!=='region'&&ptype!=='flashpoint'){ const near=Math.hypot(c0[0]-reg.bc[0],c0[1]-reg.bc[1]); countryLevel = near < (ptype==='city'?1.6:2.6); } }
      if(countryLevel && reg){
        /* (#R127) antimeridian-safe: if the whole-feature bbox is absurdly wide it's a dateline artifact → spread
           over the mainland ring; otherwise the full feature (best coverage for compact archipelagos like
           Indonesia/Philippines that don't cross 180°). */
        const crossAM=(reg.bb[2]-reg.bb[0])>180;
        const sbb=crossAM?reg.rbb:reg.bb, sf=crossAM?reg.rPoly:reg.f, rnd=seeded(c0), cosl=Math.max(0.2,Math.cos(c0[1]*Math.PI/180));
        const diag=Math.hypot(sbb[2]-sbb[0],sbb[3]-sbb[1]);
        g.forEach((ft,i)=>{ let placed=null;
          for(let k=0;k<44;k++){ const lng=sbb[0]+rnd()*(sbb[2]-sbb[0]), lat=sbb[1]+rnd()*(sbb[3]-sbb[1]);
            try{ if(turf.booleanPointInPolygon(turf.point([lng,lat]),sf)){ placed=[lng,lat]; break; } }catch(_){} }
          if(!placed){ const r=Math.min(diag*0.42,0.5+0.14*Math.sqrt(i)), ang=i*GA;   /* miss → REGION-scaled disk (mainland diagonal), genuinely wide — not a 0.12° dot */
            placed=[c0[0]+r*Math.cos(ang)/cosl, c0[1]+r*Math.sin(ang)]; }
          ft.geometry={type:'Point',coordinates:placed}; });
      } else {
        const cosl=Math.max(0.2,Math.cos(c0[1]*Math.PI/180));
        /* (#R127) widened so a mis-classified or borderless cluster still reads as DISTRIBUTED, not a dense knot;
           still latitude-corrected and clipped back inside the containing country when one is known. */
        const base=(ptype==='region')?0.12:(ptype==='city'||ptype==='flashpoint')?0.05:0.08;
        const cap=(ptype==='region')?1.1:(ptype==='city'||ptype==='flashpoint')?0.32:0.5;
        g.forEach((ft,i)=>{ if(i===0){ ft.geometry={type:'Point',coordinates:c0.slice()}; return; }   /* leave one pin on the true spot (reset on a re-spread) */
          let r=Math.min(cap,base*Math.sqrt(i)); const ang=i*GA;
          let lng=c0[0]+r*Math.cos(ang)/cosl, lat=c0[1]+r*Math.sin(ang);
          if(reg&&haveTurf){ try{ if(!turf.booleanPointInPolygon(turf.point([lng,lat]),reg.f)){ r*=0.5; lng=c0[0]+r*Math.cos(ang)/cosl; lat=c0[1]+r*Math.sin(ang); } }catch(_){} }
          ft.geometry={type:'Point',coordinates:[lng,lat]}; }); }
    });
    return feats; }catch(_){ return feats; } }

  /* ══ ⚠⚠ (#R242) THE EMPTY LINE IS A READOUT OF THE COUNT, NOT A ONE-SHOT ═══════════════════════
     「Legends and tool windows will appear here instead of over the map. は全部凡例やポップアップを
       消した後も出せ。凡例やポップアップは一番上に詰めてパネルに表示しろ。（最初のうちは上に詰め
       られていないことがある）」
     #R238 wrote this line once, from renderUI, when the tab was opened with nothing in it — so
     closing the last panel left an empty column with no explanation, and a panel that arrived while
     the tab was already open landed UNDERNEATH the line (the 「上に詰められていない」 case: 114 px of
     padding above the first legend). js/window-manager.js owns the count and calls this on every
     membership change; this function owns the words, because the language lives here. It is
     idempotent — one element, added or removed to match `n`, always as the LAST child so the panels
     stay packed at the top. */
  function _dockEmptyRender(n){
    try{
      const df=document.getElementById('docked-feed'); if(!df) return;
      if(n==null){ try{ n=HOST.dockedCount?HOST.dockedCount():df.querySelectorAll('.im-docked').length; }catch(_){ n=df.querySelectorAll('.im-docked').length; } }
      const old=df.querySelector('.dock-empty');
      if(n){ if(old) old.remove(); return; }
      const txt=IntMapLang.t(HOST.lang,
        'Legends and tool windows will appear here instead of over the map.',
        '凡例やツール窓は、地図の上ではなくここに表示されます。',
        'Legenden und Werkzeugfenster erscheinen hier statt über der Karte.',
        'Легенды и окна инструментов появятся здесь, а не поверх карты.',
        'Las leyendas y ventanas de herramientas aparecerán aquí en vez de sobre el mapa.');
      if(old){ if(old.textContent!==txt) old.textContent=txt; return; }   /* a language change re-words it */
      const e=document.createElement('div'); e.className='empty-msg dock-empty'; e.textContent=txt; df.appendChild(e);
    }catch(_){}
  }
  function renderUI(){ publishSaved();
    /* (#R242) ⚠ published from HERE, not at factory level: tests/news-module-split-checks.test.mjs (#R168) #4 requires this file to only
       DECLARE while it runs. js/window-manager.js calls it whenever the docked count changes. */
    window._dockEmptyRender=_dockEmptyRender;
    const feed=document.getElementById('live-news-feed'),
          cfeed=document.getElementById('countries-feed'),
          dash=document.getElementById('info-dashboard'),
          comm=document.getElementById('community-feed'),
          afeed=document.getElementById('atlas-feed'),   /* (#R112) Atlas tab content area */
          sb=document.getElementById('sidebar-search-bar'),   /* (#R79e) by ID — #countries-search-bar also has class .search-bar, so querySelector('.search-bar') could grab it after a ws cycle and renderUI would leak the "Filter countries" box into the normal sidebar */
          filterToggle=document.getElementById('news-filter-toggle');
    HOST.clearMarkers();
    /* ══ (#R435) ONE SURFACE AT A TIME ══════════════════════════════════════════════════════════
       `#news-reader-pane` (article reader / Event detail) is a SURFACE OF THE NEWS TAB, not a panel
       beside the feeds — but this function never knew it existed, so every re-render showed a feed
       next to an open reader and the sidebar's flex column split its height between the two. That is
       the reported 「半分だけになる謎の状態」, and it happens 勝手に because most callers are background
       ones: the Supabase realtime `geo_pins` subscription and the auth refresh (js/auth-ui.js), a
       settings save, a language change (js/app-body.js).
         · navigated away from News → the reading surface is closed, so it cannot leak onto another tab;
         · still on News → the reader stays and the list is refreshed UNDERNEATH it, hidden. A
           background event must be invisible to someone who is reading. */
    const rpane=document.getElementById('news-reader-pane');
    let readerUp=!!(rpane && rpane.style.display!=='none' && rpane.innerHTML);
    if(readerUp && HOST.mode!=='news' && HOST.mode!=='saved'){ try{ HOST.closeReaderPane(true); }catch(_){} readerUp=false; }
    try{ HOST.pushCommunityFeatures(); }catch(_){}   /* show community pins only on the Community tab */
    /* Hide all panels first (pin-mode toggle now lives inside #ai-geocode-row, #28) */
    feed.style.display='none'; if(cfeed) cfeed.style.display='none'; dash.style.display='none'; comm.style.display='none'; if(afeed) afeed.style.display='none'; filterToggle.style.display='none';
    { const df=document.getElementById('docked-feed'); if(df) df.style.display='none'; }   /* (#R238) */
    { const gr=document.getElementById('ai-geocode-row'); if(gr) gr.style.display='none'; }
    /* Stats compare panel only belongs on the Stats tab (#26) */
    if(HOST.mode!=='stats'){ const scf=document.getElementById('stats-compare-fixed'); if(scf){ scf.classList.remove('show'); scf.innerHTML=''; } feed.style.paddingBottom=''; }
    if(HOST.mode!=='info'){ const cof=document.getElementById('co-compare-fixed'); if(cof){ cof.classList.remove('show'); cof.innerHTML=''; } }   /* (#R152) Companies compare dock only belongs on the Companies tab — mirror the Countries dock hide above so the absolute overlay never lingers over another tab */
    /* Search-bar UI per tab (#27): News keeps a Search button (matching is slow);
       Info & Stats filter live as you type, so their button is hidden. */
    const searchBtn=document.getElementById('btn-search');
    const isNewsTab=(HOST.mode==='news'||HOST.mode==='saved');
    if(searchBtn) searchBtn.style.display=isNewsTab?'':'none';
    /* (#R129) the Countries search bar's "pick on the map" crosshair shows only on the Countries tab (the bar is
       shared with News/Info); leaving Countries cancels an active pick so the crosshair/handler never lingers. */
    { const cpk=document.getElementById('csearch-pick'); if(cpk) cpk.classList.toggle('on-tab', HOST.mode==='stats'); }
    if(!document.body.classList.contains('ws-mode') && HOST.mode!=='stats' && window.__countryPickActive && window.__countryPickActive()){ try{ window.__countryPick(false); }catch(_){} }
    { const ip=document.getElementById('search-input'); if(ip) ip.placeholder = (HOST.mode==='stats'||HOST.mode==='info') ? (IntMapLang.t(HOST.lang,'Filter…','絞り込み...','Filtern…','Фильтр…','Filtrar…')) : HOST.t('searchPh'); }

    /* (#R11) No tab selected → blank sidebar content (map stays prominent). News pins still load when the
       user opens the News tab. (#R19) The blank state now hosts the opt-in Apple-style widget board. */
    if(!HOST.mode){ if(sb) sb.style.display='none'; try{ window.IntMapWidgets2&&window.IntMapWidgets2.sync(); }catch(_){} try{ HOST.updateOcclusion(); }catch(_){} return; }
    try{ window.IntMapWidgets2&&window.IntMapWidgets2.sync(); }catch(_){}
    /* (#R112) Atlas tab — the console renders IN FLOW inside #atlas-feed (below the tab bar), exactly like News /
       Information / Countries. Its own input replaces the news search bar. Workspace mode never reaches here (Atlas
       is its own window there). */
    if(HOST.mode==='atlas'){ if(afeed) afeed.style.display='flex'; if(sb) sb.style.display='none';
      /* (#R224) fetches the kernel if this is the first time Atlas has been reached for */
      try{ if(window.IntMapAtlas) window.IntMapAtlas.call('mountTab'); else if(window.IntMapConsole&&window.IntMapConsole.mountTab) window.IntMapConsole.mountTab(); }catch(_){}
      try{ HOST.updateOcclusion(); }catch(_){} return; }
    /* ══ (#R238) THE DOCK TAB — the floating panels, in the sidebar ═══════════════════════════════
       Nothing is rendered here: js/window-manager.js has already RE-PARENTED the real panels into
       #docked-feed, so this shows the container and asks for a sweep in case a window opened while
       another tab was up. The empty line is the one thing this has to say for itself — an empty
       column with no explanation reads as a broken tab. */
    if(HOST.mode==='docked'){ const df=document.getElementById('docked-feed');
      if(df){ df.style.display='flex';
        try{ HOST.dockRefresh&&HOST.dockRefresh(); }catch(_){}   /* (#R242) it calls _dockEmptyRender itself */
        _dockEmptyRender();
      }
      if(sb) sb.style.display='none';
      try{ HOST.updateOcclusion(); }catch(_){} return; }
    if(HOST.mode==='info'){ dash.style.display='flex'; sb.style.display='flex'; HOST.renderDashboard(); HOST.updateOcclusion(); return; }
    if(HOST.mode==='community'){ comm.style.display='flex'; sb.style.display='none'; HOST.loadCommunity(); HOST.updateOcclusion(); return; }
    if(HOST.mode==='stats'){ if(cfeed) cfeed.style.display='flex'; sb.style.display='flex'; HOST.renderStats(HOST.searchVal()); return; }
    if(HOST.mode==='news'||HOST.mode==='saved'){
      /* ⚠ (#R435) `readerUp` means a reading surface is open ON this tab: refresh the list and the pins
         underneath it (below) but do not put the list's own chrome back on screen around it. The
         hide-all block above already left all four hidden, so this branch simply does not undo that. */
      if(!readerUp){ feed.style.display='flex'; sb.style.display='flex'; filterToggle.style.display='block'; }
      /* (#R30) Translate titles only when the news set actually carries a non-UI language. */
      { const gr=document.getElementById('ai-geocode-row'); if(gr) gr.style.display=(!readerUp&&HOST._newsHasForeignLang())?'block':'none'; }
      try{ HOST.aiSyncFeatureButtons(); }catch(_){}
      /* sync the All / ★ Saved scope chips (Saved lives inside the News tab).
         (#R416) the saved count rides on the chip: a scope you can switch to should say how much is
         there, the way every category chip beside it does. ⚠ no count when it is zero — a chip that
         reads 「★ 保存 0」 invites a click that shows an empty list. */
      const _sv=(function(){ try{ const st=window.IntMapNewsEvents&&window.IntMapNewsEvents.state(); return (st&&+st.savedCount)||0; }catch(_){ return 0; } })();
      document.getElementById('newsfilter-all').textContent = IntMapLang.t(HOST.lang,'All','すべて','Alle','Все','Todo');
      document.getElementById('newsfilter-saved').innerHTML = IntMapSafe.html(IntMapLang.t(HOST.lang,'★ Saved','★ 保存済み','★ Gespeichert','★ Сохранённые','★ Guardado'))+(_sv?('<span class="news-cat-n">'+_sv+'</span>'):'');
      document.getElementById('newsfilter-all').classList.toggle('active', HOST.mode==='news');
      document.getElementById('newsfilter-saved').classList.toggle('active', HOST.mode==='saved');
      /* (exploration-flows) the line under the scope says what the list covers — shown for All, hidden for ★ Saved */
      try{ window.IntMapNewsEvents && window.IntMapNewsEvents.scopeNote && window.IntMapNewsEvents.scopeNote(); }catch(_){}
      HOST.startNews(); return;
    }
    feed.style.display='flex'; sb.style.display='none'; feed.innerHTML=`<div class="empty-msg">${HOST.t('emptyHint')}</div>`;
  }

  function appendNewsBatch(){ publishSaved();
    const feed=document.getElementById('live-news-feed');
    const next=HOST.newsFiltered.slice(HOST.renderedCount, HOST.renderedCount+HOST.NEWS_BATCH);
    next.forEach(item=>{
      const card=document.createElement('div'); card.className='news-item';
      const bm=item._event
        ? (()=>{ try{ return !!(window.IntMapNewsEvents && window.IntMapNewsEvents.isSaved(item._event.publicId)); }catch(_){ return false; } })()
        : HOST.bookmarks.includes(item.link);
      /* (#R215) ⚠ NOT `item.analysis.…` — see the snapshot note above snapPut. A restored ★ card can
         legitimately have no analysis at all, and one TypeError inside this forEach silently ends the
         whole batch. The object is normalised in place so everything below (and the pin builder) sees
         the shape it expects. */
      if(!item.analysis||typeof item.analysis!=='object') item.analysis={ loc:null, name:'', short:'', mapped:false };
      /* (#R416) `mapped==='publisher'` cannot occur any more — the publisher pin mode is gone — but
         the class stays reachable for the saved snapshots #R30 restores, which still carry it. */
      const chipCls=(item.analysis.mapped===true)?'loc-chip':((item.analysis.mapped==='publisher')?'loc-chip publisher':'loc-chip unmapped');
      const readLabel = IntMapLang.t(HOST.lang,'Read ↗','記事を読む ↗','Lesen ↗','Читать ↗','Leer ↗');
      card.innerHTML=`<button class="btn-bookmark ${bm?'active':''}" data-effect="private" aria-label="${IntMapLang.t(HOST.lang,'Bookmark','ブックマーク')}">★</button>
        <div class="news-head"><span class="${chipCls}" title="${IntMapSafe.html(item.analysis.name||'')}">${IntMapSafe.html(item.analysis.name)||(IntMapLang.t(HOST.lang,'Location unknown','場所不明','Ort unbekannt','Место неизвестно','Ubicación desconocida'))}</span><small class="news-date">${formatCustomDate(item.pubDate)}</small></div>
        <div class="news-title">${HOST.newsTitleHTML(item)}</div>
        <div class="news-foot"><small class="news-pub"${item.publisher?' role="link" tabindex="0" title="'+IntMapSafe.html(item.publisher+' — Wikipedia ↗')+'"':''}>${IntMapSafe.html(item.publisher)}</small><button class="btn-read">${readLabel}</button></div>`;   /* (#R138 SEC) name/publisher from external RSS → escape (newsTitleHTML self-escapes) */
      /* (#R386) 出来事のカードは `.news-item` を**発展させたもの**で、別のカードではない
         （docs/NEWS-EVENTS.md §9）。足すのは カテゴリ・続報の印・`N sources` の 3 つだけ。 */
      if(item._event){ try{ window.IntMapNewsEvents && window.IntMapNewsEvents.decorate(card,item); }catch(_){} }
      card.querySelector('.btn-bookmark').onclick=async(e)=>{ e.stopPropagation();
        /* (#R210) the snapshot is written from the item that is ON SCREEN — the only moment the app
           is holding everything a saved card needs. Written before the await so a slow round-trip
           cannot lose it, and rolled back if the toggle turns out to have been an UN-save. */
        /* (#R386) 出来事の★は Event の identity（public_id）で保存する。記事の★
           （`favorites` / `intmap_bookmarks` / スナップショット）は 1 バイトも触らない
           ——記事モードは fallback として動き続ける（docs/NEWS-EVENTS.md §2 の決定 7）。 */
        if(item._event){ const E=window.IntMapNewsEvents; if(!E) return;
          const on=await E.toggleStar(item);
          if(HOST.mode==='saved')HOST.startNews(); else card.querySelector('.btn-bookmark').classList.toggle('active',on);
          return; }
        if(HOST.user){ snapPut(item); const on=await toggleFavorite(item.link,item.title); if(!on) snapForget(item.link); if(HOST.mode==='saved')HOST.startNews(); else card.querySelector('.btn-bookmark').classList.toggle('active',on); }
        else { /* guest: keep a local list until they log in */ if(HOST.bookmarks.includes(item.link)){ HOST.bookmarks=HOST.bookmarks.filter(b=>b!==item.link); snapForget(item.link); } else { HOST.bookmarks.push(item.link); snapPut(item); } saveBookmarks(); if(HOST.mode==='saved')HOST.startNews(); else card.querySelector('.btn-bookmark').classList.toggle('active'); }
      };
      /* (#R11) Read article → open directly in the device's browser (reverted per request). */
      /* ⚠⚠⚠ (#R405) **この行は decorate() の**後**に走る。** 出来事のカードは「記事を読む」を
         詳細の Coverage 節へ移すためにこのボタンを外すので、ここで無防備に `.onclick` を
         書くと **null に代入して TypeError** になり、`appendNewsBatch` の forEach ごと落ちて
         **News が丸ごと記事フィードへフォールバックする**（実測 2026-08-24: 画面には記事が
         30 件並び、コンソールに «event mode unavailable … Cannot set properties of null» が
         1 行出るだけ）。⚠ ソースの形を見る検査は全部緑だった——「外す行が在る」は
         「外したあとも動く」ではない。⇒ 取れる保証が無い要素は、取れたときだけ配線する。 */
      /* (#R430) ATLAS OPEN-ARTICLE BRIDGE. js/atlas-console.js `_selectionState()` reads window._imReader so
         Atlas knows WHICH article the user is on — 「この記事について詳しく」/「背景は？」/"translate this"/「現地」
         all resolve against it (js/atlas-state.js). Its only writer used to be openArticleInSidebar(), which has
         had NO caller since #R11 pointed this button back at the publisher's own site — so o.article was undefined
         from the day it was written (measured #R430). ⚠ The in-sidebar reader is NOT re-wired here; only the
         bridge is fed, from the click that actually means "I am reading this one". Event mode fills the same
         bridge from js/news-events.js openDetail() (this button is removed from Event cards by #R405). */
      { const rb=card.querySelector('.btn-read');
        if(rb) rb.onclick=(e)=>{ e.stopPropagation(); const _u=IntMapSafe.url(item.link); if(!_u) return;   /* (#R138 SEC) http(s)-only */
          try{ const _a=item.analysis||{}; window._imReader={ open:true, kind:'article', title:item.title||'', publisher:item.publisher||'', link:item.link||'', pubDate:item.pubDate||'', loc:(_a.loc&&isFinite(_a.loc[0]))?[_a.loc[0],_a.loc[1]]:null, place:_a.name||'' }; }catch(_){ }
          window.open(_u,'_blank','noopener'); }; }
      /* (#R142) Clicking the OUTLET NAME opens that outlet's Wikipedia page in the UI language (jp→ja subdomain). Uses
         Special:Search&go=Go so an exact title jumps straight to the article and a near-miss lands on search results
         instead of a 404 (publisher strings from RSS don't always match a Wikipedia title exactly). stopPropagation so
         it doesn't also fly the card. */
      { const pub=card.querySelector('.news-pub');
        if(pub&&item.publisher){ const openWiki=(e)=>{ e.stopPropagation(); const wl=(HOST.lang==='jp')?'ja':HOST.lang; const _u=IntMapSafe.url('https://'+wl+'.wikipedia.org/w/index.php?title=Special:Search&search='+encodeURIComponent(item.publisher)+'&go=Go'); if(_u) window.open(_u,'_blank','noopener'); };
          pub.onclick=openWiki; pub.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openWiki(e); } }); } }
      /* Whole card → fly to the map location (replaces the old "Show on map" button) */
      card.onclick=()=>{ if(item.analysis.loc) GE().camera.flyTo({center:item.analysis.loc,zoom:4,speed:1.0}); };
      window.IntMapDialog.makeActionable(card);   /* (a11y-shared-dialog) Tab reaches the card, Enter/Space flies — the same click */
      item._cardEl=card; /* lets the translation pass update this title in place */
      feed.appendChild(card);
      /* Pins are populated in bulk by startNews(); no per-batch pin push here. */
    });
    HOST.renderedCount+=next.length;
    HOST.updateOcclusion();
  }

  /* ⚠ (#R451) the bar itself is js/article-reader.js `readerBar()` — the ONE place the reading
     surface's chrome is decided (#R435's rule, now enforced by construction rather than by spelling).
     Reader⇄Web and ✨translate are this surface's own buttons and ride in as `extra`; ‹ back and the
     route to Atlas belong to every reading surface and come from the builder. */
  function readerBar(item,mode){
    const back=IntMapLang.t(HOST.lang,'Back','戻る','Zurück','Назад','Atrás');
    const html=window.IntMapSafe.markup;   /* the bar takes `extra` as a markup object (js/article-reader.js readerBar) */
    const other=mode==='reader'?html`${icon('world')} ${IntMapLang.t(HOST.lang,'Web','ページ表示','Web','Веб','Web')}`:html`${icon('book')} ${IntMapLang.t(HOST.lang,'Reader','リーダー','Leseansicht','Читалка','Lector')}`;
    const extra=html`<button class="nrp-mode" id="nrp-mode-btn">${other}</button>${mode==='reader'?html`<button class="nrp-mode" id="nrp-translate-btn">${icon('sparkle')} ${HOST.t('aiTranslate')}</button>`:''}`;
    return HOST.readerBar({back,extra,publisher:item.publisher});
  }

  /* (multi-aspect-audit SEC) item.link and res.hero come from feeds and from the extracted page, and
     escForReader only escapes for the ATTRIBUTE — it does not say what kind of URL it is. A javascript:
     link in the web-mode iframe (sandbox allow-same-origin allow-scripts) would run in IntMap's origin.
     Every URL attribute here goes through IntMapSafe.url (http(s) only) first, like the card's own
     open button at the top of this file already did. */
  function readerBody(res){ return (res.blocks&&res.blocks.length) ? res.blocks.map(b=> b.t==='h' ? `<h3>${HOST.escForReader(b.v)}</h3>` : `<p>${HOST.escForReader(b.v)}</p>`).join('') : `<p>${withIcons(IntMapLang.t(HOST.lang,'Could not extract text — use “{icon:world} Web” above to open the page.','本文を自動取得できませんでした。上の「{icon:world} ページ表示」で元ページを開けます。','Text konnte nicht extrahiert werden — öffne die Seite über „{icon:world} Web“ oben.','Не удалось извлечь текст — откройте страницу через «{icon:world} Веб» выше.','No se pudo extraer el texto — abre la página con «{icon:world} Web» arriba.'))}</p>`; }   /* the article body as extracted; the translate toggle rebuilds it rather than keeping a serialised copy */
  function translatedBody(paras){ return paras.map(p=>`<p>${HOST.escForReader(p)}</p>`).join(''); }
  function renderReaderMode(item,res,mode){
    const pane=document.getElementById('news-reader-pane'); if(!pane) return;
    const metaRow=`<div class="nrp-meta"><span>${HOST.escForReader(item.publisher)}</span><span class="nrp-dot"></span><span>${HOST.escForReader(formatCustomDate(item.pubDate))}</span></div>`;
    if(mode==='web'){
      pane.innerHTML=`${readerBar(item,'web')}
        <h1 class="nrp-title">${HOST.escForReader(item.title)}</h1>${metaRow}
        <div class="nrp-webwrap"><div class="nrp-webnote" id="nrp-webnote">${IntMapLang.t(HOST.lang,'Loading page…','ページを読み込み中…','Seite lädt…','Загрузка страницы…','Cargando página…')}</div><iframe class="nrp-iframe" src="${HOST.escForReader(IntMapSafe.url(item.link)||'about:blank')}" referrerpolicy="no-referrer" sandbox="allow-same-origin allow-scripts allow-popups allow-forms"></iframe></div>
        <a class="nrp-orig" href="${HOST.escForReader(IntMapSafe.url(item.link)||'about:blank')}" target="_blank" rel="noopener">${IntMapLang.t(HOST.lang,'Open in new tab','新しいタブで開く','In neuem Tab öffnen','Открыть в новой вкладке','Abrir en pestaña nueva')} ↗</a>`;
      const ifr=pane.querySelector('.nrp-iframe'); const note=pane.querySelector('#nrp-webnote');
      if(ifr){ ifr.addEventListener('load',()=>{ if(note) note.style.display='none'; });
        setTimeout(()=>{ if(note&&note.style.display!=='none') note.innerHTML=withIcons(IntMapLang.t(HOST.lang,'This site blocks embedding. Try “{icon:book} Reader” or open it in a new tab.','このサイトは埋め込み表示を許可していません。「{icon:book} リーダー」か「新しいタブで開く」をお使いください。','Diese Seite erlaubt kein Einbetten. Nutze „{icon:book} Reader“ oder öffne sie in einem neuen Tab.','Сайт запрещает встраивание. Используйте «{icon:book} Читалка» или откройте в новой вкладке.','Este sitio bloquea la inserción. Prueba «{icon:book} Lector» o ábrelo en una pestaña nueva.')); }, 5000); }
    } else {
      const locName=(item.analysis&&item.analysis.name)?item.analysis.name:'';
      const bodyHtml=readerBody(res);
      const heroHtml=res.hero?`<img class="nrp-hero" alt="" src="${HOST.escForReader(IntMapSafe.url(res.hero))}" data-im-error="hideSelf">`:'';
      const locHtml=locName?`<span class="nrp-loc" id="nrp-loc" role="button" tabindex="0">${HOST.escForReader(locName)}</span>`:'';
      pane.innerHTML=`${readerBar(item,'reader')}
        ${heroHtml}${locHtml}
        <h1 class="nrp-title">${HOST.escForReader(item.title)}</h1>${metaRow}
        <div class="nrp-body">${bodyHtml}</div>
        <a class="nrp-orig" href="${HOST.escForReader(IntMapSafe.url(item.link)||'about:blank')}" target="_blank" rel="noopener">${IntMapLang.t(HOST.lang,'Open original','元記事を開く','Original öffnen','Открыть оригинал','Abrir original')} ↗</a>`;
      const locEl=pane.querySelector('#nrp-loc');
      if(locEl) locEl.onclick=()=>{ if(item.analysis&&item.analysis.loc) GE().camera.flyTo({center:item.analysis.loc,zoom:4,speed:1.0}); };
    }
    pane.querySelector('#nrp-back-btn').onclick=HOST.closeReaderPane;
    const mb=pane.querySelector('#nrp-mode-btn');
    if(mb) mb.onclick=()=>renderReaderMode(item,res, mode==='web'?'reader':'web');
    const tb=pane.querySelector('#nrp-translate-btn'); if(tb) tb.onclick=()=>aiTranslateReader(item,res,tb);
    pane.scrollTop=0;
  }

  async function aiTranslateReader(item,res,btn){
    if(!HOST.aiGate()) return;
    const bodyEl=document.querySelector('#news-reader-pane .nrp-body'); if(!bodyEl||!btn) return;
    const setLbl=on=>{ btn.innerHTML = on ? '↩ '+IntMapSafe.html(HOST.t('aiShowOriginal')) : icon('sparkle')+' '+IntMapSafe.html(HOST.t('aiTranslate')); };
    if(bodyEl.dataset.translated==='1'){ bodyEl.innerHTML=readerBody(res); bodyEl.dataset.translated='0'; setLbl(false); return; }
    if(res._translatedParas){ bodyEl.innerHTML=translatedBody(res._translatedParas); bodyEl.dataset.translated='1'; setLbl(true); return; }
    const src=((res.blocks||[]).map(b=>b&&b.v).filter(Boolean).join('\n\n')||'').trim();
    if(!src){ HOST.aiToast(HOST.t('aiTransNoText')); return; }
    btn.disabled=true; btn.innerHTML='<span class="ai-spin"></span>';
    try{
      /* (#R39) Translate into the UI language, not always Japanese (DE/RU/EN users got Japanese). */
      const _tgt=HOST._aiLangName();
      const sys=personaPrompt("translating a news article for IntMap",{mode:"internal"})/* (#R285) a translation carries the register of its SOURCE, never one of its own */+"Translate the article into natural, fluent "+_tgt+". Keep paragraph breaks. Do not add notes, labels, or the original text — output only the "+_tgt+" translation.";
      const out=await HOST.askAI('Title: '+item.title+'\n\n'+src, sys);
      const paras=String(out||'').split(/\n{2,}/).map(s=>s.trim()).filter(Boolean);
      res._translatedParas=paras.length?paras:[String(out||'')];
      bodyEl.innerHTML=translatedBody(res._translatedParas); bodyEl.dataset.translated='1';
    }catch(e){ HOST.aiToast((e&&e.message)||HOST.t('aiError')); }
    finally{ btn.disabled=false; setLbl(bodyEl.dataset.translated==='1'); }
  }

  async function toggleFavorite(link,title){
    if(!HOST.user){ HOST.openAuthModal(); return false; }
    const has=HOST.bookmarks.includes(link);
    if(has){ HOST.bookmarks=HOST.bookmarks.filter(b=>b!==link); await HOST.DB.from('favorites').delete().eq('user_id',HOST.user.id).eq('article_link',link); }
    else { HOST.bookmarks.push(link); await HOST.DB.from('favorites').insert({ user_id:HOST.user.id, article_link:link, article_title:title||null }); }
    return !has;
  }

  /* The names index.html still calls: it keeps a hoisted shim for each (#R168). */
  return { renderUI, setupIntelLayers, appendNewsBatch, renderReaderMode, _spreadDupNewsPins };
}
