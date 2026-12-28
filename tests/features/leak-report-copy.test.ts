import { describe, expect, it } from "vitest";
import { buildReport } from "@/engine/report";
import { formatCombinedLeakHeadline } from "@/features/leak-report/report-copy";
import {
  SAMPLE_GIVEAWAYS_CSV,
  SAMPLE_ORDERS_CSV,
} from "@/features/leak-report/sample-csv";
import { importCsvFiles } from "@/import/csv-import";

describe("Stage 4.3 leak report copy and sample totals", () => {
  it("shows ₹150.01 lost across 3 orders for the sample data at floor=0", () => {
    const imported = importCsvFiles(SAMPLE_ORDERS_CSV, SAMPLE_GIVEAWAYS_CSV);
    expect(imported.problems).toEqual([]);
    const report = buildReport(imported.orders, imported.giveaways, 0);

    expect(report.summary.COMBINED_LEAK.count).toBe(3);
    expect(report.summary.COMBINED_LEAK.leakTotal).toBe(15001);
    expect(formatCombinedLeakHeadline(report)).toBe(
      "₹150.01 lost across 3 orders because giveaways combined.",
    );
  });

  it("shows exact zero-leak message when there are no combined leaks", () => {
    const report = buildReport([], [], 0);
    expect(formatCombinedLeakHeadline(report)).toBe(
      "No combined leaks found in the valid orders.",
    );
  });

  it("says 'below your limit' instead of 'lost' when floor > 0", () => {
    const imported = importCsvFiles(SAMPLE_ORDERS_CSV, SAMPLE_GIVEAWAYS_CSV);
    const report = buildReport(imported.orders, imported.giveaways, 10000);
    const headline = formatCombinedLeakHeadline(report);
    expect(headline).toContain("₹450.00");
    expect(headline).toContain("below your limit");
    expect(headline).not.toContain("lost");
  });
});
