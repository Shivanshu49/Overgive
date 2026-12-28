import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "./money";

export const GiveawayTypeSchema = z.enum(["discount", "refund", "credit_used"]);

export const FixedAmountSchema = z.object({
  kind: z.literal("fixed"),
  minor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

export const PercentAmountSchema = z.object({
  kind: z.literal("percent"),
  percent: z.number().gt(0).lte(100),
  maxMinor: z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
});

export const RuleAmountSchema = z.discriminatedUnion("kind", [
  FixedAmountSchema,
  PercentAmountSchema,
]);

export const RuleSchema = z.object({
  id: z.string().trim().min(1),
  source: z.string().trim().min(1),
  type: GiveawayTypeSchema,
  amount: RuleAmountSchema,
  event: z.string().trim().min(1),
  maxUses: z.number().int().min(1).max(10),
  minPrice: z
    .number()
    .int()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
  blockedBy: z.array(z.string().trim().min(1)).default([]),
  mustBePaid: z.boolean().optional(),
});

export const TestProductSchema = z.object({
  name: z.string().trim().min(1).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).optional(),
  price: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  cost: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
});

export const LossPathInputSchema = z
  .object({
    product: TestProductSchema,
    floor: z
      .number()
      .int()
      .min(-Number.MAX_SAFE_INTEGER)
      .max(Number.MAX_SAFE_INTEGER)
      .default(0),
    events: z.array(z.string().trim().min(1)),
    maxSteps: z.number().int().min(1).max(20).default(6),
    maxStates: z.number().int().min(1).max(200_000).default(200_000),
    rules: z.array(RuleSchema),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.rules.forEach((rule, index) => {
      if (seen.has(rule.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["rules", index, "id"],
          message: `Duplicate rule ID: ${rule.id}`,
        });
      }
      seen.add(rule.id);
    });
  });

export type RuleAmount = z.infer<typeof RuleAmountSchema>;
export type GiveawayRule = z.infer<typeof RuleSchema>;
export type TestProduct = z.infer<typeof TestProductSchema>;
export type LossPathInput = z.infer<typeof LossPathInputSchema>;

/**
 * Per D-29: if mustBePaid is absent, it defaults to true for refunds and false for other types.
 */
export function isRuleMustBePaid(rule: Pick<GiveawayRule, "type" | "mustBePaid">): boolean {
  if (rule.mustBePaid !== undefined) {
    return rule.mustBePaid;
  }
  return rule.type === "refund";
}

/**
 * Computes the giveaway amount in integer minor units for a rule against a list price.
 * Percent amounts use the list price and round down to a minor unit using BigInt arithmetic.
 */
export function resolveRuleAmount(
  rule: Pick<GiveawayRule, "amount">,
  price: number,
): number {
  if (!Number.isSafeInteger(price) || price < 0) {
    throw new RangeError(`price must be a non-negative safe integer, got ${String(price)}`);
  }
  if (rule.amount.kind === "fixed") {
    return rule.amount.minor;
  }
  const basisPoints = BigInt(Math.round(rule.amount.percent * 100));
  const rawMinor = Number((BigInt(price) * basisPoints) / 10000n);
  if (rule.amount.maxMinor !== undefined) {
    return Math.min(rawMinor, rule.amount.maxMinor);
  }
  return rawMinor;
}
