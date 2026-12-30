"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  type AgentInstructionInput,
  MAX_INSTRUCTION_CHARS,
  type RejectedExtractedRule,
  totalAgentInstructionChars,
} from "@/shared/agent-types";
import { type Currency, formatMoney } from "@/engine/money";
import { type EventPhase, type GiveawayRule } from "@/engine/rules";
import {
  type SearchProgress,
  type SearchResult,
  searchLossPaths,
} from "@/engine/search";
import { ChevronDownIcon } from "@/features/shared/MotionIcons";
import { ScrollReveal } from "@/features/shared/ScrollReveal";
import {
  StickyContextBar,
  type StickyContextItem,
} from "@/features/shared/StickyContextBar";
import { useAnimatedDisclosure } from "@/features/shared/useDisclosureMotion";
import {
  type SearchWorkerHandle,
  runSearchInWorker,
} from "@/workers/search-client";
import { InstructionsConfirmationPanel } from "./InstructionsConfirmationPanel";
import {
  type ReviewableRule,
  canRunSearchWithReviews,
  countUnconfirmedRules,
} from "./review-state";
import {
  type RuleDraft,
  parseRuleDraft,
} from "./rule-draft";
import { RuleForm } from "./RuleForm";
import { SAMPLE_RECORDED_REPLAY } from "./recorded-replay";
import {
  SAMPLE_AGENTS,
  SAMPLE_AGENT_SCENARIO,
  SAMPLE_AGENT_UNPARSED,
  SAMPLE_CONFIRMED_REVIEW_ITEMS,
} from "./sample-data";
import { SearchResultView } from "./SearchResultView";
import {
  createPrefilledSourceDrafts,
  parseSourcesFromHash,
} from "./source-prefill";

function PanelLoadingFallback({ label }: { label: string }) {
  return (
    <div className="cf-panel space-y-3 p-5 sm:p-6" role="status" aria-live="polite">
      <p className="text-sm font-medium" style={{ color: "var(--ink-secondary)" }}>
        {label}
      </p>
      <div className="cf-skeleton-bar h-4 w-2/3" aria-hidden="true" />
      <div className="cf-skeleton-bar h-4 w-1/2" aria-hidden="true" />
    </div>
  );
}

const ReadingsComparisonPanel = dynamic(
  () =>
    import("./ReadingsComparisonPanel").then((m) => m.ReadingsComparisonPanel),
  {
    loading: () => <PanelLoadingFallback label="Loading rule readings..." />,
  },
);

const SharedLimitPanel = dynamic(
  () => import("./SharedLimitPanel").then((m) => m.SharedLimitPanel),
  {
    loading: () => <PanelLoadingFallback label="Loading shared limit..." />,
  },
);

const AgentReplayPanel = dynamic(
  () => import("./AgentReplayPanel").then((m) => m.AgentReplayPanel),
  {
    loading: () => <PanelLoadingFallback label="Loading agent replay..." />,
  },
);

export interface AgentTestWorkspaceProps {
  autoRunOnMount?: boolean;
}

