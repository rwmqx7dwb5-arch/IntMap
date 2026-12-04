/* (hist-border-partial-records) a record whose read fails leaves its own ground undrawn — never the ground the records
   that WERE read state — and the answer names it so `go` asks again (js/time-borders.js `compositeAt`, `csComposite`,
   `collectionAt`). Production report 2026-12-03: 1750 opened with OpenHistoricalMap alone, Cliopatria and the sheet
   gone, on one opening in two; moving the clock away and back did not bring them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTask } from 'node:timers/promises';
import { timeBorders } from '../scripts/histeras/time-borders.mjs';
import { repoFetch } from '../scripts/hist-fidelity.mjs';
import { ptInPoly } from '../js/routing-ops.js';

/* the repository's files, except those of the records named — as a dropped Range or a refused request looks */
const failing = (names) => async (u) => {
  if (names.some((n) => String(u).includes(n))) throw Object.assign(new TypeError('Failed to fetch'), { reason: 'network' });
  return repoFetch(u);
};
/* the records a composition drew, read off its key (`hb…` OpenHistoricalMap, `cl…` Cliopatria, `rs…` the sheet) — the
   OpenHistoricalMap rows carry no `_rec` of their own */
const recs = (c) => { const k = String(c.key).replace(/^cp:/, '').split('|'), r = new Set();
  for (const [p, n] of [['hb', 'ohm'], ['cl', 'clio'], ['rs', 'sheet']]) if (k.some((x) => x.startsWith(p) && c.fc.features.length)) r.add(n);
  return r; };

test('1750 with Cliopatria unreadable: OpenHistoricalMap and the sheet are still drawn, and Cliopatria is named missing', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: failing(['hist-clio']) });
  const c = await api.compositeAt(1750, 7, 1);
  assert.ok(c && c.fc, 'the composition answers without Cliopatria');
  const r = recs(c);
  assert.ok(r.has('ohm'), 'OpenHistoricalMap is drawn');
  assert.ok(r.has('sheet'), 'the sheet is drawn');
  assert.ok(!r.has('clio'));
  assert.deepEqual(c.missing, ['clio']);
});

test('1750 with the sheet unreadable: OpenHistoricalMap and Cliopatria are drawn, the sheet is named missing', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: failing(['hist-eras-rest']) });
  const c = await api.compositeAt(1750, 7, 1);
  assert.ok(c && c.fc);
  const r = recs(c);
  assert.ok(r.has('ohm') && r.has('clio'));
  assert.deepEqual(c.missing, ['sheet']);
});

test('every record read: the answer is complete and names nothing missing', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch });
  const c = await api.compositeAt(1750, 7, 1);
  const r = recs(c);
  assert.ok(r.has('ohm') && r.has('clio') && r.has('sheet'));
  assert.equal(c.missing, undefined);
});

test('the whole-sheet fallback applies Ezo’s dated review before the composition arrives', async () => {
  let down = true;
  const { api } = await timeBorders({ lang: 'en', fetch: u =>
    (down ? failing(['hist-clio', 'hist-eras-rest']) : repoFetch)(u) });
  const hold = (frame, point) => frame.fc.features.filter(f => ptInPoly(point, f.geometry)).map(f => f.properties.NAME);
  const day = new Date('1500-01-01T12:00:00Z');
  const frame = await api.collectionAt(day);
  assert.equal(frame.tier, 'snapshot');
  assert.deepEqual(hold(frame, [141.35, 43.06]), ['Ainu']);
  assert.deepEqual(hold(frame, [135.77, 35.01]), ['Japan']);
  const earlier = await api.collectionAt(new Date('1499-12-31T12:00:00Z'));
  assert.deepEqual(hold(earlier, [141.35, 43.06]), ['Japan']);
  down = false;
  const composite = await api.collectionAt(day);
  assert.equal(composite.tier, 'composite');
  assert.ok(hold(composite, [141.35, 43.06]).includes('Ainu'));
});

