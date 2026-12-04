#!/usr/bin/env node
/* ============================================================================
 *  IntMap · ATLAS EVALUATION HARNESS — the questions #R775 and #R802 asked by hand, asked by a machine
 * ----------------------------------------------------------------------------
 *  Every Atlas evaluation so far was a person typing into the production page and reading
 *  `IntMapAtlasState.lastTurn()` (#R742 · #R747 · #R760 · #R775 · #R802). This drives the same page the
 *  same way — `IntMapConsole.run(q)` — and reads the same records, so what a round found by hand is
 *  measured again every night and a return of it opens ONE issue.
 *
 *      node scripts/atlas-eval.mjs [--url <site>] [--out <dir>] [--previous <report.json>]
 *                                  [--only id,id] [--screenshots] [--rotated-token-out <file>] [--headed]
 *      node scripts/atlas-eval.mjs --dry-run [--url <site>]       no question is sent; no session is made
 *      node scripts/atlas-eval.mjs --alarm <report.json> [--run-url <url>] [--print]
 *      node scripts/atlas-eval.mjs --replay                     (atlas-quality-lab) every cassette, no model, no browser
 *      node scripts/atlas-eval.mjs --offline [--out dir]        (ops-next) the half needing no session: replay + reach (scripts/atlas-eval/reach.mjs)
 *
 *  (atlas-quality-lab) ALSO, on a live run:
 *      --set records|answers|open|all  select the recorded cases, verified answer key, or open questions (default all)
 *      --release-observation <file>  attach a contemporaneous release-state JSON to a private manual review
 *      --manual                    capture the answer, the live and reloaded screens, and request accounting for human review
 *      --effort-policy auto|low-adaptive|high-fixed  measure the same question set with an explicit effort policy
 *      --search-policy parallel|first_source  force a web.search strategy for comparison (effort defaults to auto)
 *      --effort-images <file.json>  map case IDs to arrays of image data URLs sent with the final request
 *      --compare-effort <baseline.json> <candidate.json>  compare two reports from the same build and questions, with no model call
 *      --rubric                    grade every answer-key reply with the INDEPENDENT grader (ai-proxy
 *                                  `atlas_grade`, a provider other than the one answering; one use per grade)
 *      --record <dir>              save every measured turn as a cassette (scripts/atlas-eval/replay.mjs) —
 *                                  the model's replies and what the dispatch returned — to replay with no model
 *      --deadline-min <n>          start no question that could not finish inside n minutes of the run's start
 *
 *  THE SESSION comes from ATLAS_EVAL_REFRESH_TOKEN (environment only). The page's own Supabase client
 *  exchanges it (`sb.auth.refreshSession`), so the harness never handles a password and never writes the
 *  token anywhere but `--rotated-token-out` — Supabase ROTATES refresh tokens, so the one that was used
 *  is spent and the next run needs the one the session holds at the end (docs/TESTING.md).
 *
 *  WHAT IS READ — nothing is copied out of the product, every reading is an existing observation port:
 *      window.IntMapAtlasState.lastTurn()   operations (capability, args, status, code, ms), status = the
 *                                           agent's `stopped`, reply
 *      window.IntMapAtlasDebug.lastPlan()   the steps and the names of the tool calls the model issued
 *      window.IntMapAtlasState.snapshot()   the `atlas` drawing, active layers, camera — the final map
 *      window.IntMapAtlasTools.makeExecute  WRAPPED, as #R802 wrapped it by hand, to see each executed
 *                                           call's arguments and the result the model received. The wrap
 *                                           changes nothing the call does or returns.
 *      window.IntMapRouteGeocode.suggest    R802 §6's place probes — NO MODEL CALL, so they run in --dry-run
 *
 *  THE RULES are in scripts/atlas-eval/judge.mjs (pure). The ones IntMap already keeps are imported from
 *  where it keeps them: CUT_STOPS and LIMITS from js/atlas-agent.js, callKey from js/atlas-turn-results.js.
 *
 *  EXIT  0 ok / dry run completed · 1 nothing could be measured, or the page did not boot · 2 usage
 *        (a non-dry run with no token) · 3 measured, and something regressed or a recorded defect is back
 * ==========================================================================*/
import { copyFileSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { checkoutOf, offlineReport, writeOffline } from './atlas-eval/offline-report.mjs';
export { offlineReport };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ALARM_TITLE = 'Atlas evaluation (nightly) is red';

const argv = process.argv.slice(2);
const has = (k) => argv.includes(k);
const arg = (k, d = '') => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const isEntry = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
const offlineOut = () => resolve(arg('--out', join(ROOT, 'test-results', 'atlas-eval')));
function stopOffline(phase, reason) {
  writeOffline(offlineOut(), offlineReport({ ...checkoutOf(ROOT), unavailable: [{ phase, reason }] }));
  process.exit(2);
}
if (isEntry && has('--offline') && arg('--offline-unavailable')) {
  stopOffline(arg('--offline-unavailable'), 'runner_setup_failed');
}
const [
  { boundRegistry, reachOf, turnReach, discoverySearches, observedEvidence, observedSourceVersions, compareSourceVersions },
  { capOfCall, judgeTurn, judgeProbe, metricsOf, badnessOf, advance, verdictOf, renderMarkdown, validateQuestionSet },
  { rubricRequest, readRubric, validateAnswerKey },
  { CASE_SETS, goldenOf, productModules },
  { SITE_URL },
  { historyOf, loadDeliveryCases, loadOpenCases, loadUserCases, renderTrend },
  { eraReference, sectionsRead },
  { deliverablesOfTurn, completionRateOf, deliverableSectionsOf, mapDeliveryOfTurn, mapDeliverySummary, requestedDeliverables, requestSpend },
  { expressionOf, factsLine, initiativeOf, drawnSwitches },
  { artifactWithBytes },
] = await Promise.all([
  import('./atlas-eval/reach.mjs'),
  import('./atlas-eval/judge.mjs'),
  import('./atlas-eval/grade.mjs'),
  import('./atlas-eval/replay.mjs'),
  import('../supabase/functions/_shared/site-origin.js'),
  import('./atlas-eval/lab.mjs'),
  import('./atlas-eval/map-state.mjs'),
  import('./atlas-eval/deliverables.mjs'),
  import('./atlas-eval/initiative.mjs'),
  import('./atlas-eval/artifact-content.mjs'),
]).catch(error => {
  if (isEntry && has('--offline')) stopOffline('load_evaluation', error?.code === 'ERR_MODULE_NOT_FOUND' ? 'missing_dependency' : 'module_load_failed');
  throw error;
});
export const PROD_URL = SITE_URL;

/* The rules IntMap keeps, from where it keeps them. The modules touch `window` only inside try, and
   publish nothing we read here — the shim only gives those try blocks something to write to. */
export async function productRules() {
  if (typeof globalThis.window === 'undefined') globalThis.window = {};
  const { makeAtlasAgent } = await import('../js/atlas-agent.js');
  const { makeAtlasTurnResults } = await import('../js/atlas-turn-results.js');
  const A = makeAtlasAgent();
  const TR = makeAtlasTurnResults({});
  return { cutStops: A.CUT_STOPS, turnBudgetMs: A.LIMITS.turnBudgetMs, toolTimeoutMs: A.LIMITS.toolTimeoutMs, callKey: TR.callKey, eraReference: eraReference(ROOT), observeEra: true };
}

export function loadQuestions() {
  return JSON.parse(readFileSync(join(ROOT, 'scripts/atlas-eval/questions.json'), 'utf8'));
}
/** (atlas-quality-lab) the verified answer key — questions with an objective answer and its source */
export function loadAnswerKey() {
  return JSON.parse(readFileSync(join(ROOT, 'scripts/atlas-eval/answer-key.json'), 'utf8'));
}
/** askable(which) — the questions a run asks, each tagged with the set it came from. An answer-key row
 *  judges by its answer (judge.mjs grades `q.answer`); it has no recorded expectations of its own. */
export function askable(which = 'all', privateCases) {
  const out = [];
  if (which === 'all' || which === 'records') for (const q of loadQuestions().questions) out.push(Object.assign({ set: 'records' }, q));
  if (which === 'all' || which === 'answers') for (const q of loadAnswerKey().questions) out.push(Object.assign({ set: 'answers', sendable: true, expect: {}, unset: {} }, q));
  if (which === 'all' || which === 'open') for (const q of loadOpenCases(ROOT)) out.push(Object.assign({ set: 'open', sendable: true, expect: {}, unset: {} }, q));
  if (which === 'all' || which === 'delivery') for (const q of loadDeliveryCases(ROOT)) out.push(Object.assign({ set: 'delivery', sendable: true, expect: {}, unset: {} }, q));
  if (which === 'all' || which === 'user') for (const q of loadUserCases(privateCases)) out.push(Object.assign({}, q, { set: 'user', sendable: true, expect: {}, unset: {} }));
  return out;
}

/* A result can be large (a research report). The JUDGE sees all of it; the stored report keeps a
   readable head of each — this is the size of the artefact, not an input to any verdict. */
const KEEP_RESULT_CHARS = 4000;
const trimCalls = (calls) => (calls || []).map((c) => ({ ...c, resultText: String(c.resultText || '').slice(0, KEEP_RESULT_CHARS) }));

/* ── in-page probes (serialised into the page by Playwright — they must be self-contained) ───────── */
export const PAGE = {
  booted: () => !!(window.sb && window.IntMapAtlas && typeof window.IntMapAtlas.ensure === 'function'),
  build: () => (window.__imBuild || window.INTMAP_BUILD || null),
  session: async () => {
    try {
      const r = await window.sb.auth.getSession();
      const s = r && r.data && r.data.session;
      return { signedIn: !!s, user: s ? String(s.user && s.user.id || '').slice(0, 8) : null };
    } catch (e) { return { signedIn: false, error: String((e && e.message) || e) }; }
  },
  signIn: async (rt) => {
    try {
      const r = await window.sb.auth.refreshSession({ refresh_token: rt });
      return { ok: !!(r && r.data && r.data.session), error: r && r.error ? String(r.error.message || r.error) : '' };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  },
  rotated: async () => { try { const r = await window.sb.auth.getSession(); return (r && r.data && r.data.session && r.data.session.refresh_token) || null; } catch (_) { return null; } },
  ensureAtlas: async () => {
    try { await window.IntMapAtlas.ensure(); } catch (_) { }
    return {
      console: !!(window.IntMapConsole && typeof window.IntMapConsole.run === 'function'),
      state: !!(window.IntMapAtlasState && typeof window.IntMapAtlasState.lastTurn === 'function'),
      debug: !!(window.IntMapAtlasDebug && typeof window.IntMapAtlasDebug.lastPlan === 'function'),
      tools: !!(window.IntMapAtlasTools && typeof window.IntMapAtlasTools.makeExecute === 'function'),
      geocode: !!(window.IntMapRouteGeocode && typeof window.IntMapRouteGeocode.suggest === 'function'),
    };
  },
  tap: () => {
    const T = window.IntMapAtlasTools;
    if (!T || typeof T.makeExecute !== 'function') return false;
    window.__atlasEvalCalls = [];
    if (T.__atlasEvalTapped) return true;
    const orig = T.makeExecute;
    const text = (v) => { try { return JSON.stringify(v); } catch (_) { return String(v); } };
    const copy = (v) => { try { return JSON.parse(JSON.stringify(v)); } catch (_) { return null; } };
    T.makeExecute = function (...options) {
      const ex = orig.apply(this, options);
      return async function (call) {
        const rec = { name: String((call && call.name) || ''), args: copy(call && call.arguments), t0: Date.now() };
        (window.__atlasEvalCalls = window.__atlasEvalCalls || []).push(rec);
        try { const r = await ex.apply(this, arguments); rec.resultText = text(r); return r; }
        catch (e) { rec.resultText = text({ ok: false, status: 'failed', error: String((e && e.message) || e) }); throw e; }
        finally { rec.ms = Date.now() - rec.t0; delete rec.t0; }
      };
    };
    T.__atlasEvalTapped = true;
    return true;
  },
  ask: async ({ text, effortPolicy, searchPolicy, images }) => {
    const t0 = Date.now(); let err = '';
    window.__atlasEvalCalls = [];
    try { await window.IntMapConsole.run(text, images, undefined, { effortPolicy, searchPolicy }); } catch (e) { err = String((e && e.message) || e); }
    return { ms: Date.now() - t0, err };
  },
  turnCost: async ({ key, request }) => {
    if (!key || !window.sb) return null;
    // Journal and telemetry writes are off the serving path. Wait here only, outside the observed latency.
    const rpc = request ? 'atlas_request_accounting' : 'atlas_turn_accounting';
    const args = request ? { p_request: key } : { p_turn: key };
    for (let i = 0; i < 5; i++) {
      const { data, error } = await window.sb.rpc(rpc, args);
      if (error) return null;
      if (data?.cost_known || i === 4) return data;
      await new Promise((resolve) => setTimeout(resolve, 250 * (i + 1)));
    }
  },
  jobProviderStages: async (requestKey) => {
    if (!requestKey || !window.sb) return { state: 'unobserved', reason: 'request_key_unavailable' };
    const db = window.sb;
    const jobs = await db.from('atlas_jobs').select('id,status').eq('request_key', requestKey).limit(51);
    if (jobs.error || !Array.isArray(jobs.data)) return { state: 'unobserved', reason: 'linked_jobs_unavailable' };
    if (!jobs.data.length) return { state: 'observed', jobs: [], stages: [] };
    const observed = jobs.data.slice(0, 50);
    const events = await db.from('atlas_job_events').select('job_id,at,data').in('job_id', observed.map(row => row.id))
      .eq('kind', 'task.provider').order('id').limit(501);
    if (events.error || !Array.isArray(events.data)) return { state: 'unobserved', reason: 'provider_event_read_failed', jobs: observed };
    return { state: jobs.data.length > 50 || events.data.length > 500 ? 'partial' : 'observed', jobs: observed,
      stages: events.data.slice(0, 500).map(({ job_id, at, data }) => ({
        jobId: job_id, at, task: data?.task ?? null, round: data?.round ?? null,
        modelReported: data?.model ?? null, effectiveEffort: data?.effectiveEffort ?? null,
        confirmedMicros: data?.confirmedMicros ?? null, usage: data?.usage ?? null, conditionsVersion: data?.conditionsVersion ?? null,
      })) };
  },
  stop: () => { try { window.IntMapConsole.stopRun(); } catch (_) { } },
  /* ⚠ (atlas-controls-receipts) A SWITCH IS GRADED BY PRESSING IT. The ids are the ones the UI generator returned as DRAWN (ui.inlineControls / ui.compose
     `details.drawn`), never the arguments: each option is pressed in turn, the presses are awaited the way a reader's are (the row stops being busy), and what is
     kept is the map's own state after each — the clock, the ticked layers, the legend on screen — and whether the row confirmed that option. A tab that is
     drawn but leaves the map where it was, or that the row could not confirm, is a fact the record now states. */
  press: async (switches) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const S = window.IntMapAtlasState;
    const state = () => { let snap = null; try { snap = S.snapshot({ only: ['time', 'activeLayers'] }); } catch (_) { snap = null; }
      const legend = [...document.querySelectorAll('.legend-box, .map-legend, [data-legend]')].filter((n) => n.offsetParent !== null).map((n) => String(n.innerText || '').trim().slice(0, 300)).filter(Boolean);
      return { snapshot: snap, legend }; };
    const out = [];
    for (const sw of switches || []) {
      const row = document.querySelector('[data-ctl-id="' + String(sw.id).replace(/"/g, '') + '"]');
      if (!row) { out.push({ id: sw.id, kind: sw.kind, found: false, options: [] }); continue; }
      const opts = [];
      for (let i = 0; i < (+sw.options || 0); i++) {
        if (sw.kind === 'steps') { const r = row.querySelector('.atl-ctl-step'); if (!r) break; r.value = String(i); r.dispatchEvent(new Event('input', { bubbles: true })); }
        else { const b = row.querySelector('.atl-ctl-tab[data-i="' + i + '"]'); if (!b) break; b.click(); }
        await sleep(50);
        for (let w = 0; w < 300 && row.querySelector('.busy'); w++) await sleep(100);
        await sleep(400);
        const why = row.querySelector('.atl-ctl-why');
        opts.push({ i, confirmed: row.getAttribute('data-confirmed') === String(i), note: why ? String(why.textContent || '').slice(0, 200) : '', after: state() });
      }
      out.push({ id: sw.id, kind: sw.kind, found: true, options: opts });
    }
    return out;
  },
  observe: (options) => {
    const extra = Array.isArray(options) ? options : options?.sections;
    const S = window.IntMapAtlasState, D = window.IntMapAtlasDebug;
    const t = S && S.lastTurn();
    let dbg = null; try { dbg = D && D.lastPlan(); } catch (_) { }
    let snap = null; try { snap = S.snapshot({ only: [...new Set(['atlas', 'activeLayers', 'camera'].concat(extra || []))] }); } catch (_) { }
    if (snap && extra?.includes('eraAdmin')) {
      try {
        const history = window.IntMapTimeAdmin1;
        const units = history?.currentFC()?.features;
        snap.eraAdmin = history ? { active: history.active(), presentOn: history.presentOn(),
          names: Array.isArray(units) && units.length ? [...new Set(units.map((unit) => unit.properties?.NAME).filter(Boolean))] : null } : null;
      } catch (_) { snap.eraAdmin = null; }
    }
    const b = document.querySelectorAll('.atl-b.a');
    const bubble = options?.turn == null ? b[b.length - 1]
      : [...b].findLast((el) => el.dataset.turn === String(options.turn));
    const shown = (el) => el.getClientRects().length > 0;
    const visible = (selector) => [...(bubble?.querySelectorAll(selector) || [])].filter(shown);
    const answerSurface = bubble ? {
      text: String(bubble.innerText || ''),
      switches: visible('[role="switch"]').map((el) => ({ key: el.dataset.cb || el.closest('[data-ovls]')?.dataset.ovls || '',
        title: el.getAttribute('aria-label') || el.closest('.atl-ctl-row')?.querySelector('.atl-ctl-lbl')?.textContent || '', on: el.getAttribute('aria-checked') === 'true' })),
      opacityControls: visible('input[type="range"].atl-ctl-op').length,
      links: visible('.atl-r a[href]').map((el) => ({ label: el.textContent.trim(), url: el.href })),
      unfinished: visible('.atl-r-head .atl-unmet').map((el) => el.innerText),
      canContinue: !!visible('.atl-cut-go, .atl-msg-continue').length,
    } : null;
    return {
      turn: t ? {
        turnId: t.turnId, question: t.question, status: t.status, reply: t.reply || '', aiCalls: t.aiCalls,
        /* (atlas-completion-verdict) what the turn declared about itself (js/atlas-console.js endTurn: `completion`, and the
           `unmet` it is computed from). This copy used to name the fields it carried and these were not among them, so every
           live turn reached deliverables.mjs with no declaration and a turn that said complete over an empty map read
           `unknown` — the false completion it exists to count was never counted. */
        completion: t.completion == null ? null : String(t.completion),
        unmet: Array.isArray(t.unmet) ? JSON.parse(JSON.stringify(t.unmet)) : null,
        operations: (t.operations || []).map((o) => ({ capabilityId: o.capabilityId, args: o.args, status: o.status, code: o.code, ms: o.ms })),
      } : null,
      steps: (dbg && Array.isArray(dbg.steps)) ? dbg.steps.map((s) => ({ step: s.step, calls: s.calls || [] })) : [],
      stopped: dbg ? dbg.stopped : null,
      measurement: dbg?.measurement || null,
      nativeDiscovery: dbg?.discovery ? { ...dbg.discovery, promoted: dbg.promoted ?? null } : null,
      calls: window.__atlasEvalCalls || [],
      /* (atlas-quality-lab) the two sides of the turn js/atlas-console.js keeps for --record */
      replies: (dbg && Array.isArray(dbg.replies)) ? dbg.replies : null,
      dispatches: (dbg && Array.isArray(dbg.dispatches)) ? dbg.dispatches : null,
      snapshot: snap,
      lastBubble: answerSurface?.text.slice(0, 400) || '',
      answerSurface,
    };
  },
  readDelivery: (turn) => {
    const answer = [...document.querySelectorAll('#atlas-panel .atl-b.a')].findLast((el) => el.dataset.turn === String(turn));
    if (!answer) return null;
    const engine = window.IntMapGeoEngine;
    const surfaces = Object.entries(answer.__atlDrewSurf || {});
    const drawn = engine?.render?.drawn?.({ sources: surfaces.flatMap(([, ids]) => ids) });
    const results = window.IntMapAtlasTurnResults?.delivery?.(answer.__atlResults, answer.__atlDeliverables)?.answer;
    const getRef = ref => ({ id: ref.id, version: ref.version });
    const datasetRefs = (results || []).flatMap((row) => row.meta?.datasetsRead || []).filter((ref) => ref?.ok && ref.id && ref.version);
    const refs = new Map([...(answer.__atlSavedDatasets || []), ...datasetRefs]
      .filter(ref => ref?.id && ref.version).map(ref => [JSON.stringify([ref.id, ref.version]), getRef(ref)]));
    const plan = !answer.__atlRecovered && window.IntMapAtlasDebug?.plan?.();
    const requirements = plan?.thisTurn ? plan.steps.flatMap((step) => step.requirements || []) : null;
    return {
      mounted: true, restored: answer.__atlRecovered === true, requirements,
      adoptedIds: Array.isArray(results) && !answer.__atlRecovered ? results.map(row => row.act?.__deliveryId).filter(Boolean) : null,
      adoptedObjectIds: answer.__atlCheckpoint?.mapObjectIds ?? null,
      mapVisibility: answer.__atlMapVisibility ?? null,
      surfaces: surfaces.flatMap(([kind, ids]) => ids.map(source => ({ kind, source,
        state: drawn?.surfaces[source]?.state ?? 'unknown', features: drawn?.surfaces[source]?.features ?? null }))),
      datasets: [...refs.values()].map(ref => ({ ...ref, loadedVersion: window.IntMapData?.versionOf?.(ref.id) ?? null,
        description: window.IntMapData?.describe?.(ref.id) ?? null })),
      inlineTables: [...answer.querySelectorAll('table')].map(table => ({
        headings: [...table.querySelectorAll('th')].map(cell => cell.innerText),
        rows: table.tBodies.length ? [...table.tBodies].reduce((n, body) => n + body.rows.length, 0) : table.rows.length,
      })),
      downloadsOffered: [...answer.querySelectorAll('a[download]')].map(link => ({ name: link.download || link.innerText })),

    };
  },
  restoredAnswer: (turn) => [...document.querySelectorAll('#atlas-panel .atl-b.a')].some((el) =>
    el.__atlRecovered === true && el.dataset.turn === String(turn)),
  restoredSurfaces: ({ turn, expected }) => {
    const answer = [...document.querySelectorAll('#atlas-panel .atl-b.a')].findLast((el) => el.dataset.turn === String(turn));
    if (!answer) return false;
    const surfaces = answer.__atlDrewSurf || {};
    const drawn = window.IntMapGeoEngine?.render?.drawn?.({ sources: Object.values(surfaces).flat() });
    return expected.every(([kind, count]) => (surfaces[kind] || []).filter(id => drawn?.surfaces[id]?.state === 'drawn').length >= count);
  },
  /* (atlas-quality-lab) the independent grade: ai-proxy `atlas_grade` with the page's own session, so it is
     charged and ledgered like every other call. The server chooses the grader (never the answering
     provider) and owns the schema — this sends only the question, the verified answer and the reply. */
  grade: async ({ system, prompt, files, unavailable }) => {
    if (unavailable) return { error: unavailable };
    try {
      const cfg = window.INTMAP_AI_PROXY || {};
      if (!cfg.url) return { error: 'the page names no ai-proxy url' };
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.headerName && cfg.headerValue) headers[cfg.headerName] = cfg.headerValue;
      if (window.SUPABASE_ANON_KEY) headers.apikey = window.SUPABASE_ANON_KEY;
      const ss = await window.sb.auth.getSession();
      const tok = ss && ss.data && ss.data.session && ss.data.session.access_token;
      if (!tok) return { error: 'no session' };
      headers.Authorization = 'Bearer ' + tok;
      const r = await fetch(cfg.url, { method: 'POST', headers, body: JSON.stringify({ task: 'atlas_grade', system, prompt, files, webMode: 'off', lang: 'en' }) });
      let j = null; try { j = await r.json(); } catch (_) { j = null; }
      if (!r.ok) return { error: (j && (j.error || j.message)) || ('HTTP ' + r.status) };
      let data = null; try { data = JSON.parse(String((j && j.text) || '').replace(/^\s*```(?:json)?|```\s*$/g, '')); } catch (_) { data = null; }
      const m = (j && j.meta) || {};
      const accepted = m.attachmentReceipt?.textWindows ?? [];
      if (m.inputTrimmed || files?.some(file => !accepted.some(row =>
        row.name === file.name && row.offset === 0 && row.end === file.text.length && !row.more))) {
        return { error: 'the grader did not receive the complete reply and context' };
      }
      return { data, model: m.modelServed || m.model || '', provider: m.provider || '' };
    } catch (e) { return { error: String((e && e.message) || e) }; }
  },
  probe: async ({ asked, lang }) => {
    try {
      const r = await window.IntMapRouteGeocode.suggest(asked, { lang, limit: 3 });
      const it = (r && r.items && r.items[0]) || null;
      return { top: it ? { name: it.name || '', country: it.country || '', admin: it.admin || '', kind: it.kind || '', source: it.source || '' } : null, error: (r && r.error) || '' };
    } catch (e) { return { top: null, error: String((e && e.message) || e) }; }
  },
};

/* observeTurn(q, raw) — the page's records turned into what judge.mjs reads. Here and only here the
   harness decides 「was this turn measured at all」, from the records themselves. */
export function observeTurn(q, raw, askRes, earlier) {
  const t = raw && raw.turn;
  if (!t || t.question !== q.text) return { measured: false, unmeasured: 'no_observation', detail: 'IntMapAtlasState.lastTurn() holds no record of this question' };
  /* run() opened the record and returned before Atlas was called: the login gate or the daily allowance
     (js/atlas-console.js — the `_aiReady` branch leaves the record at 'running' with nothing done) */
  if (t.status === 'running' && !t.operations.length) return { measured: false, unmeasured: 'gate_refused', detail: raw.lastBubble };
  if (t.status === 'cancelled') return { measured: false, unmeasured: 'harness_timeout', detail: 'the turn was cancelled' };
  const names = (raw.steps || []).reduce((s, x) => s + ((x && x.calls) || []).length, 0);
  /* the tap is on the object the console used only if it saw the calls the steps say were made */
  const calls = (raw.calls && (raw.calls.length || !names)) ? raw.calls : null;
  return {
    measured: true, turnId: t.turnId, ms: askRes.ms, stopped: String(t.status || raw.stopped || ''), reply: t.reply,
    operations: t.operations, calls, steps: raw.steps, snapshot: raw.snapshot,
    ...(raw.answerSurface && { answerSurface: raw.answerSurface }),
    pressed: Array.isArray(raw.pressed) ? raw.pressed : null,   /* (atlas-controls-receipts) each drawn switch pressed, and the map after each option */
    completion: t.completion || null,   /* (atlas-completion-rate) what the turn's own trace declared — read only to compare with what existed */
    unmet: Array.isArray(t.unmet) ? t.unmet : null,   /* (atlas-completion-verdict) what `completion` is computed from — deliverables.mjs claimOf derives the claim from it when `completion` is missing, and says so */
    replies: raw.replies || null, dispatches: raw.dispatches || null, nativeDiscovery: raw.nativeDiscovery ?? null,
    aiCalls: raw.measurement?.row?.model_calls ?? (Number.isFinite(+t.aiCalls) ? +t.aiCalls : null),
    measurement: raw.measurement || null,
    ...conversationOf(earlier),
  };
}
/* (atlas-completion-verdict) the earlier turns of a conversation question, each observed as a turn of its own right after it
   ended; the last one's map is `before` — what a `restyle` is graded against. An earlier turn that was not measured leaves
   no `before`: the change is then unobserved, never graded against a map nobody read. */
function conversationOf(earlier) {
  if (!Array.isArray(earlier) || !earlier.length) return {};
  const obs = earlier.map((e) => (e.unmeasured ? e.unmeasured : observeTurn({ text: e.text }, e.raw, e.askRes)));
  const last = obs[obs.length - 1];
  return { earlier: obs, before: last && last.measured ? (last.snapshot || null) : null };
}

/* (atlas-delegation-eval) THE SESSION AND THE ASKING, SHARED. evaluate() below and scripts/atlas-delegation-bench.mjs
   both open the page, sign in with the same refresh token, and ask each question on a fresh page through the same
   observation ports — so they are the same two functions, not two copies of the sequence. Moved out of evaluate()
   unchanged. */
export async function openAtlasSession({ url, token, headed, dryRun }) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ headless: !headed });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
  const page = await context.newPage();
  const S = { browser, page, build: null, session: '', who: { signedIn: false }, fatal: '', ports: null };
  S.boot = async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(PAGE.booted, null, { timeout: 90000 });
  };
  try {
    await S.boot();
    S.build = await page.evaluate(PAGE.build);
    if (!dryRun) {
      const s = await page.evaluate(PAGE.signIn, token);
      if (!s.ok) S.session = 'the refresh token was refused — ' + (s.error || 'no session returned') + ' (a spent or revoked token; see docs/TESTING.md)';
      else await S.boot();   /* boot again so the app starts from the stored session, the way a returning reader does */
    }
    S.who = await page.evaluate(PAGE.session);
    if (!S.session) S.session = S.who.signedIn ? 'signed in (user ' + S.who.user + '…)' : 'not signed in' + (S.who.error ? ' — ' + S.who.error : '');
    S.ports = await page.evaluate(PAGE.ensureAtlas);
    await page.waitForFunction(() => !!(window.IntMapConsole && window.IntMapConsole.run), null, { timeout: 60000 }).catch(() => { });
    const missing = Object.entries(await page.evaluate(PAGE.ensureAtlas)).filter(([, v]) => !v).map(([k]) => k);
    if (missing.length) S.fatal = 'observation port(s) missing: ' + missing.join(', ') + ' (was ' + JSON.stringify(S.ports) + ')';
  } catch (e) { await browser.close().catch(() => { }); throw e; }
  return S;
}

