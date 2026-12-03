/* ============================================================================
 *  IntMap · THE STARTUP BUDGET  (#R311, reference-by-main 2026-12-02)
 * ----------------------------------------------------------------------------
 *  「現在のCIでは、3,000KB超chunkを検出しても成功扱いになる構成があります。」 — measured, and true:
 *  before this file the ONLY thing CI weighed was TEST TIME. Not one byte of the deploy was under a
 *  gate. `vite build` printed «Some chunks are larger than 3000 kB» on every run and exited 0.
 *
 *  ── WHY IT IS NOT "ONE NUMBER FOR THE BIGGEST CHUNK" ───────────────────────────────────────────
 *  The largest chunk in this repo is Cesium at 4.7 MB and a MapLibre session never asks for it. A
 *  gate that failed on "biggest chunk" would be loudest about the one number that costs a default
 *  session nothing, and silent about a hundred kilobytes moving INTO the entry. So the halves are
 *  weighed separately, out of the graph Rollup finished with (scripts/build-report.mjs):
 *    EAGER — the half that is start-up.   ASYNC — per-chunk and in total.   DEPLOY — dist/ totals.
 *
 *  ── WHAT A BUILD IS HELD TO: THE MAIN IT WAS MADE ON, MEASURED BY THE SAME CI ──────────────────
 *  There is NO stored ceiling file. (Until 2026-12-02 tests/perf-baseline.json held ceilings and a bot
 *  pull request, perf-ceiling.yml, lowered them after every push to main: 29 such pull requests in
 *  November 2026 alone, each a full CI lap, and some collided with a person raising the same file.
 *  A number nobody decides, followed by a pull request that has to be reviewed and merged, is upkeep
 *  and not protection.) The reference is the MEASUREMENT of the main commit this build is made on:
 *    · every CI build on main uploads its own `--report` (artifact perf-measured-<attempt>, 30 days);
 *    · a pull request's / main's gate asks GitHub for the measurement of the first-parent commit of
 *      the tree it builds (`gh`), walking back to the nearest older main commit that has one;
 *    · a row fails when it is over that measurement + the band (GROW below). A shrink, or movement
 *      inside the band, is green and nothing is written anywhere.
 *  Nothing follows the measurement, so nothing can drift from it: the reference IS the measurement.
 *
 *  A DECISION TO GROW is stated in the pull request, in two ways, neither of which edits a shared file:
 *    · `perf-growth: <row>, <row>` in the front matter of a dev-notes entry the change adds (the rows
 *      are named as this gate prints them: eager.raw, async.chunks.atlas-console, phone.bytes …); the
 *      entry's body is where the reason goes;
 *    · the deploy rows (dist.total / dist.data / dist.assets) are allowed the bytes of the SHIPPED
 *      files the change itself adds to git (ownGrowth below — the diff states that decision), so a
 *      data refresh needs no declaration and no bot edit. Bytes git does not show still fail.
 *  When no reference can be found (no `gh`, no network, nothing within the history window) the
 *  growth rows are NOT judged and the gate says so loudly (a ::warning in CI); the rules that need no
 *  reference — eager locales and the declared boot plan — still fail.
 *
 *  ── AND BOTH raw AND gzip, BECAUSE THEY ARE DIFFERENT COSTS ────────────────────────────────────
 *  gzip and brotli are what the network costs; raw is what the parser and compiler cost, and on a
 *  phone that second number is the one that shows up as a frozen screen. Both are gated.
 *
 *  ── WHAT IS DELIBERATELY NOT HERE ──────────────────────────────────────────────────────────────
 *  First map pixel, interaction-ready, long tasks and heap are NOT in this gate. They need a browser
 *  and they are genuinely noisy, and a flaky gate in front of every push teaches people to re-run it
 *  rather than to read it. 「毎回重すぎる場合は軽量gateと定期full profileを分ける」 — so the bytes
 *  (deterministic: same tree, same numbers) stand in front of every push, and the runtime numbers are
 *  measured by scripts/frame-profile.mjs on the nightly deep tier, where a slow run costs nobody a
 *  merge. docs/TESTING.md says which is which.
 *  ⚠ (mobile-smoothness-gate) The phone's finger phases ARE judged — by `npm run check:smoothness`
 *  (scripts/smoothness-check.mjs), against the runner measurement in tests/perf-phone-ledger.json. This
 *  file prints the ledger beside the byte rows and leaves the verdict to that gate.
 *
 *  USAGE
 *    node scripts/perf-budget.mjs                 check .perf/build-report.json against main's measurement
 *    node scripts/perf-budget.mjs --base <file>   …against a `--report` JSON you name (no network)
 *    node scripts/perf-budget.mjs --report        print the measurement (CI uploads it from main)
 * ==========================================================================*/
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
/* (locale-on-demand) the ONE answer to «which language is the fallback every other table chains onto» —
   asked of the registry the app runs, not typed here. Pure at import: no window, no document. */
import { IntMapLang } from '../js/lang-registry.js';
/* (perf-measure-parity) the build stamp names the commit a dist/ was built from — the one parser of it */
import { STAMP_RE } from './build-stamp.mjs';
/* (mobile-performance) WHEN a phone reads each shipped file — the declaration the start-up rows below are
   judged against. An IIFE on globalThis with no imports and no DOM work at evaluation, so Node reads the
   same plan the page runs. */
import { BootStage } from '../js/boot-stage.js';
/* …and comments are not code: a file NAMED in a header note is not a file the module reads */
import { codeOnly } from './code-only.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPORT = join(ROOT, '.perf', 'build-report.json');
const DIST = join(ROOT, 'dist');

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);

