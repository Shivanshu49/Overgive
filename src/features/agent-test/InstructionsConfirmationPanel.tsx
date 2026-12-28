"use client";

import { useState } from "react";
import type { ExtractedRule } from "@/ai/extraction-schema";
import { MAX_INSTRUCTION_CHARS } from "@/ai/extraction-schema";
import type { RejectedExtractedRule } from "@/ai/quote-check";
import { type Currency, formatMoney } from "@/engine/money";
import type { GiveawayRule } from "@/engine/rules";
import {
  type RuleDraft,
  parseRuleDraft,
  ruleToDraft,
} from "./rule-draft";
import {
  type ReviewableRule,
  countUnconfirmedRules,
  toReviewableRules,
} from "./review-state";

export interface InstructionsConfirmationPanelProps {
  currency: Currency;
  instructions: string;
  onInstructionsChange: (next: string) => void;
  reviewItems: readonly ReviewableRule[];
  onReviewItemsChange: (items: ReviewableRule[]) => void;
  unparsed: readonly string[];
  onUnparsedChange: (lines: string[]) => void;
  rejectedRules: readonly RejectedExtractedRule[];
  onRejectedRulesChange: (rejected: RejectedExtractedRule[]) => void;
  onApplyConfirmedRules: (confirmedRules: GiveawayRule[]) => void;
}

interface ExtractApiSuccess {
  ok: true;
  requestId: string;
  tokenCount: number;
  rules: ExtractedRule[];
  rejectedRules: RejectedExtractedRule[];
  unparsed: string[];
}

interface ExtractApiFailure {
  ok: false;
  error: string;
  code?: string;
}

