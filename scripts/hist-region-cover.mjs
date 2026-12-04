#!/usr/bin/env node
/* ============================================================================
 *  IntMap · scripts/hist-region-cover.mjs — check:histregioncover
 *  «今と同じ所は Now と同じ絵になるか» — the erasure side of the history map, measured.
 * ----------------------------------------------------------------------------
 *  The rule (.agents/rules/history-coverage.md §2): continuity with the present is the default. A past
 *  date draws ground differently from Now only where a change is RECORDED for that place and date.
 *  check:histfidelity / check:histnotdrawn turn overdrawing and unsourced retreat red; this turns the other
 *  direction red: ground the map erases although nothing changed there.
 *
 *  THE PICTURE HAS FOUR FACETS, AND EACH HAS ONE INSTRUMENT
 *    divisions  — measured HERE. A cell of land is ERASED at year y when all of these hold:
 *                   · the polity the map draws over it at y is the same polity it draws there at Now
 *                     (the CShapes end year) — sovereignty unchanged, so the present units are the default;
 *                   · a present-day first-level unit (data/admin1-world.json.gz, the outline set the fill
 *                     is built from) lies there;
 *                   · no first-level unit is drawn over it at y, including the current outline
 *                     where tracked continuity lets the map draw it;
 *                   · that unit records no founding after y (the fill's own `inception`, Wikidata P571).
 *                     A unit with no recorded founding is NOT exempt: no recorded change is the
 *                     evidence for continuity (history-coverage.md §2 item 2).
 *                 Reported in km² per year, by present-day country.
 *    names      — measured HERE: every first-level unit drawn at y carries a label in some language
 *                 (a drawn unit without one is the «地方名が消えた» shape). Must be 0.
 *    borders    — check:bordersame (scripts/hist-border-continuity.mjs): lines coarser than Now's
 *                 where they are the same line. This script asserts that instrument is wired.
 *    basemap    — tests/hist-basemap-continuity-checks.test.mjs: the basemap does not vary with the
 *                 year. This script asserts that instrument exists.
 *
 *  THE SWEEP: every SWEEP_STEP years over the window the polity layer can identify (CShapes 1886–2019).
 *  Before 1886 the polity names are a different vocabulary (OHM / Clio), so «the same polity as Now»
 *  cannot be asked by name; the script says so instead of measuring it.
 *
 *  THE GATE: the erased km² today are a debt, not a baseline. scripts/hist-region-cover-ledger.json lends
 *  each year its measured km² until `expires`; red when a year erases more than it was lent (a new
 *  erasure), when the loan has expired with any erasure left, or when a drawn unit is nameless.
 *  `--update` rewrites the ledger DOWNWARD only (a repaid km² is not lent again).
 *
 *  Usage:  node scripts/hist-region-cover.mjs [--check] [--update] [--json] [--years 1890,1950]
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LEDGER = path.join(ROOT, 'scripts', 'hist-region-cover-ledger.json');
/* the CShapes window: the polity layer names the same state by the same name across it (hist-fidelity
   politiesAt). Changes when the polity source changes. */
export const SWEEP_FROM = 1886, SWEEP_TO = 2019;
/* every 5 years: 27 years, ~0.1 s each after the 12 s load (measured 2026-12-03). A step is a sample
   density, not a claim; any year can be asked with --years. */
export const SWEEP_STEP = 5;
/* the other two facets' instruments — the gate fails when either is gone, so the facet cannot fall out
   of the picture silently */
export const OTHER_INSTRUMENTS = [
  { facet: 'borders', script: 'check:bordersame', file: 'scripts/hist-border-continuity.mjs' },
  { facet: 'basemap', script: null, file: 'tests/hist-basemap-continuity-checks.test.mjs' },
];

export function sweepYears() {
  const out = [];
  for (let y = SWEEP_FROM; y <= SWEEP_TO; y += SWEEP_STEP) out.push(y);
  if (out[out.length - 1] !== SWEEP_TO) out.push(SWEEP_TO);
  return out;
}

