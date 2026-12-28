import { sanitizeCsvCell } from "@/import/csv-import";

export const ORDERS_TEMPLATE_CSV = [
  "order_id,customer_id,ordered_at,currency,price,cost,item_returned",
  "O-1001,C-01,2026-10-01,INR,1000.00,750.00,false",
  "O-1002,C-02,2026-10-02,INR,1500.00,1100.00,false",
].join("\n");

export const GIVEAWAYS_TEMPLATE_CSV = [
  "giveaway_id,order_id,type,source,amount,occurred_at",
  "G-1001,O-1001,discount,PROMO,100.00,2026-10-01",
  "G-1002,O-1001,refund,LATE_DELIVERY,100.00,2026-10-04",
  "G-1003,O-1001,credit_used,SUPPORT,100.00,2026-10-08",
].join("\n");

export function formatCsvRow(cells: readonly string[]): string {
  return cells
    .map((cell) => {
      const safe = sanitizeCsvCell(cell);
      if (/[",\n\r]/.test(safe)) {
        return `"${safe.replace(/"/g, '""')}"`;
      }
      return safe;
    })
    .join(",");
}

export function triggerCsvDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