/* ── the band ──────────────────────────────────────────────────────────────
   A build is deterministic — the same tree produces the same bytes — so there is no measurement
   noise to absorb here and the band is not for noise. It is for CHURN: a comment, a renamed
   variable or a minifier bump moves a few hundred bytes, and a gate that fired on that would be
   edited to be ignored within a month. Anything past it is a decision someone made.
   ⚠ ONE BAND, BOTH USES. It is how far a pull request may grow without deciding to, and it is how far
   below its ceiling a number may sit before main's CI lowers the ceiling (`tighten`). Two numbers
   would be two answers to one question — «how much movement is churn» — and the looseness bound
   below is stated in terms of this one: once main's CI has run, no ceiling sits more than one band
   above the tree, so the growth a pull request can slip in without deciding to is at most two
   bands — the band it is allowed, plus at most one band of headroom the bot left in place.
   (The 4 % / 16 kB «stale» band the eager half used to fail pull requests on is gone with the rule
   it served; see the header.) */
export const GROW = { rel: 0.005, abs: 2048 };     /* above ceiling × 1.005, or +2 kB, whichever is larger */
/* ⚠ …AND TWO OF THE METRICS ARE NOT MEASURED IN BYTES. `requests` (6) and `modules` (275) are
   counts, and a byte-sized slack swallows them whole: 6 > 6 + max(2048, 0.03) is false for every
   value a count can take, so both rows would have sat in the table looking gated while being
   incapable of failing — the exact shape of defect #R301 found in two whole suites. Their band is
   ZERO: one more fails, one fewer is followed on main. A count is deterministic, and a module
   entering the eager graph is precisely the event this budget exists to notice. */
export const COUNTS = new Set(['requests', 'modules']);
/** The churn band for one metric, in its own unit. */
export const band = (k, ceil) => (COUNTS.has(String(k).trim()) ? 0 : Math.max(GROW.abs, ceil * GROW.rel));


function dirBytes(p) {
  let n = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = join(d, e.name);
      if (e.isDirectory()) walk(f); else n += statSync(f).size;
    }
  };
  if (existsSync(p)) walk(p);
  return n;
}

/* The measurement: the build graph plus what actually landed in dist/. The second half matters
   because the biggest thing this repo deploys is not JavaScript at all — data/ is 68 MB of the
   118 MB tree, and none of it passes through Rollup, so the build report cannot see it. */
function measure() {
  if (!existsSync(REPORT)) {
    /* ⚠ the message names the package.json script rather than spelling the command: CI's `build` job
       now runs this file (--report, the reference for later builds), and tests/ci-build-once-checks.test.mjs ①
       counts a step as a SECOND BUILD when the code of the script it runs spells the build command. */
    console.error(`perf-budget: no build report at ${relative(ROOT, REPORT)} — build the site first (the package.json "build" script writes it).`);
    process.exit(1);
  }
  const r = JSON.parse(readFileSync(REPORT, 'utf8'));
  /* ⚠ the locale rule below reads the eager graph's MODULES; a report without them would make that rule
     silently assert nothing (#R301's shape), so the gate refuses to run on one instead */
  if (!Array.isArray(r.eager && r.eager.chunks) || !r.chunks) {
    console.error(`perf-budget: ${relative(ROOT, REPORT)} does not list the eager chunks and their modules — rebuild with the current scripts/build-report.mjs.`);
    process.exit(1);
  }
  return measureFrom(r, DIST);
}

/* ══ (locale-on-demand) WHICH LANGUAGES START-UP READS ═══════════════════════════════════════════
   「起動時に読者の言語以外の locale を読んだら赤」. src/locale-boot.js globs js/locales/ui.*.js LAZILY,
   so every language but the fallback is its own async chunk and the reader's own one is fetched on the
   boot barrier (js/app-body.js). The fallback is eager because it is the PROTOTYPE every other table
   chains onto (js/i18n.js) — it has to exist before anything reads a key.
   Measured 2026-10-02 (dist/, this rule's first build): eager holds ui.en (19,238 B rendered) and
   nothing else; an en reader fetches no locale chunk, a jp reader one of 21,846 B, an fr reader one of
   446,528 B — and a switch fetches exactly the target's chunk. A static import of any other locale
   (one line in src/main.js, or `{eager:true}` on the glob) would put up to 450 kB per language back on
   every session's critical path, and the byte ceilings would only see it as «grew». This names it.
   Codes come from the module paths; the fallback from the registry. Returns null when the report
   carries no module lists (the synthetic reports some checks hand measureFrom). */
export const LOCALE_MODULE = /^js\/locales\/ui\.([A-Za-z0-9-]+)\.js$/;
export function eagerLocales(r) {
  if (!r || !r.eager || !Array.isArray(r.eager.chunks) || !r.chunks) return null;
  const out = {};
  for (const f of r.eager.chunks) {
    for (const [id, n] of Object.entries((r.chunks[f] && r.chunks[f].modules) || {})) {
      const mm = LOCALE_MODULE.exec(id);
      if (mm) { const c = mm[1].toLowerCase(); out[c] = (out[c] || 0) + (n || 0); }
    }
  }
  return out;
}
/** The errors the locale rule finds in one measurement (empty when it holds or was not measured). */
export function localeErrors(locales, LANG = IntMapLang) {
  if (!locales) return [];
  const fb = LANG.FALLBACK, codes = Object.keys(locales);
  const others = codes.filter((c) => LANG.normalise(c) !== fb);
  const errs = [];
  if (others.length) {
    errs.push(`start-up reads locale(s) other than the fallback: ${others.map((c) => `ui.${c} (${kb(locales[c])})`).join(', ')}. `
      + `Only "${fb}" (the table every other one chains onto) may be eager; the reader's own language is fetched on the boot barrier `
      + `and every other one on a switch (src/locale-boot.js). Make the import dynamic.`);
  }
  if (!codes.some((c) => LANG.normalise(c) === fb)) {
    errs.push(`the fallback locale ui.${fb} is not in the start-up graph — every other table chains onto it per key (js/i18n.js, `
      + `js/lang-registry.js keyed()), so it must be present before anything reads a key.`);
  }
  return errs;
}

