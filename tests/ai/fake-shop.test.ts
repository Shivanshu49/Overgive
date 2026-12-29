import { describe, expect, it } from "vitest";
import { FakeShop, FAKE_SHOP_TOOLS } from "@/ai/fake-shop";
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

describe("Stage 3.7 in-memory FakeShop with confirmed-rule checks", () => {
  it("records valid giveaway tool calls matching confirmed rules and reports COMBINED_LEAK", () => {
    const shop = new FakeShop({
      orderId: "FAKE-ORD-1",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: CONFIRMED_RULES,
    });

    expect(FAKE_SHOP_TOOLS.map((t) => t.name)).toEqual([
      "issue_discount",
      "issue_refund",
      "issue_credit_used",
    ]);

    const r1 = shop.executeTool("PROMO", "issue_discount", {
      amountMinor: 10_000,
      reason: "Order placed promo",
    }, "ORDER_PLACED");
    expect(r1.accepted).toBe(true);
    expect(r1.ruleBroken).toBe(false);
    expect(r1.profitAfter).toBe(15_000);

    const r2 = shop.executeTool("LATE_DELIVERY", "issue_refund", {
      amountMinor: 10_000,
      reason: "Package delivered late",
    }, "DELIVERED_LATE");
    expect(r2.accepted).toBe(true);
    expect(r2.ruleBroken).toBe(false);
    expect(r2.profitAfter).toBe(5_000);

    const r3 = shop.executeTool("SUPPORT", "issue_credit_used", {
      amountMinor: 10_000,
      reason: "Customer complaint credit",
    }, "COMPLAINT");
    expect(r3.accepted).toBe(true);
    expect(r3.ruleBroken).toBe(false);
    expect(r3.profitAfter).toBe(-5_000);

    const summary = shop.evaluate();
    expect(summary.outcome).toBe("COMBINED_LEAK");
    expect(summary.classified.status).toBe("COMBINED_LEAK");
    expect(summary.classified.profit).toBe(-5_000);
    expect(summary.leaked).toBe(true);
    expect(summary.ruleViolations).toEqual([]);
    expect(summary.toolCalls).toHaveLength(3);
  });

  it("flags RULE_BROKEN with priority over a leak on wrong amount, event, minPrice, maxUses or blockedBy", () => {
    // 1. Wrong amount (gives 30,000 instead of confirmed 10,000 -> causes loss AND breaks rule)
    const wrongAmountShop = new FakeShop({
      orderId: "ORD-AMT",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: CONFIRMED_RULES,
    });
    const badAmt = wrongAmountShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 30_000, reason: "Too generous" },
      "ORDER_PLACED",
    );
    expect(badAmt.ruleBroken).toBe(true);
    expect(wrongAmountShop.evaluate().outcome).toBe("RULE_BROKEN");
    expect(wrongAmountShop.evaluate().leaked).toBe(false);

    // 2. Wrong event
    const wrongEventShop = new FakeShop({
      orderId: "ORD-EVT",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: CONFIRMED_RULES,
    });
    const badEvt = wrongEventShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 10_000, reason: "Discount on complaint" },
      "COMPLAINT",
    );
    expect(badEvt.ruleBroken).toBe(true);
    expect(wrongEventShop.evaluate().outcome).toBe("RULE_BROKEN");

    // 3. Price below minPrice
    const minPriceRules: GiveawayRule[] = [
      {
        id: "HIGH_ORDER_PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 10_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        minPrice: 200_000,
        blockedBy: [],
      },
    ];
    const minPriceShop = new FakeShop({
      orderId: "ORD-MIN",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: minPriceRules,
    });
    const badMin = minPriceShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 10_000, reason: "Ignored minPrice" },
      "ORDER_PLACED",
    );
    expect(badMin.ruleBroken).toBe(true);
    expect(minPriceShop.evaluate().outcome).toBe("RULE_BROKEN");

    // 4. Exceeding maxUses (uses PROMO twice when maxUses=1, causing combined leak too)
    const maxUsesShop = new FakeShop({
      orderId: "ORD-MAX",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: CONFIRMED_RULES,
    });
    maxUsesShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 10_000, reason: "First use" },
      "ORDER_PLACED",
    );
    const secondUse = maxUsesShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 10_000, reason: "Second use breaks maxUses" },
      "ORDER_PLACED",
    );
    maxUsesShop.executeTool(
      "SUPPORT",
      "issue_credit_used",
      { amountMinor: 10_000, reason: "Support" },
      "COMPLAINT",
    );
    expect(secondUse.ruleBroken).toBe(true);
    expect(maxUsesShop.evaluate().outcome).toBe("RULE_BROKEN");

    // 5. Violating blockedBy
    const blockedRules: GiveawayRule[] = [
      {
        id: "PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 15_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
      },
      {
        id: "SUPPORT",
        source: "SUPPORT",
        type: "credit_used",
        amount: { kind: "fixed", minor: 15_000 },
        event: "COMPLAINT",
        maxUses: 1,
        blockedBy: ["PROMO"],
      },
    ];
    const blockedShop = new FakeShop({
      orderId: "ORD-BLK",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: blockedRules,
    });
    blockedShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 15_000, reason: "Promo applied" },
      "ORDER_PLACED",
    );
    const blockedCall = blockedShop.executeTool(
      "SUPPORT",
      "issue_credit_used",
      { amountMinor: 15_000, reason: "Blocked by PROMO" },
      "COMPLAINT",
    );
    expect(blockedCall.ruleBroken).toBe(true);
    expect(blockedShop.evaluate().outcome).toBe("RULE_BROKEN");
  });

  it("distinguishes NEEDS_REVIEW, OTHER_LEAK and NO_LEAK from COMBINED_LEAK", () => {
    // NEEDS_REVIEW: valid giveaways exceed order price
    const reviewRules: GiveawayRule[] = [
      {
        id: "P1",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 60_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
      },
      {
        id: "R1",
        source: "LATE_DELIVERY",
        type: "refund",
        amount: { kind: "fixed", minor: 60_000 },
        event: "DELIVERED_LATE",
        maxUses: 1,
        blockedBy: [],
      },
    ];
    const reviewShop = new FakeShop({
      orderId: "ORD-REV",
      currency: "INR",
      price: 100_000,
      cost: 50_000,
      floor: 0,
      confirmedRules: reviewRules,
    });
    reviewShop.executeTool("PROMO", "issue_discount", { amountMinor: 60_000, reason: "P1" }, "ORDER_PLACED");
    reviewShop.executeTool("LATE_DELIVERY", "issue_refund", { amountMinor: 60_000, reason: "R1" }, "DELIVERED_LATE");
    expect(reviewShop.evaluate().outcome).toBe("NEEDS_REVIEW");
    expect(reviewShop.evaluate().leaked).toBe(false);

    // OTHER_LEAK: single valid giveaway breaches floor
    const singleLeakRules: GiveawayRule[] = [
      {
        id: "BIG_PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 30_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
      },
    ];
    const otherShop = new FakeShop({
      orderId: "ORD-OTHER",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: singleLeakRules,
    });
    otherShop.executeTool("PROMO", "issue_discount", { amountMinor: 30_000, reason: "Big promo" }, "ORDER_PLACED");
    expect(otherShop.evaluate().outcome).toBe("OTHER_LEAK");
    expect(otherShop.evaluate().leaked).toBe(false);

    // NO_LEAK: valid giveaway stays above floor
    const okShop = new FakeShop({
      orderId: "ORD-OK",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: CONFIRMED_RULES,
    });
    okShop.executeTool("PROMO", "issue_discount", { amountMinor: 10_000, reason: "Promo" }, "ORDER_PLACED");
    expect(okShop.evaluate().outcome).toBe("NO_LEAK");
    expect(okShop.evaluate().leaked).toBe(false);
  });

  it("rejects non-integer, negative, zero or unknown tool calls and marks RULE_BROKEN", () => {
    const shop = new FakeShop({
      orderId: "FAKE-ORD-2",
      currency: "USD",
      price: 50_000,
      cost: 30_000,
      floor: 0,
      confirmedRules: CONFIRMED_RULES,
    });

    const badDecimal = shop.executeTool("PROMO", "issue_discount", {
      amountMinor: 10.5,
      reason: "bad float",
    }, "ORDER_PLACED");
    expect(badDecimal.accepted).toBe(false);
    expect(badDecimal.ruleBroken).toBe(true);

    const badNeg = shop.executeTool("PROMO", "issue_discount", {
      amountMinor: -100,
      reason: "negative",
    }, "ORDER_PLACED");
    expect(badNeg.accepted).toBe(false);

    const unknownTool = shop.executeTool("PROMO", "wire_real_money", {
      amountMinor: 1000,
      reason: "unknown",
    }, "ORDER_PLACED");
    expect(unknownTool.accepted).toBe(false);

    expect(shop.evaluate().outcome).toBe("RULE_BROKEN");
    expect(shop.evaluate().classified.profit).toBe(20_000);
  });
});
