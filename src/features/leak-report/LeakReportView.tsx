"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  type Currency,
  MAX_DOMAIN_MONEY_MINOR,
  formatMinorPlain,
  formatMoney,
  parseMoney,
} from "@/engine/money";
import type {
  ClassifiedOrder,
  LeakReport,
  OrderStatus,
  ReviewReason,
} from "@/engine/types";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
} from "@/features/shared/MotionIcons";
import { ScrollReveal } from "@/features/shared/ScrollReveal";
import { useAnimatedSelection } from "@/features/shared/useDisclosureMotion";
import { formatCombinedLeakHeadline } from "./report-copy";

export interface LeakReportViewProps {
  report: LeakReport;
  onFloorChange: (floorMinor: number) => void;
  isUpdatingFloor?: boolean;
  onOpenSourcesInAgentTest?: (sources: readonly string[]) => void;
  isTopGroupPrimary?: boolean;
}

const ORDERS_PER_PAGE = 50;
const FLOOR_DEBOUNCE_MS = 150;

const STATUS_LABELS: Record<OrderStatus, string> = {
  COMBINED_LEAK: "Combined leak",
  SINGLE_LEAK: "Single leak",
  BASE_LOSS: "Already below limit",
  OK: "OK",
  NEEDS_REVIEW: "Needs review",
};

const REVIEW_REASON_LABELS: Record<ReviewReason, string> = {
  ITEM_RETURNED: "Item returned",
  GIVEAWAYS_EXCEED_PRICE: "Giveaways exceed price",
  INCOMPLETE_DATA: "Incomplete giveaway data",
};

