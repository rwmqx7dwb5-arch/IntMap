// @ts-check
/* ============================================================================
 *  IntMap · THE GEO ENGINE — the renderer seam itself  (#R178)
 * ----------------------------------------------------------------------------
 *  `window.IntMapGeoEngine`: the ONE place in the project that is allowed to know
 *  which map renderer is running. Every other file asks this contract instead —
 *  `const GE=()=>window.IntMapGeoEngine` — and scripts/engine-coupling.mjs fails
 *  CI if one of them reaches for the raw handle again.
 *
 *  WHY IT IS ITS OWN FILE NOW. It was born inside app-body.js's `map.on('load')`
 *  (#R152), so it did not EXIST until the map had loaded — fine while only user
 *  actions used it, fatal the moment the modules themselves are written against
 *  it: every `window.IntMapModules.x(map, HOST)` factory runs at import time,
 *  long before 'load', and the first `GE().layers` in one of them threw
 *  "Cannot read properties of undefined". Imported early, the contract exists
 *  before any module is constructed, and every method already tolerates there
 *  being no map yet (`_m()` returns null and each one guards), so the cut needed
 *  no rewiring — `_m()` already preferred window.__imap over the closure's `map`.
 *  app-body.js now publishes __imap the moment the map is constructed rather
 *  than at 'load'.
 *
 *  It is also the shape the Cesium work needs: a second engine is a second file
 *  implementing this same object, selected at boot, with app-body.js none the
 *  wiser. The declared CESIUM_CONTRACT at the bottom is that checklist.
 *
 *  MOVED VERBATIM out of app-body.js — de-indented by six spaces, nothing else.
 * ==========================================================================*/
/* (#R322) the renderer command census — see the note above makeMapLibreAdapter */
import { makeCameraMath } from './camera-math.js';
import { pickRenderMethod } from './render-plan.js';
import { makeCommandCensus } from './geo-command-log.js';
import { hasWitnessObjectIds, mapLibreWitnessObjects, OBJECT_WITNESS_HIDDEN, witnessLayer, witnessPaint } from './maplibre-object-witness.js';
import { makeClickOwnership } from './click-ownership.js';
import { readGlyph, keepGlyph } from './glyph-store.js';
import { choosePlacement, clearOverlayTranslation, collectObstacles, finishOverlayMove, fitOverlay, measureHtml, optionsFor, overlayTranslation, placeOpenedOverlay, translateOverlay } from './popup-placement.js';
/* Keep the placement functions with the renderer that is already loaded. Both the eager map
   shell and lazy cards use this entry, so a small shared helper adds no startup request. */
export { choosePlacement, clearOverlayTranslation, collectObstacles, finishOverlayMove, fitOverlay, measureHtml,
  optionsFor, overlayTranslation, placeOpenedOverlay, translateOverlay };

function placeRendererPopup(popup, host) {
  const el = popup?.getElement?.();
  if (el?.classList?.contains('maplibregl-popup')) {
    el.setAttribute('data-overlay-obstacle', '');
    const mapHost = host?.closest?.('#map-container') || host;
    requestAnimationFrame(() => placeOpenedOverlay(el, mapHost));
  }
  return popup;
}
/* ===== (#R152) IntMapGeoEngine — Phase 1 renderer-abstraction (業務委託: 地図エンジン交換可能化・第1段階).
   A THIN facade over a swappable renderer adapter, so a future Google-Earth-class "Earth Mode" can be dropped in
   later without touching every call site. Phase 1 ships the MapLibre adapter ONLY and moves just the SAFE common
   operations behind it — camera, coordinate transforms, source/layer add-remove-visibility-opacity, GeoJSON data,
   events — each delegating 1:1 to the current `map`, so behaviour / performance / mobile are byte-identical. It is
   PURELY ADDITIVE: existing MapLibre calls keep working; new common code should call IntMapGeoEngine instead of
   `map` directly. A Cesium CONTRACT (capabilities only, NO SDK, NO keys) is declared for the next phase. The raw()
   escape hatch returns the live MapLibre map for the many features not yet generalised (deliberately not forced). ===== */
/** (module-graph) the declared contract, stated on the EXPORT: readers import this binding now, so this is where
    the compiler holds the object to types/ (it used to be the typed window.* assignment) */
