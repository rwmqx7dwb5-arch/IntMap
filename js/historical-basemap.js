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
  function apply(engine,{active,sat,light,labels=false}){
    const L=engine.layers, visible=!!active&&!sat;
    if(visible&&!L.hasSource('ofm')) return false;
    const defs=definitions(light);
    if(visible){
      /* Insert at the map base, above the polar/world background and below
         overlays. A background added above us must not replace the land color. */
      const before=engine.scene.getStyle()?.layers?.find(l=>RASTERS.includes(l.id))?.id;
      for(const def of defs){
        if(!L.has(def.id)) L.add({...def,layout:{...def.layout,visibility:'none'}},before);
        for(const [key,value] of Object.entries(def.paint)) L.setPaint(def.id,key,value);
      }
    }
    for(const def of defs) if(L.has(def.id)) L.setLayout(def.id,'visibility',visible?'visible':'none');
    for(const id of RASTERS) if(L.has(id)){
      const on=!sat&&!active&&id===`layer-${light?'light':'dark'}${labels?'':'-nl'}`;
      L.setLayout(id,'visibility',on?'visible':'none');
    }
    window.IntMapCartoCredit?.();
    return true;
  }
  window.IntMapHistoricalBasemap={apply,definitions,palette:CARTO};
})();
