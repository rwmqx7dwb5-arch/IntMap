import assert from 'node:assert/strict';
import test from 'node:test';
import routingCaps from '../js/atlas-cap-routing.js';
import { GEO_IMPORT } from '../js/geo-import.js';
import { zip } from '../js/zip-store.js';
import { leadsFor } from '../js/transit-catalogue.js';
import { satisfiesTransit } from '../js/transit-constraints.js';

function schedule(agencies, routes, extraTables = {}) {
  const trips = routes.map(([route], index) => ['T' + index, route, 'work']);
  const tables = {
    'agency.txt': [['agency_id', 'agency_name', 'agency_timezone'], ...agencies.map((a) => [...a, 'UTC'])],
    'routes.txt': [['route_id', 'agency_id', 'route_type'], ...routes.map(([id, agency, type = 2]) => [id, agency, type])],
    'trips.txt': [['trip_id', 'route_id', 'service_id'], ...trips],
    'calendar_dates.txt': [['service_id', 'date', 'exception_type'], ['work', '20270108', '1']],
    'stop_times.txt': [['trip_id', 'stop_id', 'stop_sequence'], ...trips.flatMap(([id]) => [[id, 'x', '1'], [id, 'y', '2']])],
    'stops.txt': [['stop_id', 'stop_name', 'stop_lon', 'stop_lat'], ['x', 'Port', 2, 48], ['y', 'Quay', 2.1, 48]],
    ...extraTables,
  };
  return new File([zip(Object.entries(tables).map(([name, rows]) => ({
    name, data: new TextEncoder().encode(rows.map((row) => row.join(',')).join('\n')),
  })))], 'schedule.zip');
}

test('the published operator and route agree, including multiple IDs for one operator', async () => {
  const file = schedule([['x', 'Coast Rail'], ['y', 'Coast Rail'], ['z', 'Coast Rail North']],
    [['r1', 'x'], ['r2', 'y'], ['r3', 'z'], ['unassigned', '']]);
  const read = (file, agencyName, other = {}) => GEO_IMPORT.readGeoFile(file,
    { select: { gtfs: { date: '2027-01-08', stopIds: ['x', 'y'], agencyName, ...other } } });
  const result = await read(file, ' COAST  RAIL ');
  assert.equal(result.stats.gtfs.matchedTrips, 2);
  assert.deepEqual(result.fc.features.filter((f) => f.properties.kind === 'trip').map((f) => f.properties.routeId), ['r1', 'r2']);
  assert.equal((await read(file, 'Coast Rail', { routeId: 'r3' })).why, 'gtfs-no-matching-trip');
  assert.deepEqual((await read(file, 'Coast')).detail.gtfs.feedAgencies, ['Coast Rail', 'Coast Rail North']);
  assert.equal((await read(schedule([['only', 'Harbour Line']], [['r', '']]), 'Harbour Line')).stats.gtfs.matchedTrips, 1);
});

