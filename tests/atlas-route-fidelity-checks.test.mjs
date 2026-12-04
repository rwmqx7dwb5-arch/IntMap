import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import { makeAtlasCapabilities } from '../js/atlas-capabilities.js';
import routingCapabilities from '../js/atlas-cap-routing.js';
import { IntMapGeoEngine } from '../js/geo-engine.js';
import { routing } from '../js/routing.js';

/* The renderer adapter reads back what its source accepted. Clone the write to keep the
   data on the map independent of the geometry retained by the router. */
function fakeMap() {
  const sources = new Map(), layers = new Map(), canvas = { style: {} };
  return {
    style: { _loaded: true }, isStyleLoaded: () => true,
    addSource(id, { data }) {
      sources.set(id, { _data: structuredClone(data), setData(value) { this._data = structuredClone(value); } });
    },
    getSource: (id) => sources.get(id),
    addLayer(layer) { layers.set(layer.id, layer); },
    getLayer: (id) => layers.get(id),
    getLayoutProperty: (id, key) => layers.get(id)?.layout?.[key],
    setLayoutProperty(id, key, value) { (layers.get(id).layout ||= {})[key] = value; },
    on() {}, off() {}, once() {}, fitBounds() {}, getCanvas: () => canvas,
  };
}

const places = {
  Amberbay: [-3.5, 48], Baremoor: [-2.7, 48.1], Cinderbank: [-1.9, 48.2], Dovecape: [-1.2, 48.3],
  Emberport: [25.1, 62], Flintdale: [26.8, 62.4],
};
const geocode = async (name) => {
  const p = places[name];
  return p ? { name, lng: p[0], lat: p[1] } : null;
};
const source = { url: 'https://example.org/route-archive', licence: 'CC BY 4.0', updated: '2026-11-20' };
const startTime = '2026-11-23T10:00:00Z', endTime = '2026-11-23T12:00:00Z';
function ride(from, to, shapeBasis, middle) {
  const station = (name) => ({ name, lon: places[name][0], lat: places[name][1] });
  const coordinates = middle ? [places[from], middle, places[to]] : [places[from], places[to]];
  return {
    mode: 'RAIL', from: station(from), to: station(to), duration: 600, shapeBasis,
    coords: shapeBasis === 'missing' ? undefined : coordinates,
    shapeId: shapeBasis === 'published' ? 'shape-' + from : undefined,
    routeId: 'amber-service', directionId: '0', tripId: 'weekday-express', geometrySource: source,
    startTime, endTime, stopTimes: [{ name: from, at: startTime }, { name: to, at: endTime }],
  };
}
const itinerary = (...legs) => ({ ok: true, itineraries: [{ legs, startTime, endTime, duration: 7200 }], basis: 'scheduled' });

const host = { lang: 'en', canDraw: () => true };
const globals = ['window', 'document', '__imap', 'IntMapRouting', 'IntMapRouteCards', 'IntMapRouteExport', 'IntMapTransitTimetable'];
const saved = Object.fromEntries(globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
const caps = makeAtlasCapabilities({});
const routeCap = caps.resolve('routing.route');
const declaration = (id) => routingCapabilities.find((entry) => entry.row[0] === id);
const kernel = () => ({
  HOST: host, geocode, GE: () => IntMapGeoEngine,
  R: (ok, html, extra) => ({ ok, html, ...extra }), L: (en) => en, esc: String, note: String, warn: String,
});

before(async () => {
  globalThis.window = globalThis;
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }), addEventListener() {} };
  await import('../js/routing-cards.js');
  await import('../js/routing-export.js');
});
beforeEach(() => {
  globalThis.__imap = fakeMap();
  globalThis.IntMapRouting = routing(host);
  globalThis.IntMapTransitTimetable = { covers: () => true, transitousFallback: false };
});
after(() => {
  for (const key of globals) {
    if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
    else delete globalThis[key];
  }
});

