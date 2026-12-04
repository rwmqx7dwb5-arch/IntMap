import { INPUT_LIMITS, LIQUID_DECISION_MODEL as MODEL } from '../supabase/functions/_shared/atlas-input-limits.js';

const VERSION = 2;
const BATCH_ROWS = 6;
const ATTRIBUTE_ROWS = 96;
const MAX_ROW_CHARS = 6000;
const MAX_PROMPT_CHARS = INPUT_LIMITS.LEGACY_PROMPT_CHARS - 100;
const DECISION_CACHE_SIZE = 2048;
const CHECKPOINT_MS = 3000;
const DEFAULT_OPERATION_MS = 240000;
const bySource = new WeakMap();
const byRegistry = new WeakMap();
let classificationId = 0;

function decisionStore(registry) {
  if (!byRegistry.has(registry)) byRegistry.set(registry, { settled: new Map(), active: new Map() });
  return byRegistry.get(registry);
}

function answerFor(result, labels) {
  if ((result?.status === 'insufficient' || (result?.status === 'classified' && labels.includes(result.label)))
      && Number.isFinite(result.probability) && result.probability >= 0 && result.probability <= 1) {
    return { status: result.status, label: result.label, probability: result.probability };
  }
  const status = result?.status === 'pending' ? 'pending' : 'failed';
  const retryAfterMs = Number(result?.retryAfterMs);
  const code = result?.code || result?.reason;
  return { status, code: typeof code === 'string' ? code.slice(0, 80) : status === 'pending' ? 'not_started' : 'provider_unavailable',
    retryable: result?.retryable !== false, retryAfterMs: Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? retryAfterMs : null };
}

function remember(store, key, decision) {
  store.settled.set(key, decision);
  if (store.settled.size > DECISION_CACHE_SIZE) store.settled.delete(store.settled.keys().next().value);
}

function startBatch(store, items, payload, labels, ask) {
  const controller = new AbortController();
  const batch = { controller, users: 0 };
  const answers = Promise.resolve().then(() => ask(payload, { signal: controller.signal })).then(response => {
    const rows = response?.data?.rows;
    const valid = response?.meta?.modelServed === MODEL && Array.isArray(rows) && rows.length === items.length;
    return items.map((_, i) => answerFor(valid ? rows[i] : { code: 'invalid_structured_output' }, labels));
  }, error => items.map(() => answerFor({ ...error?.meta, code: error?.code, retryable: error?.retryable }, labels)));
  for (const [i, item] of items.entries()) {
    store.active.set(item.key, batch);
    item.answer = answers.then(decisions => decisions[i]);
  }
  // A second classification can join any row, including a row in a different batch.
  batch.answers = new Map(items.map(item => [item.key, item.answer]));
  void answers.then(decisions => {
    for (const [i, item] of items.entries()) {
      if (store.active.get(item.key) === batch) store.active.delete(item.key);
      const decision = decisions[i];
      if (decision.status === 'classified' || decision.status === 'insufficient') remember(store, item.key, decision);
    }
  });
  return batch;
}

async function decideBatch(store, items, question, labels, ask, signal) {
  signal.throwIfAborted();
  const missing = [];
  const batches = new Set();
  for (const item of items) {
    const cached = store.settled.get(item.key);
    const active = store.active.get(item.key);
    if (cached) item.answer = Promise.resolve(cached);
    else if (active) {
      batches.add(active);
      item.answer = active.answers.get(item.key);
    } else missing.push(item);
  }
  if (missing.length) {
    const payload = JSON.stringify({ question, labels, rows: missing.map(item => item.text) });
    batches.add(startBatch(store, missing, payload, labels, ask));
  }
  for (const batch of batches) batch.users++;
  let abort;
  try {
    return await Promise.race([Promise.all(items.map(item => item.answer)), new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
    })]);
  } finally {
    signal.removeEventListener('abort', abort);
    for (const batch of batches) {
      if (--batch.users > 0) continue;
      for (const key of batch.answers.keys()) {
        if (store.active.get(key) !== batch) continue;
        store.active.delete(key);
        batch.controller.abort();
      }
    }
  }
}

