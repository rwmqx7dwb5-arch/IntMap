#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverCapabilityIds } from '../supabase/functions/_shared/atlas-server-caps.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'http://atlas-compute.test';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const inputOf = count => ({ count, multiplier: 31, modulus: 997 });

function referenceValue({ count, multiplier, modulus }) {
  const cycles = Math.floor(count / modulus);
  let total = cycles * modulus * (modulus - 1) / 2;
  let peak = cycles ? modulus - 1 : 0;
  for (let i = 0; i < count % modulus; i++) {
    const value = i * multiplier % modulus;
    total += value;
    peak = Math.max(peak, value);
  }
  return [count, total, peak];
}

function pythonCode({ count, multiplier, modulus }) {
  return [
    'total, peak = 0, 0',
    'for i in range(' + count + '):',
    '    value = i * ' + multiplier + ' % ' + modulus,
    '    total += value',
    '    peak = max(peak, value)',
    'result = [' + count + ', total, peak]',
  ].join('\n');
}

function pythonProcess(input, command) {
  const start = performance.now();
  const program = ['import json, sys, time', 'started = time.process_time()', pythonCode(input),
    'print(json.dumps({"value": result, "cpuMs": (time.process_time() - started)*1000, "runtime": sys.version.split()[0]}))'].join('\n');
  const proc = spawnSync(command, ['-'], { input: program, encoding: 'utf8', timeout: 90_000, windowsHide: true });
  if (proc.status !== 0) return { reason: proc.error?.code === 'ENOENT' ? 'python_unavailable' : 'process_failed' };
  return { ...JSON.parse(proc.stdout), wallMs: performance.now() - start };
}

async function browserRows(input) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route(origin + '/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<meta charset=utf-8><title>Atlas compute benchmark</title>' });
      if (!/^\/js\/[\w-]+\.js$/u.test(pathname)) return route.abort();
      const path = join(root, pathname.slice(1));
      if (!existsSync(path)) return route.abort();
      return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path) });
    });
    await page.goto(origin);
    const reducers = await page.evaluate(async ({ input, code }) => {
      function reduce({ count, multiplier, modulus }) {
        let total = 0, peak = 0;
        for (let i = 0; i < count; i++) {
          const value = i * multiplier % modulus;
          total += value;
          peak = Math.max(peak, value);
        }
        return [count, total, peak];
      }
      const ready = performance.now();
      const mainValue = reduce(input);
      const main = { value: mainValue, wallMs: performance.now() - ready, runtime: navigator.userAgent };
      const script = reduce.toString() + '\nonmessage = ({data}) => { const at = performance.now(); const value = reduce(data); postMessage({value, computeMs: performance.now()-at}); };';
      const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
      const starting = performance.now(), worker = new Worker(url);
      let js;
      try {
        js = await new Promise((done, fail) => {
          const timer = setTimeout(() => fail(new Error('worker_unmeasured')), 30_000);
          worker.onmessage = e => { clearTimeout(timer); done({ ...e.data, wallMs: performance.now() - starting }); };
          worker.onerror = () => { clearTimeout(timer); fail(new Error('worker_unmeasured')); };
          worker.postMessage(input);
        });
      } finally { worker.terminate(); URL.revokeObjectURL(url); }
      const { makeComputeSandbox } = await import('/js/compute-sandbox.js');
      const sandbox = makeComputeSandbox({ publish: false, prewarm: false });
      const python = [];
      for (const mode of ['cold-worker', 'preinitialized-worker']) {
        const warmAt = performance.now();
        if (mode === 'preinitialized-worker' && !(await sandbox.warm())) {
          python.push({ mode, reason: 'spare_runtime_unavailable' });
          continue;
        }
        const preinitializationMs = mode === 'preinitialized-worker' ? performance.now() - warmAt : null;
        const r = await sandbox.run({ code, reuse: 'fresh' });
        python.push(r.ok ? { mode, preinitializationMs, value: r.values.result?.value, timings: r.timings, runtime: r.runtime, python: r.python }
          : { mode, reason: r.why, timings: r.timings ?? null });
      }
      return { main, js, python };
    }, { input, code: pythonCode(input) });
    return reducers;
  } finally { await browser.close(); }
}

export async function compareCompute({ count, python, browser }) {
  const input = inputOf(count);
  const raw = { nativePython: pythonProcess(input, python) };
  if (browser) {
    try { Object.assign(raw, await browserRows(input)); }
    catch { raw.browser = { reason: 'browser_or_benchmark_unavailable' }; }
  } else raw.browser = { reason: 'browser_not_requested' };
  const rows = Object.entries(raw).flatMap(([backend, value]) => (Array.isArray(value) ? value : [value]).map(row => ({ backend, ...row })));
  const expected = referenceValue(input);
  for (const row of rows) {
    row.state = row.reason ? 'unmeasured' : hash(row.value ?? null) === hash(expected) ? 'matched' : 'mismatch';
    row.resultSha256 = row.value ? hash(row.value) : null;
  }
  const serverCanCompute = serverCapabilityIds().includes('compute.run');
  rows.push({ backend: 'supabaseEdge', state: 'unmeasured', reason: serverCanCompute ? 'no_hosted_run_requested' : 'capability_unsupported_on_server' });
  return { schema: 'intmap-atlas-compute-benchmark/1', at: new Date().toISOString(), input, inputSha256: hash(input),
    independentHostedCompute: { state: 'unmeasured', reason: 'no_hosted_run_requested' }, rows };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = (flag, fallback) => args.includes(flag) ? args[args.indexOf(flag) + 1] : fallback;
  const count = Number(option('--count', 100000));
  if (!Number.isSafeInteger(count) || count < 1 || count > 10_000_000) throw new Error('--count must be an integer in [1,10000000]');
  const r = await compareCompute({ count, python: option('--python', 'python'), browser: args.includes('--browser') });
  console.log(JSON.stringify(r, null, 2));
  process.exitCode = r.rows.some(row => row.state === 'mismatch') ? 1 : 0;
}
