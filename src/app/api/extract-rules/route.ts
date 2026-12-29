import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { defaultAuditLogger } from "@/ai/audit-log";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import { extractClientIp } from "@/ai/rate-limit";
import {
  readJsonBodyWithLimit,
  validateApiPostRequest,
} from "@/ai/read-json-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
  const guard = await validateApiPostRequest(request);
  if (!guard.ok) {
    const requestId = crypto.randomUUID();
    defaultAuditLogger({
      requestId,
      route: "/api/extract-rules",
      status: guard.status,
      durationMs: Date.now() - startedAt,
      tokenCount: 0,
    });
    return NextResponse.json(
      {
        ok: false,
        requestId,
        code: guard.code,
        error: guard.error,
      },
      { status: guard.status, headers: NO_STORE_HEADERS },
    );
  }

  const bodyResult = await readJsonBodyWithLimit(request);
  if (!bodyResult.ok) {
    const requestId = crypto.randomUUID();
    defaultAuditLogger({
      requestId,
      route: "/api/extract-rules",
      status: bodyResult.status,
      durationMs: Date.now() - startedAt,
      tokenCount: 0,
    });
    return NextResponse.json(
      {
        ok: false,
        requestId,
        code: bodyResult.code,
        error: bodyResult.error,
      },
      { status: bodyResult.status, headers: NO_STORE_HEADERS },
    );
  }

  const clientIp = extractClientIp(request.headers);
  const outcome = await handleExtractRulesRequest(bodyResult.data, clientIp, {
    signal: request.signal,
  });

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: {
      ...NO_STORE_HEADERS,
      ...outcome.headers,
    },
  });
}
