/* ============================================================================
 *  IntMap · Atlas orchestration — what is built ON the delegation substrate   (js/atlas-orchestrate.js)
 * ----------------------------------------------------------------------------
 *  js/atlas-delegate.js is the part that must not change when the way work is organised does: a contract, a result,
 *  an executor, an event log. This file is the part that is built on it and may be replaced piece by piece:
 *
 *    integrate(results)        what several results SAY TOGETHER — one deduplicated set of findings and sources with
 *                              who found each, the places more than one worker covered (and whether their numbers
 *                              differ), what nobody could establish, who did not return and why, the cost and the
 *                              wall clock. It decides nothing: Atlas reads it and decides what is true.
 *    mergeFacts(results,{resolve})  what the results STATE as data (`facts`: subject, attribute, value, unit, time, source,
 *                              evidence id) grouped by real-world OBJECT and attribute — agree / conflict / single / missing,
 *                              a conflict carrying every observation's source and evidence. Re-exported from
 *                              js/atlas-fact-merge.js, which says how a name becomes an object (it does not list names).
 *    fanOut(items, template)   contracts from a list — the same piece of work asked of each item
 *    verifyContract(taskId)    a contract for a second worker that checks what the first one claimed (the input is
 *                              the first one's result, so the checker starts from its findings, not from scratch)
 *    makeCapabilityExecutor    runs ONE read-only IntMap capability with given arguments — no model, no cost, exact
 *    makeRouterExecutor        sends a contract to the executor for its `kind`
 *
 *  Pure: no DOM, no network, no globals. The capability executor is handed the function that actually runs a
 *  capability (the page's kernel) and the function that says whether one may be run from here; this file knows
 *  neither. tests/atlas-orchestration-checks.test.mjs runs every export.
 * ==========================================================================*/

import * as factMerge from './atlas-fact-merge.js';
export const mergeFacts = factMerge.mergeFacts, normalizeFacts = factMerge.normalizeFacts, normalizeFact = factMerge.normalizeFact, makeFactResolver = factMerge.makeFactResolver;


import * as verify from './atlas-claim-check.js';   /* (atlas-claim-check) what a program decides about a claim, and the id a claim is checked under */
import { delegationDatasetInputs } from './atlas-delegate.js';
import { numericMentions, observeDocumentExcerpt } from './atlas-evidence.js';
import { claimDirections, compareDocumentClaim, compareCapabilityClaim, observedValueInUnit } from './atlas-claim-evidence.js';
import { taskResultAdoption, findingBasis, stable } from './atlas-job-core.js';
const s = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const RETURNED = (st) => st === 'done' || st === 'partial';

/* A text with its case, runs of space and surrounding punctuation taken out — what two spellings of one claim, place or
   title have in common. Letters and digits of every script are kept (\p{L}\p{N}); nothing is transliterated. */