const request = { from: 'Amberbay', to: 'Dovecape', mode: 'transit' };
async function execute(args, inspect) {
  const before = routeCap.observe();
  const raw = await declaration('routing.route').run(args, {}, kernel());
  inspect?.(raw);
  return { raw, verdict: routeCap.verify({}, args, before, routeCap.observe(), raw) };
}
const routeSource = () => IntMapGeoEngine.layers.sourceData(globalThis.IntMapRouting._src);
const routeLines = () => routeSource().features.filter((f) => f.geometry.type === 'LineString');

test('a route result identifies the applied avoidance geometry', async () => {
  const sent = [];
  globalThis.IntMapRouting.route = async (_from, _to, opts) => {
    sent.push(opts.avoidAreas);
    return { ok: true, duration: 400, distance: 2000, steps: [] };
  };
  const ring = [[-3, 48], [-2.5, 48], [-2.5, 48.5], [-3, 48.5], [-3, 48]];
  const shifted = ring.map(([lon, lat]) => [lon + 0.2, lat]);
  const rotated = [ring[1], ring[2], ring[3], ring[0], ring[1]];
  const act = declaration('routing.route');
  const run = (avoidArea) => act.run({ ...request, mode: 'driving', avoidArea }, {}, kernel());
  const a = await run(ring), b = await run(shifted), c = await run(rotated);
  assert.deepEqual(sent, [[ring], [shifted], [rotated]]);
  assert.ok(a.ok && b.ok && c.ok);
  assert.notEqual(a.meta.resultKey, b.meta.resultKey);
  assert.equal(a.meta.resultKey, c.meta.resultKey);
});

test('a missing middle ride stays a gap on the map, in route facts and in both file formats', async () => {
  const a = ride('Amberbay', 'Baremoor', 'published', [-3.1, 48.26]);
  const b = ride('Baremoor', 'Cinderbank', 'missing');
  const c = ride('Cinderbank', 'Dovecape', 'published', [-1.7, 48.42]);
  globalThis.IntMapTransitTimetable.plan = async () => itinerary(a, b, c);
  const { raw } = await execute(request);
  assert.equal(raw.ok, true);
  assert.equal(raw.exec.route.shapeGap, true);
  assert.deepEqual(raw.exec.route.alternatives[0].legs.map((l) => l.shapeBasis), ['published', 'missing', 'published']);
  assert.deepEqual(routeLines().map((f) => f.properties.legIndex), [0, 2]);
  assert.deepEqual(routeLines().map((f) => f.geometry.coordinates), [a.coords, c.coords]);
  assert.equal(routeLines()[0].properties.sourceUrl, source.url);

  const rt = globalThis.IntMapRouting;
  const exported = JSON.parse(rt._routeExport('geojson')).features[0];
  assert.deepEqual(exported.geometry, { type: 'MultiLineString', coordinates: [a.coords, c.coords] });
  assert.equal(exported.properties.shape_gap, true);
  assert.deepEqual(exported.properties.segment_legs, [0, 2]);
  assert.deepEqual(exported.properties.legs[0].geometry_source, source);
  const gpx = rt._routeExport('gpx');
  const segments = [...gpx.matchAll(/<trkseg>(.*?)<\/trkseg>/g)].map((m) =>
    [...m[1].matchAll(/<trkpt lat="([^"]+)" lon="([^"]+)"\/>/g)].map((p) => [+p[2], +p[1]]));
  assert.deepEqual(segments, [a.coords, c.coords]);

  for (const format of ['geojson', 'gpx']) {
    const { meta } = await declaration('routing.export').run({ format }, {}, kernel());
    assert.equal(meta.file.verified, true);
    assert.equal(meta.file.segments, 2);
    assert.equal(meta.file.points, 6);
    assert.equal(meta.file.routeRevision, raw.meta.routeDrawing.revision);
  }

  const write = rt._routeExport;
  rt._routeExport = () => gpx.replace('</trkseg><trkseg>', '');
  try {
    const badFile = await declaration('routing.export').run({ format: 'gpx' }, {}, kernel());
    assert.equal(badFile.ok, false, 'the same point count in a single joined segment must be rejected');
    assert.equal(badFile.meta.code, 'geometry_readback_failed');
  } finally {
    rt._routeExport = write;
  }
});

