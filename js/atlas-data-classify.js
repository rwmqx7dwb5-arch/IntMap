import { INPUT_LIMITS, LIQUID_DECISION_MODEL as MODEL } from '../supabase/functions/_shared/atlas-input-limits.js';

const VERSION = 1;
const BATCH_ROWS = 6;
const RUN_ROWS = 12;
const cache = new WeakMap();

function validDecision(result, labels) {
  if (result?.status === 'failed') return true;
  return (result?.status === 'insufficient' || (result?.status === 'classified' && labels.includes(result.label)))
    && Number.isFinite(result.probability) && result.probability >= 0 && result.probability <= 1;
}

export async function classifyDataset({ registry, dataset, fields, question, labels, outputColumn, ask, signal }) {
  const source = registry?.get(dataset);
  if (!source || source.kind !== 'vector' || source.stale || !source.count) return { code: 'CLASSIFY_SOURCE' };
  const knownFields = new Set(source.fields.map((field) => field.name));
  const columns = [outputColumn, outputColumn + '_status', outputColumn + '_probability'];
  if (!Array.isArray(fields) || !fields.length || fields.length > 12 || new Set(fields).size !== fields.length
    || fields.some((field) => !knownFields.has(field))
    || typeof question !== 'string' || !question.trim() || question.length > 900
    || !Array.isArray(labels) || labels.length < 2 || labels.length > 16 || new Set(labels).size !== labels.length
    || labels.some((label) => typeof label !== 'string' || !label.trim() || label.length > 100)
    || !/^[a-z][a-z0-9_]{0,47}$/i.test(outputColumn || '') || columns.some((column) => knownFields.has(column))) {
    return { code: 'CLASSIFY_ARGUMENTS' };
  }

  const version = registry.versionOf(dataset);
  const signature = JSON.stringify([MODEL, VERSION, version, fields, question, labels, outputColumn]);
  const versions = cache.get(source) || new Map();
  cache.set(source, versions);
  const previous = versions.get(signature);
  if (previous?.running) return { code: 'CLASSIFY_RUNNING' };
  const state = previous || { results: new Map(), record: null, recordVersion: null, running: false };
  if (!previous && versions.size >= 4) {
    const evict = [...versions].find(([, item]) => !item.running);
    if (!evict) return { code: 'CLASSIFY_RUNNING' };
    versions.delete(evict[0]);
  }
  versions.set(signature, state);
  state.running = true;
  try {
    let features;
    try {
      features = source.featuresAsync ? await source.featuresAsync(signal) : source.features();
    } catch (error) {
      signal?.throwIfAborted();
      return { code: 'CLASSIFY_SOURCE_READ', reason: error?.why };
    }
    const rows = [];
    const retry = [];
    for (let i = 0; i < features.length && rows.length < RUN_ROWS; i++) {
      const cached = state.results.get(i);
      if (cached) {
        if (cached.status === 'failed' && retry.length < RUN_ROWS) retry.push(i);
        continue;
      }
      const values = fields.map((field) => [field, features[i].properties?.[field] ?? null]);
      if (values.every(([, value]) => value == null || (typeof value === 'string' && !value.trim()))) {
        state.results.set(i, { status: 'insufficient' });
        state.recordVersion = null;
        continue;
      }
      const text = JSON.stringify(Object.fromEntries(values));
      if (text.length > 6000) {
        state.results.set(i, { status: 'too_large' });
        state.recordVersion = null;
      } else {
        rows.push({ i, text });
      }
    }
    for (const i of retry.slice(0, RUN_ROWS - rows.length)) {
      const props = features[i].properties;
      rows.push({ i, text: JSON.stringify(Object.fromEntries(fields.map((field) => [field, props?.[field] ?? null]))) });
    }
    for (let from = 0; from < rows.length;) {
      signal?.throwIfAborted();
      const batch = [];
      let payload;
      while (from < rows.length && batch.length < BATCH_ROWS) {
        const candidate = JSON.stringify({ question, labels, rows: [...batch, rows[from]].map((row) => row.text) });
        if (candidate.length > INPUT_LIMITS.LEGACY_PROMPT_CHARS - 100 && batch.length) break;
        payload = candidate;
        batch.push(rows[from++]);
      }
      let answers;
      try {
        const response = await ask(payload);
        if (response?.meta?.modelServed === MODEL && response.data?.rows?.length === batch.length) answers = response.data.rows;
      } catch (error) {
        signal?.throwIfAborted();
      }
      for (const [j, row] of batch.entries()) {
        const result = answers?.[j];
        if (result?.status === 'pending') continue;
        state.results.set(row.i, validDecision(result, labels) ? result : { status: 'failed' });
        state.recordVersion = null;
      }
      if (!answers || answers.every((result) => result?.status === 'failed' || result?.status === 'pending')) break;
    }
    signal?.throwIfAborted();
    if (registry.get(dataset) !== source || registry.versionOf(dataset) !== version || source.stale) {
      return { code: 'CLASSIFY_SOURCE_CHANGED' };
    }

    const counts = { classified: 0, insufficient: 0, failed: 0, too_large: 0, pending: 0 };
    const labelsCount = Object.fromEntries(labels.map((label) => [label, 0]));
    for (const result of state.results.values()) {
      counts[result.status]++;
      if (result.status === 'classified') labelsCount[result.label]++;
    }
    counts.pending = features.length - state.results.size;
    if (!state.recordVersion || registry.versionOf(state.record?.id) !== state.recordVersion) {
      const derived = features.map((feature, i) => {
        const result = state.results.get(i);
        return { ...feature, id: feature.id ?? dataset + ':' + i, properties: { ...feature.properties,
          [columns[0]]: result?.label ?? null,
          [columns[1]]: result?.status ?? 'pending',
          [columns[2]]: result?.probability ?? null,
        } };
      });
      const fieldStatements = Object.fromEntries(source.fields.filter((field) => field.unit || field.quantity)
        .map((field) => [field.name, field]));
      state.record = registry.add({
        title: source.title + ' · ' + outputColumn, features: derived,
        time: source.time, sourceCrs: source.sourceCrs, fieldStatements,
        provenance: { kind: 'model-classification', model: MODEL, rulesVersion: VERSION, fields, question, labels, outputColumn,
          inputs: [dataset], inputVersions: [{ id: dataset, version }] },
      });
      state.recordVersion = registry.versionOf(state.record.id);
    }
    return { record: state.record, counts, labels: labelsCount, outputColumn };
  } finally {
    state.running = false;
  }
}
