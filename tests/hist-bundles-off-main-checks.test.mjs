/* ============================================================================
 *  hist-bundles-off-main — the historical records are asked on another thread, and the page
 *  receives what one instant draws  (js/hist-bundles.js)
 * ----------------------------------------------------------------------------
 *  Before: js/time-borders.js, js/time-admin1.js and js/war-layer.js each injected a ring-pooled
 *  record (data/cshapes.js, data/hist-borders.js, data/hist-eras.js, data/hist-admin1.js,
 *  data/hist-admin2.js, data/hist-admin3.js and the gap records) as a <script> tag, so the first
 *  travel evaluated 13-41 MB of object literal on the thread that paints. The measurement is in
 *  dev-notes/2026-09-30-hist-bundles-off-main.md.
 *
 *  What is held here, and how:
 *    ① the door answers «which records are in force on this day» exactly as the rule says, for every
 *       record, on the days the history gates name — compared with the rule RESTATED over the whole
 *       shipped file, not with the job's own arithmetic read back to itself;
 *    ② the change dates (the epoch index) are every start and every end (or day after an inclusive
 *       end), in range;
 *    ③ the page's copy is the bundle's own rows and rings, each ring sent ONCE and kept by identity,
 *       and on the Worker path in slices no larger than the stated SLICE_POINTS;
 *    ④ the gap records are spliced where the record is, with the columns js/time-admin1.js and
 *       js/border-coast.js read, and the page's view of each gap record is that record by its own
 *       indices;
 *    ⑤ an era sheet arrives whole;
 *    ⑥⑦ THE MODULES DRAW THE SAME THING THROUGH THE DOOR AS FROM A WHOLE BUNDLE: js/time-borders.js
 *       and js/time-admin1.js are run twice — once over bundles published whole on `window` (what the
 *       page had before), once opening them through the door as the page does now — and every source
 *       they write (polygons, border runs, labels, the gap line) must be identical, year by year;
 *    ⑧ no page file injects a ring-pooled record as a <script> any more, and each is opened through
 *       the door (the records are DISCOVERED from data/border-coast.js's own registry of pools).
 * ==========================================================================*/
import { test } from 'node:test';
import { ADMIN1_COLOR, ADMIN_PAINT, ADMIN_MIN_ZOOM } from '../js/border-style.js';
import { administrativeDisplayRules, displayLevelAt, displayLevelExpression } from '../js/admin-display-hierarchy.js';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { clockStub } from './helpers/clock-stub.mjs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync, openSync, readSync, closeSync, existsSync } from 'node:fs';
import { HIST_ADMIN_GAPS } from '../js/border-coast.js';
import { clipLines, ownPieces, rowIsToday } from '../js/admin-present.js';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker as NodeWorker } from 'node:worker_threads';
/* (module-graph) this file's own clock. The imported-module harness (scripts/histeras/time-borders.mjs,
   ⑥) installs the BROWSER it runs in on globalThis — inert timers included — and those globals stay for
   the rest of the file, so ⑦'s waits and its pages' timers are the process's real ones, by name. */
import { setTimeout as realSetTimeout, clearTimeout as realClearTimeout } from 'node:timers';
import { timeBorders } from '../scripts/histeras/time-borders.mjs';
import { codeOnly } from '../scripts/code-only.mjs';
import { asClassicScript } from './app-source.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(ROOT, p), 'utf8');
const ymd = (y, m, d) => y * 10000 + m * 100 + d;
/* the years the history gates and the task name (historical-verification.md §2: name the years) */
const YEARS = [-200, 1000, 1600, 1871, 1900, 1918, 1945, 2000];

