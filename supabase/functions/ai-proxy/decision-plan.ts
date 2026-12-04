export type ChoiceQuestion = {
  type: "choice";
  instructions: string;
  criteria: Record<string, string>;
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
  passages: Record<string, Spans>;
};

export type DecisionPlan = {
  jobs: DecisionJob[];
  timeoutMs: number;
  partial?: boolean;
  result(answers: (DecisionAnswers | null)[], attempted: readonly boolean[]): Record<string, unknown>;
};

export type DecisionTask = {
  required?: boolean;
  prepare(prompt: string, mode: unknown): DecisionPlan | null;
};

export function choice(instructions: string, criteria: Record<string, string>): ChoiceQuestion {
  return { type: "choice", instructions, criteria };
}

function probability(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function readDecisions(job: DecisionJob, value: unknown): DecisionAnswers | null {
  const raw = value as Record<string, Record<string, unknown>> | null;
  const choices: Record<string, Choice> = {};
  const passages: Record<string, Spans> = {};
  for (const [id, question] of Object.entries(job.questions)) {
    const a = raw?.[id];
    if (a?.type !== question.type) return null;
    if (question.type === "choice") {
      if (typeof a.choice !== "string" || !Object.hasOwn(question.criteria, a.choice)) return null;
      const p = (a.probabilities as Record<string, unknown> | null)?.[a.choice];
      if (!probability(p)) return null;
      choices[id] = { value: a.choice, probability: p };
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
  return { choices, passages };
}
