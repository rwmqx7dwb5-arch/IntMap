#!/usr/bin/env node
/* ============================================================================
 *  hist-border-continuity.mjs — how much of a past date's border that lies where today's does is
 *  still drawn with the coarse record line
 * ----------------------------------------------------------------------------
 *  利用者の決定（2026-12-02）:「今と同じ所は、過去の日付でも今と同じ線・同じ精度で描く。」
 *  js/time-borders.js hands such stretches to today's line with js/border-same-place.js. This file runs the
 *  same function in node over the WHOLE WORLD at a sweep of dates across every era the records cover (`sweep()`:
 *  every ten years of each dated record's own window, and every sheet of the snapshot record), against today's
 *  national lines from Natural Earth 1:10m (data/ne-countries/ — the same reference edition
 *  scripts/build-border-continuity.mjs reads), and reports, per date:
 *    sameKm    — record line within the positional error of today's line (the stretch that LIES where
 *                today's line does, before any rule about runs or dated changes)
 *    handedKm  — of that, what is drawn with today's line
 *    coarseKm  — of that, what the record still draws (not handed over)
 *  The gate fails when coarseKm GROWS, at any date of a compared record, against the last recorded measurement
 *  (tests/hist-border-continuity-baseline.json). It never fails for a decrease; `--update` records the lower
 *  number. There is no fixed ceiling: the direction is the claim (下がるほど良い).
 *
 *    node scripts/hist-border-continuity.mjs --check     the gate (npm run check:histbordercontinuity)
 *    node scripts/hist-border-continuity.mjs --report    every date, with the share handed over
 *    node scripts/hist-border-continuity.mjs --update    re-record the measurement
 *    node scripts/hist-border-continuity.mjs --errors    the distance distribution SAME_PLACE_RECORDS is read off
 *    node scripts/hist-border-continuity.mjs --year 1900 --in 5,45,11,48.5   one ad-hoc case
 * ==========================================================================*/
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { samePlace, statedOtherwise, SAME_PLACE_RECORDS } from '../js/border-same-place.js';
import { countryCourses } from '../js/hist-country-courses.js';
import { decodeNECountries } from '../js/ne-countries.js';
import { IntMapBorderCoast } from '../js/border-coast.js';
import { segmentEvidence, PRESENT_EPS_KM } from '../js/admin-present.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'tests', 'hist-border-continuity-baseline.json');

const BUNDLES = {
  cs: { file: 'data/cshapes.js', set: 'cs' },
  hb: { file: 'data/hist-borders.js', set: 'hb' },
  eras: { file: 'data/hist-eras.js', set: 'histeras' },
};
/* the record name js/time-borders.js puts on each line (`_rec`) */
const REC = { cs: 'cshapes', hb: 'ohm', eras: 'sheet' };
const _cache = new Map();
function bundle(file) {
  if (_cache.has(file)) return _cache.get(file);
  const s = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const d = JSON.parse(s.slice(s.indexOf('=') + 1).trim().replace(/;\s*$/, ''));
  _cache.set(file, d); return d;
}
const ymd = (r, i) => r[i] * 10000 + r[i + 1] * 100 + r[i + 2];
function marks(set) { return bundle('data/border-coast.js').sets[set]?.draw || null; }

/* The dates are not chosen: they are read off the records. A year, a place and what history says about it are asked
   by tests/hist-border-continuity-checks.test.mjs (.agents/rules/historical-verification.md §2-1); the gate measures
   everywhere at once, so no year or country is tuned for. ⚠ STEP_YEARS is a sampling density, not a claim: every
   tenth year of a record dated to the day (measured 2026-12-02: 72 dates, about 1 min 40 s on four threads). */
const STEP_YEARS = 10;
const WORLD = [-180, -90, 180, 90];
export function sweep() {
  const out = [];
  const cs = bundle(BUNDLES.cs.file), hb = bundle(BUNDLES.hb.file), eras = bundle(BUNDLES.eras.file);
  const csFirst = Math.min(...cs.feats.map((f) => f[2])), csLast = Math.max(...cs.feats.map((f) => f[5]));
  const [hbFirst, hbLast] = hb.window;
  for (let y = hbFirst; y <= hbLast; y += STEP_YEARS) out.push(y);
  for (let y = csFirst; y <= csLast; y += STEP_YEARS) out.push(y);
  if (!out.includes(csLast)) out.push(csLast);
  for (const sn of eras.snaps) if (sn.y < hbFirst) out.push(sn.y);
  return [...new Set(out)].sort((p, q) => p - q).map((y) => ({ id: String(y), date: y * 10000 + 615, box: WORLD }));
}