/* ── the shipped files, read the way a browser evaluates them (independent of the door's parse) ── */
const _bundles = new Map();
function bundle(file) {
  if (_bundles.has(file)) return _bundles.get(file);
  const w = {};
  new Function('window', rd('data/' + file))(w);   /* this realm, so its arrays compare with ours */
  const d = Object.values(w)[0];
  _bundles.set(file, d);
  return d;
}
/* a fetch that serves the repository's own data/ files */
const serve = async (url) => {
  const m = /(data\/[^?#]+)/.exec(String(url));
  try { return new Response(readFileSync(join(ROOT, m[1])), { status: 200 }); } catch (_) { return new Response('no', { status: 404 }); }
};
/* the app's clocked reader (js/fetch-deadline.js readWithin, reached through window.IntMapFetchWithin),
   serving the repository's own files — the door reads every record's bytes through it */
const FW = { clockFor: () => 60000, readWithin: async (u) => { const r = await serve(u); return { ok: r.ok, status: r.status, bytes: await r.arrayBuffer() }; } };
/* one door, answering on this thread (no Worker in a vm context) or on a real second thread */
function door({ spawn, fetchWithin = FW } = {}) {
  const w = {};
  vm.runInNewContext(rd('js/hist-bundles.js'), { window: w, URL, Response, Blob, DecompressionStream, TextDecoder, console });
  return w.IntMapHistBundles.make({ win: {}, spawn, fetchWithin });
}
function nodeSpawn(src, parts) {
  return () => {
    const shim = 'const { parentPort, workerData } = require("node:worker_threads");\n' +
      'const fs = require("node:fs"), path = require("node:path");\n' +
      'globalThis.fetch = async (u) => { const m = /(data\\/[^?#]+)/.exec(String(u)); try { return new Response(fs.readFileSync(path.join(workerData, m[1])), { status: 200 }); } catch (_) { return new Response("no", { status: 404 }); } };\n' +
      'const self = { postMessage: (m, t) => parentPort.postMessage(m, t) };\n' +
      'parentPort.on("message", (data) => self.onmessage({ data }));\n';
    const nw = new NodeWorker(shim + src, { eval: true, workerData: ROOT });
    const it = { onmessage: null, onerror: null, onmessageerror: null,
      postMessage: (m) => nw.postMessage(m), terminate: () => nw.terminate() };
    nw.on('message', (data) => { if (data && data.part && parts) parts.push(data.part); if (it.onmessage) it.onmessage({ data }); });
    nw.on('error', (e) => it.onerror && it.onerror(e));
    nw.unref();
    return it;
  };
}
/* Restate the splice: shift ring indices, reserve column 10 for OHM, and keep the gap index,
   own row and optional source columns so the original record can still be addressed. */
function oldSplice(base, gaps) {
  const d = Object.assign({}, base, { rings: base.rings.slice(), feats: base.feats.slice() });
  gaps.forEach((X, gi) => {
    const off = d.rings.length;
    for (const r of X.rings) d.rings.push(r);
    X.feats.forEach((f, k) => d.feats.push([f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7],
      f[8].map((p) => p.map((ri) => ri + off)), f[9], null, k, gi].concat(typeof f[10] === 'string' ? [f.slice(10)] : [])));
    d.gapSrcs = (d.gapSrcs || []).concat(X.src ? [X.src] : []);
    d.gapSrc = d.gapSrcs.join(' · ') || null;
    /* (hist-coverage-depth) and each record's own dates, by its own row — a surveyed record states them */
    (d.gapDates || (d.gapDates = []))[gi] = X.dates || null;
  });
  return d;
}
/* the rule, restated: in force on t — start <= t, and t <= end (inclusive) or t < end (exclusive) */
const inForce = (d, t, end) => d.feats.map((f, i) => [f, i])
  .filter(([f]) => ymd(f[2], f[3], f[4]) <= t && (end === 'inclusive' ? ymd(f[5], f[6], f[7]) >= t : ymd(f[5], f[6], f[7]) > t))
  .map(([, i]) => i);
/* (hist-coverage-depth) the gap records are HIST_ADMIN_GAPS (js/border-coast.js) — the one the page imports —
   narrowed to the ones built here: a record absent from data/ is one the page also opens without */
const GAPS = HIST_ADMIN_GAPS.filter((g) => g.tier !== 2 && existsSync(join(ROOT, g.file)));
const RECORDS = [
  { file: 'cshapes.js', global: '__CSHAPES', end: 'inclusive' },
  { file: 'hist-borders.js', global: '__HISTB', end: 'exclusive' },
  { file: 'hist-admin1.js', global: '__HISTADM1', end: 'exclusive', gaps: GAPS },
];
const full = (r) => (r.gaps ? oldSplice(bundle(r.file), r.gaps.map((g) => bundle(g.file.slice(5)))) : bundle(r.file));
const plain = (x) => JSON.parse(JSON.stringify(x));

test('hist-bundles-off-main ①③: the records in force are the rule\'s, and the page receives exactly those rows and rings', async () => {
  const D = door();
  for (const r of RECORDS) {
    const F = full(r);
    const h = await D.open({ file: 'data/' + r.file, global: r.global, gaps: r.gaps });
    assert.ok(h, r.file + ' did not open');
    assert.equal(h.data.feats.length, F.feats.length, r.file + ': the mirror is not the record\'s length');
    assert.equal(h.data.rings.length, F.rings.length);
    for (const y of YEARS) for (const [m, dd] of [[6, 15], [1, 1]]) {
      const t = ymd(y, m, dd);
      const got = await h.at(t, r.end);
      assert.deepEqual([...got], inForce(F, t, r.end), `${r.file} ${y}-${m}-${dd}: the door's answer is not the rule's`);
      for (const i of got) {
        assert.deepEqual(plain(h.data.feats[i]), plain(F.feats[i]), `${r.file} row ${i} is not the record's row`);
        for (const p of h.data.feats[i][8]) for (const ri of p) assert.deepEqual(plain(h.data.rings[ri]), F.rings[ri], `${r.file} ring ${ri}`);
        if (F.dates && h.data.feats[i][10] != null) assert.deepEqual(plain(h.data.dates[h.data.feats[i][10]]), F.dates[h.data.feats[i][10]]);
      }
    }
    /* ⚠ THE PAGE HOLDS WHAT WAS DRAWN, NOT THE RECORD */
    const held = h.data.rings.filter((x) => x !== undefined).length;
    assert.ok(held < F.rings.length, `${r.file}: the page holds every ring (${held}) — the whole bundle crossed`);
  }
});

test('hist-bundles-off-main ②: the change dates are every edge of every record, in range', async () => {
  const D = door();
  for (const r of RECORDS) {
    const F = full(r);
    const h = await D.open({ file: 'data/' + r.file, global: r.global, gaps: r.gaps });
    const lo = ymd(1500, 1, 1), hi = ymd(2019, 12, 31), want = new Set();
    for (const f of F.feats) {
      want.add(ymd(f[2], f[3], f[4]));
      if (r.end === 'inclusive') { const t = new Date(0); t.setUTCFullYear(f[5], f[6] - 1, f[7]); t.setUTCDate(t.getUTCDate() + 1); want.add(ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())); }
      else want.add(ymd(f[5], f[6], f[7]));
    }
    assert.deepEqual([...await h.edges(r.end, lo, hi)], [...want].filter((k) => k >= lo && k <= hi).sort((a, b) => a - b), r.file);
  }
});

test('hist-bundles-off-main ③: on a real second thread — same answer, each ring once, kept by identity, sent in slices', async () => {
  const parts = [];
  const W = door({ spawn: nodeSpawn(door().workerSource(), parts) });
  const P = door();
  const hw = await W.open({ file: 'data/cshapes.js', global: '__CSHAPES' });
  const hp = await P.open({ file: 'data/cshapes.js', global: '__CSHAPES' });
  assert.ok(W.counts().worker > 0 && W.counts().page === 0, 'the thread did not answer');
  const a = await hw.at(ymd(1900, 6, 15), 'inclusive');
  assert.deepEqual([...a], [...await hp.at(ymd(1900, 6, 15), 'inclusive')], 'the thread and the page disagree');
  for (const i of a) assert.deepEqual(hw.data.feats[i], plain(hp.data.feats[i]));
  const sent1 = parts.flatMap((p) => p.rings.map((x) => x[0]));
  assert.equal(new Set(sent1).size, sent1.length, 'a ring was sent twice in one answer');
  const cap = W.SLICE_POINTS;
  for (const p of parts) {
    const pts = p.rings.reduce((s, x) => s + x[1].length, 0);
    assert.ok(pts <= cap || p.rings.length === 1, `a slice carried ${pts} pairs in ${p.rings.length} rings — past the ${cap} it may, and not because one ring is larger`);
  }
  assert.ok(parts.length > 1, 'the first travel into 1900 arrived as one message — one long task on the page');
  const ringObj = hw.data.rings[hw.data.feats[a[0]][8][0][0]];
  parts.length = 0;
  const b = await hw.at(ymd(1901, 6, 15), 'inclusive');
  const sent2 = parts.flatMap((p) => p.rings.map((x) => x[0]));
  assert.deepEqual(sent2.filter((ri) => sent1.includes(ri)), [], 'a ring the page already holds was sent again');
  assert.ok(b.includes(a[0]), 'sanity: the first 1900 record is still in force in 1901');
  assert.equal(hw.data.rings[hw.data.feats[a[0]][8][0][0]], ringObj, 'the ring the page held was replaced — every geometry memo keyed on it is orphaned');
});

