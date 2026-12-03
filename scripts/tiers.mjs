/* ============================================================================
 *  IntMap · WHICH TESTS RUN EVERY TIME, AND WHICH RUN NIGHTLY  (#R203)
 * ----------------------------------------------------------------------------
 *  「毎回毎回、テストに時間がかかりすぎ。いい加減にしろ。すべてが長すぎる。明らかにテストが過剰。
 *    ずっと言っているがテスト時間が壊滅的に長いまま変わっていない。大幅に過剰。簡易でいい。
 *    今の時間の1/10以下の時間で全テスト工程を終わらせろ。」
 *
 *  MEASURED BEFORE CHANGING ANYTHING: 56 spec files, 5,123 s of serial browser time — 85.4 minutes,
 *  ~45 minutes of wall clock locally at two workers. One tenth of that is 8.5 minutes of serial
 *  time, and no amount of packing reaches it, because packing only moves work between machines.
 *
 *  #R195 sharded by measured time. #R196 applied the same plan locally. #R197 put a CEILING on the
 *  total (scripts/test-budget.mjs) so the suite could not grow back. Every one of those made the
 *  same suite cheaper to RUN. None of them changed WHAT RUNS EVERY TIME, which is the thing the
 *  instruction is about: the wait before every push is the whole suite, and the whole suite is 85
 *  minutes because 56 rounds each added a file to it.
 *
 *  So the suite is split in two, and the split is DATA (tests/durations.json → `deep`), read here
 *  and nowhere else — the same shape #R186 used for `solo` and for the same reason: the moment a
 *  rule like this is written as a regex in two configs, the two disagree.
 *
 *    · CORE — the gate. Runs on `npm test`, on every PR and on every push.
 *    · DEEP — everything else. Runs on the nightly `schedule`, on `workflow_dispatch` (the button,
 *      pressed on a branch), and locally on `npm run test:deep`. ⚠ AND ON NOTHING ELSE — see below.
 *
 *  ⚠ NOTHING IS DELETED BY BEING DEEP, BUT THE MERGE DOES NOT CATCH IT. Every assertion still runs;
 *  what changed at #R207 is WHO FINDS OUT AND WHEN. #R203 attached this tier to `push` as well and
 *  wrote here that a deep regression surfaces "~15 minutes after the merge"; #R207 measured that
 *  this cost every merge ten of its fourteen minutes and removed it, and `browser-deep` in
 *  .github/workflows/ci.yml has carried
 *      if: github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'
 *  ever since. MEASURED 2026-08-24 on the post-merge run for 7d2e21e (run 32708285103): the deep
 *  shards and `deep-alarm` were BOTH `skipped`. So a deep regression is found by tonight's run, by
 *  the dispatch button, or by `npm run test:deep` before the PR — and by nothing else. That is the
 *  belief this header used to hand a round, and its price is on the record twice: #R400 (the tier
 *  sat red for six consecutive nights) and #R372 追記 (production was the first detector).
 *  ⚠ THIS SENTENCE IS A GATE, NOT A NOTE. `scripts/doc-facts.mjs` (`deep-tier-when`) derives the
 *  trigger set from that `if:` and sweeps the tree for prose that contradicts it, so this cannot
 *  drift away from the workflow again the way it did for the 200 rounds between #R207 and #R407.
 *
 *  ══ (#R204) WHICH FILES ARE CORE IS NOW A PRICE, NOT A LIST ═══════════════════════════════════
 *  「毎回毎回、テストに時間がかかりすぎ。いい加減にしろ。すべてが長すぎる。明らかにテストが過剰。
 *    ずっと言っているがテスト時間が壊滅的に長いまま変わっていない。大幅に過剰。簡易でいい。」
 *
 *  Reported AGAIN after #R203 split the suite, and the measurement says why: #R203 wrote `deep` as
 *  an explicit list of 27 files, which made CORE the default — so the 30 files nobody had thought
 *  about stayed in the gate, and 281 s of the gate's 484 s sat in nine of them (r203 60 s, r201 45 s,
 *  r178-imagery 41 s, r178 33 s, r180-imagery 32 s…). A default of "core" means the gate grows by
 *  one file per round for ever, which is the same accumulation #R197 built a ceiling against.
 *
 *  So the rule is inverted and made a PRICE that each file pays out of its own measured time:
 *
 *      a spec may stand in the gate only if it costs at most CORE_MAX_S seconds to run.
 *
 *  ⚠ Plus two exceptions, and neither is a list of favourites:
 *    · CORE_ALWAYS — the three suites that ARE the gate rather than a round's regression file:
 *      smoke, security, internal-qa (a fourth, monitors, was retired with the feature). They run whatever they cost.
 *    · THE SPECS THIS CHANGE ADDED OR EDITED — derived from the DIFF, not written down (see
 *      `changedSpecs()` below). #R203's "a new spec is core until somebody says otherwise" is exactly
 *      right for the work in front of the PR and exactly wrong afterwards, and the diff makes the
 *      demotion happen by itself: once merged, the next change's diff no longer contains it. A spec
 *      that is cheap enough stays core on merit; an expensive one steps aside without anyone
 *      remembering to. (Until 2026-09-25 this was «the highest-numbered rNNN.spec.js on disk», which
 *      stopped matching anything at r668 — see changedSpecs().)
 *
 *  ⚠ AN UNMEASURED SPEC IS CORE. A file with no entry in tests/durations.json has not been shown to
 *  be expensive, and the direction that self-corrects is "gate it until it is measured" — the
 *  opposite default would let a spec dodge the gate by never being timed.
 * ==========================================================================*/
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DUR = join(ROOT, 'tests', 'durations.json');

