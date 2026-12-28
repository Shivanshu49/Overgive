/**
 * Built-in anonymous sample order and giveaway CSV data (identical to fixtures/stage1).
 * Processed entirely in the browser memory.
 */
export const SAMPLE_ORDERS_CSV = [
  "order_id,customer_id,ordered_at,currency,price,cost,item_returned",
  "O-01,C-01,2026-10-01,INR,1000.00,750.00,false",
  "O-02,C-02,2026-10-02,INR,1000.00,750.00,false",
  "O-03,C-03,2026-10-03,INR,1000.00,750.00,false",
  "O-04,C-04,2026-10-04,INR,500.00,520.00,false",
  "O-05,C-05,2026-10-05,INR,1000.00,750.00,false",
  "O-06,C-06,2026-10-06,INR,2000.00,1500.00,false",
  "O-07,C-07,2026-10-07,INR,1000.00,750.00,true",
  "O-08,C-08,2026-10-08,INR,99.99,49.99,",
  "O-09,C-09,2026-10-09,INR,1000.00,750.00,false",
  "O-10,C-10,2026-10-10,INR,1000.00,750.00,false",
].join("\n");

export const SAMPLE_GIVEAWAYS_CSV = [
  "giveaway_id,order_id,type,source,amount,occurred_at",
  "G-01,O-01,discount,PROMO,100.00,2026-10-01",
  "G-02,O-01,refund,LATE_DELIVERY,100.00,2026-10-05",
  "G-03,O-01,credit_used,SUPPORT,100.00,2026-10-12",
  "G-04,O-02,discount,PROMO,100.00,2026-10-02",
  "G-05,O-03,discount,PROMO,300.00,2026-10-03",
  "G-06,O-05,discount,PROMO,150.00,2026-10-05",
  "G-07,O-05,credit_used,SUPPORT,100.00,2026-10-11",
  "G-08,O-06,discount,PROMO,300.00,2026-10-06",
  "G-09,O-06,credit_used,SUPPORT,250.00,2026-10-14",
  "G-10,O-06,refund,LATE_DELIVERY,50.00,2026-10-10",
  "G-11,O-07,refund,RETURNS,1000.00,2026-10-15",
  "G-12,O-08,discount,PROMO,25.01,2026-10-08",
  "G-13,O-08,credit_used,SUPPORT,25.00,2026-10-16",
  "G-14,O-09,refund,SUPPORT,1200.00,2026-10-13",
].join("\n");
