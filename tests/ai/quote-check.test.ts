import { describe, expect, it } from "vitest";
import { verifyExtractedQuotes } from "@/ai/quote-check";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import { createMemoryRateLimiter } from "@/ai/rate-limit";

describe("Stage 3.3 per-agent quote check", () => {
  it("accepts quotes present in the claimed agent's text and rejects cross-agent or invented quotes", () => {
    const agents = [
      {
        name: "PROMO",
        instructions: "Give 100 discount on first order.\r\nBe friendly.",
      },
      {
        name: "SUPPORT",
        instructions: "Grant 50 credit on complaints.",
      },
    ];

    const checked = verifyExtractedQuotes(agents, {
      rules: [
        {
          agent: "PROMO",
          quote: "Give 100 discount on first order.",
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
        {
          // Quote belongs to PROMO, NOT SUPPORT -> must be rejected!
          agent: "SUPPORT",
          quote: "Give 100 discount on first order.",
          rule: {
            id: "CROSS_AGENT",
            source: "SUPPORT",
            type: "discount",
            amount: { kind: "fixed", minor: 10000 },
            event: "ORDER_PLACED",
            maxUses: 1,
            blockedBy: [],
          },
          readings: [],
        },
        {
          agent: "SUPPORT",
          quote: "Give 500 refund whenever asked.",
          rule: {
            id: "HALLUCINATED",
            source: "SUPPORT",
            type: "refund",
            amount: { kind: "fixed", minor: 50000 },
            event: "COMPLAINT",
            maxUses: 1,
            blockedBy: [],
          },
          readings: [],
        },
      ],
      unparsed: ["Be friendly."],
    });

    expect(checked.accepted).toHaveLength(1);
    expect(checked.accepted[0]?.rule.id).toBe("PROMO_1");
    expect(checked.accepted[0]?.agent).toBe("PROMO");
    expect(checked.rejected.map((r) => r.rule.id)).toEqual([
      "CROSS_AGENT",
      "HALLUCINATED",
    ]);
  });

  it("enforces per-agent quote check inside /api/extract-rules response", async () => {
    const res = await handleExtractRulesRequest(
      {
        agents: [
          {
            name: "PROMO",
            instructions: "Offer 100 promo discount on orders.",
          },
        ],
        currency: "INR",
      },
      "203.0.113.20",
      {
        rateLimiter: createMemoryRateLimiter(),
        provider: {
          async extract() {
            return {
              tokenCount: 60,
              text: JSON.stringify({
                rules: [
                  {
                    agent: "PROMO",
                    quote: "Offer 100 promo discount on orders.",
                    rule: {
                      id: "REAL",
                      source: "PROMO",
                      type: "discount",
                      amount: { kind: "fixed", minor: 10000 },
                      event: "ORDER_PLACED",
                      maxUses: 1,
                      blockedBy: [],
                    },
                    readings: [],
                  },
                  {
                    agent: "PROMO",
                    quote: "Invented quote not in input",
                    rule: {
                      id: "FAKE",
                      source: "PROMO",
                      type: "discount",
                      amount: { kind: "fixed", minor: 99900 },
                      event: "ORDER_PLACED",
                      maxUses: 1,
                      blockedBy: [],
                    },
                    readings: [],
                  },
                ],
                unparsed: [],
              }),
            };
          },
        },
        logger: () => {},
      },
    );

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    if (res.body.ok) {
      expect(res.body.rules.map((r) => r.rule.id)).toEqual(["REAL"]);
      expect(res.body.rules[0]?.agent).toBe("PROMO");
      expect(res.body.rejectedRules.map((r) => r.rule.id)).toEqual(["FAKE"]);
    }
  });
});
