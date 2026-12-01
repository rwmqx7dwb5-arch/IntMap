import assert from 'node:assert/strict';
import test from 'node:test';
import routingCaps from '../js/atlas-cap-routing.js';
import { makeAtlasCapabilities } from '../js/atlas-capabilities.js';
import { makeAtlasCatalogText } from '../js/atlas-catalog-text.js';
import { makeAtlasSchemas } from '../js/atlas-schemas.js';
import { makeAtlasGeoLedger } from '../js/atlas-geo-ledger.js';
import { GEO_IMPORT } from '../js/geo-import.js';
import { zip } from '../js/zip-store.js';

const dates = ['2027-01-08', '2027-01-09'];
const endpoint = (lng) => ({ lng, lat:47 });
const archiveUrl = 'https://coast.example/schedules/weekday.zip';
const otherUrl = 'https://other.example/timetable.zip';
const stopId = 'station-4';
const lead = (id, downloadUrl) => ({ id, published:{ downloadUrl, available:true, licence:{ commercial:true, spdx:'CC-BY-4.0' } } });
const known = { candidates:[lead('coast', archiveUrl),lead('other', otherUrl)] };
const capabilities = makeAtlasCapabilities({});
capabilities.bindRuntime({ docs:makeAtlasCatalogText({}, {}), schemas:makeAtlasSchemas() });
const directions = routingCaps.find((entry) => entry.row[0] === 'routing.route');

function fixture(t, geocode = async () => null) {
  const attempts = [];
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network access'); });
  const savedWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => savedWindow ? Object.defineProperty(globalThis, 'window', savedWindow) : delete globalThis.window);
  globalThis.window = { IntMapRouting:{ route:async (...args) => {
    attempts.push(args);
    return { ok:false, status:'no_open_timetable', diagnostics:{ known } };
  } } };
  const kernel = { HOST:{ lang:'jp', canDraw:() => true }, geocode, GLEDGER:makeAtlasGeoLedger(),
    GE:() => ({ hasRenderer:() => false }), L:(en, jp) => jp || en, esc:String, warn:String, note:String,
    R:(ok, html, extra) => ({ ok, html, ...extra }) };
  return { attempts, kernel, run:(args) => directions.run({ ...args, mode:'transit', geometry:'published' }, {}, kernel) };
}

function schedule(originId = stopId) {
  const files = {
    'agency.txt': 'agency_name,agency_timezone\nCoast Rail,Europe/Paris',
    'routes.txt': 'route_id,route_type\ncoast,2',
    'trips.txt': 'trip_id,route_id,service_id,shape_id\ntrip,coast,weekday,alignment',
    'calendar_dates.txt': 'service_id,date,exception_type\nweekday,20270108,1',
    'stops.txt': 'stop_id,stop_name,stop_lon,stop_lat\n' + originId + ',Saint-Marine,2,47\nplatform,East Dock,2.1,47'
      + (originId === stopId ? '' : '\n' + stopId + ',Unrelated Place,3,48'),
    'stop_times.txt': 'trip_id,stop_id,stop_sequence\ntrip,' + originId + ',1\ntrip,platform,2',
    'shapes.txt': 'shape_id,shape_pt_lon,shape_pt_lat,shape_pt_sequence\nalignment,2,47,1\nalignment,2.04,47.001,2\nalignment,2.1,47,3',
  };
  const members = Object.entries(files).map(([name, value]) => ({ name, data:new TextEncoder().encode(value) }));
  return new File([zip(members)], 'coast.zip');
}

function place(name, lng, fields = {}) {
  return { name, ...endpoint(lng), sourceFeatureType:'station', kind:'railway', ...fields };
}

