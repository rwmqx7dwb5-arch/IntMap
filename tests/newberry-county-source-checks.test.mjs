import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pointInPolygon from '@turf/boolean-point-in-polygon';
import { classifyCountyRow, normalizeCountyRow } from '../scripts/histsurveys/newberry-counties.mjs';
import { applyCountyEvidence, carryReviewedCountyEvidence } from '../scripts/apply-newberry-county-evidence.mjs';

const wake = {
  ID_NUM: 10225, ID: 'ncs_wake', VERSION: 1, FULL_NAME: 'WAKE', NAME: 'WAKE',
  STATE_TERR: 'North Carolina Colony', CNTY_TYPE: 'County', FIPS: '37183',
  START_N: 17710312, START_DATE: '17710312', END_N: 17760703, END_DATE: '17760703',
  CHANGE: 'WAKE created from CUMBERLAND, JOHNSTON, and ORANGE.',
  CITATION: '(N.C. Recs., ch. 22, secs. 1-2/23:819-823)',
  CROSS_REF: 'ncs_wake_1_NC_Historical_Counties',
};

test('a published Newberry version keeps its colonial jurisdiction, statute, and inclusive last day', () => {
  const row = normalizeCountyRow(wake);
  assert.equal(row.parent, 'North Carolina Colony');
  assert.equal(row.citation, wake.CITATION);
  assert.equal(row.crossRef, wake.CROSS_REF);
  assert.equal(row.start, '1771-03-12');
  assert.equal(row.lastDay, '1776-07-03');
  assert.equal(row.end, '1776-07-04');
  assert.equal(row.category, 'county-equivalent');
  assert.equal(row.coverageEdge, false);
});

test('an extinct county without a FIPS code remains a county', () => {
  assert.equal(classifyCountyRow({ ...wake, ID: 'ncs_bute', FULL_NAME: 'BUTE (extinct)', FIPS: '' }), 'county-equivalent');
});

test('Newberry retained different kinds of boundaries even under the same DBF category', () => {
  assert.equal(classifyCountyRow({ ...wake, ID: 'ncs_nca2', FULL_NAME: 'NC Non-County Area 2' }), 'non-county-area');
  assert.equal(classifyCountyRow({ ...wake, ID: 'mac', FULL_NAME: 'Massachusetts', STATE_TERR: 'Massachusetts Colony' }), 'other-area');
  assert.equal(classifyCountyRow({ ...wake, ID: 'des', FULL_NAME: 'Deseret', STATE_TERR: 'Deseret' }), 'proposal');
  assert.equal(classifyCountyRow({ ...wake, ID: 'olt_dispute', FULL_NAME: 'Orleans Territory Disputed' }), 'disputed-area');
  assert.equal(classifyCountyRow({ ...wake, ID: 'scs_allsaintsparish', FULL_NAME: 'All Saints Parish (superseded)', CNTY_TYPE: 'Parish' }), 'county-equivalent');
  assert.equal(classifyCountyRow({ ...wake, ID: 'hit_annexation', FULL_NAME: 'Hawaii Annexation' }), 'other-area');
});

test('Alaska statistical divisions and incorporated boroughs are distinct county equivalents in the source', () => {
  const census = normalizeCountyRow({ ...wake, CHANGE: '2000 census. Bethel Census Area served as a census division.' });
  const borough = normalizeCountyRow({ ...wake, CHANGE: '2000 census. Denali Borough served as a census division.' });
  assert.equal(census.category, 'county-equivalent');
  assert.equal(census.form, 'census-area');
  assert.equal(borough.form, 'borough');
});

test('a county last observed on the source’s final date ends its observation period', () => {
  const row = normalizeCountyRow({ ...wake, END_DATE: '20001231', END_N: 20001231 });
  assert.equal(row.end, '2001-01-01');
  assert.equal(row.coverageEdge, true);
  assert.throws(() => normalizeCountyRow({ ...wake, END_DATE: '17760704' }), /contradictory Newberry dates/);
  assert.throws(() => normalizeCountyRow({ ...wake, END_DATE: '17760230', END_N: 17760230 }), /contradictory Newberry dates/);
});

