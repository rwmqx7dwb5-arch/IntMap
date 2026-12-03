/* ============================================================================
 *  (mobile-smoothness-gate) the phone's finger phases are JUDGED, not only printed
 *  (scripts/perf-budget.mjs SMOOTHNESS / judgePhoneLedger, scripts/mobile-trace.mjs)
 * ----------------------------------------------------------------------------
 *  Until 2026-12-03 tests/perf-phone-ledger.json was «a record, not a gate»: the record of 2026-10-02
 *  said a finger pan ran at 44.6 fps with 19.9 % of its frames missing a vsync and a worst frame of 83 ms,
 *  every check:perf printed it, and nothing was obliged to act on it.
 *
 *   ① a record over a limit is RED (an error), one metric and one phase at a time, both directions (max / min)
 *   ② a record inside every limit is not red, and IS observed
 *   ③ no record / no interaction section / a phase or a metric missing is SAID — never a pass, never red
 *   ④ a record of another profile (CPU ×1, webkit, desktop) is not judged against the phone's limits, and says so
 *   ⑤ a record of another commit (or of an uncommitted tree) is judged AND says it is not this tree's
 *   ⑥ the limits live in one place: mobile-trace.mjs and check:perf import the same SMOOTHNESS, and
 *     neither file restates a number of it
 *   ⑦ the frame arithmetic the record is made of: phaseOf's missedVsyncPct / worstFrameMs / histogram
 *   ⑧ the ledger's own note no longer says «NOT a gate», and the instruments' documentation agrees
 *   ⑨ check:perf's main() is wired to the judgement (an error from it is an error of the run)
 * ==========================================================================*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeOnly } from '../scripts/code-only.mjs';
import { SMOOTHNESS, judgeSmoothness, judgePhoneLedger, profileGaps, readPhoneLedger, writePhoneLedger } from '../scripts/perf-budget.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const PROFILE = { ...SMOOTHNESS.profile, reps: 3 };
/* a phase exactly on every limit — a limit is inclusive */
const atLimit = () => {
  const x = {};
  for (const [k, l] of Object.entries(SMOOTHNESS.limits)) x[k] = l.max != null ? l.max : l.min;
  return x;
};
const record = (phases, extra = {}) => ({ interaction: { measuredAt: '2026-12-03', commit: 'abc1234', profile: PROFILE, phases, ...extra } });
const allPhases = (f) => Object.fromEntries(SMOOTHNESS.phases.map((p) => [p, f(p)]));

test('mobile-smoothness-gate ① a record over a limit is red — every limit, both directions', () => {
  assert.ok(Object.keys(SMOOTHNESS.limits).length >= 3, 'the limits exist');
  for (const [k, l] of Object.entries(SMOOTHNESS.limits)) {
    for (const p of SMOOTHNESS.phases) {
      const bad = atLimit();
      bad[k] = l.max != null ? l.max + 0.1 : l.min - 0.1;
      const L = record(allPhases((q) => (q === p ? bad : atLimit())));
      const v = judgePhoneLedger(L, 'abc1234ffff');
      assert.equal(v.errors.length, 1, `${p} ${k} over its limit is exactly one error: ${JSON.stringify(v.errors)}`);
      assert.match(v.errors[0], new RegExp(`${p} ${k}`));
    }
  }
  /* the record that started this: 2026-10-02's pan-touch */
  const v = judgeSmoothness('pan-touch', { fps: 44.6, over16_7Pct: 61.4, missedVsyncPct: 19.9, worstFrameMs: 83.4, latP95: 34.9 });
  assert.deepEqual(v.over.map((o) => o.metric).sort(), ['fps', 'latP95', 'missedVsyncPct', 'worstFrameMs']);
});

test('mobile-smoothness-gate ② a record inside every limit is green and observed', () => {
  const v = judgePhoneLedger(record(allPhases(atLimit)), 'abc1234ffff');
  assert.deepEqual(v.errors, []);
  assert.equal(v.observed, true);
  assert.deepEqual(v.notes, [], 'a record of this very commit, complete, has nothing to say');
});

