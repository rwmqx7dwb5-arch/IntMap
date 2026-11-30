import assert from 'node:assert/strict';
import test from 'node:test';
import * as transit from '../js/transit-raptor.js';
import timetable from '../js/transit-planner.js';

const date = '2026-05-19';
const point = (lng) => ({ lng, lat:54 });
const stop = (name, lng, group = -1) => [name, 5400000, Math.round(lng * 1e5), group];
const clock = (hh, mm, ss = 0) => hh * 3600 + mm * 60 + ss;
function pattern(route, stops, services, scopedTrips) {
  return { r:route, s:stops, a:true, g:'shape', j:scopedTrips, t:services.map(([mask, dep, arr]) => [mask, dep, 0, arr - dep, 0]) };
}
function network(id, start, stops, patterns, transfers) {
  const routeCount = Math.max(...patterns.map((row) => row.r)) + 1;
  return transit.loadNetwork({
    v:1, id, stops, patterns, transfers, window:{ start, days:5 }, timeResolution:'second',
    routes:Array.from({ length:routeCount }, (_, i) => ['route ' + i, '', 2, 0]), agencies:[id],
  });
}
const plan = (net, extra = {}) => transit.plan(net, { from:point(9), to:point(9.1), date,
  maxWalkM:10, depart:clock(7, 59), ...extra });
const rides = (journey) => journey.legs.filter((leg) => leg.type === 'ride');

test('separately covered endpoints require a transfer walk between independently dated timetables', () => {
  const west = network('west', '2026-05-17', [stop('North', 9), stop('East platform', 9.05, 0)], [
    pattern(0, [0, 1], [['4', clock(8, 0), clock(8, 10)]]),
  ]);
  const east = network('east', '2026-05-19', [stop('West platform', 9.051, 0), stop('South', 9.1)], [
    pattern(0, [0, 1], [
      ['1', clock(8, 10, 30), clock(8, 18)], ['2', clock(8, 11), clock(8, 19)], ['1', clock(8, 12), clock(8, 20)],
    ]),
  ]);
  assert.equal(plan(west).reason, 'no-stop-near-destination');
  assert.equal(plan(east).reason, 'no-stop-near-origin');
  const net = transit.mergeNetworks([{ id:'west', network:west }, { id:'east', network:east }], date);
  assert.deepEqual(net.b.window, { start:date, days:3 });
  assert.deepEqual([...net.stopOffsets], [['west', 0], ['east', 2]]);
  assert.deepEqual([...net.routeOffsets], [['west', 0], ['east', 1]]);
  assert.notEqual(net.group[1], net.group[2]);
  for (const q of [{}, { arriveBy:true, depart:clock(8, 20) }]) {
    const result = plan(net, q);
    assert.equal(result.ok, true);
    const journey = result.journeys[0];
    assert.deepEqual(rides(journey).map((l) => net.patternSources[l.pattern]), [
      { id:'west', pattern:0 }, { id:'east', pattern:0 },
    ]);
    assert.equal(rides(journey)[1].depart, clock(8, 12));
    const walk = journey.legs.find((l) => l.type === 'transfer');
    assert.deepEqual([walk.fromStop, walk.toStop], [1, 2]);
    assert.equal(walk.estimated, true);
    assert.ok(walk.m > 0 && walk.sec >= 60);
  }
  assert.equal(plan(net, { arriveBy:true, depart:clock(8, 19) }).reason, 'no-journey');
  assert.equal(transit.mergeNetworks([{ id:'west', network:west }, { id:'east', network:east }], '2026-05-18'), null);
});

