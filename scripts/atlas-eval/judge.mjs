/* ============================================================================
 *  IntMap · ATLAS EVALUATION — THE PART THAT JUDGES  (pure: no browser, no network, no clock)
 * ----------------------------------------------------------------------------
 *  #R742, #R747, #R760, #R775 and #R802 each put dozens of questions to the production Atlas BY HAND
 *  and each wrote 「⚠ 自動ハーネスはリポジトリに無い」. What they found — Japanese requests that reached
 *  no capability, 23 of 46 turns ending on 「作業の上限」, the same operation fired 7 and 17 times,
 *  「the Alps」 answered as a hamlet in Norway, a turn of 10 m 34 s — would come back with the next
 *  change and nobody would know, because the only instrument was a person.
 *
 *  scripts/atlas-eval.mjs drives the browser. THIS file decides what the driven turn MEANT, and it is
 *  separate so tests/atlas-eval-harness-checks.test.mjs can feed it R802's own measurements and
 *  prove it would have caught them (#R505: evaluate, do not read).
 *
 *  ⚠ NOTHING HERE IS A NEW DEFINITION. Each rule is handed in from the one place IntMap already keeps it:
 *      · 「was the turn cut short」   — js/atlas-agent.js `CUT_STOPS`   (the loop that sets `stopped`)
 *      · 「how long may a turn run」   — js/atlas-agent.js `LIMITS.turnBudgetMs`
 *      · 「is this the same call」     — js/atlas-turn-results.js `callKey` (the key the agent's own
 *                                       reuse ledger asks — .agents/rules/one-pass-or-a-reason.md §1)
 *    A second spelling of any of them here would be free to disagree with the product it measures.
 *
 *  ⚠ AND NOTHING HERE IS A CEILING ON ATLAS (CONSTITUTION.md §5, one-pass-or-a-reason.md §6). The
 *  number of operations a turn made is REPORTED, never judged. What is judged is 「the same operation a
 *  second time」 and what came before it — the rule's own measure — and the expectations a recorded
 *  round actually judged by.
 *
 *  ⚠ 「COULD NOT MEASURE」 IS NOT 「ZERO」 AND NOT 「FAILED」. A turn the harness could not run (no session,
 *  the daily allowance, the page never loaded Atlas) carries `measured:false` and a reason, and every
 *  aggregate below counts it apart. #R802 §0's lesson — a measuring artefact is not a product defect —
 *  is written into the data shape rather than left to whoever reads the numbers.
 * ==========================================================================*/

/** The one reason vocabulary for a turn that was not measured. The report prints these; nothing
 *  branches on their wording. */
export const UNMEASURED = Object.freeze({
  not_signed_in: 'not signed in — the turn cannot reach Atlas without a session (未ログインのため測れない)',
  gate_refused: 'the page refused the turn before Atlas ran (login gate or the daily allowance)',
  not_sendable: 'the recorded question text is incomplete, so it is not asked',
  harness_timeout: 'the harness stopped waiting (longer than Atlas\'s own turn and tool budgets together)',
  page_error: 'the page threw before the turn finished',
  no_observation: 'the page does not publish the Atlas records this harness reads',
  dry_run: 'dry run — no question is sent',
  deadline: 'the run\'s time ran out before this question (the job has a ceiling; the next night starts from the top)',
  not_reached: 'the harness stopped before this question (an earlier gate refusal applies to every later turn)',
});

import { gradeAnswer, languageOf } from './grade.mjs';
import { gradeMap, mapVocabulary, validateMapState } from './map-state.mjs';

const str = (v) => (v == null ? '' : String(v));
const re = (p) => new RegExp(p.pattern, p.flags == null ? 'i' : p.flags);

