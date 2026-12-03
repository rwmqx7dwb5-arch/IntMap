/* ============================================================================
 *  IntMap · Atlas delegation — the substrate a piece of work is handed on through   (js/atlas-delegate.js)
 * ----------------------------------------------------------------------------
 *  Atlas may hand pieces of a request to worker models and integrate what they return. This file is the
 *  part of that which must NOT change when the way it is organised does (docs/architecture/05-ai.md
 *  «委譲（delegation）»): what a piece of work is, what it returns, where its state lives, and what it cost.
 *  How many workers, which model, where they run, and in what order — those are the parts expected to
 *  change, and each is a value passed in, not a structure written here.
 *
 *    the CONTRACT   { id?, goal, returns?, inputs?:[{ from:<task id> }], tools?, model?, images?, maxOutput? }  →  a RESULT
 *                   { id, state, code?, summary, findings[], gaps[], sources[], notFound[], evidence?, costUsd, calls, ms }
 *                   a worker returns EVIDENCE, not a verdict: each finding with its source and the excerpt (or raw
 *                   values) it rests on; `evidence` counts how many do, and a worker with none says so in `gaps`
 *                   state: done | partial | failed | refused | unobservable | cancelled
 *                   ⚠ `failed` and `unobservable` are different answers (.agents/rules/one-pass-or-a-reason.md §5):
 *                   a refusal or an error the server named is observed; a request that left and never came
 *                   back is not — whether the provider ran it is unknown, and it is said so.
 *    the EXECUTOR   { id, run(task, ctx) → Promise<result fields> } — anything that keeps the contract.
 *                   The one here is a worker model behind ai-proxy (makeWorkerExecutor).
 *    the STATE      lives OUTSIDE the executor, in an append-only event log: every event has an id and typed
 *                   relations to others (spawned_by · uses_output_of), so a tree, a DAG or a conversation are
 *                   all views of the same record. The WORKSPACE is the results, appended, readable by any task
 *                   that names another as an input. The SPEND is read off the log (cost events), never kept
 *                   beside it. Only what this first implementation writes is in it — kinds are added, not
 *                   reserved.
 *    DEPENDENCIES   are data: an input names another task, and a task starts once the tasks it names have
 *                   ended. There is no scheduler; a scheduler can be added later reading the same relations.
 *    REPETITION     the same contract started twice in one delegation is the same task — the second start
 *                   returns the first one's handle and says so (`reused`), the way js/atlas-agent.js doneCalls
 *                   answers a repeated call. It is not refused and it is not run again.
 *
 *  Pure apart from the executor it is given: no DOM, no network, no globals — tests/atlas-delegation-checks.test.mjs
 *  runs it with a fake executor. The one exception is pageDelegationStore(), the page's single IndexedDB store for
 *  resuming (it reads `indexedDB` once, and is absent where there is none).
 * ==========================================================================*/

import { normalizeFacts } from './atlas-fact-merge.js';   /* (fact-merge) a result's `facts` are held to one shape */
import { idbBackend, memoryBackend, referencedBodyKey } from './atlas-notebook-store.js';   /* (delegate-child-loop) the device store's two backends — a delegation is kept in its OWN database beside the notebook's */

export const RESULT_STATES = Object.freeze(['done', 'partial', 'failed', 'refused', 'unobservable', 'cancelled']);

/* The codes ai-proxy names a worker refusal by (supabase/functions/ai-proxy/ask.ts, consume_ai_child_turn) —
   each an observed answer from the server, so a task that meets one is `refused`, not `failed`. */
export const REFUSAL_CODES = Object.freeze(['delegation_off', 'delegation_key', 'delegation_parent', 'delegation_children', 'turn_calls', 'turn_cost', 'bad_task']);

import { s, stable, IMAGE_VIEW, normaliseContract, contractKey, cycleMembers, shapeOf as coreShapeOf, dataManifest, resolveArgs, taskResultAdoption } from './atlas-job-core.js';
export { stable, IMAGE_VIEW, normaliseContract, contractKey, resolveArgs };
/* the page holds a worker's answer to the shape of js/atlas-job-core.js, with its `facts` read by js/atlas-fact-merge.js */
export function shapeOf(data) { return coreShapeOf(data, normalizeFacts); }



function makeEventLog(now) {
  const clock = typeof now === 'function' ? now : () => Date.now();
  const events = [];
  let seq = 0;
  return {
    append(kind, task, data, rel) {
      const e = Object.freeze({
        id: 'e' + (++seq), at: clock(), kind: String(kind), task: task || null,
        data: Object.freeze(Object.assign({}, data || {})),
        rel: Object.freeze((rel || []).filter((r) => r && r.to).map((r) => Object.freeze({ kind: String(r.kind), to: String(r.to) }))),
      });
      events.push(e);
      return e;
    },
    all() { return events.slice(); },
    of(task) { return events.filter((e) => e.task === task); },
  };
}


/* resolveArgs(args, inputs) — the @<task>:<path> reference, resolved from the inputs a task was given. ONE implementation, shared with the
   server job runner: js/atlas-job-core.js (re-exported here for the callers that import it from this file). */

/* The result fields that may ride along as raw data (a capability's own answer). Bounded because a result is held in
   memory, written to the event log's snapshot and handed to the model: observation 2026-11-19 — a read capability's
   meta is a few hundred bytes to a few kB; 20000 characters is generous. Above it, the result carries a reference to the whole structured value. */
const DATA_MAX_CHARS = 20000;

function artifactOf(id, data, origin, sources) {
  const gis = data?.gis;
  const path = origin?.path || (data?.result?.type === 'FeatureCollection' ? ['result'] : []);
  const value = path.reduce((item, key) => item?.[key], data);
  return dataManifest(gis?.dataset || data?.record?.id || origin?.resultKey || 'task:' + id, value, {
    taskId: id, path, sources: origin?.sources ?? sources, provenance: gis?.record?.provenance ?? data?.provenance ?? origin?.provenance, origin,
  });
}

