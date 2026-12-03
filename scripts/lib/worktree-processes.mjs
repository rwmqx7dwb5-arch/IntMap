/* ============================================================================
 *  IntMap · scripts/lib/worktree-processes.mjs — the processes a finished worktree left running
 * ----------------------------------------------------------------------------
 *  (heavy-build-guard) MEASURED 2026-12-02/03: after ~19 parallel sessions the machine had 348 bash, 65 node and 35
 *  curl processes. Among them: `until mkdir <lock>; do sleep 60; done` waits, `gh pr checks --watch` loops and checks
 *  started with `cd <worktree> && …` — each one names the worktree it was started for on its command line. When the
 *  worktree is finished (`node scripts/worktree.mjs done`) nothing of its work is left to wait for, and on Windows a
 *  process whose directory is inside it also keeps `git worktree remove` from deleting it.
 *  So `done` ends every process whose command line names the worktree being removed — except itself and the chain of
 *  processes that started it (the shell that ran `cd <worktree> && node scripts/worktree.mjs done` names it too).
 * ==========================================================================*/
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** every process: { pid, ppid, cmd } */
export function listProcesses() {
  if (process.platform === 'win32') {
    /* ⚠ UTF-8 out, explicitly (agent-handoff, measured 2026-12-03): Windows PowerShell 5.1 writes stdout in the console code
       page (CP932 here). A command line holding Japanese — a commit message passed to `git commit -m` — came out in Shift_JIS,
       whose trail byte 0x5C is a backslash (表 = 95 5C), so the JSON string it sat in was broken and every listing failed
       («Unexpected token … is not valid JSON») while the parallel sessions were committing. */
    const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress'],
    { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 60000 });
    return [].concat(JSON.parse(out || '[]')).map((p) => ({ pid: p.ProcessId, ppid: p.ParentProcessId, cmd: p.CommandLine || '' }));
  }
  return execFileSync('ps', ['-axo', 'pid=,ppid=,args='], { encoding: 'utf8' }).split('\n').map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/))
    .filter(Boolean).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] }));
}

/** the processes whose command line names `dir` (any slash form, any case on Windows, as a whole path component),
 *  minus `self` and its ancestors */
export function processesUsing(dir, list, self = process.pid) {
  const forms = new Set();
  const abs = path.resolve(dir);
  for (const d of [abs, abs.split('\\').join('/'), abs.replace(/^([A-Za-z]):\\/, (_, c) => '/' + c.toLowerCase() + '/').split('\\').join('/')]) forms.add(d);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('(?:' + [...forms].map(esc).join('|') + ')(?=$|[\\\\/"\'\\s;&|)])', process.platform === 'win32' ? 'i' : '');
  const byPid = new Map(list.map((p) => [p.pid, p]));
  const spare = new Set();
  for (let p = byPid.get(self), n = 0; p && n < 64 && !spare.has(p.pid); p = byPid.get(p.ppid), n++) spare.add(p.pid);
  spare.add(self);
  return list.filter((p) => !spare.has(p.pid) && re.test(p.cmd));
}

/** end them (with their children); returns what was ended */
export function reapProcessesUsing(dir) {
  let list;
  try { list = listProcesses(); } catch { return []; }
  const hit = processesUsing(dir, list);
  for (const p of hit) {
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      else process.kill(p.pid, 'SIGTERM');
    } catch { /* already gone */ }
  }
  return hit;
}
