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
     node scripts/hist-line-precision.mjs --border-admin [--sheet-route fallback|raw]
   It writes nothing into the repository. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { closedRing } from './build-border-coast.mjs';
import { IntMapBorderCoast } from '../js/border-coast.js';
import { PRESENT_EPS_KM } from '../js/admin-present.js';
import { pickSheet, pieceIn, sheetReach } from '../js/hist-sheet-pick.js';
import { clockFloor } from './histclio/coast-snap.mjs';
import { archivalFrontiers, archivalStroke, archivalTerritories } from '../js/hist-archival-territory.js';
import * as frontierPolicy from '../js/hist-admin-frontiers.js';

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
const archives = archivalTerritories(file => {
  const path = join(ROOT, file);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { source: { title: file, url: file }, epochs: [] };
});
async function drawnArchives(year) {
  const day = ymd(year, 7, 1);
  const files = await Promise.all(archives.at(day).map(async ({read, subdivisionSet}) =>
    (await read).filter(row => row.from <= day && day < row.to).map(row => ({ ...row, subdivisionSet }))));
  return files.flat();
}
const FILL_ONLY = '__HISTCOASTSNAP';
const runsOf = (mark, V) => (mark === 0 || mark == null ? [] : mark === 1 || !Array.isArray(mark) ? [[0, V.length - 1]] : mark);
const kmBetween = (a, b) => { const kx = KM * Math.cos((a[1] + b[1]) * 0.5 * RAD); return Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * KM); };

/* point-to-segment distance in km (local equirectangular) */
function segKm(p, a, b, extent) {
  const kx = KM * Math.cos(p[1] * RAD);
  const ax = (a[0] - p[0]) * kx, ay = (a[1] - p[1]) * KM, bx = (b[0] - p[0]) * kx, by = (b[1] - p[1]) * KM;
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const projection = L ? -(ax * dx + ay * dy) / L : 0;
  const t = Math.max(0, Math.min(1, projection));
  const distance = Math.hypot(ax + t * dx, ay + t * dy);
  return extent ? { distance, beyond: (extent.first && projection < 0) || (extent.last && projection > 1) } : distance;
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
      let best = Infinity, nearestRuns; const seen = new Set();
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = g.get(key(i, j)); if (!l) continue;
        for (const k of l) {
          if (seen.has(k)) continue;
          seen.add(k);
          const [a, b, extent] = segs[k];
          if (!extent) { const distance = segKm(p, a, b); if (distance < best) best = distance; continue; }
          nearestRuns ??= new Map();
          const candidate = segKm(p, a, b, extent);
          if (!Number.isFinite(candidate.distance)) continue;
          const earlier = nearestRuns.get(extent.line);
          if (!earlier || candidate.distance < earlier.distance || (candidate.distance === earlier.distance && !candidate.beyond)) {
            nearestRuns.set(extent.line, candidate);
          }
        }
      }
      if (nearestRuns) for (const { distance, beyond } of nearestRuns.values()) {
        if (!beyond) best = Math.min(best, distance);
      }
      return best;
    },
  };
}

const q = (xs, f) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(f * xs.length))] : NaN);
const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');

function datedRange(b) {
  return b.window || [Math.min(...b.feats.map(f => f[2])), Math.max(...b.feats.map(f => f[5]))];
}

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
  const last = Math.max(...takeovers(out).map((x) => Math.floor(x.day / 10000)));
  const cs = out.find(R => R.global === '__CSHAPES');
  const ceiling = cs ? datedRange(cs.b)[1] : undefined;
  for (const R of out) if (Array.isArray(R.b.snaps) && Number.isFinite(last)) {
    R.sheetEnd = last;
    R.sheetCeiling = ceiling;
  }
  return out;
}

/* The source-level sweep and takeover comparisons use each earlier edition. The seam
   gate follows the page's closest-sheet rule, either in the composition or as an
   emergency full-sheet fallback. A fallback can still be drawn after CShapes begins. */
function sheetAt(R, y, route = 'raw') {
  if (route !== 'raw') return y <= (R.sheetCeiling ?? Infinity) ? pickSheet(y, R.b.snaps, R.sheetEnd ?? Infinity) : null;
  if (R.sheetEnd != null && y >= R.sheetEnd) return null;
  let latest = null;
  for (const sheet of R.b.snaps) if (sheet.y <= y && (!latest || sheet.y > latest.y)) latest = sheet;
  return latest;
}

