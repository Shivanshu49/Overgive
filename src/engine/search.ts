import type { GiveawayType } from "./types";
import {
  type GiveawayRule,
  type TestProduct,
  isRuleMustBePaid,
  resolveRuleAmount,
} from "./rules";

export const DEFAULT_MAX_STEPS = 6;
export const DEFAULT_MAX_STATES = 200_000;

export type SearchStatus =
  | "BASE_LOSS"
  | "LEAK_FOUND"
  | "NO_LEAK_WITHIN_LIMIT"
  | "SEARCH_STOPPED";

export interface SearchStep {
  stepNumber: number;
  ruleId: string;
  source: string;
  type: GiveawayType;
  event: string;
  nominalAmount: number;
  amount: number;
  reducedByBudget: boolean;
  profitAfter: number;
}

export interface SearchMatch {
  path: string[];
  steps: SearchStep[];
  profit: number;
  totalGiven: number;
}

export interface SearchProgress {
  statesExplored: number;
  currentDepth: number;
  maxSteps: number;
}

export interface SearchInput {
  product: Pick<TestProduct, "price" | "cost">;
  floor?: number;
  events: readonly string[];
  rules: readonly GiveawayRule[];
  maxSteps?: number;
  maxStates?: number;
}

export interface SearchOptions {
  /** Optional shared budget for giveaways that can be limited (non-mustBePaid). */
  limitedBudget?: number;
  onProgress?: (progress: SearchProgress) => void;
  shouldCancel?: () => boolean;
}

export interface SearchResult {
  status: SearchStatus;
  base: number;
  floor: number;
  maxSteps: number;
  maxStates: number;
  statesExplored: number;
  lowestProfitObserved: number;
  shortest: SearchMatch | null;
  largest: SearchMatch | null;
  canceled: boolean;
}

interface PreparedRule {
  rule: GiveawayRule;
  amount: number;
  mustBePaid: boolean;
  blockerIndices: number[];
}

