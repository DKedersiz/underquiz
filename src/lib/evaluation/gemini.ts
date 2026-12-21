import { setTimeout as sleep } from "node:timers/promises";
import { GoogleGenAI } from "@google/genai";
import { normalizeResult } from "./normalize";
import { buildPrompt, buildResponseSchema, SYSTEM_INSTRUCTION } from "./prompt";
import { evaluationResultSchema } from "./schema";
import type { EvaluationInput, EvaluationOutcome, EvaluationResult, Evaluator } from "./types";

export class GeminiEvaluator implements Evaluator {
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
    private readonly timeoutMs = 15_000,
    private readonly retryDelayMs = 1_000,
  ) {
    this.client = new GoogleGenAI({ apiKey });
  }

  // One model call. Returns the checked result, or null when the output is not valid JSON
  // or does not match the schema. Throws on timeout and on provider errors (429, 5xx, network).
  // Aborting stops our wait only: Google still finishes and bills the request.
  private async callOnce(input: EvaluationInput, signal: AbortSignal): Promise<EvaluationResult | null> {
    const res = await this.client.models.generateContent({
      model: this.model,
      contents: buildPrompt(input),
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseJsonSchema: buildResponseSchema(input),
        temperature: 0,
        abortSignal: signal,
      },
    });

    let json: unknown;
    try {
      json = JSON.parse(res.text ?? "");
    } catch {
      return null;
    }
    const parsed = evaluationResultSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  }

  // Retry rules (#20, 17 Dec run: 7 of the first 11 calls got 503):
  // - invalid output: one more call (inside attempt).
  // - 503 "high demand": transient, grading is idempotent and 503 fails fast (~1 s), so one
  //   more try after a short jittered wait, inside the same 15 s budget.
  // - 429: we are over our own quota; retrying adds load and fails again. Straight to fallback.
  async evaluate(input: EvaluationInput): Promise<EvaluationOutcome> {
    const signal = AbortSignal.timeout(this.timeoutMs);

    try {
      return await this.attempt(input, signal);
    } catch (err) {
      if (signal.aborted || statusOf(err) !== 503) return failure(err, signal);
      console.error(JSON.stringify({ event: "evaluation.provider_retry", status: 503 }));
    }

    try {
      // Jitter spreads retries so many users hit by the same 503 do not come back at once.
      await sleep(this.retryDelayMs * (1 + Math.random() / 2), undefined, { signal });
      return await this.attempt(input, signal);
    } catch (err) {
      return failure(err, signal);
    }
  }

  // One graded result: a call, plus one more if the output is invalid.
  private async attempt(input: EvaluationInput, signal: AbortSignal): Promise<EvaluationOutcome> {
    let rawResult = await this.callOnce(input, signal);
    if (rawResult === null) {
      rawResult = await this.callOnce(input, signal);
    }
    if (rawResult === null) {
      return { ok: false, reason: "invalid_output" };
    }
    return { ok: true, result: normalizeResult(rawResult, input) };
  }
}

function statusOf(err: unknown): number | undefined {
  return ((err ?? {}) as { status?: number }).status;
}

function failure(err: unknown, signal: AbortSignal): EvaluationOutcome {
  if (signal.aborted) {
    return { ok: false, reason: "timeout" };
  }
  const { status, code } = (err ?? {}) as { status?: number; code?: string | number };
  console.error(JSON.stringify({ event: "evaluation.provider_error", status, code }));
  return { ok: false, reason: "provider_error" };
}
