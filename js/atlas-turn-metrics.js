/* ============================================================================
 *  IntMap · Atlas turn metrics — what an answer COST and HOW IT WENT, measured, never judged    (js/atlas-turn-metrics.js)
 * ----------------------------------------------------------------------------
 *  The quality of an answer is a person's judgement (production auto-evaluation is frozen). What can be measured without
 *  anyone's opinion is what this file records, one row per finished Atlas turn, so that a change to how Atlas works
 *  (a lighter context, asynchronous delegation, a search evidence store, server-side execution) can be compared on time
 *  and money while a person keeps judging the answers.
 *
 *    total_ms / first_useful_ms     the wait for the whole answer · the wait from SENDING to the first usable value, table or map actually SHOWN
 *                                   (a mounted result, a file made available, a final screen witness, or a finished written answer). NULL when nothing was
 *                                   shown: a turn that never produced anything usable is counted apart (useful_shown=false), never as a short wait
 *    cost_micros / cost_known       what the turn's own model calls + its workers cost; unknown when a call did not report
 *    completion / stopped           the turn's declaration and why the loop ended, including an unobserved outcome
 *    map_requested_at_acceptance / map_requested / map_outcome
 *                                   the first and current typed requirement, and the separate screen observation
 *    ops_*                          operations asked / executed / answered from an identical earlier call (reused) /
 *                                   refused as malformed (rejected) / refused as an unknown tool (unknown_tool)
 *    claims_total / claims_cited / claims_evidenced / claims_backing
 *                                   findings a delegation returned · those naming a source · those with a supporting passage or a capability observation (raw
 *                                   values) · matched observations whose source the final answer names
 *                                   (claims_grounded = claims_evidenced, kept under its old name)
 *    task_key                       the same request asked again after an unfinished try keeps the first try's key, so the cost of every attempt at one
 *                                   task is summed against its one success (the question itself is never stored)
 *    evidence_arrived_ms / evidence_used_ms   when a gathered source reached the page · when the parent began using it (markTurn)
 *    verify_*                       claims a program decided · a model decided against a source · nobody decided (js/atlas-claim-check.js). A checker's
 *                                   "supported" with no source and excerpt (js/atlas-orchestrate.js verifyOutcome `asserted`) is the model's agreement,
 *                                   not a check: it is counted in verify_unchecked, never in verify_model
 *    critical                       the one tool that took most of the turn's operation time, and its share of the wall clock
 *    model_ms / tool_ms             the wall clock split into waiting for the model and running operations
 *
 *  ⚠ NOTHING HERE IS A LIMIT AND NOTHING IS A GATE. These are numbers about what happened. The `reused` count is the figure
 *  the gate `check:atlasrepeat` is about (a second identical operation): this file reports it, it does not cap anything
 *  (.agents/rules/one-pass-or-a-reason.md §3). Rows hold counts and milliseconds only — no question, no answer, no place.
 *
 *  Pure: no DOM, no network, no globals.
 * ==========================================================================*/
import { findingBasis } from './atlas-job-core.js';
import { makeAtlasEvidence } from './atlas-evidence.js';   /* the ONE identity of an address (canonicalizeUrl): the one the answer registry and the web evidence store compare by */

const n0 = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? Math.round(x) : 0; };

function findingsOf(results) {
  const out = [];
  (Array.isArray(results) ? results : []).forEach((rec) => {
    const m = rec && (rec.meta || rec);
    ((m && m.delegated) || []).forEach((d) => (d && Array.isArray(d.findings) ? d.findings : []).forEach((f) => out.push(f)));
  });
  return out;
}
function verificationOf(results) {
  const v = { program: 0, model: 0, unchecked: 0 };
  (Array.isArray(results) ? results : []).forEach((rec) => {
    const m = rec && (rec.meta || rec);
    const ver = m && m.integrated && m.integrated.verification;
    if (!ver) return;
    v.program += n0(ver.basis && ver.basis.program); v.model += n0(ver.basis && ver.basis.model); v.unchecked += n0(ver.counts && ver.counts.unchecked) + n0(ver.counts && ver.counts.asserted);
  });
  return v;
}

