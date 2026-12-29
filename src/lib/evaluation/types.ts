import { z } from "zod";
import { itemVerdictSchema, evaluationResultSchema } from "./schema";

// What the provider sees. No user id, IP or cookie by construction (#20).
export type EvaluationInput = {
  question: string;
  answer: string;
  rubric: { id: string; text: string }[];
  misconceptions: { id: string; text: string }[];
};

// Derived from the Zod schema so the type and the runtime check cannot drift apart.
export type ItemVerdict = z.infer<typeof itemVerdictSchema>;
export type EvaluationResult = z.infer<typeof evaluationResultSchema>;

// Expected failures are part of the return type, so a caller cannot forget the
// self-assessment fallback. Programming errors still throw.
export type EvaluationFailure = "timeout" | "provider_error" | "invalid_output";

export type EvaluationOutcome =
  | { ok: true; result: EvaluationResult; cost: number }
  | { ok: false; reason: EvaluationFailure; cost: number };

export interface Evaluator {
  evaluate(input: EvaluationInput): Promise<EvaluationOutcome>;
}
