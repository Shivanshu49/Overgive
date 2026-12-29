import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { isFakeAiEnabled } from "./claude-provider";

export const DEFAULT_PER_IP_PER_MINUTE = 40;
export const DEFAULT_DAILY_TOTAL = 200;
export const DEFAULT_DAILY_TOKENS = 500_000;
const MAX_MEMORY_IP_ENTRIES = 1_000;

export interface RateLimitCheckOptions {
  weight?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  reason?:
    | "IP_LIMIT"
    | "DAILY_LIMIT"
    | "DAILY_TOKEN_LIMIT"
    | "NOT_CONFIGURED";
  retryAfterSeconds?: number;
}

export interface RateLimiter {
  check(ip: string, options?: RateLimitCheckOptions): Promise<RateLimitResult>;
  recordTokens?(tokens: number): Promise<void>;
  getTrackedIpCount?(): number;
}

function readPositiveInt(envVal: string | undefined, fallback: number): number {
  if (!envVal) {
    return fallback;
  }
  const n = Number.parseInt(envVal, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function normalizeWeight(weight?: number): number {
  if (weight === undefined || !Number.isFinite(weight)) {
    return 1;
  }
  return Math.max(1, Math.floor(weight));
}

function utcDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function secondsUntilNextUtcDay(nowMs: number): number {
  const now = new Date(nowMs);
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
  );
  return Math.max(1, Math.ceil((nextMidnight - nowMs) / 1000));
}

/**
 * Injectable memory rate limiter for deterministic unit tests and fake-AI local E2E runs.
 * Production serverless routes must use Upstash Redis (D-11, D-33).
 */
export function createMemoryRateLimiter(config?: {
  perIpPerMinute?: number;
  dailyTotal?: number;
  dailyTokens?: number;
  now?: () => number;
}): RateLimiter {
  const perIpLimit = config?.perIpPerMinute ?? DEFAULT_PER_IP_PER_MINUTE;
  const dailyLimit = config?.dailyTotal ?? DEFAULT_DAILY_TOTAL;
  const dailyTokenLimit = config?.dailyTokens ?? DEFAULT_DAILY_TOKENS;
  const nowFn = config?.now ?? (() => Date.now());

  const ipWindows = new Map<string, { count: number; resetAt: number }>();
  let dailyCount = 0;
  let dailyTokensUsed = 0;
  let dailyResetAt = nowFn() + 86_400_000;

  const sweepIfNeeded = (now: number) => {
    if (ipWindows.size <= MAX_MEMORY_IP_ENTRIES) {
      return;
    }
    for (const [key, entry] of ipWindows) {
      if (now >= entry.resetAt) {
        ipWindows.delete(key);
      }
    }
    while (ipWindows.size > MAX_MEMORY_IP_ENTRIES) {
      const oldestKey = ipWindows.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      ipWindows.delete(oldestKey);
    }
  };

  return {
    async check(
      ip: string,
      options?: RateLimitCheckOptions,
    ): Promise<RateLimitResult> {
      const now = nowFn();
      const weight = normalizeWeight(options?.weight);

      if (now >= dailyResetAt) {
        dailyCount = 0;
        dailyTokensUsed = 0;
        dailyResetAt = now + 86_400_000;
      }

      sweepIfNeeded(now);

      if (dailyTokensUsed >= dailyTokenLimit) {
        return {
          allowed: false,
          reason: "DAILY_TOKEN_LIMIT",
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((dailyResetAt - now) / 1000),
          ),
        };
      }

      const ipKey = ip || "unknown";
      const existing = ipWindows.get(ipKey);
      if (!existing || now >= existing.resetAt) {
        ipWindows.set(ipKey, { count: 0, resetAt: now + 60_000 });
      }
      const bucket = ipWindows.get(ipKey)!;

      if (bucket.count + weight > perIpLimit) {
        return {
          allowed: false,
          reason: "IP_LIMIT",
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((bucket.resetAt - now) / 1000),
          ),
        };
      }

      if (dailyCount + weight > dailyLimit) {
        return {
          allowed: false,
          reason: "DAILY_LIMIT",
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((dailyResetAt - now) / 1000),
          ),
        };
      }

      bucket.count += weight;
      dailyCount += weight;
      return { allowed: true };
    },
    async recordTokens(tokens: number): Promise<void> {
      if (!Number.isFinite(tokens) || tokens <= 0) {
        return;
      }
      const now = nowFn();
      if (now >= dailyResetAt) {
        dailyCount = 0;
        dailyTokensUsed = 0;
        dailyResetAt = now + 86_400_000;
      }
      dailyTokensUsed += Math.floor(tokens);
    },
    getTrackedIpCount(): number {
      return ipWindows.size;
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
      const dailyTokenLimit = readPositiveInt(
        process.env.RATE_LIMIT_DAILY_TOKENS,
        DEFAULT_DAILY_TOKENS,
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
        async check(
          ip: string,
          options?: RateLimitCheckOptions,
        ): Promise<RateLimitResult> {
          const weight = normalizeWeight(options?.weight);
          const nowMs = Date.now();
          const tokenKey = `cf:rl:tokens:${utcDayKey(nowMs)}`;
          const usedTokens = Number((await redis.get<number>(tokenKey)) ?? 0);
          if (usedTokens >= dailyTokenLimit) {
            return {
              allowed: false,
              reason: "DAILY_TOKEN_LIMIT",
              retryAfterSeconds: secondsUntilNextUtcDay(nowMs),
            };
          }

          const ipRes = await ipLimiter.limit(ip || "unknown", {
            rate: weight,
          });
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

          const dayRes = await dailyLimiter.limit("global", { rate: weight });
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
        async recordTokens(tokens: number): Promise<void> {
          if (!Number.isFinite(tokens) || tokens <= 0) {
            return;
          }
          const tokenKey = `cf:rl:tokens:${utcDayKey(Date.now())}`;
          await redis.incrby(tokenKey, Math.floor(tokens));
          await redis.expire(tokenKey, 90_000);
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
          120,
        ),
        dailyTotal: readPositiveInt(process.env.RATE_LIMIT_DAILY_TOTAL, 1_000),
        dailyTokens: readPositiveInt(
          process.env.RATE_LIMIT_DAILY_TOKENS,
          1_000_000,
        ),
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
 * On Vercel (`VERCEL=1`), reads ONLY `x-real-ip` overwritten by Vercel Proxy.
 * Off Vercel, trusts ONLY an explicitly configured `TRUSTED_PROXY_IP_HEADER`.
 * Never trusts client-spoofable `x-real-ip`, `cf-connecting-ip`, or `x-forwarded-for`.
 */
export function extractClientIp(headers: Headers): string {
  if (process.env.VERCEL?.trim() === "1") {
    return headers.get("x-real-ip")?.trim() || "unknown";
  }

  const trustedHeader = process.env.TRUSTED_PROXY_IP_HEADER?.trim().toLowerCase();
  if (trustedHeader) {
    return headers.get(trustedHeader)?.trim() || "unknown";
  }

  return process.env.NODE_ENV === "production" ? "unknown" : "127.0.0.1";
}
