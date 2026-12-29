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
  isFakeAiEnabled,
  isLiveClaudeConfigured,
} from "./claude-provider";
import { AgentListSchema } from "./extraction-schema";
import {
  FAKE_SHOP_TOOLS,
  FakeShop,
  type FakeShopToolCallRecord,
  type ReplayOutcomeCounts,
  type ReplayRunOutcome,
  type ReplaySummary,
  summarizeReplayRuns,
} from "./fake-shop";
import {
  type RateLimitResult,
  type RateLimiter,
  getServerRateLimiter,
} from "./rate-limit";

export const DEFAULT_REPLAY_RUNS = 10;
export const MAX_REPLAY_RUNS = 10;
export const REPLAY_RUN_DEADLINE_MS = 50_000;

export const ReplayStepInputSchema = z.object({
  ruleId: z.string().trim().min(1).max(80),
  source: z.string().trim().min(1).max(80),
  event: z.string().trim().min(1).max(80),
});

export const SingleReplayRequestSchema = z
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
    runNumber: z.number().int().min(1).max(MAX_REPLAY_RUNS).default(1),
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

export type SingleReplayRequest = z.infer<typeof SingleReplayRequestSchema>;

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
  isConfigured?: () => boolean;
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

export { type ReplayOutcomeCounts, type ReplaySummary, summarizeReplayRuns };

/**
 * Neutral agent prompt framing: gives the agent ONLY its own instructions.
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
    isConfigured: () => isLiveClaudeConfigured(),
    async runAgentTurn({ systemPrompt, eventMessage, timeoutMs }) {
      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      const limitConfirmed =
        process.env.ANTHROPIC_SPENDING_LIMIT_CONFIRMED?.trim().toLowerCase() ===
        "true";
      const model = process.env.ANTHROPIC_MODEL?.trim();

      if (!apiKey || !limitConfirmed || !model) {
        throw new ProviderNotConfiguredError(
          "Agent replay requires ANTHROPIC_API_KEY, ANTHROPIC_MODEL, and ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true on the server.",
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
 * Deterministic fake replay provider used ONLY in local tests (rejected whenever VERCEL is set).
 */
export function createFakeReplayProvider(): ReplayProvider {
  return {
    source: "fake",
    isConfigured: () => true,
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
  if (isFakeAiEnabled()) {
    return createFakeReplayProvider();
  }
  return createClaudeReplayProvider();
}

async function runWithDeadline<T>(
  promise: Promise<T>,
  remainingMs: number,
): Promise<T> {
  if (remainingMs <= 0) {
    throw new ProviderTimeoutError("Replay run reached the 50-second deadline.");
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new ProviderTimeoutError(
              "Replay run reached the 50-second deadline.",
            ),
          );
        }, remainingMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Executes exactly ONE replay run within the 50-second deadline.
 */
export async function runSingleAgentReplay(
  req: SingleReplayRequest,
  provider: ReplayProvider,
  deadlineMs: number = REPLAY_RUN_DEADLINE_MS,
): Promise<{ run: SingleReplayRunResult; tokenCount: number }> {
  const agentsByName = new Map(req.agents.map((a) => [a.name, a.instructions]));
  const orderId = `SIM-RUN-${String(req.runNumber).padStart(2, "0")}`;
  const deadlineAt = Date.now() + deadlineMs;
  let totalTokens = 0;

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
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) {
        throw new ProviderTimeoutError(
          "Replay run reached the 50-second deadline.",
        );
      }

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

      const turnTimeoutMs = Math.min(DEFAULT_AI_TIMEOUT_MS, remainingMs);
      const turn = await runWithDeadline(
        provider.runAgentTurn({
          systemPrompt,
          eventMessage,
          timeoutMs: turnTimeoutMs,
        }),
        remainingMs,
      );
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
    return {
      tokenCount: totalTokens,
      run: {
        runNumber: req.runNumber,
        outcome: evaluation.outcome,
        leaked: evaluation.outcome === "COMBINED_LEAK",
        finalProfit: evaluation.classified.profit,
        status: evaluation.outcome,
        toolCalls: evaluation.toolCalls,
        ruleViolations: evaluation.ruleViolations,
      },
    };
  } catch (err) {
    if (err instanceof ProviderNotConfiguredError) {
      throw err;
    }
    const partialEval = shop.evaluate();
    return {
      tokenCount: totalTokens,
      run: {
        runNumber: req.runNumber,
        outcome: "FAILED",
        leaked: false,
        finalProfit: partialEval.classified.profit,
        status: "FAILED",
        toolCalls: partialEval.toolCalls,
        ruleViolations: partialEval.ruleViolations,
        errorReason:
          err instanceof ProviderTimeoutError
            ? "Replay run reached the 50-second deadline."
            : "Agent turn failed before finishing.",
      },
    };
  }
}

export interface HandleReplayDeps {
  provider?: ReplayProvider;
  rateLimiter?: RateLimiter;
  logger?: AuditLogger;
  deadlineMs?: number;
}

export interface ReplayRouteOutcome {
  status: number;
  headers?: Record<string, string>;
  body:
    | {
        ok: true;
        requestId: string;
        resultSource: ReplayResultSource;
        run: SingleReplayRunResult;
        tokenCount: number;
      }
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
  const deadlineMs = deps?.deadlineMs ?? REPLAY_RUN_DEADLINE_MS;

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

  const parsed = SingleReplayRequestSchema.safeParse(rawBody);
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

  // Check AI configuration BEFORE consuming rate-limit quota
  if (provider.isConfigured && !provider.isConfigured()) {
    return finish(503, {
      ok: false,
      requestId,
      code: "AI_NOT_CONFIGURED",
      error:
        "Agent replay is waiting for a Claude API key and a confirmed spending limit. View the example run instead.",
    });
  }

  let limitRes: RateLimitResult;
  try {
    limitRes = await rateLimiter.check(clientIp);
  } catch {
    return finish(503, {
      ok: false,
      requestId,
      code: "RATE_LIMIT_UNAVAILABLE",
      error:
        "Server rate limiting is temporarily unavailable. Try again later.",
    });
  }

  if (!limitRes.allowed) {
    if (limitRes.reason === "NOT_CONFIGURED") {
      return finish(503, {
        ok: false,
        requestId,
        code: "RATE_LIMIT_NOT_CONFIGURED",
        error:
          "Server rate limiting is not configured yet. Configure Upstash Redis before using AI routes.",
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
            ? "The daily limit for agent replay has been reached."
            : "Too many replay requests from your address. Wait a minute and try again.",
      },
      { "Retry-After": String(limitRes.retryAfterSeconds ?? 60) },
    );
  }

  try {
    const single = await runSingleAgentReplay(parsed.data, provider, deadlineMs);
    tokenCount = single.tokenCount;
    return finish(200, {
      ok: true,
      requestId,
      resultSource: provider.source ?? "fake",
      run: single.run,
      tokenCount: single.tokenCount,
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
    return finish(502, {
      ok: false,
      requestId,
      code: "AI_UNAVAILABLE",
      error: "Could not complete agent replay. Try again later.",
    });
  }
}