/* the record and its rows in force at `t`, as polygon features and border-line features — the band the map uses */
export function recordAt(t) {
  const y = Math.floor(t / 10000);
  const hb = bundle(BUNDLES.hb.file);
  let key, d, rows;
  if (y > hb.window[1]) { key = 'cs'; d = bundle(BUNDLES.cs.file); rows = d.feats.map((f, i) => [f, i]).filter(([f]) => ymd(f, 2) <= t && t <= ymd(f, 5)); }
  else if (y >= hb.window[0]) { key = 'hb'; d = hb; rows = d.feats.map((f, i) => [f, i]).filter(([f]) => ymd(f, 2) <= t && t < ymd(f, 5)); }
  else {
    key = 'eras'; d = bundle(BUNDLES.eras.file);
    const snaps = d.snaps.filter((s) => s.y <= y); const sn = snaps.length ? snaps[snaps.length - 1] : d.snaps[0];
    rows = sn.feats.map((f, i) => [[f[0], null, 0, 0, 0, 0, 0, 0, f[2]], i]);
  }
  const mk = marks(BUNDLES[key].set);
  const polys = [], lines = [];
  for (const [f] of rows) {
    const P = f[8].map((p) => p.map((ri) => d.rings[ri]));
    const geometry = P.length === 1 ? { type: 'Polygon', coordinates: P[0] } : { type: 'MultiPolygon', coordinates: P };
    polys.push({ type: 'Feature', geometry, properties: { _gw: f[1] }, ids: f[8] });
    const L = [];
    for (const p of f[8]) for (const ri of p) for (const l of IntMapBorderCoast.ringLines(d.rings[ri], mk ? mk[ri] : 1)) L.push(l);
    if (L.length) lines.push({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: L }, properties: { _gw: f[1], _rec: REC[key] } });
  }
  return { key, d, polys, lines };
}

let _ne = null;
/* today's national borders: the edges Natural Earth's countries share (both sides land of two different units),
   chained end to end so a run is measured along the border */
export function todayLines() {
  if (_ne) return _ne;
  const doc = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/ne-countries/ne_10m_admin_0_countries.json.gz'))));
  const fc = decodeNECountries(doc);
  const seen = new Map();
  const key = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])) ? a.join() + '|' + b.join() : b.join() + '|' + a.join();
  for (const f of fc.features) {
    const g = f.geometry; const P = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    const id = f.properties.ADM0_A3;
    for (const p of P) for (const r of p) for (let i = 1; i < r.length; i++) {
      const k = key(r[i - 1], r[i]); const s = seen.get(k);
      if (!s) seen.set(k, { a: r[i - 1], b: r[i], ids: new Set([id]) }); else s.ids.add(id);
    }
  }
  const segs = [];
  for (const s of seen.values()) if (s.ids.size >= 2) segs.push([s.a, s.b]);
  const adj = new Map(); const k1 = (p) => p.join();
  segs.forEach((s, i) => { for (const p of s) { const k = k1(p); let a = adj.get(k); if (!a) adj.set(k, a = []); a.push(i); } });
  const used = new Uint8Array(segs.length), out = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue; used[i] = 1;
    const line = [segs[i][0], segs[i][1]];
    for (const dir of [1, 0]) {
      for (;;) {
        const end = dir ? line[line.length - 1] : line[0];
        const all = adj.get(k1(end)) || [], nb = all.filter((j) => !used[j]);
        if (all.length !== 2 || nb.length !== 1) break;
        const j = nb[0]; used[j] = 1;
        const nxt = k1(segs[j][0]) === k1(end) ? segs[j][1] : segs[j][0];
        if (dir) line.push(nxt); else line.unshift(nxt);
      }
    }
    out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: line }, properties: {} });
  }
  return (_ne = out);
}

