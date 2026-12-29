import { toSafeMinorNumber } from "./money";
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
    throw new RangeError(`${label} must be a safe integer.`);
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

  const baseBig = BigInt(base);
  const floorBig = BigInt(floor);
  const cause: string[] = [];
  let sumBig = 0n;
  for (const giveaway of sorted) {
    cause.push(giveaway.giveawayId);
    sumBig += BigInt(giveaway.amount);
    if (baseBig - sumBig < floorBig) {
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

  const priceBig = BigInt(order.price);
  const costBig = BigInt(order.cost);
  const floorBig = BigInt(floor);

  let giveawayTotalBig = 0n;
  for (const g of giveaways) {
    assertSafeInt(g.amount, "giveaway amount");
    giveawayTotalBig += BigInt(g.amount);
  }

  const baseBig = priceBig - costBig;
  const profitBig = baseBig - giveawayTotalBig;

  let status: OrderStatus;
  let reviewReason: ReviewReason | null = null;
  let leakAmountBig: bigint | null = null;
  let smallestCause: string[] | null = null;

  if (order.incompleteData === true) {
    status = "NEEDS_REVIEW";
    reviewReason = "INCOMPLETE_DATA";
  } else if (order.itemReturned) {
    status = "NEEDS_REVIEW";
    reviewReason = "ITEM_RETURNED";
  } else if (giveawayTotalBig > priceBig) {
    status = "NEEDS_REVIEW";
    reviewReason = "GIVEAWAYS_EXCEED_PRICE";
  } else if (baseBig < floorBig) {
    status = "BASE_LOSS";
    leakAmountBig = floorBig - profitBig;
  } else if (profitBig >= floorBig) {
    status = "OK";
  } else if (giveaways.some((g) => baseBig - BigInt(g.amount) < floorBig)) {
    status = "SINGLE_LEAK";
    leakAmountBig = floorBig - profitBig;
  } else {
    status = "COMBINED_LEAK";
    leakAmountBig = floorBig - profitBig;
    smallestCause = findSmallestCause(toSafeMinorNumber(baseBig), floor, giveaways);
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
    giveawayTotal: toSafeMinorNumber(giveawayTotalBig),
    base: toSafeMinorNumber(baseBig),
    profit: toSafeMinorNumber(profitBig),
    status,
    reviewReason,
    leakAmount: leakAmountBig === null ? null : toSafeMinorNumber(leakAmountBig),
    smallestCause,
  };
}
