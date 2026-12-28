import Papa from "papaparse";
import {
  type Currency,
  isSupportedCurrency,
  parseMoney,
} from "@/engine/money";
import type { GiveawayInput, GiveawayType, OrderInput } from "@/engine/types";

export const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CSV_ROWS = 50_000;

export type ImportFileKind = "orders" | "giveaways";

export type RowProblemCode =
  | "MISSING_COLUMN"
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

function parseCsvRows(csvText: string): {
  headers: string[];
  rows: Array<{ rowNumber: number; values: string[] }>;
} {
  const withoutBom = csvText.replace(/^\uFEFF/, "");
  const parsed = Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: false,
  });

  const rawRows = parsed.data;
  if (rawRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headerRaw = rawRows[0] ?? [];
  const headers = headerRaw.map((h) => h.trim());

  const rows: Array<{ rowNumber: number; values: string[] }> = [];
  for (let i = 1; i < rawRows.length; i += 1) {
    const cells = rawRows[i] ?? [];
    const isCompletelyBlank =
      cells.length === 0 || cells.every((cell) => cell.trim() === "");
    if (isCompletelyBlank) {
      continue;
    }
    rows.push({
      rowNumber: i + 1, // Header is row 1
      values: cells.map((c) => c.trim()),
    });
  }

  return { headers, rows };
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
        message: `Column "${header}" in ${file}.csv looks like personal customer data. Remove personal columns before using this file. Crossfire ignored it and did not display its values.`,
      });
    }
  }

  return { unknown, piiWarnings };
}

export function sanitizeCsvCell(value: string): string {
  if (
    value.startsWith("=") ||
    value.startsWith("+") ||
    value.startsWith("-") ||
    value.startsWith("@") ||
    value.startsWith("\t") ||
    value.startsWith("\r")
  ) {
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

  const orderColIdx = new Map<string, number>();
  parsedOrders.headers.forEach((h, idx) => {
    if (h && !orderColIdx.has(h)) {
      orderColIdx.set(h, idx);
    }
  });
  const giveawayColIdx = new Map<string, number>();
  parsedGiveaways.headers.forEach((h, idx) => {
    if (h && !giveawayColIdx.has(h)) {
      giveawayColIdx.set(h, idx);
    }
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

  if (parsedOrders.rows.length > MAX_CSV_ROWS) {
    problems.push({
      file: "orders",
      rowNumber: MAX_CSV_ROWS + 2,
      column: "",
      code: "TOO_MANY_ROWS",
      message: `orders.csv has ${parsedOrders.rows.length.toLocaleString()} rows, above the ${MAX_CSV_ROWS.toLocaleString()}-row limit.`,
    });
  }
  if (parsedGiveaways.rows.length > MAX_CSV_ROWS) {
    problems.push({
      file: "giveaways",
      rowNumber: MAX_CSV_ROWS + 2,
      column: "",
      code: "TOO_MANY_ROWS",
      message: `giveaways.csv has ${parsedGiveaways.rows.length.toLocaleString()} rows, above the ${MAX_CSV_ROWS.toLocaleString()}-row limit.`,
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
    const price = parseMoney(priceRaw);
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
    const cost = parseMoney(costRaw);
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
    const amount = parseMoney(amountRaw);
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
