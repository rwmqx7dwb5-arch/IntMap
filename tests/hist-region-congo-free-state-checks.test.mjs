import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';
import clipping from 'polygon-clipping';
import { harvest, territory } from '../scripts/histsurveys/congo.mjs';
import { archivalEdgeKey, archivalEdges, archivalFrontiers, archivalStroke } from '../js/hist-archival-territory.js';
import { borderAdminSeam } from '../scripts/hist-line-precision.mjs';
import { groundClaims } from '../scripts/hist-fidelity.mjs';

const { units } = await harvest();
const { epochs } = territory();
const inForce = day => units.filter(unit => unit.start <= day && day < unit.end);
const areaOf = coordinates => area({ type: 'MultiPolygon', coordinates });
const ymd = day => Number(day.replaceAll('-', ''));
const file = name => fs.readFileSync(new URL('../data/' + name, import.meta.url), 'utf8');
const bundle = name => { const raw = file(name); return JSON.parse(raw.slice(raw.indexOf('=') + 1, -2)); };
const segments = polys => polys.flatMap(poly => poly.flatMap(ring =>
  ring.slice(1).map((end, i) => [ring[i].join(','), end.join(',')].sort().join('|'))));

test('historical districts and provinces partition the same archival exterior', () => {
  for (const [day, count] of [
    ['1888-08-01', 11], ['1895-07-17', 14], ['1900-07-01', 14],
    ['1907-07-01', 13], ['1910-03-23', 12], ['1940-05-01', 6], ['1957-07-01', 6], ['1960-06-15', 6],
  ]) {
    const current = inForce(day);
    assert.equal(current.length, count, day);
    const rings = current.map(unit => unit.coords);
    const outline = epochs.find(epoch => epoch.from <= ymd(day) && ymd(day) < epoch.to).coords;
    const union = clipping.union(...rings);
    assert.ok(areaOf(clipping.xor(union, outline)) < 1, `Unexpected gaps on ${day}`);
    assert.ok(Math.abs(rings.reduce((sum, coords) => sum + areaOf(coords), 0) - areaOf(union)) < 1, `Overlap on ${day}`);
    const segmentsDrawnByDistricts = new Set(rings.flatMap(segments));
    for (const segment of segments(outline)) {
      assert.ok(segmentsDrawnByDistricts.has(segment), `Subdivision coordinates differ at ${segment} on ${day}`);
    }
  }
});

test('country and district records preserve dated transitions and their source precision', () => {
  const changePrecision = new Map(archivalEdges(epochs));
  assert.equal(changePrecision.get(19070101), 'year');
  assert.equal(changePrecision.get(19080101), 'year');
  assert.equal(changePrecision.get(19081115), 'day');
  assert.equal(changePrecision.get(19400101), 'year');
  assert.equal(changePrecision.get(19401001), 'day');
  assert.equal(changePrecision.get(19570101), 'year');
  assert.equal(changePrecision.get(19600601), 'month');
  assert.equal(changePrecision.get(19600630), 'day');
  const named = (day, name) => inForce(day).find(unit => unit.name === name);
  assert.ok(named('1890-01-31', 'Lualaba'));
  assert.equal(named('1890-02-01', 'Lualaba'), undefined);
  assert.match(named('1895-07-17', 'Lualaba-Kasai').startBasis, /two nominal districts/);
  assert.equal(named('1900-06-19', 'Katanga'), undefined);
  assert.equal(named('1900-12-05', 'Katanga'), undefined);
  const delegated = named('1900-12-06', 'Katanga');
  assert.match(delegated.startBasis, /Articles 2 and 8/);
  assert.equal(booleanPointInPolygon(point([25, -7]), multiPolygon(delegated.coords)), true);
  assert.equal(booleanPointInPolygon(point([25, -4]), multiPolygon(delegated.coords)), false);
  assert.ok(named('1905-07-27', 'Cataractes'));
  assert.equal(named('1905-07-28', 'Cataractes'), undefined);
  assert.equal(named('1907-12-31', 'Katanga').startPrecision, 'year');
  assert.ok(inForce('1908-11-14').every(unit => unit.sovereign === 'COD'));
  assert.ok(inForce('1908-11-15').every(unit => unit.sovereign === 'BEL'));
  assert.ok(!named('1912-03-28', 'Kivu'));
  assert.ok(named('1914-01-01', 'Province Orientale'));
  assert.ok(named('1940-06-01', 'Costermansville'));
  assert.equal(named('1940-10-01', 'Costermansville'), undefined);
  assert.ok(named('1957-07-01', 'Kivu'));
  assert.equal(named('1958-01-01', 'Kivu'), undefined);
  assert.equal(named('1960-06-15', 'Kivu').startPrecision, 'month');
  assert.equal(named('1960-06-30', 'Kivu'), undefined);
});

