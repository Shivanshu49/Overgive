import { describe, expect, it } from "vitest";
import { verifyExtractedQuotes } from "@/ai/quote-check";
import { canRunSearchWithReviews } from "@/features/agent-test/review-state";
import {
  SAMPLE_AGENT_INSTRUCTIONS,
  SAMPLE_AGENT_UNPARSED,
  SAMPLE_CONFIRMED_REVIEW_ITEMS,
} from "@/features/agent-test/sample-data";

describe("Stage 3.11 offline sample run", () => {
  it("provides pre-confirmed rules with exact verbatim quotes and no AI call required", () => {
    expect(canRunSearchWithReviews(SAMPLE_CONFIRMED_REVIEW_ITEMS)).toBe(true);
    const checked = verifyExtractedQuotes(SAMPLE_AGENT_INSTRUCTIONS, {
      rules: SAMPLE_CONFIRMED_REVIEW_ITEMS.map((item) => ({
        quote: item.quote,
        rule: item.rule,
        readings: item.readings,
      })),
      unparsed: SAMPLE_AGENT_UNPARSED,
    });
    expect(checked.accepted).toHaveLength(3);
    expect(checked.rejected).toHaveLength(0);
  });
});
