#!/usr/bin/env node
/* ============================================================================
 *  IntMap · scripts/heavy-lock.mjs — one admission queue for memory-heavy work, shared by every session
 *  on this machine
 * ----------------------------------------------------------------------------
 *  ══ WHY (measured 2026-12-02, the user's PC: 31.5 GB RAM, 127.5 GB commit limit) ══
 *  ~19 parallel sessions each ran the same history generators at once, with no coordination. The desktop
 *  app froze and had to be restarted. Just after: 0.0 GB free physical memory, 109–112 GB committed,
 *  `node scripts/build-hist-clio.mjs` at 23.2 GB, two `build-hist-admin-recon.mjs --report` runs at 9.9 and
 *  5.3 GB. A hand-passed `mkdir %LOCALAPPDATA%\intmap-locks\heavy-build` mutex then serialised EVERYTHING
 *  (a 300 MB check waited behind a 23 GB build), worked only for sessions that had been told about it, and
 *  a holder that died kept it forever.
 *
 *  ══ THE RULE ══
 *  A heavy entry point calls `await heavySlot()` before its work. That call:
 *   1. queues a ticket in LOCK_DIR (one JSON file per process, FIFO by ticket name),
 *   2. is admitted when the memory it is expected to need fits in what is free NOW, minus what every
 *      running holder may still grow into (its expected peak − its working set now), minus what every
 *      earlier waiter needs (so a small job may pass a big one only when that does not delay the big one),
 *   3. is admitted unconditionally when nothing is running — the queue can never deadlock itself,
 *   4. records the process's own peak (on Windows its peak private bytes, see peakOfThisProcessMB) when it exits, and that observed
 *      peak is the expectation the next run of the same command is admitted with.
 *  There is NO fixed concurrency number: the expectation is an observation of this machine, and the free
 *  memory is read from the OS at admission time. A holder that dies (OOM, Ctrl+C, a killed session) is
 *  dropped as soon as its PID is no longer a live node process.
 *
 *  ⚠ The one number that is not observed is UNKNOWN_EXPECTATION — what a command that has never run here is
 *    assumed to need. It is the process's own V8 heap ceiling (`v8.getHeapStatistics().heap_size_limit`,
 *    which `--max-old-space-size` raises): the largest heap the process itself declares it may use. It
 *    expires on the first run (the observed peak replaces it).
 *
 *  ══ USE ══
 *      import { heavyEntry } from './heavy-lock.mjs';     // in a heavy script, right after its imports
 *      await heavyEntry(import.meta.url);                 // (queues only when this file is the entry point)
 *      node scripts/heavy-lock.mjs status                 // who runs, who waits, learned peaks
 *  A process that already holds a slot passes it to its children (INTMAP_HEAVY_SLOT), so a heavy script that
 *  spawns another never waits for itself. On CI (`CI` set — one job per runner) the call is a no-op.
 * ==========================================================================*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const LOCK_DIR = process.env.INTMAP_HEAVY_LOCK_DIR
  || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache'), 'intmap-locks', 'heavy');
const MB = 1024 * 1024;
/* How often a waiter re-reads the queue. Not a policy: it only bounds how late an admission is noticed
   (one `tasklist` call per waiter per poll, ~0.1 s on the 2026-12-03 machine). */
const POLL_MS = Number(process.env.INTMAP_HEAVY_POLL_MS) || 2000;
const PEAK_HISTORY = 5;   /* the expectation is the max of the last few observed peaks (inputs grow) */

/* ── processes: which node PIDs are alive, and their working set now (MB) ── */
export function liveNodeProcesses() {
  const out = new Map();
  try {
    if (process.platform === 'win32') {
      const csv = execFileSync('tasklist', ['/FI', 'IMAGENAME eq node.exe', '/FO', 'CSV', '/NH'], { encoding: 'latin1', windowsHide: true });
      for (const line of csv.split(/\r?\n/)) {
        const m = line.match(/^"[^"]*","(\d+)","[^"]*","[^"]*","([\d.,\s]+)\s*K"/);
        if (m) out.set(Number(m[1]), Number(m[2].replace(/[^\d]/g, '')) / 1024);
      }
    } else {
      /* ⚠ every live PID, not only those whose name reads «node»: on Linux `comm` is the main THREAD's name, which Node
         sets to «MainThread» — MEASURED on CI 2026-12-03, every holder read as dead and two jobs ran at once */
      const txt = execFileSync('ps', ['-axo', 'pid=,rss='], { encoding: 'utf8' });
      for (const line of txt.split('\n')) {
        const m = line.trim().match(/^(\d+)\s+(\d+)$/);
        if (m) out.set(Number(m[1]), Number(m[2]) / 1024);
      }
    }
  } catch { /* fall through: an empty map would drop every ticket — mark it unusable instead */ return null; }
  out.set(process.pid, process.memoryUsage.rss() / MB);
  return out;
}

