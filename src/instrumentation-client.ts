import {
  type RawSentryEvent,
  SENTRY_PRIVACY_DEFAULTS,
  scrubSentryEvent,
} from "./monitoring/sentry-scrub";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();

if (dsn) {
  void import("@sentry/nextjs").then((Sentry) => {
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
  });
}