export function fold(v) {
  const t = String(v == null ? '' : v).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

/* A URL with what does not identify the page taken out: the fragment, tracking parameters, a trailing slash, the scheme
   and a leading www. Two citations of the same page then compare equal. Not parseable → compared as folded text. */
export function canonicalUrl(u) {
  const raw = s(u, 800);
  if (!raw) return '';
  try {
    const x = new URL(raw);
    const keep = [];
    x.searchParams.forEach((v, k) => { if (!/^(utm_|fbclid$|gclid$|mc_(cid|eid)$|ref$|ref_src$)/i.test(k)) keep.push([k, v]); });
    keep.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const q = keep.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
    return x.hostname.replace(/^www\./i, '').toLowerCase() + x.pathname.replace(/\/+$/, '') + (q ? '?' + q : '');
  } catch (_) { return fold(raw); }
}

const normalizedClaim = (claim) => String(claim || '').normalize('NFKC').toLowerCase()
  .replace(/[−﹣]/gu, '-').replace(/\s+/gu, ' ').trim().replace(/[.!?。！？]+$/u, '');

function figuresOf(text) {
  return new Set(numericMentions(text).map(({ operator, value, unit, qualified }) => JSON.stringify([operator, value, unit, qualified])));
}

function observedFinding(finding, heldText, reader) {
  const { source, cited } = findingBasis(finding);
  if (finding.observation?.kind === 'capability') {
    const support = compareCapabilityClaim(finding.claim, finding.observation, { geography: finding.place, period: finding.date });
    return { stage: support.status === 'supported' ? 'matched' : 'retrieved', observation: finding.observation, support };
  }
  if (finding.imageObservation) return { stage: 'image_observed', observation: finding.imageObservation };
  if (!cited) return { stage: 'uncited' };
  const held = finding.support ? null : heldText?.(source, finding.sourceVersion, reader);
  const retrieval = finding.documentObservation || observeDocumentExcerpt(held, finding.excerpt, finding.excerptContext);
  if (!retrieval) return { stage: 'cited' };
  const support = finding.support || (retrieval.paragraph ? compareDocumentClaim(finding.claim, held,
    { excerpt: finding.excerpt, geography: finding.place, period: finding.date, observation: retrieval }) : undefined);
  return { stage: retrieval.matched ? 'matched' : 'retrieved', sourceVersion: retrieval.version, support };
}

const sameSet = (a, b) => a.size === b.size && Array.from(a).every((x) => b.has(x));

function compareMeasurements(findings) {
  const series = new Map();
  for (const group of findings) for (const item of group.observations) {
    const fact = item.observation;
    if (!fact?.seriesId || !fact.geography || typeof fact.value !== 'number') continue;
    const key = stable([fact.seriesId, fact.subjectId || fact.geography]);
    if (!series.has(key)) series.set(key, []);
    series.get(key).push({ item, fact });
  }
  const out = [];
  for (const entries of series.values()) {
    if (entries.length < 2) continue;
    const [example] = entries;
    const conditions = ['period', 'definition', 'scope', 'basis', 'adjustment', 'modality', 'comparisonSet'];
    const partitions = [];
    const unresolved = [];
    for (const { item, fact } of entries) {
      const reference = { task: item.task, findingIndex: item.findingIndex, version: fact.version,
        sources: [...new Set([...(fact.sources || []), item.source].map((source) => canonicalUrl(source?.url || source)).filter(Boolean))] };
      if (!fact.period || !fact.unit || !fact.version || item.support?.status !== 'supported') {
        unresolved.push(reference);
        continue;
      }
      const scope = Object.fromEntries(conditions.map((name) => [name, fact[name] ?? null]));
      const match = partitions.find((part) => stable(part.scope) === stable(scope) && observedValueInUnit(fact.value, fact.unit, part.unit) !== undefined);
      if (match) match.observations.push({ ...reference, value: observedValueInUnit(fact.value, fact.unit, match.unit) });
      else partitions.push({ scope, unit: fact.unit, observations: [{ ...reference, value: fact.value }] });
    }
    for (const part of partitions) {
      part.originalSources = [...new Set(part.observations.flatMap((row) => row.sources))];
      part.independence = part.originalSources.length === 1 && part.observations.every((row) => row.sources.length)
        ? 'shared_source' : 'unestablished';
    }
    out.push({ seriesId: example.fact.seriesId, geography: example.fact.geography, partitions, unresolved });
  }
  return out;
}

/* integrate(results) — results are makeDelegation().run() output (any order, any states) */
export function integrate(results, { heldText } = {}) {
  const rs = (Array.isArray(results) ? results : []).filter((r) => r && typeof r === 'object');
  const byState = {};
  rs.forEach((r) => { byState[r.state] = (byState[r.state] || 0) + 1; });
  const returned = rs.filter((r) => RETURNED(r.state));
  const adoption = returned.map((r) => ({ task: r.id, ...(r.adoption || taskResultAdoption(r)) }));

  const findings = [];
  const seen = new Map();
  returned.forEach((r) => (r.findings || []).forEach((f, findingIndex) => {
    if (!f || !f.claim) return;
    const key = JSON.stringify([normalizedClaim(f.claim), [...figuresOf(f.claim)], fold(f.place), f.date || '', f.lat ?? null, f.lon ?? null]);
    const observation = { ...f, task: r.id, findingIndex, ...observedFinding(f, heldText, r.id) };
    const group = seen.get(key);
    if (group) {
      group.observations.push(observation);
      if (group.task !== r.id && !group.alsoFoundBy.includes(r.id)) group.alsoFoundBy.push(r.id);
      return;
    }
    const finding = { ...observation, alsoFoundBy: [], observations: [observation] };
    findings.push(finding);
    seen.set(key, finding);
  }));

  const sources = [];
  const srcAt = new Map();  // canonicalUrl → index in sources
  const addSource = (url, title, task) => {
    const c = canonicalUrl(url);
    if (!c) return;
    if (!srcAt.has(c)) { srcAt.set(c, sources.length); sources.push({ url: s(url, 500), title: s(title, 200), citedBy: [] }); }
    const at = sources[srcAt.get(c)];
    if (!at.title && title) at.title = s(title, 200);
    if (at.citedBy.indexOf(task) < 0) at.citedBy.push(task);
  };
  returned.forEach((r) => { (r.sources || []).forEach((x) => addSource(x && x.url, x && x.title, r.id)); (r.findings || []).forEach((f) => { if (f && f.source) addSource(f.source, '', r.id); }); });

  /* PLACES MORE THAN ONE WORKER COVERED — and whether the figures they gave for it agree. "Differ" is a flag for Atlas
     to look at, not a verdict: two workers can give different figures for different things at one place. */
  const byPlace = new Map();
  findings.forEach((f) => {
    const p = fold(f.place);
    if (!p) return;
    f.observations.forEach((observation) => {
      if (!byPlace.has(p)) byPlace.set(p, { place: f.place, claims: [] });
      byPlace.get(p).claims.push(observation);
    });
  });
  const placeOverlaps = [];
  byPlace.forEach((g) => {
    const tasks = Array.from(new Set(g.claims.map((c) => c.task)));
    if (tasks.length < 2) return;
    const perTask = tasks.map((t) => { const all = new Set(); g.claims.filter((c) => c.task === t).forEach((c) => figuresOf(c.claim).forEach((x) => all.add(x))); return all; }).filter((x) => x.size);
    const directions = new Set(g.claims.flatMap((c) => claimDirections(c.claim)));
    const numbersDiffer = (perTask.length >= 2 && !perTask.every((x) => sameSet(x, perTask[0])))
      || (perTask.length >= 2 && directions.size > 1);
    placeOverlaps.push({ place: g.place, tasks, claims: g.claims, numbersDiffer });
  });

  const gaps = [];
  returned.forEach((r) => (r.gaps || []).forEach((g) => gaps.push({ task: r.id, gap: g })));

  /* who did not return, and in WHICH way — `unobservable` is not `failed` (one-pass-or-a-reason §5) */
  const unreturned = rs.filter((r) => !RETURNED(r.state)).map((r) => ({ task: r.id, state: r.state, code: r.code || undefined, summary: s(r.summary, 300) || undefined }));

  const sourceStages = { cited: new Set(), retrieved: new Set(), matched: new Set() };
  for (const finding of findings) for (const observation of finding.observations) {
    const identity = canonicalUrl(observation.source);
    if (!identity) continue;
    sourceStages.cited.add(identity);
    if (observation.stage === 'retrieved' || observation.stage === 'matched') sourceStages.retrieved.add(identity);
    if (observation.stage === 'matched') sourceStages.matched.add(identity);
  }
  return {
    sourceStages: Object.fromEntries(Object.entries(sourceStages).map(([stage, values]) => [stage, values.size])),
    coverage: { tasks: rs.length, usable: adoption.filter((r) => r.usable).length, byState },
    findings, sources, placeOverlaps, gaps, unreturned, measurements: compareMeasurements(findings),
    unmet: adoption.filter((r) => !r.complete).map(({ task, usable, reasons }) => ({ task, usable, reasons })),
    cost: {
      usd: rs.filter((r) => !r.reused).reduce((m, r) => m + (Number(r.costUsd) || 0), 0),   /* a reused result is another task's result again, not another spend */
      calls: rs.filter((r) => !r.reused).reduce((m, r) => m + (Number(r.calls) || 0), 0),
      /* the tasks ran at the same time, so the wait was the slowest one; the sum is the work done */
      wallMs: rs.reduce((m, r) => Math.max(m, Number(r.ms) || 0), 0),
      workMs: rs.reduce((m, r) => m + (Number(r.ms) || 0), 0),
    },
  };
}

/* fanOut(items, template, opts?) → contracts. template is a function (item, index) → contract fields, or a string in
   which `{item}` is replaced by the item (a string item, or item.name / item.goal / item.label of an object item).
   ids are `<prefix><n>`, so a later contract can name an earlier one as an input. */
export function fanOut(items, template, opts) {
  const o = opts || {};
  const prefix = s(o.prefix, 20) || 'item';
  return (Array.isArray(items) ? items : []).map((it, i) => {
    const label = (it && typeof it === 'object') ? s(it.name || it.goal || it.label, 200) : s(it, 200);
    const base = typeof template === 'function' ? template(it, i) : { goal: String(template || '').split('{item}').join(label) };
    return Object.assign({ id: prefix + (i + 1) }, base || {});
  });
}

/* verifyContract(taskId, opts?) → a contract for a second worker that checks the claims a first task returned. It
   names the first as an input, so its prompt carries that task's summary, findings and gaps (atlas-delegate.js
   workerPrompt), and it starts only when the first has ended usable.
   opts.claims — [{ id, claim, passed? }] from js/atlas-claim-check.js claimsOf/decideClaims: the claims a program did NOT already decide,
   each with its id. The checker is asked to return each verdict under that id (verifyOutcome matches by id, never by wording). */
export function verifyContract(taskId, opts) {
  const o = opts || {};
  const claims = Array.isArray(o.claims) ? o.claims : null;
  return {
    id: s(o.id, 64) || ('verify-' + s(taskId, 56)),
    goal: s(o.goal, 3000) || (claims && claims.length ? verify.checkerGoal(taskId, claims) : ('Independently check the claims worker "' + s(taskId, 64) + '" returned, using different sources from the ones it cited where you can. For each claim say whether you found it supported, unsupported or contradicted, and give the source URL and the excerpt (its own words) you checked it against.')),
    returns: s(o.returns, 500) || 'One finding per checked claim with its "id", "claim", "verdict" ("supported", "unsupported", or "contradicted"), "source" and "excerpt". For a document, open its URL, quote the whole paragraph verbatim including qualifications and attribution, and give "sourceVersion" if available. For an IntMap read, name the capability in "source", the exact raw value in "excerpt", and its successful call path in "dataRef" (e.g. "@2:data.rows.0.count"). List unchecked claims in "gaps".',
    ...(Array.isArray(o.tools) ? { tools: o.tools.slice() } : {}),
    inputs: [{ from: s(taskId, 64) }],
  };
}

/* verifyOutcome(pairs) — what checking said about the claims of the task it checked.
     pairs: [{ of: <the checked task's result>, by: <the checking worker's result, or absent>, det?: <verify.decideClaims(of) > }]
   Each claim has an ID (js/atlas-claim-check.js claimId: task + position), and the verdict is found by that id — a paraphrase of the
   claim no longer reads as «not checked». The sources of verdict, kept apart in `basis`:
     'program'          a check found a defect in the value the claim carries (a latitude out of range, a ring that does not close …)
     'model'           the checker supplied a matching claim id and the full source paragraph or the capability result
     'model_unsourced'  the checker asserted support or contradiction without checkable evidence.
   heldText(source, version) supplies the document held in this turn. A partial quotation keeps its
   paragraph as context, and an unheld web page stays unchecked. Neither enters the verified totals.
   A claim neither decided — or a checker that did not return, or a verdict that is not one of the three words — is `unchecked`,
   never guessed to be supported. The outcome is a report for Atlas to read, not a ruling. */
export function verifyOutcome(pairs, opts) {
  const heldText = opts && typeof opts.heldText === 'function' ? opts.heldText : null;
  const checked = [];
  const counts = { supported: 0, asserted: 0, unsupported: 0, contradicted: 0, unchecked: 0 };
  const verifiers = [];
  const resultDefects = [];
  const basis = { program: 0, model: 0, model_unsourced: 0 };
  (Array.isArray(pairs) ? pairs : []).forEach((p) => {
    const of = p && p.of, by = p && p.by;
    if (!of) return;
    const ok = !!by && RETURNED(by.state);
    if (by || !(p.det && !p.det.needsModel)) verifiers.push({ task: by ? by.id : undefined, of: of.id, state: by ? by.state : 'not_started', code: (by && by.code) || undefined });
    const det = p.det || verify.decideClaims(of, null);
    const said = new Map();
    if (ok) (by.findings || []).forEach((f) => { const k = s(f && f.id, 80); if (k && f.verdict && !said.has(k)) said.set(k, f); });
    det.claims.forEach((c) => {
      const d = det.byClaim[c.id];
      if (d && d.verdict) { counts.contradicted += 1; basis.program += 1; checked.push({ id: c.id, task: of.id, claim: c.claim, verdict: 'contradicted', basis: 'program', defects: d.defects.slice(0, 5) }); return; }
      const hit = said.get(c.id);
      const said3 = hit && verify.VERDICTS.indexOf(hit.verdict) >= 0 ? hit.verdict : 'unchecked';
      const ev = said3 === 'unchecked' ? null : findingBasis(hit);
      let verdict = said3, b = said3 === 'unchecked' ? undefined : 'model', excerpt, context, sourceVersion, observation, support;
      if (said3 === 'supported' || said3 === 'contradicted') {
        if (hit.observation?.kind === 'capability' && hit.observation.capability === ev.source) {
          observation = hit.observation;
          sourceVersion = observation.version;
          excerpt = 'in_result';
          support = compareCapabilityClaim(c.claim, observation, { geography: c.finding.place, period: c.finding.date });
        } else if (ev.evidenced && typeof hit.excerpt === 'string' && fold(hit.excerpt)) {
          const recorded = c.claim === hit.claim && c.finding.place === hit.place && c.finding.date === hit.date ? hit.support : null;
          const held = recorded ? null : heldText?.(ev.source, hit.sourceVersion, by.id);
          const doc = hit.documentObservation || observeDocumentExcerpt(held, hit.excerpt, hit.excerptContext);
          sourceVersion = doc?.version;
          context = doc?.context;
          excerpt = !doc ? 'not_looked_up' : doc.paragraph ? 'in_source' : doc.matched ? 'partial_context'
            : doc.range?.complete === false ? 'not_in_observed_range' : 'not_in_source';
          if (doc?.paragraph) {
            observation = { kind: 'document', source: doc.source || ev.source, version: doc.version,
              paragraph: doc.paragraph, start: doc.start, end: doc.end, range: doc.range };
            support = recorded || compareDocumentClaim(c.claim, held, { excerpt: hit.excerpt, geography: c.finding.place, period: c.finding.date, observation: doc });
          }
        }
        if (support?.status === 'contradicted') { verdict = 'contradicted'; b = 'program'; }
        else if (!observation || support?.status !== 'supported' || said3 === 'contradicted') {
          verdict = 'asserted'; b = 'model_unsourced';
        }
      }
      const mismatch = support?.status === 'contradicted' ? support.reason : undefined;
      const originals = c.finding?.observation?.sources ?? (c.finding?.source ? [c.finding.source] : []);
      const reviewed = observation?.kind === 'document' ? [observation.source] : observation?.sources || [];
      const sameDocument = reviewed.some((url) => originals.some((original) => canonicalUrl(original) === canonicalUrl(url)));
      const sourceRelation = observation ? (sameDocument ? 'shared_source' : reviewed.length && originals.length ? 'different_citation' : 'unknown') : undefined;
      counts[verdict] += 1;
      if (b) basis[b] += 1;
      checked.push({ id: c.id, task: of.id, claim: c.claim, verdict, said: verdict === 'asserted' || mismatch ? said3 : undefined, basis: b, mismatch: mismatch || undefined, source: (ev && ev.source) || undefined, sourceVersion, observation, support, sourceRelation, excerpt, context, structure: d && d.passed ? 'passed' : undefined });
    });
    det.resultDefects.forEach((x) => resultDefects.push(Object.assign({ task: of.id }, x)));
  });
  const checkedSources = new Set();
  for (const { observation } of checked) {
    const sources = observation?.kind === 'document' ? [observation.source] : observation?.sources || [];
    for (const source of sources) checkedSources.add(canonicalUrl(source));
  }
  return { checked, counts, basis, verifiers, resultDefects, distinctCheckedSources: [...checkedSources] };
}

/* plain text of a capability's HTML card: tags out, the few entities a card writes decoded, space collapsed */
export function htmlToText(html) {
  return String(html == null ? '' : html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}

/* makeCapabilityExecutor({ run, classify })
     run(capabilityId, args, { signal }) → Promise<{ ok, html?, text?, meta?, code?, status? }>  — the page's kernel
     classify(capabilityId) → 'read' | 'unknown' | 'other'  — 'read' only for a capability that reads and writes nothing
   A capability that is not `read` is REFUSED here (state `refused`, `capability_not_read_only`), the way a server
   refusal is: an observed answer, not a failure. Without `classify` nothing is allowed — a worker lane that cannot say
   what it is running does not run it. */
export function makeCapabilityExecutor(o) {
  const opt = o || {};
  const run = opt.run, classify = opt.classify;
  if (typeof run !== 'function') throw new Error('makeCapabilityExecutor: run is required');
  return {
    id: 'capability@page',
    async run(task, ctx) {
      const cap = s(task.capability, 80);
      const kind = typeof classify === 'function' ? classify(cap) : 'other';
      if (kind === 'unknown') return { state: 'refused', code: 'capability_unknown', summary: 'No capability named "' + cap + '" exists here.' };
      if (kind !== 'read') return { state: 'refused', code: 'capability_not_read_only', summary: '"' + cap + '" is not a read-only capability, so a delegated task may not run it; run it yourself.' };
      const intent = ctx.emit('effect.intent', { capability: cap });
      let out;
      try {
        out = await run(cap, task.args || {}, { signal: ctx.signal });
      } catch (e) {
        if (ctx.signal && ctx.signal.aborted) return { state: 'cancelled' };
        ctx.emit('effect.failed', { intent: intent.id, code: 'threw' });
        return { state: 'failed', code: 'capability_threw', summary: s(e && e.message, 400) };
      }
      ctx.emit('effect.done', { intent: intent.id, costUsd: 0, capability: cap });
      const text = s(out && (out.text != null ? out.text : htmlToText(out.html)), 4000);
      const partial = out?.status === 'partial' || out?.exec?.status === 'partial' || out?.meta?.partial === true;
      if (!partial && (!out || out.ok === false)) return { state: 'failed', code: s(out && out.code, 60) || 'capability_failed', detail: { status: out?.status, ...(out?.meta?.upstreamReads && { upstreamReads: out.meta.upstreamReads }) }, summary: text };
      return { state: partial ? 'partial' : 'done', code: partial ? out.code || out.meta?.code || 'incomplete' : undefined,
        summary: text, capability: out?.ok === true ? cap : undefined, datasetInputs: delegationDatasetInputs(out), data: out.exec ? Object.assign({}, out.meta, { exec: out.exec }) : out.meta, calls: 0, costUsd: 0 };
    },
  };
}

/* makeRouterExecutor({ worker, capability }) — the executor a delegation is given when its contracts may be of
   more than one kind. A kind with no executor behind it is refused (`kind_unsupported`), not run as another kind. */
export function makeRouterExecutor(o) {
  const opt = o || {};
  const by = { worker: opt.worker || null, capability: opt.capability || null };
  return {
    id: 'router',
    async run(task, ctx) {
      const kind = task && task.kind === 'capability' ? 'capability' : 'worker';
      const ex = by[kind];
      if (!ex || typeof ex.run !== 'function') return { state: 'refused', code: 'kind_unsupported', summary: 'This page has no executor for tasks of kind "' + kind + '".' };
      return ex.run(task, ctx);
    },
  };
}
