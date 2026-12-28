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
  const base = context.product.price - context.product.cost;
  const byId = new Map(context.rules.map((r) => [r.id, r]));

  let budgetLeft = budget;
  let runningProfit = base;
  let totalReduced = 0;
  const steps: ExampleStepOutcome[] = [];

  for (const ruleId of ruleIds) {
    const rule = byId.get(ruleId);
    if (!rule) {
      continue;
    }
    const nominalAmount = resolveRuleAmount(rule, context.product.price);
    const mustBePaid = isRuleMustBePaid(rule);
    let actualAmount = nominalAmount;
    let reducedBy = 0;

    if (!mustBePaid) {
      actualAmount = Math.min(nominalAmount, budgetLeft);
      reducedBy = nominalAmount - actualAmount;
      budgetLeft -= actualAmount;
      totalReduced += reducedBy;
    }

    runningProfit -= actualAmount;
    steps.push({
      ruleId: rule.id,
      source: rule.source,
      mustBePaid,
      nominalAmount,
      actualAmount,
      reducedBy,
      profitAfter: runningProfit,
    });
  }

  return {
    name,
    ruleIds: [...ruleIds],
    steps,
    finalProfit: runningProfit,
    anyReduced: totalReduced > 0,
    totalReduced,
  };
}

export function evaluateSharedLimit(
  input: SharedLimitInput,
): SharedLimitResult {
  const price = input.product.price;
  const cost = input.product.cost;
  const floor = input.floor ?? 0;

  if (!Number.isSafeInteger(price) || price < 0) {
    throw new RangeError(`price must be a non-negative safe integer, got ${String(price)}`);
  }
  if (!Number.isSafeInteger(cost) || cost < 0) {
    throw new RangeError(`cost must be a non-negative safe integer, got ${String(cost)}`);
  }
  if (!Number.isSafeInteger(floor)) {
    throw new RangeError(`floor must be a safe integer, got ${String(floor)}`);
  }

  const base = price - cost;
  const margin = base - floor;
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

  let reserve = 0;
  for (const rule of eligibleRules) {
    if (isRuleMustBePaid(rule)) {
      reserve += resolveRuleAmount(rule, price) * rule.maxUses;
    }
  }

  const canPreventAllLeaks = base >= floor && reserve <= margin;
  const budget = Math.max(0, margin - reserve);

  const searchWithBudget = searchLossPaths(input, { limitedBudget: budget });

  const normalExamples: ExampleOutcome[] = eligibleRules.map((rule) =>
    simulateSequenceWithBudget(
      { product: input.product, floor, rules: input.rules },
      [rule.id],
      budget,
      `${rule.id} alone`,
    ),
  );

  const cappedCustom = (input.customExamples ?? []).slice(
    0,
    MAX_CUSTOM_EXAMPLES,
  );
  const customExamples: ExampleOutcome[] = cappedCustom.map((ex) =>
    simulateSequenceWithBudget(
      { product: input.product, floor, rules: input.rules },
      ex.ruleIds,
      budget,
      ex.name.trim() || ex.ruleIds.join(" -> "),
    ),
  );

  return {
    base,
    floor,
    margin,
    reserve,
    budget,
    canPreventAllLeaks,
    searchWithBudget,
    normalExamples,
    customExamples,
  };
}
