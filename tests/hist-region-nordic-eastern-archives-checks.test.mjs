import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { countyUnits } from '../scripts/histsurveys/riksarkivet.mjs';

const read = relative => JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8'));
const review = read('../scripts/histsurveys/riksarkivet-county-review.json');
const { scope } = read('../scripts/histrecon/dossiers/SWE-lan-1974.json');

test('Swedish survey preserves source year precision and hands over on the dossier date', () => {
  const versions = [
    { id: '12537', code: 'SE/200000000', name: 'Dalarnas', start: 0, end: 9999 },
    { id: '12485', code: 'SE/080000000', name: 'Kalmar', start: 1827, end: 1969 },
    { id: '12486', code: 'SE/080000000', name: 'Kalmar', start: 1969, end: 1970 },
    { id: '12487', code: 'SE/080000000', name: 'Kalmar', start: 1971, end: 9999 },
    { id: '12461', code: 'SE/020000000', name: 'Stockholms överståthållarskap', start: 1909, end: 1967 },
    { id: '12557', code: 'SE/180000004', name: 'Närkes och Värmaland', start: 0, end: 1629 },
  ];
  const { units, dropped } = countyUnits(versions, review, scope.from);
  assert.equal(units[0].names.sv, 'Kopparbergs län');
  assert.equal(units[0].start, '1811-01-01');
  assert.equal(units[0].end, scope.from);
  assert.equal(units[0].startDerived, true);
  assert.equal(units[0].startRaw, null);
  assert.equal(units[0].endRaw, null);
  assert.deepEqual(units.slice(1, 4).map(unit => [unit.start, unit.end, unit.endRaw, unit.endPrecision]), [
    ['1827-01-01', '1969-01-01', '1969', 'year'],
    ['1969-01-01', '1971-01-01', '1970', 'year'],
    ['1971-01-01', scope.from, null, null],
  ]);
  assert.equal(units[4].name, 'Stockholms stad');
  assert.equal(units[4].end, '1968-01-01');
  assert.deepEqual(dropped, ['12557']);
});

test('nearby survey lines cannot answer another known polity’s hierarchy', async () => {
  const { mayAnswerSurveyUnit } = await import('../scripts/build-hist-admin-surveys.mjs');
  assert.equal(mayAnswerSurveyUnit('CHE', 'FRA'), false);
  assert.equal(mayAnswerSurveyUnit('CHE', 'CHE'), true);
  assert.equal(mayAnswerSurveyUnit('CHE', undefined), true);
  assert.equal(mayAnswerSurveyUnit(undefined, 'FRA'), true);
});

test('appending survey publishers keeps the fine outlines of rows that move', async () => {
  const { reuseSurveyDetail } = await import('../scripts/build-border-detail.mjs');
  const { INLAND_KM } = await import('../scripts/build-border-coast.mjs');
  const record = ['old-shape', [['hist-admin-surveys-chunk.json', [1, 2, 3, 4]]]];
  const global = '__HISTADMSURVEY', original = { publisher: 'Original survey', licence: 'CC BY 4.0' };
  const previous = {
    sets: { [global]: { 0: record } },
    stats: { [global]: { vertices: 22, bytes: 1024, chunks: 1 } },
    publishers: { [global]: { inlandKm: INLAND_KM, decimals: 5, sources: { original } } },
  };
  const data = { sources: { original, incoming: { publisher: 'Additional survey', licence: 'CC0 1.0' } } };
  const rowKeys = ['new-shape', 'old-shape'];
  const wanted = new Map(rowKeys.map(key => [key, {}]));
  const entries = {}, stats = { refined: 0 };
  const retained = reuseSurveyDetail(previous, global, data, rowKeys, wanted, entries, stats);
  assert.deepEqual(entries, { 1: record });
  assert.deepEqual([...wanted.keys()], ['new-shape']);
  assert.deepEqual(retained, { sources: new Set(['original']), decimals: 5 });
  assert.deepEqual(stats, { refined: 1, vertices: 22, bytes: 1024, chunks: 1 });
  assert.throws(() => reuseSurveyDetail(previous, global, data, ['changed'], new Map([['changed', {}]]), {}, { refined: 0 }), /existing survey outline changed/);
});
