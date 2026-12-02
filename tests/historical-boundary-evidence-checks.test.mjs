import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {clipLines, detailedLineCoverage, makeRegion, ownPieces, segmentEvidence, PRESENT_EPS_KM} from '../js/admin-present.js';
import {samePlace, SAME_PLACE_RECORDS, statedOtherwise} from '../js/border-same-place.js';
import {harness, historyAt} from '../scripts/place-history.mjs';
import {forAtlas, instantOf, journeyAt} from '../js/journey-through-time.js';

const js=fs.readFileSync(new URL('../js/time-borders.js',import.meta.url),'utf8');
const renderer=js.slice(js.indexOf('    function _prRegion(fc)'),js.indexOf('    const _presentSoon='));
/* (hist-border-continuity) the position hand-over, as js/time-borders.js loads it */
const renderWith=new Function('GE','shownFC','_csRings','_tOf','_GW2ISO','continuity','_strokeFor0',
  'clipLines','ownPieces','detailedLineCoverage','makeRegion','segmentEvidence',
  'samePlace','SAME_PLACE_RECORDS','statedOtherwise','PRESENT_EPS_KM',
  'let active=true,_prTiles=null,_pr={},_localOf=new WeakMap(),localCourses=null;'+renderer+'return _presentNow;');
const render=(...a)=>renderWith(...a,samePlace,SAME_PLACE_RECORDS,statedOtherwise,PRESENT_EPS_KM);

test('late tile detail swaps only its source edge, with ordered sides and a missing neighbour',()=>{
  // Different coordinates and orientation from the reported corridor. BEL and NLD
  // are test labels only. Swapping side metadata on identical geometry is rejected.
  const path=y=>[[13,y],[14,y]];
  const outline=(s,n)=>[[13,s],[14,s],[14,n],[13,n],[13,s]];
  const rings=[outline(-36.4,-36),outline(-36,-35.968),outline(-35.968,-35.55)];
  const line=(y,properties={},reverse=false)=>({type:'Feature',properties,
    geometry:{type:'LineString',coordinates:reverse?path(y).reverse():path(y)}});
  const fs=rings.map((r,i)=>({type:'Feature',geometry:{type:'Polygon',coordinates:[r]},properties:{_gw:i+1,_open:1}}));
  const fc={features:fs}, ids=new WeakMap(fs.map((f,i)=>[f.geometry,[[i]]]));
  const ledger={through:20191231,rings:{0:[[3,3,19000101,1,2]],1:[[1,1,19000101,1,2],[3,3,19000101,2,3]],
    2:[[1,1,19000101,2,3]]}};
  let features=[line(-36,{adm0_l:'BEL'})];
  const drawn=new Map(), GE=()=>({coords:{querySourceFeatures:()=>features},
    layers:{hasSource:()=>true,setSourceData:(id,f)=>drawn.set(id,f.features)}});
  const paint=render(GE,fc,ids,new WeakMap([[fc,19500701]]),{1:'FRA',2:'BEL',3:'NLD'},ledger,
    ()=>({features:[line(-36),line(-35.968)]}),clipLines,ownPieces,detailedLineCoverage,makeRegion,segmentEvidence);
  const latitudes=id=>drawn.get(id).map(f=>f.geometry.coordinates[0][1]);
  paint();
  assert.deepEqual(latitudes('imtb-now-src'),[-36]);
  assert.deepEqual(latitudes('imtb-ln-src'),[-35.968]);
  features=[line(-36,{adm0_r:'BEL'}),line(-35.968,{adm0_l:'BEL',adm0_r:'NLD'},true)];
  paint();
  assert.deepEqual(latitudes('imtb-now-src'),[-35.968]);
  assert.deepEqual(latitudes('imtb-ln-src'),[-36]);
  features=[];
  paint();
  assert.deepEqual(latitudes('imtb-ln-src'),[-36,-35.968]);
});