test('different service dates and clock offsets support a cross-feed journey and the same reachable stops', () => {
  const west = network('west', '2026-10-20', [stop('North', 9), stop('East platform', 9.05)], [
    pattern(0, [0, 1], [['10', clock(25, 0), clock(25, 10)]], ['overnight']),
  ]);
  const east = network('east', '2026-10-25', [stop('West platform', 9.051), stop('South', 9.1)], [
    pattern(0, [0, 1], [
      ['2', clock(0, 12), clock(0, 19)], ['1', clock(0, 13), clock(0, 20)],
    ], ['wrong-day', 'connection']),
  ]);
  const net = transit.mergeNetworks([{ id:'west', network:west }, { id:'east', network:east }]);
  assert.ok(net, 'a network does not require its publishers to serve the same calendar dates');
  assert.equal(west.maxServiceSeconds, clock(25, 10));
  const queryDate = '2026-10-25';
  const serviceDays = new Map([
    ['west', [{ index:4, offset:-clock(26, 0), date:'2026-10-24' }]],
    ['east', [{ index:0, offset:-clock(1, 0), date:queryDate }]],
  ]);
  // The last western service day runs 25:xx past midnight. On the following
  // clock-change day, the eastern service-day origin is 25 hours later.
  const depart = -clock(1, 2), arrive = -clock(0, 40);
  const western = plan(west, { to:point(9.05), date:queryDate, depart, serviceDays:new Map([['west', serviceDays.get('west')]]) });
  assert.equal(rides(western.journeys[0])[0].serviceDate, '2026-10-24');
  for (const q of [{ depart }, { arriveBy:true, depart:arrive }]) {
    const result = plan(net, { date:queryDate, serviceDays, ...q });
    assert.equal(result.ok, true);
    const journey = result.journeys[0];
    assert.equal(journey.arrive, arrive);
    assert.deepEqual(rides(journey).map((r) => [r.serviceDate, r.depart, r.arrive]), [
      ['2026-10-24', -clock(1, 0), -clock(0, 50)], [queryDate, -clock(0, 47), arrive],
    ]);
  }
  assert.equal(plan(net, { date:queryDate, serviceDays, arriveBy:true, depart:arrive - 1 }).ok, false);
  const area = { origin:point(9), date:queryDate, serviceDays, depart, budgetMin:22, maxWalkM:0 };
  const { stops:reached, origin } = transit.reach(net, area);
  assert.equal(origin.walkRadiusM, 0);
  assert.deepEqual(reached.find((s) => s.stop === 3), {
    stop:3, name:'South', lng:9.1, lat:54, min:22, rides:2, radiusM:0,
  });
  assert.equal(transit.reach(net, { ...area, allowedRoutes:new Set([0]) }).stops.some((s) => s.stop === 3), false);
  assert.equal(transit.bandCircles(transit.reach(net, { ...area, budgetMin:30 }), 30).length, 0);
});

test('parent and trip scopes remain local while a legal ride can continue onto another feed', () => {
  const west = network('west', date, [
    stop('North', 9), stop('Platform A', 9.02, 0), stop('Platform B', 9.021, 0), stop('East platform', 9.05),
  ], [
    pattern(0, [0, 1], [['1', clock(8, 0), clock(8, 5)]], ['first']),
    pattern(1, [2, 3], [['1', clock(8, 7), clock(8, 12)], ['1', clock(8, 10), clock(8, 15)]], ['tight', 'after']),
  ], [
    [-1, -1, 2, 240, 0, 1],
    [-1, -1, 3, null, 'first', 'tight'],
  ]);
  const east = network('east', date, [stop('West platform', 9.051, 0), stop('South', 9.1)], [
    pattern(0, [0, 1], [['1', clock(8, 17), clock(8, 25)]], ['first']),
  ], [[-1, -1, 3, null, 'first', 'first']]);
  const net = transit.mergeNetworks([{ id:'west', network:west }, { id:'east', network:east }], date);
  assert.notEqual(net.pats[0].scopedTrips[0], net.pats[2].scopedTrips[0]);
  assert.equal(net.transfers.links.get(1).has(4), false);
  assert.equal(net.transfers.links.get(4).has(1), false);
  for (const q of [{}, { arriveBy:true, depart:clock(8, 25) }]) {
    const result = plan(net, q);
    assert.equal(result.ok, true);
    assert.deepEqual(rides(result.journeys[0]).map((l) => l.depart), [clock(8, 0), clock(8, 10), clock(8, 17)]);
  }
});

