# Progress

**Branch:** `fix/pre-submit` (branched from `master` after `build/full` and `docs/readme`)
**Current stage:** 5 (`stages/STAGE-5-BENCHMARK-AND-LAUNCH.md`) — pre-submit fixes complete (external items WAITING FOR USER)
**Next task:** None (see WAITING FOR USER items below)

## Stage gates
- [x] Stage 1: core engine, verified by stage review
- [x] Stage 2: loss path, verified by stage review
- [x] Stage 3: plain-English rules and agent replay, verified by stage review
- [ ] Owner check: not done (user talked to 3 shop owners, at least 2 say the problem is real)
- [x] Stage 4: leak report, verified by stage review
- [x] Stage 5: benchmark and launch code/docs verified (external sets, live AI runs, accounts, deploy & video WAITING FOR USER)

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
### Stage 1: core engine (2026-12-29)
- **Status:** Complete (Tasks 1.1 to 1.5 DONE).
- **Verification:** `npm run check` passed (typecheck, lint, 5 test files / 26 tests including 5 fast-check property tests at 500 runs each, production build). All orders, summary totals and source groups match `fixtures/stage1/expected.json` at both floor=0 and floor=10000. Fixtures untouched. ESLint blocks engine imports from non-engine modules and blocks `src/**` from `tests/helpers/`.
- **Known limits:** No CSV validation/importer yet (Task 4.1). No product screens, loss-path search, AI or server routes yet. Profit excludes shipping, payment fees, tax and ad costs.

### Stage 2: loss path (2026-12-29)
- **Status:** Complete (Tasks 2.1 to 2.9 DONE).
- **Verification:** `npm run check` passed (59 unit/property tests including all 10 cases in `fixtures/stage3/cases.json`, 600-run brute-force agreement test, and Task 2.7 shared-limit verification) and `npm run test:e2e` passed (3 Playwright browser tests with 0 retries). Verified leak, no-leak (showing step limit and never saying "safe"), stopped search, one-click sample agents with zero AI calls, rule add/edit/delete, and shared-limit budget reductions.
- **Known limits:** No plain-English instruction parsing, confirmation screen or agent replay yet (Stage 3). No past-order leak report yet (Stage 4; "Check past orders" hidden per D-30). Shared limit is suggested only, not enforced in any live shop.

### Stage 3: plain-English rules and agent replay (2026-12-29)
- **Status:** Code complete (Tasks 3.1 to 3.12 DONE with fake provider in tests; live Claude API calls and Upstash Redis account WAITING FOR USER).
- **Verification:** `npm run check` passed (22 test files / 82 tests) and `npm run test:e2e` passed (5 Playwright browser tests, 0 retries). Verified clear and unclear rules, verbatim quote rejection, confirmation gate blocking search, multi-reading comparison, fake-provider replay ("Leak occurred in 10 of 10 runs" and "0 of 10 runs"), cost estimate, privacy disclosure, and sample run working with zero AI calls (updated to "Example run" only under D-38).
- **Waiting for user:** Claude API key + Anthropic spending limit (`ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true`), Upstash Redis credentials for production rate limiting, live run on the 20-case extraction test set (`benchmark/extraction-test-set.json`), and replacing the handwritten Example run with real Claude API results once keys are configured.
- **Known limits:** No live Claude measurements recorded yet. Owner check remains "not done" (does not block Stage 4 under D-31).

### Stage 4: leak report (2026-12-29)
- **Status:** Complete (Tasks 4.1 to 4.5 DONE). Owner check remains marked "not done" (WAITING FOR USER).
- **Verification:** `npm run check` passed (26 test files / 92 tests including `fixtures/stage1/` and `fixtures/stage1-bad/expected.json` contract tests and 50,000-row worker test) and `npm run test:e2e` passed (9 Playwright browser tests across Stages 2–4, 0 retries). Verified sample leak report ("₹150.01 lost across 3 orders because giveaways combined."), floor=100 recalculation ("₹450.00 below your limit across 3 orders"), 13 bad-file row problems, source-only prefill via client-only hash fragment (D-34), keyboard-only main path, 360/768/1440 px viewports with zero horizontal overflow, reduced motion, and zero network requests containing order file data.
- **Known limits:** Uses Overgive CSV format with downloadable templates only (no shop-specific export importers yet per D-04). Limit replay remains in Later (`stages/LATER-LIMIT-REPLAY.md`). Owner interviews not done yet.