test('the readable 1926 province shares the documented national outline', () => {
  const [orientale] = inForce('1926-10-01');
  const outline = epochs.find(e => e.from === 19260101).coords;
  assert.equal(inForce('1926-10-01').length, 1);
  assert.equal(orientale.name, 'Province Orientale');
  assert.equal(clipping.difference(orientale.coords, outline).length, 0);
  const exterior = new Set(segments(outline));
  assert.ok(segments(orientale.coords).some(edge => exterior.has(edge)));
});

test('uncertain 1910 closure edges are omitted in both compiled line records', () => {
  const survey = bundle('hist-admin-surveys-congo.js');
  const country = JSON.parse(file('hist-congo-territory.json')).epochs.find(e => e.from === 19100323);
  const withheld = new Set(country.withheld.map(([a,b]) => archivalEdgeKey(a,b)));
  const admin = new Set(Object.entries(survey.unstroked).flatMap(([ring, indices]) => indices.map(i =>
    archivalEdgeKey(survey.rings[ring][i], survey.rings[ring][i+1]))));
  const national = archivalStroke({properties:{_gw:490}}, {
    ...country, geometry:{type:'MultiPolygon',coordinates:country.coords},
  });
  const drawn = new Set(national.geometry.coordinates.flatMap(line =>
    line.slice(1).map((b,i) => archivalEdgeKey(line[i],b))));
  assert.ok(withheld.size >= 29);
  assert.deepEqual(admin, withheld);
  assert.ok([...withheld].every(edge => !drawn.has(edge)));
  assert.equal(booleanPointInPolygon(point([29.5, -1.8]), multiPolygon(country.coords)), false);
  assert.equal(booleanPointInPolygon(point([28.8, -1.8]), multiPolygon(country.coords)), true);
  assert.match(country.evidence.review.url, /K30490656\.pdf#page=33$/);
});

test('the colonial snapshot and the primary Congo survey draw distinct intervals on the same ground', () => {
  const primary = 'hist-admin-surveys-congo.js', secondary = 'hist-admin-surveys-nc.js';
  const archive = bundle(secondary);
  const feats = archive.feats.filter(f => f[11]?.startsWith('mullercrepon:COD '));
  assert.ok(feats.some(f => f[11] === 'mullercrepon:COD 1912:Bas-Congo'));
  assert.ok(feats.every(f => !f[11].startsWith('mullercrepon:COD 1895:')));
  const claims = groundClaims([{ file: primary, b: bundle(primary) }, { file: secondary, b: { ...archive, feats } }]);
  assert.deepEqual(claims.filter(p => p.a.file !== p.b.file), []);
});

test('the archival outline replaces a corroborated copy on the neighboring side', () => {
  const line = coordinates => ({ type: 'Feature', geometry: { type: 'LineString', coordinates } });
  const junction = [24, -2];
  const common = [25, -2];
  const distinct = [24, -3];
  const neighbor = line([common, junction, distinct]);
  const nearby = line([[24.2, -2.04], [24.8, -2.04]]);
  const legacy = [line([junction, common])];
  const stroke = line([[24, -2.02], [25, -2.02]]);
  const retained = archivalFrontiers([neighbor, nearby], [{ legacy, stroke }]);
  assert.deepEqual(retained[0].geometry.coordinates, [[junction, distinct]]);
  assert.equal(retained[1], nearby);
});

test('the seam meter compares archival exterior pairs and keeps separate colonial frontiers distinct', () => {
  const ring = y => [[24,y], [25,y], [25,y+0.02], [24,y]];
  const row = (id, index) => ['',id,1895,7,17,1906,1,1,[[index]]];
  const national = { key:'cs', global:'__CSHAPES', draw:[[[0,1]],[[0,1]]],
    b:{ rings:[ring(-2),ring(-2.06)], feats:[row(490,0),row(540,1)] } };
  const archival = [{ gw:490, subdivisionSet:'archive', geometry:{type:'MultiPolygon',coordinates:[[ring(-2)]]},
    strokeOmissions:[[0,0,1],[0,0,2]] }];
  const seam = latitude => {
    const district = { key:'archive', draw:[[[0,1]]], b:{ levels:[4], rings:[ring(latitude)], feats:[row(4,0)] } };
    return borderAdminSeam([national,district], {national:{nearest:()=>Infinity}}, 1900, {archival})[0];
  };
  assert.equal(seam(-2).doubledKm, 0);
  assert.ok(seam(-2.01).doubledKm > 100);
});
