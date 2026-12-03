/* Work places must not live where Windows may empty them (2026-12-02: ~135 checkouts, uncommitted work
   included, vanished one by one from the Temp intmap-worktrees directory).
   Evaluated, not read: the derivation is CALLED with synthetic environments. */
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { test } from 'node:test';
import { legacyWorktreeBase, worktreeBase, worktreeRoots } from '../scripts/lib/worktree-base.mjs';
import { sharedRoot } from '../scripts/lib/shared-root.mjs';

const inside = (a, b) => (resolve(a).toLowerCase() + sep).startsWith(resolve(b).toLowerCase() + sep);

test('the default work-place root is the shared root in the user profile — never temp, never AppData (agent-handoff)', () => {
  const env = { LOCALAPPDATA: 'C:/Users/u/AppData/Local' };
  const base = worktreeBase(env);
  assert.equal(resolve(base), resolve(sharedRoot(env), 'worktrees'));
  assert.ok(!/[\\/]temp[\\/]/i.test(base), 'the default is inside a Temp directory');
  /* both agent products are packaged apps: AppData writes are redirected per product (scripts/lib/shared-root.mjs) */
  assert.ok(!/[\\/]AppData[\\/]/i.test(base), 'the default is under AppData, which each packaged product sees separately');
  assert.equal(sharedRoot({ INTMAP_SHARED_ROOT: 'X:/s' }), 'X:/s');
});

test('the real default is outside os.tmpdir()', () => {
  const env = { ...process.env }; delete env.INTMAP_WORKTREE_BASE;
  assert.ok(!inside(worktreeBase(env), tmpdir()), `${worktreeBase(env)} is inside ${tmpdir()}`);
});

test('INTMAP_WORKTREE_BASE overrides, and earlier Temp work places stay a known root', () => {
  assert.equal(worktreeBase({ INTMAP_WORKTREE_BASE: 'X:/w' }, 'win32'), 'X:/w');
  const roots = worktreeRoots({ LOCALAPPDATA: 'C:/L' }, 'win32').map((p) => resolve(p).toLowerCase());
  assert.ok(roots.includes(resolve(legacyWorktreeBase()).toLowerCase()), 'earlier work places are no longer a writable root');
  assert.ok(roots.includes(resolve('C:/L', 'intmap-worktrees').toLowerCase()), 'the 2026-12-02..03 AppData work places are no longer a known root');
  assert.equal(new Set(roots).size, roots.length);
});
