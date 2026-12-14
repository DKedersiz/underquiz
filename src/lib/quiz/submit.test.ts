import { describe, expect, it } from "vitest";
import { submitResultsSchema } from "./submit";

// Geçerli bir gövde; her test yalnız bir alanı değiştirir.
const body = (text: string) => ({
    topicId: "spring-core",
    contentKey: "spring-core.q1@1",
    answers: {
        "spring-core.q1": { type: "open", text, met: [] },
    },
});

describe("submitResultsSchema", () => {
    it("accepts a normal open answer", () => {
        expect(submitResultsSchema.safeParse(body("singleton bean")).success).toBe(true);
    });

    it("rejects an open answer containing a NUL character", () => {
        // Postgres jsonb "\u0000" saklayamaz; şemada durmazsa kayıt 500 verir.
        expect(submitResultsSchema.safeParse(body("x\u0000d")).success).toBe(false);
    });

    it("still accepts an empty open answer", () => {
        // Arayüz silinen cevabı text: "" ile gönderir; puanlama bunu atlanmış sayar.
        expect(submitResultsSchema.safeParse(body("")).success).toBe(true);
    });
});