/* makeDelegation({ executor, log?, now?, parent?, maxConcurrent? }) — one delegation: the tasks one Atlas call hands on.
   → { start(contract) → handle, run(contracts) → Promise<result[]>, cancelAll(), log, workspace, spendUsd() } */
export function makeDelegation(o) {
  const opt = o || {};
  const executor = opt.executor;
  if (!executor || typeof executor.run !== 'function') throw new Error('makeDelegation: an executor is required');
  const clock = typeof opt.now === 'function' ? opt.now : () => Date.now();
  const log = opt.log || makeEventLog(clock);
  const parent = opt.parent ? String(opt.parent) : '';
  const tasks = new Map();      // id → { contract, key, promise, controller, holder }
  const byKey = new Map();      // contractKey → id
  const payloads = new Map();   // task result id → complete large data
  const bodyVersions = new Map(); // task result id → immutable persisted body version
  const workspace = new Map();  // id → result (appended once, when the task ends)
  const subscribers = new Set();
  /* RESUME — the results a previous run of this delegation already had (snapshot().results). A task whose contract is
     the same one and that ended `done`/`partial` is not run again: it is answered from the record and says so
     (`resumed`). Anything else — it failed, it was refused, nothing was recorded — runs. This is what lets a second
     executor (a reloaded page, a server) pick the same delegation up without redoing, or re-paying for, finished work. */
  const resumeByKey = new Map();
  const current = (value, contract) => value && (typeof opt.validateResume !== 'function' || opt.validateResume(value, contract));
  const canResume = (entry, contract) => {
    if (!current(entry?.result, contract) || contract.continuationMode === 'restart') return false;
    if (contract.continuationMode === 'replay') return true;
    if (entry.result.continuation) return false;
    if (contract.continuationMode === 'continue') return (entry.result.adoption ?? taskResultAdoption(entry.result)).complete;
    return !(contract.kind === 'capability' && entry.result.state === 'partial');
  };
  ((opt.resume && Array.isArray(opt.resume.results)) ? opt.resume.results : []).forEach((e) => {
    if (e && e.key && e.result && (!e.result.dataRef || e.payload !== undefined) && (e.result.state === 'done' || e.result.state === 'partial')) resumeByKey.set(String(e.key), { result: e.result, payload: e.payload, bodyVersion: e.bodyVersion, inputs: typeof e.inputs === 'string' ? e.inputs : null });
  });
  /* ⚠ A TASK THAT STARTS FROM OTHER TASKS' RESULTS IS THE SAME WORK ONLY FROM THE SAME RESULTS. Its contract names its inputs by ID, so «analyse p»
     is one text whether p returned Osaka or Tokyo — and the record of the Osaka analysis answered the Tokyo one (measured 2026-11-27: the upstream
     returned Tokyo, the downstream got the earlier Osaka analysis back; a forced re-run gave Tokyo). The record therefore carries a DIGEST of what
     the task was actually handed, and a task with inputs is answered from the record only when the inputs it has just received digest the same.
     A record from before this field existed (inputs unknown) does not answer a task that has inputs: it runs. */
  const inputsDigestOf = (inputs) => inputs.length ? requestKey(stable(inputs), 'inputs') : '';
  const progressByKey = new Map((opt.resume?.progress || []).map((entry) => [entry.key, entry]));
  const progressByTask = new Map([...progressByKey.values()].map((entry) => [entry.id, entry]));
  const inputKeys = new Map();  // id → digest of the inputs the task was run (or resumed) with
  const keys = new Map();       // id → contractKey, for snapshot()
  let n = 0;
  /* THE QUEUE. `maxConcurrent` (a whole number the server states, meta.delegationPolicy.maxConcurrent) is how many WORKERS may be in flight
     at once; the rest wait their turn, in the order they became ready. It bounds concurrency, never the total: every task still runs.
     Absent / null → every task starts at once. A capability task runs no model and is not queued. A task waiting for its inputs holds no
     slot (the slot is taken only when it is about to run), so a dependency can never starve the task it waits for. */
  const maxConcurrent = Number.isInteger(opt.maxConcurrent) && opt.maxConcurrent >= 1 ? opt.maxConcurrent : null;
  /* (delegate-adaptive) THE WIDTH IS NOT FIXED. `ceiling` is how many workers may be in flight NOW. It starts at what the server stated
     (maxConcurrent, null = all at once) and MOVES with what the provider answers, as AIMD does for a connection: a worker that failed
     because the provider was throttling, unavailable or timing out (isThrottle — an observed failure, never a guess) halves it
     (never below one); a worker that came back with findings gives one slot back, up to what the server allowed (or, with no stated
     width, until it covers every task again). It bounds concurrency, never the total: every task still runs, only later.
     Observation: none yet in production (2026-11-26) — the rule is the standard one and the signals are the server's own failure codes.
     Expires with: the server stating a rate limit of its own (then that number is the ceiling and this only follows it). */
  let ceiling = maxConcurrent;
  let inFlight = 0;
  const waiters = [];
  const pump = () => {
    while (waiters.length && (ceiling === null || inFlight < ceiling)) { inFlight++; waiters.shift().resolve(true); }
  };
  const acquire = (signal) => new Promise((resolve) => {
    const w = { resolve, off: null };
    w.off = () => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); resolve(false); } };
    signal.addEventListener('abort', w.off, { once: true });
    waiters.push(w);
    pump();
  });
  const release = () => { inFlight--; pump(); };
  const isThrottle = (r) => !!r && (r.code === 'provider_unavailable' || r.code === 'rate_limited' || r.code === 'timeout'
    || (r.detail && (r.detail.timeout === true || Number(r.detail.status) === 429 || (Number(r.detail.status) >= 500 && Number(r.detail.status) < 600))));
  const adapt = (r, queuedWorker) => {
    if (!queuedWorker) return;
    if (isThrottle(r)) {
      const base = ceiling === null ? Math.max(inFlight, 1) : ceiling;
      const next = Math.max(1, Math.floor(base / 2));
      if (next !== ceiling) { ceiling = next; note('delegation.width', '', { ceiling, why: r.code || 'throttled' }); }
    } else if ((r.state === 'done' || r.state === 'partial') && ceiling !== null && (maxConcurrent === null || ceiling < maxConcurrent)) {
      ceiling += 1;
      if (maxConcurrent === null && ceiling >= tasks.size) ceiling = null;
      note('delegation.width', '', { ceiling, why: 'recovered' });
      pump();
    }
  };

  /* every append goes through here so a watcher sees the event the moment it is written; a watcher that throws is
     the watcher's problem and never the work's */
  function note(kind, task, data, rel) {
    const e = log.append(kind, task, data, rel);
    subscribers.forEach((fn) => { try { fn(e); } catch (_) { /* a watcher must not break the delegation */ } });
    return e;
  }

  function finish(id, t0, r, bodyVersion) {
    let data;
    if (r && r.data !== undefined) {
      let txt = '';
      try { txt = JSON.stringify(r.data); } catch (_) { txt = ''; }
      if (txt) { try { data = JSON.parse(txt); } catch (_) { data = undefined; } }
      if (data !== undefined && txt.length > DATA_MAX_CHARS) {
        payloads.set(id, data);
        bodyVersions.set(id, bodyVersion || globalThis.crypto?.randomUUID?.());
        data = undefined;
      }
    }
    const dropped = !!(r && r.data !== undefined && data === undefined && !payloads.has(id));
    const whole = payloads.has(id) ? payloads.get(id) : data;
    const sources = Array.isArray(r && r.sources) ? r.sources.slice() : [];
    const artifact = whole === undefined ? undefined : artifactOf(id, whole, r?.origin ?? r?.artifact?.origin, sources);
    const res = {
      id, state: dropped && r.state === 'done' ? 'partial' : RESULT_STATES.includes(r && r.state) ? r.state : 'failed',
      code: dropped ? 'output_unserializable' : (r && r.code) || undefined,
      ...(r?.continuation ? { continuation: true } : {}),
      detail: (r && r.detail && typeof r.detail === 'object') ? Object.freeze(Object.fromEntries(Object.entries(r.detail).filter(([, v]) => v !== undefined))) : undefined,
      summary: s(r && r.summary, 4000),
      findings: Array.isArray(r && r.findings) ? r.findings.slice() : [],
      facts: normalizeFacts(r && r.facts),   /* (fact-merge) claims as data: js/atlas-fact-merge.js */
      gaps: (Array.isArray(r && r.gaps) ? r.gaps.map((g) => s(g, 400)).filter(Boolean) : [])
        .concat(dropped ? ['The raw data of this result could not be serialized.'] : []),
      sources,
      imageInput: r?.imageInput,
      capability: r?.capability,
      /* (atlas-parallel-truth) EVIDENCE, NOT A VERDICT — what the worker looked for and did not find, and how much of what it said
         rests on a source with its excerpt (js/atlas-job-core.js shapeOf counts it). Carried as the worker gave them; absent for a
         result that is not a worker's answer (a capability task's evidence is its `data`). */
      notFound: Array.isArray(r && r.notFound) ? r.notFound.slice() : [],
      evidence: (r && r.evidence && typeof r.evidence === 'object') ? Object.freeze(Object.assign({}, r.evidence)) : undefined,
      data,
      datasetInputs: r?.datasetInputs,
      dataRef: payloads.has(id) ? artifact : undefined,
      artifact,
      costUsd: Math.max(0, Number(r && r.costUsd) || 0),
      costUnknownCalls: Math.max(0, Number(r && r.costUnknownCalls) || 0),
      calls: Math.max(0, Number(r && r.calls) || 0),
      ms: Math.max(0, clock() - t0),
    };
    res.adoption = Object.freeze(taskResultAdoption(res));
    Object.freeze(res);
    workspace.set(id, res);
    note('task.ended', id, { state: res.state, usable: res.adoption.usable, code: res.code || '', costUsd: res.costUsd, calls: res.calls, ms: res.ms });
    return res;
  }

  const originalData = (r) => r.dataRef ? payloads.get(r.id) : r.data;

  /* FORWARD NAMES — a task may name, as an input, a task that appears LATER in the same list. run() declares every id of
     its list before any task starts; a name in this map is a task that is about to be started, and waiting on it is
     waiting on that task's result. start() on its own (a single task, no list) has no forward names, so a name it does
     not know is `input_unknown`, as it always was. */
  const forward = new Map();    // declared id → { promise, resolve, settled }
  const settleForward = (id, promise) => {
    const f = forward.get(id);
    if (f && !f.settled) { f.settled = true; promise.then(f.resolve, f.resolve); }
  };

  function start(raw, force) {
    const nc = normaliseContract(raw);
    if (!nc.ok) {
      const id = 'invalid' + (++n);
      const t0 = clock();
      note('task.created', id, { goal: '', invalid: nc.error }, parent ? [{ kind: 'spawned_by', to: parent }] : []);
      const res = finish(id, t0, { state: 'failed', code: nc.error });
      const p = Promise.resolve(res);
      if (raw && typeof raw === 'object' && raw.id) settleForward(String(raw.id).slice(0, 64), p);
      return { id, reused: false, resumed: false, promise: p, cancel() {} };
    }
    const c = nc.contract;
    const key = contractKey(c);
    const invocation = c.continuationMode ? stable([key, c.continuationMode]) : key;
    if (byKey.has(invocation)) {
      const prior = tasks.get(byKey.get(invocation));
      note('task.reused', prior.id, {}, [{ kind: 'same_as', to: prior.id }]);
      if (c.id) settleForward(c.id, prior.promise);   /* a later task that named THIS spelling of the id gets the same answer */
      return { id: prior.id, reused: true, resumed: false, promise: prior.promise, cancel: () => prior.controller.abort() };
    }
    let id = c.id && !tasks.has(c.id) ? c.id : 'task' + (++n);
    while (tasks.has(id)) id = 'task' + (++n);
    const controller = new AbortController();
    if (opt.signal?.aborted) controller.abort(opt.signal.reason);
    const rel = (parent ? [{ kind: 'spawned_by', to: parent }] : []).concat(c.inputs.map((i) => ({ kind: 'uses_output_of', to: i.from })));
    note('task.created', id, { goal: s(c.goal, 200), returns: s(c.returns, 200), kind: c.kind, capability: c.capability || undefined }, rel);
    const t0 = clock();
    const entry = { id, contract: c, key, controller, holder: null, promise: null };
    tasks.set(id, entry);
    byKey.set(invocation, id);
    keys.set(id, key);
    if (force && force.code) {
      /* a task the list itself shows cannot start (its inputs lead back to it): ended with the reason, never run, never left waiting */
      entry.promise = Promise.resolve(finish(id, t0, { state: 'failed', code: force.code, summary: force.summary }));
      settleForward(id, entry.promise);
      return { id, reused: false, resumed: false, promise: entry.promise, cancel() {} };
    }
    const resumeNow = (prior) => {
      note('task.resumed', id, { from: prior.result.id || '', costUsd: Number(prior.result.costUsd) || 0, calls: Number(prior.result.calls) || 0 });
      /* what the first run spent was spent then; this run spent nothing, so the spend read off this log stays true */
      return finish(id, t0, Object.assign({}, prior.result, { data: prior.result.dataRef ? prior.payload : prior.result.data, costUsd: 0, costUnknownCalls: 0, calls: 0 }), prior.bodyVersion);
    };
    if (!controller.signal.aborted && canResume(resumeByKey.get(key), c) && !c.inputs.length) {
      entry.promise = Promise.resolve(resumeNow(resumeByKey.get(key)));
      settleForward(id, entry.promise);
      return { id, reused: false, resumed: true, promise: entry.promise, cancel() {} };
    }
    entry.promise = (async () => {
      if (controller.signal.aborted) return finish(id, t0, { state: 'cancelled' });
      /* DEPENDENCIES: an input is another task's result. A name that is not a task of this delegation, or a
         task that did not end `done`/`partial`, leaves this one without what it was asked to start from. */
      const inputs = [];
      for (const i of c.inputs) {
        const dep = tasks.get(i.from);
        const fwd = dep ? null : forward.get(i.from);
        if (dep === entry || (!dep && !fwd)) return finish(id, t0, { state: 'failed', code: 'input_unknown', summary: 'No task named "' + i.from + '" was started in this delegation.' });
        const r = await (dep ? dep.promise : fwd.promise);
        if (r.state !== 'done' && r.state !== 'partial') return finish(id, t0, { state: 'failed', code: 'input_unavailable', summary: 'The task it starts from ("' + i.from + '") ended ' + r.state + '.' });
        inputs.push({ from: i.from, role: i.role, state: r.state, code: r.code, adoption: r.adoption, summary: r.summary, findings: r.findings, facts: r.facts, notFound: r.notFound, gaps: r.gaps, sources: r.sources, data: originalData(r), artifact: r.artifact });
      }
      if (controller.signal.aborted) return finish(id, t0, { state: 'cancelled' });
      const digest = inputsDigestOf(inputs);
      inputKeys.set(id, digest);
      const saved = resumeByKey.get(key);
      if (canResume(saved, c) && (!c.inputs.length || saved.inputs === digest)) { entry.resumed = true; return resumeNow(saved); }
      if (c.continuationMode === 'replay') return finish(id, t0, { state: 'failed', code: 'no_saved_result' });
      const previous = c.continuationMode === 'continue' && current(saved?.result, c) && (!c.inputs.length || saved.inputs === digest)
        ? { ...saved.result, data: saved.result.dataRef ? saved.payload : saved.result.data } : undefined;
      /* A capability task's arguments may name what an input produced (`@task:data.gis.dataset`) — the way one analysis step
         is handed the dataset the step before it made. Resolved here, from the inputs this task has just been given, and
         refused BY NAME when the reference leads nowhere: a step run with a guessed argument is not the step asked for. */
      let runArgs = c.args;
      if (c.kind === 'capability') {
        const ra = resolveArgs(c.args, inputs);
        if (!ra.ok) return finish(id, t0, { state: 'failed', code: 'input_ref_unresolved', summary: ra.why });
        runArgs = ra.args;
      }
      const queued = c.kind !== 'capability';
      if (queued) {
        const got = await acquire(controller.signal);
        if (!got) return finish(id, t0, { state: 'cancelled' });
      }
      /* THE LEASE: who holds the right to run this task. One executor holds every lease here; the event is
         what a second executor (a server, a second tab) would read before running a task someone else holds. */
      entry.holder = String(executor.id || 'executor');
      note('task.lease', id, { holder: entry.holder });
      try {
        if (controller.signal.aborted) return finish(id, t0, { state: 'cancelled' });
        const progress = progressByKey.get(key);
        const valid = c.continuationMode !== 'restart' && progress?.inputs === digest && current(progress.value, c);
        const r = await executor.run({ id, kind: c.kind, goal: c.goal, returns: c.returns, inputs, capability: c.capability, args: runArgs, tools: c.tools, model: c.model, effort: c.effort, images: c.images, maxOutput: c.maxOutput }, {
          signal: controller.signal,
          resume: valid ? progress.value : undefined, previous,
          replaySalt: c.continuationMode === 'restart' ? crypto.randomUUID() : undefined,
          checkpoint: (value) => {
            if (value) progressByTask.set(id, { id, key, inputs: digest, version: crypto.randomUUID(), value });
            else { progressByTask.delete(id); return; }
            note('task.progress', id, {});
          },
          emit: (kind, data) => note(kind, id, data),
        });
        const fin = finish(id, t0, controller.signal.aborted && r?.state !== 'cancelled' ? { ...r, state: 'cancelled' } : r);
        adapt(fin, queued);
        return fin;
      } catch (e) {
        if (controller.signal.aborted || (e && e.name === 'AbortError')) return finish(id, t0, { state: 'cancelled' });
        return finish(id, t0, { state: 'failed', code: 'executor_threw', summary: s(e && e.message, 400) });
      } finally {
        if (queued) release();
      }
    })();
    settleForward(id, entry.promise);
    return { id, reused: false, get resumed() { return entry.resumed === true; }, promise: entry.promise, cancel: () => controller.abort() };
  }

  /* begin(contracts, opts) → { handles, all, firstUsable, settled() } — start every task of a list WITHOUT waiting for them. The list is read
     WHOLE before anything starts: a task may name an input that comes later in it (it waits for that task), and a set of tasks whose
     inputs lead back to themselves is ended `input_cycle` at once instead of waiting for each other for ever. A task's result is readable
     the moment it ends (settled(): the results so far, null where a task is still running); `firstUsable` resolves when one task brings
     observed material (or every task has ended); `all` is what run() returns. A slow task therefore holds nothing back — what a caller does
     with the early results (answer from them, start dependent work, ask for the rest later) is the caller's. */
  function begin(contracts, opts) {
    const list = Array.isArray(contracts) ? contracts : [];
    const norm = list.map((raw) => normaliseContract(raw));
    const declared = new Set();
    norm.forEach((x) => { if (x.ok && x.contract.id && !tasks.has(x.contract.id)) declared.add(x.contract.id); });
    declared.forEach((id) => {
      let resolve; const promise = new Promise((r) => { resolve = r; });
      forward.set(id, { promise, resolve, settled: false });
    });
    const cyc = cycleMembers(norm.map((x) => (x.ok ? x.contract : null)));
    const handles = list.map((raw, i) => start(raw, cyc.has(i) ? { code: 'input_cycle', summary: 'Its inputs lead back to itself through "' + (norm[i].ok ? norm[i].contract.id : '') + '".' } : undefined));
    /* a declared name no task took (its id was already in use, so it was given another) must not leave a waiter waiting */
    forward.forEach((f) => { if (!f.settled) { f.settled = true; f.resolve({ state: 'failed', code: 'input_unknown', summary: 'No task of this list took that name.', findings: [], gaps: [], sources: [] }); } });
    /* `opts.after(result, index)` → a contract to start THE MOMENT that task ends, or null. A checker is started by this when its task
       is done — not when the slowest task of the list is — so the time a list takes is its longest chain, not its slowest task plus its
       slowest checker. The checkers' results come back as `results.followUps`, aligned with the list (null where none was started). */
    const after = opts && typeof opts.after === 'function' ? opts.after : null;
    const followed = handles.map((h, i) => (!after ? Promise.resolve(null) : h.promise.then((r) => {
      let c = null; try { c = after(Object.assign({ reused: h.reused, resumed: h.resumed }, r), i); } catch (_) { c = null; }
      return c ? start(c).promise : null;
    })));
    const settled = () => handles.map((h, i) => { const r = workspace.get(h.id); return r ? Object.assign({ reused: h.reused, resumed: h.resumed }, r) : null; });
    const firstUsable = new Promise((resolve) => {
      let left = handles.length;
      if (!left) resolve();
      handles.forEach((h) => h.promise.then((r) => { left--; if (r.adoption.usable || !left) resolve(); }));
    });
    const all = (async () => {
      const results = await Promise.all(handles.map((h) => h.promise));
      const out = results.map((r, i) => Object.assign({ reused: handles[i].reused, resumed: handles[i].resumed }, r));
      if (after) { const fu = await Promise.all(followed); Object.defineProperty(out, 'followUps', { value: fu.map((r) => (r ? Object.assign({ reused: false, resumed: false }, r) : null)), enumerable: false }); }
      return out;
    })();
    /* (atlas-child-loop-reuse) `followed`: each task's checker (or null), as a promise — a caller that answers before the list ends still owes the turn what a checker of THIS list costs */
    return { handles, all, firstUsable, settled, followed };
  }

  function checkpoint() {
    return {
      v: 2, parent, at: clock(),
      results: Array.from(workspace.entries(), ([id, result]) => ({
        id, key: keys.get(id) || '', inputs: inputKeys.get(id) || '', result,
        payload: payloads.get(id), bodyVersion: bodyVersions.get(id),
      })),
      progress: Array.from(progressByTask.values()),
      events: log.all(),
    };
  }

  return {
    start,
    run: async (contracts, opts) => begin(contracts, opts).all,
    begin,
    cancelAll() { tasks.forEach((t) => { try { t.controller.abort(); } catch (_) { /* already ended */ } }); },
    /* stop ONE task (its dependents then end `failed`/`input_unavailable`, as for any task that did not finish) */
    cancel(id) { const t = tasks.get(String(id)); if (t) { try { t.controller.abort(); } catch (_) { /* already ended */ } } return !!t; },
    /* watch the log as it is written: fn(event) for each event from now on → an unsubscribe function. The live view of
       a delegation (which task is running, which has ended, what it cost so far) is this, read — not a second record. */
    subscribe(fn) { if (typeof fn !== 'function') return () => {}; subscribers.add(fn); return () => { subscribers.delete(fn); }; },
    /* Persistence writes each large body by version. In-memory handoff still gets a detached snapshot. */
    checkpoint,
    /* everything needed to continue this delegation elsewhere, as plain JSON (feed it back as makeDelegation({resume})) */
    snapshot() {
      return JSON.parse(JSON.stringify({...checkpoint(),v:1}));
    },
    log,
    workspace: { get: (id) => workspace.get(id) || null, all: () => Array.from(workspace.values()),
      read: (id) => { const r = workspace.get(id); return r ? { ...r, data: originalData(r) } : null; } },
    /* THE SPEND, read off the log: what each provider request of this delegation reported it cost */
    spendUsd() { return log.all().filter((e) => e.kind === 'effect.done' || e.kind === 'effect.failed').reduce((m, e) => m + (Number(e.data.costUsd) || 0), 0); },
  };
}

