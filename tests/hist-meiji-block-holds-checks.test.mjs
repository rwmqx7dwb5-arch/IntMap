/* ==========================================================================
 *  hist-meiji-block-holds — a hold withholds the ground in question, not the prefecture
 *
 *  scripts/histrecon/build-meiji-v2.mjs used to take a whole prefecture off the map for an interval whenever one
 *  of its rules (R1–R9) found one block or one 1920 町村 of it unsettled — 834 prefecture-intervals on the
 *  assembly of 2026-10-05, almost all for one unlocated village (R6). .agents/rules/history-coverage.md §3:
 *  withhold only what would be factually wrong, draw the rest.
 *
 *  Evaluated on a small made-up interval with the builder's own functions (landCovers, withholdPieces).
 * ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import { landCovers, withholdPieces } from '../scripts/histrecon/build-meiji-v2.mjs';

/* the made-up 1920 ground: block 甲郡 = 町村 a, b, c; block 乙郡 = 町村 d, e; block 丙市 = one 市 */
const BLOCK = { 'P/甲郡/a': 'P/甲郡', 'P/甲郡/b': 'P/甲郡', 'P/甲郡/c': 'P/甲郡', 'Q/乙郡/d': 'Q/乙郡', 'Q/乙郡/e': 'Q/乙郡' };
const ctx = {
  blockOfMuni: (k) => BLOCK[k],
  munisOfBlock: (id) => Object.keys(BLOCK).filter((k) => BLOCK[k] === id),
};

test('R6: an unlocated village withholds its 1920 町村 on both sides, and both prefectures are drawn without it', () => {
  /* 乙郡 carries a parcel map: d is cut between prefecture X (#loc) and Y (#rest); the cut cannot be made */
  const hold = { why: 'R6 village 某村 not located [Q/乙郡/d]', land: { munis: ['Q/乙郡/d'] } };
  const x = withholdPieces(['B:P/甲郡', 'B:丙市', 'M:Q/乙郡/d#loc'], [hold], ctx);
  assert.deepEqual(x.drawn, ['B:P/甲郡', 'B:丙市'], 'X keeps every piece the village does not concern');
  assert.deepEqual([...x.held.keys()], ['M:Q/乙郡/d#loc']);
  assert.deepEqual([...x.held.get('M:Q/乙郡/d#loc')], [hold.why], 'the held piece carries its reason');
  const y = withholdPieces(['M:Q/乙郡/d#rest', 'M:Q/乙郡/e'], [hold], ctx);
  assert.deepEqual(y.drawn, ['M:Q/乙郡/e'], 'Y is drawn without d — the other side of the same 町村 goes too');
  assert.deepEqual([...y.held.keys()], ['M:Q/乙郡/d#rest']);
});

test('one side of a PART 町村 held takes that side only, or the uncut 町村 that contains it', () => {
  const land = { munis: ['Q/乙郡/d#loc'] };
  assert.equal(landCovers(land, 'M:Q/乙郡/d#loc', ctx.blockOfMuni), true);
  assert.equal(landCovers(land, 'M:Q/乙郡/d#rest', ctx.blockOfMuni), false, 'the other side is not in question');
  assert.equal(landCovers(land, 'M:Q/乙郡/d', ctx.blockOfMuni), true, 'the uncut 町村 holds the moved land: it cannot be drawn');
  assert.equal(landCovers(land, 'M:Q/乙郡/e', ctx.blockOfMuni), false);
});

test('a 町村 held inside a block drawn whole: the block is read as its 町村 and only that 町村 goes', () => {
  const r = withholdPieces(['B:P/甲郡', 'B:丙市'], [{ why: 'R8 day unknown', land: { munis: ['P/甲郡/b'] } }], ctx);
  assert.deepEqual(r.drawn, ['B:丙市', 'M:P/甲郡/a', 'M:P/甲郡/c']);
  assert.deepEqual([...r.held.keys()], ['M:P/甲郡/b']);
});

test('R1/R2: a block in question is withheld from every prefecture on it, and from nothing else', () => {
  const hold = { why: 'R2 block held by 2 prefectures: P/甲郡', land: { blocks: ['P/甲郡'] } };
  const x = withholdPieces(['B:P/甲郡', 'B:丙市'], [hold], ctx);
  assert.deepEqual(x.drawn, ['B:丙市']);
  const y = withholdPieces(['M:P/甲郡/a', 'M:Q/乙郡/e'], [hold], ctx);
  assert.deepEqual(y.drawn, ['M:Q/乙郡/e'], 'a parcel of the block in question goes; the parcel elsewhere stays');
  /* a block hold and a 町村 hold on the same block: the block goes whole (no cut into 町村 of ground already held) */
  const z = withholdPieces(['B:P/甲郡'], [hold, { why: 'R6', land: { munis: ['P/甲郡/a'] } }], ctx);
  assert.deepEqual(z.drawn, []);
  assert.deepEqual([...z.held.keys()], ['B:P/甲郡']);
  assert.equal(z.held.get('B:P/甲郡').size, 1, 'only the reason whose ground covers the piece is attached to it');
});

test('a prefecture with every piece withheld is not drawn; a hold on no ground of it withholds nothing', () => {
  const all = withholdPieces(['M:Q/乙郡/d', 'M:Q/乙郡/e'], [{ why: 'R4', land: { blocks: ['Q/乙郡'] } }], ctx);
  assert.deepEqual(all.drawn, []);
  assert.equal(all.held.size, 2);
  const none = withholdPieces(['B:丙市'], [{ why: 'R1 split (no block joined)', land: null }, { why: 'R7', land: { munis: ['Q/乙郡/e'] } }], ctx);
  assert.deepEqual(none.drawn, ['B:丙市']);
  assert.equal(none.held.size, 0);
  assert.deepEqual(none.idle, ['R1 split (no block joined)', 'R7'], 'reported as holding no ground of this prefecture');
});