test('hist-bundles-off-main ④: the gap records are spliced where the record is, and the page sees each by its own indices', async () => {
  const D = door();
  const h = await D.open({ file: 'data/hist-admin1.js', global: '__HISTADM1', gaps: GAPS });
  const own = bundle('hist-admin1.js'), gaps = GAPS.map((g) => bundle(g.file.slice(5)));
  assert.equal(h.data.gapPools.length, GAPS.length);
  assert.equal(h.data.gapSrc, gaps.map((g) => g.src).join(' · '), 'the credit the gap line carries');
  let seen = 0;
  for (const y of [1000, 1600, 1871, 1990]) {
    for (const i of await h.at(ymd(y, 6, 15), 'exclusive')) {
      if (i < own.feats.length) continue;
      const row = h.data.feats[i], gi = row[12], k = row[11];
      assert.equal(row[10], null, 'a gap row claims a relation id');
      const g = h.data.gapPools[gi], X = gaps[gi];
      assert.deepEqual(plain(g.view.feats[k][8]), plain(X.feats[k][8]), 'the view does not address the gap record\'s own rings');
      for (const p of g.view.feats[k][8]) for (const ri of p) {
        assert.deepEqual(plain(g.view.rings[ri]), X.rings[ri]);
        assert.deepEqual(plain(D.ringOrigin(g.view.rings[ri])), [GAPS[gi].global, ri, X.rings.length], 'the ring does not say which record marks it');
      }
      assert.equal(D.globalOf(g.view), GAPS[gi].global);
      seen++;
    }
  }
  assert.ok(seen > 10, 'only ' + seen + ' gap rows were in force on the four dates — the check is not seeing the splice');
});

test('a county’s record provenance survives a tiled Worker and whole-file fallback', async () => {
  const { loadDoor, tileRecord } = await import('../scripts/build-hist-tiles.mjs');
  const packedBy = loadDoor();
  const regional = bundle('hist-admin-recon-sasia-oceania.js');
  const inForce = 19000615;
  const matching = regional.feats.filter((row) => row[11] === 'AUS:NSW-county:Yancowinna'
    && ymd(row[2], row[3], row[4]) <= inForce && inForce < ymd(row[5], row[6], row[7]));
  assert.equal(matching.length, 1, 'exactly one sourced Yancowinna county is in force');
  const [county] = matching;
  assert.equal(county[0], 'County of Yancowinna');
  const rings = [], polygons = county[8].map(p => p.map(i => rings.push(regional.rings[i]) - 1));
  const authored = county.slice(); authored[8] = polygons;
  const legacy = authored.slice(0, 10); legacy[0] = 'An older source without named columns';
  const ohm = ['OHM subdivision', 4, 1890, 1, 1, 1910, 1, 1, [[0]], {}, 12345];
  const ohmRing = [[149, -34], [150, -34], [150, -33], [149, -34]];
  const gap = { file: 'data/fixture-gap.js', global: '__FIXTUREGAP', set: 'histadmrecon_sasia_oceania' };
  const records = [
    { file: 'fixture-ordinary.js', global: '__FIXTUREADM', data: { src: 'base', rings: [ohmRing], feats: [ohm] } },
    { file: gap.file.slice(5), global: gap.global, data: { src: 'gap', rings, feats: [authored, legacy] } },
  ];
  const whole = new Map(), archived = new Map();
  for (const { file, global, data } of records) {
    const bytes = Buffer.from('window.' + global + '=' + JSON.stringify(data) + ';');
    whole.set('data/' + file, bytes);
    const { idxRel, archiveName, index, archive } = await tileRecord(packedBy, { file, global, bytes });
    archived.set(idxRel, Buffer.from(JSON.stringify(index)));
    archived.set(idxRel.replace(/[^/]+$/, archiveName), archive);
  }
  for (const mode of ['tiled', 'whole']) {
    const reader = {
      clockFor: () => 60000,
      readWithin: async (url, _deadline, init, opts) => {
        const relative = new URL(url, 'https://fixture.invalid/').pathname.slice(1);
        let bytes = whole.get(relative) || (mode === 'tiled' && archived.get(relative));
        if (!bytes) return { ok: false, status: 404 };
        const range = /^bytes=(\d+)-(\d+)$/.exec(init?.headers?.Range || '');
        if (range) bytes = bytes.subarray(+range[1], +range[2] + 1);
        return opts?.bytes ? { ok: true, status: range ? 206 : 200, bytes: Uint8Array.from(bytes).buffer }
          : { ok: true, status: range ? 206 : 200, text: bytes.toString('utf8') };
      },
    };
    const page = door({ fetchWithin: reader, spawn: nodeSpawn(door().workerSource()) });
    const handle = await page.open({ file: 'data/fixture-ordinary.js', global: '__FIXTUREADM',
      gaps: [gap] });
    assert.equal(page.mode('__FIXTUREADM'), mode);
    const rows = await handle.at(19000615, 'exclusive');
    assert.deepEqual([...rows], [0, 1, 2]);
    const copy = handle.view(rows);
    assert.equal(copy.feats[0][10], 12345);
    assert.equal(copy.feats[1][10], null, 'the reconstruction source is not an OHM relation ID');
    assert.deepEqual(plain(copy.gapPools[0].view.feats[0]), authored);
    assert.deepEqual(plain(copy.gapPools[0].view.feats[1]), legacy, 'legacy gap aliases keep their original row shape');
    assert.ok(page.counts().worker > 0 && !page.counts().page);
    await assertCountyLineOwnership(page, handle, gap, ohmRing, rings[0]);
  }
});

test('hist-bundles-off-main ⑤: an era sheet arrives whole, rings and all', async () => {
  const D = door(), E = bundle('hist-eras.js');
  const h = await D.open({ file: 'data/hist-eras.js', global: '__HISTERAS' });
  assert.deepEqual(plain(h.data.snaps.map((s) => s.y)), E.snaps.map((s) => s.y), 'the sheet years the page holds are not the record\'s');
  for (const s of E.snaps.filter((x, i) => i % 9 === 0)) {
    const got = await h.snap(s.y);
    assert.deepEqual(plain(got.feats), s.feats, 'sheet ' + s.key);
    assert.deepEqual(plain(got.blank), s.blank || []);
    for (const ids of [...s.feats.map((f) => f[2]), ...(s.blank || [])]) for (const p of ids) for (const ri of p) assert.deepEqual(plain(h.data.rings[ri]), E.rings[ri]);
  }
});