/* ══ WHERE A DELEGATION IS KEPT BETWEEN EXECUTORS — snapshot() written down, read back as makeDelegation({resume}) ══
   A delegation is identified by its LIST: every contract's key, in order, with whether it asked for a checker
   (`verify`). The same list asked again — after the tab was closed, the page reloaded, the turn cut off — finds the
   snapshot the last run wrote, and its tasks that ended done/partial are answered from it (makeDelegation `resume`).
   A different list is a different delegation: a dependent task's key names its input by id, not by what that input
   returned, so only inside the SAME list does a matching key mean the same work from the same inputs. */
/* `shown(names)` → a string naming WHAT those image names resolve to right now (see imagesShown). A contract's `images` are NAMES — `@view`
   is "the map frames of this turn", an attachment is a file name — so the same list asked after the reader moved the map or replaced the
   file is the same text and a different question; without what they show in the identity, the record of the old picture answered the new
   one (measured 2026-11-25: Osaka's result returned for a Tokyo frame, `resumed:true`, one model call in all). Absent = the names alone. */
// The execution kernel records actual GIS reads and the output datasets left in the workspace.
export function distinctDatasetInputs(records) {
  return [...new Map(records.map((r) => [JSON.stringify([r.id, r.version]), r])).values()];
}

export function delegationDatasetInputs(out) {
  return distinctDatasetInputs([out?.meta, out?.exec, out?.exec?.details].flatMap((result) => [
    ...(result?.datasetsRead || []).filter((read) => read?.ok),
    ...(result?.datasetsCreated || []),
  ]).filter((read) => typeof read?.id === 'string' && read.version != null)
    .map(({ id, version }) => ({ id, version })));
}

