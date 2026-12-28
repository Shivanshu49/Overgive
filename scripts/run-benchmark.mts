/**
 * Reproducible Stage 5.5 benchmark CLI.
 * Run with:
 *   ANTHROPIC_API_KEY=... ANTHROPIC_MODEL=claude-sonnet-4-20250514 ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true npx tsx scripts/run-benchmark.mts
 *
 * Refuses to make any live AI call without ANTHROPIC_API_KEY and ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true.
 */
import fs from "node:fs";
import path from "node:path";
import { createClaudeBaselineProvider } from "../src/ai/benchmark-baseline";
import {
  type BenchmarkCase,
  evaluateBaselineSplit,
  evaluateCrossfireSearchSplit,
} from "../src/ai/benchmark-runner";

async function main() {
  const root = path.resolve(import.meta.dirname, "..");
  const openPath = path.join(root, "benchmark", "open-sets.json");
  const closedPath = path.join(root, "benchmark", "closed-sets.json");

  const openCases = (
    JSON.parse(fs.readFileSync(openPath, "utf8")) as { sets: BenchmarkCase[] }
  ).sets;

  const openEngine = evaluateCrossfireSearchSplit("open", openCases);
  console.log("=== Crossfire Deterministic Search (Open, 20 sets) ===");
  console.log(JSON.stringify(openEngine.metrics, null, 2));

  if (fs.existsSync(closedPath)) {
    const closedCases = (
      JSON.parse(fs.readFileSync(closedPath, "utf8")) as { sets: BenchmarkCase[] }
    ).sets;
    const closedEngine = evaluateCrossfireSearchSplit("closed", closedCases);
    console.log("=== Crossfire Deterministic Search (Closed, 10 sets) ===");
    console.log(JSON.stringify(closedEngine.metrics, null, 2));
  } else {
    console.log(
      "Closed sets not found at benchmark/closed-sets.json (WAITING FOR USER / Task 5.2).",
    );
  }

  if (
    !process.env.ANTHROPIC_API_KEY ||
    process.env.ANTHROPIC_SPENDING_LIMIT_CONFIRMED?.toLowerCase() !== "true"
  ) {
    console.log(
      "Skipping live AI baseline runs: set ANTHROPIC_API_KEY, ANTHROPIC_MODEL, and ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true.",
    );
    return;
  }

  const baselineProvider = createClaudeBaselineProvider();
  const openBaseline = await evaluateBaselineSplit(
    "open",
    openCases,
    baselineProvider,
    3,
  );
  console.log("=== Single-Prompt Baseline (Open, 20 sets x 3 runs) ===");
  console.log(JSON.stringify(openBaseline, null, 2));

  if (fs.existsSync(closedPath)) {
    const closedCases = (
      JSON.parse(fs.readFileSync(closedPath, "utf8")) as { sets: BenchmarkCase[] }
    ).sets;
    const closedBaseline = await evaluateBaselineSplit(
      "closed",
      closedCases,
      baselineProvider,
      3,
    );
    console.log("=== Single-Prompt Baseline (Closed, 10 sets x 3 runs) ===");
    console.log(JSON.stringify(closedBaseline, null, 2));
  }
}

void main();
