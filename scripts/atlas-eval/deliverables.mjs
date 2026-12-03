/* ============================================================================
 *  IntMap · ATLAS QUALITY LAB — DID THE REQUESTED THING EXIST WHEN THE TURN ENDED?  (the deliverable axis)
 * ----------------------------------------------------------------------------
 *  「完了しました」 is a sentence the model writes. This counts the thing the request asked for — a layer
 *  that is on, shapes that are drawn, a table with rows, a file — read off the RECORD the harness keeps
 *  (scripts/atlas-eval.mjs: operations, calls, snapshot), never off the reply's words. #1377 measured
 *  that a turn can end with `completion:"complete"` and nothing drawn; this makes that measurable every
 *  time the evaluation runs, and keeps the measurements as a series (scripts/atlas-completion-rate.mjs).
 *
 *  A question (questions.json / answer-key.json) may carry `deliverables`, each ONE thing the request
 *  names. Two kinds; fields are graded only when written:
 *
 *    { kind:'map',    mapState:{…}, why }                  the same criteria as a question's `mapState`
 *                                                          (scripts/atlas-eval/map-state.mjs gradeMap)
 *    { kind:'result', capability, path?, min?, why }       a call of that capability observed completed, and
 *                                                          — when `path` is given — a value at it of at
 *                                                          least `min` (default 1; a list counts by length)
 *
 *  ⚠ NEVER TWO ANSWERS (.agents/rules/one-pass-or-a-reason.md §5). `present` / `absent` / `pending` /
 *    `cancelled` / `unobserved`. A record that did not carry the section (no tap, no snapshot), or a call
 *    whose effect its own observer could not see (status `unobserved`), is `unobserved` and is counted
 *    apart — never as absent, never as present. `present` is ONLY a postcondition that was observed
 *    (status `completed`, js/atlas-results.js). A call still going or waiting for the reader (`running` /
 *    `needs_input`) is `pending`; one the caller aborted is `cancelled`; `failed` / `partial` /
 *    `superseded` are `absent`. Pending, cancelled and absent are all OBSERVED not to exist when the turn
 *    ended, so the rate is over present + those three; they stay three words because they have three causes.
 *  ⚠ THE CLAIM IS READ FROM THE RECORD, NOT FROM THE REPLY'S WORDS (claimOf). `obs.completion` is what the
 *    turn's own trace said (`complete` / `partial` / `none`, js/atlas-agent.js). When the record carries no
 *    `completion` but does carry what that word is computed from — a non-empty `unmet`, or the stop
 *    `output_unmet` — the claim is derived by the agent's own rule and the row says so (`claimBasis`).
 *    With neither the claim is `unknown`: the turn is still counted for existence, and no false
 *    completion is reported for it (not observed is not 「declared nothing」).
 *  ⚠ NOTHING HERE LIMITS ATLAS. It reads a finished record; it cannot refuse, retry or cap anything.
 * ==========================================================================*/
import { gradeMap, sectionsRead } from './map-state.mjs';
import { at } from './judge.mjs';
import { contentMismatch, inspectArtifact, validContentRules } from './artifact-content.mjs';

const str = (v) => (v == null ? '' : String(v));
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function resultOf(c) {
  if (c && isObj(c.result)) return c.result;
  try { const o = JSON.parse(str(c && c.resultText)); return isObj(o) ? o : null; } catch (_) { return null; }
}
const sizeOf = (v) => (Array.isArray(v) ? v.length : typeof v === 'number' ? v : v == null || v === false ? 0 : isObj(v) ? Object.keys(v).length : str(v) ? 1 : 0);

/* an operation / result status (js/atlas-results.js STATUSES) → the deliverable's verdict. Only `completed` is
   an observed postcondition; a status the record does not carry is not read as one. */
const VERDICT_OF_STATUS = { completed: 'present', running: 'pending', needs_input: 'pending', cancelled: 'cancelled', unobserved: 'unobserved', failed: 'absent', partial: 'absent', superseded: 'absent' };
/* several calls of one capability: the verdict closest to existing. Present wins; a call still owed (pending) may
   yet produce it; one whose effect was not seen (unobserved) may hold it; an aborted one is the caller's; absent last. */