test('published route codes hold their specific and parent modes through ZIP selection and shared geometry', async () => {
  const services = [
    [101, 'HIGHSPEED_RAIL', 'RAIL'],
    [102, 'LONG_DISTANCE_TRAIN', 'RAIL'],
    [105, 'NIGHT_RAIL', 'RAIL'],
    [106, 'REGIONAL_RAIL', 'RAIL'],
    [116, 'RACK_RAIL', 'RAIL'],
    [714, 'RAIL_REPLACEMENT_BUS', 'BUS'],
    [905, 'SHUTTLE_TRAM', 'TRAM'],
  ];
  const file = schedule([['a', 'Public Transport']], services.map(([code]) => ['R' + code, 'a', code]), {
    'trips.txt': [['trip_id', 'route_id', 'service_id', 'shape_id'],
      ...services.map(([code]) => ['T' + code, 'R' + code, 'work', 'shared'])],
    'stop_times.txt': [['trip_id', 'stop_id', 'stop_sequence'],
      ...services.flatMap(([code]) => [['T' + code, 'x', 1], ['T' + code, 'y', 2]])],
    'shapes.txt': [['shape_id', 'shape_pt_lon', 'shape_pt_lat', 'shape_pt_sequence'],
      ['shared', 2, 48, 1], ['shared', 2.05, 48, 2], ['shared', 2.1, 48, 3]],
  });
  const read = (mode) => GEO_IMPORT.readGeoFile(file, { select:{ gtfs:{
    date:'2027-01-08', stopIds:['x', 'y'], ...(mode && { transitModes:[mode] }),
  } } });
  const trips = (result) => result.fc.features.filter((f) => f.properties.kind === 'trip').map((f) => f.properties);
  assert.deepEqual(trips(await read('HIGHSPEED_RAIL')).map((t) => t.tripId), ['T101']);
  assert.deepEqual(trips(await read('LONG_DISTANCE')).map((t) => t.tripId), ['T102']);
  assert.deepEqual(trips(await read('105')).map((t) => t.tripId), ['T105']);
  assert.deepEqual(trips(await read('REGIONAL_RAIL')).map((t) => t.tripId), ['T106']);
  assert.deepEqual(trips(await read('BUS')).map((t) => t.tripId), ['T714']);
  assert.deepEqual(trips(await read('SHUTTLE_TRAM')).map((t) => t.tripId), ['T905']);
  const rail = await read('RAIL');
  assert.deepEqual(trips(rail).map((t) => [t.routeType, t.travelMode, t.modeFamily]), services.slice(0, 5));
  const shape = rail.fc.features.find((f) => f.properties.kind === 'shape').properties;
  assert.equal(shape.travelMode, null);
  assert.equal(shape.modeFamily, 'RAIL');
  assert.deepEqual(shape.routeTypes, services.slice(0, 5).map(([routeType, travelMode, modeFamily]) =>
    ({ routeId:'R' + routeType, routeType, travelMode, modeFamily })));
});

test('catalogue operator text ranks sources, whereas final itineraries require exact operator evidence on every ride', () => {
  const bounds = [1, 47, 3, 49];
  const row = (id, provider) => [id, 'FR', provider, '', '', '', 'unknown', null, bounds];
  const sources = leadsFor([row('unrelated', 'Seaboard'), row('provider', 'Coast Rail Limited')],
    [{ lng: 2, lat: 48 }, { lng: 2.1, lat: 48 }], 0, 'Coast Rail');
  assert.deepEqual(sources.candidates.map((s) => s.id), ['provider', 'unrelated']);
  const walk = { mode: 'WALK' }, ride = { mode: 'RAIL', agencyName: 'Coast Rail' };
  const accepts = (legs) => satisfiesTransit({ legs }, { agencyName: 'COAST RAIL' });
  assert.equal(accepts([walk, ride, walk]), true);
  assert.equal(accepts([walk]), false);
  assert.equal(accepts([ride, { mode: 'RAIL' }]), false);
  assert.equal(accepts([ride, { mode: 'RAIL', agencyName: 'Coast Rail Limited' }]), false);
});

test('translated station names and a resolved station footprint identify the whole station in another feed', async () => {
  const file = schedule([['a', 'Coast Rail']], [['r', 'a']], {
    'stops.txt': [
      ['stop_id', 'stop_name', 'stop_lon', 'stop_lat', 'location_type', 'parent_station'],
      ['west', 'Hafen', 2, 48, 1, ''], ['x', 'Gleis Zwei', 2.002, 48, 0, 'west'],
      ['y', 'Ost', 2.1, 48, 0, ''], ['unused', 'Fahrweg', 2.11, 48, 0, ''],
    ],
    'translations.txt': [
      ['table_name', 'field_name', 'language', 'translation', 'record_id', 'field_value'],
      ['stops', 'stop_name', 'en', 'Seaport', 'west', ''],
      ['stops', 'stop_name', 'fr', 'Est', '', 'Ost'],
      ['routes', 'route_long_name', 'en', 'Other line', 'west', ''],
    ],
  });
  const read = (from, to = 'Est') => GEO_IMPORT.readGeoFile(file,
    { select: { gtfs: { date: '2027-01-08', agencyName: 'Coast Rail', stops: [from, to] } } });
  const named = await read('Seaport');
  assert.equal(named.ok, true);
  assert.deepEqual(named.stats.gtfs.stopMatches.map((m) => m.stop.id), ['west', 'y']);
  assert.equal((await read('Other line')).why, 'gtfs-stop-unresolved');
  // The external station outline encloses only a child platform in the feed.
  const anchored = await read({ name: 'Port Maritime International', stationBounds: [2.001, 47.999, 2.003, 48.001] });
  assert.equal(anchored.stats.gtfs.stopMatches[0].stop.id, 'west');
  assert.equal(anchored.stats.gtfs.stopMatches[0].basis, 'station-footprint');
  const translatedParent = await read({ name: 'Seaport', stationBounds: [2.001, 47.999, 2.003, 48.001] });
  assert.equal(translatedParent.stats.gtfs.stopMatches[0].stop.id, 'west');
  const competing = await read({ name: 'Port Maritime International', stationBounds: [1.99, 47.99, 2.11, 48.01] });
  assert.equal(competing.why, 'gtfs-stop-ambiguous');
  const disagreement = await read({ name: 'Seaport', stationBounds: [2.099, 47.99, 2.101, 48.01] });
  assert.equal(disagreement.why, 'gtfs-stop-unresolved');
  assert.equal((await read({ name: 'Port Maritime International', stationBounds: [2.003, 48, 2.003, 48] })).why,
    'gtfs-stop-unresolved', 'a coordinate outside the feed station cannot become its nearest neighbour');
});

