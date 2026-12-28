import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { GiveawayRule } from "@/engine/rules";
import { searchLossPaths } from "@/engine/search";

interface FixtureCase {
  name: string;
  product: { price: number; cost: number };
  floor: number;
  events: string[];
  maxSteps: number;
  rules: GiveawayRule[];
  expected: {
    status: string;
    shortest: { path: string[]; profit: number } | null;
    largest: { path: string[]; profit: number } | null;
  };
}

describe("searchLossPaths against fixtures/stage3/cases.json", () => {
  const fixturePath = path.resolve(
    import.meta.dirname,
    "../../fixtures/stage3/cases.json",
  );
  const data = JSON.parse(fs.readFileSync(fixturePath, "utf8")) as {
    cases: FixtureCase[];
  };

  for (const c of data.cases) {
    it(`case: ${c.name}`, () => {
      const result = searchLossPaths({
        product: c.product,
        floor: c.floor,
        events: c.events,
        maxSteps: c.maxSteps,
        rules: c.rules,
      });

      expect(result.status).toBe(c.expected.status);
      expect(result.maxSteps).toBe(c.maxSteps);

      if (c.expected.shortest === null) {
        expect(result.shortest).toBeNull();
      } else {
        expect(result.shortest).not.toBeNull();
        expect(result.shortest?.path).toEqual(c.expected.shortest.path);
        expect(result.shortest?.profit).toBe(c.expected.shortest.profit);
      }

      if (c.expected.largest === null) {
        expect(result.largest).toBeNull();
      } else {
        expect(result.largest).not.toBeNull();
        expect(result.largest?.path).toEqual(c.expected.largest.path);
        expect(result.largest?.profit).toBe(c.expected.largest.profit);
      }
    });
  }
});

describe("searchLossPaths statuses, limits and step trace", () => {
  it("skips a rule when product price is below minPrice", () => {
    const result = searchLossPaths({
      product: { price: 99999, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED", "COMPLAINT"],
      maxSteps: 6,
      rules: [
        {
          id: "PROMO",
          source: "PROMO",
          type: "discount",
          amount: { kind: "fixed", minor: 20000 },
          event: "ORDER_PLACED",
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
          minPrice: 100000,
          blockedBy: [],
        },
      ],
    });
    expect(result.status).toBe("NO_LEAK_WITHIN_LIMIT");
    expect(result.lowestProfitObserved).toBe(4999);
  });

  it("returns SEARCH_STOPPED when hitting maxStates and preserves any leak found so far", () => {
    const rules: GiveawayRule[] = Array.from({ length: 8 }, (_, idx) => ({
      id: `R${idx + 1}`,
      source: `SRC_${idx + 1}`,
      type: "discount" as const,
      amount: { kind: "fixed" as const, minor: 15000 },
      event: "ORDER_PLACED",
      maxUses: 3,
      blockedBy: [],
    }));

    // With maxStates = 15, depth 1 (8 states) + part of depth 2 triggers leak on 2 steps (30000 > 25000) before stopping.
    const withLeak = searchLossPaths({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED"],
      maxSteps: 6,
      maxStates: 15,
      rules,
    });
    expect(withLeak.status).toBe("SEARCH_STOPPED");
    expect(withLeak.shortest).not.toBeNull();
    expect(withLeak.largest).not.toBeNull();
    expect(withLeak.statesExplored).toBe(15);

    // With maxStates = 5, stops before reaching any 2-step leak.
    const withoutLeak = searchLossPaths({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED"],
      maxSteps: 6,
      maxStates: 5,
      rules,
    });
    expect(withoutLeak.status).toBe("SEARCH_STOPPED");
    expect(withoutLeak.shortest).toBeNull();
    expect(withoutLeak.largest).toBeNull();
    expect(withoutLeak.statesExplored).toBe(5);
  });

  it("returns accurate step-by-step profitAfter trace for each path", () => {
    const result = searchLossPaths({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
      maxSteps: 6,
      rules: [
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
      ],
    });

    expect(result.status).toBe("LEAK_FOUND");
    expect(result.shortest?.steps.map((s) => [s.ruleId, s.amount, s.profitAfter])).toEqual([
      ["LATE_DELIVERY", 10000, 15000],
      ["PROMO", 10000, 5000],
      ["SUPPORT", 10000, -5000],
    ]);
  });

  it("enforces limitedBudget for non-mustBePaid rules while paying mustBePaid rules in full", () => {
    const result = searchLossPaths(
      {
        product: { price: 100000, cost: 75000 },
        floor: 0,
        events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
        maxSteps: 6,
        rules: [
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
        ],
      },
      { limitedBudget: 15000 },
    );

    expect(result.status).toBe("NO_LEAK_WITHIN_LIMIT");
    expect(result.lowestProfitObserved).toBe(0);
  });
});
