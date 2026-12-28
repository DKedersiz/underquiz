import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimit } from "./rate-limit";

// Stands in for Redis: each test decides what limit() answers.
const { limit } = vi.hoisted(() => ({ limit: vi.fn() }));
vi.mock("@upstash/redis", () => ({ Redis: { fromEnv: vi.fn() } }));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static tokenBucket = vi.fn();
    limit = limit;
  },
}));

describe("rateLimit", () => {
  beforeEach(() => {
    limit.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("allows a user who has tokens left", async () => {
    limit.mockResolvedValue({ success: true });
    expect(await rateLimit("user-1")).toBe("allowed");
    expect(limit).toHaveBeenCalledExactlyOnceWith("user-1");
  });

  it("limits a user who has none", async () => {
    limit.mockResolvedValue({ success: false });
    expect(await rateLimit("user-1")).toBe("limited");
  });

  it("is unavailable when Redis cannot be reached", async () => {
    limit.mockRejectedValue(new TypeError("fetch failed"));
    expect(await rateLimit("user-1")).toBe("unavailable");
  });

  // The library lets the request through when Redis is too slow. We decided the opposite.
  it("is unavailable when Redis is too slow, even though the library says success", async () => {
    limit.mockResolvedValue({ success: true, reason: "timeout" });
    expect(await rateLimit("user-1")).toBe("unavailable");
  });
});
