import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withoutModernSharedFrontierInk, withoutSharedFrontierInk } from '../js/hist-admin-frontiers.js';
import { sharedFrontierGuides } from '../js/hist-admin-frontier-paths.js';
import { countryCourses, surveyedOutline } from '../js/hist-country-courses.js';
import { segmentEvidence, PRESENT_EPS_KM } from '../js/admin-present.js';
import { statedOtherwise } from '../js/border-same-place.js';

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

test('the source-backed Lácar review blocks modern ink before the award and keeps adjacent country edges', () => {
  const read = file => readFileSync(new URL('../data/' + file, import.meta.url), 'utf8');
  const w = {};
  new Function('window', read('cshapes.js'))(w);
  const data = Object.values(w)[0];
  const ledger = JSON.parse(read('cshapes-continuity.json'));
  const when = 19000701;
  const parts = data.feats.filter(row => [155, 160].includes(row[1]) &&
    when >= row[2] * 10000 + row[3] * 100 + row[4] &&
    when < row[5] * 10000 + row[6] * 100 + row[7]).map(row => ({
    properties: { _gw: row[1] }, rings: row[8], geometry: {
      type:'MultiPolygon', coordinates:row[8].map(poly => poly.map(i => data.rings[i])),
    },
  }));
  assert.equal(new Set(parts.map(f => f.properties._gw)).size, 2);
  const at = segmentEvidence(parts, ledger, when, f => f.rings);
  const blocked = statedOtherwise(at, null, when, PRESENT_EPS_KM);
  const reviewed = parts.flatMap(f => f.geometry.coordinates.flat(2)).filter(([x,y]) =>
    at(x,y)?.review?.effective === 19021120 && at(x,y).precision === 'approximate');
  assert.ok(reviewed.length > 2, 'the primary award controls actual historical ring edges');
  assert.ok(reviewed.every(([x,y]) => blocked(x,y)));
  assert.ok(parts.flatMap(f => f.geometry.coordinates.flat(2)).some(([x,y]) =>
    x < -70 && y < -41 && at(x,y)?.kind === 'continuous' && !blocked(x,y)));
});

test('the Hua Hum survey gives both countries and Neuquén one measured course from the demarcation day', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const bundle = file => { const w = {}; new Function('window', read(file))(w); return Object.values(w)[0]; };
  const geometry = (data, row) => ({
    type: 'MultiPolygon',
    coordinates: row[8].map(poly => poly.map(i => data.rings[i])),
  });
  const ledger = JSON.parse(read('scripts/cshapes/review.json'));
  const award = ledger.localCourses.find(x => x.id === 'hua-hum-1902-award');
  const local = ledger.localCourses.find(x => x.id === 'hua-hum-1903-survey');
  const documented = ledger.sharedCourses.find(x => x.id === local.continuationOf);
  const day = documented.effective;
  const states = bundle('data/cshapes.js');
  const features = documented.sides.map(owner => ({
    type: 'Feature', properties: { _gw: owner },
    geometry: geometry(states, states.feats.find(row => row[1] === owner &&
      row[2] === 1902 && row[3] === 11 && row[4] === 20)),
  }));
  const courses = countryCourses([{ ...local, sides: documented.sides, since: day }]);
  assert.equal(courses.apply(features, 19021120).applied.length, 0, 'legal award day precedes the field survey');
  assert.equal(courses.apply(features, 19030202).applied.length, 0);
  const patched = courses.apply(features, day);
  assert.equal(patched.applied.length, 1);
  assert.ok(patched.applied[0].strokes.some(f => f.geometry.coordinates === local.stable));
  for (const state of patched.features) {
    const points = state.geometry.coordinates.flat(2);
    assert.ok(local.stable.every(point => points.includes(point)));
  }

  const legalCourses = countryCourses([award, { ...local, sides: documented.sides, since: day }]);
  assert.equal(legalCourses.apply(features, 19021119).applied.length, 0);
  for (const instant of [19021120, 19030202]) {
    const { applied, features: owners } = legalCourses.apply(features, instant);
    assert.deepEqual(applied.map(({ proof }) => proof.review.id), [award.id]);
    assert.equal(applied[0].proof.kind, 'era');
    const frontier = applied[0].strokes.find(f => f.geometry.coordinates === award.stable);
    assert.equal(frontier.properties.precision, 'approximate');
    assert.equal(frontier.properties.BORDERPRECISION, 1);
    for (const owner of owners) {
      const points = owner.geometry.coordinates.flat(2);
      assert.ok(award.stable.every(point => points.includes(point)));
    }
  }
  assert.deepEqual(legalCourses.apply(features, day).applied.map(({ proof }) => proof.review.id), [local.id]);

  const divisions = bundle('data/hist-admin-recon.js');
  const isNeuquen = row => row[11] === 'ARG:NeuquenTerritory@1884';
  const duringAward = divisions.feats.find(row => isNeuquen(row) && row[2] === 1902 && row[3] === 11 && row[4] === 20);
  const countyPoints = geometry(divisions, duringAward).coordinates.flat(2);
  assert.ok(award.stable.every(([x,y]) => countyPoints.some(([a,b]) => x === a && y === b)), 'Neuquén must show the same approximate award course');
  const neuquen = divisions.feats.find(row => isNeuquen(row) && row[2] === 1903 && row[3] === 2 && row[4] === 3);
  const corrected = surveyedOutline(geometry(divisions, neuquen), local.bbox, local.stable, local.subdivisionJoinDegrees);
  assert.ok(corrected, 'the surveyed route attaches to the independent subdivision outline');
  const points = corrected.coordinates.flat(2);
  assert.ok(local.stable.every(point => points.some(p => p[0] === point[0] && p[1] === point[1])));
});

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

test('the 1898–1902 Andean review keeps the territorial interior and the active national stroke', () => {
  const guide = sharedFrontierGuides['andes-1902-award'].find(path => path.length > 1000);
  const at = guide.findIndex(([x, y], i) => i > 20 && i < guide.length - 20 && x < -72.9 && y > -49.1 && y < -48.9);
  assert.ok(at > 20);
  const coords = guide.slice(at - 20, at + 20);
  const properties = { _frontierSet: 'histadmrecon', _frontierSource: 'recon:ARG' };
  const exterior = { ...line(0, properties), geometry: { type: 'LineString', coordinates: coords } };
  const interior = { ...exterior, properties: { ...properties, interior: true }, geometry: {
    type: 'LineString', coordinates: coords.map(([x, y]) => [x + 0.4, y]),
  } };
  const national = [155, 160].map(gw => ({ ...line(0, { _gw: gw, _rec: 'cshapes' }), geometry: {
    type: 'LineString', coordinates: coords.map(([x, y]) => [x - 0.08, y]),
  } }));
  const proof = { polities: new Set([155, 160]), strokes: national };
  const input = [exterior, interior];
  const result = withoutSharedFrontierInk(input, 19000701, proof, sharedFrontierGuides);
  assert.ok(result.some(row => row.properties.interior));
  assert.ok(!result.some(row => !row.properties.interior && row.geometry.coordinates.some(([x, y]) => x === guide[at][0] && y === guide[at][1])));
  for (const day of [18980930, 19021120]) {
    assert.equal(withoutSharedFrontierInk(input, day, proof, sharedFrontierGuides), input);
  }
  const oneSide = { polities: new Set([160]), strokes: national.slice(1) };
  assert.equal(withoutSharedFrontierInk(input, 19000701, oneSide, sharedFrontierGuides), input);
});
