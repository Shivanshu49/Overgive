import {
  type GiveawayRule,
  RuleSchema,
  isRuleMustBePaid,
} from "@/engine/rules";
import {
  MAX_DOMAIN_MONEY_MINOR,
  formatMinorPlain,
  parseMoney,
} from "@/engine/money";
import type { GiveawayType } from "@/engine/types";

export interface RuleDraft {
  id: string;
  source: string;
  type: GiveawayType;
  amountKind: "fixed" | "percent";
  fixedAmountText: string;
  percentText: string;
  maxAmountText: string;
  event: string;
  maxUsesText: string;
  minPriceText: string;
  blockedBy: string[];
  mustBePaid: boolean;
  upTo: boolean;
}

export function createEmptyRuleDraft(existingRules: readonly GiveawayRule[]): RuleDraft {
  let num = existingRules.length + 1;
  const ids = new Set(existingRules.map((r) => r.id));
  while (ids.has(`RULE_${num}`)) {
    num += 1;
  }
  return {
    id: `RULE_${num}`,
    source: `AGENT_${num}`,
    type: "discount",
    amountKind: "fixed",
    fixedAmountText: "100.00",
    percentText: "10",
    maxAmountText: "",
    event: "ORDER_PLACED",
    maxUsesText: "1",
    minPriceText: "",
    blockedBy: [],
    mustBePaid: false,
    upTo: false,
  };
}

export function ruleToDraft(rule: GiveawayRule): RuleDraft {
  return {
    id: rule.id,
    source: rule.source,
    type: rule.type,
    amountKind: rule.amount.kind,
    fixedAmountText:
      rule.amount.kind === "fixed" ? formatMinorPlain(rule.amount.minor) : "100.00",
    percentText:
      rule.amount.kind === "percent" ? String(rule.amount.percent) : "10",
    maxAmountText:
      rule.amount.kind === "percent" && rule.amount.maxMinor !== undefined
        ? formatMinorPlain(rule.amount.maxMinor)
        : "",
    event: rule.event,
    maxUsesText: String(rule.maxUses),
    minPriceText:
      rule.minPrice !== undefined ? formatMinorPlain(rule.minPrice) : "",
    blockedBy: [...rule.blockedBy],
    mustBePaid: isRuleMustBePaid(rule),
    upTo: Boolean(rule.upTo),
  };
}

export type ParseRuleDraftResult =
  | { ok: true; rule: GiveawayRule }
  | { ok: false; error: string };

export function parseRuleDraft(
  draft: RuleDraft,
  existingIds: readonly string[],
  editingId: string | null,
): ParseRuleDraftResult {
  const id = draft.id.trim();
  const source = draft.source.trim();
  const event = draft.event.trim();

  if (!id) {
    return { ok: false, error: "Enter a rule ID, for example PROMO_10." };
  }
  if (id !== editingId && existingIds.includes(id)) {
    return {
      ok: false,
      error: `Rule ID "${id}" already exists. Choose a different ID.`,
    };
  }
  if (!source) {
    return { ok: false, error: "Enter the agent or source name." };
  }
  if (!event) {
    return { ok: false, error: "Enter the event that triggers this rule." };
  }

  const maxUses = Number.parseInt(draft.maxUsesText.trim(), 10);
  if (
    !/^\d+$/.test(draft.maxUsesText.trim()) ||
    !Number.isInteger(maxUses) ||
    maxUses < 1 ||
    maxUses > 10
  ) {
    return {
      ok: false,
      error: "Max uses per order must be a whole number from 1 to 10.",
    };
  }

  let amount: GiveawayRule["amount"];
  if (draft.amountKind === "fixed") {
    const minor = parseMoney(draft.fixedAmountText, {
      maxMinor: MAX_DOMAIN_MONEY_MINOR,
    });
    if (minor === null || minor <= 0) {
      return {
        ok: false,
        error:
          "Enter a fixed amount above 0 with up to 2 decimal places (no commas or symbols).",
      };
    }
    amount = { kind: "fixed", minor };
  } else {
    const pctStr = draft.percentText.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(pctStr)) {
      return {
        ok: false,
        error: "Enter a percentage between 0.01 and 100.",
      };
    }
    const percent = Number(pctStr);
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
      return {
        ok: false,
        error: "Percentage must be more than 0 and at most 100.",
      };
    }
    let maxMinor: number | undefined;
    if (draft.maxAmountText.trim().length > 0) {
      const parsedMax = parseMoney(draft.maxAmountText, {
        maxMinor: MAX_DOMAIN_MONEY_MINOR,
      });
      if (parsedMax === null || parsedMax <= 0) {
        return {
          ok: false,
          error: "Maximum cap must be above 0 with up to 2 decimal places.",
        };
      }
      maxMinor = parsedMax;
    }
    amount = {
      kind: "percent",
      percent,
      ...(maxMinor !== undefined ? { maxMinor } : {}),
    };
  }

  let minPrice: number | undefined;
  if (draft.minPriceText.trim().length > 0) {
    const parsedMin = parseMoney(draft.minPriceText, {
      maxMinor: MAX_DOMAIN_MONEY_MINOR,
    });
    if (parsedMin === null || parsedMin < 0) {
      return {
        ok: false,
        error: "Minimum order price must be 0 or more with up to 2 decimal places.",
      };
    }
    minPrice = parsedMin;
  }

  const candidate = {
    id,
    source,
    type: draft.type,
    amount,
    event,
    maxUses,
    ...(minPrice !== undefined ? { minPrice } : {}),
    blockedBy: draft.blockedBy.filter((b) => b !== id),
    mustBePaid: draft.mustBePaid,
    ...(draft.upTo ? { upTo: true } : {}),
  };

  const validated = RuleSchema.safeParse(candidate);
  if (!validated.success) {
    return {
      ok: false,
      error: validated.error.issues[0]?.message ?? "Check the rule values and try again.",
    };
  }
  return { ok: true, rule: validated.data };
}
