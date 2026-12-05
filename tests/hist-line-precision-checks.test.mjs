/* (hist-line-precision) The precision of the historical lines the map already draws.
   1. A record whose lines measure several kilometres from where a finer record of the same day puts the same
      boundary is STROKED as approximate (js/hist-courses.js RECORD_PRECISION) — except the stretches a reviewed
      course redraws along the river or wall itself, which stay the surveyed line. The polygon is not touched.
   Run on synthetic rings whose answer is known, and against the shipped stroke ledger. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { importModule } from './helpers/import-module.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const doc = { createElement: () => ({}), head: { appendChild: () => {} } };

/* a river along 45° N from 20° E to 22° E and a coarse ring north of it whose south edge is a chord near it */
const RIVER = Array.from({ length: 201 }, (_, i) => [20 + i * 0.01, 45]);
const NORTH = [[20.2, 45.045], [21.8, 45.045], [21.8, 46], [20.2, 46], [20.2, 45.045]];
const EAST = [[23, 45], [24, 45], [24, 46], [23, 46], [23, 45]];
/* the substitution the builder writes: ring 0's edge 0 (vertices 0..1) is the river's vertices 20..180 */
const SUB = [[0, 1, 0, 20, 180]];

async function reader(global) {
  const win = {
    __IMBCOAST: { sets: { x: { global, rings: 2, draw: [1, 1] } } },
    __IMBCOURSE: { v: 1, courses: [{ line: RIVER, days: [1500101, 2500101] }], sets: { t: { global, rings: 2, sub: { 0: SUB } } } },
    [global]: { rings: [NORTH, EAST], feats: [] },
  };
  const { IntMapBorderCoast: BC } = await importModule('js/border-coast.js', { globals: { window: win, document: doc } });
  const { RECORD_PRECISION } = await importModule('js/hist-courses.js', { globals: {} });
  await BC.load(); await BC.loadCourses();
  const fc = { type: 'FeatureCollection', features: [NORTH, EAST].map((r, i) => ({ type: 'Feature', properties: { NAME: 'p' + i, BORDERPRECISION: 3 }, geometry: { type: 'Polygon', coordinates: [r] } })) };
  return { BC, RECORD_PRECISION, fc };
}
const flat = (feats) => feats.flatMap((f) => f.geometry.coordinates);

test('shared strokes retain exact surveyed vertices finer than five decimal places', async () => {
  const { BC } = await reader('__HISTCLIO');
  const a = [20, 45], b = [20.00000005, 45], c = [20.0000001, 45], d = [20.01, 45];
  const feature = coordinates => ({ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: {} });
  const paint = (features, nodes) => BC.strokedOnce({ type: 'FeatureCollection', features }, nodes).features;
  const path = [a, b, c, d];
  assert.deepEqual(paint([feature(path), feature(path.slice().reverse())]), [feature(path)]);
  assert.deepEqual(paint([feature([d, a]), feature(path)], [[a, d, b, c]]), [feature([d, c, b, a])]);
  const offset = [a, [b[0], 45.00000001], c, d];
  assert.deepEqual(paint([feature(path), feature(offset)]), [feature(path), feature(offset.slice(0, 3))]);
});

test('the pieces of a run with a course spliced in are the spliced run, cut where the course begins and ends', async () => {
  const { BC } = await reader('__HISTCLIO');
  const H = await importModule('js/hist-courses.js', { globals: {} });
  const C = { courses: [{ line: RIVER, days: [0, 1e9] }], sets: {} };
  const win = { __IMBCOURSE: C };
  const R = await H.open(win, doc);
  const V = BC.closedRing(NORTH);
  const whole = R.runs(V, 1, SUB)[0];
  const parts = R.pieces(V, 1, SUB);
  /* the course begins at the run's first vertex, so the run opens on the river */
  assert.deepEqual(parts.map((p) => p.course), [true, false]);
  /* end to end, sharing their meeting vertices, they are exactly the spliced run */
  const joined = parts.reduce((acc, p) => acc.concat(acc.length ? p.line.slice(1) : p.line), []);
  assert.deepEqual(joined, whole);
  /* the course piece is the river's own vertices, nothing interpolated */
  assert.deepEqual(parts[0].line, RIVER.slice(20, 181));
  /* with no substitution there is one piece, the run itself */
  assert.deepEqual(R.pieces(V, 1, []), [{ line: V, course: false }]);
});

