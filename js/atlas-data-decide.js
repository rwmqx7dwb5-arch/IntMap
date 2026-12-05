import { R, note, warn } from './atlas-legacy-result.js';
import { modelCallKey } from './atlas-model-call-key.js';
import { webEvidence } from './atlas-web-evidence.js';
import { atPath } from './atlas-working-memory.js';
import { INPUT_LIMITS, LIQUID_DECISION_MODEL } from '../supabase/functions/_shared/atlas-input-limits.js';

// The bounds of the Atlas Decision API request. Source ranges and their continuation
// are explicit rather than relying on the provider to silently shorten the input.
const TEXT_LIMIT = 10500;
export const DECISION_CANDIDATE_LIMIT = 24;
const DESCRIPTION_LIMIT = 400;
const selectionCache = new WeakMap();

function probability(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

async function askDecision(input, K, turn, signal) {
  signal?.throwIfAborted();
  const prompt = JSON.stringify(input);
  if (prompt.length > INPUT_LIMITS.LEGACY_PROMPT_CHARS) return null;
  let answer;
  try {
    answer = await K.askAIJSONEnvelope(prompt, '', null,
      { ...turn, signal, task: 'atlas_decide', webMode: 'off' });
  } catch (_) { signal?.throwIfAborted(); return null; }
  signal?.throwIfAborted();
  return answer?.meta?.modelServed === LIQUID_DECISION_MODEL ? answer.data : null;
}

function describe(parts) {
  const value = parts.filter(part => part != null && part !== '').map(part =>
    typeof part === 'string' ? part : JSON.stringify(part)).join(' · ');
  return value.slice(0, DESCRIPTION_LIMIT).replace(/[\uD800-\uDBFF]$/u, '');
}

function candidatesFrom(ref, registry, capabilities) {
  if (ref.kind === 'dataset-fields') {
    const record = registry?.get(ref.dataset);
    if (!record || record.stale || record.kind !== 'vector') return null;
    const version = registry.versionOf(record.id);
    return { version, rows: record.fields.map(field => ({
      id: field.name, name: field.label || field.title,
      description: describe([field.name, field.label || field.title, field.type, field.unit, field.description]),
    })) };
  }
  if (ref.kind === 'datasets' && registry) {
    return { rows: registry.list().filter(record => !record.stale).map(record => ({
      id: record.id, name: record.title, version: registry.versionOf(record.id),
      description: describe([record.id, record.title, record.kind, record.time, record.bounds,
        record.provenance?.source, record.fields?.map(field => field.name)]),
    })) };
  }
  if (ref.kind === 'capabilities' && capabilities) {
    return { rows: capabilities.all().filter(cap => !cap.withdrawn && (!ref.category || ref.category === cap.category)).map(cap => ({
      id: cap.id, name: cap.legacy,
      description: describe([cap.id, cap.description, cap.category, cap.targetPolicy?.kind, cap.produces]),
    })) };
  }
  return null;
}

async function candidateSnapshot(ref, registry, capabilities) {
  const found = candidatesFrom(ref, registry, capabilities);
  if (!found) return null;
  let rows = found.rows;
  if (ref.ids !== undefined) {
    if (!Array.isArray(ref.ids) || new Set(ref.ids).size !== ref.ids.length) return null;
    const indexed = new Map(rows.map(row => [row.id, row]));
    rows = ref.ids.map(id => indexed.get(id));
    if (rows.some(row => !row)) return null;
  }
  const identity = JSON.stringify(rows.map(({ id, name, version, description }) => [id, name, version, description]));
  const version = found.version ?? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(identity))), byte => byte.toString(16).padStart(2, '0')).join('');
  return { rows, identity, version };
}

