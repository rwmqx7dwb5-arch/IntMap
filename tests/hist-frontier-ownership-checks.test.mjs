import test from 'node:test';
import assert from 'node:assert/strict';
import { alignReviewedFrontierInk, alignedSubdivisionInk, continuousSubdivisionInk, corroboratedFrontiers, frontierGuides, partitionNativeFrontiers, refineNationalFrontiers, frontierWayInForce } from '../js/hist-admin-frontiers.js';
import { frontierSourcePoint } from '../js/border-provenance.js';
import { sharedFrontierGuides } from '../js/hist-admin-frontier-paths.js';

const ink = (coordinates, properties = {}) => ({
  type: 'Feature', geometry: { type: 'LineString', coordinates }, properties,
});
const meridian = (longitude, properties) => ink([[longitude, 49], [longitude, 50], [longitude, 51]], properties);
const olderOutline = meridian(24.08, { _rec: 'cshapes' });
const publishedFrontier = meridian(24, { osm_id: 10 });
const visible = { strokes: [olderOutline] };

test('subdivision geometry and attributes stay available when the course is already shared or evidence is absent', () => {
  const same = ink(olderOutline.geometry.coordinates.slice().reverse(), { supply: 'fallback' });
  const nearby = meridian(24.01, { supply: 'survey' });
  const crossing = ink([[23.75, 50], [24.25, 50]], { supply: 'tile' });
  const administrative = [same, nearby, crossing];
  assert.strictEqual(alignedSubdivisionInk(administrative, visible), administrative);
  assert.strictEqual(alignedSubdivisionInk(administrative, null), administrative);
});

test('dated proof aligns the administrative course to the same coordinates and keeps parallel and crossing lines', () => {
  const guides = corroboratedFrontiers(visible, [publishedFrontier]);
  assert.ok(guides.length > 0);
  const same = meridian(24, { supply: 'bundle' });
  const parallel = meridian(24.0035, { supply: 'interior' });
  const crossing = ink([[23.75, 50], [24.25, 50]], { supply: 'survey' });
  for (const input of [[same, parallel, crossing], [parallel, crossing, same]]) {
    const remaining = alignedSubdivisionInk(input, visible, guides);
    const aligned = remaining.filter(f => f.properties.supply === 'bundle');
    assert.ok(remaining.includes(parallel));
    assert.ok(remaining.includes(crossing));
    assert.ok(aligned.length > 0);
    assert.ok(aligned.every(f => f.geometry.coordinates.every(([x]) => x === 24.08)));
    assert.ok(aligned.some(f => f.geometry.coordinates.some(([x, y]) => x === 24.08 && y === 50)));
    assert.deepEqual(visible.strokes, [olderOutline], 'the national line retains its course and properties');
  }
});

test('affected native ways retain their attribution, original remainder, and aligned frontier course', () => {
  const way = { osm_id: 10, end_date: '1950', start_date: '1900' };
  const overlap = meridian(24, way);
  const extension = ink([[24, 51], [24.7, 51]], way);
  const interior = meridian(24.02, { osm_id: 11 });
  const guides = corroboratedFrontiers(visible, [publishedFrontier]);
  const result = partitionNativeFrontiers([overlap, extension, interior], visible, guides, 0.1);
  assert.deepEqual([...result.ids], [10]);
  assert.ok(result.remainder.some(f => f.geometry === extension.geometry));
  assert.ok(result.remainder.some(f => f.geometry.coordinates.some(([x, y]) => x === 24.08 && y === 50)));
  assert.ok(result.remainder.every(f => f.properties.osm_id === way.osm_id && f.properties.start_date === way.start_date));
});

