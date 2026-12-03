
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zip } from './helpers/zip.mjs';
import { compileGtfs, packGtfsDetails, packGtfsShapes } from '../scripts/build-transit-timetables.mjs';
import { transitPackPath } from '../js/transit-gtfs-shapes.js';
import { loadNetwork, plan } from '../js/transit-raptor.js';
import timetable from '../js/transit-planner.js';

const DATE = '2026-11-20';
const stops = [1.00, 1.10, 1.20, 1.30].map((lng) => ({ lng, lat: 50 }));
const [a, b, c, d] = stops;
const clock = (minutes) => String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0') + ':00';
const q = { from: a, to: d, date: DATE, depart: 7 * 3600, maxWalkM: 0 };
const rows = (trips) => trips.flatMap(([id, indices, start, minutes, distances = []]) =>
  indices.map((s, i) => {
    const timed = minutes[i] != null;
    const time = timed ? clock(start + minutes[i]) : '';
    return [id, time, time, 'S' + s, (i + 1) * 10, distances[i] ?? '', timed ? 1 : 0];
  }));
const text = (header, records) => [header, ...records.map((r) => r.join(','))].join('\n') + '\n';

async function bundle(t, trips, shapes = [], places = stops) {
  const root = mkdtempSync(join(tmpdir(), 'intmap-atlas-route-fidelity-gtfs-'));
  const path = join(root, 'operator.zip');
  t.after(() => { rmSync(path, { force: true }); rmdirSync(root); });
  const resources = {
    'calendar_dates.txt': text('service_id,date,exception_type', [['day', '20261120', 1], ['next', '20261121', 1]]),
    'agency.txt': text('agency_id,agency_name,agency_timezone', [['OP', 'Fixture Rail', 'UTC']]),
    'routes.txt': text('route_id,route_short_name,route_long_name,route_type,agency_id', [['R-42', 'R42', '', 2, 'OP']]),
    'trips.txt': text('trip_id,route_id,service_id,direction_id,shape_id', trips.map(([id, , , , , shape, service]) => [id, 'R-42', service || 'day', 0, shape || ''])),
    'stops.txt': text('stop_id,stop_name,stop_lat,stop_lon', places.map(({ lng, lat }, i) => ['S' + i, 'Station ' + i, lat, lng])),
    'stop_times.txt': text('trip_id,arrival_time,departure_time,stop_id,stop_sequence,shape_dist_traveled,timepoint', rows(trips)),
    'shapes.txt': text('shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence,shape_dist_traveled', shapes),
  };
  writeFileSync(path, zip(Object.entries(resources).map(([name, csv]) => ['bundle/' + name, Buffer.from(csv)])));
  const compiled = await compileGtfs(path, DATE);
  return { ...compiled, v: 1, id: 'fixture', window: { start: compiled.windowStart, days: compiled.days } };
}

test('an optional untimed stop keeps the timed through journey and has no invented departure', async (t) => {
  const compiled = await bundle(t, [['through', [0, 1, 2], 600, [0, null, 10]]]);
  assert.equal(compiled.stats.tripsKept, 1);
  assert.deepEqual(compiled.patterns[0].u, [[0, 'S1', 'Station 1', [b.lng, b.lat]]]);
  const net = loadNetwork(compiled);
  const route = plan(net, { ...q, from: a, to: c });
  const ride = route.journeys[0].legs.find(l => l.type === 'ride');
  assert.equal(ride.depart, 10 * 3600);
  assert.equal(ride.arrive, 10 * 3600 + 600);
  assert.equal(plan(net, { ...q, from: b, to: c }).ok, false);
});

test('a required transit waypoint changes the search and a through trip can satisfy it without reboarding', async (t) => {
  const net = loadNetwork(await bundle(t, [
    ['express', [0, 3], 480, [0, 14]],
    ['local', [0, 1, 2, 3], 490, [0, 10, 20, 30]],
  ]));
  const best = (query) => plan(net, query).journeys.at(-1)?.legs.filter((l) => l.type === 'ride').map((l) => l.stops.map((s) => net.b.stops[s][0]));
  assert.deepEqual(best(q), [['Station 0', 'Station 3']]);
  assert.deepEqual(best({ ...q, via: [b, c] }), [['Station 0', 'Station 1', 'Station 2', 'Station 3']]);
  assert.deepEqual(best({ ...q, via: [b, c], arriveBy: true, depart: 9 * 3600 }), [['Station 0', 'Station 1', 'Station 2', 'Station 3']]);
  assert.equal(plan(net, { ...q, via: [c, b] }).ok, false);
  assert.equal(plan(net, { ...q, via: [{ lng: 1.6, lat: 50 }] }).reason, 'no-stop-near-waypoint');
});