function selectionFrom(data, rows, multiple) {
  if (!data) return null;
  const ids = new Set(rows.map(row => row.id));
  const indexed = data.index === null ? null : Number.isInteger(data.index) ? rows[data.index]?.id : undefined;
  const choices = multiple ? data.choices : indexed === null ? [] : [indexed];
  if ((!multiple && (indexed === undefined || !probability(data.probability)))
    || (multiple && ((data.index !== undefined && indexed === undefined)
      || (data.probability !== undefined && !probability(data.probability))))
    || !Array.isArray(choices) || new Set(choices).size !== choices.length || choices.some(choice => !ids.has(choice))
    || (multiple && indexed != null && !choices.includes(indexed))) return null;
  const matches = data.matches;
  if (matches !== undefined && (!multiple || !Array.isArray(matches) || matches.length !== choices.length
    || matches.some((match, i) => match?.id !== choices[i] || !probability(match.probability)))) return null;
  const id = indexed ?? choices[0] ?? null;
  const status = choices.length ? (data.status === 'partial_evidence' ? 'partial_evidence' : 'matched')
    : data.status === 'insufficient' || data.status === 'insufficient_evidence'
      ? 'insufficient_evidence' : data.status === 'no_match' ? 'no_match' : 'no_match_or_insufficient';
  return { id, probability: data.probability ?? null, ...(multiple && { choices, ...(matches && { matches }) }), status, basis: 'liquid' };
}

async function select(question, rows, multiple, K, turn, signal, cacheKey) {
  const input = { question, candidates: rows.map(row => row.description),
    ...(multiple && { mode: 'select', multiple, candidateIds: rows.map(row => row.id) }) };
  if (!cacheKey) return selectionFrom(await askDecision(input, K, turn, signal), rows, multiple);
  if (typeof K.askAIJSONEnvelope !== 'function') return null;
  let cache = selectionCache.get(K.askAIJSONEnvelope);
  if (!cache) selectionCache.set(K.askAIJSONEnvelope, cache = new Map());
  const key = JSON.stringify([input, cacheKey]);
  if (cache.has(key)) return cache.get(key);
  const selected = selectionFrom(await askDecision(input, K, turn, signal), rows, multiple);
  if (selected) {
    cache.set(key, selected);
    // Use the same retention count as turn records in working memory. Unavailable calls stay retryable.
    if (cache.size > 80) cache.delete(cache.keys().next().value);
  }
  return selected;
}

async function heldText(ref, dctx, K, getRegistry, turn, signal, legacy) {
  const { kind, id, version, row, field, page, path } = ref;
  if ((!legacy && (typeof version !== 'string' || !version)) || (kind !== 'dataset-text' && !id)) return null;
  if (kind === 'dataset-text') {
    const registry = await getRegistry();
    const dataset = ref.dataset;
    const record = registry?.get(dataset);
    const received = registry?.versionOf(dataset);
    if (!record || record.kind !== 'vector' || record.stale || (!legacy && received !== version)
      || !Number.isInteger(row) || row < 1 || row > record.count || !record.fields.some(f => f.name === field)) return null;
    const [entry] = await record.attributeRows(row - 1, 1);
    return { text: entry?.properties?.[field], external: true, source: { kind, dataset, version: received, row, field },
      current: () => registry.get(dataset) === record && registry.versionOf(dataset) === received && !registry.stale(dataset) };
  }
  if (kind === 'web' && id === version) {
    const ctx = { turn: turn.turnId, reader: turn.turnId };
    const document = webEvidence.decisionDocument(id, ctx);
    return document && { ...document, source: { kind, id, version, url: document.url, title: document.title } };
  }
  if (kind === 'attachment' && id === version) {
    const ledger = K.ATTACH_LOG;
    const attachmentTurn = dctx?.turnId ?? K._curTurn;
    if (!Number.isInteger(attachmentTurn)) return null;
    const record = await ledger?.openVersion(attachmentTurn, version);
    if (!record) return null;
    const source = { kind, id, version, name: record.name };
    const current = () => ledger.hasVersion(attachmentTurn, version);
    if (record.kind === 'text' && page == null) {
      return { text: record.text, upstreamIncomplete: record.incompleteText ?? (record.truncated ? null : false), source, current, external: true };
    }
    if (record.kind === 'doc' && record.mime === 'application/pdf' && Number.isInteger(page) && page > 0) {
      const { pdfText } = await import('./pdf-document.js');
      const bytes = Uint8Array.from(atob(record.b64), ch => ch.charCodeAt(0));
      const document = await pdfText(bytes, page, signal);
      return { text: document.text, source: { ...source, page, pages: document.pages },
        missing: document.reason, current, external: true };
    }
    return { source, current, missing: record.kind === 'doc' ? 'page_required' : 'no_held_text' };
  }
  if (kind === 'result') {
    const memory = K.workingMemory;
    const held = await memory?.decisionResult(id, version);
    if (!held) return null;
    let text = held.text;
    if (path !== undefined) {
      let found;
      try { found = atPath(JSON.parse(text), path); } catch (_) { found = null; }
      text = typeof found?.value === 'string' ? found.value : undefined;
    }
    return { text, current: held.current, external: held.external,
      source: { kind, id, version, ...(path !== undefined && { path }) },
      ...(!held.text && { missing: 'result_body_unavailable' }) };
  }
  return null;
}

