/* ============================================================================
 *  A COG AT A URL — js/gis-cog.js and the `url:` input of data.gis
 * ----------------------------------------------------------------------------
 *  js/gis-geotiff.js `readUrl` had no caller. What has to stay true now:
 *    ① only the tiles a window needs are fetched (HTTP Range), and the values are the file's own
 *    ② a window past the file's edge is `partial` with a reason, and the outside is NaN — not 0
 *    ③ non-https, credentialed, non-4326 and unreachable URLs are refused BY NAME
 *    ④ through data.gis a `url:` ref becomes a registered raster dataset whose provenance carries
 *       the coverage, and a feature slot handed a URL is refused
 *
 *  ⚠ THE FIXTURE IS WRITTEN HERE (a minimal tiled float32 TIFF) and the expected values are
 *  computed here from the pixel pattern; nothing in js/gis-geotiff.js helps build it.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const W = 512, H = 512, TILE = 128, ORIGIN_LNG = 130, ORIGIN_LAT = 40, PX = 0.01;

/* value = x + 1000*y, so a decoded value names the source pixel it came from */
function buildCog(crsKeys, geo, metadata) {
  const G = geo || { x0: ORIGIN_LNG, y0: ORIGIN_LAT, px: PX };
  const nT = (W / TILE) * (H / TILE);
  const chunks = [];
  for (let ty = 0; ty < H / TILE; ty++) for (let tx = 0; tx < W / TILE; tx++) {
    const b = new Uint8Array(TILE * TILE * 4), dv = new DataView(b.buffer);
    for (let r = 0; r < TILE; r++) for (let c = 0; c < TILE; c++) dv.setFloat32((r * TILE + c) * 4, (tx * TILE + c) + 1000 * (ty * TILE + r), true);
    chunks.push(b);
  }
  const offs = new Array(nT).fill(0), counts = chunks.map((c) => c.length);
  const keys = crsKeys || [1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326];
  const E = [];
  const add = (tag, type, v) => E.push({ tag, type, v });
  add(256, 3, [W]); add(257, 3, [H]); add(258, 3, [32]); add(259, 3, [1]); add(262, 3, [1]); add(277, 3, [1]);
  add(284, 3, [1]); add(322, 3, [TILE]); add(323, 3, [TILE]); add(324, 4, offs); add(325, 4, counts); add(339, 3, [3]);
  add(33550, 12, [G.px, G.px, 0]); add(33922, 12, [0, 0, 0, G.x0, G.y0, 0]);
  add(34735, 3, [1, 1, 0, keys.length / 4].concat(keys));
  if (metadata) add(42112, 2, [...new TextEncoder().encode(metadata), 0]);
  E.sort((a, b) => a.tag - b.tag);
  const SZ = { 2: 1, 3: 2, 4: 4, 12: 8 };
  const n = E.length;
  let p = 8 + 2 + 12 * n + 4;
  const extra = E.map((e) => { const s = SZ[e.type] * e.v.length; if (s > 4) { const at = p; p += s + (s & 1); return at; } return -1; });
  let q = p + (p & 1);
  for (let i = 0; i < nT; i++) { offs[i] = q; q += chunks[i].length; }
  const buf = new Uint8Array(q), dv = new DataView(buf.buffer);
  buf[0] = 0x49; buf[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, 8, true); dv.setUint16(8, n, true);
  const put = (at, t, v) => { if (t === 2) dv.setUint8(at, v); else if (t === 3) dv.setUint16(at, v, true); else if (t === 4) dv.setUint32(at, v, true); else dv.setFloat64(at, v, true); };
  E.forEach((e, i) => {
    const at = 10 + i * 12;
    dv.setUint16(at, e.tag, true); dv.setUint16(at + 2, e.type, true); dv.setUint32(at + 4, e.v.length, true);
    if (extra[i] >= 0) { dv.setUint32(at + 8, extra[i], true); e.v.forEach((v, k) => put(extra[i] + k * SZ[e.type], e.type, v)); }
    else e.v.forEach((v, k) => put(at + 8 + k * SZ[e.type], e.type, v));
  });
  dv.setUint32(10 + n * 12, 0, true);
  chunks.forEach((c, i) => buf.set(c, offs[i]));
  return buf;
}

/* a server that answers Range with 206 and counts the bytes it sent */
function server(bytes, opts) {
  const o = opts || {};
  const s = { sent: 0, calls: 0, urls: [] };
  s.fetch = async (url, init) => {
    s.calls++; s.urls.push(String(url));
    if (o.status) return { status: o.status, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) };
    const m = /bytes=(\d+)-(\d+)/.exec((init && init.headers && init.headers.Range) || '');
    const from = Number(m[1]), to = Math.min(Number(m[2]), bytes.length - 1);
    const part = bytes.slice(from, to + 1);
    s.sent += part.length;
    return new Response(part, {
      status: 206,
      headers: { 'content-type': 'image/tiff', 'content-range': 'bytes ' + from + '-' + to + '/' + bytes.length, etag: o.etag || '"fixture-tiff-v1"' },
    });
  };
  return s;
}