test('an upstream fallback without the pinned reference leaves the reviewed place unnamed', async () => {
  const square = (x,y) => [[[x,y],[x+1,y],[x+1,y+1],[x,y+1],[x,y]]];
  const source = { type:'FeatureCollection', features:[
    { type:'Feature', properties:{NAME:'Japan'}, geometry:{type:'MultiPolygon',coordinates:[square(141,42.5),square(135,34.5)]} },
  ] };
  const { api } = await timeBorders({lang:'en',fetch:u=>String(u).includes('world_1500.geojson')
    ? Promise.resolve(new Response(JSON.stringify(source))) : failing(['hist-clio','hist-eras-rest','hist-eras.js'])(u) });
  const frame = await api.collectionAt(new Date('1500-07-01T12:00:00Z'));
  assert.equal(frame.tier, 'snapshot');
  const names = point=>frame.fc.features.filter(f=>ptInPoly(point,f.geometry)).map(f=>f.properties.NAME);
  assert.deepEqual(names([141.35,43.06]), ['']);
  assert.deepEqual(names([135.77,35.01]), ['Japan']);
  const reviewed = frame.fc.features.find(f=>ptInPoly([141.35,43.06],f.geometry));
  assert.match(api.blankNote(reviewed).title, /Historical label unavailable/);
  assert.match(api.blankNote(reviewed).lines.join(' '), /match to the reference sheet could not be confirmed/);
  await api._go(1500);
  assert.equal(api.coverage().named, 1);
  assert.equal(api.coverage().blank, 0);
  assert.equal(api.coverage().unconfirmed, 1);
});

test('1900 with both of CShapes\' side records unreadable: CShapes is drawn and both are named missing', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: failing(['hist-clio', 'hist-borders-late']) });
  const c = await api.collectionAt(new Date(1900, 6, 1));
  assert.ok(c && c.fc && c.fc.features.some((f) => f.properties._gw != null), 'CShapes answers');
  assert.deepEqual([...c.missing].sort(), ['clio', 'ohm-late']);
});

test('a coast-snap read that failed is not kept under the complete answer\'s key: asked again, the pieces arrive', async () => {
  let down = true;
  const fetch = async (u) => { if (down && String(u).includes('hist-coast-snap')) throw Object.assign(new TypeError('Failed to fetch'), { reason: 'network' }); return repoFetch(u); };
  const { api } = await timeBorders({ lang: 'en', fetch });
  const a = await api.compositeAt(1650, 6, 15);
  assert.ok(a && a.missing && a.missing.includes('coast-snap'), 'the answer names the snap record missing');
  assert.ok(!a.fc.features.some((f) => f.properties._coastSnap));
  down = false;
  const b = await api.compositeAt(1650, 6, 15);
  assert.ok(b.fc.features.some((f) => f.properties._coastSnap), 'the same instant asked again draws the pieces');
  assert.equal(b.missing, undefined);
});

const fixtureHandle = (feats, firstDay) => ({
  data: { feats, rings: [[[0, 0], [1, 0], [1, 1], [0, 0]]], src: 'fixture' },
  edges: async () => [firstDay],
  at: async () => feats.map((_, i) => i),
});

test('1900 with late OHM rows unreadable after its index arrived: readable Cliopatria still draws', async () => {
  const span = [1886, 1, 1, 2019, 12, 31, [[0]]];
  const late = fixtureHandle([[{ en: 'Late OHM' }, null, ...span]], 18860101);
  late.at = async () => { throw new Error('late OHM rows could not be read after the index arrived'); };
  const records = {
    __CSHAPES: fixtureHandle([['CShapes', 1, ...span]], 18860101),
    __HISTBLATE: late,
    __HISTCLIO: fixtureHandle([[{ en: 'Cliopatria' }, null, ...span]], 18860101),
    __HISTCOASTSNAP: fixtureHandle([], 18860101),
    __HISTERASREST: { data: { snaps: [] } },
  };
  const { api, window } = await timeBorders({ lang: 'en' });
  window.IntMapHistBundles = { open: async ({ global }) => records[global] ?? null };
  const sources = [];
  const c = await api.collectionAt(new Date(1900, 5, 15), { sources });
  assert.deepEqual(c.fc.features.map((f) => f.properties.NAME), ['CShapes', 'Cliopatria']);
  assert.deepEqual(c.missing, ['ohm-late']);
  assert.equal(sources.find((source) => source.id === 'ohm-late').status, 'unavailable');
  assert.equal(sources.find((source) => source.id === 'clio').status, 'read');
});

