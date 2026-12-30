import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export type RateLimitStatus = "allowed" | "limited" | "unavailable";

const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.tokenBucket(1, "10 m", 10),
  prefix: "evaluation",
  timeout: 1000,
});

export async function rateLimit (userId: string): Promise<RateLimitStatus> {
    try {
    const { success, reason } = await ratelimit.limit(userId);

    if (reason === "timeout") {
      return "unavailable";
    }

    return success ? "allowed" : "limited";
  } catch {
    return "unavailable";
  }
}