import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeChunkStore } from '../js/gis-packed.js';

const feature = (id, type, coordinates, klass = 'same') => ({
  type: 'Feature', id, properties: { klass }, geometry: { type, coordinates },
});
const point = (id, x, y) => feature(id, 'Point', [x, y]);

test('a seam view preserves ordered features and skips disjoint disk chunks, including on recovery', async () => {
  const build = makeChunkStore();
  const far = [point('far', -50, 25), point('farther', 70, 25)];
  const crossing = feature('line', 'LineString', [[179.8, 20, 9], [-179.8, 20, 9]]);
  const east = point(0, 179.7, 20), west = point('west', -179.7, 20);
  const offscreen = point('offscreen', 37, 70);
  const collection = {type:'Feature', id:'collection', properties:{klass:'other'},
    geometry:{type:'GeometryCollection',geometries:[{type:'Point',coordinates:[-179.9,21,3]}]}};
  const nullGeometry = {type:'Feature',id:'table',properties:{klass:'tabular'},geometry:null};
  build.addFeatures(far);
  build.addFeatures([crossing, east, offscreen]);
  build.addFeatures([west, collection, nullGeometry]);
  const stored = makeChunkStore(), bodies = [];
  for (let i = 0; i < build.chunkCount; i++) {
    const { body, ...info } = await build.checkpointChunk(i);
    if (i === 1) delete info.extent;   // a checkpoint from before view extents
    stored.restoreChunk(info, async () => { bodies.push(i); return body; });
  }
  const box = {w:179, s:19, e:-179, n:22};
  const first = await stored.readWindow(box);
  assert.deepEqual(first.features, [crossing, east, west, collection]);
  assert.equal(first.complete, true);
  assert.equal(first.positions, 5);
  assert.deepEqual(bodies, [1, 2]);
  bodies.length = 0;
  const other = await stored.readWindow({w:36,s:69,e:38,n:71});
  assert.deepEqual(other.features, [offscreen]);
  assert.deepEqual(bodies, [1]);
  assert.deepEqual(await stored.mapValues('klass', false), ['same','same','same','same','same','same','other']);
  assert.deepEqual(bodies, [1], 'colour values did not bring any geometry back from disk');
});

test('the window budget only counts candidate geometry and reports partial coverage', async t => {
  const prior = globalThis.IntMapGisScale;
  t.after(() => { globalThis.IntMapGisScale = prior; });
  globalThis.IntMapGisScale = {materializeMaxPositions:4,mapGroupPositions:3};
  const store = makeChunkStore();
  const line = feature('line', 'LineString', [[1, 2], [2, 3]]);
  const a = point('a', 1, 2), b = point('b', 1, 3), c = point('c', 55, 10);
  store.addFeatures([line, a, b, c]);
  assert.ok(store.positions > store.materializeMax);
  const local = await store.readWindow({w:0,s:0,e:3,n:5});
  assert.equal(local.complete, false);
  assert.equal(local.positions, 3);
  assert.deepEqual(local.features, [line, a]);
  const narrow = await store.readWindow({w:53,s:9,e:57,n:11});
  assert.deepEqual(narrow.features, [c]);
  assert.equal(narrow.complete, true);
});

test('a stopped spilled read does not open the next candidate chunk', async () => {
  const build = makeChunkStore();
  build.addFeatures([point('a', 1, 2)]);
  const {body, ...info} = await build.checkpointChunk(0);
  const store = makeChunkStore(), controller = new AbortController();
  let began, answer, later = 0;
  const requested = new Promise(resolve => { began = resolve; });
  store.restoreChunk(info, () => new Promise(resolve => { answer = resolve; began(); }));
  store.restoreChunk(info, async () => { later++; return body; });
  const reading = store.readWindow({w:0,s:0,e:3,n:5}, controller.signal);
  await requested;
  controller.abort();
  answer(body);
  await assert.rejects(reading, {name:'AbortError'});
  assert.equal(later, 0);
});
