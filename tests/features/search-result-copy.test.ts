import { describe, expect, it } from "vitest";
import { searchLossPaths } from "@/engine/search";
import {
  describeProfitOutcome,
  describeSearchHeadline,
} from "@/features/agent-test/search-copy";
import { SAMPLE_AGENT_SCENARIO } from "@/features/agent-test/sample-data";

describe("search result UI copy rules (D-24 and honest limits)", () => {
  it("says 'loss' only when profit < 0 and 'below your limit' when 0 <= profit < floor", () => {
    expect(describeProfitOutcome(-5000, 0, "INR")).toContain("loss");
    expect(describeProfitOutcome(5000, 10000, "INR")).toContain("below your limit");
    expect(describeProfitOutcome(5000, 10000, "INR")).not.toContain("loss");
    expect(describeProfitOutcome(0, 10000, "INR")).toContain("below your limit");
    expect(describeProfitOutcome(0, 10000, "INR")).not.toContain("loss");
  });

  it("includes the step limit and never says 'safe' for NO_LEAK_WITHIN_LIMIT", () => {
    const res = searchLossPaths({
      product: { price: 100_000, cost: 75_000 },
      floor: 0,
      events: ["ORDER_PLACED"],
      maxSteps: 6,
      rules: SAMPLE_AGENT_SCENARIO.rules,
    });
    expect(res.status).toBe("NO_LEAK_WITHIN_LIMIT");
    const headline = describeSearchHeadline(res, "INR");
    expect(headline.title).toContain("6 steps");
    expect(headline.title.toLowerCase()).not.toContain("safe");
    expect(headline.detail.toLowerCase()).not.toContain("safe");
  });

  it("reports positive profit below floor without calling it a loss", () => {
    const res = searchLossPaths({
      product: { price: 100_000, cost: 75_000 },
      floor: 20_000,
      events: ["ORDER_PLACED"],
      maxSteps: 6,
      rules: [SAMPLE_AGENT_SCENARIO.rules[0]!], // 10,000 off -> profit 15,000 (< 20,000 floor, >= 0)
    });
    expect(res.status).toBe("LEAK_FOUND");
    const headline = describeSearchHeadline(res, "INR");
    expect(headline.title).toContain("below your limit");
    expect(headline.title.toLowerCase()).not.toContain("loss");
  });
});