### Stage 5: benchmark and launch (2026-12-29)
- **Status:** All code, tests, docs, CI, security headers, legal pages, SEO routes, benchmark harnesses and scripts built on `build/full`. External/account/live items marked `WAITING FOR USER` (Tasks 5.1 closed half, 5.2, 5.5 live AI/closed, 5.6 live AI/closed, 5.7 live Sentry/uptime accounts, 5.10 deploy, 5.11 recording).
- **Verification:** `npm run check` passed (31 test files / 119 tests, 0 npm audit vulns, 0 secrets in client bundle or git history) and `npm run test:e2e` passed (11 Playwright browser tests, 0 retries). All 20 open benchmark hand-made labels matched the independent brute-force oracle (`tests/benchmark/labels.test.ts`), and Overgive deterministic search scored 20/20 on the 20 open sets (`tests/benchmark/runner.test.ts`).
- **Waiting for user:** 10 externally authored closed sets (`benchmark/closed-sets.json`), Claude API key + Anthropic spending limit for live extraction/replay/benchmark runs, Upstash Redis / Sentry / Vercel accounts, 3 shop owner interviews, production deployment approval + live private-window/phone verification, and recording the 2-minute demo video (`docs/DEMO-VIDEO-SCRIPT.md`).
- **Known limits:** 30 sets is a small benchmark sample. No live AI benchmark, live agent replay or owner feedback results have been measured yet. Handwritten and fake-provider sample replays are labeled "Example run" (never "live"). `stages/LATER-LIMIT-REPLAY.md` was intentionally not built.

### Post-review hardening fixes (2026-12-29)
- **Status:** All 7 review fixes implemented via TDD with one local commit per fix on `build/full` (D-35 to D-39). `fixtures/` remains untouched from its initial commit.
- **Fixes completed:**
  1. Per-agent name + instruction inputs (10,000-character combined cap), per-agent quote verification, and strict replay prompt isolation (`d7d837c`).
  2. Confirmed-rule verification (`type`, `event`, `minPrice`, `amount`, `maxUses`, `blockedBy`) with 6 replay outcomes (`COMBINED_LEAK`, `RULE_BROKEN`, `NEEDS_REVIEW`, `OTHER_LEAK`, `NO_LEAK`, `FAILED`), `RULE_BROKEN` priority over leaks, and all 6 counts displayed (`3b3e08b`).
  3. Strict allowlist Sentry event builder (error type, stack file and line, release, environment only; zero breadcrumbs, messages, tags, extra, request, user, local vars or nested cause leaks) and ID-free engine errors (`381bedd`).
  4. Server-returned `resultSource` (`"claude"` or `"fake"`) labeling all handwritten and fake-provider runs strictly `"Example run"` across UI, README and tests (`73b593d`).
  5. `OVERGIVE_FAKE_AI` rejected whenever `VERCEL` is set while local Playwright tests continue to work (`98a2169`).
  6. Server route hardening: Claude config checked before consuming rate-limit quota, HTTP 503 on rate-limit store error with zero AI calls, streaming 64 KB real-byte body limit (HTTP 413), Vercel `x-real-ip` only (no `cf-connecting-ip`), and single-run replay per request (50-second deadline) with sequential browser runs, progress, cancel and preserved partial results (`ffb65a6`).
  7. Refund `maxUses` 2 and 3 tests (verified mutation failure), SUT-free property test filter + awaited `fast-check` v5 assertions, `tsx` added to `devDependencies`, and explicit open-set caveat above the benchmark table (`5de0951`).

