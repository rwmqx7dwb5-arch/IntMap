/* (heavy-build-guard) One admission queue for memory-heavy work across every session on the machine.
 * 2026-12-02: ~19 sessions ran the history generators at once (23.2 + 9.9 + 5.3 GB, 0.0 GB free) and the
 * desktop app froze. These checks hold the queue's promises: a job that does not fit waits for the one that
 * runs, a dead holder does not block anyone, a small job passes a big one only when that costs the big one
 * nothing, the observed peak becomes the next expectation, and every heavy entry point carries the call. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decide, commandKey, sizedCommandKey, tryMutex, workerAllowance } from '../scripts/heavy-lock.mjs';
import { verifyReceipt } from '../scripts/heavy-job.mjs';
import { linuxMemory, pressureSince, processTrees } from '../scripts/lib/host-resources.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK = pathToFileURL(path.join(ROOT, 'scripts', 'heavy-lock.mjs')).href;

const T = (id, pid, state, expectMB) => ({ id, pid, state, expectMB, file: id, key: id });

test('Linux uses reclaimable host memory within the effective container limit', () => {
  const MiB = 1024 * 1024;
  const meminfo = 'MemFree: 51200 kB\nMemAvailable: 1024000 kB\n';
  assert.deepEqual(linuxMemory(meminfo, 50 * MiB, 5000 * MiB, 0, 0), { available: 1000, total: 5000 });
  assert.deepEqual(linuxMemory(meminfo, 50 * MiB, 5000 * MiB, 600 * MiB, 175 * MiB), { available: 175, total: 600 });
  assert.deepEqual(linuxMemory('', 50 * MiB, 5000 * MiB, 0, 0), { available: 50, total: 5000 });
});

test('decide: the first ticket waits for RAM, Windows commit headroom and sustained CPU pressure', () => {
  const input = { tickets: [T('t1', 1, 'waiting', 8192)], live: new Map([[1, 10]]) };
  for (const freeMB of [0, 64]) assert.deepEqual(decide({ ...input, freeMB }).admit, []);
  assert.deepEqual(decide({ ...input, freeMB: 10000, commitFreeMB: 64 }).admit, []);
  assert.deepEqual(decide({ ...input, freeMB: 10000, cpuSaturated: true }).admit, []);
  assert.deepEqual(decide({ ...input, freeMB: 10000, commitFreeMB: 10000 }).admit.map(t => t.id), ['t1']);
});

test('grandchildren contribute to both memory measures; sampling gaps end a CPU streak', () => {
  const rows = [
    { pid: 1, parent: 0, rss: 50, privateMB: 60 },
    { pid: 2, parent: 1, rss: 300, privateMB: 500 },
    { pid: 3, parent: 2, rss: 20, privateMB: 40 },
    { pid: 4, parent: 0, rss: 8000, privateMB: 9000 },
  ];
  assert.deepEqual([...processTrees(rows, [1], 'rss')], [[1, 370]]);
  assert.deepEqual([...processTrees(rows, [1], 'privateMB')], [[1, 600]]);
  const sample = (at, total, idle) => ({ at, counters: { total, idle } });
  const since = pressureSince(sample(0, 0, 0), sample(5000, 100, 4));
  assert.equal(since, 0);
  assert.equal(pressureSince(sample(5000, 100, 4), sample(10_000, 200, 8), since), 0);
  assert.equal(pressureSince(sample(10_000, 200, 8), sample(50_000, 300, 12), since), null);
  assert.equal(pressureSince(sample(5000, 100, 4), sample(10_000, 200, 80), since), null);
  assert.equal(sizedCommandKey('job', 257), 'job [input ≤ 512 B]');
});

test('decide: a job that does not fit next to a running one waits; what the holder may still grow into counts', () => {
  const live = new Map([[1, 2000], [2, 10]]);
  const tickets = [T('t1', 1, 'running', 8000), T('t2', 2, 'waiting', 5000)];
  assert.deepEqual(decide({ tickets, live, freeMB: 10000 }).admit, []);            /* 10000 − (8000−2000) < 5000 */
  assert.deepEqual(decide({ tickets, live, freeMB: 12000 }).admit.map(t => t.id), ['t2']);
});

