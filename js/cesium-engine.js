// @ts-check
/* ============================================================================
 *  IntMap · THE SECOND ENGINE — CesiumJS behind the same contract  (#R180)
 * ----------------------------------------------------------------------------
 *  「デフォルトはこれまで通りMapLibreだが、設定から選択すれば、Cesiumも選べるように。」
 *
 *  This file implements the SAME object js/geo-engine.js's MapLibre adapter
 *  implements, and is installed with `IntMapGeoEngine.use(adapter)` before the
 *  app builds its view. Nothing else in the project changes: #R178–#R180 took
 *  the renderer references outside the seam from 2,037 to one, so every camera
 *  move, layer add, popup and gesture in the app already speaks the contract.
 *
 *  ── WHY IT IS NOT A DROP-IN, AND WHAT THAT COSTS ────────────────────────────
 *  MapLibre's camera is (centre, zoom, pitch, bearing) with a Mercator world
 *  measured in pixels; Cesium's is a position and an orientation in ECEF metres.
 *  Neither is convertible to the other by renaming fields, so this file carries
 *  one honest transcription of the mapping — see the CAMERA block — derived from
 *  the same geometry #R177 transcribed for the MapLibre side, so that "the same
 *  view" really is the same view when the setting is switched. The pitch
 *  convention differs by exactly 90° (MapLibre 0 = straight down = Cesium −90),
 *  which is why MapLibre's whole 0–180° range maps onto Cesium's −90…+90 without
 *  a discontinuity, and why capabilities.tiltRange is honestly [0,180] here too.
 *
 *  ── KEYLESS, LIKE THE REST OF THE APP ───────────────────────────────────────
 *  No Cesium Ion token, no account, no `Ion.defaultAccessToken`. Imagery comes
 *  from the app's own raster sources — including the `imapsat://` protocol, so
 *  #R158's grey-placeholder repair and #R178/#R179's HiDPI stitching apply here
 *  too — and terrain from the same AWS terrarium DEM the MapLibre side streams.
 *  A Cesium session downloads nothing the app was not already fetching except
 *  the engine itself.
 *
 *  ── LOADED ONLY WHEN CHOSEN ─────────────────────────────────────────────────
 *  `import('cesium')` is dynamic and lives inside boot(), so Rollup emits it as
 *  its own chunk and a MapLibre session — the default — transfers zero bytes of
 *  it. js/engine-select.js decides, before DOMContentLoaded, which one runs.
 * ==========================================================================*/
/* (#R379) the aircraft mark, declared once and read by both engines — see planeSprites() below and
   the header of js/plane-glyph.js. This is this file's only import; everything else it needs is
   already on window by the time js/engine-select.js reaches for it. */
import './plane-glyph.js';
import { decodeTerrarium } from './dem-decode.js';
/* (#R408) …and the one timer wheel. It is the second import for the same reason as the first: the two
   intervals this file used to open are per-VIEW, and a wheel key is global — see _vid below. */
import { everyTick, stopTick } from './runtime.js';
import { IntMapTime } from './chronos.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { distributeTilesetBytes, tilesetBudget } from './tileset-budget.js';
/* (fetch-deadline-layer) a GeoJSON source given by URL is read under the host's clock */
import { jsonWithin } from './fetch-deadline.js';
import { clockFor } from './proxy-fetch.js';

