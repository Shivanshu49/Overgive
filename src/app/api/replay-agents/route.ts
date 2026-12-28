import { NextResponse } from "next/server";
import { extractClientIp } from "@/ai/rate-limit";
import { handleReplayAgentsRequest } from "@/ai/replay";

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
  const outcome = await handleReplayAgentsRequest(rawBody, clientIp);

  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: outcome.headers,
  });
}