/** @type {import('../types/geo-engine').IntMapGeoEngine} */
export const IntMapGeoEngine=(function(){
  /* (#R322) the two modules this file was split into are FACTORIES, so nothing sits at the top
     level of either (tests/layer-boot-graph-checks.test.mjs #R175 ③). Destructured once, here, so every call site below reads
     exactly as it did when the code lived in this file.
     ⚠ ONE census for the whole engine — CMD is the single policy every view shares. The TALLIES
     are per adapter (makeCommandLog, below), which is the half that must not be shared. */
  const { GEO_RAD, GEO_CIRC, gSpherical, gC2C, gEye, gSolveAt, gLimitPitch, gLimitZoom } = makeCameraMath();
  const { CMD, CMD_OPS, makeCommandLog, makeSourceMemory, absent, t0, t1, skipProp, skipState, skipData } = makeCommandCensus();
  /* (#R178) …and ONLY window.__imap now. The `typeof map!=='undefined'` half was reaching for
   app-body.js's closure variable, which this file no longer shares — app-body publishes the
   handle the moment the map is constructed, so the fallback had nothing left to catch. */
function _m(){ return window.__imap||null; }
  /* ══ (mobile-performance) A NEW CJK FACE REDRAWS WHAT THE BROWSER DREW — NOT WHAT THE SERVER SENT ══════════
     `setGlyphs(url)` was the door both CJK paths used, and it empties the WHOLE glyph cache: every
     `fonts/Inter Regular/{range}.pbf` and every Noto range from the glyph server is requested, parsed and
     rasterised again, and every symbol tile re-laid out — to replace glyphs none of which came from those
     files. MEASURED (390×844, CPU ×4, scripts/frame-profile.mjs --boot --detail): the same twelve Inter
     ranges requested twice in one boot, 2.4 s apart; production saw the same duplicated ranges.
     What a new face invalidates is exactly the glyphs the renderer drew LOCALLY with TinySDF — the CJK
     codepoints `localIdeographFontFamily` covers, grapheme clusters, and a range's glyphs drawn as a
     fallback when its file failed — plus the rasterisers that drew them. A glyph that came from a
     downloaded range (`ranges[r] === true`, single codepoint, not a local ideograph) does not depend on
     any web font and is kept. Then the style is told its glyphs changed, which reloads the glyph-dependent
     tiles exactly as `setGlyphs` would — the same re-layout, without a single request.
     ⚠ Internal fields of MapLibre's GlyphManager (6.x: entries[stack].{glyphs,ranges,…TinySDF}); if they are
     not there this answers false and the caller falls back to the public `setGlyphs` — slower, never wrong. */
/* ══ (mobile-heavy-work) …AND ONLY THE GLYPHS THE NEW FACE CAN DRAW ═══════════════════════════════════════════
   `cover` is the code-point ranges of the faces that just finished loading ([[lo,hi],…]; absent = a new
   FAMILY, which can change every local glyph). The Noto faces are unicode-range SUBSETS that arrive one by one
   as labels first need them, and each arrival used to empty EVERY locally drawn glyph — the Hangul, the Thai,
   the Devanagari and Khmer clusters no Noto CJK subset has a glyph for, and the ideographs of every OTHER
   subset — and re-lay out every symbol tile. MEASURED (390×844, CPU ×4, a fresh phone boot over the replay
   cache): 166 TinySDF draws for 34 distinct glyphs; TinySDF was the largest single item of script in the boot
   (~0.8 s of the profile in `draw` and its distance transform). Narrowing the refresh took that to 144; most of
   the remaining repeats were the in-flight duplicates below (with both: 45). A glyph none of whose
   code points the new face covers is drawn by the same face as before, so it is kept — and when nothing is
   dropped the style is not told anything changed (no re-layout at all). */
function _covers(cover,id){
  if(!cover) return true;
  for(const ch of id){ const cp=ch.codePointAt(0);
    for(let i=0;i<cover.length;i++){ const r=cover[i]; if(cp>=r[0]&&cp<=r[1]) return true; } }
  return false;
}
/* ══ (mobile-heavy-work) ONE DRAW PER GLYPH, NOT ONE PER TILE THAT ASKED FOR IT ══════════════════════════════════
   MapLibre 6's GlyphManager caches a locally drawn glyph only when the draw has FINISHED
   (`glyph = glyphs[id] = await this._drawGlyph(…)`, src/render/glyph_manager.ts), and the draw awaits the
   rasteriser's `document.fonts.load` first. Every symbol tile that asks for the same character inside that
   window draws it again. MEASURED (390×844, CPU ×4, fresh phone boot over the replay cache): 대 and 日 drawn
   four times each within 150 ms (4169 / 4286 / 4306 / 4321 ms), all from `getGlyphs` of different tiles —
   144 TinySDF draws for 34 distinct glyphs (45 with this in: each glyph once, plus the redraws of the
   glyphs whose Noto subset arrived after them). So the request in flight is the one every later asker waits for:
   the same (stack, variant, id) is one promise until it settles. The answer handed back is the same object
   MapLibre would have built (getGlyphs only reads it). Installed on the class, once, so every style's
   manager — including one a later setStyle() makes — shares it. ⚠ Internal method of 6.x; if it is not there
   nothing is installed and MapLibre draws as it always did. */
const _glyphInflight=new WeakMap();
function _dedupeGlyphDraws(m){
  try{
    const gm=m&&m.style&&m.style.glyphManager; if(!gm) return false;
    const P=Object.getPrototypeOf(gm), orig=P&&P._getAndCacheGlyphsPromise;
    if(typeof orig!=='function') return false;
    if(orig.__imOnce) return true;
    const once=function(stack,id,variant){
      let fl=_glyphInflight.get(this); if(!fl){ fl=new Map(); _glyphInflight.set(this,fl); }
      const k=stack+'\u0001'+variant+'\u0001'+id, p=fl.get(k);
      if(p) return p;
      const q=orig.call(this,stack,id,variant);
      fl.set(k,q);
      const done=()=>{ if(fl.get(k)===q) fl.delete(k); };
      Promise.resolve(q).then(done,done);
      return q;
    };
    once.__imOnce=true; P._getAndCacheGlyphsPromise=once;
    _drawWithItsFace(P);
    return true;
  }catch(_){ return false; }
}
/* ══ (mobile-map-speed) A LOCAL GLYPH IS DRAWN ONCE, IN ITS OWN FACE — NOT IN THE FALLBACK AND THEN AGAIN ══════════
   「スマホ版で地図が遅すぎる」. MEASURED 2026-11-17 on production (390×844, DPR 3, CPU ×4, a phone user agent): a tour
   of six places in Japan, Korea and China drew 2,381 glyphs locally at 4.22 ms each — 10.0 s of main thread, more than
   any other single thing the app asks of the renderer while the map moves (CPU profile of a touch gesture: TinySDF
   10.5 % of the busy time, the frames themselves 56 %). 450 of them were the SAME character in the SAME face drawn a
   second time.
   THE CAUSE IS THE ORDER. The CJK faces are Google Fonts unicode-range subsets, and MapLibre's rasteriser awaits
   `document.fonts.load(font)` with NO TEXT — which, per the CSS Font Loading spec, loads only the subset that holds
   U+0020. So a character whose subset had not arrived was drawn in the system fallback; the subset then arrived
   (fetched by that very fillText), `loadingdone` fired, js/map-typography.js asked `_redrawLocalGlyphs` to drop
   every local glyph in its range, the glyph was drawn again and every symbol tile that used it was laid out again.
   So: the subset that holds THIS character is asked for first — `document.fonts.load(font, id)` with the rasteriser's
   own font string — and when it is there the glyph is drawn once, in the face it is meant to have. A glyph drawn while its face was loaded
   (`document.fonts.check(font, id)`) is marked, and `_redrawLocalGlyphs` keeps it: a face arriving cannot change it.
   ⚠ A FACE THAT IS NOT HERE YET DOES NOT HOLD THE LABEL. The wait is the platform's own answer to «how long may text
   stay invisible for its face»: the CSS Fonts 4 `font-display` block period, «100ms or less is recommended». A subset
   already loaded, in the HTTP cache (every later session) or arriving within that window is drawn once in its face;
   one that is not is drawn in the fallback as before, unmarked, and its arrival redraws it as before. `load()` rejecting
   (offline) takes the same fallback.
   ⚠ MEASURED BEFORE CHOOSING (2026-11-17, production, emulated 9 Mbit/s · 80 ms RTT, first visit): the 121 subsets a
   tour of Tokyo and Beijing fetches took 134 ms min, 2,337 ms median, 3,077 ms max — they share the link. A wait long
   enough to cover that would hold every first-visit label for seconds, which is the opposite of the request; so the
   window is the platform's, and the gain is in the sessions that already have the faces. Invalid if the CSS
   recommendation changes. Only this function uses it. */
const FACE_WAIT_MS=100;
/* the renderer's own bitmap class, which a kept glyph must be rebuilt as (getGlyphs calls `bitmap.clone()`). It is
   not exported, so it is taken from a glyph the manager already holds — the Latin ranges are parsed into it before any
   CJK label is drawn. None held yet: null, and the glyph is drawn as before. */
const _alphaCtor=new WeakMap();
function _alphaImage(gm){
  try{
    let A=_alphaCtor.get(gm); if(A) return A;
    for(const stack of Object.keys(gm.entries||{})){ const e=gm.entries[stack], gs=e&&e.glyphs;
      for(const v of Object.keys(gs||{})){ const tab=gs[v];
        for(const id of Object.keys(tab||{})){ const b=tab[id]&&tab[id].bitmap;
          if(b&&typeof b.clone==='function'&&typeof b.constructor==='function'){ A=b.constructor; _alphaCtor.set(gm,A); return A; } } } }
  }catch(_){}
  return null;
}
function _drawWithItsFace(P){
  try{
    const orig=P&&P._drawGlyph;
    if(typeof orig!=='function'||orig.__imFace) return;
    const fonts=(typeof document!=='undefined')?document.fonts:null;
    if(!fonts||typeof fonts.load!=='function'||typeof fonts.check!=='function') return;
    const faceIn=(font,id)=>{ try{ return fonts.check(font,id); }catch(_){ return false; } };
    const mark=(g)=>{ try{ Object.defineProperty(g,'__imFace',{value:true}); }catch(_){} return g; };
    const drawn=async function(entry,stack,id,fontFaceFamily){
      let font='', key='';
      try{ const r=await this._getTinySDF(entry,stack,id,fontFaceFamily); font=(r&&r.ctx&&r.ctx.font)||'';
        /* everything the bitmap is a function of (js/glyph-store.js) — the font string, the language, the canvas and the SDF parameters */
        if(font) key=[font,r.lang||'',r.size,r.buffer,r.radius,r.cutoff,id].join('\u0001'); }catch(_){ font=''; }
      /* (mobile-map-speed) drawn on this device before, in its own face: the same bitmap, without drawing it */
      if(key){ const A=_alphaImage(this), k=A&&await readGlyph(key);
        if(k&&k.d&&k.w*k.h===k.d.length){ try{ return mark({ id:k.id, bitmap:new A({width:k.w,height:k.h},k.d), metrics:k.m }); }catch(_){} } }
      if(font&&!faceIn(font,id)){
        let timer=0;
        try{ await Promise.race([fonts.load(font,id), new Promise((res)=>{ timer=setTimeout(res,FACE_WAIT_MS); })]); }catch(_){}
        clearTimeout(timer);
      }
      const g=await orig.call(this,entry,stack,id,fontFaceFamily);
      try{ if(g&&font&&faceIn(font,id)){ mark(g);
        const b=g.bitmap; if(key&&b&&b.data&&b.width*b.height===b.data.length) keepGlyph(key,{ id:g.id, w:b.width, h:b.height, d:b.data, m:g.metrics, t:Date.now() }); } }catch(_){}
      return g;
    };
    drawn.__imFace=true; P._drawGlyph=drawn;
  }catch(_){}
}
function _redrawLocalGlyphs(m,cover){
  try{
    const st=m&&m.style, gm=st&&st.glyphManager;
    if(!gm||!gm.entries||typeof gm.entries!=='object'||typeof m._update!=='function') return false;
    const local=(cp)=>{ try{ return typeof gm._charUsesLocalIdeographFontFamily==='function'&&gm._charUsesLocalIdeographFontFamily(cp); }catch(_){ return true; } };
    let dropped=0;
    for(const stack of Object.keys(gm.entries)){
      const e=gm.entries[stack]; if(!e||typeof e!=='object') continue;
      if(!e.glyphs||!e.ranges) return false;                    /* not the shape this was written against */
      let here=0;
      for(const v of Object.keys(e.glyphs)){ const tab=e.glyphs[v]; if(!tab) continue;
        for(const id of Object.keys(tab)){
          const cp=id.codePointAt(0), single=id.length===(cp>0xffff?2:1);
          const fromFile=v==='default'&&single&&e.ranges[Math.floor(cp/256)]===true&&!local(cp);
          const inItsFace=!!(tab[id]&&tab[id].__imFace)&&!!cover;   /* (mobile-map-speed) drawn in its own face: a face arriving cannot change it — a new FAMILY (no cover) still can */
          if(!fromFile&&!inItsFace&&_covers(cover,id)){ delete tab[id]; here++; }
        } }
      if(here||!cover){ delete e.tinySDF; delete e.ideographTinySDF; delete e.clusterTinySDFs; delete e.fontFaceTinySDFs; }
      dropped+=here;
    }
    if(!dropped&&cover) return true;                            /* the face changes nothing already drawn */
    _glyphInflight.delete(gm);                                  /* a draw begun with the old face is not shared onward */
    st._changed=true; st._glyphsDidChange=true; m._update(true);
    return true;
  }catch(_){ return false; }
}
  /* (module-graph) THE CUSTOM-LAYER KINDS ARE HANDED IN, NOT LOOKED UP. js/solid3d.js, js/limb-layer.js,
     js/orbit-points.js and js/aircraft-points.js each give this seam their factory when they are
     evaluated (`IntMapGeoEngine.provideLayerKind(name, make)`). The seam used to reach for them on
     window.IntMapModules — an edge no bundler could see, and one that could not be written as an
     import: the aircraft layer is lazy, and a static import here would put it in the start-up bundle.
     A kind nobody has provided yet answers false, exactly as the missing registry entry did. */
  const _kinds=Object.create(null);
  let _limbWhy='not-asked';   /* (daynight-air) the stage addLimb reached last — see layers.limbWhy */
  /* ══ THE RENDERER'S CAMERA — WHICH MAPLIBRE 6 NO LONGER HANGS ON THE MAP ══════════════════════
     v6's Map COMPOSES a Camera instead of extending one (its 6.0.0 changelog, and the v5→v6
     migration guide: «The internal `map.transform` property has been removed»). The transform the painter
     draws with is the camera's: the painter keeps none of its own (6.18: no `transform` key on it) and the map hands
     it the camera's as the second argument of every frame, `painter.render(style, this._camera.transform, …)` — since 6.19 `this._camera.projectedCamera`, see _TrView below
     (tests/maplibre-6-migration.spec.js ① watches one frame do so). Three things this adapter needs
     live only there:
       · the transform's matrices, its far plane and its camera distance — the limb, the sky's frame,
         the horizon reach, the eye geometry and the lifted projection below. None is public in any
         form; the Map's public getters forward to exactly this object (`getZoom(){ return
         this._camera.transform.zoom; }`).
       · the underground correction (`_raiseCameraByPitchAndZoom` since 6.13, see _UG_NAME), which is
         a CAMERA method: it is called as `this.<name>(tr)` with `this` the camera, so an override placed on
         the MAP — where #R179 put it under v5 — is never consulted, and it does not throw either.
       · `isEasing()`, which the Map no longer forwards: under v6 `m.isEasing` is undefined, and
         isAnimating() read «not animating» for every flyTo.
     So every read of them goes through these two, and nothing else in this file names `_camera`.
     Both answer null rather than throwing when the internal is gone, and eyePivotDiag() and the
     contract tests (tests/maplibre-6-migration-checks, tests/seam-coupling-and-camera-checks.test.mjs (#R179).spec) SAY so — a renamed internal
     must fail a test, not quietly turn a feature off (#R162). The transform is re-read on every
     call, never cached: a projection change REPLACES it (Camera.migrateProjection). */
  function _cam(m){ try{ const c=m&&m._camera; return (c&&typeof c==='object')?c:null; }catch(_){ return null; } }
  /* ══ (maplibre-619) …AND 6.19 HAS NO TRANSFORM AT ALL ═══════════════════════════════════════════
     6.19 removed geo/transform.ts and its projections: the camera is an IMMUTABLE CameraViewState that the
     camera's pure functions project (src/camera/), and every change replaces the state instead of writing
     into it. `camera.transform` and `_requestedCameraState` are gone, so the old `_tr` answered null and
     every reader below — the limb, the lifted projection, the horizon reach, the eye geometry, the wheel's
     spring, the look-up repair — turned itself off WITHOUT AN ERROR (the #R162 shape).
     _TrView is the one place that knows the new shape. It carries a state and answers the members those
     readers ask a transform for, from the renderer's OWN functions (src/vendor.js publishes them as
     window.maplibreglCamera — the very modules the renderer draws with, so nothing here re-derives a
     matrix). A clone is a new _TrView whose setters REPLACE its state (the probe the look-up repair
     judges); the live view's near/far setters go through the camera's own applyStateChange. Matrices and
     planes come from the camera as DRAWN (renderedProjectedCamera: on a globe, the vertical perspective
     while it renders and mercator once it has turned into it), which is what 6.18's globe transform
     forwarded to. */
  function _K(){ try{ const k=(typeof window!=='undefined')&&window.maplibreglCamera; return (k&&typeof k.projectCamera==='function')?k:null; }catch(_){ return null; } }
  class _TrView{
    constructor(cam,view,K){ this._c=cam; this.view=view; this._K=K; this._p=null; }
    get _pc(){ if(!this._p) this._p=this._K.projectCamera(this.view,this._c.context); return this._p; }
    get _r(){ return this._K.renderedProjectedCamera(this._pc); }
    get center(){ return this.view.center; }            get zoom(){ return this.view.zoom; }
    get elevation(){ return this.view.elevation; }      get tileSize(){ return this.view.tileSize; }
    get width(){ return this.view.width; }              get height(){ return this.view.height; }
    get fovInRadians(){ return this.view.fovInRadians; } get rollInRadians(){ return this.view.rollInRadians; }
    get pitch(){ return this._pc.pitch; }               get bearing(){ return this._pc.bearing; }
    get roll(){ return this._pc.roll; }                 get fov(){ return this._pc.fov; }
    get worldSize(){ return this._pc.worldSize; }       get cameraToCenterDistance(){ return this._r.cameraToCenterDistance; }
    get farZ(){ return this._r.farZ; }                  get nearZ(){ return this._r.nearZ; }
    get modelViewProjectionMatrix(){ return this._r.modelViewProjectionMatrix; }
    get inverseProjectionMatrix(){ return this._r.inverseProjectionMatrix; }
    get cameraPosition(){ return this._r.cameraPosition; }
    get centerOffset(){ return this._K.getCenterOffset(this.view); }
    get isGlobeRendering(){ return this._K.isGlobeRendering(this._pc); }
    get autoCalculateNearFarZ(){ return this.view.nearFarZOverride==null; }
    getProjectionDataForCustomLayer(applyGlobeMatrix){ const p=this._pc; return this._K.getCameraMath(p).getProjectionDataForCustomLayer(p,applyGlobeMatrix); }
    isPointOnMapSurface(pt,terrain){ const p=this._pc; return this._K.getCameraMath(p).isPointOnMapSurface(p,this._c.context.worldCoordinateHelper,pt,terrain); }
    applyConstrain(lngLat,zoom){ return this._K.applyConstrain(this.view,this._c.context,lngLat,zoom); }
    clone(){ return new _TrView(this._c,this.view,this._K); }
    _set(v){ this.view=v; this._p=null; }
    setPitch(p){ this._set(this._K.setPitch(this.view,p)); }
    setZoom(z){ this._set(this._K.setZoom(this.view,this._c.context,z)); }
    setCenter(ll){ this._set(this._K.setCenter(this.view,this._c.context,ll)); }
    setElevation(e){ this._set(this._K.setElevation(this.view,this._c.context,e)); }
    /* the live camera's depth range: a change of its state, applied the way MapLibre applies one */
    overrideNearFarZ(nearZ,farZ){ const K=this._K; this._c.applyStateChange((v)=>K.setNearFarZOverride(v,{nearZ,farZ})); this._p=null; }
    clearNearFarZOverride(){ const K=this._K; if(this._c.renderedState.nearFarZOverride==null) return; this._c.applyStateChange((v)=>K.setNearFarZOverride(v,null)); this._p=null; }
  }
  /* one view per state object: MapLibre hands back the SAME state while nothing changed, so a reader that
     caches by identity (_lifted) keeps working */
  const _views=new WeakMap();
  function _asTr(cam,view){
    const K=_K(); if(!(cam&&K&&view&&typeof view==='object')) return null;
    let w=_views.get(view); if(!w||w._c!==cam){ w=new _TrView(cam,view,K); _views.set(view,w); }
    return w;
  }
  /* `proposed`: the camera a gesture handler reads — the running proposal (what the renderer's own
     handlers read as `camera.proposedProjectedCamera`, projected from `_viewAsDrawn()`), else the camera
     as drawn (`renderedState`). */
  /* ══ (maplibre-619) "BEFORE" IS THE CAMERA DRAWN BEFORE THIS UPDATE — WHICH 6.19 NO LONGER IS THE MAP ══
     The hook and the look-up repair compare the proposal with the camera the map showed until now («was»).
     Under 6.18 the map's getters answered with the APPLIED transform, which this update had not touched yet.
     Under 6.19 they answer with `renderedState`, which is derived lazily from the camera's state — and the
     state already holds THIS update's proposal when the hook runs. So «was» read the new pitch, every frame
     looked like no tilt at all, the hook never held the eye, and a real tilt drag moved the viewpoint
     (measured on 6.19 before this: 358 m at z18, 184 km at z9, 24,000 km at z1.7 — tests/r179.spec.js).
     Every movement — a gesture frame, an animation frame, a jumpTo, a state change — asks the camera for the
     state to change through `getStateForUpdate()` first, so that is where the camera as drawn is still the
     one before the update: it is kept there, and _wasCamera() reads it. Installed and removed with the eye
     pivot (_installUnderGuard / _removeUnderGuard), like the rest of the repair. */
  let _drawnBefore=null;
  function _wasCamera(m){
    const v=_drawnBefore;
    if(v&&v.center&&isFinite(v.zoom)) return { lng:v.center.lng, lat:v.center.lat, zoom:v.zoom,
      pitch:v.pitchInRadians*180/Math.PI, bearing:v.bearingInRadians*180/Math.PI, elevation:+v.elevation||0 };
    const c=m.getCenter(); if(!c) return null;
    return { lng:c.lng, lat:c.lat, zoom:m.getZoom(), pitch:m.getPitch(), bearing:m.getBearing(),
             elevation:(m.getCameraTargetElevation?(+m.getCameraTargetElevation()||0):0) };
  }
  function _tr(m,proposed){ const c=_cam(m); try{
    if(!c) return null;
    const v=(proposed&&typeof c._viewAsDrawn==='function')?c._viewAsDrawn():c.renderedState;
    return _asTr(c,v);
  }catch(_){ return null; } }
  /* (#R207) every layer id with a registered `click` handler through the contract — see
     `events.onLayer` below. Module scope, not per-view: the answer is about the APP's wiring, and a
     style reload or an engine swap does not change which layers the app makes clickable. */
  const _clickOwnership=makeClickOwnership();
  /* ══ (#R210) …AND THE REGISTRY WAS ONLY HALF THE ANSWER ════════════════════════════════════════
     「地図上の他のものをクリックした際は、その下にある地名ラベルを同時にクリックした判定になること
      がある」was reported AGAIN after #R207. Re-read, #R207's `clickLayers()` only knows about
     owners that registered through `onLayer('click', id, …)`. The things that were still stealing a
     tap do not: live aircraft, satellites, the seismic station picker, the tsunami read-out, the
     terrain-water brush and the Street-View coverage probe all listen with a MAP-LEVEL
     `events.on('click')` and do their own hit test (js/data-layers.js `pickPlane` is not a layer
     query at all). No registry of layer ids can see those.
     So an owner may also say so directly: `claimClick(e)` records the DOM event it consumed, and
     `clickClaimed(e)` answers for that same DOM event. Identity, not a timer — every listener for
     one click gets the same `originalEvent`, and a stale claim can therefore never match a later
     click. The label side defers its popup by one microtask so it asks after the whole synchronous
     dispatch has run; see `_deferLabel` in js/map-ui.js. */
  /* ══ (quest-blind-everything) …AND A CLAIM IS PER CLICK, BUT SOME OWNERS OWN EVERY CLICK FOR A WHILE ══
     claimClick answers «I took THIS tap» after the fact, and only listeners that ask clickClaimed() honour it —
     the news dots, a volcano, a pin do not ask, so a quest's answer tap on a city also opened the news article
     under it (measured in production, 2026-10-04: «290 / 1000» and the Riyadh article, from one tap). A mode that
     owns the map's taps until it says otherwise (a place question waiting for its answer) is a different fact,
     and it belongs where every click handler already passes: the engine's own on / onLayer. `holdTaps(owner)`
     makes `owner` the only one whose click handlers run (a handler names its owner with the option
     `{ tapOwner }`); it returns the release, and a newer hold replaces an older one. Only 'click' is gated —
     hover, move and the map's own gestures are untouched, so the reader can still pan and zoom to find the place. */
  let _tapHolder=null;
  const _tapWrapped=new WeakMap();   /* handler → { owner → the gated handler the adapter holds } */
  function _holdTaps(owner){ const tok={ owner:String(owner||'') }; _tapHolder=tok; return ()=>{ if(_tapHolder===tok) _tapHolder=null; }; }
  function _tapsHeldBy(){ return _tapHolder?_tapHolder.owner:null; }
  function _gated(c,options){
    if(typeof c!=='function') return c;
    const owner=(options&&options.tapOwner)?String(options.tapOwner):'';
    let byOwner=_tapWrapped.get(c); if(!byOwner){ byOwner=new Map(); _tapWrapped.set(c,byOwner); }
    let g=byOwner.get(owner);
    if(!g){ g=function(ev){ if(_tapHolder&&_tapHolder.owner!==owner) return; return c.apply(this,arguments); }; byOwner.set(owner,g); }
    return g;
  }
  function _gatedOf(c,options){ const byOwner=(typeof c==='function')?_tapWrapped.get(c):null; if(!byOwner) return c;
    /* no owner named: the one gated copy this handler has (a handler registered under two owners must name the one it removes) */
    if(!options&&byOwner.size===1) return byOwner.values().next().value;
    const owner=(options&&options.tapOwner)?String(options.tapOwner):''; return byOwner.get(owner)||c; }
  let _claimedOE=null;
  function _claimClick(e){ try{ _claimedOE=(e&&e.originalEvent)||e||null; }catch(_){ _claimedOE=null; } }
  function _clickClaimed(e){ try{ const oe=(e&&e.originalEvent)||e||null; return !!(oe&&_claimedOE===oe); }catch(_){ return false; } }
  /* ══ THE RENDERER'S OWN CREDIT IS NEVER TURNED ON — IntMap draws the credit instead ══════════════
     MapLibre's AttributionControl writes the `attribution` of every source in use — strings that
     arrive inside remote TileJSON and style documents, not only ones this project wrote — into the
     page as `innerHTML = DOM.sanitize(html)`, and that sanitizer is bypassable in the pinned
     maplibre-gl (GHSA-jrc7-96c5-q579: it removes attributes while iterating the LIVE NamedNodeMap, so
     every second one survives — an `onerror` included). The fix exists only from 6.4.1, so the sink
     is closed here, at the one place a MapLibre view is constructed: `_newMap` decides the option for
     every caller, and a caller cannot turn it back on by passing `true` or `{compact:true}`.
     ⚠ A CREDIT IS A LICENCE TERM, so asking for the renderer's control is read as asking for A credit
     (`credit:true`, `attributionControl` truthy and `customAttribution` are the same wish) and gets
     IntMap's instead — built from text nodes and http(s) links only, never from markup.
     ⚠ It names what is DRAWN: the attribution of each source a visible layer (or the terrain) reads,
     deduplicated the way the renderer's control did, so switching a base switches the credit.
     Measured when written: js/compare.js and js/playground.js asked for `{compact:true}`; the primary
     view (js/app-body.js), the flight-sim minimap and harness pages already passed false.
     Lifts when: the pinned maplibre-gl carries the fix — and even then the credit stays ours unless
     somebody decides otherwise, because this one does not parse markup at all. */
  const _ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',copy:'©',reg:'®',middot:'·',ndash:'–',mdash:'—'};
  function _decodeEnt(s){ return String(s).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi,(m,k)=>{
    if(k[0]==='#'){ const n=(k[1]==='x'||k[1]==='X')?parseInt(k.slice(2),16):parseInt(k.slice(1),10);
      try{ return (n>0&&n<=0x10ffff)?String.fromCodePoint(n):m; }catch(_){ return m; } }
    const v=_ENT[k.toLowerCase()]; return v!=null?v:m; }); }
  /* absolute http(s) only — `javascript:`, `data:` and relative URLs have no business in a credit */
  function _creditHref(raw){ try{ const u=new URL(_decodeEnt(raw).trim()); return (u.protocol==='https:'||u.protocol==='http:')?u.href:null; }catch(_){ return null; } }
  /* An attribution string → [{text, href|null}]. This is NOT a sanitizer and does not need to be one:
     nothing it returns is ever parsed as markup (see _paintCredit), so a string it misreads can only
     become odd TEXT. Tags other than <a> contribute their text; script/style bodies are dropped. */
  const _CREDIT_SKIP={script:1,style:1,template:1,noscript:1,textarea:1,title:1,iframe:1,object:1,svg:1,math:1};
  function _creditParts(html){
    const s=String(html==null?'':html), out=[]; let i=0, href=null, skip=null;
    const push=t=>{ if(!t||skip) return; t=_decodeEnt(t); const last=out[out.length-1];
      if(last&&last.href===href) last.text+=t; else out.push({ text:t, href }); };
    while(i<s.length){
      const lt=s.indexOf('<',i);
      if(lt<0){ push(s.slice(i)); break; }
      push(s.slice(i,lt));
      const nx=s[lt+1]||'';
      if(!/[a-z\/!?]/i.test(nx)){ push('<'); i=lt+1; continue; }      /* "a < b" is text, as a browser reads it */
      let j=lt+1, q=null;
      for(;j<s.length;j++){ const c=s[j]; if(q){ if(c===q) q=null; } else if(c==='"'||c==="'") q=c; else if(c==='>') break; }
      const tag=s.slice(lt+1,j); i=j+1;
      if(j>=s.length) break;                                            /* an unterminated tag is dropped, not shown */
      const m=/^(\/?)([a-z][a-z0-9-]*)/i.exec(tag); if(!m) continue;    /* comments, doctypes, processing instructions */
      const name=m[2].toLowerCase();
      if(m[1]){ if(name==='a') href=null; if(skip===name) skip=null; continue; }
      if(skip) continue;
      if(_CREDIT_SKIP[name]){ if(!/\/\s*$/.test(tag)) skip=name; continue; }
      if(name==='a'){ const h=/(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(tag.slice(m[0].length));
        href=h?_creditHref(h[1]!=null?h[1]:h[2]!=null?h[2]:h[3]):null; continue; }
      if(name==='br') push(' ');
    }
    return out;
  }
  /* The only writer of a credit element: createElement / createTextNode / textContent — never innerHTML. */
  function _paintCredit(el,parts){
    const doc=el.ownerDocument||document;
    while(el.firstChild) el.removeChild(el.firstChild);
    for(const p of parts){
      if(p.href){ const a=doc.createElement('a'); a.href=p.href; a.target='_blank'; a.rel='noopener noreferrer'; a.textContent=p.text; el.appendChild(a); }
      else el.appendChild(doc.createTextNode(p.text));
    }
  }
  /* ══ A SOURCE'S DECLARED CREDIT IS CARRIED BY THE ENGINE, NOT BY WHICHEVER SOURCE CLASS KEEPS IT ══
     Both readers of a credit ask the SOURCE: `_drawnAttributions` reads `getSource(id).attribution`
     and js/map-recorder.js `drawnCredits` reads `getStyle().sources[id].attribution` (the postcard,
     the video). MapLibre keeps that key for tiled and GeoJSON sources, but a source PLACED BY
     `coordinates` (image / video / canvas) drops it — measured in maplibre-gl 6.11.2: ImageSource's
     constructor never reads `options.attribution`, its serialize() writes only type/url/coordinates,
     CanvasSource adds nothing, and the style spec for image and video has no `attribution` key, so
     validation REJECTS the whole source (`unknown property "attribution"`) and it is never added.
     So the Köppen raster (Beck et al., CC BY 4.0) and the night lights (#R196) declared a credit no
     reader could see. The rule is on the fact (the source is placed by coordinates and declared a
     credit), not on a list of ids: hand the renderer the spec it accepts, then give the created source
     the credit and make its serialisation say it.
     Lifts when: the pinned renderer keeps `attribution` on coordinate-placed sources — then the
     `s.attribution===a` branch below does nothing and this is a no-op. */
  function _addSourceCarryingCredit(m,id,d){
    const a=(d&&typeof d.attribution==='string'&&d.attribution)?d.attribution:null;
    if(!a||!Array.isArray(d.coordinates)){ m.addSource(id,d); return; }
    const spec=Object.assign({},d); delete spec.attribution;
    m.addSource(id,spec);
    const s=m.getSource(id); if(!s||s.attribution===a) return;
    s.attribution=a;
    const ser=s.serialize;
    if(typeof ser==='function') s.serialize=function(){ const o=ser.apply(this,arguments); return (o&&typeof o==='object')?Object.assign(o,{attribution:a}):o; };
  }
  /* what the renderer's control would have listed: sources read by a layer that is drawn at this zoom */
  function _drawnAttributions(mm,extra){
    let list=[].concat(extra==null?[]:extra).filter(x=>typeof x==='string');
    const seen=new Set();
    const add=id=>{ if(id==null||seen.has(id)) return; seen.add(id);
      const src=mm.getSource(id), a=src&&src.attribution; if(typeof a==='string'&&!list.includes(a)) list.push(a); };
    const z=mm.getZoom();
    for(const id of mm.getLayersOrder()){ const L=mm.getLayer(id); if(!L||!L.source) continue;
      const hidden=(typeof L.isHidden==='function')?L.isHidden(z):(mm.getLayoutProperty(id,'visibility')==='none');
      if(!hidden) add(L.source); }
    const t=mm.getTerrain&&mm.getTerrain(); if(t&&t.source) add(t.source);
    list=list.filter(e=>String(e).trim()).sort((a,b)=>a.length-b.length);
    return list.filter((a,i)=>!list.slice(i+1).some(b=>b.includes(a)));
  }
  function _mountCredit(mm,extra){
    const host=mm.getContainer(), doc=host.ownerDocument||document;
    const el=doc.createElement('div'); el.className='map-credit-view';
    el.style.cssText='position:absolute;right:0;bottom:0;z-index:calc(var(--z-inset) + 3);max-width:100%;box-sizing:border-box;padding:1px 7px;'+
      'border-top-left-radius:7px;font-size:10px;line-height:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'+
      'background:var(--card-bg,rgba(255,255,255,0.72));color:var(--text-muted,#555);pointer-events:auto;';
    el.hidden=true; host.appendChild(el);
    let key=null, queued=false;
    const update=()=>{ queued=false; if(!mm) return;
      let list=[]; try{ list=_drawnAttributions(mm,extra); }catch(_){ return; }   /* no style yet: the next styledata repaints */
      const k=list.join('\u0000'); if(k===key) return; key=k;
      const parts=[]; list.forEach((a,n)=>{ if(n) parts.push({ text:' | ', href:null }); parts.push(..._creditParts(a)); });
      _paintCredit(el,parts); el.hidden=!list.length; };
    const soon=()=>{ if(queued) return; queued=true; setTimeout(update,0); };
    ['styledata','sourcedata','terrain','moveend'].forEach(ev=>{ try{ mm.on(ev,soon); }catch(_){} });
    soon();
    return { el, update, remove(){ mm=null; try{ el.remove(); }catch(_){} } };
  }
  /* ══ A WHEEL NOTCH MOVES THE ZOOM'S TARGET, NOT THE ZOOM'S CLOCK (map-motion) ═══════════════════
     「地図の挙動を Google Earth 並に滑らかにしたい」 — measured with scripts/map-motion.mjs on eight
     notches 45 ms apart: the zoom speed frame by frame went 3.9 3.8 0.9 3.9 4.5 4.5 1.6 0.7 3.0 …, a
     sawtooth with one near-stop per notch (frame-to-frame change of speed 0.55–0.71 of the mean speed).
     The renderer's ScrollZoomHandler (maplibre-gl 6.11.2) restarts a 200 ms bezier from the CURRENT
     zoom at every notch, with its clock started at the notch's timestamp — so the frame that consumes a
     notch begins a new curve at its slow end, and the curve's own "continuity" (`_smoothOutEasing`)
     matches a slope, not the distance that curve now has to cover.
     ⚠ WHAT STAYS THE RENDERER'S: how far a notch zooms (`_targetZoom`: the wheel rate, the sigmoid,
     the constraints, the zoom snap), the point under the cursor (`around`), the trackpad path, the
     start/end events and every interaction with other handlers. What is replaced is ONLY how the
     displayed zoom travels to that target on a mouse wheel: a critically damped spring, integrated
     per frame from the real frame time, whose velocity carries across notches. A notch from rest
     starts at the spring's full speed (x(t) = D·e^(−ωt), i.e. the same immediate answer the bezier
     gave); a notch mid-flight changes the ACCELERATION, never the speed, so there is no stop.
     ω = 0.02 /ms: a single notch is 95 % there in 150 ms (the stock curve took 200), eight notches
     settle 150 ms after the last one. Simulated against the measured cadence: evenness 0.10 vs 0.6.
     ⚠ The handler finishes on its own clock: the frame its curve ends on asks the handler manager for a
     200 ms timeout (`res.timeout`) whose token is `_finishWait`, and the timeout is ignored once the
     handler no longer holds that token (maplibre-gl 6.18 ScrollZoomHandler.onTimeout). While the spring
     has not arrived, the end is postponed by withdrawing both — the request and the token — and keeping
     the gesture open; the frame the spring arrives on lets the stock finish through unchanged.
     Lifts when: the pinned renderer's wheel path is velocity-continuous by itself (then `renderFrame`
     or `_targetZoom` will have changed shape and the guard below declines to install). */
  const WHEEL_SPRING_W=0.02;
  function _springStep(z,v,target,w,dt){   /* exact critically-damped step, x = z − target */
    const x0=z-target, c=v+w*x0, e=Math.exp(-w*dt), x=(x0+c*dt)*e;
    return [target+x, (c-w*(x0+c*dt))*e];
  }
  function _smoothWheel(mm){
    const sz=mm&&mm.scrollZoom;
    if(!sz||sz.__imSpring||typeof sz.renderFrame!=='function'||!('_targetZoom' in sz||'_delta' in sz)) return false;
    sz.__imSpring=true;
    const stock=sz.renderFrame, stockReset=sz.reset;
    let z=null, v=0, lastOut=null, lastT=0, lastTarget=null;
    /* the RENDERER'S clock, the one its own wheel and ease read — so a frozen clock (maplibregl.setNow,
       which tests/map-motion.spec.js steps frame by frame) freezes the spring with them */
    const clock=()=>{ try{ return maplibregl.now(); }catch(_){} try{ return performance.now(); }catch(_){ return Date.now(); } };
    /* ══ THE ZOOM FOLLOWS THE CURSOR FOR AS LONG AS IT RUNS ══════════════════════════════════════════════
       「スクロールでズームし続けている途中でカーソルを動かしたら、新しいカーソル位置を起点にズームする」. The stock handler reads
       the cursor ONCE, in `_start` (maplibre-gl 6.19 scroll_zoom.ts: `this._aroundPoint = pos`, reached only while the
       gesture is not already `_active`), and every later notch merely adds to `_delta`. Stock, that is a 200 ms window;
       with the spring above the gesture is held open until the zoom has ARRIVED (about a second after a hard flick), so the
       fixed anchor became a visible defect: the cursor moves and the map keeps zooming into where it WAS. A pointer move
       says nothing to the handler (it is not a wheel event), so the position is tracked here, on the canvas, and handed to
       the handler as its anchor on every frame of a running gesture. Not applied to a centre-anchored zoom
       (`_aroundCenter`), whose anchor is not the cursor. */
    let cur=null;
    try{ const cv=mm.getCanvas&&mm.getCanvas(); if(cv&&cv.addEventListener){
      const at=(e)=>{ try{ const r=cv.getBoundingClientRect(); cur={x:e.clientX-r.left-cv.clientLeft,y:e.clientY-r.top-cv.clientTop}; }catch(_){} };
      cv.addEventListener('mousemove',at,{passive:true}); cv.addEventListener('wheel',at,{passive:true,capture:true});
    } }catch(_){}
    sz.renderFrame=function(){
      if(cur&&this._active&&!this._aroundCenter&&this._aroundPoint&&typeof this._aroundPoint.x==='number'){
        const p=this._aroundPoint; if(p.x!==cur.x||p.y!==cur.y){ try{ this._aroundPoint=new p.constructor(cur.x,cur.y); }catch(_){ this._aroundPoint={x:cur.x,y:cur.y}; } }
      }
      const res=stock.apply(this,arguments);
      if(!res||this._type!=='wheel'){ if(!this._active) z=null; return res; }
      const tr=_tr(mm,true);   /* the transform the handler itself just measured its zoomDelta against */
      if(!tr||typeof this._targetZoom!=='number'||!isFinite(tr.zoom)) return res;
      const target=this._targetZoom, t=clock();
      /* a notch moved where the wheel is going. ⚠ Not every change: on the globe the handler shifts its
         target by the latitude's zoom correction EVERY frame (measured: 75 announcements for 16 notches),
         and each one would replace the warm queue — a destination is a tile set, and 0.05 of a zoom
         level does not change one. */
      if(lastTarget==null||Math.abs(target-lastTarget)>0.05){ lastTarget=target; _announceDestination(mm); }
      if(z==null){ z=tr.zoom; v=WHEEL_SPRING_W*(target-z); lastT=t; }
      else if(lastOut!=null) z+=tr.zoom-lastOut;      /* someone else moved the zoom (globe latitude, a clamp) */
      const dt=Math.min(250,Math.max(0,t-lastT)); lastT=t;   /* the step is exact for any dt; the cap only bounds a stall's catch-up */
      [z,v]=_springStep(z,v,target,WHEEL_SPRING_W,dt);
      const arrived=Math.abs(target-z)<1e-3&&Math.abs(v)<1e-5;
      if(arrived){ z=target; v=0; }
      res.zoomDelta=z-tr.zoom; lastOut=z; this._lastExpectedZoom=z;
      if(!arrived){
        /* the stock handler may have just declared the gesture over: keep it open one frame more */
        if(res.timeout&&res.timeout.token===this._finishWait){ delete res.timeout; delete this._finishWait; }
        this._active=true; this._needsRerender=true; res.needsRenderFrame=true;
      } else if(!res.needsRenderFrame){ z=null; lastOut=null; lastTarget=null; }
      return res;
    };
    if(typeof stockReset==='function') sz.reset=function(){ z=null; lastOut=null; lastTarget=null; v=0; return stockReset.apply(this,arguments); };
    return true;
  }
  /* ══ THE GLIDE AFTER A DRAG STARTS AT THE SPEED THE DRAG WAS RELEASED AT (map-motion) ═══════════
     Measured (scripts/map-motion.mjs, a 60 Hz drag at ~1 px/ms, desktop mouse and phone finger alike):
     the camera's speed the frame after release was 0.07–0.24 of its speed the frame before — the map
     BRAKES as the finger lifts and then glides. That is the renderer's inertia arithmetic
     (handler_inertia.ts, maplibre-gl 6.11.2), not a choice anyone made here: the glide's speed is
     `release speed × linearity` (0.3), and the ease that carries it starts at `amount·f′(0)/duration`
     with `amount = speed·duration/2`, so its first speed is `release × linearity × f′(0)/2`. With the
     stock easing (bezier(0,0,0.3,1), f′(0) = 1/0.3) that is half the release speed, before any
     sampling loss. Velocity continuity is the one condition `linearity × f′(0) = 2`.
     ⚠ SO NOTHING HERE IS A TASTE NUMBER. The easing is a decaying exponential — momentum as it decays
     on a phone or in Google Earth — normalised to land exactly at t = 1, with k = 4 (the speed at the end
     is e⁻⁴ ≈ 2 % of the start, below a pixel per frame for any glide); `linearity` is then DERIVED as
     2/f′(0). The duration law is the renderer's own (`deceleration` 2500 px/s², unchanged), so a glide
     lasts exactly as long as it always did; it now starts at the speed it was released at instead of
     half of it, and so travels ~1.6× as far. `maxSpeed` keeps the same largest RELEASE speed carried
     at full speed (1400/0.3 ≈ 4,667 px/s), restated for the new linearity.
     The reader's two Settings sliders («Pan» and «Inertia», js/wheel-zoom.js) scale this: Pan
     multiplies the carried speed, Inertia the glide's length (0 = stop on release). ⚠ They had been
     saved and restored but applied to NOTHING since the gesture calls moved behind this file —
     `input.set('dragPan',true)` takes no options, and MapLibre's `enable()` without options RESETS
     the inertia to its defaults. That second fact is why the options live HERE, on the view: every
     `dragPan` enable in this file passes them, so a tool that suspends and restores the pan cannot
     drop the glide (js/wheel-zoom.js used to re-assert on the first `idle` for exactly that reason). */
  const GLIDE_K=4, GLIDE_DECEL=2500, GLIDE_STOCK_LIN=0.3, GLIDE_STOCK_MAX=1400;
  const _glideEase=(t)=>(1-Math.exp(-GLIDE_K*t))/(1-Math.exp(-GLIDE_K));
  const GLIDE_SLOPE0=GLIDE_K/(1-Math.exp(-GLIDE_K));   /* f′(0) of the easing above */
  function _glideOptions(o){
    const speed=Math.max(0.25,Math.min(3,(o&&isFinite(+o.speed))?+o.speed:1));
    const length=Math.max(0,Math.min(1.5,(o&&o.length!=null&&isFinite(+o.length))?+o.length:1));
    const lin=speed*2/GLIDE_SLOPE0;
    if(length<=0.02) return { linearity:lin, easing:_glideEase, deceleration:GLIDE_DECEL, maxSpeed:0 };   /* stop on release */
    return { linearity:lin, easing:_glideEase, deceleration:GLIDE_DECEL/length, maxSpeed:GLIDE_STOCK_MAX*lin/GLIDE_STOCK_LIN };
  }
  function _applyGlide(mm,o){
    if(!mm||!mm.dragPan) return false;
    mm.__imGlide=_glideOptions(o);
    try{ if(mm.dragPan.isEnabled&&mm.dragPan.isEnabled()) mm.dragPan.enable(mm.__imGlide); }catch(_){ return false; }
    return true;
  }
  /* ══ THE RELEASE: ONE GLIDE FOR PAN AND ZOOM, ANCHORED AT THE LAST FRAME THE FINGER MOVED (map-motion) ══
     Measured in the renderer's own time (tests/map-motion.spec.js `virtualRun`), a pinch released at
     2.25 zoom/s went on at 0.49 — 22 % — for 76 ms and stopped; a pan released at 0.80 px/ms went on
     at 0.46. Three causes, all in the renderer's HandlerInertia._onMoveEnd (maplibre-gl 6.11.2), and
     _glideOptions above had fixed only the pan half of the first:
       ① the ZOOM glide reads module constants nobody can pass (`defaultZoomInertiaOptions`:
          linearity 0.3, bezier(0,0,0.3,1), deceleration 20 zoom/s²) — the same half-speed start the
          pan had, and an unreachable one;
       ② the release speed is measured over `now − first entry`, which includes the gap between the
          last frame the finger moved the map and the release event — a speed biased low by that gap;
       ③ the glide's clock starts at the release, so the first frame it draws is at t ≈ 0 and does not
          move: one frame standing still between the gesture and its glide (the "0.00" in every trace).
     So the release is computed here, from the renderer's own inertia buffer, for pan AND zoom alike:
       · speed = movement between the first and LAST entry over the time between them (②);
       · ONE law for both: the glide lasts `speed / deceleration` (the renderer's law, in pixels). A zoom
         speed is turned into pixels as the speed of a point half a canvas-width from the pinch centre
         (ln 2 · w/2 px per zoom/s) — on a 375 px phone that makes the zoom deceleration 19.3 zoom/s²,
         the renderer's own 20 to within 4 %, and on a 1280 px desktop 5.6;
       · the one easing (_glideEase) with linearity × f′(0) = 2, so both start at the release speed (①);
       · and the glide is anchored at the last frame the finger moved: the easing is shifted by that
         gap, so the first frame it draws already carries on (③). That gap is capped at ONE frame: a
         moving finger reports every frame, so a longer gap is a finger that had stopped, and carrying
         the map through it would jump (measured with a 33 ms gap: a first glide frame 4.7× the release
         speed).
     Pan and zoom share one duration (the renderer's own compromise — one ease, one easing): the longer
     of the two, with each amount set so its start speed is still its release speed.
     The renderer's selection of entries (BUFFER_CUTOFF 160 ms, VELOCITY_WINDOW 60 ms) is restated
     here; tests/map-motion-checks.test.mjs reads both numbers back out of the installed source.
     «Inertia 0» (`maxSpeed:0`) stops both. */
  const INERTIA_CUTOFF_MS=160, INERTIA_WINDOW_MS=60, LN2=Math.LN2, FRAME_MS=1000/60, DRAG_ANNOUNCE_MS=100;
  /* the entries a release speed is measured over: the renderer's window (the last two entries, and any
     inside VELOCITY_WINDOW) and at least three frames of it — entries are stamped with the FRAME that
     applied them, so when two input events land in one frame a two-entry window reads twice the speed
     (measured: 1,530 px/s for a finger moving at 800). Three frame intervals bound that to a third. */
  function _inertiaWindow(buf,t){
    let first=Math.max(0,buf.length-2); while(first>0&&buf[first-1].time>=t-INERTIA_WINDOW_MS) first--;
    while(first>0&&buf.length&&buf[buf.length-1].time-buf[first].time<3*FRAME_MS) first--;
    return buf.slice(first);
  }
  /* the renderer's HandlerInertia, held by its HandlerManager — `Map._handlerManager` since maplibre-gl
     6.18 (`_handlers` before; tests/map-motion-checks ④ reads the field's name out of the installed
     source). The one reader of it: both the release and the drag's destination ask here. */
  const _inertiaOf=(mm)=>{ const H=mm&&mm._handlerManager; return (H&&H._inertia)||null; };
  function _glideRelease(mm){
    const I=_inertiaOf(mm);
    if(!I||I.__imGlide||typeof I._onMoveEnd!=='function'||!Array.isArray(I._inertiaBuffer)) return false;
    I.__imGlide=true;
    const stock=I._onMoveEnd;
    const clock=()=>{ try{ return maplibregl.now(); }catch(_){ return performance.now(); } };
    I._onMoveEnd=function(panOpts){
      const g=(panOpts&&typeof panOpts==='object'&&panOpts.easing===_glideEase)?panOpts:null;
      if(!g) return stock.apply(this,arguments);           /* someone else's options: the renderer's own answer */
      const t=clock(), buf=this._inertiaBuffer;
      while(buf.length&&t-buf[0].time>INERTIA_CUTOFF_MS) buf.shift();
      const E=_inertiaWindow(buf,t);
      if(E.length<2||g.maxSpeed===0){ this.clear(); return undefined; }   /* nothing to carry, or «stop on release» */
      const t0=E[0].time, t1=E[E.length-1].time, span=t1-t0;
      if(!(span>0)) return stock.apply(this,arguments);
      let zoom=0, px=0, py=0;
      for(const {settings:s} of E.slice(1)){ zoom+=s.zoomDelta||0; if(s.panDelta){ px+=s.panDelta.x; py+=s.panDelta.y; } }
      const gap=Math.min(FRAME_MS,Math.max(0,t-t1));   /* one frame at most: longer is a finger that had stopped moving */
      const lin0=2/GLIDE_SLOPE0, lin=g.linearity;             /* `lin` carries the reader's «Pan» factor */
      const panMag=Math.hypot(px,py);
      const vPan=Math.min(panMag/(span/1000), g.maxSpeed/lin);  /* px/s, the release speed (capped as the renderer caps it) */
      let w=0; try{ w=mm.getCanvas().clientWidth||mm.getContainer().clientWidth||0; }catch(_){}
      const decZ=(w>0)?g.deceleration/(LN2*w/2):20;           /* the same law, in zoom units */
      const vZoom=zoom/(span/1000);                             /* zoom/s, signed */
      const Tpan=panMag?vPan/g.deceleration:0, Tzoom=zoom?Math.abs(vZoom)/decZ:0, T=Math.max(Tpan,Tzoom);
      if(!(T>0)) return stock.apply(this,arguments);
      /* the pan, by the renderer (its centre/offset arithmetic is per projection), told the duration T.
         It computes speed = min(|pan|·L/(now−t0), maxSpeed), duration = speed/(deceleration·L) and
         amount = speed·duration/2. With L = lin·(now−t0)/span its speed is vPan·lin (② undone), and the
         deceleration below makes its duration T. The zoom it would have glided is replaced outright. */
      const L=lin*(t-t0)/span;
      const res=stock.call(this, Object.assign({},g,{ linearity:L, maxSpeed:g.maxSpeed,
        deceleration:panMag?(vPan*lin)/(T*L):g.deceleration }));
      if(!res) return res;
      if(zoom){
        const snap=(typeof mm.getZoomSnap==='function')?mm.getZoomSnap():0;
        if(!(snap>0)) res.zoom=mm.getZoom()+vZoom*lin0*T/2;     /* amount = speed·T/f′(0) — the start speed is vZoom */
      }
      const D=T*1000, start=gap/D;
      res.duration=Math.max(1,D-gap);
      res.easing=(p)=>_glideEase(start+p*(1-start));   /* already `start` of the way at the first frame (③) */
      return res;
    };
    return true;
  }
  /* ══ WHERE THE CAMERA IS GOING (map-motion) ═════════════════════════════════════════════════════
     A moving camera often already knows where it will stop: the wheel's spring has a target zoom and
     an anchor; an ease or a flight (the glide after a pinch or a drag, a double click, Atlas's flyTo)
     was handed its end. Tiles that are wanted THERE can be fetched now; tiles of the levels the zoom
     merely passes through cannot be looked at. js/sat-proto.js holds the satellite requests of a
     changing zoom (#R205) and, measured, that hold was where the blur of a wheel zoom came from (the
     level the wheel was going to stop at was held like the ones it passed): it asks this instead.
     Answered from what the renderer was told — the ease's own options, recorded as they are given, and
     the wheel handler's target — and forgotten on `moveend`. null when the end is not known (a finger
     still on the glass). */
  function _destOf(mm,zoom,center,around){
    try{
      const z0=mm.getZoom(), z1=isFinite(zoom)?+zoom:z0;
      let c=null;
      if(center!=null){ const L=maplibregl.LngLat.convert(center); c=[L.lng,L.lat]; }
      else if(around!=null){
        /* the anchor keeps its screen position: in mercator, C′ = A + (C − A)·2^(z0−z1) */
        const MC=maplibregl.MercatorCoordinate, A=MC.fromLngLat(maplibregl.LngLat.convert(around)), C=MC.fromLngLat(mm.getCenter()), k=Math.pow(2,z0-z1);
        const L=new MC(A.x+(C.x-A.x)*k, A.y+(C.y-A.y)*k).toLngLat(); c=[L.lng,L.lat];
      } else { const L=mm.getCenter(); c=[L.lng,L.lat]; }
      const cv=mm.getCanvas();
      return { zoom:z1, center:c, size:[cv.clientWidth||0, cv.clientHeight||0] };
    }catch(_){ return null; }
  }
  function _trackDestination(mm){
    if(!mm||mm.__imDest!==undefined) return;
    mm.__imDest=null;
    for(const name of ['easeTo','flyTo']){
      const raw=mm[name]; if(typeof raw!=='function') continue;
      mm[name]=function(o){ try{ if(o&&(o.zoom!=null||o.center!=null)){ mm.__imDest=_destOf(mm,o.zoom,o.center,o.around); _announceDestination(mm); } }catch(_){} return raw.apply(this,arguments); };
    }
    try{ mm.on('moveend',()=>{ mm.__imDest=null; }); }catch(_){}
    /* while a drag goes on, its destination moves with it: announced at most every DRAG_ANNOUNCE_MS
       (a destination is a tile set; ~6 frames is under a tile's travel at any speed the glide caps) */
    let last=0;
    try{ mm.on('drag',()=>{ const t=performance.now(); if(t-last<DRAG_ANNOUNCE_MS) return; last=t; _announceDestination(mm); }); }catch(_){}
  }
  /* a destination that has just become known is announced once, to the subscribers of
     `camera.onDestination(fn)` — js/sat-proto.js warms its tiles from it. ⚠ A capability of THIS view,
     not a renderer event name: an `events.on('…')` subscription is a promise every engine must be able
     to keep (tests/engine-cesium-adapter-checks R181 ③), and Cesium has no wheel spring and no recorded
     ease to name a destination from — so it offers no `onDestination`, and the facade says so (false). */
  function _announceDestination(mm){ const subs=mm&&mm.__imDestSubs; if(!subs) return;
    for(const fn of subs){ try{ fn(); }catch(_){} } }
  /* a finger still dragging (no zoom change) has a destination too: where its glide would carry the map
     if it lifted now — the same speed, law and amount _glideRelease would use. During a pinch there is
     none: its glide is short, and naming the level it is passing would release the fetches the zoom
     gate exists to hold. */
  function _dragDestination(mm){
    try{
      const I=_inertiaOf(mm), g=mm.__imGlide;
      if(!I||!g||g.maxSpeed===0||!mm.dragPan||!mm.dragPan.isActive()) return null;
      const t=maplibregl.now(), buf=(I._inertiaBuffer||[]).filter((e)=>t-e.time<=INERTIA_CUTOFF_MS);
      const E=_inertiaWindow(buf,t); if(E.length<2) return null;
      const span=E[E.length-1].time-E[0].time; if(!(span>0)) return null;
      let px=0, py=0, zoom=0;
      for(const {settings:s} of E.slice(1)){ zoom+=s.zoomDelta||0; if(s.panDelta){ px+=s.panDelta.x; py+=s.panDelta.y; } }
      if(zoom) return null;
      const mag=Math.hypot(px,py); if(!mag) return null;
      const v=Math.min(mag/(span/1000), g.maxSpeed/g.linearity), T=v/g.deceleration, A=v*g.linearity*T/2;
      const cv=mm.getCanvas(), w=cv.clientWidth||0, h=cv.clientHeight||0;
      const ll=mm.unproject([w/2-px/mag*A, h/2-py/mag*A]);
      return _destOf(mm,mm.getZoom(),ll,null);
    }catch(_){ return null; }
  }
  function _destination(mm){
    if(!mm) return null;
    const dd=_dragDestination(mm); if(dd) return dd;
    try{ const sz=mm.scrollZoom;
      if(sz&&sz.__imSpring&&sz._type==='wheel'&&typeof sz._targetZoom==='number'&&(sz._active||sz._zooming))
        return _destOf(mm,sz._targetZoom,null,sz._aroundPoint?mm.unproject(sz._aroundPoint):null); }catch(_){}
    return mm.__imDest||null;
  }
  /* the contract's projection MODE → MapLibre's projection spec. One mapping, read by setProjection and by
     _newMap (a view CREATED in a mode). Unknown values fall back to mercator. */
  function _projSpec(mode){ return (mode==='globe-true')?{type:'vertical-perspective'}:(mode==='globe')?{type:'globe'}:{type:'mercator'}; }
  /* (opening-projection) `projection` is a contract MODE ('flat' | 'globe' | 'globe-true'), written into the
     style the view is BUILT with rather than set after. A view built Mercator with renderWorldCopies:false
     clamps its `center` on the first resize (±84.78° at z1.7 on an 880-px canvas — js/map-projection.js
     openingProjection has the measurement), and a later switch to the globe keeps the clamped centre;
     MapLibre leaves the centre alone when the construction style declares the globe. A style that already
     names a projection keeps it; 'globe-true' the renderer cannot honour opens as the plain globe, the
     same fallback setProjection makes. */
  function _builtInProjection(opts){
    if(opts.projection==null) return;
    let mode=opts.projection; delete opts.projection;
    if(mode==='globe-true'&&!MAPLIBRE_CAPS.globeAllZooms) mode='globe';
    if(opts.style&&typeof opts.style==='object'&&!opts.style.projection) opts.style=Object.assign({},opts.style,{projection:_projSpec(mode)});
  }
  /* THE ONE `new maplibregl.Map` in the project (tests/maplibre-attribution-xss-checks.test.mjs) */
  function _newMap(o){
    const opts=Object.assign({},o||{});
    _builtInProjection(opts);   /* (opening-projection) built in the projection it opens in — see above */
    const wantCredit=!!(opts.credit||opts.attributionControl||opts.customAttribution), extra=opts.customAttribution;
    delete opts.credit; delete opts.customAttribution; opts.attributionControl=false;
    const mm=new maplibregl.Map(opts);
    if(!_dedupeGlyphDraws(mm)){ try{ mm.once('styledata',()=>_dedupeGlyphDraws(mm)); }catch(_){} }
    try{ _smoothWheel(mm); }catch(_){}   /* (map-motion) the wheel's zoom travels on a spring — see above */
    try{ _applyGlide(mm,null); }catch(_){}   /* (map-motion) …and a drag's glide starts at its release speed */
    try{ _glideRelease(mm); }catch(_){}      /* (map-motion) …and a pinch's too, with no standing frame */
    try{ _trackDestination(mm); }catch(_){}  /* (map-motion) where an ease is going — see _destination */
    let credit=null; if(wantCredit){ try{ credit=_mountCredit(mm,extra); }catch(_){} }
    return { mm, credit };
  }
  /** @type {import('../types/geo-engine').GeoEngineCapabilities} */ const MAPLIBRE_CAPS={ engine:'maplibre', globe:true, flat:true, terrain3d:true, freeCamera:true, pitchBeyond90:true,
    rasterLayers:true, vectorLayers:true, geojson:true, terrainElevation:true, markers:true, opacity:true, projection:true,
    /* (#R170) real-scale metric extrusion (base/height in metres) — what the Measure ▸ 3-D volume tool needs */
    extrusion3d:true,
    /* (#R173) can the renderer draw a CLOSED body — a floor, and an interior that is filled rather
       than hollow? `extrusion3d` cannot: fill-extrusion is a lid and walls with no downward face at
       all, which is why 「下の面は色がついていない・多面体内部の空間も無色」 could not be answered by
       adding more extrusions. MapLibre can, through a custom GL layer (js/solid3d.js). */
    solid3d:true,
    /* (#R202) can the renderer put an object at a real ALTITUDE — in orbit, not on the ground?
       MapLibre can, through the same custom-layer contract solid3d uses: v5's shader prelude offers
       projectTileFor3D(mercatorXY, metres) and it is correct on the globe as well as on the flat map
       (js/orbit-points.js). An engine that cannot must say so rather than draw the ground point. */
    orbit3d:true,
    /* (#R341) TENS OF THOUSANDS of oriented, self-animating glyphs, from buffers the caller already
       holds in GPU layout. Distinct from orbit3d (which takes a LIST and packs it per tick — the
       pack loop is the cost at 50,000) and from `markers` (one DOM node each). Why, and the buffer
       shape: js/aircraft-points.js. */
    aircraftCloud:true,
    /* 3D Tiles (Cesium3DTileset) — photogrammetry / city-model meshes the engine streams and levels itself. MapLibre has no such primitive: its `fill-extrusion` is a flat-roofed prism, not a mesh. */
    tiles3d:false,
    /* (#R171) A CURVED EARTH AT EVERY ZOOM. Declared separately from `globe` because in MapLibre they are
       NOT the same thing: its `globe` projection is DEFINED as vertical-perspective at low zoom and plain
       MERCATOR from z≈12 up. Measured on this app (bow of the ±60° parallel, px): z10 741 → z11 753 →
       z12 0 → z15 0, i.e. flat.
       (#R172) …and the answer for MapLibre is FALSE. #R171 set this to true and pointed the flight sim at
       'globe-true' (vertical-perspective); the cockpit then rendered NOTHING — a white void where the world
       should be. Measured with the flight camera FROZEN (z15.2, pitch 90.6, 9 s settle, same frame, A/B/A/B):
       'globe' draws the full terrain, coastline and sky; 'vertical-perspective' draws no ground at all. Away
       from the sim the same projection renders correctly at z14 with 3-D terrain OFF, and loses roads/labels
       with it ON — so the incompatibility is CURVED PROJECTION × 3-D TERRAIN, and a flight simulator cannot
       give up terrain. Pushing the crossover up instead of naming the projection ('globe' as an explicit
       ['interpolate',…,17,'vertical-perspective',18,'mercator']) blanks it in exactly the same way, so this
       is the regime, not the spelling. Hence: this renderer CAN be a globe, but not at cockpit zoom with a
       DEM on it, and setProjection('globe-true') below refuses rather than blanking the map. */
    globeAllZooms:false,
    /* (#R171) the renderer's true tilt range, in degrees, for the "unlimited tilt" setting to be honest about.
       MEASURED, not assumed: setMaxPitch accepts ≤180 and throws "maxPitch must be less than or equal to 180"
       above it; setMinPitch throws below 0. 0-180 is therefore the whole of camera tilt — straight down,
       through the horizon, to straight up — and anything beyond it is the same direction with the bearing
       turned around (which is exactly how the wrap in js/map-extras.js keeps tilting past the end). */
    tiltRange:[0,180],
    /* (#R171) the eye's own altitude above sea level (see cameraAltitude below) */
    cameraAltitude:true,
    /* (#R172) the engine can READ the viewpoint's position and PUT IT BACK (eyePosition/setEye), which is
       what "tilting must not move the viewpoint" needs: MapLibre's pitch orbits the eye around the map
       centre, so leaning from 78° to 120° swings the eye from +3,385 m to −8,140 m — it goes under the
       world. An engine without this pair cannot honour the unlimited-tilt setting's promise. */
    eyeControl:true,
    /* (#R184) IS THE CAMERA A POSITION, OR IS IT DERIVED? A different question from eyeControl, and
       the flight simulator is where the difference bites. MapLibre's camera is a CENTRE + zoom +
       pitch + bearing; the eye is a consequence of those four, and putting the eye somewhere exact
       means solving backwards for them (`cameraFromTo`, then jumpTo — the #R177–#R179 work). That
       solve is written against MapLibre's own geometry, so an engine whose camera is genuinely a
       position gets the eye's ALTITUDE wrong when it is pushed through the same route: measured on
       Cesium, a cockpit driven that way sat 3,174 m away from the aeroplane's altitude while its
       longitude, latitude and heading were all correct.
       FALSE here means "ask for a centre and let the engine derive the eye" — which is what MapLibre
       wants and what seven rounds of tuning are built on. It is not a shortcoming. */
    eyeIsPosition:false };
  /* ── (#R178) THE ZOOM FLOOR IS OWNED IN ONE PLACE ───────────────────────────────────────
     Two things want to set it and they are not the same want. The APP sets it per projection
     (globe 0, flat 1.2 on desktop) so the world always covers the viewport. The unlimited-tilt
     setting needs ROOM BELOW that: holding the viewpoint on a sphere spends the zoom, and the
     globe's pixel radius carries a 1/cos(centre.lat), so as the look-at point walks poleward
     the zoom the geometry wants runs off the bottom. Measured on the startup view, the app's
     own floor of 0 is what stopped the viewpoint being held past 60° of tilt; MapLibre's real
     floor is −2 (defaultMinZoom) and at −2 the same view holds to 76°, where the ±85.051°
     latitude wall takes over instead — i.e. −2 is exactly enough to make the zoom stop being
     the binding constraint anywhere.
     So the adapter REMEMBERS what the app asked for and applies min(app, −2) only while the
     eye pivot is installed; turning the setting off restores the app's own floor exactly. */
  const TILT_MIN_ZOOM=-2;

  /* (#R177) the camera geometry — the mercator projection, the eye position for a camera, the
     pitch that saturates and the zoom floor on a sphere — is js/camera-math.js. It moved out
     under this project's standing rule for the shell's line ceiling (see that file's header).
     `gGuard` could not go with it: it is the one piece that asks the RENDERER whether a camera is
     reachable, so it stays here and is handed to the solvers as their `guard` argument. */
  function gGuard(t){
    let LL=null; try{ LL=maplibregl.LngLat; }catch(_){}
    if(!(t&&t.applyConstrain&&LL)) return null;
    return (lng,lat,z)=>{
      if(!(isFinite(lng)&&isFinite(lat)&&isFinite(z))||Math.abs(lat)>90) return false;
      try{
        const r=t.applyConstrain(new LL(lng,lat),z);
        if(!(r&&r.center)) return true;
        const dLng=Math.abs((((r.center.lng-lng)%360)+540)%360-180);
        return Math.abs(r.center.lat-lat)<1e-7&&dLng<1e-7&&Math.abs(r.zoom-z)<1e-7;
      }catch(_){ return false; }
    };
  }
  /* ══ (#R179) WHAT THE CALLER DECLARED — the thing six rounds of heuristics were guessing ══
     ---------------------------------------------------------------------------------------
     The hook has to tell 「turn your head」 from 「go there」, and #R173/#R175/#R177 answered it
     by comparing the proposal against two histories (movedFromLast/movedFromApplied, zSame/zRef).
     That works for GESTURES, where there is nothing else to go on. It is guesswork for a
     PROGRAMMATIC camera change, and the guess loses in two measured ways — both of them the two
     pre-existing look-up defects the user asked to have fixed this round:

       ① a DECLARED zoom fights the eye-hold and runs away. On the globe, looking up at the
          saturation pitch and then asking for +0.5 of zoom fourteen times (the zoom buttons and
          Atlas both land here): zoom went the WRONG WAY to −5.54 and the viewpoint flew out to
          328,806,633 m. The sphere spends the zoom to hold the eye, so a declared zoom and the
          eye-hold are two writers of one value, and the feedback settles at a fixed point
          nobody asked for.
       ② an inherited target elevation survives a journey. Look up to 150° at z14, then fly to
          Paris: the elevation the look-up needed (7,811 m, and 7,998,269 m after the k-scaling
          of a zoom-out) is still there, so the eye lands at 11,470,292 m where a clean camera is
          at 3,472,023 m — 3.3× too high, and identically 3.3× for a same-zoom flyTo.

     The adapter does not have to guess: the caller PASSED it. So every method that takes an
     explicit camera records which properties were named, and the hook reads that instead:

       · only pitch/bearing/roll named  → an attitude change: hold the eye (the feature).
       · zoom or centre named           → a DECLARATION: it wins outright. The eye follows from
                                          the camera that was asked for, so the target goes back
                                          to the ground and nothing is inherited.
       · nothing recorded (a gesture)   → every heuristic below is untouched, byte for byte.

     Cleared on 'moveend', which is also where MapLibre discards `_requestedCameraState`, so the
     record lives exactly as long as the animation it describes. */

  /* ══ (#R179) ONE ADAPTER PER VIEW — and everything it remembers goes INSIDE it ═════════════
     ---------------------------------------------------------------------------------------
     This used to be a single object literal reading one global handle, with its state — the
     custom-layer registry, the projection-data cache, the app's zoom floor, the eye pivot, the
     declaration record — in module scope. That was true enough while there was one map. There is
     not: the compare pane, the flight simulator's minimap and the geo-guessing game each build a
     SECOND view, and they were driving it with raw renderer calls because `createView` handed back
     the raw handle and the contract had nothing to offer them. Measured: 106 raw calls in
     js/compare.js, 8 in js/playground.js, 5 in js/flight-sim.js — none of which the coupling gate
     could see, because it only recognises the renderer under the names `map`, `__imap` and
     `maplibregl`, and these are held as `cmap`, `gmap` and `minimap`.
     Two views sharing one `_eyePivot` or one `_solids` is #R178's lesson ⑥ waiting to happen
     (「同じ性質の値は所有者を1つに」), so the state is per-adapter and the adapter is per-map. The
     pure geometry above stays shared: it takes its arguments and remembers nothing.
     `_m` is the parameter now, so every method body below is UNCHANGED — it already asked a
     getter for its map rather than closing over one. */
  /* (#R322) the renderer command census — the comparisons, the switches and the tally live in
     js/geo-command-log.js. They moved there because the shell has a line ceiling and this file is
     part of it (tests/news-module-split-checks.test.mjs (#R168)); nothing in that module names the renderer, so the
     coupling gate is untouched. See its header for what is measured and what ships switched on. */
  /** @returns {import('../types/geo-engine').MapLibreAdapter} */ function makeMapLibreAdapter(_m){
    /** @type {{stage:string, reason:string}|null} */ let initFailure=null;
    let _dprFollowing=false;   /* (globe-polish) followDevicePixelRatio installs its listeners once per adapter */
  /* (#R173) the live custom-layer objects behind layers.addSolid — keyed by layer id */
  const _solids={};
  /* (#R322) this view's renderer-command tally and its per-source memory — both PER ADAPTER, for the
     same reason everything else here is (#R179): the compare pane must not answer for the main map.
     What they hold and why is in js/geo-command-log.js. */
  const _cmd=makeCommandLog(), _sd=makeSourceMemory(), _diffLatest=new WeakMap();
  /* (#R202) …and the same, for layers.addOrbit (js/orbit-points.js) */
  const _orbits={};
  const _aircraft={};   /* (#R341) id → the custom aircraft-cloud layer object */
  /* (#R227) …and for layers.addLimb (js/limb-layer.js), plus whether each is switched on.
     (#R237) `_limbDisc` is the second strength — the air in FRONT of the planet, which is a separate
     question from the ring beside it and carries #R187/#R205's per-basemap numbers. */
  const _limbs={}, _limbOn={}, _limbStrength={}, _limbDisc={};
  /* ⚠ (#R227) THE ONE PLACE THAT TOUCHES THE TRANSFORM FOR THE LIMB. Everything the shader needs is
     derived here, in the adapter, exactly as maplibre's own atmosphere pass derives it — so the two
     can never be registered differently. Returns null when there is no limb to draw, which is what
     switches the layer off without removing it. */
  function _limbUniforms(id){
    if(!_limbOn[id]) return null;
    const m=_m(); if(!m) return null;
    const t=_tr(m); if(!(t&&t.inverseProjectionMatrix&&t.modelViewProjectionMatrix)) return null;
    const RG=6371000, RT=6471000;
    try{ if((m.getProjection&&m.getProjection().type)!=='globe') return null; }catch(_){ }
    const mul=(M,v)=>{ const o=[0,0,0,0];
      for(let r=0;r<4;r++) o[r]=M[r]*v[0]+M[4+r]*v[1]+M[8+r]*v[2]+M[12+r]*v[3];
      return o; };
    /* the globe's centre in EYE space — origin through the model-view-projection, back through the
       inverse projection. maplibre's drawAtmosphere does exactly this. */
    let g=mul(t.modelViewProjectionMatrix,[0,0,0,1]);
    if(!(Math.abs(g[3])>1e-12)) return null;
    g=[g[0]/g[3],g[1]/g[3],g[2]/g[3],1];
    let e=mul(t.inverseProjectionMatrix,g);
    if(!(Math.abs(e[3])>1e-12)) return null;
    const gx=e[0]/e[3], gy=e[1]/e[3], gz=e[2]/e[3];
    const gl_=Math.sqrt(gx*gx+gy*gy+gz*gz);
    if(!(gl_>0)) return null;
    /* ⚠ THE SCALE COMES OUT OF THE RENDERER, NOT OUT OF `camera.altitude()`. maplibre's own pass
       writes `-u_globe_position * EARTH_RADIUS / u_globe_radius`, and its globe radius in world
       units is worldSize/2π divided by cos(centre latitude) — it scales the sphere up toward the
       poles so a zoom level means the same thing on the globe as on the plane. Deriving the metres
       any other way is a second opinion about how big the Earth is on screen. */
    const wr=(t.worldSize/(2*Math.PI))/Math.max(1e-9,Math.cos((t.center&&t.center.lat||0)*Math.PI/180));
    if(!(wr>0)) return null;
    const k=RG/wr;
    const camPos=[-gx*k,-gy*k,-gz*k];
    const eyeR=Math.sqrt(camPos[0]*camPos[0]+camPos[1]*camPos[1]+camPos[2]*camPos[2]);
    /* ══ ⚠⚠ (#R237) THE EYE NO LONGER HAS TO BE OUTSIDE THE SHELL ══════════════════════════════════
       `if(!(eyeR>RT)) return null;` stood here, and it is the mechanism behind 「ある程度まで
       ズームインすると途端に見えなくなってしまう」. Measured on the sweep: the layer owns the rim at
       z9 (eye 183 km) and hands it back at z10 (eye 92 km) — the 100 km shell — and what it hands to
       is maplibre's own pass, which is a 2 px sliver. So the air disappeared in one frame at a
       particular zoom, which is exactly what was reported, twice (#R234 read it as a timing problem
       and made the QUESTION continuous; the ANSWER was still a cliff).
       Below the shell the ray simply starts inside the air: `tIn` comes out 0 from the same
       ray-sphere solve and the march runs from the eye, which is the correct integral and not a
       special case. What tapers the effect off is `globeness` (below), the same gate maplibre's own
       atmosphere is multiplied by — so the two can never disagree about when there is a globe. */
    if(!(eyeR>0)) return null;
    const sun=_lightVector(m); if(!sun) return null;
    const inv=new Float32Array(16); for(let i=0;i<16;i++) inv[i]=t.inverseProjectionMatrix[i];
    let gness=1; try{ const v=m.style&&m.style.projection&&m.style.projection.transitionState;
      if(typeof v==='number'&&isFinite(v)) gness=Math.max(0,Math.min(1,v)); }catch(_){}
    return { invProj:inv, camPos, sunDir:sun,
      strength:(_limbStrength[id]==null?1:_limbStrength[id])*gness,
      /* (#R237) how much of the air IN FRONT of the planet to draw — the caller's number, tapered by
         the same globeness, so the disc's air fades out exactly as the globe becomes a plane. */
      disc:(_limbDisc[id]==null?0:_limbDisc[id])*gness };
  }
  /* ⚠ (#R227) THE SUN, AS THE RENDERER ITSELF COMPUTES IT. This is maplibre's `getSunPos`
     (webgl/draw/draw_sky.ts) plus its `sphericalToCartesian` (util/util.ts): the app aims
     `style.light` at the real Sun (js/theme-sky.js `_aimSun`), the Sun & shadow simulator and the
     flight simulator can own that light instead, and every one of those has to reach the limb too.
     Reading the light back is what makes that true without a second opinion about where the Sun is. */
  function _lightVector(m){
    try{
      const L=m.getLight&&m.getLight(); if(!L||!L.position) return null;
      const D=Math.PI/180;
      const r=L.position[0], az=(L.position[1]+90)*D, po=L.position[2]*D;
      let v=[-(r*Math.cos(az)*Math.sin(po)), -(r*Math.sin(az)*Math.sin(po)), -(r*Math.cos(po))];
      if(L.anchor==='map'){
        const rx=(v,a)=>{ const c=Math.cos(a),s=Math.sin(a); return [v[0],v[1]*c-v[2]*s,v[1]*s+v[2]*c]; };
        const ry=(v,a)=>{ const c=Math.cos(a),s=Math.sin(a); return [v[0]*c+v[2]*s,v[1],-v[0]*s+v[2]*c]; };
        const rz=(v,a)=>{ const c=Math.cos(a),s=Math.sin(a); return [v[0]*c-v[1]*s,v[0]*s+v[1]*c,v[2]]; };
        const c=m.getCenter(), roll=(m.getRoll?m.getRoll():0)*D;
        /* the matrix is Rz(roll)·Rx(−pitch)·Rz(bearing)·Rx(lat)·Ry(−lng), so the vector meets them
           in the opposite order — the innermost factor first */
        v=ry(v,-c.lng*D); v=rx(v,c.lat*D); v=rz(v,m.getBearing()*D); v=rx(v,-m.getPitch()*D); v=rz(v,roll);
      }
      const n=Math.sqrt(v[0]*v[0]+v[1]*v[1]+v[2]*v[2]);
      return n>0?[v[0]/n,v[1]/n,v[2]/n]:null;
    }catch(_){ return null; }
  }
  /* (#R173) a few-millisecond cache of the renderer's projection data — see projectAltitude */
  let _pd=null, _pdAt=0, _pdT=null, _pdSph=false;
  /* ══ (MapLibre 6) A POINT UP IN THE AIR, PROJECTED THROUGH THE RENDERER'S OWN PROJECTION DATA ═════
     projectAltitude and projectMercAlt used `transform.getMatrixForModel`, and v6 REMOVED it (6.0.0
     changelog: «Removed the internal transform.getMatrixForModel helper») with no public successor.
     Falling back to project() would pick every aircraft and satellite at its GROUND point — the
     #R173/#R184 defect, returned in silence.
     This is MapLibre's projection prelude on the CPU — src/shaders/glsl/_projection_mercator and
     _projection_globe.vertex.glsl (projectTileFor3D / interpolateProjectionFor3D) — fed the projection
     data MapLibre hands every custom layer, `transform.getProjectionDataForCustomLayer(isRenderingGlobe)`
     (webgl/draw/draw_custom.ts). #R186's rule, transcribe the renderer rather than re-derive it:
       · plane:  clip = mainMatrix · (x, y, metres / circumferenceAt(lat), 1) — z in mercator units.
       · sphere: projectToSphere(x, y) · (1 + metres / 6,371,008.8) through mainMatrix; while the globe
                 cross-fades (0 < projectionTransition < 1) blended, as the prelude blends, with the
                 plane's clip position through fallbackMatrix — which for custom-layer data IS the plane's
                 mainMatrix, so it takes the plane's z (mercator units), not metres.
     THE YARDSTICK IS MAPLIBRE'S OWN ELEVATED DRAWING, not this file: a symbol lifted with 6.6's
     `symbol-height-offset` (anchor 'absolute') is MapLibre placing a point at an altitude by its own
     code path. MEASURED against it (Tokyo, the glyph's centroid): flat z10 pitch 60 at 10 km — drawn
     y 238.5, this 238.48; globe z8 pitch 50 at 50 km — 215.5 / 214.8; the z11.5 cross-fade at 8 km —
     drawn 35.6, where 5.24's getMatrixForModel (which knew nothing of the fade) answered 38.6.
     ⚠ Feeding the fallback METRES instead — as our own custom layers did until MapLibre 6 made the
     fade live for them — loses the point for the whole z11→z12 band. js/lifted-projection.js is the
     GPU half of this same law, and tests/maplibre-6-migration.spec.js checks the two against each other
     on the canvas (the orbit layer's dot lands where projectMercAlt picks, flat, globe and mid-fade).
     `sph` is which data the renderer hands its custom layers (GlobeTransform.getProjectionData-
     ForCustomLayer returns the globe's exactly when isGlobeRendering), read off the same transform.
     Returns null when the renderer's transform is unreachable — never a ground-level guess. */
  function _lifted(m){
    const t=_tr(m); if(!(t&&typeof t.getProjectionDataForCustomLayer==='function')) return null;
    const now=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
    /* the projection data is per-CAMERA, not per-point, and building it allocates matrices — a hover
       that asks for 600 aircraft would otherwise rebuild it 600 times in one mouse move. Held for a
       few milliseconds (less than a frame), and never across a projection change, which REPLACES
       the transform. */
    if(!_pd||now-_pdAt>6||_pdT!==t){ _pd=t.getProjectionDataForCustomLayer(true); _pdSph=gSpherical(t); _pdAt=now; _pdT=t; }
    const P=_pd||{}, A=P.mainMatrix; if(!A) return null;
    const F=P.fallbackMatrix||A, sph=_pdSph;
    const g=(typeof P.projectionTransition==='number'&&isFinite(P.projectionTransition))?P.projectionTransition:(sph?1:0);
    const cv=m.getCanvas(); const W=cv.clientWidth||cv.width, H=cv.clientHeight||cv.height;
    const R=6371008.8, PI=Math.PI;
    /* → [screenX, screenY] written at out[i], out[i+1]; false (and NaN written) when the point is at
       or behind the eye, where the perspective divide means nothing */
    return (mx,my,alt,out,i)=>{
      alt=+alt||0;
      const tt=Math.exp(PI-my*2*PI), t2=tt*tt, den=t2+1;
      const cosLat=2*tt/den;                                  /* the prelude's own algebra for cos(lat) */
      let cx,cy,cw;
      if(!sph){
        const z=cosLat>0?alt/(GEO_CIRC*cosLat):0;
        cx=A[0]*mx+A[4]*my+A[8]*z+A[12]; cy=A[1]*mx+A[5]*my+A[9]*z+A[13]; cw=A[3]*mx+A[7]*my+A[11]*z+A[15];
      }else{
        const sx=mx*2*PI+PI, k=1+alt/R;
        const px=Math.sin(sx)*cosLat*k, py=(t2-1)/den*k, pz=Math.cos(sx)*cosLat*k;
        cx=A[0]*px+A[4]*py+A[8]*pz+A[12]; cy=A[1]*px+A[5]*py+A[9]*pz+A[13]; cw=A[3]*px+A[7]*py+A[11]*pz+A[15];
        if(!(g>0.999)){
          const z=cosLat>0?alt/(GEO_CIRC*cosLat):0;
          const fx=F[0]*mx+F[4]*my+F[8]*z+F[12], fy=F[1]*mx+F[5]*my+F[9]*z+F[13], fw=F[3]*mx+F[7]*my+F[11]*z+F[15];
          cx=fx+(cx-fx)*g; cy=fy+(cy-fy)*g; cw=fw+(cw-fw)*g;
        }
      }
      if(!(cw>1e-9)||!isFinite(cx)||!isFinite(cy)){ out[i]=NaN; out[i+1]=NaN; return false; }
      out[i]=(cx/cw*0.5+0.5)*W; out[i+1]=(0.5-cy/cw*0.5)*H; return true;
    };
  }
  let _appMinZoom=null, _eyePivot=false;
  /* (#R179) the DEM contour source, built once per view — see demContourSource */
  let _demSrc=null;
  function _applyZoomFloor(){ const m=_m(); if(!m||!m.setMinZoom) return;
    if(_appMinZoom==null){ try{ _appMinZoom=m.getMinZoom(); }catch(_){ return; } }
    const want=_eyePivot?Math.min(_appMinZoom,TILT_MIN_ZOOM):_appMinZoom;
    try{ if(m.getMinZoom()!==want) m.setMinZoom(want); }catch(_){} }
  let _decl=null, _declWired=false;
  /* (#R179) which branch of the hook answered the last frame, and with what — reported through
     camera.eyePivotDiag(). Not tracing for its own sake: 「どの枝が答えたか」 is the one thing every
     round from #R172 on has had to infer from the outside, and inferring it wrong is how #R176
     measured its own correction with its own equation. */
  let _lastBranch=null;
  function _declare(m,props){
    _decl=props||null;
    if(!(m&&m.on)||_declWired) return;
    _declWired=true;
    try{ m.on('moveend',()=>{ _decl=null; }); }catch(_){}
  }
  /* which of the camera's properties an options object names. `around`/`offset` are not listed:
     they modify a zoom or a pan that is already named here. */
  function _declOf(o){
    if(!o||typeof o!=='object') return null;
    const has=k=>o[k]!=null;
    return { zoom:has('zoom'), center:has('center'), pitch:has('pitch'),
             bearing:has('bearing'), roll:has('roll') };
  }
  let _ugShim=null;                        /* {cam, prev, own} while installed; null otherwise */
  /* the elevation the tilt correction will put on THIS proposal — the same gSolveAt the hook
     uses, at the proposal's own pitch, so cos(pitch)·look + elevation comes out as the eye's
     real altitude rather than as a camera buried under the map. `guard` is deliberately null:
     this is not deciding whether the pitch is reachable (gLimitPitch does that, afterwards),
     only what the height of the look-at point is going to be. */
  function _heldElevation(m,t){
    try{
      const was=_wasCamera(m); if(!was) return null;
      let tile=512; try{ const v=t.tileSize; if(isFinite(v)&&v>0) tile=v; }catch(_){}
      const sphere=gSpherical(t), c2c=gC2C(t,_tr(m));
      const anchor=gEye(was,c2c,tile,sphere,1); if(!anchor) return null;
      const sol=gSolveAt(anchor,t.pitch,t.bearing,c2c,tile,t.zoom,sphere,
                         {lng:t.center.lng,lat:t.center.lat},null);
      return (sol&&isFinite(sol.elevation))?sol.elevation:null;
    }catch(_){ return null; }
  }
  /* ⚠⚠ (MapLibre 6) …AND ON THE SPHERE THE CHECK NOW ACTUALLY RUNS. Under 5.24 the globe camera's
     getCameraAltitude() returned NaN (MapLibre 6.8.0's changelog: «Fix getCameraAltitude() returning
     NaN under globe and vertical-perspective, which disabled … the camera terrain check»), so
     `cameraAltitude < minAltitude` was false on every sphere proposal and this repair only ever had
     the MERCATOR case to handle. Under 6 the sphere is judged — and the proposal of a look-up drag IS
     under the surface there: its pivot is welded to the ground and it keeps the zoom the gesture
     started at, so past ~95° its eye (radius √(1 + 2·dg·cos p + dg²)) drops inside the planet.
     MEASURED on globe z6 Tokyo, before this branch: the check rewrote the proposal from pitch 96 to
     95.21 on the first frame past 93°, the hook then held the eye of that rewritten camera, and the
     viewpoint slid 1,223 km while the drag continued (tests/seam-coupling-and-camera-checks.test.mjs (#R179) globe z6/z9/Tromsø).
     The repair is the same one, in the sphere's own degree of freedom: the hook holds the eye by
     spending the ZOOM and walking the centre (the target elevation is inert on a sphere — MapLibre
     says so itself), so the camera this engine is about to produce is the hook's own solve, pitch
     limit included. That camera is judged on a CLONE, and the proposal is left untouched: the hook
     reads the proposal's zoom and centre as the gesture's history (#R173/#R177), and writing the
     held zoom into it would read as a dolly on the next frame. If the produced camera is fine, the
     check has nothing to correct; if even that camera is underground, MapLibre is right and its
     answer stands, exactly as for the mercator branch. */
  function _heldSphereCamera(m,t){
    try{
      const was=_wasCamera(m); if(!was) return null;
      let tile=512; try{ const v=t.tileSize; if(isFinite(v)&&v>0) tile=v; }catch(_){}
      const c2c=gC2C(t,_tr(m));
      const anchor=gEye(was,c2c,tile,true,1); if(!anchor) return null;
      return gLimitPitch(anchor,t.pitch,t.bearing,c2c,tile,t.zoom,true,
                         {lng:t.center.lng,lat:t.center.lat},gGuard(t),was.pitch)||null;
    }catch(_){ return null; }
  }
  /* Installed and removed with the hook itself, so nothing outside the unlimited-tilt setting
     changes. Reported through the contract (camera.eyePivotDiag) rather than left to be assumed:
     #R162's lesson is that a `typeof` guard around a renderer internal makes a feature vanish in
     SILENCE if the internal is ever renamed, and this one would take the whole seventh-round fix
     with it. The regression test asserts 'active' while the pivot is on. */
  /* ⚠ (MapLibre 6) THE OVERRIDE GOES ON THE CAMERA. The method lives on the Camera the map composes
     and is called as `this.<name>(tr)` with `this` the camera — an own property on the map is simply
     never read.
     ⚠⚠ (MapLibre 6.13) …AND IT WAS RENAMED, WITH A NEW CONTRACT. 6.13 replaced
     `_elevateCameraIfInsideTerrain(tr) → {pitch?,zoom?}` (a modifier whose answer was applied to a
     clone) with `_raiseCameraByPitchAndZoom(tr) → ITransform`: it returns `tr` itself while the
     camera is clear, else a CORRECTED COPY. Camera.applyUpdatedTransform reaches it through
     `_keepCameraAboveTerrain(tr)` with `tr` the proposal itself, still before transformCameraUpdate,
     and once more after the hook, on the camera the hook approved, when the hook named an elevation.
     The repair did not move with the rename: install found no `_elevateCameraIfInsideTerrain`,
     answered false, and every live look-up drag from 6.13 on froze at exactly 90° — the defect this
     repair exists for (measured 2026-10-13 on the build: pitch 90.0 in every look-up case of
     tests/r179.spec.js, and the post-deploy smoke failing on that number since the 6.13 deploy).
     The name is one constant so install, removal and the diagnosis cannot disagree about it, and
     tests/look-up-gesture-checks.test.mjs asks the INSTALLED MapLibre that a method of this name
     exists with this contract — a fast check, because the browser specs that perform the drag are
     deep-tier and never ran on the version bump. */
  const _UG_NAME='_raiseCameraByPitchAndZoom';
  function _installUnderGuard(m){
    if(_ugShim||!m) return false;
    const cam=_cam(m);
    if(!(cam&&typeof cam[_UG_NAME]==='function')) return false;
    const own=Object.prototype.hasOwnProperty.call(cam,_UG_NAME);
    const prev=cam[_UG_NAME], orig=prev.bind(cam);
    try{
      /* (#R179) …and it is asked THROUGH A CATCH, because it can throw. Measured on `main` as
         well as here, so this is pre-existing and only reachable with unlimited tilt on (the
         standard 78° ceiling cannot produce the input): tilt to 180° on the globe and then press
         the zoom button, and MapLibre raises "Can't calculate camera options with same From and
         To" from inside this very method. Its own arithmetic asks calculateCameraOptionsFromTo
         for a camera whose position coincides with the centre it is looking at, which is exactly
         what pitch 180 with the target on the ground means (sin p = 0, so the eye is directly
         over the centre). The exception escapes into applyUpdatedTransform, which does not catch
         it, so the whole camera update dies mid-flight. A refusal is the honest answer for a
         degenerate pair — there is no direction to elevate along — so that is what it becomes:
         the transform handed in, uncorrected. */
      /* (maplibre-619) NOT RE-ENTERED. Under 6.19 this method runs while the camera computes the camera it draws
         (renderedState → _correctedForMovement), and the repair below reads the live camera (_tr(m) → renderedState),
         which computes it again and asks this method again: measured 338,318 calls in one 70-step drag, each nest
         ending in a stack overflow the try/catch swallowed — right answer, 8× the frame time. A nested ask is the
         camera computing ITSELF, so it gets MapLibre's own answer, and only the outer ask is repaired. */
      let busy=false;
      const repaired=(v)=>{
        const ask=(x)=>{ try{ return orig(x); }catch(_){ return null; } };
        const first=ask(v);
        /* the overwhelmingly common case: it is happy (it handed back the same state), and this
           shim did not exist */
        if(first===v) return v;
        const theirs=first||v;
        /* (maplibre-619) the state, read and cloned through the camera's own functions (_TrView) */
        const t=_asTr(cam,v);
        if(!_eyePivot) return theirs;
        try{ if(window.__fsCamActive) return theirs; }catch(_){}
        /* (#R179) …and it stands down for a camera the caller DECLARED. The repair's premise is
           that the engine is about to put an elevation on this transform which makes the camera
           legitimate — true while the eye is being held, false here: a declared camera returns the
           target to the ground (see the _decl branch in the hook), so it really is the camera
           MapLibre thinks it is, and if that is underground its correction is the right answer
           rather than something to talk it out of. */
        if(_decl&&(_decl.zoom||_decl.center)) return theirs;
        if(!(t&&typeof t.clone==='function')) return theirs;
        /* The camera this engine is about to produce is judged on a CLONE, never on `t`: under 6.13
           `t` is the proposal itself (_requestedCameraState during a drag), which the hook reads as
           the gesture's history (#R173/#R177). 6.12 handed the old method a clone, so writing the
           held elevation into it never reached the proposal, and that must stay true. */
        let probe=null;
        try{
          probe=t.clone();
          if(gSpherical(t)){                /* (MapLibre 6) see _heldSphereCamera */
            const sol=_heldSphereCamera(m,t); if(!sol) return theirs;
            if(sol.pitch!=null&&isFinite(sol.pitch)) probe.setPitch(sol.pitch);
            if(sol.zoom!=null&&isFinite(sol.zoom)) probe.setZoom(sol.zoom);
            if(isFinite(sol.lng)&&isFinite(sol.lat)) probe.setCenter(new maplibregl.LngLat(sol.lng,sol.lat));
            /* only the verdict is borrowed on the sphere: the hook makes that camera itself */
            return ask(probe.view)===probe.view?v:theirs;
          }
          const el=_heldElevation(m,t); if(el==null) return theirs;
          probe.setElevation(el);           /* the transform it judges is the one we will produce */
        }catch(_){ return theirs; }
        /* what 6.12 did with the old answer: the corrected pitch/zoom (if any) applied over the camera
           carrying the elevation this engine applies — the hook then starts from that */
        return ask(probe.view)||probe.view;
      };
      cam[_UG_NAME]=(v)=>{
        if(busy){ try{ return orig(v); }catch(_){ return v; } }
        busy=true; try{ return repaired(v); } finally{ busy=false; }
      };
    }catch(_){ return false; }
    /* (maplibre-619) the camera as drawn, kept at the start of every update — see _wasCamera */
    const gsOwn=Object.prototype.hasOwnProperty.call(cam,'getStateForUpdate'), gsPrev=cam.getStateForUpdate;
    if(typeof gsPrev==='function'){
      cam.getStateForUpdate=function(){ try{ _drawnBefore=this.renderedState; }catch(_){ _drawnBefore=null; } return gsPrev.apply(this,arguments); };
    }
    _ugShim={ cam, prev, own, gsOwn, gsPrev }; return true;
  }
  function _removeUnderGuard(){
    const s=_ugShim; _ugShim=null; if(!s) return false;
    try{ if(s.own) s.cam[_UG_NAME]=s.prev;
         else delete s.cam[_UG_NAME];
         if(typeof s.gsPrev==='function'){ if(s.gsOwn) s.cam.getStateForUpdate=s.gsPrev; else delete s.cam.getStateForUpdate; }
         _drawnBefore=null; }catch(_){ return false; }
    return true;
  }
  /* The MapLibre adapter — the ONLY implemented renderer in Phase 1. Every method is a 1:1 pass-through. */
  return { id:'maplibre', capabilities:MAPLIBRE_CAPS,
    /* (#R179) each of these RECORDS what it was asked for before asking for it — see _declare.
       fitBounds names a centre and a zoom by definition, even though neither appears in `o`. */
    flyTo(o){ const m=_m(); if(m){ _declare(m,_declOf(o)); m.flyTo(o); } },
    easeTo(o){ const m=_m(); if(m){ _declare(m,_declOf(o)); m.easeTo(o); } },
    jumpTo(o){ const m=_m(); if(m){ _declare(m,_declOf(o)); m.jumpTo(o); } },
    fitBounds(b,o){ const m=_m(); if(m){ _declare(m,{zoom:true,center:true}); m.fitBounds(b,o); } },
    setPadding(p){ const m=_m(); if(m) m.setPadding(p); },
    /* (#R172) "what camera shows this box?" — the answer WITHOUT moving, so a caller can fly to it
       itself (widgets fit a whole country that way). A pass-through; null when the engine has no
       such query, and the caller falls back to fitBounds. */
    cameraForBounds(b,o){ const m=_m(); try{ return (m&&m.cameraForBounds)?m.cameraForBounds(b,o):null; }catch(_){ return null; } },
    getPadding(){ const m=_m(); try{ return (m&&m.getPadding)?m.getPadding():null; }catch(_){ return null; } },
    getCamera(){ const m=_m(); if(!m) return null; try{ return { center:m.getCenter(), zoom:m.getZoom(), bearing:m.getBearing(), pitch:m.getPitch() }; }catch(_){ return null; } },
    /* (#R171) three modes now, because MapLibre's "globe" is only a globe SOME of the time:
         'flat'        → mercator
         'globe'       → the zoom-dependent globe (curved when zoomed out, mercator from z≈12) = the app's Globe button
         'globe-true'  → a curved Earth at EVERY zoom
       Unknown values fall back to mercator, exactly as before.
       (#R172) 'globe-true' now REFUSES (returns false, changes nothing) when the engine cannot honour it —
       see capabilities.globeAllZooms. On MapLibre it maps to vertical-perspective, which renders an empty
       white void once 3-D terrain is on, and the flight sim shipped exactly that. A contract method that
       can only be kept some of the time must say no rather than wreck the view; the caller then reports
       honestly instead of the user discovering it as a blank cockpit. */
    setProjection(mode){ const m=_m(); if(!(m&&m.setProjection)) return false;
      if(mode==='globe-true'&&!MAPLIBRE_CAPS.globeAllZooms) return false;
      const spec=_projSpec(mode);
      try{ m.setProjection(spec); return true; }catch(_){ /* an older renderer may not know vertical-perspective — the plain globe is the closest it has */
        if(mode==='globe-true'){ try{ m.setProjection({type:'globe'}); return true; }catch(__){} } return false; } },
    getProjection(){ const m=_m(); try{ return (m&&m.getProjection)?m.getProjection():null; }catch(_){ return null; } },
    /* (#R173) HOW SPHERICAL IS THE VIEW RIGHT NOW — 0 = a flat plane, 1 = a globe, and everything in
       between while an engine cross-fades. This is NOT the same question as getProjection(): MapLibre's
       `globe` is defined as ['interpolate',['linear'],['zoom'],11,'vertical-perspective',12,'mercator'],
       so the same "globe" spec draws a sphere at z11 and a plane at z12 — the fact that cost #R170–#R172
       three rounds. Anything that has to know whether the horizon is curved (the flight simulator's own
       sky, which MapLibre stops drawing exactly as the sphere takes over) must ask this, not the name.
       The renderer's own transition value when it exposes one, else the projection type as 0/1. */
    globeness(){ const m=_m(); try{ const v=m&&m.style&&m.style.projection&&m.style.projection.transitionState;
        if(typeof v==='number'&&isFinite(v)) return Math.max(0,Math.min(1,v)); }catch(_){}
      try{ const t=(m&&m.getProjection&&m.getProjection()||{}).type; return (t==='mercator'||t==='flat')?0:1; }catch(_){ return 0; } },
    /* ══ (#R186) THE CAMERA, AS SOMETHING AT INFINITY SEES IT ═══════════════════════════════════
       js/space-sky.js draws the real night sky BEHIND the globe. A star is at infinity, so where it
       lands on screen depends on the camera's ROTATION and its projection — never on its position —
       and the numbers that decide that are not all in the public camera surface: the field of view
       and the padding-derived centre offset are not `getBearing()`-style values anyone was asking
       for before.
       They are answered HERE rather than read from the renderer at the call site, because this file
       is the only one allowed to name MapLibre (scripts/engine-coupling.mjs) — and because "what a
       point at infinity projects to" is a genuine engine question that a different engine answers
       differently. Cesium overrides it to null: it has a real SkyBox and needs no help.
       The rotation chain the sky code applies to this is the renderer's own — Transform._calcMatrices
       builds Rz(roll)·Rx(−pitch)·Rz(bearing)·Rx(lat)·Ry(−lng) for the globe, and the atmosphere
       shader's getSunPos() applies exactly the same chain to the light direction. tests/shell-sky-space-checks.test.mjs (#R186) checks
       the reconstruction against map.project() rather than trusting that reading. */
    viewFrame(){ const m=_m(); if(!m) return null;
      try{ const t=_tr(m); if(!t) return null;
        const c=t.center||m.getCenter(), off=t.centerOffset||{x:0,y:0};
        const fov=(typeof t.fovInRadians==='number')?t.fovInRadians:((t.fov||36.87)*Math.PI/180);
        const world=t.worldSize||0, gr=world?(world/(2*Math.PI)/Math.max(1e-6,Math.cos((c.lat||0)*Math.PI/180))):0;
        return { width:t.width, height:t.height, fovRad:fov,
          offsetX:off.x||0, offsetY:off.y||0,
          lng:c.lng, lat:c.lat,
          bearingDeg:t.bearing||0, pitchDeg:t.pitch||0,
          rollDeg:(typeof t.rollInRadians==='number')?(t.rollInRadians*180/Math.PI):0,
          /* the two lengths that turn the rotation into a full projection — needed only to CHECK the
             model against map.project(); a star at infinity is unaffected by either */
          cameraToCenterPx:(typeof t.cameraToCenterDistance==='number')?t.cameraToCenterDistance:0,
          globeRadiusPx:gr,
          globeness:this.globeness() };
      }catch(_){ return null; } },
    /* (#R171) camera ATTITUDE — bearing / pitch / roll and the tilt limits. The unlimited-tilt setting and
       the flight sim both need these, and both are written against the engine, so they belong in the contract. */
    /* (#R179) an attitude-only declaration: the eye is HELD, which is the whole unlimited-tilt feature */
    setBearing(b){ const m=_m(); if(m&&m.setBearing){ _declare(m,{bearing:true}); m.setBearing(b); } },
    setPitch(p){ const m=_m(); if(m&&m.setPitch){ _declare(m,{pitch:true}); m.setPitch(p); } },
    getRoll(){ const m=_m(); try{ return m&&m.getRoll?m.getRoll():0; }catch(_){ return 0; } }, setRoll(r){ const m=_m(); try{ if(m&&m.setRoll) m.setRoll(r); }catch(_){} },
    getMaxPitch(){ const m=_m(); try{ return (m&&m.getMaxPitch)?m.getMaxPitch():60; }catch(_){ return 60; } },
    setMaxPitch(v){ const m=_m(); if(!(m&&m.setMaxPitch)) return false; try{ m.setMaxPitch(v); return true; }catch(_){ return false; } },
    getMinPitch(){ const m=_m(); try{ return (m&&m.getMinPitch)?m.getMinPitch():0; }catch(_){ return 0; } },
    /* (#R178) the ZOOM range, through the contract for the same reason the pitch range is: the
       app sets a floor per projection and the unlimited-tilt setting needs room under it, and
       two owners writing the same renderer property directly is how one silently wins. Setting
       it records the APP's intent; what actually reaches the renderer is _applyZoomFloor's
       min(app, tilt). Reading gives the effective value, which is what a solve must respect. */
    setMinZoom(v){ if(!isFinite(v)) return false; _appMinZoom=v; _applyZoomFloor(); return true; },
    getMinZoom(){ const m=_m(); try{ return (m&&m.getMinZoom)?m.getMinZoom():0; }catch(_){ return 0; } },
    setMaxZoom(v){ const m=_m(); if(!(m&&m.setMaxZoom)||!isFinite(v)) return false; try{ m.setMaxZoom(v); return true; }catch(_){ return false; } },
    getMaxZoom(){ const m=_m(); try{ return (m&&m.getMaxZoom)?m.getMaxZoom():22; }catch(_){ return 22; } },
    zoomRange(){ return [this.getMinZoom(),this.getMaxZoom()]; },
    /* (#R171) THE EYE'S OWN ALTITUDE above sea level, in metres — what the readout option shows.
       MapLibre 5.24 has no public getter for it (getFreeCameraOptions does not exist here; transform
       .getCameraAltitude() returns null), so the adapter derives it from the renderer's own geometry:
       the camera sits `cameraToCenterDistance` PIXELS from the map centre along the view ray, so its
       height above the centre's ground plane is that distance in ground METRES times cos(pitch). The
       metres-per-pixel is measured off the renderer itself (unproject two points 100 px apart at the
       centre row) rather than assumed from the zoom, so it stays true in globe as well as mercator.
       Verified against an independent API: asking calculateCameraOptionsFromTo for an eye 900 m above
       its target reads back as 900.0001 m. Past 90° of pitch the camera really has swung BELOW the
       centre's ground plane, and the negative value it returns says so rather than pretending. */
    cameraAltitude(){ const e=this.eyePosition(); return e?e.alt:null; },
    /* (#R172) WHERE THE VIEWPOINT IS — the same geometry as cameraAltitude, carried all the way to a
       position: {lng, lat, alt, distance}. `distance` is the eye→centre distance in ground metres, i.e.
       the number that fixes the zoom. Needed because "keep the viewpoint still while tilting" (Settings ▸
       unlimited tilt) can only be expressed if the engine can say where the viewpoint IS and put it back.
       The eye sits OPPOSITE the bearing from the map centre, `distance·sin(pitch)` along the ground and
       `distance·cos(pitch)` above it; past 90° of pitch the cosine turns negative because the eye really
       has swung below the centre's ground plane. */
    /* (#R177) …and it now asks gEye, the ONE transcription of the renderer's camera geometry
       (see the block above the adapter). #R171-#R176 all wrote a second copy here, which is
       precisely what hid four rounds of drift: this function was the yardstick for the tilt
       correction AND shared its equation. It is also what feeds the always-on 「視点」 chip and
       the 3-D solid shader's camera, so it was reporting a viewpoint the renderer did not have
       — 8,573 km at globe z3, where the eye is on a SPHERE and this answered on a plane. */
    eyePosition(){ const m=_m(); if(!m) return null;
      try{
        const c=m.getCenter(); if(!c) return null;
        const t=_tr(m);
        let tile=512; try{ const v=t&&t.tileSize; if(isFinite(v)&&v>0) tile=v; }catch(_){}
        const cam={ lng:c.lng, lat:c.lat, zoom:m.getZoom()||0, pitch:m.getPitch()||0, bearing:m.getBearing()||0,
                    elevation:(m.getCameraTargetElevation?(+m.getCameraTargetElevation()||0):0) };
        return gEye(cam,gC2C(t,t),tile,gSpherical(t),1);
      }catch(_){ return null; } },
    /* (#R172) …and the inverse: put the viewpoint AT {lng,lat,alt} looking along {bearing,pitch}, keeping
       `distance` (so the zoom does not change). Built on calculateCameraOptionsFromTo — the same call the
       flight simulator has used for its cockpit since #R158 — by aiming a target `distance` away along the
       view direction; the renderer then derives centre+zoom+pitch from eye→target, which is exactly the
       "pivot about the eye" a person means by tilting their head. */
    setEye(o){ const m=_m(); if(!(m&&o&&m.calculateCameraOptionsFromTo)) return false;
      try{
        const r=Math.PI/180, D=Math.max(1,+o.distance||1000), br=(+o.bearing||0)*r, pit=(+o.pitch||0)*r;
        const horiz=D*Math.sin(pit), drop=D*Math.cos(pit);
        /* (#R177) step to the look-at point in MERCATOR units, not on a tangent plane. The old
           110,574 m/° and 111,320·cos(lat) m/° are only true while `distance` is small next to the
           Earth — fine for the flight simulator's few kilometres, wrong by tens of degrees for the
           hundreds of km a zoomed-out caller asks for, and the |lat|>89.5 bail-out then refused
           outright rather than answering. Same conversion the renderer uses; exact at every latitude. */
        const circ=2*Math.PI*6371008.8*Math.cos(o.lat*r);
        const dM=circ?horiz/circ:0;                     /* merc units of ground travel */
        /* north is DECREASING mercator y, east is increasing x */
        const my=(180-(180/Math.PI)*Math.log(Math.tan(Math.PI/4+o.lat*r/2)))/360-dM*Math.cos(br);
        const mx=(180+o.lng)/360+dM*Math.sin(br);
        const YLO=(180-(180/Math.PI)*Math.log(Math.tan(Math.PI/4+85.051129*r/2)))/360;
        const YHI=(180-(180/Math.PI)*Math.log(Math.tan(Math.PI/4-85.051129*r/2)))/360;
        const tLat=360/Math.PI*Math.atan(Math.exp((180-Math.min(YHI,Math.max(YLO,my))*360)*r))-90;
        const tLng=((((mx*360-180)+180)%360+360)%360)-180;
        if(!(isFinite(tLat)&&isFinite(tLng))) return false;
        const cam=m.calculateCameraOptionsFromTo({lng:o.lng,lat:o.lat},o.alt,{lng:tLng,lat:tLat},o.alt-drop);
        if(!(cam&&cam.center&&isFinite(cam.zoom)&&isFinite(cam.center.lat)&&isFinite(cam.center.lng))) return false;
        if(o.roll!=null&&isFinite(o.roll)) cam.roll=o.roll;
        /* (#R179) this NAMES the whole camera (calculateCameraOptionsFromTo returns centre, zoom
           and pitch), so say so — otherwise the eye-hook holds the OLD eye and quietly cancels
           the very placement being asked for. It only worked until now because its one caller,
           the flight simulator, suspends the hook with __fsCamActive for the length of a flight. */
        _declare(m,{center:true,zoom:true,pitch:true,bearing:true});
        m.jumpTo(cam); return true;
      }catch(_){ return false; } },
    /* (#R172) is the RENDERER running a camera animation of its own right now? Lets a caller tell a user
       gesture apart from a programmatic flyTo/easeTo without reaching for MapLibre's isEasing(). */
    /* 6.13–6.17 had camera.isEasing(); 6.18 dropped it (nightly 2026-11-19: isAnimating() read false for the whole of a flyTo).
       Camera.isMoving() is the scheduler's — programmatic animation only; a user gesture lives in the Map's handler manager,
       so it is still told apart. Expires if the camera stops exposing either. */
    isAnimating(){ const c=_cam(_m()); try{ if(!c) return false; if(typeof c.isEasing==='function') return !!c.isEasing(); return typeof c.isMoving==='function' ? !!c.isMoving() : false; }catch(_){ return false; } },
    /* (#R172) does the point the camera looks at STICK TO THE GROUND? MapLibre pins it there by default,
       which is why jumpTo silently drops the `elevation` that calculateCameraOptionsFromTo returns
       (measured: asked for 8,531 m, read back 0 m) — and with the target pinned to the ground the eye's
       own height is a function of zoom and pitch alone, so it cannot be held still while you tilt, and
       beyond 90° of pitch the camera goes UNDER the world. Unpinning it is the precondition for both
       eye-anchored tilt and the flight simulator's above-90° cockpit; it belongs in the contract because
       an engine whose camera is positional to begin with has nothing to unpin. */
    /* ══ (#R202) THE DISTANCE THAT WAS BEING THROWN AWAY ═════════════════════════════════════════
       「MapLibreの3D衛星画像や、フライトシミュレータ時に、ある程度遠くの山は地平線の奥に消えるように
         消えてしまうのをやめて。（強制的に消されてしまう）」

       It is the FAR PLANE, and it was measured rather than guessed. MapLibre caps the far plane at
       ten times the camera's own height above sea level — `min(furthestDistance·1.01, horizonShift)`
       with the shift at 0.1 — while the geometric horizon from a camera at height h is √(2Rh), which
       for the 5,701 m eye in the Fuji capture is 270 km, or FORTY-SEVEN times h. Everything between
       the two is cut, and because the cut is a plane rather than a horizon it comes out as the dead
       straight edge in test-results/r202/terr-before.png with the sky sitting directly on it.

       Verified by moving only this number: with the same camera, `overrideNearFarZ(near, far×6)` put
       the terrain/sky edge at y=154 instead of y=177 — twenty-three rows of country that the plane
       had been removing. So the reach is set from the geometry instead: the horizon at the camera's
       own altitude, PLUS √(2R·4000) for a peak standing 4 km above the ground on the far side of it,
       which is what makes a distant range appear over the horizon rather than in front of it.

       ⚠ IT IS A MULTIPLIER ON THE RENDERER'S OWN NUMBER, not a distance in metres. MapLibre's far
       plane lives in the transform's own units and the ratio it caps at (ten times the sea-level
       distance) is the one thing published about it, so the ratio is what is corrected — deriving a
       metre-to-unit scale here would be exactly the re-derivation #R186 warns against.
       ⚠ AND NOT AT EVERY PITCH. Looking down, `furthestDistance·1.01` is the binding term and there
       is nothing beyond it to show; stretching the plane there would only spend depth precision. */
    setHorizonReach(on){
      const m=_m(); if(!m||!_tr(m)) return false;
      const t=_tr(m);
      if(!(t.overrideNearFarZ&&t.clearNearFarZOverride)) return false;
      if(!on){ if(this._hzOff){ try{ this._hzOff(); }catch(_){} this._hzOff=null; }
        try{ t.clearNearFarZOverride(); }catch(_){} return true; }
      if(this._hzOff) return true;
      const R=6371008.8, PEAK=4000;
      let lastAlt=-1, pending=false;
      /* ⚠ THE MULTIPLIER MUST ONLY EVER BE APPLIED TO A PRISTINE VALUE. `clearNearFarZOverride()`
         restores automatic calculation but does NOT recompute the matrices on the spot, so reading
         `farZ` on the next line still returns THE OVERRIDE — and multiplying that again compounds.
         Measured: five moves took the far plane from 23,722 to 31,604,404, a ratio of 1,332 against
         the ×8.7 the geometry asked for, which is a depth buffer thrown away. So the override is
         cleared in one pass and applied in the NEXT one, and only when the transform says it is
         calculating automatically again.

         ══ ⚠ (#R203) …AND THAT TWO-PASS DANCE IS THE FLICKER ══════════════════════════════════════
         「MapLibreでななめに地表を見た際にズームすると、地平線付近が点滅するのを辞めろ。」

         MEASURED, frame by frame, on a pitch-78 wheel zoom over Fuji (transform.farZ logged on every
         `render`): 186 frames, 43 distinct far planes, and **93 jumps of more than 50 % between
         CONSECUTIVE frames** — 8,080 · 133,622 · 8,080 · 148,611 · 8,080 …  Every frame on which the
         altitude had moved 5 % cleared the override, so that frame drew with MapLibre's own ten-times-h
         plane and everything past it — which at pitch 78 is the whole band under the horizon —
         DISAPPEARED, and the scheduled re-apply brought it back on the next one. The effect is
         strictly the clearing: at a standstill it never happens, which is why five rounds of looking
         at a still picture never saw it.

         The clear existed only to read a pristine number. So the pristine number is REMEMBERED
         instead, and measured this round it is a well-behaved thing to remember:
             · Mercator (z ≥ 12): CONSTANT — 8,080 at every zoom of the sweep above. It is a distance
               in screen pixels at the current zoom, and that unit rescales with the zoom itself.
             · Sphere (z < 12): proportional to 2^zoom. 670,686 → 718,090 over Δz = 0.099 is ×1.0707
               against 2^0.099 = 1.0707; → 761,236 over the next Δz = 0.084 is ×1.060 against 1.060.
         Both are one statement — the pristine plane is a fixed number of WORLD units — so it is cached
         with the zoom it was read at and rescaled by `2^Δzoom` while the renderer is drawing a sphere.
         Nothing is cleared while the camera moves; the cache is re-read only when the thing it does
         NOT model changes (pitch, viewport, sphere↔plane), and those are not what a zoom does. */
      let pris=0, prisZoom=0, prisPitch=-1, prisH=0, prisW=0, prisSph=null;
      const shapeChanged=(tr,sph)=>(prisPitch<0||Math.abs((tr.pitch||0)-prisPitch)>0.5
        ||tr.height!==prisH||tr.width!==prisW||sph!==prisSph);
      const apply=(force)=>{
        try{
          const mm=_m(); const tr=_tr(mm); if(!tr) return;
          const alt=this.cameraAltitude();
          if(!(alt>0)) return;
          /* ⚠ ONLY WHEN THE HORIZON IS IN THE PICTURE — AND THIS IS NOT A TASTE JUDGEMENT, IT IS A
             REGRESSION THIS ROUND CAUSED AND CAUGHT. The far plane is an input to `getBounds()` as
             well as to what is drawn, so stretching it at pitch 0 widened the bounds — and
             js/terrain-water.js FITS ITS MODEL TO THE BOUNDS. tests/sim-tools-wiring-checks.test.mjs (#R176) «a levee drawn on flat
             ground creates a basin that holds water» went from 4 m of water to 0.077 m, because the
             same four million cubic metres were being spread over a far bigger grid. It passes on
             main and failed here, which is the whole of the attribution.
             Looking down there is nothing beyond the horizon to reveal, so below 45° of pitch the
             renderer's own number stands — which is what the note at the top of this method always
             said this did. */
          const tilted=((tr.pitch||0)>=45);
          if(!tilted){ if(tr.autoCalculateNearFarZ===false){ try{ tr.clearNearFarZOverride(); }catch(_){} lastAlt=-1; prisPitch=-1; pending=false; } return; }
          const auto=(tr.autoCalculateNearFarZ!==false);
          const sph=gSpherical(tr);
          /* the altitude moves continuously in a flight; recomputing the plane every frame would
             re-run the matrices twice a frame for a number that has barely changed */
          const moved=(lastAlt<=0)||Math.abs(alt-lastAlt)/lastAlt>=0.05;
          if(auto){
            /* the only moment the transform will tell the truth about its own plane — take it */
            if(tr.farZ>0){ pris=tr.farZ; prisZoom=tr.zoom; prisPitch=(tr.pitch||0); prisH=tr.height; prisW=tr.width; prisSph=sph; }
          } else if(shapeChanged(tr,sph)){
            /* ⚠ THE ONLY REMAINING CLEAR, AND IT IS NOT ON THE ZOOM PATH. Pitch, a resize and the
               sphere↔plane handover are the three things the cache does not model; each is a gesture
               that ends, and re-reading costs the one frame the note above measures. A zoom changes
               none of them. */
            try{ tr.clearNearFarZOverride(); }catch(_){}
            pending=true;
            setTimeout(()=>{ try{ apply(true); }catch(_){} },0);
            return;
          }
          if(!(force||moved||pending)) return;
          lastAlt=alt; pending=false;
          const reach=Math.sqrt(2*R*alt+alt*alt)+Math.sqrt(2*R*PEAK);
          const mult=reach/(10*alt);                 /* against MapLibre's own ten-times-h cap */
          /* looking down the far plane is not what binds — and if one is already in force it has to
             come off, or a stale stretch outlives the view that wanted it */
          if(!(mult>1.05)){ if(!auto){ try{ tr.clearNearFarZOverride(); }catch(_){} prisPitch=-1; } return; }
          /* the pristine plane in TODAY's units: a fixed number of world units, and the world is
             2^zoom pixels across only while the renderer is drawing a sphere (measured above). */
          const base=pris>0 ? (sph ? pris*Math.pow(2,(tr.zoom||0)-prisZoom) : pris) : tr.farZ;
          if(!(base>0)) return;
          tr.overrideNearFarZ(tr.nearZ, base*Math.min(60,mult));
        }catch(_){}
      };
      const onMove=()=>apply(false);
      try{ m.on('move',onMove); m.on('moveend',()=>apply(true)); m.on('pitchend',()=>apply(true)); }catch(_){ return false; }
      this._hzOff=()=>{ try{ m.off('move',onMove); }catch(_){} };
      apply(true);
      return true;
    },
    setCenterClamped(on){ const m=_m(); try{ if(m&&m.setCenterClampedToGround){ m.setCenterClampedToGround(!!on); return true; } }catch(_){} return false; },
    /* (#R172) WHAT DOES TILTING PIVOT AROUND?
         'target' → the point on the map you are looking at (MapLibre's own behaviour, the default)
         'eye'    → the viewpoint itself: the camera turns its head and does not move
       Stated as an INTENT, not a mechanism, because engines differ on which one is free: a positional
       camera (Cesium) pivots about the eye natively and would implement 'target' by orbiting, while
       MapLibre is the other way round and needs the compensation below.
       How, and why it is NOT done by correcting the camera afterwards: MapLibre's jumpTo begins with
       stop(), which aborts an in-progress gesture — traced on a twelve-step ctrl-drag, the pitch stream
       went "S49.0 49.0 58.0 67.0 76.0 78.0 …" untouched but "S49.2 E S49.4 49.4 E" once a correcting
       jumpTo was in the loop: the drag died on the first correction. The supported hook is
       `transformCameraUpdate`, which MapLibre calls with the PROPOSED camera before applying it, so the
       correction rides along with the gesture instead of fighting it.
       The geometry: the eye is `dist·sin(pitch)` back along the bearing from the target and
       `dist·cos(pitch)` above it. Holding the eye and the distance (i.e. the zoom) fixed while the pitch
       changes gives the new target directly — and the target's ELEVATION is what carries the difference,
       which is why setCenterClamped(false) is a precondition (MapLibre pins that elevation to the ground
       otherwise, and a pinned target makes the eye's height a function of zoom and pitch alone). */
    /* (#R176) …AND THAT GEOMETRY IS MERCATOR, NOT A TANGENT PLANE — true, and still not enough.
       #R172-#R175 solved this hook in METRES (110,574 m/° of latitude, 111,320·cos(lat) m/° of longitude
       — a plane laid on the map at the centre); #R176 moved it to Mercator units, which is right for one
       of the renderer's two camera models and wrong for the other.

       (#R177) THE RENDERER HAS TWO CAMERA MODELS AND `globe` USES BOTH.
       Measured on the #R176 build with transform.cameraPosition — the vector MapLibre gets by inverting
       the matrix it draws with, which shares no code with any of these corrections:

           globe z3  Tokyo    drift 7,115 km   eye altitude 8,573 km → 1,948 km during one drag
           globe z6  Tokyo            475 km                1,072 km →   610 km
           globe z10 Tokyo           27.6 km                 67.0 km →  39.4 km
           flat  z6  Tromsø          64.4 km                  453 km →   388 km
           z12 Tokyo                   193 m               16,522 m → 16,588 m

       …while the ruler #R176 shipped read 0 m in every one of those cases, because it was the fix's own
       equation. 「高度が明らかに変わっている」 is the middle column, exactly.

       The two errors it was hiding:
         · Below z12 the app is on the SPHERE (MapLibre's `globe` is vertical-perspective there and plain
           mercator above), and a vertical-perspective camera pivots about a point welded to the SURFACE.
           No mercator-plane algebra describes it — hence kilometres, not metres, of drift.
         · Even in mercator, holding the eye's merc-z constant is not holding its ALTITUDE: merc-z is
           metres ÷ circumferenceAtLatitude(CENTRE), and the centre marches 3.3° north over a tilt at
           Tromsø, shrinking that unit 16 %. 453 km × 16 % is the 64 km.

       So the geometry now lives ONCE, in gEye/gSolve above the adapter, transcribed from _calcMatrices for
       both models — and this hook is the caller. What carries a tilt differs by model and is forced, not
       chosen: mercator spends the target's ELEVATION (which is why setCenterClamped(false) is a
       precondition), the sphere has no such freedom — its pivot is on the surface, so the eye's distance
       from the Earth's centre is fixed by dg and pitch alone — and spends the LOOK DISTANCE, i.e. the
       ZOOM. A pure zoom is still the identity in both, so #R175's dolly is untouched.

       How, and why it is NOT done by correcting the camera afterwards: MapLibre's jumpTo begins with
       stop(), which aborts an in-progress gesture — traced on a twelve-step ctrl-drag, the pitch stream
       went "S49.0 49.0 58.0 67.0 76.0 78.0 …" untouched but "S49.2 E S49.4 49.4 E" once a correcting
       jumpTo was in the loop: the drag died on the first correction. `transformCameraUpdate` gets the
       PROPOSED camera before it is applied, so the correction rides along with the gesture. */
    setTiltPivot(mode){ const m=_m(); if(!m) return false;
      /* ⚠ (MapLibre 6) THROUGH THE PUBLIC SETTER. v6 keeps the hook on the composed camera and the map
         has no `transformCameraUpdate` property any more, so the assignment this used to be creates an
         unrelated field on the map and installs nothing — the eye pivot would silently be off. */
      if(mode!=='eye'){ try{ m.setTransformCameraUpdate(null); }catch(_){ return false; }
        _eyePivot=false; _removeUnderGuard(); _applyZoomFloor(); return true; }
      /* (#R178) give the solve the room the renderer really has before installing the hook —
         see _applyZoomFloor. Done here rather than in the tilt module so an engine whose zoom
         has no such floor simply does nothing, and so the two can never disagree. */
      _eyePivot=true; _applyZoomFloor();
      /* (#R179) …and let the renderer's own underground correction see the camera this hook is
         going to produce, since it runs BEFORE this hook and would otherwise rewrite the pitch
         to 90 on every frame of a look-up. See the block above _installUnderGuard. */
      _installUnderGuard(m);
      /* The PROPOSED camera lives in its own running state (MapLibre keeps a `_requestedCameraState` while
         a transformCameraUpdate hook is installed) and does NOT receive our override — so "did this update
         also move the centre?" has to be asked of the proposal's own history, not of the applied map, or
         every frame after the first correction looks like travel. Measured both ways: comparing against the
         applied centre made a tilt drag drift 5.3 km; comparing like with like holds it at 0. */
      let req=null;
      try{
        m.setTransformCameraUpdate((t)=>{
          /* (maplibre-619) 6.19 hands the hook the corrected camera's METRICS — a state, with no projection
             of its own and no constrain; _TrView answers both from the renderer's functions */
          t=_asTr(_cam(m),t)||t;
          let cur, was;
          try{ cur={ lng:t.center.lng, lat:t.center.lat, zoom:t.zoom, bearing:t.bearing, pitch:t.pitch };
               /* "before" is read from the LIVE map, not from a cache of what we returned last time:
                  MapLibre runs its underground correction and its constraints after us, so a cached
                  value slowly diverges from what was actually applied (measured: 392 m of drift over a
                  116° drag, 8 m when read live). */
               /* (maplibre-619) the camera drawn before this update — see _wasCamera */
               was=_wasCamera(m); if(!was) return {};
          }catch(_){ return {}; }
          const last=req; req=cur;
          if(!isFinite(cur.pitch)) return {};
          /* ONLY when the update is not a journey. A flyTo that travels somewhere is asking to look at
             a PLACE, and re-anchoring the eye would land it short — measured: "fly to Paris, pitch 55"
             arrived 4.3 km off centre. Tilt gestures and easeTo({pitch}) leave the centre alone, so this
             one test separates "turn your head" from "go there" without having to guess at easing state
             (drag INERTIA is an easeTo too, and it must stay anchored). */
          /* (#R173) "did the centre move?" has to be asked of BOTH histories. The proposal lives in
             MapLibre's `_requestedCameraState`, which is thrown away and re-cloned from the APPLIED
             transform between interactions — so after one anchored tilt, the next gesture's very first
             proposal carries our corrected centre and looks like a 16 km journey next to the previous
             proposal's. Measured: tilt to 120° (anchored, eye still), then easeTo({pitch:60}) — declined
             as "travel" and the eye climbed 18.6 km. A frame is travel only when the centre differs from
             the previous proposal AND from the camera actually on screen; matching either one means the
             map is where we put it and this is an attitude change, not a journey. */
          const movedFromLast=!!last&&(Math.abs(cur.lng-last.lng)>1e-9||Math.abs(cur.lat-last.lat)>1e-9);
          const movedFromApplied=Math.abs(cur.lng-was.lng)>1e-9||Math.abs(cur.lat-was.lat)>1e-9;
          /* (#R175) HOW FAR THIS UPDATE DOLLIES — the look distance is c2c·metres-per-pixel and
             metres-per-pixel halves per zoom level, so the ratio is 2^(Δzoom) at any latitude.
             (#R177) …and Δ FROM WHAT is the same question #R173 answered for the centre: the
             proposal lives in `_requestedCameraState`, which never receives our overrides. The
             sphere branch below now returns a ZOOM, so the applied zoom diverges from the
             proposed one exactly as the centre already did — and comparing across that gap
             reads every frame of a plain tilt as a 2.3 % zoom (measured on a globe z3 drag:
             cur z3 against was z2.967, six frames running). Ask the proposal's own history;
             fall back to the applied zoom only on the first frame, where the proposal has just
             been cloned from it and the two agree by construction. */
          /* (#R177) …and "Δ from WHAT" has to be asked of BOTH histories, exactly as #R173
             established for the centre. Once the sphere branch returns a zoom, the applied zoom
             and the proposed one diverge, and WHICH of them the proposal was derived from
             depends on the gesture:
               · a DRAG keeps one running `_requestedCameraState`, so the proposal's zoom is
                 unchanged frame to frame while the applied zoom moves under it — the answer is
                 in `last`. (Measured against the applied zoom instead: a plain globe z3 tilt
                 read as a 2.3 % dolly on every frame, cur z3 against was z2.967.)
               · `setPitch`/`jumpTo` re-clone the proposal FROM the applied camera, so the
                 proposal's zoom is the corrected one and `last` is a round stale — the answer
                 is in `was`. (Measured against `last` instead: a 0-180° sweep at globe z4 held
                 the viewpoint only to pitch 2, while a real ctrl-drag held it perfectly.)
             Matching EITHER reference means nobody asked to zoom; only differing from both is
             a real one. */
          const zSame=(!!last&&Math.abs(cur.zoom-last.zoom)<1e-9)||Math.abs(cur.zoom-was.zoom)<1e-9;
          const zRef=zSame?cur.zoom:((last&&isFinite(last.zoom))?last.zoom:was.zoom);
          const k=(isFinite(cur.zoom)&&isFinite(zRef))?Math.pow(2,zRef-cur.zoom):1;
          const zoomed=isFinite(k)&&k>0&&Math.abs(k-1)>1e-12;
          /* (#R177) which of the renderer's two camera models is on screen for THIS proposal */
          const sphere=gSpherical(t);
          let tile=512; try{ const v=t.tileSize; if(isFinite(v)&&v>0) tile=v; }catch(_){}
          const c2c=gC2C(t,_tr(m));
          /* (#R177) A STALE TARGET ALTITUDE IS A HAZARD BY ITSELF, whatever this frame decides.
             MapLibre sizes its frustum from `cameraToCenterDistance + elevation·pixelPerMeter`,
             and a target left thousands of look-distances up is the shape of camera that froze
             the renderer. It gets there by inheritance, not by any one solve: a tilt past the
             horizon legitimately wants its mercator target 8,538 km up at z3, and if the frames
             after it DECLINE (nothing to correct) the number survives into a z15 camera where
             it is 7,822 look-distances. `isGlobeRendering` follows the RENDER, so the frame
             that crosses the swap cannot be relied on to clean up either. So bound it here,
             once, against the camera actually on screen — and hand that back on every path
             below, including the ones that otherwise change nothing. */
          let capEl=null;
          if(was.elevation){
            /* against the camera being PROPOSED, not the one being left: 16,373 km is a
               proportionate target at z3 with a 10,570 km look distance and an absurd one at
               z15 with a 2 km one, and the frame that carries it across is exactly the frame
               that declines (at z3/pitch 175 the eye is below the surface, so the sphere solve
               has no answer and rightly says so). Not conditioned on the model either: on the
               sphere the number is inert, so bounding it there costs nothing and saves the
               mercator camera that inherits it. */
            const lookNow=(c2c/(tile*Math.pow(2,cur.zoom)))*GEO_CIRC*Math.cos(cur.lat*GEO_RAD);
            const capNow=50*Math.abs(lookNow);
            if(isFinite(capNow)&&capNow>0&&Math.abs(was.elevation)>capNow) capEl=Math.sign(was.elevation)*capNow;
          }
          const NOOP=()=>(capEl!=null?{ elevation:capEl }:{});
          /* ══ (#R179) A DECLARED ZOOM OR CENTRE WINS OUTRIGHT ═══════════════════════════════
             Before any of the history comparisons, because they are guesses and this is not one:
             the caller named these properties (see _declare above the adapter). Two measured
             defects live here, and both are the eye-hold competing with an explicit instruction.

             What a JOURNEY's eye should do is then fully determined by the camera that was asked
             for, so nothing is inherited: the look-at target goes back to the ground, which is
             what `elevation: 0` means and what MapLibre does natively. That single line is the
             whole of defect ② — 「見上げてから飛ぶと視点が 3.3 倍高い」 — because the 7,998,269 m
             the look-up needed was simply still there. */
          /* A DECLARED CENTRE is a journey; a declared ZOOM on its own is a DOLLY.
             Measured, that distinction is the whole of it. Resetting the target to the ground on
             any declared zoom looked right and was wrong: the zoom button while looking up then
             re-derived a camera whose grounded target puts the eye at look·cos p, i.e. BELOW sea
             level past the horizon (−2,143,365 m at globe z5, pitch 180), and MapLibre's own
             rescue for that shape cannot run because its arithmetic throws on the degenerate pair.
             A zoom with no centre is #R175's dolly and the branches below already implement it —
             the eye is held and scaled by k, so it stays wherever it was, above ground. */
          if(_decl&&_decl.center){
            /* …and a journey whose declared pitch is past the horizon asks for a camera under the
               map. 90° is where a grounded target puts the eye at sea level, and it is MapLibre's
               own answer (its correction clamps there); it only fails to apply it itself because
               calculateCameraOptionsFromTo throws when the eye coincides with the centre. Looking
               up is a TILT, and a tilt names a pitch and no centre, so it never lands here. */
            const cp=Math.cos((cur.pitch||0)*GEO_RAD);
            _lastBranch='journey/'+(sphere?'sphere':'merc')+(cp<0?' pitch→90':'');
            return (cp<0&&!sphere)?{ elevation:0, pitch:90 }:{ elevation:0 };
          }
          if(movedFromApplied&&(movedFromLast||!last)){
            /* Travel — a flyTo/pan is asking to look at a PLACE, so the centre is left alone (#R173).
               (#R175) But a journey that also ZOOMS still has to carry the look-at target's altitude
               with it, for the same reason the anchored branch below does: the target is only on the
               ground while nothing has tilted, and a target left at a fixed altitude while the look
               distance shrinks is one the camera converges ON. Wheel zoom is exactly this shape —
               MapLibre zooms around the POINTER, so the centre moves and every frame lands here. */
            /* (#R177) On the SPHERE there is nothing to carry: the pivot is the surface point, so
               the target's elevation moves the camera not at all. Zero it on EVERY such frame,
               zooming or not — a declined frame leaves the previous value in place, and a
               mercator-era one that rode along this way is what froze the renderer (see gSolve).
               Inert here by construction, so it costs nothing. */
            /* (#R179) …and the WHEEL is this branch (MapLibre zooms about the pointer, so the
               centre moves and every notch lands here). That is where defect ① was measured:
               eye altitude ratio −0.193 zooming in at pitch 105°. Same limit as the declared
               path above, so the gesture and the button agree. */
            if(sphere){
              const zc=zoomed?gLimitZoom(cur,c2c,tile,was.zoom):null;
              _lastBranch='travel/sphere'+(zoomed?(' z'+cur.zoom.toFixed(2)+'→'+(zc==null?'—':zc.toFixed(2))):'');
              return (zc!=null)?{ elevation:0, zoom:zc }:{ elevation:0 };
            }
            _lastBranch='travel/merc'+(zoomed?' dolly':'');
            if(!zoomed) return NOOP();
            if(!was.elevation) return NOOP();
            /* (#R177) …and bounded by the same rule the anchored branch uses. Unbounded, a
               target altitude carried in from an extreme tilt survives every pan: measured
               16,373 km at z15 — 7,822 look-distances — which is the shape of camera that
               froze the renderer. */
            const look=(c2c/(tile*Math.pow(2,cur.zoom)))*GEO_CIRC*Math.cos(cur.lat*GEO_RAD);
            let el=was.elevation*k;
            const cap=50*Math.abs(look);
            if(isFinite(cap)&&cap>0&&Math.abs(el)>cap) el=Math.sign(el)*cap;
            return isFinite(el)?{ elevation:el }:{};
          }
          /* (#R173) …and it must answer EVERY such update, including the ones that change nothing.
             #R172 returned {} whenever the pitch had not moved since the last frame, and that is what
             「視点の位置は一切変えない」 was still failing on: _applyUpdatedTransform starts from the
             PROPOSED transform — whose centre and elevation never carry our corrections — so a frame
             this hook declines applies the proposal verbatim and wipes every correction before it.
             Traced on a 50°→180° ctrl-drag: eleven frames anchored the eye perfectly at 12,059 m and
             then the twelfth, a repeat of pitch 180 with nothing to do, put the elevation back to 0 and
             dropped the eye to −18,606 m. The same last-frame snap-back moved easeTo({pitch}) by 18.6 km.
             Solving with an unchanged pitch is the IDENTITY (the eye is derived from the applied camera
             and immediately solved back into it), so answering always costs nothing and closes the hole. */
          try{ if(window.__fsCamActive) return NOOP(); }catch(_){}
          /* WHERE THE EYE IS NOW — the applied camera run through the renderer's own geometry, with the
             look distance already scaled by `k` so that a zoom in the same update lands as the DOLLY it
             is (#R175). Both statements the last three rounds traded against each other — "hold the eye
             while the attitude changes" and "a zoom is a dolly" — are this one call. */
          const anchor=gEye(was,c2c,tile,sphere,k);
          if(!anchor) return NOOP();
          /* …and the camera that puts it back there at the NEW attitude. Never declines: #R173 proved a
             refused frame is applied verbatim and wipes every correction before it — that is what the old
             |lat|>89.5 guard did when it produced a 23,152 km single-frame snap at z3 (「挙動もぎこちない」).
             Out-of-range answers are CLAMPED, and `hint` keeps the sphere's two-branch latitude solve on
             the branch nearest the proposal so it cannot flip between frames. */
          /* (#R178) the renderer's own "would you keep this camera?" — see gGuard. Built from
             the PROPOSED transform, so it already knows the projection, the canvas size and the
             zoom range that will be in force when the answer is applied. */
          const guard=gGuard(t);
          const sol=gLimitPitch(anchor,cur.pitch,cur.bearing,c2c,tile,cur.zoom,sphere,cur,guard,was.pitch);
          if(!sol){ _lastBranch='held/no-solution'; return NOOP(); }
          _lastBranch='held/'+(sphere?'sphere':'merc')+' p'+cur.pitch.toFixed(1)+
                      (sol.pitch!=null?('→'+sol.pitch.toFixed(1)):'');
          const out={ elevation:sol.elevation };
          /* (#R178) …and the tilt stops where the viewpoint stops being holdable. Only set when
             gLimitPitch actually had to saturate — an untouched pitch must not be re-asserted,
             or every frame would re-apply a value MapLibre already has and the drag would
             fight its own handler. */
          if(sol.pitch!=null&&isFinite(sol.pitch)) out.pitch=sol.pitch;
          /* a real LngLat, not a pair: the renderer hands the override straight to
             Transform.setCenter. Omitted when the solve has no centre to offer — past the reach
             of the sphere's parameterisation the least-moving answer is the proposal's own. */
          if(isFinite(sol.lng)&&isFinite(sol.lat)){
            try{ out.center=new maplibregl.LngLat(sol.lng,sol.lat); }catch(_){ out.center={lng:sol.lng,lat:sol.lat}; }
          }
          /* only the sphere returns a zoom, and only because its pivot leaves no other freedom */
          if(sol.zoom!=null&&isFinite(sol.zoom)) out.zoom=sol.zoom;
          return out;
        });
      }catch(_){ return false; }
      return true; },
    /* (#R179) the two halves of the eye pivot, reported rather than assumed — see the contract note */
    /* ⚠ (MapLibre 6) both halves are read where v6 keeps them — the composed camera — not off the map,
       which has neither: reading `m.transformCameraUpdate` would report «no hook» with the hook
       installed, and the map's own correction (_UG_NAME) would report 'n/a' with the guard active. */
    eyePivotDiag(){ const m=_m(), c=_cam(m);
      return { pivot:_eyePivot,
               hook:(()=>{ try{ return !!(c&&c.transformCameraUpdate); }catch(_){ return false; } })(),
               underGuard:(!c||typeof c[_UG_NAME]!=='function')?'n/a'
                          :(_ugShim?'active':'off'),
               /* which renderer method the repair sits over — so a probe asks the adapter rather than
                  keeping its own copy of a name MapLibre has already renamed once (6.13) */
               underGuardName:_UG_NAME,
               /* (#R179) what the last caller DECLARED, and what the hook last did with it. Reported
                  because the declaration is the thing that replaced six rounds of history-guessing:
                  if it silently stopped arriving, every declared camera would go back to fighting
                  the eye-hold and the two defects fixed this round would return with no test
                  failing on the mechanism itself. */
               decl:_decl?{ zoom:!!_decl.zoom, center:!!_decl.center, pitch:!!_decl.pitch }:null,
               lastBranch:_lastBranch }; },
    project(ll){ const m=_m(); return m?m.project(ll):null; }, unproject(pt){ const m=_m(); return m?m.unproject(pt):null; },
    /* (map-next) IS THIS SCREEN POINT ON THE EARTH AT ALL? unproject() answers for every pixel — on the globe a press in
       the black space beside the disc comes back as a point on the far limb (measured: a press 10 px left of the disc at
       zoom 1.7 → 10.42°N 70.63°W, a place behind the globe), and with pitch the sky comes back as a point on the horizon.
       A tool that turns a press into a vertex has to know the difference. The renderer's own answer — the ray from the
       eye through the pixel meets the sphere (globe) / the point is below the horizon or on the terrain mesh (flat) —
       is the one MapLibre itself asks before zooming around a point. true / false, or null when it cannot be asked. */
    onSurface(pt){ const m=_m(); const t=_tr(m); if(!t||typeof t.isPointOnMapSurface!=='function') return null;
      try{ const p=Array.isArray(pt)?{x:+pt[0],y:+pt[1]}:{x:+pt.x,y:+pt.y}; return !!t.isPointOnMapSurface(p,(m&&m.terrain)||undefined); }catch(_){ return null; } },
    /* (#R173) WHERE ON SCREEN IS A POINT THAT IS UP IN THE AIR? project() answers only for the ground,
       and MapLibre's own hit-testing has the same blind spot: queryRenderedFeatures on a fill-extrusion
       answers at the FOOTPRINT, not at the body — measured on an aircraft at 11,003 m with the glyph
       drawn at y=272 and its ground point at y=388, the only pixel that reported a feature was 388, at
       every zoom and in both regimes. So nothing lifted into the air could be hovered or clicked where
       it is drawn. This projects a real (lng, lat, altitude) through the renderer's own matrices —
       the custom-layer projection data, through the prelude's projectTileFor3D (see _lifted: under
       5.24 this was transform.getMatrixForModel, which v6 removed) — so it is right on the globe as
       well as on the flat map.
       Returns null when the point is behind the camera. */
    projectAltitude(ll,altM){ const m=_m(); if(!m) return null;
      try{
        const P=_lifted(m); if(!P) return null;
        const lng=(ll&&ll.lng!=null)?ll.lng:(ll?ll[0]:0), lat=(ll&&ll.lat!=null)?ll.lat:(ll?ll[1]:0);
        const la=Math.max(-89.9999,Math.min(89.9999,+lat||0))*Math.PI/180;
        const mx=(180+(+lng||0))/360, my=(180-(180/Math.PI)*Math.log(Math.tan(Math.PI/4+la/2)))/360;
        const o=[0,0]; if(!P(mx,my,altM,o,0)) return null;
        return { x:o[0], y:o[1] };
      }catch(_){ return null; } },
    terrainElevation(ll,o){ const m=_m(); return (m&&m.queryTerrainElevation)?m.queryTerrainElevation(ll,o):null; },
    witnessObjects(source,readers,ids){
      const m=_m(); if(!m||!hasWitnessObjectIds(m.getSource(source))) return null;
      return mapLibreWitnessObjects(readers,ids,(layer,prop)=>m.getPaintProperty(layer,prop),id=>{
        const feature={source,id};
        m.setFeatureState(feature,{[OBJECT_WITNESS_HIDDEN]:true});
        return ()=>m.removeFeatureState(feature,OBJECT_WITNESS_HIDDEN);
      });
    },
    queryRenderedFeatures(g,o){ const m=_m(); return (m&&m.queryRenderedFeatures)?m.queryRenderedFeatures(g,o):[]; }, /* (map-a11y-structure) a primary press at a screen point, as the renderer's own click event — so every click owner, claim and popup runs exactly as for a pointer (js/map-narrator.js walks features with it) */ pressAt(pt){ const m=_m(); if(!m||!pt) return false; try{ const r=m.getCanvas().getBoundingClientRect(); m.fire(new maplibregl.MapMouseEvent('click',m,new MouseEvent('click',{clientX:r.left+pt.x,clientY:r.top+pt.y,bubbles:true,cancelable:true}))); return true; }catch(_){ return false; } },
    /* ⚠ (#R730) A PREDICATE ANSWERS, IT DOES NOT THROW: `m.getSource`/`getLayer` read `this.style`, null
       until the first style loads, so these threw instead of saying «no» (tests/monitors.spec.js). */
    hasSource(id){ try{ const m=_m(); return !!(m&&m.getSource(id)); }catch(_){ return false; } }, addSource(id,d,opts){ const m=_m(); if(m&&!m.getSource(id)){ _sd.forget(id); _addSourceCarryingCredit(m,id,d); if(opts?.diffable) _sd.diff[id]=true; } },
    /* (#R322) the one operation MapLibre does NOT deduplicate: setData posts the whole collection
       to the worker for a full reparse, with no comparison anywhere. The decision is skipData in
       js/geo-command-log.js; `opts.revision` is how a caller says it reuses one object. */
    setSourceData(id,data,opts){ const m=_m(); const s=m&&m.getSource(id);
      if(!(s&&s.setData)) return absent(_cmd,'sourceData',id);
      if((CMD.on||CMD.skip.sourceData)&&skipData(_cmd,id,s,data,opts,_sd)) return;
      if(_sd.diff[id]||opts?.diffable||opts?.diff) _diffLatest.set(s,data);
      /* ⚠⚠ (#R344) {add,remove} INSTEAD OF THE WHOLE COLLECTION, when the caller can identify its
         own features. `data` stays the truth — a source that never took a `diffable` whole write, an
         adapter without `updateData`, or a throw all fall back to it. See tests/layer-warnings-drawing-checks.test.mjs (#R344).mjs. */
      const _d=(opts&&opts.diff&&_sd.diff[id]&&s.updateData
        &&((opts.diff.add?.length||0)+(opts.diff.remove?.length||0)+(opts.diff.update?.length||0)))?opts.diff:null;
      if(_d){ const _td=t0(); try{
        const sent=s.updateData(_d);
        // MapLibre errors can arrive after another viewport was submitted.
        // Re-establish the full source from the most recent write in that case.
        void sent?.catch?.(()=>{
          try { if(m.getSource(id)===s) void s.setData(_diffLatest.get(s))?.catch?.(()=>{}); } catch(_){}
        });
        _cmd.diffed('sourceData'); t1(_cmd,'sourceData',_td); return;
      }catch(_){} }
      _sd.diff[id]=!!(opts&&(opts.diffable||opts.diff));   /* a diff that had to fall back keeps the permission */
      const _t=t0(); s.setData(data); t1(_cmd,'sourceData',_t); }, removeSource(id){ const m=_m(); _sd.forget(id); try{ if(m&&m.getSource(id)) m.removeSource(id); }catch(_){} },
    /* ══ (#R193) A PICTURE OVER A GEOGRAPHIC QUAD THAT CHANGES EVERY FRAME ══════════════════════
       The app had exactly one way to put a computed field on the map: an `image` source holding a
       URL, repointed with updateImage. Every consumer therefore paid a PNG ENCODE plus a base64
       data-URL plus a decode for each new picture, which is fine at one picture per user action and
       ruinous at sixty per second — measured on the #R192 tsunami panel, that path alone held
       playback to 9.3 fps and advanced two frames in eight seconds.

       So the contract gets the thing an animation actually needs: a surface the app paints into and
       an engine that uploads it as a texture, with no encoder anywhere. `draw(ctx, w, h)` is called
       by the ENGINE whenever it needs the current picture, which is what lets the two renderers
       disagree about how to get it:

         · MapLibre has a `canvas` source. One canvas, painted on demand; `play()`/`pause()` is how
           that source is told the pixels moved, and pausing between touches is what keeps a still
           frame from re-uploading a texture sixty times a second for no reason.
         · Cesium re-uploads a material's image only when the VALUE changes by identity, so the same
           canvas handed back every frame would never appear to change. Its adapter keeps two and
           alternates — see js/cesium-engine.js. The app must not know that, which is the whole point
           of it being a draw callback rather than a canvas.

       An engine without either answers false and the caller keeps whatever it had.

       ══ (#R195) …AND THE IMAGE IS NOT PARAMETERISED BY LATITUDE ═══════════════════════════════════
       「アニメーションの位置がおかしい」. A `canvas`/`image` source is placed by four corner
       coordinates, and MapLibre draws it as ONE QUAD whose vertices are those corners converted to
       Web-Mercator. The texture is therefore interpolated linearly in MERCATOR Y — including under
       the globe projection, which is Mercator coordinates wrapped onto a sphere. Hand it a field
       sampled at EQUAL STEPS OF LATITUDE and every row lands at the wrong place: measured on the
       #R193 tsunami box (6.3°N–70.3°N), the pixel drawn at the epicentre's latitude carried the water
       from 30.3°N — **8.05° ≈ 895 km out**, growing towards the middle of the box and vanishing only
       at its two edges. It is exactly the "latitude drift" the Köppen layer avoids by shipping a
       Web-Mercator-reprojected PNG (js/data-layers.js), and nothing in the contract said so.

       So the contract now answers the question the painter has to ask: WHAT LATITUDE IS ROW r? The
       engine knows, because the engine chose the parameterisation — Mercator here, geographic for
       Cesium's rectangle. The painter stays in geographic coordinates and looks its rows up. */
    imageRowLatitudes(coordinates,height){
      const H=Math.max(1,height|0);
      if(!coordinates||!coordinates.length) return null;
      let n=-90,s=90;
      for(let k=0;k<coordinates.length;k++){ const la=+coordinates[k][1];
        if(!isFinite(la)) continue; if(la>n) n=la; if(la<s) s=la; }
      if(!(n>s)) return null;
      /* the same ±85.0511° clamp the projection itself uses; beyond it Mercator Y is unbounded */
      const R=Math.PI/180, LIM=85.051129;
      const my=(la)=>Math.log(Math.tan(Math.PI/4+Math.max(-LIM,Math.min(LIM,la))*R/2));
      const y0=my(n), y1=my(s), out=new Float64Array(H);
      for(let r=0;r<H;r++){ const y=y0+(y1-y0)*(r+0.5)/H;
        out[r]=(2*Math.atan(Math.exp(y))-Math.PI/2)/R; }
      return out;
    },
    addDynamicImage(id,o,before){
      const m=_m(); if(!m||!o||typeof o.draw!=='function') return false;
      try{
        const W=Math.max(1,o.width|0), H=Math.max(1,o.height|0);
        let cv=this._dynImg&&this._dynImg.get(id);
        if(!cv){
          cv=document.createElement('canvas'); cv.width=W; cv.height=H;
          if(!this._dynImg) this._dynImg=new Map();
          this._dynImg.set(id,cv);
        } else if(cv.width!==W||cv.height!==H){ cv.width=W; cv.height=H; }
        cv._imDraw=o.draw;
        try{ o.draw(cv.getContext('2d'),W,H); }catch(_){}
        /* (#R196) …and a dynamic image may carry an ATTRIBUTION. The tsunami's pixels are the app's
           own arithmetic and need none; the night-lights image is NASA's VIIRS Black Marble and does,
           so the renderer's attribution control has to be told. */
        if(!m.getSource(id)) _addSourceCarryingCredit(m,id,Object.assign({type:'canvas',canvas:cv,coordinates:o.coordinates,animate:false},
          o.attribution?{attribution:o.attribution}:{}));
        const lid=id+'-lyr';
        if(!m.getLayer(lid)) m.addLayer({ id:lid, type:'raster', source:id,
          paint:{ 'raster-opacity':(o.opacity==null?1:o.opacity), 'raster-fade-duration':0,
                  'raster-resampling':(o.smooth===false?'nearest':'linear') } },
          (before&&m.getLayer(before))?before:undefined);
        return true;
      }catch(_){ return false; }
    },
    /* the pixels moved: repaint and let the source copy the canvas on the next frame, then stop it
       copying again until the next touch */
    touchDynamicImage(id){
      const m=_m(); if(!m) return false;
      const cv=this._dynImg&&this._dynImg.get(id); if(!cv) return false;
      try{ cv._imDraw&&cv._imDraw(cv.getContext('2d'),cv.width,cv.height); }catch(_){}
      try{
        const s=m.getSource(id); if(!s||!s.play) return false;
        s.play();
        /* the stop timer is PER IMAGE. One shared timer would let a second dynamic image's touch
           cancel the first one's pause, and a canvas source left playing repaints the whole map every
           frame forever — the exact cost this primitive exists to avoid. */
        if(cv._imStop) clearTimeout(cv._imStop);
        cv._imStop=setTimeout(()=>{ try{ const s2=_m()&&_m().getSource(id); s2&&s2.pause&&s2.pause(); }catch(_){} },140);
        m.triggerRepaint&&m.triggerRepaint();
        return true;
      }catch(_){ return false; }
    },
    setDynamicImageOpacity(id,v){ try{ this.setPaint(id+'-lyr','raster-opacity',v); return true; }catch(_){ return false; } },
    setDynamicImageCoords(id,c){ const m=_m(); try{ const s=m&&m.getSource(id); if(s&&s.setCoordinates){ s.setCoordinates(c); return true; } }catch(_){} return false; },
    hasDynamicImage(id){ const m=_m(); return !!(m&&m.getSource(id)); },
    removeDynamicImage(id){
      const m=_m();
      try{ const c0=this._dynImg&&this._dynImg.get(id); if(c0&&c0._imStop) clearTimeout(c0._imStop); }catch(_){}
      try{ if(m&&m.getLayer(id+"-lyr")) m.removeLayer(id+"-lyr"); }catch(_){}
      try{ const s=m&&m.getSource(id); if(s&&s.pause) s.pause(); }catch(_){}
      try{ if(m&&m.getSource(id)) m.removeSource(id); }catch(_){}
      try{ this._dynImg&&this._dynImg.delete(id); }catch(_){}
      return true;
    },
    hasLayer(id){ try{ const m=_m(); return !!(m&&m.getLayer(id)); }catch(_){ return false; } }, addLayer(d,b){ const m=_m(); try{ if(m&&!m.getLayer(d.id)) m.addLayer(hasWitnessObjectIds(m.getSource(d.source)) ? witnessLayer(d) : d,b); }catch(_){} }, removeLayer(id){ const m=_m(); try{ if(m&&m.getLayer(id)) m.removeLayer(id); }catch(_){} },
    setVisible(id,v){ const m=_m(); try{ if(m&&m.getLayer(id)) m.setLayoutProperty(id,'visibility',v?'visible':'none'); }catch(_){} }, isVisible(id){ try{ const m=_m(); if(!(m&&m.getLayer(id))) return false; return m.getLayoutProperty(id,'visibility')!=='none'; }catch(_){ return false; } },
    /* (#R322) the existence check already has the StyleLayer in hand, so "does the renderer
       already hold this?" costs one property read off an object we fetched anyway — no clone,
       no second lookup. MapLibre would refuse the repeat one frame later regardless (see the
       header); the tally is what says whether getting there first is worth anything. */
    setPaint(id,p,v,o){ const m=_m(); if(!m) return; const Y=m.getLayer(id);
      if(!Y) return absent(_cmd,'paint',id);
      const painted=p.endsWith('-opacity')&&hasWitnessObjectIds(m.getSource(Y.source)) ? witnessPaint(Y.type,p,v) : v;
      if((CMD.on||CMD.skip.paint)&&skipProp(_cmd,'paint',id,Y.getPaintProperty?Y.getPaintProperty(p):undefined,painted)) return;
      /* An opacity value selected by the reader should reach the next frame. Preserve deliberate
         cross-fades (such as new imagery arriving) when the painter declares its own transition. */
      if(p.endsWith('-opacity')||p==='hillshade-exaggeration'){
        const key=p+'-transition', transition=Y.getPaintProperty?.(key);
        if(!transition||(o?.immediate&&(transition.duration!==0||transition.delay!==0))) m.setPaintProperty(id,key,{duration:0,delay:0});
      }
      const _t=t0(); m.setPaintProperty(id,p,painted); t1(_cmd,'paint',_t); },
    /* `o` is MapLibre's StyleSetterOptions, passed through untouched. Its one member, `validate`,
       is documented as «a performance optimization that should only be used if you have previously
       validated the values»: the caller decides that, never this adapter. The one caller that says
       `{validate:false}` is js/place-labels.js for js/hist-cities.js's generated era expression. */
    setLayout(id,p,v,o){ const m=_m(); if(!m) return; const Y=m.getLayer(id);
      if(!Y) return absent(_cmd,'layout',id);
      if((CMD.on||CMD.skip.layout)&&skipProp(_cmd,'layout',id,Y.getLayoutProperty?Y.getLayoutProperty(p):undefined,v)) return;
      const _t=t0(); m.setLayoutProperty(id,p,v,o); t1(_cmd,'layout',_t); },
    setOpacity(id,v){ const m=_m(); if(!(m&&m.getLayer(id))) return; let t=''; try{ t=m.getLayer(id).type; }catch(_){} const p={raster:'raster-opacity',fill:'fill-opacity',line:'line-opacity',circle:'circle-opacity',symbol:'icon-opacity','fill-extrusion':'fill-extrusion-opacity',heatmap:'heatmap-opacity'}[t]; if(p) this.setPaint(id,p,v); },
    on(e,c){ const m=_m(); if(m) m.on(e,c); }, off(e,c){ const m=_m(); if(m) m.off(e,c); }, once(e,c){ const m=_m(); if(m) m.once(e,c); },
    /* (#R160) Phase-2 contract broadening — the common camera getters, zoom controls, render + feature-state ops
       that call sites still reach for on the raw map. Each is a 1:1 pass-through (byte-identical behaviour), so
       adopting them anywhere is safe, and a future adapter (Cesium/Earth) only has to implement these. */
    getZoom(){ const m=_m(); return m?m.getZoom():null; }, getCenter(){ const m=_m(); return m?m.getCenter():null; },
    /* (map-motion) where the moving camera will stop, when that is known — {zoom, center:[lng,lat], size:[w,h]} or null */
    destination(){ return _destination(_m()); },
    /* (map-motion) call `fn` each time a destination becomes known; returns an unsubscribe */
    onDestination(fn){ const m=_m(); if(!m||typeof fn!=='function') return false;
      const subs=m.__imDestSubs||(m.__imDestSubs=new Set()); subs.add(fn); return ()=>subs.delete(fn); },
    getBearing(){ const m=_m(); return m?m.getBearing():0; }, getPitch(){ const m=_m(); return m?m.getPitch():0; }, getBounds(){ const m=_m(); return m?m.getBounds():null; },
    /* (#R179) the zoom controls DECLARE a zoom — the case that ran away to z −5.54 on the sphere */
    zoomTo(z,o){ const m=_m(); if(m){ _declare(m,{zoom:true}); m.zoomTo(z,o); } },
    zoomIn(o){ const m=_m(); if(m){ _declare(m,{zoom:true}); m.zoomIn(o); } },
    zoomOut(o){ const m=_m(); if(m){ _declare(m,{zoom:true}); m.zoomOut(o); } },
    stop(){ const m=_m(); if(m&&m.stop) m.stop(); },
    resize(){ const m=_m(); if(m&&m.resize) m.resize(); }, triggerRepaint(){ const m=_m(); if(m&&m.triggerRepaint) m.triggerRepaint(); }, redraw(){ const m=_m(); if(m&&m.redraw) m.redraw(); }, getCanvas(){ const m=_m(); return (m&&m.getCanvas)?m.getCanvas():null; },
    /* (#R202) HOW MANY DEVICE PIXELS PER CSS PIXEL THE RENDERER IS DRAWING. The app already chooses
       this once at create time (#3: a phone at DPR 3 is capped to 2); this is the same number, asked
       for and changed while running, which is what lets js/render-scale.js spend fewer fragments
       during a gesture and all of them on the frame the gesture lands on. */
    getRenderScale(){ const m=_m(); try{ return (m&&m.getPixelRatio)?m.getPixelRatio():null; }catch(_){ return null; } },
    setRenderScale(r){ const m=_m(); try{ if(m&&m.setPixelRatio&&isFinite(r)&&r>0){ m.setPixelRatio(r); return true; } }catch(_){} return false; },
    /* (globe-polish) `pixelRatio` is passed explicitly at construction, which makes getPixelRatio() `_override ?? devicePixelRatio`
       answer the BOOT value forever. Re-apply devicePixelRatio (capped by cap()) when the browser's own `(resolution: Ndppx)` query
       stops matching or the window resizes — browser zoom and a drag to another monitor. A ratio someone else set (setRenderScale:
       a quality governor, a capture) is left alone: only a value this function applied last is replaced. */
    followDevicePixelRatio(cap){
      const m=_m(); if(!m||!m.setPixelRatio||!m.getPixelRatio||_dprFollowing) return false; _dprFollowing=true;
      const want=()=>Math.min(window.devicePixelRatio||1,(typeof cap==='function'?cap():Infinity)||Infinity);
      let applied=m.getPixelRatio(), mq=null;
      const sync=()=>{ try{ const w=want(); if(m.getPixelRatio()===applied&&w!==applied){ applied=w; m.setPixelRatio(w); } }catch(_){} };
      const onChange=()=>{ sync(); arm(); };
      const arm=()=>{ try{ if(mq) mq.removeEventListener('change',onChange); mq=window.matchMedia('(resolution: '+(window.devicePixelRatio||1)+'dppx)'); mq.addEventListener('change',onChange); }catch(_){} };
      window.addEventListener('resize',sync); arm(); sync(); return true;
    },
    /* ⚠ (#R252) WHICH FACE DRAWS CJK — CHANGEABLE, NOT FROZEN AT CREATE TIME. `localIdeographFontFamily`
       is a CONSTRUCTOR option, so the per-language family was handed over once; js/map-typography.js holds
       the measurement and the reason. `setGlyphs()` with the URL the style already has is THE PUBLIC WAY to
       say «the glyphs changed»: it empties the glyph cache (the TinySDF built from the OLD family included)
       and reloads every glyph-dependent tile, so ALL symbol layers re-lay out — not the ones a caller
       remembers. `_localIdeographFontFamily` goes with it so a later setStyle() keeps today's face. */
    setCjkFontFamily(fam){ const m=_m(); try{ const gm=m&&m.style&&m.style.glyphManager;
      if(!fam||!gm||gm.localIdeographFontFamily===fam||typeof m.setGlyphs!=='function') return false;   /* same family → never pay for a reload */
      const u=(typeof m.getGlyphs==='function')?m.getGlyphs():null; if(!u) return false;
      gm.localIdeographFontFamily=fam; m._localIdeographFontFamily=fam;
      if(!_redrawLocalGlyphs(m)) m.setGlyphs(u); return true;
    }catch(_){ return false; } },
    /* the SAME family, a NEW face: the web font behind it arrived after the rasteriser had already drawn
       CJK with the browser's fallback, and TinySDF keeps what it drew. Same public door as above —
       js/map-typography.js calls it when document.fonts reports a CJK face finished loading, with the code-point
       ranges of the faces that loaded (`cover`; absent = every local glyph). */
    refreshCjkGlyphs(cover){ const m=_m(); try{ const u=(m&&typeof m.getGlyphs==='function')?m.getGlyphs():null;
      if(!u||typeof m.setGlyphs!=='function') return false; if(!_redrawLocalGlyphs(m,Array.isArray(cover)?cover:null)) m.setGlyphs(u); return true; }catch(_){ return false; } },
    /* ══ (#R225) THE FRAME'S OWN COST, AND WHAT THE SCENE COSTS IT ══════════════════════════════════
       「スマホでの地図スクロール、ズームが壊滅的に遅いです」 — four rounds have argued about this and
       three measured the wrong machine, so js/perf-hud.js exists to take the number ON THE DEVICE.
       It cannot reach the renderer to do that (this file is the only place allowed to hold it —
       #R178/#R180's ratchet, and the gate counts), so the two readings it needs are contract members.
       ⚠ `instrumentFrames` wraps the renderer's own frame call ONCE and is never unwrapped: a second
       wrapper would time the first one's wrapper, and there is no supported way to restore the
       original. It is therefore installed only when something explicitly asks. A renderer with no
       such internal (or a future adapter) answers false, and the HUD degrades to the frame interval —
       which #R221 measured as a liar in a throttled tab, and says so on screen. */
    instrumentFrames(cb){ const m=_m();
      try{
        if(!m||typeof cb!=='function') return false;
        if(m.__imFrameInstrumented) return true;
        if(typeof m._render!=='function') return false;
        const orig=m._render.bind(m);
        m.__imFrameInstrumented=true;
        m._render=function(){ const t0=performance.now(); const r=orig.apply(null,arguments);
          try{ cb(performance.now()-t0); }catch(_){} return r; };
        return true;
      }catch(_){ return false; } },
    /* what the renderer is being asked to draw, as counts — layers, how many are visible, sources,
       and the tiles resident across every source cache. The HUD's «is the scene the cost?» column. */
    /* (#R322) the tally, and the two switches over it. `commandConfig()` with no argument reads;
       with a patch it writes — {on, detail, phase, skip:{…}} — and returns the result either way. */
    commandStats(){ return _cmd.read(); },
    commandsReset(){ _cmd.reset(); return true; },
    commandConfig(patch){
      if(patch&&typeof patch==='object'){
        if('on' in patch) CMD.on=!!patch.on;
        if('detail' in patch) CMD.detail=!!patch.detail;
        if('phase' in patch) CMD.phase=String(patch.phase);
        if(patch.skip&&typeof patch.skip==='object') for(const k of CMD_OPS) if(k in patch.skip) CMD.skip[k]=!!patch.skip[k];
      }
      return { on:CMD.on, detail:CMD.detail, phase:CMD.phase, skip:Object.assign({},CMD.skip) };
    },
    sceneStats(){ const m=_m(); if(!m) return null;   /* ⚠⚠ (#R671) counts WITHOUT copying the style, and a `tiles` that answers null rather than 0 when the tile holder is neither of the two below (5.x tileManagers · ≤4.x sourceCaches). The measurements, and why each one is shaped this way, are in js/perf-hud.js's header — the shell has a line ceiling (tests/news-module-split-checks.test.mjs (#R168) #8 — a line ceiling retired in #R795) and this file is in it. */
      try{ const S=m.style||{}; let tiles=null,held=null,srcN=null,tvia='unknown';
        for(const [own,live,cache] of [[S.tileManagers,(c)=>c._inViewTiles&&c._inViewTiles._tiles,(c)=>c._outOfViewCache&&c._outOfViewCache.order],[S.sourceCaches,(c)=>c._tiles,(c)=>c._cache&&c._cache.order]]){
          if(!own) continue; const keys=Object.keys(own); tiles=0; held=0; srcN=keys.length; tvia='private';
          for(const k of keys){ const c=own[k]; if(!c) continue; let a=null,b=null; try{ a=live(c); }catch(_){} try{ b=cache(c); }catch(_){} if(a) tiles+=Object.keys(a).length; if(b&&b.length!=null) held+=b.length; } break; }
        let all=null; if(typeof m.getLayersOrder==='function'&&typeof m.getLayoutProperty==='function') try{ all=m.getLayersOrder(); }catch(_){ all=null; }
        if(all&&srcN!=null){ const ids=[]; for(const id of all){ let v=true; try{ v=m.getLayoutProperty(id,'visibility')!=='none'; }catch(_){} if(v) ids.push(id); } return { layers:all.length, visible:ids.length, sources:srcN, tiles, tilesHeld:held, tilesVia:tvia, ids, allIds:all, via:'api' }; }
        const st=m.getStyle&&m.getStyle(); if(!st) return null; const vis=st.layers.filter(l=>!l.layout||l.layout.visibility!=='none');   /* the fallback, and it says so */
        return { layers:st.layers.length, visible:vis.length, sources:Object.keys(st.sources).length, tiles, tilesHeld:held, tilesVia:tvia, ids:vis.map(l=>l.id), allIds:st.layers.map(l=>l.id), via:'style-copy' };
      }catch(_){ return null; } },
    /* (#R322) the second operation with no guard of its own — and the one whose comparison is not a
       value comparison, because feature state MERGES (skipState, js/geo-command-log.js). */
    setFeatureState(f,s){ const m=_m(); if(!(m&&m.setFeatureState)) return;
      if((CMD.on||CMD.skip.featureState)&&skipState(_cmd,(f&&f.source)||'?',m.getFeatureState(f),s)) return;
      m.setFeatureState(f,s); }, removeFeatureState(f,k){ const m=_m(); if(m&&m.removeFeatureState){ if(k!==undefined) m.removeFeatureState(f,k); else m.removeFeatureState(f); } },
    /* (#R161) Phase-3 contract broadening — everything a self-contained OVERLAY subsystem needs so it
       can be written against the engine alone: readiness, the drawing surface's container + pixel size,
       the cursor, per-LAYER pointer events (hover/click on a rendered feature), and paint read-back.
       All 1:1 pass-throughs, so adopting them is behaviour-neutral; a future Cesium/Earth adapter only
       has to implement this list to inherit the whole news-pin layer. */
    styleReady(){ const m=_m(); try{ return !!(m&&m.isStyleLoaded&&m.isStyleLoaded()); }catch(_){ return false; } },
    /* (#R170) canDraw — "the style is PARSED, so addSource/addLayer are safe" — deliberately DISTINCT from
       styleReady ("everything, including every tile, has settled"). Overlay subsystems want the former;
       only code that must wait for a quiet frame (screenshots, paint sampling) wants the latter. Making a
       renderer distinguish the two is a hard requirement of the contract now, not an implementation detail:
       MapLibre answers it from the parsed-style flag, a Cesium/Earth adapter from its own scene readiness. */
    canDraw(){ if(this.styleReady()) return true; return this.styleParsed(); },
    /* (#R178) the PARSED-style test itself, which app-body's canDraw() had been doing by reaching into
       `map.style._loaded` — a private field of a MapLibre class, and the single most version-fragile
       thing left outside this file. The public getStyle() fallback stays as the second answer. */
    styleParsed(){ const m=_m(); if(!m) return false;
      try{ if(m.style&&m.style._loaded===true) return true; }catch(_){}
      try{ const s=m.getStyle(); return !!(s&&s.layers&&s.layers.length); }catch(_){ return false; } },
    /* (#R170) 3-D EXTRUSION — real-scale volumes standing in the air (base/height in METRES above the
       ground plane). Needed by the Measure ▸ 3-D volume tool; a future Earth adapter maps it onto its own
       primitive. Kept as its own contract entry (not just "a fill layer") because an engine without real
       metric extrusion must be able to say so via capabilities.extrusion3d. */
    addExtrusion(d,before){ const m=_m(); if(!m||m.getLayer(d.id)) return false;
      try{ m.addLayer(Object.assign({type:'fill-extrusion'},d), (before&&m.getLayer(before))?before:undefined); return true; }catch(_){ return false; } },
    setExtrusionRange(id,baseM,topM){ const m=_m(); if(!(m&&m.getLayer(id))) return false;
      try{ m.setPaintProperty(id,'fill-extrusion-base',baseM); m.setPaintProperty(id,'fill-extrusion-height',topM); return true; }catch(_){ return false; } },
    /* (#R173) A CLOSED, FILLED BODY — distinct from addExtrusion, because an extrusion is a lid and
       walls and can express neither a floor nor an interior. Asked for as an intent (a solid between
       two altitudes over a footprint); MapLibre answers it with a `custom` layer that draws the whole
       prism as one mesh (js/solid3d.js), a Cesium-class engine would answer with its own primitive,
       and an engine that cannot must say so via capabilities.solid3d. */
    addSolid(id,before){ const m=_m(); if(!m||m.getLayer(id)) return false;
      try{ if(!_kinds.solid3d) return false;
        /* the mesh is written in GLSL 3.00 with 32-bit indices. MapLibre 5 still transpiles ITS own
           shaders down to WebGL1, so a context without WebGL2 is possible — say no there and the
           caller falls back to the open shell rather than drawing nothing. */
        const cv=m.getCanvas&&m.getCanvas(); if(!(cv&&cv.getContext('webgl2'))) return false;
        const L=(_solids[id]||(_solids[id]=_kinds.solid3d().makeLayer(id)));
        m.addLayer(L,(before&&m.getLayer(before))?before:undefined); return true; }catch(_){ return false; } },
    setSolid(id,o){ const L=_solids[id]; if(!L) return false;
      try{ /* the eye is what makes the absorption an absorption — see the shader's 1/|n·v| */
        if(o&&!o.eye){ const e=this.eyePosition(); if(e) o=Object.assign({},o,{eye:e}); }
        L._set(o); return true; }catch(_){ return false; } },
    removeSolid(id){ const m=_m(); try{ if(m&&m.getLayer(id)) m.removeLayer(id); }catch(_){} delete _solids[id]; return true; },
    /* ══ ⚠⚠ (#R227) THE LIMB — asked for as an intent, because the renderer's own answer is wrong ═══
       「MapLibreの地球大気の描写をもっとリアルで忠実で美しく。」 (confirmed: 宇宙から見た地球の縁.)

       #R227 measured that MapLibre discards the whole `sky` block while the globe is drawn
       (`u_sky_blend = projectionTransition = _globeness`), so six rounds of computed limb colour
       never reached a pixel, and the ring is entirely maplibre's `atmosphere.fragment.glsl` — five
       view samples, three sun samples, no ozone, no multiple scattering, Rayleigh blue at 22.4e−6.
       The app therefore draws its own (js/limb-layer.js), and this is where the two meet.

       ⚠ THE UNIFORMS ARE TAKEN FROM THE SAME PLACE MAPLIBRE'S OWN PASS TAKES THEM — the eye-space
       inverse projection and the globe's centre in eye space (webgl/draw/draw_sky.ts
       `drawAtmosphere`) and the Sun out of `style.light` (its `getSunPos`). That is what makes the
       band register with the globe under any camera, pitched or not, instead of a screen-space
       circle that would slide off the moment the reader tilts.
       ⚠ A CESIUM-CLASS ENGINE ANSWERS THIS WITH ITS OWN SkyAtmosphere and never calls this. */
    /* (daynight-air) WHY THE LAST addLimb SAID NO. A refusal used to be a bare `false`, so a browser where the app's
       own atmosphere never appears (measured: Edge on Intel Arc, `?limb=1` forced, `addLimb` false with no
       `addLayer` call and no console line) could not be told from a deliberate one. Each stage names itself
       BEFORE its own test, so the value left behind is the stage that returned. Read: `IntMapGeoEngine.layers.limbWhy()`. */
    limbWhy(){ return _limbWhy; },
    addLimb(id,before){ _limbWhy='no-map-or-already-in-style'; const m=_m(); if(!m||m.getLayer(id)) return false;
      try{ _limbWhy='kind-not-provided'; if(!_kinds.limbLayer) return false;
        _limbWhy='no-webgl2-on-map-canvas';
        const cv=m.getCanvas&&m.getCanvas(); if(!(cv&&cv.getContext('webgl2'))) return false;
        /* ══ ⚠⚠ (#R227) NOT ON A CPU RASTERISER, AND THAT IS A MEASURED REFUSAL ═════════════════════
           The limb is a per-pixel scattering march. On any real GPU it is free — measured, it is
           CHEAPER than the renderer's own atmosphere pass (map._render 4.7 ms against 5.1). On a
           SOFTWARE rasteriser every fragment is a CPU instruction stream, and the full-screen pass
           that decides which pixels are in the band costs a million of them per frame: measured on
           SwiftShader, boot-to-`map.loaded()` went from 10.5 s to 46.5 s — 4.4×, which is what made
           CI's 30-second boot waits time out. So an engine that cannot draw it says so, exactly the
           way addSolid says so without WebGL2, and those contexts keep maplibre's own halo.
           ⚠ IT IS THE RENDERER STRING, NOT A HEURISTIC ABOUT SPEED. SwiftShader, llvmpipe and
           Direct3D's WARP name themselves; a browser that hides the string is treated as capable,
           because refusing on absence would turn the feature off for privacy-hardened users. */
        /* ⚠ `?limb=1` FORCES IT ON, and it exists so the refusal above can be TESTED. Every browser
           this project can automate is a software rasteriser (#R202 measured that once already, in
           the other direction), so without an override no test could ever look at the drawn band. */
        let forced=false; try{ forced=/[?&]limb=1\b/.test(String(location.search||'')); }catch(_){}
        /* ══ ⚠⚠ (#R228) NOT ON A PHONE EITHER — AND THAT ONE IS *NOT* MEASURED ═══════════════════════
           #R227 shipped this layer with one refusal (software rasterisers) and one measurement behind
           it: `map._render` 4.7 ms against maplibre's own 5.1 on a desktop GPU. No phone was ever in
           that measurement, and a phone is the one device where it cannot be waved through:

             · the march is 2 × 128 = 256 steps PER FRAGMENT, each with two texture lookups
             · an iPhone runs at devicePixelRatio 3 — 393 × 852 CSS is 1179 × 2556 = 3.0 M fragments,
               2.3× the buffer this was measured at
             · a tile-based deferred mobile GPU is fill- and bandwidth-bound, which is precisely the
               axis this shader loads, and it shares that bandwidth with the basemap it draws over

           The reader's report is 「重いどころの話じゃない…機種でどうとか言ってる場合じゃない」 on
           iPhone Safari, and this layer landed the day before it. Refusing it there costs the rim's
           extra fidelity on phones and NOTHING else — maplibre's own `atmosphere.fragment.glsl` still
           draws a limb, exactly as it did through #R196–#R226, because `_applyLimb()` reports that the
           layer was refused and leaves `atmosphere-blend` alone (#R227's own rule: a refusal is told
           by RESULT, not by intent, or the globe ends up with no atmosphere at all).

           ⚠ ASKED OF THE POINTER, NOT THE WIDTH — #R225's rule. «does this device pay for a
           per-pixel full-screen march» is a question about the GPU, so `(hover:none) and
           (pointer:coarse)` is the test: it is true for a phone or tablet in EITHER orientation and
           false for a touchscreen laptop, where a narrow window would otherwise switch the rim off.
           The Apple UA test sits beside it because iPadOS reports itself as a desktop.
           ⚠ THIS IS A HOLD, NOT A VERDICT. `?limb=1` still forces it on, which is how the phone
           measurement gets taken; if it turns out to be cheap there, this branch comes out. */
        let phone=false;
        if(!forced) try{
          const ua=String(navigator.userAgent||'');
          phone=(matchMedia('(hover: none) and (pointer: coarse)').matches)
             || /iPhone|iPad|iPod|Android|Mobi/i.test(ua)
             || (/Mac/.test(ua) && navigator.maxTouchPoints>1);
        }catch(_){ phone=false; }
        _limbWhy='phone-class-device'; if(phone) return false;
        _limbWhy='software-rasteriser'; if(!forced) try{
          const g=cv.getContext('webgl2'), ext=g&&g.getExtension('WEBGL_debug_renderer_info');
          const name=String((ext&&g.getParameter(ext.UNMASKED_RENDERER_WEBGL))||'');
          if(name&&/swiftshader|llvmpipe|software|microsoft basic|warp/i.test(name)) return false;
        }catch(_){}
        _limbWhy='sky-model-missing'; const S=window.IntMapSkyModel; if(!(S&&S.tables&&S.sunOpticalDepth)) return false;
        _limbWhy='threw-before-addLayer';
        const model=Object.assign({},S.tables(),{ sunOpticalDepth:S.sunOpticalDepth });
        const L=(_limbs[id]||(_limbs[id]=_kinds.limbLayer().makeLayer(id,()=>_limbUniforms(id),model)));
        m.addLayer(L,(before&&m.getLayer(before))?before:undefined);
        /* ══ ⚠⚠ (#R236) …AND THE LAST REFUSAL IS THE LAYER'S OWN ═══════════════════════════════════
           Every refusal above is about the CONTEXT (no WebGL2, a software rasteriser, a phone) and
           each one returns false before the layer is added, so `_applyLimb` leaves maplibre's own
           atmosphere alone. But `onAdd` — which maplibre runs synchronously inside `addLayer`, so
           its verdict is already in by the line below — can fail on its own: a driver that will not
           compile or link this shader marks the layer dead and draws nothing for the rest of the
           session. Until now that layer STAYED in the style, `hasLimb()` answered true, and
           `atmosphere-blend` was set to 0 to hand the rim to something incapable of drawing it —
           a globe with no air on it at every zoom, which is exactly the report this fixes.
           So: a layer that cannot draw is removed and reported as a refusal, like every other one. */
        if(L.imAlive && !L.imAlive()){
          try{ m.removeLayer(id); }catch(_){}
          delete _limbs[id]; delete _limbOn[id]; delete _limbStrength[id]; delete _limbDisc[id];
          _limbWhy='layer-dead-on-add'; return false; }
        _limbWhy='added'; return true; }catch(e){ try{ console.warn('[IntMap] limb layer refused at',_limbWhy,':',e&&e.message); }catch(_){} return false; } },
    /* (#R236) has the limb painted a frame yet? — the watchdog in js/theme-sky.js asks, so that a
       layer which is alive but never resolves its uniforms still hands the rim back. */
    limbDrawn(id){ try{ const L=_limbs[id]; return (L&&L.imDrawn)?L.imDrawn():0; }catch(_){ return 0; } },
    setLimb(id,o){ if(!_limbs[id]) return false; _limbOn[id]=!!(o&&o.on); _limbStrength[id]=(o&&o.strength!=null)?o.strength:1;
      if(o&&o.disc!=null) _limbDisc[id]=o.disc; return true; },
    removeLimb(id){ const m=_m(); try{ if(m&&m.getLayer(id)) m.removeLayer(id); }catch(_){} delete _limbs[id]; delete _limbOn[id]; delete _limbDisc[id]; return true; },
    /* ⚠ THE QUESTION IS "IS IT IN THE STYLE", NOT "HAVE WE EVER BUILT ONE". `_limbs[id]` is the
       cached layer OBJECT and it outlives a style reload; the layer does not. Answering from the
       cache would mean that after any setStyle the caller would see `true`, never re-add, and the
       Earth's edge would go quietly back to the renderer's own five-step halo — the #R170 shape of
       defect ("isStyleLoaded() is not the question you are asking"). addLimb reuses the cached
       object, so re-adding costs nothing but an onAdd. */
    hasLimb(id){ const m=_m(); try{ return !!(m&&m.getLayer(id)); }catch(_){ return false; } },
    /* ══ (#R202) OBJECTS IN ORBIT — a cloud of points at their own altitudes ═══════════════════════
       「すべての地球周囲にある衛星をリアルタイムで実場所でアニメーションで見られるレイヤーを作って。」
       Asked for as an intent — "these things are at these altitudes, draw them there" — because that
       is what differs between engines: MapLibre answers with a `custom` layer over its own
       projectTileFor3D (js/orbit-points.js), a Cesium-class engine answers with a point-primitive
       collection, and an engine that can do neither says so via capabilities.orbit3d. The caller
       supplies the propagation AND its rate, so the renderer can carry the motion between ticks
       without the catalogue being re-propagated every frame. */
    addOrbit(id,before){ const m=_m(); if(!m||m.getLayer(id)) return false;
      try{ if(!_kinds.orbitPoints) return false;
        const cv=m.getCanvas&&m.getCanvas(); if(!(cv&&cv.getContext('webgl2'))) return false;
        const L=(_orbits[id]||(_orbits[id]=_kinds.orbitPoints().makeLayer(id)));
        m.addLayer(L,(before&&m.getLayer(before))?before:undefined); return true; }catch(_){ return false; } },
    setOrbit(id,o){ const L=_orbits[id]; if(!L) return false;
      try{ L._set(o); return true; }catch(_){ return false; } },
    removeOrbit(id){ const m=_m(); try{ if(m&&m.getLayer(id)) m.removeLayer(id); }catch(_){} delete _orbits[id]; return true; },
    /* ══ (#R341) A CLOUD OF AIRCRAFT — oriented glyphs, animated by the GPU ════════════════════════
       An intent, for the same reason addOrbit is: MapLibre answers with a custom GL layer
       (js/aircraft-points.js), a Cesium-class engine with primitive collections. The caller supplies
       buffers ALREADY IN GPU LAYOUT plus their rate of change, so neither engine walks 50,000
       aircraft on the main thread. ⚠ WebGL2 absent ⇒ false, never a broken layer. */
    addAircraftCloud(id,before){ const m=_m(); if(!m||m.getLayer(id)) return false;
      try{ if(!_kinds.aircraftPoints) return false;
        const cv=m.getCanvas&&m.getCanvas(); if(!(cv&&cv.getContext('webgl2'))) return false;
        const L=(_aircraft[id]||(_aircraft[id]=_kinds.aircraftPoints().makeLayer(id)));
        m.addLayer(L,(before&&m.getLayer(before))?before:undefined); return true; }catch(_){ return false; } },
    setAircraftCloud(id,o){ const L=_aircraft[id]; if(!L) return false;
      try{ L._set(o); return true; }catch(_){ return false; } },
    removeAircraftCloud(id){ const m=_m(); try{ if(m&&m.getLayer(id)) m.removeLayer(id); }catch(_){} delete _aircraft[id]; return true; },
    hasAircraftCloud(id){ const m=_m(); try{ return !!(m&&m.getLayer(id)); }catch(_){ return false; } },
    /* 3D Tiles: capability `tiles3d` is FALSE here — a flat-roofed fill-extrusion is not a streamed mesh, so these answer NO rather than approximating one. */
    addTileset(){ return false; }, removeTileset(){ return false; }, setTilesetVisible(){ return false; }, placeTileset(){ return false; }, clearBuildingPick(){ return false; }, hasTileset(){ return false; }, tilesetInfo(){ return null; },
    /* …and the SAME projection, on the CPU, for a whole array at once. `projectAltitude` above is the
       one-point form and builds a model matrix per call, which a hover over eleven thousand objects
       cannot afford. This takes the mercator/altitude triples the layer already holds and multiplies
       them by the one matrix the shader is using, so what can be clicked is what is drawn.
       `xy` is [mercX, mercY, altitudeMetres] × n; the answer is [screenX, screenY] × n with NaN where
       the object is behind the camera. */
    projectMercAlt(xy){ const m=_m(); if(!m||!xy) return null;
      try{
        /* ⚠ THIS IS projectAltitude'S ARITHMETIC, NOT A SECOND DERIVATION OF IT. The first version of
           this method multiplied (mercatorX, mercatorY, altitude) by `mainMatrix` directly, which is
           right in the flat regime and WRONG on the globe: there the prelude does not multiply, it
           turns the mercator pair into a point on a sphere first, and the matrix comes after. It
           returned NaN for every object and the pick silently fell back to the ground positions.
           Both methods now go through _lifted — the shader's own projectTileFor3D — and what is
           batched here is everything AROUND it: the projection data is fetched once for the whole
           array instead of once per point. */
        const P=_lifted(m); if(!P) return null;
        const n=(xy.length/3)|0, out=new Float32Array(n*2);
        for(let i=0;i<n;i++) P(xy[i*3],xy[i*3+1],xy[i*3+2],out,i*2);
        return out;
      }catch(_){ return null; } },
    /* (#R171) INPUT — hand the drag gesture to a tool for the length of a stroke. A tool that traces a
       shape has to stop the renderer panning underneath it; #R170's DrawTool reached straight for
       map.dragPan for this, which is precisely the kind of call a renderer-independent tool cannot make.
       Named for the intent ("the tool owns the drag now"), not for MapLibre's handler objects. */
    setDragPan(on){ const m=_m(); try{ if(m&&m.dragPan){ on?m.dragPan.enable(m.__imGlide):m.dragPan.disable(); return true; } }catch(_){} return false; },   /* (map-motion) the view's glide rides every enable */
    /* (map-motion) the glide after a pan — `speed` scales the carried speed, `length` the glide's
       length (0 = stop on release). See _glideOptions for what the numbers are and why. */
    setGlide(o){ return _applyGlide(_m(),o); },
    getContainer(){ const m=_m(); return (m&&m.getContainer)?m.getContainer():null; },
    getSize(){ const m=_m(); if(!m) return {width:0,height:0}; try{ const c=m.getContainer(); const cv=m.getCanvas&&m.getCanvas();
      return { width:(c&&c.clientWidth)||(cv&&cv.width)||0, height:(c&&c.clientHeight)||(cv&&cv.height)||0 }; }catch(_){ return {width:0,height:0}; } },
    setCursor(c){ const m=_m(); try{ const cv=m&&m.getCanvas&&m.getCanvas(); if(cv) cv.style.cursor=c||''; }catch(_){} },
    getPaint(id,p){ const m=_m(); try{ return (m&&m.getLayer(id))?m.getPaintProperty(id,p):undefined; }catch(_){ return undefined; } },
    /* ══ (#R195) ONE HOVER QUERY PER POINTER MOVE, NOT TWENTY-SIX ═════════════════════════════
       「地図のホバー…のfpsを劇的に高く。」 A per-layer hover handler is delegation: the renderer
       installs a real `mousemove` listener that hit-tests THAT layer and calls back only when the
       pointer is over one of its features. Register twenty-six of them — which this app does, across
       news dots, community dots, the country fill, the choropleths, water, peaks, the user pin — and
       every single pointer move runs twenty-six independent hit tests, each walking the tile index
       from the top.

       Measured over Tokyo at z13, with twelve of those layers actually present and visible:
         · twenty-six separate hit tests … 0.64 ms per move
         · ONE hit test naming all twelve … 0.13 ms per move   ← same answers, 5× less work
       The saving is 0.52 ms of main thread on every pointer event, which at a 60 Hz pointer is 3 %
       of the frame budget handed back, and more on a phone where the same walk costs several times
       as much.

       So the hover triad is dispatched here instead: one query for every registered layer at once,
       results grouped by the layer they came from, then fanned out. It is deliberately SYNCHRONOUS —
       coalescing to an animation frame would save more but would change when a tooltip appears
       relative to the event that caused it, and the app's own tests are written against that order
       (#R182). The event object is mutated and restored exactly the way the renderer's own
       delegation does it, so a callback cannot tell the difference.
       ⚠ enter/leave are edge-triggered off the same result, per layer, so a layer that is hidden or
       removed while the pointer is inside it still gets its `mouseleave`.
       ⚠ ONE THING IS NOT IDENTICAL, stated rather than glossed over: callbacks now fire grouped by
       LAYER, where the renderer interleaved them in global registration order. Within a layer the
       order is unchanged, and enter still precedes move. Two handlers on DIFFERENT layers that write
       the same DOM node could therefore settle differently — nothing in this app does, and depending
       on it would have been depending on the order twenty-six independent hit tests happened to
       finish in. `click` delegation is untouched, so nothing that opens a card is affected. */
    _hoverHub(){
      if(this._hvh) return this._hvh;
      const H={ regs:[], inside:new Set(), wired:null, _ids:null, _armed:false, _pending:null };
      /* ══ ⚠⚠ (#R498) THE LIST OF LAYERS TO ASK IS NOT A PROPERTY OF THE POINTER EITHER ═══════════
         #R195 replaced twenty-six hit tests with one and left THIS walk on the pointer's path: for
         every registration, on every mousemove, `getLayer(id)` and `getLayoutProperty(id,'visibility')`
         — to rebuild a list that can only change when the STYLE changes. This branch carries 74 hover
         registrations, so with a normal set of layers on, a pointer event paid dozens of style lookups
         before the one query it exists to make, and `getLayoutProperty` is not free (Style.getLayoutProperty
         goes through the layer's own property store).
         It is cached, and invalidated by the only two things that can move it: a style mutation — MapLibre
         emits `styledata` for addLayer / removeLayer / setLayoutProperty alike — and a change to the
         registration list itself. ⚠ Same ids, same order, same query; only asked when it can differ. */
      H.dirty=()=>{ H._ids=null; };
      H.ids=()=>{ if(H._ids) return H._ids;
        const m=_m(), out=[], seen=new Set();
        for(let i=0;i<H.regs.length;i++){ const id=H.regs[i].layer;
          if(seen.has(id)) continue; seen.add(id);
          try{ if(m.getLayer(id)&&m.getLayoutProperty(id,'visibility')!=='none') out.push(id); }catch(_){} }
        return (H._ids=out); };
      H.emit=(layer,type,ev,feats)=>{
        for(let i=0;i<H.regs.length;i++){ const r=H.regs[i];
          if(r.layer!==layer||r.type!==type) continue;
          if(feats) ev.features=feats;
          try{ r.cb.call(_m(),ev); }catch(_){}
          if(feats) delete ev.features;
          if(r.once) r.dead=true; }
        if(H.regs.some(r=>r.dead)){ H.regs=H.regs.filter(r=>!r.dead); H.dirty(); }
      };
      H.leaveAll=(ev)=>{ H._pending=null; if(!H.inside.size) return;
        const gone=[...H.inside]; H.inside.clear();
        for(const id of gone) H.emit(id,'mouseleave',ev,null); };
      H.move=(ev)=>{
        const ids=H.ids();
        /* a layer the pointer was inside that is no longer queryable has still been left */
        for(const id of [...H.inside]) if(ids.indexOf(id)<0){ H.inside.delete(id); H.emit(id,'mouseleave',ev,null); }
        if(!ids.length) return;
        let hits=[];
        try{ hits=_m().queryRenderedFeatures(ev.point,{layers:ids})||[]; }catch(_){ hits=[]; }
        const by=new Map();
        for(let i=0;i<hits.length;i++){ const f=hits[i], id=f.layer&&f.layer.id; if(!id) continue;
          let a=by.get(id); if(!a){ a=[]; by.set(id,a); } a.push(f); }
        for(let i=0;i<ids.length;i++){ const id=ids[i], feats=by.get(id);
          if(feats&&feats.length){
            if(!H.inside.has(id)){ H.inside.add(id); H.emit(id,'mouseenter',ev,feats); }
            H.emit(id,'mousemove',ev,feats);
          } else if(H.inside.has(id)){ H.inside.delete(id); H.emit(id,'mouseleave',ev,null); }
        }
      };
      /* ⚠ (#R498) …AND A POINTER THAT REPORTS FASTER THAN THE DISPLAY CANNOT QUEUE MORE THAN ONE OF
         THESE PER FRAME. #R195 chose synchronous delivery deliberately and gave the reason: coalescing
         to an animation frame "would change when a tooltip appears relative to the event that caused
         it, and the app's own tests are written against that order (#R182)". That reason applies to
         the FIRST move of a frame, and only to it — so the first is still delivered synchronously,
         exactly as before, and only the EXTRA moves that arrive inside the same frame are coalesced
         to the newest one and delivered on the next. At a 60 Hz pointer nothing changes; a 120/240 Hz
         trackpad, pen or mouse now runs the hit test once per frame instead of two or four times. */
      /* ⚠ AND THE DISARM CANNOT DEPEND ON rAF ALONE. A hidden document stops `requestAnimationFrame`
         — that is the documented state of this project's headless preview — and a queue that only
         drains on a frame would then stay armed for ever and SWALLOW every later pointer move. A
         timer races the frame; whichever arrives first drains and re-arms, the other is a no-op. */
      H.onMove=(ev)=>{ if(H._armed){ H._pending=ev; return; }
        H._armed=true; H.move(ev); H.arm(); };
      H.arm=()=>{ let done=false;
        const go=()=>{ if(done) return; done=true; const p=H._pending; H._pending=null;
          if(p){ H.move(p); H.arm(); } else H._armed=false; };
        let any=false;
        try{ requestAnimationFrame(go); any=true; }catch(_){ }
        try{ setTimeout(go,32); any=true; }catch(_){ }
        if(!any) H._armed=false; };
      /* ⚠ keyed on the MAP INSTANCE, not a boolean: a style reload keeps the same map and the same
         listeners, but a re-created map would keep the flag and lose the wiring — silently, which is
         the failure mode this whole file exists to make impossible (#R194) */
      H.wire=()=>{ const m=_m(); if(!m||H.wired===m) return; H.wired=m; H.inside.clear(); H.dirty();
        m.on('mousemove',H.onMove); m.on('mouseout',H.leaveAll); m.on('styledata',H.dirty); };
      return (this._hvh=H);
    },
    onLayer(e,layer,c){ const m=_m(); if(!m) return;
      if(typeof layer==='string'&&(e==='mousemove'||e==='mouseenter'||e==='mouseleave')){
        const H=this._hoverHub(); H.regs.push({type:e,layer,cb:c}); H.dirty(); H.wire(); return; }
      m.on(e,layer,c); },
    offLayer(e,layer,c){ const m=_m(); if(!m) return;
      if(typeof layer==='string'&&(e==='mousemove'||e==='mouseenter'||e==='mouseleave')){
        const H=this._hoverHub();
        H.regs=H.regs.filter(r=>!(r.type===e&&r.layer===layer&&r.cb===c)); H.dirty();
        if(!H.regs.some(r=>r.layer===layer)) H.inside.delete(layer);
        return; }
      m.off(e,layer,c); },
    onceLayer(e,layer,c){ const m=_m(); if(!m) return;
      if(typeof layer==='string'&&(e==='mousemove'||e==='mouseenter'||e==='mouseleave')){
        const H=this._hoverHub(); H.regs.push({type:e,layer,cb:c,once:true}); H.dirty(); H.wire(); return; }
      if(m.once) m.once(e,layer,c); },
    /* ══ (#R178) THE REST OF THE SURFACE ════════════════════════════════════════════════════
       「MapLibre依存脱却作業を完了させて。」 An AST sweep (scripts/engine-coupling.mjs) counted
       what the app still reaches for directly: 2,037 references across 31 files and 86 distinct
       APIs. #R152-#R177 grew the contract as each round needed it, which covered the popular
       half; everything below is the remainder, so that no file has to touch the renderer for
       ANY reason. Each entry is a 1:1 pass-through, so adopting it is behaviour-neutral, and a
       Cesium adapter now has one list to implement rather than a moving target.
       ---------------------------------------------------------------------------------------
       LAYERS & SOURCES */
    getLayer(id){ const m=_m(); try{ return (m&&m.getLayer)?m.getLayer(id):null; }catch(_){ return null; } },
    getLayout(id,p){ const m=_m(); try{ return (m&&m.getLayer(id))?m.getLayoutProperty(id,p):undefined; }catch(_){ return undefined; } },
    moveLayer(id,before){ const m=_m(); try{ if(m&&m.getLayer(id)) m.moveLayer(id,(before&&m.getLayer(before))?before:undefined); }catch(_){} },
    /* (#R322) `L.filter` is the raw stored filter — map.getFilter() CLONES it (Style.getFilter
       :60697), which is exactly the cost this is trying to count, so it is read off the layer. */
    setFilter(id,f){ const m=_m(); try{ if(!m) return; const Y=m.getLayer(id);
      if(!Y) return absent(_cmd,'filter',id);
      if((CMD.on||CMD.skip.filter)&&skipProp(_cmd,'filter',id,Y.filter,f)) return;
      m.setFilter(id,f); }catch(_){} },
    getFilter(id){ const m=_m(); try{ return (m&&m.getLayer(id))?m.getFilter(id):null; }catch(_){ return null; } },
    getFeatureState(f){ const m=_m(); try{ return (m&&m.getFeatureState)?m.getFeatureState(f):null; }catch(_){ return null; } },
    querySourceFeatures(src,params){ const m=_m(); try{ return (m&&m.querySourceFeatures)?m.querySourceFeatures(src,params):[]; }catch(_){ return []; } },
    /* an IMAGE source's picture, swapped without rebuilding the source — the wind field and the
       GIBS composites repaint this way. Named for the intent; MapLibre calls it updateImage. */
    updateImageSource(id,o){ const m=_m(); try{ const s=m&&m.getSource(id); if(s&&s.updateImage){ s.updateImage(o); return true; } }catch(_){} return false; },
    /* WHAT IS IN A GEOJSON SOURCE RIGHT NOW. Four call sites wanted this and each dug a different
       private field out of the MapLibre source object — `_data`, `_data.geojson`, `serialize().data`
       — which is both engine-specific and version-specific. Asked once here: the current
       FeatureCollection, or null when the source is missing or is not GeoJSON. (Atlas counts the
       polygons it drew with it; the workspace snapshot round-trips it.) */
    /* a RASTER source's tile list, swapped in place (RainViewer re-points its frames this way rather
       than rebuilding the source, which would flash). */
    setSourceTiles(id,tiles){ const m=_m(); try{ const s=m&&m.getSource(id); if(s&&s.setTiles){ s.setTiles(tiles); return true; } }catch(_){} return false; },
    sourceData(id){ const m=_m(); try{ const s=m&&m.getSource(id); if(!s) return null;
      let d=s._data; if(d&&d.geojson) d=d.geojson;
      if(d&&d.updateable&&typeof d.updateable.values==='function') d={type:'FeatureCollection',features:Array.from(d.updateable.values())};   /* (#R344) after a diff the source holds a map of features, not a collection */
      if(!d&&s.serialize){ const ser=s.serialize(); if(ser&&ser.type!=='geojson') return null; d=ser&&ser.data; }
      return (d&&typeof d==='object')?d:null; }catch(_){ return null; } },
    /* STYLE-LEVEL FURNITURE — the sky, the light, the terrain attachment and the sprite atlas.
       All of them are "the scene", not "a layer", which is why they were never in layers.*. */
    getStyle(){ const m=_m(); try{ return (m&&m.getStyle)?m.getStyle():null; }catch(_){ return null; } },
    setLight(l){ const m=_m(); try{ if(m&&m.setLight) m.setLight(l); }catch(_){} },
    /* ══ (#R186) WHERE THE SUN IS, SAID WITHOUT A CONVENTION ═══════════════════════════════════
       「MapLibreでも、Satelliteでは、地球の大気が見えるように。（実寸・実色）」
       MapLibre's globe atmosphere is a real Rayleigh + Mie scattering integral — 6,371 km planet,
       6,471 km atmosphere, per-wavelength coefficients, 8 km and 1.2 km scale heights — so 実寸・実色
       is the renderer's to keep. What it needs from us is the direction of the Sun, and that is
       where a convention can be got wrong: the shader takes it from `style.light`, whose `position`
       is [radial, azimuth°, polar°] in a frame whose azimuth is offset by 90°, whose cartesian form
       is NEGATED before use, and which is then rotated by the same chain the globe matrix uses.
       #R182 is the round where a value with the right TYPE and the wrong convention was passed
       between two camera APIs and quietly did something else, so the caller says the one thing that
       has no convention — the point on Earth the Sun is directly above — and the arithmetic to get
       from there to the renderer's light spec lives here, next to the renderer it belongs to.
         −cartesian(position) must equal the globe-space unit vector [sin λ cos φ, sin φ, cos λ cos φ]
         ⇒ polar = acos(−cos λ cos φ),  azimuth = atan2(sin λ cos φ, −sin φ)
       Passing null restores the app's default light. */
    setSunDirection(o){ const m=_m(); if(!m||!m.setLight) return false;
      try{
        if(!o){ m.setLight({anchor:'viewport',position:[1.15,210,30]}); return true; }
        const D=Math.PI/180, la=(o.lng||0)*D, ph=(o.lat||0)*D;
        const cl=Math.cos(la), sl=Math.sin(la), cp=Math.cos(ph), sp=Math.sin(ph);
        const polar=Math.acos(Math.max(-1,Math.min(1,-cl*cp)))/D;
        const azim=Math.atan2(sl*cp,-sp)/D;
        /* (#R187) intensity 0.5 → 0.3. The same light drives the atmosphere's sun AND the shading of
           every fill-extrusion, and 「日光当たってる側が、ちょっと明るくしすぎ」 is about both: the lit
           limb and the buildings under it were being lit to the same excess. The DIRECTION — the part
           that has to be true — is unchanged. */
        m.setLight({ anchor:'map', position:[1.5,azim,polar],
                     color:o.color||'#ffffff', intensity:(o.intensity==null?0.3:o.intensity) });
        return true;
      }catch(_){ return false; } },
    setSky(s){ const m=_m(); try{ if(m&&m.setSky) m.setSky(s); }catch(_){} },
    getSky(){ const m=_m(); try{ return (m&&m.getSky)?m.getSky():null; }catch(_){ return null; } },
    setTerrain(t){ const m=_m(); try{ if(m&&m.setTerrain) m.setTerrain(t); return true; }catch(_){ return false; } },
    getTerrain(){ const m=_m(); try{ return (m&&m.getTerrain)?m.getTerrain():null; }catch(_){ return null; } },
    addImage(id,img,o){ const m=_m(); try{ if(m&&m.addImage&&!m.hasImage(id)){ m.addImage(id,img,o); return true; } }catch(_){} return false; },
    hasImage(id){ const m=_m(); try{ return !!(m&&m.hasImage&&m.hasImage(id)); }catch(_){ return false; } },
    removeImage(id){ const m=_m(); try{ if(m&&m.hasImage&&m.hasImage(id)) m.removeImage(id); }catch(_){} },
    /* CAMERA leftovers */
    /* (#R179) a centre is a journey, declared */
    setCenter(c){ const m=_m(); if(m&&m.setCenter){ _declare(m,{center:true}); m.setCenter(c); } },
    panBy(off,o){ const m=_m(); if(m&&m.panBy){ _declare(m,{center:true}); m.panBy(off,o); } },
    setMaxBounds(b){ const m=_m(); try{ if(m&&m.setMaxBounds) m.setMaxBounds(b); }catch(_){} },
    setRenderWorldCopies(v){ const m=_m(); try{ if(m&&m.setRenderWorldCopies) m.setRenderWorldCopies(v); }catch(_){} },
    /* ⚠ (#R298) …and the app can ASK. 「平面地図は自由スクロールに一本化して」 is an invariant, and an
       invariant nothing can read is one nothing can re-assert: writing it on every style event would
       cost an `_update()` per mutation (the oscillation #R297 measured), and writing it never is how
       a flat map ends up caged. Reading is free. */
    getRenderWorldCopies(){ const m=_m(); try{ return !!(m&&m.getRenderWorldCopies&&m.getRenderWorldCopies()); }catch(_){ return false; } },
    /* "what camera looks FROM here TO there" — the flight simulator's cockpit and the drone
       navigator both fly by asking this rather than by setting a pitch (#R158). */
    cameraFromTo(from,fromAlt,to,toAlt){ const m=_m(); try{ return (m&&m.calculateCameraOptionsFromTo)?m.calculateCameraOptionsFromTo(from,fromAlt,to,toAlt):null; }catch(_){ return null; } },
    /* THE WORLD'S SIZE IN PIXELS at the current zoom — the one number that converts a screen
       distance to a map distance without a round trip through unproject. Two callers derive a
       metres-per-pixel from it; both reached into transform.worldSize, which is a private field
       of a MapLibre class and the single most engine-specific thing left in js/. */
    worldSize(){ const m=_m(); try{ const tr=_tr(m), v=tr&&tr.worldSize; if(isFinite(v)&&v>0) return v; }catch(_){}
      try{ let t=512; const tr=_tr(m); if(tr&&isFinite(tr.tileSize)&&tr.tileSize>0) t=tr.tileSize;
           const z=m&&m.getZoom?m.getZoom():0; const v=t*Math.pow(2,z); return isFinite(v)?v:0; }catch(_){ return 0; } },
    getCanvasContainer(){ const m=_m(); try{ return (m&&m.getCanvasContainer)?m.getCanvasContainer():null; }catch(_){ return null; } },
    /* INPUT — the whole gesture set, by NAME rather than by MapLibre's handler objects. The
       flight simulator suspends all of them for the length of a flight and restores them after;
       it did that by indexing map[handlerName], which is the shape of call an engine swap
       cannot survive. */
    setGesture(name,on){ const m=_m(); try{ const h=m&&m[name]; if(h&&h.enable&&h.disable){ on?h.enable(name==='dragPan'?m.__imGlide:undefined):h.disable(); return true; } }catch(_){} return false; },
    gestures(){ return ['dragPan','dragRotate','scrollZoom','touchZoomRotate','keyboard','doubleClickZoom','boxZoom','touchPitch']; },
    setZoomRate(r,wheel){ const m=_m(); try{ const s=m&&m.scrollZoom; if(!s) return false;
      if(wheel){ if(s.setWheelZoomRate) s.setWheelZoomRate(r); } else if(s.setZoomRate) s.setZoomRate(r); return true; }catch(_){ return false; } },
    /* RENDERER-OWNED UI OBJECTS. A popup and a marker are DOM anchored to a map position, which
       is a thing every engine has and no two spell alike; handing back the renderer's own object
       keeps every existing call site working while making the constructor swappable. */
    popup(o){ try{ return new maplibregl.Popup(o); }catch(_){ return null; } },
    marker(o){ try{ return new maplibregl.Marker(o); }catch(_){ return null; } },
    /* (#R179) …and ATTACHED TO THIS VIEW. `marker(o)` hands back the renderer's object, and every
       caller then finished with `.addTo(map)` — the raw handle, passed as a VALUE, which is the
       shape of reference the coupling gate could not see (measured: 113 of them, plus 213 bare
       existence tests). A second view could not be given a marker at all without the handle. */
    addMarker(o,lngLat){ const m=_m(); if(!m) return null;
      try{ const mk=new maplibregl.Marker(o); if(lngLat) mk.setLngLat(lngLat); mk.addTo(m); return mk; }
      catch(_){ return null; } },
    addPopup(o,lngLat,html){ const m=_m(); if(!m) return null;
      try{ const p=new maplibregl.Popup(o); if(lngLat) p.setLngLat(lngLat); if(html!=null) p.setHTML(html);
           p.addTo(m); return p; }catch(_){ return null; } },
    /* (#R180) PUT AN ALREADY-BUILT ONE ON THIS VIEW. addMarker/addPopup construct AND attach, which
       covers the simple cases; the eighteen remaining call sites build a long chain first
       (`ui.popup(o).setLngLat(c).setMaxWidth(w).setHTML(html)`) and then finished it with
       `.addTo(map)` — the raw handle again, as a VALUE, which is the reference shape #R179 measured
       and the coupling gate now counts. This takes the finished object instead, so the chain is
       untouched and no caller names the renderer. Returns the object so it still chains. */
    attach(o){ const m=_m(); try{ if(m&&o&&o.addTo) o.addTo(m); }catch(_){} return o; },
    lngLat(lng,lat){ try{ return new maplibregl.LngLat(lng,lat); }catch(_){ return {lng,lat}; } },
    /* a custom tile SCHEME (weather composites, the elevation-tiles proxy). MapLibre calls these
       protocols; the contract calls them what they are. */
    addProtocol(name,fn){ try{ if(maplibregl&&maplibregl.addProtocol){ maplibregl.addProtocol(name,fn); return true; } }catch(_){} return false; },
    /* (#R179) CONTOUR LINES FROM A DEM, as a source the caller can point a layer at.
       js/data-layers.js was doing this itself, and it is the reason the last bare `maplibregl`
       identifier survived in the project: maplibre-contour has to be handed the renderer's own
       namespace (`demSource.setupMaplibre(maplibregl)`) so it can register its protocol. That is a
       renderer detail by definition, so it belongs here — the caller asks for "a vector tile URL
       whose features are contours of this DEM" and never learns which library made it. Returns null
       when the library is absent, exactly as the call site's own feature test used to. */
    demContourSource(o){
      try{
        const MLC=window.mlcontour||window.maplibreContour;
        if(!(MLC&&MLC.DemSource&&o&&o.url)) return null;
        if(!_demSrc){
          _demSrc=new MLC.DemSource({ url:o.url, encoding:o.encoding||'terrarium',
                                      maxzoom:(o.maxzoom!=null?o.maxzoom:13), worker:o.worker!==false });
          _demSrc.setupMaplibre(maplibregl);
        }
        return _demSrc.contourProtocolUrl({ thresholds:o.thresholds, elevationKey:o.elevationKey||'ele',
                                            levelKey:o.levelKey||'level', contourLayer:o.contourLayer||'contours' });
      }catch(_){ return null; }
    },
    /* THE PRIMARY VIEW. Returns the renderer's own handle, and that is deliberate: it is the object
       the engine itself is bound to (`window.__imap`), so app-body.js constructs it here and
       publishes it, and every later call goes through the contract. Exactly one caller.
       (#R179) A SECOND view must NOT come through here — see createSubView. */
    createView(o){
      initFailure=null;
      if(typeof maplibregl==='undefined'||typeof maplibregl.Map!=='function'){
        initFailure={stage:'module',reason:'renderer_module_unavailable'};
        return null;
      }
      try{ return _newMap(o).mm; }
      catch(error){
        initFailure={stage:'construction',reason:String(error?.message||error)};
        return null;
      }
    },
    initFailure:()=>initFailure,
    /* (#R179) AN ADDITIONAL VIEW, as a scoped engine rather than a raw handle.
       The compare pane, the flight simulator's minimap and the geo-guessing game each build one,
       and until now `createView` handed them the renderer itself — so all three drove it with raw
       calls (106 + 5 + 8 of them), invisible to the coupling gate because they hold it under their
       own names. This returns the SAME contract, scoped to the new view: `.camera`, `.layers`,
       `.scene`, `.events`, `.render`, `.coords`, `.input`, `.ui`, `.ready()`, `.canDraw()`, plus
       `.destroy()`. The caller still owns its lifetime; it just no longer knows what a MapLibre
       Map is. `.raw()` remains for the handful of places that genuinely need the handle (a
       container element to attach to), and the gate counts those. */
    createSubView(o){
      let made; try{ made=_newMap(o); }catch(_){ return null; }
      let mm=made.mm;
      const sub=makeMapLibreAdapter(()=>mm);
      const view=engineFacade(()=>sub);
      view.destroy=()=>{ try{ made.credit&&made.credit.remove(); }catch(_){} try{ mm.remove(); }catch(_){} mm=null; return true; };
      return view;
    },
    /* GLOBAL TUNING — how many tile images may be in flight at once. Not per-map, which is why
       it is here and not on the camera. */
    setImageConcurrency(n){ try{ if(maplibregl&&maplibregl.config){ maplibregl.config.MAX_PARALLEL_IMAGE_REQUESTS=n; return true; } }catch(_){} return false; },
    raw(){ return _m(); } };
  }
  /* the engine's own adapter, bound to the handle app-body.js publishes */
  const MapLibreAdapter=makeMapLibreAdapter(_m);
  /* Cesium CONTRACT — declared capabilities only; no adapter/SDK/keys yet. Registering a real adapter later
     (IntMapGeoEngine.use(cesiumAdapter)) is all that Phase 2+ needs; nothing here loads Cesium. */
  /* ══ (#R323) THREE KEYS WHERE THIS TABLE CONTRADICTED THE ADAPTER ══════════════════════════
     Written from what a Cesium-class engine OUGHT to manage, rounds before js/cesium-engine.js
     existed. The adapter is the authority, and on all three it was this table that was wrong:
     `flat` is TRUE (setProjection('flat') morphs to Columbus View — a Mercator plane that still
     tilts and still takes terrain), `solid3d` is FALSE (addSolid refuses ON PURPOSE so
     js/volume3d.js keeps its documented fallback), and `orbit3d` was absent altogether while
     addOrbit/setOrbit/removeOrbit have shipped since #R202 — so contracts().cesium.capabilities
     .orbit3d read `undefined`, which a caller cannot tell apart from «this engine cannot».
     tests/engine-capability-contract-checks.test.mjs (#R323) parses all three capability tables and compares them as key sets and as
     values; a whole-file regex cannot, because two of the three live in THIS file. */
  /** @type {import('../types/geo-engine').DeclaredContract} */ const CESIUM_CONTRACT={ id:'cesium', implemented:false, capabilities:{ engine:'cesium', globe:true, flat:true, terrain3d:true, freeCamera:true, pitchBeyond90:true, rasterLayers:true, vectorLayers:true, geojson:true, terrainElevation:true, markers:true, opacity:true, projection:true, extrusion3d:true,
    /* (#R171) a Cesium-class engine is curved at every zoom by construction, has no pitch ceiling of its
       own, and knows its camera's altitude natively — the three things this round had to ask MapLibre for.
       (#R172) …and its camera is positional to begin with (position + orientation), so eyeControl is free. */
    globeAllZooms:true, tiltRange:[0,180], cameraAltitude:true, eyeControl:true, solid3d:false, orbit3d:true,
    /* (#R341) primitive collections carry it — see the adapter in js/cesium-engine.js. Declared in
       BOTH Cesium tables from the outset because #R323 (one round earlier) built the gate that
       compares them, and a capability that exists in one table and not the other is exactly what
       that gate now refuses. */
    aircraftCloud:true,
    tiles3d:true,
    /* (#R184) …and TRUE here: Cesium's camera is a position and an orientation, full stop. See the
       MapLibre declaration above for why the distinction matters to the flight simulator. */
    eyeIsPosition:true } };
  let _adapter=MapLibreAdapter;
  /* ══ (#R179) THE CONTRACT, AS A FUNCTION OF AN ADAPTER ════════════════════════════════════
     Built once and handed out twice: the engine returns it bound to its own adapter, and
     ui.createSubView returns it bound to a second one. That is the whole reason an additional
     view can stop naming the renderer — before this it was given the raw handle, because the
     contract simply had no way to describe anything but the primary map.
     `A` is a GETTER rather than the adapter itself: `use()` may swap the engine's adapter at
     runtime — that is how a Cesium adapter arrives — and every method must follow it. */
  /* ══ IS IT ON THE MAP? — ONE QUESTION, ASKED OF THE RENDERER (render.claim / render.drawn) ═══════
     Every Atlas verdict used to answer this for itself, from source ids typed into
     js/atlas-capabilities.js, and each typed list missed the next surface somebody painted
     (nlq-fac-src, then im-iso-src, then the markers — dev-notes R802 §3). A painter now CLAIMS the
     sources it draws, beside the code that creates them, under the effect keys its capabilities
     declare ('map.isochrone', 'map.factions', …), optionally with the function that takes it off;
     `drawn()` answers about those — or about ids named directly — reading only members BOTH adapters
     implement, so the two engines cannot answer it differently. States per source:
       drawn     it holds features (or is not GeoJSON) and a layer reading it is visible
       empty     it exists and holds no features        hidden    features, every reader hidden
       unlayered features, no layer reads it           absent    no such source
       unknown   the renderer could not be asked
     ⚠ `observable:false` (no renderer, or its style not parsed yet) is 「could not look」 and never
     「nothing there」 — .agents/rules/one-pass-or-a-reason.md §5. Claims are per view (a sub-view's
     facade has its own), keyed by id, so a style reload does not lose them. */
  /* (atlas-controls-receipts) `o.show(on)` — a painter that HOLDS the visibility of what it drew (it re-asserts it on a style event, or rebuilds its layers) declares how
     to hide and show it, beside its `clear`. Without it a switch that flips the layers behind the painter's back is undone at the next styledata (measured: Isolate's mask
     came back the moment the Atlas chip hid it). `showSurface` below takes that door when there is one, and sets the readers' visibility when there is not. */
  function claimSurfaces(claims,ids,owner,o){ const own=[].concat(owner||[]).map(String).filter(Boolean), clear=(o&&typeof o.clear==='function')?o.clear:null, show=(o&&typeof o.show==='function')?o.show:null;
    [].concat(ids||[]).forEach(id=>{ if(!id) return; const k=String(id), c=claims.get(k)||{owners:[],clear:null,show:null}; own.forEach(w=>{ if(c.owners.indexOf(w)<0) c.owners.push(w); }); if(clear) c.clear=clear; if(show) c.show=show; if(o?.viewport) c.viewport=o.viewport; claims.set(k,c); }); return true; }
  /* (atlas-controls-receipts) `rev`: which content the source holds — the identity of the data object the renderer keeps (setData replaces it), numbered here.
     A feature COUNT was the only fingerprint, so redrawing two other countries over two countries, or drawing into a surface an earlier switch had hidden, read as 「nothing
     changed」 and the turn's record of what it drew lost it. */
  const _revOf=new WeakMap(); let _revN=0;
  const renderContexts=new WeakMap();
  function rendererAvailable(adapter){
    try{
      if(!adapter?.raw()||adapter.contextUsable?.()===false) return false;
      const canvas=adapter.getCanvas?.();
      if(!canvas?.getContext) return true;
      let gl=renderContexts.get(canvas);
      if(!gl){
        gl=canvas.getContext('webgl2')||canvas.getContext('webgl')||canvas.getContext('experimental-webgl');
        if(gl) renderContexts.set(canvas,gl);
      }
      return gl?.isContextLost?.()!==true;
    }catch(_){ return false; }
  }
  function drawable(adapter){ return rendererAvailable(adapter)&&!!adapter.canDraw(); }
  function surfacesDrawn(A,claims,q){ q=q||{}; const a=A(); let observable=false; try{ observable=drawable(a); }catch(_){ observable=false; }
    const owners=[].concat(q.owners||[]).map(String), named=[].concat(q.sources||[]).map(String), ids=named.slice();
    claims.forEach((c,id)=>{ if(ids.indexOf(id)>=0) return; if(owners.length?c.owners.some(w=>owners.indexOf(w)>=0):!q.sources) ids.push(id); });
    const out={observable, surfaces:{}, drawn:[], gone:[]}; let byLayer=null;
    const readers=id=>{ if(!byLayer){ byLayer={}; try{ const st=a.getStyle(); ((st&&st.layers)||[]).forEach(l=>{ if(l&&l.source) (byLayer[l.source]||(byLayer[l.source]=[])).push(l.id); }); }catch(_){} } return byLayer[id]||[]; };
    ids.forEach(id=>{ const c=claims.get(id), rec={owners:c?c.owners.slice():[], state:'unknown', features:null};
      if(c?.viewport){
        const {version,generation,pending,loaded}=c.viewport;
        const raw=a.raw?.();
        let ready=false;
        try{ ready=!pending&&a.hasSource(id)&&(typeof raw?.isSourceLoaded!=='function'||raw.isSourceLoaded(id)); }catch(_){}
        rec.viewport={version,generation,loaded,ready};
      }
      if(observable){ try{ if(!a.hasSource(id)) rec.state='absent';
        else { const d=a.sourceData(id), n=(d&&Array.isArray(d.features))?d.features.length:null; rec.features=n; if(d&&typeof d==='object'){ let r=_revOf.get(d); if(!r){ r=++_revN; _revOf.set(d,r); } rec.rev=r; }
          if(n===0) rec.state='empty'; else { const ls=readers(id); rec.state=!ls.length?'unlayered':(ls.some(l=>{ try{ return !!a.isVisible(l); }catch(_){ return false; } })?'drawn':'hidden'); } } }catch(_){ rec.state='unknown'; } }
      out.surfaces[id]=rec; if(rec.state==='drawn') out.drawn.push(id); else if(rec.state!=='unknown') out.gone.push(id); });
    return out; }
  /** @param {() => import('../types/geo-engine').GeoEngineAdapter} A @returns {import('../types/geo-engine').GeoEngineFacade} */ function engineFacade(A){
   const _claims=new Map();   /* this view's claimed surfaces — see surfacesDrawn above */
   /* ══ DID IT REACH THE SCREEN? (render.witness — js/render-witness.js, fetched on first ask) ═══════════════════════
      `drawn()` says a surface is in the renderer and its layer is not hidden; `witness()` adds what makes it invisible anyway — opacity 0, outside the
      zoom range or the viewport, or evidence from its pixels. When asked, it compares a frame with its layers off
      against one with them on (same task, so the page is never presented with them off). Errors are heard from the first claim: a surface that failed to
      paint has already said so by the time anyone asks. Both adapters fire 'error' with sourceId / layerId. */
   let _F=null; const _errLog=[]; const _heard=new WeakSet();
   const _hearErrors=()=>{ try{ const a=A(); if(!a||_heard.has(a)||typeof a.on!=='function') return; _heard.add(a); a.on('error',e=>{ try{ _errLog.push({ source:(e&&e.sourceId)||'', layer:(e&&e.layerId)||'', message:String((e&&e.error&&e.error.message)||(e&&e.message)||'error').slice(0,200) }); if(_errLog.length>60) _errLog.shift(); }catch(_){} }); }catch(_){} };
   const _witness=async q=>{ _hearErrors(); const m=await import('./render-witness.js'); const a=A();
     if(q?.waitForCamera!==false&&a?.isAnimating?.()) await new Promise(resolve=>{
       const done=()=>{ clearTimeout(timer); try{ a.off('moveend',done); }catch(_){} resolve(undefined); };
       const timer=setTimeout(done,1200); try{ a.on('moveend',done); if(!a.isAnimating()) done(); }catch(_){ done(); }
     });
     const w=m.makeRenderWitness({ makeCanvas:(cw,ch)=>{ const c=document.createElement('canvas'); c.width=cw; c.height=ch; return c; } });
     return w.look(A(),surfacesDrawn(A,_claims,q),q,ids=>_errLog.filter(x=>ids.indexOf(x.source)>=0||ids.indexOf(x.layer)>=0).map(x=>x.message),fn=>{ try{ _F.render.onNextFrame(1200,fn); }catch(_){ fn(false); } },
       id=>surfacesDrawn(A,_claims,{sources:[id]}).surfaces[id]?.viewport); };
   const _drawWaiters=[];     /* this view's whenCanDraw() callers still waiting — see whenCanDraw below */
   let _looking=null;         /* the layers.witness() pass running now, told every layer id it asks about — see there */
   const _shownBy=new Set();  /* layers.onVisibility() subscribers — told every write that shows or hides a layer, see there */
   const _was=(id)=>{ if(!_shownBy.size||id==null) return false; try{ return !!A().isVisible(id); }catch(_){ return false; } };   /* drawn before the write — asked only while someone listens */
   const _shown=(id,on,was)=>{ if(!_shownBy.size||id==null) return; for(const fn of _shownBy){ try{ fn(id,on,!!was); }catch(_){} } };
   /* (a11y-shared-dialog) THE ONE DOOR EVERY CAMERA MOVE GOES THROUGH honours prefers-reduced-motion: the move is
      made, only not animated (duration 0 = arrive). MapLibre already skips its own animation for that setting —
      except when a caller passes essential:true (search does) — and the Cesium adapter never read it, so the two
      engines disagreed. WHETHER and WHERE the camera goes is untouched (CONSTITUTION §3); only how long it takes. */
   const _calm=(o)=>{ try{ if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Object.assign({},o||{},{duration:0}); }catch(_){} return o; };
   return _F={
    /* these read the adapter THIS facade is bound to — a sub-view must answer about itself */
    id(){ const a=A(); return a&&a.id; }, capabilities(){ const a=A(); return a&&a.capabilities; },
    can(f){ const a=A(), c=a&&a.capabilities; return !!(c&&c[f]); },
    /* HOW to draw something this engine can draw: candidates best-first, each with the capabilities it needs (js/render-plan.js) */
    plan(candidates){ const a=A(); return pickRenderMethod(a&&a.capabilities,candidates); },
    camera:{ flyTo:o=>A().flyTo(_calm(o)), easeTo:o=>A().easeTo(_calm(o)), jumpTo:o=>A().jumpTo(o), fitBounds:(b,o)=>A().fitBounds(b,_calm(o)), setPadding:p=>A().setPadding(p), get:()=>A().getCamera(), setProjection:mo=>A().setProjection(mo),
      /* (#R160) camera getters + zoom controls so call sites read/drive the camera through the engine, not the raw map */
      getZoom:()=>A().getZoom(), getCenter:()=>A().getCenter(), destination:()=>(A().destination?A().destination():null), onDestination:(fn)=>(A().onDestination?A().onDestination(fn):false), getBearing:()=>A().getBearing(), getPitch:()=>A().getPitch(), getBounds:()=>A().getBounds(),
      zoomTo:(z,o)=>A().zoomTo(z,_calm(o)), zoomIn:o=>A().zoomIn(_calm(o)), zoomOut:o=>A().zoomOut(_calm(o)), stop:()=>A().stop(),
      /* (#R172) the camera that would show a box, and the current padding — both read-only */
      forBounds:(b,o)=>A().cameraForBounds?A().cameraForBounds(b,o):null, getPadding:()=>A().getPadding?A().getPadding():null,
      /* (#R171) attitude + tilt limits + the projection spec read-back + the eye's altitude */
      getProjection:()=>A().getProjection(),
      /* (#R173) 0 = flat, 1 = a sphere — see the adapter; the projection's NAME does not answer this */
      globeness:()=>A().globeness?A().globeness():0,
      /* (#R186) the frame a point at infinity is projected with — null when the engine draws its own sky */
      viewFrame:()=>A().viewFrame?A().viewFrame():null,
      setBearing:b=>A().setBearing(b), setPitch:p=>A().setPitch(p), getRoll:()=>A().getRoll(), setRoll:r=>A().setRoll(r),
      getMaxPitch:()=>A().getMaxPitch(), setMaxPitch:v=>A().setMaxPitch(v), getMinPitch:()=>A().getMinPitch(),
      /* (#R178) the zoom range — set it here, never on the renderer, so the unlimited-tilt floor
         and the projection's own floor cannot overwrite one another */
      setMinZoom:v=>A().setMinZoom?A().setMinZoom(v):false, getMinZoom:()=>A().getMinZoom?A().getMinZoom():0,
      setMaxZoom:v=>A().setMaxZoom?A().setMaxZoom(v):false, getMaxZoom:()=>A().getMaxZoom?A().getMaxZoom():22,
      zoomRange:()=>A().zoomRange?A().zoomRange():[0,22],
      /* the renderer's own tilt ceiling, so the UI never offers a limit the engine cannot honour */
      tiltRange:()=>{ const c=A().capabilities; return (c&&c.tiltRange)?c.tiltRange.slice():[0,60]; },
      altitude:()=>A().cameraAltitude(),
      /* (#R172) the VIEWPOINT itself — read it, put it back, and tell a gesture from an animation */
      eye:()=>A().eyePosition?A().eyePosition():null,
      setEye:o=>A().setEye?A().setEye(o):false,
      setCenterClamped:v=>A().setCenterClamped?A().setCenterClamped(v):false,
      /* (#R202) let the view reach its real horizon instead of the renderer's ten-times-h far plane */
      setHorizonReach:v=>A().setHorizonReach?A().setHorizonReach(v):false,
      setTiltPivot:mo=>A().setTiltPivot?A().setTiltPivot(mo):false,
      /* (#R179) IS THE EYE PIVOT REALLY WHOLE? Two separate pieces have to be in place — the
         camera hook and the repair to the renderer's own underground correction that runs ahead
         of it — and the second one leans on a renderer internal, so its absence has to be
         VISIBLE rather than inferred (#R162: a typeof guard around an internal deletes the
         feature in silence). 'n/a' means the engine has no such correction to repair. */
      eyePivotDiag:()=>A().eyePivotDiag?A().eyePivotDiag():null,
      isAnimating:()=>A().isAnimating?A().isAnimating():false,
      /* (#R178) the remainder of the camera surface — see the adapter block */
      setCenter:c=>A().setCenter(c), panBy:(o,opt)=>A().panBy(o,opt),
      setMaxBounds:b=>A().setMaxBounds(b), setRenderWorldCopies:v=>A().setRenderWorldCopies(v),
      getRenderWorldCopies:()=>A().getRenderWorldCopies(),
      fromTo:(f,fa,t,ta)=>A().cameraFromTo?A().cameraFromTo(f,fa,t,ta):null },
    coords:{ project:ll=>A().project(ll), unproject:pt=>A().unproject(pt), onSurface:pt=>(A().onSurface?A().onSurface(pt):null), terrainElevation:(ll,o)=>A().terrainElevation(ll,o), queryRenderedFeatures:(g,o)=>A().queryRenderedFeatures(g,o),
      /* (#R173) the screen position of a point AT ALTITUDE — what picking anything lifted needs */
      projectAltitude:(ll,a)=>A().projectAltitude?A().projectAltitude(ll,a):null,
      /* (#R178) features already in a source's tiles (not necessarily drawn), the world's pixel
         size (the metres-per-pixel two callers were deriving from transform.worldSize), and a
         renderer position object */
      querySourceFeatures:(s,p)=>A().querySourceFeatures?A().querySourceFeatures(s,p):[],
      worldSize:()=>A().worldSize?A().worldSize():0,
      lngLat:(lng,lat)=>A().lngLat?A().lngLat(lng,lat):{lng,lat} },
    /* (#R161) has the renderer fully settled (style parsed AND every tile in)? Use canDraw() below for the
       far more common question "may I add a layer now" — (#R170) they are NOT the same, and answering the
       second with the first is what made freshly-ticked layers appear seconds late. */
    /* (#R178) IS THERE A RENDERER AT ALL YET? A NEW question, and it only became one this round:
       while the engine was built inside map.on('load'), "IntMapGeoEngine exists" and "the map exists"
       were the same fact, and callers waited by polling for the former. The engine is imported before
       the map is constructed now, so they are two facts — and the tilt setting, which polls for the
       engine and then pushes the saved ceiling at it, silently pushed it at nothing (measured: the
       ceiling read back 78 after a reload instead of 180). Distinct from ready()/canDraw(), which ask
       about the STYLE; this asks whether the renderer object is there to be asked. */
    hasRenderer:()=>{ try{ return !!A().raw(); }catch(_){ return false; } },
    ready:()=>{ const a=A(); return rendererAvailable(a)&&a.styleReady(); },
    canDraw:()=>drawable(A()),
    /* ══ WAIT FOR canDraw() — AND NEVER SAY YES BEFORE IT IS TRUE ═══════════════════════════════════
       Resolves the moment this view has a renderer whose style can take addSource/addLayer. It used to
       exist as three private copies (js/data-layers.js, js/time-borders.js, js/time-admin1.js), each of
       which also HARD-RESOLVED after ~6 s (#R41: waiting on `idle` alone could hang, so «a slightly-early
       add beats a layer that never appears»). Since #R170 the wait asks canDraw(), which does not depend
       on tiles settling, so the reason for the deadline is gone — and the deadline itself had become the
       defect: measured on production, a tab opened hidden has no animation frames, MapLibre parses its
       style inside a frame, and the 6 s «ready» handed the radar and every other deferred add to a style
       that threw «Style is not done loading.» with nothing left to retry
       (dev-notes/2026-09-26-restored-layer-before-style.md). A wait that answers «ready» when it could
       not see readiness is an observer reporting a failure as a success
       (.agents/rules/one-pass-or-a-reason.md §2-1), so this one only ever answers when it is true.
       ONE listener set and ONE poll per view however many callers wait: the poll is what covers a
       `styledata` that fired between the check and the subscription, and it stops when the list drains. */
    whenCanDraw(){
      const ok=()=>{ try{ return drawable(A()); }catch(_){ return false; } };
      if(ok()) return Promise.resolve();
      return new Promise(res=>{
        _drawWaiters.push(res);
        if(_drawWaiters.length>1) return;
        const EV=['styledata','load','idle'];
        let on=null;
        const drain=()=>{ if(!ok()) return false;
          if(on){ for(const e of EV){ try{ on.off(e,drain); }catch(_){} } on=null; }
          for(const r of _drawWaiters.splice(0)){ try{ r(); }catch(_){} }
          return true; };
        const listen=()=>{ const a=A(); if(!a||on===a) return; if(on){ for(const e of EV){ try{ on.off(e,drain); }catch(_){} } }
          on=a; for(const e of EV){ try{ a.on(e,drain); }catch(_){} } };
        (function poll(){ if(!_drawWaiters.length) return; listen(); if(!drain()) setTimeout(poll,150); })();
      });
    },
    layers:{ hasSource:id=>A().hasSource(id), addSource:(id,d,o)=>A().addSource(id,d,o), setSourceData:(id,d,o)=>A().setSourceData(id,d,o), removeSource:id=>A().removeSource(id), has:id=>{ if(_looking) _looking(id); return A().hasLayer(id); }, add:(d,b)=>{ const w=_was(d&&d.id); const r=A().addLayer(d,b); try{ if(d) _shown(d.id,!(d.layout&&d.layout.visibility==='none'),w); }catch(_){} return r; }, remove:id=>{ const w=_was(id); const r=A().removeLayer(id); _shown(id,false,w); return r; }, setVisible:(id,v)=>{ const w=_was(id); const r=A().setVisible(id,v); _shown(id,!!v,w); return r; }, isVisible:id=>A().isVisible(id), setPaint:(id,p,v,o)=>A().setPaint(id,p,v,o), setLayout:(id,p,v,o)=>{ const w=p==='visibility'&&_was(id); const r=A().setLayout(id,p,v,o); if(p==='visibility') _shown(id,v!=='none',w); return r; }, setOpacity:(id,v)=>A().setOpacity(id,v),
      /* (#R170) real-scale 3-D volumes (metres above ground) */
      addExtrusion:(d,b)=>A().addExtrusion(d,b), setExtrusionRange:(id,a,b)=>A().setExtrusionRange(id,a,b),
      /* (#R173) a CLOSED body (floor + filled interior), which an extrusion cannot be */
      addSolid:(id,b)=>A().addSolid?A().addSolid(id,b):false, setSolid:(id,o)=>A().setSolid?A().setSolid(id,o):false,
      /* (#R227) the atmosphere's limb, drawn by this app because the renderer discards the sky block
         on the globe — see the adapter's addLimb */
      limbWhy:()=>(A().limbWhy?A().limbWhy():'no-adapter-support'), addLimb:(id,b)=>A().addLimb?A().addLimb(id,b):false, setLimb:(id,o)=>A().setLimb?A().setLimb(id,o):false,
      removeLimb:id=>A().removeLimb?A().removeLimb(id):false, hasLimb:id=>A().hasLimb?A().hasLimb(id):false,
      /* (#R236) frames the limb has actually painted — 0 means "it is there and it is not drawing" */
      limbDrawn:id=>A().limbDrawn?A().limbDrawn(id):0,
      removeSolid:id=>A().removeSolid?A().removeSolid(id):false,
      /* (#R202) objects at their own altitudes, and the batched projection that makes them clickable */
      addOrbit:(id,b)=>A().addOrbit?A().addOrbit(id,b):false, setOrbit:(id,o)=>A().setOrbit?A().setOrbit(id,o):false,
      removeOrbit:id=>A().removeOrbit?A().removeOrbit(id):false,
      /* (#R341) tens of thousands of oriented aircraft from caller-owned GPU buffers */
      addAircraftCloud:(id,b)=>A().addAircraftCloud?A().addAircraftCloud(id,b):false,
      setAircraftCloud:(id,o)=>A().setAircraftCloud?A().setAircraftCloud(id,o):false,
      removeAircraftCloud:id=>A().removeAircraftCloud?A().removeAircraftCloud(id):false,
      /* 3D Tiles datasets (capability `tiles3d`): the engine owns the hierarchy, LOD and memory */
      addTileset:(id,s)=>A().addTileset?A().addTileset(id,s):false,
      removeTileset:id=>A().removeTileset?A().removeTileset(id):false,
      setTilesetVisible:(id,on)=>A().setTilesetVisible?A().setTilesetVisible(id,on):false,
      placeTileset:(id,o)=>A().placeTileset?A().placeTileset(id,o):false,
      /* a picked 3D building is tinted until the next pick ('buildingpick', js/cesium-engine.js _pickBuilding); this puts it back */ clearBuildingPick:()=>A().clearBuildingPick?A().clearBuildingPick():false,
      hasTileset:id=>A().hasTileset?A().hasTileset(id):false,
      tilesetInfo:id=>A().tilesetInfo?A().tilesetInfo(id):null,
      hasAircraftCloud:id=>A().hasAircraftCloud?A().hasAircraftCloud(id):false,
      projectMercAlt:(a)=>A().projectMercAlt?A().projectMercAlt(a):null,
      /* (#R160) feature-state (hover/selection highlighting) through the engine */
      setFeatureState:(f,s)=>A().setFeatureState(f,s), removeFeatureState:(f,k)=>A().removeFeatureState(f,k),
      /* (#R161) read a paint property back (theme code needs to know the current value) */
      getPaint:(id,p)=>A().getPaint(id,p),
      /* (#R178) the rest of the layer surface — see the adapter block */
      /* ══ ⚠⚠ «IS ANY LAYER THIS PASS LOOKED AT NOT THE ONE IT LAST FOUND?» ═══════════════════════
         MEASURED in production 2026-09-26 (375×812, clock and camera still): the `ofm` source fires
         `sourcedata` with `isSourceLoaded` every 0.1–1.2 s, and js/app-body.js answered every one by
         re-running two whole passes — the place-label pass (49 writes to `ofm-city` alone in twelve
         seconds) and the reference-line re-assert (roads / rail / provinces / borders / coast). This
         facade does not drop a repeated write on purpose (js/geo-command-log.js #R322), so how OFTEN
         a pass runs is the caller's to decide — and what those two subscriptions exist for (#R26,
         #R38) is a layer that came into existence after the pass last ran: born `visibility:'none'`,
         added late because the source was late, or put back after being dropped (#R72). That is a
         fact about LAYER IDENTITY, so it is answered here, once, for every caller:
           `run(fn)`       runs the pass and, while it runs, records every id it asks `has` / `get`
                           about (whoever asks — the pass's own code, or the modules it calls). When
                           it returns, each recorded id is paired with the layer the renderer holds
                           under it NOW (or null) — after the pass, so a layer the pass itself
                           created counts as seen.
           `unchanged()`   true only when a pass has completed and every recorded id still names that
                           same layer object. A layer that appears, disappears or is recreated is a
                           different answer, and so is a pass that threw (nothing is recorded).
         ⚠ The pass is not second-guessed about anything else: every other input it reads (language,
         theme, a toggle, the clock) has its own caller that runs it directly.
         ⚠ An adapter whose getLayer() hands back a fresh copy each time (js/cesium-engine.js) never
         answers «the same», and the caller then runs every time — exactly what it did before. */
      witness:()=>{ let seen=null;
        const now=id=>{ try{ return A().getLayer(id)||null; }catch(_){ return null; } };
        return {
          unchanged(){ if(!seen) return false; for(const [id,was] of seen){ if(now(id)!==was) return false; } return true; },
          run(fn){ const ids=new Set(), outer=_looking; let ok=false;
            _looking=id=>{ ids.add(id); if(outer) outer(id); };
            try{ const r=fn(); ok=true; return r; }
            finally{ _looking=outer; if(ok){ const m=new Map(); for(const id of ids) m.set(id,now(id)); seen=m; } } } }; },
      /* ══ «WHO SHOWED OR HID THIS LAYER?» — EVERY WRITE THAT CHANGES WHETHER A LAYER IS DRAWN ══════════════
         `onVisibility(fn)` calls fn(id, shown, was) after each add (shown unless it is born `visibility:'none'`),
         remove (false), setVisible and setLayout('visibility'), `was` being whether the layer was drawn just
         before the write; returns the unsubscribe. A write that re-asserts a state already in force says
         was === shown — a pass that re-hides what is already hidden has changed nothing. It runs synchronously inside the caller's write, so
         a subscriber can ask what the caller was doing at that instant. That is the whole point: which layers a
         Layers box owns is answered by what that box's own handler wrote while its `change` was being
         dispatched (js/data-layers.js), never by what else happened to change the style in the same seconds. */
      onVisibility:(fn)=>{ _shownBy.add(fn); return ()=>{ _shownBy.delete(fn); }; },
      get:id=>{ if(_looking) _looking(id); return A().getLayer(id); }, getLayout:(id,p)=>A().getLayout(id,p),
      move:(id,before)=>A().moveLayer(id,before),
      setFilter:(id,f)=>A().setFilter(id,f), getFilter:id=>A().getFilter(id),
      getFeatureState:f=>A().getFeatureState(f),
      updateImage:(id,o)=>A().updateImageSource(id,o),
      /* (#R193) a geographic quad the app repaints every frame, with no encoder in the path — see
         the adapter. `draw(ctx,w,h)` is called BY THE ENGINE; `touchDynamicImage` says the pixels
         moved. An engine without the primitive answers false and the caller keeps its old path. */
      addDynamicImage:(id,o,b)=>A().addDynamicImage?A().addDynamicImage(id,o,b):false,
      /* (#R195) the row→latitude map of a dynamic image, in whatever the engine's own vertical
         parameterisation is. Null from an engine that does not place images at all. */
      imageRowLatitudes:(c,h)=>A().imageRowLatitudes?A().imageRowLatitudes(c,h):null,
      touchDynamicImage:id=>A().touchDynamicImage?A().touchDynamicImage(id):false,
      setDynamicImageOpacity:(id,v)=>A().setDynamicImageOpacity?A().setDynamicImageOpacity(id,v):false,
      setDynamicImageCoords:(id,c)=>A().setDynamicImageCoords?A().setDynamicImageCoords(id,c):false,
      hasDynamicImage:id=>A().hasDynamicImage?A().hasDynamicImage(id):false,
      removeDynamicImage:id=>A().removeDynamicImage?A().removeDynamicImage(id):false,
      sourceData:id=>A().sourceData?A().sourceData(id):null,
      setSourceTiles:(id,t)=>A().setSourceTiles?A().setSourceTiles(id,t):false },
    /* (#R178) THE SCENE rather than a layer — sky, light, terrain attachment, sprite atlas and
       the parsed style itself. Separate from layers.* because an engine can have all of these
       without having a "layer" concept at all. */
    scene:{ getStyle:()=>A().getStyle(), setLight:l=>A().setLight(l),
      /* (#R186) "the Sun is overhead at this point" — see the adapter for why it is stated that way */
      setSunDirection:o=>A().setSunDirection?A().setSunDirection(o):false,
      /* (#R187) the whole-globe floor under the satellite view. MapLibre draws it as a layer
         (js/world-base.js); Cesium draws it as the polar-cap imagery a Mercator source cannot
         reach. Absent on an engine that has neither, and the caller treats that as "nothing to do". */
      setWorldBase:on=>A().setWorldBase?A().setWorldBase(on):false,
      setSky:s=>A().setSky(s), getSky:()=>A().getSky(),
      setTerrain:t=>A().setTerrain(t), getTerrain:()=>A().getTerrain(),
      addImage:(id,img,o)=>A().addImage(id,img,o), hasImage:id=>A().hasImage(id), removeImage:id=>A().removeImage(id),
      addProtocol:(n,fn)=>A().addProtocol(n,fn), setImageConcurrency:n=>A().setImageConcurrency(n),
      /* (#R252) the CSS family the renderer rasterises CJK/Hangul from — the glyph source, hence here */
      setCjkFontFamily:f=>A().setCjkFontFamily?A().setCjkFontFamily(f):false,
      refreshCjkGlyphs:c=>A().refreshCjkGlyphs?A().refreshCjkGlyphs(c):false,
      /* (#R179) contour tiles derived from a DEM — the last thing that needed the library by name */
      demContourSource:o=>A().demContourSource?A().demContourSource(o):null },
    /* (#R178) RENDERER-OWNED UI + a SECOND VIEW. `new maplibregl.Popup/Marker/Map` were the last
       places the engine was named outright outside this file. */
    ui:{ popup:o=>A().popup(o), marker:o=>A().marker(o), createView:o=>A().createView(o),
      /* (#R179) an ADDITIONAL view as a scoped engine, and renderer UI attached to THIS view */
      createSubView:o=>A().createSubView?A().createSubView(o):null,
      addMarker:(o,ll)=>A().addMarker?A().addMarker(o,ll):null,
      addPopup:(o,ll,html)=>placeRendererPopup(A().addPopup?.(o,ll,html),A().getContainer?.()),
      /* (#R180) attach a popup/marker the caller built itself — see the adapter */
      attach:o=>{ const a=A(), attached=a.attach?a.attach(o):o; return typeof attached?.isOpen==='function'?placeRendererPopup(attached,a.getContainer?.()):attached; } },
    /* (#R160/#R161) render surface — resize / repaint / canvas / container + size / cursor */
    render:{ resize:()=>A().resize(), triggerRepaint:()=>A().triggerRepaint(), canvas:()=>A().getCanvas(),
      available:()=>rendererAvailable(A()),
      /** @returns {ReturnType<import('../types/geo-engine').GeoEngineRender['diagnostics']>} */
      diagnostics(){
        const a=A(), engine=a?.id??null;
        if(!a?.raw()){
          const failure=a?.initFailure?.();
          return { state:failure?'initialization_failed':'not_initialized', engine, ...(failure?{failure}:{}) };
        }
        const canvas=a.getCanvas?.(), context=canvas?renderContexts.get(canvas):null;
        if(!rendererAvailable(a)){
          return { state:context?.isContextLost?.()||a.contextUsable?.()===false?'context_lost':'unavailable', engine };
        }
        return { state:drawable(a)?'ready':'style_pending', engine };
      },
      onAvailability(fn){
        const canvas=A().getCanvas();
        const changed=()=>fn(rendererAvailable(A()));
        canvas?.addEventListener('webglcontextlost',changed);
        canvas?.addEventListener('webglcontextrestored',changed);
        return ()=>{
          canvas?.removeEventListener('webglcontextlost',changed);
          canvas?.removeEventListener('webglcontextrestored',changed);
        };
      },
      /* The callback runs inside the render tick so it can inspect the drawing buffer. Hidden pages
         get a synchronous redraw because they do not have animation frames. */
      onNextFrame(ms,fn){
        const a=A(); let done=false, timer;
        const frame=()=>finish(A()===a&&rendererAvailable(a));
        const finish=seen=>{ if(done) return; done=true; clearTimeout(timer); try{ a?.off?.('render',frame); }catch(_){} try{ fn(seen); }catch(_){} };
        const sync=()=>{ if(!done&&A()===a&&rendererAvailable(a)) a.redraw?.(); };
        if(!rendererAvailable(a)){ finish(false); return; }
        timer=setTimeout(()=>{ try{ sync(); }catch(_){} finish(false); },Math.max(50,+ms||600));
        try{ a.once('render',frame); a.triggerRepaint(); if(typeof document!=='undefined'&&document.hidden) sync(); }
        catch(_){ finish(false); }
      },
      ticking(ms){ return new Promise(r=>{ try{ this.onNextFrame(ms,r); }catch(_){ r(false); } }); },
      /* the one 「is it on the map」 question every verdict asks, and the claims it answers about — see surfacesDrawn above */
      claim:(ids,owner,o)=>{ _hearErrors(); return claimSurfaces(_claims,ids,owner,o); }, drawn:q=>surfacesDrawn(A,_claims,q), witness:q=>_witness(q),
      clearSurface:id=>{ const c=_claims.get(String(id)); if(!c||!c.clear) return false; try{ c.clear(); return true; }catch(_){ return false; } },
      showSurface:(id,on)=>{ const k=String(id), c=_claims.get(k); if(c&&c.show){ try{ c.show(!!on); return true; }catch(_){ return false; } } let n=0; try{ ((A().getStyle()||{}).layers||[]).forEach(l=>{ if(l&&l.source===k){ try{ _F.layers.setLayout(l.id,'visibility',on?'visible':'none'); n++; }catch(_){} } }); }catch(_){} return n>0; },
      container:()=>A().getContainer(), size:()=>A().getSize(), setCursor:c=>A().setCursor(c),
      /* (#R202) the render resolution, read and written — see js/render-scale.js */
      getRenderScale:()=>A().getRenderScale?A().getRenderScale():null,
      setRenderScale:r=>A().setRenderScale?A().setRenderScale(r):false,
      followDevicePixelRatio:cap=>A().followDevicePixelRatio?A().followDevicePixelRatio(cap):false,
      /* (#R178) the element gestures are dispatched on — NOT the canvas: MapLibre stacks markers
         and the attribution over it, and a synthetic pointer event has to land on the same node
         the renderer listens to. */
      canvasContainer:()=>A().getCanvasContainer(),
      /* (#R225) the on-device instrument's two readings — see the adapter for why they live here */
      instrumentFrames:cb=>A().instrumentFrames?A().instrumentFrames(cb):false,
      sceneStats:()=>A().sceneStats?A().sceneStats():null,
      /* (#R322) how many renderer commands this view sent, and how many of them said nothing new */
      commands:()=>A().commandStats?A().commandStats():null,
      commandsReset:()=>A().commandsReset?A().commandsReset():false,
      /* the switches are GLOBAL (one policy, every view) while the tallies are per view */
      commandConfig:(patch)=>A().commandConfig?A().commandConfig(patch):null },
    /* (#R171) gesture ownership — a drawing tool suspends the renderer's own pan for the stroke */
    /* (#R178) …and now the whole gesture set by NAME, because the flight simulator suspends all
       of them for a flight and was indexing map[handlerName] to do it. */
    input:{ setDragPan:on=>A().setDragPan(on),
      set:(name,on)=>A().setGesture(name,on), names:()=>A().gestures(),
      setGlide:o=>(A().setGlide?A().setGlide(o):false),
      setAll:on=>{ let n=0; A().gestures().forEach(g=>{ if(A().setGesture(g,on)) n++; }); return n; },
      setZoomRate:(r,wheel)=>A().setZoomRate(r,wheel) },
    events:{ on:(e,c,options)=>A().on(e,e==='click'?_gated(c,options):c), off:(e,c,options)=>A().off(e,e==='click'?_gatedOf(c,options):c),
      once:(e,c,options)=>A().once(e,e==='click'?_gated(c,options):c),
      /* (#R161) pointer events scoped to a rendered LAYER (hover/click a feature) */
      /* ══ (#R207) WHICH LAYERS ARE CLICKABLE IS NOW KNOWN, NOT GUESSED ═══════════════════════════
         「地図上の他のものをクリックした際は、その下にある地名ラベルを同時にクリックした判定になることが
          あるから、そうならないように。」

         A per-layer click handler fires whenever its own feature is under the pointer, and MapLibre
         does not rank them: a volcano, a quake, a pin and the CITY NAME beneath them all receive the
         same click, so a tap on a marker also opened the place-name popup behind it. The rank that
         resolves it is "a place label is the lowest-priority click target" — but a label handler can
         only apply that rule if it can ask what ELSE is clickable at the point, and nothing recorded
         that. Writing the list by hand is the version that rots: every round adds a layer.
         So the registration IS the record. Every `onLayer('click', id, …)` in the app passes through
         here, whichever adapter is installed, and `clickLayers()` answers with the ids that are
         currently both registered and present. See `_ownedByOther` in js/map-ui.js. */
      onLayer:(e,l,c,options)=>{ const adapter=A(); if(e==='click'){ _clickOwnership.on(adapter,l,c,options); return adapter.onLayer(e,l,_gated(c,options)); } return adapter.onLayer(e,l,c); },
      offLayer:(e,l,c)=>{ const adapter=A(), result=adapter.offLayer(e,l,e==='click'?_gatedOf(c):c);
        if(e==='click') _clickOwnership.off(adapter,l,c); return result; },
      onceLayer:(e,l,c)=>A().onceLayer?A().onceLayer(e,l,c):null,
      clickLayers:(options)=>_clickOwnership.layers(options),
      /* (#R210) "I consumed this click" / "did anyone?" — see the ownership note above. */
      claimClick:(e)=>_claimClick(e), clickClaimed:(e)=>_clickClaimed(e),
      /* (quest-blind-everything) the one owner whose click handlers run until it releases — see _holdTaps */
      holdTaps:(owner)=>_holdTaps(owner), tapsHeldBy:()=>_tapsHeldBy(), pressAt:(pt)=>{ const a=A(); return (a&&a.pressAt)?a.pressAt(pt):false; } },
    raw(){ return A().raw(); }
   };
  }

  return Object.assign({
    /* engine-level, not per-view: which adapter is installed, and the declared contracts */
    adapter(){ return _adapter; }, use(a){ if(a&&a.id) _adapter=a; return _adapter; },
    contracts(){ return { maplibre:MAPLIBRE_CAPS, cesium:CESIUM_CONTRACT }; },
    /* (#R180) THE FACADE, AS A PUBLIC FACTORY. #R179 made the contract a function
       of an adapter so an additional view could be handed the same shape; that
       worked while both adapters lived in this file. A SECOND ENGINE does not —
       js/cesium-engine.js has to be able to answer ui.createSubView with the same
       object, and `engineFacade` is a closure here. Exposing the factory is what
       makes "implement this contract" a thing another file can actually do, which
       is the whole premise of the seam. */
    /** (module-graph) a renderer-specific custom-layer kind, handed in by the module that implements it */
    provideLayerKind(name,make){ if(typeof make==="function") _kinds[name]=make; return this; },
    makeFacade(adapterOrGetter){
      const g=(typeof adapterOrGetter==='function')?adapterOrGetter:()=>adapterOrGetter;
      return engineFacade(g);
    }
  }, engineFacade(()=>_adapter));
})();
/* (module-graph) THE COMPAT WINDOW. Every js/ and src/ reader IMPORTS IntMapGeoEngine from this file; this one
   publication remains for what cannot import: the browser specs' page.evaluate, the console, and the
   static pages' inline scripts. scripts/global-surface.mjs counts it, and its `reads` register is what
   says no module reads it back off the global. */
globalThis.IntMapGeoEngine=IntMapGeoEngine;
