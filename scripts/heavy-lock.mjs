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
 *      earlier waiter that fits needs; an earlier waiter that does not fit lets it pass (backfill) until that
 *      waiter has waited HEAD_PRIORITY_MS, after which it claims its need and nothing new passes it,
 *   3. reserves host RAM and commit headroom for the leading ticket as well as every other ticket,
 *   4. learns from samples of the process tree and the process's own peak after it ran.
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
import { hostSample, pressureSince, processTrees } from './lib/host-resources.mjs';
import { sharedRoot } from './lib/shared-root.mjs';

/* ⚠ NOT %LOCALAPPDATA% (2026-12-03): each agent product is a packaged app whose AppData writes land in its own
   package, so the one queue per machine was one queue per product (scripts/lib/shared-root.mjs). */
export const LOCK_DIR = process.env.INTMAP_HEAVY_LOCK_DIR || path.join(sharedRoot(), 'locks', 'heavy');
/* ⚠ THE MOVE ITSELF MUST NOT SPLIT THE QUEUE. Until every session has taken in the move, sessions on older branches
   still queue in the old directory (as their own product sees it). So, while that directory exists, a ticket is
   MIRRORED there — the old code reads it as one more process ahead and leaves room for it — and the old directory's
   tickets are READ here, so this side leaves room for theirs. Expires: when no branch older than the move is left
   (no ticket has appeared in the old directory for a while); then this list and the mirroring can go.
   A test that pins INTMAP_HEAVY_LOCK_DIR sees only its own directory. */
export const LEGACY_LOCK_DIRS = process.env.INTMAP_HEAVY_LOCK_DIR ? [] : [
  path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache'), 'intmap-locks', 'heavy'),
].filter((d) => path.resolve(d).toLowerCase() !== path.resolve(LOCK_DIR).toLowerCase() && fs.existsSync(d));
const MB = 1024 * 1024;
const POLL_MS = Number(process.env.INTMAP_HEAVY_POLL_MS) || 2000;
/* ⚠ WAITING IS NOT FAILING (one-pass-or-a-reason.md §5). Admission had a 20-minute deadline that threw. MEASURED
   2026-12-03/04: a 1 GB rebuild and a 4.7 GB check:static both reached it behind two ~8.4 GB jobs, and the sessions
   re-queued them by hand — the same operation twice, for a condition that was never a failure (the memory is busy,
   it will be free). So a heavy entry waits until it is admitted, and says who it waits for. A caller that has
   somewhere else to go (heavy-job.mjs falls back to a remote build) still passes its own `maxWaitMs`. */
const MAX_WAIT_MS = Infinity;
/* ⚠ BACKFILL, BOUNDED. A waiter that does not fit used to keep its whole claim, so nothing behind it could start
   even when it fit in what was free (the same measurement). Now a waiter that does not fit lets smaller jobs behind
   it start, until it has waited HEAD_PRIORITY_MS; from then on it claims its full need again, nothing new passes it,
   and as the running jobs end (they all do) the memory comes back to it. Its wait is therefore at most this plus the
   longest remaining run of what was admitted before. The value is an estimate, not a measurement: long enough for
   the jobs that queue behind a big build to pass (check:static runs minutes; `vite build` was measured at 1000 s),
   short against the hour a starved build would otherwise lose. Expires if jobs here start running for hours. */
const HEAD_PRIORITY_MS = Number(process.env.INTMAP_HEAVY_PRIORITY_MS) || 10 * 60_000;
const SAMPLE_MS = 5000;
const CPU_PRESSURE_MS = 60_000;
const PEAK_HISTORY = 5;   /* the expectation is the max of the last few observed peaks (inputs grow) */