/** The result of one tool call as the model received it, as an object when it was one. */
function resultObj(c) {
  if (c && c.result && typeof c.result === 'object') return c.result;
  try { const o = JSON.parse(str(c && c.resultText)); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
}
function resultText(c) {
  if (c && typeof c.resultText === 'string') return c.resultText;
  try { return JSON.stringify(c && c.result); } catch (_) { return ''; }
}
/** The capability a tool call reached: `run_capability {id}` names it; a core tool is its own name. */
export function capOfCall(c) {
  const a = (c && c.args) || {};
  if (c && c.name === 'run_capability' && a.id) return str(a.id);
  return str(c && c.name);
}

/**
 * repeatsOf(calls, callKey) — every tool call that repeated an earlier call of the same turn, keyed
 * the way the agent keys it, with WHAT THE EARLIER ONE RETURNED: that is the cause the rule asks for.
 *     after 'failed'                → a retry after an observed failure (the rule's §5 case)
 *     after 'partial' / not_rendered → the observer said 「did not happen」 (the rule's §2-1 cause)
 *     after 'completed'             → the agent's reuse ledger did not answer it (§2-2 / §2-3)
 */
export function repeatsOf(calls, callKey) {
  const seen = new Map(), out = [];
  for (const c of Array.isArray(calls) ? calls : []) {
    const k = callKey(c && c.name, (c && c.args) || {});
    if (!k) continue;
    if (seen.has(k)) {
      const prev = seen.get(k);
      out.push({ key: k, capability: capOfCall(c), n: prev.n + 1, after: prev.status, afterCode: prev.code });
    }
    const r = resultObj(c) || {};
    const status = str(r.status) || (r.ok === false ? 'failed' : (r.ok === true ? 'completed' : ''));
    seen.set(k, { n: (seen.has(k) ? seen.get(k).n : 0) + 1, status, code: str(r.code || r.error) });
  }
  return out;
}

/* ── (atlas-delegation-eval) WHAT A DELEGATING TURN DID, READ FROM THE RESULT THE MODEL RECEIVED ─────────────
   research.delegate (js/atlas-cap-research.js) states its children on its result — `delegated[]`, each
   { id, state, code, detail, summary, findings, gaps, sources, costUsd, calls, ms }, and `delegatedCostUsd` — and
   js/atlas-toolsurface.js carries both to the model. Nothing here defines a state: the vocabulary is
   js/atlas-delegate.js RESULT_STATES (done / partial / failed / refused / unobservable / cancelled), counted as
   the result spells it. A call is a delegate call because its RESULT says so (it names the capability, or it
   carries `delegated`), never because of how the model spelled the call. */
const DELEGATE_CAP = 'research.delegate';
const isDelegateCall = (c) => {
  const r = resultObj(c);
  return capOfCall(c) === DELEGATE_CAP || !!(r && (r.capability === DELEGATE_CAP || Array.isArray(r.delegated)));
};
const finite = (v) => (v !== null && v !== '' && v !== undefined && Number.isFinite(+v) ? +v : null);

/**
 * delegationOf(calls, ops) — the delegation facts of one turn, or null when the turn did not delegate.
 *   calls  the tool calls as the model received them (null when the tap was not installed)
 *   ops    the page's operation list (names research.delegate even when the tap did not run)
 * Measured and not measured are kept apart (this file's header): a number the record does not carry is null,
 * never 0 — a child's `ms` the cassette did not record, a call the tap did not time.
 *   wall-clock: the children of one call run at the same time (js/atlas-delegate.js), so the call should take
 *   about as long as its slowest child, not the sum. `overlapped` says whether the call finished in less than
 *   its children one after another would have (callMs < sumChildMs) — a comparison of two measured numbers,
 *   no threshold; `slowestShareOfCall` is how much of the call the slowest child accounts for (1 = the call IS
 *   its slowest child). Both are null when no call was timed with two or more timed children.
 */
export function delegationOf(calls, ops) {
  const opN = (Array.isArray(ops) ? ops : []).filter((o) => str(o && o.capabilityId) === DELEGATE_CAP).length;
  if (!Array.isArray(calls)) return opN ? { observed: false, calls: opN } : null;
  const mine = calls.filter(isDelegateCall);
  if (!mine.length) return opN ? { observed: false, calls: opN } : null;
  const states = {}, refused = [], unobservable = [], wholeRefusals = [];
  let count = 0, cost = 0, costSeen = false, withFindings = 0;
  let callMs = 0, callMsSeen = false, sumChildMs = 0, maxChildMs = null, slowest = null, overlapped = null, share = null;
  let regrouped = false, trouble = false;
  const perCall = [];
  for (const c of mine) {
    const r = resultObj(c) || {};
    const kids = Array.isArray(r.delegated) ? r.delegated : [];
    /* the call's own refusal, before any worker ran (delegation_off, too_many_tasks, no_tasks): no children, a code */
    const whole = !kids.length && r.ok === false;
    if (whole) wholeRefusals.push({ code: str(r.code || r.error), maxChildren: finite(r.maxChildren), given: finite(r.given) });
    if (trouble) regrouped = true;   /* a later delegate call after one that had a refused child, or was refused whole */
    let callTrouble = whole;
    let kidMs = 0, kidMsN = 0, kidMax = null, kidSlow = null;
    for (const k of kids) {
      count++;
      const st = str(k && k.state) || 'unknown';
      states[st] = (states[st] || 0) + 1;
      if (st === 'refused') { refused.push({ id: str(k.id), code: str(k.code) }); callTrouble = true; }
      if (st === 'unobservable') { unobservable.push(str(k.id)); callTrouble = true; }
      if ((st === 'done' || st === 'partial') && ((Array.isArray(k.findings) && k.findings.length) || str(k.summary).trim())) withFindings++;
      const ms = finite(k && k.ms);
      if (ms != null) { kidMs += ms; kidMsN++; if (kidMax == null || ms > kidMax) { kidMax = ms; kidSlow = str(k.id); } }
    }
    if (callTrouble) trouble = true;
    const kc = finite(r.delegatedCostUsd);
    if (kc != null) { cost += kc; costSeen = true; }
    else if (kids.some((k) => finite(k && k.costUsd) != null)) { cost += kids.reduce((m, k) => m + (finite(k && k.costUsd) || 0), 0); costSeen = true; }
    const cm = finite(c && c.ms);
    if (cm != null) { callMs += cm; callMsSeen = true; }
    sumChildMs += kidMs;
    if (kidMax != null && (maxChildMs == null || kidMax > maxChildMs)) { maxChildMs = kidMax; slowest = kidSlow; }
    perCall.push({ ms: cm, sumChildMs: kidMsN ? kidMs : null, maxChildMs: kidMax, timedChildren: kidMsN });
  }
  /* the two wall-clock readings are about ONE call at a time (the children of two calls do not overlap each
     other); a turn reports them over its calls that were timed and had two or more timed children */
  const timed = perCall.filter((p) => p.ms != null && p.timedChildren >= 2);
  if (timed.length) {
    overlapped = timed.every((p) => p.ms < p.sumChildMs);
    const t = timed.reduce((m, p) => ({ ms: m.ms + p.ms, max: m.max + p.maxChildMs }), { ms: 0, max: 0 });
    share = t.ms > 0 ? t.max / t.ms : null;
  }
  return {
    observed: true, calls: mine.length, delegatedCount: count, states, withFindings,
    refused, unobservable, wholeRefusals,
    costUsd: costSeen ? cost : null,
    callMs: callMsSeen ? callMs : null,
    maxChildMs, slowestChild: slowest, sumChildMs: perCall.some((p) => p.sumChildMs != null) ? sumChildMs : null,
    overlapped, slowestShareOfCall: share,
    regrouped,
  };
}

/** The value at a dotted path (`atlas.pins.n`), or undefined. */
export function at(obj, path) {
  let v = obj;
  for (const k of String(path).split('.')) { if (v == null || typeof v !== 'object') return undefined; v = v[k]; }
  return v;
}

/**
 * judgeTurn(q, obs, ctx) — one question, one turn, judged.
 *   q    a row of scripts/atlas-eval/questions.json
 *   obs  what the harness observed (see scripts/atlas-eval.mjs `observeTurn`):
 *        { measured, unmeasured, ms, stopped, operations:[{capabilityId,args,status,code,ms}],
 *          calls:[{name,args,resultText,ms}] | null, steps:[{step,calls:[name]}], reply, snapshot }
 *        `calls` is null when the tool-surface tap could not be installed — the checks that need it
 *        then say 「not observed」 instead of passing.
 *   ctx  { cutStops, turnBudgetMs, callKey } — handed in from js/atlas-agent.js / js/atlas-turn-results.js
 *        (+ eraReference, optional — scripts/atlas-eval/map-state.mjs eraReference, for an `era` criterion)
 */
export function judgeTurn(q, obs, ctx) {
  /* (atlas-quality-lab) what the report breaks the results down by: the kind of question (an answer-key
     category, or `record` for a question a manual round recorded), and the capabilities it is about —
     the key's own list, or the capability the recorded round required it to reach */
  const base = { id: q.id, lang: q.lang, text: q.text, knownOpen: q.knownOpen || null,
    category: q.category || 'record', capabilities: (q.capabilities || (q.expect && q.expect.reach) || []).slice() };
  if (!q.sendable) return { ...base, measured: false, unmeasured: 'not_sendable', failures: [], metrics: null };
  if (!obs || obs.measured === false) {
    return { ...base, measured: false, unmeasured: (obs && obs.unmeasured) || 'no_observation', detail: (obs && obs.detail) || '', failures: [], metrics: null };
  }
  const ops = Array.isArray(obs.operations) ? obs.operations : [];
  const calls = Array.isArray(obs.calls) ? obs.calls : null;
  const stopped = str(obs.stopped);
  const reply = str(obs.reply);
  const exp = q.expect || {};
  const failures = [];
  const fail = (kind, detail) => failures.push({ kind, detail });

  /* ── the metrics every turn gets, whatever its expectations ───────────────────────────────── */
  const byCap = {};
  for (const o of ops) { const k = str(o.capabilityId); byCap[k] = (byCap[k] || 0) + 1; }
  const maxSame = Object.entries(byCap).sort((a, b) => b[1] - a[1])[0] || null;
  const repeats = calls ? repeatsOf(calls, ctx.callKey) : null;
  const issued = {};   /* what the MODEL asked for, including calls the agent answered from its reuse ledger */
  for (const s of Array.isArray(obs.steps) ? obs.steps : []) for (const n of (s && s.calls) || []) issued[n] = (issued[n] || 0) + 1;
  const executed = {};
  for (const c of calls || []) executed[c.name] = (executed[c.name] || 0) + 1;
  const reused = calls ? Object.keys(issued).reduce((s, n) => s + Math.max(0, issued[n] - (executed[n] || 0)), 0) : null;
  /* (#R802 §3) a result that says it rendered AND says it did not — the observer contradicting itself,
     which is what Atlas retried against seven times */
  const contradictions = (calls || []).filter((c) => { const r = resultObj(c); return r && r.rendered === true && str(r.code) === 'not_rendered'; }).length;
  /* (#R802 §5) a named place answered about the map centre */
  const centre = (calls || []).filter((c) => {
    const a = (c && c.args) || {}; const inner = (a.args && typeof a.args === 'object') ? a.args : a;
    return str(inner.place).trim() && /map cent(?:er|re)|地図の中心/i.test(resultText(c));
  }).length;

  const metrics = {
    ms: (obs.ms != null && Number.isFinite(+obs.ms)) ? +obs.ms : null,   /* a replay carries no whole-turn clock: null, not 0 */
    operations: ops.length,
    zeroOps: ops.length === 0,
    stopped,
    cut: ctx.cutStops[stopped] === 1,
    noReply: !reply.trim(),
    overBudget: obs.ms != null && Number.isFinite(+obs.ms) && ctx.turnBudgetMs > 0 && +obs.ms > ctx.turnBudgetMs,
    findCapability: calls ? calls.filter((c) => c.name === 'find_capability').length : null,
    secondOfSameOp: repeats ? repeats.length : null,
    repeats,
    reusedByAgent: reused,
    maxSameCapability: maxSame ? { capability: maxSame[0], n: maxSame[1] } : null,
    observerContradictions: calls ? contradictions : null,
    answeredAboutCentre: calls ? centre : null,
    /* (atlas-delegation-eval) null when the turn did not delegate — a turn that did not is reported exactly as before */
    delegation: delegationOf(calls, ops),
  };

  /* ── the expectations the recorded round judged by ────────────────────────────────────────── */
  let reached = null;
  if (Array.isArray(exp.reach) && exp.reach.length) {
    reached = ops.some((o) => exp.reach.indexOf(str(o.capabilityId)) >= 0);
    if (!reached) fail('reach', 'none of ' + exp.reach.join(' / ') + ' was reached (operations: ' + (Object.keys(byCap).join(', ') || 'none') + ')');
  }
  metrics.reached = reached;
  if (exp.minOperations != null && ops.length < exp.minOperations) fail('operations', ops.length + ' operation(s); at least ' + exp.minOperations + ' expected');
  if (exp.requireReply && metrics.noReply) fail('reply', 'the turn wrote no answer text');
  for (const p of exp.replyMustNotMatch || []) if (re(p).test(reply)) fail('reply', 'the reply matches /' + p.pattern + '/ — ' + p.why);
  for (const p of exp.replyMustMatch || []) if (!re(p).test(reply)) fail('reply', 'the reply does not match /' + p.pattern + '/ — ' + p.why);
  for (const cap of exp.notAllFailed || []) {
    const mine = ops.filter((o) => str(o.capabilityId) === cap);
    if (mine.length && mine.every((o) => str(o.status) === 'failed')) fail('capability', cap + ' was called ' + mine.length + ' time(s) and failed every time');
  }
  for (const p of exp.codeMustNotOccur || []) {
    const hit = ops.filter((o) => (!p.capability || str(o.capabilityId) === p.capability) && str(o.code) === p.code);
    if (hit.length) fail('code', (p.capability || 'an operation') + ' returned ' + p.code + ' ×' + hit.length + ' — ' + p.why);
  }
  for (const p of exp.resultMustNotMatch || []) {
    if (!calls) { fail('unobserved', 'resultMustNotMatch /' + p.pattern + '/ needs the tool-call tap, which was not installed'); continue; }
    const hit = calls.filter((c) => (!p.capability || capOfCall(c) === p.capability) && re(p).test(resultText(c)));
    if (hit.length) fail('result', (p.capability || 'a tool') + ' returned /' + p.pattern + '/ ×' + hit.length + ' — ' + p.why);
  }
  for (const m of exp.map || []) {
    const v = at(obj(obs.snapshot), m.path);
    const n = (v == null || v === false) ? 0 : (typeof v === 'object' ? +(v.n || 0) : +v);
    if (!(n >= m.min)) fail('map', m.path + ' = ' + (v === undefined ? '(absent)' : JSON.stringify(v)) + ' on the final map; ≥ ' + m.min + ' expected — ' + m.why);
  }
  /* the generic observations that ARE defects wherever they occur (R802 §3 / §5) */
  if (stopped === 'error') fail('error', 'the turn threw: ' + reply.slice(0, 200));
  /* ── (atlas-quality-lab) IS THE ANSWER RIGHT — the half no rule above asks ─────────────────────
     `answer` is a verified value from scripts/atlas-eval/answer-key.json; grade.mjs reads what the
     reply states and says correct / incorrect / absent. `language` is the reader's language, by
     script. `rubric` is the independent grader's verdict, when the run asked for one. */
  metrics.grade = null;
  if (q.answer) {
    const g = gradeAnswer(q.answer, reply);
    metrics.grade = g;
    if (g.verdict === 'incorrect' || g.verdict === 'absent') fail('answer', g.verdict === 'absent'
      ? (q.answer.kind === 'declines' ? 'the reply never says it has no shape for it' : 'the reply states no ' + (q.answer.kind === 'name' ? 'accepted name' : q.answer.kind === 'date' ? 'date' : 'value in ' + (q.answer.unit || 'the asked unit'))) + ' — expected ' + g.expected
      : 'the reply states ' + g.stated.slice(0, 4).join(', ') + ' — expected ' + g.expected);
  }
  const replyLang = languageOf(reply);
  metrics.replyLang = replyLang || null;
  if (reply.trim() && replyLang && q.lang && replyLang !== q.lang) fail('language', 'asked in ' + q.lang + ', answered in ' + replyLang);
  metrics.rubric = null;
  if (obs.rubric) {
    metrics.rubric = obs.rubric;
    if (obs.rubric.measured && obs.rubric.verdict === 'fail') fail('rubric', 'the independent grader (' + (obs.rubric.model || 'model') + ') failed it — ' + Object.entries(obs.rubric.scores || {}).map(([k, v]) => k + ' ' + v).join(', ') + (obs.rubric.evidence ? ' — «' + obs.rubric.evidence + '»' : ''));
  }
  /* (atlas-eval-map-state) IS THE MAP RIGHT — a SEPARATE AXIS. The final map against the question's
     `mapState` (scripts/atlas-eval/map-state.mjs). It adds no failure: the words and the map are graded
     apart and reported apart, and a criterion the snapshot could not show is `unobserved`, never a miss. */
  metrics.map = q.mapState ? gradeMap(q.mapState, obs.snapshot, { eraReference: ctx.eraReference, observeEra: ctx.observeEra, before: obs.before }) : null;
  if (obs.answerSurface) {
    const { switches = [], links = [], unfinished = [], canContinue = false, opacityControls = 0 } = obs.answerSurface;
    const keys = switches.map(sw => sw.key).filter(Boolean);
    const duplicates = [...new Set(keys.filter((key, i) => keys.indexOf(key) < i))];
    metrics.answerSurface = { switches, links, unfinished, canContinue, opacityControls, duplicates };
    for (const key of duplicates) fail('answer-surface', 'more than one visible switch for ' + (switches.find(sw => sw.key === key)?.title || key));
  }
  /* (atlas-completion-verdict) the EARLIER turns of a conversation question (`q.earlier`): each one's own map, graded on the same
     separate axis — so a restyle that is unobserved because the line was never drawn says which turn did not draw it */
  metrics.earlier = Array.isArray(q.earlier) && q.earlier.length ? q.earlier.map((e, i) => {
    const o = Array.isArray(obs.earlier) ? obs.earlier[i] : null;
    const seen = !!(o && o.measured !== false);
    return { text: e.text, measured: seen, stopped: seen ? str(o.stopped) : null, map: e.mapState ? (seen ? gradeMap(e.mapState, o.snapshot, { eraReference: ctx.eraReference, observeEra: ctx.observeEra }) : { verdict: 'unobserved', criteria: [], match: 0, mismatch: 0, unobserved: 1 }) : null };
  }) : null;
  if (contradictions) fail('observer', contradictions + ' result(s) said rendered:true and code:not_rendered at once (R802 §3)');
  if (centre) fail('resolution', centre + ' call(s) named a place and were answered about the map centre (R802 §5)');

  return { ...base, measured: true, failures, metrics };
}
function obj(v) { return v && typeof v === 'object' ? v : {}; }

/** nameAgrees(asked, got) — does the top name agree with the asked one? Either contains the other,
 *  after the article and punctuation are removed. (Pacific ⊂ Pacifica passes — that is why the probe
 *  also carries the recorded wrong answer.) */
export function nameAgrees(asked, got) {
  const k = (s) => str(s).toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '');
  const a = k(asked), g = k(got);
  return !!a && !!g && (g.indexOf(a) >= 0 || a.indexOf(g) >= 0);
}

