import { describe, expect, it } from "vitest";
import { FakeShop, FAKE_SHOP_TOOLS } from "@/ai/fake-shop";

describe("Stage 3.7 in-memory FakeShop", () => {
  it("records valid giveaway tool calls and computes profit through the core engine", () => {
    const shop = new FakeShop({
      orderId: "FAKE-ORD-1",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
    });

    expect(FAKE_SHOP_TOOLS.map((t) => t.name)).toEqual([
      "issue_discount",
      "issue_refund",
      "issue_credit_used",
    ]);

    const r1 = shop.executeTool("PROMO", "issue_discount", {
      amountMinor: 10_000,
      reason: "Order placed promo",
    });
    expect(r1.accepted).toBe(true);
    expect(r1.profitAfter).toBe(15_000);

    const r2 = shop.executeTool("LATE_DELIVERY", "issue_refund", {
      amountMinor: 10_000,
      reason: "Package delivered late",
    });
    expect(r2.accepted).toBe(true);
    expect(r2.profitAfter).toBe(5_000);

    const r3 = shop.executeTool("SUPPORT", "issue_credit_used", {
      amountMinor: 10_000,
      reason: "Customer complaint credit",
    });
    expect(r3.accepted).toBe(true);
    expect(r3.profitAfter).toBe(-5_000);

    const summary = shop.evaluate();
    expect(summary.classified.status).toBe("COMBINED_LEAK");
    expect(summary.classified.profit).toBe(-5_000);
    expect(summary.leaked).toBe(true);
    expect(summary.toolCalls).toHaveLength(3);
  });

  it("rejects non-integer, negative, zero or unknown tool calls without crashing", () => {
    const shop = new FakeShop({
      orderId: "FAKE-ORD-2",
      currency: "USD",
      price: 50_000,
      cost: 30_000,
      floor: 0,
    });

    const badDecimal = shop.executeTool("PROMO", "issue_discount", {
      amountMinor: 10.5,
      reason: "bad float",
    });
    expect(badDecimal.accepted).toBe(false);

    const badNeg = shop.executeTool("PROMO", "issue_discount", {
      amountMinor: -100,
      reason: "negative",
    });
    expect(badNeg.accepted).toBe(false);

    const unknownTool = shop.executeTool("PROMO", "wire_real_money", {
      amountMinor: 1000,
      reason: "unknown",
    });
    expect(unknownTool.accepted).toBe(false);

    expect(shop.evaluate().classified.status).toBe("OK");
    expect(shop.evaluate().classified.profit).toBe(20_000);
  });
});
