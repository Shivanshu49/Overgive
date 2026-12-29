import { classifyOrder } from "./classify";
import { toSafeMinorNumber } from "./money";
import type {
  ClassifiedOrder,
  GiveawayInput,
  LeakReport,
  OrderInput,
  ReportSummary,
  ReviewReason,
  SourceGroup,
} from "./types";

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareStringArrays(a: readonly string[], b: readonly string[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const cmp = compareText(a[i] ?? "", b[i] ?? "");
    if (cmp !== 0) {
      return cmp;
    }
  }
  return a.length - b.length;
}

interface InternalSourceGroup {
  sources: string[];
  count: number;
  leakTotalBig: bigint;
}

export function buildReport(
  orders: readonly OrderInput[],
  giveaways: readonly GiveawayInput[],
  floor: number = 0,
): LeakReport {
  if (!Number.isSafeInteger(floor)) {
    throw new RangeError("floor must be a safe integer.");
  }

  const giveawaysByOrder = new Map<string, GiveawayInput[]>();
  for (const giveaway of giveaways) {
    const list = giveawaysByOrder.get(giveaway.orderId);
    if (list) {
      list.push(giveaway);
    } else {
      giveawaysByOrder.set(giveaway.orderId, [giveaway]);
    }
  }

  const sortedOrders = [...orders].sort((a, b) =>
    compareText(a.orderId, b.orderId),
  );

  const classifiedOrders: ClassifiedOrder[] = sortedOrders.map((order) =>
    classifyOrder(order, giveawaysByOrder.get(order.orderId) ?? [], floor),
  );

  const reasonCounts: Record<ReviewReason, number> = {
    INCOMPLETE_DATA: 0,
    ITEM_RETURNED: 0,
    GIVEAWAYS_EXCEED_PRICE: 0,
  };

  let combinedCount = 0;
  let combinedLeakTotalBig = 0n;
  let singleCount = 0;
  let singleLeakTotalBig = 0n;
  let baseLossCount = 0;
  let baseLossLeakTotalBig = 0n;
  let okCount = 0;
  let reviewCount = 0;

  const groupMap = new Map<string, InternalSourceGroup>();

  for (const order of classifiedOrders) {
    switch (order.status) {
      case "COMBINED_LEAK": {
        const leakBig = BigInt(order.leakAmount ?? 0);
        combinedCount += 1;
        combinedLeakTotalBig += leakBig;

        const causeIds = new Set(order.smallestCause ?? []);
        const sourceSet = new Set<string>();
        for (const giveaway of order.giveaways) {
          if (causeIds.has(giveaway.giveawayId)) {
            sourceSet.add(giveaway.source);
          }
        }
        const sources = [...sourceSet].sort(compareText);
        const key = JSON.stringify(sources);
        const existing = groupMap.get(key);
        if (existing) {
          existing.count += 1;
          existing.leakTotalBig += leakBig;
        } else {
          groupMap.set(key, {
            sources,
            count: 1,
            leakTotalBig: leakBig,
          });
        }
        break;
      }
      case "SINGLE_LEAK": {
        singleCount += 1;
        singleLeakTotalBig += BigInt(order.leakAmount ?? 0);
        break;
      }
      case "BASE_LOSS": {
        baseLossCount += 1;
        baseLossLeakTotalBig += BigInt(order.leakAmount ?? 0);
        break;
      }
      case "OK": {
        okCount += 1;
        break;
      }
      case "NEEDS_REVIEW": {
        reviewCount += 1;
        if (order.reviewReason !== null) {
          reasonCounts[order.reviewReason] += 1;
        }
        break;
      }
    }
  }

  const summary: ReportSummary = {
    COMBINED_LEAK: {
      count: combinedCount,
      leakTotal: toSafeMinorNumber(combinedLeakTotalBig),
    },
    SINGLE_LEAK: {
      count: singleCount,
      leakTotal: toSafeMinorNumber(singleLeakTotalBig),
    },
    BASE_LOSS: {
      count: baseLossCount,
      leakTotal: toSafeMinorNumber(baseLossLeakTotalBig),
    },
    OK: { count: okCount },
    NEEDS_REVIEW: { count: reviewCount, reasons: {} },
  };

  const orderedReasons: ReviewReason[] = [
    "INCOMPLETE_DATA",
    "ITEM_RETURNED",
    "GIVEAWAYS_EXCEED_PRICE",
  ];
  for (const reason of orderedReasons) {
    if (reasonCounts[reason] > 0) {
      summary.NEEDS_REVIEW.reasons[reason] = reasonCounts[reason];
    }
  }

  const groups: SourceGroup[] = [...groupMap.values()]
    .sort((a, b) => {
      if (b.leakTotalBig !== a.leakTotalBig) {
        return b.leakTotalBig > a.leakTotalBig ? 1 : -1;
      }
      if (b.count !== a.count) {
        return b.count - a.count;
      }
      return compareStringArrays(a.sources, b.sources);
    })
    .map((g) => ({
      sources: g.sources,
      count: g.count,
      leakTotal: toSafeMinorNumber(g.leakTotalBig),
    }));

  return {
    currency: classifiedOrders[0]?.currency ?? null,
    floor,
    summary,
    groups,
    orders: classifiedOrders,
  };
}