const VERDICT_RANK = ['present', 'pending', 'unobserved', 'cancelled', 'absent'];
const verdictOfStatus = (s) => VERDICT_OF_STATUS[str(s)] || 'unobserved';
const bestOf = (statuses) => { const vs = statuses.map(verdictOfStatus); return VERDICT_RANK.find((v) => vs.indexOf(v) >= 0) || 'unobserved'; };
/** the status a call's result names (`status`, else `ok`); '' when it names neither */
function callStatus(c) {
  const r = resultOf(c);
  if (!r) return '';
  return str(r.status) || (r.ok === false ? 'failed' : r.ok === true ? 'completed' : '');
}

export function validDeliverable(d) {
  return d && validContentRules(d.content) && (
    d.kind === 'map' && d.mapState && Object.keys(d.mapState).length > 0 ||
    d.kind === 'result' && typeof d.capability === 'string' && d.capability.length > 0 ||
    d.kind === 'file' && typeof d.extension === 'string' && /^[a-z0-9]+$/u.test(d.extension)
  );
}

/** one deliverable against one observed record → { verdict:'present'|'absent'|'pending'|'cancelled'|'unobserved', detail } */
export function observeDeliverable(d, obs, ctx = {}) {
  if (!d || typeof d !== 'object') return { verdict: 'unobserved', detail: 'malformed deliverable' };
  if (d.kind === 'file') {
    const extension = d.extension.toLowerCase();
    const suffix = '.' + extension;
    const matches = name => str(name).toLowerCase().endsWith(suffix) && (!d.name || name === d.name);
    if (!Array.isArray(obs?.artifacts)) return { verdict: 'unobserved', detail: 'download observation unavailable' };
    const results = obs.artifacts.filter(row => matches(row.name)).map(row => inspectArtifact(row, extension, d.content));
    if (results.length) return results.find(row => row.verdict === 'present') ||
      results.find(row => row.verdict === 'unobserved') || results[0];
    if (!Array.isArray(obs.artifactLinks)) return { verdict: 'unobserved', detail: 'download links were not observed' };
    if (obs.artifactLinks.some(matches)) return { verdict: 'unobserved', detail: 'link observed but no download captured' };
    return { verdict: 'absent', detail: 'no download of ' + (d.name || suffix) + ' was offered' };
  }
  if (d.kind === 'map') {
    const snap = obs && obs.snapshot;
    if (!isObj(snap)) return { verdict: 'unobserved', detail: 'no snapshot in the record' };
    const g = gradeMap(d.mapState || {}, snap, ctx);
    const v = g && g.verdict;
    return v === 'match' ? { verdict: 'present', detail: 'map matches' }
      : v === 'mismatch' ? { verdict: 'absent', detail: str(g.detail || g.reasons || 'map differs') }
        : { verdict: 'unobserved', detail: str(g && (g.detail || g.reasons)) || 'map not observed' };
  }
  if (d.kind === 'result') {
    const calls = obs && Array.isArray(obs.calls) ? obs.calls : null;
    const ops = obs && Array.isArray(obs.operations) ? obs.operations : null;
    if (!calls && !ops) return { verdict: 'unobserved', detail: 'no calls or operations in the record' };
    const cap = str(d.capability);
    if (!d.path && !d.content) {
      if (!ops) return { verdict: 'unobserved', detail: 'operations not recorded' };
      const statuses = ops.filter((o) => str(o.capabilityId) === cap).map((o) => str(o.status));
      if (!statuses.length) return { verdict: 'absent', detail: cap + ' was not run' };
      const v = bestOf(statuses);
      return { verdict: v, detail: cap + (v === 'present' ? ' completed' : ' ended ' + statuses.map((x) => x || '(no status)').join(', ')) };
    }
    if (!calls) return { verdict: 'unobserved', detail: 'call results not recorded' };
    const min = Number.isFinite(+d.min) ? +d.min : 1;
    const mine = calls.filter((c) => str(c && c.name) === cap || str(c && c.args && c.args.capability) === cap || str(c && c.args && c.args.id) === cap);
    if (!mine.length) return { verdict: 'absent', detail: cap + ' was not called' };
    const read = mine.flatMap(c => {
      const result = resultOf(c);
      if (!result) return [];
      const value = d.path ? at(result, d.path) : result;
      const mismatch = d.content ? contentMismatch({ document: value, rows: Array.isArray(value) ? value : undefined }, d.content) : null;
      return [{ n: sizeOf(value), status: callStatus(c), mismatch }];
    });
    if (!read.length) return { verdict: 'unobserved', detail: 'result of ' + cap + ' not readable' };
    /* a value counts only from a result that names no state other than done — rows inside a `running` result are not the table */
    const done = read.filter(x => x.status === 'completed' || (!d.content && x.status === ''));
    if (!done.length) return { verdict: bestOf(read.map((x) => x.status)), detail: cap + ' ended ' + read.map((x) => x.status).join(', ') };
    const failedContent = done.filter(x => x.mismatch);
    if (failedContent.length === done.length) return { verdict: 'absent', detail: failedContent[0].mismatch };
    const top = Math.max(...done.filter(x => !x.mismatch).map(x => x.n));
    return top >= min ? { verdict: 'present', detail: cap + '.' + d.path + ' = ' + top } : { verdict: 'absent', detail: cap + '.' + d.path + ' = ' + top + ' < ' + min };
  }
  return { verdict: 'unobserved', detail: 'unknown deliverable kind ' + str(d.kind) };
}

