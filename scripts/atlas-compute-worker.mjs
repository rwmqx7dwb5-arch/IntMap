import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { makeHeadlessGis } from '../supabase/functions/_shared/gis-headless.js';
import { digestJobPart } from '../js/atlas-job-core.js';
import { loadGis } from '../supabase/functions/_shared/gis-loader.js';
import { WHOLE_MAX_BYTES } from '../supabase/functions/_shared/gis-fetch-policy.js';
import { makeIsolatedProgram } from './atlas-isolated-program.mjs';
import { createMcpClient } from '../js/atlas-mcp-client.js';

const token = (value) => createHash('sha256').update(value).digest();
const completedTTL = 30 * 60 * 1000;

async function readRequest(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > WHOLE_MAX_BYTES) throw Object.assign(new Error('Compute input exceeded the transfer envelope'), { code: 'compute_input_too_large' });
    chunks.push(chunk);
  }
  return { bytes, payload: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
}

export function createComputeWorker({ secret, program, engines = [], revision = null, retainedBytes = 8 * WHOLE_MAX_BYTES, statusWaitMs = 3500 } = {}) {
  if (!secret) throw new Error('ATLAS_COMPUTE_SECRET is required');
  const key = token('Bearer ' + secret);
  const gis = makeHeadlessGis({ loadGis, now: () => Date.now() });
  let active = false;
  const waiting = [];
  const jobs = new Map();
  let retained = 0;
  function turn(signal) {
    signal.throwIfAborted();
    if (!active) {
      active = true;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const next = () => { signal.removeEventListener('abort', cancel); resolve(); };
      const cancel = () => { waiting.splice(waiting.indexOf(next), 1); reject(signal.reason); };
      signal.addEventListener('abort', cancel, { once: true });
      waiting.push(next);
    });
  }
  function release() {
    const next = waiting.shift();
    if (next) next();
    else active = false;
  }
  const failed = (error) => ({ ok: false, code: error.code || 'compute_failed', message: error.detail || error.message });

  async function execute(path, args, received, admitted = false) {
    if (!admitted) await turn(args.signal);
    try {
      args.signal.throwIfAborted();
      const started = performance.now();
      const cpu = process.cpuUsage();
      const rssStartBytes = process.memoryUsage.rss();
      if (path === '/gis') {
        const { signal, inputDigest, ...spec } = args;
        const verified = spec.partition
          ? spec.partition.digest === await digestJobPart(spec.inputs?.[0])
          : inputDigest != null && inputDigest === await digestJobPart(spec);
        if (!verified) return { ok: false, code: 'compute_input_version', message: 'The supplied GIS input does not match its version.' };
      }
      const run = path === '/gis' ? gis.run : program;
      if (!run) return { ok: false, code: 'compute_engine_unavailable', message: 'No isolated program engine is configured.' };
      const value = await run(args);
      args.signal.throwIfAborted();
      const used = process.cpuUsage(cpu);
      const resources = {
        program: value.programResources, node: process.version, revision, cpuMs: (used.user + used.system) / 1000,
        rssStartBytes, rssBytes: process.memoryUsage.rss(), waitAndDecodeMs: started - received, wallMs: performance.now() - started,
      };
      return { ok: true, result: { ...value, resources } };
    } finally { release(); }
  }

  function forget(id, entry) {
    if (jobs.get(id) !== entry) return;
    clearTimeout(entry.expiry);
    retained -= entry.bytes;
    jobs.delete(id);
  }

  function submit(id, bytes, path, args, received) {
    if (jobs.has(id)) return 202;
    if (retained + bytes > retainedBytes) return 429;
    const controller = new AbortController();
    const entry = { controller, bytes };
    retained += bytes;
    jobs.set(id, entry);
    entry.finished = execute(path, { ...args, signal: controller.signal }, received).catch(failed).then(result => {
      if (jobs.get(id) !== entry) return;
      let body;
      try { body = JSON.stringify(result); }
      catch { body = JSON.stringify({ ok: false, code: 'compute_result_invalid', message: 'The result could not be serialized.' }); }
      retained -= entry.bytes;
      entry.body = retained + Buffer.byteLength(body) <= retainedBytes ? body
        : JSON.stringify({ ok: false, code: 'compute_output_too_large', message: 'The worker could not retain this result for delivery.' });
      entry.bytes = Buffer.byteLength(entry.body);
      retained += entry.bytes;
      entry.expiry = setTimeout(() => forget(id, entry), completedTTL).unref();
    });
    return 202;
  }

  return createServer(async (req, res) => {
    const sendBody = (status, body) => {
      if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(body);
    };
    const send = (status, body) => {
      sendBody(status, JSON.stringify(body));
    };
    if (!timingSafeEqual(token(req.headers.authorization || ''), key)) return send(401, { ok: false });
    if (req.method === 'GET' && req.url === '/health') {
      const available = typeof engines === 'function' ? await engines() : engines;
      return send(200, { ok: true, engines: available, revision, node: process.version });
    }
    const id = /^\/jobs\/([a-f0-9]{64})$/u.exec(req.url || '')?.[1];
    if (id) {
      const existing = jobs.get(id);
      if (req.method === 'GET') {
        if (!existing) return send(404, { ok: false, code: 'compute_job_unknown' });
        if (!existing.body && statusWaitMs > 0) {
          const stopWaiting = new AbortController();
          const stop = () => stopWaiting.abort();
          res.once('close', stop);
          try {
            await Promise.race([existing.finished, delay(statusWaitMs, undefined, { signal: stopWaiting.signal })]);
          } catch { /* The status reader disconnected. The computation has its own lifetime. */
          } finally { res.removeListener('close', stop); stop(); }
        }
        if (jobs.get(id) !== existing) return send(404, { ok: false, code: 'compute_job_unknown' });
        return existing.body ? sendBody(200, existing.body) : send(202, { ok: true, pending: true });
      }
      if (req.method === 'DELETE') {
        if (existing) { existing.controller.abort(); forget(id, existing); }
        return send(200, { ok: true });
      }
      if (req.method !== 'POST') return send(405, { ok: false });
      if (existing) {
        req.resume();
        return send(202, { ok: true, pending: true });
      }
      const received = performance.now();
      try {
        const { bytes, payload: { path, args } } = await readRequest(req);
        if (!['/gis', '/program'].includes(path) || !args || typeof args !== 'object' || Array.isArray(args)) {
          return send(400, { ok: false, code: 'compute_input_invalid' });
        }
        const status = submit(id, bytes, path, args, received);
        return status === 429 ? send(status, { ok: false, code: 'compute_capacity' }) : send(status, { ok: true, pending: true });
      } catch (error) {
        return send(error.code === 'compute_input_too_large' ? 413 : 400, failed(error));
      }
    }
    if (req.method !== 'POST' || !['/gis', '/program'].includes(req.url)) return send(404, { ok: false });
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    const received = performance.now();
    let admitted = false;
    try {
      await turn(controller.signal);
      admitted = true;
      const { payload } = await readRequest(req);
      admitted = false;
      send(200, await execute(req.url, { ...payload, signal: controller.signal }, received, true));
    } catch (error) {
      send(error.code === 'compute_input_too_large' ? 413 : 200, failed(error));
    } finally { if (admitted) release(); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.ATLAS_COMPUTE_BIND || '127.0.0.1';
  const port = Number(process.env.ATLAS_COMPUTE_PORT || 8789);
  const isolated = makeIsolatedProgram(process.env.ATLAS_COMPUTE_IMAGE);
  const mcpUrl = process.env.ATLAS_COMPUTE_MCP_URL;
  const readOnly = (process.env.ATLAS_COMPUTE_MCP_TOOLS || '').split(',').map((name) => name.trim()).filter(Boolean);
  const mcp = mcpUrl && readOnly.length ? createMcpClient({}) : null;
  if (mcp) mcp.addServer({ id: 'compute', url: mcpUrl, authToken: process.env.ATLAS_COMPUTE_MCP_TOKEN, readOnly, via: 'direct' });
  const program = async (request) => {
    if (request.engine !== 'mcp' && isolated) return isolated(request);
    if (request.engine !== 'mcp' || !mcp) throw Object.assign(new Error('That program engine is not configured'), { code: 'compute_engine_unavailable' });
    // Use the same schema, read-only policy and external-content marks as the browser MCP lane.
    if (!readOnly.includes(request.tool)) throw Object.assign(new Error('That MCP tool has not been configured for read-only compute'), { code: 'not_declared_read_only' });
    const result = await mcp.callTool({ server: 'compute', tool: request.tool, arguments: request.arguments,
      ...(request.taskId && { taskId: request.taskId, taskAction: 'get' }) }, { signal: request.signal, mustBeReadOnly: true });
    if (!result.ok) throw Object.assign(new Error(result.message), { code: result.code });
    return result;
  };
  const engines = async () => [...(await isolated?.probe() ? ['python', 'duckdb'] : []), ...(mcp ? ['mcp'] : [])];
  createComputeWorker({ secret: process.env.ATLAS_COMPUTE_SECRET, program, engines, revision: process.env.ATLAS_COMPUTE_REVISION || null }).listen(port, host, function () {
    process.stdout.write('Atlas compute worker listening on ' + this.address().port + '\n');
  });
}
