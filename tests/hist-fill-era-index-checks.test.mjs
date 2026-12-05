import assert from 'node:assert/strict';
import test from 'node:test';
import { checkFillRole, eraIndex } from '../scripts/build-hist-admin-fill.mjs';

const ring = x => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]];
const box = x => [x + 0.2, 0.2, x + 0.8, 0.8];
const empty = { feats: [], rings: [] };
const cs = { rings: [ring(0), ring(2)], feats: [
  ['Before', 101, 1886, 1, 1, 2006, 6, 2, [[0]]],
  ['After', 102, 2006, 6, 3, 2019, 12, 31, [[1]]],
] };
const hb = { ...empty, window: [1689, 1885] };
const active = (era, x, day) => era.meeting(box(x)).filter(r => r.s <= day && day < r.e);

test('Fill reads named and unnamed residual sheet pieces only during their own dates and sheet reach', () => {
  const rs = { rings: [ring(4), ring(6), ring(8)], snaps: [
    { y: 1880, feats: [] }, { y: 2000, feats: [] },
    { y: 2010, feats: [
      [{ en: 'Dated residual' }, { on: [20060603, 20060606] }, [[0]]],
      [{ en: 'Whole residual reach' }, {}, [[2]]],
    ], blank: [[[1]]], blankWhen: [[20060606, 20060612]] },
  ] };
  const era = eraIndex({ cs, hb, cl: empty, rs, ol: null });
  assert.equal(active(era, 4, 20060602).length, 0);
  assert.equal(active(era, 4, 20060603)[0].rec, 'he');
  assert.equal(active(era, 4, 20060606).length, 0);
  assert.equal(active(era, 6, 20060605).length, 0);
  assert.equal(active(era, 6, 20060606)[0].rec, 'he');
  assert.equal(active(era, 6, 20060612).length, 0);
  assert.equal(active(era, 8, 20051231).length, 0, 'the earlier year wins the tie');
  assert.equal(active(era, 8, 20060101).length, 1, 'the 2010 sheet starts before its own year');
  assert.equal(active(era, 8, 20191231).length, 1);
  assert.equal(active(era, 8, 20200101).length, 0);
  assert.equal(active(era, 0, 20060602)[0].gw, 101, 'CShapes includes the stated last day');
  assert.equal(active(era, 0, 20060603).length, 0);
  assert.equal(active(era, 2, 20060603)[0].gw, 102);
});

test('Fill applies nearest-sheet reach to a legacy bundle within its fallback band', () => {
  const sheets = { rings: [ring(4), ring(6)], snaps: [
    { y: 1640, feats: [[{ en: 'Earlier' }, {}, [[0]]]] },
    { y: 1680, feats: [[{ en: 'Later' }, {}, [[1]]]] },
  ] };
  const era = eraIndex({ cs, hb, cl: null, rs: null, ol: null, sheets });
  assert.equal(active(era, 4, 16600701).length, 1);
  assert.equal(active(era, 4, 16610101).length, 0);
  assert.equal(active(era, 6, 16610101).length, 1);
  assert.equal(active(era, 6, 16881231).length, 1);
  assert.equal(active(era, 6, 16890101).length, 0);
});

test('Fill admission rejects a whole-outline pause even within a published or tracked window', () => {
  const ne = { f: [{ i: 'ZZZ', n: 'Unit|ZZ-01', g: { type: 'Polygon', coordinates: [ring(0)] } }] };
  const fill = { wikidata: { inception: {} }, floor: { 'ZZ-01': [20000101, 'system'] } };
  const allows = checkFillRole(fill, { ne, roles: new Map(), tracked: new Map([['ZZZ', 20000101]]),
    published: { 'ZZZ/ZZ-01': [[20000101, 20300101]] }, absences: new Map([['ZZZ/ZZ-01', [[20110101, 20200222]]]]) });
  assert.equal(allows('ZZ-01', 'ZZZ', 20000101, 20110101), true);
  assert.equal(allows('ZZ-01', 'ZZZ', 20100701, 20110701), false);
  assert.equal(allows('ZZ-01', 'ZZZ', 20110101, 20200222), false);
  assert.equal(allows('ZZ-01', 'ZZZ', 20200222, 20300101), true);
});
