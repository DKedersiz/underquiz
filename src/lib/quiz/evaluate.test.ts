import { afterEach, describe, expect, it, vi } from "vitest";
import type { EvaluationResult } from "@/lib/evaluation/types";
import { openGrading, requestEvaluation } from "./evaluate";
import type { Answers } from "./types";

const request = { topicId: "spring-core", contentKey: "k", questionId: "q1", answer: "proxy" };
const result: EvaluationResult = { rubric: [{ id: "r1", hit: false, reason: "yok" }], misconceptions: [] };
const signal = () => new AbortController().signal;

afterEach(() => vi.unstubAllGlobals());

describe("requestEvaluation", () => {
  const reply = (status: number, body: unknown = {}) =>
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status })));

  it("returns the verdicts on 200", async () => {
    reply(200, result);
    expect(await requestEvaluation(request, signal())).toEqual({ kind: "graded", result });
  });

  it("tells a signed-out user apart from an outage", async () => {
    reply(401);
    expect(await requestEvaluation(request, signal())).toEqual({ kind: "signedOut" });
  });

  it("tells a user over the limit apart from an outage", async () => {
    reply(429);
    expect(await requestEvaluation(request, signal())).toEqual({ kind: "rateLimited" });
  });

  it.each([400, 409, 500, 503])("falls back on %i", async (status) => {
    reply(status);
    expect(await requestEvaluation(request, signal())).toEqual({ kind: "unavailable" });
  });

  it("falls back when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await requestEvaluation(request, signal())).toEqual({ kind: "unavailable" });
  });

  it("falls back when a 200 body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>")));
    expect(await requestEvaluation(request, signal())).toEqual({ kind: "unavailable" });
  });
});

describe("openGrading", () => {
  const answers: Answers = {
    a: { type: "open", text: "bir cevap" },
    b: { type: "open", text: "başka cevap" },
    blank: { type: "open", text: "  " },
    mc: { type: "mc", optionId: "a" },
  };

  it("ignores blank and multiple choice answers", () => {
    expect(openGrading({ blank: answers.blank, mc: answers.mc })).toBeUndefined();
  });

  it("names who graded", () => {
    expect(openGrading(answers)).toBe("self");
    expect(openGrading(answers, { a: result })).toBe("mixed");
    expect(openGrading(answers, { a: result, b: result })).toBe("llm");
  });
});
