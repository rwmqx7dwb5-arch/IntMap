export type ChoiceQuestion = {
  type: "choice";
  instructions: string;
  criteria: Record<string, string>;
  multiple?: boolean;
};

type SpansQuestion = { type: "spans"; instructions: string; max: number };
export type DecisionJob = {
  state: unknown;
  questions: Record<string, ChoiceQuestion | SpansQuestion>;
};

type Choice = { value: string; probability: number };
type Span = { text: string; start: number; end: number; probability: number };
type Spans = { spans: Span[]; truncated: boolean };
export type DecisionAnswers = {
  choices: Record<string, Choice>;
  selections: Record<string, Choice[]>;
  passages: Record<string, Spans>;
};

export type DecisionFailure = {
  status: "failed" | "pending";
  reason: string;
  retryable: boolean;
  providerStatus?: number;
  retryAfterMs?: number;
};

export type DecisionPlan = {
  jobs: DecisionJob[];
  timeoutMs: number;
  partial?: boolean;
  result(answers: (DecisionAnswers | null)[], failures?: readonly (DecisionFailure | null)[]): Record<string, unknown>;
};

export type DecisionTask = {
  required?: boolean;
  replay?: boolean;
  prepare(prompt: string, mode: unknown): DecisionPlan | null;
};

export function choice(instructions: string, criteria: Record<string, string>, multiple = false): ChoiceQuestion {
  return { type: "choice", instructions, criteria, ...(multiple ? { multiple } : {}) };
}

function probability(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function readDecisions(job: DecisionJob, value: unknown): DecisionAnswers | null {
  const raw = value as Record<string, Record<string, unknown>> | null;
  const choices: Record<string, Choice> = {};
  const passages: Record<string, Spans> = {};
  const selections: Record<string, Choice[]> = {};
  for (const [id, question] of Object.entries(job.questions)) {
    const a = raw?.[id];
    if (a?.type !== question.type) return null;
    if (question.type === "choice") {
      const values = question.multiple ? a.choices : [a.choice];
      if (!Array.isArray(values) || new Set(values).size !== values.length) return null;
      const selected: Choice[] = [];
      for (const value of values) {
        if (typeof value !== "string" || !Object.hasOwn(question.criteria, value)) return null;
        const p = (a.probabilities as Record<string, unknown> | null)?.[value];
        if (!probability(p)) return null;
        selected.push({ value, probability: p });
      }
      if (question.multiple) selections[id] = selected;
      else choices[id] = selected[0];
      continue;
    }
    if (typeof job.state !== "string" || !Array.isArray(a.spans) || a.spans.length > question.max
      || a.count !== a.spans.length || typeof a.at_least !== "boolean") return null;
    const points = Array.from(job.state);
    const spans: Span[] = [];
    for (const item of a.spans) {
      const offsets = item?.span;
      if (!Array.isArray(offsets) || offsets.length !== 2 || !offsets.every(Number.isSafeInteger)) return null;
      const [start, end] = offsets;
      if (start < 0 || end <= start || end > points.length || !probability(item.found)) return null;
      const text = points.slice(start, end).join("");
      if (text !== item.text) return null;
      spans.push({ text, start, end, probability: item.found });
    }
    passages[id] = { spans, truncated: a.at_least };
  }
  return { choices, selections, passages };
}