function summarize(state, count, labels) {
  const counts = { classified: 0, insufficient: 0, failed: 0, too_large: 0, pending: count - state.results.size };
  const labelsCount = Object.fromEntries(labels.map(label => [label, 0]));
  const issues = new Map();
  let retryable = false;
  for (const result of state.results.values()) {
    counts[result.status]++;
    if (result.status === 'classified') labelsCount[result.label]++;
    if (result.status === 'failed' || result.status === 'pending') {
      retryable ||= result.retryable;
      const issue = issues.get(result.code) ?? { code: result.code, count: 0, retryable: false, retryAfterMs: null };
      issue.count++;
      issue.retryable ||= result.retryable;
      issue.retryAfterMs = Math.max(issue.retryAfterMs || 0, result.retryAt ? result.retryAt - Date.now() : 0) || null;
      issues.set(result.code, issue);
    }
  }
  return { counts, labelsCount, issues: [...issues.values()], retryable: !!retryable || count > state.results.size };
}

async function publish(registry, source, state, columns, provenance, signal) {
  const augment = (feature, i) => {
    const answer = state.results.get(i);
    return { ...feature, id: feature.id ?? source.id + ':' + i, properties: { ...feature.properties,
      [columns[0]]: answer?.label ?? null,
      [columns[1]]: answer?.status ?? 'pending',
      [columns[2]]: answer?.probability ?? null,
    } };
  };
  let spec;
  let chunked;
  try {
    if (source.chunksAsync) {
      const { makeChunkStore } = await import('./gis-packed.js');
      chunked = makeChunkStore();
      let from = 0;
      for await (const rows of source.chunksAsync()) {
        signal?.throwIfAborted();
        chunked.addFeatures(rows.map((feature, i) => augment(feature, from + i)));
        from += rows.length;
        await chunked.settle();
      }
      spec = { chunked };
    } else {
      spec = { features: source.features().map(augment) };
    }
    signal?.throwIfAborted();
    if (!sourceIsCurrent(registry, source, provenance.inputVersions[0].version)) return null;
    const fieldStatements = Object.fromEntries(source.fields.filter(field => field.unit || field.quantity).map(field => [field.name, field]));
    const record = registry.add({ ...spec, title: source.title + ' · ' + columns[0],
      time: source.time, sourceCrs: source.sourceCrs, fieldStatements, provenance });
    chunked = null; // the registry owns the chunks from this point
    return record;
  } finally {
    if (chunked) await chunked.dispose();
  }
}

async function waitUntil(at, signal) {
  while (true) {
    signal.throwIfAborted();
    const delay = at - Date.now();
    if (delay <= 0) return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      }, delay);
      function abort() {
        clearTimeout(timer);
        reject(signal.reason);
      }
      signal.addEventListener('abort', abort, { once: true });
    });
  }
}

function sourceIsCurrent(registry, source, version) {
  return registry.get(source.id) === source && registry.versionOf(source.id) === version && !source.stale;
}