test('mobile-smoothness-gate ③ no record / a missing phase / a missing metric is said, not passed', () => {
  for (const L of [null, {}, { boot: {} }, { interaction: { profile: PROFILE } }]) {
    const v = judgePhoneLedger(L, 'abc1234');
    assert.deepEqual(v.errors, []);
    assert.equal(v.observed, false, 'nothing observed is not observed');
    assert.match(v.notes.join('\n'), /NOT MEASURED/);
  }
  const phases = allPhases(atLimit);
  delete phases['pinch-touch'];
  delete phases['pan-touch'].latP95;
  const v = judgePhoneLedger(record(phases), 'abc1234');
  assert.deepEqual(v.errors, []);
  assert.match(v.notes.join('\n'), /pinch-touch is absent from the record — not measured, not passed/);
  assert.match(v.notes.join('\n'), /pan-touch has no latP95/);
  /* a null number is not a passing number */
  assert.deepEqual(judgeSmoothness('pan-touch', { fps: null }).over, []);
  assert.ok(judgeSmoothness('pan-touch', { fps: null }).unmeasured.includes('fps'));
});

test('mobile-smoothness-gate ④ another profile is not judged against the phone limits, and says so', () => {
  const bad = allPhases(() => ({ fps: 10, missedVsyncPct: 90, worstFrameMs: 500, latP95: 300 }));
  for (const profile of [{ ...PROFILE, cpu: 1 }, { ...PROFILE, engine: 'webkit' }, { ...PROFILE, viewport: '1440x900' }, null]) {
    const v = judgePhoneLedger({ interaction: { measuredAt: 'x', commit: 'abc1234', profile, phases: bad } }, 'abc1234');
    assert.deepEqual(v.errors, []);
    assert.equal(v.observed, false);
    assert.match(v.notes.join('\n'), /NOT JUDGED — the interaction record is not of the phone profile/);
  }
  assert.deepEqual(profileGaps(SMOOTHNESS.profile), []);
  assert.equal(profileGaps({ ...SMOOTHNESS.profile, cpu: 1 }).length, 1);
});

test('mobile-smoothness-gate ⑤ a record of another tree is judged and says it is another tree', () => {
  const over = allPhases(() => ({ ...atLimit(), missedVsyncPct: 40 }));
  for (const commit of ['0000000', 'abc1234+uncommitted']) {
    const v = judgePhoneLedger(record(over, { commit }), 'abc1234ffff');
    assert.equal(v.errors.length, SMOOTHNESS.phases.length, 'staleness does not excuse the record');
    assert.match(v.notes.join('\n'), /not of this tree/);
  }
  const v = judgePhoneLedger(record(allPhases(atLimit)), null);
  assert.match(v.notes.join('\n'), /cannot be known/);
});

test('mobile-smoothness-gate ⑥ one set of limits: both judges import SMOOTHNESS and restate none of it', () => {
  const trace = src('scripts/mobile-trace.mjs');
  assert.match(trace, /SMOOTHNESS, judgeSmoothness, profileGaps, writePhoneLedger \} = await import\('\.\/perf-budget\.mjs'\)/);
  assert.match(trace, /process\.exitCode = 1/, 'mobile-trace states the verdict as its exit code');
  const code = codeOnly(trace);
  for (const [k] of Object.entries(SMOOTHNESS.limits)) {
    assert.doesNotMatch(code, new RegExp(`${k}\\s*[<>]=?\\s*\\d`), `mobile-trace.mjs compares ${k} against a number of its own`);
  }
  /* the phases judged are the phases the trace drives by a finger */
  for (const p of SMOOTHNESS.phases) assert.match(trace, new RegExp(`touched\\('${p}'`));
});