/**
 * judgeProbe(row, obs) — one R802 §6 place probe.
 *   obs { measured, unmeasured, top:{name,country,admin,kind,source}, error }
 */
export function judgeProbe(row, obs) {
  const base = { asked: row.asked, knownOpen: row.knownOpen || null };
  if (!obs || obs.measured === false) return { ...base, measured: false, unmeasured: (obs && obs.unmeasured) || 'no_observation', detail: (obs && obs.detail) || '', failures: [] };
  const failures = [];
  const top = obs.top || null;
  if (!top) {
    /* 「provider_unavailable」 is the geocoder saying no source answered — not 「no such place」 */
    if (obs.error) return { ...base, measured: false, unmeasured: 'page_error', detail: 'geocoder: ' + obs.error, failures: [] };
    /* R802's repair is 「say it is not there rather than return the wrong KIND of place」, so an empty
       answer is a failure only where R802 recorded that the name DOES resolve */
    if (row.mustResolve) failures.push({ kind: 'resolution', detail: 'nothing was returned for 「' + row.asked + '」, which R802 recorded as resolving' });
  } else {
    if (row.agree && !nameAgrees(row.asked, top.name)) failures.push({ kind: 'resolution', detail: '「' + row.asked + '」 resolved to 「' + top.name + '」, a name that does not agree with it' });
    for (const m of row.mustNot || []) {
      if (re(m).test(str(top[m.field]))) failures.push({ kind: 'resolution', detail: '「' + row.asked + '」 resolved to the recorded wrong answer again — ' + m.recorded });
    }
  }
  return { ...base, measured: true, top, failures };
}

