/* (hist-fill-unit-dates) data/hist-admin-fill.js decides, PER UNIT, how far back a present-day first-level unit is
   drawn: a unit Wikidata dates from its own stated lives; an undated unit, as continuous with today, down to its
   country's verified formation (the later of the CShapes run of the country holding its ground on CShapes' last day
   and the country's researched system date). No country is cut at the latest founding of its units and none is
   refused whole. Two outline pieces with a sourced different history (scripts/histadmin/outline-parts.json): the
   Amami Islands, which Natural Earth files under JP-47 Okinawa, and the Tokara Islands — both under United States
   administration from SCAPIN-677 until 1952 / 1953. Each rule is evaluated (#R505), synthetically and on the shipped
   bytes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { formationFloor, prepareUnits, unitLives, checkFillRole, runStart, dayAfter, splitYmd, OPEN_END, FLOOR_WHY } from '../scripts/build-hist-admin-fill.mjs';
import { build as buildContinuity, continuityInceptions, isoTracking, todayUnits } from '../scripts/build-hist-admin-continuity.mjs';
import { makeContinuity, outlineTrackingKey, trackedGround } from '../js/admin-continuity.js';
import { unitPieces, readOutlineParts, readOutlineRoles, readPublishedFillLives, outlineShapeKey, outlineIdentityConflicts } from '../scripts/histadmin/outline-parts.mjs';
import { holeWhy, neGrid, fillInceptionProblems } from '../scripts/hist-fidelity.mjs';
import { collectBundles, BUILDER_REASONS, ALLOWED_REASONS } from '../scripts/hist-not-drawn.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (rel) => { const s = fs.readFileSync(path.join(ROOT, rel), 'utf8'); return JSON.parse(s.slice(s.indexOf('=') + 1).replace(/;\s*$/, '')); };
const NE = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'admin1-world.json.gz'))));
const k0 = (f) => f[2] * 10000 + f[3] * 100 + f[4], k1 = (f) => f[5] * 10000 + f[6] * 100 + f[7];
const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
const holds = (b, f, x, y) => f[8].some((poly) => inRing(b.rings[poly[0]], x, y) && !poly.slice(1).some((ri) => inRing(b.rings[ri], x, y)));
const drawnAt = (b, x, y, t) => b.feats.filter((f) => k0(f) <= t && t < k1(f) && holds(b, f, x, y)).map((f) => f[10]);

/* ── the per-unit floor ────────────────────────────────────────────────────────────────────── */
test('① an undated unit is floored at the later of its home country\'s CShapes run and the researched system date', () => {
  const era = { present: 20200101, window: 18860101, homeSince: (gw) => ({ 740: 18860101, 369: 19910824 })[gw] ?? null };
  assert.deepEqual(formationFloor(740, null, era), [18860101, 'window'], 'a run reaching CShapes\' first day stops there');
  assert.deepEqual(formationFloor(740, 18930401, era), [18930401, 'system'], 'the system date, being later, sets it');
  assert.deepEqual(formationFloor(369, null, era), [19910824, 'home'], 'Ukraine\'s run, not Kievan Rus\'');
  assert.deepEqual(formationFloor(369, 18000101, era), [19910824, 'home'], 'an earlier system date does not move a later run');
  assert.deepEqual(formationFloor(null, 18930401, era), [20200101, 'present'], 'no home: drawn where the present-day map is');
  assert.deepEqual(formationFloor(999, null, era), [20200101, 'present'], 'a home with no run to the last day: the same');
  for (const [, why] of [formationFloor(740, null, era), formationFloor(369, null, era), formationFloor(null, null, era), formationFloor(740, 18930401, era)]) assert.ok(FLOOR_WHY[why], why);
});

