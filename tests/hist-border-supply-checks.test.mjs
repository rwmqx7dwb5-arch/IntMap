import test from 'node:test';
import assert from 'node:assert/strict';
import {segmentEvidence} from '../js/admin-present.js';
import {borderStrokePainter} from './helpers/time-borders-strokes.mjs';

// Exercise the two supplies handed to the map together, including a long edge crossing two claims.
test('the two plotted sources partition a long edge at evidence and tile boundaries and recover on unload',()=>{
  const line=(a,b)=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[[a,0],[b,0]]}});
  const ring=[[0,0],[4,0],[4,1],[0,1],[0,0]];
  const fc={features:[{geometry:{type:'Polygon',coordinates:[ring]},properties:{_gw:1}}]};
  // Only the middle half of the long edge has a proven present-day course.
  const proof=segmentEvidence(fc.features,{scale:1,rings:{},parts:{0:{1:[[1,3,19000101,1,2]]}},through:20191231},
    19500701,()=>[[0]]);
  const region={at:proof,empty:false,modernAt:(x,y)=>proof(x,y)?.kind==='continuous'};
  let tiles=[line(0,4)];
  const drawn=new Map();
  const GE=()=>({coords:{querySourceFeatures:()=>tiles},layers:{hasSource:()=>true,setSourceData:(id,fc)=>drawn.set(id,fc)}});
  const _strokeFor0=()=>({features:[line(0,4)]});
  const {paint}=borderStrokePainter(19500701,{GE,shownFC:fc,_prRegion:()=>region,_strokeFor0});
  const longitude=p=>+p[0].toFixed(9);
  const reaches=id=>drawn.get(id).features.map(f=>[longitude(f.geometry.coordinates[0]),longitude(f.geometry.coordinates.at(-1))]);
  paint();
  assert.deepEqual(reaches('imtb-now-src'),[[1,3]]);
  assert.deepEqual(reaches('imtb-ln-src'),[[0,1],[3,4]]);
  tiles=[line(1.5,2.5)];
  paint();
  assert.deepEqual(reaches('imtb-now-src'),[[1.5,2.5]]);
  assert.deepEqual(reaches('imtb-ln-src'),[[0,1.5],[2.5,4]]);
  tiles=[];
  paint();
  assert.deepEqual(reaches('imtb-now-src'),[]);
  assert.deepEqual(reaches('imtb-ln-src'),[[0,4]]);
  // A pre-effective course still splits the fallback into precise/approximate
  // reaches, including when the page received no modern tiles at all.
  const review={effective:20000101};
  const early=segmentEvidence(fc.features,{scale:1,rings:{},reviews:[review],
    parts:{0:{1:[[1,3,20000101,1,2,0]]}},through:20191231},19500701,()=>[[0]]);
  borderStrokePainter(19500701,{GE,shownFC:fc,_prRegion:()=>({at:early,empty:false,modernAt:()=>false}),_strokeFor0}).paint();
  assert.deepEqual(reaches('imtb-ln-src'),[[0,1],[1,3],[3,4]]);
  assert.deepEqual(drawn.get('imtb-ln-src').features.map(f=>f.properties.BORDERPRECISION),[undefined,1,undefined]);
});
