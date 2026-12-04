/* ============================================================================
 *  IntMap · the start-up budget is held to MAIN'S MEASUREMENT — there is no ceiling file and no bot
 *  (scripts/perf-budget.mjs, the `build` and `gates-build` jobs of .github/workflows/ci.yml)
 * ----------------------------------------------------------------------------
 *  Measured 2026-12: a bot (perf-ceiling.yml) opened «perf: lower the start-up budget's ceilings to what
 *  main measured» after pushes to main — 29 pull requests in November 2026, each a full CI lap, one of
 *  them colliding with a person's raise of the same file until main was red. What those pull requests
 *  bought was «a build that grew past what main measured fails». That is kept; the stored file, the bot
 *  and the lander mode that served it are gone, and the reference is main's own measurement.
 *
 *  EVALUATED: judge() is imported from the gate and driven with a synthetic BUILD REPORT (the shape
 *  scripts/build-report.mjs writes) and a dist/ written here, through the same measureFrom() the gate uses.
 * ==========================================================================*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import { band, declaredRows, judge, limit, measureFrom } from '../scripts/perf-budget.mjs';
import { codeOnly } from '../scripts/code-only.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');

function report(over = {}) {
  const chunks = {
    'assets/cesium-AAAA.js': { name: 'cesium', raw: 4_800_000 },
    'assets/atlas-console-BBBB.js': { name: 'atlas-console', raw: 700_000 },
    'assets/katex-CCCC.js': { name: 'katex', raw: 250_000 },
    ...(over.chunks || {}),
  };
  for (const k of over.drop || []) delete chunks[k];
  return {
    eager: { raw: 4_000_000, gzip: 1_400_000, brotli: 1_100_000, requests: 9, modules: 291,
      css: { raw: 350_000, gzip: 57_000 }, ...(over.eager || {}) },
    async: { raw: 8_000_000, gzip: 2_500_000, chunks: Object.keys(chunks), ...(over.async || {}) },
    chunks,
  };
}
function withDist(sizes, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'perf-ref-'));
  try {
    for (const [rel, n] of Object.entries(sizes)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), Buffer.alloc(n));
    }
    return fn(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const DIST = { 'index.html': 10_000, 'data/a.json': 600_000, 'assets/app.js': 300_000 };
const measured = (over, dist = DIST) => withDist(dist, (d) => measureFrom(report(over), d));
const MAIN = measured({});                       /* what main's CI measured: the reference */
const errorsOf = (m, allow) => judge(m, MAIN, allow).errors;
const ALLOW = (rows = [], dist = {}) => ({ rows: new Set(rows), dist });

test('① a build that shrinks, or moves inside the band, is green and nothing is written', () => {
  assert.equal(MAIN.async.chunks.katex, 250_000);
  const cases = {
    'eager raw -20 %': { eager: { raw: 3_200_000 } },
    'one module fewer': { eager: { modules: 290 } },
    'eager raw +1 kB (churn)': { eager: { raw: 4_001_000 } },
    'a chunk gone': { drop: ['assets/atlas-console-BBBB.js'] },
    'a new chunk': { chunks: { 'assets/new-feature-EEEE.js': { name: 'new-feature', raw: 40_000 } } },
  };
  for (const [what, over] of Object.entries(cases)) assert.deepEqual(errorsOf(measured(over)), [], `${what} must not fail`);
  assert.deepEqual(errorsOf(measured({}, { ...DIST, 'data/a.json': 100_000 })), [], 'a smaller deploy is green');
  assert.match(judge(measured(cases['a new chunk']), MAIN).notes.join('\n'), /new async chunk "new-feature"|new async chunk/);
});

test('② growth past main + band fails in every kind of row — and exactly at the edge', () => {
  const grown = {
    'eager.raw': { eager: { raw: 4_100_000 } },
    'eager.modules': { eager: { modules: 292 } },
    'eager.requests': { eager: { requests: 10 } },
    'async.raw': { async: { raw: 8_200_000 } },
    'async chunk "cesium"': { chunks: { 'assets/cesium-AAAA.js': { name: 'cesium', raw: 4_900_000 } } },
  };
  for (const [what, over] of Object.entries(grown)) {
    const e = errorsOf(measured(over));
    assert.ok(e.some((s) => s.startsWith(what + ' grew')), `${what} growing past its band must fail: ${JSON.stringify(e)}`);
    assert.ok(e.every((s) => /perf-growth:/.test(s)), 'and the message names how a change declares it');
  }
  assert.ok(errorsOf(measured({}, { ...DIST, 'data/a.json': 700_000 })).some((s) => s.startsWith('dist.data grew')));
  const edge = limit('raw', MAIN.eager.raw);
  assert.equal(edge, MAIN.eager.raw + Math.max(2048, MAIN.eager.raw * 0.005));
  assert.deepEqual(errorsOf(measured({ eager: { raw: edge } })), [], 'exactly the band is still churn');
  assert.equal(errorsOf(measured({ eager: { raw: edge + 1 } })).length, 1, 'one byte past it is a decision');
  assert.equal(band('modules', 291), 0, 'a count has no band');
});

