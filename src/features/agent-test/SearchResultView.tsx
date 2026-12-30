"use client";

import { type Currency, formatMoney } from "@/engine/money";
import type { SearchMatch, SearchResult } from "@/engine/search";
import type { GiveawayType } from "@/engine/types";
import { AlertIcon, CheckIcon } from "@/features/shared/MotionIcons";
import { describeProfitOutcome, describeSearchHeadline } from "./search-copy";

export interface SearchResultViewProps {
  result: SearchResult;
  currency: Currency;
  price: number;
  cost: number;
  heading?: string;
  isSampleFirstView?: boolean;
}

const TYPE_LABELS: Record<GiveawayType, string> = {
  discount: "Discount",
  refund: "Refund",
  credit_used: "Used credit",
};

function PathTable({
  title,
  subtitle,
  match,
  base,
  floor,
  price,
  cost,
  currency,
}: {
  title: string;
  subtitle: string;
  match: SearchMatch;
  base: number;
  floor: number;
  price: number;
  cost: number;
  currency: Currency;
}) {
  return (
    <div className="cf-panel p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="mt-0.5 text-sm" style={{ color: "var(--ink-secondary)" }}>
            {subtitle}
          </p>
        </div>
        <p className="text-sm font-medium">
          Final:{" "}
          <span
            className="tabular-money font-semibold"
            style={{
              color:
                match.profit < floor
                  ? "var(--status-loss-ink)"
                  : "var(--status-ok-ink)",
            }}
          >
            {describeProfitOutcome(match.profit, floor, currency)}
          </span>
        </p>
      </div>

      <div className="cf-scroll-x mt-4">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr
              style={{
                borderBottom: "1px solid var(--border-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              <th className="py-2 pr-3 font-medium">Step</th>
              <th className="py-2 pr-3 font-medium">Rule</th>
              <th className="py-2 pr-3 font-medium">Type</th>
              <th className="py-2 pr-3 font-medium">Event</th>
              <th className="py-2 pr-3 text-right font-medium">Giveaway</th>
              <th className="py-2 text-right font-medium">Profit after step</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <td className="tabular-money py-2.5 pr-3 text-left">0</td>
              <td className="py-2.5 pr-3 font-medium">Starting order</td>
              <td className="py-2.5 pr-3" style={{ color: "var(--ink-secondary)" }}>
                Price {formatMoney(price, currency)} minus cost {formatMoney(cost, currency)}
              </td>
              <td className="py-2.5 pr-3" style={{ color: "var(--ink-secondary)" }}>
                —
              </td>
              <td className="tabular-money py-2.5 pr-3">{formatMoney(0, currency)}</td>
              <td className="tabular-money py-2.5 font-medium">
                {formatMoney(base, currency)}
              </td>
            </tr>
            {match.steps.map((step, index) => {
              const belowFloor = step.profitAfter < floor;
              const isLoss = step.profitAfter < 0;
              // Cap stagger at 240ms + 160ms duration = 400ms total (< 500ms limit).
              const staggerMs = Math.min(index * 35, 240);
              return (
                <tr
                  key={`${step.stepNumber}-${step.ruleId}`}
                  className="cf-stagger-item"
                  style={{
                    borderBottom: "1px solid var(--border-subtle)",
                    animationDelay: `${staggerMs}ms`,
                  }}
                >
                  <td className="tabular-money py-2.5 pr-3 text-left">
                    {step.stepNumber}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="font-code font-medium">{step.ruleId}</span>
                    {step.source !== step.ruleId && (
                      <span
                        className="ml-2 text-xs"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {step.source}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3">{TYPE_LABELS[step.type]}</td>
                  <td className="py-2.5 pr-3 font-code text-xs">{step.event}</td>
                  <td className="tabular-money py-2.5 pr-3">
                    -{formatMoney(step.amount, currency)}
                    {step.reducedByBudget && (
                      <span
                        className="ml-1.5 text-xs"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        (was {formatMoney(step.nominalAmount, currency)})
                      </span>
                    )}
                  </td>
                  <td
                    className="tabular-money py-2.5 font-semibold"
                    style={{
                      color: belowFloor
                        ? "var(--status-loss-ink)"
                        : "var(--ink-primary)",
                    }}
                  >
                    {formatMoney(step.profitAfter, currency)}
                    {belowFloor && (
                      <span className="ml-2 text-xs font-medium">
                        {isLoss ? "loss" : "below your limit"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SearchResultView({
  result,
  currency,
  price,
  cost,
  heading = "Search result",
  isSampleFirstView = false,
}: SearchResultViewProps) {
  const headline = describeSearchHeadline(result, currency);
  const worstProfit = result.largest?.profit ?? result.base;
  const displayTitle =
    isSampleFirstView && result.status === "LEAK_FOUND" && worstProfit < 0
      ? `Each agent followed its rule. Together they lost ${formatMoney(Math.abs(worstProfit), currency)}.`
      : headline.title;

  const toneStyles =
    headline.tone === "loss"
      ? {
          bg: "var(--status-loss-bg)",
          border: "var(--status-loss-border)",
          ink: "var(--status-loss-ink)",
          badge: "Threshold crossed",
        }
      : headline.tone === "warn"
        ? {
            bg: "var(--status-warn-bg)",
            border: "var(--status-warn-border)",
            ink: "var(--status-warn-ink)",
            badge: "Incomplete check",
          }
        : {
            bg: "var(--status-ok-bg)",
            border: "var(--status-ok-border)",
            ink: "var(--status-ok-ink)",
            badge: `Checked to ${result.maxSteps} steps`,
          };

  const shortestAndLargestSame =
    result.shortest !== null &&
    result.largest !== null &&
    result.shortest.path.length === result.largest.path.length &&
    result.shortest.path.every((id, i) => id === result.largest?.path[i]);

  return (
    <section
      className="cf-peak-reveal space-y-5"
      aria-label={heading}
      data-testid="search-result-view"
    >
      <div
        className="cf-status-card p-5 sm:p-6"
        data-tone={headline.tone}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isSampleFirstView ? (
            <h1
              className="cf-heading-1"
              style={{ color: toneStyles.ink }}
              data-testid="sample-result-headline"
            >
              {displayTitle}
            </h1>
          ) : (
            <h2 className="cf-heading-2" style={{ color: toneStyles.ink }}>
              {displayTitle}
            </h2>
          )}
          <span
            className="cf-pop inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium"
            style={{
              borderColor: toneStyles.border,
              color: toneStyles.ink,
              backgroundColor: toneStyles.bg,
            }}
          >
            {headline.tone === "ok" ? <CheckIcon /> : <AlertIcon />}
            <span>{toneStyles.badge}</span>
          </span>
        </div>
        <p className="mt-2 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
          {headline.detail}
        </p>
      </div>

      {result.shortest && result.largest && (
        <div className="space-y-5">
          {shortestAndLargestSame ? (
            <PathTable
              title="Shortest and largest path"
              subtitle="This sequence is both the fewest steps to cross your limit and the lowest final profit found."
              match={result.shortest}
              base={result.base}
              floor={result.floor}
              price={price}
              cost={cost}
              currency={currency}
            />
          ) : (
            <>
              <PathTable
                title="Shortest path"
                subtitle={`Fewest steps (${result.shortest.steps.length}) that drop profit below ${formatMoney(result.floor, currency)}.`}
                match={result.shortest}
                base={result.base}
                floor={result.floor}
                price={price}
                cost={cost}
                currency={currency}
              />
              <PathTable
                title="Largest path"
                subtitle={`Lowest profit found within ${result.maxSteps} steps (${result.largest.steps.length} steps).`}
                match={result.largest}
                base={result.base}
                floor={result.floor}
                price={price}
                cost={cost}
                currency={currency}
              />
            </>
          )}
        </div>
      )}
    </section>
  );
}