test('a record measured approximate is stroked approximate, except a reviewed course; the polygon is untouched', async () => {
  const { BC, RECORD_PRECISION, fc } = await reader('__HISTCLIO');
  assert.equal(RECORD_PRECISION.__HISTCLIO.grade, 'approximate');
  const out = BC.wholeLines(fc, 2000701).features;
  const approx = out.filter((f) => f.properties.BORDERPRECISION === 1), solid = out.filter((f) => f.properties.BORDERPRECISION !== 1);
  /* the river stretch is solid and carries none of the upstream's class of the polygon's boundary */
  assert.equal(solid.length, 1);
  assert.equal(solid[0].properties.BORDERPRECISION, undefined);
  assert.deepEqual(flat(solid), [RIVER.slice(20, 181)]);
  /* everything else the record draws is approximate, and it is all still drawn */
  assert.ok(approx.length === 2 && approx.every((f) => f.properties.NAME));
  assert.deepEqual(flat(approx).at(-1), EAST);
  /* the polygons handed in keep their own properties */
  assert.deepEqual(fc.features.map((f) => f.properties.BORDERPRECISION), [3, 3]);
  /* outside the course's days the whole ring is the record's drawing */
  const before = BC.wholeLines(fc, 1000701).features;
  assert.ok(before.every((f) => f.properties.BORDERPRECISION === 1));
  assert.deepEqual(flat(before), [BC.closedRing(NORTH), EAST]);
});

test('a record that is not measured approximate is stroked exactly as before', async () => {
  const { BC, RECORD_PRECISION, fc } = await reader('__HISTBLATE');
  assert.equal(RECORD_PRECISION.__HISTBLATE, undefined);
  const out = BC.wholeLines(fc, 1000701).features;
  assert.equal(out.length, 2);
  assert.ok(out.every((f) => f.properties.BORDERPRECISION === 3));
});

test('every record listed as approximate is a bundle the stroke ledger marks, and states the measurement it rests on', async () => {
  const { RECORD_PRECISION } = await importModule('js/hist-courses.js', { globals: {} });
  const w = {}; new Function('window', readFileSync(join(ROOT, 'data', 'border-coast.js'), 'utf8'))(w);
  const globals = new Set(Object.values(w.__IMBCOAST.sets).map((s) => s.global));
  for (const [g, p] of Object.entries(RECORD_PRECISION)) {
    assert.ok(globals.has(g), g + ' is not a stroked bundle');
    assert.ok(p.seamMedianKm.every((x) => x > 1.73), g + ': a record within one z6 pixel is not approximate');
  }
});

test('the precision ledger aims at zero and names every stroked record', () => {
  const L = JSON.parse(readFileSync(join(ROOT, 'tests', 'hist-line-precision-ledger.json'), 'utf8'));
  assert.equal(L.target, 0);
  const w = {}; new Function('window', readFileSync(join(ROOT, 'data', 'border-coast.js'), 'utf8'))(w);
  for (const k of Object.keys(w.__IMBCOAST.sets)) assert.ok(L.records[k], k + ' is not in the ledger');
  for (const r of Object.values(L.records)) assert.ok(Number.isInteger(r.generationKm) && Number.isInteger(r.sourceKm) && Number.isInteger(r.doubledKm));
});

test('a ring no bundle hands over is judged by its feature\'s record (the era fallback fetches the sheet whole)', async () => {
  const win = { __IMBCOAST: { sets: {} } };
  const { IntMapBorderCoast: BC } = await importModule('js/border-coast.js', { globals: { window: win, document: doc } });
  win.__IMBCOURSE = { v: 1, courses: [], sets: {} };
  await BC.load(); await BC.loadCourses();
  const ring = NORTH.map((p) => p.slice());
  const fc = (rec) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: Object.assign({ NAME: 'x', BORDERPRECISION: 3 }, rec ? { _rec: rec } : {}), geometry: { type: 'Polygon', coordinates: [ring] } }] });
  assert.deepEqual(BC.wholeLines(fc('sheet')).features.map((f) => f.properties.BORDERPRECISION), [1]);
  /* a record not listed, or a feature that names none, is stroked as before */
  assert.deepEqual(BC.wholeLines(fc('ohm')).features.map((f) => f.properties.BORDERPRECISION), [3]);
  assert.deepEqual(BC.wholeLines(fc(null)).features.map((f) => f.properties.BORDERPRECISION), [3]);
  /* and the era layer's fallback tags what it fetches as the sheet record */
  const src = readFileSync(join(ROOT, 'js', 'time-borders.js'), 'utf8');
  assert.match(src, /_correctEra\(_asSheet\(j\),year\)/);
  assert.match(src, /_correctEra\(_asSheet\(c\),year\)/);
});

