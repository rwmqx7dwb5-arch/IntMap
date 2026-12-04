/* ============================================================================
 *  IntMap · npm run check:smoothness — THE PHONE'S FINGER PHASES, JUDGED  (mobile-smoothness-gate)
 * ----------------------------------------------------------------------------
 *  Reads tests/perf-phone-ledger.json and holds the runner measurement of pan-touch / pinch-touch /
 *  pan-alerts-city to SMOOTHNESS below. Exit 1 when a phase is over; a record that is missing, of another
 *  profile, of another host, or of another commit is SAID to be so — «not measured here» is neither a pass
 *  nor a failure (.agents/rules/one-pass-or-a-reason.md §5).
 *  Until 2026-12-03 these numbers were printed and judged by nobody: the record of 2026-10-02 said a finger pan ran
 *  at 44.6 fps with 19.9 % of its frames repeating a refresh, every check:perf printed it, and nobody was
 *  obliged to act on it.
 *  A REQUIRED CI GATE since the runner measured every finger phase inside its limits (2026-12-04, run 47174113237).
 *  Measured by scripts/mobile-trace.mjs (which exits 1 on the same limits), on GitHub's runner by
 *  .github/workflows/mobile-smoothness.yml. docs/TESTING.md «Gating: the phone's smoothness under a finger».
 * ==========================================================================*/
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPhoneLedger } from './perf-budget.mjs';

/* ══ (mobile-smoothness-gate) THE LIMITS A FINGER-DRIVEN PHASE IS HELD TO — THE ONE PLACE THEY ARE WRITTEN ═══
   Read by scripts/mobile-trace.mjs (exit 1 on the run it just measured) and by this file's CLI, `npm run
   check:smoothness` (red on the committed runner record). Each limit states the three things
   .agents/rules/no-ad-hoc-hardcoding.md §4 asks for: observation, when it lapses, and that this is the canonical copy.
   ⚠ THE PROFILE IS PART OF THE LIMIT: 390×844 · DPR 3 · iPhone UA · Chromium · CPU ×4 · replayed bytes. A record of
   any other profile is not judged against them — it is said to be another profile.

   ── WHAT IS JUDGED: THE MAIN THREAD'S WORK PER FINGER MOVE, NOT THE FRAME RATE ───────────────────────────────
   The verdict is taken on GitHub's runner, which has no GPU (SwiftShader). MEASURED there 2026-12-03
   (run 47146411395, 5 reps): every finger phase at 2.7–4.7 fps, 55–100 % of frames repeating a refresh, worst frames
   330–700 ms, and busy>2 ≈ the whole wall clock (pan-touch 37.3 s of 36.6 s) — all of it the software rasteriser,
   very little of it the app, and the reps agreed closely. A frame interval measures the RENDERER; on that machine no
   app could reach 55 fps. So the frame numbers (fps, missed vsync, worst frame, touch→frame latency) are RECORDED and
   printed and judged nowhere, and the gate is held on what the app itself does on the main thread for each move —
   which is the same on any renderer:
     mainMsPerMove = (app JS: touch* listeners incl. MapLibre's input handlers + the map's camera / render event
                      listeners + IntMapRuntime.frame tasks, timed once however nested — trace-probe.js S.app)
                   − (the forced style / layout inside that JS, timed separately)
                   + (ALL style recalculation + layout of the gesture's window, Chromium's own RecalcStyleDuration +
                      LayoutDuration over CDP — forced or not)
                   ÷ moves.
   Painter work, buffer / texture uploads and the GPU are outside it by construction.

   ── WHERE THE NUMBERS COME FROM ───────────────────────────────────────────────────────────────────────────────
   A 60 Hz frame is 16.7 ms. RAIL (web.dev, «Measure performance with the RAIL model», the Animation section) gives the
   page about 10 ms of each frame and the browser about 6 ms to render it — the 6 ms is the browser's own
   per-frame work (input dispatch, compositing, raster scheduling, commit) on the main and compositor threads, and the
   10 ms is what the page may spend. Chrome's frame pipeline documentation (chromium.org «The Rendering Pipeline» /
   «How cc Works») places style, layout and paint recording on the main thread inside the same frame, which is why
   style + layout is counted INTO the page's 10 ms here rather than into the browser's 6. The map's own render JS is
   not in mainMsPerMove (it is renderer-bound), so the 10 ms is an upper bound the app may not exceed even before
   MapLibre has drawn: a phase over it cannot be smooth on any device of this profile.
   OBSERVED: the local measurements (rep by rep, with their spread and the machine's load while they ran) are in
   dev-notes/2026-12-04-exempting-ledgers-finish.md; the runner measurement is in tests/perf-phone-ledger.json.
   LAPSES WHEN: the panel rate this profile emulates is not 60 Hz; RAIL's 10 ms / 6 ms split is revised; or the
   definition of mainMsPerMove above changes (trace-probe.js S.app / mobile-trace.mjs touchMetersOff, endWindow). */