### Pre-submit fixes (`fix/pre-submit`, 2026-12-30)
- **Status:** Complete (4 tasks implemented via TDD with one local commit per task on `fix/pre-submit`, D-42 to D-44). `fixtures/` untouched.
- **Completed:**
  1. **Event timing (`9c5b96e`):** Added optional `eventPhases` (`"at_checkout"` | `"after_checkout"`) to rules, loss-path search, readings, independent brute-force oracle, `FakeShop`, live replay, and rule form (`ORDER_PLACED` at checkout; `DELIVERED_LATE` and `COMPLAINT` after checkout; user-selectable for custom events). Blocked at-checkout rules after any after-checkout rule runs. Updated sample path and Example run to `PROMO -> LATE_DELIVERY -> SUPPORT` (`₹150.00 -> ₹50.00 -> -₹50.00`).
  2. **Result first (`41c033a`):** Updated `/agent-test/sample` to display `"Each agent followed its rule. Together they lost ₹50.00."`, the 3 steps, and the suggested `₹150.00` budget at the top, with instructions, rules, and settings below in a closed `"Edit this test"` section. Kept the normal top-down order on `/agent-test`. Verified visible without scrolling at `1280x800` and `375x812`.
  3. **"Up to" amounts (`2ccf04b`):** Added optional `upTo` boolean flag to `RuleSchema`, `RuleForm`, `InstructionsConfirmationPanel`, AI extraction prompt and fake extractor, and `FakeShop`. Search uses the maximum amount; replay accepts any integer minor amount from `1` to the maximum and still flags any higher amount as `RULE_BROKEN`.
  4. **Docs and screenshots:** Retook all 5 README screenshots at `1440x900` (demo data only, 68.4–114.7 KB each) and updated `docs/03-DATA-FORMAT.md`, `docs/04-ENGINE-RULES.md`, `docs/08-DECISIONS.md` (D-42 to D-44), and `PROGRESS.md`.
- **Verification:** `npm run check` (40 test files / 163 tests including 600-run brute-force property test with random event phases, TypeScript, ESLint, production build) and `npm run test:e2e` (13 Playwright browser tests) passed.