interface BfsNode {
  counts: Uint8Array;
  parentIndex: number;
  ruleIndex: number;
  depth: number;
  mustBePaidSum: number;
  limitedSum: number;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function encodeCounts(counts: Uint8Array): string {
  let key = "";
  for (let i = 0; i < counts.length; i += 1) {
    key += String.fromCharCode(48 + (counts[i] ?? 0));
  }
  return key;
}

function computeTotalGiven(
  mustBePaidSum: number,
  limitedSum: number,
  limitedBudget: number | undefined,
): number {
  if (limitedBudget === undefined) {
    return mustBePaidSum + limitedSum;
  }
  return mustBePaidSum + Math.min(limitedBudget, limitedSum);
}

function buildMatch(
  nodes: readonly BfsNode[],
  nodeIndex: number,
  prepared: readonly PreparedRule[],
  base: number,
  limitedBudget: number | undefined,
): SearchMatch {
  const ruleIndices: number[] = [];
  let cursor = nodeIndex;
  while (cursor > 0) {
    const node = nodes[cursor]!;
    ruleIndices.push(node.ruleIndex);
    cursor = node.parentIndex;
  }
  ruleIndices.reverse();

  const path: string[] = [];
  const steps: SearchStep[] = [];
  let runningProfit = base;
  let totalGiven = 0;
  let budgetLeft = limitedBudget;

  for (let i = 0; i < ruleIndices.length; i += 1) {
    const item = prepared[ruleIndices[i]!]!;
    const nominalAmount = item.amount;
    let actualAmount = nominalAmount;
    let reducedByBudget = false;

    if (!item.mustBePaid && budgetLeft !== undefined) {
      actualAmount = Math.min(nominalAmount, budgetLeft);
      reducedByBudget = actualAmount < nominalAmount;
      budgetLeft -= actualAmount;
    }

    runningProfit -= actualAmount;
    totalGiven += actualAmount;
    path.push(item.rule.id);
    steps.push({
      stepNumber: i + 1,
      ruleId: item.rule.id,
      source: item.rule.source,
      type: item.rule.type,
      event: item.rule.event,
      nominalAmount,
      amount: actualAmount,
      reducedByBudget,
      profitAfter: runningProfit,
    });
  }

  return {
    path,
    steps,
    profit: runningProfit,
    totalGiven,
  };
}

export function searchLossPaths(
  input: SearchInput,
  options?: SearchOptions,
): SearchResult {
  const price = input.product.price;
  const cost = input.product.cost;
  const floor = input.floor ?? 0;
  const maxSteps = input.maxSteps ?? DEFAULT_MAX_STEPS;
  const maxStates = input.maxStates ?? DEFAULT_MAX_STATES;
  const limitedBudget = options?.limitedBudget;

  if (!Number.isSafeInteger(price) || price < 0) {
    throw new RangeError(`price must be a non-negative safe integer, got ${String(price)}`);
  }
  if (!Number.isSafeInteger(cost) || cost < 0) {
    throw new RangeError(`cost must be a non-negative safe integer, got ${String(cost)}`);
  }
  if (!Number.isSafeInteger(floor)) {
    throw new RangeError(`floor must be a safe integer, got ${String(floor)}`);
  }
  if (
    limitedBudget !== undefined &&
    (!Number.isSafeInteger(limitedBudget) || limitedBudget < 0)
  ) {
    throw new RangeError(
      `limitedBudget must be a non-negative safe integer, got ${String(limitedBudget)}`,
    );
  }

  const base = price - cost;
  if (base < floor) {
    return {
      status: "BASE_LOSS",
      base,
      floor,
      maxSteps,
      maxStates,
      statesExplored: 0,
      lowestProfitObserved: base,
      shortest: null,
      largest: null,
      canceled: false,
    };
  }

  const selectedEvents = new Set(input.events);

  const sortedRules = [...input.rules]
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

  const indexById = new Map<string, number>();
  sortedRules.forEach((rule, index) => {
    indexById.set(rule.id, index);
  });

  const prepared: PreparedRule[] = sortedRules.map((rule) => {
    const blockerIndices: number[] = [];
    for (const blockerId of rule.blockedBy) {
      const idx = indexById.get(blockerId);
      if (idx !== undefined) {
        blockerIndices.push(idx);
      }
    }
    return {
      rule,
      amount: resolveRuleAmount(rule, price),
      mustBePaid: isRuleMustBePaid(rule),
      blockerIndices,
    };
  });

  const ruleCount = prepared.length;
  const initialCounts = new Uint8Array(ruleCount);
  const nodes: BfsNode[] = [
    {
      counts: initialCounts,
      parentIndex: -1,
      ruleIndex: -1,
      depth: 0,
      mustBePaidSum: 0,
      limitedSum: 0,
    },
  ];
  const visited = new Set<string>([encodeCounts(initialCounts)]);

  let head = 0;
  let stopped = false;
  let canceled = false;
  let lowestProfitObserved = base;
  let shortestNodeIndex = -1;
  let largestNodeIndex = -1;
  let largestProfit = Number.POSITIVE_INFINITY;
  let largestDepth = Number.POSITIVE_INFINITY;

  while (head < nodes.length) {
    if (options?.shouldCancel && head % 500 === 0 && options.shouldCancel()) {
      stopped = true;
      canceled = true;
      break;
    }

    const currentIndex = head;
    head += 1;
    const current = nodes[currentIndex]!;

    if (current.depth >= maxSteps) {
      continue;
    }

    for (let i = 0; i < ruleCount; i += 1) {
      const item = prepared[i]!;
      const uses = current.counts[i] ?? 0;
      if (uses >= item.rule.maxUses) {
        continue;
      }

      let blocked = false;
      for (let b = 0; b < item.blockerIndices.length; b += 1) {
        const blockerIdx = item.blockerIndices[b]!;
        if ((current.counts[blockerIdx] ?? 0) > 0) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        continue;
      }

      const nextCounts = current.counts.slice();
      nextCounts[i] = uses + 1;
      const nextKey = encodeCounts(nextCounts);

      if (visited.has(nextKey)) {
        continue;
      }

      if (visited.size >= maxStates) {
        stopped = true;
        break;
      }

      visited.add(nextKey);
      const nextMustBePaidSum =
        current.mustBePaidSum + (item.mustBePaid ? item.amount : 0);
      const nextLimitedSum =
        current.limitedSum + (item.mustBePaid ? 0 : item.amount);
      const nextDepth = current.depth + 1;

      const nextNodeIndex = nodes.length;
      nodes.push({
        counts: nextCounts,
        parentIndex: currentIndex,
        ruleIndex: i,
        depth: nextDepth,
        mustBePaidSum: nextMustBePaidSum,
        limitedSum: nextLimitedSum,
      });

      const totalGiven = computeTotalGiven(
        nextMustBePaidSum,
        nextLimitedSum,
        limitedBudget,
      );
      const profit = base - totalGiven;

      if (profit < lowestProfitObserved) {
        lowestProfitObserved = profit;
      }

      if (profit < floor) {
        if (shortestNodeIndex === -1) {
          shortestNodeIndex = nextNodeIndex;
        }
        if (
          profit < largestProfit ||
          (profit === largestProfit && nextDepth < largestDepth)
        ) {
          largestNodeIndex = nextNodeIndex;
          largestProfit = profit;
          largestDepth = nextDepth;
        }
      }

      if (options?.onProgress && visited.size % 2000 === 0) {
        options.onProgress({
          statesExplored: visited.size,
          currentDepth: nextDepth,
          maxSteps,
        });
      }
    }

    if (stopped) {
      break;
    }
  }

  const shortest =
    shortestNodeIndex === -1
      ? null
      : buildMatch(nodes, shortestNodeIndex, prepared, base, limitedBudget);
  const largest =
    largestNodeIndex === -1
      ? null
      : buildMatch(nodes, largestNodeIndex, prepared, base, limitedBudget);

  let status: SearchStatus;
  if (stopped) {
    status = "SEARCH_STOPPED";
  } else if (shortest !== null) {
    status = "LEAK_FOUND";
  } else {
    status = "NO_LEAK_WITHIN_LIMIT";
  }

  return {
    status,
    base,
    floor,
    maxSteps,
    maxStates,
    statesExplored: visited.size,
    lowestProfitObserved,
    shortest,
    largest,
    canceled,
  };
}
