import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyCountyRow, normalizeCountyRow } from '../scripts/histsurveys/newberry-counties.mjs';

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
});

test('a county last observed on the source’s final date ends its observation period', () => {
  const row = normalizeCountyRow({ ...wake, END_DATE: '20001231', END_N: 20001231 });
  assert.equal(row.end, '2001-01-01');
  assert.equal(row.coverageEdge, true);
  assert.throws(() => normalizeCountyRow({ ...wake, END_DATE: '17760704' }), /contradictory Newberry dates/);
  assert.throws(() => normalizeCountyRow({ ...wake, END_DATE: '17760230', END_N: 17760230 }), /contradictory Newberry dates/);
});
