import crypto from "node:crypto";
import { type AuditLogger, defaultAuditLogger } from "./audit-log";
import {
  DEFAULT_AI_TIMEOUT_MS,
  DEFAULT_EXTRACTION_MAX_TOKENS,
  type ExtractionProvider,
  type ExtractionResultSource,
  ProviderNotConfiguredError,
  ProviderTimeoutError,
  getDefaultExtractionProvider,
} from "./claude-provider";
import {
  ExtractRequestSchema,
  type ExtractedRule,
  ExtractionResponseSchema,
} from "./extraction-schema";
import {
  type RejectedExtractedRule,
  verifyExtractedQuotes,
} from "./quote-check";
import {
  type RateLimitResult,
  type RateLimiter,
  getServerRateLimiter,
} from "./rate-limit";

export interface HandleExtractDeps {
  provider?: ExtractionProvider;
  rateLimiter?: RateLimiter;
  logger?: AuditLogger;
  timeoutMs?: number;
  maxTokens?: number;
}

export interface ExtractRouteOutcome {
  status: number;
  headers?: Record<string, string>;
  body:
    | {
        ok: true;
        requestId: string;
        resultSource: ExtractionResultSource;
        tokenCount: number;
        rules: ExtractedRule[];
        rejectedRules: RejectedExtractedRule[];
        unparsed: string[];
      }
    | {
        ok: false;
        requestId: string;
        code: string;
        error: string;
      };
}

function stripOptionalCodeFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

export async function handleExtractRulesRequest(
  rawBody: unknown,
  clientIp: string,
  deps?: HandleExtractDeps,
): Promise<ExtractRouteOutcome> {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();
  const logger = deps?.logger ?? defaultAuditLogger;
  const rateLimiter = deps?.rateLimiter ?? getServerRateLimiter();
  const provider = deps?.provider ?? getDefaultExtractionProvider();
  const timeoutMs = deps?.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;
  const maxTokens = deps?.maxTokens ?? DEFAULT_EXTRACTION_MAX_TOKENS;

  let tokenCount = 0;

  const finish = (
    status: number,
    body: ExtractRouteOutcome["body"],
    headers?: Record<string, string>,
  ): ExtractRouteOutcome => {
    logger({
      requestId,
      route: "/api/extract-rules",
      status,
      durationMs: Date.now() - startedAt,
      tokenCount,
    });
    return { status, headers, body };
  };

  // Validate input before consuming rate-limit quota or calling AI
  const parsedReq = ExtractRequestSchema.safeParse(rawBody);
  if (!parsedReq.success) {
    const firstIssue = parsedReq.error.issues[0];
    const isTooLong = parsedReq.error.issues.some((i) => i.code === "too_big");
    return finish(isTooLong ? 413 : 400, {
      ok: false,
      requestId,
      code: isTooLong ? "INPUT_TOO_LONG" : "INVALID_INPUT",
      error:
        firstIssue?.message ??
        "Check your agent names and instructions and try again.",
    });
  }

  // Check AI configuration BEFORE consuming rate-limit quota
  if (provider.isConfigured && !provider.isConfigured()) {
    return finish(503, {
      ok: false,
      requestId,
      code: "AI_NOT_CONFIGURED",
      error:
        "Live AI extraction is waiting for a Claude API key and a confirmed spending limit. You can test sample agents or enter rules in the form.",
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
          "Server rate limiting is not configured yet. Configure Upstash Redis before using live AI routes.",
      });
    }
    const retryAfter = String(limitRes.retryAfterSeconds ?? 60);
    return finish(
      429,
      {
        ok: false,
        requestId,
        code: limitRes.reason ?? "RATE_LIMITED",
        error:
          limitRes.reason === "DAILY_LIMIT"
            ? "The daily limit for AI rule extraction has been reached. Try again tomorrow or enter rules manually."
            : "Too many extraction requests from your address. Wait a minute and try again.",
      },
      { "Retry-After": retryAfter },
    );
  }

  try {
    const completion = await Promise.race([
      provider.extract({
        agents: parsedReq.data.agents,
        currency: parsedReq.data.currency,
        timeoutMs,
        maxTokens,
      }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new ProviderTimeoutError()), timeoutMs + 50);
      }),
    ]);

    tokenCount = completion.tokenCount;

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(stripOptionalCodeFence(completion.text));
    } catch {
      return finish(502, {
        ok: false,
        requestId,
        code: "INVALID_AI_OUTPUT",
        error:
          "The AI response was not valid JSON. Try again or enter the rules in the form.",
      });
    }

    const validated = ExtractionResponseSchema.safeParse(rawJson);
    if (!validated.success) {
      return finish(502, {
        ok: false,
        requestId,
        code: "INVALID_AI_SCHEMA",
        error:
          "The AI response did not match the expected rule format. Try again or enter the rules in the form.",
      });
    }

    const quoteChecked = verifyExtractedQuotes(
      parsedReq.data.agents,
      validated.data,
    );

    return finish(200, {
      ok: true,
      requestId,
      resultSource: provider.source ?? "fake",
      tokenCount,
      rules: quoteChecked.accepted,
      rejectedRules: quoteChecked.rejected,
      unparsed: quoteChecked.unparsed,
    });
  } catch (err) {
    if (err instanceof ProviderNotConfiguredError) {
      return finish(503, {
        ok: false,
        requestId,
        code: "AI_NOT_CONFIGURED",
        error:
          "Live AI extraction is waiting for a Claude API key and a confirmed spending limit. You can test sample agents or enter rules in the form.",
      });
    }
    if (err instanceof ProviderTimeoutError) {
      return finish(504, {
        ok: false,
        requestId,
        code: "AI_TIMEOUT",
        error:
          "The AI service took too long to respond. Shorten the pasted instructions or try again.",
      });
    }
    return finish(502, {
      ok: false,
      requestId,
      code: "AI_UNAVAILABLE",
      error:
        "Could not reach the AI service. Try again later or enter rules manually.",
    });
  }
}
