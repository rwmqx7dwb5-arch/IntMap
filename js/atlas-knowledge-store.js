/* ============================================================================
 *  IntMap · Atlas — THE KNOWLEDGE LAYER, AS DATA   (atlas-knowledge)                js/atlas-knowledge-store.js
 * ----------------------------------------------------------------------------
 *  Atlas keeps three kinds of memory, and only the first two existed:
 *    1. WORKING memory   — the turn in progress (js/atlas-state.js).
 *    2. the RECORD       — what was asked and answered, as it was (the investigation notebook,
 *                          js/atlas-notebook-store.js): a log, searched by words, never read as knowledge.
 *    3. CONSOLIDATED KNOWLEDGE — this module: statements pulled OUT of investigations, each with the
 *                          basis it rests on, the place / period / world object it is about, and a status
 *                          that says how far it may be trusted. It is loaded back, a few at a time, when
 *                          a new question touches the same ground.
 *
 *  ⚠ A PAST ANSWER IS NOT A FACT, AND THIS MODULE IS THE ENFORCEMENT. Nothing here is written from a turn
 *  automatically; Atlas states a claim and the CODE decides whether it may be kept as what it says it is:
 *    · `verified`  needs a supporting passage in a retrieved document, a recorded dataset version or
 *                  a matching calculation output. The capability resolves the source before writing.
 *                  The stored record retains its address and receipt.
 *    · `inferred`  is the model's own reasoning from something; it must say what from (`basis`). It is
 *                  returned to a later turn labelled as inference and never merges into `verified`.
 *    · `stale`     is never chosen at the time of writing: a claim becomes stale when a newer one
 *                  `supersedes` it, and reads as expired when the period it was stated for has ended.
 *    · `contested` likewise comes from a relation: a claim that `contradicts` another marks BOTH, and
 *                  neither is deleted — recall shows the two side by side. IntMap does not pick a winner.
 *  No tombstones and no model call: judging "is this the same claim" or "is it still true" is Atlas's
 *  decision, expressed as supersedes / contradicts; this module only records it and refuses what has no
 *  basis (.agents/rules/no-ad-hoc-hardcoding.md: the rule sits on the fact, not on a list of cases).
 *
 *  THREE THINGS THAT MAKE IT WORK IN LATER ANALYSIS (not only be stored):
 *    · SAME OBJECT, NOT SAME SPELLING. A claim is tied to world objects by ref, and the ids the world graph gave
 *      those refs at the time are kept with it (`refKeys`: `wikidata:Q1`, `osm:node/5` ...). A later question that names
 *      the object by ANOTHER of its keys reaches the claim: `recall` is handed the keys of the question's refs and
 *      says `matchedVia: 'same-object'` when that, and not the literal ref, is what matched. Which keys an object has is
 *      the graph's to say (js/atlas-knowledge-identity.js); no alias table lives here.
 *    · TIME. `expired` (the period it was stated for has ended) was only the half stated at write time. A claim may
 *      also say how long it should be trusted without looking again (`recheckAfterDays`, Atlas's declaration; no
 *      default is invented), and `standing()` reports its age, whether a re-check is due, and whether a re-check found
 *      the source changed. Nothing is deleted by time: it is shown, and the question decides.
 *    · RE-CHECKING THE SOURCE. `applyRecheck` records what was observed when a claim's sources were read again:
 *      confirmed / changed / gone / unreachable, with what the page said now. Only `confirmed` on every web source
 *      renews the claim; `gone` on every source takes `verified` away (nothing is left to check again: the same rule
 *      that gate-keeps writing); `unreachable` changes nothing, because failing to look is not finding.
 *  No DOM, no network, no clock of its own (`now` is passed). js/atlas-knowledge.js is the page side
 *  (the reader's switch, the one store); js/atlas-cap-knowledge.js is what Atlas can do with it.
 * ==========================================================================*/

import { memoryBackend, idbBackend } from './atlas-notebook-store.js';
import { makeAtlasEvidence } from './atlas-evidence.js';
import { compareDocumentClaim, compareObservedClaim, compareScalarClaim, namesScope } from './atlas-claim-evidence.js';
import { haversineKm } from '../supabase/functions/_shared/great-circle.js';   /* the one great-circle distance */

const VERSION = 1;
export const KINDS = ['verified', 'inferred', 'stale', 'contested'];
const WRITE_KINDS = ['verified', 'inferred'];
const { canonicalizeUrl } = makeAtlasEvidence();

const str = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const arr = (x) => (Array.isArray(x) ? x : []);
const REF_RE = /^[a-z_]+:.{1,200}$/;    /* the same shape world_graph_nodes.ref is checked against */
const ID_RE = /^kn-[a-z0-9-]{4,64}$/;
const YEAR_RE = /^([+-]?\d{4,6})(?:-(\d{2})-(\d{2}))?$/;

export function newId(now) {
  const t = Math.floor(+now || Date.now()).toString(36);
  let r = ''; try { const a = new Uint8Array(6); globalThis.crypto.getRandomValues(a); r = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); }
  catch (_) { r = Math.random().toString(16).slice(2, 14); }
  return 'kn-' + t + '-' + r;
}

