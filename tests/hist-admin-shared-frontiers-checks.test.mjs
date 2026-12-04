import test from 'node:test';
import assert from 'node:assert/strict';
import * as frontierPolicy from '../js/hist-admin-frontiers.js';
import { sharedFrontierGuides } from '../js/hist-admin-frontier-paths.js';
import { borderAdminSeam } from '../scripts/hist-line-precision.mjs';

const { withoutModernSharedFrontierInk, withoutSharedFrontierInk, withoutAnachronisticFrontierInk } = frontierPolicy;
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

test('the modern supply yields on the verified exterior and retains a nearby interior and a crossing', () => {
  const frontier = line(141, { id: 'present exterior' });
  const county = line(141.03, { id: 'county interior' });
  const crossing = { ...line(141), geometry: { type: 'LineString', coordinates: [[140.9, -34], [141.1, -34]] } };
  const a = line(140.93, { _gw: 1, _rec: 'cshapes' });
  const b = line(140.93, { _gw: 2, _rec: 'cshapes' });
  b.geometry.coordinates.reverse();
  for (const national of [[a, b], [b, a], [a]]) {
    for (const input of [[frontier, county, crossing], [crossing, county, frontier]]) {
      const actual = withoutModernSharedFrontierInk(input, 19000615, { ...evidence, strokes: national }, guides, reviews);
      assert.deepEqual(actual.map(f => f.geometry.coordinates), input.filter(f => f !== frontier).map(f => f.geometry.coordinates));
      assert.deepEqual(actual.find(f => f.properties.id === 'county interior'), county, 'the interior tile properties also survive');
    }
  }
});

test('today’s supply is unchanged without visible evidence or on dates outside the review', () => {
  const features = [line(141)];
  for (const [day, proof, table] of [
    [19000615, null, guides],
    [19000615, { ...evidence, strokes: [] }, guides],
    [19000615, { ...evidence, strokes: [line(141, { _gw: 1, _rec: 'ohm' })] }, guides],
    [19000615, { ...evidence, polities: new Set([1]) }, guides],
    [19000615, evidence, {}],
    [18851231, evidence, guides],
    [19010101, evidence, guides],
  ]) {
    assert.equal(withoutModernSharedFrontierInk(features, day, proof, table, reviews), features);
  }
});

test('the observed Broken Hill modern line yields at 32° S using the shipped guide and period stroke', () => {
  // Line segments recorded at 141° E, 32° S, z7.25 on 1900-06-15. The
  // interior is a nearby control; it is not from the browser measurement.
  const modern = { ...line(141, { supply: 'observed-modern' }), geometry: { type: 'LineString', coordinates: [
    [141.00128173828125, -31.914867503276213], [141.00265502929688, -34.02250226543783],
  ] } };
  const period = { ...line(141, { _gw: 901, _rec: 'cshapes' }), geometry: { type: 'LineString', coordinates: [
    [141.0146713256836, -29.079875945547677], [140.8879852294922, -32.54681317351514],
  ] } };
  const interior = line(141.025, { supply: 'interior-control' });
  const result = withoutModernSharedFrontierInk([modern, interior], 19000615, {
    polities: new Set([901, 903]), strokes: [period],
  }, sharedFrontierGuides);
  assert.ok(result.some(f => f.properties.supply === 'interior-control'));
  const remainder = result.filter(f => f.properties.supply === 'observed-modern');
  assert.ok(remainder.some(f => f.geometry.coordinates.some((p) => p[1] < -33)),
    'the observed period segment does not corroborate the modern line indefinitely');
  assert.ok(remainder.every(f => f.geometry.coordinates.every((p) => p[1] < -32)),
    'the superseded stroke is gone at the reported latitude');
});

test('the observed Broken Hill county exterior yields while the shared county interior remains', () => {
  const properties = { _frontierSet: 'histadmrecon_sasia_oceania', _frontierSource: 'recon:AUS-nsw-counties-1829' };
  const period = { ...line(141, { _gw: 901, _rec: 'cshapes' }), geometry: { type: 'LineString', coordinates: [
    [141.0146713256836, -29.079875945547677], [140.8879852294922, -32.54681317351514],
  ] } };
  const interior = { ...line(141, properties), geometry: { type: 'LineString', coordinates: [
    [141.8510055542, -32.2694263368], [141.3054656982, -32.2668136399],
  ] } };
  const proof = { polities: new Set([901, 903]), strokes: [period] };
  for (const coordinates of [
    [[141.0008, -31.5916], [141.0011, -32.2183]], // Yancowinna reconstruction ring 193
    [[141.00093841552734, -31.591696304608305], [141.00093841552734, -32.21831995377666]],
  ]) {
    const county = { ...line(141, properties), geometry: { type: 'LineString', coordinates } };
    for (const input of [[county, interior], [interior, county]]) {
      assert.equal(withoutSharedFrontierInk(input, 19000615, null, sharedFrontierGuides), input);
      assert.deepEqual(withoutSharedFrontierInk(input, 19000615, proof, sharedFrontierGuides), [interior]);
    }
  }
});