/** harnessPatienceMs(rules, patienceMin) — how long the HARNESS waits for one turn before it calls the page stuck.
 *  The harness's patience, not a limit on Atlas. While js/atlas-agent.js had a turn clock (turnBudgetMs), a live turn ended
 *  inside it plus one tool wait and the closing call, so that plus twice the tool timeout was enough. (atlas-unbounded-execution)
 *  There is no turn clock now (turnBudgetMs 0): a turn that keeps finishing steps keeps working. The harness still needs to
 *  tell a working turn from a stuck page, so its patience is its own: --patience-min when given, else
 *  HARNESS_PATIENCE_MIN. Observation: the longest turn this harness ever measured ran 634 s (tests/atlas-eval-harness-checks);
 *  60 min is ~5.7× that. Expires the first time a turn that was still finishing steps is abandoned as harness_timeout. */
export const HARNESS_PATIENCE_MIN = 60;
export function harnessPatienceMs(rules, patienceMin) {
  if (patienceMin > 0) return patienceMin * 60000;
  return (rules && rules.turnBudgetMs > 0) ? rules.turnBudgetMs + 2 * rules.toolTimeoutMs : HARNESS_PATIENCE_MIN * 60000;
}
/** askOnFreshPage(S, text, {patienceMs, sections}) → { unmeasured:{measured:false,unmeasured,detail} } | { askRes, raw }
 *  One question on a fresh page: a turn is judged on what IT did, not on what the previous turn — or the place
 *  probes, which set the geocoder's language — left behind. The watchdog is the harness's patience, not a limit on Atlas. */