test('the compiler shares each published shape and keeps similarly timed services attached to their own evidence', async (t) => {
  const s = 'published-shape';
  const compiled = await bundle(t, [
    ['shape-day', [0, 1, 2, 3], 480, [0, 10, 20, 30], [0, 10, 20, 30], s],
    ['shape-next', [0, 1, 2, 3], 480, [0, 10, 20, 30], [0, 10, 20, 30], s, 'next'],
    ['before-shape', [0, 1, 2, 3], 450, [0, 10, 20, 30]],
    ['no-shape', [0, 1, 2, 3], 540, [0, 10, 20, 30]],
  ], [
    [s, 50, 1.2, 50, 20], [s, 50, 1, 10, 0],
    [s, 50.01, 1.15, 40, 15], [s, 50, 1.3, 60, 30], [s, 50, 1.1, 30, 10],
    ['unused', 50, 1.1, 20, 0], ['unused', 50, 1.2, 40, 10],
  ]);
  assert.deepEqual(Object.keys(compiled.shapes), [s]);
  assert.deepEqual(compiled.shapes[s], [[1, 50], [1.1, 50], [1.15, 50.01], [1.2, 50], [1.3, 50]]);
  assert.equal(compiled.stats.timetableRows, 3);
  assert.deepEqual(compiled.routeIds, ['R-42']);
  const shifted = ([lng, lat]) => [lng + 5, lat - 0.5];
  const project = ({ lng, lat }) => ({ lng:lng + 5, lat:lat - 0.5 });
  const feed = {
    ...compiled, tz:'UTC', sourceUpdated:'2026-11-19T12:00:00.000Z',
    stops:compiled.stops.map(([name, lat, lng, group]) => [name, lat - 50000, lng + 500000, group]),
    shapes:{ [s]:compiled.shapes[s].map(shifted) },
  };
  let catalogueReads = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === 'data/transit-lu.json') return Response.json(feed);
    assert.equal(url, 'data/transit-feed-catalogue.json');
    catalogueReads++;
    return Response.json({ feeds: [
      ['partial', 'LU', 'Short Line', 'Start only', null, null, 'none', 'https://example.test/only-start.zip', [6.09,49.49,6.11,49.51]],
      ['both', 'LU', 'Line Between', 'Station towns', 'https://creativecommons.org/licenses/by/4.0/', 'CC-BY-4.0', 'usable-lead', 'https://example.test/line.zip', [6.09,49.49,6.31,49.51]],
    ] });
  });
  const query = { from:project(b), to:project(c), maxWalkM:0, time:DATE + 'T07:00:00Z' };
  const ride = (p) => p.itineraries[0].legs.find((leg) => leg.mode === 'RAIL');
  assert.equal(ride(await timetable.plan(query)).shapeBasis, 'stop_sequence', 'ordinary route prefers the earlier service');
  assert.equal(catalogueReads, 0);
  const full = await timetable.plan({ ...query, from:project(a), to:project(d), geometry:'published' });
  assert.deepEqual(ride(full).coords, feed.shapes[s]);
  assert.deepEqual(ride(full).stopTimes.map((stop) => stop.stopId), ['S0','S1','S2','S3']);
  const selected = ride(await timetable.plan({ ...query, geometry:'published' }));
  assert.equal(selected.shapeBasis, 'published');
  assert.equal(selected.shapeId, s);
  assert.equal(selected.routeId, 'R-42');
  assert.equal(selected.directionId, 0);
  assert.equal(selected.tripId, 'shape-day');
  assert.equal(selected.geometrySource.updated, feed.sourceUpdated);
  assert.ok(selected.geometrySource.url && selected.geometrySource.licence);
  assert.deepEqual(selected.coords, feed.shapes[s].slice(1, 4), 'interior boarding and alighting keep only their span');
  const next = ride(await timetable.plan({ ...query, geometry:'published', arriveBy:true, time:'2026-11-21T08:30:00Z' }));
  assert.equal(next.tripId, 'shape-next', 'same scheduled times on another date retain the correct trip identity');
  assert.deepEqual(next.coords, selected.coords);
  const fallback = await timetable.plan({ ...query, geometry:'published', time:DATE + 'T08:45:00Z' });
  assert.equal(ride(fallback).shapeBasis, 'stop_sequence');
  assert.equal(ride(fallback).shapeStatus, 'not-provided');
  assert.deepEqual(fallback.known.candidates.map((lead) => lead.url), ['https://example.test/line.zip']);
  assert.equal(catalogueReads, 1);

  const window = await timetable.plan({ ...query, time:'2026-11-22T07:00:00Z' });
  assert.equal(window.reason, 'date-outside-window');
  assert.deepEqual(window.attempts[0].window, { start:DATE, end:'2026-11-21' });
  const noBuilt = await timetable.plan({ ...query, via:[{ lng:6.15, lat:51 }] });
  assert.equal(noBuilt.reason, 'no-open-timetable');
  assert.deepEqual(noBuilt.coverage.points.map((p) => p.shipped), [['lu'], [], ['lu']]);
  assert.deepEqual(noBuilt.known.candidates, []);
});