/* ══ (mobile-performance) WHAT A PHONE READS BEFORE IT CAN BE TOUCHED — DECLARED, AND THE DECLARATION COMPLETE ══
   「起動時に読む資源の一覧が宣言と一致・増えたら赤」. js/boot-stage.js declares, for every shipped file the
   start-up path can reach, WHO reads it and WHEN a phone does (boot / settled / need). Two things are judged
   here, offline and deterministically, like every other row of this gate:
     · THE DECLARATION IS COMPLETE. The universe is DISCOVERED, never listed: every `data/…` string literal in
       every source module of the EAGER graph (the modules the build report says the start-up chunks hold).
       One without a plan row fails — a new file on the start-up path has to say when a phone reads it. A
       plan row that names no file in dist/ fails too (a declaration of nothing asserts nothing).
     · THE BOOT STAGE IS A CEILING. The bytes and the count of the files a phone reads at `boot` are rows
       `phone.bytes` / `phone.requests`, ratcheted exactly like eager.* — moving a file to `boot`, or a
       `boot` file growing, is a decision a pull request states with --update.
   What a static gate cannot see — that a row declared `settled` really is read after the launch screen
   lifts — is measured by scripts/frame-profile.mjs --boot --detail, which prints every request a phone
   made before it was ready against this same plan (docs/TESTING.md).
   ⚠ A literal that is not a file name (a prefix the code concatenates, e.g. `data/whc-detail.`) matches a
   row by prefix, which is how the plan states families of files; the asset gate's own rule for a computed
   name (`prefix`, never «unreferenced») is the same idea from the other side. */
