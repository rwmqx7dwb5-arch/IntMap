import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deriveContinuity, publishedContinuity, regionalCShapesReference } from '../scripts/build-border-continuity.mjs';
import { makeRegion, segmentEvidence, detailedLineCoverage, clipLines } from '../js/admin-present.js';

const body = fs.readFileSync(new URL('../data/cshapes.js',import.meta.url),'utf8');
const data = JSON.parse(body.slice(body.indexOf('=')+1).trim().replace(/;$/, ''));
const ledger = JSON.parse(fs.readFileSync(new URL('../data/cshapes-continuity.json',import.meta.url)));
const ymd = (r,i) => r[i]*10000+r[i+1]*100+r[i+2];

function at(d,l,t) {
  const features = d.feats.filter(f => ymd(f,2)<=t && ymd(f,5)>=t).map(f=>({
    ids:f[8], properties:{_gw:f[1],_open:ymd(f,5)>=l.through},
    geometry:{type:'MultiPolygon',coordinates:f[8].map(p=>p.map(i=>d.rings[i]))}
  }));
  return {features, evidence:segmentEvidence(features,l,t,f=>f.ids)};
}

test('the shipped shared-segment index reproduces from every dated CShapes row',()=>{
  const review=JSON.parse(fs.readFileSync(new URL('../scripts/cshapes/review.json',import.meta.url)));
  assert.deepEqual(publishedContinuity(data,review.sharedCourses,review.localCourses),ledger);
});

test('a regional reference changes only with its selected outline or reference day', () => {
  const square = x => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]];
  const authority = (owner, ring) => ['Unit ' + owner, owner, 2006, 6, 5, 2019, 12, 31, [[ring]]];
  const dataset = { rings: [square(0), square(2)], feats: [authority(740, 0), authority(340, 1)] };
  const initial = regionalCShapesReference(dataset, 740);
  assert.equal(initial.basis.through, 20191231);
  dataset.feats[1][4] = 3;
  dataset.rings[1] = square(3);
  assert.deepEqual(regionalCShapesReference(dataset, 740), initial);
  dataset.rings[0] = square(1);
  assert.notEqual(regionalCShapesReference(dataset, 740).basis.outlineSha256, initial.basis.outlineSha256);
  dataset.feats[0][7] = 30;
  assert.equal(regionalCShapesReference(dataset, 740), null);
});

test('every shared CShapes edge in the measured 49th-parallel reach qualifies in 1950 as in 2019',()=>{
  const first=at(data,ledger,19500701), last=at(data,ledger,20190701);
  const previous=makeRegion(first.features);
  const key=(a,b)=>[String(a),String(b)].sort().join('|');
  const canadian=new Set();
  for(const p of first.features.find(f=>f.properties._gw===20).geometry.coordinates)
    for(const ring of p) for(let i=1;i<ring.length;i++) canadian.add(key(ring[i-1],ring[i]));
  let checked=0, exact=0;
  for(const p of first.features.find(f=>f.properties._gw===2).geometry.coordinates) for(const ring of p) {
    for(let i=1;i<ring.length;i++) {
      const x=(ring[i][0]+ring[i-1][0])/2,y=(ring[i][1]+ring[i-1][1])/2;
      if(x < -114 || x > -98 || Math.abs(y-49)>0.1) continue;
      assert.equal(previous.modernAt(x,y),false);
      for(const date of [first,last]) assert.deepEqual(date.evidence(x,y)?.sides,[2,20]);
      if(canadian.has(key(ring[i-1],ring[i]))) exact++;
      checked++;
    }
  }
  assert.equal(exact,43);
  assert.equal(checked,52);
  assert.equal(first.evidence(-106,49).since,19250717);
  // The treaty took effect upon exchange of ratifications; it was signed months earlier.
  const before=at(data,ledger,19250716), after=at(data,ledger,19250717);
  assert.equal(before.evidence(-100.25209,48.99986).kind,'era');
  assert.equal(after.evidence(-100.25209,48.99986).since,19250717);
});

test('a gap, a shift that reverses, or another holder interrupts a course even with matching endpoints years later',()=>{
  const square=(w,e)=>[[w,0],[e,0],[e,1],[w,1],[w,0]];
  const row=(id,s,e,r)=>['Unit '+id,id,2000,1,s,2000,1,e,[[r]]];
  for(const middle of [[],[row(1,4,5,2)],[row(3,4,5,0)]]){
    const d={src:'test source',rings:[square(0,1),square(1,2),square(-1,0)],feats:[
      row(1,1,3,0),...middle,row(1,6,10,0),row(2,1,10,1)
    ]};
    const l=deriveContinuity(d);
    assert.equal(at(d,l,20000101).evidence(1,0.5)?.kind,'era');
    assert.equal(at(d,l,20000106).evidence(1,0.5)?.since,20000106);
    assert.equal(at(d,l,20000106).evidence(1,8),null);
  }
});

test('a partly loaded detailed tile keeps the missing reach; only documented approximate runs carry that precision',()=>{
  const line=coordinates=>({type:'Feature',geometry:{type:'LineString',coordinates},properties:{name:'shared'}});
  const local=[line([[0,0],[1,0]])], covered=detailedLineCoverage(local);
  assert.equal(covered(0.5,0.01),true);
  assert.equal(covered(2,0),false);
  assert.equal(detailedLineCoverage([])(0,0),false);
  const era=clipLines([line([[0,0],[1,0],[2,0],[3,0]])],(x,y)=>covered(x,y)?false:x<2?'approximate':true);
  assert.deepEqual(era.map(f=>f.geometry.coordinates),[[[1,0],[2,0]],[[2,0],[3,0]]]);
  assert.deepEqual(era.map(f=>f.properties.BORDERPRECISION),[1,undefined]);
});

