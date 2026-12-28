"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RejectedExtractedRule } from "@/ai/quote-check";
import type { Currency } from "@/engine/money";
import type { GiveawayRule } from "@/engine/rules";
import {
  type SearchProgress,
  type SearchResult,
  searchLossPaths,
} from "@/engine/search";
import {
  type SearchWorkerHandle,
  runSearchInWorker,
} from "@/workers/search-client";
import { AgentReplayPanel } from "./AgentReplayPanel";
import { InstructionsConfirmationPanel } from "./InstructionsConfirmationPanel";
import { ReadingsComparisonPanel } from "./ReadingsComparisonPanel";
import {
  type ReviewableRule,
  canRunSearchWithReviews,
  countUnconfirmedRules,
} from "./review-state";
import { RuleForm } from "./RuleForm";
import { SAMPLE_RECORDED_REPLAY } from "./recorded-replay";
import {
  SAMPLE_AGENT_INSTRUCTIONS,
  SAMPLE_AGENT_SCENARIO,
  SAMPLE_AGENT_UNPARSED,
  SAMPLE_CONFIRMED_REVIEW_ITEMS,
} from "./sample-data";
import { SearchResultView } from "./SearchResultView";
import { SharedLimitPanel } from "./SharedLimitPanel";

export interface AgentTestWorkspaceProps {
  autoRunOnMount?: boolean;
}

export function AgentTestWorkspace({
  autoRunOnMount = false,
}: AgentTestWorkspaceProps) {
  const [currency, setCurrency] = useState<Currency>(SAMPLE_AGENT_SCENARIO.currency);
  const [price, setPrice] = useState<number>(SAMPLE_AGENT_SCENARIO.price);
  const [cost, setCost] = useState<number>(SAMPLE_AGENT_SCENARIO.cost);
  const [floor, setFloor] = useState<number>(SAMPLE_AGENT_SCENARIO.floor);
  const [maxSteps, setMaxSteps] = useState<number>(SAMPLE_AGENT_SCENARIO.maxSteps);
  const [events, setEvents] = useState<string[]>([...SAMPLE_AGENT_SCENARIO.events]);
  const [rules, setRules] = useState<GiveawayRule[]>([...SAMPLE_AGENT_SCENARIO.rules]);

  const [instructions, setInstructions] = useState(() =>
    autoRunOnMount ? SAMPLE_AGENT_INSTRUCTIONS : "",
  );
  const [reviewItems, setReviewItems] = useState<ReviewableRule[]>(() =>
    autoRunOnMount ? [...SAMPLE_CONFIRMED_REVIEW_ITEMS] : [],
  );
  const [unparsed, setUnparsed] = useState<string[]>(() =>
    autoRunOnMount ? [...SAMPLE_AGENT_UNPARSED] : [],
  );
  const [rejectedRules, setRejectedRules] = useState<RejectedExtractedRule[]>([]);

  const [isSearching, setIsSearching] = useState(false);
  const [progress, setProgress] = useState<SearchProgress | null>(null);
  const [result, setResult] = useState<SearchResult | null>(() =>
    autoRunOnMount
      ? searchLossPaths({
          product: {
            price: SAMPLE_AGENT_SCENARIO.price,
            cost: SAMPLE_AGENT_SCENARIO.cost,
          },
          floor: SAMPLE_AGENT_SCENARIO.floor,
          events: SAMPLE_AGENT_SCENARIO.events,
          maxSteps: SAMPLE_AGENT_SCENARIO.maxSteps,
          rules: SAMPLE_AGENT_SCENARIO.rules,
        })
      : null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const workerHandleRef = useRef<SearchWorkerHandle | null>(null);

  const handleCancelSearch = useCallback(() => {
    workerHandleRef.current?.cancel();
    workerHandleRef.current = null;
    setIsSearching(false);
    setProgress(null);
  }, []);

  const executeSearch = useCallback(
    (params: {
      price: number;
      cost: number;
      floor: number;
      maxSteps: number;
      events: readonly string[];
      rules: readonly GiveawayRule[];
    }) => {
      workerHandleRef.current?.cancel();
      setIsSearching(true);
      setErrorMessage(null);
      setProgress(null);

      const handle = runSearchInWorker(
        {
          product: { price: params.price, cost: params.cost },
          floor: params.floor,
          events: params.events,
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

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <h1 className="text-2xl font-semibold sm:text-3xl">Agent rule test</h1>
        <p className="mt-2 max-w-2xl text-base" style={{ color: "var(--ink-secondary)" }}>
          Configure giveaway rules and test product numbers to find whether separate rules combine below your profit limit.
        </p>
      </header>

      <div className="mb-6">
        <InstructionsConfirmationPanel
          currency={currency}
          instructions={instructions}
          onInstructionsChange={setInstructions}
          reviewItems={reviewItems}
          onReviewItemsChange={(nextItems) => {
            setReviewItems(nextItems);
            if (countUnconfirmedRules(nextItems) > 0) {
              setResult(null);
            }
          }}
          unparsed={unparsed}
          onUnparsedChange={setUnparsed}
          rejectedRules={rejectedRules}
          onRejectedRulesChange={setRejectedRules}
          onApplyConfirmedRules={(confirmedRules) => {
            setRules(confirmedRules);
            const nextEvents = Array.from(
              new Set([...events, ...confirmedRules.map((r) => r.event)]),
            );
            setEvents(nextEvents);
            setResult(null);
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
          setResult(null);
        }}
        onEventsChange={(nextEvents) => {
          setEvents(nextEvents);
          setResult(null);
        }}
        onRulesChange={(nextRules) => {
          setRules(nextRules);
          setResult(null);
        }}
        onRunSearch={() =>
          executeSearch({ price, cost, floor, maxSteps, events, rules })
        }
        isSearching={isSearching}
      />

      {isSearching && (
        <div
          className="cf-panel mt-6 flex flex-wrap items-center justify-between gap-3 p-5"
          role="status"
          aria-live="polite"
        >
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
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-6 rounded-md border p-4 text-sm"
          style={{
            backgroundColor: "var(--status-loss-bg)",
            borderColor: "var(--status-loss-border)",
            color: "var(--status-loss-ink)",
          }}
        >
          {errorMessage}
        </div>
      )}

      {result && (
        <div className="mt-6 space-y-6">
          <SearchResultView
            result={result}
            currency={currency}
            price={price}
            cost={cost}
          />
          <ReadingsComparisonPanel
            currency={currency}
            price={price}
            cost={cost}
            floor={floor}
            maxSteps={maxSteps}
            events={events}
            rules={rules}
            unclearRules={reviewItems
              .filter((r) => r.confirmed && r.readings.length >= 2)
              .map((r) => ({
                ruleId: r.rule.id,
                quote: r.quote,
                readings: r.readings,
              }))}
          />
          <SharedLimitPanel
            currency={currency}
            price={price}
            cost={cost}
            floor={floor}
            maxSteps={maxSteps}
            events={events}
            rules={rules}
          />
          <AgentReplayPanel
            currency={currency}
            price={price}
            cost={cost}
            floor={floor}
            instructions={instructions}
            targetPath={result.shortest}
            recordedExample={autoRunOnMount ? SAMPLE_RECORDED_REPLAY : null}
          />
        </div>
      )}
    </div>
  );
}