test('mobile-smoothness-gate ⑦ the frame arithmetic: missed vsync is > 25 ms, the histogram partitions the frames', async () => {
  const { phaseOf } = await import('../scripts/mobile-trace.mjs');
  const snapA = { t: 0, self: {}, calls: {}, lat: {}, busy: 0, blocking: 0, gap50: 0, gap100: 0 };
  const snapB = { ...snapA, t: 1000 };
  const frames = [16.6, 16.8, 16.7, 24.9, 25.1, 33.3, 49, 51, 16.6, 16.7];
  const r = phaseOf(snapA, snapB, frames);
  assert.equal(r.missedVsyncPct, 40, '25.1, 33.3, 49 and 51 repeated a refresh; 24.9 did not');
  assert.equal(r.over16_7Pct, 60);
  const h = r.frameHist;
  assert.equal(h.le16_7 + h.to25 + h.to34 + h.to50 + h.over50, frames.length);
  assert.deepEqual(h, { le16_7: 4, to25: 2, to34: 2, to50: 1, over50: 1 });
  /* --no-ping: busy and blocking were not measured, and are not 0 */
  const off = phaseOf({ ...snapA, pingOff: true }, { ...snapB, pingOff: true }, frames);
  assert.equal(off.busyMs, null);
  assert.equal(off.blockingMs, null);
});

test('mobile-smoothness-gate ⑧ nothing calls the phone ledger «not a gate» any more', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mobile-smoothness-gate-'));
  try {
    const p = join(dir, 'ledger.json');
    writePhoneLedger('interaction', { profile: PROFILE, phases: {} }, p);
    const L = readPhoneLedger(p);
    assert.doesNotMatch(L._, /not a gate/i);
    assert.match(L._, /JUDGED/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.doesNotMatch(readPhoneLedger()._, /not a gate/i, 'the committed ledger\'s note');
  for (const rel of ['scripts/mobile-trace.mjs', 'scripts/perf-budget.mjs']) {
    assert.doesNotMatch(src(rel), /a record, not a gate|NOT a gate \(needs a GPU|never judged there|recorded and printed — never judged/, rel);
  }
  assert.doesNotMatch(src('docs/FILES.md'), /記録\*\*として印字だけする（門ではない）|check:perf` が印字する記録で、門ではない/);
  assert.doesNotMatch(src('docs/TESTING.md'), /They are a RECORD: they\s+need a GPU/);
});

test('mobile-smoothness-gate ⑨ check:perf main() turns the judgement into its own errors', () => {
  const pb = src('scripts/perf-budget.mjs');
  const main = pb.slice(pb.indexOf('function main()'), pb.indexOf('const argOf'));
  assert.match(main, /const phone = judgePhoneLedger\(/);
  assert.match(main, /errors\.push\(\.\.\.phone\.errors\)/);
  assert.ok(main.indexOf('errors.push(...phone.errors)') < main.indexOf('if (errors.length)'), 'pushed before the verdict');
  assert.match(main, /phone\.observed \?/, 'an unobserved phone half is not reported as «within budget»');
});

/* ⑩ THE TWO CAUSES THE GATE FOUND (measured 2026-12-03 with --attribute and a frame-register trace, phone profile):
   a legend BODY rewrite re-placed the whole legend column, and every placement is a ≤600-element obstacle scan
   (getComputedStyle + getBoundingClientRect each). The body's only effect on the column is its size, which the
   legend ResizeObserver answers (tests/layer-world-packs-checks.test.mjs holds that observer). */
test('mobile-smoothness-gate ⑩ a legend body rewrite does not re-place the legend column', () => {
  const w = codeOnly(src('js/weather.js'));
  const i = w.indexOf('window._renderWindLegendBody=function');
  assert.ok(i > 0, 'the wind legend renderer is no longer where this check reads it');
  const body = w.slice(i, w.indexOf('bus.on(', i));
  assert.doesNotMatch(body, /_tileLegends/, 'the wind legend body re-render asks for a whole-column placement again');
  const r = codeOnly(src('js/world-packs-rows.js'));
  const open = r.slice(r.indexOf('open(bodyHTML){'), r.indexOf('body(){', r.indexOf('open(bodyHTML){')));
  assert.match(open, /key=layers\(\)\.join\(','\)\+' '\+names\(\)\.join\(''\)/);
  assert.doesNotMatch(open, /key=[^;]*bodyHTML/, 'the panel key names the body again — every text change re-places the column');
});
