"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatMoney } from "@/engine/money";
import { buildReport } from "@/engine/report";
import type { LeakReport } from "@/engine/types";
import { buildAgentTestSourcesHref } from "@/features/agent-test/source-prefill";
import { CheckIcon } from "@/features/shared/MotionIcons";
import {
  StickyContextBar,
  type StickyContextItem,
} from "@/features/shared/StickyContextBar";
import {
  type ImportProgress,
  type ImportSummary,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  decodeUtf8CsvBuffer,
} from "@/import/csv-import";
import {
  type ImportWorkerHandle,
  type RecomputeWorkerHandle,
  runImportInWorker,
  runReportRecomputeInWorker,
} from "@/workers/import-client";
import { SAMPLE_GIVEAWAYS_CSV, SAMPLE_ORDERS_CSV } from "./sample-csv";
import {
  GIVEAWAYS_TEMPLATE_CSV,
  ORDERS_TEMPLATE_CSV,
  triggerCsvDownload,
} from "./templates";

const PROBLEMS_PER_PAGE = 50;
const WORKER_RECOMPUTE_ROW_THRESHOLD = 2_000;

const LeakReportView = dynamic(
  () => import("./LeakReportView").then((m) => m.LeakReportView),
  {
    loading: () => (
      <div className="cf-panel space-y-3 p-5 sm:p-6" role="status" aria-live="polite">
        <p className="text-sm font-medium" style={{ color: "var(--ink-secondary)" }}>
          Loading leak report...
        </p>
        <div className="cf-skeleton-bar h-5 w-2/3" aria-hidden="true" />
        <div className="cf-skeleton-bar h-4 w-1/2" aria-hidden="true" />
      </div>
    ),
  },
);

