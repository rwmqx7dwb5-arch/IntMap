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
 *  ⚠ NOT YET A REQUIRED CI GATE: scripts/gate-universe.mjs NOT_YET_REQUIRED says why and when that ends.
 *  Measured by scripts/mobile-trace.mjs (which exits 1 on the same limits), on GitHub's runner by
 *  .github/workflows/mobile-smoothness.yml. docs/TESTING.md «Gating: the phone's smoothness under a finger».
 * ==========================================================================*/
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPhoneLedger } from './perf-budget.mjs';

/* ══ (mobile-smoothness-gate) THE LIMITS A FINGER-DRIVEN PHASE IS HELD TO — THE ONE PLACE THEY ARE WRITTEN ═══
   Read by scripts/mobile-trace.mjs (exit 1 on the run it just measured) and by this file's CLI, `npm run
   check:smoothness` (red on the committed runner record). Each limit states the three things .agents/rules/no-ad-hoc-hardcoding.md §4 asks for.
   ⚠ THE PROFILE IS PART OF THE LIMIT. These numbers are about 390×844 · DPR 3 · iPhone UA · Chromium · CPU ×4 ·
   replayed bytes; a record taken on any other profile is not judged against them — it is said to be another
   profile (and mobile-trace.mjs refuses to write one into the ledger).
   Perceptual basis, shared by all rows: a 60 Hz panel refreshes every 16.7 ms, so a frame interval past
   1.5 periods (25 ms) means the same picture was shown twice — under a moving finger the map stops for a
   refresh and then jumps, which is what reads as 「カクつく」.
   OBSERVED (2026-12-03, a370b1bf7 + this change's instruments, 3 reps, the machine shared with other sessions —
   Windows CPU load 91 % across 22 logical processors while it ran): pan-touch missedVsync 46.9 / 47.7 / 48.5 %,
   fps 27.5 / 30.8 / 35.3, worst 100–300 ms, lat p95 33.3–49.8 ms; pinch-touch missedVsync 55.7–66.1 %,
   lat p95 72–84 ms; pan-alerts-city missedVsync 89.9–98.5 %, fps 12.5–14.9.
   ⚠ AND THE SAME CODE, MEASURED AGAIN THE SAME MORNING, GAVE pan-touch missedVsync 7.1 / 23.5 / 7.1 % (median 7.1)
   and, with --no-ping, 49.4 / 27.9 / 29.8 % (median 29.8) — pan-touch runs before any layer this change touched,
   so that spread is the shared machine, not the app. Between runs the median moved by up to 40 points while the
   other sessions' builds came and went. That is why the judged number is the MEDIAN of the reps (one rep that
   shared the CPU with a build does not decide), and why every limit below is placed by perception rather than
   fitted to a run: a limit fitted to this noise would assert nothing. A run on a busy machine can be RED when a
   quiet one would not be; it cannot be green when the app stutters on a quiet one (load only adds frame time).
   The 2026-10-02 record (pan-touch 44.6 fps, 19.9 % missed, worst 83 ms) is the same profile.
   ⚠ `over16_7Pct` is recorded and printed and NOT limited: it counts every interval past 16.7 ms, including
   the 16.7–25 ms jitter of frames that still met the next refresh (13 % of pan-touch's frames above), so it
   cannot tell a smooth run on a jittery clock from a stuttering one; `missedVsyncPct` can. */
