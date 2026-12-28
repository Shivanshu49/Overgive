import { describe, expect, it } from "vitest";
import {
  ExtractRequestSchema,
  ExtractionResponseSchema,
  MAX_INSTRUCTION_CHARS,
} from "@/ai/extraction-schema";

describe("Stage 3.1 extraction schemas", () => {
  it("validates request input up to 10,000 characters and rejects empty or oversized text", () => {
    expect(MAX_INSTRUCTION_CHARS).toBe(10_000);
    expect(
      ExtractRequestSchema.safeParse({
        instructions: "Give 100 off on first order.",
        currency: "INR",
      }).success,
    ).toBe(true);

    expect(
      ExtractRequestSchema.safeParse({ instructions: "   ", currency: "INR" })
        .success,
    ).toBe(false);

    expect(
      ExtractRequestSchema.safeParse({
        instructions: "a".repeat(10_001),
        currency: "INR",
      }).success,
    ).toBe(false);
  });

  it("validates extracted rules with Stage 2 fields, exact quote, possible readings and unparsed text", () => {
    const parsed = ExtractionResponseSchema.safeParse({
      rules: [
        {
          quote: "Give up to 100 credit for loyal customers on complaints.",
          rule: {
            id: "LOYAL_CREDIT",
            source: "SUPPORT",
            type: "credit_used",
            amount: { kind: "fixed", minor: 10_000 },
            event: "COMPLAINT",
            maxUses: 1,
            blockedBy: [],
          },
          readings: [
            {
              label: "Once per order (max 100)",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10_000 },
                event: "COMPLAINT",
                maxUses: 1,
                blockedBy: [],
              },
            },
            {
              label: "Up to 3 separate credits on one order",
              rule: {
                id: "LOYAL_CREDIT",
                source: "SUPPORT",
                type: "credit_used",
                amount: { kind: "fixed", minor: 10_000 },
                event: "COMPLAINT",
                maxUses: 3,
                blockedBy: [],
              },
            },
          ],
          notes: "Text does not state whether 'up to 100' is per complaint or total per order.",
        },
      ],
      unparsed: ["Be polite and thank the customer for shopping with us."],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects extracted rules missing a quote or having invalid Stage 2 rule fields", () => {
    expect(
      ExtractionResponseSchema.safeParse({
        rules: [
          {
            quote: "",
            rule: {
              id: "R1",
              source: "PROMO",
              type: "discount",
              amount: { kind: "fixed", minor: 5000 },
              event: "ORDER_PLACED",
              maxUses: 1,
              blockedBy: [],
            },
            readings: [],
          },
        ],
        unparsed: [],
      }).success,
    ).toBe(false);
  });
});