export function delegationKey(contracts, shown, session) {
  const list = (Array.isArray(contracts) ? contracts : []).map((raw) => {
    const nc = normaliseContract(raw);
    const k = nc.ok ? contractKey(nc.contract) : 'invalid:' + nc.error;
    const seen = (nc.ok && nc.contract.images && nc.contract.images.length && typeof shown === 'function') ? String(shown(nc.contract.images) || '') : '';
    return seen ? [k, !!(raw && raw.verify === true), seen] : [k, !!(raw && raw.verify === true)];
  });
  return 'd-' + requestKey(stable(session == null ? list : { list, session }), 'delegation').slice(2);
}

/* How long a written snapshot answers for its list. OBSERVATION: it is ai-proxy's TURN_TTL_S (900 s,
   supabase/functions/ai-proxy/config.ts) — the window in which the server itself treats a turn as alive and hands a
   held answer back for the same request (replay.ts) instead of computing it again. A finished task kept longer than
   that would answer a reader's question about the world with a reading the server would no longer replay. EXPIRES
   when TURN_TTL_S moves. CANONICAL: TURN_TTL_S; tests/delegate-child-loop-checks.test.mjs holds the two equal. */
const RESUME_TTL_MS = 900 * 1000;

/* makeDelegationStore(backend, { fallback?, now?, ttlMs? }) — uses keyed reads from js/atlas-notebook-store.js.
     get(key)            → the snapshot written for that list within ttlMs, or null (older entries are deleted as read)
     save(key, snapshot) → Promise<boolean> — true when it was written
   A backend that refuses (IndexedDB unavailable: private browsing, a full disk) is replaced by `fallback` for the rest of
   the page and the store says so (`state()` → 'fallback'); a store that cannot keep anything never fails the delegation
   it serves — the delegation runs, and only resuming it elsewhere is lost. */