test('the directions capability carries the agency and station footprint to the published schedule reader', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'window', previous); else delete globalThis.window; });
  const attempts = [];
  globalThis.window = { IntMapRouting: { route: async (from, to, opts) => {
    attempts.push(opts);
    return { ok: false, status: 'no_open_timetable' };
  } } };
  const positions = {
    'Le Port': { name: 'Havnstasjon', sourceFeatureType: 'station', kind: 'railway', lng: 2, lat: 48,
      bbox: [[1.99, 47.99], [2.01, 48.01]] },
    'Quay': { name: 'Quay', kind: 'city', lng: 2.1, lat: 48, bbox: [[1, 47], [3, 49]] },
  };
  const kernel = { HOST: { lang: 'en', canDraw: () => true }, geocode: async (q) => positions[q],
    GE: () => ({ hasRenderer: () => false }), R: (ok, html, extra) => ({ ok, ...extra }),
    L: (en) => en, esc: String, warn: String, note: String };
  const cap = routingCaps.find((entry) => entry.row[0] === 'routing.route');
  const result = await cap.run({ from: 'Le Port', to: 'Quay', agencyName: 'North Ferry',
    geometry: 'published', mode: 'transit', time: '2027-01-08' }, {}, kernel);
  assert.equal(attempts[0].agencyName, 'North Ferry');
  const { select } = result.exec.next.args;
  assert.equal(select.gtfs.agencyName, 'North Ferry');
  assert.equal(select.gtfs.stops[1], 'Quay', 'a city extent does not identify a station footprint');
  assert.deepEqual(select.gtfs.stops[0].aliases, ['Le Port']);
  const archive = schedule([['a', 'North Ferry'], ['b', 'Other Ferry']], [['x', 'a'], ['y', 'b']], {
    'trips.txt': [['trip_id', 'route_id', 'service_id', 'shape_id'], ['T0', 'x', 'work', 'river'], ['T1', 'y', 'work', 'river']],
    'shapes.txt': [['shape_id', 'shape_pt_lon', 'shape_pt_lat', 'shape_pt_sequence'], ['river', 2, 48, 1],
      ['river', 2.05, 48.05, 2], ['river', 2.1, 48, 3]],
  });
  const loaded = await GEO_IMPORT.readGeoFile(archive, { select });
  assert.equal(loaded.ok, true);
  assert.equal(loaded.stats.gtfs.matchedTrips, 1);
  assert.deepEqual(loaded.fc.features[0].properties.tripIds, ['T0']);
  assert.deepEqual(loaded.fc.features[0].geometry.coordinates, [[2, 48], [2.05, 48.05], [2.1, 48]]);
});

