/* (hist-border-partial-records) a record whose read fails leaves its own ground undrawn — never the ground the records
   that WERE read state — and the answer names it so `go` asks again (js/time-borders.js `compositeAt`, `csComposite`,
   `collectionAt`). Production report 2026-12-03: 1750 opened with OpenHistoricalMap alone, Cliopatria and the sheet
   gone, on one opening in two; moving the clock away and back did not bring them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { timeBorders } from '../scripts/histeras/time-borders.mjs';
import { repoFetch } from '../scripts/hist-fidelity.mjs';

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

test('the map does not keep drawing an instant the clock has left while the new one is being read', async () => {
  let hold = false, release; const held = new Promise((r) => { release = r; });
  const fetch = async (u) => { if (hold && /hist-(clio|borders|eras-rest)/.test(String(u))) await held; return repoFetch(u); };
  const realTimeout = globalThis.setTimeout, realClear = globalThis.clearTimeout;
  const { api } = await timeBorders({ lang: 'en', fetch });
  /* the harness stills every timer (scripts/histeras/time-borders.mjs); this question is about one, so it runs */
  globalThis.setTimeout = realTimeout; globalThis.clearTimeout = realClear;
  await api._go(new Date(1900, 6, 1));
  const k1900 = api.current();
  assert.ok(k1900, '1900 is drawn');
  hold = true;
  const going = api._go(new Date(1750, 6, 1));
  await new Promise((r) => realTimeout(r, 1500));
  assert.equal(api.current(), null, '1900 is withdrawn while 1750 is still being read');
  release(); await going;
  assert.ok(api.current() && api.current() !== k1900, '1750 is drawn when it arrives');
});