async function boot() {
  const w = {};
  globalThis.window = w;
  new Function('window', readFileSync(join(ROOT, 'js/geodesy.js'), 'utf8'))(w);
  const { makeGisRaster } = await import('../js/gis-raster.js');
  const { makeGisCrs } = await import('../js/gis-crs.js');
  const { makeGisWarp } = await import('../js/gis-warp.js');
  const { makeGisGeotiff } = await import('../js/gis-geotiff.js');
  const { makeGisCog } = await import('../js/gis-cog.js');
  w.IntMapGisRaster = makeGisRaster();
  w.IntMapGisCrs = makeGisCrs();
  w.IntMapGisWarp = makeGisWarp();
  await w.IntMapGisCrs.ready();
  return { w, cog: makeGisCog({ geotiff: makeGisGeotiff(), warp: w.IntMapGisWarp, crs: w.IntMapGisCrs }) };
}

const URL_OK = 'https://example.org/dem/japan.tif';
const decode = (v) => ({ x: v % 1000, y: Math.round((v - (v % 1000)) / 1000) });

test('① only the tiles a window needs are fetched, and the values are the file\'s own', async () => {
  const { cog } = await boot();
  const bytes = buildCog();
  const srv = server(bytes);
  const win = [131, 38, 133, 39], width = 100, height = 50;
  const r = await cog.readWindow(URL_OK, { bounds: win, width, height, fetch: srv.fetch });
  assert.equal(r.ok, true, JSON.stringify(r.why) + JSON.stringify(r.detail));
  assert.ok(srv.sent < bytes.length / 2, 'the whole file was downloaded: ' + srv.sent + ' of ' + bytes.length);
  assert.ok(srv.calls > 1, 'the file was read in one request, so nothing was ranged');
  const cells = r.raster.read(0), pxL = (win[2] - win[0]) / width, pxT = (win[3] - win[1]) / height;
  let checked = 0;
  for (let j = 0; j < height; j += 7) for (let i = 0; i < width; i += 9) {
    const v = cells[j * width + i];
    assert.ok(Number.isFinite(v), 'hole inside the file at ' + i + ',' + j);
    const { x, y } = decode(v);
    const lng = ORIGIN_LNG + (x + 0.5) * PX, lat = ORIGIN_LAT - (y + 0.5) * PX;
    assert.ok(Math.abs(lng - (win[0] + (i + 0.5) * pxL)) <= PX / 2 + 1e-9, 'column ' + i + ' came from the wrong ground');
    assert.ok(Math.abs(lat - (win[3] - (j + 0.5) * pxT)) <= PX / 2 + 1e-9, 'row ' + j + ' came from the wrong ground');
    checked++;
  }
  assert.ok(checked > 50);
  assert.equal(r.coverage.completeness, 'all');
  assert.equal(r.coverage.resolution.meets, true);
  assert.equal(r.source.url, URL_OK);
});

test('② a window past the file is partial with a reason, and the outside is NaN, not 0', async () => {
  const { cog } = await boot();
  const srv = server(buildCog());
  /* the file spans lng 130..135.12 — this window runs 2° off its east edge */
  const r = await cog.readWindow(URL_OK, { bounds: [134, 38, 137, 39], width: 60, height: 20, fetch: srv.fetch });
  assert.equal(r.ok, true, JSON.stringify(r.why));
  assert.equal(r.coverage.completeness, 'partial');
  assert.match(r.coverage.reason, /window-extends-past-the-file/);
  const cells = r.raster.read(0);
  assert.ok(Number.isNaN(cells[59]), 'east of the file was filled instead of left missing: ' + cells[59]);
  assert.ok(Number.isFinite(cells[0]), 'the part inside the file is missing');
  assert.ok(!Array.from(cells).some((v) => v === 0), 'a missing pixel was written as 0');
});

test('③ http, credentials and unreachable are refused by name', async () => {
  const { cog } = await boot();
  const srv = server(buildCog());
  const ask = (url, f) => cog.readWindow(url, { bounds: [131, 38, 132, 39], width: 10, height: 10, fetch: (f || srv).fetch || f });
  assert.equal((await ask('http://example.org/a.tif')).why, 'url-not-https');
  assert.equal((await ask('https://user:pw@example.org/a.tif')).why, 'url-has-credentials');
  assert.equal((await ask('not a url')).why, 'url-invalid');
  assert.equal(srv.calls, 0, 'a refused URL was fetched anyway');
  const gone = await cog.readWindow(URL_OK, { bounds: [131, 38, 132, 39], width: 10, height: 10, fetch: server(buildCog(), { status: 404 }).fetch });
  assert.equal(gone.ok, false);
  assert.equal(gone.why, 'http-status');
});

