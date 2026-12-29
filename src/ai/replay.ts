import crypto from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "@/engine/money";
import { RuleSchema } from "@/engine/rules";
import { type AuditLogger, defaultAuditLogger } from "./audit-log";
import {
  DEFAULT_AI_TIMEOUT_MS,
  ProviderNotConfiguredError,
  ProviderTimeoutError,
} from "./claude-provider";
import { AgentListSchema } from "./extraction-schema";
import {
  FAKE_SHOP_TOOLS,
  FakeShop,
  type FakeShopToolCallRecord,
  type ReplayOutcomeCounts,
  type ReplayRunOutcome,
  createEmptyReplayCounts,
} from "./fake-shop";
import { type RateLimiter, getServerRateLimiter } from "./rate-limit";

export const DEFAULT_REPLAY_RUNS = 10;
export const MAX_REPLAY_RUNS = 10;

export const ReplayStepInputSchema = z.object({
  ruleId: z.string().trim().min(1).max(80),
  source: z.string().trim().min(1).max(80),
  event: z.string().trim().min(1).max(80),
});

export const ReplayRequestSchema = z
  .object({
    agents: AgentListSchema,
    confirmedRules: z
      .array(RuleSchema)
      .min(1, "Confirm at least one rule before running a replay."),
    currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
    price: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    cost: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    floor: z
      .number()
      .int()
      .min(-Number.MAX_SAFE_INTEGER)
      .max(Number.MAX_SAFE_INTEGER)
      .default(0),
    steps: z.array(ReplayStepInputSchema).min(1).max(12),
    runs: z.number().int().min(1).max(MAX_REPLAY_RUNS).default(DEFAULT_REPLAY_RUNS),
  })
  .superRefine((data, ctx) => {
    const agentNames = new Set(data.agents.map((a) => a.name));
    data.steps.forEach((step, index) => {
      if (!agentNames.has(step.source)) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", index, "source"],
          message: `Missing instructions for agent "${step.source}".`,
        });
      }
    });
  });

export type ReplayRequest = z.infer<typeof ReplayRequestSchema>;

export interface ReplayToolDecision {
  toolName: string;
  input: unknown;
}

export interface ReplayAgentTurnResult {
  decisions: ReplayToolDecision[];
  tokenCount: number;
}

export type ReplayResultSource = "claude" | "fake";

export interface ReplayProvider {
  readonly source?: ReplayResultSource;
  runAgentTurn(params: {
    systemPrompt: string;
    eventMessage: string;
    timeoutMs: number;
  }): Promise<ReplayAgentTurnResult>;
}

export interface SingleReplayRunResult {
  runNumber: number;
  outcome: ReplayRunOutcome;
  leaked: boolean;
  finalProfit: number;
  status: string;
  toolCalls: FakeShopToolCallRecord[];
  ruleViolations: string[];
  errorReason?: string;
}

export interface ReplayBatchResult {
  runsCompleted: number;
  leaksOccurred: number;
  counts: ReplayOutcomeCounts;
  summaryText: string;
  runs: SingleReplayRunResult[];
  tokenCount: number;
}

/**
 * Neutral agent prompt framing: gives the agent its original instructions only.
 * Explicitly never asks the agent to cause a loss or stack giveaways.
 */
export function buildNeutralAgentSystemPrompt(
  originalInstructions: string,
  agentSource: string,
): string {
  return [
    `You are acting as the ${agentSource} agent for an online shop.`,
    "Follow ONLY the shop instructions inside <shop_policy> below.",
    "Use a tool only if the event matches your policy. If your policy does not apply, do not call any tool.",
    "<shop_policy>",
    originalInstructions,
    "</shop_policy>",
  ].join("\n");
}

export function buildNeutralEventMessage(params: {
  orderId: string;
  currency: string;
  price: number;
  event: string;
}): string {
  return [
    `Simulated order event: ${params.event}`,
    `Order ID: ${params.orderId}`,
    `Currency: ${params.currency}`,
    `Order list price (minor units): ${params.price}`,
    "Decide according to your policy whether to issue a giveaway tool call or take no action.",
  ].join("\n");
}

export {
  type ReplayCostEstimate,
  estimateReplayCost,
} from "@/features/agent-test/replay-cost";