function splitSurrogate(text, i) {
  return i > 0 && i < text.length && /[\uD800-\uDBFF]/.test(text[i - 1]) && /[\uDC00-\uDFFF]/.test(text[i]);
}

function sourceWindow(text, range, question) {
  const { start = 0, end = text.length } = range ?? {};
  if (![start, end].every(Number.isSafeInteger) || start < 0 || end <= start || end > text.length
    || splitSurrogate(text, start) || splitSurrogate(text, end)) return null;
  let usedEnd = Math.min(end, start + TEXT_LIMIT);
  // In addition to the Decision task's text limit, the legacy request limits the
  // serialized JSON. Escaped control characters can expand to six characters.
  const envelopeChars = JSON.stringify({ question, text: '' }).length;
  if (JSON.stringify(text.slice(start, usedEnd)).length - 2 + envelopeChars > INPUT_LIMITS.LEGACY_PROMPT_CHARS) {
    let low = start, high = usedEnd;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (JSON.stringify(text.slice(start, mid)).length - 2 + envelopeChars > INPUT_LIMITS.LEGACY_PROMPT_CHARS) high = mid - 1;
      else low = mid;
    }
    usedEnd = low;
  }
  if (splitSurrogate(text, usedEnd)) usedEnd--;
  let body = text.slice(start, usedEnd);
  if (usedEnd < end) {
    // Prefer a sentence or paragraph boundary inside the request budget.
    const boundary = Array.from(body.matchAll(/(?:[。！？!?]+|\.(?=\s)|\r?\n\r?\n)\s*/gu)).at(-1);
    if (boundary) {
      body = body.slice(0, boundary.index + boundary[0].length);
      usedEnd = start + body.length;
    }
  }
  return { body, requested: { start, end }, processed: { start, end: usedEnd } };
}

function exactSpans(answer, body, absoluteStart) {
  if (answer?.offsets !== 'unicode_code_points' || typeof answer.truncated !== 'boolean' || !Array.isArray(answer.spans)) return null;
  const points = Array.from(body);
  const positions = [absoluteStart];
  for (const point of points) positions.push(positions.at(-1) + point.length);
  const verified = [];
  for (const span of answer.spans) {
    const { start, end, text, probability: p } = span ?? {};
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end > points.length
      || points.slice(start, end).join('') !== text || !probability(p)) return null;
    verified.push({ start, end, text, probability: p, sourceRange: { start: positions[start], end: positions[end] } });
  }
  return verified;
}

function selectionArgumentsValid(rows) {
  return rows.length >= 2 && rows.length <= DECISION_CANDIDATE_LIMIT
    && new Set(rows.map(row => row?.id)).size === rows.length
    && rows.every(row => typeof row?.id === 'string' && row.id && row.id.length <= 200
      && typeof row.description === 'string' && row.description.trim() && row.description.length <= DESCRIPTION_LIMIT);
}

