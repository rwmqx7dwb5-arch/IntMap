import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeAtlasWorkingMemory } from '../js/atlas-working-memory.js';
import { observeDocumentExcerpt } from '../js/atlas-evidence.js';
import { compareDocumentClaim, compareObservedClaim } from '../js/atlas-claim-evidence.js';
import { makeWorkerExecutor, makeDelegation, makeDelegationStore } from '../js/atlas-delegate.js';
import { memoryBackend } from '../js/atlas-notebook-store.js';
import { black, white } from './helpers/atlas-image-pair.mjs';

const flush = () => new Promise(resolve => setImmediate(resolve));

test('the original stays readable while an archive write is pending and after it fails', async () => {
  let rejectWrite;
  const bodies = new Map();
  let attempts = 0;
  const archive = {
    write(body) {
      if (++attempts === 1) return new Promise((_, reject) => { rejectWrite = reject; });
      bodies.set('body', body);
      return { id: 'body' };
    },
    read: ref => bodies.get(ref.id),
    keep: async () => true,
  };
  const values = new Map();
  const store = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const memory = makeAtlasWorkingMemory({ store, archive, limits: { bodyChars: 10 } });
  const result = { text: 'The initial observation stays available until storage commits.' };
  const ref = memory.noteResult(1, 'read', 'fetch', {}, result);
  assert.equal(memory.recall(ref).text, JSON.stringify(result));
  await flush();
  rejectWrite(new Error('offline'));
  await flush();
  assert.equal(attempts, 1);
  assert.equal((await memory.recallStored(ref)).text, JSON.stringify(result));
  assert.match(memory.handoffText(), /archive write failed/);
  memory.save();
  await flush();
  assert.equal(attempts, 2);
  assert.equal(memory.stats().bodyChars, 0);
  const restored = makeAtlasWorkingMemory({ store, archive });
  assert.equal(restored.load(), true);
  assert.equal((await restored.recallStored(ref)).text, JSON.stringify(result));
});

test('unresolved requirements remain readable across reloads when the prompt is full', async () => {
  const values = new Map();
  const store = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const memory = makeAtlasWorkingMemory({ store });
  for (let i = 1; i <= 75; i++) memory.open('Deliverable ' + i, 'owed', 1);
  await flush();
  const restored = makeAtlasWorkingMemory({ store });
  assert.equal(restored.load(), true);
  assert.equal(restored.stats().open, 75);
  assert.match(restored.block({ budget: 600 }), /older open not shown/);
  assert.match(restored.recall('memory').text, /Deliverable 1\n/);
  restored.resolve('Deliverable 1');
  assert.equal(restored.stats().open, 74);
});

test('a short quote retains the edition, paragraph and original offsets, and needs independent support', () => {
  const statement = 'The capacity of Cafe\u0301 was 15 MW in 2025.';
  const held = { text: '  ' + statement + ' The station was renovated.\nClosing notes.',
    sourceVersion: 'edition-2', url: 'https://example.org/report' };
  const excerpt = statement.normalize('NFC');
  const location = observeDocumentExcerpt(held, excerpt);
  assert.equal(location.paragraph, 1);
  assert.equal(location.version, 'edition-2');
  assert.equal(held.text.slice(location.start, location.end), statement);
  assert.equal(compareDocumentClaim(excerpt, held, { excerpt }).status, 'supported');
  assert.equal(compareDocumentClaim(excerpt, held, { excerpt: 'The station was renovated.' }).status, 'insufficient');
  assert.equal(observeDocumentExcerpt(held.text + '\n' + statement, excerpt).ambiguous, true);
  const repeated = { ...held, text: held.text + '\n' + statement + ' Annual register.' };
  const selected = observeDocumentExcerpt(repeated, excerpt, excerpt + ' Annual register.');
  assert.equal(selected.paragraph, 3);
  assert.equal(repeated.text.slice(selected.start, selected.end), statement);
});

test('reordered measurements keep support, while changed values and periods do not', () => {
  for (const [language, indicator, print] of [
    ['en', 'share', (year, value) => `Cedar had a ${value}% share in ${year}.`],
    ['jp', '割合', (year, value) => `Cedarの割合は${year}年に${value}%となりました。`],
  ]) {
    const fact = { geography: 'Cedar', concept: indicator, seriesId: 'shares', value: 3, unit: '%', period: '2025' };
    assert.equal(compareObservedClaim(print(2025, 3), fact).status, 'supported', language);
    assert.equal(compareObservedClaim(print(2025, 30), fact).status, 'contradicted', language);
    assert.equal(compareObservedClaim(print(2024, 3), fact).status, 'insufficient', language);
  }
});

test('a worker replay key changes when only the beginning of the offered image changes', async () => {
  assert.equal(black.length, white.length);
  assert.equal(black.slice(-48), white.slice(-48));
  let input = black;
  const calls = [];
  const ex = makeWorkerExecutor({ parentTurn: 'parent', images: { frames: () => [input] },
    ask: async (_prompt, _system, images, opts) => {
      calls.push({ images, key: opts.replayKey });
      return { data: { summary: 'Image observed', findings: [{ claim: 'Seen' }] }, meta: {} };
    } });
  const run = () => ex.run({ id: 'image', goal: 'Inspect the image', images: ['@view'] }, {
    signal: new AbortController().signal, emit: () => ({ id: 1 }),
  });
  await run();
  input = white;
  await run();
  await run();
  assert.deepEqual(calls.map(row => row.images), [[black], [white], [white]]);
  assert.notEqual(calls[0].key, calls[1].key);
  assert.equal(calls[1].key, calls[2].key);
});

test('checkpoint observations reach the worker after automatic answer replay expires', async () => {
  let now = 100_000;
  const backend = memoryBackend();
  const store = makeDelegationStore(backend, { now: () => now, ttlMs: 10 });
  const contracts = [{ id: 'read', goal: 'Verify the archived station history' }];
  const first = makeDelegation({ parent: 'a', executor: { async run(_task, context) {
    context.checkpoint({ observation: 'Station note' });
    return { state: 'cancelled' };
  } } });
  await first.run(contracts);
  await store.save('read', first.checkpoint());
  now += 12;
  const resume = await makeDelegationStore(backend, { now: () => now, ttlMs: 10 }).get('read');
  const states = [];
  const run = makeDelegation({ parent: 'b', resume, executor: { async run(_task, context) {
    states.push(context);
    return { state: 'done', summary: 'Done' };
  } } });
  await run.run(contracts);
  assert.deepEqual(states[0].resume, { observation: 'Station note' });
  assert.equal(states[0].checkFreshness, true);
});