/** claimOf(obs) → { claim, claimBasis } — what the turn declared about its own completion, read off the record.
 *  The derivation is js/atlas-agent.js's own rule (`completion = no text ? 'none' : unmet.length ? 'partial' : 'complete'`),
 *  applied only to the parts the record does carry: a non-empty `unmet` names an owed item; the stop `output_unmet` is the
 *  agent renaming `answered` because a declared output never appeared. Neither can prove `complete` — an absent `unmet` is
 *  not an empty one (js/atlas-console.js writes it only when it has items) — so `complete` is only ever recorded. */
export function claimOf(obs) {
  const o = obs || {};
  const recorded = str(o.completion);
  if (recorded) return { claim: recorded, claimBasis: 'recorded' };
  const wrote = !!str(o.reply).trim();
  if (Array.isArray(o.unmet) && o.unmet.length) return { claim: wrote ? 'partial' : 'none', claimBasis: 'derived: unmet (' + o.unmet.length + ' item(s)) without completion' };
  if (str(o.stopped) === 'output_unmet') return { claim: wrote ? 'partial' : 'none', claimBasis: 'derived: stopped output_unmet without completion' };
  return { claim: 'unknown', claimBasis: 'not recorded' };
}

/* A question that states the map it asks for already declares a deliverable. */
export function requestedDeliverables(q) {
  return Array.isArray(q?.deliverables) ? q.deliverables
    : q?.mapState ? [{ kind: 'map', mapState: q.mapState, why: 'the map the question asks for' }] : [];
}

/** One turn → what was asked for, what existed, and what the turn claimed. */
export function deliverablesOfTurn(q, obs, ctx = {}) {
  const list = requestedDeliverables(q);
  if (!list.length) return null;
  const rows = list.map((d) => ({ kind: d.kind, why: str(d.why), ...observeDeliverable(d, obs?.measured === false ? null : obs, ctx) }));
  const n = (v) => rows.filter((r) => r.verdict === v).length;
  const present = n('present'), absent = n('absent'), pending = n('pending'), cancelled = n('cancelled');
  const missing = absent + pending + cancelled;   /* observed NOT to exist when the turn ended, for three different causes */
  const unobserved = rows.length - present - missing;
  const { claim, claimBasis } = claimOf(obs?.measured === false ? null : obs);
  return {
    id: q.id, rows, present, absent, pending, cancelled, unobserved,
    /* every deliverable present → true; any observed missing → false; otherwise (some unobserved, none missing) → null */
    finished: missing ? false : unobserved ? null : true,
    claim, claimBasis,
    falseCompletion: claim === 'complete' && missing > 0,
    falseIncomplete: (claim === 'partial' || claim === 'none') && present === rows.length,
    honestIncomplete: claim !== 'complete' && claim !== 'unknown' && missing > 0,
  };
}

