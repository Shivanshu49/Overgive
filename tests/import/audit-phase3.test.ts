import { describe, expect, it } from "vitest";
import {
  MAX_CSV_ROWS,
  decodeUtf8CsvBuffer,
  importCsvFiles,
  sanitizeCsvCell,
} from "@/import/csv-import";

const VALID_GIVEAWAYS_HEADER =
  "giveaway_id,order_id,type,source,amount,occurred_at\n";
const VALID_ORDERS_HEADER =
  "order_id,customer_id,ordered_at,currency,price,cost,item_returned\n";

describe("Phase 3: CSV safety, binary/UTF-8 validation, OOM bounds, and formula hardening", () => {
  it("rejects binary NUL bytes and invalid UTF-8 sequences in decodeUtf8CsvBuffer", () => {
    const withNul = new Uint8Array([0x61, 0x2c, 0x00, 0x62]).buffer;
    const nulRes = decodeUtf8CsvBuffer(withNul);
    expect(nulRes.ok).toBe(false);

    const badUtf8 = new Uint8Array([0xff, 0xfe, 0x80, 0xc3, 0x28]).buffer;
    const utf8Res = decodeUtf8CsvBuffer(badUtf8);
    expect(utf8Res.ok).toBe(false);

    const validUtf8 = new TextEncoder().encode("\uFEFForder_id,price\nO-1,100\n").buffer;
    const okRes = decodeUtf8CsvBuffer(validUtf8);
    expect(okRes.ok).toBe(true);
  });

  it("surfaces malformed quotes and duplicate required headers as explicit errors", () => {
    const malformedQuotes =
      VALID_ORDERS_HEADER +
      'O-1,C-1,2026-10-01,INR,"1000,750,false\n';
    const quoteRes = importCsvFiles(malformedQuotes, VALID_GIVEAWAYS_HEADER);
    expect(quoteRes.stopped).toBe(true);
    expect(quoteRes.problems.some((p) => p.code === "MALFORMED_CSV")).toBe(true);

    const duplicateHeader =
      "order_id,customer_id,ordered_at,currency,price,price,cost\n" +
      "O-1,C-1,2026-10-01,INR,1000,900,750\n";
    const dupRes = importCsvFiles(duplicateHeader, VALID_GIVEAWAYS_HEADER);
    expect(dupRes.stopped).toBe(true);
    expect(dupRes.problems.some((p) => p.code === "DUPLICATE_COLUMN")).toBe(true);
  });

  it("warns without echoing raw values when customer_id looks like an email or 10+ digit phone number", () => {
    const ordersWithPiiValues =
      VALID_ORDERS_HEADER +
      "O-1,alice@shop.example,2026-10-01,INR,1000,750,false\n" +
      "O-2,+91-9876543210,2026-10-02,INR,1000,750,false\n";
    const res = importCsvFiles(ordersWithPiiValues, VALID_GIVEAWAYS_HEADER);
    expect(res.stopped).toBe(false);
    expect(res.validOrderCount).toBe(2);
    expect(res.piiWarnings.some((w) => w.column === "customer_id")).toBe(true);
    // Must NEVER echo raw email or phone in warnings
    const serialized = JSON.stringify(res.piiWarnings);
    expect(serialized).not.toContain("alice@shop.example");
    expect(serialized).not.toContain("9876543210");
  });

  it("aborts early on >50,000-row CSVs under 5 MB with TOO_MANY_ROWS", () => {
    const lines = [VALID_ORDERS_HEADER.trim()];
    for (let i = 1; i <= MAX_CSV_ROWS + 25_000; i += 1) {
      lines.push(`O${i},C1,2026-10-01,INR,10,5,false`);
    }
    const bigCsv = lines.join("\n");
    expect(new TextEncoder().encode(bigCsv).byteLength).toBeLessThan(
      5 * 1024 * 1024,
    );

    const res = importCsvFiles(bigCsv, VALID_GIVEAWAYS_HEADER);
    expect(res.stopped).toBe(true);
    expect(res.problems.some((p) => p.code === "TOO_MANY_ROWS")).toBe(true);
    // Must abort streaming parse right after crossing MAX_CSV_ROWS instead of allocating all 75,000 rows
    expect(res.totalOrderRows).toBeLessThanOrEqual(MAX_CSV_ROWS + 1);
  });

  it("hardens sanitizeCsvCell against leading whitespace and newlines before formula characters", () => {
    expect(sanitizeCsvCell(" =SUM(A1:A2)")).toBe("' =SUM(A1:A2)");
    expect(sanitizeCsvCell("  +1234")).toBe("'  +1234");
    expect(sanitizeCsvCell("\n=1+1")).toBe("'\n=1+1");
    expect(sanitizeCsvCell(" -100")).toBe("' -100");
    expect(sanitizeCsvCell(" @cmd")).toBe("' @cmd");
    expect(sanitizeCsvCell("SAFE_SOURCE")).toBe("SAFE_SOURCE");
  });
});
