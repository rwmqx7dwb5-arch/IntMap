/* hist-admin-continuity — a past date's first-level subdivisions are today's where a TRACKING source covers the ground
   and no record says it changed; ground no source covers is unknown and is not filled with today's line
   (js/admin-continuity.js · 利用者の規則 (C), 2026-12-02). The predicates are EVALUATED, not read (#R505). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { makeContinuity, evidenceOf, statedEdge, nearLines, linesOf, pieces, trackedGround, CONTINUITY_TOL_KM } from '../js/admin-continuity.js';
import { clipLines } from '../js/admin-present.js';
import { classify, isoTracking } from '../scripts/build-hist-admin-continuity.mjs';
import { codeOnly } from '../scripts/code-only.mjs';
import { liftFunction } from './helpers/lift-function.mjs';

const sq = (w, s, e, n) => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const unit = (g, open) => ({ type: 'Feature', geometry: g, properties: { _open: open ? 1 : 0 } });
const line = (pts) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties: {} });
const KM = 111.32, tol = CONTINUITY_TOL_KM;
const kept = (keep, pts) => clipLines([line(pts)], keep, pieces(tol / 2)).reduce((n, f) => n + f.geometry.coordinates.length - 1, 0);
const WORLD = unit(sq(-10, -10, 10, 10), true);

test('① silence counts only where a source tracks the ground: tracked → today\'s line, untracked → unknown, not filled', () => {
  const tracked = makeContinuity({ inForce: [], newer: [], tracked: [WORLD] }).keepModern();
  assert.ok(kept(tracked, [[1, 0.1], [1, 0.9]]) > 0, 'a line on tracked ground no record says changed is today\'s');
  const unknown = makeContinuity({ inForce: [], newer: [], tracked: [] }).keepModern();
  assert.equal(kept(unknown, [[1, 0.1], [1, 0.9]]), 0, 'with no source, today\'s line is not carried back (西暦 500 年に今の県境を出さない)');
  /* a record that says its unit in force is still today's tracks that ground too */
  assert.ok(kept(makeContinuity({ inForce: [unit(sq(0, 0, 2, 1), true)], newer: [], tracked: [] }).keepModern(), [[1, 0.1], [1, 0.9]]) > 0);
});

test('② a unit that has ended since is changed ground: today\'s lines inside it go, the line along its edge stays', () => {
  const r = makeContinuity({ inForce: [unit(sq(0, 0, 2, 1), false)], newer: [], tracked: [WORLD] }), keep = r.keepModern();
  assert.equal(kept(keep, [[1, 0.1], [1, 0.9]]), 0, 'today\'s line through the middle of a since-ended unit is not that date\'s');
  assert.ok(kept(keep, [[0, 0.1], [0, 0.9]]) > 0, 'the old unit\'s edge, where today\'s line runs along it');
  assert.ok(kept(keep, [[(tol / 2) / KM, 0.1], [(tol / 2) / KM, 0.9]]) > 0, 'within the tolerance it is the same boundary');
  /* on unknown ground the old unit's edge is still re-used (a boundary in force runs there) */
  assert.ok(kept(makeContinuity({ inForce: [unit(sq(0, 0, 2, 1), false)], newer: [], tracked: [] }).keepModern(), [[0, 0.1], [0, 0.9]]) > 0);
});

test('③ a unit of today whose record STATES a later start is changed ground; a derived start is not evidence', () => {
  const row = (s, e) => ['X', 4, s, 1, 1, e, 12, 31];
  assert.equal(evidenceOf(row(1997, 9999), { start: { raw: '1997-03-14' } }, 19900615, true), 'newer');
  assert.equal(evidenceOf(row(1997, 9999), { start: { raw: '1943', derived: true } }, 19900615, true), null);
  assert.equal(evidenceOf(row(1997, 9999), null, 19900615, true), null);
  assert.equal(evidenceOf(row(1800, 9999), { start: { raw: '1800' } }, 19900615, true), 'today');
  assert.equal(evidenceOf(row(1800, 1997), { start: { raw: '1800' } }, 19900615, false), 'ended');
  assert.equal(statedEdge({ raw: '' }), false);
  const keep = makeContinuity({ inForce: [], newer: [unit(sq(0, 0, 1, 1), true), unit(sq(1, 0, 2, 1), true)], tracked: [WORLD] }).keepModern();
  assert.equal(kept(keep, [[1, 0.1], [1, 0.9]]), 0, 'the line between two units that both began later');
  assert.ok(kept(keep, [[2, 0.1], [2, 0.9]]) > 0, 'their edge against tracked, unchanged ground');
});