const hamgyeongOutline = [
  [128.5639, 41.9975], [128.5412, 42.0045], [128.4889, 41.9974], [128.463, 42.008],
  [128.4422, 42.0294], [128.3281, 42.0384], [128.2388, 42.0308], [128.1869, 42.0088],
  [128.1515, 42.0035], [128.1157, 41.9772], [128.097, 41.9926], [128.0796, 41.993],
];
const korea = { _frontierSet: 'histadmrecon_east_asia', _frontierSource: 'recon:KRP-provinces-1700' };

test('the Paektu guide cuts only the later exterior from the Korean reconstruction', async () => {
  await frontierPolicy.loadSharedFrontierGeometry();
  const inland = [[128.344, 41.8], [128.39, 41.9]];
  const reconstructed = { ...line(128, korea), geometry: { type: 'MultiLineString', coordinates: [hamgyeongOutline, inland] } };
  const otherSource = { ...line(128, { ...korea, _frontierSource: 'treaty-record' }),
    geometry: { type: 'LineString', coordinates: hamgyeongOutline } };
  const input = [reconstructed, otherSource];
  const { retained, clipped } = withoutAnachronisticFrontierInk(input, 17500701);
  assert.ok(retained.includes(otherSource));
  assert.ok(retained.some(f => f.geometry.coordinates === inland));
  assert.equal(clipped.length, 2);
  assert.ok(clipped.some(f => f.geometry.coordinates[0] === hamgyeongOutline[0]));
  assert.ok(clipped.some(f => f.geometry.coordinates.at(-1) === hamgyeongOutline.at(-1)));
  assert.ok(clipped.every(f => f.geometry.coordinates.every(([x]) => x < 128.15 || x > 128.42)));
  assert.equal(reconstructed.geometry.coordinates[0], hamgyeongOutline, 'the original outline is available for the polygon');
  for (const day of [16991231, 19541030, 19640320]) {
    assert.equal(withoutAnachronisticFrontierInk(input, day).retained, input);
  }
  for (const day of [17000101, 19090904, 19541029]) {
    const result = withoutAnachronisticFrontierInk(input, day);
    assert.ok(result.retained.includes(otherSource), 'a separately sourced line keeps its stroke');
    assert.equal(result.clipped.length, clipped.length);
  }
  assert.equal(withoutAnachronisticFrontierInk(input, 17500701, {}).retained, input, 'fallback before the guide is ready');
});

test('the Paektu comparison stops at a cut endpoint and still detects the uncut frontier in the raw route', async () => {
  await frontierPolicy.loadSharedFrontierGeometry();
  const row = source => ['record', 4, 1700, 1, 1, 1901, 1, 1, [[0]], {}, source];
  const record = (key, rings, feats, levels) => ({
    key, draw: rings.map(ring => [[0, ring.length - 1]]), b: { rings, feats, levels },
  });
  // A small section of the 1750 OHM Joseon/Qing line at the measured residual.
  const border = [[128.3275, 41.97555], [128.3215, 41.97370]];
  const national = record('hb', [border], [row()]);
  const sheet = { key: 'histeras', global: '__HISTERAS', draw: national.draw,
    b: { rings: [border], snaps: [{ y: 1750, feats: [['sheet record', null, [[0]]]] }] } };
  const admin = record(korea._frontierSet, [hamgyeongOutline], [row(korea._frontierSource)], [4]);
  const present = { national: { nearest: () => Infinity } };
  const measure = (a, sheetRoute) => borderAdminSeam([national, sheet, a], present, 1750, { sheetRoute, sharedFrontiers: frontierPolicy })[0];
  const raw = measure(admin, 'raw');
  assert.ok(raw.doubledKm > 0);
  for (const route of ['normal', 'fallback']) {
    const measured = measure(admin, route);
    assert.equal(measured.drawnKm, raw.drawnKm, 'the historical country line keeps its extent');
    assert.equal(measured.doubledKm, 0);
  }
  const other = record(korea._frontierSet, [hamgyeongOutline], [row('treaty-record')], [4]);
  assert.equal(measure(other, 'normal').doubledKm, raw.doubledKm);
});
