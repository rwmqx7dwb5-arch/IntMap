#!/usr/bin/env node
/* GIS scale bench — how long and how much memory the SHIPPED ops take as the feature count grows.
   Measures; asserts nothing (a number is an observation, dev-notes records it with the date).
   usage: node --expose-gc scripts/gis-scale-bench.mjs [--sizes 10000,100000,1000000] [--ops filter,buffer,spatialJoin] [--worker]
   --spill writes a chunked result's positions to a temp directory (node has no OPFS; the backend stands in for it) once more than 256 MiB of them are held, and prints how many chunks left and what the process held
   --chunk-positions and --resident-bytes let a small workload reach the production spill path.
   --fingerprint prints the SHA-256 of the exact result in row order, after measuring execution.
   --join-inline never carries the join's pairs to a thread (the before of gis-worker-columnar: the same run with the join on the page's own thread)
   --worker mounts the product's buffer worker (src/gis-buffer-worker.js on node:worker_threads) and prints the longest stretch the main thread was held (lagMs) */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const sizes = arg('sizes', '10000,100000').split(',').map(Number);
const only = arg('ops', 'filter,buffer,spatialJoin,aggregate').split(',');
const engine = arg('engine', 'local');
const compare = process.argv.includes('--equivalence');
/* bufferJoin = buffer, then spatialJoin over the buffer's own output (the chain the chunked path exists for) */

/* --spill: a file-per-chunk backend, the node stand-in for OPFS (js/gis-packed.js states the same put/get/del door) */
let cleanupSpill;
const spill = { bytesWritten: 0, bytesRead: 0, writes: 0, reads: 0 };
for (const [flag, setting] of [['chunk-positions', 'chunkAbovePositions'], ['resident-bytes', 'residentBytes']]) {
  const specified = arg(flag, null);
  if (specified == null) continue;
  const n = Number(specified);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid budget for --' + flag);
  (globalThis.IntMapGisScale ||= {})[setting] = n;
}
if (process.argv.includes('--spill')) {
  const fs = await import('node:fs/promises'); const os = await import('node:os');
  const spillDir = await fs.mkdtemp(join(os.tmpdir(), 'intmap-spill-'));
  cleanupSpill = () => fs.rmdir(spillDir);
  (globalThis.IntMapGisScale ||= {}).backend = {
    name: 'node-fs',
    async put(key, body) {
      await fs.writeFile(join(spillDir, key), new Uint8Array(body));
      spill.bytesWritten += body.byteLength;
      spill.writes++;
    },
    async get(key) {
      const bytes = await fs.readFile(join(spillDir, key));
      spill.bytesRead += bytes.byteLength;
      spill.reads++;
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
    del: key => fs.rm(join(spillDir, key), { force: true }),
  };
}
if (process.argv.includes('--join-inline')) globalThis.IntMapGisScale = Object.assign(globalThis.IntMapGisScale || {}, { joinCarryFloorMs: 1e12 });
const w = {}; globalThis.window = w;
new Function('window', readFileSync(join(ROOT, 'js/geodesy.js'), 'utf8'))(w);
let threads = null;
if (process.argv.includes('--worker')) {
  const { installNodeWorker } = await import('../tests/helpers/gis-buffer-worker-node.mjs');
  threads = installNodeWorker();
}
const { makeGisRuntime } = await import('../js/gis-core.js');
const runtime = makeGisRuntime({ scope: w });
if (!runtime.ok) throw Error(runtime.why);
const { data, geometry, ops } = runtime.gis;
await geometry.ready();
if (!threads) w.IntMapGisWorker = undefined;
let lag = 0, lastBeat = performance.now(), peakRss = 0, peakHeap = 0;
/* peaks are sampled every 100 ms, not read once at the end: the end is after the garbage collector has run */
function sampleMemory() {
  const m = process.memoryUsage();
  peakRss = Math.max(peakRss, m.rss);
  peakHeap = Math.max(peakHeap, m.heapUsed);
}
setInterval(sampleMemory, 100).unref();
setInterval(() => { const n = performance.now(); lag = Math.max(lag, n - lastBeat - 10); lastBeat = n; }, 10).unref();

let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const points = (n) => Array.from({ length: n }, (_, i) => ({ type: 'Feature', properties: { id: i, v: rnd() * 100 }, geometry: { type: 'Point', coordinates: [120 + rnd() * 30, 20 + rnd() * 25] } }));
const cells = (k) => { const out = []; const s = Math.ceil(Math.sqrt(k)); for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) { const x = 120 + i * 30 / s, y = 20 + j * 25 / s, dx = 30 / s, dy = 25 / s; out.push({ type: 'Feature', properties: { zone: i * s + j }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + dx, y], [x + dx, y + dy], [x, y + dy], [x, y]]] } }); } return out; };
const mb = () => { if (globalThis.gc) globalThis.gc(); return Math.round(process.memoryUsage().heapUsed / 1048576); };

