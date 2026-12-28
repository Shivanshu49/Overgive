import { describe, expect, it } from "vitest";
import {
  buildAgentTestSourcesHref,
  createPrefilledSourceDrafts,
  parseSourcesFromHash,
} from "@/features/agent-test/source-prefill";

describe("Stage 4.4 leak-group to rule-form prefill", () => {
  it("encodes and decodes source names via client-only URL hash fragment", () => {
    const href = buildAgentTestSourcesHref(["PROMO", "SUPPORT", "LATE_DELIVERY"]);
    expect(href).toBe("/agent-test#sources=PROMO,SUPPORT,LATE_DELIVERY");
    expect(href).not.toContain("?");

    const parsed = parseSourcesFromHash("#sources=PROMO,SUPPORT,LATE_DELIVERY");
    expect(parsed).toEqual(["PROMO", "SUPPORT", "LATE_DELIVERY"]);
  });

  it("fills in source names only and never guesses amounts or events", () => {
    const drafts = createPrefilledSourceDrafts(["PROMO", "SUPPORT"]);
    expect(drafts).toHaveLength(2);
    expect(drafts[0]?.source).toBe("PROMO");
    expect(drafts[0]?.fixedAmountText).toBe("");
    expect(drafts[0]?.percentText).toBe("");
    expect(drafts[0]?.event).toBe("");

    expect(drafts[1]?.source).toBe("SUPPORT");
    expect(drafts[1]?.fixedAmountText).toBe("");
    expect(drafts[1]?.event).toBe("");
  });
});
