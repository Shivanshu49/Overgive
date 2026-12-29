import { buildReport } from "@/engine/report";
import type { GiveawayInput, LeakReport, OrderInput } from "@/engine/types";
import {
  type ImportProgress,
  type ImportSummary,
  importCsvFiles,
} from "@/import/csv-import";
import type {
  ImportWorkerMessage,
  ImportWorkerRequest,
} from "./import-protocol";

export type ImportWorkerOutcome =
  | { kind: "done"; summary: ImportSummary; report: LeakReport | null }
  | { kind: "canceled" };

export interface ImportWorkerHandle {
  promise: Promise<ImportWorkerOutcome>;
  cancel: () => void;
}

export type RecomputeWorkerOutcome =
  | { kind: "done"; report: LeakReport }
  | { kind: "canceled" };

export interface RecomputeWorkerHandle {
  promise: Promise<RecomputeWorkerOutcome>;
  cancel: () => void;
}

let nextImportRequestId = 1;

export function runImportInWorker(
  params: { ordersCsv: string; giveawaysCsv: string; floor: number },
  onProgress?: (progress: ImportProgress) => void,
): ImportWorkerHandle {
  const requestId = nextImportRequestId;
  nextImportRequestId += 1;

  if (typeof Worker === "undefined") {
    let canceled = false;
    const promise = Promise.resolve().then<ImportWorkerOutcome>(() => {
      if (canceled) {
        return { kind: "canceled" };
      }
      const summary = importCsvFiles(
        params.ordersCsv,
        params.giveawaysCsv,
        onProgress,
      );
      const report =
        !summary.stopped && summary.orders.length > 0
          ? buildReport(summary.orders, summary.giveaways, params.floor)
          : null;
      return { kind: "done", summary, report };
    });
    return {
      promise,
      cancel: () => {
        canceled = true;
      },
    };
  }

  const worker = new Worker(new URL("./import.worker.ts", import.meta.url), {
    type: "module",
  });

  let settled = false;
  let resolvePromise!: (outcome: ImportWorkerOutcome) => void;
  let rejectPromise!: (error: Error) => void;

  const promise = new Promise<ImportWorkerOutcome>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  const cleanup = () => {
    worker.terminate();
  };

  worker.onmessage = (event: MessageEvent<ImportWorkerMessage>) => {
    if (settled) {
      return;
    }
    const msg = event.data;
    if (msg.requestId !== requestId) {
      return;
    }
    if (msg.type === "progress") {
      onProgress?.(msg.progress);
      return;
    }
    settled = true;
    cleanup();
    if (msg.type === "result") {
      resolvePromise({
        kind: "done",
        summary: msg.summary,
        report: msg.report,
      });
    } else if (msg.type === "error") {
      rejectPromise(new Error(msg.message));
    } else {
      rejectPromise(new Error("Import worker returned an unexpected message."));
    }
  };

  worker.onerror = () => {
    if (settled) {
      return;
    }
    settled = true;
    cleanup();
    rejectPromise(new Error("Import worker stopped unexpectedly. Try again."));
  };

  const payload: ImportWorkerRequest = {
    kind: "import",
    requestId,
    ordersCsv: params.ordersCsv,
    giveawaysCsv: params.giveawaysCsv,
    floor: params.floor,
  };
  worker.postMessage(payload);

  return {
    promise,
    cancel: () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolvePromise({ kind: "canceled" });
    },
  };
}

export function runReportRecomputeInWorker(params: {
  orders: readonly OrderInput[];
  giveaways: readonly GiveawayInput[];
  floor: number;
}): RecomputeWorkerHandle {
  const requestId = nextImportRequestId;
  nextImportRequestId += 1;

  if (typeof Worker === "undefined") {
    let canceled = false;
    const promise = Promise.resolve().then<RecomputeWorkerOutcome>(() => {
      if (canceled) {
        return { kind: "canceled" };
      }
      return {
        kind: "done",
        report: buildReport(params.orders, params.giveaways, params.floor),
      };
    });
    return {
      promise,
      cancel: () => {
        canceled = true;
      },
    };
  }

  const worker = new Worker(new URL("./import.worker.ts", import.meta.url), {
    type: "module",
  });

  let settled = false;
  let resolvePromise!: (outcome: RecomputeWorkerOutcome) => void;
  let rejectPromise!: (error: Error) => void;

  const promise = new Promise<RecomputeWorkerOutcome>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  const cleanup = () => {
    worker.terminate();
  };

  worker.onmessage = (event: MessageEvent<ImportWorkerMessage>) => {
    if (settled) {
      return;
    }
    const msg = event.data;
    if (msg.requestId !== requestId) {
      return;
    }
    if (msg.type === "progress") {
      return;
    }
    settled = true;
    cleanup();
    if (msg.type === "recompute-result") {
      resolvePromise({ kind: "done", report: msg.report });
    } else if (msg.type === "error") {
      rejectPromise(new Error(msg.message));
    } else {
      rejectPromise(new Error("Report worker returned an unexpected message."));
    }
  };

  worker.onerror = () => {
    if (settled) {
      return;
    }
    settled = true;
    cleanup();
    rejectPromise(new Error("Report worker stopped unexpectedly. Try again."));
  };

  const payload: ImportWorkerRequest = {
    kind: "recompute",
    requestId,
    orders: params.orders,
    giveaways: params.giveaways,
    floor: params.floor,
  };
  worker.postMessage(payload);

  return {
    promise,
    cancel: () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolvePromise({ kind: "canceled" });
    },
  };
}