/** The verified text version preserves distinctions such as SI prefix case and scientific symbols. */
function statementKey(s) { return String(s ?? '').normalize('NFC'); }

function statementIdentity(statement) {
  const text = statementKey(statement).replace(/\s+/gu, ' ').trim().replace(/[.!?。！？]+$/u, '');
  // Preserve the full scientific wording. In other prose, title-case words may begin a sentence.
  return /\p{N}/u.test(text) ? text : text.replace(/(?<!\p{L})\p{Lu}\p{Ll}{2,}(?!\p{L})/gu, (word) => word.toLowerCase());
}

function sameStatement(a, b) {
  if (statementIdentity(a.statement) === statementIdentity(b.statement)) return true;
  const supports = (x, y) => x.quantities?.length && x.quantities.every((fact) =>
    compareObservedClaim(y.statement, fact, { geography: y.place?.name }).status === 'supported');
  return supports(a, b) && supports(b, a);
}

function calendarDate(year, month = 1, day = 1) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

function dateMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(new Date(v).getTime()) ? v : null;
  const s = String(v).trim();
  const parts = s.match(YEAR_RE);
  if (parts) {
    const [, y, m = '01', d = '01'] = parts;
    const date = calendarDate(+y, +m, +d);
    return date.getUTCFullYear() === +y && date.getUTCMonth() + 1 === +m && date.getUTCDate() === +d ? date.getTime() : null;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}

function endOf(v) {
  const parts = typeof v === 'string' && v.trim().match(YEAR_RE);
  const ms = dateMs(v);
  if (!parts || parts[2] || ms == null) return ms;
  const end = calendarDate(+parts[1] + 1).getTime() - 1;
  return Number.isFinite(end) ? end : null;
}

const hasValue = (v) => v != null && v !== '';
const hasCoordinates = (p) => !!p && Number.isFinite(p.lng) && Number.isFinite(p.lat) && Math.abs(p.lng) <= 180 && Math.abs(p.lat) <= 90;

/** Keep the supplied addresses as leads. Only the separately observed receipt can support verification. */
function normalizeEvidence(e, proof) {
  if (!e || typeof e !== 'object') return null;
  const out = { evidenceId: str(e.id || e.evidenceId, 48) || undefined, title: str(e.title, 180), publisher: str(e.publisher, 90), date: str(e.date || e.publishedAt, 32) || undefined };
  if (proof) out.proof = proof;
  if (e.url) {
    const c = canonicalizeUrl(e.url);
    if (!c.ok) return { rejected: c.reason || 'bad_url', url: String(e.url).slice(0, 200) };
    return Object.assign(out, { origin: 'web', url: c.url, canonicalUrl: c.key, host: c.host, title: out.title || c.host });
  }
  const origin = e.origin === 'calculation' ? 'calculation' : (e.origin === 'app_data' || e.dataset ? 'app_data' : '');
  const label = str(e.dataset || e.label, 240);
  if (origin && label) return Object.assign(out, { origin, label });
  return null;
}

function provedSource(e, context, statement, geography) {
  const observed = context?.observeEvidence?.(e);
  if (!observed?.proof) return null;
  const proof = { ...observed.proof };
  if (observed.heldDocument && statement) {
    const match = compareDocumentClaim(statement, observed.heldDocument, { excerpt: e.excerpt, geography });
    if (match.status === 'supported') proof.support = { ...match, claimVersion: statementKey(statement) };
    else proof.supportCheck = { status: match.status, reason: match.reason };
  }
  if (statement && !observed.heldDocument) {
    const measurements = arr(observed.measurements).map((measurement) => ({
      measurement, ...compareObservedClaim(statement, measurement, { geography }),
    }));
    const matches = measurements.filter((row) => row.status === 'supported');
    const conflict = measurements.find((row) => row.status === 'contradicted');
    if (conflict) proof.supportCheck = { status: conflict.status, reason: conflict.reason };
    else if (matches.length === 1) {
      proof.measurement = matches[0].measurement;
      proof.observedPeriod = matches[0].period;
    }
  }
  return normalizeEvidence(observed, proof);
}

function sourceWasRead(source) {
  const proof = source?.proof;
  if (source?.origin === 'web') return !!source.canonicalUrl && !!source.evidenceId && Number.isFinite(proof?.fetchedAt);
  if (source?.origin === 'app_data') return !!source.label && !!proof?.version && !!proof.resultRef;
  if (source?.origin === 'calculation') return !!proof?.resultRef && !!proof.path && Object.hasOwn(proof, 'value');
  return false;
}

function webSupports(source, statement, geography) {
  const support = source.proof?.support;
  return source.origin === 'web' && sourceWasRead(source) && support?.status === 'supported'
    && !!support.location?.paragraph && !!support.text && support.version === source.proof.version
    && arr(support.context).length > 0
    && support.version === source.evidenceId && support.claimVersion === statementKey(statement)
    && namesScope(support.geography || support.text, geography);
}