test('an uncovered request retains its failure and target while a previous route stays on the map', async () => {
  const tt = globalThis.IntMapTransitTimetable;
  tt.plan = async () => itinerary(ride('Amberbay', 'Dovecape', 'published', [-2, 48.4]));
  const first = await execute(request);
  assert.equal(first.verdict.status, 'completed');
  const onMap = structuredClone(routeLines());

  tt.covers = () => false;
  const known = { basis: 'stop-bounding-box', candidates: [], total: 0 };
  tt.plan = async () => ({ ok: false, reason: 'no-open-timetable', known });
  const second = await execute({ ...request, from: 'Emberport', to: 'Flintdale' });
  assert.equal(second.raw.ok, false);
  assert.equal(second.raw.meta.routeTarget.to.name, 'Flintdale');
  assert.deepEqual(second.raw.meta.routeDiagnostics.known, known);
  assert.equal(second.raw.exec.routeRequest.to.name, 'Flintdale');
  assert.deepEqual(second.raw.exec.routeDiagnostics.known, known);
  assert.equal(second.raw.exec.next.capability, 'web.fetchFile');
  assert.equal(second.raw.exec.next.reason, 'no_open_timetable');
  assert.deepEqual(second.raw.exec.next.args, { draw: false, select: {
    geometry: 'LineString', gtfs: { stops: ['Emberport', 'Flintdale'] },
  } });
  assert.equal(second.raw.exec.next.dateBasis, 'service-day-unspecified');
  assert.deepEqual([second.verdict.status, second.verdict.code], ['failed', 'no_open_timetable']);
  assert.deepEqual(routeLines(), onMap, 'the valid old drawing may remain, but is not this request’s result');
});

test('the published-schedule handoff carries ordered waypoints and an explicit service date', async () => {
  const candidate = { provider: 'North Shore Transit', url: 'https://example.org/official-zip', verdict: 'usable-lead' };
  const coverage = { basis: 'stop-bounding-box', shipped: [] };
  globalThis.IntMapTransitTimetable.plan = async () => ({ ok:false, reason:'no-open-timetable', coverage, known: {
    basis: 'stop-bounding-box', total: 1, candidates: [candidate],
  } });
  const routed = await execute({ ...request, geometry: 'published', via: ['Cinderbank', 'Baremoor'], time: '2026-11-30' });
  const handoff = routed.raw.exec.next;
  assert.deepEqual(handoff.args.select.gtfs, { date: '2026-11-30', stops: ['Amberbay', 'Cinderbank', 'Baremoor', 'Dovecape'] });
  assert.deepEqual(handoff.target.stops.map(({ name }) => name), handoff.args.select.gtfs.stops);
  assert.equal(handoff.dateBasis, 'requested-service-day');
  assert.deepEqual(routed.raw.exec.routeDiagnostics.known.candidates, [candidate]);
  assert.equal(Object.hasOwn(handoff.args, 'url'), false, 'a coverage lead is not a verified feed selection');
  const timestamp = '2026-11-30T00:05:00+09:00';
  const instant = await execute({ ...request, geometry: 'published', time: timestamp });
  assert.equal(instant.raw.exec.next.dateBasis, 'resolve-in-publisher-time-zone');
  assert.equal(instant.raw.exec.next.target.time, timestamp);
  assert.equal(Object.hasOwn(instant.raw.exec.next.args.select.gtfs, 'date'), false);
});