function sharedHostSample() {
  const cache = path.join(LOCK_DIR, 'host.json');
  let previous = null;
  try {
    previous = JSON.parse(fs.readFileSync(cache, 'utf8'));
    if (Date.now() - previous.at < SAMPLE_MS) return previous;
  } catch { /* No current sample. */ }
  const lock = path.join(LOCK_DIR, 'host-probe');
  const temp = cache + '.' + process.pid;
  try { fs.mkdirSync(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') return null;
    try { if (Date.now() - fs.statSync(lock).mtimeMs > 30_000) fs.rmdirSync(lock); } catch { /* another waiter refreshed it */ }
    return null;
  }
  try {
    const sample = hostSample();
    if (!sample) return null;
    sample.cpuPressureSince = pressureSince(previous, sample, previous?.cpuPressureSince);
    sample.swapGrew = sample.swapUsedMB > previous?.swapUsedMB && sample.at - previous.at <= 30_000;
    sample.swapGrowing = sample.swapGrew && previous.swapGrew;
    fs.writeFileSync(temp, JSON.stringify(sample));
    try { fs.renameSync(temp, cache); }
    catch (error) {
      /* Windows can keep host.json open in another reader during replacement.
         This process still has a fresh observation for admission and worker sizing. */
      if (!PENDING_DELETE.has(error.code)) throw error;
    }
    return sample;
  } finally {
    try { fs.rmSync(temp, { force: true }); } catch { /* temporary file already moved */ }
    try { fs.rmdirSync(lock); } catch { /* stale sample lock already removed */ }
  }
}

/* ── the command's identity: script + its flags (a `--check` and a full build are different jobs) ── */
export function commandKey(argv = process.argv) {
  const script = argv[1] ? path.basename(argv[1]) : 'node';
  const args = argv.slice(2);
  const flags = args.flatMap((arg, i) => {
    if (!arg.startsWith('--')) return [];
    const [name, inline] = arg.split('=', 2);
    const value = inline ?? args[i + 1];
    const amount = /^\d+$/u.test(value ?? '') ? Number(value) : NaN;
    return [Number.isSafeInteger(amount) ? name + '≤' + (amount > 0 ? 2 ** Math.ceil(Math.log2(amount)) : 0) : name];
  });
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
/* ⚠ "NOT FREE YET" HAS MORE THAN ONE SPELLING. On Windows a directory another process is removing stays in a
   delete-pending state until its last handle closes, and mkdir on it answers EPERM (sometimes EACCES or EBUSY),
   in place of EEXIST. On 2026-12-03 the Americas and South Asia history builds both failed with EPERM from
   mkdir on this mutex. Retry these possible hand-over errors through the queue's existing wait deadline. */
const PENDING_DELETE = new Set(['EPERM', 'EACCES', 'EBUSY']);
export function tryMutex({ mkdir = fs.mkdirSync, writeFile = fs.writeFileSync } = {}) {
  try { mkdir(MUTEX()); }
  catch (e) {
    if (PENDING_DELETE.has(e.code)) return false;
    if (e.code !== 'EEXIST') throw e;
    let owner = NaN; let age = 0;
    try { owner = Number(fs.readFileSync(path.join(MUTEX(), 'owner'), 'utf8')); } catch { /* being written */ }
    try { age = Date.now() - fs.statSync(MUTEX()).mtimeMs; } catch { return false; }
    /* ⚠ A LIVE OWNER IS NOT PROOF OF A LIVE HOLD. The section this mutex guards is synchronous file I/O plus
       `decide` over one host sample — milliseconds — and every exit from it releases in `finally`. On 2026-12-03
       the mutex stayed from 18:04 to past 19:13 with its owner (PID 46184, build-hist-admin-surveys.mjs) alive the
       whole time, and every queued build on the machine waited behind it. A recycled PID reads as alive too. So
       a mutex older than STALE_MUTEX_MS is stale whoever it names; the worst a wrong call costs is one extra
       admission, where keeping it cost the whole queue. */
    const dead = age > STALE_MUTEX_MS || (Number.isSafeInteger(owner) && owner > 0 && !pidAlive(owner));
    if (dead) { try { fs.rmSync(MUTEX(), { recursive: true, force: true }); } catch { /* raced */ } }
    return false;
  }
  /* A stale owner-less directory can be reaped while this process is paused. Publish exclusively so a
     successor's owner record survives, and leave ambiguous directories to the existing stale-lock check. */
  try {
    writeFile(path.join(MUTEX(), 'owner'), String(process.pid), { flag: 'wx' });
    return true;
  } catch (e) {
    if (PENDING_DELETE.has(e.code) || e.code === 'ENOENT' || e.code === 'EEXIST') return false;
    throw e;
  }
}
/* ten polls (estimate, not a measurement of the section): far beyond the millisecond section above, short enough that a stuck hold costs the machine seconds, not the hour it cost on 2026-12-03 */
const STALE_MUTEX_MS = 10 * POLL_MS;
/* release only what is still ours: past STALE_MUTEX_MS a waiter may have reaped this mutex and taken a new one */
export function releaseMutex() {
  try { if (Number(fs.readFileSync(path.join(MUTEX(), 'owner'), 'utf8')) !== process.pid) return; } catch { return; }
  try { fs.rmSync(MUTEX(), { recursive: true, force: true }); } catch { /* gone */ }
}
function pidAlive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }

/* one queue over the current directory and the old one(s): by ticket name (time, then pid), each ticket once */
function readTickets() {
  const seen = new Map();
  for (const dir of [LOCK_DIR, ...LEGACY_LOCK_DIRS]) {
    let names = [];
    try { names = fs.readdirSync(dir).filter(n => n.startsWith('t-') && n.endsWith('.json')); } catch { continue; }
    for (const n of names) {
      if (seen.has(n)) continue;   /* our own mirror, or a ticket already read from the current directory */
      try { seen.set(n, { file: path.join(dir, n), ...JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) }); }
      catch { /* being written or removed */ }
    }
  }
  return [...seen.keys()].sort().map((n) => seen.get(n));
}
const mirrorsOf = (file) => LEGACY_LOCK_DIRS.map((d) => path.join(d, path.basename(file)));
const writeTicket = t => {
  const { file, ...body } = t;
  fs.writeFileSync(file, JSON.stringify(body));
  for (const m of mirrorsOf(file)) { try { fs.writeFileSync(m, JSON.stringify(body)); } catch { /* old directory gone */ } }
};
const removeTicket = (file) => { for (const p of [file, ...mirrorsOf(file)]) { try { fs.rmSync(p, { force: true }); } catch { /* gone */ } } };

