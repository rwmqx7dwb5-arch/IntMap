import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { harness } from '../scripts/place-history.mjs';
import { countryCourses } from '../js/hist-country-courses.js';
import { instantOf, journeyAt } from '../js/journey-through-time.js';
import { featuresAt, ptInPoly } from '../js/routing-ops.js';

const when=date=>instantOf({date});
const nationalAt=(history,date)=>history.nation.entries.filter(e=>e.from.k<=date&&date<e.to.k).map(e=>e.name);
const point=([lng,lat])=>({lng,lat});

test('Dahala: the archived partition, point history, and exact route crossings agree before and after exchange',async()=>{
  const H=await harness('en');
  const since=when('2015-07-31'), from=when('2015-08-01');
  const p=[88.762161,26.149911];
  const [old,next]=await Promise.all([H.borders.collectionAt(since.when),H.borders.collectionAt(from.when)]);
  const owners=fc=>featuresAt(...p,fc.features).map(f=>f.properties.NAME);
  assert.deepEqual(owners(old.fc),['India']);
  assert.deepEqual(owners(next.fc),['Bangladesh']);

  const raw=JSON.parse(await readFile(new URL('../data/cshapes-continuity.json',import.meta.url),'utf8'));
  const record=raw.localCourses.find(c=>c.faces?.some(f=>f.id===201285999));
  const layer=countryCourses([record]);
  const patch=layer.apply(next.fc.features,20150731);
  const drawn=layer.draw([],patch.applied);
  assert.deepEqual(drawn.map(f=>f.geometry.coordinates),record.faces.map(f=>f.ring));
  const historical=old.boundaryCourses.filter(s=>s.proof.review.id===record.id);
  assert.deepEqual(historical.map(s=>s.geometry.coordinates),drawn.map(s=>s.geometry.coordinates));
  assert.equal(next.boundaryCourses.some(s=>s.proof.review.id===record.id),false);

  const history=await H.PH.placeHistory(point(p),since.when);
  assert.deepEqual(nationalAt(history,20150731),['India']);
  assert.deepEqual(nationalAt(history,20150801),['Bangladesh']);
  assert.equal(history.nation.entries.find(e=>e.from.k===20150801).from.edge,'stated');
  assert.equal(history.boundaryEvidence.review.id,record.id);
  assert.equal(history.boundaryEvidence.precision,'approximate');
  assert.equal((await H.borders.boundaryEvidenceAt(from.when,point(p))).phase,'after');

  const route=[[88.748,p[1]],[88.79,p[1]]];
  const read=instant=>journeyAt(route,instant,{borders:H.borders});
  const [a,b]=await Promise.all([read(since),read(from)]);
  assert.deepEqual(a.sequence,['Bangladesh','India','Bangladesh','India','Bangladesh','India','Bangladesh']);
  assert.deepEqual(a.crossings.map(x=>+x.lng.toFixed(9)),[88.750560042,88.760513912,88.761799631,88.762734678,88.765768549,88.785036678]);
  assert.ok(a.crossings.every(x=>x.evidence.review.id===record.id&&x.evidence.precision==='approximate'));
  assert.deepEqual(b.sequence,['Bangladesh']);
  assert.deepEqual(b.crossings,[]);
});

test('official regional editions bridge the CShapes horizon and distinguish direct and inferred membership',async()=>{
  const H=await harness('en');
  const at=point([136.9066,35.1815]);
  const record=await H.PH.placeHistory(at,when('2024-06-15').when);
  for(const k of [20191231,20200101,20240615,20260101]) assert.deepEqual(nationalAt(record,k),['Japan']);
  assert.deepEqual(nationalAt(record,20260102),['Japan']);
  assert.equal(record.boundaryEvidence.kind,'interior-continuity');
  assert.equal(record.boundaryEvidence.temporalCoverage,'between-observations');
  const confirm=await H.borders.boundaryEvidenceAt(when('2026-01-01').when,at);
  const inferred=await H.borders.boundaryEvidenceAt(when('2026-01-02').when,at);
  assert.equal(confirm.temporalCoverage,'observed-edition');
  assert.equal(inferred.temporalCoverage,'inferred-to-present');
  assert.equal(inferred.observedThrough,20260101);
  assert.match(inferred.modernSource.source,/Natural Earth/);
  assert.deepEqual(record.boundaryEvidence.observationDates,Array.from({length:8},(_,i)=>(2019+i)*10000+101));
  const route=[[at.lng,at.lat],[136.907,35.177]], d=when('2024-06-15');
  const trip=await journeyAt(route,d,{borders:H.borders});
  assert.deepEqual(trip.sequence,['Japan']);
  assert.equal(trip.record.evidence.review.id,record.boundaryEvidence.review.id);
  assert.equal(trip.modern,false);
  for (const p of [[136.882,35.172],[137.17078,35.08639]]) {
    const nearby=await H.PH.placeHistory(point(p),d.when);
    assert.deepEqual(nationalAt(nearby,20240615),['Japan']);
    assert.equal(nearby.boundaryEvidence.kind,'interior-continuity');
  }
  const outside=point([135.7681,35.0116]);
  const unchangedPreview=await H.PH.placeHistory(outside,d.when);
  assert.deepEqual(nationalAt(unchangedPreview,20240615),[]);
  assert.equal(unchangedPreview.boundaryEvidence.temporalCoverage,'undated-modern-preview');
  const changedExtent=point([136.798741780,35.047347725]);
  const variation=await H.borders.boundaryEvidenceAt(d.when,changedExtent);
  assert.equal(variation.temporalCoverage,'edition-footprints-differ');
  assert.ok(!variation.effective);

});