/* Specs that take part in no tier at all (see playwright.config.js for each one):
   prod-smoke runs against the deployed site after the merge; r184-imagery-profile is the renderer
   PROFILING instrument, a measurement rather than a gate. */
export const NEVER = [/^prod-smoke\.spec\.js$/, /-profile\.spec\.js$/];

/** every spec file that exists and belongs to some tier, as `tests/<name>.spec.js` */
export function allSpecs() {
  return readdirSync(join(ROOT, 'tests'))
    .filter((f) => f.endsWith('.spec.js') && !NEVER.some((r) => r.test(f)))
    .map((f) => 'tests/' + f)
    .sort();
}

/* ── THE PRICE OF STANDING IN THE GATE ─────────────────────────────────────────────────────────
   Ten seconds of measured serial time. Chosen from the distribution rather than from taste: the 30
   files #R203 left in core split cleanly at that figure — 17 of them cost 1–9 s and together come to
   124 s, while the other 13 cost 12–60 s and come to 360 s. The gate keeps the broad, cheap coverage
   and gives up the expensive per-round regression files, which lose nothing but their position in
   front of a push. Lower it when a round can; raising it is how the gate grows back.

   ══ (#R205) LOWERED TO SIX ═══════════════════════════════════════════════════════════════════
   Reported again. Measured before touching anything: the gate is 173 s over 17 files, and where it
   sits says what to do — **49 s of it is `r204.spec.js` alone**, and six legacy per-round specs
   (r143 / r150 / r160 at 9 s, r168 at 8, r164 / r165 at 7) account for another 49.

     · CORE_MAX_S 10 → 6 takes those six out: 173 → 124 s.
     · r204.spec.js leaves by itself, because the round exception below is the CURRENT round's spec
       and this round is not that one. What replaces it is this round's spec at 21 s.

   Gate: **17 files / 173 s → 11 files / 96 s.**

   ⚠ THE CURRENT-ROUND EXCEPTION STAYS, AND IT WAS RE-EXAMINED RATHER THAN ASSUMED. It is the one
   spec most likely to catch what this round broke, and it is bounded: exactly one round's spec is
   ever in the gate, because `currentRoundSpec()` demotes the previous one the moment a higher number
   appears. Holding it to the price instead was tried and measured — a spec that boots the app cannot
   come in under six seconds (this round's is 14.1 s locally ≈ 21 s of CI time, of which the boot is
   most), so pricing it would mean NO round ever verifies itself before its own push.

   Nothing is deleted: everything that leaves the gate runs on the nightly schedule, on the dispatch
   button and under `npm run test:deep`. ⚠ It does NOT run behind the push it stepped out of the way
   of — #R203 wrote that it did, and #R207 took the tier off `push` in the very block below without
   coming back here. So the author is the only person who can find it before tonight.

   ⚠ AND THAT IS A BILL, NOT A SAVING — #R205 PAID IT IN ITS OWN ROUND. The PR gate was green first
   time and the post-merge deep run went red on two specs, both of them previous rounds' browser
   tests guarding surfaces this round had touched (`r186.spec.js` reads the launch screen's mark;
   `r204.spec.js` counts the context menu's headings). A cheap gate does not remove that work, it
   MOVES it to the author. So: **before pushing a change to a surface the gate no longer covers, run
   `npm run test:deep`** — and find which specs those are the way #R186 says, by grepping tests/ for
   the file names, layer ids and API names the change touched.
   (delivery-quality) That grep is now `node scripts/spec-reach.mjs --changed` — the deep specs whose
   reach this branch's diff touches, with the command that runs them. It informs; it changes no tier. */