/* whole runs of segments with both ends in the box */
function clipBox(features, b) {
  const out = [];
  for (const f of features) {
    const L = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const runs = [];
    for (const l of L) {
      let run = null;
      for (const p of l) {
        const ok = p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
        if (ok) (run ||= []).push(p); else { if (run && run.length > 1) runs.push(run); run = null; }
      }
      if (run && run.length > 1) runs.push(run);
    }
    if (runs.length) out.push({ ...f, geometry: { type: 'MultiLineString', coordinates: runs } });
  }
  return out;
}

let _ledger;
function ledger() { if (_ledger === undefined) _ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cshapes-continuity.json'), 'utf8')); return _ledger; }

/* what the runtime treats as stated otherwise — the same predicate js/time-borders.js builds (`_sameExcluded`):
   js/border-same-place.js `statedOtherwise` over the CShapes evidence and the dated local courses, and a local
   course whose two sides the evidence names (js/hist-country-courses.js `mask`) */
export function excludedAt(rec, t, eps) {
  const L = ledger(), C = countryCourses(L.localCourses || []);
  const at = rec.key === 'cs' ? segmentEvidence(rec.polys, L, t, (f) => f.ids) : null;
  const stated = statedOtherwise(at, C, t, eps);
  return (x, y) => !!C.mask(x, y, at?.(x, y)?.sides, t) || stated(x, y);
}

export function measureCase(c) {
  const rec = recordAt(c.date);
  const once = IntMapBorderCoast.strokedOnce({ type: 'FeatureCollection', features: rec.lines }, rec.key === 'cs' ? ledger().nodes : null);
  const era = clipBox(once.features, c.box), modern = clipBox(todayLines(), c.box);
  const eps = PRESENT_EPS_KM;
  const r = samePlace(era, modern, { epsKm: eps, excluded: excludedAt(rec, c.date, eps), eligible: (f) => SAME_PLACE_RECORDS.has(f.properties?._rec) });
  /* `compared`: whether the record's lines are compared at all — a record that cannot state its position has
     nothing "still coarse" to answer for; its near-today length is reported only */
  return { id: c.id, record: rec.key, compared: SAME_PLACE_RECORDS.has(REC[rec.key]), sameKm: Math.round(r.candidateKm),
    handedKm: Math.round(r.matchedKm), coarseKm: Math.max(0, Math.round(r.candidateKm - r.matchedKm)), eraKm: Math.round(r.eraKm), result: r };
}

/* --errors: for the dates of the sweep, the distance from each 1 km sample of the record's border lines to today's
   nearest line, for the samples within 20 km — SAME_PLACE_RECORDS is read off whether this has a peak near zero */
function errors() {
  const segs = []; for (const f of todayLines()) { const l = f.geometry.coordinates; for (let i = 1; i < l.length; i++) segs.push([l[i - 1], l[i]]); }
  const cell = new Map();
  segs.forEach((s, i) => { for (const p of s) { const k = Math.floor(p[0] * 4) + ':' + Math.floor(p[1] * 4); let a = cell.get(k); if (!a) cell.set(k, a = []); a.push(i); } });
  const byRec = new Map();
  for (const c of sweep()) {
    const rec = recordAt(c.date);
    const hist = byRec.get(rec.key) || new Array(21).fill(0); byRec.set(rec.key, hist);
    const once = IntMapBorderCoast.strokedOnce({ type: 'FeatureCollection', features: rec.lines }, rec.key === 'cs' ? ledger().nodes : null);
    for (const f of once.features) {
      const L = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const l of L) for (let i = 1; i < l.length; i++) {
        const a = l[i - 1], b = l[i], kx0 = 111.32 * Math.cos(a[1] * Math.PI / 180);
        const n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * kx0, (b[1] - a[1]) * 110.574)));
        for (let k = 0; k < n; k++) {
          const x = a[0] + (b[0] - a[0]) * (k + 0.5) / n, y = a[1] + (b[1] - a[1]) * (k + 0.5) / n, kx = 111.32 * Math.cos(y * Math.PI / 180);
          let best = Infinity;
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of cell.get((Math.floor(x * 4) + dx) + ':' + (Math.floor(y * 4) + dy)) || []) {
            const [p, q] = segs[j]; const ax = (p[0] - x) * kx, ay = (p[1] - y) * 110.574, vx = (q[0] - p[0]) * kx, vy = (q[1] - p[1]) * 110.574, nn = vx * vx + vy * vy;
            const t = nn ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / nn)) : 0; best = Math.min(best, Math.hypot(ax + t * vx, ay + t * vy));
          }
          if (best <= 20) hist[Math.floor(best)]++;
        }
      }
    }
  }
  for (const [key, hist] of byRec) {
    const tot = hist.reduce((s, v) => s + v, 0); let cum = 0;
    console.log(key, 'samples within 20 km of today\'s line:', tot);
    console.log('  km  ' + hist.map((v, i) => { cum += v; return i + ':' + (100 * cum / tot).toFixed(0) + '%'; }).join(' '));
  }
}

