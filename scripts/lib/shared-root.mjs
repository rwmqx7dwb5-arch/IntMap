/* Where IntMap keeps what EVERY agent on this machine must see as one thing — the work places, the heavy-work
 * queue — whichever product (Claude Code, Codex, a plain terminal) the agent runs in.  (agent-handoff)
 *
 *   $INTMAP_SHARED_ROOT        (tests, or a user who wants it elsewhere)
 *   else <home>/.intmap        (every platform)
 *
 * ⚠ NOT %LOCALAPPDATA%. MEASURED 2026-12-03 on this machine: Claude Code and Codex are both MSIX-packaged apps
 *   (Packages\Claude_pzs8sxrjxfjjc, Packages\OpenAI.Codex_2p2nqsd0c76g0), and Windows redirects a packaged
 *   process's writes under AppData into its own package (…\Packages\<app>\LocalCache\Local\…). So the queue that
 *   was meant to be one per machine was one per product: listed from outside any package, the real
 *   %LOCALAPPDATA%\intmap-locks\heavy held no ticket while Claude Code's redirected copy held nine; and the
 *   work places `worktree.mjs new` made from Claude Code sat under Claude's package, not where Codex's
 *   `worktreeBase()` pointed. A process sees its own package's copy merged with the real directory, so the
 *   split is invisible from inside either product — it was found by listing through WMI (a process outside
 *   both packages). The user profile itself is not redirected (~/.claude and ~/.codex are already read by
 *   both apps), so the shared root lives there. Not OneDrive (AGENTS.md §6), not Temp (2026-12-02: ~135 work
 *   places emptied by cleaners — scripts/lib/worktree-base.mjs).
 *
 * Observation: 2026-12-03. Expires: if both products stop being packaged apps, or Windows stops redirecting
 * AppData for packaged processes — then %LOCALAPPDATA% would be shared again, and this is still correct. */
import { homedir } from 'node:os';
import { join } from 'node:path';

export function sharedRoot(env = process.env) {
  return env.INTMAP_SHARED_ROOT || join(homedir(), '.intmap');
}