test('a shared dated OHM way supplies its detailed coordinates to the country without changing either attribution', () => {
  const path = ink([[24,49], [24.02,49.8], [24,50], [24.02,50.4], [24,51]],
    { osm_id: 10, start_date: '1900', end_date: '1935' });
  const reviewed = meridian(25, { _rec: 'cshapes', course: 'instrument' });
  const national = [olderOutline, reviewed];
  const refined = refineNationalFrontiers(national, [path]);
  assert.ok(refined.strokes.includes(reviewed));
  const detailed = refined.strokes.filter(f => f.properties.frontierWay === 10);
  assert.ok(detailed.length > 0);
  assert.ok(detailed.every(f => f.properties._rec === olderOutline.properties._rec));
  for (const vertex of path.geometry.coordinates.slice(1,-1))
    assert.ok(detailed.some(f => f.geometry.coordinates.includes(vertex)));
  assert.equal(path.properties.osm_id, 10, 'the administrative way retains its own ID');
  assert.deepEqual(detailed.map(f => f.geometry), refined.shared.map(f => f.geometry),
    'both representations carry the same accepted course');
});

test('a national boundary carried by proven continuity still aligns the dated subdivision', () => {
  const earlierRecord = [olderOutline];
  const reference = [];
  const modern = meridian(24.017, { adm0_l: 'AAA', adm0_r: 'BBB' });
  const ways = [publishedFrontier];
  const guides = frontierGuides(reference, earlierRecord, ways, ways, 0.1);
  assert.strictEqual(guides.strokes, reference, 'the continuity layer keeps its canonical coordinates');
  const unrelated = meridian(24.025, { osm_id: 11 });
  const admin = partitionNativeFrontiers([publishedFrontier, unrelated], { strokes: [modern] }, guides.native, 0.1);
  assert.deepEqual([...admin.ids], [10]);
  assert.ok(admin.remainder.some(f => f.geometry.coordinates.some(([x,y]) => x === 24.017 && y === 50)));
  assert.ok(admin.remainder.every(f => f.properties.osm_id === 10));
});

test('a documented course wins when an independently dated country record confirms it', () => {
  const reference = [meridian(24.0001, { _rec: 'cshapes', _gw: 1 }), meridian(24.04, { _rec: 'cshapes', _gw: 2 })];
  const survey = meridian(24, { frontierSurvey:'https://example.org/source', frontierAuthority:'Boundary instrument' });
  const { strokes, lines } = frontierGuides(reference, reference, [], [], 0.1, [survey]);
  const reviewed = strokes.filter(f => f.properties.frontierSurvey);
  assert.ok(reviewed.length);
  assert.ok(strokes.includes(reference[1]), 'the independent parallel remains');
  assert.ok(reviewed.every(f => f.properties._gw === 1 && f.geometry.coordinates.every(([x]) => x === 24)));
  const subdivisions = alignedSubdivisionInk([meridian(24.0002, { layer: 'admin' })], { strokes }, lines);
  assert.ok(subdivisions.some(f => f.properties._frontierOrigin && f.geometry.coordinates.every(([x]) => x === 24)));
});

test('a survey’s documented source offset brings the shared line all the way to the coast', () => {
  const lat = 27 + 40 / 60;
  const west = -13.172764;
  const coarse = ink([[-13.1708908081, 27.6745590770], [-13.1463432312, 27.6724307300],
    [-13.0673398603, 27.6661102334], [-12.9, 27.6661], [-12.8, 27.6661]], { _rec: 'cshapes', _gw: 600 });
  const nearby = ink([[west, lat - 0.002], [-12.9, lat - 0.002]], { _rec: 'cshapes', _gw: 609 });
  const survey = ink([[west, lat], [-12.9, lat]], { frontierSurvey: 'https://example.org/source' });
  survey.frontierScope = { record: 'cshapes', owner: 600, epsKm: 1 };
  const { strokes } = frontierGuides([coarse, nearby], [coarse, nearby], [], [], 0.1, [survey]);
  assert.ok(strokes.includes(nearby));
  const adopted = strokes.filter(f => f.properties.frontierSurvey);
  assert.ok(adopted.some(f => f.geometry.coordinates.some(([x, y]) => x === west && y === lat)));
  const retained = strokes.filter(f => f.properties._gw === 600 && !f.properties.frontierSurvey);
  assert.ok(retained.every(f => f.geometry.coordinates.every(([x]) => x >= -12.901)));
  assert.ok(retained.some(f => f.geometry.coordinates.some(([x]) => x === -12.8)), 'keep the eastern continuation outside the survey window');
});

