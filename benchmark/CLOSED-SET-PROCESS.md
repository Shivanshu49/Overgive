# Closed Benchmark Set Authoring Process (Task 5.2)

Status: **WAITING FOR USER** (requires another person to author 10 closed rule sets).

## Rules for keeping the closed set valid
1. Ask a second person who did not write Crossfire's code or `benchmark/open-sets.json` to write 10 rule sets:
   - 5 sets that cause profit < floor within 6 steps.
   - 5 sets that do not cause profit < floor within 6 steps.
   - Include at least 2 multi-step combinations (3 or more steps) and at least 2 unclear/ambiguous wording cases.
2. Save the completed file as `benchmark/closed-sets.json` using the exact schema in `benchmark/closed-sets.template.json`.
3. Keep `benchmark/closed-sets.json` sealed until the Crossfire code is frozen for evaluation.
4. Record the author role (no personal data required), date authored, date unsealed, and commit SHA of the frozen code in the log below.
5. After unsealing and running the benchmark, if you change Crossfire code to fix an error discovered on `benchmark/closed-sets.json`, that set is no longer closed. Record that fact honestly in `benchmark/RESULTS.md`.

## Process log
| Event | Date | Commit SHA | Notes |
|---|---|---|---|
| Template created | 2026-12-29 | `build/full` | Waiting for external author to write 10 closed sets |
| Closed sets delivered | Pending | — | WAITING FOR USER |
| Code frozen before unsealing | Pending | — | WAITING FOR USER |
| Closed sets unsealed and evaluated | Pending | — | WAITING FOR USER |