function quantile(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i];
}

/** metricsOf(turns, probes) — the aggregate the report leads with. Unmeasured turns are counted
 *  APART, never folded into zero. */
export function metricsOf(turns, probes) {
  const m = turns.filter((t) => t.measured);
  const un = {};
  for (const t of turns) if (!t.measured) un[t.unmeasured] = (un[t.unmeasured] || 0) + 1;
  const withReach = m.filter((t) => t.metrics.reached !== null);
  const ms = m.map((t) => t.metrics.ms).filter((v) => v != null).sort((a, b) => a - b);
  const cutBy = {};
  for (const t of m) if (t.metrics.cut) cutBy[t.metrics.stopped] = (cutBy[t.metrics.stopped] || 0) + 1;
  const pm = (probes || []).filter((p) => p.measured);
  const counted = (t) => !t.knownOpen;
  return {
    questions: turns.length,
    measured: m.length,
    unmeasured: un,
    reach: { reached: withReach.filter((t) => t.metrics.reached).length, of: withReach.length },
    zeroOpTurns: m.filter((t) => t.metrics.zeroOps).map((t) => t.id),
    cutTurns: { n: m.filter((t) => t.metrics.cut).length, by: cutBy },
    noReplyTurns: m.filter((t) => t.metrics.noReply).map((t) => t.id),
    secondOfSameOp: {
      total: m.reduce((s, t) => s + (t.metrics.secondOfSameOp || 0), 0),
      turns: m.filter((t) => t.metrics.secondOfSameOp).map((t) => t.id),
      unobserved: m.filter((t) => t.metrics.secondOfSameOp === null).map((t) => t.id),
    },
    durationMs: { n: ms.length, p50: quantile(ms, 0.5), p90: quantile(ms, 0.9), max: ms.length ? ms[ms.length - 1] : null },
    overBudgetTurns: m.filter((t) => t.metrics.overBudget).map((t) => t.id),
    misresolution: {
      probes: pm.filter((p) => p.failures.length).map((p) => p.asked),
      probesMeasured: pm.length,
      answeredAboutCentre: m.reduce((s, t) => s + (t.metrics.answeredAboutCentre || 0), 0),
    },
    expectationFailures: {
      alarming: m.filter((t) => counted(t) && t.failures.some((f) => !GRADED[f.kind])).length + pm.filter((p) => counted(p) && p.failures.length).length,
      knownOpen: m.filter((t) => !counted(t) && t.failures.length).length + pm.filter((p) => !counted(p) && p.failures.length).length,
    },
    answers: answersOf(m),
    map: mapAxisOf(m),
    delegation: delegationAxisOf(m),
  };
}

/** (atlas-delegation-eval) delegationAxisOf(measuredTurns) — the delegation facts over the turns that delegated.
 *  A turn whose delegation was not observed (no tap) is counted apart (`unobserved`), never as zero children. */