test('selecting another alternative exports its own geometry and ride evidence', async () => {
  const first = ride('Amberbay', 'Dovecape', 'published', [-2, 48.65]);
  const second = ride('Amberbay', 'Baremoor', 'published', [-3.1, 48.26]);
  const gap = ride('Baremoor', 'Dovecape', 'missing');
  globalThis.IntMapTransitTimetable.plan = async () => ({
    ok: true,
    itineraries: [
      { ...itinerary(first).itineraries[0], duration: 800 },
      { ...itinerary(second, gap).itineraries[0], duration: 900 },
    ],
  });
  const { raw } = await execute(request);
  const rt = globalThis.IntMapRouting;
  const drawn = raw.meta.routeDrawing;
  assert.equal(rt.selectAlt(1, drawn.routeSetId), true);
  const file = JSON.parse(rt._routeExport('geojson')).features[0];
  assert.notEqual(file.properties.route_revision, drawn.revision);
  assert.equal(file.properties.route_id, drawn.routeSetId);
  assert.equal(file.properties.shape_gap, true);
  assert.deepEqual(file.properties.legs.map((l) => [l.to, l.shape_basis]), [['Baremoor', 'published'], ['Dovecape', 'missing']]);
  assert.deepEqual(file.geometry.coordinates, second.coords);
});

test('geometry or revision replaced in the renderer cannot confirm this operation', async () => {
  globalThis.IntMapTransitTimetable.plan = async () => itinerary(ride('Amberbay', 'Dovecape', 'published', [-2, 48.4]));
  for (const change of [
    (f) => { f.geometry.coordinates[1][1] += 0.1; },
    (f) => { f.properties.routeRevision += ':older'; },
  ]) {
    const result = await execute(request, () => {
      const changed = structuredClone(routeSource());
      change(changed.features.find((f) => f.geometry.type === 'LineString'));
      globalThis.__imap.getSource(globalThis.IntMapRouting._src).setData(changed);
    });
    assert.equal(result.raw.ok, true);
    assert.deepEqual([result.verdict.status, result.verdict.code], ['partial', 'not_rendered']);
  }
});

test('required waypoints must all resolve and reach the timetable in request order', async () => {
  const queries = [];
  globalThis.IntMapTransitTimetable.plan = async (q) => {
    queries.push(q);
    return itinerary(ride('Amberbay', 'Dovecape', 'published', [-2, 48.4]));
  };
  const missing = await execute({ ...request, via: ['Baremoor', 'Unlisted junction', 'Cinderbank'] });
  assert.deepEqual(missing.raw.meta.unresolved, ['Unlisted junction']);
  assert.deepEqual([missing.verdict.status, missing.verdict.code], ['failed', 'unresolved_waypoint']);
  assert.equal(queries.length, 0);

  const found = await execute({ ...request, via: ['Baremoor', 'Cinderbank'] });
  assert.equal(found.raw.ok, true);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].via, await Promise.all(['Baremoor', 'Cinderbank'].map(geocode)));
});

test('a stop sequence satisfies an itinerary request, while published geometry requires published ride lines', async () => {
  const queries = [];
  const schematic = ride('Amberbay', 'Dovecape', 'stop_sequence', [-2, 48.4]);
  globalThis.IntMapTransitTimetable.plan = async (q) => { queries.push(q); return itinerary(schematic); };

  const itineraryResult = await execute({ ...request, geometry: 'itinerary' });
  assert.equal(itineraryResult.verdict.status, 'completed');
  const exactResult = await execute({ ...request, geometry: 'published' });
  assert.deepEqual([exactResult.verdict.status, exactResult.verdict.code], ['partial', 'published_geometry_missing']);
  assert.equal(exactResult.raw.exec.route.publishedAlignment, false);
  assert.equal(exactResult.raw.exec.next.reason, 'published_geometry_missing');
  assert.deepEqual(exactResult.raw.exec.next.gaps.map(({ from, to, shapeStatus }) => [from, to, shapeStatus]),
    [['Amberbay', 'Dovecape', 'stop_sequence']]);
  assert.equal(routeLines()[0].properties.shapeBasis, 'stop_sequence');
  assert.deepEqual(queries.map((q) => q.geometry), ['itinerary', 'published']);

  globalThis.IntMapTransitTimetable.plan = async () => itinerary(ride('Amberbay', 'Dovecape', 'published', [-2, 48.65]));
  const published = await execute({ ...request, geometry: 'published' });
  assert.equal(published.verdict.status, 'completed');
  assert.equal(published.raw.exec.route.publishedAlignment, true);
  assert.equal(published.raw.exec.next, undefined);
  assert.equal(routeLines()[0].properties.tripId, 'weekday-express');
});
