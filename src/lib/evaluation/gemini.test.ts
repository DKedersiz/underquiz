import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiEvaluator } from "./gemini";
import type { EvaluationInput } from "./types";

const input: EvaluationInput = {
  question: "q",
  answer: "the session closes with the transaction",
  rubric: [{ id: "r1", text: "session closes" }],
  misconceptions: [],
};

const validJson = JSON.stringify({
  rubric: [{ id: "r1", hit: true, reason: "states it", quote: "the session closes" }],
  misconceptions: [],
});

type GenerateContent = (params: { config?: { abortSignal?: AbortSignal } }) => Promise<{ text?: string }>;

// Replaces the SDK call on one evaluator; nothing leaves the machine.
function evaluatorWith(impl: GenerateContent, timeoutMs = 1_000) {
  const evaluator = new GeminiEvaluator("test-key", "test-model", timeoutMs, 0);
  const models = (evaluator as unknown as { client: { models: { generateContent: GenerateContent } } }).client.models;
  const call = vi.spyOn(models, "generateContent").mockImplementation(impl);
  return { evaluator, call };
}

afterEach(() => vi.restoreAllMocks());

describe("GeminiEvaluator.evaluate", () => {
  it("returns the normalized result when the output is valid", async () => {
    const { evaluator, call } = evaluatorWith(async () => ({ text: validJson }));

    const outcome = await evaluator.evaluate(input);

    expect(outcome).toEqual({
      ok: true,
      result: { rubric: [{ id: "r1", hit: true, reason: "states it", quote: "the session closes" }], misconceptions: [] },
    });
    expect(call).toHaveBeenCalledOnce();
  });

  it("retries once when the output does not match the schema", async () => {
    const { evaluator, call } = evaluatorWith(
      vi.fn<GenerateContent>().mockResolvedValueOnce({ text: "not json" }).mockResolvedValueOnce({ text: validJson }),
    );

    expect((await evaluator.evaluate(input)).ok).toBe(true);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("gives up with invalid_output after two bad outputs", async () => {
    const { evaluator, call } = evaluatorWith(async () => ({ text: JSON.stringify({ rubric: "nope" }) }));

    expect(await evaluator.evaluate(input)).toEqual({ ok: false, reason: "invalid_output" });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 429 and logs only the status", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { evaluator, call } = evaluatorWith(async () => {
      throw Object.assign(new Error("quota exceeded"), { status: 429 });
    });

    expect(await evaluator.evaluate(input)).toEqual({ ok: false, reason: "provider_error" });
    expect(call).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0][0])).not.toContain(input.answer);
  });

  it("retries a 503 once and returns the result", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { evaluator, call } = evaluatorWith(
      vi
        .fn<GenerateContent>()
        .mockRejectedValueOnce(Object.assign(new Error("high demand"), { status: 503 }))
        .mockResolvedValueOnce({ text: validJson }),
    );

    expect((await evaluator.evaluate(input)).ok).toBe(true);
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("gives up with provider_error after two 503s", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { evaluator, call } = evaluatorWith(async () => {
      throw Object.assign(new Error("high demand"), { status: 503 });
    });

    expect(await evaluator.evaluate(input)).toEqual({ ok: false, reason: "provider_error" });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("reports a timeout when the provider is slower than the budget", async () => {
    // Never answers; rejects when our signal aborts, like the SDK does.
    const { evaluator } = evaluatorWith(
      (params) =>
        new Promise((_, reject) => {
          params.config?.abortSignal?.addEventListener("abort", () =>
            reject(new DOMException("This operation was aborted", "AbortError")),
          );
        }),
      20,
    );

    expect(await evaluator.evaluate(input)).toEqual({ ok: false, reason: "timeout" });
  });
});
