/* ============================================================================
 *  IntMap · VECTOR TILES FOR THE SECOND ENGINE  (#R180)
 * ----------------------------------------------------------------------------
 *  Cesium has no vector-tile pipeline. Six of the app's 122 sources are
 *  `type:'vector'` — OpenFreeMap planet (the place labels and the beta
 *  overlays), the languages tileset, the contour tiles maplibre-contour derives
 *  from the DEM, and two Open-Meteo weather tilesets — and the user chose full
 *  parity, so they have to draw in Cesium too rather than being quietly missing
 *  from the layer list.
 *
 *  WHAT MAKES THIS TRACTABLE. The hard part of vector tiles in a renderer is the
 *  RENDERER — binning, tessellating and label-placing millions of features per
 *  frame. That part is already solved on this side: 97 of the app's sources are
 *  GeoJSON and js/cesium-engine.js already turns GeoJSON features into Cesium
 *  primitives through the same style interpreter. So a vector tile only has to
 *  become FEATURES. `@mapbox/vector-tile` decodes the protobuf and its
 *  `toGeoJSON(x,y,z)` returns lng/lat geometry directly — the same geometry the
 *  GeoJSON path already draws.
 *
 *  What this file owns, therefore, is the PYRAMID, not the drawing: which tiles
 *  the current camera needs, fetching them without stampeding, decoding them off
 *  the critical path, caching them, and telling the layer above when the set of
 *  visible features changed. Both libraries are imported dynamically, so a
 *  MapLibre session never downloads either.
 * ==========================================================================*/
