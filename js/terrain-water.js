/* ============================================================================
 *  IntMap · Terrain sculpting + water routing  (#R176)
 * ----------------------------------------------------------------------------
 *  「地形編集＋水流シミュレーター — 地図をブラシで盛る・削る。そこへ任意量の水を落とすと、流下経路、
 *    湛水域、決壊方向がリアルタイムで変わる。堤防やダムも線を引くだけで作れる。」
 *
 *  WHAT MAKES THE WATER REAL (standing instruction 4 — no placeholder physics).
 *
 *  The surface is the actual terrarium DEM for the area in view, plus whatever the user has sculpted.
 *  Water is then routed with the two algorithms hydrology actually uses, on that surface:
 *
 *    1. PRIORITY-FLOOD (Barnes, Lehman & Mulla 2014 — the modern form of Planchon-Darboux). A
 *       min-heap starts at the edge of the grid and grows inward, always taking the lowest cell it
 *       has reached. Every cell comes out with (a) the level to which a depression containing it
 *       would fill before it spills — its 湛水域 level — and (b) the neighbour it was reached FROM,
 *       which is its way out. Because a cell is always popped after its outlet, the pop order is a
 *       topological order of the drainage network: no separate flow-direction pass, no sinks to
 *       special-case, and flats drain instead of stalling.
 *    2. VOLUME ROUTING down that order, reversed. Each cell hands its own water plus everything it
 *       received to its outlet neighbour. That single sweep gives the 流下経路 (how much water passes
 *       through each cell) for any combination of rainfall and point sources.
 *
 *  Then each depression is filled with the water that actually reached it, not with an assumed level:
 *  its cells are sorted by elevation once, so the stored volume as a function of water level is a
 *  prefix sum and the level for a given volume is a binary search. If that level reaches the spill
 *  elevation the depression OVERTOPS — and the outlet cell the priority flood already identified is
 *  the 決壊方向, drawn as an arrow with the volume that goes over it.
 *
 *  A levee or a dam is nothing special: drawing a line stamps a ridge into the same height field, so
 *  the same solver decides whether it holds, where the water backs up to, and where it goes over.
 *
 *  Real time: 256² = 65,536 cells, one heap pass and two linear sweeps — a few milliseconds, so the
 *  answer is recomputed on every brush stroke rather than behind a "compute" button.
 *
 *  ══ ⚠⚠⚠ (#R265) …AND THE CLOCK NOW MEANS SOMETHING ═══════════════════════════════════════
 *  「経過時間に対する水の動きが、現実と乖離しすぎ。リアルなモデルにしろ。」
 *
 *  Everything above is still here and still true — it is the STEADY STATE, the t → ∞ answer, and it
 *  is what the downstream trace and the ⏭ button are built on. What was wrong is that it was the
 *  ONLY answer: the pour transport advanced a simulated clock and re-solved the whole accumulated
 *  volume on every tick, so the water was already at its final resting place at t = 0⁺ however far
 *  away that was, and the elapsed-time readout beside it labelled a quantity nothing used.
 *
 *  The drawn water is now integrated in time by js/water-dynamics.js — the two-dimensional
 *  shallow-water equations in their local inertial form (Bates, Horritt & Fewtrell 2010) with the
 *  q-centred stabilisation of de Almeida et al. (2012) and Manning friction at n = 0.035. ▶ runs
 *  the clock, ⏸ freezes it, ⏭ jumps to the steady state above, and a flood wave takes the time a
 *  flood wave takes. See that file's header for the scheme and for what it was validated against.
 * ==========================================================================*/
import './water-dynamics.js';
/* (#R408) the program's one timer wheel (js/runtime.js), not a private timer of this file's own. */
import { everyTick, stopTick } from './runtime.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { icon, withIcons, iconNode } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
import * as bus from './bus.js';
import { readWithin } from './fetch-deadline.js';   /* (exempting-ledgers-fetch) the base terrarium tile, under the host's clock */
import { clockFor } from './proxy-fetch.js';