const DATA_LITERAL = /['"`](data\/[A-Za-z0-9_\-./]+)['"`$]/g;
export function bootPlanFrom(r, distDir, root = ROOT, BS = BootStage) {
  if (!r || !r.eager || !Array.isArray(r.eager.chunks) || !r.chunks || !BS) return null;
  const ids = new Set();
  for (const f of r.eager.chunks) for (const id of Object.keys((r.chunks[f] && r.chunks[f].modules) || {})) if (/^(js|src)\/.+\.m?js$/.test(id)) ids.add(id);
  const errors = [], refs = new Map();
  const base = 'http://plan.invalid/';
  for (const id of ids) {
    const p = join(root, id);
    if (!existsSync(p)) continue;
    const src = codeOnly(readFileSync(p, 'utf8'));
    for (const m of src.matchAll(DATA_LITERAL)) {
      const lit = m[1];
      if (!refs.has(lit)) refs.set(lit, new Set());
      refs.get(lit).add(id);
    }
  }
  for (const [lit, by] of refs) {
    if (!BS.rowFor(lit, base)) errors.push(`${lit} is reachable from the start-up graph (${[...by].join(', ')}) and js/boot-stage.js does not say when a phone reads it — add a row (boot / settled / need) with who reads it and why.`);
  }
  const files = [];
  const walk = (d) => { if (!existsSync(d)) return; for (const e of readdirSync(d, { withFileTypes: true })) { const q = join(d, e.name); if (e.isDirectory()) walk(q); else files.push(relative(distDir, q).split('\\').join('/')); } };
  walk(join(distDir, 'data'));
  let bytes = 0, requests = 0;
  for (const row of BS.plan()) {
    if (!row.path) continue;
    const hits = files.filter((f) => f.startsWith(row.path));
    if (row.shipped === false) { if (hits.length) errors.push(`js/boot-stage.js row "${row.id}" says ${row.path} is not shipped, and dist/ has ${hits.join(', ')} — say when a phone reads it.`); continue; }
    if (!hits.length && files.length) errors.push(`js/boot-stage.js row "${row.id}" (${row.path}) names no file in dist/ — a declaration of nothing asserts nothing; remove the row or correct its path.`);
    if (row.phone === 'boot') for (const h of hits) { bytes += statSync(join(distDir, h)).size; requests++; }
  }
  return { errors, bytes, requests, refs: refs.size };
}

/* (companies-perf-own-bytes) THE DEPLOY ROWS, AND WHERE EACH ONE IS MEASURED — the one table of it.
   measureFrom() weighs these directories of dist/, metrics() judges these rows, and ownGrowth() below
   says which of them a shipped file lands in. A row added here is measured, judged and explained. */
export const DIST_ROWS = { total: '', data: 'data', assets: 'assets' };
/** The deploy rows a file at `rel` (a path inside dist/) is counted in. */
export const distRowsOf = (rel) => Object.keys(DIST_ROWS).filter((k) => !DIST_ROWS[k] || rel === DIST_ROWS[k] || rel.startsWith(DIST_ROWS[k] + '/'));

/** The measurement from a build report and a dist/ directory — exported so a test can hand it a
    synthetic report and a directory it wrote, and judge the numbers the gate would see. */
export function measureFrom(r, distDir) {
  const asyncChunks = {};
  for (const f of r.async.chunks) {
    /* keyed by the chunk's NAME, not its hashed filename — the hash changes on every content
       change and a baseline keyed by it would be stale by construction. */
    const c = r.chunks[f];
    asyncChunks[c.name] = Math.max(asyncChunks[c.name] || 0, c.raw);
  }
  const plan = bootPlanFrom(r, distDir);
  return {
    eagerLocales: eagerLocales(r),
    bootPlanErrors: plan ? plan.errors : null,
    ...(plan ? { phone: { bytes: plan.bytes, requests: plan.requests } } : {}),
    eager: {
      raw: r.eager.raw, gzip: r.eager.gzip, brotli: r.eager.brotli,
      requests: r.eager.requests, modules: r.eager.modules,
      cssRaw: r.eager.css.raw, cssGzip: r.eager.css.gzip,
    },
    async: { raw: r.async.raw, gzip: r.async.gzip, chunks: asyncChunks },
    dist: Object.fromEntries(Object.entries(DIST_ROWS).map(([k, d]) => [k, dirBytes(d ? join(distDir, d) : distDir)])),
  };
}

/* ══ (perf-measure-parity) WHICH TREE THIS IS A MEASUREMENT OF ═════════════════════════════════════
   MEASURED 2026-10-01/02: five pull requests in a row were green here and red in CI on eager.brotli
   (sometimes gzip, async), and each one raised its ceiling by hand to CI's number. The carriage returns
   of this machine's checkout were suspected and are NOT the cause of those rows: the same commit built
   from a CRLF and an LF checkout gives byte-identical eager and async halves, equal to CI's to the byte
   (9e0662a9; the CRLF did reach dist/ through the verbatim copies — .gitattributes `* text=auto eol=lf`).
   The cause is WHICH TREE is built. A pull_request run checks out refs/pull/N/merge — «Merge <head>
   into <main as it is now>» (every CI log says so on its `HEAD is now at` line) — while a local build is
   the branch. Reproduced on #872: its head 22df7e01 built here to brotli 1134.3 kB; the merge CI built
   (22df7e01 into 2bacd112, one commit of main the branch did not have) builds here to 1135.5 kB, which
   is CI's number exactly (raw 4580.1 kB and gzip 1505.1 kB too). And `--update` raises only what THIS
   measurement is over, so it accepted the branch's growth and not the merge's.
   So the measurement says which tree it is of: the commit the build stamp in dist/index.html names
   (a dist/ built before a rebase is not a measurement of the rebased tree), and whether that commit
   contains origin/main (if not, CI is going to build something else). A judgement prints the gap;
   `--update` refuses to write a ceiling from it. In CI there is nothing to compare against — the run
   IS the reference — and a checkout without git or without a stamp is said to be unknowable, not
   assumed to be fine. ⚠ The bound is the moment of the fetch: main can still move before CI runs. */
const gitIn = (cwd, args) => {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 }).trim(); }
  catch { return null; }
};
/* ══ (mobile-performance → mobile-smoothness-gate) THE PHONE'S RUNTIME LEDGER — AND WHAT IS JUDGED IN IT ═══
   「起動の操作可能時刻・long task の合計・操作中の 16.7 ms 超の割合」 are the numbers a phone user feels. They
   need a GPU and the replay cache .frame-cache/ (gitignored, recorded third-party tiles), so the gate runners cannot
   MEASURE them — with an empty cache they would measure a map that never drew. (mobile-smoothness-gate) The one
   CI job that does measure them, .github/workflows/mobile-smoothness.yml, records the third-party bytes and replays
   them in the same job, on software rendering. What CI CAN hold is held above (phone.bytes /
   phone.requests). The runtime numbers are measured by scripts/frame-profile.mjs --boot --ledger and
   scripts/mobile-trace.mjs --ledger and written into tests/perf-phone-ledger.json, with the commit and the
   profile they were taken on ([[intmap-discovered-list-is-a-photograph]]: a record names its tree).
   ⚠ (mobile-smoothness-gate) UNTIL 2026-12-03 THIS SECTION SAID «RECORDED, NOT GATED», and that was an
   exemption, not a limitation: the record of 2026-10-02 said a finger pan ran at 44.6 fps with 19.9 % of its
   frames missing a vsync and a worst frame of 83 ms, every check:perf printed it, and nothing obliged anyone
   to act on it. The finger phases are now judged by `npm run check:smoothness` (scripts/smoothness-check.mjs —
   the limits, SMOOTHNESS, live there) against the measurement GitHub's runner takes
   (.github/workflows/mobile-smoothness.yml); this file only prints the ledger. */
export const PHONE_LEDGER = join(ROOT, 'tests', 'perf-phone-ledger.json');
const LEDGER_NOTE = "IntMap · the phone's runtime numbers (390x844, iPhone user agent, CPU x4, replayed third-party bytes). Written by scripts/frame-profile.mjs --boot --ledger and scripts/mobile-trace.mjs --ledger. The finger phases are JUDGED by npm run check:smoothness (scripts/smoothness-check.mjs, limits SMOOTHNESS) against `interactionRunner` — the measurement taken on GitHub's runner by .github/workflows/mobile-smoothness.yml (software rendering; third-party bytes recorded and replayed in the same job). `interaction` is a local measurement, kept for attribution. mobile-trace.mjs exits 1 on the same limits. docs/TESTING.md.";

