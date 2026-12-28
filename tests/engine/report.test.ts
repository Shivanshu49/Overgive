import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildReport } from "@/engine/report";
import type { GiveawayInput, OrderInput } from "@/engine/types";
import { loadStage1Fixture } from "../helpers/fixture-csv";

interface ExpectedCase {
  floor: number;
  summary: {
    COMBINED_LEAK: { count: number; leakTotal: number };
    SINGLE_LEAK: { count: number; leakTotal: number };
    BASE_LOSS: { count: number; leakTotal: number };
    OK: { count: number };
    NEEDS_REVIEW: {
      count: number;
      reasons: Record<string, number>;
    };
  };
  groups: Array<{
    sources: string[];
    count: number;
    leakTotal: number;
  }>;
  orders: Array<{
    orderId: string;
    base: number;
    profit: number;
    status: string;
    reviewReason: string | null;
    leakAmount: number | null;
    smallestCause: string[] | null;
  }>;
}

interface ExpectedFile {
  currency: string;
  cases: ExpectedCase[];
}

describe("buildReport against fixtures/stage1/expected.json", () => {
  const expectedPath = path.resolve(
    import.meta.dirname,
    "../../fixtures/stage1/expected.json",
  );
  const expected = JSON.parse(
    fs.readFileSync(expectedPath, "utf8"),
  ) as ExpectedFile;
  const { orders, giveaways } = loadStage1Fixture();

  for (const fixtureCase of expected.cases) {
    it(`matches summary, groups and orders for floor=${fixtureCase.floor}`, () => {
      const report = buildReport(orders, giveaways, fixtureCase.floor);

      expect(report.currency).toBe(expected.currency);
      expect(report.floor).toBe(fixtureCase.floor);
      expect(report.summary).toEqual(fixtureCase.summary);
      expect(report.groups).toEqual(fixtureCase.groups);
      expect(
        report.orders.map((o) => ({
          orderId: o.orderId,
          base: o.base,
          profit: o.profit,
          status: o.status,
          reviewReason: o.reviewReason,
          leakAmount: o.leakAmount,
          smallestCause: o.smallestCause,
        })),
      ).toEqual(fixtureCase.orders);
    });
  }
});

describe("buildReport edge cases", () => {
  it("handles empty inputs cleanly", () => {
    const report = buildReport([], [], 0);
    expect(report.currency).toBeNull();
    expect(report.orders).toEqual([]);
    expect(report.groups).toEqual([]);
    expect(report.summary).toEqual({
      COMBINED_LEAK: { count: 0, leakTotal: 0 },
      SINGLE_LEAK: { count: 0, leakTotal: 0 },
      BASE_LOSS: { count: 0, leakTotal: 0 },
      OK: { count: 0 },
      NEEDS_REVIEW: { count: 0, reasons: {} },
    });
  });

  it("sorts source groups by leakTotal desc, then count desc, then name A-Z", () => {
    const orders: OrderInput[] = [
      {
        orderId: "O-1",
        customerId: "C-1",
        orderedAt: "2026-10-01",
        currency: "USD",
        price: 10000,
        cost: 8000,
        itemReturned: false,
      },
      {
        orderId: "O-2",
        customerId: "C-2",
        orderedAt: "2026-10-02",
        currency: "USD",
        price: 10000,
        cost: 8000,
        itemReturned: false,
      },
      {
        orderId: "O-3",
        customerId: "C-3",
        orderedAt: "2026-10-03",
        currency: "USD",
        price: 10000,
        cost: 8000,
        itemReturned: false,
      },
      {
        orderId: "O-4",
        customerId: "C-4",
        orderedAt: "2026-10-04",
        currency: "USD",
        price: 10000,
        cost: 8000,
        itemReturned: false,
      },
    ];
    // O-1: B+C leak 1000 (count 1)
    // O-2: A+D leak 1000 (count 1) -> same total & count, A+D comes before B+C
    // O-3 & O-4: X+Y leak 500 each -> total 1000, count 2 -> comes BEFORE count 1!
    const giveaways: GiveawayInput[] = [
      { giveawayId: "G-1", orderId: "O-1", type: "discount", source: "C", amount: 1500, occurredAt: "2026-10-01" },
      { giveawayId: "G-2", orderId: "O-1", type: "credit_used", source: "B", amount: 1500, occurredAt: "2026-10-01" },
      { giveawayId: "G-3", orderId: "O-2", type: "discount", source: "D", amount: 1500, occurredAt: "2026-10-02" },
      { giveawayId: "G-4", orderId: "O-2", type: "credit_used", source: "A", amount: 1500, occurredAt: "2026-10-02" },
      { giveawayId: "G-5", orderId: "O-3", type: "discount", source: "Y", amount: 1250, occurredAt: "2026-10-03" },
      { giveawayId: "G-6", orderId: "O-3", type: "credit_used", source: "X", amount: 1250, occurredAt: "2026-10-03" },
      { giveawayId: "G-7", orderId: "O-4", type: "discount", source: "Y", amount: 1250, occurredAt: "2026-10-04" },
      { giveawayId: "G-8", orderId: "O-4", type: "credit_used", source: "X", amount: 1250, occurredAt: "2026-10-04" },
    ];

    const report = buildReport(orders, giveaways, 0);
    expect(report.groups).toEqual([
      { sources: ["X", "Y"], count: 2, leakTotal: 1000 },
      { sources: ["A", "D"], count: 1, leakTotal: 1000 },
      { sources: ["B", "C"], count: 1, leakTotal: 1000 },
    ]);
  });

  it("deduplicates repeated source names within one smallest cause", () => {
    const orders: OrderInput[] = [
      {
        orderId: "O-1",
        customerId: "C-1",
        orderedAt: "2026-10-01",
        currency: "USD",
        price: 10000,
        cost: 8000,
        itemReturned: false,
      },
    ];
    const giveaways: GiveawayInput[] = [
      { giveawayId: "G-1", orderId: "O-1", type: "credit_used", source: "SUPPORT", amount: 1500, occurredAt: "2026-10-01" },
      { giveawayId: "G-2", orderId: "O-1", type: "credit_used", source: "SUPPORT", amount: 1500, occurredAt: "2026-10-01" },
    ];
    const report = buildReport(orders, giveaways, 0);
    expect(report.groups).toEqual([
      { sources: ["SUPPORT"], count: 1, leakTotal: 1000 },
    ]);
  });
});
