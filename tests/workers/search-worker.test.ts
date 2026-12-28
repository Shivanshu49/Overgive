import { describe, expect, it } from "vitest";
import type { GiveawayRule } from "@/engine/rules";
import { runSearchInWorker } from "@/workers/search-client";
import { processSearchWorkerRequest } from "@/workers/search-handler";
import type { SearchWorkerMessage } from "@/workers/search-protocol";

describe("search worker handler and client", () => {
  it("emits progress updates and final result for larger search spaces", () => {
    const rules: GiveawayRule[] = Array.from({ length: 10 }, (_, i) => ({
      id: `R${i + 1}`,
      source: `SRC_${i + 1}`,
      type: "discount",
      amount: { kind: "fixed", minor: 5000 },
      event: "ORDER_PLACED",
      maxUses: 4,
      blockedBy: [],
    }));

    const messages: SearchWorkerMessage[] = [];
    processSearchWorkerRequest(
      {
        requestId: 7,
        input: {
          product: { price: 100000, cost: 75000 },
          floor: 0,
          events: ["ORDER_PLACED"],
          maxSteps: 6,
          maxStates: 5000,
          rules,
        },
      },
      (msg) => messages.push(msg),
    );

    const progressMsgs = messages.filter((m) => m.type === "progress");
    const resultMsgs = messages.filter((m) => m.type === "result");

    expect(progressMsgs.length).toBeGreaterThanOrEqual(2);
    expect(resultMsgs.length).toBe(1);
    expect(resultMsgs[0]?.requestId).toBe(7);
  });

  it("supports cancellation cleanly via shouldCancel and handle.cancel()", async () => {
    const messages: SearchWorkerMessage[] = [];
    processSearchWorkerRequest(
      {
        requestId: 9,
        input: {
          product: { price: 100000, cost: 75000 },
          floor: 0,
          events: ["ORDER_PLACED"],
          maxSteps: 6,
          rules: [
            {
              id: "R1",
              source: "PROMO",
              type: "discount",
              amount: { kind: "fixed", minor: 10000 },
              event: "ORDER_PLACED",
              maxUses: 5,
              blockedBy: [],
            },
          ],
        },
      },
      (msg) => messages.push(msg),
      () => true,
    );

    expect(messages.length).toBe(1);
    const finalMsg = messages[0];
    expect(finalMsg?.type).toBe("result");
    if (finalMsg?.type === "result") {
      expect(finalMsg.result.status).toBe("SEARCH_STOPPED");
      expect(finalMsg.result.canceled).toBe(true);
    }

    // Also test runSearchInWorker cancellation in non-Worker environment
    const handle = runSearchInWorker({
      product: { price: 100000, cost: 75000 },
      floor: 0,
      events: ["ORDER_PLACED"],
      maxSteps: 6,
      rules: [],
    });
    handle.cancel();
    const outcome = await handle.promise;
    expect(outcome.kind).toBe("canceled");
  });

  it("emits an error message when given invalid non-integer inputs", () => {
    const messages: SearchWorkerMessage[] = [];
    processSearchWorkerRequest(
      {
        requestId: 11,
        input: {
          product: { price: 100.5, cost: 50 },
          floor: 0,
          events: [],
          maxSteps: 6,
          rules: [],
        },
      },
      (msg) => messages.push(msg),
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]?.type).toBe("error");
  });
});