test('decide: a small job passes a head that cannot fit even when running work finishes', () => {
  const live = new Map([[1, 1000], [2, 10], [3, 10]]);
  const tickets = [T('t1', 1, 'running', 1000), T('t2', 2, 'waiting', 20000), T('t3', 3, 'waiting', 500)];
  assert.deepEqual(decide({ tickets, live, freeMB: 10000 }).admit.map(t => t.id), ['t3']);
  assert.deepEqual(decide({ tickets, live, freeMB: 30000 }).admit.map(t => t.id), ['t2', 't3']);
});

test('decide: backfill — jobs that fit pass blocked heads until a head has waited long enough (2026-12-04, measured)', () => {
  /* the South Asia session: ~7.5 GB free, two ~8.4 GB jobs from other sessions first, then a 1 GB rebuild and a
     4.7 GB check:static — neither of the two behind was admitted within 1,200 s */
  const now = Date.parse('2026-12-04T03:00:00Z');
  const ago = (min) => new Date(now - min * 60_000).toISOString();
  const W = (id, pid, mb, min) => ({ ...T(id, pid, 'waiting', mb), since: ago(min) });
  const live = new Map([[1, 10], [2, 10], [3, 10], [4, 10]]);
  const priorityAfterMs = 10 * 60_000;
  const young = [W('t1', 1, 8400, 3), W('t2', 2, 8400, 2), W('t3', 3, 1000, 1), W('t4', 4, 4700, 1)];
  const r = decide({ tickets: young, live, freeMB: 7500, now, priorityAfterMs });
  assert.deepEqual(r.admit.map(t => t.id), ['t3', 't4'], 'both fit together in 7.5 GB (1.0 + 4.7)');
  assert.deepEqual(r.reserving, []);
  /* only what fits: the 4.7 GB one does not fit beside the 1 GB one in 5 GB, the 1 GB one still passes */
  assert.deepEqual(decide({ tickets: young, live, freeMB: 5000, now, priorityAfterMs }).admit.map(t => t.id), ['t3']);
  /* A long wait alone cannot make a job eligible for a reservation. */
  const starving = [W('t1', 1, 8400, 11), W('t2', 2, 8400, 2), W('t3', 3, 1000, 1), W('t4', 4, 4700, 1)];
  const s = decide({ tickets: starving, live, freeMB: 7500, now, priorityAfterMs });
  assert.deepEqual(s.admit.map(t => t.id), ['t3', 't4']);
  assert.deepEqual(s.reserving, []);
  /* Current usage from a running job can make the reservation attainable. */
  live.set(5, 1000);
  const draining = [T('running', 5, 'running', 1000), ...starving];
  const waiting = decide({ tickets: draining, live, freeMB: 7500, now, priorityAfterMs });
  assert.deepEqual(waiting.admit, []);
  assert.deepEqual(waiting.reserving.map(t => t.id), ['t1']);
  const limited = decide({ tickets: draining, live, freeMB: 7500, commitFreeMB: 7200, now, priorityAfterMs });
  assert.deepEqual(limited.admit.map(t => t.id), ['t3', 't4']);
  assert.deepEqual(limited.reserving, []);
  /* and when the memory comes back it goes to the head first */
  assert.deepEqual(decide({ tickets: starving, live, freeMB: 9000, now, priorityAfterMs }).admit.map(t => t.id), ['t1']);
});

test('decide: a ticket whose process is gone is dropped, running or waiting', () => {
  const r = decide({ tickets: [T('t1', 1, 'running', 30000), T('t2', 2, 'waiting', 1000)], live: new Map([[2, 10]]), freeMB: 1000 });
  assert.deepEqual(r.dead.map(t => t.id), ['t1']);
  assert.deepEqual(r.admit.map(t => t.id), ['t2']);
});

test('commandKey: the script and its flags, not their values (a --check and a build are different jobs)', () => {
  assert.equal(commandKey(['node', '/x/scripts/build-hist-clio.mjs', '--check']), 'build-hist-clio.mjs --check');
  assert.equal(commandKey(['node', '/x/scripts/a.mjs', '--report=big', 'pos']), 'a.mjs --report');
});

