import assert from 'node:assert/strict';
import { test } from 'node:test';
import { overpassQuery } from '../js/overpass.js';

const OSM_VERSION = '2026-01-01T12:00:00Z';
const AREAS_VERSION = '2026-01-01T11:56:00Z';
const response = (elements, fields = {}) => Response.json({
  osm3s: { timestamp_osm_base: OSM_VERSION, timestamp_areas_base: AREAS_VERSION },
  elements,
  ...fields,
});

test('Overpass reuses a complete, versioned reply for the exact source and query', async (t) => {
  let now = Date.parse('2026-01-01T12:00:05Z');
  t.mock.method(Date, 'now', () => now);
  const posts = t.mock.method(globalThis, 'fetch', async () => response([{ type: 'way', id: 10 }]));
  const query = '[out:json][timeout:8][date:"2020-12-31T00:00:00Z"];way(10);out geom 1;';

  const fresh = await overpassQuery(query);
  assert.equal(posts.mock.callCount(), 1);
  assert.equal(fresh.supply.source, 'osm-overpass');
  assert.equal(fresh.supply.endpoint, overpassQuery.mirrors[0]);
  assert.deepEqual(fresh.supply.version, { osmBase: OSM_VERSION, areasBase: AREAS_VERSION });
  assert.equal(fresh.supply.completeness, 'query-response');
  assert.equal(fresh.supply.query, query);
  assert.equal(fresh.supply.observedAt, now);
  assert.equal(fresh.supply.reused, false);
  fresh.elements[0].id = 20;

  now += 20_000;
  const held = await overpassQuery(query, { budgetMs: 4000 });
  assert.equal(posts.mock.callCount(), 1);
  assert.deepEqual(held.elements, [{ type: 'way', id: 10 }]);
  assert.deepEqual(held.supply, { ...fresh.supply, reused: true });

  const historical = await overpassQuery(query, { historical: true });
  assert.equal(posts.mock.callCount(), 2);
  assert.equal(historical.supply.source, 'openhistoricalmap-overpass');
  assert.equal(historical.supply.reused, false);
  await overpassQuery(query.replace('2020-12-31', '2021-01-01'));
  assert.equal(posts.mock.callCount(), 3);

  now += 60_000;
  assert.equal((await overpassQuery(query)).supply.reused, false);
  assert.equal(posts.mock.callCount(), 4);
});

test('Overpass never retains a partial result or a reply without a database version', async (t) => {
  const query = '[out:json][timeout:1];way(20);out;';
  let step = 0;
  const posts = t.mock.method(globalThis, 'fetch', async () => {
    step++;
    if (step === 1) return response([{ id: 1 }], { remark: 'runtime error: Query timed out' });
    if (step === 2 || step === 3) return Response.json({ elements: [] });
    return response([]);
  });
  const opts = { historical: true };
  await assert.rejects(overpassQuery(query, opts), { name: 'OverpassUnavailable' });
  assert.deepEqual(await overpassQuery(query, opts), { elements: [] });
  assert.deepEqual(await overpassQuery(query, opts), { elements: [] });
  assert.equal(posts.mock.callCount(), 3);
  assert.equal((await overpassQuery(query, opts)).supply.reused, false);
  assert.equal((await overpassQuery(query, opts)).supply.reused, true);
  assert.equal(posts.mock.callCount(), 4);
});

test('a queued short Overpass read runs ahead of a queued wide analysis on the same host', async (t) => {
  const blocker = Promise.withResolvers();
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    const query = new URLSearchParams(body).get('data');
    calls.push(query);
    if (calls.length === 1) await blocker.promise;
    return response([]);
  });
  const running = '[out:json][timeout:30];node(101);out;';
  const wide = '[out:json][timeout:30];way(102);out geom;';
  const short = '[out:json][timeout:30];node(103);out;';
  const one = overpassQuery(running, { historical: true, budgetMs: 5000 });
  const two = overpassQuery(wide, { historical: true, budgetMs: 4000 });
  const three = overpassQuery(short, { historical: true, budgetMs: 1000 });
  blocker.resolve();
  await Promise.all([one, two, three]);
  assert.deepEqual(calls, [running, short, wide]);
});