function queueInput(tickets, sample) {
  const owners = tickets.map(t => t.pid).filter(pidAlive);
  const live = processTrees(sample.rows, owners, 'rss');
  for (const pid of owners) if (!live.has(pid)) live.set(pid, 0);
  return {
    tickets, live, privateUsage: processTrees(sample.rows, owners, 'privateMB'),
    freeMB: memoryHeadroom(sample),
    commitFreeMB: sample.commit == null ? Infinity : sample.commit - 0.15 * sample.commitLimit,
    cpuSaturated: sample.cpuPressureSince != null && sample.at - sample.cpuPressureSince >= CPU_PRESSURE_MS,
  };
}

function memoryHeadroom(sample) {
  if (sample.memoryPressure >= 2 || sample.swapGrowing) return 0;
  const available = process.platform === 'win32' ? Math.min(sample.available, os.freemem() / MB) : sample.available;
  return available - 0.15 * sample.total;
}

function remainingMemory(running, physicalByPid, privateByPid, freeMB, commitFreeMB) {
  const remaining = (usage, t) => Math.max(0, t.expectMB - (usage.get(t.pid) || 0));
  const physical = freeMB - running.reduce((sum, ticket) => sum + remaining(physicalByPid, ticket), 0);
  const commit = commitFreeMB - running.reduce((sum, ticket) => sum + remaining(privateByPid, ticket), 0);
  return { physical, commit };
}