function observedQuantities(statement, sources, geography) {
  return sources.flatMap(({ origin, proof }) => {
    const measurement = proof?.measurement;
    if (!measurement || (origin !== 'app_data' && origin !== 'calculation')) return [];
    if (origin === 'calculation' && (measurement.value !== proof.value || measurement.unit !== proof.unit)) return [];
    const support = compareObservedClaim(statement, measurement, { geography });
    if (support.status !== 'supported') return [];
    return [{ ...measurement, period: support.period || undefined, resultRef: proof.resultRef, path: proof.path, version: proof.version }];
  });
}

function verificationOf(statement, sources, geography) {
  const read = sources.filter(sourceWasRead);
  if (!read.length) return { error: 'verified_needs_source' };
  const conflict = read.find((s) => s.proof?.supportCheck?.status === 'contradicted');
  if (conflict) return { error: conflict.origin === 'web' ? 'document_claim_unsupported'
    : conflict.origin === 'calculation' ? 'calculation_value_mismatch' : 'tool_claim_unsupported' };
  const quantities = observedQuantities(statement, read, geography);
  const documents = read.filter((s) => webSupports(s, statement, geography)).map((s) => s.proof.support);
  if (quantities.length || documents.length) {
    const periods = new Set([...quantities, ...documents].map((receipt) => receipt.period || ''));
    if (periods.size > 1) return { error: 'observation_scope_mismatch' };
    return { quantities, documents, observationPeriod: periods.values().next().value || undefined };
  }
  if (read.some(({ origin, proof }) => origin === 'calculation' &&
    compareScalarClaim(statement, proof.value, proof.unit)?.status === 'contradicted')) return { error: 'calculation_value_mismatch' };
  return { error: read.some((s) => s.origin !== 'web') ? 'tool_claim_unsupported' : 'document_claim_unsupported' };
}

const verificationErrors = {
  observation_scope_mismatch: {
    why: 'The requested index does not match the subject or period established by the observed evidence.',
    whyJp: '索引に指定した対象または期間が、観測根拠で確認できる範囲と一致しません。',
  },
  verified_needs_source: {
    why: 'A verified claim needs a retrieved document or an observed dataset version or calculation value.',
    whyJp: '確認済みの主張を保存するには、取得した文書、実際に読んだデータセットの版、または観測した計算値が必要です。',
  },
  calculation_value_mismatch: {
    why: 'The statement’s quantities must match the observed calculation values. A conversion needs a unit reported by the calculation.',
    whyJp: '主張の数値を、実際の計算結果と一致させてください。単位を換算する場合は、元の結果に記録された単位が必要です。',
  },
  tool_claim_unsupported: {
    why: 'No observed tool result supports this subject, metric, period and quantity together. Keep the statement as an inference with its basis, or find the matching measurement.',
    whyJp: '対象・指標・期間・数量をまとめて裏づける操作結果がありません。根拠とともに推論として保存するか、該当する観測値を確認してください。',
  },
  document_claim_unsupported: {
    why: 'The retrieved text does not establish this claim. Read the supporting passage for this subject, metric and period, or keep the claim as an inference with its basis.',
    whyJp: '取得した本文からこの主張を確認できません。この対象・指標・期間を裏づける箇所を読むか、根拠とともに推論として保存してください。',
  },
};

function observationBounds(period) {
  if (!period) return {};
  const [start, end] = period.split('/');
  if (start === 'since' || start === 'from') return { from: dateMs(end) };
  if (start === 'until') return { to: endOf(end) };
  if (start === 'as of') return { from: dateMs(end), to: endOf(end) };
  return { from: dateMs(start), to: endOf(end || start) };
}

function scopeMatches(verification, from, to) {
  const observed = observationBounds(verification.observationPeriod);
  return (from == null || from === observed.from) && (to == null || to === observed.to);
}

function observedObjects(verification, objects, statement) {
  const subjects = [...(verification.quantities || []).map((receipt) => receipt.geography),
    ...(verification.documents || []).map((receipt) => receipt.geography || receipt.scope)];
  return arr(objects).filter((object) => object?.name && REF_RE.test(object.ref || '') && namesScope(statement, object.name)
    && subjects.some((subject) => namesScope(subject, object.name)));
}

function sourceKey(source) {
  const proof = source.proof;
  return JSON.stringify([source.origin, source.canonicalUrl || source.label, proof?.fetchedAt, proof?.version,
    source.origin === 'calculation' ? proof?.resultRef : undefined, proof?.path]);
}

function mergeSources(...groups) {
  const sources = new Map();
  for (const source of groups.flat()) {
    const key = sourceKey(source);
    const prior = sources.get(key)?.proof;
    if (!sources.has(key) || (!(prior?.support || prior?.measurement) && (source.proof?.support || source.proof?.measurement))) sources.set(key, source);
  }
  return Array.from(sources.values());
}