test('the Meuse treaty feeds both country faces, the point history, and exact route intersections',async()=>{
  const H=await harness('en');
  const old=instantOf({date:'2017-12-31'}), now=instantOf({date:'2018-01-01'});
  const [a,b]=await Promise.all([H.borders.collectionAt(old.when),H.borders.collectionAt(now.when)]);
  const instrument=JSON.parse(fs.readFileSync(new URL('../data/cshapes-continuity.json',import.meta.url)))
    .localCourses.find(c=>c.effective===20180101 && c.sides.includes(210));
  assert.equal(instrument.surveyPointIds.length,29);
  for(const [result,expected,precision] of [[a,instrument.before,'annex-map'],[b,instrument.after,'surveyed']]){
    const stroke=result.boundaryCourses.find(f=>f.proof.precision===precision);
    assert.deepEqual(stroke.geometry.coordinates,expected);
    for(const gw of instrument.sides){
      const f=result.fc.features.find(f=>f.properties._gw===gw&&!f.properties._coastSnap);
      const rings=f.geometry.type==='Polygon'?f.geometry.coordinates:f.geometry.coordinates.flat();
      for(const point of expected){
        assert.ok(rings.some(r=>r.some(v=>v[0]===point[0]&&v[1]===point[1])));
      }
    }
  }
  const record=await historyAt(H,5.695,50.804);
  const oldOwner=record.nation.entries.find(e=>e.from.k<=20171231&&20171231<e.to.k);
  const newOwner=record.nation.entries.find(e=>e.from.k===20180101);
  assert.equal(oldOwner.name,'Belgium');
  assert.equal(oldOwner.to.k,20180101);
  assert.equal(newOwner.name,'Netherlands');
  assert.equal(newOwner.from.edge,'stated');

  const coordinates=[[5.69,50.804],[5.703,50.804]];
  const read=instant=>journeyAt(coordinates,instant,{borders:H.borders,lang:'en'});
  const [oldTrip,newTrip]=await Promise.all([read(old),read(now)]);
  const [pre]=oldTrip.crossings, [post]=newTrip.crossings;
  assert.equal(oldTrip.crossings.length,1);
  assert.equal(newTrip.crossings.length,1);
  assert.equal(pre.evidence.precision,'annex-map');
  assert.equal(post.evidence.precision,'surveyed');
  assert.equal(pre.evidence.dateSource,post.evidence.dateSource);
  const atlas=forAtlas({journeys:[oldTrip,newTrip],differs:[]},'en');
  assert.equal(atlas.instants[1].crossingPoints[0].evidence.precision,'surveyed');
  assert.ok(pre.lng-post.lng>0.001);
  for(const [instant,precision] of [[old,'annex-map'],[now,'surveyed']]){
    for(const [lng,lat] of instrument.after.slice(1,-1)){
      const evidence=await H.borders.boundaryEvidenceAt(instant.when,{lng,lat});
      assert.equal(evidence.precision,precision);
      assert.equal(evidence.scope.minimumAreaKm2,10000);
    }
  }
});

test('two nearby edges between the same owners keep their own detailed supply',()=>{
  // An enclave has the same sides on its two long edges in opposite directions.
  const outer=[[10,34],[16,34],[16,36],[10,36],[10,34]];
  const island=[[11,34.9],[15,34.9],[15,34.932],[11,34.932],[11,34.9]];
  const fs=[
    {geometry:{type:'Polygon',coordinates:[outer,island]},properties:{_gw:1,_open:1}},
    {geometry:{type:'Polygon',coordinates:[island]},properties:{_gw:2,_open:1}},
  ];
  const fc={features:fs}, ids=new WeakMap([[fs[0].geometry,[[0,1]]],[fs[1].geometry,[[2]]]]);
  const ledger={through:20191231,rings:{1:[[1,4,19000101,1,2]],2:[[1,4,19000101,1,2]]}};
  const line=(y,properties={})=>({type:'Feature',properties,geometry:{type:'LineString',coordinates:[[11,y],[15,y]]}});
  const drawn=new Map();
  const GE=()=>({coords:{querySourceFeatures:()=>[line(34.9,{adm0_l:'NLD',adm0_r:'BEL'})]},
    layers:{hasSource:()=>true,setSourceData:(id,f)=>drawn.set(id,f.features)}});
  const paint=render(GE,fc,ids,new WeakMap([[fc,19500101]]),{1:'BEL',2:'NLD'},ledger,
    ()=>({features:[line(34.9),line(34.932)]}),clipLines,ownPieces,detailedLineCoverage,makeRegion,segmentEvidence);
  paint();
  assert.equal(drawn.get('imtb-now-src').length,1);
  assert.deepEqual(drawn.get('imtb-ln-src').map(f=>f.geometry.coordinates[0][1]),[34.932]);
});

test('two surveyed crossings within one regular sampling interval both survive',async()=>{
  const ring=(w,e)=>[[w,-0.1],[e,-0.1],[e,0.1],[w,0.1],[w,-0.1]];
  const a=0.0004, b=0.00044;
  const features=[
    {properties:{NAME:'West'},geometry:{type:'MultiPolygon',coordinates:[[ring(-1,a)],[ring(b,1)]]}},
    {properties:{NAME:'East'},geometry:{type:'Polygon',coordinates:[ring(a,b)]}},
  ];
  const records=[a,b].map(x=>({geometry:{type:'LineString',coordinates:[[x,-0.1],[x,0.1]]},proof:{precision:'surveyed'}}));
  const deps={borders:{collectionAt:()=>({fc:{features},boundaryCourses:records})},lang:'en'};
  const result=await journeyAt([[0,0],[0.001,0]],instantOf({date:'1980-02-27'}),deps);
  assert.deepEqual(result.sequence,['West','East','West']);
  assert.deepEqual(result.crossings.map(p=>+p.lng.toFixed(7)),[a,b]);
  assert.ok(result.legs[1].km<0.005);
});
