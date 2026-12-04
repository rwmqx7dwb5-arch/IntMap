import assert from 'node:assert/strict';
import test from 'node:test';
import { surveyAnswers } from '../scripts/build-hist-admin-surveys.mjs';

const box = [0, 0, 10, 10];
const points = Array.from({ length: 10 }, (_, i) => [i + 0.5, 5]);
const start = 19260101, end = 19270101;
const covering = (level, x) => ({
  level, bb: [0, 0, x, 10], s: start, e: end,
  polys: [[[[0, 0], [x, 0], [x, 10], [0, 10], [0, 0]]]],
});

test('a containing republic cannot answer for its own subdivisions', () => {
  assert.deepEqual(surveyAnswers({ peerLevel: 4 }, points, box, [covering(3, 10)], start, end).spans, []);
});

test('a few points of same-tier overlap do not withdraw the rest of the surveyed polygon', () => {
  assert.deepEqual(surveyAnswers({ peerLevel: 4 }, points, box, [covering(4, 3)], start, end).spans, []);
  assert.deepEqual(surveyAnswers({ peerLevel: 4 }, points, box, [covering(4, 10)], start, end).spans, [[start, end]]);
});
