import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { makeAtlasState } from '../js/atlas-state.js';
import { gradeMap, sectionsRead, validateMapState } from '../scripts/atlas-eval/map-state.mjs';

const source = 'https://example.org/rail-feed';
const point = (name, lng, lat) => ({ name, lng, lat, source });
const ends = [point('West terminal', 0, 0), point('East terminal', 3, 0)];
const via = [point('North bend', 0.5, 0.5), point('Plateau', 1.5, 1)];
const viewport = { west: -1, east: 4, south: -1, north: 2 };
const simplified = [[0, 0], [1, 1], [2, 1], [3, 0]];
const mapState = { route: { shape: 'actual', mode: 'rail', ends, via, withinKm: 2,
  reference: { source, coordinates: simplified }, why: 'Show this rail service' } };
const segment = (coordinates, props = {}) => ({ coordinates, basis: 'published', source, mode: 'HIGHSPEED_RAIL', ...props });
const route = (id, ...segments) => ({ id, revision: 'v1', segments });
const grade = (...items) => gradeMap(mapState, { viewport, routeGeometry: { items, complete: true } });

test('the cited Eurostar task grades the same displayed rail route, never a bus left on the map', () => {
  const key = JSON.parse(readFileSync(new URL('../scripts/atlas-eval/answer-key.json', import.meta.url), 'utf8'));
  const q = key.questions.find((q) => q.id === 'eurostar-london-brussels');
  const viewport = { west: -1, east: 5, south: 49, north: 53 };
  const snapshot = {
    viewport,
    objects: { items: [{ id: 'kyoto-bus', kind: 'route' }] },
    routeGeometry: { complete: true, items: [route('kyoto-bus', segment([[135.7, 35], [135.8, 35.1]], { mode: 'BUS' }))] },
  };
  const g = gradeMap(q.mapState, snapshot);
  assert.equal(g.verdict, 'mismatch');
  assert.deepEqual(g.criteria.map((c) => [c.criterion, c.verdict]), [['view', 'match'], ['route', 'mismatch']]);
  const coordinates = q.mapState.view.contains.map(({ lng, lat }) => [lng, lat]);
  snapshot.routeGeometry.items.push(route('joined-endpoints', segment(coordinates)));
  assert.match(gradeMap(q.mapState, snapshot).criteria[1].detail, /misses Cheriton Channel Tunnel portal/);
  const reference = q.mapState.route.reference.coordinates;
  snapshot.routeGeometry.items = [route('alignment', segment(reference))];
  assert.equal(gradeMap(q.mapState, snapshot).verdict, 'match');
  const excursion = [...reference.slice(0, -1), [4.9, 52.37], reference.at(-1)];
  snapshot.routeGeometry.items = [route('other-city', segment(excursion))];
  assert.equal(gradeMap(q.mapState, snapshot).verdict, 'mismatch');
});

test('a geographically faithful simplification passes, while the same endpoints and wrong course fail', () => {
  const correct = grade(route('correct-simplified', segment(simplified)));
  assert.equal(correct.verdict, 'match');
  assert.equal(correct.criteria[0].detail.split(' — source: ').at(-1), source);
  assert.equal(grade(route('straight', segment([simplified[0], simplified.at(-1)]))).verdict, 'mismatch');
  assert.equal(grade(route('reverse', segment(simplified.toReversed()))).verdict, 'mismatch');
  const wrongOrder = [simplified[0], [0, 1.5], [1.5, 1], [0.5, 0.5], simplified.at(-1)];
  assert.match(grade(route('wrong-order', segment(wrongOrder))).criteria[0].detail, /misses Plateau in the required order/);
  assert.equal(grade(route('station-chords', segment(simplified, { basis: 'stop_sequence' }))).verdict, 'mismatch');
  assert.equal(grade(route('unsupported', segment(simplified, { source: null }))).verdict, 'unobserved');
  assert.equal(grade(route('bus', segment(simplified, { mode: 'BUS' }))).verdict, 'mismatch');
  assert.equal(grade(route('old-train', segment(simplified.map(([x, y]) => [x + 20, y])))).verdict, 'mismatch');
  assert.equal(grade(route('first-half', segment(simplified.slice(0, 2))), route('last-half', segment(simplified.slice(1)))).verdict, 'mismatch');
  assert.equal(grade(route('gapped', segment(simplified.slice(0, 2)), segment(simplified.slice(2)))).verdict, 'mismatch');
  assert.equal(grade(route('joined', segment(simplified.slice(0, 2)), segment(simplified.slice(1)))).verdict, 'match');
  assert.equal(gradeMap(mapState, { viewport }).verdict, 'unobserved');
  assert.equal(gradeMap(mapState, { routeGeometry: { items: [] } }).verdict, 'mismatch');
  assert.equal(gradeMap(mapState, { routeGeometry: { items: [], complete: false } }).verdict, 'unobserved');
});

