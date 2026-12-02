#!/usr/bin/env node
/* ══ THE PRECISION OF THE HISTORICAL LINES THE MAP ALREADY DRAWS — MEASURED, RECORD BY RECORD ══════════
   (hist-line-precision) An instrument, not a gate. It answers one question for every outline bundle the
   border/admin layers stroke (discovered from data/border-coast.js, the one ledger of what is stroked —
   never a hand list): of the line drawn at a date, how far is it from where the boundary really ran, and
   how much of that error did IntMap add itself.

   The errors it separates, because each has a different cure:
   1. GENERATION LOSS — what the build threw away (Douglas–Peucker tolerance + coordinate rounding), read
      from the bundle's own `precision` / `tolerance` / `decimals` as the cut's bound.
   2. RECORD COARSENESS — the record's own drawing against a finer statement of the same ground: THE SEAM.
      On the eve of the day a finer record takes over, the coarser records and the finer one describe the same
      world; the distance between their lines is the coarser record's positional error (`seam`, below).
   3. WHAT A READER SEES — that error in screen pixels at the zooms people use (z4 / z6 / z8).

   Only the stretches that DIFFERED from today are this instrument's subject: a drawn stretch within
   PRESENT_EPS_KM (js/admin-present.js — the continuity rule's own band) of today's line is the continuity
   work's (redrawn with today's line where the record states no change), and is counted apart.

   Usage:
     node scripts/hist-line-precision.mjs                    # seam, sweep and rank over the default years
     node scripts/hist-line-precision.mjs --years 1500,1900   # chosen years
     node scripts/hist-line-precision.mjs --json out.json     # also write the rows
   It writes nothing into the repository. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { closedRing } from './build-border-coast.mjs';
import { PRESENT_EPS_KM } from '../js/admin-present.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KM = 111.32, RAD = Math.PI / 180;
/* Two records' lines further apart than this are taken to describe different boundaries, not the same one
   drawn twice. Observed: Cliopatria's 75th-percentile error against the precise records is 10–18 km
   (scripts/build-hist-courses.mjs --measure, 2026-10-05); 25 km keeps its own errors in the sample while
   two neighbouring boundaries of a European state system (typically 50 km and more apart) are not paired.
   Expires when a record coarser than Cliopatria is measured. */
const MATCH_KM = 25;
const STEP_KM = 1;            /* walk drawn edges at this step — the step scripts/build-border-coast.mjs samples */
/* A sample closer than one cell of the coarsest grid a record is rounded to (10^-3 degree) lies ON the finer
   record's line: the bundle was cut along it (scripts/build-hist-clio.mjs), so it is the finer record's
   drawing, not this record's — counted apart, never as a zero error. */
const ON_LINE_KM = 1e-3 * KM;
/* The map's metres per pixel at zoom z, at latitude φ (512-px tiles, MapLibre). */
const mPerPx = (z, lat) => 40075016.7 * Math.cos(lat * RAD) / (512 * 2 ** z);

const evalBundle = (rel, g) => { const w = {}; new Function('window', readFileSync(join(ROOT, rel), 'utf8'))(w); return w[g]; };
const ymd = (y, m, d) => y * 10000 + m * 100 + d;
const runsOf = (mark, V) => (mark === 0 || mark == null ? [] : mark === 1 || !Array.isArray(mark) ? [[0, V.length - 1]] : mark);
const kmBetween = (a, b) => { const kx = KM * Math.cos((a[1] + b[1]) * 0.5 * RAD); return Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * KM); };

/* point-to-segment distance in km (local equirectangular) */
function segKm(p, a, b) {
  const kx = KM * Math.cos(p[1] * RAD);
  const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * KM, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * KM;
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/* a 0.25° grid of segments, asked "the nearest segment within r km" */
export function segIndex(segs) {
  const C = 0.25, g = new Map();
  const key = (i, j) => i * 100000 + j;
  segs.forEach(([a, b], k) => {
    const i0 = Math.floor(Math.min(a[0], b[0]) / C), i1 = Math.floor(Math.max(a[0], b[0]) / C);
    const j0 = Math.floor(Math.min(a[1], b[1]) / C), j1 = Math.floor(Math.max(a[1], b[1]) / C);
    if ((i1 - i0) * (j1 - j0) > 4000) return;   /* an antimeridian-spanning edge: not a place */
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const K = key(i, j); let l = g.get(K); if (!l) g.set(K, l = []); l.push(k); }
  });
  return {
    nearest(p, r) {
      const rd = r / KM, rx = rd / Math.max(0.05, Math.cos(p[1] * RAD));
      const i0 = Math.floor((p[0] - rx) / C), i1 = Math.floor((p[0] + rx) / C), j0 = Math.floor((p[1] - rd) / C), j1 = Math.floor((p[1] + rd) / C);
      let best = Infinity; const seen = new Set();
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = g.get(key(i, j)); if (!l) continue;
        for (const k of l) { if (seen.has(k)) continue; seen.add(k); const d = segKm(p, segs[k][0], segs[k][1]); if (d < best) best = d; } }
      return best;
    },
  };
}

const q = (xs, f) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(f * xs.length))] : NaN);
const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');