test('④ through data.gis a url: ref is a registered raster dataset; a feature slot refuses a URL', async () => {
  const w = (await boot()).w;
  const { makeGisDatasets } = await import('../js/gis-datasets.js');
  const { makeGisGeometry } = await import('../js/gis-geometry.js');
  const { makeGisOps } = await import('../js/gis-ops.js');
  const { makeGisAtlas } = await import('../js/gis-atlas.js');
  const data = makeGisDatasets(), geometry = makeGisGeometry(), ops = makeGisOps();
  w.IntMapData = data; w.IntMapGisGeometry = geometry; w.IntMapGisOps = ops;
  await geometry.ready();
  const layers = { acquireFields: (k) => (k === 'raster' ? ['bounds', 'width', 'height', 'where', 'unit', 'time', 'band'] : ['bounds']) };
  const atlas = makeGisAtlas({ data, ops, layers, warp: w.IntMapGisWarp, crs: w.IntMapGisCrs, draw: () => ({ ok: true }) });
  const srv = server(buildCog());
  const prevFetch = globalThis.fetch;
  globalThis.fetch = srv.fetch;
  try {
    const action = { acquire: { bounds: [131, 38, 133, 39], width: 40, height: 20 }, title: 'DEM' };
    const r = await atlas.resolve('url:' + URL_OK, 0, { kinds: ['raster'] }, action);
    assert.equal(r.ok, true, JSON.stringify(r.why) + JSON.stringify(r.detail));
    const ds = data.get(r.id);
    assert.equal(ds.kind, 'raster');
    assert.equal(ds.width, 40);
    assert.equal(ds.provenance.kind, 'url-raster');
    assert.equal(ds.provenance.url, URL_OK);
    assert.equal(ds.provenance.coverage.completeness, 'all');

    const afterFirst = srv.calls;
    const reused = await atlas.resolve('url:' + URL_OK, 0, { kinds: ['raster'] }, action);
    assert.equal(reused.id, ds.id);
    assert.equal(reused.reused, true);
    assert.ok(srv.calls - afterFirst < afterFirst, 'the validated repeat did not reread TIFF tiles');
    const beforeOverlap = srv.calls;
    const overlap = await atlas.resolve('url:' + URL_OK, 0, { kinds: ['raster'] }, {
      ...action, acquire: { bounds: [131.1, 38.1, 132, 38.9], width: 30, height: 20 },
    });
    assert.notEqual(overlap.id, ds.id);
    assert.equal(data.get(overlap.id).width, 30);
    assert.equal(srv.calls - beforeOverlap, 1, 'only the fresh source version check is needed for held TIFF blocks');
    globalThis.fetch = server(buildCog(), { etag: '"fixture-tiff-v2"' }).fetch;
    const refreshed = await atlas.resolve('url:' + URL_OK, 0, { kinds: ['raster'] }, action);
    assert.notEqual(refreshed.id, ds.id);
    assert.equal(data.get(refreshed.id).provenance.source.etag, '"fixture-tiff-v2"');

    /* the acquisition-only step answers with the row, and the row says where it came from */
    const got = await atlas.run({ inputs: ['url:' + URL_OK], acquire: action.acquire, kind: 'raster' });
    assert.equal(got.ok, true, JSON.stringify(got.why) + JSON.stringify(got.detail));
    assert.equal(got.dataset.acquiredFrom, 'url:' + URL_OK);
    assert.equal(got.dataset.kind, 'raster');

    /* and an op runs on it: the grid goes straight into the chain */
    const win = await atlas.run({ op: 'rasterMask', inputs: ['url:' + URL_OK], acquire: action.acquire, params: { op: '>=', value: 0 } });
    assert.equal(win.ok, true, JSON.stringify(win.why) + JSON.stringify(win.detail));

    /* a window nobody stated is refused, not invented */
    const nowin = await atlas.resolve('url:' + URL_OK, 0, { kinds: ['raster'] }, {});
    assert.equal(nowin.ok, false);
    assert.equal(nowin.why, 'raster-sample-needs-window');
    /* a feature slot is not a grid */
    const feat = await atlas.resolve('url:' + URL_OK, 0, { kinds: ['vector'] }, action);
    assert.equal(feat.ok, false);
    assert.equal(feat.why, 'url-needs-a-grid-slot');
  } finally { globalThis.fetch = prevFetch; }
});