export async function askOnFreshPage(S, text, { patienceMs, sections, earlier, effortPolicy, searchPolicy, images, requestCost, manual }) {
  const { page } = S;
  await S.boot(); await page.evaluate(PAGE.ensureAtlas);
  await page.waitForFunction(() => !!(window.IntMapConsole && window.IntMapConsole.run), null, { timeout: 60000 });
  await page.evaluate(PAGE.tap);
  /* (atlas-completion-verdict) A CONVERSATION. The earlier turns are asked first on the SAME page — the console keeps the
     conversation and the map between them, as it does for a reader — and each is observed the moment it ends, so the map
     it left (ids, courses, looks) is on record before the next turn can change it. */
  const said = [];
  for (const t of earlier || []) {
    const a = await askOnce(page, t, patienceMs, effortPolicy, searchPolicy);
    if (a.unmeasured) return {
      unmeasured: { ...a.unmeasured, detail: 'earlier turn «' + t + '»: ' + (a.unmeasured.detail || a.unmeasured.unmeasured) },
      ...(manual && { capture: await captureReview(page, manual, sections) }),
    };
    const raw = await page.evaluate(PAGE.observe, sections);
    if (effortPolicy || requestCost) await attachTurnCost(page, raw, !!manual, !!manual);
    said.push({ text: t, askRes: a.askRes, raw });
  }
  const downloads = [];
  let artifactLinks = null;
  const observeDownload = download => {
    const name = download.suggestedFilename();
    const suffix = /\.[a-z0-9]{1,12}$/i.exec(name)?.[0] ?? '';
    const file = encodeURIComponent(manual.id) + '-export-' + (downloads.length + 1) + suffix;
    downloads.push(download.saveAs(join(manual.outDir, file)).then(
      () => {
        const bytes = readFileSync(join(manual.outDir, file));
        return artifactWithBytes({ name, file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }, bytes);
      },
      () => ({ name, unavailable: 'download_unavailable' }),
    ).catch(() => ({ name, unavailable: 'download_read_failed' })));
  };
  if (manual) page.on('download', observeDownload);
  let a;
  try {
    a = await askOnce(page, text, patienceMs, effortPolicy, searchPolicy, images);
    if (!a.unmeasured && manual?.files?.length) {
      const links = page.locator('#atlas-panel .atl-b.a').last().locator('a[download]');
      artifactLinks = await links.evaluateAll(nodes => nodes.map(node => node.download)).catch(() => null);
      for (const target of manual.files) {
        const matches = name => name && (!target.name || target.name === name) && name.toLowerCase().endsWith('.' + target.extension.toLowerCase());
        if ((await Promise.all(downloads)).some(row => matches(row.name))) continue;
        for (let i = 0, n = await links.count(); i < n; i++) {
          const link = links.nth(i);
          if (!matches(await link.getAttribute('download'))) continue;
          await Promise.allSettled([page.waitForEvent('download', { timeout: 10_000 }), link.click({ timeout: 10_000 })]);
          break;
        }
      }
    }
  }
  finally { if (manual) page.off('download', observeDownload); }
  const manualCapture = manual && { ...manual, downloads, artifactLinks };
  if (a.unmeasured) return { unmeasured: a.unmeasured, ...(manual && { capture: await captureReview(page, manualCapture, sections) }) };
  const raw = await page.evaluate(PAGE.observe, sections);
  if (effortPolicy || requestCost) await attachTurnCost(page, raw, requestCost, !!manual);
  /* Keep the reader's final view for manual review. The automated exercise presses controls after it observes the answer. */
  const switches = manual ? [] : drawnSwitches(raw.calls);
  if (switches.length) raw.pressed = await page.evaluate(PAGE.press, switches).catch((e) => [{ error: String((e && e.message) || e) }]);
  const completedAnswer = raw.turn?.question === text && !['running', 'cancelled'].includes(raw.turn.status);
  const capture = manual ? await captureReview(page, manualCapture, sections, completedAnswer ? raw.turn.turnId : null) : null;
  return { askRes: a.askRes, raw, earlier: said, capture };
}

/* A picture records the browser's displayed pixels. The paired renderer/answer record says what was available to inspect. */
async function frontendStamp(page) {
  try {
    const url = new URL(page.url());
    const response = await page.request.get(new URL('build-info.json', url).href, { timeout: 5000 });
    if (!response.ok()) return { state: 'unobserved', reason: 'http_error', httpStatus: response.status() };
    const stamp = await response.json();
    if (!/^[0-9a-f]{40}$/i.test(stamp?.sha)) return { state: 'unobserved', reason: 'invalid_frontend_stamp' };
    return { state: 'observed', sha: stamp.sha, runId: stamp.runId ?? null, builtAt: stamp.builtAt ?? null, at: new Date().toISOString() };
  } catch { return { state: 'unobserved', reason: 'frontend_stamp_unavailable' }; }
}

export function manualDeployment(stamp, release) {
  if (!release) return { frontend: stamp ?? null, backend: { state: 'unobserved', reason: 'no_release_observation' } };
  const when = Date.parse(release.observation?.finishedAt);
  if (!stamp?.sha || stamp.sha !== release.web?.sha || !Number.isFinite(when)) {
    return { frontend: stamp ?? null, backend: { state: 'unobserved', reason: 'frontend_commit_or_observation_time_unmatched' } };
  }
  return { frontend: stamp, backend: {
    state: 'point_in_time_comparison', at: release.observation.finishedAt,
    comparisonCommit: release.observation.comparisonCommit ?? null,
    edge: release.edge ? { state: release.edge.state, rows: (release.edge.rows || []).map(row => ({
      function: row.slug, version: row.version ?? null, state: row.state, sourceSha256: row.sourceSha256 ?? null,
      diagnostic: row.diagnostic ?? null,
    })) } : null,
    database: release.db ? { state: release.db.state, appliedHead: release.db.appliedHead ?? null,
      appliedSha256: release.db.appliedSha256 ?? null, basis: release.db.basis ?? null, diagnostic: release.db.diagnostic ?? null } : null,
    dataManifest: release.web.dataManifest ?? null,
  } };
}

async function captureReview(page, { id, outDir, downloads = [], artifactLinks = null }, sections, turn = null) {
  const name = encodeURIComponent(id);
  const screenshot = async (stage) => {
    const file = name + '-' + stage + '.png';
    try { await page.screenshot({ path: join(outDir, file), timeout: 30000 }); return { file }; }
    catch (_) { return { unavailable: 'screenshot_unavailable' }; }
  };
  const readDelivery = () => page.evaluate(PAGE.readDelivery, turn).catch(() => null);
  const live = turn == null ? null : await readDelivery();
  const before = { screenshot: await screenshot('answered'), delivery: live, exports: await Promise.all(downloads), artifactLinks, frontend: await frontendStamp(page) };
  if (turn == null) return { before, after: { unavailable: 'no_finished_answer' } };
  let mapReady = false;
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(PAGE.booted, null, { timeout: 90000 });
    await page.evaluate(async () => {
      await window.IntMapAtlas.ensure();
      window.IntMapConsole?.open?.();
    });
    await page.waitForFunction(PAGE.restoredAnswer, turn, { timeout: 30000 });
    const expected = Object.entries(Object.groupBy((live?.surfaces || []).filter(row => row.state === 'drawn'), row => row.kind))
      .map(([kind, surfaces]) => [kind, surfaces.length]);
    if (expected.length) {
      try { await page.waitForFunction(PAGE.restoredSurfaces, { turn, expected }, { timeout: 30000 }); mapReady = true; } catch (_) { }
    }
    const raw = await page.evaluate(PAGE.observe, { sections, turn });
    return { before, after: { answer: raw.answerSurface, snapshot: raw.snapshot, delivery: await readDelivery(),
      mapReady: expected.length ? mapReady : null, frontend: await frontendStamp(page), screenshot: await screenshot('reloaded') } };
  } catch (_) {
    return { before, after: { unavailable: 'answer_not_observed_after_reload', screenshot: await screenshot('reloaded') } };
  }
}
async function attachTurnCost(page, raw, requestCost, manual) {
  const m = raw?.measurement;
  if (!m) return;
  // A continuation can reuse artifacts without a model call, while the request still has a cost.
  const loadCost = args => page.evaluate(PAGE.turnCost, args).catch(() => null);
  [m.accounting, m.requestAccounting, m.jobProviderStages] = await Promise.all([
    m.turnKey && m.row?.model_calls > 0 ? loadCost({ key: m.turnKey }) : null,
    requestCost && m.row?.task_key ? loadCost({ key: m.row.task_key, request: true }) : null,
    manual ? page.evaluate(PAGE.jobProviderStages, m.row?.task_key).catch(() => ({ state: 'unobserved', reason: 'provider_event_read_failed' })) : null,
  ]);
}
/** one question on the page as it stands, under the harness's watchdog → { askRes } | { unmeasured } */
async function askOnce(page, text, patienceMs, effortPolicy, searchPolicy, images) {
  let askRes, timer = null;
  const asking = page.evaluate(PAGE.ask, { text, effortPolicy, searchPolicy, images });
  asking.catch(() => { });   /* if the watchdog wins, the next boot() rejects this one — that is not an error */
  try {
    askRes = await Promise.race([asking, new Promise((r) => { timer = setTimeout(() => r({ timedOut: true }), patienceMs); })]);
  } catch (e) { askRes = { err: String((e && e.message) || e) }; }
  finally { clearTimeout(timer); }
  if (askRes.timedOut) { await page.evaluate(PAGE.stop).catch(() => { }); return { unmeasured: { measured: false, unmeasured: 'harness_timeout', detail: 'no end after ' + Math.round(patienceMs / 1000) + ' s' } }; }
  if (askRes.err && !Number.isFinite(askRes.ms)) return { unmeasured: { measured: false, unmeasured: 'page_error', detail: askRes.err } };
  return { askRes };
}

/* (atlas-quality-lab) cassetteOf — one measured turn as a cassette scripts/atlas-eval/replay.mjs replays
   with no model: the model's replies, what the dispatch returned, the find_capability answers, the final
   map, and what the turn produced. A turn whose two sides were not both observed is not a cassette —
   a replay of half a turn would diverge on the half that is missing. */
