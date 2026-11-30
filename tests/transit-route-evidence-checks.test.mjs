import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { GEO_IMPORT } from '../js/geo-import.js';
import { loadNetwork, plan } from '../js/transit-raptor.js';
import { zip } from '../js/zip-store.js';
import { compileGtfs } from '../scripts/build-transit-timetables.mjs';

const date = '2026-05-19';
const calendar = 'service_id,date,exception_type\ns,20260519,1';
const agency = 'agency_name,agency_url,agency_timezone\nLakeside,https://example.test,Europe/Berlin';
const position = (lng, lat = 54) => ({ lng, lat });
const stopHeader = 'stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station';
const timesHeader = 'trip_id,stop_id,stop_sequence,arrival_time,departure_time';
const files = (tables) => zip(Object.entries({
  'calendar_dates.txt': calendar, 'agency.txt': agency, ...tables,
}).map(([name, text]) => ({ name, data: new TextEncoder().encode(text + '\n') })));

const transferHeader = 'from_stop_id,to_stop_id,transfer_type,min_transfer_time,from_route_id,to_route_id,from_trip_id,to_trip_id';
function transferFixture(rows, { duplicate = false, across = false } = {}) {
  const stops = ['a,Arbor,54,9,0,', 'x,Pines east,54,9.05,0,pines', 'y,Pines west,54,9.06,0,pines',
    'pines,Pines,54,9.055,1,', 'b,South,54,9.1,0,'];
  const trips = ['north,s,early', 'south,s,later', 'out,s,soon', 'out,s,after'];
  const outStop = across ? 'y' : 'x';
  const times = ([id, a, aTime, b, bTime]) => [`${id},${a},1,${aTime},${aTime}`, `${id},${b},2,${bTime},${bTime}`];
  const running = [
    ['early', 'a', '08:00:00', 'x', '08:10:01'],
    ['later', 'a', '08:02:00', 'x', '08:11:00'],
    ['soon', outStop, '08:15:00', 'b', '08:25:00'],
    ['after', outStop, '08:24:00', 'b', '08:34:00'],
  ];
  if (duplicate) {
    trips.push('out,s,identical');
    running.push(['identical', ...running[2].slice(1)]);
  }
  return files({
    'stops.txt': [stopHeader, ...stops].join('\n'),
    'routes.txt': 'route_id,route_type\nnorth,3\nsouth,3\nout,2',
    'trips.txt': ['route_id,service_id,trip_id', ...trips].join('\n'),
    'stop_times.txt': [timesHeader, ...running.flatMap(times)].join('\n'),
    'transfers.txt': [transferHeader, ...rows].join('\n'),
  });
}

async function compile(t, bytes) {
  const dir = await mkdtemp(join(tmpdir(), 'intmap-transfer-'));
  t.after(() => rm(dir, { force:true, recursive:true }));
  const archive = join(dir, 'schedule.zip');
  await writeFile(archive, bytes);
  const data = await compileGtfs(archive, date);
  return { ...data, v:1, window:{ start:data.windowStart, days:data.days } };
}
const q = { from:position(9), to:position(9.1), date, maxWalkM:10 };
const request = (net, arriveBy, minute) => plan(net, { ...q, arriveBy, depart:8 * 3600 + minute * 60 });
const rides = (r) => r.journeys[0].legs.filter((l) => l.type === 'ride');

test('a published minimum applies in seconds before either forward or backward boarding', async (t) => {
  const b = await compile(t, transferFixture(['x,x,2,300,,,,']));
  assert.equal(b.timeResolution, 'second');
  const net = loadNetwork(b);
  const forward = request(net, false, 0);
  assert.equal(rides(forward)[0].arrive % 60, 1);
  assert.equal(rides(forward)[1].depart, 8 * 3600 + 24 * 60);
  assert.equal(request(net, true, 25).reason, 'no-journey');
  assert.equal(rides(request(net, true, 34))[1].depart, 8 * 3600 + 24 * 60);
});

test('route and trip specificity keep alternatives discarded by an earliest-platform-only search', async (t) => {
  const b = await compile(t, transferFixture([
    'x,x,3,,,,,',
    'x,x,2,60,south,out,,',
    'x,x,3,,,,,soon',
    'x,x,2,240,,,later,identical',
  ], { duplicate:true }));
  assert.equal(b.transfers.length, 4);
  const net = loadNetwork(b);
  for (const [arriveBy, minute] of [[false, 0], [true, 25]]) {
    const [incoming, outgoing] = rides(request(net, arriveBy, minute));
    assert.equal(b.routeIds[incoming.route], 'south');
    assert.equal(net.pats[outgoing.pattern].scopedTrips[outgoing.trip], 'identical');
  }
});