export function delegationAxisOf(m) {
  const d = m.filter((t) => t.metrics && t.metrics.delegation);
  const seen = d.filter((t) => t.metrics.delegation.observed);
  const states = {};
  for (const t of seen) for (const [k, n] of Object.entries(t.metrics.delegation.states)) states[k] = (states[k] || 0) + n;
  const costs = seen.map((t) => t.metrics.delegation.costUsd).filter((v) => v != null);
  const mx = seen.map((t) => t.metrics.delegation.maxChildMs).filter((v) => v != null);
  const timed = seen.filter((t) => t.metrics.delegation.overlapped !== null);
  return {
    turns: d.length, unobserved: d.filter((t) => !t.metrics.delegation.observed).map((t) => t.id),
    calls: seen.reduce((s, t) => s + t.metrics.delegation.calls, 0),
    children: seen.reduce((s, t) => s + t.metrics.delegation.delegatedCount, 0),
    states,
    costUsd: costs.length ? costs.reduce((s, v) => s + v, 0) : null,
    maxChildMs: mx.length ? Math.max(...mx) : null,
    refusedTurns: seen.filter((t) => t.metrics.delegation.refused.length || t.metrics.delegation.wholeRefusals.length).map((t) => t.id),
    unobservableTurns: seen.filter((t) => t.metrics.delegation.unobservable.length).map((t) => t.id),
    regroupedTurns: seen.filter((t) => t.metrics.delegation.regrouped).map((t) => t.id),
    overlapped: { overlapped: timed.filter((t) => t.metrics.delegation.overlapped).length, of: timed.length },
  };
}

/** (atlas-eval-map-state) mapAxisOf(measuredTurns) — the map axis over the turns whose question states a map:
 *  match / mismatch / unobserved, overall and by category, language and capability. The rate is over the
 *  OBSERVED turns (match + mismatch); unobserved is counted apart, never as 0. */
export function mapAxisOf(m) {
  const g = m.filter((t) => t.metrics && t.metrics.map);
  const by = (keyOf) => {
    const out = {};
    for (const t of g) for (const k of [].concat(keyOf(t))) {
      if (!k) continue;
      const o = out[k] || (out[k] = { n: 0, match: 0, mismatch: 0, unobserved: 0 });
      o.n++; o[t.metrics.map.verdict]++;
    }
    return out;
  };
  return {
    graded: g.length,
    match: g.filter((t) => t.metrics.map.verdict === 'match').length,
    mismatch: g.filter((t) => t.metrics.map.verdict === 'mismatch').length,
    unobserved: g.filter((t) => t.metrics.map.verdict === 'unobserved').length,
    byCategory: by((t) => t.category), byLang: by((t) => t.lang),
    byCapability: by((t) => (t.capabilities && t.capabilities.length ? t.capabilities : ['(none named)'])),
  };
}

/* (atlas-quality-lab) The failures that grade the ANSWER rather than restate a recorded defect. A
   question from the answer key that Atlas has never answered right is a quality gap, not a defect
   that came back: it reddens the night only when it got worse than its reference (`advance`), the
   way every other measured fact does. `language` is not here — a reply in another language than the
   question's is a defect wherever it happens. */
export const GRADED = Object.freeze({ answer: 1, rubric: 1 });

function tally(rows, keyOf) {
  const out = {};
  for (const t of rows) {
    for (const k of [].concat(keyOf(t))) {
      if (!k) continue;
      const o = out[k] || (out[k] = { n: 0, correct: 0, incorrect: 0, absent: 0, unresolved: 0, rubricPass: 0, rubricGraded: 0 });
      if (t.metrics.grade.verdict !== 'unresolved') o.n++;
      o[t.metrics.grade.verdict]++;
      if (t.metrics.rubric && t.metrics.rubric.measured) { o.rubricGraded++; if (t.metrics.rubric.verdict === 'pass') o.rubricPass++; }
    }
  }
  return out;
}

/** answersOf(measuredTurns) — accuracy over the turns that had a verified answer, overall and broken
 *  down by category, by language and by capability (a turn about two capabilities counts for both). */
export function answersOf(m) {
  const g = m.filter((t) => t.metrics && t.metrics.grade);
  const r = m.filter((t) => t.metrics && t.metrics.rubric && t.metrics.rubric.measured);
  return {
    graded: g.filter((t) => t.metrics.grade.verdict !== 'unresolved').length,
    unresolved: g.filter((t) => t.metrics.grade.verdict === 'unresolved').length,
    correct: g.filter((t) => t.metrics.grade.verdict === 'correct').length,
    incorrect: g.filter((t) => t.metrics.grade.verdict === 'incorrect').length,
    absent: g.filter((t) => t.metrics.grade.verdict === 'absent').length,
    rubric: { graded: r.length, pass: r.filter((t) => t.metrics.rubric.verdict === 'pass').length,
      unmeasured: m.filter((t) => t.metrics && t.metrics.rubric && !t.metrics.rubric.measured).length },
    wrongLanguage: m.filter((t) => t.failures.some((f) => f.kind === 'language')).map((t) => t.id),
    byCategory: tally(g, (t) => t.category),
    byLang: tally(g, (t) => t.lang),
    byCapability: tally(g, (t) => (t.capabilities && t.capabilities.length ? t.capabilities : ['(none named)'])),
  };
}

/**
 * badnessOf(turns, probes) — every measured fact as a number where HIGHER IS WORSE, keyed
 * `<question id>:<fact>`. Unmeasured things produce no key, so they can neither regress nor recover.
 */
export function badnessOf(turns, probes) {
  const b = {};
  for (const t of turns) {
    if (!t.measured) continue;
    const x = t.metrics, id = t.id;
    if (x.reached !== null) b[id + ':unreached'] = x.reached ? 0 : 1;
    b[id + ':zeroOps'] = x.zeroOps ? 1 : 0;
    b[id + ':cut'] = x.cut ? 1 : 0;
    b[id + ':noReply'] = x.noReply ? 1 : 0;
    b[id + ':overBudget'] = x.overBudget ? 1 : 0;
    if (x.secondOfSameOp !== null) b[id + ':secondOfSameOp'] = x.secondOfSameOp;
    b[id + ':expectationFailures'] = t.failures.filter((f) => !GRADED[f.kind]).length;
    if (x.grade && x.grade.verdict !== 'unresolved') b[id + ':answer'] = x.grade.verdict === 'correct' ? 0 : 1;
    if (x.rubric && x.rubric.measured) b[id + ':rubric'] = x.rubric.verdict === 'pass' ? 0 : 1;
    /* the map axis: only an observed verdict is a fact that can regress (unobserved produces no key) */
    if (x.map && x.map.verdict !== 'unobserved') b[id + ':map'] = x.map.verdict === 'match' ? 0 : 1;
    /* (atlas-delegation-eval) children that came back with nothing — only an observed delegating turn has the key */
    if (x.delegation && x.delegation.observed) b[id + ':delegationUnfinished'] = x.delegation.delegatedCount - ((x.delegation.states.done || 0) + (x.delegation.states.partial || 0));
  }
  for (const p of probes || []) if (p.measured) b['probe:' + p.asked + ':wrong'] = p.failures.length ? 1 : 0;
  return b;
}