export const SMOOTHNESS = Object.freeze({
  profile: Object.freeze({ viewport: '390x844', dpr: 3, ua: 'iPhone', cpu: 4, engine: 'chromium' }),
  phases: Object.freeze(['pan-touch', 'pinch-touch', 'pan-alerts-city']),
  limits: Object.freeze({
    /* missedVsyncPct — the share of frames longer than 25 ms (a repeated refresh).
       observation: OBSERVED above. perception: an isolated repeat during a drag is not seen; a
       repeat several times a second is seen as judder. 5 % at 60 Hz is three repeats per second.
       lapses when: the panel rate this profile emulates is not 60 Hz, or the 25 ms cut in mobile-trace.mjs
       phaseOf() moves. canonical: here. */
    missedVsyncPct: Object.freeze({ max: 5 }),
    /* worstFrameMs — the 99th-percentile frame interval (phaseOf's `worstFrameMs`).
       perception: 50 ms is three refreshes and the W3C Long Tasks threshold — a stall a finger feels as a
       hitch (RAIL: input handled within 50 ms). lapses when: the 60 Hz assumption does. canonical: here. */
    worstFrameMs: Object.freeze({ max: 50 }),
    /* latP95 — touchmove → the animation frame that answers it, 95th percentile.
       With a free main thread this is at most one period (16.7 ms); past two periods (33.4 ms) the map is
       a whole refresh behind the finger on one move in twenty — 「指に付いてこない」.
       lapses when: the 60 Hz assumption does, or touchMetersOn() stops timing from the capture-phase
       touchmove. canonical: here. */
    latP95: Object.freeze({ max: 33.4 }),
    /* fps — the mean frame rate. 55 fps is a mean interval of 18.2 ms, i.e. on average one frame in ten
       lost; below it the motion is visibly coarser than the panel. lapses when: the 60 Hz assumption does.
       canonical: here. */
    fps: Object.freeze({ min: 55 }),
  }),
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
/* The verdict on the committed record. Pure (head is passed in). errors → red; notes → said. `complete` is true only
   when every finger phase was measured on every limit: an absent phase or metric is NOT OBSERVED, which is not a
   pass (.agents/rules/one-pass-or-a-reason.md §5), so the CLI fails on it too. */
export function judgePhoneLedger(L, head, S = SMOOTHNESS) {
  const errors = [], notes = [];
  const I = L && L[RUNNER_SECTION];
  if (L && L[LOCAL_SECTION] && L[LOCAL_SECTION].phases) {
    const Lo = L[LOCAL_SECTION];
    notes.push(`phone smoothness: the local record (${Lo.commit}, ${Lo.measuredAt}) is for attribution only and is not judged — the verdict is the runner's`);
  }
  if (!I || !I.phases) {
    notes.push('phone smoothness: NOT MEASURED ON THE RUNNER — tests/perf-phone-ledger.json has no `' + RUNNER_SECTION + '` record. Nothing here says the finger phases are smooth; measure: gh workflow run mobile-smoothness.yml --ref <branch>, then copy the ledger from its artifact');
    return { errors, notes, observed: false, complete: false };
  }
  const gaps = profileGaps(I.profile, S);
  if (I.profile && I.profile.host !== RUNNER_HOST) gaps.push(`host=${I.profile.host} (the verdict is taken on host=${RUNNER_HOST})`);
  if (gaps.length) {
    notes.push(`phone smoothness: NOT JUDGED — the runner record is not of the phone profile: ${gaps.join(', ')}`);
    return { errors, notes, observed: false, complete: false };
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
  if (!head) notes.push(`phone smoothness: which commit this checkout is cannot be known — the record is of ${I.commit} (${I.measuredAt})`);
  else if (!I.commit || !head.startsWith(short(I.commit)) || /\+uncommitted$/.test(I.commit || '')) {
    notes.push(`phone smoothness: the record is of ${I.commit || '(no commit)'} (${I.measuredAt}), not of this tree (${head.slice(0, 9)}) — it is judged as the latest observation; this tree's own smoothness is measured by .github/workflows/mobile-smoothness.yml`);
  }
  return { errors, notes, observed: true, complete };
}

/* ── the gate ── guarded: tests import the functions above without running it */
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const L = readPhoneLedger();
  let head = null;
  try { head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { head = null; }
  const { errors, notes, observed, complete } = judgePhoneLedger(L, head);
  console.log(`\nIntMap · phone smoothness (limits: ${Object.entries(SMOOTHNESS.limits).map(([k, l]) => `${k} ${l.max != null ? '≤ ' + l.max : '≥ ' + l.min}`).join(' · ')})`);
  for (const [sec, what] of [[RUNNER_SECTION, 'runner — judged'], [LOCAL_SECTION, 'local — attribution only']]) {
    const I = L && L[sec];
    if (!I || !I.phases) continue;
    console.log(`  ${what} · ${I.commit} · ${I.measuredAt} · ${I.profile ? [I.profile.host, I.profile.renderer, 'cpu ×' + I.profile.cpu, (I.profile.reps || '?') + ' reps'].filter(Boolean).join(' · ') : '(no profile)'}`);
    for (const p of SMOOTHNESS.phases) {
      const x = I.phases[p];
      if (!x) { console.log(`    ${p}: absent`); continue; }
      const v = judgeSmoothness(p, x).over;
      console.log(`    ${p.padEnd(16)} fps ${x.fps} · missed vsync ${x.missedVsyncPct}% · worst ${x.worstFrameMs} ms · lat p95 ${x.latP95 ?? '—'} ms${v.length ? '   OVER: ' + v.map((o) => o.metric + ' ' + o.limit).join(', ') : '   within'}`);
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
  console.log('\ncheck:smoothness: every finger phase was measured and is inside its limits.\n');
}
