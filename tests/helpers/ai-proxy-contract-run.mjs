/* ============================================================================
 *  Runs ONE build of the ai-proxy Edge Function in THIS node process and prints what it did with a
 *  list of requests — for tests/atlas-core-split-checks.test.mjs, which runs it as a child process
 *  once per case (module state such as the isolate's ceilings is per isolate, as it is deployed).
 *
 *  Deno.serve is captured and fetch is stubbed; nothing of the function under test is replaced.
 *  Configuration arrives as JSON in the file AIPC_CFG_FILE names (a file, because one case's body is
 *  larger than Linux allows a single environment string to be):
 *    entry      file URL of the build's entry point (the function's index.ts, or a photograph of it)
 *    env        the function's environment
 *    requests   [{ method, headers, body, user, ageDays, rpc: { name: answer | [answers…] }, provider: [answers…] }]
 *               user     what /auth/v1/user answers (null → 401, as the auth server does)
 *               ageDays  the account's age — created_at is computed from it, so the newcomer cohort
 *                        (_shared/ai-ledger.js cohortOf, which reads the clock) is the same every run
 *               rpc      the database's answers, overriding the defaults below; a list is consumed in order
 *               provider the providers' answers, consumed one per provider request, in order:
 *                        { status, json, headers } | { sse: [[event, data]...] }
 *    holdAnswers enables the answer RPCs with an in-memory state shared by the requests in this case.
 *  Output (stdout, JSON): per request { status, headers, body, calls, logs } — `calls` is every fetch
 *  the function made for that request, in order, with method, url, headers and body.
 * ==========================================================================*/
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(process.env.AIPC_CFG_FILE, 'utf8'));
const HOSTS = ['api.openai.com', 'api.anthropic.com', 'generativelanguage.googleapis.com', 'api.liquid.ai'];
globalThis.Deno = { env: { get: (k) => (cfg.env || {})[k] ?? undefined }, serve: (h) => { globalThis.__h = h; } };

const DEFAULT_RPC = {
  relay_take: [{ allowed: true, remaining: 9 }],
  consume_ai_turn: [{ allowed: true, used: 1, charged: true, calls: 1 }],
  consume_ai_gloss: [{ allowed: true, used: 1 }],
  refund_ai_turn: [{ ok: true }], settle_ai_turn: [{ ok: true }], refund_ai_gloss: null,
  record_ai_usage: null,
  peek_ai_answer: [], claim_ai_answer: [{ outcome: 'claimed', attempts: 1, status: 0, body: null, after_state: '' }],
  beat_ai_answer: null, finish_ai_answer: null,
};
const respond = (v, status = 200, headers = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...headers } });
const heldAnswers = new Map();
function holdAnswer(rpc, args) {
  const key = JSON.stringify([args.p_user, args.p_turn, args.p_key]);
  const row = heldAnswers.get(key);
  if (rpc === 'claim_ai_answer') {
    if (row?.state === 'done') return [{ ...row, outcome: 'done' }];
    if (row?.state === 'running') return [{ ...row, outcome: 'running' }];
    const attempts = (row?.attempts || 0) + 1;
    heldAnswers.set(key, { state: 'running', attempts });
    return [{ outcome: 'claimed', attempts, after_state: row?.state || '' }];
  }
  if (rpc === 'peek_ai_answer') return row ? [row] : [];
  if (rpc === 'beat_ai_answer') return row?.attempts === args.p_attempt;
  if (rpc === 'finish_ai_answer') {
    if (row?.state !== 'running' || row.attempts !== args.p_attempt) return false;
    heldAnswers.set(key, { ...row, state: args.p_ok ? 'done' : 'failed', status: args.p_status, body: args.p_body });
    return true;
  }
}
const sseBody = (events) => new Response(events.map(([e, d]) => 'event: ' + e + '\ndata: ' + JSON.stringify(d) + '\n\n').join(''),
  { status: 200, headers: { 'content-type': 'text/event-stream' } });

/* A body is recorded whole while it is small; a large one (an attachment, a too-large turn) by its
   length and digest, which still tells two builds apart byte for byte. */
const BODY_KEEP = 4096;
const recordBody = (text) => {
  if (text == null) return null;
  const s = String(text);
  if (s.length <= BODY_KEEP) { try { return JSON.parse(s); } catch (_) { return s; } }
  return { length: s.length, sha256: createHash('sha256').update(s).digest('hex'), head: s.slice(0, 200) };
};
/* The values the function draws from the clock: Gemini's call ids ("g" + Date.now base 36 + "_" + i), and — (atlas-delegation) —
   the journal row's wall-clock latency (log_ai_delegation p_latency_ms): a measurement, not a decision. */
