import { describe, expect, it } from "vitest";
import { classifyOrder } from "@/engine/classify";
import {
  MAX_DOMAIN_MONEY_MINOR,
  formatMoney,
} from "@/engine/money";
import {
  MAX_READING_COMBINATIONS,
  evaluateRuleReadings,
} from "@/engine/readings";
import { buildReport } from "@/engine/report";
import {
  type GiveawayRule,
  RuleSchema,
  resolveRuleAmount,
} from "@/engine/rules";
import { evaluateSharedLimit } from "@/engine/shared-limit";
import type { GiveawayInput, OrderInput } from "@/engine/types";
import * as instrumentation from "@/instrumentation";

function makeUnclearRule(idx: number) {
  const id = `UNCLEAR_${idx}`;
  const makeReading = (amountMinor: number, label: string) => ({
    label,
    rule: {
      id,
      source: `SRC_${idx}`,
      type: "credit_used" as const,
      amount: { kind: "fixed" as const, minor: amountMinor },
      event: "COMPLAINT",
      maxUses: 1,
      blockedBy: [],
    },
  });
  return {
    ruleId: id,
    quote: `Rule ${idx} quote`,
    readings: [
      makeReading(1000, "low"),
      makeReading(2000, "mid"),
      makeReading(3000, "high"),
    ],
  };
}

describe("Phase 2: Engine correctness, overflow safety, and Sentry hooks", () => {
  it("evaluates all MAX_READING_COMBINATIONS (16) across 4+ unclear rules instead of dropping to 3", () => {
    const res = evaluateRuleReadings({
      product: { price: 100_000, cost: 50_000 },
      floor: 0,
      events: ["COMPLAINT"],
      maxSteps: 6,
      baseRules: [],
      // 3^4 = 81 > 16: rule 3 hits 16 and sets truncated; rule 4 must still keep 16 combos (not 3!)
      unclearRules: [
        makeUnclearRule(1),
        makeUnclearRule(2),
        makeUnclearRule(3),
        makeUnclearRule(4),
      ],
    });

    expect(res.truncated).toBe(true);
    expect(res.totalEvaluated).toBe(MAX_READING_COMBINATIONS);
    expect(res.outcomes).toHaveLength(MAX_READING_COMBINATIONS);
    for (const outcome of res.outcomes) {
      expect(outcome.chosenReadings).toHaveLength(4);
    }
  });

  it("never rounds fractional percentages up in resolveRuleAmount and rejects >2 decimal places in schema", () => {
    // 12.345% of 100,000 minor units = 12,345 (old Math.round(12.345*100)=1235 wrongly returned 12,350!)
    expect(
      resolveRuleAmount(
        { amount: { kind: "percent", percent: 12.345 } },
        100_000,
      ),
    ).toBe(12_345);

    // 0.004% of 1,000,000 minor units = 40 (old Math.round(0.004*100)=0 wrongly returned 0!)
    expect(
      resolveRuleAmount(
        { amount: { kind: "percent", percent: 0.004 } },
        1_000_000,
      ),
    ).toBe(40);

    // Schema restricts percent to at most 2 decimal places
    const parsedTooManyDecimals = RuleSchema.safeParse({
      id: "PCT_3DEC",
      source: "PROMO",
      type: "discount",
      amount: { kind: "percent", percent: 12.345 },
      event: "ORDER_PLACED",
      maxUses: 1,
      blockedBy: [],
    });
    expect(parsedTooManyDecimals.success).toBe(false);
  });

  it("keeps classifyOrder, buildReport (50,000 rows), and evaluateSharedLimit free of RangeError in formatMoney", () => {
    expect(MAX_DOMAIN_MONEY_MINOR).toBe(100_000_000_000);

    // Schema rejects amounts above MAX_DOMAIN_MONEY_MINOR
    const tooLargeRule = RuleSchema.safeParse({
      id: "HUGE",
      source: "PROMO",
      type: "discount",
      amount: { kind: "fixed", minor: MAX_DOMAIN_MONEY_MINOR + 1 },
      event: "ORDER_PLACED",
      maxUses: 1,
      blockedBy: [],
    });
    expect(tooLargeRule.success).toBe(false);

    // Extreme direct classifyOrder call must never produce unsafe numbers that crash formatMoney
    const extremeOrder: OrderInput = {
      orderId: "O-EXTREME",
      customerId: "C-1",
      orderedAt: "2026-10-01",
      currency: "INR",
      price: 0,
      cost: Number.MAX_SAFE_INTEGER,
      itemReturned: false,
    };
    const extremeClassified = classifyOrder(extremeOrder, [], 100_000);
    expect(() => formatMoney(extremeClassified.profit, "INR")).not.toThrow();
    expect(() =>
      formatMoney(extremeClassified.leakAmount ?? 0, "INR"),
    ).not.toThrow();

    // 50,000 high-value combined-leak orders in buildReport: exact safe sum, no RangeError
    const orders: OrderInput[] = [];
    const giveaways: GiveawayInput[] = [];
    for (let i = 1; i <= 50_000; i += 1) {
      const orderId = `O-${i}`;
      orders.push({
        orderId,
        customerId: `C-${i}`,
        orderedAt: "2026-10-01",
        currency: "USD",
        price: 100_000_000_000,
        cost: 50_000_000_000, // base 50B minor units
        itemReturned: false,
      });
      giveaways.push(
        {
          giveawayId: `G-${i}-1`,
          orderId,
          type: "discount",
          source: "PROMO",
          amount: 40_000_000_000,
          occurredAt: "2026-10-01",
        },
        {
          giveawayId: `G-${i}-2`,
          orderId,
          type: "credit_used",
          source: "SUPPORT",
          amount: 40_000_000_000,
          occurredAt: "2026-10-01",
        },
      );
    }
    // Each order leaks 30B minor units; 50,000 orders leak 1.5e15 minor units (< MAX_SAFE_INTEGER)
    const report = buildReport(orders, giveaways, 0);
    expect(report.summary.COMBINED_LEAK.count).toBe(50_000);
    expect(report.summary.COMBINED_LEAK.leakTotal).toBe(1_500_000_000_000_000);
    expect(() =>
      formatMoney(report.summary.COMBINED_LEAK.leakTotal, "USD"),
    ).not.toThrow();

    // Extreme programmatic evaluateSharedLimit must not overflow formatMoney
    const hugeRules: GiveawayRule[] = [
      {
        id: "R1",
        source: "LATE",
        type: "refund",
        amount: { kind: "fixed", minor: Number.MAX_SAFE_INTEGER },
        event: "DELIVERED_LATE",
        maxUses: 10,
        blockedBy: [],
      },
    ];
    const shared = evaluateSharedLimit({
      product: { price: 0, cost: Number.MAX_SAFE_INTEGER },
      floor: 100_000,
      events: ["DELIVERED_LATE"],
      maxSteps: 1,
      rules: hugeRules,
    });
    expect(() => formatMoney(shared.reserve, "USD")).not.toThrow();
    expect(() => formatMoney(shared.budget, "USD")).not.toThrow();
    expect(() => formatMoney(shared.margin, "USD")).not.toThrow();
  });

  it("exports onRequestError from src/instrumentation.ts", () => {
    expect(typeof instrumentation.onRequestError).toBe("function");
  });
});
