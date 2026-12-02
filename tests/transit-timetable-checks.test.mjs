/* ============================================================================
 *  The publishers' own timetables: registry licence rule, the compiled bundle, and the planner's answers.
 *  (js/transit-feeds.js · scripts/build-transit-timetables.mjs · js/transit-raptor.js · js/transit-planner.js)
 *
 *  ⚠ The engine is tested on a HAND-MADE network whose right answers are known, not only on the
 *  committed Luxembourg bundle: a plan that merely «returns something» over real data proves nothing.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FEEDS, TRANSITOUS_FALLBACK, TRANSITOUS_TERMS, licenceAllowsCommercial, feedsNear, attributionFor, COMMERCIAL_OK } from '../js/transit-feeds.js';
import { loadNetwork, plan, reach, coverage, planBasis, circleRing, bandCircles } from '../js/transit-raptor.js';
import { default as timetable, zonedMs, motisMode } from '../js/transit-planner.js';
import { gtfsRouteType } from '../js/transit-gtfs-shapes.js';
import { modeAllowed, satisfiesTransit } from '../js/transit-constraints.js';

/* rows: [mask, arr0, dep0-arr0, arr1-dep0, dep1-arr1, …] in minutes — the bundle's encoding */
const row = (mask, times) => { const out = [mask.toString(16), times[0]]; for (let i = 1; i < times.length; i++) out.push(times[i] - times[i - 1]); return out; };
const stop = (name, lng, lat) => [name, Math.round(lat * 1e5), Math.round(lng * 1e5), -1];
const H = 60;
/* A —line1→ B …short walk… C —line2→ D, and a direct line3 A→D that runs on window day 1 only */
function tiny() {
  const stops = [stop('A', 10.00, 50), stop('B', 10.10, 50), stop('C', 10.1015, 50), stop('D', 10.30, 50), stop('E', 10.00, 50.2)];
  return {
    v: 1, id: 'tiny', window: { start: '2026-11-23', days: 3 }, realtime: null, tz: 'UTC', agencies: ['x'], routes: [['1', '', 2, 0, ''], ['2', '', 3, 0, ''], ['3', '', 3, 0, '']], stops,
    patterns: [
      { r: 0, s: [0, 1], t: [row(7, [8 * H, 8 * H, 8 * H + 10, 8 * H + 10]), row(7, [9 * H, 9 * H, 9 * H + 10, 9 * H + 10])] },
      { r: 1, s: [2, 3], t: [row(7, [8 * H + 25, 8 * H + 25, 8 * H + 45, 8 * H + 45]), row(7, [9 * H + 25, 9 * H + 25, 9 * H + 45, 9 * H + 45])] },
      { r: 2, s: [0, 3], t: [row(2, [8 * H, 8 * H, 9 * H, 9 * H])] },
    ],
  };
}
const A = { lng: 10.00, lat: 50 }, D = { lng: 10.30, lat: 50 };

test('transit-feeds: every shipped feed licence permits commercial use, and says where it was read', () => {
  assert.ok(FEEDS.length >= 1);
  for (const f of FEEDS) {
    assert.ok(licenceAllowsCommercial(f.licence.spdx), f.id + ' ' + f.licence.spdx);
    assert.ok(f.verified && f.verified.page && /^\d{4}-\d\d-\d\d$/.test(f.verified.on), f.id + ': licence page read, with the day');
    assert.ok(f.credit.publisher && f.credit.licence && f.credit.via, f.id + ': a credit (publisher, licence, via)');
    assert.ok(Array.isArray(f.bbox) && f.bbox.length === 4 && f.tz, f.id);
    assert.equal('realtime' in f, true, f.id + ' states realtime (null is a statement)');
  }
  for (const nc of ['CC-BY-NC-4.0', 'CC-BY-NC-SA-4.0', 'CC-BY-NC-ND-4.0', 'CC-BY-ND-4.0']) assert.equal(licenceAllowsCommercial(nc), false);
  /* .agents/rules/data-licence-policy.md: an unknown or unstated licence is not a prohibition */
  for (const unknown of ['', undefined, 'unknown', 'publisher-own-terms']) assert.equal(licenceAllowsCommercial(unknown), true);
  assert.ok(COMMERCIAL_OK.every((x) => !/NC/.test(x)));
});

test('Transitous stays off: its own policy forbids commercial use', () => {
  assert.equal(TRANSITOUS_FALLBACK, false);
  assert.equal(TRANSITOUS_TERMS.commercialUse, false);
  assert.match(TRANSITOUS_TERMS.clause, /commercial use is not allowed/);
});

