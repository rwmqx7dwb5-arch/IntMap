#!/usr/bin/env node
/* ============================================================================
 *  hist-continuity.mjs — does a past date draw today's subdivisions where nothing changed, and only there?
 *  (hist-admin-continuity · npm run check:histcontinuity)
 * ----------------------------------------------------------------------------
 *  利用者の決定（2026-12-02）: 今と同じ所は、過去の日付でも今と同じ線・同じ精度で描く。今と違う描き方を
 *  するのは変更の証拠がある所だけ。規則 (C): 「変更の記録が無い」を連続の根拠にしてよいのは、変更を追跡して
 *  いる資料がその土地を対象にしている期間の中だけ（data/hist-admin-continuity.json）。
 *
 *  The page decides with js/admin-continuity.js; this evaluates the SAME functions over the shipped records (the
 *  bundles js/time-admin1.js reads, discovered as scripts/hist-fidelity.mjs discovers them), the tracking ledger, and
 *  the present-day first-level outlines worldwide (data/admin1-world.json.gz — in the browser today's line is
 *  OpenFreeMap's; here it is the same boundaries from the outline set the ledger is keyed to).
 *
 *  THE GATE (--check). No year and no place is chosen: the dates are swept from the records' own reach (`sweepDates` —
 *  one per century from the first tier's earliest start to 1800, every 20 years since, and the latest start a record
 *  states), and every edge of today's first-level outlines worldwide is judged on each. On every date:
 *    1. lostToday = 0 — no km of today's line goes undrawn beside ground a source tracks as unchanged;
 *    2. doubled = 0   — no km of the record's own stroke is drawn beside such ground;
 *    3. every unit treated as changed because today's unit began later rests on a start its record STATES;
 *    4. TARGETS, NOT OBSERVATIONS (利用者の指示 2026-12-02): lostUnknown — today's line on ground no source covers,
 *       the work list toward 0 — may not grow, and kept may not shrink, against data/hist-continuity.json;
 *    5. the tracking ledger is what its inputs derive (scripts/build-hist-admin-continuity.mjs --check).
 *  The per-date km must equal what the shipped records measure (re-record with --update).
 *  ⚠ The second tier has no worldwide outline set in the repository, so it is not swept — the page applies the same
 *  functions to it, with no tracking source but the records.
 *
 *  Run:
 *    node scripts/hist-continuity.mjs --check | --update
 *    node scripts/hist-continuity.mjs --date YYYY-MM-DD [--in w,s,e,n]   which units differ from Now there, and why
 * ========================================================================== */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { bundles, datesOf, firstLevelBundles } from './hist-fidelity.mjs';
import { DERIVED_FROM_THE_REPOSITORY } from './lib/upstream-cadence.mjs';
import { HIST_ADMIN_GAPS } from '../js/border-coast.js';
import { rowIsToday } from '../js/admin-present.js';
import { evidenceOf, rowEnd, statedEdge, makeContinuity, nearLines, trackedGround, CONTINUITY_TOL_KM } from '../js/admin-continuity.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ⚠ (upstream-liveness) 出自は値である。読むのは js/data-governance.js の read() と npm run check:datagov。 */
export const GOVERNANCE = {
  'data/hist-continuity.json': {
    /* the continuity ledger of npm run check:histcontinuity, measured over the hist-* bundles and data/admin1-world.json.gz here */
    ...DERIVED_FROM_THE_REPOSITORY,
    extent: 'every first-level edge of today’s outlines worldwide, judged at one date per century from the first record and every 20 years from 1800 to the latest stated start',
    resolution: 'the edges of data/admin1-world.json.gz (Natural Earth admin-1)',
    period: { start: 'the first tier’s earliest century', note: 'one date per century to 1800, every 20 years since, and the latest stated start' },
    schema: '{ note, measured, tolKm, dates: [{ t (YYYYMMDD), today, kept, lostUnknown, lostChanged, era (km), unknownBy: {ISO3: km} }] }',
    completeness: 'every swept date; the first tier only (no worldwide outline set exists for the second)',
    accuracy: 'today’s line is stood in for by Natural Earth admin-1 at 0.01°; the browser uses OpenStreetMap’s',
    method: 'per swept date, km of today’s lines drawn as today’s line, not drawn because no source covers the ground (by present-day country), not drawn because a record says it changed, and the record’s own stroke; the defect quantities (today’s line lost, or the record’s copy drawn, beside ground a source tracks as unchanged) must be 0',
    builtBy: 'scripts/hist-continuity.mjs',
  },
};

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const ymdOf = (s) => { const [y, m, d] = String(s).split('-').map(Number); return y * 10000 + m * 100 + d; };

