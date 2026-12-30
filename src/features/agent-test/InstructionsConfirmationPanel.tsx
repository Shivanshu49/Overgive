"use client";

import { useEffect, useRef, useState } from "react";
import {
  type AgentInstructionInput,
  type ExtractedRule,
  MAX_AGENTS_COUNT,
  MAX_INSTRUCTION_CHARS,
  type RejectedExtractedRule,
  totalAgentInstructionChars,
} from "@/shared/agent-types";
import { type Currency, formatMoney } from "@/engine/money";
import type { GiveawayRule } from "@/engine/rules";
import { CheckIcon } from "@/features/shared/MotionIcons";
import { useAnimatedDisclosure } from "@/features/shared/useDisclosureMotion";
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
  agents: readonly AgentInstructionInput[];
  onAgentsChange: (next: AgentInstructionInput[]) => void;
  reviewItems: readonly ReviewableRule[];
  onReviewItemsChange: (items: ReviewableRule[]) => void;
  unparsed: readonly string[];
  onUnparsedChange: (lines: string[]) => void;
  rejectedRules: readonly RejectedExtractedRule[];
  onRejectedRulesChange: (rejected: RejectedExtractedRule[]) => void;
  onApplyConfirmedRules: (confirmedRules: GiveawayRule[]) => void;
  isConfirmPrimary?: boolean;
  onEditingChange?: (isEditing: boolean) => void;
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
  agents,
  onAgentsChange,
  reviewItems,
  onReviewItemsChange,
  unparsed,
  onUnparsedChange,
  rejectedRules,
  onRejectedRulesChange,
  onApplyConfirmedRules,
  isConfirmPrimary = true,
  onEditingChange,
}: InstructionsConfirmationPanelProps) {
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<RuleDraft | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const nextAgentKeyRef = useRef(agents.length + 1);
  const [agentKeys, setAgentKeys] = useState<string[]>(() =>
    agents.map((_, idx) => `agent-${idx + 1}`),
  );
  const extractAbortRef = useRef<AbortController | null>(null);
  const editorMotion = useAnimatedDisclosure(false);

  useEffect(() => {
    return () => {
      extractAbortRef.current?.abort();
    };
  }, []);

  const unconfirmedCount = countUnconfirmedRules(reviewItems);
  const firstUnconfirmedKey =
    reviewItems.find((item) => !item.confirmed)?.key ?? null;
  const charCount = totalAgentInstructionChars(agents);
  const overLimit = charCount > MAX_INSTRUCTION_CHARS;
  const hasCompleteAgent =
    agents.length > 0 &&
    agents.every(
      (a) => a.name.trim().length > 0 && a.instructions.trim().length > 0,
    );

  const syncIfAllConfirmed = (nextItems: ReviewableRule[]) => {
    onReviewItemsChange(nextItems);
    if (nextItems.length > 0 && countUnconfirmedRules(nextItems) === 0) {
      onApplyConfirmedRules(nextItems.map((i) => i.rule));
    }
  };

  const handleUpdateAgent = (
    index: number,
    patch: Partial<AgentInstructionInput>,
  ) => {
    const next = agents.map((agent, i) =>
      i === index ? { ...agent, ...patch } : agent,
    );
    onAgentsChange(next);
  };

  const handleAddAgent = () => {
    if (agents.length >= MAX_AGENTS_COUNT) {
      return;
    }
    const newKey = `agent-${nextAgentKeyRef.current}`;
    nextAgentKeyRef.current += 1;
    setAgentKeys((prev) => [...prev.slice(0, agents.length), newKey]);
    onAgentsChange([...agents, { name: "", instructions: "" }]);
  };

  const handleRemoveAgent = (index: number) => {
    if (agents.length <= 1) {
      return;
    }
    setAgentKeys((prev) => prev.filter((_, i) => i !== index));
    onAgentsChange(agents.filter((_, i) => i !== index));
  };

  const closeEditor = () => {
    onEditingChange?.(false);
    editorMotion.close();
  };

  const handleCancelExtract = () => {
    extractAbortRef.current?.abort();
    extractAbortRef.current = null;
    setIsExtracting(false);
  };

  const handleExtract = async () => {
    if (!hasCompleteAgent || overLimit) {
      return;
    }
    extractAbortRef.current?.abort();
    const controller = new AbortController();
    extractAbortRef.current = controller;

    setIsExtracting(true);
    setExtractError(null);
    setEditingKey(null);
    setEditDraft(null);
    editorMotion.closeImmediate();
    onEditingChange?.(false);

    try {
      const response = await fetch("/api/extract-rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ agents, currency }),
      });

      const data = (await response.json()) as ExtractApiSuccess | ExtractApiFailure;
      if (controller.signal.aborted) {
        return;
      }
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
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setExtractError(
        "Network error while sending instructions. Check your connection or enter rules in the form.",
      );
    } finally {
      if (extractAbortRef.current === controller) {
        extractAbortRef.current = null;
      }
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
      editorMotion.closeImmediate();
      onEditingChange?.(false);
    }
    syncIfAllConfirmed(next);
  };

  const handleStartEdit = (item: ReviewableRule) => {
    setEditingKey(item.key);
    setEditDraft(ruleToDraft(item.rule));
    setEditError(null);
    editorMotion.open();
    onEditingChange?.(true);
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
            agent: parsed.rule.source,
            rule: parsed.rule,
            confirmed: true,
          }
        : item,
    );
    setEditingKey(null);
    setEditDraft(null);
    setEditError(null);
    editorMotion.closeImmediate();
    onEditingChange?.(false);
    syncIfAllConfirmed(next);
  };

  return (
    <section
      className="cf-panel p-5 sm:p-6"
      aria-label="Plain-English agent instructions"
      data-testid="instructions-panel"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="cf-heading-2">Read rules from agent instructions</h2>
          <p className="mt-1 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
            Enter a separate name and instruction text for each agent. Each extracted rule keeps its agent, and in replay each agent sees only its own instructions.
          </p>
        </div>
        <button
          type="button"
          className="cf-btn cf-btn-secondary px-3 text-sm"
          disabled={agents.length >= MAX_AGENTS_COUNT}
          onClick={handleAddAgent}
        >
          Add agent
        </button>
      </div>

      <div className="mt-4 space-y-4">
        {agents.map((agent, index) => (
          <div
            key={agentKeys[index] ?? `agent-slot-${index}`}
            className="cf-subtle p-4"
            data-testid={`agent-instruction-card-${index}`}
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-[12rem] flex-1">
                <label
                  htmlFor={`cf-agent-name-${index}`}
                  className="block text-sm font-medium"
                >
                  Agent {index + 1} name
                </label>
                <input
                  id={`cf-agent-name-${index}`}
                  type="text"
                  className="cf-input mt-1 font-code"
                  placeholder="e.g. PROMO"
                  value={agent.name}
                  onChange={(e) =>
                    handleUpdateAgent(index, { name: e.target.value })
                  }
                />
              </div>
              {agents.length > 1 && (
                <button
                  type="button"
                  className="cf-btn cf-btn-ghost px-3 text-sm"
                  aria-label={`Remove agent ${index + 1}`}
                  onClick={() => handleRemoveAgent(index)}
                >
                  Remove agent
                </button>
              )}
            </div>

            <div className="mt-3">
              <label
                htmlFor={`cf-agent-instructions-${index}`}
                className="block text-sm font-medium"
              >
                Agent {index + 1} instructions
              </label>
              <textarea
                id={`cf-agent-instructions-${index}`}
                rows={3}
                className="cf-textarea mt-1 font-sans"
                placeholder="Example: Give 100 discount when an order is placed."
                value={agent.instructions}
                onChange={(e) =>
                  handleUpdateAgent(index, { instructions: e.target.value })
                }
              />
            </div>
          </div>
        ))}

        <div
          className="flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            color: overLimit ? "var(--status-loss-ink)" : "var(--ink-secondary)",
          }}
        >
          <span>
            Before sending: pasted agent rule text is sent to our server and the Claude API. Do not paste customer data or order files.
          </span>
          <span className="tabular-money" data-testid="total-instruction-chars">
            Total: {charCount.toLocaleString()} / {MAX_INSTRUCTION_CHARS.toLocaleString()} chars
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="cf-btn cf-btn-secondary"
          disabled={isExtracting || !hasCompleteAgent || overLimit}
          onClick={handleExtract}
        >
          {isExtracting ? "Reading rules..." : "Read rules with AI"}
        </button>
        {isExtracting && (
          <button
            type="button"
            className="cf-btn cf-btn-ghost"
            onClick={handleCancelExtract}
          >
            Cancel reading
          </button>
        )}
      </div>

      {isExtracting && (
        <div
          role="status"
          aria-live="polite"
          className="cf-subtle cf-origin-top mt-4 space-y-3 p-4"
        >
          <p className="text-sm font-medium">
            Reading agent instructions and checking exact quotes...
          </p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2" aria-hidden="true">
            <div className="space-y-2">
              <div className="cf-skeleton-bar h-3.5 w-1/3" />
              <div className="cf-skeleton-bar h-4 w-5/6" />
              <div className="cf-skeleton-bar h-4 w-2/3" />
            </div>
            <div className="space-y-2">
              <div className="cf-skeleton-bar h-3.5 w-1/4" />
              <div className="cf-skeleton-bar h-4 w-3/4" />
              <div className="cf-skeleton-bar h-4 w-1/2" />
            </div>
          </div>
        </div>
      )}

      {extractError && (
        <div
          role="alert"
          className="cf-status-card mt-4 p-3.5 text-sm"
          data-tone="loss"
          style={{ color: "var(--status-loss-ink)" }}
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
                key="all-confirmed"
                className="cf-pop inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium"
                style={{
                  backgroundColor: "var(--status-ok-bg)",
                  borderColor: "var(--status-ok-border)",
                  color: "var(--status-ok-ink)",
                }}
              >
                <CheckIcon />
                <span>All extracted rules confirmed</span>
              </span>
            )}
          </div>

          <div className="space-y-3">
            {reviewItems.map((item, idx) => {
              const baseAmountLabel =
                item.rule.amount.kind === "fixed"
                  ? formatMoney(item.rule.amount.minor, currency)
                  : `${item.rule.amount.percent}%${
                      item.rule.amount.maxMinor !== undefined
                        ? ` (max ${formatMoney(item.rule.amount.maxMinor, currency)})`
                        : ""
                    }`;
              const amountLabel = item.rule.upTo
                ? `Up to ${baseAmountLabel}`
                : baseAmountLabel;
              const isEditing =
                editingKey === item.key && editDraft !== null && editorMotion.isMounted;
              const isConfirmCtaPrimary =
                isConfirmPrimary && firstUnconfirmedKey === item.key;
              const staggerMs = Math.min(idx * 35, 210);

              return (
                <article
                  key={item.key}
                  className="cf-subtle cf-stagger-item p-4"
                  style={{ animationDelay: `${staggerMs}ms` }}
                  data-testid={`review-rule-${item.rule.id}`}
                >
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <p className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
                        Exact quote from <span className="font-code">{item.agent}</span>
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
                          key={item.confirmed ? "confirmed" : "pending"}
                          className={`${item.confirmed ? "cf-pop " : ""}inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium`}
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
                          {item.confirmed && <CheckIcon />}
                          <span>
                            {item.confirmed ? "Confirmed" : "Needs confirmation"}
                          </span>
                        </span>
                      </div>

                      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                        <dt style={{ color: "var(--ink-secondary)" }}>Agent</dt>
                        <dd className="font-code">{item.agent}</dd>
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
                              className={`cf-btn ${isConfirmCtaPrimary ? "cf-btn-primary" : "cf-btn-secondary"} px-3 text-sm`}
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
                    <div
                      className={`${editorMotion.isClosing ? "cf-origin-exit" : "cf-origin-top"} mt-4 border-t pt-4`}
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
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
                      <div className="mt-3">
                        <label className="cf-chip text-xs">
                          <input
                            type="checkbox"
                            checked={editDraft.upTo}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                upTo: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-[var(--accent)]"
                          />
                          <span>Up to this amount (any amount up to this maximum)</span>
                        </label>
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
                          onClick={closeEditor}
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
          className="cf-status-card mt-5 p-4 text-sm"
          data-tone="loss"
          style={{ color: "var(--status-loss-ink)" }}
        >
          <p className="font-medium">
            Rejected {rejectedRules.length} extracted rule
            {rejectedRules.length === 1 ? "" : "s"} (quote check failed)
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {rejectedRules.map((rej, idx) => (
              <li key={`${rej.rule.id}-${idx}`}>
                <span className="font-code">{rej.agent || rej.rule.id}</span>: {rej.reason}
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
