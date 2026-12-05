// ============================================================================
//  IntMap · ai-proxy · ask — one POST, from the reader's JWT to the answer
// ----------------------------------------------------------------------------
//  (atlas-core-split) The body of index.ts's Deno.serve, moved unchanged: the steps 1–6 that
//  index.ts's header describes, in that order. What differs by TASK is no longer written here as
//  `task === "…"` — it is read from the task's own record (`spec`, tasks/<task>.ts).
// ============================================================================

import { createClient } from "@supabase/supabase-js";   // pinned in this function's deno.json
/* (#R801) The bounded reader and the bounded fetch every keyless relay already uses. The request
   body and the provider's answer are read through them so a byte ceiling and a deadline hold WHILE
   the bytes arrive, not after they have all been buffered. */
import { readCapped, RelayError } from "../_shared/relay-guard.js";
import { secretKey, publishableKey, denoEnv } from "../_shared/supabase-keys.js";
/* (ai-one-ledger) The plan table, the account and the turn ledger's doors (written to be shared by
   every caller that charges the same allowance), and what a provider answer cost (one shape for three providers,
   plus the Anthropic prompt-cache breakpoints). */
import { accountFor, openTurn, openChildTurn, reserveSpend, settleSpend, refundTurn, settleTurn, recordUsage, recordHealth, recordJournal, LedgerUnavailable, cohortOf, NEWCOMER } from "../_shared/ai-ledger.js";
import { usageMeter } from "../_shared/ai-usage.js";
/* (atlas-live-stream) The provider's server-sent events, read twice: as previews for the reader while
   they arrive, and folded back into the body the parsers below already read. */
import { previewSink, sseEncode, HEARTBEAT_MS } from "../_shared/ai-stream.js";
/* (edge-spend-and-models) The model table, the provider-answer ceilings and the one door to a paid
   provider are shared with every other function that holds a provider key — see that file's header
   for what was found when each of them lived here and in four other places. */
import { LIQUID_DECISION_MODEL, OPENAI_DEFAULT_MODEL, FALLBACK_CHAIN, PROVIDER_DEFAULT_MODEL, costMicros, priceOf, HOSTED_SEARCH_MICROS, usesOpenAICacheWrites, outputCeilingOf } from "../_shared/ai-provider.js";
/* (atlas-quality-lab) the independent grader's shape, budget and provider rule — shared with
   scripts/atlas-eval/grade.mjs, which reads the grade back against the same criteria */
import { graderProviderFor } from "../_shared/atlas-grade-schema.js";
import {
  cors, json, GLOSS_PLAN_LIMITS, GLOSS_LANE, MAX_GLOSS_PROMPT, TURN_TTL_S, MAX_TURN_KEY, REPLAY_KEY_OK,
  CEILING, NEWCOMER_CEILING, PROVIDERS, MODEL_ID_OK, MAX_PROMPT, MAX_SYSTEM, MAX_IMAGES, MAX_BODY_BYTES, MAX_IMAGES_BYTES,
  MAX_FILES, MAX_FILE_TEXT, MAX_FILES_TEXT, MAX_DOCS, MAX_DOC_BYTES, MAX_DOCS_BYTES, DOC_MIME,
  delegationPolicy, delegationModel, delegationModelOptions, delegationModelHint, turnCostCapMicros, dayCostCapMicros,
} from "./config.ts";
import { normalizeTurn, cacheBasis, sha256Hex } from "./turn.ts";
import type { TurnReq, TurnItem } from "./turn.ts";
import { schemaOk, openAiSchemaFormat } from "./schema.ts";
import { TASKS, maxOutputFor, HARD_MAX_OUTPUT } from "./tasks/index.ts";
import { hintedMaxOutput, fitOutputToRoom } from "./tasks/spec.ts";
import { parseDataUrl, b64Bytes } from "./media.ts";
import { acceptDocRefs, signDocRefs } from "./doc-refs.ts";
import type { ImgPart, FilePart, DocPart, WebCitation } from "./media.ts";
import { ProviderError, webOutcome, transientRetry } from "./provider-call.ts";
import type { Meter, StreamSink } from "./provider-call.ts";
import { callOpenAI } from "./providers/openai.ts";
import { callLiquidDecisions, decisionJobMicros } from "./providers/liquid-decisions.ts";
import type { DecisionBudget } from "./providers/liquid-decisions.ts";
import { callGemini, callGeminiRetry, callGeminiTurn, geminiRetry } from "./providers/gemini.ts";
import { callAnthropic, callAnthropicTurn } from "./providers/anthropic.ts";
import { listModels } from "./models.ts";
import { awaitAnswer, bindDecisionReplayKey, bindWorkerReplayKey, isDecisionStorageKey, replayed, replayKeyFor, runHeldAnswer } from "./replay.ts";

type AskPayload = {
  prompt?: string; system?: string; images?: (string | { name?: string; dataUrl?: string })[]; lang?: string;
  /* (#R540) the two attachment channels — extracted text, and documents the provider parses */
  files?: { name?: string; text?: string; truncated?: boolean; window?: { offset: number; length: number; total: number; prefix: number } }[];
  docs?: { name?: string; mime?: string; b64?: string }[];
  docRefs?: unknown;   /* (atlas-mainloop-reliability) references to documents an earlier call of the turn uploaded — doc-refs.ts */
  web?: boolean; webMode?: string; task?: string; requestedCount?: number; schema?: unknown; imageDetail?: string;
  effortHint?: string; turnId?: string;
  decisionMode?: unknown;
  /* (atlas-unbounded-turns) the output budget Atlas chose for THIS request — honoured on a task whose file says outputHint */
  maxOutputHint?: number;
  /* (#R722) developer-only, ignored for everyone else - see the block after the parse. */
  op?: string; provider?: string; model?: string;
  /* (atlas-native-tools) protocol 2 — see normalizeTurn */
  protocol?: number; input?: unknown[]; tools?: unknown[]; toolChoice?: string;
  /* (atlas-stream-replay) the key this request's answer is held under — see ANSWER_LEASE_S */
  replayKey?: string;
};

/* (speed-overhaul) the subject a bearer token CLAIMS — unverified, read only to start the plan lookup early
   (see its use in ask()). Never an identity: getUser() is what decides who the caller is. */
function jwtSubject(authHeader: string): string {
  try {
    const tok = String(authHeader || "").replace(/^Bearer\s+/i, "");
    const part = tok.split(".")[1]; if (!part) return "";
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const sub = JSON.parse(atob(b64))?.sub;
    return typeof sub === "string" && /^[0-9a-f-]{36}$/i.test(sub) ? sub : "";
  } catch (_) { return ""; }
}