/* ⑤ a PROJECTED file (UTM 54N, 100 m pixels) is read through the window. ⚠ Two witnesses, one
   independent of js/gis-crs.js: a pixel's easting maps to a longitude by the UTM definition itself
   (central meridian 141°E sits at easting 500000), and the rest are compared to the crs module. */
test('STAC acquisition derives coverage and pixel quality from two actual GeoTIFFs', async () => {
  const { w } = await boot();
  const { makeGisDatasets } = await import('../js/gis-datasets.js');
  const { makeGisAtlas } = await import('../js/gis-atlas.js');
  const data = makeGisDatasets();
  const layers = { acquireFields: () => ['bounds', 'width', 'height', 'band', 'signal'] };
  const atlas = makeGisAtlas({ data, layers, warp: w.IntMapGisWarp, crs: w.IntMapGisCrs });
  const base = 'https://fixtures.test/stac', dtype = 'image/tiff; application=geotiff; profile=cloud-optimized';
  const left = server(buildCog(null, { x0: 126.88, y0: 40, px: PX }));
  const right = server(buildCog(null, { x0: 132.5, y0: 40, px: PX }));
  const observe = '2024-04-12T12:00:00Z', bbox = [131, 38, 135, 39];
  const scene = (id, bounds, cloud) => ({ id, bbox: bounds, properties: { datetime: observe, gsd: 1000, 'eo:cloud_cover': cloud },
    assets: { data: { href: 'https://fixtures.test/' + id + '.tif', type: dtype } } });
  const prevFetch = globalThis.fetch;
  const files = { '/west.tif': left, '/east.tif': right };
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/stac/collections/imagery') return Response.json({ id: 'imagery' });
    if (path === '/stac/search') return Response.json({ features: [
      scene('cloudy', bbox, 92), scene('west', [131, 38, 133, 39], 5), scene('east', [133, 38, 135, 39], 6),
    ] });
    const file = files[path];
    assert.ok(file, String(url));
    return file.fetch(url, init);
  };
  try {
    assert.equal((await atlas.remote({ action: 'add', kind: 'stac', url: base, id: 'test-cog' })).ok, true);
    const r = await atlas.remote({ action: 'acquire', ref: 'test-cog/imagery', bounds: bbox, width: 40, height: 10, maxCloud: 10, strict: true });
    assert.equal(r.state.analysis, 'ready-partial', JSON.stringify(r.parts.map((p) => p.state)));
    assert.deepEqual(r.parts.map((part) => part.item).filter(Boolean), ['west', 'east']);
    assert.deepEqual(r.coverage.missingBounds, [[132, 38, 133, 39]]);
    assert.equal(r.coverage.fraction, 0.75);
    assert.equal(r.parts[0].validPixelFraction, 0.5);
    assert.equal(r.parts[1].validPixelFraction, 1);
    const ds = data.get(r.parts[0].id);
    assert.deepEqual([...ds.read(0)].map(Number.isFinite).slice(0, 20), [...Array(10).fill(true), ...Array(10).fill(false)]);
    assert.equal(ds.provenance.observation.datetime, observe);
    assert.equal(ds.time.start, Date.parse(observe));
    assert.deepEqual(r.datasetsCreated, r.datasets.map((id) => ({ id, version: data.versionOf(id) })));
    assert.ok(left.calls > 1 && right.calls > 1);
  } finally { globalThis.fetch = prevFetch; }
});

