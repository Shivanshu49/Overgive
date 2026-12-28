import type { Currency } from "./money";

export type { Currency };

export type GiveawayType = "discount" | "refund" | "credit_used";

export interface OrderInput {
  orderId: string;
  customerId: string;
  orderedAt: string;
  currency: Currency;
  /** List price before all giveaways, integer minor units (>= 0). */
  price: number;
  /** Total product cost, integer minor units (>= 0). */
  cost: number;
  itemReturned: boolean;
  incompleteData?: boolean;
}

export interface GiveawayInput {
  giveawayId: string;
  orderId: string;
  type: GiveawayType;
  source: string;
  /** Integer minor units (> 0). */
  amount: number;
  occurredAt: string;
}

export type OrderStatus =
  | "OK"
  | "BASE_LOSS"
  | "SINGLE_LEAK"
  | "COMBINED_LEAK"
  | "NEEDS_REVIEW";

export type ReviewReason =
  | "INCOMPLETE_DATA"
  | "ITEM_RETURNED"
  | "GIVEAWAYS_EXCEED_PRICE";

export interface ClassifiedOrder {
  orderId: string;
  customerId: string;
  orderedAt: string;
  currency: Currency;
  price: number;
  cost: number;
  itemReturned: boolean;
  giveaways: readonly GiveawayInput[];
  giveawayTotal: number;
  base: number;
  profit: number;
  status: OrderStatus;
  reviewReason: ReviewReason | null;
  leakAmount: number | null;
  smallestCause: string[] | null;
}

export interface LeakStatusSummary {
  count: number;
  leakTotal: number;
}

export interface ReportSummary {
  COMBINED_LEAK: LeakStatusSummary;
  SINGLE_LEAK: LeakStatusSummary;
  BASE_LOSS: LeakStatusSummary;
  OK: { count: number };
  NEEDS_REVIEW: {
    count: number;
    reasons: Partial<Record<ReviewReason, number>>;
  };
}

export interface SourceGroup {
  sources: string[];
  count: number;
  leakTotal: number;
}

export interface LeakReport {
  currency: Currency | null;
  floor: number;
  summary: ReportSummary;
  groups: SourceGroup[];
  orders: ClassifiedOrder[];
}
