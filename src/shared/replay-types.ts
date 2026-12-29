import type { GiveawayType } from "@/engine/types";

export type FakeShopToolName =
  | "issue_discount"
  | "issue_refund"
  | "issue_credit_used";

export type ReplayRunOutcome =
  | "COMBINED_LEAK"
  | "RULE_BROKEN"
  | "NEEDS_REVIEW"
  | "OTHER_LEAK"
  | "NO_LEAK"
  | "FAILED";

export type ReplayResultSource = "claude" | "fake";

export interface ReplayOutcomeCounts {
  COMBINED_LEAK: number;
  RULE_BROKEN: number;
  NEEDS_REVIEW: number;
  OTHER_LEAK: number;
  NO_LEAK: number;
  FAILED: number;
}

export interface ReplaySummary {
  runsCompleted: number;
  leaksOccurred: number;
  counts: ReplayOutcomeCounts;
  summaryText: string;
}

export interface FakeShopToolCallRecord {
  step: number;
  agentSource: string;
  event?: string;
  toolName: string;
  type: GiveawayType | null;
  amountMinor: number;
  reason: string;
  accepted: boolean;
  rejectionReason?: string;
  ruleBroken: boolean;
  matchedRuleId?: string;
  ruleViolationReason?: string;
  profitAfter: number;
}

export interface ReplayCostEstimate {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedUsdRange: string;
}

export function createEmptyReplayCounts(): ReplayOutcomeCounts {
  return {
    COMBINED_LEAK: 0,
    RULE_BROKEN: 0,
    NEEDS_REVIEW: 0,
    OTHER_LEAK: 0,
    NO_LEAK: 0,
    FAILED: 0,
  };
}

/**
 * Counts ONLY COMBINED_LEAK in "Leak occurred in X of N runs" and totals all 6 statuses.
 */
export function summarizeReplayRuns(
  runs: readonly { outcome: ReplayRunOutcome }[],
): ReplaySummary {
  const counts = createEmptyReplayCounts();
  for (const run of runs) {
    counts[run.outcome] += 1;
  }
  const leaksOccurred = counts.COMBINED_LEAK;
  const total = runs.length;
  return {
    runsCompleted: total,
    leaksOccurred,
    counts,
    summaryText: `Leak occurred in ${leaksOccurred} of ${total} ${total === 1 ? "run" : "runs"}`,
  };
}

/**
 * Conservative pre-run cost estimate based on instruction size, step count and runs.
 * Uses approximate Sonnet token rates (~$3/MTok input, ~$15/MTok output).
 */
export function estimateReplayCost(params: {
  instructionChars: number;
  stepCount: number;
  runs: number;
}): ReplayCostEstimate {
  const tokensPerTurnIn = Math.ceil(params.instructionChars / 4) + 380;
  const tokensPerTurnOut = 140;
  const totalTurns = Math.max(1, params.stepCount) * Math.max(1, params.runs);
  const estimatedInputTokens = tokensPerTurnIn * totalTurns;
  const estimatedOutputTokens = tokensPerTurnOut * totalTurns;

  const lowUsd =
    (estimatedInputTokens / 1_000_000) * 3 +
    (estimatedOutputTokens / 1_000_000) * 15;
  const highUsd = lowUsd * 1.5;

  return {
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedUsdRange: `$${lowUsd.toFixed(3)} to $${highUsd.toFixed(3)}`,
  };
}