/* The polygons a record draws at day t, from either a selected sheet or its dated rows. */
function polysAt(R, t, sheet, replaced) {
  const b = R.b, y = Math.floor(t / 10000), out = [];
  if (R.global === FILL_ONLY) return out; // time-borders._linesFor skips coast-snap fills.
  if (Array.isArray(b.snaps)) {
    if (!inWindow(b, t)) return out;
    const s = sheet === undefined ? sheetAt(R, y) : sheet;
    if (!s) return out;
    for (const f of s.feats || []) if (pieceIn(f[1]?.on, t)) for (const p of f[2] || []) out.push(p);
    for (const [i, ps] of (s.blank || []).entries()) if (pieceIn(s.blankWhen?.[i], t)) for (const p of ps) out.push(p);
    return out;
  }
  for (const f of datedRows(b, t)) {
    if (!replaced?.has(f[1])) for (const p of f[8] || []) out.push(p);
  }
  return out;
}

function inWindow(b, t) {
  const y = Math.floor(t / 10000);
  return !Array.isArray(b.window) || (b.window[0] <= y && y <= b.window[1]);
}

function* datedRows(b, t, endInclusive = false) {
  if (!inWindow(b, t)) return;
  for (const f of b.feats || []) {
    const end = ymd(f[5], f[6], f[7]);
    if (ymd(f[2], f[3], f[4]) <= t && (endInclusive ? t <= end : t < end)) yield f;
  }
}

/* Unique rings, with the same marked runs used for the layer's overview strokes. */
function* markedRuns(R, polygons) {
  const seen = new Set();
  for (const p of polygons) for (const ri of p) {
    if (seen.has(ri) || !R.b.rings[ri]) continue; seen.add(ri);
    const V = closedRing(R.b.rings[ri]); if (V.length < 2) continue;
    for (const [a, z] of runsOf(R.draw[ri], V)) yield [V, a, z, ri];
  }
}

function drawnAt(R, t, sheet, reviewRings, replaced) {
  const lines = [], reviewLines = [];
  for (const [V, a, z, ri] of markedRuns(R, polysAt(R, t, sheet, replaced))) {
    const target = reviewRings?.has(ri) ? reviewLines : lines;
    target.push(V.slice(a, z + 1));
  }
  return { segs: strokeSegments(lines), reviewSegs: strokeSegments(reviewLines) };
}

function strokeSegments(lines) {
  if (!lines.length) return [];
  const feature = { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: lines }, properties: {} };
  const once = IntMapBorderCoast.strokedOnce({ type: 'FeatureCollection', features: [feature] });
  return [...featureSegments(once.features)];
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

/* ══ THE GATE — every line already drawn is held to the standard a new line is held to. TARGET: 0 km ══════════════
   `.agents/rules/historical-verification.md` §0: precision is not compromised — nothing simplified away except for the
   small-scale view, and positions no coarser than what is known. That rule was applied to what was ADDED; the lines
   already on the map were never measured against it. This measures them, record by record, as two defects:
     generation — a drawn ring whose cut (declared tolerance + the rounding its own coordinates show) is coarser than
                  the detail tier a new line gets (STANDARD_DEG: scripts/build-border-detail.mjs TOL 0.0005° at five
                  decimals) and whose row has no detail tier (data/border-detail) to reach its source precision when
                  zoomed in. Cured by shipping the source precision (or a detail tier).
     source     — a drawn ring of a record whose own positions measure kilometres off (js/hist-courses.js
                  RECORD_PRECISION, from the seam above), less the stretches a reviewed course redraws on the real river
                  or wall. Drawing it dashed tells the reader; it does not cure it. Cured by a finer, historically
                  faithful record or a course.
   The ledger (tests/hist-line-precision-ledger.json) holds what is left, per record and defect. It moves ONE WAY: a
   build that adds a defective km fails; `--update` (npm run regen) lowers it as work lands. The target written in the
   ledger is 0 — the work list it prints, largest km × years shown first, is what to fix next. */