test('equal station names and parent indices cannot link platforms beyond walking range', () => {
  const west = network('west', date, [stop('North', 9), stop('Interchange', 9.05, 0)], [
    pattern(0, [0, 1], [['1', clock(8, 0), clock(8, 10)]]),
  ]);
  const east = network('east', date, [stop('Interchange', 9.06, 0), stop('South', 9.1)], [
    pattern(0, [0, 1], [['1', clock(8, 15), clock(8, 20)]]),
  ]);
  const net = transit.mergeNetworks([{ id:'west', network:west }, { id:'east', network:east }], date);
  assert.equal(plan(net).reason, 'no-journey');
});

test('the timetable planner retains each archive’s shape and stop identity across a transfer', async (t) => {
  const france = [[7.2619,43.70456],[7.39,43.745],[7.41975,43.73841]];
  const monaco = [[7.4199,43.73845],[7.423,43.737],[7.42527,43.7315]];
  const feed = (mode, positions, times, agency) => ({
    v:1, tz:'Europe/Paris', window:{start:date, days:5}, timeResolution:'second', agencies:[agency],
    routes:[['01','',mode,0]], routeIds:['01'], stopIds:['origin','terminus'],
    stops:[positions[0], positions.at(-1)].map(([lng,lat], i) => [agency + i, Math.round(lat * 1e5), Math.round(lng * 1e5), -1]),
    patterns:[{r:0, s:[0,1], g:'shared', a:[0,2], i:['trip'], t:[['1',times[0],0,times[1]-times[0],0]]}],
    shapes:{ shared:positions },
  });
  const datasets = {
    'data/transit-fr-zou.json':feed(2, france, [clock(8,0),clock(8,15)], 'Région Sud'),
    'data/transit-mc.json':feed(3, monaco, [clock(8,17),clock(8,25)], 'Monaco'),
    'data/transit-feed-catalogue.json':{ feeds:[] },
    'data/border-crossings.json':{ crossings:[] },
  };
  t.mock.method(globalThis, 'fetch', async (url) => Object.hasOwn(datasets, url) ? Response.json(datasets[url]) : new Response('', {status:404}));
  const country = (name,w,e) => ({ type:'Feature', properties:{name}, geometry:{type:'Polygon',
    coordinates:[[[w,43],[e,43],[e,44],[w,44],[w,43]]]} });
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'window', previous); else delete globalThis.window; });
  globalThis.window = { countryGeo:{features:[country('West',7,7.4), country('East',7.4,8)]} };
  const [lng,lat] = france[0], [endLng,endLat] = monaco.at(-1);
  const request = { from:{lng,lat}, to:{lng:endLng,lat:endLat}, maxWalkM:20, geometry:'published', time:date + 'T05:58:00Z' };
  const result = await timetable.plan(request);
  assert.equal(result.ok, true);
  assert.deepEqual(result.feeds, ['fr-zou','mc']);
  const legs = result.itineraries[0].legs.filter((leg) => leg.feed);
  assert.deepEqual(legs.map(({mode, shapeBasis, coords, tripId, serviceDate, stopTimes}) =>
    [mode,shapeBasis,coords,tripId,serviceDate,stopTimes.map((stop) => stop.stopId)]), [
    ['RAIL','published',france,'trip',date,['origin','terminus']],
    ['BUS','published',monaco,'trip',date,['origin','terminus']],
  ]);
  const [crossing] = result.borders.crossings;
  assert.equal(crossing.basis, 'published-line-and-country-outline');
  assert.deepEqual(crossing.between, france.slice(1));
  assert.ok(Math.abs(crossing.near[0] - 7.4) < 0.00001);
  assert.equal((await timetable.plan({ ...request, transitModes:['RAIL'] })).ok, false);
  const reachable = await timetable.reach({ origin:request.from, time:request.time, minutes:25, maxWalkM:20 });
  assert.equal(reachable.feed, 'fr-zou', 'unavailable local feed falls through to a usable regional timetable');
  assert.equal(reachable.ok, true);
});
