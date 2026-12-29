import { describe, expect, it } from "vitest";
import type { GiveawayRule } from "@/engine/rules";
import {
  MAX_CUSTOM_EXAMPLES,
  evaluateSharedLimit,
  simulateSequenceWithBudget,
} from "@/engine/shared-limit";

const SAMPLE_RULES: GiveawayRule[] = [
  {
    id: "PROMO",
    source: "PROMO",
    type: "discount",
    amount: { kind: "fixed", minor: 10000 },
    event: "ORDER_PLACED",
    maxUses: 1,
    blockedBy: [],
  },
  {
    id: "LATE_DELIVERY",
    source: "LATE_DELIVERY",
    type: "refund",
    amount: { kind: "fixed", minor: 10000 },
    event: "DELIVERED_LATE",
    maxUses: 1,
    blockedBy: [],
  },
  {
    id: "SUPPORT",
    source: "SUPPORT",
    type: "credit_used",
    amount: { kind: "fixed", minor: 10000 },
    event: "COMPLAINT",
    maxUses: 1,
    blockedBy: [],
  },
];

describe("evaluateSharedLimit", () => {
  it("matches Task 2.7 check: reserve 100, budget 150, lowest profit 0, no leak in any order", () => {
    const result = evaluateSharedLimit({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
      maxSteps: 6,
      rules: SAMPLE_RULES,
    });

    expect(result.reserve).toBe(10000);
    expect(result.budget).toBe(15000);
    expect(result.canPreventAllLeaks).toBe(true);
    expect(result.searchWithBudget.status).toBe("NO_LEAK_WITHIN_LIMIT");
    expect(result.searchWithBudget.lowestProfitObserved).toBe(0);

    // Explicitly verify all 6 permutations of the 3 rules have profit === 0 and no leak
    const perms = [
      ["PROMO", "LATE_DELIVERY", "SUPPORT"],
      ["PROMO", "SUPPORT", "LATE_DELIVERY"],
      ["LATE_DELIVERY", "PROMO", "SUPPORT"],
      ["LATE_DELIVERY", "SUPPORT", "PROMO"],
      ["SUPPORT", "PROMO", "LATE_DELIVERY"],
      ["SUPPORT", "LATE_DELIVERY", "PROMO"],
    ];
    for (const seq of perms) {
      const sim = simulateSequenceWithBudget(
        {
          product: { price: 100000, cost: 75000 },
          floor: 0,
          rules: SAMPLE_RULES,
        },
        seq,
        result.budget,
      );
      expect(sim.finalProfit).toBe(0);
      expect(sim.finalProfit).toBeGreaterThanOrEqual(0);
    }

    // Default normal examples (each rule used once alone) are unaffected since 100 <= 150
    expect(result.normalExamples).toHaveLength(3);
    for (const ex of result.normalExamples) {
      expect(ex.anyReduced).toBe(false);
    }
  });

  it("ignores blockedBy when computing reserve (deliberately cautious)", () => {
    const rules: GiveawayRule[] = [
      {
        id: "R1",
        source: "DELIVERY",
        type: "refund",
        amount: { kind: "fixed", minor: 10000 },
        event: "DELIVERED_LATE",
        maxUses: 1,
        blockedBy: ["R2"],
      },
      {
        id: "R2",
        source: "DAMAGE",
        type: "refund",
        amount: { kind: "fixed", minor: 10000 },
        event: "DELIVERED_LATE",
        maxUses: 1,
        blockedBy: ["R1"],
      },
    ];
    const result = evaluateSharedLimit({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["DELIVERED_LATE"],
      maxSteps: 6,
      rules,
    });
    expect(result.reserve).toBe(20000);
    expect(result.budget).toBe(5000);
    expect(result.canPreventAllLeaks).toBe(true);
  });

  it("flags canPreventAllLeaks=false when reserve > base - floor", () => {
    const rules: GiveawayRule[] = [
      {
        id: "REFUND_BIG",
        source: "DELIVERY",
        type: "refund",
        amount: { kind: "fixed", minor: 30000 },
        event: "DELIVERED_LATE",
        maxUses: 1,
        blockedBy: [],
      },
      {
        id: "PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 5000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
      },
    ];
    const result = evaluateSharedLimit({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED", "DELIVERED_LATE"],
      maxSteps: 6,
      rules,
    });
    expect(result.reserve).toBe(30000);
    expect(result.budget).toBe(0);
    expect(result.canPreventAllLeaks).toBe(false);
    expect(result.searchWithBudget.status).toBe("LEAK_FOUND");
  });

  it("shows reduced giveaways in custom normal examples (up to 5 sequences)", () => {
    const result = evaluateSharedLimit({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
      maxSteps: 6,
      rules: SAMPLE_RULES,
      customExamples: [
        { name: "Promo then support credit", ruleIds: ["PROMO", "SUPPORT"] },
      ],
    });

    expect(MAX_CUSTOM_EXAMPLES).toBe(5);
    expect(result.customExamples).toHaveLength(1);
    const ex = result.customExamples[0]!;
    expect(ex.anyReduced).toBe(true);
    expect(ex.steps[0]?.actualAmount).toBe(10000);
    expect(ex.steps[0]?.reducedBy).toBe(0);
    expect(ex.steps[1]?.nominalAmount).toBe(10000);
    expect(ex.steps[1]?.actualAmount).toBe(5000);
    expect(ex.steps[1]?.reducedBy).toBe(5000);
  });

  it("respects rule.mustBePaid override on refund and non-refund rules", () => {
    const rules: GiveawayRule[] = [
      {
        id: "FLEX_REFUND",
        source: "LATE",
        type: "refund",
        amount: { kind: "fixed", minor: 10000 },
        event: "DELIVERED_LATE",
        maxUses: 1,
        blockedBy: [],
        mustBePaid: false,
      },
      {
        id: "CONTRACT_CREDIT",
        source: "VIP",
        type: "credit_used",
        amount: { kind: "fixed", minor: 8000 },
        event: "COMPLAINT",
        maxUses: 1,
        blockedBy: [],
        mustBePaid: true,
      },
    ];
    const result = evaluateSharedLimit({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["DELIVERED_LATE", "COMPLAINT"],
      maxSteps: 6,
      rules,
    });
    expect(result.reserve).toBe(8000);
    expect(result.budget).toBe(17000);
  });

  it("reserves full amount multiplied by maxUses for must-be-paid refund rules (maxUses 2 and 3)", () => {
    const refundMax2: GiveawayRule[] = [
      {
        id: "LATE_REFUND_2",
        source: "LATE_DELIVERY",
        type: "refund",
        amount: { kind: "fixed", minor: 8_000 },
        event: "DELIVERED_LATE",
        maxUses: 2,
        blockedBy: [],
      },
      {
        id: "PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 10_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
      },
    ];
    const res2 = evaluateSharedLimit({
      product: { price: 100_000, cost: 75_000 }, // base = 25,000
      floor: 0,
      events: ["ORDER_PLACED", "DELIVERED_LATE"],
      maxSteps: 6,
      rules: refundMax2,
    });
    expect(res2.reserve).toBe(16_000); // 8,000 * 2
    expect(res2.budget).toBe(9_000); // 25,000 - 16,000
    expect(res2.canPreventAllLeaks).toBe(true);
    expect(res2.searchWithBudget.status).toBe("NO_LEAK_WITHIN_LIMIT");
    expect(res2.searchWithBudget.lowestProfitObserved).toBe(0);

    const refundMax3: GiveawayRule[] = [
      {
        id: "LATE_REFUND_3",
        source: "LATE_DELIVERY",
        type: "refund",
        amount: { kind: "fixed", minor: 7_000 },
        event: "DELIVERED_LATE",
        maxUses: 3,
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
    const res3 = evaluateSharedLimit({
      product: { price: 100_000, cost: 75_000 }, // base = 25,000
      floor: 0,
      events: ["DELIVERED_LATE", "COMPLAINT"],
      maxSteps: 6,
      rules: refundMax3,
    });
    expect(res3.reserve).toBe(21_000); // 7,000 * 3
    expect(res3.budget).toBe(4_000); // 25,000 - 21,000
    expect(res3.canPreventAllLeaks).toBe(true);
    expect(res3.searchWithBudget.status).toBe("NO_LEAK_WITHIN_LIMIT");
    expect(res3.searchWithBudget.lowestProfitObserved).toBe(0);
  });
});