/** Memory available for growth, or for the first worker using the process's admitted reservation. */
export function workerAllowance({ id, tickets, live, privateUsage = live, freeMB, commitFreeMB = Infinity, cpuSaturated = false },
  { useReservation = false } = {}) {
  const alive = tickets.filter(t => live.has(t.pid));
  const own = alive.find(t => t.id === id && t.state === 'running');
  if (!own || cpuSaturated) return 0;
  const others = alive.filter(t => t.id !== id);
  // Give running and queued peers their reservations before spending more on parallelism.
  const { physical, commit } = remainingMemory(others, live, privateUsage, freeMB, commitFreeMB);
  if (useReservation) return Math.max(0, Math.min(physical, commit));
  const extra = Math.min((live.get(own.pid) || 0) + physical, (privateUsage.get(own.pid) || 0) + commit) - own.expectMB;
  return Math.max(0, extra);
}

let localWorkerMB = 0;

/** A worker pool grows the running process's ticket before spawning a worker. */
export function reserveWorkerMemory(mb, { required = false } = {}) {
  const id = process.env.INTMAP_HEAVY_SLOT;
  const amount = Math.ceil(mb);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('heavy-lock: invalid worker reservation');
  if (!id || process.env.CI) {
    const sample = hostSample();
    if (!sample || memoryHeadroom(sample) < localWorkerMB + amount) return null;
    localWorkerMB += amount;
    let released = false;
    return () => { if (!released) { localWorkerMB -= amount; released = true; } };
  }
  const sample = sharedHostSample();
  if (!sample || !tryMutex()) return null;
  let increase = amount;
  try {
    const tickets = readTickets();
    const own = tickets.find(t => t.id === id && t.state === 'running');
    if (!own) return null;
    const input = queueInput(tickets, sample);
    // Optional growth yields to queued jobs. Essential work already admitted may consume the host surplus.
    if (required) input.tickets = input.tickets.filter(t => t.state === 'running');
    if (workerAllowance({ id, ...input }, { useReservation: required }) < amount) return null;
    if (required) {
      const used = Math.max(input.live.get(own.pid) || 0, input.privateUsage.get(own.pid) || 0);
      increase = Math.max(0, used + amount - own.expectMB);
    }
    own.expectMB += increase;
    writeTicket(own);
  } finally { releaseMutex(); }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    while (!tryMutex()) await new Promise(done => setTimeout(done, POLL_MS));
    try {
      const own = readTickets().find(t => t.id === id && t.state === 'running');
      if (own) { own.expectMB -= increase; writeTicket(own); }
    } finally { releaseMutex(); }
  };
}

/** Wait only for the worker required to make progress. Extra parallelism never queues separately. */
export async function waitForWorkerMemory(mb, maxWaitMs = MAX_WAIT_MS) {
  const deadline = Date.now() + maxWaitMs;
  for (;;) {
    const release = reserveWorkerMemory(mb, { required: true });
    if (release) return release;
    if (Date.now() >= deadline) throw new Error('heavy-lock: the worker needs about ' + Math.ceil(mb) + ' MiB of additional memory');
    await new Promise(done => setTimeout(done, POLL_MS));
  }
}

