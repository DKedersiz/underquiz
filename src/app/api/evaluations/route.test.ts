import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentSession } from "@/lib/auth/current";
import { loadTopicView } from "@/lib/content/load";
import { reserveBudget, settleBudget } from "@/lib/evaluation/budget";
import { createEvaluator } from "@/lib/evaluation/evaluator";
import { rateLimit } from "@/lib/evaluation/rate-limit";
import type { EvaluationOutcome } from "@/lib/evaluation/types";
import { POST } from "./route";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/current", () => ({ getCurrentSession: vi.fn() }));
// No test may reach Google: the route gets this fake instead of GeminiEvaluator.
vi.mock("@/lib/evaluation/evaluator", () => ({ createEvaluator: vi.fn() }));
// No test may reach Redis either. Like the real one, the fake returns a Promise.
vi.mock("@/lib/evaluation/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/evaluation/budget", () => ({ reserveBudget: vi.fn(), settleBudget: vi.fn() }));

const OPEN_ID = "spring-core.proxy-aop.self-invocation";
const BUDGET_KEY = "evaluation:budget:2026-12-29";
const evaluate = vi.fn();
const graded = {
  ok: true,
  result: { rubric: [{ id: "r1", hit: true, reason: "says it does not start", quote: "girmez" }], misconceptions: [] },
  cost: 1_800,
} satisfies EvaluationOutcome;

async function validBody() {
  const view = await loadTopicView("spring-core");
  return {
    topicId: "spring-core",
    contentKey: view!.contentKey,
    questionId: OPEN_ID,
    answer: "this ile çağırınca proxy devreye girmez.",
  };
}