window.IntMapCesiumEngine=(function(){
  'use strict';
  const S=()=>window.IntMapStyle;
  const CL=()=>window.IntMapCesiumLayers;
  const VT=()=>window.IntMapVectorTiles;

  let Cesium=null;

  /* ══ TILE PROTOCOLS ARE ENGINE-LEVEL, NOT PER-VIEW ═══════════════════════════
     A near miss worth recording, because it would have shipped looking fine.
     `maplibregl.addProtocol` is a STATIC registration, so app-body.js registers
     the satellite protocol (`imapsat://`, which is where #R158's grey-placeholder
     repair and #R178/#R179's HiDPI stitching live) at line 940 — thirty lines
     BEFORE it asks the contract for a view at line 973. A per-view registry is
     empty at that moment, so the handler would have been dropped on the floor,
     and nothing would have said so: the satellite layer boots with
     `visibility:'none'`, so the map looks perfectly correct until somebody turns
     it on and gets a blank layer.
     So the registry lives here, outside every view, which is also what it IS —
     a scheme handler is a property of the app, not of a canvas. */
  const PROTOCOLS=Object.create(null);

  /* Cesium resolves its Workers/, Assets/ and ThirdParty/ against this. The Vite
     build copies them to dist/cesium/ (see vite.config.js) and the dev server
     serves them from node_modules through the same path, so one value works in
     both. Set BEFORE the import, because the module reads it at evaluation. */
  function baseUrl(){
    try{ if(window.CESIUM_BASE_URL) return window.CESIUM_BASE_URL; }catch(_){}
    try{
      const b=document.querySelector('base');
      const root=(b&&b.getAttribute('href'))||'./';
      return new URL('cesium/',new URL(root,location.href)).href;
    }catch(_){ return './cesium/'; }
  }
  /* (#R184) How many MSAA samples a screen of this pixel density can actually show. See the
     constructor for the measurement and the reasoning; declared here so it is one rule rather than
     an expression buried in an options literal, and so a test can call it directly.
       dpr 1  → 4  (an edge is one pixel wide; this is what shipped and it does not change)
       dpr 2  → 2  (4 device pixels per CSS pixel already; 4× MSAA would be 16 samples)
       dpr 3+ → 1  (9 device pixels per CSS pixel — the display is the anti-aliasing) */
  function _msaaFor(dpr){ const d=+dpr||1; return d>=3?1:d>=2?2:4; }
  let _loadP=null;
  function loadCesium(){
    if(_loadP) return _loadP;
    _loadP=(async()=>{
      try{ window.CESIUM_BASE_URL=baseUrl(); }catch(_){}
      const mod=await import('cesium');
      Cesium=mod.default&&mod.default.Cartesian3?mod.default:mod;
      /* Ion is never contacted: no token is set and no Ion asset is requested.
         Blanking the default token makes an accidental Ion call fail loudly in
         development rather than silently phoning home in production. */
      try{ if(Cesium.Ion) Cesium.Ion.defaultAccessToken=undefined; }catch(_){}
      return Cesium;
    })();
    return _loadP;
  }

  /* ══ CAMERA — ONE transcription of the mapping, as #R177 did for MapLibre ═══
     ---------------------------------------------------------------------------
     MapLibre sizes its camera from the CANVAS: the eye sits
     `cameraToCenterDistance` PIXELS from the map centre, where that distance is
     `0.5/tan(fovy/2) · canvasHeight`, and a pixel at the centre is
     `2πR·cos(lat) / (tileSize·2^zoom)` ground metres. Multiply and the eye is a
     real distance in metres — which is the one number Cesium needs.

       range(lat, zoom) = 2πR·cos(lat) / (512·2^zoom) · 0.5/tan(fovy/2) · H
       zoom(lat, range) = log2( 2πR·cos(lat) · 0.5/tan(fovy/2) · H / (512·range) )

     The two are exact inverses, which is what makes "the same view" survive a
     switch of engine, and what lets getZoom() answer a question Cesium does not
     have a field for. `fovy` is forced to MapLibre's own 0.6435 rad on every
     resize (Cesium's frustum.fov is the HORIZONTAL angle when the canvas is
     wider than it is tall, so it is converted, not assigned).
     ═════════════════════════════════════════════════════════════════════════ */
  const R_EARTH=6371008.8, TILE=512, D2R=Math.PI/180;
  const ML_FOVY=0.6435011087932844;                 /* MapLibre Transform's default _fov */

  /* ══ (#R341) THE AIRCRAFT CLOUD'S NUMBERS, IN ONE PLACE ═══════════════════════════════════
     The contract (js/geo-engine.js layers.addAircraftCloud) hands over Float32Arrays for tens of
     thousands of aircraft plus the rate of change, and asks the engine to carry the motion. Where
     MapLibre answers with one gl.POINTS draw whose vertex shader integrates (js/aircraft-points.js),
     Cesium has no per-frame uniform to integrate with: its collections take POSITIONS. So the
     integration happens here, on the CPU, and every number below exists to bound what that costs
     WITHOUT ever bounding the fleet.
       ⚠ THE ONE RULE THIS BLOCK MUST NOT BREAK: no aircraft is ever dropped for zoom or for count.
     The old fill-extrusion layer capped the FLEET at 4,000 and switched itself off below z2; the
     caps here change the DETAIL of an aircraft (a silhouette becomes a dot, a dot's position is refreshed
     one tick later) and never whether it is drawn at all. */
  const AIR_EXTRAP_MAX_S=3;      /* seconds of dead reckoning — the SAME cap, and the same reason,
                                    as js/aircraft-points.js: an aircraft's velocity ages badly
                                    (it turns, it levels off, it lands), so past this the glyph
                                    HOLDS rather than flying smoothly into a place it never went.
                                    NOT the satellites' 4 s — orbital motion is deterministic. */
  const AIR_TICK_MS=100;         /* 10 Hz. The satellites' _orbStep runs on scene.preRender, i.e.
                                    every frame over 11,000 objects; at 50,000 aircraft that is not
                                    available. A tick also has to be a TIMER rather than a render
                                    hook because requestRenderMode is on (see the widget options) —
                                    a preRender listener that never asks for the next frame stops
                                    the moment nothing else is drawing. */
  const AIR_DART_MAX=4000;       /* how many aircraft may be an ORIENTED SILHOUETTE at once.
                                    Cesium's PointPrimitiveCollection cannot rotate, so heading
                                    needs a BillboardCollection, which costs a rewrite of its vertex
                                    buffer whenever more than a tenth of it is dirty — i.e. one full
                                    rewrite per tick at this budget. Everything outside the set is
                                    still drawn, as a dot.
                                    ⚠ (#R379) `dart` in this name and in A.dart/A.dartN is HISTORICAL:
                                    it is what #R341's glyph was, and the set it names has always
                                    meant "the aircraft near enough to be drawn pointing along their
                                    track". The glyph is the app's airliner plan-form again.
                                    ⚠ …and it is now TWO billboards per aircraft, so the buffer this
                                    budget bounds holds 8,000 — see planeSprites(). */
  const AIR_POINT_BUDGET=12000;  /* how many point positions one tick may re-integrate. At or below
                                    this the whole fleet moves at 10 Hz; at 50,000 the sweep takes
                                    five ticks (500 ms), in which a 250 m/s airliner moves ~125 m —
                                    a fifth of a pixel at the zooms that hold fifty thousand
                                    aircraft (z8 ≈ 611 m/px at the equator). What the eye can
                                    actually resolve is the oriented set, and that is refreshed EVERY
                                    tick, so freshness follows the camera exactly as detail does. */
  const AIR_PICK_MS=500;         /* the FLOOR between two set selections (a 3-pass O(n) scan). One
                                    is only wanted when the camera has moved or the fleet changed —
                                    a still view keeps the set it has and costs nothing. */
  const AIR_HIST=128;            /* buckets that scan uses to find "the nearest AIR_DART_MAX" without
                                    sorting fifty thousand distances — see _airSelect */
  const AIR_DART_MIN_PX=5;       /* device pixels below which js/aircraft-points.js's fragment shader
                                    itself stops drawing the silhouette and draws a dot — "an
                                    aeroplane and a dot are the same picture". Same threshold here,
                                    so the two engines change appearance at the same size rather
                                    than at two. */
  const AIR_SPRITE=64, AIR_SPRITE_PAD=1.5;   /* the glyph canvas, and the margin that keeps its nose
                                    off the atlas edge (a texture-atlas entry bleeds at its border) */
  const AIR_GLYPH=AIR_SPRITE-2*AIR_SPRITE_PAD;   /* …so the glyph itself is this many image pixels.
                                    ⚠ this square is the OTHER engine's [-1,1] sprite: the artwork's
                                    44-unit box maps onto it, which is what makes one `sizePx` mean
                                    the same screen pixels here as in the shader. */
  /* ⚠ ONE id per sprite — Billboard's own `image` setter mints a fresh GUID for a canvas, which
     would put thousands of copies of the same 64×64 image in the atlas. `imageId` is what makes
     TextureAtlas.addImage return the SAME index. */
  const AIR_CORE_ID='intmap-aircraft-core';
  const AIR_RIM_ID='intmap-aircraft-rim';
  const AIR_RIM_ALPHA=0.95;      /* the white outline's own alpha — IntMapPlaneGlyph.STROKE_ALPHA,
                                    named here because the tint carries it rather than the texel */
  let _planeCv=null, _airP=null, _airC=null, _airHist=null;   /* scratch — built once Cesium is in */
  /* (#R379) THE MARK, DRAWN ONCE — the same eighteen vertices js/aircraft-points.js's fragment
     shader evaluates as a signed distance field, READ from js/plane-glyph.js rather than
     transcribed. #R341 transcribed its dart into both engines with nothing holding the two copies
     together; one declaration and two readers is what replaces that.

     ⚠ TWO SPRITES, BECAUSE A BILLBOARD'S TEXEL IS MULTIPLIED BY ITS COLOUR. One tint cannot make a
     coloured body and a white outline out of one image, and the body's colour is a continuous ramp
     (altitude), not a palette that could be baked. So the mark is split where `ctx.fill()` and
     `ctx.stroke()` split it: the CORE is the outline inset by half the stroke, the RIM is the
     annulus the stroke paints. They are DISJOINT, so the picture does not depend on which of the
     two a collection happens to draw first — the same reason #R192 made the lifted 3-D body a ring
     plus a core rather than two overlapping plates.
     ⚠ …except by half an image pixel. The core is left that much wide of the exact inset so the
     two anti-aliased edges overlap instead of meeting; without it the seam shows as a hairline of
     background straight through the mark. */
  function planeSprites(){
    if(_planeCv) return _planeCv;
    const G=window.IntMapPlaneGlyph, S=AIR_SPRITE, k=AIR_GLYPH/G.CANVAS;
    const mk=()=>{ const c=document.createElement('canvas'); c.width=S; c.height=S;
      const g=c.getContext('2d'); g.translate(S/2,S/2); g.lineJoin='round'; return {c,g}; };
    /* WHITE both times — the aircraft's own rgba tints the core and a plain white tints the rim,
       which is what keeps thousands of differently-coloured aircraft inside one draw call. */
    const core=mk();
    core.g.fillStyle='#fff'; G.path(core.g,k); core.g.fill();
    core.g.globalCompositeOperation='destination-out';
    core.g.lineWidth=G.STROKE*k-1; G.path(core.g,k); core.g.stroke();
    const rim=mk();
    rim.g.strokeStyle='#fff'; rim.g.lineWidth=G.STROKE*k; G.path(rim.g,k); rim.g.stroke();
    _planeCv={ core:core.c, rim:rim.c }; return _planeCv;
  }

  function viewFactory(){

  /* (#R408) views are not a singleton — ui.createSubView builds a SECOND one for the compare window — and a
     timer key is one global Map, so every key this class registers carries the view it belongs to. Without it
     the compare view's clock would silently REPLACE the main view's. */
  let _viewSeq=0;

  class CesiumView {
    constructor(opts){
      const o=opts||{};
      this.opts=o;
      this._container=(typeof o.container==='string')?document.getElementById(o.container):o.container;
      if(!this._container) throw new Error('cesium: no container');
      this._handlers=Object.create(null);          /* event name → [fn] */
      this._layerHandlers=[];                      /* {type, layerId, fn} */
      this._sources=new Map();                     /* id → source record */
      this._layers=[];                             /* ordered [{def, kind, ds|imagery}] */
      this._layerById=new Map();
      this._states=new Map();                      /* "source[/sourceLayer]" → { featureId → state } */
      this._images=Object.create(null);
      this._minZoom=(o.minZoom==null?0:o.minZoom);
      this._maxZoom=(o.maxZoom==null?22:o.maxZoom);
      this._maxPitch=85; this._minPitch=0;
      this._padding={top:0,right:0,bottom:0,left:0};
      this._terrainSpec=null;
      this._dem=CL().makeDemCache(decodeTerrarium);
      this._vec=CL().makeVectorRenderer(Cesium);
      this._dirty=new Set();                       /* layer ids whose entities need rebuilding */
      this._raf=0; this._loaded=false; this._styleParsed=false; this._vid=++_viewSeq;
      this._gestures=Object.create(null);
      this._maxFeatures=(o.maxFeaturesPerLayer||12000);
      this._tilesets=new Map();                    /* id → {ts:Cesium3DTileset|null, spec, visible} — the engine-owned 3D Tiles datasets (addTileset) */
      this._maxLabels=(o.maxLabels||320);
      /* the same desktop/mobile split the rest of the app makes — see makeTerrainProvider */
      if(o.terrainSamples==null){
        const mob=/Mobi|Android|iPhone|iPad/.test(navigator.userAgent||'');
        this.opts=Object.assign({},o,{ terrainSamples:mob?65:129 });
      }
      this._decl=null;

      /* CesiumWidget, not Viewer: the Viewer's furniture (timeline, animation,
         base-layer picker, geocoder) is Ion-backed UI this app already has its
         own version of, and every one of them is weight a map does not need. */
      this._widget=new Cesium.CesiumWidget(this._container,{
        baseLayer:false,                            /* NO Ion imagery — the app supplies its own */
        /* ══ (#R186) THE REAL SKY, WHICH THIS ENGINE ALREADY HAD ══════════════════════════════
           「実際の時刻や位置に忠実な星空、遠くに見える太陽にして。」
           `skyBox:false` was switching off the one thing that answers this exactly. Left
           undefined, CesiumWidget builds SkyBox.createEarthSkyBox() — the Tycho-2 star map that
           ships in Assets/Textures/SkyBox/ — and, in the same branch, a real Sun and Moon. The
           star cube is oriented by Transforms.computeIcrfToFixedMatrix at the scene's own time,
           so it turns with sidereal time and is correct for the viewer's position by
           construction; the Sun and Moon are drawn at their computed ephemeris positions. This
           is not decoration made to look astronomical — it is the same class of thing
           js/space-sky.js builds for MapLibre, and it was already in the bundle.
           The clock those positions are read from is driven from the app's master clock below,
           so the time machine moves the sky. */
        skyAtmosphere:new Cesium.SkyAtmosphere(),
        requestRenderMode:true, maximumRenderTimeChange:Infinity,
        scene3DOnly:false,
        contextOptions:{ webgl:{ alpha:false, antialias:o.antialias!==false, preserveDrawingBuffer:!!o.preserveDrawingBuffer,
                                 powerPreference:'high-performance' },
                         requestWebgl1:false },
        /* ══ (#R184) HOW MUCH MULTISAMPLING, AND WHY IT DEPENDS ON THE SCREEN ═════
           MSAA smooths GEOMETRY edges — the globe's limb and the terrain silhouette
           against the sky. How many samples that needs is a fact about the DISPLAY,
           not about the scene: at devicePixelRatio 2 every CSS pixel already holds
           four device pixels, so 4× MSAA on top is sixteen samples per CSS pixel
           and no screen resolves the last twelve. The cost, meanwhile, is paid on
           the whole frame — this is the biggest single item in a 3-D satellite
           frame after the imagery itself.
           So the sample count comes DOWN as the pixel density goes UP, and at 1×
           (where an edge really is one pixel wide) it stays at 4 — unchanged from
           what shipped. Nothing here trades quality for speed; it declines to pay
           for samples the display cannot show. */
        msaaSamples:(o.antialias===false?1:_msaaFor(o.pixelRatio||(window.devicePixelRatio||1))),
        /* ══ THE SAME HALF-RESOLUTION DEFECT, IN THE NEW ENGINE ═══════════════════
           Cesium's default is `useBrowserRecommendedResolution: true`, which sizes
           the drawing buffer in CSS PIXELS and ignores devicePixelRatio entirely —
           so on a 2× display the whole globe, terrain silhouette and every label
           would be rendered at half the resolution the screen can show and then
           upscaled. That is exactly the defect #R178 measured in the satellite
           tiles and #R179 found again in the base map, arriving a third time
           through a different door, and it is worth catching here because it is
           invisible in a screenshot taken at 1×.
           Turning it off makes Cesium render at devicePixelRatio × resolutionScale,
           so the scale is set to hit the app's OWN policy — full device resolution
           on desktop, capped at 2× on phones (a DPR-3 screen otherwise shades 9×
           the fragments of DPR-1, which is the #3 cause of mobile stutter). */
        useBrowserRecommendedResolution:false
      });
      try{
        const want=o.pixelRatio||(window.devicePixelRatio||1);
        this._widget.resolutionScale=Math.max(0.5,want/(window.devicePixelRatio||1));
      }catch(_){}
      const scene=this._scene=this._widget.scene;
      /* Cesium retains GPU resources in this scene after the browser restores the context.
         A fresh view is needed. Keep the rest of the app usable and stop the dead scene's loop. */
      this._contextUsable=true;
      this._widget.canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        this._contextUsable=false;
        this._widget.useDefaultRenderLoop=false;
      });
      this._camera=scene.camera;
      this._globe=scene.globe;
      this._globe.baseColor=Cesium.Color.fromCssColorString('#0b1220');
      this._defaultBaseColor=this._globe.baseColor;
      /* ══ (#R186) THE BLACK POLES ═══════════════════════════════════════════════════════════════
         「Cesiumでは南極・北極付近が衛星画像のない真っ黒だから、どうにかして。」
         Not a tile that failed: Web Mercator is defined to ±85.0511° and this engine draws the
         Earth to ±90°, so for the two caps there is NO tile in any of the app's sources to ask for
         — every one of them is a WebMercatorTilingScheme. What showed there was `baseColor`.
         The fix is a source that is not Mercator. data/world-basemap.jpg is the bundled
         equirectangular NASA Blue Marble the MapLibre side uses as its no-wait floor
         (js/world-base.js); as a single whole-globe tile with a GeographicTilingScheme it covers
         −180…180 by −90…90, poles included, and sits at the BOTTOM of the imagery collection —
         `_reorderImagery` raises every app layer above whatever else is in there, so it stays
         underneath without any ordering work. Where Mercator imagery exists it is completely
         hidden by it; where none can exist, it is real satellite imagery instead of black. */
      /* ══ (#R187) …AND ONE 2,048 × 1,024 PICTURE IS NOT A POLAR CAP ═════════════════════════════
         「Cesiumでは南極・北極付近が衛星画像のない真っ黒だから、どうにかして。」— re-reported.

         #R186's diagnosis above is right and its cure was half a cure. Screenshotted at the poles:
         they are no longer black, they are a RADIAL SMEAR. An equirectangular image has one row of
         pixels for its topmost 0.176° of latitude, and a single whole-globe tile hands that one row
         to the entire polar cap, so it is stretched into streaks radiating from the axis — and being
         permanently on, that bright blue smear also sat on top of the DARK basemap in Map mode,
         where nothing about it belongs.

         The real answer is a source that is genuinely tiled AND genuinely reaches ±90°. NASA GIBS
         publishes exactly that: EPSG:4326 (geographic, not Mercator) WMTS, nine levels down to 500 m,
         `Access-Control-Allow-Origin: *`, and its level-0 grid is 2 × 1 tiles — which is Cesium's
         GeographicTilingScheme default, so the two line up without a custom scheme. Verified against
         the live service (z2, z4 and BlueMarble_NextGeneration all answer 200 image/jpeg). At the
         cap the projection still converges, as every equirectangular source must, but it converges
         from 500-metre imagery instead of from one row, so what is drawn there is Antarctica.

         The bundled picture stays UNDERNEATH as the offline floor: if GIBS is unreachable the caps
         are still imagery rather than baseColor, which is the failure mode #R186 was fixing.

         And both now FOLLOW THE BASEMAP (setWorldBase, driven by js/world-base.js) — satellite view
         gets the imagery, map view gets the map's own baseColor back. */
      /* ══ (#R188) …AND A CAP THAT IS ONLY LIT IN SATELLITE VIEW IS STILL A BLACK CAP ═══════════════
         「Cesiumでは南極・北極付近が衛星画像のない真っ黒だから、どうにかして。」— reported a third time.

         Measured before changing anything, at the pole, on the built app:

             satellite basemap, 88°S, z3  →  mean channel 239.3 / 255, dark pixels 0 %
             MAP basemap,       88°S, z3  →  mean channel   0.56/ 255, dark pixels 99.4 %
             MAP basemap,       88°N, z3  →  mean channel  12.0 / 255, dark pixels 99.99 %

         So #R187's imagery works — and #R187 also tied it to the SATELLITE basemap, on the reasoning
         that a satellite picture peeking through a street map is a different map. The app opens in
         MAP view, which is where the caps are 0.56/255. The half that was fixed is not the half
         anybody looks at.

         The cure is not to un-tie it but to make the cap wear the map's clothes. Cesium's
         ImageryLayer carries the same colour controls the app's own basemap rasters already use
         (#R34 measured the Carto dark tiles and chose saturation/brightness/contrast for them), so
         the polar bands are now ALWAYS shown and simply switch treatment with the basemap:
         untouched under satellite, and desaturated + level-matched under the map, dark or light.
         What lands there is real 500-metre imagery of real ice in the map's own palette, instead of
         `baseColor`.

         ⚠ The bundled whole-globe picture is a different object and still follows the satellite view
         alone: it is ONE equirectangular tile, so at the cap it is the radial smear #R187 replaced,
         and it has no business under a street map. It stays the offline floor for satellite view. */
      this._worldBase=[];       /* everything that follows the satellite basemap */
      this._polarBase=[];       /* the two polar bands — always on, treatment follows the basemap */
      try{
        const rect=Cesium.Rectangle.fromDegrees(-180,-90,180,90);
        this._installImageryFloor();
        /* Hidden until told otherwise: js/world-base.js is the single authority on whether the
           satellite view is on, and app-body calls it once the map loads — which is always AFTER
           this constructor, because changing engine is a reload (js/engine-select.js).
           ⚠ Each provider reads this flag when it RESOLVES, not a value captured now: the tiled one
           is created synchronously but the bundled floor arrives from a promise, and setWorldBase()
           can easily land in between. */
        this._wantWorldBase=false;
        /* Keep the transparent global base underneath these partial-coverage
           layers, including the asynchronously loaded satellite floor. */
        const add=(prov,polar)=>{ try{ const L=new Cesium.ImageryLayer(prov,{});
          /* (#R188) a polar band is shown whatever the basemap is; only its treatment changes */
          L.show=polar?true:!!this._wantWorldBase;
          this._scene.imageryLayers.add(L,this._imageryFloor?1:0); (polar?this._polarBase:this._worldBase).push(L);
          this._scene.requestRender(); return L; }catch(e){ console.warn('[cesium] whole-globe imagery layer rejected',e); return null; } };
        /* ⚠ GIBS'S EPSG:4326 GRID IS NOT A QUADTREE, AND ASSUMING IT WAS DREW A BLACK CAP.
           Cesium's default GeographicTilingScheme doubles from 2 × 1, so it asked for 2/3/3 and got
           `TileOutOfRange` — measured against the live service, and confirmed from the service's own
           capabilities, which declare the 500 m matrices as
               L0 2×1   L1 3×2   L2 5×3   L3 10×5   L4 20×10   L5 40×20   L6 80×40   L7 160×80   L8 320×160
           The first three levels are ceil-rounded and their tiles are not even square (72°×60° at
           L2), so no doubling scheme can express them. From L3 ON it is exactly a doubling of 10 × 5
           square 36° tiles — so THAT is the pyramid, entered at its own level 0, with `customTags`
           adding the three GIBS levels back onto the path. Nothing here is a guess: every dimension
           comes from WMTSCapabilities.xml, and every level this asks for answered 200. */
        /* ⚠ AND IT IS SCOPED TO THE CAPS, WHICH ARE ITS ONLY JOB. Given the whole globe as its
           rectangle, this layer fetches tiles for wherever the camera is — including 3 km over the
           Alps with a flight simulator running, where every one of them is hidden behind the app's
           own satellite imagery and none of them is why the layer exists. Measured: on a CI runner
           with no GPU that extra traffic was enough to make tests/r184-cesium-fs fail three times
           out of three (「the aircraft flies and the camera is at the aircraft」) while main was
           green. Web Mercator ends at ±85.0511°, so the two bands beyond it are exactly the ground
           no other source can cover, and Cesium only requests tiles that intersect a layer's
           rectangle — so away from the poles this now costs nothing at all. */
        /* ══ (#R189) …AND A CAP WHOSE IMAGERY IS A LIVE URL IS BLACK WHEREVER THAT URL IS NOT. ═════
           Fourth report. #R188's bands and treatment measure correct on this machine — but the bands
           are a NETWORK dependency with no failure path: if gibs.earthdata.nasa.gov cannot be
           reached (offline, DNS, a corporate proxy, an Earthdata outage), the band layers render
           nothing, and in MAP view the bundled floor underneath is hidden (`show=_wantWorldBase`),
           so what shows is `baseColor` — the original black, on someone else's network. The floor
           was kept satellite-only because one equirectangular row smeared over a cap is worse than
           a proper tile (#R187) — but it is NOT worse than black. So the bands' errorEvent now arms
           a fallback: the moment a polar tile actually fails, the bundled floor is shown in map
           view too, wearing the same map treatment as the bands. While GIBS answers, nothing
           changes — the fallback only exists where the report exists. */
        this._polarFallback=false;
        if(Cesium.UrlTemplateImageryProvider&&Cesium.GeographicTilingScheme){
          const MERC_EDGE=85.0511287798066;
          [[MERC_EDGE,90],[-90,-MERC_EDGE]].forEach(([s,n])=>{
            const band=new Cesium.UrlTemplateImageryProvider({
              url:'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/BlueMarble_ShadedRelief_Bathymetry/default/500m/{gibsZ}/{y}/{x}.jpeg',
              customTags:{ gibsZ:(prov,x,y,level)=>level+3 },
              tilingScheme:new Cesium.GeographicTilingScheme({numberOfLevelZeroTilesX:10,numberOfLevelZeroTilesY:5}),
              tileWidth:512, tileHeight:512, minimumLevel:0, maximumLevel:5,
              rectangle:Cesium.Rectangle.fromDegrees(-180,s,180,n),
              credit:'NASA EOSDIS GIBS — Blue Marble (shaded relief + bathymetry)'
            });
            try{ if(band.errorEvent&&band.errorEvent.addEventListener)
              band.errorEvent.addEventListener(()=>{ if(!this._polarFallback){ this._polarFallback=true; this._polarTreatment(); } }); }catch(_){}
            add(band,true);
          });
        } else { this._polarFallback=true; }   /* no band at all (trimmed build) → the floor is all there is */
        /* (#R190) the COLOUR-MATCHED picture, not the file: js/world-base.js maps the bundled Blue
           Marble onto the Esri World Imagery tone the satellite tiles actually have, so this floor no
           longer changes colour the moment the tiles land. `bitmapUrl()` is a promise for a blob of
           that canvas and falls back to the plain file if the export is refused. */
        const _wb=window.IntMapWorldBase;
        const worldUrlP=(_wb&&_wb.bitmapUrl)?_wb.bitmapUrl()
          :Promise.resolve((_wb&&_wb.url&&_wb.url())||new URL('data/world-basemap.jpg',document.baseURI).toString());
        worldUrlP.then(worldUrl=>{
          if(Cesium.SingleTileImageryProvider&&Cesium.SingleTileImageryProvider.fromUrl){
            Cesium.SingleTileImageryProvider.fromUrl(worldUrl,{rectangle:rect,tileWidth:2048,tileHeight:1024})
              .then(add).catch(e=>console.warn('[cesium] bundled whole-globe floor unavailable',e));
          } else if(Cesium.SingleTileImageryProvider){
            add(new Cesium.SingleTileImageryProvider({url:worldUrl,rectangle:rect}));
          }
        }).catch(e=>console.warn('[cesium] bundled whole-globe floor unavailable',e));
        /* (#R188) the map's palette is a theme decision, and the theme changes without the basemap
           changing — so re-run the treatment on the same signal js/space-sky.js watches. */
        this._polarTreatment();
        try{ new MutationObserver(()=>this._polarTreatment())
               .observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']}); }catch(_){}
      }catch(e){ console.warn('[cesium] whole-globe base imagery',e); }
      /* ══ (#R186) THE SKY FOLLOWS THE APP'S CLOCK, NOT ITS OWN ══════════════════════════════════
         The star box, the Sun and the Moon are all read from `widget.clock.currentTime`, and a bare
         Cesium clock free-runs on the system clock. That is right while the app is live — and wrong
         the moment the time machine moves, which is the whole reason IntMap has ONE master clock
         (window.IntMapTime, #R94). So the widget's clock is pushed from it: pinned when the user is
         viewing another moment, free-running when they are back at now.
         ⚠ requestRenderMode is on, so nothing redraws unless something asks. A sky that is correct
         and never repainted is a sky frozen at boot, which would look exactly like the bug this
         replaces — hence the slow heartbeat. 30 s is a quarter of a degree of sidereal rotation. */
      try{
        const syncClock=()=>{ try{
          const T=IntMapTime; const c=this._widget&&this._widget.clock; if(!c) return;
          let ms=null, live=true;
          /* ⚠ (#R200) `T.now` is not on window.IntMapTime (see js/theme-sky.js), so `ms` stayed null
             and the `if(ms==null) return;` below made this heartbeat a no-op: Cesium's clock — and
             therefore its real solar lighting — never followed the master clock at all. */
          if(T&&T.when){ const d=T.when(); const v=(d instanceof Date)?d.getTime():+d; if(isFinite(v)) ms=v; }
          try{ if(T&&T.isLive) live=!!T.isLive(); }catch(_){}
          if(ms==null) return;
          c.shouldAnimate=live;
          if(!live||Math.abs(Cesium.JulianDate.toDate(c.currentTime).getTime()-ms)>1000)
            c.currentTime=Cesium.JulianDate.fromDate(new Date(ms));
          this._scene.requestRender();
        }catch(_){} };
        syncClock();
        try{ if(IntMapTime&&IntMapTime.on) this._timeOff=IntMapTime.on(syncClock); }catch(_){}
        /* ⚠ (#R408) the `!document.hidden` test moved INTO the wheel, which applies the same one: it guarded this timer
           and nothing else (syncClock's other two callers — the line above and IntMapTime — are unconditional). */
        this._skyTick=everyTick('cesium-engine:sky-clock:'+this._vid,30000,syncClock);
      }catch(_){}
      this._globe.showGroundAtmosphere=true;
      this._globe.depthTestAgainstTerrain=false;    /* markers must not sink into a hill */
      this._globe.enableLighting=false;
      scene.highDynamicRange=false;
      /* ══ (#R189) THE CACHE WAS THE DEFAULT, AND THE DEFAULT IS A HUNDRED TILES ═══════════════════
         `tileCacheSize` was never set, so it sat at Cesium's default 100 — about one screenful.
         Panning away and back re-downloaded (or at best re-decoded) everything, which is exactly
         where #R185 measured the cost living: in the frames where the camera MOVES. 512 desktop /
         256 mobile is a 5× working set at a bounded memory cost.
         ⚠ `preloadSiblings` was tried here and WITHDRAWN the same round: it keeps
         `globe.tilesLoaded` churning (every loaded tile queues eight more), and both the app's own
         settle logic and tests/r180-cesium wait on that flag — measured on CI as r180 ⑥ and
         r184-fs ② timing out three retries straight, on runners where R188 was green. A knob that
         changes the meaning of "the globe is quiet" is not a performance setting.
         (#R190) 512 → 768 on desktop (256 → 320 on phones). Same knob, same argument, one more step:
         the working set that a tilt-and-pan back over a city touches is bigger than one screenful of
         terrain meshes plus their imagery, and this is the only cache between it and the network. It
         changes no flag anyone waits on — which is precisely the property `preloadSiblings` lacked. */
      try{ const _mob=/Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
        this._globe.tileCacheSize=_mob?320:768; }catch(_){}
      /* ══ (#R184) FXAA IS NOT A SECOND OPINION ON TOP OF MSAA — IT IS A BLUR ═══════════
         This used to run FXAA AND MSAA together, on the reasoning that MSAA smooths
         geometry edges while FXAA also smooths the textured interior. Measured on one
         frozen 3-D satellite scene over the Alps, A/B in the same tab, the second half of
         that sentence is the problem: FXAA works on the RESOLVED image and cannot tell an
         aliased edge from real detail, so what it smooths in the interior is the satellite
         imagery. Mean |Laplacian| of the rendered pixels — a sharpness measure — over two
         independent runs:

             MSAA 4 + FXAA (as shipped)   332-336 ms   sharpness 5.06
             MSAA 4, FXAA off             315-320 ms   sharpness 7.25   ← faster AND sharper
             MSAA 1, FXAA on              230-234 ms   sharpness 5.06

         FXAA costs ~17-20 ms and removes 30 % of the image detail. There is no trade here
         to weigh: switching it off improves BOTH axes, which is the one thing the standing
         brief 「どちらか一方犠牲はNG」 asks for.
         It stays ON in the one case where it is the only anti-aliasing there is — a context
         that gave us no multisampling — because then it is smoothing edges that would
         otherwise be raw stair-steps, and that is what it is good at. */
      try{ const fx=scene.postProcessStages&&scene.postProcessStages.fxaa;
        if(fx) fx.enabled=(o.antialias!==false)&&!(scene.msaaSamples>1); }catch(_){}
      scene.screenSpaceCameraController.enableCollisionDetection=false;
      this._applyFov();

      /* the app's own DataSource collection, one per style layer */
      this._dsColl=new Cesium.DataSourceCollection();
      this._dsDisplay=new Cesium.DataSourceDisplay({ scene, dataSourceCollection:this._dsColl });
      const tick=()=>{ try{ this._dsDisplay.update(Cesium.JulianDate.now()); }catch(_){} };
      scene.preRender.addEventListener(tick);
      /* ══ (#R185) THE FRAME COUNTER THE CAMERA READBACK IS CACHED AGAINST ══════════════════
         `_centreCarto` intersects a ray with the TESSELLATED globe, and that mesh can only
         change inside scene.render() — so its answer is constant between two frames, and every
         extra call in the same frame is the same pick paid again. setCamera alone asks for it
         five times (centre, zoom, bearing, pitch, then _afterMove's zoom); measured, one
         readback of all four cost 7.7 ms with terrain attached. Counting frames is what makes
         "the same question, in the same frame" answerable without changing any answer. */
      this._frameNo=0; this._poseCache=null;
      scene.postRender.addEventListener(()=>{ this._frameNo++; });

      this._wireEvents();
      /* ══ (#R182) THE GESTURES ARE MAPLIBRE'S, NOT CESIUM'S ═══════════════════════
         Cesium's own ScreenSpaceCameraController is a different navigation model
         (left-drag spins the globe about its centre, right-drag zooms, middle-drag
         tilts) and six of the eight gestures the contract names had no binding at
         all here. js/cesium-input.js switches that controller off and drives this
         view's setCamera from MapLibre's own handler arithmetic instead. It is a
         separate file because it is a transcription of another library's behaviour
         and has to be readable as one. */
      this._input=(window.IntMapCesiumInput&&window.IntMapCesiumInput.attach)
        ? window.IntMapCesiumInput.attach(this,Cesium) : null;
      if(o.center) this.setCamera({ center:o.center, zoom:(o.zoom==null?1.7:o.zoom), bearing:o.bearing||0, pitch:o.pitch||0 });
      if(o.style) this.setStyle(o.style);
      /* 'load' once the first frame with the initial style is on screen — the same
         moment MapLibre means by it, and what app-body waits for. */
      const first=()=>{ scene.postRender.removeEventListener(first);
        this._loaded=true; this.fire('load',{}); this.fire('styledata',{}); this.fire('idle',{}); };
      scene.postRender.addEventListener(first);
      this._widget.resize(); scene.requestRender();
    }

    /* ── geometry ──────────────────────────────────────────────────────────── */
    _canvasH(){ const c=this._widget.canvas; return (c&&(c.clientHeight||c.height))||600; }
    _canvasW(){ const c=this._widget.canvas; return (c&&(c.clientWidth||c.width))||800; }
    _applyFov(){
      try{
        const f=this._camera.frustum; if(!f||f.fov===undefined) return;
        const w=this._canvasW(), h=this._canvasH(), aspect=(h>0?w/h:1);
        /* Cesium reads `fov` as HORIZONTAL when width > height */
        f.fov=(w>h)?2*Math.atan(Math.tan(ML_FOVY/2)*aspect):ML_FOVY;
      }catch(_){}
    }
    _c2cPx(){ return 0.5/Math.tan(ML_FOVY/2)*this._canvasH(); }
    rangeFor(lat,zoom){
      const circ=2*Math.PI*R_EARTH*Math.cos(Math.max(-89.9,Math.min(89.9,lat))*D2R);
      const world=TILE*Math.pow(2,zoom);
      return (circ/world)*this._c2cPx();
    }
    zoomFor(lat,range){
      const circ=2*Math.PI*R_EARTH*Math.cos(Math.max(-89.9,Math.min(89.9,lat))*D2R);
      if(!(range>0)||!(circ>0)) return this._minZoom;
      return Math.log2(circ*this._c2cPx()/(TILE*range));
    }

    /* the ground point the camera is looking at — the thing MapLibre calls the
       centre. Picked off the globe when there is one under the crosshair, and
       otherwise the point directly beneath the eye, which is what a camera
       looking at the sky is honestly centred on. */
    /* ══ (#R185) THE SAME PICK, ASKED FIVE TIMES A FRAME ══════════════════════════════════════
       True while nothing has moved and no frame has been drawn: the ray, the mesh it meets and
       therefore the answer are all unchanged. So hold the pose the last answer was computed for
       — position, direction and up, exactly the three vectors `_readPose` calls the camera — and
       the frame it was computed in, and return the same Cartographic when all four still hold.
       This changes no answer: the tessellation the ray hits is only rewritten inside
       scene.render(), and every code path that moves the camera moves one of those vectors. */
    _poseUnchanged(){
      const m=this._poseCache; if(!m||m.frame!==this._frameNo) return false;
      const c=this._camera, p=c.positionWC, d=c.directionWC, u=c.upWC;
      return m.px===p.x&&m.py===p.y&&m.pz===p.z&&m.dx===d.x&&m.dy===d.y&&m.dz===d.z
          &&m.ux===u.x&&m.uy===u.y&&m.uz===u.z;
    }
    _rememberPose(carto,hpr){
      const c=this._camera, p=c.positionWC, d=c.directionWC, u=c.upWC;
      this._poseCache={ frame:this._frameNo, px:p.x,py:p.y,pz:p.z, dx:d.x,dy:d.y,dz:d.z,
                        ux:u.x,uy:u.y,uz:u.z, carto:carto||null, hpr:(hpr===undefined?undefined:hpr) };
    }
    _centreCarto(){
      if(this._poseUnchanged()&&this._poseCache.carto) return this._poseCache.carto;
      const out=this._centreCartoRaw();
      if(this._poseUnchanged()) this._poseCache.carto=out; else this._rememberPose(out);
      return out;
    }
    _centreCartoRaw(){
      try{
        const scene=this._scene;
        const px=new Cesium.Cartesian2(this._canvasW()/2,this._canvasH()/2);
        /* WITH NO TERRAIN, ASK THE ELLIPSOID, NOT THE MESH. `globe.pick` intersects the
           TESSELLATED surface, and a low-zoom tile approximates the curve with a handful of
           flat triangles — so the ray meets the chord, which is inside the true surface, and
           the distance comes back slightly long. Measured at the app's startup view: the zoom
           read 1.6991 for a camera placed at exactly 1.7. Tiny, but it is the number every
           other derived quantity is built on, and pickEllipsoid is both exact and cheaper.
           When terrain IS attached the mesh is the ground, and then the mesh is the right
           answer — a camera over Mt Fuji is looking at the mountain, not at the ellipsoid
           3.7 km below it. */
        let p=null;
        if(!this._terrainSpec) p=this._camera.pickEllipsoid(px,scene.globe.ellipsoid);
        if(!p){ const ray=this._camera.getPickRay(px); p=ray?scene.globe.pick(ray,scene):null; }
        if(!p) p=this._camera.pickEllipsoid(px,scene.globe.ellipsoid);
        if(p) return Cesium.Cartographic.fromCartesian(p);
      }catch(_){}
      try{ const c=this._camera.positionCartographic; return new Cesium.Cartographic(c.longitude,c.latitude,0); }catch(_){}
      return new Cesium.Cartographic(0,0,0);
    }
    getCenter(){ const c=this._centreCarto();
      return { lng:Cesium.Math.toDegrees(c.longitude), lat:Cesium.Math.toDegrees(c.latitude) }; }
    /* ══ THE CAMERA, READ IN THE LOOK-AT POINT'S FRAME — NOT ITS OWN ══════════════════════
       `camera.heading` and `camera.pitch` are measured against the ellipsoid normal AT THE
       CAMERA, and the camera is not above the point it is looking at. MapLibre's pitch and
       bearing are properties of the (centre, eye) pair, so reading Cesium's own fields answers
       a slightly different question and the round trip does not close: measured on the first
       build, jumpTo({pitch:55, bearing:30}) at z9 read back 54.03° and 29.66°, and the error
       grows with the look distance — at low zoom it is tens of degrees.
       So invert the exact expression setCamera() uses. With the offset taken in the CENTRE's
       east-north-up frame, `Camera.lookAt(target, HeadingPitchRange)` puts the eye at
           E = −range·sin(pitch)·sin(heading)
           N = −range·sin(pitch)·cos(heading)
           U =  range·cos(pitch)
       which inverts in closed form, gives MapLibre's 0–180° convention directly (pitch 0 =
       overhead, 90 = horizon, 180 = under the centre looking up), and is exact by construction
       — the same transcription, read backwards, which is #R177's rule about having ONE copy of
       the geometry rather than two that agree with each other and not with the renderer. */
    /* ══ (#R181) WHERE THE OFFSET STOPS BEING A DIRECTION AND BECOMES RESIDUE ══════════════
       At pitch 0 the horizontal part of the offset is zero by definition, so `atan2` is being
       asked to name the direction of a quantity that is not there. The guard for that was
       `range*1e-9` — and measured, `horiz` at pitch 0 is never anywhere near that small:

           z1.7  range 2.35e7 m   horiz 1.98      m      guard 2.4e−2   NOT caught
           z2.5  range 1.35e7 m   horiz 5.3e−1    m      guard 1.4e−2   NOT caught
           z4    range 4.78e6 m   horiz 2.6e−2    m      guard 4.8e−3   NOT caught
           z6    range 1.11e6 m   horiz 2.1e−3    m      guard 1.1e−3   NOT caught
           z9    range 1.49e5 m   horiz 3.5e−4    m      guard 1.5e−4   NOT caught
           z14   range 4.67e3 m   horiz 1.1e−5    m      guard 4.7e−6   NOT caught

       — so it never fired, at any zoom, and the bearing at pitch 0 was the direction of a
       residue: 67.34° at z9, 123.54° at z6, −177.63° at boot, for a camera pointing due north.
       Nothing LOOKED wrong, because a map at pitch 0 is drawn north-up whatever the heading;
       what was wrong was every reader of the number — the shared `#v=` URL, the compass,
       Atlas's answer to "which way is this facing".

       The residue is not floating-point noise. It scales with RANGE, because it is the
       resolution of the centre pick itself: `_centreCarto` intersects a ray with the ellipsoid,
       and the further away the eye is, the more ground a ray's own precision covers. Above,
       horiz/range is 8.4e−8 at worst and ~2e−9 at close range. Half a degree of tilt puts
       sin(0.5°) = 8.7e−3 of range there — FIVE orders of magnitude above it.
       `range*1e-5` sits in that gap with ~119× of margin over the largest residue measured and
       ~870× below the smallest tilt, and stays right at the closest range the zoom scale can
       reach (z22 ≈ 15 m, where it is 1.5e−4 m against ~6e−6 m of matrix noise). The original
       form was correct; only the constant was, by four orders of magnitude, not. */
    _enuNoise(range){
      const r=(isFinite(range)&&range>0)?range:1;
      return r*1e-5;
    }
    /* (#R185) …and the three readers of _hpr — getZoom, getBearing, getPitch — are three more
       copies of the same question. Same cache, same rule: pose plus frame. */
    _hpr(){
      if(this._poseUnchanged()&&this._poseCache.hpr!==undefined) return this._poseCache.hpr;
      const out=this._hprRaw();
      if(this._poseUnchanged()) this._poseCache.hpr=out; else this._rememberPose(null,out);
      return out;
    }
    /* ══ THE EYE, IN THE SCENE MODE THE CAMERA IS IN ════════════════════════════════════════
       Everything below was written against SCENE3D, where `positionWC` is an ECEF point and the east-north-up
       frame at the look-at point turns it into the orbit (range, pitch, heading). The flat map is COLUMBUS_VIEW,
       where `positionWC` is the scene's own axes — (height, easting, northing) of the map projection — so that
       same inversion read the eye as a point in space and answered nonsense. MEASURED on the built app:
       jumpTo({center:[30,50], zoom:5, bearing:90, pitch:40}) left Cesium's own camera at heading 90°, pitch −50°
       (= orbit pitch 40°), and getCamera() reported bearing −146°, pitch 106° (an upside-down map), zoom 4.59.
       The offset lookAt() puts the eye at is, in a plane scene, simply the plane vector from the look-at point to
       the eye, so that is what is read back — one question asked in the frame the scene is actually in. */
    _isPlane(){ try{ return this._scene.mode!==Cesium.SceneMode.SCENE3D; }catch(_){ return false; } }
    _eyeOffsetEnu(c,target,inv){
      if(this._isPlane()){
        const pr=this._scene.mapProjection.project(new Cesium.Cartographic(c.longitude,c.latitude,c.height||0));
        const p=this._camera.position;
        return new Cesium.Cartesian3(p.x-pr.x,p.y-pr.y,p.z-pr.z);
      }
      return Cesium.Matrix4.multiplyByPoint(inv,this._camera.positionWC,new Cesium.Cartesian3());
    }
    /* the eye as an ECEF point whatever the scene mode (`positionCartographic` is mode-aware, `positionWC` is not) */
    _eyeEcef(){
      if(!this._isPlane()) return Cesium.Cartesian3.clone(this._camera.positionWC,new Cesium.Cartesian3());
      const c=this._camera.positionCartographic;
      return Cesium.Cartesian3.fromRadians(c.longitude,c.latitude,c.height);
    }
    _hprRaw(){
      try{
        const c=this._centreCarto();
        const target=Cesium.Cartesian3.fromRadians(c.longitude,c.latitude,c.height||0);
        const enu=Cesium.Transforms.eastNorthUpToFixedFrame(target);
        const inv=Cesium.Matrix4.inverseTransformation(enu,new Cesium.Matrix4());
        const off=this._eyeOffsetEnu(c,target,inv);
        const range=Math.hypot(off.x,off.y,off.z);
        if(!(range>0)) return null;
        const pitch=Math.acos(Math.max(-1,Math.min(1,off.z/range)))/D2R;
        /* at pitch 0 or 180 the horizontal offset vanishes and the bearing is undefined —
           keep the renderer's own answer there rather than emitting a random direction */
        const horiz=Math.hypot(off.x,off.y);
        const heading=(horiz>this._enuNoise(range))
          ? Math.atan2(-off.x,-off.y)/D2R
          : Cesium.Math.toDegrees(this._camera.heading);
        return { lat:Cesium.Math.toDegrees(c.latitude), lng:Cesium.Math.toDegrees(c.longitude),
                 range, pitch, heading:((heading%360)+360)%360 };
      }catch(_){ return null; }
    }
    /* THE ZOOM FLOOR AT A LATITUDE — MapLibre 6's globe clamps to `minZoom + getZoomAdjustment(0, lat)`
       (vertical_perspective_transform.ts), i.e. + log2(cos lat) with the latitude constrained to Web
       Mercator's edge: a zoom number is a Mercator scale, and the same apparent globe is a smaller number
       nearer a pole. This engine clamped to the bare minZoom everywhere, so at 80°N MapLibre let a reader
       zoom out ~2.5 levels further than Cesium did on the same view. Every clamp reads this one function. */
    minZoomAt(lat){
      let globe=true; try{ globe=this._scene.mode===Cesium.SceneMode.SCENE3D; }catch(_){}
      if(!globe||!isFinite(lat)) return this._minZoom;
      const EDGE=85.0511287798066, L=Math.max(-EDGE,Math.min(EDGE,lat));
      return this._minZoom+Math.log2(Math.cos(L*Math.PI/180));
    }
    getZoom(){
      const h=this._hpr(); if(!h) return this._minZoom;
      const z=this.zoomFor(h.lat,h.range);
      return isFinite(z)?Math.max(this._minZoom-2,Math.min(this._maxZoom+1,z)):this._minZoom;
    }
    getBearing(){ const h=this._hpr(); if(!h) return 0;
      return h.heading>180?h.heading-360:h.heading; }
    getPitch(){ const h=this._hpr(); return h?h.pitch:0; }
    getRoll(){ try{ return Cesium.Math.toDegrees(this._camera.roll); }catch(_){ return 0; } }

    /* (#R182) `opts.silent` — a GESTURE frame, not a camera command. A drag is one
       movestart…moveend however many frames it takes, so js/cesium-input.js drives
       that lifecycle itself and asks setCamera not to announce each frame as a
       complete move; 19 subscribers of `moveend` do real work (layer reconcile,
       news refresh, the shared #v= URL) and none of them should run 60 times a
       second. Everything else about the call is unchanged, `_afterMove` included. */
    setCamera(cam,animate,opts){
      /* (#R182) A PROGRAMMATIC CAMERA COMMAND ENDS A GESTURE'S GLIDE. MapLibre's
         jumpTo/easeTo/flyTo all begin with `stop()`, which cancels handler inertia —
         without it a fling that is still gliding keeps writing the camera on top of
         wherever the caller just asked to go, and the caller silently loses. */
      if(!(opts&&opts.silent)&&this._input) try{ this._input.cancel(); }catch(_){}
      const now={ center:this.getCenter(), zoom:this.getZoom(), bearing:this.getBearing(), pitch:this.getPitch() };
      const c=cam.center!=null?normLngLat(cam.center):now.center;
      let zoom=(cam.zoom==null?now.zoom:cam.zoom);
      zoom=Math.max(this.minZoomAt(c.lat),Math.min(this._maxZoom,zoom));
      let pitch=(cam.pitch==null?now.pitch:cam.pitch);
      pitch=Math.max(this._minPitch,Math.min(this._maxPitch,pitch));
      const bearing=(cam.bearing==null?now.bearing:cam.bearing);
      /* ══ (#R182) `around` — THE POINT THE ZOOM IS ANCHORED TO ═══════════════════════════
         MapLibre's easeTo takes it and holds that location at the pixel it already occupies.
         This adapter used to drop it on the floor (`camOf` never listed it), and two call
         sites pass it: the app's own double-click/double-tap zoom and its custom pinch —
         both of which exist precisely to zoom TOWARD THE CURSOR (#R20:「カーソル地点へと
         ズームされるというUXがなくなってしまった」). Without it they zoomed to the centre.
         The pixel is read BEFORE anything moves, and the centre is then solved so the same
         ground point lands back on it. */
      const around=(cam.around!=null)?normLngLat(cam.around):null;
      let aroundPx=null;
      if(around){ const p=this.project(around);
        if(p&&p.x>=0&&p.y>=0&&isFinite(p.x)&&isFinite(p.y)) aroundPx=p; }
      /* the look-at point sits ON the terrain when there is terrain, so a tilted
         close-up over a mountain frames the mountain and not the ellipsoid under it.
         WITH NO TERRAIN THE HEIGHT IS ZERO BY DEFINITION and must not be asked for:
         globe.getHeight reads the TESSELLATED surface, and with the ellipsoid provider a
         coarse tile approximates the curve with a handful of flat triangles whose chord
         sags kilometres inside it — measured, a z9 jumpTo to Tokyo landed 9,377 m out
         because the target had been placed on that sag. The same mistake as reading the
         centre off the mesh (see _centreCarto): a tessellation approximates the surface,
         it is not the surface. */
      const at={ lng:c.lng, lat:c.lat };
      const build=()=>{
        let h=0;
        if(this._terrainSpec){ try{ const cc=Cesium.Cartographic.fromDegrees(at.lng,at.lat);
          const g=this._globe.getHeight(cc); if(isFinite(g)) h=g; }catch(_){} }
        const range=Math.max(1,this.rangeFor(at.lat,zoom));
        return { h, range, target:Cesium.Cartesian3.fromDegrees(at.lng,at.lat,h),
                 hpr:new Cesium.HeadingPitchRange(Cesium.Math.toRadians(bearing),
                                                  Cesium.Math.toRadians(pitch-90),range) };
      };
      let S=build();
      /* aim, and — when an anchor was given — nudge the centre until the anchor is back
         under its own pixel. The map's response to a centre shift is the identity to first
         order, so this contracts in two or three passes. */
      const solve=()=>{
        this._aimAt(S.target,S.hpr,bearing,pitch,S.range,cam.roll);
        if(!aroundPx) return;
        for(let i=0;i<4;i++){
          const cur=this._pickLngLat(aroundPx);
          if(!cur) break;
          const dLng=wrapLng(around.lng-cur.lng), dLat=around.lat-cur.lat;
          if(Math.abs(dLng)<1e-9&&Math.abs(dLat)<1e-9) break;
          at.lng=wrapLng(at.lng+dLng);
          at.lat=Math.max(-89.9,Math.min(89.9,at.lat+dLat));
          S=build();
          this._aimAt(S.target,S.hpr,bearing,pitch,S.range,cam.roll);
        }
      };
      const fire=()=>{ this._afterMove(); };
      if(!(opts&&opts.silent)) this._planeTweenTok=(this._planeTweenTok||0)+1;   /* a newer command ends a running flat-map ease */
      if(animate&&animate.duration>0&&this._isPlane()){
        /* ══ THE FLAT MAP'S EASE IS OURS, NOT `flyTo`'s ═══════════════════════════════════════
           `Camera.flyTo` reads its destination in the world frame of a 3D scene. In COLUMBUS_VIEW the same
           (ECEF) destination lands somewhere else: measured, easeTo({center:[139.7,35.7], zoom:8, bearing:-30,
           pitch:20}) from (−70,−20) arrived at (110,−9) with the old bearing — the opposite side of the world.
           The instant solve is exact in this scene (jumpTo reads back to 1e-9), so the ease is that solve
           stepped through time: centre by the short way round, bearing by the short way, zoom and pitch
           linear, the same cubic in-out the globe's flight uses. */
        const tok=this._planeTweenTok, t0=performance.now(), dur=Math.max(100,animate.duration);
        const from=now, dLng=wrapLng(c.lng-from.center.lng), dLat=c.lat-from.center.lat;
        let dB=(((bearing-from.bearing)%360)+540)%360-180;
        const e=(t)=>t<0.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
        this.fire('movestart',{}); this.fire('zoomstart',{});
        const step=()=>{
          if(tok!==this._planeTweenTok){ this.fire('moveend',{}); this.fire('zoomend',{}); return; }
          const k=Math.min(1,(performance.now()-t0)/dur), f=e(k);
          if(k>=1){
            this._planeTweenTok++;
            this.setCamera({ center:{lng:c.lng,lat:c.lat}, zoom, bearing, pitch },null);
            this.fire('zoomend',{}); return;
          }
          this.setCamera({ center:{ lng:wrapLng(from.center.lng+dLng*f), lat:from.center.lat+dLat*f },
                           zoom:from.zoom+(zoom-from.zoom)*f, bearing:from.bearing+dB*f,
                           pitch:from.pitch+(pitch-from.pitch)*f },null,{silent:true});
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        return;
      }
      if(animate&&animate.duration>0){
        /* ══ (#R182) "SAME ARITHMETIC, TWO CALLERS" WAS THE INTENTION, NOT THE CODE ═══════
           This branch used to hand `flyTo` the ORBIT angles — `orientation:{heading, pitch}`
           straight out of the HeadingPitchRange — and those are not the angles Cesium means
           by that field. Cesium's orientation is the camera's own attitude in the local frame
           AT THE DESTINATION; the orbit pitch is the angle subtended at the TARGET. They
           coincide only when the two are the same point, i.e. never. Measured, asking for
           centre 12,25 z4 by easeTo and reading back what arrived:

               asked                 jumpTo (exact)            easeTo (this branch)
               p0  b0                12.00,25.00 b0    p0      12.00,24.95 b−180 p0.1
               p0  b45               12.00,25.00 b45   p0      12.00,24.95 b−180 p0.1
               p30 b0                12.00,25.00 b0    p30     12.00,40.03 b0    p57.9
               p60 b0                12.00,25.00 b0    p60     12.00,−0.38 b0    p0.0

           — the centre 15° to 25° of latitude away, the pitch doubled or flattened, and at
           pitch 0 the bearing thrown away entirely (the #R181 defect, in the other path: an
           orbit that is vertical cannot carry a heading, and `flyTo` recovers the attitude
           the same way `lookAtTransform` does). MapLibre lands on the asked-for camera to the
           second decimal in all six cases. Every animated move in the app goes through here —
           search results, Atlas commands, the zoom buttons, fitBounds with a duration.

           So SOLVE the destination with the instant path, which is exact and already carries
           `_faceHeading`, read the camera it produced, put the camera back, and fly to that.
           Position and attitude both come from the one solve; `direction`/`up` is an
           orientation form `flyTo` accepts, and it cannot be misread because it is not an
           angular convention at all. */
        const keep=this._readPose();
        solve();
        const dest=this._readPose();
        this._writePose(keep);
        this.fire('movestart',{}); this.fire('zoomstart',{});
        this._camera.flyTo({ destination:dest.pos, orientation:this._poseOrientation(dest),
          duration:Math.max(0.1,animate.duration/1000),
          easingFunction:Cesium.EasingFunction.CUBIC_IN_OUT,
          /* …AND LAND ON THE SOLVE, NOT ON THE FLIGHT'S OWN LAST FRAME. `flyTo` converts
             direction/up back into heading/pitch/roll internally, which is degenerate when
             the camera looks straight down — measured, the one remaining case after the
             repair above was pitch 0, which arrived 0.1° off nadir and therefore with a
             bearing of 112.6° instead of the 45° asked for. The flight is an ANIMATION; the
             destination is defined by the instant solve, so re-assert it on arrival. */
          complete:()=>{ this._aimAt(S.target,S.hpr,bearing,pitch,S.range,cam.roll);
                         this._noteCommanded(zoom);
                         this._settle(at,zoom,pitch,bearing,S.h); fire();
                         this._scene.requestRender();
                         this.fire('moveend',{}); this.fire('zoomend',{}); },
          cancel:()=>{ fire(); this.fire('moveend',{}); } });
        return;
      }
      solve();
      /* (#R185) the zoom the styles will be evaluated at, and the camera position that makes
         that claim true — see _styleZoom */
      this._noteCommanded(zoom);
      this._settle(at,zoom,pitch,bearing,S.h);
      this._scene.requestRender();
      fire();
      if(!(opts&&opts.silent)){ this.fire('move',{}); this.fire('moveend',{}); }
    }

    /* (#R182) THE SOLVE ITSELF, once — put the eye on the orbit and aim it at the target.
       Three callers now: the instant path, the destination the animated path flies TO, and
       the re-assert when that flight arrives. Splitting it out is what makes "same
       arithmetic, two callers" a fact rather than a comment. */
    _aimAt(target,hpr,bearing,pitch,range,roll){
      this._camera.lookAt(target,hpr);
      this._camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      this._faceHeading(bearing,pitch,range);
      if(roll!=null&&isFinite(roll)){
        try{ this._camera.setView({ orientation:{ heading:this._camera.heading, pitch:this._camera.pitch,
                                                  roll:Cesium.Math.toRadians(roll) } }); }catch(_){}
      }
    }
    /* position + attitude as three world vectors — an orientation form that carries no
       angular convention, and therefore cannot be read back as a different question */
    _readPose(){
      /* a plane scene has no ECEF direction/up to hand back: its attitude is the camera's own heading/pitch/roll,
         which setView and flyTo read in the same plane scene (see _eyeOffsetEnu) */
      if(this._isPlane()){ const c=this._camera;
        return { pos:this._eyeEcef(), hpr:{ heading:c.heading, pitch:c.pitch, roll:c.roll } }; }
      return { pos:Cesium.Cartesian3.clone(this._camera.positionWC,new Cesium.Cartesian3()),
               dir:Cesium.Cartesian3.clone(this._camera.directionWC,new Cesium.Cartesian3()),
               up:Cesium.Cartesian3.clone(this._camera.upWC,new Cesium.Cartesian3()) };
    }
    _poseOrientation(p){ return p.hpr?{ heading:p.hpr.heading, pitch:p.hpr.pitch, roll:p.hpr.roll }:{ direction:p.dir, up:p.up }; }
    _writePose(p){
      try{ this._camera.setView({ destination:p.pos, orientation:this._poseOrientation(p) }); }catch(_){}
    }

    /* ══ (#R181) …AND THE ORBIT CANNOT CARRY THE HEADING WHEN IT IS VERTICAL ═══════════════
       The other half of the same defect, and the half that is not merely a readback. An
       orbit offset is a POSITION, and `Camera.lookAtTransform` recovers the attitude from it
       by `right = direction × UNIT_Z` — which is the zero vector when the camera is straight
       above the target, so Cesium substitutes UNIT_X and the eye ends up facing north no
       matter what heading was asked for (read `lookAtTransform`, and confirmed: at pitch 0
       the camera's own `heading` is 0 for every bearing passed in). Pitch 0 is the app's
       DEFAULT view, so on this engine the map simply could not be rotated.
       The repair has to add the heading WITHOUT disturbing anything else, and the obvious tool
       does not: `setView({orientation:{pitch:-90}})` aims down the geodetic normal at the
       CAMERA, and on an oblate ellipsoid that is not the line back to the target — measured, it
       slid the look-point 11 m south at z9, which reads as 0.004° of phantom tilt and takes the
       bearing with it. A twist about the view axis changes neither the position nor the
       direction; it only spins `up`, which at the poles of the orbit is the whole of the
       heading. So turn the camera until Cesium's OWN heading reads what was asked — a
       correction driven by a measurement rather than by a second transcription of the
       geometry — and let `_hpr`'s degenerate branch report that same number back.
       The sign is read from the geometry, not assumed: a twist about the view axis turns the
       heading one way when the eye looks DOWN the normal and the other way when it looks up it
       (pitch 180, #R179's LOOKING UP), and `direction · normal` says which.
       Applied only where the offset has stopped carrying the heading — the same predicate
       `_hpr` reads it back with, so the two cannot disagree. Everywhere else the existing path
       is exact (measured: bearing 25° round trips to 25.000° at pitch 30 and 60) and is
       left alone. */
    _faceHeading(bearing,pitch,range){
      if(!(range*Math.abs(Math.sin(pitch*D2R))<=this._enuNoise(range))) return false;
      try{
        const nrm=this._scene.globe.ellipsoid.geodeticSurfaceNormal(this._eyeEcef(),new Cesium.Cartesian3());
        const s=(Cesium.Cartesian3.dot(this._camera.direction,nrm)<0)?1:-1;
        const want=((bearing%360)+360)%360;
        const have=((Cesium.Math.toDegrees(this._camera.heading)%360)+360)%360;
        let d=want-have; while(d>180) d-=360; while(d<=-180) d+=360;
        if(Math.abs(d)>1e-9) this._camera.twistRight(s*Cesium.Math.toRadians(d));
        return true;
      }catch(_){ return false; }
    }

    /* ══ …AND THEN WAIT FOR THE GROUND TO ARRIVE ═══════════════════════════════════════════
       The look-at point sits ON the terrain, which is what makes a tilted close-up frame the
       mountain rather than the ellipsoid under it — and it means the camera depends on a tile
       that may not be here yet. Measured before this existed: a single jumpTo to Mt Fuji at
       z13 landed with the ground still at 0 m, and once the DEM arrived the view was 3.7 km
       out; jumping a second time after the tiles loaded was exact to the metre in every band
       (z1.7 → z14, pitch 0 → 70). A caller should not have to know that, so the engine
       re-asserts the camera it was ASKED for when the height under the target changes.
       Bounded and self-cancelling: at most a few attempts, only while nothing else has taken
       the camera (a user gesture or a newer setCamera bumps the token), and only when the
       height really moved — so a flat target settles on the first check and costs one compare.
       With no terrain attached there is nothing to wait for and this returns immediately. */
    _settle(centre,zoom,pitch,bearing,usedHeight){
      const tok=(this._settleTok=(this._settleTok||0)+1);
      if(!this._terrainSpec) return;
      /* the DEM refines in LEVELS, not in one step: at z13 over Mt Fuji the height under the
         target went 0 → coarse → 3,752 m over about four seconds, and a fixed short window
         stopped watching at the second step (measured 358 m out). So back off rather than
         poll, and keep going while the globe still has tiles in flight. */
      const WAIT=[300,400,550,750,1000,1300,1700,2200];
      let tries=0;
      /* where WE left the camera. If it has moved since, somebody else owns it now —
         a drag, a wheel, the flight simulator — and re-asserting would be the engine
         fighting the user, which is #R172's whole lesson about correcting a gesture. */
      let mine=Cesium.Cartesian3.clone(this._camera.positionWC,new Cesium.Cartesian3());
      const check=()=>{
        if(tok!==this._settleTok||tries>=WAIT.length) return;
        if(Cesium.Cartesian3.distance(mine,this._camera.positionWC)>1) return;
        let h=0; try{ const g=this._globe.getHeight(Cesium.Cartographic.fromDegrees(centre.lng,centre.lat));
          if(isFinite(g)) h=g; }catch(_){}
        const settled=Math.abs(h-usedHeight)<=1;
        /* done once the height has stopped moving AND nothing is still on its way in */
        let quiet=false; try{ quiet=!!this._globe.tilesLoaded; }catch(_){}
        if(settled&&quiet) return;
        if(!settled){
          usedHeight=h;
          const range=Math.max(1,this.rangeFor(centre.lat,zoom));
          const target=Cesium.Cartesian3.fromDegrees(centre.lng,centre.lat,h);
          this._camera.lookAt(target,new Cesium.HeadingPitchRange(
            Cesium.Math.toRadians(bearing),Cesium.Math.toRadians(pitch-90),range));
          this._camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
          this._faceHeading(bearing,pitch,range);   /* (#R181) re-asserting the camera re-asserts the HEADING too */
          Cesium.Cartesian3.clone(this._camera.positionWC,mine);
          this._noteCommanded(zoom);               /* (#R185) …and the camera is still ours, at the same zoom */
          this._scene.requestRender();
        }
        this._settleTimer=setTimeout(check,WAIT[tries++]);
      };
      clearTimeout(this._settleTimer); this._settleTimer=setTimeout(check,WAIT[tries++]);
    }

    /* ── the style ─────────────────────────────────────────────────────────── */
    setStyle(style){
      try{
        const s=style||{};
        for(const [id,spec] of Object.entries(s.sources||{})) this.addSource(id,spec);
        for(const def of (s.layers||[])) this.addLayer(def);
        this._styleParsed=true;
        this.fire('styledata',{});
      }catch(e){ this.fire('error',{error:e}); }
    }
    getStyle(){
      const sources={}; this._sources.forEach((v,k)=>{ sources[k]=v.spec; });
      return { version:8, sources, layers:this._layers.map(l=>l.def) };
    }

    /* ── sources ───────────────────────────────────────────────────────────── */
    hasSource(id){ return this._sources.has(id); }
    addSource(id,spec){
      if(!id||this._sources.has(id)) return;
      const rec={ id, spec:spec||{}, type:(spec&&spec.type)||'geojson', data:null, vt:null, imagery:null };
      if(rec.type==='geojson'){
        rec.data=normaliseFC(spec&&spec.data);
        if(typeof (spec&&spec.data)==='string') this._fetchGeoJSON(rec,spec.data);
      } else if(rec.type==='vector'){
        rec.vt=VT().makeSource(id,spec,()=>{ this._markSourceDirty(id); });
      } else if(rec.type==='raster-dem'){
        this._dem.configure(spec);
      }
      this._sources.set(id,rec);
      this._fireSourceData(id);
    }
    _fetchGeoJSON(rec,url){
      /* idle: the clock bounds the longest silence, not the length of a source of any size; a refusal throws into the same catch */
      jsonWithin(url,clockFor(url),{mode:'cors',credentials:'omit'},{idle:true}).then(j=>{
        if(!j) return; rec.data=normaliseFC(j); this._markSourceDirty(rec.id);
      }).catch(()=>{});
    }
    setSourceData(id,data){
      const rec=this._sources.get(id); if(!rec) return;
      if(typeof data==='string'){ this._fetchGeoJSON(rec,data); return; }
      rec.data=normaliseFC(data);
      this._markSourceDirty(id);
      this._fireSourceData(id);
    }
    sourceData(id){ const r=this._sources.get(id); return r?r.data:null; }
    removeSource(id){
      const rec=this._sources.get(id); if(!rec) return;
      if(rec.vt) rec.vt.destroy();
      this._sources.delete(id);
    }
    setSourceTiles(id,tiles){
      const rec=this._sources.get(id); if(!rec) return false;
      rec.spec=Object.assign({},rec.spec,{tiles:tiles.slice()});
      /* a raster source's tiles changed → its imagery layers must be rebuilt */
      this._layers.filter(l=>l.def.source===id).forEach(l=>this._rebuildLayer(l));
      return true;
    }
    updateImageSource(id,o){
      const rec=this._sources.get(id); if(!rec||rec.type!=='image') return false;
      rec.spec=Object.assign({},rec.spec,o||{});
      this._layers.filter(l=>l.def.source===id).forEach(l=>this._rebuildLayer(l));
      return true;
    }
    /* ══ (#R193) THE ANIMATED QUAD, AND WHY IT TAKES TWO CANVASES HERE ═══════════════════════════
       The contract (js/geo-engine.js) is "here is a draw callback; upload what it paints, whenever I
       say the pixels moved". MapLibre satisfies it with one canvas and a `canvas` source.

       Cesium cannot, and the reason is worth writing down because it looks like the code is being
       wasteful. A material's `image` uniform is compared BY IDENTITY: `Material` only rebuilds its
       texture when the value it is handed is not the value it already has. Hand back the same canvas
       element with new pixels in it and nothing happens — the globe keeps showing the first frame it
       ever saw, forever, with no error anywhere. So the adapter keeps TWO canvases and alternates:
       paint into the one that is not currently on screen, then hand that one over, and the identity
       really has changed. The extra canvas costs one allocation for the life of the layer; painting
       happens once per touch either way.

       It is an ENTITY rectangle rather than an imagery layer for the same class of reason: Cesium's
       imagery is tiled and cached, so a provider would have to invalidate and re-request every tile
       per frame. A rectangle with an ImageMaterialProperty is one quad and one texture. */
    /* (#R195) …and here the answer is the trivial one, which is exactly why it has to be asked.
       A Cesium `rectangle` is GEOGRAPHIC: its texture runs linearly in latitude, so an
       equal-latitude-step field was always right on this engine and wrong on the default one. That
       asymmetry is why the bug survived — #R188's lesson, that fixing the side you are not looking
       at fixes nothing, run backwards. */
    imageRowLatitudes(coordinates,height){
      const H=Math.max(1,height|0);
      if(!coordinates||!coordinates.length) return null;
      let n=-90,s=90;
      for(let k=0;k<coordinates.length;k++){ const la=+coordinates[k][1];
        if(!isFinite(la)) continue; if(la>n) n=la; if(la<s) s=la; }
      if(!(n>s)) return null;
      const out=new Float64Array(H);
      for(let r=0;r<H;r++) out[r]=n+(s-n)*(r+0.5)/H;
      return out;
    }
    addDynamicImage(id,o,before){
      if(!o||typeof o.draw!=='function') return false;
      if(!Cesium) return false;
      try{
        this._dynImg=this._dynImg||new Map();
        this.removeDynamicImage(id);
        const W=Math.max(1,o.width|0), H=Math.max(1,o.height|0);
        const mk=()=>{ const c=document.createElement('canvas'); c.width=W; c.height=H; return c; };
        const rec={ id, draw:o.draw, cv:[mk(),mk()], at:0, W, H, opacity:(o.opacity==null?1:o.opacity) };
        const c=o.coordinates||[];
        const lngs=c.map(p=>p[0]), lats=c.map(p=>p[1]);
        rec.rect=Cesium.Rectangle.fromDegrees(Math.min.apply(null,lngs),Math.min.apply(null,lats),
                                              Math.max.apply(null,lngs),Math.max.apply(null,lats));
        try{ rec.draw(rec.cv[0].getContext('2d'),W,H); }catch(_){}
        rec.entity=this._dynEntities().add({
          rectangle:{ coordinates:rec.rect, height:0,
            material:new Cesium.ImageMaterialProperty({
              image:new Cesium.CallbackProperty(()=>rec.cv[rec.at],false),
              transparent:true,
              color:new Cesium.CallbackProperty(()=>Cesium.Color.WHITE.withAlpha(rec.opacity),false) }) }
        });
        this._dynImg.set(id,rec);
        this._scene.requestRender();
        return true;
      }catch(_){ return false; }
    }
    _dynEntities(){
      if(!this._dynDS){ this._dynDS=new Cesium.CustomDataSource('im-dyn'); this._dsColl.add(this._dynDS); }
      return this._dynDS.entities;
    }
    touchDynamicImage(id){
      const rec=this._dynImg&&this._dynImg.get(id); if(!rec) return false;
      const next=rec.at^1;
      try{ rec.draw(rec.cv[next].getContext('2d'),rec.W,rec.H); }catch(_){ return false; }
      rec.at=next;                    /* the CallbackProperty now returns a different object — see above */
      try{ this._scene.requestRender(); }catch(_){}
      return true;
    }
    setDynamicImageOpacity(id,v){ const rec=this._dynImg&&this._dynImg.get(id); if(!rec) return false;
      rec.opacity=Math.max(0,Math.min(1,+v)); try{ this._scene.requestRender(); }catch(_){} return true; }
    setDynamicImageCoords(id,coords){
      const rec=this._dynImg&&this._dynImg.get(id); if(!rec) return false;
      if(!Cesium) return false;
      try{ const lngs=coords.map(p=>p[0]), lats=coords.map(p=>p[1]);
        rec.rect=Cesium.Rectangle.fromDegrees(Math.min.apply(null,lngs),Math.min.apply(null,lats),
                                              Math.max.apply(null,lngs),Math.max.apply(null,lats));
        rec.entity.rectangle.coordinates=rec.rect; this._scene.requestRender(); return true; }catch(_){ return false; }
    }
    hasDynamicImage(id){ return !!(this._dynImg&&this._dynImg.get(id)); }
    removeDynamicImage(id){
      const rec=this._dynImg&&this._dynImg.get(id); if(!rec) return false;
      try{ this._dynEntities().remove(rec.entity); }catch(_){}
      this._dynImg.delete(id);
      try{ this._scene.requestRender(); }catch(_){}
      return true;
    }
    /* ══ (#R181) `sourcedata` HAS TO CARRY `isSourceLoaded`, OR THREE HANDLERS ARE DEAD ═══════
       The event fired — 12 times against MapLibre's 95 in the audit, which looked like a mere
       difference of frequency — but it carried only `{sourceId}`, and every subscriber in the app
       tests `e.isSourceLoaded`:
         app-body.js  the OFM place labels + label language, re-asserted when the tiles land
         app-body.js  the community-board reference overlays (admin1 / roads / rail)
         satellite.js the satellite cross-fade, which waits for the incoming raster and otherwise
                      falls through to a 1,900 ms timeout
       So none of them ran, and the last one degraded to always taking the timeout. "Loaded" means
       something different per source type, so each type answers for itself rather than one of them
       answering for all. */
    _sourceLoaded(rec){
      if(!rec) return false;
      try{
        if(rec.type==='geojson') return !!rec.data;
        if(rec.type==='vector') return !!rec.vt?.stats().loaded;
        /* raster / raster-dem / image are Cesium imagery, and Cesium tracks tiles for the whole
           globe rather than per layer — `tilesLoaded` is a superset, and a true statement about
           this layer whenever it holds */
        return !!this._globe.tilesLoaded;
      }catch(_){ return false; }
    }
    _fireSourceData(id){
      const rec=this._sources.get(id);
      this.fire('sourcedata',{ sourceId:id, isSourceLoaded:this._sourceLoaded(rec), dataType:'source' });
    }
    _markSourceDirty(id){
      this._layers.forEach(l=>{ if(l.def.source===id) this._dirty.add(l.def.id); });
      /* a vector tile landing is the one moment "this source is now loaded" can become true
         without anything else happening, and it is exactly what those handlers are waiting for */
      this._fireSourceData(id);
      this._schedule();
    }
    /* ══ (#R185) EVERY FEATURE THIS SOURCE HAS, ONCE ══════════════════════════════════════════
       A style layer selects a slice of its source with `source-layer`, so the assembly (which
       walks the whole tile cover) is a property of the SOURCE and the slicing is a property of
       the layer. They were fused, so ten OpenFreeMap layers over one tileset assembled the same
       ~10,000 features ten times and then scanned them ten times to pick their own. Pass a memo
       and both become once. Without a memo the behaviour is exactly what it was — `_buildLayer`
       and `queryRenderedFeatures` still call it one layer at a time. */
    _sourceFeatures(rec){
      if(!rec) return [];
      if(rec.type==='geojson') return (rec.data&&rec.data.features)||[];
      if(rec.type==='vector'&&rec.vt) return rec.vt.update(this.getBoundsLL(),this._styleZoom());
      return [];
    }
    _features(def,memo){
      const rec=this._sources.get(def.source);
      if(!rec) return [];
      let all;
      if(memo){
        all=memo.all.get(def.source);
        if(all===undefined){ all=this._sourceFeatures(rec); memo.all.set(def.source,all); }
      } else all=this._sourceFeatures(rec);
      const sl=def['source-layer'];
      if(!sl) return all;
      if(!memo) return all.filter(f=>f.sourceLayer===sl);
      let by=memo.byLayer.get(def.source);
      if(!by){
        by=new Map();
        for(const f of all){ const k=f.sourceLayer||''; let a=by.get(k); if(!a){ a=[]; by.set(k,a); } a.push(f); }
        memo.byLayer.set(def.source,by);
      }
      return by.get(sl)||[];
    }

    /* ── layers ────────────────────────────────────────────────────────────── */
    hasLayer(id){ return this._layerById.has(id); }
    getLayer(id){ const l=this._layerById.get(id); return l?Object.assign({},l.def):null; }
    addLayer(def,before){
      if(!def||!def.id||this._layerById.has(def.id)) return;
      const rec={ def:Object.assign({},def), kind:kindOf(def.type), ds:null, imagery:null, provider:null, retiring:null, unpainted:null };
      const at=before?this._layers.findIndex(l=>l.def.id===before):-1;
      if(at>=0) this._layers.splice(at,0,rec); else this._layers.push(rec);
      this._layerById.set(def.id,rec);
      this._buildLayer(rec);
      this.fire('styledata',{});
      return rec;
    }
    removeLayer(id){
      const rec=this._layerById.get(id); if(!rec) return;
      this._teardownLayer(rec);
      this._layers=this._layers.filter(l=>l!==rec);
      this._layerById.delete(id);
      if(rec.kind==='vector') this._releaseHiddenTiles(rec.def.source);
      if(rec.kind==='background') this._applyBackground();
      this.fire('styledata',{});
    }
    moveLayer(id,before){
      const rec=this._layerById.get(id); if(!rec) return;
      this._layers=this._layers.filter(l=>l!==rec);
      const at=before?this._layers.findIndex(l=>l.def.id===before):-1;
      if(at>=0) this._layers.splice(at,0,rec); else this._layers.push(rec);
      this._reorderImagery();
      if(rec.kind==='background') this._applyBackground();
    }
    _teardownLayer(rec){
      try{ if(rec.ds){ this._dsColl.remove(rec.ds,true); rec.ds=null; } }catch(_){}
      try{ if(rec.imagery){ this._scene.imageryLayers.remove(rec.imagery,true); rec.imagery=null; } }catch(_){}
      this._retire(rec);
    }
    /* the picture an `image` source showed before its latest updateImage, kept on screen until the
       new one has arrived — see _buildImageSourceLayer */
    _retire(rec){ try{ if(rec.retiring){ this._scene.imageryLayers.remove(rec.retiring,true); } }catch(_){} rec.retiring=null; }
    _imageSourced(rec){ const s=this._sources.get(rec.def.source); return rec.def.type==='raster'&&!!s&&s.type==='image'; }
    _rebuildLayer(rec){
      /* an `image` source's new picture is fetched and decoded before it can be shown; tearing the old
         one down first would blank the layer for that long on every updateImage (a Köppen class
         highlight, the full-resolution swap). The one on screen stays until its successor is ready. */
      if(rec.imagery&&this._imageSourced(rec)){
        const cur=rec.imagery; rec.imagery=null;
        if(cur.ready){ this._retire(rec); rec.retiring=cur; }
        else { try{ this._scene.imageryLayers.remove(cur,true); }catch(_){} }   /* never shown — nothing to keep */
        this._buildLayer(rec); return;
      }
      this._teardownLayer(rec); this._buildLayer(rec);
    }
    /* ══ AN `image` SOURCE IS BUILT ASYNCHRONOUSLY, AND ITS FAILURE IS A FACT ON THE LAYER ═══════════
       js/cesium-layers.js makeImageSourceProvider says why these were never painted (a constructor
       that threw into a catch that returned null). The layer is added at once, in its style position,
       and fills when the picture has decoded. If it cannot — the URL fails, the image is empty — the
       record says so (`rec.unpainted`) and the engine fires `error` naming the layer, instead of
       holding a layer id that draws nothing, which is what the style used to be told. */
    _buildImageSourceLayer(rec,visible){
      const spec=(this._sources.get(rec.def.source)||{spec:{}}).spec||{};
      const L=Cesium.ImageryLayer.fromProviderAsync(CL().makeImageSourceProvider(Cesium,spec),{});
      rec.imagery=L; rec.provider=null; rec.unpainted=null;
      L.readyEvent.addEventListener(p=>{ if(rec.imagery!==L) return;
        rec.provider=p; this._retire(rec); try{ this._scene.requestRender(); }catch(_){} });
      L.errorEvent.addEventListener(err=>{ if(rec.imagery!==L) return;
        this._retire(rec);
        this._unpainted(rec,(err&&err.message)||String(err||'image source failed'),err);
        try{ this._scene.requestRender(); }catch(_){} });
      this._scene.imageryLayers.add(L);
      this._applyImageryPaint(rec);
      L.show=visible;
      this._reorderImagery();
    }
    _buildLayer(rec){
      const def=rec.def;
      const visible=(def.layout&&def.layout.visibility)!=='none';
      rec.unpainted=null;
      try{
        if(rec.kind==='imagery'&&this._imageSourced(rec)){
          this._buildImageSourceLayer(rec,visible);
        } else if(rec.kind==='imagery'){
          const prov=this._providerFor(rec);
          /* ⚠ not silently: a style layer that draws nothing says so, on the record and as an event */
          if(!prov){ this._unpainted(rec,'no '+def.type+' provider'); return; }
          const L=new Cesium.ImageryLayer(prov,{});
          rec.provider=prov;
          rec.imagery=L;
          this._scene.imageryLayers.add(L);
          this._applyImageryPaint(rec);
          L.show=visible;
          this._reorderImagery();
        } else if(rec.kind==='vector'){
          /* the feature states go in on the FIRST build too, not only on the next flush —
             a layer added while a hover is already set would otherwise draw unhighlighted
             until something else happened to dirty it */
          const ds=this._vec.build(def,visible&&this._inZoomWindow(def,this._styleZoom())?this._features(def):[],
            Object.assign({},this._env(),{states:this._statesFor(def)}));
          rec.ds=ds; ds.show=visible;
          this._dsColl.add(ds);
        } else if(rec.kind==='background'){
          this._applyBackground();
        } else {
          this._unpainted(rec,'layer type '+def.type+' is not drawn by this engine');
        }
      }catch(e){ this._unpainted(rec,(e&&e.message)||String(e),e); }
      this._scene.requestRender();
    }
    /* a layer that is in the style and on no surface: the record carries why, and `error` names it */
    _unpainted(rec,why,err){ rec.unpainted=String(why||'not drawn').slice(0,160);
      this.fire('error',{error:err||new Error(rec.unpainted),layerId:rec.def.id,sourceId:rec.def.source}); }
    /* Background is one ordered style stack, not the last layer whose paint was
       touched. Hiding Chronos must restore the visible background (or globe default). */
    _applyBackground(){
      const rec=[...this._layers].reverse().find(l=>l.kind==='background'&&l.def.layout?.visibility!=='none');
      const paint=rec?.def.paint;
      const c=paint&&S().resolveColor(paint['background-color'],{zoom:this.getZoom()},'#000000');
      this._globe.baseColor=c?new Cesium.Color(c.r,c.g,c.b,(c.a==null?1:c.a)*S().resolveNum(paint['background-opacity'],{zoom:this.getZoom()},1)):this._defaultBaseColor;
      this._scene.requestRender();
    }
    _providerFor(rec){
      const def=rec.def, src=this._sources.get(def.source)||{spec:{}};
      const spec=src.spec||{};
      if(def.type==='raster'){
        /* an `image` source never reaches here: _buildImageSourceLayer builds it asynchronously */
        return CL().makeTileImageryProvider(Cesium,{ tiles:spec.tiles||[], tileSize:spec.tileSize||256,
          maxzoom:spec.maxzoom, minzoom:spec.minzoom, attribution:spec.attribution, protocols:PROTOCOLS,
          /* (#R185) the two numbers that decide how much imagery a screen pixel gets —
             see makeTileImageryProvider, which turns them into the imagery LEVEL */
          screenSpaceError:this._globe?this._globe.maximumScreenSpaceError:2,
          fullResolution:!/Mobi|Android|iPhone|iPad/.test(navigator.userAgent||'') });
      }
      if(def.type==='hillshade'){
        const paintOf=()=>{
          const p=def.paint||{}, ctx={zoom:this.getZoom(),properties:{}};
          return { exaggeration:S().resolveNum(p['hillshade-exaggeration'],ctx,0.5),
                   shadow:S().resolveColor(p['hillshade-shadow-color'],ctx,'#000000'),
                   highlight:S().resolveColor(p['hillshade-highlight-color'],ctx,'#ffffff'),
                   azimuth:335, altitude:45 };
        };
        /* ⚠ (#R234) 14 WAS A SECOND, LOWER CEILING ON THE SAME DATA. `this._dem.maxzoom()` already
           carries the device's answer (terrarium's native 15 on desktop, 13 on a phone — #R19/#R20),
           and then this clamped it to 14 for no reason either file records: the hillshade in the
           Cesium engine was one zoom level blurrier than the identical layer in MapLibre.
           「陰影起伏（標高）レイヤーの解像度を上げて」 — the phone's 13 still wins the Math.min, so
           this raises desktop only, which is what was asked for. */
        return CL().makeCanvasImageryProvider(Cesium,CL().makeHillshadeDraw(this._dem,paintOf),
          { maxzoom:Math.min(15,this._dem.maxzoom()), attribution:'Elevation: Mapzen / AWS Terrain Tiles' });
      }
      if(def.type==='color-relief'){
        const rampOf=()=>(def.paint&&def.paint['color-relief-color'])||null;
        return CL().makeCanvasImageryProvider(Cesium,CL().makeReliefDraw(this._dem,rampOf),
          { maxzoom:Math.min(12,this._dem.maxzoom()), attribution:'Elevation: Mapzen / AWS Terrain Tiles' });
      }
      if(def.type==='heatmap'){
        const featuresOf=()=>this._features(def);
        const paintOf=()=>{
          const p=def.paint||{}, ctx={zoom:this.getZoom(),properties:{}};
          const ramp=p['heatmap-color'];
          return { radius:S().resolveNum(p['heatmap-radius'],ctx,30),
                   intensity:S().resolveNum(p['heatmap-intensity'],ctx,1),
                   opacity:S().resolveNum(p['heatmap-opacity'],ctx,1),
                   weightOf:f=>S().resolveNum(p['heatmap-weight'],this._vec.ctxFor(f,this.getZoom(),{}),1),
                   colorAt:d=>S().resolveColor(ramp,{zoom:ctx.zoom,properties:{},heatmapDensity:d},'rgba(0,0,0,0)') };
        };
        return CL().makeCanvasImageryProvider(Cesium,CL().makeHeatmapDraw(featuresOf,paintOf),{ maxzoom:12 });
      }
      return null;
    }
    /* Cesium's ImageryLayer carries the raster adjustments natively, which is the
       whole of #R34's dark base map (measured contrast + a brightness floor) and
       every raster-opacity in the app. Not an approximation: the same four knobs. */
    _applyImageryPaint(rec){
      const L=rec.imagery; if(!L) return;
      const p=rec.def.paint||{}, ctx={zoom:this.getZoom(),properties:{}};
      const n=(k,d)=>S().resolveNum(p[k],ctx,d);
      L.alpha=n('raster-opacity',1);
      /* opacity, contrast, saturation and hue are the SAME knob in both renderers, so those three
         are exact — MapLibre's 0-centred deltas against Cesium's 1-centred multipliers.
         BRIGHTNESS IS NOT, and it is the one worth being explicit about. MapLibre's
         raster-brightness-min/max remap the input range, which is how #R34's dark base map works:
         a measured contrast for the land/sea slope PLUS a brightness FLOOR applied afterwards, so
         land is rescued from the crush while the ocean stays dark. Cesium's `brightness` is a
         plain multiplier and cannot express a floor at all. Lifting by the floor is the closest
         honest reading of the intent (0.33 → 1.33) and it preserves the ordering the measurement
         was about; it is an approximation, and saying so here is better than a line of arithmetic
         that looks exact and is not. */
      const bmin=n('raster-brightness-min',0);
      L.brightness=(p['raster-brightness-min']!=null)?(1+bmin):1;
      L.contrast=1+n('raster-contrast',0);
      L.saturation=1+n('raster-saturation',0);
      L.hue=n('raster-hue-rotate',0)*D2R;
      L.gamma=1;
      /* the picture still on screen while its successor decodes follows the same paint */
      const R=rec.retiring;
      if(R){ R.alpha=L.alpha; R.brightness=L.brightness; R.contrast=L.contrast; R.saturation=L.saturation; R.hue=L.hue; R.gamma=L.gamma; }
    }
    /* Cesium stretches the first visible imagery layer to the whole globe,
       even if its provider only covers a polar cap (ImageryLayer.isBaseLayer).
       A transparent global tile owns that role so partial imagery stays inside
       its coverage and the style's globe.baseColor remains the background. */
    _installImageryFloor(){
      if(this._imageryFloor) return;
      const canvas=document.createElement('canvas'); canvas.width=canvas.height=1;
      const provider=new Cesium.SingleTileImageryProvider({url:canvas.toDataURL('image/png'),tileWidth:1,tileHeight:1});
      const layer=new Cesium.ImageryLayer(provider,{});
      this._scene.imageryLayers.add(layer,0);
      this._imageryFloor=layer;
    }
    /* imagery draws in collection order, so the style's own layer order is
       replayed onto the collection whenever it changes */
    _reorderImagery(){
      try{
        const coll=this._scene.imageryLayers;
        /* a picture still on screen while its successor decodes sits just under it, in the same place */
        const want=[]; this._layers.forEach(l=>{ if(l.retiring) want.push(l.retiring); if(l.imagery) want.push(l.imagery); });
        want.forEach(L=>{ try{ coll.raiseToTop(L); }catch(_){} });
      }catch(_){}
    }
    /* (#R187) show/hide the whole-globe polar floor with the basemap. Called by js/world-base.js,
       which is the module that already owns "the whole-globe floor" and already receives the
       satellite flag — so one caller drives both engines. */
    setWorldBase(on){
      const list=this._worldBase; if(!Array.isArray(list)) return false;
      list.forEach(L=>{ try{ L.show=!!on; }catch(_){} });
      this._wantWorldBase=!!on;
      this._polarTreatment();
      try{ this._scene.requestRender(); }catch(_){}
      return true;
    }
    /* (#R188) How the polar bands are coloured. Satellite view wants the imagery as it comes; the map
       wants it to read as part of the map, so it is desaturated and levelled to the basemap's own
       tone — the same two decisions #R34 made for the Carto rasters, in Cesium's own controls
       (brightness/contrast/saturation/gamma are all multiplicative around 1). Both settings are
       re-applied on a theme change, because the light map and the dark map are different targets.
       Nothing here can hide the band: the lowest of these still puts the cap two orders of magnitude
       above the 0.56/255 it was measured at. */
    _polarTreatment(){
      const list=this._polarBase; if(!Array.isArray(list)||!list.length) return;
      let dark=true; try{ dark=document.documentElement.getAttribute('data-theme')!=='light'; }catch(_){}
      const sat=!!this._wantWorldBase;
      /* ⚠ THESE FOUR NUMBERS WERE SWEPT, NOT PICKED. A single dim factor makes ice glow and ocean
         vanish, because the two caps are not the same picture: measured on the raw GIBS tiles, the
         Antarctic cap is 143/255 and the Arctic cap 48.9 (and 48.9 is the BRIGHTEST Arctic of the
         three Blue Marble products — NextGeneration and ShadedRelief are both 19, which is why the
         bathymetry variant stays). The first attempt, brightness 0.62 with contrast just over 1, put
         Antarctica at 151 on a dark map whose own ground is 9.4 — a searchlight — and left the Arctic
         at 9.4, i.e. still black. Lowering CONTRAST is what moves the two towards each other, so the
         sweep was over contrast and brightness together, measured at 88°S and 88°N:

             b .62 c 1.06 → S 151.1  N  9.4      b .34 c .80 → S 90.9  N 30.8
             b .42 c 0.90 → S 103.5  N 20.1      b .26 c .72 → S 80.8  N 39.5

         The second row is the one taken: Antarctica reads as a pale cap and the Arctic Ocean as
         water, both inside the dark basemap's own range (its land ≈ 45, its ocean ≈ 10, #R34), and
         NEITHER of them is the 0.56/255 this instruction is about. */
      const t=sat?{b:1,c:1,s:1,g:1}:(dark?{b:0.42,c:0.90,s:0.35,g:1}:{b:1.22,c:0.92,s:0.34,g:0.9});
      list.forEach(L=>{ try{ L.brightness=t.b; L.contrast=t.c; L.saturation=t.s; L.gamma=t.g; L.show=true; }catch(_){} });
      /* (#R189) the offline fallback: once a GIBS polar tile has actually FAILED, the bundled floor
         is shown under the map basemap too — the Mercator basemap covers ±85.05°, so the only place
         it can show through is exactly the two caps — wearing the same treatment as the bands. While
         GIBS answers, the floor stays a satellite-view object (#R187's smear stays retired). */
      const fb=!!this._polarFallback;
      (this._worldBase||[]).forEach(L=>{ try{
        L.show=this._wantWorldBase||fb;
        if(!this._wantWorldBase&&fb){ L.brightness=t.b; L.contrast=t.c; L.saturation=t.s; L.gamma=t.g; }
        else { L.brightness=1; L.contrast=1; L.saturation=1; L.gamma=1; }
      }catch(_){} });
      try{ this._scene.requestRender(); }catch(_){}
    }
    _sameStyleValue(a,b){
      return a===b||(a!==null&&b!==null&&typeof a==='object'&&typeof b==='object'&&JSON.stringify(a)===JSON.stringify(b));
    }
    setVisible(id,on){
      const rec=this._layerById.get(id); if(!rec) return;
      if((rec.def.layout?.visibility!=='none')===!!on&&(!rec.ds||rec.ds.show===!!on)&&(!rec.imagery||rec.imagery.show===!!on)) return;
      rec.def.layout=Object.assign({},rec.def.layout,{visibility:on?'visible':'none'});
      if(rec.imagery) rec.imagery.show=!!on;
      if(rec.retiring) rec.retiring.show=!!on;
      if(rec.ds){ rec.ds.show=!!on; if(on) this._dirty.add(id); }
      if(!on&&rec.kind==='vector') this._releaseHiddenTiles(rec.def.source);
      if(rec.kind==='background') this._applyBackground();
      else if(!rec.imagery&&!rec.ds&&on) this._buildLayer(rec);
      this._schedule();
    }
    _releaseHiddenTiles(id){
      const source=this._sources?.get(id);
      if(!source?.vt) return;
      if(!this._layers.some(l=>l.def.source===id&&l.def.layout?.visibility!=='none')) source.vt.want(null);
    }
    isVisible(id){ const rec=this._layerById.get(id); if(!rec) return false;
      return ((rec.def.layout&&rec.def.layout.visibility)||'visible')!=='none'; }
    setPaint(id,prop,val){
      const rec=this._layerById.get(id); if(!rec) return;
      if(this._sameStyleValue(rec.def.paint?.[prop],val)) return;
      rec.def.paint=Object.assign({},rec.def.paint,{[prop]:val});
      rec.zoomy=undefined;                      /* (#R185) the document changed — re-answer "does it read the zoom" */
      if(rec.imagery) this._applyImageryPaint(rec);
      else if(rec.ds) this._dirty.add(id);
      else if(rec.kind==='background') this._buildLayer(rec);
      this._schedule();
    }
    getPaint(id,prop){ const rec=this._layerById.get(id); return rec&&rec.def.paint?rec.def.paint[prop]:undefined; }
    setLayout(id,prop,val){
      if(prop==='visibility') return this.setVisible(id,val!=='none');
      const rec=this._layerById.get(id); if(!rec) return;
      if(this._sameStyleValue(rec.def.layout?.[prop],val)) return;
      rec.def.layout=Object.assign({},rec.def.layout,{[prop]:val});
      rec.zoomy=undefined;                      /* (#R185) as setPaint */
      if(rec.ds) this._dirty.add(id);
      this._schedule();
    }
    getLayout(id,prop){ const rec=this._layerById.get(id); return rec&&rec.def.layout?rec.def.layout[prop]:undefined; }
    setFilter(id,f){ const rec=this._layerById.get(id); if(!rec) return;
      if(this._sameStyleValue(rec.def.filter,f)) return;
      rec.def.filter=f; rec.zoomy=undefined; this._dirty.add(id); this._schedule(); }
    getFilter(id){ const rec=this._layerById.get(id); return rec?rec.def.filter:null; }
    setOpacity(id,v){
      const rec=this._layerById.get(id); if(!rec) return;
      const key={raster:'raster-opacity',fill:'fill-opacity',line:'line-opacity',circle:'circle-opacity',
        symbol:'text-opacity','fill-extrusion':'fill-extrusion-opacity',heatmap:'heatmap-opacity',
        hillshade:'hillshade-exaggeration','color-relief':'color-relief-opacity'}[rec.def.type];
      if(key) this.setPaint(id,key,v);
    }

    /* ── feature state ─────────────────────────────────────────────────────── */
    _stateKey(f){ return (f.source||'')+(f.sourceLayer?'/'+f.sourceLayer:''); }
    setFeatureState(f,s){
      if(!f||f.id==null) return;
      const k=this._stateKey(f); let m=this._states.get(k);
      if(!m){ m=Object.create(null); this._states.set(k,m); }
      m[String(f.id)]=Object.assign({},m[String(f.id)],s);
      this._layers.forEach(l=>{ if(l.def.source===f.source) this._dirty.add(l.def.id); });
      this._schedule();
    }
    getFeatureState(f){ if(!f||f.id==null) return {};
      const m=this._states.get(this._stateKey(f)); return (m&&m[String(f.id)])||{}; }
    removeFeatureState(f,key){
      if(!f) return;
      const m=this._states.get(this._stateKey(f)); if(!m) return;
      if(f.id==null){ this._states.delete(this._stateKey(f)); }
      else if(key!==undefined){ if(m[String(f.id)]) delete m[String(f.id)][key]; }
      else delete m[String(f.id)];
      this._layers.forEach(l=>{ if(l.def.source===f.source) this._dirty.add(l.def.id); });
      this._schedule();
    }
    _statesFor(def){
      const m=this._states.get(def.source+(def['source-layer']?'/'+def['source-layer']:''))
            ||this._states.get(def.source);
      return m||{};
    }
    /* ══ (#R185) THE ZOOM THE STYLES ARE EVALUATED AT IS THE ONE THAT WAS ASKED FOR ══════════
       `getZoom()` is a READBACK: it inverts the camera against the ground point picked off the
       tessellated globe, so while the DEM under the crosshair is still refining it answers a
       slightly different number each frame for a camera that has not changed zoom at all.
       Measured over a 20-step pan at a fixed zoom 13: 13.122, 13.141, 13.128, then 13.000 for
       eleven frames, then 13.020 — five jumps larger than the 0.01 the redraw gate below tests,
       for a gesture in which the zoom was constant by construction. Every one of those five
       frames rebuilt all 84 vector layers.
       So when the camera is still exactly where setCamera put it, use the zoom setCamera was
       GIVEN. It is the same number the readback converges to, it is what the user asked for, and
       it does not wobble with the terrain. The moment anything else moves the camera — a gesture
       that writes the camera directly, the flight simulator's setEye — the position no longer
       matches and the readback answers, as before. */
    _styleZoom(){
      try{
        if(this._cmdZoom!=null&&this._cmdPos&&Cesium.Cartesian3.equals(this._cmdPos,this._camera.positionWC))
          return this._cmdZoom;
      }catch(_){}
      return this.getZoom();
    }
    _noteCommanded(zoom){
      this._cmdZoom=zoom;
      try{ this._cmdPos=Cesium.Cartesian3.clone(this._camera.positionWC,this._cmdPos||new Cesium.Cartesian3()); }
      catch(_){ this._cmdPos=null; }
    }
    _env(){ return { zoom:this._styleZoom(), terrain:!!this._terrainSpec, images:this._images,
                     bounds:this.getBoundsLL(), maxFeatures:this._maxFeatures, states:null }; }

    /* Does this layer's OUTPUT depend on the zoom? A style layer is a fixed document, so this is
       a property of the document and is answered once: any `["zoom"]` in a filter/paint/layout
       expression, or a legacy `{stops:…}` function (which is a zoom function unless it names a
       property — and one that names a property is re-evaluated per feature, not per zoom, so
       treating it as zoom-dependent is the conservative direction). */
    _zoomSensitive(rec){
      if(rec.zoomy===undefined){
        let s=true;
        try{ const j=JSON.stringify([rec.def.filter||null,rec.def.paint||null,rec.def.layout||null]);
          s=/"zoom"/.test(j)||/"stops"/.test(j); }catch(_){ s=true; }
        rec.zoomy=s;
      }
      return rec.zoomy;
    }
    _inZoomWindow(def,z){
      return (def.minzoom==null||z>=def.minzoom)&&(def.maxzoom==null||z<def.maxzoom);
    }

    /* ── the redraw loop ───────────────────────────────────────────────────── */
    _schedule(){
      if(this._raf) return;
      this._raf=requestAnimationFrame(()=>{ this._raf=0; this._flush(); });
    }
    _flush(){
      const env=this._env();
      const ids=[...this._dirty]; this._dirty.clear();
      const memo={ all:new Map(), byLayer:new Map() };
      for(const id of ids){
        const rec=this._layerById.get(id); if(!rec) continue;
        if(rec.kind!=='vector'||!rec.ds) continue;
        if(!rec.ds.show) continue;
        try{ this._vec.update(rec.ds,rec.def,this._inZoomWindow(rec.def,env.zoom)?this._features(rec.def,memo):[],
                              Object.assign({},env,{states:this._statesFor(rec.def)})); }catch(_){}
      }
      /* the declutter pass is a function of the CAMERA, not of the layers, so it runs on every
         scheduled frame — including the ones where nothing needed rebuilding */
      try{ this._vec.placeLabels(this._scene,dsList(this._dsColl),this._maxLabels); }catch(_){}
      this._scene.requestRender();
    }
    _afterMove(){
      if(this._tilesets.size) this._governTilesets(false);
      /* (#R181) …including a programmatic one, so the compass follows a jumpTo as well as a drag */
      if(this._fireAngles) try{ this._fireAngles(); }catch(_){}
      /* ══ (#R185) A CAMERA MOVE IS NOT A REASON TO REBUILD A LAYER ═════════════════════════
         What `_vec.update` produces from a layer is a function of three things: the features it
         is given, the zoom the style is evaluated at, and the feature states. A camera move can
         change the first (a vector TILESET has a new cover) and the second — and nothing else.
         Both branches below used to assert that everything had changed on every frame of every
         gesture, so a pan re-created the Cesium entity graph of up to 84 layers, ~1,900 entities,
         sixty times a second. Measured on the 3-D satellite scene over the Alps, a 40-step drag:
         252 ms per frame, of which 114 ms was this rebuild and its feature assembly — against
         36 ms for the same gesture on MapLibre, which reuses what it already parsed.
         So ask the two questions the output actually depends on:
           · the tile cover — declared once per SOURCE and compared by signature, so a layer over
             a tileset rebuilds when it crosses a tile boundary and not when it moves a pixel;
           · the zoom — and only for layers whose own document mentions it, or whose min/maxzoom
             window the zoom just crossed.
         Nothing is skipped that could have looked different; a tile landing still arrives through
         `_markSourceDirty`, and setPaint / setLayout / setFilter / setFeatureState all dirty their
         layers themselves. */
      const z=this._styleZoom();
      const prev=this._lastZoom;
      const zChanged=(prev==null||Math.abs(z-prev)>0.01);
      this._lastZoom=z;
      /* declare the cover once per vector-tile source (this is also what QUEUES the new tiles,
         so it has to happen on every move, cover change or not) */
      const moved=new Map();
      const b=this.getBoundsLL();
      const boundsSig=[b.west,b.south,b.east,b.north].join('/');
      const boundsChanged=boundsSig!==this._lastSelectionBounds;
      this._lastSelectionBounds=boundsSig;
      const visibleSources=new Set(this._layers.filter(l=>l.def.layout?.visibility!=='none'&&this._inZoomWindow(l.def,z)).map(l=>l.def.source));
      this._sources.forEach((rec,id)=>{
        if(rec.type!=='vector'||!rec.vt||!rec.vt.want) return;
        const sig=visibleSources.has(id)?rec.vt.want(b,z):rec.vt.want(null);
        moved.set(id,sig!==rec.coverSig);
        rec.coverSig=sig;
      });
      this._layers.forEach(l=>{
        if(l.kind==='vector'){
          const cover=moved.get(l.def.source);
          const need=(cover===true)||(boundsChanged&&l.ds?.__viewportSelection)
            ||(zChanged&&(this._zoomSensitive(l)
                          ||this._inZoomWindow(l.def,prev)!==this._inZoomWindow(l.def,z)));
          if(need) this._dirty.add(l.def.id);
        } else if(l.imagery&&zChanged) this._applyImageryPaint(l);
      });
      this._schedule();
    }

    /* ── events ────────────────────────────────────────────────────────────── */
    on(name,fn){ (this._handlers[name]||(this._handlers[name]=[])).push(fn); return this; }
    off(name,fn){ const a=this._handlers[name]; if(!a) return this;
      const i=a.indexOf(fn); if(i>=0) a.splice(i,1); return this; }
    once(name,fn){ const w=(e)=>{ this.off(name,w); fn(e); }; return this.on(name,w); }
    fire(name,ev){ const a=this._handlers[name]; if(!a||!a.length) return;
      for(const fn of a.slice()){ try{ fn(ev||{}); }catch(_){} } }
    /* (#R182) `map.listens(name)` — MapLibre's own question, and js/cesium-input.js asks it
       for the same reason MapLibre does: the browser context menu is suppressed whenever the
       app is listening for `contextmenu`, because otherwise the menu opens on top of a
       right-drag rotate and eats every event after it. */
    listens(name){ const a=this._handlers[name]; return !!(a&&a.length); }
    onLayer(type,layerId,fn){ this._layerHandlers.push({type,layerId,fn}); }
    offLayer(type,layerId,fn){ this._layerHandlers=this._layerHandlers.filter(h=>!(h.type===type&&h.layerId===layerId&&h.fn===fn)); }

    _wireEvents(){
      const scene=this._scene;
      const H=new Cesium.ScreenSpaceEventHandler(this._widget.canvas);
      this._ssHandler=H;
      const T=Cesium.ScreenSpaceEventType;
      const mk=(pos)=>{
        const ll=this._pickLngLat(pos);
        return { point:{x:pos.x,y:pos.y}, lngLat:ll||{lng:0,lat:0}, originalEvent:{}, features:[] };
      };
      const dispatch=(name,pos)=>{
        const ev=mk(pos);
        this.fire(name,ev);
        if(name==='click') this._pickBuilding(pos,ev);
        const wanted=this._layerHandlers.filter(h=>h.type===name);
        if(!wanted.length) return;
        const hits=this.queryRenderedFeatures([pos.x,pos.y]);
        for(const h of wanted){
          const f=hits.filter(x=>x.layer&&x.layer.id===h.layerId);
          if(f.length){ try{ h.fn(Object.assign({},ev,{features:f})); }catch(_){} }
        }
        /* mouseenter/mouseleave are derived, exactly as MapLibre derives them */
        if(name==='mousemove'){
          const over=new Set(hits.map(x=>x.layer&&x.layer.id));
          const prev=this._over||new Set();
          for(const h of this._layerHandlers){
            if(h.type==='mouseenter'&&over.has(h.layerId)&&!prev.has(h.layerId))
              { try{ h.fn(Object.assign({},ev,{features:hits.filter(x=>x.layer.id===h.layerId)})); }catch(_){} }
            if(h.type==='mouseleave'&&!over.has(h.layerId)&&prev.has(h.layerId))
              { try{ h.fn(ev); }catch(_){} }
            if(h.type==='mousemove'&&over.has(h.layerId))
              { try{ h.fn(Object.assign({},ev,{features:hits.filter(x=>x.layer.id===h.layerId)})); }catch(_){} }
          }
          this._over=over;
        }
      };
      H.setInputAction(m=>dispatch('click',m.position),T.LEFT_CLICK);
      /* (map-a11y-structure) the same click, pressed from the keyboard (js/map-narrator.js through GE().events.pressAt) */
      this._pressAt=(pt)=>{ dispatch('click',{x:+pt.x,y:+pt.y}); return true; };
      H.setInputAction(m=>dispatch('dblclick',m.position),T.LEFT_DOUBLE_CLICK);
      H.setInputAction(m=>dispatch('mousemove',m.endPosition),T.MOUSE_MOVE);
      /* ══ (#R181) THE REST OF THE POINTER STREAM, FROM THE DOM ══════════════════════════════
         Cesium's ScreenSpaceEventHandler is an ABSTRACTION over the pointer — it folds touch
         into its LEFT_* events and offers no down/up/out/wheel at all — so four of the app's
         subscriptions had nothing to fire them: `mousedown` `mouseup` `touchstart` `touchmove`
         `touchend` `wheel` `mouseout`. That is not a cosmetic gap. map-tools.js's shape
         placement and terrain-water.js both bind down → move → up on BOTH mouse and touch, so
         on this engine a shape could be started and never dragged; atlas-console's flight
         animations cancel on mousedown/touchstart/wheel and so could not be interrupted; and
         the coordinate readout clears on `mouseout` and so never cleared.
         The events that ARE in Cesium's abstraction keep coming from it — LEFT_CLICK is
         drag-aware, which is the same suppression MapLibre applies (`click` only when the
         pointer did not move between press and release), and re-deriving that from raw DOM
         clicks would be a second, worse copy of it. Everything else is listened for on the
         canvas directly, which is where MapLibre gets it too.
         `contextmenu` MOVES here from RIGHT_CLICK for a reason: map-tools calls
         `e.preventDefault()` on it to keep the browser menu away while placing a shape, and
         Cesium's synthetic object has no DOM event to prevent — so the call was a silent
         no-op and the menu opened. */
      const domEv=(name,e,pos)=>{
        const ev=mk(pos||{x:0,y:0});
        ev.originalEvent=e;
        ev.preventDefault=()=>{ try{ e.preventDefault(); }catch(_){} ev.defaultPrevented=true; };
        ev.defaultPrevented=false;
        return ev;
      };
      const rel=(e)=>{ const r=this._widget.canvas.getBoundingClientRect();
        const t=(e.touches&&e.touches[0])||(e.changedTouches&&e.changedTouches[0])||e;
        return { x:(t.clientX||0)-r.left, y:(t.clientY||0)-r.top }; };
      const domDispatch=(name)=>(e)=>{
        const pos=rel(e);
        const ev=domEv(name,e,pos);
        this.fire(name,ev);
        /* (#R181) the pointer leaving the canvas ends every hover, and a `mousemove` can no
           longer say so because there are no more of them — MapLibre closes them out the same
           way, and without it a layer's `mouseleave` never arrived (measured 0 against 2) and
           whatever it un-highlights stayed lit. */
        if(name==='mouseout'&&this._over&&this._over.size){
          for(const h of this._layerHandlers){
            if(h.type==='mouseleave'&&this._over.has(h.layerId)){ try{ h.fn(ev); }catch(_){} }
          }
          this._over=new Set();
        }
        /* the layer-scoped handlers see the same names the primary stream does */
        const wanted=this._layerHandlers.filter(h=>h.type===name);
        if(!wanted.length) return;
        const hits=this.queryRenderedFeatures([pos.x,pos.y]);
        for(const h of wanted){
          const f=hits.filter(x=>x.layer&&x.layer.id===h.layerId);
          if(f.length){ try{ h.fn(Object.assign({},ev,{features:f})); }catch(_){} }
        }
      };
      const cv=this._widget.canvas;
      this._domEvs=[];
      /* passive where the app never prevents (so scrolling and pinch stay smooth), and NOT
         passive for wheel/contextmenu/touchstart, which callers do prevent */
      for(const [n,passive] of [['mouseout',true],
                                ['touchstart',false],['touchmove',false],['touchend',true],
                                ['wheel',false]]){
        const fn=domDispatch(n);
        try{ cv.addEventListener(n,fn,{passive}); this._domEvs.push([n,fn]); }catch(_){}
      }
      /* ══ (#R182) `contextmenu` IS DELAYED TO THE RELEASE, AND DROPPED IF THE PRESS ROTATED ══
         MapLibre's BlockableMapEventHandler does exactly this, and the reason is platform:
         Chromium raises `contextmenu` on mouseDOWN on Linux and macOS, and on mouseUP on
         Windows. Suppressing it only once a rotate has MOVED therefore works on Windows and
         does nothing on Linux — measured, this round's first repair passed locally and failed
         all three CI attempts, with the right-drag pitch and both ctrl gestures reading 0
         because the app's `#ctx-menu` had opened over the canvas and was eating the input.
         So: stash it while a button is down, drop the stash the moment the gesture turns into
         a rotate, and fire whatever survives on release. A plain right CLICK still gets its
         menu; a right DRAG never does, on either platform. */
      let pendingCtx=null;
      this._ctxDelay=false;
      this._ctxDrop=()=>{ pendingCtx=null; };
      this._ctxRelease=()=>{
        this._ctxDelay=false;
        if(!pendingCtx) return;
        const ev=pendingCtx; pendingCtx=null;
        this.fire('contextmenu',ev);
      };
      const onCtx=(e)=>{
        const ev=domEv('contextmenu',e,rel(e));
        /* MapLibre suppresses the browser's own menu whenever the app listens at all */
        if(this.listens('contextmenu')){ try{ e.preventDefault(); }catch(_){} }
        if(this._ateContextMenu){ this._ateContextMenu=false; pendingCtx=null; return; }
        if(this._ctxDelay){ pendingCtx=ev; return; }
        this.fire('contextmenu',ev);
      };
      try{ cv.addEventListener('contextmenu',onCtx,{passive:false}); this._domEvs.push(['contextmenu',onCtx]); }catch(_){}
      /* ══ (#R181) …AND `mousedown`/`mouseup` COME FROM THE POINTER, NOT THE MOUSE ══════════
         Listening for `mousedown` on the canvas measured ZERO while `mouseout` from the very
         same registration measured two. The reason is Cesium's own input layer: it binds
         POINTER events and calls preventDefault on pointerdown, and preventing a pointer
         event's default is exactly what suppresses the browser's compatibility mouse events.
         So take them from the pointer stream, which is where they still exist — restricted to
         a real mouse, because a touch already arrives as touchstart/touchend and MapLibre does
         not raise `mousedown` for one either. */
      for(const [src,name] of [['pointerdown','mousedown'],['pointerup','mouseup']]){
        const inner=domDispatch(name);
        const fn=(e)=>{ if(e.pointerType&&e.pointerType!=='mouse') return; inner(e); };
        try{ cv.addEventListener(src,fn,{passive:true}); this._domEvs.push([src,fn]); }catch(_){}
      }
      /* ══ (#R181) EVERY FRAME, AND THE TWO ANGLES ══════════════════════════════════════════
         `render` had no source at all, and three call sites want it: the pin popup is
         repositioned on it (so it drifted on this engine), and two canvas captures wait on it
         with a timeout as the safety net (so they silently took the slow path). The widget is
         in `requestRenderMode`, so postRender fires only when a frame really was drawn — this
         is the honest per-frame hook and it does not spin when the map is still.
         `rotate` and `pitch` had no source either, and `updateCompass` is bound to both: the
         compass simply did not follow the map. Fired when the angle actually MOVED rather than
         on every camera event, which is what makes them different from `move`. */
      scene.postRender.addEventListener(()=>{ this.fire('render',{}); });
      /* (#R181) …and the moment the globe's tile queue DRAINS is when a raster source becomes
         "loaded" — the only signal Cesium has for it, and what satellite.js's cross-fade is
         waiting on. Fired on the transition to zero, not on every change of the queue, so a
         screen of tiles arriving is one announcement rather than dozens. */
      try{
        let inQueue=0;
        this._globe.tileLoadProgressEvent.addEventListener((n)=>{
          const was=inQueue; inQueue=n|0;
          if(was>0&&inQueue===0){
            this._sources.forEach((rec,id)=>{ if(rec.type!=='geojson') this._fireSourceData(id); });
          }
        });
      }catch(_){}
      let lastB=null,lastP=null;
      /* published on the instance because a PROGRAMMATIC camera move (jumpTo/flyTo) does not
         go through the gesture stream, and MapLibre fires rotate/pitch for those too */
      this._fireAngles=()=>{
        const b=this.getBearing(), p=this.getPitch();
        if(lastB==null||Math.abs(b-lastB)>1e-4){ lastB=b; this.fire('rotate',{}); }
        if(lastP==null||Math.abs(p-lastP)>1e-4){ lastP=p; this.fire('pitch',{}); }
      };
      const angles=()=>this._fireAngles();
      /* the camera's own stream — MapLibre's move/zoom family, from the one event
         Cesium raises when anything about the view changes */
      let moving=false;
      this._camera.changed.raiseEventOnCameraChange=true;
      this._camera.percentageChanged=0.02;
      const onChanged=()=>{
        /* (#R182) …unless a GESTURE owns the camera. js/cesium-input.js fires one
           movestart…moveend for the whole gesture including its glide, which is what
           MapLibre means by them; letting this stream run as well would announce
           every frame of a drag as a separate move that also ended.
           The grace period after it lets go is not belt-and-braces: Cesium raises
           `changed` from postRender, i.e. AFTER the frame that moved — so the last
           frame of a gesture is announced once the flag is already down, and the whole
           movestart…moveend pair arrives again as an echo. Measured on a throttled
           machine at 3 Hz, that echo landed 330 ms after the glide finished. */
        // @ts-expect-error — js/cesium-input.js writes _inputActive onto this view; the class never declares it, and a field would add an own property
        if(this._inputActive) return;
        // @ts-expect-error — the same for _inputTouched (the last touch's timestamp), also written only by js/cesium-input.js
        if(this._inputTouched&&(Date.now()-this._inputTouched)<500) return;
        if(!moving){ moving=true; this.fire('movestart',{}); this.fire('dragstart',{}); }
        this.fire('move',{}); this.fire('zoom',{});
        angles();
        this._afterMove();
        clearTimeout(this._moveEndTimer);
        this._moveEndTimer=setTimeout(()=>{ moving=false; this.fire('moveend',{}); this.fire('dragend',{});
                             this.fire('zoomend',{}); this.fire('idle',{}); },180);
      };
      this._camera.changed.addEventListener(onChanged);
      /* the canvas can be resized by CSS alone (the sidebar, the workspace mode) */
      if(typeof ResizeObserver!=='undefined'){
        this._ro=new ResizeObserver(()=>{ this.resize(); });
        try{ this._ro.observe(this._container); }catch(_){}
      }
    }
    _pickLngLat(pos){
      try{
        const ray=this._camera.getPickRay(new Cesium.Cartesian2(pos.x,pos.y));
        let p=ray?this._scene.globe.pick(ray,this._scene):null;
        if(!p) p=this._camera.pickEllipsoid(new Cesium.Cartesian2(pos.x,pos.y),this._globe.ellipsoid);
        if(!p) return null;
        const c=Cesium.Cartographic.fromCartesian(p);
        return { lng:Cesium.Math.toDegrees(c.longitude), lat:Cesium.Math.toDegrees(c.latitude) };
      }catch(_){ return null; }
    }

    /* ── queries ───────────────────────────────────────────────────────────── */
    project(ll){
      try{
        const c=normLngLat(ll);
        const p=Cesium.Cartesian3.fromDegrees(c.lng,c.lat,0);
        const w=Cesium.SceneTransforms.worldToWindowCoordinates
          ? Cesium.SceneTransforms.worldToWindowCoordinates(this._scene,p)
          : Cesium.SceneTransforms.wgs84ToWindowCoordinates(this._scene,p);
        return w?{x:w.x,y:w.y}:{x:-1,y:-1};
      }catch(_){ return {x:-1,y:-1}; }
    }
    /* ══ (#R202) ORBIT POINTS — Cesium's own primitive ═══════════════════════════════════════════
       The contract's `addOrbit` asks for "these objects, at these altitudes, moving at these rates".
       Cesium answers with a PointPrimitiveCollection: real Cartesian3 positions on a real ellipsoid,
       so occlusion by the planet is the depth buffer's business and not ours. The rate is integrated
       here, once per scene render, because Cesium's points take positions rather than a shader
       uniform — the same numbers, applied on this side of the contract. */
    addOrbit(id){
      try{
        this._orb=this._orb||{};
        if(this._orb[id]) return true;
        const col=this._scene.primitives.add(new Cesium.PointPrimitiveCollection());
        this._orb[id]={ col, list:null, t0:0, visible:true, opacity:1 };
        if(!this._orbTick){
          this._orbTick=()=>{ try{ this._orbStep(); }catch(_){} };
          try{ this._scene.preRender.addEventListener(this._orbTick); }catch(_){}
        }
        return true;
      }catch(_){ return false; }
    }
    _orbStep(){
      const all=this._orb; if(!all) return;
      const now=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
      for(const id of Object.keys(all)){
        const O=all[id]; if(!O.list||!O.col) continue;
        O.col.show=!!O.visible;
        if(!O.visible) continue;
        const dt=Math.max(0,Math.min(4,(now-O.t0)/1000));
        const L=O.list;
        for(let i=0;i<L.length;i++){
          const f=L[i], pt=O.col.get(i); if(!pt) continue;
          let dl=f.lng2-f.lng; if(dl>180) dl-=360; else if(dl<-180) dl+=360;
          pt.position=Cesium.Cartesian3.fromDegrees(f.lng+dl*dt, f.lat+(f.lat2-f.lat)*dt,
            (f.altKm+(f.alt2Km-f.altKm)*dt)*1000);
        }
      }
    }
    setOrbit(id,o){
      try{
        this._orb=this._orb||{}; const O=this._orb[id]; if(!O) return false;
        if(o&&o.visible!=null) O.visible=!!o.visible;
        if(o&&o.opacity!=null&&isFinite(o.opacity)) O.opacity=Math.max(0,Math.min(1,+o.opacity));
        if(o&&o.list){
          O.list=o.list; O.t0=(o.t0!=null)?o.t0:((typeof performance!=='undefined')?performance.now():Date.now());
          O.col.removeAll();
          for(let i=0;i<o.list.length;i++){
            const f=o.list[i], c=f.rgba;
            O.col.add({ position:Cesium.Cartesian3.fromDegrees(f.lng,f.lat,f.altKm*1000),
              pixelSize:f.size, color:new Cesium.Color(c[0]/255,c[1]/255,c[2]/255,(c[3]/255)*O.opacity) });
          }
        }
        try{ this._scene.requestRender&&this._scene.requestRender(); }catch(_){}
        return true;
      }catch(_){ return false; }
    }
    removeOrbit(id){
      try{ const O=this._orb&&this._orb[id]; if(!O) return true;
        this._scene.primitives.remove(O.col); delete this._orb[id];
        /* the last orbit gone: release the per-frame listener too (addOrbit reinstalls it) */
        if(!Object.keys(this._orb).length&&this._orbTick){
          try{ this._scene.preRender.removeEventListener(this._orbTick); }catch(_){}
          this._orbTick=null;
        }
        return true; }catch(_){ return false; }
    }
    /* ══ (#R341) A CLOUD OF AIRCRAFT — TWO COLLECTIONS, ONE FLEET ═══════════════════════════════
       addOrbit above is the nearest relative and it is NOT the model, for two reasons that are
       facts about this engine rather than preferences:

         1. _orbStep runs on scene.preRender over EVERY object, every frame. Eleven thousand
            satellites can be walked at 60 Hz; fifty thousand aircraft cannot. So the integration
            here is a 10 Hz TIMER with a per-tick work budget, and the budget is spent where the
            camera is looking.
         2. A PointPrimitive cannot be rotated, and an aircraft that does not point along its track
            is not an aircraft — it is a dot. Heading needs a BillboardCollection.

       Hence two collections over the same fleet, and one aircraft is in exactly one of them:
         · pts — EVERY aircraft, no ceiling. A dot, the same picture js/aircraft-points.js's shader
                 draws below AIR_DART_MIN_PX.
         · bbs — the nearest AIR_DART_MAX, as an oriented silhouette — TWO billboards each, the
                 white outline and the coloured body (planeSprites() says why). Its point is hidden
                 (show=false) rather than left underneath: the dot's radius is half the sprite box
                 and the aeroplane is a thin shape inside the same box, so the dot would stick out
                 from under its wings.

       ⚠ WHY THE HEADING IS A `rotation` AND NOT AN `alignedAxis`. Cesium's aligned-axis path is the
       obvious answer and it is measurably wrong. BillboardCollectionVS computes
           angle += sign(-x) * acos(sign(y) * (y*y) / (x*x + y*y))
       from the projected axis — that is acos(cos²θ), not acos(cosθ). It is exact only at the four
       cardinal directions and drifts in between: an axis 45° off screen-up is drawn at 60°, and the
       worst case over a full turn is 15.8°. A traffic display whose glyph can be sixteen degrees off
       its own track is not telling the truth, so the screen angle is computed here instead (see
       _airHeading) and handed over as `rotation`, with alignedAxis left at ZERO so the shader adds
       nothing to it. What is computed is Cesium's OWN quantity — the axis projected through the
       camera basis — with an exact atan2 in place of the approximation, plus the perspective term
       the approximation drops.

       ⚠ DEPTH: nothing is set here on purpose. The engine already runs with
       globe.depthTestAgainstTerrain=false ("markers must not sink into a hill"), which is exactly
       the pair of answers this layer needs — the far side of the planet occludes an aircraft
       (§27.2 item 8, and the same rule js/aircraft-points.js states) while a mountain in front of
       it does not. */
    addAircraftCloud(id){
      try{
        this._air=this._air||{};
        if(this._air[id]) return true;
        if(!_airP){ _airP=new Cesium.Cartesian3(); _airC=new Cesium.Color(1,1,1,1); _airHist=new Int32Array(AIR_HIST); }
        const pts=this._scene.primitives.add(new Cesium.PointPrimitiveCollection());
        const bbs=this._scene.primitives.add(new Cesium.BillboardCollection());
        this._air[id]={ pts, bbs, n:0, t0:0, lastDt:-1, visible:true, opacity:1, sizePx:11, maxSize:1,
          lng:null, lat:null, dlng:null, dlat:null, alt:null, altv:null, col:null, form:null,
          dart:new Int32Array(AIR_DART_MAX), dartN:0, cursor:0, pickAt:0, pickDue:true,
          pickWanted:false, styleDirty:false, fresh:false };
        return true;
      }catch(_){ return false; }
    }
    setAircraftCloud(id,o){
      try{
        const A=this._air&&this._air[id]; if(!A||!o) return false;
        if(o.visible!=null) A.visible=!!o.visible;
        if(o.opacity!=null&&isFinite(o.opacity)){ A.opacity=Math.max(0,Math.min(1,+o.opacity)); A.styleDirty=true; }
        if(o.sizePx!=null&&isFinite(o.sizePx)){ A.sizePx=Math.max(1,Math.min(64,+o.sizePx)); A.styleDirty=true; A.pickDue=true; }
        if(o.buffers) this._airPublish(A,o.buffers,o.t0);
        /* A publish (or an opacity/size change) is answered in THIS call rather than left to the
           next tick, so the frame the caller's own requestRender produces is already correct —
           otherwise a fleet that has just grown would show its new aircraft at the ellipsoid's
           centre for up to one tick. */
        this._airStep();
        if(A.visible&&A.n) this._airPump();
        try{ this._scene.requestRender&&this._scene.requestRender(); }catch(_){}
        return true;
      }catch(_){ return false; }
    }
    removeAircraftCloud(id){
      try{
        const A=this._air&&this._air[id]; if(!A) return true;
        try{ this._scene.primitives.remove(A.pts); }catch(_){}
        try{ this._scene.primitives.remove(A.bbs); }catch(_){}
        delete this._air[id];
        /* the timer is shared by every cloud, so it comes off with the LAST one — a tick left
           running against a removed collection is the leak this method exists to prevent */
        if(!Object.keys(this._air).length) this._airHalt();
        try{ this._scene.requestRender&&this._scene.requestRender(); }catch(_){}
        return true;
      }catch(_){ return false; }
    }
    hasAircraftCloud(id){ return !!(this._air&&this._air[id]); }
    /* ── the publish: everything that is O(n) happens HERE, once per frame of DATA ─────────────
       The caller's buffers are mercator, because that is the space the MapLibre layer's shader
       works in; Cesium speaks lng/lat, so the inverse runs once per aircraft per publish (every
       few seconds) rather than once per aircraft per tick.
         lng = x·360 − 180
         lat = (2·atan(e^((0.5−y)·2π)) − π/2) / D2R          — the inverse of merc() in
                                                               js/aircraft-points.js, exact to
                                                               4.5e-14° over a 20,001-point sweep
       …and the RATE with it. d(lat°)/d(mercatorY) = −360·cos(lat) exactly (Mercator's own
       derivative: dφ/dy = sech = cos φ), verified against a central difference to 1.4e-9 relative.
       Carrying degrees-per-second instead of re-inverting every tick costs a second-order term
       that is under 3 cm over the whole AIR_EXTRAP_MAX_S window. */
    _airPublish(A,b,t0){
      const pos=b.pos, vel=b.vel;
      const n=A.n=pos?(pos.length>>1):0;
      A.t0=(t0!=null)?t0:((typeof performance!=='undefined'&&performance.now)?performance.now():Date.now());
      A.lastDt=-1; A.pickDue=true; A.styleDirty=true; A.cursor=0; A.fresh=true;
      A.alt=b.alt; A.altv=b.altv; A.col=b.col; A.form=b.form;
      /* the largest RELATIVE size in this frame (1 ordinary, 1.75 selected) — read once here so the
         dart scan can answer "nobody is big enough to be a dart" without a pass of its own */
      let big=0; if(b.form){ for(let i=0;i<n;i++){ const s=b.form[i*2]; if(s>big) big=s; } }
      A.maxSize=big||1;
      /* grown with headroom so a fleet that breathes by a few hundred aircraft does not reallocate
         four arrays every publish */
      if(!A.lng||A.lng.length<n){
        const cap=n+(n>>3)+16;
        A.lng=new Float64Array(cap); A.lat=new Float64Array(cap);
        A.dlng=new Float32Array(cap); A.dlat=new Float32Array(cap);
      }
      const lng=A.lng, lat=A.lat, dlng=A.dlng, dlat=A.dlat;
      for(let i=0;i<n;i++){
        const y=pos[i*2+1];
        const la=(Math.atan(Math.exp((0.5-y)*2*Math.PI))*2-Math.PI/2)/D2R;
        lng[i]=pos[i*2]*360-180; lat[i]=la;
        dlng[i]=vel[i*2]*360;
        dlat[i]=-360*Math.cos(la*D2R)*vel[i*2+1];
      }
      this._airEnsure(A,n);
    }
    /* the point pool. It only ever GROWS: a publish with fewer aircraft hides the surplus rather
       than removing it, because add() builds an object per point and a fleet oscillates. */
    _airEnsure(A,n){
      const P=A.pts;
      while(P.length<n) P.add({ position:Cesium.Cartesian3.ZERO, pixelSize:1, color:Cesium.Color.WHITE });
      for(let i=0,L=P.length;i<L;i++){ const pt=P.get(i); if(pt) pt.show=(i<n); }
    }
    /* colour and size, which change on a publish, on an opacity change and on every zoom step.
       Coalesced into the tick (styleDirty) so a slider drag or a pinch cannot ask for more than
       ten sweeps a second. */
    _airStyle(A){
      A.styleDirty=false;
      const n=A.n, col=A.col, form=A.form, P=A.pts, op=A.opacity, base=A.sizePx, C=_airC;
      if(!col||!form) return;
      for(let i=0;i<n;i++){
        const pt=P.get(i); if(!pt) continue;
        C.red=col[i*4]; C.green=col[i*4+1]; C.blue=col[i*4+2]; C.alpha=col[i*4+3]*op;
        pt.color=C;
        pt.pixelSize=Math.max(1,form[i*2]*base);
      }
      /* (#R379) two billboards per aircraft — see planeSprites(). RIM at the even index, CORE at
         the odd one, which is the order _airSelect adds them in. */
      for(let k=0;k<A.dartN;k++){
        const i=A.dart[k], rim=A.bbs.get(k*2), core=A.bbs.get(k*2+1); if(!rim||!core) continue;
        C.red=col[i*4]; C.green=col[i*4+1]; C.blue=col[i*4+2]; C.alpha=col[i*4+3]*op;
        core.color=C;
        C.red=1; C.green=1; C.blue=1; C.alpha=col[i*4+3]*op*AIR_RIM_ALPHA;
        rim.color=C;
        const sc=Math.max(1,form[i*2]*base)/AIR_GLYPH;
        core.scale=sc; rim.scale=sc;
      }
    }
    /* ── who gets a dart ──────────────────────────────────────────────────────────────────────
       "The nearest AIR_DART_MAX to the camera", without sorting fifty thousand distances. Three
       linear passes: the farthest distance, a histogram of the rest against it, then the cut where
       the cumulative count crosses the budget. The answer is exact to one bucket, costs no
       allocation and no comparator sort, and is recomputed twice a second (or immediately after a
       publish, because a publish renumbers every index).
       Distance is measured on the ground from the camera's own sub-point — `positionCartographic`
       rather than an ellipsoid solve, because Cesium maintains it in Columbus View too. */
    _airSelect(A,dt,now){
      A.pickAt=now; A.pickDue=false;
      const n=A.n, lng=A.lng, lat=A.lat, form=A.form, col=A.col, P=A.pts, B=A.bbs;
      if(!lng||!form||!col) return;
      /* release the previous set — and put its points back where they should be NOW, so an aircraft
         that has just stopped being a dart does not wait for its turn in the rolling sweep */
      for(let k=0;k<A.dartN;k++){
        const i=A.dart[k]; if(i>=n) continue;
        const pt=P.get(i); if(!pt) continue;
        pt.show=true; pt.position=this._airPos(A,i,dt);
      }
      A.dartN=0;
      const pr=this._airPixelRatio(), base=A.sizePx;
      /* the whole set can be answered without a scan: if even the largest relative size (1.75, the
         selected aircraft) is under the threshold, nobody is a dart — this is the low-zoom regime
         where the other engine draws dots too */
      if(!((A.maxSize||1)*base*pr>=AIR_DART_MIN_PX)){
        for(let k=0,L=B.length;k<L;k++){ const bb=B.get(k); if(bb) bb.show=false; } return; }
      let cl=0,cp=0;
      try{ const c=this._camera.positionCartographic;
           cl=Cesium.Math.toDegrees(c.longitude); cp=Cesium.Math.toDegrees(c.latitude); }catch(_){}
      const kx=Math.max(0.05,Math.cos(cp*D2R));   /* a degree of longitude is shorter off the equator */
      const d2of=(i)=>{ let dx=lng[i]-cl; if(dx>180) dx-=360; else if(dx<-180) dx+=360;
                        dx*=kx; const dy=lat[i]-cp; return dx*dx+dy*dy; };
      const want=Math.min(AIR_DART_MAX,n);
      let thr2=Infinity;
      if(n>want){
        let maxD2=0;
        for(let i=0;i<n;i++){ const d=d2of(i); if(d>maxD2) maxD2=d; }
        const sc=(AIR_HIST-1)/Math.sqrt(maxD2||1);
        _airHist.fill(0);
        for(let i=0;i<n;i++){ let k=(Math.sqrt(d2of(i))*sc)|0; if(k>AIR_HIST-1) k=AIR_HIST-1; _airHist[k]++; }
        let cum=0,kt=0;
        for(;kt<AIR_HIST;kt++){ cum+=_airHist[kt]; if(cum>=want) break; }
        const thr=(Math.min(kt,AIR_HIST-1)+1)/sc; thr2=thr*thr;
      }
      let m=0;
      for(let i=0;i<n&&m<want;i++){
        if(d2of(i)>thr2) continue;
        if(!(form[i*2]*base*pr>=AIR_DART_MIN_PX)) continue;
        A.dart[m++]=i;
      }
      A.dartN=m;
      /* (#R379) the pool grows in PAIRS and the pairing never moves: rim first, then core, so
         index 2k is always the white outline of the aircraft whose body is at 2k+1. */
      const SP=planeSprites();
      while(B.length<m*2){
        B.add({ position:Cesium.Cartesian3.ZERO, image:SP.rim, imageId:AIR_RIM_ID,
                color:Cesium.Color.WHITE, rotation:0 });
        B.add({ position:Cesium.Cartesian3.ZERO, image:SP.core, imageId:AIR_CORE_ID,
                color:Cesium.Color.WHITE, rotation:0 });
      }
      const C=_airC, op=A.opacity;
      for(let k=0;k<m;k++){
        const i=A.dart[k], rim=B.get(k*2), core=B.get(k*2+1); if(!rim||!core) continue;
        rim.show=true; core.show=true;
        C.red=col[i*4]; C.green=col[i*4+1]; C.blue=col[i*4+2]; C.alpha=col[i*4+3]*op;
        core.color=C;
        C.red=1; C.green=1; C.blue=1; C.alpha=col[i*4+3]*op*AIR_RIM_ALPHA;
        rim.color=C;
        const sc=Math.max(1,form[i*2]*base)/AIR_GLYPH;
        core.scale=sc; rim.scale=sc;
        const pt=P.get(i); if(pt) pt.show=false;    /* one aircraft, one glyph */
      }
      for(let k=m*2,L=B.length;k<L;k++){ const bb=B.get(k); if(bb) bb.show=false; }
    }
    /* the extrapolated position of one aircraft, in the scratch Cartesian the caller must not keep */
    _airPos(A,i,dt){
      const alt=A.alt?A.alt[i]+(A.altv?A.altv[i]*dt:0):0;
      return Cesium.Cartesian3.fromDegrees(A.lng[i]+A.dlng[i]*dt, A.lat[i]+A.dlat[i]*dt, alt,
                                           this._globe.ellipsoid, _airP);
    }
    /* ── the mark's angle for a track, in radians, the way Cesium's own rotation means it ──────
       The sprite's top is drawn at (−sin angle, cos angle) in eye space, so `angle` is minus the
       atan2 of the direction the mark must run along.

       ⚠ (#R411) THAT DIRECTION IS NOT THE TRACK'S PROJECTED ONE — 「いや実際の飛行機の向きのまま
       にしろってこと。」 Projecting the track is the direction a decal lying on the ground would
       run, and a BillboardCollection sprite never foreshortens its shape, so squashing only the
       angle throws the reading away: js/aircraft-points.js carries the 400-aircraft measurement,
       where four aircraft in five ended up pointing within 20° of the horizon at the tilt the
       report was made at.

       ⚠ (#R434) …AND THIS ENGINE STOPS HERE WHILE THE OTHER ONE GOES FURTHER, WHICH IS A PROPERTY
       OF THE PRIMITIVE. 「傾けてるのに上から見たときとおなじとかあほかボケ。」 The MapLibre layer
       now draws the whole 2×2 — the plan-form lying in the aircraft's horizontal plane, angle AND
       foreshortening — because it samples a distance field through an inverse matrix and a matrix
       can shear. A billboard cannot: BillboardCollectionVS sizes an axis-aligned quad and THEN
       rotates it, so every image it can draw is (rotation × diagonal), while the image of a ground
       plane is (diagonal × rotation). Those two families meet only where the rotation is a multiple
       of a right angle. Measured on the drawn mark's own axes — the wingspan against the fuselage,
       which are square in the artwork:

           pitch                 0°      30°      60°      78°
           out of square       0.0°     8.2°    36.9°    66.5°     (track 045°)
           worst over track    0.0°     8.2°    35.2°    59.7°

       At 78° that is not a rounding error, it is most of the shape. Drawing (rotation × diagonal)
       anyway would put a full-size aeroplane along the horizon, which is exactly what #R401 was
       rejected for, so this engine keeps the honest half it CAN express and js/aircraft-points.js
       says the same thing in its header. Making Cesium agree needs a different primitive, not a
       different angle.

       So what is taken from the camera is its ROTATION and not its tilt. The screen derivative of a
       world direction d is exact for a pinhole camera: with the eye-space coordinates a = v·right,
       b = v·up, f = v·direction of the aircraft, and da/db/df the same dots for d, it is
       (da·f − a·df, db·f − b·df) — the quotient rule on (a/f, b/f), whose 1/f² is a positive
       common factor and so cannot move an angle. Dropping the second term is the orthographic
       shortcut, and it is wrong by up to eighteen degrees for a direction that points along the
       view at the edge of a tilted frame, which is precisely the flight-simulator view. Feeding
       that derivative the aircraft's own EAST and NORTH gives the local ground→screen Jacobian
       M = [E N]; atan2(E.y − N.x, E.x + N.y) is the rotation of its polar factor, i.e. M with the
       tilt's anisotropic squash divided out, and the mark then runs along (sin(track − θ),
       cos(track − θ)) — the reported track on a north-up view, turned with the view, unmoved by
       tilt. It is the same rotation the MapLibre shader computes from three projections, and
       (#R434) that shader now multiplies the squash back in; see the note below for why this one
       cannot.

       In SCENE3D east and north come from the aircraft's own local horizontal frame
       (up = p̂, east = ẑ×p̂, north = up×east). In Columbus View the scene is a conformal Mercator
       plane whose axes are (height, easting, northing), and conformality is what makes east and
       north there simply (0,1,0) and (0,0,1) with no latitude term; the aircraft's position in THAT
       space is Cesium's to compute, not ours, so that branch uses the orthographic form. */
    _airHeading(p,track){
      const cam=this._camera, R=cam.rightWC, U=cam.upWC, F=cam.directionWC, E=cam.positionWC;
      const mode=this._scene.mode;
      let ex,ey,ez,nx,ny,nz,persp=true;
      if(mode===Cesium.SceneMode.SCENE2D||mode===Cesium.SceneMode.COLUMBUS_VIEW){
        ex=0; ey=1; ez=0; nx=0; ny=0; nz=1; persp=false;
      }else{
        const m=Math.sqrt(p.x*p.x+p.y*p.y+p.z*p.z)||1;
        const ux=p.x/m, uy=p.y/m, uz=p.z/m;
        ex=-uy; ey=ux; ez=0; const eh=Math.sqrt(ex*ex+ey*ey);
        if(eh<1e-9){ ex=1; ey=0; }else{ ex/=eh; ey/=eh; }
        nx=-uz*ey; ny=uz*ex; nz=ux*ey-uy*ex;
      }
      let a=0,b=0,f=0;
      if(persp){
        const vx=p.x-E.x, vy=p.y-E.y, vz=p.z-E.z;
        a=vx*R.x+vy*R.y+vz*R.z; b=vx*U.x+vy*U.y+vz*U.z; f=vx*F.x+vy*F.y+vz*F.z;
      }
      /* the screen delta of one world direction — orthographic when there is no perspective term */
      const sx=(dx,dy,dz)=>{ const da=dx*R.x+dy*R.y+dz*R.z; if(!persp) return da;
        return da*f-a*(dx*F.x+dy*F.y+dz*F.z); };
      const sy=(dx,dy,dz)=>{ const db=dx*U.x+dy*U.y+dz*U.z; if(!persp) return db;
        return db*f-b*(dx*F.x+dy*F.y+dz*F.z); };
      const Ex=sx(ex,ey,ez), Ey=sy(ex,ey,ez), Nx=sx(nx,ny,nz), Ny=sy(nx,ny,nz);
      const rx=Ex+Ny, ry=Ey-Nx;
      /* A degenerate frame (the aircraft exactly at the eye) leaves the mark on the reported track
         rather than on a NaN, which would take the whole billboard with it. */
      const th=(rx*rx+ry*ry>1e-24)?Math.atan2(ry,rx):0;
      return th-track;
    }
    /* Cesium scales pixelSize and billboard size by czm_pixelRatio, exactly as the MapLibre layer
       multiplies by u_pxRatio — so the SAME sizePx means the same device pixels on both engines,
       and the AIR_DART_MIN_PX comparison is against the same number the other engine's shader uses.
       `scene.pixelRatio` IS czm_pixelRatio (it reads frameState.pixelRatio), but it is marked
       private in Cesium's own docs; the fallback is what keeps a rename from silently turning the
       threshold into nonsense, and devicePixelRatio is what this engine's resolutionScale is
       derived from anyway. */
    _airPixelRatio(){
      let pr=0; try{ pr=this._scene.pixelRatio; }catch(_){}
      if(!(pr>0)){ try{ pr=window.devicePixelRatio||1; }catch(_){ pr=1; } }
      return Math.max(1,Math.min(3,pr));
    }
    /* ── one tick of motion ───────────────────────────────────────────────────────────────────
       `full` (a publish) sweeps every aircraft; an ordinary tick spends AIR_POINT_BUDGET on a
       rolling window of the points and refreshes ALL of the oriented set. */
    _airMove(A,dt,full){
      const P=A.pts, B=A.bbs, n=A.n, form=A.form;
      /* (#R379) the rim rides the core exactly — same position, same screen angle, computed once.
         ⚠ `_airPos` hands back a scratch Cartesian3 and `Billboard.position` CLONES it, so giving
         the same object to both is safe (the same is true of the colour scratch in _airStyle). */
      for(let k=0;k<A.dartN;k++){
        const i=A.dart[k], rim=B.get(k*2), core=B.get(k*2+1); if(!rim||!core) continue;
        const p=this._airPos(A,i,dt);
        const rot=this._airHeading(p,form?form[i*2+1]:0);
        core.position=p; core.rotation=rot;
        rim.position=p; rim.rotation=rot;
      }
      const take=full?n:Math.min(n,AIR_POINT_BUDGET);
      let c=full?0:A.cursor;
      for(let k=0;k<take;k++){
        if(c>=n) c=0;
        const i=c++;
        const pt=P.get(i); if(!pt) continue;
        /* ⚠ the full sweep positions HIDDEN points too. A point under a dart is not drawn, but it
           is one reselection away from being drawn, and a point that has never been positioned
           sits at the ellipsoid's centre — so "hidden" must never mean "stale". Between publishes
           the budget skips them (they cannot be seen) and _airSelect refreshes them at the moment
           it hands them back. */
        if(!full&&!pt.show) continue;
        pt.position=this._airPos(A,i,dt);
      }
      A.cursor=(c>=n)?0:c;
    }
    _airStep(){
      const all=this._air; if(!all) return;
      const sc=this._scene;
      if(!sc||(sc.isDestroyed&&sc.isDestroyed())){ this._airHalt(); return; }
      const now=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
      const camMoved=this._airCamMoved();
      let live=false, moved=false;
      for(const id of Object.keys(all)){
        const A=all[id]; if(!A.pts) continue;
        const on=!!(A.visible&&A.n);
        A.pts.show=on; A.bbs.show=on;
        const full=A.fresh; A.fresh=false;
        if(!on) continue;
        live=true;
        if(A.styleDirty) this._airStyle(A);
        /* ⚠ CAPPED — the same three seconds js/aircraft-points.js's u_dt is clamped to, and once
           it is reached dt stops changing, which is also how this loop knows nothing moved. */
        const dt=Math.max(0,Math.min(AIR_EXTRAP_MAX_S,(now-A.t0)/1000));
        /* ⚠ THE THROTTLE DELAYS A RESELECTION, IT DOES NOT CANCEL ONE. Asking "did the camera move
           THIS tick" alone loses the last half second of a fly-to: the camera stops, the flag goes
           false for good, and the dart set stays the one that was right 500 ms before the move
           ended. So motion ARMS the reselection and the throttle only decides when it runs. */
        if(camMoved) A.pickWanted=true;
        if(A.pickDue||(A.pickWanted&&(now-A.pickAt)>AIR_PICK_MS)){
          A.pickWanted=false; this._airSelect(A,dt,now); moved=true; }
        /* ⚠ …AND WHEN THE CAMERA TURNS. A dart's `rotation` is a SCREEN angle, so it is a function
           of the view as much as of the track. Once dt has hit its cap, dt stops being a reason to
           re-walk the fleet — and without this clause a camera turned after that would leave every
           dart pointing where its track pointed at the moment the data arrived. */
        if(full||dt!==A.lastDt||camMoved){ A.lastDt=dt; this._airMove(A,dt,full); moved=true; }
      }
      if(!live){ this._airHalt(); return; }
      if(moved) try{ sc.requestRender&&sc.requestRender(); }catch(_){}
    }
    /* Has the VIEW changed since the last tick? Asked once per tick rather than once per cloud,
       and answered from the camera's own vectors so a rotation in place counts as a change and a
       zoom that only rescales does not go unnoticed either (the eye moves). A still camera is the
       ordinary case, and this is what lets it skip both the reselection and the sweep. */
    _airCamMoved(){
      const c=this._camera, p=c.positionWC, r=c.rightWC, d=c.directionWC;
      let s=this._airCam;
      if(!s){ s=this._airCam=new Float64Array(9); s[0]=NaN; }
      if(s[0]===p.x&&s[1]===p.y&&s[2]===p.z&&s[3]===r.x&&s[4]===r.y&&s[5]===r.z&&
         s[6]===d.x&&s[7]===d.y&&s[8]===d.z) return false;
      s[0]=p.x; s[1]=p.y; s[2]=p.z; s[3]=r.x; s[4]=r.y; s[5]=r.z; s[6]=d.x; s[7]=d.y; s[8]=d.z;
      return true;
    }
    /* ⚠ A TIMER, NOT scene.preRender. requestRenderMode is on, so preRender fires only when a frame
       is actually drawn — a listener that animates without asking for the next frame would stop the
       instant nothing else was rendering, and one that always asks would defeat the mode entirely.
       The timer asks for a frame only when something moved, so an idle fleet costs nothing. */
    _airPump(){
      if(this._airTimer) return;
      this._airTimer=everyTick('cesium-engine:air-step:'+this._vid,AIR_TICK_MS,()=>{ try{ this._airStep(); }catch(_){} });
    }
    _airHalt(){ if(this._airTimer){ stopTick(this._airTimer); this._airTimer=0; } }
    /* the batched pick projection. The contract speaks mercator + metres because that is what the
       MapLibre layer holds; here it is turned back into lng/lat, which is what Cesium speaks. */
    projectMercAlt(xy){
      try{
        if(!xy) return null;
        const n=(xy.length/3)|0, out=new Float32Array(n*2), D2R=Math.PI/180;
        for(let i=0;i<n;i++){
          const lng=xy[i*3]*360-180;
          const lat=(2*Math.atan(Math.exp((0.5-xy[i*3+1])*2*Math.PI))-Math.PI/2)/D2R;
          const w=this.projectAltitude({lng,lat},xy[i*3+2]);
          if(w){ out[i*2]=w.x; out[i*2+1]=w.y; } else { out[i*2]=NaN; out[i*2+1]=NaN; }
        }
        return out;
      }catch(_){ return null; }
    }
    projectAltitude(ll,alt){
      try{
        const c=normLngLat(ll);
        const p=Cesium.Cartesian3.fromDegrees(c.lng,c.lat,+alt||0);
        const w=Cesium.SceneTransforms.worldToWindowCoordinates
          ? Cesium.SceneTransforms.worldToWindowCoordinates(this._scene,p)
          : Cesium.SceneTransforms.wgs84ToWindowCoordinates(this._scene,p);
        return w?{x:w.x,y:w.y}:null;
      }catch(_){ return null; }
    }
    /* (map-next) the same question as js/geo-engine.js onSurface: does the pick ray from this pixel meet the globe
       (or the ellipsoid under it)? `_pickLngLat` answers null exactly when it does not. */
    onSurface(pt){
      try{ const p=Array.isArray(pt)?{x:+pt[0],y:+pt[1]}:{x:+pt.x,y:+pt.y}; return !!this._pickLngLat(p); }catch(_){ return null; }
    }
    unproject(pt){
      const p=Array.isArray(pt)?{x:pt[0],y:pt[1]}:pt;
      const ll=this._pickLngLat(p);
      return ll?Object.assign(ll,{ toArray:()=>[ll.lng,ll.lat] }):{lng:0,lat:0,toArray:()=>[0,0]};
    }
    terrainElevation(ll){
      try{ const c=normLngLat(ll);
        const h=this._globe.getHeight(Cesium.Cartographic.fromDegrees(c.lng,c.lat));
        return isFinite(h)?h:null; }catch(_){ return null; }
    }
    getBoundsLL(){
      try{
        const r=this._camera.computeViewRectangle(this._globe.ellipsoid);
        if(r) return { west:Cesium.Math.toDegrees(r.west), south:Cesium.Math.toDegrees(r.south),
                       east:Cesium.Math.toDegrees(r.east), north:Cesium.Math.toDegrees(r.north) };
      }catch(_){}
      const c=this.getCenter(), z=this.getZoom();
      const d=180/Math.pow(2,Math.max(0,z));
      return { west:c.lng-d, east:c.lng+d, south:Math.max(-85,c.lat-d), north:Math.min(85,c.lat+d) };
    }
    getBounds(){
      const b=this.getBoundsLL();
      return { getWest:()=>b.west, getEast:()=>b.east, getSouth:()=>b.south, getNorth:()=>b.north,
               getNorthEast:()=>({lng:b.east,lat:b.north}), getSouthWest:()=>({lng:b.west,lat:b.south}),
               getNorthWest:()=>({lng:b.west,lat:b.north}), getSouthEast:()=>({lng:b.east,lat:b.south}),
               toArray:()=>[[b.west,b.south],[b.east,b.north]] };
    }
    witnessObjects(source,readers,ids){
      const sources=readers.map(({id})=>this._layerById.get(id)?.ds);
      return this._vec.witnessObjects(sources,ids,()=>this._scene.requestRender());
    }
    queryRenderedFeatures(geom,opts){
      const out=[];
      try{
        const layerFilter=opts&&opts.layers?new Set(opts.layers):null;
        const pts=[];
        if(!geom){ pts.push(new Cesium.Cartesian2(this._canvasW()/2,this._canvasH()/2)); }
        else if(Array.isArray(geom)&&typeof geom[0]==='number') pts.push(new Cesium.Cartesian2(geom[0],geom[1]));
        else if(Array.isArray(geom)&&Array.isArray(geom[0])){
          /* a box query — sample its corners and centre, which is what a pick can do */
          const [a,b]=geom;
          const xs=[a[0],(a[0]+b[0])/2,b[0]], ys=[a[1],(a[1]+b[1])/2,b[1]];
          xs.forEach(x=>ys.forEach(y=>pts.push(new Cesium.Cartesian2(x,y))));
        } else if(geom&&geom.x!=null) pts.push(new Cesium.Cartesian2(geom.x,geom.y));
        const seen=new Set();
        for(const p of pts){
          let picks=[]; try{ picks=this._scene.drillPick(p,8)||[]; }catch(_){}
          for(const pk of picks){
            const ent=pk&&pk.id;
            const eid=ent&&ent.id;
            if(typeof eid!=='string') continue;
            const layerId=eid.split('/')[0];
            if(layerFilter&&!layerFilter.has(layerId)) continue;
            if(seen.has(eid)) continue; seen.add(eid);
            const rec=this._layerById.get(layerId); if(!rec) continue;
            out.push({ layer:{ id:layerId, type:rec.def.type, source:rec.def.source },
                       source:rec.def.source, sourceLayer:rec.def['source-layer'],
                       properties:(ent.properties&&ent.properties.getValue)?ent.properties.getValue(Cesium.JulianDate.now()):(ent.properties||{}),
                       /* the FEATURE's id, not the entity's — `setFeatureState({source,id},…)` is
                          how the app highlights what was picked, and it needs the former */
                       id:ent.__fid, geometry:null, __entity:ent });
          }
        }
      }catch(_){}
      return out;
    }
    querySourceFeatures(id,params){
      const rec=this._sources.get(id); if(!rec) return [];
      if(rec.type==='geojson') return ((rec.data&&rec.data.features)||[]).slice();
      if(rec.type==='vector'&&rec.vt){
        const all=rec.vt.current(this.getBoundsLL(),this.getZoom());
        const sl=params&&params.sourceLayer;
        return sl?all.filter(f=>f.sourceLayer===sl):all;
      }
      return [];
    }

    /* ── scene furniture ───────────────────────────────────────────────────── */
    setTerrain(t){
      this._terrainSpec=t||null;
      try{
        if(!t){ this._scene.terrainProvider=new Cesium.EllipsoidTerrainProvider(); }
        else{
          const src=this._sources.get(t.source);
          if(src) this._dem.configure(src.spec);
          this._scene.terrainProvider=CL().makeTerrainProvider(Cesium,this._dem,
            { maxzoom:(src&&src.spec&&src.spec.maxzoom), exaggeration:(t.exaggeration==null?1:t.exaggeration),
              samples:this.opts.terrainSamples||129 });
        }
        this._globe.depthTestAgainstTerrain=false;
        this._scene.requestRender();
        /* (#R181) three subscribers wait on this — the 3-D aircraft refresh, drone-nav and
           volume3d all re-place things that sit ON the ground when the ground changes */
        this.fire('terrain',{terrain:this._terrainSpec});
        return true;
      }catch(_){ return false; }
    }
    getTerrain(){ return this._terrainSpec; }
    setSky(s){
      try{
        /* (#R181) KEEP THE SPEC, not just its effect. Cesium's atmosphere is parameterised by
           brightness/hue/saturation shifts, so setSky can only carry a MapLibre sky across
           approximately — and `getSky` used to answer `{}`, i.e. "there is a sky", losing what
           it was. flight-sim.js reads getSky() to put the sky BACK after a flight
           (js/flight-sim.js: `prevView.sky = GE().scene.getSky()`), so on this engine the
           restore replaced the sky with an empty one. Store what was asked for and hand it
           back; the approximation stays in how it is APPLIED. */
        this._skySpec=(s===false)?null:(s||null);
        if(s===null||s===false){ this._scene.skyAtmosphere.show=false; return; }
        /* (layer-click-polish) `atmosphere-blend: 0` is the app saying «no air» (js/theme-sky.js `_airOn`: the
           Map basemap, or a row that declares `noAir`). MapLibre multiplies its halo by it; Cesium has no
           blend, so zero switches its two airs off and anything else puts them back. */
        const noAir=s&&s['atmosphere-blend']===0;
        this._globe.showGroundAtmosphere=!noAir;
        this._scene.skyAtmosphere.show=!noAir;
        try{ this._scene.requestRender(); }catch(_){}
        if(noAir) return;
        /* MapLibre's sky spec names a horizon and a fog colour; Cesium's atmosphere
           is parameterised by brightness/hue/saturation shifts, so the colour is
           carried across as a brightness shift rather than pretended to be exact. */
        const c=S().parseColor(s&&(s['sky-color']||s['horizon-color']));
        if(c) this._scene.skyAtmosphere.brightnessShift=Math.max(-1,Math.min(1,(c.r+c.g+c.b)/3-0.5));
      }catch(_){}
    }
    getSky(){ try{ return (this._scene.skyAtmosphere.show||this._skySpec)?(this._skySpec||{}):null; }catch(_){ return null; } }   /* a spec with blend 0 hides the air and is still a sky */
    setLight(l){
      try{
        /* MapLibre `light` is a lighting model for extrusions; Cesium's equivalent
           knob that is actually visible here is globe lighting. */
        this._globe.enableLighting=!!(l&&l.anchor==='map'&&l.intensity>0);
        this._scene.requestRender();
      }catch(_){}
    }
    addImage(id,img){ if(this._images[id]) return false; this._images[id]=img; return true; }
    hasImage(id){ return !!this._images[id]; }
    removeImage(id){ delete this._images[id]; }
    addProtocol(name,fn){ PROTOCOLS[name]=fn; return true; }

    /* ── the rest of the surface ───────────────────────────────────────────── */
    resize(){ try{ this._widget.resize(); this._applyFov(); this._scene.requestRender(); this.fire('resize',{}); }catch(_){} }
    triggerRepaint(){ try{ this._scene.requestRender(); }catch(_){} }
    getCanvas(){ return this._widget.canvas; }

    _leftViewportInset(){ return Math.max(0,this._padding.left-this._padding.right); }
    setPadding(p){
      const previous=this._leftViewportInset();
      this._padding=Object.assign({},this._padding,p);
      const extra=this._leftViewportInset();
      if(extra===previous) return;
      // Extend the symmetric viewport to the right so the optical centre moves by half
      // the left inset. Cesium renders and picks against the same canvas coordinates.
      this._widget.canvas.parentElement.style.width=extra?'calc(100% + '+extra+'px)':'';
      this._container.style.overflowX=extra?'clip':'';
      this.resize();
    }
    /* (layer-click-polish) maplibre's `redraw()`: one SYNCHRONOUS frame, for a page whose rAF is stopped (a hidden tab) — postRender fires 'render' inside it */
    /* draw NOW, from the document as it is: style changes made this task (setPaint, setLayout) are applied on the next animation frame, so a synchronous draw without this flush would show the previous document — the frame comparison in js/render-witness.js read an unchanged picture for a surface it had just made transparent */
    redraw(){ try{ if(this._dirty&&this._dirty.size) this._flush(); this._scene.render(); }catch(_){} return this; }
    /* ══ THE FRAME'S OWN COST — the Cesium half of `render.instrumentFrames` / `sceneStats` ═══════
       MapLibre answered these from #R225; this adapter answered nothing, so `?perf=1` on the globe
       fell back to the frame interval (which a throttled tab makes a liar) and said "n/a" for the
       scene. The analogue of MapLibre's `_render` is `scene.render`: the CesiumWidget calls it once
       per frame it actually draws (requestRenderMode), so wrapping it ONCE times exactly the work
       the engine did for that frame — CPU submit time, not GPU time (the GPU runs behind it).
       ⚠ Never unwrapped, for the reason geo-engine.js gives for the MapLibre wrapper: a second
       wrapper would time the first. */
    instrumentFrames(cb){
      try{
        if(typeof cb!=='function') return false;
        const sc=this._scene; if(!sc||typeof sc.render!=='function') return false;
        if(!this.__frameSinks){
          const sinks=this.__frameSinks=[]; const orig=sc.render;
          sc.render=function(){ const t0=performance.now(); const r=orig.apply(this,arguments);
            const dt=performance.now()-t0; for(const f of sinks){ try{ f(dt); }catch(_){} } return r; };
        }
        this.__frameSinks.push(cb); return true;
      }catch(_){ return false; }
    }
    /* what the engine is being asked to draw, in the shape js/perf-hud.js reads. `tiles` are the
       globe surface tiles drawn this frame and `tilesHeld` the ones kept in the replacement queue;
       both come from Cesium's private surface object, so when it is not there they answer null
       (NOT 0 — "unknown" must not read as "nothing"), and `tilesVia` says which it was. The 3D
       Tiles and vector-tile numbers have no slot in the MapLibre shape, so they ride in `extra`. */
    sceneStats(){
      try{
        const S=this._layers||[]; const all=S.map(l=>l.def.id);
        const ids=S.filter(l=>!(l.def.layout&&l.def.layout.visibility==='none')).map(l=>l.def.id);
        let tiles=null,held=null,coarserTerrainTiles=null,via='unknown';
        try{ const sf=this._globe&&this._globe._surface;
          if(sf&&sf._tilesToRender){ tiles=sf._tilesToRender.length; via='private';
            coarserTerrainTiles=sf._tilesToRender.reduce((n,tile)=>n+(tile.data?.terrainData?.intMapSourceLevels?1:0),0);
            if(sf._tileReplacementQueue&&sf._tileReplacementQueue.count!=null) held=sf._tileReplacementQueue.count; } }catch(_){}
        const sets=this._tilesets?[...this._tilesets.values()]:[];
        const extra={ coarserTerrainTiles, tilesets:sets.length,
          tilesetTiles:sets.reduce((n,t)=>n+((t.ts&&t.ts.statistics&&t.ts.statistics.numberOfTilesWithContentReady)||0),0),
          tilesetTriangles:sets.reduce((n,t)=>n+((t.ts&&t.ts.statistics&&t.ts.statistics.numberOfTrianglesSelected)||0),0),
          tilesetBytes:sets.reduce((n,t)=>n+((t.ts&&t.ts.totalMemoryUsageInBytes)||0),0),
          maxFeaturesPerLayer:this._maxFeatures, maxLabels:this._maxLabels,
          frameNo:this._frameNo };
        return { layers:all.length, visible:ids.length, sources:this._sources.size, tiles, tilesHeld:held, tilesVia:via,
                 ids, allIds:all, via:'api', extra };
      }catch(_){ return null; }
    }
    /* ══ 3D TILES — a dataset the ENGINE owns, not a style layer ══════════════════════════════════
       Photogrammetry and city-model meshes are not features: they are a hierarchy of binary tiles
       whose level of detail, culling and memory Cesium already manages (Cesium3DTileset). Pushing
       them through the vector-tile → Entity path (cesium-vector-tiles.js) would throw that away, so
       a tileset is its own primitive, added to scene.primitives, and the style layers never see it.
       spec: { url, maximumScreenSpaceError?, heightOffset?, heightAnchor?:{lng,lat}, excludeBoxes?, cacheBytes?, opacity?, onReady?, onError? }  (placement: see _placeTileset)
       · maximumScreenSpaceError — the quality/cost knob (Cesium's default is 16; phones get a looser 24
         because the tile count, not the pixel count, is what they run out of).
       · heightOffset — metres added along the local up axis. 0 by default: the engine invents no
         correction. PLATEAU states ellipsoidal heights; js/plateau-cities.js passes each city's own geoid height (GSI).
       · cacheBytes — the tileset's own tile-memory budget, so a second dataset cannot grow without a
         bound (the terrain/imagery caches above are bounded the same way).
       Returns true when the request was accepted; the tileset arrives asynchronously and `onReady`
       / 'tileset' events say when. Same id again → replaced, never doubled. */
    addTileset(id,spec){
      try{
        if(!id||!spec||typeof spec.url!=='string') return false;
        if(this._tilesets.has(id)) this.removeTileset(id);
        const rec={ ts:null, spec:Object.assign({},spec), visible:true, error:null, gone:false };
        this._tilesets.set(id,rec);
        const bud=tilesetBudget();
        rec.start=()=>Cesium.Cesium3DTileset.fromUrl(spec.url,{
          maximumScreenSpaceError:spec.maximumScreenSpaceError!=null?spec.maximumScreenSpaceError:bud.sse,
          ...rec.budget,
          /* a tileset that is not looked at must not keep fetching */
          skipLevelOfDetail:true, dynamicScreenSpaceError:true
        }).then(ts=>{
          if(rec.gone||this._tilesets.get(id)!==rec){ try{ ts.destroy(); }catch(_){} return; }
          rec.ts=ts; ts.show=rec.visible;
          this._governTilesets(false);
          this._placeTileset(rec,{ heightOffset:spec.heightOffset, anchor:spec.heightAnchor, excludeBoxes:spec.excludeBoxes });
          this._scene.primitives.add(ts);
          try{ ts.allTilesLoaded.addEventListener(()=>{ try{ this.fire('tilesetidle',{id}); }catch(_){} }); }catch(_){}
          rec.baseSse=ts.maximumScreenSpaceError;
          try{ ts.loadProgress.addEventListener(()=>{ try{ this._governTilesets(); this._scene.requestRender(); }catch(_){} }); }catch(_){}
          this._scene.requestRender();
          try{ this.fire('tileset',{id}); }catch(_){}
          if(typeof spec.onReady==='function'){ try{ spec.onReady(ts); }catch(_){} }
        }).catch(e=>{
          rec.error=String(e&&e.message||e);
          this._governTilesets(false);
          if(typeof spec.onError==='function'){ try{ spec.onError(e); }catch(_){} }
        }).finally(()=>{ rec.starting=false; this._scheduleTilesets(); });
        this._scheduleTilesets();
        return true;
      }catch(_){ return false; }
    }
    _scheduleTilesets(){
      if(this._tilesetsScheduled) return;
      this._tilesetsScheduled=true;
      // Viewport and layer changes add and remove datasets together. Size the
      // full batch before Cesium receives the first set's constructor options.
      queueMicrotask(()=>{
        this._tilesetsScheduled=false;
        this._governTilesets(false);
        this._startQueuedTilesets();
      });
    }
    _startQueuedTilesets(){
      const records=[...this._tilesets.values()];
      let starting=records.some(rec=>rec.starting);
      for(const rec of records){
        if(!rec.start||!rec.visible) continue;
        // The old cache floor marks the point at which the next set should wait
        // for the closer requests already fetching their roots, until a load settles.
        if(starting && rec.budget.cacheBytes+rec.budget.maximumCacheOverflowBytes<16*1048576) continue;
        const start=rec.start;
        rec.start=null;
        rec.starting=true;
        starting=true;
        start();
      }
    }
    /* Cesium evicts unselected tiles. Every active or pending dataset shares
       the device's byte ceiling, so none of them starts with a full-device cache.
       Actual memory can temporarily exceed the allowance while visible tiles refine. */
    _governTilesets(adjust=true){
      const bud=tilesetBudget(), budget=bud.totalMiB*1048576;
      const records=[...this._tilesets.values()];
      if(!records.length) return;
      const camera=this._camera?.positionWC;
      const weights=records.map(rec=>{
        if(!rec.visible||rec.error) return 0;
        const sphere=rec.ts?.boundingSphere;
        if(sphere&&camera){
          return 1/(2000+Math.max(500,Cesium.Cartesian3.distance(camera,sphere.center)-sphere.radius));
        }
        return 1/2500;
      });
      const grants=distributeTilesetBytes(bud,weights);
      let total=0;
      records.forEach((rec,i)=>{
        const grant=grants[i];
        if(Number.isFinite(rec.spec.cacheBytes)) grant.cacheBytes=Math.max(0,Math.min(grant.cacheBytes,rec.spec.cacheBytes));
        rec.budget=grant;
        if(!rec.ts) return;
        rec.ts.cacheBytes=grant.cacheBytes;
        rec.ts.maximumCacheOverflowBytes=grant.maximumCacheOverflowBytes;
        total+=rec.ts.totalMemoryUsageInBytes||0;
      });
      if(!adjust) return;
      const active=weights.filter(Boolean).sort((a,b)=>a-b);
      const median=active[active.length>>1];
      for(const [i,rec] of records.entries()){
        if(!rec.ts||!rec.baseSse||!weights[i]) continue;
        if(total>budget){
          const step=weights[i]<median?1.5:1.25;
          rec.ts.maximumScreenSpaceError=Math.min(Math.max(rec.baseSse*4,bud.maxSse),rec.ts.maximumScreenSpaceError*step);
        }else if(total<budget*0.6 && rec.ts.maximumScreenSpaceError>rec.baseSse){
          rec.ts.maximumScreenSpaceError=Math.max(rec.baseSse,rec.ts.maximumScreenSpaceError/1.25);
        }
      }
    }
    /* WHERE A TILESET SITS: its vertical correction and the ground it must leave to a better dataset. Callable again at any
       time (the camera moved and the local geoid with it). o: { heightOffset?, anchor?:{lng,lat}, excludeBoxes?:[[w,s,e,n]…] }.
       · heightOffset — metres along the local up at `anchor` (default: the tileset's own centre). A tileset the size of the
         globe has no usable centre, so a caller that streams one passes the camera's position: the translation is one rigid
         vector, and over the tens of kilometres on screen its direction differs from the local up by well under a metre.
       · excludeBoxes — lng/lat boxes inside which this tileset draws nothing (Cesium clipping polygons), so a worldwide
         dataset does not paint over a city that has a better one. Needs WebGL2; where unsupported it is ignored and false is
         returned for it, so the caller can decline to open the worldwide set rather than double-draw. */
    _placeTileset(rec,o){
      const ts=rec&&rec.ts; if(!ts) return false; let clipOk=true;
      try{
        if(o.heightOffset!=null){
          let lng,lat,h=0;
          if(o.anchor&&isFinite(o.anchor.lng)&&isFinite(o.anchor.lat)){ lng=o.anchor.lng*D2R; lat=o.anchor.lat*D2R; }
          else{ const c=Cesium.Cartographic.fromCartesian(ts.boundingSphere.center); lng=c.longitude; lat=c.latitude; h=c.height; }
          if(o.heightOffset){ const a=Cesium.Cartesian3.fromRadians(lng,lat,h), b=Cesium.Cartesian3.fromRadians(lng,lat,h+o.heightOffset);
            ts.modelMatrix=Cesium.Matrix4.fromTranslation(Cesium.Cartesian3.subtract(b,a,new Cesium.Cartesian3())); }
          else ts.modelMatrix=Cesium.Matrix4.IDENTITY;
        }
      }catch(_){}
      try{
        if(o.excludeBoxes){
          if(o.excludeBoxes.length&&!(Cesium.ClippingPolygonCollection&&Cesium.ClippingPolygonCollection.isSupported(this._scene))) clipOk=false;
          else if(!o.excludeBoxes.length){ if(ts.clippingPolygons) ts.clippingPolygons=undefined; }
          else{
            const polys=o.excludeBoxes.map(([w,s,e,n])=>new Cesium.ClippingPolygon({ positions:Cesium.Cartesian3.fromDegreesArray([w,s,e,s,e,n,w,n]) }));
            ts.clippingPolygons=new Cesium.ClippingPolygonCollection({ polygons:polys });
          }
        }
      }catch(_){ clipOk=false; }
      try{ this._scene.requestRender(); }catch(_){}
      return clipOk;
    }
    placeTileset(id,o){ const rec=this._tilesets.get(id); return rec&&o?this._placeTileset(rec,o):false; }
    /* ══ A CLICK ON A BUILDING OF AN OPEN 3D TILESET → 'buildingpick' {tilesetId, properties, lngLat, point} ═══════════
       Cesium's own pick answers with a Cesium3DTileFeature for tiles that carry per-feature metadata (3D Tiles 1.1
       EXT_structural_metadata, or a b3dm batch table) — which all three datasets do (js/building-attrs.js lists the names, read
       off real tiles). The properties are handed over as a plain object so the card (js/building-info.js) never touches Cesium;
       a click on anything else fires 'buildingpickclear'. The picked building is tinted until the next pick, then put back. */
    _pickBuilding(pos,ev){
      let hit=null;
      try{
        /* drillPick, not pick: the topmost thing under the finger is often a place marker or a label, and the building is behind it */
        const pks=this._scene.drillPick(new Cesium.Cartesian2(pos.x,pos.y),12)||[];
        const pk=pks.find(x=>x&&typeof x.getProperty==='function'&&x.tileset&&typeof x.getPropertyIds==='function');
        if(pk){
          let tid=null; for(const [id,r] of this._tilesets){ if(r.ts===pk.tileset){ tid=id; break; } }
          if(tid){ const props={}; const ids=pk.getPropertyIds()||[];
            for(let i=0;i<ids.length&&i<300;i++){ try{ const v=pk.getProperty(ids[i]); if(v!==undefined&&typeof v!=='function') props[ids[i]]=v; }catch(_){} }
            hit={ tilesetId:tid, properties:props, lngLat:ev.lngLat, point:ev.point, feature:pk }; }
        }
      }catch(_){}
      this._unpaintBuilding();
      if(!hit){ try{ this.fire('buildingpickclear',{}); }catch(_){} return; }
      try{ const f=hit.feature; this._bldgSel={ feature:f, color:Cesium.Color.clone(f.color) }; f.color=Cesium.Color.fromCssColorString('#ffd60a').withAlpha(0.9); this._scene.requestRender(); }catch(_){}
      const out={ tilesetId:hit.tilesetId, properties:hit.properties, lngLat:hit.lngLat, point:hit.point };
      try{ this.fire('buildingpick',out); }catch(_){}
    }
    _unpaintBuilding(){ const s=this._bldgSel; this._bldgSel=null; if(!s) return; try{ s.feature.color=s.color; this._scene.requestRender(); }catch(_){} }
    clearBuildingPick(){ this._unpaintBuilding(); }
    removeTileset(id){
      const rec=this._tilesets.get(id); if(!rec) return false;
      rec.gone=true; this._tilesets.delete(id);
      this._scheduleTilesets();
      try{ if(rec.ts){ this._scene.primitives.remove(rec.ts); if(!rec.ts.isDestroyed()) rec.ts.destroy(); } }catch(_){}
      try{ this._scene.requestRender(); }catch(_){}
      return true;
    }
    setTilesetVisible(id,on){
      const rec=this._tilesets.get(id); if(!rec) return false;
      rec.visible=!!on; if(rec.ts) rec.ts.show=rec.visible;
      this._scheduleTilesets();
      try{ this._scene.requestRender(); }catch(_){} return true;
    }
    hasTileset(id){ return this._tilesets.has(id); }
    /* what one dataset is doing, for a caller deciding whether it is ready — null when unknown */
    tilesetInfo(id){
      const rec=this._tilesets.get(id); if(!rec) return null;
      const ts=rec.ts, st=ts&&ts.statistics;
      return { ready:!!ts, error:rec.error, visible:rec.visible,
               loaded:ts?ts.tilesLoaded:false,
               tilesReady:st?st.numberOfTilesWithContentReady:0, selected:st?st.selected:0,
               triangles:st?st.numberOfTrianglesSelected:0, bytes:ts?ts.totalMemoryUsageInBytes:0 };
    }
    getContainer(){ return this._container; }
    getCanvasContainer(){ return this._widget.canvas&&this._widget.canvas.parentNode; }
    isStyleLoaded(){ return this._loaded&&this._styleParsed; }
    styleParsed(){ return this._styleParsed; }
    /* (#R182) …and an inertial glide is an ease too. NOT a drag: the contract's
       `isAnimating()` exists to tell a gesture apart from a programmatic flight
       (js/geo-engine.js), which is also what MapLibre's isEasing() answers — true
       while the fling coasts, false while the finger is down. */
    isEasing(){ try{ return !!this._camera._currentFlight||!!(this._input&&this._input.isEasing()); }catch(_){ return false; } }
    stop(){ try{ this._camera.cancelFlight(); }catch(_){}
            try{ if(this._input) this._input.cancel(); }catch(_){} }
    /* (#R182) the eight gesture names now reach handlers that implement them, rather
       than Cesium's four enable flags — three of which had no counterpart at all
       (`keyboard`, `doubleClickZoom`, `boxZoom` were recorded and ignored) and two
       of which shared one flag, so turning the pinch off also killed the wheel. */
    cameraForBounds(b,o){ const v=this; if(!b) return null;
      const bb=normBounds(b); if(!bb) return null;
      const pad=(o&&o.padding)||0, padN=(typeof pad==='number')?pad:0;
      const W=Math.max(1,(v._container.clientWidth||v._canvasW())-v._leftViewportInset()-2*padN), H=Math.max(1,v._canvasH()-2*padN);
      const my=l=>Math.log(Math.tan(Math.PI/4+Math.max(-85,Math.min(85,l))*D2R/2));
      const myInv=y=>(2*Math.atan(Math.exp(y))-Math.PI/2)/D2R;
      /* (#R181) THE CENTRE OF A BOX ON A MAP IS THE MERCATOR MIDPOINT, not the mean of the
         two latitudes — the box is being fitted to a rectangle of Mercator PIXELS, which is
         exactly what the zoom two lines down is derived from, so taking the mean here left
         the centre and the zoom disagreeing about the same box. Measured against MapLibre
         for [[135,33],[141,37]]: 35.000 here, 35.024 there. Longitude is linear in Mercator
         x, so its mean is already the right answer. */
      /* (#R181) …and a box that goes the whole way round is 360° WIDE, not 0° wide.
         `wrapLng(east-west)` sends 360 to 0, which read as "no width at all" and quietly
         dropped the longitude constraint from the fit entirely. */
      let span=((bb.east-bb.west)%360+360)%360;
      if(span===0&&bb.east!==bb.west) span=360;
      const lat=myInv((my(bb.north)+my(bb.south))/2), lng=wrapLng(bb.west+span/2);
      /* the zoom at which the box fills the viewport, in the same Mercator pixels
         the range↔zoom mapping is written in */
      const dx=span/360, dy=Math.abs(my(bb.north)-my(bb.south))/(2*Math.PI);
      const zx=dx>0?Math.log2(W/(TILE*dx)):20, zy=dy>0?Math.log2(H/(TILE*dy)):20;
      let zoom=Math.min(zx,zy);
      /* ══ (#R181) ON A GLOBE, A RECTANGLE IS NOT A RECTANGLE ═══════════════════════════════
         The arithmetic above fits the box to a rectangle of Mercator pixels, which is exactly
         right on a plane and NOT right on a sphere: the far parts of the box are turned away
         from the eye, so they land further from the centre of the screen than a flat map says
         and fall outside it. Measured by projecting the box's own boundary after the fit,
         against MapLibre on the same viewport: [[-10,35],[30,60]] left 6% of the box off
         screen, [[135,33],[141,37]] 0.6%, [[2,48],[3,49]] 0.2%.
         So when the scene really is a sphere, ask the sphere. With the eye at distance d from
         the centre of the Earth above the fit centre, a surface point whose unit vector in the
         centre's east/north/up frame is (e,n,u) sits at screen offsets R·e/(d−R·u) and
         R·n/(d−R·u); requiring both to stay inside the frustum gives, for each point,
             d ≥ R·u + R·max(|e|/tanX, |n|/tanY)
         and the fit is the largest of those over the boundary. Closed form — no search — and
         it is the SAME transcription, not a second one: for a small box u→1 and it reduces
         algebraically to the Mercator expression above, which is why the two agree to 0.001
         of a zoom level on a city-sized box and part company only where the curve matters. */
      try{
        if(v._scene.mode===Cesium.SceneMode.SCENE3D){
          const tanY0=Math.tan(ML_FOVY/2), cw=v._canvasW(), ch=v._canvasH();
          const tanX=tanY0*(W/ch), tanY=tanY0*(H/ch);
          void cw;
          const cLat=lat*D2R, cLng=lng*D2R;
          const sinC=Math.sin(cLat), cosC=Math.cos(cLat);
          let need=R_EARTH;
          const consider=(lngDeg,latDeg)=>{
            const la=latDeg*D2R, dl=(lngDeg*D2R)-cLng;
            const cosLa=Math.cos(la), sinLa=Math.sin(la);
            const e=cosLa*Math.sin(dl);
            const n=cosC*sinLa-sinC*cosLa*Math.cos(dl);
            const u=sinC*sinLa+cosC*cosLa*Math.cos(dl);
            const d=R_EARTH*u+R_EARTH*Math.max(Math.abs(e)/tanX,Math.abs(n)/tanY);
            if(d>need) need=d;
          };
          const N=24;
          for(let i=0;i<=N;i++){
            const t=i/N, lo=bb.west+span*t;
            consider(lo,bb.south); consider(lo,bb.north);
            const la=bb.south+(bb.north-bb.south)*t;
            consider(bb.west,la); consider(bb.west+span,la);
          }
          const range=need-R_EARTH;
          if(range>0){ const zs=v.zoomFor(lat,range); if(isFinite(zs)) zoom=Math.min(zoom,zs); }
        }
      }catch(_){}
      zoom=Math.max(v.minZoomAt(lat),Math.min(v._maxZoom,zoom));
      return { center:{lng,lat}, zoom, bearing:(o&&o.bearing)||0, pitch:(o&&o.pitch)||0 };
    }
    setGesture(name,on){
      if(this._input){ const ok=this._input.set(name,on); if(ok) this._gestures[name]=!!on; return ok; }
      const c=this._scene.screenSpaceCameraController;
      const map={ dragPan:'enableTranslate', dragRotate:'enableRotate', scrollZoom:'enableZoom',
                  touchZoomRotate:'enableZoom', keyboard:null, doubleClickZoom:null,
                  boxZoom:null, touchPitch:'enableTilt' };
      const k=map[name];
      if(k===undefined) return false;
      if(k===null){ this._gestures[name]=!!on; return true; }
      try{ c[k]=!!on; this._gestures[name]=!!on; return true; }catch(_){ return false; }
    }
    setZoomRate(r,wheel){ return this._input?this._input.setZoomRate(r,wheel):false; }
    setCursor(c){ try{ const cv=this._widget.canvas; if(cv) cv.style.cursor=c||''; }catch(_){} }
    destroy(){
      if(this._destroyed) return; this._destroyed=true;
      /* The shared clock and timer wheel outlive the scene. Their closures otherwise keep
         this entire view, including decoded terrain and vector sources, reachable forever. */
      try{ if(this._skyTick) stopTick(this._skyTick); this._skyTick=null; }catch(_){}
      try{ this._airHalt(); }catch(_){}
      try{ if(this._timeOff) this._timeOff(); this._timeOff=null; }catch(_){}
      this._settleTok=(this._settleTok||0)+1;
      clearTimeout(this._settleTimer); clearTimeout(this._moveEndTimer);
      try{ for(const id of [...this._tilesets.keys()]) this.removeTileset(id); }catch(_){}
      try{ if(this._dem) this._dem.destroy(); }catch(_){}
      try{ for(const rec of this._sources.values()) if(rec.vt) rec.vt.destroy(); this._sources.clear(); }catch(_){}
      try{ if(this._ro) this._ro.disconnect(); }catch(_){}
      try{ if(this._input) this._input.destroy(); this._input=null; }catch(_){}
      try{ if(this._ssHandler) this._ssHandler.destroy(); }catch(_){}
      /* (#R181) the DOM half of the pointer stream comes off with it — a sub-view that is
         closed and reopened would otherwise leave a listener firing at a dead scene */
      try{ const cv=this._widget&&this._widget.canvas;
           if(cv&&this._domEvs) this._domEvs.forEach(([n,fn])=>cv.removeEventListener(n,fn));
           this._domEvs=null; }catch(_){}
      try{ this._dsDisplay.destroy(); }catch(_){}
      try{ this._widget.destroy(); }catch(_){}
    }
  }

  /* (#R182) `orbitPosition` lived here — a second copy of the eye-position solve, kept so the
     animated path could compute a destination without going through the instant one. It was
     the reason the two paths could disagree, and they did (see setCamera). The animated path
     now flies to the camera the INSTANT path produces, so there is nothing left to keep in
     step and the copy is gone. The formula it held is still written out above `_hpr`, which is
     where it is read BACKWARDS. */
  function dsList(coll){ const out=[]; for(let i=0;i<coll.length;i++) out.push(coll.get(i)); return out; }

  return CesiumView;
  }

  /* ── shared helpers (no Cesium needed) ─────────────────────────────────────── */
  /* every one of these is INSIDE the IIFE on purpose: js/ has zero top-level
     declarations by design (#R169, re-verified by tests/layer-boot-graph-checks.test.mjs (#R175) on
     every commit) — that property is what made the #R175 conversion to ES modules
     incapable of changing a name resolution, and it holds for new files too. */
  function wrapLng(v){ return ((v+180)%360+360)%360-180; }
  function normBounds(b){
    try{
      if(!b) return null;
      if(Array.isArray(b)&&b.length===2&&Array.isArray(b[0]))
        return { west:+b[0][0], south:+b[0][1], east:+b[1][0], north:+b[1][1] };
      if(Array.isArray(b)&&b.length===4) return { west:+b[0], south:+b[1], east:+b[2], north:+b[3] };
      if(typeof b.getWest==='function')
        return { west:b.getWest(), south:b.getSouth(), east:b.getEast(), north:b.getNorth() };
      if(b.west!=null) return { west:+b.west, south:+b.south, east:+b.east, north:+b.north };
    }catch(_){}
    return null;
  }
  function normLngLat(c){
    if(!c) return {lng:0,lat:0};
    if(Array.isArray(c)) return {lng:+c[0],lat:+c[1]};
    if(c.lng!=null) return {lng:+c.lng,lat:+c.lat};
    if(c.lon!=null) return {lng:+c.lon,lat:+c.lat};
    return {lng:0,lat:0};
  }
  function normaliseFC(d){
    if(!d||typeof d!=='object') return {type:'FeatureCollection',features:[]};
    if(d.type==='FeatureCollection') return d;
    if(d.type==='Feature') return {type:'FeatureCollection',features:[d]};
    return {type:'FeatureCollection',features:[]};
  }
  function kindOf(type){
    if(type==='raster'||type==='hillshade'||type==='color-relief'||type==='heatmap') return 'imagery';
    if(type==='background') return 'background';
    if(type==='fill'||type==='line'||type==='circle'||type==='symbol'||type==='fill-extrusion') return 'vector';
    return 'unsupported';
  }

  /* ══ THE ADAPTER ═════════════════════════════════════════════════════════════
     The same object js/geo-engine.js's makeMapLibreAdapter returns, method for
     method, so engineFacade can bind either one and no call site can tell. Where
     Cesium genuinely cannot answer, the method says NO (returns false/null) —
     never a value that looks like a yes. */
  /** @type {import('../types/geo-engine').GeoEngineCapabilities} */ const CESIUM_CAPS={ engine:'cesium', globe:true, flat:true, terrain3d:true, freeCamera:true, pitchBeyond90:true,
    rasterLayers:true, vectorLayers:true, geojson:true, terrainElevation:true, markers:true, opacity:true,
    projection:true, extrusion3d:true, solid3d:false, orbit3d:true,
    /* (#R341) tens of thousands of oriented, self-animating glyphs from buffers the caller already
       holds. TRUE because the two collections in addAircraftCloud draw the WHOLE fleet — the LOD
       here changes a dart into a dot, never the count. An engine that could only draw a fraction
       would have to say false and let the caller keep its own path. */
    aircraftCloud:true,
    /* 3D Tiles datasets: addTileset / removeTileset / setTilesetVisible — see the view's addTileset */
    tiles3d:true,
    /* the three things #R171/#R172 had to ask MapLibre for, and which a positional
       camera on a real ellipsoid simply has */
    globeAllZooms:true, tiltRange:[0,180], cameraAltitude:true, eyeControl:true,
    /* (#R184) …and the camera IS a position, which is a stronger statement than eyeControl:
       MapLibre can be talked into holding a viewpoint, but its camera is defined by a centre and
       a zoom and the eye is derived from them. The flight simulator asks this question because
       the two answers need two different ways of driving the cockpit — see js/geo-engine.js. */
    eyeIsPosition:true,
    /* honest about what the interpreter does NOT implement — surfaced rather than
       discovered as a missing layer (#R162) */
    styleGaps:()=>{ try{ return window.IntMapStyle.gaps(); }catch(_){ return []; } } };

  /** @returns {import('../types/geo-engine').CesiumAdapter} */ function makeCesiumAdapter(_m,ViewClass){
    const V=()=>_m();
    const num=(v,d)=>isFinite(v)?v:d;
    let _decl=null, _lastBranch='n/a';
    const declare=p=>{ _decl=p||null; };
    /* (#R182) …`around` included — see setCamera. It used to stop here. */
    const camOf=o=>({ center:o&&o.center, zoom:o&&o.zoom, bearing:o&&o.bearing, pitch:o&&o.pitch,
                      roll:o&&o.roll, around:o&&o.around });
    /* (#R181) the animation options a caller ASKED for — `duration: 0` is an answer, not a
       missing one, so the test is `!= null` rather than truthiness (see zoomIn/zoomOut) */
    const _dur=(o,dflt)=>((o&&o.duration!=null)?(o.duration>0?{duration:o.duration}:null):dflt);
    const declOf=o=>o&&typeof o==='object'
      ? { zoom:o.zoom!=null, center:o.center!=null, pitch:o.pitch!=null, bearing:o.bearing!=null, roll:o.roll!=null }
      : null;
    return {
      id:'cesium', capabilities:CESIUM_CAPS,
      /* camera */
      flyTo(o){ const v=V(); if(v){ declare(declOf(o)); v.setCamera(camOf(o),{duration:(o&&o.duration!=null)?o.duration:1200}); } },
      easeTo(o){ const v=V(); if(v){ declare(declOf(o)); v.setCamera(camOf(o),{duration:(o&&o.duration!=null)?o.duration:400}); } },
      jumpTo(o){ const v=V(); if(v){ declare(declOf(o)); v.setCamera(camOf(o),null); } },
      fitBounds(b,o){ const v=V(); if(!v) return; declare({zoom:true,center:true});
        const c=this.cameraForBounds(b,o); if(c) v.setCamera(c,(o&&o.duration)?{duration:o.duration}:null); },
      /* (#R182) the fit itself now lives ON THE VIEW — js/cesium-input.js's box zoom
         needs it too, and a second copy of the sphere solve is exactly what #R181
         went to the trouble of not having. */
      cameraForBounds(b,o){ const v=V(); return v?v.cameraForBounds(b,o):null; },
      setPadding(p){ const v=V(); if(v) v.setPadding(p); },
      getPadding(){ const v=V(); return v?v._padding:null; },
      getCamera(){ const v=V(); if(!v) return null;
        return { center:v.getCenter(), zoom:v.getZoom(), bearing:v.getBearing(), pitch:v.getPitch() }; },
      /* Cesium's scene modes ARE the projection: SCENE3D is a real ellipsoid at
         every zoom (which MapLibre's `globe` is not — #R171), COLUMBUS_VIEW is a
         Mercator plane you can still tilt and drape terrain on, which is what this
         app's "flat" means. SCENE2D is not used: it is orthographic and cannot
         tilt, so it would silently take the pitch away. */
      setProjection(mode){ const v=V(); if(!v) return false;
        try{
          if(mode==='flat') v._scene.morphToColumbusView(0.6);
          else v._scene.morphTo3D(0.6);
          return true;
        }catch(_){ return false; } },
      getProjection(){ const v=V(); if(!v) return null;
        try{ return { type:(v._scene.mode===Cesium.SceneMode.SCENE3D)?'globe':'mercator' }; }catch(_){ return null; } },
      globeness(){ const v=V(); try{ const t=v&&v._scene.morphTime;
        return (typeof t==='number'&&isFinite(t))?Math.max(0,Math.min(1,t)):1; }catch(_){ return 1; } },
      getZoom(){ const v=V(); return v?v.getZoom():null; },
      getCenter(){ const v=V(); return v?v.getCenter():null; },
      getBearing(){ const v=V(); return v?v.getBearing():0; },
      getPitch(){ const v=V(); return v?v.getPitch():0; },
      getBounds(){ const v=V(); return v?v.getBounds():null; },
      setBearing(b){ const v=V(); if(v){ declare({bearing:true}); v.setCamera({bearing:b},null); } },
      setPitch(p){ const v=V(); if(v){ declare({pitch:true}); v.setCamera({pitch:p},null); } },
      getRoll(){ const v=V(); return v?v.getRoll():0; },
      setRoll(r){ const v=V(); if(v) v.setCamera({roll:r},null); },
      getMaxPitch(){ const v=V(); return v?v._maxPitch:85; },
      setMaxPitch(x){ const v=V(); if(!v||!isFinite(x)) return false; v._maxPitch=Math.max(0,Math.min(180,x)); return true; },
      getMinPitch(){ const v=V(); return v?v._minPitch:0; },
      setMinZoom(x){ const v=V(); if(!v||!isFinite(x)) return false; v._minZoom=x; return true; },
      getMinZoom(){ const v=V(); return v?v._minZoom:0; },
      setMaxZoom(x){ const v=V(); if(!v||!isFinite(x)) return false; v._maxZoom=x; return true; },
      getMaxZoom(){ const v=V(); return v?v._maxZoom:22; },
      zoomRange(){ return [this.getMinZoom(),this.getMaxZoom()]; },
      /* (#R181) `duration: 0` MEANS instant, and `(o&&o.duration)` reads 0 as "not given" —
         so zoomIn({duration:0}) animated for 300 ms here while the same call on MapLibre
         returned already at the new zoom. Ask whether the caller SAID duration, not whether
         the number it said is truthy. */
      zoomTo(z,o){ const v=V(); if(v){ declare({zoom:true}); v.setCamera({zoom:z,around:o&&o.around},_dur(o,null)); } },
      zoomIn(o){ const v=V(); if(v){ declare({zoom:true}); v.setCamera({zoom:v.getZoom()+1},_dur(o,{duration:300})); } },
      zoomOut(o){ const v=V(); if(v){ declare({zoom:true}); v.setCamera({zoom:v.getZoom()-1},_dur(o,{duration:300})); } },
      stop(){ const v=V(); if(v) v.stop(); },
      setCenter(c){ const v=V(); if(v){ declare({center:true}); v.setCamera({center:c},null); } },
      panBy(off,o){ const v=V(); if(!v||!off) return; declare({center:true});
        try{ const p=v.project(v.getCenter()); const ll=v.unproject({x:p.x+off[0],y:p.y+off[1]});
             v.setCamera({center:ll},(o&&o.duration)?{duration:o.duration}:null); }catch(_){} },
      setMaxBounds(){ /* Cesium has no camera bounding box; the app only ever clears it */ },
      setRenderWorldCopies(){ /* a globe has exactly one copy of the world, always */ },
      getRenderWorldCopies(){ return false; },   /* (#R298) …and it says so, rather than staying silent */
      /* THE VIEWPOINT — free on this engine. Cesium's camera IS a position, so
         "where is the eye" and "put it back" are reads and writes, not a solve;
         that is why capabilities.eyeControl was declared true for Cesium in #R172
         before there was an adapter to honour it. */
      eyePosition(){ const v=V(); if(!v) return null;
        try{
          const c=Cesium.Cartographic.fromCartesian(v._eyeEcef());
          const t=v._centreCarto();
          const d=Cesium.Cartesian3.distance(v._eyeEcef(),
                    Cesium.Cartesian3.fromRadians(t.longitude,t.latitude,t.height||0));
          return { lng:Cesium.Math.toDegrees(c.longitude), lat:Cesium.Math.toDegrees(c.latitude),
                   alt:c.height, distance:d };
        }catch(_){ return null; } },
      cameraAltitude(){ const e=this.eyePosition(); return e?e.alt:null; },
      setEye(o){ const v=V(); if(!v||!o) return false;
        try{
          v._camera.setView({ destination:Cesium.Cartesian3.fromDegrees(+o.lng,+o.lat,+o.alt||0),
            orientation:{ heading:Cesium.Math.toRadians(+o.bearing||0),
                          pitch:Cesium.Math.toRadians((+o.pitch||0)-90),
                          roll:Cesium.Math.toRadians(+o.roll||0) } });
          v._scene.requestRender(); v._afterMove(); return true;
        }catch(_){ return false; } },
      /* MapLibre pins the look-at point to the ground and #R172 had to unpin it to
         hold the eye. Cesium never pinned it, so there is nothing to unpin — and
         saying so (false) is the honest answer, not silently returning true. */
      setCenterClamped(){ return false; },
      /* …and for the same reason the eye pivot is the engine's NATIVE behaviour:
         changing heading/pitch on a positional camera turns its head. The whole
         #R172–#R179 correction has nothing to correct here. */
      setTiltPivot(mode){ return mode==='eye'||mode==='target'; },
      eyePivotDiag(){ return { pivot:true, hook:'native', underGuard:'n/a',
        decl:_decl?{zoom:!!_decl.zoom,center:!!_decl.center,pitch:!!_decl.pitch}:null,
        lastBranch:'cesium/native' }; },
      isAnimating(){ const v=V(); return v?v.isEasing():false; },
      cameraFromTo(from,fromAlt,to,toAlt){
        const v=V(); if(!v||!from||!to) return null;
        try{
          const a=normLngLat(from), b=normLngLat(to);
          const A=Cesium.Cartesian3.fromDegrees(a.lng,a.lat,+fromAlt||0);
          const B=Cesium.Cartesian3.fromDegrees(b.lng,b.lat,+toAlt||0);
          const d=Cesium.Cartesian3.distance(A,B);
          const enu=Cesium.Transforms.eastNorthUpToFixedFrame(A);
          const inv=Cesium.Matrix4.inverseTransformation(enu,new Cesium.Matrix4());
          const local=Cesium.Matrix4.multiplyByPoint(inv,B,new Cesium.Cartesian3());
          const heading=Cesium.Math.toDegrees(Math.atan2(local.x,local.y));
          const pitch=Cesium.Math.toDegrees(Math.atan2(local.z,Math.hypot(local.x,local.y)));
          return { center:{lng:b.lng,lat:b.lat}, zoom:v.zoomFor(b.lat,Math.max(1,d)),
                   bearing:((heading%360)+360)%360, pitch:pitch+90 };
        }catch(_){ return null; } },
      /* coords */
      project(ll){ const v=V(); return v?v.project(ll):null; },
      unproject(p){ const v=V(); return v?v.unproject(p):null; },
      onSurface(p){ const v=V(); return v?v.onSurface(p):null; },
      projectAltitude(ll,a){ const v=V(); return v?v.projectAltitude(ll,a):null; },
      terrainElevation(ll){ const v=V(); return v?v.terrainElevation(ll):null; },
      witnessObjects(source,readers,ids){ return V()?.witnessObjects(source,readers,ids) ?? null; },
      queryRenderedFeatures(g,o){ const v=V(); return v?v.queryRenderedFeatures(g,o):[]; },
      pressAt(pt){ const v=V(); return (v&&v._pressAt&&pt)?v._pressAt(pt):false; },
      querySourceFeatures(s,p){ const v=V(); return v?v.querySourceFeatures(s,p):[]; },
      worldSize(){ const v=V(); return v?TILE*Math.pow(2,v.getZoom()):0; },
      lngLat(lng,lat){ return { lng, lat, toArray:()=>[lng,lat] }; },
      /* sources + layers */
      hasSource(id){ const v=V(); return v?v.hasSource(id):false; },
      addSource(id,d){ const v=V(); if(v) v.addSource(id,d); },
      setSourceData(id,d){ const v=V(); if(v) v.setSourceData(id,d); },
      removeSource(id){ const v=V(); if(v) v.removeSource(id); },
      sourceData(id){ const v=V(); return v?v.sourceData(id):null; },
      setSourceTiles(id,t){ const v=V(); return v?v.setSourceTiles(id,t):false; },
      updateImageSource(id,o){ const v=V(); return v?v.updateImageSource(id,o):false; },
      /* (#R193) the animated geographic quad — see the view class for why this engine needs two
         canvases where MapLibre needs one */
      addDynamicImage(id,o,b){ const v=V(); return v?v.addDynamicImage(id,o,b):false; },
      /* (#R195) geographic here, Mercator on MapLibre — the painter asks rather than assumes */
      imageRowLatitudes(c,h){ const v=V(); return v?v.imageRowLatitudes(c,h):null; },
      touchDynamicImage(id){ const v=V(); return v?v.touchDynamicImage(id):false; },
      setDynamicImageOpacity(id,x){ const v=V(); return v?v.setDynamicImageOpacity(id,x):false; },
      setDynamicImageCoords(id,c){ const v=V(); return v?v.setDynamicImageCoords(id,c):false; },
      hasDynamicImage(id){ const v=V(); return v?v.hasDynamicImage(id):false; },
      removeDynamicImage(id){ const v=V(); return v?v.removeDynamicImage(id):false; },
      hasLayer(id){ const v=V(); return v?v.hasLayer(id):false; },
      getLayer(id){ const v=V(); return v?v.getLayer(id):null; },
      addLayer(d,b){ const v=V(); if(v) v.addLayer(d,b); },
      removeLayer(id){ const v=V(); if(v) v.removeLayer(id); },
      moveLayer(id,b){ const v=V(); if(v) v.moveLayer(id,b); },
      setVisible(id,on){ const v=V(); if(v) v.setVisible(id,on); },
      isVisible(id){ const v=V(); return v?v.isVisible(id):false; },
      setPaint(id,p,x){ const v=V(); if(v) v.setPaint(id,p,x); },
      getPaint(id,p){ const v=V(); return v?v.getPaint(id,p):undefined; },
      /* `_o` is MapLibre's StyleSetterOptions (the contract's fourth argument). This engine does not
         parse style expressions, so there is nothing for `validate` to switch off: accepted, ignored. */
      setLayout(id,p,x,_o){ const v=V(); if(v) v.setLayout(id,p,x); },
      getLayout(id,p){ const v=V(); return v?v.getLayout(id,p):undefined; },
      setFilter(id,f){ const v=V(); if(v) v.setFilter(id,f); },
      getFilter(id){ const v=V(); return v?v.getFilter(id):null; },
      setOpacity(id,x){ const v=V(); if(v) v.setOpacity(id,x); },
      setFeatureState(f,s){ const v=V(); if(v) v.setFeatureState(f,s); },
      getFeatureState(f){ const v=V(); return v?v.getFeatureState(f):null; },
      removeFeatureState(f,k){ const v=V(); if(v) v.removeFeatureState(f,k); },
      addExtrusion(d,b){ const v=V(); if(!v||v.hasLayer(d.id)) return false;
        v.addLayer(Object.assign({type:'fill-extrusion'},d),b); return true; },
      setExtrusionRange(id,base,top){ const v=V(); if(!v||!v.hasLayer(id)) return false;
        v.setPaint(id,'fill-extrusion-base',base); v.setPaint(id,'fill-extrusion-height',top); return true; },
      /* A CLOSED BODY. #R173 answered this on MapLibre with a custom GL layer
         (js/solid3d.js) because fill-extrusion has no floor. Cesium's polygon has
         closeTop AND closeBottom, so the intent is native — but the ABSORPTION
         shading that solid3d computes from the eye is not, so capabilities.solid3d
         stays false and the caller keeps its documented fallback rather than being
         handed something that looks like the feature and is not. */
      addSolid(){ return false; }, setSolid(){ return false; }, removeSolid(){ return false; },
      /* (#R202) objects in orbit. Where MapLibre needs a custom GL layer for this, Cesium has the
         primitive already — a PointPrimitiveCollection of Cartesian3s at real heights, in a scene
         that is a real ellipsoid, so the far side of the planet occludes them without being asked.
         What Cesium does NOT have is a per-frame extrapolation uniform, so the caller's rate is
         applied here on the CPU at the same cadence the scene renders. */
      addOrbit(id,b){ const v=V(); return v&&v.addOrbit?v.addOrbit(id,b):false; },
      setOrbit(id,o){ const v=V(); return v&&v.setOrbit?v.setOrbit(id,o):false; },
      removeOrbit(id){ const v=V(); return v&&v.removeOrbit?v.removeOrbit(id):false; },
      /* (#R341) …and the same intent for fifty thousand AIRCRAFT, which differ from satellites in
         two ways the engine has to answer for: they need a heading (a point primitive cannot be
         rotated, so the near ones become billboards) and there are five times as many of them (so
         the integration is a budgeted timer rather than a per-frame walk). See the view's
         addAircraftCloud for both. `before` is accepted and ignored, exactly as addOrbit's is:
         primitives are not style layers and have no insertion point to name. */
      addAircraftCloud(id,b){ const v=V(); return v&&v.addAircraftCloud?v.addAircraftCloud(id,b):false; },
      setAircraftCloud(id,o){ const v=V(); return v&&v.setAircraftCloud?v.setAircraftCloud(id,o):false; },
      removeAircraftCloud(id){ const v=V(); return v&&v.removeAircraftCloud?v.removeAircraftCloud(id):false; },
      addTileset(id,s){ const v=V(); return v&&v.addTileset?v.addTileset(id,s):false; },
      removeTileset(id){ const v=V(); return v&&v.removeTileset?v.removeTileset(id):false; },
      setTilesetVisible(id,on){ const v=V(); return v&&v.setTilesetVisible?v.setTilesetVisible(id,on):false; },
      placeTileset(id,o){ const v=V(); return v&&v.placeTileset?v.placeTileset(id,o):false; },
      clearBuildingPick(){ const v=V(); return v&&v.clearBuildingPick?v.clearBuildingPick():false; },
      hasTileset(id){ const v=V(); return v&&v.hasTileset?v.hasTileset(id):false; },
      tilesetInfo(id){ const v=V(); return v&&v.tilesetInfo?v.tilesetInfo(id):null; },
      instrumentFrames(cb){ const v=V(); return v&&v.instrumentFrames?v.instrumentFrames(cb):false; },
      sceneStats(){ const v=V(); return v&&v.sceneStats?v.sceneStats():null; },
      hasAircraftCloud(id){ const v=V(); return v&&v.hasAircraftCloud?v.hasAircraftCloud(id):false; },
      projectMercAlt(a){ const v=V(); return v&&v.projectMercAlt?v.projectMercAlt(a):null; },
      /* scene */
      getStyle(){ const v=V(); return v?v.getStyle():null; },
      setLight(l){ const v=V(); if(v) v.setLight(l); },
      setSky(s){ const v=V(); if(v) v.setSky(s); },
      getSky(){ const v=V(); return v?v.getSky():null; },
      /* (#R187) the polar-cap imagery, switched with the basemap by js/world-base.js. ⚠ It has to be
         listed HERE and not only on the view: the engine contract calls the ADAPTER, and a method
         that exists only on the view reads as "this engine has no such thing" and silently no-ops —
         which is exactly how the caps stayed hidden in satellite mode the first time round. */
      setWorldBase(on){ const v=V(); return v?v.setWorldBase(on):false; },
      setTerrain(t){ const v=V(); return v?v.setTerrain(t):false; },
      getTerrain(){ const v=V(); return v?v.getTerrain():null; },
      addImage(id,img){ const v=V(); return v?v.addImage(id,img):false; },
      hasImage(id){ const v=V(); return v?v.hasImage(id):false; },
      removeImage(id){ const v=V(); if(v) v.removeImage(id); },
      /* NO `if(v)` GUARD — that is the whole point (see PROTOCOLS at the top). The app registers
         the satellite protocol thirty lines before it asks for a view, so a method that needs a
         view to exist would return false and drop the handler on the floor. Measured after the
         first attempt at this fix moved only the STORAGE: the layer still fetched nothing,
         because this guard was still here. A scheme handler belongs to the app, not to a canvas. */
      addProtocol(n,fn){ if(!n||typeof fn!=='function') return false; PROTOCOLS[n]=fn; return true; },
      setImageConcurrency(n){ try{ if(Cesium&&Cesium.RequestScheduler&&isFinite(n)){
        Cesium.RequestScheduler.maximumRequests=n;
        Cesium.RequestScheduler.maximumRequestsPerServer=Math.max(6,Math.round(n/4)); return true; } }catch(_){}
        return false; },
      /* CONTOURS FROM THE DEM. maplibre-contour registers a protocol on the
         MapLibre namespace, which does not exist here — so this engine says no
         rather than returning a URL nothing can fetch, and js/data-layers.js's own
         feature test (it already handles a null return) picks the fallback. */
      demContourSource(){ return null; },
      /* readiness */
      styleReady(){ const v=V(); return v?v.isStyleLoaded():false; },
      contextUsable(){ return V()?._contextUsable; },
      styleParsed(){ const v=V(); return v?v.styleParsed():false; },
      canDraw(){ return this.styleReady()||this.styleParsed(); },
      /* events */
      on(e,c){ const v=V(); if(v) v.on(e,c); }, off(e,c){ const v=V(); if(v) v.off(e,c); },
      once(e,c){ const v=V(); if(v) v.once(e,c); },
      onLayer(e,l,c){ const v=V(); if(v) v.onLayer(e,l,c); },
      offLayer(e,l,c){ const v=V(); if(v) v.offLayer(e,l,c); },
      onceLayer(e,l,c){ const v=V(); if(!v) return; const w=(x)=>{ v.offLayer(e,l,w); c(x); }; v.onLayer(e,l,w); },
      /* render surface */
      resize(){ const v=V(); if(v) v.resize(); },
      /* (#R202) Cesium's own name for the same quantity is resolutionScale — a multiplier on the
         canvas backing store, which is exactly what setRenderScale asks for. */
      getRenderScale(){ const v=V(); try{ return v?v._widget.resolutionScale:null; }catch(_){ return null; } },
      setRenderScale(r){ const v=V(); try{ if(v&&isFinite(r)&&r>0){ v._widget.resolutionScale=r; v._scene.requestRender&&v._scene.requestRender(); return true; } }catch(_){} return false; },
      triggerRepaint(){ const v=V(); if(v) v.triggerRepaint(); },
      redraw(){ const v=V(); if(v&&v.redraw) v.redraw(); },
      getCanvas(){ const v=V(); return v?v.getCanvas():null; },
      getContainer(){ const v=V(); return v?v.getContainer():null; },
      getCanvasContainer(){ const v=V(); return v?v.getCanvasContainer():null; },
      getSize(){ const v=V(); if(!v) return {width:0,height:0};
        return { width:v._canvasW(), height:v._canvasH() }; },
      setCursor(c){ const v=V(); if(v) v.setCursor(c); },
      /* input */
      setDragPan(on){ return this.setGesture('dragPan',on); },
      setGesture(n,on){ const v=V(); return v?v.setGesture(n,on):false; },
      gestures(){ return ['dragPan','dragRotate','scrollZoom','touchZoomRotate','keyboard','doubleClickZoom','boxZoom','touchPitch']; },
      /* (#R182) …and this reaches the SAME two rates MapLibre keeps
         (scrollZoom.setWheelZoomRate / setZoomRate). It used to be folded into
         Cesium's single `zoomFactor` through `Math.max(0.5, 5*r)`, which for both of
         the app's settings (1/300 and 1/90) clamped to 0.5 — a tenth of Cesium's own
         default — so the navigation-sensitivity slider moved nothing and the wheel
         barely moved the map. */
      setZoomRate(r,wheel){ const v=V(); return v?v.setZoomRate(r,wheel):false; },
      /* renderer-owned UI. Cesium has no popup/marker primitive, so these are DOM
         elements positioned by projecting their anchor every frame — the same
         thing MapLibre's Popup/Marker are, and they answer the same little API
         (setLngLat/setHTML/addTo/remove/isOpen) the 18 call sites use. */
      popup(o){ return makeOverlay(V,'popup',o); },
      marker(o){ return makeOverlay(V,'marker',o); },
      addMarker(o,ll){ const m=makeOverlay(V,'marker',o); if(ll) m.setLngLat(ll); return m.addTo(V()); },
      addPopup(o,ll,html){ const p=makeOverlay(V,'popup',o); if(ll) p.setLngLat(ll);
        if(html!=null) p.setHTML(html); return p.addTo(V()); },
      attach(o){ try{ if(o&&o.addTo) o.addTo(V()); }catch(_){} return o; },
      /* views */
      createView(o){ try{ return new ViewClass(o); }catch(e){ console.warn('Cesium init failed:',e); return null; } },
      createSubView(o){
        let vv=null; try{ vv=new ViewClass(o); }catch(_){ return null; }
        if(!vv) return null;
        const sub=makeCesiumAdapter(()=>vv,ViewClass);
        const face=IntMapGeoEngine.makeFacade(()=>sub);
        face.destroy=()=>{ try{ vv.destroy(); }catch(_){} vv=null; return true; };
        return face;
      },
      raw(){ return _m(); }
    };
  }

  /* ── POPUPS AND MARKERS ────────────────────────────────────────────────────
     MapLibre's Popup and Marker are DOM elements it re-projects every frame, and
     the app's CSS already styles them (`.maplibregl-popup`, `.maplibregl-marker`
     — 11 selectors in 26 places, measured in #R179). Keeping those class names is
     deliberate: the styling is the app's, not the renderer's, and re-implementing
     the positioning is far less work than re-theming every popup in the project. */
  function makeOverlay(V,kind,opts){
    const o=opts||{};
    const el=document.createElement('div');
    el.className=(kind==='popup'?'maplibregl-popup maplibregl-popup-anchor-bottom':'maplibregl-marker')
                 +(o.className?' '+o.className:'');
    el.style.position='absolute'; el.style.willChange='transform'; el.style.zIndex=kind==='popup'?'5':'4';
    let content=null, closer=null;
    if(kind==='popup'){
      const tip=document.createElement('div'); tip.className='maplibregl-popup-tip';
      content=document.createElement('div'); content.className='maplibregl-popup-content';
      if(o.maxWidth) content.style.maxWidth=o.maxWidth;
      el.appendChild(tip); el.appendChild(content);
      if(o.closeButton!==false){
        closer=document.createElement('button');
        closer.className='maplibregl-popup-close-button'; closer.type='button';
        closer.setAttribute('aria-label',IntMapLang.t(document.documentElement.lang,'Close popup','ポップアップを閉じる','Pop-up schließen','Закрыть всплывающее окно','Cerrar la ventana emergente')); closer.textContent='×';
        content.appendChild(closer);
      }
    } else if(o.element){ el.appendChild(o.element); }
    const state={ view:null, ll:null, open:false, raf:0 };
    /* `offset` is a number (up = pin height) or MapLibre's [x,y]; `anchor` names the popup edge that touches the point
       (bottom = above it, the default). Same contract as MapLibre so one placement choice drives both engines. */
    let offX=0, offY=(typeof o.offset==='number')?-o.offset:0, anchorName=o.anchor||'bottom';
    const setOff=v=>{ if(Array.isArray(v)){ offX=+v[0]||0; offY=+v[1]||0; } else if(typeof v==='number'){ offX=0; offY=-v; } };
    setOff(o.offset);
    const ANCHOR_T={bottom:'-50%,-100%',top:'-50%,0',left:'0,-50%',right:'-100%,-50%','bottom-left':'0,-100%','bottom-right':'-100%,-100%','top-left':'0,0','top-right':'-100%,0',center:'-50%,-50%'};
    function place(){
      state.raf=0;
      const v=state.view; if(!state.open||!v||!state.ll) return;
      const p=v.projectAltitude?v.projectAltitude(state.ll,0):v.project(state.ll);
      if(!p||p.x<-1e5){ el.style.display='none'; }
      else{
        el.style.display='';
        const anchor='translate('+(ANCHOR_T[anchorName]||ANCHOR_T.bottom)+')';
        el.style.transform=`translate(${Math.round(p.x+offX)}px,${Math.round(p.y+offY)}px) ${anchor}`;
      }
    }
    const sched=()=>{ if(state.open&&!state.raf) state.raf=requestAnimationFrame(place); };
    const close=()=>{ if(state.open) api.remove(); };
    const closeOnClick=o.closeOnClick!==false&&kind==='popup';
    function detach(){
      const v=state.view;
      if(v){ v.off('move',sched); v.off('moveend',sched); v.off('resize',sched);
        if(closeOnClick) v.off('click',close); }
      if(state.raf) cancelAnimationFrame(state.raf);
      state.raf=0; state.view=null; state.open=false;
    }
    const api={
      setLngLat(ll){ state.ll=normLngLat(ll); sched(); return api; },
      getLngLat(){ return state.ll; },
      setHTML(h){ if(content){ const keep=closer; content.innerHTML=h==null?'':String(h); if(keep) content.appendChild(keep); }
                  else el.innerHTML=h==null?'':String(h); sched(); return api; },
      setText(t){ const s=t==null?'':String(t);   /* text is placed as text — never through the parser setHTML uses */
                  if(content){ const keep=closer; content.textContent=s; if(keep) content.appendChild(keep); }
                  else el.textContent=s; sched(); return api; },
      setDOMContent(n){ if(content){ content.innerHTML=''; content.appendChild(n); if(closer) content.appendChild(closer); }
                        else { el.innerHTML=''; el.appendChild(n); } sched(); return api; },
      setMaxWidth(w){ if(content) content.style.maxWidth=w; return api; },
      setOffset(v){ setOff(v); sched(); return api; },
      getElement(){ return el; },
      isOpen(){ return state.open; },
      addTo(view){
        const v=view&&view._widget?view:V();
        if(!v) return api;
        if(state.view!==v){
          detach();
          v.on('move',sched); v.on('moveend',sched); v.on('resize',sched);
          if(closeOnClick) v.on('click',close);
        }
        state.view=v; state.open=true;
        const host=v.getContainer(); if(host&&el.parentNode!==host) host.appendChild(el);
        sched();
        return api;
      },
      remove(){ detach(); try{ el.remove(); }catch(_){} if(o.onClose) try{ o.onClose(); }catch(_){}
                return api; },
      togglePopup(){ return api; },
      setPopup(){ return api; }
    };
    if(closer) closer.addEventListener('click',close);
    /* Marker's own little API, the parts the app uses */
    api._map=null;
    Object.defineProperty(api,'_map',{ get:()=>state.open?state.view:null, configurable:true });
    return api;
  }

  /* ══ BOOT ════════════════════════════════════════════════════════════════════
     Called by js/engine-select.js BEFORE DOMContentLoaded, so the adapter is in
     place by the time app-body.js asks the contract for a view. Resolves false
     when Cesium cannot be brought up at all — the caller then leaves MapLibre
     installed and says so, rather than presenting a dead map. */
  async function boot(){
    try{
      await loadCesium();
      if(!Cesium||!Cesium.CesiumWidget) return false;
      const ViewClass=viewFactory();
      const adapter=makeCesiumAdapter(()=>window.__imap,ViewClass);
      if(!(IntMapGeoEngine&&IntMapGeoEngine.use)) return false;
      IntMapGeoEngine.use(adapter);
      /* diagnostics, in the spirit of window.__imap / window.IntMapSatProto — the registered
         scheme handlers are reported so "is the satellite protocol actually wired?" is a
         question with an answer, rather than something inferred from a blank layer */
      window.__imCesium={ Cesium, adapter, protocols:()=>Object.keys(PROTOCOLS) };
      return true;
    }catch(e){ console.warn('[IntMap] Cesium engine failed to start:',e); return false; }
  }

  return { boot, loadCesium, makeCesiumAdapter, CESIUM_CAPS,
           /* test hooks — the camera mapping is the one piece that has to agree
              with MapLibre numerically, so it is measurable from the outside */
           _rangeFor:(lat,zoom,c2cPx)=>((2*Math.PI*R_EARTH*Math.cos(lat*D2R))/(TILE*Math.pow(2,zoom)))*c2cPx,
           _zoomFor:(lat,range,c2cPx)=>Math.log2((2*Math.PI*R_EARTH*Math.cos(lat*D2R))*c2cPx/(TILE*range)),
           /* (#R184) the anti-aliasing policy, exposed so the rule can be checked without
              constructing a widget — see _msaaFor and the constructor's measurement */
           _msaaFor,
           ML_FOVY, TILE };
})();
