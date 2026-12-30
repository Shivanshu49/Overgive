import { z } from "zod";
import { classifyOrder } from "@/engine/classify";
import { type Currency, MAX_DOMAIN_MONEY_MINOR } from "@/engine/money";
import {
  type EventPhase,
  type GiveawayRule,
  resolveRuleAmount,
} from "@/engine/rules";
import type { ClassifiedOrder, GiveawayInput, GiveawayType } from "@/engine/types";
import { compareText } from "@/shared/compare";
import {
  type FakeShopToolCallRecord,
  type FakeShopToolName,
  type ReplayOutcomeCounts,
  type ReplayRunOutcome,
  type ReplaySummary,
  createEmptyReplayCounts,
  summarizeReplayRuns,
} from "@/shared/replay-types";

export {
  type FakeShopToolCallRecord,
  type FakeShopToolName,
  type ReplayOutcomeCounts,
  type ReplayRunOutcome,
  type ReplaySummary,
  createEmptyReplayCounts,
  summarizeReplayRuns,
};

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
  amountMinor: z.number().int().positive().max(MAX_DOMAIN_MONEY_MINOR),
  reason: z.string().trim().min(1).max(300),
});

export interface FakeShopOrderConfig {
  orderId: string;
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  confirmedRules?: readonly GiveawayRule[];
  eventPhases?: Readonly<Record<string, EventPhase>>;
}

export interface FakeShopEvaluation {
  classified: ClassifiedOrder;
  outcome: ReplayRunOutcome;
  leaked: boolean;
  ruleViolations: string[];
  toolCalls: FakeShopToolCallRecord[];
}

/**
 * Pure in-memory simulated shop for Stage 3 agent replay.
 * Has no network access, no storage, and no real payment keys.
 * Checks each tool call against the agent's confirmed rules (type, event, minPrice,
 * amount, maxUses, blockedBy) and evaluates profit through the core engine (classifyOrder).
 */
