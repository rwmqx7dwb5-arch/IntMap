import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';

const MB = 1024 * 1024;
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 12_000 });

export function processTrees(rows, owners, field) {
  const children = new Map();
  const byPid = new Map(rows.map(row => [row.pid, row]));
  for (const row of rows) {
    if (!children.has(row.parent)) children.set(row.parent, []);
    children.get(row.parent).push(row.pid);
  }
  return new Map(owners.filter(owner => byPid.has(owner)).map(owner => {
    const seen = new Set();
    const pending = [owner];
    let total = 0;
    while (pending.length) {
      const pid = pending.pop();
      if (seen.has(pid)) continue;
      seen.add(pid);
      total += byPid.get(pid)?.[field] || 0;
      for (const child of children.get(pid) || []) pending.push(child);
    }
    return [owner, total];
  }));
}

function windowsSample() {
  const cmd = [
    '$m=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory',
    '$m.AvailableBytes.ToString()+","+($m.CommitLimit-$m.CommittedBytes).ToString()+","+$m.CommitLimit.ToString()',
    'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$($_.WorkingSetSize),$($_.PageFileUsage)" }',
  ].join('; ');
  const lines = run('powershell', ['-NoProfile', '-NonInteractive', '-Command', cmd]).trim().split(/\r?\n/u);
  const [available, commit, commitLimit] = lines.shift().split(',').map(value => Number(value) / MB);
  if (!Number.isFinite(available) || !(commitLimit > 0)) throw new Error('host memory counters unavailable');
  return { available, commit, commitLimit, rows: lines.map(line => {
    const [pid, parent, rss, pagefile] = line.split(',').map(Number);
    return { pid, parent, rss: rss / MB, privateMB: pagefile / 1024 };
  }).filter(row => row.pid > 0) };
}

export function linuxMemory(meminfo, free, total, constrained, availableInContainer) {
  const match = /^MemAvailable:\s+(\d+)\s+kB$/mu.exec(meminfo);
  const available = match ? Number(match[1]) * 1024 : free;
  if (constrained > 0 && constrained < total) {
    return { available: Math.min(available, availableInContainer, constrained) / MB, total: constrained / MB };
  }
  return { available: available / MB, total: total / MB };
}

function unixSample() {
  let memory = { available: os.freemem() / MB, total: os.totalmem() / MB };
  if (process.platform === 'linux') {
    let meminfo = '';
    try { meminfo = readFileSync('/proc/meminfo', 'utf8'); } catch { /* Fall back to free memory. */ }
    memory = linuxMemory(meminfo, os.freemem(), os.totalmem(), process.constrainedMemory(), process.availableMemory());
  } else if (process.platform === 'darwin') {
    try {
      const [pressure, usage] = run('sysctl', ['-n', 'kern.memorystatus_vm_pressure_level', 'vm.swapusage']).trim().split('\n');
      memory.memoryPressure = Number(pressure);
      const swap = /\bused\s*=\s*([\d.]+)([KMG])/u.exec(usage || '');
      if (swap) memory.swapUsedMB = Number(swap[1]) * { K: 1 / 1024, M: 1, G: 1024 }[swap[2]];
    } catch { /* Keep the available-memory observation on hosts without the pressure counters. */ }
  }
  const rows = run('ps', ['-axo', 'pid=,ppid=,rss=']).trim().split('\n').map(line => {
    const [pid, parent, rss] = line.trim().split(/\s+/u).map(Number);
    return { pid, parent, rss: rss / 1024 };
  });
  return { ...memory, rows };
}

export function hostSample() {
  const counters = os.cpus().reduce((sum, cpu) => ({
    idle: sum.idle + cpu.times.idle,
    total: sum.total + Object.values(cpu.times).reduce((a, b) => a + b, 0),
  }), { idle: 0, total: 0 });
  try {
    return { total: os.totalmem() / MB, ...(process.platform === 'win32' ? windowsSample() : unixSample()), at: Date.now(), counters };
  } catch { return null; }
}

export function pressureSince(previous, next, since = null) {
  if (!previous || !next || next.at - previous.at > 30_000) return null;
  const total = next.counters.total - previous.counters.total;
  const idle = next.counters.idle - previous.counters.idle;
  if (!(total > 0) || 1 - idle / total < 0.95) return null;
  return since ?? previous.at;
}