test('④ a tile way in force at the date states a boundary there too', () => {
  const r = makeContinuity({ inForce: [unit(sq(0, 0, 2, 1), false)], newer: [], tracked: [WORLD] });
  /* the tiles' ways arrive as features; linesOf hands their coordinate runs to the rule, as js/time-admin1.js does */
  const ways = linesOf([line([[1, 0], [1, 1]]), { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: [[[5, 5], [5, 6]]] }, properties: {} }]);
  assert.equal(ways.length, 2);
  assert.ok(kept(r.keepModern(ways), [[1, 0.1], [1, 0.9]]) > 0);
  assert.equal(kept(r.keepModern([]), [[1, 0.1], [1, 0.9]]), 0);
});

test('⑤ the record\'s stroke steps aside where today\'s line runs along it, and beside tracked unchanged ground', () => {
  const near = nearLines([[[0, 0], [0, 1]]], tol);
  assert.equal(near((tol / 2) / KM, 0.5), true);
  assert.equal(near((tol * 2) / KM, 0.5), false);
  const r = makeContinuity({ inForce: [unit(sq(0, 0, 2, 1), false)], newer: [], tracked: [WORLD] });
  const era = (pts) => clipLines([line(pts)], r.keepEra(nearLines([], tol)), pieces(tol / 2)).length;
  assert.equal(era([[1, 0.1], [1, 0.9]]), 1, 'inside changed ground the record draws its line (山口村 moved it by kilometres)');
  assert.equal(era([[2, 0.1], [2, 0.9]]), 0, 'on the edge of tracked unchanged ground, today\'s line draws that boundary, never a coarse copy');
});

test('⑥ the tracking ledger: ISO 3166-2 from its first edition and after a change to the set, a researched system, Wikidata per unit', () => {
  const today = { f: [
    { i: 'AAA', n: 'A1|AA-01', g: sq(0, 0, 1, 1) },
    { i: 'BBB', n: 'B1|BB-01', g: sq(1, 0, 2, 1) },
    { i: 'CCC', n: 'C1|CC-01', g: sq(2, 0, 3, 1) },
    { i: 'DDD', n: 'D1|DD-01', g: sq(3, 0, 4, 1) },
    { i: 'DDD', n: 'D2|DD-02', g: sq(4, 0, 5, 1) },
  ] };
  const ledger = { isoFirst: '1998-12-15', inception: { 'DD-01': 18800101, 'DD-02': 19600101 },
    countries: { AAA: { isoFrom: '1998-12-15' }, BBB: { isoFrom: '2016-01-01' }, CCC: { isoFrom: '1998-12-15', system: { since: '1893-04-01' } }, DDD: { isoFrom: '1998-12-15' } } };
  const at = (t) => { const g = trackedGround(ledger, today, t), k = (L) => L.map((f) => f.properties.code).sort(); return { tracked: k(g.tracked), newer: k(g.newer), unknown: k(g.unknown) }; };
  assert.deepEqual(at(20230615), { tracked: ['AA-01', 'BB-01', 'CC-01', 'DD-01', 'DD-02'], newer: [], unknown: [] });
  assert.deepEqual(at(20100615).unknown, ['BB-01'], 'ISO records a change to BBB\'s set in 2016: before it, silence is not continuity');
  assert.deepEqual(at(19500615), { tracked: ['CC-01'], newer: ['DD-02'], unknown: ['AA-01', 'BB-01', 'DD-01'] },
    'DD-02 began in 1960: a recorded change to the set, so DD-01’s own inception does not show its boundary stood in 1950');
  assert.deepEqual(at(19700615).tracked, ['CC-01', 'DD-01', 'DD-02'], 'after the last recorded change, each dated unit is tracked from its own inception');
  assert.deepEqual(at(18500615), { tracked: [], newer: ['DD-01', 'DD-02'], unknown: ['AA-01', 'BB-01', 'CC-01'] });
});