test('the border/subdivision seam: a national line on the subdivision line is one line, beside it is two', async () => {
  const { borderAdminSeam } = await import('../scripts/hist-line-precision.mjs');
  const ring = (dy) => [[20, 50 + dy], [21, 50 + dy], [21, 51], [20, 51], [20, 50 + dy]];
  const row = (n) => [n, 1, 1900, 1, 1, 1950, 1, 1, [[0]]];
  const rec = (key, b) => ({ key, b, draw: [1], file: key });
  const far = { national: { nearest: () => Infinity } };
  const mk = (dy) => [rec('nat', { rings: [ring(0)], feats: [row('N')] }), rec('adm', { levels: [4], rings: [ring(dy)], feats: [row('A')] })];
  /* the subdivision's southern edge on the border: one line */
  let [r] = borderAdminSeam(mk(0), far, 1925);
  assert.ok(r.oneKm > 300 && r.doubledKm === 0);
  /* 3 km north of it: two lines for one boundary */
  [r] = borderAdminSeam(mk(0.027), far, 1925);
  assert.ok(r.doubledKm > 60 && r.med > 2.5 && r.med < 3.5);
});

test('the border/subdivision seam measures the nearest residual sheet and reports whole-sheet fallback separately', async () => {
  const { borderAdminSeam } = await import('../scripts/hist-line-precision.mjs');
  const rings = [[[20, 50], [21, 50], [21, 51], [20, 51]], [[22, 50], [23, 50], [23, 51], [22, 51]]];
  const rec = (key, global) => ({ key, global, sheetEnd: 1886, draw: [1, 1], b: { rings,
    snaps: [1815, 1878].map((y, i) => ({ y, feats: [['N', null, [[i]]]] })) } });
  const full = rec('histeras', '__HISTERAS'), residual = rec('histerasrest', '__HISTERASREST');
  const admin = { key: 'admin', draw: [1], b: { levels: [4], rings: [rings[1]],
    feats: [['A', 4, 1800, 1, 1, 2000, 1, 1, [[0]]]] } };
  const present = { national: { nearest: () => Infinity } }, recs = [full, residual, admin];
  const normal = borderAdminSeam(recs, present, 1850);
  assert.deepEqual(normal.map(({ key, sheetYear }) => [key, sheetYear]), [['histerasrest', 1878]]);
  assert.ok(normal[0].oneKm > 300);
  const fallback = borderAdminSeam(recs, present, 1850, { sheetRoute: 'fallback' });
  assert.deepEqual(fallback.map(({ key, sheetYear }) => [key, sheetYear]), [['histeras', 1878]]);
  assert.deepEqual(borderAdminSeam(recs, present, 1900).map(({ key, sheetYear }) => [key, sheetYear]), [['histerasrest', 1878]]);
  assert.equal(borderAdminSeam(recs, present, 1900, { sheetRoute: 'fallback' })[0].sheetYear, 1878);
  const raw = borderAdminSeam(recs, present, 1850, { sheetRoute: 'raw' });
  assert.deepEqual(raw.map(({ key, sheetYear }) => [key, sheetYear]), [['histeras', 1815], ['histerasrest', 1815]]);
  assert.ok(raw.every(({ oneKm }) => oneKm === 0));
});

test('the seam measures the residual pieces in force and skips fills with no stroke', async () => {
  const { borderAdminSeam } = await import('../scripts/hist-line-precision.mjs');
  const ring = x => [[x, 50], [x + 1, 50], [x + 1, 51], [x, 51]];
  const before = [18900101, 19000701], after = [19000701, 19200101];
  const row = [null, 4, 1890, 1, 1, 1920, 1, 1, [[0]]];
  const admin = { key: 'admin', draw: [1], b: { levels: [4], rings: [ring(22)], feats: [row] } };
  const residual = { key: 'residual', global: '__HISTERASREST', draw: [1, 1], b: { rings: [ring(20), ring(22)],
    snaps: [{ y: 1900, feats: [['N', { on: before }, [[0]]]], blank: [[[1]]], blankWhen: [after] }] } };
  const snap = { key: 'snap', global: '__HISTCOASTSNAP', draw: [1], b: { rings: [ring(22)], feats: [row] } };
  const present = { national: { nearest: () => Infinity } };
  const recs = [admin, residual, snap];
  assert.equal(borderAdminSeam(recs, present, 1899)[0].oneKm, 0);
  const current = borderAdminSeam(recs, present, 1900);
  assert.deepEqual(current.map(r => r.key), ['residual']);
  assert.ok(current[0].oneKm > 300);
});

