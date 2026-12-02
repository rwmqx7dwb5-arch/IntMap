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
import { decide, commandKey } from '../scripts/heavy-lock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK = pathToFileURL(path.join(ROOT, 'scripts', 'heavy-lock.mjs')).href;

const T = (id, pid, state, expectMB) => ({ id, pid, state, expectMB, file: id, key: id });

test('decide: nothing running → the head starts whatever it needs (the queue cannot deadlock itself)', () => {
  const r = decide({ tickets: [T('t1', 1, 'waiting', 99999)], live: new Map([[1, 10]]), freeMB: 100 });
  assert.deepEqual(r.admit.map(t => t.id), ['t1']);
});

test('decide: a job that does not fit next to a running one waits; what the holder may still grow into counts', () => {
  const live = new Map([[1, 2000], [2, 10]]);
  const tickets = [T('t1', 1, 'running', 8000), T('t2', 2, 'waiting', 5000)];
  assert.deepEqual(decide({ tickets, live, freeMB: 10000 }).admit, []);            /* 10000 − (8000−2000) < 5000 */
  assert.deepEqual(decide({ tickets, live, freeMB: 12000 }).admit.map(t => t.id), ['t2']);
});

test('decide: a small job passes a big waiting one only when the big one still fits after it', () => {
  const live = new Map([[1, 1000], [2, 10], [3, 10]]);
  const tickets = [T('t1', 1, 'running', 1000), T('t2', 2, 'waiting', 20000), T('t3', 3, 'waiting', 500)];
  assert.deepEqual(decide({ tickets, live, freeMB: 10000 }).admit, []);             /* the big one keeps its claim */
  assert.deepEqual(decide({ tickets, live, freeMB: 30000 }).admit.map(t => t.id), ['t2', 't3']);
});

test('decide: a ticket whose process is gone is dropped, running or waiting', () => {
  const r = decide({ tickets: [T('t1', 1, 'running', 30000), T('t2', 2, 'waiting', 30000)], live: new Map([[2, 10]]), freeMB: 100 });
  assert.deepEqual(r.dead.map(t => t.id), ['t1']);
  assert.deepEqual(r.admit.map(t => t.id), ['t2']);
});

test('commandKey: the script and its flags, not their values (a --check and a build are different jobs)', () => {
  assert.equal(commandKey(['node', '/x/scripts/build-hist-clio.mjs', '--check']), 'build-hist-clio.mjs --check');
  assert.equal(commandKey(['node', '/x/scripts/a.mjs', '--report=big', 'pos']), 'a.mjs --report');
});

/* ── real processes against a private lock dir ── */
const holder = (dir, ms) => spawn(process.execPath, ['--input-type=module', '-e',
  `import { heavySlot } from ${JSON.stringify(LOCK)}; await heavySlot({ key: 'job', log(){} });
   console.log('IN', Date.now()); await new Promise(r => setTimeout(r, ${ms})); console.log('OUT', Date.now());`],
  { env: { ...process.env, CI: '', INTMAP_HEAVY_SLOT: '', INTMAP_HEAVY_LOCK_DIR: dir, INTMAP_HEAVY_POLL_MS: '50' } });
const times = p => new Promise(res => { let s = ''; p.stdout.on('data', d => s += d); p.on('exit', () => res(Object.fromEntries(s.trim().split('\n').map(l => l.split(' ')).map(([k, v]) => [k, Number(v)])))); });
test('two processes whose expectation exceeds free memory run one after the other, and the peak is learned', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  /* an observed peak larger than this machine (the file name heavy-lock.mjs derives from the key): never two at once */
  fs.mkdirSync(path.join(dir, 'peaks'));
  fs.writeFileSync(path.join(dir, 'peaks', createHash('sha1').update('job').digest('hex').slice(0, 16) + '.json'),
    JSON.stringify({ key: 'job', peaksMB: [Math.ceil(os.totalmem() / 2 ** 20) * 4] }));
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

test('a holder that died holding the slot does not block the next one', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-lock-'));
  const gone = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))']).stdout.toString();
  fs.writeFileSync(path.join(dir, 't-000000000000001-0000001.json'),
    JSON.stringify({ id: 't-000000000000001-0000001', pid: Number(gone), key: 'dead', state: 'running', expectMB: 10 ** 7 }));
  const t = await times(holder(dir, 10));
  assert.ok(t.IN, 'admitted despite the dead holder');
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
  const missing = [...new Set([...declared, ...family])].filter(f => !/await heavyEntry\(import\.meta\.url\)/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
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
