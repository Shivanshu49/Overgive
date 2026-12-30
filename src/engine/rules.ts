import { z } from "zod";
import { MAX_DOMAIN_MONEY_MINOR, SUPPORTED_CURRENCIES } from "./money";

export const GiveawayTypeSchema = z.enum(["discount", "refund", "credit_used"]);

export const EventPhaseSchema = z.enum(["at_checkout", "after_checkout"]);
export type EventPhase = z.infer<typeof EventPhaseSchema>;

export const EventPhasesSchema = z.record(
  z.string().trim().min(1),
  EventPhaseSchema,
);

export const DEFAULT_EVENT_PHASES: Readonly<Record<string, EventPhase>> = {
  ORDER_PLACED: "at_checkout",
  DELIVERED_LATE: "after_checkout",
  COMPLAINT: "after_checkout",
};

const TWO_DECIMAL_PERCENT_RE = /^\d+(?:\.\d{1,2})?$/;

export const FixedAmountSchema = z.object({
  kind: z.literal("fixed"),
  minor: z.number().int().positive().max(MAX_DOMAIN_MONEY_MINOR),
});

export const PercentAmountSchema = z.object({
  kind: z.literal("percent"),
  percent: z
    .number()
    .gt(0)
    .lte(100)
    .refine(
      (v) => Number.isFinite(v) && TWO_DECIMAL_PERCENT_RE.test(String(v)),
      "Percentage must have at most 2 decimal places.",
    ),
  maxMinor: z
    .number()
    .int()
    .positive()
    .max(MAX_DOMAIN_MONEY_MINOR)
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
    .max(MAX_DOMAIN_MONEY_MINOR)
    .optional(),
  blockedBy: z.array(z.string().trim().min(1)).default([]),
  mustBePaid: z.boolean().optional(),
  upTo: z.boolean().optional(),
});

export const TestProductSchema = z.object({
  name: z.string().trim().min(1).optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).optional(),
  price: z.number().int().min(0).max(MAX_DOMAIN_MONEY_MINOR),
  cost: z.number().int().min(0).max(MAX_DOMAIN_MONEY_MINOR),
});

export const LossPathInputSchema = z
  .object({
    product: TestProductSchema,
    floor: z
      .number()
      .int()
      .min(-MAX_DOMAIN_MONEY_MINOR)
      .max(MAX_DOMAIN_MONEY_MINOR)
      .default(0),
    events: z.array(z.string().trim().min(1)),
    eventPhases: EventPhasesSchema.optional(),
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
          message: "Duplicate rule ID.",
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
export function isRuleMustBePaid(
  rule: Pick<GiveawayRule, "type" | "mustBePaid">,
): boolean {
  if (rule.mustBePaid !== undefined) {
    return rule.mustBePaid;
  }
  return rule.type === "refund";
}

function parsePercentToExactRatio(percent: number): {
  numerator: bigint;
  denominator: bigint;
} {
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
    throw new RangeError("percent must be greater than 0 and at most 100.");
  }
  const raw = percent.toString();
  const normalized = /e/i.test(raw)
    ? percent.toFixed(12).replace(/0+$/, "").replace(/\.$/, "")
    : raw;
  const dotIndex = normalized.indexOf(".");
  if (dotIndex === -1) {
    return {
      numerator: BigInt(normalized),
      denominator: 100n,
    };
  }
  const whole = normalized.slice(0, dotIndex);
  const frac = normalized.slice(dotIndex + 1);
  const scale = 10n ** BigInt(frac.length);
  return {
    numerator: BigInt(whole) * scale + BigInt(frac),
    denominator: 100n * scale,
  };
}

/**
 * Computes the giveaway amount in integer minor units for a rule against a list price.
 * Uses exact BigInt rational scaling and strictly rounds down to minor units (never Math.round).
 */
export function resolveRuleAmount(
  rule: Pick<GiveawayRule, "amount">,
  price: number,
): number {
  if (!Number.isSafeInteger(price) || price < 0) {
    throw new RangeError("price must be a non-negative safe integer.");
  }
  if (rule.amount.kind === "fixed") {
    return rule.amount.minor;
  }
  const { numerator, denominator } = parsePercentToExactRatio(
    rule.amount.percent,
  );
  const rawMinor = Number((BigInt(price) * numerator) / denominator);
  if (rule.amount.maxMinor !== undefined) {
    return Math.min(rawMinor, rule.amount.maxMinor);
  }
  return rawMinor;
}
