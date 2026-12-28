# Progress

**Branch:** `build/full`
**Current stage:** 1 (`stages/STAGE-1-CORE-ENGINE.md`)
**Next task:** 1.5

## Stage gates
- [ ] Stage 1: core engine, verified by stage review
- [ ] Stage 2: loss path, verified by stage review
- [ ] Stage 3: plain-English rules and agent replay, verified by stage review
- [ ] Owner check: not done (user talked to 3 shop owners, at least 2 say the problem is real)
- [ ] Stage 4: leak report, verified by stage review
- [ ] Stage 5: benchmark and launch, verified by stage review

Under decision D-31, the agent runs Stages 1 to 5 in order on `build/full` with
one local commit per task and a stage-end review report. The owner check stays
marked "not done" and does not block Stage 4. Work that requires external
accounts, API keys, closed sets, interviews, deployment or video is marked
`WAITING FOR USER`.

Not in the current plan: `stages/LATER-LIMIT-REPLAY.md`.

## Owner feedback
| Date | Shop type | Says the problem is real? | Would change a rule? | Notes |
|---|---|---|---|---|

Do not write owner names or customer data here.

## Stage reports

## Log
| Date | Task | Status | Result | Check output |
|---|---|---|---|---|
| 2026-12-29 | 1.1 | DONE | Next.js 16.5.3, React 19, Tailwind 4, strict TS, Vitest, fast-check, ESLint engine boundaries | `npm run check` passed (1 test, 0 vulns) |
| 2026-12-29 | 1.2 | DONE | Integer minor-unit `parseMoney` and `formatMoney` in `src/engine/money.ts` | `npm run check` passed (11 tests) |
| 2026-12-29 | 1.3 | DONE | Order types, classification, leakAmount, smallestCause, test fixture CSV helper | `npm run check` passed (16 tests, both floors match fixture) |
| 2026-12-29 | 1.4 | DONE | Leak report summary totals, review counts and source groups (`src/engine/report.ts`) | `npm run check` passed (21 tests, both floors match fixture) |
