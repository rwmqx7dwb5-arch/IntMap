// ============================================================================
//  IntMap · _shared/gis-headless.js — ONE spatial-operation runner with no screen, for every host that has none
// ----------------------------------------------------------------------------
//  Two doors run the page's own GIS (js/gis-core.js, assembled by _shared/gis-loader.js) on GeoJSON they were handed:
//  the MCP server (intmap_gis_run) and a durable job's server twin (data.gis, atlas-server-caps.js). They used to be
//  one function in one of them. This is that function, taken out so the second door is not a copy of the first:
//  what an op accepts, how its inputs are registered, how its answer and its provenance manifest are read back.
//
//    makeHeadlessGis({ loadGis, now }) → { ops(), run({ op, inputs, params }) }
//      ops()  the operations that work from inline vectors, as the GIS DECLARES them (never a list written here)
//      run()  ONE operation over inputs = arrays of Features, in the op's input order → { op, features, manifest }
//    Every refusal is a HeadlessError { code, detail } — a code the caller can show, not a thrown string.
//
//  The GIS is one realm per isolate (its kernels resolve each other by global name), so runs take turns and each starts
//  from an empty registry: nothing one caller sent is visible to the next.
//  What a HOST bounds (feature counts, bytes, time) is the host's: this file adds no number of its own.
//  ⚠ NO TYPE ANNOTATIONS — scripts/static-checks.mjs parses committed .js as plain JavaScript.
// ============================================================================

const arr = (v) => (Array.isArray(v) ? v : []);
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const registryQueues = new WeakMap();

export class HeadlessError extends Error { constructor(code, detail) { super(code); this.code = code; this.detail = detail; } }

function withRegistry(registry, signal, run) {
  checkSignal(signal);
  let queue = registryQueues.get(registry);
  if (!queue) {
    queue = { running: false, waiting: [] };
    registryQueues.set(registry, queue);
  }
  function drain() {
    if (queue.running) return;
    const job = queue.waiting.shift();
    if (!job) { registryQueues.delete(registry); return; }
    queue.running = true;
    job.signal?.removeEventListener("abort", job.cancel);
    void Promise.resolve().then(() => {
      checkSignal(job.signal);
      return job.run(performance.now() - job.since);
    }).then(job.resolve, job.reject).finally(() => {
      queue.running = false;
      drain();
    });
  }
  return new Promise((resolve, reject) => {
    const job = { signal, run, resolve, reject, since: performance.now(), cancel() {
      const index = queue.waiting.indexOf(job);
      if (index < 0) return;
      queue.waiting.splice(index, 1);
      signal.removeEventListener("abort", job.cancel);
      reject(new HeadlessError("cancelled", "GIS operation cancelled"));
    } };
    queue.waiting.push(job);
    signal?.addEventListener("abort", job.cancel, { once: true });
    drain();
  });
}

function checkSignal(signal) {
  if (signal?.aborted) throw new HeadlessError("cancelled", "GIS operation cancelled");
}

/* a FeatureCollection, a Feature or an array of Features → the Features; null for anything else */
export function toFeatures(x) {
  if (Array.isArray(x)) return x;
  if (isObj(x) && x.type === "FeatureCollection" && Array.isArray(x.features)) return x.features;
  if (isObj(x) && x.type === "Feature") return [x];
  return null;
}