export function terrainWater(HOST){
  const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  function _imCanDraw(){ try{ return !!HOST.canDraw(); }catch(_){ try{ return !!GE().ready(); }catch(__){ return false; } } }
  const isMobile=HOST.isMobile, warmDEMTiles=HOST.warmDEMTiles, demElevBilinear=HOST.demElevBilinear,
        demElevAt=HOST.demElevAt, _demZoomForSpan=HOST._demZoomForSpan, makeDraggable=HOST.makeDraggable;

  window.IntMapTerrainWater=(function(){
    if(!GE().hasRenderer()) return { open(){}, close(){}, state:()=>({open:false}) };
    const L=IntMapLang.pick(()=>HOST.lang);
    const D=Math.PI/180, R_EARTH=6371008.8, CIRC=2*Math.PI*R_EARTH;
    const mX=lng=>(180+lng)/360;
    const mY=lat=>(180-(180/Math.PI)*Math.log(Math.tan(Math.PI/4+lat*D/2)))/360;
    const lngOf=x=>x*360-180;
    const latOf=y=>360/Math.PI*Math.atan(Math.exp((180-y*360)*D))-90;

    const IMG_TERR='tw-terr-src', LYR_TERR='tw-terr', IMG_WATER='tw-water-src', LYR_WATER='tw-water',
          VEC='tw-vec-src';
    /* (#R267) the SECOND water raster — the one the traced polyline was stamped into. There is one
       field and therefore one image now; these ids are kept only so a style that still carries the
       layer loses it, the way #R212 removed `tw-breach` rather than emptying it. */
    const GONE_FLOW=['tw-flowimg','tw-flow-src'];

    /* ---- the working grid --------------------------------------------------------------------- */
    let G=null;        /* {NX,NY,xW,yN,dx,dy,cellM,areaM2,z,base:Float32Array} */
    let sculpt=null;   /* Float32Array — the brush strokes */
    /* ══ (#R268) 「盛る、削る部分の着色の有無をトグルで選択できるように」 ═══════════════════════════
       The brown/blue wash over the edited cells answers 「どこを触ったか」, and once the ground has
       been shaped it is in the way of 「その地形はどう見えるか」 — the 3-D relief and the hillshade
       already carry the edit itself (#R255). This is that wash and nothing else: `sculpt` and the
       levees are untouched, so the solver, the readout and the terrain tiles are byte-identical
       either way. Remembered across sessions, because it is a preference rather than a state. */
    let tintEdits=(function(){ try{ return localStorage.getItem('intmap_tw_tint')!=='0'; }catch(_){ return true; } })();
    function setTint(v){ tintEdits=!!v;
      try{ localStorage.setItem('intmap_tw_tint',tintEdits?'1':'0'); }catch(_){}
      draw(); return tintEdits; }
    let levees=[];     /* [{pts:[[lng,lat]…], crest:m above ground, width:m}] */
    /* (#R261) `cont` and `rate` belong to the SOURCE, not to the panel — see the ⚠⚠⚠ note above
       pourStart for what was wrong with keeping them global.
       (#R275) `[{lng, lat, cont, rate, cap, m3}]`: `rate` is m³/s, `cap` is the total it will ever
       deliver (Infinity for a continuous one) and `m3` is what it HAS delivered. */
    let sources=[];
    let rainMm=0;
    let result=null;
    let panel=null, opened=false, busy=false, building=false;
    let mode='pan';    /* pan | raise | lower | levee | source */
    let brushM=400, brushStrength=20, leveeCrest=8, leveeWidth=60, srcM3=1e6;
    /* (#R189) 「水の水流は設定可能に」 — the channel's DISCHARGE (m³/s). null = the #R188 behaviour:
       the whole placed volume laid along the course by continuity.
       ⚠ (#R265) THE CHÉZY-LIKE BULK SPEED FACTOR IS GONE. `v = K·√S` with K = 40 was a number with
       no source, and it was a DIFFERENT friction law from the one the grid runs on. Both halves use
       Manning at js/water-dynamics.js's n now, and (#R267) the model itself is that one solver.
       ⚠⚠ THE OLD NAME IS DELIBERATELY NOT WRITTEN HERE. tests/terrain-water-checks.test.mjs #R265 ⑥ asserts the identifier is gone
       from this file, and a specimen of it in prose is an occurrence — [[intmap-recurring-lessons]]
       «自分の検査が自分のコメントに当たる», which this project has now paid for nine times.
       ⚠⚠⚠ (#R277) AND IT IS `pourRate`. This used to be a SECOND state (`flowM3s`) holding the
       same m³/s, written by a second box in the panel, overriding the first and also re-writing every
       tap already on the map — which is why 「1クリックの水量　注水量　流量の違いが判らない。」. One
       quantity, one variable, one control: `setRate()` below is the only way it moves, and it moves
       every source with it, so 「水の水流は設定可能に」 (#R189) still reaches the model. */
    let drafting=null; /* a levee being drawn */
    let undoStack=[];
    /* (#R211) continuous pouring — see renderParams()'s 'source' branch for what this models and
       what it deliberately does not. `pourSimS` is SIMULATED seconds, never wall clock. */
    let pourMode='once', pourRate=20000, timeScale=10, pourT=null, pourAt=0, pourSimS=0;
    /* ══ ⚠⚠ (#R273) 「水流シミュレーションの解像度が低すぎる。」 ═══════════════════════════════════
       #R186 raised the working grid from 256 to 384 and printed the cell size so the cost was never
       hidden; #R267 then made that number the resolution of the WHOLE answer, because the basin
       extends this lattice rather than starting a second one. So «too low» is one number, and it is
       this one — and the honest fix is to raise the default AND hand the reader the dial, because
       the cost is quadratic and only they know how long they are willing to wait.
       MEASURED over a 60 km view: 384 → 156 m cells, 512 → 117 m, 768 → 78 m, 1024 → 59 m; the cell
       count goes 384²·r … 1024²·r, i.e. the top step is seven times the work of the default. The
       panel prints the cell size, the grid dimensions and the solve time for whichever is chosen. */
    const RES_D=[384,512,768,1024], RES_M=[150,192,256,384];
    /* ══ ⚠⚠⚠ (#R668) TWO QUESTIONS THAT WERE WEARING ONE PREDICATE ══════════════════════════════
       `_mob()` is `HOST.isMobile`, i.e. `matchMedia('(max-width:768px)')`, and this file asked it
       about two unrelated things: how BIG to draw (row heights, font sizes, touch targets — around
       :1700 below) and how MUCH WORK to ask the machine for (this resolution list, the working
       rectangle at :317, the DEM level and budget at :347, the basin lattice, the solver's step and
       time caps).
       THE TWO CANNOT SHARE ONE PREDICATE, because they are not questions about the same object.
       Layout is a question about the VIEWPORT, and a width is the right way to ask it: 768 px really
       is where these rows have to grow, and a desktop window dragged narrow really does want the
       bigger targets — so every use below keeps `_mob()`. Cost is a question about the DEVICE, and
       the viewport answers it wrong in precisely the case that was reported: an iPhone turned
       sideways is 844 px wide, so the SAME phone gets 512² cells instead of 192², a 60 km rectangle
       instead of 26, 420 DEM tiles instead of 110, 120,000 solver steps instead of 9,000.
       ⚠ THE DEVICE ANSWER IS NOT RE-DERIVED HERE. js/mem-budget.js owns it (`window._imPhoneClass()`,
       which asks the pointer and the screen); three files that wrote the predicate out by hand each
       dropped a clause of it. The fallback is this file's own old test, so until the shell publishes
       its answer this behaves exactly as it did before. */
    const _mob=()=>(typeof isMobile==='function'&&isMobile());
    const _phoneDev=()=>{ try{ return window.IntMapMemBudget.deviceIsPhone(_mob); }catch(_){ return _mob(); } };
    /* COST, not layout: which ladder of cell counts this machine may climb (150…384 vs 384…1024 —
       the top of one is the bottom of the other, so the wrong answer is 7.1× the cells). */
    const resList=()=>(_phoneDev()?RES_M:RES_D);
    let simRes=(function(){ try{ const v=+localStorage.getItem('im.twRes');
        if(RES_D.indexOf(v)>=0||RES_M.indexOf(v)>=0) return v; }catch(_){}
      /* …and where on that ladder an untouched install starts. Same device question (#R668). */
      return _phoneDev()?192:512; })();
    const resNX=()=>{ const L=resList(); return (L.indexOf(simRes)>=0)?simRes:L[1]; };
    const pourTotal=()=>sources.reduce((s,x)=>s+Math.max(0,x.m3),0);
    /* ══ (#R265) THE TIME-DEPENDENT WATER ════════════════════════════════════════════
       `sim` is the shallow-water state on the working rectangle (js/water-dynamics.js) and it is what
       gets DRAWN. `steady` says the field on screen is the t → ∞ routing answer instead — the ⏭
       button, and what the tool used to show unconditionally.
       ⚠ THE WATER IS DELIVERED ONCE, AND `x.m3` IS THAT DELIVERY. (#R275) It used to be a TARGET
       that the routing kept re-reading, so a second field was needed to remember how much of it had
       actually gone in; now it is the running total of what HAS gone in, for both kinds of source,
       and `owed()` — capacity minus delivery — is what is left. Nothing can be poured twice because
       pouring is what advances the number the test uses. */
    let sim=null, simBedStamp=-1, steady=false, simCapped=0, rainFed=0, simFrontM=0, simFrontAt=0;
    const WD=()=>window.IntMapWaterDynamics;
    const SIM_MAX_STEPS=140;      /* per tick — a capped tick is reported, never silent (#R185) */
    /* ══ ⚠⚠⚠ (#R261) A TAP AND A BUCKET ARE TWO DIFFERENT OBJECTS ═══════════════════════════════════
       「一回だけと継続の水の水源の区別をつけろ。」

       There was no distinction to see, and there was none in the data either. `pourMode` was a
       PANEL setting, so every placed source was the same record — `{lng,lat,m3}` — drawn as the same
       blue dot, and which of them was actually a running tap was decided by ONE line:

           sources[sources.length - 1].m3 += pourRate · dt · timeScale        ← only the LAST one

       So: place a continuous source, then place a second one, and the first stopped filling without
       any indication; place a one-shot source while a pour was running and it became the tap
       instead. The map could not show the difference because the difference was not recorded.

       Now the kind is a property of the source. `cont:true` sources fill at their OWN `rate`, ALL of
       them, for as long as the transport runs; `cont:false` sources are a volume that was put there
       once and does not change. They are drawn differently (js draw(): a plain disc for a placed
       volume, a ringed disc for a running tap — see `tw-src-ring`), the panel lists them, and the
       ▶ button is enabled only when there is something for it to actually pour. */
    const contSources=()=>sources.filter(x=>x.cont);
    /* ══ ⚠⚠⚠ (#R275) ONE KIND OF SOURCE, WITH ONE THING DIFFERENT ABOUT IT ════════════════
       「一回きりの水源、再生できない。ふざけるな。一回きりと継続の差は、水が継続的に発生し続けるか否かしか
         ないようにするべき。ふざけるな。」

       #R273 gave the panel a ↺ button and it could not restart a one-shot run. MEASURED, before this
       round: place 1,000,000 m³, advance 4,200 s, press ↺ → the clock goes back to 0 and the water
       is back at its initial pool, and `running` is **false** — ▶ stays disabled for ever after. The
       reason was not the button. A one-shot volume was delivered by `pool()`, i.e. as a LAKE that
       already exists at t=0 with nothing moving in it, so `simMoving()` was false the instant it was
       placed and `canPour()` — «a continuous source exists, or water is already moving» — had
       nothing to say yes to. A one-shot run was therefore never a RUN at all: it was a still picture
       you could only leave by pressing ⏭.

       That is the second difference the instruction says must not exist. So there is now ONE
       delivery mechanism: every source is a tap with a rate, `feedTaps` feeds all of them, and the
       only thing `cont` changes is whether the tap has a BOTTOM — `cap` cubic metres for a one-shot,
       no bound for a continuous one. Everything else follows from that and is identical:
         · both start pouring the moment they are placed (▶ is live because something is owed)
         · both are re-runnable — ↺ puts `m3` back to 0 and the same water arrives the same way
         · both put water in at the same place by the same call, so the flood is the same physics
       `m3` is HOW MUCH THIS SOURCE HAS DELIVERED, for both kinds, which is what the panel prints and
       what the routing reads; `cap` is how much it has left to give. */
    const srcCap=(x)=>(x&&x.cont?Infinity:Math.max(0,+((x||{}).cap)||0));
    const owed=(x)=>Math.max(0,srcCap(x)-Math.max(0,+((x||{}).m3)||0));
    const owedAny=()=>sources.some(x=>owed(x)>0);
    const srcRate=(x)=>Math.max(1,+((x||{}).rate)||pourRate);
    /* (#R277) THE ONE WRITER for the discharge — the default a new tap is opened at AND the rate of
       every tap already standing, because a reader who changes 「出す速さ」 means the water they are
       looking at. Returns what it settled on, so Atlas and the tests read the same number back. */
    function setRate(v){ const n=Math.max(1,+v||0); if(!isFinite(n)) return pourRate;
      pourRate=n; sources.forEach(x=>{ x.rate=pourRate; });
      const pr=panel&&panel.querySelector('.tw-pr'); if(pr&&+pr.value!==pourRate) pr.value=pourRate;
      solve(); return pourRate; }
    /* ⚠⚠ (#R265) ▶ NO LONGER MEANS «THERE IS A TAP», IT MEANS «THERE IS SOMETHING TO ADVANCE».
       With a steady-state solver, water with no tap behind it had nothing to do, so the transport was
       disabled unless a continuous source existed. Water that is MOVING has plenty to do — a placed
       volume runs downhill, spreads, fills and drains, and watching that is the whole point of the
       clock now. So the button is live whenever there is a tap OR water still in motion. */
    function simMoving(){ try{ return !!(sim&&!steady&&sim.stats().maxUnitQ>1e-4); }catch(_){ return false; } }
    function canPour(){ return !!(owedAny()||simMoving()); }
    function pourStart(){ if(pourT) return false;
      if(!canPour()) return false;
      steady=false; pourAt=Date.now();
      pourT=everyTick('terrain-water:pour-step',220,()=>{
        if(!opened){ pourStop(); return; }
        const now=Date.now(), dt=Math.min(2,(now-pourAt)/1000); pourAt=now;
        stepSim(dt*timeScale);      /* (#R265) …which advances the clock and the taps by what it managed */
        /* the water has arrived and stopped, and nothing is feeding it any more — say so and stop
           rather than burning frames on a field that is not changing */
        if(!owedAny()&&!simMoving()){ pourStop(); return; }
        draw(); try{ syncFoot(); }catch(_){}   /* (#R258) the footer clock ticks with the simulation */
      });
      return true; }
    function pourStop(){ if(pourT){ stopTick(pourT); pourT=null;
      if(opened){ solve(); try{ syncFoot(); }catch(_){} } } return false; }

    /* ---- layers ------------------------------------------------------------------------------- */
    function ensureVec(){ try{ if(!_imCanDraw()) return false;
      if(!GE().layers.hasSource(VEC)) GE().layers.addSource(VEC,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      if(!GE().layers.has('tw-levee-line')) GE().layers.add({id:'tw-levee-line',type:'line',source:VEC,filter:['==',['get','kind'],'levee'],
        paint:{'line-color':'#8d6e3a','line-width':4,'line-opacity':0.95}});
      if(!GE().layers.has('tw-draft-line')) GE().layers.add({id:'tw-draft-line',type:'line',source:VEC,filter:['==',['get','kind'],'draft'],
        paint:{'line-color':'#ffd23f','line-width':3,'line-dasharray':[2,1.5],'line-opacity':0.95}});
      /* (#R212) `tw-breach` — the red spill arrows — is not created at all. 「赤い矢印はいらない。一切
         不要。」 The layer is removed rather than emptied so a session that had it drawn loses it too. */
      try{ if(GE().layers.has('tw-breach')) GE().layers.remove('tw-breach'); }catch(_){}
      /* ══ (#R261) A RUNNING TAP LOOKS DIFFERENT FROM A PLACED VOLUME ═════════════════════════
         「一回だけと継続の水の水源の区別をつけろ。」 The ring is drawn UNDER the dot and only for
         `cont`, so a continuous source reads as a spring (a mouth with water spreading from it) and
         a one-shot source stays the plain blue drop it always was. Two layers rather than one
         data-driven paint because a circle layer cannot draw a hollow annulus and a filled dot at
         the same time; both are filtered on the same feature property, so they cannot disagree. */
      if(!GE().layers.has('tw-src-ring')) GE().layers.add({id:'tw-src-ring',type:'circle',source:VEC,
        filter:['all',['==',['get','kind'],'source'],['==',['get','cont'],1]],
        paint:{'circle-radius':12,'circle-color':'rgba(0,0,0,0)','circle-stroke-color':'#34c759','circle-stroke-width':2.2,'circle-stroke-opacity':0.9}});
      if(!GE().layers.has('tw-src')) GE().layers.add({id:'tw-src',type:'circle',source:VEC,filter:['==',['get','kind'],'source'],
        paint:{'circle-radius':6,
          'circle-color':['case',['==',['get','cont'],1],'#34c759','#29b6f6'],
          'circle-stroke-color':['case',['==',['get','cont'],1],'#06301a','#04283a'],'circle-stroke-width':2}});
      /* ══ (#R211) THE DASHED RECTANGLE IS GONE ════════════════════════════════════════════════════
         「水を配置すると謎の点線長方形が出る」
         #R186 drew it for a real reason: the solver grid is clipped to at most 60 km, the viewport is
         often larger, and a click outside the grid was silently dropped. But the OTHER half of that
         fix — a click outside the rectangle rebuilds the grid around it (see onClick / rebuildAround)
         — is what actually removed the failure, and it removed the need to show the boundary at all.
         What was left on screen was a dashed box with no explanation attached to it, which is the
         report. The boundary is still reported in words (the panel's cell size and grid dimensions),
         and the rebuild still happens; only the unexplained object is gone.
         ⚠ Asserted as an ABSENCE in tests/layer-globe-rendering-checks.test.mjs (#R187) and tests/shell-sky-space-checks.test.mjs (#R186).spec so it cannot return by
         accident — the same way #R187's deleted guide line is pinned. */
      /* ══ (#R187) THE WATER GOES THERE — IT IS NOT A LINE POINTING AT WHERE THE WATER WOULD GO ═════
         「（追記：一本の補助線はいらない。余計な機能を追加するな。）」

         #R186 computed the right thing and drew the wrong object. Where the water goes was traced on
         the real DEM, window by window, all the way to the sea or to the basin it cannot leave — and
         then rendered as a 2.6-px cyan polyline: a guide line laid over the map, which is what the
         addendum rejects. The instruction it was answering asks for the opposite: 「水は流れなくなる
         地点または海に到達した地点まで…描画すること」— the WATER, drawn that far.

         So the two line layers are gone and the traced course is rasterised into the same kind of
         image overlay the standing water already uses, in the same palette, at a width set by the
         elevation data rather than by a pixel count.
         ⚠ (#R267) …and it is now the SAME overlay: there is one depth field over one lattice, so
         the near water and the far water are the same pixels of the same raster rather than two
         images that agree about colour. */
      /* ══ (#R211) NO PINS ALONG THE COURSE ════════════════════════════════════════════════════════
         「流れの途中の水色ピンを大量に置くのをやめる」
         #R188 already draws every pond the trace crosses as WATER — its real outline, at its own
         depth. The circle on top of each one was #R186's marker
         from before that existed, so a 300 km trace ended up with a line of light-blue dots ON the
         water they were marking. The ponds are still crossed, still counted, and the count is still
         in the panel; what is gone is the second drawing of the same fact.
         ⚠ (#R267) the ponds are the field's own standing water now — a cell is deep and still
         because the integration made it so — so there is no separate list of them to draw either. */
      if(!GE().layers.has('tw-end')) GE().layers.add({id:'tw-end',type:'symbol',source:VEC,filter:['==',['get','kind'],'end'],
        layout:{'text-field':['get','label'],'text-size':window.IntMapLabelScale.sub(0.92),'text-allow-overlap':true,'text-offset':[0,-0.9],'text-anchor':'bottom'},
        paint:{'text-color':'#eaf7ff','text-halo-color':'rgba(0,20,32,0.9)','text-halo-width':1.8}});
      return true; }catch(_){ return false; } }
    function setVec(feats){ try{ if(ensureVec()) GE().layers.setSourceData(VEC,{type:'FeatureCollection',features:feats||[]}); }catch(_){} }
    function paintImg(srcId,lyrId,url,coords,before){
      try{ if(!_imCanDraw()) return;
        const s=GE().layers.hasSource(srcId);
        if(s) GE().layers.updateImage(srcId,{url,coordinates:coords});
        else { GE().layers.addSource(srcId,{type:'image',url,coordinates:coords});
          GE().layers.add({id:lyrId,type:'raster',source:srcId,paint:{'raster-opacity':1,'raster-fade-duration':0,'raster-resampling':'nearest'}},
            (before&&GE().layers.has(before))?before:undefined); }
      }catch(_){} }
    function wipe(){ [[LYR_WATER,IMG_WATER],[LYR_TERR,IMG_TERR],GONE_FLOW].forEach(([l,s])=>{
        try{ if(GE().layers.has(l)) GE().layers.remove(l); }catch(_){} try{ if(GE().layers.hasSource(s)) GE().layers.removeSource(s); }catch(_){} });
      setVec([]); }

    /* ---- build the grid from the real DEM ------------------------------------------------------ */
    async function build(opt){
      if(building) return false; building=true;
      try{
        const b=GE().camera.getBounds(); if(!b) return false;
        let w=b.getWest(), e=b.getEast(), s=b.getSouth(), n=b.getNorth();
        if(e<w) e+=360;
        /* ⚠ (#R273) …or the SAME rectangle, when the rebuild is about the resolution rather than
           about where the reader is looking. Without this a resolution change would silently move
           the working area to wherever the camera happens to be. */
        if(opt&&opt.keep&&G&&G.bbox){ w=G.bbox[0]; e=G.bbox[2]; s=G.bbox[1]; n=G.bbox[3]; if(e<w) e+=360; }
        /* (#R255) …re-centred on a point when the caller names one, WITHOUT flying the camera there */
        if(opt&&opt.center){ const cw=(w+e)/2, cn=(s+n)/2, hw=(e-w)/2, hn=(n-s)/2;
          const dl=(+opt.center[0])-cw, db=(+opt.center[1])-cn;
          w+=dl; e+=dl; s+=db; n+=db;
          s=Math.max(-84,s); n=Math.min(84,n);
          if(!(hw>0&&hn>0)) return false; }
        const midLat=(n+s)/2;
        /* cap the working area — beyond this the DEM tile budget, not the solver, is the limit */
        const viewKm=Math.max((e-w)*111.32*Math.cos(midLat*D),(n-s)*110.54);
        /* (#R668) …and how far the cap sits is a DEVICE question, not a viewport one: this side of
           it is 5.3× the ground (26² vs 60²), hence 5.3× the DEM tiles and 5.3× the cells the solver
           steps. A phone held sideways used to be handed the 60 km rectangle. */
        const MAXKM=_phoneDev()?26:60;
        if(viewKm>MAXKM){ const f=MAXKM/viewKm, cw=(w+e)/2, cn=(n+s)/2;
          w=cw-(e-w)*f/2; e=cw+(e-w)*f/2; s=cn-(n-s)*f/2; n=cn+(n-s)*f/2; }
        /* ══ ⚠⚠⚠ (#R275) THE ELEVATION LEVEL IS CHOSEN FOR THE RECTANGLE, NOT FOR THE CAMERA ════
           「水流シミュレーションの解像度が低すぎる。」 (2回目)  #R273 made the CELL COUNT selectable and left the
           thing the cells are FILLED FROM taking its level from the view. `spanKm` was measured
           before the cap above and never recomputed, so every number downstream — the DEM zoom and
           the tile-budget estimate — sized itself to the CAMERA while the grid sized itself to the
           capped rectangle. MEASURED, camera at z6 over the Kōfu basin: working rectangle 47.2 km,
           grid cell 92 m, DEM level chosen **z10** = a 124 m sample. The grid was finer than the
           ground it was reading — every cell a resample of something blurrier than itself. From the
           rectangle the same call gives z13, a 15.5 m sample: six times the detail, same grid.
           ⚠ THIS IS WHY THE FLY-TO EXISTED. `open()` used to jump the camera to z≥11 before
           building, which made the view small enough that the two agreed by accident; removing the
           jump (「勝手にズームするのを辞めろ」) is only safe together with this. */
        const spanKm=Math.min(viewKm,MAXKM);
        const xW=mX(w), xE=mX(e)+(mX(e)<mX(w)?1:0), yN=mY(n), yS=mY(s);
        /* (#R186) 256 → 384 on desktop. The grid was throwing away most of the elevation data it had
           already paid for: over a 60 km view the DEM comes in at z13, i.e. 13.5 m a sample, and a
           256-cell grid resampled that to 234 m cells — seventeen DEM samples averaged into one
           solver cell. 384 makes the cell 156 m over the same view (and 13 m over a 5 km view, where
           it then matches the DEM exactly), for 2.25× the cells; the solve time is printed in the
           panel so the cost is never hidden. Phones go 150 → 192 for the same reason at their scale.
           ⚠ (#R267) THIS IS ALSO THE LONG-RANGE ANSWER'S CELL SIZE. The basin extends this lattice
           rather than starting a second one, so the number chosen here is the resolution of the
           whole answer, from the click to wherever the water stops. */
        const NX=resNX();
        const NY=Math.max(24,Math.round(NX*(yS-yN)/Math.max(1e-12,xE-xW)));
        const dx=(xE-xW)/NX, dy=(yS-yN)/NY;
        const cellM=dx*CIRC*Math.cos(midLat*D);
        /* (#R668) both of these are DEVICE questions. The level ceiling is a factor of 16 in tiles
           per unit ground (z12 → z14), and the budget below is what may be resident while reading. */
        let z=Math.min(_phoneDev()?12:14,_demZoomForSpan(Math.max(1,spanKm))+2);
        /* ⚠ (#R668) 「under the DEM LRU cap (#R176)」 WAS ONLY TRUE ON THE SIDE THAT ASKED CORRECTLY.
           That cap is `_DEM_CACHE_MAX` in js/app-body.js, which is 140 on a phone and 560 on a
           desktop — and it decides which it is with `_imPhoneClass()`, the device answer. This line
           decided with a 768 px media query, so on a phone held sideways the two disagreed and the
           budget became 420 against an LRU of 140: three times its own stated invariant, i.e. the
           block evicts itself while it is still being read. Asking the same question the cap asks
           restores the invariant rather than papering over it. */
        const budget=_phoneDev()?110:420;   /* under the DEM LRU cap (#R176) */
        const est=(zz)=>{ const tk=40075*Math.max(0.05,Math.cos(Math.abs(midLat)*D))/Math.pow(2,zz); const nn=spanKm/tk+1; return nn*nn*0.85; };
        while(z>5&&est(z)>budget) z--;
        setStat(L('Reading the terrain…','地形を読み込み中…','Gelände wird gelesen…','Чтение рельефа…','Leyendo el terreno…'));
        /* ══ (#R190) A LEVEL THAT DID NOT ARRIVE IS NOT "NO ELEVATION DATA FOR THIS AREA" ═════════
           「⚠ The elevation data for this area could not be read … となる事態にするな。」

           #R189 was right to refuse to invent a third of a rectangle — a solver routing water over
           ground nobody measured is worse than no answer. It was wrong about WHY the rectangle was
           empty. The gaps are not a property of the place; they are a property of the LEVEL asked
           for: at z14 a 60 km view is ~420 tiles from one host inside a 25 s budget, and the tail of
           that fan-out is what goes missing. One level down is a QUARTER of the tiles covering the
           same ground with real, measured, published elevation — coarser, and honest about it (the
           panel already prints the cell size and the interpolated-cell count).

           So the fine level is tried, and if too much of it is missing the ladder steps down and
           tries again, to z7. Only if even the coarsest level cannot be fetched is anything said —
           and then the message names the cause it actually has, which is the network, not the place.
           Measured effect: the refusal message now requires the DEM host to be unreachable. */
        let base=null, miss=0, tries=0;
        const MISS_MAX=NX*NY*0.3;
        for(;;){
          const warm=[]; for(let j=0;j<=48;j++) for(let i=0;i<=48;i++) warm.push([lngOf(xW+(xE-xW)*i/48), latOf(yN+(yS-yN)*j/48)]);
          /* (#R211) the elevation fetch IS the wait — feed its own progress to the bar. The last
             tenth is the sampling sweep below, which is CPU and takes a few ms. */
          setProg(0,L('Reading the terrain','地形を読み込み中','Gelände wird gelesen','Чтение рельефа','Leyendo el terreno')+' (z'+z+')');
          await warmDEMTiles(warm,z,25000,(f)=>setProg(0.9*(+f||0),L('Reading the terrain','地形を読み込み中','Gelände wird gelesen','Чтение рельефа','Leyendo el terreno')+' (z'+z+')'));
          setProg(0.92,L('Sampling','標本化中','Abtasten','Выборка','Muestreando'));
          base=new Float32Array(NX*NY); miss=0;
          for(let j=0;j<NY;j++){ const lat=latOf(yN+(j+0.5)*dy);
            for(let i=0;i<NX;i++){ const lng=lngOf(xW+(i+0.5)*dx);
              let v=demElevBilinear(lng,lat,z); if(v==null) v=demElevAt(lng,lat,null,z);
              if(v==null){ miss++; v=NaN; }
              base[j*NX+i]=v; } }
          if(miss<=MISS_MAX||z<=7||tries>=6) break;
          tries++; z--;
          setStat(L('Reading the terrain… (coarser level)','地形を読み込み中…（粗い解像度で再試行）','Gelände wird gelesen… (gröbere Stufe)','Чтение рельефа… (грубее)','Leyendo el terreno… (nivel más grueso)'));
        }
        /* a hole in the DEM would become a hole in the terrain; carry the nearest known value instead —
           for ISOLATED gaps. If even z7 came back mostly empty the elevation host is unreachable, and
           filling that in would be invention rather than repair (#R189). */
        if(miss>MISS_MAX){ setProg(null); _bldFail(); return false; }
        if(miss) fillHoles(base,NX,NY);
        setProg(null);
        /* ══ ⚠⚠⚠ (#R261) THE REBUILD USED TO THROW THE SCULPTED GROUND AWAY ════════════════════════
           「水源を追加しても地形はリセットするな。」 — and it did, every time, for one reason:

               onClick(mode==='source')  →  !inGrid(lng,lat)  →  rebuildAround()  →  build()
                                                                                  →  sculpt = new Float32Array

           The working rectangle is «about a screenful» centred on the last build, so a water source
           placed anywhere outside it — which is the ordinary thing to do after panning to look at
           where the water went — silently rebuilt the grid and wiped every brush stroke and every
           undo step with it. The levees survived (they are lng/lat), the sources survived, only the
           terrain the reader had spent the session shaping did not. Nothing said so.

           `sculpt` is a field of OFFSETS IN METRES over a mercator rectangle, so it is not tied to
           the grid it was made on: it is resampled onto the new one, and so is every undo snapshot
           (a snapshot holds a `sculpt` sized for the OLD grid — restoring one after a rebuild would
           have handed the solver an array of the wrong length). Ground the new rectangle does not
           cover is genuinely gone, which is honest and is reported: `carriedEdits` counts the cells
           that came across, and 0 with a non-empty field is the case worth seeing.
           ⚠ 「地形をリセット」 and 「リセット」 still clear it — this is about the rebuild, which is not
           something the reader asked for at all. */
        const _oldG=G, _oldSculpt=sculpt, _oldUndo=undoStack;
        G={ NX,NY,xW,yN,dx,dy,cellM,areaM2:cellM*cellM,z,base,
            bbox:[lngOf(xW),latOf(yN),lngOf(xE),latOf(yS)], midLat, demMissing:miss };
        sculpt=regridField(_oldSculpt,_oldG,G);
        resetSim();       /* (#R265) a different lattice is a different state vector — see ensureSim */
        undoStack=_oldUndo.map(u=>Object.assign({},u,{ sculpt:regridField(u.sculpt,_oldG,G) }));
        G.carriedEdits=(function(){ let n2=0; for(let i=0;i<sculpt.length;i++) if(sculpt[i]) n2++; return n2; })();
        editDirty();
        return true;
      } finally { building=false; setProg(null); }
    }
    /* (#R261) one height-offset field, read onto another grid. Bilinear over the OLD lattice at each
       new cell centre; cells whose four old neighbours are not all present stay 0, because the reader
       edited ground that the new rectangle does not cover and inventing a value there would be worse
       than losing it. Mercator x can run past 1 at the antimeridian (`xE=mX(e)+1`), so the new
       rectangle is shifted by whole worlds until its centre is the nearest copy of the old one's. */
    function regridField(src,oldG,newG){
      const out=new Float32Array(newG.NX*newG.NY);
      if(!src||!oldG||!src.length||src.length!==oldG.NX*oldG.NY) return out;
      const oNX=oldG.NX, oNY=oldG.NY;
      let shift=0; { const oc=oldG.xW+oldG.dx*oNX/2, nc=newG.xW+newG.dx*newG.NX/2;
        if(nc-oc>0.5) shift=-Math.round(nc-oc); else if(oc-nc>0.5) shift=Math.round(oc-nc); }
      for(let j=0;j<newG.NY;j++){
        const fy=(newG.yN+(j+0.5)*newG.dy-oldG.yN)/oldG.dy-0.5;
        const j0=Math.floor(fy), ty=fy-j0;
        if(j0<0||j0+1>=oNY) continue;
        for(let i=0;i<newG.NX;i++){
          const fx=(newG.xW+(i+0.5)*newG.dx+shift-oldG.xW)/oldG.dx-0.5;
          const i0=Math.floor(fx), tx=fx-i0;
          if(i0<0||i0+1>=oNX) continue;
          const a=src[j0*oNX+i0], b=src[j0*oNX+i0+1], c=src[(j0+1)*oNX+i0], d=src[(j0+1)*oNX+i0+1];
          out[j*newG.NX+i]=(a*(1-tx)+b*tx)*(1-ty)+(c*(1-tx)+d*tx)*ty; } }
      return out;
    }
    function fillHoles(a,NX,NY){ /* one relaxation sweep in each direction is enough for isolated gaps */
      const idx=(i,j)=>j*NX+i;
      for(let pass=0;pass<4;pass++){ let left=0;
        for(let j=0;j<NY;j++) for(let i=0;i<NX;i++){ const k=idx(i,j); if(!isNaN(a[k])) continue;
          let s=0,c=0; for(let dj=-1;dj<=1;dj++) for(let di=-1;di<=1;di++){ const ii=i+di,jj=j+dj;
            if(ii<0||jj<0||ii>=NX||jj>=NY) continue; const v=a[idx(ii,jj)]; if(!isNaN(v)){ s+=v; c++; } }
          if(c) a[k]=s/c; else left++; }
        if(!left) break; }
      /* ⚠ (#R265) A HOLE THE SWEEPS COULD NOT REACH WAS FILLED WITH **0 m** — i.e. sea level, in the
         middle of a plateau, which is a pit the water then runs into. It is the same fiction #R265
         took out of the DEM decode (js/map-readout.js), one layer up. The grid's own mean is not a
         measurement either, but it is the flattest thing that cannot attract or repel water. */
      let sum=0, cnt=0;
      for(let k=0;k<a.length;k++) if(!isNaN(a[k])){ sum+=a[k]; cnt++; }
      const fallback=cnt?(sum/cnt):0;
      for(let k=0;k<a.length;k++) if(isNaN(a[k])) a[k]=fallback;
    }

    /* ---- edits --------------------------------------------------------------------------------- */
    /* +1 %1 so a grid that crosses the antimeridian still measures the offset the short way round */
    function cellOf(lng,lat){ if(!G) return null;
      const i=Math.floor(((mX(lng)-G.xW+1)%1)/G.dx), j=Math.floor((mY(lat)-G.yN)/G.dy);
      return (i>=0&&j>=0&&i<G.NX&&j<G.NY)?{i,j}:null; }
    /* ══ (#R211) UNDO IS ONE OPERATION, NOT ONE HEIGHT FIELD ═════════════════════════════════════
       「元に戻す＝1操作だけ巻き戻す」
       The old stack held copies of `sculpt` only, so 元に戻す could not touch a levee, a placed
       water source or a rainfall change — pressing it after any of those silently rewound a BRUSH
       STROKE instead, which is the report: one press, some other thing changes. An entry is now the
       whole editable state before ONE user action, and every action pushes exactly one. */
    function snapState(){ return { sculpt:sculpt?sculpt.slice():null,
      levees:levees.map(l=>({pts:l.pts.slice(),crest:l.crest,width:l.width})),
      sources:sources.map(s=>({lng:s.lng,lat:s.lat,m3:s.m3,cont:!!s.cont,cap:s.cap,rate:s.rate})), rainMm }; }   /* (#R261) …and which kind each one is */
    function pushUndo(){ if(!G) return; undoStack.push(snapState()); if(undoStack.length>24) undoStack.shift(); }
    function undo(){ const s=undoStack.pop(); if(!s) return false;
      resetSim();       /* (#R265) the water is a function of what was placed; taking a step back re-places it */
      pourStop();
      if(s.sculpt) sculpt=s.sculpt;
      levees=s.levees; sources=s.sources; rainMm=s.rainMm; editDirty(); terrainSoon();
      const r=panel&&panel.querySelector('.tw-rain'); if(r) r.value=rainMm;
      solve(); return true; }
    /* A raised-cosine brush: no step at the rim, so the sculpted ground is a landform and not a cylinder. */
    function paintBrush(lng,lat,sign){ if(!G) return;
      const c=cellOf(lng,lat); if(!c) return;
      const rad=Math.max(1,Math.round(brushM/G.cellM)), amp=sign*brushStrength;
      for(let dj=-rad;dj<=rad;dj++){ const j=c.j+dj; if(j<0||j>=G.NY) continue;
        for(let di=-rad;di<=rad;di++){ const i=c.i+di; if(i<0||i>=G.NX) continue;
          const d=Math.hypot(di,dj)/rad; if(d>1) continue;
          sculpt[j*G.NX+i]+=amp*0.5*(1+Math.cos(Math.PI*d)); } }
      editDirty(); }
    /* A levee is a ridge whose crest follows the drawn line — stamped into the SAME height field, so
       the solver has no idea it is man-made and treats it exactly like ground. */
    /* ══ ⚠⚠⚠ (#R258) THE WATER WENT THROUGH THE DAM, AND THE CROSS-SECTION IS WHY ═══════════════════
       「堤防・ダムも同様。水面より高いはずの場所をすり抜ける。どないなっとんねん。」 Reproduced from the
       arithmetic, and there are two independent faults in these four lines:

       ① THE CREST WAS ONLY THE CREST ON THE CENTRELINE. `add = crest·(1 − d²)` with d the distance
          from the line in half-widths is a parabola that reaches ZERO at the levee's own edge. So
          「天端高 8 m」 produced 8 m at one point of the cross-section and less than that everywhere
          else — and the solver reads CELLS, not the continuous shape, so a cell whose centre falls
          at d = 0.7 was raised 4.1 m, not 8. The water then quite correctly went over the part that
          was not 8 m high. A levee has a FLAT crest at the height it is built to; the taper belongs
          on its outer shoulders.
       ② A RIDGE ONE CELL WIDE LEAKS DIAGONALLY. `halfW` floors at **1** cell, and the default width
          is 60 m against a cell that is 156 m over a 60 km view — so a diagonal run of the line
          stamped a chain of cells touching only at their CORNERS, while `routeWater`'s flood is
          8-connected (NB has eight entries): the water simply steps between the corners. The floor
          is 1.5 cells now, which is the smallest half-width that leaves no corner-only gap.

       ⚠ AND WHEN THE GRID CANNOT CARRY THE WIDTH THAT WAS ASKED FOR, IT SAYS SO — `leveeThin` is
       reported in the panel rather than silently widening the structure (#R185's rule). */
    let leveeThin=0;
    function stampLevees(out){ if(!G||!levees.length) return;
      leveeThin=0;
      const MIN_HW=1.5;                       /* cells — under this an 8-connected flood finds a corner */
      levees.forEach(lv=>{ const pts=lv.pts.map(p=>{ const c=cellOf(p[0],p[1]); return c?[c.i,c.j]:null; }).filter(Boolean);
        if(pts.length<2) return;
        const want=(lv.width||leveeWidth)/2/G.cellM;
        if(want<MIN_HW) leveeThin++;
        const hw=Math.max(MIN_HW,want), crest=lv.crest;
        /* flat to 65 % of the half-width, then a shoulder down to nothing at the edge */
        const FLAT=0.65;
        for(let s=0;s<pts.length-1;s++){ const [x0,y0]=pts[s], [x1,y1]=pts[s+1];
          /* ⚠ the sampling step is a fraction of a CELL: at one step per cell a diagonal segment
             skips the cells between two samples, which is the same corner-gap by another route. */
          const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)*3));
          for(let t=0;t<=n;t++){ const cx=x0+(x1-x0)*t/n, cy=y0+(y1-y0)*t/n;
            const r=Math.ceil(hw);
            for(let dj=-r;dj<=r;dj++){ const j=Math.round(cy)+dj; if(j<0||j>=G.NY) continue;
              for(let di=-r;di<=r;di++){ const i=Math.round(cx)+di; if(i<0||i>=G.NX) continue;
                const d=Math.hypot(Math.round(cx)+di-cx,Math.round(cy)+dj-cy)/hw; if(d>1) continue;
                const add=crest*Math.min(1,Math.max(0,(1-d)/(1-FLAT)));
                const k=j*G.NX+i; if(add>out[k]) out[k]=add; } } } } }); }
    function surface(){ const n=G.NX*G.NY, s=new Float32Array(n);
      for(let k=0;k<n;k++) s[k]=G.base[k]+editField()[k];
      return s; }

    /* ══ ⚠⚠ (#R255) THE SCULPTED GROUND IS THE GROUND — NOT A COLOURED OVERLAY OVER IT ══════════════
       「盛る、削るはそれに合わせて実際の標高や3D表示も対応させろ。堤防・ダムも同様」
       Everything this tool built up or cut away lived in `sculpt` (+ the levee stamp), was fed to the
       SOLVER, and was drawn as a translucent brown/blue wash — while the 3-D relief, the coordinate
       readout, the elevation profile, the line-of-sight viewshed and the insolation model all went on
       reading the untouched AWS terrarium DEM. Building a dam and then hovering it reported the
       valley floor. There are exactly two consumers to reach, and both are reached from here:

         · the READOUT family, through the one function they all call (js/map-readout.js's
           `demElevAt` / `demElevBilinear`), via the `IntMapElevEdit` hook this publishes;
         · the 3-D TERRAIN, through a raster-dem source whose tiles are the terrarium tiles with the
           same delta added (see ensureDemProto / syncTerrain).

       ⚠ ONE FIELD, ONE OWNER. `sculpt` and the levees are combined ONCE per change into `editF`, and
       the solver, the hook and the terrain tiles all read that — a second summation somewhere would
       be a second thing to keep true. `editStamp` is bumped whenever it changes, which is also what
       tells the terrain tiles they are stale. */
    let editF=null, editStamp=0, editSeen=-1;
    function editField(){ if(!G) return new Float32Array(0);
      if(editF&&editSeen===editStamp&&editF.length===G.NX*G.NY) return editF;
      const n=G.NX*G.NY, lv=new Float32Array(n); stampLevees(lv);
      const f=new Float32Array(n);
      for(let k=0;k<n;k++) f[k]=sculpt[k]+lv[k];
      editF=f; editSeen=editStamp; return f; }
    /* ⚠ (#R255) EVERY path that changes the ground goes through here — the brush, a levee, 元に戻す,
       either reset, a rebuild, and the Atlas `brush`/`addLevee` calls that have no pointer at all.
       Hanging the re-mesh off the individual UI handlers is how `brush()` from Atlas sculpted the
       solver's world and left the 3-D relief showing the old valley (measured: the readout went
       1000 → 1117.96 m and `getTerrain().source` was still `terrain-dem`). */
    function editDirty(){ editStamp++; terrainSoon(); }
    /* ══ ⚠⚠⚠ (#R268) 「地形をリセットを押してもリセットされない」 — THE BUTTON DID NOTHING AT ALL ═════
       MEASURED in the source: the panel's handler was `sculpt=new Float32Array(...); levees=[];
       solve();` — and `editField()` is MEMOISED on `editStamp`, which only `editDirty()` bumps. So
       the arrays were cleared and every consumer went on reading the OLD combined field: `surface()`
       (the solver), the `IntMapElevEdit` readout hook, and the raster-dem tiles the 3-D relief is
       built from. Nothing moved, on screen or in the numbers.
       ⚠ THIS IS THE THIRD TIME THE SAME DOOR HAS BEEN LEFT OUT — #R255 (`brush()` from Atlas) and
       #R258 (`addLevee`) both wrote the same ⚠ note above `editDirty`. The answer is not another
       note: there is now ONE reset, called by the button and by the Atlas door alike, so there is
       no second place for the call to be missing from. */
    function resetTerrainNow(){ if(!G) return false;
      pushUndo(); sculpt=new Float32Array(G.NX*G.NY); levees=[]; drafting=null;
      editDirty(); solve(); terrainSoon(); return true; }
    /* has the reader changed the ground at all? (a pure water run must not swap the terrain source) */
    function hasEdits(){ if(!G) return false; if(levees.length||drafting) return true;
      const f=editField(); for(let k=0;k<f.length;k++) if(Math.abs(f[k])>0.01) return true; return false; }
    /* the delta in metres at a geographic point — bilinear inside the working rectangle, 0 outside */
    function editDeltaAt(lng,lat){
      if(!G||building) return 0;
      const fx=((mX(lng)-G.xW+1)%1)/G.dx-0.5, fy=(mY(lat)-G.yN)/G.dy-0.5;
      if(!(fx>-1&&fy>-1&&fx<G.NX&&fy<G.NY)) return 0;
      const f=editField(); if(!f.length) return 0;
      const x0=Math.max(0,Math.min(G.NX-1,Math.floor(fx))), y0=Math.max(0,Math.min(G.NY-1,Math.floor(fy)));
      const x1=Math.min(G.NX-1,x0+1), y1=Math.min(G.NY-1,y0+1);
      const tx=Math.max(0,Math.min(1,fx-x0)), ty=Math.max(0,Math.min(1,fy-y0));
      const a=f[y0*G.NX+x0], b=f[y0*G.NX+x1], c=f[y1*G.NX+x0], d=f[y1*G.NX+x1];
      return (a*(1-tx)+b*tx)*(1-ty)+(c*(1-tx)+d*tx)*ty; }

    /* ══ (#R255) …AND THE 3-D RELIEF ════════════════════════════════════════════════════════════════
       A terrarium tile carries elevation as `(R·256 + G + B/256) − 32768` metres. This serves the
       SAME tiles with `editDeltaAt` added, so MapLibre's terrain mesh — and therefore the hillshade,
       the horizon and anything the camera flies over — is the sculpted ground rather than the ground
       that was there before. The base tile is fetched once and kept decoded, so a brush stroke costs
       a re-encode of the tiles on screen and NO network at all.
       ⚠ The swap only happens while the tool is open AND the reader has actually changed something,
       and only when the app is in 3-D to begin with: a pure water run, or a flat map, is left on the
       app's own `terrain-dem` exactly as before. */
    const DEM_PROTO='imapterr';
    const _demBase=new Map();   /* z/x/y → Float32Array(256·256), the untouched terrarium tile */
    /* (#R668) enrol so memory pressure reaches this store too. ⚠ RELEASE KEEPS NOTHING BACK ON
       PURPOSE: these are the UNTOUCHED base tiles, re-fetchable from the network, and the reader's
       own edits live in `editDeltaAt` rather than here — so dropping the whole map costs a refetch
       of what is on screen and loses no brush stroke. */
    try{ window.IntMapMemBudget.register('terrainEdit',{ bytes:()=>_demBase.size*window.IntMapMemBudget.DEM_TILE_BYTES,
      release:()=>{ _demBase.clear(); } }); }catch(_){}
    let _demProtoOn=false, _demSrcN=0, _demSrcId=null, _demPrev=null, _demTileV=-1;
    const _demHosts=['https://s3.amazonaws.com/elevation-tiles-prod/terrarium',
      'https://elevation-tiles-prod.s3.amazonaws.com/terrarium',
      'https://elevation-tiles-prod.s3.dualstack.us-east-1.amazonaws.com/terrarium',
      'https://elevation-tiles-prod.s3.us-east-1.amazonaws.com/terrarium'];
    async function _demTile(z,x,y){
      const k=z+'/'+x+'/'+y; const have=_demBase.get(k); if(have) return have;
      const tu=_demHosts[(x+y)&3]+'/'+z+'/'+x+'/'+y+'.png';
      const r=await readWithin(tu,clockFor(tu),undefined,{idle:true,bytes:true});
      if(!r.ok) throw new Error('dem '+r.status);
      const bmp=await createImageBitmap(new Blob([r.bytes],{type:r.type}));
      const cv=document.createElement('canvas'); cv.width=cv.height=256;
      const ct=cv.getContext('2d',{willReadFrequently:true}); ct.drawImage(bmp,0,0,256,256);
      try{ bmp.close&&bmp.close(); }catch(_){}
      const px=ct.getImageData(0,0,256,256).data, out=new Float32Array(256*256);
      /* ⚠⚠ (#R265) A VOID PIXEL IS NOT −32,768 m OF GROUND HERE EITHER. Some terrarium tiles come
         back entirely RGB(0,0,0) — measured: 14 of 49 z14 tiles around the Sava floodplain — and
         re-encoding that into the terrain mesh puts a 32.8 km pit under the camera. The sampler side
         of this is fixed in js/map-readout.js by stepping down the pyramid; here the tile is already
         in hand, so the holes are filled from the tile's own median, and a tile with NOTHING in it
         is refused so MapLibre falls back rather than rendering a hole. */
      let good=0, sum=0;
      for(let i=0,q=0;i<out.length;i++,q+=4){
        const v=(px[q]*256+px[q+1]+px[q+2]/256)-32768;
        if(px[q+3]===0||!(v>-12000)) out[i]=NaN; else { out[i]=v; good++; sum+=v; }
      }
      if(!good) throw new Error('dem tile is entirely no-data');
      if(good<out.length){ const fill=sum/good;
        for(let i=0;i<out.length;i++) if(out[i]!==out[i]) out[i]=fill; }
      /* ⚠ (#R668) `>360` was 94 MB of `Float32Array(65536)`, and it was the same 360 on a phone as on
         a workstation. The ceiling comes from js/mem-budget.js, which knows both what a tile costs
         and what device this is; the trim is a loop rather than a single delete because the ceiling
         can now go DOWN (the device answer may arrive after the first tiles are already in). */
      _demBase.set(k,out);
      { let cap=360; try{ cap=window.IntMapMemBudget.demTiles('terrainEdit'); }catch(_){}
        while(_demBase.size>cap){ const f=_demBase.keys().next().value; if(f===k) break; _demBase.delete(f); } }
      return out; }
    function ensureDemProto(){ if(_demProtoOn) return true;
      try{ _demProtoOn=!!GE().scene.addProtocol(DEM_PROTO, async (params)=>{
        const m=/^imapterr:\/\/(\d+)\/(\d+)\/(\d+)/.exec(String((params&&params.url)||''));
        if(!m) throw new Error('bad imapterr url');
        const z=+m[1], x=+m[2], y=+m[3];
        const base=await _demTile(z,x,y);
        const cv=document.createElement('canvas'); cv.width=cv.height=256;
        const ct=cv.getContext('2d'); const img=ct.createImageData(256,256), px=img.data;
        const n=Math.pow(2,z);
        for(let j=0;j<256;j++){ const yy=(y+(j+0.5)/256)/n, lat=latOf(yy);
          for(let i=0;i<256;i++){ const xx=(x+(i+0.5)/256)/n;
            const k=j*256+i, e=base[k]+editDeltaAt(lngOf(xx),lat);
            let v=Math.max(0,Math.min(65535.99,e+32768));
            const p=k*4; px[p]=Math.floor(v/256); px[p+1]=Math.floor(v)%256;
            px[p+2]=Math.floor((v-Math.floor(v))*256); px[p+3]=255; } }
        ct.putImageData(img,0,0);
        const blob=await new Promise(res=>{ try{ cv.toBlob(b2=>res(b2),'image/png'); }catch(_){ res(null); } });
        if(!blob) throw new Error('encode');
        return { data: await blob.arrayBuffer() };
      }); }catch(e){ try{ console.warn('sculpted terrain protocol could not be registered',e); }catch(_){} }
      return _demProtoOn; }
    /* ══ ⚠⚠⚠ (#R258) ONE SOURCE, RE-TILED — NOT A NEW SOURCE PER STROKE ═════════════════════════════
       「盛る、削るやった瞬間3D表示が毎回リセットされるのを辞めろ。堤防・ダムも同様。」
       #R255 built a BRAND-NEW `raster-dem` source (`tw-dem-1`, `tw-dem-2`, …) on every edit and
       called `setTerrain` on it. Attaching a different terrain source makes the renderer throw the
       whole elevation mesh away, re-derive the transform's centre elevation and rebuild — which is
       the reset: the relief flattens, the camera's zoom is recalculated under it, and the tiles come
       back one by one. Once per brush stroke.
       The source is created ONCE now and `setTerrain` is called ONCE. An edit only changes the tile
       TEMPLATE (`…?v=<editStamp>`), which re-fetches the squares through the protocol while the
       terrain attachment, the mesh binding and the camera stay exactly where they are. */
    function demTiles(){ return [DEM_PROTO+'://{z}/{x}/{y}?v='+editStamp]; }
    function syncTerrain(){
      let cur=null; try{ cur=GE().scene.getTerrain(); }catch(_){ return; }
      const want=opened&&hasEdits();
      if(!want){
        if(_demSrcId){ const old=_demSrcId; _demSrcId=null; _demTileV=-1;
          try{ if(cur&&cur.source===old) GE().scene.setTerrain(_demPrev||{source:'terrain-dem',exaggeration:1.0}); }catch(_){}
          try{ if(GE().layers.hasSource(old)) GE().layers.removeSource(old); }catch(_){} }
        return; }
      if(!cur&&!_demSrcId) return;                    /* the app is in 2-D — nothing to re-mesh */
      if(cur&&cur.source!==_demSrcId) _demPrev=cur;
      if(!ensureDemProto()) return;
      const mz=(window.IntMapDem&&window.IntMapDem.maxZoom)?window.IntMapDem.maxZoom():14;
      try{
        if(!_demSrcId||!GE().layers.hasSource(_demSrcId)){
          _demSrcId='tw-dem-'+(++_demSrcN);          /* still unique per OPEN, so a stale one cannot be inherited */
          GE().layers.addSource(_demSrcId,{type:'raster-dem',tiles:demTiles(),
            encoding:'terrarium',tileSize:256,maxzoom:mz});
          GE().scene.setTerrain({source:_demSrcId,exaggeration:(_demPrev&&_demPrev.exaggeration)||1.0});
          _demTileV=editStamp; return; }
        if(_demTileV!==editStamp){ _demTileV=editStamp;
          /* re-tile IN PLACE: same source id, so the terrain is never detached */
          GE().layers.setSourceTiles(_demSrcId,demTiles()); }
      }catch(_){ }
    }
    /* the terrain is re-meshed when a stroke ENDS, not on every frame of it — one encode per edit */
    let _terrT=null;
    function terrainSoon(){ if(_terrT) clearTimeout(_terrT);
      _terrT=setTimeout(()=>{ _terrT=null; try{ syncTerrain(); }catch(_){} },260); }

    /* ---- the solver ---------------------------------------------------------------------------- */
    /* A binary min-heap over (priority, cell). Flat typed arrays — this runs on every brush stroke. */
    function Heap(cap){ const pr=new Float64Array(cap), id=new Int32Array(cap); let n=0;
      return { get size(){ return n; },
        push(p,i){ let c=n++; pr[c]=p; id[c]=i;
          while(c>0){ const par=(c-1)>>1; if(pr[par]<=pr[c]) break;
            const tp=pr[par],ti=id[par]; pr[par]=pr[c]; id[par]=id[c]; pr[c]=tp; id[c]=ti; c=par; } },
        pop(){ const top=id[0]; n--; if(n){ pr[0]=pr[n]; id[0]=id[n];
            let c=0; for(;;){ const l=2*c+1,r=l+1; let m=c;
              if(l<n&&pr[l]<pr[m]) m=l; if(r<n&&pr[r]<pr[m]) m=r; if(m===c) break;
              const tp=pr[m],ti=id[m]; pr[m]=pr[c]; id[m]=id[c]; pr[c]=tp; id[c]=ti; c=m; } }
          return top; } }; }

    /* ══ ⚠⚠⚠ (#R255) ONE ROUTING. THE UPSTREAM ONE. ═══════════════════════════════════════════════
       「上流から下流まですべて同じ計算・描画方法にしろ。上流のものに合わせろ。」 → confirmed as
       「計算そのものを上流に統一する」.

       #R211 unified the PALETTE and the drawing primitive and said so; the two halves still answered
       different questions with different mathematics:

         upstream (this grid)   priority flood → depressions → MFD(1.1) VOLUME routing, cascading
                                lakes; every number is cubic metres of the water actually placed
         downstream (the trace) priority flood → its own chain walk, an MFD accumulation of UNIT area
                                (`acc.fill(1)`) — a CATCHMENT-SIZE talweg, which is a different
                                quantity, and separate ad-hoc pond collection on top of it

       So the routing is one function now, and both halves call it. Nothing about the upstream answer
       changes (it is this code, moved); the downstream half stops computing drainage area and starts
       routing the same cubic metres through the same depressions, which is what the instruction asks
       for. That chain walk and its unit-accumulation sweep are gone with the question they answered
       — and (#R267) so is everything else that ran outside this rectangle.

       ⚠ It takes the surface, the dimensions, the cell size and the water GENERATED per cell, and it
       returns everything either caller needs. It knows nothing about `G`, the panel or the map — that
       is what makes it usable from a 161² DEM window as well as from the working grid. */
    function routeWater(surf,NX,NY,cellM,own){
      const N=NX*NY, A=cellM*cellM;
      const filled=new Float32Array(N);
      const parent=new Int32Array(N).fill(-1);
      const order=new Int32Array(N);
      const done=new Uint8Array(N);
      const heap=Heap(N+8);
      /* PRIORITY FLOOD — seed the whole border, then always take the lowest reached cell. The level a
         cell comes out with is the height water must reach before it can leave the grid from there;
         inside a basin that is the spill level, which is the impounded surface. */
      for(let i=0;i<NX;i++){ for(const j of [0,NY-1]){ const k=j*NX+i; if(done[k]) continue; done[k]=1; filled[k]=surf[k]; heap.push(surf[k],k); } }
      for(let j=0;j<NY;j++){ for(const i of [0,NX-1]){ const k=j*NX+i; if(done[k]) continue; done[k]=1; filled[k]=surf[k]; heap.push(surf[k],k); } }
      let cnt=0;
      const NB=[-1,1,-NX,NX,-NX-1,-NX+1,NX-1,NX+1];
      while(heap.size){ const k=heap.pop(); order[cnt++]=k;
        const ki=k%NX, kj=(k/NX)|0;
        for(let d=0;d<8;d++){ const nk=k+NB[d];
          if(nk<0||nk>=N) continue;
          const ni=nk%NX, nj=(nk/NX)|0;
          if(Math.abs(ni-ki)>1||Math.abs(nj-kj)>1) continue;      /* no wrap across the row edge */
          if(done[nk]) continue; done[nk]=1;
          /* the neighbour can never sit below the level its outlet sits at */
          filled[nk]=Math.max(surf[nk],filled[k]);
          parent[nk]=k;                                            /* …and this is its way out */
          heap.push(filled[nk],nk); } }

      /* DEPRESSIONS — connected components of "filled above the ground". Each is filled with the water
         that actually arrived, by binary search on its own elevation-sorted prefix sums.
         (#R186) MOVED AHEAD OF THE ROUTING, because the routing needs to know which cells are in a
         basin before it starts: a lake absorbs what arrives and passes on only its overflow. */
      const depId=new Int32Array(N).fill(-1);
      const deps=[];
      const stack=new Int32Array(N);
      for(let k=0;k<N;k++){
        if(depId[k]>=0||!(filled[k]>surf[k]+1e-6)) continue;
        const id=deps.length; let sp=0; stack[sp++]=k; depId[k]=id;
        const cells=[]; const spill=filled[k];
        while(sp){ const c=stack[--sp]; cells.push(c);
          const ci=c%NX, cj=(c/NX)|0;
          for(let d=0;d<8;d++){ const nk=c+NB[d]; if(nk<0||nk>=N||depId[nk]>=0) continue;
            const ni=nk%NX, nj=(nk/NX)|0; if(Math.abs(ni-ci)>1||Math.abs(nj-cj)>1) continue;
            if(filled[nk]>surf[nk]+1e-6&&Math.abs(filled[nk]-spill)<1e-6){ depId[nk]=id; stack[sp++]=nk; } } }
        cells.sort((a,b)=>surf[a]-surf[b]);
        /* ⚠ (#R186) A SINGLE CELL 40 cm DEEP IS NOT A 湛水域. Raising the grid from 256 to 384 cells
           made every one-cell dip in the DEM's own roughness qualify as a depression — caught by
           tests/sim-tools-wiring-checks.test.mjs (#R176) «flat ground has no basin», which measured a 1-cell "basin" of 993 m³ and
           0.43 m on ground that is flat. Nothing is lost by declining to register these: a cell with
           no lower neighbour still routes through the flood's own `parent` link, which is what that
           link is for. A pond is either WIDE (three cells or more) or DEEP (a metre or more). */
        if(cells.length<3&&(spill-surf[cells[0]])<1.0){ cells.forEach(c=>{ depId[c]=-1; }); continue; }
        /* capacity(level) as a prefix sum over the sorted cells */
        const lev=new Float64Array(cells.length), cum=new Float64Array(cells.length);
        let acc=0; for(let q=0;q<cells.length;q++){ lev[q]=surf[cells[q]];
          if(q>0) acc+=q*(lev[q]-lev[q-1])*A; cum[q]=acc; }
        const capacity=acc+cells.length*(spill-lev[cells.length-1])*A;
        deps.push({ id, cells, lev, cum, spill, capacity, inflow:0, level:lev[0], outlet:-1, outDir:0, over:0 });
      }
      /* Where each basin leaves from: of the cells that drain out of it, the one the routing tree
         carries the flow through. Computed before the routing so the overflow has somewhere to go. */
      const depOrder=new Int32Array(deps.length).fill(-1);      /* the q index at which each basin is settled */
      for(let k=0;k<N;k++){ const id=depId[k]; if(id<0) continue;
        const p=parent[k];
        if(p<0||depId[p]!==id){ const dp=deps[id];
          /* the outlet is the boundary cell that sits LOWEST — the one the water reaches first */
          if(dp.outlet<0||surf[k]<surf[dp.outlet]){ dp.outlet=k; dp.outDir=p>=0?p:k; } } }

      /* ══ (#R186) VOLUME ROUTING — MULTIPLE FLOW DIRECTIONS, AND LAKES THAT ACTUALLY HOLD ═════════
         「水の流れるシミュレーションを圧倒的に高精度に。」  Two changes, both of them standard hydrology
         that the single-parent version could not express:

         ① MULTIPLE FLOW DIRECTION (Freeman 1991 / Quinn 1991) instead of D8. The priority flood gives
            every cell ONE outlet, and sending all of a cell's water down that one link is the D8
            model — whose signature artefact is exactly the thing that makes a routed map look wrong:
            on an open hillside, where the real slope fans out, D8 collapses the flow into parallel
            single-cell lines because eight directions cannot represent a fan. Each cell now splits
            its water between EVERY neighbour that is lower, in proportion to (slope)^1.1 × contour
            width (0.5·Δ across a face, 0.354·Δ across a corner) — the published weighting, not a
            guess. Hillslopes disperse, valleys converge on their own because the weighting is
            super-linear in slope, and channels come out as channels.
            No cycles are possible: a share only ever moves to a strictly LOWER `filled`, and the
            priority flood pops in non-decreasing `filled`, so the reverse pop order visits every
            contributor before its receiver. Ties inside a lake surface have no lower neighbour and
            fall back to the flood's own parent link, which is what that link is for.

         ② LAKES CASCADE. The old model routed everything to the bottom and then asked each basin
            "how much passed by?", so a full reservoir upstream still delivered its entire inflow
            downstream and an EMPTY one delivered it too. Now a cell inside a basin hands its water
            to the BASIN, not to the next cell; when the last of that basin's cells has been visited
            (its cells are all at one `filled` level, and everything that drains into it is popped
            later, so at that moment its inflow is complete) the level is solved and only the
            OVERFLOW is injected at its outlet. A basin that does not fill therefore stops the water
            — which is what 「水は流れなくなる地点」 means on this grid. */
      const inflow=new Float64Array(N);       /* m³ arriving at each cell from upstream */
      const through=new Float64Array(N);
      const mainOut=new Int32Array(N).fill(-1);   /* the neighbour taking the largest share — the channel */
      const depIn=new Float64Array(deps.length);
      /* the LAST time each basin is touched in the reverse sweep = the smallest q among its cells */
      for(let q=0;q<cnt;q++){ const id=depId[order[q]]; if(id>=0&&depOrder[id]<0) depOrder[id]=q; }
      const MFD_P=1.1;
      const wBuf=new Float64Array(8), kBuf=new Int32Array(8);
      const settle=(id)=>{ const dp=deps[id]; const vin=depIn[id]; dp.inflow=vin;
        if(vin>=dp.capacity){ dp.level=dp.spill; dp.over=vin-dp.capacity; }
        else { let lo=0, hi=dp.cells.length-1;
          while(lo<hi){ const mid=(lo+hi)>>1; if(dp.cum[mid]<vin) lo=mid+1; else hi=mid; }
          const qq=lo; const below=qq>0?dp.cum[qq-1]:0; const nCells=Math.max(1,qq);
          dp.level=Math.min(dp.spill,(qq>0?dp.lev[qq-1]:dp.lev[0])+(vin-below)/(nCells*A));
          dp.over=0; }
        if(dp.over>0&&dp.outlet>=0&&dp.outDir>=0&&depId[dp.outDir]!==id) inflow[dp.outDir]+=dp.over; };
      for(let q=cnt-1;q>=0;q--){
        const k=order[q]; const v=own[k]+inflow[k]; through[k]=v;
        const myDep=depId[k];
        if(myDep>=0){ depIn[myDep]+=v; if(depOrder[myDep]===q) settle(myDep); continue; }
        if(v<=0) continue;
        const fk=filled[k], ki=k%NX, kj=(k/NX)|0;
        let m=0, tot=0, best=-1, bestW=0;
        for(let d=0;d<8;d++){ const nk=k+NB[d]; if(nk<0||nk>=N) continue;
          const ni=nk%NX, nj=(nk/NX)|0; if(Math.abs(ni-ki)>1||Math.abs(nj-kj)>1) continue;
          const dz=fk-filled[nk]; if(dz<=1e-9) continue;
          const card=(d<4);                                  /* NB = [-1,1,-NX,NX, …diagonals] */
          const dist=(card?1:Math.SQRT2)*cellM, L=(card?0.5:0.354)*cellM;
          const w=Math.pow(dz/dist,MFD_P)*L;
          if(w>0){ kBuf[m]=nk; wBuf[m]=w; tot+=w; if(w>bestW){ bestW=w; best=nk; } m++; }
        }
        if(m&&tot>0){ for(let a=0;a<m;a++) inflow[kBuf[a]]+=v*wBuf[a]/tot; mainOut[k]=best; }
        else { const p=parent[k]; if(p>=0){ inflow[p]+=v; mainOut[k]=p; } }
      }
      /* A basin with no cell in the pop order (impossible in practice) still gets a level. */
      for(let id=0;id<deps.length;id++) if(depOrder[id]<0) settle(id);

      /* the answer, per cell */
      const depth=new Float32Array(N);
      let wetCells=0, storedM3=0, maxDepth=0;
      deps.forEach(dp=>{ dp.cells.forEach(c=>{ const d=dp.level-surf[c];
        if(d>0.02){ depth[c]=d; wetCells++; storedM3+=d*A; if(d>maxDepth) maxDepth=d; } }); });
      return { surf, filled, parent, order, cnt, depId, deps, through, mainOut, depth,
               wetCells, storedM3, maxDepth, cellAreaM2:A, NX, NY, cellM };
    }

    /* ══ ⚠⚠⚠ (#R267) ONE MODEL, ONE LATTICE, ONE CLOCK — FROM THE CLICK TO WHEREVER IT STOPS ═══════
       「上流から下流まで全部同じモデル、描画にしろと言っている。」 — and #R255 was told
       「上流から下流まですべて同じ計算・描画方法にしろ。上流のものに合わせろ。」, and #R211 was told
       「上流と下流でモデルと表示方法を変えず配置地点付近のもので統一」. Three rounds answered it by making
       the two halves LOOK alike — same palette, same square-cell primitive, same friction constant —
       and left them as two halves. They were:

         · inside the rectangle — the shallow-water solver, integrated in time, drawn as a depth field
         · outside it          — a walk down the raw DEM producing a POLYLINE, sized by Manning
                                 cross-sections and labelled with ∫ds/c, drawn complete at t = 0

       MEASURED on the shipped build, with nothing but a click (`_dbgTrace`, #R264's instrument):

           from                  km      travel time    mean speed   longest straight run   its relief
           Kofu basin → sea      99.2    184.8 days     0.0062 m/s     1,120 m (48 cells)      5.9 m
           Alps → Po            362.9    566.4 days     0.0074 m/s     4,249 m (215 cells)     4.1 m
           W-Siberia            135.6    432.8 days     0.0036 m/s     2,267 m (159 cells)    14.7 m

       A river runs at 0.5–2 m/s. Both reported symptoms are properties of that second half and of
       nothing else: the straight runs are the chords of a polyline, and the travel time is a second
       clock computed by a second friction law over a geometry the first model never saw.

       THERE IS NO SECOND HALF NOW. `B` is the BASIN: G's own lattice — same cell size, same DEM
       level, same origin — extended cell by cell in whichever direction the water actually runs.
       The solver's state vector is re-laid on the larger lattice by `grow()` (nothing is
       interpolated and nothing is handed over, so mass is conserved exactly across a growth), and
       the picture is one raster of one depth field. There is no path anywhere in this file any more,
       so «a straight run that ignores the terrain» has nothing left to come from, and «when does it
       get here» is read off `tArr` — the clock the water was integrated on.

       ⚠ THE EXTENT IS BUDGETED AND A BUDGET THAT BITES SAYS SO. Beyond `basinMaxCells()` the basin
       stops growing and its rim goes back to being the outfall it already was (water leaves at
       normal depth for the local bed slope and is counted in `outM3`) — reported, never silent
       (#R185). */
    let simBed=null;      /* the bed the solver integrates on — B's lattice, G's cells */
    let B=null;           /* {NX,NY,xW,yN,dx,dy,cellM,areaM2,z,offI,offJ} — offI/offJ locate G inside B */
    let basinCapped=false, basinGrow=0, basinVoid=0, growPending=false, growFailed=0;
    const GROW_TRIGGER=10;     /* cells of clearance the drawable water may not come inside of */
    const GROW_CELLS=72;       /* …and how much lattice is added when it does */
    /* (#R668) how far the lattice may be extended is a DEVICE question — 1.6 M cells is 4.4× the
       phone's 360 k, and every cell is state the solver holds AND steps, so the wrong answer costs
       both the memory and the frame. A width cannot see the difference between a phone in landscape
       and the workstation this number was written for. */
    function basinMaxCells(){ return _phoneDev()?360000:1600000; }
    function bLng(i){ return lngOf(B.xW+(i+0.5)*B.dx); }
    function bLat(j){ return latOf(B.yN+(j+0.5)*B.dy); }
    /* the basin cell a point falls in (or null) — the same arithmetic cellOf() does for G */
    function basinCellOf(lng,lat){ if(!B) return null;
      const i=Math.floor(((mX(lng)-B.xW+1)%1)/B.dx), j=Math.floor((mY(lat)-B.yN)/B.dy);
      return (i>=0&&j>=0&&i<B.NX&&j<B.NY)?{i,j}:null; }
    function basinBBox(){ return B?[lngOf(B.xW),latOf(B.yN),lngOf(B.xW+B.NX*B.dx),latOf(B.yN+B.NY*B.dy)]:null; }
    function ensureSim(){
      if(!G||!WD()) return null;
      if(!sim||!B||!simBed||simBed.length!==B.NX*B.NY){
        B={ NX:G.NX, NY:G.NY, xW:G.xW, yN:G.yN, dx:G.dx, dy:G.dy, cellM:G.cellM,
            areaM2:G.areaM2, z:G.z, offI:0, offJ:0 };
        simBed=new Float32Array(B.NX*B.NY);
        sim=WD().create(simBed,B.NX,B.NY,B.cellM);
        simBedStamp=-1; rainFed=0; basinCapped=false; basinGrow=0; basinVoid=0; growFailed=0;
        sources.forEach(x=>{ x.m3=0; });      /* (#R275) a new state vector is a run from zero */
      }
      if(simBedStamp!==editStamp){
        /* ⚠ ONLY THE RECTANGLE IS RE-READ. A brush stroke changes the ground under water that is
           already moving, which is the point of being able to build a dam mid-flood; the basin
           beyond it is untouched ground and re-sampling it would cost a DEM sweep per stroke. */
        const surf=surface();
        for(let gj=0;gj<G.NY;gj++){ const dst=(gj+B.offJ)*B.NX+B.offI, src=gj*G.NX;
          for(let gi=0;gi<G.NX;gi++) simBed[dst+gi]=surf[src+gi]; }
        simBedStamp=editStamp;
      }
      return sim;
    }
    /* ⚠ (#R275) RAIN, AND NOTHING ELSE. The sources used to be delivered here — a running total
       re-injected whenever it grew, with `pool()` for the one-shots — and that is the branch the
       note above `srcCap` is about. Every source is fed by `feedTaps` now, per step, so this
       function has one job: rainfall is a depth over the whole rectangle and it is applied once. */
    function feedSim(){
      const S=ensureSim(); if(!S) return;
      if(rainMm>rainFed){ S.addRain(rainMm-rainFed); rainFed=rainMm; }
      else if(rainMm<rainFed) rainFed=rainMm;               /* lowered: nothing to add or take back */
    }
    /* ══ ⚠⚠ (#R265) ONE CLOCK, AND IT IS THE WATER'S ══════════════════════════════════════════════
       The first version advanced `pourSimS` by what the tick ASKED for and the model by what it could
       fit in its step budget, and the panel then printed both: MEASURED, the footer read
       「Elapsed 2.0 h」 while the details read 「Flow: Elapsed 35 min」 for the same run, because four
       ticks had hit the cap. Two clocks for one simulation is the defect this round is about, in
       miniature — the clock has to be the time the water was actually integrated for. So the model is
       advanced FIRST, and the elapsed time and the taps' delivery both follow what it returns; a
       capped tick then shows up as the clock running slower than the multiplier asks, which is true,
       and `cappedTicks` says why. */
    /* ══ ⚠⚠⚠ (#R267 追記) A TAP IS A RATE, SO IT IS DELIVERED PER STEP ══════════════════════════
       MEASURED IN PRODUCTION: a 60,000 m³/s source advanced by half an hour reported
       「max depth 21,290.1 m」 — 1.08×10⁸ m³ divided by one 71 m cell, to the metre. The volume owed
       for the whole interval was handed to `addVolume` before the integration started, i.e. as a
       PARCEL. It drains, and the flood it produces is about right, but a 21 km column of water is
       not something that ever exists, and both the picture and the readout showed it.
       `feedTaps(dt)` runs before every step of the solver instead, so what a discharge puts in is
       rate·dt — and `x.m3` (the running total the panel prints) advances by exactly the same
       amount at exactly the same time, which is what keeps the two from disagreeing again. */
    /* ⚠ (#R275) …AND IT FEEDS BOTH KINDS. `owed` is the whole difference: a continuous source owes
       for ever, a one-shot owes what is left of its `cap`, and when that reaches zero it simply
       stops — which is 「水が継続的に発生し続けるか否か」 and nothing else. */
    function feedTaps(dt){
      const S=sim; if(!S||!B||!(dt>0)) return;
      sources.forEach(sc=>{
        const left=owed(sc); if(!(left>0)) return;
        const c=basinCellOf(sc.lng,sc.lat); if(!c) return;
        const give=Math.min(left,srcRate(sc)*dt); if(!(give>0)) return;
        S.addVolume([c.j*B.NX+c.i],give);
        sc.m3=Math.max(0,+sc.m3||0)+give; });
    }
    function stepSim(sec,maxSteps){
      const S=ensureSim(); if(!S) return null;
      steady=false;
      feedSim();                                    /* the one-shot volumes and the rain, once each */
      /* the interactive tick is a frame budget; the explicit door below passes its own */
      const r=S.advance(sec,maxSteps||SIM_MAX_STEPS,arguments.length>2?arguments[2]:180,feedTaps);
      if(r.capped) simCapped++;
      pourSimS+=r.simS;
      simFrontM=frontDistanceM(); simFrontAt=S.tS;
      growSoon();                                   /* (#R267) make room before the water needs it */
      return r;
    }
    /* ══ ⚠⚠ (#R267) THE LATTICE IS EXTENDED BEFORE THE WATER GETS THERE, NOT AFTER ════════════════
       Growth needs elevation tiles, which is a network round trip, so the trigger is a CLEARANCE
       rather than contact: the moment drawable water comes within GROW_TRIGGER cells of a rim the
       basin adds GROW_CELLS on that side. At the working rectangle's own cell size that is a couple
       of kilometres of warning for eight of new ground, which a front at 1 m/s takes half an hour of
       simulated time to use up.
       ⚠ A growth in flight does not block the clock — the rim stays an outfall until the ground
       arrives, which is the honest behaviour for «we do not have that data yet» and is counted. */
    /* ══ ⚠⚠⚠ (#R271) A NEW SOURCE MUST NOT RESET THE WATER THAT IS ALREADY THERE ═══════════════
       「新しい水源を設置したら、他の関係無い場所の水までリセットされるのをやめろ。」

       The path was: click outside the working rectangle → `rebuildAround` → `build()` → a new grid
       → `resetSim()`, which drops the state vector, puts every source's delivery back to 0 and puts
       the clock back to zero. Every flood on screen restarted from t = 0 because a tap was placed
       somewhere else. #R261 fixed exactly this shape for the SCULPTED GROUND (it is resampled onto
       the new lattice now); the water was the other half and it was still being thrown away.

       The fix is not to resample the water — it is not to rebuild at all. The BASIN already extends
       past the working rectangle by design (#R267: «the basin extends this lattice rather than
       starting a second one»), and `growBasin` extends it WITHOUT touching the state: `sim.grow`
       copies the existing depths into the larger lattice. So a source dropped outside the rectangle
       grows the basin to reach it, and everything already flowing keeps flowing, at the time it is
       at.
       ⚠ THE GROWTH IS BUDGETED, and when the budget cannot cover the distance the old behaviour is
       what is left — a rebuild, which really does start again, and which now SAYS so instead of
       doing it silently. */
    function padsToReach(lng,lat){
      if(!B) return null;
      const MARGIN=GROW_TRIGGER+4;         /* land inside the rim, not on it */
      const i=((mX(lng)-B.xW+1)%1)/B.dx, j=(mY(lat)-B.yN)/B.dy;
      const padW=Math.max(0,Math.ceil(MARGIN-i)), padE=Math.max(0,Math.ceil(i-B.NX+1+MARGIN));
      const padN=Math.max(0,Math.ceil(MARGIN-j)), padS=Math.max(0,Math.ceil(j-B.NY+1+MARGIN));
      if(!(padW||padE||padN||padS)) return {padW:0,padE:0,padN:0,padS:0,fits:true};
      const nNX=B.NX+padW+padE, nNY=B.NY+padN+padS;
      return {padW,padE,padN,padS,fits:(nNX*nNY<=basinMaxCells())};
    }
    async function extendToPoint(lng,lat){
      if(!sim||!B) return false;
      const p=padsToReach(lng,lat); if(!p||!p.fits) return false;
      if(!(p.padW||p.padE||p.padN||p.padS)) return true;
      setStat(L('Extending the model to here…','モデルをここまで広げています…','Modell wird bis hierher erweitert…','Модель расширяется сюда…','Ampliando el modelo hasta aquí…'));
      growPending=true;
      try{ await growBasin(p.padW,p.padE,p.padN,p.padS); }
      catch(_){ growFailed++; }
      finally{ growPending=false; }
      setStat('');
      return !!basinCellOf(lng,lat);
    }
    function growSoon(){
      if(!sim||!B||growPending||basinCapped) return;
      const m=sim.wetMargins();
      const w=m.w<GROW_TRIGGER, e=m.e<GROW_TRIGGER, n=m.n<GROW_TRIGGER, s=m.s<GROW_TRIGGER;
      if(!(w||e||n||s)) return;
      const padW=w?GROW_CELLS:0, padE=e?GROW_CELLS:0, padN=n?GROW_CELLS:0, padS=s?GROW_CELLS:0;
      const nNX=B.NX+padW+padE, nNY=B.NY+padN+padS;
      if(nNX*nNY>basinMaxCells()){ basinCapped=true; return; }
      growPending=true;
      growBasin(padW,padE,padN,padS).catch(()=>{ growFailed++; }).then(()=>{ growPending=false; });
    }
    /* == (#R268) THE LATTICE OUTGREW THE ELEVATION CACHE, AND A CELL WITH NO BED IS A WALL ========
       「水がある直線を境に一切描画されないことが多い。」

       #R267's growth warmed a FIXED 28x28 lattice over the WHOLE new extent
       (`STEP = max(1, round(max(nNX,nNY)/28))`) and then read `demAt` for every one of the new
       cells. Two independent things break as the basin follows a river:

         - 28 samples per axis is a density in CELLS, and what has to be covered is TILES. A basin
           200 km across at z14 (2.4 km tiles) spans 83 tiles per axis and was probed at 28 - two of
           every three tiles were never requested at all.
         - the DEM cache is an LRU of 560 tiles (js/map-readout.js `_DEM_CACHE_MAX`) and nothing
           pinned these, so even a tile that WAS requested could be evicted before the bed was read.
           #R264 wrote this lesson down for the refinement windows one file over: `null` from
           `demAt` means 「not in the cache」 at least as often as it means 「no ground here」.

       Either way the cell's bed is NaN, and the solver closes every face touching a NaN bed - by
       design, and correctly (#R265). A tile that was never fetched is a RECTANGLE in Mercator, so
       the water stops dead along its edge: a straight line across a valley, with nothing drawn past
       it, exactly as reported.

       So the new ground is read one DEM-TILE BLOCK at a time - one warm point per tile, a block
       small enough to sit inside the LRU whole, read immediately while it is still cached, and one
       targeted retry for whatever still came back null. What is missing after that is counted in
       `basinVoid` and PRINTED (#R185: no silent caps); the old code counted it into the same
       variable and never showed it, which is part of why five rounds looked for this in the
       geometry.
       WARNING: NOTHING NEW IS EVER INSIDE THE WORKING RECTANGLE. G always sits at (offI, offJ)
       inside B, so a cell being added is by construction outside it - which is why this no longer
       needs `surface()` at all, and why `B` is not swapped until the whole bed is in hand (an
       `await` between the swap and `sim.grow` would leave every reader indexing the new lattice
       into the old state vector). */
    /* tiles per block. The LRU holds 560 on a desktop and 140 on a phone (js/app-body.js
       `_DEM_CACHE_MAX`), and a block has to fit inside it WHOLE with room for the readers that share
       it - the same reasoning `build()` uses for its own 420 / 110 tile budget. */
    /* ⚠ (#R668) …and «which LRU» is decided by `_imPhoneClass()`, so this block size has to be
       decided by the same device answer or it sizes a phone's block against a desktop's LRU — the
       one thing the comment above says it must not do. */
    const GROW_TILE_BUDGET=()=>(_phoneDev()?100:280);
    const GROW_MAX_MS=45000;      /* the whole extension; past it the rest is read from cache only */
    async function growBasin(padW,padE,padN,padS){
      const Bold=B, S0=sim;
      const oldNX=Bold.NX, oldNY=Bold.NY;
      const nNX=oldNX+padW+padE, nNY=oldNY+padN+padS;
      const dx=Bold.dx, dy=Bold.dy, z=Bold.z;
      const xW2=Bold.xW-padW*dx, yN2=Bold.yN-padN*dy;
      const nLng=(i)=>lngOf(xW2+(i+0.5)*dx), nLat=(j)=>latOf(yN2+(j+0.5)*dy);
      const isOld=(i,j)=>(i>=padW&&j>=padN&&i<padW+oldNX&&j<padN+oldNY);
      const nZ=new Float32Array(nNX*nNY);
      for(let j=0;j<oldNY;j++){ const src=j*oldNX, dst=(j+padN)*nNX+padW;
        for(let i=0;i<oldNX;i++) nZ[dst+i]=simBed[src+i]; }
      const tw=1/Math.pow(2,z);                                   /* one DEM tile, in mercator units */
      const ci=Math.max(1,Math.floor(tw/dx)), cj=Math.max(1,Math.floor(tw/dy));   /* cells per tile */
      const per=Math.max(1,Math.floor(Math.sqrt(GROW_TILE_BUDGET())));            /* tiles per block */
      const blkI=ci*per, blkJ=cj*per;
      const t0=(typeof performance!=='undefined'?performance.now():Date.now());
      const over=()=>((typeof performance!=='undefined'?performance.now():Date.now())-t0)>GROW_MAX_MS;
      let voids=0;
      for(let j0=0;j0<nNY;j0+=blkJ){ const j1=Math.min(nNY,j0+blkJ);
        for(let i0=0;i0<nNX;i0+=blkI){ const i1=Math.min(nNX,i0+blkI);
          let need=false;
          for(let j=j0;j<j1&&!need;j++){ for(let i=i0;i<i1;i++){ if(!isOld(i,j)){ need=true; break; } } }
          if(!need) continue;                                     /* ground the old lattice already has */
          if(!over()){
            const pts=[];
            for(let j=j0;j<j1;j+=cj) for(let i=i0;i<i1;i+=ci) pts.push([nLng(i),nLat(j)]);
            pts.push([nLng(i1-1),nLat(j1-1)]);                    /* ...and the far corner's own tile */
            try{ await warmDEMTiles(pts,z,12000,null); }catch(_){}
            if(sim!==S0||B!==Bold) return;                        /* a rebuild overtook us - drop it */
          }
          const miss=[];
          for(let j=j0;j<j1;j++){ for(let i=i0;i<i1;i++){ if(isOld(i,j)) continue;
            const k=j*nNX+i, v=demAt(nLng(i),nLat(j),z);
            if(v==null||!isFinite(v)){ nZ[k]=NaN; miss.push(k); } else nZ[k]=v; } }
          if(miss.length&&!over()){
            /* (#R264) ONE targeted retry, one point per TILE - a null is as likely to be an
               eviction as a hole, and asking again for the same ground is how the two are told apart */
            const seen=Object.create(null), again=[];
            miss.forEach(k=>{ const i=k%nNX, j=(k/nNX)|0;
              const key=Math.floor(i/ci)+'/'+Math.floor(j/cj);
              if(seen[key]) return; seen[key]=1; again.push([nLng(i),nLat(j)]); });
            try{ await warmDEMTiles(again,z,12000,null); }catch(_){}
            if(sim!==S0||B!==Bold) return;
            miss.forEach(k=>{ const v=demAt(nLng(k%nNX),nLat((k/nNX)|0),z);
              if(v==null||!isFinite(v)) voids++; else nZ[k]=v; });
          } else voids+=miss.length;
        } }
      if(sim!==S0||B!==Bold) return;
      basinVoid+=voids;
      B={ NX:nNX, NY:nNY, xW:xW2, yN:yN2, dx, dy, cellM:Bold.cellM,
          areaM2:Bold.areaM2, z, offI:Bold.offI+padW, offJ:Bold.offJ+padN };
      if(!sim.grow(nNX,nNY,padW,padN,nZ)){ B=Bold; growFailed++; return; }
      simBed=nZ; basinGrow++;
    }
    /* how far the wetted edge has reached from the nearest source — the number that says whether the
       clock and the water agree, and the one the panel prints beside the elapsed time */
    function frontDistanceM(){
      if(!sim||!B||!sources.length) return 0;
      const NX=B.NX, h=sim.h, cm=B.cellM;
      const src=sources.map(sc=>basinCellOf(sc.lng,sc.lat)).filter(Boolean).map(c=>[c.i,c.j]);
      if(!src.length) return 0;
      let best=0;
      for(let k=0;k<h.length;k++){ if(!(h[k]>0.02)) continue;
        const i=k%NX, j=(k/NX)|0;
        let d=Infinity;
        for(let a=0;a<src.length;a++){ const dd=Math.hypot(i-src[a][0],j-src[a][1]); if(dd<d) d=dd; }
        if(d>best) best=d; }
      return best*cm;
    }
    /* ⏭ — the SAME model, run until the water stops moving. #R265 copied the routing's t → ∞ field
       in here, which is a different model's answer to a different question; a resting state has to be
       a state this integration actually reached, or the button is the two-models defect with a
       shortcut. A run that hits the budget reports `capped` rather than calling a moving field
       «at rest» (#R185). */
    let settleInfo=null;
    function settleSim(){
      const S=ensureSim(); if(!S) return false;
      feedSim();
      /* ⚠ (#R275) ⏭ FEEDS THE TAPS TOO. A one-shot source now arrives over time like any other, so
         a settle that did not feed would run the ground dry — the resting state has to be the state
         of ALL the water that was placed, not of whatever had been delivered when ⏭ was pressed. */
      /* ⚠ (#R668) THE SETTLE BUDGET IS A DEVICE QUESTION, AND IT IS THE ONE THE READER FEELS. This
         runs on the main thread, so `maxMs` is how long the page cannot answer a touch: 2.5 s was
         chosen for a phone and 6 s for a machine that can afford it, and a 768 px media query gave
         the phone in landscape the 6 s — with 13× the steps to fill it. */
      const r=S.settle({ maxSteps:_phoneDev()?9000:120000,
                        maxMs:_phoneDev()?2500:6000,
                        onStep:feedTaps });
      pourSimS=S.tS; settleInfo=r; steady=!r.capped;
      simFrontM=frontDistanceM();
      solve(); try{ syncFoot(); }catch(_){}
      return true;
    }
    /* ══ ⚠⚠⚠ (#R273) 「一回きりの水源、再生できない。」 ═══════════════════════════════════════════
       ⚠⚠⚠ (#R275) THE SAME SENTENCE CAME BACK, TWICE, WITH 「ふざけるな」 ON BOTH SIDES OF IT. This
       button was correct and it had nothing to restart: a one-shot volume was a still lake placed
       by `pool()`, so `canPour()` was false the moment ↺ finished and ▶ stayed disabled. The fix is
       not here — it is that both kinds of source are now taps with a rate (see `srcCap` above), so
       ↺ is the same button for both and ▶ is live afterwards because something is owed again.
       → REPLAY puts the clock, the water and every source's delivery back to zero and starts again
       on the SAME ground with the SAME sources. ⚠ `m3` is what a source has DELIVERED so far — for
       BOTH kinds now — so it goes back to zero and the pour is re-run rather than re-injected.
       ⚠ AND IT GOES THROUGH `editDirty()`. That is the one door every mutation in this file has to
       pass (#R255 brush, #R258 addLevee, #R268 reset, #R271 addSource — four rounds of the same
       omission), because the solver, the elevation hook and the 3-D tiles all memoise on it. */
    function replay(){ if(!G) return false;
      pourStop();
      pourSimS=0;
      sources.forEach(x=>{ x.m3=0; });
      resetSim(); clearTrace();
      editDirty();
      solve();
      if(canPour()) pourStart();
      try{ syncFoot(); renderParams(); }catch(_){}
      return true; }
    function resetSim(){ sim=null; simBed=null; B=null; simBedStamp=-1; steady=false; rainFed=0; simCapped=0;
      simFrontM=0; simFrontAt=0; basinCapped=false; basinGrow=0; basinVoid=0; growFailed=0; settleInfo=null;
      course={ end:null, at:null, info:null, since:0, lastFrontM:0, checking:false };
      sources.forEach(x=>{ x.m3=0; }); }

    function solve(){
      if(!G) return null;
      const t0=(typeof performance!=='undefined'?performance.now():Date.now());
      const NX=G.NX, NY=G.NY, N=NX*NY, A=G.areaM2;
      const surf=surface();
      /* what this grid GENERATES: uniform rainfall plus every placed source, in cubic metres */
      const own=new Float64Array(N);
      const rain=(rainMm/1000)*A;
      if(rain>0) for(let k=0;k<N;k++) own[k]=rain;
      sources.forEach(sc=>{ const c=cellOf(sc.lng,sc.lat); if(c) own[c.j*NX+c.i]+=Math.max(0,sc.m3); });
      /* ⚠ (#R267) THE ROUTING IS NOT DRAWN ANY MORE, AND IT IS NOT A SECOND ANSWER TO «WHERE IS THE
         WATER». It answers a question about the GROUND — which depressions overtop, where they spill
         and how much goes over (#R176's 決壊方向) — on the rectangle the reader is editing. The water
         on screen is always the integration, everywhere. */
      const R=routeWater(surf,NX,NY,G.cellM,own);
      const breaches=R.deps.filter(d=>d.over>0&&d.outlet>=0)
        .sort((a,b)=>b.over-a.over).slice(0,12);
      const ms=(typeof performance!=='undefined'?performance.now():Date.now())-t0;
      const biggest=R.deps.slice().sort((a,b)=>b.capacity-a.capacity)[0]||null;
      const S=ensureSim(); if(S) feedSim();
      const st=S?S.stats():null;
      result={ surf:R.surf, filled:R.filled, eqDepth:R.depth, through:R.through, parent:R.parent,
        mainOut:R.mainOut, deps:R.deps, breaches,
        wetCells:st?st.wetCells:R.wetCells, storedM3:st?st.storedM3:R.storedM3,
        maxDepth:st?st.maxDepthM:R.maxDepth,
        floodKm2:(st?st.wetCells:R.wetCells)*(B?B.areaM2:A)/1e6,
        totalIn:(rainMm/1000)*A*N+sources.reduce((s,x)=>s+Math.max(0,x.m3),0),
        solveMs:Math.round(ms),
        /* (#R265) what the clock says, and (#R267) how much lattice it took to say it */
        /* ══ ⚠⚠⚠ (#R267) THE REPORTED SYMPTOM, ON EVERY SOLVE ═══════════════════════════════════
           「直線で地形を完全無視するクソ区間がある」 — six reports, four correct fixes, all four about a
           polyline. `jumps` is the same question asked of the field: water can only arrive across a
           face, so every wet cell must have a neighbour that got wet no later than it did. It must
           read 0, it is computed on every solve rather than only when someone runs a debug door
           (#R264: an instrument nobody looks at is not an instrument), and a non-zero reading is
           printed in the panel below. */
        sim:st?Object.assign(st,S.jumpCells(),{ steady, frontM:simFrontM, cappedTicks:simCapped,
          grows:basinGrow, capped:basinCapped, growing:growPending, growFailed, voids:basinVoid,
          spanKm:B?+(Math.max(B.NX,B.NY)*B.cellM/1000).toFixed(1):0,
          settle:settleInfo?{ steps:settleInfo.steps, simS:settleInfo.simS, capped:!!settleInfo.capped,
                              why:settleInfo.why||null, ms:settleInfo.ms||0 }:null }):null,
        /* diagnostics — the numbers to look at when the answer surprises you */
        depCount:R.deps.length, depId:R.depId,
        /* ⚠ (#R267) NO DEFAULT. A fallback roughness here would be a second place the number
           lives, which is the whole shape of the defect this round removed — if the solver is not
           loaded there is no model to name. */
        model:'local-inertial shallow water (Bates 2010; q-centred de Almeida 2012; Manning n='
              +(WD()&&WD().MANNING_N)+')',
        biggest:biggest?{ cells:biggest.cells.length, capacity:biggest.capacity, inflow:biggest.inflow,
          level:biggest.level, spill:biggest.spill, over:biggest.over||0 }:null };
      draw();
      courseSoon();
      return result;
    }

    /* ══ ⚠⚠⚠ (#R267) «WHERE DOES IT GO» IS SOMETHING THE WATER DOES, NOT A SECOND CALCULATION ═════
       「水は流れなくなる地点または海に到達した地点まで高精度に実データに忠実に描画すること。」 (#R186)

       That instruction is still the requirement and it is still met — by the model, now, instead of
       beside it. #R186 met it with a walk: 600 km of polyline computed the moment the water was
       placed, so the reader saw the whole course at t = 0 and a travel-time LABEL beside it. Under
       one clock the course is simply where the water has got to, and the two endings the instruction
       names are read off the field:

         · THE SEA — the wetted edge has reached ground at or below 0 m that is connected to open
           water. `seaCheck` below is what decides that, unchanged: it is a question about the DEM,
           not a second model of the water, and elevation alone cannot answer it (Death Valley is
           −86 m and is the opposite of the sea).
         · IT STOPS — the front has not advanced for a stretch of simulated time while nothing is
           being added. That is a measurement of this run, not a rule about basins.

       Everything else the walk carried — the escalation ladder for wide flats, the corridor
       refinement, the cross-section solve, the kinematic-wave arrival — is deleted rather than
       ported. Each existed to make a POLYLINE behave like water; there is no polyline. */
    let trace=null;              /* {end,at,info,km,...} — the ANSWER, derived from the field */
    let tracing=false;
    let course={ end:null, at:null, info:null, since:0, lastFrontM:0, checking:false };
    const STILL_S=1800;          /* simulated seconds of no advance that count as «it stopped» */
    let _courseT=null;
    function courseSoon(){ if(_courseT) return;
      _courseT=setTimeout(()=>{ _courseT=null; courseCheck(); },400); }
    /* the leading wet cell — furthest from the sources, which is the point the reader is asking
       about when they ask where the water went */
    function frontCell(){
      if(!sim||!B) return null;
      const NX=B.NX, h=sim.h;
      const src=sources.map(sc=>basinCellOf(sc.lng,sc.lat)).filter(Boolean).map(c=>[c.i,c.j]);
      let best=-1, bd=-1;
      for(let k=0;k<h.length;k++){ if(!(h[k]>0.02)) continue;
        const i=k%NX, j=(k/NX)|0;
        let d=0;
        if(src.length){ d=Infinity; for(let a=0;a<src.length;a++){ const dd=Math.hypot(i-src[a][0],j-src[a][1]); if(dd<d) d=dd; } }
        if(d>bd){ bd=d; best=k; } }
      if(best<0) return null;
      const i=best%NX, j=(best/NX)|0;
      return { k:best, i, j, lng:bLng(i), lat:bLat(j), bedM:simBed[best], depthM:sim.h[best],
               distM:bd*B.cellM, tS:sim.tArr[best] };
    }
    async function courseCheck(){
      if(!sim||!B||course.checking) return;
      const f=frontCell();
      if(!f){ trace=null; return; }
      /* has it stopped? — measured on this run, in simulated seconds */
      if(f.distM<=course.lastFrontM+B.cellM*0.5){ if(!course.since) course.since=sim.tS; }
      else { course.since=0; course.lastFrontM=f.distM; }
      const stalled=course.since>0&&(sim.tS-course.since)>=STILL_S&&!contSources().length;
      let end=stalled?'still':'running', info=null;
      if(f.bedM<=0){
        course.checking=true;
        try{ const v=await seaCheck(f.lng,f.lat); info=v; if(v&&v.sea) end='sea'; }
        catch(_){ } finally{ course.checking=false; }
      }
      if(end==='still'&&!info) info={ depthM:f.depthM, bedM:f.bedM };
      if(basinCapped&&end==='running') end='extent';
      const st=sim.stats();
      trace={ end, from:sources.length?[sources[0].lng,sources[0].lat]:null, to:[f.lng,f.lat],
              km:f.distM/1000, endInfo:info, tS:sim.tS, frontTS:f.tS,
              wetCells:st.wetCells, spanKm:+(Math.max(B.NX,B.NY)*B.cellM/1000).toFixed(1) };
      course.end=end; course.at=[f.lng,f.lat]; course.info=info;
      try{ report(); }catch(_){}
      try{ setVec(vecFeatures()); }catch(_){}
    }

    function demAt(lng,lat,z){ let v=demElevBilinear(lng,lat,z); if(v==null) v=demElevAt(lng,lat,null,z); return v; }
    /* a 3×3 block of DEM tiles around a point; a Mercator tile spans tileDeg of longitude and about
       tileDeg·cos(lat) of latitude, so the block is stepped accordingly */
    async function warmBlock(lng,lat,z){
      const tileDeg=360/Math.pow(2,z), dLat=tileDeg*Math.max(0.05,Math.cos(lat*D));
      const pts=[];
      for(let j=-1;j<=1;j++) for(let i=-1;i<=1;i++) pts.push([lng+i*tileDeg,Math.max(-84,Math.min(84,lat+j*dLat))]);
      await warmDEMTiles(pts,z,9000,null);
    }
    /* A local priority flood used ONLY to get out of a pit: it answers "how far would this have to
       fill before it could leave, and which way out". Same algorithm as solve(), on a small window. */
    function floodWindow(clng,clat,n,spacingM,z){
      const dLat=spacingM/110574, dLng=spacingM/(111320*Math.max(0.05,Math.cos(clat*D)));
      const N=n*n, surfW=new Float32Array(N);
      let missing=0;
      for(let j=0;j<n;j++){ const la=clat+(j-(n-1)/2)*dLat;
        for(let i=0;i<n;i++){ const lo=clng+(i-(n-1)/2)*dLng;
          const v=demAt(lo,la,z); if(v==null){ missing++; surfW[j*n+i]=NaN; } else surfW[j*n+i]=v; } }
      if(missing>N*0.4) return null;
      if(missing) fillHoles(surfW,n,n);
      const filledW=new Float32Array(N), parentW=new Int32Array(N).fill(-1), done=new Uint8Array(N);
      const heap=Heap(N+8), NB=[-1,1,-n,n,-n-1,-n+1,n-1,n+1];
      for(let i=0;i<n;i++){ for(const j of [0,n-1]){ const k=j*n+i; if(done[k]) continue; done[k]=1; filledW[k]=surfW[k]; heap.push(surfW[k],k); } }
      for(let j=0;j<n;j++){ for(const i of [0,n-1]){ const k=j*n+i; if(done[k]) continue; done[k]=1; filledW[k]=surfW[k]; heap.push(surfW[k],k); } }
      while(heap.size){ const k=heap.pop(); const ki=k%n, kj=(k/n)|0;
        for(let d=0;d<8;d++){ const nk=k+NB[d]; if(nk<0||nk>=N) continue;
          const ni=nk%n, nj=(nk/n)|0; if(Math.abs(ni-ki)>1||Math.abs(nj-kj)>1) continue;
          if(done[nk]) continue; done[nk]=1;
          filledW[nk]=Math.max(surfW[nk],filledW[k]); parentW[nk]=k; heap.push(filledW[nk],nk); } }
      const at=(lo,la)=>{ const i=Math.round((lo-clng)/dLng+(n-1)/2), j=Math.round((la-clat)/dLat+(n-1)/2);
        return (i>=0&&j>=0&&i<n&&j<n)?(j*n+i):-1; };
      const ll=(k)=>[clng+((k%n)-(n-1)/2)*dLng, clat+(((k/n)|0)-(n-1)/2)*dLat];
      return { n, N, surf:surfW, filled:filledW, parent:parentW, at, ll,
               spacingM,
               cellAreaM2:spacingM*spacingM };
    }
    /* ⚠ (#R186) IS THIS THE SEA, OR JUST BELOW SEA LEVEL?
       Measured: a trace above Death Valley reached −4.8 m after 15 km and reported 「海に到達」. It had
       reached a CLOSED BASIN that happens to be below the Pacific — and that is precisely a place
       where water STOPS, the opposite of the ending it was given. Elevation cannot separate the two.
       Connectedness can, and the question to ask is the simple one: **can this point reach open
       ground without ever rising above sea level?** The world ocean is one connected surface at 0 m,
       so from anywhere in it the answer is yes trivially. From inside Death Valley, or the Dead Sea,
       or the Qattara Depression, you have to climb over a rim that is above 0 first.

       ⚠ It is NOT the priority flood that answers this. The first attempt used one and asked how far
       the water would have to RISE to leave the window — and rejected the open Pacific, because the
       seafloor is not flat and the minimax escape from an abyssal plain climbs 3.4 m over a hill on
       the way out. The seafloor's own drainage is irrelevant: what matters is the ≤ 0 m REGION, so
       this is a flood fill on that mask and nothing more.

       The window has to be bigger than the basins it must exclude, which is why it is asked at z7
       over ~240 km rather than at the trace's own resolution: Death Valley is 200 km long and a 13 km
       window sits entirely inside it (which is how the first version passed it). Nine DEM tiles, and
       only ever on the last step of a trace. */
    async function seaCheck(lng,lat){
      const zc=7, n=161;
      try{
        await warmBlock(lng,lat,zc);
        const spacing=CIRC*Math.max(0.05,Math.cos(lat*D))/(Math.pow(2,zc)*256)*1.5;   /* ≈1.5 km */
        const dLat=spacing/110574, dLng=spacing/(111320*Math.max(0.05,Math.cos(lat*D)));
        const N=n*n, low=new Uint8Array(N); let missing=0;
        for(let j=0;j<n;j++){ const la=lat+(j-(n-1)/2)*dLat;
          for(let i=0;i<n;i++){ const lo=lng+(i-(n-1)/2)*dLng;
            const v=demAt(lo,la,zc); if(v==null){ missing++; continue; } if(v<=0) low[j*n+i]=1; } }
        if(missing>N*0.4) return { sea:true, unchecked:true, spanKm:Math.round(n*spacing/1000) };
        const c=((n-1)/2)*n+((n-1)/2);
        if(!low[c]) return { sea:false, reason:'above sea level', spanKm:Math.round(n*spacing/1000) };
        /* flood fill the ≤0 region from the centre; touching the window edge = connected to open water */
        const seen=new Uint8Array(N), st=new Int32Array(N); let sp=0, cells=0, edge=false;
        st[sp++]=c; seen[c]=1;
        while(sp){ const k=st[--sp]; cells++;
          const ki=k%n, kj=(k/n)|0;
          if(ki===0||kj===0||ki===n-1||kj===n-1) edge=true;
          for(const d of [-1,1,-n,n]){ const nk=k+d; if(nk<0||nk>=N||seen[nk]||!low[nk]) continue;
            if(Math.abs((nk%n)-ki)>1) continue;                       /* no wrap across the row edge */
            seen[nk]=1; st[sp++]=nk; } }
        /* ⚠ Edge-contact alone is not enough either. Measured, the DEAD SEA passes it: the Jordan
           rift's ≤ 0 m corridor runs off a 250 km window, so a purely topological test calls the
           lowest closed basin on Earth "the sea". The world ocean is not merely connected to the
           edge, it FILLS the neighbourhood — so the second signal is how much of the window that
           connected region covers, and the two families separate with a wide margin:
               open Pacific 100 %   ·   off Los Angeles 55 %   ·   Caspian 92 %
               Dead Sea       7 %   ·   Death Valley (above 0 at this sampling) —
           15 % sits in the gap. */
        const winKm2=(n*spacing/1000)*(n*spacing/1000);
        const km2=cells*spacing*spacing/1e6;
        return { sea:edge&&(km2>=winKm2*0.15), edge, connectedKm2:+km2.toFixed(1),
                 fraction:+(km2/winKm2).toFixed(3), spanKm:Math.round(n*spacing/1000) };
      }catch(_){ return { sea:true, unchecked:true }; }
    }

    /* ---- drawing -------------------------------------------------------------------------------- */
    /* ══ ⚠⚠⚠ (#R267) ONE RASTER, BECAUSE THERE IS ONE FIELD ═══════════════════════════════════════
       There were two images: `tw-water` (the rectangle's depth field, one pixel per solver cell) and
       `tw-flowimg` (the traced course, stamped from a polyline and its cross-sections into a canvas
       of its own, under the first one). Two canvases, two extents, two geometries, meeting at the
       rectangle's edge — the reported seam. The second one is gone. This paints the BASIN, which is
       the rectangle extended to wherever the water has actually run, out of `sim.h`, at one pixel
       per cell in exactly the same ramp.
       ⚠ THE CANVAS IS CAPPED AND THE CAP IS PRINTED. A basin that outgrows `DRAW_MAX_PX` is drawn by
       taking the deepest cell of each block rather than by quietly dropping cells: the water thins
       but never disappears, and `report()` prints the metres per pixel it ended up at, so «is this
       the resolution of the answer or of the picture» has a number instead of an argument (#R250). */
    const DRAW_MAX_PX=1400;
    let drawPxM=0, drawBlock=1;
    function draw(){
      if(!G||!result) return;
      const NX=G.NX, NY=G.NY;
      const coords=[[G.bbox[0],G.bbox[1]],[G.bbox[2],G.bbox[1]],[G.bbox[2],G.bbox[3]],[G.bbox[0],G.bbox[3]]];
      /* 1 — the sculpted difference, so an edit is visible even before any water is added */
      const lv=new Float32Array(NX*NY); stampLevees(lv);
      const cvT=document.createElement('canvas'); cvT.width=NX; cvT.height=NY;
      const ctT=cvT.getContext('2d'), imT=ctT.createImageData(NX,NY), pT=imT.data;
      let anyEdit=false;
      for(let k=0;k<NX*NY&&tintEdits;k++){ const d=sculpt[k]+lv[k]; if(Math.abs(d)<0.05) continue; anyEdit=true;
        const a=Math.min(190,40+Math.abs(d)*4), o=k*4;
        if(d>0){ pT[o]=214; pT[o+1]=132; pT[o+2]=52; }                 /* built up */
        else   { pT[o]=90;  pT[o+1]=110; pT[o+2]=140; }                /* cut away */
        pT[o+3]=a; }
      ctT.putImageData(imT,0,0);
      if(anyEdit) paintImg(IMG_TERR,LYR_TERR,cvT.toDataURL('image/png'),coords,'tw-water');
      else { try{ if(GE().layers.has(LYR_TERR)) GE().layers.remove(LYR_TERR); if(GE().layers.hasSource(IMG_TERR)) GE().layers.removeSource(IMG_TERR); }catch(_){} }

      /* 2 — the water: depth in blue, and where it is MOVING in cyan, over the whole basin */
      if(sim&&B){
        const bNX=B.NX, bNY=B.NY, h=sim.h, qx=sim.qx, qy=sim.qy;
        const blk=Math.max(1,Math.ceil(Math.max(bNX,bNY)/DRAW_MAX_PX));
        const W=Math.max(1,Math.ceil(bNX/blk)), H=Math.max(1,Math.ceil(bNY/blk));
        drawBlock=blk; drawPxM=B.cellM*blk;
        const cv=document.createElement('canvas'); cv.width=W; cv.height=H;
        const ct=cv.getContext('2d'), im=ct.createImageData(W,H), px=im.data;
        /* the flow scale is set by the fastest thing on the grid, so the picture reads the same
           whether the reader dropped a bathtub or a reservoir */
        let maxQ=0;
        for(let k=0;k<h.length;k++){ const f=Math.abs(qx[k])+Math.abs(qy[k]); if(f>maxQ) maxQ=f; }
        const thr=Math.max(1e-9,maxQ*0.004);
        for(let py=0;py<H;py++){ const j0=py*blk, j1=Math.min(bNY,j0+blk);
          for(let pxi=0;pxi<W;pxi++){ const i0=pxi*blk, i1=Math.min(bNX,i0+blk);
            let d=0, f=0;
            for(let j=j0;j<j1;j++){ const row=j*bNX;
              for(let i=i0;i<i1;i++){ const k=row+i;
                if(h[k]>d) d=h[k];
                const u=Math.abs(qx[k])+Math.abs(qy[k]); if(u>f) f=u; } }
            const o=(py*W+pxi)*4;
            if(d>0.02){ const c=waterRGBA(d);      /* (#R211) the one ramp — nothing else draws water */
              px[o]=c[0]; px[o+1]=c[1]; px[o+2]=c[2]; px[o+3]=c[3]; }
            else if(f>thr){ const s=Math.min(1,Math.log10(f/thr)/2.4);
              px[o]=Math.round(80+40*s); px[o+1]=Math.round(220-30*s); px[o+2]=255; px[o+3]=Math.round(70+150*s); } } }
        ct.putImageData(im,0,0);
        const bb=basinBBox();
        paintImg(IMG_WATER,LYR_WATER,cv.toDataURL('image/png'),
                 [[bb[0],bb[1]],[bb[2],bb[1]],[bb[2],bb[3]],[bb[0],bb[3]]]);
      }

      /* 3 — levees, the line being drawn, water sources, and the label for where the water got to.
         (#R211) The working rectangle and the per-pond pins are gone — see ensureVec. */
      setVec(vecFeatures());
      report();
    }
    /* the vector furniture, as one list — `courseCheck` refreshes the end label on its own schedule
       (it has to wait for a DEM read) and must not have to rebuild the rest of the drawing to do it */
    function vecFeatures(){
      const feats=[];
      /* (#R187) the watercourse is WATER, not a line; what stays as a marker is the label saying how
         far it has got and how it ended, which is information the picture cannot carry */
      if(trace&&trace.to) feats.push({type:'Feature',geometry:{type:'Point',coordinates:trace.to},
        properties:{kind:'end',label:traceEndLabel()}});
      levees.forEach(lv2=>feats.push({type:'Feature',geometry:{type:'LineString',coordinates:lv2.pts},properties:{kind:'levee'}}));
      if(drafting&&drafting.pts.length>1) feats.push({type:'Feature',geometry:{type:'LineString',coordinates:drafting.pts},properties:{kind:'draft'}});
      sources.forEach(s=>feats.push({type:'Feature',geometry:{type:'Point',coordinates:[s.lng,s.lat]},
        properties:{kind:'source',cont:s.cont?1:0,m3:Math.round(s.m3||0),rate:Math.round(+s.rate||0)}}));   /* (#R261) the kind travels with the point */
      /* ⚠ (#R212) NO RED ARROWS AT ALL. 「また、赤い矢印はいらない。一切不要。」 — #R211 read 「体積の赤字
         表示を消す」 as "keep the arrow, drop the number beside it"; the follow-up settles it. The spill
         points are still COMPUTED and still reported in words (how many, and how much goes over the
         largest), and the water itself already shows where it leaves — the arrow was a second, louder
         drawing of a thing the picture says. `tw-breach` therefore never receives a feature. */
      return feats;
    }
    /* (#R186) what the water has reached, in nine languages — the map label and the panel line share
       it. (#R267) 「まだ流れている」 is now one of the answers, because the clock decides all of them. */
    /* (icon-system) the label is words — it is also the MAP label (a symbol layer draws text, not pictures); the
       panel line draws the end's glyph beside it from here */
    const TRACE_END_ICON={sea:'waves',still:'stop',running:'drop'};
    function traceEndLabel(){
      if(!trace) return '';
      const km=trace.km<10?trace.km.toFixed(1):Math.round(trace.km);
      const far=' · '+km+' km';
      switch(trace.end){
        case 'sea': return L('Reaches the sea','海に到達','Erreicht das Meer','Достигает моря','Llega al mar')
          /* (#R189) the connectedness test could not run (its DEM window failed) — say so instead of
             passing a network outage off as a verified ocean */
          +((trace.endInfo&&trace.endInfo.unchecked)?(' '+L('(unverified — data missing)','（未確認・データ欠損）','(unbestätigt — Daten fehlen)','(не подтверждено — нет данных)','(sin verificar — faltan datos)')):'')
          +far;
        case 'still': return L('Flow stops here','ここで流れが止まる','Fluss endet hier','Течение здесь заканчивается','El flujo se detiene aquí')+far;
        case 'extent': return '… '+L('still flowing at the edge of the modelled area','計算領域の端でもまだ流下中','fließt noch am Rand des Modellgebiets','всё ещё течёт у края области','sigue fluyendo en el borde del área')+far;
        case 'running': return L('flowing','流下中','fließt','течёт','fluyendo')+far;
        default: return km+' km';
      }
    }
    /* ══ (#R211) ONE WATER, ONE PALETTE, ONE PRIMITIVE ═══════════════════════════════════════════
       「上流と下流でモデルと表示方法を変えず配置地点付近のもので統一」

       There were two of everything. Near the click the grid solve wrote depth-shaded CELLS into an
       ImageData with the ramp (126−96s, 200−120s, 255, α 120+110s) over 0–8 m; beyond the rectangle
       the traced course was filled as smooth bank-to-bank QUADS with a different ramp (96−46t,
       196−52t, 255−12t, α 0.72+0.2t) over 0–6 m. Same water, two colours and two textures, meeting
       at a rectangle edge — which is what the report is about.

       So the ramp is this one function, used by both, and the far field is drawn with the near
       field's primitive: a square cell per elevation sample, or per pixel where a pixel is coarser
       than a sample (you cannot draw a cell smaller than a pixel). Nothing about the MODEL changed —
       both halves were already priority-flood + slope-weighted routing — but neither is the
       appearance a second decision any more. */
    function waterRGBA(d){ const s=Math.max(0,Math.min(1,(+d||0)/8));
      return [Math.round(126-96*s), Math.round(200-120*s), 255, Math.round(120+110*s)]; }
    function fmtM3(v){ if(v>=1e9) return (v/1e9).toFixed(2)+' km³';
      if(v>=1e6) return (v/1e6).toFixed(2)+' Mm³';
      if(v>=1e3) return Math.round(v/1e3)+' '+L('k m³','千m³','Tsd. m³','тыс. м³','k m³');
      return Math.round(v)+' m³'; }

    /* ---- panel ---------------------------------------------------------------------------------- */
    function setStat(h){ const s=panel&&panel.querySelector('.tw-stat'); if(s) s.innerHTML=h; }
    /* ══ (#R211) A COMPUTATION THAT TAKES SECONDS HAS TO SAY SO WHILE IT IS TAKING THEM ═══════════
       「計算中の進捗バーを表示」
       Reading the DEM for a 60 km rectangle is ~420 tiles over the network and the downstream trace
       is up to 64 more rounds of them; both used to show one line of text that did not move, which
       is indistinguishable from a hang. `warmDEMTiles(points,z,timeoutMs,onProgress)` has always
       reported its own progress (js/elevation-profile.js uses it) — this feeds that through, and
       the trace reports its own two bounded budgets (distance and windows).
       ⚠ Determinate where a real fraction exists, indeterminate where it does not. A fake bar that
       walks to 90 % and waits is the same lie as no bar at all. */
    let progOn=false;
    function setProg(frac,label){
      progOn=(frac!=null);
      const p=panel&&panel.querySelector('.tw-prog'); if(!p) return;
      if(frac==null){ p.style.display='none'; return; }
      p.style.display='block';
      const f=(frac<0)?null:Math.max(0,Math.min(1,frac));
      const bar=p.querySelector('.tw-prog-bar'), txt=p.querySelector('.tw-prog-txt');
      if(bar){ bar.style.width=(f==null?100:Math.round(f*100))+'%'; bar.style.opacity=(f==null?'0.45':'1'); }
      if(txt) txt.textContent=(label||'')+(f==null?'':(' '+Math.round(f*100)+'%'));
    }
    /* the DETAILS half — everything below is the expert read-out the panel used to lead with */
    function setMore(h){ const s=panel&&panel.querySelector('.tw-more-body'); if(s) s.innerHTML=h; }
    function report(){ if(!result) return;
      const n=(v,d)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:d==null?0:d});
      /* ══ (#R211) THE HEADLINE IS THE ANSWER; THE NUMBERS ARE BEHIND A DISCLOSURE ════════════════
         「`湛水: 1000 千m³ …` のような専門統計は「詳細情報を表示」で隠す」
         The panel opened with a line of hydrological book-keeping — stored volume, flooded area,
         maximum depth, cell size, DEM level, solver milliseconds — before it ever said where the
         water went. What a person wants first is the sentence: it flows to here, and it does or
         does not overtop. Nothing is deleted; everything that was on top is one click away. */
      setStat(((trace&&trace.end)?('<b>'+L('Downstream','流下先','Unterlauf','Ниже по течению','Aguas abajo')+':</b> '+(TRACE_END_ICON[trace.end]?icon(TRACE_END_ICON[trace.end])+' ':'')+traceEndLabel()):
               ('<span style="opacity:0.75;">'+L('Place water to see where it goes.','水を配置すると流下先を表示します。','Wasser platzieren, um den Verlauf zu sehen.','Разместите воду, чтобы увидеть путь.','Coloque agua para ver adónde va.')+'</span>'))
        +'<br><b>'+L('Overtopping','決壊・越流','Überströmen','Перелив','Desbordamiento')+':</b> '
        +(result.breaches.length?(result.breaches.length+' '+L('spill points','箇所','Stellen','точек','puntos'))
          :L('none — everything is held','なし（すべて湛水）','keines','нет','ninguno'))
        /* (#R258) the pouring volume and the elapsed clock moved to the footer — see syncFoot() */
        );
      try{ syncFoot(); syncRes(); }catch(_){}
      setMore('<b>'+L('Ponded','湛水','Aufgestaut','Затоплено','Embalsado')+':</b> '+fmtM3(result.storedM3)
        +' · '+n(result.floodKm2,2)+' km² · '+L('max depth','最大水深','max. Tiefe','макс. глубина','prof. máx')+' '+n(result.maxDepth,1)+' m'
        /* ══ (#R267) ONE CLOCK, ONE MODEL, AND THE EXTENT IT IS RUNNING ON ═════════════════════
           There is no «at rest this becomes» line any more: it printed a DIFFERENT model's t → ∞
           field beside this one's running state, which is the pair of answers this round removed.
           ⏭ runs THIS model until the water stops moving, and says so when it could not. */
        +(result.sim?('<br><b>'+L('Flow','流れ','Strömung','Течение','Flujo')+':</b> '
            +(result.sim.steady
              ? (L('at rest','静止（定常状態）','in Ruhe','в покое','en reposo')
                 +(result.sim.settle?(' <span style="opacity:0.72;">('+L('integrated','積分','integriert','проинтегрировано','integrado')+' '+fmtDur(result.sim.settle.simS)+')</span>'):''))
              : (L('Elapsed','経過','Vergangen','Прошло','Transcurrido')+' '+fmtDur(result.sim.tS)
                 +' · '+L('front','先端','Front','фронт','frente')+' '+n(result.sim.frontM/1000,1)+' km'
                 +' · '+L('left the area','領域外へ','abgeflossen','ушло за пределы','salió del área')+' '+fmtM3(result.sim.outM3)
                 +((result.sim.outM3s>0)?(' ('+n(result.sim.outM3s)+' m³/s)'):'')
                 +' · Δt '+n(result.sim.dt,1)+' s'
                 +(result.sim.cappedTicks?(' · '+icon('warning')+' '+Number(result.sim.cappedTicks)+' '+L('ticks hit the step cap (the clock ran ahead of the water)','ティックがステップ上限に到達（時計が水より先に進みました）','Ticks am Schrittlimit','тиков упёрлись в предел шагов','ticks alcanzaron el límite de pasos')):'')
                 +((result.sim.settle&&result.sim.settle.capped)?(' · '+icon('warning')+' '+withIcons(L('still moving when the {icon:skip-forward} budget ran out','{icon:skip-forward} の計算上限に達した時点でまだ移動中','beim {icon:skip-forward}-Limit noch in Bewegung','всё ещё движется на пределе {icon:skip-forward}','aún en movimiento al agotarse el límite de {icon:skip-forward}'))):'')))
          ):'')
        +(result.breaches.length?('<br><b>'+L('Largest spill','最大の越流','Größter Überlauf','Наибольший перелив','Mayor desbordamiento')+':</b> '+fmtM3(result.breaches[0].over)):'')
        /* ══ (#R267) ONE LATTICE, ONE CELL SIZE, ONE DEM LEVEL — AND ITS SIZE ═══════════════════
           The cell, the level and the extent are ONE set of numbers for the whole answer now,
           because the answer is one field. `spanKm` is how far the lattice has grown to follow the
           water; the drawing resolution is printed beside it so «is the picture coarser than the
           model» is a number rather than an argument (#R250). */
        +'<br><span style="opacity:0.72;">'+n(G.cellM)+' m '+L('cells','セル','Zellen','ячейки','celdas')
        +' · '+(result.sim?(Number(result.sim.NX)+'×'+Number(result.sim.NY)):(Number(G.NX)+'×'+Number(G.NY)))
        +' · DEM z'+G.z+' · '+result.solveMs+' ms'
        +((result.sim&&result.sim.grows)?(' · '+L('extended','領域拡張','erweitert','расширено','ampliado')+' ×'+Number(result.sim.grows)
          +' → '+n(result.sim.spanKm,1)+' km'):'')
        +((drawBlock>1)?(' · '+L('drawn at','描画','gezeichnet mit','отрисовка','dibujado a')+' '+n(drawPxM)+' m/px'):'')
        /* (#R189) a repaired DEM hole is a guess — say how many cells are guessed, never silently */
        +(G.demMissing?(' · '+icon('warning')+' '+n(G.demMissing)+' '+L('cells interpolated (no DEM)','セルは補間（DEM欠損）','Zellen interpoliert (kein DEM)','ячеек интерполировано (нет DEM)','celdas interpoladas (sin DEM)')):'')
        +((result.sim&&result.sim.voids)?(' · '+icon('warning')+' '+n(result.sim.voids)+' '+L('cells with no DEM (closed)','セルはDEM欠損（面を閉鎖）','Zellen ohne DEM (geschlossen)','ячеек без DEM (закрыты)','celdas sin DEM (cerradas)')):'')
        +'</span>'
        /* ⚠ (#R185/#R267) EVERY CAP THAT BIT, IN WORDS. A basin that stopped growing is still
           drawing water at its rim, and a reader who is not told reads that rim as a shoreline. */
        +((result.sim&&result.sim.capped)?('<br><span style="opacity:0.85;">'+icon('warning')+' '+L('The modelled area has reached its limit — water leaving its edge is counted, not drawn.','計算領域が上限に達しました。端から出た水は集計され、描画されません。','Das Modellgebiet hat seine Grenze erreicht — abfließendes Wasser wird gezählt, nicht gezeichnet.','Область моделирования достигла предела — вода за краем учитывается, но не рисуется.','El área modelada alcanzó su límite: el agua que sale del borde se contabiliza, no se dibuja.')+'</span>'):'')
        /* ⚠ (#R267) 0 is the whole point, so it is printed only when it is not 0 — and then loudly */
        +((result.sim&&result.sim.jumps)?('<br><span style="opacity:0.85;">'+icon('warning')+' '+n(result.sim.jumps)+' '+L('cells hold water that did not flow into them','セルの水が、流れ込んだのではない経路で存在しています','Zellen mit Wasser, das nicht eingeflossen ist','ячеек с водой, которая туда не притекла','celdas con agua que no fluyó hasta allí')+'</span>'):'')
        /* (#R268) …and the cells the elevation host never answered for. They are WALLS to the
           solver (a NaN bed closes every face), so a silent count is a silent straight edge. */
        +((result.sim&&result.sim.voids)?('<br><span style="opacity:0.85;">'+icon('warning')+' '+n(result.sim.voids)+' '+L('cells have no elevation data and the water cannot enter them','セルの標高データが取得できず、水はそこへ入れません','Zellen ohne Höhendaten - dort kann kein Wasser hin','ячеек без данных высот - вода туда не идёт','celdas sin datos de elevación: el agua no puede entrar')+'</span>'):'')
        +((result.sim&&result.sim.growFailed)?('<br><span style="opacity:0.85;">'+icon('warning')+' '+Number(result.sim.growFailed)+' '+L('extensions could not read the elevation data','回、領域拡張が標高データを取得できませんでした','Erweiterungen konnten keine Höhendaten lesen','расширений не смогли прочитать данные высот','ampliaciones no pudieron leer los datos de elevación')+'</span>'):'')
        +((trace&&trace.frontTS>0)?('<br><b>'+L('Travel time','到達時間','Laufzeit','Время добегания','Tiempo de recorrido')+':</b> '
          +fmtDur(trace.frontTS)+' '+L('over','／','über','на','en')+' '+n(trace.km,1)+' km'
          +' <span style="opacity:0.72;">'+L('— when the water reached the front, on the run that drew it','——描画と同じ積分で先端に水が届いた時刻です','— gemessen an derselben Integration','— по той же интеграции, что и рисунок','— medido en la misma integración que dibuja el agua')+'</span>'):''));
    }
    function fmtDur(sec){ const s=Math.max(0,Math.round(sec));
      if(s<90) return s+' '+L('s','秒','s','с','s');
      if(s<5400) return Math.round(s/60)+' '+L('min','分','min','мин','min');
      if(s<172800) return (s/3600).toFixed(1)+' '+L('h','時間','h','ч','h');
      return (s/86400).toFixed(1)+' '+L('d','日','T','сут','d'); }

    /* ══ ⚠⚠ (#R258) THE PANEL IS THE SAME GROUPED INSET LIST THE EARTHQUAKE SIMULATOR IS ═══════════
       「UIも総じてくそ。全面改修しろ。上流のものに合わせろ。時間は下部スティックしろ。」

       What was here: one flat column of `display:flex;gap:9px` rows — four tool buttons, then
       whichever parameters that tool has, then a `<details>`, then a paragraph, then a footer with
       the rainfall box and three reset buttons. Nothing said where one subject ended and the next
       began, the number boxes were 26 px tall against a 40 px touch target everywhere else in this
       app, and 「1ストロークの高さ」 sat at the same level as 「リセット」.

       This app already decided what a simulator's panel looks like: #R237/#R240/#R242/#R244 rebuilt
       the earthquake simulator as a grouped inset list — a titled card per subject, hairlines inside
       a card and none between cards, one row per control with the label left and the value right, a
       40 px row, and a PINNED footer holding the thing you keep coming back to. That is the shape
       this panel takes now, with the same measurements (`FS`/`FS_S`/`FS_H`, 40 px rows, the
       segmented control carrying the accent on the chosen segment).

       ⚠ THE CLOCK IS IN THE FOOTER, NOT IN A TOOL. 「時間は下部スティックしろ。」 ▶/⏸, the time
       multiplier and the elapsed simulated time used to live inside the 「水源」 tool's parameter
       block — i.e. they scrolled away, and they DISAPPEARED entirely as soon as you picked up the
       brush, while the pour they control kept running (#R255 made sure of that). The pour is the
       simulation's, so its controls belong to the panel and not to a pointer mode: the footer
       carries the transport, the speed and the elapsed clock in every mode.
       ⚠ Every class name the handlers bind to is unchanged, and `.tw-foot` is still a SIBLING of
       `.tw-body` closed in the order it is opened (tests/hazard-terrain-water-checks.test.mjs (#R255) asserts its parent is the panel — the
       one unbalanced `</div>` that broke #R245's pinned footer). */
    /* ══ ⚠⚠⚠ (#R275) THIS PANEL IS A LEGEND-SIZED BOX, AND IT WAS NOT SIZED LIKE ONE ═════════
       「地形編集・水流で地形のポップアップのUI、他の凡例やポップアップに比べて内部要素のサイズが大きすぎる。」

       MEASURED on the built page, desktop, side by side with the warnings legend (the box this one
       opens next to):

           title      凡例 11 px    このパネル 13 px
           body text  凡例 10.5 px  このパネル 12 px
           a row      凡例 13–16 px このパネル 44 px
           a control  凡例 ~22 px   このパネル 30–36 px
           padding    凡例 8×10 px  このパネル 10×12 px

       #R270 and #R273 were right that this panel needed ONE row height — it had four — and picked
       44 px, the iOS grouped-list row, from the phone's rule book. On a desktop legend column that
       is nearly three times the height of every other row on screen, which is what the report is
       about: the rhythm was fixed and the SCALE was never compared with anything.

       So the scale is one declaration, and it is compared: 10.5/11 px text on 30 px rows on a
       desktop — the legends' own type size, one row height, still a real hit target. A phone keeps
       the 44 px row and the 12 px type, because there the rule book is about fingers and the
       legends are sized the same way. */
    const TW_FS=_mob()?'12px':'11px', TW_FS_S=_mob()?'11px':'10.5px', TW_FS_H=_mob()?'13px':'12px';
    const TW_ROW=_mob()?'44px':'30px';        /* one row height, whichever device it is */
    const TW_CTL=_mob()?'36px':'28px';        /* one control height: buttons, the transport, strips */
    const TW_IN=_mob()?'30px':'24px';         /* a number box inside a row */
    const TW_PAD=_mob()?'10px 12px':'8px 10px';
    const TW_GAP=_mob()?'10px':'8px';
    const TW_INSET=_mob()?12:10;              /* the column's one left edge, in px */
    function _ensureCss(){
      if(document.getElementById('tw-ios-css')) return;
      const s=document.createElement('style'); s.id='tw-ios-css';
      s.textContent=[
        /* ══ ⚠⚠⚠ (#R271) THE PANEL HAD TWO LEFT EDGES AND TWO RIGHT EDGES ═════════════════════════
           「地形編集・水流で地形のポップアップのUI、不自然な余白や、おかしい配置が多い。」(2回目)

           #R270 measured this panel and fixed two real things (the z-band it opened in, and the two
           <details> that sat outside the card column). The same sentence came back, so it was
           measured again — on the built page, desktop, every one of the four modes:

             · THE COLUMN IS TWO WIDTHS. `.tw-body` scrolls, so its scrollbar eats 10 px of its own
               content box: the cards inside it are 296 px wide, while `.tw-foot` — same padding,
               no scrollbar — lays its buttons out at 306. Every card in the panel stops ten pixels
               short of the buttons underneath it. Measured: body clientWidth 320, foot 330.
             · THE SECTION HEADINGS ARE INSET LESS THAN THE ROWS THEY LABEL. `.tw-cap` had 3 px of
               side padding against `.tw-row`'s 11: measured, caption text starts at x = 431.7 and
               row text at x = 440.3 — 8.6 px apart, in a 296 px column. That is the same defect
               #R270 fixed for the two disclosures (12 px) with the headings left out of the fix.
             · `.tw-blk` IS NOT ON THE ROW RHYTHM. #R270's note says 「44 px 1種」 and the levee mode
               measures 31.3 / 44 / 60 — the two prose blocks have 9 px of padding and no minimum,
               so an explanatory line is 12.7 px shorter than the rows it sits between.

           → One inset (11 px of text, 12 px of column) used by the heading, the row, the block and
           the note; one gap (10 px) between head, body, foot and every card; and the scrollbar's
           width is MEASURED and given to the header and the footer as well, so the column has one
           right edge whether the body scrolls or not. */
        '.tw-card{background:var(--card-bg);border:1px solid var(--glass-border,rgba(128,128,128,0.16));border-radius:11px;overflow:hidden;}',
        /* ⚠ (#R273) 12, not 11: a row sits inside a card whose 1 px border pushes its text to
           x+12, so a caption inset by 11 started ONE pixel left of every word it labels. MEASURED
           on the built panel: caption 440.0, row text 441.0. */
        '.tw-cap{font-size:'+TW_FS_S+';font-weight:600;letter-spacing:.01em;color:var(--text-main);padding:0 '+TW_INSET+'px 5px;}',
        /* ⚠⚠ (#R273) TWO CONTAINERS WERE TOUCHING. MEASURED: the tool picker (a `.tw-segwrap`,
           grey, radius 10) ended at y = 218 and the card under it started at y = 218 — zero gap,
           two different container styles, no line between them. Every other pair in this panel has
           the body's own 10 px. One rule, so a section can hold any number of boxes and they are
           always spaced the same way. */
        '#tw-panel .tw-body > div > * + *{margin-top:'+TW_GAP+';}',
        '#tw-panel .tw-tools > * + *{margin-top:'+TW_GAP+';}',
        /* …except right under a caption, which already carries the 6 px that ties a label to the
           group it labels — 6 + 10 was sixteen pixels of nothing between a word and its control */
        '#tw-panel .tw-body > div > .tw-cap + *,#tw-panel .tw-tools > .tw-cap + *{margin-top:0;}',
        /* ONE control height in the body too: a full-width segmented strip is 36 px like everything
           in the footer, and the 2x2 tool picker is two of those rows */
        '#tw-panel .tw-body > div > .tw-segwrap > .tw-seg,#tw-panel .tw-tools > .tw-segwrap > .tw-seg'
          +'{min-height:'+(_mob()?'30px':'26px')+';display:flex;align-items:center;justify-content:center;padding:0 6px;}',
        /* …and the picker takes the card's corner radius, so the panel has ONE container shape */
        '#tw-panel .tw-segwrap{border-radius:11px;}',
        /* ══ ⚠⚠ (#R270) ONE ROW HEIGHT, BECAUSE A GROUPED LIST IS A RHYTHM ═══════════════════════
           「不自然な余白…が多い。」 MEASURED in this panel, 盛る mode: the rows came out 40 / 44 / 45 /
           49 px — four different heights in one card, because `min-height:40px` plus 7 px of padding
           takes whatever the control inside happens to be (a 30 px number box, a 35 px segmented
           strip, a 16 px checkbox). #R258 wrote 「a 40 px row」 into the design note and then let the
           contents decide. The row is a fixed 44 px now (the iOS grouped-list row, and the height
           the tallest control already needed), the inline segmented strip is sized to sit inside it,
           and every row in every mode is the same height. */
        '.tw-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:'+TW_ROW+';'
          +'padding:3px '+(TW_INSET-1)+'px;font-size:'+TW_FS+';color:var(--text-main);box-sizing:border-box;}',
        /* a segmented control INSIDE a row is compact — the full-width one above a card is not */
        /* ⚠ (#R275) AN INLINE SEGMENTED STRIP IS SIZED, NOT PADDED. MEASURED: padding alone made
           the 「次に置く水源」 row 33.75 px against every other row's 30 — the same «the contents
           decide the height» the row rhythm was introduced to end (#R270). It is the number box's
           height, the way the footer's strip is the button height. */
        '.tw-val .tw-segwrap{height:'+TW_IN+';padding:2px;box-sizing:border-box;align-items:stretch;}',
        '.tw-val .tw-seg{padding:0 8px;display:flex;align-items:center;justify-content:center;}',
        '.tw-row+.tw-row,.tw-row+.tw-blk,.tw-blk+.tw-row,.tw-blk+.tw-blk{border-top:1px solid var(--glass-border,rgba(128,128,128,0.16));}',
        '.tw-blk{padding:6px '+(TW_INSET-1)+'px;min-height:'+TW_ROW+';display:flex;align-items:center;font-size:'+TW_FS+';color:var(--text-main);box-sizing:border-box;}',
        '.tw-val{margin-left:auto;display:flex;align-items:center;gap:7px;flex:0 0 auto;}',
        '.tw-num{width:76px;height:'+TW_IN+';border-radius:7px;border:1px solid var(--glass-border,rgba(128,128,128,0.22));'
          +'background:var(--input-bg);color:var(--text-main);font-size:'+TW_FS+';padding:0 7px;box-sizing:border-box;text-align:right;}',
        '.tw-segwrap{display:flex;gap:2px;background:var(--input-bg);border-radius:9px;padding:2px;}',
        '.tw-seg{flex:1;min-width:0;border:none;background:transparent;color:var(--text-main);font-size:'+TW_FS+';'
          +'font-weight:500;padding:'+(_mob()?'7px':'5px')+' 6px;border-radius:7px;cursor:pointer;line-height:1.25;white-space:nowrap;}',
        '.tw-seg.on{background:var(--primary-fill);color:#fff;font-weight:600;}',
        /* ══ ⚠⚠ (#R277) 「ツールは上部に一行でスティックしろ。」 ════════════════════════════════════
           #R275 got the sticking right (the picker is a SIBLING of the scroller, so it never scrolls
           away) and left it THREE ROWS TALL. MEASURED on the built page, desktop: `.tw-tools` came
           out 131.7 px — a 17.7 px 「ツール」 caption, the 2×2 picker at 58, and the 「着色」 checkbox
           card at 31.3 — on a 591.7 px panel, i.e. the pinned head was 28 % of the panel before a
           single per-tool control appeared. 「一行」 is the whole instruction: what is pinned is the
           SWITCH, and everything that is merely a setting scrolls with the rest.

           #R258 measured that four FULL names do not fit across 306 px, and that is still true —
           so the strip carries the hazard word alone (「堤防」, not 「堤防・ダム」) with the full name
           on `title` and, in full, as the caption of the parameter block the choice opens. Nothing
           is lost: the long name is one row lower, where it was already printed. */
        '.tw-modes{display:grid;grid-template-columns:repeat(4,1fr);}',
        '.tw-modes .tw-seg{overflow:hidden;text-overflow:ellipsis;padding-left:3px;padding-right:3px;}',
        '.tw-btn{min-height:'+TW_CTL+';padding:0 9px;border-radius:9px;border:1px solid var(--glass-border,rgba(128,128,128,0.22));'
          +'background:var(--input-bg);color:var(--text-main);font-size:'+TW_FS+';cursor:pointer;'
          +'display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;}',
        /* (#R261) 「再生ボタンは四角にしろ。」 — it was `border-radius:19px` on a 38 px box, i.e. a
           circle. A rounded SQUARE now (11 px, the same corner the segmented controls and the
           .tw-btn row in this panel already use), so the transport belongs to the panel it sits in
           instead of being the one disc in it. Same size, same accent, same states.
           ⚠ THE COMMENT THIS REPLACED SAID «a round accent button, the way the other simulator's
           player is (#R242)», AND THAT WAS NOT TRUE WHEN IT WAS WRITTEN. `.sq-play` in
           js/seismic.js is 32 px at `border-radius:9px` — already a rounded square. `.tw-play` was
           the only disc, so this change makes the two players AGREE rather than diverge. A note
           that says «matched to X» is only evidence about X if somebody looked at X. */
        '.tw-play{width:'+TW_CTL+';height:'+TW_CTL+';flex:0 0 auto;border-radius:9px;border:none;background:var(--primary-fill);'
          +'color:#fff;font-size:'+(_mob()?'15px':'13px')+';line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;}',
        '.tw-play:disabled{opacity:.42;cursor:default;}',
        '.tw-clock{font-variant-numeric:tabular-nums;font-size:'+TW_FS+';color:var(--text-main);white-space:nowrap;}',
        /* ══ ⚠⚠ (#R270) THE TWO DISCLOSURES WERE THE ONLY THINGS NOT ON THE LIST ═════════════════
           MEASURED: every card in this panel spans x 29 → 335 and its text starts at 41 (11 px of
           row padding). The two `<details>` spanned the same 29 → 335 and their summary text started
           at **29** — twelve pixels left of every other word in the panel, with no card behind it and
           no hairline between them. That is the 「不自然な余白」 a reader sees at the bottom of the
           panel: two rows that belong to no group, indented differently from everything above.
           They are cards now, with the same padding as a row, so the column has one left edge. */
        /* ⚠⚠ (#R273) …AND THEY WERE NOT ON THE ROW RHYTHM EITHER. MEASURED: every `.tw-row` is
           44 px and every `.tw-blk` is 44 px, and the two disclosures came out 37.0 and 36.5 —
           because #R270 gave them a padding instead of a row height. The summary IS a row now
           (44 px, 12 px of inset, vertically centred) and the disclosed text is what carries the
           padding, so an open note and a closed one both start where the rows do. */
        '.tw-note{background:var(--card-bg);border:1px solid var(--glass-border,rgba(128,128,128,0.16));'
          +'border-radius:12px;padding:0;box-sizing:border-box;}',
        '.tw-note > summary{cursor:pointer;font-size:'+TW_FS_S+';color:var(--text-main);list-style:revert;'
          +'min-height:'+TW_ROW+';display:flex;align-items:center;padding:0 '+TW_INSET+'px;box-sizing:border-box;}',
        '.tw-note > div{padding:0 '+TW_INSET+'px 8px;}',
        /* ⚠⚠ (#R273) ONE CONTROL HEIGHT IN THE FOOTER. MEASURED: the transport pill was 38, the
           speed strip 35 and the three reset buttons 34 — three heights on three consecutive rows
           of one pinned footer, which is the 「おかしい配置」 at the bottom of the panel. 36 for all
           of them, and the strip is sized rather than padded so it cannot drift again. */
        '#tw-panel .tw-foot .tw-segwrap{height:'+TW_CTL+';padding:2px;box-sizing:border-box;align-items:stretch;}',
        '#tw-panel .tw-foot .tw-seg{padding:0 6px;display:flex;align-items:center;justify-content:center;}',
        /* the body keeps its scrollbar's width whether or not it is scrolling, so the column does
           not jump; the width itself is measured and written onto the head and the foot by
           `_squareColumn` — as an INLINE padding, because those two already carry inline padding and
           a stylesheet rule cannot outrank it (it lost silently the first time this was tried). */
        '#tw-panel .tw-body{scrollbar-gutter:stable;}',
      ].join('\n');
      document.head.appendChild(s);
    }
    const cap=(t)=>'<div class="tw-cap">'+t+'</div>';
    const card=(inner)=>'<div class="tw-card">'+inner+'</div>';
    /* (#R277) an attribute value, escaped — the tool strip carries the full name on `title` */
    const _at=(s)=>window.IntMapSafe.html(s);
    /* kept for the few places that still write an inline control (the params block builds rows) */
    const NUM='';
    const ROW='';
    /* ══ (#R211) NO "PAN" BUTTON, AND EVERY BUTTON RELEASES ITSELF ═══════════════════════════════
       「移動ボタンを削除し各ボタンは再クリックで選択解除」
       'pan' was a tool you had to select in order to stop using a tool — i.e. the panel made the
       map's ORDINARY behaviour into a mode, and the only way back to it was to notice the button.
       It is still the internal idle state (setMode falls back to it, and the drag-pan lock keys off
       it), but it is no longer something to press: clicking the active tool turns it off. */
    /* (#R277) `[id, the word on the one-row strip, the full name]` — the strip is one row of four,
       so the word is the SHORT one and the full name travels on `title` and into the parameter
       block's own caption. `modeName()` is what everything else (the caption, Atlas, the tests)
       reads, so the two can never drift apart. */
    function modes(){ return [
      ['raise',icon('mountain')+' '+L('Raise','盛る','Anheben','Поднять','Elevar'),modeName('raise')],
      ['lower',icon('pickaxe')+' '+L('Lower','削る','Abtragen','Срезать','Rebajar'),modeName('lower')],
      ['levee',icon('wall')+' '+L('Levee','堤防','Deich','Дамба','Dique'),modeName('levee')],
      ['source',icon('drop')+' '+L('Water','水','Wasser','Вода','Agua'),modeName('source')]]; }
    function modeName(m){ return m==='raise'?L('Raise','盛る','Anheben','Поднять','Elevar')
      :m==='lower'?L('Lower','削る','Abtragen','Срезать','Rebajar')
      :m==='levee'?L('Levee / dam','堤防・ダム','Deich / Damm','Дамба','Dique / presa')
      :m==='source'?L('Water source','水源','Wasserquelle','Источник воды','Fuente de agua'):''; }
    /* (#R284) 「「ここに水」ネーミングがダサすぎる」 — the tool places a SOURCE and the water runs
       from it, so the name is the thing rather than a stage direction. The one-row strip still
       says the short word; `modeName()` is the full name every caption, every Atlas answer and
       every test reads, so the two can never drift apart. */
    /* 「盛る・削るはペン太さ3段階」 — three named widths instead of a metre box nobody can picture.
       The metres are still what the brush uses (and setBrush() still takes any radius), so Atlas and
       the tests are unaffected; this is the human end of the same number. */
    const PEN=[[150,L('Fine','細','Fein','Тонкая','Fina')],[400,L('Medium','中','Mittel','Средняя','Media')],[1200,L('Broad','太','Breit','Широкая','Ancha')]];
    function render(){ if(!panel) return;
      _ensureCss();
      panel.innerHTML='<div class="tw-head" style="display:flex;align-items:center;gap:8px;padding:'+TW_PAD+';background:var(--input-bg);cursor:move;">'
        +'<span style="flex:1;font-size:'+TW_FS_H+(';font-weight:700;color:var(--text-main);">'+icon('mountain')+icon('drop')+' ')+L('Terrain &amp; water','地形編集・水流','Gelände &amp; Wasser','Рельеф и вода','Terreno y agua')+'</span>'
        +'<button aria-label="'+IntMapLang.t(HOST.lang,'Close','閉じる','Schließen','Закрыть','Cerrar')+'" class="tw-close" style="border:none;background:transparent;color:var(--text-muted);font-size:15px;cursor:pointer;line-height:1;">×</button></div>'
        /* ══ ⚠⚠ (#R275) 「ツールは上部にスティックしろ。」 ═══════════════════════════════════════════
           The tool picker was the first thing INSIDE the scroller, so choosing 🧱 堤防・ダム, scrolling
           down to its settings and then wanting ⛏ 削る meant scrolling back up to find the switch —
           and the switch is the one control every other control in the panel depends on.
           It is a SIBLING of `.tw-body` now, exactly as `.tw-foot` is: the same construction #R245
           had to learn is about DOM parentage rather than CSS (`position:sticky` inside the scroller
           is a no-op). Head · tools · body · foot, in that order, closed in the order they open. */
        +'<div class="tw-tools" style="flex:0 0 auto;padding:'+TW_PAD+';border-bottom:1px solid var(--glass-border,rgba(128,128,128,0.25));background:var(--card-bg,#1c1c1e);">'
        +'<div class="tw-segwrap tw-modes">'+modes().map(m=>'<button class="tw-seg tw-m" data-m="'+m[0]+'" title="'+_at(m[2])+'">'+m[1]+'</button>').join('')+'</div>'
        +'</div>'
        /* ══ ⚠ (#R255) THE SHARED HALF IS PINNED TO THE BOTTOM ══════════════════════════════════════
           「下部スティックしろ。」 → 「共通部分や、時刻など。」 The panel was one column that simply grew:
           choosing the brush adds five rows of pen settings, choosing 「水源」 adds the pour
           controls, and the things that are the same in EVERY mode — the rainfall, 元に戻す / 地形を
           リセット / リセット, the progress bar, and the status line that carries the elapsed simulated
           clock — were pushed further down each time, off the bottom of a tall panel.
           So the panel is now a SCROLLING body and a STICKY FOOTER: the per-mode parameters scroll,
           the shared controls and the clock never move.
           ⚠ (#R245) THE DOM PARENTAGE IS THE THING TO GET RIGHT, NOT THE CSS. That round's pinned
           footer failed on ONE unbalanced `</div>` — `innerHTML` accepts it silently and the browser
           re-parents the footer inside the scroller, where `position:sticky` is a no-op. Body and
           footer are siblings here, closed in the order they are opened, and tests/hazard-terrain-water-checks.test.mjs (#R255) asserts that
           `.tw-foot`'s parent is the panel itself. */
        +'<div class="tw-body" style="padding:'+TW_PAD+';display:flex;flex-direction:column;gap:'+TW_GAP+';flex:1 1 auto;min-height:0;overflow-y:auto;">'
        /* ① whatever the pinned tool above is set by */
        +'<div class="tw-params"></div>'
        /* ③ (#R273) how finely the whole answer is computed — 「解像度が低すぎる」 */
        +'<div>'+cap(L('Simulation','シミュレーション','Modellrechnung','Расчёт','Simulación'))
          +'<div class="tw-segwrap tw-resw">'+resList().map((n,i)=>'<button class="tw-seg tw-res" data-r="'+Number(n)+'">'
            +[L('Standard','標準','Normal','Стандарт','Estándar'),L('High','高','Hoch','Высокое','Alta'),
              L('Very high','最高','Sehr hoch','Очень высокое','Muy alta'),L('Ultra','超高','Maximal','Ультра','Máxima')][i]
            +'</button>').join('')+'</div>'
          +card('<div class="tw-blk tw-resnote" style="font-size:'+TW_FS_S+';color:var(--text-muted);"></div>')
        +'</div>'
        /* ③b (#R277) …and how the ground you shaped is DRAWN. This was pinned next to the tool
           picker until this round, which is what made 「ツール」 three rows tall: it is a display
           preference, not the switch every other control depends on, so it scrolls with the rest. */
        +'<div>'+cap(L('Display','表示','Anzeige','Отображение','Visualización'))
          +card('<label class="tw-row" style="cursor:pointer;">'+L('Tint raised / lowered ground','盛った所・削った所に着色','Angehobenes / abgetragenes Gelände einfärben','Подсвечивать поднятое / срезанное','Colorear lo elevado / rebajado')
            +'<span class="tw-val"><input class="tw-tint" type="checkbox"'+(tintEdits?' checked':'')+' style="accent-color:var(--primary-color);width:15px;height:15px;"></span></label>')
        +'</div>'
        /* ④ the one condition that applies to the whole rectangle whichever tool is out */
        +'<div>'+cap(L('Weather','気象','Wetter','Погода','Meteorología'))
          +card('<label class="tw-row">'+L('Rainfall','降水量','Niederschlag','Осадки','Lluvia')
            /* ⚠ (#R237) ONE `class` attribute per tag — a second one is silently discarded */
            +'<span class="tw-val"><input class="tw-num tw-rain" type="number" min="0" max="2000" step="10" value="'+Number(rainMm)+'"><span style="opacity:.7;">mm</span></span></label>')
        +'</div>'
        /* ④ (#R211) 「専門統計は「詳細情報を表示」で隠す」 — <details> so the browser owns the state */
        +'<details class="tw-more tw-note" style="font-size:'+TW_FS_S+';color:var(--text-main);line-height:1.55;">'
          +'<summary>'+L('Show details','詳細情報を表示','Details anzeigen','Подробнее','Ver detalles')+'</summary>'
          +'<div class="tw-more-body" style="margin-top:5px;"></div></details>'
        /* ⑤ what the model is and is not — folded, like every other long note (#R258) */
        +'<details class="tw-note" style="line-height:1.5;">'
          +'<summary>'+L('About this model','このモデルについて','Über dieses Modell','Об этой модели','Sobre este modelo')+'</summary>'
          +'<div style="font-size:9.5px;color:var(--text-muted);line-height:1.5;margin-top:4px;">'
          +withIcons(L('Real terrarium elevation, sculpted by you. The water is integrated in time by the 2-D shallow-water equations in their local inertial form (Bates 2010, q-centred after de Almeida 2012) with Manning friction at n = 0.035, so a flood wave takes the time a flood wave takes. The same model runs the whole course: the lattice is extended in whichever direction the water goes, at the same cell size, so there is no second calculation and no second drawing downstream. {icon:skip-forward} runs this model on until the water stops moving.',
             '実際の標高データを編集しています。水は2次元浅水方程式（局所慣性形：Bates 2010／q中心化 de Almeida 2012、マニング粗度 n = 0.035）で時間積分しており、洪水波は実際にかかる時間をかけて進みます。上流から下流まで同じモデルです——水が進んだ方向へ同じセル寸法の格子を継ぎ足していくので、下流に別の計算も別の描画もありません。{icon:skip-forward} は同じモデルを水が動かなくなるまで進めます。',
             'Echte Höhendaten. Das Wasser wird zeitlich integriert — 2-D-Flachwassergleichungen in lokal-inertialer Form (Bates 2010, q-zentriert nach de Almeida 2012) mit Manning-Reibung n = 0,035; eine Flutwelle braucht die Zeit, die sie braucht. Dasselbe Modell gilt für den gesamten Lauf: das Gitter wächst in Fließrichtung mit derselben Zellgröße. {icon:skip-forward} rechnet weiter, bis das Wasser zur Ruhe kommt.',
             'Реальные высоты. Вода интегрируется по времени: двумерные уравнения мелкой воды в локально-инерционной форме (Bates 2010, q-центрированная схема de Almeida 2012), трение Маннинга n = 0,035 — паводковая волна идёт столько, сколько идёт. Одна и та же модель работает на всём пути: сетка достраивается туда, куда идёт вода, с тем же размером ячейки. {icon:skip-forward} считает дальше, пока вода не остановится.',
             'Elevación real. El agua se integra en el tiempo con las ecuaciones de aguas someras en forma inercial local (Bates 2010, esquema centrado en q de de Almeida 2012) y fricción de Manning n = 0,035: una onda de crecida tarda lo que tarda. El mismo modelo cubre todo el recorrido: la malla se extiende hacia donde va el agua, con el mismo tamaño de celda. {icon:skip-forward} sigue integrando hasta que el agua se detiene.'))
          +'</div></details>'
        +'</div>'
        +'<div class="tw-foot" style="flex:0 0 auto;position:sticky;bottom:0;padding:'+TW_PAD+';padding-bottom:calc('+TW_GAP+' + var(--safe-bottom));display:flex;flex-direction:column;gap:'+TW_GAP+';background:var(--card-bg,#1c1c1e);border-top:1px solid var(--glass-border,rgba(128,128,128,0.25));">'
        /* ══ (#R258) 「時間は下部スティックしろ。」 — the transport, the multiplier and the clock ═══════ */
        +'<div style="display:flex;align-items:center;gap:8px;">'
          +'<button class="tw-play tw-pp" aria-label="'+L('Pour','注水','Zulauf','Наполнение','Verter')+('">'+icon('play')+'</button>')
          /* (#R273) 「一回きりの水源、再生できない。」 — the same ground, the same sources, from t = 0 */
          +'<button class="tw-play tw-replay" style="background:var(--input-bg);color:var(--text-main);" aria-label="'
            +L('Replay from the start','最初から再生','Von vorn abspielen','Проиграть сначала','Reproducir desde el inicio')+'">↺</button>'
          +'<div class="tw-segwrap" style="flex:1 1 auto;">'+[1,10,60,600].map(s=>'<button class="tw-seg tw-ts" data-s="'+s+'">'+(s>=60?(s/60)+'m':s+'s')+'</button>').join('')+'</div>'
          /* (#R265) …and the way to the END of the run, for a reader who wants the resting answer
             rather than the journey — it is the routing this file has always computed. */
          +'<button class="tw-play tw-settle" aria-label="'+L('Run on until the water stops moving','水が動かなくなるまで進める','Bis zur Ruhe weiterrechnen','Считать, пока вода не остановится','Integrar hasta que el agua se detenga')+('">'+icon('skip-forward')+'</button>')
        +'</div>'
        +'<div class="tw-clock" style="display:flex;justify-content:space-between;gap:8px;"><span class="tw-elapsed"></span><span class="tw-vol" style="opacity:.72;"></span></div>'
        +'<div style="display:flex;gap:5px;flex-wrap:wrap;">'
          +'<button class="tw-btn tw-undo" style="flex:1 1 46%;">↩ '+L('Undo','元に戻す','Rückgängig','Отменить','Deshacer')+'</button>'
          /* (#R211) 「配置した水は残して地形だけ戻す「地形をリセット」を追加」 */
          +'<button class="tw-btn tw-resetT" style="flex:1 1 46%;">'+icon('mountain')+' '+L('Reset terrain','地形をリセット','Gelände zurücksetzen','Сбросить рельеф','Reiniciar terreno')+'</button>'
          /* (#R211) 「全消去→リセットに改名」 — 全消去 read as "delete everything on the map" */
          +'<button class="tw-btn tw-reset" style="flex:1 1 100%;">'+icon('close')+' '+L('Reset','リセット','Zurücksetzen','Сброс','Reiniciar')+'</button>'
        +'</div>'
        /* (#R211) the progress bar — hidden until something is actually computing */
        +'<div class="tw-prog" style="display:none;">'
          +'<div style="height:4px;border-radius:3px;background:var(--input-bg);overflow:hidden;">'
            +'<div class="tw-prog-bar" style="height:100%;width:0%;background:var(--prog-grad);transition:width .18s linear;"></div></div>'   /* (#R212) the accent, like every other bar */
          +'<div class="tw-prog-txt" style="font-size:10px;color:var(--text-muted);margin-top:3px;"></div>'
        +'</div>'
        +'<div class="tw-stat" style="font-size:'+TW_FS_S+';color:var(--text-main);min-height:16px;line-height:1.55;"></div>'
        +'</div>';
      panel.querySelector('.tw-close').onclick=()=>close();
      panel.querySelectorAll('.tw-m').forEach(b=>b.onclick=()=>{ setMode(b.getAttribute('data-m')); });
      { const t=panel.querySelector('.tw-tint'); if(t) t.onchange=()=>setTint(t.checked); }
      panel.querySelector('.tw-rain').onchange=e=>{ pushUndo(); rainMm=Math.max(0,+e.target.value||0); solve(); };
      /* (#R258) the clock belongs to the simulation, so its controls are wired from here and stay
         live in every tool — including when no tool at all is selected. */
      panel.querySelectorAll('.tw-ts').forEach(b=>b.onclick=()=>{ timeScale=+b.getAttribute('data-s'); syncFoot(); });
      /* ⚠ (#R261) …AND IT NO LONGER REWRITES THE TOOL'S MODE. `pourMode='cont'` here meant pressing ▶
         silently switched 「1回きり」 to 「継続」, so the next click placed a tap when the reader had
         asked for a bucket. ▶ runs the taps that exist; it does not decide what a tap is. */
      panel.querySelector('.tw-pp').onclick=()=>{ if(pourT) pourStop(); else pourStart(); syncFoot(); renderParams(); };
      { const rb=panel.querySelector('.tw-replay'); if(rb) rb.onclick=()=>{ replay(); }; }
      panel.querySelectorAll('.tw-res').forEach(b=>b.onclick=()=>{
        const v=+b.getAttribute('data-r'); if(!(v>0)||v===simRes) return;
        simRes=v; try{ localStorage.setItem('im.twRes',String(v)); }catch(_){}
        syncRes();
        /* the SAME rectangle at the new cell size — `keep` is why the working area does not jump */
        Promise.resolve(build({keep:true})).then(ok=>{ if(ok){ solve(); syncRes(); } }); });
      /* (#R265) ⏭ — stop the clock and show the t → ∞ answer */
      panel.querySelector('.tw-settle').onclick=()=>{ pourStop(); settleSim(); renderParams(); };
      panel.querySelector('.tw-undo').onclick=()=>undo();
      /* (#R211) 「配置した水は残して地形だけ戻す」 — the sculpt and the levees go, the water stays put
         and is re-solved on the ORIGINAL ground, which is the comparison the button exists for. */
      panel.querySelector('.tw-resetT').onclick=()=>{ resetTerrainNow(); };
      panel.querySelector('.tw-reset').onclick=()=>{ if(!G) return; pourStop(); sculpt=new Float32Array(G.NX*G.NY); levees=[]; sources=[]; rainMm=0; pourSimS=0; resetSim(); editDirty(); clearTrace();
        const r=panel.querySelector('.tw-rain'); if(r) r.value=0; undoStack=[]; solve(); terrainSoon(); };
      try{ makeDraggable(panel,panel.querySelector('.tw-head')); }catch(_){}
      try{ _squareColumn(); }catch(_){}
      /* (#R270) once the reader has moved it, it stays where they put it */
      try{ const h=panel.querySelector('.tw-head'); if(h&&!h._twMoveWired){ h._twMoveWired=1;
        h.addEventListener('pointerdown',()=>{ panel._twMoved=true; },true); } }catch(_){}
      syncMode(); renderParams(); syncFoot(); syncRes();
      if(result) report();
    }
    /* the chosen step and what it BUYS — the cell size and the grid, so 「解像度」 is a number the
       reader can check rather than a word (#R250's rule: say what the drawing resolution is) */
    function syncRes(){ if(!panel) return;
      panel.querySelectorAll('.tw-res').forEach(b=>b.classList.toggle('on',+b.getAttribute('data-r')===simRes));
      const n=panel.querySelector('.tw-resnote'); if(!n) return;
      const cells=G?(G.NX*G.NY):0;
      n.textContent=G
        ? (Math.round(G.cellM)+' m '+L('cells','セル','Zellen','ячейки','celdas')+' · '+G.NX+'×'+G.NY
           +' = '+cells.toLocaleString()+' '+L('cells','セル','Zellen','ячеек','celdas'))
        : L('Pick a tool and the grid is built for the current view.','ツールを選ぶと現在の表示範囲に格子を作ります。','Werkzeug wählen — das Gitter wird für die aktuelle Ansicht gebaut.','Выберите инструмент — сетка построится для текущего вида.','Elija una herramienta y se construirá la malla de la vista actual.'); }
    function syncMode(){ if(!panel) return; panel.querySelectorAll('.tw-m').forEach(b=>{
      b.classList.toggle('on',b.getAttribute('data-m')===mode); }); }
    /* ══ (#R258) THE FOOTER IS THE SIMULATION'S CLOCK ═══════════════════════════════════════════════
       Repainted without rebuilding the panel, so it can be called from the pour's own interval. The
       transport is disabled — visibly, not silently — until there is water to pour into. */
    function syncFoot(){ if(!panel) return;
      const pp=panel.querySelector('.tw-pp'); if(!pp) return;
      pp.replaceChildren(iconNode(pourT?'pause':'play'));
      /* (#R261) ▶ pours the CONTINUOUS sources. With only one-shot volumes on the map there is
         nothing running to start, and the disabled title says which of the two cases it is. */
      /* ⚠ (#R265) ▶ IS LIVE WHENEVER THERE IS SOMETHING TO ADVANCE. With a steady-state solver a
         placed volume had nothing to do, so this was disabled unless a tap existed; now a bucket
         tipped out is a body of water that runs, and pressing ▶ is how you watch it. */
      const nc=contSources().length, mv=simMoving();
      pp.disabled=!(nc||mv);
      pp.title=(nc||mv)
        ? (pourT?L('Pause','一時停止','Pause','Пауза','Pausa'):L('Pour','注水開始','Zulauf starten','Начать','Verter'))
        : (sources.length
            ? L('The water has come to rest — press ↺ to run it again, or place more','水は静止しました。↺ でもう一度再生するか、さらに配置してください','Das Wasser ruht — ↺ spielt denselben Lauf erneut ab','Вода успокоилась — ↺ повторит тот же запуск','El agua se ha detenido — ↺ repite la misma simulación')
            : L('Place water on the map first','先に地図へ水を配置してください','Zuerst Wasser platzieren','Сначала разместите воду','Coloque agua primero'));
      const sb=panel.querySelector('.tw-settle');
      if(sb){ sb.disabled=!sources.length&&!rainMm; sb.classList.toggle('on',!!steady); }
      panel.querySelectorAll('.tw-ts').forEach(b=>b.classList.toggle('on',+b.getAttribute('data-s')===timeScale));
      const el=panel.querySelector('.tw-elapsed');
      /* (#R265) the elapsed clock now has something to be elapsed AGAINST: how far the wetted edge
         has travelled from the source, and the mean speed that implies. That pair is the whole
         report — a front that is 12 km out after 40 simulated seconds is the defect, visibly. */
      if(el){
        const front=(simFrontM>0&&!steady)
          ? (' · '+L('front','先端','Front','фронт','frente')+' '+(simFrontM>=1000?((simFrontM/1000).toFixed(1)+' km'):(Math.round(simFrontM)+' m'))
             +((pourSimS>0)?(' @ '+(simFrontM/pourSimS).toFixed(2)+' m/s'):''))
          : '';
        el.innerHTML=steady
          /* (#R267) …and this is a state the integration REACHED, not another model's answer copied
             in, so it carries the clock it took to get there. */
          ? (L('At rest','静止','In Ruhe','В покое','En reposo')+' · '+fmtDur(pourSimS))
          : (L('Elapsed','経過時間','Vergangen','Прошло','Transcurrido')+' '+fmtDur(pourSimS)+' ('+timeScale+'×)'+front);
      }
      const vo=panel.querySelector('.tw-vol');
      if(vo) vo.textContent=sources.length?fmtM3(pourTotal()):''; }
    /* (#R261) one line of plain language for what is on the map right now, used by the 「水源」
       tool's panel — «2 継続 · 1 1回きり» is the distinction the report asked to be able to see. */
    function sourceSummary(){ const c=contSources().length, o2=sources.length-c;
      if(!sources.length) return '';
      const parts=[];
      if(c) parts.push(c+' '+L('continuous','継続','dauernd','непрерывных','continuas'));
      if(o2) parts.push(o2+' '+L('one shot','1回きり','einmalig','разовых','de una vez'));
      return parts.join(' · '); }
    /* ══ ⚠⚠ (#R277) THE SENTENCE THAT TELLS THE TWO NUMBERS APART ═════════════════════════
       「何が何かわからない。」 Two boxes with different units are only unambiguous if the panel says what
       they do TOGETHER. A one-shot tap has a bottom, so the total divided by the speed IS how long
       it runs — the panel prints that division rather than leaving the reader to do it. A continuous
       tap has no bottom, and the note says exactly that instead of a duration.
       ⚠ The number is SIMULATED time (the clock in the footer), never wall clock. */
    function _dur(sec){ const n=(v,d)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:d==null?0:d});
      if(!(sec>0)) return '';
      if(sec<90) return n(sec,sec<10?1:0)+' '+L('s','秒','s','с','s');
      if(sec<5400) return n(sec/60,sec<600?1:0)+' '+L('min','分','min','мин','min');
      if(sec<172800) return n(sec/3600,1)+' '+L('h','時間','h','ч','h');
      return n(sec/86400,1)+' '+L('d','日','d','сут','d'); }
    function pourNote(){ const n=(v)=>Number(v).toLocaleString(undefined,{maximumFractionDigits:0});
      if(pourMode!=='once')
        return L('It keeps pouring at that rate until you stop it — there is no total.',
                 '止めるまでその速さで出し続けます（合計に上限はありません）。',
                 'Sie läuft mit dieser Rate weiter, bis Sie sie stoppen — es gibt keine Gesamtmenge.',
                 'Подача идёт с этой скоростью, пока вы не остановите — общего объёма нет.',
                 'Sigue vertiendo a esa velocidad hasta que la detenga — no hay total.');
      const sec=Math.max(0,srcM3)/Math.max(1,pourRate);
      /* ⚠ (#R277) THE KEY HAS TO BE A STATIC STRING. `L('One click pours '+n(srcM3)+…)` builds its
         own English argument, and the inline tables for the languages past the five positional ones
         are keyed BY that English string — so a computed key can never be found and fr / ko / 中文
         would silently read English. The template is fixed and the numbers are substituted after. */
      return L('One click pours {v} m³ in all, at {r} m³/s — about {t} of simulated time, then it stops.',
               '1クリックで合計 {v} m³ を、毎秒 {r} m³ の速さで出します（シミュレーション時間で約 {t}）。出し切ったら止まります。',
               'Ein Klick gibt insgesamt {v} m³ mit {r} m³/s ab — rund {t} Modellzeit, dann endet er.',
               'Один клик — всего {v} m³ со скоростью {r} m³/s: около {t} модельного времени, затем остановка.',
               'Un clic vierte {v} m³ en total, a {r} m³/s — unos {t} de tiempo simulado, y se detiene.')
        .split('{v}').join(n(srcM3)).split('{r}').join(n(pourRate)).split('{t}').join(_dur(sec)); }
    function syncPourNote(){ try{ const e=panel&&panel.querySelector('.tw-pnote'); if(e) e.innerHTML=pourNote(); }catch(_){} }
    function renderParams(){ if(!panel) return; const p=panel.querySelector('.tw-params'); if(!p) return;
      if(mode==='raise'||mode==='lower'){
        /* (#R211) three named pen widths, and the height/depth box labelled for what this tool does
           to the ground (盛る → 高さ, 削る → 深さ) rather than one word for both. */
        p.innerHTML=cap(modeName(mode))
          +card('<div class="tw-row">'+L('Pen width','ペンの太さ','Pinselbreite','Ширина пера','Grosor')
            +'<span class="tw-val" style="flex:1 1 auto;max-width:180px;"><span class="tw-segwrap tw-pen" style="flex:1 1 auto;">'
              +PEN.map(([m2,lb])=>'<button class="tw-seg tw-pw" data-m="'+m2+'">'+lb+'</button>').join('')+'</span></span></div>'
          +'<label class="tw-row">'+(mode==='raise'
              ?L('Height per stroke','1ストロークの高さ','Höhe je Strich','Высота за мазок','Altura por trazo')
              :L('Depth per stroke','1ストロークの深さ','Tiefe je Strich','Глубина за мазок','Profundidad por trazo'))
            +'<span class="tw-val"><input class="tw-num tw-bs" type="number" min="1" max="500" step="5" value="'+brushStrength+'"><span style="opacity:.7;">m</span></span></label>'
          +'<div class="tw-row" style="color:var(--text-muted);">'+L('Radius','半径','Radius','Радиус','Radio')
            +'<span class="tw-val">'+Math.round(brushM)+' m</span></div>');
        p.querySelectorAll('.tw-pw').forEach(b=>{ const v=+b.getAttribute('data-m');
          b.classList.toggle('on',Math.abs(brushM-v)<1e-6);
          b.onclick=()=>{ brushM=v; renderParams(); }; });
        p.querySelector('.tw-bs').onchange=e=>brushStrength=Math.max(1,+e.target.value||20);
      } else if(mode==='levee'){
        /* (#R258) …and it says when the grid cannot carry the width that was typed (see stampLevees) */
        const thin=(leveeWidth/2/((G&&G.cellM)||1))<1.5;
        p.innerHTML=cap(modeName(mode))
          +card('<div class="tw-blk" style="color:var(--text-muted);font-size:'+TW_FS_S+';">'+L('Click along the line, double-click to finish.','線に沿ってクリック、ダブルクリックで確定。','Entlang der Linie klicken, Doppelklick beendet.','Кликайте по линии, двойной клик — конец.','Haga clic a lo largo; doble clic para terminar.')+'</div>'
          +'<label class="tw-row">'+L('Crest above ground','天端高（地上）','Kronenhöhe','Высота гребня','Coronación')
            +'<span class="tw-val"><input class="tw-num tw-lc" type="number" min="1" max="300" step="1" value="'+leveeCrest+'"><span style="opacity:.7;">m</span></span></label>'
          +'<label class="tw-row">'+L('Width','幅','Breite','Ширина','Ancho')
            +'<span class="tw-val"><input class="tw-num tw-lw" type="number" min="10" max="2000" step="10" value="'+leveeWidth+'"><span style="opacity:.7;">m</span></span></label>'
          +((G&&thin)?('<div class="tw-blk" style="color:var(--text-muted);font-size:'+TW_FS_S+(';">'+icon('warning')+' ')
              +L('Thinner than the solver grid ('+Math.round(G.cellM)+' m cells) — it is built '+Math.round(G.cellM*3)+' m wide so the water cannot pass between the cells.',
                 '解像度（'+Math.round(G.cellM)+' m セル）より細いため、セルの隙間を水が抜けないよう幅 '+Math.round(G.cellM*3)+' m で構築します。',
                 'Dünner als das Rechengitter ('+Math.round(G.cellM)+' m) — gebaut mit '+Math.round(G.cellM*3)+' m.',
                 'Тоньше расчётной сетки ('+Math.round(G.cellM)+' м) — строится шириной '+Math.round(G.cellM*3)+' м.',
                 'Más fino que la malla ('+Math.round(G.cellM)+' m) — se construye de '+Math.round(G.cellM*3)+' m.')+'</div>'):''));
        p.querySelector('.tw-lc').onchange=e=>{ leveeCrest=Math.max(1,+e.target.value||8); renderParams(); };
        p.querySelector('.tw-lw').onchange=e=>{ leveeWidth=Math.max(10,+e.target.value||60); renderParams(); };
      } else if(mode==='source'){
        /* ══ (#R211) ONE POUR, OR A TAP LEFT RUNNING ═══════════════════════════════════════════════
           「連続注水アニメーション（1回きりの一定量 or 継続注水を選択、時間速度も調節可）」
           ⚠ AND IT IS NOT AN ANIMATION OVER A FAKE CLOCK. The solver is steady-state (see the file
           header) — it answers where a GIVEN volume ends up. So "continuous" is exactly that,
           repeated: the source's volume grows by rate × elapsed simulated time and the same solve
           re-runs, which is the quasi-static filling sequence a reservoir study actually draws.
           The panel prints the simulated time alongside the volume so the two are never confused,
           and the speed control multiplies simulated time, not the frame rate. */
        /* ⚠ (#R258) THE TRANSPORT AND THE SPEED ARE NOT HERE ANY MORE — they are in the footer, which
           is what 「時間は下部スティックしろ」 asks for and what stops them vanishing when the reader
           picks up the brush while a pour is running. What stays is what the TOOL decides: whether a
           click drops a fixed volume or opens a tap, how much, and the channel discharge. */
        p.innerHTML=cap(modeName(mode))
          /* (#R261) the segmented control decides what the NEXT click places; each source then keeps
             that kind for good, so the label has to say 《next》 or it reads as a global switch. */
          +card('<div class="tw-row">'+L('Next source','次に置く水源','N\u00e4chste Quelle','Следующий источник','Pr\u00f3xima fuente')
            +'<span class="tw-val" style="flex:1 1 auto;max-width:190px;"><span class="tw-segwrap" style="flex:1 1 auto;">'
              +'<button class="tw-seg tw-pm" data-p="once">'+L('One shot','1回きり','Einmalig','Разово','Una vez')+'</button>'
              +'<button class="tw-seg tw-pm" data-p="cont">'+L('Continuous','継続','Dauernd','Непрерывно','Continuo')+'</button>'
            +'</span></span></div>'
          /* ══ ⚠⚠⚠ (#R277) 「1クリックの水量m³　注水量m³/s　流量 の違いが判らない。何が何かわからない。」 ══
             THREE BOXES, AND TWO OF THEM WERE THE SAME NUMBER. Read against the model: `placeSource`
             did `rate: (flowM3s != null ? flowM3s : pourRate)` and `srcRate(x)` fell back to
             `pourRate`, so 「注水量」 and 「流量」 were ONE quantity — both m³/s, both writing
             `source.rate`, the second one merely overriding the first and also re-writing every tap
             already on the map. A reader cannot tell two controls apart when there is nothing to
             tell apart. #R275 unified the MODEL (「each source is a tap with a `rate`, and `cap` is
             the only thing the two kinds disagree about」) and left the PANEL at three boxes.

             So the panel is the model: ONE speed, and — for a one-shot — ONE total. They cannot be
             confused because they are not the same kind of number (m³ is an amount, m³/s is a
             speed), and the panel does the division itself so the reader sees how they combine:
             the total ÷ the speed is how long the tap runs, printed under them. */
          +(pourMode==='once'
            ?'<label class="tw-row">'+L('Amount to pour','出す量（合計）','Gesamtmenge','Объём всего','Cantidad total')
              +'<span class="tw-val"><input class="tw-num tw-sv" type="number" min="1" step="100000" value="'+srcM3+'"><span style="opacity:.7;">m³</span></span></label>'
            :'')
          +'<label class="tw-row">'+L('How fast it pours','出す速さ','Zulaufrate','Скорость подачи','Velocidad de vertido')
            +'<span class="tw-val"><input class="tw-num tw-pr" type="number" min="1" step="1000" value="'+pourRate+'"><span style="opacity:.7;">m³/s</span></span></label>'
          /* the sentence that makes the pair readable — what these two numbers MEAN together */
          +'<div class="tw-blk tw-pnote" style="color:var(--text-muted);font-size:'+TW_FS_S+';line-height:1.5;">'+pourNote()+'</div>'
          /* (#R261) …and what is actually standing on the map, by kind, with the key to the two dots */
          +(sources.length
            ?('<div class="tw-row" style="color:var(--text-muted);align-items:flex-start;">'+L('On the map','配置済み','Auf der Karte','На карте','En el mapa')
              +'<span class="tw-val" style="flex-wrap:wrap;justify-content:flex-end;">'+sourceSummary()+'</span></div>'
              +'<div class="tw-blk" style="color:var(--text-muted);font-size:'+TW_FS_S+';display:flex;gap:12px;flex-wrap:wrap;">'
                +'<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:50%;background:#29b6f6;border:2px solid #04283a;"></span>'
                  +L('one shot \u2014 stops when its volume is used up','1回きり（水量分を出し切ったら止まる）','einmalig \u2014 endet mit dem Volumen','разовый \u2014 до исчерпания объёма','de una vez \u2014 hasta agotar el volumen')+'</span>'
                +'<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:50%;background:#34c759;box-shadow:0 0 0 3px rgba(52,199,89,0.35);"></span>'
                  +L('continuous \u2014 never stops','継続（止まらない）','dauernd \u2014 h\u00f6rt nicht auf','непрерывный \u2014 не останавливается','continua \u2014 no se detiene')+'</span></div>')
            :''));
        p.querySelectorAll('.tw-pm').forEach(b=>{ b.classList.toggle('on',b.getAttribute('data-p')===pourMode);
          b.onclick=()=>{ pourMode=b.getAttribute('data-p'); if(pourMode==='once') pourStop(); renderParams(); syncFoot(); }; });
        const sv=p.querySelector('.tw-sv'); if(sv) sv.oninput=sv.onchange=e=>{ srcM3=Math.max(1,+e.target.value||1e6); syncPourNote(); };
        const pr=p.querySelector('.tw-pr'); if(pr) pr.oninput=pr.onchange=e=>{ setRate(+e.target.value); syncPourNote(); };
      } else p.innerHTML=card('<div class="tw-blk" style="color:var(--text-muted);font-size:'+TW_FS_S+';">'+L('Drag the map normally. Pick a tool above to edit.','通常どおり地図を操作できます。編集は上のツールを選んでください。','Karte normal bewegen. Oben ein Werkzeug wählen.','Карта работает как обычно. Выберите инструмент выше.','Mueva el mapa normalmente. Elija una herramienta arriba.')+'</div>');
    }
    /* (#R211) re-selecting the active tool releases it — see modes(). 'pan' remains the idle state
       the map's own gestures belong to; it is simply no longer something you have to find. */
    /* ══ ⚠ (#R255) PUTTING THE TOOL DOWN IS NOT STOPPING THE WATER ═════════════════════════════════
       「ここに水を選択解除したら時間がリセットされるのをやめろ。」 Leaving the 「水源」 tool called
       `pourStop()`, which clears the interval — the elapsed clock stops dead, and because the next
       `placeSource` in continuous mode sets `pourSimS = 0`, the reader who deselects and then places
       again sees the timer back at zero. The tool is what the POINTER does; the pour is a running
       simulation and belongs to the simulation. Selecting «pan» to move the map around a flood must
       not end the flood. (Explicit stops are unchanged: the ⏸ button, 全消去, 元に戻す and close.) */
    function setMode(m){ mode=(mode===m&&m!=='pan')?'pan':m; drafting=null;
      try{ GE().render.canvas().style.cursor=(mode==='pan')?'':'crosshair'; }catch(_){}
      try{ if(mode==='raise'||mode==='lower') GE().input.set('dragPan',false); else GE().input.set('dragPan',true); }catch(_){}
      syncMode(); renderParams(); draw(); }

    /* ---- map interaction -------------------------------------------------------------------------- */
    let painting=false, paintRaf=0;
    function onDown(e){ if(!opened) return;
      if(mode==='raise'||mode==='lower'){
        /* (#R189) the brush had the same silent first line the water source had (#R188): no grid →
           the stroke vanished without a word. Build one around the stroke and say so. */
        if(!G){ rebuildAround(e.lngLat.lng,e.lngLat.lat).then(ok=>{ if(ok) solve(); else _bldFail(); }); return; }
        /* (#R186) same trap as the water source: a brush stroke outside the rectangle painted nothing */
        if(!cellOf(e.lngLat.lng,e.lngLat.lat)){ rebuildAround(e.lngLat.lng,e.lngLat.lat).then(ok=>{ if(ok) solve(); else _bldFail(); }); return; }
        painting=true; pushUndo(); paintBrush(e.lngLat.lng,e.lngLat.lat,mode==='raise'?1:-1); schedule(); } }
    function onMove(e){ if(!painting) return; paintBrush(e.lngLat.lng,e.lngLat.lat,mode==='raise'?1:-1); schedule(); }
    function onUp(){ if(painting){ painting=false; solve(); terrainSoon(); } }
    function schedule(){ if(paintRaf) return; paintRaf=requestAnimationFrame(()=>{ paintRaf=0; solve(); }); }
    /* ⚠ (#R186) THE REPORTED FAULT, AND ITS CAUSE.
       「Terrain & waterで、水を配置したときに、結果が出ないことがある。」
       The working grid is clipped to at most 60 km (build(), MAXKM) but the viewport is very often
       larger, and every edit went through `cellOf`, which returns null outside the grid. A click out
       there pushed a source that no solver cell ever saw: the blue dot appeared, `solve()` ran, and
       NOTHING changed — a silent no-op that looks exactly like a broken feature.
       Two things fix it, and both are needed: the rectangle is now drawn (see ensureVec), and a click
       outside it REBUILDS the grid around that click instead of being discarded. Rebuilding costs a
       DEM read, so it is only done when the click really is outside. */
    function inGrid(lng,lat){ return !!cellOf(lng,lat); }
    /* (#R189) the shared "the DEM did not arrive" message — every rebuild path says it now instead
       of leaving the stat stuck on "Moving the working area here…"
       ⚠ (#R190) ONE string, in one place, used by build() and by every caller of it. #R183's rule:
       a second copy of a message is a second thing to keep true, and #R189 had three copies of the
       old wording. It also no longer blames the PLACE — build()'s resolution ladder (see there) drops
       to z7 before giving up, so the only way to reach this is an unreachable elevation host. */
    const _DEM_FAIL=()=>L('The elevation tiles could not be fetched — check the connection and try again.',
                          '標高タイルを取得できませんでした。通信状況を確認して、もう一度お試しください。',
                          'Höhenkacheln konnten nicht geladen werden — Verbindung prüfen und erneut versuchen.',
                          'Не удалось загрузить тайлы рельефа — проверьте соединение и повторите.',
                          'No se pudieron descargar los teselas de elevación — revise la conexión e inténtelo de nuevo.');
    function _bldFail(){ setStat(icon('warning')+' '+_DEM_FAIL()); }
    /* ══ ⚠ (#R255) THE WORKING AREA MOVES. THE CAMERA DOES NOT ══════════════════════════════════════
       「地形編集・水流で水を置いた場所に画面を移動するのをやめろ。」 This used to `easeTo` the click
       and then wait 520 ms for the camera to land, because `build()` took its rectangle from
       `camera.getBounds()` — so moving the view WAS how the working area was aimed. Taking the
       rectangle as an argument instead aims it directly: the reader's view is left exactly where they
       put it, and the half-second of dead time before the DEM read goes with the camera flight.
       ⚠ The span still comes from the view (the rectangle is «about a screenful», which is what makes
       the cell size match what is on screen); only its CENTRE is the click now. */
    async function rebuildAround(lng,lat){
      setStat(L('Moving the working area here…','作業範囲をここへ移動中…','Arbeitsbereich wird hierher verschoben…','Рабочая область переносится сюда…','Moviendo el área de trabajo…'));
      return await build({center:[lng,lat]});
    }
    /* ⚠ (#R188) THE OTHER SILENT NO-OP. #R186 found and fixed one cause of 「水を配置したときに、結果が
       出ないことがある」 — a click outside the working rectangle. It left a second one in the very
       first line of this handler: `if(!opened||!G) return`. `G` is null until build() has finished
       reading the DEM (seconds, and longer on a cold tile cache) and stays null for good if that read
       failed, so a click in either state was discarded without a word — exactly the same "nothing
       happens" the report is about, from a different direction. A click now BUILDS if there is no
       grid yet and then places the water, and says which is happening. */
    let _pendingSrc=null;
    async function onClickNoGrid(lng,lat){
      if(_pendingSrc) return;                       /* one build at a time; the click is not lost, it is queued */
      _pendingSrc=[lng,lat];
      setStat(L('Reading the terrain here…','ここの地形を読み込み中…','Gelände wird hier gelesen…','Чтение рельефа здесь…','Leyendo el terreno aquí…'));
      let ok=false;
      try{ ok=await rebuildAround(lng,lat); }catch(_){ ok=false; }
      const p=_pendingSrc; _pendingSrc=null;
      if(!ok||!G){ _bldFail(); return; }   /* (#R190) one message, one wording — see _DEM_FAIL */
      placeSource(p[0],p[1]);
    }
    /* (#R211) ONE place where water is placed, so 元に戻す, the pour mode and the downstream trace
       cannot disagree about what a click did. */
    function placeSource(lng,lat){ pushUndo();
      /* (#R261) the tool's current mode decides what the NEXT source is; the source then keeps it */
      const cont=(pourMode==='cont');
      /* (#R275) `cap` is the only field the two kinds disagree about: a volume for a one-shot,
         nothing for a tap that never stops. `m3` starts at 0 for both — it is what has arrived. */
      sources.push({lng,lat,m3:0,cont,cap:cont?Infinity:srcM3,rate:pourRate});
      /* (#R255) the clock is the SIMULATION's, not this source's — it is reset when the simulation is
         (全消去 / 元に戻す / close), and a second inlet added to a flood that is already running joins
         it at the time it is at. Restarting from zero here is what made 「時間がリセットされる」 true
         even after the tool-switch stop was removed. */
      /* (#R265) …and a ONE-SHOT volume now has somewhere to be as well: it is a body of water that
         runs downhill, so placing it starts the clock exactly as a tap does. ⏸ or ⏭ take it back. */
      if(pourMode==='cont'&&!pourT) pourSimS=0;
      solve(); pourStart(); if(panel) renderParams();
      try{ syncFoot(); }catch(_){}      /* (#R258) the transport is live the moment there is water */
      courseSoon(); }
    function onClick(e){ if(!opened) return;
      try{ GE().events.claimClick&&GE().events.claimClick(e); }catch(_){}   /* (#R210) the brush owns the tap while this tool is open */
      const lng=e.lngLat.lng, lat=e.lngLat.lat;
      if(!G){ if(mode==='source') onClickNoGrid(lng,lat);
        /* (#R189) a levee click before the grid exists was the last silent drop — build and say so */
        else if(mode==='levee') rebuildAround(lng,lat).then(ok=>{ if(!ok) _bldFail(); });
        return; }
      if(mode==='levee'){ if(!drafting) drafting={pts:[],crest:leveeCrest,width:leveeWidth};
        drafting.pts.push([lng,lat]); draw(); }
      else if(mode==='source'){
        /* (#R271) inside the rectangle, or inside the basin the water is already using, or close
           enough that the basin can be extended to it — three ways to place a source without
           throwing away what is already flowing. Only the fourth rebuilds. */
        if(inGrid(lng,lat)||basinCellOf(lng,lat)){ placeSource(lng,lat); return; }
        extendToPoint(lng,lat).then(ok=>{ if(ok){ placeSource(lng,lat); return; }
          rebuildAround(lng,lat).then(ok2=>{ if(!ok2){ _bldFail(); return; }
            placeSource(lng,lat); }); });
      } }
    /* (#R174 recorded this: a double-click delivers TWO plain clicks first, so the last two vertices of
       a levee are the same point twice. Drop them, and stop MapLibre zooming on the same gesture. */
    function onDbl(e){ if(!opened) return;
      if(mode!=='levee'||!drafting) return;
      try{ e.preventDefault(); }catch(_){}
      const p=drafting.pts;
      while(p.length>2){ const a=p[p.length-1], b=p[p.length-2];
        if(Math.abs(a[0]-b[0])<1e-7&&Math.abs(a[1]-b[1])<1e-7) p.pop(); else break; }
      if(p.length>=2){ pushUndo(); levees.push(drafting); drafting=null; editDirty(); solve(); terrainSoon(); }   /* (#R211) a levee is one operation */
      else { drafting=null; draw(); } }
    GE().events.on('mousedown',onDown); GE().events.on('mousemove',onMove); GE().events.on('mouseup',onUp);
    GE().events.on('touchstart',onDown); GE().events.on('touchmove',onMove); GE().events.on('touchend',onUp);
    GE().events.on('click',onClick); GE().events.on('dblclick',onDbl);

    /* (#R270) open clear of whatever is covering the map's left edge — MEASURED each time, because
       the sidebar can be opened and closed while the tool is up. Only moves the panel if it has not
       been dragged: a position the reader chose is theirs. */
    function placeClear(){ if(!panel||panel._twMoved) return;
      try{
        const mc=document.getElementById('map-container');
        const r=mc?mc.getBoundingClientRect():{left:0,right:(window.innerWidth||0)};
        let l=r.left;
        ['#sidebar','#layer-sidebar-r','.mobile-sheet.open'].forEach(sel=>{
          try{ const el=document.querySelector(sel); if(!el) return;
            const cs=getComputedStyle(el);
            if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return;
            const b=el.getBoundingClientRect();
            if(b.width<=1||b.height<=1) return;
            if(b.left<=r.left+2&&b.right>l) l=b.right;      /* it eats the map from the LEFT */
          }catch(_){}
        });
        const w=panel.getBoundingClientRect().width||330;
        const maxL=Math.max(8,(window.innerWidth||0)-w-16);
        panel.style.left=Math.round(Math.min(maxL,l+16))+'px';
      }catch(_){}
    }
    /* ══ (#R271) THE SCROLLBAR IS MEASURED, NOT ASSUMED ════════════════════════════════════════════
       `.tw-body` scrolls and `.tw-head`/`.tw-foot` do not, so the body's own content box is narrower
       than theirs by exactly the width of the scrollbar the platform draws — 10 px on this desktop,
       0 on a phone with overlay scrollbars, and not a number this file is entitled to guess (#R252:
       「動く障害物は矩形を実測しろ」). It is read off the element and handed to the other two panes as
       `--tw-sbw`, so the cards, the buttons and the status line share one right edge everywhere.
       `scrollbar-gutter:stable` keeps that width from changing as the body's content grows. */
    function _squareColumn(){
      if(!panel) return;
      const b=panel.querySelector('.tw-body'); if(!b) return;
      const w=Math.max(0,Math.round(b.offsetWidth-b.clientWidth));
      panel.style.setProperty('--tw-sbw',w+'px');
      const pr=(12+w)+'px';
      ['.tw-head','.tw-tools','.tw-foot'].forEach(sel=>{ const e=panel.querySelector(sel); if(e) e.style.paddingRight=pr; });
    }
    try{ window.addEventListener('resize',()=>{ try{ _squareColumn(); }catch(_){} }); }catch(_){}

    /* ---- lifecycle -------------------------------------------------------------------------------- */
    async function open(o){
      if(!panel){ panel=document.createElement('div'); panel.id='tw-panel';
        /* (#R189) 「ポップアップは透過するな」 — --card-bg is opaque in BOTH themes (#fff / #1c1c1e);
           --popup-bg was rgba(...,0.72/0.74) with no backdrop-filter, i.e. the map showed through
           unblurred behind the numbers. */
        /* (#R255) a ceiling, so the body can be the thing that scrolls under the sticky footer */
        /* ══ ⚠⚠⚠ (#R270) THE PANEL OPENED WHERE NOBODY COULD SEE IT ═══════════════════════════════
           「地形編集・水流で…おかしい配置が多い。」

           MEASURED on the built site, desktop, default profile: this panel is `left:16px; top:80px;
           z-index:1402`, and `#sidebar` — the Countries / News / Atlas column that a fresh desktop
           profile opens (#R170) — is 400 px wide at z-index **2600**. `elementsFromPoint` at the
           panel's own header returned the sidebar. So opening 地形編集・水流 with the sidebar up put
           the whole tool underneath it: not clipped, not behind a legend — invisible, at the exact
           coordinates it chose for itself.

           Two things were wrong and both are structural:
             ① 1402 is not a band this app has. css/intmap.css §「WHO IS IN FRONT」 puts floating
                windows at 2200–2599 and js/window-manager.js keeps them there and raises the one you
                touch (`registerWindow`). Every other tool panel is in it; this one was 800 below it,
                so a data legend could cover it too.
             ② The position was a constant. #R252's lesson is exactly this: 「動く障害物は矩形を実測
                しろ」 — the sidebar can be open or shut, and its width is not this file's to guess.
                `_freeLeft()` measures whatever is actually overlaying the map's left edge and opens
                clear of it, the same way js/space.js's gauge finds the free middle. */
        panel.style.cssText='position:fixed;left:16px;top:80px;width:min(330px,92vw);max-height:min(82vh,calc(100vh - 104px));display:none;flex-direction:column;background:var(--card-bg,#1c1c1e);border:1px solid var(--glass-border,rgba(128,128,128,0.3));border-radius:15px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,0.45);';
        document.body.appendChild(panel);
        try{ HOST.registerWindow&&HOST.registerWindow(panel); }catch(_){}
        try{ panel.style.zIndex=window.IntMapStack.z('window',200); }catch(_){} }
      placeClear();
      panel.style.display='flex'; opened=true; render();
      try{ HOST.bringToFront&&HOST.bringToFront(panel); }catch(_){}
      /* (#R255) the readout family reads the sculpted ground through this while the tool is open */
      try{ window.IntMapElevEdit=(lng,lat,v)=>{ try{ return (opened&&G)?(v+editDeltaAt(lng,lat)):v; }catch(_){ return v; } }; }catch(_){}
      /* ══ ⚠⚠⚠ (#R275) OPENING A TOOL IS NOT A REQUEST TO MOVE THE MAP ═════════════════
         「地形編集・水流を開くと勝手にズームするのを辞めろ。」 MEASURED: js/map-ui.js's tool row calls
         `open(_hereLL())`, i.e. it hands over the CAMERA'S OWN CENTRE, and this line then flew to
         that same centre at `zoom: max(current, 11)`. Opening the tool at z6 left the reader at
         **z11** — a fivefold zoom nobody asked for, aimed at the point they were already looking at.
         The rectangle never needed the camera to move: `build({center})` aims it directly (#R255
         wrote exactly that for a click), and the elevation level now follows the rectangle rather
         than the view (see build()), which is what the zoom floor was silently compensating for.
         ⚠ A point OFF SCREEN is the one case that still moves the camera — Atlas can name a place
         the reader cannot see, and building a rectangle there without showing it is a tool operating
         out of sight. The reader's ZOOM is kept even then; only the centre changes. */
      let ctr=null;
      if(o&&o.lng!=null){ ctr=[+o.lng,+o.lat];
        let seen=false;
        try{ const b=GE().camera.getBounds();
          seen=!!(b&&ctr[0]>=b.getWest()&&ctr[0]<=b.getEast()&&ctr[1]>=b.getSouth()&&ctr[1]<=b.getNorth()); }catch(_){ seen=false; }
        if(!seen){ try{ GE().camera.flyTo({center:ctr,duration:600}); }catch(_){}
          await new Promise(r=>setTimeout(r,750)); } }
      if(!G||o&&o.refit){ if(await build(ctr?{center:ctr}:undefined)) solve(); } else solve();
      return true; }
    /* (#R267) there is nothing in flight to abort any more — the answer is a reading of the field,
       so clearing it is clearing the reading. `course` is the running «has it stopped» book-keeping. */
    function clearTrace(){ if(_courseT){ clearTimeout(_courseT); _courseT=null; }
      trace=null; course={ end:null, at:null, info:null, since:0, lastFrontM:0, checking:false }; }
    function close(){ opened=false; painting=false; drafting=null; clearTrace(); pourStop(); setProg(null);
      /* (#R255) hand the untouched ground back — the hook and the sculpted DEM both go with the tool */
      try{ delete window.IntMapElevEdit; }catch(_){ try{ window.IntMapElevEdit=null; }catch(__){} }
      try{ syncTerrain(); }catch(_){}
      try{ GE().input.set('dragPan',true); GE().render.canvas().style.cursor=''; }catch(_){}
      if(panel) panel.style.display='none'; wipe(); return true; }
    bus.on('intmap-lang',()=>{ if(opened) render(); });

    /* ══ (#R211) THE NUMBERS THE USER TYPED TRAVEL WITH THE LINK ═══════════════════════════════════
       「シミュレーションに入力された数値まで共有して同じ状態で開ける。」
       The registry key IS the lazy-module name, because this module is fetched on demand: at restore
       time js/map-ui.js asks IntMapLazy for 'terrainWater' by that key and hands the value over the
       moment this registration runs. Coordinates are rounded to 5 decimals (~1 m) and volumes to the
       cubic metre — a link is a link, not a save file, and the solve is deterministic from these. */
    try{ window.IntMapShareState&&window.IntMapShareState.register('terrainWater',{
      get(){ if(!opened) return null;
        return { m:mode, rain:rainMm, vol:srcM3, q:pourRate, br:brushM, bs:brushStrength,
          pm:pourMode, pr:pourRate, ts:timeScale,
          /* (#R275) a link carries what was PLACED, which is the source's capacity and its kind —
             not how much of it had arrived when the link was made. A 3-element entry is an older
             link and still reads as a one-shot volume. */
          src:sources.slice(0,40).map(s=>[+s.lng.toFixed(5),+s.lat.toFixed(5),
            (s.cont?0:Math.round(srcCap(s))),(s.cont?1:0),Math.round(srcRate(s))]),
          lv:levees.slice(0,12).map(l=>[l.crest,l.width,l.pts.map(p=>[+p[0].toFixed(5),+p[1].toFixed(5)])]) }; },
      set(v){ if(!v||typeof v!=='object') return;
        if(v.rain!=null) rainMm=Math.max(0,+v.rain||0);
        if(v.vol!=null) srcM3=Math.max(1,+v.vol||srcM3);
        /* (#R277) `q` was the second name for this number; a workspace saved before this round
           restores onto the one that is left. `pr` below is the same field and wins if both are there. */
        if(v.q!=null&&isFinite(+v.q)&&+v.q>0) pourRate=+v.q;
        if(v.br!=null) brushM=Math.max(20,+v.br||brushM);
        if(v.bs!=null) brushStrength=Math.max(0.1,+v.bs||brushStrength);
        if(v.pm==='cont'||v.pm==='once') pourMode=v.pm;
        if(v.pr!=null) pourRate=Math.max(1,+v.pr||pourRate);
        if(v.ts!=null) timeScale=Math.max(1,+v.ts||timeScale);
        const first=(Array.isArray(v.src)&&v.src[0])?{lng:+v.src[0][0],lat:+v.src[0][1]}:null;
        Promise.resolve(open(first?{lng:first.lng,lat:first.lat}:undefined)).then(()=>{
          if(Array.isArray(v.lv)) v.lv.forEach(l=>{ if(Array.isArray(l)&&Array.isArray(l[2])&&l[2].length>1)
            levees.push({pts:l[2].map(p=>[+p[0],+p[1]]),crest:Math.max(1,+l[0]||leveeCrest),width:Math.max(10,+l[1]||leveeWidth)}); });
          if(Array.isArray(v.src)){ sources=v.src.map(s=>{ const cont=(+s[3]===1);
            return {lng:+s[0],lat:+s[1],m3:0,cont,cap:cont?Infinity:Math.max(0,+s[2]||srcM3),
              rate:Math.max(1,+s[4]||pourRate)}; }); }
          if(v.m) setMode(String(v.m));
          editDirty();          /* (#R258) a restored levee is a change to the ground — see addLevee */
          solve();
          if(sources.length) courseSoon();
          if(opened) render();
        }).catch(()=>{}); } }); }catch(_){}

    return { open, close, solve, build,
      isOpen:()=>opened, setMode,
      /* (#R176) the sculpting the brush does, as a call — so Atlas can say "dig a basin here" and so a
         test can prove that a pit really ponds water instead of trusting a mouse gesture (standing rule:
         every feature is operable through Atlas). */
      brush(lng,lat,dir,o){ if(!G) return false; o=o||{};
        const rb=brushM, sb=brushStrength;
        if(o.radiusM!=null) brushM=Math.max(20,+o.radiusM||brushM);
        if(o.heightM!=null) brushStrength=Math.max(0.1,+o.heightM||brushStrength);
        pushUndo(); paintBrush(lng,lat,(dir==='lower'||dir===-1)?-1:1);
        brushM=rb; brushStrength=sb; solve(); return true; },
      setBrush(o){ o=o||{}; if(o.radiusM!=null) brushM=Math.max(20,+o.radiusM||brushM);
        if(o.heightM!=null) brushStrength=Math.max(0.1,+o.heightM||brushStrength);
        if(opened) renderParams(); return { radiusM:brushM, heightM:brushStrength }; },
      /* (#R176) WHAT HAPPENS AT ONE POINT — the ground after editing, the water standing on it, how much
         passes through, and, if it is inside a basin, that basin's whole story: how much it can hold,
         how much arrived, where it is spilling. */
      /* ⚠ (#R267) `depthM` IS THE WATER THAT IS THERE, WHICH IS THE INTEGRATION. `result.depth`
         used to be the routing's t → ∞ field and is `eqDepth` now — reading it here would answer
         「ここの水深は」 with a different model's number than the one on screen, which is the
         defect this round removed. `restDepthM` keeps the resting answer beside it, named. */
      probe(lng,lat){ if(!G||!result) return null; const c=cellOf(lng,lat); if(!c) return null;
        const k=c.j*G.NX+c.i, id=result.depId?result.depId[k]:-1;
        const dp=(id>=0&&result.deps[id])?result.deps[id]:null;
        const bc=basinCellOf(lng,lat);
        const dNow=(sim&&B&&bc)?sim.h[bc.j*B.NX+bc.i]:0;
        return { groundM:result.surf[k], depthM:dNow, restDepthM:result.eqDepth[k],
          arrivedS:(sim&&B&&bc)?(function(t){ return (t===t)?t:null; })(sim.tArr[bc.j*B.NX+bc.i]):null,
          throughM3:result.through[k],
          basin: dp?{ cells:dp.cells.length, capacityM3:dp.capacity, inflowM3:dp.inflow,
            levelM:dp.level, spillM:dp.spill, overflowM3:dp.over||0, full:(dp.over||0)>0 }:null }; },
      undo,
      setRain(mm){ pushUndo(); rainMm=Math.max(0,+mm||0); const r=panel&&panel.querySelector('.tw-rain'); if(r) r.value=rainMm; return solve(); },
      /* ══ (#R211) THE CONTINUOUS POUR, AS A CALL ═══════════════════════════════════════════════
         Standing rule: every feature is operable from Atlas. `mode:'cont'` keeps adding
         rateM3s × speed cubic metres of water per real second to the most recently placed source
         and re-solves; `run:false` (or mode:'once') stops it. `speed` is SIMULATED seconds per real
         second — it multiplies the water, never the frame rate. */
      pour(o){ o=o||{};
        if(o.mode==='once'||o.mode==='cont') pourMode=o.mode;
        if(o.rateM3s!=null) pourRate=Math.max(1,+o.rateM3s||pourRate);
        if(o.speed!=null) timeScale=Math.max(1,+o.speed||timeScale);
        if(o.run===false) pourStop();
        else if(o.run===true||(o.run==null&&contSources().length)) pourStart();   /* (#R261) run what is actually continuous */
        if(opened) renderParams();
        return this.pourState(); },
      pourState(){ const st=(sim&&sim.stats)?sim.stats():null;
        return { running:!!pourT, mode:pourMode, rateM3s:pourRate, speed:timeScale,
        simSeconds:Math.round(pourSimS), totalM3:pourTotal(),
        /* (#R261) how many of each kind are on the map — the thing that used to be unknowable */
        continuous:contSources().length, oneShot:sources.length-contSources().length,
        /* (#R265) the water itself: where its edge has got to, how fast, and whether the clock is
           the running one or the t → ∞ one */
        steady, frontM:Math.round(simFrontM), frontMs:(pourSimS>0?+(simFrontM/pourSimS).toFixed(3):0),
        storedM3:st?Math.round(st.storedM3):0, outM3:st?Math.round(st.outM3):0,
        maxDepthM:st?+st.maxDepthM.toFixed(2):0, dtS:st?+st.dt.toFixed(2):0,
        cappedTicks:simCapped }; },
      /* (#R265) ⏭ as a call — Atlas must be able to reach every control (standing rule) */
      settle(){ pourStop(); return settleSim(); },
      /* (#R265) advance the water by a given number of SIMULATED seconds without the wall clock —
         this is what a test drives, and what «run it for six hours» means from Atlas */
      advance(seconds){ if(!G) return null;
        const sec=Math.max(0,+seconds||0); if(!sec) return null;
        /* ⚠ this door is not on a frame budget, so it gets a step ceiling generous enough that «run
           it for six hours» really runs six hours; the interactive tick keeps SIM_MAX_STEPS. */
        /* ⚠ (#R267) «run it for six hours» really runs six hours — but not for ever. The lattice
           grows with the flood, so a step is not a fixed price; a run that hits the ceiling reports
           how far it actually got, and the clock follows the water either way. */
        const r=stepSim(sec,2000000,20000);
        solve(); try{ syncFoot(); }catch(_){}
        return r; },
      /* (#R211) what the progress bar is showing, for a test that must not sleep a fixed time */
      progress(){ return { busy:!!(building||tracing||progOn), building, tracing }; },
      /* (#R267) the discharge a continuous source delivers, in m³/s. It used to be the scale of the
         cross-section drawing that no longer exists; it is now an INPUT to the one model — which is
         what «the same model everywhere» costs and buys. */
      /* (#R275) every source has a discharge, so this sets every source's — a rate that only
         reached half of them would be the second difference that round removed. (#R277) and it is
         the SAME setting the panel's 「出す速さ」 box writes, because there is only one of them now. */
      setFlow(m3s){ const v=parseFloat(m3s); if(!(isFinite(v)&&v>0)) return pourRate;
        const r=setRate(v); syncPourNote(); return r; },
      /* (#R261) `o.cont` / `o.rateM3s` — the same distinction the map now draws, through the API.
         Omitted keeps the old meaning exactly: a one-shot volume. */
      /* ⚠ (#R271) THE PROGRAMMATIC DOOR TAKES THE SAME ROUTE AS THE TAP. This one pushed a source
         and solved, whatever the point was: outside the basin `feedSim` finds no cell for it and the
         water is never delivered — the silent no-op this file has already been caught by twice
         (#R255 `brush`, #R258 `addLevee`, #R268 the reset). It now reaches the point the way the tap
         does: use the basin if it covers it, grow the basin if it can, and only rebuild — which is
         what resets the water — when neither is possible. */
      async addSource(lng,lat,m3,o){ o=o||{};
        if(!G){ const ok0=await rebuildAround(lng,lat); if(!ok0) return null; }
        if(!inGrid(lng,lat)&&!basinCellOf(lng,lat)){
          const ok=await extendToPoint(lng,lat);
          if(!ok){ const ok2=await rebuildAround(lng,lat); if(!ok2) return null; } }
        pushUndo();
        const cont=!!o.cont;
        sources.push({lng,lat,m3:0,cont,cap:cont?Infinity:Math.max(0,+m3||srcM3),
          rate:Math.max(1,+o.rateM3s||pourRate)});
        if(!pourT) pourStart();   /* (#R275) both kinds have something to deliver, so both run */
        const r=solve();
        courseSoon(); return r; },
      /* ══ (#R267) 「水は流れなくなる地点または海に到達した地点まで」 — BY RUNNING IT ══════════════════
         #R186 answered this with a 600 km walk that finished in a few seconds because it never
         modelled time. The answer is the same question asked of the one model: put the water there
         and integrate until it stops moving or reaches the sea. `o.seconds` runs the clock for a
         fixed stretch instead, and `o.m3` is how much to place. Resolves with `traceState()`. */
      trace:async(lng,lat,o)=>{ o=o||{};
        if(!G||!cellOf(lng,lat)){ const ok=await rebuildAround(lng,lat); if(!ok) return null; }
        if(!sources.length) sources.push({lng,lat,m3:0,cont:false,cap:Math.max(0,+o.m3||srcM3),
          rate:Math.max(1,+o.rateM3s||pourRate)});
        solve();
        tracing=true;
        try{
          if(o.seconds>0) stepSim(+o.seconds,200000);
          else settleSim();
          await courseCheck();
        } finally { tracing=false; }
        solve();
        return trace; },
      /* (#R186) what the model SEES at one point — the ground, the ring of neighbours, and what a
         local flood makes of it. #R176's lesson is that an error measured with the same expression
         that produced it stays invisible; this exposes the raw DEM so a test (or a person) can check
         the answer against the elevation data instead of against the code that read it. */
      _traceProbe:async(lng,lat,z)=>{ z=z||((G&&G.z)||11); await warmBlock(lng,lat,z);
        const s=CIRC*Math.max(0.05,Math.cos(lat*D))/(Math.pow(2,z)*256)*1.5;
        const dLat=s/110574, dLng=s/(111320*Math.max(0.05,Math.cos(lat*D)));
        const e0=demAt(lng,lat,z), ring=[];
        for(let a=0;a<16;a++){ const th=a*Math.PI/8; ring.push(demAt(lng+Math.sin(th)*dLng,lat+Math.cos(th)*dLat,z)); }
        const ok=ring.filter(v=>v!=null&&isFinite(v));
        const W=floodWindow(lng,lat,80,s,z); const k0=W?W.at(lng,lat):-1;
        return { stepM:+s.toFixed(2), e0, ringMin:ok.length?Math.min.apply(null,ok):null, ringN:ok.length,
                 window:(W&&k0>=0)?{ surf:W.surf[k0], filled:W.filled[k0], depth:W.filled[k0]-W.surf[k0] }:null }; },
      /* (#R186) "is this the sea?" on its own — the connectedness test, so a test can check it at a
         known ocean point and at a known below-sea-level closed basin instead of trusting the label */
      _seaCheck:(lng,lat)=>seaCheck(lng,lat),
      /* ══ (#R267) WHEN THE WATER GOT THERE — READ, NOT COMPUTED ═══════════════════════════════════
         `at(lng,lat)` is the clock the cell was first wet at (`tArr`), which is a fact about the run
         that drew the picture. #R265 answered this with ∫ds/c over a polyline: a second friction law
         over a second geometry, and MEASURED it put 99 km of the Fuji valley 184.8 days away. There
         is no formula here to be wrong — a cell that is not wet has no arrival time and says so. */
      travelTime:()=>{ if(!sim||!B) return null;
        const f=frontCell();
        return { totalS:f?f.tS:null, km:f?f.distM/1000:0, tS:sim.tS,
                 frontM:Math.round(simFrontM), model:(result&&result.model)||null,
                 at:(lng,lat)=>{ const c=basinCellOf(lng,lat); if(!c) return null;
                   const k=c.j*B.NX+c.i, t=sim.tArr[k];
                   return { tS:(t===t)?t:null, depthM:sim.h[k], bedM:simBed[k],
                            at:[bLng(c.i),bLat(c.j)] }; } }; },
      traceState:()=>(trace?{ end:trace.end, km:trace.km, to:trace.to, from:trace.from,
        info:trace.endInfo, tS:trace.tS, frontTS:trace.frontTS,
        wetCells:trace.wetCells, spanKm:trace.spanKm, tracing }:{ end:null, tracing }),
      /* ══ (#R267) THE REPORTED SYMPTOM, MEASURED — AND IT IS A DIFFERENT MEASUREMENT NOW ═══════════
         #R261/#R264/#R265 measured legs, chords and collinear runs because the drawn thing was a
         POLYLINE. It is a depth field, so the question «is there a straight run that ignores the
         terrain» becomes «is any drawn water somewhere the ground does not put it», and the honest
         instrument for that is: every wet cell, is its water surface (bed + depth) at or above its
         bed, and is the wet set 8-connected back to a source. A straight line of water across a
         hillside cannot exist in a field that only ever moves water between adjacent faces — this
         reports the numbers that would have to be non-zero for it to. */
      _dbgTrace:()=>{ if(!sim||!B) return null;
        const NX=B.NX, NY=B.NY, h=sim.h, tA=sim.tArr;
        let wet=0, minBed=Infinity, maxBed=-Infinity, maxD=0, isolated=0, arrived=0, tMax=0;
        const NB=[-1,1,-NX,NX,-NX-1,-NX+1,NX-1,NX+1];
        /* ⚠ CONNECTIVITY IS ASKED AT THE PHYSICAL WET THRESHOLD, NOT THE DRAWING ONE. At 2 cm a
           sheet thinning out has cells just above beside cells just below, and «isolated» would
           count the ramp rather than a defect; at H_DRY it is the invariant it is meant to be,
           because a cell can only have water if a face carried it there from a neighbour. */
        const WET=(WD()&&WD().H_DRY)||0.001;
        for(let j=0;j<NY;j++){ const row=j*NX;
          for(let i=0;i<NX;i++){ const k=row+i; if(!(h[k]>WET)) continue;
            const b=simBed[k];
            if(h[k]>0.02){ wet++;
              if(b<minBed) minBed=b; if(b>maxBed) maxBed=b; if(h[k]>maxD) maxD=h[k];
              if(tA[k]===tA[k]){ arrived++; if(tA[k]>tMax) tMax=tA[k]; } }
            /* a wet cell with no wet neighbour is water that got somewhere without crossing a face —
               which is the only way a field could do what a polyline's chord did. It must read 0. */
            let nb=0;
            for(let d=0;d<8;d++){ const nk=k+NB[d]; if(nk<0||nk>=h.length) continue;
              if(Math.abs((nk%NX)-i)>1) continue;
              if(h[nk]>WET) nb++; }
            if(!nb) isolated++; } }
        const f=frontCell();
        return { lattice:{ NX, NY, cellM:+B.cellM.toFixed(1), z:B.z,
                   spanKm:+(Math.max(NX,NY)*B.cellM/1000).toFixed(1), grows:basinGrow,
                   capped:basinCapped, growFailed, voids:basinVoid, offI:B.offI, offJ:B.offJ },
                 wetCells:wet, isolatedWetCells:isolated, arrivedCells:arrived,
                 /* ⚠ THE ONE THAT MUST BE ZERO — see the note over `jumpCells` in the solver.
                    `isolatedWetCells` is NOT that number: a receding tongue legitimately leaves a
                    detached puddle, and a check that called that a defect would be ignored. */
                 jump:sim.jumpCells(),
                 maxDepthM:+maxD.toFixed(2), bedRangeM:isFinite(minBed)?[+minBed.toFixed(1),+maxBed.toFixed(1)]:null,
                 tS:+sim.tS.toFixed(1), tMaxArrivalS:+tMax.toFixed(1),
                 front:f?{ at:[+f.lng.toFixed(4),+f.lat.toFixed(4)], km:+(f.distM/1000).toFixed(2),
                           bedM:+f.bedM.toFixed(1), depthM:+f.depthM.toFixed(2),
                           arrivedS:(f.tS===f.tS)?+f.tS.toFixed(1):null,
                           meanMs:(f.tS>0)?+(f.distM/f.tS).toFixed(3):null }:null,
                 drawing:{ blockCells:drawBlock, mPerPx:Math.round(drawPxM) },
                 end:trace?trace.end:null }; },
      clearTrace,
      /* ⚠ (#R258) `editDirty()` — WITHOUT IT THIS DOOR BUILDS NOTHING. MEASURED: adding a levee through
         this call and then sampling `IntMapElevEdit` along its own centreline returned **0.00 m at
         every point**. `editField()` is memoised on `editStamp`, and only `editDirty()` bumps it, so
         the levee never reached the solver, the readout or the 3-D relief — the water went straight
         through a dam that, as far as every consumer was concerned, did not exist. The double-click
         that builds one from the map has called `editDirty()` since #R255; this door was left out,
         which is the exact shape of the #R255 note above `editDirty` («hanging the re-mesh off the
         individual UI handlers is how `brush()` from Atlas sculpted nothing»). */
      addLevee(pts,crest,width){ if(!Array.isArray(pts)||pts.length<2) return false; pushUndo();
        levees.push({pts:pts.slice(),crest:Math.max(1,+crest||leveeCrest),width:Math.max(10,+width||leveeWidth)});
        editDirty(); solve(); return true; },
      /* ⚠ (#R265) …AND THE SHALLOW-WATER STATE WITH IT. Emptying `sources` used to leave `sim.h`
         holding everything that had been poured, so the next placement started on top of the old
         flood — measured, a 5 Mm³ release reported 「Ponded 14.48 Mm³」 after two runs. */
      clearWater(){ pushUndo(); pourStop(); sources=[]; rainMm=0; resetSim(); const r=panel&&panel.querySelector('.tw-rain'); if(r) r.value=0; return solve(); },
      /* (#R211) 「配置した水は残して地形だけ戻す」 — the button's other half, as a call */
      resetTerrain(){ return resetTerrainNow(); },
      /* (#R273) the run again, from t = 0, on the same ground with the same sources */
      replay(){ return replay(); },
      /* (#R273) the working grid's own resolution — the step, the list, and the change */
      resolution(){ return resNX(); },
      resolutions(){ return resList().slice(); },
      setResolution(v){ v=+v||0; if(resList().indexOf(v)<0) return false;
        if(v===simRes) return true;
        simRes=v; try{ localStorage.setItem('im.twRes',String(v)); }catch(_){}
        try{ syncRes(); }catch(_){}
        return Promise.resolve(build({keep:true})).then(ok=>{ if(ok){ solve(); try{ syncRes(); }catch(_){} } return !!ok; }); },
      state:()=>({ open:opened, mode, grid:G?{nx:G.NX,ny:G.NY,cellM:G.cellM,z:G.z,bbox:G.bbox,demMissing:G.demMissing||0}:null,
        levees:levees.length, sources:sources.length, rainMm, rateM3s:pourRate, tracing,
        /* (#R211) the pour, the pen and how many single operations 元に戻す can still take back */
        brushM, brushStrength, undoDepth:undoStack.length,
        /* (#R273) the resolution dial and the cell it produces */
        resolution:resNX(), resolutions:resList().slice(),
        pour:{ running:!!pourT, mode:pourMode, rateM3s:pourRate, speed:timeScale, simSeconds:Math.round(pourSimS), totalM3:pourTotal(),
          continuous:contSources().length, oneShot:sources.length-contSources().length,   /* (#R261) */
          /* (#R265) the shallow-water state: is the clock running or is this the t -> infinity answer,
             and how far the wetted edge has travelled from the source */
          steady, frontM:Math.round(simFrontM), model:(result&&result.model)||null },
        /* (#R261) the terrain edits that survived the last working-rectangle rebuild */
        carriedEdits:(G&&G.carriedEdits!=null)?G.carriedEdits:null,
        /* (#R267) where the water has got to, which is a reading of the field rather than a
           separate object with a geometry of its own */
        trace: trace?{ end:trace.end, km:trace.km, to:trace.to, frontTS:trace.frontTS, spanKm:trace.spanKm }:null,
        result: result?{ storedM3:result.storedM3, floodKm2:result.floodKm2, maxDepth:result.maxDepth,
          breaches:result.breaches.length, biggestOver:result.breaches[0]?result.breaches[0].over:0,
          depCount:result.depCount, biggest:result.biggest, totalIn:result.totalIn, solveMs:result.solveMs }:null }) };
  })();
}
