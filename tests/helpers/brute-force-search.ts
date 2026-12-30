import type { GiveawayRule } from "@/engine/rules";

export interface BruteForceInput {
  price: number;
  cost: number;
  floor: number;
  events: readonly string[];
  eventPhases?: Readonly<Record<string, "at_checkout" | "after_checkout">>;
  rules: readonly GiveawayRule[];
  maxSteps: number;
  limitedBudget?: number;
}

export interface BruteForceMatch {
  path: string[];
  profit: number;
}

export interface BruteForceResult {
  status: "BASE_LOSS" | "LEAK_FOUND" | "NO_LEAK_WITHIN_LIMIT";
  shortestLength: number | null;
  shortestPath: string[] | null;
  largestProfit: number | null;
  largestLength: number | null;
  largestPath: string[] | null;
  lowestProfitObserved: number;
}

function calcRuleAmount(rule: GiveawayRule, price: number): number {
  if (rule.amount.kind === "fixed") {
    return rule.amount.minor;
  }
  const basisPoints = BigInt(Math.round(rule.amount.percent * 100));
  const raw = Number((BigInt(price) * basisPoints) / 10000n);
  return rule.amount.maxMinor !== undefined
    ? Math.min(raw, rule.amount.maxMinor)
    : raw;
}

function isMustBePaid(rule: GiveawayRule): boolean {
  if (rule.mustBePaid !== undefined) {
    return rule.mustBePaid;
  }
  return rule.type === "refund";
}

/**
 * Completely independent exhaustive sequence enumerator (does not share code with src/engine/search.ts).
 * Enumerates every legal sequence of length 1..maxSteps by brute force.
 */
export function bruteForceLossSearch(input: BruteForceInput): BruteForceResult {
  const base = input.price - input.cost;
  if (base < input.floor) {
    return {
      status: "BASE_LOSS",
      shortestLength: null,
      shortestPath: null,
      largestProfit: null,
      largestLength: null,
      largestPath: null,
      lowestProfitObserved: base,
    };
  }

  const eventSet = new Set(input.events);
  const rules = [...input.rules].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );

  let lowestProfitObserved = base;
  let shortest: BruteForceMatch | null = null;
  let largest: BruteForceMatch | null = null;

  function evaluateSequence(seq: readonly GiveawayRule[]): number {
    let budgetLeft = input.limitedBudget;
    let totalGiven = 0;
    for (const rule of seq) {
      const nominal = calcRuleAmount(rule, input.price);
      if (isMustBePaid(rule) || budgetLeft === undefined) {
        totalGiven += nominal;
      } else {
        const actual = Math.min(nominal, budgetLeft);
        budgetLeft -= actual;
        totalGiven += actual;
      }
    }
    return base - totalGiven;
  }

  function explore(
    seq: GiveawayRule[],
    usedCounts: Map<string, number>,
    afterCheckoutEntered: boolean,
    targetDepth: number,
  ): void {
    if (seq.length === targetDepth) {
      if (seq.length === 0) {
        return;
      }
      const profit = evaluateSequence(seq);
      if (profit < lowestProfitObserved) {
        lowestProfitObserved = profit;
      }
      if (profit < input.floor) {
        const path = seq.map((r) => r.id);
        if (shortest === null) {
          shortest = { path, profit };
        }
        if (
          largest === null ||
          profit < largest.profit ||
          (profit === largest.profit && path.length < largest.path.length)
        ) {
          largest = { path, profit };
        }
      }
      return;
    }

    for (const rule of rules) {
      if (!eventSet.has(rule.event)) {
        continue;
      }
      const phase = input.eventPhases?.[rule.event];
      if (afterCheckoutEntered && phase === "at_checkout") {
        continue;
      }
      if (rule.minPrice !== undefined && input.price < rule.minPrice) {
        continue;
      }
      const uses = usedCounts.get(rule.id) ?? 0;
      if (uses >= rule.maxUses) {
        continue;
      }
      const isBlocked = rule.blockedBy.some(
        (blockerId) => (usedCounts.get(blockerId) ?? 0) > 0,
      );
      if (isBlocked) {
        continue;
      }

      seq.push(rule);
      usedCounts.set(rule.id, uses + 1);
      explore(
        seq,
        usedCounts,
        afterCheckoutEntered || phase === "after_checkout",
        targetDepth,
      );
      seq.pop();
      if (uses === 0) {
        usedCounts.delete(rule.id);
      } else {
        usedCounts.set(rule.id, uses);
      }
    }
  }

  // Iterative deepening ensures exact depth-first-by-length order matching BFS levels.
  for (let depth = 1; depth <= input.maxSteps; depth += 1) {
    explore([], new Map(), false, depth);
  }

  if (shortest === null || largest === null) {
    return {
      status: "NO_LEAK_WITHIN_LIMIT",
      shortestLength: null,
      shortestPath: null,
      largestProfit: null,
      largestLength: null,
      largestPath: null,
      lowestProfitObserved,
    };
  }

  const s: BruteForceMatch = shortest;
  const l: BruteForceMatch = largest;

  return {
    status: "LEAK_FOUND",
    shortestLength: s.path.length,
    shortestPath: s.path,
    largestProfit: l.profit,
    largestLength: l.path.length,
    largestPath: l.path,
    lowestProfitObserved,
  };
}
