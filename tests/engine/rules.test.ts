import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LossPathInputSchema,
  RuleSchema,
  TestProductSchema,
  isRuleMustBePaid,
  resolveRuleAmount,
} from "@/engine/rules";

describe("Rule and TestProduct Zod schemas", () => {
  it("validates every case in fixtures/stage3/cases.json", () => {
    const filePath = path.resolve(
      import.meta.dirname,
      "../../fixtures/stage3/cases.json",
    );
    const data = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
      cases: Array<Record<string, unknown>>;
    };

    for (const c of data.cases) {
      const parsed = LossPathInputSchema.safeParse({
        product: c.product,
        floor: c.floor,
        events: c.events,
        maxSteps: c.maxSteps,
        rules: c.rules,
      });
      expect(parsed.success, `Case "${String(c.name)}" should parse`).toBe(true);
    }
  });

  it("rejects non-integer minor amounts, out-of-range maxUses and duplicate rule IDs", () => {
    expect(
      TestProductSchema.safeParse({ price: 100.5, cost: 50 }).success,
    ).toBe(false);
    expect(
      TestProductSchema.safeParse({ price: -1, cost: 50 }).success,
    ).toBe(false);

    expect(
      RuleSchema.safeParse({
        id: "R1",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 1000 },
        event: "ORDER_PLACED",
        maxUses: 11,
        blockedBy: [],
      }).success,
    ).toBe(false);

    expect(
      RuleSchema.safeParse({
        id: "R1",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 0 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
      }).success,
    ).toBe(false);

    expect(
      LossPathInputSchema.safeParse({
        product: { price: 10000, cost: 5000 },
        floor: 0,
        events: ["ORDER_PLACED"],
        maxSteps: 6,
        rules: [
          {
            id: "DUP",
            source: "A",
            type: "discount",
            amount: { kind: "fixed", minor: 100 },
            event: "ORDER_PLACED",
            maxUses: 1,
            blockedBy: [],
          },
          {
            id: "DUP",
            source: "B",
            type: "discount",
            amount: { kind: "fixed", minor: 200 },
            event: "ORDER_PLACED",
            maxUses: 1,
            blockedBy: [],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("defaults mustBePaid to true for refunds and false for other types (D-29)", () => {
    const refundRule = RuleSchema.parse({
      id: "LATE",
      source: "LATE_DELIVERY",
      type: "refund",
      amount: { kind: "fixed", minor: 10000 },
      event: "DELIVERED_LATE",
      maxUses: 1,
      blockedBy: [],
    });
    const discountRule = RuleSchema.parse({
      id: "PROMO",
      source: "PROMO",
      type: "discount",
      amount: { kind: "fixed", minor: 10000 },
      event: "ORDER_PLACED",
      maxUses: 1,
      blockedBy: [],
    });
    const overrideRefund = RuleSchema.parse({
      ...refundRule,
      mustBePaid: false,
    });
    const overrideDiscount = RuleSchema.parse({
      ...discountRule,
      mustBePaid: true,
    });

    expect(isRuleMustBePaid(refundRule)).toBe(true);
    expect(isRuleMustBePaid(discountRule)).toBe(false);
    expect(isRuleMustBePaid(overrideRefund)).toBe(false);
    expect(isRuleMustBePaid(overrideDiscount)).toBe(true);
  });

  it("computes percent amounts rounded down to minor units with optional maxMinor cap", () => {
    const pctRule = RuleSchema.parse({
      id: "P1",
      source: "PROMO",
      type: "discount",
      amount: { kind: "percent", percent: 20, maxMinor: 15000 },
      event: "ORDER_PLACED",
      maxUses: 1,
      blockedBy: [],
    });
    expect(resolveRuleAmount(pctRule, 100000)).toBe(15000);
    expect(resolveRuleAmount(pctRule, 50000)).toBe(10000);

    const roundingRule = RuleSchema.parse({
      id: "P2",
      source: "PROMO",
      type: "discount",
      amount: { kind: "percent", percent: 10 },
      event: "ORDER_PLACED",
      maxUses: 1,
      blockedBy: [],
    });
    // 10% of 9999 minor units = 999.9 -> rounds down to 999
    expect(resolveRuleAmount(roundingRule, 9999)).toBe(999);
  });
});