test('a native way can continue along the canonical country line beyond an adopted part of that same way', () => {
  const reference = [ink([[24.08,49],[24.08,50]], olderOutline.properties)];
  const ways = [publishedFrontier];
  const { native, strokes } = frontierGuides(reference, [olderOutline], ways, ways, 0.1);
  assert.ok(strokes.some(f => f.properties.frontierWay === 10));
  assert.ok(native.some(f => f.geometry.coordinates.some(([,y]) => y > 50.5)));
  assert.ok(native.every(f => f.geometry.coordinates.every(([,y]) => y > 49.5)));
});

test('continuity keeps the historic shared way where its modern subdivision coverage ends', () => {
  const exact = meridian(24, { _rec: 'cshapes', frontierWay: 10 });
  const aToday = ink([[24,49],[24,50]], { admin_level:4 });
  const independentToday = ink([[24.002,50],[24.002,51]], { admin_level:4 });
  const unrelatedEra = meridian(24.03, { osm_id:11 });
  const result = continuousSubdivisionInk([publishedFrontier, unrelatedEra], [aToday, independentToday],
    { strokes:[exact] }, [publishedFrontier], () => false, undefined, 0.3);
  assert.ok(result.length);
  assert.ok(result.every(f => f.properties.osm_id === 10));
  const copied = result.flatMap(f => f.geometry.coordinates);
  assert.ok(copied.every(([x,y]) => x === 24 && y >= 49.99));
  assert.ok(copied.some(([,y]) => y === 51), 'a nearby modern line does not suppress the absent shared part');
});

test('a dated way can corroborate a match only during its ordered effective span', () => {
  const way = properties => meridian(10, properties);
  assert.ok(frontierWayInForce(way({ start_decdate: 1700.5, end_decdate: 1701.5 }), 1700.5));
  assert.ok(!frontierWayInForce(way({ start_decdate: 1700.5, end_decdate: 1701.5 }), 1701.5));
  assert.ok(!frontierWayInForce(way({ start_decdate: 1700, end_date: 'unknown' }), 1701));
  assert.ok(!frontierWayInForce(way({ start_date: '1700' }), 1701));
});

test('a detailed confirmed course replaces the old chords along its proven extent', () => {
  const loop = ink([[24,49],[23.94,49.3],[24.11,49.32],[24.01,49.65],[23.96,50.3],[24.03,50.8],[24,51]], { osm_id: 10 });
  const { strokes, shared } = refineNationalFrontiers([olderOutline], [loop]);
  assert.ok(shared.length);
  const remainingCoarse = strokes.filter(f => f.properties.frontierWay == null);
  assert.ok(!remainingCoarse.some(f => f.geometry.coordinates.some(([x,y]) => x === 24.08 && y > 49.16 && y < 50.84)),
    'the old course must not continue beside the matching bends');
});

test('the provenance click on the shared line reads the archived outline it represents', () => {
  const detailed = meridian(24, { osm_id: 10 });
  const { strokes } = refineNationalFrontiers([olderOutline], [detailed]);
  const click = { lng: 24, lat: 50 };
  const reference = frontierSourcePoint(click, strokes);
  assert.equal(reference.lng, 24.08);
  assert.equal(reference.lat, 50);
  const closerIndependent = meridian(24);
  assert.strictEqual(frontierSourcePoint(click, [closerIndependent, ...strokes]), click);
});