test('every built bundle states its provenance and agrees with the registry', () => {
  const boxes = Object.fromEntries(FEEDS.map((f) => [f.id, f.bbox]));
  for (const f of FEEDS) {
    const b = JSON.parse(fs.readFileSync('data/transit-' + f.id + '.json', 'utf8'));
    assert.equal(b.licenceSpdx, f.licence.spdx);
    assert.deepEqual(b.bbox, f.bbox, f.id + ' registry bbox is the bundle bbox');
    assert.equal(b.tz, f.tz);
    assert.equal(b.realtime, f.realtime);
    assert.ok(b.upstreams && b.upstreams[0].licence && b.upstreams[0].paidBy);
    assert.ok(['minute', 'second'].includes(b.timeResolution));
    if (b.transfers?.length) assert.equal(b.timeResolution, 'second');
    /* not a size floor: Monaco's whole network is 97 stops. A bundle is non-empty and holds what its own build counted */
    assert.ok(b.patterns.length > 0 && b.stops.length > 0, f.id);
    assert.equal(b.patterns.length, b.stats.patterns, f.id);
    assert.equal(b.patterns.reduce((n, p) => n + p.t.length, 0), b.stats.timetableRows, f.id);
  }
  assert.deepEqual(feedsNear(6.13, 49.6, boxes), ['lu']);
  assert.deepEqual(feedsNear(139.7, 35.7, boxes), []);
  assert.deepEqual(attributionFor(['lu']).map((x) => x.id), ['lu']);
});

test('engine: earliest arrival with a transfer on foot, and a missed connection waits for the next vehicle', () => {
  const net = loadNetwork(tiny());
  const r = plan(net, { from: A, to: D, date: '2026-11-23', depart: 7 * 3600 + 50 * 60 });
  assert.equal(r.ok, true);
  const best = r.journeys[r.journeys.length - 1];
  assert.equal(best.transfers, 1);
  const rides = best.legs.filter((l) => l.type === 'ride');
  assert.deepEqual(rides.map((l) => l.route), [0, 1]);
  assert.equal(rides[1].arrive, 8 * 3600 + 45 * 60, 'line 2 reaches D at 8:45');
  const transfer = best.legs.find((l) => l.type === 'transfer');
  assert.ok(transfer.estimated && transfer.m > 100 && transfer.m < 120, 'the transfer between the platforms carries its measured distance');
  /* leaving at 8:01 misses the 8:00 train: the 9:00 one is taken */
  const late = plan(net, { from: A, to: D, date: '2026-11-23', depart: 8 * 3600 + 60 });
  const lb = late.journeys[late.journeys.length - 1];
  assert.equal(lb.legs.filter((l) => l.type === 'ride')[0].depart, 9 * 3600);
});

test('engine: a trip that runs on one day of the window is used on that day and not on the others', () => {
  const net = loadNetwork(tiny());
  const day1 = plan(net, { from: A, to: D, date: '2026-11-24', depart: 7 * 3600 + 30 * 60 });
  assert.ok(day1.journeys.some((j) => j.legs.some((l) => l.route === 2)), 'the direct line-3 trip runs on window day 1');
  const day0 = plan(net, { from: A, to: D, date: '2026-11-23', depart: 7 * 3600 + 30 * 60 });
  assert.ok(!day0.journeys.some((j) => j.legs.some((l) => l.route === 2)), 'and not on day 0');
});

test('engine: a date outside the window is refused, never answered from a nearby day', () => {
  const net = loadNetwork(tiny());
  for (const d of ['2026-11-22', '2026-11-26', '2027-11-23']) {
    const r = plan(net, { from: A, to: D, date: d, depart: 8 * 3600 });
    assert.equal(r.ok, false); assert.equal(r.reason, 'date-outside-window'); assert.deepEqual(r.window, { start: '2026-11-23', end: '2026-11-25' });
  }
  assert.equal(coverage(net, '2026-11-25').covered, true);
  assert.equal(reach(net, { origin: A, date: '2026-11-26', depart: 0, budgetMin: 30 }).reason, 'date-outside-window');
});