test('the seam measures the shared-frontier stroke only when both named owners and the subdivision source are in force', async () => {
  const { borderAdminSeam } = await import('../scripts/hist-line-precision.mjs');
  const { withoutSharedFrontierInk, partitionSharedFrontierComparisonInk, sharedFrontierComparisonOwners } = await import('../js/hist-admin-frontiers.js');
  const ring = y => [[20, y], [21, y], [21, y + 1], [20, y + 1]];
  const row = (owner, end, source, polygons = [[0]]) => ['owner', owner, 1899, 1, 1, ...end, polygons, null, source];
  const cshapes = { key: 'cs', global: '__CSHAPES', draw: [[[0, 1]]], b: { rings: [ring(45)],
    feats: [row(1, [1901, 1, 1]), row(2, [1900, 7, 1])] } };
  const admin = { key: 'admin', draw: [[[0, 1]], [[0, 1]]], b: { levels: [4], rings: [ring(45.027), ring(45.11)],
    feats: [row(4, [1901, 1, 1], 'reviewed', [[0], [1]])] } };
  const distantAdmin = { ...admin, key: 'distant-admin', b: { ...admin.b, rings: [ring(60)] } };
  const present = { national: { nearest: () => Infinity } };
  const review = { id: 'frontier', record: 'cshapes', sides: [1, 2], set: 'admin', source: 'reviewed',
    from: 19000101, until: 19010101, exhaustiveLandFrontiers: true };
  const guides = { frontier: [ring(45.027).slice(0, 2)] };
  const sharedFrontiers = {
    isSharedFrontierDay: day => review.from <= day && day < review.until,
    withoutSharedFrontierInk: (features, day, evidence) => withoutSharedFrontierInk(features, day, evidence, guides, [review]),
    partitionSharedFrontierComparisonInk: (features, day, evidence) => partitionSharedFrontierComparisonInk(features, day, evidence, guides, [review]),
    sharedFrontierComparisonOwners: (day, evidence) => sharedFrontierComparisonOwners(day, evidence, guides, [review]),
  };
  const seam = (records, year, sheetRoute, policy = sharedFrontiers) => borderAdminSeam([...records, distantAdmin], present, year,
    { sheetRoute, sharedFrontiers: policy })[0].doubledKm;
  assert.equal(seam([cshapes, admin], 1900), 0);
  const exteriorStillDrawn = { ...sharedFrontiers, withoutSharedFrontierInk: features => features };
  assert.ok(seam([cshapes, admin], 1900, 'normal', exteriorStillDrawn) > 60);
  const otherNational = { ...cshapes, global: '__OTHER' };
  assert.ok(seam([otherNational, cshapes, admin], 1900) > 60);
  assert.ok(seam([cshapes, admin], 1900, 'raw') > 60);
  assert.ok(seam([cshapes, admin], 1899) > 60);
  const oneOwner = { ...cshapes, b: { ...cshapes.b, feats: cshapes.b.feats.slice(0, 1) } };
  assert.ok(seam([oneOwner, admin], 1900) > 60);
  const otherRecord = { ...admin, b: { ...admin.b, feats: [row(4, [1901, 1, 1], 'other source')] } };
  assert.ok(seam([cshapes, otherRecord], 1900) > 60);

  const beyondEnd = [[21.06, 45.027], [21.13, 45.027], [21.13, 46], [21.06, 46]];
  const endGuide = { frontier: [beyondEnd.slice(0, 2)] };
  const tail = { ...admin, b: { ...admin.b, rings: [beyondEnd], feats: [row(4, [1901, 1, 1], 'reviewed')] } };
  const endPolicy = { ...exteriorStillDrawn, partitionSharedFrontierComparisonInk: (features, day, evidence) =>
    partitionSharedFrontierComparisonInk(features, day, evidence, endGuide, [review]) };
  assert.equal(seam([cshapes, tail], 1900, 'normal', endPolicy), 0);
  assert.ok(seam([cshapes, tail], 1900, 'raw', endPolicy) > 10);
});

test('precision counts the peak simultaneous ink of a dated residual edition', async () => {
  const { measureResidualInk } = await import('../scripts/hist-line-precision.mjs');
  const before = [19000101, 19000701], after = [19000701, 19010101];
  const b = { snaps: [{ y: 1900, cuts: [19000701], feats: [
    [['N'], null, [[0]]],
    [['N'], { on: before }, [[1]]],
  ], blank: [[[0], [2]]], blankWhen: [after] }] };
  const ink = [
    { generationKm: 3, sourceKm: 4, km: 4 },
    { generationKm: 5, sourceKm: 2, km: 5 },
    { generationKm: 7, sourceKm: 10, km: 10 },
  ];
  const measured = measureResidualInk(b, ink, [1886, 1900], 1900);
  assert.deepEqual([measured.generationKm, measured.sourceKm, measured.km], [10, 14, 14]);
  assert.ok(measured.kmYears > 11 && measured.kmYears < 12);
});
