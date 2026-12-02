import { test, expect } from './helpers/app.js';

test('a packed GIS result follows the camera beyond the whole-array limit', async ({ app }) => {
  const page = app.page;
  const fixture = await page.evaluate(async () => {
    await window.IntMapLazy.need('gisCore');
    const gis = window.IntMapGis, engine = window.IntMapGeoEngine;
    const previousScale = globalThis.IntMapGisScale;
    const point = (id, x, y, category) => ({
      type: 'Feature', id, properties: { key: id, category },
      geometry: { type: 'Point', coordinates: [x,y] },
    });
    const features = [
      point('east', 179.8, 19, 'edge'),
      point('west', -179.8, 19, 'edge'),
      point('other-view', 60, -20, 'sparse'),
      ...Array.from({ length: 1700 }, (_, i) => point('filler-'+i, -110+(i%17)*2, 42+Math.floor(i/17)*0.1, 'dense')),
    ];
    const input = gis.data.add({ title:'Window fixture', features });
    try {
      globalThis.IntMapGisScale = {chunkAbovePositions:1};
      const buffered = await gis.ops.run({ op:'buffer', inputs:[input.id], params:{ radiusKm:0.1, steps:64 } });
      if (!buffered.ok) throw Error(buffered.why);
      const data = buffered.dataset;
      const whole = gis.data.add({ title:'Array control', features:await data.featuresAsync() });
      const spec = {field:'category', mode:'categorical'};
      engine.camera.jumpTo({center:[179.9,19], zoom:8});
      const control = await gis.draw(whole.id,{spec,fit:false});
      globalThis.IntMapGisScale = {materializeMaxPositions:2000,mapGroupPositions:2000};
      let refusal;
      try { await data.featuresAsync(); } catch(e) { refusal=e.why; }
      data.provenance.url='https://example.org/survey';
      data.provenance.edition='test edition';
      const drawn = await gis.atlas.draw({dataset:data.id,spec});
      const layer = window.GeoJSONUpload.find(data.id);
      return {
        input:input.id, whole:whole.id, data:data.id, positions:data.positions, refusal,
        control:control.sid, controlLegend:control.legend, drawn:drawn.sid, legend:drawn.legend,
        viewport:drawn.viewport, current:gis.data.versionOf(data.id), source:layer?.sourceQuality?.url,
      };
    } finally { globalThis.IntMapGisScale = previousScale; }
  });
  try {
    expect(fixture.positions).toBeGreaterThan(2000);
    expect(fixture.refusal).toBe('too-large-to-materialize');
    expect(fixture.viewport).toMatchObject({complete:true,loaded:2,version:fixture.current});
    expect(fixture.legend).toEqual(fixture.controlLegend);
    expect(fixture.source).toBe('https://example.org/survey');
    await expect.poll(() => page.evaluate(({control, drawn}) => {
      const engine = window.IntMapGeoEngine;
      const visible = sid => Array.from(new Set(engine.coords.queryRenderedFeatures(undefined,{layers:[sid+'-fill']})
        .map(f => f.properties.key))).sort();
      const select = sid => engine.layers.sourceData(sid)?.features.filter(f => ['east','west'].includes(f.properties.key));
      return {control:visible(control), drawn:visible(drawn), same:JSON.stringify(select(control))===JSON.stringify(select(drawn))};
    },fixture)).toMatchObject({control:expect.arrayContaining(['east']),drawn:expect.arrayContaining(['east']),same:true});
    await page.evaluate(() => window.IntMapGeoEngine.camera.jumpTo({center:[60,-20],zoom:8}));
    await expect.poll(() => page.evaluate(sid => window.IntMapGeoEngine.layers.sourceData(sid)?.features.map(f=>f.properties.key),fixture.drawn))
      .toEqual(['other-view']);
    const final = await page.evaluate(async fixture => {
      const gis=window.IntMapGis, engine=window.IntMapGeoEngine, uploads=window.GeoJSONUpload;
      const styled=await uploads.style(fixture.data,{field:'category',mode:'categorical'});
      const undone=engine.render.clearSurface(fixture.drawn);
      const afterUndo=!engine.layers.hasSource(fixture.drawn) && gis.data.has(fixture.data);
      const record=gis.data.get(fixture.data);
      const read=record.readWindow;
      let release, blockedSignal, block=false, started;
      const began=new Promise(resolve=>{ started=resolve; });
      record.readWindow=(box,signal)=>{
        if(!block) return read(box,signal);
        return new Promise(resolve=>{
          blockedSignal=signal;
          release=async()=>resolve(await read(box));
          started();
        });
      };
      const again=await gis.draw(fixture.data,{fit:false});
      block=true;
      engine.camera.jumpTo({center:[179.9,19],zoom:8});
      await began;
      gis.data.invalidate(fixture.data,'fixture-change');
      await release();
      await engine.render.ticking(1000);
      return {total:styled.legend?.total, undone, afterUndo, stopped:blockedSignal.aborted,
        staleGone:again.ok&&!engine.layers.hasSource(again.sid)};
    },fixture);
    expect(final).toEqual({total:1703,undone:true,afterUndo:true,stopped:true,staleGone:true});
  } finally {
    await page.evaluate(ids => {
      for(const id of ids){const it=window.GeoJSONUpload.find(id); if(it)window.GeoJSONUpload.remove(it.n); window.IntMapGis.data.remove(id);}
    },[fixture.data,fixture.whole,fixture.input]);
  }
});

test('the first draw from outside the dataset reports the fitted view', async ({ app }) => {
  const page = app.page;
  const result = await page.evaluate(async () => {
    const engine = window.IntMapGeoEngine;
    engine.camera.jumpTo({center:[55,-13],zoom:8});
    await window.IntMapLazy.need('gisCore');
    const gis = window.IntMapGis;
    const oldScale = globalThis.IntMapGisScale;
    const features = Array.from({length:1700}, (_, i) => ({
      type:'Feature', properties:{key:i}, geometry:{type:'Point',
        coordinates:[-63+(i%30)*0.01,24+Math.floor(i/30)*0.01]},
    }));
    const input = gis.data.add({features});
    let data, sid;
    try {
      globalThis.IntMapGisScale={chunkAbovePositions:1,materializeMaxPositions:2000,mapGroupPositions:2000};
      const op = await gis.ops.run({op:'buffer',inputs:[input.id],params:{radiusKm:1,steps:64}});
      if (!op.ok) throw Error(op.why);
      data=op.dataset.id;
      const drawn=await gis.atlas.draw({dataset:data});
      sid=drawn.sid;
      const surface=engine.render.drawn({sources:[sid]}).surfaces[sid];
      return {state:surface?.state,loaded:drawn.viewport?.loaded,drawn:drawn.ok};
    } finally {
      if (sid) engine.render.clearSurface(sid);
      if (data) gis.data.remove(data);
      gis.data.remove(input.id);
      globalThis.IntMapGisScale=oldScale;
    }
  });
  expect(result).toMatchObject({state:'drawn',drawn:true});
  expect(result.loaded).toBeGreaterThan(0);
});