test('⑦ which ISO 3166-2 changes alter the set — ISO\'s own wording, not a country', () => {
  const codes = new Set(['XX-AA', 'XX-BB']), id = (c) => c;
  assert.equal(classify('Deletion of the asterisk from XX-AA; Update List Source.', codes, id), null);
  assert.equal(classify('Addition of Indian system of transliteration.', codes, id), null);
  assert.equal(classify('Change of spelling of XX-AA.', codes, id), null);
  assert.equal(classify('Subdivisions added: XX-ZZ Some City.', codes, id), null, 'an addition at another level does not move a first-level line');
  assert.equal(classify('Subdivisions added: XX-BB New Province.', codes, id).why, 'added');
  assert.equal(classify('Subdivisions deleted: XX-QQ Old Province.', codes, id).why, 'removed');
  assert.equal(classify('Subdivisions added: XX-OLD New.', codes, (c) => (c === 'XX-OLD' ? 'XX-AA' : c)).why, 'added', 'a code later changed is read as today\'s');
  assert.equal(classify('Parent changes: XX-AA XX-P1 -> XX-P2.', codes, id).why, 're-parented');
});

test('a geographical grouping correction leaves a province with the same code traceable', () => {
  const tracked = isoTracking({ ID: [
    { 'Date Issued': '2002-05-21', Change: 'Subdivisions added: ID-MU Maluku Utara.' },
    { 'Date Issued': '2011-12-13', Change: 'Codes: Maluku (geographical unit) ID-MA -> ID-ML; Codes: ID-IJ Irian Jaya (province) -> ID-PA Papua.' },
  ] }, new Map(['ID-MA', 'ID-MU', 'ID-IJ', 'ID-PA'].map(code => [code, 'IDN']))).IDN;
  assert.equal(tracked.isoFrom, '2002-05-21');
  assert.deepEqual(tracked.unverifiedIsoCodes, { 'ID-IJ': 'replaced' });
});

test('⑧ the tile layer and the bundle are switched by today\'s supply, and the tolerance carries its three facts', () => {
  const src = fs.readFileSync(new URL('../js/time-admin1.js', import.meta.url), 'utf8');
  assert.match(src, /import\('\.\/admin-continuity\.js'\)/, 'the rule is loaded on travel, not in the start-up bundle');
  assert.doesNotMatch(src, /makeRegion/);
  const native = src.match(/const nativeVt = (.*?);/s);
  assert.ok(native, 'the tile layer has a native render filter');
  const filter = new Function('cfg', 'presentOn', 'return ' + native[1]);
  const dated = ['has', 'start_decdate'];
  const clipped = featureFilter(filter({ now: {} }, () => true)(dated), 'layers[0].filter');
  assert.equal(clipped.filter({}, { properties: { start_decdate: 1800, end_decdate: 1920 } }), false, 'the native renderer skips the clipped layer’s ways');
  assert.deepEqual(filter({ now: {} }, () => false)(dated), ['all', dated, ['has', 'end_decdate']], 'the native layer draws end-dated ways when clipping is off');
  assert.deepEqual(filter({}, () => false)(dated), dated, 'the third tier retains its dated filter');
  assert.match(src, /f\._z <= tz/, 'today\'s line is read only from the tiles the map is showing');
  const ac = fs.readFileSync(new URL('../js/admin-continuity.js', import.meta.url), 'utf8');
  const block = ac.slice(ac.indexOf('THE TOLERANCE, WITH ITS THREE FACTS'), ac.indexOf('export const CONTINUITY_TOL_KM'));
  for (const k of ['OBSERVATION', 'EXPIRES', 'OWNER']) assert.match(block, new RegExp(k));
});

