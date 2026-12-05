import assert from 'node:assert/strict';
import test from 'node:test';
import { importModule } from './helpers/import-module.mjs';

async function queryFor(...datasets) {
  const pick = () => Object.assign((value) => value, { arr: (values) => values[0] });
  const { atlasQuery } = await importModule('js/atlas-query.js', {
    globals: { window: { IntMapData: { list: () => datasets, versionOf: () => 'v1' } } },
    mocks: { 'js/lang-registry.js': { IntMapLang: { pick, pickArgs: () => ((...args) => args) } } },
  });
  return atlasQuery({ lang: 'en' });
}

test('Atlas query keeps acquisition coverage and stale state beside a completed local scan', async () => {
  const coverage = { completeness: 'sample', reason: 'limit', count: 2, available: 100000 };
  const stale = { why: 'input-changed', since: 10 };
  const features = [{ properties: { code: 'A' } }, { properties: { code: 'B' } }];
  const api = await queryFor({ id: 'input', title: 'Observed data', count: 2, fields: [{ name: 'code', type: 'text' }],
    stale, provenance: { coverage }, features: () => features, attributeRows: (from, count) => features.slice(from, from + count) });
  const answer = await api.answer({ from: 'input', show: ['code'] }, { pin: false });
  assert.equal(answer.ok, true);
  const res = answer.result;
  assert.equal(res.matched, 2);
  assert.equal(res.completeRows, false);
  assert.equal(res.processingComplete, true);
  assert.equal(res.partialSources.join(','), 'input');
  const source = answer.compact.datasetSources[0];
  assert.equal(source.version, 'v1');
  assert.equal(source.coverage.available, 100000);
  assert.equal(source.stale.why, 'input-changed');
  const html = String(answer.html);
  assert.match(html, /Source coverage is partial/);
  assert.match(html, /earlier input version/);
  assert.match(html, /Observed data 2 source records/);
  assert.doesNotMatch(html, /100,?000 source records/);
});

test('an old join source cannot prove that a nearby row is absent', async () => {
  const point = (id, longitude, stale) => ({
    id, title: id, count: 1, stale, fields: [], features: () => [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [longitude, 0] }, properties: { name: id } },
    ],
  });
  const api = await queryFor(point('candidate', 10), point('target', 20, { why: 'input-changed' }));
  const res = await api.run({ from: 'candidate', near: { of: 'target', withinKm: 5, require: false } });
  assert.equal(res.matched, 0);
  assert.equal(res.completeRows, false);
  assert.equal(res.datasetSources.find((source) => source.id === 'target').stale.why, 'input-changed');
});

test('an explicit attribute query uses row slices without reading feature geometry', async () => {
  let reads = 0;
  const features = Array.from({ length: 10000 }, (_, id) => ({
    id, properties: { code: String(id) },
    get geometry() { reads++; throw new Error('attribute-only query opened geometry'); },
  }));
  const api = await queryFor({ id: 'input', title: 'Rows', count: features.length, fields: [{ name: 'code', type: 'text' }],
    features: () => features, attributeRows: (from, count) => features.slice(from, from + count) });
  const res = await api.run({ from: 'input', show: ['code'], where: [{ col: 'code', op: '==', value: '9999' }], limit: 1 });
  assert.equal(res.matched, 1);
  assert.equal(res.rows[0].v.code, '9999');
  assert.equal(reads, 0);
});

test('spilled GIS storage serves attribute-only and coordinate queries', async () => {
  const { data } = await runtime();
  const { makeChunkStore, memoryBackend } = await import('../js/gis-packed.js');
  const backend = memoryBackend();
  const get = backend.get.bind(backend);
  let reads = 0;
  backend.get = (...args) => { reads++; return get(...args); };
  globalThis.IntMapGisScale = { residentBytes: 1, backend };
  const store = makeChunkStore();
  try {
    for (const [i, code] of ['A', 'B'].entries()) {
      store.addFeatures([{ ...row({ code }), geometry: { type: 'Point', coordinates: [14 + i, 52] } }]);
      await store.settle();
    }
    const ds = data.add({ id: 'packed', chunked: store });
    assert.throws(() => ds.features(), { why: 'chunk-spilled' });
    const api = await queryFor(ds);
    const attrs = await api.run({ from: ds.id, show: ['code'] });
    assert.equal(attrs.rows.map((r) => r.v.code).join(','), 'A,B');
    assert.equal(reads, 0);
    const locations = await api.run({ from: ds.id, show: ['lng'] });
    assert.equal(locations.rows.map((r) => r.v.lng).join(','), '14,15');
    assert.equal(reads, 1);
  } finally {
    await store.dispose();
    delete globalThis.IntMapGisScale;
  }
});

