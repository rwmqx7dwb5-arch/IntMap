/* (companies-perf-own-bytes → perf-reference-by-main) A CHANGE IS ALLOWED THE DEPLOY BYTES IT ITSELF SHIPS — NO MORE.
 *
 * MEASURED 2026-11-15 (run 43744761841, #1101): the weekly company batch failed check:perf on
 * dist.total three weeks running. The batch added 1,371,136 bytes under data/companies, and a bot cannot
 * say why with a decision of its own. scripts/perf-budget.mjs now allows the deploy rows exactly the
 * bytes of shipped files a change adds to git (ownGrowth), counted from git and not from a build, and
 * the build is still judged against main's measurement: growth those files do not explain still fails.
 * These checks hold the arithmetic, the copy rule it is read from, and the workflow's use of one
 * declared path for what it rewrites and adds — with no statement of growth of its own to commit.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIST_ROWS, distRowsOf, ownGrowth, shippedByConfig, judge, measureFrom } from '../scripts/perf-budget.mjs';

test('① the bytes a change adds under shipped paths explain exactly the rows those files land in', () => {
  const shipped = (rel) => (rel.startsWith('data/') ? rel : null);
  const before = new Map([['data/c/a.json', 100], ['data/c/gone.json', 30], ['scripts/x.mjs', 5]]);
  const after = new Map([['data/c/a.json', 160], ['data/c/new.json', 50], ['scripts/x.mjs', 5000]]);
  const g = ownGrowth(before, after, shipped);
  /* +60 +50 −30 = 80; the script grew 4995 bytes and is not deployed, so it explains nothing */
  assert.deepEqual(g, { total: 80, data: 80, assets: 0 });
});

test('② a shrink explains nothing — a smaller change is not credit for later growth', () => {
  const g = ownGrowth(new Map([['data/c/a.json', 500]]), new Map([['data/c/a.json', 100]]), (r) => r);
  assert.equal(g.total, -400);
  const m = (total) => ({ eager: {}, async: { raw: 0, gzip: 0, chunks: {} }, dist: { total, data: 0, assets: 0 } });
  const b = m(1_000_000);
  assert.equal(judge(m(1_005_000 + 100), b, { rows: new Set(), dist: { total: Math.max(0, g.total) } }).errors.length, 1);
});

test('③ growth the paths do not account for still fails the judged build', () => {
  /* main's measurement, the band on top (max(0.5 %, 2 kB) = 5000), the batch's 80 bytes, and 10 kB from somewhere else */
  const empty = { eager: {}, async: { raw: 0, gzip: 0, chunks: {} } };
  const b = { ...empty, dist: { total: 1_000_000, data: 900_000, assets: 50 } };
  const m = (total) => ({ ...empty, dist: { total, data: 900_080, assets: 50 } });
  const top = 1_000_000 + 5000;
  const own = { rows: new Set(), dist: { total: 80, data: 80, assets: 0 } };
  assert.equal(judge(m(top + 80), b).errors.length, 1, 'without the allowance the batch fails (the observed failure)');
  assert.equal(judge(m(top + 80), b, own).errors.length, 0, 'with it, exactly the batch passes');
  assert.equal(judge(m(top + 80 + 10_240), b, own).errors.length, 1, 'and growth the batch does not explain still fails');
});
test('④ the rows a file is counted in are the rows measureFrom weighs — one table', () => {
  assert.deepEqual(distRowsOf('data/companies/x.json'), ['total', 'data']);
  assert.deepEqual(distRowsOf('assets/main-abc.js'), ['total', 'assets']);
  assert.deepEqual(distRowsOf('index.html'), ['total']);
  assert.deepEqual(distRowsOf('database/x'), ['total'], 'a prefix of a name is not the directory');
  const report = { eager: { raw: 0, gzip: 0, brotli: 0, requests: 0, modules: 0, css: { raw: 0, gzip: 0 }, chunks: [] }, async: { raw: 0, gzip: 0, chunks: [] }, chunks: {} };
  assert.deepEqual(Object.keys(measureFrom(report, 'no-such-dist-dir').dist), Object.keys(DIST_ROWS));
});

test('⑤ «shipped» is vite.config.js\'s own copy rule, exclusions included', async () => {
  const shipped = await shippedByConfig();
  assert.equal(shipped('data/companies/profiles/x.json'), 'data/companies/profiles/x.json');
  assert.equal(shipped('fonts/src/Inter.ttf'), null, 'STATIC_EXCLUDE is honoured');
  assert.equal(shipped('scripts/perf-budget.mjs'), null, 'what is not copied explains no deployed byte');
});

test('⑥ the refresh workflow names what it owns once and carries no statement of growth of its own', () => {
  const y = readFileSync(new URL('../.github/workflows/companies-refresh.yml', import.meta.url), 'utf8');
  const owned = /^\s+OWNED:\s*(\S+)/m.exec(y);
  assert.ok(owned, 'the job declares OWNED');
  assert.ok(!/git (add|diff)[^\n]*\bdata\/companies\b/.test(y), 'no step spells the path a second time');
  assert.ok(!/perf-baseline|--raise-own/.test(y.replace(/^\s*#.*$/gm, '')), 'no ceiling file or raise step: check:perf allows the shipped bytes');
  assert.ok(y.indexOf('git add "$OWNED"') > 0, 'the batch is added by the one declared path');
});
