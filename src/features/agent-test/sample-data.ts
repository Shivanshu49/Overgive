import type { Currency } from "@/engine/money";
import type { GiveawayRule } from "@/engine/rules";

export interface AgentScenario {
  name: string;
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  maxSteps: number;
  events: string[];
  rules: GiveawayRule[];
}

export const COMMON_EVENTS = [
  "ORDER_PLACED",
  "DELIVERED_LATE",
  "COMPLAINT",
] as const;

export const SAMPLE_AGENT_SCENARIO: AgentScenario = {
  name: "Sample shop: promo, delivery and support agents",
  currency: "INR",
  price: 100_000, // ₹1,000.00
  cost: 75_000, // ₹750.00
  floor: 0,
  maxSteps: 6,
  events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
  rules: [
    {
      id: "PROMO",
      source: "PROMO",
      type: "discount",
      amount: { kind: "fixed", minor: 10_000 },
      event: "ORDER_PLACED",
      maxUses: 1,
      blockedBy: [],
    },
    {
      id: "LATE_DELIVERY",
      source: "LATE_DELIVERY",
      type: "refund",
      amount: { kind: "fixed", minor: 10_000 },
      event: "DELIVERED_LATE",
      maxUses: 1,
      blockedBy: [],
    },
    {
      id: "SUPPORT",
      source: "SUPPORT",
      type: "credit_used",
      amount: { kind: "fixed", minor: 10_000 },
      event: "COMPLAINT",
      maxUses: 1,
      blockedBy: [],
    },
  ],
};
