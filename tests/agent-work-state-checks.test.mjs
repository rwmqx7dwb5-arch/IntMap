/* ============================================================================
 *  IntMap · scripts/work-state.mjs — 作業の状態を製品の会話の外に置く (agent-handoff)
 * ----------------------------------------------------------------------------
 *  2026-12-03: a Claude Code coordinator hit its usage limit mid-work; Codex dug the state out of
 *  16 transcripts, started 8 of them twice, and left a hand-over nobody on the Claude side read.
 *  These cases run the REAL script (CLI and exports) against a throw-away repository with a real
 *  worktree, as each product would: the Claude Code shell (CLAUDECODE…) and a Codex shell
 *  (CODEX_THREAD_ID, no Claude variables). Rule: .agents/rules/agent-handoff.md.
 * ==========================================================================*/
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { briefLines, foreignChanges, readWork, whoAmI } from '../scripts/work-state.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'work-state.mjs');

/* the two products' shells, with nothing of the machine's own session leaking in */
const base = () => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(CLAUDE|CODEX_)/.test(k) || k === 'AI_AGENT') delete env[k];
  return env;
};
const CLAUDE = (store) => ({ ...base(), INTMAP_WORK_STATE_DIR: store, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'c-1', CLAUDE_CODE_HOST_SESSION_ID: 'local_claude-1' });
const CODEX = (store) => ({ ...base(), INTMAP_WORK_STATE_DIR: store, CODEX_THREAD_ID: 'codex-thread-1' });

function fixture() {
  const tmp = mkdtempSync(join(tmpdir(), 'intmap-work-state-'));
  const master = join(tmp, 'master');
  const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  execFileSync('git', ['init', '--quiet', '-b', 'main', master]);
  g(master, 'config', 'user.email', 't@example.invalid'); g(master, 'config', 'user.name', 't');
  writeFileSync(join(master, 'a.txt'), 'one\n');
  g(master, 'add', '-A'); g(master, 'commit', '--quiet', '-m', 'base');
  const wt = join(tmp, 'wt-demo');
  g(master, 'worktree', 'add', '--quiet', '-b', 'feat/demo', wt);
  const bare = join(tmp, 'wt-bare');
  g(master, 'worktree', 'add', '--quiet', '-b', 'feat/unrecorded', bare);
  const store = join(tmp, 'store');
  return { tmp, master, wt, bare, store, g, drop: () => { try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); } catch { /* Windows */ } } };
}
const cli = (cwd, env, ...args) => {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, env, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};

test('the product and session are read from each product\'s own shell; neither is guessed', () => {
  assert.deepEqual(whoAmI({ CLAUDECODE: '1', CLAUDE_CODE_HOST_SESSION_ID: 'local_x', CLAUDE_PID: '42' }), { product: 'claude', session: 'local_x', pid: 42 });
  assert.deepEqual(whoAmI({ CODEX_THREAD_ID: 't-9' }), { product: 'codex', session: 't-9', pid: null });
  assert.equal(whoAmI({}).product, 'unknown');
  assert.equal(whoAmI({ CLAUDECODE: '1' }, { as: 'codex', session: 's' }).product, 'codex', '--as wins over the environment');
});