test('STAC acquires the same item’s separate QA on its own versioned grid', async () => {
  const { w } = await boot();
  const { makeGisDatasets } = await import('../js/gis-datasets.js');
  const { makeGisAtlas } = await import('../js/gis-atlas.js');
  const data = makeGisDatasets();
  const atlas = makeGisAtlas({ data, layers: { acquireFields: () => ['bounds', 'width', 'height', 'band'] },
    warp: w.IntMapGisWarp, crs: w.IntMapGisCrs });
  const href = 'https://fixture-companion.test';
  const type = 'image/tiff; application=geotiff; profile=cloud-optimized';
  const bounds = [130, 39.99, 130.04, 40];
  const main = server(buildCog(), { etag: '"measure-v1"' });
  let qa = server(buildCog(null, { x0: 130.01, y0: 40, px: 2 * PX }), { etag: '"qa-v1"' });
  let saturation = server(buildCog(), { etag: '"sat-v1"' });
  let omitQa = false;
  const scene = { type: 'Feature', id: 'one', collection: 'imagery', bbox: bounds,
    geometry: { type: 'Point', coordinates: [130.02, 39.995] },
    properties: { datetime: '2024-05-01T12:00:00Z', gsd: 1000, 'quality:processing_baseline': '05.10' },
    assets: { data: { href: href + '/value.tif', type }, quality: { href: href + '/qa.tif', type, version: 'L2-1',
      'classification:classes': [{ value: 0, name: 'clear' }, { value: 1, name: 'cloud' }] },
      saturation: { href: href + '/sat.tif', type, version: 'L2-2',
        'classification:bitfields': [{ offset: 0, length: 1, name: 'saturation' }] } } };
  const savedFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/stac/collections/imagery') return Response.json({ id: 'imagery' });
    if (path === '/stac/search') return Response.json({ type: 'FeatureCollection', features: omitQa ? [
      { ...scene, assets: { data: scene.assets.data } }, { ...scene, id: 'other', assets: { quality: scene.assets.quality } },
    ] : [scene] });
    if (path === '/value.tif') return main.fetch(url, init);
    if (path === '/sat.tif') return saturation.fetch(url, init);
    assert.equal(path, '/qa.tif');
    return qa.fetch(url, init);
  };
  try {
    assert.equal((await atlas.remote({ action: 'add', kind: 'stac', url: href + '/stac', id: 'companion' })).ok, true);
    const req = { action: 'acquire', ref: 'companion/imagery', asset: 'data', item: 'one',
      bounds, width: 4, height: 1, quality: { assetKey: 'quality', band: 0, acceptedValues: [0] } };
    const result = await atlas.remote(req);
    assert.equal(result.datasets.length, 1, JSON.stringify(result.parts));
    const observed = data.get(result.datasets[0]);
    assert.deepEqual([...observed.read(0)], [NaN, 1, 2, NaN]);
    const evidence = observed.provenance.coverage.quality;
    assert.equal(evidence.source.item, 'one');
    assert.equal(evidence.source.asset, 'quality');
    assert.equal(evidence.source.etag, '"qa-v1"');
    assert.equal(evidence.source.productVersion, 'L2-1');
    assert.deepEqual(evidence.source.release, { asset: { version: 'L2-1' }, item: { 'quality:processing_baseline': '05.10' } });
    assert.equal(evidence.source.grid.crs, 'EPSG:4326');
    assert.equal(evidence.exclusion.rejected, 1);
    assert.equal(evidence.exclusion.unknown, 1);
    assert.equal(evidence.exclusion.fraction, 0.5);
    assert.ok(qa.sent < buildCog().byteLength);
    const catalogue = await atlas.resolve('stac:' + href + '/stac/search', 0, { kinds: ['vector'] }, { acquire: { bounds } });
    assert.equal(catalogue.ok, true, JSON.stringify(catalogue));
    const total = await atlas.resolve('url:' + scene.assets.data.href, 0, { kinds: ['raster'] }, { acquire: {
      bounds, width: 1, height: 1, method: 'sum', quality: req.quality,
      assetSource: { dataset: catalogue.id, item: 'one', collection: 'imagery', key: 'data' },
    } });
    assert.equal(total.ok, true, JSON.stringify(total));
    assert.ok(Math.abs(data.get(total.id).read(0)[0] - 3) < 1e-8);
    assert.equal(data.get(total.id).provenance.coverage.quality.source.productVersion, 'L2-1');
    const quality = { all: [req.quality, { assetKey: 'saturation', band: 0, rules: [{ offset: 0, length: 1, acceptedValues: [0] }] }] };
    const combined = await atlas.remote({ ...req, quality });
    assert.equal(combined.datasets.length, 1, JSON.stringify(combined.parts));
    const joint = data.get(combined.datasets[0]);
    assert.deepEqual([...joint.read(0)], [NaN, NaN, 2, NaN]);
    const assessed = joint.provenance.coverage.quality;
    assert.deepEqual(assessed.all.map(p => [p.source.asset, p.source.etag, p.source.productVersion]),
      [['quality', '"qa-v1"', 'L2-1'], ['saturation', '"sat-v1"', 'L2-2']]);
    assert.equal(assessed.all[1].rules[0].meaning.name, 'saturation');
    assert.equal(assessed.exclusion.rejected, 2);
    assert.equal(assessed.exclusion.unknown, 1);
    assert.equal(assessed.exclusion.fraction, 0.75);
    assert.ok(saturation.sent < buildCog().byteLength);

    const readBoth = () => atlas.resolve('url:' + scene.assets.data.href, 0, { kinds: ['raster'] }, { acquire: {
      bounds, width: 1, height: 1, method: 'sum', quality,
      assetSource: { dataset: catalogue.id, item: 'one', collection: 'imagery', key: 'data' },
    } });
    const both = await readBoth();
    assert.equal(both.ok, true, JSON.stringify(both));
    assert.ok(Math.abs(data.get(both.id).read(0)[0] - 2) < 1e-8);
    assert.equal((await readBoth()).id, both.id, 'same validators reuse the matching dataset');
    saturation = server(buildCog(null, { x0: 130.01, y0: 40, px: PX }), { etag: '"sat-v2"' });
    const changedSecond = await readBoth();
    assert.equal(changedSecond.ok, true, JSON.stringify(changedSecond));
    assert.notEqual(changedSecond.id, both.id, 'changing only the second validator must force a new read');
    assert.ok(Math.abs(data.get(changedSecond.id).read(0)[0] - 1) < 1e-8);
    assert.equal(data.get(changedSecond.id).provenance.coverage.quality.all[1].source.etag, '"sat-v2"');

    qa = server(buildCog(null, { x0: 130.02, y0: 40, px: 2 * PX }), { etag: '"qa-v2"' });
    const refreshed = await atlas.remote(req);
    assert.equal(refreshed.datasets.length, 1, JSON.stringify(refreshed.parts));
    assert.notEqual(refreshed.datasets[0], result.datasets[0]);
    assert.deepEqual([...data.get(refreshed.datasets[0]).read(0)], [NaN, NaN, 2, 3]);
    qa = server(buildCog(null, { x0: 130.02, y0: 40, px: 2 * PX }), { etag: 'W/"qa-v3"' });
    const unverified = await atlas.remote(req);
    assert.equal(unverified.datasets.length, 0);
    assert.ok(unverified.parts.some(p => p.state.stages.fetched.why === 'source-unreadable' ||
      p.state.stages.fetched.facts?.reason === 'quality-asset-version-unverified'), JSON.stringify(unverified.parts));
    const calls = qa.calls;
    omitQa = true;
    const refused = await atlas.remote(req);
    assert.equal(refused.datasets.length, 0);
    assert.equal(qa.calls, calls);
  } finally { globalThis.fetch = savedFetch; }
});