test('raw entity lives gain a window from administrative evidence; an undated unit has a derived life', () => {
  const wd = { qid: 'Q2', s: 18881203, e: null, lives: [{ qid: 'Q1', s: 18711226, e: 18760821 }, { qid: 'Q2', s: 18881203, e: null }] };
  assert.deepEqual(unitLives(wd, [19000101, 'home'], 10000101), []);
  assert.deepEqual(unitLives(wd, null, 10000101, { published: [[18720101, 18730101]], trackedFrom: 19981215 }).map((l) => [l.qid, l.start, l.end]),
    [['Q1', 18720101, 18730101], ['Q2', 19981215, OPEN_END]]);
  assert.deepEqual(unitLives(null, [18930401, 'system'], 10000101), []);
  assert.deepEqual(unitLives(null, [18930401, 'system'], 10000101, { trackedFrom: 18700101 }).map((l) => [l.start, l.end]), [[18930401, OPEN_END]]);
});

test('a cited subdivision role limits only the named units, with their earlier lives kept as evidence', () => {
  const roleStart = 19010415;
  const roles = new Map([
    ['FR-01', { parent: 'FRA', from: roleStart }],
    ['FR-03', { parent: 'FRA', from: roleStart }],
  ]);
  const geometry = { type: 'Polygon', coordinates: [[[10, 10], [11, 10], [11, 11], [10, 11], [10, 10]]] };
  const ne = { f: ['FR-01', 'FR-02', 'FR-03'].map((code) => ({ n: 'Unit|' + code, i: 'FRA', g: geometry })) };
  const wd = { qid: 'Q3', s: 18800101, e: null, lives: [
    { qid: 'Q1', s: 17900101, e: 18400101 },
    { qid: 'Q2', s: 18600101, e: 19050101 },
    { qid: 'Q3', s: 18800101, e: null },
  ] };
  const spans = new Map([['FR-01', wd], ['FR-02', { qid: 'Q4', s: 18700101, e: null }]]);
  const era = { present: 20200101, window: 18860101, homeCode: () => 220, homeSince: () => 18860101 };
  const { units: [bounded, sibling, undated] } = prepareUnits(ne, spans, era, { systems: new Map(), parts: [], roles,
    published: { 'FRA/FR-02': [[18700101, 18710101]] }, tracked: new Map() });
  const lives = (u) => unitLives(u.wd, u.floor, 10000101, u.evidence);
  assert.strictEqual(bounded.wd, wd, 'pre-role inception records remain attached to the unit');
  assert.deepEqual(lives(bounded).map((l) => [l.qid, l.start, l.end, l.sourceStart]),
    [['Q2', roleStart, 19050101, 18600101], ['Q3', roleStart, OPEN_END, 18800101]]);
  assert.deepEqual(lives(sibling).map((l) => [l.start, l.end]), [[18700101, 18710101]]);
  assert.deepEqual(undated.floor, [18860101, 'window']);
  assert.equal(lives(undated)[0].start, roleStart);
});

test('an entity’s early date cannot create a subdivision or an older present-day outline', () => {
  const sample = {
    wikidata: { inception: { 'AM-ER': -7809899, 'TR-53': 1000101, 'AT-9': 4340101, 'GE-TB': 4550101, 'UA-30': 5610101, 'GB-EDH': 6010101 } },
  };
  const roles = readOutlineRoles();
  const published = readPublishedFillLives();
  const admits = checkFillRole(sample, { roles, published, tracked: new Map([['TUR', 19981215]]) });
  for (const [code, parent, date] of [
    ['AM-ER', 'ARM', 19000101], ['AT-9', 'AUT', 19220101], ['TR-53', 'TUR', 19000101],
    ['GE-TB', 'GEO', 19000101], ['UA-30', 'UKR', 19540425], ['GB-EDH', 'GBR', 19960331],
  ]) assert.equal(admits(code, parent, date, date + 1), false, code);
  assert.equal(admits('AM-ER', 'ARM', 19951214, 19951215), false);
  assert.equal(admits('AM-ER', 'ARM', 19951215, 19951216), true);
  assert.equal(admits('AT-9', 'AUT', 19540901, 19540902), true);
  assert.equal(admits('GB-EDH', 'GBR', 19960401, 19960402), true);
  assert.equal(admits('GE-TB', 'GEO', 19951219, 19951220), true);
  assert.equal(admits('UA-30', 'UKR', 19911226, 19911227), true);
  assert.equal(admits('TR-53', 'TUR', 19981215, 19981216), true);
});

