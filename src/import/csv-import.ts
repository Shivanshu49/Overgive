import Papa from "papaparse";
import {
  type Currency,
  MAX_DOMAIN_MONEY_MINOR,
  isSupportedCurrency,
  parseMoney,
} from "@/engine/money";
import type { GiveawayInput, GiveawayType, OrderInput } from "@/engine/types";

export const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CSV_ROWS = 50_000;

export type ImportFileKind = "orders" | "giveaways";

export type RowProblemCode =
  | "MISSING_COLUMN"
  | "DUPLICATE_COLUMN"
  | "MALFORMED_CSV"
  | "MISSING_VALUE"
  | "INVALID_AMOUNT"
  | "INVALID_DATE"
  | "INVALID_TYPE"
  | "INVALID_BOOLEAN"
  | "UNSUPPORTED_CURRENCY"
  | "MIXED_CURRENCY"
  | "DUPLICATE_ID"
  | "UNKNOWN_ORDER"
  | "FILE_TOO_LARGE"
  | "TOO_MANY_ROWS";

export interface RowProblem {
  file: ImportFileKind;
  rowNumber: number;
  column: string;
  code: RowProblemCode;
  message: string;
}

export interface PiiColumnWarning {
  file: ImportFileKind;
  column: string;
  message: string;
}

export interface ImportSummary {
  orders: OrderInput[];
  giveaways: GiveawayInput[];
  problems: RowProblem[];
  stopped: boolean;
  totalOrderRows: number;
  totalGiveawayRows: number;
  validOrderCount: number;
  validGiveawayCount: number;
  rejectedOrderCount: number;
  rejectedGiveawayCount: number;
  incompleteOrderIds: string[];
  unknownColumns: {
    orders: string[];
    giveaways: string[];
  };
  piiWarnings: PiiColumnWarning[];
  currency: Currency | null;
}

export type DecodeUtf8Result =
  | { ok: true; text: string }
  | { ok: false; error: string };

/**
 * Strictly decodes an uploaded CSV byte buffer as UTF-8 and rejects binary NUL bytes.
 */
export function decodeUtf8CsvBuffer(buffer: ArrayBuffer): DecodeUtf8Result {
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0) {
      return {
        ok: false,
        error:
          "This file appears to be binary (contains NUL bytes), not a UTF-8 CSV file.",
      };
    }
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, text };
  } catch {
    return {
      ok: false,
      error:
        "This file is not valid UTF-8 text. Export it as UTF-8 CSV and try again.",
    };
  }
}

const ORDER_REQUIRED_COLUMNS = [
  "order_id",
  "customer_id",
  "ordered_at",
  "currency",
  "price",
  "cost",
] as const;

const ORDER_KNOWN_COLUMNS = new Set<string>([
  ...ORDER_REQUIRED_COLUMNS,
  "item_returned",
]);

const GIVEAWAY_REQUIRED_COLUMNS = [
  "giveaway_id",
  "order_id",
  "type",
  "source",
  "amount",
  "occurred_at",
] as const;

const GIVEAWAY_KNOWN_COLUMNS = new Set<string>(GIVEAWAY_REQUIRED_COLUMNS);

const PII_COLUMN_RE =
  /(^|[_\-\s])(name|full[_\-\s]?name|first[_\-\s]?name|last[_\-\s]?name|email|e[_\-]?mail|phone|mobile|tel|address|street|zip|postal)([_\-\s]|$)/i;