test('a versioned Geodetic TIFF applies its declared pair and bilinear offset before resampling', async () => {
  const { w } = await boot();
  const { makeGisDatasets } = await import('../js/gis-datasets.js');
  const { makeGisAtlas } = await import('../js/gis-atlas.js');
  const data = makeGisDatasets();
  const atlas = makeGisAtlas({ data, layers: { acquireFields: () => ['bounds', 'width', 'height', 'band'] },
    warp: w.IntMapGisWarp, crs: w.IntMapGisCrs });
  const keys = [1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326, 4096, 0, 1, 5773, 4099, 0, 1, 9001];
  const dem = server(buildCog(keys), { etag: '"dem-v1"' });
  const pointKeys = [1024, 0, 1, 2, 1025, 0, 1, 2, 2048, 0, 1, 4326];
  const grid = server(buildCog(pointKeys, { x0: 130.01, y0: 39.99, px: 2 * PX },
    '<GDALMetadata><Item name="TYPE">VERTICAL_OFFSET_VERTICAL_TO_VERTICAL</Item>' +
    '<Item name="source_crs_epsg_code">5773</Item><Item name="target_crs_epsg_code">3855</Item>' +
    '<Item name="DESCRIPTION" sample="0" role="description">vertical_offset</Item></GDALMetadata>'), { etag: '"grid-v1"' });
  const url = 'https://fixture-height.test/dem.tif', gridUrl = 'https://fixture-height.test/grid.tif';
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => (String(url) === gridUrl ? grid : dem).fetch(url, init);
  try {
    const options = { bounds: [130.01, 39.97, 130.03, 39.99], width: 2, height: 2,
      verticalCorrection: { url: gridUrl, sourceCrs: 'EPSG:5773', targetCrs: 'EPSG:3855', etag: '"grid-v1"' } };
    const resolve = acquire => atlas.resolve('url:' + url, 0, { kinds: ['raster'] }, { acquire });
    const received = await resolve(options);
    assert.equal(received.ok, true, JSON.stringify(received));
    const raster = data.list().find(ds => ds.provenance?.url === url);
    assert.ok(raster);
    const expected = [1251.25, 1252.75, 2751.25, 2752.75];
    assert.ok([...raster.read(0)].every((v, i) => Math.abs(v - expected[i]) < 1e-8), String([...raster.read(0)]));
    assert.equal(raster.bands[0].verticalReference.crsCode, 3855);
    assert.equal(raster.provenance.coverage.vertical.transformation.etag, '"grid-v1"');
    assert.ok(grid.sent < buildCog().byteLength);
    const mismatched = await resolve({ ...options,
      verticalCorrection: { ...options.verticalCorrection, sourceCrs: 'EPSG:6360' } });
    assert.equal(mismatched.why, 'vertical-grid-reference-mismatch');
    const stale = await resolve({ ...options,
      verticalCorrection: { ...options.verticalCorrection, etag: '"grid-v0"' } });
    assert.equal(stale.why, 'source-unreadable');
    const outside = await resolve({ ...options, bounds: [130, 39.99, 130.01, 40], width: 1, height: 1 });
    assert.equal(outside.why, 'vertical-grid-coverage-incomplete');
  } finally { globalThis.fetch = prevFetch; }
});

