import assert from 'node:assert/strict';
import test from 'node:test';
import { GEO_IMPORT } from '../js/geo-import.js';
import { zip } from '../js/zip-store.js';
import webCaps from '../js/atlas-cap-web.js';
import mapCaps from '../js/atlas-cap-map.js';
import { webBrowseDoor } from '../js/web-browse.js';
import { loadGis } from '../supabase/functions/_shared/gis-loader.js';
import { importModule, langRegistry } from './helpers/import-module.mjs';
import * as overlayPlacement from '../js/popup-placement.js';

const tables = {
  'calendar_dates.txt': 'service_id,date,exception_type\nweekday,20261130,1\nweekday,20261201,1\nlate,20261201,1',
  'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\na,Fjord Transit,https://example.test,Europe/Oslo',
  'routes.txt': 'route_id,route_short_name,route_type\nR-08,North,2\nR-10,Island,2',
  'trips.txt': 'route_id,service_id,trip_id,direction_id,shape_id\nR-08,weekday,t1,0,s1\nR-08,weekday,t2,0,s1\nR-08,late,t3,1,s2\nR-10,weekday,t4,0,',
  'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nA,Wharf,62,5\nB,"Harbour, East",62.1,5.1\nC,Island,62.2,5.2',
  'stop_times.txt': 'trip_id,stop_id,stop_sequence,arrival_time,departure_time,shape_dist_traveled\nt1,C,3,09:20:00,09:20:00,4\nt1,A,1,09:00:00,09:00:00,0\nt1,B,2,09:10:00,09:11:00,2\nt2,A,1,12:00:00,12:00:00,0\nt2,B,2,12:10:00,12:10:00,2\nt2,C,3,12:20:00,12:20:00,4\nt3,C,1,16:00:00,16:00:00,0\nt3,B,2,16:10:00,16:10:00,2\nt3,A,3,16:20:00,16:20:00,4\nt4,A,1,08:00:00,08:00:00,\nt4,C,2,08:40:00,08:40:00,',
  'shapes.txt': 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence,shape_dist_traveled\ns1,62.2,5.2,5,4\ns1,62,5,1,0\ns1,62.04,5.16,2,1\ns1,62.1,5.1,3,2\ns1,62.16,5.23,4,3\ns2,62.2,5.2,1,0\ns2,62.1,5.1,3,2\ns2,62,5,5,4',
};

const fixture = (entries = tables) => new File([zip(Object.entries(entries).map(([name, csv]) => ({
  name: 'd/' + name, data: new TextEncoder().encode(csv + '\n'),
})))], 'publisher-download.zip');

test('a GTFS archive reads the trips, ordered stops and unique published shapes through the regular file door', async () => {
  const r = await GEO_IMPORT.readGeoFile(fixture());
  assert.equal(r.ok, true);
  assert.equal(r.format, 'gtfs');
  assert.equal(r.sourceCrs, 'EPSG:4326');
  assert.equal(r.fc.features.filter(f => f.geometry?.type === 'LineString').length, 2);
  assert.equal(r.fc.features.filter(f => f.properties.kind === 'trip' && !f.geometry).length, 4);
  const route = r.fc.features.find(f => f.properties.shapeId === 's1' && f.geometry);
  assert.deepEqual(route.geometry.coordinates, [[5,62],[5.16,62.04],[5.1,62.1],[5.23,62.16],[5.2,62.2]]);
  assert.deepEqual(route.properties.tripIds, ['t1','t2']);
  const trip = r.fc.features.find(f => f.properties.trip_id === 't1' && !f.geometry);
  assert.deepEqual(trip.properties.stopIds, ['A','B','C']);
  assert.equal(trip.properties.stopTimes[1].departure, '09:11:00');
});

test('an exact GTFS query applies date, route, direction and ordered stops before registering the geometry', async () => {
  const source = { url: 'https://example.test/feed.zip', sourceUrl: 'https://example.test/dataset', licence: 'https://creativecommons.org/licenses/by/4.0/', updated: '2026-11-29' };
  const r = await GEO_IMPORT.readGeoFile(fixture(), { source, select: { geometry: 'LineString',
    gtfs: { date: '2026-11-30', routeId: 'R-08', directionId: 0, stopIds: ['B','C'] } } });
  assert.equal(r.ok, true);
  assert.equal(r.stats.gtfs.matchedTrips, 2);
  assert.equal(r.stats.gtfs.shapedTrips, 2);
  assert.equal(r.fc.features.length, 1);
  const [line] = r.fc.features;
  assert.deepEqual(line.geometry.coordinates, [[5.1,62.1],[5.23,62.16],[5.2,62.2]]);
  assert.equal(line.properties.shapeBasis, 'published');
  assert.equal(line.properties.routeId, 'R-08');
  assert.equal(line.properties.directionId, '0');
  assert.deepEqual(line.properties.stopIds, ['B','C']);
  assert.equal(line.properties.sourceUrl, source.sourceUrl);
  assert.equal(line.properties.licence, source.licence);
  assert.equal(line.properties.updated, source.updated);
});