/* ══ (#R207) LOWERED TO ONE — THE GATE IS NOW THE ALWAYS-ON SUITES AND THIS ROUND ═══════════════
   「毎回毎回、テストに時間がかかりすぎ。…実装部分以外の、テスト時間全体が長い。どこを削ってほしいなど
    のこだわりはない。テスト時間が短くなりさえすればなんでもいい。」

   Measured before changing anything: the gate is 11 files / 82 s, and six of them are per-round
   regression specs from #R149–#R197 costing 1–6 s each (22 s together). Each was cheap enough to
   pass #R205's price of six seconds, which is exactly how a gate grows back one file at a time —
   the price stops the expensive ones and lets the accumulation through underneath it.

   At one second nothing that boots the app can pay, so what stands in front of a push is the three
   suites that ARE the gate plus the spec of the round being worked on, and nothing else can drift
   in. That is the smallest honest gate this project can have: the broad smoke/QA/security
   coverage, and the round's own regressions.

   ⚠ NOTHING IS DELETED. Every one of those six still runs nightly and on demand, and the TOTAL
   ceiling in scripts/test-budget.mjs is unchanged — moving a file out of the gate buys no headroom
   there, so this cannot become a way of hiding work. */
export const CORE_MAX_S = 1;

/* The suites that are the gate itself rather than one round's regression file. Whatever they cost. */
export const CORE_ALWAYS = ['smoke', 'security', 'internal-qa'];

const bare = (f) => basename(String(f).split(':')[0]).replace(/\.spec\.js$/, '');

/** measured serial seconds per spec basename, from tests/durations.json */
function durations() {
  if (!existsSync(DUR)) return {};
  try {
    const raw = JSON.parse(readFileSync(DUR, 'utf8'));
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === 'number' && isFinite(v)) out[bare(k)] = v;
    }
    return out;
  } catch (_) { return {}; }
}

