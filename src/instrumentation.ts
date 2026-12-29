import * as Sentry from "@sentry/nextjs";
import {
  type RawSentryEvent,
  SENTRY_PRIVACY_DEFAULTS,
  scrubSentryEvent,
} from "./monitoring/sentry-scrub";

export async function register(): Promise<void> {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) {
    return;
  }

  Sentry.init({
    dsn,
    ...SENTRY_PRIVACY_DEFAULTS,
    beforeSend(event) {
      return scrubSentryEvent(event as unknown as RawSentryEvent) as typeof event;
    },
    beforeBreadcrumb() {
      return null;
    },
  });
}

export const onRequestError: typeof Sentry.captureRequestError = (
  ...args
) => {
  if (!process.env.SENTRY_DSN?.trim()) {
    return;
  }
  return Sentry.captureRequestError(...args);
};