async function send(body: unknown) {
  const res = await POST(
    new Request("http://localhost/api/evaluations", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.json() };
}

function signIn(user: { id: string } | null) {
  vi.mocked(getCurrentSession).mockResolvedValue({ user } as Awaited<ReturnType<typeof getCurrentSession>>);
}

describe("POST /api/evaluations", () => {
  beforeEach(() => {
    signIn({ id: "user-1" });
    evaluate.mockReset().mockResolvedValue(graded);
    vi.mocked(createEvaluator).mockReturnValue({ evaluate });
    vi.mocked(rateLimit).mockReset().mockResolvedValue("allowed");
    vi.mocked(reserveBudget).mockReset().mockResolvedValue({ status: "reserved", key: BUDGET_KEY });
    vi.mocked(settleBudget).mockReset().mockResolvedValue();
  });

  it("rejects a request without a session", async () => {
    signIn(null);
    expect(await send(await validBody())).toEqual({ status: 401, body: { error: "unauthorized" } });
  });

  it("rejects broken JSON", async () => {
    expect(await send("{ broken")).toEqual({ status: 400, body: { error: "invalid_json" } });
  });

  it("rejects a blank answer", async () => {
    expect(await send({ ...(await validBody()), answer: "   " })).toEqual({ status: 400, body: { error: "invalid_body" } });
  });

  it("rejects an unknown topic", async () => {
    expect(await send({ ...(await validBody()), topicId: "nope" })).toEqual({ status: 404, body: { error: "topic_not_found" } });
  });

  it("rejects a stale content version", async () => {
    expect(await send({ ...(await validBody()), contentKey: "old" })).toEqual({
      status: 409,
      body: { error: "content_version_mismatch" },
    });
  });

  it("rejects an unknown question", async () => {
    expect(await send({ ...(await validBody()), questionId: "nope" })).toEqual({ status: 400, body: { error: "question_not_found" } });
  });

  it("rejects a multiple choice question", async () => {
    const view = await loadTopicView("spring-core");
    const mc = view!.questions.find((q) => q.type === "mc")!;
    expect(await send({ ...(await validBody()), questionId: mc.id })).toEqual({ status: 400, body: { error: "question_not_open" } });
  });

  it("never calls the evaluator for a rejected request", async () => {
    signIn(null);
    await send(await validBody());
    signIn({ id: "user-1" });
    await send({ ...(await validBody()), answer: "   " });
    await send({ ...(await validBody()), contentKey: "old" });
    await send({ ...(await validBody()), questionId: "nope" });
    expect(evaluate).not.toHaveBeenCalled();
  });

  it("answers 429 without calling the evaluator when the user is over the limit", async () => {
    vi.mocked(rateLimit).mockResolvedValue("limited");
    expect(await send(await validBody())).toEqual({ status: 429, body: { error: "rate_limited" } });
    expect(evaluate).not.toHaveBeenCalled();
  });

  // Without a working limit every call is unprotected spending, so we do not make it.
  it("answers 503 without calling the evaluator when the limit cannot be checked", async () => {
    vi.mocked(rateLimit).mockResolvedValue("unavailable");
    expect(await send(await validBody())).toEqual({ status: 503, body: { error: "evaluation_unavailable" } });
    expect(evaluate).not.toHaveBeenCalled();
  });

  it("counts the request against the signed-in user", async () => {
    await send(await validBody());
    expect(rateLimit).toHaveBeenCalledExactlyOnceWith("user-1");
  });

  // The limit guards the paid call, so a request that never gets there must not cost a token.
  it("does not spend a token on a rejected request", async () => {
    await send({ ...(await validBody()), answer: "   " });
    await send({ ...(await validBody()), contentKey: "old" });
    await send({ ...(await validBody()), questionId: "nope" });
    expect(rateLimit).not.toHaveBeenCalled();
  });

  it.each(["exhausted", "unavailable"] as const)("answers 503 without calling the evaluator when the budget is %s", async (status) => {
    vi.mocked(reserveBudget).mockResolvedValue({ status });
    expect(await send(await validBody())).toEqual({ status: 503, body: { error: "evaluation_unavailable" } });
    expect(evaluate).not.toHaveBeenCalled();
    expect(settleBudget).not.toHaveBeenCalled();
  });

  // Otherwise one user over the limit could keep tying up the budget everyone shares.
  it("does not touch the budget when the user is over the limit", async () => {
    vi.mocked(rateLimit).mockResolvedValue("limited");
    await send(await validBody());
    expect(reserveBudget).not.toHaveBeenCalled();
  });

  it("settles the reservation with the real cost", async () => {
    await send(await validBody());
    expect(settleBudget).toHaveBeenCalledExactlyOnceWith(BUDGET_KEY, 1_800);
  });

  it("settles failed grading too, because bad output is still billed", async () => {
    evaluate.mockResolvedValue({ ok: false, reason: "invalid_output", cost: 2_600 });
    await send(await validBody());
    expect(settleBudget).toHaveBeenCalledExactlyOnceWith(BUDGET_KEY, 2_600);
  });

  // cost: 0 here means "unknown", not "free": Google finishes and bills the call we left.
  it("keeps the reservation after a timeout", async () => {
    evaluate.mockResolvedValue({ ok: false, reason: "timeout", cost: 0 });
    await send(await validBody());
    expect(settleBudget).not.toHaveBeenCalled();
  });

  it("grades an open answer and returns the verdicts", async () => {
    expect(await send(await validBody())).toEqual({ status: 200, body: graded.result });
  });

  // The client opens the self-assessment screen on 503; the reason stays in our logs.
  it.each(["timeout", "provider_error", "invalid_output"] as const)("answers 503 when grading fails with %s", async (reason) => {
    evaluate.mockResolvedValue({ ok: false, reason, cost: 0 });
    expect(await send(await validBody())).toEqual({ status: 503, body: { error: "evaluation_unavailable" } });
  });

  it("sends the question, answer, rubric and misconceptions, and nothing about the user", async () => {
    await send(await validBody());
    expect(evaluate).toHaveBeenCalledTimes(1);
    const input = evaluate.mock.calls[0][0];
    expect(Object.keys(input).sort()).toEqual(["answer", "misconceptions", "question", "rubric"]);
    expect(input.answer).toBe("this ile çağırınca proxy devreye girmez.");
    expect(input.rubric.map((r: { id: string }) => r.id)).toEqual(["r1", "r2", "r3", "r4"]);
    expect(input.misconceptions.map((m: { id: string }) => m.id)).toEqual(["m1", "m2"]);
  });
});
