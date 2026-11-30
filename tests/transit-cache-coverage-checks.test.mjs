import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FEEDS, feedById } from '../js/transit-feeds.js';
import { coverageWindow, TIMETABLE_INDEX_PATH } from '../js/transit-raptor.js';

const bundlePath = (id) => 'data/transit-' + id + '.json';
const readJson = async (file) => JSON.parse(await readFile(new URL('../' + file, import.meta.url), 'utf8'));

function queryFor(id, time) {
  const [w, s, e, n] = feedById(id).bbox;
  return { origin:{ lng:(w + e) / 2, lat:(n + s) / 2 }, time, minutes:5 };
}

test('the shipped service windows agree with their bundles and every coverage query shares one index read', async (t) => {
  const index = await readJson(TIMETABLE_INDEX_PATH);
  const windows = await Promise.all(FEEDS.map(async (f) => [f.id, (await readJson(bundlePath(f.id))).window]));
  assert.deepEqual(index.windows, Object.fromEntries(windows));
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    assert.equal(url, TIMETABLE_INDEX_PATH);
    return Response.json(index);
  });
  const { default:timetable } = await import('../js/transit-planner.js?cache-coverage-index');
  const checks = windows.flatMap(([id, window]) => {
    const { end } = coverageWindow(window, window.start);
    const following = new Date(Date.parse(end) + 864e5).toISOString().slice(0, 10);
    return [[id, window.start, true], [id, end, true], [id, following, false]];
  });
  const observed = await Promise.all(checks.map(async ([id, date]) => (await timetable.coverageOf(id, date))?.covered));
  assert.deepEqual(observed, checks.map(([, , covered]) => covered));
  assert.equal(await timetable.coverageOf('absent-feed', '2026-11-30'), null);
  assert.deepEqual(requests, [TIMETABLE_INDEX_PATH]);
});

test('legacy coverage uses the original timetable when the index is unavailable', async (t) => {
  const feed = await readJson(bundlePath('lu'));
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    return url === TIMETABLE_INDEX_PATH ? new Response(null, { status:404 }) : Response.json(feed);
  });
  const { default:timetable } = await import('../js/transit-planner.js?cache-coverage-legacy');
  assert.deepEqual(await timetable.coverageOf('lu', feed.window.start), coverageWindow(feed.window, feed.window.start));
  assert.deepEqual(requests, [TIMETABLE_INDEX_PATH, bundlePath('lu')]);
});

test('retention is weighted by the size of the real networks and reuses recently searched timetables', async (t) => {
  const primary = 'fr-toulouse', another = 'no-oslo', small = 'jp-toyama-bus';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    return new Response(await readFile(new URL('../' + url, import.meta.url)), { headers:{ 'content-type':'application/json' } });
  });
  const { default:timetable } = await import('../js/transit-planner.js?cache-coverage-weight');
  const search = async (id) => {
    const result = await timetable.reach(queryFor(id, '2040-01-01T12:00:00Z'));
    assert.equal(result.reason, 'date-outside-window');
    assert.equal(result.feed, id);
  };
  await search(primary);
  await search(small);
  await search(primary);
  assert.deepEqual(requests, [bundlePath(primary), bundlePath(small)]);
  await search(another);
  await search(another);
  await search(primary);
  assert.deepEqual(requests, [bundlePath(primary), bundlePath(small), bundlePath(another), bundlePath(primary)],
    'two large networks exceed the budget even when their entry count is the same as when retaining a large and a small network');
});

test('leaving the page releases idle timetables and preserves a shared timetable until both active callers finish', async (t) => {
  const mockWindow = new EventTarget();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable:true, value:mockWindow });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete globalThis.window;
  });
  const id = 'fr-toulouse';
  const requestStarted = Promise.withResolvers(), respond = Promise.withResolvers();
  const bundle = await readJson(bundlePath(id));
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, bundlePath(id));
    requests += 1;
    requestStarted.resolve();
    await respond.promise;
    return Response.json(bundle);
  });
  const { default:timetable } = await import('../js/transit-planner.js?cache-coverage-pagehide');
  const start = bundle.stops[0], time = bundle.window.start + 'T13:00:00Z';
  const query = { origin:{ lng:start[2] / 1e5, lat:start[1] / 1e5 }, time, minutes:5 };
  const a = timetable.reach(query), b = timetable.reach(query);
  await requestStarted.promise;
  mockWindow.dispatchEvent(new Event('pagehide'));
  const c = timetable.reach(query);
  respond.resolve();
  const trio = await Promise.all([a,b,c]);
  assert.ok(trio.every((r) => r.ok));
  assert.deepEqual(trio[0].bands, trio[1].bands);
  assert.deepEqual(trio[1].bands, trio[2].bands);
  assert.equal(requests, 1, 'the later caller shares the pending read even after pagehide');
  assert.ok((await timetable.reach(query)).ok);
  assert.equal(requests, 2, 'the discarded entry was released when its last caller finished');
  mockWindow.dispatchEvent(new Event('pagehide'));
  assert.ok((await timetable.reach(query)).ok);
  assert.equal(requests, 3, 'pagehide also releases an already idle network');
});
