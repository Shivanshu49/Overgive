import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { classifyOrder } from "@/engine/classify";
import { buildReport } from "@/engine/report";
import type { GiveawayInput, GiveawayType, OrderInput } from "@/engine/types";

const NUM_RUNS = 500;

const giveawayTypeArb = fc.constantFrom<GiveawayType>(
  "discount",
  "refund",
  "credit_used",
);

const sourceArb = fc.constantFrom(
  "PROMO",
  "SUPPORT",
  "LATE_DELIVERY",
  "LOYALTY",
  "RETURNS",
);

function generateOrderWithGiveawaysArb(maxGiveaways: number) {
  return fc
    .record({
      price: fc.integer({ min: 0, max: 500_000 }),
      cost: fc.integer({ min: 0, max: 500_000 }),
      itemReturned: fc.boolean(),
      incompleteData: fc.boolean(),
      floor: fc.integer({ min: -50_000, max: 100_000 }),
      giveaways: fc.array(
        fc.record({
          type: giveawayTypeArb,
          source: sourceArb,
          amount: fc.integer({ min: 1, max: 100_000 }),
        }),
        { minLength: 0, maxLength: maxGiveaways },
      ),
    })
    .map((data) => {
      const order: OrderInput = {
        orderId: "O-1",
        customerId: "C-1",
        orderedAt: "2026-10-01",
        currency: "INR",
        price: data.price,
        cost: data.cost,
        itemReturned: data.itemReturned,
        incompleteData: data.incompleteData,
      };
      const giveaways: GiveawayInput[] = data.giveaways.map((g, idx) => ({
        giveawayId: `G-${String(idx + 1).padStart(2, "0")}`,
        orderId: "O-1",
        type: g.type,
        source: g.source,
        amount: g.amount,
        occurredAt: "2026-10-01",
      }));
      return { order, giveaways, floor: data.floor };
    });
}

function generateCombinedLeakOrderArb(maxGiveaways: number) {
  return fc
    .record({
      base: fc.integer({ min: 100, max: 200_000 }),
      floor: fc.integer({ min: -10_000, max: 50_000 }),
      cost: fc.integer({ min: 0, max: 100_000 }),
      giveawayCount: fc.integer({ min: 2, max: maxGiveaways }),
      rawAmounts: fc.array(fc.integer({ min: 1, max: 50_000 }), {
        minLength: 2,
        maxLength: maxGiveaways,
      }),
      sources: fc.array(sourceArb, {
        minLength: 2,
        maxLength: maxGiveaways,
      }),
    })
    .filter((d) => d.base >= d.floor)
    .map((d) => {
      const margin = d.base - d.floor;
      const count = Math.min(d.giveawayCount, d.rawAmounts.length, d.sources.length);
      // Cap each individual giveaway to <= margin so no single giveaway causes a leak.
      const cap = Math.max(1, margin);
      const amounts = d.rawAmounts.slice(0, count).map((a) => Math.min(a, cap));
      const sum = amounts.reduce((acc, a) => acc + a, 0);
      const price = Math.max(d.base + d.cost, sum + 1);
      const cost = price - d.base;

      const order: OrderInput = {
        orderId: "O-COMB",
        customerId: "C-COMB",
        orderedAt: "2026-10-01",
        currency: "INR",
        price,
        cost,
        itemReturned: false,
      };
      const giveaways: GiveawayInput[] = amounts.map((amount, idx) => ({
        giveawayId: `G-${String(idx + 1).padStart(2, "0")}`,
        orderId: "O-COMB",
        type: "discount",
        source: d.sources[idx] ?? "PROMO",
        amount,
        occurredAt: "2026-10-01",
      }));
      return { order, giveaways, floor: d.floor };
    })
    .filter(({ order, giveaways, floor }) => {
      const base = order.price - order.cost;
      const margin = base - floor;
      const sum = giveaways.reduce((acc, g) => acc + g.amount, 0);
      return (
        base >= floor &&
        !order.itemReturned &&
        !order.incompleteData &&
        sum <= order.price &&
        sum > margin &&
        giveaways.every((g) => g.amount <= margin)
      );
    });
}

