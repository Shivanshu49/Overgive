"use client";

import { useMemo } from "react";
import { type Currency, formatMoney } from "@/engine/money";
import {
  type UnclearRuleSpec,
  evaluateRuleReadings,
} from "@/engine/readings";
import type { GiveawayRule } from "@/engine/rules";
import { describeProfitOutcome } from "./search-copy";

export interface ReadingsComparisonPanelProps {
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  maxSteps: number;
  events: readonly string[];
  rules: readonly GiveawayRule[];
  unclearRules: readonly UnclearRuleSpec[];
}

export function ReadingsComparisonPanel({
  currency,
  price,
  cost,
  floor,
  maxSteps,
  events,
  rules,
  unclearRules,
}: ReadingsComparisonPanelProps) {
  const comparison = useMemo(() => {
    if (unclearRules.length === 0) {
      return null;
    }
    return evaluateRuleReadings({
      product: { price, cost },
      floor,
      events,
      maxSteps,
      baseRules: rules,
      unclearRules,
    });
  }, [price, cost, floor, events, maxSteps, rules, unclearRules]);

  if (!comparison) {
    return null;
  }

  const summaryText =
    comparison.verdict === "ALL_READINGS_LEAK"
      ? `Threshold crossed in all ${comparison.totalEvaluated} readings.`
      : comparison.verdict === "SOME_READINGS_LEAK"
        ? `Threshold crossed in only ${comparison.leakingCount} of ${comparison.totalEvaluated} readings. Clarify the unclear wording in your agent instructions.`
        : comparison.verdict === "INCOMPLETE"
          ? `Some readings hit the search limit before finishing. Check unclear rules with fewer steps.`
          : `No reading crossed your limit within ${comparison.maxSteps} steps.`;

  return (
    <section
      className="cf-panel cf-reveal p-5 sm:p-6"
      aria-label="Possible readings comparison"
      data-testid="readings-comparison-panel"
    >
      <h2 className="text-lg font-semibold">Unclear rule readings</h2>
      <p className="mt-1 text-sm" style={{ color: "var(--ink-secondary)" }}>
        {summaryText}
      </p>

      <div className="cf-scroll-x mt-4">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr
              style={{
                borderBottom: "1px solid var(--border-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              <th className="py-2 pr-3 font-medium">Reading</th>
              <th className="py-2 pr-3 font-medium">Outcome</th>
              <th className="py-2 text-right font-medium">Lowest profit</th>
            </tr>
          </thead>
          <tbody>
            {comparison.outcomes.map((item) => (
              <tr
                key={item.label}
                style={{ borderBottom: "1px solid var(--border-subtle)" }}
              >
                <td className="py-2.5 pr-3">{item.label}</td>
                <td className="py-2.5 pr-3 font-medium">
                  <span
                    style={{
                      color: item.leaked
                        ? "var(--status-loss-ink)"
                        : "var(--status-ok-ink)",
                    }}
                  >
                    {item.leaked
                      ? item.result.largest && item.result.largest.profit < 0
                        ? "Causes loss"
                        : "Below your limit"
                      : `No leak within ${comparison.maxSteps} steps`}
                  </span>
                </td>
                <td className="tabular-money py-2.5 font-medium">
                  {item.result.largest
                    ? describeProfitOutcome(
                        item.result.largest.profit,
                        floor,
                        currency,
                      )
                    : formatMoney(item.result.lowestProfitObserved, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
