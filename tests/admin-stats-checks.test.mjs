/* ============================================================================
 *  ADMINISTRATIVE-UNIT STATISTICS — js/admin-stats.js against data/admin-stats.json.gz
 * ----------------------------------------------------------------------------
 *  ① the REAL shipped file: Japan's prefectures are there with a dated, methoded population, and the
 *    figure joins to the SHIPPED first-level boundaries by ISO 3166-2 (the thing 「都道府県を人口で色分け」 needs)
 *  ② a year with no statement is REFUSED; a tolerance returns the gap by name; an undated statement
 *    is never given a year (synthetic units, so the rule is measured on cases the file may not hold)
 *  ③ a unit outside its OWN lifespan is refused for that year — the join is never made on the year alone
 *  ④ mixed methods / mixed years in one table are reported, not coloured over
 *  ⑤ every kind named in the module is in the file; the capability is registered
 * ==========================================================================*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeAdminStats, KIND_LABEL } from '../js/admin-stats.js';
import { makeAtlasAdmin1 } from '../js/atlas-admin1.js';
import { pointInRing } from '../scripts/histborders/geom.mjs';

const gz = (p) => JSON.parse(gunzipSync(readFileSync(new URL('../' + p, import.meta.url))).toString('utf8'));
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const bundle = (p) => {
  const raw = read(p);
  return JSON.parse(raw.slice(raw.indexOf('=') + 1, raw.lastIndexOf(';')));
};
const stamp = (f, i) => f[i] * 10000 + f[i + 1] * 100 + f[i + 2];
const REAL = gz('data/admin-stats.json.gz');
const real = makeAdminStats({ data: REAL });
const synth = (units, methods) => makeAdminStats({ data: { units: { 'iso3166-2': units }, methods: methods || { Q1: { en: 'census' }, Q2: { en: 'estimate' } }, source: 's', builtAt: 'x' } });

test('① the real file: every kind the module names is present, and Japan\'s prefectures carry a dated, methoded figure', async () => {
  for (const k of Object.keys(KIND_LABEL)) assert.ok(REAL.units[k] && Object.keys(REAL.units[k]).length > 100, k + ' is thin or missing');
  const t = await real.table({ kind: 'iso3166-2', prefix: 'JP-' });
  assert.ok(t.ok);
  assert.ok(t.rows.length >= 45, 'only ' + t.rows.length + ' Japanese prefectures have a dated figure');
  const tokyo = t.rows.find((r) => r.code === 'JP-13');
  assert.ok(tokyo && tokyo.value > 9e6 && tokyo.value < 2e7, 'Tokyo ' + (tokyo && tokyo.value));
  assert.ok(tokyo.time && /^\d{4}-\d\d-\d\d$/.test(tokyo.time), 'the figure has no date');
  assert.ok(t.rows.every((r) => r.time), 'a row without a date was coloured');
  const y2015 = await real.table({ kind: 'iso3166-2', prefix: 'JP-', year: 2015 });
  assert.ok(y2015.ok && y2015.rows.every((r) => r.year === 2015 && r.exact));
});

test('① the figure joins to the shipped boundaries by ISO 3166-2', async () => {
  const world = gz('data/admin1-world.json.gz');
  const adm = await makeAtlasAdmin1({ load: () => world }).load();
  const b = await real.boundaries(adm, { prefix: 'JP-' });
  assert.ok(b.ok && b.matched >= 45, 'matched ' + b.matched);
  const f = b.fc.features.find((x) => x.properties.code === 'JP-13');
  assert.ok(f && f.geometry && f.properties.population > 9e6 && f.properties.population_date, 'Tokyo feature');
  const us = await real.boundaries(adm, { prefix: 'US-' });
  assert.ok(us.matched >= 50, 'US matched ' + us.matched);
});

test('② no statement for the year is refused; tolerance names the gap; undated is never given a year', async () => {
  const s = synth({ 'XX-1': { q: 'Q9', s: [[null, 111, 'Q1'], ['2010-04-01', 1000, 'Q1'], ['2020-10-01', 1200, 'Q2']] } });
  const none = await s.valueAt('iso3166-2', 'XX-1', { year: 2015 });
  assert.equal(none.why, 'no-statement-for-year');
  assert.equal(none.detail.undated, 1);
  const tol = await s.valueAt('iso3166-2', 'XX-1', { year: 2013, toleranceYears: 5 });
  assert.ok(tol.ok && tol.value === 1000 && tol.exact === false && tol.gapYears === 3);
  const latest = await s.valueAt('iso3166-2', 'XX-1', {});
  assert.equal(latest.value, 1200, 'latest DATED statement');
  const onlyUndated = synth({ 'XX-2': { q: 'Q8', s: [[null, 5, null]] } });
  assert.equal((await onlyUndated.valueAt('iso3166-2', 'XX-2', {})).why, 'no-dated-statement');
});

test('③ a unit outside its own lifespan is refused for that year', async () => {
  const s = synth({
    'XX-3': { q: 'Q3', inc: '2005-01-01', s: [['2010-01-01', 10, 'Q1'], ['1990-01-01', 9, 'Q1']] },
    'XX-4': { q: 'Q4', dis: '1999-12-31', s: [['1990-01-01', 20, 'Q1'], ['2010-01-01', 21, 'Q1']] },
    'XX-5': { q: 'Q5', s: [['1990-01-01', 30, 'Q1']] },
  });
  assert.equal((await s.valueAt('iso3166-2', 'XX-3', { year: 1990, toleranceYears: 0 })).why, 'unit-not-yet-established');
  assert.equal((await s.valueAt('iso3166-2', 'XX-4', { year: 2010 })).why, 'unit-abolished');
  assert.ok((await s.valueAt('iso3166-2', 'XX-4', { year: 1990 })).ok);
  const unstated = s.definitionAt({ s: [] }, 1500);
  assert.ok(unstated.ok && unstated.lifespan === 'unstated', 'no stated lifespan is not "always"');
  assert.equal(s.definitionAt(null, 1990).why, 'unit-unknown');
});

test('④ mixed methods and mixed years in one ranking are reported', async () => {
  const s = synth({
    'XX-1': { q: 'Q1', s: [['2020-10-01', 100, 'Q1']] },
    'XX-2': { q: 'Q2', s: [['2021-07-01', 90, 'Q2']] },
  });
  const t = await s.table({ kind: 'iso3166-2' });
  assert.equal(t.mixedMethods, true);
  assert.equal(t.mixedYears, true);
  assert.deepEqual(t.rows.map((r) => r.code), ['XX-1', 'XX-2']);
  const one = await s.table({ kind: 'iso3166-2', year: 2020 });
  assert.equal(one.rows.length, 1);
  assert.equal(one.refused['no-statement-for-year'], 1, 'the unit with no 2020 figure is counted as absent, not zero');
});

test('⑤ the capability is declared, and the data has a governance record', () => {
  const cap = readFileSync(new URL('../js/atlas-capabilities.js', import.meta.url), 'utf8');
  assert.ok(cap.includes('"geo.regionStat","regionStat"'));
  const gov = readFileSync(new URL('../scripts/build-admin-stats.mjs', import.meta.url), 'utf8');
  assert.ok(/export const GOVERNANCE/.test(gov) && /WIKIDATA/.test(gov));
});

/* ── the extension: NUTS boundaries and the historical join, both by IDENTIFIER ─────────────────────────── */
const nutsFc = (ids, lv) => ({ type: 'FeatureCollection', features: ids.map((id) => ({ type: 'Feature', properties: { NUTS_ID: id, LEVL_CODE: lv, NAME_LATN: id }, geometry: { type: 'Point', coordinates: [0, 0] } })) });