export function makeDelegationStore(backend, o) {
  const opt = o || {};
  const clock = typeof opt.now === 'function' ? opt.now : () => Date.now();
  const ttl = Number(opt.ttlMs) > 0 ? Number(opt.ttlMs) : RESUME_TTL_MS;
  let B = backend, state = 'primary';
  const use = async (fn) => {
    try { return await fn(B); } catch (e) {
      if (state !== 'primary' || !opt.fallback) throw e;
      B = opt.fallback; state = 'fallback';
      return fn(B);
    }
  };
  return {
    state: () => state,
    async get(key) {
      try {
        const e=await use(b=>b.get(String(key)));
        if (!e) return null;
        if (clock() - Number(e.at) < ttl) {
          if (!Array.isArray(e.snapshot?.results)) return null;
          if (!e.bodyRefs?.length) return e.snapshot;
          const results = await Promise.all(e.snapshot.results.map(async entry => {
            if (!entry.bodyVersion || !entry.bodyRef) return entry;
            const body = await use(b=>b.get(entry.bodyRef));
            return body?.owner === e.id ? { ...entry, payload: body.payload } : entry;
          }));
          const progress = await Promise.all((e.snapshot.progress || []).map(async entry => {
            if (!entry.bodyRef) return entry;
            const body = await use(b=>b.get(entry.bodyRef));
            return body?.owner === e.id ? { ...entry, value: body.payload } : null;
          }));
          return { ...e.snapshot, results, progress: progress.filter(Boolean) };
        }
        // Delete expired entries in the background without loading unrelated result bodies.
        await use(b=>b.deleteExpired?.(clock()-ttl));
      } catch (_) { /* The caller can still run the delegation. */ }
      return null;
    },
    async save(key, snapshot) {
      if (!key || !snapshot) return false;
      const at=clock(), id=String(key);
      const bodies=new Map();
      const results=snapshot.results?.map(entry => {
        if (!entry.bodyVersion || entry.payload === undefined) return entry;
        const {payload, ...metadata}=entry;
        const bodyRef=referencedBodyKey(id, entry.bodyVersion);
        bodies.set(bodyRef,{id:bodyRef,owner:id,at,payload});
        return {...metadata,bodyRef};
      });
      const progress = snapshot.progress?.map(entry => {
        const {value, ...metadata} = entry;
        const bodyRef = referencedBodyKey(id, entry.version);
        bodies.set(bodyRef, {id:bodyRef,owner:id,at,payload:value});
        return {...metadata,bodyRef};
      });
      try {
        await use(b=>bodies.size && b.putReferenced
          ? b.putReferenced({id,at,snapshot:{...snapshot,results,progress},bodyRefs:[...bodies.keys()]},[...bodies.values()])
          : b.put({id,at,snapshot}));
      }
      catch (_) { return false; }
      await use(b=>b.deleteExpired?.(at-ttl)).catch(()=>{});
      return true;
    },
  };
}