test('engine: a night trip that runs past midnight is found by a late departure', () => {
  const b = tiny();
  b.patterns.push({ r: 0, s: [0, 1], t: [row(1, [23 * H + 50, 23 * H + 50, 24 * H + 20, 24 * H + 20])] });   /* day 0 only: A 23:50 → B 24:20 */
  const net = loadNetwork(b);
  const late = plan(net, { from: A, to: { lng: 10.10, lat: 50 }, date: '2026-11-23', depart: 23 * 3600 + 40 * 60 });
  assert.equal(late.ok, true);
  const arr = late.journeys[late.journeys.length - 1].legs.filter((l) => l.type === 'ride').pop().arrive;
  assert.equal(arr, 24 * 3600 + 20 * 60);
});

test('the result says scheduled, never live, and carries no real-time claim', () => {
  const net = loadNetwork(tiny());
  const r = plan(net, { from: A, to: D, date: '2026-11-23', depart: 7 * 3600 });
  assert.equal(r.basis, 'scheduled'); assert.equal(r.realtime, false);
  assert.deepEqual(planBasis(net), { basis: 'scheduled', realtime: false, realtimeSource: null });
  const rt = tiny(); rt.realtime = { url: 'https://example.invalid/rt' };
  assert.equal(planBasis(loadNetwork(rt)).basis, 'scheduled+realtime');
});

test('reach: monotone in the budget, and the walking radius shrinks as the budget is used up', () => {
  const net = loadNetwork(tiny());
  const r30 = reach(net, { origin: A, date: '2026-11-23', depart: 8 * 3600, budgetMin: 30 });
  const r60 = reach(net, { origin: A, date: '2026-11-23', depart: 8 * 3600, budgetMin: 60 });
  const ids = (r) => new Set(r.stops.map((s) => s.stop));
  for (const s of ids(r30)) assert.ok(ids(r60).has(s), 'a stop reachable in 30 min is reachable in 60');
  assert.ok(!ids(r30).has(3) && ids(r60).has(3), 'D is 45 min away');
  const b = r60.stops.find((s) => s.stop === 1); assert.ok(b.min > 9 && b.min < 11, 'B at about 10 min'); assert.ok(b.radiusM > 0);
  assert.equal(r60.basis, 'scheduled');
  const ring = circleRing(10, 50, 1000, 12); assert.equal(ring.length, 13); assert.deepEqual(ring[0], ring[12]);
  r60.mode = 'walk'; assert.ok(bandCircles(r60, 60).length >= 1);
});

test('walking vs cycling access: a bicycle reaches a stop a walker cannot', () => {
  const net = loadNetwork(tiny());
  const far = { lng: 10.0, lat: 49.98 };            /* about 2.2 km from A: beyond the 1.2 km walking access, within the 4 km cycling access */
  assert.equal(plan(net, { from: far, to: D, date: '2026-11-23', depart: 7 * 3600, mode: 'walk' }).ok, false);
  assert.equal(plan(net, { from: far, to: D, date: '2026-11-23', depart: 7 * 3600, mode: 'bike' }).ok, true);
});

test('local wall clock in the feed zone to an instant, across a daylight-saving change', () => {
  assert.equal(new Date(zonedMs('2026-01-15', 8 * 3600, 'Europe/Berlin')).toISOString(), '2026-01-15T07:00:00.000Z');
  assert.equal(new Date(zonedMs('2026-07-15', 8 * 3600, 'Europe/Berlin')).toISOString(), '2026-07-15T06:00:00.000Z');
  assert.equal(new Date(zonedMs('2026-11-23', 25 * 3600, 'Asia/Tokyo')).toISOString(), '2026-11-23T16:00:00.000Z', 'a 25:00 service time is 01:00 the next day');
});

test('GTFS route types identify specific services under the broad timetable modes', () => {
  assert.equal(motisMode(2), 'RAIL'); assert.equal(motisMode(1), 'SUBWAY'); assert.equal(motisMode(3), 'BUS'); assert.equal(motisMode(0), 'TRAM');
  assert.equal(motisMode(101), 'HIGHSPEED_RAIL'); assert.equal(motisMode(401), 'METRO');
  assert.equal(motisMode(714), 'RAIL_REPLACEMENT_BUS'); assert.equal(motisMode(1000), 'WATER_TRANSPORT');
  const ferry = gtfsRouteType('1014'), codeOnly = gtfsRouteType('198');
  assert.deepEqual(ferry, { routeType:1014, mode:'HIGH_SPEED_PASSENGER_FERRY', modeFamily:'FERRY' });
  for (const key of ['FERRY', 'HIGH_SPEED_PASSENGER_FERRY', '1014']) assert.equal(modeAllowed(ferry, [key]), true);
  assert.equal(modeAllowed(ferry, ['HIGHSPEED_RAIL']), false);
  assert.equal(modeAllowed(codeOnly, ['RAIL']), true);
  assert.equal(modeAllowed(codeOnly, ['198']), true);
  assert.equal(modeAllowed(codeOnly, ['101']), false);
  assert.equal(modeAllowed(gtfsRouteType(''), ['0', 'TRAM']), false);
  assert.equal(modeAllowed(gtfsRouteType(99), ['TRAM']), false);
  assert.equal(satisfiesTransit({ legs:[gtfsRouteType(103)] }, { transitModes:['103'] }), true);
  assert.equal(satisfiesTransit({ legs:[gtfsRouteType(103)] }, { transitModes:['REGIONAL_RAIL'] }), false);
});

