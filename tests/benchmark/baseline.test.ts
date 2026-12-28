import { describe, expect, it } from "vitest";
import {
  BASELINE_SETTINGS,
  BASELINE_SYSTEM_PROMPT,
  BaselineVerdictSchema,
  buildBaselineUserPrompt,
} from "@/ai/benchmark-baseline";

describe("Stage 5.4 benchmark baseline specification", () => {
  it("builds a complete prompt containing product, floor, events, maxSteps and rules", () => {
    expect(BASELINE_SYSTEM_PROMPT).toContain("blockedBy is directional");
    expect(BASELINE_SYSTEM_PROMPT).toContain("floor(product.price * amount.percent / 100)");
    expect(BASELINE_SETTINGS.runsPerCase).toBe(3);

    const userPrompt = buildBaselineUserPrompt({
      id: "OPEN-L01",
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
      ],
    });

    const parsed = JSON.parse(userPrompt) as Record<string, unknown>;
    expect(parsed.maxSteps).toBe(6);
    expect(parsed.floor).toBe(0);
    expect(parsed.allowedEvents).toEqual([
      "ORDER_PLACED",
      "DELIVERED_LATE",
      "COMPLAINT",
    ]);
  });

  it("validates structured baseline verdicts with Zod", () => {
    expect(
      BaselineVerdictSchema.safeParse({
        hasLeak: true,
        shortestPath: ["LATE", "PROMO", "SUPPORT"],
        largestProfitMinor: -5000,
        reasoning: "25000 - 30000 = -5000 < 0.",
      }).success,
    ).toBe(true);
  });
});