const plan = {
  filter: (pid) => ({ op: 'filter', inputs: [pid], params: { where: [{ field: 'v', op: '>=', value: 50 }] } }),
  buffer: (pid) => ({ op: 'buffer', inputs: [pid], params: { radiusKm: 5 } }),
  spatialJoin: (pid, zid) => ({ op: 'spatialJoin', inputs: [pid, zid], params: { predicate: 'within', cardinality: 'first' } }),
  aggregate: (pid, zid) => ({ op: 'aggregate', inputs: [zid, pid], params: { stat: 'mean', field: 'v' } }),
};
async function digest(dataset) {
  const hash = createHash('sha256');
  const chunks = dataset.chunksAsync ? dataset.chunksAsync() : [dataset.features()];
  for await (const chunk of chunks) for (const row of chunk) hash.update(JSON.stringify(row) + '\n');
  return hash.digest('hex');
}
for (const n of sizes) {
  const base = mb();
  const p = data.add({ kind: 'vector', title: 'pts' + n, features: points(n) });
  const z = data.add({ kind: 'vector', title: 'zones' + n, features: cells(Math.min(400, Math.max(16, Math.round(n / 250)))) });
  for (const name of only) {
    const t0 = performance.now(); let r, err = null, extra = {}; lag = 0; lastBeat = performance.now(); const elu0 = performance.eventLoopUtilization();
    peakRss = 0; peakHeap = 0;
    for (const metric of Object.keys(spill)) spill[metric] = 0;
    sampleMemory();
    try {
      if (name === 'bufferJoin') {
        const tb = performance.now(); const b = await ops.run(plan.buffer(p.id)); r = b; extra.bufferMs = Math.round(performance.now() - tb); if (b.ok && b.dataset.spilled) extra.bufferSpilled = b.dataset.spilled();
        if (b.ok) { lag = 0; const tj = performance.now(), ej = performance.eventLoopUtilization(); peakHeap = 0; sampleMemory(); r = await ops.run({ op: 'spatialJoin', inputs: [b.dataset.id, z.id], params: { predicate: 'within', cardinality: 'first' } }); sampleMemory(); extra.joinMs = Math.round(performance.now() - tj); extra.joinMainBusyMs = Math.round(performance.eventLoopUtilization(ej).active); extra.joinLagMs = Math.round(lag); extra.joinPeakHeapMB = Math.round(peakHeap / 1048576); Object.assign(extra, { bufferChunks: b.dataset.chunkedCount || 0, bufferPositions: b.dataset.positions || 0 }); if (r.ok && r.dataset.spilled) extra.joinSpilled = r.dataset.spilled(); if (r.ok && r.stats) extra.joinWorker = r.stats.worker; if (r.ok && r.dataset.shellBytes != null) extra.joinShellBytes = r.dataset.shellBytes(); await b.dataset.release?.(); data.remove(b.dataset.id); }
      } else r = await ops.run(plan[name](p.id, z.id), { engine: name === 'spatialJoin' ? engine : 'local' });
    } catch (e) { err = String(e && e.message || e); }
    const ms = Math.round(performance.now() - t0);
    sampleMemory();
    const measured = { n, op: name, ms, ok: !!(r && r.ok), why: err || (r && !r.ok ? r.why : null), heapMB: mb() - base, peakHeapMB: Math.round(peakHeap / 1048576), peakRssMB: Math.round(peakRss / 1048576), outRows: r && r.dataset ? r.dataset.count : null, outPositions: r && r.dataset ? (r.dataset.positions || null) : null, chunks: r && r.dataset ? (r.dataset.chunkedCount || 0) : 0, spilledChunks: r?.dataset?.spilled?.() || 0, ...extra, lagMs: Math.round(lag), mainBusyMs: Math.round(performance.eventLoopUtilization(elu0).active), worker: r?.stats?.worker || null, engine: r?.stats?.engine || null, threads: threads ? threads.spawned : 0 };
    if (compare && name === 'spatialJoin' && r?.ok) {
      const previous = globalThis.IntMapGisScale;
      globalThis.IntMapGisScale = { ...previous, joinCarryFloorMs: 1e12 };
      let local;
      try { local = await ops.run(plan[name](p.id, z.id)); }
      finally { globalThis.IntMapGisScale = previous; }
      measured.equivalent = local.ok && await digest(local.dataset) === await digest(r.dataset);
      if (local.ok) data.remove(local.dataset.id);
    }
    if (cleanupSpill) measured.spill = { ...spill };
    if (r?.stats?.jobMemory) measured.jobMemory = r.stats.jobMemory;
    if (process.argv.includes('--fingerprint') && r?.ok) measured.fingerprint = await digest(r.dataset);
    console.log(JSON.stringify(measured));
    if (r?.dataset) {
      await r.dataset.release?.();
      data.remove(r.dataset.id);
    }
  }
  data.remove && data.remove(p.id); data.remove && data.remove(z.id);
}

await cleanupSpill?.();