/* every set the stroke ledger marks, with its bundle */
function records() {
  const marks = evalBundle('data/border-coast.js', '__IMBCOAST');
  const out = [];
  for (const [key, s] of Object.entries(marks.sets)) {
    if (!existsSync(join(ROOT, s.file))) continue;
    const b = evalBundle(s.file, s.global);
    if (!b || !Array.isArray(b.rings) || !(Array.isArray(b.feats) || Array.isArray(b.snaps))) continue;
    const P = b.precision || {};
    const tol = Number(P.targetTolerance ?? b.tolerance ?? NaN), dec = Number(P.decimals ?? b.decimals ?? NaN);
    out.push({ key, file: s.file, global: s.global, b, draw: s.draw, tol, dec });
  }
  return out;
}

/* the polygons a record draws at day t. A ring-pooled row bundle answers by its rows' dates inside the band its
   own head states (`window`); a sheet bundle (`snaps`) answers with the latest sheet at or before the year, as the
   era layer's `nearest` does for the years between two sheets. */
function polysAt(R, t) {
  const b = R.b, y = Math.floor(t / 10000), out = [];
  if (Array.isArray(b.window) && !(b.window[0] <= y && y <= b.window[1])) return out;
  if (Array.isArray(b.snaps)) {
    let s = null; for (const x of b.snaps) if (x.y <= y && (!s || x.y > s.y)) s = x;
    if (!s) return out;
    for (const f of s.feats || []) for (const p of f[2] || []) out.push(p);
    for (const ps of s.blank || []) for (const p of ps) out.push(p);   /* `blank` is a list of unnamed rows' polygon lists */
    return out;
  }
  for (const f of b.feats || []) {
    if (!(ymd(f[2], f[3], f[4]) <= t && t < ymd(f[5], f[6], f[7]))) continue;
    for (const p of f[8] || []) out.push(p);
  }
  return out;
}

/* the drawn edges of a record at day t: unique rings, the runs the ledger strokes */
function drawnAt(R, t) {
  const seen = new Set(), segs = [];
  for (const p of polysAt(R, t)) for (const ri of p) {
    if (seen.has(ri) || !R.b.rings[ri]) continue; seen.add(ri);
    const V = closedRing(R.b.rings[ri]); if (V.length < 2) continue;
    for (const [a, z] of runsOf(R.draw[ri], V)) for (let j = a; j < z; j++) segs.push([V[j], V[j + 1]]);
  }
  return { segs };
}

/* points every STEP_KM along a set of edges, each carrying the length it stands for */
function samples(segs) {
  const out = [];
  for (const [a, b] of segs) {
    const L = kmBetween(a, b); if (!(L > 0) || L > 3000) continue;
    const n = Math.max(1, Math.ceil(L / STEP_KM));
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; out.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], w: L / n }); }
  }
  return out;
}

/* today's lines: CShapes on its last day (national), Natural Earth admin-1 today (first level) */
function presentLines(recs) {
  const cs = recs.find((r) => r.global === '__CSHAPES');
  const nat = cs ? drawnAt(cs, ymd(2019, 12, 30)).segs : [];
  const adm = [];
  const p = join(ROOT, 'data', 'admin1-world.json.gz');
  if (existsSync(p)) {
    const gj = JSON.parse(gunzipSync(readFileSync(p)));
    for (const ft of gj.features || []) { const g = ft.geometry; if (!g) continue;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      for (const poly of polys) for (const r of poly) for (let i = 0; i + 1 < r.length; i++) adm.push([r[i], r[i + 1]]); }
  }
  return { national: segIndex(nat), admin: segIndex(adm.concat(nat)) };
}

/* the national bundles: a bundle whose rows are polities (admin bundles state `levels`) */
const isNational = (R) => !Array.isArray(R.b.levels);

/* ══ THE SEAM: one reality, two records ═════════════════════════════════════════════════════════════════
   A finer record that takes over on a day (its own `window` start, or its first row) and the coarser records
   that drew the day before describe — almost everywhere — the same boundaries: the world did not change
   overnight. So the distance from each coarser record's drawn line, on the eve, to the finer record's line on the
   day, is that record's positional error against a finer statement of the same ground. Boundaries that did change
   that night are a few kilometres among hundreds of thousands, and further than MATCH_KM from any finer line they
   are not sampled at all. The finer records are the ones that state their precision as a build target
   (`precision.targetTolerance` — CShapes and OpenHistoricalMap); a sheet bundle has no takeover. */
function takeovers(recs) {
  const out = [];
  for (const F of recs) {
    if (!isNational(F) || !Number.isFinite(F.b.precision && F.b.precision.targetTolerance) || !Array.isArray(F.b.feats)) continue;
    const w = Array.isArray(F.b.window) ? F.b.window[0] : Math.min(...F.b.feats.map((f) => f[2]));
    out.push({ finer: F, day: ymd(w, 1, 1), eve: ymd(w - 1, 12, 31) });
  }
  return out;
}