/* ═══ ⑥⑦ the modules, run both ways ════════════════════════════════════════════════════════════ */
const recordOf = (fc) => JSON.stringify(fc);

test('hist-bundles-off-main ⑥: js/time-borders.js draws the same collections through the door as from whole bundles', async () => {
  const whole = await timeBorders({ lang: 'en', fetch: serve });
  whole.window.__CSHAPES = bundle('cshapes.js'); whole.window.__HISTB = bundle('hist-borders.js'); whole.window.__HISTERAS = bundle('hist-eras.js');
  const door = await timeBorders({ lang: 'en', fetch: serve });
  /* (module-graph) the two pages are IMPORTED instances, and an ES module reads the one process-global
     `window` — so each page is driven with ITS window installed as the page's (otherwise both would read
     the last one installed, and «whole» would silently go through the door too). js/border-coast.js is
     the real module now (one per process, imported by js/time-borders.js): both pages hold the shipped
     marks, as the page does once data/border-coast.js has loaded, so neither waits on a <script> tag
     this context never fires. */
  for (const page of [whole, door]) page.window.__IMBCOAST = bundle('border-coast.js');
  const on = (page) => { globalThis.window = page.window; return page.api; };
  for (const y of YEARS) {
    await on(whole)._go(y); await on(door)._go(y);
    assert.equal(String(door.api.current()), String(whole.api.current()), y + ': a different record/epoch answered');
    const a = whole.api.currentFC(), b = door.api.currentFC();
    assert.ok(a && a.features.length > 0, y + ': nothing was drawn from the whole bundles');
    assert.equal(recordOf(b), recordOf(a), y + ': the collection drawn through the door differs');
  }
  /* the stepper's dates, which walk every record, are the same list */
  const doorDates = [...(await on(door).changeDates())].map((d) => d.toISOString());
  const wholeDates = [...(await on(whole).changeDates())].map((d) => d.toISOString());
  assert.deepEqual(doorDates, wholeDates);
});

function adminHarness({ publish, timers, drawn, gaps = GAPS, coast = bundle('border-coast.js'),
  canDraw = () => true, whenCanDraw = () => new Promise(() => {}) }) {
  const sources = new Map(), layers = new Map(), handlers = new Map(), instances = new Map(), clockListeners = [];
  const L = {
    hasSource: (id) => sources.has(id),
    addSource: (id, s) => { sources.set(id, s.data); instances.set(id, { tiles: [] }); },
    removeSource: (id) => { sources.delete(id); instances.delete(id); },
    setSourceData: (id, d) => { if (sources.has(id)) sources.set(id, d); },
    has: (id) => layers.has(id), add: (spec) => layers.set(spec.id, spec),
    remove: (id) => layers.delete(id),
    getLayout: (id, prop) => layers.get(id)?.layout[prop],
    setPaint: (id, prop, value) => { if (layers.has(id)) layers.get(id).paint[prop] = value; },
    setLayout: (id, prop, value) => { if (layers.has(id)) layers.get(id).layout[prop] = value; }, setFilter: () => {},
  };
  const GE = { hasRenderer: () => true, ready: canDraw, whenCanDraw, layers: L,
    events: { on: (type, fn) => { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(fn); }, once: () => {}, off: () => {} },
    camera: { getZoom: () => 3, getBounds: () => null },
    coords: { queryRenderedFeatures: () => [] } };
  const win = { IntMapGeoEngine: GE, clipLines, ownPieces, rowIsToday, addEventListener: () => {},
    IntMapTime: clockStub({ on: (fn) => clockListeners.push(fn), onIntent: () => {}, min: 1, drawn }),
    IntMapLang: { pickArgs: () => ((...a) => a), pick: () => ({ arr: (a) => a[0] }), htmlTag: () => 'en' },
    IntMapMemBudget: { maySpeculate: () => false }, ADMIN1_COLOR, ADMIN_PAINT, ADMIN_MIN_ZOOM, administrativeDisplayRules, displayLevelAt, displayLevelExpression, booleanPointInPolygon };
  win.window = win;
  win.IntMapFetchWithin = FW;
  const ctx = vm.createContext({ window: win, console, navigator: {}, fetch: serve, Response, TextDecoder,
    document: { getElementById: () => ({ checked: true, closest: () => null }), createElement: () => ({ style: {} }), head: { appendChild: () => {} } },
    setTimeout: timers?.set || ((f, ms) => { const t = realSetTimeout(f, ms); if (t.unref) t.unref(); return t; }), clearTimeout: timers?.clear || realClearTimeout });
  /* (module-graph) ⚠ STILL A vm CONTEXT, ON PURPOSE: this check runs TWO pages side by side (the whole
     bundles and the door) whose async work interleaves, and each page needs its own `window`. An ES
     module reads the one process global, so two imported instances would read each other's records.
     js/border-coast.js and js/time-admin1.js are modules now; `asClassicScript` drops their import/export
     lines and binds each imported name to what THIS page's window holds under it — js/time-admin1.js's
     IntMapBorderCoast is the instance evaluated here (in a scope of its own on the same page, since both
     files now declare that name at their top level), reading this page's marks. */
  for (const p of ['js/hist-scale.js', 'js/hist-bundles.js', 'js/label-scale.js']) vm.runInContext(rd(p), ctx, { filename: p });
  const bc = vm.createContext({ window: win, document: ctx.document, console });
  vm.runInContext(asClassicScript(rd('js/border-coast.js')), bc, { filename: 'js/border-coast.js' });
  win.IntMapBorderCoast = bc.IntMapBorderCoast;
  win.__IMBCOAST = coast;
  if (publish) {
    win.__HISTADM1 = oldSplice(bundle('hist-admin1.js'), GAPS.map((g) => bundle(g.file.slice(5))));
    for (const g of GAPS) win[g.global] = bundle(g.file.slice(5));
  }
  /* (hist-coverage-depth) js/time-admin1.js imports its gap list; as a classic script the import binds to
     what this page's window holds under the name — the same records the two pages splice */
  win.HIST_ADMIN_GAPS = gaps;
  vm.runInContext(asClassicScript(rd('js/time-admin1.js')), ctx, { filename: 'js/time-admin1.js' });
  const mod = ctx.timeAdmin1({ canDraw, lang: 'en', isMobile: () => true });   /* (module-graph) the exported factory */
  return { mod, sources, layers, handlers, instances, win, ctx, emitClock: (state) => clockListeners.forEach(fn => fn(state)) };
}
async function adminAt(H, y) {
  const before = H.mod.current();
  H.mod._go(vm.runInContext(`(() => { const d = new Date(2000, 5, 15, 12); d.setFullYear(${y}); return d; })()`, H.ctx));
  for (let i = 0; i < 600; i++) { await new Promise((r) => realSetTimeout(r, 25)); if (H.mod.current() != null && H.mod.current() !== before) break; }
}

