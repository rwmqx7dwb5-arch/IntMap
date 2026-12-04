import assert from 'node:assert/strict';
import test from 'node:test';
import timetable from '../js/transit-planner.js';
import routingCaps from '../js/atlas-cap-routing.js';
import { plainText } from '../js/atlas-turn-results.js';
import { gtfsServiceStart } from '../js/transit-clock.js';
import { transitRequestMs } from '../js/transit-constraints.js';
import { GEO_IMPORT } from '../js/geo-import.js';
import { zip } from '../js/zip-store.js';
import { leadsFor } from '../js/transit-catalogue.js';

const iso = (ms) => new Date(ms).toISOString();
const elapsed = (date, tz, h, m) => iso(gtfsServiceStart(date, tz) + (h * 3600 + m * 60) * 1000);

test('GTFS runs on elapsed service seconds through skipped and repeated civil time', () => {
  assert.equal(elapsed('2026-03-29', 'Europe/Paris', 1, 30), '2026-03-28T23:30:00.000Z');
  assert.equal(elapsed('2026-03-29', 'Europe/Paris', 2, 30), '2026-03-29T00:30:00.000Z');
  assert.equal(elapsed('2026-10-25', 'Europe/Paris', 1, 30), '2026-10-25T00:30:00.000Z');
  assert.equal(elapsed('2026-10-25', 'Europe/Paris', 2, 30), '2026-10-25T01:30:00.000Z');
  assert.equal(elapsed('2026-04-05', 'Australia/Lord_Howe', 25, 30), '2026-04-05T15:00:00.000Z');
  assert.equal(iso(transitRequestMs('2026-10-25T02:30', 'Europe/Paris')), '2026-10-25T00:30:00.000Z');
  assert.equal(iso(transitRequestMs('2026-10-25T02:30+01:00', 'Europe/Paris')), '2026-10-25T01:30:00.000Z');
  assert.ok(Number.isNaN(transitRequestMs('2026-03-29T02:30', 'Europe/Paris')));
});

test('the route and reachable set share different agency clocks through a DST transition', async (t) => {
  const date = '2026-03-29';
  const from = { lng:7.2619, lat:43.70456 }, interchange = { lng:7.41975, lat:43.73841 }, to = { lng:7.42527, lat:43.7315 };
  const feed = (agency, tz, start, code, stops, trip, seconds) => ({
    v:1, tz, window:{start, days:3}, timeResolution:'second', agencies:[agency],
    routes:[['route','',code,0]], stopIds:stops.map((p, i) => agency + i),
    stops:stops.map((p, i) => [agency + i, Math.round(p.lat * 1e5), Math.round(p.lng * 1e5), -1]),
    patterns:[{r:0, s:[0,1], i:[trip], t:[seconds]}],
  });
  const datasets = {
    'data/transit-fr-nice.json':feed('Local', 'Europe/Paris', date, 3, [from,{lng:7.28,lat:43.72}], 'city', ['1',5500,0,600,0]),
    'data/transit-fr-zou.json':feed('Regional', 'Europe/Paris', '2026-03-28', 106, [from,interchange], 'night-train', ['2',5400,0,3600,0]),
    'data/transit-mc.json':feed('Express', 'Etc/UTC', date, 702, [interchange,to], 'early-bus', ['1',1980,0,420,0]),
    'data/transit-feed-catalogue.json':{feeds:[]},
    'data/border-crossings.json':{crossings:[]},
  };
  t.mock.method(globalThis, 'fetch', async (url) => Object.hasOwn(datasets, url) ? Response.json(datasets[url]) : new Response(null, {status:404}));
  const time = date + 'T00:20';
  const request = { from, to, time, maxWalkM:0, transitModes:['REGIONAL_RAIL','702'], includeGeometry:false };
  const route = await timetable.plan(request);
  assert.equal(route.ok, true);
  assert.equal(route.requestTime, '2026-03-28T23:20:00.000Z');
  const segments = route.itineraries[0].legs.filter((leg) => leg.feed);
  assert.deepEqual(segments.map((leg) => [leg.tripId, leg.serviceDate, leg.agencyTimeZone, leg.modeFamily, leg.routeType, leg.startTime, leg.endTime]), [
    ['night-train',date,'Europe/Paris','RAIL',106,'2026-03-28T23:30:00.000Z','2026-03-29T00:30:00.000Z'],
    ['early-bus',date,'Etc/UTC','BUS',702,'2026-03-29T00:33:00.000Z','2026-03-29T00:40:00.000Z'],
  ]);
  const q = { origin:from, time, minutes:80, maxWalkM:0, transitModes:request.transitModes };
  const reach = await timetable.reach(q);
  const target = reach.stops.find((s) => s.feed === segments.at(-1).feed && s.stopId === segments.at(-1).stopTimes.at(-1).stopId);
  assert.equal(target?.min, 80);
  assert.equal(target?.radiusM, 0);
  assert.equal((await timetable.reach({ ...q, minutes:79 })).stops.some((s) => s.stopId === target.stopId), false);
  assert.equal((await timetable.reach({ ...q, transitModes:['HIGHSPEED_RAIL','BUS'] })).stops.some((s) => s.stopId === target.stopId), false);
  assert.equal((await timetable.reach({ ...q, agencyName:'Regional' })).stops.some((s) => s.stopId === target.stopId), false);
  assert.equal((await timetable.plan({ ...request, arriveBy:true, time:date + 'T00:40' })).itineraries[0].endTime, '2026-03-29T00:40:00.000Z');
  assert.equal((await timetable.plan({ ...request, arriveBy:true, time:date + 'T00:39:59' })).ok, false);
  assert.equal((await timetable.reach({ ...q, time:date + 'T02:30' })).reason, 'invalid-time');
});

