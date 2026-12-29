import { describe, expect, it } from "vitest";
import { buildReport } from "@/engine/report";
import type { GiveawayInput, OrderInput } from "@/engine/types";
import { runReportRecomputeInWorker } from "@/workers/import-client";
import { processImportWorkerRequest } from "@/workers/import-handler";
import type { ImportWorkerMessage } from "@/workers/import-protocol";

const ORDERS: OrderInput[] = [
  {
    orderId: "O-1",
    customerId: "C-1",
    orderedAt: "2026-10-01",
    currency: "INR",
    price: 100_000,
    cost: 75_000,
    itemReturned: false,
  },
];

const GIVEAWAYS: GiveawayInput[] = [
  {
    giveawayId: "G-1",
    orderId: "O-1",
    type: "discount",
    source: "PROMO",
    amount: 10_000,
    occurredAt: "2026-10-01",
  },
  {
    giveawayId: "G-2",
    orderId: "O-1",
    type: "credit_used",
    source: "SUPPORT",
    amount: 10_000,
    occurredAt: "2026-10-02",
  },
];

describe("Import worker floor recomputation", () => {
  it("recomputes report for a new profit floor matching buildReport", () => {
    const messages: ImportWorkerMessage[] = [];
    processImportWorkerRequest(
      {
        kind: "recompute",
        requestId: 7,
        orders: ORDERS,
        giveaways: GIVEAWAYS,
        floor: 10_000,
      },
      (msg) => messages.push(msg),
    );

    expect(messages).toHaveLength(1);
    const msg = messages[0];
    expect(msg?.type).toBe("recompute-result");
    if (msg?.type === "recompute-result") {
      expect(msg.requestId).toBe(7);
      expect(msg.report).toEqual(buildReport(ORDERS, GIVEAWAYS, 10_000));
    }
  });

  it("supports async runReportRecomputeInWorker and cancellation", async () => {
    const handle = runReportRecomputeInWorker({
      orders: ORDERS,
      giveaways: GIVEAWAYS,
      floor: 10_000,
    });
    const outcome = await handle.promise;
    expect(outcome.kind).toBe("done");
    if (outcome.kind === "done") {
      expect(outcome.report.summary.COMBINED_LEAK.count).toBe(1);
      expect(outcome.report.summary.COMBINED_LEAK.leakTotal).toBe(5_000);
    }

    const cancelHandle = runReportRecomputeInWorker({
      orders: ORDERS,
      giveaways: GIVEAWAYS,
      floor: 10_000,
    });
    cancelHandle.cancel();
    const canceled = await cancelHandle.promise;
    expect(canceled.kind).toBe("canceled");
  });
});
