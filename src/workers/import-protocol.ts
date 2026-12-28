import type { LeakReport } from "@/engine/types";
import type { ImportProgress, ImportSummary } from "@/import/csv-import";

export interface ImportWorkerRequest {
  requestId: number;
  ordersCsv: string;
  giveawaysCsv: string;
  floor: number;
}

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
      type: "error";
      requestId: number;
      message: string;
    };
