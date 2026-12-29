import { describe, expect, it } from "vitest";
import {
  ExtractRequestSchema,
  ExtractionResponseSchema,
  MAX_INSTRUCTION_CHARS,
} from "@/ai/extraction-schema";

describe("Stage 3.1 extraction schemas (per-agent isolation)", () => {
  it("validates separate named agents with a combined 10,000-character limit", () => {
    expect(MAX_INSTRUCTION_CHARS).toBe(10_000);
    expect(
      ExtractRequestSchema.safeParse({
        agents: [
          { name: "PROMO", instructions: "Give 100 off on first order." },
          { name: "SUPPORT", instructions: "Give 50 credit on complaints." },
        ],
        currency: "INR",
      }).success,
    ).toBe(true);

    // Rejects empty agent list or blank fields
    expect(
      ExtractRequestSchema.safeParse({ agents: [], currency: "INR" }).success,
    ).toBe(false);
    expect(
      ExtractRequestSchema.safeParse({
        agents: [{ name: "  ", instructions: "Give 100 off." }],
        currency: "INR",
      }).success,
    ).toBe(false);
    expect(
      ExtractRequestSchema.safeParse({
        agents: [{ name: "PROMO", instructions: "   " }],
        currency: "INR",
      }).success,
    ).toBe(false);

    // Rejects combined instructions > 10,000 characters across agents
    expect(
      ExtractRequestSchema.safeParse({
        agents: [
          { name: "PROMO", instructions: "a".repeat(6_000) },
          { name: "SUPPORT", instructions: "b".repeat(4_001) },
        ],
        currency: "INR",
      }).success,
    ).toBe(false);

    // Accepts combined instructions equal to exactly 10,000 characters
    expect(
      ExtractRequestSchema.safeParse({
        agents: [
          { name: "PROMO", instructions: "a".repeat(6_000) },
          { name: "SUPPORT", instructions: "b".repeat(4_000) },
        ],
        currency: "INR",
      }).success,
    ).toBe(true);

    // Rejects duplicate agent names
    expect(
      ExtractRequestSchema.safeParse({
        agents: [
          { name: "PROMO", instructions: "Rule 1." },
          { name: "PROMO", instructions: "Rule 2." },
        ],
        currency: "INR",
      }).success,
    ).toBe(false);
  });

  it("validates extracted rules keeping their agent alongside quote, readings and unparsed text", () => {
    const parsed = ExtractionResponseSchema.safeParse({
      rules: [
        {
          agent: "SUPPORT",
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

  it("rejects extracted rules missing agent or quote", () => {
    expect(
      ExtractionResponseSchema.safeParse({
        rules: [
          {
            agent: "",
            quote: "Give 50 off.",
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

    expect(
      ExtractionResponseSchema.safeParse({
        rules: [
          {
            agent: "PROMO",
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