/* ── the command's identity: script + its flags (a `--check` and a full build are different jobs) ── */
export function commandKey(argv = process.argv) {
  const script = argv[1] ? path.basename(argv[1]) : 'node';
  const flags = argv.slice(2).filter(a => a.startsWith('--')).map(a => a.split('=')[0]);
  return [script, ...flags].join(' ');
}
const keyFile = key => path.join(LOCK_DIR, 'peaks', createHash('sha1').update(key).digest('hex').slice(0, 16) + '.json');

export function learnedPeak(key) {
  try { const j = JSON.parse(fs.readFileSync(keyFile(key), 'utf8')); return j.peaksMB?.length ? Math.max(...j.peaksMB) : null; }
  catch { return null; }
}
function recordPeak(key, peakMB) {
  const f = keyFile(key);
  let prev = [];
  try { prev = JSON.parse(fs.readFileSync(f, 'utf8')).peaksMB || []; } catch { /* first run */ }
  const body = { key, peaksMB: [...prev, Math.round(peakMB)].slice(-PEAK_HISTORY), at: new Date().toISOString() };
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(body));
  fs.renameSync(tmp, f);
}

/* ── a mutex held for milliseconds, around read-decide-write of the queue ── */
const MUTEX = () => path.join(LOCK_DIR, 'mutex');
function tryMutex() {
  try { fs.mkdirSync(MUTEX()); fs.writeFileSync(path.join(MUTEX(), 'owner'), String(process.pid)); return true; }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    let owner = NaN; let age = 0;
    try { owner = Number(fs.readFileSync(path.join(MUTEX(), 'owner'), 'utf8')); } catch { /* being written */ }
    try { age = Date.now() - fs.statSync(MUTEX()).mtimeMs; } catch { return false; }
    const dead = Number.isFinite(owner) ? !pidAlive(owner) : age > 10 * POLL_MS;
    if (dead) { try { fs.rmSync(MUTEX(), { recursive: true, force: true }); } catch { /* raced */ } }
    return false;
  }
}
function releaseMutex() { try { fs.rmSync(MUTEX(), { recursive: true, force: true }); } catch { /* gone */ } }
function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

function readTickets() {
  let names = [];
  try { names = fs.readdirSync(LOCK_DIR).filter(n => n.startsWith('t-') && n.endsWith('.json')).sort(); } catch { return []; }
  const out = [];
  for (const n of names) {
    try { out.push({ file: path.join(LOCK_DIR, n), ...JSON.parse(fs.readFileSync(path.join(LOCK_DIR, n), 'utf8')) }); }
    catch { /* being written or removed */ }
  }
  return out;
}
const writeTicket = t => { const { file, ...body } = t; fs.writeFileSync(file, JSON.stringify(body)); };

/* ── the decision, pure so it can be tested: who of the waiters may start now ── */
export function decide({ tickets, live, freeMB }) {
  const alive = tickets.filter(t => live.has(t.pid));
  const dead = tickets.filter(t => !live.has(t.pid));
  const running = alive.filter(t => t.state === 'running');
  const waiting = alive.filter(t => t.state === 'waiting');
  let headroom = freeMB - running.reduce((s, t) => s + Math.max(0, t.expectMB - (live.get(t.pid) || 0)), 0);
  const admit = [];
  for (const w of waiting) {
    if ((running.length === 0 && admit.length === 0) || headroom >= w.expectMB) admit.push(w);
    headroom -= w.expectMB;   /* an earlier waiter keeps its claim whether or not it was admitted */
  }
  return { admit, dead, running, waiting };
}

/* ⚠ ON WINDOWS THE PEAK IS THE PEAK OF PRIVATE BYTES, NOT OF THE WORKING SET. Under memory pressure Windows trims working
   sets: MEASURED 2026-12-03, a build-hist-clio.mjs with 16 threads stood at 1.7 GB working set and 30.1 GB private bytes.
   `process.resourceUsage().maxRSS` is the peak working set, so it would have taught the queue that the job needs a
   fraction of what it took. The process's own PeakPagefileUsage (.NET `PeakPagedMemorySize64`) is what it committed.
   Elsewhere maxRSS is the peak resident set, which is what the OS reports there. */
