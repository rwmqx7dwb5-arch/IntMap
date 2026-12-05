import assert from 'node:assert/strict';
import test from 'node:test';
import clipping from 'polygon-clipping';
import { geometryOf } from '../scripts/histborders/precision.mjs';
import { applyReviewedGeometry, joinReviewedGeometry } from '../scripts/histadmin/reviewed-geometry.mjs';
import { ptInPoly } from '../js/routing-ops.js';

const rectangle = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const multi = (...rings) => rings.map(ring => [ring]);
const covers = (coordinates, point) => ptInPoly(point, { type: 'MultiPolygon', coordinates });
const entry = (recipients = [11, 12, 13], donor = 21) => ({
  recipients, donor, history: 'Published records place this territory in the earlier unit.',
  sources: [{ title: 'Public record', url: 'https://example.com/records' }],
});
const ledger = { shapeJoins: [entry()] };

function fixture() {
  const row = (id, start, end, ring, name = 'Western Province') => [
    name, 4, start, 1, 1, end, 1, 1, [[ring]], { en: name }, id,
  ];
  return {
    decimals: 4, tolerance: 0.004,
    dates: { 11: { start: { raw: '1872' } } },
    rings: [rectangle(0, 0, 2, 2), rectangle(1, 0, 3, 1), rectangle(4, 1, 5, 2)],
    feats: [
      row(11, 1872, 1891, 0), row(12, 1891, 1903, 0), row(13, 1903, 1943, 0),
      row(21, 1943, 1946, 1, 'Territory'), row(31, 1903, 1943, 2),
    ],
  };
}

test('a source-directed join keeps IDs, dates, labels, the donor and unrelated faces', () => {
  const input = fixture(), original = structuredClone(input);
  const { data, joined } = applyReviewedGeometry(input, ledger);
  assert.equal(joined, 3);
  assert.deepEqual(input, original, 'the previous bundle is still a usable input');
  assert.equal(data.dates, input.dates);
  assert.equal(data.rings.length, 3, 'the three identical replacements reuse one ring');
  for (const [i, row] of data.feats.entries()) {
    const prior = input.feats[i];
    assert.deepEqual(row.slice(0, 8), prior.slice(0, 8));
    assert.deepEqual(row.slice(9), prior.slice(9));
    const after = geometryOf(data, row), before = geometryOf(input, prior);
    if (i >= 3) {
      assert.deepEqual(after, before);
      continue;
    }
    assert.equal(after.length, 1);
    assert.equal(covers(after, [2.5, 0.5]), true);
    assert.equal(covers(after, [2.5, 1.5]), false);
    const authority = clipping.union(before, geometryOf(input, input.feats[3]));
    assert.deepEqual(clipping.difference(authority, after), []);
    assert.deepEqual(clipping.difference(after, authority), []);
  }
  const repeat = applyReviewedGeometry(data, ledger);
  assert.equal(repeat.joined, 0);
  assert.equal(repeat.data, data);
});

test('a different tier or date selection joins only its published recipients and requires their donor', () => {
  const input = fixture();
  const otherTier = { ...input, feats: input.feats.slice(3) };
  assert.deepEqual(applyReviewedGeometry(otherTier, ledger), { data: otherTier, joined: 0 });
  const scoped = { ...input, feats: [input.feats[1], input.feats[3]] };
  assert.equal(applyReviewedGeometry(scoped, ledger).joined, 1);
  assert.throws(() => applyReviewedGeometry({ ...scoped, feats: scoped.feats.slice(0, 1) }, ledger), /one OHM row for relation 21/);
  assert.throws(() => applyReviewedGeometry({ ...input, feats: input.feats.concat([input.feats[0]]) }, ledger), /one OHM row for relation 11/);
  assert.throws(() => applyReviewedGeometry(input, { shapeJoins: [entry([11, 11])] }), /recipient must occur once/);
  for (const sources of [[], [null]]) {
    assert.throws(() => applyReviewedGeometry(input, { shapeJoins: [{ ...entry(), sources }] }), /history and sources/);
  }
});

test('a join can fill a recorded hole and attach to a pre-existing multipart territory', () => {
  const shell = rectangle(0, 0, 4, 4), hole = rectangle(1, 1, 2, 2);
  const tail = rectangle(5, 0, 6, 1), bridge = rectangle(4, 0, 5, 1);
  const input = fixture();
  input.rings = [shell, hole, tail, bridge];
  input.feats = [
    [...input.feats[0].slice(0, 8), [[0, 1], [2]], ...input.feats[0].slice(9)],
    [...input.feats[3].slice(0, 8), [[1], [3]], ...input.feats[3].slice(9)],
  ];
  const { data, joined } = applyReviewedGeometry(input, { shapeJoins: [entry([11])] });
  assert.equal(joined, 1);
  const after = geometryOf(data, data.feats[0]);
  assert.deepEqual(after.map(poly => poly.length), [1], 'the repool accepts a deliberate decrease in rings and faces');
  assert.equal(covers(after, [1.5, 1.5]), true);
  assert.equal(covers(after, [5.5, 0.5]), true);
});

test('a point-only contact and a detached donor part cannot create land', () => {
  const prior = multi(rectangle(0, 0, 2, 2));
  const touching = rectangle(2, 2, 3, 3), shared = rectangle(2, 0, 3, 1);
  assert.throws(() => joinReviewedGeometry(prior, multi(touching), 4), /detached ground/);
  assert.throws(() => joinReviewedGeometry(prior, multi(shared, rectangle(10, 10, 11, 11)), 4), /detached ground/);
  assert.throws(() => joinReviewedGeometry(prior, multi([[2, 0], [2, 1], [3, 1], [3, 0]]), 4), /MultiPolygon/);
  assert.throws(() => joinReviewedGeometry(prior, multi(rectangle(1.12345, 0, 3, 1)), 4), /coordinate grid/);
});

test('the coarse and fine grids bound intersection rounding and replay returns identical bytes', () => {
  const prior = multi(rectangle(0, 0, 2, 2));
  for (const decimals of [4, 5, 6]) {
    const y = +('1.2' + '3'.repeat(decimals - 1));
    const donor = multi([[1, 1], [3, y], [3, 3], [1, 1]]);
    const exact = clipping.union(prior, donor);
    assert.ok(exact.flat(2).some(p => p.some(value => Number(value.toFixed(decimals)) !== value)));
    const published = joinReviewedGeometry(prior, donor, decimals);
    assert.ok(published.flat(2).every(p => p.every(value => Number(value.toFixed(decimals)) === value)));
    assert.equal(covers(published, [0.1, 0.5]), true);
    assert.equal(covers(published, [2.5, 1.8]), true);
    assert.equal(covers(published, [2.5, 0.5]), false);
    assert.strictEqual(joinReviewedGeometry(published, donor, decimals), published);
  }
});