/* ══ THE WORK'S OWN SPECS ARE THE ONES THIS CHANGE ADDED OR EDITED — READ FROM THE DIFF ═════════
   The exception above used to be `currentRoundSpec()`: «the highest-numbered `rNNN.spec.js` on
   disk». MEASURED 2026-09-25: it matched /^r(\d+)$/ against the basename, and #R674 made every new
   spec name carry a subject (`r736-atlas-multiprobe.spec.js`), so from r673 on it could never match
   again — it answered `r668` for over a hundred rounds, and not one round's own spec ran in front
   of its own PR. The defect was not the regex; it was deriving «this work's spec» from a NAME at
   all. Names are chosen by people; the diff is what the change IS.

   So: every spec this change ADDED OR MODIFIED (deleted ones excluded) stands in the core tier on
   top of the price rule, whatever it costs — the spec most likely to catch what this change broke
   is the one it touched. The set comes from, in order:
     · IM_CHANGED_SPECS — an explicit newline/space-separated list (what a caller that already knows
       it can pass; also how the tests feed it);
     · IM_DIFF_BASE     — a commit to diff against. CI sets it to HEAD^1: a pull_request run checks
       out the MERGE commit, whose first parent is the base branch, so `HEAD^1..HEAD` is exactly the
       PR; on main each squash merge is one commit and HEAD^1 is the previous main (ci.yml checks out
       with fetch-depth 2 so the parent is there). ⚠ If it is set and git cannot answer, this THROWS:
       «could not compute the diff» must not read as «the change touched no spec»;
     · locally, `origin/main...HEAD` plus whatever is uncommitted or untracked under tests/ — so a
       spec written a minute ago is in `npm test` before it is committed. On main, or with no
       origin/main, that is empty, which is the truth.
   CI (with neither variable set: the nightly, the dispatch button) takes no diff at all.

   ⚠ THE DEEP TIER DOES NOT SHRINK FOR IT. `deep` stays the complement of the FIXED gate, so a spec
   this change touched runs in front of the PR AND tonight; nothing leaves the nightly because a PR
   happened to edit it. `fixedCoreNames()` is the gate without the diff — what the budget, the
   documents that state the tier sizes and the nightly alarm count, because a number that moved with
   whichever branch you ran it on would be a claim about the branch. */
const SPEC_PATH = /^tests\/[^/]+\.spec\.js$/;
let changedCache = null;

function gitLines(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    .split('\n').map((s) => s.trim()).filter(Boolean);
}

/** The browser journeys that declare a product surface, re-selected when that surface changes. */
export function impactedSpecs(paths, declared = JSON.parse(readFileSync(join(ROOT, 'tests/browser-impact.json'), 'utf8'))) {
  const exists = new Set(allSpecs().map(bare));
  const changed = paths.map(path => path.replace(/\\/g, '/'));
  return Object.entries(declared).flatMap(([spec, sources]) => {
    if (!exists.has(spec)) throw new Error('browser-impact: unknown browser journey ' + spec);
    if (!Array.isArray(sources) || sources.some(pattern => typeof pattern !== 'string' || !/^[\w./-]+\*?$/u.test(pattern))) {
      throw new Error('browser-impact: use repository paths or path prefixes ending in * for ' + spec);
    }
    const affected = sources.some(source => changed.some(path => source.endsWith('*')
      ? path.startsWith(source.slice(0, -1)) : path === source));
    return affected ? [spec] : [];
  });
}

/** the specs (as basenames) this change added or edited — see above for where the answer comes from */
export function changedSpecs(env = process.env) {
  const exists = new Set(allSpecs().map(bare));
  const keep = (paths) => [...new Set(paths.map((p) => p.replace(/\\/g, '/')).filter((p) => SPEC_PATH.test(p)).map(bare))]
    .filter((n) => exists.has(n)).sort();
  if (env.IM_CHANGED_SPECS != null) return keep(String(env.IM_CHANGED_SPECS).split(/\s+/).filter(Boolean).map((p) => (p.startsWith('tests/') ? p : 'tests/' + p)));
  if (env === process.env && changedCache) return changedCache;
  let paths = [];
  if (env.IM_DIFF_BASE) {
    try { paths = gitLines(['diff', '--name-only', env.IM_DIFF_BASE, 'HEAD']); }
    catch (e) { throw new Error(`scripts/tiers.mjs: IM_DIFF_BASE=${env.IM_DIFF_BASE} could not be diffed (${String(e.message || e).split('\n')[0]}) — refusing to call that «no spec changed»`); }
  } else if (!env.CI) {
    try { paths.push(...gitLines(['diff', '--name-only', 'origin/main...HEAD'])); } catch { /* no origin/main here */ }
    try { paths.push(...gitLines(['diff', '--name-only', 'HEAD'])); } catch { /* not a checkout */ }
    try { paths.push(...gitLines(['ls-files', '--others', '--exclude-standard'])); } catch { /* not a checkout */ }
  }
  const out = [...new Set([...keep(paths), ...impactedSpecs(paths)])].sort();
  if (env === process.env) changedCache = out;
  return out;
}

