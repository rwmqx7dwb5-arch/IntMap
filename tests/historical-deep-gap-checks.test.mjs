import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { setTimeout as realSetTimeout } from 'node:timers';
import { test } from 'node:test';
import vm from 'node:vm';
import { ADMIN_PAINT } from '../js/border-style.js';
import { account } from '../js/data-governance.js';
import { ringMarkerForBundle } from '../scripts/build-border-coast.mjs';
import { loadDoor, tileRecord } from '../scripts/build-hist-tiles.mjs';
import { IntMapRefData } from '../js/reference-data.js';
import { GOVERNANCE } from '../scripts/histrecon/districts/governance.mjs';
import { HIST_ADMIN_GAP_RECORDS, HIST_ADMIN_GAPS } from '../js/border-coast.js';
import * as provenance from '../js/border-provenance.js';
import { check as checkProvenance } from '../scripts/build-border-provenance.mjs';
import { importModule } from './helpers/import-module.mjs';
import { clockStub } from './helpers/clock-stub.mjs';

const DEEP = HIST_ADMIN_GAP_RECORDS.find((record) => record.tier === 2);
const VILLAGES = HIST_ADMIN_GAP_RECORDS.find((record) => record.tier === 3);
const ring = (x) => [[x, 45], [x + 1, 45], [x + 1, 46], [x, 46], [x, 45]];
const inlandCounty = [[155, 45], [156, 45], [156, 45.5], [156, 46], [155, 46], [155, 45]];
const row = (name, level, i, source) => [name, level, 1900, 1, 1, 1945, 9, 1, [[i]], { en: name }, source];
const bundle = (levels, rings, feats, extra = {}) =>
  ({ v: 1, since: 1, levels, rings, feats, dateSemantics: 'exclusive-end', ...extra });
