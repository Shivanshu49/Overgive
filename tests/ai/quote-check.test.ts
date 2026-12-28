import { describe, expect, it } from "vitest";
import { verifyExtractedQuotes } from "@/ai/quote-check";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import { createMemoryRateLimiter } from "@/ai/rate-limit";

describe("Stage 3.3 quote check", () => {
  it("accepts rules whose exact quote appears in the source text and rejects hallucinated quotes", () => {
    const sourceText =
      "Give 100 discount on first order.\r\nBe friendly in every message.";

    const checked = verifyExtractedQuotes(sourceText, {
      rules: [
        {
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
      unparsed: ["Be friendly in every message."],
    });

    expect(checked.accepted).toHaveLength(1);
    expect(checked.accepted[0]?.rule.id).toBe("PROMO_1");
    expect(checked.rejected).toHaveLength(1);
    expect(checked.rejected[0]?.rule.id).toBe("HALLUCINATED");
    expect(checked.rejected[0]?.reason).toContain("quote");
  });

  it("enforces quote check inside /api/extract-rules response", async () => {
    const res = await handleExtractRulesRequest(
      {
        instructions: "Offer 100 promo discount on orders.",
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
      expect(res.body.rejectedRules.map((r) => r.rule.id)).toEqual(["FAKE"]);
    }
  });
});