/** the units of every tier that say something about date `t` (YYYYMMDD), each with its evidence and record */
export function evidenceAt(bs, t) {
  const out = [];
  for (const { file, b } of bs) {
    const record = HIST_ADMIN_GAPS.find((g) => g.file === file) || null;
    b.feats.forEach((f, i) => {
      const dates = datesOf(b, f, i);
      const kind = evidenceOf(f, dates, t, rowIsToday(f, record));
      if (kind) out.push({ file, i, f, b, kind, dates, record });
    });
  }
  return out;
}
const boxOf = (u) => {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const poly of u.f[8]) for (const ri of poly) for (const p of u.b.rings[ri] || []) { if (p[0] < w) w = p[0]; if (p[0] > e) e = p[0]; if (p[1] < s) s = p[1]; if (p[1] > n) n = p[1]; }
  return [w, s, e, n];
};
const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
/** why a unit is changed ground — a NEWER unit only on a start its record states; an ENDED one is the record drawing
    a boundary at the date that it does not say is still today's (its own end, stated or derived, is when it stops) */
export function stated(u) {
  if (u.kind === 'newer') return statedEdge(u.dates && u.dates.start) ? 'start ' + u.dates.start.raw : null;
  if (u.kind === 'ended') return 'drawn by ' + u.file + ' until ' + rowEnd(u.f) + (u.dates && u.dates.end ? (u.dates.end.derived ? ' (derived: ' + u.dates.end.basis + ')' : ' (stated ' + u.dates.end.raw + ')') : '');
  return 'today';
}
const name = (u) => (u.f[9] && u.f[9].en) || (typeof u.f[0] === 'string' ? u.f[0] : '?');
const feature = (u) => ({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: u.f[8].map((p) => p.map((ri) => u.b.rings[ri])) },
  properties: { _open: u.kind === 'today' ? 1 : 0 } });
/** the first tier — the tier js/time-admin1.js draws at every zoom, with the records spliced into it */
const firstTier = (bs) => firstLevelBundles(bs);
let _ledger = null;
export const ledger = () => _ledger || (_ledger = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'hist-admin-continuity.json'), 'utf8')));
let _ne = null;
const outlines = () => _ne || (_ne = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'admin1-world.json.gz')))));
/** js/admin-continuity.js's verdict at YYYYMMDD t over the first tier */
export function continuityAt(bs, t) {
  const ev = evidenceAt(firstTier(bs), t), g = trackedGround(ledger(), outlines(), t);
  return { ev, g, r: makeContinuity({ inForce: ev.filter((u) => u.kind !== 'newer').map(feature),
    newer: ev.filter((u) => u.kind === 'newer').map(feature).concat(g.newer), tracked: g.tracked }) };
}

/* ══ TODAY'S LINES, WORLDWIDE — each edge once. A coast is an outline edge with sea on one side; it is counted in
   `today` but cannot be «lost beside tracked ground» unless the land beside it is tracked, which is then right. */
let _today = null;
const kmOf = (a, b) => Math.hypot((b[0] - a[0]) * 111.32 * Math.cos((a[1] + b[1]) * Math.PI / 360), (b[1] - a[1]) * 110.574);
export function todaySegments() {
  if (_today) return _today;
  const seen = new Set(), out = [];
  for (const f of outlines().f) {
    const P = f.g.type === 'Polygon' ? [f.g.coordinates] : f.g.coordinates;
    for (const p of P) for (const r of p) for (let j = 1; j < r.length; j++) {
      const a = r[j - 1], b = r[j], k = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? a + ';' + b : b + ';' + a;
      if (seen.has(k)) continue; seen.add(k);
      out.push([a, b, kmOf(a, b), f.i]);
    }
  }
  return (_today = out);
}

/** the sweep's dates, from the records' own reach and nothing else: one per century from the first tier's earliest start,
    every 20 years from 1800, and the year of the latest start any first-tier record states (the most recent change the
    records know of — so the sweep and its ledger move when the records do, never with the calendar) */
