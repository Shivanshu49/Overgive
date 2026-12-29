"use client";

import { useEffect, useMemo, useState } from "react";
import { type Currency, formatMoney } from "@/engine/money";
import type { GiveawayRule } from "@/engine/rules";
import type { SearchResult } from "@/engine/search";
import {
  type ExampleOutcome,
  MAX_CUSTOM_EXAMPLES,
  type NormalExampleSequence,
  computeSharedLimitPlan,
  simulateSequenceWithBudget,
} from "@/engine/shared-limit";
import { AlertIcon, CheckIcon } from "@/features/shared/MotionIcons";
import { runSearchInWorker } from "@/workers/search-client";
import { describeSearchHeadline } from "./search-copy";

export interface SharedLimitPanelProps {
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  maxSteps: number;
  events: readonly string[];
  rules: readonly GiveawayRule[];
}

function ExampleList({
  title,
  examples,
  currency,
  onDelete,
}: {
  title: string;
  examples: readonly ExampleOutcome[];
  currency: Currency;
  onDelete?: (index: number) => void;
}) {
  if (examples.length === 0) {
    return null;
  }

  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">{title}</h4>
      <div className="cf-scroll-x mt-2">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr
              style={{
                borderBottom: "1px solid var(--border-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              <th className="py-2 pr-3 font-medium">Example</th>
              <th className="py-2 pr-3 font-medium">Effect of shared budget</th>
              <th className="py-2 pr-3 text-right font-medium">Final profit</th>
              {onDelete && <th className="py-2 text-right font-medium">Remove</th>}
            </tr>
          </thead>
          <tbody>
            {examples.map((ex, idx) => {
              const reducedSteps = ex.steps.filter((s) => s.reducedBy > 0);
              return (
                <tr
                  key={`${ex.name}-${idx}`}
                  style={{ borderBottom: "1px solid var(--border-subtle)" }}
                >
                  <td className="py-2.5 pr-3 font-medium">{ex.name}</td>
                  <td className="py-2.5 pr-3">
                    {reducedSteps.length === 0 ? (
                      <span style={{ color: "var(--status-ok-ink)" }}>
                        No giveaway reduced
                      </span>
                    ) : (
                      <ul className="space-y-1">
                        {reducedSteps.map((step, sIdx) => (
                          <li
                            key={`${step.ruleId}-${sIdx}`}
                            style={{ color: "var(--status-warn-ink)" }}
                          >
                            <span className="font-code font-medium">{step.ruleId}</span>{" "}
                            reduced from {formatMoney(step.nominalAmount, currency)} to{" "}
                            {formatMoney(step.actualAmount, currency)} (-
                            {formatMoney(step.reducedBy, currency)})
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="tabular-money py-2.5 pr-3 font-medium">
                    {formatMoney(ex.finalProfit, currency)}
                  </td>
                  {onDelete && (
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        className="cf-btn cf-btn-ghost px-3 text-sm"
                        onClick={() => onDelete(idx)}
                      >
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SharedLimitPanel({
  currency,
  price,
  cost,
  floor,
  maxSteps,
  events,
  rules,
}: SharedLimitPanelProps) {
  const [customExamples, setCustomExamples] = useState<NormalExampleSequence[]>([]);
  const [newExampleName, setNewExampleName] = useState("");
  const [newExampleRules, setNewExampleRules] = useState<string[]>([]);

  // Lightweight O(n) budget & reserve calculation — decoupled from BFS and customExamples
  const plan = useMemo(
    () =>
      computeSharedLimitPlan({
        product: { price, cost },
        floor,
        events,
        rules,
      }),
    [price, cost, floor, events, rules],
  );

  // Run the budgeted BFS search off the main UI thread in the search Web Worker
  const searchKey = useMemo(
    () =>
      JSON.stringify({
        price,
        cost,
        floor,
        maxSteps,
        events,
        rules,
        budget: plan.budget,
      }),
    [price, cost, floor, maxSteps, events, rules, plan.budget],
  );

  const [workerSearchState, setWorkerSearchState] = useState<{
    key: string;
    result: SearchResult;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const handle = runSearchInWorker(
      {
        product: { price, cost },
        floor,
        events,
        maxSteps,
        rules,
      },
      { limitedBudget: plan.budget },
    );

    handle.promise
      .then((outcome) => {
        if (!active || outcome.kind !== "done") {
          return;
        }
        setWorkerSearchState({ key: searchKey, result: outcome.result });
      })
      .catch(() => {
        // Worker error leaves loading state gracefully without crashing the page
      });

    return () => {
      active = false;
      handle.cancel();
    };
  }, [price, cost, floor, maxSteps, events, rules, plan.budget, searchKey]);

  const searchWithBudget =
    workerSearchState?.key === searchKey ? workerSearchState.result : null;

  const normalExamples = useMemo(
    () =>
      plan.eligibleRules.map((rule) =>
        simulateSequenceWithBudget(
          { product: { price, cost }, floor, rules },
          [rule.id],
          plan.budget,
          `${rule.id} alone`,
        ),
      ),
    [plan.eligibleRules, plan.budget, price, cost, floor, rules],
  );

  // Decoupled from BFS: adding/removing custom sequences never re-runs searchLossPaths
  const evaluatedCustomExamples = useMemo(
    () =>
      customExamples.slice(0, MAX_CUSTOM_EXAMPLES).map((ex) =>
        simulateSequenceWithBudget(
          { product: { price, cost }, floor, rules },
          ex.ruleIds,
          plan.budget,
          ex.name.trim() || ex.ruleIds.join(" -> "),
        ),
      ),
    [customExamples, price, cost, floor, rules, plan.budget],
  );

  const reSearchHeadline = searchWithBudget
    ? describeSearchHeadline(searchWithBudget, currency)
    : null;

  const handleAddRuleToSequence = (ruleId: string) => {
    if (!ruleId || newExampleRules.length >= 6) {
      return;
    }
    setNewExampleRules([...newExampleRules, ruleId]);
  };

  const handleSaveCustomExample = () => {
    if (
      newExampleRules.length === 0 ||
      customExamples.length >= MAX_CUSTOM_EXAMPLES
    ) {
      return;
    }
    const name = newExampleName.trim() || newExampleRules.join(" -> ");
    setCustomExamples([...customExamples, { name, ruleIds: newExampleRules }]);
    setNewExampleName("");
    setNewExampleRules([]);
  };

  return (
    <section
      className="cf-panel p-5 sm:p-6"
      aria-label="Suggested shared limit"
      data-testid="shared-limit-panel"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Suggested shared limit</h2>
        <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
          Overgive suggests this budget and does not enforce it in a real shop.
        </p>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          className="cf-subtle cf-stagger-item p-4"
          style={{ animationDelay: "0ms" }}
        >
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            Reserve for must-be-paid rules
          </p>
          <p
            className="tabular-money mt-1 text-left text-xl font-semibold"
            data-testid="shared-limit-reserve"
          >
            {formatMoney(plan.reserve, currency)}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
            Full sum of must-be-paid rules (ignores blocks)
          </p>
        </div>

        <div
          className="cf-subtle cf-stagger-item p-4"
          style={{ animationDelay: "40ms" }}
        >
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            Shared budget (discounts and credits)
          </p>
          <p
            className="tabular-money mt-1 text-left text-xl font-semibold"
            data-testid="shared-limit-budget"
          >
            {formatMoney(plan.budget, currency)}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
            One shared total per order for limited rules
          </p>
        </div>

        <div
          className="cf-subtle cf-stagger-item p-4"
          style={{ animationDelay: "80ms" }}
        >
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            Lowest profit with budget
          </p>
          <p
            className="tabular-money mt-1 text-left text-xl font-semibold"
            data-testid="shared-limit-lowest-profit"
          >
            {searchWithBudget
              ? formatMoney(searchWithBudget.lowestProfitObserved, currency)
              : "Checking..."}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
            Checked up to {maxSteps} steps
          </p>
        </div>
      </div>

      {!plan.canPreventAllLeaks ? (
        <div
          role="alert"
          className="cf-elevated mt-4 rounded-md border p-4 text-sm"
          style={{
            backgroundColor: "var(--status-loss-bg)",
            borderColor: "var(--status-loss-border)",
            color: "var(--status-loss-ink)",
          }}
        >
          <p className="inline-flex items-center gap-1.5 font-semibold">
            <AlertIcon className="cf-pop" />
            <span>Must-be-paid rules exceed your margin</span>
          </p>
          <p className="mt-1">
            A limit on discounts and credits cannot prevent every leak on this
            product because must-be-paid rules alone exceed the margin above your
            floor. Do not treat this budget as a fix.
          </p>
        </div>
      ) : !reSearchHeadline ? (
        <div
          role="status"
          aria-live="polite"
          className="cf-subtle mt-4 space-y-2 p-4 text-sm"
        >
          <p className="font-medium">
            Checking rule combinations with shared budget in background worker...
          </p>
          <div className="cf-skeleton-bar h-3.5 w-2/3" aria-hidden="true" />
        </div>
      ) : (
        <div
          className="cf-elevated mt-4 rounded-md border p-4 text-sm"
          style={{
            backgroundColor:
              reSearchHeadline.tone === "ok"
                ? "var(--status-ok-bg)"
                : "var(--status-warn-bg)",
            borderColor:
              reSearchHeadline.tone === "ok"
                ? "var(--status-ok-border)"
                : "var(--status-warn-border)",
            color:
              reSearchHeadline.tone === "ok"
                ? "var(--status-ok-ink)"
                : "var(--status-warn-ink)",
          }}
        >
          <p className="inline-flex items-center gap-1.5 font-medium">
            {reSearchHeadline.tone === "ok" ? (
              <CheckIcon className="cf-pop" />
            ) : (
              <AlertIcon className="cf-pop" />
            )}
            <span>Search with shared budget: {reSearchHeadline.title}</span>
          </p>
          <p className="mt-1" style={{ color: "var(--ink-primary)" }}>
            {reSearchHeadline.detail}
          </p>
        </div>
      )}

      <ExampleList
        title="Normal examples (each rule used once alone)"
        examples={normalExamples}
        currency={currency}
      />

      <ExampleList
        title={`Custom normal examples (${customExamples.length} of ${MAX_CUSTOM_EXAMPLES})`}
        examples={evaluatedCustomExamples}
        currency={currency}
        onDelete={(index) =>
          setCustomExamples(customExamples.filter((_, i) => i !== index))
        }
      />

      {rules.length > 0 && customExamples.length < MAX_CUSTOM_EXAMPLES && (
        <div className="cf-subtle mt-5 p-4">
          <h4 className="text-sm font-semibold">
            Add a custom normal sequence (up to {MAX_CUSTOM_EXAMPLES})
          </h4>
          <p className="mt-0.5 text-xs" style={{ color: "var(--ink-secondary)" }}>
            Check whether the shared budget reduces a common multi-step sequence.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {rules.map((r) => (
              <button
                key={r.id}
                type="button"
                className="cf-btn cf-btn-secondary px-3 text-xs font-code"
                onClick={() => handleAddRuleToSequence(r.id)}
              >
                + {r.id}
              </button>
            ))}
          </div>

          {newExampleRules.length > 0 && (
            <div className="cf-origin-top-left mt-3 space-y-3">
              <p className="text-sm">
                Sequence:{" "}
                <span className="font-code font-medium">
                  {newExampleRules.join(" -> ")}
                </span>
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label htmlFor="custom-example-name" className="sr-only">
                  Sequence name
                </label>
                <input
                  id="custom-example-name"
                  type="text"
                  placeholder="Optional label, for example Promo + support"
                  className="cf-input sm:max-w-xs"
                  value={newExampleName}
                  onChange={(e) => setNewExampleName(e.target.value)}
                />
                <button
                  type="button"
                  className="cf-btn cf-btn-secondary"
                  onClick={handleSaveCustomExample}
                >
                  Check sequence
                </button>
                <button
                  type="button"
                  className="cf-btn cf-btn-ghost"
                  onClick={() => setNewExampleRules([])}
                >
                  Clear
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
