import test from 'node:test';
import assert from 'node:assert/strict';
import mapCaps from '../js/atlas-cap-map.js';
import { makeAtlasGeoObject, nominatimIdentity, placeFits } from '../js/atlas-geo-object.js';
import { makeAtlasGeoLedger } from '../js/atlas-geo-ledger.js';
import { makeAtlasGeoResolve } from '../js/atlas-geo-resolve.js';
import { makeAtlasGeoRefs } from '../js/atlas-geo-refs.js';
import { makeAtlasMapCompose } from '../js/atlas-map-compose.js';
import { makeAtlasAnswerContract } from '../js/atlas-answer-contract.js';

const shape = makeAtlasGeoObject();
const pin = mapCaps.find(cap => cap.row[0] === 'map.pin');
const countryA = {name:'Bridgeport', kind:'city', countryCode:'CA', country:'Canada', parent:'Ontario', lng:-80.49, lat:43.49};
const countryB = {name:'Bridgeport', kind:'city', countryCode:'US', country:'United States', parent:'Connecticut', lng:-73.19, lat:41.18};

test('a named pin, reply link, place list and next turn retain the requested identity', async () => {
  const ledger = makeAtlasGeoLedger({geoObject:shape.geoObject});
  ledger.record(countryA);
  ledger.beginTurn(1);
  const queries = [], pins = [];
  let last = countryA;
  const remember = ll => { last = ll; return ll; };
  const geo = makeAtlasGeoResolve({}, {
    lastPlace:() => last, _setLast:remember, _lnorm:s=>String(s).toLowerCase(), countryStats:() => ({}),
    localFuzzyPlaces:q => {
      queries.push(q);
      return [countryA, {...countryB, parent:'Ohio'}, {...countryB, kind:'airport'}, countryB].map(row => ({...row, exact:true}));
    }
  });
  const K = {GLEDGER:ledger, geocode:geo.geocode, _lnorm:s=>String(s).toLowerCase(),
    _setLast:remember, addPin:(lng,lat)=>pins.push([lng,lat]), HOST:{}, GE:()=>({}), R:ok=>ok, esc:String, note:String, warn:String};
  const request = {place:countryB.name, country:countryB.country, countryCode:countryB.countryCode, parent:countryB.parent, kind:countryB.kind};
  assert.equal((await pin.run(request, {}, K)).ok, true);   /* R is imported by the capability (js/atlas-legacy-result.js), not read off K */
  assert.deepEqual(queries, ['Bridgeport, Connecticut, United States']);
  const center = [countryB.lng, countryB.lat];
  assert.deepEqual(pins, [center]);
  const places = makeAtlasGeoRefs({ledger});
  const refs = places.build([], {turn:1});
  assert.equal(refs.length, 1);
  assert.deepEqual(places.view(refs[0]).center, center);
  const compose = makeAtlasMapCompose({ledger,esc:String});
  assert.ok(compose.linkProse('Bridgeport', refs).includes('data-geo="' + refs[0].id + '"'));
  ledger.beginTurn(2);
  last = countryA;
  assert.equal((await pin.run(request, {}, K)).ok, true);   /* R is imported by the capability (js/atlas-legacy-result.js), not read off K */
  assert.equal(queries.length, 1, 'the qualified result was reused');
  const there = await geo.geocode('そこ');
  assert.deepEqual([there.lng,there.lat], center);
  assert.equal(ledger.resolve(countryA.name), null, 'a shared name is ambiguous');
  assert.equal(ledger.resolve(refs[0].id,request).lng, countryB.lng);
});

test('missing or invalid coordinate pairs await a sourced fix, while real zero remains a position', () => {
  for (const raw of [null, '', '  ', false, undefined, 181]) {
    const ledger = makeAtlasGeoLedger({geoObject:shape.geoObject});
    const entity = {stableId:'station-7', kind:'station', name:'Station Seven'};
    const missing = ledger.record({...entity, lng:raw, lat:null, source:'description'});
    assert.deepEqual([missing.lng,missing.lat], [null,null]);
    assert.deepEqual(ledger.mappable(), []);
    const fixed = ledger.record({...entity, lng:0, lat:0, source:'survey', provenance:'feed_coordinate'});
    assert.equal(fixed.stableId,missing.stableId);
    assert.deepEqual([fixed.lng,fixed.lat,fixed.source,fixed.provenance], [0,0,'survey','feed_coordinate']);
    assert.equal(ledger.size(),1);
  }
});

test('structured places filter country, parent and kind before identity or partial-name matching', () => {
  const normalize = (requested, known) => makeAtlasAnswerContract().normalizeAnswer({places:[requested]}, {knownPlaces:known}).places;
  const us = {...countryB, id:'station-B', provenance:'feed_coordinate'};
  const ca = {...countryA, id:'station-A', provenance:'feed_coordinate'};
  for (const incompatible of [ca,{...us,parent:'Ohio'},{...us,kind:'railway'}]) {
    const out = normalize({...countryB,geoId:incompatible.id}, [incompatible]);
    assert.equal(out[0].lng,null);
    assert.equal(out[1].lng,incompatible.lng);
  }
  const request = {name:'Bridge', country:'United States', kind:'city'};
  const ambiguous = normalize(request, [us,{...us,id:'another',name:'Other Bridgeport'}]);
  assert.equal(ambiguous[0].lng,null);
  const matched = normalize(countryB,[ca,us]);
  assert.equal(matched[0].id,us.id);
  assert.equal(matched[0].lng,us.lng);
  assert.equal(matched[1].id,ca.id);
  const fromId = normalize({name:us.name,geoId:us.id}, [ca,us])[0];
  assert.deepEqual([fromId.countryCode,fromId.parent,fromId.kind], [us.countryCode,us.parent,us.kind]);
});

test('a stable ID cannot move across countries, and a more precise observation updates its evidence', () => {
  const ledger = makeAtlasGeoLedger({geoObject:shape.geoObject});
  const id = 'atlas-fixture-record';
  ledger.record({...countryB, stableId:id, provenance:'resolved_place_centroid', source:'region'});
  const refs = makeAtlasGeoRefs({ledger});
  const previous = refs.build([], {turn:0});
  assert.equal(ledger.record({...countryA, stableId:id, provenance:'feed_coordinate', source:'other'}),null);
  const refined = ledger.record({...countryB, stableId:id, lng:-73.18, provenance:'feed_coordinate', source:'survey'});
  assert.deepEqual([refined.lng,refined.source,refined.provenance],[-73.18,'survey','feed_coordinate']);
  assert.equal(ledger.resolve(id,countryA),null);
  assert.deepEqual(refs.view(refs.build([], {prev:previous,turn:0})[0]).center,[-73.18,countryB.lat]);
});

test('a station keeps the feature type and the address classification its source supplied', () => {
  const observed = nominatimIdentity({type:'station',addresstype:'railway',address:{country_code:'gb'}},{});
  const ledger = makeAtlasGeoLedger({});
  assert.equal(observed.sourceFeatureType,'station');
  assert.ok(placeFits({kind:'station',countryCode:'GB'},observed));
  ledger.record({...observed,name:'Central',lng:-1,lat:51});
  assert.ok(ledger.resolve('Central',{kind:'station'}));
});