test('two owners on the same land are not neighbours; newer local instruments take priority in either input order',()=>{
  const sq=(x)=>[[x,0],[x+1,0],[x+1,1],[x,1],[x,0]];
  const row=(id,r)=>['unit',id,2000,1,1,2019,12,31,[[r]]];
  const d={src:'map',rings:[sq(0),sq(1).reverse()],feats:[row(1,0),row(2,1)]};
  const older={id:'a',source:'Old survey',url:'https://example.test/a',sides:[1,2],within:[0,0,2,1],effective:20050110};
  const newer={...older,id:'b',source:'Later treaty',url:'https://example.test/b',effective:20160501};
  for(const reviews of [[older,newer],[newer,older]]){
    const l=deriveContinuity(d,reviews);
    assert.equal(at(d,l,20160430).evidence(1,0.5).kind,'era');
    const proof=at(d,l,20160501).evidence(1,0.5);
    assert.equal(proof.since,newer.effective);
    assert.equal(proof.review.source,newer.source);
    assert.equal(proof.review.url,newer.url);
  }
  d.feats[1]=row(2,0);
  assert.deepEqual(deriveContinuity(d).rings,{});
});

test('only the shared portion of differently subdivided collinear outlines qualifies, in either direction',()=>{
  const row=(id,r)=>['unit',id,2000,1,1,2019,12,31,[[r]]];
  const line=coordinates=>({geometry:{type:'LineString',coordinates}});
  for(const map of [(x,y)=>[x,y],(x,y)=>[x,y-x],(x,y)=>[y-x,x]]){
    const ring=points=>points.map(([x,y])=>map(x,y));
    const first=ring([[0,0],[6,6],[0,6],[0,0]]);
    const second=ring([[1,1],[2,2],[4,4],[4,0],[1,1]]);
    for(const other of [second,[...second].reverse()]){
      const d={src:'map',rings:[first,other],feats:[row(1,0),row(2,1)]};
      const evidence=at(d,deriveContinuity(d),20000101).evidence;
      for(const x of [1.5,2.5,3.5]) assert.equal(evidence(...map(x,x)).kind,'continuous');
      for(const x of [0.5,4.5]) assert.equal(evidence(...map(x,x)).kind,'era');
      for(const coords of [[map(0,0),map(6,6)],[map(6,6),map(0,0)]]){
        const [piece]=clipLines([line(coords)],(x,y)=>evidence(x,y)?.kind==='continuous',evidence.breaks);
        const expected=[map(1,1),map(4,4)];
        if(coords[0].some(v=>v!==0)) expected.reverse();
        assert.deepEqual([piece.geometry.coordinates[0],piece.geometry.coordinates.at(-1)].map(p=>p.map(v=>Math.round(v*1e8)/1e8)),expected);
      }
    }
    const d={src:'map',rings:[first,second.map(([x,y])=>[x+0.00001,y+0.00002])],feats:[row(1,0),row(2,1)]};
    const shifted=deriveContinuity(d);
    assert.deepEqual([shifted.rings,shifted.parts],[{},{}]);
  }
});

test('a tile covering the middle of a long source edge leaves both extensions intact',()=>{
  const line=coordinates=>({geometry:{type:'LineString',coordinates}});
  const covered=detailedLineCoverage([line([[1,0],[2,0]])]);
  const pieces=clipLines([line([[0,0],[3,0]])],(x,y)=>!covered(x,y),covered.breaks);
  assert.deepEqual(pieces.map(f=>f.geometry.coordinates),[[[0,0],[1,0]],[[2,0],[3,0]]]);
  assert.equal(covered(2.005,0),false);
  assert.equal(covered.mayCover([0,0],[3,0]),true);
  assert.equal(covered.mayCover([0,10],[3,10]),false);
});

test('at the eastern treaty endpoint source-edge rounding cannot alternate claims along a tile line',()=>{
  const e=at(data,ledger,19250716).evidence;
  const a=[-95.15327453613281,49.38460779401288],b=[-95.14984130859375,49.38058470821156];
  for(let i=0;i<=24;i++){
    const p=a.map((v,j)=>v+(b[j]-v)*i/24);
    assert.equal(e(...p)?.kind,'era');
  }
});

test('a change of holder on half a long shared edge interrupts only that half',()=>{
  const box=(w,s,e,n)=>[[w,s],[e,s],[e,n],[w,n],[w,s]];
  const row=(id,r,s,e)=>['unit',id,2000,1,s,2000,1,e,[[r]]];
  const d={src:'map',rings:[box(0,0,4,1),box(0,-1,2,0),box(2,-1,4,0),box(0,-1,4,0)],
    feats:[row(1,0,1,10),row(2,1,1,5),row(3,2,1,5),row(2,3,6,10)]};
  const l=deriveContinuity(d),early=at(d,l,20000101).evidence,late=at(d,l,20000110).evidence;
  assert.equal(early(1,0).since,20000101);
  assert.equal(early(3,0).kind,'era');
  assert.equal(late(3,0).since,20000106);
});

test('a detailed line that passes beside a treaty endpoint splits at its actual evidence transition',()=>{
  const e=at(data,ledger,19250716).evidence;
  const a=[-95.14640808105469,49.38013767834596], b=[-95.14503479003906,49.378349518218926];
  const point=t=>a.map((v,i)=>v+(b[i]-v)*t);
  const cuts=[0,...e.breaks(a,b),1];
  assert.ok(cuts.length>2);
  for(let i=1;i<cuts.length;i++){
    const lo=cuts[i-1],hi=cuts[i],kind=e(...point((lo+hi)/2)).kind;
    for(let j=1;j<100;j++) assert.equal(e(...point(lo+(hi-lo)*j/100)).kind,kind);
  }
});