/** Atlas's statement → { claim } or { error: {code, why} }. `now` and `existing` (for relations) are the caller's. */
export function claimFromInput(a, now, existing, ctx) {
  const statement = str(a && a.statement, 1000);
  if (statement.length < 3) return { error: { code: 'needs_statement', why: 'a claim needs its statement' } };
  const kind = String((a && a.kind) || 'inferred').toLowerCase();
  if (WRITE_KINDS.indexOf(kind) < 0) return { error: { code: 'kind_not_writable', why: '"' + kind + '" is not chosen when writing — stale and contested come from supersedes / contradicts' } };
  const geography = str(a.place?.name, 120);
  const ev = arr(a.evidence).map((source) => provedSource(source, ctx, kind === 'verified' ? statement : undefined, geography) || normalizeEvidence(source)).filter(Boolean);
  const bad = ev.filter((x) => x.rejected), good = ev.filter((x) => !x.rejected);
  const basis = str(a.basis, 600);
  const verification = kind === 'verified' ? verificationOf(statement, good, geography) : { quantities: [] };
  if (verification.error) return { error: { code: verification.error, ...verificationErrors[verification.error] } };
  const { quantities } = verification;
  if (kind === 'inferred' && !basis) return { error: { code: 'inferred_needs_basis', why: 'an inferred claim must say what it was inferred from (basis)' } };
  const coordinate = (x) => typeof x === 'number' || (typeof x === 'string' && x.trim()) ? Number(x) : NaN;
  const place = a.place && typeof a.place === 'object' ? { name: str(a.place.name, 120), lng: coordinate(a.place.lng), lat: coordinate(a.place.lat) } : null;
  const placed = hasCoordinates(place);
  const refs = Array.from(new Set(arr(a.refs).map((r) => String(r).trim()).filter((r) => REF_RE.test(r)))).slice(0, 12);
  const fromMs = dateMs(a.validFrom), toMs = endOf(a.validTo);
  if ((hasValue(a.validFrom) && fromMs == null) || (hasValue(a.validTo) && toMs == null)) return { error: { code: 'period_invalid', why: 'validFrom and validTo must be valid dates', whyJp: '有効期間の開始日と終了日には実在する日付を指定してください。' } };
  if (fromMs != null && toMs != null && fromMs > toMs) return { error: { code: 'period_reversed', why: 'validFrom is after validTo' } };
  if (kind === 'verified' && !scopeMatches(verification, fromMs, toMs)) {
    return { error: { code: 'observation_scope_mismatch', ...verificationErrors.observation_scope_mismatch } };
  }
  const rel = (x) => Array.from(new Set(arr(x).map((i) => String(i).trim()).filter((i) => ID_RE.test(i)))).slice(0, 12);
  const contradicts = rel(a.contradicts), supersedes = rel(a.supersedes);
  if (existing) {
    const missing = contradicts.concat(supersedes).filter((i) => !existing.has(i));
    if (missing.length) return { error: { code: 'unknown_claim', why: 'no kept claim with id ' + missing.join(', ') } };
  }
  const days = +a.recheckAfterDays;
  if (a.recheckAfterDays != null && !(days >= 1 && days <= 3650)) return { error: { code: 'recheck_period_invalid', why: 'recheckAfterDays is a number of days between 1 and 3650 (or leave it out: no default is invented)' } };
  /* the keys the world graph gave each ref when it was kept: the caller resolves them (async); this only holds what it was handed, for refs it kept */
  const refKeys = {};
  if (ctx && ctx.refKeys && typeof ctx.refKeys === 'object') refs.forEach((r) => { const ks = arr(ctx.refKeys[r]).map((k) => String(k)).filter((k) => /^[a-z_]+:.{1,200}$/i.test(k)); if (ks.length) refKeys[r] = Array.from(new Set(ks)).slice(0, 24); });
  const indexObjects = kind === 'verified' ? observedObjects(verification, refs.map((ref) => ctx?.refObjects?.[ref]), statement) : [];
  return { claim: {
    v: VERSION, kind, statement, basis: basis || undefined,
    sources: mergeSources(good), quantities: quantities.length ? quantities : undefined,
    place: (place && (place.name || placed)) ? { name: place.name || undefined, lng: placed ? place.lng : undefined, lat: placed ? place.lat : undefined } : undefined,
    validFromMs: fromMs, validToMs: toMs, observationPeriod: verification.observationPeriod,
    refs, refKeys: Object.keys(refKeys).length ? refKeys : undefined, indexObjects,
    recheckAfterMs: days >= 1 ? Math.round(days * 864e5) : undefined, contradicts, supersedes,
    topic: str(a.topic, 80) || undefined,
    lang: str(a.lang, 12) || undefined,
    rejectedEvidence: bad.length ? bad.map((x) => x.url) : undefined,
  } };
}

