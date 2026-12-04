/* ============================================================================
 *  gis-buffer-worker — the buffer op answers the same on the page's thread and in the worker
 * ----------------------------------------------------------------------------
 *  ⚠ A REAL BROWSER, because the worker is src/gis-buffer-worker.js as the bundler emits it (a module
 *  worker with polygon-clipping inside it), and that is the one thing node cannot be asked about.
 *  What is measured is not 「worker が使われた」 — the op's own note says that, and an op that computed
 *  here and said `used` would pass it — but that EVERY feature's output is the byte-for-byte answer the
 *  page's kernel gives for it (許容幅 0): points on the seam and at a pole, a line, a polygon with a hole,
 *  a MultiPoint, and a geometry with nothing to buffer.
 * ==========================================================================*/
import { test, expect } from './helpers/app.js';

test('a buffer run in the worker is byte-for-byte the page kernel\'s answer', async ({ app }) => {
  test.setTimeout(240000);
  const page = app.page;
  const r = await page.evaluate(async () => {
    await window.IntMapLazy.need('gisCore');
    if (!window.IntMapData) return { ok: false, why: 'no IntMapData', have: Object.keys(window).filter((k) => /^IntMap/.test(k)) };
    const GG = window.IntMapGisGeometry;
    await GG.ready();
    let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const feats = [];
    for (let i = 0; i < 2000; i++) feats.push({ type: 'Feature', properties: { id: i }, geometry: { type: 'Point', coordinates: [120 + rnd() * 30, 20 + rnd() * 25] } });
    const ring = (cx, cy, rad, m) => { const o = []; for (let i = 0; i < m; i++) { const t = i / m * 2 * Math.PI; o.push([cx + rad * Math.cos(t) * (1 + 0.2 * Math.sin(5 * t)), cy + rad * Math.sin(t) * (1 + 0.2 * Math.sin(5 * t))]); } o.push(o[0]); return o; };
    for (let i = 0; i < 12; i++) {
      feats.push({ type: 'Feature', properties: { id: 'poly' + i }, geometry: { type: 'Polygon', coordinates: [ring(125 + i, 30, 0.6, 40), ring(125 + i, 30, 0.2, 12).reverse()] } });
      feats.push({ type: 'Feature', properties: { id: 'line' + i }, geometry: { type: 'LineString', coordinates: ring(140, 30 + i * 0.3, 0.4, 30).slice(0, 25) } });
    }
    feats.push({ type: 'Feature', properties: { id: 'seam' }, geometry: { type: 'Point', coordinates: [179.95, 10] } });
    feats.push({ type: 'Feature', properties: { id: 'pole' }, geometry: { type: 'Point', coordinates: [30, 89.95] } });
    feats.push({ type: 'Feature', properties: { id: 'multi' }, geometry: { type: 'MultiPoint', coordinates: [[100, 10], [100.02, 10.01], [101, 11]] } });
    feats.push({ type: 'Feature', properties: { id: 'none' }, geometry: null });
    const ds = (window.IntMapData || window.IntMapGis.data).add({ title: 'b', features: feats });
    const step = { op: 'buffer', inputs: [ds.id], params: { radiusKm: 5 } };

    const gaps = { w: 0 };
    let go = true, last = performance.now();
    const tick = () => { const n = performance.now(); gaps.w = Math.max(gaps.w, n - last); last = n; if (go) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const t0 = performance.now();
    const got = await window.IntMapGisOps.run(step);
    const ms = Math.round(performance.now() - t0);
    go = false;
    if (!got.ok) return { ok: false, why: got.why };
    const want = feats.filter((f) => f.geometry).map((f) => GG.attempt.bufferKm(f.geometry, 5, 64));
    const out = got.dataset.features();
    if (!out.length) return { ok: false, why: "the run registered no rows" };
    const same = out.length === want.filter((w) => w.ok && w.geometry).length
      && out.every((f, i) => JSON.stringify(f.geometry) === JSON.stringify(want.filter((w) => w.ok && w.geometry)[i].geometry));
    return { ok: true, worker: got.stats && got.stats.worker, n: out.length, same, ms, maxGap: Math.round(gaps.w) };
  });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  expect(r.worker, 'the op must say the worker carried it').toMatch(/^used: \d+ of \d+ features$/);
  expect(r.same, 'worker and page kernel disagree').toBe(true);
  console.log('buffer worker spec', JSON.stringify(r));
});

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
      const select = sid => engine.layers.sourceData(sid)?.features
        .filter(f => ['east','west'].includes(f.properties.key))
        .map(f => ({ geometry: f.geometry, properties: f.properties }));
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

test('a saved packed input can be reopened and read after its saved project is deleted', async ({ app }) => {
  const result = await app.page.evaluate(async () => {
    await window.IntMapLazy.need('gisCore');
    const gis = window.IntMapGis;
    const previous = globalThis.IntMapGisScale;
    const source = gis.data.add({ features: Array.from({ length: 1700 }, (_, index) => ({
      type: 'Feature', properties: { sequence: index }, geometry: { type: 'Point', coordinates: [index / 100, 3] },
    })) });
    let projectId, outputId;
    try {
      globalThis.IntMapGisScale = { chunkAbovePositions: 1, materializeMaxPositions: 5, residentBytes: 4096 };
      const buffered = await gis.ops.run({ op: 'buffer', inputs: [source.id], params: { radiusKm: 1, steps: 64 } });
      if (!buffered.ok) throw new Error(buffered.why);
      outputId = buffered.dataset.id;
      // Save this packed record as an input body. A derived result would be saved as its recipe.
      buffered.dataset.provenance = { kind: 'import', format: 'geojson' };
      const expected = await buffered.dataset.geometryAt(100);
      gis.data.remove(source.id);
      const saved = await gis.project.save('Packed body');
      if (!saved.ok) throw new Error(JSON.stringify(saved));
      projectId = saved.id;
      const listing = await gis.project.list();
      gis.data.remove(outputId);
      const loaded = await gis.project.load(projectId);
      if (!loaded.ok) throw new Error(JSON.stringify(loaded));
      const removed = await gis.project.remove(projectId);
      if (!removed.ok) throw new Error(JSON.stringify(removed));
      projectId = null;
      const record = gis.data.get(outputId);
      return { listed: listing.some(item => item.id === saved.id), spilled: record.spilled(),
        count: record.count, attributes: record.attributeRows(99, 3).map(f => f.properties.sequence),
        geometry: JSON.stringify(await record.geometryAt(100)) === JSON.stringify(expected) };
    } finally {
      if (projectId) await gis.project.remove(projectId);
      if (outputId) gis.data.remove(outputId);
      gis.data.remove(source.id);
      globalThis.IntMapGisScale = previous;
    }
  });
  expect(result).toMatchObject({ listed: true, count: 1700, attributes: [99, 100, 101], geometry: true });
  expect(result.spilled).toBeGreaterThan(0);
});
