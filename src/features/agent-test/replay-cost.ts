export interface ReplayCostEstimate {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedUsdRange: string;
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
