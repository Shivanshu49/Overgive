import { classifyOrder } from "./classify";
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

export function buildReport(
  orders: readonly OrderInput[],
  giveaways: readonly GiveawayInput[],
  floor: number = 0,
): LeakReport {
  if (!Number.isSafeInteger(floor)) {
    throw new RangeError(`floor must be a safe integer, got ${String(floor)}`);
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

  const summary: ReportSummary = {
    COMBINED_LEAK: { count: 0, leakTotal: 0 },
    SINGLE_LEAK: { count: 0, leakTotal: 0 },
    BASE_LOSS: { count: 0, leakTotal: 0 },
    OK: { count: 0 },
    NEEDS_REVIEW: { count: 0, reasons: {} },
  };

  const groupMap = new Map<string, SourceGroup>();

  for (const order of classifiedOrders) {
    switch (order.status) {
      case "COMBINED_LEAK": {
        const leak = order.leakAmount ?? 0;
        summary.COMBINED_LEAK.count += 1;
        summary.COMBINED_LEAK.leakTotal += leak;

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
          existing.leakTotal += leak;
        } else {
          groupMap.set(key, {
            sources,
            count: 1,
            leakTotal: leak,
          });
        }
        break;
      }
      case "SINGLE_LEAK": {
        summary.SINGLE_LEAK.count += 1;
        summary.SINGLE_LEAK.leakTotal += order.leakAmount ?? 0;
        break;
      }
      case "BASE_LOSS": {
        summary.BASE_LOSS.count += 1;
        summary.BASE_LOSS.leakTotal += order.leakAmount ?? 0;
        break;
      }
      case "OK": {
        summary.OK.count += 1;
        break;
      }
      case "NEEDS_REVIEW": {
        summary.NEEDS_REVIEW.count += 1;
        if (order.reviewReason !== null) {
          reasonCounts[order.reviewReason] += 1;
        }
        break;
      }
    }
  }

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

  const groups = [...groupMap.values()].sort((a, b) => {
    if (b.leakTotal !== a.leakTotal) {
      return b.leakTotal - a.leakTotal;
    }
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return compareStringArrays(a.sources, b.sources);
  });

  return {
    currency: classifiedOrders[0]?.currency ?? null,
    floor,
    summary,
    groups,
    orders: classifiedOrders,
  };
}