test('failure to read a candidate bundle carries the fetching status with the examined feed', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'data/transit-fr-toulouse.json');
    return new Response('unavailable', { status:503 });
  });
  const result = await timetable.plan({ from:{ lng:1.30, lat:43.6 }, to:{ lng:1.50, lat:43.6 }, time:DATE + 'T08:00:00Z' });
  assert.equal(result.reason, 'bundle-unavailable');
  assert.deepEqual(result.attempts, [{ feed:'fr-toulouse', reason:'bundle-unavailable', failure:'http', status:503 }]);
  assert.deepEqual(result.coverage.shipped, ['fr-toulouse']);
});

test('a shared shape keeps the repeated stop across a loop and never joins a corrupt vertex', async (t) => {
  const looping = 'out-and-back', broken = 'corrupt', wrongWay = 'wrong-way';
  const original = [[1,50],[1.1,50],[1.25,50.02],[1.2,50],[1.1,50],[1.3,50]];
  const shapeRows = (id, coords) => coords.map(([lng,lat], i) => [id, lat, lng, i * 10]);
  const compiled = await bundle(t, [
    ['looping', [0, 1, 2, 1, 3], 480, [0, 10, 20, 30, 45], [], looping],
    ['broken', [0, 1, 3], 490, [0, 10, 30], [], broken],
    ['wrong', [0, 1, 3], 500, [0, 10, 30], [], wrongWay],
  ], [
    ...shapeRows(looping, original),
    ...shapeRows(broken, [[1,50],[1.1,91],[1.3,50]]),
    ...shapeRows(wrongWay, [[1.3,50],[1.1,50],[1,50]]),
  ]);
  assert.deepEqual(compiled.patterns.find((p) => p.g === looping).a, [0, 1, 3, 4, 5]);
  assert.equal(Object.hasOwn(compiled.shapes, broken), false);
  assert.equal(compiled.patterns.find((p) => p.g === wrongWay).a, undefined);
  const result = plan(loadNetwork(compiled), { ...q, via:[b, c, b], publishedOnly:true });
  assert.equal(result.ok, true);
  assert.equal(result.journeys[0].legs.filter((l) => l.type === 'ride').length, 1);
});


test('an unrelated stop nearby cannot silently satisfy the requested waypoint', async (t) => {
  const compiled = await bundle(t, [
    ['faster-passes-other-stop', [0, 2, 3], 480, [0, 10, 20]],
    ['stops-at-waypoint', [0, 1, 3], 490, [0, 15, 30]],
  ], [], [a, b, { lng:b.lng + 0.001, lat:b.lat }, d]);
  const net = loadNetwork(compiled);
  const selected = plan(net, { ...q, via:[b], maxWalkM:1200 }).journeys[0].legs.find((leg) => leg.type === 'ride');
  assert.deepEqual(selected.stops.map((s) => compiled.stopIds[s]), ['S0','S1','S3']);
});