test('worker growth reserves physical and private memory together and yields to queued work', () => {
  const own = T('own', 1, 'running', 8192);
  const running = T('other', 2, 'running', 4096);
  const waiting = T('next', 3, 'waiting', 1024);
  const input = { id: 'own', tickets: [own, running, waiting], live: new Map([[1, 512], [2, 1024], [3, 0]]),
    privateUsage: new Map([[1, 2048], [2, 3072], [3, 0]]), freeMB: 16_384, commitFreeMB: 12_288 };
  assert.equal(workerAllowance(input), 4096);
  assert.equal(workerAllowance({ ...input, tickets: [own, running], commitFreeMB: 16_384 }), 5632);
  assert.equal(workerAllowance({ ...input, freeMB: 512 }), 0);
  assert.equal(workerAllowance({ ...input, cpuSaturated: true }), 0);
  assert.notEqual(commandKey(['node', 'job.mjs', '--rows', '1000']), commandKey(['node', 'job.mjs', '--rows=1000000']));
  assert.equal(commandKey(['node', 'job.mjs', '--rows', '1000']), commandKey(['node', 'job.mjs', '--rows=1000']));
});

test('remote build receipts bind the output bytes to the requested revision and input manifests', () => {
  const patch = Buffer.from('verified build patch');
  const expected = { revision: 'revision-1', dataManifest: 'datasets-1', packageLock: 'dependencies-1' };
  const request = 'f'.repeat(24);
  const receipt = { version: 1, name: 'hist-clio', request, ...expected,
    patchSha256: createHash('sha256').update(patch).digest('hex') };
  assert.ok(verifyReceipt(receipt, 'hist-clio', request, expected, patch));
  assert.equal(verifyReceipt(receipt, 'hist-clio', request, { ...expected, revision: 'new' }, patch), false);
  assert.equal(verifyReceipt(receipt, 'hist-clio', '0'.repeat(24), expected, patch), false);
  assert.equal(verifyReceipt(receipt, 'hist-clio', request, expected, Buffer.alloc(0)), false);
});

test('a mutex being deleted or replaced waits; filesystem failures still surface', () => {
  /* 2026-12-03: two history builds died with EPERM on mkdir …\heavy\mutex before admission. */
  const err = (code) => () => { throw Object.assign(new Error(code), { code }); };
  const unexpectedWrite = () => assert.fail('a contender cannot publish the owner');
  for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
    assert.equal(tryMutex({ mkdir: err(code), writeFile: unexpectedWrite }), false, code);
  }
  assert.throws(() => tryMutex({ mkdir: err('ENOSPC'), writeFile: unexpectedWrite }), { code: 'ENOSPC' });

  const mkdir = () => {};
  for (const code of ['EPERM', 'EACCES', 'EBUSY', 'ENOENT', 'EEXIST']) {
    assert.equal(tryMutex({ mkdir, writeFile: err(code) }), false, code);
  }
  assert.throws(() => tryMutex({ mkdir, writeFile: err('ENOSPC') }), { code: 'ENOSPC' });
  assert.equal(tryMutex({
    mkdir,
    writeFile(file, value, options) {
      assert.equal(path.basename(file), 'owner');
      assert.equal(value, String(process.pid));
      assert.equal(options.flag, 'wx', 'never overwrite a successor’s owner');
    },
  }), true);
});

test('the first worker can use headroom inside its process reservation while honoring peers', () => {
  const input = {
    id: 'own', tickets: [T('own', 1, 'running', 4288), T('peer', 2, 'running', 1275)],
    live: new Map([[1, 720], [2, 334]]), freeMB: 6000,
  };
  assert.equal(workerAllowance(input), 1491, 'parallel growth is budgeted in addition to the existing ticket');
  assert.equal(workerAllowance(input, { useReservation: true }), 5059, 'an essential first worker may use reserved capacity');
  assert.equal(workerAllowance({ ...input, freeMB: 4200 }, { useReservation: true }), 3259, 'the peer still retains its reservation');
  assert.equal(workerAllowance({ ...input, cpuSaturated: true }, { useReservation: true }), 0);
});