/** the gate WITHOUT the diff: the always-on suites and every spec at or under the price */
export function fixedCoreNames() {
  const d = durations();
  return allSpecs().map(bare).filter((n) => CORE_ALWAYS.includes(n) || !(d[n] > CORE_MAX_S));
}

/** the core tier as basenames — the fixed gate plus this change's own specs (see above) */
export function coreNames(env = process.env) {
  const fixed = new Set(fixedCoreNames()), changed = new Set(changedSpecs(env));
  return allSpecs().map(bare).filter((n) => fixed.has(n) || changed.has(n));
}

/** is this spec (path, basename, or `path:line`) in the deep tier? — the complement of the FIXED
 *  gate, so a spec a change touched is not taken away from the nightly by being touched */
export function isDeep(file) {
  return !fixedCoreNames().includes(bare(file));
}

/** the tier this run is for: IM_TIER=core|deep|all, defaulting to core */
export function wantedTier(env) {
  const v = String((env || process.env).IM_TIER || 'core').toLowerCase();
  return (v === 'deep' || v === 'all') ? v : 'core';
}

/** does a spec belong to the requested tier? `core` is the fixed gate plus this change's own specs;
 *  `deep` is everything outside the fixed gate. The two overlap exactly on the touched specs. */
export function inTier(file, tier, env = process.env) {
  if (tier === 'all') return true;
  if (tier === 'deep') return isDeep(file);
  return coreNames(env).includes(bare(file));
}

/** the spec paths of one tier. `{ fixed: true }` leaves the diff out — the partition the budget
 *  and the documents measure, identical on every branch. */
export function tierSpecs(tier, { fixed = false, env = process.env } = {}) {
  if (fixed && tier === 'core') return allSpecs().filter((f) => fixedCoreNames().includes(bare(f)));
  return allSpecs().filter((f) => inTier(f, tier, env));
}

/** a RegExp matching exactly the named specs, or null when the list is empty (so a caller never
 *  builds `()`, which matches everything). */
function reFor(names) {
  const esc = names.map(bare).filter(Boolean).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!esc.length) return null;
  return new RegExp('(^|[\\\\/])(' + esc.join('|') + ')\\.spec\\.js$');
}

/** what playwright.config.js adds to `testIgnore` so a run covers only `tier`. Stated as the list of
 *  files to HIDE — computed from the directory rather than from a negative lookahead, because the
 *  files are known and a lookahead over a path is the kind of thing that quietly matches nothing. */
export function tierIgnoreRegExps(tier) {
  if (tier === 'all') return [];
  const hide = allSpecs().filter((f) => !inTier(f, tier));
  const re = reFor(hide);
  return re ? [re] : [];
}

/** `node scripts/tiers.mjs --sizes` — how many spec files each tier holds RIGHT NOW. This is the one place a
 *  session reads the number: it is derived from the directory and tests/durations.json, so it cannot be out of
 *  date, and no document restates it (a restated count is the same line edited by every PR that adds a spec —
 *  two of them merging together leave it wrong without a conflict to say so; scripts/doc-facts.mjs, `deep-tier-size`). */
export function tierSizes() {
  return { core: tierSpecs('core', { fixed: true }).length, deep: tierSpecs('deep').length, all: tierSpecs('all').length };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv.includes('--sizes')) {
  const s = tierSizes();
  console.log('core ' + s.core + ' / deep ' + s.deep + ' / whole ' + s.all + ' spec files (derived by scripts/tiers.mjs; core is the fixed part, a PR adds the specs it changed)');
}
