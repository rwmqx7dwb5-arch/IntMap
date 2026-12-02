/* tests/no-retreat-gate-checks.test.mjs — check:histnotdrawn (scripts/hist-not-drawn.mjs).
   Written against the defect, not the fix: a not-drawn record that retreats (parts misfit, incomplete list, unknown
   licence, undated upstream, «a later PR») or that names one source or none must be red, and the loans that let the
   pre-rule records through must stop working on their expiry day and at their count. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judgeEntry, collect, evaluate, REFUSED_REASONS, ALLOWED_REASONS, recordRoots, LOANS_PATH } from '../scripts/hist-not-drawn.mjs';

const good = {
  what: 'X district 1930–1940', why: 'No source read states the line.',
  reason: 'unstated-in-every-source',
  searched: [
    { source: 'Gazette 1930', url: 'https://example.org/a', lacks: 'names the district, no boundary' },
    { source: 'Statoids', url: 'https://example.org/b', lacks: 'lists the district from 1950 only' },
  ],
};

test('an entry with an allowed reason and two searched sources stands', () => {
  assert.deepEqual(judgeEntry(good), []);
});

test('every refused reason code is red, and says what to do instead', () => {
  for (const code of Object.keys(REFUSED_REASONS)) {
    const out = judgeEntry({ ...good, reason: code });
    assert.ok(out.some((m) => m.includes('refused reason') && m.includes('→')), code);
  }
});

test('a refused reason said in words is red even under an allowed code', () => {
  const said = {
    'parts-misfit': 'The 1937 shape does not fit the 2004 atoms.',
    'list-incomplete': 'The Wikipedia list of parishes is incomplete.',
    'licence-unknown': 'The licence is unknown.',
    'upstream-undated': 'The upstream has no date for it.',
    later: 'Left for a later PR.',
    precision: 'The 1:10m line is outside the precision tolerance.',
  };
  for (const [code, why] of Object.entries(said)) assert.ok(judgeEntry({ ...good, why }).some((m) => m.includes('(' + code + ')')), code);
  assert.ok(judgeEntry({ ...good, why: '部品に合わないので描かない' }).some((m) => m.includes('parts-misfit')));
  assert.ok(judgeEntry({ ...good, needs: '後の PR で埋める' }).some((m) => m.includes('later')));
  assert.ok(judgeEntry({ ...good, why: '誤差が許容幅を超えるので描かない' }).some((m) => m.includes('precision')));
});

test('one source, a string list of sources, or no url is not a search', () => {
  assert.ok(judgeEntry({ ...good, searched: [good.searched[0]] }).some((m) => /at least 2/.test(m)));
  assert.ok(judgeEntry({ ...good, searched: [good.searched[0], { ...good.searched[1], url: good.searched[0].url }] }).some((m) => /at least 2/.test(m)));
  assert.ok(judgeEntry({ ...good, searched: ['Wikipedia', 'Statoids'] }).length > 0);
  assert.ok(judgeEntry({ ...good, searched: [{ source: 'a', url: 'n/a', lacks: 'x' }, good.searched[1]] }).some((m) => /url/.test(m)));
  assert.ok(judgeEntry({ ...good, searched: [{ source: 'a', url: 'https://x.org', lacks: '' }, good.searched[1]] }).some((m) => /lacks/.test(m)));
});

test('the pre-rule shape (checked: [strings], no reason) and a bare sentence are red', () => {
  assert.ok(judgeEntry({ what: 'x', why: 'y', checked: ['wiki'], needs: 'z' }).some((m) => /no `reason`/.test(m)));
  assert.ok(judgeEntry('1949-04-01 (D29)').some((m) => /no `reason`/.test(m)));
});

test('the other allowed reasons carry their own evidence', () => {
  assert.ok(Object.keys(ALLOWED_REASONS).includes('stated-otherwise'));
  assert.deepEqual(judgeEntry({ what: 'x', reason: 'drawn-elsewhere', drawnBy: 'dossiers/FRA.json' }), []);
  assert.ok(judgeEntry({ what: 'x', reason: 'drawn-elsewhere' }).length);
  assert.deepEqual(judgeEntry({ what: 'x', reason: 'stated-otherwise', searched: [{ source: 'Act', url: 'https://x.org', states: 'no such county until 1901' }] }), []);
  assert.ok(judgeEntry({ what: 'x', reason: 'stated-otherwise', searched: [{ source: 'Act', url: 'https://x.org' }] }).length);
});

test('records are found by walking, at any depth, in every shape a decision is written in; generated reports are skipped', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hnd-'));
  fs.mkdirSync(path.join(root, 'scripts', 'histnew', 'deep'), { recursive: true });
  fs.writeFileSync(path.join(root, 'scripts', 'histnew', 'deep', 'a.json'), JSON.stringify({
    unresolved: [good, { what: 'bad' }],
    islands: [{ id: 'i', unresolved: { why: 'not stated' } }],
    transfers: { t: { skip: 'later PR' } },
    settled: { unresolved: { 'case A': 'settled by D20' } },
  }));
  fs.writeFileSync(path.join(root, 'scripts', 'histnew', 'report.json'), JSON.stringify({ skip: 'copied' }));
  fs.writeFileSync(path.join(root, 'scripts', 'build.mjs'), "fs.writeFileSync(path.join(OUT, 'report.json'), s);\n");
  assert.deepEqual(recordRoots(root), ['scripts/histnew']);
  const got = collect(root);
  assert.deepEqual(got.map((x) => x.pointer).sort(), ['/islands/0/unresolved', '/transfers/t/skip', '/unresolved/0', '/unresolved/1']);
  fs.rmSync(root, { recursive: true, force: true });
});

test('a loan stops working on its expiry day and at its count; a missing loan is red', () => {
  const entries = [{ file: 'f.json', field: 'unresolved', pointer: '/unresolved/0', entry: { what: 'x' } }, { file: 'f.json', field: 'unresolved', pointer: '/unresolved/1', entry: { what: 'y' } }];
  const loan = { file: 'f.json', field: 'unresolved', count: 2, expires: '2026-12-17' };
  assert.equal(evaluate(entries, [loan], '2026-12-16').red.length, 0);
  assert.equal(evaluate(entries, [loan], '2026-12-17').red.length, 1);
  assert.equal(evaluate(entries, [{ ...loan, count: 1 }], '2026-12-16').red.length, 1);
  assert.equal(evaluate(entries, [], '2026-12-16').red.length, 1);
  assert.equal(evaluate([entries[0]], [loan], '2026-12-16').repaid.length, 1);
});

test('the repository is green today, and every loan has a reason, a measurement day and an expiry', () => {
  const loans = JSON.parse(fs.readFileSync(LOANS_PATH, 'utf8'));
  for (const l of loans) assert.ok(l.file && l.field && l.count > 0 && /^\d{4}-\d{2}-\d{2}$/.test(l.expires) && l.why && l.measured, JSON.stringify(l));
  const res = evaluate(collect(), loans, new Date().toISOString().slice(0, 10));
  assert.equal(res.red.length, 0, res.red.map((r) => r.key + ' ' + r.why).join('; '));
});

test('the gate is declared and the rule is loaded as standing context', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.match(pkg.scripts['check:histnotdrawn'], /hist-not-drawn\.mjs --check/);
  const rule = fs.readFileSync('.agents/rules/historical-verification.md', 'utf8');
  assert.match(rule, /check:histnotdrawn/);
  assert.match(fs.readFileSync('CLAUDE.md', 'utf8'), /@\.agents\/rules\/historical-verification\.md/);
});
