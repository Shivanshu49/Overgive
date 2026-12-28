export interface ScrubbableSentryEvent {
  request?: {
    url?: string;
    data?: unknown;
    headers?: Record<string, string>;
    cookies?: unknown;
    query_string?: unknown;
  };
  user?: unknown;
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  breadcrumbs?: Array<{
    category?: string;
    message?: string;
    data?: Record<string, unknown>;
  }>;
  message?: string;
}

const SENSITIVE_TEXT_RE =
  /([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|order_id|customer_id|giveaway_id|instructions|shop_policy|agent_instructions)/i;

function sanitizeMessage(text: string | undefined): string | undefined {
  if (!text) {
    return text;
  }
  if (text.length > 300 || SENSITIVE_TEXT_RE.test(text)) {
    return "[redacted to protect merchant and rule data]";
  }
  return text;
}

function stripUrlQueryAndHash(url: string | undefined): string | undefined {
  if (!url) {
    return url;
  }
  return url.split("?")[0]?.split("#")[0];
}

/**
 * Strips all merchant file contents, row values, rule text, request bodies,
 * cookies, headers, user identifiers and query/hash strings before Sentry transmission.
 */
export function scrubSentryEvent<T extends ScrubbableSentryEvent>(event: T): T {
  const scrubbed: ScrubbableSentryEvent = { ...event };

  delete scrubbed.user;
  delete scrubbed.extra;

  if (scrubbed.request) {
    scrubbed.request = {
      url: stripUrlQueryAndHash(scrubbed.request.url),
    };
  }

  if (scrubbed.contexts) {
    const safeContexts: Record<string, unknown> = {};
    for (const key of ["runtime", "os", "browser", "nextjs"]) {
      if (key in scrubbed.contexts) {
        safeContexts[key] = scrubbed.contexts[key];
      }
    }
    scrubbed.contexts = safeContexts;
  }

  if (Array.isArray(scrubbed.breadcrumbs)) {
    scrubbed.breadcrumbs = scrubbed.breadcrumbs.map((crumb) => ({
      category: crumb.category,
      message: sanitizeMessage(crumb.message),
    }));
  }

  if (typeof scrubbed.message === "string") {
    scrubbed.message = sanitizeMessage(scrubbed.message);
  }

  return scrubbed as T;
}

export const SENTRY_PRIVACY_DEFAULTS = {
  sendDefaultPii: false,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  tracesSampleRate: 0,
} as const;
