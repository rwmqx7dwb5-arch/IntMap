import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { setFlagsFromString } from 'node:v8';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { tileRecord } from '../scripts/build-hist-tiles.mjs';

const source = readFileSync(new URL('../js/hist-bundles.js', import.meta.url), 'utf8');
setFlagsFromString('--expose-gc');
const collect = vm.runInNewContext('gc');
const rings = Array.from({ length: 15 }, (_, i) => [[i, 0], [i, 1], [i + 1, 1], [i, 0]]);
const feats = rings.slice(1).map((_, i) => ['area', i, 1900 + i, 1, 1, 1901 + i, 1, 1, [[0, i + 1]]]);
const bytes = Buffer.from('window.RECORD=' + JSON.stringify({ rings, feats }));

for (const weak of [true, false]) {
  test('a dated result survives eviction by another map, with WeakRef ' + weak, async t => {
    const w = {};
    vm.runInNewContext(source, { window: w, TextDecoder, URL, Response, Blob, DecompressionStream, WeakRef: weak ? WeakRef : undefined });
    const api = w.IntMapHistBundles;
    const tiles = await tileRecord(api, { file: 'record.js', global: 'RECORD', bytes }, { rows: 32, rings: 16 });
    const spawn = () => {
      const worker = new Worker(
        "const {parentPort} = require('node:worker_threads'); const self = {postMessage:m => parentPort.postMessage(m)};" +
        "parentPort.on('message', data => self.onmessage({data}));" + api.workerSource(),
        { eval: true });
      t.after(() => worker.terminate());
      const it = { postMessage: (m, transfers) => worker.postMessage(m, transfers), terminate: () => worker.terminate() };
      worker.on('message', data => it.onmessage({ data }));
      worker.on('error', error => it.onerror(error));
      return it;
    };
    const readWithin = async (url, clock, init) => {
      if (url.endsWith('.idx.json')) return { ok: true, text: JSON.stringify(tiles.index) };
      const [a, b] = init.headers.Range.slice(6).split('-').map(Number);
      return { ok: true, status: 206, bytes: Uint8Array.from(tiles.archive.subarray(a, b + 1)).buffer };
    };
    const budget = 1100;
    const door = api.make({ win: {}, cacheBytes: budget, spawn, fetchWithin: { clockFor: () => 2000, readWithin } });
    const h = await door.open({ global: 'RECORD', file: 'data/record.js' });
    assert.equal(door.mode('RECORD'), 'tiled');
    const at = i => h.at((1900 + i) * 10000 + 601, 'exclusive');
    const compared = await at(0);
    const compareData = h.view(compared);
    const firstRing = compareData.rings[0];
    for (let i = 1; i < 14; i++) {
      const ids = await at(i);
      assert.deepEqual([...ids], [i]);
      assert.equal(h.view(ids).rings[0], firstRing, 'adjacent years share their common ring');
      assert.equal(h.view(ids).rings[i + 1][0][0], i + 1);
      await nextTurn();
      collect();
    }
    assert.equal(compareData.feats[compared[0]][1], 0, 'the comparison still has its source row');
    assert.deepEqual([...compareData.rings[1][0]], [1, 0]);
    assert.ok(door.counts().mirrorCacheBytes <= budget);
    assert.ok(door.counts().evictedRings > 0);
    await nextTurn();
    collect();
    assert.equal(h.data.rings[3], undefined, 'the obsolete boundary has actually been reclaimed');
    const before = door.counts();
    const ids = await at(2);
    assert.deepEqual([...ids], [2]);
    assert.equal(h.view(ids).rings[3][0][0], 3);
    assert.equal(h.view(ids).rings[0], firstRing);
    assert.ok(door.counts().ranges > before.ranges, 'the archive replenished a discarded worker chunk');
    const concurrent = await Promise.all([at(5), at(10)]);
    await nextTurn();
    collect();
    for (const result of concurrent) {
      const view = h.view(result);
      const row = view.feats[result[0]];
      assert.equal(view.rings[row[8][0][1]][0][0], result[0] + 1);
      assert.equal(view.rings[0], firstRing);
    }
    assert.equal(door.counts().fellBack, 0);
  });
}