test('a line leaving a concave verified area does not inherit its date from its endpoints',async()=>{
  const geometry={type:'Polygon',coordinates:[[[0,0],[4,0],[4,4],[3,4],[3,1],[1,1],[1,4],[0,4],[0,0]]]};
  const feature={type:'Feature',geometry,properties:{NAME:'Example'}};
  const area={feature,evidence:{source:'fixture'},holds:(x,y)=>ptInPoly([x,y],geometry)};
  const borders={collectionAt:()=>({modern:true,reviewedInteriors:[area],temporalCoverage:'undated-modern-preview'})};
  const d=when('2024-01-01');
  const inside=await journeyAt([[0.5,3],[0.5,2]],d,{borders});
  assert.equal(inside.record.tier,'dated-interior');
  const leaves=await journeyAt([[0.5,3],[3.5,3]],d,{borders,land:()=>({features:[feature]})});
  assert.equal(leaves.record.temporalCoverage,'undated-modern-preview');
});

test('the reviewed 49th-parallel course controls the outlines, draw source and exact route crossing',async()=>{
  const H=await harness('en');
  const p=[-106,48.99957206472415];
  const route=[[p[0],48.99],[p[0],49.01]];
  const ledger=JSON.parse(await readFile(new URL('../data/cshapes-continuity.json',import.meta.url),'utf8'));
  const record=ledger.localCourses.find(c=>c.continuationOf==='lake-of-the-woods-rockies-1925');
  const layer=countryCourses([record]);
  const before=when('1925-07-16'), starts=when('1925-07-17'), recent=when('2019-07-01');
  const original=await H.borders.collectionAt(before.when);
  for(const at of [starts,when('1950-07-01'),recent]){
    const c=await H.borders.collectionAt(at.when);
    const exact=c.boundaryCourses.find(f=>f.proof.review.id===record.id&&f.proof.precision==='mapped-line');
    const features=layer.draw([],layer.apply(original.fc.features,19250717).applied);
    assert.deepEqual(exact.geometry.coordinates,record.stable);
    assert.deepEqual(features.find(f=>f.properties.precision==='mapped-line').geometry,exact.geometry);
    for(const [offset,name] of [[-0.00005,'United States'],[0.00005,'Canada']]){
      const lat=p[1]+offset;
      assert.deepEqual(featuresAt(p[0],lat,c.fc.features).map(f=>f.properties.NAME),[name]);
    }
    const j=await journeyAt(route,at,{borders:H.borders});
    assert.deepEqual(j.sequence,['United States','Canada']);
    assert.equal(j.crossings.length,1);
    assert.ok(Math.abs(j.crossings[0].lat-p[1])<1e-10);
    assert.equal(j.crossings[0].evidence.precision,'mapped-line');
    assert.equal((await H.borders.boundaryEvidenceAt(at.when,point(p))).review.id,record.id);
  }
  assert.equal((await journeyAt(route,before,{borders:H.borders})).crossings[0].evidence,undefined);
  const unrelated=await journeyAt([[-106.6,48.99],[-106.6,49.01]],recent,{borders:H.borders});
  assert.equal(unrelated.crossings[0].evidence,undefined);
});

test('Hong Kong handover supplies dated jurisdiction alongside the raw historical overlaps',async()=>{
  const H=await harness('en');
  const p=point([114.1577,22.281]);
  for(const [date,authority,role] of [
    ['1997-06-30','United Kingdom','administration'],['1997-07-01','China','sovereignty'],['1998-01-01','China','sovereignty'],
  ]){
    const at=when(date), k=+date.replaceAll('-','');
    const place=await H.PH.placeHistory(p,at.when);
    assert.deepEqual(nationalAt(place,k).sort(),['British Colonial Empire','China']);
    const reviewed=place.boundaryEvidence.governingAuthority;
    assert.equal(reviewed.state.en,authority);
    assert.equal(reviewed.role,role);
    assert.equal(reviewed.effective,19970701);
    assert.equal(reviewed.geometrySource.beforeRelation,2694460);
    const j=await journeyAt([[114.1577,22.281],[114.1583,22.282]],at,{borders:H.borders});
    assert.equal(j.governingAuthority.state.en,authority);
    assert.ok(j.runs.some(r=>r.kind==='overlap'));
  }
  const macau=await H.borders.boundaryEvidenceAt(when('1997-07-01').when,point([113.55,22.1987]));
  assert.equal(macau?.governingAuthority,undefined);
});

test('the legal sovereignty record continues across its editorial review date',async t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,2,12).getTime()});
  const H=await harness('jp');
  const at=point([114.1577,22.2869]);
  for(const date of ['2026-11-30','2026-12-01']){
    const proof=(await H.borders.boundaryEvidenceAt(when(date).when,at)).governingAuthority;
    assert.equal(proof.state.en,'China',date);
    assert.equal(proof.role,'sovereignty',date);
    assert.equal(proof.observedThrough,20261130,date);
    assert.equal(proof.until,null,date);
  }
});
