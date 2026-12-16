import type { EvaluationInput, EvaluationResult, ItemVerdict } from "./types";

function normalizeItems(
  verdicts: ItemVerdict[],
  allowed: { id: string }[],
  answer: string,
): ItemVerdict[] {
  const byId = new Map(verdicts.map((v) => [v.id, v]));

  const allowedIds = new Set(allowed.map((a) => a.id));
  const unknown = verdicts.filter((v) => !allowedIds.has(v.id)).map((v) => v.id);
  if (unknown.length > 0) {
    console.warn(JSON.stringify({ event: "evaluation.unknown_ids", ids: unknown }));
  }

  return allowed.map((item) => {
    const v = byId.get(item.id);

    if (!v) {
      return { id: item.id, hit: false, reason: "missing from model output" };
    }

    if (v.hit && (!v.quote || !answer.includes(v.quote))) {
      return {
        ...v,
        hit: false,
        reason: `${v.reason} (downgraded: quote not found in answer)`,
      };
    }

    return v;
  });
}

export function normalizeResult(raw: EvaluationResult, input: EvaluationInput): EvaluationResult {
  return {
    rubric: normalizeItems(raw.rubric, input.rubric, input.answer),
    misconceptions: normalizeItems(raw.misconceptions, input.misconceptions, input.answer),
  };
}