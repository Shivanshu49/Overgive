import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "@/engine/money";
import { RuleSchema } from "@/engine/rules";

export const MAX_INSTRUCTION_CHARS = 10_000;

export const ExtractRequestSchema = z.object({
  instructions: z
    .string()
    .trim()
    .min(1, "Paste agent instructions before running rule extraction.")
    .max(
      MAX_INSTRUCTION_CHARS,
      `Instructions must be ${MAX_INSTRUCTION_CHARS.toLocaleString()} characters or fewer.`,
    ),
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
});

export const RuleReadingSchema = z.object({
  label: z.string().trim().min(1).max(200),
  rule: RuleSchema,
});

export const ExtractedRuleSchema = z.object({
  quote: z.string().min(1),
  rule: RuleSchema,
  readings: z.array(RuleReadingSchema).max(4).default([]),
  notes: z.string().trim().max(500).optional(),
});

export const ExtractionResponseSchema = z.object({
  rules: z.array(ExtractedRuleSchema).max(30),
  unparsed: z.array(z.string().trim().min(1)).max(100),
});

export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;
export type RuleReading = z.infer<typeof RuleReadingSchema>;
export type ExtractedRule = z.infer<typeof ExtractedRuleSchema>;
export type ExtractionResponse = z.infer<typeof ExtractionResponseSchema>;