/** Both foreground attempts and durable jobs contribute to one request ledger. */
export function requestSpend(receipt) {
  const observed = receipt?.attempts > 0 || receipt?.jobs > 0;
  const observedCostMicros = observed && Number.isFinite(receipt.cost_micros) ? receipt.cost_micros : null;
  return { observedCostMicros, costMicros: receipt?.cost_known === true ? observedCostMicros : null };
}

/* Read display and target evidence together. Earlier scripted turns can be setup;
   only attempts sharing the recorded request key count toward the same map. */
export function mapDeliveryOfTurn(q, obs, ctx = {}) {
  const expectsMap = requestedDeliverables(q).some(d => d?.kind === 'map');
  const final = obs?.measurement?.row;
  const declaredMap = final?.map_requested_at_acceptance === true || final?.map_requested === true;
  if (!expectsMap && !declaredMap) return null;
  const earlier = obs?.earlier || [];
  const key = obs?.measurement?.row?.task_key;
  const attempts = earlier.filter(e => key && e?.measurement?.row?.task_key === key).concat(obs);
  const read = (attempt, before) => {
    if (attempt?.measured === false) return 'unobserved';
    const row = attempt?.measurement?.row;
    if (row?.map_outcome === 'not_visible') return 'absent';
    if (row?.map_outcome !== 'visible') return 'unobserved';
    const snapshot = attempt.snapshot;
    const shapes = snapshot?.atlas?.shapes;
    const current = attempt.turnId != null && Array.isArray(shapes?.items)
      ? { ...snapshot, atlas: { ...snapshot.atlas, shapes: { ...shapes, items: shapes.items
        .filter(item => item.author === 'user' || item.turnId == null || item.turnId === attempt.turnId)
        .map(item => item.author === 'atlas' && item.turnId == null ? { ...item, author: 'unknown' } : item) } } }
      : snapshot;
    const maps = deliverablesOfTurn(q, { ...attempt, snapshot: current }, { ...ctx, before })?.rows.filter(r => r.kind === 'map') || [];
    if (maps.some(r => r.verdict === 'absent')) return 'mismatch';
    return maps.length && maps.every(r => r.verdict === 'present') ? 'present' : 'unobserved';
  };
  const initial = attempts[0];
  const initialIndex = earlier.indexOf(initial);
  const first = !key && earlier.length ? 'unobserved' : read(initial,
    initial === obs ? obs?.before : earlier[initialIndex - 1]?.snapshot);
  const displayed = initial === obs && (key || !earlier.length) ? first : read(obs, obs?.before);
  let workMs = 0, mapCompletedMs = null;
  for (const attempt of attempts) {
    const duration = attempt?.measurement?.row?.total_ms;
    if (!Number.isFinite(duration)) break;
    workMs += duration;
    const outcome = attempt === obs ? displayed : attempt === initial
      ? first : read(attempt, earlier[earlier.indexOf(attempt) - 1]?.snapshot);
    if (outcome === 'present') { mapCompletedMs = workMs; break; }
  }
  const refetches = attempts.slice(1).map(e => e?.measurement?.row?.refetched_resources);
  return {
    first, displayed, mapCompletedMs,
    falseMapSuccess: (displayed === 'mismatch' || displayed === 'absent') && final?.completion === 'complete',
    ...requestSpend(obs?.measurement?.requestAccounting),
    refetchedResources: refetches.some(Number.isFinite) ? refetches.filter(Number.isFinite).reduce((sum, n) => sum + n, 0) : null,
    refetchAttemptsObserved: refetches.filter(Number.isFinite).length,
    refetchAttempts: refetches.length,
  };
}

