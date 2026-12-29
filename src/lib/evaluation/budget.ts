import { Redis } from "@upstash/redis";

const DAILY_LIMIT = 300_000;
const RESERVATION = 25_000;
// Redis that is slow or down must not hold the user: give up after 1 s.
const redis = Redis.fromEnv({ signal: () => AbortSignal.timeout(1000) });

export type Reservation =
  | { status: "reserved"; key: string }
  | { status: "exhausted" }
  | { status: "unavailable" };

function todayKey(): string {
  const date = new Date().toISOString().slice(0,10);
  return `evaluation:budget:${date}`;
}

export async function reserveBudget(): Promise<Reservation> {
  const key = todayKey();
  try {
    const total = await redis.incrby(key, RESERVATION);
    await redis.expire(key, 172_800);

    if (total > DAILY_LIMIT) {
        await redis.decrby(key, RESERVATION);
        return { status: "exhausted" };
    }

    return { status: "reserved", key};
  } catch (error) {
    console.error("Redis reserveBudget error:", error);
    return { status: "unavailable" };
  }
}

export async function settleBudget(key: string, actualCost: number): Promise<void> {
    const diff = Math.ceil(actualCost) - RESERVATION;
    try {
        await redis.incrby(key, diff);
    } catch (error) {
        console.error("Redis settleBudget error:", error);
    }
}