test('one pass: Claude Code writes, Codex lists and continues, Claude Code is told on return, ack clears it', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.tmp, 'task.txt'), '指示の全文\n2 行目もそのまま\n');
    /* Claude Code: the record, with the full instruction text */
    let r = cli(f.wt, CLAUDE(f.store), 'save', '--purpose', '目的', '--instructions-file', join(f.tmp, 'task.txt'),
      '--decision', '決めたこと', '--done', '済んだこと', '--next', '次の一手 A', '--wait', 'ci:#77 PR の CI', '--parent', 'local_parent', '--role', 'worker');
    assert.equal(r.code, 0, r.out);
    let w = readWork(f.store, 'demo');
    assert.equal(w.owner.product, 'claude');
    assert.equal(w.owner.session, 'local_claude-1');
    assert.equal(w.parent, 'local_parent');
    assert.equal(w.instructions[0].text, '指示の全文\n2 行目もそのまま', 'the instruction is kept whole, not summarised');
    assert.equal(w.waiting[0].ref, '#77');

    /* Codex, from the master, knowing nothing: one command lists every work in progress, including
       the worktree nobody wrote a record for, with its holder, its verdict and its next step */
    r = cli(f.master, CODEX(f.store));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /■ demo/);
    assert.match(r.out, /保持者 Claude Code local_claude-1/);
    assert.match(r.out, /次の一手  次の一手 A/);
    assert.match(r.out, /待ち      ci:#77/);
    assert.match(r.out, /■ unrecorded[\s\S]*状態ファイル無し/, 'a worktree without a record is still listed');
    assert.match(r.out, /判定      続けられる/);
    assert.match(r.out, /IntMap の作業 demo を続けて。最初に node scripts\/work-state\.mjs resume demo/);

    /* Codex: a new chat resumes and works */
    r = cli(f.wt, CODEX(f.store), 'resume', 'demo');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /指示の全文\n\s+2 行目もそのまま/);
    assert.match(r.out, /保持者を Codex codex-thread-1 にした/);
    assert.match(r.out, /あなたは補助/);
    r = cli(f.wt, CODEX(f.store), 'save', '--done', 'Codex がやったこと', '--next', '担当が確かめる');
    assert.equal(r.code, 0, r.out);

    /* a second Codex chat is told not to start the same work */
    r = cli(f.master, { ...CODEX(f.store), CODEX_THREAD_ID: 'codex-thread-2' });
    assert.match(r.out, /■ demo[\s\S]*?⛔ 二重に起動しない（同じ Codex の別セッションが保持中/);

    /* Claude Code returns: the SessionStart line names it without anyone saying «read it» */
    w = readWork(f.store, 'demo');
    assert.ok(foreignChanges(w).length >= 2);
    const claudeMe = whoAmI(CLAUDE(f.store));
    const env0 = process.env.INTMAP_WORK_STATE_DIR;
    process.env.INTMAP_WORK_STATE_DIR = f.store;
    try {
      const lines = briefLines(f.master, { here: f.wt, me: claudeMe });
      assert.ok(lines.some((l) => /補助が触り、担当が未確認の作業: demo（Codex/.test(l)), lines.join('\n'));
      assert.ok(lines.some((l) => /この作業 demo の保持者は Codex codex-thread-1.*次の一手: 担当が確かめる/.test(l)), lines.join('\n'));

      r = cli(f.wt, CLAUDE(f.store), 'show', 'demo');
      assert.match(r.out, /未確認の補助の変更[\s\S]*済み「Codex がやったこと」/, 'the owner sees what the assistant did, not only that it wrote');
      cli(f.wt, CLAUDE(f.store), 'ack', 'demo');
      cli(f.wt, CLAUDE(f.store), 'resume', 'demo');
      assert.deepEqual(briefLines(f.master, { here: f.wt, me: claudeMe }), [], 'once looked at and taken back, the hook says nothing');
    } finally {
      if (env0 === undefined) delete process.env.INTMAP_WORK_STATE_DIR; else process.env.INTMAP_WORK_STATE_DIR = env0;
    }

    /* finished work stays on record but leaves the list */
    cli(f.wt, CLAUDE(f.store), 'done', 'demo');
    assert.equal(readWork(f.store, 'demo').state, 'done');
    assert.doesNotMatch(cli(f.master, CLAUDE(f.store)).out, /■ demo\b/);
  } finally { f.drop(); }
});

