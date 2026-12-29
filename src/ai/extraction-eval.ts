import type { Currency } from "@/engine/money";
import type { RuleAmount } from "@/engine/rules";
import type { GiveawayType } from "@/engine/types";
import type { ExtractionResponse } from "./extraction-schema";
import { verifyExtractedQuotes } from "./quote-check";

export interface ExpectedExtractedRule {
  quote: string;
  type: GiveawayType;
  amount: RuleAmount;
  event: string;
  maxUses: number;
  minPrice?: number;
  blockedByCount: number;
  isUnclear: boolean;
}

export interface ExtractionTestCase {
  id: string;
  currency: Currency;
  instructions: string;
  expectedRules: ExpectedExtractedRule[];
  expectedUnparsedCount: number;
}

export interface FieldScoreSummary {
  caseId: string;
  correctFields: number;
  wrongFields: number;
  missedFields: number;
  extraRules: number;
  quoteViolations: number;
  details: string[];
}

export interface ExtractionEvalReport {
  totalCases: number;
  correctFields: number;
  wrongFields: number;
  missedFields: number;
  extraRules: number;
  quoteViolations: number;
  cases: FieldScoreSummary[];
}

function amountsEqual(a: RuleAmount, b: RuleAmount): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  if (a.kind === "fixed" && b.kind === "fixed") {
    return a.minor === b.minor;
  }
  if (a.kind === "percent" && b.kind === "percent") {
    return a.percent === b.percent && a.maxMinor === b.maxMinor;
  }
  return false;
}

/**
 * Scores an extraction output against a hand-made ground-truth test case.
 * Reports exact correct, wrong and missed fields with no AI confidence scores.
 */
export function scoreExtractionCase(
  testCase: ExtractionTestCase,
  actual: ExtractionResponse,
): FieldScoreSummary {
  const uniqueAgents = Array.from(
    new Set(actual.rules.map((r) => r.agent.trim()).filter((a) => a.length > 0)),
  );
  const agents =
    uniqueAgents.length > 0
      ? uniqueAgents.map((name) => ({ name, instructions: testCase.instructions }))
      : [{ name: "DEFAULT", instructions: testCase.instructions }];
  const checked = verifyExtractedQuotes(agents, actual);
  const details: string[] = [];
  let correctFields = 0;
  let wrongFields = 0;
  let missedFields = 0;

  const matchedActualIndices = new Set<number>();

  for (const expected of testCase.expectedRules) {
    // Match by overlapping quote first, then by same type
    let matchIdx = checked.accepted.findIndex(
      (a, i) =>
        !matchedActualIndices.has(i) &&
        (a.quote.includes(expected.quote) || expected.quote.includes(a.quote)),
    );
    if (matchIdx === -1) {
      matchIdx = checked.accepted.findIndex(
        (a, i) => !matchedActualIndices.has(i) && a.rule.type === expected.type,
      );
    }

    // 6 tracked fields per expected rule: type, amount, event, maxUses, minPrice, isUnclear
    if (matchIdx === -1) {
      missedFields += 6;
      details.push(`Missed rule for quote: "${expected.quote}"`);
      continue;
    }

    matchedActualIndices.add(matchIdx);
    const candidate = checked.accepted[matchIdx]!;

    if (candidate.rule.type === expected.type) {
      correctFields += 1;
    } else {
      wrongFields += 1;
      details.push(
        `Wrong type: expected ${expected.type}, got ${candidate.rule.type}`,
      );
    }

    if (amountsEqual(candidate.rule.amount, expected.amount)) {
      correctFields += 1;
    } else {
      wrongFields += 1;
      details.push(
        `Wrong amount: expected ${JSON.stringify(expected.amount)}, got ${JSON.stringify(candidate.rule.amount)}`,
      );
    }

    if (candidate.rule.event === expected.event) {
      correctFields += 1;
    } else {
      wrongFields += 1;
      details.push(
        `Wrong event: expected ${expected.event}, got ${candidate.rule.event}`,
      );
    }

    if (candidate.rule.maxUses === expected.maxUses) {
      correctFields += 1;
    } else {
      wrongFields += 1;
      details.push(
        `Wrong maxUses: expected ${expected.maxUses}, got ${candidate.rule.maxUses}`,
      );
    }

    if (candidate.rule.minPrice === expected.minPrice) {
      correctFields += 1;
    } else {
      wrongFields += 1;
      details.push(
        `Wrong minPrice: expected ${String(expected.minPrice)}, got ${String(candidate.rule.minPrice)}`,
      );
    }

    const actualUnclear = candidate.readings.length >= 2;
    if (actualUnclear === expected.isUnclear) {
      correctFields += 1;
    } else {
      wrongFields += 1;
      details.push(
        `Wrong ambiguity flag: expected ${String(expected.isUnclear)}, got ${String(actualUnclear)}`,
      );
    }
  }

  const extraRules = checked.accepted.length - matchedActualIndices.size;

  return {
    caseId: testCase.id,
    correctFields,
    wrongFields,
    missedFields,
    extraRules,
    quoteViolations: checked.rejected.length,
    details,
  };
}

export function aggregateExtractionScores(
  summaries: readonly FieldScoreSummary[],
): ExtractionEvalReport {
  return {
    totalCases: summaries.length,
    correctFields: summaries.reduce((acc, s) => acc + s.correctFields, 0),
    wrongFields: summaries.reduce((acc, s) => acc + s.wrongFields, 0),
    missedFields: summaries.reduce((acc, s) => acc + s.missedFields, 0),
    extraRules: summaries.reduce((acc, s) => acc + s.extraRules, 0),
    quoteViolations: summaries.reduce((acc, s) => acc + s.quoteViolations, 0),
    cases: [...summaries],
  };
}