/* the sweep, split over worker threads (each loads the bundles once and measures its share of the dates) */
async function measureAll() {
  const dates = sweep(), n = Math.max(1, Math.min(4, (os.availableParallelism?.() || os.cpus().length) - 1, dates.length));
  const shares = Array.from({ length: n }, (_, k) => dates.filter((_, i) => i % n === k));
  const parts = await Promise.all(shares.map((share) => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { share } });
    w.once('message', resolve); w.once('error', reject);
    w.once('exit', (code) => { if (code) reject(new Error('worker exited ' + code)); });
  })));
  const byId = new Map(parts.flat().map((m) => [m.id, m]));
  return dates.map((d) => byId.get(d.id));
}
if (!isMainThread && workerData?.share) {
  parentPort.postMessage(workerData.share.map(measureCase).map(({ result, ...m }) => m));
}

function args() {
  const a = process.argv.slice(2), o = { mode: a.find((x) => x.startsWith('--') && !['--year', '--in'].includes(x)) || '--report' };
  const yi = a.indexOf('--year'), bi = a.indexOf('--in');
  if (yi >= 0) o.year = +a[yi + 1];
  if (bi >= 0) o.box = a[bi + 1].split(',').map(Number);
  return o;
}

if (isMainThread && process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const o = args();
  if (o.year) {
    const { result, ...m } = measureCase({ id: 'adhoc', date: o.year * 10000 + 615, box: o.box || WORLD });
    console.log(JSON.stringify(m));
  } else if (o.mode === '--errors') errors();
  else {
    const got = await measureAll();
    const prev = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : null;
    const sum = (k, r) => got.filter((m) => m.record === r).reduce((t, m) => t + m[k], 0);
    for (const r of ['cs', 'hb', 'eras']) {
      const of = got.filter((m) => m.record === r);
      console.log('total ' + r.padEnd(5) + ' over ' + of.length + ' dates: near today\'s line ' + sum('sameKm', r) + ' km · handed ' + sum('handedKm', r)
        + ' km · ' + (of[0]?.compared ? 'still coarse ' + sum('coarseKm', r) + ' km' : 'not compared (the record does not state position to the tolerance)'));
    }
    for (const m of got) console.log(m.id.padEnd(8), m.record.padEnd(5), 'near', String(m.sameKm).padStart(7), 'km · handed to today\'s line', String(m.handedKm).padStart(7), 'km · still coarse', String(m.coarseKm).padStart(7), 'km');
    if (o.mode === '--update') {
      fs.writeFileSync(BASELINE, JSON.stringify({ about: 'scripts/hist-border-continuity.mjs — per swept date, over the whole world: km of record line within the tolerance of today\'s line (sameKm), handed to today\'s line (handedKm), still drawn coarse (coarseKm). Lower coarseKm is better; the gate fails only if a compared date grows.', cases: Object.fromEntries(got.map((m) => [m.id, m])) }, null, 1) + '\n');
      console.log('recorded', path.relative(ROOT, BASELINE));
    } else if (o.mode === '--check') {
      let bad = 0;
      for (const m of got.filter((x) => x.compared)) {
        const p = prev?.cases?.[m.id];
        if (!p) { console.error('✗ ' + m.id + ': no recorded measurement — run --update'); bad++; continue; }
        if (m.coarseKm > p.coarseKm) { console.error('✗ ' + m.id + ': ' + m.coarseKm + ' km of today\'s border drawn coarse, was ' + p.coarseKm); bad++; }
        else if (m.coarseKm < p.coarseKm) console.log('  ' + m.id + ': ' + p.coarseKm + ' → ' + m.coarseKm + ' km (lower — record it with --update)');
      }
      if (bad) process.exit(1);
      console.log('✓ hist-border-continuity: no swept date draws more of today\'s border coarse than recorded');
    }
  }
}
