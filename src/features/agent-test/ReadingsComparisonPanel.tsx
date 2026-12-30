"use client";

import { useEffect, useMemo, useState } from "react";
import { type Currency, formatMoney } from "@/engine/money";
import type {
  ReadingsComparisonResult,
  UnclearRuleSpec,
} from "@/engine/readings";
import type { EventPhase, GiveawayRule } from "@/engine/rules";
import { runReadingsInWorker } from "@/workers/search-client";
import { describeProfitOutcome } from "./search-copy";

export interface ReadingsComparisonPanelProps {
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  maxSteps: number;
  events: readonly string[];
  eventPhases?: Readonly<Record<string, EventPhase>>;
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
  eventPhases,
  rules,
  unclearRules,
}: ReadingsComparisonPanelProps) {
  const hasUnclear = unclearRules.length > 0;

  const readingsKey = useMemo(
    () =>
      hasUnclear
        ? JSON.stringify({
            price,
            cost,
            floor,
            maxSteps,
            events,
            eventPhases,
            rules,
            unclearRules,
          })
        : "",
    [
      hasUnclear,
      price,
      cost,
      floor,
      maxSteps,
      events,
      eventPhases,
      rules,
      unclearRules,
    ],
  );

  const [workerState, setWorkerState] = useState<{
    key: string;
    comparison: ReadingsComparisonResult;
  } | null>(null);

  useEffect(() => {
    if (!hasUnclear) {
      return;
    }
    let active = true;
    const handle = runReadingsInWorker({
      product: { price, cost },
      floor,
      events,
      ...(eventPhases ? { eventPhases } : {}),
      maxSteps,
      baseRules: rules,
      unclearRules,
    });

    handle.promise
      .then((outcome) => {
        if (!active || outcome.kind !== "done") {
          return;
        }
        setWorkerState({ key: readingsKey, comparison: outcome.comparison });
      })
      .catch(() => {
        // Worker error leaves loading state gracefully without crashing the page
      });

    return () => {
      active = false;
      handle.cancel();
    };
  }, [
    hasUnclear,
    price,
    cost,
    floor,
    maxSteps,
    events,
    eventPhases,
    rules,
    unclearRules,
    readingsKey,
  ]);

  if (!hasUnclear) {
    return null;
  }

  const comparison =
    workerState?.key === readingsKey ? workerState.comparison : null;

  if (!comparison) {
    return (
      <section
        className="cf-panel cf-reveal p-5 sm:p-6"
        aria-label="Possible readings comparison"
        data-testid="readings-comparison-panel"
        role="status"
        aria-live="polite"
      >
        <h2 className="cf-heading-2">Unclear rule readings</h2>
        <p className="mt-1 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
          Evaluating possible rule readings in background worker...
        </p>
        <div className="mt-4 space-y-2" aria-hidden="true">
          <div className="cf-skeleton-bar h-4 w-3/4" />
          <div className="cf-skeleton-bar h-4 w-1/2" />
        </div>
      </section>
    );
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
      <h2 className="cf-heading-2">Unclear rule readings</h2>
      <p className="mt-1 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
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
