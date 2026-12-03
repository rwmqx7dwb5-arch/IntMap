/* ============================================================================
 *  IntMap · ATLAS QUALITY LAB — REACH: can the question's own words find the capability it needs?   (ops-next)
 * ----------------------------------------------------------------------------
 *  MEASURED 2026-10-03: .github/workflows/atlas-eval.yml has run nine times and measured nothing — every
 *  run stops at its first step for want of two repository secrets (a session for the evaluation account,
 *  and a token to rotate it). The live half of the evaluation needs those: it asks the production Atlas,
 *  which answers only a signed-in reader. But two halves of what decides whether Atlas CAN answer are
 *  IntMap's own deterministic code and need no session at all:
 *
 *    · the REPLAY (replay.mjs / lab.mjs evaluateCassettes) — every recorded turn through the current loop,
 *      surface, schemas and registry; it already runs on every pull request;
 *    · the REACH (this file) — for every question of the verified answer key (answer-key.json) that names
 *      the capabilities a correct answer uses (`capabilities`), where each of them ranks when the
 *      registry's search is given the QUESTION'S OWN WORDS — the search find_capability runs
 *      (js/atlas-capabilities.js `search`, with the options js/atlas-toolsurface.js `find` passes).
 *      #R802 measured three production questions that ended with zero operations because the words a
 *      reader used reached nothing; this is that measurement, taken every night over the whole key.
 *
 *  ⚠ WHAT THIS IS NOT. It is not a measure of Atlas's answers: the model writes its own find_capability
 *  query, and the meaning half of the search (atlas-embed, a network call) is not consulted here, so a
 *  capability the words miss may still be found by meaning. The report says «by the words of the
 *  question, lexical search only» in every place it is shown, and a miss is reported as a miss of THAT
 *  search — never as «Atlas cannot answer». No rank threshold is invented: a capability is either in the
 *  ranking the model would be shown (with its rank) or not in it.
 * ==========================================================================*/

import { FIND_OPTS } from '../../js/atlas-toolsurface.js';
export { FIND_OPTS };

function candidatesOf(rows) {
  return rows.filter((row) => row?.id).map(({ id, rank, position, tool }, index) => ({
    id,
    rank: Number.isInteger(rank) && rank > 0 ? rank : null,
    position: Number.isInteger(position) && position > 0 ? position : index + 1,
    ...(tool && { tool }),
  }));
}

/**
 * reachOf(questions, CAPS) → { measured, allFound, someMissed, byQuestion: [{ id, lang, expected: [{ id, rank|null }], ranked }] }
 * Pure over the registry handed in (makeAtlasCapabilities bound like the browser binds it).
 */
export function reachOf(questions, CAPS) {
  const byQuestion = [];
  for (const q of questions || []) {
    const want = Array.isArray(q.capabilities) ? q.capabilities.filter((c) => typeof c === 'string' && c) : [];
    if (!want.length || !q.text) continue;
    let ranked = [];
    try { const r = CAPS.search(String(q.text), FIND_OPTS); ranked = (r && r.ranked) || []; } catch (_) { ranked = []; }
    const presented = candidatesOf(ranked);
    const byId = new Map(presented.map((candidate) => [candidate.id, candidate]));
    byQuestion.push({ id: q.id, lang: q.lang || null, ranked: ranked.length,
      firstCandidates: presented.slice(0, 5),
      expected: want.map((id) => byId.get(id) ?? { id, rank: null, position: null }) });
  }
  const allFound = byQuestion.filter((b) => b.expected.every((e) => e.position != null)).length;
  const missedCaps = {};
  for (const b of byQuestion) for (const e of b.expected) if (e.position == null) missedCaps[e.id] = (missedCaps[e.id] || 0) + 1;
  return { basis: 'lexical search, the question\'s own words', measured: byQuestion.length, allFound,
    someMissed: byQuestion.length - allFound, missedCaps, byQuestion };
}

function toolResult(call) {
  try { return typeof call.resultText === 'string' ? JSON.parse(call.resultText) : call.result; }
  catch (_) { return null; }
}

function searchReceipt(call, result) {
  if (!Array.isArray(result?.matches)) return null;
  const { query = '', have, want, objectId } = call.args || {};
  return { query, have, want, objectId, matches: candidatesOf(result.matches), basis: result.basis ?? null,
    semantic: result.semantic ?? null, objectContext: result.objectContext ?? null,
    status: result.search?.status ?? null, lexicalMatches: result.search?.lexicalMatches ?? null,
    semanticMatches: result.search?.semanticMatches ?? null,
    exploration: candidatesOf(result.exploration || []), browsed: candidatesOf(result.browse || []),
    ...(result.matches.some(row => row?.execution) && { execution: result.matches.filter(row => row?.execution)
      .map(row => ({ id: row.id, ...row.execution })) }),
    ...(Array.isArray(result.mcpTools) && { external: result.mcpTools.map(row => ({ id: row.id, execution: row.execution ?? null })) }),
  };
}

export function discoverySearches(trace) {
  return (trace.calls || []).filter((call) => call.name === 'find_capability')
    .map((call) => searchReceipt(call, toolResult(call))).filter(Boolean);
}