/* ── real processes against a private lock dir ── */
const holder = (dir, ms, estimateMB = 85, hostRenameError = null) => spawn(process.execPath, ['--input-type=module', '-e',
  `import { registerHooks } from 'node:module';
   import fs from 'node:fs';
   import path from 'node:path';
   const code = ${JSON.stringify(hostRenameError)};
   if (code) {
     const rename = fs.renameSync;
     fs.renameSync = (from, to) => {
       if (path.basename(to) === 'host.json') throw Object.assign(new Error(code), { code });
       return rename(from, to);
     };
   }
   const host = 'data:text/javascript,' + encodeURIComponent(
     'export const hostSample=()=>({available:255,total:1000,at:Date.now(),rows:[]}); ' +
     'export const pressureSince=()=>null; export const processTrees=()=>new Map()');
   registerHooks({ resolve(id,ctx,next) { return id.endsWith('/host-resources.mjs') ? {url:host,shortCircuit:true} : next(id,ctx); } });
   const { heavySlot } = await import(${JSON.stringify(LOCK)});
   await heavySlot({ key: 'job', estimateMB: ${estimateMB}, maxWaitMs: 12000, log(){} });
   console.log('IN', Date.now()); await new Promise(r => setTimeout(r, ${ms})); console.log('OUT', Date.now());`],
  { env: { ...process.env, CI: '', INTMAP_HEAVY_SLOT: '', INTMAP_HEAVY_LOCK_DIR: dir, INTMAP_HEAVY_POLL_MS: '50' } });
