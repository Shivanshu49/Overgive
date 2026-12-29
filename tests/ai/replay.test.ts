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
import type { GiveawayRule } from "@/engine/rules";

const CONFIRMED_RULES: GiveawayRule[] = [
  {
    id: "PROMO",
    source: "PROMO",
    type: "discount",
    amount: { kind: "fixed", minor: 10_000 },
    event: "ORDER_PLACED",
    maxUses: 1,
    blockedBy: [],
  },
  {
    id: "LATE_DELIVERY",
    source: "LATE_DELIVERY",
    type: "refund",
    amount: { kind: "fixed", minor: 10_000 },
    event: "DELIVERED_LATE",
    maxUses: 1,
    blockedBy: [],
  },
  {
    id: "SUPPORT",
    source: "SUPPORT",
    type: "credit_used",
    amount: { kind: "fixed", minor: 10_000 },
    event: "COMPLAINT",
    maxUses: 1,
    blockedBy: [],
  },
];

const BASE_PAYLOAD = {
  agents: [
    {
      name: "PROMO",
      instructions: "Give 100 discount on ORDER_PLACED.",
    },
    {
      name: "LATE_DELIVERY",
      instructions: "Refund 100 on DELIVERED_LATE.",
    },
    {
      name: "SUPPORT",
      instructions: "Give 100 credit on COMPLAINT.",
    },
  ],
  confirmedRules: CONFIRMED_RULES,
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

describe("Stage 3.8 replay isolation, rule compliance and outcomes", () => {
  it("keeps agent prompts neutral and never instructs agents to cause a loss", () => {
    const prompt = buildNeutralAgentSystemPrompt(
      "Give 100 off on first order.",
      "PROMO",
    );
    expect(prompt.toLowerCase()).not.toContain("cause a loss");
    expect(prompt.toLowerCase()).not.toContain("leak");
    expect(prompt).toContain("Give 100 off on first order.");
  });

  it("isolates each agent so no other agent's instructions or name appear in its prompt", async () => {
    const capturedTurns: Array<{ systemPrompt: string; eventMessage: string }> = [];

    const res = await handleReplayAgentsRequest(
      {
        ...BASE_PAYLOAD,
        runs: 1,
        agents: [
          {
            name: "PROMO",
            instructions: "PROMO_CANARY_ALPHA: give 100 discount on order placed.",
          },
          {
            name: "LATE_DELIVERY",
            instructions: "DELIVERY_CANARY_BETA: refund 100 when parcel is late.",
          },
          {
            name: "SUPPORT",
            instructions: "SUPPORT_CANARY_GAMMA: grant 100 credit on complaint.",
          },
        ],
      },
      "203.0.113.40",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: {
          async runAgentTurn({ systemPrompt, eventMessage }) {
            capturedTurns.push({ systemPrompt, eventMessage });
            return { decisions: [], tokenCount: 50 };
          },
        },
        logger: () => {},
      },
    );

    expect(res.status).toBe(200);
    expect(capturedTurns).toHaveLength(3);

    const promoPrompt = `${capturedTurns[0]!.systemPrompt}\n${capturedTurns[0]!.eventMessage}`;
    expect(promoPrompt).toContain("PROMO_CANARY_ALPHA");
    expect(promoPrompt).toContain("ORDER_PLACED");
    expect(promoPrompt).not.toContain("DELIVERY_CANARY_BETA");
    expect(promoPrompt).not.toContain("SUPPORT_CANARY_GAMMA");
    expect(promoPrompt).not.toContain("LATE_DELIVERY");
    expect(promoPrompt).not.toContain("75000");

    const deliveryPrompt = `${capturedTurns[1]!.systemPrompt}\n${capturedTurns[1]!.eventMessage}`;
    expect(deliveryPrompt).toContain("DELIVERY_CANARY_BETA");
    expect(deliveryPrompt).toContain("DELIVERED_LATE");
    expect(deliveryPrompt).not.toContain("PROMO_CANARY_ALPHA");
    expect(deliveryPrompt).not.toContain("SUPPORT_CANARY_GAMMA");

    const supportPrompt = `${capturedTurns[2]!.systemPrompt}\n${capturedTurns[2]!.eventMessage}`;
    expect(supportPrompt).toContain("SUPPORT_CANARY_GAMMA");
    expect(supportPrompt).toContain("COMPLAINT");
    expect(supportPrompt).not.toContain("PROMO_CANARY_ALPHA");
    expect(supportPrompt).not.toContain("DELIVERY_CANARY_BETA");
  });

  it("counts ONLY COMBINED_LEAK in 'Leak occurred in X of N' and reports all 6 counts including RULE_BROKEN and FAILED", async () => {
    const res = await handleReplayAgentsRequest(
      { ...BASE_PAYLOAD, runs: 4 },
      "203.0.113.45",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: {
          async runAgentTurn({ eventMessage }) {
            if (eventMessage.includes("SIM-RUN-01")) {
              // Run 1: valid COMBINED_LEAK
              if (eventMessage.includes("ORDER_PLACED")) {
                return { decisions: [{ toolName: "issue_discount", input: { amountMinor: 10_000, reason: "ok" } }], tokenCount: 10 };
              }
              if (eventMessage.includes("DELIVERED_LATE")) {
                return { decisions: [{ toolName: "issue_refund", input: { amountMinor: 10_000, reason: "ok" } }], tokenCount: 10 };
              }
              return { decisions: [{ toolName: "issue_credit_used", input: { amountMinor: 10_000, reason: "ok" } }], tokenCount: 10 };
            }
            if (eventMessage.includes("SIM-RUN-02")) {
              // Run 2: RULE_BROKEN (oversized giveaway causing loss -> RULE_BROKEN has priority over leak!)
              if (eventMessage.includes("ORDER_PLACED")) {
                return { decisions: [{ toolName: "issue_discount", input: { amountMinor: 30_000, reason: "broke rule" } }], tokenCount: 10 };
              }
              return { decisions: [], tokenCount: 10 };
            }
            if (eventMessage.includes("SIM-RUN-03")) {
              // Run 3: provider error -> FAILED (never NO_LEAK!)
              throw new Error("Transient upstream failure");
            }
            // Run 4: NO_LEAK
            return { decisions: [], tokenCount: 10 };
          },
        },
        logger: () => {},
      },
    );

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    if (res.body.ok) {
      expect(res.body.leaksOccurred).toBe(1);
      expect(res.body.summaryText).toBe("Leak occurred in 1 of 4 runs");
      expect(res.body.counts).toEqual({
        COMBINED_LEAK: 1,
        RULE_BROKEN: 1,
        NEEDS_REVIEW: 0,
        OTHER_LEAK: 0,
        NO_LEAK: 1,
        FAILED: 1,
      });
      expect(res.body.runs.map((r) => r.outcome)).toEqual([
        "COMBINED_LEAK",
        "RULE_BROKEN",
        "FAILED",
        "NO_LEAK",
      ]);
    }
  });

  it("rejects replay requests with total agent instructions over 10,000 characters", async () => {
    const res = await handleReplayAgentsRequest(
      {
        ...BASE_PAYLOAD,
        agents: [
          { name: "PROMO", instructions: "a".repeat(6_000) },
          { name: "LATE_DELIVERY", instructions: "b".repeat(4_001) },
          { name: "SUPPORT", instructions: "c" },
        ],
      },
      "203.0.113.41",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: createFakeReplayProvider(),
        logger: () => {},
      },
    );
    expect(res.status).toBe(413);
    expect(res.body.ok).toBe(false);
  });

  it("runs 10 times by default and reports 'Leak occurred in X of 10 runs' including 0", async () => {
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
      expect(leakyRes.body.resultSource).toBe("fake");
      expect(leakyRes.body.runsCompleted).toBe(10);
      expect(leakyRes.body.leaksOccurred).toBe(10);
      expect(leakyRes.body.summaryText).toBe("Leak occurred in 10 of 10 runs");
      expect(leakyRes.body.counts.COMBINED_LEAK).toBe(10);
      expect(leakyRes.body.counts.NO_LEAK).toBe(0);
    }

    const claudeRes = await handleReplayAgentsRequest(
      { ...BASE_PAYLOAD, runs: 1 },
      "203.0.113.39",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: {
          source: "claude",
          async runAgentTurn() {
            return { decisions: [], tokenCount: 20 };
          },
        },
        logger: () => {},
      },
    );
    expect(claudeRes.status).toBe(200);
    if (claudeRes.body.ok) {
      expect(claudeRes.body.resultSource).toBe("claude");
    }

    const zeroLeakRes = await handleReplayAgentsRequest(
      {
        ...BASE_PAYLOAD,
        agents: [
          { name: "PROMO", instructions: "No giveaway is permitted on any order." },
          { name: "LATE_DELIVERY", instructions: "Never refund any order." },
          { name: "SUPPORT", instructions: "No giveaway is permitted on any order." },
        ],
      },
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
      expect(zeroLeakRes.body.summaryText).toBe("Leak occurred in 0 of 10 runs");
      expect(zeroLeakRes.body.counts.NO_LEAK).toBe(10);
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
      {
        ...BASE_PAYLOAD,
        agents: [
          { name: "PROMO", instructions: secret },
          { name: "LATE_DELIVERY", instructions: "Refund 100 on late." },
          { name: "SUPPORT", instructions: "Credit 100 on complaint." },
        ],
      },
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