/** Observe model-authored searches, capability choices, and operation results against the lexical control. */
export function turnReach(expected, trace, capabilityOf) {
  const toolIds = new Map();
  const tapped = (trace.calls || []).map((call) => ({ call, result: toolResult(call) }));
  const searches = tapped.filter(({ call }) => call.name === 'find_capability')
    .map(({ call, result }) => searchReceipt(call, result)).filter(Boolean);
  for (const { matches } of searches) for (const match of matches) {
    if (match.tool) toolIds.set(match.tool, match.id);
  }
  const observedCalls = tapped.map(({ call, result }) => {
    const id = result?.capability || toolIds.get(call.name) || capabilityOf(call);
    if (result?.capability) toolIds.set(call.name, result.capability);
    return { id, name: call.name, args: call.args ?? null, status: result?.status ?? null, code: result?.code ?? result?.error ?? null };
  });
  const choices = (trace.replies || []).flatMap((reply) => (reply.toolCalls || []).map((call) => {
    const args = call.arguments ?? call.args ?? null;
    const id = toolIds.get(call.name) || capabilityOf({ name: call.name, args });
    return { id, name: call.name, args };
  }));
  return (expected || []).map(({ id, rank, position }) => {
    const execution = (trace.operations || []).filter((op) => op.capabilityId === id).map((op) => ({ status: op.status, code: op.code, args: op.args ?? null }));
    const calls = observedCalls.filter((call) => call.id === id);
    const modelChoices = choices.filter((call) => call.id === id);
    return {
      id, originalLexicalRank: rank ?? null, originalLexicalPosition: position ?? null,
      nativeExecutions: trace.nativeDiscovery?.calls?.filter(call => call.capability === id) ?? null,
      promoted: trace.nativeDiscovery?.promoted?.filter(row => toolIds.get(row.tool) === id) ?? null,
      searches: searches.map(({ matches, ...search }) => {
        const match = matches.find((candidate) => candidate.id === id);
        return { ...search, rank: match?.rank ?? null, position: match?.position ?? null, firstCandidates: matches.slice(0, 5) };
      }),
      selected: !!(modelChoices.length || calls.length || execution.length) || (trace.calls || trace.replies ? false : null),
      modelChoices, calls, execution,
    };
  });
}

// Private manual report. Keep the excerpt attached to the source receipt that carried it.
export function observedEvidence(trace) {
  const rows = new Map();
  function visit(value, tool, depth) {
    if (!value || typeof value !== 'object' || depth > 10 || rows.size >= 250) return;
    const source = value.url || value.sourceUrl || value.source;
    const excerpt = value.excerpt || value.quote || value.snippet || value.passage;
    const at = value.retrievedAt || value.fetchedAt || null;
    const version = value.sourceSha256 || value.sourceVersion || null;
    if (typeof source === 'string' && /^https?:\/\//i.test(source) && (excerpt || at || version)) {
      const row = { tool, source, version, at, locator: value.locator ?? value.page ?? null,
        excerpt: typeof excerpt === 'string' ? excerpt.slice(0, 4000) : null,
        context: typeof value.context === 'string' ? value.context.slice(0, 6000) : null };
      rows.set(JSON.stringify(row), row);
    }
    for (const [key, child] of Object.entries(value)) {
      if (key !== 'geometry' && key !== 'coordinates') visit(child, tool, depth + 1);
    }
  }
  for (const call of trace?.calls || []) visit(toolResult(call), call.name, 0);
  return [...rows.values()];
}

/** Versions actually returned by tools or retained on the displayed map. Older traces may contain none. */
export function observedSourceVersions(trace) {
  const versions = new Map();
  function visit(record) {
    if (!record || typeof record !== 'object') return;
    const source = record.url || record.sourceId || record.source;
    const version = record.sourceSha256 || record.sourceVersion;
    if (typeof source === 'string' && typeof version === 'string' && source && version) {
      versions.set(JSON.stringify([source, version]), { source, version });
    }
    for (const [key, value] of Object.entries(record)) {
      if (key !== 'geometry' && key !== 'coordinates') visit(value);
    }
  }
  for (const call of trace?.calls || []) {
    let result = call.result;
    if (typeof call.resultText === 'string') {
      try { result = JSON.parse(call.resultText); } catch (_) { continue; }
    }
    visit(result);
  }
  visit(trace?.snapshot?.atlas?.shapes?.items);
  return [...versions.keys()].sort().map(key => versions.get(key));
}

export function compareSourceVersions(left, right) {
  if (!left?.length || !right?.length) return 'unobserved';
  return JSON.stringify(left) === JSON.stringify(right) ? 'match' : 'different';
}

/** the registry as the browser binds it (the catalogue the lexical search reads), from productModules(...) */
export function boundRegistry(P) {
  const CAPS = P.makeAtlasCapabilities({});
  CAPS.bindRuntime({ docs: P.makeAtlasCatalogText({}, {}), schemas: P.makeAtlasSchemas() });
  return CAPS;
}

/** the reach as a markdown table for the run page */
export function renderReach(R) {
  const L = ['## Reach — can the question\'s own words find the capability it needs?', '',
    '*Lexical search only (the meaning search is a network call and is not consulted); the model writes its own queries, so this is not a measure of the answers.*', '',
    `${R.allFound} of ${R.measured} answer-key questions reach every capability a correct answer uses.`, '',
    '| question | lang | capability | rank (ties shared) | presentation position |', '|---|---|---|---|---|'];
  for (const b of R.byQuestion) for (const e of b.expected) L.push(`| \`${b.id}\` | ${b.lang || ''} | \`${e.id}\` | ${e.position == null ? '**not reached**' : (e.rank ?? 'unobserved')} | ${e.position == null ? '—' : e.position + ' of ' + b.ranked} |`);
  return L.join('\n');
}