export const SMOOTHNESS = Object.freeze({
  profile: Object.freeze({ viewport: '390x844', dpr: 3, ua: 'iPhone', cpu: 4, engine: 'chromium' }),
  phases: Object.freeze(['pan-touch', 'pinch-touch', 'pan-alerts-city']),
  limits: Object.freeze({
    /* mainMsPerMove — the mean per move: the page's whole share of a 60 Hz frame (RAIL: 10 ms of 16.7). */
    mainMsPerMove: Object.freeze({ max: 10 }),
    /* appMsP95PerMove — the app JS charged to one move, 95th percentile: no single move may take the whole frame
       (16.7 ms) by itself — that move's frame is lost whatever the renderer does. Forced layout is inside it. */
    appMsP95PerMove: Object.freeze({ max: 16.7 }),
  }),
  /* recorded and printed, never judged: they measure the renderer as much as the app (see above) */
  recorded: Object.freeze(['fps', 'missedVsyncPct', 'worstFrameMs', 'latP95', 'over16_7Pct', 'rectPerMove', 'stylePerMove', 'forcedLayoutMsPerMove', 'styleLayoutMsPerMove', 'appMsPerMove']),
});
/* One phase's numbers against SMOOTHNESS. Pure. `unmeasured` lists the limits whose number is absent —
   absent is not a pass (a phase that drew no frame has no fps, and that is not 60). */
export function judgeSmoothness(phase, x, S = SMOOTHNESS) {
  const over = [], unmeasured = [];
  for (const [k, lim] of Object.entries(S.limits)) {
    const v = x ? x[k] : null;
    if (v == null || !Number.isFinite(Number(v))) { unmeasured.push(k); continue; }
    if (lim.max != null && v > lim.max) over.push({ phase, metric: k, value: v, limit: `≤ ${lim.max}` });
    if (lim.min != null && v < lim.min) over.push({ phase, metric: k, value: v, limit: `≥ ${lim.min}` });
  }
  return { over, unmeasured };
}
/* Is a recorded profile the one SMOOTHNESS is about? Returns the fields that differ (empty when it is). */
export function profileGaps(p, S = SMOOTHNESS) {
  const out = [];
  for (const [k, want] of Object.entries(S.profile)) if (!p || p[k] !== want) out.push(`${k}=${p ? p[k] : '(none)'} (the limits are for ${k}=${want})`);
  return out;
}
/* WHO IS THE AUTHORITY. The pass/fail is taken from a measurement on GitHub's runner
   (.github/workflows/mobile-smoothness.yml → ledger section `interactionRunner`, profile.host 'github-actions').
   MEASURED 2026-12-03: on the development machine, shared with other sessions' builds, the same code's pan-touch
   median moved between 7.1 % and 47.7 % missed vsync from one run to the next — a verdict from there is a verdict
   about the machine. The runner is one quiet VM per job. Its renderer is software (SwiftShader: no GPU), which
   the record states (`profile.renderer`); the limits are the phone's, and are not loosened for it.
   The local section `interaction` is kept for ATTRIBUTION (which function costs what) and is never judged. */
export const RUNNER_SECTION = 'interactionRunner';
export const LOCAL_SECTION = 'interaction';
export const RUNNER_HOST = 'github-actions';
const phoneInputs = ['index.html', 'sw.js', 'manifest.webmanifest', '.nvmrc', 'js', 'css', 'src', 'assets', 'data', 'data-assets.json',
  'public', 'package.json', 'package-lock.json', 'vite.config.js', 'scripts/mobile-trace.mjs',
  'scripts/smoothness-check.mjs', 'scripts/trace-probe.js', '.github/workflows/mobile-smoothness.yml'];

export function phoneInputFingerprint(head = 'HEAD') {
  return createHash('sha256').update(execFileSync('git', ['ls-tree', '-z', head, '--', ...phoneInputs])).digest('hex');
}
/* The verdict on the committed record. Pure (head is passed in). errors → red; notes → said. `complete` is true only
   when every finger phase was measured on every limit: an absent phase or metric is NOT OBSERVED, which is not a
   pass (.agents/rules/one-pass-or-a-reason.md §5), so the CLI fails on it too. */
