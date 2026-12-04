import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutSharedFrontierInk } from '../js/hist-admin-frontiers.js';
import { sharedFrontierGuides } from '../js/hist-admin-frontier-paths.js';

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

test('the Port Phillip review uses the loaded survey on land and the two active OHM owners', () => {
  const [west] = sharedFrontierGuides['victoria-south-australia'];
  const [wade] = sharedFrontierGuides['wade-survey'];
  assert.deepEqual(west[0], [140.96187, -34.09577]);
  assert.deepEqual(wade.at(-1), [140.96579, -38.05649]);
  assert.ok(wade.every(([, lat]) => lat <= -36));

  const feature = (coordinates, properties) => ({
    type: 'Feature', geometry: { type: 'LineString', coordinates }, properties,
  });
  const coordinates = wade.filter(([, lat]) => lat >= -37.9 && lat <= -37.1);
  const properties = { _frontierSet: 'histadmrecon_sasia_oceania', _frontierSource: 'recon:AUS-vic-counties-1849' };
  const surveyed = feature(coordinates, properties);
  const inland = feature(coordinates.map(([lon, lat]) => [lon + 0.12, lat]), properties);
  const polities = new Set(['Q18348382', 'Q35715']);
  const strokes = [...polities].map(_qid => feature(coordinates, { _qid, _rec: 'ohm' }));
  const counties = [surveyed, inland];
  assert.deepEqual(withoutSharedFrontierInk(counties, 18500701, { polities, strokes }, sharedFrontierGuides), [inland]);
  assert.equal(withoutSharedFrontierInk(counties, 18490301, { polities, strokes }, sharedFrontierGuides), counties);
  assert.equal(withoutSharedFrontierInk(counties, 18500701, { polities: new Set(['Q18348382']), strokes }, sharedFrontierGuides), counties);
});

test('a reviewed county frontier shorter than three national error bands still uses the period stroke', () => {
  const from = [148, -28.9992], to = [148.68, -28.9992];
  const county = { ...exterior, geometry: { type: 'LineString', coordinates: [from, to] } };
  const national = { ...evidence.strokes[0], geometry: {
    type: 'LineString', coordinates: [[147.8, -29.06], [148.85, -29.06]],
  } };
  const localGuide = { 'surveyed-frontier': [[from, to]] };
  assert.deepEqual(withoutSharedFrontierInk([county], 19000701, {
    ...evidence, strokes: [national],
  }, localGuide, reviews), []);

  const crossing = { ...national, geometry: { type: 'LineString', coordinates: [[148.3, -30], [148.3, -28]] } };
  assert.strictEqual(withoutSharedFrontierInk([county], 19000701, {
    ...evidence, strokes: [crossing],
  }, localGuide, reviews)[0].geometry.coordinates[0], from);
});

test('a border drawn by both owners covers bends in the verified exterior only', () => {
  const from = [148, -36], to = [148.7, -36];
  const county = { ...exterior, geometry: { type: 'LineString', coordinates: [from, [148.3, -35.88], to] } };
  const unreviewed = { ...county, geometry: { type: 'LineString', coordinates: [[148, -35.85], [148.7, -35.85]] } };
  const coordinates = [[148, -36.08], [148.7, -36.08]];
  const national = id => ({ ...evidence.strokes[0], properties: { _gw: id, _rec: 'cshapes' },
    geometry: { type: 'LineString', coordinates: id === 1 ? coordinates : coordinates.slice().reverse() } });
  const localGuide = { 'surveyed-frontier': [county.geometry.coordinates] };
  const reviewed = { ...evidence, strokes: [national(1), national(2)] };
  assert.deepEqual(withoutSharedFrontierInk([county, unreviewed], 19000701, reviewed, localGuide, reviews)
    .map(f => f.geometry.coordinates), [unreviewed.geometry.coordinates]);
});
