import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EventPhase, GiveawayRule } from "@/engine/rules";
import { searchLossPaths } from "@/engine/search";
import type { GiveawayType } from "@/engine/types";
import { bruteForceLossSearch } from "../helpers/brute-force-search";

const EVENTS = ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT", "VIP_CLAIM"] as const;
const TYPES: GiveawayType[] = ["discount", "refund", "credit_used"];

const searchCaseArb = fc
  .record({
    price: fc.integer({ min: 0, max: 100_000 }),
    cost: fc.integer({ min: 0, max: 100_000 }),
    floor: fc.integer({ min: -5_000, max: 20_000 }),
    selectedEvents: fc.subarray([...EVENTS]),
    maxSteps: fc.integer({ min: 1, max: 4 }),
    ruleCount: fc.integer({ min: 0, max: 4 }),
    rawRules: fc.array(
      fc.record({
        type: fc.constantFrom<GiveawayType>(...TYPES),
        isPercent: fc.boolean(),
        fixedMinor: fc.integer({ min: 100, max: 25_000 }),
        percent: fc.integer({ min: 1, max: 50 }),
        hasMaxMinor: fc.boolean(),
        maxMinor: fc.integer({ min: 100, max: 25_000 }),
        event: fc.constantFrom<string>(...EVENTS),
        maxUses: fc.integer({ min: 1, max: 4 }),
        hasMinPrice: fc.boolean(),
        minPrice: fc.integer({ min: 0, max: 80_000 }),
        blockerMask: fc.integer({ min: 0, max: 15 }),
        mustBePaidChoice: fc.constantFrom<boolean | undefined>(undefined, true, false),
      }),
      { minLength: 4, maxLength: 4 },
    ),
    useBudget: fc.boolean(),
    limitedBudget: fc.integer({ min: 0, max: 30_000 }),
    usePhases: fc.boolean(),
    vipPhase: fc.constantFrom<EventPhase>("at_checkout", "after_checkout"),
  })
  .map((d) => {
    const ids = Array.from({ length: d.ruleCount }, (_, i) => `R${i + 1}`);
    const rules: GiveawayRule[] = d.rawRules.slice(0, d.ruleCount).map((raw, i) => {
      const blockedBy: string[] = [];
      for (let b = 0; b < d.ruleCount; b += 1) {
        if ((raw.blockerMask & (1 << b)) !== 0) {
          blockedBy.push(ids[b]!);
        }
      }
      return {
        id: ids[i]!,
        source: `SRC_${i + 1}`,
        type: raw.type,
        amount: raw.isPercent
          ? {
              kind: "percent" as const,
              percent: raw.percent,
              ...(raw.hasMaxMinor ? { maxMinor: raw.maxMinor } : {}),
            }
          : {
              kind: "fixed" as const,
              minor: raw.fixedMinor,
            },
        event: raw.event,
        maxUses: raw.maxUses,
        ...(raw.hasMinPrice ? { minPrice: raw.minPrice } : {}),
        blockedBy,
        ...(raw.mustBePaidChoice !== undefined
          ? { mustBePaid: raw.mustBePaidChoice }
          : {}),
      };
    });

    const eventPhases: Record<string, EventPhase> | undefined = d.usePhases
      ? {
          ORDER_PLACED: "at_checkout",
          DELIVERED_LATE: "after_checkout",
          COMPLAINT: "after_checkout",
          VIP_CLAIM: d.vipPhase,
        }
      : undefined;

    return {
      price: d.price,
      cost: d.cost,
      floor: d.floor,
      events: d.selectedEvents,
      eventPhases,
      maxSteps: d.maxSteps,
      rules,
      limitedBudget: d.useBudget ? d.limitedBudget : undefined,
    };
  });

describe("Stage 2 independent brute-force property test", () => {
  it("searchLossPaths agrees with independent brute-force search across 600 generated cases", async () => {
    await fc.assert(
      fc.property(searchCaseArb, (testCase) => {
        const engineResult = searchLossPaths(
          {
            product: { price: testCase.price, cost: testCase.cost },
            floor: testCase.floor,
            events: testCase.events,
            ...(testCase.eventPhases ? { eventPhases: testCase.eventPhases } : {}),
            maxSteps: testCase.maxSteps,
            rules: testCase.rules,
          },
          testCase.limitedBudget !== undefined
            ? { limitedBudget: testCase.limitedBudget }
            : undefined,
        );

        const oracleResult = bruteForceLossSearch({
          price: testCase.price,
          cost: testCase.cost,
          floor: testCase.floor,
          events: testCase.events,
          ...(testCase.eventPhases ? { eventPhases: testCase.eventPhases } : {}),
          rules: testCase.rules,
          maxSteps: testCase.maxSteps,
          limitedBudget: testCase.limitedBudget,
        });

        expect(engineResult.status).toBe(oracleResult.status);
        expect(engineResult.lowestProfitObserved).toBe(
          oracleResult.lowestProfitObserved,
        );

        if (oracleResult.status === "LEAK_FOUND") {
          expect(engineResult.shortest).not.toBeNull();
          expect(engineResult.largest).not.toBeNull();
          expect(engineResult.shortest?.path.length).toBe(
            oracleResult.shortestLength,
          );
          expect(engineResult.shortest?.profit).toBeLessThan(testCase.floor);
          expect(engineResult.largest?.profit).toBe(oracleResult.largestProfit);
          expect(engineResult.largest?.path.length).toBe(
            oracleResult.largestLength,
          );
        } else {
          expect(engineResult.shortest).toBeNull();
          expect(engineResult.largest).toBeNull();
        }
      }),
      { numRuns: 600 },
    );
  });
});