window.IntMapVectorTiles=(function(){
  'use strict';

  let _VectorTile=null, _Pbf=null, _clip=null, _libP=null;
  /* (fetch-deadline-layer) ONE READ OF A HOST THAT STOPPED ANSWERING MUST END. A tile holds one of MAX_INFLIGHT slots
     until its fetch settles, so eight silent requests stopped a source for the session; the TileJSON likewise left
     `ready` false for good. The deadline is the host's own (js/proxy-fetch.js `clockFor`), reached through
     `window.IntMapFetchWithin` (js/app-body.js) because this file is evaluated as a plain script by
     tests/engine-cesium-adapter-checks.test.mjs and tests/engine-cesium-rendering-checks.test.mjs, where an `import`
     line cannot stand. A deadline that fires is a network failure to `failed()` below — the same transient retry. */
  function deadline(u){
    const FW=window.IntMapFetchWithin;
    return (FW&&typeof FW.clockFor==='function'&&typeof AbortSignal!=='undefined'&&AbortSignal.timeout)?AbortSignal.timeout(FW.clockFor(u)):undefined;
  }
  /* Loaded on first use, once. A MapLibre session never reaches this. */
  function lib(){
    if(_libP) return _libP;
    _libP=Promise.all([import('@mapbox/vector-tile'), import('pbf'), import('polygon-clipping')]).then(([vt,pbf,clip])=>{
      /* pbf 5 split the one default-exported class into PbfReader / PbfWriter (named only), and
         @mapbox/vector-tile 3 takes the reader. A namespace fallback here would construct the
         module object and fail inside the per-tile try — every tile an "error", nothing said. */
      _VectorTile=vt.VectorTile;
      _Pbf=pbf.PbfReader;
      _clip=clip.default||clip;
      return !!(_VectorTile&&_Pbf);
    }).catch(()=>false);
    return _libP;
  }

  const D2R=Math.PI/180;
  /* the standard Web-Mercator tile cover for a lng/lat box at an integer zoom */
  function tileX(lng,z){ return Math.floor(((lng+180)/360)*Math.pow(2,z)); }
  function tileY(lat,z){
    const l=Math.max(-85.05112878,Math.min(85.05112878,lat));
    return Math.floor((1-Math.log(Math.tan(l*D2R)+1/Math.cos(l*D2R))/Math.PI)/2*Math.pow(2,z));
  }

  const merc=lat=>Math.log(Math.tan(Math.PI/4+lat*D2R/2));
  const lat=m=>(2*Math.atan(Math.exp(m))-Math.PI/2)/D2R;
  const project=p=>[p[0]*D2R,merc(p[1])];
  function denseLine(points){
    const out=[];
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1];
      /* Cesium's default granularity is one degree. Follow the Mercator edge
         rather than a great-circle shortcut between distant tile vertices. */
      const steps=Math.max(1,Math.ceil(Math.max(Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]))/D2R));
      for(let j=0;j<steps;j++){ const t=j/steps; out.push([(a[0]+(b[0]-a[0])*t)/D2R,lat(a[1]+(b[1]-a[1])*t)]); }
    }
    if(points.length){ const p=points[points.length-1]; out.push([p[0]/D2R,lat(p[1])]); }
    return out;
  }

  /* MVT polygons include a drawing buffer beyond their tile. MapLibre clips it
     in tile space; handing it straight to Cesium lets z1 ocean rings exceed a
     hemisphere (observed -182.8125…2.8125°) and cover the wrong side of Earth.
     Clip in Mercator space, keeping holes, and split the coarsest tiles into
     quarter-hemisphere cells before Cesium's local-plane triangulation. */
  function polygonGeometry(geometry,x,y,z,clip=_clip){
    if(!geometry||!['Polygon','MultiPolygon'].includes(geometry.type)) return geometry;
    const input=(geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates)
      .map(poly=>poly.map(ring=>ring.map(project)));
    const n=2**z, parts=2**Math.max(0,2-z), out=[];
    const west=-Math.PI+x*2*Math.PI/n, north=Math.PI-y*2*Math.PI/n, span=2*Math.PI/n;
    for(let dx=0;dx<parts;dx++) for(let dy=0;dy<parts;dy++){
      const w=west+span*dx/parts,e=west+span*(dx+1)/parts;
      const t=north-span*dy/parts,b=north-span*(dy+1)/parts;
      const pieces=clip.intersection(input,[[[w,b],[e,b],[e,t],[w,t],[w,b]]]);
      for(const poly of pieces) out.push(poly.map(denseLine));
    }
    return {type:'MultiPolygon',coordinates:out};
  }

  /* Stroke ORIGINAL edges clipped to the tile, never the closure edges created
     by polygon intersection. A buffered ocean ring can surround the whole tile
     without contributing a single coastline segment inside it. */
  function polygonLineGeometry(geometry,x,y,z){
    if(!geometry||!['Polygon','MultiPolygon'].includes(geometry.type)) return geometry;
    const span=2*Math.PI/2**z, w=-Math.PI+x*span, e=w+span, t=Math.PI-y*span, b=t-span;
    function segment(a,c){
      const dx=c[0]-a[0],dy=c[1]-a[1]; let lo=0,hi=1;
      /* Liang–Barsky: each half-plane restricts the original edge parameter. */
      for(const [p,q] of [[-dx,a[0]-w],[dx,e-a[0]],[-dy,a[1]-b],[dy,t-a[1]]]){
        if(p===0){ if(q<0) return null; continue; }
        const u=q/p;
        if(p<0) lo=Math.max(lo,u); else hi=Math.min(hi,u);
        if(lo>=hi) return null;
      }
      const at=u=>[Math.max(w,Math.min(e,a[0]+dx*u)),Math.max(b,Math.min(t,a[1]+dy*u))];
      return [at(lo),at(hi)];
    }
    /* Adjacent edges calculate the shared endpoint separately; tolerate only
       floating-point roundoff in projected radians, not a geographic snap. */
    const same=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=32*Number.EPSILON*Math.max(1,Math.abs(v),Math.abs(b[i])));
    const polys=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates, out=[];
    for(const poly of polys) for(const ring of poly){
      const points=ring.map(project), chains=[]; let chain=[];
      const flush=()=>{ if(chain.length>1) chains.push(chain); chain=[]; };
      for(let i=1;i<points.length;i++){
        const edge=segment(points[i-1],points[i]);
        if(!edge){ flush(); continue; }
        if(chain.length&&same(chain[chain.length-1],edge[0])) chain.push(edge[1]);
        else { flush(); chain=edge; }
      }
      flush();
      /* The ring's chosen start vertex is not a physical break in a coastline. */
      if(chains.length>1&&same(chains[chains.length-1].at(-1),chains[0][0])){
        const first=chains.shift(); chains[chains.length-1].push(...first.slice(1));
      }
      out.push(...chains.map(denseLine));
    }
    return {type:'MultiLineString',coordinates:out};
  }

  /* ── ONE SOURCE ────────────────────────────────────────────────────────────
     `spec` is the MapLibre source object verbatim — {type:'vector', tiles:[…]} or
     {type:'vector', url:'…'} (a TileJSON document, which OpenFreeMap and the
     Open-Meteo tilesets both use and which has to be fetched before anything can
     be requested). */
  function makeSource(id,spec,onChange){
    const state={ id, spec, tiles:(spec&&spec.tiles)||null, minzoom:(spec&&spec.minzoom)||0,
                  maxzoom:(spec&&spec.maxzoom!=null)?spec.maxzoom:14, ready:!!(spec&&spec.tiles), error:null };
    const cache=new Map();                 /* "z/x/y" → {features:[…]} | 'pending' | 'error' */
    const CACHE_MAX=320;                   /* ≈ six screens of tiles; decoded features are the heavy part */
    let inflight=0; const MAX_INFLIGHT=8;
    const queue=[];
    /* ══ (#R181) WHAT IS STILL WANTED IS A SET OF TILES, NOT A COUNTER ═════════════════════════
       This was a `generation` counter bumped once per update() call, and queued work was thrown
       away when its generation no longer matched — the comment said "the camera moved on", but
       update() is called once per LAYER per frame, not once per camera change. Ten vector layers
       over one source is ten bumps a frame with the map standing still, so a tile queued by one
       layer was cancelled by the next layer asking, and — the part that actually broke the map —
       `onChange` was gated on the same stale comparison, so "a tile arrived, redraw" was almost
       never delivered.
       Measured: pan to z12, back out to z1.7, and the country labels never came back. 768
       features reached the layer and 714 passed its filter, with the layer visible, in zoom range
       and its data source shown — and it drew NOTHING, because the rebuild that would have used
       them was never asked for. It stayed that way indefinitely; only another camera movement
       cleared it.
       So say the thing that was meant: a tile is still wanted if it is in the cover the CURRENT
       view asks for. That is exactly a set membership test, it cannot drift when a second layer
       asks the same question, and a tile that lands is always announced. */
    let wantSet=new Set(), destroyed=false;
    const retries=new Map();
    const retryDelays=[500,1500,4500];
    function failed(job,transient){
      if(destroyed) return;
      if(!wantSet.has(job.k)){ cache.delete(job.k); return; }
      touch(job.k,'error');
      const attempt=job.attempt||0;
      if(!transient||attempt>=retryDelays.length) return;
      const timer=setTimeout(()=>{
        retries.delete(job.k);
        if(!wantSet.has(job.k)||destroyed) return;
        cache.set(job.k,'pending');
        queue.push({...job,attempt:attempt+1});
        pump();
      },retryDelays[attempt]);
      retries.set(job.k,timer);
    }

    /* TileJSON, when the source was given a `url` rather than a template list */
    const tjP=state.ready?Promise.resolve(true):fetch(spec.url,{mode:'cors',credentials:'omit',signal:deadline(spec.url)})
      .then(r=>r.ok?r.json():Promise.reject(new Error('tilejson '+r.status)))
      .then(tj=>{ state.tiles=tj.tiles||null;
        if(tj.minzoom!=null) state.minzoom=tj.minzoom;
        if(tj.maxzoom!=null) state.maxzoom=tj.maxzoom;
        state.ready=!!state.tiles; return state.ready; })
      .catch(e=>{ state.error=String(e&&e.message||e); return false; });

    const key=(z,x,y)=>z+'/'+x+'/'+y;
    function urlFor(z,x,y){
      const list=state.tiles; if(!list||!list.length) return null;
      /* the same round-robin over host aliases the raster paths use, so one host's
         six-connection limit is not the ceiling on a whole screen of tiles */
      const t=list[(x+y)%list.length];
      return t.replace('{z}',z).replace('{x}',x).replace('{y}',y)
              .replace(/\{s\}/,'abc'[(x+y)%3]).replace(/\{ratio\}/,'');
    }
    function touch(k,v){
      if(destroyed) return;
      cache.delete(k); cache.set(k,v);
      while(cache.size>CACHE_MAX){ const f=cache.keys().next().value; if(f===k) break; cache.delete(f); }
    }
    function pump(){
      while(inflight<MAX_INFLIGHT&&queue.length){
        const job=queue.shift();
        /* dropped only when the view no longer covers it — and the pending marker goes with it,
           so the tile is asked for again the moment it IS wanted */
        if(!wantSet.has(job.k)){ cache.delete(job.k); continue; }
        inflight++;
        load(job).finally(()=>{ inflight--; pump(); });
      }
    }
    async function load(job){
      const {z,x,y,k}=job;
      const url=urlFor(z,x,y);
      if(!url){ failed(job,false); return; }
      try{
        const ok=await lib(); if(!ok){ failed(job,false); return; }
        let buf;
        try{
          const r=await fetch(url,{mode:'cors',credentials:'omit',signal:deadline(url)});
          if(r.status===404){ touch(k,{features:[]}); return; }
          if(!r.ok){ failed(job,r.status===408||r.status===429||r.status>=500); return; }
          buf=await r.arrayBuffer();
        }catch(_){ failed(job,true); return; }
        if(!buf.byteLength){ touch(k,{features:[]}); return; }
        const vt=new _VectorTile(new _Pbf(buf));
        const feats=[];
        for(const name of Object.keys(vt.layers||{})){
          const L=vt.layers[name];
          for(let i=0;i<L.length;i++){
            let g=null; try{ g=L.feature(i).toGeoJSON(x,y,z); }catch(_){ continue; }
            if(!g||!g.geometry) continue;
            /* `sourceLayer` is how a style layer selects within a tileset, and it is
               the ONE thing toGeoJSON does not carry over. */
            /* Fill clipping introduces closure edges; line layers must keep
               stroking the original geometry, never those artificial edges. */
            if(['Polygon','MultiPolygon'].includes(g.geometry.type)){
              g.fillGeometry=polygonGeometry(g.geometry,x,y,z);
              g.lineGeometry=polygonLineGeometry(g.geometry,x,y,z);
            }
            g.sourceLayer=name;
            g.tileKey=k;
            feats.push(g);
          }
        }
        touch(k,{features:feats});
        /* a tile that decoded and is still on screen is news, always — the layer above
           coalesces the redraw on the next animation frame, so saying so twice costs nothing
           and saying it never leaves the layer blank (see wantSet) */
      }catch(_){ failed(job,false); }
      finally{ if(wantSet.has(k)&&onChange){ try{ onChange(); }catch(_){} } }
    }

    /* Which tiles cover this view, at the zoom this source can actually serve.
       Overzoom is deliberate and matches MapLibre: past `maxzoom` the deepest
       tiles keep being used rather than the layer vanishing. */
    function cover(bounds,zoom){
      const z=Math.max(state.minzoom,Math.min(state.maxzoom,Math.floor(zoom)));
      const n=Math.pow(2,z);
      let x0=tileX(bounds.west,z), x1=tileX(bounds.east,z);
      const y0=tileY(bounds.north,z), y1=tileY(bounds.south,z);
      const out=[];
      /* a view that crosses the antimeridian reports west > east */
      const spans=(x0<=x1)?[[x0,x1]]:[[x0,n-1],[0,x1]];
      let count=0;
      for(const [a,b] of spans) for(let x=a;x<=b;x++) for(let y=y0;y<=y1;y++){
        if(y<0||y>=n) continue;
        out.push([z,((x%n)+n)%n,y]);
        if(++count>MAX_TILES) return out;      /* a whole-globe view at z14 is not a request, it is a mistake */
      }
      return out;
    }
    const MAX_TILES=64;

    /* ══ (#R185) WHAT THIS VIEW WANTS, SAID WITHOUT ASSEMBLING ANYTHING ═══════════════════════
       `update()` below does two separable jobs: it declares which tiles the current view needs
       (cheap — a cover and a queue), and it concatenates every decoded feature in that cover
       (expensive — tens of thousands of objects). The layer above called it once PER LAYER PER
       CAMERA FRAME, so ten style layers over one tileset paid the concatenation ten times a
       frame whether or not anything had changed. Measured on the 3-D satellite scene over the
       Alps: 979 ms of feature assembly across a 40-step drag, and 2,963 ms of entity rebuilding
       downstream of it, for a tile cover that was IDENTICAL on most of those frames.
       So the declaration gets its own entrance, and it answers with a SIGNATURE of the cover.
       Same cover ⇒ same features ⇒ the entities already on screen are already right, and the
       caller can skip the whole rebuild. The signature is the level plus the tile-key list, so
       it changes exactly when the set of tiles does — no earlier (a sub-pixel pan) and no later
       (crossing a tile boundary, or the zoom stepping to another level). */
    let lastSig='';
    function want(bounds,zoom){
      if(bounds&&!state.ready){ tjP.then(ok=>{ if(ok&&!destroyed&&onChange) onChange(); }); return ''; }
      const list=bounds?cover(bounds,zoom):[];
      const next=new Set();
      let sig='';
      for(const [z,x,y] of list){ const k=key(z,x,y); next.add(k); sig+=k+' '; }
      for(const [k,timer] of retries){
        if(next.has(k)) continue;
        clearTimeout(timer); retries.delete(k); cache.delete(k);
      }
      wantSet=next;
      for(const [z,x,y] of list){
        const k=key(z,x,y);
        if(cache.get(k)===undefined){ cache.set(k,'pending'); queue.push({z,x,y,k}); }
      }
      pump();
      lastSig=sig;
      return sig;
    }
    /* the signature of the cover last DECLARED — used by the layer above to notice that a tile
       landing (which is announced through onChange, not through want()) has changed the answer */
    function sig(){ return lastSig; }

    /* Ask for the tiles this view needs; returns the features already decoded.
       Never blocks: what is not in yet arrives through `onChange`. */
    function update(bounds,zoom){
      if(!state.ready){ want(bounds,zoom); return []; }
      want(bounds,zoom);
      const out=[];
      for(const [z,x,y] of cover(bounds,zoom)){
        const k=key(z,x,y);
        const v=cache.get(k);
        if(v&&v!=='pending'&&v!=='error'){ touch(k,v); out.push(...v.features); }
      }
      return out;
    }
    /* what is decoded RIGHT NOW for this view, without scheduling anything */
    function current(bounds,zoom){
      if(!state.ready) return [];
      const out=[];
      for(const [z,x,y] of cover(bounds,zoom)){
        const v=cache.get(key(z,x,y));
        if(v&&v!=='pending'&&v!=='error') out.push(...v.features);
      }
      return out;
    }
    function stats(){
      let ready=0,pending=0,error=0;
      cache.forEach(v=>{ if(v==='pending') pending++; else if(v==='error') error++; else ready++; });
      const loaded=state.ready&&wantSet.size>0&&[...wantSet].every(k=>Array.isArray(cache.get(k)?.features));
      return { id, ready, pending, error, loaded, cached:cache.size, tiles:!!state.tiles,
               minzoom:state.minzoom, maxzoom:state.maxzoom, sourceError:state.error };
    }
    /* (#R181) emptying wantSet is what now cancels the queue — pump() drops every job whose
       tile is no longer wanted, and after destroy() none of them are */
    function destroy(){ destroyed=true; for(const timer of retries.values()) clearTimeout(timer); retries.clear(); wantSet=new Set(); queue.length=0; cache.clear(); lastSig=''; }
    return { id, spec, want, sig, update, current, stats, destroy, isReady:()=>state.ready };
  }

  return { makeSource, lib, _tileX:tileX, _tileY:tileY, polygonGeometry, polygonLineGeometry };
})();
