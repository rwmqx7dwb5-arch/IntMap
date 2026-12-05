import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisRemote } from '../js/gis-remote.js';
import { makeGisPipeline } from '../js/gis-pipeline.js';
import { loadGis } from '../supabase/functions/_shared/gis-loader.js';
import { makeHeadlessGis } from '../supabase/functions/_shared/gis-headless.js';
import { normalizeGeo, preflight } from '../js/atlas-geoplan.js';
import { observeLegendFrame, sourceLegendRecord } from '../js/gis-map-source.js';
import { declared, measureAll } from '../scripts/upstream-liveness.mjs';
import { verificationExit } from '../scripts/release-state.mjs';

test('crossing and explicitly cut antimeridian edges give the same distance and order', async () => {
  globalThis.window = globalThis;
  new Function('window', readFileSync(new URL('../js/geodesy.js', import.meta.url), 'utf8'))(window);
  const gis = makeGisGeometry();
  await gis.ready();
  const point = coordinates => ({ type: 'Point', coordinates });
  const line = coordinates => ({ type: 'LineString', coordinates });
  const cut = (a, seam, b) => ({ type: 'MultiLineString',
    coordinates: [[a, seam], [[-seam[0], seam[1]], b]] });
  // An antimeridian point has vector [-cos(lat), 0, sin(lat)]. Set its dot product
  // with the normal of the endpoints' great circle to zero to obtain its latitude.
  const radians = Math.PI / 180;
  const unit = ([lon, lat]) => [Math.cos(lat * radians) * Math.cos(lon * radians),
    Math.cos(lat * radians) * Math.sin(lon * radians), Math.sin(lat * radians)];
  for (const [a, seamLon, b, p, planarLat] of [
    [[179, 0], 180, [-179, 0], [180, 1], 0], // Reported example.
    [[-174, 51], -180, [172, 44], [-177.6, 46], 48], // Oblique edge, opposite direction.
    [[177.5, -27], 180, [-177.5, -21], [-179.8, -24.9], -24],
  ]) {
    const [ax, ay, az] = unit(a), [bx, by, bz] = unit(b);
    const normalX = ay * bz - az * by, normalZ = ax * by - ay * bx;
    const seam = [seamLon, Math.atan(normalX / normalZ) / radians];
    const d = gis.distanceKm(point(p), line([a, b]));
    const subdivided = gis.distanceKm(point(p), cut(a, seam, b));
    assert.ok(Math.abs(d - subdivided) < 1e-9, [d, subdivided]);
    if (planarLat !== 0) {
      const corner = gis.distanceKm(point(p), cut(a, [seamLon, planarLat], b));
      assert.ok(Math.abs(d - corner) > 1, [d, corner]);
    }
    const unwrapped = [b[0] + 2 * seamLon, b[1]];
    assert.ok(Math.abs(d - gis.distanceKm(point(p), line([a, unwrapped]))) < 1e-9);
    const closerEndpoint = Math.min(gis.distanceKm(point(p), point(a)), gis.distanceKm(point(p), point(b)));
    assert.ok(d < closerEndpoint);
    const nearest = shapes => shapes.map((s, i) => [i, gis.distanceKm(point(p), s)]).sort((x, y) => x[1] - y[1])[0][0];
    assert.equal(nearest([point(a), line([a, b]), point(b)]), 1);
    assert.equal(nearest([point(a), cut(a, seam, b), point(b)]), 1);
  }
  const p = point([180, 1]), ahead = line([[179, 0], [-179, 0]]), divided = cut([179, 0], [180, 0], [-179, 0]);
  assert.ok(Math.abs(gis.distanceKm(p, ahead) - 111.195) < 0.001);
  const h = makeHeadlessGis({ loadGis, now: Date.now });
  const feature = (id, geometry) => ({ type: 'Feature', properties: { id }, geometry });
  for (const candidate of [ahead, divided]) {
    const r = await h.run({ op: 'nearestJoin', params: { idField: 'id', prefix: 'near_' }, inputs: [[feature('query', p)],
      [feature('seam', candidate), feature('farther', line([[179, -1], [180, -1]]))]] });
    assert.equal(r.features[0].properties._nearestId, 'seam');
    assert.ok(Math.abs(r.features[0].properties._nearestKm - 111.195) < 0.001);
  }
});