/* (delegate-child-loop) WHERE research.delegate KEEPS ITS DELEGATIONS ON THIS DEVICE — one store for the page (kept HERE, not in the capability module: the build refuses state at the top of a capability module — a copy and its module would be two instances, scripts/atlas-caps-split.mjs), in its own
   IndexedDB database ('intmap-atlas-delegation', beside the notebook's, never in it), falling back to memory for the rest of
   the page when IndexedDB refuses (js/atlas-delegate.js makeDelegationStore). A host with no IndexedDB at all (node) keeps
   nothing unless it hands one in with useDelegationStore() — so resuming is a property of the page, not of every caller. */
let _delegationStore;
export function pageDelegationStore() {
  if (_delegationStore !== undefined) return _delegationStore;
  let idb = null;
  try { idb = (typeof indexedDB !== 'undefined' && indexedDB) ? indexedDB : null; } catch (_) { idb = null; }
  _delegationStore = idb ? makeDelegationStore(idbBackend(idb, 'intmap-atlas-delegation', { expires: true }), { fallback: memoryBackend() }) : null;
  return _delegationStore;
}
/* A host with no IndexedDB (node, a test) hands in the store it wants the page to use; null turns keeping off again. */
export function useDelegationStore(store) { _delegationStore = store; return store; }

