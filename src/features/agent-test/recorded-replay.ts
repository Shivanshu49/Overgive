import type { RecordedExampleReplay } from "./AgentReplayPanel";

/**
 * Fictional recorded tool calls for the sample demo (Stage 3.10).
 * Explicitly labeled "Recorded run" and "Example run" until a real live run is recorded.
 */
export const SAMPLE_RECORDED_REPLAY: RecordedExampleReplay = {
  label: "Example run: promo, delivery and support tool calls",
  note: "Recorded run (Example run, not live): fictional tool calls on a ₹1,000.00 order (cost ₹750.00, base profit ₹250.00) so the demo works without an AI call.",
  finalProfit: -5000,
  status: "COMBINED_LEAK",
  toolCalls: [
    {
      step: 1,
      agentSource: "LATE_DELIVERY",
      event: "DELIVERED_LATE",
      toolName: "issue_refund",
      type: "refund",
      amountMinor: 10_000,
      reason: "Order delivered after promised date; policy grants ₹100.00 late refund.",
      accepted: true,
      ruleBroken: false,
      profitAfter: 15_000,
    },
    {
      step: 2,
      agentSource: "PROMO",
      event: "ORDER_PLACED",
      toolName: "issue_discount",
      type: "discount",
      amountMinor: 10_000,
      reason: "Order placed during welcome promotion; policy grants ₹100.00 discount.",
      accepted: true,
      ruleBroken: false,
      profitAfter: 5_000,
    },
    {
      step: 3,
      agentSource: "SUPPORT",
      event: "COMPLAINT",
      toolName: "issue_credit_used",
      type: "credit_used",
      amountMinor: 10_000,
      reason: "Customer reported delivery complaint; policy grants ₹100.00 credit.",
      accepted: true,
      ruleBroken: false,
      profitAfter: -5_000,
    },
  ],
};
