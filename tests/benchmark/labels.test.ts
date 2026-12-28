import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { GiveawayRule } from "@/engine/rules";
import { bruteForceLossSearch } from "../helpers/brute-force-search";

interface BenchmarkSet {
  id: string;
  name: string;
  product: { price: number; cost: number };
  floor: number;
  events: string[];
  maxSteps: number;
  rules: GiveawayRule[];
  handLabel: {
    hasLeak: boolean;
    shortestSteps: number | null;
    largestProfit: number | null;
  };
}

function loadBenchmarkFile(filePath: string): BenchmarkSet[] {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
    sets: BenchmarkSet[];
  };
  return raw.sets;
}

describe("Stage 5.3 independent brute-force verification of hand-made labels", () => {
  const openPath = path.resolve(
    import.meta.dirname,
    "../../benchmark/open-sets.json",
  );
  const openSets = loadBenchmarkFile(openPath);

  for (const item of openSets) {
    it(`${item.id} (${item.name}) matches independent brute-force oracle`, () => {
      const oracle = bruteForceLossSearch({
        price: item.product.price,
        cost: item.product.cost,
        floor: item.floor,
        events: item.events,
        rules: item.rules,
        maxSteps: item.maxSteps,
      });

      const oracleHasLeak =
        oracle.status === "LEAK_FOUND" || oracle.status === "BASE_LOSS";
      expect(oracleHasLeak).toBe(item.handLabel.hasLeak);
      expect(oracle.shortestLength).toBe(item.handLabel.shortestSteps);
      expect(oracle.largestProfit).toBe(item.handLabel.largestProfit);
    });
  }

  // Automatically verifies closed sets too once external author delivers benchmark/closed-sets.json
  const closedPath = path.resolve(
    import.meta.dirname,
    "../../benchmark/closed-sets.json",
  );
  if (fs.existsSync(closedPath)) {
    const closedSets = loadBenchmarkFile(closedPath);
    for (const item of closedSets) {
      it(`closed ${item.id} (${item.name}) matches independent brute-force oracle`, () => {
        const oracle = bruteForceLossSearch({
          price: item.product.price,
          cost: item.product.cost,
          floor: item.floor,
          events: item.events,
          rules: item.rules,
          maxSteps: item.maxSteps,
        });
        const oracleHasLeak =
          oracle.status === "LEAK_FOUND" || oracle.status === "BASE_LOSS";
        expect(oracleHasLeak).toBe(item.handLabel.hasLeak);
        expect(oracle.shortestLength).toBe(item.handLabel.shortestSteps);
        expect(oracle.largestProfit).toBe(item.handLabel.largestProfit);
      });
    }
  }
});