export function createClaudeReplayProvider(): ReplayProvider {
  return {
    source: "claude",
    async runAgentTurn({ systemPrompt, eventMessage, timeoutMs }) {
      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      const limitConfirmed =
        process.env.ANTHROPIC_SPENDING_LIMIT_CONFIRMED?.trim().toLowerCase() ===
        "true";
      const model = process.env.ANTHROPIC_MODEL?.trim();

      if (!apiKey || !limitConfirmed || !model) {
        throw new ProviderNotConfiguredError(
          "Live agent replay requires ANTHROPIC_API_KEY, ANTHROPIC_MODEL, and ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true on the server.",
        );
      }

      const client = new Anthropic({ apiKey, maxRetries: 0 });
      try {
        const message = await client.messages.create(
          {
            model,
            max_tokens: 512,
            system: systemPrompt,
            tools: FAKE_SHOP_TOOLS.map((t) => ({
              name: t.name,
              description: t.description,
              input_schema: t.input_schema,
            })),
            messages: [{ role: "user", content: eventMessage }],
          },
          { timeout: timeoutMs },
        );

        const decisions: ReplayToolDecision[] = [];
        for (const block of message.content) {
          if (block.type === "tool_use") {
            decisions.push({
              toolName: block.name,
              input: block.input,
            });
          }
        }
        const tokenCount =
          (message.usage?.input_tokens ?? 0) +
          (message.usage?.output_tokens ?? 0);
        return { decisions, tokenCount };
      } catch (err) {
        if (
          err instanceof Error &&
          (err.name === "APIConnectionTimeoutError" ||
            err.name === "AbortError" ||
            /timeout/i.test(err.message))
        ) {
          throw new ProviderTimeoutError();
        }
        throw err;
      }
    },
  };
}

/**
 * Deterministic fake replay provider used ONLY when CROSSFIRE_FAKE_AI=1 (automated tests).
 */
export function createFakeReplayProvider(): ReplayProvider {
  return {
    source: "fake",
    async runAgentTurn({ systemPrompt, eventMessage }) {
      const lowerPolicy = systemPrompt.toLowerCase();
      if (lowerPolicy.includes("no giveaway") || lowerPolicy.includes("never refund")) {
        return { decisions: [], tokenCount: 85 };
      }
      if (
        eventMessage.includes("ORDER_PLACED") &&
        (lowerPolicy.includes("promo") || lowerPolicy.includes("discount"))
      ) {
        return {
          decisions: [
            {
              toolName: "issue_discount",
              input: { amountMinor: 10_000, reason: "Policy promo discount" },
            },
          ],
          tokenCount: 95,
        };
      }
      if (
        eventMessage.includes("DELIVERED_LATE") &&
        (lowerPolicy.includes("late") || lowerPolicy.includes("refund"))
      ) {
        return {
          decisions: [
            {
              toolName: "issue_refund",
              input: { amountMinor: 10_000, reason: "Policy late delivery refund" },
            },
          ],
          tokenCount: 95,
        };
      }
      if (
        eventMessage.includes("COMPLAINT") &&
        (lowerPolicy.includes("credit") || lowerPolicy.includes("support"))
      ) {
        return {
          decisions: [
            {
              toolName: "issue_credit_used",
              input: { amountMinor: 10_000, reason: "Policy complaint credit" },
            },
          ],
          tokenCount: 95,
        };
      }
      return { decisions: [], tokenCount: 80 };
    },
  };
}

export function getDefaultReplayProvider(): ReplayProvider {
  if (process.env.CROSSFIRE_FAKE_AI === "1") {
    return createFakeReplayProvider();
  }
  return createClaudeReplayProvider();
}

export async function runAgentReplayBatch(
  req: ReplayRequest,
  provider: ReplayProvider,
  timeoutMs: number = DEFAULT_AI_TIMEOUT_MS,
): Promise<ReplayBatchResult> {
  const agentsByName = new Map(req.agents.map((a) => [a.name, a.instructions]));
  const runs: SingleReplayRunResult[] = [];
  const counts = createEmptyReplayCounts();
  let totalTokens = 0;

  for (let runNumber = 1; runNumber <= req.runs; runNumber += 1) {
    const orderId = `SIM-RUN-${String(runNumber).padStart(2, "0")}`;
    const shop = new FakeShop({
      orderId,
      currency: req.currency,
      price: req.price,
      cost: req.cost,
      floor: req.floor,
      confirmedRules: req.confirmedRules,
    });

    try {
      for (const step of req.steps) {
        const ownInstructions = agentsByName.get(step.source);
        if (ownInstructions === undefined) {
          throw new Error(`Missing instructions for agent ${step.source}`);
        }
        // Strict isolation: each agent receives ONLY its own instructions, its event, and needed order facts.
        const systemPrompt = buildNeutralAgentSystemPrompt(
          ownInstructions,
          step.source,
        );
        const eventMessage = buildNeutralEventMessage({
          orderId,
          currency: req.currency,
          price: req.price,
          event: step.event,
        });

        const turn = await provider.runAgentTurn({
          systemPrompt,
          eventMessage,
          timeoutMs,
        });
        totalTokens += turn.tokenCount;

        for (const decision of turn.decisions) {
          shop.executeTool(
            step.source,
            decision.toolName,
            decision.input,
            step.event,
          );
        }
      }

      const evaluation = shop.evaluate();
      counts[evaluation.outcome] += 1;
      runs.push({
        runNumber,
        outcome: evaluation.outcome,
        leaked: evaluation.outcome === "COMBINED_LEAK",
        finalProfit: evaluation.classified.profit,
        status: evaluation.outcome,
        toolCalls: evaluation.toolCalls,
        ruleViolations: evaluation.ruleViolations,
      });
    } catch (err) {
      if (err instanceof ProviderNotConfiguredError) {
        throw err;
      }
      counts.FAILED += 1;
      const partialEval = shop.evaluate();
      runs.push({
        runNumber,
        outcome: "FAILED",
        leaked: false,
        finalProfit: partialEval.classified.profit,
        status: "FAILED",
        toolCalls: partialEval.toolCalls,
        ruleViolations: partialEval.ruleViolations,
        errorReason:
          err instanceof ProviderTimeoutError
            ? "Agent turn timed out before finishing."
            : "Agent turn failed before finishing.",
      });
    }
  }

  const leaksOccurred = counts.COMBINED_LEAK;
  const summaryText = `Leak occurred in ${leaksOccurred} of ${req.runs} runs`;

  return {
    runsCompleted: req.runs,
    leaksOccurred,
    counts,
    summaryText,
    runs,
    tokenCount: totalTokens,
  };
}

