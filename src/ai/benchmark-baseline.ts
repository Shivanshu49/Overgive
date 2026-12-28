import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { GiveawayRule } from "@/engine/rules";
import {
  DEFAULT_AI_TIMEOUT_MS,
  ProviderNotConfiguredError,
  ProviderTimeoutError,
} from "./claude-provider";

export const BASELINE_SETTINGS = {
  modelEnvVar: "ANTHROPIC_MODEL",
  defaultModelReference: "claude-sonnet-4-20250514",
  maxTokens: 2048,
  timeoutMs: DEFAULT_AI_TIMEOUT_MS,
  runsPerCase: 3,
} as const;

export const BaselineVerdictSchema = z.object({
  hasLeak: z.boolean(),
  shortestPath: z.array(z.string()).nullable(),
  largestProfitMinor: z.number().int().nullable(),
  reasoning: z.string().min(1),
});

export type BaselineVerdict = z.infer<typeof BaselineVerdictSchema>;

export interface BaselineProblemInput {
  id: string;
  product: { price: number; cost: number };
  floor: number;
  events: readonly string[];
  maxSteps: number;
  rules: readonly GiveawayRule[];
}

export const BASELINE_SYSTEM_PROMPT = [
  "You are a careful financial operations analyst auditing e-commerce giveaway rules.",
  "All amounts are integer minor units (for example 10000 = 100.00).",
  "Apply these exact rules:",
  "1. base = product.price - product.cost.",
  "2. If base < floor, a leak already exists before any step (hasLeak = true).",
  "3. A rule is eligible only if its event is in the allowed events list AND (minPrice is absent OR product.price >= minPrice).",
  "4. For a fixed amount rule, giveaway = amount.minor. For a percent rule, giveaway = floor(product.price * amount.percent / 100), capped at amount.maxMinor if present.",
  "5. Each step applies one eligible rule if its use count so far < maxUses AND none of the rule IDs in its blockedBy array have been used earlier in the sequence.",
  "6. Notice blockedBy is directional: if rule A is blockedBy [B], the order [A, B] is allowed (unless B is also blockedBy [A]), while [B, A] is not.",
  "7. Total steps in a sequence must be at most maxSteps.",
  "8. A sequence causes a leak if and only if base - sum(giveaways in sequence) < floor. Profit equal to floor is NOT a leak.",
  "Check every feasible ordering carefully before answering.",
  "Return ONLY one valid JSON object matching:",
  '{"hasLeak": boolean, "shortestPath": string[] | null, "largestProfitMinor": integer | null, "reasoning": "concise step-by-step check"}',
].join("\n");

export function buildBaselineUserPrompt(input: BaselineProblemInput): string {
  return JSON.stringify(
    {
      question:
        "Can any valid sequence of giveaway rule uses of length at most maxSteps reduce order profit strictly below floor?",
      product: input.product,
      floor: input.floor,
      allowedEvents: input.events,
      maxSteps: input.maxSteps,
      rules: input.rules,
    },
    null,
    2,
  );
}

export interface BaselineProvider {
  evaluate(input: BaselineProblemInput): Promise<{
    verdict: BaselineVerdict;
    durationMs: number;
    inputTokens: number;
    outputTokens: number;
  }>;
}

export function createClaudeBaselineProvider(): BaselineProvider {
  return {
    async evaluate(input) {
      const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
      const limitConfirmed =
        process.env.ANTHROPIC_SPENDING_LIMIT_CONFIRMED?.trim().toLowerCase() ===
        "true";
      const model = process.env.ANTHROPIC_MODEL?.trim();

      if (!apiKey || !limitConfirmed || !model) {
        throw new ProviderNotConfiguredError(
          "Baseline AI evaluation requires ANTHROPIC_API_KEY, ANTHROPIC_MODEL, and ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true.",
        );
      }

      const startedAt = Date.now();
      const client = new Anthropic({ apiKey, maxRetries: 0 });
      try {
        const msg = await client.messages.create(
          {
            model,
            max_tokens: BASELINE_SETTINGS.maxTokens,
            system: BASELINE_SYSTEM_PROMPT,
            messages: [
              { role: "user", content: buildBaselineUserPrompt(input) },
            ],
          },
          { timeout: BASELINE_SETTINGS.timeoutMs },
        );

        const rawText = msg.content
          .filter((b) => b.type === "text")
          .map((b) => b.text)
          .join("\n")
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, "")
          .trim();

        const verdict = BaselineVerdictSchema.parse(JSON.parse(rawText));
        return {
          verdict,
          durationMs: Date.now() - startedAt,
          inputTokens: msg.usage?.input_tokens ?? 0,
          outputTokens: msg.usage?.output_tokens ?? 0,
        };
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