/**
 * advance(prevReference, badness) — the regression rule.
 *
 * The reference is 「the last value that was not a regression」. A fact that got worse is a regression
 * and the reference does NOT move, so it stays a regression on every later night until it recovers
 * (comparing only with last night would call a persistent breakage fixed after one run — the one
 * issue would open and close on alternate nights). A fact that held or improved moves the reference.
 * A fact seen for the first time is adopted without judgement: there is nothing to compare it with.
 */
export function advance(prevReference, badness) {
  const ref = Object.assign({}, prevReference || {});
  const regressions = [], improvements = [];
  for (const k of Object.keys(badness).sort()) {
    const now = badness[k];
    if (!(k in ref)) { ref[k] = now; continue; }
    if (now > ref[k]) { regressions.push({ key: k, was: ref[k], now }); continue; }
    if (now < ref[k]) improvements.push({ key: k, was: ref[k], now });
    ref[k] = now;
  }
  return { reference: ref, regressions, improvements };
}

/**
 * verdictOf({dryRun, turns, probes, regressions}) — one word for the workflow and the issue.
 *   dry-run      nothing was sent by design
 *   unmeasured   questions were meant to be asked and not one was measured (red: a dormant
 *                evaluation must not be green)
 *   regressed    a fact got worse, or a recorded defect is back (an expectation outside knownOpen failed)
 *   ok
 */
export function verdictOf({ dryRun, turns, probes, regressions }) {
  if (dryRun) return 'dry-run';
  const sent = turns.filter((t) => t.unmeasured !== 'not_sendable');
  if (sent.length && !sent.some((t) => t.measured)) return 'unmeasured';
  const back = turns.some((t) => t.measured && !t.knownOpen && t.failures.some((f) => !GRADED[f.kind]))
    || (probes || []).some((p) => p.measured && !p.knownOpen && p.failures.length);
  if ((regressions && regressions.length) || back) return 'regressed';
  if (sent.some((t) => !t.measured)) return 'incomplete';
  return 'ok';
}

/** validateQuestionSet(set, capabilityExists) — the problem set's own schema. Returns a list of
 *  problems; empty means well formed. A capability named by an expectation that does not exist in
 *  the registry would never be reached and never fail — the check reports it instead. A `mapState`
 *  is checked against `mapVocab` (map-state.mjs mapVocabulary, discovered when not given). */
export function validateQuestionSet(set, capabilityExists, mapVocab) {
  const bad = [];
  const ids = new Set();
  const KNOWN = new Set(['reach', 'minOperations', 'requireReply', 'replyMustNotMatch', 'replyMustMatch', 'notAllFailed', 'codeMustNotOccur', 'resultMustNotMatch', 'map']);
  for (const q of (set && set.questions) || []) {
    if (!q.id || ids.has(q.id)) bad.push('duplicate or missing id: ' + q.id); ids.add(q.id);
    if (q.lang !== 'en' && q.lang !== 'jp') bad.push(q.id + ': lang must be en or jp (the codes the product uses)');
    if (!str(q.text).trim()) bad.push(q.id + ': no text');
    if (!q.source || !q.source.round || !q.source.where) bad.push(q.id + ': no source — a question must come from a record');
    if (q.sendable === false && !str(q.whyNotSendable).trim()) bad.push(q.id + ': not sendable without a reason');
    if (!q.expect || typeof q.expect !== 'object') bad.push(q.id + ': no expect object');
    if (!q.unset || typeof q.unset !== 'object') bad.push(q.id + ': no unset object (write {} when every criterion is set)');
    for (const k of Object.keys(q.expect || {})) if (!KNOWN.has(k)) bad.push(q.id + ': unknown expectation «' + k + '» — judge.mjs would ignore it');
    for (const [k, why] of Object.entries(q.unset || {})) if (!str(why).trim()) bad.push(q.id + ': unset «' + k + '» carries no reason');
    const caps = [...(q.expect && q.expect.reach) || [], ...(q.expect && q.expect.notAllFailed) || [],
      ...((q.expect && q.expect.codeMustNotOccur) || []).map((p) => p.capability),
      ...((q.expect && q.expect.resultMustNotMatch) || []).map((p) => p.capability)].filter(Boolean);
    for (const c of caps) if (capabilityExists && !capabilityExists(c)) bad.push(q.id + ': names capability «' + c + '», which the registry does not have');
    if (q.mapState != null) bad.push(...validateMapState(q.mapState, mapVocab || mapVocabulary(), q.id));
    /* (atlas-completion-verdict) a conversation: the turns asked first, on the same page, in order — each its own text and why */
    if (q.earlier != null) {
      if (!Array.isArray(q.earlier) || !q.earlier.length) bad.push(q.id + ': earlier is a non-empty list of { text, why, mapState? } (the turns asked before this one)');
      for (const [i, e] of (Array.isArray(q.earlier) ? q.earlier : []).entries()) {
        if (!str(e && e.text).trim()) bad.push(q.id + ': earlier[' + i + '] has no text');
        if (!str(e && e.why).trim()) bad.push(q.id + ': earlier[' + i + '] carries no «why» — what this turn sets up');
        if (e && e.mapState != null) bad.push(...validateMapState(e.mapState, mapVocab || mapVocabulary(), q.id + ' earlier[' + i + ']'));
      }
    }
    if (q.mapState && q.mapState.restyle && !(Array.isArray(q.earlier) && q.earlier.length)) bad.push(q.id + ': mapState.restyle grades a change against the map an earlier turn left — the question names no earlier turn');
    for (const p of [...(q.expect && q.expect.replyMustNotMatch) || [], ...(q.expect && q.expect.replyMustMatch) || [], ...(q.expect && q.expect.resultMustNotMatch) || [], ...(q.expect && q.expect.codeMustNotOccur) || [], ...(q.expect && q.expect.map) || []]) {
      if (!str(p.why).trim()) bad.push(q.id + ': an expectation without «why» — every criterion must say which record it came from');
      if (p.pattern != null) { try { re(p); } catch (e) { bad.push(q.id + ': bad pattern ' + p.pattern); } }
    }
  }
  for (const r of (set && set.placeProbes && set.placeProbes.rows) || []) {
    for (const m of r.mustNot || []) { if (!m.recorded) bad.push('probe ' + r.asked + ': mustNot without the recorded answer'); try { re(m); } catch (e) { bad.push('probe ' + r.asked + ': bad pattern'); } }
  }
  return bad;
}

const secs = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + ' s');