const EMAIL_VALUE_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_VALUE_RE = /^\+?(?:\d[\s()-]*){10,}$/;
const FORMULA_PREFIX_RE = /^[\s\t\r\n]*[=+\-@]|^[\t\r\n]/;

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_WITH_TZ_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|([+-])(\d{2}):(\d{2}))$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function isValidOrderDate(raw: string): boolean {
  const dateOnly = DATE_ONLY_RE.exec(raw);
  if (dateOnly) {
    return isValidCalendarDate(
      Number(dateOnly[1]),
      Number(dateOnly[2]),
      Number(dateOnly[3]),
    );
  }
  const iso = ISO_WITH_TZ_RE.exec(raw);
  if (!iso) {
    return false;
  }
  const year = Number(iso[1]);
  const month = Number(iso[2]);
  const day = Number(iso[3]);
  const hour = Number(iso[4]);
  const minute = Number(iso[5]);
  const second = Number(iso[6]);

  if (!isValidCalendarDate(year, month, day)) {
    return false;
  }
  if (hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  if (iso[7] !== "Z") {
    const tzH = Number(iso[9]);
    const tzM = Number(iso[10]);
    if (tzH > 23 || tzM > 59) {
      return false;
    }
  }
  return true;
}

function isGiveawayType(value: string): value is GiveawayType {
  return value === "discount" || value === "refund" || value === "credit_used";
}

function looksLikePersonalIdentifier(value: string): boolean {
  return EMAIL_VALUE_RE.test(value) || PHONE_VALUE_RE.test(value);
}

interface ParsedCsvResult {
  headers: string[];
  rows: Array<{ rowNumber: number; values: string[] }>;
  exceededRowLimit: boolean;
  syntaxErrors: Array<{ rowNumber: number; message: string }>;
}

/**
 * Streams rows via Papa Parse's `step` callback and aborts immediately once non-empty
 * data rows exceed MAX_CSV_ROWS, preventing browser OOM on adversarial high-row-count CSVs.
 */
function parseCsvRows(csvText: string): ParsedCsvResult {
  const withoutBom = csvText.replace(/^\uFEFF/, "");
  let headers: string[] | null = null;
  const rows: Array<{ rowNumber: number; values: string[] }> = [];
  const syntaxErrors: Array<{ rowNumber: number; message: string }> = [];
  let physicalRow = 0;
  let exceededRowLimit = false;

  Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: false,
    step(results, parser) {
      physicalRow += 1;

      if (results.errors.length > 0) {
        for (const err of results.errors) {
          if (err.type === "Quotes" || err.type === "Delimiter") {
            syntaxErrors.push({
              rowNumber: physicalRow,
              message: err.message || "Malformed CSV syntax.",
            });
          }
        }
      }

      const cells = Array.isArray(results.data) ? results.data : [];
      if (headers === null) {
        headers = cells.map((h) => String(h ?? "").trim());
        return;
      }

      const isCompletelyBlank =
        cells.length === 0 ||
        cells.every((cell) => String(cell ?? "").trim() === "");
      if (isCompletelyBlank) {
        return;
      }

      if (rows.length >= MAX_CSV_ROWS) {
        exceededRowLimit = true;
        rows.push({
          rowNumber: physicalRow,
          values: cells.map((c) => String(c ?? "").trim()),
        });
        parser.abort();
        return;
      }

      rows.push({
        rowNumber: physicalRow,
        values: cells.map((c) => String(c ?? "").trim()),
      });
    },
  });

  return {
    headers: headers ?? [],
    rows,
    exceededRowLimit,
    syntaxErrors,
  };
}

function detectUnknownAndPii(
  file: ImportFileKind,
  headers: readonly string[],
  known: ReadonlySet<string>,
): { unknown: string[]; piiWarnings: PiiColumnWarning[] } {
  const unknown: string[] = [];
  const piiWarnings: PiiColumnWarning[] = [];

  for (const header of headers) {
    if (!header || known.has(header)) {
      continue;
    }
    unknown.push(header);
    if (PII_COLUMN_RE.test(header)) {
      piiWarnings.push({
        file,
        column: header,
        message: `Column "${header}" in ${file}.csv looks like personal customer data. Remove personal columns before using this file. Overgive ignored it and did not display its values.`,
      });
    }
  }

  return { unknown, piiWarnings };
}