test('reviewed colonial frontiers retain both tiers across the Wade, White, Victoria and CShapes periods', () => {
  const path = (id, north, south) =>
    sharedFrontierGuides[id].map(line => line.filter(([,lat]) => lat <= north && lat >= south))
      .sort((a,b) => b.length - a.length)[0];
  const victoria = { _frontierSet: 'histadmrecon_sasia_oceania', _frontierSource: 'recon:AUS-vic-counties-1849' };
  const cases = [
    { day: 18500701, guide: path('wade-survey', -37.1, -37.9), sides: ['Q18348382', 'Q35715'], record: 'ohm' },
    { day: 18501207, guide: path('victoria-south-australia', -34.5, -35.9), sides: ['Q18348382', 'Q35715'], record: 'ohm' },
    { day: 18510701, guide: path('nsw-victoria', -35.1, -36.6), sides: ['Q18348382', 'Q56850459'], record: 'ohm' },
    { day: 18900701, guide: path('victoria-south-australia', -35, -35.8), sides: [904, 903], record: 'cshapes' },
    { day: 18900701, guide: path('nsw-victoria', -35.1, -36.6), sides: [901, 904], record: 'cshapes' },
  ];
  for (const { day, guide, sides, record } of cases) {
    assert.ok(guide.length > 4, day);
    const frontier = guide.map(([x,y]) => [x - 0.025,y]);
    const admin = ink(guide, victoria);
    const inland = ink(guide.map(([x,y]) => [x+0.20,y-0.18]), victoria);
    const country = (id, path) => ink(path, { _rec: record, [typeof id === 'string' ? '_qid' : '_gw']: id });
    const strokes = [country(sides[0], frontier), country(sides[1], frontier.slice().reverse())];
    const evidence = { polities: new Set(sides), strokes };
    const input = [admin,inland];
    const aligned = alignReviewedFrontierInk(input, day, evidence, false, sharedFrontierGuides);
    const shares = aligned.filter(f => f.properties._frontierOrigin);
    assert.ok(shares.length > 0, 'subdivision retains ink on the reviewed frontier at ' + day);
    assert.ok(aligned.includes(inland), 'the inland boundary remains independent at ' + day);
    assert.strictEqual(strokes[0].geometry.coordinates, frontier, 'the country retains its own available stroke');
    const vertices = new Set(frontier.map(p => p.join(',')));
    assert.ok(shares.some(s => s.geometry.coordinates.some(p => vertices.has(p.join(',')))),
      'the subdivision carries the country source vertices at ' + day);
    const isOnFrontier = ([x,y]) => frontier.slice(1).some(([bx,by], i) => {
      const [ax,ay] = frontier[i], dx = bx - ax, dy = by - ay;
      return Math.abs(dx*(y-ay)-dy*(x-ax)) < 1e-11 &&
        x >= Math.min(ax,bx)-1e-10 && x <= Math.max(ax,bx)+1e-10 &&
        y >= Math.min(ay,by)-1e-10 && y <= Math.max(ay,by)+1e-10;
    });
    assert.ok(shares.every(s => s.geometry.coordinates.every(isOnFrontier)),
      'both tiers use the same path throughout the confirmed part at ' + day);
    assert.strictEqual(alignReviewedFrontierInk(input, day, { ...evidence, polities: new Set([sides[0]]) },
      false, sharedFrontierGuides), input, 'one side does not establish a frontier');
    if (day === 18501207) assert.strictEqual(alignReviewedFrontierInk(input, 18501206, evidence,
      false, sharedFrontierGuides), input, 'the northern part does not borrow a future survey');
  }
});

test('a two-owner stroke on one part does not prevent alignment to the adjoining one-owner stroke', () => {
  const guide = [[140, -39], [140,-38], [140,-37]];
  const county = ink(guide, { _frontierSet:'reconstruction', _frontierSource:'survey' });
  const own = [[139.95,-39],[139.95,-38],[139.95,-37]];
  const evidence = { polities:new Set([1,2]), strokes:[
    ink(own,{_gw:1,_rec:'cshapes'}),
    ink(own.slice(0,2).reverse(),{_gw:2,_rec:'cshapes'}),
  ] };
  const reviews = [{ set:'reconstruction', source:'survey', id:'frontier',
    from:18860101,until:19010101,sides:[1,2],record:'cshapes' }];
  const actual = alignReviewedFrontierInk([county],18900615,evidence,false,{ frontier:[guide] },reviews);
  const aligned = actual.filter(f => f.properties._frontierOrigin).flatMap(f => f.geometry.coordinates);
  assert.ok(aligned.some(([x,y]) => x === 139.95 && y < -38.5));
  assert.ok(aligned.some(([x,y]) => x === 139.95 && y > -37.5));
  assert.deepEqual(evidence.strokes[0].geometry.coordinates,own);
});