export function seam(recs) {
  const rows = [];
  for (const { finer, day, eve } of takeovers(recs)) {
    const ref = segIndex(drawnAt(finer, day).segs);
    for (const R of recs) {
      if (R === finer || !isNational(R)) continue;
      const S = samples(drawnAt(R, eve).segs); if (!S.length) continue;
      const d = []; let km = 0, on = 0;
      for (const s of S) { km += s.w; const x = ref.nearest(s.p, MATCH_KM); if (x > MATCH_KM) continue; if (x <= ON_LINE_KM) { on += s.w; continue; } d.push(x); }
      d.sort((a, b) => a - b);
      rows.push({ record: R.key, finer: finer.key, eve: Math.floor(eve / 10000), drawnKm: km, matchedKm: d.length * STEP_KM, onLineKm: on,
        med: q(d, 0.5), p75: q(d, 0.75), p90: q(d, 0.9), under1: d.filter((x) => x < 1).length / (d.length || 1) });
    }
  }
  return rows;
}

function measureYear(recs, present, y) {
  const t = ymd(y, 7, 1), rows = [];
  for (const R of recs) {
    const { segs } = drawnAt(R, t);
    if (!segs.length) continue;
    const S = samples(segs); if (!S.length) continue;
    const P = isNational(R) ? present.national : present.admin;
    let drawnKm = 0, todayKm = 0;
    for (const s of S) { drawnKm += s.w; if (P.nearest(s.p, PRESENT_EPS_KM) <= PRESENT_EPS_KM) todayKm += s.w; }
    rows.push({ year: y, key: R.key, file: R.file, tol: R.tol, dec: R.dec,
      genBoundKm: Number.isFinite(R.tol) ? R.tol * KM + (Number.isFinite(R.dec) ? 0.5 * 10 ** -R.dec * KM * Math.SQRT2 : 0) : NaN,
      lat: S[Math.floor(S.length / 2)].p[1], drawnKm, todayKm, diffKm: drawnKm - todayKm });
  }
  return rows;
}

const DEFAULT_YEARS = [-1000, -500, 0, 300, 600, 900, 1100, 1300, 1500, 1600, 1688, 1700, 1750, 1800, 1850, 1885, 1900, 1914, 1925, 1938, 1950, 1975, 2000];

async function main() {
  const arg = process.argv.slice(2), opt = (n) => { const i = arg.indexOf(n); return i >= 0 ? arg[i + 1] : null; };
  const years = opt('--years') ? opt('--years').split(',').map(Number) : DEFAULT_YEARS;
  const recs = records(), present = presentLines(recs);

  console.log('── 1. THE SEAM — each record on the eve against the finer record that takes over (km) ──');
  console.log('record           finer  eve    drawn km  matched km  on-line km   median   p75    p90   <1 km');
  const S = seam(recs);
  for (const r of S) console.log(r.record.padEnd(16) + ' ' + r.finer.padEnd(6) + String(r.eve).padStart(5) + String(Math.round(r.drawnKm)).padStart(11)
    + String(Math.round(r.matchedKm)).padStart(12) + String(Math.round(r.onLineKm)).padStart(12) + fmt(r.med).padStart(9) + fmt(r.p75).padStart(7) + fmt(r.p90).padStart(7)
    + (Math.round(r.under1 * 100) + '%').padStart(7));
  /* a record's error is its worst seam median over the takeovers it meets with a real sample (> 1,000 km) */
  const errOf = new Map(); for (const r of S) if (Number.isFinite(r.med) && r.matchedKm > 1000) errOf.set(r.record, Math.max(errOf.get(r.record) || 0, r.med));

  console.log('\n── 2. THE SWEEP — drawn line by record and year; "differed" = not within PRESENT_EPS_KM of today ──');
  console.log('year  record            tol°    dec  gen≤km   drawn km   today km  differed km   err km  px z4/z6/z8');
  const all = [], score = new Map();
  for (const y of years) for (const r of measureYear(recs, present, y)) {
    const err = errOf.has(r.key) ? errOf.get(r.key) : r.genBoundKm;
    r.errKm = err; all.push(r);
    score.set(r.key, (score.get(r.key) || 0) + r.diffKm * (Number.isFinite(err) ? err : 0));
    console.log(String(r.year).padStart(5) + '  ' + r.key.padEnd(16) + fmt(r.tol, 4).padStart(7) + String(Number.isFinite(r.dec) ? r.dec : '—').padStart(5)
      + fmt(r.genBoundKm).padStart(8) + String(Math.round(r.drawnKm)).padStart(11) + String(Math.round(r.todayKm)).padStart(11)
      + String(Math.round(r.diffKm)).padStart(13) + fmt(err).padStart(9)
      + '  ' + [4, 6, 8].map((z) => fmt(err * 1000 / mPerPx(z, Math.min(70, Math.abs(r.lat))), 1)).join('/'));
  }
  console.log('\n── 3. THE RANK — Σ over the swept years of differed km × err km (each swept year weighs the same) ──');
  for (const [k, v] of [...score].sort((a, b) => b[1] - a[1])) console.log(k.padEnd(16) + String(Math.round(v / 1e3)).padStart(10) + ' k(km·km)');
  if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ seam: S, sweep: all }, null, 1));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(e); process.exit(1); });
