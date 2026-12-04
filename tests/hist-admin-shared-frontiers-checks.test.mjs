import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutSharedFrontierInk } from '../js/hist-admin-frontiers.js';

const line = (x, properties = {}) => ({
  type: 'Feature',
  properties,
  geometry: { type: 'LineString', coordinates: [[x, -35], [x, -33]] },
});
const reviews = [{ id: 'surveyed-frontier', set: 'dated', source: 'county-survey', from: 18860101, until: 19010101,
  sides: [1, 2], record: 'cshapes' }];
const guides = { 'surveyed-frontier': [[[141, -35], [141, -33]]] };
const admin = { _frontierSet: 'dated', _frontierSource: 'county-survey' };
const exterior = line(141, admin);
const interior = line(141.03, admin);
const anotherRecord = line(141, { ...admin, _frontierSource: 'other-survey' });
const evidence = { polities: new Set([1, 2]), strokes: [line(140.93, { _gw: 1, _rec: 'cshapes' })] };

test('the in-force national stroke owns a corroborated shared frontier without removing adjacent county lines', () => {
  const actual = withoutSharedFrontierInk([exterior, interior, anotherRecord], 19000701, evidence, guides, reviews);
  assert.ok(actual.some(f => f.properties._frontierSource === 'other-survey'));
  assert.ok(actual.some(f => f.geometry.coordinates.every(([x]) => x === 141.03)));
  for (const f of actual.filter(f => f.properties._frontierSource === admin._frontierSource)) {
    assert.ok(f.geometry.coordinates.every(([x,y]) => x !== 141 || y < -34.1 || y > -33.9));
  }
  assert.deepEqual(evidence.strokes[0].geometry.coordinates, [[140.93, -35], [140.93, -33]]);
});

test('a missing, unrelated, or out-of-period national source leaves the county stroke untouched', () => {
  const features = [exterior];
  for (const [day, state] of [
    [18851231, evidence], [19010101, evidence],
    [19000701, { ...evidence, polities: new Set([1]) }],
    [19000701, { ...evidence, strokes: [] }],
    [19000701, { ...evidence, strokes: [line(140.93, { _gw: 1, _rec: 'different-source' })] }],
  ]) {
    assert.equal(withoutSharedFrontierInk(features, day, state, guides, reviews), features);
  }
});
