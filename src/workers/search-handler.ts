import { evaluateRuleReadings } from "@/engine/readings";
import { searchLossPaths } from "@/engine/search";
import type {
  SearchWorkerMessage,
  SearchWorkerRequest,
} from "./search-protocol";

export function processSearchWorkerRequest(
  request: SearchWorkerRequest,
  emit: (message: SearchWorkerMessage) => void,
  shouldCancel?: () => boolean,
): void {
  try {
    if (request.kind === "readings") {
      const comparison = evaluateRuleReadings(request.input);
      emit({
        type: "readings-result",
        requestId: request.requestId,
        comparison,
      });
      return;
    }

    const result = searchLossPaths(request.input, {
      limitedBudget: request.limitedBudget,
      onProgress: (progress) => {
        emit({
          type: "progress",
          requestId: request.requestId,
          progress,
        });
      },
      shouldCancel,
    });
    emit({
      type: "result",
      requestId: request.requestId,
      result,
    });
  } catch (err) {
    emit({
      type: "error",
      requestId: request.requestId,
      message:
        err instanceof Error
          ? err.message
          : "Search failed due to invalid input.",
    });
  }
}