test('a selected trip without a shape never borrows another trip’s shape or a stop-to-stop chord', async () => {
  const file = fixture();
  const r = await GEO_IMPORT.readGeoFile(file, { select: { geometry: 'LineString', gtfs: { date: '2026-11-30', tripId: 't4' } } });
  assert.equal(r.ok, false);
  assert.equal(r.why, 'gtfs-shape-missing');
  assert.equal(r.detail.gtfs.matchedTrips, 1);
  assert.equal(r.detail.gtfs.missingShapeTrips, 1);
  const stops = await GEO_IMPORT.readGeoFile(file, { select: { geometry: 'Point', gtfs: { tripId: 't4' } } });
  assert.equal(stops.ok, true);
  assert.deepEqual(stops.fc.features.map(f => f.properties.stop_id), ['A','C']);
  const wrongDay = await GEO_IMPORT.readGeoFile(file, { select: { gtfs: { date: '2026-11-30', tripId: 't3' } } });
  assert.equal(wrongDay.why, 'gtfs-no-matching-trip');
  const backwards = await GEO_IMPORT.readGeoFile(file, { select: { gtfs: { routeId: 'R-08', directionId: '0', stopIds: ['C','A'] } } });
  assert.equal(backwards.why, 'gtfs-no-matching-trip');
});

test('generic file acquisition requires the requested feature identity, scalar properties and geometry together', async () => {
  const features = [
    { type:'Feature', id:'feed:08', properties:{ route_id:'R-08', route_type:2 }, geometry:{ type:'LineString', coordinates:[[5,62],[5.16,62.04],[5.2,62.2]] } },
    { type:'Feature', id:'extra', properties:{ route_id:'R-10', route_type:2 }, geometry:{ type:'LineString', coordinates:[[7,62],[8,62]] } },
    { type:'Feature', id:'station', properties:{ route_id:'R-08', route_type:2 }, geometry:{ type:'Point', coordinates:[5,62] } },
  ];
  const file = new File([JSON.stringify({ type:'FeatureCollection', features })], 'routes.json');
  const selected = await GEO_IMPORT.readGeoFile(file, { select:{ ids:['feed:08'], where:{route_id:'R-08', route_type:2}, geometry:'LineString' } });
  assert.equal(selected.ok, true);
  assert.deepEqual(selected.fc.features.map(f=>f.id), ['feed:08']);
  assert.equal(selected.stats.selection.mapped, 1);
  const missing = await GEO_IMPORT.readGeoFile(file, { select:{ ids:['extra'], where:{route_id:'R-08'}, geometry:'LineString' } });
  assert.equal(missing.ok, false);
  assert.equal(missing.why, 'no-matching-features');
  assert.equal(missing.detail.selection.sourceRows, 3);
  const tabular = new File(['code,value\nR-08,10\nR-11,30'], 'routes.csv');
  const table = await GEO_IMPORT.readGeoFile(tabular, { select:{ where:{code:'R-08'}, geometry:'LineString' } });
  assert.equal(table.ok, false);
  assert.equal(table.why, 'requested-geometry-missing');
  assert.equal(table.detail.selection.mapped, 0);
});


test('a publisher-declared restriction, an unstated licence and a service-date gap are different findings', async () => {
  const declared = fixture({ ...tables, 'licenses.txt': 'licensed_table_name,license_spdx_id\nshapes,CC-BY-NC-4.0' });
  const source = { url: 'https://example.test/feed.zip' };
  const select = { geometry: 'LineString', gtfs: { tripId: 't1' } };
  const blocked = await GEO_IMPORT.readGeoFile(declared, { select, source });
  assert.equal(blocked.why, 'gtfs-licence-restricted');
  assert.equal(blocked.detail.gtfs.shapeRights.commercialUse, false);
  const unverified = await GEO_IMPORT.readGeoFile(fixture(), { select, source });
  assert.equal(unverified.ok, true);
  assert.equal(unverified.stats.gtfs.shapeRights.commercialUse, null);
  const outside = await GEO_IMPORT.readGeoFile(fixture(), { select: { ...select, gtfs: { date: '2026-12-02' } } });
  assert.equal(outside.why, 'gtfs-service-date-outside');
  assert.deepEqual(outside.detail.gtfs.serviceWindow, { start: '2026-11-30', end: '2026-12-01', status: 'outside' });
});