export function sweepDates(bs) {
  const rows = firstTier(bs).flatMap(({ b }) => b.feats);
  const lo = Math.max(1, Math.min(...rows.map((f) => f[2])));
  const hi = Math.max(...rows.map((f) => f[2]).filter((y) => y < 9999));
  const out = [];
  for (let y = Math.ceil(lo / 100) * 100; y < 1800; y += 100) out.push(y);
  for (let y = 1800; y < hi; y += 20) out.push(y);
  out.push(hi);
  return [...new Set(out)].sort((a, b) => a - b).map((y) => y * 10000 + 615);
}

/**
 * measureAt(bs, t) — over the first tier at YYYYMMDD t, worldwide, in km of today's lines (each edge once):
 *   today       all of them
 *   kept        drawn as today's line at t (a side on «T», or a boundary in force runs along it)
 *   lostToday   NOT drawn although a side is on «T» — the defect; must be 0
 *   lostUnknown not drawn: no source covers either side at t (the work list — by country, the ten largest)
 *   lostChanged not drawn: a record says the ground changed
 *   era         the record's own stroke drawn (units that ended since t, where today's line does not run along them)
 *   doubled     of that stroke, the part with «T» on one side — the record's copy of a boundary that has not moved; must be 0
 */
export function measureAt(bs, t) {
  const { ev, r } = continuityAt(bs, t), keep = r.keepModern();
  const m = { t, today: 0, kept: 0, lostToday: 0, lostUnknown: 0, lostChanged: 0, era: 0, doubled: 0, unknownBy: {}, at: [] };
  const keptLines = [];
  for (const [a, b, km, iso] of todaySegments()) {
    m.today += km;
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    if (keep(x, y, null, a, b)) { m.kept += km; keptLines.push([a, b]); continue; }
    if (r.sideToday(a, b)) { m.lostToday += km; if (m.at.length < 8) m.at.push([+x.toFixed(3), +y.toFixed(3)]); }
    else if (r.changedAt(x, y)) m.lostChanged += km;
    else { m.lostUnknown += km; m.unknownBy[iso] = (m.unknownBy[iso] || 0) + km; }
  }
  const near = nearLines(keptLines, r.tolKm), keepEra = r.keepEra(near);
  for (const u of ev) {
    if (u.kind !== 'ended') continue;
    for (const p of u.f[8]) for (const ri of p) { const ring = u.b.rings[ri] || []; for (let j = 1; j < ring.length; j++) {
      const a = ring[j - 1], b = ring[j];
      if (!keepEra((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, null, a, b)) continue;
      const km = kmOf(a, b); m.era += km;
      if (r.sideToday(a, b)) m.doubled += km;
    } }
  }
  for (const k of ['today', 'kept', 'lostToday', 'lostUnknown', 'lostChanged', 'era', 'doubled']) m[k] = Math.round(m[k]);
  m.unknownBy = Object.fromEntries(Object.entries(m.unknownBy).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, Math.round(v)]));
  return m;
}

export const LEDGER = 'data/hist-continuity.json';
const NOTE = 'Targets, not observations. Per swept date, worldwide, in km of today’s first-level lines (Natural Earth admin-1 edges): today = all of them; kept = drawn as today’s line; lostUnknown = not drawn because no source covers the ground at that date — the work list, toward 0, by present-day country (the ten largest); lostChanged = not drawn because a record says the ground changed; era = the record’s own stroke. npm run check:histcontinuity fails if today’s line is lost beside ground a source tracks as unchanged or a coarse copy is drawn there (must be 0), if lostUnknown grows or kept shrinks on any date, or if the shipped records measure differently from this file. --update re-records it after a round.';

/** the sweep: every date of sweepDates, measured; and the problems with it */
export function sweep(bs) { return sweepDates(bs).map((t) => measureAt(bs, t)); }
const dayOf = (t) => String(t).replace(/^(-?\d+)(\d\d)(\d\d)$/, '$1-$2-$3');
export function problems(bs, rows = sweep(bs)) {
  const out = [];
  for (const m of rows) {
    const d = dayOf(m.t);
    if (m.lostToday) out.push(`${d}: ${m.lostToday} km of today's lines are not drawn beside ground a source tracks as unchanged — e.g. ${m.at.slice(0, 4).join(' ')}`);
    if (m.doubled) out.push(`${d}: ${m.doubled} km of the record's stroke are drawn beside ground a source tracks as unchanged`);
    for (const u of evidenceAt(bs, m.t)) if (u.kind === 'newer' && !stated(u)) out.push(`${d}: ${u.file} row ${u.i} «${name(u)}» is changed ground on no stated start`);
  }
  return out;
}
const strip = (m) => ({ t: m.t, today: m.today, kept: m.kept, lostUnknown: m.lostUnknown, lostChanged: m.lostChanged, era: m.era, unknownBy: m.unknownBy });

