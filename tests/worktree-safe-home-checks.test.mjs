/* Work places must not live where Windows may empty them (2026-12-02: ~135 checkouts, uncommitted work
   included, vanished one by one from the Temp intmap-worktrees directory).
   Evaluated, not read: the derivation is CALLED with synthetic environments. */
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';
import { test } from 'node:test';
import { legacyWorktreeBase, worktreeBase, worktreeRoots } from '../scripts/lib/worktree-base.mjs';

const inside = (a, b) => (resolve(a).toLowerCase() + sep).startsWith(resolve(b).toLowerCase() + sep);

test('the default work-place root is the local-data directory, never a temp directory', () => {
  const win = worktreeBase({ LOCALAPPDATA: 'C:/Users/u/AppData/Local' }, 'win32');
  assert.equal(resolve(win), resolve('C:/Users/u/AppData/Local', 'intmap-worktrees'));
  assert.ok(!/[\\/]temp[\\/]/i.test(win), 'the Windows default is inside a Temp directory');
  const nix = worktreeBase({ XDG_DATA_HOME: '/home/u/.local/share' }, 'linux');
  assert.equal(resolve(nix), resolve('/home/u/.local/share', 'intmap-worktrees'));
});

test('the real default is outside os.tmpdir()', () => {
  const env = { ...process.env }; delete env.INTMAP_WORKTREE_BASE;
  assert.ok(!inside(worktreeBase(env), tmpdir()), `${worktreeBase(env)} is inside ${tmpdir()}`);
});

test('INTMAP_WORKTREE_BASE overrides, and earlier Temp work places stay a known root', () => {
  assert.equal(worktreeBase({ INTMAP_WORKTREE_BASE: 'X:/w' }, 'win32'), 'X:/w');
  const roots = worktreeRoots({ LOCALAPPDATA: 'C:/L' }, 'win32').map((p) => resolve(p).toLowerCase());
  assert.ok(roots.includes(resolve(legacyWorktreeBase()).toLowerCase()), 'earlier work places are no longer a writable root');
  assert.equal(new Set(roots).size, roots.length);
});