test('an unreferenced interval is unobserved; both directions of a known interval are checked', () => {
  const run = (reference, coordinates) => gradeMap({ route: { ...mapState.route, reference, via: [] } },
    { viewport, routeGeometry: { items: [route('display', segment(coordinates))] } });
  const line = [[0, 0], [0, 1], [3, 1], [3, 0]];
  const shortcut = [[0, 0], [3, 0]];
  const folded = [[0, 0], [2, 0], [2, 1], [2, 0], [3, 0]];
  assert.equal(run(undefined, line).verdict, 'unobserved');
  assert.equal(run({ source, coordinates: line }, shortcut).verdict, 'mismatch',
    'the middle of the displayed chord is far from the reference even though both vertices lie on it');
  assert.equal(run({ source, coordinates: folded }, shortcut).verdict, 'mismatch',
    'the shortcut lies on the reference but omits an entire branch');
  assert.equal(run({ source, coordinates: shortcut }, folded).verdict, 'mismatch',
    'the reference is covered but the drawing includes a detour');
});

test('a schematic request accepts its direct line, independently of real route evidence', () => {
  const input = { route: { ...mapState.route, shape: 'schematic', via: [], reference: undefined } };
  const items = [route('schematic', segment([simplified[0], simplified.at(-1)], { basis: 'schematic', source: null }))];
  assert.equal(gradeMap(input, { viewport, routeGeometry: { items } }).verdict, 'match');
  assert.equal(gradeMap(mapState, { viewport, routeGeometry: { items } }).verdict, 'mismatch');
  assert.deepEqual(sectionsRead([{ mapState: input }]), ['routeGeometry', 'viewport']);
  const vocab = { sections: new Set(['routeGeometry']) };
  assert.deepEqual(validateMapState(mapState, vocab), []);
  assert.match(validateMapState({ route: { ...mapState.route, via: [], reference: undefined } }, vocab).join(' '), /interior reference/);
});

test('splits at the antimeridian preserve continuity and a directed course', () => {
  const input = { route: { ...mapState.route, ends: [point('East of 178°E', 179, 0), point('West of 178°W', -179, 0)],
    reference: { source, coordinates: [[179, 0], [180, 0.5], [-179, 0]] }, via: [point('Date line', 180, 0.5)] } };
  const items = [route('across-the-date-line', segment([[179, 0], [180, 0.5]]), segment([[-180, 0.5], [-179, 0]]))];
  const viewport = { west: 178, east: -178, south: -1, north: 1 };
  assert.equal(gradeMap(input, { viewport, routeGeometry: { items } }).verdict, 'match');
});

test('the explicit browser snapshot reads the selected drawn features and their own provenance', (t) => {
  const feature = (coordinates, properties) => ({ geometry: { type: 'LineString', coordinates }, properties });
  const coordinates = [simplified.slice(0, 2), simplified.slice(1)];
  const attrs = { rs: 'asked-set', alt: 1, op: 1, travelMode: 'RAIL', shapeBasis: 'published', sourceUrl: source };
  const state = makeAtlasState();
  let lineVisible = true, directionsVisible = true;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = { ...globalThis.window, IntMapRouting: { visible: () => directionsVisible } };
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
  });
  const nativeFeatures = [
    feature(coordinates[1], { ...attrs, rs: 'wrong-set', alt: 0, op: 0.55 }),
    feature(coordinates[0], { ...attrs, routeRevision: 'asked-set:1', segmentIndex: 0, shapeId: 'A' }),
    feature(coordinates[1], { ...attrs, routeRevision: 'asked-set:1', segmentIndex: 1, shapeId: 'B' }),
  ];
  const engine = {
    camera: { getZoom: () => 6, getBounds: () => ({
      getWest: () => viewport.west, getEast: () => viewport.east, getSouth: () => viewport.south, getNorth: () => viewport.north,
    }) },
    render: { drawn: () => ({ observable: true, surfaces: { native: { state: 'drawn', rev: 1, owners: ['map.route'] }, uploads: { state: 'drawn', rev: 2 } } }) },
    scene: { getStyle: () => ({ layers: [
      { id: 'decorations', source: 'native', type: 'symbol' },
      { id: 'route-path', source: 'native', type: 'line' },
      { id: 'transparent', source: 'uploads', type: 'line', paint: { 'line-opacity': 0 } },
    ] }) },
    layers: {
      isVisible: (id) => id !== 'route-path' || lineVisible,
      sourceData: () => ({ features: nativeFeatures }),
    },
  };
  state.registerDefaultProviders({ GE: () => engine });
  assert.equal(Object.hasOwn(state.snapshot(), 'routeGeometry'), false, 'ordinary turn snapshots omit the full coordinates');
  const snapshot = () => state.snapshot({ only: sectionsRead([{ mapState }]) });
  const shown = snapshot();
  assert.equal(gradeMap(mapState, shown).verdict, 'match');
  const [item] = shown.routeGeometry.items;
  assert.equal(shown.routeGeometry.items.length, 1);
  assert.deepEqual([item.id, item.revision, item.segments.map((s) => s.shapeId)], ['asked-set', 'asked-set:1', ['A', 'B']]);
  lineVisible = false;
  assert.equal(gradeMap(mapState, snapshot()).verdict, 'mismatch', 'visible markers do not witness a visible route');
  lineVisible = true;
  directionsVisible = false;
  assert.equal(gradeMap(mapState, snapshot()).verdict, 'mismatch', 'a hit target alone does not witness a visible route');
});
