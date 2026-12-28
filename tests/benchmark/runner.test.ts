import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  type BenchmarkCase,
  evaluateBaselineSplit,
  evaluateCrossfireSearchSplit,
} from "@/ai/benchmark-runner";

describe("Stage 5.5 benchmark runner and metrics", () => {
  const openPath = path.resolve(
    import.meta.dirname,
    "../../benchmark/open-sets.json",
  );
  const openCases = (
    JSON.parse(fs.readFileSync(openPath, "utf8")) as { sets: BenchmarkCase[] }
  ).sets;

  it("measures Crossfire deterministic search accuracy cleanly on the 20 open sets", () => {
    const summary = evaluateCrossfireSearchSplit("open", openCases);
    expect(summary.split).toBe("open");
    expect(summary.metrics.totalEvaluations).toBe(20);
    expect(summary.metrics.tp).toBe(10);
    expect(summary.metrics.tn).toBe(10);
    expect(summary.metrics.fp).toBe(0);
    expect(summary.metrics.fn).toBe(0);
    expect(summary.metrics.precision).toBe(1);
    expect(summary.metrics.recall).toBe(1);
    expect(summary.metrics.falseAlarms).toBe(0);
    expect(summary.metrics.searchErrors).toBe(0);
    expect(summary.errors).toEqual([]);
  });

  it("runs baseline 3 times per case and computes precision, recall, false alarms, time and cost", async () => {
    const subset = openCases.slice(0, 2); // 2 leak cases
    let callCount = 0;
    const summary = await evaluateBaselineSplit(
      "open",
      subset,
      {
        async evaluate(input) {
          callCount += 1;
          // Deliberately miss one prediction on call 3 to test recall/error reporting
          const miss = callCount === 3;
          return {
            verdict: {
              hasLeak: !miss,
              shortestPath: miss ? null : ["PROMO"],
              largestProfitMinor: miss ? null : -5000,
              reasoning: miss
                ? `Simulated miss on ${input.id}`
                : `Simulated hit on ${input.id}`,
            },
            durationMs: 120,
            inputTokens: 1000,
            outputTokens: 200,
          };
        },
      },
      3,
    );

    expect(callCount).toBe(6);
    expect(summary.runsPerCase).toBe(3);
    expect(summary.metrics.tp).toBe(5);
    expect(summary.metrics.fn).toBe(1);
    expect(summary.metrics.fp).toBe(0);
    expect(summary.metrics.precision).toBe(1);
    expect(summary.metrics.recall).toBeCloseTo(5 / 6, 5);
    expect(summary.metrics.estimatedCostUsd).toBeGreaterThan(0);
    expect(summary.errors).toHaveLength(1);
  });
});