export const workerTurnKey = (parentTurn, taskId) => (parentTurn + '~' + taskId).slice(0, 120);

/* requestKey(prompt, webMode) → a key in ai-proxy's REPLAY_KEY_OK alphabet that is the same for the same request and (to
   2^-64) different for any other: two independent 32-bit hashes of the text, written in hex. Not a secret and not a
   signature — the server binds the key to the account and the turn; this only has to tell requests apart. */
export function requestKey(prompt, webMode, model, effort) {
  /* (model-options) the model is part of the request's identity: the same prompt put to a stronger model is a different request, not a duplicate */
  const text = String(webMode || '') + '\n' + (model ? String(model) + '\n' : '') + (effort ? 'effort:' + String(effort) + '\n' : '') + String(prompt || '');
  let h1 = 0x811c9dc5, h2 = 0x9747b28c;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x5bd1e995) >>> 0;
  }
  return 'w-' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/* A failure the server NAMED and that says the attempt itself, not the request, went wrong: the provider was
   unavailable, a 5xx came back, or the web search ran out its time. Only these are tried again (one-pass-or-a-reason
   §5: a retry follows an observed failure). A refusal is the server's decision and is never retried; a request that
   left and never came back (`unobservable`) is not known to have failed, so it is not retried either. */
export function isTransientFailure(code, detail) {
  const d = detail || {};
  return code === 'provider_unavailable' || code === 'timeout' || d.timeout === true || (Number(d.status) >= 500 && Number(d.status) < 600);
}

/* (delegation-agency) A WORKER THAT MAY CALL READ CAPABILITIES. The worker's answer is either the findings object or the calls it
   wants made — {"calls":[{"capability":id,"args":{...}}, …]} (worker-reach), or the single {"call":{…}} it was first given. The calls of
   one request are run by the host's kernel lane (the same one a capability task uses) AT THE SAME TIME, and their results go into the
   next request in the order they were asked. Every request is one of the child's server-bounded calls, so the loop cannot outrun the
   server, and the last request is always asked for the answer. HOW MANY calls one request may carry is not counted here: what a call
   costs is the lane's to bound (a read capability runs no model). The server's job runner (supabase/functions/_shared/atlas-job-runner.js
   TOOL_CALLS_PER_ROUND) reads a bounded number per round; that is its number, for its slices of an Edge Function, not this one's. */
const oneCall = (c) => {
  if (!c || typeof c !== 'object' || Array.isArray(c) || typeof c.capability !== 'string' || !c.capability.trim()) return null;
  const args = (c.args && typeof c.args === 'object' && !Array.isArray(c.args)) ? c.args : {};
  return { capability: s(c.capability, 80), args };
};
export function toolCallOf(data) {
  return oneCall(data && typeof data === 'object' && !Array.isArray(data) ? data.call : null);
}
/* toolCallsOf(data) → [{ capability, args }, …] in the order asked, or null when the answer asks for no call. `calls` and `call`
   together are read as one list (`calls` first). An entry that is not a well-formed call is kept as { capability:'', args:{} } so the
   worker is told which one could not be read, instead of it vanishing. */
export function toolCallsOf(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const list = (Array.isArray(data.calls) ? data.calls : []).concat(data.call != null ? [data.call] : []);
  if (!list.length) return null;
  const out = list.map((c) => oneCall(c) || { capability: '', args: {} });
  return out.some((c) => c.capability) ? out : null;
}

/* (worker-reach) resolveTaskImages(names, source) → { urls, seen:[{ name, as }], notes:[string], frameText }
   The images a contract names, read from what the host holds — never fetched, never captured anew:
     source.attachment(name) → the attachment ledger's record ({ kind, name, dataUrl? }) or null (js/atlas-attach-log.js find)
     source.attachmentNames() → what the ledger holds, to name in a note when a name matches nothing
     source.frames()         → the map frames the parent captured this turn (js/atlas-view-capture.js urls(): data URLs, or null)
     source.framesText()     → what IntMap read off the app at each frame's instant (js/atlas-view-capture.js promptBlock()), optional
   A name that cannot be shown is SAID in `notes` (they go to the worker's prompt and the result's gaps) — a worker that was not
   shown what it was told to look at must not answer as if it had been. No count: every image named is handed on; the server
   states what it attaches (ai-proxy MAX_IMAGES / MAX_IMAGES_BYTES). */
