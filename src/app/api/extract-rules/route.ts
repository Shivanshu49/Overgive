import { NextResponse } from "next/server";
import { handleExtractRulesRequest } from "@/ai/extract-rules";
import { extractClientIp } from "@/ai/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_JSON",
        error: "Request body must be valid JSON.",
      },
      { status: 400 },
    );
  }

  const clientIp = extractClientIp(request.headers);
  const outcome = await handleExtractRulesRequest(rawBody, clientIp);

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: outcome.headers,
  });
}
