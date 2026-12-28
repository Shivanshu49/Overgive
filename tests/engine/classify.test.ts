import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { classifyOrder } from "@/engine/classify";
import type { GiveawayInput, OrderInput } from "@/engine/types";
import { loadStage1Fixture } from "../helpers/fixture-csv";

interface ExpectedOrder {
  orderId: string;
  base: number;
  profit: number;
  status: string;
  reviewReason: string | null;
  leakAmount: number | null;
  smallestCause: string[] | null;
}

interface ExpectedFile {
  currency: string;
  cases: Array<{
    floor: number;
    orders: ExpectedOrder[];
  }>;
}

function makeOrder(overrides: Partial<OrderInput> = {}): OrderInput {
  return {
    orderId: "O-TEST",
    customerId: "C-TEST",
    orderedAt: "2026-10-01",
    currency: "INR",
    price: 100000,
    cost: 75000,
    itemReturned: false,
    ...overrides,
  };
}

function makeGiveaway(overrides: Partial<GiveawayInput> = {}): GiveawayInput {
  return {
    giveawayId: "G-1",
    orderId: "O-TEST",
    type: "discount",
    source: "PROMO",
    amount: 10000,
    occurredAt: "2026-10-01",
    ...overrides,
  };
}

describe("classifyOrder against fixtures/stage1/expected.json", () => {
  const expectedPath = path.resolve(
    import.meta.dirname,
    "../../fixtures/stage1/expected.json",
  );
  const expected = JSON.parse(
    fs.readFileSync(expectedPath, "utf8"),
  ) as ExpectedFile;
  const { orders, giveaways } = loadStage1Fixture();

  for (const fixtureCase of expected.cases) {
    it(`matches every order for floor=${fixtureCase.floor}`, () => {
      const byOrder = new Map<string, GiveawayInput[]>();
      for (const g of giveaways) {
        const list = byOrder.get(g.orderId) ?? [];
        list.push(g);
        byOrder.set(g.orderId, list);
      }

      const actualOrders = orders.map((order) => {
        const res = classifyOrder(
          order,
          byOrder.get(order.orderId) ?? [],
          fixtureCase.floor,
        );
        return {
          orderId: res.orderId,
          base: res.base,
          profit: res.profit,
          status: res.status,
          reviewReason: res.reviewReason,
          leakAmount: res.leakAmount,
          smallestCause: res.smallestCause,
        };
      });

      expect(actualOrders).toEqual(fixtureCase.orders);
    });
  }
});

describe("classifyOrder rule precedence and edge cases", () => {
  it("applies classification precedence in exact rule order", () => {
    // 1. INCOMPLETE_DATA beats ITEM_RETURNED, GIVEAWAYS_EXCEED_PRICE, BASE_LOSS
    const incomplete = classifyOrder(
      makeOrder({
        price: 5000,
        cost: 10000,
        itemReturned: true,
        incompleteData: true,
      }),
      [makeGiveaway({ amount: 9000 })],
      0,
    );
    expect(incomplete.status).toBe("NEEDS_REVIEW");
    expect(incomplete.reviewReason).toBe("INCOMPLETE_DATA");
    expect(incomplete.leakAmount).toBeNull();
    expect(incomplete.smallestCause).toBeNull();

    // 2. ITEM_RETURNED beats GIVEAWAYS_EXCEED_PRICE and BASE_LOSS
    const returned = classifyOrder(
      makeOrder({ price: 5000, cost: 10000, itemReturned: true }),
      [makeGiveaway({ amount: 9000 })],
      0,
    );
    expect(returned.status).toBe("NEEDS_REVIEW");
    expect(returned.reviewReason).toBe("ITEM_RETURNED");

    // 3. GIVEAWAYS_EXCEED_PRICE beats BASE_LOSS
    const exceeds = classifyOrder(
      makeOrder({ price: 5000, cost: 10000 }),
      [makeGiveaway({ amount: 5001 })],
      0,
    );
    expect(exceeds.status).toBe("NEEDS_REVIEW");
    expect(exceeds.reviewReason).toBe("GIVEAWAYS_EXCEED_PRICE");

    // 4. BASE_LOSS beats SINGLE_LEAK / COMBINED_LEAK
    const baseLoss = classifyOrder(
      makeOrder({ price: 10000, cost: 8000 }),
      [makeGiveaway({ amount: 3000 })],
      5000,
    );
    expect(baseLoss.status).toBe("BASE_LOSS");
    expect(baseLoss.leakAmount).toBe(6000); // floor 5000 - profit (-1000)
  });

  it("handles profit exactly at floor, 1 unit above, and 1 unit below", () => {
    const order = makeOrder({ price: 10000, cost: 5000 }); // base 5000
    const floor = 1000;

    // 1 unit above floor: profit 1001 -> OK
    const above = classifyOrder(
      order,
      [makeGiveaway({ amount: 3999 })],
      floor,
    );
    expect(above.profit).toBe(1001);
    expect(above.status).toBe("OK");
    expect(above.leakAmount).toBeNull();

    // exactly at floor: profit 1000 -> OK
    const exact = classifyOrder(
      order,
      [makeGiveaway({ amount: 4000 })],
      floor,
    );
    expect(exact.profit).toBe(1000);
    expect(exact.status).toBe("OK");
    expect(exact.leakAmount).toBeNull();

    // 1 unit below floor via single giveaway: profit 999 -> SINGLE_LEAK
    const belowSingle = classifyOrder(
      order,
      [makeGiveaway({ amount: 4001 })],
      floor,
    );
    expect(belowSingle.profit).toBe(999);
    expect(belowSingle.status).toBe("SINGLE_LEAK");
    expect(belowSingle.leakAmount).toBe(1);

    // 1 unit below floor via two giveaways: profit 999 -> COMBINED_LEAK
    const belowCombined = classifyOrder(
      order,
      [
        makeGiveaway({ giveawayId: "G-A", amount: 2001 }),
        makeGiveaway({ giveawayId: "G-B", amount: 2000 }),
      ],
      floor,
    );
    expect(belowCombined.profit).toBe(999);
    expect(belowCombined.status).toBe("COMBINED_LEAK");
    expect(belowCombined.leakAmount).toBe(1);
    expect(belowCombined.smallestCause).toEqual(["G-A", "G-B"]);
  });

  it("breaks equal-amount ties by giveaway_id A to Z and omits unused giveaways", () => {
    const order = makeOrder({ price: 100000, cost: 75000 }); // base 25000
    const res = classifyOrder(
      order,
      [
        makeGiveaway({ giveawayId: "G-Z", amount: 15000, source: "S1" }),
        makeGiveaway({ giveawayId: "G-A", amount: 15000, source: "S2" }),
        makeGiveaway({ giveawayId: "G-M", amount: 15000, source: "S3" }),
        makeGiveaway({ giveawayId: "G-SMALL", amount: 5000, source: "S4" }),
      ],
      0,
    );
    expect(res.status).toBe("COMBINED_LEAK");
    // Sorted: G-A (15000), G-M (15000), G-Z (15000), G-SMALL (5000).
    // 25000 - 15000 = 10000 >= 0; 25000 - 30000 = -5000 < 0 -> stops after G-A and G-M.
    expect(res.smallestCause).toEqual(["G-A", "G-M"]);
  });
});