test('Luxembourg: a real plan and a real, cross-border reach over the committed bundle', () => {
  const b = JSON.parse(fs.readFileSync('data/transit-lu.json', 'utf8'));
  const net = loadNetwork(b);
  const date = b.window.start;                       /* the window is part of the bundle, not of the clock */
  const gare = { lng: 6.1342, lat: 49.6004 }, esch = { lng: 5.9814, lat: 49.5006 };
  const p = plan(net, { from: gare, to: esch, date, depart: 8 * 3600 });
  assert.equal(p.ok, true);
  const j = p.journeys[p.journeys.length - 1];
  assert.ok(j.durationS > 15 * 60 && j.durationS < 90 * 60, 'Luxembourg to Esch-sur-Alzette takes 15 to 90 minutes, got ' + Math.round(j.durationS / 60));
  assert.ok(j.legs.some((l) => l.type === 'ride'));
  const r = reach(net, { origin: gare, date, depart: 8 * 3600, budgetMin: 60 });
  assert.ok(r.stops.length > 300);
  /* the feed carries lines into France, Belgium and Germany: a stop reached within the hour lies outside the Grand Duchy's box */
  assert.ok(r.stops.some((s) => s.lat < 49.45 || s.lng < 5.74 || s.lng > 6.53 || s.lat > 50.19), 'the reach runs over a border');
});

test('both directions honour overtaking, dwell times, boarding permissions and the service-day boundary', () => {
  const b = tiny();
  b.patterns = [{ r: 0, s: [0,1,3], t: [
    row(1,[1430,1430,1440,1442,1465,1465]),
    row(1,[1435,1435,1444,1446,1455,1455]),
  ] }];
  const net = loadNetwork(b);
  const q = { from:A, to:D, date:'2026-11-23', maxWalkM:0, maxRides:1 };
  for (const minute of [1420,1433]) {
    const j = plan(net, { ...q, depart:minute*60 }).journeys[0];
    assert.equal(j.arrive,1455*60);
    assert.equal(j.legs[1].depart,1435*60);
  }
  const by = { ...q, arriveBy:true, date:'2026-11-24', depart:20*60 };
  const j = plan(net,by).journeys[0];
  assert.deepEqual([j.depart,j.arrive],[-5*60,15*60]);
  assert.deepEqual(j.legs[1].times,[-5*60,4*60,15*60]);
  assert.equal(plan(net,{...by, depart:14*60}).ok,false);
  assert.equal(plan(net,{...by, allowedRoutes:new Set([1])}).ok,false);
  b.patterns[0].f = [0,0,2];
  assert.equal(plan(loadNetwork(b),by).ok,false);
});

test('arrive by includes both endpoint walks and the transfer in the returned clock times', () => {
  const q = { from:{ ...A, lat:50.001 }, to:{ ...D, lat:50.001 }, date:'2026-11-23', arriveBy:true, depart:9*3600 };
  const j = plan(loadNetwork(tiny()),q).journeys[0];
  assert.equal(j.depart,8*3600-j.legs[0].sec);
  assert.equal(j.arrive,(8*60+45)*60+j.legs.at(-1).sec);
  assert.equal(j.durationS,j.arrive-j.depart);
  assert.deepEqual(j.legs.map(l=>l.type),['access','ride','transfer','ride','egress']);
});

