import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildReport } from "@/engine/report";
import {
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  importCsvFiles,
  sanitizeCsvCell,
} from "@/import/csv-import";

describe("Stage 4.1 CSV import and validation", () => {
  it("parses fixtures/stage1/ with zero problems and matches engine expected report", () => {
    const dir = path.resolve(import.meta.dirname, "../../fixtures/stage1");
    const ordersCsv = fs.readFileSync(path.join(dir, "orders.csv"), "utf8");
    const giveawaysCsv = fs.readFileSync(path.join(dir, "giveaways.csv"), "utf8");
    const expected = JSON.parse(
      fs.readFileSync(path.join(dir, "expected.json"), "utf8"),
    ) as { cases: Array<{ floor: number; summary: unknown; groups: unknown }> };

    const imported = importCsvFiles(ordersCsv, giveawaysCsv);
    expect(imported.problems).toEqual([]);
    expect(imported.stopped).toBe(false);
    expect(imported.orders).toHaveLength(10);
    expect(imported.giveaways).toHaveLength(14);

    for (const c of expected.cases) {
      const report = buildReport(imported.orders, imported.giveaways, c.floor);
      expect(report.summary).toEqual(c.summary);
      expect(report.groups).toEqual(c.groups);
    }
  });

  it("matches fixtures/stage1-bad/expected.json exactly", () => {
    const dir = path.resolve(import.meta.dirname, "../../fixtures/stage1-bad");
    const ordersCsv = fs.readFileSync(path.join(dir, "orders.csv"), "utf8");
    const giveawaysCsv = fs.readFileSync(path.join(dir, "giveaways.csv"), "utf8");
    const expected = JSON.parse(
      fs.readFileSync(path.join(dir, "expected.json"), "utf8"),
    ) as {
      problems: Array<{
        file: string;
        rowNumber: number;
        column: string;
        code: string;
      }>;
      validOrderIds: string[];
      validGiveawayIds: string[];
      incompleteOrderIds: string[];
    };

    const imported = importCsvFiles(ordersCsv, giveawaysCsv);

    expect(
      imported.problems.map((p) => ({
        file: p.file,
        rowNumber: p.rowNumber,
        column: p.column,
        code: p.code,
      })),
    ).toEqual(expected.problems);

    expect(imported.orders.map((o) => o.orderId)).toEqual(expected.validOrderIds);
    expect(imported.giveaways.map((g) => g.giveawayId)).toEqual(
      expected.validGiveawayIds,
    );
    expect(
      imported.orders.filter((o) => o.incompleteData).map((o) => o.orderId),
    ).toEqual(expected.incompleteOrderIds);
  });

  it("handles UTF-8 BOM, reordered columns, unknown columns, PII warnings, ISO dates with TZ and MISSING_COLUMN", () => {
    const ordersCsv =
      "\uFEFFprice,cost,currency,ordered_at,customer_id,order_id,customer_email,channel\n" +
      "1000.5,750,USD,2026-10-01T14:30:00Z,C-1,O-1,secret@example.com,web\n" +
      "500,300,USD,2026-10-02T10:00:00+05:30,C-2,O-2,other@example.com,app\n";
    const giveawaysCsv =
      "occurred_at,amount,source,type,order_id,giveaway_id\n" +
      "2026-10-01T15:00:00Z,50.25,PROMO,discount,O-1,G-1\n";

    const imported = importCsvFiles(ordersCsv, giveawaysCsv);
    expect(imported.problems).toEqual([]);
    expect(imported.orders).toHaveLength(2);
    expect(imported.orders[0]?.price).toBe(100050);
    expect(imported.unknownColumns.orders).toEqual(["customer_email", "channel"]);
    expect(imported.piiWarnings).toHaveLength(1);
    expect(imported.piiWarnings[0]?.column).toBe("customer_email");
    // Warning must never include the raw email value!
    expect(JSON.stringify(imported.piiWarnings)).not.toContain("secret@example.com");

    // ISO date without timezone must be rejected
    const badTz = importCsvFiles(
      "order_id,customer_id,ordered_at,currency,price,cost\nO-1,C-1,2026-10-01T14:30:00,USD,100,50\n",
      "giveaway_id,order_id,type,source,amount,occurred_at\n",
    );
    expect(badTz.problems[0]?.code).toBe("INVALID_DATE");

    // Missing required column stops the import
    const missingCol = importCsvFiles(
      "order_id,customer_id,ordered_at,currency,price\nO-1,C-1,2026-10-01,USD,100\n",
      "giveaway_id,order_id,type,source,amount,occurred_at\n",
    );
    expect(missingCol.stopped).toBe(true);
    expect(missingCol.problems[0]?.code).toBe("MISSING_COLUMN");
    expect(missingCol.problems[0]?.column).toBe("cost");
  });

  it("enforces file size and row count limits and sanitizes CSV formula cells", () => {
    expect(MAX_CSV_BYTES).toBe(5 * 1024 * 1024);
    expect(MAX_CSV_ROWS).toBe(50_000);

    expect(sanitizeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell("+1234")).toBe("'+1234");
    expect(sanitizeCsvCell("-100")).toBe("'-100");
    expect(sanitizeCsvCell("@cmd")).toBe("'@cmd");
    expect(sanitizeCsvCell("\tfoo")).toBe("'\tfoo");
    expect(sanitizeCsvCell("\rbar")).toBe("'\rbar");
    expect(sanitizeCsvCell("PROMO")).toBe("PROMO");
  });
});