test('⑥ NUTS: the colouring joins Eurostat\'s boundaries to Wikidata\'s figures by the NUTS code, and counts what does not join', async () => {
  const codes = Object.keys(REAL.units.nuts).filter((c) => c.length === 4 && /^DE/.test(c));
  assert.ok(codes.length > 12, 'real file: German NUTS 2 units ' + codes.length);
  const ids = codes.slice(0, 10).concat(['DEZZ', 'XX99']);          /* two codes Wikidata states nothing for */
  const b = await real.nutsBoundaries(nutsFc(ids, 2), { prefix: 'DE' });
  assert.ok(b.ok); assert.equal(b.level, 2);
  assert.ok(b.matched >= 5 && b.matched <= 10, 'matched ' + b.matched);
  assert.equal(b.boundariesWithoutFigure, 12 - b.matched, 'a boundary with no figure is counted, not painted');
  assert.ok(b.figuresWithoutBoundary > 0, 'the German NUTS 2 figures whose code the supplied file lacks are counted, not dropped silently');
  assert.match(b.classification, /NUTS 2021/);
  for (const f of b.fc.features) { assert.ok(f.properties.population > 0); assert.ok(f.properties.population_date, 'every painted figure keeps its date'); }
  assert.equal((await real.nutsBoundaries({ type: 'FeatureCollection', features: [] })).why, 'no-boundaries');
});