describe("Stage 1 property tests", () => {
  it("changing input order does not change the report (500+ runs)", async () => {
    const datasetArb = fc
      .record({
        floor: fc.integer({ min: -5_000, max: 50_000 }),
        orderCount: fc.integer({ min: 1, max: 8 }),
        rawOrders: fc.array(
          fc.record({
            price: fc.integer({ min: 0, max: 200_000 }),
            cost: fc.integer({ min: 0, max: 200_000 }),
            itemReturned: fc.boolean(),
            incompleteData: fc.boolean(),
            giveaways: fc.array(
              fc.record({
                type: giveawayTypeArb,
                source: sourceArb,
                amount: fc.integer({ min: 1, max: 50_000 }),
              }),
              { minLength: 0, maxLength: 5 },
            ),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        orderSeed: fc.integer({ min: 1, max: 1_000_000 }),
        giveawaySeed: fc.integer({ min: 1, max: 1_000_000 }),
      })
      .map((d) => {
        const orders: OrderInput[] = [];
        const giveaways: GiveawayInput[] = [];
        let gIndex = 1;
        d.rawOrders.slice(0, d.orderCount).forEach((raw, idx) => {
          const orderId = `O-${String(idx + 1).padStart(2, "0")}`;
          orders.push({
            orderId,
            customerId: `C-${idx + 1}`,
            orderedAt: `2026-10-${String((idx % 28) + 1).padStart(2, "0")}`,
            currency: "INR",
            price: raw.price,
            cost: raw.cost,
            itemReturned: raw.itemReturned,
            incompleteData: raw.incompleteData,
          });
          for (const g of raw.giveaways) {
            giveaways.push({
              giveawayId: `G-${String(gIndex).padStart(3, "0")}`,
              orderId,
              type: g.type,
              source: g.source,
              amount: g.amount,
              occurredAt: "2026-10-15",
            });
            gIndex += 1;
          }
        });
        return {
          orders,
          giveaways,
          floor: d.floor,
          orderSeed: d.orderSeed,
          giveawaySeed: d.giveawaySeed,
        };
      });

    function deterministicShuffle<T>(items: readonly T[], seed: number): T[] {
      const copy = [...items];
      let s = seed >>> 0;
      for (let i = copy.length - 1; i > 0; i -= 1) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const j = s % (i + 1);
        const tmp = copy[i];
        copy[i] = copy[j]!;
        copy[j] = tmp!;
      }
      return copy;
    }

    await fc.assert(
      fc.property(datasetArb, ({ orders, giveaways, floor, orderSeed, giveawaySeed }) => {
        const reportA = buildReport(orders, giveaways, floor);
        const shuffledOrders = deterministicShuffle(orders, orderSeed);
        const shuffledGiveaways = deterministicShuffle(giveaways, giveawaySeed);
        const reportB = buildReport(shuffledOrders, shuffledGiveaways, floor);
        expect(reportB).toEqual(reportA);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("profit + sum(giveaways) = price - cost (500+ runs)", async () => {
    await fc.assert(
      fc.property(generateOrderWithGiveawaysArb(10), ({ order, giveaways, floor }) => {
        const result = classifyOrder(order, giveaways, floor);
        const giveawaySum = giveaways.reduce((acc, g) => acc + g.amount, 0);
        expect(result.profit + giveawaySum).toBe(order.price - order.cost);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("one more giveaway never increases profit (500+ runs)", async () => {
    await fc.assert(
      fc.property(
        generateOrderWithGiveawaysArb(8),
        fc.integer({ min: 1, max: 100_000 }),
        ({ order, giveaways, floor }, extraAmount) => {
          const before = classifyOrder(order, giveaways, floor);
          const extra: GiveawayInput = {
            giveawayId: "G-EXTRA",
            orderId: order.orderId,
            type: "credit_used",
            source: "SUPPORT",
            amount: extraAmount,
            occurredAt: "2026-10-20",
          };
          const after = classifyOrder(order, [...giveaways, extra], floor);
          expect(after.profit).toBeLessThanOrEqual(before.profit);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("smallest cause goes below floor, and without its smallest item it does not (500+ runs)", async () => {
    await fc.assert(
      fc.property(generateCombinedLeakOrderArb(8), ({ order, giveaways, floor }) => {
        const classified = classifyOrder(order, giveaways, floor);
        expect(classified.status).toBe("COMBINED_LEAK");
        expect(classified.smallestCause).not.toBeNull();

        const byId = new Map(giveaways.map((g) => [g.giveawayId, g]));
        const causeItems = (classified.smallestCause ?? []).map((id) => {
          const item = byId.get(id);
          if (!item) {
            throw new Error(`Missing giveaway ${id}`);
          }
          return item;
        });

        const totalCause = causeItems.reduce((acc, g) => acc + g.amount, 0);
        const minAmount = Math.min(...causeItems.map((g) => g.amount));

        expect(classified.base - totalCause).toBeLessThan(floor);
        expect(classified.base - (totalCause - minAmount)).toBeGreaterThanOrEqual(
          floor,
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("smallest-cause size matches brute-force search of all subsets up to 8 giveaways (500+ runs)", async () => {
    await fc.assert(
      fc.property(generateCombinedLeakOrderArb(8), ({ order, giveaways, floor }) => {
        const classified = classifyOrder(order, giveaways, floor);
        expect(classified.status).toBe("COMBINED_LEAK");
        const engineSize = classified.smallestCause?.length ?? 0;

        // Independent brute-force search over all 2^n subsets (n <= 8)
        const n = giveaways.length;
        let minSubsetSize = Infinity;
        for (let mask = 1; mask < 1 << n; mask += 1) {
          let subsetSum = 0;
          let subsetCount = 0;
          for (let bit = 0; bit < n; bit += 1) {
            if ((mask & (1 << bit)) !== 0) {
              subsetSum += giveaways[bit]!.amount;
              subsetCount += 1;
            }
          }
          if (classified.base - subsetSum < floor && subsetCount < minSubsetSize) {
            minSubsetSize = subsetCount;
          }
        }

        expect(engineSize).toBe(minSubsetSize);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