test('continuity does not turn a raw entity date or a bounded former fill period into an open role', () => {
  const row = (code) => ['Unit', 4, 1995, 12, 15, 9999, 1, 1, [], {}, code, 'FRA'];
  const fill = { wikidata: { inception: { 'FR-01': 3000101, 'FR-02': 3000101, 'FR-03': 3000101, 'FR-04': 3000101 } },
    feats: ['FR-01', 'FR-02', 'FR-03', 'FR-04'].map(row) };
  const units = new Map(fill.feats.map((f) => [f[10], f[11]]));
  const roles = new Map([['FR-04', { parent: 'FRA', from: 19000101, outlineFrom: 20000101 }]]);
  const published = { 'FRA/FR-01': [[19950101, 19960101]], 'FRA/FR-02': [[19940101, OPEN_END]] };
  assert.deepEqual(continuityInceptions(fill, units, { FRA: { isoFrom: '1998-12-15' } }, { roles, published, parts: [] }),
    { inception: { 'FR-04': 20000101 }, trackedSince: { 'FR-02': 19951215, 'FR-04': 20000101 } });
  const today = { f: ['FR-01', 'FR-02'].map((code) => ({ i: 'FRA', n: 'Unit|' + code, g: null })) };
  const ledger = { inception: {}, trackedSince: { 'FR-01': 19800101, 'FR-02': 19951215 } };
  const got = trackedGround(ledger, today, 19850101);
  assert.deepEqual(got.tracked.map((f) => f.properties.code), ['FR-01']);
  assert.deepEqual(got.newer, [], 'a later tracking start does not claim the unit was new or invalidate its neighbour');
});

test('ISO 3166-2 follows its canonical country even if an outline elsewhere shares its code prefix', () => {
  const countries = isoTracking({ NL: [], UA: [], US: [] }, todayUnits(NE));
  assert.equal(countries.NLD.iso2, 'NL');
  assert.equal(countries.UKR.iso2, 'UA');
  assert.equal(countries.USA.iso2, 'US');
  for (const id of ['SXM', 'RUS', 'PRI']) assert.equal(countries[id], undefined);
  const roles = readOutlineRoles();
  for (const code of ['NL-BQ1', 'NL-BQ2', 'NL-BQ3']) assert.deepEqual(roles.get(code), { parent: 'NLD', from: 20101010 });
});

test('ISO identifier notices distinguish withdrawal, replacement and later re-use', () => {
  const issue = (day, Change) => ({ 'Date Issued': day, Change });
  const codes = Array.from({ length: 15 }, (_, i) => 'ZZ-' + String(i + 1).padStart(2, '0'));
  const units = new Map(codes.map(code => [code, 'ZZZ']));
  units.set('YY-01', 'ZZZ');
  const { ZZZ } = isoTracking({ ZZ: [
    issue('2021-01-01', 'Subdivisions added: ZZ-02 New County. ZZ-10 New Province.'),
    issue('2020-01-01', 'Deletion of counties ZZ-01, ZZ-02 and ZZ-03; Change of subdivision code from ZZ-04 to ZZ-05, ZZ-06 to ZZ-07; Parent changes: ZZ-08 ZZ-09 -> ZZ-10.'),
    issue('2019-01-01', 'Subdivisions deleted: ZZ-10 - ZZ-12 (see YY-01). Subdivisions added: ZZ-14 New County. Codes: A name: ZZ-13 -> ZZ-14. Deletion of subdivision code: ZZ-15.'),
    issue('2018-01-01', 'Deletion of an asterisk from ZZ-08; Deletion of canton ZZ-09 in fra.'),
  ] }, units);
  assert.deepEqual(ZZZ.unverifiedIsoCodes, {
    'ZZ-01': 'withdrawn', 'ZZ-02': 'reused', 'ZZ-03': 'withdrawn', 'ZZ-04': 'replaced',
    'ZZ-06': 'replaced', 'ZZ-10': 'reused', 'ZZ-11': 'withdrawn', 'ZZ-12': 'withdrawn', 'ZZ-13': 'replaced', 'ZZ-15': 'withdrawn',
  });
});