test('STAC reads the asset observation and searches past a geographically complete coarse file', async () => {
  const { w } = await boot();
  const { makeGisDatasets } = await import('../js/gis-datasets.js');
  const { makeGisAtlas } = await import('../js/gis-atlas.js');
  const base = 'https://fixtures.test/stac', type = 'image/tiff; application=geotiff; profile=cloud-optimized';
  const bbox = [131, 38, 132, 39];
  const item = (id, datetime, bands) => ({
    id, bbox, properties: { datetime: null, start_datetime: '2024-01-01T00:00:00Z', end_datetime: '2024-12-31T00:00:00Z' },
    assets: { data: { href: 'https://fixtures.test/' + id + '.tif', type, datetime, ...bands } },
  });
  const instant = '2024-04-12T12:00:00Z';
  const coarse = item('coarse', instant);
  const later = item('later', '2024-10-12T12:00:00Z');
  const inherited = item('fine', instant, { 'raster:scale': 0.1, 'raster:offset': -30, nodata: 100100, unit: 'm', bands: [{ name: 'height' }] });
  const local = item('fine', instant, { bands: [{ name: 'height', 'raster:scale': 0.1, 'raster:offset': -30, nodata: 100100, unit: 'm' }] });
  const defaults = item('fine', instant);
  Object.assign(defaults.properties, { gsd: 10, unit: 'm', nodata: 100100, 'raster:scale': 0.1, 'raster:offset': -30 });
  let expected;
  const complete = item('fine', instant);
  for (const [first, second, full] of [[coarse, inherited, false], [local, coarse, false], [coarse, defaults, false], [coarse, complete, true], [complete, coarse, true]]) {
    const data = makeGisDatasets();
    const layers = { acquireFields: () => ['bounds', 'width', 'height'] };
    const atlas = makeGisAtlas({ data, layers, warp: w.IntMapGisWarp, crs: w.IntMapGisCrs });
    const files = {
      '/coarse.tif': server(buildCog(null, { x0: 130, y0: 40, px: 0.04 })),
      '/fine.tif': server(buildCog(null, { x0: 130, y0: 40, px: 0.01 })),
    };
    const prevFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname;
      if (path === '/stac/collections/imagery') return Response.json({ id: 'imagery' });
      if (path === '/stac/search') return Response.json({ features: [later, first], links: [{ rel: 'next', href: base + '/next' }] });
      if (path === '/stac/next') return Response.json({ features: [second] });
      assert.ok(files[path], 'a file from another observation date was accessed: ' + path);
      return files[path].fetch(url, init);
    };
    try {
      await atlas.remote({ action: 'add', kind: 'stac', url: base, id: 'test-stac' });
      const result = await atlas.remote({ action: 'acquire', ref: 'test-stac/imagery', bounds: bbox, time: '2024-04-12', width: 100, height: 100,
        ...(second === defaults && { maxGsd: 20 }) });
      if (full) {
        assert.equal(result.datasets.length, 1, JSON.stringify(result.parts?.map(p => [p.item, p.state.analysis])));
        assert.equal(result.coverage.completeness, 'all');
      }
      const dataset = result.datasets.map(data.get).find(ds => ds.provenance.observation.item === 'fine');
      assert.equal(dataset.provenance.observation.item, 'fine');
      assert.equal(dataset.provenance.observation.datetimeSource, 'asset');
      assert.equal(dataset.time.start, Date.parse(instant));
      assert.equal(dataset.provenance.coverage.resolution.meets, true);
      if (full) continue;
      assert.equal(dataset.bands[0].unit, 'm');
      assert.equal(dataset.bands[0].measurementSource.stac.unit, second === inherited ? 'asset' : second === defaults ? 'item' : 'band');
      const values = Array.from(dataset.read(0));
      assert.ok(Number.isNaN(values[0]));
      assert.equal(values[1], 100101 * 0.1 - 30);
      if (expected) assert.deepEqual(values, expected);
      expected = values;
    } finally { globalThis.fetch = prevFetch; }
  }
});