test('parent-station rules reach their platforms and are reversed with their direction', async (t) => {
  const b = await compile(t, transferFixture([
    'pines,pines,3,,,,,',
    'x,y,2,240,,,later,soon',
  ], { across:true }));
  const net = loadNetwork(b);
  assert.equal(b.transfers.length, 2);
  for (const [arriveBy, minute] of [[false, 0], [true, 25]]) {
    const journey = request(net, arriveBy, minute).journeys[0];
    assert.equal(b.routeIds[journey.legs.find((l) => l.type === 'ride').route], 'south');
    const transfer = journey.legs.find((l) => l.type === 'transfer');
    assert.deepEqual([b.stopIds[transfer.fromStop], b.stopIds[transfer.toStop], transfer.sec], ['x', 'y', 240]);
  }
});

function railFixture(stops, shape, times) {
  return files({
    'stops.txt': [stopHeader, ...stops].join('\n'),
    'routes.txt': 'route_id,route_type\nr,2',
    'trips.txt': 'route_id,service_id,trip_id,shape_id\nr,s,line,path',
    'stop_times.txt': [timesHeader + ',pickup_type,drop_off_type,shape_dist_traveled', ...times].join('\n'),
    'shapes.txt': ['shape_id,shape_pt_sequence,shape_pt_lat,shape_pt_lon,shape_dist_traveled', ...shape].join('\n'),
  });
}
const railTimes = [
  'line,A,1,08:00:00,08:00:00,1,1,0',
  'line,B,2,08:10:00,08:10:00,0,1,5',
  'line,C,3,08:20:00,08:20:00,1,0,10',
];
const rail = (bytes, stopIds) => GEO_IMPORT.readGeoFile(new File([bytes], 'rail.zip'), {
  select:{ geometry:'LineString', gtfs:{ date, stopIds } },
});
const railStops = ['A,Terminus,54,9,0,', 'B,Middle,54,9.05,0,', 'C,End,54,9.1,0,'];

test('GTFS validates a full shape against every selected stop even with apparently consistent public distances', async () => {
  const archive = railFixture(railStops, ['path,1,0,0,0', 'path,2,0,0.05,5', 'path,3,0,0.1,10'], railTimes);
  const result = await rail(archive, ['A', 'C']);
  assert.equal(result.why, 'gtfs-shape-missing');
  const details = result.detail.gtfs;
  assert.equal(details.boardableTrips, 0);
  assert.equal(details.shapedTrips, 0);
  const [range] = details.unresolvedRanges;
  assert.equal(range.publishedShapeRetrieved, true);
  assert.equal(range.reason, 'unmatched-stop');
  assert.deepEqual(range.stops.map((s) => s.id), ['A', 'B', 'C']);
});

test('a stop outside the selected range cannot discard a verified published segment or its timetable', async (t) => {
  const archive = railFixture(['A,Terminus,54,11,0,', ...railStops.slice(1)], [
    'path,1,54,9,0', 'path,2,54,9.05,5', 'path,3,54,9.1,10',
  ], railTimes);
  const result = await rail(archive, ['B', 'C']);
  assert.equal(result.stats.gtfs.boardableTrips, 1);
  assert.equal(result.stats.gtfs.shapedTrips, 1);
  assert.deepEqual(result.fc.features[0].geometry.coordinates, [[9.05, 54], [9.1, 54]]);
  const safe = await rail(archive, ['A', 'C']);
  assert.deepEqual(safe.detail.gtfs.unresolvedRanges[0].stops.map((s) => s.id), ['A']);
  const data = await compile(t, archive);
  assert.deepEqual(data.patterns[0].x, [1, 0, 0]);
  const query = { date, from:position(9.05), to:position(9.1), maxWalkM:10, publishedOnly:true, depart:8*3600 };
  const net = loadNetwork(data);
  assert.equal(plan(net, query).ok, true);
  assert.equal(plan(net, { ...query, arriveBy:true, depart:8*3600+25*60 }).ok, true);
});

test('an operator line and a public service calendar do not imply a passenger may board it', async () => {
  const archive = railFixture(railStops, ['path,1,54,9,0', 'path,2,54,9.05,5', 'path,3,54,9.1,10'], railTimes);
  const result = await GEO_IMPORT.readGeoFile(new File([archive], 'rail.zip'), { select:{ gtfs:{ date, stopIds:['A', 'C'] } } });
  const trip = result.fc.features.find((x) => x.properties.kind === 'trip').properties;
  assert.deepEqual([trip.runsOnRequestedDate, trip.passengerStatus, trip.shapeRangeVerified], [true, 'prohibited', true]);
  assert.equal(result.stats.gtfs.boardableTrips, 0);
  assert.equal(result.stats.gtfs.shapedTrips, 1);
});