test('a verified station representative point tolerates a different survey point without selecting a neighbouring station', async () => {
  const file = schedule([['a', 'Coast Rail']], [['r', 'a']], {
    'stops.txt': [
      ['stop_id', 'stop_name', 'stop_lon', 'stop_lat', 'location_type', 'parent_station'],
      ['s', 'Central Exchange', 2, 48, 1, ''], ['x', 'Track 2', 2.001, 48, 0, 's'],
      ['local', 'Central Exchange Metro', 2.00001, 48, 1, ''],
      ['entry', 'Other Entrance', 2.00001, 48, 2, 's'],
      ['y', 'Quay', 2.1, 48, 0, ''],
    ],
  });
  const read = (from) => GEO_IMPORT.readGeoFile(file,
    { select: { gtfs: { date: '2027-01-08', stops: [from, 'Quay'] } } });
  const stationPoint = { lng: 2.00001, lat: 48 };
  const moved = await read({ name: 'Station Centrale', aliases: ['Central Exchange'], stationPoint });
  assert.equal(moved.ok, true);
  assert.equal(moved.stats.gtfs.stopMatches[0].stop.id, 's');
  assert.equal(moved.stats.gtfs.stopMatches[0].basis, 'published-name-and-station-point');
  assert.ok(moved.stats.gtfs.stopMatches[0].distanceM > 0);
  assert.equal((await read({ name: 'Unverified Name', stationPoint })).why, 'gtfs-stop-unresolved');
  assert.equal((await read({ name: 'Central Exchange', stationPoint: { lng: 2.1, lat: 48 } })).why, 'gtfs-stop-unresolved');
  assert.equal((await read({ id: 'local' })).why, 'gtfs-no-matching-trip');
  assert.equal((await read({ id: 'entry' })).why, 'gtfs-stop-unresolved');
  assert.equal((await read({ id: 'x' })).stats.gtfs.stopMatches[0].stop.parentStation, 's');
});

test('a full published name at the end of a verified station alias still needs a unique nearby station', async () => {
  const file = schedule([['a', 'Coast Rail']], [['r', 'a']], {
    'stops.txt': [
      ['stop_id', 'stop_name', 'stop_lon', 'stop_lat', 'location_type', 'parent_station'],
      ['port', 'Port Maritime', 2, 48, 1, ''], ['x', 'Track 1', 2.001, 48, 0, 'port'],
      ['local', 'Port Maritime East', 2.0001, 48, 1, ''],
      ['generic', 'West', 2.0002, 48, 1, ''],
      ['y', 'Quay', 2.1, 48, 0, ''],
    ],
  });
  const read = (stop) => GEO_IMPORT.readGeoFile(file, {
    select: { gtfs: { date: '2027-01-08', stops: [stop, 'Quay'] } },
  });
  const stationPoint = { lng: 2.0001, lat: 48 };
  const withAlias = { name: 'Central Harbour', aliases: ['Bahnhof Port-Maritime'] };
  const result = await read({ ...withAlias, stationPoint });
  assert.equal(result.ok, true, result.why);
  assert.equal(result.stats.gtfs.stopMatches[0].stop.id, 'port');
  assert.equal(result.stats.gtfs.stopMatches[0].basis, 'published-name-in-alias-and-station-point');
  assert.equal((await read(withAlias)).why, 'gtfs-stop-unresolved');
  assert.equal((await read({ ...withAlias, stationPoint: { lng: 2.1, lat: 48 } })).why, 'gtfs-stop-unresolved');
  for (const alias of ['Bahnhof Airport Maritime', 'Bahnhof Port Maritime West', 'Gare de West']) {
    assert.equal((await read({ name: 'Central Harbour', aliases: [alias], stationPoint })).why, 'gtfs-stop-unresolved');
  }
  const competing = await read({ ...withAlias, aliases: [...withAlias.aliases, 'Gare de Port Maritime East'], stationPoint });
  assert.equal(competing.why, 'gtfs-stop-ambiguous');
  assert.equal((await read({ ...withAlias, name: 'Port Maritime East', stationPoint })).why, 'gtfs-no-matching-trip');
});

