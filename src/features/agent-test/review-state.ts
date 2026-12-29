import type { ExtractedRule, RuleReading } from "@/ai/extraction-schema";
import type { GiveawayRule } from "@/engine/rules";

export interface ReviewableRule {
  key: string;
  agent: string;
  quote: string;
  rule: GiveawayRule;
  readings: RuleReading[];
  notes?: string;
  confirmed: boolean;
}

export function toReviewableRules(
  extracted: readonly ExtractedRule[],
): ReviewableRule[] {
  return extracted.map((item, idx) => ({
    key: `${item.agent}-${item.rule.id}-${idx}`,
    agent: item.agent,
    quote: item.quote,
    rule: item.rule,
    readings: item.readings,
    notes: item.notes,
    confirmed: false,
  }));
}

export function countUnconfirmedRules(items: readonly ReviewableRule[]): number {
  return items.filter((item) => !item.confirmed).length;
}

export function canRunSearchWithReviews(
  items: readonly ReviewableRule[],
): boolean {
  return countUnconfirmedRules(items) === 0;
}