test('the pinned ISO notices withhold stale outlines from new fill and country-wide continuity', () => {
  const { countries: history } = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/histadmin/iso3166-changes.json'), 'utf8'));
  const countries = isoTracking(history, todayUnits(NE));
  const reviewed = [
    ['MKD', 'MK-57', 'withdrawn'], ['MKD', 'MK-05', 'replaced'], ['NOR', 'NO-19', 'withdrawn'],
    ['EST', 'EE-44', 'replaced'], ['MAR', 'MA-01', 'reused'],
  ];
  for (const [parent, code, status] of reviewed) assert.equal(countries[parent].unverifiedIsoCodes[code], status);
  assert.equal(countries.NOR.unverifiedIsoCodes['NO-03'], undefined);
  assert.equal(countries.AUS.unverifiedIsoCodes, undefined);
  assert.equal(countries.JPN.unverifiedIsoCodes, undefined);

  const controls = [['NOR', 'NO-03'], ['AUS', 'AU-NSW'], ['JPN', 'JP-20']];
  const checked = [...reviewed, ...controls, ['LVA', 'LV-001']];
  const fill = load('data/hist-admin-fill.js');
  const aglona = fill.feats.find(row => row[10] === 'LV-001' && row[11] === 'LVA');
  assert.ok(aglona, 'the cover still has the previously published Aglona outline');
  const sample = { wikidata: { inception: {} }, rings: fill.rings,
    floor: Object.fromEntries(checked.map(([, code]) => [code, [19000101, 'home']])) };
  const admits = checkFillRole(sample, { ne: NE, roles: new Map(),
    published: { 'LVA/LV-001': [[20200101, 20210630]] } });
  for (const [parent, code, historicStatus] of [...reviewed, ...controls]) {
    assert.equal(admits(code, parent, 20210101, 20210102), !historicStatus, code);
  }
  assert.equal(admits('LV-001', 'LVA', 20200101, 20210630, aglona), true, 'the previously published bounded span remains');
  assert.equal(admits('LV-001', 'LVA', 20211125, 20211126, aglona), false, 'it is not reopened at the ISO issue date');

  const today = { f: checked.map(([i, code]) => ({ i, n: 'Unit|' + code, g: null })) };
  const ground = trackedGround({ isoFirst: '1998-12-15', countries }, today, 20221125);
  assert.deepEqual(ground.tracked.map(f => f.properties.code), ['NO-03', 'AU-NSW', 'JP-20']);
  assert.deepEqual(ground.unknown.map(f => f.properties.code), [...reviewed.map(([, code]) => code), 'LV-001']);
  assert.deepEqual(ground.newer, [], 'ISO publication does not assert the legal first day of any outline');
});

