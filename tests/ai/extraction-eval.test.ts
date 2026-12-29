import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  type ExtractionTestCase,
  aggregateExtractionScores,
  scoreExtractionCase,
} from "@/ai/extraction-eval";

describe("Stage 3.6 extraction test set and field scorer", () => {
  const datasetPath = path.resolve(
    import.meta.dirname,
    "../../benchmark/extraction-test-set.json",
  );
  const raw = JSON.parse(fs.readFileSync(datasetPath, "utf8")) as {
    cases: ExtractionTestCase[];
  };

  it("contains 20 valid hand-made instruction cases with exact verbatim quotes", () => {
    expect(raw.cases).toHaveLength(20);
    const ids = new Set(raw.cases.map((c) => c.id));
    expect(ids.size).toBe(20);

    for (const c of raw.cases) {
      expect(c.instructions.length).toBeGreaterThan(0);
      for (const expectedRule of c.expectedRules) {
        expect(
          c.instructions.includes(expectedRule.quote),
          `${c.id} expected quote must appear verbatim in instructions`,
        ).toBe(true);
      }
    }
  });

  it("reports correct, wrong and missed fields accurately without confidence percents", () => {
    const sampleCase = raw.cases[0]!;
    const perfect = scoreExtractionCase(sampleCase, {
      rules: [
        {
          agent: "PROMO",
          quote: sampleCase.expectedRules[0]!.quote,
          rule: {
            id: "PROMO_1",
            source: "PROMO",
            type: "discount",
            amount: { kind: "fixed", minor: 10000 },
            event: "ORDER_PLACED",
            maxUses: 1,
            blockedBy: [],
          },
          readings: [],
        },
      ],
      unparsed: ["Always thank the shopper."],
    });
    expect(perfect.correctFields).toBe(6);
    expect(perfect.wrongFields).toBe(0);
    expect(perfect.missedFields).toBe(0);
    expect(perfect.quoteViolations).toBe(0);

    const partialWrong = scoreExtractionCase(sampleCase, {
      rules: [
        {
          agent: "PROMO",
          quote: sampleCase.expectedRules[0]!.quote,
          rule: {
            id: "PROMO_1",
            source: "PROMO",
            type: "discount",
            amount: { kind: "fixed", minor: 20000 }, // wrong amount
            event: "COMPLAINT", // wrong event
            maxUses: 1,
            blockedBy: [],
          },
          readings: [],
        },
      ],
      unparsed: [],
    });
    expect(partialWrong.correctFields).toBe(4);
    expect(partialWrong.wrongFields).toBe(2);
    expect(partialWrong.missedFields).toBe(0);

    const missed = scoreExtractionCase(sampleCase, {
      rules: [],
      unparsed: [sampleCase.instructions],
    });
    expect(missed.missedFields).toBe(6);

    const agg = aggregateExtractionScores([perfect, partialWrong, missed]);
    expect(agg.totalCases).toBe(3);
    expect(agg.correctFields).toBe(10);
    expect(agg.wrongFields).toBe(2);
    expect(agg.missedFields).toBe(6);
  });
});