/** the present-day unit under every grid cell: { codes:[{code,iso}], ucell:Int32Array } */
export function presentUnits(K, G, RES, root = ROOT) {
  const ne = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, 'data', 'admin1-world.json.gz'))).toString());
  const win = { x0: -180, y0: -90, res: RES, NX: G.NX, NY: G.NY };
  const codes = [], ucell = new Int32Array(G.NX * G.NY).fill(-1);
  for (const f of ne.f) {
    const code = String(f.n || '').split('|').find(p => /^[A-Z]{2}-[A-Z0-9]{1,3}~?$/.test(p)) || null;
    const k = codes.length; codes.push({ code, iso: f.i });
    const g = f.g, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const p of polys) K.scan(win, p, (j, i0, i1) => { const b = j * G.NX; for (let i = i0; i <= i1; i++) ucell[b + i] = k; });
  }
  return { codes, ucell };
}

/** a drawn unit has a name when the bundle states one in ANY language: f[0], or a label in f[9]. The map
    (js/time-admin1.js nameOf) shows the reader's language, else English, else any label the source wrote. */
export function hasLabel(f) {
  if (String(f[0] || '').trim()) return true;
  const nm = f[9] || {};
  for (const k in nm) if (typeof nm[k] === 'string' && nm[k].trim()) return true;
  return false;
}

/**
 * The pure judgement of one cell — exported so the rule is tested apart from the data.
 * @param {{same:boolean, unit:boolean, drawn:boolean, inception:number|null|undefined, year:number}} c
 */
export function cellErased({ same, unit, drawn, inception, year }) {
  if (!same || !unit || drawn) return false;
  if (inception && inception > year * 10000 + 701) return false;   /* founded after this date: a recorded change */
  return true;
}

export async function measureAll(years, root = ROOT) {
  const HF = await import(pathToFileURL(path.join(root, 'scripts', 'hist-fidelity.mjs')).href);
  const { continuityAt } = await import(pathToFileURL(path.join(root, 'scripts', 'hist-continuity.mjs')).href);
  const K = await import(pathToFileURL(path.join(root, 'js', 'hist-knowledge.js')).href);
  const bs = HF.bundles();
  const fill = (bs.find(q => /admin-fill/.test(q.file)) || { b: { inception: {} } }).b;
  const inception = fill.inception || {};
  const RES = K.KNOW.res, G = K.grid(RES);
  const { codes, ucell } = presentUnits(K, G, RES, root);
  const R0 = HF.politiesAt(SWEEP_TO), m0 = K.measure(R0, [], RES);
  const nowName = new Array(G.NX * G.NY).fill(null);
  for (let k = 0; k < m0.cells.cid.length; k++) { const c = m0.cells.cid[k]; if (c >= 0) nowName[k] = R0[c].nm; }
  const rows = [];
  for (const y of years) {
    const P = HF.politiesAt(y), units = HF.firstLevelAt(bs, y), m = K.measure(P, units, RES);
    const { r } = continuityAt(bs, y * 10000 + 701);
    let erased = 0, same = 0; const byIso = {};
    for (let j = 0; j < G.NY; j++) {
      const w = Math.cos(G.latC(j) * Math.PI / 180) * (111.32 * RES) ** 2;
      for (let i = 0; i < G.NX; i++) {
        const k = j * G.NX + i, c = m.cells.cid[k];
        if (c < 0) continue;
        const u = ucell[k], isSame = P[c].nm === nowName[k];
        if (isSame && u >= 0) same += w;
        const cd = u >= 0 ? codes[u].code : null;
        if (!cellErased({ same: isSame, unit: u >= 0, drawn: !!m.cells.cov[k], inception: cd && inception[cd], year: y })) continue;
        if (r.todayAt(G.lonC(i), G.latC(j))) continue;
        erased += w; byIso[codes[u].iso] = (byIso[codes[u].iso] || 0) + w;
      }
    }
    const nameless = units.filter(x => !hasLabel(x.f)).map(x => x.file);
    rows.push({ year: y, sameKm2: Math.round(same), erasedKm2: Math.round(erased),
      byIso: Object.fromEntries(Object.entries(byIso).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v)])), nameless: nameless.length });
  }
  return rows;
}

