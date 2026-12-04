import { LIQUID_DECISION_MODEL } from "../../_shared/ai-provider.js";
import { ProviderError, providerCall } from "../provider-call.ts";
import type { Meter } from "../provider-call.ts";
import { readDecisions } from "../decision-plan.ts";
import type { DecisionAnswers, DecisionPlan } from "../decision-plan.ts";

const ENDPOINT = "https://api.liquid.ai/decisions/v1/systemone";
const MAX_CONCURRENT = 4;

export async function callLiquidDecisions(plan: DecisionPlan, key: string, meter: Meter) {
  const answers: (DecisionAnswers | null)[] = Array(plan.jobs.length).fill(null);
  const attempted: boolean[] = Array(plan.jobs.length).fill(false);
  const stopAt = Date.now() + plan.timeoutMs;
  let cursor = 0;
  let failure: unknown;
  const headers = { authorization: "Bearer " + key, "content-type": "application/json" };
  async function run() {
    while (cursor < plan.jobs.length && Date.now() < stopAt) {
      const i = cursor++;
      const job = plan.jobs[i];
      try {
        attempted[i] = true;
        const r = await providerCall(ENDPOINT, {
          method: "POST", headers, body: JSON.stringify({ model: LIQUID_DECISION_MODEL, ...job }),
        }, Math.max(1, stopAt - Date.now()), meter);
        if (!r.ok) {
          throw new ProviderError("provider_unavailable", "Liquid could not complete the decision.", r.status === 429 ? 503 : 502, false, { providerStatus: r.status });
        }
        const body = await r.json();
        meter.add("liquid", body);
        const decoded = body?.model === LIQUID_DECISION_MODEL ? readDecisions(job, body.answers) : null;
        if (!decoded) throw new ProviderError("invalid_structured_output", "Liquid returned an invalid decision.", 502, false, {});
        answers[i] = decoded;
      } catch (error) {
        failure ??= error;
        if (!plan.partial || (error instanceof ProviderError && !!error.meta?.ceiling)) {
          cursor = plan.jobs.length;
          break;
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT, plan.jobs.length) }, run));
  if (!plan.partial && answers.every((answer) => !answer)) {
    if (failure instanceof ProviderError) throw failure;
    throw new ProviderError("provider_unavailable", "Liquid returned no usable decisions.", 502, false, {});
  }
  return { text: JSON.stringify(plan.result(answers, attempted)), finishReason: "stop", schemaAttached: true, served: LIQUID_DECISION_MODEL };
}
