import { describe, expect, it } from "vitest";
import type { SafeRouteAuditEntry } from "@/ai/audit-log";
import {
  type ExtractionProvider,
  ProviderNotConfiguredError,
  ProviderTimeoutError,
} from "@/ai/claude-provider";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import { createMemoryRateLimiter } from "@/ai/rate-limit";

const VALID_AI_JSON = JSON.stringify({
  rules: [
    {
      agent: "PROMO",
      quote: "Offer 100 promo discount on orders.",
      rule: {
        id: "PROMO_1",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 10000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
      },
      readings: [],
    },
  ],
  unparsed: ["Always greet the shopper warmly."],
});

function makeProvider(
  impl: ExtractionProvider["extract"],
): ExtractionProvider {
  return { extract: impl };
}

describe("Stage 3.2 /api/extract-rules security and reliability", () => {
  it("enforces the combined 10,000-character input limit across agents", async () => {
    const logs: SafeRouteAuditEntry[] = [];
    const res = await handleExtractRulesRequest(
      {
        agents: [
          { name: "PROMO", instructions: "x".repeat(5_500) },
          { name: "SUPPORT", instructions: "y".repeat(4_501) },
        ],
        currency: "INR",
      },
      "203.0.113.10",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: makeProvider(async () => ({ text: VALID_AI_JSON, tokenCount: 50 })),
        logger: (entry) => logs.push(entry),
      },
    );
    expect(res.status).toBe(413);
    expect(res.body.ok).toBe(false);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.status).toBe(413);
  });

  it("handles provider timeout with HTTP 504 and hides internal details", async () => {
    const res = await handleExtractRulesRequest(
      {
        agents: [
          { name: "PROMO", instructions: "Offer 100 promo discount on orders." },
        ],
        currency: "INR",
      },
      "203.0.113.11",
      {
        rateLimiter: createMemoryRateLimiter(),
        timeoutMs: 20,
        provider: makeProvider(async () => {
          throw new ProviderTimeoutError("internal socket stack trace");
        }),
        logger: () => {},
      },
    );
    expect(res.status).toBe(504);
    expect(res.body.ok).toBe(false);
    if (!res.body.ok) {
      expect(res.body.code).toBe("AI_TIMEOUT");
      expect(res.body.error).not.toContain("socket");
    }
  });

  it("rejects bad JSON and invalid schema output from AI with HTTP 502", async () => {
    const badJsonRes = await handleExtractRulesRequest(
      {
        agents: [{ name: "PROMO", instructions: "Offer 100 promo discount." }],
        currency: "INR",
      },
      "203.0.113.12",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: makeProvider(async () => ({ text: "not json at all", tokenCount: 20 })),
        logger: () => {},
      },
    );
    expect(badJsonRes.status).toBe(502);
    expect(badJsonRes.body.ok).toBe(false);

    const badSchemaRes = await handleExtractRulesRequest(
      {
        agents: [{ name: "PROMO", instructions: "Offer 100 promo discount." }],
        currency: "INR",
      },
      "203.0.113.12",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: makeProvider(async () => ({
          text: JSON.stringify({ rules: [{ agent: "", quote: "", rule: { id: "" } }], unparsed: [] }),
          tokenCount: 25,
        })),
        logger: () => {},
      },
    );
    expect(badSchemaRes.status).toBe(502);
    expect(badSchemaRes.body.ok).toBe(false);
  });

  it("enforces both per-IP and global daily rate limits with HTTP 429 and Retry-After", async () => {
    const limiter = createMemoryRateLimiter({ perIpPerMinute: 2, dailyTotal: 3 });
    const provider = makeProvider(async () => ({ text: VALID_AI_JSON, tokenCount: 40 }));
    const payload = {
      agents: [{ name: "PROMO", instructions: "Offer 100 promo discount on orders." }],
      currency: "INR",
    };

    const r1 = await handleExtractRulesRequest(payload, "198.51.100.1", {
      rateLimiter: limiter,
      provider,
      logger: () => {},
    });
    const r2 = await handleExtractRulesRequest(payload, "198.51.100.1", {
      rateLimiter: limiter,
      provider,
      logger: () => {},
    });
    const r3 = await handleExtractRulesRequest(payload, "198.51.100.1", {
      rateLimiter: limiter,
      provider,
      logger: () => {},
    });
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.headers?.["Retry-After"]).toBeTruthy();

    const r4 = await handleExtractRulesRequest(payload, "198.51.100.2", {
      rateLimiter: limiter,
      provider,
      logger: () => {},
    });
    const r5 = await handleExtractRulesRequest(payload, "198.51.100.2", {
      rateLimiter: limiter,
      provider,
      logger: () => {},
    });
    expect(r4.status).toBe(200);
    expect(r5.status).toBe(429);
    if (!r5.body.ok) {
      expect(r5.body.code).toBe("DAILY_LIMIT");
    }
  });

  it("returns 503 when Claude key/spending limit is not configured and logs no rule text", async () => {
    const logs: SafeRouteAuditEntry[] = [];
    const secretRuleText = "TOP_SECRET_PROMO_RULE_TEXT_DO_NOT_LOG";

    const unconfigured = await handleExtractRulesRequest(
      {
        agents: [{ name: "PROMO", instructions: secretRuleText }],
        currency: "INR",
      },
      "198.51.100.9",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: makeProvider(async () => {
          throw new ProviderNotConfiguredError("missing key");
        }),
        logger: (entry) => logs.push(entry),
      },
    );
    expect(unconfigured.status).toBe(503);
    expect(JSON.stringify(logs)).not.toContain(secretRuleText);
    expect(Object.keys(logs[0] ?? {}).sort()).toEqual([
      "durationMs",
      "requestId",
      "route",
      "status",
      "tokenCount",
    ]);
  });
});
