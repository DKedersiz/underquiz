import type { EvaluationResult } from "@/lib/evaluation/types";
import type { Answers } from "./types";

export type EvaluationRequest = { topicId: string; contentKey: string; questionId: string; answer: string };

// What the review screen can do next. Everything except "graded" ends in self-assessment.
export type EvaluationReply =
  | { kind: "graded"; result: EvaluationResult }
  | { kind: "signedOut" }
  | { kind: "rateLimited" }
  | { kind: "unavailable" };

// The server gives up on the model after 15 s; this only covers a connection that hangs.
const CLIENT_TIMEOUT_MS = 20_000;

export async function requestEvaluation(body: EvaluationRequest, signal: AbortSignal): Promise<EvaluationReply> {
  try {
    const response = await fetch("/api/evaluations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(CLIENT_TIMEOUT_MS)]),
    });
    if (response.status === 401) return { kind: "signedOut" };
    if (response.status === 429) return { kind: "rateLimited" };
    if (!response.ok) return { kind: "unavailable" };
    return { kind: "graded", result: await response.json() };
  } catch {
    return { kind: "unavailable" };
  }
}

export type OpenGrading = "llm" | "self" | "mixed";

// Who graded the open answers, so the result page never claims the wrong one.
// Undefined when the user wrote no open answer.
export function openGrading(answers: Answers, evaluations: Record<string, EvaluationResult> = {}): OpenGrading | undefined {
  const written = Object.entries(answers).filter(([, a]) => a.type === "open" && a.text.trim() !== "");
  if (written.length === 0) return undefined;
  const byLlm = written.filter(([id]) => evaluations[id]).length;
  if (byLlm === 0) return "self";
  return byLlm === written.length ? "llm" : "mixed";
}
