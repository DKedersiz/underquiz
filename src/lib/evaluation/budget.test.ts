import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reserveBudget, settleBudget } from "./budget";

// A tiny Redis: one Map, and like the real one INCRBY refuses anything but integers.
const { store, redis } = vi.hoisted(() => {
  const store = new Map<string, number>();
  const add = (key: string, by: number) => {
    if (!Number.isInteger(by)) throw new Error("ERR value is not an integer or out of range");
    const total = (store.get(key) ?? 0) + by;
    store.set(key, total);
    return total;
  };
  const redis = {
    incrby: vi.fn(async (key: string, by: number) => add(key, by)),
    decrby: vi.fn(async (key: string, by: number) => add(key, -by)),
    expire: vi.fn(async () => 1),
  };
  return { store, redis };
});
vi.mock("@upstash/redis", () => ({ Redis: { fromEnv: () => redis } }));

const KEY = "evaluation:budget:2026-12-29";

describe("daily budget", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
    vi.useFakeTimers({ now: new Date("2026-12-29T12:00:00Z") });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reserves the worst case before the call and lets the key expire", async () => {
    expect(await reserveBudget()).toEqual({ status: "reserved", key: KEY });
    expect(store.get(KEY)).toBe(25_000);
    expect(redis.expire).toHaveBeenCalledWith(KEY, 172_800);
  });

  it("allows a reservation that lands exactly on the limit", async () => {
    store.set(KEY, 275_000);
    expect((await reserveBudget()).status).toBe("reserved");
  });

  it("refuses above the limit and gives the reservation back", async () => {
    store.set(KEY, 290_000);
    expect(await reserveBudget()).toEqual({ status: "exhausted" });
    expect(store.get(KEY)).toBe(290_000);
  });

  it("is unavailable when Redis cannot be reached", async () => {
    redis.incrby.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await reserveBudget()).toEqual({ status: "unavailable" });
  });

  it("replaces the reservation with the real cost", async () => {
    store.set(KEY, 125_000);
    await settleBudget(KEY, 1_800);
    expect(store.get(KEY)).toBe(101_800);
  });

  // Token prices make real costs fractional: 1368 * 0.30 + 547 * 2.50 = 1777.9.
  it("settles a fractional cost, rounded up", async () => {
    store.set(KEY, 25_000);
    await settleBudget(KEY, 1_777.9);
    expect(store.get(KEY)).toBe(1_778);
  });

  it("settles on the day of the reservation, even after midnight", async () => {
    const reservation = await reserveBudget();
    vi.setSystemTime(new Date("2026-12-30T00:00:02Z"));
    if (reservation.status !== "reserved") throw new Error("expected a reservation");
    await settleBudget(reservation.key, 2_000);
    expect(store.get(KEY)).toBe(2_000);
    expect(store.has("evaluation:budget:2026-12-30")).toBe(false);
  });

  it("does not throw when settling fails", async () => {
    redis.incrby.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(settleBudget(KEY, 1_800)).resolves.toBeUndefined();
  });
});