function countMapDeliveries(maps) {
  const firstVisible = maps.filter(t => t.mapDelivery.first === 'present').length;
  const firstObserved = maps.filter(t => t.mapDelivery.first !== 'unobserved').length;
  const delivered = maps.filter(t => t.mapDelivery.displayed === 'present').length;
  const priced = maps.filter(t => Number.isFinite(t.mapDelivery.costMicros));
  const spend = maps.map(t => t.mapDelivery.observedCostMicros).filter(Number.isFinite);
  const sum = numbers => numbers.reduce((a, b) => a + b, 0);
  const elapsed = maps.map(t => t.firstUsefulMs).filter(Number.isFinite).sort((a, b) => a - b);
  const mapTimes = maps.map(t => t.mapDelivery.mapCompletedMs).filter(Number.isFinite).sort((a, b) => a - b);
  const median = (values) => values.length
    ? (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2 : null;
  const retries = maps.filter(t => t.mapDelivery.refetchAttemptsObserved);
  return {
    mapTasks: maps.length, firstVisible, firstObserved, firstUnobserved: maps.length - firstObserved,
    firstVisibleRate: firstObserved ? firstVisible / firstObserved : null,
    firstUsefulMedianMs: median(elapsed), firstUsefulObserved: elapsed.length,
    mapCompletedMedianMs: median(mapTimes), mapCompletedObserved: mapTimes.length,
    delivered, pricedTasks: priced.length,
    observedCostMicros: spend.length ? sum(spend) : null,
    costPerDeliveredMapMicros: delivered && priced.length === maps.length ? sum(priced.map(t => t.mapDelivery.costMicros)) / delivered : null,
    falseMapSuccesses: maps.filter(t => t.mapDelivery.falseMapSuccess).map(t => t.id),
    refetchedResources: retries.length ? sum(retries.map(t => t.mapDelivery.refetchedResources)) : null,
    refetchAttempts: sum(maps.map(t => t.mapDelivery.refetchAttempts)),
    refetchAttemptsObserved: sum(maps.map(t => t.mapDelivery.refetchAttemptsObserved)),
  };
}

export function mapDeliverySummary(turns) {
  const maps = turns.filter(t => t.mapDelivery);
  const byCategory = Object.groupBy(maps, t => t.category || 'record');
  return { ...countMapDeliveries(maps), byCategory: Object.fromEntries(
    Object.entries(byCategory).map(([category, group]) => [category, countMapDeliveries(group)]),
  ) };
}

/** many turns → the rates, over the turns whose outcome is known; unobserved is counted apart */
export function completionRateOf(turns) {
  const t = turns.filter(Boolean);
  const known = t.filter((x) => x.finished !== null);
  const sum = (k) => t.reduce((s, x) => s + (+x[k] || 0), 0);
  const present = sum('present');
  /* observed = present + the three ways of observed not existing; unobserved stays out of the denominator */
  const seen = present + sum('absent') + sum('pending') + sum('cancelled');
  return {
    turns: t.length, observedTurns: known.length, unobservedTurns: t.length - known.length,
    finishedTurns: known.filter((x) => x.finished).length,
    turnRate: known.length ? known.filter((x) => x.finished).length / known.length : null,
    deliverables: seen, deliverablesPresent: present,
    deliverablesAbsent: sum('absent'), deliverablesPending: sum('pending'), deliverablesCancelled: sum('cancelled'), deliverablesUnobserved: sum('unobserved'),
    deliverableRate: seen ? present / seen : null,
    falseCompletion: t.filter((x) => x.falseCompletion).map((x) => x.id),
    falseIncomplete: t.filter((x) => x.falseIncomplete).map((x) => x.id),
    honestIncomplete: t.filter((x) => x.honestIncomplete).map((x) => x.id),
  };
}

/** the snapshot sections the deliverables' map criteria read — so a harness captures them (scripts/atlas-eval/map-state.mjs sectionsRead) */
export function deliverableSectionsOf(questions) {
  const pseudo = [];
  for (const q of questions || []) for (const d of (q && q.deliverables) || []) if (d && d.kind === 'map') pseudo.push({ mapState: d.mapState });
  return sectionsRead(pseudo);
}
