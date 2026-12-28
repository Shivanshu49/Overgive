import type {
  SearchInput,
  SearchProgress,
  SearchResult,
} from "@/engine/search";

export interface SearchWorkerRequest {
  requestId: number;
  input: SearchInput;
  limitedBudget?: number;
}

export type SearchWorkerMessage =
  | {
      type: "progress";
      requestId: number;
      progress: SearchProgress;
    }
  | {
      type: "result";
      requestId: number;
      result: SearchResult;
    }
  | {
      type: "error";
      requestId: number;
      message: string;
    };