const STANDARD_DEG = 0.0005 + 0.5 * 1e-5 * Math.SQRT2;
const LEDGER = join(ROOT, 'tests', 'hist-line-precision-ledger.json');
const decimalsOf = (ring) => { let m = 0; for (const p of ring) for (const v of p) { const s = String(v), i = s.indexOf('.'); if (i >= 0 && s.length - i - 1 > m) m = s.length - i - 1; } return m; };
const ringKm = (V, a, z) => { let L = 0; for (let j = a; j < z; j++) L += kmBetween(V[j], V[j + 1]); return L; };

function detailRows() {
  /* the rows that reach their source precision through data/border-detail, by global */
  const dir = join(ROOT, 'data', 'border-detail'), idx = join(dir, 'index.json');
  if (!existsSync(idx)) throw new Error('data/border-detail is not placed — node scripts/data-assets.mjs pull');
  const I = JSON.parse(readFileSync(idx, 'utf8')), out = new Map();
  for (const [g, rows] of Object.entries(I.sets || {})) out.set(g, new Set(Object.keys(rows).map(Number)));
  for (const [g, f] of Object.entries(I.external || {})) { const E = JSON.parse(readFileSync(join(dir, f), 'utf8')); out.set(g, new Set(Object.keys((E.sets || {})[g] || {}).map(Number))); }
  return out;
}

/* Sum the peak visible rough length of each residual edition. Alternate dated
   pieces can share an outline but never occupy the map at the same time. */
export function measureResidualInk(b, ink, [csMin, lastYear], firstYear) {
  const total = { generationKm: 0, sourceKm: 0, km: 0, kmYears: 0 };
  for (const sheet of b.snaps) {
    const [from, through] = sheetReach(sheet.y, b.snaps, csMin, Math.min(firstYear, sheet.y), lastYear);
    if (through < from) continue;
    const first = ymd(from, 1, 1), end = ymd(through + 1, 1, 1);
    const cuts = [first, ...(sheet.cuts || []).filter(t => first < t && t < end), end];
    const peak = { generationKm: 0, sourceKm: 0, km: 0 };
    for (let i = 0; i < cuts.length - 1; i++) {
      const rings = new Set(polysAt({ b }, cuts[i], sheet).flat());
      const seen = { generationKm: 0, sourceKm: 0, km: 0 };
      for (const ri of rings) {
        const line = ink[ri];
        if (!line) continue;
        seen.generationKm += line.generationKm;
        seen.sourceKm += line.sourceKm;
        seen.km += line.km;
      }
      peak.generationKm = Math.max(peak.generationKm, seen.generationKm);
      peak.sourceKm = Math.max(peak.sourceKm, seen.sourceKm);
      peak.km = Math.max(peak.km, seen.km);
      total.kmYears += seen.km * (dayNumber(cuts[i + 1]) - dayNumber(cuts[i])) / 365.2425;
    }
    total.generationKm += peak.generationKm;
    total.sourceKm += peak.sourceKm;
    total.km += peak.km;
  }
  return total;
}

function dayNumber(stamp) {
  const year = Math.floor(stamp / 10000);
  const md = stamp - year * 10000;
  const date = new Date(0);
  date.setUTCFullYear(year, Math.floor(md / 100) - 1, md % 100);
  return date.getTime() / 86400000;
}