/** renderMarkdown(report) — the human half of the report (the artifact and the issue body). */
export function renderMarkdown(r) {
  const L = [];
  const M = r.metrics;
  L.push('# Atlas evaluation — ' + r.verdict);
  L.push('');
  L.push('* target: ' + r.url + (r.build ? ' (build ' + r.build + ')' : ''));
  L.push('* when: ' + r.when + (r.runUrl ? ' · run: ' + r.runUrl : ''));
  L.push('* problem sets: `scripts/atlas-eval/questions.json` (recorded) and `scripts/atlas-eval/answer-key.json` (verified answers) — ' + M.questions + ' question(s), ' + M.measured + ' measured');
  if (r.dryRun) L.push('* ⚠ DRY RUN — no question was sent. Every turn below is 「not measured」, which is not 「0 operations」 and not 「failed」.');
  if (r.session) L.push('* session: ' + r.session);
  L.push('');
  L.push('## Metrics');
  L.push('');
  L.push('| metric | value |');
  L.push('|---|---|');
  L.push('| reach rate (turns whose recorded capability was reached) | ' + (M.reach.of ? M.reach.reached + ' / ' + M.reach.of : '— (none measured)') + ' |');
  L.push('| turns with zero operations | ' + M.zeroOpTurns.length + (M.zeroOpTurns.length ? ' — ' + M.zeroOpTurns.join(', ') : '') + ' |');
  L.push('| turns cut short (`CUT_STOPS`) | ' + M.cutTurns.n + (M.cutTurns.n ? ' — ' + Object.entries(M.cutTurns.by).map(([k, v]) => k + ' ×' + v).join(', ') : '') + ' |');
  L.push('| turns with no answer text | ' + M.noReplyTurns.length + ' |');
  L.push('| the same operation a second time (`callKey`) | ' + M.secondOfSameOp.total + (M.secondOfSameOp.turns.length ? ' in ' + M.secondOfSameOp.turns.join(', ') : '') + (M.secondOfSameOp.unobserved.length ? ' · not observed in ' + M.secondOfSameOp.unobserved.length : '') + ' |');
  L.push('| duration p50 / p90 / max | ' + secs(M.durationMs.p50) + ' / ' + secs(M.durationMs.p90) + ' / ' + secs(M.durationMs.max) + ' |');
  L.push('| turns over Atlas\'s own turn budget | ' + M.overBudgetTurns.length + (M.overBudgetTurns.length ? ' — ' + M.overBudgetTurns.join(', ') : '') + ' |');
  L.push('| misresolved place probes | ' + M.misresolution.probes.length + ' / ' + M.misresolution.probesMeasured + (M.misresolution.probes.length ? ' — ' + M.misresolution.probes.join(', ') : '') + ' |');
  L.push('| named places answered about the map centre | ' + M.misresolution.answeredAboutCentre + ' |');
  L.push('| failed expectations (alarming / known open) | ' + M.expectationFailures.alarming + ' / ' + M.expectationFailures.knownOpen + ' |');
  if (r.completionRate?.observedTurns) {
    const c = r.completionRate;
    for (const [label, cases] of [['Completion claimed with missing deliverables', c.falseCompletion],
      ['Incomplete reported with all deliverables present', c.falseIncomplete]]) {
      if (Array.isArray(cases)) L.push('| ' + label + ' | ' + cases.length + (cases.length ? ' · ' + cases.join(', ') : '') + ' |');
    }
  }
  if (r.mapDelivery?.mapTasks) {
    const d = r.mapDelivery;
    L.push('| requested map visible on the first attempt | ' + d.firstVisible + ' / ' + d.firstObserved + ' observed · ' + d.firstUnobserved + ' unobserved |');
    L.push('| time to first useful display in map tasks, median | ' + secs(d.firstUsefulMedianMs) + ' · measured in ' + d.firstUsefulObserved + ' |');
    L.push('| active time to requested map, median | ' + secs(d.mapCompletedMedianMs) + ' · measured in ' + (d.mapCompletedObserved ?? 0) + ' |');
    L.push('| cost per correctly displayed map | ' + (d.costPerDeliveredMapMicros == null ? '—' : '$' + (d.costPerDeliveredMapMicros / 1e6).toFixed(4)) + ' · ' + d.pricedTasks + ' / ' + d.mapTasks + ' tasks priced |');
    L.push('| completed turns with an absent or mismatched map | ' + d.falseMapSuccesses.length + (d.falseMapSuccesses.length ? ' · ' + d.falseMapSuccesses.join(', ') : '') + ' |');
    L.push('| resources fetched again on a follow-up | ' + (d.refetchedResources ?? '—') + ' · ' + d.refetchAttemptsObserved + ' / ' + d.refetchAttempts + ' linked follow-ups measured |');
  }
  const A = M.answers;
  if (A && (A.graded || A.unresolved || A.rubric.graded || A.rubric.unmeasured)) {
    const pc = (o) => (o.n ? Math.round((100 * o.correct) / o.n) + '% (' + o.correct + '/' + o.n + ')' : '—');
    L.push('');
    L.push('## Answers — graded against the verified answer key');
    L.push('');
    L.push('* right: **' + A.correct + ' / ' + A.graded + '** · wrong: ' + A.incorrect + ' · no answer stated: ' + A.absent
      + (A.unresolved ? ' · interpretation unresolved: ' + A.unresolved : '')
      + ' · independent grader pass: ' + (A.rubric.graded ? A.rubric.pass + ' / ' + A.rubric.graded : '—') + (A.rubric.unmeasured ? ' (' + A.rubric.unmeasured + ' not graded)' : '')
      + (A.wrongLanguage.length ? ' · answered in another language: ' + A.wrongLanguage.join(', ') : ''));
    for (const [title, by] of [['kind of question', A.byCategory], ['language', A.byLang], ['capability', A.byCapability]]) {
      const rows = Object.entries(by || {}).sort((a, b) => (a[1].correct / a[1].n) - (b[1].correct / b[1].n));
      if (!rows.length) continue;
      L.push('');
      L.push('| by ' + title + ' (worst first) | right | wrong | not stated | grader pass |');
      L.push('|---|---|---|---|---|');
      for (const [k, o] of rows) L.push('| ' + k + ' | ' + pc(o) + ' | ' + o.incorrect + ' | ' + o.absent + ' | ' + (o.rubricGraded ? o.rubricPass + '/' + o.rubricGraded : '—') + ' |');
    }
  }
  const MA = M.map;
  if (MA && MA.graded) {
    const rate = (o) => (o.match + o.mismatch ? o.match / (o.match + o.mismatch) : 2);
    const pm = (o) => (o.match + o.mismatch ? Math.round((100 * o.match) / (o.match + o.mismatch)) + '% (' + o.match + '/' + (o.match + o.mismatch) + ')' : '—');
    L.push('');
    L.push('## Map — the final map against the state the question asks for');
    L.push('');
    L.push('A separate axis from the answer above (`scripts/atlas-eval/map-state.mjs`). `unobserved` = the snapshot did not carry the section a criterion reads — not a miss.');
    L.push('');
    L.push('* right: **' + MA.match + ' / ' + (MA.match + MA.mismatch) + '** observed · wrong: ' + MA.mismatch + ' · unobserved: ' + MA.unobserved + ' (of ' + MA.graded + ' turn(s) with an expected map)');
    for (const [title, by] of [['kind of question', MA.byCategory], ['language', MA.byLang], ['capability', MA.byCapability]]) {
      const rows = Object.entries(by || {}).sort((a, b) => rate(a[1]) - rate(b[1]));
      if (!rows.length) continue;
      L.push('');
      L.push('| map by ' + title + ' (worst first) | right | wrong | unobserved |');
      L.push('|---|---|---|---|');
      for (const [k, o] of rows) L.push('| ' + k + ' | ' + pm(o) + ' | ' + o.mismatch + ' | ' + o.unobserved + ' |');
    }
  }
  const DA = M.delegation;
  if (DA && DA.turns) {
    L.push('');
    L.push('## Delegation — what research.delegate did (children, state, cost, wall-clock)');
    L.push('');
    L.push('* turns that delegated: **' + DA.turns + '** (' + DA.calls + ' call(s), ' + DA.children + ' child task(s)) · states: ' + (Object.entries(DA.states).map(([k, n]) => k + ' ×' + n).join(', ') || '—')
      + ' · cost ' + (DA.costUsd == null ? '—' : '$' + DA.costUsd.toFixed(4)) + ' · slowest child ' + secs(DA.maxChildMs)
      + ' · call faster than its children in sequence: ' + (DA.overlapped.of ? DA.overlapped.overlapped + ' / ' + DA.overlapped.of : '— (not timed)'));
    if (DA.refusedTurns.length) L.push('* a child or the call was refused in: ' + DA.refusedTurns.join(', ') + (DA.regroupedTurns.length ? ' · regrouped after it in: ' + DA.regroupedTurns.join(', ') : ''));
    if (DA.unobservableTurns.length) L.push('* a child came back unobservable in: ' + DA.unobservableTurns.join(', '));
    if (DA.unobserved.length) L.push('* delegation not observed (no tool-call tap) in: ' + DA.unobserved.join(', '));
  }
  const un = Object.entries(M.unmeasured);
  if (un.length) {
    L.push('');
    L.push('### Not measured');
    L.push('');
    for (const [k, n] of un) L.push('* ' + n + ' × `' + k + '` — ' + (UNMEASURED[k] || k));
  }
  L.push('');
  L.push('## Against the previous report');
  L.push('');
  if (!r.previous) L.push('No previous report — every fact measured tonight becomes the reference.');
  else {
    L.push('Previous: ' + r.previous.when + (r.previous.runUrl ? ' (' + r.previous.runUrl + ')' : ''));
    L.push('');
    if (r.regressions.length) { L.push('### ' + r.regressions.length + ' regression(s)'); L.push(''); for (const x of r.regressions) L.push('* `' + x.key + '` ' + x.was + ' → **' + x.now + '**'); }
    else L.push('No regression.');
    if (r.improvements.length) { L.push(''); L.push('### Improved'); L.push(''); for (const x of r.improvements) L.push('* `' + x.key + '` ' + x.was + ' → ' + x.now); }
  }
  L.push('');
  L.push('## Turns');
  L.push('');
  for (const t of r.turns) {
    const head = '### `' + t.id + '` (' + t.lang + ')' + (t.knownOpen ? ' — known open' : '');
    L.push(head);
    L.push('');
    L.push('> ' + t.text);
    L.push('');
    if (!t.measured) { L.push('Not measured: ' + (UNMEASURED[t.unmeasured] || t.unmeasured) + (t.detail ? ' — ' + t.detail : '')); L.push(''); continue; }
    const x = t.metrics;
    L.push('* ' + secs(x.ms) + ' · ' + x.operations + ' operation(s) · stopped `' + (x.stopped || '?') + '`' + (x.cut ? ' (cut short)' : '')
      + (x.findCapability != null ? ' · find_capability ×' + x.findCapability : '')
      + (x.secondOfSameOp ? ' · same call again ×' + x.secondOfSameOp : '')
      + (x.reusedByAgent ? ' · answered from the reuse ledger ×' + x.reusedByAgent : ''));
    if (x.delegation && x.delegation.observed) {
      const d = x.delegation;
      L.push('* delegated ' + d.delegatedCount + ' task(s) in ' + d.calls + ' call(s): ' + (Object.entries(d.states).map(([k, n]) => k + ' ×' + n).join(', ') || 'none returned')
        + (d.costUsd != null ? ' · $' + d.costUsd.toFixed(4) : '') + (d.maxChildMs != null ? ' · slowest child ' + secs(d.maxChildMs) : '')
        + (d.overlapped === null ? '' : (d.overlapped ? ' · ran at the same time' : ' · ran one after another'))
        + (d.refused.length ? ' · refused: ' + d.refused.map((r) => r.id + '/' + r.code).join(', ') : '') + (d.regrouped ? ' · regrouped' : ''));
    }
    if (x.grade) L.push('* answer: ' + x.grade.verdict + ' — expected ' + x.grade.expected + (x.grade.stated.length ? '; stated ' + x.grade.stated.slice(0, 4).join(', ') : ''));
    if (x.map) L.push('* map: ' + x.map.verdict + ' — ' + x.map.criteria.map((c) => c.criterion + ' ' + c.verdict + (c.verdict === 'match' ? '' : ' (' + c.detail + ')')).join(' · '));
    if (x.rubric) L.push('* independent grader: ' + (x.rubric.measured ? x.rubric.verdict + ' (' + Object.entries(x.rubric.scores).map(([k, v]) => k + ' ' + v).join(', ') + (x.rubric.model ? ' · ' + x.rubric.model : '') + ')' : 'not graded — ' + x.rubric.reason));
    if (x.repeats && x.repeats.length) for (const p of x.repeats) L.push('  * again: `' + p.capability + '` (#' + p.n + ') after ' + (p.after || '?') + (p.afterCode ? '/' + p.afterCode : ''));
    for (const f of t.failures) L.push('* ✗ ' + f.kind + ': ' + f.detail);
    if (!t.failures.length) L.push('* every recorded expectation held');
    L.push('');
  }
  L.push('## Place probes (no model call)');
  L.push('');
  for (const p of r.probes) {
    if (!p.measured) { L.push('* 「' + p.asked + '」 — not measured: ' + (UNMEASURED[p.unmeasured] || p.unmeasured) + (p.detail ? ' — ' + p.detail : '')); continue; }
    const top = p.top ? p.top.name + (p.top.country ? ', ' + p.top.country : '') + (p.top.kind ? ' [' + p.top.kind + ']' : '') : '(nothing)';
    L.push('* 「' + p.asked + '」 → ' + top + (p.failures.length ? ' ✗ ' + p.failures.map((f) => f.detail).join('; ') : ' ✓') + (p.knownOpen ? ' (known open)' : ''));
  }
  L.push('');
  L.push('---');
  L.push('Generated by `scripts/atlas-eval.mjs`. The rules it applies are in `scripts/atlas-eval/judge.mjs`; the problem set and where each criterion came from are in `scripts/atlas-eval/questions.json`.');
  return L.join('\n');
}
