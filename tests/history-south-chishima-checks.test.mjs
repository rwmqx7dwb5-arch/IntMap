import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { makeGisGeometry } from '../js/gis-geometry.js';

const sourceFolder = new URL('../scripts/histrecon/districts/', import.meta.url);
const files = name => readFileSync(new URL(name, sourceFolder));
const facts = JSON.parse(files('east-asia.json'));
const sourceBytes = files('habomai-1924.geojson');
const habomaiSource = JSON.parse(sourceBytes);
const features = new Map(habomaiSource.features.map(feature => [feature.properties.id, feature]));
const { pointInGeometry } = makeGisGeometry();

const countyId = 'JPN:Nemuro:Hanasaki';
const villageId = 'JPN:Nemuro:Habomai:municipality';
const shibotsu = [[146.13387695, 43.503373315], [146.143055, 43.5100905], [146.10702, 43.48904]];
const mainland = [145.732113, 43.355907];
const yuri = [146.084457, 43.423981];

function at(unit, day) {
  const rows = facts.districts.filter(row => row.id === unit && row.from <= day && day < row.to);
  assert.ok(rows.length <= 1, unit + ' has overlapping administrative records on ' + day);
  return rows[0];
}

function includesLand(row, point) {
  return row != null && pointInGeometry(point, features.get(row.feature).geometry);
}

test('Habomai uses the pinned historical coast rings and a single exact selector per dated feature', () => {
  const source = facts.geometry['codh-01b0110001'];
  assert.equal(source.sha256, createHash('sha256').update(sourceBytes).digest('hex'));
  assert.equal(source.key, 'id');
  assert.equal(source.attribution.parts[0].editionSha256, habomaiSource.source.sha256);
  assert.equal(habomaiSource.source.sha256, 'c457d2f36ec672603f7645f74a4278f5184f2d28e2754abe611d49d28eb83df2');

  const all = features.get('codh-01b0110001-all');
  const originalIndices = Array.from({ length: 18 }, (_, i) => i);
  assert.deepEqual(all.properties.sourcePolygonIndices, originalIndices);
  const coordinates = all.geometry.coordinates;
  assert.equal(coordinates.flat(2).length, 1565);
  assert.equal(habomaiSource.source.licence, 'CC BY-SA 4.0');
  assert.equal(habomaiSource.shorelineRevision.sha256, '7e23ee7200a1f1f0a570285eb266a2086e1af483bf90fda25877ffd78fab960a');
  assert.equal(habomaiSource.shorelineRevision.sourcePolygonIndex, 19);
  assert.equal(habomaiSource.shorelineRevision.basePolygonIndex, 9);
  assert.equal(coordinates[9][0].length, 152);
  for (const feature of features.values()) {
    assert.equal(feature.geometry.type, 'MultiPolygon');
    const selected = feature.properties.sourcePolygonIndices;
    assert.deepEqual(feature.geometry.coordinates, selected.map(i => coordinates[i]));
    for (const polygon of feature.geometry.coordinates) {
      for (const ring of polygon) assert.deepEqual(ring[0], ring.at(-1));
    }
  }
});

test('Shibotsu was Hanasaki District and Habomai Village in 1924 at independent land controls', () => {
  const county = at(countyId, '1924-06-15');
  const village = at(villageId, '1924-06-15');
  assert.equal(county.level, 6);
  assert.equal(village.level, 7);
  assert.equal(village.boundaryFrom, county.id);
  assert.equal(village.feature, county.feature);
  for (const unit of [county, village]) {
    for (const point of [...shibotsu, mainland, yuri]) assert.ok(includesLand(unit, point));
    assert.equal(includesLand(unit, [146.185, 43.507]), false);
  }
});

test('documented occupation bounds remove affected islands and keep mainland Habomai through March 1959', () => {
  for (const id of [countyId, villageId]) {
    assert.equal(at(id, '1915-03-31'), undefined);
    assert.ok(includesLand(at(id, '1915-04-01'), yuri));
    assert.ok(includesLand(at(id, '1945-09-02'), yuri));
    assert.equal(includesLand(at(id, '1945-09-03'), yuri), false);
    for (const point of shibotsu) assert.ok(includesLand(at(id, '1945-09-03'), point));
    for (const point of shibotsu) assert.equal(includesLand(at(id, '1945-09-04'), point), false);
    assert.ok(includesLand(at(id, '1959-03-31'), mainland));
    assert.equal(at(id, '1959-04-01'), undefined);
  }
});