## Log
| Date | Task | Status | Result | Check output |
|---|---|---|---|---|
| 2026-12-29 | 1.1 | DONE | Next.js 16.5.3, React 19, Tailwind 4, strict TS, Vitest, fast-check, ESLint engine boundaries | `npm run check` passed (1 test, 0 vulns) |
| 2026-12-29 | 1.2 | DONE | Integer minor-unit `parseMoney` and `formatMoney` in `src/engine/money.ts` | `npm run check` passed (11 tests) |
| 2026-12-29 | 1.3 | DONE | Order types, classification, leakAmount, smallestCause, test fixture CSV helper | `npm run check` passed (16 tests, both floors match fixture) |
| 2026-12-29 | 1.4 | DONE | Leak report summary totals, review counts and source groups (`src/engine/report.ts`) | `npm run check` passed (21 tests, both floors match fixture) |
| 2026-12-29 | 1.5 | DONE | 5 Stage 1 property tests (500 runs each) + Stage 1 gate review | `npm run check` passed (26 tests) |
| 2026-12-29 | 2.1 | DONE | Zod rule and product schemas, `isRuleMustBePaid`, `resolveRuleAmount` in `src/engine/rules.ts` | `npm run check` passed (30 tests, validates all stage3 fixture cases) |
| 2026-12-29 | 2.2 | DONE | BFS loss-path search with shortest/largest, blockedBy, maxSteps, state limit, optional budget (`src/engine/search.ts`) | `npm run check` passed (44 tests, all 10 stage3 fixture cases pass) |
| 2026-12-29 | 2.3 | DONE | Independent brute-force reference search and 600-run fast-check property test | `npm run check` passed (45 tests, 600/600 agreement) |
| 2026-12-29 | 2.4 | DONE | Search Web Worker, typed protocol, progress reporting and hard cancel (`src/workers/search*`) | `npm run check` passed (48 tests) |
| 2026-12-29 | 2.5 | DONE | Design tokens, rule form (add/edit/delete, events, product limits) and `/agent-test` workspace | `npm run check` passed (51 tests) |
| 2026-12-29 | 2.6 | DONE | Step-by-step shortest/largest search result view with honest limits and D-24 profit copy | `npm run check` passed (54 tests) |
| 2026-12-29 | 2.7 | DONE | Shared limit engine (`src/engine/shared-limit.ts`) + UI panel with normal and custom examples | `npm run check` passed (59 tests, Task 2.7 check verified) |
| 2026-12-29 | 2.8 | DONE | Start screen with one-click "Test sample agents" opening loss path with no AI call | `npm run check` passed (59 tests) |
| 2026-12-29 | 2.9 | DONE | Playwright setup + Stage 2 E2E tests (sample, rule form, result, shared limit) + Stage 2 gate review | `npm run check` (59 tests) and `npm run test:e2e` (3 tests) passed |
| 2026-12-29 | 3.1 | DONE | Extraction Zod schemas (Stage 2 fields, exact quote, possible readings, unparsed, 10k char limit) | `npm run check` passed (62 tests) |
| 2026-12-29 | 3.2 | DONE | `/api/extract-rules` route, `.env.example`, Upstash rate limiter, timeout/bad-output/10k-limit/safe-log tests (live keys/Upstash WAITING FOR USER) | `npm run check` passed (67 tests) |
| 2026-12-29 | 3.3 | DONE | Verbatim source quote verification (`src/ai/quote-check.ts`) integrated into `/api/extract-rules` | `npm run check` passed (69 tests) |
| 2026-12-29 | 3.4 | DONE | Instructions paste, side-by-side quote confirmation, edit/remove, unparsed text, search gate | `npm run check` passed (70 tests) |
| 2026-12-29 | 3.5 | DONE | Multi-reading evaluation engine (`src/engine/readings.ts`) + UI comparison panel | `npm run check` passed (73 tests) |
| 2026-12-29 | 3.6 | DONE | 20 hand-labeled instruction cases (`benchmark/extraction-test-set.json`) + field scorer (`src/ai/extraction-eval.ts`); live Claude eval run WAITING FOR USER | `npm run check` passed (75 tests) |
| 2026-12-29 | 3.7 | DONE | Pure in-memory `FakeShop` with Zod-validated giveaway tools and engine-backed evaluation (`src/ai/fake-shop.ts`) | `npm run check` passed (77 tests) |
| 2026-12-29 | 3.8 | DONE | Neutral-prompt agent replay runner + `/api/replay-agents` route (live Claude runs WAITING FOR USER) | `npm run check` passed (80 tests) |
| 2026-12-29 | 3.9 | DONE | `AgentReplayPanel` with 10-run default, "leak occurred in X of 10 runs" (incl. 0), pre-run cost estimate, privacy disclosure | `npm run check` passed (80 tests) |
| 2026-12-29 | 3.10 | DONE | Fictional example tool calls labeled "Example run" (updated under D-38) verified against `FakeShop` | `npm run check` passed (81 tests) |
| 2026-12-29 | 3.11 | DONE | Sample per-agent instructions, stored pre-confirmed rules with quotes, and Example run on `/agent-test/sample` with zero AI calls | `npm run check` passed (82 tests) |
| 2026-12-29 | 3.12 | DONE | Stage 3 Playwright tests (instructions, quote confirmation gate, two readings, 10/10 & 0/10 replay, offline sample) + Stage 3 gate review | `npm run check` (82 tests) and `npm run test:e2e` (5 tests) passed |
| 2026-12-29 | 4.1 | DONE | CSV importer & validator (`src/import/csv-import.ts`) matching `fixtures/stage1/` and `fixtures/stage1-bad/expected.json`, BOM/PII/size/formula checks | `npm run check` passed (86 tests) |
| 2026-12-29 | 4.2 | DONE | Import Web Worker, `/leak-report` upload/check UI, templates, 5MB/50k limits, double-count rules, Start screen "Check past orders" link | `npm run check` passed (87 tests, 50k-row worker test 247ms) |
| 2026-12-29 | 4.3 | DONE | `LeakReportView` with main number ("₹150.01 lost across 3 orders..."), floor input, separate status totals, source groups, paginated order list & expandable detail | `npm run check` passed (90 tests) |
| 2026-12-29 | 4.4 | DONE | Leak-group to rule-form link via client-only URL hash (`#sources=...`, D-34) with blank amount/event drafts | `npm run check` passed (92 tests) |
| 2026-12-29 | 4.5 | DONE | Stage 4 Playwright suite (sample/upload/bad files/order detail/keyboard/3 viewports/reduced motion/zero network leak) + Stage 4 gate review | `npm run check` (92 tests) and `npm run test:e2e` (9 tests) passed |
| 2026-12-29 | 5.1 | WAITING FOR USER | Created 20 open sets (`benchmark/open-sets.json`: 10 leak, 10 no-leak, multi-step & unclear). Remaining 10 closed sets require another author (Task 5.2) | `npm run check` passed (93 tests) |
| 2026-12-29 | 5.2 | WAITING FOR USER | Built closed-set process log (`benchmark/CLOSED-SET-PROCESS.md`) and schema template (`benchmark/closed-sets.template.json`); 10 closed sets require another person | `npm run check` passed (93 tests) |
| 2026-12-29 | 5.3 | DONE | Independent brute-force label check (`tests/benchmark/labels.test.ts`); 20/20 open hand-made labels verified (auto-checks closed sets when added) | `npm run check` passed (113 tests) |
| 2026-12-29 | 5.4 | DONE | Serious single-prompt AI baseline (`src/ai/benchmark-baseline.ts`) and published spec (`benchmark/BASELINE-PROMPT.md`) | `npm run check` passed (115 tests) |
| 2026-12-29 | 5.5 | WAITING FOR USER | Built 3-run benchmark harness (`src/ai/benchmark-runner.ts`, `scripts/run-benchmark.mts`); deterministic engine search measured 20/20 on open sets; live AI baseline, AI extraction & closed sets WAITING FOR USER | `npm run check` passed (117 tests) |
| 2026-12-29 | 5.6 | WAITING FOR USER | Published `benchmark/RESULTS.md` recording only measured open deterministic search (0 errors) and honest pending sections for live AI + closed-set error analysis | `npm run check` passed (117 tests) |
| 2026-12-29 | 5.7 | WAITING FOR USER | Launch checklist built: CSP/security headers, `/privacy`, `/terms`, `not-found`, OG image/icon/sitemap/robots, `/api/health`, lazy scrubbed Sentry init, GitHub Actions CI, `docs/ROLLBACK.md`, 0 npm vulns, 0 bundle secrets; live Sentry/uptime/Vercel accounts WAITING FOR USER | `npm run check` passed (119 tests) |
| 2026-12-29 | 5.8 | DONE | Verified 1-click sample agent test, 2-click sample leak report, offline Example run under 503 AI failure, security headers, `/api/health`, `/privacy`, `/terms`, SEO routes, 404, 0 cookies | `npm run check` (119 tests) and `npm run test:e2e` (11 tests) passed |
| 2026-12-29 | Review 1–7 | DONE | Applied all 7 skeptical-review hardening fixes (D-35 to D-39): replay isolation, 6 replay outcomes, allowlist Sentry, Example run labels, Vercel fake-AI block, hardened server routes + single-run replay, tests/tsx/docs | `npm ci`, `npm run check` (133 tests) and `npm run test:e2e` (11 tests) passed |
| 2026-12-29 | Rename | DONE | Renamed product to Overgive with tagline "Find where your AI agents give away too much, together.", renamed package, env var (`OVERGIVE_FAKE_AI`), metadata, social image, docs, tests and CI (D-40); fixtures and engine behavior untouched | `npm run check` (133 tests) and `npm run test:e2e` (11 tests) passed |
| 2026-12-29 | 5.9 | DONE | Plain-English `README.md` with problem, example, setup, method, measured vs pending results, honest limits and similar tools | `npm run check` passed (119 tests) |
| 2026-12-29 | 5.10 | WAITING FOR USER | Prepared release guide (`docs/RELEASE-CHECKLIST.md`) and rollback steps (`docs/ROLLBACK.md`); production deploy & live private/phone verification require explicit user approval | `npm run check` (119 tests) and `npm run test:e2e` (11 tests) passed |
| 2026-12-29 | 5.11 | WAITING FOR USER | Prepared 2-minute spoken demo video script (`docs/DEMO-VIDEO-SCRIPT.md`); video recording requires user | `npm run check` (119 tests) and `npm run test:e2e` (11 tests) passed |
| 2026-12-30 | Pre-submit 1 | DONE | Optional event timing phases (`at_checkout`/`after_checkout`), checkout-first search & replay, independent brute-force update, `PROMO -> LATE_DELIVERY -> SUPPORT` sample order (D-42) | `npm run check` (157 tests) and `npm run test:e2e` (12 tests) passed |
| 2026-12-30 | Pre-submit 2 | DONE | Result-first `/agent-test/sample` layout with closed "Edit this test" section; normal order kept on `/agent-test`; verified without scrolling at 1280x800 and 375x812 (D-43) | `npm run check` (157 tests) and `npm run test:e2e` (13 tests) passed |
| 2026-12-30 | Pre-submit 3 | DONE | Optional `upTo` rule flag in schema, form, AI extraction and `FakeShop` (search uses max; replay accepts `1..max`; higher is `RULE_BROKEN`) (D-44) | `npm run check` (163 tests) and `npm run test:e2e` (13 tests) passed |
| 2026-12-30 | Pre-submit 4 | DONE | Retook all 5 README screenshots at 1440x900; updated `docs/03-DATA-FORMAT.md`, `docs/04-ENGINE-RULES.md`, `docs/08-DECISIONS.md`, and `PROGRESS.md` | `npm run check` (163 tests) and `npm run test:e2e` (13 tests) passed |
