# Honest limits and recorded results

This file records the exact boundaries of Overgive and what is measured in this repository.

## Honest limits

- Profit in Overgive equals list price minus product cost minus giveaways (discounts, refunds and used credits). It excludes shipping, payment fees, tax and ad spend.
- Loss-path search evaluates only the rules you confirm and the events you select, up to 6 steps by default (`maxSteps`) and 200,000 states. Overgive never claims a setup is safe or that no leaks are possible outside those bounds.
- Shared per-order limits are suggestions only. Overgive does not connect to or enforce limits in a live store.
- Past-order analysis evaluates one order at a time. It cannot prove how a customer will act under a different policy.
- Browser CSV import accepts up to 5 MB and 50,000 rows per file (`orders.csv` and `giveaways.csv`). Larger files stop before parsing.
- Store CSV exports vary across platforms. Overgive uses its own CSV format with downloadable templates until anonymized store exports are tested.
- Thirty benchmark sets (20 open and 10 closed) is a small evaluation sample.

## Results recorded in this repository

- Core engine and fixture tests: `fixtures/stage1/` matches `fixtures/stage1/expected.json` at both floor 0 and floor 10000. `fixtures/stage1-bad/` matches `fixtures/stage1-bad/expected.json` (13 row problems). All 10 cases in `fixtures/stage3/cases.json` pass.
- Property tests: 500 runs test Stage 1 invariants, and 600 runs compare `searchLossPaths` against an independent brute-force enumerator in `tests/helpers/brute-force-search.ts`.
- Open benchmark search tests: 20 hand-labeled open sets in `benchmark/open-sets.json` match the independent brute-force oracle on 20 of 20 cases. Results are 10 true positives, 10 true negatives, 0 false positives and 0 false negatives.
- Not yet measured (waiting for external inputs): 10 closed benchmark sets (`benchmark/CLOSED-SET-PROCESS.md`) and 3-run live Claude comparisons (`benchmark/RESULTS.md`). Live Claude agent replays and shop owner interviews (`PROGRESS.md`) are also not yet measured.
- Every handwritten or fake-provider replay is labeled `Example run` using the server `resultSource` field until a live Claude API run is recorded.
