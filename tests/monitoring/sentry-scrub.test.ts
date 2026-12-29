import { describe, expect, it } from "vitest";
import { classifyOrder } from "@/engine/classify";
import { formatMoney } from "@/engine/money";
import { buildReport } from "@/engine/report";
import { LossPathInputSchema, resolveRuleAmount } from "@/engine/rules";
import { searchLossPaths } from "@/engine/search";
import { evaluateSharedLimit } from "@/engine/shared-limit";
import {
  SENTRY_PRIVACY_DEFAULTS,
  scrubSentryEvent,
} from "@/monitoring/sentry-scrub";

describe("Stage 5.7 strict allowlist Sentry scrubbing", () => {
  it("disables session replay, default PII, traces and breadcrumbs", () => {
    expect(SENTRY_PRIVACY_DEFAULTS.sendDefaultPii).toBe(false);
    expect(SENTRY_PRIVACY_DEFAULTS.replaysSessionSampleRate).toBe(0);
    expect(SENTRY_PRIVACY_DEFAULTS.replaysOnErrorSampleRate).toBe(0);
    expect(SENTRY_PRIVACY_DEFAULTS.tracesSampleRate).toBe(0);
    expect(SENTRY_PRIVACY_DEFAULTS.maxBreadcrumbs).toBe(0);
  });

  it("builds outgoing events from a strict allowlist and strips fake order data from every field including nested causes", () => {
    const secrets = [
      "ORD-MSG-001",
      "ORD-LOG-002",
      "ORD-PARAM-003",
      "ORD-USER-004",
      "alice@merchant.example",
      "ORD-EXTRA-005",
      "ORD-TAG-006",
      "ORD-REQ-URL-007",
      "ORD-REQ-HASH-008",
      "ORD-REQ-BODY-009",
      "ORD-HEADER-010",
      "ORD-COOKIE-011",
      "ORD-CTX-012",
      "ORD-BREADCRUMB-013",
      "ORD-EXC-VALUE-014",
      "ORD-MECH-015",
      "ORD-LOCAL-VAR-016",
      "ORD-CTX-LINE-017",
      "ORD-PRE-CTX-018",
      "ORD-POST-CTX-019",
      "ORD-ABS-PATH-020",
      "ORD-FRAME-QUERY-021",
      "ORD-FRAME-HASH-022",
      "ORD-LINKED-CAUSE-023",
      "ORD-LINKED-VAR-024",
      "ORD-NESTED-CAUSE-025",
      "ORD-DEEP-CAUSE-026",
      "ORD-THREAD-027",
      "ORD-SPAN-028",
      "ORD-SERVER-029",
      "ORD-TX-030",
      "ORD-FINGERPRINT-031",
    ];

    const rawEvent = {
      release: "crossfire@0.1.0",
      environment: "production",
      message: "Failed on order ORD-MSG-001",
      logentry: {
        message: "Order ORD-LOG-002",
        params: ["ORD-PARAM-003"],
      },
      user: { id: "ORD-USER-004", email: "alice@merchant.example" },
      extra: { csvRow: "ORD-EXTRA-005,1000,750" },
      tags: { order_id: "ORD-TAG-006" },
      request: {
        url: "https://crossfire.app/leak-report?id=ORD-REQ-URL-007#sources=ORD-REQ-HASH-008",
        data: { order: "ORD-REQ-BODY-009" },
        headers: { authorization: "Bearer ORD-HEADER-010" },
        cookies: { sid: "ORD-COOKIE-011" },
        query_string: "id=ORD-REQ-URL-007",
      },
      contexts: {
        runtime: { name: "node" },
        merchant: { orderId: "ORD-CTX-012" },
      },
      breadcrumbs: [
        {
          category: "ui.click",
          message: "Clicked ORD-BREADCRUMB-013",
          data: { order: "ORD-BREADCRUMB-013" },
        },
      ],
      exception: {
        values: [
          {
            type: "RangeError",
            value: "Bad giveaway on ORD-EXC-VALUE-014",
            mechanism: { type: "generic", data: { order: "ORD-MECH-015" } },
            stacktrace: {
              frames: [
                {
                  filename:
                    "https://crossfire.app/src/engine/classify.ts?q=ORD-FRAME-QUERY-021#ORD-FRAME-HASH-022",
                  lineno: 54,
                  colno: 12,
                  function: "classifyOrder",
                  abs_path: "/tmp/ORD-ABS-PATH-020/classify.ts",
                  context_line: "const order = 'ORD-CTX-LINE-017';",
                  pre_context: ["// ORD-PRE-CTX-018"],
                  post_context: ["// ORD-POST-CTX-019"],
                  vars: { orderId: "ORD-LOCAL-VAR-016" },
                },
              ],
            },
            cause: {
              type: "TypeError",
              value: "Inner cause ORD-NESTED-CAUSE-025",
              message: "Inner cause ORD-NESTED-CAUSE-025",
              stacktrace: {
                frames: [
                  {
                    filename: "src/import/csv-import.ts",
                    lineno: 210,
                    vars: { row: "ORD-NESTED-CAUSE-025" },
                  },
                ],
              },
              cause: {
                type: "Error",
                value: "Deep cause ORD-DEEP-CAUSE-026",
              },
            },
          },
          {
            // Sentry LinkedErrors representation of Error.cause
            type: "Error",
            value: "Linked cause ORD-LINKED-CAUSE-023",
            stacktrace: {
              frames: [
                {
                  filename: "src/workers/import-handler.ts",
                  lineno: 14,
                  vars: { csv: "ORD-LINKED-VAR-024" },
                },
              ],
            },
          },
        ],
      },
      threads: { values: [{ id: 1, name: "ORD-THREAD-027" }] },
      spans: [{ description: "ORD-SPAN-028" }],
      server_name: "ORD-SERVER-029",
      transaction: "/leak-report/ORD-TX-030",
      fingerprint: ["ORD-FINGERPRINT-031"],
    };

    const scrubbed = scrubSentryEvent(rawEvent);
    const serialized = JSON.stringify(scrubbed);

    for (const secret of secrets) {
      expect(serialized, `Leaked secret ${secret}`).not.toContain(secret);
    }

    // Strict allowlist top-level keys only
    expect(Object.keys(scrubbed).sort()).toEqual([
      "environment",
      "exception",
      "release",
    ]);
    expect(scrubbed.release).toBe("crossfire@0.1.0");
    expect(scrubbed.environment).toBe("production");
    expect(scrubbed.exception).toEqual({
      values: [
        {
          type: "RangeError",
          stacktrace: {
            frames: [
              {
                filename: "https://crossfire.app/src/engine/classify.ts",
                lineno: 54,
              },
            ],
          },
        },
        {
          type: "Error",
          stacktrace: {
            frames: [
              {
                filename: "src/workers/import-handler.ts",
                lineno: 14,
              },
            ],
          },
        },
      ],
    });
  });

  it("omits IDs and raw values from all engine error messages", () => {
    let classifyErr = "";
    try {
      classifyOrder(
        {
          orderId: "SECRET-ORD-999",
          customerId: "SECRET-CUST-888",
          orderedAt: "2026-10-01",
          currency: "INR",
          price: 10000,
          cost: 5000,
          itemReturned: false,
        },
        [
          {
            giveawayId: "SECRET-GIVEAWAY-777",
            orderId: "SECRET-ORD-999",
            type: "discount",
            source: "SECRET-SRC",
            amount: 12.34,
            occurredAt: "2026-10-01",
          },
        ],
        0,
      );
    } catch (err) {
      classifyErr = err instanceof Error ? err.message : String(err);
    }
    expect(classifyErr).not.toBe("");
    expect(classifyErr).not.toContain("SECRET-GIVEAWAY-777");
    expect(classifyErr).not.toContain("SECRET-ORD-999");
    expect(classifyErr).not.toContain("12.34");

    const dupRuleRes = LossPathInputSchema.safeParse({
      product: { price: 10000, cost: 5000 },
      floor: 0,
      events: ["ORDER_PLACED"],
      rules: [
        {
          id: "SECRET-RULE-ID-555",
          source: "PROMO",
          type: "discount",
          amount: { kind: "fixed", minor: 1000 },
          event: "ORDER_PLACED",
          maxUses: 1,
          blockedBy: [],
        },
        {
          id: "SECRET-RULE-ID-555",
          source: "PROMO",
          type: "discount",
          amount: { kind: "fixed", minor: 1000 },
          event: "ORDER_PLACED",
          maxUses: 1,
          blockedBy: [],
        },
      ],
    });
    expect(dupRuleRes.success).toBe(false);
    if (!dupRuleRes.success) {
      expect(dupRuleRes.error.issues[0]?.message).not.toContain(
        "SECRET-RULE-ID-555",
      );
    }

    for (const fn of [
      () => formatMoney(12.34, "INR"),
      () => buildReport([], [], 12.34),
      () =>
        resolveRuleAmount(
          { amount: { kind: "fixed", minor: 100 } },
          -98765,
        ),
      () =>
        searchLossPaths({
          product: { price: -98765, cost: 0 },
          events: [],
          rules: [],
        }),
      () =>
        evaluateSharedLimit({
          product: { price: -98765, cost: 0 },
          events: [],
          rules: [],
        }),
    ]) {
      let msg = "";
      try {
        fn();
      } catch (err) {
        msg = err instanceof Error ? err.message : String(err);
      }
      expect(msg).not.toBe("");
      expect(msg).not.toContain("12.34");
      expect(msg).not.toContain("98765");
    }
  });
});