export async function defects() {
  const { RECORD_PRECISION } = await import('../js/hist-courses.js');
  const marks = evalBundle('data/border-coast.js', '__IMBCOAST'), detail = detailRows();
  const C = existsSync(join(ROOT, 'data', 'hist-courses.js')) ? evalBundle('data/hist-courses.js', '__IMBCOURSE') : { sets: {} };
  const out = {};
  for (const [key, set] of Object.entries(marks.sets)) {
    if (!existsSync(join(ROOT, set.file))) continue;
    if (set.global === FILL_ONLY) { out[key] = { file: set.file, generationKm: 0, sourceKm: 0, km: 0, kmYears: 0 }; continue; }
    const b = evalBundle(set.file, set.global);
    if (!b || !Array.isArray(b.rings)) continue;
    const P = b.precision || {}, tol = Number(P.targetTolerance ?? b.tolerance ?? 0) || 0;
    const residualInk = set.global === '__HISTERASREST' ? [] : null;
    const approximate = RECORD_PRECISION[set.global] && RECORD_PRECISION[set.global].grade === 'approximate';
    const subs = Object.values(C.sets || {}).find((x) => x.global === set.global && x.rings === b.rings.length);
    /* rows → the years each ring is shown and whether a detail tier covers it */
    const years = new Float64Array(b.rings.length), covered = new Uint8Array(b.rings.length), D = detail.get(set.global);
    const lo = Array.isArray(b.window) ? b.window[0] : -Infinity, hi = Array.isArray(b.window) ? b.window[1] + 1 : Infinity;
    const take = (polys, span, detailed) => { for (const p of polys || []) for (const ri of p) { if (ri == null || !b.rings[ri]) continue; years[ri] += span; if (detailed) covered[ri] = 1; } };
    if (Array.isArray(b.snaps)) {
      const ys = b.snaps.map((x) => x.y).sort((x, y) => x - y);
      b.snaps.forEach((sn) => { const nx = ys.find((y) => y > sn.y); const span = Math.max(1, Math.min(nx ?? sn.y + 1, hi) - Math.max(sn.y, lo));
        for (const f of sn.feats || []) take(f[2], span, false); for (const ps of sn.blank || []) take(ps, span, false); });
    } else (b.feats || []).forEach((f, i) => { const span = Math.max(0, Math.min(f[5] + (f[6] - 1) / 12, hi) - Math.max(f[2] + (f[3] - 1) / 12, lo)); take(f[8], span, D && D.has(i)); });
    let row = { generationKm: 0, sourceKm: 0, km: 0, kmYears: 0 };
    for (let ri = 0; ri < b.rings.length; ri++) {
      if (!years[ri]) continue;
      const V = closedRing(b.rings[ri]); let km = 0;
      for (const [a, z] of runsOf(set.draw[ri], V)) km += ringKm(V, a, z);
      if (!(km > 0)) continue;
      let sourceKm = 0;
      if (approximate) {
        let cured = 0; for (const x of (subs && subs.sub[ri]) || []) cured += ringKm(V, x[0], x[1] + 1 > V.length - 1 ? V.length - 1 : x[1] + 1);
        sourceKm = Math.max(0, km - cured);
      }
      // These rings copy the publisher's vertices verbatim. Their grid cannot be a loss introduced by the build.
      const rounding = P.sourceCoordinates && tol === 0 ? 0 : 0.5 * 10 ** -decimalsOf(b.rings[ri]) * Math.SQRT2;
      const bound = tol + rounding;
      const gen = bound > STANDARD_DEG && !covered[ri];
      if (residualInk) {
        residualInk[ri] = { generationKm: gen ? km : 0, sourceKm, km: gen || approximate ? km : 0 };
      } else {
        if (gen) row.generationKm += km;
        row.sourceKm += sourceKm;
        /* a ring short on both counts is one defective line, once */
        if (gen || approximate) { row.km += km; row.kmYears += km * years[ri]; }
      }
    }
    if (residualInk) {
      const cs = evalBundle('data/cshapes.js', '__CSHAPES');
      row = measureResidualInk(b, residualInk, datedRange(cs), clockFloor());
    }
    out[key] = { file: set.file, generationKm: Math.round(row.generationKm), sourceKm: Math.round(row.sourceKm),
      km: Math.round(row.km), kmYears: Math.round(row.kmYears / 1e3) };
  }
  return out;
}

/* the dates the border/subdivision seam is held on: two in OpenHistoricalMap's band, three in CShapes' (the interwar
   eastern Poland of the report among them) — about a minute together */
