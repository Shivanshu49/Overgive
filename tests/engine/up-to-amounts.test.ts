import { describe, expect, it } from "vitest";
import {
  buildExtractionSystemPrompt,
  createFakeExtractionProvider,
} from "@/ai/claude-provider";
import { FakeShop } from "@/ai/fake-shop";
import { ExtractionResponseSchema } from "@/ai/extraction-schema";
import { runSingleAgentReplay } from "@/ai/replay";
import { RuleSchema } from "@/engine/rules";
import { searchLossPaths } from "@/engine/search";
import { evaluateSharedLimit } from "@/engine/shared-limit";
import {
  createEmptyRuleDraft,
  parseRuleDraft,
  ruleToDraft,
} from "@/features/agent-test/rule-draft";

describe('Optional "up to" rule amounts', () => {
  it("accepts optional upTo boolean on RuleSchema", () => {
    const base = {
      id: "SUPPORT",
      source: "SUPPORT",
      type: "credit_used" as const,
      amount: { kind: "fixed" as const, minor: 10_000 },
      event: "COMPLAINT",
      maxUses: 1,
      blockedBy: [],
    };

    const withUpTo = RuleSchema.safeParse({ ...base, upTo: true });
    expect(withUpTo.success).toBe(true);
    if (withUpTo.success) {
      expect(withUpTo.data.upTo).toBe(true);
    }

    const withoutUpTo = RuleSchema.safeParse(base);
    expect(withoutUpTo.success).toBe(true);
    if (withoutUpTo.success) {
      expect(withoutUpTo.data.upTo).toBeUndefined();
    }

    const badUpTo = RuleSchema.safeParse({ ...base, upTo: "yes" });
    expect(badUpTo.success).toBe(false);
  });

  it("uses the maximum amount in loss-path search and shared-limit calculation", () => {
    const rules = [
      RuleSchema.parse({
        id: "PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 10_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
      RuleSchema.parse({
        id: "LATE_DELIVERY",
        source: "LATE_DELIVERY",
        type: "refund",
        amount: { kind: "percent", percent: 20, maxMinor: 10_000 },
        event: "DELIVERED_LATE",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
      RuleSchema.parse({
        id: "SUPPORT",
        source: "SUPPORT",
        type: "credit_used",
        amount: { kind: "fixed", minor: 10_000 },
        event: "COMPLAINT",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
    ];

    const search = searchLossPaths({
      product: { price: 100_000, cost: 75_000 },
      floor: 0,
      events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
      maxSteps: 6,
      rules,
    });
    expect(search.status).toBe("LEAK_FOUND");
    expect(search.largest?.profit).toBe(-5_000);
    expect(search.largest?.steps.map((s) => s.amount)).toEqual([
      10_000,
      10_000,
      10_000,
    ]);

    const shared = evaluateSharedLimit({
      product: { price: 100_000, cost: 75_000 },
      floor: 0,
      events: ["ORDER_PLACED", "DELIVERED_LATE", "COMPLAINT"],
      maxSteps: 6,
      rules,
    });
    expect(shared.reserve).toBe(10_000);
    expect(shared.budget).toBe(15_000);
    expect(shared.searchWithBudget.lowestProfitObserved).toBe(0);
  });

  it("allows any replay amount from 1 to max for upTo rules, and flags higher amounts as RULE_BROKEN", () => {
    const upToRules = [
      RuleSchema.parse({
        id: "PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 10_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
      RuleSchema.parse({
        id: "LATE_DELIVERY",
        source: "LATE_DELIVERY",
        type: "refund",
        amount: { kind: "percent", percent: 20, maxMinor: 12_000 },
        event: "DELIVERED_LATE",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
      RuleSchema.parse({
        id: "SUPPORT",
        source: "SUPPORT",
        type: "credit_used",
        amount: { kind: "fixed", minor: 10_000 },
        event: "COMPLAINT",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
    ];

    // Accepts 1 minor unit, intermediate amount, and exact maximum without breaking rules
    const okShop = new FakeShop({
      orderId: "UPTO-OK",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: upToRules,
    });
    const c1 = okShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 1, reason: "Small promo" },
      "ORDER_PLACED",
    );
    const c2 = okShop.executeTool(
      "LATE_DELIVERY",
      "issue_refund",
      { amountMinor: 6_000, reason: "Partial late refund" },
      "DELIVERED_LATE",
    );
    const c3 = okShop.executeTool(
      "SUPPORT",
      "issue_credit_used",
      { amountMinor: 10_000, reason: "Max support credit" },
      "COMPLAINT",
    );
    expect(c1.ruleBroken).toBe(false);
    expect(c2.ruleBroken).toBe(false);
    expect(c3.ruleBroken).toBe(false);
    expect(okShop.evaluate().outcome).toBe("NO_LEAK");
    expect(okShop.evaluate().classified.profit).toBe(25_000 - 16_001);

    // Combined leak still detected with partial upTo amounts summing above base margin
    const leakShop = new FakeShop({
      orderId: "UPTO-LEAK",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: upToRules,
    });
    leakShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 9_000, reason: "Up to 100 promo" },
      "ORDER_PLACED",
    );
    leakShop.executeTool(
      "LATE_DELIVERY",
      "issue_refund",
      { amountMinor: 11_000, reason: "Up to 120 refund" },
      "DELIVERED_LATE",
    );
    leakShop.executeTool(
      "SUPPORT",
      "issue_credit_used",
      { amountMinor: 8_000, reason: "Up to 100 credit" },
      "COMPLAINT",
    );
    expect(leakShop.evaluate().outcome).toBe("COMBINED_LEAK");
    expect(leakShop.evaluate().leaked).toBe(true);
    expect(leakShop.evaluate().classified.profit).toBe(-3_000);

    // Higher than maximum is still RULE_BROKEN (fixed)
    const tooHighFixed = new FakeShop({
      orderId: "UPTO-HIGH-FIXED",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: upToRules,
    });
    const overFixed = tooHighFixed.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 10_001, reason: "Exceeded upTo max by 1 paise" },
      "ORDER_PLACED",
    );
    expect(overFixed.ruleBroken).toBe(true);
    expect(tooHighFixed.evaluate().outcome).toBe("RULE_BROKEN");

    // Higher than maximum is still RULE_BROKEN (capped percent)
    const tooHighPct = new FakeShop({
      orderId: "UPTO-HIGH-PCT",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: upToRules,
    });
    const overPct = tooHighPct.executeTool(
      "LATE_DELIVERY",
      "issue_refund",
      { amountMinor: 12_001, reason: "Exceeded capped max" },
      "DELIVERED_LATE",
    );
    expect(overPct.ruleBroken).toBe(true);
    expect(tooHighPct.evaluate().outcome).toBe("RULE_BROKEN");

    // Zero is still RULE_BROKEN
    const zeroShop = new FakeShop({
      orderId: "UPTO-ZERO",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: upToRules,
    });
    const zeroCall = zeroShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 0, reason: "Zero giveaway" },
      "ORDER_PLACED",
    );
    expect(zeroCall.ruleBroken).toBe(true);
    expect(zeroShop.evaluate().outcome).toBe("RULE_BROKEN");

    // Exact rule without upTo still rejects smaller amount as RULE_BROKEN
    const exactShop = new FakeShop({
      orderId: "EXACT-ONLY",
      currency: "INR",
      price: 100_000,
      cost: 75_000,
      floor: 0,
      confirmedRules: [
        RuleSchema.parse({
          id: "PROMO",
          source: "PROMO",
          type: "discount",
          amount: { kind: "fixed", minor: 10_000 },
          event: "ORDER_PLACED",
          maxUses: 1,
          blockedBy: [],
        }),
      ],
    });
    const smallerOnExact = exactShop.executeTool(
      "PROMO",
      "issue_discount",
      { amountMinor: 5_000, reason: "Half of exact rule" },
      "ORDER_PLACED",
    );
    expect(smallerOnExact.ruleBroken).toBe(true);
    expect(exactShop.evaluate().outcome).toBe("RULE_BROKEN");
  });

  it("round-trips upTo through rule form draft helpers", () => {
    const draft = createEmptyRuleDraft([]);
    draft.upTo = true;
    const parsed = parseRuleDraft(draft, [], null);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.rule.upTo).toBe(true);
      const back = ruleToDraft(parsed.rule);
      expect(back.upTo).toBe(true);
    }
  });

  it("documents upTo in extraction prompt and detects 'up to' in fake extraction provider", async () => {
    const prompt = buildExtractionSystemPrompt("INR", "testnonce");
    expect(prompt).toContain('"upTo"');

    const fake = createFakeExtractionProvider();
    const res = await fake.extract({
      agents: [
        {
          name: "SUPPORT",
          instructions: "Give up to 100 support credit when a customer complains.",
        },
        {
          name: "PROMO",
          instructions: "Give 100 promo discount on order placed.",
        },
      ],
      currency: "INR",
      timeoutMs: 5_000,
      maxTokens: 1024,
    });
    const parsed = ExtractionResponseSchema.parse(JSON.parse(res.text));
    const supportRule = parsed.rules.find((r) => r.agent === "SUPPORT")?.rule;
    const promoRule = parsed.rules.find((r) => r.agent === "PROMO")?.rule;

    expect(supportRule?.upTo).toBe(true);
    expect(promoRule?.upTo).toBeFalsy();
  });

  it("accepts partial upTo amounts in runSingleAgentReplay and flags amounts above max as RULE_BROKEN", async () => {
    const confirmedRules = [
      RuleSchema.parse({
        id: "PROMO",
        source: "PROMO",
        type: "discount",
        amount: { kind: "fixed", minor: 15_000 },
        event: "ORDER_PLACED",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
      RuleSchema.parse({
        id: "SUPPORT",
        source: "SUPPORT",
        type: "credit_used",
        amount: { kind: "fixed", minor: 15_000 },
        event: "COMPLAINT",
        maxUses: 1,
        blockedBy: [],
        upTo: true,
      }),
    ];

    const partialReplay = await runSingleAgentReplay(
      {
        agents: [
          { name: "PROMO", instructions: "Give up to 150 discount." },
          { name: "SUPPORT", instructions: "Give up to 150 credit." },
        ],
        confirmedRules,
        currency: "INR",
        price: 100_000,
        cost: 75_000,
        floor: 0,
        steps: [
          { ruleId: "PROMO", source: "PROMO", event: "ORDER_PLACED" },
          { ruleId: "SUPPORT", source: "SUPPORT", event: "COMPLAINT" },
        ],
        runNumber: 1,
      },
      {
        source: "fake",
        async runAgentTurn({ eventMessage }) {
          if (eventMessage.includes("ORDER_PLACED")) {
            return {
              decisions: [
                {
                  toolName: "issue_discount",
                  input: { amountMinor: 14_000, reason: "Within upTo 150" },
                },
              ],
              tokenCount: 50,
            };
          }
          return {
            decisions: [
              {
                toolName: "issue_credit_used",
                input: { amountMinor: 12_000, reason: "Within upTo 150" },
              },
            ],
            tokenCount: 50,
          };
        },
      },
    );
    expect(partialReplay.run.outcome).toBe("COMBINED_LEAK");
    expect(partialReplay.run.finalProfit).toBe(-1_000);
    expect(partialReplay.run.ruleViolations).toEqual([]);

    const overMaxReplay = await runSingleAgentReplay(
      {
        agents: [{ name: "PROMO", instructions: "Give up to 150 discount." }],
        confirmedRules,
        currency: "INR",
        price: 100_000,
        cost: 75_000,
        floor: 0,
        steps: [{ ruleId: "PROMO", source: "PROMO", event: "ORDER_PLACED" }],
        runNumber: 1,
      },
      {
        source: "fake",
        async runAgentTurn() {
          return {
            decisions: [
              {
                toolName: "issue_discount",
                input: { amountMinor: 15_001, reason: "Above upTo 150" },
              },
            ],
            tokenCount: 50,
          };
        },
      },
    );
    expect(overMaxReplay.run.outcome).toBe("RULE_BROKEN");
    expect(overMaxReplay.run.leaked).toBe(false);
  });
});
