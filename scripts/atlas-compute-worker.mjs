import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { makeHeadlessGis } from '../supabase/functions/_shared/gis-headless.js';
import { digestJobPart } from '../js/atlas-job-core.js';
import { loadGis } from '../supabase/functions/_shared/gis-loader.js';
import { WHOLE_MAX_BYTES } from '../supabase/functions/_shared/gis-fetch-policy.js';
import { makeIsolatedProgram } from './atlas-isolated-program.mjs';
import { createMcpClient } from '../js/atlas-mcp-client.js';

const token = (value) => createHash('sha256').update(value).digest();

export function createComputeWorker({ secret, program } = {}) {
  if (!secret) throw new Error('ATLAS_COMPUTE_SECRET is required');
  const key = token('Bearer ' + secret);
  const gis = makeHeadlessGis({ loadGis, now: () => Date.now() });
  let active = false;
  const waiting = [];
  function turn(signal) {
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
  return createServer(async (req, res) => {
    const send = (status, body) => {
      if (!res.destroyed) res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body));
    };
    if (!timingSafeEqual(token(req.headers.authorization || ''), key)) return send(401, { ok: false });
    if (req.method !== 'POST' || !['/gis', '/program'].includes(req.url)) return send(404, { ok: false });
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    let admitted = false;
    try {
      await turn(controller.signal);
      admitted = true;
      controller.signal.throwIfAborted();
      // Align the transfer limit with the Edge GeoJSON reader's 8 MiB file envelope.
      const body = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > WHOLE_MAX_BYTES) return send(413, { ok: false, code: 'compute_input_too_large' });
        body.push(chunk);
      }
      const args = { ...JSON.parse(Buffer.concat(body).toString('utf8')), signal: controller.signal };
      const started = performance.now();
      const cpu = process.cpuUsage();
      if (req.url === '/gis' && args.partition?.digest !== await digestJobPart(args.inputs?.[0])) {
        return send(200, { ok: false, code: 'compute_input_version', message: 'The supplied GIS segment does not match its version.' });
      }
      const run = req.url === '/gis' ? gis.run : program;
      if (!run) return send(200, { ok: false, code: 'compute_engine_unavailable', message: 'No isolated program engine is configured.' });
      const value = await run(args);
      const used = process.cpuUsage(cpu);
      const resources = { program: value.programResources, cpuMs: (used.user + used.system) / 1000, rssBytes: process.resourceUsage().maxRSS * 1024, wallMs: performance.now() - started };
      send(200, { ok: true, result: { ...value, resources } });
    } catch (error) {
      send(200, { ok: false, code: error.code || 'compute_failed', message: error.detail || error.message });
    } finally {
      if (admitted) release();
    }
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
  createComputeWorker({ secret: process.env.ATLAS_COMPUTE_SECRET, program }).listen(port, host, function () {
    process.stdout.write('Atlas compute worker listening on ' + this.address().port + '\n');
  });
}
