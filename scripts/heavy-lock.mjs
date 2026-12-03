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

export const LOCK_DIR = process.env.INTMAP_HEAVY_LOCK_DIR
  || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.cache'), 'intmap-locks', 'heavy');
const MB = 1024 * 1024;
const POLL_MS = Number(process.env.INTMAP_HEAVY_POLL_MS) || 2000;
const MAX_WAIT_MS = 20 * 60_000;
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
    fs.writeFileSync(temp, JSON.stringify(sample));
    fs.renameSync(temp, cache);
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

function queueInput(tickets, sample) {
  const owners = tickets.map(t => t.pid).filter(pidAlive);
  const live = processTrees(sample.rows, owners, 'rss');
  for (const pid of owners) if (!live.has(pid)) live.set(pid, 0);
  return {
    tickets, live, privateUsage: processTrees(sample.rows, owners, 'privateMB'),
    freeMB: Math.min(sample.available, os.freemem() / MB) - 0.15 * sample.total,
    commitFreeMB: sample.commit == null ? Infinity : sample.commit - 0.15 * sample.commitLimit,
    cpuSaturated: sample.cpuPressureSince != null && sample.at - sample.cpuPressureSince >= CPU_PRESSURE_MS,
  };
}

function remainingMemory(running, physicalByPid, privateByPid, freeMB, commitFreeMB) {
  const remaining = (usage, t) => Math.max(0, t.expectMB - (usage.get(t.pid) || 0));
  const physical = freeMB - running.reduce((sum, ticket) => sum + remaining(physicalByPid, ticket), 0);
  const commit = commitFreeMB - running.reduce((sum, ticket) => sum + remaining(privateByPid, ticket), 0);
  return { physical, commit };
}

/** How much extra expected private and resident memory this running process can reserve. */
export function workerAllowance({ id, tickets, live, privateUsage = live, freeMB, commitFreeMB = Infinity, cpuSaturated = false }) {
  const alive = tickets.filter(t => live.has(t.pid));
  const own = alive.find(t => t.id === id && t.state === 'running');
  if (!own || cpuSaturated) return 0;
  const others = alive.filter(t => t.id !== id);
  // Give running and queued peers their reservations before spending more on parallelism.
  const { physical, commit } = remainingMemory(others, live, privateUsage, freeMB, commitFreeMB);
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
    if (os.freemem() / MB - 0.15 * os.totalmem() / MB < localWorkerMB + amount) return null;
    localWorkerMB += amount;
    let released = false;
    return () => { if (!released) { localWorkerMB -= amount; released = true; } };
  }
  const sample = sharedHostSample();
  if (!sample || !tryMutex()) return null;
  try {
    const tickets = readTickets();
    const own = tickets.find(t => t.id === id && t.state === 'running');
    if (!own) return null;
    const input = queueInput(tickets, sample);
    // Optional growth yields to queued jobs. Essential work already admitted may consume the host surplus.
    if (required) input.tickets = input.tickets.filter(t => t.state === 'running');
    if (workerAllowance({ id, ...input }) < amount) return null;
    own.expectMB += amount;
    writeTicket(own);
  } finally { releaseMutex(); }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    while (!tryMutex()) await new Promise(done => setTimeout(done, POLL_MS));
    try {
      const own = readTickets().find(t => t.id === id && t.state === 'running');
      if (own) { own.expectMB -= amount; writeTicket(own); }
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
export function decide({ tickets, live, freeMB, privateUsage = live, commitFreeMB = Infinity, cpuSaturated = false }) {
  const alive = tickets.filter(t => live.has(t.pid));
  const dead = tickets.filter(t => !live.has(t.pid));
  const running = alive.filter(t => t.state === 'running');
  const waiting = alive.filter(t => t.state === 'waiting');
  const stillNeeded = (usage, t) => Math.max(0, t.expectMB - (usage.get(t.pid) || 0));
  let { physical, commit } = remainingMemory(running, live, privateUsage, freeMB, commitFreeMB);
  const admit = [];
  for (const w of waiting) {
    const rss = stillNeeded(live, w), allocation = stillNeeded(privateUsage, w);
    if (!cpuSaturated && physical >= rss && commit >= allocation) admit.push(w);
    physical -= rss;
    commit -= allocation;
  }
  return { admit, dead, running, waiting };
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
  const ceiling = Math.floor(0.85 * os.totalmem() / MB);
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
    try { fs.rmSync(ticket.file, { force: true }); } catch { /* gone */ }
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
          for (const d of view.dead) { try { fs.rmSync(d.file, { force: true }); } catch { /* raced */ } }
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
