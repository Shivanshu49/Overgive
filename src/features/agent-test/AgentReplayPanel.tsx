"use client";

import { useMemo, useState } from "react";
import {
  type AgentInstructionInput,
  MAX_INSTRUCTION_CHARS,
  totalAgentInstructionChars,
} from "@/ai/extraction-schema";
import type {
  FakeShopToolCallRecord,
  ReplayOutcomeCounts,
  ReplayRunOutcome,
} from "@/ai/fake-shop";
import type { ReplayResultSource } from "@/ai/replay";
import { type Currency, formatMoney } from "@/engine/money";
import type { GiveawayRule } from "@/engine/rules";
import type { SearchMatch } from "@/engine/search";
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
}

interface ReplayApiSuccess extends ReplayResultView {
  ok: true;
  requestId: string;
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
}: AgentReplayPanelProps) {
  const [runsCount, setRunsCount] = useState(10);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayResult, setReplayResult] = useState<ReplayResultView | null>(null);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [showRecorded, setShowRecorded] = useState(Boolean(recordedExample));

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

  const canRunLive = useMemo(() => {
    if (!targetPath || targetPath.steps.length === 0 || validAgents.length === 0) {
      return false;
    }
    if (totalChars > MAX_INSTRUCTION_CHARS) {
      return false;
    }
    const agentNames = new Set(validAgents.map((a) => a.name.trim()));
    return targetPath.steps.every((step) => agentNames.has(step.source));
  }, [targetPath, validAgents, totalChars]);

  const handleRunLiveReplay = async () => {
    if (!canRunLive || !targetPath) {
      return;
    }
    setIsReplaying(true);
    setReplayError(null);
    setReplayResult(null);

    try {
      const response = await fetch("/api/replay-agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agents: validAgents.map((a) => ({
            name: a.name.trim(),
            instructions: a.instructions.trim(),
          })),
          confirmedRules,
          currency,
          price,
          cost,
          floor,
          runs: runsCount,
          steps: targetPath.steps.map((s) => ({
            ruleId: s.ruleId,
            source: s.source,
            event: s.event,
          })),
        }),
      });
      const data = (await response.json()) as ReplayApiSuccess | ReplayApiFailure;
      if (!response.ok || !data.ok) {
        setReplayError(
          !data.ok && data.error
            ? data.error
            : "Agent replay did not finish. Try again or inspect the example run.",
        );
        return;
      }
      setReplayResult({
        resultSource: data.resultSource,
        runsCompleted: data.runsCompleted,
        leaksOccurred: data.leaksOccurred,
        counts: data.counts,
        summaryText: data.summaryText,
        runs: data.runs,
        tokenCount: data.tokenCount,
      });
    } catch {
      setReplayError(
        "Network error while contacting the replay route. Check your connection and try again.",
      );
    } finally {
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
        Replay gives each agent its original instructions and creates neutral events from the loss path without telling agents to cause a loss.
      </p>

      <div className="cf-subtle mt-4 p-4 text-sm">
        <p className="font-medium">Before running a live replay</p>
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
            className="cf-btn cf-btn-primary"
            disabled={!canRunLive || isReplaying}
            onClick={handleRunLiveReplay}
          >
            {isReplaying
              ? `Running ${runsCount} replay runs...`
              : `Run live replay (${runsCount} runs)`}
          </button>

          {recordedExample && (
            <button
              type="button"
              className="cf-btn cf-btn-secondary"
              onClick={() => setShowRecorded((prev) => !prev)}
            >
              {showRecorded ? "Hide example run" : "Show example run"}
            </button>
          )}
        </div>

        {!canRunLive && (
          <p className="mt-2 text-xs" style={{ color: "var(--ink-muted)" }}>
            Paste agent instructions above and find a loss path first to run a live replay.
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
        <div className="mt-5 space-y-4" data-testid="live-replay-result">
          <div
            className="rounded-md border p-4"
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
                className="text-base font-semibold"
                style={{
                  color:
                    replayResult.leaksOccurred > 0
                      ? "var(--status-loss-ink)"
                      : "var(--status-ok-ink)",
                }}
              >
                {replayResult.resultSource === "claude"
                  ? "AI replay result"
                  : "Example run"}
                : {replayResult.summaryText}
              </p>
              <span
                className="rounded border px-2.5 py-0.5 text-xs font-medium"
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
              Measured tokens across {replayResult.runsCompleted} runs:{" "}
              {replayResult.tokenCount.toLocaleString()}.
            </p>
            <dl
              className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6"
              data-testid="replay-outcome-counts"
            >
              <div className="rounded border px-2 py-1.5" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--surface-panel)" }}>
                <dt style={{ color: "var(--ink-secondary)" }}>Combined leak</dt>
                <dd className="tabular-money text-left font-semibold">{replayResult.counts.COMBINED_LEAK}</dd>
              </div>
              <div className="rounded border px-2 py-1.5" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--surface-panel)" }}>
                <dt style={{ color: "var(--ink-secondary)" }}>Rule broken</dt>
                <dd className="tabular-money text-left font-semibold">{replayResult.counts.RULE_BROKEN}</dd>
              </div>
              <div className="rounded border px-2 py-1.5" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--surface-panel)" }}>
                <dt style={{ color: "var(--ink-secondary)" }}>Needs review</dt>
                <dd className="tabular-money text-left font-semibold">{replayResult.counts.NEEDS_REVIEW}</dd>
              </div>
              <div className="rounded border px-2 py-1.5" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--surface-panel)" }}>
                <dt style={{ color: "var(--ink-secondary)" }}>Other leak</dt>
                <dd className="tabular-money text-left font-semibold">{replayResult.counts.OTHER_LEAK}</dd>
              </div>
              <div className="rounded border px-2 py-1.5" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--surface-panel)" }}>
                <dt style={{ color: "var(--ink-secondary)" }}>No leak</dt>
                <dd className="tabular-money text-left font-semibold">{replayResult.counts.NO_LEAK}</dd>
              </div>
              <div className="rounded border px-2 py-1.5" style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--surface-panel)" }}>
                <dt style={{ color: "var(--ink-secondary)" }}>Failed</dt>
                <dd className="tabular-money text-left font-semibold">{replayResult.counts.FAILED}</dd>
              </div>
            </dl>
          </div>

          <div className="overflow-x-auto">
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
                  <th className="py-2 pr-3 font-medium">Engine status</th>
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
                        <span className="ml-1 font-sans text-xs" style={{ color: "var(--status-warn-ink)" }}>
                          ({run.ruleViolations[0]})
                        </span>
                      )}
                      {run.errorReason && (
                        <span className="ml-1 font-sans text-xs" style={{ color: "var(--status-loss-ink)" }}>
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

      {recordedExample && showRecorded && (
        <div
          className="mt-5 rounded-md border p-4 sm:p-5"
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

          <div className="mt-3 overflow-x-auto">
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
                    <td className="tabular-money py-2 pr-3 text-left">{call.step}</td>
                    <td className="py-2 pr-3 font-code text-xs">{call.agentSource}</td>
                    <td className="py-2 pr-3 font-code text-xs">{call.toolName}</td>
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
