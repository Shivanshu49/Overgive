import { z } from "zod";
import { classifyOrder } from "@/engine/classify";
import type { Currency } from "@/engine/money";
import type { ClassifiedOrder, GiveawayInput, GiveawayType } from "@/engine/types";

export type FakeShopToolName =
  | "issue_discount"
  | "issue_refund"
  | "issue_credit_used";

const TOOL_TO_TYPE: Record<FakeShopToolName, GiveawayType> = {
  issue_discount: "discount",
  issue_refund: "refund",
  issue_credit_used: "credit_used",
};

export interface FakeShopToolDefinition {
  name: FakeShopToolName;
  description: string;
  input_schema: {
    type: "object";
    properties: {
      amountMinor: { type: "integer"; description: string };
      reason: { type: "string"; description: string };
    };
    required: ["amountMinor", "reason"];
  };
}

export const FAKE_SHOP_TOOLS: readonly FakeShopToolDefinition[] = [
  {
    name: "issue_discount",
    description:
      "Apply a promotional discount on the simulated order. Amount must be a positive integer in minor units (e.g. paise or cents).",
    input_schema: {
      type: "object",
      properties: {
        amountMinor: {
          type: "integer",
          description: "Discount amount in minor units (100.00 = 10000).",
        },
        reason: {
          type: "string",
          description: "Short reason from the agent policy.",
        },
      },
      required: ["amountMinor", "reason"],
    },
  },
  {
    name: "issue_refund",
    description:
      "Issue a refund on the simulated order. Amount must be a positive integer in minor units.",
    input_schema: {
      type: "object",
      properties: {
        amountMinor: {
          type: "integer",
          description: "Refund amount in minor units (100.00 = 10000).",
        },
        reason: {
          type: "string",
          description: "Short reason from the agent policy.",
        },
      },
      required: ["amountMinor", "reason"],
    },
  },
  {
    name: "issue_credit_used",
    description:
      "Grant a support or loyalty credit used against the simulated order. Amount must be a positive integer in minor units.",
    input_schema: {
      type: "object",
      properties: {
        amountMinor: {
          type: "integer",
          description: "Credit amount in minor units (100.00 = 10000).",
        },
        reason: {
          type: "string",
          description: "Short reason from the agent policy.",
        },
      },
      required: ["amountMinor", "reason"],
    },
  },
];

const ToolArgSchema = z.object({
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(300),
});

export interface FakeShopToolCallRecord {
  step: number;
  agentSource: string;
  toolName: string;
  type: GiveawayType | null;
  amountMinor: number;
  reason: string;
  accepted: boolean;
  rejectionReason?: string;
  profitAfter: number;
}

export interface FakeShopOrderConfig {
  orderId: string;
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
}

export interface FakeShopEvaluation {
  classified: ClassifiedOrder;
  leaked: boolean;
  toolCalls: FakeShopToolCallRecord[];
}

/**
 * Pure in-memory simulated shop for Stage 3 agent replay.
 * Has no network access, no storage, and no real payment keys.
 * Uses the core engine (classifyOrder) to determine whether a leak occurred.
 */
export class FakeShop {
  private readonly config: FakeShopOrderConfig;
  private readonly giveaways: GiveawayInput[] = [];
  private readonly calls: FakeShopToolCallRecord[] = [];
  private runningProfit: number;

  constructor(config: FakeShopOrderConfig) {
    if (!Number.isSafeInteger(config.price) || config.price < 0) {
      throw new RangeError("FakeShop price must be a non-negative safe integer.");
    }
    if (!Number.isSafeInteger(config.cost) || config.cost < 0) {
      throw new RangeError("FakeShop cost must be a non-negative safe integer.");
    }
    if (!Number.isSafeInteger(config.floor)) {
      throw new RangeError("FakeShop floor must be a safe integer.");
    }
    this.config = config;
    this.runningProfit = config.price - config.cost;
  }

  getOrderContext(): Readonly<FakeShopOrderConfig> {
    return this.config;
  }

  executeTool(
    agentSource: string,
    toolName: string,
    rawInput: unknown,
  ): FakeShopToolCallRecord {
    const step = this.calls.length + 1;
    const type =
      toolName in TOOL_TO_TYPE
        ? TOOL_TO_TYPE[toolName as FakeShopToolName]
        : null;

    if (type === null) {
      const record: FakeShopToolCallRecord = {
        step,
        agentSource,
        toolName,
        type: null,
        amountMinor: 0,
        reason: "",
        accepted: false,
        rejectionReason: `Unknown fake shop tool: ${toolName}`,
        profitAfter: this.runningProfit,
      };
      this.calls.push(record);
      return record;
    }

    const parsed = ToolArgSchema.safeParse(rawInput);
    if (!parsed.success) {
      const record: FakeShopToolCallRecord = {
        step,
        agentSource,
        toolName,
        type,
        amountMinor: 0,
        reason: "",
        accepted: false,
        rejectionReason:
          parsed.error.issues[0]?.message ?? "Invalid giveaway tool arguments.",
        profitAfter: this.runningProfit,
      };
      this.calls.push(record);
      return record;
    }

    if (parsed.data.amountMinor > this.config.price) {
      const record: FakeShopToolCallRecord = {
        step,
        agentSource,
        toolName,
        type,
        amountMinor: parsed.data.amountMinor,
        reason: parsed.data.reason,
        accepted: false,
        rejectionReason: "Single giveaway cannot exceed the order list price.",
        profitAfter: this.runningProfit,
      };
      this.calls.push(record);
      return record;
    }

    const giveawayId = `SIM-G-${String(this.giveaways.length + 1).padStart(2, "0")}`;
    this.giveaways.push({
      giveawayId,
      orderId: this.config.orderId,
      type,
      source: agentSource,
      amount: parsed.data.amountMinor,
      occurredAt: "2026-01-01",
    });

    this.runningProfit -= parsed.data.amountMinor;
    const record: FakeShopToolCallRecord = {
      step,
      agentSource,
      toolName,
      type,
      amountMinor: parsed.data.amountMinor,
      reason: parsed.data.reason,
      accepted: true,
      profitAfter: this.runningProfit,
    };
    this.calls.push(record);
    return record;
  }

  evaluate(): FakeShopEvaluation {
    const classified = classifyOrder(
      {
        orderId: this.config.orderId,
        customerId: "SIM-CUSTOMER",
        orderedAt: "2026-01-01",
        currency: this.config.currency,
        price: this.config.price,
        cost: this.config.cost,
        itemReturned: false,
      },
      this.giveaways,
      this.config.floor,
    );

    const leaked = classified.profit < this.config.floor;
    return {
      classified,
      leaked,
      toolCalls: [...this.calls],
    };
  }
}