/* one turn's two sides (the model's replies, what the world returned) — null unless both were observed */
function sideOf(obs) {
  if (!obs || !obs.measured || !Array.isArray(obs.replies) || !Array.isArray(obs.dispatches) || !obs.calls) return null;
  const find = [];
  for (const c of obs.calls) if (c.name === 'find_capability') { try { find.push({ query: String((c.args && c.args.query) || ''), args: c.args, result: JSON.parse(c.resultText) }); } catch (_) { } }
  return {
    model: obs.replies.map((r) => ({ final: !!r.final, text: r.text || '', turnState: r.turnState || '', answerMode: r.answerMode || '',
      ...(Array.isArray(r.deliverables) && { deliverables: r.deliverables }), webUsed: !!r.webUsed, toolCalls: r.toolCalls || [] })),
    world: { dispatch: obs.dispatches, find, snapshot: obs.snapshot || {}, ...(obs.answerSurface && { answerSurface: obs.answerSurface }) },
    golden: goldenOf({ stopped: obs.stopped, calls: obs.calls, text: obs.reply }),
  };
}
export function cassetteOf(q, obs, judged, meta) {
  const side = sideOf(obs);
  if (!side) return null;
  /* (atlas-completion-verdict) a conversation is a cassette only when every earlier turn's two sides were observed too */
  let earlier;
  if (Array.isArray(q.earlier) && q.earlier.length) {
    const sides = q.earlier.map((e, i) => { const sd = sideOf(obs.earlier && obs.earlier[i]); return sd ? Object.assign({ text: e.text }, sd) : null; });
    if (sides.some((sd) => !sd)) return null;
    earlier = sides;
  }
  const kinds = [...new Set(judged.failures.map((f) => f.kind))];
  return {
    id: q.id + '-' + String(meta.when).slice(0, 10), text: q.text, lang: q.lang,
    origin: { kind: 'recorded', from: meta.url + (meta.build ? ' (build ' + meta.build + ')' : '') + ' ' + meta.when + (meta.runUrl ? ' ' + meta.runUrl : '') },
    question: { set: q.set || 'records', id: q.id }, recordedMs: obs.ms,
    earlier, model: side.model, world: side.world, golden: side.golden,
    /* what the judge concluded live is what the replay must keep concluding */
    expect: { verdict: kinds.length ? 'fail' : 'pass', failures: kinds.length ? kinds : undefined, grade: judged.metrics.grade ? judged.metrics.grade.verdict : undefined, map: judged.metrics.map ? judged.metrics.map.verdict : undefined },
  };
}

export function effortSample(turns, policy) {
  const attempted = turns.filter((t) => t.effort !== undefined);
  const evidence = attempted.map((t) => t.effort);
  const priced = evidence.filter((e) => e && Number.isFinite(e.costMicros));
  const shown = evidence.map((e) => e?.firstUsefulMs).filter(Number.isFinite).sort((a, b) => a - b);
  const final = evidence.map((e) => e?.totalMs).filter(Number.isFinite).sort((a, b) => a - b);
  const median = (a) => a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : null;
  const targets = attempted.reduce((s, t) => {
    const d = t.deliverables;
    if (d) { s.achieved += d.present; s.requested += d.rows.length; s.unobserved += d.unobserved; }
    return s;
  }, { achieved: 0, requested: 0, unobserved: 0 });
  const observedDeliverables = targets.achieved;
  const totalCostMicros = attempted.length && priced.length === attempted.length ? priced.reduce((n, e) => n + e.costMicros, 0) : null;
  const subtotals = evidence.map((e) => e?.observedCostMicros ?? e?.costMicros).filter(Number.isFinite);
  const observedCostMicros = subtotals.length ? subtotals.reduce((n, cost) => n + cost, 0) : null;
  return { policy, attempted: attempted.length, observedDeliverables, targets, costObserved: priced.length, totalCostMicros,
    observedCostMicros, costPerObservedDeliverableMicros: totalCostMicros != null && observedDeliverables ? totalCostMicros / observedDeliverables : null,
    firstUsefulObserved: shown.length, firstUsefulMedianMs: median(shown), finalObserved: final.length, finalMedianMs: median(final) };
}

const hashOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function reviewCost(measurement) {
  const row = measurement?.row, owner = measurement?.requestAccounting;
  const total = row?.model_calls > 0 || row?.delegated_tasks > 0 ? row.cost_micros : null;
  const children = row?.delegated_cost_micros;
  const browser = Number.isFinite(total) ? {
    totalMicros: total, complete: row.cost_known === true && row.pending_delegation !== true,
    rootMicros: Number.isFinite(children) && children >= 0 && total >= children ? total - children : null,
    childMicros: Number.isFinite(children) && children >= 0 ? children : null,
    pendingDelegation: row.pending_delegation ?? null,
  } : null;
  return {
    owner: owner ? { ...requestSpend(owner), attempts: owner.attempts ?? null, jobs: owner.jobs ?? null, split: owner.cost_split ?? null } : null,
    browser,
    spendPolicy: (row?.effortStages || []).flatMap(stage => stage.spendPolicy ? [stage.spendPolicy] : []),
  };
}

export function evaluationTurn(q, obs, rules, capture = null) {
  const turn = {
    ...judgeTurn(q, obs, rules),
    deliverables: deliverablesOfTurn(q, capture ? { ...obs, artifacts: capture.before?.exports, artifactLinks: capture.before?.artifactLinks } : obs, rules),
    mapDelivery: mapDeliveryOfTurn(q, obs, rules),
  };
  const row = obs?.measurement?.row;
  if (turn.measured) {
    turn.sourceVersions = observedSourceVersions(obs);
    turn.requestCostMicros = requestSpend(obs.measurement?.requestAccounting).costMicros;
    turn.firstUsefulMs = row?.first_useful_ms ?? null;
  }
  if (capture) {
    const attempt = obs?.measured ? {
      stopped: obs.stopped, completion: obs.completion, reply: obs.reply, unmet: obs.unmet, operations: obs.operations,
      sourceVersions: turn.sourceVersions, evidence: observedEvidence(obs), discovery: discoverySearches(obs),
      nativeDiscovery: obs.nativeDiscovery ?? null, delivery: row?.delivery ?? null,
      servedModels: { browserProviderStages: (row?.effortStages || []).map(stage => ({
        task: stage.task, lane: stage.lane ?? null, callId: stage.callId ?? null,
        served: stage.model ?? null, effort: stage.effort ?? null, cache: stage.cache ?? null,
        costUsd: stage.costUsd ?? null, costKnown: stage.costKnown ?? null,
      })), durableJobs: obs.measurement?.jobProviderStages ?? null },
      snapshot: obs.snapshot, answer: obs.answerSurface ?? null,
      firstUsefulMs: turn.firstUsefulMs, totalMs: row?.total_ms ?? obs.ms ?? null, cost: reviewCost(obs.measurement),
      earlier: obs.earlier?.map(previous => previous.measured ? {
        reply: previous.reply, operations: previous.operations, snapshot: previous.snapshot,
        firstUsefulMs: previous.measurement?.row?.first_useful_ms ?? null, cost: reviewCost(previous.measurement),
      } : { unavailable: previous.unmeasured }) ?? [],
    } : null;
    const recorded = q.set === 'records' && q.source ? { source: q.source, observedDefect: q.recordedDefect ?? null } : null;
    turn.review = {
      request: { text: q.text, earlier: (q.earlier || []).map(row => row.text), targets: requestedDeliverables(q) },
      origin: recorded ? { kind: 'published-manual-record', ...recorded } : { kind: 'evaluation-case', set: q.set ?? null },
      provenance: { kind: attempt ? 'browser_observation' : 'unobserved', publication: 'private',
        replayCapture: attempt && sideOf(obs) ? 'both_sides_observed' : 'unavailable',
        reason: attempt ? null : turn.unmeasured ?? 'no_observation',
        observedAt: capture.before?.frontend?.at ?? null },
      attempt, unavailable: attempt ? null : turn.unmeasured,
      screen: capture.before ?? null, recovery: capture.after ?? null,
      map: { requested: turn.mapDelivery !== null, atAnswer: turn.mapDelivery?.displayed ?? null,
        accepted: row?.map_requested_at_acceptance ?? null, requiredAtEnd: row?.map_requested ?? null,
        visibility: row?.map_outcome ?? null, ownerRequest: obs?.measurement?.requestAccounting?.map_request ?? null,
        afterReload: capture.after?.snapshot
          ? deliverablesOfTurn(q, { snapshot: capture.after.snapshot }, { ...rules, before: obs?.before })?.rows.filter(row => row.kind === 'map')
          : null },
    };
  }
  return turn;
}