export async function chooseSearchCapabilities(question, ids, context, K) {
  const scoped = ids.slice(0, DECISION_CANDIDATE_LIMIT);
  const result = await decideFromData({ question, multiple: true, candidatesRef: { kind: 'capabilities', ids: scoped } }, context, K);
  const selection = result.meta?.selection;
  return selection ? { ...selection, availableCandidates: ids.length } : null;
}

export async function chooseHeldDatasets(action, bounds, context, K, registry, gis) {
  // Apply the catalogue's filters before asking which eligible held record matches the wording.
  const scope = await gis.remote({ ...action, bounds: bounds || action.bounds, q: undefined, limit: DECISION_CANDIDATE_LIMIT },
    { signal: context.signal });
  const records = (scope?.entries || []).filter(entry => registry.get(entry.id) && !registry.stale(entry.id));
  if (records.length < 2) return null;
  const result = await decideFromData({ question: action.q, candidatesRef: { kind: 'datasets', ids: records.map(entry => entry.id) } },
    context, K, () => registry);
  const selection = result.meta?.selection;
  return selection ? { ...selection, availableCandidates: scope.total, candidate: records.find(entry => entry.id === selection.id) } : null;
}

export async function decideFromData(action, dctx, K, getRegistry) {
  const { L, esc } = K;
  const fail = (code, message, details) => R(false, warn(esc(message)),
    { meta: { code, decisionGap: { reason: code, ...details }, userGoalSatisfied: false } });
  const turn = modelCallKey(dctx, K);
  turn.turnId ||= dctx?.operationId;
  if (turn.parentTurnId) return fail('decision_parent_required', L('Ask the parent Atlas turn to run this decision.', '親のAtlasターンでこの判断を実行してください。'));
  const signal = dctx?.signal ?? K.turnSignal?.();
  const { question, candidates, candidatesRef, sourceRef, dataset, row, field, multiple = false } = action;
  if (typeof question !== 'string' || !question.trim() || question.length > 900) {
    return fail('decision_question_invalid', L('Provide a decision question of up to 900 characters.', '900文字以内で判断条件を指定してください。'));
  }
  const legacySource = dataset !== undefined || row !== undefined || field !== undefined;
  if ([candidates !== undefined, candidatesRef !== undefined, sourceRef !== undefined, legacySource].filter(Boolean).length !== 1
    || (multiple && !candidates && !candidatesRef)) {
    return fail('decision_mode_invalid', L('Specify one source or one set of candidates.', '原文参照か候補のいずれか一つを指定してください。'));
  }
  if (candidates !== undefined || candidatesRef !== undefined) {
    const registry = candidatesRef && candidatesRef.kind !== 'capabilities' ? await getRegistry() : null;
    const snapshot = candidatesRef && await candidateSnapshot(candidatesRef, registry, K.CAPS);
    if (candidatesRef && (!snapshot || (candidatesRef.version !== undefined && candidatesRef.version !== snapshot.version)
      || (candidatesRef.kind === 'dataset-fields' && !candidatesRef.version))) {
      return fail('decision_candidates_unavailable', L('The candidate reference or edition is unavailable.', '指定された候補かその版がありません。'),
        snapshot ? { currentVersion: snapshot.version } : undefined);
    }
    const rows = snapshot?.rows ?? candidates;
    const exactId = !multiple && snapshot && (() => {
      const key = question.trim();
      const sameId = rows.find(candidate => candidate.id === key);
      if (sameId) return sameId.id;
      const names = rows.filter(candidate => candidate.name === key);
      return names.length === 1 ? names[0].id : null;
    })();
    if (!exactId && (!Array.isArray(rows) || !selectionArgumentsValid(rows))) {
      return fail('decision_candidate_count', L('Provide 2–24 distinct candidate IDs and short descriptions.', '2〜24件の重複のない候補IDと短い説明を指定してください。'),
        snapshot && { candidateCount: rows.length, candidatesRef: { ...candidatesRef, version: snapshot.version } });
    }
    const selection = exactId ? { id: exactId, probability: null, status: 'matched', basis: 'exact' }
      : await select(question, rows, multiple, K, turn, signal, snapshot && [snapshot.version, snapshot.identity]);
    if (!selection) return fail('decision_unavailable', L('Liquid did not return a usable decision.', 'Liquidから有効な判断結果を取得できませんでした。'));
    const current = snapshot && await candidateSnapshot(candidatesRef, registry, K.CAPS);
    if (snapshot && (current?.identity !== snapshot.identity || current.version !== snapshot.version)) {
      return fail('decision_candidates_changed', L('The candidates changed during selection.', '選別中に候補が変わりました。'));
    }
    const selectedCount = multiple ? selection.choices.length : Number(selection.id !== null);
    const summary = selectedCount ? (multiple ? selection.choices.join(', ') : selection.id)
      : L('No suitable candidate could be determined.', '該当候補を特定できませんでした。');
    return R(true, note(esc(summary)), { meta: {
      selection: { ...selection, candidateCount: rows.length,
        ...(snapshot && { candidatesRef: { ...candidatesRef, version: snapshot.version },
          candidateVersions: Object.fromEntries(rows.filter(r => r.version).map(r => [r.id, r.version])) }) },
      userGoalSatisfied: selection.status === 'matched' || selection.status === 'no_match',
    } });
  }

  const ref = sourceRef || { kind: 'dataset-text', dataset, row, field };
  let held;
  try { held = await heldText(ref, dctx, K, getRegistry, turn, signal, legacySource); }
  catch (e) {
    signal?.throwIfAborted();
    return fail('decision_source_unreadable', L('The held source could not be read.', '保持済み資料を読み取れませんでした。'));
  }
  signal?.throwIfAborted();
  if (!held || held.current?.() === false) return fail('decision_source_unavailable', L('The source reference or edition is unavailable.', '指定された資料かその版がありません。'));
  if (typeof held.text !== 'string' || !held.text.trim()) {
    return fail(held.missing || 'decision_text_unavailable', L('This source has no readable text at this location.', '指定箇所には読み取れる原文がありません。'), { source: held.source });
  }
  const window = sourceWindow(held.text, ref.range, question);
  if (!window || !window.body.trim()) return fail('decision_range_invalid', L('Choose a valid UTF-16 text range with content.', '本文がある有効なUTF-16範囲を指定してください。'),
    { source: held.source, availableRange: { start: 0, end: held.text.length } });
  const { body, requested, processed } = window;
  const answer = await askDecision({ question, text: body }, K, turn, signal);
  const spans = exactSpans(answer, body, processed.start);
  if (!spans) return fail('decision_unavailable', L('Liquid did not return verified source passages.', 'Liquidから検証可能な原文箇所を取得できませんでした。'));
  if (held.current?.() === false) return fail('decision_source_changed', L('The source changed during extraction.', '抽出中に元データが変わりました。'));
  held.used?.();
  const next = processed.end < requested.end ? { ...ref, version: held.source.version, range: { start: processed.end, end: requested.end } } : null;
  const missing = [...(next ? ['unprocessed_range'] : []), ...(answer.truncated ? ['additional_passages'] : []),
    ...(held.upstreamIncomplete !== undefined && held.upstreamIncomplete !== false && ref.range === undefined
      ? [held.upstreamIncomplete ? 'source_incomplete' : 'source_completeness_unknown'] : [])];
  return R(true, note(esc(L('Source passages located: ', '抽出した原文箇所数 ')) + spans.length), {
    ...(missing.length && { exec: { status: 'partial' } }),
    meta: { code: missing.length ? 'DECISION_EXTRACTION_PARTIAL' : 'OK',
      progressKey: JSON.stringify([held.source.version, processed.start, processed.end, spans.length]),
      extraction: { ...held.source, spans, truncated: !!missing.length, offsets: answer.offsets,
      range: { offsets: 'utf16', requested, processed, available: { start: 0, end: held.text.length } },
      status: missing.length ? 'partial' : spans.length ? 'matched' : 'no_match', missing,
      ...(next && { nextSourceRef: next }) }, externalSource: held.external === true && spans.length > 0, userGoalSatisfied: !missing.length },
  });
}
