/* ============================================================================
 *  IntMap · ATLAS — ONE ANSWER, ONE CALL, ONE AUDIT — AND THE AUDIT ONLY REPORTS  (#R472)
 * ----------------------------------------------------------------------------
 *  The order matters and it is fixed here so no call site can reorder it:
 *
 *    1. build the EVIDENCE REGISTRY from what IntMap actually has — the articles it fetched, the
 *       figures it holds — and mint the callId BEFORE the call, so the registry is bound to the
 *       call that is about to happen rather than to whichever call answers last;
 *    2. ask ONCE, with the schema, showing the model evidence IDS and no URLs;
 *    3. AUDIT the structure against the registry (js/atlas-answer-audit.js) and HAND THE FINDINGS
 *       TO ATLAS. Nothing here edits, deletes or re-asks the answer.
 *
 *  ══ ⚠⚠⚠ (#R472) WHAT THIS FILE STOPPED DOING, AND WHY THAT IS THE FIX ═══════════════════════════
 *  Reported: 「岐阜県で藤の名所は」 came back as Atlas answering from its own knowledge above the
 *  banner 「裏付けを確認できなかった記述は、この回答から取り除きました」 — over an empty document.
 *
 *  #R350 gave this file two powers over the model's answer: ask AGAIN when the audit found
 *  something (step 4), and, if that also failed, REBUILD the answer in code — keep the claims that
 *  passed, delete the rest (step 5, `degrade`). Both are gone.
 *
 *  ⚠ THEY WERE MEASURED ON THE LIVE SITE BEFORE THEY WERE REMOVED. For `analysis_structured`, the
 *  hosted web search runs (`webUsed:true`, 2 searches) and the provider returns **ZERO** citation
 *  annotations — because IntMap's own ANSWER CONTRACT tells the model never to write a URL, and the
 *  annotation is attached where the model writes one. Same question, same schema, same web mode,
 *  the only difference being the contract: **with it, 0 citations; without it, 2.** So a
 *  `hosted_web` record could never enter the registry on this path, every primary claim was
 *  `evidence.primary_unsupported`, the repair (shown the same evidence list) wrote
 *  「无法核实」, and `degrade` removed every claim — leaving `directAnswer.text` empty, which the
 *  call site then reported as 「分析没有回传结果」. **The tool returned nothing at all.**
 *
 *  ⚠ THE ANSWER WAS NOT WRONG. It named 赤坂スポーツ公園, its address and its bloom season, off two
 *  real searches. What it lacked was an ID LINKING A SENTENCE TO A PAGE — and IntMap is the reason
 *  that ID cannot exist. Deleting the sentence for it punished the model for IntMap's own rule.
 *
 *  ⚠ AND THE SECOND «ANSWER» IN THE REPORT WAS THE CORRECT CONSEQUENCE OF THE FIRST. Atlas is told
 *  when an answer came back gutted (#R419) and it did the right thing: it answered the reader
 *  itself. Two answers stacked in one reply is what «code deleted the tool's answer» looks like
 *  from the outside. One cause, not two.
 *
 *  WHAT REPLACES THEM: nothing. The audit still runs, every rule intact, and its findings go to the
 *  developer trace and to Atlas — which is an AI, reads them, and decides what to say. That is the
 *  same authority #R413 restored everywhere else in Atlas, arriving here.
 *
 *  ⚠ THE READER IS NOT LESS PROTECTED. The guarantee that named #R350 — «a URL the model invented
 *  never reaches the reader as a link» — lives in the RENDERER and the REGISTRY, not here: source
 *  cards are built only from records IntMap put in, and js/atlas-answer-render.js never linkifies
 *  prose. `degrade` was not enforcing that. It was only deleting text.
 *
 *  ⚠ NOTHING HERE TOUCHES THE DOM AND NOTHING HERE CALLS THE NETWORK DIRECTLY. `ask` is injected,
 *  so tests/atlas-answer-audit-checks.test.mjs (#R472) runs the whole pipeline against a scripted model with no browser
 *  and no key.
 * ==========================================================================*/

import { makeAtlasEvidence } from './atlas-evidence.js';
import { makeAtlasAnswerContract } from './atlas-answer-contract.js';
import { makeAtlasAnswerAudit } from './atlas-answer-audit.js';
import { recordAnswer, sharedEvidenceGraph } from './evidence-graph-record.js';