async function assertCountyLineOwnership(page, handle, gap, ohmRing, countyRing) {
  const H = adminHarness({ gaps: [gap], coast: null });
  H.win.IntMapHistBundles = { open: async () => handle, ringOrigin: page.ringOrigin };
  let marks, native = false;
  H.ctx.document.head.appendChild = s => {
    if (s.src !== 'data/border-coast.js') return;
    queueMicrotask(() => {
      if (!marks) { s.onerror(); return; }
      H.win.__IMBCOAST = marks;
      s.onload();
    });
  };
  H.win.IntMapGeoEngine.coords.queryRenderedFeatures = (_point, opts) =>
    native && opts?.layers?.includes('imta-vt-line') ? [{}] : [];
  const idle = () => H.handlers.get('idle').forEach(fn => fn());
  const lines = id => H.sources.get(id)?.features.flatMap(f => f.geometry.type === 'LineString'
    ? [f.geometry.coordinates] : f.geometry.coordinates);

  await adminAt(H, 1900);
  const polygons = H.sources.get('imta-src');
  assert.equal(polygons.features.length, 3);
  assert.deepEqual(plain(lines('imta-ln-src')), [ohmRing], 'whole-ring fallback belongs only to OHM');
  assert.deepEqual(plain(lines('imta-gap-src')), [countyRing], 'the county already has its own line before marks');

  vm.runInContext('Date.now = (() => { const now = Date.now(); return () => now + 7000; })()', H.ctx);
  idle();
  assert.equal(H.layers.get('imta-line').layout.visibility, 'visible', 'the ordinary fallback is visible offline');
  assert.equal(H.layers.get('imta-gap-line').layout.visibility, 'visible');
  const run = countyRing.findIndex(p => p[0] === 141.0008 && p[1] === -31.5916);
  assert.ok(run >= 0);
  marks = { sets: { ha: { draw: [1] }, [gap.set]: { draw: [[[run, run + 1]]] } } };
  await H.win.IntMapBorderCoast.load();
  assert.deepEqual(plain(lines('imta-ln-src')), [ohmRing], 'marked offline fallback belongs only to OHM');
  assert.deepEqual(plain(lines('imta-gap-src')), [countyRing.slice(run, run + 2)], 'late marks replace the whole county ring');
  assert.equal(H.sources.get('imta-src'), polygons, 'the line refresh retains the drawn polygons and labels');

  native = true;
  idle();
  assert.equal(H.layers.get('imta-line').layout.visibility, 'none', 'OHM tiles replace only the ordinary fallback');
  assert.equal(H.layers.get('imta-gap-line').layout.visibility, 'visible');
  assert.deepEqual(plain(lines('imta-gap-src')), [countyRing.slice(run, run + 2)]);
  H.mod._clear();
}

test('hist-bundles-off-main ⑦: js/time-admin1.js writes the same polygons, border runs and gap line through the door', async () => {
  const whole = adminHarness({ publish: true }), viaDoor = adminHarness({ publish: false });
  for (const y of YEARS) {
    await adminAt(whole, y); await adminAt(viaDoor, y);
    assert.equal(viaDoor.mod.current(), whole.mod.current(), y + ': a different epoch');
    for (const id of ['imta-src', 'imta-ln-src', 'imta-gap-src']) {
      const a = whole.sources.get(id), b = viaDoor.sources.get(id);
      assert.ok(a && a.features, y + ' ' + id + ': nothing written from the whole bundle');
      if (id === 'imta-src') assert.ok(a.features.length > 0, y + ': no subdivision in force');
      assert.equal(recordOf(b), recordOf(a), `${y} ${id}: what the door drew differs from what the whole bundle drew`);
    }
    assert.equal(viaDoor.mod.coverage().units, whole.mod.coverage().units);
  }
});

function adminFirstDraw(engine) {
  let next = 0;
  const pending = new Map(), receipts = [], reads = [];
  const timers = {
    set: (fn, ms) => { const id = ++next; pending.set(id, { fn, ms }); return id; },
    clear: id => pending.delete(id),
  };
  const H = adminHarness({ ...engine, timers, drawn: (tier, when) => receipts.push([tier, when.getFullYear()]) });
  const data = { since: 1900, rings: [[[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]],
    feats: [['Early', 3, 1957, 1, 1, 1958, 1, 1, [[0]], { en: 'Early' }],
      ['Late', 3, 1958, 1, 1, 1959, 1, 1, [[0]], { en: 'Late' }]] };
  const record = { data, edges: async () => [19570101, 19580101, 19590101], warm: () => {},
    at: async t => { reads.push(t); return t < 19580101 ? [0] : t < 19590101 ? [1] : []; } };
  H.win.IntMapHistBundles = { open: async () => record };
  const flush = () => new Promise(r => realSetTimeout(r, 0));
  const fire = async ms => {
    for (const [id, item] of [...pending]) if (item.ms === ms && pending.delete(id)) item.fn();
    await flush();
  };
  return { ...H, record, reads, receipts, pending, flush, fire };
}

test('Chronos opens the supplemental source with the credit from the arriving history bundle', async () => {
  const H = adminFirstDraw();
  const credit = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> (ODbL 1.0)';
  H.record.data.gapSrcs = [credit];
  let loaded;
  const bundle = new Promise(resolve => { loaded = resolve; });
  H.win.IntMapHistBundles.open = () => bundle;
  const L = H.win.IntMapGeoEngine.layers, add = L.addSource;
  const credits = new Map();
  L.addSource = (id, spec) => { credits.set(id, spec.attribution); add(id, spec); };

  H.mod._go(1957);
  await H.flush();
  assert.ok(H.layers.has('imta-vt-line'), 'native tiles can start while the bundle is still loading');
  assert.equal(H.sources.has('imta-gap-src'), false, 'the supplemental source waits for its attribution');

  loaded(H.record);
  await H.flush();
  assert.equal(credits.get('imta-gap-src'), credit);
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1957]]);
});

