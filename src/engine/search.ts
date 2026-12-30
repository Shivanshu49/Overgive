import { toSafeMinorNumber } from "./money";
import type { GiveawayType } from "./types";
import {
  type EventPhase,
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
  /** Optional event timing map. Once an after_checkout rule is used, no at_checkout rule can follow. */
  eventPhases?: Readonly<Record<string, EventPhase>>;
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
  phase: EventPhase | undefined;
  blockerIndices: number[];
}

interface BfsNode {
  counts: Uint8Array;
  parentIndex: number;
  ruleIndex: number;
  depth: number;
  afterCheckout: boolean;
  mustBePaidSum: bigint;
  limitedSum: bigint;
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
  mustBePaidSum: bigint,
  limitedSum: bigint,
  limitedBudget: bigint | undefined,
): bigint {
  if (limitedBudget === undefined) {
    return mustBePaidSum + limitedSum;
  }
  const cappedLimited =
    limitedSum < limitedBudget ? limitedSum : limitedBudget;
  return mustBePaidSum + cappedLimited;
}

function buildMatch(
  nodes: readonly BfsNode[],
  nodeIndex: number,
  prepared: readonly PreparedRule[],
  baseBig: bigint,
  limitedBudget: bigint | undefined,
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
  let runningProfitBig = baseBig;
  let totalGivenBig = 0n;
  let budgetLeftBig = limitedBudget;

  for (let i = 0; i < ruleIndices.length; i += 1) {
    const item = prepared[ruleIndices[i]!]!;
    const nominalAmount = item.amount;
    const nominalBig = BigInt(nominalAmount);
    let actualBig = nominalBig;
    let reducedByBudget = false;

    if (!item.mustBePaid && budgetLeftBig !== undefined) {
      actualBig = nominalBig < budgetLeftBig ? nominalBig : budgetLeftBig;
      reducedByBudget = actualBig < nominalBig;
      budgetLeftBig -= actualBig;
    }

    runningProfitBig -= actualBig;
    totalGivenBig += actualBig;
    path.push(item.rule.id);
    steps.push({
      stepNumber: i + 1,
      ruleId: item.rule.id,
      source: item.rule.source,
      type: item.rule.type,
      event: item.rule.event,
      nominalAmount,
      amount: toSafeMinorNumber(actualBig),
      reducedByBudget,
      profitAfter: toSafeMinorNumber(runningProfitBig),
    });
  }

  return {
    path,
    steps,
    profit: toSafeMinorNumber(runningProfitBig),
    totalGiven: toSafeMinorNumber(totalGivenBig),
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
    throw new RangeError("price must be a non-negative safe integer.");
  }
  if (!Number.isSafeInteger(cost) || cost < 0) {
    throw new RangeError("cost must be a non-negative safe integer.");
  }
  if (!Number.isSafeInteger(floor)) {
    throw new RangeError("floor must be a safe integer.");
  }
  if (
    limitedBudget !== undefined &&
    (!Number.isSafeInteger(limitedBudget) || limitedBudget < 0)
  ) {
    throw new RangeError("limitedBudget must be a non-negative safe integer.");
  }

  const baseBig = BigInt(price) - BigInt(cost);
  const floorBig = BigInt(floor);
  const limitedBudgetBig =
    limitedBudget !== undefined ? BigInt(limitedBudget) : undefined;
  const base = toSafeMinorNumber(baseBig);

  if (baseBig < floorBig) {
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
      phase: input.eventPhases?.[rule.event],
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
      afterCheckout: false,
      mustBePaidSum: 0n,
      limitedSum: 0n,
    },
  ];
  const visited = new Set<string>([encodeCounts(initialCounts)]);

  let head = 0;
  let stopped = false;
  let canceled = false;
  let lowestProfitObservedBig = baseBig;
  let shortestNodeIndex = -1;
  let largestNodeIndex = -1;
  let largestProfitBig: bigint | null = null;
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
      if (current.afterCheckout && item.phase === "at_checkout") {
        continue;
      }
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
      const amountBig = BigInt(item.amount);
      const nextMustBePaidSum =
        current.mustBePaidSum + (item.mustBePaid ? amountBig : 0n);
      const nextLimitedSum =
        current.limitedSum + (item.mustBePaid ? 0n : amountBig);
      const nextDepth = current.depth + 1;

      const nextNodeIndex = nodes.length;
      nodes.push({
        counts: nextCounts,
        parentIndex: currentIndex,
        ruleIndex: i,
        depth: nextDepth,
        afterCheckout: current.afterCheckout || item.phase === "after_checkout",
        mustBePaidSum: nextMustBePaidSum,
        limitedSum: nextLimitedSum,
      });

      const totalGivenBig = computeTotalGiven(
        nextMustBePaidSum,
        nextLimitedSum,
        limitedBudgetBig,
      );
      const profitBig = baseBig - totalGivenBig;

      if (profitBig < lowestProfitObservedBig) {
        lowestProfitObservedBig = profitBig;
      }

      if (profitBig < floorBig) {
        if (shortestNodeIndex === -1) {
          shortestNodeIndex = nextNodeIndex;
        }
        if (
          largestProfitBig === null ||
          profitBig < largestProfitBig ||
          (profitBig === largestProfitBig && nextDepth < largestDepth)
        ) {
          largestNodeIndex = nextNodeIndex;
          largestProfitBig = profitBig;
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
      : buildMatch(nodes, shortestNodeIndex, prepared, baseBig, limitedBudgetBig);
  const largest =
    largestNodeIndex === -1
      ? null
      : buildMatch(nodes, largestNodeIndex, prepared, baseBig, limitedBudgetBig);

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
    lowestProfitObserved: toSafeMinorNumber(lowestProfitObservedBig),
    shortest,
    largest,
    canceled,
  };
}