const times = p => new Promise(res => { let s = ''; p.stdout.on('data', d => s += d); p.on('exit', () => res(Object.fromEntries(s.trim().split('\n').map(l => l.split(' ')).map(([k, v]) => [k, Number(v)])))); });
test('a fresh host reading can admit a job when Windows locks the shared cache during replacement', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-cache-replace-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = await times(holder(dir, 0, 85, 'EPERM'));
  assert.ok(result.IN, 'the fresh sample remained usable');
  assert.ok(!fs.existsSync(path.join(dir, 'host.json')), 'the simulated replacement did fail');
});
test('two processes that fit singly but not together enter sequentially and record observed peaks', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  fs.mkdirSync(path.join(dir, 'peaks'));
  fs.writeFileSync(path.join(dir, 'peaks', createHash('sha1').update('job').digest('hex').slice(0, 16) + '.json'),
    JSON.stringify({ key: 'job', peaksMB: [85] }));
  const a = holder(dir, 600); await new Promise(r => setTimeout(r, 200));
  const b = holder(dir, 10);
  const [ta, tb] = await Promise.all([times(a), times(b)]);
  assert.ok(ta.IN && tb.IN, 'both ran');
  assert.ok(tb.IN >= ta.OUT, `the second started (${tb.IN}) only after the first ended (${ta.OUT})`);
  const peaks = fs.readdirSync(path.join(dir, 'peaks')).map(n => JSON.parse(fs.readFileSync(path.join(dir, 'peaks', n), 'utf8')));
  assert.ok(peaks[0].peaksMB.length === 3 && peaks[0].peaksMB.slice(1).every(n => n > 0 && n < 4096), JSON.stringify(peaks));
  assert.deepEqual(fs.readdirSync(dir).filter(n => n.startsWith('t-')), [], 'tickets removed on exit');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an impossible ticket exits with a sizing diagnosis and leaves no queue file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  const child = holder(dir, 10, Math.ceil(os.totalmem() / 2 ** 20) * 4);
  let stderr = '';
  child.stderr.on('data', data => { stderr += data; });
  const status = await new Promise(done => child.on('exit', done));
  assert.equal(status, 1);
  assert.match(stderr, /above this host/);
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a dead holder and an interrupted owner write do not block the next process', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  const gone = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))']).stdout.toString();
  fs.writeFileSync(path.join(dir, 't-000000000000001-0000001.json'),
    JSON.stringify({ id: 't-000000000000001-0000001', pid: Number(gone), key: 'dead', state: 'running', expectMB: 10 ** 7 }));
  const mutex = path.join(dir, 'mutex');
  fs.mkdirSync(mutex);
  fs.writeFileSync(path.join(mutex, 'owner'), '');
  fs.utimesSync(mutex, 1, 1);
  const t = await times(holder(dir, 10));
  assert.ok(t.IN, 'admitted despite the dead holder');
  assert.equal(fs.existsSync(mutex), false, 'the abandoned mutex was replaced and then released');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a mutex held past the stale bound by a LIVE owner does not stall the queue (2026-12-03: 18:04→19:13)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  const mutex = path.join(dir, 'mutex');
  fs.mkdirSync(mutex);
  fs.writeFileSync(path.join(mutex, 'owner'), String(process.pid));     /* alive for the whole test */
  fs.utimesSync(mutex, 1, 1);
  const t = await times(holder(dir, 10));
  assert.ok(t.IN, 'admitted although the stale mutex names a live process');
  assert.equal(fs.existsSync(mutex), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a holder releases only the mutex that still names it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  const mutex = path.join(dir, 'mutex');
  /* the child takes the mutex, a waiter reaps it as stale and a successor (pid 1) takes it; the child's release
     must leave the successor's mutex in place */
  const r = spawnSync(process.execPath, ['--input-type=module', '-e',
    `import fs from 'node:fs'; import path from 'node:path';
     const { tryMutex, releaseMutex } = await import(${JSON.stringify(LOCK)});
     if (!tryMutex()) throw new Error('could not take a free mutex');
     fs.writeFileSync(path.join(${JSON.stringify(mutex)}, 'owner'), '1');
     releaseMutex(); process.stdout.write('ok');`],
  { env: { ...process.env, INTMAP_HEAVY_LOCK_DIR: dir }, encoding: 'utf8' });
  assert.equal(r.stdout, 'ok', r.stderr);
  assert.ok(fs.existsSync(mutex));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a module imported by another script takes no slot; only the entry point queues', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  const fill = pathToFileURL(path.join(ROOT, 'scripts', 'build-hist-admin-fill.mjs')).href;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(fill)}); process.stdout.write('imported')`],
    { env: { ...process.env, CI: '', INTMAP_HEAVY_SLOT: '', INTMAP_HEAVY_LOCK_DIR: dir }, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.stdout, 'imported', r.stderr);
  assert.ok(!fs.existsSync(path.join(dir, 'peaks')), 'no ticket was taken, so no peak was recorded');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('every history generator and every script that declares a bigger heap carries the queue', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const declared = Object.values(pkg.scripts).flatMap(s => [...s.matchAll(/--max-old-space-size=\d+\s+(scripts\/\S+\.mjs)/g)].map(m => m[1]));
  const family = fs.readdirSync(path.join(ROOT, 'scripts')).filter(n => /^build-hist-.*\.mjs$/.test(n)).map(n => `scripts/${n}`);
  const missing = [...new Set([...declared, ...family])].filter(f => !/await heavyEntry\(import\.meta\.url(?:[,)])/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
  assert.ok(declared.length > 0 && family.length > 0);
  assert.deepEqual(missing, []);
});

test('worktree done: ends what names the finished worktree, spares itself, its starters and a sibling worktree', async () => {
  const { processesUsing } = await import('../scripts/lib/worktree-processes.mjs');
  const wt = path.resolve(process.platform === 'win32' ? 'C:/Users/u/AppData/Local/Temp/intmap-worktrees/wt-a' : '/tmp/intmap-worktrees/wt-a');
  const fwd = wt.split(path.sep).join('/');
  const msys = process.platform === 'win32' ? '/c/Users/u/AppData/Local/Temp/intmap-worktrees/wt-a' : fwd;
  const list = [
    { pid: 1, ppid: 0, cmd: 'claude.exe' },
    { pid: 2, ppid: 1, cmd: `bash -c "cd ${msys} && node scripts/worktree.mjs done"` },        /* the shell running done */
    { pid: 3, ppid: 2, cmd: 'node scripts/worktree.mjs done' },                                  /* done itself */
    { pid: 4, ppid: 1, cmd: `bash -c "cd ${msys} && gh pr checks 9 --watch"` },                  /* a leftover watcher */
    { pid: 5, ppid: 1, cmd: `bash -c "until mkdir x; do sleep 60; done; cd ${fwd}; npm run build"` },
    { pid: 6, ppid: 1, cmd: `node ${path.join(wt, 'scripts', 'x.mjs')}` },                     /* the native form */
    { pid: 7, ppid: 1, cmd: `bash -c "cd ${msys}-b && npm test"` },                              /* wt-a-b: another worktree */
  ];
  assert.deepEqual(processesUsing(wt, list, 3).map((p) => p.pid), [4, 5, 6]);
});
