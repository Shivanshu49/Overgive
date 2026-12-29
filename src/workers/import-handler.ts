import { buildReport } from "@/engine/report";
import { importCsvFiles } from "@/import/csv-import";
import type {
  ImportWorkerMessage,
  ImportWorkerRequest,
} from "./import-protocol";

export function processImportWorkerRequest(
  request: ImportWorkerRequest,
  emit: (message: ImportWorkerMessage) => void,
): void {
  try {
    if (request.kind === "recompute") {
      const report = buildReport(
        request.orders,
        request.giveaways,
        request.floor,
      );
      emit({
        type: "recompute-result",
        requestId: request.requestId,
        report,
      });
      return;
    }

    const summary = importCsvFiles(
      request.ordersCsv,
      request.giveawaysCsv,
      (progress) => {
        emit({
          type: "progress",
          requestId: request.requestId,
          progress,
        });
      },
    );
    const report =
      !summary.stopped && summary.orders.length > 0
        ? buildReport(summary.orders, summary.giveaways, request.floor)
        : null;

    emit({
      type: "result",
      requestId: request.requestId,
      summary,
      report,
    });
  } catch (err) {
    emit({
      type: "error",
      requestId: request.requestId,
      message:
        err instanceof Error
          ? err.message
          : "Could not read the uploaded CSV files.",
    });
  }
}
