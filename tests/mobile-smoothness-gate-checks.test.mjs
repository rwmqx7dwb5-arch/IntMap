/* ============================================================================
 *  (mobile-smoothness-gate) the phone's finger phases are JUDGED, not only printed
 *  (scripts/smoothness-check.mjs SMOOTHNESS / judgePhoneLedger = npm run check:smoothness, scripts/mobile-trace.mjs,
 *   scripts/gate-universe.mjs NOT_YET_REQUIRED, .github/workflows/mobile-smoothness.yml)
 * ----------------------------------------------------------------------------
 *  Until 2026-12-03 tests/perf-phone-ledger.json was «a record, not a gate»: the record of 2026-10-02
 *  said a finger pan ran at 44.6 fps with 19.9 % of its frames missing a vsync and a worst frame of 83 ms,
 *  every check:perf printed it, and nothing was obliged to act on it.
 *
 *   ① a record over a limit is RED (an error), one metric and one phase at a time, both directions (max / min)
 *   ② a record inside every limit is not red, and IS observed
 *   ③ no runner record / a phase or a metric missing is SAID — never a pass, never red; the local record is
 *     attribution and is never judged, however far over it is
 *   ④ a record of another profile (CPU ×1, webkit, desktop) or of another host is not judged, and says so
 *   ⑤ a record of another commit (or of an uncommitted tree) is judged AND says it is not this tree's
 *   ⑥ the limits live in one place: mobile-trace.mjs imports SMOOTHNESS from smoothness-check.mjs and restates
 *     none of it; the runner writes `interactionRunner`, anywhere else `interaction`
 *   ⑦ the frame arithmetic the record is made of: phaseOf's missedVsyncPct / worstFrameMs / histogram
 *   ⑧ the ledger's own note no longer says «NOT a gate», and the instruments' documentation agrees
 *   ⑨ check:smoothness is declared, exits 1 on an over record, and is NOT_YET_REQUIRED with a reason and a removal
 *     condition — both runners say its red instead of turning it into theirs; check:perf no longer judges
 *   ⑪ the runner workflow: dispatch only, records then replays, --ledger + --summary, artifact, no write access
 * ==========================================================================*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { codeOnly } from '../scripts/code-only.mjs';
import { readPhoneLedger, writePhoneLedger } from '../scripts/perf-budget.mjs';
import { SMOOTHNESS, judgeSmoothness, judgePhoneLedger, profileGaps, RUNNER_SECTION, LOCAL_SECTION, RUNNER_HOST } from '../scripts/smoothness-check.mjs';
import { NOT_YET_REQUIRED, isRequired, declaredGates } from '../scripts/gate-universe.mjs';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const PROFILE = { ...SMOOTHNESS.profile, host: RUNNER_HOST, renderer: 'SwiftShader', software: true, reps: 3 };
/* a phase exactly on every limit — a limit is inclusive */
const atLimit = () => {
  const x = {};
  for (const [k, l] of Object.entries(SMOOTHNESS.limits)) x[k] = l.max != null ? l.max : l.min;
  return x;
};
const record = (phases, extra = {}) => ({ [RUNNER_SECTION]: { measuredAt: '2026-12-03', commit: 'abc1234', profile: PROFILE, phases, ...extra } });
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
  for (const L of [null, {}, { boot: {} }, { [RUNNER_SECTION]: { profile: PROFILE } }]) {
    const v = judgePhoneLedger(L, 'abc1234');
    assert.deepEqual(v.errors, []);
    assert.equal(v.observed, false, 'nothing observed is not observed');
    assert.match(v.notes.join('\n'), /NOT MEASURED ON THE RUNNER/);
  }
  /* the local record is attribution: never judged, however far over, and said to be so */
  const local = { [LOCAL_SECTION]: { measuredAt: 'x', commit: 'abc1234', profile: { ...PROFILE, host: 'local' }, phases: allPhases(() => ({ fps: 10, missedVsyncPct: 90, worstFrameMs: 500, latP95: 300 })) } };
  const lv = judgePhoneLedger(local, 'abc1234');
  assert.deepEqual(lv.errors, []);
  assert.equal(lv.observed, false);
  assert.match(lv.notes.join('\n'), /attribution only and is not judged/);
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
  for (const profile of [{ ...PROFILE, cpu: 1 }, { ...PROFILE, engine: 'webkit' }, { ...PROFILE, viewport: '1440x900' }, { ...PROFILE, host: 'local' }, null]) {
    const v = judgePhoneLedger({ [RUNNER_SECTION]: { measuredAt: 'x', commit: 'abc1234', profile, phases: bad } }, 'abc1234');
    assert.deepEqual(v.errors, []);
    assert.equal(v.observed, false);
    assert.match(v.notes.join('\n'), /NOT JUDGED — the runner record is not of the phone profile/);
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
  assert.match(trace, /SMOOTHNESS, judgeSmoothness, profileGaps, RUNNER_SECTION, LOCAL_SECTION, RUNNER_HOST \} = await import\('\.\/smoothness-check\.mjs'\)/);
  assert.match(trace, /const sec = runProfile\.host === RUNNER_HOST \? RUNNER_SECTION : LOCAL_SECTION;/, 'the runner writes the judged section, anything else the attribution one');
  assert.match(trace, /host: process\.env\.GITHUB_ACTIONS === 'true' \? RUNNER_HOST : 'local'/);
  assert.match(trace, /UNMASKED_RENDERER_WEBGL/, 'the record states what drew the frames');
  assert.doesNotMatch(codeOnly(src('scripts/perf-budget.mjs')), /\b(judgeSmoothness|judgePhoneLedger)\(|from '\.\/smoothness-check/, 'check:perf judges the finger phases again');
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
    assert.match(L._, /JUDGED by npm run check:smoothness/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.doesNotMatch(readPhoneLedger()._, /not a gate/i, 'the committed ledger\'s note');
  for (const rel of ['scripts/mobile-trace.mjs', 'scripts/perf-budget.mjs', 'scripts/smoothness-check.mjs']) {
    assert.doesNotMatch(src(rel), /a record, not a gate|NOT a gate \(needs a GPU|never judged there|recorded and printed — never judged/, rel);
  }
  assert.doesNotMatch(src('docs/FILES.md'), /記録\*\*として印字だけする（門ではない）|check:perf` が印字する記録で、門ではない/);
  assert.doesNotMatch(src('docs/TESTING.md'), /They are a RECORD: they\s+need a GPU/);
});

test('mobile-smoothness-gate ⑨ check:smoothness is declared, red on an over record, and not yet required — said, with its end', () => {
  const pkg = JSON.parse(src('package.json'));
  assert.equal(pkg.scripts['check:smoothness'], 'node scripts/smoothness-check.mjs');
  assert.ok(declaredGates().includes('check:smoothness'));
  assert.match(src('.agents/rules/execution-strategy.md'), /\| [^|]+ \| `npm run check:smoothness` \|/, 'the gate table (execution-strategy.md §4) names it');
  /* NOT_YET_REQUIRED is a table of reasons: every entry a declared gate, with a reason and a removal condition */
  for (const [g, why] of Object.entries(NOT_YET_REQUIRED)) {
    assert.ok(declaredGates().includes(g), `NOT_YET_REQUIRED names ${g}, which package.json does not declare`);
    assert.match(String(why), /REMOVE WHEN:/, `${g} is not yet required without saying when that ends`);
    assert.equal(isRequired(g), false);
  }
  assert.equal(isRequired('check:perf'), true);
  /* both runners say a NOT_YET_REQUIRED red instead of turning it into theirs */
  assert.match(src('scripts/ci-gates.mjs'), /\(isRequired\(g\) \? failed : notYet\)\.push\(g\)/);
  assert.match(src('scripts/ci-gates.mjs'), /for \(const g of notYet\) console\.log\(/);
  assert.match(src('scripts/test-parallel.mjs'), /code !== 0 && required === false/);
  /* the CLI's rule, end to end: over a limit — exit 1; nothing measured, or a phase missing — exit 1 (NOT OBSERVED is not a pass); complete and inside — exit 0 */
  const dir = mkdtempSync(join(tmpdir(), 'mobile-smoothness-cli-'));
  try {
    const run = (ledger) => {
      const p = join(dir, 'ledger.json'); writeFileSync(p, JSON.stringify(ledger));
      return spawnSync(process.execPath, ['-e', `import('${new URL('../scripts/smoothness-check.mjs', import.meta.url).href}').then(m=>{const L=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const v=m.judgePhoneLedger(L,'abc1234');process.exit(v.errors.length||!v.observed||!v.complete?1:0)})`, p], { encoding: 'utf8' });
    };
    assert.equal(run(record(allPhases(() => ({ ...atLimit(), fps: 20 })))).status, 1);
    assert.equal(run(record(allPhases(atLimit))).status, 0);
    assert.equal(run({}).status, 1, 'no runner record is not a pass');
    const partial = record(allPhases(atLimit)); const first = Object.keys(partial.interactionRunner.phases)[0]; delete partial.interactionRunner.phases[first];
    assert.equal(run(partial).status, 1, 'a phase nobody measured is not a pass');
    assert.match(src('scripts/smoothness-check.mjs'), /if \(!observed \|\| !complete\) \{[\s\S]{0,200}process\.exit\(1\)/, 'the CLI fails on NOT OBSERVED');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  /* check:perf prints the ledger and leaves the verdict */
  const pb = src('scripts/perf-budget.mjs');
  const main = pb.slice(pb.indexOf('function main()'), pb.indexOf('const argOf'));
  assert.doesNotMatch(main, /judgePhoneLedger|phone\.errors/);
  assert.match(main, /judged by npm run check:smoothness/);
});

test('mobile-smoothness-gate ⑪ the runner workflow measures, records then replays, and writes nothing to the repository', () => {
  const w = src('.github/workflows/mobile-smoothness.yml');
  assert.match(w, /on:\n  workflow_dispatch:/);
  assert.doesNotMatch(w, /\n  (push|pull_request|schedule):/, 'a measurement on every push is not what this job is');
  assert.match(w, /permissions:\n  contents: read/);
  assert.match(w, /mobile-trace\.mjs --cpu 4 --engine chromium --reps 1 --record/, 'the third-party bytes are recorded in the job');
  assert.match(w, /mobile-trace\.mjs --cpu 4 --engine chromium --reps "\$REPS" --ledger/);
  assert.match(w, /--summary mobile-smoothness\.md/);
  assert.match(w, /GITHUB_STEP_SUMMARY/);
  assert.match(w, /tests\/perf-phone-ledger\.json/, 'the ledger with the runner record is in the artifact');
  assert.doesNotMatch(w, /\$\{\{ inputs\.[a-z]+ \}\}[^\n]*\n?[^\n]*node scripts/, 'an input spliced into a script');
  /* no GPU on the runner: the trace asks for SwiftShader there, and says what drew the frames */
  assert.match(src('scripts/mobile-trace.mjs'), /process\.platform === 'linux' \? \['--enable-unsafe-swiftshader'\]/);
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