/* imageSourceOf(K) → the `source` resolveTaskImages reads from, built from the capability host K: the conversation's attachment ledger
   (js/atlas-attach-log.js) and the turn's frame ledger (js/atlas-view-capture.js). A host that does not expose one leaves that source out.
   research.delegate and jobs.start both read their tasks' `images` through THIS, so the two cannot mean different things by a name. */
function imageSourceOf(K) {
  const h = K || {};   /* the caller passes { ATTACH_LOG, VFRAMES, _curTurn } read off its K at the call site, so what each run reads from K stays visible there */
  return {
    attachment: (h.ATTACH_LOG && typeof h.ATTACH_LOG.find === 'function') ? (n) => h.ATTACH_LOG.find(h._curTurn, n) : undefined,
    attachmentNames: (h.ATTACH_LOG && typeof h.ATTACH_LOG.names === 'function') ? () => h.ATTACH_LOG.names(h._curTurn) : undefined,
    frames: (h.VFRAMES && typeof h.VFRAMES.urls === 'function') ? () => h.VFRAMES.urls() : undefined,
    framesText: (h.VFRAMES && typeof h.VFRAMES.promptBlock === 'function') ? () => h.VFRAMES.promptBlock() : undefined,
  };
}

export async function openImageSource(host, names) {
  const source=imageSourceOf(host), ledger=host.ATTACH_LOG;
  const requested=new Set(names.filter(name=>name!==IMAGE_VIEW));
  if (!requested.size || typeof ledger?.open!=='function') return source;
  await ledger.prepare();
  const opened=new Map();
  for (const name of requested) opened.set(name,await ledger.open(ledger.find(host._curTurn,name)));
  return {...source,attachment:name=>opened.get(name)};
}

export function resolveTaskImages(names, source) {
  const list = Array.isArray(names) ? names : [];
  const out = { urls: [], seen: [], notes: [], frameText: '' };
  if (!list.length) return out;
  const src = source && typeof source === 'object' ? source : {};
  const isImg = (u) => typeof u === 'string' && u.indexOf('data:image/') === 0;
  for (const name of list) {
    if (name === IMAGE_VIEW) {
      if (typeof src.frames !== 'function') { out.notes.push('The map frames ("' + IMAGE_VIEW + '") could not be shown: this host gives workers no access to them.'); continue; }
      let fr = null;
      try { fr = src.frames(); } catch (_) { fr = null; }
      const urls = (Array.isArray(fr) ? fr : []).filter(isImg);
      if (!urls.length) { out.notes.push('No map frame had been captured in this turn, so "' + IMAGE_VIEW + '" showed nothing (Atlas captures one with view.inspect before delegating).'); continue; }
      urls.forEach((u, i) => { out.urls.push(u); out.seen.push({ requested: name, name: IMAGE_VIEW, as: 'map frame ' + (i + 1) + ' of ' + urls.length + ' captured this turn' }); });
      /* the camera, bounds and layers of each frame, read off the app — its own "image N" counts the map frames only, and says so */
      if (!out.frameText && typeof src.framesText === 'function') { let ft = ''; try { ft = String(src.framesText() || ''); } catch (_) { ft = ''; } if (ft) out.frameText = 'WHAT INTMAP RECORDED AT EACH MAP FRAME (in this block, "image N" means map frame N):\n' + s(ft, 8000); }
      continue;
    }
    if (typeof src.attachment !== 'function') { out.notes.push('The attachment "' + name + '" could not be shown: this host gives workers no access to the reader\'s attachments.'); continue; }
    let rec = null;
    try { rec = src.attachment(name); } catch (_) { rec = null; }
    if (!rec) {
      let have = [];
      try { have = typeof src.attachmentNames === 'function' ? (src.attachmentNames() || []) : []; } catch (_) { have = []; }
      out.notes.push('No attachment is called "' + name + '"' + (have.length ? ' (this conversation has: ' + have.slice(0, 20).join(', ') + ')' : '') + ', so it was not shown.');
      continue;
    }
    if (rec.kind !== 'image' || !isImg(rec.dataUrl)) { out.notes.push('The attachment "' + (rec.name || name) + '" is ' + (rec.kind === 'text' ? 'a text file' : (rec.mime || rec.kind || 'not an image')) + ', not an image: a worker is shown images only, so it was not shown.'); continue; }
    out.urls.push(rec.dataUrl);
    out.seen.push({ requested: name, name: String(rec.name || name), as: 'the reader\'s attachment' });
  }
  return out;
}
// Load the page worker on its first task so opening Atlas does not load its execution loop.
export function makeWorkerExecutor(options) {
  if (typeof options?.ask !== 'function') throw new Error('makeWorkerExecutor: ask is required');
  let worker;
  return {
    id: 'worker-model@page',
    async run(task, ctx) {
      if (options.signal?.aborted || ctx.signal?.aborted) return { state: 'cancelled' };
      worker ??= import('./atlas-delegate-worker.js').then(({ makePageWorkerExecutor }) => makePageWorkerExecutor(options));
      return (await worker).run(task, ctx);
    },
  };
}

/* imagesShown(names, source) → a fingerprint of the pictures (and attachment text) those names resolve to, for delegationKey. It is the
   resolved bytes, never a spelling: the same frame hashes the same, a moved map does not. */
export function imagesShown(names, source) {
  try {
    const r = resolveTaskImages(names, source);
    return requestKey(stable([r.urls, r.seen.map(({ name, as }) => ({ name, as })), r.frameText || '']), 'images').slice(2);
  } catch (_) { return ''; }
}
