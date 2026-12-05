import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { applyAnnex, annexProblems } from '../scripts/histrecon/annex.mjs';
import { ptInPoly } from '../js/routing-ops.js';

const dossier = JSON.parse(readFileSync(new URL('../scripts/histrecon/dossiers/RUE-north.json', import.meta.url)));
const unit = dossier.units.find(row => row.id === 'RUE:Arkhangelsk');

test('Novaya Zemlya belongs to the province independently of mainland survey coverage', async () => {
  const base = { unit, span: unit.spans[0], from: 18911128, to: 19171107, polys: () => [] };
  const [mainland, archipelago] = await applyAnnex('RUE-north', [base], undefined, undefined, true);
  assert.equal(mainland, base);
  assert.equal(archipelago.unit, unit);
  assert.deepEqual([archipelago.from, archipelago.to], [18911128, 19171107]);
  assert.deepEqual(annexProblems('RUE-north', {units: new Map([[unit.id, unit.spans]]), scopeEnd: '1917-11-07'}), []);
  const geometry = { type: 'MultiPolygon', coordinates: archipelago.polys() };
  assert.equal(geometry.coordinates.length, 6);
  assert.ok(ptInPoly([60.1, 75.2], geometry));
  assert.ok(ptInPoly([54.88, 72.03], geometry));
  assert.ok(!ptInPoly([54.0, 74.55], geometry), 'Barents Sea must not be reported under this unit');
  assert.ok(!ptInPoly([60.1, 69.75], geometry), 'Vaygach or the mainland is outside the annex');
});
