import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ||= globalThis;
const { makeAtlasMapCompose } = await import('../js/atlas-map-compose.js');
const { makeGisDatasets } = await import('../js/gis-datasets.js');
const { makeAtlasSchemas } = await import('../js/atlas-schemas.js');

const coordinates = [[[17, 42], [17.2, 42.4]], [[17.2, 42.4], [17.4, 42.5], [17.8, 42.6], [18, 42]]];
const geometry = { type: 'MultiLineString', coordinates };
const makeLine = (id, way, geom = geometry, values = {}) => ({
  type: 'Feature', id, geometry: geom,
  properties: { direction_id: way, shape_id: id, route_id: 'regional-5', shapeBasis: 'published', travelMode: 'RAIL', ...values },
});
const lines = [
  makeLine('northbound', 1),
  makeLine('southbound', 0, { type: 'MultiLineString', coordinates: coordinates.toReversed().map((part) => part.toReversed()) }),
  { type: 'Feature', id: 'station-row', geometry: { type: 'Point', coordinates: [17, 42] }, properties: { route_id: 'regional-5', direction_id: 1 } },
];
const sourceUrl = 'https://example.org/publisher/lines.zip';
const items = [{ name: 'Kiln Junction' }, { name: 'Coastal Cross' }, { name: 'Quarry Corner' }];

function setup({ features = lines, rejectFirstWrite = false } = {}) {
  const datasets = makeGisDatasets();
  const source = datasets.add({ title: 'Regional rail', features, provenance: { url: sourceUrl, sha256: 'a'.repeat(64), licence: 'CC BY 4.0', updated: '2026-10-10' } });
  const layers = new Set(), visible = new Map();
  let data = null;
  let failWrite = rejectFirstWrite;
  let holdData = false;
  let reads = 0, acquisitions = 0, seaPaths = 0, seaChecks = 0;
  datasets.get = new Proxy(datasets.get, { apply(target, thisArg, args) { reads++; return Reflect.apply(target, thisArg, args); } });
  const engine = {
    layers: {
      hasSource: () => !!data, addSource: (_, info) => { data = info.data; },
      has: (id) => layers.has(id), add: (layer) => layers.add(layer.id),
      setVisible: (id, on) => { visible.set(id, on); }, isVisible: (id) => visible.get(id) !== false,
      setSourceData: (_, fc) => { if (failWrite) { failWrite = false; throw new Error('style reloading'); } if (!holdData) data = fc; },
      sourceData: () => data,
    },
    camera: { fitBounds: () => {}, getZoom: () => 4 },
    render: { canvas: () => ({}), claim: () => {} },
  };
  const C = makeAtlasMapCompose({ GE: () => engine, data: () => datasets,
    geocode: async (name) => ({ 'Kiln Junction': { lng: 17, lat: 42 }, 'Coastal Cross': { lng: 18, lat: 42 }, 'Quarry Corner': { lng: 17.6, lat: 42.55 }, 'Quarry Gap': { lng: 17.3, lat: 42.45 } })[name],
    dispatch: async () => { acquisitions++; throw new Error('must read the registered data'); },
    seaPath: async () => { seaPaths++; return { ok: false, reason: 'on_land' }; },
    seaCheck: () => { seaChecks++; return { ok: true, onSea: false }; },
  });
  return { C, source, datasets, holdData: () => { holdData = true; }, observed: () => ({ reads, acquisitions, seaPaths, seaChecks }), features: () => data.features.filter((f) => f.properties.t === 'rel') };
}

const route = (parts = {}) => ({ from: 1, to: 2, type: 'route', mode: 'rail', ...parts });

test('explicit land routing never uses the marine engine and schematic rail is marked as schematic', async () => {
  const { C, observed, features } = setup();
  const result = await C.run({ items, relations: [route({ via: [3] }), route({ basis: 'schematic' })] });
  assert.equal(result.exec.status, 'partial');
  assert.equal(result.exec.relationsDrawn, 1);
  assert.deepEqual(result.exec.relationsSkipped[0].next, { capability: 'routing.route', args: { from: 'Kiln Junction', to: 'Coastal Cross', via: ['Quarry Corner'], mode: 'transit', transitModes: ['RAIL'] } });
  assert.equal(features()[0].properties.shapeBasis, 'schematic');
  assert.equal(features()[0].properties.travelMode, 'rail');
  assert.deepEqual(observed(), { reads: 0, acquisitions: 0, seaPaths: 0, seaChecks: 0 });
});