function renderManualReview(report) {
  const duration = value => Number.isFinite(value) ? value + ' ms' : 'unobserved';
  const money = value => Number.isFinite(value) ? 'USD ' + (value / 1e6).toFixed(6) : 'unobserved';
  const screenshot = shot => shot?.file ? '[' + shot.file + '](./' + encodeURIComponent(shot.file) + ')' : 'unobserved';
  const lines = ['# Atlas manual review', '', 'Deployment: ' + report.url + (report.build ? ' (' + report.build + ')' : ''),
    'Full observation records: [atlas-eval.json](./atlas-eval.json)', '', 'Expected maps: ' + report.mapDelivery.mapTasks
      + ' · first attempt unobserved: ' + report.mapDelivery.firstUnobserved, ''];
  for (const turn of report.turns) {
    const review = turn.review, attempt = review.attempt;
    lines.push('## ' + turn.id, '', ...review.request.text.split('\n').map(line => '> ' + line), '');
    if (review.origin.kind === 'published-manual-record') lines.push('Earlier documented request: ' + review.origin.source.where, '');
    if (!attempt) {
      lines.push('Turn unobserved (' + (review.unavailable || 'no_observation') + ').', '');
      if (review.screen?.screenshot?.file) lines.push('Last browser frame: ' + screenshot(review.screen.screenshot) + '.', '');
      continue;
    }
    const cost = attempt.cost, recovery = review.recovery;
    const split = cost.owner?.split;
    const results = review.screen?.delivery;
    lines.push(
      '- Capture: private browser observation. Backend: ' + review.deployment.backend.state + '.',
      '- Atlas reported ' + (attempt.completion || 'unknown completion') + ' (' + (attempt.stopped || 'unknown stop') + ').',
      '- First useful output: ' + duration(attempt.firstUsefulMs) + '. Turn: ' + duration(attempt.totalMs) + '.',
      '- Owner request cost: ' + money(cost.owner?.costMicros) + '. Observed subtotal: ' + money(cost.owner?.observedCostMicros) + '.',
      '- Browser turn costs: parent ' + money(cost.browser?.rootMicros) + ', children ' + money(cost.browser?.childMicros)
        + (cost.browser?.complete ? '.' : ' (partial or unobserved).'),
      '- Server spend policy: ' + (cost.spendPolicy.length ? [...new Set(cost.spendPolicy.map(policy => policy.account + ' / ' + (policy.reservation || 'unobserved')
        + (policy.requestCostCapMicros == null ? '' : ' / ' + money(policy.requestCostCapMicros))))].join(', ') : 'unobserved') + '.',
      '- Screen at answer: ' + screenshot(review.screen?.screenshot) + '. Screen after reload: ' + screenshot(recovery?.screenshot) + '.');
    if (split) lines.push('- Owner journal: parent ' + money(split.parent_journal_micros) + ', children ' + money(split.child_journal_micros)
      + ', durable jobs ' + money(split.durable_job_micros) + '. Calls with uncertain cost: ' + (split.uncertain_journal_calls ?? 'unobserved') + '.');
    if (review.map.requested) lines.push('- Requested map at answer: ' + review.map.atAnswer
      + '. Screen visibility: ' + (review.map.visibility || 'unobserved')
      + '. Map criteria after reload: ' + (review.map.afterReload?.map(row => row.verdict).join(', ') || 'unobserved') + '.');
    if (attempt.unmet?.length) lines.push('- Unmet: ' + attempt.unmet.map(item => typeof item === 'string' ? item : JSON.stringify(item)).join(', ') + '.');
    const served = attempt.servedModels.browserProviderStages.map(row => row.served).filter(Boolean);
    lines.push('- Observed browser response models: ' + ([...new Set(served)].join(', ') || 'unobserved') + '.');
    const jobs = attempt.servedModels.durableJobs;
    if (jobs?.jobs?.length) lines.push('- Durable job provider events: ' + jobs.state + ' (' + (jobs.stages?.length || 0) + ' observations).');
    if (results?.datasets?.length) lines.push('- Datasets: ' + results.datasets.map(row => row.id + ' @ ' + row.version).join(', ') + '.');
    if (results?.inlineTables?.length) lines.push('- Inline tables: ' + results.inlineTables.map(row => row.rows + ' rows').join(', ') + '.');
    if (review.screen?.exports?.length) lines.push('- Observed file exports: ' + review.screen.exports.map(row => row.file || row.name + ' (' + row.unavailable + ')').join(', ') + '.');
    if (results?.downloadsOffered?.length) lines.push('- File links: ' + results.downloadsOffered.map(row => row.name).join(', ') + '.');
    if (results?.adoptedObjectIds?.length) lines.push('- Adopted objects: ' + results.adoptedObjectIds.join(', ') + '.');
    if (attempt.operations?.length) lines.push('- Operations: ' + attempt.operations.map(op => op.capabilityId + ' (' + op.status + ')').join(', ') + '.');
    if (attempt.sourceVersions?.length) {
      lines.push('- Source versions:');
      for (const row of attempt.sourceVersions) lines.push('  - ' + row.source + ' · ' + row.version);
    }
    if (attempt.reply) lines.push('', ...attempt.reply.split('\n').map(line => '> ' + line));
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

async function evaluate() {
  const dryRun = has('--dry-run');
  const url = arg('--url', process.env.ATLAS_EVAL_URL || PROD_URL);
  const outDir = resolve(arg('--out', join(ROOT, 'test-results', 'atlas-eval')));
  const only = arg('--only') ? new Set(arg('--only').split(',').map((s) => s.trim())) : null;
  const searchPolicy = arg('--search-policy');
  if (has('--search-policy') && !['parallel', 'first_source'].includes(searchPolicy)) throw new Error('--search-policy is parallel or first_source.');
  const effortPolicy = arg('--effort-policy', searchPolicy ? 'auto' : '');
  if (effortPolicy && !['auto', 'low-adaptive', 'high-fixed'].includes(effortPolicy)) {
    console.error('atlas-eval: --effort-policy is auto, low-adaptive or high-fixed');
    process.exit(2);
  }
  const imageFile = arg('--effort-images');
  const images = imageFile ? JSON.parse(readFileSync(imageFile, 'utf8')) : {};
  if (imageFile && (!effortPolicy || !images || typeof images !== 'object' || Array.isArray(images) ||
      Object.values(images).some((list) => !Array.isArray(list) || list.length > 4 ||
        list.some((data) => typeof data !== 'string' || !/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/]+={0,2}$/i.test(data))))) {
    throw new Error('--effort-images requires an effort policy and a case-to-image object (at most four data URLs per case).');
  }
  const token = process.env.ATLAS_EVAL_REFRESH_TOKEN || '';
  if (!dryRun && !token) {
    console.error('atlas-eval: ATLAS_EVAL_REFRESH_TOKEN is not set. A run without a session measures nothing —');
    console.error('            use --dry-run to check the page and the place probes without one (docs/TESTING.md).');
    process.exit(2);
  }
  const set = loadQuestions();
  const rules = await productRules();
  const which = arg('--set', 'all');
  const privateCases = arg('--private-cases');
  if ((which !== 'all' && !CASE_SETS.includes(which)) || (which === 'user' && !privateCases)) {
    throw new Error('--set must be all or one of ' + CASE_SETS.join(', ') + '. The user set requires --private-cases.');
  }
  const questions = askable(which, privateCases).filter((q) => !only || only.has(q.id));
  const registry = boundRegistry(await productModules((path) => import(pathToFileURL(join(ROOT, path)).href)));
  const lexical = new Map(reachOf(questions, registry).byQuestion.map((row) => [row.id, row]));
  if (Object.keys(images).some((id) => !questions.some((q) => q.id === id))) throw new Error('Every --effort-images case must be selected.');
  const manual = has('--manual');
  const releasePath = arg('--release-observation');
  const release = manual && releasePath ? JSON.parse(readFileSync(resolve(releasePath), 'utf8')) : null;
  const rubric = has('--rubric');
  if (manual && rubric) { console.error('atlas-eval: --manual and --rubric cannot be combined'); process.exit(2); }
  const recordDir = arg('--record') ? resolve(arg('--record')) : '';
  const recorded = [];
  /* the run's own deadline: a question is started only if it can finish — see --deadline-min */
  const t0run = Date.now();
  const deadlineMs = (+arg('--deadline-min', '0') || 0) * 60000;
  const probeRows = manual ? [] : set.placeProbes?.rows || [];
  /* The harness's patience, not a limit on Atlas — see harnessPatienceMs. */
  const patienceMs = harnessPatienceMs(rules, +arg('--patience-min', '0') || 0);

  const turns = [], probes = [];
  const readTurn = (q, obs, capture) => {
    const row = evaluationTurn(q, obs, rules, manual ? capture || {} : null);
    if (row.review) row.review.deployment = manualDeployment(capture?.before?.frontend, release);
    return row;
  };
  let build = null, session = '', rotated = null, fatal = '', S = null;

  try {
    S = await openAtlasSession({ url, token, headed: has('--headed'), dryRun });
    const { page, who } = S;
    build = S.build; session = S.session; fatal = S.fatal;
    if (searchPolicy && !await page.evaluate((mode) => window.IntMapAtlasDebug?.supportsSearchPolicy?.(mode) === true, searchPolicy)) {
      fatal ||= 'the deployed console does not support the requested search policy';
    }
    if (effortPolicy && !await page.evaluate((mode) => window.IntMapAtlasDebug?.supportsEffortPolicy?.(mode) === true, effortPolicy)) {
      fatal ||= 'the deployed console does not support the requested effort policy';
    }

    /* the place probes: no model call, no session needed — they run in every mode */
    for (const row of probeRows) {
      if (fatal || only) { probes.push(judgeProbe(row, { measured: false, unmeasured: fatal ? 'no_observation' : 'not_reached' })); continue; }
      const o = await page.evaluate(PAGE.probe, { asked: row.asked, lang: set.placeProbes.lang || 'en' });
      probes.push(judgeProbe(row, { measured: true, top: o.top, error: o.error }));
    }

    let stopAll = '';
    const reviewSections = manual ? ['objects', 'datasets', 'viewport', 'time', 'routeGeometry'] : [];
    const sections = [...new Set([...sectionsRead(questions, rules), ...sectionsRead(questions.flatMap((x) => x.earlier || []), rules),
      ...deliverableSectionsOf(questions), ...reviewSections])];
    if (manual) mkdirSync(outDir, { recursive: true });
    for (const q of questions) {
      const unavailable = (unmeasured, detail = '') => turns.push(readTurn(q, { measured: false, unmeasured, detail }));
      if (!q.sendable) { unavailable('not_sendable'); continue; }
      if (fatal) { unavailable('no_observation', fatal); continue; }
      if (dryRun) { unavailable('dry_run'); continue; }
      if (!who.signedIn) { unavailable('not_signed_in', who.error || (/refused/.test(session) ? session : '')); continue; }
      if (stopAll) { unavailable('not_reached', stopAll); continue; }
      if (deadlineMs && Date.now() - t0run + patienceMs > deadlineMs) { unavailable('deadline', 'started ' + Math.round((Date.now() - t0run) / 60000) + ' min into a ' + Math.round(deadlineMs / 60000) + '-min run'); continue; }
      const expectsMap = requestedDeliverables(q).some(target => target.kind === 'map');
      const asked = await askOnFreshPage(S, q.text, { patienceMs, effortPolicy, searchPolicy, requestCost: manual || expectsMap || !!effortPolicy,
        images: Object.hasOwn(images, q.id) ? images[q.id] : undefined, earlier: (q.earlier || []).map((e) => e.text),
        sections, manual: manual ? { outDir, id: q.id, files: requestedDeliverables(q).filter(target => target.kind === 'file') } : null });
      if (asked.unmeasured) { turns.push({ ...readTurn(q, asked.unmeasured, asked.capture), ...(effortPolicy ? { effort: null } : {}) }); continue; }
      const obs = observeTurn(q, asked.raw, asked.askRes, asked.earlier);
      /* (atlas-quality-lab) the independent grade — only for a question with a verified answer, only when
         asked for (it costs a use), and never for an empty reply (there is nothing to grade; the
         deterministic grade already says 「absent」) */
      if (rubric && (q.answer || q.set === 'open') && obs.measured) {
        if (!String(obs.reply || '').trim()) obs.rubric = { measured: false, reason: 'no reply to grade' };
        else {
          const g = await page.evaluate(PAGE.grade, rubricRequest(q, obs.reply, factsLine(expressionOf(obs)))).catch((e) => ({ error: String((e && e.message) || e) }));
          obs.rubric = g.error ? { measured: false, reason: 'grader: ' + g.error } : Object.assign(readRubric(g.data, { open: !q.answer }), { model: g.model, provider: g.provider });
        }
      }
      const judged = readTurn(q, obs, asked.capture);
      if (effortPolicy) {
        const row = obs.measurement?.row;
        const costs = [obs].concat(obs.earlier || []).map((e) => {
          const m = e.measurement;
          return m?.effortPolicy === effortPolicy ? m.accounting : null;
        });
        judged.effort = obs.measurement?.effortPolicy === effortPolicy && row ? {
          costMicros: costs.every((c) => c?.cost_known && Number.isFinite(c.cost_micros)) ? costs.reduce((n, c) => n + c.cost_micros, 0) : null,
          observedCostMicros: costs.some((c) => Number.isFinite(c?.cost_micros)) ? costs.reduce((n, c) => n + (c?.cost_micros ?? 0), 0) : null,
          firstUsefulMs: row.first_useful_ms,
          totalMs: row.completion === 'complete' ? row.total_ms : null,
          completion: row.completion,
          outcomeMs: row.total_ms,
          stages: row.effortStages || [],
        } : null;
      }
      if (recordDir) {
        const c = cassetteOf(q, obs, judged, { url, build, when: new Date().toISOString(), runUrl: arg('--run-url') || '' });
        if (c) {
          const exports = asked.capture?.before?.exports?.filter(row => row.file);
          if (exports?.length || Array.isArray(asked.capture?.before?.artifactLinks)) c.artifacts = exports;
          if (Array.isArray(asked.capture?.before?.artifactLinks)) c.artifactLinks = asked.capture.before.artifactLinks;
          const recovery = asked.capture?.after;
          if (recovery) c.recovery = recovery.snapshot ? {
            snapshot: recovery.snapshot, answer: recovery.answer, observedAt: recovery.frontend?.at ?? null,
          } : { unavailable: recovery.unavailable || 'reload_not_observed' };
          recorded.push(c);
        }
      }
      if (obs.measured) judged.record = { operations: obs.operations, calls: obs.calls ? trimCalls(obs.calls) : null, steps: obs.steps, reply: obs.reply, snapshot: obs.snapshot,
        completion: obs.completion, unmet: obs.unmet,   /* (atlas-completion-verdict) the declaration as the turn recorded it — deliverables claimBasis says when it was derived */
        before: obs.before, earlier: obs.earlier ? obs.earlier.map((e) => (e.measured ? { stopped: e.stopped, reply: e.reply, operations: e.operations, snapshot: e.snapshot } : { unmeasured: e.unmeasured, detail: e.detail })) : undefined };
      if (obs.measured) {
        const row = lexical.get(q.id);
        const capabilities = judged.capabilities.length ? judged.capabilities : [...new Set(obs.operations.map(op => op.capabilityId).filter(Boolean))];
        const expected = row?.expected ?? capabilities.map(id => ({ id, rank: null, position: null }));
        const observed = { ...obs, firstUsefulMs: judged.firstUsefulMs };
        if (expected.length) judged.reachStages = turnReach(expected, observed, capOfCall);
        if (row) judged.originalCandidates = row.firstCandidates;
        if (judged.review) judged.review.discovery = { capabilities: judged.reachStages ?? [], originalCandidates: judged.originalCandidates ?? [],
          searches: discoverySearches(obs), firstUsefulMs: judged.firstUsefulMs };
      }
      if (obs.measured) judged.expression = expressionOf(obs);   /* (atlas-ui-parts) the families of output the turn realized — a fact beside the grade, never a target */
      turns.push(judged);
      if (!obs.measured && obs.unmeasured === 'gate_refused') stopAll = 'the page refused ' + q.id + ' before Atlas ran: ' + obs.detail;
      if (!manual && has('--screenshots')) { mkdirSync(outDir, { recursive: true }); await page.screenshot({ path: join(outDir, q.id + '.png') }).catch(() => { }); }
    }
    if (!dryRun && who.signedIn) rotated = await page.evaluate(PAGE.rotated);
  } catch (e) {
    fatal = fatal || ('the page did not boot: ' + String((e && e.message) || e).split('\n')[0]);
    for (const q of questions.slice(turns.length)) turns.push(readTurn(q, { measured: false, unmeasured: 'page_error', detail: fatal }));
    for (const row of probeRows.slice(probes.length)) probes.push(judgeProbe(row, { measured: false, unmeasured: 'page_error', detail: fatal }));
  } finally {
    if (S) await S.browser.close().catch(() => { });
  }

  /* against the previous report: the reference moves only when a fact did not get worse (judge.mjs advance) */
  let previous = null;
  const prevPath = arg('--previous');
  if (prevPath && existsSync(prevPath)) { try { previous = JSON.parse(readFileSync(prevPath, 'utf8')); } catch (_) { previous = null; } }
  const partial = !!only;   /* a partial run must not rewrite the reference of the questions it skipped — nor adopt a new one */
  const bad = manual ? {} : badnessOf(turns, probes);
  const adv = advance(previous && previous.reference, bad);
  const verdict = dryRun ? 'dry-run' : manual ? (turns.some((turn) => turn.measured) ? 'observed' : 'unmeasured')
    : fatal ? 'unmeasured' : verdictOf({ dryRun, turns, probes, regressions: adv.regressions });
  const report = {
    tool: 'scripts/atlas-eval.mjs', version: set.version, url, build, when: new Date().toISOString(),
    runUrl: arg('--run-url') || null, dryRun, partial, session, fatal: fatal || null, verdict, ...(manual && { manual: true }),
    metrics: metricsOf(turns, probes),
    completionRate: completionRateOf(turns.map((t) => t.deliverables)),   /* (atlas-completion-rate) the requested things that existed, apart from what the turns said */
    mapDelivery: mapDeliverySummary(turns),
    ...(effortPolicy ? { effortComparison: { ...effortSample(turns, effortPolicy), searchPolicy: searchPolicy || 'model',
      conditions: hashOf({ questions, images, rubric, patienceMs }) } } : {}),
    previous: previous ? { when: previous.when, runUrl: previous.runUrl || null, verdict: previous.verdict } : null,
    regressions: manual ? [] : adv.regressions, improvements: manual ? [] : adv.improvements,
    reference: (dryRun || partial || manual) ? ((previous && previous.reference) || {}) : adv.reference,
    turns, probes,
  };
  /* (atlas-quality-lab) the time series travels in the report itself: the previous night's history with
     tonight appended (lab.mjs historyOf — a dry or partial run appends nothing) */
  report.history = manual ? (previous?.history || []) : historyOf(previous, report);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'atlas-eval.json'), JSON.stringify(report, null, 2) + '\n');
  const markdown = manual ? renderManualReview(report) : renderMarkdown(report) + '\n\n' + renderTrend(report.history);
  writeFileSync(join(outDir, 'atlas-eval.md'), markdown + '\n');
  if (recordDir) {
    mkdirSync(recordDir, { recursive: true });
    for (const c of recorded) {
      for (const artifact of c.artifacts || []) {
        const oldName = artifact.file;
        artifact.file = c.id + '-' + oldName;
        copyFileSync(join(outDir, oldName), join(recordDir, artifact.file));
      }
      writeFileSync(join(recordDir, c.id + '.json'), JSON.stringify(c, null, 2) + '\n');
    }
    console.log('  recorded ' + recorded.length + ' cassette(s) → ' + recordDir + ' (copy the ones worth keeping into scripts/atlas-eval/cassettes/)');
  }
  const rtOut = arg('--rotated-token-out');
  if (rtOut && rotated) writeFileSync(rtOut, rotated, { mode: 0o600 });   /* ⚠ never printed */

  const M = report.metrics;
  console.log('atlas-eval: ' + verdict + ' — ' + url + (build ? ' (build ' + build + ')' : ''));
  console.log('  session: ' + session);
  if (fatal) console.log('  ' + fatal);
  console.log('  turns: ' + M.measured + ' measured of ' + M.questions + (Object.keys(M.unmeasured).length ? ' · not measured: ' + Object.entries(M.unmeasured).map(([k, n]) => k + ' ×' + n).join(', ') : ''));
  console.log('  probes: ' + M.misresolution.probesMeasured + ' measured · misresolved: ' + (M.misresolution.probes.join(', ') || 'none'));
  if (!manual && M.answers.graded) console.log('  answers right ' + M.answers.correct + '/' + M.answers.graded + ' (wrong ' + M.answers.incorrect + ', not stated ' + M.answers.absent + ')' + (M.answers.rubric.graded ? ' · grader pass ' + M.answers.rubric.pass + '/' + M.answers.rubric.graded : ''));
  if (!manual) { const I = initiativeOf(turns); if (I.graded) console.log('  initiative (0-2, beside the verdict): mean ' + I.mean.toFixed(2) + ' over ' + I.graded + ' · words only where more was invited: ' + (I.wordsOnlyWhereMoreWasInvited.join(', ') || 'none')); }
  if (M.measured) console.log('  reach ' + M.reach.reached + '/' + M.reach.of + ' · zero-op ' + M.zeroOpTurns.length + ' · cut ' + M.cutTurns.n + ' · same call again ' + M.secondOfSameOp.total + ' · over budget ' + M.overBudgetTurns.length);
  if (!manual && adv.regressions.length) console.log('  regressions: ' + adv.regressions.map((x) => x.key).join(', '));
  console.log('  report: ' + join(outDir, 'atlas-eval.md'));
  if (dryRun) process.exit(fatal ? 1 : 0);
  process.exit(verdict === 'ok' || verdict === 'observed' ? 0 : verdict === 'regressed' ? 3 : 1);
}