test('the record outlives its worktree and still says what was last seen', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.wt, 'b.txt'), 'uncommitted\n');
    cli(f.wt, CLAUDE(f.store), 'save', '--next', 'n');
    f.g(f.master, 'worktree', 'remove', '--force', f.wt);
    const r = cli(f.master, CLAUDE(f.store), 'show', 'demo');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /もう無い/);
    assert.match(r.out, /最後に見た  [0-9a-f]+・未コミット 1/);
  } finally { f.drop(); }
});

test('the store is beside the shared memory, outside the repository', async () => {
  const { handoffDir } = await import('../scripts/work-state.mjs');
  const { memoryDir } = await import('../scripts/agent-memory.mjs');
  const dir = handoffDir(ROOT, {});
  assert.equal(dirname(dir), dirname(memoryDir(ROOT)));
  assert.ok(!dir.toLowerCase().startsWith(ROOT.toLowerCase()), 'the state of work must not be written into a checkout');
  /* and the hook wiring is the existing status command — no new hook, so Codex keeps its /hooks trust */
  const hooks = JSON.parse(readFileSync(join(ROOT, '.agents', 'session-start.json'), 'utf8'));
  assert.ok(hooks.commands.some((c) => c.command === 'node scripts/worktree.mjs status --brief' && c.products.includes('claude') && c.products.includes('codex')));
  assert.match(readFileSync(join(ROOT, 'scripts', 'worktree.mjs'), 'utf8'), /handoffBrief\(master/);
});

test('moving the heavy-work queue does not split it: the old directory is read, and tickets are mirrored there', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'intmap-work-state-q-'));
  try {
    const old = join(tmp, 'local', 'intmap-locks', 'heavy');
    mkdirSync(old, { recursive: true });
    /* a session on an older branch, alive (this test's own pid), running in the old directory */
    writeFileSync(join(old, 't-000000000000001-0000001.json'), JSON.stringify({ id: 't-000000000000001-0000001', pid: process.pid, key: 'old-branch-build', cwd: tmp, expectMB: 1, state: 'running', since: new Date().toISOString() }));
    const env = { ...base(), LOCALAPPDATA: join(tmp, 'local'), INTMAP_SHARED_ROOT: join(tmp, 'shared') };
    delete env.INTMAP_HEAVY_LOCK_DIR;
    const probe = "const m = await import(process.argv[1]); console.log(JSON.stringify({ lock: m.LOCK_DIR, legacy: m.LEGACY_LOCK_DIRS }));";
    const url = 'file:///' + join(ROOT, 'scripts', 'heavy-lock.mjs').split('\\').join('/');
    const got = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', probe, url], { env, encoding: 'utf8' }));
    assert.equal(got.lock, join(tmp, 'shared', 'locks', 'heavy'));
    assert.deepEqual(got.legacy, [old], 'the old directory is still read while it exists');
    const st = execFileSync(process.execPath, [join(ROOT, 'scripts', 'heavy-lock.mjs'), 'status'], { env, encoding: 'utf8' });
    assert.match(st, /old-branch-build/, 'a ticket in the old directory is part of the one queue the new side sees');
    /* the mirror: a ticket written by the new side appears in the old directory too, and leaves both on exit */
    const child = "const m = await import(process.argv[1]); const slot = await m.heavySlot({ key: 'new-branch-build', estimateMB: 1 }); const fs = await import('node:fs'); console.log(JSON.stringify(fs.readdirSync(process.argv[2]).filter((n) => n.startsWith('t-'))));";
    const seen = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', child, url, old], { env: { ...env, CI: '', INTMAP_HEAVY_SLOT: '', INTMAP_HEAVY_POLL_MS: '50' }, encoding: 'utf8', timeout: 60000 }).trim().split('\n').pop());
    assert.equal(seen.length, 2, 'the new side\'s ticket is not mirrored into the old directory: ' + seen.join(' '));
    const { readdirSync } = await import('node:fs');
    assert.deepEqual(readdirSync(old).filter((n) => n.startsWith('t-')), ['t-000000000000001-0000001.json'], 'the mirror outlived its process');
  } finally { rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
});
