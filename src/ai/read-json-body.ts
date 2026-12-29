export const MAX_REQUEST_BODY_BYTES = 64 * 1024; // 65,536 real bytes

export type ReadJsonBodyResult =
  | { ok: true; data: unknown; byteLength: number }
  | {
      ok: false;
      status: 413 | 400;
      code: "BODY_TOO_LARGE" | "INVALID_JSON";
      error: string;
    };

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