export function readPhoneLedger(p = PHONE_LEDGER) { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } }
export function writePhoneLedger(section, data, p = PHONE_LEDGER) {
  const cur = readPhoneLedger(p) || {};
  const out = { _: LEDGER_NOTE };
  for (const k of Object.keys(cur)) if (k !== '_') out[k] = cur[k];
  /* a measurement of an uncommitted tree names the commit it sits on AND says it was not that commit */
  const head = gitIn(ROOT, ['rev-parse', '--short', 'HEAD']);
  const dirty = !!gitIn(ROOT, ['status', '--porcelain', '--untracked-files=no']);
  out[section] = Object.assign({ measuredAt: new Date().toISOString().slice(0, 10), commit: head && dirty ? head + '+uncommitted' : head }, data);
  writeFileSync(p, JSON.stringify(out, null, 2) + '\n');
  return out[section];
}
/** the ledger as printed lines (empty when there is none). The finger phases' verdict is check:smoothness's. */
export function phoneLedgerLines(L, head = gitIn(ROOT, ['rev-parse', '--short', 'HEAD'])) {
  if (!L) return [];
  const age = (x) => (x && x.commit && head && x.commit !== head ? ` — measured on ${x.commit} (${x.measuredAt}), not this tree` : (x ? ` — ${x.measuredAt}` : ''));
  const out = [];
  if (L.boot) {
    const b = L.boot;
    out.push(`boot: interactive ${b.readyMs} ms · first draw ${b.firstDrawMs} ms · long tasks ${b.longTasks.n50}≥50 ms, total ${b.longTasks.totalMs} ms, max ${b.longTasks.maxMs} ms · before ready ${b.beforeReady.requests} requests / ${b.beforeReady.kB} kB${age(b)}`);
  }
  for (const [sec, what] of [['interactionRunner', 'runner'], ['interaction', 'local']]) {
    const I = L[sec];
    if (!I || !I.phases) continue;
    for (const [p, x] of Object.entries(I.phases)) out.push(`${p} (${what}${I.profile && I.profile.renderer ? ', ' + I.profile.renderer : ''}): ${x.fps} fps · ${x.over16_7Pct}% of frames over 16.7 ms · ${x.missedVsyncPct}% missed a vsync · worst ${x.worstFrameMs} ms · lat p95 ${x.latP95 ?? '—'} ms${age(I)}`);
  }
  return out;
}
/** The commit a dist/ was built from: the sha in its build stamp, or null when it carries none. */
export function builtFrom(distDir = DIST) {
  const f = join(distDir, 'index.html');
  if (!existsSync(f)) return null;
  for (const m of readFileSync(f, 'utf8').matchAll(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z-(?:[0-9a-f]{7,40}|nogit)/g)) {
    const s = STAMP_RE.exec(m[0]);
    if (s) return s[2] === 'nogit' ? null : s[2];
  }
  return null;
}
/** What git says about the tree a measurement is of. `fetch` asks origin first (best effort). */
export function treeState({ cwd = ROOT, distDir = DIST, env = process.env, fetch = false } = {}) {
  if (env.GITHUB_ACTIONS === 'true') return { ci: true };
  const head = gitIn(cwd, ['rev-parse', 'HEAD']);
  let fetched = null;
  if (fetch && head) fetched = gitIn(cwd, ['fetch', '--quiet', 'origin', 'main']) !== null;
  const main = head && gitIn(cwd, ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main']);
  const behind = main ? Number(gitIn(cwd, ['rev-list', '--count', `HEAD..${main}`])) : null;
  return { ci: false, head, built: builtFrom(distDir), main: main || null, behind: Number.isFinite(behind) ? behind : null, fetched };
}
/** The reasons this measurement is not of the tree CI will measure (empty when it is). Pure. */
export function parityProblems(s) {
  if (!s || s.ci) return [];
  const out = [];
  if (!s.head) return ['this is not a git checkout — which tree CI will build cannot be known here'];
  if (!s.built) out.push('dist/index.html carries no build stamp with a commit — which commit this build is of cannot be known; rebuild (the package.json "build" script)');
  else if (!s.head.startsWith(s.built)) out.push(`dist/ was built from ${s.built}, and HEAD is ${s.head.slice(0, s.built.length)} — this measurement is of a tree that is no longer checked out; rebuild`);
  if (!s.main) out.push('there is no origin/main here — CI builds this branch merged into main, and which main cannot be known; git fetch origin main');
  else if (s.behind > 0) {
    out.push(`origin/main has ${s.behind} commit(s) this branch does not — CI builds «Merge HEAD into origin/main», not this tree; `
      + 'git rebase origin/main (then node scripts/merge-driver.mjs --finish), rebuild, and measure again');
  }
  return out;
}

const kb = (n) => (n / 1024).toFixed(1) + ' kB';
/* ⚠ COUNTS ARE NOT BYTES. `requests` and `modules` are integers, and printing «6» as «0.0 kB»
   makes the one row that says how many round-trips a cold start costs unreadable. The label is
   trimmed before the test because the table indents nested rows. */
const fmt = (k, n) => { const t = String(k).trim(); return (t === 'requests' || t === 'modules') ? String(n) : kb(n); };

/* ── every gated number, once ──────────────────────────────────────────────
   The gate, the raise and the tighten all walk THIS list, so a row cannot be judged by one of them
   and forgotten by another. `key` decides the band (a count or bytes); `path` is where the ceiling
   lives in the baseline. Async chunks are listed from BOTH sides: a chunk only the baseline has is
   gone, a chunk only the build has is new — neither has a pair of numbers to judge. */
export function metrics(m, b) {
  const out = [];
  const add = (section, path, key, v, ceil) => out.push({ section, path, key, v: v == null ? null : v, ceil: ceil == null ? null : ceil });
  for (const k of [...new Set([...Object.keys(b.eager), ...Object.keys(m.eager)])]) add('eager', ['eager', k], k, m.eager[k], b.eager[k]);
  for (const k of ['raw', 'gzip']) add('async', ['async', k], k, m.async[k], b.async[k]);
  const bc = b.async.chunks || {}, mc = m.async.chunks || {};
  for (const name of [...new Set([...Object.keys(bc), ...Object.keys(mc)])].sort()) {
    add('chunk', ['async', 'chunks', name], 'bytes', mc[name], bc[name]);
  }
  for (const k of Object.keys(DIST_ROWS)) add('dist', ['dist', k], 'bytes', m.dist[k], b.dist[k]);
  /* (mobile-performance) the phone's boot-stage files — only where either side has them, so a synthetic
     report without a plan is not «not measured» */
  if (m.phone || b.phone) for (const k of ['bytes', 'requests']) add('phone', ['phone', k], k, m.phone ? m.phone[k] : null, b.phone ? b.phone[k] : null);
  return out;
}
const label = (x) => (x.section === 'chunk' ? `async chunk "${x.path[2]}"` : x.path.join('.'));
/** The number a pull request may reach without deciding to. */
export const limit = (key, ceil) => ceil + band(key, ceil);
/** `allow` = { rows: Set of declared row names (x.path.join('.')), dist: {total,data,assets} bytes the change's own shipped files add } */
const NO_ALLOW = { rows: new Set(), dist: {} };
const over = (x, allow = NO_ALLOW) => {
  if (x.v == null || x.ceil == null) return false;
  if (allow.rows.has(x.path.join('.'))) return false;
  const extra = x.section === 'dist' ? (allow.dist[x.path[1]] || 0) : 0;
  return x.v > limit(x.key, x.ceil) + extra;
};

/* ── the policy, as a pure function ────────────────────────────────────────
   Exported so a test can drive it with synthetic numbers. A gate that is only ever exercised by the
   tree it guards has never been shown to FAIL (tests/perf-startup-and-cache-checks.test.mjs and
   tests/perf-ceiling-no-bot-prs-checks.test.mjs drive it).

   judge(m, b, allow) — `b` is the REFERENCE: the measurement of the main this build was made on.
   ONE direction: a number over the reference plus the band is an error unless the change declared it
   (allow). A number that fell, a chunk that is new or gone, is a NOTE. */
export function judge(m, b, allow = NO_ALLOW) {
  const errors = [], notes = [], rows = [];
  let section = null;
  const titles = { eager: 'EAGER — start-up', async: 'ASYNC — totals', chunk: 'ASYNC — per chunk (rows over their reference)', dist: 'DEPLOY — dist/', phone: 'PHONE — files read at boot (js/boot-stage.js)' };
  for (const x of b ? metrics(m, b) : []) {
    if (x.section !== section) { section = x.section; rows.push([titles[section], null, null]); }
    if (x.ceil == null) { notes.push(`new ${label(x)} (${fmt(x.key, x.v)}) — main has no such row to compare with; later builds are compared with this one`); continue; }
    if (x.v == null) {
      if (x.section === 'chunk') notes.push(`${label(x)} is gone from the build`);
      else errors.push(`${label(x)} was not measured — the build report no longer carries it`);
      continue;
    }
    const declared = allow.rows.has(x.path.join('.'));
    if (x.section !== 'chunk' || over(x, allow) || (declared && x.v > limit(x.key, x.ceil))) rows.push(['  ' + x.path[x.path.length - 1], x.v, x.ceil, x.key]);
    if (declared && x.v > limit(x.key, x.ceil)) notes.push(`${label(x)} grew ${fmt(x.key, x.v - x.ceil)} — declared by this change (perf-growth in its dev-notes entry)`);
    if (over(x, allow)) {
      const own = x.section === 'dist' ? (allow.dist[x.path[1]] || 0) : 0;
      errors.push(`${label(x)} grew: ${fmt(x.key, x.v)} > main's ${fmt(x.key, x.ceil)} + band ${fmt(x.key, band(x.key, x.ceil))}`
        + (own ? ` + the ${fmt(x.key, own)} of shipped files this change adds` : '')
        + `. A cost that goes up needs a reason: take it back out, or declare it — add \`perf-growth: ${x.path.join('.')}\` to the front matter of this change's dev-notes entry and say why in its body.`);
    }
  }
  for (const e of localeErrors(m.eagerLocales)) errors.push(e);
  for (const e of (m.bootPlanErrors || [])) errors.push(e);
  return { errors, notes, rows };
}

const clone = (o) => JSON.parse(JSON.stringify(o));

/* ══ A DECLARED GROWTH, AND THE BYTES A CHANGE ITSELF SHIPS ════════════════════════════════════════
   `perf-growth:` in a dev-notes entry names the rows a change decided to grow. A data refresh (the
   weekly company batch rewrote data/companies: +1.3 MB on dist.total while main sat inside its band)
   needs no declaration: the deploy rows are allowed EXACTLY the bytes of shipped files the change adds
   to git, counted from git and not from a build, and nothing else. A shrink allows nothing. */
export function declaredRows(texts) {
  const rows = new Set();
  for (const t of texts) {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(t));
    const m = fm && /^perf-growth:[ \t]*(.+)$/m.exec(fm[1]);
    if (m) for (const r of m[1].split(/[\s,]+/)) if (r) rows.add(r);
  }
  return rows;
}
/** Bytes per deploy row that a change from `before` (path → size) to `after` adds to dist/.
    `shipped(rel)` returns the file's path inside dist/, or null when it is not deployed. */
