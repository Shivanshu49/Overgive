import * as Sentry from "@sentry/nextjs";
import {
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
}