test('a sourced revision is visible when verified even after the previous answer was turned off', async () => {
  const { C, source } = setup();
  const request = { items, relations: [route({ basis: 'source', source: { dataset: source.id, featureId: 'northbound' } })] };
  const old = await C.run(request, { turnId: 'older' });
  C.setVisible(false);
  const result = await C.run({ ...request, relations: [route({ ...request.relations[0], replaces: old.exec.relations[0].id })] }, { turnId: 'newer' });
  assert.equal(result.exec.relationsDrawn, 1);
  assert.equal(result.exec.relations[0].replaces, old.exec.relations[0].id);
  assert.equal(result.exec.relations[0].sourceFeatureId, 'northbound');
});

test('registered source selection paints the exact multipart line, with directed identity and provenance', async () => {
  const { C, source, datasets, observed, features } = setup();
  const r = await C.run({ items, relations: [route({ basis: 'source', via: [3], source: { dataset: source.id, properties: { route_id: 'regional-5', direction_id: 1 } } })] }, { turnId: 'sourced' });
  assert.equal(r.exec.status, 'ok');
  const [line] = features();
  const [receipt] = r.exec.relations;
  assert.deepEqual(line.geometry, geometry);
  assert.equal(line.properties.sourceId, source.id);
  assert.equal(line.properties.sourceVersion, datasets.versionOf(source.id));
  assert.equal(line.properties.sourceFeatureId, 'northbound');
  assert.equal(line.properties.sourceUrl, sourceUrl);
  assert.equal(line.properties.sourceLicence, 'CC BY 4.0');
  assert.equal(line.properties.sourceUpdated, '2026-10-10');
  assert.equal(line.properties.routeId, 'regional-5');
  assert.equal(line.properties.directionId, 1);
  assert.equal(line.properties.shapeId, 'northbound');
  assert.equal(line.properties.shapeBasis, 'published');
  assert.equal(line.properties.id, receipt.id);
  assert.equal(line.properties.routeRevision, receipt.routeRevision);
  assert.match(String(r.html), /https:\/\/example.org\/publisher\/lines.zip/);
  assert.deepEqual(observed(), { reads: 1, acquisitions: 0, seaPaths: 0, seaChecks: 0 });
});

test('a rendering failure reports prepared geometry and reuses it without reacquiring data', async () => {
  const { C, source, observed, features } = setup({ rejectFirstWrite: true });
  const request = { items, relations: [route({ source: { dataset: source.id, featureId: 'northbound' } })] };
  const first = await C.run(request, { turnId: 'recover' });
  assert.equal(first.exec.relationsDrawn, 0);
  assert.equal(first.exec.relationsPrepared[0].sourceFeatureId, 'northbound');
  assert.equal(features().length, 0);
  const second = await C.run(request, { turnId: 'recover' });
  assert.equal(second.exec.relationsDrawn, 1);
  assert.equal(second.exec.relations[0].routeRevision, 2);
  assert.deepEqual(features()[0].geometry, geometry);
  assert.deepEqual(observed(), { reads: 2, acquisitions: 0, seaPaths: 0, seaChecks: 0 });
});

test('selection rejects ambiguity, wrong direction, wrong geometry, and a stale registered version', async () => {
  const { C, source, features } = setup();
  const result = await C.run({ items, relations: [
    route({ source: { dataset: source.id, properties: { route_id: 'regional-5' } } }),
    route({ source: { dataset: source.id, featureId: 'southbound' } }),
    route({ source: { dataset: source.id, featureId: 'station-row' } }),
    route({ source: { dataset: source.id, featureId: 'northbound', version: 'not-this-version' } }),
  ] });
  assert.deepEqual(result.exec.relationsSkipped.map((relation) => relation.reason), ['source_ambiguous', 'source_endpoints_mismatch', 'source_geometry_mismatch', 'source_version_mismatch']);
  assert.equal(features().length, 0);
});