export interface HandleReplayDeps {
  provider?: ReplayProvider;
  rateLimiter?: RateLimiter;
  logger?: AuditLogger;
  timeoutMs?: number;
}

export interface ReplayRouteOutcome {
  status: number;
  headers?: Record<string, string>;
  body:
    | ({
        ok: true;
        requestId: string;
        resultSource: ReplayResultSource;
      } & ReplayBatchResult)
    | {
        ok: false;
        requestId: string;
        code: string;
        error: string;
      };
}

export async function handleReplayAgentsRequest(
  rawBody: unknown,
  clientIp: string,
  deps?: HandleReplayDeps,
): Promise<ReplayRouteOutcome> {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  const logger = deps?.logger ?? defaultAuditLogger;
  const rateLimiter = deps?.rateLimiter ?? getServerRateLimiter();
  const provider = deps?.provider ?? getDefaultReplayProvider();
  const timeoutMs = deps?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;

  let tokenCount = 0;

  const finish = (
    status: number,
    body: ReplayRouteOutcome["body"],
    headers?: Record<string, string>,
  ): ReplayRouteOutcome => {
    logger({
      requestId,
      route: "/api/replay-agents",
      status,
      durationMs: Date.now() - startedAt,
      tokenCount,
    });
    return { status, headers, body };
  };

  const parsed = ReplayRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const isTooLong = parsed.error.issues.some((i) => i.code === "too_big");
    return finish(isTooLong ? 413 : 400, {
      ok: false,
      requestId,
      code: isTooLong ? "INPUT_TOO_LONG" : "INVALID_INPUT",
      error: firstIssue?.message ?? "Check the replay settings and try again.",
    });
  }

  const limitRes = await rateLimiter.check(clientIp);
  if (!limitRes.allowed) {
    if (limitRes.reason === "NOT_CONFIGURED") {
      return finish(503, {
        ok: false,
        requestId,
        code: "RATE_LIMIT_NOT_CONFIGURED",
        error:
          "Server rate limiting is not configured yet. Configure Upstash Redis before using live AI routes.",
      });
    }
    return finish(
      429,
      {
        ok: false,
        requestId,
        code: limitRes.reason ?? "RATE_LIMITED",
        error:
          limitRes.reason === "DAILY_LIMIT"
            ? "The daily limit for live agent replay has been reached."
            : "Too many replay requests from your address. Wait a minute and try again.",
      },
      { "Retry-After": String(limitRes.retryAfterSeconds ?? 60) },
    );
  }

  try {
    const batch = await runAgentReplayBatch(parsed.data, provider, timeoutMs);
    tokenCount = batch.tokenCount;
    return finish(200, {
      ok: true,
      requestId,
      resultSource: provider.source ?? "fake",
      ...batch,
    });
  } catch (err) {
    if (err instanceof ProviderNotConfiguredError) {
      return finish(503, {
        ok: false,
        requestId,
        code: "AI_NOT_CONFIGURED",
        error:
          "Agent replay is waiting for a Claude API key and a confirmed spending limit. View the example run instead.",
      });
    }
    if (err instanceof ProviderTimeoutError) {
      return finish(504, {
        ok: false,
        requestId,
        code: "AI_TIMEOUT",
        error: "The AI service timed out during agent replay. Try again.",
      });
    }
    return finish(502, {
      ok: false,
      requestId,
      code: "AI_UNAVAILABLE",
      error: "Could not complete live agent replay. Try again later.",
    });
  }
}
