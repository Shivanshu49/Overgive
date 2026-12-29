export interface AllowedStackFrame {
  filename?: string;
  lineno?: number;
}

export interface AllowedException {
  type?: string;
  stacktrace?: {
    frames: AllowedStackFrame[];
  };
}

export interface AllowedSentryEvent {
  release?: string;
  environment?: string;
  exception?: {
    values: AllowedException[];
  };
}

export interface RawSentryStackFrame {
  filename?: unknown;
  lineno?: unknown;
  [key: string]: unknown;
}

export interface RawSentryException {
  type?: unknown;
  value?: unknown;
  stacktrace?: {
    frames?: unknown;
  };
  cause?: unknown;
  [key: string]: unknown;
}

export interface RawSentryEvent {
  release?: unknown;
  environment?: unknown;
  exception?: {
    values?: unknown;
  };
  [key: string]: unknown;
}

function stripUrlQueryAndHash(raw: string): string {
  return raw.split("?")[0]?.split("#")[0] ?? raw;
}

function sanitizeFrames(rawFrames: unknown): AllowedStackFrame[] | undefined {
  if (!Array.isArray(rawFrames)) {
    return undefined;
  }
  const frames: AllowedStackFrame[] = [];
  for (const frame of rawFrames) {
    if (!frame || typeof frame !== "object") {
      continue;
    }
    const candidate = frame as RawSentryStackFrame;
    const clean: AllowedStackFrame = {};
    if (typeof candidate.filename === "string" && candidate.filename.length > 0) {
      clean.filename = stripUrlQueryAndHash(candidate.filename);
    }
    if (
      typeof candidate.lineno === "number" &&
      Number.isFinite(candidate.lineno)
    ) {
      clean.lineno = candidate.lineno;
    }
    if (clean.filename !== undefined || clean.lineno !== undefined) {
      frames.push(clean);
    }
  }
  return frames;
}

/**
 * Constructs a brand-new Sentry event strictly from an allowlist:
 * - error type (exception.values[].type)
 * - stack file and line (stacktrace.frames[].filename without query/hash, lineno)
 * - release
 * - environment
 *
 * Drops all error messages, nested causes/mechanisms, tags, extra, breadcrumbs,
 * request data, user data, contexts, local variables and all other fields.
 */
export function scrubSentryEvent(event: RawSentryEvent): AllowedSentryEvent {
  const allowed: AllowedSentryEvent = {};

  if (typeof event.release === "string" && event.release.length > 0) {
    allowed.release = event.release;
  }
  if (typeof event.environment === "string" && event.environment.length > 0) {
    allowed.environment = event.environment;
  }

  const rawValues = event.exception?.values;
  if (Array.isArray(rawValues) && rawValues.length > 0) {
    const cleanValues: AllowedException[] = [];
    for (const rawExc of rawValues) {
      if (!rawExc || typeof rawExc !== "object") {
        continue;
      }
      const exc = rawExc as RawSentryException;
      const cleanExc: AllowedException = {};
      if (typeof exc.type === "string" && exc.type.length > 0) {
        cleanExc.type = exc.type.slice(0, 120);
      }
      const frames = sanitizeFrames(exc.stacktrace?.frames);
      if (frames && frames.length > 0) {
        cleanExc.stacktrace = { frames };
      }
      if (cleanExc.type !== undefined || cleanExc.stacktrace !== undefined) {
        cleanValues.push(cleanExc);
      }
    }
    if (cleanValues.length > 0) {
      allowed.exception = { values: cleanValues };
    }
  }

  return allowed;
}

export const SENTRY_PRIVACY_DEFAULTS = {
  sendDefaultPii: false,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  tracesSampleRate: 0,
  maxBreadcrumbs: 0,
} as const;