const SEAM_YEARS = [1750, 1850, 1900, 1925, 1936];
async function gate(update, check) {
  const now = await defects();
  await frontierPolicy.loadSharedFrontierGeometry();
  { const recs = records(), present = presentLines(recs);
    for (const y of SEAM_YEARS) for (const r of borderAdminSeam(recs, present, y, { sharedFrontiers: frontierPolicy, archival: await drawnArchives(y) })) if (now[r.key]) now[r.key].doubledKm = (now[r.key].doubledKm || 0) + r.doubledKm;
    for (const r of Object.values(now)) r.doubledKm = Math.round(r.doubledKm || 0); }
  const led = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : { records: {} };
  const bad = [];
  for (const [k, r] of Object.entries(now)) {
    const was = led.records[k];
    for (const f of ['generationKm', 'sourceKm', 'doubledKm']) if (check && r[f] > (was?.[f] ?? 0)) bad.push(`${k} ${f}: ${r[f]} km > ledger ${was?.[f] ?? 0} km — a line drawn below the standard was added`);
  }
  const list = Object.entries(now).filter(([, r]) => r.generationKm + r.sourceKm > 0).sort((a, b) => b[1].kmYears - a[1].kmYears);
  const total = list.reduce((n, [, r]) => n + r.km, 0);
  console.log(`hist-line-precision: ${total} km of drawn historical line below the standard — target 0 km. Work list (km × years shown):`);
  for (const [k, r] of list) console.log(`  ${k.padEnd(16)} generation ${String(r.generationKm).padStart(9)} km  source ${String(r.sourceKm).padStart(9)} km  ${String(r.kmYears).padStart(9)} k(km·yr)  ${r.file}`);
  const seamList = Object.entries(now).filter(([, r]) => r.doubledKm > 0).sort((a, b) => b[1].doubledKm - a[1].doubledKm);
  console.log(`border and subdivisions drawn as two lines for one boundary (${SEAM_YEARS.join(', ')}): ${seamList.reduce((n, [, r]) => n + r.doubledKm, 0)} km — target 0`);
  for (const [k, r] of seamList) console.log(`  ${k.padEnd(16)} doubled ${String(r.doubledKm).padStart(9)} km`);
  if (bad.length) { for (const b of bad) console.error('✖ ' + b); process.exitCode = 1; return; }
  if (update) {
    /* only ever lower: a record's figure is the smaller of the ledger's and today's */
    const records = {};
    for (const [k, r] of Object.entries(now)) { const was = led.records[k]; records[k] = was ? { generationKm: Math.min(was.generationKm, r.generationKm), sourceKm: Math.min(was.sourceKm, r.sourceKm), doubledKm: Math.min(was.doubledKm ?? r.doubledKm, r.doubledKm) } : { generationKm: r.generationKm, sourceKm: r.sourceKm, doubledKm: r.doubledKm }; }
    writeFileSync(LEDGER, JSON.stringify({ about: 'Drawn historical line (km) below the precision standard, and national line drawn beside a subdivision line for the same boundary (doubledKm), per stroked record. Residual sheets sum each edition’s peak simultaneous length — written by node scripts/hist-line-precision.mjs --update, held by --check (npm run check:histlineprecision). Moves only down. Target: 0.', target: 0, records }, null, 1) + '\n');
    return;
  }
}

function strokeFeature(R, polygons, properties) {
  const coordinates = Array.from(markedRuns(R, polygons), ([points, a, z]) => points.slice(a, z + 1));
  return { type: 'Feature', geometry: { type: 'MultiLineString', coordinates }, properties };
}

/* The same active owner IDs and marked overview lines supplied by the national layer.
   CShapes alone reads its stated end date inclusively in the renderer. */
const NATIONAL_FRONTIER_RECORDS = {
  __CSHAPES: { record: 'cshapes', identity: '_gw' },
  __HISTB: { record: 'ohm', identity: '_qid' },
};

function nationalFrontierEvidence(recs, day) {
  const polities = new Set(), strokes = [];
  for (const R of recs) {
    const basis = NATIONAL_FRONTIER_RECORDS[R.global];
    if (!basis) continue;
    for (const row of datedRows(R.b, day, basis.record === 'cshapes')) {
      const owner = row[1];
      if (!owner) continue;
      polities.add(owner);
      const feature = strokeFeature(R, row[8] || [], { _rec: basis.record, [basis.identity]: owner });
      if (feature.geometry.coordinates.length) strokes.push(feature);
    }
  }
  return { polities, strokes };
}

function frontierRings(R, day, owners) {
  const rings = new Set();
  for (const row of datedRows(R.b, day)) if (owners.has(row[1])) {
    for (const polygon of row[8] || []) for (const ri of polygon) rings.add(ri);
  }
  return rings;
}

function adminFrontierInk(R, day, policy, evidence) {
  const bySource = new Map();
  for (const row of datedRows(R.b, day)) {
    const source = typeof row[10] === 'string' ? row[10] : undefined;
    if (!bySource.has(source)) bySource.set(source, []);
    for (const polygon of row[8] || []) bySource.get(source).push(polygon);
  }
  const features = Array.from(bySource, ([source, polygons]) => strokeFeature(R, polygons,
    { _frontierSet: R.key, _frontierSource: source }));
  return policy.withoutSharedFrontierInk(features, day, evidence);
}