export function compareEffortReports(baseline, candidate, { axis = 'policy' } = {}) {
  const policies = (r) => ({ effort: r?.effortComparison?.policy, search: r?.effortComparison?.searchPolicy ?? 'model' });
  const left = policies(baseline), right = policies(candidate);
  for (const p of [left, right]) {
    if (!['auto', 'low-adaptive', 'high-fixed'].includes(p.effort) || !['model', 'parallel', 'first_source'].includes(p.search)) {
      throw new Error('Each report needs a recognized effort and search policy.');
    }
  }
  const samePolicy = left.effort === right.effort && left.search === right.search;
  if (axis === 'model' && !samePolicy) throw new Error('Model comparison requires the same effort and search policies.');
  if (axis !== 'model' && samePolicy) throw new Error('Choose different search or effort policies.');
  const build = (r) => typeof r.build === 'string' ? r.build : r.build?.sha || r.build?.commit;
  if (!build(baseline) || build(baseline) !== build(candidate) || baseline.url !== candidate.url) {
    throw new Error('Both reports must cover the same site and build.');
  }
  if (baseline.dryRun || candidate.dryRun) throw new Error('Use reports from measured runs.');
  if (!baseline.effortComparison.conditions || baseline.effortComparison.conditions !== candidate.effortComparison.conditions) {
    throw new Error('Requests, images, goal definitions, grader settings and watchdog conditions must match.');
  }
  const by = new Map(candidate.turns.map((t) => [t.id, t]));
  if (by.size !== candidate.turns.length || new Set(baseline.turns.map((t) => t.id)).size !== by.size || baseline.turns.length !== by.size) {
    throw new Error('Both reports must contain the same unique questions.');
  }
  const pairs = baseline.turns.map((a) => {
    const b = by.get(a.id);
    if (!b || a.text !== b.text || a.lang !== b.lang || a.deliverables && b.deliverables &&
        JSON.stringify(a.deliverables.rows.map(({ kind, why }) => [kind, why])) !== JSON.stringify(b.deliverables.rows.map(({ kind, why }) => [kind, why]))) {
      throw new Error('The request or its deliverable criteria differ for ' + a.id + '.');
    }
    const read = (t) => {
      const e = t.effort;
      const completion = e?.completion ?? t.record?.completion ?? null;
      return {
        answerVerdict: t.metrics?.grade?.verdict ?? null,
        rubricVerdict: t.metrics?.rubric?.verdict ?? null,
        mapVerdict: t.metrics?.map?.verdict ?? null,
        completion, stages: e?.stages || [],
        capabilityDiscovery: t.reachStages ?? null, originalCandidates: t.originalCandidates ?? null,
        delegation: t.metrics?.delegation ?? null,
        displayedMap: t.mapDelivery?.displayed ?? null,
        requestCostMicros: t.requestCostMicros ?? t.mapDelivery?.costMicros ?? null,
        sourceVersions: t.sourceVersions ?? null,
        firstUsefulMs: t.firstUsefulMs ?? e?.firstUsefulMs ?? null,
        mapCompletedMs: t.mapDelivery?.mapCompletedMs ?? null,
        totalMs: completion === 'partial' || completion === 'none' ? null : e?.totalMs ?? null,
        outcomeMs: e?.outcomeMs ?? null,
        totalCostMicros: e?.costMicros ?? null, observedCostMicros: e?.observedCostMicros ?? null,
        achievedTargets: t.deliverables?.present ?? null, requestedTargets: t.deliverables?.rows.length ?? null,
        unobservedTargets: t.deliverables?.unobserved ?? null,
      };
    };
    const x = read(a), y = read(b);
    const models = row => [...new Set(row.stages.filter(stage => stage?.model).map(stage => stage.model))].sort();
    const observed = { baseline: models(x), candidate: models(y) };
    const servedModels = !observed.baseline.length || !observed.candidate.length ? 'unobserved'
      : JSON.stringify(observed.baseline) === JSON.stringify(observed.candidate) ? 'same' : 'different';
    const comparable = axis !== 'model' || servedModels === 'different';
    const delta = Object.fromEntries(Object.keys(x).map((k) => [k, comparable && Number.isFinite(x[k]) && Number.isFinite(y[k]) ? x[k] - y[k] : null]));
    const legacy = left.effort === 'auto' && right.effort === 'high-fixed' && left.search === 'model' && right.search === 'model';
    return { id: a.id, observedSources: compareSourceVersions(x.sourceVersions, y.sourceVersions),
      servedModels, observedModelIds: observed, baseline: x, candidate: y, ...(legacy ? { auto: x, highFixed: y } : {}), delta };
  });
  return { axis, build: build(baseline), url: baseline.url, policies: { baseline: left, candidate: right }, pairs };
}