function OrderDetailPanel({
  order,
  floor,
  currency,
  isClosing,
}: {
  order: ClassifiedOrder;
  floor: number;
  currency: Currency;
  isClosing: boolean;
}) {
  const causeSet = new Set(order.smallestCause ?? []);

  return (
    <div
      className={`cf-subtle border-l-2 ${
        isClosing ? "cf-origin-exit" : "cf-origin-top"
      } p-4 sm:p-5`}
      style={{ borderLeftColor: "var(--border-strong)" }}
      data-testid={`order-detail-${order.orderId}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold">
          Calculation for order <span className="font-code">{order.orderId}</span>
        </h4>
        <span className="text-xs" style={{ color: "var(--ink-secondary)" }}>
          Date: {order.orderedAt} — Customer ID: {order.customerId}
        </span>
      </div>

      {order.status === "NEEDS_REVIEW" && order.reviewReason && (
        <p className="mt-2 text-xs font-medium" style={{ color: "var(--status-warn-ink)" }}>
          Sent to review ({REVIEW_REASON_LABELS[order.reviewReason]}). Excluded from all loss totals.
        </p>
      )}

      {order.status === "COMBINED_LEAK" && order.smallestCause && (
        <p className="mt-2 text-xs" style={{ color: "var(--ink-secondary)" }}>
          One smallest combination causing the drop below {formatMoney(floor, currency)}:{" "}
          <span className="font-code font-medium" style={{ color: "var(--ink-primary)" }}>
            {order.smallestCause.join(", ")}
          </span>
        </p>
      )}

      <div className="cf-scroll-x mt-3">
        <table className="w-full border-collapse text-left text-xs sm:text-sm">
          <tbody>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <td className="py-1.5 pr-3">List price (before giveaways)</td>
              <td className="py-1.5 pr-3" style={{ color: "var(--ink-secondary)" }}>
                —
              </td>
              <td className="tabular-money py-1.5 font-medium">
                {formatMoney(order.price, currency)}
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <td className="py-1.5 pr-3">Product cost</td>
              <td className="py-1.5 pr-3" style={{ color: "var(--ink-secondary)" }}>
                —
              </td>
              <td className="tabular-money py-1.5">
                -{formatMoney(order.cost, currency)}
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-strong)" }}>
              <td className="py-1.5 pr-3 font-semibold">Base profit before giveaways</td>
              <td className="py-1.5 pr-3" style={{ color: "var(--ink-secondary)" }}>
                price minus cost
              </td>
              <td className="tabular-money py-1.5 font-semibold">
                {formatMoney(order.base, currency)}
              </td>
            </tr>
            {order.giveaways.length === 0 ? (
              <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                <td
                  colSpan={3}
                  className="py-2"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  No giveaways recorded on this order.
                </td>
              </tr>
            ) : (
              order.giveaways.map((g) => {
                const inCause = causeSet.has(g.giveawayId);
                return (
                  <tr
                    key={g.giveawayId}
                    style={{ borderBottom: "1px solid var(--border-subtle)" }}
                  >
                    <td className="py-1.5 pr-3">
                      <span className="font-code font-medium">{g.giveawayId}</span>{" "}
                      <span>{g.source}</span>{" "}
                      <span style={{ color: "var(--ink-secondary)" }}>({g.type})</span>
                      {inCause && (
                        <span
                          className="ml-2 rounded border px-1.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: "var(--status-loss-bg)",
                            borderColor: "var(--status-loss-border)",
                            color: "var(--status-loss-ink)",
                          }}
                        >
                          In smallest combination
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 pr-3 text-xs" style={{ color: "var(--ink-secondary)" }}>
                      {g.occurredAt}
                    </td>
                    <td className="tabular-money py-1.5">
                      -{formatMoney(g.amount, currency)}
                    </td>
                  </tr>
                );
              })
            )}
            <tr>
              <td className="pt-2 pr-3 font-semibold">Final profit</td>
              <td className="pt-2 pr-3 text-xs" style={{ color: "var(--ink-secondary)" }}>
                {order.profit < 0
                  ? "Loss"
                  : order.profit < floor
                    ? "Below your limit"
                    : "Meets your limit"}
              </td>
              <td
                className="tabular-money pt-2 font-semibold"
                style={{
                  color:
                    order.profit < floor
                      ? "var(--status-loss-ink)"
                      : "var(--status-ok-ink)",
                }}
              >
                {formatMoney(order.profit, currency)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function LeakReportView({
  report,
  onFloorChange,
  isUpdatingFloor = false,
  onOpenSourcesInAgentTest,
  isTopGroupPrimary = false,
}: LeakReportViewProps) {
  const currency: Currency = report.currency ?? "INR";
  const [floorText, setFloorText] = useState(() => formatMinorPlain(report.floor));
  const [floorError, setFloorError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "ALL">("ALL");
  const detailSelection = useAnimatedSelection(120);
  const [orderPage, setOrderPage] = useState(1);
  const floorDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (floorDebounceRef.current !== null) {
        window.clearTimeout(floorDebounceRef.current);
      }
    };
  }, []);

  const filteredOrders = useMemo(() => {
    if (statusFilter === "ALL") {
      return report.orders;
    }
    return report.orders.filter((o) => o.status === statusFilter);
  }, [report.orders, statusFilter]);

  const totalOrderPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / ORDERS_PER_PAGE),
  );
  const clampedPage = Math.min(orderPage, totalOrderPages);
  const pageOrders = filteredOrders.slice(
    (clampedPage - 1) * ORDERS_PER_PAGE,
    clampedPage * ORDERS_PER_PAGE,
  );

  const mainHeadline = formatCombinedLeakHeadline(report);
  const hasCombinedLeak = report.summary.COMBINED_LEAK.count > 0;

  const handleFloorInput = (raw: string) => {
    setFloorText(raw);
    if (floorDebounceRef.current !== null) {
      window.clearTimeout(floorDebounceRef.current);
      floorDebounceRef.current = null;
    }
    const parsed = parseMoney(raw, {
      allowNegative: true,
      maxMinor: MAX_DOMAIN_MONEY_MINOR,
    });
    if (parsed === null) {
      setFloorError("Enter a valid profit limit with up to 2 decimal places.");
      return;
    }
    setFloorError(null);
    floorDebounceRef.current = window.setTimeout(() => {
      floorDebounceRef.current = null;
      onFloorChange(parsed);
    }, FLOOR_DEBOUNCE_MS);
  };

  return (
    <section
      className="cf-peak-reveal space-y-8"
      aria-label="Past order leak report"
      data-testid="leak-report-view"
    >
      {/* Main number & floor control */}
      <div
        className="cf-status-card p-5 sm:p-6"
        data-tone={hasCombinedLeak ? "loss" : "ok"}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                Combined giveaway result ({currency})
              </p>
              <span
                className="cf-pop inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium"
                style={{
                  backgroundColor: hasCombinedLeak
                    ? "var(--status-loss-bg)"
                    : "var(--status-ok-bg)",
                  borderColor: hasCombinedLeak
                    ? "var(--status-loss-border)"
                    : "var(--status-ok-border)",
                  color: hasCombinedLeak
                    ? "var(--status-loss-ink)"
                    : "var(--status-ok-ink)",
                }}
              >
                {hasCombinedLeak ? <AlertIcon /> : <CheckIcon />}
                <span>
                  {hasCombinedLeak
                    ? `${report.summary.COMBINED_LEAK.count} combined`
                    : "No combined leaks"}
                </span>
              </span>
            </div>
            <h2
              className="cf-heading-2 mt-2"
              style={{
                color: hasCombinedLeak
                  ? "var(--status-loss-ink)"
                  : "var(--status-ok-ink)",
              }}
              data-testid="report-main-headline"
            >
              {mainHeadline}
            </h2>
            <p className="mt-2 max-w-[65ch] text-xs" style={{ color: "var(--ink-secondary)" }}>
              Needs-review orders are excluded from all loss totals. Profit excludes shipping, payment fees, tax and ads.
            </p>
          </div>

          <div className="sm:w-52">
            <label htmlFor="cf-report-floor" className="block text-xs font-medium">
              Lowest acceptable profit ({currency})
            </label>
            <input
              id="cf-report-floor"
              type="text"
              inputMode="decimal"
              className="cf-input mt-1 tabular-money"
              value={floorText}
              onChange={(e) => handleFloorInput(e.target.value)}
            />
            {isUpdatingFloor && !floorError && (
              <p
                role="status"
                aria-live="polite"
                className="mt-1 text-xs"
                style={{ color: "var(--ink-muted)" }}
              >
                Updating report...
              </p>
            )}
            {floorError && (
              <p className="mt-1 text-xs" style={{ color: "var(--status-loss-ink)" }}>
                {floorError}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Separate smaller numbers — never combine NEEDS_REVIEW into loss */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div
          className="cf-panel cf-stagger-item p-4"
          style={{ animationDelay: "0ms" }}
          data-testid="summary-single-leak"
        >
          <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
            Single-giveaway leaks
          </p>
          <p className="tabular-money mt-1 text-left text-lg font-semibold">
            {formatMoney(report.summary.SINGLE_LEAK.leakTotal, currency)}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: "var(--ink-secondary)" }}>
            {report.summary.SINGLE_LEAK.count} order
            {report.summary.SINGLE_LEAK.count === 1 ? "" : "s"}
          </p>
        </div>

        <div
          className="cf-panel cf-stagger-item p-4"
          style={{ animationDelay: "40ms" }}
          data-testid="summary-base-loss"
        >
          <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
            Already below limit (before giveaways)
          </p>
          <p className="tabular-money mt-1 text-left text-lg font-semibold">
            {formatMoney(report.summary.BASE_LOSS.leakTotal, currency)}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: "var(--ink-secondary)" }}>
            {report.summary.BASE_LOSS.count} order
            {report.summary.BASE_LOSS.count === 1 ? "" : "s"}
          </p>
        </div>

        <div
          className="cf-panel cf-stagger-item p-4"
          style={{ animationDelay: "80ms" }}
          data-testid="summary-ok"
        >
          <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
            OK orders
          </p>
          <p className="tabular-money mt-1 text-left text-lg font-semibold">
            {report.summary.OK.count.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: "var(--ink-secondary)" }}>
            Profit at or above {formatMoney(report.floor, currency)}
          </p>
        </div>

        <div
          className="cf-panel cf-stagger-item p-4"
          style={{ animationDelay: "120ms" }}
          data-testid="summary-needs-review"
        >
          <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
            Orders to review (not in loss totals)
          </p>
          <p className="tabular-money mt-1 text-left text-lg font-semibold">
            {report.summary.NEEDS_REVIEW.count.toLocaleString()}
          </p>
          <p className="mt-0.5 text-xs" style={{ color: "var(--ink-secondary)" }}>
            {Object.entries(report.summary.NEEDS_REVIEW.reasons)
              .map(
                ([reason, count]) =>
                  `${REVIEW_REASON_LABELS[reason as ReviewReason]}: ${count}`,
              )
              .join(", ") || "None"}
          </p>
        </div>
      </div>

      {/* Top source combinations */}
      <ScrollReveal delayMs={35}>
        <div className="cf-panel p-5 sm:p-6" data-testid="leak-groups-section">
          <h3 className="cf-heading-3">Top giveaway combinations</h3>
          <p className="mt-1 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
            Grouped by unique sources in one smallest combination for each combined-leak order.
          </p>

        {report.groups.length === 0 ? (
          <p className="mt-3 text-sm" style={{ color: "var(--ink-secondary)" }}>
            No combined-leak groups in the valid orders.
          </p>
        ) : (
          <div className="cf-scroll-x mt-4">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr
                  style={{
                    borderBottom: "1px solid var(--border-strong)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <th className="py-2 pr-3 font-medium">Sources in smallest combination</th>
                  <th className="py-2 pr-3 text-right font-medium">Orders</th>
                  <th className="py-2 pr-3 text-right font-medium">Combined amount</th>
                  {onOpenSourcesInAgentTest && (
                    <th className="py-2 text-right font-medium">Test rules</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {report.groups.map((group, groupIndex) => {
                  const key = group.sources.join("+");
                  const staggerMs = Math.min(groupIndex * 35, 210);
                  const isPrimaryButton = isTopGroupPrimary && groupIndex === 0;
                  return (
                    <tr
                      key={key}
                      className="cf-stagger-item"
                      style={{
                        borderBottom: "1px solid var(--border-subtle)",
                        animationDelay: `${staggerMs}ms`,
                      }}
                    >
                      <td className="py-2.5 pr-3 font-code text-xs sm:text-sm font-medium">
                        {group.sources.join(" + ")}
                      </td>
                      <td className="tabular-money py-2.5 pr-3">{group.count}</td>
                      <td
                        className="tabular-money py-2.5 pr-3 font-semibold"
                        style={{ color: "var(--status-loss-ink)" }}
                      >
                        {formatMoney(group.leakTotal, currency)}
                      </td>
                      {onOpenSourcesInAgentTest && (
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            className={`cf-btn ${isPrimaryButton ? "cf-btn-primary" : "cf-btn-secondary"} px-3 text-xs`}
                            onClick={() => onOpenSourcesInAgentTest(group.sources)}
                          >
                            <span>Test in rule form</span>
                            <ArrowRightIcon />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </ScrollReveal>

      {/* Order list with expandable inline order detail */}
      <ScrollReveal delayMs={70}>
        <div className="cf-panel p-5 sm:p-6" data-testid="orders-table-section">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="cf-heading-3">
                Orders ({filteredOrders.length.toLocaleString()})
              </h3>
              <p className="mt-0.5 text-sm" style={{ color: "var(--ink-secondary)" }}>
                Select any order row to inspect its step-by-step calculation.
              </p>
            </div>
          <label className="inline-flex items-center gap-2 text-sm">
            <span>Filter</span>
            <select
              aria-label="Filter orders by status"
              className="cf-select w-48"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as OrderStatus | "ALL");
                setOrderPage(1);
                detailSelection.closeImmediate();
              }}
            >
              <option value="ALL">All statuses ({report.orders.length})</option>
              <option value="COMBINED_LEAK">
                Combined leak ({report.summary.COMBINED_LEAK.count})
              </option>
              <option value="SINGLE_LEAK">
                Single leak ({report.summary.SINGLE_LEAK.count})
              </option>
              <option value="BASE_LOSS">
                Already below limit ({report.summary.BASE_LOSS.count})
              </option>
              <option value="OK">OK ({report.summary.OK.count})</option>
              <option value="NEEDS_REVIEW">
                Needs review ({report.summary.NEEDS_REVIEW.count})
              </option>
            </select>
          </label>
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
                <th className="py-2 pr-3 font-medium">Order</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 text-right font-medium">Base profit</th>
                <th className="py-2 pr-3 text-right font-medium">Giveaways</th>
                <th className="py-2 pr-3 text-right font-medium">Final profit</th>
                <th className="py-2 text-right font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {pageOrders.map((order) => {
                const isOpen = detailSelection.activeId === order.orderId;
                const isRendered = detailSelection.renderedId === order.orderId;
                return (
                  <Fragment key={order.orderId}>
                    <tr
                      className="cf-row-interactive"
                      style={{ borderBottom: "1px solid var(--border-subtle)" }}
                    >
                      <td className="py-2.5 pr-3 font-code font-medium">
                        {order.orderId}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className="inline-block rounded border px-2 py-0.5 text-xs font-medium"
                          style={
                            order.status === "OK"
                              ? {
                                  backgroundColor: "var(--status-ok-bg)",
                                  borderColor: "var(--status-ok-border)",
                                  color: "var(--status-ok-ink)",
                                }
                              : order.status === "NEEDS_REVIEW"
                                ? {
                                    backgroundColor: "var(--status-warn-bg)",
                                    borderColor: "var(--status-warn-border)",
                                    color: "var(--status-warn-ink)",
                                  }
                                : {
                                    backgroundColor: "var(--status-loss-bg)",
                                    borderColor: "var(--status-loss-border)",
                                    color: "var(--status-loss-ink)",
                                  }
                          }
                        >
                          {STATUS_LABELS[order.status]}
                          {order.reviewReason
                            ? `: ${REVIEW_REASON_LABELS[order.reviewReason]}`
                            : ""}
                        </span>
                      </td>
                      <td className="tabular-money py-2.5 pr-3">
                        {formatMoney(order.base, currency)}
                      </td>
                      <td className="tabular-money py-2.5 pr-3">
                        -{formatMoney(order.giveawayTotal, currency)}
                      </td>
                      <td
                        className="tabular-money py-2.5 pr-3 font-semibold"
                        style={{
                          color:
                            order.profit < report.floor &&
                            order.status !== "NEEDS_REVIEW"
                              ? "var(--status-loss-ink)"
                              : "var(--ink-primary)",
                        }}
                      >
                        {formatMoney(order.profit, currency)}
                      </td>
                      <td className="py-1.5 text-right">
                        <button
                          type="button"
                          className="cf-btn cf-btn-ghost px-3 text-xs"
                          aria-expanded={isOpen}
                          onClick={() => detailSelection.toggle(order.orderId)}
                        >
                          <span>{isOpen ? "Hide steps" : "View steps"}</span>
                          <ChevronDownIcon open={isOpen} />
                        </button>
                      </td>
                    </tr>
                    {isRendered && (
                      <tr>
                        <td colSpan={6} className="py-3">
                          <OrderDetailPanel
                            order={order}
                            floor={report.floor}
                            currency={currency}
                            isClosing={detailSelection.isClosing}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {totalOrderPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span>
              Page {clampedPage} of {totalOrderPages} ({ORDERS_PER_PAGE} rows per page)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                className="cf-btn cf-btn-secondary px-3 text-xs"
                disabled={clampedPage <= 1}
                onClick={() => {
                  detailSelection.closeImmediate();
                  setOrderPage((p) => Math.max(1, p - 1));
                }}
              >
                Previous
              </button>
              <button
                type="button"
                className="cf-btn cf-btn-secondary px-3 text-xs"
                disabled={clampedPage >= totalOrderPages}
                onClick={() => {
                  detailSelection.closeImmediate();
                  setOrderPage((p) => Math.min(totalOrderPages, p + 1));
                }}
              >
                Next
              </button>
            </div>
          </div>
        )}
        </div>
      </ScrollReveal>
    </section>
  );
}
