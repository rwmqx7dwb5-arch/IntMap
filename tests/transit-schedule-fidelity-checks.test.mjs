import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zip } from './helpers/zip.mjs';
import { compileGtfs } from '../scripts/build-transit-timetables.mjs';
import { GEO_IMPORT } from '../js/geo-import.js';
import { loadNetwork, plan, reach } from '../js/transit-raptor.js';

const date = '2026-11-20';
const stops = [
  ['a', 1.00, 50], ['b', 1.10, 50], ['c', 1.20, 50], ['d', 1.30, 50],
];
const point = (id) => {
  const [, lng, lat] = stops.find(([key]) => key === id);
  return { lng, lat };
};
const query = (from, to, depart, options) => ({ from:point(from), to:point(to), date, depart, maxWalkM:0, ...options });
const firstRide = (result) => result.journeys?.[0]?.legs.find((leg) => leg.type === 'ride');

async function archive(t, trips, times, extra = {}) {
  const tables = {
    'calendar_dates.txt':'service_id,date,exception_type\nday,20261120,1\nother,20261121,1',
    'agency.txt':'agency_id,agency_name,agency_timezone\nop,Fixture Rail,UTC',
    'routes.txt':'route_id,route_type,agency_id\nr,2,op',
    'trips.txt':'trip_id,route_id,service_id\n' + trips,
    'stops.txt':['stop_id,stop_lat,stop_lon', ...stops.map(([id,lng,lat]) => [id,lat,lng].join(','))].join('\n'),
    'stop_times.txt':'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\n' + times,
    ...extra,
  };
  const body = zip(Object.entries(tables).map(([name, csv]) => [name, Buffer.from(csv + '\n')]));
  const root = mkdtempSync(join(tmpdir(), 'intmap-schedule-'));
  const path = join(root, 'source.zip');
  writeFileSync(path, body);
  t.after(() => { unlinkSync(path); rmdirSync(root); });
  const compiled = await compileGtfs(path, date);
  const net = loadNetwork({ ...compiled, v:1, window:{start:compiled.windowStart, days:compiled.days} });
  return { net, compiled, raw: new File([body], 'source.zip') };
}

test('raw and compiled paths keep off-minute times and distinct passenger arrangements without transfers.txt', async (t) => {
  const gtfs = await archive(t, 't,r,day', [
    't,10:00:20,10:00:20,a,1,2,0',
    't,10:02:13,10:02:20,b,2,1,1',
    't,10:04:41,10:04:41,c,3,0,3',
  ].join('\n'));
  const raw = await GEO_IMPORT.readGeoFile(gtfs.raw, { select:{gtfs:{date, stopIds:['a','c']}} });
  const trip = raw.fc.features.find((f) => f.properties.tripId === 't').properties;
  const route = firstRide(plan(gtfs.net, query('a','c',36010)));
  assert.ok(route, 'can board at 10:00:20 from 10:00:10');
  assert.equal(route.depart, 36020);
  assert.equal(route.arrive, 36281);
  assert.deepEqual([route.pickupType, route.dropOffType, route.boarding, route.alighting],
    [trip.stopTimes[0].pickupType, trip.stopTimes[2].dropOffType, trip.boarding, trip.alighting]);
  assert.equal(plan(gtfs.net, query('a','b',36010)).ok, false);
  assert.equal(plan(gtfs.net, query('b','c',35900)).ok, false);
  const last = firstRide(plan(gtfs.net, query('a','c',36281,{ arriveBy:true })));
  assert.deepEqual([last.pickupType, last.dropOffType], [2,3]);
  const area = reach(gtfs.net, { origin:point('a'), date, depart:36010, budgetMin:5, maxWalkM:0 });
  assert.equal(area.stops.some((s) => s.name === 'b'), false);
  assert.deepEqual(area.stops.find((s) => s.name === 'c').passengerConditions, ['phone-agency','coordinate-with-driver']);
});

