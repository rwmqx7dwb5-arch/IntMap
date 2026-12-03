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
  /* The dark raster is graded in the renderer (js/app-body.js layer-dark-nl: contrast 0.5, brightness-min 0.33, saturation 0.1), and a
     vector layer has no raster filter — so the same grade is applied to the style's COLOURS, with MapLibre's own raster formulas
     (saturation, then contrast about 0.5, then mix(brightness-min, brightness-max)). Measured on the Now map: #2c353c → #384650, #0e0e0e → #121212. */
  const GRADE={saturation:0.1,contrast:0.5,bmin:0.33,bmax:1};
  function gradeColor(s){
    let r,g,b,a=1,m;
    if((m=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s))){ let h=m[1]; if(h.length===3) h=h.split('').map(c=>c+c).join(''); r=parseInt(h.slice(0,2),16)/255; g=parseInt(h.slice(2,4),16)/255; b=parseInt(h.slice(4,6),16)/255; }
    else if((m=/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s))){ r=m[1]/255; g=m[2]/255; b=m[3]/255; if(m[4]!=null) a=+m[4]; }
    else return s;
    const sf=GRADE.saturation>0?1-1/(1.001-GRADE.saturation):-GRADE.saturation, cf=GRADE.contrast>0?1/(1-GRADE.contrast):1+GRADE.contrast, avg=(r+g+b)/3;
    const f=c=>{ c+=(avg-c)*sf; c=(c-0.5)*cf+0.5; c=GRADE.bmin+(GRADE.bmax-GRADE.bmin)*c; return Math.round(Math.min(1,Math.max(0,c))*255); };
    return 'rgba('+f(r)+','+f(g)+','+f(b)+','+a+')';
  }
  function grade(v){
    if(typeof v==='string') return gradeColor(v);
    if(Array.isArray(v)) return v.map(grade);
    if(v&&typeof v==='object'&&Array.isArray(v.stops)) return {...v,stops:v.stops.map(p=>Array.isArray(p)?[p[0],grade(p[1])]:p)};
    return v;
  }
  function gradePaint(paint){ const o={}; for(const k of Object.keys(paint||{})) o[k]=/-color$/.test(k)?grade(paint[k]):paint[k]; return o; }
  function convert(j,graded){
    if(!j||!j.sources||!Array.isArray(j.layers)) return null;
    const name=Object.keys(j.sources).find(k=>j.sources[k]&&j.sources[k].type==='vector'); if(!name) return null;
    const src=j.sources[name];
    const layers=j.layers.filter(l=>l.type!=='symbol'&&l['source-layer']!=='boundaries'&&(l.type==='background'||l.source===name)).map(l=>{ const o={...l}; if(l.type==='background') delete o.source; else o.source='imhb-carto'; if(graded) o.paint=gradePaint(l.paint); return o; });
    const tiles=(typeof window.cartoVectorTiles==='function')?window.cartoVectorTiles():src.tiles;
    return layers.length?{source:{type:'vector',tiles,minzoom:src.minzoom,maxzoom:src.maxzoom,attribution:src.attribution},layers}:null;
  }
  function load(light){
    const k=light?'light':'dark';
    if(!_asked[k]){
      _asked[k]=Promise.resolve(typeof window.cartoStyleJSON==='function'?window.cartoStyleJSON(STYLE[k]):null)
        .then(j=>{ _style[k]=convert(j,k==='dark'); }).catch(()=>{ _style[k]=null; }); }
    return _asked[k];
  }
  const CARTO={light:{land:'#fafaf8',water:'#d4dadc'},dark:{land:'#121212',water:'#384650'}};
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
      } else load(light).then(()=>{ if(_style[theme]) try{ window._applyBorders&&window._applyBorders(); }catch(_){} });   /* the state NOW — the call that asked may be stale (a return to Now while the style was on its way) */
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