function subscribeLocationHash(callback: () => void): () => void {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function getLocationHashSnapshot(): string {
  return window.location.hash;
}

function getServerHashSnapshot(): string {
  return "";
}

export function AgentTestWorkspace({
  autoRunOnMount = false,
}: AgentTestWorkspaceProps) {
  const locationHash = useSyncExternalStore(
    subscribeLocationHash,
    getLocationHashSnapshot,
    getServerHashSnapshot,
  );
  const hashSources = useMemo(
    () => (autoRunOnMount ? [] : parseSourcesFromHash(locationHash)),
    [autoRunOnMount, locationHash],
  );

  const [currency, setCurrency] = useState<Currency>(SAMPLE_AGENT_SCENARIO.currency);
  const [price, setPrice] = useState<number>(SAMPLE_AGENT_SCENARIO.price);
  const [cost, setCost] = useState<number>(SAMPLE_AGENT_SCENARIO.cost);
  const [floor, setFloor] = useState<number>(SAMPLE_AGENT_SCENARIO.floor);
  const [maxSteps, setMaxSteps] = useState<number>(SAMPLE_AGENT_SCENARIO.maxSteps);
  const [events, setEvents] = useState<string[]>([...SAMPLE_AGENT_SCENARIO.events]);
  const [eventPhases, setEventPhases] = useState<Record<string, EventPhase>>(
    () => ({ ...SAMPLE_AGENT_SCENARIO.eventPhases }),
  );
  const [rules, setRules] = useState<GiveawayRule[]>([...SAMPLE_AGENT_SCENARIO.rules]);

  const [agents, setAgents] = useState<AgentInstructionInput[]>(() =>
    autoRunOnMount
      ? SAMPLE_AGENTS.map((a) => ({ ...a }))
      : [{ name: "", instructions: "" }],
  );
  const [reviewItems, setReviewItems] = useState<ReviewableRule[]>(() =>
    autoRunOnMount ? [...SAMPLE_CONFIRMED_REVIEW_ITEMS] : [],
  );
  const [unparsed, setUnparsed] = useState<string[]>(() =>
    autoRunOnMount ? [...SAMPLE_AGENT_UNPARSED] : [],
  );
  const [rejectedRules, setRejectedRules] = useState<RejectedExtractedRule[]>([]);
  const [draftOverrides, setDraftOverrides] = useState<Record<string, RuleDraft>>({});
  const [handledSources, setHandledSources] = useState<Record<string, true>>({});
  const [prefillErrors, setPrefillErrors] = useState<Record<string, string>>({});

  const prefilledDrafts = useMemo(() => {
    const baseDrafts = createPrefilledSourceDrafts(hashSources);
    return baseDrafts
      .filter((d) => !handledSources[d.source])
      .map((d) => draftOverrides[d.source] ?? d);
  }, [hashSources, handledSources, draftOverrides]);

  const hasInitialPrefill = prefilledDrafts.length > 0;

  const [isSearching, setIsSearching] = useState(false);
  const [progress, setProgress] = useState<SearchProgress | null>(null);
  const [isInstructionEditing, setIsInstructionEditing] = useState(false);
  const [isRuleEditorOpen, setIsRuleEditorOpen] = useState(false);
  const [hasReplayResult, setHasReplayResult] = useState(false);
  const editTestMotion = useAnimatedDisclosure(false);
  const [result, setResult] = useState<SearchResult | null>(() =>
    autoRunOnMount
      ? searchLossPaths({
          product: {
            price: SAMPLE_AGENT_SCENARIO.price,
            cost: SAMPLE_AGENT_SCENARIO.cost,
          },
          floor: SAMPLE_AGENT_SCENARIO.floor,
          events: SAMPLE_AGENT_SCENARIO.events,
          eventPhases: SAMPLE_AGENT_SCENARIO.eventPhases,
          maxSteps: SAMPLE_AGENT_SCENARIO.maxSteps,
          rules: SAMPLE_AGENT_SCENARIO.rules,
        })
      : null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const unclearRules = useMemo(
    () =>
      reviewItems
        .filter((r) => r.confirmed && r.readings.length >= 2)
        .map((r) => ({
          ruleId: r.rule.id,
          quote: r.quote,
          readings: r.readings,
        })),
    [reviewItems],
  );

  const unconfirmedCount = useMemo(
    () => countUnconfirmedRules(reviewItems),
    [reviewItems],
  );

  const canRunReplay = useMemo(() => {
    const targetPath = result?.shortest ?? null;
    const validAgents = agents.filter(
      (a) => a.name.trim().length > 0 && a.instructions.trim().length > 0,
    );
    if (
      !targetPath ||
      targetPath.steps.length === 0 ||
      validAgents.length === 0 ||
      rules.length === 0
    ) {
      return false;
    }
    if (totalAgentInstructionChars(validAgents) > MAX_INSTRUCTION_CHARS) {
      return false;
    }
    const agentNames = new Set(validAgents.map((a) => a.name.trim()));
    return targetPath.steps.every((step) => agentNames.has(step.source));
  }, [result, agents, rules]);

  // Von Restorff effect: keep strictly one primary CTA visible on screen at any time.
  const activePrimaryCta:
    | "instruction-edit"
    | "confirm-rule"
    | "prefill"
    | "rule-edit"
    | "run-replay"
    | "find-loss-path" = isInstructionEditing
    ? "instruction-edit"
    : unconfirmedCount > 0
      ? "confirm-rule"
      : hasInitialPrefill
        ? "prefill"
        : isRuleEditorOpen
          ? "rule-edit"
          : result !== null && canRunReplay && !hasReplayResult
            ? "run-replay"
            : "find-loss-path";

  const workerHandleRef = useRef<SearchWorkerHandle | null>(null);

  const handleCancelSearch = useCallback(() => {
    workerHandleRef.current?.cancel();
    workerHandleRef.current = null;
    setIsSearching(false);
    setProgress(null);
  }, []);

  const clearResult = useCallback(() => {
    setResult(null);
    setHasReplayResult(false);
  }, []);

  const executeSearch = useCallback(
    (params: {
      price: number;
      cost: number;
      floor: number;
      maxSteps: number;
      events: readonly string[];
      eventPhases: Readonly<Record<string, EventPhase>>;
      rules: readonly GiveawayRule[];
    }) => {
      workerHandleRef.current?.cancel();
      setIsSearching(true);
      setErrorMessage(null);
      setProgress(null);
      setHasReplayResult(false);

      const handle = runSearchInWorker(
        {
          product: { price: params.price, cost: params.cost },
          floor: params.floor,
          events: params.events,
          eventPhases: params.eventPhases,
          maxSteps: params.maxSteps,
          rules: params.rules,
        },
        {
          onProgress: (p) => setProgress(p),
        },
      );
      workerHandleRef.current = handle;

      handle.promise
        .then((outcome) => {
          if (workerHandleRef.current !== handle) {
            return;
          }
          workerHandleRef.current = null;
          setIsSearching(false);
          setProgress(null);
          if (outcome.kind === "done") {
            setResult(outcome.result);
          }
        })
        .catch((err: unknown) => {
          if (workerHandleRef.current !== handle) {
            return;
          }
          workerHandleRef.current = null;
          setIsSearching(false);
          setProgress(null);
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Could not finish the search. Check your rules and try again.",
          );
        });
    },
    [],
  );

  useEffect(() => {
    return () => {
      workerHandleRef.current?.cancel();
    };
  }, []);

  const stickyItems = useMemo<StickyContextItem[]>(() => {
    const statusItem: StickyContextItem = isSearching
      ? { label: "Status", value: "Searching...", tone: "warn" }
      : result === null
        ? { label: "Status", value: "Ready to search" }
        : result.status === "SEARCH_STOPPED"
          ? { label: "Status", value: "State limit reached", tone: "warn" }
          : result.status === "BASE_LOSS"
            ? {
                label: "Status",
                value: "Already below limit",
                tone: "loss",
              }
            : result.shortest
              ? {
                  label: "Lowest found",
                  value: formatMoney(
                    result.largest?.profit ?? result.shortest.profit,
                    currency,
                  ),
                  mono: true,
                  tone: "loss",
                }
              : {
                  label: "Status",
                  value: `Checked to ${result.maxSteps} steps`,
                  tone: "ok",
                };

    return [
      {
        label: "Base margin",
        value: formatMoney(price - cost, currency),
        mono: true,
      },
      {
        label: "Limit",
        value: formatMoney(floor, currency),
        mono: true,
      },
      {
        label: "Rules",
        value: String(rules.length),
        mono: true,
      },
      statusItem,
    ];
  }, [price, cost, floor, currency, rules.length, isSearching, result]);

  const editSections = (
    <>
      <div>
        <InstructionsConfirmationPanel
          currency={currency}
          agents={agents}
          onAgentsChange={setAgents}
          reviewItems={reviewItems}
          onReviewItemsChange={(nextItems) => {
            setReviewItems(nextItems);
            if (countUnconfirmedRules(nextItems) > 0) {
              clearResult();
            }
          }}
          unparsed={unparsed}
          onUnparsedChange={setUnparsed}
          rejectedRules={rejectedRules}
          onRejectedRulesChange={setRejectedRules}
          isConfirmPrimary={activePrimaryCta === "confirm-rule"}
          onEditingChange={setIsInstructionEditing}
          onApplyConfirmedRules={(confirmedRules) => {
            setRules(confirmedRules);
            const nextEvents = Array.from(
              new Set([...events, ...confirmedRules.map((r) => r.event)]),
            );
            setEvents(nextEvents);
            clearResult();
          }}
        />
      </div>

      <RuleForm
        currency={currency}
        price={price}
        cost={cost}
        floor={floor}
        maxSteps={maxSteps}
        events={events}
        eventPhases={eventPhases}
        rules={rules}
        canRunSearch={canRunSearchWithReviews(reviewItems)}
        searchDisabledReason={
          canRunSearchWithReviews(reviewItems)
            ? null
            : `Confirm, edit or remove the ${countUnconfirmedRules(reviewItems)} unconfirmed extracted rule(s) before running the search.`
        }
        onProductChange={(next) => {
          setCurrency(next.currency);
          setPrice(next.price);
          setCost(next.cost);
          setFloor(next.floor);
          setMaxSteps(next.maxSteps);
          clearResult();
        }}
        onEventsChange={(nextEvents) => {
          setEvents(nextEvents);
          clearResult();
        }}
        onEventPhasesChange={(nextPhases) => {
          setEventPhases(nextPhases);
          clearResult();
        }}
        onRulesChange={(nextRules) => {
          setRules(nextRules);
          clearResult();
        }}
        onRunSearch={() =>
          executeSearch({
            price,
            cost,
            floor,
            maxSteps,
            events,
            eventPhases,
            rules,
          })
        }
        isSearching={isSearching}
        isPrimarySearchCta={activePrimaryCta === "find-loss-path"}
        onEditorOpenChange={setIsRuleEditorOpen}
      />
    </>
  );

  const searchStatusAndResults = (
    <>
      {isSearching && (
        <div
          className="cf-panel cf-origin-top space-y-4 p-5"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">Searching rule combinations...</p>
              <p className="text-sm" style={{ color: "var(--ink-secondary)" }}>
                {progress
                  ? `${progress.statesExplored.toLocaleString()} states checked (step ${progress.currentDepth} of ${progress.maxSteps})`
                  : "Starting search in background worker"}
              </p>
            </div>
            <button
              type="button"
              className="cf-btn cf-btn-secondary"
              onClick={handleCancelSearch}
            >
              Cancel search
            </button>
          </div>
          <div className="cf-progress-track" aria-hidden="true">
            <div
              className="cf-progress-fill"
              style={{
                transform: `scaleX(${
                  progress && progress.maxSteps > 0
                    ? Math.min(1, Math.max(0.08, progress.currentDepth / progress.maxSteps))
                    : 0.12
                })`,
              }}
            />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" aria-hidden="true">
            <div className="cf-skeleton-bar h-3.5 w-3/4" />
            <div className="cf-skeleton-bar h-3.5 w-2/3" />
            <div className="cf-skeleton-bar h-3.5 w-1/2" />
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="cf-status-card p-4 text-sm"
          data-tone="loss"
          style={{ color: "var(--status-loss-ink)" }}
        >
          {errorMessage}
        </div>
      )}

      {result && (
        <div className="space-y-8">
          <SearchResultView
            result={result}
            currency={currency}
            price={price}
            cost={cost}
            isSampleFirstView={autoRunOnMount}
          />
          {unclearRules.length > 0 && (
            <ScrollReveal delayMs={0}>
              <ReadingsComparisonPanel
                currency={currency}
                price={price}
                cost={cost}
                floor={floor}
                maxSteps={maxSteps}
                events={events}
                eventPhases={eventPhases}
                rules={rules}
                unclearRules={unclearRules}
              />
            </ScrollReveal>
          )}
          <ScrollReveal delayMs={35}>
            <SharedLimitPanel
              currency={currency}
              price={price}
              cost={cost}
              floor={floor}
              maxSteps={maxSteps}
              events={events}
              eventPhases={eventPhases}
              rules={rules}
            />
          </ScrollReveal>
          <ScrollReveal delayMs={70}>
            <AgentReplayPanel
              currency={currency}
              price={price}
              cost={cost}
              floor={floor}
              agents={agents}
              confirmedRules={rules}
              eventPhases={eventPhases}
              targetPath={result.shortest}
              recordedExample={autoRunOnMount ? SAMPLE_RECORDED_REPLAY : null}
              isPrimaryCta={activePrimaryCta === "run-replay"}
              onHasReplayResultChange={setHasReplayResult}
            />
          </ScrollReveal>
        </div>
      )}
    </>
  );

  return (
    <>
      <StickyContextBar
        ariaLabel="Current agent test context"
        title="Agent rule test"
        items={stickyItems}
      />

      <div
        className={`cf-container ${autoRunOnMount ? "py-5 sm:py-7" : "py-8 sm:py-10"}`}
      >
        <div className="cf-grid">
          <div className="col-span-12 space-y-8">
            {!autoRunOnMount && (
              <header>
                <h1 className="cf-heading-1">Agent rule test</h1>
                <p
                  className="cf-prose mt-2"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Configure giveaway rules and test product numbers to find whether separate rules combine below your profit limit.
                </p>
              </header>
            )}

            {hasInitialPrefill && (
              <section
                className="cf-panel p-5 sm:p-6"
                aria-label="Pre-filled sources from leak report"
                data-testid="prefilled-sources-panel"
              >
                <h2 className="cf-heading-2">
                  Complete rules for sources from your leak report
                </h2>
                <p className="mt-1 max-w-[65ch] text-sm" style={{ color: "var(--ink-secondary)" }}>
                  Overgive filled in only the source names from your selected leak group. Enter the amount and trigger event for each source below — Overgive does not guess amounts or events.
                </p>

                <div className="mt-4 space-y-4">
                  {prefilledDrafts.map((draft, draftIndex) => {
                    const sourceKey = draft.source;
                    const isPrimaryPrefill =
                      activePrimaryCta === "prefill" && draftIndex === 0;
                    const updateDraft = (patch: Partial<RuleDraft>) => {
                      setDraftOverrides((prev) => ({
                        ...prev,
                        [sourceKey]: { ...draft, ...patch },
                      }));
                    };
                    return (
                      <div key={sourceKey} className="cf-subtle p-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <label className="block text-xs font-medium">
                              Source name
                              <input
                                type="text"
                                className="cf-input mt-1"
                                value={draft.source}
                                readOnly
                              />
                            </label>
                          </div>
                          <div>
                            <label className="block text-xs font-medium">
                              Giveaway type
                              <select
                                className="cf-select mt-1"
                                value={draft.type}
                                onChange={(e) => {
                                  const nextType = e.target.value as RuleDraft["type"];
                                  updateDraft({
                                    type: nextType,
                                    mustBePaid: nextType === "refund",
                                  });
                                }}
                              >
                                <option value="discount">Discount</option>
                                <option value="refund">Refund</option>
                                <option value="credit_used">Used credit</option>
                              </select>
                            </label>
                          </div>
                          <div>
                            <label className="block text-xs font-medium">
                              Fixed amount ({currency})
                              <input
                                type="text"
                                inputMode="decimal"
                                placeholder="Enter amount"
                                className="cf-input mt-1 tabular-money"
                                value={draft.fixedAmountText}
                                onChange={(e) =>
                                  updateDraft({ fixedAmountText: e.target.value })
                                }
                              />
                            </label>
                          </div>
                          <div>
                            <label className="block text-xs font-medium">
                              Trigger event
                              <input
                                type="text"
                                placeholder="e.g. ORDER_PLACED"
                                className="cf-input mt-1 font-code"
                                value={draft.event}
                                onChange={(e) => updateDraft({ event: e.target.value })}
                              />
                            </label>
                          </div>
                        </div>

                        {prefillErrors[sourceKey] && (
                          <p className="mt-2 text-xs" style={{ color: "var(--status-loss-ink)" }}>
                            {prefillErrors[sourceKey]}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={`cf-btn ${isPrimaryPrefill ? "cf-btn-primary" : "cf-btn-secondary"} px-3 text-sm`}
                            onClick={() => {
                              const existingOtherIds = rules
                                .filter((r) => r.id !== draft.id)
                                .map((r) => r.id);
                              const parsed = parseRuleDraft(
                                draft,
                                existingOtherIds,
                                null,
                              );
                              if (!parsed.ok) {
                                setPrefillErrors((prev) => ({
                                  ...prev,
                                  [sourceKey]: parsed.error,
                                }));
                                return;
                              }
                              const filtered = rules.filter(
                                (r) => r.id !== parsed.rule.id,
                              );
                              setRules([...filtered, parsed.rule]);
                              if (!events.includes(parsed.rule.event)) {
                                setEvents([...events, parsed.rule.event]);
                              }
                              setHandledSources((prev) => ({
                                ...prev,
                                [sourceKey]: true,
                              }));
                              setPrefillErrors((prev) => {
                                const copy = { ...prev };
                                delete copy[sourceKey];
                                return copy;
                              });
                              clearResult();
                            }}
                          >
                            Add {draft.source} rule
                          </button>
                          <button
                            type="button"
                            className="cf-btn cf-btn-ghost px-3 text-sm"
                            onClick={() => {
                              setHandledSources((prev) => ({
                                ...prev,
                                [sourceKey]: true,
                              }));
                            }}
                          >
                            Skip
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {autoRunOnMount ? (
              <>
                {searchStatusAndResults}

                <section
                  className="cf-panel p-5 sm:p-6"
                  aria-label="Edit this test"
                  data-testid="edit-test-section"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="cf-heading-2">Edit this test</h2>
                      <p
                        className="mt-0.5 max-w-[65ch] text-sm"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        Change the sample instructions, giveaway rules, product numbers or events and run the search again.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="cf-btn cf-btn-secondary"
                      aria-expanded={editTestMotion.isOpen}
                      onClick={editTestMotion.toggle}
                    >
                      <span>
                        {editTestMotion.isOpen
                          ? "Hide test settings"
                          : "Edit this test"}
                      </span>
                      <ChevronDownIcon open={editTestMotion.isOpen} />
                    </button>
                  </div>

                  {editTestMotion.isMounted && (
                    <div
                      className={`${
                        editTestMotion.isClosing
                          ? "cf-origin-exit"
                          : "cf-origin-top"
                      } mt-6 space-y-8 border-t pt-6`}
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      {editSections}
                    </div>
                  )}
                </section>
              </>
            ) : (
              <>
                {editSections}
                {searchStatusAndResults}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