export function LeakReportWorkspace() {
  const router = useRouter();
  const [ordersFileName, setOrdersFileName] = useState<string | null>(null);
  const [giveawaysFileName, setGiveawaysFileName] = useState<string | null>(null);
  const [ordersCsv, setOrdersCsv] = useState<string | null>(null);
  const [giveawaysCsv, setGiveawaysCsv] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [workerReport, setWorkerReport] = useState<{
    floor: number;
    report: LeakReport;
  } | null>(null);
  const [floor, setFloor] = useState<number>(0);
  const [confirmedPartial, setConfirmedPartial] = useState(false);
  const [hasUncheckedUpload, setHasUncheckedUpload] = useState(false);
  const [problemPage, setProblemPage] = useState(1);
  const [dragTarget, setDragTarget] = useState<"orders" | "giveaways" | null>(null);
  const [downloadedTemplate, setDownloadedTemplate] = useState<
    "orders" | "giveaways" | null
  >(null);
  const downloadTimerRef = useRef<number | null>(null);
  const recomputeWorkerRef = useRef<RecomputeWorkerHandle | null>(null);

  const isLargeDataset = Boolean(
    summary &&
      !summary.stopped &&
      summary.orders.length > WORKER_RECOMPUTE_ROW_THRESHOLD,
  );
  const needsWorkerRecompute = Boolean(
    isLargeDataset && workerReport && workerReport.floor !== floor,
  );

  // Offload floor recomputation to the import worker for large CSVs (>2,000 rows).
  useEffect(() => {
    if (!summary || summary.stopped || !needsWorkerRecompute) {
      return;
    }
    recomputeWorkerRef.current?.cancel();
    let active = true;
    const handle = runReportRecomputeInWorker({
      orders: summary.orders,
      giveaways: summary.giveaways,
      floor,
    });
    recomputeWorkerRef.current = handle;

    handle.promise
      .then((outcome) => {
        if (!active || recomputeWorkerRef.current !== handle) {
          return;
        }
        recomputeWorkerRef.current = null;
        if (outcome.kind === "done") {
          setWorkerReport({ floor, report: outcome.report });
        }
      })
      .catch(() => {
        if (recomputeWorkerRef.current === handle) {
          recomputeWorkerRef.current = null;
        }
      });

    return () => {
      active = false;
      handle.cancel();
    };
  }, [summary, floor, needsWorkerRecompute]);

  // Reuse worker-computed report whenever floor matches; keep small sets instant after debounce.
  const report = useMemo(() => {
    if (!summary || summary.stopped || summary.orders.length === 0) {
      return null;
    }
    if (workerReport && workerReport.floor === floor) {
      return workerReport.report;
    }
    if (summary.orders.length > WORKER_RECOMPUTE_ROW_THRESHOLD) {
      return workerReport?.report ?? null;
    }
    return buildReport(summary.orders, summary.giveaways, floor);
  }, [summary, workerReport, floor]);

  const workerRef = useRef<ImportWorkerHandle | null>(null);

  useEffect(() => {
    return () => {
      workerRef.current?.cancel();
      recomputeWorkerRef.current?.cancel();
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  const handleTemplateDownload = (kind: "orders" | "giveaways") => {
    if (kind === "orders") {
      triggerCsvDownload("orders-template.csv", ORDERS_TEMPLATE_CSV);
    } else {
      triggerCsvDownload("giveaways-template.csv", GIVEAWAYS_TEMPLATE_CSV);
    }
    setDownloadedTemplate(kind);
    if (downloadTimerRef.current !== null) {
      window.clearTimeout(downloadTimerRef.current);
    }
    downloadTimerRef.current = window.setTimeout(() => {
      downloadTimerRef.current = null;
      setDownloadedTemplate(null);
    }, 1800);
  };

  const runImport = useCallback((oCsv: string, gCsv: string, floorMinor: number) => {
    workerRef.current?.cancel();
    setIsLoading(true);
    setFileError(null);
    setProgress(null);
    setConfirmedPartial(false);
    setHasUncheckedUpload(false);
    setProblemPage(1);

    const handle = runImportInWorker(
      { ordersCsv: oCsv, giveawaysCsv: gCsv, floor: floorMinor },
      (p) => setProgress(p),
    );
    workerRef.current = handle;

    handle.promise
      .then((outcome) => {
        if (workerRef.current !== handle) {
          return;
        }
        workerRef.current = null;
        setIsLoading(false);
        setProgress(null);
        if (outcome.kind === "done") {
          setSummary(outcome.summary);
          setWorkerReport(
            outcome.report
              ? { floor: floorMinor, report: outcome.report }
              : null,
          );
          setFloor(floorMinor);
          if (outcome.summary.problems.length === 0) {
            setConfirmedPartial(true);
          }
        }
      })
      .catch((err: unknown) => {
        if (workerRef.current !== handle) {
          return;
        }
        workerRef.current = null;
        setIsLoading(false);
        setProgress(null);
        setFileError(
          err instanceof Error
            ? err.message
            : "Could not read the files. Check that both are valid UTF-8 CSV files.",
        );
      });
  }, []);

  const handleFilePick = async (
    kind: "orders" | "giveaways",
    file: File | undefined,
  ) => {
    if (!file) {
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setFileError(
        `${file.name} is ${(file.size / (1024 * 1024)).toFixed(2)} MB, which exceeds the 5 MB per-file limit. Split the file and try again.`,
      );
      return;
    }
    setFileError(null);
    const decoded = decodeUtf8CsvBuffer(await file.arrayBuffer());
    if (!decoded.ok) {
      setFileError(`${file.name}: ${decoded.error}`);
      return;
    }
    if (kind === "orders") {
      setOrdersFileName(file.name);
      setOrdersCsv(decoded.text);
    } else {
      setGiveawaysFileName(file.name);
      setGiveawaysCsv(decoded.text);
    }
    setHasUncheckedUpload(true);
  };

  const handleAnalyzeUploaded = () => {
    if (!ordersCsv || !giveawaysCsv) {
      setFileError("Select both orders.csv and giveaways.csv before checking.");
      return;
    }
    runImport(ordersCsv, giveawaysCsv, 0);
  };

  const handleLoadSample = () => {
    setOrdersFileName("sample-orders.csv");
    setGiveawaysFileName("sample-giveaways.csv");
    setOrdersCsv(SAMPLE_ORDERS_CSV);
    setGiveawaysCsv(SAMPLE_GIVEAWAYS_CSV);
    runImport(SAMPLE_ORDERS_CSV, SAMPLE_GIVEAWAYS_CSV, 0);
  };

  const needsPartialConfirm = Boolean(
    summary &&
      summary.problems.length > 0 &&
      !summary.stopped &&
      summary.validOrderCount > 0 &&
      !confirmedPartial,
  );

  // Von Restorff effect: keep strictly one primary CTA on screen in every state.
  const activePrimaryCta:
    | "continue-valid"
    | "check-uploaded"
    | "test-top-group"
    | "load-sample" = needsPartialConfirm
    ? "continue-valid"
    : ordersCsv && giveawaysCsv && (hasUncheckedUpload || !summary)
      ? "check-uploaded"
      : report && confirmedPartial && report.groups.length > 0
        ? "test-top-group"
        : "load-sample";

  const totalProblemPages = summary
    ? Math.max(1, Math.ceil(summary.problems.length / PROBLEMS_PER_PAGE))
    : 1;
  const visibleProblems = summary
    ? summary.problems.slice(
        (problemPage - 1) * PROBLEMS_PER_PAGE,
        problemPage * PROBLEMS_PER_PAGE,
      )
    : [];

  const stickyItems = useMemo<StickyContextItem[]>(() => {
    if (!report || !confirmedPartial) {
      return [];
    }
    const currency = report.currency ?? "INR";
    const combinedCount = report.summary.COMBINED_LEAK.count;
    return [
      {
        label: "Combined leaks",
        value:
          combinedCount > 0
            ? `${formatMoney(report.summary.COMBINED_LEAK.leakTotal, currency)} (${combinedCount})`
            : "None",
        mono: true,
        tone: combinedCount > 0 ? "loss" : "ok",
      },
      {
        label: "Limit",
        value: formatMoney(report.floor, currency),
        mono: true,
      },
      {
        label: "Valid orders",
        value: (summary?.validOrderCount ?? report.orders.length).toLocaleString(),
        mono: true,
      },
      {
        label: "Review",
        value: report.summary.NEEDS_REVIEW.count.toLocaleString(),
        mono: true,
        tone: report.summary.NEEDS_REVIEW.count > 0 ? "warn" : "default",
      },
    ];
  }, [report, confirmedPartial, summary]);

  return (
    <>
      {stickyItems.length > 0 && (
        <StickyContextBar
          ariaLabel="Current leak report summary"
          title="Past order leak report"
          items={stickyItems}
        />
      )}

      <div className="cf-container py-8 sm:py-10">
        <div className="cf-grid">
          <div className="col-span-12 space-y-8">
            <header>
              <h1 className="cf-heading-1">Check past orders</h1>
              <p
                className="cf-prose mt-2"
                style={{ color: "var(--ink-secondary)" }}
              >
                Find where past discounts, refunds and used credits combined below your profit limit.{" "}
                <strong className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                  Your files stay in this browser.
                </strong>{" "}
                Nothing is uploaded to any server or stored after you close this tab.
              </p>
            </header>

            <section className="cf-panel p-5 sm:p-6" aria-label="Upload CSV files">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="cf-heading-2">Load orders and giveaways</h2>
                  <p className="mt-0.5 text-sm" style={{ color: "var(--ink-secondary)" }}>
                    Up to 5 MB and {MAX_CSV_ROWS.toLocaleString()} rows per UTF-8 CSV file.
                  </p>
                </div>
                <button
                  type="button"
                  className={`cf-btn ${activePrimaryCta === "load-sample" ? "cf-btn-primary" : "cf-btn-secondary"}`}
                  onClick={handleLoadSample}
                  disabled={isLoading}
                >
                  Load sample data
                </button>
              </div>

              <div className="cf-subtle mt-4 p-4 text-sm">
                <p className="font-semibold">Two rules that prevent double counting</p>
                <ol
                  className="mt-2 max-w-[65ch] list-decimal space-y-1 pl-5"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  <li>
                    <span className="font-code">price</span> is the list price before any discount. Do not enter a price that already includes the discount.
                  </li>
                  <li>
                    Record a credit only after the customer uses it. Link it to the order that caused the credit, not the order where the customer spent it. Do not also subtract it from the later order.
                  </li>
                </ol>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div
                  className="cf-dropzone p-4"
                  data-drag-active={dragTarget === "orders" ? "true" : "false"}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragTarget !== "orders") {
                      setDragTarget("orders");
                    }
                  }}
                  onDragLeave={() => {
                    if (dragTarget === "orders") {
                      setDragTarget(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragTarget(null);
                    void handleFilePick("orders", e.dataTransfer.files?.[0]);
                  }}
                >
                  <label htmlFor="cf-orders-file" className="block text-sm font-semibold">
                    1. orders.csv
                  </label>
                  <p className="mt-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
                    Columns: order_id, customer_id, ordered_at, currency, price, cost, item_returned
                  </p>
                  <input
                    id="cf-orders-file"
                    type="file"
                    accept=".csv,text/csv,text/plain"
                    className="cf-file-input mt-3 block w-full text-sm"
                    onChange={(e) => void handleFilePick("orders", e.target.files?.[0])}
                  />
                  {ordersFileName && (
                    <p
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium"
                      style={{ color: "var(--accent)" }}
                    >
                      <CheckIcon className="cf-pop" />
                      <span>Loaded: {ordersFileName}</span>
                    </p>
                  )}
                  <div className="mt-2">
                    <button
                      type="button"
                      className="cf-btn cf-btn-ghost px-2 text-xs"
                      onClick={() => handleTemplateDownload("orders")}
                    >
                      {downloadedTemplate === "orders" && (
                        <CheckIcon className="cf-pop text-[var(--accent)]" />
                      )}
                      <span>
                        {downloadedTemplate === "orders"
                          ? "Orders template downloaded"
                          : "Download orders template"}
                      </span>
                    </button>
                  </div>
                </div>

                <div
                  className="cf-dropzone p-4"
                  data-drag-active={dragTarget === "giveaways" ? "true" : "false"}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragTarget !== "giveaways") {
                      setDragTarget("giveaways");
                    }
                  }}
                  onDragLeave={() => {
                    if (dragTarget === "giveaways") {
                      setDragTarget(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragTarget(null);
                    void handleFilePick("giveaways", e.dataTransfer.files?.[0]);
                  }}
                >
                  <label htmlFor="cf-giveaways-file" className="block text-sm font-semibold">
                    2. giveaways.csv
                  </label>
                  <p className="mt-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
                    Columns: giveaway_id, order_id, type, source, amount, occurred_at
                  </p>
                  <input
                    id="cf-giveaways-file"
                    type="file"
                    accept=".csv,text/csv,text/plain"
                    className="cf-file-input mt-3 block w-full text-sm"
                    onChange={(e) =>
                      void handleFilePick("giveaways", e.target.files?.[0])
                    }
                  />
                  {giveawaysFileName && (
                    <p
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium"
                      style={{ color: "var(--accent)" }}
                    >
                      <CheckIcon className="cf-pop" />
                      <span>Loaded: {giveawaysFileName}</span>
                    </p>
                  )}
                  <div className="mt-2">
                    <button
                      type="button"
                      className="cf-btn cf-btn-ghost px-2 text-xs"
                      onClick={() => handleTemplateDownload("giveaways")}
                    >
                      {downloadedTemplate === "giveaways" && (
                        <CheckIcon className="cf-pop text-[var(--accent)]" />
                      )}
                      <span>
                        {downloadedTemplate === "giveaways"
                          ? "Giveaways template downloaded"
                          : "Download giveaways template"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={`cf-btn ${activePrimaryCta === "check-uploaded" ? "cf-btn-primary" : "cf-btn-secondary"}`}
                  disabled={isLoading || !ordersCsv || !giveawaysCsv}
                  onClick={handleAnalyzeUploaded}
                >
                  {isLoading ? "Checking files..." : "Check uploaded files"}
                </button>
              </div>

              {fileError && (
                <div
                  role="alert"
                  className="cf-status-card mt-4 p-3.5 text-sm"
                  data-tone="loss"
                  style={{ color: "var(--status-loss-ink)" }}
                >
                  {fileError}
                </div>
              )}

        {isLoading && (
          <div
            role="status"
            aria-live="polite"
            className="cf-subtle cf-origin-top mt-4 space-y-3 p-4 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                {progress
                  ? `Reading ${progress.phase}.csv: ${progress.processedRows.toLocaleString()} of ${progress.totalRows.toLocaleString()} rows`
                  : "Parsing CSV files in background worker..."}
              </span>
              <button
                type="button"
                className="cf-btn cf-btn-secondary px-3 text-xs"
                onClick={() => {
                  workerRef.current?.cancel();
                  workerRef.current = null;
                  setIsLoading(false);
                  setProgress(null);
                }}
              >
                Cancel
              </button>
            </div>
            <div className="cf-progress-track" aria-hidden="true">
              <div
                className="cf-progress-fill"
                style={{
                  transform: `scaleX(${
                    progress && progress.totalRows > 0
                      ? Math.min(
                          1,
                          Math.max(0.08, progress.processedRows / progress.totalRows),
                        )
                      : 0.14
                  })`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {summary && (
        <section
          className="cf-panel p-5 sm:p-6"
          aria-label="Import check summary"
          data-testid="import-check-section"
        >
          <h2 className="cf-heading-2">File check summary</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="cf-subtle p-3">
              <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                Valid orders
              </p>
              <p className="tabular-money mt-1 text-left text-lg font-semibold">
                {summary.validOrderCount.toLocaleString()}
              </p>
            </div>
            <div className="cf-subtle p-3">
              <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                Rejected orders
              </p>
              <p className="tabular-money mt-1 text-left text-lg font-semibold">
                {summary.rejectedOrderCount.toLocaleString()}
              </p>
            </div>
            <div className="cf-subtle p-3">
              <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                Valid giveaways
              </p>
              <p className="tabular-money mt-1 text-left text-lg font-semibold">
                {summary.validGiveawayCount.toLocaleString()}
              </p>
            </div>
            <div className="cf-subtle p-3">
              <p className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                Rejected giveaways
              </p>
              <p className="tabular-money mt-1 text-left text-lg font-semibold">
                {summary.rejectedGiveawayCount.toLocaleString()}
              </p>
            </div>
          </div>

          {summary.piiWarnings.length > 0 && (
            <div
              role="alert"
              className="cf-status-card mt-4 p-4 text-sm"
              data-tone="warn"
            >
              <p className="font-semibold" style={{ color: "var(--status-warn-ink)" }}>
                Personal data columns detected
              </p>
              <ul
                className="mt-1 list-disc space-y-1 pl-5"
                style={{ color: "var(--ink-secondary)" }}
              >
                {summary.piiWarnings.map((w, i) => (
                  <li key={`${w.file}-${w.column}-${i}`}>{w.message}</li>
                ))}
              </ul>
            </div>
          )}

          {(summary.unknownColumns.orders.length > 0 ||
            summary.unknownColumns.giveaways.length > 0) && (
            <p className="mt-3 text-xs" style={{ color: "var(--ink-secondary)" }}>
              Ignored extra columns:{" "}
              {[
                ...summary.unknownColumns.orders.map((c) => `orders.${c}`),
                ...summary.unknownColumns.giveaways.map((c) => `giveaways.${c}`),
              ].join(", ")}
            </p>
          )}

          {summary.incompleteOrderIds.length > 0 && (
            <p className="mt-3 text-sm" style={{ color: "var(--status-warn-ink)" }}>
              Orders marked INCOMPLETE_DATA because a linked giveaway row failed validation:{" "}
              <span className="font-code">
                {summary.incompleteOrderIds.slice(0, 20).join(", ")}
                {summary.incompleteOrderIds.length > 20
                  ? ` (+${summary.incompleteOrderIds.length - 20} more)`
                  : ""}
              </span>
            </p>
          )}

          {summary.problems.length > 0 && (
            <div className="mt-4" data-testid="import-problems-table">
              <h3 className="text-sm font-semibold">
                Row problems ({summary.problems.length.toLocaleString()})
              </h3>
              <div className="cf-scroll-x mt-2">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr
                      style={{
                        borderBottom: "1px solid var(--border-strong)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      <th className="py-2 pr-3 font-medium">File</th>
                      <th className="py-2 pr-3 font-medium">Row</th>
                      <th className="py-2 pr-3 font-medium">Column</th>
                      <th className="py-2 pr-3 font-medium">Code</th>
                      <th className="py-2 font-medium">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleProblems.map((p, idx) => (
                      <tr
                        key={`${p.file}-${p.rowNumber}-${p.code}-${idx}`}
                        style={{ borderBottom: "1px solid var(--border-subtle)" }}
                      >
                        <td className="py-2 pr-3 font-code text-xs">{p.file}</td>
                        <td className="tabular-money py-2 pr-3 text-left">
                          {p.rowNumber}
                        </td>
                        <td className="py-2 pr-3 font-code text-xs">
                          {p.column || "—"}
                        </td>
                        <td className="py-2 pr-3 font-code text-xs font-semibold">
                          {p.code}
                        </td>
                        <td className="py-2">{p.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalProblemPages > 1 && (
                <div className="mt-3 flex items-center justify-between text-sm">
                  <span>
                    Page {problemPage} of {totalProblemPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="cf-btn cf-btn-secondary px-3 text-xs"
                      disabled={problemPage <= 1}
                      onClick={() => setProblemPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="cf-btn cf-btn-secondary px-3 text-xs"
                      disabled={problemPage >= totalProblemPages}
                      onClick={() =>
                        setProblemPage((p) => Math.min(totalProblemPages, p + 1))
                      }
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}

              {!summary.stopped && summary.validOrderCount > 0 && !confirmedPartial && (
                <div
                  className="cf-status-card mt-4 flex flex-wrap items-center justify-between gap-3 p-4"
                  data-tone="warn"
                >
                  <p className="max-w-[65ch] text-sm" style={{ color: "var(--status-warn-ink)" }}>
                    {summary.problems.length} row problem(s) were rejected. Orders with rejected giveaways are marked for review and excluded from loss totals.
                  </p>
                  <button
                    type="button"
                    className={`cf-btn ${activePrimaryCta === "continue-valid" ? "cf-btn-primary" : "cf-btn-secondary"}`}
                    onClick={() => setConfirmedPartial(true)}
                  >
                    Continue with {summary.validOrderCount} valid orders
                  </button>
                </div>
              )}
            </div>
          )}

          {summary.stopped && (
            <p
              role="alert"
              className="mt-4 text-sm font-medium"
              style={{ color: "var(--status-loss-ink)" }}
            >
              Import stopped because a required column or file limit check failed. Fix the listed issues and upload again.
            </p>
          )}
        </section>
      )}

      {report && confirmedPartial && (
        <div>
          <LeakReportView
            report={report}
            onFloorChange={setFloor}
            isUpdatingFloor={needsWorkerRecompute}
            isTopGroupPrimary={activePrimaryCta === "test-top-group"}
            onOpenSourcesInAgentTest={(sources) => {
              router.push(buildAgentTestSourcesHref(sources));
            }}
          />
        </div>
      )}
          </div>
        </div>
      </div>
    </>
  );
}
