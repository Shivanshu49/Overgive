import { describe, expect, it } from "vitest";
import {
  SENTRY_PRIVACY_DEFAULTS,
  scrubSentryEvent,
} from "@/monitoring/sentry-scrub";

describe("Stage 5.7 Sentry privacy scrubbing", () => {
  it("disables session replay and default PII", () => {
    expect(SENTRY_PRIVACY_DEFAULTS.sendDefaultPii).toBe(false);
    expect(SENTRY_PRIVACY_DEFAULTS.replaysSessionSampleRate).toBe(0);
    expect(SENTRY_PRIVACY_DEFAULTS.replaysOnErrorSampleRate).toBe(0);
  });

  it("strips request bodies, cookies, headers, query/hash params, extra, user and sensitive text", () => {
    const rawEvent = {
      message: "Failed parsing order_id O-01 for alice@shop.example",
      user: { id: "C-01", email: "alice@shop.example" },
      extra: { instructions: "secret agent prompt", csvRow: "O-01,1000,750" },
      request: {
        url: "https://crossfire.app/agent-test?foo=bar#sources=PROMO,SUPPORT",
        data: { instructions: "Promo agent gives 100 off" },
        headers: { authorization: "Bearer secret", cookie: "sid=123" },
        cookies: { sid: "123" },
        query_string: "foo=bar",
      },
      contexts: {
        runtime: { name: "node" },
        merchant: { orderIds: ["O-01"] },
      },
      breadcrumbs: [
        {
          category: "fetch",
          message: "POST /api/extract-rules with agent_instructions payload",
          data: { body: "secret rule text" },
        },
      ],
    };

    const scrubbed = scrubSentryEvent(rawEvent);
    const serialized = JSON.stringify(scrubbed);

    expect(serialized).not.toContain("alice@shop.example");
    expect(serialized).not.toContain("secret agent prompt");
    expect(serialized).not.toContain("O-01");
    expect(serialized).not.toContain("PROMO");
    expect(serialized).not.toContain("Bearer secret");
    expect(serialized).not.toContain("sid=123");
    expect(scrubbed.request?.url).toBe("https://crossfire.app/agent-test");
    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.extra).toBeUndefined();
    expect(scrubbed.contexts).toEqual({ runtime: { name: "node" } });
  });
});