test('the route capability hands off a publisher archive or the exact missing ride', async (t) => {
  let route;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'window', previous); else delete globalThis.window; });
  globalThis.window = {
    IntMapRouting: { route:async () => route },
    IntMapRouteCards: { legRows:() => '' },
  };
  const points = {
    Port: { name:'Port International', lng:2.001, lat:48, sourceFeatureType:'station', aliases:['Bahnhof Port-Maritime'],
      source:'nominatim', ref:'N123', bbox:[[2.00099,47.99999],[2.00101,48.00001]] },
    Quay: { name:'Quay', lng:2.1, lat:48, kind:'station' },
  };
  const kernel = { HOST:{ lang:'en', canDraw:() => true }, geocode:async (q) => points[q],
    GE:() => ({ hasRenderer:() => false }), R:(ok, html, extra) => ({ ok, ...extra }), L:(en) => en,
    esc:String, warn:String, note:String };
  const rail = routingCaps.find((entry) => entry.row[0] === 'routing.route');
  const request = { from:'Port', to:'Quay', mode:'train', time:'2027-01-08', geometry:'published' };
  const publication = { available:true, hasShapes:true, licence:{ commercial:true, spdx:'CC-BY-4.0' },
    downloadUrl:'https://example.com/source.zip', sourceUrl:'https://example.com/schedule' };
  route = { ok:false, status:'no_open_timetable', diagnostics:{ known:{ candidates:[
    { id:'bus', modeEvidence:'different', published:publication },
    { id:'rail', modeEvidence:'matching', dateEvidence:'in-window', published:publication },
  ] } } };
  const discovery = (await rail.run(request, {}, kernel)).exec.next;
  assert.deepEqual(discovery.candidates.map((source) => source.id), ['rail']);
  assert.equal(discovery.args.url, publication.downloadUrl);
  assert.equal(discovery.args.sourceUrl, publication.sourceUrl);
  assert.deepEqual(discovery.args.select.gtfs.transitModes, ['RAIL']);
  const port = discovery.args.select.gtfs.stops[0];
  assert.deepEqual(port.stationPoint, { lng:2.001, lat:48 });
  assert.equal(port.stationBounds, undefined);
  assert.deepEqual(port.aliases, ['Port', 'Bahnhof Port-Maritime']);
  const source = schedule([['a', 'Coast Rail']], [['r', 'a']], {
    'stops.txt': [['stop_id', 'stop_name', 'stop_lon', 'stop_lat'], ['x', 'Port Maritime', 2, 48], ['y', 'Quay', 2.1, 48]],
    'trips.txt': [['trip_id', 'route_id', 'service_id', 'shape_id'], ['T0', 'r', 'work', 'coast']],
    'shapes.txt': [['shape_id', 'shape_pt_lon', 'shape_pt_lat', 'shape_pt_sequence'],
      ['coast', 2, 48, 1], ['coast', 2.05, 48.025, 2], ['coast', 2.1, 48, 3]],
  });
  const loaded = await GEO_IMPORT.readGeoFile(source, { select: discovery.args.select });
  assert.equal(loaded.ok, true, loaded.why);
  assert.equal(loaded.stats.gtfs.stopMatches[0].stop.id, 'x');
  assert.deepEqual(loaded.fc.features[0].geometry.coordinates, [[2, 48], [2.05, 48.025], [2.1, 48]]);

  route = { ok:true, transit:true, provider:'timetable', duration:1200, transfers:1,
    drawing:{ publishedAlignment:false }, legs:[
      { from:'Port', to:'Harbour', shapeBasis:'published', mode:'RAIL' },
      { from:'Other Harbour', to:'Quay', shapeBasis:'stop_sequence', mode:'RAIL', serviceDate:'2027-01-09',
        agencyName:'Coast Rail', routeId:'coast', directionId:1, tripId:'night-run', shapeId:'bight',
        geometrySource:{ url:'https://example.com/coast', licence:'CC-BY-4.0' },
        stopTimes:[{ stopId:'harbour-b' }, { stopId:'quay-c' }],
      },
    ] };
  const segment = (await rail.run(request, {}, kernel)).exec.next;
  assert.equal(segment.gaps.length, 1);
  assert.equal(segment.gaps[0].legIndex, 1);
  assert.equal(segment.args.sourceUrl, 'https://example.com/coast');
  assert.deepEqual(segment.args.select.gtfs, {
    date:'2027-01-09', agencyName:'Coast Rail', routeId:'coast', directionId:1, tripId:'night-run', shapeId:'bight',
    stopIds:['harbour-b','quay-c'],
  });
});
