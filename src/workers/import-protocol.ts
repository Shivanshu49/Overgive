import type { GiveawayInput, LeakReport, OrderInput } from "@/engine/types";
import type { ImportProgress, ImportSummary } from "@/import/csv-import";

export type ImportWorkerRequest =
  | {
      kind?: "import";
      requestId: number;
      ordersCsv: string;
      giveawaysCsv: string;
      floor: number;
    }
  | {
      kind: "recompute";
      requestId: number;
      orders: readonly OrderInput[];
      giveaways: readonly GiveawayInput[];
      floor: number;
    };

export type ImportWorkerMessage =
  | {
      type: "progress";
      requestId: number;
      progress: ImportProgress;
    }
  | {
      type: "result";
      requestId: number;
      summary: ImportSummary;
      report: LeakReport | null;
    }
  | {
      type: "recompute-result";
      requestId: number;
      report: LeakReport;
    }
  | {
      type: "error";
      requestId: number;
      message: string;
    };