test('⑦ the historical join uses the in-force outline and preserves the unit’s lifespan guard', () => {
  const bundle = { inception: { 'AA-01': 19530101, 'AA-02': 20200101 }, feats: [
    ['Alpha', 4, 1980, 1, 1, 2021, 7, 1, [[1]], {}, 'AA-01', 'AAA'],
    ['Beta', 4, 2020, 1, 1, 9999, 12, 31, [[2]], {}, 'AA-02', 'AAA'],
  ] };
  const unit = { inc: '1953-01-01', s: [['1990-01-01', 5, null]] };
  const ok = real.historicalAt(bundle, 'AA-01', 1990, unit);
  assert.ok(ok.ok); assert.equal(ok.outline, 'present-day'); assert.equal(ok.inceptionYear, 1953); assert.deepEqual(ok.outlines, ['Alpha']);
  assert.equal(ok.day, 19900701);
  assert.deepEqual(ok.outlineRows, [0]);
  assert.equal(real.historicalAt(bundle, 'AA-01', 1900, unit).why, 'unit-not-yet-established', 'before the unit existed: refused, by the bundle\'s own stated inception');
  assert.equal(real.historicalAt(bundle, 'AA-02', 1990, null).why, 'unit-not-yet-established');
  assert.equal(real.historicalAt(bundle, 'ZZ-99', 1990, unit).why, 'no-outline-for-code', 'no outline for a code: nothing is matched by name');
  assert.equal(real.historicalAt(bundle, 'AA-01', 1990, { inc: '1995-01-01' }).why, 'unit-not-yet-established', 'the statistic\'s own lifespan refuses too');
  assert.equal(real.historicalAt(bundle, 'AA-01', '1990-05-31', { inc: '1990-06-01' }).why, 'unit-not-yet-established');
  assert.equal(real.historicalAt(bundle, 'AA-01', '1990-07-01', { dis: '1990-06-30' }).why, 'unit-abolished');
  assert.equal(real.historicalAt(bundle, 'AA-01', '2021-07-01', unit).why, 'no-outline-for-date');
  assert.equal(real.historicalAt(bundle, 'AA-01', '2021-02-29', unit).why, 'invalid-outline-date');
});