test('a prior fill window applies to its exact outline when the subdivision code is claimed by two identities', () => {
  const ring = (x) => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]];
  const rings = [ring(0), ring(2), ring(4), ring(6)];
  const f = (i, code, hasc) => ({ n: 'Unit|' + code + '|' + hasc, i: 'FRA', g: { type: 'Polygon', coordinates: [rings[i]] } });
  const ne = { f: [f(0, 'FR-01', 'FR.AA'), f(1, 'FR-01', 'FR.BB'), f(2, 'FR-02', 'FR.CC'), f(3, 'FR-02', 'FR.CC')] };
  assert.deepEqual([...outlineIdentityConflicts(ne)], ['FRA/FR-01']);
  const rotated = [rings[0][2], rings[0][3], rings[0][0], rings[0][1], rings[0][2]];
  const shape = outlineShapeKey([[rings[0]]]);
  assert.equal(outlineShapeKey([[rotated.reverse()]]), shape);
  const raw = { wikidata: { inception: {} }, floor: { 'FR-01': [19000101, 'home'], 'FR-02': [19000101, 'home'] }, rings };
  const gate = checkFillRole(raw, { ne, roles: new Map(), expiries: new Map(), continuations: new Map(), tracked: new Map([['FRA', 20000101]]),
    published: { 'FRA/FR-01': [[19700101, 19800101]] }, publishedShapes: { 'FRA/FR-01': { [shape]: [[19700101, 19800101]] } } });
  const row = (i) => [...Array(8), [[i]]];
  assert.equal(gate('FR-01', 'FRA', 19700101, 19700102, row(0)), true);
  assert.equal(gate('FR-01', 'FRA', 19700101, 19700102, row(1)), false);
  assert.equal(gate('FR-01', 'FRA', 20000101, 20000102, row(0)), false, 'country tracking cannot distinguish the two ISO claimants');
  assert.equal(gate('FR-02', 'FRA', 20000101, 20000102, row(2)), true);
  assert.equal(gate('FR-02', 'FRA', 20000101, 20000102, row(3)), true);
});

test('① the CShapes run reads inclusive last days and stops at the first break', () => {
  assert.equal(dayAfter(19450814), 19450815);
  assert.equal(dayAfter(19000228), 19000301, '1900 is not a leap year');
  assert.equal(dayAfter(20000228), 20000229);
  assert.equal(dayAfter(19991231), 20000101);
  const rows = [[740, 18860101, 19450814], [740, 19450815, 19460128], [740, 19460129, 20191231], [7, 18860101, 19000101], [7, 19100101, 20191231], [2, 18860101, 19590102]];
  assert.equal(runStart(rows, 740, 20191231), 18860101);
  assert.equal(runStart(rows, 7, 20191231), 19100101, 'a gap breaks the run');
  assert.equal(runStart(rows, 2, 20191231), null, 'no row on the last day: no run');
  const nested = [[1, 19000101, 19991231], [1, 19100101, 19191231], [1, 19900101, 20191231]];
  assert.equal(runStart(nested, 1, 20191231), 19000101, 'a nested interval does not break the continuous run');
});

test('① a stamp before year 0 decodes to a real month and day (a unit\'s own date can be BC)', () => {
  /* measured 2026-12-04: AM-ER's Wikidata P571 (781 BC, −7809899) shipped as «−780-98-99» */
  assert.deepEqual(splitYmd(-7809899), [-781, 1, 1]);
  assert.deepEqual(splitYmd(-4999385), [-500, 6, 15]);
  assert.deepEqual(splitYmd(19450814), [1945, 8, 14]);
});