test('Chronos first draw retries a timed-out epoch read on the selected date, including an empty answer', async () => {
  const H = adminFirstDraw();
  const at = H.record.at;
  let attempts = 0;
  H.record.at = t => ++attempts === 1 ? Promise.reject(Object.assign(new Error('read deadline'), { reason: 'timeout' })) : at(t);
  H.mod._go(1957);
  await H.flush();
  assert.equal(H.mod.currentFC(), null);
  assert.deepEqual(H.receipts, []);
  await H.fire(4000);
  assert.deepEqual(H.reads, [19570701]);
  assert.equal(H.sources.get('imta-src').features[0].properties.NAME, 'Early');
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1957]]);

  H.mod._go(1959);
  await H.flush();
  assert.equal(H.sources.get('imta-src').features.length, 0);
  assert.deepEqual(H.receipts.at(-1), ['subdivisions:a1', 1959]);
  const reads = H.reads.slice();
  await H.fire(4000);
  assert.deepEqual(H.reads, reads, 'a continuity retry must not reread a successfully drawn empty epoch');
  assert.deepEqual(H.receipts.at(-1), ['subdivisions:a1', 1959]);
});

test('Chronos first draw holds the collection through two rejected renderer writes and repairs partial styles', async () => {
  const H = adminFirstDraw();
  const layers = H.win.IntMapGeoEngine.layers, set = layers.setSourceData;
  let failures = 0;
  layers.setSourceData = (id, fc) => { if (id === 'imta-gap-src' && failures++ < 2) throw new Error('style is loading'); set(id, fc); };
  H.mod._go(1957);
  await H.flush();
  const fc = H.mod.currentFC();
  assert.ok(fc?.features.length);
  assert.deepEqual(H.receipts, []);
  await H.fire(160);
  assert.deepEqual(H.receipts, []);
  await H.fire(160);
  assert.equal(H.mod.currentFC(), fc);
  assert.deepEqual(H.reads, [19570701]);
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1957]]);
  assert.equal(H.layers.get('imta-lbl').layout.visibility, 'visible');

  H.layers.delete('imta-lbl');
  H.sources.delete('imta-gap-src');
  H.handlers.get('styledata').forEach(fn => fn());
  await H.fire(160);
  assert.ok(H.sources.get('imta-gap-src')?.features);
  assert.equal(H.layers.get('imta-lbl').layout.visibility, 'visible');
  assert.deepEqual(H.reads, [19570701]);
  const labelData = H.sources.get('imta-src');
  const gapData = H.sources.get('imta-gap-src');
  H.ctx.document.getElementById = id => ({ checked: id === 'cb-names', closest: () => null });
  H.mod._go(1957);
  await H.flush();
  assert.equal(H.sources.get('imta-src'), labelData, 'a successful same epoch reuses its label hand-off');
  assert.equal(H.sources.get('imta-gap-src'), gapData, 'a successful same epoch reuses its gap hand-off');
  assert.equal(H.layers.get('imta-lbl').layout.visibility, 'visible');
  assert.equal(H.layers.get('imta-gap-line').layout.visibility, 'none');
  assert.deepEqual(H.reads, [19570701]);
});

test('Chronos first-draw retries are superseded by a newer date and cancelled at Now', async () => {
  const H = adminFirstDraw();
  const at = H.record.at;
  let failed = 0;
  H.record.at = t => t < 19580101 ? (failed++, Promise.reject(Object.assign(new Error('read deadline'), { reason: 'timeout' }))) : at(t);
  H.mod._go(1957);
  await H.flush();
  const layers = H.win.IntMapGeoEngine.layers, set = layers.setSourceData;
  layers.setSourceData = (id, fc) => { if (id === 'imta-src' && fc.features.length) throw new Error('style is loading'); set(id, fc); };
  H.mod._go(1958);
  await H.flush();
  await H.fire(4000);
  assert.equal(failed, 1);
  assert.equal(H.mod.currentFC().features[0].properties.NAME, 'Late');
  assert.deepEqual(H.receipts, []);
  H.mod._clear();
  layers.setSourceData = set;
  await H.fire(160);
  assert.equal(H.mod.currentFC(), null);
  assert.equal(H.sources.get('imta-src').features.length, 0);
  assert.deepEqual(H.receipts, []);

  const { setLayout } = layers;
  layers.setLayout = (id, prop, value) => {
    setLayout(id, prop, value);
    if (id === 'imta-lbl' && value === 'visible') {
      layers.setLayout = setLayout;
      H.mod._go(1958);
    }
  };
  const first = H.record.at;
  H.record.at = t => t < 19580101 ? at(t) : first(t);
  H.mod._go(1957);
  await H.flush();
  assert.equal(H.sources.get('imta-src').features[0].properties.NAME, 'Late');
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1958]], 'a date chosen during layout writes supersedes their receipt');
});

test('Chronos first draw waits for the style and submits only the latest requested date', async () => {
  let ready = false, resume;
  let style = new Promise(r => { resume = r; });
  const H = adminFirstDraw({ canDraw: () => ready, whenCanDraw: () => style });
  H.mod._go(1957);
  await H.flush();
  assert.equal(H.mod.currentFC().features[0].properties.NAME, 'Early');
  assert.deepEqual(H.receipts, []);
  H.mod._go(1958);
  await H.flush();
  ready = true;
  resume();
  await H.flush();
  assert.equal(H.sources.get('imta-src').features[0].properties.NAME, 'Late');
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1958]]);
  assert.deepEqual(H.reads, [19570701, 19580701]);

  ready = false;
  style = new Promise(r => { resume = r; });
  H.mod._go(1957);
  await H.flush();
  assert.equal(H.sources.get('imta-src').features[0].properties.NAME, 'Late', 'old IDs still exist until the style is replaced');
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1958]]);
  ready = true;
  resume();
  await H.flush();
  assert.equal(H.sources.get('imta-src').features[0].properties.NAME, 'Early');
  assert.deepEqual(H.receipts.at(-1), ['subdivisions:a1', 1957]);
});