test('the matched OHM import carries through its legal last day and retains its geometry on refresh', () => {
  const originalRow = ['Wake County', 6, 1771, 3, 12, 1776, 7, 3, [[0]], { en: 'Wake County' }, 100];
  const original = {
    feats: [originalRow],
    dates: { 100: { start: { raw: '1771-03-12' }, end: { raw: '1776-07-03' } } },
  };
  const relation = { type: 'relation', id: 100, tags: {
    source: 'https://publications.newberry.org/nl_ahcbp/downloads/united_states.html',
    'nl_ahcb:id': '10225', 'nl_ahcb:id_text': 'ncs_wake', 'nl_ahcb:version': '1',
    start_date: '1771-03-12', end_date: '1776-07-03',
  } };
  const built = structuredClone(original), geometry = built.feats[0][8];
  const result = applyCountyEvidence(built, [normalizeCountyRow(wake)],
    { elements: [relation], osm3s: { timestamp_osm_base: '2026-12-04T19:57:10Z' } });
  assert.equal(result.includedLastDay, 1);
  assert.deepEqual(built.feats[0].slice(5, 8), [1776, 7, 4]);
  assert.equal(built.feats[0][8], geometry);
  assert.equal(built.dates[100].end.raw, '1776-07-03');
  assert.equal(built.dates[100].newberry.citation, wake.CITATION);
  const next = structuredClone(original);
  carryReviewedCountyEvidence(next, built);
  assert.deepEqual(next, built);
  const revised = structuredClone(original);
  revised.dates[100].end.raw = '1776-07-02';
  carryReviewedCountyEvidence(revised, built);
  assert.equal(revised.newberry.linked, 0);
  assert.equal(revised.dates[100].newberry, undefined);
});

test('the Camden boundary editions meet on the effective date of the 1926 transfer', () => {
  const text = readFileSync(new URL('../data/hist-admin2.js', import.meta.url), 'utf8');
  const data = JSON.parse(text.slice(text.indexOf('=') + 1).trimEnd().slice(0, -1));
  const edition = relation => data.feats.find(row => row[10] === relation);
  assert.deepEqual(edition(2781017).slice(5, 8), [1926, 3, 15]);
  assert.deepEqual(edition(2797404).slice(2, 5), [1926, 3, 15]);
  const dates = data.dates[2797404];
  assert.equal(dates.start.upstreamRaw, '1926-03-14');
  assert.equal(dates.newberry.version, 4);
  assert.match(dates.newberry.reviewedStart.law, /1926, pp\. 67/);
});

test('both reviewed Alaska snapshots map the incorporated borough with its dated evidence', () => {
  const text = readFileSync(new URL('../data/hist-admin-newberry-counties.js', import.meta.url), 'utf8');
  const data = JSON.parse(text.slice(text.indexOf('=') + 1).trimEnd().slice(0, -1));
  assert.deepEqual(data.feats.map(row => row.slice(2, 8)), [[1990, 4, 1, 2000, 1, 1], [2000, 4, 1, 2001, 1, 1]]);
  for (const [index, row] of data.feats.entries()) {
    const polygon = { type: 'MultiPolygon', coordinates: row[8].map(poly => poly.map(ref => data.rings[ref])) };
    assert.equal(pointInPolygon([-154.899, 59.758], polygon), true, 'Iliamna belongs to the borough');
    assert.equal(pointInPolygon([-158.637, 56.949], polygon), true, 'Port Heiden belongs to the borough');
    assert.equal(pointInPolygon([-157.009, 58.728], polygon), false, 'Naknek is in neighboring Bristol Bay Borough');
    assert.equal(data.dates[index].newberry.form, 'borough');
  }
});
