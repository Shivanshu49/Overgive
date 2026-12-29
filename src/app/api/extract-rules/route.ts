import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { defaultAuditLogger } from "@/ai/audit-log";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import { extractClientIp } from "@/ai/rate-limit";
import { readJsonBodyWithLimit } from "@/ai/read-json-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 40;

export async function POST(request: Request): Promise<NextResponse> {
  const startedAt = Date.now();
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
      { status: bodyResult.status },
    );
  }

  const clientIp = extractClientIp(request.headers);
  const outcome = await handleExtractRulesRequest(bodyResult.data, clientIp);

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: outcome.headers,
  });
}
