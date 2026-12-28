import { type Currency, formatMoney } from "@/engine/money";
import type { SearchResult } from "@/engine/search";

export function describeProfitOutcome(
  profit: number,
  floor: number,
  currency: Currency,
): string {
  const formatted = formatMoney(profit, currency);
  if (profit < 0) {
    return `${formatted} loss`;
  }
  if (profit < floor) {
    return `${formatted} (below your limit of ${formatMoney(floor, currency)})`;
  }
  return `${formatted} profit`;
}

export function describeSearchHeadline(
  result: SearchResult,
  currency: Currency,
): { title: string; detail: string; tone: "loss" | "warn" | "ok" } {
  switch (result.status) {
    case "BASE_LOSS": {
      const isNegative = result.base < 0;
      return {
        tone: "loss",
        title: isNegative
          ? `Base profit is already a loss (${formatMoney(result.base, currency)})`
          : `Base profit is already below your limit (${formatMoney(result.base, currency)})`,
        detail: `Product price minus cost is below your minimum profit limit of ${formatMoney(result.floor, currency)} before any giveaway occurs.`,
      };
    }
    case "LEAK_FOUND": {
      const worstProfit = result.largest?.profit ?? result.base;
      const isNegative = worstProfit < 0;
      return {
        tone: "loss",
        title: isNegative
          ? `Combined giveaways cause a loss of ${formatMoney(Math.abs(worstProfit), currency)}`
          : `Combined giveaways drop profit below your limit to ${formatMoney(worstProfit, currency)}`,
        detail: `Found in ${result.shortest?.steps.length ?? 0} step${
          (result.shortest?.steps.length ?? 0) === 1 ? "" : "s"
        } after checking ${result.statesExplored.toLocaleString()} states (up to ${result.maxSteps} steps).`,
      };
    }
    case "NO_LEAK_WITHIN_LIMIT": {
      return {
        tone: "ok",
        title: `No path dropped below your limit within ${result.maxSteps} steps`,
        detail: `Checked all ${result.statesExplored.toLocaleString()} reachable states up to ${result.maxSteps} steps. Lowest profit observed: ${formatMoney(result.lowestProfitObserved, currency)}. Paths longer than ${result.maxSteps} steps or using unselected events were not checked.`,
      };
    }
    case "SEARCH_STOPPED": {
      const reason = result.canceled
        ? "Search canceled before completion"
        : `Search stopped at the ${result.maxStates.toLocaleString()}-state limit`;
      if (result.shortest && result.largest) {
        const isNegative = result.largest.profit < 0;
        return {
          tone: "warn",
          title: `${reason}; found a path reaching ${
            isNegative
              ? `${formatMoney(result.largest.profit, currency)} loss`
              : `${formatMoney(result.largest.profit, currency)} (below your limit)`
          }`,
          detail:
            "The path found is real, but the largest path shown is only the largest found before the search stopped.",
        };
      }
      return {
        tone: "warn",
        title: `${reason} before checking every combination`,
        detail: `No path below your limit appeared in the ${result.statesExplored.toLocaleString()} states checked so far. Reduce max steps or rule count to run a complete check.`,
      };
    }
  }
}
