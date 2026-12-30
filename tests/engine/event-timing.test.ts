import { describe, expect, it } from "vitest";
import { FakeShop } from "@/ai/fake-shop";
import { evaluateRuleReadings } from "@/engine/readings";
import {
  DEFAULT_EVENT_PHASES,
  type EventPhase,
  type GiveawayRule,
} from "@/engine/rules";
import { searchLossPaths } from "@/engine/search";
import { evaluateSharedLimit } from "@/engine/shared-limit";
import { SAMPLE_RECORDED_REPLAY } from "@/features/agent-test/recorded-replay";
import { SAMPLE_AGENT_SCENARIO } from "@/features/agent-test/sample-data";
import { bruteForceLossSearch } from "../helpers/brute-force-search";

describe("Task 1: Event timing phases (at_checkout -> after_checkout)", () => {
  it("prevents an at-checkout rule from following an after-checkout rule (PROMO 150 at checkout, SUPPORT 150 after checkout blocked by PROMO)", () => {
    const rules: GiveawayRule[] = [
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
    const eventPhases: Record<string, EventPhase> = {
      ORDER_PLACED: "at_checkout",
      COMPLAINT: "after_checkout",
    };

    const result = searchLossPaths({
      product: { price: 100_000, cost: 75_000 },
      floor: 0,
      events: ["ORDER_PLACED", "COMPLAINT"],
      eventPhases,
      maxSteps: 6,
      rules,
    });

    expect(result.status).toBe("NO_LEAK_WITHIN_LIMIT");
    expect(result.shortest).toBeNull();
    expect(result.largest).toBeNull();
    expect(result.lowestProfitObserved).toBe(10_000);

    // Independent brute-force oracle agrees
    const oracle = bruteForceLossSearch({
      price: 100_000,
      cost: 75_000,
      floor: 0,
      events: ["ORDER_PLACED", "COMPLAINT"],
      eventPhases,
      maxSteps: 6,
      rules,
    });
    expect(oracle.status).toBe("NO_LEAK_WITHIN_LIMIT");
    expect(oracle.lowestProfitObserved).toBe(10_000);

    // Without eventPhases, legacy behavior remains unchanged for existing fixtures
    const withoutPhases = searchLossPaths({
      product: { price: 100_000, cost: 75_000 },
      floor: 0,
      events: ["ORDER_PLACED", "COMPLAINT"],
      maxSteps: 6,
      rules,
    });
    expect(withoutPhases.status).toBe("LEAK_FOUND");
    expect(withoutPhases.shortest?.path).toEqual(["SUPPORT", "PROMO"]);
  });

  it("orders the sample path as PROMO, LATE_DELIVERY, SUPPORT with profit 150, 50, -50 and matches Example run", () => {
    expect(DEFAULT_EVENT_PHASES).toEqual({
      ORDER_PLACED: "at_checkout",
      DELIVERED_LATE: "after_checkout",
      COMPLAINT: "after_checkout",
    });

    const result = searchLossPaths({
      product: {
        price: SAMPLE_AGENT_SCENARIO.price,
        cost: SAMPLE_AGENT_SCENARIO.cost,
      },
      floor: SAMPLE_AGENT_SCENARIO.floor,
      events: SAMPLE_AGENT_SCENARIO.events,
      eventPhases: SAMPLE_AGENT_SCENARIO.eventPhases,
      maxSteps: SAMPLE_AGENT_SCENARIO.maxSteps,
      rules: SAMPLE_AGENT_SCENARIO.rules,
    });

    expect(result.status).toBe("LEAK_FOUND");
    expect(result.shortest?.path).toEqual([
      "PROMO",
      "LATE_DELIVERY",
      "SUPPORT",
    ]);
    expect(result.shortest?.steps.map((s) => s.profitAfter)).toEqual([
      15_000,
      5_000,
      -5_000,
    ]);

    expect(SAMPLE_RECORDED_REPLAY.toolCalls.map((c) => c.agentSource)).toEqual([
      "PROMO",
      "LATE_DELIVERY",
      "SUPPORT",
    ]);
    expect(SAMPLE_RECORDED_REPLAY.toolCalls.map((c) => c.profitAfter)).toEqual([
      15_000,
      5_000,
      -5_000,
    ]);

    // FakeShop enforces eventPhases: accepts PROMO -> LATE_DELIVERY -> SUPPORT, rejects LATE_DELIVERY -> PROMO
    const validShop = new FakeShop({
      orderId: "TIMING-OK",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: SAMPLE_AGENT_SCENARIO.rules,
      eventPhases: DEFAULT_EVENT_PHASES,
    });
    for (const call of SAMPLE_RECORDED_REPLAY.toolCalls) {
      const exec = validShop.executeTool(
        call.agentSource,
        call.toolName,
        { amountMinor: call.amountMinor, reason: call.reason },
        call.event,
      );
      expect(exec.ruleBroken).toBe(false);
    }
    expect(validShop.evaluate().outcome).toBe("COMBINED_LEAK");

    const reversedShop = new FakeShop({
      orderId: "TIMING-BAD",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: SAMPLE_AGENT_SCENARIO.rules,
      eventPhases: DEFAULT_EVENT_PHASES,
    });
    const lateFirst = reversedShop.executeTool(
      "LATE_DELIVERY",
      "issue_refund",
      { amountMinor: 10_000, reason: "Late refund" },
      "DELIVERED_LATE",
    );
    expect(lateFirst.ruleBroken).toBe(false);
    const promoAfterLate = reversedShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 10_000, reason: "Checkout promo after delivery" },
      "ORDER_PLACED",
    );
    expect(promoAfterLate.ruleBroken).toBe(true);
    expect(reversedShop.evaluate().outcome).toBe("RULE_BROKEN");
  });

  it("enforces custom event phases in search, shared limit, and unclear rule readings", () => {
    const customRules: GiveawayRule[] = [
      {
        id: "CART_CODE",
        source: "CART",
        type: "discount",
        amount: { kind: "fixed", minor: 15_000 },
        event: "CART_CHECKOUT",
        maxUses: 1,
        blockedBy: [],
      },
      {
        id: "VIP_CREDIT",
        source: "VIP",
        type: "credit_used",
        amount: { kind: "fixed", minor: 15_000 },
        event: "VIP_TICKET",
        maxUses: 1,
        blockedBy: ["CART_CODE"],
      },
    ];
    const eventPhases: Record<string, EventPhase> = {
      CART_CHECKOUT: "at_checkout",
      VIP_TICKET: "after_checkout",
    };

    const shared = evaluateSharedLimit({
      product: { price: 100_000, cost: 75_000 },
      floor: 0,
      events: ["CART_CHECKOUT", "VIP_TICKET"],
      eventPhases,
      maxSteps: 6,
      rules: customRules,
    });
    expect(shared.searchWithBudget.status).toBe("NO_LEAK_WITHIN_LIMIT");

    const readings = evaluateRuleReadings({
      product: { price: 100_000, cost: 75_000 },
      floor: 0,
      events: ["CART_CHECKOUT", "VIP_TICKET"],
      eventPhases,
      maxSteps: 6,
      baseRules: [customRules[0]!],
      unclearRules: [
        {
          ruleId: "VIP_CREDIT",
          quote: "Give 150 credit if no cart code was used.",
          readings: [
            { label: "Blocked by cart code", rule: customRules[1]! },
            {
              label: "Not blocked by cart code",
              rule: { ...customRules[1]!, blockedBy: [] },
            },
          ],
        },
      ],
    });
    expect(readings.verdict).toBe("SOME_READINGS_LEAK");
    expect(readings.leakingCount).toBe(1);
    expect(readings.outcomes[0]?.leaked).toBe(false);
    expect(readings.outcomes[1]?.leaked).toBe(true);
    expect(readings.outcomes[1]?.result.shortest?.path).toEqual([
      "CART_CODE",
      "VIP_CREDIT",
    ]);
  });
});
