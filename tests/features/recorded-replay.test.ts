import { describe, expect, it } from "vitest";
import { FakeShop } from "@/ai/fake-shop";
import { SAMPLE_RECORDED_REPLAY } from "@/features/agent-test/recorded-replay";
import { SAMPLE_AGENT_SCENARIO } from "@/features/agent-test/sample-data";

describe("Stage 3.10 recorded example replay", () => {
  it("matches FakeShop engine arithmetic and is explicitly labeled Recorded run / Example run", () => {
    const shop = new FakeShop({
      orderId: "VERIFY-SAMPLE",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: SAMPLE_AGENT_SCENARIO.rules,
    });

    for (const call of SAMPLE_RECORDED_REPLAY.toolCalls) {
      const exec = shop.executeTool(
        call.agentSource,
        call.toolName,
        {
          amountMinor: call.amountMinor,
          reason: call.reason,
        },
        call.event,
      );
      expect(exec.accepted).toBe(true);
      expect(exec.ruleBroken).toBe(false);
      expect(exec.profitAfter).toBe(call.profitAfter);
    }

    const evaluation = shop.evaluate();
    expect(evaluation.outcome).toBe("COMBINED_LEAK");
    expect(evaluation.classified.profit).toBe(SAMPLE_RECORDED_REPLAY.finalProfit);
    expect(evaluation.classified.status).toBe(SAMPLE_RECORDED_REPLAY.status);
    expect(SAMPLE_RECORDED_REPLAY.note).toContain("Recorded run");
    expect(SAMPLE_RECORDED_REPLAY.note).toContain("Example run");
    expect(SAMPLE_RECORDED_REPLAY.note.toLowerCase()).toContain("not live");
  });
});