test('exact headways expand across midnight, while non-exact headways contribute a bounded estimated wait', async (t) => {
  const gtfs = await archive(t, 'night,r,day\nfrequent,r,other', [
    'night,03:00:00,03:00:10,a,1,,',
    'night,03:03:17,03:03:17,b,2,,',
    'frequent,08:20:00,08:20:00,c,1,,',
    'frequent,08:23:41,08:23:41,d,2,,',
  ].join('\n'), {
    'frequencies.txt':'trip_id,start_time,end_time,headway_secs,exact_times\nnight,23:58:15,24:02:16,120,1\nfrequent,08:00:00,08:10:00,120,0',
  });
  const next = { date:'2026-11-21' };
  const night = firstRide(plan(gtfs.net, query('a','b',30,next)));
  assert.equal(night?.depart, 135);
  assert.equal(night.arrive, 322);
  assert.equal(night.serviceDate, date);
  assert.equal(night.frequency, undefined);
  assert.equal(plan(gtfs.net, query('a','b',136,next)).ok, false, 'exclusive end and no template run');
  const frequent = firstRide(plan(gtfs.net, query('c','d',28830,next)));
  assert.equal(frequent?.depart, 28890);
  assert.equal(frequent.frequency.headwaySeconds, 120);
  assert.equal(frequent.frequency.waitSeconds, 60);
  assert.equal(plan(gtfs.net, query('c','d',29360,next)).ok, false);
  assert.equal(plan(gtfs.net, query('c','d',28830)).ok, false, 'service exceptions apply to the frequency template');
  const reverse = firstRide(plan(gtfs.net, query('c','d',29111,{ ...next, arriveBy:true })));
  assert.equal(reverse?.arrive, 29051);
  assert.equal(reverse?.frequency.waitSeconds, 60);
  const area = reach(gtfs.net, { origin:point('c'), ...next, depart:28830, budgetMin:6, maxWalkM:0 });
  assert.equal(area.stops.find((s) => s.name === 'd').frequencyDependent, true);
});
test('a directed station passage and its public entrance govern transfers and endpoint access', async (t) => {
  const gtfs = await archive(t, 'in,r,day\nout,r,day\nreverseIn,r,day\nreverseOut,r,day', [
    'in,10:00:00,10:00:00,a,1,,', 'in,10:05:00,10:05:00,b,2,,',
    'out,10:06:20,10:06:20,c,1,,', 'out,10:09:00,10:09:00,d,2,,',
    'reverseIn,10:00:00,10:00:00,d,1,,', 'reverseIn,10:05:00,10:05:00,c,2,,',
    'reverseOut,10:06:20,10:06:20,b,1,,', 'reverseOut,10:09:00,10:09:00,a,2,,',
  ].join('\n'), {
    'stops.txt': [
      'stop_id,stop_lat,stop_lon,location_type,parent_station',
      'a,50,1,0,', 'b,50,1.1,0,station', 'c,50,1.2,0,station', 'd,50,1.3,0,',
      'station,50,1.15,1,', 'door,50,1.199,2,station', 'hall,,,3,station',
    ].join('\n'),
    'pathways.txt': [
      'pathway_id,from_stop_id,to_stop_id,pathway_mode,is_bidirectional,length,traversal_time',
      'oneway,b,hall,4,0,20,25', 'corridor,hall,c,1,0,32,35', 'entrance,door,c,1,1,24,20',
    ].join('\n'),
  });
  const journey = plan(gtfs.net, query('a','d',35950)).journeys[0];
  const passage = journey.legs.find((l) => l.type === 'transfer');
  assert.deepEqual([passage.sec, passage.m, passage.estimated, passage.walkBasis], [60,52,false,'gtfs-pathway']);
  assert.equal(plan(gtfs.net, query('a','d',36540,{ arriveBy:true })).ok, true);
  assert.equal(plan(gtfs.net, query('d','a',35950)).ok, false);
  assert.equal(plan(gtfs.net, query('c','d',36000)).reason, 'no-stop-near-origin', 'the platform is not a street entrance');
  const throughDoor = plan(gtfs.net, { ...query('c','d',36000,{ maxWalkM:25 }), from:{lng:1.199,lat:50} });
  assert.equal(throughDoor.journeys[0].legs[0].walkBasis, 'gtfs-pathway');
  const area = reach(gtfs.net, {origin:point('a'), date, depart:35950, budgetMin:12, maxWalkM:25});
  assert.ok(area.stops.some((s) => s.name === 'd'));
  assert.deepEqual(area.stops.find((s) => s.name === 'c').walkExits, [{lng:1.199,lat:50,sec:20,m:24}]);
});

test('the same route and reach search reject a tight transfer when a mapped road requires a detour', () => {
  const bundle = {
    v:1, id:'river', window:{start:date,days:1}, timeResolution:'second', agencies:['op'], routes:[['line','',3,0]],
    stops:[['start',5000000,100000,-1],['near',5000000,110000,-1],['across',5000000,110200,-1],['end',5000000,130000,-1]],
    patterns:[
      {r:0,s:[0,1],t:[['1',36000,0,300,0]]},
      {r:0,s:[2,3],t:[['1',36480,0,180,0],['1',37080,0,180,0]]},
    ],
  };
  const mapped = {v:1, id:'river', links:[[5000000,110000,5000000,110200,620,[[1.1,50],[1.10055,50.0025],[1.102,50]]]]};
  const base = loadNetwork(bundle), net = loadNetwork(bundle,mapped), q = query('a','d',35980);
  assert.equal(plan(base,q).journeys[0].arrive,36660);
  const result = plan(net,q).journeys[0];
  assert.equal(result.arrive,37260);
  assert.equal(result.legs.find((l) => l.type === 'transfer').walkBasis,'osm-foot-network');
  assert.equal(plan(net,{...q,arriveBy:true,depart:36660}).ok,false);
  const window = {origin:point('a'), date, depart:35980, budgetMin:12, maxWalkM:0};
  assert.ok(reach(base,window).stops.some((s) => s.name === 'end'));
  assert.equal(reach(net,window).stops.some((s) => s.name === 'end'),false);
  assert.equal(reach(net,{...window,budgetMin:30}).stops.find((s) => s.name === 'end').mappedTransfer,true);
});