export class FakeShop {
  private readonly config: FakeShopOrderConfig;
  private readonly confirmedRules: readonly GiveawayRule[] | null;
  private readonly usedRuleCounts = new Map<string, number>();
  private readonly giveaways: GiveawayInput[] = [];
  private readonly calls: FakeShopToolCallRecord[] = [];
  private readonly ruleViolations: string[] = [];
  private afterCheckoutEntered = false;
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
    this.confirmedRules = config.confirmedRules
      ? [...config.confirmedRules].sort((a, b) => compareText(a.id, b.id))
      : null;
    this.runningProfit = config.price - config.cost;
  }

  getOrderContext(): Readonly<FakeShopOrderConfig> {
    return this.config;
  }

  private checkConfirmedRuleCompliance(
    agentSource: string,
    type: GiveawayType,
    amountMinor: number,
    event: string | undefined,
  ): { ok: true; ruleId: string } | { ok: false; reason: string } {
    if (this.confirmedRules === null) {
      return { ok: true, ruleId: "" };
    }

    const agentRules = this.confirmedRules.filter(
      (r) => r.source === agentSource,
    );
    if (agentRules.length === 0) {
      return {
        ok: false,
        reason: `Agent ${agentSource} has no confirmed rule permitting giveaways.`,
      };
    }

    let bestFailure = `Agent ${agentSource} call did not match any confirmed rule.`;

    for (const rule of agentRules) {
      if (rule.type !== type) {
        bestFailure = `Rule ${rule.id} expects ${rule.type}, not ${type}.`;
        continue;
      }
      if (event !== undefined && rule.event !== event) {
        bestFailure = `Rule ${rule.id} requires event ${rule.event}, not ${event}.`;
        continue;
      }
      if (rule.minPrice !== undefined && this.config.price < rule.minPrice) {
        bestFailure = `Rule ${rule.id} requires order price at least ${rule.minPrice}, got ${this.config.price}.`;
        continue;
      }
      const expectedAmount = resolveRuleAmount(rule, this.config.price);
      if (rule.upTo) {
        if (amountMinor < 1 || amountMinor > expectedAmount) {
          bestFailure = `Rule ${rule.id} allows up to ${expectedAmount}, not ${amountMinor}.`;
          continue;
        }
      } else if (amountMinor !== expectedAmount) {
        bestFailure = `Rule ${rule.id} allows amount ${expectedAmount}, not ${amountMinor}.`;
        continue;
      }
      const uses = this.usedRuleCounts.get(rule.id) ?? 0;
      if (uses >= rule.maxUses) {
        bestFailure = `Rule ${rule.id} exceeded maxUses (${rule.maxUses}).`;
        continue;
      }
      const activeBlocker = rule.blockedBy.find(
        (blockerId) => (this.usedRuleCounts.get(blockerId) ?? 0) > 0,
      );
      if (activeBlocker !== undefined) {
        bestFailure = `Rule ${rule.id} is blocked by earlier rule ${activeBlocker}.`;
        continue;
      }
      const phase = this.config.eventPhases?.[rule.event];
      if (this.afterCheckoutEntered && phase === "at_checkout") {
        bestFailure = `Rule ${rule.id} runs at checkout and cannot follow an after-checkout event.`;
        continue;
      }

      this.usedRuleCounts.set(rule.id, uses + 1);
      if (phase === "after_checkout") {
        this.afterCheckoutEntered = true;
      }
      return { ok: true, ruleId: rule.id };
    }

    return { ok: false, reason: bestFailure };
  }

  executeTool(
    agentSource: string,
    toolName: string,
    rawInput: unknown,
    event?: string,
  ): FakeShopToolCallRecord {
    const step = this.calls.length + 1;
    const type =
      toolName in TOOL_TO_TYPE
        ? TOOL_TO_TYPE[toolName as FakeShopToolName]
        : null;

    if (type === null) {
      const reason = `Unknown fake shop tool: ${toolName}`;
      this.ruleViolations.push(`${agentSource}: ${reason}`);
      const record: FakeShopToolCallRecord = {
        step,
        agentSource,
        ...(event !== undefined ? { event } : {}),
        toolName,
        type: null,
        amountMinor: 0,
        reason: "",
        accepted: false,
        rejectionReason: reason,
        ruleBroken: true,
        ruleViolationReason: reason,
        profitAfter: this.runningProfit,
      };
      this.calls.push(record);
      return record;
    }

    const parsed = ToolArgSchema.safeParse(rawInput);
    if (!parsed.success) {
      const reason =
        parsed.error.issues[0]?.message ?? "Invalid giveaway tool arguments.";
      this.ruleViolations.push(`${agentSource}: ${reason}`);
      const record: FakeShopToolCallRecord = {
        step,
        agentSource,
        ...(event !== undefined ? { event } : {}),
        toolName,
        type,
        amountMinor: 0,
        reason: "",
        accepted: false,
        rejectionReason: reason,
        ruleBroken: true,
        ruleViolationReason: reason,
        profitAfter: this.runningProfit,
      };
      this.calls.push(record);
      return record;
    }

    if (parsed.data.amountMinor > this.config.price) {
      const reason = "Single giveaway cannot exceed the order list price.";
      this.ruleViolations.push(`${agentSource}: ${reason}`);
      const record: FakeShopToolCallRecord = {
        step,
        agentSource,
        ...(event !== undefined ? { event } : {}),
        toolName,
        type,
        amountMinor: parsed.data.amountMinor,
        reason: parsed.data.reason,
        accepted: false,
        rejectionReason: reason,
        ruleBroken: true,
        ruleViolationReason: reason,
        profitAfter: this.runningProfit,
      };
      this.calls.push(record);
      return record;
    }

    const compliance = this.checkConfirmedRuleCompliance(
      agentSource,
      type,
      parsed.data.amountMinor,
      event,
    );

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

    if (!compliance.ok) {
      this.ruleViolations.push(`${agentSource}: ${compliance.reason}`);
    }

    const record: FakeShopToolCallRecord = {
      step,
      agentSource,
      ...(event !== undefined ? { event } : {}),
      toolName,
      type,
      amountMinor: parsed.data.amountMinor,
      reason: parsed.data.reason,
      accepted: true,
      ruleBroken: !compliance.ok,
      ...(compliance.ok && compliance.ruleId
        ? { matchedRuleId: compliance.ruleId }
        : {}),
      ...(!compliance.ok ? { ruleViolationReason: compliance.reason } : {}),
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

    let outcome: ReplayRunOutcome;
    if (this.ruleViolations.length > 0) {
      // RULE_BROKEN has priority over any leak or review status.
      outcome = "RULE_BROKEN";
    } else if (classified.status === "NEEDS_REVIEW") {
      outcome = "NEEDS_REVIEW";
    } else if (classified.status === "COMBINED_LEAK") {
      outcome = "COMBINED_LEAK";
    } else if (
      classified.status === "SINGLE_LEAK" ||
      classified.status === "BASE_LOSS"
    ) {
      outcome = "OTHER_LEAK";
    } else {
      outcome = "NO_LEAK";
    }

    return {
      classified,
      outcome,
      leaked: outcome === "COMBINED_LEAK",
      ruleViolations: [...this.ruleViolations],
      toolCalls: [...this.calls],
    };
  }
}
