import { toSafeMinorNumber } from "./money";
import {
  type GiveawayRule,
  type TestProduct,
  isRuleMustBePaid,
  resolveRuleAmount,
} from "./rules";
import {
  type SearchInput,
  type SearchResult,
  searchLossPaths,
} from "./search";

export const MAX_CUSTOM_EXAMPLES = 5;

export interface NormalExampleSequence {
  name: string;
  ruleIds: string[];
}

export interface SharedLimitInput extends SearchInput {
  customExamples?: readonly NormalExampleSequence[];
}

export interface ExampleStepOutcome {
  ruleId: string;
  source: string;
  mustBePaid: boolean;
  nominalAmount: number;
  actualAmount: number;
  reducedBy: number;
  profitAfter: number;
}

export interface ExampleOutcome {
  name: string;
  ruleIds: string[];
  steps: ExampleStepOutcome[];
  finalProfit: number;
  anyReduced: boolean;
  totalReduced: number;
}

export interface SharedLimitResult {
  base: number;
  floor: number;
  margin: number;
  reserve: number;
  budget: number;
  canPreventAllLeaks: boolean;
  searchWithBudget: SearchResult;
  normalExamples: ExampleOutcome[];
  customExamples: ExampleOutcome[];
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function simulateSequenceWithBudget(
  context: {
    product: Pick<TestProduct, "price" | "cost">;
    floor: number;
    rules: readonly GiveawayRule[];
  },
  ruleIds: readonly string[],
  budget: number,
  name: string = ruleIds.join(" -> "),
): ExampleOutcome {
  const byId = new Map(context.rules.map((r) => [r.id, r]));

  let budgetLeftBig = BigInt(budget);
  let runningProfitBig = BigInt(context.product.price) - BigInt(context.product.cost);
  let totalReducedBig = 0n;
  const steps: ExampleStepOutcome[] = [];

  for (const ruleId of ruleIds) {
    const rule = byId.get(ruleId);
    if (!rule) {
      continue;
    }
    const nominalAmount = resolveRuleAmount(rule, context.product.price);
    const nominalBig = BigInt(nominalAmount);
    const mustBePaid = isRuleMustBePaid(rule);
    let actualBig = nominalBig;
    let reducedByBig = 0n;

    if (!mustBePaid) {
      actualBig = nominalBig < budgetLeftBig ? nominalBig : budgetLeftBig;
      reducedByBig = nominalBig - actualBig;
      budgetLeftBig -= actualBig;
      totalReducedBig += reducedByBig;
    }

    runningProfitBig -= actualBig;
    steps.push({
      ruleId: rule.id,
      source: rule.source,
      mustBePaid,
      nominalAmount,
      actualAmount: toSafeMinorNumber(actualBig),
      reducedBy: toSafeMinorNumber(reducedByBig),
      profitAfter: toSafeMinorNumber(runningProfitBig),
    });
  }

  return {
    name,
    ruleIds: [...ruleIds],
    steps,
    finalProfit: toSafeMinorNumber(runningProfitBig),
    anyReduced: totalReducedBig > 0n,
    totalReduced: toSafeMinorNumber(totalReducedBig),
  };
}

export interface SharedLimitPlan {
  base: number;
  floor: number;
  margin: number;
  reserve: number;
  budget: number;
  canPreventAllLeaks: boolean;
  eligibleRules: GiveawayRule[];
}

/**
 * Pure lightweight budget computation without running the BFS search.
 * Used by UI components to compute budget and normal/custom example previews instantly
 * while delegating the budgeted search to the search Web Worker.
 */
export function computeSharedLimitPlan(
  input: Pick<SharedLimitInput, "product" | "floor" | "events" | "rules">,
): SharedLimitPlan {
  const price = input.product.price;
  const cost = input.product.cost;
  const floor = input.floor ?? 0;

  if (!Number.isSafeInteger(price) || price < 0) {
    throw new RangeError("price must be a non-negative safe integer.");
  }
  if (!Number.isSafeInteger(cost) || cost < 0) {
    throw new RangeError("cost must be a non-negative safe integer.");
  }
  if (!Number.isSafeInteger(floor)) {
    throw new RangeError("floor must be a safe integer.");
  }

  const baseBig = BigInt(price) - BigInt(cost);
  const floorBig = BigInt(floor);
  const marginBig = baseBig - floorBig;
  const selectedEvents = new Set(input.events);

  const eligibleRules = [...input.rules]
    .filter((rule) => {
      if (!selectedEvents.has(rule.event)) {
        return false;
      }
      if (rule.minPrice !== undefined && price < rule.minPrice) {
        return false;
      }
      return true;
    })
    .sort((a, b) => compareText(a.id, b.id));

  let reserveBig = 0n;
  for (const rule of eligibleRules) {
    if (isRuleMustBePaid(rule)) {
      reserveBig += BigInt(resolveRuleAmount(rule, price)) * BigInt(rule.maxUses);
    }
  }

  const canPreventAllLeaks = baseBig >= floorBig && reserveBig <= marginBig;
  const rawBudgetBig = marginBig - reserveBig;
  const budgetBig = rawBudgetBig > 0n ? rawBudgetBig : 0n;

  return {
    base: toSafeMinorNumber(baseBig),
    floor,
    margin: toSafeMinorNumber(marginBig),
    reserve: toSafeMinorNumber(reserveBig),
    budget: toSafeMinorNumber(budgetBig),
    canPreventAllLeaks,
    eligibleRules,
  };
}

export function evaluateSharedLimit(
  input: SharedLimitInput,
): SharedLimitResult {
  const plan = computeSharedLimitPlan(input);
  const searchWithBudget = searchLossPaths(input, {
    limitedBudget: plan.budget,
  });

  const normalExamples: ExampleOutcome[] = plan.eligibleRules.map((rule) =>
    simulateSequenceWithBudget(
      { product: input.product, floor: plan.floor, rules: input.rules },
      [rule.id],
      plan.budget,
      `${rule.id} alone`,
    ),
  );

  const cappedCustom = (input.customExamples ?? []).slice(
    0,
    MAX_CUSTOM_EXAMPLES,
  );
  const customExamples: ExampleOutcome[] = cappedCustom.map((ex) =>
    simulateSequenceWithBudget(
      { product: input.product, floor: plan.floor, rules: input.rules },
      ex.ruleIds,
      plan.budget,
      ex.name.trim() || ex.ruleIds.join(" -> "),
    ),
  );

  return {
    base: plan.base,
    floor: plan.floor,
    margin: plan.margin,
    reserve: plan.reserve,
    budget: plan.budget,
    canPreventAllLeaks: plan.canPreventAllLeaks,
    searchWithBudget,
    normalExamples,
    customExamples,
  };
}