export function InstructionsConfirmationPanel({
  currency,
  instructions,
  onInstructionsChange,
  reviewItems,
  onReviewItemsChange,
  unparsed,
  onUnparsedChange,
  rejectedRules,
  onRejectedRulesChange,
  onApplyConfirmedRules,
}: InstructionsConfirmationPanelProps) {
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<RuleDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const unconfirmedCount = countUnconfirmedRules(reviewItems);
  const charCount = instructions.length;
  const overLimit = charCount > MAX_INSTRUCTION_CHARS;

  const syncIfAllConfirmed = (nextItems: ReviewableRule[]) => {
    onReviewItemsChange(nextItems);
    if (nextItems.length > 0 && countUnconfirmedRules(nextItems) === 0) {
      onApplyConfirmedRules(nextItems.map((i) => i.rule));
    }
  };

  const handleExtract = async () => {
    if (!instructions.trim() || overLimit) {
      return;
    }
    setIsExtracting(true);
    setExtractError(null);
    setEditingKey(null);
    setEditDraft(null);

    try {
      const response = await fetch("/api/extract-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions, currency }),
      });

      const data = (await response.json()) as ExtractApiSuccess | ExtractApiFailure;
      if (!response.ok || !data.ok) {
        setExtractError(
          !data.ok && data.error
            ? data.error
            : "Could not read rules from these instructions. Try again or enter rules in the form.",
        );
        return;
      }

      const nextReview = toReviewableRules(data.rules);
      onReviewItemsChange(nextReview);
      onUnparsedChange(data.unparsed);
      onRejectedRulesChange(data.rejectedRules);
    } catch {
      setExtractError(
        "Network error while sending instructions. Check your connection or enter rules in the form.",
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleConfirm = (key: string) => {
    const next = reviewItems.map((item) =>
      item.key === key ? { ...item, confirmed: true } : item,
    );
    syncIfAllConfirmed(next);
  };

  const handleRemove = (key: string) => {
    const next = reviewItems.filter((item) => item.key !== key);
    if (editingKey === key) {
      setEditingKey(null);
      setEditDraft(null);
    }
    syncIfAllConfirmed(next);
  };

  const handleStartEdit = (item: ReviewableRule) => {
    setEditingKey(item.key);
    setEditDraft(ruleToDraft(item.rule));
    setEditError(null);
  };

  const handleSaveEdit = (key: string) => {
    if (!editDraft) {
      return;
    }
    const existingIds = reviewItems
      .filter((r) => r.key !== key)
      .map((r) => r.rule.id);
    const parsed = parseRuleDraft(editDraft, existingIds, null);
    if (!parsed.ok) {
      setEditError(parsed.error);
      return;
    }

    const next = reviewItems.map((item) =>
      item.key === key
        ? {
            ...item,
            rule: parsed.rule,
            confirmed: true,
          }
        : item,
    );
    setEditingKey(null);
    setEditDraft(null);
    setEditError(null);
    syncIfAllConfirmed(next);
  };

  return (
    <section
      className="cf-panel p-5 sm:p-6"
      aria-label="Plain-English agent instructions"
      data-testid="instructions-panel"
    >
      <h2 className="text-lg font-semibold">Read rules from agent instructions</h2>
      <p className="mt-1 text-sm" style={{ color: "var(--ink-secondary)" }}>
        Paste instructions for your promo, delivery or support agents. Crossfire extracts candidate rules with exact quotes for you to confirm.
      </p>

      <div className="mt-4">
        <label htmlFor="cf-instructions" className="block text-sm font-medium">
          Agent instructions
        </label>
        <textarea
          id="cf-instructions"
          rows={5}
          className="cf-textarea mt-1 font-sans"
          placeholder="Example:&#10;Promo agent: Give 100 discount when an order is placed.&#10;Delivery agent: Refund 100 if delivery is late.&#10;Support agent: Give up to 100 credit for loyal customers on complaints."
          value={instructions}
          onChange={(e) => onInstructionsChange(e.target.value)}
        />
        <div
          className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ color: overLimit ? "var(--status-loss-ink)" : "var(--ink-secondary)" }}
        >
          <span>
            Before sending: pasted agent rule text is sent to our server and the Claude API. Do not paste customer data or order files.
          </span>
          <span className="tabular-money">
            {charCount.toLocaleString()} / {MAX_INSTRUCTION_CHARS.toLocaleString()} chars
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="cf-btn cf-btn-secondary"
          disabled={isExtracting || !instructions.trim() || overLimit}
          onClick={handleExtract}
        >
          {isExtracting ? "Reading rules..." : "Read rules with AI"}
        </button>
      </div>

      {extractError && (
        <div
          role="alert"
          className="mt-4 rounded-md border p-3 text-sm"
          style={{
            backgroundColor: "var(--status-loss-bg)",
            borderColor: "var(--status-loss-border)",
            color: "var(--status-loss-ink)",
          }}
        >
          {extractError}
        </div>
      )}

      {reviewItems.length > 0 && (
        <div className="mt-6 space-y-4" data-testid="confirmation-section">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">
              Confirm extracted rules ({reviewItems.length - unconfirmedCount} of{" "}
              {reviewItems.length} confirmed)
            </h3>
            {unconfirmedCount > 0 ? (
              <span
                className="rounded border px-2.5 py-1 text-xs font-medium"
                style={{
                  backgroundColor: "var(--status-warn-bg)",
                  borderColor: "var(--status-warn-border)",
                  color: "var(--status-warn-ink)",
                }}
              >
                {unconfirmedCount} unconfirmed — search blocked until confirmed
              </span>
            ) : (
              <span
                className="rounded border px-2.5 py-1 text-xs font-medium"
                style={{
                  backgroundColor: "var(--status-ok-bg)",
                  borderColor: "var(--status-ok-border)",
                  color: "var(--status-ok-ink)",
                }}
              >
                All extracted rules confirmed
              </span>
            )}
          </div>

          <div className="space-y-3">
            {reviewItems.map((item) => {
              const amountLabel =
                item.rule.amount.kind === "fixed"
                  ? formatMoney(item.rule.amount.minor, currency)
                  : `${item.rule.amount.percent}%${
                      item.rule.amount.maxMinor !== undefined
                        ? ` (max ${formatMoney(item.rule.amount.maxMinor, currency)})`
                        : ""
                    }`;
              const isEditing = editingKey === item.key && editDraft !== null;

              return (
                <article
                  key={item.key}
                  className="cf-subtle p-4"
                  data-testid={`review-rule-${item.rule.id}`}
                >
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <p className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                        Exact quote from instructions
                      </p>
                      <blockquote
                        className="mt-1 border-l-2 pl-3 text-sm"
                        style={{ borderColor: "var(--accent)" }}
                      >
                        &ldquo;{item.quote}&rdquo;
                      </blockquote>
                      {item.notes && (
                        <p className="mt-2 text-xs" style={{ color: "var(--status-warn-ink)" }}>
                          Ambiguity note: {item.notes}
                        </p>
                      )}
                      {item.readings.length >= 2 && (
                        <p className="mt-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
                          Unclear rule: {item.readings.length} possible readings will be checked separately.
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-code text-sm font-semibold">{item.rule.id}</p>
                        <span
                          className="rounded border px-2 py-0.5 text-xs font-medium"
                          style={
                            item.confirmed
                              ? {
                                  backgroundColor: "var(--status-ok-bg)",
                                  borderColor: "var(--status-ok-border)",
                                  color: "var(--status-ok-ink)",
                                }
                              : {
                                  backgroundColor: "var(--status-warn-bg)",
                                  borderColor: "var(--status-warn-border)",
                                  color: "var(--status-warn-ink)",
                                }
                          }
                        >
                          {item.confirmed ? "Confirmed" : "Needs confirmation"}
                        </span>
                      </div>

                      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                        <dt style={{ color: "var(--ink-secondary)" }}>Source</dt>
                        <dd>{item.rule.source}</dd>
                        <dt style={{ color: "var(--ink-secondary)" }}>Type</dt>
                        <dd>{item.rule.type}</dd>
                        <dt style={{ color: "var(--ink-secondary)" }}>Amount</dt>
                        <dd className="tabular-money text-left">{amountLabel}</dd>
                        <dt style={{ color: "var(--ink-secondary)" }}>Event</dt>
                        <dd className="font-code">{item.rule.event}</dd>
                        <dt style={{ color: "var(--ink-secondary)" }}>Max uses</dt>
                        <dd>{item.rule.maxUses}</dd>
                      </dl>

                      {!isEditing && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {!item.confirmed && (
                            <button
                              type="button"
                              className="cf-btn cf-btn-primary px-3 text-sm"
                              onClick={() => handleConfirm(item.key)}
                            >
                              Confirm rule
                            </button>
                          )}
                          <button
                            type="button"
                            className="cf-btn cf-btn-secondary px-3 text-sm"
                            onClick={() => handleStartEdit(item)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="cf-btn cf-btn-danger px-3 text-sm"
                            onClick={() => handleRemove(item.key)}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {isEditing && editDraft && (
                    <div className="mt-4 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-medium">
                            Rule ID
                            <input
                              type="text"
                              className="cf-input mt-1 font-code"
                              value={editDraft.id}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, id: e.target.value })
                              }
                            />
                          </label>
                        </div>
                        <div>
                          <label className="block text-xs font-medium">
                            Fixed amount ({currency})
                            <input
                              type="text"
                              inputMode="decimal"
                              className="cf-input mt-1 tabular-money"
                              value={editDraft.fixedAmountText}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  amountKind: "fixed",
                                  fixedAmountText: e.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                        <div>
                          <label className="block text-xs font-medium">
                            Max uses (1 to 10)
                            <input
                              type="number"
                              min={1}
                              max={10}
                              className="cf-input mt-1 tabular-money"
                              value={editDraft.maxUsesText}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  maxUsesText: e.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                      </div>
                      {editError && (
                        <p className="mt-2 text-xs" style={{ color: "var(--status-loss-ink)" }}>
                          {editError}
                        </p>
                      )}
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          className="cf-btn cf-btn-primary px-3 text-sm"
                          onClick={() => handleSaveEdit(item.key)}
                        >
                          Save and confirm
                        </button>
                        <button
                          type="button"
                          className="cf-btn cf-btn-secondary px-3 text-sm"
                          onClick={() => {
                            setEditingKey(null);
                            setEditDraft(null);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {rejectedRules.length > 0 && (
        <div
          className="mt-5 rounded-md border p-4 text-sm"
          style={{
            backgroundColor: "var(--status-loss-bg)",
            borderColor: "var(--status-loss-border)",
            color: "var(--status-loss-ink)",
          }}
        >
          <p className="font-medium">
            Rejected {rejectedRules.length} extracted rule
            {rejectedRules.length === 1 ? "" : "s"} (quote check failed)
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {rejectedRules.map((rej, idx) => (
              <li key={`${rej.rule.id}-${idx}`}>
                <span className="font-code">{rej.rule.id}</span>: {rej.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {unparsed.length > 0 && (
        <div className="cf-subtle mt-5 p-4" data-testid="unparsed-text-section">
          <h3 className="text-sm font-semibold">
            Unparsed text ({unparsed.length} line{unparsed.length === 1 ? "" : "s"})
          </h3>
          <p className="mt-0.5 text-xs" style={{ color: "var(--ink-secondary)" }}>
            Review these lines to make sure no giveaway rule was missed.
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {unparsed.map((line, idx) => (
              <li key={`${idx}-${line.slice(0, 16)}`}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
