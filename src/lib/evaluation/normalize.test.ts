import { afterEach, describe, expect, it, vi } from "vitest";
import { tr } from "@/messages/tr";
import { normalizeResult } from "./normalize";
import type { EvaluationInput, EvaluationResult } from "./types";

const input: EvaluationInput = {
  question: "Why does getItems() throw LazyInitializationException?",
  answer: "The session closes when the transaction ends, so the lazy collection cannot load.",
  rubric: [{ id: "r1", text: "session closes with the transaction" }, { id: "r2", text: "fix: fetch inside the transaction" }],
  misconceptions: [{ id: "m1", text: "readOnly prevents lazy loading" }],
};

// A well-formed model output; each test changes one thing.
const ok = (): EvaluationResult => ({
  rubric: [
    { id: "r1", hit: true, reason: "states the cause", quote: "The session closes when the transaction ends" },
    { id: "r2", hit: false, reason: "no fix given" },
  ],
  misconceptions: [{ id: "m1", hit: false, reason: "not claimed" }],
});

afterEach(() => vi.restoreAllMocks());

describe("normalizeResult", () => {
  it("keeps a well-formed result unchanged", () => {
    expect(normalizeResult(ok(), input)).toEqual(ok());
  });

  it("drops unknown ids and logs only the ids", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const raw = ok();
    raw.rubric.push({ id: "r9", hit: true, reason: "invented", quote: "session" });

    const out = normalizeResult(raw, input);

    expect(out.rubric.map((v) => v.id)).toEqual(["r1", "r2"]);
    expect(warn).toHaveBeenCalledOnce();
    const logged = String(warn.mock.calls[0][0]);
    expect(JSON.parse(logged)).toEqual({ event: "evaluation.unknown_ids", ids: ["r9"] });
    expect(logged).not.toContain(input.answer);
  });

  it("counts an item the model left out as not hit", () => {
    const raw = ok();
    raw.rubric = raw.rubric.filter((v) => v.id !== "r2");
    raw.misconceptions = [];

    const out = normalizeResult(raw, input);

    expect(out.rubric.find((v) => v.id === "r2")).toMatchObject({ hit: false });
    expect(out.misconceptions).toEqual([{ id: "m1", hit: false, reason: tr.review.notGraded }]);
  });

  it("downgrades a hit whose quote is not in the answer", () => {
    const raw = ok();
    raw.rubric[0].quote = "Hibernate closes the EntityManager"; // not in the answer

    const out = normalizeResult(raw, input);

    expect(out.rubric[0]).toMatchObject({ id: "r1", hit: false });
    expect(out.rubric[0].reason).toBe(tr.review.quoteNotFound);
  });

  it("applies the same rules to misconceptions", () => {
    const raw = ok();
    raw.misconceptions = [{ id: "m1", hit: true, reason: "claims readOnly", quote: "readOnly blocks loading" }];

    expect(normalizeResult(raw, input).misconceptions[0]).toMatchObject({ hit: false });
  });
});
