import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { applyReviewedSuccessions, refineReviewedLines, spliceReviewedRing } from '../scripts/histadmin/geometry-reviews.mjs';

const path = new URL('../data/hist-admin1.js', import.meta.url);
const world = { window: {} };
vm.runInNewContext(readFileSync(path, 'utf8'), world);
const data = structuredClone(world.window.__HISTADM1);
const source = { data, file: 'data/hist-admin1.js' };
applyReviewedSuccessions([source]);
const relations = new Set([2852408, 2852409, 2964079]);
const stamp = (r, i) => r[i] * 10000 + r[i + 1] * 100 + r[i + 2];
const covers = (ring, [x, y]) => {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1], [c, d] = ring[i];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
  }
  return inside;
};
function at(t, point) {
  return data.feats.filter(r => relations.has(r[10]) && stamp(r, 2) <= t && t < stamp(r, 5)
    && r[8].some(([land, ...holes]) => covers(data.rings[land], point) && !holes.some(i => covers(data.rings[i], point))))
    .map(row => row[10]);
}

test('the RSFSR succession publishes one same-rank shape at the census', () => {
  for (const point of [[55.1, 51.75], [58.57, 51.22]]) {
    assert.deepEqual(at(19251015, point), [2852409]);
    assert.deepEqual(at(19251016, point), [2964079]);
    assert.deepEqual(at(19261217, point), [2964079]);
    assert.deepEqual(at(19290114, point), [2852408]);
    assert.deepEqual(at(19330302, point), [2852408]);
  }
  assert.deepEqual(applyReviewedSuccessions([source]), []);
});

test('western transfer draws actual exchanged places on the proper side of the date', () => {
  for (const point of [[38.26832, 49.9484], [36.76532, 50.25121], [35.57886, 50.38963]]) {
    assert.deepEqual(at(19251015, point), [2852409]);
    assert.deepEqual(at(19251016, point), []);
  }
  const acquired = [38.59979, 49.98599];
  assert.deepEqual(at(19251015, acquired), []);
  assert.deepEqual(at(19251016, acquired), [2964079]);
});

test('Franz Josef Land and Victoria Island have separate administrative dates', () => {
  const franzJosef = [52.8, 80.2], victoria = [36.72, 80.15], sea = [36.42, 80.13];
  assert.deepEqual(at(19260415, franzJosef), []);
  assert.deepEqual(at(19290113, franzJosef), []);
  assert.deepEqual(at(19290114, franzJosef), [2852408]);
  assert.deepEqual(at(19290114, [56.53, 80.47]), []);
  assert.deepEqual(at(19330301, victoria), []);
  assert.deepEqual(at(19330302, victoria), [2852408]);
  assert.deepEqual(at(19330302, sea), []);
});

test('each geometry variant carries the sources used for that phase', () => {
  const handover = data.dates[2964079].geometrySources;
  assert.ok(handover.some(source => source.url.endsWith('/2964079')));
  const arctic = data.dates[2852408].variants;
  assert.ok(arctic['1929-01-14'].geometrySources.some(source => source.url.includes('naturalearthdata.com')));
  assert.ok(!arctic['1929-01-14'].geometrySources.some(source => source.url.endsWith('/27318622')));
  assert.ok(arctic['1933-03-02'].geometrySources.some(source => source.url.endsWith('/27318622')));
});

test('high-resolution corrections preserve the detailed line outside the source anchors', () => {
  const lines = [[[0, 0], [1, 0], [2, 0]], [[2, 0], [3, 0], [4, 0]]];
  const spans = [{ coordinates: [[1, 0], [2, 0.1], [3, 0]] }];
  assert.deepEqual(refineReviewedLines(lines, spans, [], 5), [
    [[1, 0], [2, 0.1], [3, 0]], [[0, 0], [1, 0]], [[3, 0], [4, 0]],
  ]);
});

test('a revised segment fails closed if its pinned source has changed', () => {
  assert.throws(() => spliceReviewedRing([[1, 1], [2, 2]], [
    { anchors: [[1, 1], [2, 2]], originalSha256: 'changed' },
  ]), /no longer matches/);
});
