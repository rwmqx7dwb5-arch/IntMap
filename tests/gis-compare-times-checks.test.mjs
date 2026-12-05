import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeIDB, installWindow } from './helpers/geo-shared.mjs';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisOps } from '../js/gis-ops.js';
import { makeGisProject } from '../js/gis-project.js';
import { makeGisUnits } from '../js/gis-units.js';
import { makeGisExport } from '../js/gis-export.js';

async function boot(store) {
  const w = installWindow();
  w.indexedDB = fakeIDB(store);
  const data = w.IntMapData = makeGisDatasets();
  const geometry = w.IntMapGisGeometry = makeGisGeometry();
  const ops = w.IntMapGisOps = makeGisOps();
  const project = w.IntMapGisProject = makeGisProject();
  w.IntMapGisUnits = makeGisUnits();
  await geometry.ready();
  return { data, ops, project, w };
}

const feat = (geometry, properties, id) => ({ type: 'Feature', geometry, properties, id });
const box = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });

test('compareZones preserves value dates, the actual boundary period of each side, and the area estimate', async () => {
  const store = new Map();
  const { data, ops, project, w } = await boot(store);
  assert.equal(w.IntMapGisSemantics, undefined);
  const historicalBasis = { borders: 'as-of-period' };
  const fixedBasis = { borders: 'fixed', year: 2024 };
  const old = data.add({
    title: 'historical zones', time: { kind: 'instant', field: 'geometryDate' },
    provenance: { geoBasis: historicalBasis, period: { start: '1889', end: '1890' }, retrievedAt: '2025-01-01',
      semantics: { columns: { pop: { basis: 'as-of-time', timeMeaning: { observed: '1888-12-31' } } } } },
    features: [
      feat(box(0, 0, 2, 1), { pop: 100, geometryDate: '1889-04-01' }, 'a1'),
      feat(box(2, 0, 4, 1), { pop: 'missing', geometryDate: '1890-04-01' }, 'a2'),
    ],
  });
  const current = data.add({
    title: 'fixed zones', time: { kind: 'constant', start: '1913', end: '1913' },
    provenance: { geoBasis: fixedBasis },
    features: [feat(box(1, 0, 5, 1), {}, 'b1')],
  });
  const result = await ops.run({
    op: 'compareZones', inputs: [old.id, current.id],
    params: { field: 'pop', quantity: { kind: 'amount', space: 'total', time: 'instant', unit: '1' } },
  });
  assert.equal(result.ok, true, result.why);
  assert.equal(w.IntMapGisSemantics, undefined, 'the comparison must not publish a second semantic layer');
  assert.equal(result.dataset.time, null);
  assert.equal(result.dataset.timeRefused, null);
  const report = result.stats.comparison;
  assert.equal(report.value.observed, '1888-12-31');
  assert.deepEqual(report.value.target, { start: '1889', end: '1890' });
  assert.equal(report.value.basis, 'as-of-time');
  assert.deepEqual(report.boundary.b, { basis: fixedBasis, period: null });
  assert.deepEqual(report.allocation, {
    method: 'area-share', assumption: 'uniform-within-source-unit', estimatedRows: 1, declinedRows: 1,
  });
  const rows = result.dataset.features().map(f => f.properties);
  const a1 = rows.find(p => p._compareA === 'a1'), a2 = rows.find(p => p._compareA === 'a2');
  assert.equal(a1._compareTimeB.kind, 'constant');
  assert.deepEqual(a1._compareBoundaryA.basis, historicalBasis);
  assert.equal(a1._compareBoundaryA.period.start, Date.parse('1889-04-01'));
  assert.equal(a2._compareBoundaryA.period.start, Date.parse('1890-04-01'));
  assert.deepEqual(a1._compareBoundaryB, { basis: fixedBasis, period: null });
  assert.deepEqual(a1._compareValueTime, { observed: '1888-12-31', target: { start: '1889', end: '1890' } });
  assert.ok(Math.abs(a1.pop_apportioned - 50) < 1e-8);
  assert.equal(a2._compareApportionWhy, 'value-unreadable');
  assert.deepEqual(result.dataset.provenance.resolved.compareZones.comparison, report);
  const exported = makeGisExport().write(result.dataset, { format: 'geojson' });
  assert.equal(exported.ok, true, exported.why);
  const body = JSON.parse(exported.text);
  assert.deepEqual(body.intmap.provenance.resolved.compareZones.comparison, report);
  assert.deepEqual(body.features.find(f => f.properties._compareA === 'a1').properties._compareBoundaryA, a1._compareBoundaryA);

  const saved = await project.save('crosswalk');
  assert.equal(saved.ok, true, saved.why);
  const reopened = await boot(store);
  const loaded = await reopened.project.load(saved.id);
  assert.equal(loaded.ok, true, loaded.why);
  assert.deepEqual(loaded.failed, []);
  const restored = reopened.data.get(result.dataset.id);
  assert.deepEqual(restored.provenance.resolved.compareZones.comparison, report);
  assert.deepEqual(restored.features().map(f => f.properties), rows);
  const clash = await reopened.ops.run({
    op: 'compareZones', inputs: [old.id, current.id], params: { field: 'pop', outName: '_compareBoundaryA' },
  });
  assert.equal(clash.why, 'output-column-in-use');

  const present = reopened.data.add({
    provenance: { geoBasis: { borders: 'present' } },
    features: [feat(box(1, 0, 5, 1), {}, 'b2')],
  });
  const reference = await reopened.ops.run({ op: 'compareZones', inputs: [old.id, present.id], params: {} });
  assert.equal(reference.ok, true, reference.why);
  assert.deepEqual(reference.stats.comparison.boundary.b, { basis: { borders: 'present' }, period: null });
  assert.equal(reference.stats.comparison.value, null);
  assert.equal(reference.stats.comparison.allocation, null);
});