/* ── no country-wide rule on the shipped bundle ────────────────────────────────────────────── */
test('② the shipped fill has no country-wide refusal, and a country with a unit before its own date still draws its others', () => {
  const fill = load('data/hist-admin-fill.js');
  for (const k of Object.keys(fill.refused)) assert.match(k, /\//, 'a country-wide refusal survived: ' + k);
  assert.deepEqual(fillInceptionProblems([{ file: 'data/hist-admin-fill.js', b: fill }]), []);
  /* one instance, found in the data: on some date a unit of a country is before its OWN floor while a sibling is drawn */
  const own = (c) => (fill.inception[c] != null ? fill.inception[c] : fill.floor[c] ? fill.floor[c][0] : null);
  const byC = new Map();
  for (const f of NE.f) { const c = String(f.n).split('|').find((p) => /^[A-Z]{2}-[A-Z0-9]{1,3}~?$/.test(p)); if (c) { if (!byC.has(f.i)) byC.set(f.i, new Set()); byC.get(f.i).add(c); } }
  let found = null;
  for (const f of fill.feats) {
    const t = k0(f);
    const late = [...byC.get(f[11]) || []].find((c) => c !== f[10] && own(c) != null && own(c) > t);
    if (late) { found = [f[11], f[10], t, late, own(late)]; break; }
  }
  assert.ok(found, 'no country draws a unit while a sibling is still before its own floor — the whole-country cut is back');
});

/* ── the outline pieces ────────────────────────────────────────────────────────────────────── */
test('③ the outline parts move the Amami Islands from JP-47 to JP-46 and split off the Tokara Islands, each with its absence', () => {
  const us = unitPieces(NE);
  const of = (code) => us.filter((u) => u.code === code).flatMap((u) => u.pieces);
  const amami = of('JP-46').find((p) => p.part === 'Amami Islands'), tokara = of('JP-46').find((p) => p.part === 'Tokara Islands');
  assert.ok(amami && tokara);
  assert.deepEqual(amami.absent, [[19460129, 19531225]]);
  assert.deepEqual(tokara.absent, [[19460129, 19520210]]);
  assert.equal(amami.moved, 'JP-47');
  const holdsPt = (polys, x, y) => polys.some((p) => inRing(p[0], x, y));
  assert.ok(holdsPt(amami.polys, 129.5, 28.35), 'Amami Ōshima is not in the Amami part');
  assert.ok(holdsPt(tokara.polys, 129.87, 29.85), 'Nakanoshima is not in the Tokara part');
  /* Okinawa keeps Okinawa Island and Iheya, and holds no Amami polygon */
  const oki = of('JP-47').flatMap((p) => p.polys);
  assert.ok(holdsPt(oki, 127.8, 26.4) && !holdsPt(oki, 129.5, 28.35));
  /* a selector that cuts a polygon, or selects nothing, refuses */
  const parts = readOutlineParts();
  assert.throws(() => unitPieces(NE, [{ ...parts[0], bbox: [129.3, 28.0, 130.5, 28.6] }]), /partly inside/);
  assert.throws(() => unitPieces(NE, [{ ...parts[0], bbox: [0, 0, 0.1, 0.1] }]), /selects no polygon/);
});

test('the ten South Sudan outlines share one documented absence without a geometry split', () => {
  const units = unitPieces(NE).filter((u) => u.iso3 === 'SDS');
  assert.deepEqual(units.map((u) => u.code).sort(), ['SS-BN', 'SS-BW', 'SS-EC', 'SS-EE', 'SS-EW', 'SS-JG', 'SS-LK', 'SS-NU', 'SS-UY', 'SS-WR']);
  for (const u of units) {
    assert.equal(u.pieces.length, 1);
    assert.equal(u.pieces[0].part, null);
    assert.deepEqual(u.pieces[0].polys, [u.f.g.coordinates]);
    assert.deepEqual(u.pieces[0].absent, [[20151224, 20200215]]);
  }
  const { units: seen } = neGrid();
  const ec = seen.findIndex((u) => u.iso3 === 'SDS' && u.code === 'SS-EC');
  for (const year of [2016, 2019]) assert.deepEqual(holeWhy([], year)(ec), ['part-absent', 20200215]);
});

test('South Sudan outline absences override positive tracking through todayAt only in the cited window', () => {
  const { countries: history } = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/histadmin/iso3166-changes.json'), 'utf8'));
  const { data } = buildContinuity(history);
  const sds = NE.f.filter((f) => f.i === 'SDS');
  assert.equal(sds.length, 10);
  for (const f of sds) {
    const w = data.outlineWindows[outlineTrackingKey(f)];
    assert.deepEqual(w.absent, [[20151224, 20200215]]);
    assert.ok(w.from == null, 'the end of a negative window is not the documented start of this precise outline');
  }
  const other = { i: 'TST', n: 'Other|SS-EC', g: { type: 'Polygon', coordinates: [[[20, 0], [21, 0], [21, 1], [20, 1], [20, 0]]] } };
  const today = { f: sds.concat(other) };
  const ledger = { ...data, inception: {}, trackedSince: {}, countries: { SDS: { isoFrom: '2011-07-09' }, TST: { isoFrom: '1998-12-15' } } };
  for (const t of [20151223, 20151224, 20160701, 20190701, 20200214, 20200215]) {
    const g = trackedGround(ledger, today, t);
    const absent = t >= 20151224 && t < 20200215;
    assert.equal(g.newer.length, absent ? 10 : 0);
    assert.equal(g.tracked.length, absent ? 1 : 11);
    const ec = g.newer.find((f) => f.properties.code === 'SS-EC');
    const inForce = ec ? [{ ...ec, properties: { ...ec.properties, _open: true } }] : [];
    const map = makeContinuity({ ...g, inForce });
    assert.equal(map.todayAt(31.58, 4.85), !absent, 'Juba on ' + t);
    assert.equal(map.todayAt(20.5, 0.5), true, 'the same code in another parent is unaffected');
    assert.equal(map.todayAt(19, 0), false, 'the absence does not generate tracked coverage off the outlines');
  }
  const unknown = trackedGround({ ...ledger, countries: {} }, today, 20200215);
  assert.deepEqual(unknown.tracked, [], 'expiry of evidence for absence does not establish continuity');
});

test('③ the shipped fill: Amami is Kagoshima\'s except 1946-01-29..1953-12-24, Tokara except ..1952-02-09; Okinawa never draws Amami', () => {
  const fill = load('data/hist-admin-fill.js');
  const amami = [129.5, 28.35], tokara = [129.87, 29.85], kago = [130.55, 31.6];
  for (const t of [19350701, 19460128, 19531225, 19600701, 20000701]) assert.ok(!drawnAt(fill, ...amami, t).includes('JP-47'), 'Okinawa drawn over Amami on ' + t);
  for (const t of [19460129, 19500701, 19531224]) assert.ok(!drawnAt(fill, ...amami, t).includes('JP-46'), 'Kagoshima drawn over Amami under US administration on ' + t);
  for (const t of [19460129, 19510701, 19520209]) assert.ok(!drawnAt(fill, ...tokara, t).includes('JP-46'), 'Kagoshima drawn over Tokara under US administration on ' + t);
  /* where the fill draws Kagoshima's mainland after the return, it draws the returned islands too */
  for (const t of [19531225, 19600701, 20000701]) if (drawnAt(fill, ...kago, t).includes('JP-46')) assert.ok(drawnAt(fill, ...amami, t).includes('JP-46'), 'Amami missing from Kagoshima on ' + t);
  for (const t of [19520210, 19600701]) if (drawnAt(fill, ...kago, t).includes('JP-46')) assert.ok(drawnAt(fill, ...tokara, t).includes('JP-46'), 'Tokara missing from Kagoshima on ' + t);
});

/* ── the hole reasons, per unit ────────────────────────────────────────────────────────────── */
test('④ a hole\'s reason is asked of the unit under it — stated date, derived floor, absence, no identifier', () => {
  const { units } = neGrid();
  const ix = (code, part) => units.findIndex((u) => u.code === code && (part ? u.absent.length : true));
  const b = { inception: { 'JP-13': 18680906 }, lives: { 'LV-058': [[20090701, 20210630], [20210701, null]] }, floor: { 'JP-46': [18930401, 'system'] }, feats: [] };
  const bs = [{ file: 'data/hist-admin-fill.js', b }];
  assert.deepEqual(holeWhy(bs, 1860)(ix('JP-13')), ['before-own-date', 18680906]);
  assert.deepEqual(holeWhy(bs, 1880)(ix('JP-13')), ['withheld']);
  assert.deepEqual(holeWhy(bs, 1880)(ix('JP-46')), ['before-formation', 18930401]);
  const amami = units.findIndex((u) => u.code === 'JP-46' && u.absent.some(([, e]) => e === 19531225));
  assert.ok(amami >= 0, 'the Amami piece is not a unit of the hole grid');
  assert.deepEqual(holeWhy(bs, 1950)(amami), ['part-absent', 19531225]);
  assert.deepEqual(holeWhy(bs, 2005)(ix('LV-058')), ['before-own-date', 20090701]);
  assert.deepEqual(holeWhy(bs, 1880)(-1), ['no-outline']);
  const noId = units.findIndex((u) => !u.code);
  if (noId >= 0) assert.deepEqual(holeWhy(bs, 1950)(noId), ['no-identifier']);
});

test('the six Original States start at federation in the gap ledger and the row gate', () => {
  const roles = readOutlineRoles();
  const expected = ['AU-NSW', 'AU-QLD', 'AU-SA', 'AU-TAS', 'AU-VIC', 'AU-WA'];
  assert.deepEqual([...roles].filter(([, r]) => r.parent === 'AUS').map(([code]) => code).sort(), expected);
  for (const code of expected) assert.deepEqual(roles.get(code), { parent: 'AUS', from: 19010101 });
  const nsw = neGrid().units.findIndex((u) => u.code === 'AU-NSW');
  assert.ok(nsw >= 0);
  const feats = [['New South Wales', 4, 1900, 12, 31, 1910, 1, 1, [], {}, 'AU-NSW', 'AUS']];
  const b = { inception: { 'AU-NSW': 17880207 }, feats };
  const bs = [{ file: 'data/hist-admin-fill.js', b }];
  assert.deepEqual(holeWhy(bs, 1900)(nsw), ['before-own-date', 19010101]);
  assert.deepEqual(holeWhy(bs, 1901)(nsw), ['withheld']);
  assert.match(fillInceptionProblems(bs)[0][1], /subdivision role began \(19010101\)/);
  feats[0].splice(2, 3, 1901, 1, 1);
  assert.deepEqual(fillInceptionProblems(bs), []);
  assert.equal(b.inception['AU-NSW'], 17880207);
});

test('④ the shipped ledger breaks a country down by reason, and no country-wide reason is left', () => {
  const H = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'hist-coverage-holes.json'), 'utf8'));
  const seen = new Set();
  for (const y of H.years) for (const h of y.holes) for (const p of h[3]) if (p[0] !== '*') seen.add(p[2]);
  for (const old of ['undated', 'no-set-floor', 'before-set-floor', 'never-whole']) assert.ok(!seen.has(old), 'a country-wide reason is still recorded: ' + old);
  for (const r of seen) assert.ok(H.reasons[r], 'reason with no text: ' + r);
});

