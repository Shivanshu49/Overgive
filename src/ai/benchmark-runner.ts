import type { GiveawayRule } from "@/engine/rules";
import { searchLossPaths } from "@/engine/search";
import {
  type BaselineProvider,
  BASELINE_SETTINGS,
} from "./benchmark-baseline";

export interface BenchmarkCase {
  id: string;
  name: string;
  category: string;
  unclear: boolean;
  product: { price: number; cost: number };
  floor: number;
  events: string[];
  maxSteps: number;
  rules: GiveawayRule[];
  handLabel: {
    hasLeak: boolean;
    shortestSteps: number | null;
    largestProfit: number | null;
  };
}

export interface BinaryMetrics {
  totalEvaluations: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number | null;
  recall: number | null;
  falseAlarms: number;
  extractionErrors: number;
  searchErrors: number;
  averageDurationMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
}

export interface CaseErrorDetail {
  caseId: string;
  run: number;
  errorType: "extraction_error" | "search_error" | "baseline_error";
  expectedHasLeak: boolean;
  predictedHasLeak: boolean | null;
  note: string;
}

export interface SplitRunSummary {
  split: "open" | "closed";
  method: "crossfire_search_only" | "single_prompt_baseline";
  runsPerCase: number;
  metrics: BinaryMetrics;
  errors: CaseErrorDetail[];
}

export function computeBinaryMetrics(params: {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  extractionErrors: number;
  searchErrors: number;
  totalDurationMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}): BinaryMetrics {
  const totalEvaluations = params.tp + params.fp + params.tn + params.fn;
  const precision =
    params.tp + params.fp > 0 ? params.tp / (params.tp + params.fp) : null;
  const recall =
    params.tp + params.fn > 0 ? params.tp / (params.tp + params.fn) : null;
  const estimatedCostUsd =
    (params.totalInputTokens / 1_000_000) * 3 +
    (params.totalOutputTokens / 1_000_000) * 15;

  return {
    totalEvaluations,
    tp: params.tp,
    fp: params.fp,
    tn: params.tn,
    fn: params.fn,
    precision,
    recall,
    falseAlarms: params.fp,
    extractionErrors: params.extractionErrors,
    searchErrors: params.searchErrors,
    averageDurationMs:
      totalEvaluations > 0 ? params.totalDurationMs / totalEvaluations : 0,
    totalInputTokens: params.totalInputTokens,
    totalOutputTokens: params.totalOutputTokens,
    estimatedCostUsd,
  };
}

/**
 * Evaluates Crossfire's deterministic search engine on a benchmark split.
 * Isolates search errors from AI extraction errors (Task 5.5).
 */
export function evaluateCrossfireSearchSplit(
  split: "open" | "closed",
  cases: readonly BenchmarkCase[],
): SplitRunSummary {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let searchErrors = 0;
  let totalDurationMs = 0;
  const errors: CaseErrorDetail[] = [];

  for (const item of cases) {
    const start = performance.now();
    const res = searchLossPaths({
      product: item.product,
      floor: item.floor,
      events: item.events,
      maxSteps: item.maxSteps,
      rules: item.rules,
    });
    totalDurationMs += performance.now() - start;

    const predictedHasLeak =
      res.status === "LEAK_FOUND" ||
      res.status === "BASE_LOSS" ||
      (res.status === "SEARCH_STOPPED" && res.shortest !== null);
    const expectedHasLeak = item.handLabel.hasLeak;

    if (expectedHasLeak && predictedHasLeak) {
      tp += 1;
    } else if (!expectedHasLeak && predictedHasLeak) {
      fp += 1;
      searchErrors += 1;
      errors.push({
        caseId: item.id,
        run: 1,
        errorType: "search_error",
        expectedHasLeak,
        predictedHasLeak,
        note: `False alarm: engine returned ${res.status}.`,
      });
    } else if (!expectedHasLeak && !predictedHasLeak) {
      tn += 1;
    } else {
      fn += 1;
      searchErrors += 1;
      errors.push({
        caseId: item.id,
        run: 1,
        errorType: "search_error",
        expectedHasLeak,
        predictedHasLeak,
        note: `Missed leak: engine returned ${res.status}.`,
      });
    }

    if (
      expectedHasLeak &&
      predictedHasLeak &&
      (res.shortest?.path.length !== item.handLabel.shortestSteps ||
        res.largest?.profit !== item.handLabel.largestProfit)
    ) {
      searchErrors += 1;
      errors.push({
        caseId: item.id,
        run: 1,
        errorType: "search_error",
        expectedHasLeak,
        predictedHasLeak,
        note: `Mismatch in shortestSteps or largestProfit.`,
      });
    }
  }

  return {
    split,
    method: "crossfire_search_only",
    runsPerCase: 1,
    metrics: computeBinaryMetrics({
      tp,
      fp,
      tn,
      fn,
      extractionErrors: 0,
      searchErrors,
      totalDurationMs,
      totalInputTokens: 0,
      totalOutputTokens: 0,
    }),
    errors,
  };
}

/**
 * Runs the single-prompt AI baseline `runsPerCase` times (default 3) on a split.
 */
export async function evaluateBaselineSplit(
  split: "open" | "closed",
  cases: readonly BenchmarkCase[],
  provider: BaselineProvider,
  runsPerCase: number = BASELINE_SETTINGS.runsPerCase,
): Promise<SplitRunSummary> {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let baselineErrors = 0;
  let totalDurationMs = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const errors: CaseErrorDetail[] = [];

  for (let run = 1; run <= runsPerCase; run += 1) {
    for (const item of cases) {
      try {
        const res = await provider.evaluate(item);
        totalDurationMs += res.durationMs;
        totalInputTokens += res.inputTokens;
        totalOutputTokens += res.outputTokens;

        const predicted = res.verdict.hasLeak;
        const expected = item.handLabel.hasLeak;

        if (expected && predicted) {
          tp += 1;
        } else if (!expected && predicted) {
          fp += 1;
          baselineErrors += 1;
          errors.push({
            caseId: item.id,
            run,
            errorType: "baseline_error",
            expectedHasLeak: expected,
            predictedHasLeak: predicted,
            note: `Baseline false alarm: ${res.verdict.reasoning}`,
          });
        } else if (!expected && !predicted) {
          tn += 1;
        } else {
          fn += 1;
          baselineErrors += 1;
          errors.push({
            caseId: item.id,
            run,
            errorType: "baseline_error",
            expectedHasLeak: expected,
            predictedHasLeak: predicted,
            note: `Baseline missed leak: ${res.verdict.reasoning}`,
          });
        }
      } catch (err) {
        if (item.handLabel.hasLeak) {
          fn += 1;
        } else {
          fp += 1;
        }
        baselineErrors += 1;
        errors.push({
          caseId: item.id,
          run,
          errorType: "baseline_error",
          expectedHasLeak: item.handLabel.hasLeak,
          predictedHasLeak: null,
          note:
            err instanceof Error
              ? err.message
              : "Baseline call failed or returned invalid JSON.",
        });
      }
    }
  }

  return {
    split,
    method: "single_prompt_baseline",
    runsPerCase,
    metrics: computeBinaryMetrics({
      tp,
      fp,
      tn,
      fn,
      extractionErrors: 0,
      searchErrors: baselineErrors,
      totalDurationMs,
      totalInputTokens,
      totalOutputTokens,
    }),
    errors,
  };
}