function* featureSegments(features, limitToExtent = false) {
  for (const { geometry } of features) {
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    for (const line of lines) {
      const first = line[0], last = line.at(-1);
      const open = limitToExtent && first && (first[0] !== last[0] || first[1] !== last[1]);
      for (let j = 1; j < line.length; j++) {
        yield open ? [line[j - 1], line[j], { line, first: j === 1, last: j === line.length - 1 }] : [line[j - 1], line[j]];
      }
    }
  }
}

/* ══ THE BORDER AND THE SUBDIVISIONS ON ONE DATE — ONE BOUNDARY, ONE LINE ═════════════════════════════════════════
   「国境に面した区分の辺は、国境と同じ線でなければおかしい」 A national border is also the outer edge of every first-level
   subdivision that touches it, but the two are drawn from different records (CShapes / OpenHistoricalMap / Cliopatria against
   OpenHistoricalMap subdivisions, the surveys, the reconstructions, the Natural Earth fill), each with its own digitising.
   Where both draw the same boundary the reader sees two lines a few kilometres apart (measured 2026-12-03 on interwar Poland's
   eastern border: CShapes 5.6 km from the OHM voivodeships at the median). For each date: the national line, sampled every
   STEP_KM where it differs from today (today's stretches are the continuity work's), against the first-level subdivision lines
   drawn that day. ON_LINE_KM or less — one line. Up to MATCH_KM — two lines for one boundary (`doubledKm`). Beyond — no
   subdivision draws that boundary (not a mismatch). */
export function borderAdminSeam(recs, present, y, { sheetRoute = 'normal', sharedFrontiers, archival = [] } = {}) {
  if (!['normal', 'fallback', 'raw'].includes(sheetRoute)) throw new Error('Unknown sheet route: ' + sheetRoute);
  const t = ymd(y, 7, 1);
  const evidence = sheetRoute === 'normal' && sharedFrontiers?.isSharedFrontierDay(t) ? nationalFrontierEvidence(recs, t) : null;
  const owners = evidence && sharedFrontiers.sharedFrontierComparisonOwners(t, evidence);
  const adm = [], reviewedAdmin = [], nat = [], archiveAdmin = new Map();
  const archiveSets = new Set(archival.map(epoch => epoch.subdivisionSet));
  for (const R of recs) {
    const lv = R.b.levels;
    if (Array.isArray(lv)) {
      if (lv.some((l) => l <= 4)) {
        if (archiveSets.has(R.key)) {
          archiveAdmin.set(R.key, drawnAt(R, t).segs);
        } else if (evidence) {
          const ink = adminFrontierInk(R, t, sharedFrontiers, evidence);
          for (const g of featureSegments(ink)) adm.push(g);
          if (owners.size) {
            const { ordinary, verifiedExterior } = sharedFrontiers.partitionSharedFrontierComparisonInk(ink, t, evidence);
            for (const g of featureSegments(ordinary)) reviewedAdmin.push(g);
            /* A surviving exterior fragment does not double national ink past
               its ends. Interior vertices still belong to its drawn extent. */
            for (const g of featureSegments(verifiedExterior, true)) reviewedAdmin.push(g);
          }
        } else for (const g of drawnAt(R, t).segs) adm.push(g);
      }
      continue;
    }
    /* compositeAt draws the residual sheet beside the dated sources. collectionAt
       reaches the full sheet by itself when the ordinary supplies cannot answer. */
    const fullSheet = R.global === '__HISTERAS';
    if ((sheetRoute === 'normal' && fullSheet) || (sheetRoute === 'fallback' && !fullSheet)) continue;
    const sheet = Array.isArray(R.b.snaps) ? sheetAt(R, y, sheetRoute) : undefined;
    const reviewRings = owners?.size && NATIONAL_FRONTIER_RECORDS[R.global] ? frontierRings(R, t, owners) : null;
    const ownerKey = R.global === '__CSHAPES' ? 'gw' : R.global === '__HISTBLATE' ? 'qid' : null;
    const replaced = ownerKey && new Map(archival.filter(epoch => epoch[ownerKey] != null).map(epoch => [epoch[ownerKey],epoch]));
    let { segs, reviewSegs } = drawnAt(R, t, sheet, reviewRings, replaced);
    const frontiers = [];
    if (replaced?.size) {
      for (const row of datedRows(R.b, t, ownerKey === 'gw')) {
        const epoch = replaced.get(row[1]);
        if (!epoch) continue;
        frontiers.push({
          legacy: [strokeFeature(R, row[8] || [], {})],
          stroke: archivalStroke({ properties: { _gw: epoch.gw } }, epoch),
          subdivisionSet: epoch.subdivisionSet,
        });
        replaced.delete(row[1]);
      }
      const ordinary = { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: segs } };
      segs = [...featureSegments(archivalFrontiers([ordinary], frontiers))];
    }
    nat.push({ R, sheetYear: sheet?.y, segs, reviewSegs, frontiers });
  }
  if (!adm.length && !archiveAdmin.size) return [];
  const A = segIndex(adm), exterior = owners?.size ? segIndex(reviewedAdmin) : null, rows = [];
  const archiveIndex = new Map([...archiveAdmin].map(([set, lines]) => [set, segIndex(lines)]));
  for (const { R, sheetYear, segs, reviewSegs, frontiers } of nat) {
    if (!segs.length && !reviewSegs.length && !frontiers.length) continue;
    let km = 0, today = 0, one = 0, doubled = 0; const d = [];
    /* Reviews distinguish their known exterior from nearby interior edges of the same source.
       The narrower comparison applies only to a reviewed national party's stroke. */
    // When the archive names the enclosing polity and supplies both records,
    // the exterior belongs to that pair. A frontier between two other
    // polities does not become its twin by running within MATCH_KM.
    const pairs = [[segs, A], [reviewSegs, exterior], ...frontiers.map(({stroke, subdivisionSet}) =>
      [[...featureSegments([stroke])], archiveIndex.get(subdivisionSet) || A])];
    for (const [lines, subdivisions] of pairs) for (const s of samples(lines)) {
      km += s.w;
      if (present.national.nearest(s.p, PRESENT_EPS_KM) <= PRESENT_EPS_KM) { today += s.w; continue; }
      const x = subdivisions.nearest(s.p, MATCH_KM);
      if (x <= ON_LINE_KM) one += s.w; else if (x <= MATCH_KM) { doubled += s.w; d.push(x); }
    }
    d.sort((a, b) => a - b);
    rows.push({ year: y, key: R.key, sheetYear, drawnKm: km, todayKm: today, oneKm: one, doubledKm: doubled, med: q(d, 0.5), p90: q(d, 0.9), max: d.length ? d[d.length - 1] : NaN });
  }
  return rows;
}

