import { describe, expect, it } from "vitest";
import { processImportWorkerRequest } from "@/workers/import-handler";
import type { ImportWorkerMessage } from "@/workers/import-protocol";

describe("Stage 4.2 import worker handler", () => {
  it("imports a 50,000-row orders file within limits and emits progress updates", () => {
    const orderLines = [
      "order_id,customer_id,ordered_at,currency,price,cost,item_returned",
    ];
    for (let i = 1; i <= 50_000; i += 1) {
      orderLines.push(`O-${i},C-${i},2026-10-01,INR,1000,750,false`);
    }
    const ordersCsv = orderLines.join("\n");
    const giveawaysCsv = [
      "giveaway_id,order_id,type,source,amount,occurred_at",
      "G-1,O-1,discount,PROMO,100,2026-10-01",
      "G-2,O-1,refund,LATE,100,2026-10-02",
      "G-3,O-1,credit_used,SUPPORT,100,2026-10-03",
    ].join("\n");

    const messages: ImportWorkerMessage[] = [];
    processImportWorkerRequest(
      {
        requestId: 1,
        ordersCsv,
        giveawaysCsv,
        floor: 0,
      },
      (msg) => messages.push(msg),
    );

    const progressMsgs = messages.filter((m) => m.type === "progress");
    const resultMsgs = messages.filter((m) => m.type === "result");

    expect(progressMsgs.length).toBeGreaterThanOrEqual(5);
    expect(resultMsgs).toHaveLength(1);
    const res = resultMsgs[0];
    if (res?.type === "result") {
      expect(res.summary.stopped).toBe(false);
      expect(res.summary.validOrderCount).toBe(50_000);
      expect(res.report?.summary.COMBINED_LEAK.count).toBe(1);
      expect(res.report?.summary.COMBINED_LEAK.leakTotal).toBe(5000);
    }
  });
});