test('an ignored range reads only the prefix, and empty or cut bodies cannot pass', async () => {
  let pulled = 0, cancelled = false;
  const full = new ReadableStream({
    pull(controller) { pulled += 512; controller.enqueue(new Uint8Array(512)); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  const expectProbe = async response => makeGisRemote({ fetch: async (_url, init) => {
    assert.equal(init.headers.Range, 'bytes=0-1023');
    return response;
  } }).probeAsset('https://assets.example/scene.tiff');
  const whole = await expectProbe(new Response(full, { headers: { 'Content-Length': 4 * 1024 * 1024 } }));
  assert.equal(whole.ok, true);
  assert.equal(whole.partial, false);
  assert.equal(whole.bytes, 1024);
  assert.equal(pulled, 1024);
  assert.equal(cancelled, true);
  const headers = { 'Content-Range': 'bytes 0-1023/4194304' };
  const complete = await expectProbe(new Response(new Uint8Array(1024), { status: 206, headers }));
  assert.equal(complete.ok, true);
  assert.equal(complete.bytes, 1024);
  const small = await expectProbe(new Response(new Uint8Array(9), { status: 206, headers: { 'Content-Range': 'bytes 0-8/9' } }));
  assert.equal(small.bytes, 9);
  const cut = new ReadableStream({ pull(controller) {
    if (pulled === 1024) { pulled += 100; controller.enqueue(new Uint8Array(100)); }
    else controller.error(new Error('connection cut'));
  } }, { highWaterMark: 0 });
  assert.equal((await expectProbe(new Response(cut, { status: 206, headers }))).detail.bytes, 100);
  assert.equal((await expectProbe(new Response(new Uint8Array(100), { status: 206, headers }))).ok, false);
  assert.equal((await expectProbe(new Response(null))).ok, false);
  let errorBytes = 0, errorCancelled = false;
  const longError = new ReadableStream({
    pull(controller) { errorBytes += 512; controller.enqueue(new Uint8Array(512).fill(65)); },
    cancel() { errorCancelled = true; },
  }, { highWaterMark: 0 });
  assert.equal((await expectProbe(new Response(longError, { status: 403 }))).detail.status, 403);
  assert.equal(errorBytes, 1024);
  assert.equal(errorCancelled, true);
});

test('a catalogue ref scopes the wire, held rights survive, and STAC observes the requested place and period', async () => {
  const collection = { id: 'v/a', title: 'Albedo series',
    extent: { spatial: { bbox: [[-90, -60, 40, 70], [2, 44, 25, 61], [-80, -50, -65, -21]] },
      temporal: { interval: [['2000-01-01', '2020-12-31'], ['2000-01-01', '2000-12-31'], ['2020-01-01', '2020-12-31']] } } };
  const calls = [];
  let reply = 'empty';
  const pipeline = makeGisPipeline();
  const remote = makeGisRemote({ pipeline, fetch: async (url, init) => {
    calls.push(url);
    if (url === 'https://observations.example/collections/v%2Fa') return Response.json(collection);
    if (url.startsWith('https://observations.example/collections?')) return Response.json({ collections: [collection] });
    if (url === 'https://observations.example/search') {
      const req = JSON.parse(init.body);
      assert.deepEqual(req.collections, ['v/a']);
      assert.equal(req.intersects.type, 'Point');
      const actual = reply === 'item' ? [{ id: 'scene-8', bbox: [4, 50, 8, 52], properties: { datetime: '2020-06-08T00:00:00Z' } }] : [];
      const links = reply === 'continued' ? [{ rel: 'next', href: '?page=2' }] : [];
      if (reply === 'bad') return Response.json({ message: 'try again' });
      return Response.json({ features: actual, links });
    }
    if (/collections\?/.test(url) && !/api\.weather|ogcapi\.bgs/.test(url)) return Response.json({ collections: [] });
    assert.fail('Out-of-scope call to ' + url);
  } });
  remote.add({ id: 'new-operator', url: 'https://observations.example', kind: 'stac' });
  const ref = 'new-operator/v/a';
  assert.equal((await remote.search({ ref })).entries[0].ref, ref);
  assert.deepEqual(calls, ['https://observations.example/collections/v%2Fa']);
  const title = await remote.search({ q: 'Albedo series', catalogs: ['new-operator'] });
  assert.equal(title.entries[0].ref, ref);
  const byId = await remote.discover({ q: ref });
  assert.equal(byId.entries[0].ref, ref);
  assert.deepEqual(byId.catalogs.map(c => c.id), ['new-operator']);
  const local = await remote.search({ q: 'dataset:v/a', licensed: true, local: [
    { id: 'v/a', provenance: { licence: 'CC BY 4.0' } },
  ] });
  assert.equal(local.entries[0].rights.license, 'CC BY 4.0');
  assert.equal(local.catalogs.length, 0);

  const ask = async (bounds, time) => {
    const { spec } = normalizeGeo({ region: { bounds }, time, needs: [{ source: { kind: 'stac', ref }, completeness: 'sample' }] });
    return preflight(spec, { discover: args => remote.search({ ...args, bbox: args.bounds }) });
  };
  const absent = await ask([-23, 17, -23, 17], '2010');
  assert.equal(absent.runnable, false);
  assert.equal(absent.needs[0].candidates[0].observation.state, 'none');
  reply = 'continued';
  assert.equal((await ask([-23, 17, -23, 17], '2010')).needs[0].state, 'unknown');
  reply = 'bad';
  assert.equal((await ask([-23, 17, -23, 17], '2010')).needs[0].state, 'unknown');
  reply = 'item';
  const observed = await ask([5, 51, 5, 51], '2020');
  assert.equal(observed.runnable, true);
  assert.equal(observed.needs[0].candidates[0].observation.items[0].id, 'scene-8');
  assert.deepEqual(pipeline.verdict(ref).observationQuery.asked.bbox, { w: 5, s: 51, e: 5, n: 51 });
  assert.equal(pipeline.verdict(ref).observationQuery.items[0].id, 'scene-8');
  assert.equal(pipeline.verdict(ref).analysis, 'not-ready');
  assert.equal((await ask([-23, 17, -23, 17], '2020')).needs[0].state, 'unavailable');
});

test('lettered rows bind a sampled swatch to its nearest original label', () => {
  const classes = [{ id: 'A', label: 'Cold steppe' }, { id: 'B', label: 'Meadow' }];
  const canvas = { width: 100, height: 60, getContext: () => ({
    getImageData: (_x, y) => ({ data: [y < 25 ? 24 : 160, 42, 99, 255] }),
  }) };
  const frame = { bounds: [5, 5, 95, 55], rows: [
    { id: 'A', swatchBounds: [8, 10, 20, 20], labelBounds: [25, 10, 90, 20] },
    { id: 'B', swatchBounds: [8, 35, 20, 45], labelBounds: [25, 35, 90, 45] },
  ] };
  const text = [{ text: 'A. Cold steppe', pixel: [30, 15] }, { text: 'B. Meadow', pixel: [30, 40] }];
  const good = observeLegendFrame({ frame, classes }, canvas, text);
  assert.equal(good.complete, true);
  assert.deepEqual(good.rows.map(row => row.color), ['#182a63', '#a02a63']);
  const swapped = { ...frame, rows: frame.rows.map((row, i) => ({ ...row, swatchBounds: frame.rows[1 - i].swatchBounds })) };
  assert.equal(observeLegendFrame({ frame: swapped, classes }, canvas, text).detail.reason, 'swatch-label-association-ambiguous');
});

test('a second plate with the same numbered labels cannot certify the selected map', () => {
  const classes = [{ id: '1', label: 'Old fields' }, { id: '2', label: 'Moss' }];
  const request = { classes, region: { heading: 'Plate 14', endHeading: 'Afterword' } };
  const text = 'Plate 14\n1. Old fields\n2. Moss\nAfterword';
  const url = 'https://archive.example/plate14.svg';
  const document = { kind: 'page', url: 'https://archive.example/index', text };
  const result = sourceLegendRecord(request, { ...document, figureLinks: [{ href: url, text: 'Plate 14' }] }, classes, { addresses: [url] });
  assert.equal(result.inventory, 'numbered-source-list');
  const different = sourceLegendRecord(request, { ...document, figureLinks: [{ href: 'https://archive.example/plate42.svg', text: 'Plate 14' }] }, classes, { addresses: [url] });
  assert.equal(different.inventory, 'transcribed-labels');
  assert.equal(different.association.state, 'unconfirmed');
});

test('a range monitor requires a ranged request and measures the operation separately from availability', async () => {
  const host = 'files.example';
  const url = 'https://' + host + '/example.bin';
  const row = { host, disclosure: {}, probe: { url, expect: [206] } };
  assert.equal(declared({ hosts: [row] }).problems.length, 1);
  const { probes, problems } = declared({ hosts: [{ ...row, probe: { ...row.probe, range: 12 } }] });
  assert.deepEqual(problems, []);
  const probe = async response => (await measureAll(probes, { sleep: async () => {},
    fetchImpl: async (_url, init) => {
      assert.equal(init.headers.Range, 'bytes=0-11');
      return response();
    } })).hosts[0];
  const good = await probe(() => new Response(new Uint8Array(12), { status: 206, headers: { 'Content-Range': 'bytes 0-11/200' } }));
  assert.equal(good.verdict, 'alive');
  assert.equal(good.attempts[0].range.bytes, 12);
  const ignored = await probe(() => new Response(new Uint8Array(200)));
  assert.match(ignored.why, /ignored the byte range/);
  const broken = await probe(() => new Response(new Uint8Array(2), { status: 206, headers: { 'Content-Range': 'bytes 0-11/200' } }));
  assert.match(broken.why, /wrong length/);
  assert.equal(verificationExit({ edge: { state: 'unknown' }, db: { state: 'aligned' } }), 2);
  assert.equal(verificationExit({ edge: { state: 'unknown' }, db: { state: 'drift' } }), 1);
  assert.equal(verificationExit({ edge: { state: 'aligned' }, db: { state: 'aligned' } }), 0);
});
