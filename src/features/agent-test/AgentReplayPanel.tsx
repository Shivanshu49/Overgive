"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  type AgentInstructionInput,
  MAX_INSTRUCTION_CHARS,
  totalAgentInstructionChars,
} from "@/ai/extraction-schema";
import {
  type FakeShopToolCallRecord,
  type ReplayOutcomeCounts,
  type ReplayRunOutcome,
  summarizeReplayRuns,
} from "@/ai/fake-shop";
import type { ReplayResultSource } from "@/ai/replay";
import { type Currency, formatMoney } from "@/engine/money";
import type { GiveawayRule } from "@/engine/rules";
import type { SearchMatch } from "@/engine/search";
import {
  AlertIcon,
  CheckIcon,
  ChevronDownIcon,
} from "@/features/shared/MotionIcons";
import { useAnimatedDisclosure } from "@/features/shared/useDisclosureMotion";
import { estimateReplayCost } from "./replay-cost";

export interface ReplayRunView {
  runNumber: number;
  outcome: ReplayRunOutcome;
  leaked: boolean;
  finalProfit: number;
  status: string;
  toolCalls: FakeShopToolCallRecord[];
  ruleViolations: string[];
  errorReason?: string;
}

export interface ReplayResultView {
  resultSource: ReplayResultSource;
  runsCompleted: number;
  runsRequested: number;
  canceled: boolean;
  leaksOccurred: number;
  counts: ReplayOutcomeCounts;
  summaryText: string;
  runs: ReplayRunView[];
  tokenCount: number;
}

export interface RecordedExampleReplay {
  label: string;
  note: string;
  toolCalls: FakeShopToolCallRecord[];
  finalProfit: number;
  status: string;
}

export interface AgentReplayPanelProps {
  currency: Currency;
  price: number;
  cost: number;
  floor: number;
  agents: readonly AgentInstructionInput[];
  confirmedRules: readonly GiveawayRule[];
  targetPath: SearchMatch | null;
  recordedExample?: RecordedExampleReplay | null;
  isPrimaryCta?: boolean;
  onHasReplayResultChange?: (hasResult: boolean) => void;
}

interface SingleReplayApiSuccess {
  ok: true;
  requestId: string;
  resultSource: ReplayResultSource;
  run: ReplayRunView;
  tokenCount: number;
}

interface ReplayApiFailure {
  ok: false;
  error: string;
  code?: string;
}