export function makeAtlasAnswerPipeline() {
  return (function () {
  const { makeEvidenceRegistry, canonicalizeUrl } = makeAtlasEvidence();
  const { normalizeAnswer, answerContractRules } = makeAtlasAnswerContract();
  const { auditAnswer } = makeAtlasAnswerAudit();

  let _seq = 0;
  function newCallId(prefix) {
    _seq++;
    let t = 0; try { t = Date.now(); } catch (_) { t = 0; }
    return String(prefix || 'ans') + '-' + t.toString(36) + '-' + _seq;
  }

  /**
   * runStructuredAnswer(opts) -> {env, registry, audit, trace}
   *
   * opts:
   *   question          the user's text
   *   dataBlock         the DATA blocks IntMap assembled (time context, coverage, layer values …) —
   *                     a string, or a list of strings and {tag, label, text} blocks (#732)
   *   systemPrompt      the analysis system prompt WITHOUT any source/trailer instructions
   *   language          the answer language, as a name ("Japanese")
   *   temporalMode      'current' | 'historical' | 'mixed' | 'unspecified'
   *   requestedOutputs  from the request profile
   *   turnId            the #R318 turn key
   *   parentTurnId      the reader's turn key, when turnId is a delegated worker's child key
   *   webMode           'off' | 'auto' | 'required'
   *   clientSources     the srcSink IntMap gathered  [{url,title,src,date,dateType,origin}]
   *   appFacts          measured values IntMap holds [{title,publisher,validTime,supportFacts:[…]}]
   *   webSources        web pages already RETRIEVED earlier in this turn [{url,title,publisher?,retrievedAt}]
   *                     (atlas-completion) — registered before the call, each with its own retrieval time,
   *                     so the model is shown an id for every page that was actually fetched
   *   retrievedAt       ISO stamp for this turn
   *   ask(prompt, system, opts) -> {data?, text, meta, citations, callId}
   *   parseJSON(text)   -> object | null
   */
  // Positions are in the provider's original response, before JSON normalization.
  // Only a text field mapping to one claim can inherit a provider annotation.
  function bindSearchCitations(raw, text, citations, records, registry, listed) {
    if (!Array.isArray(raw?.claims)) return raw;
    const bindings = new Map(), owners = new Map();
    const assign = (wording, ids) => {
      if (!wording || !Array.isArray(ids) || !ids.length) return;
      if (!owners.has(wording)) owners.set(wording, new Set());
      ids.forEach((id) => owners.get(wording).add(id));
    };
    raw.claims.forEach((c) => assign(c?.text, [c?.id]));
    assign(raw.directAnswer?.text, raw.directAnswer?.claimIds);
    (raw.sections || []).forEach((s) => (s.blocks || []).forEach((b) => assign(b.text, b.claimIds)));
    const pageKey = (url) => canonicalizeUrl(url).url?.split('#')[0];
    const admitted = new Map(records.map((r) => [pageKey(r.finalUrl), r.id]));
    const byUrl = (url) => admitted.get(pageKey(url));
    for (const match of String(text || '').matchAll(/"text"\s*:\s*("(?:[^"\\]|\\.)*")/g)) {
      const token = match[1], start = match.index + match[0].length - token.length;
      let wording;
      try { wording = JSON.parse(token); } catch (_) { continue; }
      const ids = owners.get(wording);
      if (ids?.size !== 1) continue;
      const cid = ids.values().next().value;
      for (const annotation of citations) {
        if (!Number.isInteger(annotation.startIndex) || !Number.isInteger(annotation.endIndex) ||
          annotation.endIndex <= annotation.startIndex || annotation.startIndex <= start || annotation.endIndex >= start + token.length) continue;
        const eid = byUrl(annotation.url);
        if (!eid) continue;
        if (!bindings.has(cid)) bindings.set(cid, []);
        bindings.get(cid).push(eid);
      }
    }
    return { ...raw, claims: raw.claims.map((c) => {
      if (!c) return c;
      const ids = (Array.isArray(c.evidenceIds) ? c.evidenceIds : []).map((ref) => {
        if (listed.has(ref)) return ref;
        return byUrl(ref) || (registry.get(ref) ? 'unlisted-' + ref : ref);
      });
      return { ...c, evidenceIds: [...new Set(ids.concat(bindings.get(c.id) || []))] };
    }) };
  }

  async function runStructuredAnswer(opts) {
    const ask = opts.ask, parseJSON = opts.parseJSON;
    const callId = newCallId('ans');
    const registry = makeEvidenceRegistry({ callId, turnId: opts.turnId || '', retrievedAt: opts.retrievedAt || '' });
    registry.addClientSources(opts.clientSources || []);
    /* ⚠ (atlas-completion) A PAGE THAT WAS FETCHED HAS AN ID BEFORE THE MODEL IS ASKED. The prompt below
       still says «a page your web search opens has no id here yet» — true of a page opened DURING this
       call, and only of that one. A page an earlier call of the same turn retrieved (its hosted search's
       citations, carried by the caller) is a document IntMap holds, with an address and a retrieval
       time, and it used to have no id in the next call either — so a fare or a timetable read off it
       could only be written as an unsupported sentence. It enters as a record IntMap holds
       (client_source: retrieved, not «web-verified by this call» — that label stays the provider's,
       js/atlas-evidence.js addProviderCitations) with the time it was actually retrieved. */
    (Array.isArray(opts.webSources) ? opts.webSources : []).forEach((w) => {
      if (!w || !w.url) return;
      registry.add({ origin: 'client_source', sourceType: 'secondary', originalUrl: String(w.url), title: String(w.title || ''),
        publisher: String(w.publisher || ''), label: String(w.label || ''), sourceVersion: w.sourceVersion, validTime: w.validTime, validUntil: w.validUntil, primarySource: w.primarySource, retrievedAt: String(w.retrievedAt || opts.retrievedAt || ''), dateType: 'retrieval_time' });
    });
    (opts.appFacts || []).forEach((f) => registry.addAppData(f));
    /* ⚠ (#732) `dataBlock` MAY BE A LIST OF PARTS. A string part is prompt text as before; a part
       `{tag, label, text}` is one DATA block IntMap gathered, and it enters the registry as a record
       (js/atlas-evidence.js `addDataBlock`) whose id is written into the block's own heading — so a
       claim can name the block it rests on, and the caller can tell which blocks the answer used
       from the claims instead of from what it happened to put in the prompt. */
    let dataText = '';
    const listed = new Set();
    /* ⚠⚠⚠ (atlas-find-semantic) A PART MAY BE A FUNCTION OF THE REGISTRY. The caller's NEWS EVIDENCE list
       numbered the articles [e1]… by date, and this registry numbered the SAME articles e1… in the order
       they were fetched — both in one prompt, so a claim citing «e3» from the list was resolved here to a
       different article and the reader's source line named it. A text that lists registered documents is
       written from `idOf`, after the client sources are in, so there is one numbering. */
    (Array.isArray(opts.dataBlock) ? opts.dataBlock : [opts.dataBlock]).forEach((p) => {
      if (typeof p === 'function') {
        dataText += String(p({ idOf: (url) => {
          const id = registry.idOf(url);
          if (id) listed.add(id);
          return id;
        } }) || '');
        return;
      }
      if (!p || typeof p !== 'object') { dataText += String(p || ''); return; }
      const r = registry.addDataBlock({ title: String(p.tag || ''), label: String(p.label || ''), publisher: p.publisher, dateType: p.dateType || 'retrieval_time', validTime: p.validTime, validUntil: p.validUntil, retrievedAt: p.retrievedAt });
      if (r) listed.add(r.id);
      dataText += '[' + String(p.tag || '') + (r ? ' — evidence id ' + r.id : '') + ']\n' + String(p.text || '') + '\n\n';
    });

    const contract = answerContractRules({ language: opts.language || 'the user\'s language' });
    const system = String(opts.systemPrompt || '') + '\n\n[ANSWER CONTRACT]\n' + contract;

    /* ⚠ (#R472) AND THE PROMPT STOPPED SAYING SOMETHING THAT WAS NOT TRUE. It used to declare the
       list below «the only sources that exist for this answer» — to a call that was about to run a
       web search, and, for any question IntMap holds no article about, of an EMPTY list. That was a
       lie the model obeyed. It is not replaced by a longer instruction: the false clause is kept
       only where it is true (no search running), and where a search IS about to run the model is
       told plainly that a page it opens has no id here and that the sentence is still worth
       writing. */
    const preview = registry.promptRecords(opts.question);
    for (const record of preview) listed.add(record.id);
    const evBlock = registry.promptBlock(preview);
    const searching = (opts.webMode || 'auto') !== 'off';
    const evidenceSection = listed.size
      ? ('[EVIDENCE RECORDS — cite these ids in evidenceIds. An id that is '
        + 'not in the evidence preview or named DATA blocks is a fabrication.'
        + (searching
          ? ' A page your web search opens during this call has no id here yet; place its exact URL in the corresponding claim’s evidenceIds.'
          : ' They are the only sources that exist for citation by ID in this answer.')
        + ']\n' + evBlock + '\n\n')
      : (searching
        ? '[EVIDENCE RECORDS — none. IntMap holds no source of its own for this question. Answer from your web search '
          + 'and your own knowledge; put its exact cited URLs only in the claims’ evidenceIds and never invent an id.]\n\n'
        : '');
    const prompt = '[QUESTION]\n' + String(opts.question || '') + '\n\n'
      + dataText + evidenceSection;

    const trace = { callId, calls: [] };
    const ctx = { heldText: opts.heldText, now: opts.now ?? Date.now(), webUsed: false, temporalMode: opts.temporalMode || 'unspecified' };

    /* ── 2) the one call ─────────────────────────────────────────────────────────────────────── */
    const first = await ask(prompt, system, {
      task: 'analysis_structured', webMode: opts.webMode || 'auto',
      callId, turnId: opts.turnId || '', parentTurnId: opts.parentTurnId || undefined,   /* (atlas-verify-metrics) set when a delegated worker's capability makes this call: it is journalled as that child's */
    });
    ctx.webUsed = !!(first && first.meta && first.meta.webUsed);
    const providerRecords = registry.addProviderCitations((first && first.citations) || [], { callId: (first && first.callId) || callId, webUsed: ctx.webUsed });
    /* (atlas-completion) WHAT THE SEARCH DID, AS ai-proxy REPORTED IT — not_run / failed / empty / ok with its
       reason (supabase/functions/ai-proxy/provider-call.ts webOutcome). null when the server said nothing:
       an unreported outcome is not a failed one, and the caller words the two differently. */
    const fm = (first && first.meta && typeof first.meta === 'object') ? first.meta : null;
    const web = (fm && fm.web && typeof fm.web === 'object' && typeof fm.web.state === 'string')
      ? { state: String(fm.web.state), reason: fm.web.reason == null ? null : String(fm.web.reason),
        searches: +fm.web.searches || 0, sources: (typeof fm.web.sources === 'number') ? fm.web.sources : null }
      : null;
    /* …and whether the answer ENDED (ai-proxy meta.status / incompleteReason): a cut answer is still audited
       and rendered, and the caller says it was cut instead of presenting it as whole */
    const finish = { status: (fm && fm.status === 'incomplete') ? 'incomplete' : (fm && fm.status === 'complete') ? 'complete' : null,
      reason: (fm && fm.incompleteReason) ? String(fm.incompleteReason) : null };

    /* ⚠ `data` FIRST. The transport is askAIJSONEnvelope, which has already parsed this call's
       JSON; parsing `text` a second time would be a second chance to disagree with it. */
    const body = (o) => (o && o.data != null) ? o.data : parseJSON((o && o.text) || '');
    const raw = body(first);
    const answer = bindSearchCitations(raw, first?.text, first?.citations || [], providerRecords, registry, listed);
    const env = normalizeAnswer(answer, {
      turnId: opts.turnId || '', callId, text: opts.question || '', language: opts.language || '',
      temporalMode: ctx.temporalMode, requestedOutputs: opts.requestedOutputs || [],
      answerGoal: opts.answerGoal || '',
    });

    /* ── 3) audit, and REPORT ────────────────────────────────────────────────────────────────── */
    const audit = auditAnswer(env, registry, ctx);
    trace.calls.push({ callId, task: 'analysis_structured', errors: audit.errors.length, warnings: audit.warnings.length });
    env.audit = { citationQuality: audit.citationQuality, status: audit.errors.length ? 'findings' : 'passed', errors: audit.errors, warnings: audit.warnings };
    trace.status = env.audit.status;
    trace.coverage = audit.citationQuality.coverage;
    trace.contextualSupport = audit.citationQuality.contextualSupport;
    trace.evidence = registry.size();
    /* (evidence-graph) the answer's figures enter the long-lived lineage graph (js/evidence-graph.js); a recorder failing never fails the answer */
    try {
      const eg = opts.evidenceGraph || sharedEvidenceGraph();
      if (eg?.graph) {
        const used = new Map();
        for (const pair of audit.citationQuality.pairs) {
          if (!pair.attached) continue;
          if (!used.has(pair.claimId)) used.set(pair.claimId, new Set());
          used.get(pair.claimId).add(pair.evidenceId);
        }
        const claims = env.claims.filter((claim) => used.has(claim.id)).map((claim) =>
          ({ ...claim, evidenceIds: [...used.get(claim.id)] }));
        trace.graph = recordAnswer(eg.graph, { registry, claims, callId, turnId: opts.turnId || '', model: opts.model || '' });
      }
    } catch (_) { trace.graph = null; }
    /* (atlas-completion) every document with an address the registry holds after the call — what was fetched,
       by IntMap or by this call's search, with its id and retrieval time — so the caller can hand it to Atlas
       and to the next call of the turn (opts.webSources) instead of it being forgotten with this registry */
    const retrieved = registry.all().filter((r) => r.finalUrl).map((r) => ({
      id: r.id, url: r.finalUrl, title: r.title, publisher: r.publisher, origin: r.origin, retrievedAt: r.retrievedAt, sourceVersion: r.sourceVersion, validTime: r.validTime, validUntil: r.validUntil, primarySource: r.primarySource }));
    return { env, registry, audit, trace, webUsed: ctx.webUsed, web, finish, retrieved };
  }

  /**
   * auditMeta(env) -> meta | null   — what the CALLER passes to Atlas when the audit found something.
   *
   * ══ ⚠ (#R419, KEPT; #R472, NARROWED) ═══════════════════════════════════════════════════════════
   * #R419's finding stands and is the reason this function exists: a tool result that hides what
   * happened leaves Atlas describing a document that is not on the screen. What changed is the fact
   * being reported. It used to be 「this answer was GUTTED — n claims removed」, because code had
   * just removed them. Nothing is removed now, so what Atlas is told is what the audit NOTICED
   * about an answer that is on the screen in full.
   *
   * ⚠ IT CARRIES CODES, NOT A VERDICT. Atlas is the reader of this, and Atlas is an AI: it can tell
   * `contradiction.superlative_beaten` (the answer argues with itself — say so) from
   * `evidence.primary_unsupported` (IntMap had no record to link — often nothing to say at all)
   * better than a severity column in this repository can.
   */
  function auditMeta(env) {
    const a = env && env.audit;
    const findings = [...(a?.errors || []), ...(a?.warnings || []).filter((w) => w.code === 'evidence.visible_claim_unbound')];
    if (!findings.length) return null;
    const codes = [];
    findings.forEach((e) => { if (e && e.code && codes.indexOf(e.code) < 0) codes.push(e.code); });
    /* ⚠⚠⚠ (#R760) ITS OWN SPELLING, BECAUSE `unverified` ALREADY MEANT SOMETHING ELSE. This note
       says, in its own words, that it is NOT a verdict — and it used to ride the one field in the
       codebase that IS one: #R142's flag, set by the layer toggle when the map never changed, and
       read as failure in three places (js/atlas-turn-results.js `score` −2, js/atlas-console.js
       `_visFailed`, js/atlas-results.js `fromLegacy` → `partial`). So an answer the audit merely
       had a REMARK about was ranked BELOW one it had nothing to say about — and a refusal, having
       no claims to find fault with, is exactly the kind of answer the audit has nothing to say
       about. Measured on production 2026-09-16, 「日本の47都道府県を人口順に色分けして」: two analyses in one
       turn, one refusing and one answering, both rendered into the same bubble. Two facts must not
       share one spelling ([[intmap-two-readers-one-field-list]] is the same shape from the other
       side). Atlas still receives this — the executor carries the case's own meta through. */
    return { auditFindings: codes,
      visibleEvidenceFindings: findings.filter((e) => e.code.startsWith('evidence.visible_claim_')),
      auditNote: 'The answer is rendered in full. The audit reported ' + codes.join(', ') + '. '
        + (codes.includes('evidence.visible_claim_unbound') ? 'The cited material is already held; the audit could not establish which visible words it supports. Examine the held observation and wording before acquiring another source. ' : '')
        + (codes.includes('evidence.visible_claim_contradicted') ? 'Part of the visible wording conflicts with a held observation. ' : '')
        + 'Read each finding with its details when explaining the evidence to the reader.' };
  }

    const API = { runStructuredAnswer, auditMeta };
    return API;
  })();
}
