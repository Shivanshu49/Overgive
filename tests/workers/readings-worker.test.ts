import { describe, expect, it } from "vitest";
import { evaluateRuleReadings } from "@/engine/readings";
import type { GiveawayRule } from "@/engine/rules";
import { runReadingsInWorker } from "@/workers/search-client";
import { processSearchWorkerRequest } from "@/workers/search-handler";
import type { SearchWorkerMessage } from "@/workers/search-protocol";

const PROMO: GiveawayRule = {
  id: "PROMO",
  source: "PROMO",
  type: "discount",
  amount: { kind: "fixed", minor: 10_000 },
  event: "ORDER_PLACED",
  maxUses: 1,
  blockedBy: [],
};

const READINGS_INPUT = {
  product: { price: 100_000, cost: 75_000 },
  floor: 0,
  events: ["ORDER_PLACED", "COMPLAINT"],
  maxSteps: 6,
  baseRules: [PROMO],
  unclearRules: [
    {
      ruleId: "LOYAL_CREDIT",
      quote: "Up to 100 credit on complaint.",
      readings: [
        {
          label: "Once per order",
          rule: {
            id: "LOYAL_CREDIT",
            source: "SUPPORT",
            type: "credit_used" as const,
            amount: { kind: "fixed" as const, minor: 10_000 },
            event: "COMPLAINT",
            maxUses: 1,
            blockedBy: [],
          },
        },
        {
          label: "Up to 3 times",
          rule: {
            id: "LOYAL_CREDIT",
            source: "SUPPORT",
            type: "credit_used" as const,
            amount: { kind: "fixed" as const, minor: 10_000 },
            event: "COMPLAINT",
            maxUses: 3,
            blockedBy: [],
          },
        },
      ],
    },
  ],
};

describe("Phase 3: Worker-offloaded readings evaluation", () => {
  it("evaluates unclear rule readings via search worker handler matching evaluateRuleReadings", () => {
    const messages: SearchWorkerMessage[] = [];
    processSearchWorkerRequest(
      {
        kind: "readings",
        requestId: 42,
        input: READINGS_INPUT,
      },
      (msg) => messages.push(msg),
    );

    expect(messages).toHaveLength(1);
    const msg = messages[0];
    expect(msg?.type).toBe("readings-result");
    if (msg?.type === "readings-result") {
      expect(msg.requestId).toBe(42);
      expect(msg.comparison).toEqual(evaluateRuleReadings(READINGS_INPUT));
    }
  });

  it("supports async runReadingsInWorker and cancellation", async () => {
    const handle = runReadingsInWorker(READINGS_INPUT);
    const done = await handle.promise;
    expect(done.kind).toBe("done");
    if (done.kind === "done") {
      expect(done.comparison.verdict).toBe("SOME_READINGS_LEAK");
    }

    const cancelHandle = runReadingsInWorker(READINGS_INPUT);
    cancelHandle.cancel();
    const canceled = await cancelHandle.promise;
    expect(canceled.kind).toBe("canceled");
  });
});
