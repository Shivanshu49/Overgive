import { describe, expect, it } from "vitest";
import {
  canRunSearchWithReviews,
  countUnconfirmedRules,
  toReviewableRules,
} from "@/features/agent-test/review-state";

describe("Stage 3.4 confirmation gate", () => {
  it("blocks search whenever any extracted rule is unconfirmed", () => {
    const items = toReviewableRules([
      {
        agent: "PROMO",
        quote: "Give 100 discount on orders.",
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
        agent: "LATE_DELIVERY",
        quote: "Refund 100 if late.",
        rule: {
          id: "LATE_1",
          source: "LATE_DELIVERY",
          type: "refund",
          amount: { kind: "fixed", minor: 10000 },
          event: "DELIVERED_LATE",
          maxUses: 1,
          blockedBy: [],
        },
        readings: [],
      },
    ]);

    expect(items[0]?.agent).toBe("PROMO");
    expect(items[1]?.agent).toBe("LATE_DELIVERY");

    expect(countUnconfirmedRules(items)).toBe(2);
    expect(canRunSearchWithReviews(items)).toBe(false);

    items[0]!.confirmed = true;
    expect(countUnconfirmedRules(items)).toBe(1);
    expect(canRunSearchWithReviews(items)).toBe(false);

    items[1]!.confirmed = true;
    expect(countUnconfirmedRules(items)).toBe(0);
    expect(canRunSearchWithReviews(items)).toBe(true);
  });
});
