import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clipLines, detailedLineCoverage, ownPieces, segmentEvidence, PRESENT_EPS_KM } from '../js/admin-present.js';
import { samePlace, SAME_PLACE_RECORDS, statedOtherwise } from '../js/border-same-place.js';

// Exercise the two supplies handed to the map together. The source adapter holds exactly
// the features the vector tiles supplied, including a long edge crossing two claims.
const js=fs.readFileSync(new URL('../js/time-borders.js',import.meta.url),'utf8');
const renderer=js.slice(js.indexOf('    const _strokeFor=(fc,t)=>'),js.indexOf('    const _presentSoon='));
/* (hist-border-continuity) the renderer also hands a stretch over by position — js/border-same-place.js, given here as
   the module gives it; these lines carry no `_rec`, so no record of theirs is compared */
const renderWith=new Function('GE','shownFC','_prRegion','_strokeFor0','clipLines','ownPieces','detailedLineCoverage',
  'samePlace','SAME_PLACE_RECORDS','statedOtherwise','PRESENT_EPS_KM',
  'let active=true,_prTiles=null,continuity=null,localCourses=null;const _tOf=new WeakMap();'+renderer+'return _presentNow;');
const render=(...a)=>renderWith(...a,samePlace,SAME_PLACE_RECORDS,statedOtherwise,PRESENT_EPS_KM);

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
  const paint=render(GE,fc,()=>region,()=>({features:[line(0,4)]}),clipLines,ownPieces,detailedLineCoverage);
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
  render(GE,fc,()=>({at:early,empty:false,modernAt:()=>false}),()=>({features:[line(0,4)]}),
    clipLines,ownPieces,detailedLineCoverage)();
  assert.deepEqual(reaches('imtb-ln-src'),[[0,1],[1,3],[3,4]]);
  assert.deepEqual(drawn.get('imtb-ln-src').features.map(f=>f.properties.BORDERPRECISION),[undefined,1,undefined]);
});
