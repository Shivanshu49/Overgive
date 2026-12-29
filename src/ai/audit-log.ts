import "server-only";

export interface SafeRouteAuditEntry {
  requestId: string;
  route: string;
  status: number;
  durationMs: number;
  tokenCount: number;
}

export type AuditLogger = (entry: SafeRouteAuditEntry) => void;

/**
 * Logs only metadata (requestId, route, status, durationMs, tokenCount).
 * Never logs rule text, replay events, fake shop results or merchant files.
 */
export const defaultAuditLogger: AuditLogger = (entry) => {
  const safeLine = JSON.stringify({
    requestId: entry.requestId,
    route: entry.route,
    status: entry.status,
    durationMs: entry.durationMs,
    tokenCount: entry.tokenCount,
  });
  console.info(safeLine);
};