const DEFAULT_YEARS = [-1000, -500, 0, 300, 600, 900, 1100, 1300, 1500, 1600, 1688, 1700, 1750, 1800, 1850, 1885, 1900, 1914, 1925, 1938, 1950, 1975, 2000];

async function main() {
  const arg = process.argv.slice(2), opt = (n) => { const i = arg.indexOf(n); return i >= 0 ? arg[i + 1] : null; };
  const years = opt('--years') ? opt('--years').split(',').map(Number) : DEFAULT_YEARS;
  if (arg.includes('--check') || arg.includes('--update')) return gate(arg.includes('--update'), arg.includes('--check'));
  if (arg.includes('--border-admin')) {
    const recs = records(), present = presentLines(recs);
    const sheetRoute = opt('--sheet-route') ?? 'normal';
    if (sheetRoute === 'normal') await frontierPolicy.loadSharedFrontierGeometry();
    console.log('Sheet route: ' + { normal: 'normal composition (nearest residual sheet)', fallback: 'full-sheet fallback (nearest edition)', raw: 'raw sources (last edition at or before year)' }[sheetRoute]);
    console.log('year  record            sheet  drawn km  today km   one line km   doubled km   gap med/p90/max km');
    for (const y of years) for (const r of borderAdminSeam(recs, present, y, { sheetRoute, sharedFrontiers: frontierPolicy, archival: sheetRoute === 'normal' ? await drawnArchives(y) : [] })) console.log(String(r.year).padStart(5) + '  ' + r.key.padEnd(16)
      + String(r.sheetYear ?? '—').padStart(6)
      + String(Math.round(r.drawnKm)).padStart(9) + String(Math.round(r.todayKm)).padStart(10) + String(Math.round(r.oneKm)).padStart(14) + String(Math.round(r.doubledKm)).padStart(13)
      + '   ' + fmt(r.med) + '/' + fmt(r.p90) + '/' + fmt(r.max));
    return;
  }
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