test('a projected overview must satisfy the finest part of a broad window', async () => {
  const { w } = await boot();
  const { makeGisCog } = await import('../js/gis-cog.js');
  let want;
  const grid = { crs: 'EPSG:3857', width: 2, height: 2, affine: { x0: -2e7, y0: 2e7, dx: 2e7, dy: 2e7 },
    bands: [{ name: 'z' }],
    levelFor: options => {
      want = options;
      const level = options.dy >= 14000 ? 1 : 0;
      return { ok: true, level, dx: level ? 14000 : 7000, dy: level ? 14000 : 7000, meets: true };
    },
    levelAt: async () => ({ ok: true, grid: { bands: [{ name: 'z' }], readRegion: async () => ({ ok: true, region: {
      width: 2, height: 2, affine: { x0: -2e7, y0: 2e7, dx: 2e7, dy: 2e7 }, values: Float64Array.of(1, 1, 1, 1),
    } }) } }),
  };
  const cog = makeGisCog({ warp: w.IntMapGisWarp, crs: w.IntMapGisCrs, geotiff: { readUrl: async () => ({ ok: true, grid }) } });
  const result = await cog.readWindow('https://fixtures.test/mercator.tif', { bounds: [-1, 0, 1, 80], width: 10, height: 800 });
  assert.equal(result.ok, true, JSON.stringify(result.detail));
  assert.ok(want.dy >= 11131 && want.dy < 11133, String(want.dy));
  assert.equal(result.coverage.resolution.level, 0);
  assert.equal(result.coverage.resolution.requiredDy, want.dy);
});

test('⑤ a UTM file is read: only its tiles, on the right ground, and the central meridian is where UTM says', async () => {
  const { w, cog } = await boot();
  const X0 = 470000, Y0 = 4100000, PXM = 100;
  const bytes = buildCog([1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 32654], { x0: X0, y0: Y0, px: PXM });
  const srv = server(bytes);
  const win = [140.8, 36.7, 141.0, 36.9], width = 40, height = 40;
  const r = await cog.readWindow(URL_OK, { bounds: win, width, height, fetch: srv.fetch });
  assert.equal(r.ok, true, JSON.stringify(r.why) + JSON.stringify(r.detail));
  assert.ok(srv.sent < bytes.length, 'the whole projected file was downloaded');
  const cells = r.raster.read(0), pxL = (win[2] - win[0]) / width, pxT = (win[3] - win[1]) / height;
  let checked = 0;
  for (let j = 0; j < height; j += 5) for (let i = 0; i < width; i += 5) {
    const v = cells[j * width + i];
    assert.ok(Number.isFinite(v), 'hole at ' + i + ',' + j);
    const { x, y } = decode(v);
    const ll = w.IntMapGisCrs.toWgs84(X0 + (x + 0.5) * PXM, Y0 - (y + 0.5) * PXM, 'EPSG:32654');
    assert.ok(Math.abs(ll[0] - (win[0] + (i + 0.5) * pxL)) < 0.002, 'column ' + i + ' is from the wrong ground');
    assert.ok(Math.abs(ll[1] - (win[3] - (j + 0.5) * pxT)) < 0.002, 'row ' + j + ' is from the wrong ground');
    checked++;
  }
  assert.ok(checked > 40);
  for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
    const [x, y] = w.IntMapGisCrs.fromWgs84(win[0] + (col + 0.5) * pxL, win[3] - (row + 0.5) * pxT, 'EPSG:32654');
    const expected = Math.floor((x - X0) / PXM) + 1000 * Math.floor((Y0 - y) / PXM);
    assert.equal(cells[row * width + col], expected, 'original pixel at ' + col + ',' + row);
  }
  assert.equal(r.coverage.completeness, 'all');
  assert.equal(r.source.fileBoundsCrs, 'EPSG:32654');

  /* the independent witness: a window 0.02° wide on the central meridian reads eastings near 500000 */
  const mid = await cog.readWindow(URL_OK, { bounds: [140.99, 36.7, 141.01, 36.8], width: 10, height: 10, fetch: srv.fetch });
  assert.equal(mid.ok, true, JSON.stringify(mid.why));
  const m = mid.raster.read(0);
  for (let i = 0; i < m.length; i += 7) {
    assert.ok(Number.isFinite(m[i]));
    const easting = X0 + (decode(m[i]).x + 0.5) * PXM;
    assert.ok(Math.abs(easting - 500000) < 1500, 'easting ' + easting + ' is not on the central meridian');
  }

  /* a window past the file is partial, and the outside is NaN */
  const edge = await cog.readWindow(URL_OK, { bounds: [141.1, 36.7, 141.6, 36.9], width: 50, height: 20, fetch: srv.fetch });
  assert.equal(edge.ok, true, JSON.stringify(edge.why));
  assert.equal(edge.coverage.completeness, 'partial');
  assert.ok(Number.isNaN(edge.raster.read(0)[49]));
});