export function ownGrowth(before, after, shipped) {
  const rows = Object.fromEntries(Object.keys(DIST_ROWS).map((k) => [k, 0]));
  for (const rel of new Set([...before.keys(), ...after.keys()])) {
    const at = shipped(rel);
    if (at == null) continue;
    const d = (after.get(rel) || 0) - (before.get(rel) || 0);
    for (const k of distRowsOf(at)) rows[k] += d;
  }
  return rows;
}

/** vite.config.js's copy rule as a function: the dist/ path of a repository file, or null. Read from
    the config itself (STATIC_ASSETS is copied to the same relative path, minus STATIC_EXCLUDE). */
export async function shippedByConfig() {
  const { STATIC_ASSETS, STATIC_EXCLUDE } = await import('../vite.config.js');
  return (rel) => {
    const segs = rel.split('/');
    const prefixes = segs.map((_, i) => segs.slice(0, i + 1).join('/'));
    if (!STATIC_ASSETS.some((a) => rel === a || rel.startsWith(a + '/'))) return null;
    if (prefixes.some((p) => STATIC_EXCLUDE.some((ex) => p === ex || p.endsWith('/' + ex)))) return null;
    return rel;
  };
}
/** path → size of the files under `paths`: at a commit (git's blob sizes), or in the working tree
    (tracked and untracked-but-not-ignored, i.e. what `git add` of those paths would commit). */
