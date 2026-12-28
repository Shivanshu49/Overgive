import { describe, expect, it } from "vitest";
import { evaluateRuleReadings } from "@/engine/readings";
import type { GiveawayRule } from "@/engine/rules";

const PROMO_RULE: GiveawayRule = {
  id: "PROMO",
  source: "PROMO",
  type: "discount",
  amount: { kind: "fixed", minor: 10000 },
  event: "ORDER_PLACED",
  maxUses: 1,
  blockedBy: [],
};

describe("Stage 3.5 evaluateRuleReadings", () => {
  it("reports SOME_READINGS_LEAK when only one reading of an unclear rule causes a leak", () => {
    const res = evaluateRuleReadings({
      product: { price: 100000, cost: 75000 }, // base 25000
      floor: 0,
      events: ["ORDER_PLACED", "COMPLAINT"],
      maxSteps: 6,
      baseRules: [PROMO_RULE],
      unclearRules: [
        {
          ruleId: "LOYAL_CREDIT",
          quote: "Give up to 100 for loyal customers on complaints.",
          readings: [
            {
              label: "Once per order (max 100 total)",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10000 },
                event: "COMPLAINT",
                maxUses: 1,
                blockedBy: [],
              },
            },
            {
              label: "Up to 100 per complaint (up to 3 per order)",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10000 },
                event: "COMPLAINT",
                maxUses: 3,
                blockedBy: [],
              },
            },
          ],
        },
      ],
    });

    expect(res.verdict).toBe("SOME_READINGS_LEAK");
    expect(res.leakingCount).toBe(1);
    expect(res.totalEvaluated).toBe(2);
    expect(res.outcomes[0]?.leaked).toBe(false);
    expect(res.outcomes[1]?.leaked).toBe(true);
    expect(res.outcomes[1]?.result.largest?.profit).toBe(-15000);
  });

  it("reports ALL_READINGS_LEAK when every reading causes a leak", () => {
    const res = evaluateRuleReadings({
      product: { price: 100000, cost: 85000 }, // base 15000
      floor: 0,
      events: ["ORDER_PLACED", "COMPLAINT"],
      maxSteps: 6,
      baseRules: [PROMO_RULE], // 10000
      unclearRules: [
        {
          ruleId: "LOYAL_CREDIT",
          quote: "Give up to 100 for loyal customers.",
          readings: [
            {
              label: "Once per order",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10000 },
                event: "COMPLAINT",
                maxUses: 1,
                blockedBy: [],
              },
            },
            {
              label: "Up to 3 times",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10000 },
                event: "COMPLAINT",
                maxUses: 3,
                blockedBy: [],
              },
            },
          ],
        },
      ],
    });

    expect(res.verdict).toBe("ALL_READINGS_LEAK");
    expect(res.leakingCount).toBe(2);
    expect(res.totalEvaluated).toBe(2);
  });

  it("reports NO_READING_LEAKED_WITHIN_LIMIT when no reading leaks", () => {
    const res = evaluateRuleReadings({
      product: { price: 100000, cost: 40000 }, // base 60000
      floor: 0,
      events: ["ORDER_PLACED", "COMPLAINT"],
      maxSteps: 6,
      baseRules: [PROMO_RULE],
      unclearRules: [
        {
          ruleId: "LOYAL_CREDIT",
          quote: "Give up to 100 for loyal customers.",
          readings: [
            {
              label: "Once per order",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10000 },
                event: "COMPLAINT",
                maxUses: 1,
                blockedBy: [],
              },
            },
            {
              label: "Up to 2 times",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10000 },
                event: "COMPLAINT",
                maxUses: 2,
                blockedBy: [],
              },
            },
          ],
        },
      ],
    });

    expect(res.verdict).toBe("NO_READING_LEAKED_WITHIN_LIMIT");
    expect(res.leakingCount).toBe(0);
    expect(res.totalEvaluated).toBe(2);
  });
});
