import { costMicros, LIQUID_DECISION_MODEL, priceOf, providerBudgetMs } from "../../_shared/ai-provider.js";
import { retryAfterHeader } from "../../_shared/ai-quota-class.js";
import { classifyGemini, ProviderError, providerCall, TRANSIENT_BACKOFF_MS } from "../provider-call.ts";
import type { Meter } from "../provider-call.ts";
import { readDecisions } from "../decision-plan.ts";
import type { DecisionAnswers, DecisionFailure, DecisionJob, DecisionPlan } from "../decision-plan.ts";

const ENDPOINT = "https://api.liquid.ai/decisions/v1/systemone";
const MAX_CONCURRENT = 4;

// Same conservative input estimate for reservation and dispatch. Liquid charges input only.
export function decisionJobMicros(job: DecisionJob) {
  const tokens = new TextEncoder().encode(JSON.stringify(job)).byteLength + 128;
  return Math.ceil(tokens * priceOf(LIQUID_DECISION_MODEL, tokens).input);
}

export type DecisionBudget = { micros: number; reason?: string };

function rowFailure(error: ProviderError, status: DecisionFailure["status"]): DecisionFailure {
  const { providerStatus, retryAfterMs, timeout } = error.meta;
  return {
    status,
    reason: timeout ? "provider_timeout" : error.code,
    retryable: error.retryable && !error.meta.tooLarge,
    ...(typeof providerStatus === "number" ? { providerStatus } : {}),
    ...(typeof retryAfterMs === "number" ? { retryAfterMs } : {}),
  };
}

function liquidHttpFailure(response: Response, text: string) {
  const status = response.status;
  const classified = classifyGemini(status, text, "", "");
  if (status === 401 || status === 403) {
    return new ProviderError("provider_auth", "Liquid rejected the server's credentials.", 502, false, { providerStatus: status });
  }
  if (status === 402) {
    return new ProviderError("provider_quota", "Liquid refused the request for billing reasons.", 502, false, { providerStatus: status });
  }
  if (status === 408) {
    return new ProviderError("provider_unavailable", "Liquid timed out receiving the decision.", 503, true, { providerStatus: status });
  }
  if (status >= 400 && status < 500 && classified.code === "provider_unavailable") {
    return new ProviderError("provider_input", "Liquid rejected this decision input.", 502, false, { providerStatus: status });
  }
  const header = retryAfterHeader(response.headers);
  const retryAfterMs = typeof header === "number" ? header * 1000
    : classified.code === "provider_rate_limit" ? 2000 : undefined;
  if (classified.retryable && retryAfterMs !== undefined && Number.isFinite(retryAfterMs)) {
    classified.meta.retryAfterMs = retryAfterMs;
  }
  return classified;
}

function verifiedCapacityRejection(text: string): boolean {
  try { return JSON.parse(text)?.error?.code === "server_is_overloaded"; }
  catch (_) { return false; }
}

