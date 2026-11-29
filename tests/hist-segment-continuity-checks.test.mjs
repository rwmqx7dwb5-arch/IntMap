import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deriveContinuity, publishedContinuity } from '../scripts/build-border-continuity.mjs';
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
  assert.deepEqual(publishedContinuity(data,JSON.parse(fs.readFileSync(new URL('../scripts/cshapes/review.json',import.meta.url))).sharedCourses),ledger);
});

test('every shared CShapes edge in the measured 49th-parallel reach qualifies in 1950 as in 2019',()=>{
  const first=at(data,ledger,19500701), last=at(data,ledger,20190701);
  const previous=makeRegion(first.features);
  const key=(a,b)=>[String(a),String(b)].sort().join('|');
  const canadian=new Set();
  for(const p of first.features.find(f=>f.properties._gw===20).geometry.coordinates)
    for(const ring of p) for(let i=1;i<ring.length;i++) canadian.add(key(ring[i-1],ring[i]));
  let checked=0;
  for(const p of first.features.find(f=>f.properties._gw===2).geometry.coordinates) for(const ring of p) {
    for(let i=1;i<ring.length;i++) {
      const x=(ring[i][0]+ring[i-1][0])/2,y=(ring[i][1]+ring[i-1][1])/2;
      if(x < -114 || x > -98 || Math.abs(y-49)>0.1 || !canadian.has(key(ring[i-1],ring[i]))) continue;
      assert.equal(previous.modernAt(x,y),false);
      for(const date of [first,last]) assert.deepEqual(date.evidence(x,y)?.sides,[2,20]);
      checked++;
    }
  }
  assert.equal(checked,43);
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
