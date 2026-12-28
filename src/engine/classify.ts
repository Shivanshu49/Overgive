import type {
  ClassifiedOrder,
  GiveawayInput,
  OrderInput,
  OrderStatus,
  ReviewReason,
} from "./types";

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function assertSafeInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a safe integer, got ${String(value)}`);
  }
}

export function findSmallestCause(
  base: number,
  floor: number,
  giveaways: readonly GiveawayInput[],
): string[] {
  const sorted = [...giveaways].sort((a, b) => {
    if (b.amount !== a.amount) {
      return b.amount - a.amount;
    }
    return compareText(a.giveawayId, b.giveawayId);
  });

  const cause: string[] = [];
  let sum = 0;
  for (const giveaway of sorted) {
    cause.push(giveaway.giveawayId);
    sum += giveaway.amount;
    if (base - sum < floor) {
      break;
    }
  }
  return cause;
}

export function classifyOrder(
  order: OrderInput,
  giveaways: readonly GiveawayInput[],
  floor: number = 0,
): ClassifiedOrder {
  assertSafeInt(order.price, "price");
  assertSafeInt(order.cost, "cost");
  assertSafeInt(floor, "floor");

  let giveawayTotal = 0;
  for (const g of giveaways) {
    assertSafeInt(g.amount, `giveaway ${g.giveawayId} amount`);
    giveawayTotal += g.amount;
  }

  const base = order.price - order.cost;
  const profit = base - giveawayTotal;

  let status: OrderStatus;
  let reviewReason: ReviewReason | null = null;
  let leakAmount: number | null = null;
  let smallestCause: string[] | null = null;

  if (order.incompleteData === true) {
    status = "NEEDS_REVIEW";
    reviewReason = "INCOMPLETE_DATA";
  } else if (order.itemReturned) {
    status = "NEEDS_REVIEW";
    reviewReason = "ITEM_RETURNED";
  } else if (giveawayTotal > order.price) {
    status = "NEEDS_REVIEW";
    reviewReason = "GIVEAWAYS_EXCEED_PRICE";
  } else if (base < floor) {
    status = "BASE_LOSS";
    leakAmount = floor - profit;
  } else if (profit >= floor) {
    status = "OK";
  } else if (giveaways.some((g) => base - g.amount < floor)) {
    status = "SINGLE_LEAK";
    leakAmount = floor - profit;
  } else {
    status = "COMBINED_LEAK";
    leakAmount = floor - profit;
    smallestCause = findSmallestCause(base, floor, giveaways);
  }

  const sortedGiveaways = [...giveaways].sort((a, b) =>
    compareText(a.giveawayId, b.giveawayId),
  );

  return {
    orderId: order.orderId,
    customerId: order.customerId,
    orderedAt: order.orderedAt,
    currency: order.currency,
    price: order.price,
    cost: order.cost,
    itemReturned: order.itemReturned,
    giveaways: sortedGiveaways,
    giveawayTotal,
    base,
    profit,
    status,
    reviewReason,
    leakAmount,
    smallestCause,
  };
}