test('Atlas can draw a failed selected import from the registered dataset, and can pick again from the held bytes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previous = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch };
  const uploads = new Map(), layers = new Map();
  let rejectLine = true, downloads = 0;
  const engine = {
    camera: { fitBounds() {} },
    events: { on() {}, once() {} },
    render: { claim() {} },
    ready: () => true,
    hasRenderer: () => true,
    layers: {
      addSource: (id, spec) => uploads.set(id, spec),
      hasSource: (id) => uploads.has(id),
      removeSource: (id) => uploads.delete(id),
      add: (spec) => {
        if (rejectLine && spec.type === 'line') return;
        layers.set(spec.id, spec);
      },
      has: (id) => layers.has(id),
      remove: (id) => layers.delete(id),
    },
  };
  const HOST = { lang: 'en', imToast() {}, DB: { auth: { getSession: async () => ({ data: { session: { access_token: 'mock' } } }) } } };
  const K = { HOST, R: (ok, html, extra) => ({ ok, html, ...extra }), L: (en) => en, esc: String, warn: String, note: String };
  const source = 'https://example.test/feed.zip';
  const b64 = Buffer.from(await fixture().arrayBuffer()).toString('base64');
  globalThis.window = { IntMapGeoEngine: engine, IntMapLazy: { need: loadGis }, SUPABASE_URL: 'https://relay.test' };
  globalThis.document = {
    createElement: () => ({ style: {}, addEventListener() {}, appendChild() {} }),
    body: { appendChild() {} }, getElementById: () => null, addEventListener() {},
  };
  globalThis.fetch = async () => {
    downloads++;
    return { status: 200, json: async () => ({ ok: true, file: {
      name: 'feed.zip', type: 'application/zip', url: source, b64, sha256: 'a'.repeat(64),
    } }) };
  };
  t.after(() => {
    webBrowseDoor(HOST).reset();
    Object.assign(globalThis, previous);
  });
  langRegistry();
  await import('../js/safe-html.js');
  window.IntMapSafe = globalThis.IntMapSafe;
  const { geojsonUpload } = await importModule('js/map-ui.js', { mocks: {
    'js/geo-engine.js': { ...overlayPlacement, IntMapGeoEngine: engine },
  } });
  geojsonUpload(HOST);

  const run = (caps, id, args) => caps.find((cap) => cap.row[0] === id).run(args, { source: 'atlas' }, K);
  const got = await run(webCaps, 'web.fetchFile', { url: source, select: { geometry: 'LineString', gtfs: { tripId: 't1' } } });
  assert.equal(got.ok, true);
  assert.equal(got.meta.status, 'partial');
  assert.equal(got.meta.code, 'geometry-not-drawn');
  assert.equal(got.exec.web.acquisition.download, 'completed');
  assert.equal(got.exec.web.acquisition.gtfs.shapedTrips, 1);
  assert.equal(uploads.size, 0, 'a source with only unrelated paint layers is removed');
  const dataset = got.exec.web.dataset.id;
  assert.equal(got.exec.web.acquisition.next.dataset, dataset);
  assert.equal(window.IntMapData.get(dataset).features()[0].id, 'shape:s1');
  rejectLine = false;
  const drawn = await run(mapCaps, 'map.drawDataset', { dataset });
  assert.equal(drawn.ok, true);
  assert.ok(layers.has(drawn.meta.gis.sid + '-line'));
  assert.equal(uploads.get(drawn.meta.gis.sid).data.features[0].properties.tripId, 't1');
  assert.equal(downloads, 1, 'painting the retained dataset does not download the ZIP again');

  const missing = await run(webCaps, 'web.fetchFile', { fileId: got.exec.web.file.id,
    select: { geometry: 'LineString', gtfs: { tripId: 't4' } } });
  assert.equal(missing.ok, false);
  assert.equal(missing.meta.code, 'gtfs-shape-missing');
  assert.equal(missing.exec.web.acquisition.download, 'reused');
  assert.equal(missing.exec.web.acquisition.detail.gtfs.matchedTrips, 1);
  assert.equal(downloads, 1, 'the newly scoped selection read the same source version');
  assert.equal(uploads.size, 1, 'an existing map cannot substitute for the missing geometry');
  t.mock.timers.runAll();
});