export function normalize(e) {
  if (!e || typeof e !== 'object' || !ID_RE.test(String(e.id || ''))) return null;
  const statement = str(e.statement, 1000); if (!statement) return null;
  const kind = KINDS.indexOf(e.kind) >= 0 ? e.kind : 'inferred';
  const o = Object.assign({}, e, { v: VERSION, id: String(e.id), kind, statement, at: +e.at || 0, updatedAt: +e.updatedAt || +e.at || 0,
    sources: arr(e.sources).filter((source) => source && typeof source === 'object'), refs: arr(e.refs), contradicts: arr(e.contradicts), supersedes: arr(e.supersedes) });
  /* Old rows remain available with their ids, relations and leads. No receipt can be inferred from their shape. */
  const wasVerified = kind === 'verified' || e.wasKind === 'verified';
  const verification = wasVerified ? verificationOf(statement, o.sources, o.place?.name) : {};
  o.observationPeriod = verification.observationPeriod;
  o.indexObjects = observedObjects(verification, o.indexObjects, statement);
  if (verification.quantities?.length) o.quantities = verification.quantities;
  else delete o.quantities;
  if (wasVerified && (verification.error || !scopeMatches(verification, o.validFromMs, o.validToMs))) {
    if (kind === 'verified') o.kind = 'inferred';
    o.wasKind = 'verified';
    o.verificationUnobserved = true;
  }
  return o;
}


/** has the period this claim was stated for ended? (derived at read time — nothing is rewritten) */
export const expired = (c, now) => c.validToMs != null && +now > c.validToMs;

const DAY = 864e5;
/** how a kept claim stands against time and against its sources, at `now`: derived at read time, nothing is rewritten */
export function standing(c, now) {
  const base = c.verifiedAt || c.at || 0;
  const ageDays = base ? Math.max(0, Math.floor((+now - base) / DAY)) : null;
  const web = (c.sources || []).filter((s) => s.url);
  return {
    ageDays,
    periodEnded: expired(c, now),
    recheckDue: !!c.verificationUnobserved || (c.recheckAfterMs != null && base > 0 && (+now - base) > c.recheckAfterMs),
    recheckAfterDays: c.recheckAfterMs != null ? Math.round(c.recheckAfterMs / DAY) : undefined,
    sourceChanged: !!c.sourceChanged,
    lastCheckedAt: c.lastCheckedAt || undefined,
    neverChecked: web.length > 0 && !web.some((s) => s.lastCheck),
    verificationUnobserved: c.verificationUnobserved || undefined,
  };
}

/** every key a claim answers to: its refs, and the keys the graph gave them when it was kept */
const claimKeys = (c, refs = arr(c.refs)) => {
  const out = new Set(refs);
  refs.forEach((r) => arr(c.refKeys?.[r]).forEach((k) => out.add(k)));
  return out;
};

function sameClaimScope(a, b) {
  if ((a.validFromMs ?? null) !== (b.validFromMs ?? null) || (a.validToMs ?? null) !== (b.validToMs ?? null)) return false;
  const aPlaced = hasCoordinates(a.place), bPlaced = hasCoordinates(b.place);
  if (aPlaced && bPlaced && (a.place.lat !== b.place.lat
    || (a.place.lng !== b.place.lng && !(Math.abs(a.place.lng) === 180 && Math.abs(b.place.lng) === 180)))) return false;
  const aRefs = arr(a.refs), bRefs = arr(b.refs);
  if (!aRefs.length && !bRefs.length) return aPlaced && bPlaced || !a.place && !b.place;
  const refKeys = (c, r) => [r, ...arr(c.refKeys?.[r])];
  const sameRefs = (c1, refs1, c2, refs2) => refs1.every((r1) => {
    const keys = new Set(refKeys(c1, r1));
    return refs2.some((r2) => refKeys(c2, r2).some((k) => keys.has(k)));
  });
  return sameRefs(a, aRefs, b, bRefs) && sameRefs(b, bRefs, a, aRefs);
}

function mergeRefKeys(a, b, refs) {
  const entries = refs.map((r) => [r, Array.from(new Set(arr(a.refKeys?.[r]).concat(arr(b.refKeys?.[r]))))]);
  const keys = entries.filter(([, values]) => values.length);
  return keys.length ? Object.fromEntries(keys) : undefined;
}

const OUTCOMES = ['confirmed', 'changed', 'gone', 'unreachable'];
/** record what was seen when a claim's sources were read again. results: [{ source: url | dataset label, outcome, note?, evidence? }]
    → { claim, applied[], rejected[] } (a new object; nothing is mutated). confirmed / changed must say what the source says now (note). */
