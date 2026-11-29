/* data-facts — 対象時点の食い違い警告・周期の根拠の種別・上流の変化検出・Atlas が読む台帳。
   ⚠ 「推定を事実のように申告しない」を値で測る（intmap-data-must-not-claim-an-author-it-lacks）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { temporalMismatch, spanOf, account, FACETS, BASIS_KINDS } from '../js/data-governance.js';
import { basisProblem } from '../scripts/data-governance.mjs';
import { compare } from '../scripts/upstream-change.mjs';

test('temporalMismatch: 2020 の人口と 2025 の行政区画は重ならず、差の年数を述べる', () => {
  const r = temporalMismatch([{ id: 'pop', asOf: '2020' }, { id: 'adm', asOf: '2025-04-01' }]);
  assert.equal(r.state, 'mismatch');
  assert.equal(r.pairs.length, 1);
  assert.ok(r.pairs[0].gapYears > 4 && r.pairs[0].gapYears < 5);
});

test('temporalMismatch: 重なる期間は合っていると言い、述べていない入力は「合っている」にしない', () => {
  assert.equal(temporalMismatch([{ id: 'a', period: '2015-2020' }, { id: 'b', asOf: '2018' }]).state, 'aligned');
  const r = temporalMismatch([{ id: 'a', asOf: '2020' }, { id: 'b' }, { id: 'c', asOf: 'last 24 h' }]);
  assert.equal(r.state, 'unstated');
  assert.deepEqual(r.unstated.map((u) => u.why).sort(), ['period-not-a-date', 'period-undeclared']);
  assert.equal(r.pairs.length, 0);
});

test('spanOf: 裸の年はその年の 1 年、範囲は端を含む、日付でない文は null', () => {
  const y = spanOf('2020');
  assert.ok(y.hi - y.lo >= 364 && y.hi - y.lo <= 365);
  assert.equal(spanOf('recent'), null);
  assert.equal(spanOf({ start: '2019', end: '2021' }).hi > spanOf('2021').lo, true);
});

test('account: describes.* は述べられたときだけ stated、無ければ理由つきの未申告', () => {
  const a = account({ publisher: 'X', period: '2020', cadence: 'P1Y' });
  assert.equal(a.describes.period, '2020');
  const silent = a.undeclared.filter((u) => u.facet.startsWith('describes.')).map((u) => u.facet);
  assert.ok(silent.includes('describes.extent') && !silent.includes('describes.period'));
  assert.ok(FACETS.filter((f) => f.startsWith('describes.')).length === 6);
});

test('basisProblem: 推定は推定と名乗り、測定には日付がある', () => {
  const ok = { observed: 'measured 2026-11-20 on example.org', expires: 'long enough text', canon: 'long enough text', kind: 'measured' };
  assert.equal(basisProblem({ cadence: 'P1D', cadenceBasis: ok }), null);
  assert.match(basisProblem({ cadence: 'P1D', cadenceBasis: { ...ok, kind: undefined } }), /kind/);
  assert.match(basisProblem({ cadence: 'P1D', cadenceBasis: { ...ok, observed: 'estimate, not measured: it changes often' } }), /estimate presented as measured/);
  assert.match(basisProblem({ cadence: 'P1D', cadenceBasis: { ...ok, kind: 'estimate' } }), /does not say so/);
  assert.match(basisProblem({ cadence: 'P1D', cadenceBasis: { ...ok, observed: 'measured on example.org' } }), /no date/);
  assert.ok(BASIS_KINDS.includes('estimate'));
});

test('upstream-change compare: 見られなかったものは changed でも unchanged でもない', () => {
  const was = { state: 'observed', etag: '"a"', lastModified: 'Mon', contentLength: 10 };
  assert.equal(compare(was, { state: 'unobserved', why: 'no-answer' }).verdict, 'unobserved');
  assert.equal(compare(was, { state: 'unprobeable', why: 'server-states-no-validator' }).verdict, 'unprobeable');
  assert.equal(compare(null, { state: 'observed', etag: '"a"' }).verdict, 'new');
  assert.equal(compare(was, { state: 'observed', etag: '"a"', lastModified: 'Mon', contentLength: 10 }).verdict, 'unchanged');
  const c = compare(was, { state: 'observed', etag: '"b"', lastModified: 'Tue', contentLength: 12 });
  assert.equal(c.verdict, 'changed');
  assert.deepEqual(c.differs.sort(), ['contentLength', 'etag', 'lastModified']);
  assert.equal(compare(was, { state: 'observed', etag: 'W/"b"', lastModified: 'Mon', contentLength: 10 }).note, 'etag-only-difference');
});

test('data-facts.json: 述べられた欄だけが入り、述べていない欄は unstated に挙がる', () => {
  const f = JSON.parse(fs.readFileSync(new URL('../data/data-facts.json', import.meta.url), 'utf8'));
  const m = f.subjects['data/maddison.json'];
  assert.ok(m, 'maddison is declared');
  assert.equal(m.describes.period.start, '1850');
  assert.ok(m.describes.completeness);
  for (const [name, s] of Object.entries(f.subjects)) {
    for (const k of Object.keys(s.describes)) assert.ok(!s.unstated.includes(k), name + ' states and denies ' + k);
  }
});

test('Atlas coverage declarations agree with the observations actually shipped', () => {
  const read = (file) => fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8');
  const facts = JSON.parse(read('data-facts.json')).subjects;
  const declared = (file) => facts['data/' + file].describes.completeness;

  const countries = JSON.parse(read('country-facts.json'));
  const rows = Object.values(countries.countries);
  const coverage = declared('country-facts.json');
  assert.equal(coverage.countryRows, rows.length);
  assert.equal(coverage.unmatchedNaturalEarthCodes, countries.neOnlyCodes.length);
  assert.equal(coverage.unmatchedSourceCodes, countries.isoOnlyCodes.length);
  for (const [field, count] of Object.entries(coverage.missingFields)) {
    assert.equal(count, rows.filter(row => row[field] == null).length, field);
  }
  assert.equal(spanOf(facts['data/country-facts.json'].describes.period), null);

  const hdi = JSON.parse(read('hdi-series.json'));
  const cells = Object.values(hdi.hdi).flat();
  assert.equal(declared('hdi-series.json').countryYearCells, cells.length);
  assert.equal(declared('hdi-series.json').nullCells, cells.filter(x => x === null).length);
  assert.equal(facts['data/hdi-series.json'].asOf, String(Math.max(...hdi.years)));

  const series = Object.values(JSON.parse(read('maddison.json')));
  const pairs = series.flatMap(Object.values);
  const years = series.flatMap(Object.keys).map(Number);
  const m = declared('maddison.json');
  assert.equal(m.countryYearsPresent, pairs.length);
  assert.equal(m.countryYearsAbsent, series.length * (Math.max(...years) - Math.min(...years) + 1) - pairs.length);
  assert.equal(m.missingGDPInPresentYears, pairs.filter(([gdp]) => gdp === null).length);
  assert.equal(m.missingPopulationInPresentYears, pairs.filter(([, pop]) => pop === null).length);
  assert.equal(facts['data/maddison.json'].asOf, String(Math.max(...years)));

  const context = { window: {} };
  vm.runInNewContext(read('cshapes.js'), context);
  const { feats } = context.window.__CSHAPES;
  const borders = facts['data/cshapes.js'];
  const iso = (parts) => parts.map(x => String(x).padStart(2, '0')).join('-');
  assert.equal(declared('cshapes.js').records, feats.length);
  assert.equal(declared('cshapes.js').polityCodes, new Set(feats.map(row => row[1])).size);
  assert.equal(borders.describes.period.start, feats.map(row => iso(row.slice(2, 5))).sort()[0]);
  assert.equal(borders.asOf, feats.map(row => iso(row.slice(5, 8))).sort().at(-1));
});