/* (atlas-completion-verdict) an address is ONE source by the key js/atlas-evidence.js canonicalizeUrl gives it: lower-case host, no fragment, no
   campaign parameters, no trailing slash, and THE REST OF THE QUERY KEPT, so /series?id=dem and /series?id=landcover are two sources. The rule this
   replaced dropped the whole query and accepted a prefix either way (a citation of a site's front page «backed» every page under it).
   One step is added to that key, as the rule it replaced already did: the scheme and a leading «www.» are not part of it, because the question
   here is whether the answer NAMES the same document, and a model writes https://www.x/ for a page a worker found at http://x/ (the registry and
   the store keep them apart, which is right for opening a page and harmless there). A source that is not an address (an outlet's name, a
   capability id) is its own lower-cased words, named when the answer's text holds them or a citation is exactly them — as before. */
const canon = makeAtlasEvidence().canonicalizeUrl;
const urlKey = (u) => { const c = canon(u); return c && c.ok ? c.key.replace(/^https?:\/\//, '').replace(/^www\./, '') : ''; };
const wordsKey = (u) => String(u == null ? '' : u).trim().toLowerCase();
const URL_IN_TEXT = /https?:\/\/[^\s<>"'`()[\]{}　-〿（）]+/gi;   /* an address written in the prose: up to a space, a bracket, a quote or CJK punctuation */
/* does the final answer name this source - by address in its text or among the sources it cited? */
function namesSource(source, text, cites) {
  const k = urlKey(source);
  const cited = (Array.isArray(cites) ? cites : []).map((c) => (c && typeof c === 'object' ? c.url : c));
  if (!k) {   /* not an address */
    const w = wordsKey(source);
    return !!w && (wordsKey(text).includes(w) || cited.some((c) => wordsKey(c) === w));
  }
  if ((String(text == null ? '' : text).match(URL_IN_TEXT) || []).some((u) => urlKey(u.replace(/[.,;:!?]+$/, '')) === k)) return true;
  return cited.some((c) => urlKey(c) === k);
}
const optMs = (v) => (v != null && Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.round(Number(v)) : null);

function requirementMode(requirement) {
  if (requirement.output) return requirement.output;
  const modes = new Set(requirement.receipts?.map(receipt => receipt.mode));
  return modes.size === 1 ? [...modes][0] : undefined;
}

function mapRequirement(plan) {
  if (!plan || plan.thisTurn === false) return null;
  if (plan.cancelled) return { requested: false, pending: false };
  const requirements = (plan.steps || []).flatMap(step => step.requirements || []);
  const modes = requirements.map(requirementMode);
  const outputs = plan.geo?.spec?.outputs || [];
  if (modes.includes('map') || outputs.includes('map')) return {
    requested: true,
    pending: requirements.some((requirement, i) => modes[i] === 'map' && requirement.state !== 'completed'),
  };
  return outputs.length || modes.length && modes.every(Boolean) ? { requested: false, pending: false } : null;
}

function mapOutcome(out, witness, requested) {
  if (witness?.total > 0) {
    if (witness.seen === witness.total) return 'visible';
    if (witness.bad?.length) return 'not_visible';
    return 'unobserved';
  }
  return requested || out.mapDrawn ? 'unobserved' : null;
}

/* buildTurnMetrics(out, timing) uses the engine result and the page's display observations. */
export function buildTurnMetrics(out, timing) {
  const o = out || {}, t = timing || {};
  const run = o.run || {}, tr = o.trace || {};
  const wall = optMs(t.totalMs) ?? n0(run.wallMs);
  const tools = Array.isArray(run.tools) ? run.tools.filter((x) => x && x.id !== 'unknown') : [];
  const toolMs = tools.reduce((m, x) => m + n0(x.ms), 0);
  const slow = tools.reduce((b, x) => (!b || n0(x.ms) > n0(b.ms) ? x : b), null);
  const fs = findingsOf(o.results);
  const basis = fs.map(findingBasis);
  const evidenced = basis.filter((b, i) => b.evidenced && (fs[i].support
    ? fs[i].support.status === 'supported' : fs[i].observation?.kind === 'capability'));
  const backing = evidenced.filter((b) => namesSource(b.source, o.text, t.cites)).length;
  const ver = verificationOf(o.results);
  ver.unchecked = Math.max(ver.unchecked, fs.length - ver.program - ver.model);
  if (o.visionVerification?.status === 'verified') ver.program += n0(o.visionVerification.passed);
  if (o.visionVerification?.status === 'unchecked') ver.unchecked++;
  const first = optMs(t.firstUsefulMs);
  const marks = t.marks || {};
  const delegations = new Map();
  let detachedJob = false;
  (Array.isArray(o.results) ? o.results : []).forEach((r) => {
    const job = r?.details?.job;
    if (job?.created || job?.resumed) detachedJob = true;
    const d = r?.delegated || r?.meta?.delegated;
    if (!Array.isArray(d)) return;
    const group = r.details?.delegationRun || r.details?.resume?.key || r.id;
    d.forEach((x) => { if (x?.id) delegations.set(group + ':' + x.id, x); });
  });
  const delegated = Array.from(delegations.values());
  const metEvidence = tr.goalLedger?.met?.filter(m => m.how?.trim()).length || 0;
  const visionEvidence = o.visionVerification?.status === 'verified' ? n0(o.visionVerification.passed) : 0;
  const observedMet = (tr.goalCheck === 'met' && metEvidence > 0) || visionEvidence > 0;
  const planMap = mapRequirement(o.plan) || t.mapRequirement;
  const requiresMap = planMap?.requested ?? (o.answerMode === 'map' || o.mapDrawn ? true : null);
  const map = mapOutcome(o, t.mapVisibility, requiresMap);
  const canConfirmGoal = requiresMap === true ? map === 'visible' && !planMap?.pending
    : requiresMap === false || o.answerMode !== 'mixed';
  let goalOutcome = 'unobserved';
  if ((requiresMap && map === 'not_visible') || tr.goalCheck === 'unmet' ||
      o.unmet?.some(item => item.kind === 'output' || ['failed', 'partial'].includes(item.state))) goalOutcome = 'unmet';
  else if (canConfirmGoal && o.completion === 'complete' &&
      !o.verificationPending && !o.unmet?.length && observedMet) goalOutcome = 'met';
  return {
    total_ms: wall,
    first_useful_ms: first, useful_shown: first !== null,
    open_to_input_ms: optMs(t.openMs), first_feature_ms: optMs(t.firstFeatureMs), feature_to_answer_ms: optMs(t.featureToAnswerMs),
    // Counts at attributed browser data fetch boundaries. Other page activity and server internals are outside this observation.
    observed_fetches: run.observedFetches ?? null, repeated_fetches: run.repeatedFetches ?? null,
    refetched_resources: run.refetchedResources ?? null,
    goal_outcome: goalOutcome, goal_evidence_count: metEvidence + visionEvidence, map_outcome: map,
    map_requested_at_acceptance: t.mapRequestedAtAcceptance ?? null, map_requested: requiresMap,
    model_calls: n0(run.modelCalls), provider_call_ids: run.providerCallIds || [], model_ms: n0(run.modelMs), tool_ms: toolMs,
    cost_micros: Math.round((Number(run.costUsd) || 0) * 1e6), cost_known: !n0(run.costUnknownCalls) && !n0(run.unpricedCalls),
    pending_delegation: detachedJob || t.pendingDelegation === true || delegated.some((x) => x.state === 'running'),
    delegated_cost_micros: Math.round((Number(run.delegatedCostUsd) || 0) * 1e6), delegated_tasks: n0(run.delegatedTasks),
    delegated_model_tasks: delegated.filter((x) => !x.resumed && n0(x.calls) > 0).length,
    completion: ['complete', 'partial', 'none', 'unobserved'].includes(o.completion) ? o.completion : 'none',
    stopped: String(o.stopped || '').slice(0, 40),
    ops_asked: n0(tr.calls), ops_executed: n0(tr.executed), ops_reused: n0(tr.reused), ops_rejected: n0(tr.rejected), ops_unknown_tool: n0(tr.unknownTool),
    claims_total: fs.length, claims_cited: basis.filter((b) => b.cited).length, claims_evidenced: evidenced.length, claims_backing: backing, claims_grounded: evidenced.length,
    verify_program: ver.program, verify_model: ver.model, verify_unchecked: ver.unchecked,
    critical_tool: slow ? String(slow.id).slice(0, 80) : '', critical_ms: slow ? n0(slow.ms) : 0,
    task_key: t.taskKey ? String(t.taskKey).slice(0, 120) : null,
    evidence_arrived_ms: optMs(marks.evidence_arrived), evidence_used_ms: optMs(marks.evidence_used),
  };
}

/* Each attempt contributes its observed cost. Input rows are in attempt order, oldest first. */
function taskCosts(rows) {
  const tasks = new Map();
  rows.forEach((row) => {
    const key = row.task_key || row.turn_key || Symbol();
    const task = tasks.get(key) || { cost: 0, declared: false, traced: true };
    task.cost += Number(row.cost_micros) || 0;
    task.declared ||= row.completion === 'complete';
    task.traced &&= row.cost_known === true;
    task.outcome = row.goal_outcome === 'met' && row.goal_evidence_count > 0 ? 'met'
      : row.goal_outcome === 'unmet' ? 'unmet' : 'unobserved';
    tasks.set(key, task);
  });
  return [...tasks.values()];
}

/* summarize(rows) → the figures a comparison needs, from rows shaped as buildTurnMetrics returns (or read back from the table).
   A ratio whose denominator is zero is null (not 0, not 1): «nothing to measure» is not a result. */
export function summarize(rows) {
  const r = (Array.isArray(rows) ? rows : []).filter(Boolean);
  const sum = (k) => r.reduce((m, x) => m + (Number(x[k]) || 0), 0);
  const ratio = (a, b) => (b > 0 ? a / b : null);
  const pct = (arr, p) => { const a = arr.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); if (!a.length) return null; return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
  const complete = r.filter((x) => x.completion === 'complete');
  const costKnown = r.filter((x) => x.cost_known);
  const totalCost = costKnown.reduce((m, x) => m + (Number(x.cost_micros) || 0), 0);
  const tasks = taskCosts(r);
  const spent = tasks.reduce((cost, task) => cost + task.cost, 0);
  const unobserved = tasks.filter((task) => task.outcome === 'unobserved');
  const perConfirmedObserved = ratio(spent, tasks.filter((task) => task.outcome === 'met').length);
  return {
    turns: r.length,
    total_ms: { p50: pct(r.map((x) => Number(x.total_ms)), 0.5), p90: pct(r.map((x) => Number(x.total_ms)), 0.9) },
    first_useful_ms: { p50: pct(r.map((x) => (x.first_useful_ms == null ? NaN : Number(x.first_useful_ms))), 0.5), p90: pct(r.map((x) => (x.first_useful_ms == null ? NaN : Number(x.first_useful_ms))), 0.9) },
    no_useful_rate: ratio(r.filter((x) => x.first_useful_ms == null).length, r.length),   /* the turns that showed nothing usable: counted here, never as a short wait above */
    completion_rate: ratio(complete.length, r.length),
    cost_per_success_micros: ratio(spent, tasks.filter((task) => task.declared).length),
    cost_per_confirmed_micros: tasks.every((task) => task.traced) ? perConfirmedObserved : null,
    cost_per_confirmed_observed_micros: perConfirmedObserved,
    unobserved_tasks: unobserved.length,
    unobserved_task_rate: ratio(unobserved.length, tasks.length),
    unobserved_observed_cost_micros: unobserved.reduce((cost, task) => cost + task.cost, 0),
    cost_traced_rate: ratio(r.filter((x) => x.cost_known).length, r.length),   /* the share of turns whose whole cost was reported */
    cost_per_turn_micros: ratio(totalCost, costKnown.length),
    capability_found_rate: ratio(sum('ops_asked') - sum('ops_unknown_tool'), sum('ops_asked')),
    duplicate_op_rate: ratio(sum('ops_reused'), sum('ops_asked')),
    grounded_claim_rate: ratio(sum('claims_grounded'), sum('claims_total')),
    cited_claim_rate: ratio(sum('claims_cited'), sum('claims_total')),
    evidenced_claim_rate: ratio(sum('claims_evidenced'), sum('claims_total')),
    backing_claim_rate: ratio(sum('claims_backing'), sum('claims_total')),
    program_verified_share: ratio(sum('verify_program'), sum('verify_program') + sum('verify_model')),
    model_wait_share: ratio(sum('model_ms'), sum('total_ms')),
    critical_tools: (() => { const m = new Map(); r.forEach((x) => { if (x.critical_tool) m.set(x.critical_tool, (m.get(x.critical_tool) || 0) + (Number(x.critical_ms) || 0)); }); return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([tool, ms]) => ({ tool, ms })); })(),
  };
}

import * as bus from './bus.js';
import { readRequestCost, requestCostClient } from './atlas-msg-tools.js';

/* ── the page's two halves, joined by an event on the app's bus (js/bus.js) ──────────────────────────────────────
   The Atlas console only ANNOUNCES a finished answer's row; this file's listener is what writes it. A control's handler therefore does not
   reach a database write (scripts/data-effects.mjs): recording is telemetry about the turn that ran, not an effect of a button. */
export const TURN_METRICS_EVENT = 'intmap-atlas-turn-metrics';   /* declared in js/bus.js */

/* installTurnMetricsSink(listen, db) — `listen(name, fn)` (the bus's `on`) and write each announced row through log_atlas_turn_metrics. `db` returns the signed-in
   Supabase client (null: a signed-out reader records nothing). A failed write is swallowed and NOT retried: nothing observed failed in the
   reader's turn (one-pass-or-a-reason §5), and the record is never the answer's problem. */
export function installTurnMetricsSink(listen, db) {
  if (typeof listen !== 'function') return null;
  const onRow = (e) => {
    const d = e && e.detail, key = String((d && d.turn) || '').trim(), sb = typeof db === 'function' ? db() : null;
    if (!key || !d.row || !sb || typeof sb.rpc !== 'function') return;
    if (d.row.acceptance_only) {
      try { void Promise.resolve(sb.rpc('note_atlas_map_request', {
        p_turn: key, p_request: d.row.task_key, p_map: d.row.map_requested_at_acceptance,
      })).catch(() => {}); } catch (_) { /* best-effort acceptance record */ }
      return;
    }
    try {
      Promise.resolve(sb.rpc('log_atlas_turn_metrics', { p_turn: key, p_row: d.row })).then(async (saved) => {
        if (saved?.error || saved?.data === false || typeof d.onRequestCost !== 'function') return;
        const data = await readRequestCost(d.row.task_key, sb);
        if (data) d.onRequestCost(data);
      }).catch(() => {});
    } catch (_) { /* never the answer's problem */ }
  };
  listen(TURN_METRICS_EVENT, onRow);
  return onRow;
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') installTurnMetricsSink(bus.on, requestCostClient);

/* -- one recorder per turn; the page's other parts reach the running one through markTurn / reportShown, never by holding it ---- */
let active = null;
let reportedOpen = false;
/* markTurn(name) - "the evidence arrived" / "the parent began using it": the milliseconds since the turn was sent are kept under `name` the first time only
   (a moment, not a counter). A caller with no turn running changes nothing. The row carries evidence_arrived and evidence_used. */
export function markTurn(name, turn) { try { if (active && active.turn === String(turn || '')) active.mark(name); } catch (_) { /* telemetry */ } }
/* The page reports an artifact once it has mounted it or handed off a file. */
export function reportShown(result, turn) { try { if (active && active.turn === String(turn || '')) active.shown(result); } catch (_) { /* telemetry */ } }

/* The kept results have already been mounted. A folded table is not displayed,
   while a mounted file card can be opened to reach its already-available bytes. */
export function reportComposed(reply, kept, panel, turn) {
  if (!turn || !reply?.isConnected) return;
  try {
    const { head, body } = reply.__atlRegions.el;
    const table = [head, body].some(region => Array.from(region.querySelectorAll('tr > td'))
      .some(cell => !cell.closest('details:not([open])')));
    const offered = new Set(kept.filter(r => r?.ok !== false && r?.meta?.file?.id &&
      r.meta.file.bytes > 0 && r.meta.file.verified !== false).map(r => String(r.meta.file.id)));
    const file = Array.from(body.querySelectorAll('button[data-atl-file]:enabled'))
      .some(button => offered.has(button.dataset.atlFile));
    reportShown({ table, file, panel }, turn);
  } catch (_) { /* telemetry never changes reply rendering */ }
}

/* the same request, asked again after an unfinished try, is ONE task: its key is the first try's. Held in memory (the question is compared, never stored). */
const lastTask = { q: '', key: '', done: true };

/* makeTurnRecorder({ now, emit, question, turnKey }) - one per turn. Measure from the moment the reader sent the request.
   `recordAnswer(out, turnKey, { cites, mapVisibility })`
   builds the row and announces it (`emit`, by default the bus event the sink above hears); `recordFailure(error, turnKey)` does the same for a turn that
   ended without an answer, so what it cost is counted against its task. Both return the row. */
export function makeTurnRecorder(opt) {
  const o = opt || {};
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const emit = typeof o.emit === 'function' ? o.emit
    : (detail) => { try { bus.emit(TURN_METRICS_EVENT, detail); } catch (_) { /* telemetry */ } };
  const t0 = o.startedAt ?? now();
  const marks = {};
  let openMs = null;
  if (!reportedOpen) {
    const opening = globalThis.performance?.getEntriesByName?.('atlas.open_to_input', 'measure')[0];
    if (opening) { openMs = opening.duration; reportedOpen = true; }
  }
  let first = null, firstFeature = null, announced = false;
  let acceptedMap = null, currentMap = null;
  function featureTime(witness) {
    const someVisible = [...(witness?.unconfirmed || []), ...(witness?.bad || [])].some(r =>
      ['requested_features_unconfirmed', 'panel_covered', 'viewport'].includes(r.reason) && r.objects?.seen?.length);
    if (!witness || !(witness.seen > 0 || someVisible)) return null;
    const elapsed = Date.parse(witness.observedAt) - t0;
    return elapsed >= 0 && elapsed <= now() - t0 ? elapsed : null;
  }
  const q = String(o.question || '').trim();
  let taskKey = o.requestKey || (q && !lastTask.done && lastTask.q === q ? lastTask.key : String(o.turnKey || ''));
  if (q) { lastTask.q = q; lastTask.key = taskKey; lastTask.done = false; }
  const rec = {
    turn: String(o.turnKey || ''),
    observePlan(plan) {
      const observed = mapRequirement(plan);
      if (!observed || announced) return;
      if (acceptedMap === null) {
        acceptedMap = observed.requested;
        if (rec.turn) emit({ turn: rec.turn, row: {
          task_key: taskKey, map_requested_at_acceptance: acceptedMap, acceptance_only: true,
        } });
      }
      currentMap = observed;
    },
    continueRequest(key) {
      if (!key || announced) return;
      taskKey = key;
      if (q && active === rec) lastTask.key = key;
    },
    useful() { if (first === null) first = Math.max(0, now() - t0); },
    step() { /* a step starting is not a result */ },
    shown(r) {
      if (r?.table === true || r?.file === true || r?.panel === true) rec.useful();
      const ms = featureTime(r?.mapWitness);
      if (ms != null && (firstFeature == null || ms < firstFeature)) firstFeature = ms;
    },
    mark(name) { const k = String(name || '').slice(0, 40); if (k && marks[k] === undefined) marks[k] = Math.max(0, now() - t0); },
    row(out, extra) {
      const total = now() - t0;
      const answer = out || {};
      const witness = extra?.mapVisibility;
      const featureTimes = [firstFeature, featureTime(witness)].filter(ms => ms != null);
      const mapTime = featureTimes.length ? Math.min(...featureTimes) : null;
      const writtenTime = extra?.displayed !== false && answer.completion === 'complete' &&
        (answer.answerMode === 'text' || (!answer.answerMode && !mapOutcome(answer, witness, currentMap?.requested))) && String(answer.text || '').trim() ? total : null;
      const candidates = [first, mapTime, writtenTime].filter((ms) => ms !== null);
      return buildTurnMetrics(out, { totalMs: total, firstUsefulMs: candidates.length ? Math.min(...candidates) : null,
        openMs, firstFeatureMs: mapTime, featureToAnswerMs: mapTime != null && extra?.displayed === true && String(answer.text || '').trim() ? total - mapTime : null,
        taskKey, marks, cites: extra?.cites, mapVisibility: witness,
        mapRequirement: currentMap, mapRequestedAtAcceptance: acceptedMap });
    },
    recordAnswer(out, turnKey, extra) {
      const turn = String(turnKey || '').trim();
      const row = this.row(out, extra);
      try {
        const start = t0 - performance.timeOrigin;
        if (start >= 0 && !announced && row.first_feature_ms != null) {
          const feature = start + row.first_feature_ms;
          const detail = { turn, request: taskKey };
          performance.measure('atlas.send_to_first_feature', { start, end: feature, detail });
          if (row.feature_to_answer_ms != null) performance.measure('atlas.first_feature_to_answer', { start: feature, end: feature + row.feature_to_answer_ms, detail });
        }
      } catch (_) { /* User Timing support is optional. */ }
      if (q && active === rec) lastTask.done = row.completion === 'complete';
      if (active === rec) active = null;
      if (turn && !announced) { announced = true; emit({ turn, row, ...(extra?.onRequestCost ? { onRequestCost: extra.onRequestCost } : {}) }); }
      return out?.run?.stages?.length ? { ...row, effortStages: out.run.stages } : row;
    },
    recordFailure(error, turnKey, run) {
      if (announced) return null;
      const row = this.row({ run, completion: 'none', stopped: String((error && error.code) || 'error') }, null);
      if (active === rec) active = null;
      const turn = String(turnKey || '').trim();
      if (turn && !announced) { announced = true; emit({ turn, row }); }
      return run?.stages?.length ? { ...row, effortStages: run.stages } : row;
    },
  };
  active = rec;
  return rec;
}
