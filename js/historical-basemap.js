/* A past date draws the SAME base map as Now: the land and sea colours are CARTO's own, so moving the clock does
   not recolour the world. The only difference is what must differ — CARTO's raster has today's political borders
   baked into the pixels, so for a date whose borders differ it is replaced by the OpenFreeMap vector water and ground
   in CARTO's own two colours (OFM / OpenMapTiles / OSM attribution unchanged). No landcover tint: the CARTO map has none.
   Schema: openmaptiles/openmaptiles layers. */
(function(){
  const RASTERS=['layer-light','layer-light-nl','layer-dark','layer-dark-nl'];
  /* Observed 2026-12-02 by fetching the a.basemaps.cartocdn.com light_nolabels / dark_nolabels tiles (z3-5) and counting
     pixels: the two dominant colours of each are land and sea. Expires if CARTO restyles its basemaps; tests/hist-basemap-continuity-checks.test.mjs
     holds these equal to the colours the Now map is described by. */
  /* THE SAME STYLE AS NOW, MINUS THE BORDERS. CARTO's raster is rendered from its own published vector style, so the
     past base is that style (land, water, roads, rails, buildings, parks) on CARTO's vector tiles with its political
     boundary layers left out — the picture Now shows, without the borders baked into its pixels. The flat colours
     below are the fallback while the style loads or if it cannot be had. Style: CARTO basemap-styles (CC BY 4.0). */
  const STYLE={light:'positron-nolabels-gl-style',dark:'dark-matter-nolabels-gl-style'};
  const _style={};   /* theme → resolved {source,layers} | null */
  const _asked={};
  function convert(j){
    if(!j||!j.sources||!Array.isArray(j.layers)) return null;
    const name=Object.keys(j.sources).find(k=>j.sources[k]&&j.sources[k].type==='vector'); if(!name) return null;
    const src=j.sources[name];
    const layers=j.layers.filter(l=>l.type!=='symbol'&&l['source-layer']!=='boundaries'&&(l.type==='background'||l.source===name)).map(l=>({...l,source:l.type==='background'?undefined:'imhb-carto'}));
    for(const l of layers) if(l.source===undefined) delete l.source;
    return layers.length?{source:{type:'vector',tiles:src.tiles,minzoom:src.minzoom,maxzoom:src.maxzoom,attribution:src.attribution},layers}:null;
  }
  function load(light){
    const k=light?'light':'dark';
    if(!_asked[k]){
      const key=window.CARTO_BASEMAP_KEY?'?key='+encodeURIComponent(window.CARTO_BASEMAP_KEY):'';
      _asked[k]=Promise.resolve(typeof fetch==='function'?fetch('https://basemaps.cartocdn.com/gl/'+STYLE[k]+'/style.json'+key).then(r=>r.ok?r.json():null):null)
        .then(j=>{ _style[k]=convert(j); }).catch(()=>{ _style[k]=null; }); }
    return _asked[k];
  }
  const CARTO={light:{land:'#fafaf8',water:'#d4dadc'},dark:{land:'#0e0e0e',water:'#2c353c'}};
  function definitions(light){
    const c=light?CARTO.light:CARTO.dark, water=c.water;
    return [
      {id:'imhb-ground',type:'background',paint:{'background-color':c.land}},
      {id:'imhb-water',type:'fill',source:'ofm','source-layer':'water',
        filter:['in',['get','class'],['literal',['ocean','lake','river']]],
        paint:{'fill-color':water,'fill-antialias':false}},
      {id:'imhb-rivers',type:'line',source:'ofm','source-layer':'waterway',
        filter:['all',['in',['get','class'],['literal',['river','stream']]],['!=',['get','brunnel'],'tunnel']],
        layout:{'line-cap':'round','line-join':'round'},
        paint:{'line-color':water,'line-width':['interpolate',['linear'],['zoom'],3,0.4,8,0.8,14,2,18,5]}}
    ];
  }
  const FLAT=['imhb-ground','imhb-water','imhb-rivers'];
  function apply(engine,{active,sat,light,labels=false}){
    const L=engine.layers, visible=!!active&&!sat;
    if(visible&&!L.hasSource('ofm')) return false;
    const defs=definitions(light), theme=light?'light':'dark';
    const before=visible?engine.scene.getStyle()?.layers?.find(l=>RASTERS.includes(l.id))?.id:undefined;
    if(visible){
      /* Insert at the map base, above the polar/world background and below
         overlays. A background added above us must not replace the land color. */
      for(const def of defs){
        if(!L.has(def.id)) L.add({...def,layout:{...def.layout,visibility:'none'}},before);
        for(const [key,value] of Object.entries(def.paint)) L.setPaint(def.id,key,value);
      }
    }
    /* the CARTO style, once it has arrived — and a re-apply when it does */
    let carto=false;
    const idOf=(k,l)=>'imhb-c-'+k+'-'+l.id;
    if(visible){
      const st=_style[theme];
      if(st){
        try{
          if(!L.hasSource('imhb-carto')) L.addSource('imhb-carto',st.source);
          for(const l of st.layers) if(!L.has(idOf(theme,l))) L.add({...l,id:idOf(theme,l),layout:{...l.layout,visibility:'none'}},before);
          carto=true;
        }catch(_){ carto=false; }
      } else load(light).then(()=>{ if(_style[theme]) try{ apply(engine,{active,sat,light,labels}); }catch(_){} });
    }
    for(const k of ['light','dark']){ const st=_style[k]; if(st) for(const l of st.layers){ const id=idOf(k,l); if(L.has(id)) L.setLayout(id,'visibility',(carto&&visible&&k===theme)?'visible':'none'); } }
    for(const def of defs) if(L.has(def.id)) L.setLayout(def.id,'visibility',(visible&&!carto)?'visible':'none');
    for(const id of RASTERS) if(L.has(id)){
      const on=!sat&&!active&&id===`layer-${light?'light':'dark'}${labels?'':'-nl'}`;
      L.setLayout(id,'visibility',on?'visible':'none');
    }
    window.IntMapCartoCredit?.();
    return true;
  }
  window.IntMapHistoricalBasemap={apply,definitions,palette:CARTO,styleLayers:(light)=>load(light).then(()=>_style[light?'light':'dark']||null)};
})();