test('a public GTFS archive keeps the original clock and converts 24+ stop times using agency time', async () => {
  const tables = {
    'agency.txt':'agency_id,agency_name,agency_timezone\nagency,Andes Rail,America/Santiago',
    'routes.txt':'route_id,agency_id,route_type\nroute,agency,105',
    'stops.txt':'stop_id,stop_name,stop_lat,stop_lon,stop_timezone\na,Central,-33.45,-70.66,Pacific/Easter\nb,Coast,-33.1,-71.3,Pacific/Easter',
    'trips.txt':'route_id,service_id,trip_id\nroute,overnight,trip',
    'calendar_dates.txt':'service_id,date,exception_type\novernight,20260110,1',
    'stop_times.txt':'trip_id,arrival_time,departure_time,stop_id,stop_sequence\ntrip,24:30:00,24:31:00,a,1\ntrip,25:30:00,25:31:00,b,2',
  };
  const archive = new File([zip(Object.entries(tables).map(([name, data]) => ({name,data:new TextEncoder().encode(data)})))], 'agency.zip');
  const result = await GEO_IMPORT.readGeoFile(archive, { select:{gtfs:{date:'2026-01-10',transitModes:['NIGHT_RAIL'],stopIds:['a','b']}} });
  assert.equal(result.ok, true);
  const trip = result.fc.features.find((f) => f.properties.tripId === 'trip').properties;
  assert.equal(trip.agencyTimeZone, 'America/Santiago');
  assert.deepEqual(trip.stopTimes.map(({departure, departureInstant}) => [departure,departureInstant]), [
    ['24:31:00','2026-01-11T03:31:00.000Z'],
    ['25:31:00','2026-01-11T04:31:00.000Z'],
  ]);
});

test('a catalogue broad mode leaves exact service subtypes for the published timetable to confirm', () => {
  const box = [1, 47, 3, 49];
  const row = (mode) => [mode,'','Operator','','','','usable',null,box,{modes:[mode]}];
  const points = [{lng:2,lat:48}];
  const check = (allowed) => Object.fromEntries(leadsFor(['rail','bus'].map(row), points, 0, null, {transitModes:allowed}).candidates.map((c) => [c.id,c.modeEvidence]));
  assert.deepEqual(check(['NIGHT_RAIL']), {rail:'unverified',bus:'different'});
  assert.deepEqual(check(['106']), {rail:'unverified',bus:'different'});
  assert.deepEqual(check(['RAIL']), {rail:'matching',bus:'different'});
});


test('Atlas forwards timed transit reach conditions and retains a timetable failure', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'window', previous); else delete globalThis.window; });
  const requests = [];
  let estimateCalls = 0;
  globalThis.window = {
    IntMapLazy:{ need:async () => {} },
    IntMapTransitTimetable:{ covers:() => true, reach:async (q) => { requests.push(q); return { ok:false, reason:'invalid-time' }; } },
    IntMapTransitReach:{ open:async () => { estimateCalls++; return null; } },
  };
  const cap = routingCaps.find((entry) => entry.row[0] === 'routing.isochrone');
  const input = { lng:7.26, lat:43.7, mode:'transit', access:'bike', minutes:30, departAt:'2026-03-29T02:30',
    timeZone:'Europe/Paris', transitModes:['REGIONAL_RAIL'], agencyName:'Coastal Rail', maxWalkM:0 };
  const result = await cap.run(input, {}, { GE:() => ({ camera:{ flyTo() {} } }),
    L:(en) => en, whereMiss:String, esc:String });
  assert.equal(result.ok, false);
  assert.match(plainText(result.html), /UTC offset/);
  assert.deepEqual(requests, [{ origin:{lng:7.26,lat:43.7,name:''}, minutes:[30], time:input.departAt, timeZone:input.timeZone,
    transitModes:input.transitModes, agencyName:input.agencyName, maxWalkM:0, mode:'bike' }]);
  assert.equal(estimateCalls, 0);
});
