import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { makeRenderWitness } from '../js/render-witness.js';
import { makeTurnRecorder } from '../js/atlas-turn-metrics.js';

test('a committed first tap includes lazy loading; an automatic mount and cancelled touch do not start the clock', async () => {
  const source = readFileSync(new URL('../js/atlas-loader.js',import.meta.url),'utf8').replace(/^import .*?;$/m,'');
  const listeners = new Map(), measurements = [];
  const button = { addEventListener(name, fn) { listeners.set(name,[...(listeners.get(name)||[]),fn]); } };
  const fire = name => (listeners.get(name)||[]).forEach(fn => fn({isTrusted:true}));
  let time = 0, nextFrame, mounted = false, load;
  const window = {IntMapLazy:{need:()=>new Promise(resolve=>{ load=resolve; }),hint(){}},IntMapDevice:{embedded:()=>false}};
  runInNewContext(source,{window,document:{getElementById:id=>id==='btn-community'?button:null,
    querySelector:()=>mounted?{getClientRects:()=>[{}]}:null},navigator:{userAgent:'iPhone'},performance:{
    now:()=>time,measure:(name,{start,end})=>measurements.push([name,end-start])},requestAnimationFrame:fn=>{nextFrame=fn;}});
  window.IntMapAtlas.wire();
  window.IntMapConsole={mountTab(){}};
  await window.IntMapAtlas.call('mountTab');
  assert.equal(nextFrame,undefined);
  delete window.IntMapConsole;
  fire('pointerdown'); fire('pointercancel');
  time=20; fire('pointerdown'); time=30; fire('click');
  const promise=window.IntMapAtlas.call('mountTab');
  time=110; window.IntMapConsole={mountTab(){mounted=true;}}; load(); await promise;
  time=115; nextFrame();
  assert.deepEqual(measurements,[['atlas.open_to_input',95]]);
  fire('click'); await window.IntMapAtlas.call('mountTab');
  assert.equal(measurements.length,1);
});

test('compose fits the narrow longitude interval occupied by islands across the seam', async () => {
  globalThis.window ??= globalThis;
  const { makeAtlasMapCompose } = await import('../js/atlas-map-compose.js');
  const fits = [];
  const engine = {
    layers: { hasSource: () => true, has: () => true, setSourceData() {}, setVisible() {}, getLayout: () => 'visible' },
    camera: { getZoom: () => 4, fitBounds(box) { fits.push(box); } },
    events: { onLayer() {}, on() {} }, render: { canvas: () => ({ style: {} }) },
  };
  const sites = new Map([['Atoll-A', 178], ['Atoll-B', -178.5], ['Atoll-C', -179.5]]);
  const compose = makeAtlasMapCompose({
    GE: () => engine, geocode: async name => ({ name, lat: 8, lng: sites.get(name) }),
  });
  const r = await compose.run({ items: Array.from(sites.keys(), name => ({name})) }, {turnId:'t'});
  assert.equal(r.exec.counts.placed, 3);
  assert.equal(fits.length, 1);
  const [w,,e] = r.exec.view.bounds;
  assert.ok(w < 178 && e > 181.5 && e - w < 5);
});

test('only requested IDs picked on uncovered map count when the camera settles', async () => {
  const panel = {left:20,top:60,right:120,bottom:110};
  const canvas = {clientWidth:100,clientHeight:100, getBoundingClientRect:()=>({left:20,top:10,width:100,height:100})};
  const pts = [['old',5,5], ['new',5,20], ['hidden',20,80]];
  const adapter = {
    getStyle:()=>({layers:[{id:'marks',source:'s',type:'circle'}]}), getZoom:()=>5, getCanvas:()=>canvas,
    isAnimating:()=>false, isVisible:()=>true, getPaint:()=>1,
    sourceData:()=>({type:'FeatureCollection',features:[{type:'Feature',properties:{id:'outside'},geometry:{type:'Point',coordinates:[40,70]}}]}),
    getBounds:()=>({getWest:()=>-10,getEast:()=>10,getSouth:()=>-15,getNorth:()=>15}),
    queryRenderedFeatures: ([[l,t],[r,b]]) => pts.filter(([,x,y]) => l<=x && x<=r && t<=y && y<=b).map(([id])=>({properties:{id}})),
  };
  const result = await makeRenderWitness({}).look(adapter, {observable:true,surfaces:{s:{state:'drawn'}}},
    {pixels:false,objectIds:{s:['hidden','new','outside']},occluder:()=>panel}, null, fn=>fn(true));
  assert.deepEqual(result.surfaces.s.objects,{seen:['new'],covered:['hidden'],outside:['outside'],unconfirmed:[]});
  assert.equal(result.surfaces.s.reason, 'panel_covered');
  assert.deepEqual(result.notSeen,['s']);
});