test('only the 1924 mainland edges shared with Nemuro draw as the Hanasaki and Habomai land boundary', () => {
  for (const day of ['1924-06-15', '1945-09-03', '1956-12-31', '1957-08-01', '1959-03-31']) {
    const county = at(countyId, day);
    const village = at(villageId, day);
    assert.deepEqual(county.landEdges, [{ part: 0, ring: 0, runs: [[0, 73]] }]);
    assert.equal(county.feature, village.feature);
    assert.equal(village.boundaryFrom, county.id);
    const exterior = features.get(county.feature).geometry.coordinates[0][0];
    assert.deepEqual(exterior[0], [145.64030366, 43.32130918]);
    assert.deepEqual(exterior[73], [145.67451823, 43.38621386]);
    assert.equal(exterior.length, 783);
    const receipts = Object.fromEntries(county.evidence.map(item => [item.url, item.editionSha256]));
    const codh = 'https://geoshape.ex.nii.ac.jp/city/geojson/';
    assert.equal(receipts[codh + '19241231/01/01B0220001.geojson'], '21715e1bbb741e685908fc7ab01e92aecf58d8cdfcebc601a990efe4ec13cfc5');
    assert.equal(receipts[codh + '19571231/01/01223A1968.geojson'], '33933b56a7342e410c91d31e9288c446a91cc77c81198e344c7204659f14ae80');
    assert.equal(receipts[codh + '19581231/01/01223A1968.geojson'], '037fcf2ed6d2b10b43076f697d4635c8bffebb94995a356b19912d4b6b6a1cf0');
  }
  assert.equal(at(countyId, '1959-04-01'), undefined);
  assert.equal(at(villageId, '1959-04-01'), undefined);
});

test('the 1923 Gazette assigns each of the three surviving Iturup districts one existing village', () => {
  const expected = [
    ['Etorofu', 'Rubetsu', '択捉郡', 'codh-01698a1968'],
    ['Shana', 'Shana', '紗那郡', 'codh-01699a1968'],
    ['Shibetoro', 'Shibetoro', '蘂取郡', 'codh-01700a1968'],
  ];
  const sources = new Set();
  for (const [district, municipality, japanese, geometry] of expected) {
    const id = 'JPN:Chishima:' + district;
    const county = at(id, '1924-06-15');
    const village = at('JPN:Chishima:' + municipality + ':municipality', '1924-06-15');
    assert.equal(county.names.ja, japanese);
    assert.equal(county.level, 6);
    assert.equal(village.level, 7);
    assert.equal(village.boundaryFrom, id);
    assert.equal(village.geometry, geometry);
    assert.deepEqual([county.geometry, county.from, county.to], [geometry, '1923-04-01', '1945-08-28']);
    assert.deepEqual([county.from, county.to], [village.from, village.to]);
    assert.ok(county.evidence.some(evidence => evidence.url === 'https://dl.ndl.go.jp/pid/2955319/1/8'));
    assert.equal(at(id, '1923-03-31'), undefined);
    assert.equal(at(id, '1945-08-28'), undefined);
    sources.add(county.source);
  }
  assert.equal(sources.size, 3);
});

test('the national layer adopts the sourced Habomai land with no peninsula or water fill', () => {
  const text = readFileSync(new URL('../data/cshapes.js', import.meta.url), 'utf8');
  const window = {};
  runInNewContext(text, { window });
  const { feats, rings } = window.__CSHAPES;
  const owners = (point, day) => feats.filter(row => {
    const key = i => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
    if (key(2) > day || key(5) < day) return false;
    return pointInGeometry(point, { type: 'MultiPolygon',
      coordinates: row[8].map(polygon => polygon.map(index => rings[index])) });
  }).map(row => row[1]);
  for (const point of shibotsu) {
    assert.deepEqual(Array.from(owners(point, 19240615)), [740]);
    assert.deepEqual(Array.from(owners(point, 19450903)), [740]);
    assert.deepEqual(Array.from(owners(point, 19450904)), []);
  }
  assert.deepEqual(Array.from(owners(yuri, 19450902)), [740]);
  assert.deepEqual(Array.from(owners(yuri, 19450903)), []);
  assert.deepEqual(Array.from(owners([146.185, 43.507], 19240615)), []);
});

test('the Shana Bay correction fills verified land and preserves the independent district outline', () => {
  const county = at('JPN:Chishima:Shana', '1924-06-15');
  const village = at('JPN:Chishima:Shana:municipality', '1924-06-15');
  assert.equal(village.geometry, county.geometry);
  const source = facts.geometry[county.geometry];
  const bytes = readFileSync(new URL('../' + source.path, import.meta.url));
  assert.equal(source.sha256, createHash('sha256').update(bytes).digest('hex'));
  const archive = JSON.parse(bytes);
  const geom = archive.features[0].geometry;
  assert.ok(pointInGeometry([147.874, 45.224], geom));
  assert.equal(pointInGeometry([147.863, 45.224], geom), false);
  assert.ok(archive.audit.addedSquareKm > 3.4 && archive.audit.addedSquareKm < 3.5);
  assert.ok(archive.audit.unchangedAreaLossSqKm < 1e-8);
  assert.ok(archive.audit.selectedExtraInSeaSqKm < 1e-8);
});
