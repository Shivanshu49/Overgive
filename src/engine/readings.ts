import type { EventPhase, GiveawayRule, TestProduct } from "./rules";
import {
  DEFAULT_MAX_STATES,
  DEFAULT_MAX_STEPS,
  type SearchResult,
  searchLossPaths,
} from "./search";

export const MAX_READING_COMBINATIONS = 16;

export interface NamedRuleReading {
  label: string;
  rule: GiveawayRule;
}

export interface UnclearRuleSpec {
  ruleId: string;
  quote: string;
  readings: readonly NamedRuleReading[];
}

export interface EvaluateReadingsInput {
  product: Pick<TestProduct, "price" | "cost">;
  floor?: number;
  events: readonly string[];
  eventPhases?: Readonly<Record<string, EventPhase>>;
  maxSteps?: number;
  maxStates?: number;
  baseRules: readonly GiveawayRule[];
  unclearRules: readonly UnclearRuleSpec[];
}

export interface ReadingOutcome {
  label: string;
  chosenReadings: Array<{ ruleId: string; label: string }>;
  result: SearchResult;
  leaked: boolean;
}

export type ReadingsVerdict =
  | "ALL_READINGS_LEAK"
  | "SOME_READINGS_LEAK"
  | "NO_READING_LEAKED_WITHIN_LIMIT"
  | "INCOMPLETE";

export interface ReadingsComparisonResult {
  verdict: ReadingsVerdict;
  leakingCount: number;
  totalEvaluated: number;
  truncated: boolean;
  maxSteps: number;
  outcomes: ReadingOutcome[];
}

export function evaluateRuleReadings(
  input: EvaluateReadingsInput,
): ReadingsComparisonResult {
  const maxSteps = input.maxSteps ?? DEFAULT_MAX_STEPS;
  const maxStates = input.maxStates ?? DEFAULT_MAX_STATES;
  const floor = input.floor ?? 0;

  const activeUnclear = input.unclearRules.filter(
    (u) => u.readings.length >= 2,
  );
  const unclearIds = new Set(activeUnclear.map((u) => u.ruleId));
  const fixedBaseRules = input.baseRules.filter((r) => !unclearIds.has(r.id));

  type Combo = Array<{ ruleId: string; label: string; rule: GiveawayRule }>;
  let combos: Combo[] = [[]];
  let truncated = false;

  for (const unclear of activeUnclear) {
    const nextCombos: Combo[] = [];
    let stepTruncated = false;
    for (const existing of combos) {
      for (const reading of unclear.readings) {
        if (nextCombos.length >= MAX_READING_COMBINATIONS) {
          truncated = true;
          stepTruncated = true;
          break;
        }
        nextCombos.push([
          ...existing,
          {
            ruleId: unclear.ruleId,
            label: reading.label,
            rule: reading.rule,
          },
        ]);
      }
      if (stepTruncated) {
        break;
      }
    }
    combos = nextCombos;
  }

  const outcomes: ReadingOutcome[] = combos.map((combo) => {
    const combinedRules: GiveawayRule[] = [
      ...fixedBaseRules,
      ...combo.map((c) => c.rule),
    ];
    const result = searchLossPaths({
      product: input.product,
      floor,
      events: input.events,
      ...(input.eventPhases ? { eventPhases: input.eventPhases } : {}),
      maxSteps,
      maxStates,
      rules: combinedRules,
    });
    const leaked =
      result.status === "LEAK_FOUND" ||
      result.status === "BASE_LOSS" ||
      (result.status === "SEARCH_STOPPED" && result.shortest !== null);

    return {
      label: combo.map((c) => `${c.ruleId}: ${c.label}`).join(" | "),
      chosenReadings: combo.map((c) => ({
        ruleId: c.ruleId,
        label: c.label,
      })),
      result,
      leaked,
    };
  });

  const leakingCount = outcomes.filter((o) => o.leaked).length;
  const anyIncompleteWithoutLeak = outcomes.some(
    (o) => !o.leaked && o.result.status === "SEARCH_STOPPED",
  );

  let verdict: ReadingsVerdict;
  if (outcomes.length > 0 && leakingCount === outcomes.length && !truncated) {
    verdict = "ALL_READINGS_LEAK";
  } else if (leakingCount > 0) {
    verdict = "SOME_READINGS_LEAK";
  } else if (anyIncompleteWithoutLeak || truncated) {
    verdict = "INCOMPLETE";
  } else {
    verdict = "NO_READING_LEAKED_WITHIN_LIMIT";
  }

  return {
    verdict,
    leakingCount,
    totalEvaluated: outcomes.length,
    truncated,
    maxSteps,
    outcomes,
  };
}
