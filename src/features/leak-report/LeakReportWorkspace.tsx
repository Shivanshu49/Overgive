"use client";

import { useRouter } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { buildReport } from "@/engine/report";
import type { LeakReport } from "@/engine/types";
import { buildAgentTestSourcesHref } from "@/features/agent-test/source-prefill";
import {
  type ImportProgress,
  type ImportSummary,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  decodeUtf8CsvBuffer,
} from "@/import/csv-import";
import {
  type ImportWorkerHandle,
  runImportInWorker,
} from "@/workers/import-client";
import { LeakReportView } from "./LeakReportView";
import { SAMPLE_GIVEAWAYS_CSV, SAMPLE_ORDERS_CSV } from "./sample-csv";
import {
  GIVEAWAYS_TEMPLATE_CSV,
  ORDERS_TEMPLATE_CSV,
  triggerCsvDownload,
} from "./templates";

const PROBLEMS_PER_PAGE = 50;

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
  const deferredFloor = useDeferredValue(floor);
  const [confirmedPartial, setConfirmedPartial] = useState(false);
  const [hasUncheckedUpload, setHasUncheckedUpload] = useState(false);
  const [problemPage, setProblemPage] = useState(1);

  // Reuse the worker-computed report on load; only recompute if the user edits floor.
  const report = useMemo(() => {
    if (!summary || summary.stopped || summary.orders.length === 0) {
      return null;
    }
    if (workerReport && workerReport.floor === deferredFloor) {
      return workerReport.report;
    }
    return buildReport(summary.orders, summary.giveaways, deferredFloor);
  }, [summary, workerReport, deferredFloor]);

  const workerRef = useRef<ImportWorkerHandle | null>(null);

  useEffect(() => {
    return () => {
      workerRef.current?.cancel();
    };
  }, []);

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

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold sm:text-3xl">Check past orders</h1>
        <p className="mt-2 max-w-2xl text-base" style={{ color: "var(--ink-secondary)" }}>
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
            <h2 className="text-lg font-semibold">Load orders and giveaways</h2>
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
          <ol className="mt-2 list-decimal space-y-1 pl-5" style={{ color: "var(--ink-secondary)" }}>
            <li>
              <span className="font-code">price</span> is the list price before any discount. Do not enter a price that already includes the discount.
            </li>
            <li>
              Record a credit only after the customer uses it. Link it to the order that caused the credit, not the order where the customer spent it. Do not also subtract it from the later order.
            </li>
          </ol>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="cf-subtle p-4">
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
              <p className="mt-2 text-xs font-medium" style={{ color: "var(--accent)" }}>
                Loaded: {ordersFileName}
              </p>
            )}
            <button
              type="button"
              className="cf-btn cf-btn-ghost mt-2 px-2 text-xs"
              onClick={() =>
                triggerCsvDownload("orders-template.csv", ORDERS_TEMPLATE_CSV)
              }
            >
              Download orders template
            </button>
          </div>

          <div className="cf-subtle p-4">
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
              <p className="mt-2 text-xs font-medium" style={{ color: "var(--accent)" }}>
                Loaded: {giveawaysFileName}
              </p>
            )}
            <button
              type="button"
              className="cf-btn cf-btn-ghost mt-2 px-2 text-xs"
              onClick={() =>
                triggerCsvDownload("giveaways-template.csv", GIVEAWAYS_TEMPLATE_CSV)
              }
            >
              Download giveaways template
            </button>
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
            className="mt-4 rounded-md border p-3 text-sm"
            style={{
              backgroundColor: "var(--status-loss-bg)",
              borderColor: "var(--status-loss-border)",
              color: "var(--status-loss-ink)",
            }}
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
          className="cf-panel mt-6 p-5 sm:p-6"
          aria-label="Import check summary"
          data-testid="import-check-section"
        >
          <h2 className="text-lg font-semibold">File check summary</h2>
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
              className="mt-4 rounded-md border p-4 text-sm"
              style={{
                backgroundColor: "var(--status-warn-bg)",
                borderColor: "var(--status-warn-border)",
                color: "var(--status-warn-ink)",
              }}
            >
              <p className="font-semibold">Personal data columns detected</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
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
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border p-4"
                  style={{
                    backgroundColor: "var(--status-warn-bg)",
                    borderColor: "var(--status-warn-border)",
                  }}
                >
                  <p className="text-sm" style={{ color: "var(--status-warn-ink)" }}>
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
        <div className="mt-6">
          <LeakReportView
            report={report}
            onFloorChange={setFloor}
            isTopGroupPrimary={activePrimaryCta === "test-top-group"}
            onOpenSourcesInAgentTest={(sources) => {
              router.push(buildAgentTestSourcesHref(sources));
            }}
          />
        </div>
      )}
    </div>
  );
}