/* ── the alarm: ONE issue, rewritten with the latest verdict, closed when a run is clean ──────────
   The shape is scripts/deep-alarm.mjs's (#R304): a state, not a log — never a comment a night. */
const GH_BODY_MAX = 65536;   /* GitHub's own limit on an issue body (characters); a longer body is refused whole */
function alarm() {
  const path = arg('--alarm');
  let report = null; try { report = JSON.parse(readFileSync(path, 'utf8')); } catch (_) { report = null; }
  const verdict = report ? report.verdict : 'no-report';
  const runUrl = arg('--run-url') || (report && report.runUrl) || '';
  /* a step before the evaluation can say why there is no report (the workflow's secret gate does) */
  let why = ''; try { why = arg('--why-file') ? readFileSync(arg('--why-file'), 'utf8').trim() : ''; } catch (_) { why = ''; }
  let body = report ? renderMarkdown(Object.assign({}, report, { runUrl: runUrl || report.runUrl })) + '\n\n' + renderTrend(report.history) : [
    '# Atlas evaluation — no report', '', '* run: ' + (runUrl || '(unknown)'), '',
    why || 'The evaluation step produced no report, so nothing was measured tonight — read the run log.',
  ].join('\n');
  body += '\n\nThis issue is opened, rewritten and closed by `scripts/atlas-eval.mjs --alarm` from the nightly `.github/workflows/atlas-eval.yml`.';
  if (body.length > GH_BODY_MAX) body = body.slice(0, GH_BODY_MAX - 200) + '\n\n… (cut to fit GitHub\'s issue body limit — the full report is the run\'s artifact)';
  console.log('atlas-eval alarm: verdict = ' + verdict);
  if (has('--print') || verdict === 'dry-run') { console.log(body); return; }
  const gh = (a) => execFileSync('gh', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  let num = null;
  try { const list = JSON.parse(gh(['issue', 'list', '--state', 'open', '--limit', '50', '--json', 'number,title'])); const hit = list.find((i) => i.title === ALARM_TITLE); num = hit ? hit.number : null; } catch (_) { num = null; }
  if (verdict === 'ok') {
    if (num == null) { console.log('atlas-eval alarm: clean, and nothing is open.'); return; }
    gh(['issue', 'comment', String(num), '--body', 'Clean again — ' + (runUrl || 'the nightly run') + ' (' + new Date().toISOString().slice(0, 10) + ').']);
    gh(['issue', 'close', String(num)]);
    console.log('atlas-eval alarm: clean — closed #' + num + '.');
    return;
  }
  if (num == null) console.log('atlas-eval alarm: opened ' + gh(['issue', 'create', '--title', ALARM_TITLE, '--body', body]));
  else { gh(['issue', 'edit', String(num), '--body', body]); console.log('atlas-eval alarm: rewrote #' + num + '.'); }
}

function validate() {
  const set = loadQuestions();
  const key = loadAnswerKey();
  return productRules().then(async () => {
    const { makeAtlasCapabilities } = await import('../js/atlas-capabilities.js');
    const C = makeAtlasCapabilities({});
    const has = (id) => !!C.resolve(id);
    const bad = validateQuestionSet(set, has).concat(validateAnswerKey(key, has));
    /* one id names one question across both sets — a report row and a cassette refer to it by id alone */
    const seen = new Set();
    for (const q of [...set.questions, ...key.questions, ...loadOpenCases(ROOT), ...loadDeliveryCases(ROOT)]) {
      if (seen.has(q.id)) bad.push('id «' + q.id + '» appears in more than one evaluation case');
      seen.add(q.id);
    }
    return bad;
  });
}

/* (atlas-quality-lab) --replay: every cassette, through the current code, judged — no model, no browser */
async function replayAll() {
  const { productModules } = await import('./atlas-eval/replay.mjs');
  const { evaluateCassettes, loadCassettes, loadSets, renderReplay } = await import('./atlas-eval/lab.mjs');
  const { pathToFileURL } = await import('node:url');
  const P = await productModules((p) => import(pathToFileURL(join(ROOT, p)).href));
  const records = arg('--cassettes');
  const res = await evaluateCassettes(loadCassettes(ROOT, records && resolve(records)), {
    P, sets: loadSets(ROOT, arg('--private-cases')), root: ROOT,
  });
  const md = renderReplay(res);
  const outDir = resolve(arg('--out', join(ROOT, 'test-results', 'atlas-eval')));
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'replay.md'), md + '\n');
  console.log(md);
  return res.some((r) => r.problems.length) ? 1 : 0;
}

function offlineInputs(root) {
  const dir = join(root, 'scripts', 'atlas-eval');
  const sets = ['questions.json', 'answer-key.json', 'open-questions.json', 'user-cases.json', 'delivery-cases.json'];
  const cassettes = readdirSync(join(dir, 'cassettes')).filter(name => name.endsWith('.json')).sort();
  const fingerprint = names => hashOf(names.map(name => [name, createHash('sha256').update(readFileSync(join(dir, name))).digest('hex')]));
  return { corpusSha256: fingerprint(sets), cassettesSha256: fingerprint(cassettes.map(name => 'cassettes/' + name)) };
}

async function offlineAll() {
  const privateCases = arg('--private-cases');
  const records = arg('--cassettes');
  const checkout = checkoutOf(ROOT);
  const unavailable = [];
  const attempt = async (phase, work) => {
    try { return await work(); }
    catch (error) {
      unavailable.push({ phase, reason: 'phase_failed', kind: error instanceof SyntaxError ? 'invalid_input' : error?.code === 'ENOENT' ? 'missing_input' : 'execution_error' });
      return null;
    }
  };
  const versions = await attempt('version_inputs', () => {
    const versions = offlineInputs(ROOT);
    if (privateCases) versions.privateCorpusSha256 = createHash('sha256').update(readFileSync(privateCases)).digest('hex');
    if (records) {
      const paths = readdirSync(records).filter(name => name.endsWith('.json')).sort();
      versions.cassettesSha256 = hashOf(paths.map(name => [name, createHash('sha256').update(readFileSync(join(records, name))).digest('hex')]));
    }
    return versions;
  });
  let replay = null, reach = null;
  const details = [];
  {
    const common = await attempt('load_modules_and_corpus', async () => {
      const lab = await import('./atlas-eval/lab.mjs');
      const P = await productModules(path => import(pathToFileURL(join(ROOT, path)).href));
      return { lab, P, sets: lab.loadSets(ROOT, privateCases) };
    });
    if (common) {
      const { lab, P, sets } = common;
      replay = await attempt('replay', () => lab.evaluateCassettes(lab.loadCassettes(ROOT, records && resolve(records)), { P, sets, root: ROOT }));
      reach = await attempt('lexical_reach', () => reachOf(sets.answers.questions, boundRegistry(P)));
      if (replay) details.push(lab.renderReplay(replay));
      if (reach) details.push((await import('./atlas-eval/reach.mjs')).renderReach(reach));
    }
  }
  if (!checkout.commit) unavailable.push({ phase: 'identify_checkout', reason: 'no_checkout_commit' });
  const rep = offlineReport({ replay, reach, ...checkout, versions, unavailable });
  writeOffline(offlineOut(), rep, details);
  return unavailable.length ? 2 : rep.state === 'regression' ? 1 : 0;
}

if (isEntry) {
  if (has('--compare-effort') || has('--compare-model')) {
    const model = has('--compare-model');
    const p = argv.indexOf(model ? '--compare-model' : '--compare-effort');
    try {
      const [baseline, candidate] = argv.slice(p + 1, p + 3).map((path) => JSON.parse(readFileSync(path, 'utf8')));
      console.log(JSON.stringify(compareEffortReports(baseline, candidate, { axis: model ? 'model' : 'policy' }), null, 2));
    } catch (e) { console.error('atlas-eval: ' + e.message); process.exitCode = 2; }
  } else if (has('--alarm')) alarm();
  else if (has('--replay')) process.exit(await replayAll());
  else if (has('--offline')) process.exit(await offlineAll());
  else if (has('--validate')) {
    const bad = await validate();
    if (bad.length) { for (const b of bad) console.log('  FAIL  ' + b); process.exit(1); }
    console.log('atlas-eval: the problem set is well formed');
  } else await evaluate();
}
