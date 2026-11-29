import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { administrativeTransfers, unpackAdminSurvey } from '../js/hist-admin-changes.js';
import { ptInPoly } from '../js/routing-ops.js';
import packed from '../data/hist-admin-changes.json' with {type: 'json'};

const data = unpackAdminSurvey(packed);
const c = data.changes[0];
const adminChanges = administrativeTransfers(data);
const magome = [137.5667, 35.5267];
const fill = JSON.parse(readFileSync(new URL('../data/hist-admin-fill.js', import.meta.url), 'utf8').split('=')[1].trim().replace(/;$/, ''));
const faces = c.parents.map(code => {
  const i = data.parents[code].rows[0], row = fill.feats[i];
  assert.equal(row[10], code, 'regenerate the survey join if the base record reorders its ISO-coded rows');
  return {type:'Feature', properties: {_gapSet:0, _gapIx:i},
    geometry: {type:'MultiPolygon', coordinates:row[8].map(poly => poly.map(ix => fill.rings[ix]))}};
});
const line = coordinates => ({type:'Feature',properties:{admin_level:4},geometry:{type:'LineString',coordinates}});
const runs = g => g.type === 'LineString' ? [g.coordinates] : g.coordinates;

test('the two days at Magome select different parents for both the map and the place history', () => {
  assert.deepEqual(faces.map(f => ptInPoly(magome,f.geometry)), [true,false], 'baseline bundles answer Nagano on both days');
  for (const [day, expected] of [[20050212,0],[20050213,1]]) {
    const fc = adminChanges.shapes(structuredClone(faces), day, [{file:data.parents[c.parents[0]].file}]);
    assert.deepEqual(fc.features.map(f => ptInPoly(magome,f.geometry)),[expected===0, expected===1]);
    const rows = adminChanges.history([], ...magome, 'ja');
    const r = rows.filter(r => r.s<=day && day<r.e);
    assert.equal(r.length,1);
    assert.equal(r[0].id.iso,c.parents[expected]);
    assert.equal(r[0].record.transfer,c.dateSource);
    assert.equal(rows[1].dates.start.source, c.dateSource);
    assert.equal(rows[0].e,rows[1].s);
  }
  assert.deepEqual(adminChanges.shapes(structuredClone(faces), c.since-1, []).features, faces);
  assert.equal(adminChanges.earlier(19500701, ...magome).id, c.id);
  assert.equal(adminChanges.earlier(19500701, 10, 20), null);
  assert.equal(adminChanges.earlier(c.since, ...magome), null);
  assert.deepEqual(adminChanges.history([], 10, 20, 'en'), []);
});

test('a surveyed replacement meets both adjoining coarse outlines at their actual crossings', () => {
  const reference = faces.map(f => ({type:'Feature', properties:{}, geometry:{
    type:'MultiLineString', coordinates:f.geometry.coordinates.flatMap(p => p)}}));
  for (const day of [20050212,20050213]) {
    const fc = {adminChangeDay:day};
    const lines = adminChanges.lines(reference, fc, true);
    const review = lines.find(f => f.properties.transfer);
    const at = runs(review.geometry)[0], anchors = [at[0],at.at(-1)];
    for (const f of lines.filter(f=> !f.properties.transfer)) {
      const ends = runs(f.geometry).flatMap(r=>[r[0],r.at(-1)]);
      for (const a of anchors) assert.ok(ends.some(e=> Math.hypot(e[0]-a[0],e[1]-a[1]) < 1e-7));
    }
    const detail = runs(c.versions[Number(day>=c.effective)].line)[0][8];
    assert.equal(adminChanges.evidenceAt(day,{lng:detail[0],lat:detail[1]}).dateSource,c.dateSource);
    assert.equal(adminChanges.evidenceAt(day,{lng:magome[0],lat:magome[1]}),null);
  }
});

test('current detail outside the transferred run survives, and the active supply owns both joins', () => {
  const modern = line(runs(c.versions[1].line)[0]);
  const historic = {adminChangeDay:20050212};
  const preserved = line([[0,0],[10,10]]);
  const otherLevel = {...modern,properties:{admin_level:3}};
  const live = adminChanges.lines([modern,preserved,otherLevel], historic, false, true);
  assert.ok(live.includes(preserved) && live.includes(otherLevel));
  const [survey] = adminChanges.lines([],historic,true);
  const endpoints = runs(live[0].geometry).flatMap(r=>[r[0], r.at(-1)]);
  const r = runs(survey.geometry)[0];
  for (const p of [r[0],r.at(-1)]) assert.ok(endpoints.some(q=>p[0]===q[0] && p[1]===q[1]));
  const after = {adminChangeDay:c.effective};
  assert.deepEqual(adminChanges.lines([modern],after,false,true),[modern]);
  assert.deepEqual(adminChanges.lines([],after,true),[]);
  assert.equal(adminChanges.evidenceOnPresent(after,{lng:magome[0],lat:magome[1]},4)?.presentDetail, true);
  assert.equal(adminChanges.evidenceOnPresent(after,{lng:magome[0],lat:magome[1]},3), null);
});

test('a later survey and reverse transfer on the same ground supersede the earlier phase', () => {
  const second = {...c,id:'other-transfer',since:c.since,effective:20100102,versions:[c.versions[0],c.versions[0]]};
  const reader = administrativeTransfers({...data, changes:[second,c]});
  const rows = reader.history([], ...magome,'en');
  assert.deepEqual(rows.map(r=>[r.s,r.e,r.id.iso]),[[c.since,c.effective,c.parents[0]],
    [c.effective,second.effective,c.parents[1]],[second.effective,99990101,c.parents[0]]]);
  const middle = reader.lines([], {adminChangeDay:20080201}, true);
  const latest = reader.lines([], {adminChangeDay:20100102}, true);
  assert.deepEqual(middle.map(f=>f.properties.transfer),[c.id]);
  assert.deepEqual(latest.map(f=>f.properties.transfer),[second.id]);
});