test('⑧ the real fill keeps historical statistic joins and measures the modern coverage separately', async (t) => {
  const fill = bundle('data/hist-admin-fill.js');
  const cshapes = bundle('data/cshapes.js');
  const present = (Math.max(...cshapes.feats.map((f) => f[5])) + 1) * 10000 + 101;
  const historical = new Set(fill.feats.filter((f) => stamp(f, 2) < present).map((f) => f[10]));
  const all = new Set(fill.feats.map((f) => f[10]));
  const modern = [...all].filter((code) => !historical.has(code));
  const stats = REAL.units['iso3166-2'];
  const dated = (code) => stats[code]?.s.some(([date, value]) => date && Number.isFinite(value));
  const historicalJoined = [...historical].filter((code) => stats[code]).length;
  const historicalDated = [...historical].filter(dated).length;
  const modernJoined = modern.filter((code) => stats[code]).length;
  t.diagnostic(`Historical: ${historicalJoined}/${historical.size} coded joins (${historicalDated} dated); modern-only: ${modernJoined}/${modern.length}; total: ${historicalJoined + modernJoined}/${all.size}`);
  assert.ok(historicalDated / historical.size > 0.85, 'most historical shapes need a dated statistic');

  const published = JSON.parse(read('scripts/histadmin/published-fill-lives.json')).units;
  const previousJoins = [...new Set(Object.keys(published).map((key) => key.split('/')[1]))].filter((code) => stats[code]);
  t.diagnostic(`Previously published coded joins still represented: ${previousJoins.filter((code) => all.has(code)).length}/${previousJoins.length}`);
  const publishedHistorical = [...new Set(Object.entries(published).filter(([, windows]) => windows.some(([start]) => start < present))
    .map(([key]) => key.split('/')[1]))].filter(dated);
  assert.ok(publishedHistorical.length > 0);
  assert.deepEqual(publishedHistorical.filter((code) => !historical.has(code)), [], 'previously published historical joins still have a historical row');

  for (const code of ['AU-NSW', 'NZ-AUK']) {
    assert.ok(dated(code), code + ' needs a sourced population statement');
    const r = real.historicalAt(fill, code, '2023-07-01', stats[code]);
    assert.ok(r.ok, code + ' ' + JSON.stringify(r));
  }
  const angola = 'AO-CCU';
  assert.ok((await real.valueAt('iso3166-2', angola, { year: 2014 })).ok);
  assert.equal(real.historicalAt(fill, angola, 2014, stats[angola]).why, 'no-outline-for-date',
    'a population statement does not establish an old draw window');
});

test('⑨ Kagoshima’s published outline rows follow the two islands’ separate return dates', () => {
  const fill = bundle('data/hist-admin-fill.js');
  const at = (date) => {
    const r = real.historicalAt(fill, 'JP-46', date);
    assert.ok(r.ok && r.outline === 'present-day', JSON.stringify(r));
    return r.outlineRows;
  };
  const tokara = [129.87, 29.85], amami = [129.5, 28.35];
  const holds = (rows, point) => rows.some((i) => fill.feats[i][8].some(([outer, ...holes]) =>
    pointInRing(point, fill.rings[outer]) && holes.every((hole) => !pointInRing(point, fill.rings[hole]))));
  const mainland = at('1946-01-29');
  assert.equal(mainland.length, 1);
  const before = at('1946-01-28');
  assert.ok(holds(before, tokara) && holds(before, amami));
  assert.ok(!holds(mainland, tokara) && !holds(mainland, amami));
  assert.deepEqual(at('1952-02-09'), mainland);
  const tokaraReturn = at('1952-02-10');
  assert.ok(mainland.every((i) => tokaraReturn.includes(i)));
  assert.equal(tokaraReturn.length, 2);
  assert.ok(holds(tokaraReturn, tokara) && !holds(tokaraReturn, amami));
  assert.deepEqual(at('1953-12-24'), tokaraReturn);
  const amamiReturn = at('1953-12-25');
  assert.ok(tokaraReturn.every((i) => amamiReturn.includes(i)));
  assert.equal(amamiReturn.length, 3);
  assert.ok(holds(amamiReturn, tokara) && holds(amamiReturn, amami));
});