/* ── the decision, pure so it can be tested: who of the waiters may start now ── */
export function decide({ tickets, live, freeMB, privateUsage = live, commitFreeMB = Infinity, cpuSaturated = false,
  now = Date.now(), priorityAfterMs = HEAD_PRIORITY_MS }) {
  const alive = tickets.filter(t => live.has(t.pid));
  const dead = tickets.filter(t => !live.has(t.pid));
  const running = alive.filter(t => t.state === 'running');
  const waiting = alive.filter(t => t.state === 'waiting');
  const stillNeeded = (usage, t) => Math.max(0, t.expectMB - (usage.get(t.pid) || 0));
  /* Legacy tickets without a timestamp are eligible for the same priority as old tickets. */
  const hasPriority = (t) => { const since = Date.parse(t.since); return !Number.isFinite(since) || now - since >= priorityAfterMs; };
  let { physical, commit } = remainingMemory(running, live, privateUsage, freeMB, commitFreeMB);
  const physicalAfterRunning = freeMB + running.reduce((sum, t) => sum + (live.get(t.pid) || 0), 0);
  const commitAfterRunning = commitFreeMB + running.reduce((sum, t) => sum + (privateUsage.get(t.pid) || 0), 0);
  const admit = [], reserving = [], fitsAfterRelease = (rss, allocation) =>
    physicalAfterRunning >= rss && commitAfterRunning >= allocation;
  for (const w of waiting) {
    const rss = stillNeeded(live, w), allocation = stillNeeded(privateUsage, w);
    const fits = !cpuSaturated && physical >= rss && commit >= allocation;
    if (fits) admit.push(w);
    else if (hasPriority(w) && fitsAfterRelease(rss, allocation)) reserving.push(w);
    else continue;
    physical -= rss;
    commit -= allocation;
  }
  return { admit, dead, running, waiting, reserving };
}

export function sizedCommandKey(key, bytes) {
  return bytes > 0 ? key + ' [input ≤ ' + 2 ** Math.ceil(Math.log2(bytes)) + ' B]' : key;
}