export function applyRecheck(claim, results, now, context) {
  const applied = [], rejected = [];
  const sources = arr(claim.sources).map((s) => Object.assign({}, s));
  arr(results).forEach((r) => {
    const outcome = String((r && r.outcome) || '').toLowerCase();
    const raw = String((r && r.source) || '').trim();
    if (OUTCOMES.indexOf(outcome) < 0) { rejected.push({ source: raw, code: 'outcome_unknown', why: 'outcome is one of ' + OUTCOMES.join(', ') }); return; }
    let key = raw; if (/^https?:/i.test(raw)) { const c = canonicalizeUrl(raw); key = c.ok ? c.key : raw; }
    const matches = sources.filter((x) => (x.canonicalUrl && x.canonicalUrl === key) || (x.label && x.label === raw) || (x.url && x.url === raw));
    if (!matches.length) { rejected.push({ source: raw, code: 'not_a_source_of_this_claim', why: "the claim's sources are: " + sources.map((x) => x.url || x.label).join(', ') }); return; }
    const note = str(r.note, 300);
    const read = outcome === 'confirmed' || outcome === 'changed';
    if (read && note.length < 3) { rejected.push({ source: raw, code: 'needs_note', why: outcome + ' must say what the source says now (note): a re-check nobody can read back is not one' }); return; }
    const s = matches[0];
    let observation;
    if (read) {
      const evidence = s.url ? { ...r.evidence, url: s.url } : { ...r.evidence, origin: s.origin, dataset: s.label };
      observation = provedSource(evidence, context, claim.statement, claim.place?.name);
      if (!sourceWasRead(observation)) {
        rejected.push({ source: raw, code: 'recheck_needs_observation', why: 'read this source again and pass the observed evidence with the outcome',
          whyJp: 'この出典をもう一度読み、確認結果とともに観測した根拠を指定してください。' });
        return;
      }
      if (outcome === 'confirmed') {
        const verification = verificationOf(claim.statement, [observation], claim.place?.name);
        if (verification.error) {
          rejected.push({ source: raw, code: verification.error, ...verificationErrors[verification.error] });
          return;
        }
      }
    }
    for (const match of matches) {
      if (outcome === 'confirmed') Object.assign(match, observation);
      match.lastCheck = { at: +now, outcome, note: note || undefined, observation };
    }
    applied.push({ source: s.url || s.label, outcome });
  });
  const out = Object.assign({}, claim, { sources, updatedAt: +now });
  if (applied.length) {
    out.lastCheckedAt = +now;
    const proved = sources.filter(sourceWasRead);
    const web = proved.filter((s) => s.url);
    const recheckable = web.length ? web : proved;
    const last = (s) => (s.lastCheck ? s.lastCheck.outcome : null);
    if (applied.some((s) => s.outcome === 'confirmed') && recheckable.every((s) => last(s) === 'confirmed')) {
      out.verifiedAt = +now;
      out.sourceChanged = false;
      if (out.kind === 'inferred' && out.verificationUnobserved && !verificationOf(out.statement, sources, out.place?.name).error) out.kind = 'verified';
      if (out.kind === 'verified') delete out.verificationUnobserved;
    }
    if (proved.some((s) => last(s) === 'changed')) out.sourceChanged = true;
    /* nothing left to check again: no longer verified (the write rule, applied to what the world did since) */
    if (proved.length && proved.every((s) => last(s) === 'gone') && out.kind === 'verified') {
      out.wasKind = out.wasKind || 'verified'; out.kind = 'inferred';
      out.basis = out.basis || ('Was verified from ' + sources.map((s) => s.url || s.label).join(', ') + '; none of those was found when read again.');
    }
  }
  return { claim: out, applied, rejected };
}

const terms = (q) => String(q || '').normalize('NFKC').toLowerCase().split(/[\s　]+/).filter(Boolean);

/** Rank what a question needs. ⚠ A query is a FILTER ON WHAT IT NAMES: terms (any may match, ranked by how many),
    a place + radius, a world ref, a date the claim's period must contain. Verified outranks inferred, which outranks
    contested; stale is left out unless asked for (and counted). */
export function recall(claims, q, now, opts) {
  q = q || {};
  const T = terms(q.query || q.text), want = Array.isArray(q.kinds) && q.kinds.length ? q.kinds : null;
  const refs = arr(q.refs).concat(q.ref ? [q.ref] : []).map(String);
  const at = q.at != null ? dateMs(q.at) : null;
  const near = q.near && isFinite(+q.near.lng) && isFinite(+q.near.lat) ? { lng: +q.near.lng, lat: +q.near.lat, km: +q.near.km > 0 ? +q.near.km : 300 } : null;
  const keysOf = (opts && opts.keysOf) || null;   /* ref -> the keys the world graph gives it (the caller resolved them); absent: literal refs only */
  const wantKeys = new Set(); refs.forEach((r) => { wantKeys.add(r); arr(keysOf && keysOf[r]).forEach((k) => wantKeys.add(k)); });
  let omittedStale = 0;
  const rows = [];
  (claims || []).forEach((c) => {
    if (!want && c.kind === 'stale' && !q.includeStale) { omittedStale++; return; }
    if (want && want.indexOf(c.kind) < 0) return;
    let score = 0;
    const bound = c.kind === 'verified' || (c.wasKind === 'verified' && !c.verificationUnobserved && c.kind !== 'inferred');
    const indexedRefs = bound ? arr(c.indexObjects).map((object) => object.ref) : arr(c.refs);
    if (T.length) {
      const hay = (bound ? [c.statement] : [c.statement, c.topic, c.place?.name, c.basis, ...(c.sources || []).map((s) => s.title)])
        .join('\n').normalize('NFKC').toLowerCase();
      const hit = T.filter((t) => hay.indexOf(t) >= 0).length; if (!hit) return; score += hit / T.length;
    }
    let via = null;
    if (refs.length) {
      if (refs.some((r) => indexedRefs.includes(r))) { score += 1; via = 'ref'; }
      else if ([...claimKeys(c, indexedRefs)].some((k) => wantKeys.has(k))) { score += 0.9; via = 'same-object'; }
      else return;
    }
    const st = standing(c, now);
    if (q.due && !(st.recheckDue || st.periodEnded || st.sourceChanged)) return;
    if (near) {
      const places = (bound ? arr(c.indexObjects) : [c.place]).filter(hasCoordinates);
      const d = Math.min(...places.map(({ lng, lat }) => haversineKm(near.lng, near.lat, lng, lat)));
      if (d > near.km) return;
      score += 1 - d / (near.km * 2);
    }
    if (at != null) {
      const bounds = observationBounds(c.observationPeriod);
      const from = bounds.from ?? c.validFromMs, to = bounds.to ?? c.validToMs;
      if ((bound && from == null && to == null) || (from != null && at < from) || (to != null && at > to)) return;
      score += 0.5;
    }
    const tier = c.kind === 'verified' ? 2 : c.kind === 'inferred' ? 1 : 0;
    rows.push({ c, score, tier, via, st });
  });
  rows.sort((x, y) => (y.score - x.score) || (y.tier - x.tier) || (y.c.updatedAt - x.c.updatedAt));
  const out = rows.map((r) => Object.assign({}, r.c, { expired: r.st.periodEnded, standing: r.st }, r.via === 'same-object' ? { matchedVia: 'same-object' } : {}));
  return { claims: out, omittedStale };
}