test('GIS filters compare unsafe integer identifiers exactly and honor explicitly text fields', async () => {
  const gis = await runtime();
  const ds = gis.data.add({ features: [
    row({ code: '9007199254740992', text: '11' }),
    row({ code: '9007199254740993', text: '11.0' }),
  ] });
  assert.equal(gis.data.declareField(ds.id, 'text', { type: 'text' }).ok, true);
  for (const [field, value] of [['code', '9007199254740992'], ['text', '11']]) {
    const result = await gis.ops.run({ op: 'filter', inputs: [ds.id], params: { where: [{ field, op: 'in', value: [value] }] } });
    assert.equal(result.ok, true, result.why);
    assert.deepEqual(result.dataset.features().map((f) => f.properties.code), ['9007199254740992']);
  }
});

test('same-name join statements follow the contributing input and its quantity after save', async () => {
  const gis = await runtime();
  const left = gis.data.add({ features: [row({ key: 'A', mass: 2 })],
    fieldStatements: { mass: { unit: 'kg', unitStated: 'source', unitFrom: 'left-source' } } });
  const right = gis.data.add({ features: [row({ key: 'A', mass: 500 })],
    fieldStatements: { mass: { unit: 'g', unitStated: 'source', quantity: { kind: 'extensive' }, quantityStated: 'source' } } });
  const result = await gis.ops.run({ op: 'join', inputs: [left.id, right.id],
    params: { leftField: 'key', rightField: 'key', prefix: 'r_' } });
  assert.equal(result.ok, true, result.why);
  const fields = new Map(result.dataset.fields.map((field) => [field.name, field]));
  assert.equal(fields.get('mass').unit, 'kg');
  assert.equal(fields.get('r_mass').unit, 'g');
  assert.equal(fields.get('r_mass').quantity.kind, 'extensive');
  assert.equal(fields.get('r_mass').unitFrom, right.id);
  assert.deepEqual(result.dataset.provenance.outputFields.r_mass, {
    from: right.id, name: 'mass', version: gis.data.versionOf(right.id),
  });
  const saved = await gis.project.save('Column meaning');
  assert.equal(saved.ok, true, saved.why);
  const reopened = await runtime();
  const restored = await reopened.project.load(saved.id);
  assert.equal(restored.ok, true, JSON.stringify(restored));
  assert.equal(restored.failed.length, 0, JSON.stringify(restored));
  assert.equal(reopened.data.get(left.id).fields.find((field) => field.name === 'mass').unitFrom, 'left-source');
  assert.equal(reopened.data.get(result.dataset.id).fields.find((field) => field.name === 'r_mass').unit, 'g');
});

test('time windows use declared local time and reject DST gaps and folds without an offset', async () => {
  const gis = await runtime();
  const { toSpec } = await import('../js/atlas-table.js');
  const date = row({ stamp: '2026-12-04T09:00:00' });
  const floating = gis.data.add({ features: [date], time: { kind: 'instant', field: 'stamp' } });
  assert.equal(floating.timeRefused.why, 'time-unreadable');
  const built = toSpec({ rows: [date.properties], time: { kind: 'instant', field: 'stamp', timeZone: 'Asia/Tokyo' } });
  assert.equal(built.ok, true);
  const ds = gis.data.add(built.spec);
  assert.equal(gis.data.add(toSpec({ rows: [date.properties], time: '2026' }).spec).time.kind, 'constant');
  assert.equal(ds.time.timeZone, 'Asia/Tokyo');
  const result = await gis.ops.run({ op: 'timeWindow', inputs: [ds.id],
    params: { from: '2026-12-04T00:00:00Z', to: '2026-12-04T01:00:00Z' } });
  assert.equal(result.ok, true, result.why);
  assert.equal(result.dataset.count, 1);
  assert.equal(gis.data.momentOf('2026-03-08T02:30:00', 'America/New_York'), null);
  assert.equal(gis.data.momentOf('2026-11-01T01:30:00', 'America/New_York'), null);
  assert.equal(gis.data.momentOf('2026-11-01T01:30:00-04:00', 'America/New_York').start, Date.UTC(2026, 10, 1, 5, 30));
});

const projectStore = new Map();
async function runtime() {
  const { fakeIDB, installWindow } = await import('./helpers/geo-shared.mjs');
  const w = installWindow();
  w.indexedDB = globalThis.indexedDB = fakeIDB(projectStore);
  const { makeGisDatasets } = await import('../js/gis-datasets.js');
  const { makeGisOps } = await import('../js/gis-ops.js');
  const { makeGisProject } = await import('../js/gis-project.js');
  const data = w.IntMapData = makeGisDatasets();
  const ops = w.IntMapGisOps = makeGisOps();
  const project = w.IntMapGisProject = makeGisProject();
  return { data, ops, project };
}
function row(properties) { return { type: 'Feature', properties, geometry: null }; }
