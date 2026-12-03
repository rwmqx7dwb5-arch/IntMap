/* Where `worktree.mjs new` puts a work place — ONE derivation, read by every script that needs it.
 *
 *   $INTMAP_WORKTREE_BASE                      (tests, or a user who wants it elsewhere)
 *   else %LOCALAPPDATA%\intmap-worktrees       (Windows)
 *   else $XDG_DATA_HOME or ~/.local/share  /intmap-worktrees
 *
 * ⚠ NOT os.tmpdir(). Until 2026-12-02 the default was `%LOCALAPPDATA%\Temp\intmap-worktrees`, i.e.
 *   inside the one directory that Windows (Storage Sense, Disk Cleanup) and every cleaner treat as
 *   disposable. On 2026-12-02 about 135 work places lost their checkout, uncommitted work included,
 *   one directory at a time (dev-notes/2026-12-02-worktree-safe-home.md). A place to keep work must
 *   not be a place that is allowed to be emptied. AGENTS.md §6 still holds: outside OneDrive.
 *
 * Observation: 2026-12-02 on this machine. Expires: if Windows starts cleaning %LOCALAPPDATA% roots
 * (it does not; intmap-data already lives there, data-assets.mjs).
 *
 * `legacyWorktreeBase()` is where earlier work places are. They are NOT moved (other sessions are
 * standing in them) and keep working; scripts that must know every root (codex-setup writable
 * roots, agent-models) ask for both. */
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

export function worktreeBase(env = process.env, platform = process.platform) {
  if (env.INTMAP_WORKTREE_BASE) return env.INTMAP_WORKTREE_BASE;
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'intmap-worktrees');
  return join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'intmap-worktrees');
}

export function legacyWorktreeBase() {
  return join(tmpdir(), 'intmap-worktrees');
}

/* every root a work place may live under, newest first */
export function worktreeRoots(env = process.env, platform = process.platform) {
  return [...new Set([worktreeBase(env, platform), legacyWorktreeBase()])];
}