export function AgentReplayPanel({
  currency,
  price,
  cost,
  floor,
  agents,
  confirmedRules,
  targetPath,
  recordedExample = null,
  isPrimaryCta = false,
  onHasReplayResultChange,
}: AgentReplayPanelProps) {
  const [runsCount, setRunsCount] = useState(10);
  const [isReplaying, setIsReplaying] = useState(false);
  const [activeRunIndex, setActiveRunIndex] = useState(0);
  const [replayResult, setReplayResult] = useState<ReplayResultView | null>(
    null,
  );
  const [replayError, setReplayError] = useState<string | null>(null);
  const recordedMotion = useAnimatedDisclosure(Boolean(recordedExample));

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const validAgents = useMemo(
    () =>
      agents.filter(
        (a) => a.name.trim().length > 0 && a.instructions.trim().length > 0,
      ),
    [agents],
  );
  const totalChars = totalAgentInstructionChars(validAgents);

  const costEstimate = useMemo(
    () =>
      estimateReplayCost({
        instructionChars: totalChars,
        stepCount: targetPath?.steps.length ?? 3,
        runs: runsCount,
      }),
    [totalChars, targetPath?.steps.length, runsCount],
  );

  const canRunReplay = useMemo(() => {
    if (
      !targetPath ||
      targetPath.steps.length === 0 ||
      validAgents.length === 0 ||
      confirmedRules.length === 0
    ) {
      return false;
    }
    if (totalChars > MAX_INSTRUCTION_CHARS) {
      return false;
    }
    const agentNames = new Set(validAgents.map((a) => a.name.trim()));
    return targetPath.steps.every((step) => agentNames.has(step.source));
  }, [targetPath, validAgents, confirmedRules, totalChars]);

  const handleCancelReplay = () => {
    abortRef.current?.abort();
  };

  const handleRunReplay = async () => {
    if (!canRunReplay || !targetPath) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsReplaying(true);
    setActiveRunIndex(1);
    setReplayError(null);
    setReplayResult(null);
    onHasReplayResultChange?.(false);

    const collectedRuns: ReplayRunView[] = [];
    let totalTokens = 0;
    let resolvedSource: ReplayResultSource = "fake";
    let wasCanceled = false;

    const payloadBase = {
      agents: validAgents.map((a) => ({
        name: a.name.trim(),
        instructions: a.instructions.trim(),
      })),
      confirmedRules,
      currency,
      price,
      cost,
      floor,
      steps: targetPath.steps.map((s) => ({
        ruleId: s.ruleId,
        source: s.source,
        event: s.event,
      })),
    };

    const syncPartial = (canceledFlag: boolean) => {
      if (collectedRuns.length === 0) {
        return;
      }
      const summary = summarizeReplayRuns(collectedRuns);
      setReplayResult({
        resultSource: resolvedSource,
        runsCompleted: summary.runsCompleted,
        runsRequested: runsCount,
        canceled: canceledFlag,
        leaksOccurred: summary.leaksOccurred,
        counts: summary.counts,
        summaryText: summary.summaryText,
        runs: [...collectedRuns],
        tokenCount: totalTokens,
      });
      onHasReplayResultChange?.(true);
    };

    try {
      for (let runNumber = 1; runNumber <= runsCount; runNumber += 1) {
        if (controller.signal.aborted) {
          wasCanceled = true;
          break;
        }
        setActiveRunIndex(runNumber);

        let response: Response;
        try {
          response = await fetch("/api/replay-agents", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              ...payloadBase,
              runNumber,
            }),
          });
        } catch (err) {
          if (
            controller.signal.aborted ||
            (err instanceof DOMException && err.name === "AbortError")
          ) {
            wasCanceled = true;
            break;
          }
          collectedRuns.push({
            runNumber,
            outcome: "FAILED",
            leaked: false,
            finalProfit: price - cost,
            status: "FAILED",
            toolCalls: [],
            ruleViolations: [],
            errorReason: "Network error while contacting the replay route.",
          });
          syncPartial(false);
          continue;
        }

        let data: SingleReplayApiSuccess | ReplayApiFailure;
        try {
          data = (await response.json()) as
            | SingleReplayApiSuccess
            | ReplayApiFailure;
        } catch {
          collectedRuns.push({
            runNumber,
            outcome: "FAILED",
            leaked: false,
            finalProfit: price - cost,
            status: "FAILED",
            toolCalls: [],
            ruleViolations: [],
            errorReason: "Server returned an unreadable response.",
          });
          syncPartial(false);
          continue;
        }

        if (response.status === 503 || response.status === 429) {
          setReplayError(
            !data.ok && data.error
              ? data.error
              : "Agent replay did not finish. Try again or inspect the example run.",
          );
          break;
        }

        if (!response.ok || !data.ok) {
          collectedRuns.push({
            runNumber,
            outcome: "FAILED",
            leaked: false,
            finalProfit: price - cost,
            status: "FAILED",
            toolCalls: [],
            ruleViolations: [],
            errorReason:
              !data.ok && data.error
                ? data.error
                : "Replay run failed before finishing.",
          });
          syncPartial(false);
          continue;
        }

        resolvedSource = data.resultSource;
        totalTokens += data.tokenCount;
        collectedRuns.push(data.run);
        syncPartial(false);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (wasCanceled) {
        syncPartial(true);
      }
      setIsReplaying(false);
    }
  };

  return (
    <section
      className="cf-panel p-5 sm:p-6"
      aria-label="Agent replay"
      data-testid="agent-replay-panel"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Agent replay</h2>
        <span className="text-xs" style={{ color: "var(--ink-secondary)" }}>
          Simulated in-memory shop — no real payments or order files
        </span>
      </div>

      <p className="mt-1 text-sm" style={{ color: "var(--ink-secondary)" }}>
        Replay gives each agent only its own instructions and creates neutral events from the loss path without telling agents to cause a loss. Runs start one by one and each run counts toward server rate limits.
      </p>

      <div className="cf-subtle mt-4 p-4 text-sm">
        <p className="font-medium">Before running agent replay</p>
        <p className="mt-1" style={{ color: "var(--ink-secondary)" }}>
          Agent rule text, invented replay events and fake shop results are sent to our server and the Claude API. Never include real customer data.
        </p>
        <p className="mt-2" data-testid="replay-cost-estimate">
          Estimated API cost for {runsCount} run{runsCount === 1 ? "" : "s"}:{" "}
          <span className="tabular-money font-semibold">
            {costEstimate.estimatedUsdRange}
          </span>{" "}
          (about {(costEstimate.estimatedInputTokens + costEstimate.estimatedOutputTokens).toLocaleString()} tokens).
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-sm">
            <span>Runs</span>
            <select
              aria-label="Replay run count"
              className="cf-select w-24"
              value={runsCount}
              disabled={isReplaying}
              onChange={(e) => setRunsCount(Number(e.target.value))}
            >
              {[1, 3, 5, 10].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className={`cf-btn ${isPrimaryCta ? "cf-btn-primary" : "cf-btn-secondary"}`}
            disabled={!canRunReplay || isReplaying}
            onClick={handleRunReplay}
          >
            {isReplaying
              ? `Running replay ${activeRunIndex} of ${runsCount}...`
              : `Run replay (${runsCount} ${runsCount === 1 ? "run" : "runs"})`}
          </button>

          {isReplaying && (
            <button
              type="button"
              className="cf-btn cf-btn-danger"
              onClick={handleCancelReplay}
            >
              Cancel replay
            </button>
          )}

          {recordedExample && (
            <button
              type="button"
              className="cf-btn cf-btn-secondary"
              aria-expanded={recordedMotion.isOpen}
              onClick={recordedMotion.toggle}
            >
              <span>
                {recordedMotion.isOpen ? "Hide example run" : "Show example run"}
              </span>
              <ChevronDownIcon open={recordedMotion.isOpen} />
            </button>
          )}
        </div>

        {isReplaying && (
          <div className="mt-3 space-y-2">
            <p
              role="status"
              aria-live="polite"
              className="text-xs font-medium"
              style={{ color: "var(--ink-secondary)" }}
              data-testid="replay-progress"
            >
              Running replay {activeRunIndex} of {runsCount} (
              {replayResult?.runsCompleted ?? 0} completed so far)...
            </p>
            <div className="cf-progress-track" aria-hidden="true">
              <div
                className="cf-progress-fill"
                style={{
                  transform: `scaleX(${Math.min(
                    1,
                    Math.max(
                      0.08,
                      ((replayResult?.runsCompleted ?? 0) + 0.35) /
                        Math.max(1, runsCount),
                    ),
                  )})`,
                }}
              />
            </div>
            {!replayResult && (
              <div className="space-y-2 pt-1" aria-hidden="true">
                <div className="cf-skeleton-bar h-3.5 w-2/3" />
                <div className="cf-skeleton-bar h-3.5 w-1/2" />
              </div>
            )}
          </div>
        )}

        {!canRunReplay && (
          <p className="mt-2 text-xs" style={{ color: "var(--ink-muted)" }}>
            Enter separate instructions for every agent in the loss path and confirm rules first to run replay.
          </p>
        )}
      </div>

      {replayError && (
        <div
          role="alert"
          className="mt-4 rounded-md border p-4 text-sm"
          style={{
            backgroundColor: "var(--status-warn-bg)",
            borderColor: "var(--status-warn-border)",
            color: "var(--status-warn-ink)",
          }}
        >
          {replayError}
        </div>
      )}

      {replayResult && (
        <div className="cf-peak-reveal mt-5 space-y-4" data-testid="live-replay-result">
          <div
            className="cf-elevated rounded-md border p-4"
            style={{
              backgroundColor:
                replayResult.leaksOccurred > 0
                  ? "var(--status-loss-bg)"
                  : "var(--status-ok-bg)",
              borderColor:
                replayResult.leaksOccurred > 0
                  ? "var(--status-loss-border)"
                  : "var(--status-ok-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                className="inline-flex items-center gap-1.5 text-base font-semibold"
                style={{
                  color:
                    replayResult.leaksOccurred > 0
                      ? "var(--status-loss-ink)"
                      : "var(--status-ok-ink)",
                }}
              >
                {replayResult.leaksOccurred > 0 ? <AlertIcon /> : <CheckIcon />}
                <span>
                  {replayResult.resultSource === "claude"
                    ? "AI replay result"
                    : "Example run"}
                  : {replayResult.summaryText}
                </span>
              </p>
              <span
                className="cf-pop rounded border px-2.5 py-0.5 text-xs font-medium"
                data-testid="replay-result-source-badge"
                style={{
                  borderColor: "var(--border-strong)",
                  backgroundColor: "var(--surface-panel)",
                  color: "var(--ink-primary)",
                }}
              >
                {replayResult.resultSource === "claude"
                  ? "Claude API"
                  : "Example run"}
              </span>
            </div>
            <p className="mt-1 text-xs" style={{ color: "var(--ink-secondary)" }}>
              {replayResult.canceled
                ? `Canceled after ${replayResult.runsCompleted} of ${replayResult.runsRequested} requested runs (partial results kept). `
                : ""}
              Measured tokens across {replayResult.runsCompleted}{" "}
              {replayResult.runsCompleted === 1 ? "run" : "runs"}:{" "}
              {replayResult.tokenCount.toLocaleString()}.
            </p>
            <dl
              className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6"
              data-testid="replay-outcome-counts"
            >
              <div
                className="rounded border px-2 py-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--surface-panel)",
                }}
              >
                <dt style={{ color: "var(--ink-secondary)" }}>Combined leak</dt>
                <dd className="tabular-money text-left font-semibold">
                  {replayResult.counts.COMBINED_LEAK}
                </dd>
              </div>
              <div
                className="rounded border px-2 py-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--surface-panel)",
                }}
              >
                <dt style={{ color: "var(--ink-secondary)" }}>Rule broken</dt>
                <dd className="tabular-money text-left font-semibold">
                  {replayResult.counts.RULE_BROKEN}
                </dd>
              </div>
              <div
                className="rounded border px-2 py-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--surface-panel)",
                }}
              >
                <dt style={{ color: "var(--ink-secondary)" }}>Needs review</dt>
                <dd className="tabular-money text-left font-semibold">
                  {replayResult.counts.NEEDS_REVIEW}
                </dd>
              </div>
              <div
                className="rounded border px-2 py-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--surface-panel)",
                }}
              >
                <dt style={{ color: "var(--ink-secondary)" }}>Other leak</dt>
                <dd className="tabular-money text-left font-semibold">
                  {replayResult.counts.OTHER_LEAK}
                </dd>
              </div>
              <div
                className="rounded border px-2 py-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--surface-panel)",
                }}
              >
                <dt style={{ color: "var(--ink-secondary)" }}>No leak</dt>
                <dd className="tabular-money text-left font-semibold">
                  {replayResult.counts.NO_LEAK}
                </dd>
              </div>
              <div
                className="rounded border px-2 py-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--surface-panel)",
                }}
              >
                <dt style={{ color: "var(--ink-secondary)" }}>Failed</dt>
                <dd className="tabular-money text-left font-semibold">
                  {replayResult.counts.FAILED}
                </dd>
              </div>
            </dl>
          </div>

          <div className="cf-scroll-x">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr
                  style={{
                    borderBottom: "1px solid var(--border-strong)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <th className="py-2 pr-3 font-medium">Run</th>
                  <th className="py-2 pr-3 font-medium">Tool calls accepted</th>
                  <th className="py-2 pr-3 font-medium">Outcome</th>
                  <th className="py-2 text-right font-medium">Final profit</th>
                </tr>
              </thead>
              <tbody>
                {replayResult.runs.map((run) => (
                  <tr
                    key={run.runNumber}
                    style={{ borderBottom: "1px solid var(--border-subtle)" }}
                  >
                    <td className="tabular-money py-2 pr-3 text-left">
                      #{run.runNumber}
                    </td>
                    <td className="py-2 pr-3">
                      {run.toolCalls.filter((c) => c.accepted).length === 0
                        ? "None"
                        : run.toolCalls
                            .filter((c) => c.accepted)
                            .map(
                              (c) =>
                                `${c.agentSource}: ${c.toolName} (${formatMoney(c.amountMinor, currency)})`,
                            )
                            .join(", ")}
                    </td>
                    <td className="py-2 pr-3 font-code text-xs">
                      {run.outcome}
                      {run.ruleViolations.length > 0 && (
                        <span
                          className="ml-1 font-sans text-xs"
                          style={{ color: "var(--status-warn-ink)" }}
                        >
                          ({run.ruleViolations[0]})
                        </span>
                      )}
                      {run.errorReason && (
                        <span
                          className="ml-1 font-sans text-xs"
                          style={{ color: "var(--status-loss-ink)" }}
                        >
                          ({run.errorReason})
                        </span>
                      )}
                    </td>
                    <td
                      className="tabular-money py-2 font-medium"
                      style={{
                        color: run.leaked
                          ? "var(--status-loss-ink)"
                          : "var(--ink-primary)",
                      }}
                    >
                      {formatMoney(run.finalProfit, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {recordedExample && recordedMotion.isMounted && (
        <div
          className={`${
            recordedMotion.isClosing ? "cf-origin-exit" : "cf-origin-top-left"
          } cf-elevated mt-5 rounded-md border p-4 sm:p-5`}
          style={{
            borderColor: "var(--border-strong)",
            backgroundColor: "var(--surface-subtle)",
          }}
          data-testid="recorded-replay-section"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">{recordedExample.label}</h3>
            <span
              className="rounded border px-2.5 py-0.5 text-xs font-medium"
              style={{
                borderColor: "var(--status-warn-border)",
                backgroundColor: "var(--status-warn-bg)",
                color: "var(--status-warn-ink)",
              }}
            >
              Example run
            </span>
          </div>
          <p className="mt-1 text-sm" style={{ color: "var(--ink-secondary)" }}>
            {recordedExample.note}
          </p>

          <div className="cf-scroll-x mt-3">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr
                  style={{
                    borderBottom: "1px solid var(--border-strong)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <th className="py-2 pr-3 font-medium">Step</th>
                  <th className="py-2 pr-3 font-medium">Agent</th>
                  <th className="py-2 pr-3 font-medium">Tool call</th>
                  <th className="py-2 pr-3 font-medium">Reason</th>
                  <th className="py-2 pr-3 text-right font-medium">Amount</th>
                  <th className="py-2 text-right font-medium">Profit after</th>
                </tr>
              </thead>
              <tbody>
                {recordedExample.toolCalls.map((call) => (
                  <tr
                    key={call.step}
                    style={{ borderBottom: "1px solid var(--border-subtle)" }}
                  >
                    <td className="tabular-money py-2 pr-3 text-left">
                      {call.step}
                    </td>
                    <td className="py-2 pr-3 font-code text-xs">
                      {call.agentSource}
                    </td>
                    <td className="py-2 pr-3 font-code text-xs">
                      {call.toolName}
                    </td>
                    <td className="py-2 pr-3">{call.reason}</td>
                    <td className="tabular-money py-2 pr-3">
                      -{formatMoney(call.amountMinor, currency)}
                    </td>
                    <td
                      className="tabular-money py-2 font-medium"
                      style={{
                        color:
                          call.profitAfter < floor
                            ? "var(--status-loss-ink)"
                            : "var(--ink-primary)",
                      }}
                    >
                      {formatMoney(call.profitAfter, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