export function makeHeadlessGis(deps) {
  let gisP = null;
  const gis = () => (gisP || (gisP = Promise.resolve().then(deps.loadGis).catch((e) => { gisP = null; throw e; })));

  function catalogue(g) {
    // The declaration list does not need to enumerate datasets or compute their bounds.
    return arr(g.ops.ops()).filter((o) => g.flow.runsWithoutScreen(o));
  }

  async function execute(g, a, fixed, registryWaitMs) {
    checkSignal(a.signal);
    const op = catalogue(g).find((o) => o.id === a.op);
    if (!op) throw new HeadlessError("unknown_op", "see the operation list");
    const sets = arr(a.inputs);
    if (sets.length !== op.inputs) throw new HeadlessError("wrong_input_count", op.id + " takes " + op.inputs + " input(s)");
    if (fixed && (!a.partition || sets.length !== 2 ||
      (fixed.features && (fixed.features !== sets[1] || fixed.op !== a.op || fixed.params !== a.params)))) {
      throw new HeadlessError("fixed_input_changed", "The partition's right input changed within its lease.");
    }
    const start = performance.now();
    try {
      const ids = sets.map((features, i) => {
        const id = "in" + (i + 1);
        if (fixed && i === 1 && fixed.features === features) return id;
        const name = arr(a.names)[i] ? String(arr(a.names)[i]).slice(0, 500) : "";
        const input = arr(a.lineage)[i] || {};
        const provenance = { ...(isObj(input.provenance) ? input.provenance : {}), kind: "import", file: input.sources?.[0] || name || "(unnamed input " + (i + 1) + ")", format: "geojson", readAt: deps.now(), upstream: { task: input.from, version: input.version, sources: input.sources } };
        const metadata = input.metadata || {};
        // This registration is a materialized input. A predecessor's recipe still belongs to
        // that predecessor, which the output identifies by version.
        const fieldStatements = metadata.fieldStatements || Object.fromEntries(arr(metadata.fields).filter((f) => f?.name).map((f) => [f.name, {
          ...f, unitStated: f.unitStatedAt ?? f.unitStated ?? (f.unit != null ? "source" : null),
          quantityStated: f.quantityStatedAt ?? f.quantityStated ?? (f.quantity != null ? "source" : null),
        }]));
        const added = g.data.add({ id, title: name || id, features, provenance,
          time: metadata.time, sourceCrs: metadata.sourceCrs, fieldStatements });
        if (added && added.ok === false) throw new HeadlessError("bad_input", String(added.why || "input refused"));
        // A left partition retains schema checks, including columns with
        // no values in that part and collisions with generated output names.
        if (i === 0 && Array.isArray(a.inputColumns)) {
          const existing = new Set(added.fields.map((f) => f.name));
          for (const name of a.inputColumns) if (!existing.has(name)) added.fields.push({ name });
        }
        if (fixed && i === 1) Object.assign(fixed, { features, op: a.op, params: a.params });
        return id;
      });
      const step = { op: op.id, inputs: ids, params: isObj(a.params) ? a.params : {}, strict: a.strict === true };
      if (step.strict && typeof g.semantics?.check !== 'function') throw new HeadlessError("semantic_check_unavailable", "Strict semantic validation could not be performed.");
      await g.geometry.ready();
      checkSignal(a.signal);
      const prepared = performance.now();
      const r = await g.flow.run({ ...step, signal: a.signal }, fixed && { carry: fixed.carry });
      // This run releases its left input, so a token tied to it cannot be used.
      if (r?.detail?.resume) await g.ops?.discardResume?.(r.detail.resume);
      checkSignal(a.signal);
      if (r?.why === "semantic-mismatch") {
        throw new HeadlessError(r.why, arr(r.detail?.warnings).map((w) => w.message?.en || w.code).join(' ') || r.why);
      }
      if (!r || !r.ok) throw new HeadlessError("op_refused", String((r && r.why) || "refused"));
      const computed = performance.now();
      const ds = g.data.get(r.dataset.id);
      const features = arr(ds?.featuresAsync ? await ds.featuresAsync(a.signal)
        : ds && (typeof ds.features === "function" ? ds.features() : ds.features));
      const manifest = a.partition ? null : await g.flow.account(r.dataset.id);
      checkSignal(a.signal);
      const { fields, provenance, sourceCrs, crs, time } = g.data.describe(r.dataset.id);
      const resources = { registryWaitMs, prepareMs: prepared - start,
        runMs: computed - prepared, publishMs: performance.now() - computed,
        ...(r.stats?.jobMemory && { jobMemory: r.stats.jobMemory }),
      };
      return { op: op.id, features, manifest, metadata: { fields, provenance, sourceCrs, crs, time }, resources };
    } finally {
      // Outputs and the changing left input belong to this partition only.
      if (fixed) {
        for (const id of g.data.ids()) if (id !== "in2" || !fixed.features) g.data.remove(id);
      }
    }
  }

  // All registry users, including MCP calls and other job leases, wait for this
  // scope. On yield, cancellation, or error the right input is released too.
  async function inRegistry(signal, run) {
    checkSignal(signal);
    const g = await gis();
    return withRegistry(g.data, signal, async (registryWaitMs) => {
      checkSignal(signal);
      g.data.clear();
      try { return await run(g, registryWaitMs); }
      finally { g.data.clear(); }
    });
  }

  return {
    execution: async () => (await gis()).flow.executionOf('server'),
    ops: async () => catalogue(await gis()).map((o) => ({ id: o.id, inputs: o.inputs, accepts: o.accepts, output: o.output, params: o.params })),
    /* run({ op, inputs, params, names? }) — `names[i]` is where input i came from (a file's address, the task that made it): it is written into
       the provenance the GIS keeps for that input, so the manifest names the real source (it said `headless-input` for every file, measured
       2026-11-27). An input with no name is said to be unnamed, not given a made-up one. */
    run: (a) => inRegistry(a.signal, (g, waitMs) => execute(g, a, null, waitMs)),
    withFixedRight: (signal, run) => inRegistry(signal, async (g, registryWaitMs) => {
      const fixed = { carry: {} };
      let waitMs = registryWaitMs;
      try {
        return await run((a) => {
          const partitionWaitMs = waitMs;
          waitMs = 0;
          return execute(g, a, fixed, partitionWaitMs);
        });
      } finally { fixed.carry.pool?.close(); }
    }),
  };
}