const books = new Map([
  ['data/hist-admin1.js', ['__HISTADM1', bundle([3, 4], [ring(140)], [row('First tier', 4, 0, 101)])]],
  ['data/hist-admin2.js', ['__HISTADM2', bundle([5, 6], [ring(141)], [row('OHM county', 6, 0, 201)])]],
  ['data/hist-admin3.js', ['__HISTADM3', bundle([7], [ring(142)], [row('Third tier', 7, 0, 301)])]],
  [DEEP.file, [DEEP.global, bundle([6], [ring(151), inlandCounty], [
    [...row('Island county', 6, 0, 'recon:deep-test'), 'island', 'JPN'],
    [...row('County with one land line', 6, 1, 'recon:deep-test'), 'combined', 'JPN'],
  ], { boundaryPolicy: 'shared-land-edges', src: 'Test historical boundary source', dates: { 0: { start: { raw: '1900', precision: 'year' } } } })]],
  [VILLAGES.file, [VILLAGES.global, bundle([7], [ring(149)], [
    [...row('Historical village', 7, 0, 'recon:deep-village-test'), 'village', 'JPN'],
  ], { boundaryPolicy: 'shared-land-edges', src: 'Test historical municipality source' })]],
]);
const plain = (data) => JSON.parse(JSON.stringify(data));
const fetch = async (url) => {
  const book = books.get(String(url).replace(/^.*\/data\//, 'data/'));
  return book ? new Response('window.' + book[0] + '=' + JSON.stringify(book[1]) + ';') : new Response('', { status: 404 });
};

async function harness() {
  const sources = new Map(), layers = new Map(), events = new Map();
  const win = { addEventListener() {}, IntMapMemBudget: { maySpeculate: () => false } };
  win.window = win;
  win.IntMapFetchWithin = { clockFor() {}, async readWithin(url, _clock, _init, options) {
    const response = await fetch(url);
    return options?.bytes ? { ok: response.ok, status: response.status, bytes: await response.arrayBuffer() }
      : { ok: response.ok, status: response.status, text: await response.text() };
  } };
  let marks;
  const doc = {
    getElementById: () => ({ checked: true, closest: () => null }),
    createElement: () => ({ style: {} }),
    head: { appendChild: (element) => queueMicrotask(() => {
      if (!marks) { element.onerror(); return; }
      win.__IMBCOAST = marks;
      element.onload();
    }) },
  };
  const ge = {
    hasRenderer: () => true, ready: () => true,
    camera: { getZoom: () => 9, getBounds: () => null },
    coords: { queryRenderedFeatures: () => [] },
    events: { on: (event, fn) => { if (!events.has(event)) events.set(event, []); events.get(event).push(fn); }, once() {}, off() {} },
    layers: {
      hasSource: (id) => sources.has(id), addSource: (id, spec) => sources.set(id, spec.data),
      setSourceData: (id, data) => { if (sources.has(id)) sources.set(id, data); },
      removeSource: (id) => sources.delete(id),
      has: (id) => layers.has(id), add: (spec) => layers.set(spec.id, spec), remove: (id) => layers.delete(id),
      getLayout: (id, key) => layers.get(id)?.layout?.[key],
      setLayout: (id, key, value) => { if (layers.has(id)) layers.get(id).layout[key] = value; },
      setFilter() {},
    },
  };
  const later = (fn, ms) => realSetTimeout(fn, ms).unref();
  const globals = { window: win, document: doc, navigator: {}, fetch, setTimeout: later, clearTimeout };
  const browser = vm.createContext({ ...globals, Response, TextDecoder, URL });
  for (const name of ['hist-scale', 'hist-bundles', 'label-scale']) {
    vm.runInContext(readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8'), browser);
  }
  const coast = await importModule('js/border-coast.js', { globals });
  let reader;
  const { timeAdmin1 } = await importModule('js/time-admin1.js', { globals, mocks: {
    'js/border-coast.js': coast,
    'js/border-provenance.js': { ...provenance, registerReader: (value) => { reader = value; } },
    'js/geo-engine.js': { IntMapGeoEngine: ge },
    'js/chronos.js': { IntMapTime: clockStub({ on() {}, min: 1 }) },
    'js/lang-registry.js': { IntMapLang: { htmlTag: () => 'en', pickArgs: () => ((...args) => args), pick: () => ({ arr: (values) => values[0] }) } },
    'js/hist-admin-changes.js': { loadAdminChanges: async () => null },
  } });
  const app = timeAdmin1({ canDraw: () => true, lang: 'en', isMobile: () => true });
  return { app, reader, publishMarks: (value) => { marks = value; return coast.IntMapBorderCoast.load(); }, layers, sources };
}

test('a dated second-tier gap owns its labels, click, source and land strokes', async () => {
  assert.ok(!HIST_ADMIN_GAPS.includes(DEEP), 'first-level consumers keep their own records');
  const { app, reader, publishMarks, layers, sources } = await harness();
  try {
    const when = new Date(1924, 5, 15);
    app._go(when);
    for (let i = 0; i < 100 && !sources.get('imta3-src')?.features.length; ++i) await setImmediate();
    assert.ok(sources.get('imta3-src')?.features.length, 'the date is rendered at all visible depths');
    assert.equal(layers.get('imta2-gap-line').minzoom, 6);
    assert.equal(layers.get('imta3-gap-line').minzoom, 8);
    assert.deepEqual(layers.get('imta2-gap-line').paint, ADMIN_PAINT(2));

    const labels = sources.get('imta2-src');
    const county = labels.features.find((f) => f.properties.NAME === 'Island county');
    assert.ok(county, 'the normal second-tier label source receives the gap row');
    assert.equal(county.properties._tier, 'a2');
    assert.equal(county.properties._lvl, 6);
    assert.equal(county.properties.dates.start.precision, 'year');
    assert.deepEqual(plain(app.geomAt(county.properties)), { type: 'Polygon', coordinates: [ring(151)] });
    assert.equal(app.idAt(county.properties), null, 'a gap row must not fetch an unrelated OHM relation');
    const third = sources.get('imta3-src').features[0];
    assert.equal(app.idAt(third.properties), 301, 'a3 and a1 use distinct relation lookups even at the same row index');
    assert.deepEqual(plain(app.geomAt(third.properties)), { type: 'Polygon', coordinates: [ring(142)] });
    const village = sources.get('imta3-src').features.find((f) => f.properties.NAME === 'Historical village');
    assert.equal(village.properties._lvl, 7);
    assert.equal(app.idAt(village.properties), null);
    assert.deepEqual(plain(app.geomAt(village.properties)), { type: 'Polygon', coordinates: [ring(149)] });

    const sourceStatus = [];
    const found = await reader.queryAt({ lng: 151.5, lat: 45.5 }, 0, when, sourceStatus);
    assert.deepEqual(found.sides.map((s) => [s.name, s.level, s.gap?.file, s.index?.i]),
      [['Island county', 6, DEEP.file, 0]]);
    assert.ok(sourceStatus.some((s) => s.file === DEEP.file && s.status === 'read'));
    const villageSource = await reader.queryAt({ lng: 149.5, lat: 45.5 }, 0, when, []);
    assert.deepEqual(villageSource.sides.map((s) => [s.name, s.level, s.gap?.file, s.index?.i]),
      [['Historical village', 7, VILLAGES.file, 0]]);

    const lines = () => plain(sources.get('imta2-gap-src').features.map((f) => f.geometry));
    assert.deepEqual(plain(sources.get('imta2-ln-src').features.map((f) => f.geometry)),
      [{ type: 'LineString', coordinates: ring(141) }], 'OHM fallback owns only the OHM row');
    assert.deepEqual(lines(), [], 'the boundary policy withholds outlines while marks are pending');
    assert.deepEqual(plain(sources.get('imta3-gap-src').features), []);
    await publishMarks({ sets: { [DEEP.set]: { draw: [0, [[1, 3]]] }, [VILLAGES.set]: { draw: [0] } } });
    assert.deepEqual(plain(sources.get('imta3-gap-src').features), []);
    assert.deepEqual(lines(), [{ type: 'LineString', coordinates: inlandCounty.slice(1, 4) }]);
    assert.equal(sources.get('imta2-src'), labels, 'late coast marks only change strokes');
  } finally {
    app._clear();
  }
});


test('tiled and whole worker heads preserve identical boundary policy metadata', async () => {
  const packer = loadDoor();
  const mainFile = 'data/hist-admin2.js';
  const legacy = { file: 'data/fixture-legacy-gap.js', global: '__TESTLEGACYGAP' };
  const [mainGlobal, mainData] = books.get(mainFile);
  const [, deepData] = books.get(DEEP.file);
  const records = [
    [mainFile, mainGlobal, mainData], [DEEP.file, DEEP.global, deepData],
    [legacy.file, legacy.global, bundle([6], [ring(144)], [row('Legacy', 6, 0, 'legacy')])],
  ];
  const inputs = records.map(([file, global, data]) => ({
    file: file.slice(5), global, bytes: Buffer.from('window.' + global + '=' + JSON.stringify(data) + ';'),
  }));
  const dirs = await Promise.all(inputs.map(async (input) => (await tileRecord(packer, input)).index));
  const [main, ...gaps] = inputs.map(({ global, bytes }) => ({ global, bytes: Uint8Array.from(bytes).buffer }));
  const whole = await packer.histJob({}, { op: 'open', ...main, gaps }, () => {});
  const tiled = await packer.histJob({}, { op: 'openTiled', global: mainGlobal, dirs }, () => {});
  assert.deepEqual(plain(tiled.gapPools), plain(whole.gapPools));
  assert.equal(tiled.gapPools[0].boundaryPolicy, 'shared-land-edges');
  assert.ok(!Object.hasOwn(tiled.gapPools[1], 'boundaryPolicy'));
});

test('the provenance gate requires each deep gap source to be indexed by its own rows', () => {
  const g = provenance.PROVENANCE_INDEX.gaps;
  const indexes = new Map(Object.values(provenance.PROVENANCE_INDEX)
    .map((file) => [file, { v: 1, src: 'Historical fixture', sets: {} }]));
  const records = new Map([DEEP, VILLAGES].map((entry) => [entry.file, books.get(entry.file)]));
  const read = (file) => {
    const book = records.get(file);
    return book ? 'window.' + book[0] + '=' + JSON.stringify(book[1]) + ';' : JSON.stringify(indexes.get(file));
  };
  const has = (file) => records.has(file) || indexes.has(file);
  assert.deepEqual(checkProvenance(read, has), [DEEP, VILLAGES].map((entry) => g + ' does not index ' + entry.file));
  for (const [file, [, record]] of records) {
    indexes.get(g).sets[file] = { rows: record.feats.map((f) => [provenance.rowKey(f), ...f.slice(10)]) };
  }
  assert.deepEqual(checkProvenance(read, has), []);
});

test('district and village sources keep their own licences and visible credits', () => {
  const sources = IntMapRefData.dataSources;
  const licenses = (record) => GOVERNANCE[record.file].upstreams.filter((u) => u.creditRequired);
  const county = licenses(DEEP), village = licenses(VILLAGES);
  assert.deepEqual(county.map((u) => u.licence), ['ODbL 1.0', 'ODbL 1.0']);
  assert.deepEqual(village.map((u) => u.licence), ['CC BY 4.0']);
  for (const u of [...county, ...village]) {
    const row = sources.find((r) => r.n === u.paidBy);
    assert.ok(row?.credit && row.cite, u.paidBy);
    assert.equal(row.lic, u.licence);
    assert.equal(row.licUrl, u.licenceUrl);
  }
  const karafuto = HIST_ADMIN_GAP_RECORDS.find(({ file }) => file.endsWith('karafuto-a2.js'));
  const archive = GOVERNANCE[karafuto.file].upstreams.find((u) => u.publisher === 'National Archives of Japan');
  assert.ok(sources.some((r) => r.n === archive.paidBy && r.u === archive.url));
  assert.equal(archive.licence, undefined);

  for (const [file, declaration] of Object.entries(GOVERNANCE)) {
    const record = HIST_ADMIN_GAP_RECORDS.find((candidate) => candidate.file === file);
    assert.ok(record, file);
    const browser = { window: {} };
    vm.runInNewContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), browser);
    const shipped = plain(browser.window[record.global]);
    assert.equal(Object.keys(shipped)[0], 'gov', file);
    assert.deepEqual(shipped.gov, declaration, file);
    assert.deepEqual(account(shipped).undeclared, [], file);
    assert.equal(shipped.gov.quality.rows, shipped.feats.length, file);
    const credit = sources.find((row) => row.n === shipped.gov.paidBy);
    assert.ok(credit?.credit && credit.cite, file);
    assert.equal(credit.lic, shipped.gov.licence, file);
    assert.equal(credit.licUrl, shipped.gov.licenceUrl, file);
  }
});

test('gazetted Western Australian road districts switch tiers at federation and retain their verified boundary edges', async () => {
  const records = HIST_ADMIN_GAP_RECORDS.filter(({ file }) => /hist-admin-recon-western-australia-a[12]\.js$/u.test(file));
  assert.deepEqual(records.map(({ tier }) => tier), [1, 2]);
  assert.ok(HIST_ADMIN_GAPS.includes(records[0]));
  assert.ok(!HIST_ADMIN_GAPS.includes(records[1]));
  const packer = loadDoor();
  const bundles = await Promise.all(records.map(async ({ file, global }) => {
    const bytes = readFileSync(new URL('../' + file, import.meta.url));
    const browser = { window: {} };
    vm.runInNewContext(bytes.toString(), browser);
    const data = plain(browser.window[global]);
    const tiled = (await tileRecord(packer, { file: file.slice(5), global, bytes })).index;
    const worker = await packer.histJob({}, { op: 'openTiled', global, dirs: [tiled] }, () => {});
    assert.ok(worker);
    assert.equal(data.boundaryPolicy, 'shared-land-edges');
    const marker = ringMarkerForBundle(data);
    assert.equal(Object.keys(data.landEdgeMarks).length, 4);
    for (const [index, edges] of Object.entries(data.landEdgeMarks)) {
      assert.ok(Array.isArray(edges));
      assert.deepEqual(marker(+index), edges);
      const marked = edges.reduce((total, [from, to]) => total + to - from, 0);
      assert.ok(marked < data.rings[index].length - 1, 'the recorded lines leave distinct coastline edges');
    }
    return data;
  }));
  const ymd = ([year, month, day]) => year * 10000 + month * 100 + day;
  const on = (bundle, day) => bundle.feats.filter((row) => ymd(row.slice(2, 5)) <= day && day < ymd(row.slice(5, 8)));
  for (const [date, tier1, tier2] of [
    [19000503, 0, 0], [19000504, 2, 0], [19000524, 2, 0], [19000525, 4, 0], [19000615, 4, 0],
    [19001231, 4, 0], [19010101, 0, 4], [19020221, 0, 4], [19050331, 0, 3],
  ]) assert.deepEqual(bundles.map((data) => on(data, date).length), [tier1, tier2], String(date));
  assert.deepEqual(bundles.map((data) => [...new Set(data.feats.map((row) => row[1]))]), [[4], [6]]);
  const [colony, state] = bundles;
  const shape = (data, row) => row[8].map((poly) => poly.map((i) => data.rings[i]));
  const federalRows = on(state, 19010101);
  for (const road of on(colony, 19001231)) {
    const sameRoad = federalRows.find((row) => row[11] === road[11]);
    assert.ok(sameRoad, road[11]);
    assert.deepEqual(shape(colony, road), shape(state, sameRoad));
  }
  const southPerth = (date) => on(state, date).find((row) => row[11].startsWith('AUS:WA:south-perth:'));
  const road = southPerth(19020220);
  const town = southPerth(19020221);
  assert.ok(road[11].endsWith(':road-district'));
  assert.ok(town[11].endsWith(':municipality'));
  assert.deepEqual(shape(state, road), shape(state, town));
  for (const { file } of records) {
    const coast = GOVERNANCE[file].upstreams.find((source) => source.creditRequired);
    const credit = IntMapRefData.dataSources.find((row) => row.n === coast.paidBy);
    assert.ok(credit?.credit && credit.cite);
    assert.equal(credit.lic, coast.licence);
    assert.equal(credit.licUrl, coast.licenceUrl);
  }
});

const west = [[1, 2], [2, 2], [2, 2.5], [2, 3], [1, 3], [1, 2]];
const east = [[2, 2], [3, 2], [3, 3], [2, 3], [2, 2.5], [2, 2]];
const exampleRow = (id, polygons, from = 1900, to = 1945, level = 6) =>
  [id, level, from, 1, 1, to, 1, 1, polygons, { en: id }, 'fixture', id, 'X'];
function landMarks(rings, feats) {
  const marker = ringMarkerForBundle({ boundaryPolicy: 'shared-land-edges', rings, feats });
  return rings.map((_, i) => marker(i));
}

test('shared land marks retain complete noded borders without tracing isolated or duplicate coasts', () => {
  const distinctIsland = ring(9);
  const copy = ring(11);
  const retraced = [[20, 0], [21, 0], [21, 1], [21, 0], [21, 0], [22, 0], [22, 2], [20, 2], [20, 0]];
  const nextToRetrace = [[21, 0], [21, 1], [20.5, 1], [20.5, 0], [21, 0]];
  const rings = [west, east, distinctIsland, copy, copy.slice().reverse(), retraced, nextToRetrace];
  const rows = rings.map((_, i) => exampleRow('unit-' + i, [[i]]));
  assert.deepEqual(landMarks(rings, rows), [[[1, 3]], [[3, 5]], 0, 0, 0, 0, 0]);
  const original = ringMarkerForBundle({ rings }, { inlandKm: () => Infinity }, 6);
  assert.equal(original(2), 1, 'the legacy inland rule is unchanged for other bundles');
});

test('a same-level enclave shares a land border with the hole around it', () => {
  const host = [[10, 44], [15, 44], [15, 49], [10, 49], [10, 44]];
  const enclave = [[11, 45], [12, 45], [12, 46], [11, 46], [11, 45]];
  assert.deepEqual(landMarks([host, enclave, enclave.slice().reverse()], [
    exampleRow('host', [[0, 1]]), exampleRow('enclave', [[2]]),
  ]), [0, 1, 1]);
});

test('shared edges require same-level neighbours that cover the marked row in time', () => {
  assert.deepEqual(landMarks([west, east], [exampleRow('west', [[0]], 1910, 1940), exampleRow('east', [[1]], 1920, 1930)]),
    [0, [[3, 5]]], 'only the side in force for the whole validated interval can use a static mark');
  assert.deepEqual(landMarks([west, east], [exampleRow('west', [[0]], 1900, 1920), exampleRow('east', [[1]], 1910, 1930)]),
    [0, 0], 'a partially shared interval cannot be represented by either static mark');
  assert.deepEqual(landMarks([west, east], [exampleRow('west', [[0]], 1900, 1920), exampleRow('east', [[1]], 1920, 1930)]), [0, 0]);
  assert.deepEqual(landMarks([west, east], [exampleRow('west', [[0]]), exampleRow('east', [[1]], 1900, 1945, 7)]), [0, 0]);
  assert.deepEqual(landMarks([west, east], [exampleRow('same unit', [[0]]), exampleRow('same unit', [[1]])]), [0, 0]);
  assert.deepEqual(landMarks([west, east], [
    exampleRow('west', [[0]], 1900, 1930), exampleRow('origin', [[1]], 1900, 1920), exampleRow('successor', [[1]], 1920, 1930),
  ]), [[[1, 3]], [[3, 5]]], 'successive jurisdictions can cover a continuing neighbour without a gap');
  assert.deepEqual(landMarks([west, east], [
    exampleRow('west', [[0]], 1900, 1920), exampleRow('west', [[0]], 1930, 1940), exampleRow('east', [[1]], 1900, 1920),
  ]), [0, [[3, 5]]], 'the same pooled ring cannot inherit a boundary through an unmatched reuse');
});

test('verified marks override only their own pooled ring and invalid marks are rejected', () => {
  const rings = [west, east, ring(8), ring(10)];
  const feats = rings.map((_, i) => exampleRow('unit-' + i, [[i]]));
  const marker = (landEdgeMarks) => ringMarkerForBundle({
    boundaryPolicy: 'shared-land-edges', rings, feats, landEdgeMarks,
  });
  const mark = marker({ 0: 0, 2: [[1, 3]], 3: 1 });
  assert.deepEqual(rings.map((_, i) => mark(i)), [0, [[3, 5]], [[1, 3]], 1]);

  for (const key of ['01', '-1', '2e0', '0.5', '4']) {
    assert.throws(() => marker({ [key]: 0 }), /landEdgeMarks.*ring index/);
  }
  for (const value of [2, null, [], [[1]], [[1, 2, 3]], [[0.5, 2]], [[1, 1]], [[3, 5]],
    [[2, 3], [0, 1]], [[0, 2], [1, 3]], [[0, 2], [2, 3]]]) {
    assert.throws(() => marker({ 2: value }), /landEdgeMarks.*ring 2/);
  }
  assert.throws(() => marker([0]), /landEdgeMarks.*object/);
});