test('multipart rail gaps keep the observed pieces and the missing waypoint, and never claim a complete route', async () => {
  const gapped = { type:'MultiLineString', coordinates:[coordinates[0], coordinates[1].slice(1)] };
  const { C, source, features } = setup({ features:[makeLine('northbound', 1, gapped)] });
  const ref = { dataset: source.id, featureId: 'northbound' };
  const result = await C.run({ items, relations: [route({ via: ['Quarry Gap'], source: ref }), route({ mode: 'bus', source: ref })] });
  assert.deepEqual(result.exec.relationsSkipped.map((relation) => relation.reason), ['source_mode_mismatch']);
  assert.equal(result.exec.status, 'partial');
  const [relation] = result.exec.relations;
  assert.equal(relation.routeCoverage, 'partial');
  assert.deepEqual(relation.unverifiedVia, ['Quarry Gap']);
  assert.deepEqual(relation.unresolvedSegments.map(({ from, to }) => [from, to]), [[[17.2, 42.4], [17.4, 42.5]]]);
  assert.deepEqual(features()[0].geometry, gapped);
  assert.equal(features()[0].properties.dash, 0);
  assert.match(String(result.html), /available segments only/);
});

test('the source, rather than the request or vertex count, establishes the mode and geometry basis', async () => {
  const chord = { type:'LineString', coordinates:[[17, 42], [18, 42]] };
  const entry = (id, properties) => ({ type:'Feature', id, geometry:chord, properties });
  const { C, source, features } = setup({ features:[
    entry('untyped', {}),
    entry('road', { mode:'car', shapeBasis:'published' }),
    entry('linked', { tripId:'local', shapeBasis:'published' }),
    entry('approximate', { route_type:2, shapeBasis:'stop_sequence' }),
    { type:'Feature', id:'local', geometry:null, properties:{ kind:'trip', trip_id:'local', route_type:2 } },
  ] });
  const result = await C.run({ items, relations:['untyped', 'road', 'linked', 'approximate'].map((featureId) =>
    route({ source:{ dataset:source.id, featureId } })) });
  assert.deepEqual(result.exec.relationsSkipped.map((relation) => relation.reason), ['source_mode_unverified', 'source_mode_mismatch']);
  assert.deepEqual(result.exec.relations.map(({ shapeBasis, routeCoverage, sourceModeEvidence }) => [shapeBasis, routeCoverage, sourceModeEvidence]),
    [['published', 'complete', 'linked-service'], ['stop_sequence', 'approximate', 'feature']]);
  assert.deepEqual(features().map(({ geometry, properties }) => [geometry, properties.dash]), [[chord, 0], [chord, 1]]);
});

test('a previous line in the renderer cannot verify the current source-route revision', async () => {
  const { C, source, holdData, features } = setup();
  const request = { items, relations: [route({ source: { dataset: source.id, featureId: 'northbound' } })] };
  await C.run(request, { turnId: 'stale' });
  const oldId = features()[0].properties.id;
  holdData();
  const result = await C.run(request, { turnId: 'stale' });
  assert.equal(result.exec.status, 'partial');
  assert.equal(result.exec.relationsDrawn, 0);
  assert.equal(result.exec.relationsPrepared[0].routeRevision, 2);
  assert.equal(result.exec.relationsSkipped[0].reason, 'source_render_unobserved');
  assert.equal(features()[0].properties.id, oldId);
  assert.notEqual(result.exec.relationsPrepared[0].id, oldId);
});

test('the planner schema exposes the transport and registered data selector', () => {
  const relation = makeAtlasSchemas().schemaFor('map.compose').properties.relations.items.properties;
  assert.ok(relation.basis.enum.includes('source'));
  assert.equal(relation.mode.type, 'string');
  assert.deepEqual(relation.source.required, ['dataset']);
  assert.equal(relation.source.properties.properties.type, 'object');
});