test('Chronos past-to-past switches retire old label tiles before new tiles paint', async () => {
  const H = adminFirstDraw();
  const src = 'imta-src', lbl = 'imta-lbl', lines = 'imta-ln-src', gap = 'imta-gap-src';
  const L = H.win.IntMapGeoEngine.layers;
  // A stale symbol bucket can still be returned after its layout is hidden, until
  // the renderer drops the old layer or replaces its tiles.
  const loadTiles = () => { H.instances.get(src).tiles = H.sources.get(src).features.map(f => f.properties.NAME); };
  const painted = () => H.layers.has(lbl) ? H.instances.get(src).tiles : [];
  const move = (year) => H.emitClock({ year, when: vm.runInContext('new Date(' + year + ',6,1)', H.ctx) });
  H.mod._go(1957);
  await H.flush();
  loadTiles();
  assert.deepEqual(Array.from(painted()), ['Early']);
  const old = H.instances.get(src), lineSource = H.instances.get(lines), gapSource = H.instances.get(gap);

  const at = H.record.at;
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  H.record.at = async t => { if (t === 19580701) await waiting; return at(t); };
  move(1958);
  assert.equal(H.layers.has(lbl), false, 'remove the obsolete layer synchronously at the clock notification');
  assert.deepEqual(painted(), []);
  assert.deepEqual(H.reads, [19570701], 'the new date has not started its debounced read');
  await H.fire(45);
  assert.equal(H.layers.has(lbl), false, 'aiming the new date cannot recreate the obsolete symbol layer');
  assert.equal(H.instances.get(src), old);
  assert.deepEqual(Array.from(old.tiles), ['Early']);

  move(1957);
  await H.fire(45);
  assert.equal(H.instances.get(src), old, 'returning within the rendered epoch restores its original source');
  assert.deepEqual(Array.from(painted()), ['Early']);
  move(1958);
  await H.fire(45);

  const removeSource = L.removeSource;
  let replaced = 0;
  L.removeSource = id => {
    if (id === src) {
      assert.equal(H.layers.has(lbl), false, 'remove the symbol layer before releasing its tile cache');
      replaced++;
    }
    removeSource(id);
    for (const notify of H.handlers.get('styledata') || []) notify();
    H.mod.refresh();
  };
  release();
  await H.flush();
  assert.equal(H.sources.get(src).features[0].properties.NAME, 'Late');
  assert.notEqual(H.instances.get(src), old);
  assert.equal(replaced, 1);
  assert.equal(H.instances.get(lines), lineSource);
  assert.equal(H.instances.get(gap), gapSource);
  assert.deepEqual(painted(), [], 'hand-off succeeded before the new tiles loaded');
  assert.deepEqual(H.receipts.at(-1), ['subdivisions:a1', 1958]);
  loadTiles();
  assert.deepEqual(Array.from(painted()), ['Late']);
  move(1958);
  assert.equal(H.layers.has(lbl), true, 'a same-epoch clock notification keeps the layer');
  await H.fire(45);
  assert.equal(replaced, 1, 'a same-epoch request reuses the source and its tiles');
  assert.deepEqual(Array.from(painted()), ['Late']);

  const retire = L.removeSource;
  L.removeSource = id => {
    if (id !== src) { retire(id); return; }
    L.removeSource = retire;
  };
  const removeLayer = L.remove;
  L.remove = id => {
    if (id !== lbl) { removeLayer(id); return; }
    L.remove = removeLayer;
  };
  move(1957);
  assert.equal(L.getLayout(lbl, 'visibility'), 'none', 'hide the layer while a failed removal is retried');
  for (const notify of H.handlers.get('styledata')) notify({ dataType: 'style' });
  assert.equal(H.layers.has(lbl), false, 'the next style event retires the old layer before the read');
  await H.fire(45);
  assert.deepEqual(painted(), [], 'a failed source retirement does not reveal the stale names');
  assert.deepEqual(H.receipts.at(-1), ['subdivisions:a1', 1958]);
  await H.fire(160);
  assert.equal(replaced, 2, 'the style retry retires the blocked source once');
  loadTiles();
  assert.deepEqual(Array.from(painted()), ['Early']);
  assert.deepEqual(H.receipts.at(-1), ['subdivisions:a1', 1957]);
});

test('Chronos first draw uses ready present-day labels and restores the historical fallback offline', async () => {
  let ready = false, resume, live = true;
  const style = new Promise(resolve => { resume = resolve; });
  const H = adminFirstDraw({ canDraw: () => ready, whenCanDraw: () => style });
  const ring = [[3, 1], [4, 1], [4, 2], [3, 2], [3, 1]];
  H.record.data.rings.push(ring);
  H.record.data.feats.push(['Continuing', 3, 1950, 1, 1, 9999, 12, 31, [[1]], { en: 'Continuing' }, 9001]);
  const at = H.record.at;
  H.record.at = async t => [...await at(t), 2];
  const engine = H.win.IntMapGeoEngine, L = engine.layers;
  engine.coords.querySourceFeatures = (source, query) => {
    if (source !== 'ofm' || !live) return [];
    if (query.sourceLayer === 'boundary') return [{ geometry: { type: 'LineString', coordinates: ring } }];
    if (query.sourceLayer === 'place') return [{ id: 13, geometry: { type: 'Point', coordinates: [3.5, 1.5] } }];
    return [];
  };
  L.add({ id: 'ofm-admin1', layout: {} });
  const filter = ['has', 'name'], nameFilters = [];
  L.getFilter = () => filter;
  L.setFilter = (id, value) => { if (id === 'ofm-admin1') nameFilters.push(value); };
  const writes = [], setData = L.setSourceData;
  L.setSourceData = (id, data) => {
    if (id === 'imta-src') writes.push(Array.from(data.features, f => f.properties.NAME));
    setData(id, data);
  };

  H.mod._go(1957);
  await H.flush();
  assert.deepEqual(writes, []);
  // The continuity inputs settle while the style is waiting. Use the shipped region rule.
  const fc = H.mod.currentFC();
  Object.assign(fc, { newer: [], tracked: [], unknown: [] });
  H.ctx.readyContinuity = await import('../js/admin-continuity.js');
  vm.runInContext('AC = readyContinuity;', H.ctx);
  ready = true;
  resume();
  await H.flush();
  assert.deepEqual(writes, [['Early']], 'the first label payload already uses the available modern supply');
  assert.deepEqual(JSON.parse(JSON.stringify(nameFilters.at(-1))), ['all', filter, ['in', ['id'], ['literal', [13]]]]);
  await H.fire(60);
  assert.deepEqual(writes, [['Early']], 'the first settled-map check does not submit an identical label update');

  live = false;
  for (const idle of H.handlers.get('idle') || []) idle();
  await H.fire(60);
  assert.deepEqual(writes, [['Early'], ['Early', 'Continuing']]);
  assert.equal(H.layers.get('ofm-admin1').layout.visibility, 'none');
});