test('the map redraws coast-snap pieces when the rows recover under the same epoch key', async (t) => {
  const when = new Date(1750, 5, 15);
  const row = [{ en: 'Fixture' }, null, 1700, 1, 1, 1800, 1, 1, [[0]]];
  const snap = fixtureHandle([[...row, { t: 'ohm', i: 0 }]], 17000101);
  const at = snap.at;
  let unavailable = true;
  snap.at = async () => {
    if (unavailable) throw new Error('coast-snap rows could not be read after the index arrived');
    return at();
  };
  const records = {
    __HISTB: fixtureHandle([row], 17000101),
    __HISTCLIO: fixtureHandle([], 17000101),
    __HISTERASREST: { data: { snaps: [], src: 'fixture' } },
    __HISTCOASTSNAP: snap,
  };
  const { api, window } = await timeBorders({ lang: 'en' });
  window.IntMapHistBundles = { open: async ({ global }) => records[global] ?? null };

  t.mock.timers.enable({ apis: ['setTimeout'] });
  await api._go(when);
  assert.ok(api.currentFC().features.length, 'the readable OHM ground is drawn');
  assert.ok(!api.currentFC().features.some((f) => f.properties._coastSnap));
  unavailable = false;
  t.mock.timers.tick(4000);
  await nextTask(); // The fixture reads settle through promises in this turn.
  assert.ok(api.currentFC().features.some((f) => f.properties._coastSnap), 'the recovered rows are on the map');
});

for (const failure of ['index', 'rows']) {
  test(`1900 retries CShapes after missing its ${failure} and drawing the snapshot`, async (t) => {
    const when = new Date(1900, 5, 15);
    const span = [1886, 1, 1, 2019, 12, 31, [[0]]];
    const shapes = fixtureHandle([['New South Wales', 901, ...span]], 18860101);
    const at = shapes.at;
    let unavailable = true;
    shapes.at = async () => {
      if (unavailable && failure === 'rows') throw new Error('CShapes rows could not be read');
      return at();
    };
    const snapshot = { y: 1900, feats: [[{ en: 'New South Wales (UK)' }, null, [[0]]]] };
    const records = {
      __CSHAPES: shapes,
      __HISTBLATE: fixtureHandle([], 18860101),
      __HISTCLIO: fixtureHandle([], 18860101),
      __HISTCOASTSNAP: fixtureHandle([], 18860101),
      __HISTERASREST: { data: { snaps: [] } },
      __HISTERAS: { data: { snaps: [snapshot], rings: shapes.data.rings }, snap: async () => snapshot },
    };
    const { api, window } = await timeBorders({ lang: 'en' });
    window.IntMapHistBundles = { open: async ({ global }) => {
      if (global === '__CSHAPES' && unavailable && failure === 'index') return null;
      return records[global] ?? null;
    } };

    const fallback = await api.collectionAt(when);
    assert.equal(fallback.tier, 'snapshot');
    assert.deepEqual(fallback.missing, ['cshapes']);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    await api._go(when);
    assert.ok(api.currentFC().features.length, 'the historical snapshot is drawn while the read is unavailable');
    assert.ok(!api.currentFC().features.some((f) => f.properties._gw === 901));

    unavailable = false;
    t.mock.timers.tick(4000);
    await nextTask();
    assert.ok(api.currentFC().features.some((f) => f.properties._gw === 901), 'CShapes replaces the snapshot on the same date');
    assert.deepEqual({ ...api.drawnAt() }, { y: 1900, m: 6, d: 15, exact: true });
    assert.equal((await api.collectionAt(when)).missing, undefined);
  });
}

test('the map does not keep drawing an instant the clock has left while the new one is being read', async (t) => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const records = {
    __CSHAPES: fixtureHandle([['Later', 1, 1886, 1, 1, 2019, 12, 31, [[0]]]], 18860101),
    __HISTB: fixtureHandle([[{ en: 'Earlier' }, null, 1689, 1, 1, 1886, 1, 1, [[0]]]], 16890101),
  };
  const { api, window } = await timeBorders({ lang: 'en' });
  window.IntMapHistBundles = { open: async ({ global }) => {
    if (global === '__HISTB') await held;
    return records[global] ?? null;
  } };
  await api._go(new Date(1900, 6, 1));
  const k1900 = api.current();
  assert.ok(k1900, '1900 is drawn');
  // Install the test clock after the harness has stubbed the browser timers.
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const going = api._go(new Date(1750, 6, 1));
  try {
    t.mock.timers.tick(999);
    assert.equal(api.current(), k1900, '1900 stays drawn until the withdrawal delay elapses');
    t.mock.timers.tick(1);
    assert.equal(api.current(), null, '1900 is withdrawn while 1750 is still being read');
    assert.equal(api.currentFC(), null);
    assert.equal(api.drawnAt(), null);
  } finally {
    release();
    await going;
  }
  assert.ok(api.current() && api.current() !== k1900, '1750 is drawn when it arrives');
  assert.equal(api.currentFC().features[0].properties.NAME, 'Earlier');
});
