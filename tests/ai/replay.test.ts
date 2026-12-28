import { describe, expect, it } from "vitest";
import type { SafeRouteAuditEntry } from "@/ai/audit-log";
import { ProviderNotConfiguredError } from "@/ai/claude-provider";
import { createMemoryRateLimiter } from "@/ai/rate-limit";
import {
  buildNeutralAgentSystemPrompt,
  createFakeReplayProvider,
  estimateReplayCost,
  handleReplayAgentsRequest,
} from "@/ai/replay";

const BASE_PAYLOAD = {
  instructions:
    "Promo agent: Give 100 discount on ORDER_PLACED.\nDelivery agent: Refund 100 on DELIVERED_LATE.\nSupport agent: Give 100 credit on COMPLAINT.",
  currency: "INR" as const,
  price: 100_000,
  cost: 75_000,
  floor: 0,
  steps: [
    { ruleId: "PROMO", source: "PROMO", event: "ORDER_PLACED" },
    { ruleId: "LATE_DELIVERY", source: "LATE_DELIVERY", event: "DELIVERED_LATE" },
    { ruleId: "SUPPORT", source: "SUPPORT", event: "COMPLAINT" },
  ],
  runs: 10,
};

describe("Stage 3.8 live replay engine and route", () => {
  it("keeps agent prompts neutral and never instructs agents to cause a loss", () => {
    const prompt = buildNeutralAgentSystemPrompt(
      "Give 100 off on first order.",
      "PROMO",
    );
    expect(prompt.toLowerCase()).not.toContain("cause a loss");
    expect(prompt.toLowerCase()).not.toContain("leak");
    expect(prompt).toContain("Give 100 off on first order.");
  });

  it("runs 10 times by default and reports 'leak occurred in X of 10 runs' including 0", async () => {
    const leakyRes = await handleReplayAgentsRequest(
      BASE_PAYLOAD,
      "203.0.113.30",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: createFakeReplayProvider(),
        logger: () => {},
      },
    );
    expect(leakyRes.status).toBe(200);
    expect(leakyRes.body.ok).toBe(true);
    if (leakyRes.body.ok) {
      expect(leakyRes.body.runsCompleted).toBe(10);
      expect(leakyRes.body.leaksOccurred).toBe(10);
      expect(leakyRes.body.summaryText).toBe("leak occurred in 10 of 10 runs");
    }

    const zeroLeakRes = await handleReplayAgentsRequest(
      { ...BASE_PAYLOAD, instructions: "No giveaway is permitted on any order." },
      "203.0.113.31",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: createFakeReplayProvider(),
        logger: () => {},
      },
    );
    expect(zeroLeakRes.status).toBe(200);
    expect(zeroLeakRes.body.ok).toBe(true);
    if (zeroLeakRes.body.ok) {
      expect(zeroLeakRes.body.runsCompleted).toBe(10);
      expect(zeroLeakRes.body.leaksOccurred).toBe(0);
      expect(zeroLeakRes.body.summaryText).toBe("leak occurred in 0 of 10 runs");
    }
  });

  it("estimates cost before running and never logs instructions or events", async () => {
    const estimate = estimateReplayCost({
      instructionChars: 400,
      stepCount: 3,
      runs: 10,
    });
    expect(estimate.estimatedInputTokens).toBeGreaterThan(0);
    expect(estimate.estimatedUsdRange).toMatch(/^\$\d+\.\d{3} to \$\d+\.\d{3}$/);

    const logs: SafeRouteAuditEntry[] = [];
    const secret = "PRIVATE_POLICY_TEXT_999";
    const res = await handleReplayAgentsRequest(
      { ...BASE_PAYLOAD, instructions: secret },
      "203.0.113.32",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: {
          async runAgentTurn() {
            throw new ProviderNotConfiguredError("missing key");
          },
        },
        logger: (entry) => logs.push(entry),
      },
    );
    expect(res.status).toBe(503);
    expect(JSON.stringify(logs)).not.toContain(secret);
  });
});
