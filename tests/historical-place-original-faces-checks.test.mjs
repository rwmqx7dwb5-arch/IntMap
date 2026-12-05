import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { importModule } from './helpers/import-module.mjs';
import { clockStub } from './helpers/clock-stub.mjs';
import { HIST_ADMIN_GAPS, IntMapBorderCoast } from '../js/border-coast.js';
import { coverageFaceBounds, locateCoverageFacesAtPoint } from '../js/historical-coverage-faces.js';

const rect = (a,b) => [[a,0],[b,0],[b,2],[a,2],[a,0]];

test('the all-time place lookup reconciles the exact original edition in both directions', async () => {
  const dates = { start:{raw:'1900-01-01'}, end:{raw:'1950-01-01'} };
  const overview = rect(0,2);
  const row = ['Province',4,1900,1,1,1950,1,1,[[0]],{en:'Province'},1001];
  const later = ['Later scope',4,1950,1,1,2000,1,1,[[0]],{en:'Later scope'},1001];
  const original = {type:'Polygon',coordinates:[rect(1,3)]};
  const source = {publisher:'OpenHistoricalMap',relation:1001,sha256:'a'.repeat(64),start:'1900-01-01',end:'1950-01-01'};
  const face = {id:1001,level:4,from:19000101,until:19500101,source,geometry:original,
    coarse:IntMapBorderCoast.geometryKey([[overview]]),file:'source.json.gz',bounds:coverageFaceBounds(original)};
  const index = new Map([[1001,[face]]]);
  let sourceAvailable = true;
  const win = { addEventListener() {}, IntMapMemBudget:{deviceIsPhone:()=>true,maySpeculate:()=>false} };
  win.window = win;
  win.__HISTADM1 = {v:1,src:'test',since:1850,tolerance:.02,levels:[3,4],
    rings:[overview],dates:{1001:dates},feats:[row,later]};
  const ctx = vm.createContext({window:win,console,Promise,Math,JSON,Number,Array,Date,Set,Map,isFinite,URL});
  for (const file of ['hist-scale.js','hist-bundles.js','label-scale.js'])
    vm.runInContext(readFileSync(new URL('../js/'+file,import.meta.url),'utf8'),ctx);
  const clock = clockStub({on(){},onIntent(){}});
  const {timeAdmin1} = await importModule('js/time-admin1.js',{
    globals:{window:win,navigator:{},document:{getElementById:()=>null}},
    mocks:{
      'js/chronos.js':{IntMapTime:clock},
      'js/geo-engine.js':{IntMapGeoEngine:{hasRenderer:()=>true,events:{on(){},once(){},onLayer(){}}}},
      'js/lang-registry.js':{IntMapLang:{pickArgs:()=>((...a)=>a),pick:()=>({arr:a=>a[0]}),htmlTag:()=> 'en'}},
      'js/border-coast.js':{IntMapBorderCoast:{geometryKey:IntMapBorderCoast.geometryKey,onArrive(){}},HIST_ADMIN_GAPS},
      'js/historical-coverage-faces.js':{
        locateCoverageFacesAtPoint:(x,y,overview,opts)=>locateCoverageFacesAtPoint(x,y,overview,
          {...opts,index,load:async()=>sourceAvailable ? [face] : null}),
      },
    },
  });
  const admin = timeAdmin1({canDraw:()=>false,lang:'en',isMobile:()=>true});
  const added = await admin.placeRecords(2.5,1);
  assert.deepEqual(added.map(r=>r.s),[19000101]);
  assert.equal(added[0].e,19500101);
  assert.equal(added[0].id.relation,1001);
  assert.deepEqual(added[0].record.geometrySource,source);
  const removed = await admin.placeRecords(.5,1);
  assert.deepEqual(removed.map(r=>r.s),[19500101]);
  assert.equal(removed[0].record.geometrySource,undefined);
  const overlapping = await admin.placeRecords(1.5,1);
  assert.deepEqual(overlapping.map(r=>r.s),[19000101,19500101]);
  sourceAvailable = false;
  const fallback = await admin.placeRecords(.5,1);
  assert.deepEqual(fallback.map(r=>r.s),[19000101,19500101]);
  assert.ok(fallback.every(r=>!r.record.geometrySource));
});
