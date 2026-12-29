import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getDefaultExtractionProvider,
  isFakeAiEnabled,
} from "@/ai/claude-provider";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import { getServerRateLimiter } from "@/ai/rate-limit";
import {
  getDefaultReplayProvider,
  handleReplayAgentsRequest,
} from "@/ai/replay";

const EXTRACT_BODY = {
  agents: [{ name: "PROMO", instructions: "Give 100 discount on ORDER_PLACED." }],
  currency: "INR" as const,
};

const REPLAY_BODY = {
  agents: [{ name: "PROMO", instructions: "Give 100 discount on ORDER_PLACED." }],
  confirmedRules: [
    {
      id: "PROMO",
      source: "PROMO",
      type: "discount" as const,
      amount: { kind: "fixed" as const, minor: 10_000 },
      event: "ORDER_PLACED",
      maxUses: 1,
      blockedBy: [],
    },
  ],
  currency: "INR" as const,
  price: 100_000,
  cost: 75_000,
  floor: 0,
  steps: [{ ruleId: "PROMO", source: "PROMO", event: "ORDER_PLACED" }],
  runNumber: 1,
};

describe("Fix 5: reject CROSSFIRE_FAKE_AI whenever VERCEL is set", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects CROSSFIRE_FAKE_AI on Vercel and fails closed with HTTP 503", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CROSSFIRE_FAKE_AI", "1");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_SPENDING_LIMIT_CONFIRMED", "");
    vi.stubEnv("ANTHROPIC_MODEL", "");

    expect(isFakeAiEnabled()).toBe(false);
    expect(getDefaultExtractionProvider().source).toBe("claude");
    expect(getDefaultReplayProvider().source).toBe("claude");

    const limitRes = await getServerRateLimiter().check("203.0.113.5");
    expect(limitRes.allowed).toBe(false);
    expect(limitRes.reason).toBe("NOT_CONFIGURED");

    const extractRes = await handleExtractRulesRequest(
      EXTRACT_BODY,
      "203.0.113.5",
      { logger: () => {} },
    );
    expect(extractRes.status).toBe(503);
    expect(extractRes.body.ok).toBe(false);

    const replayRes = await handleReplayAgentsRequest(
      REPLAY_BODY,
      "203.0.113.5",
      { logger: () => {} },
    );
    expect(replayRes.status).toBe(503);
    expect(replayRes.body.ok).toBe(false);
  });

  it("allows CROSSFIRE_FAKE_AI locally when VERCEL is unset so Playwright tests work", async () => {
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CROSSFIRE_FAKE_AI", "1");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

    expect(isFakeAiEnabled()).toBe(true);
    expect(getDefaultExtractionProvider().source).toBe("fake");
    expect(getDefaultReplayProvider().source).toBe("fake");

    const extractRes = await handleExtractRulesRequest(
      EXTRACT_BODY,
      "127.0.0.1",
      { logger: () => {} },
    );
    expect(extractRes.status).toBe(200);
    expect(extractRes.body.ok).toBe(true);

    const replayRes = await handleReplayAgentsRequest(
      REPLAY_BODY,
      "127.0.0.1",
      { logger: () => {} },
    );
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.ok).toBe(true);
  });
});