/* ── what the not-drawn gate makes of each ─────────────────────────────────────────────────── */
test('⑤ a stated absence is a claim (stated-otherwise); an undated unit before its formation is still owed', () => {
  assert.equal(BUILDER_REASONS['before-own-date'], 'stated-otherwise');
  assert.equal(BUILDER_REASONS['part-absent'], 'stated-otherwise');
  assert.ok(ALLOWED_REASONS['stated-otherwise']);
  assert.equal(BUILDER_REASONS['before-formation'], 'upstream-undated');
  for (const gone of ['undated', 'no-set-floor', 'before-set-floor', 'never-whole', 'unplaced']) assert.ok(!(gone in BUILDER_REASONS), gone + ' is still classified though no builder writes it');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'histfud-'));
  try {
    fs.mkdirSync(path.join(tmp, 'data'));
    const years = [
      { year: 1880, holes: [['Japan', 40, 9, [['JPN', 30, 'before-own-date', 18881203], ['JPN', 20, 'before-formation', 18930401]]]] },
      { year: 1885, holes: [['Japan', 40, 9, [['JPN', 30, 'before-own-date', 18881203]]]] },
    ];
    fs.writeFileSync(path.join(tmp, 'data', 'hist-coverage-holes.json'), JSON.stringify({ years }));
    const got = collectBundles(tmp);
    assert.equal(got.length, 2, 'one entry per country, polity and year');
    const mixed = got.find((entry) => entry.pointer === '/years/1880/holes/0/JPN');
    assert.match(mixed.entry.what, /30% before-own-date, 20% before-formation/);
    assert.equal(mixed.lacks.length, 1);
    assert.match(mixed.lacks[0], /upstream-undated/);
    const stated = got.find((entry) => entry.pointer === '/years/1885/holes/0/JPN');
    assert.match(stated.entry.what, /30% before-own-date/);
    assert.deepEqual(stated.lacks, []);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
