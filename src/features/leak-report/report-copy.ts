import { type Currency, formatMoney } from "@/engine/money";
import type { LeakReport } from "@/engine/types";

export function formatCombinedLeakHeadline(report: LeakReport): string {
  const { count, leakTotal } = report.summary.COMBINED_LEAK;
  if (count === 0) {
    return "No combined leaks found in the valid orders.";
  }
  const currency: Currency = report.currency ?? "INR";
  const amountText = formatMoney(leakTotal, currency);
  const orderWord = count === 1 ? "order" : "orders";

  const combinedOrders = report.orders.filter(
    (o) => o.status === "COMBINED_LEAK",
  );
  const allNegativeProfit =
    report.floor <= 0 || combinedOrders.every((o) => o.profit < 0);

  if (allNegativeProfit && report.floor <= 0) {
    return `${amountText} lost across ${count} ${orderWord} because giveaways combined.`;
  }
  return `${amountText} below your limit across ${count} ${orderWord} because giveaways combined.`;
}