const unclock = (s) => s.replace(/"g[0-9a-z]{6,}_(\d+)"/g, '"g<clock>_$1"').replace(/"p_latency_ms":\d+/g, '"p_latency_ms":0');
/* The one value a LIBRARY writes about itself: supabase-js stamps its own version on every request it makes
   (x-client-info «supabase-js/2.117.2; runtime=deno»). That is a fact about the dependency, not about what the
   function does, so a patch bump of supabase-js turned the photograph red with nothing in ai-proxy changed
   (Dependabot #1073, 2.117.2 → 2.117.3). Recorded as «supabase-js/<version>»; the rest of the header is kept. */
const unversion = (v) => String(v).replace(/\bsupabase-js\/\d+\.\d+\.\d+(?:[-+][\w.]+)?/g, 'supabase-js/<version>');
const headersOf = (h) => Object.fromEntries([...new Headers(h || {}).entries()].map(([k, v]) => [k, k === 'x-client-info' ? unversion(v) : v]).sort(([a], [b]) => (a < b ? -1 : 1)));

let req = null;   /* the request being served */
let calls = [];
let logs = [];
const providerN = { n: 0 };
const rpcN = {};
console.error = (...a) => { logs.push(unclock(a.map(String).join(' '))); };

globalThis.fetch = async (u, init = {}) => {
  const url = String(u && u.url ? u.url : u);
  const body = init.body == null ? null : typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body);
  calls.push({ method: String(init.method || 'GET'), url, headers: headersOf(init.headers), body: recordBody(body == null ? null : unclock(body)) });
  const host = new URL(url).hostname;
  if (HOSTS.includes(host)) {
    const list = req.provider || [];
    const r = list[Math.min(providerN.n, list.length - 1)] || { status: 404, json: {} };
    providerN.n++;
    return r.sse ? sseBody(r.sse) : respond(r.json === undefined ? {} : r.json, r.status || 200, r.headers);
  }
  if (/\/auth\/v1\/user$/.test(url)) {
    if (!req.user) return respond({ code: 401, msg: 'invalid JWT' }, 401);
    return respond({ ...req.user, created_at: new Date(Date.now() - (req.ageDays ?? 400) * 86400000).toISOString() });
  }
  if (/\/rest\/v1\/profiles/.test(url)) return respond(req.profile ?? null);
  const rpc = (/\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url) || [])[1];
  if (rpc) {
    const over = req.rpc && Object.prototype.hasOwnProperty.call(req.rpc, rpc) ? req.rpc[rpc] : undefined;
    if (cfg.holdAnswers && over === undefined && ["peek", "claim", "finish", "beat"].some((step) => rpc === step + "_ai_answer")) {
      return respond(holdAnswer(rpc, JSON.parse(body)));
    }
    let a = over !== undefined ? over : DEFAULT_RPC[rpc];
    if (over !== undefined && over && over.seq) { rpcN[rpc] = (rpcN[rpc] || 0); a = over.seq[Math.min(rpcN[rpc]++, over.seq.length - 1)]; }
    if (a && a.error) return respond({ message: a.error, code: 'P0001' }, 400);
    return respond(a === undefined ? null : a);
  }
  return respond({ message: 'no route' }, 404);
};

await import(cfg.entry);

const out = [];
for (const q of cfg.requests || []) {
  req = q; calls = []; logs = []; providerN.n = 0;
  for (const k of Object.keys(rpcN)) delete rpcN[k];
  const init = { method: q.method || 'POST', headers: q.headers || {} };
  if (init.method !== 'GET' && init.method !== 'HEAD' && q.body !== undefined) init.body = typeof q.body === 'string' ? q.body : JSON.stringify(q.body);
  const r = await globalThis.__h(new Request('https://fn.test/functions/v1/ai-proxy', init));
  const text = await r.text();
  /* what is still running after the answer left (EdgeRuntime has no waitUntil here) is given a turn */
  await new Promise((res) => setTimeout(res, 20));
  out.push({ status: r.status, headers: headersOf(r.headers), body: recordBody(unclock(text)), calls, logs });
}
process.stdout.write(JSON.stringify(out));
process.exit(0);