test('the station point and station extent survive the normal name-to-timetable path with the same aliases', async (t) => {
  const input = 'セントマリー駅から東埠頭駅まで電車で';
  assert.equal(capabilities.search(input).ranked[0]?.id, 'routing.route');
  const appearances = {
    'セントマリー駅':place('Central Ferry Station', 2, { aliases:['Gare de Saint-Marine'], bbox:[[1.999,46.999],[2.001,47.001]] }),
    'セントマリー':{ name:'セントマリー', kind:'city', ...endpoint(2.05) },
    '東埠頭駅':place('East Dock', 2.1),
  };
  const { run } = fixture(t, async (q) => appearances[q]);
  const result = await run({ from:'セントマリー駅', to:'東埠頭駅', time:dates[0] });
  const { select } = result.exec.next.args;
  assert.equal(select.gtfs.stops[0].name, 'Central Ferry Station');
  assert.ok(select.gtfs.stops[0].aliases.includes('Gare de Saint-Marine'));
  assert.deepEqual(select.gtfs.stops[0].stationBounds, [1.999,46.999,2.001,47.001]);
  assert.deepEqual(select.gtfs.stops[0].stationPoint, endpoint(2));
  const actual = await GEO_IMPORT.readGeoFile(schedule(), { select });
  assert.equal(actual.ok, true);
  assert.equal(actual.stats.gtfs.stopMatches[0].stop.id, stopId);
  assert.deepEqual(actual.fc.features[0].geometry.coordinates, [[2,47],[2.04,47.001],[2.1,47]]);
});

test('a conversation station is preserved and the exact public stop ID stays inside its matching publication', async (t) => {
  const { run, kernel, attempts } = fixture(t, async (q) => q === 'East Dock' ? place('East Dock', 2.1) : null);
  const stableId = 'osm:way:721';
  kernel.GLEDGER.record(place('Coast Terminus', 2, { stableId, aliases:['Côte Terminal'], bbox:[[1.999,46.999],[2.001,47.001]] }));
  const from = { stableId, aliases:['Rivage Gare'], stopRefs:[{ publicationId:'coast', archiveUrl, id:stopId }] };
  const result = await run({ from, to:'East Dock', time:dates[0], timeZone:'Europe/Paris' });
  assert.deepEqual(attempts[0][0].stationPoint, endpoint(2));
  assert.equal(attempts[0][2].timeZone, 'Europe/Paris');
  const [specific, other] = result.exec.next.candidates;
  assert.deepEqual(specific.args.select.gtfs.stops[0], { id:stopId });
  assert.equal(other.args.select.gtfs.stops[0].name, 'Coast Terminus');
  assert.ok(other.args.select.gtfs.stops[0].aliases.includes('Rivage Gare'));
  assert.deepEqual(other.args.select.gtfs.stops[0].stationBounds, [1.999,46.999,2.001,47.001]);
  const actual = await GEO_IMPORT.readGeoFile(schedule(), { select:specific.args.select });
  assert.equal(actual.ok, true);
  assert.equal(actual.stats.gtfs.stopMatches[0].stop.id, stopId);
  const otherTrip = await GEO_IMPORT.readGeoFile(schedule('other-station'), { select:other.args.select });
  assert.equal(otherTrip.ok, true);
  assert.equal(otherTrip.stats.gtfs.stopMatches[0].stop.id, 'other-station');

  const notSameFile = await run({ from:{ ...from, stopRefs:[{ publicationId:'coast', archiveUrl:otherUrl, id:stopId }] }, to:'East Dock' });
  assert.ok(notSameFile.exec.next.candidates.every((candidate) => !candidate.args.select.gtfs.stops[0].id));
  const conflict = await run({ from:{ ...from, stopRefs:[{ publicationId:'coast', id:stopId },{ archiveUrl, id:'other-platform' }] }, to:'East Dock' });
  assert.ok(!conflict.exec.next.candidates[0].args.select.gtfs.stops[0].id);
  const byUrl = await run({ from:{ ...from, stopRefs:[{ archiveUrl, id:stopId }] }, to:'East Dock', time:dates[1] });
  assert.deepEqual(byUrl.exec.next.candidates[0].args.select.gtfs.stops[0], { id:stopId });
  assert.equal((await GEO_IMPORT.readGeoFile(schedule(), { select:byUrl.exec.next.candidates[0].args.select })).why, 'gtfs-service-date-outside');
});
