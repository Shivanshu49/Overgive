import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LossPathInputSchema } from "@/engine/rules";

interface BenchmarkSet {
  id: string;
  name: string;
  unclear: boolean;
  product: { price: number; cost: number };
  floor: number;
  events: string[];
  maxSteps: number;
  rules: unknown[];
  handLabel: {
    hasLeak: boolean;
    shortestSteps: number | null;
    largestProfit: number | null;
  };
}

describe("Stage 5.1 open benchmark test sets", () => {
  const filePath = path.resolve(
    import.meta.dirname,
    "../../benchmark/open-sets.json",
  );
  const data = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
    sets: BenchmarkSet[];
  };

  it("contains 20 valid open sets (10 leak, 10 no-leak) including multi-step and unclear cases", () => {
    expect(data.sets).toHaveLength(20);
    const leaks = data.sets.filter((s) => s.handLabel.hasLeak);
    const noLeaks = data.sets.filter((s) => !s.handLabel.hasLeak);
    const unclear = data.sets.filter((s) => s.unclear);

    expect(leaks).toHaveLength(10);
    expect(noLeaks).toHaveLength(10);
    expect(unclear.length).toBeGreaterThanOrEqual(2);

    const ids = new Set<string>();
    for (const set of data.sets) {
      expect(ids.has(set.id)).toBe(false);
      ids.add(set.id);
      const parsed = LossPathInputSchema.safeParse({
        product: set.product,
        floor: set.floor,
        events: set.events,
        maxSteps: set.maxSteps,
        rules: set.rules,
      });
      expect(parsed.success, `${set.id} should match LossPathInputSchema`).toBe(
        true,
      );
    }
  });
});
