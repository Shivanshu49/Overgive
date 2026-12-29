import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_AI_TIMEOUT_MS } from "@/ai/claude-provider";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import {
  DEFAULT_PER_IP_PER_MINUTE,
  createMemoryRateLimiter,
  extractClientIp,
} from "@/ai/rate-limit";
import {
  MAX_REQUEST_BODY_BYTES,
  readJsonBodyWithLimit,
} from "@/ai/read-json-body";
import {
  DEFAULT_REPLAY_RUNS,
  REPLAY_RUN_DEADLINE_MS,
  createFakeReplayProvider,
  handleReplayAgentsRequest,
} from "@/ai/replay";
import { maxDuration as extractMaxDuration } from "@/app/api/extract-rules/route";
import { maxDuration as replayMaxDuration } from "@/app/api/replay-agents/route";
import type { GiveawayRule } from "@/engine/rules";

const RULE: GiveawayRule = {
  id: "PROMO",
  source: "PROMO",
  type: "discount",
  amount: { kind: "fixed", minor: 10_000 },
  event: "ORDER_PLACED",
  maxUses: 1,
  blockedBy: [],
};

const EXTRACT_BODY = {
  agents: [{ name: "PROMO", instructions: "Give 100 discount on ORDER_PLACED." }],
  currency: "INR" as const,
};

const SINGLE_REPLAY_BODY = {
  agents: [{ name: "PROMO", instructions: "Give 100 discount on ORDER_PLACED." }],
  confirmedRules: [RULE],
  currency: "INR" as const,
  price: 100_000,
  cost: 75_000,
  floor: 0,
  steps: [{ ruleId: "PROMO", source: "PROMO", event: "ORDER_PLACED" }],
  runNumber: 1,
};

