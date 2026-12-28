import {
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
        return scrubSentryEvent(event);
      },
      beforeBreadcrumb(breadcrumb) {
        return {
          category: breadcrumb.category,
          type: breadcrumb.type,
          level: breadcrumb.level,
        };
      },
    });
  });
}