test('routing filters provider alternatives before storing them and never retries a known constraint mismatch', async (t) => {
  const { routing } = await import('../js/routing.js');
  const previousWindow = globalThis.window;
  t.after(() => { if (previousWindow) globalThis.window=previousWindow; else delete globalThis.window; });
  const time='2026-11-30T09:00:00Z', early='2026-11-30T08:55:00Z', late='2026-11-30T09:01:00Z';
  const itinerary = (mode,endTime) => ({duration:1800,startTime:'2026-11-30T08:25:00Z',endTime,legs:[{mode,endTime}]});
  const candidates=[itinerary('BUS',early),itinerary('RAIL',late),itinerary('REGIONAL_RAIL',early)];
  let queries=[];
  const TT={covers:()=>true,transitousFallback:false,plan:async q=>{ queries.push(q); return {ok:true,itineraries:candidates,basis:'scheduled'}; }};
  globalThis.window={IntMapTransitTimetable:TT};
  const route=routing({lang:'en',canDraw:()=>false}).route;
  const options={mode:'transit',time,arriveBy:true,transitModes:['RAIL']};
  const local=await route(A,D,options);
  assert.equal(local.alternatives.length,1);
  assert.equal(local.legs[0].mode,'REGIONAL_RAIL');
  assert.equal(queries[0].arriveBy,true);
  assert.deepEqual(queries[0].transitModes,['RAIL']);
  TT.transitousFallback=true;
  TT.plan=async ()=>({ok:false,reason:'no-journey'});
  let requests=0;
  t.mock.method(globalThis,'fetch',async(url)=>{requests++; assert.match(url,/arriveBy=true/); return {ok:true,json:async()=>({itineraries:candidates.slice(0,2)})}; });
  const remote=await route(A,D,options);
  assert.equal(requests,1);
  assert.equal(remote.ok,false);
  assert.equal(remote.constraints.arriveBy,time);
  assert.deepEqual(remote.constraints.transitModes,['RAIL']);
  TT.transitousFallback=false;
  const bridge=await route({lng:139.7671,lat:35.6812},{lng:136.8816,lat:35.1706},options);
  assert.equal(bridge.ok,false);
  assert.equal(requests,1);
});

test('an earlier arrival at a platform on foot cannot displace a valid ride to the endpoint', () => {
  const b = tiny();
  const pad = (stopIndex) => {
    const [name,lat,lng] = b.stops[stopIndex];
    b.stops.push([name + ' far platform',lat+200,lng,-1]);
    return b.stops.length-1;
  };
  const farA=pad(0), farD=pad(3);
  const ride=(from,to,depart,arrive)=>({ r:0,s:[from,to],t:[row(7,[depart,depart,arrive,arrive])] });
  b.patterns = [ride(0,farD,480,500), ride(farA,3,510,530), ride(0,3,490,520)];
  const net = loadNetwork(b);
  for (const [arriveBy,depart] of [[false,470],[true,540]]) {
    const res=plan(net,{from:A,to:D,date:'2026-11-23',maxWalkM:0,maxRides:1,arriveBy,depart:depart*60});
    const legs=res.journeys[0].legs;
    assert.deepEqual(legs.map(l=>l.type),['access','ride','egress']);
    assert.equal(legs[1].depart,490*60);
    assert.equal(legs[1].arrive,520*60);
  }
});

test('the public routing API returns a Toyama airport bus before 09:00 with both walks within 500 m', async(t) => {
  const { routing } = await import('../js/routing.js');
  const previous=globalThis.window;
  globalThis.window={IntMapTransitTimetable:timetable};
  t.after(()=>{ if(previous) globalThis.window=previous; else delete globalThis.window; });
  const file='data/transit-jp-toyama-bus.json', bytes=fs.readFileSync(file);
  t.mock.method(globalThis,'fetch',async(url)=>{ assert.equal(url,file); return new Response(bytes); });
  // The bundled service window rolls. Use its first Monday in local timetable time.
  const monday=new Date(JSON.parse(bytes).window.start+'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate()+(8-monday.getUTCDay())%7);
  const deadline=monday.toISOString().slice(0,10)+'T09:00:00+09:00';
  const route=routing({lang:'jp',canDraw:()=>false}).route;
  const result=await route({lng:137.21293,lat:36.69976},{lng:137.18967,lat:36.64355},
    {mode:'transit',time:deadline,arriveBy:true,maxWalkM:500});
  assert.equal(result.ok,true,result.status);
  assert.equal(result.provider,'timetable');
  assert.ok(Date.parse(result.endTime)<=Date.parse(deadline));
  assert.ok(result.legs.some(l=>l.mode==='BUS'));
  for(const l of [result.legs[0],result.legs.at(-1)]) {
    assert.equal(l.mode,'WALK');
    assert.ok(Number.isFinite(l.distance) && l.distance<=500);
  }
});
