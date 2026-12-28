import type {
  SearchInput,
  SearchProgress,
  SearchResult,
} from "@/engine/search";
import { searchLossPaths } from "@/engine/search";
import type {
  SearchWorkerMessage,
  SearchWorkerRequest,
} from "./search-protocol";

export type SearchWorkerOutcome =
  | { kind: "done"; result: SearchResult }
  | { kind: "canceled" };

export interface SearchWorkerHandle {
  promise: Promise<SearchWorkerOutcome>;
  cancel: () => void;
}

export interface RunSearchWorkerOptions {
  limitedBudget?: number;
  onProgress?: (progress: SearchProgress) => void;
}

let nextRequestId = 1;

/**
 * Runs loss-path search in a dedicated Web Worker with progress reporting and hard cancellation.
 * Falls back to synchronous execution only if Worker is unavailable in the runtime.
 */
export function runSearchInWorker(
  input: SearchInput,
  options?: RunSearchWorkerOptions,
): SearchWorkerHandle {
  const requestId = nextRequestId;
  nextRequestId += 1;

  if (typeof Worker === "undefined") {
    let canceled = false;
    const promise = Promise.resolve().then<SearchWorkerOutcome>(() => {
      if (canceled) {
        return { kind: "canceled" };
      }
      const result = searchLossPaths(input, {
        limitedBudget: options?.limitedBudget,
        onProgress: options?.onProgress,
        shouldCancel: () => canceled,
      });
      return result.canceled ? { kind: "canceled" } : { kind: "done", result };
    });
    return {
      promise,
      cancel: () => {
        canceled = true;
      },
    };
  }

  const worker = new Worker(new URL("./search.worker.ts", import.meta.url), {
    type: "module",
  });

  let settled = false;
  let resolvePromise!: (outcome: SearchWorkerOutcome) => void;
  let rejectPromise!: (error: Error) => void;

  const promise = new Promise<SearchWorkerOutcome>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  const cleanup = () => {
    worker.terminate();
  };

  worker.onmessage = (event: MessageEvent<SearchWorkerMessage>) => {
    if (settled) {
      return;
    }
    const msg = event.data;
    if (msg.requestId !== requestId) {
      return;
    }
    if (msg.type === "progress") {
      options?.onProgress?.(msg.progress);
      return;
    }
    settled = true;
    cleanup();
    if (msg.type === "result") {
      resolvePromise({ kind: "done", result: msg.result });
    } else {
      rejectPromise(new Error(msg.message));
    }
  };

  worker.onerror = () => {
    if (settled) {
      return;
    }
    settled = true;
    cleanup();
    rejectPromise(new Error("Search worker stopped unexpectedly. Try again."));
  };

  const payload: SearchWorkerRequest = {
    requestId,
    input,
    limitedBudget: options?.limitedBudget,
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