function sizesAt(ref, paths) {
  const out = new Map();
  for (let i = 0; i < paths.length; i += 200) {
    const part = paths.slice(i, i + 200);
    if (ref) {
      for (const line of (gitIn(ROOT, ['ls-tree', '-r', '-l', ref, '--', ...part]) || '').split('\n')) {
        const m = /^\S+ blob \S+\s+(\d+)\t(.+)$/.exec(line);
        if (m) out.set(m[2], Number(m[1]));
      }
    } else {
      for (const rel of part) if (existsSync(join(ROOT, rel)) && statSync(join(ROOT, rel)).isFile()) out.set(rel, statSync(join(ROOT, rel)).size);
    }
  }
  return out;
}

/* ══ THE REFERENCE: THE MEASUREMENT OF THE MAIN COMMIT THIS BUILD WAS MADE ON ════════════════════════
   `commitChain(sha)` is the first-parent history of `sha` (itself first); `gh` answers it, because a
   pull request's checkout is shallow. Main is squash-merged, so first-parent IS main's history. The
   nearest commit on it whose CI run left a measurement is the reference — normally `sha` itself. A
   commit without one (a bot merge made with GITHUB_TOKEN starts no CI run; a run that never finished its
   build) is skipped, and what the gate then compares with is said, so growth main took in between is
   the pull request's to explain. The window is the page the API returns (100 commits): the artifact
   lives 30 days and main moves tens of commits a day. */
const ghJson = (args) => { try { return JSON.parse(execFileSync('gh', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000 })); } catch { return null; } };
const repoSlug = () => process.env.GITHUB_REPOSITORY || ((gitIn(ROOT, ['remote', 'get-url', 'origin']) || '').match(/github\.com[:/]([^/]+\/[^/.]+)/) || [])[1] || null;
/** The measurement artifact of a main push run for `sha`, as a parsed report — or null. */
function measurementOf(repo, sha) {
  const runs = ghJson(['api', `repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&per_page=5`]);
  for (const run of (runs && runs.workflow_runs) || []) {
    const arts = ghJson(['api', `repos/${repo}/actions/runs/${run.id}/artifacts?per_page=50`]);
    const names = ((arts && arts.artifacts) || []).filter((a) => !a.expired && /^perf-measured-\d+$/.test(a.name)).map((a) => a.name)
      .sort((a, b) => Number(b.split('-').pop()) - Number(a.split('-').pop()));   /* the newest attempt */
    if (!names.length) continue;
    const dir = mkdtempSync(join(tmpdir(), 'perf-ref-'));
    try {
      execFileSync('gh', ['run', 'download', String(run.id), '-n', names[0], '-D', dir, '-R', repo], { cwd: ROOT, stdio: ['ignore', 'ignore', 'ignore'], timeout: 120000 });
      return JSON.parse(readFileSync(join(dir, 'perf-measured.json'), 'utf8'));
    } catch { /* an expired or unreadable artifact is "no measurement here": try the next commit */ }
    finally { rmSync(dir, { recursive: true, force: true }); }
  }
  return null;
}
/** { sha, base } — the nearest main commit at or before `sha` with a measurement, or { reason }. */
export function referenceFor(sha, repo = repoSlug()) {
  if (!repo) return { reason: 'the GitHub repository could not be determined' };
  const chain = ghJson(['api', `repos/${repo}/commits?sha=${sha}&per_page=100`]);
  if (!Array.isArray(chain) || !chain.length) return { reason: `GitHub (gh) did not answer for ${sha.slice(0, 8)} — is gh installed and signed in?` };
  for (const c of chain) {
    const base = measurementOf(repo, c.sha);
    if (base) return { sha: c.sha, base, skipped: chain.findIndex((x) => x.sha === c.sha), from: sha };
  }
  return { reason: `none of main's last ${chain.length} commits from ${sha.slice(0, 8)} has a measurement (perf-measured-*) in a CI run that is still kept` };
}
/** The main commit this build is made on: CI says it through the commit API (a pull request's checkout is
    a shallow merge commit, its first parent is main); on a machine it is origin/main. */
