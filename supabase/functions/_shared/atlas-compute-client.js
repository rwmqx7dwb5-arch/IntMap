// Keep the destination in deployment configuration; a job can name data, never a compute host.
export function makeAtlasComputeClient({ url, secret, fetchImpl = fetch, programs = [], allowLoopback = false } = {}) {
  if (!url || !secret) return null;
  let target;
  try { target = new URL(url); } catch { return null; }
  const loopback = allowLoopback && target.protocol === "http:" && target.hostname === "127.0.0.1";
  if ((!loopback && target.protocol !== "https:") || target.username || target.password || target.search || target.hash) return null;
  async function execute(kind, { signal, ...args }) {
    const deadline = AbortSignal.timeout(120000);
    const response = await fetchImpl(new URL(kind, target.href.replace(/\/?$/, "/")), {
      method: "POST", redirect: "error", signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      headers: { authorization: "Bearer " + secret, "content-type": "application/json" }, body: JSON.stringify(args),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Object.assign(new Error("Compute worker returned HTTP " + response.status), { code: "compute_worker_unavailable" });
    }
    const body = await response.json();
    if (!body?.ok) throw Object.assign(new Error(body?.message || "The compute worker did not return a result"), { code: body?.code || "compute_worker_error" });
    return body.result;
  }
  return { gis: (args) => execute("gis", args), programs, program: (args) => execute("program", args) };
}
