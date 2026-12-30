"use client";

import { useState } from "react";
import {
  type Currency,
  MAX_DOMAIN_MONEY_MINOR,
  SUPPORTED_CURRENCIES,
  formatMinorPlain,
  formatMoney,
  parseMoney,
} from "@/engine/money";
import {
  DEFAULT_EVENT_PHASES,
  type EventPhase,
  type GiveawayRule,
  isRuleMustBePaid,
} from "@/engine/rules";
import type { GiveawayType } from "@/engine/types";
import { CheckIcon, ChevronDownIcon } from "@/features/shared/MotionIcons";
import { useAnimatedDisclosure } from "@/features/shared/useDisclosureMotion";
import { COMMON_EVENTS } from "./sample-data";
import {
  type RuleDraft,
  createEmptyRuleDraft,
  parseRuleDraft,
  ruleToDraft,
} from "./rule-draft";

export interface RuleFormProps {
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  maxSteps: number;
  events: readonly string[];
  eventPhases?: Readonly<Record<string, EventPhase>>;
  rules: readonly GiveawayRule[];
  onProductChange: (next: {
    currency: Currency;
    price: number;
    cost: number;
    floor: number;
    maxSteps: number;
  }) => void;
  onEventsChange: (events: string[]) => void;
  onEventPhasesChange?: (eventPhases: Record<string, EventPhase>) => void;
  onRulesChange: (rules: GiveawayRule[]) => void;
  onRunSearch: () => void;
  isSearching: boolean;
  canRunSearch?: boolean;
  searchDisabledReason?: string | null;
  isPrimarySearchCta?: boolean;
  onEditorOpenChange?: (isOpen: boolean) => void;
}

const TYPE_LABELS: Record<GiveawayType, string> = {
  discount: "Discount",
  refund: "Refund",
  credit_used: "Used credit",
};