export async function callLiquidDecisions(plan: DecisionPlan, key: string, meter: Meter, budget?: DecisionBudget) {
  const answers: (DecisionAnswers | null)[] = Array(plan.jobs.length).fill(null);
  const failures: (DecisionFailure | null)[] = Array(plan.jobs.length).fill(null);
  const deadline = Date.now() + Math.min(plan.timeoutMs, providerBudgetMs(false, meter.startedAt, Date.now()));
  const estimates = plan.jobs.map(decisionJobMicros);
  const headers = { authorization: "Bearer " + key, "content-type": "application/json" };
  let available = budget?.micros ?? estimates.reduce((sum, amount) => sum + amount, 0);
  let terminal: ProviderError | undefined;
  let sharedDelay: { until: number; failure: ProviderError } | undefined;
  let firstError: ProviderError | undefined;
  const retryableCalls = new Map<number, { earliest: number; took: number }>();

  async function dispatch(i: number, retry: boolean) {
    const estimate = estimates[i];
    if (retry && estimate > available) return;
    let now = Date.now();
    const retryInfo = retry ? retryableCalls.get(i) : undefined;
    for (;;) {
      if (terminal) {
        failures[i] ??= rowFailure(terminal, "pending");
        return;
      }
      const earliest = Math.max(sharedDelay?.until ?? 0, retryInfo?.earliest ?? 0);
      if (Math.max(now, earliest) + (retryInfo?.took ?? 0) >= deadline) {
        const delay = sharedDelay && sharedDelay.until > now ? sharedDelay.failure : undefined;
        failures[i] ??= delay ? rowFailure(delay, "pending") : { status: "pending", reason: "deadline", retryable: true };
        return;
      }
      if (earliest <= now) break;
      await new Promise((resolve) => setTimeout(resolve, earliest - now));
      now = Date.now();
    }
    if (estimate > available) {
      failures[i] ??= { status: "pending", reason: budget?.reason ?? "request_cost", retryable: false };
      return;
    }
    available -= estimate;
    const job = plan.jobs[i];
    if (retry) meter.retry?.(failures[i]?.reason || "provider_unavailable");
    try {
      const r = await providerCall(ENDPOINT, {
        method: "POST", headers, body: JSON.stringify({ model: LIQUID_DECISION_MODEL, ...job }),
      }, deadline - now, meter);
      if (!r.ok) {
        const text = await r.text();
        const error = liquidHttpFailure(r, text);
        // A rejected call had no inference to reserve. Unknown bills keep their estimate.
        if (r.status === 429 || r.status === 401 || r.status === 403
          || (r.status === 503 && verifiedCapacityRejection(text))) available += estimate;
        throw error;
      }
      const body = await r.json().catch(() => null);
      const usage = meter.add("liquid", body);
      if (usage && body?.model === LIQUID_DECISION_MODEL) {
        available += estimate - costMicros(LIQUID_DECISION_MODEL, usage, "liquid");
      }
      const decoded = body?.model === LIQUID_DECISION_MODEL ? readDecisions(job, body.answers) : null;
      if (!decoded) throw new ProviderError("invalid_structured_output", "Liquid returned an invalid decision.", 502, false);
      answers[i] = decoded;
      failures[i] = null;
    } catch (cause) {
      const error = cause instanceof ProviderError ? cause
        : new ProviderError("provider_unavailable", "Liquid could not complete the decision.", 502, false);
      firstError ??= error;
      const beforeDispatch = !!error.meta.ceiling;
      if (beforeDispatch) available += estimate;
      failures[i] = rowFailure(error, beforeDispatch && !retry ? "pending" : "failed");
      if (beforeDispatch || error.code === "provider_auth" || error.code === "provider_quota") terminal ??= error;
      if (!failures[i].retryable || error.meta.timeout || terminal) return;
      const ended = Date.now();
      const delay = Number(error.meta.retryAfterMs ?? TRANSIENT_BACKOFF_MS);
      const until = ended + delay;
      if (error.code === "provider_rate_limit" || error.meta.retryAfterMs !== undefined) {
        if (!sharedDelay || until >= sharedDelay.until) sharedDelay = { until, failure: error };
      }
      if (!retry) retryableCalls.set(i, { earliest: until, took: ended - now });
    }
  }

  async function run(indices: number[], retry: boolean) {
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT, indices.length) }, async () => {
      while (cursor < indices.length) await dispatch(indices[cursor++], retry);
    }));
  }

  await run(plan.jobs.map((_, i) => i), false);
  if (!terminal) await run([...retryableCalls.keys()], true);
  const completed = answers.filter(Boolean).length;
  if (!plan.partial && !completed) {
    throw firstError ?? new ProviderError("provider_unavailable", "The decision did not start in time.", 503, true, { timeout: true });
  }
  return {
    text: JSON.stringify(plan.result(answers, failures)),
    finishReason: "stop",
    incompleteReason: completed === answers.length ? null : "decision_partial",
    schemaAttached: true,
    served: LIQUID_DECISION_MODEL,
    decisionProgress: { completed, total: answers.length },
  };
}
