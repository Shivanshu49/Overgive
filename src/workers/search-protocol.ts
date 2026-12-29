import type {
  EvaluateReadingsInput,
  ReadingsComparisonResult,
} from "@/engine/readings";
import type {
  SearchInput,
  SearchProgress,
  SearchResult,
} from "@/engine/search";

export type SearchWorkerRequest =
  | {
      kind?: "search";
      requestId: number;
      input: SearchInput;
      limitedBudget?: number;
    }
  | {
      kind: "readings";
      requestId: number;
      input: EvaluateReadingsInput;
    };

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
      type: "readings-result";
      requestId: number;
      comparison: ReadingsComparisonResult;
    }
  | {
      type: "error";
      requestId: number;
      message: string;
    };