function argumentInputBytes(args = process.argv.slice(2)) {
  return args.reduce((bytes, arg) => {
    const name = arg.startsWith('--') ? arg.split('=').at(1) : arg;
    if (!name) return bytes;
    try {
      const info = fs.statSync(name, { throwIfNoEntry: false });
      return bytes + (info?.isFile() ? info.size : 0);
    } catch { return bytes; }
  }, 0);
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
export async function heavySlot({ key: command = commandKey(), inputBytes = argumentInputBytes(), estimateMB = 0,
  elastic = false, maxWaitMs = MAX_WAIT_MS, log = m => process.stderr.write(`heavy-lock: ${m}\n`) } = {}) {
  const key = sizedCommandKey(command, inputBytes);
  if (held) return held;
  if (process.env.CI) return (held = { key, skipped: 'CI' });
  if (process.env.INTMAP_HEAVY_SLOT) return (held = { key, inherited: process.env.INTMAP_HEAVY_SLOT });
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  // Elastic pools reserve workers separately, so a previous whole-process peak is not a minimum.
  const learned = elastic ? null : learnedPeak(key);
  const expectMB = Math.ceil(Math.max(estimateMB, learned ?? (estimateMB || v8.getHeapStatistics().heap_size_limit / MB)));
  const ceiling = Math.floor(0.85 * Math.min(os.totalmem(), process.constrainedMemory?.() || Infinity) / MB);
  if (expectMB > ceiling) throw Object.assign(new Error('heavy-lock: ' + key + ' needs ~' + expectMB + ' MB, above this host’s ' + ceiling
    + ' MB RAM budget. Use a smaller chunk size or a larger runner.'), { code: 'HEAVY_ADMISSION' });
  const id = `t-${Date.now().toString().padStart(15, '0')}-${String(process.pid).padStart(7, '0')}`;
  const ticket = { file: path.join(LOCK_DIR, id + '.json'), id, pid: process.pid, key, cwd: process.cwd(),
    expectMB, inputBytes, learned: learned != null, state: 'waiting', since: new Date().toISOString() };
  writeTicket(ticket);
  let sampler, sampledPeak = 0;
  const cleanup = () => {
    clearInterval(sampler);
    if (ticket.state === 'running') {
      try { recordPeak(key, Math.max(sampledPeak, peakOfThisProcessMB())); } catch { /* lock dir gone */ }
    }
    removeTicket(ticket.file);
  };
  process.on('exit', cleanup);
  const queuedAt = Date.now();
  let lastSay = 0, sample = null, sampledAt = 0;
  for (;;) {
    if (Date.now() - queuedAt >= maxWaitMs) {
      cleanup();
      process.off('exit', cleanup);
      throw Object.assign(new Error('heavy-lock: ' + key + ' could not fit within ' + Math.ceil(maxWaitMs / 1000)
        + ' s. Run node scripts/heavy-lock.mjs status to see the host and queue.'), { code: 'HEAVY_ADMISSION' });
    }
    if (Date.now() - sampledAt >= SAMPLE_MS) {
      sample = sharedHostSample();
      sampledAt = Date.now();
    }
    if (tryMutex()) {
      let admitted = false; let view = null;
      try {
        if (sample) {
          const tickets = readTickets();
          view = decide(queueInput(tickets, sample));
          for (const d of view.dead) removeTicket(d.file);
          if (view.admit.some(t => t.id === id)) {
            ticket.state = 'running'; ticket.started = new Date().toISOString(); writeTicket(ticket); admitted = true;
          }
        }
      } finally { releaseMutex(); }
      if (admitted) {
        sampler = setInterval(() => {
          const next = sharedHostSample();
          if (next) sampledPeak = Math.max(sampledPeak,
            processTrees(next.rows, [process.pid], 'rss').get(process.pid) ?? 0,
            processTrees(next.rows, [process.pid], 'privateMB').get(process.pid) ?? 0);
        }, SAMPLE_MS).unref();
        process.env.INTMAP_HEAVY_SLOT = id;
        if (lastSay) log(`admitted ${key} (expect ${expectMB} MB${learned == null ? ', first run here' : ''})`);
        return (held = ticket);
      }
      if (view && Date.now() - lastSay > 60000) {
        lastSay = Date.now();
        /* what actually holds this ticket back: the running jobs and the earlier waiters that now claim their need */
        const ahead = [...view.running, ...view.reserving.filter(t => t.id < id)];
        const own = view.reserving.some(t => t.id === id) ? ' (waited long enough: nothing new passes it now)' : '';
        log(`waiting${own}: ${key} needs ~${expectMB} MB, ${Math.round(memoryHeadroom(sample))} MB admissible; held back by: ` +
          ahead.map(t => `${t.key} [pid ${t.pid}, ${t.state}, ~${t.expectMB} MB, ${t.cwd}]`).join('; '));
      }
    }
    await new Promise(r => setTimeout(r, POLL_MS));
  }
}

/** The one line a heavy script carries: queue only when this file IS the process's entry point — the same
 *  module imported by another script or a test (28 importers of build-hist-* on 2026-12-03) takes no slot. */
export async function heavyEntry(moduleUrl, options) {
  if (!process.argv[1] || path.resolve(process.argv[1]) !== fileURLToPath(moduleUrl)) return null;
  return heavySlot(options);
}

/* ── CLI ── */
async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'status' || !cmd) {
    const sample = hostSample();
    const t = readTickets();
    const live = sample ? processTrees(sample.rows, t.map(x => x.pid), 'rss') : new Map();
    console.log(`lock dir: ${LOCK_DIR}`);
    console.log(sample ? `available RAM: ${Math.round(sample.available)} MB of ${Math.round(sample.total)} MB; commit remaining: ${sample.commit == null ? 'unobserved' : Math.round(sample.commit) + ' MB'}` : 'host resources: unobserved');
    if (!t.length) console.log('queue: empty');
    for (const x of t) console.log(`${pidAlive(x.pid) ? x.state.padEnd(8) : 'DEAD    '} pid ${x.pid}  ~${x.expectMB} MB${x.learned ? '' : ' (first run)'}  tree RSS ${live.has(x.pid) ? Math.round(live.get(x.pid)) + ' MB' : 'unobserved'}  ${x.key}  ${x.cwd}`);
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