export function sanitizeCsvCell(value: string): string {
  if (FORMULA_PREFIX_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

export interface ImportProgress {
  phase: "orders" | "giveaways";
  processedRows: number;
  totalRows: number;
}

export function importCsvFiles(
  ordersCsv: string,
  giveawaysCsv: string,
  onProgress?: (progress: ImportProgress) => void,
): ImportSummary {
  const problems: RowProblem[] = [];
  const piiWarnings: PiiColumnWarning[] = [];
  const unknownColumns = { orders: [] as string[], giveaways: [] as string[] };

  if (ordersCsv.includes("\0")) {
    problems.push({
      file: "orders",
      rowNumber: 1,
      column: "",
      code: "MALFORMED_CSV",
      message: "orders.csv contains binary NUL bytes and is not a valid UTF-8 CSV file.",
    });
  }
  if (giveawaysCsv.includes("\0")) {
    problems.push({
      file: "giveaways",
      rowNumber: 1,
      column: "",
      code: "MALFORMED_CSV",
      message:
        "giveaways.csv contains binary NUL bytes and is not a valid UTF-8 CSV file.",
    });
  }

  const ordersBytes = new TextEncoder().encode(ordersCsv).byteLength;
  const giveawaysBytes = new TextEncoder().encode(giveawaysCsv).byteLength;

  if (ordersBytes > MAX_CSV_BYTES) {
    problems.push({
      file: "orders",
      rowNumber: 1,
      column: "",
      code: "FILE_TOO_LARGE",
      message: "orders.csv exceeds the 5 MB limit. Split the file and try again.",
    });
  }
  if (giveawaysBytes > MAX_CSV_BYTES) {
    problems.push({
      file: "giveaways",
      rowNumber: 1,
      column: "",
      code: "FILE_TOO_LARGE",
      message: "giveaways.csv exceeds the 5 MB limit. Split the file and try again.",
    });
  }
  if (problems.length > 0) {
    return {
      orders: [],
      giveaways: [],
      problems,
      stopped: true,
      totalOrderRows: 0,
      totalGiveawayRows: 0,
      validOrderCount: 0,
      validGiveawayCount: 0,
      rejectedOrderCount: 0,
      rejectedGiveawayCount: 0,
      incompleteOrderIds: [],
      unknownColumns,
      piiWarnings,
      currency: null,
    };
  }

  const parsedOrders = parseCsvRows(ordersCsv);
  const parsedGiveaways = parseCsvRows(giveawaysCsv);

  for (const err of parsedOrders.syntaxErrors) {
    problems.push({
      file: "orders",
      rowNumber: err.rowNumber,
      column: "",
      code: "MALFORMED_CSV",
      message: `Malformed CSV in orders.csv at row ${err.rowNumber}: ${err.message}`,
    });
  }
  for (const err of parsedGiveaways.syntaxErrors) {
    problems.push({
      file: "giveaways",
      rowNumber: err.rowNumber,
      column: "",
      code: "MALFORMED_CSV",
      message: `Malformed CSV in giveaways.csv at row ${err.rowNumber}: ${err.message}`,
    });
  }

  const orderRequiredSet = new Set<string>(ORDER_REQUIRED_COLUMNS);
  const orderColIdx = new Map<string, number>();
  parsedOrders.headers.forEach((h, idx) => {
    if (!h) {
      return;
    }
    if (orderColIdx.has(h)) {
      if (orderRequiredSet.has(h) || h === "item_returned") {
        problems.push({
          file: "orders",
          rowNumber: 1,
          column: h,
          code: "DUPLICATE_COLUMN",
          message: `Duplicate column "${h}" in orders.csv. Keep each column once.`,
        });
      }
      return;
    }
    orderColIdx.set(h, idx);
  });

  const giveawayRequiredSet = new Set<string>(GIVEAWAY_REQUIRED_COLUMNS);
  const giveawayColIdx = new Map<string, number>();
  parsedGiveaways.headers.forEach((h, idx) => {
    if (!h) {
      return;
    }
    if (giveawayColIdx.has(h)) {
      if (giveawayRequiredSet.has(h)) {
        problems.push({
          file: "giveaways",
          rowNumber: 1,
          column: h,
          code: "DUPLICATE_COLUMN",
          message: `Duplicate column "${h}" in giveaways.csv. Keep each column once.`,
        });
      }
      return;
    }
    giveawayColIdx.set(h, idx);
  });

  const orderUnknown = detectUnknownAndPii(
    "orders",
    parsedOrders.headers,
    ORDER_KNOWN_COLUMNS,
  );
  const giveawayUnknown = detectUnknownAndPii(
    "giveaways",
    parsedGiveaways.headers,
    GIVEAWAY_KNOWN_COLUMNS,
  );
  unknownColumns.orders = orderUnknown.unknown;
  unknownColumns.giveaways = giveawayUnknown.unknown;
  piiWarnings.push(...orderUnknown.piiWarnings, ...giveawayUnknown.piiWarnings);

  for (const col of ORDER_REQUIRED_COLUMNS) {
    if (!orderColIdx.has(col)) {
      problems.push({
        file: "orders",
        rowNumber: 1,
        column: col,
        code: "MISSING_COLUMN",
        message: `Required column "${col}" is missing from orders.csv.`,
      });
    }
  }
  for (const col of GIVEAWAY_REQUIRED_COLUMNS) {
    if (!giveawayColIdx.has(col)) {
      problems.push({
        file: "giveaways",
        rowNumber: 1,
        column: col,
        code: "MISSING_COLUMN",
        message: `Required column "${col}" is missing from giveaways.csv.`,
      });
    }
  }

  if (parsedOrders.exceededRowLimit || parsedOrders.rows.length > MAX_CSV_ROWS) {
    problems.push({
      file: "orders",
      rowNumber: MAX_CSV_ROWS + 2,
      column: "",
      code: "TOO_MANY_ROWS",
      message: `orders.csv exceeds the ${MAX_CSV_ROWS.toLocaleString()}-row limit. Split the file and try again.`,
    });
  }
  if (
    parsedGiveaways.exceededRowLimit ||
    parsedGiveaways.rows.length > MAX_CSV_ROWS
  ) {
    problems.push({
      file: "giveaways",
      rowNumber: MAX_CSV_ROWS + 2,
      column: "",
      code: "TOO_MANY_ROWS",
      message: `giveaways.csv exceeds the ${MAX_CSV_ROWS.toLocaleString()}-row limit. Split the file and try again.`,
    });
  }

  if (problems.length > 0) {
    return {
      orders: [],
      giveaways: [],
      problems,
      stopped: true,
      totalOrderRows: parsedOrders.rows.length,
      totalGiveawayRows: parsedGiveaways.rows.length,
      validOrderCount: 0,
      validGiveawayCount: 0,
      rejectedOrderCount: 0,
      rejectedGiveawayCount: 0,
      incompleteOrderIds: [],
      unknownColumns,
      piiWarnings,
      currency: null,
    };
  }

  const getCell = (
    values: readonly string[],
    colMap: ReadonlyMap<string, number>,
    col: string,
  ): string => {
    const idx = colMap.get(col);
    if (idx === undefined) {
      return "";
    }
    return values[idx] ?? "";
  };

  // 1. Validate orders.csv in table column order
  const validOrders: OrderInput[] = [];
  const validOrderById = new Map<string, OrderInput>();
  let expectedCurrency: Currency | null = null;
  let rejectedOrderCount = 0;
  let customerIdLooksPersonal = false;

  for (let i = 0; i < parsedOrders.rows.length; i += 1) {
    const row = parsedOrders.rows[i]!;
    if (onProgress && i > 0 && i % 5000 === 0) {
      onProgress({
        phase: "orders",
        processedRows: i,
        totalRows: parsedOrders.rows.length,
      });
    }

    const orderId = getCell(row.values, orderColIdx, "order_id");
    if (!orderId) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "order_id",
        code: "MISSING_VALUE",
        message: "order_id is empty.",
      });
      rejectedOrderCount += 1;
      continue;
    }

    const customerId = getCell(row.values, orderColIdx, "customer_id");
    if (!customerId) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "customer_id",
        code: "MISSING_VALUE",
        message: "customer_id is empty.",
      });
      rejectedOrderCount += 1;
      continue;
    }

    const orderedAt = getCell(row.values, orderColIdx, "ordered_at");
    if (!orderedAt) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "ordered_at",
        code: "MISSING_VALUE",
        message: "ordered_at is empty.",
      });
      rejectedOrderCount += 1;
      continue;
    }
    if (!isValidOrderDate(orderedAt)) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "ordered_at",
        code: "INVALID_DATE",
        message: `ordered_at "${orderedAt}" is not a valid YYYY-MM-DD or ISO 8601 date with timezone.`,
      });
      rejectedOrderCount += 1;
      continue;
    }

    const currencyRaw = getCell(row.values, orderColIdx, "currency");
    if (!currencyRaw) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "currency",
        code: "MISSING_VALUE",
        message: "currency is empty.",
      });
      rejectedOrderCount += 1;
      continue;
    }
    if (!isSupportedCurrency(currencyRaw)) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "currency",
        code: "UNSUPPORTED_CURRENCY",
        message: `currency "${currencyRaw}" is not supported (use INR, USD, EUR or GBP).`,
      });
      rejectedOrderCount += 1;
      continue;
    }
    if (expectedCurrency !== null && currencyRaw !== expectedCurrency) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "currency",
        code: "MIXED_CURRENCY",
        message: `currency "${currencyRaw}" differs from the first valid order currency (${expectedCurrency}).`,
      });
      rejectedOrderCount += 1;
      continue;
    }

    const priceRaw = getCell(row.values, orderColIdx, "price");
    if (!priceRaw) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "price",
        code: "MISSING_VALUE",
        message: "price is empty.",
      });
      rejectedOrderCount += 1;
      continue;
    }
    const price = parseMoney(priceRaw, { maxMinor: MAX_DOMAIN_MONEY_MINOR });
    if (price === null || price < 0) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "price",
        code: "INVALID_AMOUNT",
        message: `price "${priceRaw}" is not a valid non-negative amount.`,
      });
      rejectedOrderCount += 1;
      continue;
    }

    const costRaw = getCell(row.values, orderColIdx, "cost");
    if (!costRaw) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "cost",
        code: "MISSING_VALUE",
        message: "cost is empty.",
      });
      rejectedOrderCount += 1;
      continue;
    }
    const cost = parseMoney(costRaw, { maxMinor: MAX_DOMAIN_MONEY_MINOR });
    if (cost === null || cost < 0) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "cost",
        code: "INVALID_AMOUNT",
        message: `cost "${costRaw}" is not a valid non-negative amount.`,
      });
      rejectedOrderCount += 1;
      continue;
    }

    const itemReturnedRaw = getCell(row.values, orderColIdx, "item_returned");
    let itemReturned = false;
    if (itemReturnedRaw === "" || itemReturnedRaw === "false") {
      itemReturned = false;
    } else if (itemReturnedRaw === "true") {
      itemReturned = true;
    } else {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "item_returned",
        code: "INVALID_BOOLEAN",
        message: `item_returned "${itemReturnedRaw}" must be true, false or empty.`,
      });
      rejectedOrderCount += 1;
      continue;
    }

    // Check DUPLICATE_ID only after row's own values are valid
    if (validOrderById.has(orderId)) {
      problems.push({
        file: "orders",
        rowNumber: row.rowNumber,
        column: "order_id",
        code: "DUPLICATE_ID",
        message: `order_id "${orderId}" already appeared in an earlier valid row.`,
      });
      rejectedOrderCount += 1;
      continue;
    }

    if (expectedCurrency === null) {
      expectedCurrency = currencyRaw;
    }

    if (!customerIdLooksPersonal && looksLikePersonalIdentifier(customerId)) {
      customerIdLooksPersonal = true;
    }

    const order: OrderInput = {
      orderId,
      customerId,
      orderedAt,
      currency: currencyRaw,
      price,
      cost,
      itemReturned,
    };
    validOrders.push(order);
    validOrderById.set(orderId, order);
  }

  if (customerIdLooksPersonal) {
    piiWarnings.push({
      file: "orders",
      column: "customer_id",
      message:
        'Some values in "customer_id" look like email addresses or phone numbers. Replace them with anonymous IDs (for example C-01) before sharing or keeping this file.',
    });
  }

  // 2. Validate giveaways.csv in table column order
  const validGiveaways: GiveawayInput[] = [];
  const seenGiveawayIds = new Set<string>();
  const incompleteOrderIdSet = new Set<string>();
  let rejectedGiveawayCount = 0;

  const markIncompleteIfOrderExists = (orderId: string) => {
    if (orderId && validOrderById.has(orderId)) {
      incompleteOrderIdSet.add(orderId);
    }
  };

  for (let i = 0; i < parsedGiveaways.rows.length; i += 1) {
    const row = parsedGiveaways.rows[i]!;
    if (onProgress && i > 0 && i % 5000 === 0) {
      onProgress({
        phase: "giveaways",
        processedRows: i,
        totalRows: parsedGiveaways.rows.length,
      });
    }

    const giveawayId = getCell(row.values, giveawayColIdx, "giveaway_id");
    const orderId = getCell(row.values, giveawayColIdx, "order_id");

    if (!giveawayId) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "giveaway_id",
        code: "MISSING_VALUE",
        message: "giveaway_id is empty.",
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }

    if (!orderId) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "order_id",
        code: "MISSING_VALUE",
        message: "order_id is empty.",
      });
      rejectedGiveawayCount += 1;
      continue;
    }

    const typeRaw = getCell(row.values, giveawayColIdx, "type");
    if (!typeRaw) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "type",
        code: "MISSING_VALUE",
        message: "type is empty.",
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }
    if (!isGiveawayType(typeRaw)) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "type",
        code: "INVALID_TYPE",
        message: `type "${typeRaw}" must be discount, refund or credit_used.`,
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }

    const source = getCell(row.values, giveawayColIdx, "source");
    if (!source) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "source",
        code: "MISSING_VALUE",
        message: "source is empty.",
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }

    const amountRaw = getCell(row.values, giveawayColIdx, "amount");
    if (!amountRaw) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "amount",
        code: "MISSING_VALUE",
        message: "amount is empty.",
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }
    const amount = parseMoney(amountRaw, { maxMinor: MAX_DOMAIN_MONEY_MINOR });
    if (amount === null || amount <= 0) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "amount",
        code: "INVALID_AMOUNT",
        message: `amount "${amountRaw}" must be above 0 with up to 2 decimal places (no commas or symbols).`,
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }

    const occurredAt = getCell(row.values, giveawayColIdx, "occurred_at");
    if (!occurredAt) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "occurred_at",
        code: "MISSING_VALUE",
        message: "occurred_at is empty.",
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }
    if (!isValidOrderDate(occurredAt)) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "occurred_at",
        code: "INVALID_DATE",
        message: `occurred_at "${occurredAt}" is not a valid YYYY-MM-DD or ISO 8601 date with timezone.`,
      });
      markIncompleteIfOrderExists(orderId);
      rejectedGiveawayCount += 1;
      continue;
    }

    // Check DUPLICATE_ID before UNKNOWN_ORDER, after row's own values are valid
    if (seenGiveawayIds.has(giveawayId)) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "giveaway_id",
        code: "DUPLICATE_ID",
        message: `giveaway_id "${giveawayId}" already appeared in an earlier valid row.`,
      });
      // Do NOT mark order INCOMPLETE_DATA for DUPLICATE_ID per docs/03-DATA-FORMAT.md
      rejectedGiveawayCount += 1;
      continue;
    }

    if (!validOrderById.has(orderId)) {
      problems.push({
        file: "giveaways",
        rowNumber: row.rowNumber,
        column: "order_id",
        code: "UNKNOWN_ORDER",
        message: `order_id "${orderId}" does not match any valid order in orders.csv.`,
      });
      rejectedGiveawayCount += 1;
      continue;
    }

    seenGiveawayIds.add(giveawayId);
    validGiveaways.push({
      giveawayId,
      orderId,
      type: typeRaw,
      source,
      amount,
      occurredAt,
    });
  }

  for (const order of validOrders) {
    if (incompleteOrderIdSet.has(order.orderId)) {
      order.incompleteData = true;
    }
  }

  const incompleteOrderIds = validOrders
    .filter((o) => o.incompleteData)
    .map((o) => o.orderId);

  return {
    orders: validOrders,
    giveaways: validGiveaways,
    problems,
    stopped: false,
    totalOrderRows: parsedOrders.rows.length,
    totalGiveawayRows: parsedGiveaways.rows.length,
    validOrderCount: validOrders.length,
    validGiveawayCount: validGiveaways.length,
    rejectedOrderCount,
    rejectedGiveawayCount,
    incompleteOrderIds,
    unknownColumns,
    piiWarnings,
    currency: expectedCurrency,
  };
}