/** the gate's judgement, pure: rows × ledger × today → problems[] */
export function judge(rows, ledger, today, root = ROOT) {
  const problems = [];
  const lent = (ledger && ledger.years) || {};
  const expired = ledger && ledger.expires && today >= ledger.expires;
  for (const r of rows) {
    if (r.nameless) problems.push(`${r.year}: ${r.nameless} first-level unit(s) drawn without a name`);
    const l = lent[r.year];
    if (r.erasedKm2 > 0 && l == null) problems.push(`${r.year}: ${r.erasedKm2} km² erased and the ledger lends this year nothing`);
    else if (r.erasedKm2 > (l || 0)) problems.push(`${r.year}: ${r.erasedKm2} km² erased > ${l} km² lent — a new erasure of ground that is the same as now`);
    else if (expired && r.erasedKm2 > 0) problems.push(`${r.year}: the loan expired ${ledger.expires} with ${r.erasedKm2} km² still erased`);
  }
  let pkg = {};
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { /* reported below */ }
  for (const o of OTHER_INSTRUMENTS) {
    if (!fs.existsSync(path.join(root, o.file))) problems.push(`${o.facet}: its instrument ${o.file} is gone`);
    if (o.script && !(pkg.scripts && pkg.scripts[o.script])) problems.push(`${o.facet}: package.json no longer declares ${o.script}`);
  }
  return problems;
}

async function main() {
  const args = process.argv.slice(2);
  const yi = args.indexOf('--years');
  const years = yi >= 0 ? args[yi + 1].split(',').map(Number) : sweepYears();
  const rows = await measureAll(years);
  const ledger = fs.existsSync(LEDGER) ? JSON.parse(fs.readFileSync(LEDGER, 'utf8')) : null;
  const today = new Date().toISOString().slice(0, 10);
  if (args.includes('--json')) { console.log(JSON.stringify(rows, null, 1)); return; }
  console.log(`check:histregioncover — the same ground as Now, ${years[0]}–${years[years.length - 1]} (every ${SWEEP_STEP} y; before ${SWEEP_FROM} the polity names cannot be matched to Now and are not measured)`);
  for (const r of rows) {
    const top = Object.entries(r.byIso).slice(0, 5).map(([k, v]) => `${k} ${v}`).join(', ');
    console.log(`  ${r.year}  erased ${String(r.erasedKm2).padStart(9)} km² of ${r.sameKm2} km² unchanged${top ? '  — ' + top : ''}${r.nameless ? `  nameless ${r.nameless}` : ''}`);
  }
  if (args.includes('--update')) {
    const prev = (ledger && ledger.years) || {}, next = {};
    for (const r of rows) next[r.year] = prev[r.year] == null ? r.erasedKm2 : Math.min(prev[r.year], r.erasedKm2);
    const out = { measured: today, expires: (ledger && ledger.expires) || null, why: (ledger && ledger.why) || '', years: { ...prev, ...next } };
    fs.writeFileSync(LEDGER, JSON.stringify(out, null, 1) + '\n');
    console.log(`ledger written (downward only): ${path.relative(ROOT, LEDGER)}`);
    return;
  }
  const problems = judge(rows, ledger, today);
  const left = rows.reduce((s, r) => s + r.erasedKm2, 0);
  console.log(`  borders → check:bordersame · basemap → tests/hist-basemap-continuity-checks.test.mjs`);
  console.log(`  still erased over the sweep: ${left} km²-years${ledger && ledger.expires ? ` · loan expires ${ledger.expires}` : ''}`);
  if (args.includes('--check') && problems.length) {
    for (const p of problems) console.error('  ✗ ' + p);
    process.exit(1);
  }
  if (problems.length) for (const p of problems) console.log('  ! ' + p);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