describe("Fix 6: server route hardening and single-run replay", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("checks Claude configuration BEFORE consuming rate-limit quota on both routes", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("OVERGIVE_FAKE_AI", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_SPENDING_LIMIT_CONFIRMED", "false");
    vi.stubEnv("ANTHROPIC_MODEL", "");

    let rateLimitCalls = 0;
    const spyLimiter = {
      async check() {
        rateLimitCalls += 1;
        return { allowed: true };
      },
    };

    const eRes = await handleExtractRulesRequest(EXTRACT_BODY, "203.0.113.10", {
      rateLimiter: spyLimiter,
      logger: () => {},
    });
    expect(eRes.status).toBe(503);
    expect(!eRes.body.ok && eRes.body.code).toBe("AI_NOT_CONFIGURED");

    const rRes = await handleReplayAgentsRequest(
      SINGLE_REPLAY_BODY,
      "203.0.113.10",
      {
        rateLimiter: spyLimiter,
        logger: () => {},
      },
    );
    expect(rRes.status).toBe(503);
    expect(!rRes.body.ok && rRes.body.code).toBe("AI_NOT_CONFIGURED");
    expect(rateLimitCalls).toBe(0);
  });

  it("returns 503 and makes no AI call if the rate-limit store fails", async () => {
    let aiCalls = 0;
    const failingLimiter = {
      async check() {
        throw new Error("Upstash Redis unreachable");
      },
    };

    const eRes = await handleExtractRulesRequest(EXTRACT_BODY, "203.0.113.11", {
      rateLimiter: failingLimiter,
      provider: {
        source: "claude",
        isConfigured: () => true,
        async extract() {
          aiCalls += 1;
          return { text: "{}", tokenCount: 1 };
        },
      },
      logger: () => {},
    });
    expect(eRes.status).toBe(503);
    expect(!eRes.body.ok && eRes.body.code).toBe("RATE_LIMIT_UNAVAILABLE");

    const rRes = await handleReplayAgentsRequest(
      SINGLE_REPLAY_BODY,
      "203.0.113.11",
      {
        rateLimiter: failingLimiter,
        provider: {
          source: "claude",
          isConfigured: () => true,
          async runAgentTurn() {
            aiCalls += 1;
            return { decisions: [], tokenCount: 1 };
          },
        },
        logger: () => {},
      },
    );
    expect(rRes.status).toBe(503);
    expect(!rRes.body.ok && rRes.body.code).toBe("RATE_LIMIT_UNAVAILABLE");
    expect(aiCalls).toBe(0);
  });

  it("stops reading streamed request bodies after 64 KB real bytes and returns 413", async () => {
    expect(MAX_REQUEST_BODY_BYTES).toBe(64 * 1024);

    // 1. Multi-byte UTF-8: 22,000 '₹' characters = 66,000 real UTF-8 bytes (> 65,536) despite string length 22,000
    const multibyteJson = JSON.stringify({ data: "₹".repeat(22_000) });
    expect(multibyteJson.length).toBeLessThan(64 * 1024);
    expect(new TextEncoder().encode(multibyteJson).byteLength).toBeGreaterThan(
      64 * 1024,
    );
    const mbReq = new Request("http://localhost/api/extract-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: multibyteJson,
    });
    const mbResult = await readJsonBodyWithLimit(mbReq);
    expect(mbResult.ok).toBe(false);
    if (!mbResult.ok) {
      expect(mbResult.status).toBe(413);
      expect(mbResult.code).toBe("BODY_TOO_LARGE");
    }

    // 2. Chunked stream without Content-Length stops pulling after crossing 64 KB
    let chunksPulled = 0;
    const chunkSize = 16 * 1024;
    const totalChunks = 12; // 192 KB total if fully read
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (chunksPulled >= totalChunks) {
          controller.close();
          return;
        }
        chunksPulled += 1;
        controller.enqueue(new Uint8Array(chunkSize).fill(65));
      },
    });
    const streamReq = new Request("http://localhost/api/extract-rules", {
      method: "POST",
      body: stream,
      // @ts-expect-error Node fetch Request supports duplex for ReadableStream bodies
      duplex: "half",
    });
    const streamResult = await readJsonBodyWithLimit(streamReq);
    expect(streamResult.ok).toBe(false);
    if (!streamResult.ok) {
      expect(streamResult.status).toBe(413);
    }
    // Must stop early as soon as 64 KB is exceeded (at most 5-6 chunks, never all 12)
    expect(chunksPulled).toBeLessThan(totalChunks);

    // 3. Valid small body succeeds
    const okReq = new Request("http://localhost/api/extract-rules", {
      method: "POST",
      body: JSON.stringify({ hello: "world" }),
    });
    const okResult = await readJsonBodyWithLimit(okReq);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.data).toEqual({ hello: "world" });
    }
  });

  it("runs one replay per request with a 50-second deadline and counts every run in rate limits", async () => {
    expect(REPLAY_RUN_DEADLINE_MS).toBe(50_000);

    // Each request executes exactly one run and consumes 1 rate-limit token
    const limiter = createMemoryRateLimiter({ perIpPerMinute: 2, dailyTotal: 10 });
    const r1 = await handleReplayAgentsRequest(
      { ...SINGLE_REPLAY_BODY, runNumber: 1 },
      "203.0.113.50",
      { rateLimiter: limiter, provider: createFakeReplayProvider(), logger: () => {} },
    );
    const r2 = await handleReplayAgentsRequest(
      { ...SINGLE_REPLAY_BODY, runNumber: 2 },
      "203.0.113.50",
      { rateLimiter: limiter, provider: createFakeReplayProvider(), logger: () => {} },
    );
    const r3 = await handleReplayAgentsRequest(
      { ...SINGLE_REPLAY_BODY, runNumber: 3 },
      "203.0.113.50",
      { rateLimiter: limiter, provider: createFakeReplayProvider(), logger: () => {} },
    );
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    if (r1.body.ok) {
      expect(r1.body.run.runNumber).toBe(1);
    }

    // Deadline exceeded inside a single run produces FAILED (never NO_LEAK)
    const slowRes = await handleReplayAgentsRequest(
      { ...SINGLE_REPLAY_BODY, runNumber: 1 },
      "203.0.113.51",
      {
        rateLimiter: createMemoryRateLimiter(),
        deadlineMs: 30,
        provider: {
          source: "claude",
          isConfigured: () => true,
          async runAgentTurn() {
            await new Promise((resolve) => setTimeout(resolve, 200));
            return { decisions: [], tokenCount: 0 };
          },
        },
        logger: () => {},
      },
    );
    expect(slowRes.status).toBe(200);
    if (slowRes.body.ok) {
      expect(slowRes.body.run.outcome).toBe("FAILED");
      expect(slowRes.body.run.leaked).toBe(false);
    }
  });

  it("uses ONLY x-real-ip on Vercel and never trusts cf-connecting-ip or spoofed x-forwarded-for", () => {
    vi.stubEnv("VERCEL", "1");

    const spoofed = new Headers({
      "cf-connecting-ip": "1.1.1.1",
      "x-forwarded-for": "2.2.2.2, 3.3.3.3",
      "x-real-ip": "198.51.100.77",
    });
    expect(extractClientIp(spoofed)).toBe("198.51.100.77");

    // Missing x-real-ip on Vercel must NOT fall back to cf-connecting-ip or x-forwarded-for
    const noRealIp = new Headers({
      "cf-connecting-ip": "1.1.1.1",
      "x-forwarded-for": "2.2.2.2",
    });
    expect(extractClientIp(noRealIp)).toBe("unknown");

    // Off Vercel, still never trust cf-connecting-ip or x-forwarded-for
    vi.stubEnv("VERCEL", "");
    expect(extractClientIp(noRealIp)).toBe("127.0.0.1");
  });

  it("sets route maxDuration above the 50-second replay deadline and permits a normal 10-run batch per IP", async () => {
    expect(replayMaxDuration).toBe(60);
    expect(replayMaxDuration).toBeGreaterThan(REPLAY_RUN_DEADLINE_MS / 1000);
    expect(extractMaxDuration).toBeGreaterThan(DEFAULT_AI_TIMEOUT_MS / 1000);
    expect(DEFAULT_PER_IP_PER_MINUTE).toBeGreaterThanOrEqual(
      DEFAULT_REPLAY_RUNS + 1,
    );

    // One rule extraction + one full batch of 10 replay runs from the same IP in one minute
    const defaultLimiter = createMemoryRateLimiter();
    const ip = "198.51.100.88";

    const extractRes = await handleExtractRulesRequest(EXTRACT_BODY, ip, {
      rateLimiter: defaultLimiter,
      provider: {
        source: "fake",
        isConfigured: () => true,
        async extract() {
          return {
            tokenCount: 20,
            text: JSON.stringify({
              rules: [
                {
                  agent: "PROMO",
                  quote: "Give 100 discount on ORDER_PLACED.",
                  rule: RULE,
                  readings: [],
                },
              ],
              unparsed: [],
            }),
          };
        },
      },
      logger: () => {},
    });
    expect(extractRes.status).toBe(200);

    for (let runNumber = 1; runNumber <= DEFAULT_REPLAY_RUNS; runNumber += 1) {
      const res = await handleReplayAgentsRequest(
        { ...SINGLE_REPLAY_BODY, runNumber },
        ip,
        {
          rateLimiter: defaultLimiter,
          provider: createFakeReplayProvider(),
          logger: () => {},
        },
      );
      expect(res.status, `Run ${runNumber} of 10 should not be rate limited`).toBe(
        200,
      );
    }
  });
});