test('a canvas change entirely behind a panel does not prove a visible map on a high-density screen', async () => {
  const canvas={width:8,height:8,clientWidth:4,clientHeight:4,getBoundingClientRect:()=>({left:10,top:10,width:4,height:4})};
  let opacity=1;
  const adapter={getStyle:()=>({layers:[{id:'a',type:'fill',source:'s'}]}), getZoom:()=>5, getCanvas:()=>canvas,
    isVisible:()=>true, getPaint:()=>1, setPaint:(_id,prop,v)=>{if(prop==='fill-opacity') opacity=v;}, queryRenderedFeatures:()=>[], redraw(){}, sourceData:()=>null};
  const deps={makeCanvas:(width,height)=>{
    const bytes=new Uint8Array(width*height*4);
    return {width,height,getContext:()=>({
      clearRect(){ bytes.fill(0); },
      drawImage(_src,x,y,w,h){
        if (2>=x && 2<x+w && 6>=y && 6<y+h) bytes[((6-y)*width+2-x)*4]=opacity?200:0;
      },
      getImageData:()=>({data:bytes}),
    })};
  }};
  const observe=occluder=>makeRenderWitness(deps).look(adapter,{observable:true,surfaces:{s:{state:'drawn'}}},
    {occluder},null,fn=>fn(true));
  const covered=await observe(()=>({left:10,top:12,right:14,bottom:14}));
  assert.deepEqual(covered.surfaces.s.pixels,{looked:32,changed:0,peakReadBytes:512});
  assert.equal(covered.surfaces.s.verdict,'unconfirmed');
  const uncovered=await observe(()=>null);
  assert.equal(uncovered.surfaces.s.pixels.changed,1);
  assert.deepEqual(uncovered.seen,['s']);
});

test('paint observations distinguish overlapping point and line layers on the same source', async () => {
  const canvas = { width: 100, height: 40 };
  const layers = [{ id: 'link', type: 'line', source: 's' }, { id: 'marks', type: 'circle', source: 's' }];
  const features = [
    { id: 'path', layer: layers[0], geometry: { type: 'LineString', coordinates: [[20, 20], [80, 20]] } },
    { id: 'west', layer: layers[1], geometry: { type: 'Point', coordinates: [20, 20] } },
    { id: 'east', layer: layers[1], geometry: { type: 'Point', coordinates: [80, 20] } },
  ];
  const paint = new Map();
  let hideLine = false;
  const adapter = {
    getStyle: () => ({ layers }), getZoom: () => 5, getCanvas: () => canvas,
    isVisible: id => id !== 'link' || !hideLine,
    getPaint: (id, key) => paint.get(id + key),
    setPaint: (id, key, value) => paint.set(id + key, value),
    project: ([x, y]) => ({ x, y }),
    queryRenderedFeatures: (_bounds, opts) => features.filter(f => opts.layers.includes(f.layer.id)),
    sourceData: () => null, redraw() {},
  };
  const witness = makeRenderWitness({ makeCanvas(width, height) {
    const bytes = new Uint8Array(width * height * 4);
    return { width, height, getContext: () => ({
      clearRect() { bytes.fill(0); },
      drawImage(_src, left, top, w, h) {
        if (top > 20 || top + h <= 20) return;
        for (let x = Math.max(20, left); x < Math.min(81, left + w); x++) {
          let value = !hideLine && paint.get('linkline-opacity') !== 0 ? 100 : 0;
          if ((x === 20 || x === 80) && paint.get('markscircle-opacity') !== 0) value = 220;
          bytes[((20 - top) * width + x - left) * 4] = value;
        }
      },
      getImageData: () => ({ data: bytes }),
    }) };
  } });
  const draw = { observable: true, surfaces: { s: { state: 'drawn' } } };
  const observe = () => witness.look(adapter, draw, { objectIds: { s: ['path', 'west', 'east'] } }, null, fn => fn(true));
  const all = await observe();
  assert.deepEqual(all.seen, ['s']);
  assert.deepEqual(all.surfaces.s.objects.seen, ['path', 'west', 'east']);
  hideLine = true;
  const hidden = await observe();
  assert.deepEqual(hidden.unconfirmed, ['s']);
  assert.deepEqual(hidden.surfaces.s.objects.seen, ['west', 'east']);
  assert.deepEqual(hidden.surfaces.s.objects.unconfirmed, ['path']);
});

test('feature arrival and final display have separate clocks; incomplete views cannot confirm the whole map', () => {
  const startedAt=Date.UTC(2026,10,30);
  let ms = 80;
  const rec=makeTurnRecorder({startedAt,now:()=>startedAt+ms,turnKey:'turn1',emit(){}});
  rec.shown({mapWitness:{seen:0,unconfirmed:[{reason:'requested_features_unconfirmed',objects:{seen:['new']}}],observedAt:new Date(startedAt+60).toISOString()}});
  ms=230;
  const row=rec.recordAnswer({answerMode:'map',text:'Here is the map.',completion:'complete'},'turn1',
    {displayed:true,mapVisibility:{seen:0,total:1,unconfirmed:[{}]}});
  assert.deepEqual([row.first_feature_ms,row.feature_to_answer_ms,row.first_useful_ms,row.map_outcome],[60,170,60,'unobserved']);
});