test('route shape packs load lazily, share an in-flight request and retain the exact source coordinates', async (t) => {
  const id = 'fr-toulouse', shapeId = 'a-planned-shape';
  const compiled = await bundle(t, [['vehicle', [0, 1, 2, 3], 480, [0, 10, 20, 30], [], shapeId]], [
    [shapeId,50,1,1], [shapeId,50,1.1,2], [shapeId,50.01,1.15,3], [shapeId,50,1.2,4], [shapeId,50,1.3,5],
  ]);
  const { shapes:_, ...schedule } = compiled;
  const details = packGtfsDetails(id, compiled);
  const point = ({ lng,lat }) => ({ lng:lng+0.2, lat:lat-6.4 });
  const coordinates = compiled.shapes[shapeId].map(([lng,lat]) => [lng+0.2, lat-6.4]);
  const { reference, packs } = packGtfsShapes(id, {
    [shapeId]:coordinates,
    unused:Array.from({ length:20 }, (_,i) => [i/4, i/2]),
  }, 66);
  assert.ok(reference.index[shapeId].length > 1, 'an oversized individual shape can span ordered packs');
  const payload = {
    ...schedule, id, tz:'UTC', shapesRef:reference, detailsRef:details.reference,
    patterns:schedule.patterns.map(({ a, i, ...p }) => a ? { ...p, a:true } : p),
    stops:schedule.stops.map(([name,lat,lng,group]) => [name,lat-640000,lng+20000,group]),
  };
  const readings = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    const resource = String(url);
    readings.push(resource);
    if (resource === 'data/transit-' + id + '.json') return Response.json(payload);
    if (resource === transitPackPath(id, details.reference.version, 0, 'details')) return new Response(details.packs[0]);
    const part = reference.index[shapeId].find((part) => resource === transitPackPath(id, reference.version, part));
    assert.notEqual(part, undefined, 'the route must only read packs used by its shape');
    return new Response(packs[part], { headers:{ 'content-type':'application/gzip' } });
  });
  const request = { from:point(a), to:point(d), maxWalkM:10, time:DATE + 'T07:00:00Z' };
  const ride = (p) => p.itineraries[0].legs.find((l) => l.mode === 'RAIL');
  const scheduleOnly = await timetable.plan({ ...request, includeGeometry:false });
  assert.equal(ride(scheduleOnly).shapeStatus, 'not-requested');
  assert.equal(ride(scheduleOnly).tripId, undefined, 'timetable-only reads avoid the provenance pack');
  assert.equal((await timetable.reach({ origin:point(a), minutes:[90], time:request.time, maxWalkM:10 })).ok, true);
  assert.deepEqual(readings, ['data/transit-' + id + '.json']);
  const paired = await Promise.all([timetable.plan(request), timetable.plan({ ...request, geometry:'published' })]);
  for (const result of paired) {
    assert.equal(ride(result).shapeBasis, 'published');
    assert.deepEqual(ride(result).coords, coordinates);
    assert.equal(ride(result).tripId, 'vehicle');
  }
  const expected = reference.index[shapeId].map((part) => transitPackPath(id, reference.version, part));
  assert.deepEqual(readings.slice(1).sort(), [...expected, transitPackPath(id, details.reference.version, 0, 'details')].sort());
});

test('a stale shape pack cannot certify a scheduled trip against another published version', async (t) => {
  const id = 'fr-montpellier', shapeId = 'published-but-stale';
  const compiled = await bundle(t, [['vehicle', [0, 3], 480, [0, 20], [], shapeId]], [
    [shapeId,50,1,1], [shapeId,50.03,1.15,2], [shapeId,50,1.3,3],
  ]);
  const { shapes:_, ...schedule } = compiled;
  const moved = ([lng,lat]) => [lng+2.72,lat-6.4];
  const { reference } = packGtfsShapes(id, { [shapeId]:compiled.shapes[shapeId].map(moved) });
  const old = packGtfsShapes(id, { [shapeId]:[[3.72,43.6],[3.79,43.61],[4.02,43.6]] });
  assert.notEqual(reference.version, old.reference.version);
  const payload = {
    ...schedule, id, tz:'UTC', shapesRef:reference,
    stops:schedule.stops.map(([name,lat,lng,group]) => [name,lat-640000,lng+272000,group]),
  };
  let packReads = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === 'data/transit-' + id + '.json') return Response.json(payload);
    if (url === 'data/transit-feed-catalogue.json') return Response.json({ feeds:[] });
    assert.equal(url, transitPackPath(id, reference.version, 0));
    packReads++;
    return new Response(old.packs[0]);
  });
  const result = await timetable.plan({ from:{ lng:3.72,lat:43.6 }, to:{ lng:4.02,lat:43.6 }, maxWalkM:10, time:DATE + 'T07:00:00Z', geometry:'published' });
  assert.equal(result.ok, true);
  const ride = result.itineraries[0].legs.find((l) => l.mode === 'RAIL');
  assert.equal(ride.shapeBasis, 'stop_sequence');
  assert.equal(ride.shapeStatus, 'unavailable');
  assert.equal(packReads, 1);
  assert.deepEqual(ride.coords, [[3.72,43.6],[4.02,43.6]]);
});
