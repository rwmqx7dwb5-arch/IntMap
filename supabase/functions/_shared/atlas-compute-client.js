// Keep the destination in deployment configuration; a job can name data, never a compute host.
export function makeAtlasComputeClient({ url, secret, fetchImpl = fetch, programs = [], allowLoopback = false } = {}) {
  if (!url || !secret) return null;
  let target;
  try { target = new URL(url); } catch { return null; }
  const loopback = allowLoopback && target.protocol === "http:" && target.hostname === "127.0.0.1";
  if ((!loopback && target.protocol !== "https:") || target.username || target.password || target.search || target.hash) return null;
  const endpoint = (kind) => new URL(kind, target.href.replace(/\/?$/, "/"));
  const headers = { authorization: "Bearer " + secret, "content-type": "application/json" };
  async function responseResult(response) {
    const body = await response.json();
    if (!response.ok || !body?.ok) throw Object.assign(new Error(body?.message || "Compute worker returned HTTP " + response.status),
      { code: body?.code || "compute_worker_unavailable" });
    return body.result;
  }
  async function execute(kind, { signal, workerJobId, ...args }) {
    if (workerJobId) {
      const job = endpoint("jobs/" + workerJobId);
      const budget = AbortSignal.timeout(10_000);
      const requestSignal = signal ? AbortSignal.any([signal, budget]) : budget;
      let reply = await fetchImpl(job, { headers, redirect: "error", signal: requestSignal });
      if (reply.status === 404) {
        await reply.body?.cancel();
        reply = await fetchImpl(job, { method: "POST", headers, redirect: "error", signal: requestSignal,
          body: JSON.stringify({ path: "/" + kind, args }) });
      }
      if (reply.status === 202 || reply.status === 429) {
        await reply.body?.cancel();
        return { pending: true, task: { id: workerJobId } };
      }
      return await responseResult(reply);
    }
    const deadline = AbortSignal.timeout(120000);
    const response = await fetchImpl(endpoint(kind), {
      method: "POST", redirect: "error", signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      headers, body: JSON.stringify(args),
    });
    return await responseResult(response);
  }
  async function health() {
    try {
      const response = await fetchImpl(endpoint("health"), { headers, redirect: "error", signal: AbortSignal.timeout(3000) });
      if (!response.ok) { await response.body?.cancel(); return null; }
      const body = await response.json();
      return body?.ok && Array.isArray(body.engines) ? {
        programs: programs.filter(engine => body.engines.includes(engine)), revision: body.revision, node: body.node,
      } : null;
    } catch { return null; }
  }
  const cancel = async (id) => {
    try {
      const response = await fetchImpl(endpoint("jobs/" + id), { method: "DELETE", headers, redirect: "error", signal: AbortSignal.timeout(3000) });
      await response.body?.cancel();
    } catch { /* Publication is guarded by the database even when the worker cannot be reached. */ }
  };
  return { gis: (args) => execute("gis", args), programs, program: (args) => execute("program", args), health, cancel };
}