function list(bs, date, box) {
  const t = ymdOf(date), rows = evidenceAt(bs, t).filter((u) => u.kind !== 'today' && (!box || overlaps(boxOf(u), box)));
  const by = {};
  for (const u of rows) (by[u.kind] ||= []).push(`${name(u)} [${u.file.replace(/^data\//, '')}#${u.i}] ${stated(u) || 'UNSTATED'}`);
  console.log(`${date}${box ? ' in ' + box.join(',') : ''}: ${rows.length} unit(s) make the ground differ from Now`);
  for (const [k, v] of Object.entries(by)) { console.log(`  ${k} (${v.length})`); for (const s of v.slice(0, 60)) console.log('    ' + s); if (v.length > 60) console.log(`    … ${v.length - 60} more`); }
}

async function main() {
  const bs = bundles();
  if (has('--check') || has('--update')) {
    const rows = sweep(bs), p = problems(bs, rows);
    /* the tracking ledger is what its inputs derive (scripts/build-hist-admin-continuity.mjs --check, offline) */
    try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-hist-admin-continuity.mjs'), '--check'], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { p.push(String(e.stderr || e.message).trim()); }
    /* the target first: per date, today's line drawn and what remains unanswered */
    console.log('── 今の線の被覆（目標: 追跡外の土地 0 km）— 日付ごと');
    for (const m of rows) console.log(`   ${dayOf(m.t).padStart(11)}  描く ${String(Math.round(100 * m.kept / m.today)).padStart(3)}%   資料が無い ${String(m.lostUnknown).padStart(8)} km   変わった ${String(m.lostChanged).padStart(8)} km`);
    if (has('--update')) {
      fs.writeFileSync(path.join(ROOT, LEDGER), JSON.stringify({ note: NOTE, measured: new Date().toISOString().slice(0, 10), tolKm: CONTINUITY_TOL_KM, dates: rows.map(strip) }) + '\n');
      console.log('wrote ' + LEDGER + ' — ' + rows.length + ' dates');
    } else {
      let rec = null; try { rec = JSON.parse(fs.readFileSync(path.join(ROOT, LEDGER), 'utf8')); } catch (_) {}
      if (!rec || JSON.stringify(rec.dates) !== JSON.stringify(rows.map(strip)) || rec.tolKm !== CONTINUITY_TOL_KM)
        p.push(LEDGER + ' is not what the shipped records measure — re-record it: node scripts/hist-continuity.mjs --update');
      for (const m of rows) {
        const w = rec && rec.dates.find((d) => d.t === m.t); if (!w) continue;
        if (m.lostUnknown > w.lostUnknown) p.push(`${dayOf(m.t)}: ${m.lostUnknown} km of today's lines stand on ground no source covers, more than the recorded ${w.lostUnknown}`);
        if (m.kept < w.kept) p.push(`${dayOf(m.t)}: ${m.kept} km of today's lines are drawn, fewer than the recorded ${w.kept}`);
      }
    }
    if (p.length) { console.error(`✗ hist-continuity: ${p.length} problem(s)`); for (const x of p.slice(0, 40)) console.error('  ' + x); process.exit(1); }
    const sum = (k) => rows.reduce((n, m) => n + m[k], 0);
    console.log(`✓ hist-continuity: ${rows.length} dates swept worldwide (${String(rows[0].t).slice(0, -4)}…${String(rows.at(-1).t).slice(0, -4)}) — today's line kept ${Math.round(100 * sum('kept') / sum('today'))}% overall, never dropped beside ground a source tracks as unchanged, and the record's stroke never drawn beside tracked unchanged ground`);
    return;
  }
  const box = arg('--in', null);
  list(bs, arg('--date', '2023-06-15'), box ? box.split(',').map(Number) : null);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
