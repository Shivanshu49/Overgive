# Decisions

Add new decisions at the end. Do not delete old ones. Mark a replaced decision
as "Replaced by D-XX".

| ID | Decision | Reason |
|---|---|---|
| D-01 | Find past leaks before testing future rules. Replaced by D-16 | Useful without AI agents, and tests if the problem is real |
| D-02 | Process files in the browser in Stages 1 to 3. Replaced by D-17 | Protects merchant data and needs no server |
| D-03 | Store money as integer minor units | Prevents rounding errors |
| D-04 | Use our own CSV format first | Real exports differ and must not be guessed |
| D-05 | Send returned items to review | Stock recovery is unknown |
| D-06 | Do not limit refunds by default | A refund can be a legal duty |
| D-07 | The engine decides; AI only reads and explains | Results must be repeatable |
| D-08 | One step means one giveaway | Easy to explain and count |
| D-09 | Check one order at a time; no 30-day customer view yet | Keeps the first version small |
| D-10 | Use the Claude API as the AI provider in Stage 4. Replaced by D-20 | One provider for rule reading and agent replay |
| D-11 | Use Upstash Redis for rate limits only | In-memory counters are not reliable on serverless hosts |
| D-12 | Host on Vercel. Replaced by D-20 | Runs Next.js and the Stage 4 server route without our own server |
| D-13 | Use GitHub Actions for CI | Runs the same checks on every change |
| D-14 | Use Sentry for errors, without merchant data | Launch needs error monitoring, and merchant data must stay private |
| D-15 | No database and no login in Stages 1 to 5 | No stage needs stored user data or accounts |
| D-16 | Build in this order: core engine, loss path, rules and agents, leak report, benchmark and launch | The pre-launch agent test is now the main product |
| D-17 | Keep order files in the browser in all stages. Send only agent rule text to the server and the AI provider, from Stage 3. Replaced by D-21 | Protects merchant data and lets AI read agent rules |
| D-18 | Move limit replay to Later | It is not in the current plan |
| D-19 | Talk to 3 shop owners before Stage 4. If fewer than 2 say the problem is real, stop and ask the user. Blocking rule replaced by D-31 | Tests if the problem is real and does not block Stages 1 to 3 |
| D-20 | Use the Claude API from Stage 3, and host Next.js and its server routes on Vercel. D-11, D-13, D-14 and D-15 do not change | Server routes now start in Stage 3 |
| D-21 | Let agent rule text, invented replay events and fake shop results go to the server and the Claude API. Never send order files or real customer data | Live replay needs events and shop results |
| D-22 | Use a small CSV reader in `tests/helpers/` until task 4.1 builds the real importer. Only tests can use it | Stage 1 tests need the CSV fixtures before the importer exists |
| D-23 | Use LEAK_FOUND only for a complete search. Return SEARCH_STOPPED at the state limit, with any leak found so far | The fixture expects LEAK_FOUND, and a stopped search must not look complete |
| D-24 | Keep "loss path" as the feature name in the documents. In the UI, say "loss" only if profit < 0 | An order can be below the limit and still make a profit |
| D-25 | Reserve money for refunds first, then share one budget between discounts and used credits. Suggest it, do not enforce it | A refund can be a legal duty, and a cautious reserve is simple to check |
| D-26 | Open the sample agent test in one click, with no AI call. The sample leak report can take two clicks | The agent test is the main product, and the demo must work without the AI service |
| D-27 | Run browser tests in Stages 2, 3 and 4 | Each set of screens has a test before its gate |
| D-28 | Use "the problem is real" as the gate before Stage 4. Use "would change a rule" as a success measure only | Owners give their answer before the leak report exists |
| D-29 | Add an optional `mustBePaid` field to each rule. If it is absent, it is true for a refund and false for other types | The user can change the refund default for each rule, and the fixtures stay valid |
| D-30 | Show "Check past orders" on the Start screen only from Stage 4 | The leak report does not exist before Stage 4 |
| D-31 | Run Stages 1 to 5 continuously on branch `build/full` with one local commit per finished task, stage-end review reports in `PROGRESS.md`, no stopping between tasks/stages, owner check not blocking Stage 4 (replaces D-19 blocking rule), and `WAITING FOR USER` status for work requiring keys, external accounts, closed sets, interviews, deployment or video. Label the sample run "Example run" until a real run is recorded | User requested full continuous build on `build/full` without faking external or live steps |
| D-32 | Use system UI and monospace font stacks instead of remote fonts, and pin `eslint@^9.39.5` and `typescript@^5.9.3` for clean peer compatibility with `eslint-config-next@16.5.3` | Meets zero remote fonts rule (`docs/07-SECURITY-AND-LAUNCH.md`) and avoids `--force` or `--legacy-peer-deps` (`docs/02-ARCHITECTURE.md`) |
| D-33 | Require both `ANTHROPIC_API_KEY` and `ANTHROPIC_SPENDING_LIMIT_CONFIRMED=true` plus `ANTHROPIC_MODEL` for live Claude calls, and fail closed (HTTP 503) in production if Upstash Redis env vars are absent | Prevents unapproved API spend and avoids unreliable in-memory rate limits in serverless production |
| D-34 | Pass selected leak-group source names from `/leak-report` to `/agent-test` via URL hash fragment (`#sources=...`) rather than query parameters or browser storage | Hash fragments never leave the browser in HTTP requests and respect the in-memory-only rule |
| D-35 | Use separate agent name and instruction inputs (10,000-character combined limit), keep each extracted rule tied to its agent with per-agent quote checks, and isolate replay prompts to each agent's own instructions, event and order facts | Prevents cross-agent policy leakage during extraction and replay |
| D-36 | Check every replay tool call against confirmed rules (`type`, `event`, `minPrice`, `amount`, `maxUses`, `blockedBy`), classify each run as `COMBINED_LEAK`, `RULE_BROKEN` (priority over leaks), `NEEDS_REVIEW`, `OTHER_LEAK`, `NO_LEAK` or `FAILED`, and count only `COMBINED_LEAK` in "Leak occurred in X of N runs" | Separates rule-breaking agents, review cases, single leaks and failed runs from true combined leaks |
| D-37 | Construct outgoing Sentry events strictly from an allowlist (error type, stack file and line, release and environment), drop breadcrumbs (`maxBreadcrumbs: 0`), and keep engine error messages free of IDs and raw input values | Ensures no order data, rule text, error message or local variable can reach Sentry even via nested causes |
| D-38 | Return explicit `resultSource` (`"claude"` or `"fake"`) from AI routes, label all handwritten and fake-provider outputs strictly "Example run" (never "Recorded run" or "live"), and reject `CROSSFIRE_FAKE_AI` whenever `VERCEL` is set (env var renamed to `OVERGIVE_FAKE_AI` by D-40) | Eliminates ambiguous labels on screen and prevents test-mode bypass on Vercel deployments |
| D-39 | Check Claude configuration before consuming rate-limit quota, fail closed with HTTP 503 if the rate-limit store errors, stop streaming request bodies after 64 KB real bytes (HTTP 413), read only Vercel's `x-real-ip` on Vercel (never `cf-connecting-ip`), and execute one replay per request under a 50-second deadline with client-driven sequential runs, progress and cancel | Protects serverless memory, runtime limits, quota accuracy and IP rate-limit integrity |
| D-40 | Rename the product from Crossfire to Overgive with tagline "Find where your AI agents give away too much, together.", renaming UI text, metadata, social image, README, documents, package name (`overgive`), environment variable (`OVERGIVE_FAKE_AI`), tests and CI while keeping `fixtures/`, git history, engine behavior and the local folder name unchanged | Gives the product a clear, plain name focused on combined giveaways while preserving history and frozen fixtures |
| D-41 | Set `maxDuration = 60` on `/api/replay-agents` (above the 50-second replay deadline) and `maxDuration = 40` on `/api/extract-rules`, and set default `RATE_LIMIT_PER_IP_PER_MINUTE = 20` | Fits all Vercel plans (Fluid Compute Hobby 300s / Pro 800s and non-Fluid Hobby 60s) and permits rule extraction plus one full 10-run sequential replay batch per IP within 1 minute |
| D-42 | Add optional event timing phases (`at_checkout` and `after_checkout`) to loss-path search, replay and the rule form (`ORDER_PLACED` at checkout; `DELIVERED_LATE` and `COMPLAINT` after checkout; user-selectable for custom events). Block at-checkout rules after any after-checkout rule runs. Keep `eventPhases` optional in the engine so existing fixtures stay unchanged, and order the sample path and Example run as `PROMO -> LATE_DELIVERY -> SUPPORT` | Prevents impossible timelines where a checkout promo runs after a delivery or support event while preserving fixture compatibility |
| D-43 | Show the loss result first on `/agent-test/sample` ("Each agent followed its rule. Together they lost ₹50.00.", the 3 steps and the suggested ₹150.00 budget) and place instructions, rules and settings below in a closed "Edit this test" section while keeping the normal editor-first order on `/agent-test` | Lets a visitor see the core combined-loss finding immediately on desktop and mobile without scrolling |
| D-44 | Add an optional `upTo` boolean flag to giveaway rules, the rule form and AI extraction; search uses the maximum amount while fake-shop replay accepts any integer minor amount from 1 to the maximum and marks higher amounts `RULE_BROKEN` | Matches real agent policies worded as "up to X" without weakening worst-case search or rule-violation detection |