export function peakOfThisProcessMB() {
  if (process.platform === 'win32') {
    try {
      const b = Number(execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${process.pid}).PeakPagedMemorySize64`],
        { encoding: 'utf8', windowsHide: true, timeout: 20000 }).trim());
      if (b > 0) return Math.max(b / MB, process.resourceUsage().maxRSS / 1024);
    } catch { /* fall back to the working set */ }
  }
  return process.resourceUsage().maxRSS / 1024;
}

let held = null;

/** Wait for a slot sized to this command's observed peak. Resolves once admitted; idempotent. */
export async function heavySlot({ key = commandKey(), log = m => process.stderr.write(`heavy-lock: ${m}\n`) } = {}) {
  if (held) return held;
  if (process.env.CI) return (held = { key, skipped: 'CI' });
  if (process.env.INTMAP_HEAVY_SLOT) return (held = { key, inherited: process.env.INTMAP_HEAVY_SLOT });
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  const learned = learnedPeak(key);
  const expectMB = Math.round(learned ?? (v8.getHeapStatistics().heap_size_limit / MB));
  const id = `t-${Date.now().toString().padStart(15, '0')}-${String(process.pid).padStart(7, '0')}`;
  const ticket = { file: path.join(LOCK_DIR, id + '.json'), id, pid: process.pid, key, cwd: process.cwd(),
    expectMB, learned: learned != null, state: 'waiting', since: new Date().toISOString() };
  writeTicket(ticket);
  const cleanup = () => {
    try { recordPeak(key, peakOfThisProcessMB()); } catch { /* lock dir gone */ }
    try { fs.rmSync(ticket.file, { force: true }); } catch { /* gone */ }
  };
  process.on('exit', cleanup);
  let lastSay = 0;
  for (;;) {
    if (tryMutex()) {
      let admitted = false; let view = null;
      try {
        const live = liveNodeProcesses();
        if (live) {
          view = decide({ tickets: readTickets(), live, freeMB: os.freemem() / MB });
          for (const d of view.dead) { try { fs.rmSync(d.file, { force: true }); } catch { /* raced */ } }
          if (view.admit.some(t => t.id === id)) {
            ticket.state = 'running'; ticket.started = new Date().toISOString(); writeTicket(ticket); admitted = true;
          }
        }
      } finally { releaseMutex(); }
      if (admitted) {
        process.env.INTMAP_HEAVY_SLOT = id;
        if (lastSay) log(`admitted ${key} (expect ${expectMB} MB${learned == null ? ', first run here' : ''})`);
        return (held = ticket);
      }
      if (view && Date.now() - lastSay > 60000) {
        lastSay = Date.now();
        const ahead = [...view.running, ...view.waiting.filter(t => t.id < id)];
        log(`waiting: ${key} needs ~${expectMB} MB, ${Math.round(os.freemem() / MB)} MB free; ahead: ` +
          ahead.map(t => `${t.key} [pid ${t.pid}, ${t.state}, ~${t.expectMB} MB, ${t.cwd}]`).join('; '));
      }
    }
    await new Promise(r => setTimeout(r, POLL_MS));
  }
}

/** The one line a heavy script carries: queue only when this file IS the process's entry point — the same
 *  module imported by another script or a test (28 importers of build-hist-* on 2026-12-03) takes no slot. */
export async function heavyEntry(moduleUrl) {
  if (!process.argv[1] || path.resolve(process.argv[1]) !== fileURLToPath(moduleUrl)) return null;
  return heavySlot();
}

/* ── CLI ── */
async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'status' || !cmd) {
    const live = liveNodeProcesses() || new Map();
    const t = readTickets();
    console.log(`lock dir: ${LOCK_DIR}`);
    console.log(`free memory: ${Math.round(os.freemem() / MB)} MB of ${Math.round(os.totalmem() / MB)} MB`);
    if (!t.length) console.log('queue: empty');
    for (const x of t) console.log(`${live.has(x.pid) ? x.state.padEnd(8) : 'DEAD    '} pid ${x.pid}  ~${x.expectMB} MB${x.learned ? '' : ' (first run)'}  now ${Math.round(live.get(x.pid) || 0)} MB  ${x.key}  ${x.cwd}`);
    let peaks = [];
    try { peaks = fs.readdirSync(path.join(LOCK_DIR, 'peaks')).filter(n => n.endsWith('.json')).map(n => JSON.parse(fs.readFileSync(path.join(LOCK_DIR, 'peaks', n), 'utf8'))); } catch { /* none yet */ }
    if (peaks.length) {
      console.log('observed peaks (MB, last runs):');
      for (const p of peaks.sort((a, b) => Math.max(...b.peaksMB) - Math.max(...a.peaksMB))) console.log(`  ${String(Math.max(...p.peaksMB)).padStart(6)}  ${p.key}  [${p.peaksMB.join(', ')}]`);
    }
    return 0;
  }
  console.error('usage: node scripts/heavy-lock.mjs [status]');
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
