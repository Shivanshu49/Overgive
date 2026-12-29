# Overgive

**Find where your AI agents give away too much, together.**

Overgive tests AI agents for online shops before launch. It finds how separate agents that each obey their own rules can combine to lose money on one order. It also reads past order CSV files in your browser to show where discounts, refunds and used credits already combined below your profit limit.

## The problem

An online shop often runs separate agents or policies for promo discounts, late-delivery refunds and support credits. Each rule looks acceptable on its own. Together they can cost more than the profit on the order.

Worked example:

- List price is ₹1,000.00 and product cost is ₹750.00. Profit before giveaways is ₹250.00.
- Promo discount gives ₹100.00.
- Late-delivery refund gives ₹100.00.
- Support credit gives ₹100.00.
- Total giveaways equal ₹300.00. Final profit is -₹50.00.

No single rule caused the loss. The three rules combined to cause it.

## How Overgive works

Overgive uses one pure TypeScript engine (`src/engine/`) for both parts. All money values are exact integer minor units (paise or cents). The engine has no network, clock, random or AI calls. AI never decides whether a leak exists. The engine decides.

1. Pre-launch agent test (`/agent-test` and `/agent-test/sample`):
   - Enter a separate name and instruction text for each agent (up to 10,000 characters total; optional extraction sent to our server and the Claude API) or enter rules directly in the form.
   - Each extracted rule keeps its agent. Overgive rejects any extracted rule whose quote does not appear verbatim in that agent's own instructions.
   - Confirm, edit or remove every extracted rule before the search can run.
   - For unclear rules, Overgive runs the search under each reading and reports whether the threshold is crossed in all readings or only some.
   - Breadth-first search checks all permitted rule combinations up to `maxSteps` (default 6) and 200,000 states in a Web Worker. It returns the shortest path and the largest path.
   - Shared limit calculation reserves full amounts (`amount * maxUses`) for must-be-paid rules (refunds by default) and suggests one shared per-order budget for limited rules.
   - Agent replay gives each agent only its own instructions, its event and needed order facts in an in-memory fake shop with no payment keys. Every tool call is checked against confirmed rules (`type`, `event`, `minPrice`, `amount`, `maxUses`, `blockedBy`). Each run is reported as `COMBINED_LEAK`, `RULE_BROKEN` (priority over leaks), `NEEDS_REVIEW`, `OTHER_LEAK`, `NO_LEAK` or `FAILED`. The server executes one run per request with a 50-second deadline while the browser starts `N` runs sequentially with live progress, cancel and preserved partial results. "Leak occurred in X of N runs" counts only `COMBINED_LEAK`, and all other counts are shown. Handwritten and fake-provider runs are labeled "Example run" using the server's explicit `resultSource`.
2. Past-order leak report (`/leak-report`):
   - Load `orders.csv` and `giveaways.csv` (up to 5 MB and 50,000 rows per file) or click "Load sample data".
   - All CSV parsing and classification run in a browser Web Worker in memory only. Your files stay in the browser and are never uploaded, logged or stored in localStorage or IndexedDB.
   - Invalid rows are never dropped silently. The check screen lists every row problem before you continue with valid rows.
   - Orders marked `NEEDS_REVIEW` are never added to loss totals.
   - Any combined-leak source group can open `/agent-test` with only the source names pre-filled via a client-only URL hash fragment. Overgive never guesses amounts or events.

## Quick start

Requirements: Node.js 22 or newer and npm.

1. Install dependencies:
   ```bash
   npm ci
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000`.
4. Click "Test sample agents" to open the sample loss path and Example run in one click with no AI call.
5. Click "Check past orders" and then "Load sample data" to see the sample leak report in two clicks.

## Environment variables

Copy `.env.example` to `.env.local` only if you want live Claude API rule extraction, live agent replay, Upstash Redis rate limiting or Sentry error reporting. Never commit `.env` or `.env.local`.

- `ANTHROPIC_API_KEY`: server-only Claude API key.
- `ANTHROPIC_SPENDING_LIMIT_CONFIRMED`: set to `true` only after you configure a spending limit in the Anthropic console.
- `ANTHROPIC_MODEL`: Claude model identifier used by server routes and benchmark scripts.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`: Upstash Redis credentials for per-IP (using Vercel's `x-real-ip` on Vercel) and global daily rate limits. Production AI routes check Claude configuration first, fail closed with HTTP 503 if Upstash is absent or unreachable, enforce a 64 KB real-byte body limit (HTTP 413), and reject `OVERGIVE_FAKE_AI` whenever `VERCEL` is set.
- `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN`: optional Sentry DSNs. Outgoing events are built from a strict allowlist (error type, stack file and line, release and environment only) with session replay and breadcrumbs disabled.
- `NEXT_PUBLIC_SITE_URL`: public base URL for `sitemap.xml`, `robots.txt` and social metadata.

## Verification commands

Run all static checks, unit tests, property tests and production build:

```bash
npm run check
```

Install Playwright Chromium once and run browser end-to-end tests:

```bash
npx playwright install chromium
npm run test:e2e
```

## Results recorded in this repository

- Core engine and fixture checks: `fixtures/stage1/` matches `fixtures/stage1/expected.json` at both floor 0 and floor 10000. `fixtures/stage1-bad/` matches `fixtures/stage1-bad/expected.json` (13 row problems). All 10 cases in `fixtures/stage3/cases.json` pass.
- Property tests: 500 runs each for Stage 1 invariants and 600 runs comparing `searchLossPaths` against an independent brute-force enumerator (`tests/helpers/brute-force-search.ts`).
- Open benchmark search check: 20 hand-labeled open sets (`benchmark/open-sets.json`) verified against the independent brute-force oracle, with 20 of 20 exact matches (10 TP, 10 TN, 0 FP, 0 FN) by Overgive deterministic search.
- Not yet measured (waiting for user): the 10 externally authored closed benchmark sets (`benchmark/CLOSED-SET-PROCESS.md`), 3-run live Claude extraction and baseline comparisons (`benchmark/RESULTS.md`), live agent replay runs, and shop owner interviews (`PROGRESS.md`). Handwritten and fake-provider sample replays are labeled "Example run" until a real Claude API run is executed.

## Honest limits

- Profit in Overgive means list price minus product cost minus giveaways. It excludes shipping, payment fees, tax and ad costs.
- Loss-path search checks only the rules you confirm, the events you select, up to `maxSteps` and 200,000 states. Overgive never claims a configuration is "safe" or that no leaks are possible.
- Shared limits are suggestions only. Overgive does not connect to or enforce limits in a live shop.
- Past-order analysis checks one order at a time and cannot prove what a customer would have done under a different policy.
- Real shop CSV exports vary. Overgive uses its own CSV format with downloadable templates until anonymized real exports are verified.
- 30 benchmark sets (20 open and 10 closed) is a small sample.

## Similar tools

Overgive is not the first or only tool in this area. Profit analytics dashboards (such as e-commerce margin and cohort tools) report order profitability after the fact. LLM evaluation and red-teaming frameworks test single-agent prompts and tool calls. Commerce promo engines enforce stacking exclusions inside one platform. Overgive focuses specifically on the gap between separate agent policies before launch, combining deterministic multi-step search with a suggested shared per-order budget and browser-only past-order checks.