test('⑨ the indexes are built lazily and answer exactly what a brute-force scan answers; the same lines are not handed to the map twice', () => {
  /* deterministic random polygons and lines over several 1° cells and across the 8° buckets */
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const polys = [], lines = [];
  for (let i = 0; i < 40; i++) {
    const cx = -20 + 40 * rnd(), cy = -20 + 40 * rnd(), r = 0.2 + 3 * rnd(), ring = [];
    for (let k = 0; k < 12; k++) { const a = (k / 12) * 2 * Math.PI, rr = r * (0.5 + rnd()); ring.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
    ring.push(ring[0]); polys.push(ring); lines.push(ring);
  }
  const inRing = (x, y, R) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const [xi, yi] = R[i], [xj, yj] = R[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const KM_LAT = 110.574, KMX = (y) => 111.32 * Math.max(Math.cos(y * Math.PI / 180), 0.05);   /* js/admin-continuity.js's own */
  const brute = (x, y) => lines.some((l) => l.some((a, j) => { if (!j) return false; const b = l[j - 1], kx = KMX(y);
    const ax = (a[0] - x) * kx, ay = (a[1] - y) * KM_LAT, vx = (b[0] - a[0]) * kx, vy = (b[1] - a[1]) * KM_LAT, nn = vx * vx + vy * vy;
    const t = nn ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / nn)) : 0; return (ax + t * vx) ** 2 + (ay + t * vy) ** 2 <= tol * tol; }));
  const r = makeContinuity({ inForce: polys.map((p) => unit({ type: 'Polygon', coordinates: [p] }, true)), newer: [], tracked: [] });
  const near = nearLines(lines, tol);
  let insides = 0, nears = 0;
  for (let i = 0; i < 20000; i++) {
    const x = -25 + 50 * rnd(), y = -25 + 50 * rnd();
    const want = polys.some((p) => inRing(x, y, p)); if (want) insides++;
    assert.equal(r.todayAt(x, y), want, `inside at ${x},${y}`);
  }
  for (const l of lines) for (const p of l) for (let k = 0; k < 3; k++) {
    const x = p[0] + 0.05 * (rnd() - 0.5), y = p[1] + 0.05 * (rnd() - 0.5), want = brute(x, y); if (want) nears++;
    assert.equal(near(x, y), want, `near at ${x},${y}`);
  }
  assert.ok(insides > 100 && nears > 100, 'the sample reaches both answers');
  /* presentNow hands a line set to the map only when its shape changed (an idle → render → idle loop held CI's page) */
  const src = fs.readFileSync(new URL('../js/time-admin1.js', import.meta.url), 'utf8');
  const code = codeOnly(src);
  const shapeKey = new Function(`return (${liftFunction(code, 'shapeKey')});`)();
  const A = [line([[1, 1], [2, 2]])], B = [line([[1, 1], [2, 2.0001]])];
  assert.equal(shapeKey(A), shapeKey([line([[1, 1], [2, 2]])]), 'the same lines are the same key');
  assert.notEqual(shapeKey(A), shapeKey(B), 'a moved vertex is a different key');
  assert.match(src, /if \(nowKey !== _nowKey\)/);
  const written = [];
  const writeTileRemainder = new Function('shapeKey', 'GE', 'writeSource', 'tileRemainderSrc',
    `let _vtoKey; return (${liftFunction(code, 'writeTileRemainder')});`)(
    shapeKey, () => ({ layers: { hasSource: id => id === 'remainder' } }),
    (id, data) => written.push([id, data.features]), 'remainder');
  writeTileRemainder(A);
  writeTileRemainder([line([[1, 1], [2, 2]])]);
  writeTileRemainder(B);
  assert.deepEqual(written, [['remainder', A], ['remainder', B]]);
});

test('⑩ eraWhole answers for a whole box only when keepEra would keep every point of it — and the clip is worked out once per unit', () => {
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sqAt = (x, y, r) => sq(x - r, y - r, x + r, y + r);
  const units = [];
  for (let i = 0; i < 30; i++) units.push(unit(sqAt(-20 + 40 * rnd(), -20 + 40 * rnd(), 0.3 + 2 * rnd()), rnd() < 0.5));
  const r = makeContinuity({ inForce: units, newer: [], tracked: [unit(sq(5, 5, 9, 9), true)] });
  const today = nearLines([[[0, -30], [0.5, 30]]], tol), keep = r.keepEra(today);
  let whole = 0, partial = 0;
  for (let i = 0; i < 400; i++) {
    const w = -25 + 50 * rnd(), s = -25 + 50 * rnd(), e = w + 0.1 + 2 * rnd(), n = s + 0.1 + 2 * rnd();
    if (r.eraWhole(w, s, e, n, today)) {
      whole++;
      for (let k = 0; k < 200; k++) { const x = w + (e - w) * rnd(), y = s + (s - s + n - s) * rnd(), x2 = x + 0.01, y2 = y + 0.01;
        assert.equal(keep(x, y, null, [x, y], [Math.min(x2, e), Math.min(y2, n)]), true, `a point keepEra drops inside a box eraWhole called whole (${w},${s},${e},${n})`); }
    } else partial++;
  }
  assert.ok(whole > 20 && partial > 20, `both answers are reached (${whole} whole, ${partial} not)`);
  const src = fs.readFileSync(new URL('../js/time-admin1.js', import.meta.url), 'utf8');
  assert.match(src, /eraKept\.get\(f\)/, 'a unit\'s clipped line is kept until the rule or the zoom step changes');
  assert.match(src, /nearModern\.reaches\(w, s, e, n\)/, 'only the units today\'s lines reach are asked again');
});
