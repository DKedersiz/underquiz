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

async evaluate(input: EvaluationInput): Promise<EvaluationOutcome> {
  const signal = AbortSignal.timeout(this.timeoutMs);

  try {
    let rawResult = await this.callOnce(input, signal);

    if (rawResult === null) {
      rawResult = await this.callOnce(input, signal);
    }

    if (rawResult === null) {
      return { ok: false, reason: "invalid_output" };
    }

    return {
      ok: true,
      result: normalizeResult(rawResult, input),
    };
  } catch (err) {
    if (signal.aborted) {
      return { ok: false, reason: "timeout" };
    }

    const { status, code } = (err ?? {}) as { status?: number; code?: string | number };
    console.error(JSON.stringify({ event: "evaluation.provider_error", status, code }));

    return { ok: false, reason: "provider_error" };
  }
}
}
