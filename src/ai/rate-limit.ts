import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { isFakeAiEnabled } from "./claude-provider";

export const DEFAULT_PER_IP_PER_MINUTE = 20;
export const DEFAULT_DAILY_TOTAL = 200;

export interface RateLimitResult {
  allowed: boolean;
  reason?: "IP_LIMIT" | "DAILY_LIMIT" | "NOT_CONFIGURED";
  retryAfterSeconds?: number;
}

export interface RateLimiter {
  check(ip: string): Promise<RateLimitResult>;
}

function readPositiveInt(envVal: string | undefined, fallback: number): number {
  if (!envVal) {
    return fallback;
  }
  const n = Number.parseInt(envVal, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Injectable memory rate limiter for deterministic unit tests and fake-AI local E2E runs.
 * Production serverless routes must use Upstash Redis (D-11, D-33).
 */
export function createMemoryRateLimiter(config?: {
  perIpPerMinute?: number;
  dailyTotal?: number;
  now?: () => number;
}): RateLimiter {
  const perIpLimit = config?.perIpPerMinute ?? DEFAULT_PER_IP_PER_MINUTE;
  const dailyLimit = config?.dailyTotal ?? DEFAULT_DAILY_TOTAL;
  const nowFn = config?.now ?? (() => Date.now());

  const ipWindows = new Map<string, { count: number; resetAt: number }>();
  let dailyCount = 0;
  let dailyResetAt = nowFn() + 86_400_000;

  return {
    async check(ip: string): Promise<RateLimitResult> {
      const now = nowFn();
      if (now >= dailyResetAt) {
        dailyCount = 0;
        dailyResetAt = now + 86_400_000;
      }

      const ipKey = ip || "unknown";
      const existing = ipWindows.get(ipKey);
      if (!existing || now >= existing.resetAt) {
        ipWindows.set(ipKey, { count: 0, resetAt: now + 60_000 });
      }
      const bucket = ipWindows.get(ipKey)!;

      if (bucket.count >= perIpLimit) {
        return {
          allowed: false,
          reason: "IP_LIMIT",
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((bucket.resetAt - now) / 1000),
          ),
        };
      }

      if (dailyCount >= dailyLimit) {
        return {
          allowed: false,
          reason: "DAILY_LIMIT",
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((dailyResetAt - now) / 1000),
          ),
        };
      }

      bucket.count += 1;
      dailyCount += 1;
      return { allowed: true };
    },
  };
}

let cachedUpstashLimiter: RateLimiter | null = null;
let cachedDevMemoryLimiter: RateLimiter | null = null;

export function getServerRateLimiter(): RateLimiter {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (url && token) {
    if (!cachedUpstashLimiter) {
      const redis = new Redis({ url, token });
      const perIpLimit = readPositiveInt(
        process.env.RATE_LIMIT_PER_IP_PER_MINUTE,
        DEFAULT_PER_IP_PER_MINUTE,
      );
      const dailyLimit = readPositiveInt(
        process.env.RATE_LIMIT_DAILY_TOTAL,
        DEFAULT_DAILY_TOTAL,
      );

      const ipLimiter = new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(perIpLimit, "1 m"),
        prefix: "cf:rl:ip",
      });
      const dailyLimiter = new Ratelimit({
        redis,
        limiter: Ratelimit.fixedWindow(dailyLimit, "1 d"),
        prefix: "cf:rl:daily",
      });

      cachedUpstashLimiter = {
        async check(ip: string): Promise<RateLimitResult> {
          const ipRes = await ipLimiter.limit(ip || "unknown");
          if (!ipRes.success) {
            return {
              allowed: false,
              reason: "IP_LIMIT",
              retryAfterSeconds: Math.max(
                1,
                Math.ceil((ipRes.reset - Date.now()) / 1000),
              ),
            };
          }
          const dayRes = await dailyLimiter.limit("global");
          if (!dayRes.success) {
            return {
              allowed: false,
              reason: "DAILY_LIMIT",
              retryAfterSeconds: Math.max(
                1,
                Math.ceil((dayRes.reset - Date.now()) / 1000),
              ),
            };
          }
          return { allowed: true };
        },
      };
    }
    return cachedUpstashLimiter;
  }

  // Allow explicit local fake-AI test mode or non-production local dev with in-memory counters.
  // Never allow in-memory counters or fake AI whenever VERCEL is set.
  if (
    !process.env.VERCEL?.trim() &&
    (isFakeAiEnabled() || process.env.NODE_ENV !== "production")
  ) {
    if (!cachedDevMemoryLimiter) {
      cachedDevMemoryLimiter = createMemoryRateLimiter({
        perIpPerMinute: readPositiveInt(
          process.env.RATE_LIMIT_PER_IP_PER_MINUTE,
          30,
        ),
        dailyTotal: readPositiveInt(process.env.RATE_LIMIT_DAILY_TOTAL, 500),
      });
    }
    return cachedDevMemoryLimiter;
  }

  // Production without Upstash Redis: fail closed (D-11, D-33)
  return {
    async check(): Promise<RateLimitResult> {
      return { allowed: false, reason: "NOT_CONFIGURED" };
    },
  };
}

/**
 * On Vercel, reads ONLY `x-real-ip` — the client IP header calculated and overwritten
 * by Vercel Proxy (`@vercel/functions` `IP_HEADER_NAME`) that callers cannot change.
 * Never trusts `cf-connecting-ip` or spoofable `x-forwarded-for`.
 */
export function extractClientIp(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (process.env.VERCEL?.trim()) {
    return realIp || "unknown";
  }
  return realIp || "127.0.0.1";
}
