import fs from "node:fs";
import path from "node:path";
import { isSupportedCurrency, parseMoney } from "@/engine/money";
import type { GiveawayInput, GiveawayType, OrderInput } from "@/engine/types";

function parseSimpleCsv(filePath: string): Record<string, string>[] {
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const headerLine = lines[0];
  if (!headerLine) {
    throw new Error(`Empty CSV fixture: ${filePath}`);
  }
  const headers = headerLine.split(",").map((h) => h.trim());

  return lines.slice(1).map((line, index) => {
    const values = line.split(",").map((v) => v.trim());
    if (values.length !== headers.length) {
      throw new Error(
        `Unexpected column count in ${filePath} line ${index + 2}`,
      );
    }
    const row: Record<string, string> = {};
    for (let i = 0; i < headers.length; i += 1) {
      const key = headers[i];
      if (key !== undefined) {
        row[key] = values[i] ?? "";
      }
    }
    return row;
  });
}

function isGiveawayType(value: string): value is GiveawayType {
  return value === "discount" || value === "refund" || value === "credit_used";
}

export function loadStage1Fixture(): {
  orders: OrderInput[];
  giveaways: GiveawayInput[];
} {
  const dir = path.resolve(import.meta.dirname, "../../fixtures/stage1");
  const orderRows = parseSimpleCsv(path.join(dir, "orders.csv"));
  const giveawayRows = parseSimpleCsv(path.join(dir, "giveaways.csv"));

  const orders: OrderInput[] = orderRows.map((row) => {
    const currency = row.currency ?? "";
    if (!isSupportedCurrency(currency)) {
      throw new Error(`Unsupported currency in fixture: ${currency}`);
    }
    const price = parseMoney(row.price ?? "");
    const cost = parseMoney(row.cost ?? "");
    if (price === null || cost === null) {
      throw new Error(`Invalid money in fixture order ${row.order_id}`);
    }
    const returnedRaw = row.item_returned ?? "";
    const itemReturned = returnedRaw === "true";

    return {
      orderId: row.order_id ?? "",
      customerId: row.customer_id ?? "",
      orderedAt: row.ordered_at ?? "",
      currency,
      price,
      cost,
      itemReturned,
    };
  });

  const giveaways: GiveawayInput[] = giveawayRows.map((row) => {
    const type = row.type ?? "";
    if (!isGiveawayType(type)) {
      throw new Error(`Invalid giveaway type in fixture: ${type}`);
    }
    const amount = parseMoney(row.amount ?? "");
    if (amount === null || amount <= 0) {
      throw new Error(`Invalid amount in fixture giveaway ${row.giveaway_id}`);
    }
    return {
      giveawayId: row.giveaway_id ?? "",
      orderId: row.order_id ?? "",
      type,
      source: row.source ?? "",
      amount,
      occurredAt: row.occurred_at ?? "",
    };
  });

  return { orders, giveaways };
}