test('③ a declared row is the change\'s decision; any other row still fails', () => {
  const m = measured({ eager: { raw: 4_300_000, gzip: 1_600_000 } });
  assert.equal(errorsOf(m).length, 2, 'undeclared: both rows fail');
  const one = errorsOf(m, ALLOW(['eager.raw']));
  assert.equal(one.length, 1, 'declaring eager.raw excuses eager.raw only');
  assert.ok(one[0].startsWith('eager.gzip grew'));
  assert.match(judge(m, MAIN, ALLOW(['eager.raw', 'eager.gzip'])).notes.join('\n'), /eager\.raw grew .* declared by this change/);
  assert.deepEqual(errorsOf(m, ALLOW(['eager.raw', 'eager.gzip'])), []);
  const chunk = measured({ chunks: { 'assets/atlas-console-BBBB.js': { name: 'atlas-console', raw: 900_000 } } });
  assert.equal(errorsOf(chunk).length, 1);
  assert.deepEqual(errorsOf(chunk, ALLOW(['async.chunks.atlas-console'])), [], 'a chunk is declared by its path');
});

test('④ the deploy rows are allowed the shipped bytes the change adds — and nothing more', () => {
  const m = (data) => measured({}, { ...DIST, 'data/a.json': 600_000 + data });
  const band_ = band('bytes', MAIN.dist.data);
  const own = ALLOW([], { total: 50_000, data: 50_000, assets: 0 });
  assert.equal(errorsOf(m(band_ + 50_000), own).length, 0, 'main + band + exactly the change\'s own bytes passes');
  assert.ok(errorsOf(m(band_ + 50_001), own).length >= 1, 'one byte beyond what the change explains fails');
  assert.ok(errorsOf(m(band_ + 50_000), ALLOW()).length >= 1, 'without the allowance the same build fails');
  const start = measured({ eager: { raw: 4_300_000 } });
  assert.equal(errorsOf(start, own).length, 1, 'shipped data bytes excuse no start-up row');
});

test('⑤ `perf-growth:` is read from the front matter of a dev-notes entry, and only from there', () => {
  const entry = (fm, body = '') => `---\ntitle: x\ndate: 2026-12-02\n${fm}\n---\n${body}`;
  assert.deepEqual([...declaredRows([entry('perf-growth: eager.raw, async.chunks.atlas-console phone.bytes')])].sort(),
    ['async.chunks.atlas-console', 'eager.raw', 'phone.bytes']);
  assert.deepEqual([...declaredRows([entry('pr: 1', 'perf-growth: eager.raw')])], [], 'a line in the body declares nothing');
  assert.deepEqual([...declaredRows(['no front matter\nperf-growth: eager.raw'])], []);
});

test('⑥ without a reference the growth rows are not judged — and the rules that need none still fail', () => {
  const m = measured({ eager: { raw: 9_000_000 } });
  const r = judge(m, null);
  assert.deepEqual(r.errors, [], 'nothing to compare with is not a verdict');
  const bad = { ...m, eagerLocales: { en: 1, fr: 2 } };
  assert.ok(judge(bad, null).errors.some((e) => /locale/.test(e)), 'an eager locale other than the fallback fails with no reference');
  assert.ok(judge({ ...m, bootPlanErrors: ['x'] }, null).errors.includes('x'), 'the boot plan too');
  assert.match(read('scripts/perf-budget.mjs'), /::warning title=perf-budget has no reference/, 'and CI is told');
});

test('⑦ no ceiling file, no bot, no lander mode — and the reference is wired from main\'s build to the gate', () => {
  for (const gone of ['tests/perf-baseline.json', '.github/workflows/perf-ceiling.yml']) assert.ok(!existsSync(resolve(ROOT, gone)), `${gone} is gone`);
  const ci = load(read('.github/workflows/ci.yml'));
  const bsteps = ci.jobs.build.steps;
  const rep = bsteps.find((s) => /perf-budget\.mjs --report > perf-measured\.json/.test(s.run || ''));
  const up = bsteps.find((s) => /^actions\/upload-artifact@/.test(s.uses || '') && s.with.path === 'perf-measured.json');
  assert.ok(rep && up && /^perf-measured-/.test(up.with.name), 'main\'s build writes and uploads its measurement');
  for (const s of [rep, up]) assert.match(s.if, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/, 'on a push to main only');
  assert.ok(up.with['retention-days'] >= 14, 'kept long enough that the gate finds a measurement for a pull request that waited');
  const gb = ci.jobs['gates-build'];
  assert.equal(gb.permissions.actions, 'read', 'the gate may read a run\'s artifacts');
  assert.ok(gb.env.GH_TOKEN, 'and has gh signed in');
  assert.ok(!/perf-baseline|--tighten|--raise-own/.test(read('.github/workflows/companies-refresh.yml').replace(/^\s*#.*$/gm, '')));
  assert.ok(!/require-current/.test(read('.github/actions/land-bot-pr/action.yml')), 'the lander mode only the ceiling bot used is gone');
  const src = codeOnly(read('scripts/perf-budget.mjs'));
  assert.ok(!/perf-baseline\.json/.test(src), 'the gate reads no ceiling file');
});