export function judgePhoneLedger(L, head, S = SMOOTHNESS, fingerprint) {
  const errors = [], notes = [];
  const I = L && L[RUNNER_SECTION];
  if (L && L[LOCAL_SECTION] && L[LOCAL_SECTION].phases) {
    const Lo = L[LOCAL_SECTION];
    notes.push(`phone smoothness: the local record (${Lo.commit}, ${Lo.measuredAt}) is for attribution only and is not judged — the verdict is the runner's`);
  }
  if (!I || !I.phases) {
    notes.push('phone smoothness: NOT MEASURED ON THE RUNNER — tests/perf-phone-ledger.json has no `' + RUNNER_SECTION + '` record. Nothing here says the finger phases are smooth; measure: gh workflow run mobile-smoothness.yml --ref <branch>, then copy the ledger from its artifact');
    return { errors, notes, observed: false, complete: false, current: false };
  }
  const gaps = profileGaps(I.profile, S);
  if (I.profile && I.profile.host !== RUNNER_HOST) gaps.push(`host=${I.profile.host} (the verdict is taken on host=${RUNNER_HOST})`);
  if (gaps.length) {
    notes.push(`phone smoothness: NOT JUDGED — the runner record is not of the phone profile: ${gaps.join(', ')}`);
    return { errors, notes, observed: false, complete: false, current: false };
  }
  let complete = true;
  const where = `record ${I.commit}, ${I.measuredAt}, ${I.profile.renderer || 'renderer not stated'}`;
  for (const p of S.phases) {
    const { over, unmeasured } = judgeSmoothness(p, I.phases[p], S);
    for (const o of over) errors.push(`phone smoothness: ${o.phase} ${o.metric} ${o.value} — the limit is ${o.limit} (SMOOTHNESS in scripts/smoothness-check.mjs; ${where})`);
    if (!I.phases[p] || unmeasured.length) complete = false;
    if (!I.phases[p]) notes.push(`phone smoothness: ${p} is absent from the record — not measured, not passed`);
    else if (unmeasured.length) notes.push(`phone smoothness: ${p} has no ${unmeasured.join(' / ')} in the record — those limits were not observed`);
  }
  const short = (c) => String(c || '').replace(/\+uncommitted$/, '');
  const current = Boolean(I.commit && !I.commit.endsWith('+uncommitted') &&
    (I.inputFingerprint && fingerprint ? I.inputFingerprint === fingerprint : head?.startsWith(short(I.commit))));
  if (!head) notes.push(`phone smoothness: which commit this checkout is cannot be known — the record is of ${I.commit} (${I.measuredAt})`);
  else if (!current) {
    notes.push(`phone smoothness: the record is of ${I.commit || '(no commit)'} (${I.measuredAt}), not of this tree (${head.slice(0, 9)}) — it is judged as the latest observation; this tree's own smoothness is measured by .github/workflows/mobile-smoothness.yml`);
  }
  return { errors, notes, observed: true, complete, current };
}

/* ── the gate ── guarded: tests import the functions above without running it */
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const L = readPhoneLedger();
  let head = null;
  try { head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { head = null; }
  const { errors, notes, observed, complete, current } = judgePhoneLedger(L, head, SMOOTHNESS, head ? phoneInputFingerprint() : undefined);
  console.log(`\nIntMap · phone smoothness (limits: ${Object.entries(SMOOTHNESS.limits).map(([k, l]) => `${k} ${l.max != null ? '≤ ' + l.max : '≥ ' + l.min}`).join(' · ')})`);
  for (const [sec, what] of [[RUNNER_SECTION, 'runner — judged'], [LOCAL_SECTION, 'local — attribution only']]) {
    const I = L && L[sec];
    if (!I || !I.phases) continue;
    console.log(`  ${what} · ${I.commit} · ${I.measuredAt} · ${I.profile ? [I.profile.host, I.profile.renderer, 'cpu ×' + I.profile.cpu, (I.profile.reps || '?') + ' reps'].filter(Boolean).join(' · ') : '(no profile)'}`);
    for (const p of SMOOTHNESS.phases) {
      const x = I.phases[p];
      if (!x) { console.log(`    ${p}: absent`); continue; }
      const { over: v, unmeasured: um } = judgeSmoothness(p, x);
      console.log(`    ${p.padEnd(16)} main ${x.mainMsPerMove ?? '—'} ms/move · app JS p95 ${x.appMsP95PerMove ?? '—'} ms/move │ recorded: fps ${x.fps} · missed vsync ${x.missedVsyncPct}% · worst ${x.worstFrameMs} ms · lat p95 ${x.latP95 ?? '—'} ms${v.length ? '   OVER: ' + v.map((o) => o.metric + ' ' + o.limit).join(', ') : um.length ? '   UNMEASURED: ' + um.join(', ') : '   within'}`);
    }
  }
  for (const n of notes) console.log('\n  ' + n);
  if (errors.length) {
    console.error(`\ncheck:smoothness FAILED — ${errors.length} limit(s) over:`);
    for (const e of errors) console.error('  · ' + e);
    process.exit(1);
  }
  if (!observed || !complete) {
    console.error('\ncheck:smoothness FAILED — NOT OBSERVED (see above). A phase or limit nobody measured is not a pass.\n');
    process.exit(1);
  }
  if (process.argv.includes('--require-current') && !current) {
    console.error('\ncheck:smoothness FAILED — there is no measurement of these runtime inputs.');
    process.exit(1);
  }
  console.log(current ? '\ncheck:smoothness: the current runtime inputs passed all finger phase limits.\n'
    : '\ncheck:smoothness: the historical measurement passed all finger phase limits.\n');
}