export async function classifyDataset({ registry, dataset, fields, question, labels, outputColumn, asOf, resume, ask, signal, deadlineAt, onProgress }) {
  const source = registry?.get(dataset);
  if (!source || source.kind !== 'vector' || source.stale || !source.count) return { code: 'CLASSIFY_SOURCE' };
  const knownFields = new Set(source.fields.map(field => field.name));
  const columns = [outputColumn, outputColumn + '_status', outputColumn + '_probability'];
  if (!Array.isArray(fields) || !fields.length || fields.length > 12 || new Set(fields).size !== fields.length
    || fields.some(field => !knownFields.has(field))
    || typeof question !== 'string' || !question.trim() || question.length > 900
    || !Array.isArray(labels) || labels.length < 2 || labels.length > 16 || new Set(labels).size !== labels.length
    || labels.some(label => typeof label !== 'string' || !label.trim() || label.length > 100)
    || !/^[a-z][a-z0-9_]{0,47}$/i.test(outputColumn || '') || columns.some(column => knownFields.has(column))
    || (asOf !== undefined && (typeof asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}Z)?$/.test(asOf)
      || !Number.isFinite(Date.parse(asOf)) || !new Date(Date.parse(asOf)).toISOString().startsWith(asOf.replace(/Z$/, ''))))) {
    return { code: 'CLASSIFY_ARGUMENTS' };
  }

  const version = registry.versionOf(dataset);
  const condition = asOf || new Date().toISOString().slice(0, 10);
  const criterion = asOf ? question + '\nReference time (UTC): ' + asOf : question;
  if (criterion.length > 900) return { code: 'CLASSIFY_ARGUMENTS' };
  const decisionKey = JSON.stringify([MODEL, VERSION, condition, criterion, labels]);
  const signature = JSON.stringify([version, decisionKey, fields, outputColumn]);
  const versions = bySource.get(source) || new Map();
  bySource.set(source, versions);
  const previous = versions.get(signature);
  if (resume != null && (!previous || resume !== previous.continuation)) return { code: 'CLASSIFY_RESUME' };
  if (previous?.running) return { code: 'CLASSIFY_RUNNING' };
  if (!previous && versions.size >= 4) {
    const evict = [...versions].find(([, entry]) => !entry.running);
    if (!evict) return { code: 'CLASSIFY_RUNNING' };
    versions.delete(evict[0]);
  }
  const state = previous || { id: ++classificationId, results: new Map(), cursor: 0, observed: 0, record: null, dirty: true };
  versions.delete(signature);
  versions.set(signature, state);
  state.running = true;

  const store = decisionStore(registry);
  const stopAt = (Number.isFinite(deadlineAt) ? deadlineAt : Date.now() + DEFAULT_OPERATION_MS) - CHECKPOINT_MS;
  const localLimit = AbortSignal.timeout(Math.max(0, stopAt - Date.now()));
  const decisionSignal = signal ? AbortSignal.any([signal, localLimit]) : localLimit;
  let halt = null;
  let refused = false;

  function put(i, answer) {
    const old = state.results.get(i);
    const resolved = value => value && value.status !== 'failed' && value.status !== 'pending';
    if (resolved(answer) && !resolved(old)) state.observed++;
    if (old?.status !== answer.status || old?.label !== answer.label || old?.probability !== answer.probability) state.dirty = true;
    state.results.set(i, answer);
  }

  async function scan(from, length, retrying = false) {
    let rows;
    try {
      rows = await source.attributeRows(from, length);
      if (rows.length !== length) return 'source_read';
    } catch (_) {
      return 'source_read';
    }
    const batch = new Map();
    const flush = async () => {
      if (!batch.size) return null;
      const items = [...batch.values()];
      batch.clear();
      let answers;
      try { answers = await decideBatch(store, items, criterion, labels, ask, decisionSignal); }
      catch (error) {
        signal?.throwIfAborted();
        if (Date.now() >= stopAt || localLimit.aborted) return 'deadline';
        throw error;
      }
      const answeredAt = Date.now();
      for (const [j, item] of items.entries()) {
        const answer = answers[j];
        const retryAt = answer.retryAfterMs ? answeredAt + answer.retryAfterMs : null;
        for (const index of item.indices) put(index, retryAt ? { ...answer, retryAt } : answer);
      }
      onProgress?.({ done: state.observed, total: source.count });
      if (!sourceIsCurrent(registry, source, version)) return 'source_changed';
      const wait = answers.reduce((ms, answer) => Math.max(ms, answer.retryAfterMs || 0), 0);
      if (wait) state.retryAt = answeredAt + wait;
      const stalled = answers.every(answer => answer.status === 'failed' || answer.status === 'pending');
      refused = stalled && answers.every(answer => !answer.retryable);
      if (stalled || wait) {
        return answers.find(answer => answer.retryAfterMs)?.code || answers[0].code || 'provider_unavailable';
      }
      return null;
    };
    for (const [offset, row] of rows.entries()) {
      signal?.throwIfAborted();
      if (Date.now() >= stopAt) return 'deadline';
      const i = from + offset;
      const prior = state.results.get(i);
      if (prior && (prior.status !== 'failed' && prior.status !== 'pending' || !prior.retryable || prior.retryAt > Date.now())) continue;
      if (!prior && retrying) continue;
      const properties = row.properties || {};
      const values = fields.map(field => [field, Object.hasOwn(properties, field) ? properties[field] ?? null : null]);
      if (values.every(([, value]) => value == null || (typeof value === 'string' && !value.trim()))) {
        put(i, { status: 'insufficient' });
        continue;
      }
      let text;
      try {
        text = JSON.stringify(Object.fromEntries(values));
      } catch (_) {
        put(i, { status: 'failed', code: 'invalid_row', retryable: false });
        continue;
      }
      const fits = rows => JSON.stringify({ question: criterion, labels, rows }).length <= MAX_PROMPT_CHARS;
      if (text.length > MAX_ROW_CHARS || !fits([text])) {
        put(i, { status: 'too_large' });
        continue;
      }
      const key = decisionKey + '\u0000' + text;
      const same = batch.get(key);
      if (same) {
        same.indices.push(i);
        continue;
      }
      const cached = store.settled.get(key);
      if (cached) {
        remember(store, key, cached);
        put(i, cached);
        continue;
      }
      if (batch.size === BATCH_ROWS || !fits([...batch.values()].map(item => item.text).concat(text))) {
        const reason = await flush();
        if (reason) return reason;
      }
      batch.set(key, { key, text, indices: [i] });
    }
    return flush();
  }

  async function advance() {
    const recoveryWindows = new Set();
    for (const [i, answer] of state.results) {
      if (i < state.cursor && answer.retryable && !(answer.retryAt > Date.now())) {
        recoveryWindows.add(Math.floor(i / ATTRIBUTE_ROWS) * ATTRIBUTE_ROWS);
      }
    }
    for (const from of recoveryWindows) {
      const reason = await scan(from, Math.min(source.count - from, ATTRIBUTE_ROWS), true);
      if (reason) return reason;
    }
    while (state.cursor < source.count) {
      signal?.throwIfAborted();
      if (Date.now() >= stopAt) return 'deadline';
      if (!sourceIsCurrent(registry, source, version)) return 'source_changed';
      const length = Math.min(source.count - state.cursor, ATTRIBUTE_ROWS);
      const reason = await scan(state.cursor, length);
      if (reason) return reason;
      state.cursor += length;
      onProgress?.({ done: state.observed, total: source.count });
      // A span of cached or empty rows still gives cancellation and painting a turn.
      if (state.cursor < source.count) await new Promise(resolve => setTimeout(resolve, 0));
    }
    return null;
  }

  try {
    onProgress?.({ done: state.observed, total: source.count });
    let retried = false;
    while (true) {
      if (state.retryAt != null) {
        if (retried || state.retryAt >= stopAt) {
          halt ||= 'retry_after';
          break;
        }
        try { await waitUntil(state.retryAt, decisionSignal); }
        catch (error) {
          if (signal?.aborted || !localLimit.aborted) throw error;
          halt = 'deadline';
          break;
        }
        state.retryAt = null;
        retried = true;
      }
      halt = await advance();
      // A pause may take us past the due time. Consume the scheduled retry even then.
      if (!halt || state.retryAt == null) break;
    }
    signal?.throwIfAborted();
    if (!sourceIsCurrent(registry, source, version)) return { code: 'CLASSIFY_SOURCE_CHANGED' };
    if (!state.results.size && halt === 'source_read') return { code: 'CLASSIFY_SOURCE_READ' };

    const summary = summarize(state, source.count, labels);
    const complete = summary.counts.pending + summary.counts.failed === 0;
    const progressKey = JSON.stringify([dataset, version, state.observed]);
    const retryable = summary.retryable && !refused && halt !== 'source_read';
    state.continuation = !complete && retryable ? version + ':' + state.id + ':' + state.observed : null;
    const published = state.dirty || !state.recordVersion || registry.versionOf(state.record?.id) !== state.recordVersion;
    if (published) {
      const provenance = { kind: 'model-classification', model: MODEL, rulesVersion: VERSION, fields, question, labels, outputColumn,
        referenceTime: condition, inputs: [dataset], inputVersions: [{ id: dataset, version }], classificationComplete: complete };
      state.record = await publish(registry, source, state, columns, provenance, signal);
      if (!state.record) return { code: 'CLASSIFY_SOURCE_CHANGED' };
      state.recordVersion = registry.versionOf(state.record.id);
      state.dirty = false;
    }
    return { record: state.record, counts: summary.counts, labels: summary.labelsCount, issues: summary.issues,
      outputColumn, complete, retryable, halt, progressKey, continuation: state.continuation, published };
  } finally {
    state.running = false;
  }
}