/** "load only what is needed": the first claims whose rendered text fits the budget (never fewer than one) */
export function withinBudget(claims, budgetChars, limit) {
  const out = []; let used = 0;
  for (const c of claims) {
    if (out.length >= limit) break;
    const cost = c.statement.length + (c.basis ? c.basis.length : 0) + 120;
    if (out.length && used + cost > budgetChars) break;
    out.push(c); used += cost;
  }
  return { shown: out, cut: claims.length - out.length };
}

/** the store: remember() applies the relations, so a stale / contested mark is the store's doing and not the caller's */
export function makeKnowledgeStore(backend) {
  const B = backend || memoryBackend();
  let cache = null, loading = null, writes = Promise.resolve();
  const subs = [];
  const emit = () => subs.slice().forEach((f) => { try { f(); } catch (_) { } });
  const load = async () => {
    if (cache) return cache;
    if (!loading) loading = Promise.resolve().then(() => B.all()).then((all) => {
      cache = new Map();
      for (const row of all || []) {
        const claim = normalize(row);
        if (claim) cache.set(claim.id, claim);
      }
      return cache;
    }).finally(() => { loading = null; });
    return loading;
  };
  const write = (operation) => {
    const run = writes.then(operation);
    writes = run.catch(() => {});
    return run;
  };
  const API = {
    async list() { const m = await load(); return Array.from(m.values()).sort((a, b) => b.updatedAt - a.updatedAt); },
    async get(id) { const m = await load(); const e = m.get(String(id)); return e ? JSON.parse(JSON.stringify(e)) : null; },
    async count() { return (await load()).size; },
    /** Keep one claim. Matching statements for the same subjects and period share a record. */
    remember: (claim, now) => write(async () => {
      const t = +now || Date.now();
      const { m, n, twin, marked } = await B.mutateAll((persisted) => {
        const m = new Map(persisted.map(normalize).filter(Boolean).map((row) => [row.id, row]));
        if (claim.supersedes.concat(claim.contradicts).some((id) => !m.has(id))) throw new Error('unknown_claim');
        const twin = Array.from(m.values()).find((c) => c.kind !== 'stale' && !c.verificationUnobserved
          && !claim.supersedes.includes(c.id) && !claim.contradicts.includes(c.id)
          && sameClaimScope(c, claim) && sameStatement(c, claim));
        const marked = [], rows = [];
        let n;
        if (twin) {
          const sources = mergeSources(twin.sources, claim.sources.map((source) => {
            const support = source.proof?.support;
            if (support?.claimVersion !== statementKey(claim.statement) ||
                statementIdentity(twin.statement) !== statementIdentity(claim.statement)) return source;
            return { ...source, proof: { ...source.proof, support: { ...support, claimVersion: statementKey(twin.statement) } } };
          }));
          const kind = twin.kind === 'contested' ? twin.kind : (claim.kind === 'verified' ? 'verified' : twin.kind);
          const refs = Array.from(new Set(twin.refs.concat(claim.refs)));
          const place = hasCoordinates(claim.place) && !hasCoordinates(twin.place) ? claim.place : twin.place || claim.place;
          n = normalize(Object.assign({}, twin, { kind, sources, place, basis: twin.basis || claim.basis, refs, refKeys: mergeRefKeys(twin, claim, refs),
            indexObjects: [...new Map(arr(twin.indexObjects).concat(arr(claim.indexObjects)).map((object) => [object.ref, object])).values()],
            contradicts: Array.from(new Set(twin.contradicts.concat(claim.contradicts))), supersedes: Array.from(new Set(twin.supersedes.concat(claim.supersedes))), updatedAt: t }));
        } else {
          n = normalize(Object.assign({}, claim, { id: newId(t), at: t, updatedAt: t }));
        }
        const touch = (id, patch) => {
          const u = normalize(Object.assign({}, m.get(id), patch, { updatedAt: t }));
          rows.push(u); m.set(id, u); marked.push(id);
        };
        for (const id of n.supersedes) { const cur = m.get(id); if (cur && cur.kind !== 'stale') touch(id, { kind: 'stale', wasKind: cur.wasKind || cur.kind, supersededBy: n.id }); }
        if (n.contradicts.length) {
          n.wasKind = n.wasKind || n.kind; n.kind = 'contested';
          for (const id of n.contradicts) { const cur = m.get(id); if (cur && cur.kind !== 'stale') touch(id, { kind: 'contested', wasKind: cur.wasKind || cur.kind, contradicts: Array.from(new Set(cur.contradicts.concat([n.id]))) }); }
        }
        rows.push(n); m.set(n.id, n);
        return { rows, result: { m, n, twin, marked } };
      });
      // An in-flight read can finish before or after the transaction. Publish the committed map last.
      if (loading) await loading.catch(() => {});
      cache = m; emit();
      return { claim: JSON.parse(JSON.stringify(n)), merged: !!twin, marked };
    }),
    /** apply what a re-read of the sources observed -> { claim, applied, rejected } | null when no such claim */
    recheck: (id, results, now, context) => write(async () => {
      const m = await load(); const cur = m.get(String(id)); if (!cur) return null;
      const r = applyRecheck(cur, results, +now || Date.now(), context);
      if (!r.applied.length) return { claim: JSON.parse(JSON.stringify(cur)), applied: [], rejected: r.rejected };
      const n = normalize(r.claim); await B.put(n); m.set(n.id, n); emit();
      return { claim: JSON.parse(JSON.stringify(n)), applied: r.applied, rejected: r.rejected };
    }),
    /** the account copy's way in: a claim exactly as it is (its id, times and marks already decided); the newer of two is kept */
    adopt: (e) => write(async () => { const n = normalize(e); if (!n) return false; const m = await load(); const cur = m.get(n.id); if (cur && cur.updatedAt >= n.updatedAt) return false; await B.put(n); m.set(n.id, n); emit(); return true; }),
    adoptMany: (claims, account) => write(async () => {
      if (!claims.length) return 0;
      const { m, count } = await B.mutateAll((persisted) => {
        const m = new Map(persisted.map(normalize).filter(Boolean).map((row) => [row.id, row]));
        const forgotten = new Set(persisted.filter(row => row.deletedAt).map(row => row.id));
        const cutoff = persisted.find(row => row.id === '@forget-all:' + account)?.deletedAt || 0;
        const rows = [];
        for (const record of claims) {
          const n = normalize(record), current = n && m.get(n.id);
          if (!n || forgotten.has(n.id) || (cutoff && n.at <= cutoff) || (current && current.updatedAt >= n.updatedAt)) continue;
          rows.push(n);
          m.set(n.id, n);
        }
        return { rows, result: { m, count: rows.length } };
      });
      if (loading) await loading.catch(() => {});
      cache = m;
      if (count) emit();
      return count;
    }),
    /** note (or clear, with 0) which claims the account copy holds, WITHOUT touching updatedAt and without telling listeners (a sync mark is not a change of knowledge) */
    markSynced: (ids, at) => write(async () => { const m = await load(); for (const id of ids) { const cur = m.get(String(id)); if (!cur) continue; const n = Object.assign({}, cur, { syncedAt: +at || undefined }); await B.put(n); m.set(n.id, n); } }),
    forget: (id) => write(async () => { const m = await load(); if (!m.has(String(id))) return false; await B.del(String(id)); m.delete(String(id)); emit(); return true; }),
    clear: () => write(async () => {
      const removed = await B.mutateAll((persisted) => {
        const remove = persisted.filter(row => !row.deletedAt).map(row => row.id);
        return { rows: [], remove, result: remove.length };
      });
      if (loading) await loading.catch(() => {});
      cache = new Map(); emit();
      return removed;
    }),
    deletionLog: async (account) => (await B.all()).filter(row => row.deletedAt && row.account === account),
    recordDeletion: ({ id, account, deletedAt, all, pending }) => write(async () => {
      const markerId = all ? '@forget-all:' + account : String(id);
      const { m, removed } = await B.mutateAll((persisted) => {
        const existing = persisted.find(row => row.id === markerId && row.deletedAt);
        const marker = existing?.deletedAt > deletedAt ? existing : { id: markerId, account, deletedAt, all, pending };
        const m = new Map(persisted.map(normalize).filter(Boolean).map(row => [row.id, row]));
        const remove = [...m.values()].filter(row => all ? (pending || row.at <= marker.deletedAt) : row.id === markerId)
          .map(row => row.id);
        for (const key of remove) m.delete(key);
        return { rows: [marker], remove, result: { m, removed: remove.length } };
      });
      if (loading) await loading.catch(() => {});
      cache = m;
      if (removed) emit();
      return removed;
    }),
    acknowledgeDeletion: (entry) => write(() => B.mutate(entry.id, current =>
      current?.account === entry.account && current.deletedAt === entry.deletedAt ? { ...current, pending: false } : current)),
    on(fn) { if (typeof fn === 'function') subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
  };
  return API;
}

export { memoryBackend, idbBackend };
