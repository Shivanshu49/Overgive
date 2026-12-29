import "server-only";

export const MAX_REQUEST_BODY_BYTES = 64 * 1024; // 65,536 real bytes

export type ApiPostGuardResult =
  | { ok: true }
  | {
      ok: false;
      status: 415 | 403;
      code: "UNSUPPORTED_MEDIA_TYPE" | "FORBIDDEN_ORIGIN";
      error: string;
    };

export type ReadJsonBodyResult =
  | { ok: true; data: unknown; byteLength: number }
  | {
      ok: false;
      status: 413 | 400;
      code: "BODY_TOO_LARGE" | "INVALID_JSON";
      error: string;
    };

function resolveExpectedOrigin(request: Request): string | null {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      return null;
    }
  }
  try {
    const parsedUrl = new URL(request.url);
    const hostHeader = request.headers.get("host")?.trim();
    if (hostHeader) {
      const proto =
        request.headers
          .get("x-forwarded-proto")
          ?.split(",")[0]
          ?.trim()
          .toLowerCase() || parsedUrl.protocol.replace(/:$/, "");
      return new URL(`${proto}://${hostHeader}`).origin;
    }
    return parsedUrl.origin;
  } catch {
    return null;
  }
}

/**
 * Enforces JSON Content-Type (prevents text/plain form/sendBeacon cross-site abuse)
 * and production same-origin checks (Origin + Sec-Fetch-Site) BEFORE reading body bytes.
 */
export async function validateApiPostRequest(
  request: Request,
): Promise<ApiPostGuardResult> {
  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mediaType !== "application/json") {
    await request.body?.cancel().catch(() => {});
    return {
      ok: false,
      status: 415,
      code: "UNSUPPORTED_MEDIA_TYPE",
      error: "Content-Type must be application/json.",
    };
  }

  if (process.env.NODE_ENV === "production") {
    const fetchSite = request.headers
      .get("sec-fetch-site")
      ?.trim()
      .toLowerCase();
    if (fetchSite && fetchSite !== "same-origin") {
      await request.body?.cancel().catch(() => {});
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN_ORIGIN",
        error: "Cross-site requests are not allowed.",
      };
    }

    const expectedOrigin = resolveExpectedOrigin(request);
    const originHeader = request.headers.get("origin")?.trim();
    if (!expectedOrigin || !originHeader || originHeader !== expectedOrigin) {
      await request.body?.cancel().catch(() => {});
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN_ORIGIN",
        error: "Request origin is not allowed.",
      };
    }
  }

  return { ok: true };
}

/**
 * Reads a JSON request body while counting real UTF-8/binary bytes on the wire.
 * Immediately stops reading and cancels the stream once byteLength exceeds maxBytes (64 KB).
 */
export async function readJsonBodyWithLimit(
  request: Request,
  maxBytes: number = MAX_REQUEST_BODY_BYTES,
): Promise<ReadJsonBodyResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader.trim(), 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await request.body?.cancel().catch(() => {});
      return {
        ok: false,
        status: 413,
        code: "BODY_TOO_LARGE",
        error: "Request body exceeds the 64 KB limit.",
      };
    }
  }

  const body = request.body;
  if (!body) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_JSON",
      error: "Request body must be valid JSON.",
    };
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          code: "BODY_TOO_LARGE",
          error: "Request body exceeds the 64 KB limit.",
        };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    return {
      ok: false,
      status: 400,
      code: "INVALID_JSON",
      error: "Could not read request body.",
    };
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(combined);
    const data: unknown = JSON.parse(decoded);
    return { ok: true, data, byteLength: totalBytes };
  } catch {
    return {
      ok: false,
      status: 400,
      code: "INVALID_JSON",
      error: "Request body must be valid JSON.",
    };
  }
}