export async function ask(req: Request): Promise<Response> {

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = publishableKey(denoEnv);
  const serviceKey = secretKey(denoEnv);

  // 1) Identify the user from their JWT. Login is required.
  const authHeader = req.headers.get("Authorization") || "";
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  // Service-role client for the quota table + plan lookup.
  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  /* (speed-overhaul) THE PLAN IS READ WHILE THE TOKEN IS VERIFIED, NOT AFTER. These were two round trips in
     series on EVERY step of an Atlas turn (Auth, then profiles). The plan read is a SELECT keyed by the
     token's own subject, so it is started beside getUser() on that claimed subject — and its answer is
     used ONLY when the verified user is that subject. A forged or foreign token gets a 401 from getUser()
     exactly as before and the speculative read is discarded unread; a token whose subject differs from
     the verified id (it cannot, for a token Auth accepts) is simply read again for the verified id. */
  const claimed = jwtSubject(authHeader);
  const env = (k: string) => Deno.env.get(k) || "";
  const early = claimed ? accountFor(db, claimed, env).catch(() => null) : null;
  const { data: userData } = await userClient.auth.getUser();
  const sessionUser = userData?.user;
  if (!sessionUser) return json({ error: "auth", message: "Login required." }, 401);
  const user = sessionUser;

  // 2) Plan → limit. (ai-one-ledger) Resolved by _shared/ai-ledger.js accountFor — profiles.plan, then
  //    the developer override below — so any other caller of the ledger resolves the SAME account the same way.
  /* (#R31/#R32) Developer override → UNLIMITED AI, quota never consumed ("AI機能の使用は無制限に").
     ⚠ IT IS A USER ID NOW, AND THE ID LIVES IN A SECRET RATHER THAN IN THIS FILE. The rule used to be
     a hard-coded e-mail address compiled into a PUBLIC repository, which is three separate problems:
       · it publishes the maintainer's address to anyone who reads the source;
       · it makes the privilege depend on `auth.users.email`, a field that a provider can change
         (an Apple private-relay address is re-issued when the user turns off «Hide My Email») and
         that several identity providers let the account holder edit;
       · and it is unrevocable without a redeploy.
     The identity is the immutable `auth.users.id`, supplied through the DEV_USER_IDS secret
     (`supabase secrets set DEV_USER_IDS=<uuid>`), so the RIGHTS are unchanged — the same account is
     still exempt from consumption and still resolves to plan "unlimited" — while the address is gone
     from the tree and the grant can be moved or withdrawn without touching code. `profiles.plan`
     carries the same grant in the database, so the two agree even if the secret is ever unset.
     (ai-one-ledger) The rule itself is _shared/ai-ledger.js devUserIds now — unchanged, moved. */
  const account = (early && claimed === user.id && await early) || await accountFor(db, user.id, env);
  const isDev = account.isDev;
  const plan = account.plan;
  const limit = account.limit;

  /* (#R318) The turn key travels in a HEADER, not in the JSON body, because the body has not been
     read yet at this point and must not be: consumption happens before parsing precisely so an
     unbounded body cannot be parsed by an over-quota caller (the comment above MAX_BODY_BYTES).
     It is a client-supplied string and is treated as one — see the migration's header for the
     three things that make it safe to accept. */
  let turnId = String(req.headers.get("x-intmap-turn") || "").slice(0, MAX_TURN_KEY);
  /* ══ (atlas-delegation) A WORKER'S CALL names the turn that opened it (js/atlas-delegate.js). Read here, with the
     turn key, because which ledger row it is charged to is decided before the body is read. The policy is
     configuration (config.ts delegationPolicy): "off" is the kill switch and refuses every worker call — the
     developer's included, since a switch that skips one account is not a switch. */
  const parentTurn = String(req.headers.get("x-intmap-parent-turn") || "").slice(0, MAX_TURN_KEY);
  const delegation = delegationPolicy((k: string) => Deno.env.get(k) || "");
  /* the turn family a cost is reckoned against: the reader's turn, whichever key this call carries */
  const rootTurn = parentTurn || turnId;
  /* ══ (atlas-delegation) THE JOURNAL — every worker call and every Atlas root turn leaves one row, whichever way it ended ══
     public.ai_delegation_journal (migration 20261119120000): the scratch ledger forgets a refused or failed worker within a
     day, and the delegation comparison needs exactly those. Best-effort and off the answer's path (_shared/ai-ledger.js
     recordJournal): a journal that cannot be written never fails the request it describes — the posture of spend
     'unavailable' below. A worker call is a worker call by its HEADER, so even a malformed one is journalled as one; a
     Atlas submission's root key also identifies its family before parsing, so pre-provider refusals can report zero.
     Old clients still identify their family by task after parsing. `workerKey` is the child's own key, kept before "shared" mode gives the call the
     parent's. */
  const reqStart = Date.now();
  const requestKey = String(req.headers.get("x-intmap-request") || "").slice(0, MAX_TURN_KEY);
  const workerKey = parentTurn ? turnId : "";
  const sentCallId = req.headers.get("x-intmap-call") || "";
  const callId = /^[a-z0-9-]{1,80}$/i.test(sentCallId) ? sentCallId : "";
  const atlasRoot = /^atlas-[0-9a-f-]{36}$/i.test(rootTurn);
  const spendRequest = atlasRoot ? (/^atlas-[0-9a-f-]{36}$/i.test(requestKey) ? requestKey : rootTurn) : null;
  let journalTask = parentTurn ? "atlas_delegate" : atlasRoot ? "atlas_unparsed" : "";
  const journal = (outcome: string, code: string, http: number, o: { model?: string; latencyMs?: number; total?: unknown; costMicros?: number; costComplete?: boolean; web?: boolean; webSearches?: number } = {}) =>
    (atlasRoot || parentTurn || ["atlas_turn", "atlas_effort", "atlas_verify", "web_search"].includes(journalTask))
      ? recordJournal(db, { user: user.id, root: rootTurn, requestKey, child: workerKey, callId, task: journalTask, outcome, code, http, model: o.model || "", latencyMs: o.latencyMs ?? Date.now() - reqStart, total: o.total, costMicros: o.costMicros, costComplete: o.costComplete, web: o.web, webSearches: o.webSearches })
      : Promise.resolve(false);
  /* a refusal / failure answered before the provider is asked: the same JSON the caller always got, and its row */
  const bail = async (body: Record<string, unknown>, status: number) => {
    await journal(status >= 500 ? "failed" : "refused", String(body.error || ""), status, { costMicros: 0, costComplete: true });
    return json(atlasRoot ? { ...body, meta: { costUsd: 0, costComplete: true } } : body, status);
  };
  if (parentTurn) {
    if (delegation.mode === "off") return await bail({ error: "delegation_off", message: "Delegation to worker models is switched off on this server.", delegation }, 409);
    if (!turnId || turnId === parentTurn) return await bail({ error: "delegation_key", message: "A worker call needs its own turn key." }, 400);
  }
  /* "shared": the worker's calls ARE the parent's — they carry the parent's key from here on, so consume_ai_turn
     counts them as the parent's continuations and the parent's settle/refund closes them. */
  if (parentTurn && delegation.mode === "shared") turnId = parentTurn;
  const childTurn = !!parentTurn && delegation.mode === "independent";
  /* (#R491) ...and the LANE, read here for the same reason: the body is not available yet. */
  const lane = String(req.headers.get("x-intmap-lane") || "").toLowerCase().slice(0, 16);
  const isGloss = lane === GLOSS_LANE;
  const glossLimit = GLOSS_PLAN_LIMITS[plan] ?? GLOSS_PLAN_LIMITS.free;
  /* (atlas-stream-replay) …and a RETRY's replay key, read here for the same reason, and acted on
     BEFORE the allowance: a retry whose answer is already held receives it without consume_ai_turn,
     so it is neither a charge nor a call of the turn. A first request still running is waited
     for (awaitAnswer reads the row; it never runs the request). Anything else — an observed failure,
     a run whose isolate stopped beating, nothing registered — falls through to the ordinary path
     below, which claims the key and runs (claim_ai_answer counts the attempt). */
  const replayHdr = String(req.headers.get("x-intmap-replay") || "").slice(0, MAX_TURN_KEY);
  const replayConfiguration = parentTurn ? [delegation.mode, isDev ? "developer" : "reader",
    ...["AI_PROVIDER", "AI_MODEL", "ATLAS_DELEGATION_MODEL"].map(name => Deno.env.get(name) || "")] : [];
  const readPayload = async (): Promise<AskPayload> => {
    const raw = await readCapped(req, MAX_BODY_BYTES);
    try {
      const parsed = raw ? JSON.parse(new TextDecoder("utf-8").decode(raw)) : {};
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_) { return {}; }
  };
  let earlyPayload: AskPayload | undefined;
  let boundReplay = "";
  let decisionReplay = "";
  if (replayHdr && REPLAY_KEY_OK.test(replayHdr) && !isDecisionStorageKey(replayHdr) && turnId && !isGloss) {
    // A decision receipt can only be looked up with the authenticated caller's full capped input.
    try { earlyPayload = await readPayload(); } catch (error) {
      if (error instanceof RelayError && error.code === "upstream_too_large") {
        return await bail({ error: "too_large", message: "Request body is too large." }, 413);
      }
      earlyPayload = {};
    }
    const incomingTask = String(earlyPayload.task || "").toLowerCase();
    if (earlyPayload.op !== "models" && TASKS.get(incomingTask)?.decision?.replay) {
      decisionReplay = await bindDecisionReplayKey(replayHdr, earlyPayload,
        [LIQUID_DECISION_MODEL, workerKey, rootTurn, requestKey, delegation.mode, lane]);
    } else {
      if (parentTurn && incomingTask === "atlas_delegate") {
        const key = replayKeyFor({ protocol2Turn: false, delegate: true, turnId, bodyKey: earlyPayload.replayKey,
          headerKey: replayHdr, keyOk: REPLAY_KEY_OK, maxLen: MAX_TURN_KEY });
        boundReplay = await bindWorkerReplayKey(key, parentTurn, workerKey, earlyPayload, replayConfiguration);
      }
      const lookup = parentTurn ? boundReplay : replayHdr;
      const held = lookup ? await awaitAnswer(db, user.id, turnId, lookup) : null;
      if (held && held.state === "done" && held.body) {
        const a = replayed(held.status, held.body, held.attempts);
        return json(a.body, a.status);
      }
    }
  }

  async function run(): Promise<Response> {
  // 3) Consume one use for TODAY, once per TURN (the developer is exempt — no consumption).
  let used = 0;
  let charged = false;
  /* (security-review-nov) the attempt holds its turn (consume_ai_turn inflight + 1) until it closes, and
     `turnGen` is the generation of the row it opened — every close names it. */
  let turnGen: string | null = null;
  let turnDay: string | null = null;   /* (atlas-jobs-reliability) the UTC day a turn-less charge was made on — its refund goes to that day */
  let turnOpen = false;
  let glossUsed = 0;
  if (isGloss) {
    /* (#R491) The gloss lane has no turns: one card is one call, and it pays from its own day. */
    if (!isDev) try {
      const { data: dec, error } = await db.rpc("consume_ai_gloss", { p_user: user.id, p_limit: glossLimit });
      if (error) throw error;
      const row = Array.isArray(dec) ? dec[0] : dec;
      glossUsed = row?.used ?? 0;
      charged = !!row?.allowed;
      /* /!\ ITS OWN ERROR CODE. "limit" means the reader is out of QUESTIONS, and telling someone
         that when their questions are untouched would be false - they are out of lookups. */
      if (!row?.allowed) return json({ error: "gloss_limit", glossUsed, glossLimit }, 429);
    } catch (_e) {
      return json({ error: "quota_unavailable", message: "The usage counter is unavailable - please try again." }, 500);
    }
  } else if (!isDev) try {
    /* (ai-one-ledger) through the shared door (_shared/ai-ledger.js openTurn → consume_ai_turn), with
       THIS function's turn bounds — the one door every charge goes through.
       (atlas-delegation) …or, for an independent worker, the child door: its own allowance under the parent,
       never a charge (consume_ai_child_turn). Its refusals name themselves as 409s — a 429 is read by the
       page as the reader's quota, and none of these is about the reader's day. */
    const row = childTurn
      ? await openChildTurn(db, account, { parent: parentTurn, turn: turnId, maxChildren: delegation.maxChildren, maxCalls: delegation.childMaxCalls, ttlSeconds: TURN_TTL_S })
      : await openTurn(db, account, { turn: turnId, maxCalls: null, ttlSeconds: TURN_TTL_S });   /* (atlas-unbounded-turns) no call count — config.ts #R318 block */
    if (childTurn && !row.allowed) {
      return await bail({ error: row.reason || "delegation_refused", calls: row.calls, children: row.children, delegation }, 409);
    }
    used = row.used;
    charged = row.charged;
    turnGen = row.gen;
    turnDay = (row as { chargedOn?: string }).chargedOn || null;
    turnOpen = row.allowed && !!turnId;
    if (!row.allowed) {
      /* Two different 429s, and the client must be able to tell them apart: one means "come back
         tomorrow", the other means "this one request has asked enough times". */
      if (row.reason === "turn_calls") return await bail({ error: "turn_calls", used, limit, calls: row.calls }, 429);
      return await bail({ error: "limit", used, limit }, 429);
    }
  } catch (e) {
    /* ⚠ NOT the database error. `String(e.message)` from a PostgREST/RPC failure names the schema,
       the function signature and sometimes the row that tripped a constraint — openTurn throws a
       LedgerUnavailable that carries none of it. */
    if (!(e instanceof LedgerUnavailable)) try { console.error("ai-proxy ledger", String((e as Error)?.name || "")); } catch (_) { /* ignore */ }
    return await bail({ error: "quota_unavailable", message: "The usage counter is unavailable — please try again." }, 500);
  }
  /* ⚠ (#R318) A REFUND RELEASES THE CHARGE **AND** THE TURN. Refunding the use while leaving the
     turn row behind would make the user's retry look like a free continuation of a turn nobody
     paid for — the failure would end up costing less than nothing.
     ⚠ (#R801) …AND ONLY THE CALL THAT CHARGED MAY ASK FOR ONE. A continuation of a paid turn
     (`charged` false) has nothing to give back; asking anyway used to hand the FIRST call's charge
     back after its answer had been served — the audited «answer, then send a bad task under the
     same turn» sequence. The ledger refuses that on its own now (refund_ai_turn will not touch a
     turn that has settled), and this is the proxy not asking in the first place. The gloss lane has
     no turns: every gloss call charges, so every gloss failure refunds, as before. */
  /* (security-review-nov) EVERY ATTEMPT OF A TURN CLOSES, and the ledger decides what that gives back:
     the charge is returned only when the LAST attempt of the turn closes without an answer, so a first
     call that fails while a continuation of the same turn is still running no longer refunds a turn that
     then answers (the race #R801 recorded as open). A continuation's failure still never hands back the
     first call's charge after an answer exists (refund_ai_turn → 'answered'). A turn-less call (no key)
     asks only when it charged, once. The status is recorded by code, never the database message. */
  const refund = async () => {
    if (isDev) return;
    if (isGloss) {
      if (!charged) return;
      try { await db.rpc("refund_ai_gloss", { p_user: user.id }); charged = false; } catch (_) { /* best-effort */ }
      return;
    }
    if (turnId ? !turnOpen : !charged) return;
    turnOpen = false;
    const status = await refundTurn(db, account, turnId, turnGen, turnDay);
    if (status === "error") try { console.error("ai-proxy ledger refund_failed"); } catch (_) { /* ignore */ }
    if (status === "refunded") {
      if (charged) used = Math.max(0, used - 1);
      charged = false;
    }
  };
  /* (#R801) THE OTHER HALF: the moment an answer exists, the turn is marked as having one, so no
     later failure under this turn key — from this call or another — can refund it. A settle that fails
     is recorded (the answer is still served: the reader is not made to lose it for the ledger's sake). */
  const settle = async () => {
    if (isDev || isGloss || !turnId) return;
    const status = await settleTurn(db, account, turnId, turnGen);
    turnOpen = false;
    if (status !== "settled") try { console.error("ai-proxy ledger settle_" + status); } catch (_) { /* ignore */ }
  };
  /* (ai-one-ledger) WHAT THIS REQUEST COST. Every provider answer read below is added to `meter`; the
     total is written to the same ledger once the request is over, answered or failed — a failure the
     provider billed was still a cost (a refund returns the reader's use, not the provider's tokens).
     The gloss lane is recorded too, as account-day totals (it has no turn row). */
  /* (ai-quota-fairness) …and which part of the project ceiling it is drawn from: a newcomer's share,
     or the whole. Decided from the account's age as the auth server reports it (see NEWCOMER_SHARE). */
  let fellBackTo = "";
  let retries = 0;   /* (atlas-mainloop-reliability) retries after an observed transient failure (provider-call.ts transientRetry) */
  let attempts = 0;   /* (atlas-turn-observability) provider requests this ONE request made — providerCall calls attempt() before each */
  const usage = usageMeter();
  let meteredCost = 0, estimatedUnknownCost = 0, priced = true;
  const meter: Meter & ReturnType<typeof usageMeter> = Object.assign({}, usage, {
    add(providerKind: string, body: unknown) {
      const u = usage.add(providerKind, body);
      if (u) {
        const reported = body as { model?: string; modelVersion?: string };
        const requested = fellBackTo || model;
        const served = typeof reported?.model === 'string' ? reported.model
          : typeof reported?.modelVersion === 'string' ? reported.modelVersion : requested;
        const charge = costMicros(served, u, providerKind);
        if (priceOf(served).known) meteredCost += charge;
        else { priced = false; estimatedUnknownCost += charge; }
      }
      return u;
    },
    startedAt: Date.now(),   /* the clock every provider request of this reader request shares — providerBudgetMs (_shared/ai-provider.js) */
    attempt() { attempts += 1; },
    retry() { retries += 1; },
    fallback(to: string) { fellBackTo = to; },
    ceiling: cohortOf(user.created_at, Date.now()) === NEWCOMER ? NEWCOMER_CEILING : CEILING,
  });
  /* (atlas-delegation) …and the money: the reservation this request holds against its turn family (made below,
     once the model is known) is replaced by what the meter read. Once — record() runs on both paths. */
  let spendHold: { micros: number; key: string } | null = null;
  let usageRecorded = false;
  const record = async () => {
    if (usageRecorded) return;
    usageRecorded = true;
    await recordUsage(db, user.id, isGloss ? "" : turnId, meter.total());
    if (spendHold) {
      const h = spendHold; spendHold = null;
      const observed = meteredCost + estimatedUnknownCost, measured = usage.total();
      const allowance = spendRequest && (measured.unmetered > 0 || measured.calls < attempts) ? Math.max(observed, h.micros) : observed;
      const st = await settleSpend(db, account, h.key, h.micros, allowance, spendRequest);
      if (st !== "settled") try { console.error("ai-proxy spend settle_" + st); } catch (_) { /* ignore */ }
    }
  };

  // Parse the request body.
  // (#R113) `task` + `webMode` let the proxy configure output budget, JSON mode and
  // web policy per feature — instead of one MAX_TOKENS / one boolean for everything.
  let payload = earlyPayload || {};
  /* ⚠ REFUSED BEFORE IT IS READ, when the caller declares a size — and CUT OFF WHILE IT IS READ when
     the caller does not. (#R801) This used to be `req.arrayBuffer()` followed by a length check,
     which is a check on what had already been buffered; readCapped cancels the stream at the ceiling. */
  if (!earlyPayload) {
    try {
      payload = await readPayload();
    } catch (e) {
      if (e instanceof RelayError && e.code === "upstream_too_large") {
        await refund();
        return await bail({ error: "too_large", message: "Request body is too large." }, 413);
      }
    }
  }

  /* == (#R722) THE DEVELOPER CHOOSES THE MODEL. NOBODY ELSE DOES, AND NOT ON THE CLIENT'S WORD ===
     The right being granted belongs to an ACCOUNT, so it is decided from the account - isDev, the
     immutable auth.users.id carried in the DEV_USER_IDS secret - and not from anything the browser
     says about itself. js/ai-core.js has an aiDev() that any reader can set in localStorage; it
     decides what the panel DRAWS and must never decide what the server RUNS (the same sentence is
     already written at js/auth-ui.js:445).
     A non-developer's model / provider is dropped in silence: it buys nothing, so there is nothing
     to report, and answering "you are not the developer" tells a prober what to look for. */
  const devPick = (() => {
    if (!isDev) return null;
    /* (atlas-quality-lab) the independent grader is never steered — see graderProvider below */
    if (TASKS.get(String(payload.task || "").toLowerCase())?.grader) return null;
    const pv = String(payload.provider || "").toLowerCase().trim();
    const md = String(payload.model || "").trim();
    const provider = PROVIDERS.includes(pv) ? pv : "";
    const model = MODEL_ID_OK.test(md) ? md : "";
    if (!provider && !model) return null;
    return { provider, model };
  })();

  /* The catalogue the panel offers. A POST like every other call (one code path for auth), developer
     only, and it costs no quota because the developer consumes none. */
  if (String(payload.op || "") === "models") {
    if (!isDev) return json({ error: "not_found" }, 404);
    const envProv = (Deno.env.get("AI_PROVIDER") || "anthropic").toLowerCase();
    return json({
      providers: await listModels(),
      /* What answers when the developer has chosen nothing - i.e. what every other reader gets, and
         what the unattended cron jobs get, since those carry no account and so no choice. */
      serverDefault: { provider: envProv, model: Deno.env.get("AI_MODEL") || PROVIDER_DEFAULT_MODEL[envProv] || "" },
      fallback: FALLBACK_CHAIN,
    });
  }

  const task = String(payload.task || "free_text").toLowerCase();
  if (!TASKS.has(task)) {
    await refund();
    return json({ error: "bad_task", message: "Unknown task." }, 400);
  }
  const spec = TASKS.get(task)!;   /* (atlas-core-split) everything this task decides — tasks/<task>.ts */
  if (!parentTurn) journalTask = task;   /* (atlas-delegation) a root turn is journalled by its task; a worker call by its header (above) */
  /* (atlas-delegation) A worker's call and the worker task are one thing, in both directions: the parent header
     buys free calls under a reader's turn, so it carries ONLY the worker task (tasks/atlas_delegate.ts) — never an
     atlas_turn or a brief bought out of a child allowance — and the worker task is only ever a worker's call. */
  if (!!parentTurn !== !!spec.delegate) {
    await refund();
    return await bail({ error: "bad_task", message: parentTurn ? "A worker call carries only the delegated task." : "The delegated task is only run under a parent turn." }, 400);
  }
  /* == (#R491) THE LANE WAS A CLAIM ABOUT A BODY NOBODY HAD READ. HERE IS THE BODY. ============
     Both directions are wrong and both are refused: "lane: gloss" carrying an expensive task would
     buy `atlas_turn` out of the cheap counter, and `task: "gloss"` with no lane would charge a
     lookup against the reader's questions - the one thing this whole lane exists to prevent. */
  if (isGloss !== (spec.lane === GLOSS_LANE)) {
    await refund();
    return await bail({ error: "bad_lane", message: "The declared lane does not match the task." }, 400);
  }
  // (#R156) input_image detail — "high" is the small-text/maths OCR lever for vision_read; clamp to a safe set.
  const imageDetail = (payload.imageDetail === "high" || payload.imageDetail === "low") ? payload.imageDetail : "auto";
  const webMode = String(payload.webMode || (payload.web === true ? "auto" : "off")).toLowerCase();
  // (#R117) client complexity hint: a long / multi-clause / previously-failed request may ask the
  // PLANNER (and analysis) to think at "high". Bounded: only these two tasks, only one step up —
  // it cannot raise budgets elsewhere or be abused by other tasks.
  const effortHint = String(payload.effortHint || "").toLowerCase();
  const web = webMode === "auto" || webMode === "required";
  const requestedCount = typeof payload.requestedCount === "number" ? payload.requestedCount : undefined;
  let prompt = String(payload.prompt || "").slice(0, isGloss ? MAX_GLOSS_PROMPT : MAX_PROMPT);   /* (#R491) the cheap lane gets a cheap ceiling - a gloss is a phrase and the paragraph around it */
  const system = String(payload.system || "").slice(0, MAX_SYSTEM);   // (#R285) its own bound — see MAX_SYSTEM
  /* ⚠ (atlas-native-tools) …AND WHAT THOSE TWO SLICES CUT IS RETURNED, not only done. The prompt's cut is the one
     that took this turn's results off the end of every Atlas step; it still exists for a one-string
     caller, and the caller is now told how much of what it sent was read. */
  const promptSent = String(payload.prompt || "").length, systemSent = String(payload.system || "").length;
  const legacyTrim = (promptSent > prompt.length || systemSent > system.length)
    ? { ...(promptSent > prompt.length ? { promptChars: promptSent, promptKept: prompt.length } : {}), ...(systemSent > system.length ? { systemChars: systemSent, systemKept: system.length } : {}) }
    : null;
  /* (atlas-native-tools) protocol 2: the turn as items and functions — the Atlas turn only */
  const turnParsed = spec.protocol2 ? normalizeTurn(payload as Record<string, unknown>) : null;
  if (turnParsed && "error" in turnParsed) {
    await refund();
    return turnParsed.error === "too_large"
      ? await bail({ error: "too_large", message: "The turn is larger than the server accepts, even without the earlier conversation.", meta: { protocol: 2 } }, 413)
      : await bail({ error: "empty_turn", meta: { protocol: 2 } }, 400);   /* NOT "empty": that is the one-string request's code, and this is a protocol-2 request with nothing in it */
  }
  const turnReq: TurnReq | null = turnParsed;
  /* ⚠ THE PER-IMAGE CEILING IS IN parseDataUrl; THIS IS THE ONE FOR ALL OF THEM TOGETHER. Four
     images each just under the single-image limit is four times the single-image limit, and the
     provider request carries every one of them. */
  const imgs: ImgPart[] = [];
  const acceptedImages: { position: number; name: string }[] = [];
  const offeredImages = Array.isArray(payload.images) ? payload.images : [];
  const namedImages = offeredImages.some((d) => d && typeof d === "object" && typeof d.name === "string");
  {
    let total = 0;
    for (const d of offeredImages) {
      if (imgs.length >= MAX_IMAGES) break;
      const dataUrl = typeof d === "string" ? d : d?.dataUrl;
      const part = typeof dataUrl === "string" ? parseDataUrl(dataUrl) : null;
      if (!part) continue;
      const n = b64Bytes(part.b64);
      if (total + n > MAX_IMAGES_BYTES) {
        if (namedImages) continue;   // a later, smaller image can still fit
        break;
      }
      total += n;
      imgs.push(part);
      if (namedImages) acceptedImages.push({ position: imgs.length, name: typeof d === "object" && typeof d.name === "string" ? d.name.slice(0, 200) : "" });
    }
  }
  /* ⚠ (#R540) THESE DO NOT SHARE THE PROMPT'S CEILING. That sharing is the whole bug: the client
     used to paste file text into `prompt`, which is sliced to 24 kB. Each channel here counts its
     own items, bounds each item and stops on its own running total (the image loop's argument,
     applied to text and to documents). */
  const files: FilePart[] = [];
  const acceptedWindows: { name: string; offset: number; end: number; next: number | null; total: number; more: boolean }[] = [];
  {
    let total = 0;
    for (const f of (Array.isArray(payload.files) ? payload.files : [])) {
      if (files.length >= MAX_FILES) break;
      if (!f || typeof f !== "object") continue;
      const raw = String(f.text || "");
      const w = f.window;
      const windowed = w && [w.offset, w.length, w.total, w.prefix].every((n) => Number.isSafeInteger(n) && n >= 0)
        && w.length <= w.total - w.offset && w.length <= raw.length - w.prefix;
      const name = String(f.name || "file").slice(0, 200);
      const remaining = MAX_FILES_TEXT - total;
      const text = raw.slice(0, windowed ? Math.min(MAX_FILE_TEXT, remaining) : MAX_FILE_TEXT);
      if (!text) continue;                                   // an empty extraction is not an attachment
      if (total + text.length > MAX_FILES_TEXT) break;
      total += text.length;
      /* the client says whether IT cut the file; a cut made HERE is added to that claim rather than
         replacing it, because the model must be told about either one. */
      const file = { name, text, truncated: f.truncated === true || raw.length > text.length };
      if (windowed) {
        const end = w.offset + Math.max(0, Math.min(w.length, text.length - w.prefix));
        const more = end < w.total;
        file.truncated ||= more;
        acceptedWindows.push({ name, offset: w.offset, end, next: more ? end : null, total: w.total, more });
      }
      files.push(file);
    }
  }
  const docs: DocPart[] = [];
  {
    let total = 0;
    for (const d of (Array.isArray(payload.docs) ? payload.docs : [])) {
      if (docs.length >= MAX_DOCS) break;
      if (!d || typeof d !== "object") continue;
      const mime = String(d.mime || "").toLowerCase();
      const b64 = String(d.b64 || "");
      /* the three questions parseDataUrl asks of an image, asked of a document: is it a format the
         providers read, is the payload actually base64, and is it a size somebody could have made. */
      if (!DOC_MIME.has(mime)) continue;
      if (b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) continue;
      const n = b64Bytes(b64);
      if (n > MAX_DOC_BYTES) continue;
      if (total + n > MAX_DOCS_BYTES) break;
      total += n;
      docs.push({ name: String(d.name || "document").slice(0, 200), mime, b64 });
    }
  }
  /* ⚠ (#R540) A REQUEST CAN NOW BE ALL ATTACHMENT. "Read this PDF" with the question in the file,
     or a dropped file with no typed text, is a real request — not an empty one. */
  if (!prompt && !imgs.length && !files.length && !docs.length && !turnReq) {
    await refund();
    return await bail({ error: "empty" }, 400);
  }
  /* (#R491) ...and what the cheap lane may NOT ask for. An image read or a hosted web search costs
     what `vision_read` and `brief` cost, and neither is a dictionary lookup.
     (#R540) Nor is reading a PDF or a spreadsheet: the attachment channels are the same kind of
     expensive input the images are, so the gloss lane takes text only. */
  if (isGloss && (imgs.length || docs.length || files.length || web)) {
    await refund();
    return await bail({ error: "bad_lane", message: "The gloss lane takes text only." }, 400);
  }
  const attachmentReceipt = !isGloss && (namedImages || acceptedWindows.length) ? {
    ...(namedImages ? { images: acceptedImages, omittedImages: offeredImages.length - imgs.length } : {}),
    ...(acceptedWindows.length ? { textWindows: acceptedWindows } : {}),
  } : undefined;
  if (attachmentReceipt) {
    const content = "[ATTACHMENT RECEIPT — server-accepted items for this call. Image positions are one-based. Text windows use UTF-16 offsets with exclusive end. Use these ranges for reading progress.]\n" + JSON.stringify(attachmentReceipt);
    if (turnReq) turnReq.items.push({ type: "message", role: "user", content });
    else prompt += "\n\n" + content;
  }

  // 4) Provider call with the server-held key. (Provider read BEFORE wantJson — see below.)
  /* ══ (atlas-quality-lab) THE GRADER IS NEVER THE ANSWERER ══════════════════════════════════════
     `atlas_grade` scores an Atlas reply against a verified answer (scripts/atlas-eval/grade.mjs). A model
     grading its own provider's answer shares its blind spots, so the provider here is chosen by the
     SERVER — the first one that is not AI_PROVIDER and whose key is set (graderProviderFor) — and a
     developer's pick does not apply to it: the pick exists to test a model, and pointing the grader at
     the answering model would make every grade it returns meaningless. With no second provider keyed,
     the task refuses (and refunds) rather than grading with the answerer. */
  const graderProvider = spec.grader
    ? graderProviderFor(Deno.env.get("AI_PROVIDER") || "anthropic", (pv: string) => !!Deno.env.get(pv === "openai" ? "OPENAI_API_KEY" : pv === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY"))
    : null;
  if (spec.grader && !graderProvider) {
    await refund();
    return await bail({ error: "no_independent_grader", message: "No provider other than the one answering Atlas is configured, so no independent grade can be given." }, 503);
  }
  const liquidKey = spec.decision ? Deno.env.get("LIQUID_API_KEY") : undefined;
  const liquid = spec.decision && (spec.decision.required || (liquidKey && !devPick && Deno.env.get("ATLAS_LIQUID_EFFORT") !== "off"));
  const decision = liquid && !web && !imgs.length && !files.length && !docs.length
    ? spec.decision?.prepare(prompt, payload.decisionMode) : null;
  if ((liquid && !decision) || (spec.decision?.required && !liquidKey)) {
    await refund();
    return !liquidKey
      ? await bail({ error: "provider_auth", message: "Liquid decisions are unavailable.", retryable: false }, 503)
      : await bail({ error: "bad_request", message: "Invalid input for a decision task.", retryable: false }, 400);
  }
  const provider = (graderProvider || (decision && "liquid") || devPick?.provider || Deno.env.get("AI_PROVIDER") || "anthropic").toLowerCase();
  /* (atlas-mainloop-reliability) the documents an earlier call of this turn already put at the provider — named, not re-sent */
  if (provider === "openai" && turnReq) for (const d of await acceptDocRefs(user.id, (payload as { docRefs?: unknown }).docRefs)) if (docs.length < MAX_DOCS) docs.push(d);
  // (#R115) On OpenAI, atlas_plan ALSO runs in JSON mode: the R113c exclusion was a GEMINI-latency
  // workaround (forced responseMimeType slowed the big planner prompt into 45s timeouts). OpenAI's
  // json_object format has no such issue and guarantees parseable plans — a large share of the
  // "Sorry, I could not interpret that" failures were the planner's JSON arriving malformed.
  const wantJson = spec.json || spec.jsonOn.includes(provider);   /* (#R406) atlas_turn is a JSON task (tasks/atlas_turn.ts), so its envelope is enforced on EVERY provider — the atlas_plan clause above it was openai-only (tasks/atlas_plan.ts jsonOn), which left Gemini and Anthropic parsing the plan out of prose */
  // Server owns the map_report schema; other JSON tasks may pass their own (validated shallowly).
  /* (atlas-core-split) map_report / analysis_structured / gloss / atlas_grade own theirs — each task's file */
  const responseSchema = spec.schema !== undefined ? spec.schema
    : (wantJson && payload.schema && typeof payload.schema === "object" && schemaOk(payload.schema) ? payload.schema : undefined);
  const searchEnabled = (Deno.env.get("GEMINI_SEARCH_ENABLED") || "").toLowerCase() === "true";
  /* (atlas-native-tools) WHICH MODEL ANSWERS, AS THE CODE DECIDES IT — this comment used to say «GPT-5.6 Sol
     (AI_MODEL secret = gpt-5.6-sol), Terra the FALLBACK_MODEL», which stopped being true at #R736:
     ① a developer's pick (devPick, below) → ② the AI_MODEL secret, when it is an id for the provider
     that is answering → ③ PROVIDER_DEFAULT_MODEL (OPENAI_DEFAULT_MODEL = gpt-6.2-sol). A 403/404
     model_not_found then walks FALLBACK_CHAIN (terra → luna) unless the developer chose the model.
     ⚠ The SECRET wins over the constant, so the constant names the model only while the secret is
     unset or agrees; meta.model / meta.modelServed report what was asked and what answered.
     /!\ (#R722) AI_MODEL IS AN ID FOR **ITS OWN** PROVIDER. It holds an OpenAI id, so a developer who
     switches the provider to gemini or anthropic must not inherit it - that would send
     "gpt-5.6-terra" to Google. A pick that names only the provider therefore falls to THAT
     provider's default, and only a pick that names a model overrides one. */
  const envProvider = (Deno.env.get("AI_PROVIDER") || "anthropic").toLowerCase();
  const envModel = provider === envProvider ? (Deno.env.get("AI_MODEL") || "") : "";
  /* (atlas-quality-lab) for the grader: devPick is null and envModel is "" (the grader is never
     AI_PROVIDER), so this is the grader provider's default model */
  /* (atlas-delegation) A WORKER'S MODEL TIER: ATLAS_DELEGATION_MODEL (config.ts delegationModel), when set to a priced model,
     answers every worker call instead of the model the parent's selection resolves to — including a developer's pick,
     which the tier replaces on a worker (the pick tests the parent's model; the tier is what is being measured on the
     workers). One that is set but unusable is logged and ignored, never run unpriced. Unset: nothing changes. */
  const tierCfg = parentTurn ? delegationModel((k: string) => Deno.env.get(k) || "") : { model: "", ignored: "" };
  /* (model-options) …unless Atlas named one of the OFFERED models for THIS piece of work (header x-intmap-model, set by the page from the
     task's own `model`): the piece's choice wins over the configured tier, because the model that wrote the task knows what the task needs. */
  const modelOptions = delegationModelOptions((k: string) => Deno.env.get(k) || "", provider);
  const hint = parentTurn ? delegationModelHint(req.headers.get("x-intmap-model") || "", modelOptions) : { model: "", ignored: "" };
  const tier = hint.model ? { model: hint.model, ignored: "" } : tierCfg;
  if (hint.ignored) try { console.error("ai-proxy model_hint_ignored", hint.ignored); } catch (_) { /* ignore */ }
  if (tier.ignored) try { console.error("ai-proxy delegation_model_ignored", tier.ignored); } catch (_) { /* ignore */ }
  const model = decision ? LIQUID_DECISION_MODEL : tier.model || devPick?.model || envModel || PROVIDER_DEFAULT_MODEL[provider] || OPENAI_DEFAULT_MODEL;
  /* /!\ A CHOSEN MODEL DOES NOT FALL BACK. The fallback exists so that a model the PROJECT lost
     access to cannot blanket-kill Atlas for every reader - an unattended substitution is the right
     answer when nobody asked for this model in particular. When the developer asked for this model
     in particular, substituting another one silently answers a different question than the one being
     tested, and the panel would then report a model that never ran. The 403 is the answer. */
  const noFallbackForPick = !tier.model && !!devPick?.model;
  /* ══ (atlas-unbounded-turns) THE OUTPUT BUDGET — the task's, or the larger one Atlas chose for this request ══════
     A task whose file says `outputHint` (atlas_turn, atlas_delegate) takes payload.maxOutputHint: a positive integer
     raises the budget up to the asked model's DOCUMENTED ceiling (_shared/ai-provider.js outputCeilingOf); a model
     with no documented ceiling is not raised past HARD_MAX_OUTPUT. Every other task keeps maxOutputFor's budget,
     HARD_MAX_OUTPUT included. Decided here, after the model is known; the spend reservation below scales with it. */
  const baseTokens = maxOutputFor(spec, requestedCount);
  let maxTokens = decision ? 0 : hintedMaxOutput(spec, baseTokens, payload.maxOutputHint, outputCeilingOf(model));
  /* set when the money fences could not hold the budget Atlas asked for and a smaller one was reserved instead (below) */
  let outputFitted: { asked: number; used: number } | null = null;
  /* (atlas-native-tools) THE PROMPT-CACHE KEY: the same instructions and the same functions produce the same key,
     whoever is asking — it is derived from the prefix OpenAI caches, and names no account (nothing
     about the reader leaves in it; the privacy notice is unchanged). Requests that share a prefix are
     routed together, which is what makes the cache hit. */
  const cacheKey = turnReq ? "atlas_turn:" + await sha256Hex(cacheBasis(system, turnReq.tools)) : "";   /* (atlas-turn-engine) the fixed functions only — see cacheBasis */

  /* ══ (atlas-delegation) RESERVE BEFORE, SETTLE AFTER — the turn family's spend (config.ts TURN_COST_CAP_USD) ══
     The estimate is deliberately high so a family cannot pass its cap between a reservation and its settlement:
     every character sent counted as a token at the uncached price (a token is ~4 characters of English and fewer
     of Japanese, so this over-counts), each image as 1,600 tokens (the largest tile count the providers bill a
     `detail:auto` image at), and output as twice the visible allowance (the reasoning tokens the provider adds on
     top are billed as output). record() replaces it with what was billed. The gloss lane has no turn; the
     developer is exempt from the ledger, as from every other row of it.
     ⚠ A LEDGER THAT CANNOT BE CONSULTED DOES NOT STOP THE REQUEST HERE — unlike the turn door above. That door
     decides whether the reader may ask at all; this one bounds ONE request's spend, beside two fences that already
     fail closed on the same invoice (the project-day CEILING in the provider door, and the child call allowance).
     Failing closed here would have turned every Atlas question into a 500 wherever this ledger is absent — a
     function deployed before its migration, or briefly unreachable — for a fence whose job is the rare expensive
     turn. The miss is logged and said in meta.spend, and the request runs without a reservation. */
  let spendState = "";
  let requestCostCapMicros: number | undefined;
  let decisionBudget: DecisionBudget | undefined;
  if (!isDev && !isGloss && rootTurn) {
    const chars = prompt.length + system.length + files.reduce((n, f) => n + f.text.length, 0)
      + (turnReq ? JSON.stringify(turnReq.items).length + JSON.stringify(turnReq.tools).length : 0);
    const estimatedInput = chars + imgs.length * 1600;
    const pr = priceOf(model, estimatedInput);
    const mayWriteCache = provider === "anthropic" || (provider === "openai" && usesOpenAICacheWrites(model));
    const inputMicros = estimatedInput * pr.input * (mayWriteCache ? 1.25 : 1)
      + (web && (provider === "openai" || provider === "anthropic") ? HOSTED_SEARCH_MICROS : 0);
    const jobEstimates = decision?.jobs.map(decisionJobMicros);
    let estimate = jobEstimates?.reduce((sum, amount) => sum + amount, 0)
      ?? Math.ceil(inputMicros + 2 * maxTokens * pr.output);
    const capMicros = turnCostCapMicros((k: string) => Deno.env.get(k) || "");
    requestCostCapMicros = capMicros;
    /* (atlas-unbounded-turns) …and the account's day, in the same reservation (config.ts dayCostCapMicros) */
    const dayCapMicros = dayCostCapMicros((k: string) => Deno.env.get(k) || "", plan);
    let held: { allowed: boolean; reserved: number; spent: number; scope: string; dayReserved: number; daySpent: number } | null = null;
    const hold = spendRequest ? 'atlas-hold-' + crypto.randomUUID() : rootTurn;
    const reserve = async (micros: number) => {
      const reservation = await reserveSpend(db, account, { root: rootTurn, request: spendRequest, hold,
        provisional: task === "atlas_effort" && !parentTurn, micros, capMicros, dayCapMicros, ttlSeconds: TURN_TTL_S });
      return { ...reservation, scope: reservation.scope ?? "", dayReserved: reservation.dayReserved ?? 0, daySpent: reservation.daySpent ?? 0 };
    };
    try { held = await reserve(estimate); }
    catch (_) { held = null; spendState = "unavailable"; try { console.error("ai-proxy spend reserve_unavailable"); } catch (_e) { /* ignore */ } }
    if (!held && spendRequest) {
      // The provider was not called. Release any hold committed before the RPC response was lost.
      await settleSpend(db, account, hold, estimate, 0, spendRequest);
      await refund();
      return await bail({ error: "spend_unavailable", message: "Atlas could not check the remaining request budget.", retryable: true }, 503);
    }
    /* ══ (atlas-unbounded-turns) A BUDGET ATLAS RAISED THAT THE FENCES CANNOT HOLD IS FITTED, NOT REFUSED ══════════════
       The reservation counts the WHOLE output allowance twice, so a large maxOutputHint can be refused by the family's
       cap or the account's day although what the request would actually spend fits — and the turn would stop on a
       budget it never used. When the refused budget is one the hint raised (never the task's own), the largest budget
       the remaining room affords is computed from the refusal's own figures (the tighter of the family's and the day's
       room; the input estimate unchanged) and reserved ONCE more — an observed refusal followed by a different request
       (.agents/rules/one-pass-or-a-reason.md §5). Never below the task's budget: if even that does not fit, the 409
       below is answered exactly as before. A refusal of the second reservation (another request took the room in
       between) is answered the same way. meta.maxOutputFitted says what was asked and what ran. */
    if (held && !held.allowed && spec.outputHint && maxTokens > baseTokens) {
      const room = Math.min(capMicros - held.reserved - held.spent, dayCapMicros - held.dayReserved - held.daySpent);
      const fit = fitOutputToRoom({ asked: maxTokens, floor: baseTokens, inputMicros, outputPrice: pr.output, roomMicros: room });
      if (fit !== null) {
        const fitEstimate = Math.ceil(inputMicros + 2 * fit * pr.output);
        let again: typeof held | null = null;
        try { again = await reserve(fitEstimate); }
        catch (_) {
          again = null;
          if (spendRequest) await settleSpend(db, account, hold, fitEstimate, 0, spendRequest);
          try { console.error("ai-proxy spend reserve_unavailable"); } catch (_e) { /* ignore */ }
        }
        if (again) {
          held = again; estimate = fitEstimate;
          if (again.allowed) { outputFitted = { asked: maxTokens, used: fit }; maxTokens = fit; }
        }
      }
    }
    // A refused batch can still deliver the rows that fit the two existing spend fences.
    if (held && !held.allowed && decision?.partial && jobEstimates) {
      const deniedBy = held.scope === "day" ? "day_cost" : held.scope === "request" ? "request_cost" : "turn_cost";
      const room = Math.min(capMicros - held.reserved - held.spent, dayCapMicros - held.dayReserved - held.daySpent);
      const fit = jobEstimates.reduce((sum, amount) => sum + amount <= room ? sum + amount : sum, 0);
      if (fit > 0 && fit < estimate) {
        try {
          held = await reserve(fit);
          estimate = fit;
          if (held.allowed) decisionBudget = { micros: fit, reason: deniedBy };
        } catch (_) {
          if (spendRequest) await settleSpend(db, account, hold, fit, 0, spendRequest);
        }
      }
    }
    if (held && !held.allowed && held.scope === "day") {
      await refund();
      return await bail({ error: "day_cost", message: "This account has reached the most it may spend with the AI provider today.",
        spend: { capUsd: dayCapMicros / 1e6, spentUsd: held.daySpent / 1e6, reservedUsd: held.dayReserved / 1e6, estimateUsd: estimate / 1e6, priceKnown: pr.known } }, 409);
    }
    if (held && !held.allowed) {
      await refund();
      return await bail({ error: held.scope === "request" ? "request_cost" : "turn_cost", message: "This request has reached the most it may spend with the AI provider.",
        spend: { capUsd: capMicros / 1e6, spentUsd: held.spent / 1e6, reservedUsd: held.reserved / 1e6, estimateUsd: estimate / 1e6, priceKnown: pr.known } }, 409);
    }
    if (held) {
      spendHold = { micros: estimate, key: hold };
      spendState = "reserved";
      if (decision) decisionBudget ??= { micros: estimate };
    }
  }
  /* the empty-answer retry's roof (#R115): HARD_MAX_OUTPUT for a budget inside it, the model's ceiling for one Atlas raised past it */
  const retryRoof = maxTokens > HARD_MAX_OUTPUT ? (outputCeilingOf(model) ?? HARD_MAX_OUTPUT) : HARD_MAX_OUTPUT;

  /* ══ (atlas-live-stream) THE ANSWER, AS A VALUE — sent as JSON, or as the last event of a stream ═══════
     Everything from the provider call to the refund was `try { … return json(…) } catch { … return json(…) }`.
     It is the same code returning { status, body } instead, so the plain request and the streamed one
     cannot answer differently: the stream's `done` event carries exactly this body under exactly this
     status. `sink` is null for every request that did not ask to stream. */
  const answer = async (sink: StreamSink | null): Promise<{ status: number; body: Record<string, unknown> }> => {
  const startedAt = Date.now();
  /* (atlas-turn-observability) how this request WENT, counted anonymously in usage_counts (_shared/ai-ledger.js healthRows). Observes only. */
  const observe = (outcome: string, extra: { incomplete?: string } = {}) =>
    recordHealth(db, { outcome, wallMs: Date.now() - startedAt, attempts, fallbackTo: fellBackTo, ...extra });
  try {
    let out: { text: string; finishReason: string; incompleteReason?: string | null; webAttached?: boolean; webUsed?: boolean; webCount?: number; webSources?: number | null; webFailure?: string; citations?: WebCitation[]; schemaAttached?: boolean; served?: string; decisionProgress?: { completed: number; total: number }; reasoningEffort?: string; inputTransformations?: Array<{ type: string; reason?: string; id?: string }>; output?: TurnItem[] };
    if (decision && liquidKey) {
      out = await callLiquidDecisions(decision, liquidKey, meter, decisionBudget);
    } else if (provider === "openai") {
      const key = Deno.env.get("OPENAI_API_KEY");
      if (!key) throw new ProviderError("provider_unavailable", "OPENAI_API_KEY not set", 502, false, {});
      // (#R114) webMode:"required" → force the hosted web search so a latest-info task really runs it.
      let effort = spec.reasoning || "low";   // (#R116) planner/analysis think at "medium"
      /* the reader's pick (js/atlas-effort.js) arrives as the hint; "high" is also what the client's own complexity guess sends */
      if (spec.effortHint && ["low", "medium", "high", "xhigh"].includes(effortHint)) effort = effortHint;   // (#R117/#R156/#R350) complexity hint — the tasks whose file says effortHint (vision reading small text + maths earns "high")
      /* (#R397) The same `responseSchema` callGemini has had since #R113, in OpenAI's dialect.
         null = this schema cannot be expressed strictly → the call behaves exactly as it did before. */
      const oaFormat = (wantJson && responseSchema) ? openAiSchemaFormat(responseSchema, task) : null;
      try {
        out = await transientRetry(() => callOpenAI(model, key, prompt, system, imgs, files, docs, web, maxTokens, wantJson, webMode === "required", effort, imageDetail, noFallbackForPick, oaFormat, turnReq, cacheKey, meter, sink || undefined), meter);
        const expanded = Math.max(maxTokens, Math.min(retryRoof, maxTokens + 1200));
        if (out.incompleteReason === "max_output_tokens" && !out.text && !out.output?.some((it) => it.type === "function_call") && expanded > maxTokens) {
          try {
            out = await transientRetry(() => callOpenAI(model, key, prompt, system, imgs, files, docs, web, expanded, wantJson, webMode === "required", effort, imageDetail, noFallbackForPick, oaFormat, turnReq, cacheKey, meter, sink || undefined), meter);
          } catch (_) { /* keep the provider's observed incomplete result if recovery failed */ }
        }
      } catch (e) {
        // (#R115) Responses can come back EMPTY/incomplete when invisible reasoning tokens eat the whole
        // max_output_tokens budget. That is retryable and budget-dependent → retry ONCE with a bigger
        // budget (still capped) instead of surfacing "empty response" to the user.
        if (e instanceof ProviderError && e.code === "provider_empty" && e.retryable) {
          out = await transientRetry(() => callOpenAI(model, key, prompt, system, imgs, files, docs, web, Math.max(maxTokens, Math.min(retryRoof, maxTokens + 1200)), wantJson, webMode === "required", effort, imageDetail, false, oaFormat, turnReq, cacheKey, meter, sink || undefined), meter);
        } else {
          throw e;
        }
      }
    } else if (provider === "gemini") {
      const key = Deno.env.get("GEMINI_API_KEY");
      if (!key) throw new ProviderError("provider_unavailable", "GEMINI_API_KEY not set", 502, false, {});
      if (turnReq) {
        /* (atlas-native-tools) the same MALFORMED rule as below, in the turn's terms: once more with calling turned
           off (the declarations stay — the conversation names them), so the model answers in words */
        try { out = await geminiRetry(() => callGeminiTurn(model, key, turnReq, system, imgs, files, docs, maxTokens, meter, sink || undefined), meter); }
        catch (e) {
          if (!(e instanceof ProviderError && e.code === "provider_malformed")) throw e;
          out = await callGeminiTurn(model, key, { ...turnReq, toolChoice: "none" }, system, imgs, files, docs, maxTokens, meter, sink || undefined);
        }
      } else try {
        out = await callGeminiRetry(model, key, prompt, system, imgs, files, docs, { meter, maxTokens, web, searchEnabled, wantJson, responseSchema });
      } catch (e) {
        // (#R113) MALFORMED_FUNCTION_CALL → retry ONCE with tools stripped, a hardened
        // "do not call functions" system suffix, and JSON mode forced. No further retries.
        if (e instanceof ProviderError && e.code === "provider_malformed") {
          const hardened = (system ? system + "\n\n" : "") +
            "No web-search or function-calling tool is attached to this request. Do NOT call tools or functions. " +
            "The action/type names in the instructions are plain JSON string values, not callable functions. " +
            "Return the final answer directly" + (wantJson ? " as valid JSON." : ".");
          out = await callGemini(model, key, prompt, hardened, imgs, files, docs, { meter, maxTokens, web: false, searchEnabled: false, wantJson, responseSchema, noTools: true });
        } else if (e instanceof ProviderError && responseSchema && e.meta && e.meta.providerStatus === 400) {
          // (#R113) A 400 while a responseSchema was attached is most likely a schema-dialect rejection by this
          // model — retry ONCE without the schema. responseMimeType:"application/json" still forces valid JSON,
          // and the prompt + client-side validation enforce the shape, so map_report keeps working either way.
          out = await callGemini(model, key, prompt, system, imgs, files, docs, { meter, maxTokens, web, searchEnabled, wantJson, responseSchema: undefined });
        } else {
          throw e;
        }
      }
    } else {
      const key = Deno.env.get("ANTHROPIC_API_KEY");
      if (!key) throw new ProviderError("provider_unavailable", "ANTHROPIC_API_KEY not set", 502, false, {});
      out = await transientRetry(() => turnReq ? callAnthropicTurn(model, key, turnReq, system, imgs, files, docs, web, maxTokens, meter, sink || undefined)
        : callAnthropic(model, key, prompt, system, imgs, files, docs, web, maxTokens, meter), meter);
    }
    // (#R350) 5a) A structured answer that will not parse is a TYPED failure, refunded like any
    // other provider failure — the client must never be handed prose it cannot audit.
    if (spec.accept && !spec.accept(out.text)) {
      throw new ProviderError("invalid_structured_output", "The answer did not arrive in the required shape.", 502, true, {});
    }
    const costComplete = priced && meter.total().unmetered === 0 && meter.total().calls >= attempts;
    // 5) Success. (#R801) Settled BEFORE the answer leaves, so the turn cannot be refunded after it.
    if (out.decisionProgress?.completed === 0) await refund();
    await record();   // (ai-one-ledger) what it cost — off the answer's path where the platform allows (EdgeRuntime.waitUntil)
    await observe(out.decisionProgress?.completed === 0 ? "decision_unresolved" : "ok", { incomplete: out.incompleteReason || "" });   // (atlas-turn-observability)
    const response = { status: 200, body: {
      text: out.text,
      /* /!\ (#R491) A GLOSS RETURNS NO `used`/`limit`, ON PURPOSE. js/ai-core.js mirrors those two
         into the reader's QUESTION counter the moment it sees them (aiSetUsage), so sending the
         gloss numbers under those names would show "58 of 60 left" on a day when 10 was the real
         answer. The gloss lane names its own numbers and its own mirror reads them. */
      ...(isGloss
        ? { lane: GLOSS_LANE, glossUsed, glossLimit, glossRemaining: Math.max(0, glossLimit - glossUsed) }
        : { used, limit, remaining: Math.max(0, limit - used) }),
      /* (#R318) whether THIS call consumed a use. The UI shows the count honestly instead of
         letting the reader infer it from a number that sometimes moves and sometimes does not. */
      charged,
      // (#R114) webUsed = the search tool ACTUALLY ran this turn (not just attached); the client uses
      // it to keep "latest" features honest (never present a search-less answer as fresh intelligence).
      /* (#R397) `schemaAttached` is the same kind of fact as `webUsed`: whether the provider was
         actually held to the caller's shape on THIS call, or answered under the bare json_object
         because the strict dialect was rejected. The client reads it to decide whether a missing
         field is the model's doing or the ladder's. */
      /* (#R722) modelChosenBy: "developer" when this account picked the model, "server" when the
         AI_MODEL secret did. The panel prints it, so a pick that silently did not take effect is
         visible instead of being believed. */
      /* (#R722) `model` is what was ASKED for; `modelServed` is what the provider says ANSWERED.
         They differ exactly when the fallback chain walked, which is the thing nobody could see. */
      meta: { provider, model, modelServed: out.served || "", ...(callId && out.reasoningEffort ? { reasoningEffort: out.reasoningEffort } : {}), modelChosenBy: !decision && !tier.model && devPick?.model ? "developer" : "server", ...(graderProvider ? { independentGrader: true } : {}), task, webAttached: !!out.webAttached, webUsed: !!out.webUsed, webSearches: out.webCount || 0, schemaAttached: !!out.schemaAttached, finishReason: out.finishReason,
        /* (atlas-completion) whether the answer ENDED, in the provider's own words (providers/*.ts incompleteReason) —
           the text above is kept whole either way; js/atlas-agent.js reads these two as the reply's `finish` */
        status: out.incompleteReason ? "incomplete" : "complete", incompleteReason: out.incompleteReason || null,
        /* (atlas-completion) what the hosted search did: not_run / failed / empty / ok, with its reason and counts (provider-call.ts webOutcome) */
        web: webOutcome(web, out),
        ...(out.decisionProgress ? { decisionProgress: out.decisionProgress } : {}),
        /* (atlas-native-tools) which protocol answered (js/ai-core.js refuses an Atlas turn answered without 2), and what
           this function's own fence cut from the request — null when nothing was */
        protocol: turnReq ? 2 : 1, inputTrimmed: (turnReq ? turnReq.trim : legacyTrim) || undefined,
        ...(out.inputTransformations?.length ? { inputTransformations: out.inputTransformations } : {}),
        retries: retries || undefined,   /* (atlas-mainloop-reliability) how many times a transient provider failure was retried inside this request */
        ...(attachmentReceipt ? { attachmentReceipt } : {}),
        ...(provider === "openai" && turnReq && docs.length > 0 && docs.every((d) => d.fileId) ?   /* all or none: the page replaces its whole document list by the references */ { docRefs: await signDocRefs(user.id, docs) } : {}),
        streamed: sink ? true : undefined,   /* (atlas-live-stream) this body is the `done` event of a stream */
        maxOutput: maxTokens,   /* (atlas-unbounded-turns) the visible-output budget this request ran with — the task's, or the one Atlas chose */
        ...(outputFitted ? { maxOutputFitted: outputFitted } : {}),   /* …and, when the money fences could not hold the one asked, what was asked and what ran */
        /* The provider token cost across all observed attempts; costComplete distinguishes a known total from a floor. */
        costUsd: meteredCost / 1e6, costComplete, priceKnown: priced, usage: meter.total(), meteringId: callId || undefined, spend: spendState || undefined,
        ...(atlasRoot && !isGloss ? { spendPolicy: {
          account: isDev ? "developer" : "standard", requestCostCapMicros, reservation: spendState || null,
        } } : {}),
        ...(parentTurn ? { delegation: { mode: delegation.mode, parent: parentTurn } } : {}),
        /* (delegation-limits) the worker policy this server runs, on every Atlas turn: Atlas plans within it (js/atlas-console.js
           states it in the turn's context) instead of learning it from a refused worker — measured 2026-11-19: it opened three
           workers under a two-worker policy and the third was refused */
        /* (atlas-unbounded-turns) null = no count; maxConcurrent = how many workers the page runs at once (null = all) */
        ...(spec.protocol2 ? { delegationPolicy: { mode: delegation.mode, maxChildren: delegation.maxChildren, childMaxCalls: delegation.childMaxCalls, maxConcurrent: delegation.maxConcurrent } } : {}),
          /* (model-options) the models a worker task may name, with prices — beside the policy, whose shape other readers hold exactly */
          ...(spec.protocol2 && delegation.mode !== "off" ? { delegationModels: modelOptions } : {}) },
      /* (atlas-native-tools) the provider's items — reasoning to replay, what it wrote, the calls with their ids */
      ...(turnReq ? { output: Array.isArray(out.output) ? out.output : [] } : {}),
      // (#R131) Hosted web-search citation URLs (OpenAI url_citation annotations). The client shows
      // these as the primary, web-verified sources — separate from the client-gathered headlines.
      citations: Array.isArray(out.citations) ? out.citations : [],
    } };
    await journal("ok", "", 200, { model: out.served || model, latencyMs: Date.now() - startedAt, total: meter.total(), costMicros: meteredCost, costComplete, web: !!out.webUsed, webSearches: out.webCount || 0 });
    if (out.decisionProgress?.completed !== 0) await settle();
    return response;
  } catch (e) {
    await refund();   // a failed provider call never costs the user a use (dev never consumed one)
    await record();   // (ai-one-ledger) …but what the provider billed before failing is still a cost, and is recorded
    await observe(e instanceof ProviderError ? e.code : "unclassified");   // (atlas-turn-observability)
    /* (atlas-delegation) the row of a failure: what the provider billed before failing is in it. "refused" is IntMap's own
       ceiling saying no (provider-call.ts sets meta.ceiling only for those); everything else the provider or the network did is "failed". */
    const costComplete = priced && meter.total().unmetered === 0 && meter.total().calls >= attempts;
    const costMeta = { costUsd: meteredCost / 1e6, costComplete, priceKnown: priced, usage: meter.total(), meteringId: callId || undefined };
    await journal(e instanceof ProviderError && e.code === "provider_quota" && e.meta && e.meta.ceiling ? "refused" : "failed",
      e instanceof ProviderError ? e.code : "unclassified", e instanceof ProviderError ? e.http : 502,
      { model: fellBackTo || model, latencyMs: Date.now() - startedAt, total: meter.total(), costMicros: meteredCost, costComplete });
    if (e instanceof ProviderError) {
      // Non-sensitive telemetry only (no prompt / key / JWT).
      try { console.error("ai-proxy provider fail", JSON.stringify({ provider, model, task, code: e.code, http: e.http, meta: e.meta })); } catch (_) { /* ignore */ }
      return { status: e.http, body: { error: e.code, message: e.message, retryable: e.retryable, meta: { provider, model, task, ...(retries ? { retries } : {}), ...e.meta, ...costMeta } } };
    }
    /* ⚠ AN UNCLASSIFIED FAILURE IS STILL NOT A PLACE TO PUT AN EXCEPTION MESSAGE. Anything that
       reaches here came from code that has the prompt, the provider key and the caller's JWT in
       scope, so the message is a generic one and the detail stays in the log line above. */
    try { console.error("ai-proxy unclassified fail", JSON.stringify({ provider, model, task, name: String((e as Error)?.name || "") })); } catch (_) { /* ignore */ }
    return { status: 502, body: { error: "provider_unavailable", message: "The AI provider could not be reached.", retryable: false, meta: { provider, model, task, ...costMeta } } };
  }
  };

  /* ══ (atlas-stream-replay) ONE KEYED REQUEST, RUN ONCE ═══════════════════════════════════════════
     A protocol-2 turn that carries a replay key (the body's `replayKey`, or the retry's header — the
     same key) claims it before the provider is called:
       · claimed  → it runs; its {status, body} is stored before it is returned (and so before `done`
                    is sent), so a reader whose connection breaks at that moment still finds it. While
                    it runs, it renews its lease every heartbeat.
       · done     → another request with this key already answered: that answer, marked a replay.
       · running  → another request holds it and is alive: wait for it, then take its answer — or,
                    if it failed or its isolate stopped beating, claim again (one row lock decides
                    who runs, so two retries cannot both run it).
     A run after a failure says so: meta.replay {kind:"rerun", after, attempt}. The ledger was
     consulted for this request like any other, so a re-run after a refunded failure is charged like
     a first run and a re-run of a continuation is a continuation (consume_ai_turn decides, as before).
     A request without a key runs exactly as it did. */
  /* (atlas-delegation) …and a WORKER's call too (spec.delegate): its duplicate is the other one that costs a provider bill and
     a slot of the child's call allowance, so it is claimed and held under the child's own turn key like an Atlas turn
     (replay.ts replayKeyFor says why). */
  const selectedReplay = replayKeyFor({ protocol2Turn: !!turnReq, delegate: !!spec.delegate, turnId, bodyKey: payload.replayKey, headerKey: replayHdr, keyOk: REPLAY_KEY_OK, maxLen: MAX_TURN_KEY });
  const replayKey = spec.delegate ? boundReplay || await bindWorkerReplayKey(selectedReplay, parentTurn, workerKey,
    payload as Record<string, unknown>, replayConfiguration) : selectedReplay;
  const keyedAnswer = (sink: StreamSink | null) => replayKey
    ? runHeldAnswer(db, user.id, turnId, replayKey, () => answer(sink), { markFirst: !!replayHdr })
    : answer(sink);

  /* ══ (atlas-live-stream) WHO IS WATCHING ══════════════════════════════════════════════════════════
     Only an Atlas turn may ask (`stream: true` with protocol 2); every other task is answered exactly as
     before. A stream opens with `open`, carries the provider's previews (_shared/ai-stream.js
     previewSink), keeps the connection alive with comments while the model is silent, and ends with ONE
     `done` event: {status, body} — what this request would have answered without streaming.
     ⚠⚠⚠ THE LEDGER IS NOT MOVED BY ANY OF THIS. The charge was taken above, before the body was read;
     `answer` settles before it returns, so `done` still leaves only after the turn is settled (#R801),
     and a provider failure still refunds. A preview is not an answer: a stream that ends without
     `done` is a failure the page reports, never a reply it keeps.
     ⚠ A READER WHO LEAVES DOES NOT STOP THE TURN'S BOOKKEEPING. If the connection closes, writes stop
     and the provider call runs to its end anyway, so the usage is recorded and the turn is settled or
     refunded exactly as it would have been — leaving cannot turn a charged call into a free one, nor
     a failed one into a charged one. EdgeRuntime.waitUntil keeps the isolate for it. */
  /* ⚠⚠ (atlas-delegation-efficiency) A WORKER MAY ASK TO BE ANSWERED AS A STREAM TOO. Measured on production 2026-11-25 (public.ai_delegation_journal, two
     real delegations of three pieces each): five of six workers ran out of the 120 s a non-streamed request is left (providerBudgetMs: the gateway
     wants the response to START within 150 s) — recorded provider_unavailable, 0 tokens — and were then asked again WITHOUT the web, so the piece
     came back as «answered from memory, treat as unverified»; the one that finished had searched for 110 s (103,276 input tokens). A worker's research
     is the longest call there is, and the window it was given was the shortest. A streamed answer has already started, so it keeps the isolate's
     whole wall clock (EDGE_WALL_CLOCK_MS): the meter says so (`longWindow`) and every provider request of this reader request takes its budget from
     that. Nothing else about a worker moves: the same key, the same ledger, the same answer in `done`. EXPIRES WITH EDGE_RESPONSE_START_MS /
     EDGE_WALL_CLOCK_MS (_shared/ai-provider.js), the only place the two numbers live. */
  const streamWanted = (turnReq || spec.delegate) && (payload as Record<string, unknown>).stream === true;
  if (streamWanted && !turnReq) meter.longWindow = true;
  if (!streamWanted) {
    const a = await keyedAnswer(null);   /* (atlas-stream-replay) */
    return sendJson(a.body, a.status);
  }
  const enc = new TextEncoder();
  const KEEP_ALIVE = ": keep-alive\n\n";   /* an SSE comment: the page's reader skips it */
  let live = true;
  let ctl: ReadableStreamDefaultController<Uint8Array> | null = null;
  let beat: number | undefined;
  const send = (event: string, data: unknown) => {
    if (!live || !ctl) return;
    try { ctl.enqueue(enc.encode(sseEncode(event, data))); } catch (_) { live = false; }
  };
  const finish = () => {
    if (beat !== undefined) { try { clearInterval(beat); } catch (_) { /* gone */ } beat = undefined; }
    if (live && ctl) { try { ctl.close(); } catch (_) { /* already closed */ } }
    live = false;
  };
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctl = c;
      send("open", { protocol: 2 });
      beat = setInterval(() => { if (!live || !ctl) return; try { ctl.enqueue(enc.encode(KEEP_ALIVE)); } catch (_) { live = false; } }, HEARTBEAT_MS);
      const work = keyedAnswer(previewSink(send))   /* (atlas-stream-replay) stored before `done` is sent */
        .then((a) => send("done", a))
        .catch(() => send("done", { status: 500, body: { error: "provider_unavailable", message: "The AI service hit an unexpected error — please try again.", retryable: true } }))
        .finally(finish);
      // deno-lint-ignore no-explicit-any
      const rt = (globalThis as any).EdgeRuntime;
      if (rt && typeof rt.waitUntil === "function") { try { rt.waitUntil(work); } catch (_) { /* the stream itself keeps it */ } }
    },
    cancel() { live = false; if (beat !== undefined) { try { clearInterval(beat); } catch (_) { /* gone */ } beat = undefined; } },
  });
  return new Response(stream, { status: 200, headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
  }

  if (!decisionReplay) return run();
  // Claim before opening the turn or reserving spend, including when two first deliveries race.
  const work = runHeldAnswer(db, user.id, turnId, decisionReplay, async () => {
    const response = await run();
    return { status: response.status, body: await response.json() };
  }, { protectsSpend: true });
  // Finish the decision and save its receipt even when the caller loses the connection.
  const runtime = (globalThis as typeof globalThis & { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;
  try { runtime?.waitUntil(work); } catch (_) { /* the request still awaits the work */ }
  const a = await work;
  return sendJson(a.body, a.status);
}

function sendJson(body: Record<string, unknown>, status: number): Response {
  const response = json(body, status);
  const retryAfterMs = (body.meta as Record<string, unknown> | undefined)?.retryAfterMs;
  if (typeof retryAfterMs === "number" && body.retryable === true) {
    response.headers.set("Retry-After", String(Math.ceil(retryAfterMs / 1000)));
    response.headers.set("Access-Control-Expose-Headers", "Retry-After");
  }
  return response;
}