test('Chronos first draw repairs on an independent style event after the delayed attempts expire', async () => {
  const H = adminFirstDraw();
  const L = H.win.IntMapGeoEngine.layers, set = L.setSourceData;
  const styleEvent = dataType => H.handlers.get('styledata').forEach(fn => fn({ dataType }));
  let ready = false, attempts = 0;
  L.setSourceData = (id, data) => {
    if (id === 'imta-gap-src') {
      attempts++;
      styleEvent('style');
      if (!ready) throw new Error('style is loading');
    }
    set(id, data);
  };
  H.mod._go(1957);
  await H.flush();
  await H.fire(160);
  await H.fire(160);
  await H.fire(160);
  assert.equal(attempts, 3, 'events inside a failing hand-off must not keep it trying');
  assert.deepEqual(H.receipts, []);
  ready = true;
  styleEvent('source');
  await H.fire(160);
  assert.equal(attempts, 3, 'a source notice alone does not restart the hand-off');
  styleEvent('style');
  styleEvent('style');
  await H.fire(160);
  assert.equal(attempts, 4);
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1957]]);
  assert.deepEqual(H.reads, [19570701]);
});

test('Chronos first draw keeps bundled layers working without native and continuity layers', async () => {
  const H = adminFirstDraw();
  const L = H.win.IntMapGeoEngine.layers, { add, setLayout, setSourceData } = L;
  H.layers.set('ref-admin2', { layout: { visibility: 'visible' } });
  L.add = spec => { if (/-(vt|now|vto)-line$/.test(spec.id)) throw new Error('layer unsupported'); add(spec); };
  L.setLayout = (id, prop, value) => { if (id === 'ref-admin2') throw new Error('unrelated tier failure'); setLayout(id, prop, value); };
  let loseLineSource = true;
  L.setSourceData = (id, data) => {
    setSourceData(id, data);
    if (id === 'imta-src' && loseLineSource) { loseLineSource = false; H.sources.delete('imta-ln-src'); }
  };
  H.mod._go(1957);
  await H.flush();
  assert.deepEqual(H.receipts, [], 'the adapter silently lost a required source');
  await H.fire(160);
  assert.equal(H.sources.get('imta-src').features[0].properties.NAME, 'Early');
  assert.ok(H.sources.get('imta-ln-src')?.features);
  assert.equal(H.layers.get('imta-line').layout.visibility, 'visible');
  assert.equal(H.layers.get('imta-lbl').layout.visibility, 'visible');
  assert.deepEqual(H.receipts, [['subdivisions:a1', 1957]]);
});

/* ═══ ⑧ the rule, as a fact about the tree ══════════════════════════════════════════════════════ */
test('hist-bundles-off-main ⑧: no page file injects a ring-pooled record; each is opened through the door', async () => {
  /* (mobile-performance) js/boot-stage.js's PLAN names files to say WHEN their reader may read them on a
     phone; it never reads one (its header: 「NOT A LOADER」). So it is the one page file allowed to
     spell a ring-pooled record — once, as a row's `path`, and only when the reader the row
     names (`who`) opens that file through the door. Anything else it says about the file still fails. */
  const { BootStage } = await import('../js/boot-stage.js');
  /* the pools are DISCOVERED: data/border-coast.js marks every ring-pooled record and names the global
     its file assigns; the file is found by its first bytes */
  const pools = Object.values(bundle('border-coast.js').sets).map((s) => s.global);
  const head = (f) => { const fd = openSync(join(ROOT, 'data', f), 'r'); const b = Buffer.alloc(64); readSync(fd, b, 0, 64, 0); closeSync(fd); return b.toString('utf8'); };
  const files = new Map();
  for (const f of readdirSync(join(ROOT, 'data')).filter((x) => x.endsWith('.js'))) {
    const m = /^window\.(__[A-Z0-9_]+)\s*=/.exec(head(f));
    if (m && pools.includes(m[1])) files.set(m[1], 'data/' + f);
  }
  assert.ok(files.size >= 8, 'only ' + files.size + ' ring-pooled records found — the discovery is not seeing them');
  const js = readdirSync(join(ROOT, 'js')).filter((f) => f.endsWith('.js') && f !== 'hist-bundles.js')
    .map((f) => ({ f, s: codeOnly(rd('js/' + f)) }));
  for (const [global, file] of files) {
    const users = js.filter(({ s }) => s.includes("'" + file + "'"));
    assert.ok(users.length, file + ' is not read by any page file');
    for (const { f, s } of users) {
      if (f === 'boot-stage.js') {
        const row = BootStage.plan().find((r) => r.path === file);
        assert.ok(row, 'js/boot-stage.js spells ' + file + ' outside a PLAN row');
        assert.equal(s.split("'" + file + "'").length, 2, 'js/boot-stage.js spells ' + file + ' more than once');
        const at = s.indexOf("'" + file + "'");
        assert.match(s.slice(Math.max(0, at - 40), at), /path:\s*$/, 'js/boot-stage.js names ' + file + ' other than as a row path');
        const opensIt = (r) => { const c = codeOnly(rd(r)); const i = c.indexOf("'" + file + "'"); return i >= 0 && /file:\s*$/.test(c.slice(Math.max(0, i - 40), i)); };
        const readers = row.who.match(/js\/[\w-]+\.js/g) || [];
        assert.ok(readers.some(opensIt), 'the row for ' + file + ' names ' + (readers.join(', ') || 'no reader') + ', none of which opens it through the door');
        continue;
      }
      for (let at = s.indexOf("'" + file + "'"); at >= 0; at = s.indexOf("'" + file + "'", at + 1)) {
        const near = s.slice(Math.max(0, at - 160), at);
        assert.ok(!/createElement\(\s*['"]script['"]\s*\)/.test(near), `js/${f} injects ${file} as a <script> — the main thread evaluates it`);
        assert.match(near, /file:\s*$/, `js/${f} names ${file} other than as the file of an open`);
      }
      assert.ok(!new RegExp('window\\.' + global + '\\s*=').test(s), `js/${f} publishes ${global} on window`);
    }
  }
  /* and the three readers open through the door */
  for (const f of ['time-borders.js', 'time-admin1.js', 'war-layer.js']) assert.match(rd('js/' + f), /IntMapHistBundles\.open\(|HB\(\)\.open\(/, 'js/' + f);
});
