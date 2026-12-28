import { describe, expect, it } from "vitest";
import {
  createEmptyRuleDraft,
  parseRuleDraft,
  ruleToDraft,
} from "@/features/agent-test/rule-draft";
import { SAMPLE_AGENT_SCENARIO } from "@/features/agent-test/sample-data";

describe("rule form draft helpers", () => {
  it("round-trips existing rules through draft form values cleanly", () => {
    for (const rule of SAMPLE_AGENT_SCENARIO.rules) {
      const draft = ruleToDraft(rule);
      const parsed = parseRuleDraft(
        draft,
        SAMPLE_AGENT_SCENARIO.rules.map((r) => r.id),
        rule.id,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.rule.id).toBe(rule.id);
        expect(parsed.rule.amount).toEqual(rule.amount);
        expect(parsed.rule.event).toBe(rule.event);
      }
    }
  });

  it("rejects duplicate rule IDs and invalid amounts", () => {
    const draft = createEmptyRuleDraft(SAMPLE_AGENT_SCENARIO.rules);
    draft.id = "PROMO";
    const dup = parseRuleDraft(
      draft,
      SAMPLE_AGENT_SCENARIO.rules.map((r) => r.id),
      null,
    );
    expect(dup.ok).toBe(false);

    const badAmount = createEmptyRuleDraft([]);
    badAmount.fixedAmountText = "1,000.00";
    expect(parseRuleDraft(badAmount, [], null).ok).toBe(false);
  });

  it("parses percent rules with optional cap and minimum order price", () => {
    const draft = createEmptyRuleDraft([]);
    draft.amountKind = "percent";
    draft.percentText = "20";
    draft.maxAmountText = "150.00";
    draft.minPriceText = "500.00";
    const parsed = parseRuleDraft(draft, [], null);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.rule.amount).toEqual({
        kind: "percent",
        percent: 20,
        maxMinor: 15000,
      });
      expect(parsed.rule.minPrice).toBe(50000);
    }
  });
});