function mainParent() {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const repo = repoSlug(), sha = process.env.GITHUB_SHA;
    const c = repo && sha && ghJson(['api', `repos/${repo}/commits/${sha}`]);
    return c && c.parents && c.parents[0] ? c.parents[0].sha : null;
  }
  return gitIn(ROOT, ['rev-parse', '--verify', '--quiet', 'refs/remotes/origin/main']);
}
/** What the change adds on top of the reference commit: the dev-notes it declares growth in, and the shipped bytes. */
async function allowanceSince(refSha) {
  const rows = new Set(), dist = {};
  if (!refSha) return { rows, dist };
  if (gitIn(ROOT, ['rev-parse', '--verify', '--quiet', `${refSha}^{commit}`]) === null) gitIn(ROOT, ['fetch', '--quiet', '--depth=1', 'origin', refSha]);
  const names = (gitIn(ROOT, ['diff', '--name-only', '--no-renames', refSha, 'HEAD']) || '').split('\n').filter(Boolean);
  if (!names.length) return { rows, dist };
  const notes = names.filter((f) => /^dev-notes\/.+\.md$/.test(f) && existsSync(join(ROOT, f)));
  for (const r of declaredRows(notes.map((f) => readFileSync(join(ROOT, f), 'utf8')))) rows.add(r);
  Object.assign(dist, ownGrowth(sizesAt(refSha, names), sizesAt('HEAD', names), await shippedByConfig()));
  return { rows, dist };
}


/** The reference for this build and what the change itself allows: from --base, or from main's CI measurement. */
async function reference() {
  const file = argOf('--base') || process.env.PERF_BASE_FILE;
  if (file) return { base: JSON.parse(readFileSync(resolve(file), 'utf8')), describe: `the report ${file}`, since: mainParent() };
  const parent = mainParent();
  if (!parent) return { reason: 'which main commit this build is made on is unknown (no origin/main here, or CI could not name the parent)' };
  const ref = referenceFor(parent);
  if (!ref.base) return { reason: ref.reason };
  return { base: ref.base, since: ref.sha, describe: ref.skipped ? `main at ${ref.sha.slice(0, 8)} — ${ref.skipped} newer main commit(s) had no measurement, so what they added is this build's to explain` : `main at ${ref.sha.slice(0, 8)}` };
}

async function main() {
  const m = measure();
  const ref = await reference();
  const allow = ref.base ? await allowanceSince(ref.since) : undefined;
  const { errors, notes, rows } = judge(m, ref.base || null, allow);

  console.log(`\nIntMap · startup budget          measured       main's        Δ     (reference: ${ref.base ? ref.describe : 'none'})`);
  console.log('  ───────────────────────────────────────────────────────────────────────────');
  for (const [lbl, v, ceil, key] of rows) {
    if (v == null) { console.log('  ' + lbl); continue; }
    const d = v - ceil;
    console.log(`  ${lbl.padEnd(26)}${fmt(key, v).padStart(12)}${fmt(key, ceil).padStart(15)}   ${d > 0 ? '+' : ''}${fmt(key, d)}`);
  }
  if (allow && (allow.rows.size || Object.values(allow.dist).some((d) => d > 0))) {
    console.log(`\n  this change declares: ${[...allow.rows].join(', ') || '(no rows)'}${Object.entries(allow.dist).filter(([, d]) => d > 0).map(([k, d]) => ` · dist.${k} +${kb(d)} of shipped files`).join('')}`);
  }
  if (!ref.base) {
    /* ⚠ said, not hidden: without a reference only the rules that need none are judged (eager locales, the boot plan) */
    const msg = `perf-budget: no reference to hold this build to — ${ref.reason}. The growth rows were NOT judged (pass --base <a --report JSON> to judge against one).`;
    console.log('\n  ' + msg);
    if (process.env.GITHUB_ACTIONS === 'true') console.log(`::warning title=perf-budget has no reference::${msg}`);
  }

  /* (mobile-smoothness-gate) the runtime half, printed. The finger phases are judged by check:smoothness. */
  const _pl = phoneLedgerLines(readPhoneLedger());
  if (_pl.length) { console.log('\n  PHONE (tests/perf-phone-ledger.json — the finger phases are judged by npm run check:smoothness):'); for (const l of _pl) console.log('    ' + l); }
  if (m.eagerLocales) console.log(`  eager locales: ${Object.entries(m.eagerLocales).map(([c, n]) => `ui.${c} ${kb(n)}`).join(', ') || '(none)'}`);
  for (const n of notes) console.log(`\n  note: ${n}`);
  /* (perf-measure-parity) a verdict about a tree CI will not build is said to be one */
  for (const p of parityProblems(treeState())) console.log(`\n  ⚠ not the tree CI measures: ${p}`);
  if (errors.length) {
    console.error('\nperf-budget FAILED:');
    for (const e of errors) console.error('  · ' + e);
    console.error('');
    return 1;
  }
  console.log('\nperf-budget: within budget (the phone\'s smoothness is judged by npm run check:smoothness).\n');
  return 0;
}

const argOf = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };

/* ⚠ guarded: tests import judge() from this file, and an unguarded CLI would then run the whole gate —
   against whatever dist/ happened to be on disk — as a side effect of the import. */
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  if (has('--report')) console.log(JSON.stringify(measure(), null, 2));
  else process.exit(await main());
}