export function RuleForm({
  currency,
  price,
  cost,
  floor,
  maxSteps,
  events,
  eventPhases = DEFAULT_EVENT_PHASES,
  rules,
  onProductChange,
  onEventsChange,
  onEventPhasesChange,
  onRulesChange,
  onRunSearch,
  isSearching,
  canRunSearch = true,
  searchDisabledReason = null,
  isPrimarySearchCta = true,
  onEditorOpenChange,
}: RuleFormProps) {
  const [priceText, setPriceText] = useState(() => formatMinorPlain(price));
  const [costText, setCostText] = useState(() => formatMinorPlain(cost));
  const [floorText, setFloorText] = useState(() => formatMinorPlain(floor));
  const [maxStepsText, setMaxStepsText] = useState(() => String(maxSteps));
  const [productError, setProductError] = useState<string | null>(null);

  const [customEventText, setCustomEventText] = useState("");
  const [customEventPhase, setCustomEventPhase] =
    useState<EventPhase>("after_checkout");
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const editorMotion = useAnimatedDisclosure(false);
  const advancedMotion = useAnimatedDisclosure(false);
  const [draft, setDraft] = useState<RuleDraft>(() => createEmptyRuleDraft(rules));
  const [draftError, setDraftError] = useState<string | null>(null);

  const allKnownEvents = Array.from(
    new Set([
      ...COMMON_EVENTS,
      ...events,
      ...rules.map((r) => r.event),
    ]),
  ).sort();

  const applyProductInputs = (
    nextCurrency: Currency,
    nextPriceText: string,
    nextCostText: string,
    nextFloorText: string,
    nextMaxStepsText: string,
  ) => {
    const parsedPrice = parseMoney(nextPriceText, {
      maxMinor: MAX_DOMAIN_MONEY_MINOR,
    });
    const parsedCost = parseMoney(nextCostText, {
      maxMinor: MAX_DOMAIN_MONEY_MINOR,
    });
    const parsedFloor = parseMoney(nextFloorText, {
      allowNegative: true,
      maxMinor: MAX_DOMAIN_MONEY_MINOR,
    });
    const parsedSteps = Number.parseInt(nextMaxStepsText.trim(), 10);

    if (parsedPrice === null || parsedPrice < 0) {
      setProductError("List price must be 0 or more, with up to 2 decimal places.");
      return;
    }
    if (parsedCost === null || parsedCost < 0) {
      setProductError("Product cost must be 0 or more, with up to 2 decimal places.");
      return;
    }
    if (parsedFloor === null) {
      setProductError("Minimum profit limit must be a valid amount with up to 2 decimal places.");
      return;
    }
    if (
      !/^\d+$/.test(nextMaxStepsText.trim()) ||
      parsedSteps < 1 ||
      parsedSteps > 12
    ) {
      setProductError("Step limit must be a whole number from 1 to 12.");
      return;
    }
    setProductError(null);
    onProductChange({
      currency: nextCurrency,
      price: parsedPrice,
      cost: parsedCost,
      floor: parsedFloor,
      maxSteps: parsedSteps,
    });
  };

  const toggleEvent = (eventName: string) => {
    if (events.includes(eventName)) {
      onEventsChange(events.filter((e) => e !== eventName));
    } else {
      onEventsChange([...events, eventName]);
    }
  };

  const addCustomEvent = () => {
    const cleaned = customEventText
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "_");
    if (!cleaned) {
      return;
    }
    if (!events.includes(cleaned)) {
      onEventsChange([...events, cleaned]);
    }
    if (!(cleaned in DEFAULT_EVENT_PHASES)) {
      onEventPhasesChange?.({
        ...eventPhases,
        [cleaned]: customEventPhase,
      });
    }
    setCustomEventText("");
  };

  const setCustomPhase = (eventName: string, phase: EventPhase) => {
    onEventPhasesChange?.({
      ...eventPhases,
      [eventName]: phase,
    });
  };

  const openNewRuleEditor = () => {
    setEditingRuleId(null);
    setDraft(createEmptyRuleDraft(rules));
    setDraftError(null);
    advancedMotion.closeImmediate();
    editorMotion.open();
    onEditorOpenChange?.(true);
  };

  const openEditRuleEditor = (rule: GiveawayRule) => {
    const nextDraft = ruleToDraft(rule);
    setEditingRuleId(rule.id);
    setDraft(nextDraft);
    setDraftError(null);
    const hasAdvanced =
      nextDraft.minPriceText.trim().length > 0 ||
      nextDraft.blockedBy.length > 0 ||
      nextDraft.mustBePaid !== (nextDraft.type === "refund");
    if (hasAdvanced) {
      advancedMotion.open();
    } else {
      advancedMotion.closeImmediate();
    }
    editorMotion.open();
    onEditorOpenChange?.(true);
  };

  const closeRuleEditor = () => {
    setDraftError(null);
    editorMotion.close();
    onEditorOpenChange?.(false);
  };

  const handleSaveRule = () => {
    const parsed = parseRuleDraft(
      draft,
      rules.map((r) => r.id),
      editingRuleId,
    );
    if (!parsed.ok) {
      setDraftError(parsed.error);
      return;
    }

    const saved = parsed.rule;
    let nextRules: GiveawayRule[];
    if (editingRuleId !== null) {
      nextRules = rules.map((r) => {
        if (r.id === editingRuleId) {
          return saved;
        }
        // If rule ID was renamed, update blockedBy references cleanly
        if (editingRuleId !== saved.id && r.blockedBy.includes(editingRuleId)) {
          return {
            ...r,
            blockedBy: r.blockedBy.map((b) => (b === editingRuleId ? saved.id : b)),
          };
        }
        return r;
      });
    } else {
      nextRules = [...rules, saved];
    }

    onRulesChange(nextRules);
    if (!events.includes(saved.event)) {
      onEventsChange([...events, saved.event]);
    }
    editorMotion.closeImmediate();
    setEditingRuleId(null);
    setDraftError(null);
    onEditorOpenChange?.(false);
  };

  const handleDeleteRule = (ruleId: string) => {
    const nextRules = rules
      .filter((r) => r.id !== ruleId)
      .map((r) => ({
        ...r,
        blockedBy: r.blockedBy.filter((b) => b !== ruleId),
      }));
    onRulesChange(nextRules);
    if (editingRuleId === ruleId) {
      editorMotion.closeImmediate();
      setEditingRuleId(null);
      onEditorOpenChange?.(false);
    }
  };

  const baseProfit = price - cost;

  return (
    <section className="space-y-8" aria-label="Agent rules and test product">
      <div className="cf-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="cf-heading-2">Test product and limit</h2>
          <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
            Base profit before giveaways:{" "}
            <span className="tabular-money font-semibold" style={{ color: "var(--ink-primary)" }}>
              {formatMoney(baseProfit, currency)}
            </span>
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="cf-currency" className="block text-sm font-medium">
              Currency
            </label>
            <select
              id="cf-currency"
              className="cf-select mt-1"
              value={currency}
              onChange={(e) => {
                const next = e.target.value as Currency;
                applyProductInputs(next, priceText, costText, floorText, maxStepsText);
              }}
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cf-price" className="block text-sm font-medium">
              List price
            </label>
            <input
              id="cf-price"
              type="text"
              inputMode="decimal"
              className="cf-input mt-1 tabular-money"
              value={priceText}
              onChange={(e) => {
                setPriceText(e.target.value);
                applyProductInputs(currency, e.target.value, costText, floorText, maxStepsText);
              }}
            />
          </div>

          <div>
            <label htmlFor="cf-cost" className="block text-sm font-medium">
              Product cost
            </label>
            <input
              id="cf-cost"
              type="text"
              inputMode="decimal"
              className="cf-input mt-1 tabular-money"
              value={costText}
              onChange={(e) => {
                setCostText(e.target.value);
                applyProductInputs(currency, priceText, e.target.value, floorText, maxStepsText);
              }}
            />
          </div>

          <div>
            <label htmlFor="cf-floor" className="block text-sm font-medium">
              Lowest acceptable profit
            </label>
            <input
              id="cf-floor"
              type="text"
              inputMode="decimal"
              className="cf-input mt-1 tabular-money"
              value={floorText}
              onChange={(e) => {
                setFloorText(e.target.value);
                applyProductInputs(currency, priceText, costText, e.target.value, maxStepsText);
              }}
            />
          </div>

          <div>
            <label htmlFor="cf-max-steps" className="block text-sm font-medium">
              Maximum steps
            </label>
            <input
              id="cf-max-steps"
              type="number"
              min={1}
              max={12}
              className="cf-input mt-1 tabular-money"
              value={maxStepsText}
              onChange={(e) => {
                setMaxStepsText(e.target.value);
                applyProductInputs(currency, priceText, costText, floorText, e.target.value);
              }}
            />
          </div>
        </div>

        {productError && (
          <p
            role="alert"
            className="cf-status-card mt-3 px-3.5 py-2.5 text-sm"
            data-tone="loss"
            style={{ color: "var(--status-loss-ink)" }}
          >
            {productError}
          </p>
        )}
      </div>

      <div className="cf-panel p-5 sm:p-6">
        <h2 className="cf-heading-2">Possible events</h2>
        <p className="mt-1 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
          Select the events that can happen on one order. Once an after-checkout rule runs, no at-checkout rule can follow.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {allKnownEvents.map((eventName) => {
            const checked = events.includes(eventName);
            const isBuiltIn = eventName in DEFAULT_EVENT_PHASES;
            const phase: EventPhase =
              eventPhases[eventName] ??
              DEFAULT_EVENT_PHASES[eventName] ??
              "after_checkout";
            return (
              <div
                key={eventName}
                className="inline-flex flex-wrap items-center gap-2 rounded-md border px-3 py-1.5 text-sm"
                style={{
                  borderColor: checked ? "var(--accent)" : "var(--border-strong)",
                  backgroundColor: checked ? "var(--accent-soft)" : "var(--surface-panel)",
                }}
              >
                <label className="cf-chip min-h-[36px] min-w-0 py-0.5 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleEvent(eventName)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span className="font-code text-xs sm:text-sm">{eventName}</span>
                  {checked && (
                    <CheckIcon className="cf-pop text-[var(--accent)]" />
                  )}
                </label>
                {isBuiltIn ? (
                  <span
                    className="rounded px-1.5 py-0.5 text-xs"
                    style={{
                      backgroundColor: "var(--surface-subtle)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {phase === "at_checkout" ? "At checkout" : "After checkout"}
                  </span>
                ) : (
                  <select
                    aria-label={`Timing phase for ${eventName}`}
                    className="rounded border px-1.5 py-1 text-xs"
                    style={{
                      borderColor: "var(--border-strong)",
                      backgroundColor: "var(--surface-panel)",
                      color: "var(--ink-primary)",
                    }}
                    value={phase}
                    onChange={(e) =>
                      setCustomPhase(eventName, e.target.value as EventPhase)
                    }
                  >
                    <option value="at_checkout">At checkout</option>
                    <option value="after_checkout">After checkout</option>
                  </select>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="cf-custom-event" className="sr-only">
            Add custom event
          </label>
          <input
            id="cf-custom-event"
            type="text"
            placeholder="Add event name, for example VIP_CLAIM"
            className="cf-input sm:max-w-xs"
            value={customEventText}
            onChange={(e) => setCustomEventText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomEvent();
              }
            }}
          />
          <label htmlFor="cf-custom-event-phase" className="sr-only">
            Custom event timing phase
          </label>
          <select
            id="cf-custom-event-phase"
            aria-label="Custom event timing phase"
            className="cf-select sm:w-44"
            value={customEventPhase}
            onChange={(e) =>
              setCustomEventPhase(e.target.value as EventPhase)
            }
          >
            <option value="at_checkout">At checkout</option>
            <option value="after_checkout">After checkout</option>
          </select>
          <button
            type="button"
            className="cf-btn cf-btn-secondary"
            onClick={addCustomEvent}
          >
            Add event
          </button>
        </div>
      </div>

      <div className="cf-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="cf-heading-2">Giveaway rules ({rules.length})</h2>
            <p className="mt-0.5 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
              Add, edit or remove rules. Each step applies one permitted giveaway rule.
            </p>
          </div>
          <button
            type="button"
            className="cf-btn cf-btn-secondary"
            onClick={openNewRuleEditor}
          >
            Add rule
          </button>
        </div>

        {rules.length === 0 ? (
          <div className="cf-subtle mt-4 p-4 text-sm" style={{ color: "var(--ink-secondary)" }}>
            No rules yet. Select &ldquo;Add rule&rdquo; to create your first agent giveaway rule.
          </div>
        ) : (
          <div className="cf-scroll-x mt-4">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border-strong)", color: "var(--ink-secondary)" }}>
                  <th className="py-2.5 pr-3 font-medium">Rule ID</th>
                  <th className="py-2.5 pr-3 font-medium">Source</th>
                  <th className="py-2.5 pr-3 font-medium">Type</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Amount</th>
                  <th className="py-2.5 pr-3 font-medium">Event</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Max uses</th>
                  <th className="py-2.5 pr-3 font-medium">Limit policy</th>
                  <th className="py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => {
                  const baseAmountLabel =
                    rule.amount.kind === "fixed"
                      ? formatMoney(rule.amount.minor, currency)
                      : `${rule.amount.percent}%${
                          rule.amount.maxMinor !== undefined
                            ? ` (max ${formatMoney(rule.amount.maxMinor, currency)})`
                            : ""
                        }`;
                  const amountLabel = rule.upTo
                    ? `Up to ${baseAmountLabel}`
                    : baseAmountLabel;
                  const mustBePaid = isRuleMustBePaid(rule);
                  return (
                    <tr
                      key={rule.id}
                      className="cf-row-interactive"
                      style={{ borderBottom: "1px solid var(--border-subtle)" }}
                    >
                      <td className="py-3 pr-3 font-code font-medium">{rule.id}</td>
                      <td className="py-3 pr-3">{rule.source}</td>
                      <td className="py-3 pr-3">{TYPE_LABELS[rule.type]}</td>
                      <td className="tabular-money py-3 pr-3">{amountLabel}</td>
                      <td className="py-3 pr-3 font-code text-xs">{rule.event}</td>
                      <td className="tabular-money py-3 pr-3">{rule.maxUses}</td>
                      <td className="py-3 pr-3 text-xs" style={{ color: "var(--ink-secondary)" }}>
                        {mustBePaid ? "Must be paid" : "Can be limited"}
                      </td>
                      <td className="py-2 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            className="cf-btn cf-btn-ghost px-3 text-sm"
                            onClick={() => openEditRuleEditor(rule)}
                            aria-label={`Edit rule ${rule.id}`}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="cf-btn cf-btn-danger px-3 text-sm"
                            onClick={() => handleDeleteRule(rule.id)}
                            aria-label={`Delete rule ${rule.id}`}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {editorMotion.isMounted && (
          <div
            className={`cf-subtle cf-elevated ${
              editorMotion.isClosing ? "cf-origin-exit" : "cf-origin-top"
            } mt-5 p-4 sm:p-5`}
            role="region"
            aria-label={editingRuleId ? `Edit rule ${editingRuleId}` : "Add new rule"}
          >
            <h3 className="text-base font-semibold">
              {editingRuleId ? `Edit rule ${editingRuleId}` : "New rule"}
            </h3>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="rule-id" className="block text-sm font-medium">
                  Rule ID
                </label>
                <input
                  id="rule-id"
                  type="text"
                  className="cf-input mt-1 font-code"
                  value={draft.id}
                  onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="rule-source" className="block text-sm font-medium">
                  Source / agent name
                </label>
                <input
                  id="rule-source"
                  type="text"
                  className="cf-input mt-1"
                  value={draft.source}
                  onChange={(e) => setDraft({ ...draft, source: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="rule-type" className="block text-sm font-medium">
                  Giveaway type
                </label>
                <select
                  id="rule-type"
                  className="cf-select mt-1"
                  value={draft.type}
                  onChange={(e) => {
                    const nextType = e.target.value as GiveawayType;
                    setDraft({
                      ...draft,
                      type: nextType,
                      mustBePaid: nextType === "refund",
                    });
                  }}
                >
                  <option value="discount">Discount</option>
                  <option value="refund">Refund</option>
                  <option value="credit_used">Used credit</option>
                </select>
              </div>

              <div>
                <label htmlFor="rule-amount-kind" className="block text-sm font-medium">
                  Amount kind
                </label>
                <select
                  id="rule-amount-kind"
                  className="cf-select mt-1"
                  value={draft.amountKind}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      amountKind: e.target.value as "fixed" | "percent",
                    })
                  }
                >
                  <option value="fixed">Fixed amount</option>
                  <option value="percent">Percent of list price</option>
                </select>
              </div>

              {draft.amountKind === "fixed" ? (
                <div>
                  <label htmlFor="rule-fixed-amount" className="block text-sm font-medium">
                    Fixed amount ({currency})
                  </label>
                  <input
                    id="rule-fixed-amount"
                    type="text"
                    inputMode="decimal"
                    className="cf-input mt-1 tabular-money"
                    value={draft.fixedAmountText}
                    onChange={(e) =>
                      setDraft({ ...draft, fixedAmountText: e.target.value })
                    }
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="rule-percent" className="block text-sm font-medium">
                      Percent (1 to 100)
                    </label>
                    <input
                      id="rule-percent"
                      type="text"
                      inputMode="decimal"
                      className="cf-input mt-1 tabular-money"
                      value={draft.percentText}
                      onChange={(e) =>
                        setDraft({ ...draft, percentText: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="rule-max-amount" className="block text-sm font-medium">
                      Maximum cap ({currency}, optional)
                    </label>
                    <input
                      id="rule-max-amount"
                      type="text"
                      inputMode="decimal"
                      className="cf-input mt-1 tabular-money"
                      placeholder="None"
                      value={draft.maxAmountText}
                      onChange={(e) =>
                        setDraft({ ...draft, maxAmountText: e.target.value })
                      }
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="rule-event" className="block text-sm font-medium">
                  Trigger event
                </label>
                <input
                  id="rule-event"
                  type="text"
                  list="cf-events-datalist"
                  className="cf-input mt-1 font-code"
                  value={draft.event}
                  onChange={(e) => setDraft({ ...draft, event: e.target.value })}
                />
                <datalist id="cf-events-datalist">
                  {allKnownEvents.map((ev) => (
                    <option key={ev} value={ev} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="rule-max-uses" className="block text-sm font-medium">
                  Max uses per order (1 to 10)
                </label>
                <input
                  id="rule-max-uses"
                  type="number"
                  min={1}
                  max={10}
                  className="cf-input mt-1 tabular-money"
                  value={draft.maxUsesText}
                  onChange={(e) =>
                    setDraft({ ...draft, maxUsesText: e.target.value })
                  }
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label className="cf-chip text-sm">
                  <input
                    type="checkbox"
                    checked={draft.upTo}
                    onChange={(e) =>
                      setDraft({ ...draft, upTo: e.target.checked })
                    }
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>
                    Up to this amount (search uses the maximum; replay accepts any amount from 1 minor unit up to this maximum)
                  </span>
                </label>
              </div>
            </div>

            <div className="mt-4">
              <button
                type="button"
                className="cf-btn cf-btn-ghost px-2 text-sm"
                aria-expanded={advancedMotion.isOpen}
                onClick={advancedMotion.toggle}
              >
                <span>Advanced constraints (optional)</span>
                <ChevronDownIcon open={advancedMotion.isOpen} />
              </button>

              {advancedMotion.isMounted && (
                <div
                  className={`${
                    advancedMotion.isClosing ? "cf-origin-exit" : "cf-origin-top-left"
                  } mt-3 space-y-4 border-t pt-4`}
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="max-w-xs">
                    <label htmlFor="rule-min-price" className="block text-sm font-medium">
                      Minimum list price ({currency}, optional)
                    </label>
                    <input
                      id="rule-min-price"
                      type="text"
                      inputMode="decimal"
                      className="cf-input mt-1 tabular-money"
                      placeholder="Any price"
                      value={draft.minPriceText}
                      onChange={(e) =>
                        setDraft({ ...draft, minPriceText: e.target.value })
                      }
                    />
                  </div>

                  {rules.filter((r) => r.id !== draft.id).length > 0 && (
                    <fieldset>
                      <legend className="text-sm font-medium">
                        Blocked if these rules were already used
                      </legend>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {rules
                          .filter((r) => r.id !== draft.id)
                          .map((other) => {
                            const isBlocked = draft.blockedBy.includes(other.id);
                            return (
                              <label
                                key={other.id}
                                className="cf-chip rounded border px-3 py-1.5 text-sm"
                                style={{
                                  borderColor: isBlocked
                                    ? "var(--accent)"
                                    : "var(--border-strong)",
                                  backgroundColor: isBlocked
                                    ? "var(--accent-soft)"
                                    : "var(--surface-panel)",
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={isBlocked}
                                  onChange={() => {
                                    const nextBlocked = isBlocked
                                      ? draft.blockedBy.filter((b) => b !== other.id)
                                      : [...draft.blockedBy, other.id];
                                    setDraft({ ...draft, blockedBy: nextBlocked });
                                  }}
                                  className="h-4 w-4 accent-[var(--accent)]"
                                />
                                <span className="font-code text-xs">{other.id}</span>
                                {isBlocked && (
                                  <CheckIcon className="cf-pop text-[var(--accent)]" />
                                )}
                              </label>
                            );
                          })}
                      </div>
                    </fieldset>
                  )}

                  <div>
                    <label className="cf-chip text-sm">
                      <input
                        type="checkbox"
                        checked={draft.mustBePaid}
                        onChange={(e) =>
                          setDraft({ ...draft, mustBePaid: e.target.checked })
                        }
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>
                        Must be paid in full (refunds default to checked because a refund can be a legal duty)
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {draftError && (
              <p
                role="alert"
                className="cf-status-card mt-3 px-3.5 py-2.5 text-sm"
                data-tone="loss"
                style={{ color: "var(--status-loss-ink)" }}
              >
                {draftError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                className="cf-btn cf-btn-primary"
                onClick={handleSaveRule}
              >
                Save rule
              </button>
              <button
                type="button"
                className="cf-btn cf-btn-secondary"
                onClick={closeRuleEditor}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
          <button
            type="button"
            className={`cf-btn ${isPrimarySearchCta ? "cf-btn-primary" : "cf-btn-secondary"}`}
            disabled={isSearching || productError !== null || !canRunSearch}
            onClick={onRunSearch}
          >
            {isSearching ? "Searching paths..." : "Find loss path"}
          </button>
          {searchDisabledReason && (
            <p className="text-sm" style={{ color: "var(--status-warn-ink)" }}>
              {searchDisabledReason}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
