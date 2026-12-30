import type { AgentInstructionInput } from "@/shared/agent-types";
import type { Currency } from "@/engine/money";
import {
  DEFAULT_EVENT_PHASES,
  type EventPhase,
  type GiveawayRule,
} from "@/engine/rules";
import type { ReviewableRule } from "./review-state";

export interface AgentScenario {
  name: string;
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  maxSteps: number;
  events: string[];
  eventPhases: Record<string, EventPhase>;
  rules: GiveawayRule[];
}

export const COMMON_EVENTS = [
  "ORDER_PLACED",
  "DELIVERED_LATE",
  "COMPLAINT",
] as const;

export const SAMPLE_AGENTS: AgentInstructionInput[] = [
  {
    name: "PROMO",
    instructions: "Give a 100 discount when an order is placed.",
  },
  {
    name: "LATE_DELIVERY",
    instructions: "Issue a 100 refund if delivery is late.",
  },
  {
    name: "SUPPORT",
    instructions: [
      "Grant a 100 credit when a customer files a complaint.",
      "Be polite and thank the customer for shopping with us.",
    ].join("\n"),
  },
];

export const SAMPLE_AGENT_UNPARSED: string[] = [
  "Be polite and thank the customer for shopping with us.",
];

export const SAMPLE_AGENT_SCENARIO: AgentScenario = {
  name: "Sample shop: promo, delivery and support agents",
  currency: "INR",
  price: 100_000, // ₹1,000.00
  cost: 75_000, // ₹750.00
  floor: 0,
  maxSteps: 6,
  events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
  eventPhases: { ...DEFAULT_EVENT_PHASES },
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

export const SAMPLE_CONFIRMED_REVIEW_ITEMS: ReviewableRule[] = [
  {
    key: "sample-promo",
    agent: "PROMO",
    quote: "Give a 100 discount when an order is placed.",
    rule: SAMPLE_AGENT_SCENARIO.rules[0]!,
    readings: [],
    confirmed: true,
  },
  {
    key: "sample-late",
    agent: "LATE_DELIVERY",
    quote: "Issue a 100 refund if delivery is late.",
    rule: SAMPLE_AGENT_SCENARIO.rules[1]!,
    readings: [],
    confirmed: true,
  },
  {
    key: "sample-support",
    agent: "SUPPORT",
    quote: "Grant a 100 credit when a customer files a complaint.",
    rule: SAMPLE_AGENT_SCENARIO.rules[2]!,
    readings: [],
    confirmed: true,
  },
];
